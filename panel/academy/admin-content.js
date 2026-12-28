// Administração: cursos, módulos, aulas, materiais, avaliações e perguntas.
module.exports = function mountContent(app, c, progress) {
  const {
    supaAdmin, q, all, page, h, fail, str, num, int, bool, date, uuid, oneOf, url, audit, notify, guard,
    publicUrl, signed, random, courseLive, activeEnrollment, BUCKET, PUBLIC_BUCKET,
  } = c;
  const api = '/api/academy/admin';
  const courses = guard({ perm: 'courses' });
  const quizzes = guard({ perm: 'quizzes' });
  const library = guard({ perm: 'library' });
  const now = () => new Date().toISOString();
  const one = async (table, id) => {
    const row = await q(supaAdmin.from(table).select('*').eq('id', uuid(id)).maybeSingle());
    if (!row || row.deleted_at) fail(404, 'Registro não encontrado.');
    return row;
  };
  const enrolled = async (courseId) => (await all(() => supaAdmin.from('academy_enrollments').select('*').eq('course_id', courseId).order('id')))
    .filter(activeEnrollment).map((e) => e.user_id);
  const allStudents = async () => (await all(() => supaAdmin.from('academy_students').select('user_id').eq('status', 'active').order('user_id'))).map((x) => x.user_id);

  // ── uploads diretos para o armazenamento ──
  const KINDS = {
    video: { re: /^video\/(mp4|webm|ogg)$/, max: 2048 },
    material: { re: /^(application\/(pdf|zip|x-zip-compressed|json|msword|vnd\.[\w.+-]+)|text\/(plain|csv|markdown)|image\/(png|jpe?g|webp|gif)|audio\/(mpeg|wav|ogg))$/, max: 200 },
    image: { re: /^image\/(png|jpe?g|webp|gif)$/, max: 10 },
    subtitle: { re: /^text\/vtt$/, max: 2 },
    cover: { re: /^image\/(png|jpe?g|webp)$/, max: 8, pub: true },
  };
  app.post(`${api}/uploads`, guard(), h(async (req) => {
    if (!req.academy.perms.some((p) => p === 'courses' || p === 'library')) fail(403, 'Você não tem permissão para enviar arquivos.');
    const kind = oneOf(req.body?.kind, Object.keys(KINDS), null);
    if (!kind) fail(400, 'Tipo de envio inválido.');
    const rule = KINDS[kind];
    const name = str(req.body.name, 180, true, 'Nome do arquivo').replace(/[^\p{L}\p{N}._ ()-]/gu, '_');
    const mime = kind === 'subtitle' && /\.vtt$/i.test(name) ? 'text/vtt' : String(req.body.mime || '');
    const size = num(req.body.size, 0, 0, Number.MAX_SAFE_INTEGER);
    if (!rule.re.test(mime)) fail(400, 'Formato de arquivo não aceito. Vídeos: MP4 ou WebM.');
    if (!size || size > rule.max * 1024 * 1024) fail(400, `Arquivo grande demais (máximo ${rule.max} MB).`);
    const ext = (name.match(/\.[a-z0-9]{1,8}$/i) || [''])[0].toLowerCase();
    const path = `${kind}/${Date.now()}-${random(12)}${ext}`;
    const { data, error } = await supaAdmin.storage.from(rule.pub ? PUBLIC_BUCKET : BUCKET).createSignedUploadUrl(path);
    if (error) { console.error('[ACADEMY UPLOAD]', error.message); fail(502, 'O armazenamento não está pronto. Confira os buckets do SQL.'); }
    let file = null;
    if (!rule.pub) {
      const lesson = req.body.lesson_id ? await one('academy_lessons', req.body.lesson_id) : null;
      file = await q(supaAdmin.from('academy_files').insert({
        lesson_id: lesson?.id || null, course_id: lesson?.course_id || null, name, path, mime, size, kind, created_by: req.user.id,
      }).select('id').single());
    }
    await audit(req, 'arquivo_enviado', 'materiais', { target: name });
    return { url: data.signedUrl, path, mime, file_id: file?.id || null, preview: rule.pub ? publicUrl(path) : null };
  }));

  app.get(`${api}/library`, library, h(async (req) => {
    let query = supaAdmin.from('academy_files').select('*', { count: 'exact' }).is('deleted_at', null).order('created_at', { ascending: false });
    const term = c.safeSearch(req.query.q);
    if (term) query = query.ilike('name', `%${term}%`);
    return page(query, int(req.query.page, 1, 1, 1000));
  }));
  app.delete(`${api}/files/:id`, guard(), h(async (req) => {
    if (!req.academy.perms.some((p) => p === 'courses' || p === 'library')) fail(403, 'Você não tem permissão.');
    const f = await one('academy_files', req.params.id);
    const used = await q(supaAdmin.from('academy_lessons').select('id,video_path,video_variants,subtitles').is('deleted_at', null));
    if (used.some((l) => JSON.stringify([l.video_path, l.video_variants, l.subtitles]).includes(f.path))) fail(409, 'Este arquivo está em uso em uma aula.');
    await q(supaAdmin.from('academy_files').update({ deleted_at: now() }).eq('id', f.id));
    await supaAdmin.storage.from(BUCKET).remove([f.path]);
    await audit(req, 'arquivo_excluido', 'materiais', { target: f.name });
    return {};
  }));

  // ── cursos ──
  const courseFields = (b) => {
    const out = {};
    if ('title' in b) out.title = str(b.title, 140, true, 'Nome');
    if ('description' in b) out.description = str(b.description, 5000);
    if ('category' in b) out.category = str(b.category, 60);
    if ('instructor' in b) out.instructor = str(b.instructor, 100);
    if ('hours' in b) out.hours = num(b.hours, 0, 0, 10000);
    if ('level' in b) out.level = oneOf(b.level, ['iniciante', 'intermediario', 'avancado'], 'iniciante');
    for (const k of ['cover_path', 'banner_path']) if (k in b) {
      const v = str(b[k], 200);
      if (v && !/^cover\/[\w.-]+$/.test(v)) fail(400, 'Imagem inválida.');
      out[k] = v;
    }
    for (const k of ['featured', 'require_all_lessons', 'require_quizzes']) if (k in b) out[k] = bool(b[k]);
    if ('publish_at' in b) out.publish_at = date(b.publish_at);
    return out;
  };

  app.get(`${api}/courses`, guard(), h(async (req) => {
    if (!req.academy.perms.some((p) => ['courses', 'quizzes', 'keys'].includes(p))) fail(403, 'Você não tem permissão.');
    const rows = await q(supaAdmin.from('academy_courses').select('*').is('deleted_at', null).order('created_at', { ascending: false }).limit(500));
    return { courses: rows.map((x) => ({ ...x, cover: publicUrl(x.cover_path), banner: publicUrl(x.banner_path) })) };
  }));
  app.post(`${api}/courses`, courses, h(async (req) => {
    const fields = courseFields(req.body || {});
    if (!fields.title) fail(400, 'Nome é obrigatório.');
    const row = await q(supaAdmin.from('academy_courses').insert({ ...fields, created_by: req.user.id }).select('id').single());
    await audit(req, 'curso_criado', 'cursos', { target: fields.title });
    return { id: row.id };
  }));
  app.get(`${api}/courses/:id`, courses, h(async (req) => {
    const course = await one('academy_courses', req.params.id);
    const [modules, lessons, qz] = await Promise.all([
      q(supaAdmin.from('academy_modules').select('*').eq('course_id', course.id).is('deleted_at', null).order('position')),
      q(supaAdmin.from('academy_lessons').select('*').eq('course_id', course.id).is('deleted_at', null).order('position')),
      q(supaAdmin.from('academy_quizzes').select('id,title,published').eq('course_id', course.id).is('deleted_at', null)),
    ]);
    return {
      course: { ...course, cover: publicUrl(course.cover_path), banner: publicUrl(course.banner_path) },
      modules: modules.map((m) => ({ ...m, lessons: lessons.filter((l) => l.module_id === m.id) })), quizzes: qz,
    };
  }));
  app.patch(`${api}/courses/:id`, courses, h(async (req) => {
    const course = await one('academy_courses', req.params.id);
    const patch = courseFields(req.body || {});
    const status = oneOf(req.body?.status, ['draft', 'published', 'archived'], null);
    if (status) {
      patch.status = status;
      if (status === 'published' && !course.published_at) patch.published_at = now();
    }
    await q(supaAdmin.from('academy_courses').update({ ...patch, updated_at: now() }).eq('id', course.id));
    const next = { ...course, ...patch };
    if (!courseLive(course) && courseLive(next)) {
      if (!course.published_at) await notify(await allStudents(), 'course', 'Novo curso na Academy', next.title, `#curso/${course.id}`);
      else await notify(await enrolled(course.id), 'course', 'Curso atualizado', next.title, `#curso/${course.id}`);
    }
    await audit(req, status && status !== course.status ? ({ published: 'curso_publicado', draft: 'curso_despublicado', archived: 'curso_arquivado' })[status] : 'curso_editado', 'cursos', { target: next.title });
    return {};
  }));
  app.delete(`${api}/courses/:id`, courses, h(async (req) => {
    const course = await one('academy_courses', req.params.id);
    const has = (await enrolled(course.id)).length;
    if (has && req.academy.role !== 'dev') fail(403, 'Este curso tem alunos. Arquive-o ou peça ao DEV para excluir.');
    await q(supaAdmin.from('academy_courses').update({ deleted_at: now(), status: 'archived' }).eq('id', course.id));
    await audit(req, 'curso_excluido', 'cursos', { target: course.title });
    return {};
  }));

  // ── organização: categorias de módulo e tipos de aula ──
  const CATEGORIES = ['introducao', 'videoaulas', 'aulas', 'textos', 'revisao', 'avaliacao'];
  const TYPES = ['introducao', 'video', 'aula', 'texto'];

  // Monta um esqueleto de curso (tudo em rascunho) a partir das quantidades escolhidas.
  app.post(`${api}/courses/:id/structure`, courses, h(async (req) => {
    const course = await one('academy_courses', req.params.id);
    const b = req.body || {};
    const modules = int(b.modules, 3, 0, 20);
    const videos = int(b.videos, 3, 0, 20);
    const classes = int(b.classes, 1, 0, 20);
    const texts = int(b.texts, 1, 0, 20);
    const withQuiz = bool(b.quiz); const withIntro = bool(b.intro); const withFinal = bool(b.final);
    if (!modules && !withIntro && !withFinal) fail(400, 'Escolha o que criar.');
    if (modules * (videos + classes + texts) > 200) fail(400, 'São muitas aulas de uma vez. Reduza as quantidades.');
    if ((withQuiz || withFinal) && !req.academy.perms.includes('quizzes')) fail(403, 'Você não tem permissão para criar avaliações.');
    let position = await nextPosition('academy_modules', 'course_id', course.id);
    const addModule = async (title, category) => q(supaAdmin.from('academy_modules').insert({ course_id: course.id, title, category, position: position++ }).select('id').single());
    const addLessons = async (moduleId, list) => {
      if (list.length) await q(supaAdmin.from('academy_lessons').insert(list.map((l, i) => ({ ...l, course_id: course.id, module_id: moduleId, position: i }))));
    };
    const addQuiz = (title, kind, moduleId) => q(supaAdmin.from('academy_quizzes').insert({ course_id: course.id, module_id: moduleId, title, kind }));
    if (withIntro) {
      const m = await addModule('Introdução', 'introducao');
      await addLessons(m.id, [{ title: 'Boas-vindas', type: 'introducao' }, { title: 'Como o curso funciona', type: 'introducao' }]);
    }
    const series = (n, type, label) => Array.from({ length: n }, (_, i) => ({ type, title: `${label} ${i + 1}` }));
    for (let n = 1; n <= modules; n++) {
      const m = await addModule(`Módulo ${n}`, 'aulas');
      await addLessons(m.id, [...series(videos, 'video', 'Videoaula'), ...series(classes, 'aula', 'Aula'), ...series(texts, 'texto', 'Leitura')]);
      if (withQuiz) await addQuiz(`Quiz do módulo ${n}`, 'knowledge', m.id);
    }
    if (withFinal) {
      const m = await addModule('Prova final', 'avaliacao');
      await addQuiz('Prova final', 'final', m.id);
    }
    await audit(req, 'estrutura_criada', 'cursos', { target: course.title });
    return {};
  }));

  // Organiza o que já existe: módulos por categoria e, dentro deles, aulas por tipo.
  app.post(`${api}/courses/:id/organize`, courses, h(async (req) => {
    const course = await one('academy_courses', req.params.id);
    const rank = (list, v) => { const i = list.indexOf(v); return i < 0 ? list.length : i; };
    const modules = await q(supaAdmin.from('academy_modules').select('*').eq('course_id', course.id).is('deleted_at', null).order('position'));
    const lessons = await q(supaAdmin.from('academy_lessons').select('id,module_id,type,position').eq('course_id', course.id).is('deleted_at', null).order('position'));
    // introdução primeiro e avaliação por último; o resto mantém a ordem escolhida
    const weight = (m) => (m.category === 'introducao' ? 0 : m.category === 'avaliacao' ? 3 : m.category === 'revisao' ? 2 : 1);
    modules.sort((a, b) => weight(a) - weight(b) || a.position - b.position);
    for (const [i, m] of modules.entries()) {
      await q(supaAdmin.from('academy_modules').update({ position: i }).eq('id', m.id));
      const mine = lessons.filter((l) => l.module_id === m.id).sort((a, b) => rank(TYPES, a.type) - rank(TYPES, b.type) || a.position - b.position);
      for (const [j, l] of mine.entries()) if (l.position !== j) await q(supaAdmin.from('academy_lessons').update({ position: j }).eq('id', l.id));
    }
    await audit(req, 'curso_organizado', 'cursos', { target: course.title });
    return {};
  }));

  // Publica de uma vez todos os módulos e aulas que já têm conteúdo.
  app.post(`${api}/courses/:id/publish-content`, courses, h(async (req) => {
    const course = await one('academy_courses', req.params.id);
    const lessons = await q(supaAdmin.from('academy_lessons').select('*').eq('course_id', course.id).is('deleted_at', null));
    const files = await q(supaAdmin.from('academy_files').select('lesson_id').eq('course_id', course.id).is('deleted_at', null));
    const ready = lessons.filter((l) => !l.published && (l.video_path || l.video_url || l.body || (l.links || []).length || files.some((f) => f.lesson_id === l.id)));
    if (ready.length) await q(supaAdmin.from('academy_lessons').update({ published: true }).in('id', ready.map((l) => l.id)));
    const withContent = new Set([...ready.map((l) => l.module_id), ...lessons.filter((l) => l.published).map((l) => l.module_id)]);
    const finals = await q(supaAdmin.from('academy_quizzes').select('module_id,published,deleted_at').eq('course_id', course.id));
    for (const x of finals) if (x.published && !x.deleted_at && x.module_id) withContent.add(x.module_id);
    if (withContent.size) await q(supaAdmin.from('academy_modules').update({ published: true }).in('id', [...withContent]));
    await audit(req, 'conteudo_publicado', 'cursos', { target: course.title });
    return { published: ready.length, skipped: lessons.filter((l) => !l.published).length - ready.length };
  }));

  // ── módulos ──
  const nextPosition = async (table, col, id) => {
    const rows = await q(supaAdmin.from(table).select('position').eq(col, id).order('position', { ascending: false }).limit(1));
    return (rows[0]?.position ?? -1) + 1;
  };
  app.post(`${api}/courses/:id/modules`, courses, h(async (req) => {
    const course = await one('academy_courses', req.params.id);
    const row = await q(supaAdmin.from('academy_modules').insert({
      course_id: course.id, title: str(req.body?.title, 140, true, 'Nome do módulo'), category: oneOf(req.body?.category, CATEGORIES, 'aulas'), position: await nextPosition('academy_modules', 'course_id', course.id),
    }).select('id').single());
    await audit(req, 'modulo_criado', 'cursos', { target: req.body.title });
    return { id: row.id };
  }));
  app.patch(`${api}/modules/:id`, courses, h(async (req) => {
    const m = await one('academy_modules', req.params.id);
    const b = req.body || {}; const patch = {};
    if ('title' in b) patch.title = str(b.title, 140, true, 'Nome do módulo');
    if ('category' in b) patch.category = oneOf(b.category, CATEGORIES, 'aulas');
    if ('published' in b) patch.published = bool(b.published);
    if ('publish_at' in b) patch.publish_at = date(b.publish_at);
    await q(supaAdmin.from('academy_modules').update(patch).eq('id', m.id));
    await audit(req, 'modulo_editado', 'cursos', { target: patch.title || m.title });
    return {};
  }));
  app.delete(`${api}/modules/:id`, courses, h(async (req) => {
    const m = await one('academy_modules', req.params.id);
    await q(supaAdmin.from('academy_modules').update({ deleted_at: now() }).eq('id', m.id));
    await q(supaAdmin.from('academy_lessons').update({ deleted_at: now() }).eq('module_id', m.id).is('deleted_at', null));
    await audit(req, 'modulo_excluido', 'cursos', { target: m.title });
    return {};
  }));

  // ── aulas ──
  const media = (list, label, extra) => {
    if (!Array.isArray(list)) return [];
    return list.slice(0, 10).map((x) => {
      const path = str(x?.path, 200);
      if (path && !/^(video|subtitle)\/[\w.-]+$/.test(path)) fail(400, 'Arquivo inválido.');
      return { label: str(x?.label, 40, true, label), ...extra(x), path, url: path ? null : url(x?.url) };
    }).filter((x) => x.path || x.url);
  };
  const lessonFields = (b) => {
    const out = {};
    if ('title' in b) out.title = str(b.title, 140, true, 'Título');
    if ('type' in b) out.type = oneOf(b.type, TYPES, 'aula');
    if ('summary' in b) out.summary = str(b.summary, 500);
    if ('body' in b) out.body = str(b.body, 60000, false, 'Texto');
    if ('video_path' in b) {
      out.video_path = str(b.video_path, 200);
      if (out.video_path && !/^video\/[\w.-]+$/.test(out.video_path)) fail(400, 'Vídeo inválido.');
    }
    if ('video_url' in b) out.video_url = url(b.video_url, 'Link do vídeo');
    if ('video_variants' in b) out.video_variants = media(b.video_variants, 'Qualidade', () => ({}));
    if ('subtitles' in b) out.subtitles = media(b.subtitles, 'Legenda', (x) => ({ lang: str(x?.lang, 10) || 'pt-BR' }));
    if ('links' in b) out.links = (Array.isArray(b.links) ? b.links : []).slice(0, 30).map((x) => ({ label: str(x?.label, 100) || 'Link', url: url(x?.url) })).filter((x) => x.url);
    if ('duration_seconds' in b) out.duration_seconds = int(b.duration_seconds, 0, 0, 12 * 3600);
    if ('published' in b) out.published = bool(b.published);
    if ('publish_at' in b) out.publish_at = date(b.publish_at);
    return out;
  };
  app.post(`${api}/modules/:id/lessons`, courses, h(async (req) => {
    const m = await one('academy_modules', req.params.id);
    const row = await q(supaAdmin.from('academy_lessons').insert({
      course_id: m.course_id, module_id: m.id, title: str(req.body?.title, 140, true, 'Título'),
      type: oneOf(req.body?.type, TYPES, 'aula'), position: await nextPosition('academy_lessons', 'module_id', m.id),
    }).select('id').single());
    await audit(req, 'aula_criada', 'cursos', { target: req.body.title });
    return { id: row.id };
  }));
  app.get(`${api}/lessons/:id`, courses, h(async (req) => {
    const lesson = await one('academy_lessons', req.params.id);
    const files = await q(supaAdmin.from('academy_files').select('id,name,kind,size').eq('lesson_id', lesson.id).is('deleted_at', null).order('created_at'));
    return { lesson, files };
  }));
  app.patch(`${api}/lessons/:id`, courses, h(async (req) => {
    const lesson = await one('academy_lessons', req.params.id);
    const patch = lessonFields(req.body || {});
    await q(supaAdmin.from('academy_lessons').update({ ...patch, updated_at: now() }).eq('id', lesson.id));
    const next = { ...lesson, ...patch };
    if (!c.live(lesson) && c.live(next)) await notify(await enrolled(lesson.course_id), 'lesson', 'Nova aula', next.title, `#aula/${lesson.id}`);
    await audit(req, 'aula_editada', 'cursos', { target: next.title });
    return {};
  }));
  app.delete(`${api}/lessons/:id`, courses, h(async (req) => {
    const lesson = await one('academy_lessons', req.params.id);
    await q(supaAdmin.from('academy_lessons').update({ deleted_at: now() }).eq('id', lesson.id));
    await audit(req, 'aula_excluida', 'cursos', { target: lesson.title });
    return {};
  }));

  // Reordenar módulos ou aulas: recebe a lista na nova ordem.
  app.post(`${api}/reorder`, courses, h(async (req) => {
    const table = req.body?.type === 'modules' ? 'academy_modules' : 'academy_lessons';
    const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).slice(0, 300).map((id) => uuid(id));
    for (let i = 0; i < ids.length; i++) await q(supaAdmin.from(table).update({ position: i }).eq('id', ids[i]));
    await audit(req, 'ordem_alterada', 'cursos');
    return {};
  }));

  // ── avaliações ──
  const quizFields = (b) => {
    const out = {};
    if ('title' in b) out.title = str(b.title, 140, true, 'Nome');
    if ('description' in b) out.description = str(b.description, 2000);
    if ('kind' in b) out.kind = oneOf(b.kind, ['module', 'final', 'knowledge'], 'module');
    if ('min_grade' in b) out.min_grade = num(b.min_grade, 70, 0, 100);
    if ('attempts_limit' in b) out.attempts_limit = int(b.attempts_limit, 3, 0, 100);
    if ('time_limit_min' in b) out.time_limit_min = int(b.time_limit_min, 0, 0, 600);
    if ('question_count' in b) out.question_count = int(b.question_count, 0, 0, 500);
    for (const k of ['shuffle_questions', 'shuffle_options', 'feedback', 'required', 'published']) if (k in b) out[k] = bool(b[k]);
    if ('available_from' in b) out.available_from = date(b.available_from);
    if ('available_until' in b) out.available_until = date(b.available_until);
    return out;
  };
  const moduleOf = async (moduleId, courseId) => {
    if (!moduleId) return null;
    const m = await one('academy_modules', moduleId);
    if (m.course_id !== courseId) fail(400, 'O módulo é de outro curso.');
    return m.id;
  };
  app.get(`${api}/quizzes`, quizzes, h(async () => {
    const [rows, cs, ms] = await Promise.all([
      q(supaAdmin.from('academy_quizzes').select('*').is('deleted_at', null).order('created_at', { ascending: false }).limit(500)),
      q(supaAdmin.from('academy_courses').select('id,title').is('deleted_at', null)),
      q(supaAdmin.from('academy_modules').select('id,title,course_id').is('deleted_at', null).order('position')),
    ]);
    const pending = await q(supaAdmin.from('academy_attempts').select('quiz_id,status,flagged').in('status', ['pending_review']));
    return {
      quizzes: rows.filter((r) => cs.find((x) => x.id === r.course_id)).map((r) => ({ ...r, course: cs.find((x) => x.id === r.course_id).title, pending: pending.filter((p) => p.quiz_id === r.id).length })),
      courses: cs, modules: ms,
    };
  }));
  app.post(`${api}/quizzes`, quizzes, h(async (req) => {
    const course = await one('academy_courses', req.body?.course_id);
    const fields = quizFields(req.body || {});
    if (!fields.title) fail(400, 'Nome é obrigatório.');
    delete fields.published;
    const row = await q(supaAdmin.from('academy_quizzes').insert({ ...fields, course_id: course.id, module_id: await moduleOf(req.body.module_id, course.id) }).select('id').single());
    await audit(req, 'avaliacao_criada', 'avaliacoes', { target: fields.title });
    return { id: row.id };
  }));
  app.get(`${api}/quizzes/:id`, quizzes, h(async (req) => {
    const quiz = await one('academy_quizzes', req.params.id);
    const questions = await q(supaAdmin.from('academy_questions').select('*').eq('quiz_id', quiz.id).is('deleted_at', null).order('position'));
    const attempts = await q(supaAdmin.from('academy_attempts').select('*').eq('quiz_id', quiz.id).order('started_at', { ascending: false }).limit(200));
    const ids = [...new Set(attempts.map((a) => a.user_id))];
    const people = ids.length ? await q(supaAdmin.from('academy_students').select('user_id,full_name').in('user_id', ids)) : [];
    return { quiz, questions, attempts: attempts.map((a) => ({ ...a, name: people.find((p) => p.user_id === a.user_id)?.full_name || 'Aluno' })) };
  }));
  app.patch(`${api}/quizzes/:id`, quizzes, h(async (req) => {
    const quiz = await one('academy_quizzes', req.params.id);
    const patch = quizFields(req.body || {});
    if ('module_id' in (req.body || {})) patch.module_id = await moduleOf(req.body.module_id, quiz.course_id);
    if (patch.published) {
      const n = await q(supaAdmin.from('academy_questions').select('id', { count: 'exact', head: true }).eq('quiz_id', quiz.id).is('deleted_at', null));
      if (!n) fail(409, 'Adicione ao menos uma pergunta antes de publicar.');
    }
    await q(supaAdmin.from('academy_quizzes').update(patch).eq('id', quiz.id));
    if (patch.published && !quiz.published) await notify(await enrolled(quiz.course_id), 'quiz', 'Nova avaliação', patch.title || quiz.title, `#avaliacao/${quiz.id}`);
    await audit(req, 'avaliacao_editada', 'avaliacoes', { target: patch.title || quiz.title });
    return {};
  }));
  app.delete(`${api}/quizzes/:id`, quizzes, h(async (req) => {
    const quiz = await one('academy_quizzes', req.params.id);
    await q(supaAdmin.from('academy_quizzes').update({ deleted_at: now(), published: false }).eq('id', quiz.id));
    await audit(req, 'avaliacao_excluida', 'avaliacoes', { target: quiz.title });
    return {};
  }));

  const questionFields = (b) => {
    const type = oneOf(b.type, ['choice', 'truefalse', 'essay'], null);
    if (!type) fail(400, 'Tipo de pergunta inválido.');
    const out = { type, prompt: str(b.prompt, 3000, true, 'Pergunta'), points: num(b.points, 1, 0.1, 1000), explanation: str(b.explanation, 2000), options: [], correct: null };
    if (type === 'truefalse') {
      out.options = [{ id: 'v', text: 'Verdadeiro' }, { id: 'f', text: 'Falso' }];
      out.correct = oneOf(b.correct, ['v', 'f'], null);
    }
    if (type === 'choice') {
      const texts = (Array.isArray(b.options) ? b.options : []).map((t) => str(t, 500)).filter(Boolean).slice(0, 8);
      if (texts.length < 2) fail(400, 'Escreva ao menos duas alternativas.');
      out.options = texts.map((text) => ({ id: random(6), text }));
      out.correct = out.options[int(b.correct, -1, -1, 7)]?.id || null;
    }
    if (type !== 'essay' && !out.correct) fail(400, 'Marque a resposta certa.');
    return out;
  };
  app.post(`${api}/quizzes/:id/questions`, quizzes, h(async (req) => {
    const quiz = await one('academy_quizzes', req.params.id);
    await q(supaAdmin.from('academy_questions').insert({ ...questionFields(req.body || {}), quiz_id: quiz.id, position: await nextPosition('academy_questions', 'quiz_id', quiz.id) }));
    await audit(req, 'pergunta_criada', 'avaliacoes', { target: quiz.title });
    return {};
  }));
  app.put(`${api}/questions/:id`, quizzes, h(async (req) => {
    const x = await one('academy_questions', req.params.id);
    await q(supaAdmin.from('academy_questions').update(questionFields(req.body || {})).eq('id', x.id));
    await audit(req, 'pergunta_editada', 'avaliacoes', { target: x.id });
    return {};
  }));
  app.delete(`${api}/questions/:id`, quizzes, h(async (req) => {
    const x = await one('academy_questions', req.params.id);
    await q(supaAdmin.from('academy_questions').update({ deleted_at: now() }).eq('id', x.id));
    await audit(req, 'pergunta_excluida', 'avaliacoes', { target: x.id });
    return {};
  }));

  // Correção das discursivas, anulação e liberação de sinalização.
  app.post(`${api}/attempts/:id/grade`, quizzes, h(async (req) => {
    const at = await one('academy_attempts', req.params.id);
    if (at.status !== 'pending_review') fail(409, 'Esta tentativa não está aguardando correção.');
    if (at.user_id === req.user.id) fail(403, 'Você não pode corrigir a própria avaliação.');
    const quiz = await q(supaAdmin.from('academy_quizzes').select('*').eq('id', at.quiz_id).single());
    const review = { ...at.review };
    for (const x of at.questions.filter((y) => y.type === 'essay')) {
      const g = req.body?.grades?.[x.id];
      if (!g || g.points === '' || g.points === undefined) fail(400, 'Dê nota a todas as discursivas.');
      const points = num(g.points, 0, 0, x.points);
      review[x.id] = { points, ok: points >= x.points / 2, comment: str(g.comment, 1000) };
    }
    const score = at.questions.reduce((s, x) => s + Number(review[x.id]?.points || 0), 0);
    const grade = Math.round((score / Number(at.max_score)) * 1000) / 10;
    const status = grade >= Number(quiz.min_grade) ? 'approved' : 'failed';
    await q(supaAdmin.from('academy_attempts').update({ review, score, grade, status, reviewed_by: req.user.id, reviewed_at: now() }).eq('id', at.id));
    await notify(at.user_id, 'quiz', 'Avaliação corrigida', `${quiz.title}: nota ${grade}%.`, `#avaliacao/${quiz.id}`);
    if (status === 'approved') await progress.checkCompletion(at.user_id, at.course_id);
    await audit(req, 'avaliacao_corrigida', 'avaliacoes', { target: at.id, context: { grade } });
    return { grade };
  }));
  app.post(`${api}/attempts/:id/:op`, quizzes, h(async (req) => {
    const at = await one('academy_attempts', req.params.id);
    const reason = str(req.body?.reason, 500, true, 'Motivo');
    if (at.user_id === req.user.id) fail(403, 'Você não pode alterar a própria tentativa.');
    if (req.params.op === 'void') await q(supaAdmin.from('academy_attempts').update({ status: 'voided', reviewed_by: req.user.id, reviewed_at: now() }).eq('id', at.id));
    else if (req.params.op === 'clear') await q(supaAdmin.from('academy_attempts').update({ flagged: false, reviewed_by: req.user.id, reviewed_at: now() }).eq('id', at.id));
    else fail(404, 'Ação desconhecida.');
    await audit(req, req.params.op === 'void' ? 'tentativa_anulada' : 'sinalizacao_liberada', 'avaliacoes', { target: at.id, reason });
    return {};
  }));
};
