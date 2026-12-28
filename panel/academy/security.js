// Frio Security / Auto-punish: eventos, incidentes, regras e medidas disciplinares.
// Nada aqui coleta dados além do que o próprio aluno faz dentro da Academy.
const CONDITIONS = {
  key_invalid: 'Tentativa de Key inválida',
  quiz_tab_leave: 'Saída da aba durante avaliação',
  quiz_too_fast: 'Avaliação respondida rápido demais',
  progress_anomaly: 'Conclusão de aula sem ter assistido',
  comment_removed: 'Comentário removido pela moderação',
  login_failed: 'Falha de login',
  unauthorized: 'Acesso não autorizado',
};
const PUNISHMENTS = {
  warn: 'Advertência', suspend: 'Suspensão temporária', block: 'Bloqueio preventivo',
  revoke_course: 'Revogação de acesso a um curso', revoke_key: 'Revogação de Key',
  restrict_assessments: 'Restrição de avaliações', end_sessions: 'Encerramento de sessões',
  permanent_block: 'Bloqueio definitivo',
};

module.exports = function createSecurity(c) {
  const { supaAdmin, q, notify, audit, fail } = c;
  const hoursFromNow = (h) => new Date(Date.now() + h * 3600 * 1000).toISOString();

  const snapshot = (s) => ({
    status: s.status, suspended_until: s.suspended_until,
    assessments_blocked_until: s.assessments_blocked_until, warnings: s.warnings,
  });

  async function endSessions(userId) {
    await q(supaAdmin.from('academy_sessions').delete().eq('user_id', userId));
  }

  // Executa o efeito de uma medida e devolve o estado novo.
  async function execute(action) {
    const s = await q(supaAdmin.from('academy_students').select('*').eq('user_id', action.user_id).maybeSingle());
    if (!s) fail(404, 'Aluno não encontrado.');
    const prev = snapshot(s);
    const patch = {};
    const hours = action.duration_hours || 24;
    switch (action.type) {
      case 'warn': patch.warnings = s.warnings + 1; break;
      case 'suspend': patch.status = 'suspended'; patch.suspended_until = hoursFromNow(hours); break;
      case 'block': case 'permanent_block': patch.status = 'blocked'; patch.suspended_until = null; break;
      case 'unblock': patch.status = 'active'; patch.suspended_until = null; patch.assessments_blocked_until = null; break;
      case 'restrict_assessments': patch.assessments_blocked_until = hoursFromNow(hours); break;
      case 'revoke_course': {
        if (!action.ref_id) fail(400, 'Escolha o curso.');
        await q(supaAdmin.from('academy_enrollments').update({ revoked_at: new Date().toISOString(), revoked_reason: action.reason })
          .eq('user_id', action.user_id).eq('course_id', action.ref_id));
        break;
      }
      case 'revoke_key': {
        if (!action.ref_id) fail(400, 'Escolha a Key.');
        await q(supaAdmin.from('academy_keys').update({ status: 'revoked', revoked_at: new Date().toISOString(), revoked_by: action.actor_id, revoke_reason: action.reason }).eq('id', action.ref_id));
        await q(supaAdmin.from('academy_enrollments').update({ revoked_at: new Date().toISOString(), revoked_reason: action.reason })
          .eq('user_id', action.user_id).eq('source_key_id', action.ref_id));
        await q(supaAdmin.from('academy_key_history').insert({ key_id: action.ref_id, action: 'revogada', actor_id: action.actor_id, detail: { reason: action.reason } }));
        break;
      }
      case 'end_sessions': break;
      default: fail(400, 'Medida inválida.');
    }
    if (Object.keys(patch).length) await q(supaAdmin.from('academy_students').update(patch).eq('user_id', action.user_id));
    if (['suspend', 'block', 'permanent_block', 'end_sessions'].includes(action.type)) await endSessions(action.user_id);
    return { prev, next: { ...prev, ...patch } };
  }

  const TITLES = {
    warn: ['warning', 'Você recebeu uma advertência'], suspend: ['suspension', 'Acesso suspenso'],
    block: ['suspension', 'Acesso bloqueado'], permanent_block: ['suspension', 'Acesso bloqueado'],
    unblock: ['notice', 'Acesso liberado'], revoke_course: ['revoked', 'Acesso a um curso revogado'],
    revoke_key: ['revoked', 'Key revogada'], restrict_assessments: ['warning', 'Avaliações temporariamente bloqueadas'],
    end_sessions: ['notice', 'Suas sessões foram encerradas'],
  };

  // Cria e (se não precisar de aprovação) aplica uma medida.
  async function apply({ userId, actorId = null, type, reason, hours = null, refId = null, ruleId = null, incidentId = null, pending = false }) {
    const row = await q(supaAdmin.from('academy_actions').insert({
      user_id: userId, actor_id: actorId, type, reason, duration_hours: hours, ref_id: refId,
      rule_id: ruleId, incident_id: incidentId, status: pending ? 'pending_approval' : 'active',
    }).select('*').single());
    if (!pending) await activate(row);
    return row;
  }
  async function activate(row) {
    const { prev, next } = await execute(row);
    await q(supaAdmin.from('academy_actions').update({ status: 'active', prev_state: prev, new_state: next }).eq('id', row.id));
    const [kind, title] = TITLES[row.type] || ['notice', 'Aviso da administração'];
    await notify(row.user_id, kind, title, row.reason, '#medidas');
  }

  // Reversão: desfaz o efeito sem apagar o histórico.
  async function reverse(actionId, actorId, reason) {
    const a = await q(supaAdmin.from('academy_actions').select('*').eq('id', actionId).maybeSingle());
    if (!a) fail(404, 'Medida não encontrada.');
    if (a.status === 'pending_approval') {
      await q(supaAdmin.from('academy_actions').update({ status: 'rejected', reversed_at: new Date().toISOString(), reversed_by: actorId, reverse_reason: reason }).eq('id', a.id));
      return a;
    }
    if (a.status !== 'active') fail(409, 'Esta medida já foi revertida.');
    const s = await q(supaAdmin.from('academy_students').select('*').eq('user_id', a.user_id).maybeSingle());
    const patch = {};
    if (a.type === 'warn') patch.warnings = Math.max(0, s.warnings - 1);
    if (['suspend', 'block', 'permanent_block'].includes(a.type)) { patch.status = 'active'; patch.suspended_until = null; }
    if (a.type === 'restrict_assessments') patch.assessments_blocked_until = null;
    if (Object.keys(patch).length) await q(supaAdmin.from('academy_students').update(patch).eq('user_id', a.user_id));
    if (a.type === 'revoke_course') {
      await q(supaAdmin.from('academy_enrollments').update({ revoked_at: null, revoked_reason: null }).eq('user_id', a.user_id).eq('course_id', a.ref_id));
    }
    if (a.type === 'revoke_key') {
      await q(supaAdmin.from('academy_keys').update({ status: 'active', revoked_at: null, revoked_by: null, revoke_reason: null }).eq('id', a.ref_id));
      await q(supaAdmin.from('academy_enrollments').update({ revoked_at: null, revoked_reason: null }).eq('user_id', a.user_id).eq('source_key_id', a.ref_id));
      await q(supaAdmin.from('academy_key_history').insert({ key_id: a.ref_id, action: 'reativada', actor_id: actorId }));
    }
    await q(supaAdmin.from('academy_actions').update({ status: 'reversed', reversed_at: new Date().toISOString(), reversed_by: actorId, reverse_reason: reason }).eq('id', a.id));
    await notify(a.user_id, 'notice', 'Uma medida foi revertida', reason, '#medidas');
    return a;
  }

  async function isStaff(userId) {
    const [panel, academy] = await Promise.all([
      q(supaAdmin.from('panel_admins').select('role').eq('user_id', userId).maybeSingle()),
      q(supaAdmin.from('academy_admins').select('user_id').eq('user_id', userId).maybeSingle()),
    ]);
    return panel?.role === 'dev' || !!academy;
  }

  // Registra o evento e avalia as regras ativas. Nunca derruba a requisição do aluno.
  async function record(userId, type, detail = null, subject = null) {
    try {
      await q(supaAdmin.from('academy_events').insert({ user_id: userId, type, detail, subject }));
      if (!userId) return;
      const rules = await q(supaAdmin.from('academy_rules').select('*').eq('condition', type).eq('active', true).is('deleted_at', null));
      if (!rules.length || await isStaff(userId)) return;
      for (const rule of rules) await evaluate(userId, rule);
    } catch (e) { console.error('[ACADEMY EVENT]', e.message); }
  }

  async function evaluate(userId, rule) {
    const windowStart = new Date(Date.now() - rule.window_hours * 3600 * 1000).toISOString();
    // eventos anteriores à última aplicação desta regra não contam de novo
    const last = await q(supaAdmin.from('academy_incidents').select('created_at').eq('user_id', userId).eq('rule_id', rule.id)
      .order('created_at', { ascending: false }).limit(1));
    const since = last[0] && new Date(last[0].created_at) > new Date(windowStart) ? new Date(last[0].created_at).toISOString() : windowStart;
    const events = await q(supaAdmin.from('academy_events').select('id,detail,created_at').eq('user_id', userId)
      .eq('type', rule.condition).gt('created_at', since).order('id', { ascending: false }).limit(200));
    if (events.length < rule.threshold) return;

    // sem punição duplicada: se a mesma regra já tem medida vigente ou aguardando, não repete
    const open = await q(supaAdmin.from('academy_actions').select('id,status,type,created_at,duration_hours')
      .eq('user_id', userId).eq('rule_id', rule.id).in('status', ['active', 'pending_approval']));
    const running = open.some((a) => a.status === 'pending_approval'
      // medida sem duração (advertência, p. ex.) não se repete dentro da janela da própria regra
      || Date.now() - new Date(a.created_at).getTime() < (a.duration_hours || rule.window_hours) * 3600 * 1000);
    if (running) return;

    let incident;
    try {
      incident = await q(supaAdmin.from('academy_incidents').insert({
        user_id: userId, type: rule.condition, severity: rule.severity, rule_id: rule.id,
        evidence: { rule: rule.name, count: events.length, events: events.slice(0, 20) },
        dedupe_key: `${userId}:${rule.id}:${events[0].id}`,
      }).select('id').single());
    } catch (e) { if (e.dbCode === '23505') return; throw e; }

    // revogações precisam de um alvo escolhido por alguém; definitivo e alta gravidade sempre passam por revisão
    const needsReview = rule.requires_review || rule.severity === 'critical'
      || ['permanent_block', 'revoke_course', 'revoke_key'].includes(rule.punishment);
    await apply({
      userId, type: rule.punishment, reason: `${rule.name} (regra automática, ${events.length} ocorrências)`,
      hours: rule.duration_hours, ruleId: rule.id, incidentId: incident.id, pending: needsReview,
    });
    await audit(null, 'regra_automatica', 'automacao', { system: true, target: userId, reason: rule.name, context: { punishment: rule.punishment, pending: needsReview } });
  }

  return { CONDITIONS, PUNISHMENTS, apply, activate, reverse, record, endSessions, isStaff };
};
