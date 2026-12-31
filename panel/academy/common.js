// Frio Academy — utilidades compartilhadas: permissões, auditoria, notificações e armazenamento.
const crypto = require('crypto');

const PERMISSIONS = ['overview', 'courses', 'quizzes', 'keys', 'students', 'moderation', 'achievements',
  'stats', 'logs', 'library', 'automations', 'security', 'settings'];
const BUCKET = 'academy';
const PUBLIC_BUCKET = 'academy-public';

const DEFAULT_SETTINGS = {
  about: 'A Frio desenvolve sistemas para comunidades no Discord. A Frio Academy é o espaço de aprendizagem da empresa.',
  support_url: '',
  comments_enabled: true,
  key_max_uses: 1,
  key_expires_days: 0,
  key_access_days: 0,
  key_transferable: false,
  home: null,
};

module.exports = function createCommon(deps) {
  const { supaAdmin, requireAuth, csrfProtect, clientIp, sha256 } = deps;
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  class HttpError extends Error {
    constructor(status, message, code) { super(message); this.status = status; this.code = code; }
  }
  const fail = (status, message, code) => { throw new HttpError(status, message, code); };

  // Toda consulta passa por aqui: erro do banco nunca é ignorado em silêncio.
  async function q(query) {
    const r = await query;
    if (r.error) {
      const e = new Error(r.error.message); e.dbCode = r.error.code; throw e;
    }
    return r.count !== undefined && r.count !== null && r.data === null ? r.count : r.data;
  }
  async function page(query, pageNo, size = 30) {
    const r = await query.range((pageNo - 1) * size, pageNo * size - 1);
    if (r.error) throw new Error(r.error.message);
    return { items: r.data || [], total: r.count || 0, page: pageNo, pages: Math.max(1, Math.ceil((r.count || 0) / size)) };
  }

  // O Supabase devolve no máximo 1000 linhas por consulta: lê em blocos até acabar.
  async function all(build, max = 50000) {
    const out = [];
    for (let from = 0; from < max; from += 1000) {
      const rows = await q(build().range(from, from + 999));
      out.push(...rows);
      if (rows.length < 1000) break;
    }
    return out;
  }

  // ── validação de entrada ──
  const str = (v, max = 200, required = false, label = 'Campo') => {
    const s = v === undefined || v === null ? '' : String(v).trim();
    if (required && !s) fail(400, `${label} é obrigatório.`);
    if (s.length > max) fail(400, `${label}: máximo de ${max} caracteres.`);
    return s || null;
  };
  const num = (v, def, min, max) => {
    const n = Number(v);
    if (v === '' || v === null || v === undefined || !Number.isFinite(n)) return def;
    return Math.min(Math.max(n, min), max);
  };
  const int = (v, def, min, max) => Math.round(num(v, def, min, max));
  const bool = (v) => v === true || v === 'true';
  const date = (v) => {
    if (!v) return null;
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) fail(400, 'Data inválida.');
    return d.toISOString();
  };
  const uuid = (v, label = 'Identificador') => {
    if (!UUID.test(String(v || ''))) fail(400, `${label} inválido.`);
    return String(v).toLowerCase();
  };
  const oneOf = (v, list, def) => (list.includes(v) ? v : def);
  const url = (v, label = 'Link') => {
    const s = str(v, 600, false, label);
    if (s && !/^https:\/\/[^\s"'<>]+$/i.test(s)) fail(400, `${label}: use um endereço começando com https://`);
    return s;
  };

  const live = (row) => !!row && !row.deleted_at && row.published && (!row.publish_at || new Date(row.publish_at) <= new Date());
  const courseLive = (c) => !!c && !c.deleted_at && c.status === 'published' && (!c.publish_at || new Date(c.publish_at) <= new Date());
  const activeEnrollment = (e) => !!e && !e.revoked_at && (!e.expires_at || new Date(e.expires_at) > new Date());

  async function audit(req, action, category, o = {}) {
    try {
      await q(supaAdmin.from('academy_audit').insert({
        actor_id: o.system ? null : req?.user?.id || null,
        actor_name: o.system ? 'Sistema' : String(o.actorName || req?.admin?.nome || req?.user?.email || 'Visitante').slice(0, 80),
        actor_role: o.system ? 'system' : req?.academy?.role || 'student',
        action: String(action).slice(0, 80), category,
        result: o.result || 'ok', reason: o.reason ? String(o.reason).slice(0, 500) : null,
        target: o.target ? String(o.target).slice(0, 120) : null,
        context: { ...(o.context || {}), ip_hash: req ? sha256(clientIp(req)).slice(0, 16) : undefined },
      }));
      await deps.onAudit?.(category === 'seguranca' ? 'seguranca' : 'academy', String(action).slice(0, 80), o.system ? 'Sistema' : String(o.actorName || req?.admin?.nome || 'Visitante').slice(0, 80), (o.result || 'ok') === 'ok');
    } catch (e) { console.error('[ACADEMY AUDIT]', e.message); }
  }

  async function notify(userIds, type, title, body, link) {
    let ids = [...new Set([].concat(userIds))].filter(Boolean);
    // quem silenciou este tipo de aviso fica de fora (sem a tabela de perfis, todos recebem)
    if (['course', 'lesson', 'quiz', 'announcement'].includes(type) && ids.length) {
      try {
        const muted = new Set();
        for (let i = 0; i < ids.length; i += 200) {
          const rows = await q(supaAdmin.from('academy_profiles').select('user_id,prefs').in('user_id', ids.slice(i, i + 200)));
          for (const r of rows) if (r.prefs?.mute?.includes(type)) muted.add(r.user_id);
        }
        ids = ids.filter((id) => !muted.has(id));
      } catch (e) { console.error('[ACADEMY NOTIFY]', e.message); }
    }
    try {
      for (let i = 0; i < ids.length; i += 500) {
        await q(supaAdmin.from('academy_notifications').insert(ids.slice(i, i + 500).map((user_id) => ({
          user_id, type, title: String(title).slice(0, 140), body: body ? String(body).slice(0, 600) : null, link: link || null,
        }))));
      }
    } catch (e) { console.error('[ACADEMY NOTIFY]', e.message); }
  }

  async function settings() {
    const rows = await q(supaAdmin.from('academy_settings').select('key,value'));
    const out = { ...DEFAULT_SETTINGS };
    for (const r of rows) if (r.key in out) out[r.key] = r.value;
    return out;
  }

  // ── armazenamento ──
  const publicUrl = (p) => (p ? supaAdmin.storage.from(PUBLIC_BUCKET).getPublicUrl(p).data.publicUrl : null);
  async function signed(path, seconds, download) {
    if (!path) return null;
    const { data, error } = await supaAdmin.storage.from(BUCKET).createSignedUrl(path, seconds, download ? { download } : undefined);
    if (error) { console.error('[ACADEMY STORAGE]', error.message); return null; }
    return data.signedUrl;
  }

  // ── guardas ──
  // Carrega o papel dentro da Academy. DEV = DEV do painel; ADMIN = quem o DEV liberou.
  async function roleOf(admin, userId) {
    if (admin.role === 'dev') return { role: 'dev', perms: PERMISSIONS };
    const row = await q(supaAdmin.from('academy_admins').select('permissions').eq('user_id', userId).maybeSingle());
    const perms = (row?.permissions || []).filter((p) => PERMISSIONS.includes(p));
    return perms.length ? { role: 'admin', perms } : { role: 'student', perms: [] };
  }

  function restriction(student) {
    if (student.status === 'blocked') return { code: 'BLOCKED', message: 'Seu acesso à Academy está bloqueado.' };
    if (student.status === 'suspended' && student.suspended_until && new Date(student.suspended_until) > new Date()) {
      return { code: 'SUSPENDED', message: `Seu acesso está suspenso até ${new Date(student.suspended_until).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.` };
    }
    return null;
  }

  // Exige sessão do painel + marca das duas etapas da Academy.
  // allowRestricted: rotas que o aluno suspenso/bloqueado ainda pode usar (ver medidas e contestar).
  const guard = ({ allowRestricted = false, perm = null, dev = false } = {}) => (req, res, next) => {
    requireAuth(req, res, async () => {
      try {
        req._audited = true; // a Academy tem auditoria própria; não enche o log do painel
        const mark = req.sessionId
          ? await q(supaAdmin.from('academy_sessions').select('discord_id').eq('session_id', String(req.sessionId)).eq('user_id', req.user.id).maybeSingle())
          : null;
        if (!mark || !req.admin.discord_id || String(req.admin.discord_id) !== String(mark.discord_id)) {
          return res.status(401).json({ ok: false, error: 'Entre na Academy com Discord e e-mail.', code: 'ACADEMY_LOGIN' });
        }
        const student = await q(supaAdmin.from('academy_students').select('*').eq('user_id', req.user.id).maybeSingle());
        if (!student) return res.status(401).json({ ok: false, error: 'Entre na Academy novamente.', code: 'ACADEMY_LOGIN' });
        req.student = student;
        req.academy = await roleOf(req.admin, req.user.id);
        const block = req.academy.role === 'dev' ? null : restriction(student);
        if (block && !allowRestricted) return res.status(403).json({ ok: false, error: block.message, code: block.code });
        req.restriction = block;
        if ((dev && req.academy.role !== 'dev') || (perm && !req.academy.perms.includes(perm))) {
          await q(supaAdmin.from('academy_events').insert({ user_id: req.user.id, type: 'unauthorized', detail: { path: req.path } }));
          await audit(req, 'acesso_negado', 'seguranca', { result: 'negado', target: req.path });
          return res.status(403).json({ ok: false, error: 'Você não tem permissão para isso.' });
        }
        return csrfProtect(req, res, next);
      } catch (e) { next(e); }
    });
  };

  // Envolve o handler: erros previstos viram resposta clara; o resto é registrado no servidor.
  const h = (fn) => async (req, res) => {
    try {
      const out = await fn(req, res);
      if (!res.headersSent) res.json({ ok: true, ...(out || {}) });
    } catch (e) {
      if (e instanceof HttpError) return res.status(e.status).json({ ok: false, error: e.message, code: e.code });
      if (e.dbCode === '23505') return res.status(409).json({ ok: false, error: 'Este registro já existe.' });
      if (e.dbCode === '42P01' || e.dbCode === 'PGRST205' || /academy_\w+.*(does not exist|schema cache)/i.test(e.message)) {
        console.error('[ACADEMY] rode sql/academy.sql no Supabase:', e.message);
        return res.status(503).json({ ok: false, error: 'A Academy ainda não está disponível.' });
      }
      console.error(`[ACADEMY] ${req.method} ${req.path}:`, e.message);
      res.status(500).json({ ok: false, error: 'Não foi possível concluir. Tente novamente.' });
    }
  };

  const random = (n, chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789') =>
    Array.from({ length: n }, () => chars[crypto.randomInt(chars.length)]).join('');
  const shuffle = (arr) => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };

  return {
    ...deps, q, all, page, fail, str, num, int, bool, date, uuid, oneOf, url, live, courseLive, activeEnrollment,
    audit, notify, settings, publicUrl, signed, roleOf, restriction, guard, h, random, shuffle,
    PERMISSIONS, BUCKET, PUBLIC_BUCKET, DEFAULT_SETTINGS,
  };
};
