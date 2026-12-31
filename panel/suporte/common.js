'use strict';
// Utilidades compartilhadas pelos tickets e pelo salário.
const crypto = require('crypto');

module.exports = function common(deps) {
  const { supaAdmin, requireAuth, csrfProtect } = deps;
  const STAFF = ['dev', 'admin', 'funcionario'];
  const BOSS = ['dev', 'admin'];
  const BUCKET = 'tickets';

  class HttpError extends Error {
    constructor(status, message, code) { super(message); this.status = status; this.code = code; }
  }
  const fail = (status, message, code) => { throw new HttpError(status, message, code); };

  async function q(query) {
    const r = await query;
    if (r.error) { const e = new Error(r.error.message); e.dbCode = r.error.code; throw e; }
    return r.count !== undefined && r.count !== null && r.data === null ? r.count : r.data;
  }

  const str = (v, max, min = 0, label = 'Campo') => {
    const s = typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim() : '';
    if (s.length < min) fail(400, min === 1 ? `${label} é obrigatório.` : `${label}: escreva pelo menos ${min} caracteres.`);
    if (s.length > max) fail(400, `${label}: máximo de ${max} caracteres.`);
    return s;
  };
  const random = (n = 18) => crypto.randomBytes(n).toString('base64url');
  const now = () => new Date().toISOString();

  // Toda rota exige sessão; POST/PUT/PATCH/DELETE exigem também o token CSRF.
  const guard = (roles) => (req, res, next) => {
    requireAuth(req, res, () => {
      req._audited = true; // o suporte tem histórico próprio; não enche o log do painel
      if (roles && !roles.includes(req.admin.role)) return res.status(403).json({ ok: false, error: 'Você não tem permissão para isso.' });
      return csrfProtect(req, res, next);
    });
  };

  const h = (fn) => async (req, res) => {
    try {
      const out = await fn(req, res);
      if (!res.headersSent) res.json({ ok: true, ...(out || {}) });
    } catch (e) {
      if (e instanceof HttpError) return res.status(e.status).json({ ok: false, error: e.message, code: e.code });
      if (e.dbCode === '42P01' || e.dbCode === 'PGRST205') {
        console.error('[SUPORTE] rode sql/suporte.sql:', e.message);
        return res.status(503).json({ ok: false, error: 'Esta área ainda não está disponível.' });
      }
      console.error(`[SUPORTE] ${req.method} ${req.path}:`, e.message);
      res.status(500).json({ ok: false, error: 'Não foi possível concluir. Tente novamente.' });
    }
  };

  // Só endereços de webhook do próprio Discord (impede usar o servidor para chamar outros lugares).
  const WEBHOOK = /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d{15,25}\/[\w-]{30,200}$/;
  async function config() {
    const row = await q(supaAdmin.from('salary_config').select('*').eq('id', 1).maybeSingle());
    return row || { base_cents: 200, max_ticket_cents: 500, max_mes_cents: 50000, modo: 'equilibrada', webhook_tickets: null, webhook_salario: null };
  }
  async function webhook(kind, title, lines, link) {
    try {
      const url = (await config())[kind === 'salario' ? 'webhook_salario' : 'webhook_tickets'];
      if (!url || !WEBHOOK.test(url)) return;
      await fetch(url, {
        method: 'POST', headers: { 'content-type': 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(3000),
        body: JSON.stringify({ allowed_mentions: { parse: [] }, embeds: [{ title: String(title).slice(0, 200), description: lines.filter(Boolean).join('\n').slice(0, 1500), url: link || undefined, color: 0x3d6fd1, timestamp: now() }] }),
      });
    } catch (e) { console.error('[SUPORTE WEBHOOK]', e.message); }
  }

  return { ...deps, STAFF, BOSS, BUCKET, HttpError, fail, q, str, random, now, guard, h, config, webhook, WEBHOOK };
};
