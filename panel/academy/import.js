// Cursos por JSON: validação completa antes de gravar, importação (sempre como rascunho) e exportação.
// Videoaulas ficam de fora: vídeo só pelo editor normal.
const LIMIT = { modules: 30, lessons: 200, quizzes: 40, questions: 500, perQuiz: 100 };
const LEVELS = ['iniciante', 'intermediario', 'avancado'];
const CATEGORIES = ['introducao', 'aulas', 'textos', 'revisao', 'avaliacao'];
const TYPES = ['introducao', 'aula', 'texto'];
const KINDS = { quiz: 'knowledge', modulo: 'module', final: 'final' };
const QTYPES = { multipla: 'choice', vf: 'truefalse', dissertativa: 'essay' };
const KEYS = {
  root: ['versao', 'curso', 'modulos', 'provas'],
  curso: ['titulo', 'descricao', 'categoria', 'instrutor', 'horas', 'nivel', 'exige_todas_aulas', 'exige_provas'],
  modulo: ['titulo', 'categoria', 'aulas', 'provas'],
  aula: ['titulo', 'tipo', 'resumo', 'texto', 'links'],
  link: ['nome', 'url'],
  prova: ['titulo', 'tipo', 'descricao', 'nota_minima', 'tentativas', 'tempo_minutos', 'perguntas_por_tentativa', 'embaralhar_perguntas', 'embaralhar_alternativas', 'mostrar_correcao', 'obrigatoria', 'perguntas'],
  pergunta: ['tipo', 'enunciado', 'alternativas', 'correta', 'pontos', 'explicacao'],
};

/* Confere o JSON inteiro e devolve { errors, plan, counts }. onlyModules: acrescentar a um curso existente. */
function parse(data, onlyModules = false) {
  const errors = [];
  const bad = (where, msg) => { if (errors.length < 30) errors.push(`${where}: ${msg}`); };
  const obj = (v, keys, where) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) { bad(where, 'precisa ser um objeto { }'); return {}; }
    for (const k of Object.keys(v)) if (!keys.includes(k)) bad(where, `campo desconhecido “${k}”`);
    return v;
  };
  const list = (v, where, max) => {
    if (v === undefined) return [];
    if (!Array.isArray(v)) { bad(where, 'precisa ser uma lista [ ]'); return []; }
    if (v.length > max) bad(where, `máximo de ${max} itens`);
    return v.slice(0, max);
  };
  const text = (v, where, max, required) => {
    if (v === undefined || v === null || v === '') { if (required) bad(where, 'é obrigatório'); return null; }
    if (typeof v !== 'string') { bad(where, 'precisa ser um texto entre aspas'); return null; }
    const s = v.trim();
    if (required && !s) bad(where, 'é obrigatório');
    if (s.length > max) bad(where, `máximo de ${max} caracteres`);
    return s || null;
  };
  const number = (v, where, def, min, max) => {
    if (v === undefined) return def;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) { bad(where, `precisa ser um número de ${min} a ${max}`); return def; }
    return v;
  };
  const flag = (v, where, def) => {
    if (v === undefined) return def;
    if (typeof v !== 'boolean') { bad(where, 'precisa ser true ou false'); return def; }
    return v;
  };
  const choose = (v, where, options, def) => {
    if (v === undefined) return def;
    if (!options.includes(v)) { bad(where, `use um destes: ${options.join(', ')}`); return def; }
    return v;
  };
  const counts = { modules: 0, lessons: 0, quizzes: 0, questions: 0 };

  const question = (raw, where) => {
    const p = obj(raw, KEYS.pergunta, where);
    const tipo = choose(p.tipo, `${where}.tipo`, Object.keys(QTYPES), 'multipla');
    const out = {
      type: QTYPES[tipo], prompt: text(p.enunciado, `${where}.enunciado`, 3000, true), points: number(p.pontos, `${where}.pontos`, 1, 0.1, 1000),
      explanation: text(p.explicacao, `${where}.explicacao`, 2000), options: [], correct: null,
    };
    if (tipo === 'vf') {
      if (typeof p.correta !== 'boolean') bad(`${where}.correta`, 'use true ou false');
      out.options = ['Verdadeiro', 'Falso'];
      out.correct = p.correta === false ? 1 : 0;
    } else if (tipo === 'multipla') {
      out.options = list(p.alternativas, `${where}.alternativas`, 8).map((t, i) => text(t, `${where}.alternativas[${i + 1}]`, 500, true)).filter(Boolean);
      if (out.options.length < 2) bad(`${where}.alternativas`, 'escreva ao menos duas');
      if (!Number.isInteger(p.correta) || p.correta < 1 || p.correta > out.options.length) bad(`${where}.correta`, 'use o número da alternativa certa (a primeira é 1)');
      else out.correct = p.correta - 1;
    }
    return out;
  };
  const quiz = (raw, where, inModule) => {
    const p = obj(raw, KEYS.prova, where);
    const questions = list(p.perguntas, `${where}.perguntas`, LIMIT.perQuiz).map((x, i) => question(x, `${where}.perguntas[${i + 1}]`));
    counts.quizzes += 1; counts.questions += questions.length;
    return {
      fields: {
        title: text(p.titulo, `${where}.titulo`, 140, true), kind: KINDS[choose(p.tipo, `${where}.tipo`, Object.keys(KINDS), inModule ? 'modulo' : 'final')],
        description: text(p.descricao, `${where}.descricao`, 2000), min_grade: number(p.nota_minima, `${where}.nota_minima`, 70, 0, 100),
        attempts_limit: Math.round(number(p.tentativas, `${where}.tentativas`, 3, 0, 100)), time_limit_min: Math.round(number(p.tempo_minutos, `${where}.tempo_minutos`, 0, 0, 600)),
        question_count: Math.round(number(p.perguntas_por_tentativa, `${where}.perguntas_por_tentativa`, 0, 0, 500)),
        shuffle_questions: flag(p.embaralhar_perguntas, `${where}.embaralhar_perguntas`, true), shuffle_options: flag(p.embaralhar_alternativas, `${where}.embaralhar_alternativas`, true),
        feedback: flag(p.mostrar_correcao, `${where}.mostrar_correcao`, true), required: flag(p.obrigatoria, `${where}.obrigatoria`, true),
      },
      questions,
    };
  };

  const root = obj(data, KEYS.root, 'JSON');
  if (root.versao !== undefined && root.versao !== 1) bad('versao', 'use 1');
  let course = null;
  if (!onlyModules) {
    const c = obj(root.curso, KEYS.curso, 'curso');
    course = {
      title: text(c.titulo, 'curso.titulo', 140, true), description: text(c.descricao, 'curso.descricao', 5000), category: text(c.categoria, 'curso.categoria', 60),
      instructor: text(c.instrutor, 'curso.instrutor', 100), hours: number(c.horas, 'curso.horas', 0, 0, 10000), level: choose(c.nivel, 'curso.nivel', LEVELS, 'iniciante'),
      require_all_lessons: flag(c.exige_todas_aulas, 'curso.exige_todas_aulas', true), require_quizzes: flag(c.exige_provas, 'curso.exige_provas', true),
    };
  }
  const modules = list(root.modulos, 'modulos', LIMIT.modules).map((raw, i) => {
    const where = `modulos[${i + 1}]`;
    const m = obj(raw, KEYS.modulo, where);
    if (m.categoria === 'videoaulas') bad(`${where}.categoria`, 'videoaulas não são criadas por JSON');
    const lessons = list(m.aulas, `${where}.aulas`, LIMIT.lessons).map((x, j) => {
      const at = `${where}.aulas[${j + 1}]`;
      const a = obj(x, KEYS.aula, at);
      if (a.tipo === 'video') bad(`${at}.tipo`, 'videoaula não é criada por JSON; use o editor normal');
      const links = list(a.links, `${at}.links`, 30).map((l, k) => {
        const o = obj(l, KEYS.link, `${at}.links[${k + 1}]`);
        const href = text(o.url, `${at}.links[${k + 1}].url`, 600, true);
        if (href && !/^https:\/\/[^\s"'<>]+$/i.test(href)) bad(`${at}.links[${k + 1}].url`, 'precisa começar com https://');
        return { label: text(o.nome, `${at}.links[${k + 1}].nome`, 100) || 'Link', url: href };
      });
      return {
        title: text(a.titulo, `${at}.titulo`, 140, true), type: a.tipo === 'video' ? 'aula' : choose(a.tipo, `${at}.tipo`, TYPES, 'aula'),
        summary: text(a.resumo, `${at}.resumo`, 500), body: text(a.texto, `${at}.texto`, 60000), links,
      };
    });
    counts.modules += 1; counts.lessons += lessons.length;
    return {
      title: text(m.titulo, `${where}.titulo`, 140, true), category: m.categoria === 'videoaulas' ? 'aulas' : choose(m.categoria, `${where}.categoria`, CATEGORIES, 'aulas'),
      lessons, quizzes: list(m.provas, `${where}.provas`, LIMIT.quizzes).map((x, j) => quiz(x, `${where}.provas[${j + 1}]`, true)),
    };
  });
  const quizzes = list(root.provas, 'provas', LIMIT.quizzes).map((x, j) => quiz(x, `provas[${j + 1}]`, false));
  if (!modules.length && !quizzes.length) bad('modulos', 'escreva ao menos um módulo');
  for (const [key, label] of [['lessons', 'aulas'], ['quizzes', 'provas'], ['questions', 'perguntas']]) if (counts[key] > LIMIT[key]) bad(label, `máximo de ${LIMIT[key]} por importação`);
  return { errors, counts, plan: { course, modules, quizzes } };
}

module.exports = function mountImport(app, c) {
  const { supaAdmin, q, h, fail, uuid, audit, guard, random } = c;
  const api = '/api/academy/admin';
  const now = () => new Date().toISOString();
  const courseRow = async (id) => {
    const row = await q(supaAdmin.from('academy_courses').select('*').eq('id', uuid(id)).maybeSingle());
    if (!row || row.deleted_at) fail(404, 'Curso não encontrado.');
    return row;
  };
  const alive = (table, col, id) => q(supaAdmin.from(table).select('*').eq(col, id).is('deleted_at', null).order('position'));
  const next = async (table, id) => {
    const rows = await q(supaAdmin.from(table).select('position').eq('course_id', id).order('position', { ascending: false }).limit(1));
    return (rows[0]?.position ?? -1) + 1;
  };

  app.post(`${api}/import`, guard({ perm: 'courses' }), h(async (req) => {
    const target = req.body?.course_id ? await courseRow(req.body.course_id) : null;
    const { errors, counts, plan } = parse(req.body?.data, Boolean(target));
    if (counts.quizzes && !req.academy.perms.includes('quizzes')) errors.push('provas: você não tem permissão para criar avaliações');
    if (errors.length || req.body?.dryRun) {
      return { valid: !errors.length, errors, counts, title: target?.title || plan.course?.title, modules: plan.modules.map((m) => ({ title: m.title, lessons: m.lessons.length, quizzes: m.quizzes.length })) };
    }
    const made = { modules: [], quizzes: [] };
    let courseId = target?.id;
    try {
      if (!target) courseId = (await q(supaAdmin.from('academy_courses').insert({ ...plan.course, created_by: req.user.id }).select('id').single())).id;
      const addQuiz = async (item, moduleId) => {
        const quiz = await q(supaAdmin.from('academy_quizzes').insert({ ...item.fields, course_id: courseId, module_id: moduleId }).select('id').single());
        made.quizzes.push(quiz.id);
        const rows = item.questions.map((x, i) => {
          const options = x.options.map((t, k) => ({ id: x.type === 'truefalse' ? ['v', 'f'][k] : random(6), text: t }));
          return { quiz_id: quiz.id, type: x.type, prompt: x.prompt, points: x.points, explanation: x.explanation, options, correct: x.correct === null ? null : options[x.correct].id, position: i };
        });
        if (rows.length) await q(supaAdmin.from('academy_questions').insert(rows));
      };
      let position = await next('academy_modules', courseId);
      for (const m of plan.modules) {
        const row = await q(supaAdmin.from('academy_modules').insert({ course_id: courseId, title: m.title, category: m.category, position: position++ }).select('id').single());
        made.modules.push(row.id);
        if (m.lessons.length) await q(supaAdmin.from('academy_lessons').insert(m.lessons.map((l, i) => ({ ...l, course_id: courseId, module_id: row.id, position: i }))));
        for (const item of m.quizzes) await addQuiz(item, row.id);
      }
      for (const item of plan.quizzes) await addQuiz(item, null);
    } catch (e) {
      // sem transação: desfaz o que chegou a ser criado
      console.error('[ACADEMY IMPORT]', e.message);
      const off = { deleted_at: now() };
      for (const id of made.quizzes) await q(supaAdmin.from('academy_quizzes').update(off).eq('id', id)).catch(() => {});
      for (const id of made.modules) {
        await q(supaAdmin.from('academy_lessons').update(off).eq('module_id', id)).catch(() => {});
        await q(supaAdmin.from('academy_modules').update(off).eq('id', id)).catch(() => {});
      }
      if (!target && courseId) await q(supaAdmin.from('academy_courses').update({ ...off, status: 'archived' }).eq('id', courseId)).catch(() => {});
      fail(500, 'Não foi possível criar o curso. Nada foi mantido; tente de novo.');
    }
    await audit(req, 'curso_importado_json', 'cursos', { target: target?.title || plan.course.title, context: counts });
    return { valid: true, errors: [], counts, id: courseId };
  }));

  app.get(`${api}/courses/:id/export`, guard({ perm: 'courses' }), h(async (req) => {
    const course = await courseRow(req.params.id);
    const [modules, lessons] = await Promise.all([alive('academy_modules', 'course_id', course.id), alive('academy_lessons', 'course_id', course.id)]);
    // o gabarito só sai para quem pode administrar avaliações
    const withQuizzes = req.academy.perms.includes('quizzes');
    const quizzes = withQuizzes ? await q(supaAdmin.from('academy_quizzes').select('*').eq('course_id', course.id).is('deleted_at', null).order('created_at')) : [];
    const skip = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)));
    const exportQuiz = async (x) => {
      const questions = await alive('academy_questions', 'quiz_id', x.id);
      return skip({
        titulo: x.title, tipo: Object.keys(KINDS).find((k) => KINDS[k] === x.kind), descricao: x.description, nota_minima: Number(x.min_grade), tentativas: x.attempts_limit,
        tempo_minutos: x.time_limit_min, perguntas_por_tentativa: x.question_count, embaralhar_perguntas: x.shuffle_questions, embaralhar_alternativas: x.shuffle_options,
        mostrar_correcao: x.feedback, obrigatoria: x.required,
        perguntas: questions.map((p) => skip({
          tipo: Object.keys(QTYPES).find((k) => QTYPES[k] === p.type), enunciado: p.prompt, pontos: Number(p.points), explicacao: p.explanation,
          alternativas: p.type === 'choice' ? p.options.map((o) => o.text) : null,
          correta: p.type === 'choice' ? p.options.findIndex((o) => o.id === p.correct) + 1 : p.type === 'truefalse' ? p.correct === 'v' : null,
        })),
      });
    };
    const out = [];
    let videos = 0;
    for (const m of modules) {
      const mine = lessons.filter((l) => l.module_id === m.id);
      videos += mine.filter((l) => l.type === 'video').length;
      const provas = [];
      for (const x of quizzes.filter((z) => z.module_id === m.id)) provas.push(await exportQuiz(x));
      out.push(skip({
        titulo: m.title, categoria: m.category === 'videoaulas' ? 'aulas' : m.category,
        aulas: mine.filter((l) => l.type !== 'video').map((l) => skip({ titulo: l.title, tipo: l.type, resumo: l.summary, texto: l.body, links: (l.links || []).map((x) => ({ nome: x.label, url: x.url })) })),
        provas,
      }));
    }
    const loose = [];
    for (const x of quizzes.filter((z) => !modules.some((m) => m.id === z.module_id))) loose.push(await exportQuiz(x));
    const data = skip({
      versao: 1,
      curso: skip({ titulo: course.title, descricao: course.description, categoria: course.category, instrutor: course.instructor, horas: Number(course.hours), nivel: course.level, exige_todas_aulas: course.require_all_lessons, exige_provas: course.require_quizzes }),
      modulos: out, provas: loose,
    });
    await audit(req, 'curso_exportado_json', 'cursos', { target: course.title });
    return { data, videos, quizzes: withQuizzes };
  }));
};
module.exports.parse = parse;
