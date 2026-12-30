// Administração: Keys, alunos, moderação, conquistas, segurança, automações, estatísticas, logs e permissões.
const { DEFAULT_HOME, cleanHome, imageUrls, ICONS, OPT } = require('./home');

module.exports = function mountAdmin(app, c, security) {
  const {
    supaAdmin, q, all, page, h, fail, str, num, int, bool, date, uuid, oneOf, audit, notify, guard, settings,
    random, sha256, safeSearch, csvCell, invalidateAuthCache, PERMISSIONS, DEFAULT_SETTINGS, publicUrl,
  } = c;
  const api = '/api/academy/admin';
  const P = (perm) => guard({ perm });
  const DEV = guard({ dev: true });
  const now = () => new Date().toISOString();
  const count = (table, apply = (x) => x) => q(apply(supaAdmin.from(table).select('*', { count: 'exact', head: true })));
  const names = async (ids) => {
    const list = [...new Set(ids)].filter(Boolean);
    if (!list.length) return () => null;
    const rows = await q(supaAdmin.from('academy_students').select('user_id,full_name,email').in('user_id', list));
    const map = new Map(rows.map((r) => [r.user_id, r.full_name || r.email]));
    return (id) => map.get(id) || null;
  };
  const pageNo = (req) => int(req.query.page, 1, 1, 10000);
  const csv = (res, filename, head, rows) => {
    res.type('text/csv; charset=utf-8').attachment(filename).send('\ufeff' + [head, ...rows].map((r) => r.map(csvCell).join(';')).join('\n'));
  };

  // ── Keys ──
  app.get(`${api}/keys`, P('keys'), h(async (req) => {
    let query = supaAdmin.from('academy_keys').select('*', { count: 'exact' }).is('deleted_at', null).order('created_at', { ascending: false });
    const term = safeSearch(req.query.q).toUpperCase();
    if (/^ACAD-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}$/.test(term)) query = query.eq('code_hash', sha256(term));
    else if (term) query = query.ilike('label', `%${term}%`);
    const status = oneOf(req.query.status, ['active', 'revoked'], null);
    if (status) query = query.eq('status', status);
    const out = await page(query, pageNo(req));
    const cs = await q(supaAdmin.from('academy_courses').select('id,title'));
    out.items = out.items.map(({ code_hash, ...k }) => ({ ...k, courses: k.course_ids.map((id) => cs.find((x) => x.id === id)?.title || '—') }));
    return out;
  }));
  app.post(`${api}/keys`, P('keys'), h(async (req) => {
    const b = req.body || {};
    const ids = (Array.isArray(b.course_ids) ? b.course_ids : []).slice(0, 50).map((id) => uuid(id, 'Curso'));
    if (!ids.length) fail(400, 'Escolha ao menos um curso.');
    const found = await q(supaAdmin.from('academy_courses').select('id').in('id', ids).is('deleted_at', null));
    if (found.length !== new Set(ids).size) fail(400, 'Curso não encontrado.');
    const s = await settings();
    const quantity = int(b.quantity, 1, 1, 500);
    const days = int(b.expires_days, s.key_expires_days, 0, 3650);
    const access = int(b.access_days, s.key_access_days, 0, 3650);
    const batch = quantity > 1 ? (await q(supaAdmin.rpc('academy_uuid'))) : null;
    const codes = []; const rows = [];
    for (let i = 0; i < quantity; i++) {
      const code = `ACAD-${random(5)}-${random(5)}-${random(5)}`;
      codes.push(code);
      rows.push({
        code_hash: sha256(code), hint: code.slice(-5), course_ids: [...new Set(ids)], label: str(b.label, 80), batch_id: batch,
        max_uses: int(b.max_uses, s.key_max_uses, 1, 100000), transferable: b.transferable === undefined ? !!s.key_transferable : bool(b.transferable),
        expires_at: days ? new Date(Date.now() + days * 86400000).toISOString() : null, access_days: access || null, created_by: req.user.id,
      });
    }
    const made = await q(supaAdmin.from('academy_keys').insert(rows).select('id'));
    await q(supaAdmin.from('academy_key_history').insert(made.map((k) => ({ key_id: k.id, action: 'criada', actor_id: req.user.id }))));
    await audit(req, 'keys_criadas', 'keys', { context: { quantity, courses: ids } });
    return { codes };
  }));
  app.get(`${api}/keys/:id`, P('keys'), h(async (req) => {
    const id = uuid(req.params.id);
    const [redemptions, history] = await Promise.all([
      q(supaAdmin.from('academy_key_redemptions').select('*').eq('key_id', id).order('redeemed_at', { ascending: false }).limit(200)),
      q(supaAdmin.from('academy_key_history').select('*').eq('key_id', id).order('id', { ascending: false }).limit(200)),
    ]);
    const name = await names([...redemptions.map((r) => r.user_id), ...history.map((r) => r.actor_id)]);
    return {
      redemptions: redemptions.map((r) => ({ user_id: r.user_id, name: name(r.user_id), at: r.redeemed_at, released_at: r.released_at })),
      history: history.map((r) => ({ action: r.action, at: r.created_at, by: name(r.actor_id), detail: r.detail })),
    };
  }));
  app.post(`${api}/keys/:id/revoke`, P('keys'), h(async (req) => {
    const k = await q(supaAdmin.from('academy_keys').select('*').eq('id', uuid(req.params.id)).maybeSingle());
    if (!k || k.deleted_at) fail(404, 'Key não encontrada.');
    if (k.status === 'revoked') fail(409, 'Esta Key já está revogada.');
    const reason = str(req.body?.reason, 500, true, 'Motivo');
    await q(supaAdmin.from('academy_keys').update({ status: 'revoked', revoked_at: now(), revoked_by: req.user.id, revoke_reason: reason }).eq('id', k.id));
    const affected = await q(supaAdmin.from('academy_enrollments').update({ revoked_at: now(), revoked_reason: 'Key revogada' }).eq('source_key_id', k.id).is('revoked_at', null).select('user_id'));
    await q(supaAdmin.from('academy_key_history').insert({ key_id: k.id, action: 'revogada', actor_id: req.user.id, detail: { reason } }));
    await notify(affected.map((x) => x.user_id), 'revoked', 'Acesso revogado', reason, '#meus-cursos');
    await audit(req, 'key_revogada', 'keys', { target: k.id, reason });
    return { affected: affected.length };
  }));
  // Excluir: some das listas, mas o registro e o histórico ficam. Key em uso precisa ser revogada antes.
  app.delete(`${api}/keys/:id`, P('keys'), h(async (req) => {
    const k = await q(supaAdmin.from('academy_keys').select('*').eq('id', uuid(req.params.id)).maybeSingle());
    if (!k || k.deleted_at) fail(404, 'Key não encontrada.');
    if (k.status === 'active' && k.uses > 0) fail(409, 'Esta Key está em uso. Revogue antes de excluir.');
    await q(supaAdmin.from('academy_keys').update({ deleted_at: now(), status: 'revoked' }).eq('id', k.id));
    await q(supaAdmin.from('academy_key_history').insert({ key_id: k.id, action: 'excluída', actor_id: req.user.id }));
    await audit(req, 'key_excluida', 'keys', { target: k.id });
    return {};
  }));

  // ── alunos ──
  app.get(`${api}/students`, P('students'), h(async (req) => {
    let query = supaAdmin.from('academy_students').select('user_id,full_name,email,discord_id,avatar_url,status,warnings,suspended_until,last_seen', { count: 'exact' }).order('last_seen', { ascending: false });
    const term = safeSearch(req.query.q);
    if (term) query = query.ilike(/^\d{15,25}$/.test(term) ? 'discord_id' : term.includes('@') ? 'email' : 'full_name', `%${term}%`);
    const status = oneOf(req.query.status, ['active', 'suspended', 'blocked'], null);
    if (status) query = query.eq('status', status);
    return page(query, pageNo(req));
  }));
  app.get(`${api}/students/:id`, P('students'), h(async (req) => {
    const id = uuid(req.params.id);
    const s = await q(supaAdmin.from('academy_students').select('*').eq('user_id', id).maybeSingle());
    if (!s) fail(404, 'Aluno não encontrado.');
    const by = (table, order, limit = 100) => q(supaAdmin.from(table).select('*').eq('user_id', id).order(order, { ascending: false }).limit(limit));
    const [enrollments, progressRows, attempts, redemptions, achievements, history, actions, contests] = await Promise.all([
      by('academy_enrollments', 'granted_at'), by('academy_progress', 'last_access', 1000), by('academy_attempts', 'started_at'),
      by('academy_key_redemptions', 'redeemed_at'), by('academy_achievements', 'issued_at'), by('academy_history', 'id', 60),
      by('academy_actions', 'created_at'), by('academy_contests', 'created_at'),
    ]);
    const [cs, quizRows, keys, lessons] = await Promise.all([
      q(supaAdmin.from('academy_courses').select('id,title')),
      q(supaAdmin.from('academy_quizzes').select('id,title')),
      redemptions.length ? q(supaAdmin.from('academy_keys').select('id,hint,status').in('id', redemptions.map((r) => r.key_id))) : [],
      q(supaAdmin.from('academy_lessons').select('id,course_id').is('deleted_at', null).eq('published', true)),
    ]);
    const title = (cid) => cs.find((x) => x.id === cid)?.title || '—';
    const { known_devices, ...student } = s;
    return {
      student, staff: await security.isStaff(id),
      courses: enrollments.map((e) => ({
        course_id: e.course_id, title: title(e.course_id), granted_at: e.granted_at, expires_at: e.expires_at, revoked_at: e.revoked_at, completed_at: e.completed_at,
        done: progressRows.filter((p) => p.course_id === e.course_id && p.completed_at).length,
        total: lessons.filter((l) => l.course_id === e.course_id).length,
      })),
      attempts: attempts.map((a) => ({ quiz: quizRows.find((x) => x.id === a.quiz_id)?.title, status: a.status, grade: a.grade, at: a.submitted_at || a.started_at, flagged: a.flagged })),
      keys: redemptions.map((r) => ({ key_id: r.key_id, hint: keys.find((k) => k.id === r.key_id)?.hint, status: keys.find((k) => k.id === r.key_id)?.status, at: r.redeemed_at })),
      achievements: achievements.map((a) => ({ code: a.code, title: a.course_title, status: a.status, at: a.issued_at })),
      history: history.map((x) => ({ action: x.action, course: x.course_id ? title(x.course_id) : null, at: x.created_at })),
      actions: actions.map((a) => ({ ...a, label: security.PUNISHMENTS[a.type] || (a.type === 'unblock' ? 'Desbloqueio' : a.type), contest: contests.find((x) => x.action_id === a.id) || null })),
    };
  }));

  async function protect(req, userId) {
    if (userId === req.user.id) fail(403, 'Você não pode aplicar medidas em si mesmo.');
    if (await security.isStaff(userId)) {
      const panel = await q(supaAdmin.from('panel_admins').select('role').eq('user_id', userId).maybeSingle());
      if (panel?.role === 'dev') fail(403, 'Contas DEV são protegidas.');
      if (req.academy.role !== 'dev') fail(403, 'Só o DEV pode aplicar medidas na equipe.');
    }
  }
  app.post(`${api}/students/:id/actions`, P('students'), h(async (req) => {
    const id = uuid(req.params.id);
    await protect(req, id);
    const type = oneOf(req.body?.type, [...Object.keys(security.PUNISHMENTS), 'unblock'], null);
    if (!type) fail(400, 'Medida inválida.');
    if (type === 'permanent_block' && req.academy.role !== 'dev') fail(403, 'Bloqueio definitivo precisa do DEV.');
    const current = await q(supaAdmin.from('academy_students').select('status').eq('user_id', id).maybeSingle());
    if (!current) fail(404, 'Aluno não encontrado.');
    if (type === 'unblock' && req.academy.role !== 'dev') {
      const perma = await q(supaAdmin.from('academy_actions').select('id').eq('user_id', id).eq('type', 'permanent_block').eq('status', 'active'));
      if (perma.length) fail(403, 'Este bloqueio definitivo só o DEV pode remover.');
    }
    const reason = str(req.body.reason, 600, true, 'Motivo');
    const needsHours = ['suspend', 'restrict_assessments'].includes(type);
    await security.apply({
      userId: id, actorId: req.user.id, type, reason, hours: needsHours ? int(req.body.hours, 24, 1, 24 * 365) : null,
      refId: ['revoke_course', 'revoke_key'].includes(type) ? uuid(req.body.ref_id, 'Alvo') : null,
    });
    invalidateAuthCache(id);
    await audit(req, `medida: ${type === 'unblock' ? 'Desbloqueio' : security.PUNISHMENTS[type]}`, 'disciplina', { target: id, reason });
    return {};
  }));
  app.post(`${api}/actions/:id/:op`, P('students'), h(async (req) => {
    const a = await q(supaAdmin.from('academy_actions').select('*').eq('id', uuid(req.params.id)).maybeSingle());
    if (!a) fail(404, 'Medida não encontrada.');
    await protect(req, a.user_id);
    if (a.type === 'permanent_block' && req.academy.role !== 'dev') fail(403, 'Bloqueio definitivo precisa do DEV.');
    const reason = str(req.body?.reason, 600, true, 'Motivo');
    if (req.params.op === 'approve') {
      if (a.status !== 'pending_approval') fail(409, 'Esta medida não está aguardando aprovação.');
      if (['revoke_course', 'revoke_key'].includes(a.type) && !a.ref_id) {
        a.ref_id = uuid(req.body.ref_id, 'Alvo');
        await q(supaAdmin.from('academy_actions').update({ ref_id: a.ref_id }).eq('id', a.id));
      }
      await security.activate({ ...a, actor_id: req.user.id });
      await q(supaAdmin.from('academy_actions').update({ actor_id: req.user.id }).eq('id', a.id));
    } else if (req.params.op === 'reverse') {
      await security.reverse(a.id, req.user.id, reason);
    } else fail(404, 'Ação desconhecida.');
    invalidateAuthCache(a.user_id);
    await audit(req, `medida_${req.params.op === 'approve' ? 'aprovada' : 'revertida'}`, 'disciplina', { target: a.user_id, reason });
    return {};
  }));
  app.post(`${api}/contests/:id`, P('students'), h(async (req) => {
    const x = await q(supaAdmin.from('academy_contests').select('*').eq('id', uuid(req.params.id)).maybeSingle());
    if (!x || x.status !== 'open') fail(404, 'Contestação não encontrada ou já respondida.');
    await protect(req, x.user_id);
    const accept = bool(req.body?.accept);
    const response = str(req.body?.response, 1000, true, 'Resposta');
    const action = await q(supaAdmin.from('academy_actions').select('*').eq('id', x.action_id).single());
    if (accept && action.status === 'active') {
      if (action.type === 'permanent_block' && req.academy.role !== 'dev') fail(403, 'Só o DEV pode aceitar essa contestação.');
      await security.reverse(action.id, req.user.id, response);
    }
    await q(supaAdmin.from('academy_contests').update({ status: accept ? 'accepted' : 'rejected', response, reviewed_by: req.user.id, reviewed_at: now() }).eq('id', x.id));
    await notify(x.user_id, 'notice', accept ? 'Contestação aceita' : 'Contestação analisada', response, '#medidas');
    await audit(req, accept ? 'contestacao_aceita' : 'contestacao_recusada', 'disciplina', { target: x.user_id, reason: response });
    return {};
  }));

  // ── moderação e Frio Security ──
  app.get(`${api}/comments`, P('moderation'), h(async (req) => {
    const out = await page(supaAdmin.from('academy_comments').select('*', { count: 'exact' }).eq('status', oneOf(req.query.status, ['visible', 'hidden'], 'visible')).order('created_at', { ascending: false }), pageNo(req));
    const name = await names(out.items.map((x) => x.user_id));
    const lessons = out.items.length ? await q(supaAdmin.from('academy_lessons').select('id,title').in('id', [...new Set(out.items.map((x) => x.lesson_id))])) : [];
    out.items = out.items.map((x) => ({ ...x, name: name(x.user_id), lesson: lessons.find((l) => l.id === x.lesson_id)?.title }));
    return out;
  }));
  app.post(`${api}/comments/:id`, P('moderation'), h(async (req) => {
    const x = await q(supaAdmin.from('academy_comments').select('*').eq('id', uuid(req.params.id)).maybeSingle());
    if (!x || x.status === 'deleted') fail(404, 'Comentário não encontrado.');
    const status = bool(req.body?.hide) ? 'hidden' : 'visible';
    await q(supaAdmin.from('academy_comments').update({ status, moderated_by: req.user.id }).eq('id', x.id));
    if (status === 'hidden' && x.status === 'visible') {
      await notify(x.user_id, 'warning', 'Um comentário seu foi removido', x.body.slice(0, 120));
      await security.record(x.user_id, 'comment_removed', { comment_id: x.id });
    }
    await audit(req, status === 'hidden' ? 'comentario_ocultado' : 'comentario_restaurado', 'moderacao', { target: x.id });
    return {};
  }));

  app.get(`${api}/security`, P('security'), h(async () => {
    const day = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const [incidents, pending, contests, suspended, flagged, events, activity, critical, failed, unauthorized] = await Promise.all([
      q(supaAdmin.from('academy_incidents').select('*').order('created_at', { ascending: false }).limit(60)),
      q(supaAdmin.from('academy_actions').select('*').eq('status', 'pending_approval').order('created_at', { ascending: false }).limit(50)),
      q(supaAdmin.from('academy_contests').select('*').eq('status', 'open').order('created_at', { ascending: false }).limit(50)),
      q(supaAdmin.from('academy_students').select('user_id,full_name,status,suspended_until').in('status', ['suspended', 'blocked']).limit(100)),
      q(supaAdmin.from('academy_attempts').select('id,user_id,quiz_id,grade,flag_reasons,submitted_at').eq('flagged', true).order('submitted_at', { ascending: false }).limit(50)),
      q(supaAdmin.from('academy_events').select('*').order('id', { ascending: false }).limit(60)),
      q(supaAdmin.from('academy_audit').select('*').in('actor_role', ['dev', 'admin']).order('id', { ascending: false }).limit(20)),
      count('academy_incidents', (x) => x.eq('status', 'open').in('severity', ['high', 'critical'])),
      count('academy_events', (x) => x.eq('type', 'login_failed').gt('created_at', day)),
      count('academy_events', (x) => x.in('type', ['unauthorized', 'locked_content']).gt('created_at', day)),
    ]);
    const quizRows = flagged.length ? await q(supaAdmin.from('academy_quizzes').select('id,title').in('id', flagged.map((f) => f.quiz_id))) : [];
    const name = await names([...incidents, ...pending, ...contests, ...events, ...flagged].map((x) => x.user_id));
    const label = (t) => security.CONDITIONS[t] || { new_device: 'Dispositivo novo', locked_content: 'Tentativa de abrir conteúdo bloqueado' }[t] || t;
    const actions = contests.length ? await q(supaAdmin.from('academy_actions').select('id,type,reason').in('id', contests.map((x) => x.action_id))) : [];
    return {
      totals: { critical, pending: pending.length + contests.length, suspended: suspended.length, flagged: flagged.length, failed_logins: failed, unauthorized },
      incidents: incidents.map((i) => ({ ...i, name: name(i.user_id), label: label(i.type) })),
      pending: pending.map((a) => ({ ...a, name: name(a.user_id), label: security.PUNISHMENTS[a.type] })),
      contests: contests.map((x) => ({ ...x, name: name(x.user_id), action: actions.find((a) => a.id === x.action_id) })),
      suspended, flagged: flagged.map((f) => ({ ...f, name: name(f.user_id), quiz: quizRows.find((x) => x.id === f.quiz_id)?.title })),
      events: events.map((e) => ({ type: e.type, label: label(e.type), name: name(e.user_id), at: e.created_at })),
      activity,
    };
  }));
  app.post(`${api}/incidents/:id`, P('security'), h(async (req) => {
    const id = uuid(req.params.id);
    const status = oneOf(req.body?.status, ['resolved', 'dismissed'], 'resolved');
    const resolution = str(req.body?.resolution, 600, true, 'Conclusão');
    const r = await q(supaAdmin.from('academy_incidents').update({ status, resolution, resolved_by: req.user.id, resolved_at: now() }).eq('id', id).eq('status', 'open').select('id'));
    if (!r.length) fail(409, 'Este incidente já foi encerrado.');
    await audit(req, 'incidente_encerrado', 'seguranca', { target: id, reason: resolution });
    return {};
  }));
  app.post(`${api}/students/:id/end-sessions`, P('security'), h(async (req) => {
    const id = uuid(req.params.id);
    await protect(req, id);
    await security.endSessions(id);
    await audit(req, 'sessoes_encerradas', 'seguranca', { target: id });
    return {};
  }));

  // ── automações ──
  app.get(`${api}/rules`, P('automations'), h(async () => ({
    rules: await q(supaAdmin.from('academy_rules').select('*').is('deleted_at', null).order('created_at')),
    conditions: security.CONDITIONS, punishments: security.PUNISHMENTS,
  })));
  const ruleFields = (b) => {
    const condition = oneOf(b.condition, Object.keys(security.CONDITIONS).filter((k) => k !== 'login_failed'), null);
    const punishment = oneOf(b.punishment, Object.keys(security.PUNISHMENTS), null);
    if (!condition || !punishment) fail(400, 'Escolha a condição e a punição.');
    if (['revoke_course', 'revoke_key'].includes(punishment) && !bool(b.requires_review)) fail(400, 'Revogações precisam de revisão: marque "exigir revisão".');
    return {
      name: str(b.name, 100, true, 'Nome'), description: str(b.description, 500), condition, punishment,
      severity: oneOf(b.severity, ['low', 'medium', 'high', 'critical'], 'low'),
      threshold: int(b.threshold, 3, 1, 1000), window_hours: int(b.window_hours, 24, 1, 24 * 90),
      duration_hours: ['suspend', 'restrict_assessments'].includes(punishment) ? int(b.duration_hours, 24, 1, 24 * 365) : null,
      requires_review: punishment === 'permanent_block' ? true : bool(b.requires_review), active: bool(b.active),
    };
  };
  const ruleWrite = async (req, id) => {
    if (req.academy.role !== 'dev') fail(403, 'Só o DEV configura as regras.');
    const fields = ruleFields(req.body || {});
    if (id) await q(supaAdmin.from('academy_rules').update(fields).eq('id', uuid(id)));
    else await q(supaAdmin.from('academy_rules').insert({ ...fields, created_by: req.user.id }));
    await audit(req, id ? 'regra_editada' : 'regra_criada', 'automacao', { target: fields.name });
    return {};
  };
  app.post(`${api}/rules`, P('automations'), h((req) => ruleWrite(req)));
  app.put(`${api}/rules/:id`, P('automations'), h((req) => ruleWrite(req, req.params.id)));
  app.delete(`${api}/rules/:id`, DEV, h(async (req) => {
    await q(supaAdmin.from('academy_rules').update({ deleted_at: now(), active: false, name: `excluida-${Date.now()}` }).eq('id', uuid(req.params.id)));
    await audit(req, 'regra_excluida', 'automacao', { target: req.params.id });
    return {};
  }));

  // ── conquistas ──
  app.get(`${api}/achievements`, P('achievements'), h(async (req) => {
    let query = supaAdmin.from('academy_achievements').select('*', { count: 'exact' }).order('issued_at', { ascending: false });
    const term = safeSearch(req.query.q);
    if (term) query = query.ilike(/^fa-/i.test(term) ? 'code' : 'student_name', `%${term}%`);
    return page(query, pageNo(req));
  }));
  app.post(`${api}/achievements/:id`, DEV, h(async (req) => {
    const a = await q(supaAdmin.from('academy_achievements').select('*').eq('id', uuid(req.params.id)).maybeSingle());
    if (!a) fail(404, 'Conquista não encontrada.');
    const revoke = bool(req.body?.revoke);
    const reason = str(req.body?.reason, 500, true, 'Motivo');
    await q(supaAdmin.from('academy_achievements').update(revoke
      ? { status: 'revoked', revoked_at: now(), revoked_by: req.user.id, revoke_reason: reason }
      : { status: 'valid', revoked_at: null, revoked_by: null, revoke_reason: null }).eq('id', a.id));
    await notify(a.user_id, revoke ? 'revoked' : 'achievement', revoke ? 'Conquista revogada' : 'Conquista restaurada', `${a.course_title}: ${reason}`, '#conquistas');
    await audit(req, revoke ? 'conquista_revogada' : 'conquista_restaurada', 'conquistas', { target: a.code, reason });
    return {};
  }));

  // ── estatísticas ──
  app.get(`${api}/stats`, guard(), h(async (req) => {
    if (!req.academy.perms.some((p) => p === 'stats' || p === 'overview')) fail(403, 'Você não tem permissão.');
    const days = int(req.query.days, 30, 7, 365);
    const since = new Date(Date.now() - days * 86400000).toISOString();
    const [students, activeStudents, published, drafts, lessons, keys, redeemed, attempts, approved, graded, achievements, incidents, punishments] = await Promise.all([
      count('academy_students'), count('academy_students', (x) => x.gt('last_seen', since)),
      count('academy_courses', (x) => x.eq('status', 'published').is('deleted_at', null)), count('academy_courses', (x) => x.eq('status', 'draft').is('deleted_at', null)),
      count('academy_lessons', (x) => x.eq('published', true).is('deleted_at', null)), count('academy_keys'), count('academy_key_redemptions'),
      count('academy_attempts'), count('academy_attempts', (x) => x.eq('status', 'approved')), count('academy_attempts', (x) => x.in('status', ['approved', 'failed'])),
      count('academy_achievements'), count('academy_incidents'), count('academy_actions', (x) => x.in('status', ['active', 'reversed']).neq('type', 'unblock')),
    ]);
    const series = async (table, column) => {
      const rows = await all(() => supaAdmin.from(table).select(column).gt(column, since).order(column, { ascending: false }));
      const bucket = days > 90 ? 30 : days > 31 ? 7 : 1;
      const out = Array.from({ length: Math.ceil(days / bucket) }, (_, i) => ({ from: new Date(Date.now() - (Math.ceil(days / bucket) - i) * bucket * 86400000).toISOString(), n: 0 }));
      for (const r of rows) {
        const i = out.length - 1 - Math.floor((Date.now() - new Date(r[column])) / (bucket * 86400000));
        if (out[i]) out[i].n++;
      }
      return out;
    };
    const cs = await q(supaAdmin.from('academy_courses').select('id,title').is('deleted_at', null));
    const enr = await all(() => supaAdmin.from('academy_enrollments').select('course_id,completed_at').order('id'));
    return {
      totals: { students, activeStudents, published, drafts, lessons, keys, redeemed, attempts, approval: graded ? Math.round((approved / graded) * 100) : null, achievements, incidents, punishments },
      series: { students: await series('academy_students', 'first_seen'), redemptions: await series('academy_key_redemptions', 'redeemed_at'), attempts: await series('academy_attempts', 'started_at') },
      byCourse: cs.map((x) => ({ title: x.title, students: enr.filter((e) => e.course_id === x.id).length, completed: enr.filter((e) => e.course_id === x.id && e.completed_at).length }))
        .sort((a, b) => b.students - a.students).slice(0, 15),
    };
  }));
  app.get(`${api}/report/:type`, P('stats'), h(async (req, res) => {
    const type = req.params.type;
    await audit(req, 'relatorio_exportado', 'estatisticas', { target: type });
    if (type === 'alunos') {
      const rows = await all(() => supaAdmin.from('academy_students').select('full_name,email,status,warnings,first_seen,last_seen').order('first_seen'));
      return csv(res, 'alunos.csv', ['Nome', 'E-mail', 'Situação', 'Advertências', 'Primeiro acesso', 'Último acesso'], rows.map((r) => [r.full_name, r.email, r.status, r.warnings, r.first_seen, r.last_seen].map((v) => (v instanceof Date ? v.toISOString() : v))));
    }
    if (type === 'avaliacoes') {
      const rows = await all(() => supaAdmin.from('academy_attempts').select('*').order('started_at', { ascending: false }));
      const name = await names(rows.map((r) => r.user_id));
      const qs = await q(supaAdmin.from('academy_quizzes').select('id,title'));
      return csv(res, 'avaliacoes.csv', ['Aluno', 'Avaliação', 'Tentativa', 'Situação', 'Nota', 'Enviada em'], rows.map((r) => [name(r.user_id), qs.find((x) => x.id === r.quiz_id)?.title, r.attempt_no, r.status, r.grade, r.submitted_at]));
    }
    fail(404, 'Relatório desconhecido.');
  }));

  // ── logs ──
  app.get(`${api}/logs`, P('logs'), h(async (req) => {
    let query = supaAdmin.from('academy_audit').select('*', { count: 'exact' }).order('id', { ascending: false });
    const term = safeSearch(req.query.q);
    if (term) query = query.ilike(req.query.field === 'actor' ? 'actor_name' : 'action', `%${term.replace(/\s/g, '_')}%`);
    const category = safeSearch(req.query.category, 30);
    if (category) query = query.eq('category', category);
    const result = oneOf(req.query.result, ['ok', 'negado'], null);
    if (result) query = query.eq('result', result);
    if (req.query.from) query = query.gte('created_at', date(req.query.from));
    if (req.query.to) query = query.lte('created_at', date(`${String(req.query.to).slice(0, 10)}T23:59:59-03:00`));
    return page(query, pageNo(req), 40);
  }));

  // ── comunicados e configurações ──
  app.post(`${api}/announce`, P('settings'), h(async (req) => {
    const title = str(req.body?.title, 140, true, 'Título');
    const body = str(req.body?.body, 600, true, 'Mensagem');
    const ids = (await all(() => supaAdmin.from('academy_students').select('user_id').order('user_id'))).map((x) => x.user_id);
    await notify(ids, 'announcement', title, body);
    await audit(req, 'comunicado_enviado', 'comunicados', { target: title });
    return { sent: ids.length };
  }));
  app.get(`${api}/settings`, P('settings'), h(async () => ({ settings: await settings() })));
  app.patch(`${api}/settings`, P('settings'), h(async (req) => {
    const b = req.body || {};
    const clean = {};
    if ('about' in b) clean.about = str(b.about, 2000) || DEFAULT_SETTINGS.about;
    if ('support_url' in b) clean.support_url = c.url(b.support_url, 'Link de suporte') || '';
    if ('comments_enabled' in b) clean.comments_enabled = bool(b.comments_enabled);
    if ('key_transferable' in b) clean.key_transferable = bool(b.key_transferable);
    if ('key_max_uses' in b) clean.key_max_uses = int(b.key_max_uses, 1, 1, 100000);
    if ('key_expires_days' in b) clean.key_expires_days = int(b.key_expires_days, 0, 0, 3650);
    if ('key_access_days' in b) clean.key_access_days = int(b.key_access_days, 0, 0, 3650);
    for (const [key, value] of Object.entries(clean)) await q(supaAdmin.from('academy_settings').upsert({ key, value, updated_at: now() }, { onConflict: 'key' }));
    await audit(req, 'configuracoes_alteradas', 'configuracoes', { context: { keys: Object.keys(clean) } });
    return {};
  }));

  // ── página inicial personalizável (somente DEV) ──
  const homeOut = (home) => ({ home, images: imageUrls(home, publicUrl), icons: ICONS, options: OPT });
  app.get(`${api}/home`, DEV, h(async () => homeOut(cleanHome((await settings()).home))));
  app.put(`${api}/home`, DEV, h(async (req) => {
    // corpo vazio (reset) volta ao padrão
    const home = cleanHome(req.body?.reset ? DEFAULT_HOME : req.body?.home);
    await q(supaAdmin.from('academy_settings').upsert({ key: 'home', value: home, updated_at: now() }, { onConflict: 'key' }));
    await audit(req, 'pagina_inicial_alterada', 'configuracoes', {});
    return homeOut(home);
  }));

  // ── equipe (somente DEV) ──
  app.get(`${api}/team`, DEV, h(async () => {
    const rows = await q(supaAdmin.from('academy_admins').select('*').order('created_at'));
    const name = await names(rows.map((r) => r.user_id));
    return { team: rows.map((r) => ({ user_id: r.user_id, name: name(r.user_id), permissions: r.permissions })), permissions: PERMISSIONS };
  }));
  app.put(`${api}/team/:id`, DEV, h(async (req) => {
    const id = uuid(req.params.id);
    if (!(await q(supaAdmin.from('academy_students').select('user_id').eq('user_id', id).maybeSingle()))) fail(404, 'A pessoa precisa entrar na Academy ao menos uma vez.');
    const panel = await q(supaAdmin.from('panel_admins').select('role').eq('user_id', id).maybeSingle());
    if (panel?.role === 'dev') fail(409, 'DEV já tem controle total.');
    const perms = [...new Set((Array.isArray(req.body?.permissions) ? req.body.permissions : []).filter((p) => PERMISSIONS.includes(p)))];
    if (perms.length) await q(supaAdmin.from('academy_admins').upsert({ user_id: id, permissions: perms, granted_by: req.user.id, updated_at: now() }, { onConflict: 'user_id' }));
    else await q(supaAdmin.from('academy_admins').delete().eq('user_id', id));
    await audit(req, perms.length ? 'permissoes_alteradas' : 'admin_removido', 'permissoes', { target: id, context: { permissions: perms } });
    return {};
  }));
};
