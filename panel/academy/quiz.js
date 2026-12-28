// Avaliações do aluno. A correção é toda no servidor; o navegador nunca recebe o gabarito antes da hora.
module.exports = function mountQuiz(app, c, security, progress) {
  const { supaAdmin, q, h, fail, str, uuid, notify, audit, guard, rateLimit, shuffle } = c;
  const G = guard();
  const api = '/api/academy';
  const GRACE = 30 * 1000;

  async function loadQuiz(req, id) {
    const quiz = await q(supaAdmin.from('academy_quizzes').select('*').eq('id', id).maybeSingle());
    if (!quiz || quiz.deleted_at || !quiz.published) fail(404, 'Avaliação não encontrada.');
    const a = await progress.access(req, quiz.course_id);
    if (a.preview) fail(403, 'Resgate uma Key deste curso para fazer a avaliação.', 'NO_ACCESS');
    return { quiz, course: a.course };
  }
  const windowError = (quiz) => {
    if (quiz.available_from && new Date(quiz.available_from) > new Date()) return 'Esta avaliação ainda não abriu.';
    if (quiz.available_until && new Date(quiz.available_until) < new Date()) return 'O prazo desta avaliação acabou.';
    return null;
  };
  const attemptsOf = (quizId, userId) => q(supaAdmin.from('academy_attempts').select('*').eq('quiz_id', quizId).eq('user_id', userId).order('attempt_no'));
  const overdue = (at) => at.deadline_at && Date.now() > new Date(at.deadline_at).getTime() + GRACE;

  function publicAttempt(at) {
    return {
      id: at.id, attempt_no: at.attempt_no, status: at.status, started_at: at.started_at, deadline_at: at.deadline_at,
      seconds_left: at.deadline_at ? Math.max(0, Math.floor((new Date(at.deadline_at) - Date.now()) / 1000)) : null,
      answers: at.answers,
      questions: at.questions.map((x) => ({ id: x.id, type: x.type, prompt: x.prompt, points: x.points, options: x.options })),
    };
  }

  // Corrige e encerra a tentativa. Só a primeira chamada vale (status precisa estar em andamento).
  async function finalize(quiz, at) {
    const bank = await q(supaAdmin.from('academy_questions').select('id,correct,explanation').eq('quiz_id', quiz.id));
    let score = 0; let max = 0; let essays = 0;
    const review = {};
    for (const x of at.questions) {
      max += Number(x.points);
      if (x.type === 'essay') { essays++; continue; }
      const right = bank.find((b) => b.id === x.id)?.correct;
      const ok = right !== undefined && String(at.answers[x.id] ?? '') === String(right);
      if (ok) score += Number(x.points);
      review[x.id] = { ok, points: ok ? Number(x.points) : 0 };
    }
    const grade = max ? Math.round((score / max) * 1000) / 10 : 0;
    const status = essays ? 'pending_review' : grade >= Number(quiz.min_grade) ? 'approved' : 'failed';
    const flags = [...(at.flag_reasons || [])];
    const seconds = (Date.now() - new Date(at.started_at)) / 1000;
    const tooFast = seconds < at.questions.length * 2 && at.questions.length >= 5;
    if (tooFast) flags.push('Respondida muito rápido');
    if (at.tab_leaves >= 5) flags.push(`Saiu da aba ${at.tab_leaves} vezes`);
    const rows = await q(supaAdmin.from('academy_attempts').update({
      submitted_at: new Date().toISOString(), score, max_score: max, grade, status, review,
      flagged: flags.length > 0, flag_reasons: flags,
    }).eq('id', at.id).eq('status', 'in_progress').select('*'));
    if (!rows.length) return q(supaAdmin.from('academy_attempts').select('*').eq('id', at.id).single());
    if (tooFast) await security.record(at.user_id, 'quiz_too_fast', { attempt_id: at.id });
    await q(supaAdmin.from('academy_history').insert({ user_id: at.user_id, course_id: at.course_id, action: `enviou a avaliação ${quiz.title}` }));
    await notify(at.user_id, 'quiz', 'Avaliação enviada', essays ? `${quiz.title}: aguardando correção.` : `${quiz.title}: nota ${grade}%.`, `#avaliacao/${quiz.id}`);
    if (status === 'approved') await progress.checkCompletion(at.user_id, at.course_id);
    return rows[0];
  }

  app.get(`${api}/quizzes`, G, h(async (req) => {
    const uid = req.user.id;
    const enrollments = (await q(supaAdmin.from('academy_enrollments').select('*').eq('user_id', uid))).filter(c.activeEnrollment);
    if (!enrollments.length) return { quizzes: [] };
    const ids = enrollments.map((e) => e.course_id);
    const courses = (await q(supaAdmin.from('academy_courses').select('*').in('id', ids))).filter(c.courseLive);
    const quizzes = (await q(supaAdmin.from('academy_quizzes').select('*').in('course_id', ids))).filter((x) => x.published && !x.deleted_at && courses.find((k) => k.id === x.course_id));
    const attempts = await q(supaAdmin.from('academy_attempts').select('quiz_id,status,grade').eq('user_id', uid));
    return {
      quizzes: quizzes.map((x) => {
        const mine = attempts.filter((a) => a.quiz_id === x.id && a.status !== 'voided');
        const grades = mine.filter((a) => a.status === 'approved' || a.status === 'failed').map((a) => Number(a.grade));
        const status = mine.find((a) => a.status === 'approved') ? 'approved' : mine.find((a) => a.status === 'pending_review') ? 'pending_review'
          : mine.find((a) => a.status === 'in_progress') ? 'in_progress' : mine.length ? 'failed' : 'new';
        return { id: x.id, title: x.title, course: courses.find((k) => k.id === x.course_id).title, status, used: mine.length, limit: x.attempts_limit,
          best: grades.length ? Math.max(...grades) : null, window: windowError(x) };
      }),
    };
  }));

  app.get(`${api}/quizzes/:id`, G, h(async (req) => {
    const { quiz, course } = await loadQuiz(req, uuid(req.params.id));
    let attempts = await attemptsOf(quiz.id, req.user.id);
    const open = attempts.find((a) => a.status === 'in_progress');
    if (open && overdue(open)) { await finalize(quiz, open); attempts = await attemptsOf(quiz.id, req.user.id); }
    const counted = attempts.filter((a) => a.status !== 'voided');
    const bank = await q(supaAdmin.from('academy_questions').select('id', { count: 'exact', head: true }).eq('quiz_id', quiz.id).is('deleted_at', null));
    const approved = counted.some((a) => a.status === 'approved');
    const canReview = quiz.feedback;
    const history = [];
    for (const a of attempts.filter((x) => x.status !== 'in_progress')) {
      const item = { id: a.id, attempt_no: a.attempt_no, status: a.status, grade: a.status === 'pending_review' ? null : a.grade, at: a.submitted_at };
      if (canReview && a.status !== 'pending_review' && a.status !== 'voided') {
        const show = approved || (quiz.attempts_limit && counted.length >= quiz.attempts_limit); // gabarito só quando não dá mais para usar
        const rows = show ? await q(supaAdmin.from('academy_questions').select('id,correct,explanation').eq('quiz_id', quiz.id)) : [];
        item.feedback = a.questions.map((x) => {
          const key = rows.find((r) => r.id === x.id);
          const label = (v) => x.options.find((o) => o.id === v)?.text ?? v ?? '';
          return { prompt: x.prompt, ok: a.review[x.id]?.ok ?? null, points: a.review[x.id]?.points ?? 0, max: x.points,
            answer: label(a.answers[x.id]), correct: key && x.type !== 'essay' ? label(key.correct) : null,
            explanation: key?.explanation || null, comment: a.review[x.id]?.comment || null };
        });
      }
      history.push(item);
    }
    const current = attempts.find((a) => a.status === 'in_progress');
    return {
      quiz: { id: quiz.id, title: quiz.title, description: quiz.description, course: course.title, course_id: course.id, min_grade: Number(quiz.min_grade),
        limit: quiz.attempts_limit, minutes: quiz.time_limit_min, questions: quiz.question_count ? Math.min(quiz.question_count, bank) : bank },
      used: counted.length, approved, blocked: windowError(quiz), history: history.reverse(),
      attempt: current ? publicAttempt(current) : null,
    };
  }));

  app.post(`${api}/quizzes/:id/start`, G, rateLimit(20, 10 * 60 * 1000), h(async (req) => {
    const uid = req.user.id;
    const { quiz, course } = await loadQuiz(req, uuid(req.params.id));
    if (!req.student.rules_accepted_at) fail(403, 'Leia e aceite as regras das avaliações antes de começar.', 'RULES');
    const until = req.student.assessments_blocked_until;
    if (until && new Date(until) > new Date()) fail(403, `Suas avaliações estão bloqueadas até ${new Date(until).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.`);
    const closed = windowError(quiz);
    if (closed) fail(403, closed);
    const attempts = await attemptsOf(quiz.id, uid);
    const open = attempts.find((a) => a.status === 'in_progress');
    if (open) {
      if (!overdue(open)) return { attempt: publicAttempt(open) };
      await finalize(quiz, open);
      fail(409, 'O tempo da tentativa anterior acabou e ela foi enviada. Atualize a página.');
    }
    const counted = attempts.filter((a) => a.status !== 'voided');
    if (counted.some((a) => a.status === 'pending_review')) fail(409, 'Aguarde a correção da tentativa enviada.');
    if (quiz.attempts_limit && counted.length >= quiz.attempts_limit) fail(403, 'Você já usou todas as tentativas.');

    let bank = await q(supaAdmin.from('academy_questions').select('*').eq('quiz_id', quiz.id).is('deleted_at', null).order('position'));
    if (!bank.length) fail(409, 'Esta avaliação ainda não tem perguntas.');
    if (quiz.question_count && quiz.question_count < bank.length) bank = shuffle(bank).slice(0, quiz.question_count);
    else if (quiz.shuffle_questions) bank = shuffle(bank);
    const questions = bank.map((x) => ({ id: x.id, type: x.type, prompt: x.prompt, points: Number(x.points),
      options: x.type === 'choice' && quiz.shuffle_options ? shuffle(x.options) : x.options }));
    let row;
    try {
      row = await q(supaAdmin.from('academy_attempts').insert({
        quiz_id: quiz.id, user_id: uid, course_id: course.id, attempt_no: (attempts.at(-1)?.attempt_no || 0) + 1, questions,
        deadline_at: quiz.time_limit_min ? new Date(Date.now() + quiz.time_limit_min * 60000).toISOString() : null,
      }).select('*').single());
    } catch (e) { if (e.dbCode === '23505') fail(409, 'Você já tem uma tentativa aberta. Atualize a página.'); throw e; }
    await audit(req, 'avaliacao_iniciada', 'avaliacoes', { target: quiz.id });
    return { attempt: publicAttempt(row) };
  }));

  async function openAttempt(req) {
    const at = await q(supaAdmin.from('academy_attempts').select('*').eq('id', uuid(req.params.id)).maybeSingle());
    if (!at || at.user_id !== req.user.id) fail(404, 'Tentativa não encontrada.');
    if (at.status !== 'in_progress') fail(409, 'Esta tentativa já foi enviada.', 'DONE');
    const { quiz } = await loadQuiz(req, at.quiz_id);
    return { at, quiz };
  }
  function cleanAnswers(at, incoming) {
    const out = { ...at.answers };
    for (const x of at.questions) {
      if (!incoming || !(x.id in incoming)) continue;
      const v = str(incoming[x.id], x.type === 'essay' ? 6000 : 60);
      if (v && x.type !== 'essay' && !x.options.some((o) => o.id === v)) continue;
      out[x.id] = v || '';
    }
    return out;
  }

  app.put(`${api}/attempts/:id`, G, rateLimit(120, 60 * 1000), h(async (req) => {
    const { at, quiz } = await openAttempt(req);
    if (overdue(at)) { await finalize(quiz, at); fail(409, 'O tempo acabou. A avaliação foi enviada.', 'DONE'); }
    await q(supaAdmin.from('academy_attempts').update({ answers: cleanAnswers(at, req.body?.answers) }).eq('id', at.id).eq('status', 'in_progress'));
    return {};
  }));
  app.post(`${api}/attempts/:id/left`, G, rateLimit(60, 60 * 1000), h(async (req) => {
    const { at } = await openAttempt(req);
    await q(supaAdmin.from('academy_attempts').update({ tab_leaves: at.tab_leaves + 1 }).eq('id', at.id));
    await security.record(req.user.id, 'quiz_tab_leave', { attempt_id: at.id });
    return {};
  }));
  app.post(`${api}/attempts/:id/submit`, G, h(async (req) => {
    const { at, quiz } = await openAttempt(req);
    if (!overdue(at)) at.answers = cleanAnswers(at, req.body?.answers); // fora do prazo vale o que já estava salvo
    await q(supaAdmin.from('academy_attempts').update({ answers: at.answers }).eq('id', at.id).eq('status', 'in_progress'));
    const done = await finalize(quiz, at);
    return { status: done.status, grade: done.status === 'pending_review' ? null : done.grade };
  }));
};
