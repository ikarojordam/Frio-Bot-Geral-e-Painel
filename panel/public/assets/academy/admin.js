/* Administração: Keys, alunos, moderação, segurança, automações, estatísticas, logs e configurações. */
'use strict';
const PERM_LABEL = { overview: 'Visão geral', courses: 'Cursos e aulas', quizzes: 'Avaliações', keys: 'Keys', students: 'Alunos', moderation: 'Moderação', achievements: 'Conquistas', stats: 'Estatísticas', logs: 'Logs', library: 'Biblioteca', automations: 'Automações', security: 'Frio Security', settings: 'Configurações' };
const SEV = { low: ['Baixa', ''], medium: ['Média', 'warn'], high: ['Alta', 'bad'], critical: ['Crítica', 'bad'] };
const SITUATION = { active: ['Ativo', 'ok'], suspended: ['Suspenso', 'warn'], blocked: ['Bloqueado', 'bad'] };
const stat = (l, n) => `<div class="card stat"><b>${n ?? '—'}</b><span>${l}</span></div>`;
const table = (headers, rows) => `<div class="table-wrap"><table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
const searchBox = (value, placeholder) => `<form class="search" id="f">${icon('search')}<input name="q" value="${esc(value)}" placeholder="${placeholder}" aria-label="${placeholder}"></form>`;

/* Lista paginada com busca: draw(estado) devolve o HTML. */
async function listView(view, load, html, actions = {}) {
  const state = { page: 1, q: '', extra: '' };
  const draw = async () => {
    const d = await load(state);
    paint(view, html(d, state));
    const f = $('#f', view);
    if (f) f.onsubmit = async (e) => { e.preventDefault(); state.q = e.target.q.value.trim(); state.page = 1; try { await draw(); } catch (err) { toast(err.message, true); } };
  };
  bind(view, {
    page: async (el) => { state.page = Number(el.dataset.page); await draw(); },
    filter: async (el) => { state.extra = el.dataset.v; state.page = 1; await draw(); },
    ...Object.fromEntries(Object.entries(actions).map(([k, fn]) => [k, (el) => fn(el, draw)])),
  });
  await draw();
}
const chips = (state, list) => `<div class="chips">${list.map(([v, l]) => `<button class="chip ${state.extra === v ? 'on' : ''}" data-act="filter" data-v="${v}">${l}</button>`).join('')}</div>`;

async function statsView(view, full) {
  let days = 30;
  const draw = async () => {
    const d = await adm('/stats?days=' + days);
    const t = d.totals;
    const chart = (title, s) => { const max = Math.max(1, ...s.map((x) => x.n)); return `<section class="card"><h3>${title}</h3><p class="small muted">${s.reduce((n, x) => n + x.n, 0)} no período · pico ${max === 1 && !s.some((x) => x.n) ? 0 : max}</p><div class="bars" style="margin-top:12px">${s.map((x) => `<i style="height:${(x.n / max) * 100}%" title="${fmtDate(x.from)}: ${x.n}"></i>`).join('')}</div></section>`; };
    const top = Math.max(1, ...d.byCourse.map((x) => x.students));
    paint(view, head(full ? 'Estatísticas' : 'Visão geral', 'Frio Academy', full && ME.permissions.includes('stats') ? `<a class="btn sm" href="/api/academy/admin/report/alunos">${icon('download')}Alunos (CSV)</a><a class="btn sm" href="/api/academy/admin/report/avaliacoes">${icon('download')}Avaliações (CSV)</a>` : '')
      + `<div class="stats">${[['Alunos', t.students], ['Ativos no período', t.activeStudents], ['Cursos publicados', t.published], ['Cursos em desenvolvimento', t.drafts], ['Aulas publicadas', t.lessons], ['Keys criadas', t.keys], ['Keys resgatadas', t.redeemed], ['Avaliações realizadas', t.attempts], ['Taxa de aprovação', t.approval === null ? '—' : t.approval + '%'], ['Conquistas emitidas', t.achievements], ['Incidentes', t.incidents], ['Punições', t.punishments]].map(([l, n]) => stat(l, n)).join('')}</div>
      <div class="chips">${[7, 30, 90, 365].map((n) => `<button class="chip ${days === n ? 'on' : ''}" data-act="days" data-v="${n}">${n === 365 ? '1 ano' : n + ' dias'}</button>`).join('')}</div>
      <div class="cards">${chart('Novos alunos', d.series.students)}${chart('Keys resgatadas', d.series.redemptions)}${chart('Avaliações iniciadas', d.series.attempts)}</div>
      <section class="card"><h3>Alunos por curso</h3>${d.byCourse.map((x) => `<div class="hbar"><span>${esc(x.title)}</span>${bar(Math.round((x.students / top) * 100))}<span class="muted">${x.students} · ${x.completed} concluíram</span></div>`).join('') || '<p class="small muted">Sem cursos.</p>'}</section>`);
  };
  bind(view, { days: async (el) => { days = Number(el.dataset.v); await draw(); } });
  await draw();
}
ROUTES['admin/visao'] = (view) => statsView(view, false);
ROUTES['admin/estatisticas'] = (view) => statsView(view, true);

async function keyModal(draw) {
  const [{ courses }, s] = await Promise.all([adm('/courses'), ME.permissions.includes('settings') ? adm('/settings') : Promise.resolve({ settings: {} })]);
  const d = s.settings;
  modal({ title: 'Gerar Keys', submit: 'Gerar', fields: [
    { name: 'course_ids', label: 'Cursos liberados', type: 'checks', options: courses.map((c) => [c.id, c.title]) },
    { name: 'quantity', label: 'Quantidade (1 a 500)', type: 'number', value: 1, min: 1, max: 500 },
    { name: 'max_uses', label: 'Usos por Key', type: 'number', value: d.key_max_uses || 1, min: 1 },
    { name: 'expires_days', label: 'Resgatar em até (dias, 0 = sem prazo)', type: 'number', value: d.key_expires_days || 0, min: 0 },
    { name: 'access_days', label: 'Acesso dura (dias, 0 = sem fim)', type: 'number', value: d.key_access_days || 0, min: 0 },
    { name: 'label', label: 'Identificação (opcional)', max: 80, full: true },
    { name: 'transferable', label: 'Permitir transferir para outra pessoa', type: 'checkbox', value: d.key_transferable },
  ], onSubmit: async (v) => {
    const r = await adm('/keys', 'POST', v);
    await draw();
    const text = r.codes.join('\n');
    const m = modal({ title: `${r.codes.length} Key(s) criada(s)`, text: 'Copie ou baixe agora. Por segurança, o código completo não é mostrado de novo.', html: `<textarea readonly rows="8" aria-label="Keys geradas">${esc(text)}</textarea><div class="row"><button type="button" class="btn primary" id="copy">Copiar</button><button type="button" class="btn" id="txt">Baixar .txt</button></div>` });
    $('#copy', m.box).onclick = async () => { try { await navigator.clipboard.writeText(text); toast('Copiado.'); } catch { $('textarea', m.box).select(); toast('Selecione e copie.'); } };
    $('#txt', m.box).onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' })); a.download = 'keys-academy.txt'; a.click(); };
  } });
}
ROUTES['admin/keys'] = (view) => listView(view,
  (s) => adm(`/keys?page=${s.page}&q=${encodeURIComponent(s.q)}&status=${s.extra}`),
  (d, s) => head('Gerenciar Keys', 'Exclusivas da Academy.', `<button class="btn primary" data-act="new">${icon('plus')}Gerar Keys</button>`) + searchBox(s.q, 'Identificação ou Key completa') + chips(s, [['', 'Todas'], ['active', 'Ativas'], ['revoked', 'Revogadas']])
    + (d.items.length ? table(['Final', 'Cursos', 'Usos', 'Validade', 'Situação', ''], d.items.map((k) => `<tr><td><b>…${esc(k.hint)}</b><div class="small muted">${esc(k.label || '')}</div></td><td>${esc(k.courses.join(', '))}</td><td>${k.uses}/${k.max_uses}</td><td class="small">${k.expires_at ? fmtDate(k.expires_at) : 'Sem prazo'}${k.transferable ? '<br>transferível' : ''}</td><td>${k.status === 'revoked' ? badge('Revogada', 'bad') : k.expires_at && new Date(k.expires_at) < new Date() ? badge('Vencida', 'warn') : k.uses >= k.max_uses ? badge('Usada') : badge('Ativa', 'ok')}</td><td><div class="row"><button class="btn sm" data-act="info" data-id="${k.id}">Histórico</button>${k.status === 'active' ? `<button class="btn sm" data-act="revoke" data-id="${k.id}">Revogar</button>` : ''}<button class="btn sm danger" data-act="del" data-id="${k.id}">Excluir</button></div></td></tr>`)) + pager(d) : empty('key-square', 'Nenhuma Key')),
  {
    new: (el, draw) => keyModal(draw),
    info: async (el) => {
      const d = await adm('/keys/' + el.dataset.id);
      modal({ title: 'Histórico da Key', html: `<div><h3>Quem resgatou</h3><div class="list">${d.redemptions.map((r) => `<a class="item" href="#admin/aluno/${r.user_id}"><span class="grow">${esc(r.name || 'Aluno')}</span><span class="small muted">${fmtDate(r.at, true)}${r.released_at ? ' · liberou' : ''}</span></a>`).join('') || '<p class="small muted">Ninguém ainda.</p>'}</div></div><div><h3>Alterações</h3><div class="list">${d.history.map((h) => `<div class="item small"><span class="grow">${esc(h.action)}${h.by ? ' por ' + esc(h.by) : ''}${h.detail?.reason ? ': ' + esc(h.detail.reason) : ''}</span><span class="muted">${fmtDate(h.at, true)}</span></div>`).join('')}</div></div>` });
    },
    revoke: (el, draw) => modal({ title: 'Revogar Key', text: 'Quem usou esta Key perde o acesso. O histórico é preservado.', submit: 'Revogar', danger: true, fields: [{ name: 'reason', label: 'Motivo', type: 'textarea', required: true, max: 500 }], onSubmit: async (v) => { await adm(`/keys/${el.dataset.id}/revoke`, 'POST', v); toast('Key revogada.'); await draw(); } }),
    del: (el, draw) => modal({ title: 'Excluir Key?', text: 'Sai da lista; o registro de auditoria permanece. Keys em uso precisam ser revogadas antes.', submit: 'Excluir', danger: true, onSubmit: async () => { await adm('/keys/' + el.dataset.id, 'DELETE'); await draw(); } }),
  });

ROUTES['admin/alunos'] = (view) => listView(view,
  (s) => adm(`/students?page=${s.page}&q=${encodeURIComponent(s.q)}&status=${s.extra}`),
  (d, s) => head('Gerenciar alunos', `${d.total} aluno(s)`) + searchBox(s.q, 'Nome, e-mail ou ID do Discord') + chips(s, [['', 'Todos'], ['active', 'Ativos'], ['suspended', 'Suspensos'], ['blocked', 'Bloqueados']])
    + (d.items.length ? `<div class="card list">${d.items.map((a) => `<a class="item" href="#admin/aluno/${a.user_id}">${avatar(a.avatar_url, a.full_name)}<div class="grow">${esc(a.full_name || a.email)}<div class="small muted">${esc(a.email || '')} · visto em ${fmtDate(a.last_seen)}</div></div>${a.warnings ? badge(a.warnings + ' adv.', 'warn') : ''}${badge(...SITUATION[a.status])}</a>`).join('')}</div>${pager(d)}` : empty('users', 'Nenhum aluno encontrado')));

ROUTES['admin/aluno'] = async (view, id) => {
  const d = await adm('/students/' + id);
  const s = d.student;
  const list = (title, rows, none) => `<section class="card"><h3>${title}</h3><div class="list">${rows.join('') || `<p class="small muted">${none}</p>`}</div></section>`;
  const row = (main, sub, side = '') => `<div class="item small"><div class="grow">${main}<div class="muted">${sub}</div></div>${side}</div>`;
  paint(view, `<div><a class="small" href="#admin/alunos">← Alunos</a></div>
  <div class="hero">${avatar(s.avatar_url, s.full_name)}<div class="grow"><h1>${esc(s.full_name || s.email)}</h1><p class="soft small">${esc(s.email || '')} · Discord ${esc(s.discord_id || '—')} · desde ${fmtDate(s.first_seen)}</p><div class="row" style="margin-top:6px">${badge(...SITUATION[s.status])}${d.staff ? badge('Equipe', 'warn') : ''}${s.warnings ? badge(s.warnings + ' advertência(s)', 'warn') : ''}${s.assessments_blocked_until && new Date(s.assessments_blocked_until) > new Date() ? badge('Avaliações bloqueadas', 'warn') : ''}</div></div></div>
  <div class="card row">${[['warn', 'Advertir'], ['suspend', 'Suspender'], ['block', 'Bloquear'], ['unblock', 'Desbloquear'], ['restrict_assessments', 'Restringir avaliações'], ['revoke_course', 'Revogar curso'], ['revoke_key', 'Revogar Key'], ['end_sessions', 'Encerrar sessões'], ...(ME.role === 'dev' ? [['permanent_block', 'Bloqueio definitivo']] : [])].map(([k, l]) => `<button class="btn sm ${['block', 'permanent_block'].includes(k) ? 'danger' : ''}" data-act="action" data-k="${k}">${l}</button>`).join('')}<button class="btn sm" data-act="profilereset">Redefinir perfil</button>${ME.role === 'dev' ? '<button class="btn sm navy" data-act="team">Permissões de ADMIN</button>' : ''}</div>
  <div class="cols"><div>
    ${list('Cursos e progresso', d.courses.map((c) => row(esc(c.title), `${c.done}/${c.total} aulas · desde ${fmtDate(c.granted_at)}${c.expires_at ? ' · vence ' + fmtDate(c.expires_at) : ''}`, c.revoked_at ? badge('Revogado', 'bad') : c.completed_at ? badge('Concluído', 'ok') : '')), 'Nenhum curso.')}
    ${list('Medidas disciplinares', d.actions.map((a) => `<div class="item small"><div class="grow"><b>${esc(a.label)}</b> ${a.status === 'reversed' ? badge('Revertida', 'ok') : a.status === 'pending_approval' ? badge('Aguardando aprovação', 'warn') : a.status === 'rejected' ? badge('Recusada') : ''}<div class="muted">${fmtDate(a.created_at, true)} · ${esc(a.reason)}${a.duration_hours ? ' · ' + a.duration_hours + ' h' : ''}${a.actor_id ? '' : ' · automática'}${a.prev_state && a.new_state ? ` · de ${SITUATION[a.prev_state.status]?.[0]} para ${SITUATION[a.new_state.status]?.[0]}` : ''}</div>${a.contest ? `<div>Contestação: ${esc(a.contest.message)}</div>` : ''}</div>${a.status === 'active' && a.type !== 'unblock' && a.type !== 'end_sessions' ? `<button class="btn sm" data-act="reverse" data-id="${a.id}">Reverter</button>` : ''}</div>`), 'Nenhuma.')}
    ${list('Avaliações', d.attempts.map((a) => row(esc(a.quiz || 'Avaliação'), fmtDate(a.at, true), `${a.flagged ? badge('Sinalizada', 'bad') : ''}<b>${a.grade === null ? '' : a.grade + '%'}</b>`)), 'Nenhuma.')}
  </div><div>
    ${list('Keys', d.keys.map((k) => row('…' + esc(k.hint), fmtDate(k.at, true), k.status === 'revoked' ? badge('Revogada', 'bad') : '')), 'Nenhuma.')}
    ${list('Conquistas', d.achievements.map((a) => row(esc(a.title), esc(a.code), badge(a.status === 'valid' ? 'Válida' : 'Revogada', a.status === 'valid' ? 'ok' : 'bad'))), 'Nenhuma.')}
    ${list('Histórico', d.history.map((h) => row(esc(h.action), `${esc(h.course || '')} · ${fmtDate(h.at, true)}`)), 'Sem registros.')}
  </div></div>`);
  const reason = { name: 'reason', label: 'Motivo', type: 'textarea', required: true, max: 600 };
  bind(view, {
    action: (el) => {
      const k = el.dataset.k; const fields = [];
      if (['suspend', 'restrict_assessments'].includes(k)) fields.push({ name: 'hours', label: 'Duração em horas', type: 'number', value: 24, min: 1 });
      if (k === 'revoke_course') fields.push({ name: 'ref_id', label: 'Curso', type: 'select', options: d.courses.filter((c) => !c.revoked_at).map((c) => [c.course_id, c.title]), required: true });
      if (k === 'revoke_key') fields.push({ name: 'ref_id', label: 'Key', type: 'select', options: d.keys.filter((x) => x.status === 'active').map((x) => [x.key_id, '…' + x.hint]), required: true });
      modal({ title: el.textContent.trim(), submit: 'Aplicar', danger: k !== 'unblock', fields: [...fields, reason], onSubmit: async (v) => { await adm(`/students/${id}/actions`, 'POST', { ...v, type: k }); await done('Medida aplicada.'); } });
    },
    profilereset: () => modal({ title: 'Redefinir perfil', text: 'Apaga a bio e a capa e deixa o perfil privado.', submit: 'Redefinir', danger: true, fields: [], onSubmit: async () => { await adm(`/students/${id}/profile-reset`, 'POST', {}); await done('Perfil redefinido.'); } }),
    reverse: (el) => modal({ title: 'Reverter medida', submit: 'Reverter', fields: [reason], onSubmit: async (v) => { await adm(`/actions/${el.dataset.id}/reverse`, 'POST', v); await done('Revertida.'); } }),
    team: async () => {
      const t = await adm('/team');
      modal({ title: 'Permissões de ADMIN', text: 'Sem nenhuma marcada, a pessoa volta a ser só aluno.', fields: [{ name: 'permissions', label: 'Liberar', type: 'checks', value: t.team.find((x) => x.user_id === id)?.permissions, options: t.permissions.map((p) => [p, PERM_LABEL[p] || p]) }], onSubmit: async (v) => { await adm('/team/' + id, 'PUT', v); await done('Permissões atualizadas.'); } });
    },
  });
};

ROUTES['admin/moderacao'] = (view) => listView(view,
  (s) => adm(`/comments?page=${s.page}&status=${s.extra || 'visible'}`),
  (d, s) => head('Moderação e segurança', 'Comentários das aulas.', ME.permissions.includes('security') ? '<a class="btn" href="#admin/seguranca">Frio Security</a>' : '') + chips(s, [['', 'Visíveis'], ['hidden', 'Ocultos']])
    + (d.items.length ? `<div class="card list">${d.items.map((c) => `<div class="item"><div class="grow"><b>${esc(c.name || 'Aluno')}</b> <span class="small muted">em ${esc(c.lesson || '')} · ${fmtDate(c.created_at, true)}</span><p style="white-space:pre-wrap">${esc(c.body)}</p></div><button class="btn sm ${c.status === 'visible' ? 'danger' : ''}" data-act="hide" data-id="${c.id}" data-v="${c.status === 'visible' ? 1 : ''}">${c.status === 'visible' ? 'Ocultar' : 'Restaurar'}</button></div>`).join('')}</div>${pager(d)}` : empty('message-square', 'Nenhum comentário')),
  { hide: async (el, draw) => { await adm('/comments/' + el.dataset.id, 'POST', { hide: !!el.dataset.v }); toast('Feito.'); await draw(); } });

ROUTES['admin/seguranca'] = async (view) => {
  const d = await adm('/security');
  const t = d.totals;
  const block = (title, rows, none) => `<section class="card"><h3>${title}</h3><div class="list">${rows.join('') || `<p class="small muted">${none}</p>`}</div></section>`;
  const who = (x) => (x.user_id ? `<a href="#admin/aluno/${x.user_id}">${esc(x.name || 'Aluno')}</a>` : esc(x.name || 'Visitante'));
  paint(view, `${head('Frio Security', 'Incidentes, alertas e atividade da Academy.')}
  <div class="stats">${[['Incidentes críticos', t.critical], ['Alertas pendentes', t.pending], ['Contas suspensas', t.suspended], ['Avaliações sinalizadas', t.flagged], ['Falhas de login (24 h)', t.failed_logins], ['Acessos negados (24 h)', t.unauthorized]].map(([l, n]) => stat(l, n)).join('')}</div>
  <div class="cols"><div>
    ${block('Aguardando aprovação', d.pending.map((a) => `<div class="item small"><div class="grow">${who(a)} · <b>${esc(a.label)}</b><div class="muted">${esc(a.reason)}</div></div><button class="btn sm" data-act="approve" data-id="${a.id}" data-type="${a.type}" data-user="${a.user_id}">Aprovar</button><button class="btn sm ghost" data-act="reject" data-id="${a.id}">Recusar</button></div>`), 'Nada pendente.')}
    ${block('Contestações', d.contests.map((c) => `<div class="item small"><div class="grow">${who(c)}<div class="muted">Sobre: ${esc(c.action?.reason || '')}</div><div>${esc(c.message)}</div></div><button class="btn sm" data-act="contest" data-id="${c.id}">Responder</button></div>`), 'Nenhuma aberta.')}
    ${block('Histórico de incidentes', d.incidents.map((i) => `<div class="item small"><div class="grow">${who(i)} · ${esc(i.label)}<div class="muted">${fmtDate(i.created_at, true)} · ${esc(i.evidence?.rule || '')} (${i.evidence?.count || 1}x)${i.resolution ? ' · ' + esc(i.resolution) : ''}</div></div>${badge(...SEV[i.severity])}${i.status === 'open' ? `<button class="btn sm" data-act="resolve" data-id="${i.id}">Encerrar</button>` : badge(i.status === 'resolved' ? 'Resolvido' : 'Descartado', 'ok')}</div>`), 'Nenhum incidente.')}
  </div><div>
    ${block('Contas suspensas', d.suspended.map((x) => `<div class="item small"><div class="grow">${who({ ...x, name: x.full_name })}</div>${badge(...SITUATION[x.status])}</div>`), 'Nenhuma.')}
    ${block('Avaliações sinalizadas', d.flagged.map((x) => `<div class="item small"><div class="grow">${who(x)} · <a href="#admin/avaliacao/${x.quiz_id}">${esc(x.quiz || '')}</a><div class="muted">${esc(x.flag_reasons.join('; '))}</div></div></div>`), 'Nenhuma.')}
    ${block('Eventos suspeitos e acessos', d.events.slice(0, 25).map((e) => `<div class="item small"><div class="grow">${esc(e.label)}<div class="muted">${esc(e.name || 'Visitante')} · ${fmtDate(e.at, true)}</div></div></div>`), 'Sem eventos.')}
    ${block('Atividade administrativa', d.activity.map((a) => `<div class="item small"><div class="grow">${esc(a.actor_name)}: ${esc(a.action.replace(/_/g, ' '))}<div class="muted">${fmtDate(a.created_at, true)}</div></div></div>`), 'Sem registros.')}
  </div></div>`);
  const ask = (title, name, label, run) => modal({ title, submit: 'Confirmar', fields: [{ name, label, type: 'textarea', required: true, max: 600 }], onSubmit: async (v) => { await run(v); await done(); } });
  bind(view, {
    approve: async (el) => {
      const fields = [{ name: 'reason', label: 'Motivo da aprovação', type: 'textarea', required: true, max: 600 }];
      if (['revoke_course', 'revoke_key'].includes(el.dataset.type)) {
        const s = await adm('/students/' + el.dataset.user);
        fields.unshift({ name: 'ref_id', label: 'Alvo', type: 'select', required: true, options: el.dataset.type === 'revoke_key' ? s.keys.map((k) => [k.key_id, '…' + k.hint]) : s.courses.map((c) => [c.course_id, c.title]) });
      }
      modal({ title: 'Aprovar medida', submit: 'Aprovar', fields, onSubmit: async (v) => { await adm(`/actions/${el.dataset.id}/approve`, 'POST', v); await done('Aplicada.'); } });
    },
    reject: (el) => ask('Recusar medida', 'reason', 'Motivo', (v) => adm(`/actions/${el.dataset.id}/reverse`, 'POST', v)),
    resolve: (el) => ask('Encerrar incidente', 'resolution', 'Conclusão', (v) => adm('/incidents/' + el.dataset.id, 'POST', v)),
    contest: (el) => modal({ title: 'Responder contestação', submit: 'Enviar', fields: [{ name: 'accept', label: 'Aceitar e reverter a medida', type: 'checkbox', full: true }, { name: 'response', label: 'Resposta ao aluno', type: 'textarea', required: true, max: 1000 }], onSubmit: async (v) => { await adm('/contests/' + el.dataset.id, 'POST', v); await done('Respondida.'); } }),
  });
};

ROUTES['admin/automacoes'] = async (view) => {
  const d = await adm('/rules');
  const dev = ME.role === 'dev';
  paint(view, head('Automações e punições', 'Regras automáticas. Medidas graves sempre passam por uma pessoa.', dev ? `<button class="btn primary" data-act="edit">${icon('plus')}Nova regra</button>` : '') + (d.rules.length ? `<div class="card list">${d.rules.map((r) => `<div class="item"><div class="grow"><b>${esc(r.name)}</b><div class="small muted">Quando: ${esc(d.conditions[r.condition] || r.condition)}, ${r.threshold}x em ${r.window_hours} h → ${esc(d.punishments[r.punishment])}${r.duration_hours ? ' por ' + r.duration_hours + ' h' : ''}${r.requires_review ? ' (com revisão)' : ''}</div></div>${badge(...SEV[r.severity])}${badge(r.active ? 'Ativa' : 'Inativa', r.active ? 'ok' : '')}${dev ? `<button class="btn sm" data-act="edit" data-id="${r.id}">Editar</button><button class="btn sm danger" data-act="del" data-id="${r.id}">Excluir</button>` : ''}</div>`).join('')}</div>` : empty('workflow', 'Nenhuma regra')));
  bind(view, {
    edit: (el) => {
      const r = d.rules.find((x) => x.id === el.dataset.id) || {};
      modal({ title: r.id ? 'Editar regra' : 'Nova regra', fields: [
        { name: 'name', label: 'Nome', value: r.name, required: true, max: 100, full: true }, { name: 'description', label: 'Descrição', type: 'textarea', rows: 2, value: r.description, max: 500 },
        { name: 'condition', label: 'Condição / ocorrência', type: 'select', value: r.condition, options: Object.entries(d.conditions).filter(([k]) => k !== 'login_failed') },
        { name: 'severity', label: 'Gravidade', type: 'select', value: r.severity || 'low', options: opts(SEV) },
        { name: 'threshold', label: 'Reincidências para aplicar', type: 'number', value: r.threshold ?? 3, min: 1 }, { name: 'window_hours', label: 'Dentro de quantas horas', type: 'number', value: r.window_hours ?? 24, min: 1 },
        { name: 'punishment', label: 'Punição', type: 'select', value: r.punishment || 'warn', options: Object.entries(d.punishments) }, { name: 'duration_hours', label: 'Duração em horas (suspensão/restrição)', type: 'number', value: r.duration_hours ?? 24, min: 1 },
        { name: 'requires_review', label: 'Exigir revisão administrativa antes de aplicar', type: 'checkbox', value: r.requires_review }, { name: 'active', label: 'Regra ativa', type: 'checkbox', value: r.active },
      ], onSubmit: async (v) => { await adm(r.id ? '/rules/' + r.id : '/rules', r.id ? 'PUT' : 'POST', v); await done('Regra salva.'); } });
    },
    del: (el) => confirmDel('Excluir regra?', 'O histórico das medidas permanece.', '/rules/' + el.dataset.id),
  });
};

ROUTES['admin/conquistas'] = (view) => listView(view,
  (s) => adm(`/achievements?page=${s.page}&q=${encodeURIComponent(s.q)}`),
  (d, s) => head('Conquistas', `${d.total} emitida(s)`) + searchBox(s.q, 'Nome do aluno ou identificador') + (d.items.length ? table(['Aluno', 'Curso', 'Identificador', 'Emissão', 'Situação', ''], d.items.map((a) => `<tr><td><a href="#admin/aluno/${a.user_id}">${esc(a.student_name)}</a></td><td>${esc(a.course_title)}</td><td class="small"><a href="/academy/conquista/${esc(a.code)}" target="_blank" rel="noopener">${esc(a.code)}</a></td><td>${fmtDate(a.issued_at)}</td><td>${badge(a.status === 'valid' ? 'Válida' : 'Revogada', a.status === 'valid' ? 'ok' : 'bad')}${a.revoke_reason ? `<div class="small muted">${esc(a.revoke_reason)}</div>` : ''}</td><td>${ME.role === 'dev' ? `<button class="btn sm" data-act="toggle" data-id="${a.id}" data-v="${a.status === 'valid' ? 1 : ''}">${a.status === 'valid' ? 'Revogar' : 'Restaurar'}</button>` : ''}</td></tr>`)) + pager(d) : empty('medal', 'Nenhuma conquista')),
  { toggle: (el, draw) => modal({ title: el.dataset.v ? 'Revogar conquista' : 'Restaurar conquista', submit: 'Confirmar', fields: [{ name: 'reason', label: 'Motivo', type: 'textarea', required: true, max: 500 }], onSubmit: async (v) => { await adm('/achievements/' + el.dataset.id, 'POST', { ...v, revoke: !!el.dataset.v }); await draw(); } }) });

let logs = [];
ROUTES['admin/logs'] = (view) => listView(view,
  async (s) => { const d = await adm(`/logs?page=${s.page}&q=${encodeURIComponent(s.q)}&category=${s.extra}`); logs = d.items; return d; },
  (d, s) => head('Logs e auditoria', 'Registros que não podem ser alterados.') + searchBox(s.q, 'Buscar ação (ex.: key revogada)') + chips(s, [['', 'Tudo'], ...['autenticacao', 'cursos', 'keys', 'avaliacoes', 'disciplina', 'seguranca', 'permissoes', 'automacao', 'configuracoes'].map((c) => [c, c])])
    + (d.items.length ? table(['Quando', 'Responsável', 'Ação', 'Resultado', ''], d.items.map((l) => `<tr><td class="small">${fmtDate(l.created_at, true)}</td><td>${esc(l.actor_name)}<div class="small muted">${esc(l.actor_role)}</div></td><td>${esc(l.action.replace(/_/g, ' '))}<div class="small muted">${esc(l.category)}${l.reason ? ' · ' + esc(l.reason) : ''}</div></td><td>${badge(l.result === 'ok' ? 'OK' : 'Negado', l.result === 'ok' ? 'ok' : 'bad')}</td><td><button class="btn sm" data-act="info" data-id="${l.id}">Detalhes</button></td></tr>`)) + pager(d) : empty('scroll-text', 'Nenhum registro')),
  { info: (el) => { const l = logs.find((x) => String(x.id) === el.dataset.id); modal({ title: 'Registro #' + l.id, html: `<pre class="card small" style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(JSON.stringify(l, null, 2))}</pre>` }); } });

ROUTES['admin/configuracoes'] = async (view) => {
  const dev = ME.role === 'dev';
  const [{ settings: s }, team] = await Promise.all([adm('/settings'), dev ? adm('/team') : Promise.resolve(null)]);
  const fields = [
    { name: 'about', label: 'Texto "Sobre a Frio" da página inicial', type: 'textarea', value: s.about, max: 2000 },
    { name: 'support_url', label: 'Link de suporte (https)', value: s.support_url, full: true },
    { name: 'key_max_uses', label: 'Padrão: usos por Key', type: 'number', value: s.key_max_uses, min: 1 },
    { name: 'key_expires_days', label: 'Padrão: prazo de resgate (dias, 0 = sem)', type: 'number', value: s.key_expires_days, min: 0 },
    { name: 'key_access_days', label: 'Padrão: duração do acesso (dias, 0 = sem fim)', type: 'number', value: s.key_access_days, min: 0 },
    { name: 'key_transferable', label: 'Padrão: Keys transferíveis', type: 'checkbox', value: s.key_transferable },
    { name: 'comments_enabled', label: 'Comentários nas aulas ligados', type: 'checkbox', value: s.comments_enabled },
  ];
  paint(view, `${head('Configurações administrativas', '', `<button class="btn" data-act="announce">${icon('megaphone')}Enviar comunicado</button>`)}
  <form class="card stack" id="cfg" novalidate><div class="grid2">${fields.map(field).join('')}</div><button class="btn primary">Salvar</button></form>
  ${team ? `<section class="card"><h3>Equipe (ADMINs)</h3><p class="small muted">Para nomear alguém, abra o aluno em “Gerenciar alunos” e use “Permissões de ADMIN”.</p><div class="list">${team.team.map((t) => `<a class="item" href="#admin/aluno/${t.user_id}">${icon('user-cog')}<div class="grow">${esc(t.name || 'Pessoa')}<div class="small muted">${t.permissions.map((p) => PERM_LABEL[p] || p).join(', ')}</div></div></a>`).join('') || '<p class="small muted">Nenhum ADMIN nomeado.</p>'}</div></section>` : ''}`);
  $('#cfg', view).onsubmit = async (e) => { e.preventDefault(); try { await adm('/settings', 'PATCH', values(e.target, fields)); toast('Configurações salvas.'); } catch (err) { toast(err.message, true); } };
  bind(view, { announce: () => modal({ title: 'Comunicado para todos os alunos', submit: 'Enviar', fields: [{ name: 'title', label: 'Título', required: true, max: 140, full: true }, { name: 'body', label: 'Mensagem', type: 'textarea', required: true, max: 600 }], onSubmit: async (v) => { const r = await adm('/announce', 'POST', v); toast(`Enviado para ${r.sent} aluno(s).`); } }) });
};
