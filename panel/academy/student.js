// Área do aluno.
const { cleanHome, imageUrls } = require('./home');
module.exports = function mountStudent(app, c, security, progress) {
  const {
    supaAdmin, q, page, h, fail, str, num, int, bool, uuid, live, courseLive, activeEnrollment, audit, notify,
    settings, publicUrl, signed, guard, rateLimit, sha256, random,
  } = c;
  const G = guard();
  const R = guard({ allowRestricted: true });
  const api = '/api/academy';

  const card = (course) => ({
    id: course.id, title: course.title, description: course.description, category: course.category,
    instructor: course.instructor, hours: Number(course.hours), level: course.level, featured: course.featured,
    cover: publicUrl(course.cover_path), banner: publicUrl(course.banner_path), published_at: course.published_at, created_at: course.created_at,
  });
  const liveCourses = async () => (await q(supaAdmin.from('academy_courses').select('*').eq('status', 'published').is('deleted_at', null)
    .order('created_at', { ascending: false }).limit(200))).filter(courseLive);

  // ── público ──
  app.get(`${api}/public/home`, rateLimit(60, 60 * 1000), h(async () => {
    const [courses, s] = await Promise.all([liveCourses(), settings()]);
    courses.sort((a, b) => Number(b.featured) - Number(a.featured));
    const home = cleanHome(s.home);
    const shown = home.blocks.some((b) => b.type === 'courses' && b.on) ? courses.slice(0, 12).map(card) : [];
    return { courses: shown, about: s.about, support_url: s.support_url, home, images: imageUrls(home, publicUrl) };
  }));

  app.get(`${api}/public/achievement/:code`, rateLimit(30, 60 * 1000), h(async (req) => {
    const code = String(req.params.code || '').toUpperCase();
    if (!/^FA-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) fail(404, 'Conquista não encontrada.');
    const a = await q(supaAdmin.from('academy_achievements').select('code,student_name,course_title,completed_at,issued_at,status').eq('code', code).maybeSingle());
    if (!a) fail(404, 'Conquista não encontrada.');
    return { achievement: a };
  }));

  // ── eu ──
  app.get(`${api}/me`, R, h(async (req) => {
    const unread = await q(supaAdmin.from('academy_notifications').select('id', { count: 'exact', head: true }).eq('user_id', req.user.id).is('read_at', null));
    const s = await settings();
    return {
      me: {
        id: req.user.id, name: req.student.full_name, email: req.user.email, avatar: req.student.avatar_url,
        role: req.academy.role, permissions: req.academy.perms, rules_accepted: !!req.student.rules_accepted_at,
      },
      restriction: req.restriction, unread, comments_enabled: s.comments_enabled, support_url: s.support_url,
    };
  }));

  app.patch(`${api}/me`, G, h(async (req) => {
    const name = str(req.body?.name, 120, true, 'Nome completo');
    if (name.length < 3 || !/\p{L}/u.test(name)) fail(400, 'Informe seu nome completo.');
    await q(supaAdmin.from('academy_students').update({ full_name: name }).eq('user_id', req.user.id));
    await audit(req, 'perfil_atualizado', 'conta');
    return {};
  }));

  app.post(`${api}/me/accept-rules`, G, h(async (req) => {
    await q(supaAdmin.from('academy_students').update({ rules_accepted_at: new Date().toISOString() }).eq('user_id', req.user.id));
    await audit(req, 'regras_aceitas', 'avaliacoes');
    return {};
  }));

  app.get(`${api}/me/sessions`, G, h(async (req) => {
    const rows = await q(supaAdmin.from('academy_sessions').select('session_id,device,created_at').eq('user_id', req.user.id).order('created_at', { ascending: false }).limit(20));
    const alive = await q(supaAdmin.from('active_sessions').select('id').eq('user_id', req.user.id).gt('expires_at', new Date().toISOString()));
    const ids = new Set(alive.map((x) => String(x.id)));
    return { sessions: rows.filter((r) => ids.has(r.session_id)).map((r) => ({ id: r.session_id, device: r.device, created_at: r.created_at, current: r.session_id === String(req.sessionId) })) };
  }));
  app.post(`${api}/me/sessions/end`, G, h(async (req) => {
    const id = str(req.body?.id, 80, true, 'Sessão');
    await q(supaAdmin.from('academy_sessions').delete().eq('session_id', id).eq('user_id', req.user.id));
    await audit(req, 'sessao_encerrada', 'seguranca');
    return {};
  }));

  // ── início ──
  async function myCourses(userId) {
    const enrollments = await q(supaAdmin.from('academy_enrollments').select('*').eq('user_id', userId));
    const active = enrollments.filter(activeEnrollment);
    if (!active.length) return [];
    const courses = await q(supaAdmin.from('academy_courses').select('*').in('id', active.map((e) => e.course_id)));
    const out = [];
    for (const e of active) {
      const course = courses.find((x) => x.id === e.course_id);
      if (!courseLive(course)) continue;
      const s = await progress.summary(userId, course.id);
      out.push({
        ...card(course), total: s.total, completed: s.completed, percent: s.percent, modules_done: s.modules_done, modules_total: s.modules_total,
        completed_at: e.completed_at, expires_at: e.expires_at, last_access: e.last_access, last_lesson_id: e.last_lesson_id,
      });
    }
    return out.sort((a, b) => String(b.last_access || '').localeCompare(String(a.last_access || '')));
  }

  app.get(`${api}/dashboard`, G, h(async (req) => {
    const uid = req.user.id;
    const [mine, all, achievements, notifications, history] = await Promise.all([
      myCourses(uid), liveCourses(),
      q(supaAdmin.from('academy_achievements').select('code,course_title,issued_at').eq('user_id', uid).eq('status', 'valid').order('issued_at', { ascending: false }).limit(4)),
      q(supaAdmin.from('academy_notifications').select('*').eq('user_id', uid).order('created_at', { ascending: false }).limit(5)),
      q(supaAdmin.from('academy_history').select('*').eq('user_id', uid).order('id', { ascending: false }).limit(10)),
    ]);
    let resume = null;
    const current = mine.find((m) => m.percent < 100 && m.total) || mine.find((m) => m.total);
    if (current) {
      const s = await progress.summary(uid, current.id);
      const last = s.lessons.find((l) => l.id === current.last_lesson_id);
      const lesson = (last && !s.done.has(last.id) ? last : null) || s.lessons.find((l) => !s.done.has(l.id)) || last || s.lessons[0];
      if (lesson) resume = { course_id: current.id, course: current.title, lesson_id: lesson.id, lesson: lesson.title, percent: current.percent };
    }
    let upcoming = [];
    if (mine.length) {
      const quizzes = (await q(supaAdmin.from('academy_quizzes').select('*').in('course_id', mine.map((m) => m.id))))
        .filter((x) => x.published && !x.deleted_at && (!x.available_until || new Date(x.available_until) > new Date()));
      const ok = quizzes.length ? await q(supaAdmin.from('academy_attempts').select('quiz_id').eq('user_id', uid).eq('status', 'approved').in('quiz_id', quizzes.map((x) => x.id))) : [];
      upcoming = quizzes.filter((x) => !ok.find((a) => a.quiz_id === x.id)).slice(0, 5)
        .map((x) => ({ id: x.id, title: x.title, course: mine.find((m) => m.id === x.course_id)?.title, available_from: x.available_from }));
    }
    const names = history.length ? await q(supaAdmin.from('academy_courses').select('id,title').in('id', [...new Set(history.map((x) => x.course_id).filter(Boolean))])) : [];
    const lessonIds = [...new Set(history.map((x) => x.lesson_id).filter(Boolean))];
    const lessonNames = lessonIds.length ? await q(supaAdmin.from('academy_lessons').select('id,title').in('id', lessonIds)) : [];
    return {
      courses: mine, resume, upcoming, achievements, notifications,
      available: all.filter((x) => !mine.find((m) => m.id === x.id)).slice(0, 6).map(card),
      history: history.map((x) => ({
        action: x.action, at: x.created_at, course: names.find((n) => n.id === x.course_id)?.title || null,
        lesson: lessonNames.find((n) => n.id === x.lesson_id)?.title || null,
      })),
    };
  }));

  // ── cursos ──
  app.get(`${api}/catalog`, G, h(async (req) => {
    const enrollments = await q(supaAdmin.from('academy_enrollments').select('*').eq('user_id', req.user.id));
    const owned = new Set(enrollments.filter(activeEnrollment).map((e) => e.course_id));
    return { courses: (await liveCourses()).map((x) => ({ ...card(x), owned: owned.has(x.id) })) };
  }));
  app.get(`${api}/my-courses`, G, h(async (req) => ({ courses: await myCourses(req.user.id) })));

  app.get(`${api}/courses/:id`, G, h(async (req) => {
    const id = uuid(req.params.id);
    const course = await q(supaAdmin.from('academy_courses').select('*').eq('id', id).maybeSingle());
    const enrollment = await q(supaAdmin.from('academy_enrollments').select('*').eq('user_id', req.user.id).eq('course_id', id).maybeSingle());
    const owned = activeEnrollment(enrollment);
    if (!course || course.deleted_at || (!courseLive(course) && !req.academy.perms.includes('courses'))) fail(404, 'Curso não encontrado.');
    const s = await progress.summary(req.user.id, id);
    const quizzes = (await q(supaAdmin.from('academy_quizzes').select('*').eq('course_id', id))).filter((x) => x.published && !x.deleted_at);
    return {
      course: { ...card(course), require_all_lessons: course.require_all_lessons, require_quizzes: course.require_quizzes },
      owned, preview: !owned && req.academy.perms.includes('courses'), percent: s.percent,
      modules: s.modules.map((m) => ({
        id: m.id, title: m.title, category: m.category,
        lessons: m.lessons.map((l) => ({ id: l.id, type: l.type, title: l.title, duration: l.duration_seconds, done: s.done.has(l.id) })),
      })),
      quizzes: quizzes.map((x) => ({ id: x.id, title: x.title, module_id: x.module_id, kind: x.kind, required: x.required })),
    };
  }));

  // ── aula ──
  app.get(`${api}/lessons/:id`, G, h(async (req) => {
    const uid = req.user.id;
    const { lesson, course, preview } = await progress.lessonAccess(req, uuid(req.params.id));
    const now = new Date().toISOString();
    let row = await q(supaAdmin.from('academy_progress').select('*').eq('user_id', uid).eq('lesson_id', lesson.id).maybeSingle());
    if (!row) {
      await q(supaAdmin.from('academy_progress').upsert({ user_id: uid, lesson_id: lesson.id, course_id: course.id }, { onConflict: 'user_id,lesson_id' }));
      await q(supaAdmin.from('academy_history').insert({ user_id: uid, course_id: course.id, lesson_id: lesson.id, action: 'abriu a aula' }));
      row = await q(supaAdmin.from('academy_progress').select('*').eq('user_id', uid).eq('lesson_id', lesson.id).maybeSingle());
    } else {
      await q(supaAdmin.from('academy_progress').update({ last_access: now, last_beat: null }).eq('user_id', uid).eq('lesson_id', lesson.id));
    }
    await q(supaAdmin.from('academy_enrollments').update({ last_lesson_id: lesson.id, last_access: now }).eq('user_id', uid).eq('course_id', course.id));

    const TTL = 2 * 3600;
    const video = lesson.video_path ? await signed(lesson.video_path, TTL) : lesson.video_url;
    const variants = [];
    for (const v of lesson.video_variants || []) variants.push({ label: v.label, src: v.path ? await signed(v.path, TTL) : v.url });
    const subtitles = [];
    for (const [i, t] of (lesson.subtitles || []).entries()) subtitles.push({ label: t.label, lang: t.lang, src: t.path ? `${api}/lessons/${lesson.id}/subtitles/${i}` : t.url });
    const files = (await q(supaAdmin.from('academy_files').select('*').eq('lesson_id', lesson.id).is('deleted_at', null).order('created_at')))
      .filter((f) => f.kind === 'material' || f.kind === 'image');
    const images = [];
    for (const f of files.filter((x) => x.kind === 'image')) images.push({ name: f.name, src: await signed(f.path, TTL) });
    const { lessons } = await progress.outline(course.id);
    const i = lessons.findIndex((x) => x.id === lesson.id);
    const done = await q(supaAdmin.from('academy_progress').select('lesson_id').eq('user_id', uid).eq('course_id', course.id).not('completed_at', 'is', null));
    const doneSet = new Set(done.map((d) => d.lesson_id));
    const quizzes = (await q(supaAdmin.from('academy_quizzes').select('id,title,published,deleted_at').eq('course_id', course.id).eq('module_id', lesson.module_id)))
      .filter((x) => x.published && !x.deleted_at);
    return {
      lesson: {
        id: lesson.id, type: lesson.type, title: lesson.title, summary: lesson.summary, body: lesson.body, links: lesson.links || [],
        video, variants, subtitles, images, duration: lesson.duration_seconds,
        files: files.filter((f) => f.kind === 'material').map((f) => ({ id: f.id, name: f.name, size: f.size })),
      },
      course: { id: course.id, title: course.title }, preview,
      state: { position: Number(row.position_seconds), completed: !!row.completed_at, saved: row.saved, favorite: row.favorite, note: row.note || '' },
      playlist: lessons.map((x) => ({ id: x.id, type: x.type, title: x.title, done: doneSet.has(x.id) })),
      prev: lessons[i - 1]?.id || null, next: lessons[i + 1]?.id || null,
      quizzes: quizzes.map((x) => ({ id: x.id, title: x.title })),
    };
  }));

  // Legendas passam pelo servidor (mesma origem) para o player aceitar.
  app.get(`${api}/lessons/:id/subtitles/:n`, G, h(async (req, res) => {
    const { lesson } = await progress.lessonAccess(req, uuid(req.params.id));
    const t = (lesson.subtitles || [])[int(req.params.n, -1, -1, 20)];
    if (!t?.path) fail(404, 'Legenda não encontrada.');
    const { data, error } = await supaAdmin.storage.from(c.BUCKET).download(t.path);
    if (error) fail(404, 'Legenda não encontrada.');
    res.type('text/vtt; charset=utf-8').send(Buffer.from(await data.arrayBuffer()));
  }));

  // Arquivo privado: confere o acesso e devolve um endereço que vale 5 minutos.
  app.get(`${api}/files/:id`, G, h(async (req) => {
    const f = await q(supaAdmin.from('academy_files').select('*').eq('id', uuid(req.params.id)).maybeSingle());
    if (!f || f.deleted_at) fail(404, 'Arquivo não encontrado.');
    if (f.lesson_id) await progress.lessonAccess(req, f.lesson_id);
    else if (f.course_id) await progress.access(req, f.course_id);
    else if (!req.academy.perms.includes('library')) fail(403, 'Sem acesso a este arquivo.');
    const link = await signed(f.path, 300, f.name);
    if (!link) fail(502, 'Não foi possível gerar o link do arquivo.');
    return { url: link };
  }));

  // Progresso: o servidor só conta o tempo que realmente passou (até 2x de velocidade).
  app.post(`${api}/lessons/:id/progress`, G, rateLimit(120, 60 * 1000), h(async (req) => {
    const { lesson, preview } = await progress.lessonAccess(req, uuid(req.params.id));
    if (preview) return {};
    const max = lesson.duration_seconds || 6 * 3600;
    const position = num(req.body?.position, null, 0, max);
    if (position === null) fail(400, 'Posição inválida.');
    const row = await q(supaAdmin.from('academy_progress').select('*').eq('user_id', req.user.id).eq('lesson_id', lesson.id).maybeSingle());
    if (!row) fail(409, 'Abra a aula novamente.');
    const now = Date.now();
    let watched = Number(row.watched_seconds);
    if (row.last_beat) {
      const elapsed = (now - new Date(row.last_beat).getTime()) / 1000;
      const moved = position - Number(row.position_seconds);
      if (moved > 0) watched += Math.min(moved, elapsed * 2.1, 45);
    }
    if (lesson.duration_seconds) watched = Math.min(watched, lesson.duration_seconds);
    await q(supaAdmin.from('academy_progress').update({
      position_seconds: position, watched_seconds: watched, last_beat: new Date(now).toISOString(), last_access: new Date(now).toISOString(),
    }).eq('user_id', req.user.id).eq('lesson_id', lesson.id));
    return { watched: Math.floor(watched) };
  }));

  app.post(`${api}/lessons/:id/complete`, G, rateLimit(30, 60 * 1000), h(async (req) => {
    const uid = req.user.id;
    const { lesson, course, preview } = await progress.lessonAccess(req, uuid(req.params.id));
    if (preview) fail(409, 'Pré-visualização não registra progresso.');
    const row = await q(supaAdmin.from('academy_progress').select('*').eq('user_id', uid).eq('lesson_id', lesson.id).maybeSingle());
    if (!row) fail(409, 'Abra a aula antes de concluir.');
    if (row.completed_at) return { completed: true };
    const hasVideo = !!(lesson.video_path || lesson.video_url);
    const open = (Date.now() - new Date(row.first_access).getTime()) / 1000;
    let missing = null;
    if (hasVideo && lesson.duration_seconds) {
      if (Number(row.watched_seconds) < lesson.duration_seconds * 0.85) missing = 'Assista à aula até o fim para concluir.';
    } else if (open < 10) missing = 'Veja o conteúdo da aula antes de concluir.';
    if (missing) {
      await q(supaAdmin.from('academy_progress').update({ anomalies: row.anomalies + 1 }).eq('user_id', uid).eq('lesson_id', lesson.id));
      await security.record(uid, 'progress_anomaly', { lesson_id: lesson.id, watched: Math.floor(row.watched_seconds) });
      fail(409, missing);
    }
    await q(supaAdmin.from('academy_progress').update({ completed_at: new Date().toISOString() }).eq('user_id', uid).eq('lesson_id', lesson.id));
    await q(supaAdmin.from('academy_history').insert({ user_id: uid, course_id: course.id, lesson_id: lesson.id, action: 'concluiu a aula' }));
    const achievement = await progress.checkCompletion(uid, course.id);
    return { completed: true, achievement };
  }));

  app.patch(`${api}/lessons/:id/mine`, G, h(async (req) => {
    const { lesson, course } = await progress.lessonAccess(req, uuid(req.params.id));
    const patch = {};
    if ('saved' in (req.body || {})) patch.saved = bool(req.body.saved);
    if ('favorite' in req.body) patch.favorite = bool(req.body.favorite);
    if ('note' in req.body) patch.note = str(req.body.note, 4000, false, 'Nota');
    if (!Object.keys(patch).length) fail(400, 'Nada para salvar.');
    await q(supaAdmin.from('academy_progress').upsert({ user_id: req.user.id, lesson_id: lesson.id, course_id: course.id, ...patch }, { onConflict: 'user_id,lesson_id' }));
    return {};
  }));

  app.get(`${api}/saved`, G, h(async (req) => {
    const rows = (await q(supaAdmin.from('academy_progress').select('lesson_id,course_id,saved,favorite,note').eq('user_id', req.user.id).order('last_access', { ascending: false }).limit(500)))
      .filter((r) => r.saved || r.favorite || r.note);
    if (!rows.length) return { lessons: [] };
    const lessons = await q(supaAdmin.from('academy_lessons').select('id,title,deleted_at').in('id', rows.map((r) => r.lesson_id)));
    const courses = await q(supaAdmin.from('academy_courses').select('id,title').in('id', [...new Set(rows.map((r) => r.course_id))]));
    return {
      lessons: rows.map((r) => {
        const l = lessons.find((x) => x.id === r.lesson_id);
        return l && !l.deleted_at ? { id: l.id, title: l.title, course: courses.find((x) => x.id === r.course_id)?.title, saved: r.saved, favorite: r.favorite, note: r.note } : null;
      }).filter(Boolean),
    };
  }));

  // ── comentários ──
  app.get(`${api}/lessons/:id/comments`, G, h(async (req) => {
    const { lesson } = await progress.lessonAccess(req, uuid(req.params.id));
    const rows = await q(supaAdmin.from('academy_comments').select('*').eq('lesson_id', lesson.id).order('created_at').limit(300));
    const ids = [...new Set(rows.map((r) => r.user_id))];
    const people = ids.length ? await q(supaAdmin.from('academy_students').select('user_id,full_name,avatar_url').in('user_id', ids)) : [];
    return {
      comments: rows.filter((r) => r.status === 'visible').map((r) => {
        const p = people.find((x) => x.user_id === r.user_id);
        return { id: r.id, parent_id: r.parent_id, body: r.body, at: r.created_at, name: p?.full_name || 'Aluno', avatar: p?.avatar_url || null, mine: r.user_id === req.user.id };
      }),
    };
  }));
  app.post(`${api}/lessons/:id/comments`, G, rateLimit(10, 5 * 60 * 1000), h(async (req) => {
    if (!(await settings()).comments_enabled) fail(403, 'Os comentários estão desativados.');
    const { lesson, course } = await progress.lessonAccess(req, uuid(req.params.id));
    const body = str(req.body?.body, 1500, true, 'Comentário');
    let parent = null;
    if (req.body.parent_id) {
      parent = await q(supaAdmin.from('academy_comments').select('*').eq('id', uuid(req.body.parent_id)).maybeSingle());
      if (!parent || parent.lesson_id !== lesson.id || parent.status !== 'visible') fail(404, 'Comentário não encontrado.');
    }
    await q(supaAdmin.from('academy_comments').insert({ lesson_id: lesson.id, course_id: course.id, user_id: req.user.id, parent_id: parent ? parent.parent_id || parent.id : null, body }));
    if (parent && parent.user_id !== req.user.id) await notify(parent.user_id, 'notice', 'Responderam seu comentário', lesson.title, `#aula/${lesson.id}`);
    return {};
  }));
  app.delete(`${api}/comments/:id`, G, h(async (req) => {
    const r = await q(supaAdmin.from('academy_comments').update({ status: 'deleted' }).eq('id', uuid(req.params.id)).eq('user_id', req.user.id).select('id'));
    if (!r.length) fail(404, 'Comentário não encontrado.');
    return {};
  }));

  // ── Keys ──
  const KEY_ERRORS = {
    invalid: 'Key não encontrada. Confira se digitou certo.', revoked: 'Esta Key foi cancelada.', expired: 'Esta Key venceu.',
    used: 'Esta Key já foi usada.', already: 'Você já resgatou esta Key.', has_access: 'Você já tem acesso aos cursos desta Key.',
  };
  app.post(`${api}/keys/redeem`, G, rateLimit(10, 10 * 60 * 1000), h(async (req) => {
    const uid = req.user.id;
    const code = String(req.body?.code || '').toUpperCase().replace(/\s/g, '');
    if (!/^ACAD-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}$/.test(code)) fail(400, 'Formato: ACAD-XXXXX-XXXXX-XXXXX.');
    const recent = await q(supaAdmin.from('academy_events').select('id', { count: 'exact', head: true }).eq('user_id', uid).eq('type', 'key_invalid')
      .gt('created_at', new Date(Date.now() - 3600 * 1000).toISOString()));
    if (recent >= 10) fail(429, 'Muitas Keys erradas. Tente de novo em uma hora.');
    const r = await q(supaAdmin.rpc('academy_redeem_key', { p_hash: sha256(code), p_user: uid }));
    if (!r.ok) {
      if (r.code === 'invalid') await security.record(uid, 'key_invalid');
      await audit(req, 'resgate_recusado', 'keys', { result: 'negado', reason: r.code });
      fail(400, KEY_ERRORS[r.code] || 'Não foi possível resgatar.');
    }
    const courses = await q(supaAdmin.from('academy_courses').select('id,title').in('id', r.courses));
    for (const x of courses) await q(supaAdmin.from('academy_history').insert({ user_id: uid, course_id: x.id, action: 'ganhou acesso' }));
    await notify(uid, 'course', 'Acesso liberado', courses.map((x) => x.title).join(', '), '#meus-cursos');
    await audit(req, 'key_resgatada', 'keys', { target: r.key_id });
    return { courses };
  }));
  app.get(`${api}/keys/mine`, G, h(async (req) => {
    const rows = await q(supaAdmin.from('academy_key_redemptions').select('*').eq('user_id', req.user.id).is('released_at', null).order('redeemed_at', { ascending: false }));
    if (!rows.length) return { keys: [] };
    const keys = await q(supaAdmin.from('academy_keys').select('id,hint,transferable,status,course_ids').in('id', rows.map((r) => r.key_id)));
    const courses = await q(supaAdmin.from('academy_courses').select('id,title'));
    return {
      keys: rows.map((r) => {
        const k = keys.find((x) => x.id === r.key_id);
        return { id: r.id, hint: k?.hint, at: r.redeemed_at, status: k?.status, transferable: k?.transferable && k?.status === 'active',
          courses: (k?.course_ids || []).map((id) => courses.find((x) => x.id === id)?.title).filter(Boolean) };
      }),
    };
  }));
  app.post(`${api}/keys/:id/release`, G, h(async (req) => {
    const r = await q(supaAdmin.rpc('academy_release_key', { p_redemption: uuid(req.params.id), p_user: req.user.id }));
    if (!r.ok) fail(400, 'Esta Key não pode ser transferida.');
    await audit(req, 'key_liberada', 'keys', { target: req.params.id });
    return {};
  }));

  // ── conquistas, notificações, busca, medidas ──
  app.get(`${api}/achievements`, G, h(async (req) => ({
    achievements: await q(supaAdmin.from('academy_achievements').select('*').eq('user_id', req.user.id).order('issued_at', { ascending: false })),
    validate_base: `${c.baseUrl()}/academy/conquista/`,
  })));

  app.get(`${api}/notifications`, R, h(async (req) => page(
    supaAdmin.from('academy_notifications').select('*', { count: 'exact' }).eq('user_id', req.user.id).order('created_at', { ascending: false }),
    int(req.query.page, 1, 1, 1000), 25)));
  app.post(`${api}/notifications/read`, R, h(async (req) => {
    let query = supaAdmin.from('academy_notifications').update({ read_at: new Date().toISOString() }).eq('user_id', req.user.id).is('read_at', null);
    if (req.body?.id) query = query.eq('id', uuid(req.body.id));
    await q(query);
    return {};
  }));

  app.get(`${api}/search`, G, rateLimit(60, 60 * 1000), h(async (req) => {
    const term = c.safeSearch(req.query.q);
    if (term.length < 2) return { courses: [], lessons: [] };
    const like = `%${term.replace(/[%_\\]/g, '\\$&')}%`;
    const courses = (await q(supaAdmin.from('academy_courses').select('*').ilike('title', like).limit(20))).filter(courseLive);
    const enrolled = (await q(supaAdmin.from('academy_enrollments').select('*').eq('user_id', req.user.id))).filter(activeEnrollment).map((e) => e.course_id);
    let lessons = [];
    if (enrolled.length) {
      lessons = (await q(supaAdmin.from('academy_lessons').select('id,title,course_id,module_id,published,publish_at,deleted_at').in('course_id', enrolled).ilike('title', like).limit(30))).filter(live);
      if (lessons.length) {
        const modules = await q(supaAdmin.from('academy_modules').select('*').in('id', lessons.map((l) => l.module_id)));
        lessons = lessons.filter((l) => live(modules.find((m) => m.id === l.module_id)));
      }
    }
    return { courses: courses.map((x) => ({ id: x.id, title: x.title, category: x.category })), lessons: lessons.map((l) => ({ id: l.id, title: l.title })) };
  }));

  app.get(`${api}/measures`, R, h(async (req) => {
    const actions = (await q(supaAdmin.from('academy_actions').select('id,type,reason,duration_hours,status,created_at,reverse_reason').eq('user_id', req.user.id).order('created_at', { ascending: false }).limit(50)))
      .filter((a) => !['pending_approval', 'rejected', 'unblock'].includes(a.status === 'active' ? a.type : a.status));
    const contests = await q(supaAdmin.from('academy_contests').select('action_id,message,status,response').eq('user_id', req.user.id));
    return { measures: actions.map((a) => ({ ...a, label: security.PUNISHMENTS[a.type] || a.type, contest: contests.find((x) => x.action_id === a.id) || null })) };
  }));
  app.post(`${api}/measures/:id/contest`, R, rateLimit(10, 60 * 60 * 1000), h(async (req) => {
    const a = await q(supaAdmin.from('academy_actions').select('*').eq('id', uuid(req.params.id)).maybeSingle());
    if (!a || a.user_id !== req.user.id || a.status !== 'active') fail(404, 'Medida não encontrada.');
    const existing = await q(supaAdmin.from('academy_contests').select('id').eq('action_id', a.id).maybeSingle());
    if (existing) fail(409, 'Você já contestou esta medida.');
    await q(supaAdmin.from('academy_contests').insert({ action_id: a.id, user_id: req.user.id, message: str(req.body?.message, 2000, true, 'Explicação') }));
    await audit(req, 'contestacao_aberta', 'disciplina', { target: a.id });
    return {};
  }));

  return { card, random };
};
