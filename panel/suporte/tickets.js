'use strict';
// Tickets do site: abertura, conversa, anexos, presença, fila da equipe e histórico.
const { medir, avaliar } = require('./regras');

const TIPOS = ['duvida', 'problema', 'outro'];
const ASSUNTOS = { security: 'Frio Security', tickets: 'Frio Tickets', sallers: 'Frio Sallers', academy: 'Frio Academy', conta: 'Conta e acesso', outro: 'Outro' };
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };
const MAX_ARQUIVOS = 5;
const MAX_ARQUIVOS_TICKET = 30;
const ONLINE_MS = 45 * 1000;
const HORA = 60 * 60 * 1000;
const DIA = 24 * HORA;

module.exports = function tickets(app, c) {
  const { supaAdmin, q, h, fail, str, random, now, guard, rateLimit, STAFF, BOSS, BUCKET, webhook, baseUrl, sha256, notify, discordToken } = c;
  const api = '/api/suporte';
  // limites e assuntos vêm da Central do Site
  const site = async () => ({ tickets_abertos: true, max_abertos: 3, dias_reabrir: 3, dias_anexos: 30, ...(c.site ? await c.site() : {}) });
  const assuntos = async () => (await site()).assuntos || ASSUNTOS;
  let nomes = ASSUNTOS; // nomes para exibir, inclusive de assuntos já removidos
  const atualizarNomes = async () => { nomes = { ...ASSUNTOS, ...(await assuntos()) }; };
  const G = guard();
  const S = guard(STAFF);
  const isStaff = (req) => STAFF.includes(req.admin.role);
  const nome = (req) => String(req.admin.nome || 'Usuário').slice(0, 80);
  const caminho = (t) => `/ticket/${t.tipo}/${t.discord_id}/${t.token}`;
  const pasta = (uid) => `u/${sha256(String(uid)).slice(0, 20)}/`;

  const evento = (t, req, acao, detalhe) => q(supaAdmin.from('site_ticket_events').insert({
    ticket_id: t.id, actor_id: req?.user?.id || null, actor_nome: req ? nome(req) : 'Sistema', acao, detalhe: detalhe || null,
  }));

  // ── presença ──
  const vistos = new Map();
  async function presente(req) {
    const last = vistos.get(req.user.id) || 0;
    if (Date.now() - last < 15000) return;
    vistos.set(req.user.id, Date.now());
    await q(supaAdmin.from('site_presence').upsert({ user_id: req.user.id, equipe: isStaff(req), last_seen: now() }, { onConflict: 'user_id' }));
  }
  const limiteOnline = () => new Date(Date.now() - ONLINE_MS).toISOString();
  async function online(userId) {
    if (userId) return !!(await q(supaAdmin.from('site_presence').select('user_id').eq('user_id', userId).gt('last_seen', limiteOnline()).maybeSingle()));
    return (await q(supaAdmin.from('site_presence').select('user_id').eq('equipe', true).gt('last_seen', limiteOnline()).limit(1))).length > 0;
  }

  // ── arquivos ──
  async function assinar(path, download) {
    if (!path) return null;
    const { data, error } = await supaAdmin.storage.from(BUCKET).createSignedUrl(path, 3600, download ? { download: true } : undefined);
    if (error) { console.error('[TICKET ARQUIVO]', error.message); return null; }
    return data.signedUrl;
  }
  const anexoDe = (req, a) => {
    const path = str(a?.path, 200);
    const mime = String(a?.mime || '');
    // só aceita arquivo que a própria pessoa enviou (o caminho começa com um código da conta)
    if (!EXT[mime] || !path.startsWith(pasta(req.user.id)) || !/^u\/[0-9a-f]{20}\/[\w-]{10,40}\.(png|jpg|webp|mp4|webm|mov)$/.test(path)) fail(400, 'Anexo inválido.');
    return { anexo_path: path, anexo_tipo: mime };
  };

  app.post(`${api}/arquivos`, G, rateLimit(30, 10 * 60 * 1000), h(async (req) => {
    const mime = String(req.body?.mime || '');
    const size = Number(req.body?.size);
    if (!EXT[mime]) fail(400, 'Envie foto (JPG, PNG, WebP) ou vídeo (MP4, WebM, MOV).');
    const max = mime.startsWith('video/') ? 50 : 5;
    if (!(size > 0) || size > max * 1024 * 1024) fail(400, `Arquivo grande demais (máximo ${max} MB).`);
    const path = `${pasta(req.user.id)}${random(15)}.${EXT[mime]}`;
    const { data, error } = await supaAdmin.storage.from(BUCKET).createSignedUploadUrl(path);
    if (error) { console.error('[TICKET ARQUIVO]', error.message); fail(502, 'O envio de arquivos não está disponível agora.'); }
    return { url: data.signedUrl, path, mime };
  }));

  app.get(`${api}/me`, G, h(async (req) => {
    await presente(req);
    return { me: { id: req.user.id, nome: nome(req), equipe: isStaff(req), chefe: BOSS.includes(req.admin.role), dev: req.admin.role === 'dev' }, assuntos: await assuntos(), equipe_online: await online() };
  }));

  // ── abrir e listar os meus ──
  async function avatarDiscord(id) {
    if (!discordToken) return null;
    try {
      const r = await fetch(`https://discord.com/api/v10/users/${id}`, { headers: { Authorization: `Bot ${discordToken}` }, signal: AbortSignal.timeout(2500) });
      const u = r.ok ? await r.json() : null;
      return u?.avatar ? `https://cdn.discordapp.com/avatars/${id}/${u.avatar}.png?size=128` : null;
    } catch { return null; }
  }

  app.post(`${api}/tickets`, G, rateLimit(10, HORA), h(async (req) => {
    const b = req.body || {};
    if (!TIPOS.includes(b.tipo)) fail(400, 'Escolha o tipo.');
    const cfg = await site();
    if (!cfg.tickets_abertos && !isStaff(req)) fail(403, 'A abertura de tickets está pausada no momento.');
    await atualizarNomes();
    if (!Object.hasOwn(await assuntos(), b.assunto)) fail(400, 'Escolha o assunto.');
    const texto = str(b.texto, 1500, 20, 'Explicação');
    const discordId = String(req.admin.discord_id || '');
    if (!/^\d{15,25}$/.test(discordId)) fail(400, 'Conecte sua conta do Discord antes de abrir um ticket.');
    const arquivos = Array.isArray(b.anexos) ? b.anexos : [];
    if (arquivos.length > MAX_ARQUIVOS) fail(400, `Máximo de ${MAX_ARQUIVOS} arquivos.`);
    const anexos = arquivos.map((a) => anexoDe(req, a));
    const abertos = await q(supaAdmin.from('site_tickets').select('id').eq('user_id', req.user.id).in('status', ['aberto', 'atendimento']));
    if (abertos.length >= cfg.max_abertos) fail(409, `Você já tem ${abertos.length} ticket(s) aberto(s). Encerre um antes de abrir outro.`);
    const [t] = await q(supaAdmin.from('site_tickets').insert({
      token: random(24), tipo: b.tipo, assunto: b.assunto, texto, user_id: req.user.id, user_nome: nome(req),
      user_avatar: await avatarDiscord(discordId), discord_id: discordId,
    }).select('*'));
    if (anexos.length) await q(supaAdmin.from('site_ticket_msgs').insert(anexos.map((a) => ({ ticket_id: t.id, autor_id: req.user.id, autor_nome: nome(req), equipe: false, texto: null, ...a }))));
    await evento(t, req, 'abriu');
    await webhook('tickets', `Novo ticket #${t.numero}`, [`**${nomes[t.assunto] || t.assunto}** · ${t.tipo}`, `Por ${nome(req)}`], `${baseUrl()}${caminho(t)}`);
    return { url: caminho(t) };
  }));

  const resumo = (t) => ({
    numero: Number(t.numero), tipo: t.tipo, assunto: nomes[t.assunto] || t.assunto, status: t.status, url: caminho(t),
    resumo: t.texto.slice(0, 140), nome: t.user_nome, atendente: t.atendente_nome, atualizado: t.updated_at, criado: t.created_at, nota: t.nota,
  });

  app.get(`${api}/tickets`, G, h(async (req) => {
    await atualizarNomes();
    await autoFechar();
    const rows = await q(supaAdmin.from('site_tickets').select('*').eq('user_id', req.user.id).order('updated_at', { ascending: false }).limit(50));
    return { tickets: rows.map(resumo) };
  }));

  app.get(`${api}/equipe/tickets`, S, h(async (req) => {
    await presente(req);
    await atualizarNomes();
    await autoFechar();
    const aba = String(req.query.aba || 'novos');
    let query = supaAdmin.from('site_tickets').select('*');
    if (aba === 'meus') query = query.eq('atendente_id', req.user.id).in('status', ['atendimento', 'resolvido']);
    else if (aba === 'resolvidos') query = query.eq('status', 'resolvido');
    else if (aba === 'fechados') query = query.eq('status', 'fechado');
    else if (aba === 'andamento') query = query.eq('status', 'atendimento');
    else query = query.eq('status', 'aberto');
    const rows = await q(query.order('updated_at', { ascending: aba === 'novos' }).limit(100));
    const count = async (status) => q(supaAdmin.from('site_tickets').select('id', { count: 'exact', head: true }).eq('status', status));
    return { tickets: rows.map(resumo), totais: { novos: await count('aberto'), andamento: await count('atendimento') } };
  }));

  // ── um ticket: só o dono e a equipe ──
  async function achar(req) {
    const token = String(req.params.token || '');
    if (!/^[\w-]{20,60}$/.test(token)) fail(404, 'Ticket não encontrado.');
    const t = await q(supaAdmin.from('site_tickets').select('*').eq('token', token).maybeSingle());
    // quem não pode ver recebe a mesma resposta de um ticket que não existe
    if (!t || (t.user_id !== req.user.id && !isStaff(req))) fail(404, 'Ticket não encontrado.');
    return t;
  }
  const atende = (req, t) => isStaff(req) && t.user_id !== req.user.id;

  app.get(`${api}/tickets/:token`, G, rateLimit(90, 60 * 1000), h(async (req) => {
    await presente(req);
    let t = await achar(req);
    await atualizarNomes();
    if (t.status === 'resolvido' && Date.now() - new Date(t.resolvido_em) > (await site()).dias_reabrir * DIA) t = await fechar(null, t);
    const after = Math.max(0, Math.floor(Number(req.query.after) || 0));
    const rows = await q(supaAdmin.from('site_ticket_msgs').select('*').eq('ticket_id', t.id).gt('id', after).order('id', { ascending: true }).limit(200));
    const msgs = [];
    for (const m of rows) {
      msgs.push({
        id: Number(m.id), nome: m.autor_nome, equipe: m.equipe, meu: m.autor_id === req.user.id, texto: m.texto, tipo: m.anexo_tipo,
        url: await assinar(m.anexo_path), baixar: await assinar(m.anexo_path, true), em: m.created_at,
      });
    }
    const out = {
      ticket: {
        numero: Number(t.numero), tipo: t.tipo, assunto: nomes[t.assunto] || t.assunto, texto: t.texto, status: t.status, nota: t.nota,
        criado: t.created_at, atendente: t.atendente_nome, dono: t.user_id === req.user.id, meu_atendimento: t.atendente_id === req.user.id,
        anexos_apagados: t.anexos_apagados, pode_reabrir: t.status === 'resolvido',
      },
      msgs,
      // para o cliente: o atendente está online? para a equipe: o cliente está online?
      online: atende(req, t) ? await online(t.user_id) : await online(t.atendente_id),
    };
    if (atende(req, t)) {
      const dono = await q(supaAdmin.from('panel_admins').select('email,nome').eq('user_id', t.user_id).maybeSingle());
      out.cliente = { nome: t.user_nome, avatar: t.user_avatar, email: dono?.email || null, discord_id: t.discord_id, dm: `https://discord.com/users/${t.discord_id}` };
      out.eventos = (await q(supaAdmin.from('site_ticket_events').select('actor_nome,acao,detalhe,created_at').eq('ticket_id', t.id).order('created_at', { ascending: true }).limit(100)));
    }
    return out;
  }));

  app.post(`${api}/tickets/:token/mensagens`, G, rateLimit(40, 60 * 1000), h(async (req) => {
    const t = await achar(req);
    if (t.status === 'fechado') fail(409, 'Este ticket está fechado.');
    const equipe = atende(req, t);
    // só quem assumiu (ou dev/admin) responde pela equipe
    if (equipe && t.atendente_id !== req.user.id && !BOSS.includes(req.admin.role)) fail(403, 'Assuma o ticket para responder.');
    const texto = str(req.body?.texto, 2000);
    const anexo = req.body?.anexo ? anexoDe(req, req.body.anexo) : {};
    if (!texto && !anexo.anexo_path) fail(400, 'Escreva uma mensagem.');
    if (anexo.anexo_path) {
      const n = await q(supaAdmin.from('site_ticket_msgs').select('id', { count: 'exact', head: true }).eq('ticket_id', t.id).gt('anexo_path', ''));
      if (n >= MAX_ARQUIVOS_TICKET) fail(409, 'Este ticket já atingiu o limite de arquivos.');
    }
    await q(supaAdmin.from('site_ticket_msgs').insert({ ticket_id: t.id, autor_id: req.user.id, autor_nome: nome(req), equipe, texto: texto || null, ...anexo }));
    await q(supaAdmin.from('site_tickets').update({ updated_at: now() }).eq('id', t.id));
    return {};
  }));

  // ── encerrar e calcular o pagamento ──
  async function calcular(t) {
    if (!t.atendente_id) return;
    const msgs = await q(supaAdmin.from('site_ticket_msgs').select('*').eq('ticket_id', t.id).order('id', { ascending: true }).limit(500));
    const desde = new Date(new Date(t.created_at).getTime() - 24 * HORA).toISOString();
    const par = await q(supaAdmin.from('site_tickets').select('id', { count: 'exact', head: true }).eq('user_id', t.user_id).eq('atendente_id', t.atendente_id).gt('created_at', desde).lte('created_at', t.created_at));
    const cfg = await c.config();
    const r = avaliar(medir(t, msgs, { parHoje: par }), cfg);
    const atual = await q(supaAdmin.from('salary_entries').select('id,status').eq('ticket_id', t.id).maybeSingle());
    if (atual) {
      // só recalcula enquanto ninguém decidiu
      await q(supaAdmin.from('salary_entries').update({ valor_cents: r.valor, regras: r.itens, modo: cfg.modo }).eq('id', atual.id).eq('status', 'analise'));
    } else {
      await q(supaAdmin.from('salary_entries').insert({ user_id: t.atendente_id, ticket_id: t.id, valor_cents: r.valor, regras: r.itens, modo: cfg.modo }));
    }
  }

  async function fechar(req, t) {
    const rows = await q(supaAdmin.from('site_tickets').update({ status: 'fechado', fechado_em: now(), updated_at: now() }).eq('id', t.id).neq('status', 'fechado').select('*'));
    if (!rows.length) return { ...t, status: 'fechado' };
    await evento(t, req, req ? 'fechou' : 'fechou automaticamente');
    await calcular(rows[0]);
    await webhook('tickets', `Ticket #${t.numero} fechado`, [t.atendente_nome ? `Atendente: ${t.atendente_nome}` : 'Sem atendente'], `${baseUrl()}${caminho(t)}`);
    return rows[0];
  }

  async function autoFechar() {
    const limite = new Date(Date.now() - (await site()).dias_reabrir * DIA).toISOString();
    const rows = await q(supaAdmin.from('site_tickets').select('*').eq('status', 'resolvido').lt('resolvido_em', limite).limit(10));
    for (const t of rows) await fechar(null, t);
  }

  app.post(`${api}/tickets/:token/acao`, G, rateLimit(30, 60 * 1000), h(async (req) => {
    const t = await achar(req);
    const acao = String(req.body?.acao || '');
    const equipe = atende(req, t);
    const chefe = equipe && BOSS.includes(req.admin.role);
    const responsavel = equipe && (t.atendente_id === req.user.id || chefe);

    if (acao === 'assumir') {
      if (!equipe) fail(403, 'Você não pode assumir este ticket.');
      // a condição no próprio UPDATE garante que só uma pessoa consiga
      const rows = await q(supaAdmin.from('site_tickets').update({ atendente_id: req.user.id, atendente_nome: nome(req), status: 'atendimento', assumido_em: now(), updated_at: now() })
        .eq('id', t.id).eq('status', 'aberto').is('atendente_id', null).select('id'));
      if (!rows.length) fail(409, 'Outra pessoa já assumiu este ticket.');
      await evento(t, req, 'assumiu');
    } else if (acao === 'transferir') {
      if (!chefe) fail(403, 'Só dev e admin transferem.');
      if (t.status === 'fechado') fail(409, 'Este ticket está fechado.');
      const alvo = await q(supaAdmin.from('panel_admins').select('user_id,nome,role,ativo').eq('user_id', c.uuid(req.body?.para)).maybeSingle());
      if (!alvo || !STAFF.includes(alvo.role) || !alvo.ativo || alvo.user_id === t.user_id) fail(400, 'Escolha alguém da equipe.');
      await q(supaAdmin.from('site_tickets').update({ atendente_id: alvo.user_id, atendente_nome: alvo.nome, status: 'atendimento', resolvido_em: null, transferencias: t.transferencias + (t.atendente_id ? 1 : 0), updated_at: now() }).eq('id', t.id));
      await evento(t, req, 'transferiu', alvo.nome);
    } else if (acao === 'resolver') {
      if (!responsavel) fail(403, 'Só quem está atendendo pode marcar como resolvido.');
      const rows = await q(supaAdmin.from('site_tickets').update({ status: 'resolvido', resolvido_em: now(), updated_at: now() }).eq('id', t.id).eq('status', 'atendimento').select('id'));
      if (!rows.length) fail(409, 'Este ticket não está em atendimento.');
      await evento(t, req, 'marcou como resolvido');
      await notify(t.user_id, 'system', `Ticket #${t.numero} resolvido`, `Confira a resposta. Você tem ${(await site()).dias_reabrir} dia(s) para reabrir.`);
    } else if (acao === 'reabrir') {
      if (t.user_id !== req.user.id) fail(403, 'Só quem abriu pode reabrir.');
      const rows = await q(supaAdmin.from('site_tickets').update({ status: t.atendente_id ? 'atendimento' : 'aberto', resolvido_em: null, reaberturas: t.reaberturas + 1, updated_at: now() }).eq('id', t.id).eq('status', 'resolvido').select('id'));
      if (!rows.length) fail(409, 'Este ticket não pode ser reaberto.');
      await evento(t, req, 'reabriu');
    } else if (acao === 'fechar') {
      if (t.user_id !== req.user.id && !responsavel) fail(403, 'Você não pode fechar este ticket.');
      if (t.status === 'fechado') fail(409, 'Este ticket já está fechado.');
      await fechar(req, t);
    } else if (acao === 'avaliar') {
      if (t.user_id !== req.user.id) fail(403, 'Só quem abriu pode avaliar.');
      const nota = Number(req.body?.nota);
      if (!Number.isInteger(nota) || nota < 1 || nota > 5) fail(400, 'Nota de 1 a 5.');
      const rows = await q(supaAdmin.from('site_tickets').update({ nota }).eq('id', t.id).eq('status', 'fechado').is('nota', null).select('*'));
      if (!rows.length) fail(409, 'Este ticket já foi avaliado ou ainda está aberto.');
      await evento(t, req, 'avaliou', String(nota));
      await calcular(rows[0]);
    } else fail(400, 'Ação inválida.');
    return {};
  }));

  app.get(`${api}/equipe/membros`, guard(BOSS), h(async () => ({
    membros: (await q(supaAdmin.from('panel_admins').select('user_id,nome,role').eq('ativo', true).in('role', STAFF).order('nome'))).map((m) => ({ id: m.user_id, nome: m.nome, cargo: m.role })),
  })));

  // conversa em texto para baixar (dono e equipe)
  app.get(`${api}/tickets/:token/historico`, G, rateLimit(10, 60 * 1000), h(async (req, res) => {
    const t = await achar(req);
    await atualizarNomes();
    const msgs = await q(supaAdmin.from('site_ticket_msgs').select('*').eq('ticket_id', t.id).order('id', { ascending: true }).limit(2000));
    const eventos = await q(supaAdmin.from('site_ticket_events').select('*').eq('ticket_id', t.id).order('created_at', { ascending: true }).limit(200));
    const d = (x) => new Date(x).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    const txt = [
      `Frio · Ticket #${t.numero} · ${nomes[t.assunto] || t.assunto} (${t.tipo})`,
      `Aberto por ${t.user_nome} em ${d(t.created_at)}`, `Atendente: ${t.atendente_nome || '—'} · Situação: ${t.status}${t.nota ? ` · Nota ${t.nota}` : ''}`,
      '', t.texto, '', '— Conversa —',
      ...msgs.map((m) => `[${d(m.created_at)}] ${m.autor_nome}${m.equipe ? ' (equipe)' : ''}: ${m.texto || ''}${m.anexo_path ? ' [arquivo]' : ''}`),
      '', '— Registro —', ...eventos.map((e) => `[${d(e.created_at)}] ${e.actor_nome} ${e.acao}${e.detalhe ? `: ${e.detalhe}` : ''}`),
    ].join('\n');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="ticket-${Number(t.numero)}.txt"`);
    res.send('\ufeff' + txt);
  }));

  // registro geral para dev e admin
  app.get(`${api}/equipe/logs`, guard(BOSS), h(async (req) => {
    const rows = await q(supaAdmin.from('site_ticket_events').select('*').order('created_at', { ascending: false }).limit(150));
    const ids = [...new Set(rows.map((r) => r.ticket_id))];
    const ts = ids.length ? await q(supaAdmin.from('site_tickets').select('id,numero,tipo,discord_id,token').in('id', ids)) : [];
    const map = new Map(ts.map((t) => [t.id, t]));
    return { logs: rows.map((r) => ({ quem: r.actor_nome, acao: r.acao, detalhe: r.detalhe, em: r.created_at, numero: Number(map.get(r.ticket_id)?.numero || 0), url: map.get(r.ticket_id) ? caminho(map.get(r.ticket_id)) : null })) };
  }));

  // limpeza diária: fecha os resolvidos antigos e apaga anexos de tickets fechados há mais de 30 dias
  async function limpar() {
    await autoFechar();
    const limite = new Date(Date.now() - (await site()).dias_anexos * DIA).toISOString();
    const rows = await q(supaAdmin.from('site_tickets').select('id').eq('status', 'fechado').eq('anexos_apagados', false).lt('fechado_em', limite).limit(50));
    for (const t of rows) {
      const files = (await q(supaAdmin.from('site_ticket_msgs').select('anexo_path').eq('ticket_id', t.id).gt('anexo_path', ''))).map((m) => m.anexo_path);
      if (files.length) {
        const { error } = await supaAdmin.storage.from(BUCKET).remove(files);
        if (error) { console.error('[TICKET LIMPEZA]', error.message); continue; }
        await q(supaAdmin.from('site_ticket_msgs').update({ anexo_path: null, texto: '[arquivo apagado pela limpeza automática]' }).eq('ticket_id', t.id).gt('anexo_path', ''));
      }
      await q(supaAdmin.from('site_tickets').update({ anexos_apagados: true }).eq('id', t.id));
    }
  }

  return { limpar, calcular };
};
module.exports.ASSUNTOS = ASSUNTOS;
