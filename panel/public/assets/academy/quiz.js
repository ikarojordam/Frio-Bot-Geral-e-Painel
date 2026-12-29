/* Tela de avaliação. A correção acontece no servidor. */
'use strict';
const RULES_TEXT = `<ul class="prose" style="margin-left:18px"><li>Responda sozinho. As perguntas e alternativas podem mudar de ordem.</li><li>Se houver tempo, ele continua correndo mesmo se você fechar a página.</li><li>Cada tentativa conta no limite da avaliação.</li><li>Registramos quantas vezes a aba da prova é deixada, o tempo usado e suas respostas. Nada fora da Academy é observado.</li><li>Sinais fora do normal são analisados por uma pessoa da equipe. Você pode contestar qualquer medida.</li></ul>`;

ROUTES.avaliacao = async (view, id) => {
  const d = await api('/quizzes/' + id);
  if (!view.isConnected) return;
  const q = d.quiz;
  const status = { approved: ['Aprovado', 'ok'], failed: ['Não aprovado', 'bad'], pending_review: ['Aguardando correção', 'warn'], voided: ['Anulada', ''] };
  const at = d.attempt;
  if (!at) {
    const left = q.limit ? q.limit - d.used : Infinity;
    const pending = d.history.some((h) => h.status === 'pending_review');
    paint(view, `${head(q.title, q.course)}<div class="card stack"><p class="soft">${esc(q.description || '')}</p>
      <div class="row">${badge(q.questions + (q.questions === 1 ? ' pergunta' : ' perguntas'))}${badge('Nota mínima ' + q.min_grade + '%')}${badge(q.minutes ? q.minutes + ' minutos' : 'Sem limite de tempo')}${badge(q.limit ? `Tentativas ${d.used}/${q.limit}` : 'Tentativas livres')}</div>
      <h3>Regras</h3>${RULES_TEXT}
      ${d.blocked ? badge(d.blocked, 'warn') : d.approved ? badge('Você já foi aprovado', 'ok') : pending ? badge('Aguardando correção', 'warn') : left > 0 ? `<button class="btn primary" data-act="start">${ME.rules_accepted ? 'Começar' : 'Li as regras, começar'}</button>` : badge('Sem tentativas restantes', 'bad')}</div>
      ${d.history.map((h) => `<details class="mod"><summary><h3 class="grow">Tentativa ${h.attempt_no}</h3>${badge(...status[h.status])}<b>${h.grade === null ? '' : h.grade + '%'}</b><span class="small muted">${fmtDate(h.at, true)}</span></summary>${(h.feedback || []).map((f, i) => `<div class="q"><p><b>${i + 1}.</b> ${esc(f.prompt)}</p><p class="small">Sua resposta: ${esc(f.answer || '—')} ${f.ok === null ? '' : badge(`${f.points}/${f.max}`, f.ok ? 'ok' : 'bad')}</p>${f.correct ? `<p class="small muted">Resposta certa: ${esc(f.correct)}</p>` : ''}${f.explanation ? `<p class="small muted">${esc(f.explanation)}</p>` : ''}${f.comment ? `<p class="small">Comentário: ${esc(f.comment)}</p>` : ''}</div>`).join('') || '<p class="small muted" style="padding:12px 0">Sem comentários para esta tentativa.</p>'}</details>`).join('')}`);
    bind(view, {
      start: async () => {
        if (!ME.rules_accepted) { await api('/me/accept-rules', { method: 'POST', body: {} }); ME.rules_accepted = true; }
        await api(`/quizzes/${q.id}/start`, { method: 'POST', body: {} });
        await render();
      },
    });
    return;
  }

  paint(view, `${head(q.title, q.course)}<div class="timer"><span id="answered"></span><b id="clock">${at.seconds_left === null ? 'Sem limite de tempo' : fmtTime(at.seconds_left)}</b></div>
    <form class="card" id="exam">${at.questions.map((x, i) => `<fieldset class="q" style="border-width:${i ? '1px 0 0' : '0'}"><legend class="small muted">Pergunta ${i + 1} · ${x.points} ${x.points === 1 ? 'ponto' : 'pontos'}</legend><p style="margin-top:4px;white-space:pre-wrap">${esc(x.prompt)}</p>
      ${x.type === 'essay' ? `<textarea name="${x.id}" data-q="${x.id}" maxlength="6000" aria-label="Sua resposta">${esc(at.answers[x.id] || '')}</textarea>` : x.options.map((o) => `<label class="opt"><input type="radio" name="${x.id}" data-q="${x.id}" value="${esc(o.id)}" ${at.answers[x.id] === o.id ? 'checked' : ''}><span>${esc(o.text)}</span></label>`).join('')}</fieldset>`).join('')}
      <button class="btn primary" type="submit" style="margin-top:14px">Enviar avaliação</button></form>`);
  const form = $('#exam', view);
  const answers = () => Object.fromEntries(at.questions.map((x) => [x.id, form.elements[x.id]?.value || '']));
  const count = () => { $('#answered', view).textContent = `${Object.values(answers()).filter((v) => v.trim()).length} de ${at.questions.length} respondidas`; };
  let saveTimer = null; let sent = false;
  const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(async () => { if (sent) return; try { await api('/attempts/' + at.id, { method: 'PUT', body: { answers: answers() } }); } catch (e) { if (e.code === 'DONE') render(); else toast('Resposta ainda não salva: ' + e.message, true); } }, 700); };
  const submit = async () => {
    if (sent) return;
    sent = true; clearTimeout(saveTimer);
    try {
      const r = await api(`/attempts/${at.id}/submit`, { method: 'POST', body: { answers: answers() } });
      toast(r.status === 'pending_review' ? 'Enviada. Aguarde a correção.' : r.status === 'approved' ? `Aprovado com ${r.grade}%!` : `Enviada: nota ${r.grade}%.`);
      await render();
    } catch (e) { sent = false; toast(e.message, true); if (e.code === 'DONE') render(); }
  };
  form.addEventListener('input', () => { count(); save(); });
  form.onsubmit = (e) => {
    e.preventDefault();
    const missing = at.questions.length - Object.values(answers()).filter((v) => v.trim()).length;
    modal({ title: 'Enviar avaliação?', text: missing ? `Ainda há ${missing} sem resposta.` : 'Depois de enviar não dá para mudar.', submit: 'Enviar', onSubmit: submit });
  };
  count();
  if (at.seconds_left !== null) {
    const end = Date.now() + at.seconds_left * 1000;
    const t = setInterval(() => { const s = Math.ceil((end - Date.now()) / 1000); const el = $('#clock', view); if (el) el.textContent = fmtTime(s); if (s <= 0) { clearInterval(t); submit(); } }, 500);
    cleanup.push(() => clearInterval(t));
  }
  const left = () => { if (document.hidden && !sent) api(`/attempts/${at.id}/left`, { method: 'POST', body: {} }).catch(() => {}); };
  document.addEventListener('visibilitychange', left);
  cleanup.push(() => document.removeEventListener('visibilitychange', left));
};
