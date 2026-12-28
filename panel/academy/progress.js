// Regras de acesso, progresso e conclusão. Tudo calculado no servidor.
module.exports = function createProgress(c) {
  const { supaAdmin, q, fail, notify, audit, live, courseLive, activeEnrollment, random } = c;

  // Estrutura publicada de um curso: módulos e aulas visíveis, na ordem.
  async function outline(courseId) {
    const [modules, lessons] = await Promise.all([
      q(supaAdmin.from('academy_modules').select('*').eq('course_id', courseId).is('deleted_at', null).order('position')),
      q(supaAdmin.from('academy_lessons').select('id,module_id,type,title,summary,duration_seconds,position,published,publish_at,deleted_at')
        .eq('course_id', courseId).is('deleted_at', null).order('position')),
    ]);
    const out = modules.filter(live).map((m) => ({ id: m.id, title: m.title, category: m.category, lessons: lessons.filter((l) => l.module_id === m.id && live(l)) }));
    return { modules: out, lessons: out.flatMap((m) => m.lessons) };
  }

  // Aluno só entra em curso publicado com acesso vigente. Equipe com permissão de cursos pode pré-visualizar.
  async function access(req, courseId) {
    const course = await q(supaAdmin.from('academy_courses').select('*').eq('id', courseId).maybeSingle());
    if (!course || course.deleted_at) fail(404, 'Curso não encontrado.');
    const enrollment = await q(supaAdmin.from('academy_enrollments').select('*').eq('user_id', req.user.id).eq('course_id', courseId).maybeSingle());
    const staff = req.academy.perms.includes('courses');
    const allowed = courseLive(course) && activeEnrollment(enrollment);
    if (!allowed && !staff) {
      await q(supaAdmin.from('academy_events').insert({ user_id: req.user.id, type: 'locked_content', detail: { course_id: courseId } }));
      fail(403, 'Você ainda não tem acesso a este curso.', 'NO_ACCESS');
    }
    return { course, enrollment, preview: !allowed };
  }

  async function lessonAccess(req, lessonId) {
    const lesson = await q(supaAdmin.from('academy_lessons').select('*').eq('id', lessonId).maybeSingle());
    if (!lesson || lesson.deleted_at) fail(404, 'Aula não encontrada.');
    const a = await access(req, lesson.course_id);
    if (!a.preview) {
      const module = await q(supaAdmin.from('academy_modules').select('*').eq('id', lesson.module_id).maybeSingle());
      if (!live(lesson) || !live(module)) fail(404, 'Aula não disponível.');
    }
    return { lesson, ...a };
  }

  async function summary(userId, courseId) {
    const { modules, lessons } = await outline(courseId);
    const rows = await q(supaAdmin.from('academy_progress').select('lesson_id,completed_at').eq('user_id', userId).eq('course_id', courseId));
    const done = new Set(rows.filter((r) => r.completed_at).map((r) => r.lesson_id));
    const completed = lessons.filter((l) => done.has(l.id)).length;
    return {
      total: lessons.length, completed, percent: lessons.length ? Math.round((completed / lessons.length) * 100) : 0,
      modules_total: modules.length,
      modules_done: modules.filter((m) => m.lessons.length && m.lessons.every((l) => done.has(l.id))).length,
      done, lessons, modules,
    };
  }

  // Confere os requisitos e emite a Conquista Digital uma única vez.
  async function checkCompletion(userId, courseId) {
    const course = await q(supaAdmin.from('academy_courses').select('*').eq('id', courseId).maybeSingle());
    const enrollment = await q(supaAdmin.from('academy_enrollments').select('*').eq('user_id', userId).eq('course_id', courseId).maybeSingle());
    if (!course || !courseLive(course) || !activeEnrollment(enrollment)) return null;
    const existing = await q(supaAdmin.from('academy_achievements').select('id').eq('user_id', userId).eq('course_id', courseId).maybeSingle());
    if (existing) return null;

    const s = await summary(userId, courseId);
    const quizzes = (await q(supaAdmin.from('academy_quizzes').select('id,published,required,deleted_at').eq('course_id', courseId)))
      .filter((x) => x.published && x.required && !x.deleted_at);
    if (!s.total && !quizzes.length) return null;
    if (course.require_all_lessons && s.completed < s.total) return null;
    if (course.require_quizzes && quizzes.length) {
      const approved = await q(supaAdmin.from('academy_attempts').select('quiz_id').eq('user_id', userId).eq('status', 'approved').in('quiz_id', quizzes.map((x) => x.id)));
      if (quizzes.some((x) => !approved.find((a) => a.quiz_id === x.id))) return null;
    }
    // curso sem exigência nenhuma ligada: precisa ao menos ter concluído tudo
    if (!course.require_all_lessons && !(course.require_quizzes && quizzes.length) && s.completed < s.total) return null;

    const student = await q(supaAdmin.from('academy_students').select('full_name,avatar_url').eq('user_id', userId).maybeSingle());
    const now = new Date().toISOString();
    let ach;
    try {
      ach = await q(supaAdmin.from('academy_achievements').insert({
        code: `FA-${random(4)}-${random(4)}-${random(4)}`, user_id: userId, course_id: courseId,
        student_name: student?.full_name || 'Aluno', course_title: course.title, hours: course.hours,
        avatar_url: student?.avatar_url || null, completed_at: now,
      }).select('*').single());
    } catch (e) { if (e.dbCode === '23505') return null; throw e; }
    await q(supaAdmin.from('academy_enrollments').update({ completed_at: now }).eq('user_id', userId).eq('course_id', courseId));
    await q(supaAdmin.from('academy_history').insert({ user_id: userId, course_id: courseId, action: 'concluiu o curso' }));
    await notify(userId, 'achievement', 'Nova conquista digital', `Você concluiu "${course.title}".`, '#conquistas');
    await audit(null, 'conquista_emitida', 'conquistas', { system: true, target: ach.code, context: { user_id: userId } });
    return ach.code;
  }

  return { outline, access, lessonAccess, summary, checkCompletion };
};
