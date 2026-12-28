'use strict';
/**
 * Verificação de membros pelo site (substitui o site externo que o bot usava).
 *
 * Fluxo:
 *  1. O bot (botão "Verificar") gera um link assinado:
 *       {PANEL_URL}/verificacao-discord/<id>/callback      (id = guild.user.exp.nonce.assinatura)
 *  2. A página mostra "Verificando…", o painel confere o id e manda a pessoa autorizar no Discord (OAuth).
 *  3. O painel cria um job "oauth"; o bot (polling em /api/bot-jobs) confere se ela está no servidor.
 *  4. Captcha. Registra IP, dispositivo e demais dados em `verification_logs`.
 *  5. O painel cria um job "verified"; o bot dá o cargo e avisa no canal de logs.
 *  6. A página redireciona para o Discord.
 *
 * Sem estado em memória (serverless): tudo vive no Supabase (veja supabase-verificacao.sql).
 */
const crypto = require('node:crypto');
const path = require('node:path');

const ID_TTL_MS = 15 * 60 * 1000;      // validade do link
const CAPTCHA_TTL_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const JOB_LEASE_MS = 60 * 1000;
const SNOWFLAKE = /^\d{15,25}$/;

module.exports = function mountVerificacao(app, d) {
  const { supaAdmin, rateLimit, clientIp, clientSecret, dcSign, dcStartCookie, dcAuthorizeUrl, publicDir } = d;

  const secretOk = () => !!(clientSecret && String(clientSecret).trim());
  const hmac = (key, data, enc = 'base64url') => crypto.createHmac('sha256', String(key).trim()).update(data).digest(enc);
  const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

  // ── id do link (assinado pelo bot com o client secret) ──
  function parseId(id) {
    const p = String(id || '').split('.');
    if (p.length !== 5 || String(id).length > 300) return null;
    const [guildId, userId, exp, nonce, sig] = p;
    if (!SNOWFLAKE.test(guildId) || !SNOWFLAKE.test(userId) || !/^\d{13}$/.test(exp) || !/^[0-9a-f]{32}$/.test(nonce)) return null;
    if (!secretOk()) return null;
    const expected = hmac(clientSecret, 'frio-discord-panel-v1:' + p.slice(0, 4).join('.'));
    if (!safeEq(sig, expected)) return null;
    return { guildId, userId, exp: Number(exp), nonce, expired: Number(exp) < Date.now() };
  }

  // ── dispositivo ──
  function parseUA(ua) {
    ua = String(ua || '').slice(0, 400);
    const pick = (list) => { for (const [re, name] of list) if (re.test(ua)) return name; return 'Desconhecido'; };
    return {
      browser: pick([[/Edg\//, 'Edge'], [/OPR\/|Opera/, 'Opera'], [/SamsungBrowser/, 'Samsung Internet'], [/Firefox\//, 'Firefox'], [/Chrome\//, 'Chrome'], [/Safari\//, 'Safari']]),
      os: pick([[/Windows NT/, 'Windows'], [/Android/, 'Android'], [/iPhone|iPad|iPod/, 'iOS'], [/Mac OS X/, 'macOS'], [/CrOS/, 'ChromeOS'], [/Linux/, 'Linux']]),
      tipo: /Mobi|Android|iPhone|iPod/.test(ua) ? 'celular' : /iPad|Tablet/.test(ua) ? 'tablet' : 'computador',
    };
  }
  const num = (v, min, max) => { const n = Number(v); return Number.isFinite(n) && n >= min && n <= max ? Math.round(n) : null; };
  const str = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, '').slice(0, n) : null);
  function deviceInfo(req, client) {
    const c = client && typeof client === 'object' ? client : {};
    return {
      ...parseUA(req.headers['user-agent']),
      idioma: str(c.lang, 20) || str(String(req.headers['accept-language'] || '').split(',')[0], 20),
      fuso: str(c.tz, 60),
      tela: num(c.sw, 0, 20000) && num(c.sh, 0, 20000) ? `${num(c.sw, 0, 20000)}x${num(c.sh, 0, 20000)}` : null,
      pixel_ratio: num(c.dpr * 100, 50, 1000) ? num(c.dpr * 100, 50, 1000) / 100 : null,
      plataforma: str(c.plat, 40),
      toque: c.touch === true,
      nucleos: num(c.cores, 1, 256),
      memoria_gb: num(c.mem, 0, 1024),
      referer: str(req.headers.referer, 200),
    };
  }

  async function vlog(row, event, success, detail, req, device) {
    try {
      await supaAdmin.from('verification_logs').insert({
        nonce: row?.nonce || null, guild_id: row?.guild_id || null, user_id: row?.user_id || null,
        event, success: !!success, detail: detail ? String(detail).slice(0, 300) : null,
        ip: clientIp(req), user_agent: String(req.headers['user-agent'] || '').slice(0, 400),
        device: device || deviceInfo(req),
      });
    } catch (e) { console.error('[VERIF-LOG]', e.message); }
  }

  async function getRow(info, create = true) {
    const { data } = await supaAdmin.from('site_verifications').select('*').eq('nonce', info.nonce).maybeSingle();
    if (data || !create) return data;
    const { data: created, error } = await supaAdmin.from('site_verifications').insert({
      nonce: info.nonce, guild_id: info.guildId, user_id: info.userId, status: 'new', attempts: 0,
    }).select('*').maybeSingle();
    if (error) {
      const { data: again } = await supaAdmin.from('site_verifications').select('*').eq('nonce', info.nonce).maybeSingle();
      return again || null;
    }
    return created;
  }
  const setStatus = (nonce, patch) => supaAdmin.from('site_verifications').update({ ...patch, updated_at: new Date().toISOString() }).eq('nonce', nonce);
  const createJob = (row, stage) => supaAdmin.from('verification_jobs').insert({
    nonce: row.nonce, guild_id: row.guild_id, member_id: row.user_id, stage, status: 'pending',
  });
  const discordUrl = (guildId) => `https://discord.com/channels/${guildId}`;

  // ── páginas ──
  const page = (req, res) => { res.set('Cache-Control', 'no-store'); res.set('Referrer-Policy', 'no-referrer'); res.sendFile(path.join(publicDir, 'verificar.html')); };
  app.get('/verificacao-discord/:id/callback', page);
  app.get('/verificacao-discord/:id', (req, res) => res.redirect(`/verificacao-discord/${encodeURIComponent(req.params.id)}/callback`));

  // ── estado da verificação (a página consulta e reconsulta) ──
  app.post('/api/verificacao/:id/estado', rateLimit(90, 60 * 1000), async (req, res) => {
    try {
      res.set('Cache-Control', 'no-store');
      const info = parseId(req.params.id);
      if (!info) return res.json({ ok: true, step: 'erro', message: 'Link de verificação inválido. Volte ao Discord e clique em Verificar de novo.' });
      const row = await getRow(info, !info.expired);   // link vencido não cria registro novo
      if (!row) return res.json({ ok: true, step: 'erro', message: info.expired ? 'Este link expirou. Volte ao Discord e clique em Verificar de novo.' : 'Não foi possível consultar a verificação. Tente em instantes.' });

      const base = { ok: true, guild_id: info.guildId };
      if (row.status === 'done') return res.json({ ...base, step: 'done', redirect: discordUrl(info.guildId) });
      if (info.expired && row.status !== 'verified') return res.json({ ...base, step: 'erro', message: 'Este link expirou. Volte ao Discord e clique em Verificar de novo.' });

      if (row.status === 'new') {
        if (!d.oauthReady()) return res.json({ ...base, step: 'erro', message: 'A verificação está indisponível no momento. Avise a equipe do servidor.' });
        if (req.body?.device && !row.device) {
          await setStatus(info.nonce, { device: deviceInfo(req, req.body.device), ip: clientIp(req) });
          await vlog(row, 'abriu', true, null, req, deviceInfo(req, req.body.device));
        }
        const nonce = crypto.randomBytes(16).toString('hex');
        const state = dcSign({ n: nonce, t: Date.now(), m: 'verify', v: req.params.id });
        dcStartCookie(res, nonce);
        return res.json({ ...base, step: 'oauth', url: dcAuthorizeUrl(state, 'identify guilds.join') });
      }
      if (row.status === 'oauth_ok') return res.json({ ...base, step: 'aguardando_bot', message: 'Confirmando sua conta…' });
      if (row.status === 'allowed') return res.json({ ...base, step: 'captcha', name: row.discord_name || null });
      if (row.status === 'verified') return res.json({ ...base, step: 'aguardando_cargo', message: 'Liberando seu acesso…' });
      if (row.status === 'error') return res.json({ ...base, step: 'erro', message: row.error || 'A verificação falhou.', retry: row.retry === true });
      return res.json({ ...base, step: 'erro', message: 'Estado de verificação desconhecido.' });
    } catch (e) { console.error('[VERIF estado]', e); return res.status(500).json({ ok: false, error: 'Erro interno.' }); }
  });

  // ── tentar de novo depois de um erro recuperável ──
  app.post('/api/verificacao/:id/reiniciar', rateLimit(10, 10 * 60 * 1000), async (req, res) => {
    try {
      const info = parseId(req.params.id);
      if (!info || info.expired) return res.status(400).json({ ok: false, error: 'Link inválido ou expirado.' });
      const row = await getRow(info);
      if (!row || row.status !== 'error' || row.retry !== true) return res.status(400).json({ ok: false, error: 'Nada para reiniciar.' });
      await setStatus(info.nonce, { status: 'oauth_ok', error: null, retry: false });
      await createJob(row, 'oauth');
      res.json({ ok: true });
    } catch (e) { console.error('[VERIF reiniciar]', e); return res.status(500).json({ ok: false, error: 'Erro interno.' }); }
  });

  // ── volta do Discord (chamado por /auth/discord/callback com m = verify) ──
  async function onOAuth(req, res, { st, du }) {
    const back = (q = '') => res.redirect(`/verificacao-discord/${encodeURIComponent(st.v)}/callback${q}`);
    const info = parseId(st.v);
    if (!info || info.expired) return res.redirect('/verificacao-discord/invalido/callback');
    const row = await getRow(info);
    if (!row) return back('?erro=1');
    if (du.id !== info.userId) {
      await vlog(row, 'conta_diferente', false, `Autorizou ${du.id}, esperado ${info.userId}`, req);
      await setStatus(info.nonce, { status: 'error', error: 'Você autorizou outra conta do Discord. Use a mesma conta que clicou em Verificar.', retry: false });
      return back();
    }
    const device = row.device || deviceInfo(req);
    await setStatus(info.nonce, {
      status: 'oauth_ok', discord_name: String(du.global_name || du.username || '').slice(0, 60),
      ip: row.ip || clientIp(req), device, error: null, retry: false,
    });
    await createJob(row, 'oauth');
    await vlog({ ...row }, 'oauth_ok', true, du.username, req, device);
    return back();
  }

  // ── captcha (imagem SVG gerada no servidor; resposta em token assinado) ──
  const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  function makeCaptcha(nonce) {
    let code = ''; for (let i = 0; i < 5; i++) code += ALPHABET[crypto.randomInt(ALPHABET.length)];
    const r = (a, b) => a + crypto.randomInt(Math.round((b - a) * 100)) / 100;
    const cols = ['#bfeaff', '#8fd8ff', '#e6f6ff', '#6fdcff', '#a9c7ff'];
    let g = '';
    for (let i = 0; i < 7; i++) g += `<path d="M${r(0, 220)} ${r(0, 80)} Q${r(0, 220)} ${r(0, 80)} ${r(0, 220)} ${r(0, 80)}" stroke="${cols[i % cols.length]}" stroke-opacity=".35" stroke-width="${r(1, 2.2)}" fill="none"/>`;
    for (let i = 0; i < 40; i++) g += `<circle cx="${r(0, 220)}" cy="${r(0, 80)}" r="${r(.6, 1.8)}" fill="#cfefff" fill-opacity="${r(.15, .5)}"/>`;
    let t = '';
    [...code].forEach((ch, i) => {
      const x = 22 + i * 38 + r(-4, 4), y = 52 + r(-8, 8), rot = r(-22, 22), sk = r(-14, 14);
      t += `<text x="${x}" y="${y}" font-family="'Courier New',monospace" font-weight="700" font-size="${r(36, 46)}" fill="${cols[crypto.randomInt(cols.length)]}" transform="rotate(${rot} ${x} ${y}) skewX(${sk})">${ch}</text>`;
    });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="80" viewBox="0 0 220 80"><rect width="220" height="80" rx="12" fill="#07111d"/>${g}${t}<path d="M0 ${r(30, 50)} C60 ${r(10, 70)} 150 ${r(10, 70)} 220 ${r(30, 50)}" stroke="#e6f6ff" stroke-opacity=".5" stroke-width="1.6" fill="none"/></svg>`;
    const body = Buffer.from(JSON.stringify({ n: nonce, h: hmac(clientSecret, `cap:${nonce}:${code.toLowerCase()}`), e: Date.now() + CAPTCHA_TTL_MS })).toString('base64url');
    return { svg, token: body + '.' + hmac(clientSecret, 'captcha-token:' + body) };
  }
  function checkCaptcha(token, nonce, answer) {
    const [body, sig] = String(token || '').split('.');
    if (!body || !sig || !safeEq(sig, hmac(clientSecret, 'captcha-token:' + body))) return 'invalid';
    let o; try { o = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return 'invalid'; }
    if (o.n !== nonce) return 'invalid';
    if (o.e < Date.now()) return 'expired';
    return safeEq(o.h, hmac(clientSecret, `cap:${nonce}:${String(answer || '').trim().toLowerCase()}`)) ? 'ok' : 'wrong';
  }

  app.post('/api/verificacao/:id/captcha', rateLimit(30, 10 * 60 * 1000), async (req, res) => {
    try {
      res.set('Cache-Control', 'no-store');
      const info = parseId(req.params.id);
      if (!info || info.expired) return res.status(400).json({ ok: false, error: 'Link inválido ou expirado.' });
      const row = await getRow(info);
      if (!row || row.status !== 'allowed') return res.status(409).json({ ok: false, error: 'Etapa indisponível.' });
      const c = makeCaptcha(info.nonce);
      res.json({ ok: true, svg: c.svg, token: c.token });
    } catch (e) { console.error('[VERIF captcha]', e); return res.status(500).json({ ok: false, error: 'Erro interno.' }); }
  });

  app.post('/api/verificacao/:id/completar', rateLimit(20, 10 * 60 * 1000), async (req, res) => {
    try {
      const info = parseId(req.params.id);
      if (!info || info.expired) return res.status(400).json({ ok: false, error: 'Link inválido ou expirado.' });
      const row = await getRow(info);
      if (!row || row.status !== 'allowed') return res.status(409).json({ ok: false, error: 'Etapa indisponível.' });
      const device = deviceInfo(req, req.body?.device);

      if ((row.attempts || 0) >= MAX_ATTEMPTS) {
        await setStatus(info.nonce, { status: 'error', error: 'Tentativas esgotadas. Volte ao Discord e clique em Verificar de novo.', retry: false });
        await vlog(row, 'captcha_bloqueado', false, 'tentativas esgotadas', req, device);
        return res.status(429).json({ ok: false, error: 'Tentativas esgotadas.', fatal: true });
      }
      const result = checkCaptcha(req.body?.token, info.nonce, req.body?.answer);
      if (result !== 'ok') {
        await supaAdmin.from('site_verifications').update({ attempts: (row.attempts || 0) + 1 }).eq('nonce', info.nonce);
        await vlog(row, 'captcha_falhou', false, result, req, device);
        return res.status(403).json({ ok: false, error: result === 'expired' ? 'O captcha expirou. Gere outro.' : 'Resposta incorreta.', code: result });
      }
      await setStatus(info.nonce, { status: 'verified', verified_at: new Date().toISOString(), ip: clientIp(req), device, error: null });
      await createJob(row, 'verified');
      await vlog(row, 'captcha_ok', true, null, req, device);
      res.json({ ok: true });
    } catch (e) { console.error('[VERIF completar]', e); return res.status(500).json({ ok: false, error: 'Erro interno.' }); }
  });

  // ── API que o bot consulta (mesmo protocolo do antigo site externo) ──
  app.post('/api/bot-jobs', rateLimit(600, 60 * 1000), async (req, res) => {
    try {
      if (!secretOk()) return res.status(503).json({ error: 'not configured' });
      const expected = hmac(clientSecret, 'frio-job-channel-v1', 'hex');
      const got = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      if (!safeEq(got, expected)) return res.status(401).json({ error: 'unauthorized' });
      const action = req.body?.action;

      if (action === 'claim') {
        const nowIso = new Date().toISOString();
        const { data: cand } = await supaAdmin.from('verification_jobs').select('*')
          .or(`status.eq.pending,and(status.eq.claimed,lease_until.lt.${nowIso})`)
          .order('created_at', { ascending: true }).limit(1);
        const job = cand?.[0];
        if (!job) return res.json({ job: null });
        const lease = crypto.randomBytes(12).toString('hex');
        const { data: won } = await supaAdmin.from('verification_jobs')
          .update({ status: 'claimed', lease, lease_until: new Date(Date.now() + JOB_LEASE_MS).toISOString() })
          .eq('id', job.id).eq('status', job.status).select('id').maybeSingle();
        if (!won) return res.json({ job: null });
        return res.json({ job: { id: job.id, lease, guild: job.guild_id, member: job.member_id, stage: job.stage } });
      }

      if (action === 'result') {
        const { id, lease, source, stage, error } = req.body || {};
        const { data: job } = await supaAdmin.from('verification_jobs').select('*').eq('id', String(id || '')).maybeSingle();
        if (!job || job.lease !== lease || job.status !== 'claimed') return res.status(409).json({ error: 'lease' });
        const failed = stage === 'error';
        await supaAdmin.from('verification_jobs').update({ status: failed ? 'error' : 'done', error: failed ? String(error || '').slice(0, 300) : null }).eq('id', job.id);
        const { data: row } = await supaAdmin.from('site_verifications').select('*').eq('nonce', job.nonce).maybeSingle();
        if (row) {
          if (failed) {
            await setStatus(job.nonce, { status: 'error', error: 'Não foi possível liberar seu acesso. Tente novamente ou avise a equipe do servidor.', retry: job.stage === 'oauth' });
            await vlog(row, 'bot_erro', false, `${job.stage}: ${error || ''}`, { headers: {}, ip: row.ip, socket: {} }, row.device);
          } else if (job.stage === 'oauth' && stage === 'allowed') {
            await setStatus(job.nonce, { status: 'allowed' });
            await vlog(row, 'bot_confirmou_membro', true, null, { headers: {}, ip: row.ip, socket: {} }, row.device);
          } else if (job.stage === 'verified' && stage === 'done') {
            await setStatus(job.nonce, { status: 'done', done_at: new Date().toISOString() });
            await vlog(row, 'cargo_entregue', true, null, { headers: {}, ip: row.ip, socket: {} }, row.device);
          }
        }
        return res.json({ ok: true });
      }
      return res.status(400).json({ error: 'bad action' });
    } catch (e) { console.error('[BOT-JOBS]', e); return res.status(500).json({ error: 'internal' }); }
  });

  // ═══ Categoria "Verificados": resumo, membros, controle e logs (dev/admin) ═══
  const { requireAdmin, csrfProtect, audit, canAccessGuild, discordToken, clientId } = d;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const daysAgoIso = (n) => new Date(Date.now() - n * 86400000).toISOString();
  const dayKey = (iso) => String(iso).slice(0, 10);

  app.get('/api/verificados/resumo', requireAdmin, async (req, res) => {
    try {
      const now = new Date().toISOString(), since14 = daysAgoIso(13), since7 = daysAgoIso(7);
      const head = (t) => supaAdmin.from(t).select('*', { count: 'exact', head: true });
      const [total, ativos, siteDone, siteOpen, doneRows, evRows, recent] = await Promise.all([
        head('verifications'),
        head('verifications').gt('expires_at', now),
        head('site_verifications').eq('status', 'done'),
        supaAdmin.from('site_verifications').select('*', { count: 'exact', head: true }).in('status', ['oauth_ok', 'allowed', 'verified']),
        supaAdmin.from('site_verifications').select('guild_id, done_at').eq('status', 'done').gte('done_at', since14).limit(5000),
        supaAdmin.from('verification_logs').select('event, success, created_at').gte('created_at', since7).limit(5000),
        supaAdmin.from('verification_logs').select('*').order('created_at', { ascending: false }).limit(8),
      ]);
      const days = []; for (let i = 13; i >= 0; i--) days.push(dayKey(daysAgoIso(i)));
      const perDay = Object.fromEntries(days.map((k) => [k, 0]));
      const perGuild = {};
      for (const r of doneRows.data || []) { const k = dayKey(r.done_at); if (k in perDay) perDay[k]++; perGuild[r.guild_id] = (perGuild[r.guild_id] || 0) + 1; }
      const ev = {}; for (const r of evRows.data || []) ev[r.event] = (ev[r.event] || 0) + 1;
      const top = Object.entries(perGuild).sort((x, y) => y[1] - x[1]).slice(0, 6);
      let names = {};
      if (top.length) {
        const { data: g } = await supaAdmin.from('bot_guilds').select('guild_id, name').in('guild_id', top.map((t) => t[0]));
        names = Object.fromEntries((g || []).map((x) => [x.guild_id, x.name]));
      }
      const opened = ev.abriu || 0, finished = ev.cargo_entregue || 0;
      res.json({
        ok: true,
        totals: { membros: total.count || 0, tokens_ativos: ativos.count || 0, tokens_renovaveis: Math.max((total.count || 0) - (ativos.count || 0), 0), verificados_site: siteDone.count || 0, em_andamento: siteOpen.count || 0 },
        semana: { abriram: opened, concluidas: finished, captcha_erros: ev.captcha_falhou || 0, bloqueios: (ev.captcha_bloqueado || 0) + (ev.conta_diferente || 0), erros_bot: ev.bot_erro || 0, taxa: opened ? Math.round((finished / opened) * 100) : null },
        por_dia: days.map((k) => ({ dia: k, total: perDay[k] })),
        top_servidores: top.map(([id, n]) => ({ guild_id: id, nome: names[id] || id, total: n })),
        recentes: recent.data || [],
      });
    } catch (e) { console.error('[VERIFICADOS resumo]', e); return res.status(500).json({ ok: false, error: 'Não foi possível carregar os dados de verificação.' }); }
  });

  app.get('/api/verificados/membros', requireAdmin, async (req, res) => {
    try {
      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 25, 1), 100);
      const page = Math.max(parseInt(req.query.page, 10) || 0, 0);
      const q = String(req.query.q || '').trim().slice(0, 40);
      let query = supaAdmin.from('verifications').select('user_id, expires_at, refresh_token', { count: 'exact' });
      if (SNOWFLAKE.test(q)) query = query.eq('user_id', q);
      else if (q) {
        const safe = q.replace(/[%,()*\\]/g, '');
        const { data: byName } = await supaAdmin.from('site_verifications').select('user_id').ilike('discord_name', `%${safe}%`).limit(200);
        const ids = [...new Set((byName || []).map((x) => x.user_id))];
        if (!ids.length) return res.json({ ok: true, membros: [], total: 0, page, limit });
        query = query.in('user_id', ids);
      }
      const { data, count, error } = await query.order('expires_at', { ascending: false, nullsFirst: false }).range(page * limit, page * limit + limit - 1);
      if (error) return res.status(500).json({ ok: false, error: 'Não foi possível carregar os verificados.' });
      const ids = (data || []).map((r) => r.user_id);
      const info = {};
      if (ids.length) {
        const { data: sv } = await supaAdmin.from('site_verifications').select('user_id, discord_name, guild_id, ip, device, status, verified_at, created_at').in('user_id', ids).order('created_at', { ascending: true });
        for (const r of sv || []) info[r.user_id] = r;   // a mais recente vence
      }
      const now = Date.now();
      res.json({
        ok: true, total: count || 0, page, limit,
        membros: (data || []).map((r) => {
          const i = info[r.user_id] || {}, d2 = i.device || {};
          const ativo = r.expires_at && new Date(r.expires_at).getTime() > now;
          return {
            user_id: r.user_id, nome: i.discord_name || null, expira: r.expires_at,
            token: ativo ? 'ativo' : (r.refresh_token ? 'renovavel' : 'perdido'),
            guild_id: i.guild_id || null, via_site: i.status === 'done', verificado_em: i.verified_at || null,
            ip: i.ip || null, dispositivo: [d2.tipo, d2.os, d2.browser].filter(Boolean).join(' · ') || null,
          };
        }),
      });
    } catch (e) { console.error('[VERIFICADOS membros]', e); return res.status(500).json({ ok: false, error: 'Erro interno.' }); }
  });

  async function refreshToken(userId) {
    const { data: v } = await supaAdmin.from('verifications').select('refresh_token').eq('user_id', userId).maybeSingle();
    if (!v?.refresh_token || !clientId || !secretOk()) return null;
    const r = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, client_secret: String(clientSecret).trim(), grant_type: 'refresh_token', refresh_token: v.refresh_token }),
    });
    const t = await r.json().catch(() => ({}));
    if (!t.access_token) return null;
    await supaAdmin.from('verifications').update({
      access_token: t.access_token, refresh_token: t.refresh_token || v.refresh_token,
      expires_at: new Date(Date.now() + (Number(t.expires_in) || 604800) * 1000).toISOString(),
    }).eq('user_id', userId);
    return t.access_token;
  }

  app.post('/api/verificados/membros/:id/renovar', requireAdmin, csrfProtect, rateLimit(30, 60 * 1000), async (req, res) => {
    try {
      if (!SNOWFLAKE.test(req.params.id)) return res.status(400).json({ ok: false, error: 'ID inválido.' });
      const t = await refreshToken(req.params.id);
      if (!t) return res.status(409).json({ ok: false, error: 'Não foi possível renovar. A pessoa precisa autorizar de novo.' });
      await audit(req, 'verificado_renovar', { target_id: req.params.id });
      res.json({ ok: true });
    } catch (e) { return res.status(500).json({ ok: false, error: 'Erro interno.' }); }
  });

  app.delete('/api/verificados/membros/:id', requireAdmin, csrfProtect, rateLimit(30, 60 * 1000), async (req, res) => {
    try {
      if (!SNOWFLAKE.test(req.params.id)) return res.status(400).json({ ok: false, error: 'ID inválido.' });
      await supaAdmin.from('verifications').delete().eq('user_id', req.params.id);
      await audit(req, 'verificado_revogar', { target_id: req.params.id });
      res.json({ ok: true });
    } catch (e) { return res.status(500).json({ ok: false, error: 'Erro interno.' }); }
  });

  // Leva verificados para um servidor (OAuth2 guilds.join). Em lotes: o painel chama de novo até acabar = sem limite.
  app.post('/api/verificados/levar', requireAdmin, csrfProtect, rateLimit(120, 60 * 60 * 1000), async (req, res) => {
    try {
      const gid = String(req.body?.guild_id || '');
      if (!SNOWFLAKE.test(gid)) return res.status(400).json({ ok: false, error: 'Servidor inválido.' });
      if (!(await canAccessGuild(req, gid))) return res.status(403).json({ ok: false, error: 'Sem acesso a esse servidor.' });
      if (!discordToken) return res.status(500).json({ ok: false, error: 'Este recurso está indisponível no momento.' });
      const cursor = SNOWFLAKE.test(String(req.body?.cursor || '')) ? String(req.body.cursor) : '';
      const batch = Math.min(Math.max(parseInt(req.body?.batch, 10) || 30, 1), 40);
      let qy = supaAdmin.from('verifications').select('user_id, access_token, expires_at', { count: cursor ? undefined : 'exact' }).order('user_id', { ascending: true }).limit(batch);
      if (cursor) qy = qy.gt('user_id', cursor);
      const { data: rows, count } = await qy;
      let added = 0, already = 0, failed = 0, retryAfter = 0, last = cursor, processed = 0;
      const t0 = Date.now();
      for (const v of rows || []) {
        if (Date.now() - t0 > 48000) break;            // limite da função serverless
        let token = v.access_token;
        if (!v.expires_at || new Date(v.expires_at).getTime() <= Date.now() + 30000) token = await refreshToken(v.user_id);
        if (!token) { failed++; last = v.user_id; processed++; continue; }
        try {
          const r = await fetch(`https://discord.com/api/v10/guilds/${gid}/members/${v.user_id}`, {
            method: 'PUT', headers: { Authorization: `Bot ${discordToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ access_token: token }),
          });
          if (r.status === 429) { const j = await r.json().catch(() => ({})); retryAfter = Math.ceil(Number(j.retry_after) || 5); break; }
          if (r.status === 201) added++; else if (r.status === 204) already++; else failed++;
        } catch { failed++; }
        last = v.user_id; processed++;
        await sleep(1000);
      }
      const done = !retryAfter && processed >= (rows || []).length && (rows || []).length < batch;
      if (cursor === '' || done) await audit(req, 'verificados_levar', { metadata: { guild_id: gid, added, already, failed, done } });
      res.json({ ok: true, added, already, failed, processed, next_cursor: last, done, retry_after: retryAfter || undefined, total: count ?? undefined });
    } catch (e) { console.error('[VERIFICADOS levar]', e); return res.status(500).json({ ok: false, error: 'Erro interno.' }); }
  });

  // ── logs para a staff (filtros: evento, IP, usuário, servidor, resultado) ──
  app.get('/api/dev/verificacoes', requireAdmin, async (req, res) => {
    try {
      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 300);
      const page = Math.max(parseInt(req.query.page, 10) || 0, 0);
      let q = supaAdmin.from('verification_logs').select('*', { count: 'exact' }).order('created_at', { ascending: false }).range(page * limit, page * limit + limit - 1);
      if (SNOWFLAKE.test(String(req.query.guild || ''))) q = q.eq('guild_id', String(req.query.guild));
      if (SNOWFLAKE.test(String(req.query.user || ''))) q = q.eq('user_id', String(req.query.user));
      if (/^[a-z_]{3,30}$/.test(String(req.query.event || ''))) q = q.eq('event', String(req.query.event));
      if (/^[0-9a-fA-F:.]{3,45}$/.test(String(req.query.ip || ''))) q = q.eq('ip', String(req.query.ip));
      if (req.query.success === 'true' || req.query.success === 'false') q = q.eq('success', req.query.success === 'true');
      const { data, error, count } = await q;
      if (error) return res.status(500).json({ ok: false, error: 'Não foi possível carregar os dados de verificação.' });
      res.json({ ok: true, logs: data || [], total: count || 0, page, limit });
    } catch (e) { return res.status(500).json({ ok: false, error: 'Erro interno.' }); }
  });

  return { onOAuth, parseId };
};
