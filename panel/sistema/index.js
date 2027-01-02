'use strict';
// Dev e Dono: logs por categoria com webhooks, temas, saúde do sistema e respostas prontas.
const path = require('path');
const { TEMAS, ativo } = require('../public/assets/temas/datas');
const manager = require('./manager');

const CATEGORIAS = {
  seguranca: 'Segurança', acessos: 'Acessos', usuarios: 'Usuários', tickets: 'Tickets', pagamentos: 'Pagamentos',
  keys: 'Keys e planos', loja: 'Loja', academy: 'Academy', sistema: 'Sistema',
};
const WEBHOOK = /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d{15,25}\/[\w-]{30,200}$/;
const RESPOSTAS = [
  'Olá! Recebi seu ticket e já vou verificar.',
  'Pode enviar uma foto ou um vídeo mostrando o que acontece?',
  'Qual é o ID do servidor onde o problema aparece?',
  'Confira se o cargo do bot está acima do cargo que ele precisa entregar.',
  'Fiz o ajuste. Pode testar de novo e me dizer se funcionou?',
  'Que bom que deu certo! Se precisar, é só chamar.',
];

function categoria(action) {
  const a = String(action || '').toLowerCase();
  if (/failed|denied|acesso_negado|kill|nuke|force_leave|maintenance|bloque|csrf|suspeit/.test(a)) return 'seguranca';
  if (/salario|pagamento|\/pagar/.test(a)) return 'pagamentos';
  if (/ticket/.test(a)) return 'tickets';
  if (/login|logout|register|confirm|password|session|oauth|\/auth\//.test(a)) return 'acessos';
  if (/academy/.test(a)) return 'academy';
  if (/key|pack|premium|resgat|redeem/.test(a)) return 'keys';
  if (/store|product|order|coupon|stock|campaign|loyalty/.test(a)) return 'loja';
  if (/user|usuario|profile|\/api\/me/.test(a)) return 'usuarios';
  return 'sistema';
}
// pedidos da Academy que deram certo já aparecem no registro próprio dela
const repetido = (r) => r.success !== false && /^(POST|PUT|PATCH|DELETE)_\/api\/academy/.test(r.action);
const daAcademy = (categoriaOriginal, action) => (categoriaOriginal === 'seguranca' ? 'seguranca' : categoria(action) === 'acessos' ? 'acessos' : 'academy');
const ASSUNTOS = { security: 'Frio Security', tickets: 'Frio Tickets', sallers: 'Frio Sallers', academy: 'Frio Academy', conta: 'Conta e acesso', outro: 'Outro' };
const PADRAO = {
  aviso_ativo: false, aviso_texto: '', cadastro_aberto: true, tickets_abertos: true,
  max_abertos: 3, dias_reabrir: 3, dias_anexos: 30, assuntos: ASSUNTOS, tentativas_login: 8, minutos_bloqueio: 15,
};
const NUMEROS = { max_abertos: [1, 10, 'Tickets abertos por pessoa'], dias_reabrir: [1, 30, 'Dias para reabrir'], dias_anexos: [7, 365, 'Dias para guardar anexos'], tentativas_login: [3, 20, 'Tentativas de login'], minutos_bloqueio: [5, 120, 'Minutos de bloqueio'] };
const slug = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
const mascarar = (email) => String(email || '').replace(/^(.)[^@]*(@.*)$/, '$1***$2');

module.exports = function sistema(app, deps) {
  const { supaAdmin, requireAuth, csrfProtect, rateLimit, audit } = deps;
  let cache = new Map();

  async function ler(key, padrao) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < 30000) return hit.value;
    const { data, error } = await supaAdmin.from('site_settings').select('value').eq('key', key).maybeSingle();
    if (error) { console.error('[SISTEMA] rode sql/sistema.sql:', error.message); return padrao; }
    const value = data ? data.value : padrao;
    cache.set(key, { at: Date.now(), value });
    return value;
  }
  async function gravar(key, value) {
    const { error } = await supaAdmin.from('site_settings').upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' });
    if (error) throw new Error(error.message);
    cache.delete(key);
  }

  /* Manda o evento para o webhook da categoria. Nunca leva IP, e o e-mail vai mascarado. */
  async function registrar(cat, titulo, linhas = [], link) {
    try {
      const url = (await ler('webhooks', {}))[cat];
      if (!url || !WEBHOOK.test(url)) return;
      await fetch(url, {
        method: 'POST', headers: { 'content-type': 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(2500),
        body: JSON.stringify({ allowed_mentions: { parse: [] }, embeds: [{ title: `${CATEGORIAS[cat]} · ${titulo}`.slice(0, 200), description: linhas.filter(Boolean).join('\n').slice(0, 1500), url: link || undefined, color: cat === 'seguranca' ? 0xdc2626 : 0x3d6fd1, timestamp: new Date().toISOString() }] }),
      });
    } catch (e) { console.error('[SISTEMA WEBHOOK]', e.message); }
  }

  const guard = (roles) => (req, res, next) => requireAuth(req, res, () => {
    req._audited = true;
    if (!roles.includes(req.admin.role)) return res.status(403).json({ ok: false, error: 'Você não tem permissão para isso.' });
    return csrfProtect(req, res, next);
  });
  const h = (fn) => async (req, res) => {
    try { res.json({ ok: true, ...(await fn(req, res)) }); } catch (e) {
      if (e.status) return res.status(e.status).json({ ok: false, error: e.message });
      console.error(`[SISTEMA] ${req.path}:`, e.message);
      res.status(500).json({ ok: false, error: 'Não foi possível concluir. Tente novamente.' });
    }
  };
  const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
  const q = async (query) => { const r = await query; if (r.error) throw new Error(r.error.message); return r.count ?? r.data; };
  const GESTAO = guard(['dev', 'admin']); // Dono, Dev e Administrador
  const EQUIPE = guard(['dev', 'admin', 'funcionario']);
  const api = '/api/sistema';

  const site = async () => ({ ...PADRAO, ...(await ler('site', {})) });

  // ── configurações gerais do site ──
  app.get(`${api}/site`, GESTAO, h(async () => ({ site: await site() })));
  app.put(`${api}/site`, GESTAO, rateLimit(60, 60 * 60 * 1000), h(async (req) => {
    const b = req.body || {};
    const novo = await site();
    for (const k of ['aviso_ativo', 'cadastro_aberto', 'tickets_abertos']) if (b[k] !== undefined) novo[k] = b[k] === true;
    if (b.aviso_texto !== undefined) novo.aviso_texto = String(b.aviso_texto).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200);
    for (const [k, [min, max, nome]] of Object.entries(NUMEROS)) {
      if (b[k] === undefined) continue;
      const n = Number(b[k]);
      if (!Number.isInteger(n) || n < min || n > max) fail(`${nome}: use um número de ${min} a ${max}.`);
      novo[k] = n;
    }
    if (b.assuntos !== undefined) {
      const nomes = (Array.isArray(b.assuntos) ? b.assuntos : []).map((x) => String(x).trim().slice(0, 40)).filter(Boolean).slice(0, 15);
      if (!nomes.length) fail('Deixe pelo menos um assunto.');
      // mantém o código dos assuntos que já existiam, para os tickets antigos continuarem certos
      const antigos = new Map(Object.entries({ ...ASSUNTOS, ...novo.assuntos }).map(([k, v]) => [v, k]));
      novo.assuntos = Object.fromEntries(nomes.map((nome, i) => [antigos.get(nome) || slug(nome) || `assunto-${i + 1}`, nome]));
    }
    await gravar('site', novo);
    await audit(req, 'configuracao_do_site_alterada', { metadata: { reason: Object.keys(b).join(',') } });
    return { site: novo };
  }));

  // ── perfil do bot (só Dono e Dev) ──
  const DONO = guard(['dev']);
  const lerMeta = async (chave) => {
    const linha = await q(supaAdmin.from('bot_meta').select('value').eq('key', chave).maybeSingle());
    try { return JSON.parse(linha?.value || '{}'); } catch { return {}; }
  };
  app.get(`${api}/manager`, DONO, h(async () => ({ config: { ...manager.PADRAO, ...(await lerMeta('manager_config')) }, estado: await lerMeta('manager_estado') })));
  app.put(`${api}/manager`, DONO, rateLimit(30, 60 * 60 * 1000), h(async (req) => {
    const config = manager.validar(req.body || {}, { ...manager.PADRAO, ...(await lerMeta('manager_config')) }, fail);
    config.salvo_em = Date.now();
    await q(supaAdmin.from('bot_meta').upsert({ key: 'manager_config', value: JSON.stringify(config), updated_at: new Date().toISOString() }, { onConflict: 'key' }));
    await audit(req, 'perfil_do_bot_alterado', { metadata: { reason: Object.keys(req.body || {}).join(',') } });
    return { config };
  }));

  // ── logs ──
  app.get(`${api}/logs`, GESTAO, rateLimit(120, 60 * 1000), h(async (req) => {
    const cat = Object.hasOwn(CATEGORIAS, req.query.cat) ? req.query.cat : '';
    const antes = Number.isFinite(Date.parse(req.query.antes)) ? new Date(req.query.antes).toISOString() : new Date(Date.now() + 60000).toISOString();
    const busca = String(req.query.busca || '').toLowerCase().slice(0, 60);
    const fontes = [];
    const painel = await q(supaAdmin.from('site_audit_log').select('action,actor_email,ip,success,error_reason,created_at').lt('created_at', antes).order('created_at', { ascending: false }).limit(cat ? 500 : 100));
    fontes.push(...painel.filter((r) => !repetido(r)).map((r) => ({ cat: categoria(r.action), acao: r.action, quem: r.actor_email || 'visitante', ip: r.ip, ok: r.success !== false, detalhe: r.error_reason, em: r.created_at })));
    if (!cat || cat === 'tickets') {
      const ev = await q(supaAdmin.from('site_ticket_events').select('actor_nome,acao,detalhe,created_at').lt('created_at', antes).order('created_at', { ascending: false }).limit(100));
      fontes.push(...ev.map((r) => ({ cat: 'tickets', acao: r.acao, quem: r.actor_nome, ok: true, detalhe: r.detalhe, em: r.created_at })));
    }
    if (!cat || ['academy', 'seguranca', 'acessos'].includes(cat)) {
      const ac = await supaAdmin.from('academy_audit').select('actor_name,action,category,result,reason,created_at').lt('created_at', antes).order('created_at', { ascending: false }).limit(100);
      fontes.push(...(ac.data || []).map((r) => ({ cat: daAcademy(r.category, r.action), acao: r.action, quem: r.actor_name, ok: r.result === 'ok', detalhe: r.reason, em: r.created_at })));
    }
    const lista = fontes
      .filter((r) => (!cat || r.cat === cat) && (!busca || `${r.acao} ${r.quem} ${r.detalhe || ''} ${r.ip || ''}`.toLowerCase().includes(busca)))
      .sort((a, b) => new Date(b.em) - new Date(a.em)).slice(0, 100);
    return { logs: lista, categorias: CATEGORIAS, proximo: lista.length === 100 ? lista[99].em : null };
  }));

  // o endereço do webhook nunca volta para o navegador
  app.get(`${api}/webhooks`, GESTAO, h(async () => {
    const w = await ler('webhooks', {});
    return { categorias: Object.entries(CATEGORIAS).map(([id, nome]) => ({ id, nome, final: w[id] ? w[id].slice(-6) : null })) };
  }));
  app.put(`${api}/webhooks`, GESTAO, rateLimit(30, 60 * 60 * 1000), h(async (req) => {
    const { categoria: cat, url } = req.body || {};
    if (!Object.hasOwn(CATEGORIAS, cat)) fail('Categoria inválida.');
    const w = { ...(await ler('webhooks', {})) };
    if (!url) delete w[cat];
    else { if (!WEBHOOK.test(String(url))) fail('Use um endereço de webhook do Discord.'); w[cat] = String(url); }
    await gravar('webhooks', w);
    await audit(req, 'webhook_de_log_alterado', { metadata: { reason: cat } });
    if (url) await registrar(cat, 'Webhook conectado', ['Os próximos eventos desta categoria chegam aqui.']);
    return {};
  }));

  // ── temas ──
  app.get('/temas-config.js', async (req, res) => {
    const cfg = await ler('temas', { ativo: true, off: [] }).catch(() => ({}));
    res.type('application/javascript');
    res.setHeader('Cache-Control', 'public, max-age=60');
    const geral = await site().catch(() => PADRAO);
    res.send(`window.FRIO_TEMAS=${JSON.stringify({
      ativo: cfg.ativo !== false, off: (cfg.off || []).filter((x) => TEMAS.some((t) => t.id === x)),
      aviso: geral.aviso_ativo ? geral.aviso_texto : '',
    }).replace(/</g, '\\u003c')};`);
  });
  app.get(`${api}/temas`, GESTAO, h(async () => {
    const cfg = await ler('temas', { ativo: true, off: [] });
    return { ativo: cfg.ativo !== false, agora: ativo(cfg)?.id || null, temas: TEMAS.map((t) => ({ id: t.id, icone: t.icones[0], nome: t.nome, cor: t.cor, cor2: t.cor2, quando: t.quando, ligado: !(cfg.off || []).includes(t.id) })) };
  }));
  app.put(`${api}/temas`, GESTAO, rateLimit(60, 60 * 1000), h(async (req) => {
    const off = (Array.isArray(req.body?.off) ? req.body.off : []).filter((x) => TEMAS.some((t) => t.id === x));
    await gravar('temas', { ativo: req.body?.ativo !== false, off: [...new Set(off)] });
    await audit(req, 'temas_alterados', {});
    return {};
  }));

  // ── respostas prontas ──
  app.get(`${api}/respostas`, EQUIPE, h(async () => ({ respostas: await ler('respostas', RESPOSTAS) })));
  app.put(`${api}/respostas`, GESTAO, rateLimit(30, 60 * 60 * 1000), h(async (req) => {
    const lista = (Array.isArray(req.body?.respostas) ? req.body.respostas : []).map((x) => String(x).trim().slice(0, 500)).filter(Boolean).slice(0, 30);
    await gravar('respostas', lista);
    await audit(req, 'respostas_prontas_alteradas', {});
    return {};
  }));

  // ── saúde do sistema (só diz se está configurado; nunca mostra valores) ──
  app.get(`${api}/saude`, GESTAO, rateLimit(30, 60 * 1000), h(async () => {
    const dia = new Date(Date.now() - 86400000).toISOString();
    const conta = async (tabela, f = (x) => x) => {
      const r = await f(supaAdmin.from(tabela).select('*', { count: 'exact', head: true }));
      return r.error ? null : r.count;
    };
    const t0 = Date.now();
    const usuarios = await conta('panel_admins');
    const banco = { ok: usuarios !== null, ms: Date.now() - t0 };
    const env = (n, min = 1) => String(process.env[n] || '').length >= min;
    return {
      banco,
      numeros: {
        'Usuários': usuarios, 'Sessões ativas': await conta('active_sessions'),
        'Tickets abertos': await conta('site_tickets', (x) => x.in('status', ['aberto', 'atendimento'])),
        'Falhas em 24 h': await conta('site_audit_log', (x) => x.eq('success', false).gte('created_at', dia)),
        'Logins recusados em 24 h': await conta('site_audit_log', (x) => x.eq('action', 'login_failed').gte('created_at', dia)),
        'Registros de log': await conta('site_audit_log'),
      },
      itens: [
        ['Banco de dados', banco.ok], ['Bot do Discord (token)', env('DISCORD_TOKEN')], ['Login com Discord', env('DISCORD_CLIENT_SECRET')],
        ['Chave da API do bot (24+ caracteres)', env('PANEL_API_TOKEN', 24)], ['Limpeza diária (CRON_SECRET)', env('CRON_SECRET')],
        ['Segredo do login (OAUTH_STATE_SECRET)', env('OAUTH_STATE_SECRET', 2)],
      ].map(([nome, ok]) => ({ nome, ok })),
      tema: ativo(await ler('temas', {}))?.nome || null,
    };
  }));

  app.get(['/central', '/central/:aba'], deps.page);
  // endereços antigos levam para a Central
  for (const [de, para] of Object.entries({ '/dev/logs': 'logs', '/dev/temas': 'aparencia', '/dev/saude': 'visao', '/equipe/respostas': 'atendimento', '/salario/configurar': 'atendimento' })) app.get(de, (req, res) => res.redirect(`/central/${para}`));

  return {
    registrar,
    site,
    doAudit: (row) => (repetido(row) ? null : registrar(categoria(row.action), row.action, [
      row.actor_email ? `Por ${mascarar(row.actor_email)}` : null, row.success === false ? `Falhou${row.error_reason ? `: ${row.error_reason}` : ''}` : null,
    ])),
    doAcademy: (cat, action, quem, ok) => registrar(daAcademy(cat, action), action, [quem ? `Por ${quem}` : null, ok ? null : 'Falhou']),
  };
};
module.exports.categoria = categoria;
