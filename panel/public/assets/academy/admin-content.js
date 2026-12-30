/* Administração de conteúdo: cursos, módulos e aulas, avaliações e biblioteca. */
'use strict';
const STATUS = { draft: ['Rascunho', 'warn'], published: ['Publicado', 'ok'], archived: ['Arquivado', ''] };
const opts = (o) => Object.entries(o).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]);
const adm = (path, method = 'GET', body) => api('/admin' + path, { method, body });
const done = async (msg) => { toast(msg || 'Salvo.'); await render(); };
const confirmDel = (title, text, path, after) => modal({ title, text, submit: 'Excluir', danger: true, onSubmit: async () => { await adm(path, 'DELETE'); toast('Excluído.'); if (after) location.hash = after; else render(); } });

/* Envia um arquivo direto para o armazenamento, mostrando o andamento. */
async function upload(file, kind, lessonId, onProgress) {
  const mime = file.type || (/\.vtt$/i.test(file.name) ? 'text/vtt' : /\.md$/i.test(file.name) ? 'text/markdown' : '');
  const r = await adm('/uploads', 'POST', { kind, name: file.name, mime, size: file.size, lesson_id: lessonId || undefined });
  try {
    await new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open('PUT', r.url);
      x.setRequestHeader('content-type', r.mime);
      x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100)); };
      x.onload = () => (x.status < 300 ? resolve() : reject(new Error(x.status === 413 ? 'Arquivo maior que o limite do seu plano no Supabase.' : 'O armazenamento recusou o arquivo.')));
      x.onerror = () => reject(new Error('Falha no envio do arquivo.'));
      x.send(file);
    });
  } catch (e) {
    if (r.file_id) await adm('/files/' + r.file_id, 'DELETE').catch(() => {});
    throw e;
  }
  return r;
}
const videoDuration = (file) => new Promise((resolve) => {
  const v = document.createElement('video'); const url = URL.createObjectURL(file);
  const end = (n) => { URL.revokeObjectURL(url); resolve(n); };
  v.preload = 'metadata'; v.onloadedmetadata = () => end(Math.round(v.duration) || 0); v.onerror = () => end(0); v.src = url;
});
/* Abre o seletor de arquivos. */
const pick = (accept, multiple) => new Promise((resolve) => {
  const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = !!multiple;
  i.onchange = () => resolve([...i.files]); i.oncancel = () => resolve([]); i.click();
});
function progressBox(title) {
  const m = modal({ title, html: '<p class="soft small" id="ptext">Preparando…</p><div class="progress"><i id="pbar" style="width:0"></i></div>' });
  return { set: (text, p) => { $('#ptext', m.box).textContent = text; $('#pbar', m.box).style.width = p + '%'; }, close: m.close };
}

const courseFieldList = (c = {}) => [
  { name: 'title', label: 'Nome', value: c.title, required: true, max: 140, full: true },
  { name: 'description', label: 'Descrição', type: 'textarea', value: c.description, max: 5000 },
  { name: 'category', label: 'Categoria', value: c.category, max: 60 },
  { name: 'instructor', label: 'Instrutor', value: c.instructor, max: 100 },
  { name: 'hours', label: 'Carga horária (horas)', type: 'number', value: c.hours || 0, min: 0, step: '0.5' },
  { name: 'level', label: 'Nível', type: 'select', value: c.level, options: [['iniciante', 'Iniciante'], ['intermediario', 'Intermediário'], ['avancado', 'Avançado']] },
  { name: 'publish_at', label: 'Programar publicação', type: 'datetime', value: c.publish_at, hint: 'Opcional. Vale quando o curso está publicado.' },
  { name: 'featured', label: 'Destacar na página inicial', type: 'checkbox', value: c.featured },
  { name: 'require_all_lessons', label: 'Concluir exige todas as aulas', type: 'checkbox', value: c.require_all_lessons ?? true },
  { name: 'require_quizzes', label: 'Concluir exige aprovação nas avaliações obrigatórias', type: 'checkbox', value: c.require_quizzes ?? true },
];
const newCourse = () => modal({ title: 'Novo curso', submit: 'Criar', fields: courseFieldList(), onSubmit: async (v) => { const r = await adm('/courses', 'POST', v); location.hash = 'admin/curso/' + r.id; } });

ROUTES['admin/cursos'] = async (view) => {
  const { courses } = await adm('/courses');
  paint(view, head('Cursos', 'Crie, publique e arquive.', `<button class="btn primary" data-act="new">${icon('plus')}Novo curso</button>`) + (courses.length ? `<div class="cards">${courses.map((c) => `<a class="card course" href="#admin/curso/${c.id}"><div class="cover">${c.cover ? `<img src="${esc(c.cover)}" alt="">` : icon('book-open')}</div><div class="body">${badge(...STATUS[c.status])}<h3>${esc(c.title)}</h3><p class="small muted">${esc(c.category || 'Sem categoria')} · criado em ${fmtDate(c.created_at)}</p></div></a>`).join('')}</div>` : empty('book-open', 'Nenhum curso ainda', 'Crie o primeiro e monte os módulos.')));
  bind(view, { new: newCourse });
};
ROUTES['admin/conteudo'] = async (view) => {
  const { courses } = await adm('/courses');
  paint(view, head('Módulos e aulas', 'Escolha o curso que deseja montar.') + (courses.length ? `<div class="card list">${courses.map((c) => `<a class="item" href="#admin/curso/${c.id}">${icon('layers')}<div class="grow">${esc(c.title)}</div>${badge(...STATUS[c.status])}</a>`).join('')}</div>` : empty('layers', 'Crie um curso primeiro', '', '<a class="btn" href="#admin/cursos">Ir para Cursos</a>')));
};

ROUTES['admin/curso'] = async (view, id) => {
  const d = await adm('/courses/' + id);
  const c = d.course;
  const lessonRow = (l, i, n) => { const t = LTYPE[l.type] || LTYPE.aula; return `<div class="item">${icon(t[1])}<a class="grow" href="#admin/aula/${l.id}">${esc(l.title)}<div class="small muted">${t[0]}${l.video_path || l.video_url ? ' · com vídeo' : ''}${l.publish_at && new Date(l.publish_at) > new Date() ? ' · programada para ' + fmtDate(l.publish_at, true) : ''}</div></a>${badge(l.published ? 'Publicada' : 'Rascunho', l.published ? 'ok' : 'warn')}
    <button class="btn sm ghost" data-act="up" data-type="lessons" data-id="${l.id}" aria-label="Subir" ${i ? '' : 'disabled'}>${icon('chevron-up')}</button><button class="btn sm ghost" data-act="down" data-type="lessons" data-id="${l.id}" aria-label="Descer" ${i < n - 1 ? '' : 'disabled'}>${icon('chevron-down')}</button></div>`; };
  paint(view, `${head(c.title, 'Módulos e aulas', `<a class="btn" href="#curso/${c.id}">${icon('eye')}Ver como aluno</a><button class="btn" data-act="edit">${icon('pencil')}Dados do curso</button>`)}
  <div class="card row">${badge(...STATUS[c.status])}<span class="grow"></span>
    <button class="btn sm" data-act="cover" data-k="cover_path">${icon('image')}Capa</button><button class="btn sm" data-act="cover" data-k="banner_path">${icon('panorama')}Banner</button>
    ${c.status === 'published' ? '<button class="btn sm" data-act="status" data-v="draft">Despublicar</button>' : '<button class="btn sm primary" data-act="status" data-v="published">Publicar curso</button>'}
    ${c.status !== 'archived' ? '<button class="btn sm" data-act="status" data-v="archived">Arquivar</button>' : ''}<button class="btn sm danger" data-act="delcourse">Excluir</button></div>
  <div class="card stack"><h3>Organização</h3><p class="small muted">Monte automaticamente um esqueleto e só preencha, ou crie tudo manualmente. Nada fica visível ao aluno antes de publicar.</p>
    <div class="row"><button class="btn navy" data-act="auto">${icon('wand-sparkles')}Montar automaticamente</button><button class="btn" data-act="newmodule">${icon('plus')}Módulo manual</button><button class="btn" data-act="organize">${icon('list-ordered')}Organizar por tipo</button><button class="btn" data-act="publishall">${icon('send')}Publicar o que está pronto</button></div></div>
  <div>${d.modules.map((m, mi) => `<details class="mod" open><summary>${icon((CATEGORY[m.category] || CATEGORY.aulas)[1])}<h3 class="grow">${esc(m.title)}</h3>${badge((CATEGORY[m.category] || CATEGORY.aulas)[0])}${badge(m.published ? 'Publicado' : 'Rascunho', m.published ? 'ok' : 'warn')}</summary>
    <div class="row" style="padding:12px 0"><button class="btn sm" data-act="newlesson" data-id="${m.id}">${icon('plus')}Aula</button><button class="btn sm" data-act="videos" data-id="${m.id}">${icon('upload')}Enviar vídeos (uma aula por arquivo)</button><button class="btn sm" data-act="newquiz" data-id="${m.id}">${icon('clipboard-check')}Quiz ou prova</button><span class="grow"></span>
      <button class="btn sm ghost" data-act="up" data-type="modules" data-id="${m.id}" aria-label="Subir módulo" ${mi ? '' : 'disabled'}>${icon('chevron-up')}</button><button class="btn sm ghost" data-act="down" data-type="modules" data-id="${m.id}" aria-label="Descer módulo" ${mi < d.modules.length - 1 ? '' : 'disabled'}>${icon('chevron-down')}</button><button class="btn sm" data-act="editmodule" data-id="${m.id}">Editar</button><button class="btn sm danger" data-act="delmodule" data-id="${m.id}">Excluir</button></div>
    <div class="list">${m.lessons.map((l, i) => lessonRow(l, i, m.lessons.length)).join('')}${m.lessons.length ? '' : '<p class="small muted" style="padding-bottom:12px">Sem aulas neste módulo.</p>'}</div></details>`).join('') || empty('layers', 'Curso sem módulos', 'Use “Montar automaticamente” ou crie um módulo.')}</div>
  <section class="card"><h3>Avaliações do curso</h3><div class="list">${d.quizzes.map((x) => `<a class="item" href="#admin/avaliacao/${x.id}">${icon('clipboard-check')}<span class="grow">${esc(x.title)}</span>${badge(x.published ? 'Publicada' : 'Rascunho', x.published ? 'ok' : 'warn')}</a>`).join('') || '<p class="small muted">Nenhuma ainda.</p>'}</div></section>`);

  const moduleFields = (m = {}) => [
    { name: 'title', label: 'Nome do módulo', value: m.title, required: true, max: 140, full: true },
    { name: 'category', label: 'Categoria', type: 'select', value: m.category || 'aulas', options: opts(CATEGORY) },
    ...(m.id ? [{ name: 'publish_at', label: 'Programar publicação', type: 'datetime', value: m.publish_at }, { name: 'published', label: 'Publicado', type: 'checkbox', value: m.published }] : []),
  ];
  const move = async (el, step) => {
    const list = el.dataset.type === 'modules' ? d.modules : d.modules.find((m) => m.lessons.some((l) => l.id === el.dataset.id)).lessons;
    const ids = list.map((x) => x.id); const i = ids.indexOf(el.dataset.id);
    [ids[i], ids[i + step]] = [ids[i + step], ids[i]];
    await adm('/reorder', 'POST', { type: el.dataset.type, ids }); await render();
  };
  bind(view, {
    edit: () => modal({ title: 'Dados do curso', fields: courseFieldList(c), onSubmit: async (v) => { await adm('/courses/' + id, 'PATCH', v); await done(); } }),
    status: async (el) => { await adm('/courses/' + id, 'PATCH', { status: el.dataset.v }); await done({ published: 'Curso publicado.', draft: 'Curso voltou para rascunho.', archived: 'Curso arquivado.' }[el.dataset.v]); },
    delcourse: () => confirmDel('Excluir curso?', 'Ele some das listas. O histórico dos alunos é preservado.', '/courses/' + id, 'admin/cursos'),
    cover: async (el) => {
      const [file] = await pick('image/png,image/jpeg,image/webp');
      if (!file) return;
      const r = await upload(file, 'cover'); await adm('/courses/' + id, 'PATCH', { [el.dataset.k]: r.path }); await done('Imagem atualizada.');
    },
    auto: () => modal({
      title: 'Montar curso automaticamente', submit: 'Criar estrutura', text: 'Cria módulos e aulas vazios, em rascunho, para você preencher.',
      fields: [{ name: 'intro', label: 'Módulo de introdução', type: 'checkbox', value: !d.modules.length, full: true },
        { name: 'modules', label: 'Quantos módulos', type: 'number', value: 3, min: 0, max: 20 }, { name: 'videos', label: 'Videoaulas por módulo', type: 'number', value: 3, min: 0, max: 20 },
        { name: 'classes', label: 'Aulas normais por módulo', type: 'number', value: 1, min: 0, max: 20 }, { name: 'texts', label: 'Leituras por módulo', type: 'number', value: 1, min: 0, max: 20 },
        { name: 'quiz', label: 'Quiz no fim de cada módulo', type: 'checkbox', value: true }, { name: 'final', label: 'Prova final', type: 'checkbox', value: !d.quizzes.length }],
      onSubmit: async (v) => { await adm(`/courses/${id}/structure`, 'POST', v); await done('Estrutura criada.'); },
    }),
    organize: async () => { await adm(`/courses/${id}/organize`, 'POST', {}); await done('Aulas organizadas: introdução, vídeos, aulas e leituras.'); },
    publishall: async () => { const r = await adm(`/courses/${id}/publish-content`, 'POST', {}); await done(`${r.published} aula(s) publicada(s).${r.skipped ? ` ${r.skipped} sem conteúdo continuam em rascunho.` : ''}`); },
    newmodule: () => modal({ title: 'Novo módulo', submit: 'Criar', fields: moduleFields(), onSubmit: async (v) => { await adm(`/courses/${id}/modules`, 'POST', v); await done('Módulo criado.'); } }),
    editmodule: (el) => { const m = d.modules.find((x) => x.id === el.dataset.id); modal({ title: 'Editar módulo', fields: moduleFields(m), onSubmit: async (v) => { await adm('/modules/' + m.id, 'PATCH', v); await done(); } }); },
    delmodule: (el) => confirmDel('Excluir módulo?', 'As aulas dele também saem do curso.', '/modules/' + el.dataset.id),
    newlesson: (el) => modal({ title: 'Nova aula', submit: 'Criar e editar', fields: [{ name: 'title', label: 'Título', required: true, max: 140 }, { name: 'type', label: 'Tipo', type: 'select', value: 'video', options: opts(LTYPE) }], onSubmit: async (v) => { const r = await adm(`/modules/${el.dataset.id}/lessons`, 'POST', v); location.hash = 'admin/aula/' + r.id; } }),
    videos: async (el) => {
      const list = (await pick('video/mp4,video/webm,video/ogg', true)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
      if (!list.length) return;
      const box = progressBox('Enviando vídeos'); let n = 0;
      try {
        for (const file of list) {
          const title = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 140) || 'Videoaula';
          const lesson = await adm(`/modules/${el.dataset.id}/lessons`, 'POST', { title, type: 'video' });
          try {
            const duration = await videoDuration(file);
            const r = await upload(file, 'video', lesson.id, (p) => box.set(`${n + 1} de ${list.length}: ${file.name} (${p}%)`, p));
            await adm('/lessons/' + lesson.id, 'PATCH', { video_path: r.path, duration_seconds: duration });
          } catch (e) { await adm('/lessons/' + lesson.id, 'DELETE').catch(() => {}); throw e; }
          n++;
        }
        box.close(); await done(`${n} videoaula(s) criada(s) em rascunho.`);
      } catch (e) { box.close(); toast(`${e.message} (${n} de ${list.length} enviados)`, true); await render(); }
    },
    newquiz: (el) => newQuiz(id, el.dataset.id),
    up: (el) => move(el, -1), down: (el) => move(el, 1),
  });
};

ROUTES['admin/aula'] = async (view, id) => {
  const { lesson: l, files } = await adm('/lessons/' + id);
  if (!view.isConnected) return;
  const mediaRow = (key, x, i) => `<div class="item">${icon(key === 'subtitles' ? 'captions' : 'gauge')}<span class="grow">${esc(x.label)}<div class="small muted">${x.path ? 'arquivo enviado' : esc(x.url)}</div></span><button type="button" class="btn sm danger" data-act="delmedia" data-k="${key}" data-i="${i}">Remover</button></div>`;
  const fields = [
    { name: 'title', label: 'Título', value: l.title, required: true, max: 140 },
    { name: 'type', label: 'Tipo', type: 'select', value: l.type, options: opts(LTYPE) },
    { name: 'summary', label: 'Resumo', value: l.summary, max: 500, full: true },
    { name: 'body', label: 'Texto da aula', type: 'textarea', rows: 12, value: l.body, hint: 'Use # para títulos, - para listas e **negrito**.' },
    { name: 'video_url', label: 'Ou link direto de um vídeo (https, .mp4 ou .webm)', value: l.video_url, full: true },
    { name: 'duration_seconds', label: 'Duração do vídeo (segundos)', type: 'number', value: l.duration_seconds, min: 0 },
    { name: 'publish_at', label: 'Programar publicação', type: 'datetime', value: l.publish_at },
    { name: 'links', label: 'Links externos (um por linha: nome | https://...)', type: 'textarea', rows: 3, value: (l.links || []).map((x) => `${x.label} | ${x.url}`).join('\n') },
    { name: 'published', label: 'Publicada', type: 'checkbox', value: l.published },
  ];
  paint(view, `<div><a class="small" href="#admin/curso/${l.course_id}">← Voltar ao curso</a>${head(l.title, 'Editor da aula', `<a class="btn" href="#aula/${l.id}">${icon('eye')}Pré-visualizar</a><button class="btn danger" data-act="del">Excluir</button>`)}</div>
  <form class="card stack" id="lesson" novalidate><div class="grid2">${fields.map(field).join('')}</div><button class="btn primary">Salvar aula</button></form>
  <section class="card stack"><h3>Vídeo</h3><p class="small muted">${l.video_path ? 'Há um vídeo enviado. Ele tem prioridade sobre o link.' : 'Nenhum vídeo enviado. MP4 ou WebM. O tamanho máximo depende do seu plano no Supabase.'}</p>
    <div class="row"><button class="btn navy" data-act="video">${icon('upload')}${l.video_path ? 'Trocar vídeo' : 'Enviar vídeo'}</button>${l.video_path ? '<button class="btn danger" data-act="novideo">Remover vídeo</button>' : ''}<button class="btn" data-act="quality">Outra qualidade</button><button class="btn" data-act="subtitle">Legenda (.vtt)</button></div>
    <div class="list">${(l.video_variants || []).map((x, i) => mediaRow('video_variants', x, i)).join('')}${(l.subtitles || []).map((x, i) => mediaRow('subtitles', x, i)).join('')}</div></section>
  <section class="card stack"><h3>Materiais e imagens</h3><div class="row"><button class="btn" data-act="material">${icon('paperclip')}Adicionar material</button><button class="btn" data-act="image">${icon('image')}Adicionar imagem</button></div>
    <div class="list">${files.filter((f) => f.kind === 'material' || f.kind === 'image').map((f) => `<div class="item">${icon(f.kind === 'image' ? 'image' : 'paperclip')}<span class="grow">${esc(f.name)}</span><button class="btn sm danger" data-act="delfile" data-id="${f.id}">Remover</button></div>`).join('') || '<p class="small muted">Nada anexado.</p>'}</div></section>`);
  const form = $('#lesson', view);
  const current = () => {
    const v = values(form, fields);
    v.links = v.links.split('\n').map((line) => { const i = line.lastIndexOf('|'); return { label: i > 0 ? line.slice(0, i).trim() : 'Link', url: line.slice(i + 1).trim() }; }).filter((x) => x.url);
    return v;
  };
  const patch = async (extra, msg) => { await adm('/lessons/' + id, 'PATCH', { ...current(), ...extra }); await done(msg); };
  form.onsubmit = async (e) => { e.preventDefault(); try { await patch({}, 'Aula salva.'); } catch (err) { toast(err.message, true); } };
  const send = async (accept, kind) => {
    const [file] = await pick(accept);
    if (!file) return null;
    const box = progressBox('Enviando arquivo');
    try { const r = await upload(file, kind, id, (p) => box.set(`${file.name} (${p}%)`, p)); box.close(); return { ...r, file }; } catch (e) { box.close(); throw e; }
  };
  const addMedia = (key, title, accept, kind) => modal({ title, submit: 'Escolher arquivo', fields: [{ name: 'label', label: key === 'subtitles' ? 'Nome (ex.: Português)' : 'Qualidade (ex.: 480p)', required: true, max: 40 }],
    onSubmit: async (v) => { const r = await send(accept, kind); if (!r) return false; await patch({ [key]: [...(l[key] || []), { label: v.label, path: r.path }] }, 'Adicionado.'); } });
  bind(view, {
    del: () => confirmDel('Excluir aula?', 'Ela sai do curso.', '/lessons/' + id, 'admin/curso/' + l.course_id),
    video: async () => {
      const r = await send('video/mp4,video/webm,video/ogg', 'video');
      if (r) await patch({ video_path: r.path, duration_seconds: await videoDuration(r.file) }, 'Vídeo enviado.');
    },
    novideo: () => patch({ video_path: '', duration_seconds: 0 }, 'Vídeo removido.'),
    quality: () => addMedia('video_variants', 'Outra qualidade do vídeo', 'video/mp4,video/webm', 'video'),
    subtitle: () => addMedia('subtitles', 'Legenda', '.vtt,text/vtt', 'subtitle'),
    delmedia: (el) => patch({ [el.dataset.k]: l[el.dataset.k].filter((_, i) => i !== Number(el.dataset.i)) }, 'Removido.'),
    material: async () => { if (await send('', 'material')) await patch({}, 'Material anexado.'); },
    image: async () => { if (await send('image/*', 'image')) await patch({}, 'Imagem adicionada.'); },
    delfile: async (el) => { await adm('/files/' + el.dataset.id, 'DELETE'); await done('Removido.'); },
  });
};

const quizFieldList = (x, modules) => [
  { name: 'title', label: 'Nome', value: x.title, required: true, max: 140, full: true },
  { name: 'description', label: 'Descrição e orientações', type: 'textarea', value: x.description, max: 2000 },
  { name: 'kind', label: 'Tipo', type: 'select', value: x.kind || 'knowledge', options: opts(QKIND) },
  { name: 'module_id', label: 'Módulo', type: 'select', value: x.module_id || '', options: [['', 'Curso inteiro'], ...modules.map((m) => [m.id, m.title])] },
  { name: 'min_grade', label: 'Nota mínima (%)', type: 'number', value: x.min_grade ?? 70, min: 0, max: 100 },
  { name: 'attempts_limit', label: 'Tentativas (0 = livre)', type: 'number', value: x.attempts_limit ?? 3, min: 0 },
  { name: 'time_limit_min', label: 'Tempo em minutos (0 = sem limite)', type: 'number', value: x.time_limit_min ?? 0, min: 0 },
  { name: 'question_count', label: 'Perguntas por tentativa (0 = todas)', type: 'number', value: x.question_count ?? 0, min: 0 },
  { name: 'available_from', label: 'Disponível a partir de', type: 'datetime', value: x.available_from },
  { name: 'available_until', label: 'Disponível até', type: 'datetime', value: x.available_until },
  { name: 'shuffle_questions', label: 'Ordem aleatória das perguntas', type: 'checkbox', value: x.shuffle_questions ?? true },
  { name: 'shuffle_options', label: 'Ordem aleatória das alternativas', type: 'checkbox', value: x.shuffle_options ?? true },
  { name: 'feedback', label: 'Mostrar correção ao finalizar', type: 'checkbox', value: x.feedback ?? true },
  { name: 'required', label: 'Obrigatória para concluir o curso', type: 'checkbox', value: x.required ?? true },
];
async function newQuiz(courseId, moduleId) {
  const d = await adm('/quizzes');
  modal({ title: 'Novo quiz ou prova', submit: 'Criar', fields: [{ name: 'course_id', label: 'Curso', type: 'select', value: courseId || '', options: d.courses.map((c) => [c.id, c.title]), full: true }, ...quizFieldList({ module_id: moduleId }, d.modules.filter((m) => !courseId || m.course_id === courseId))],
    onSubmit: async (v) => { const r = await adm('/quizzes', 'POST', v); location.hash = 'admin/avaliacao/' + r.id; } });
}
ROUTES['admin/avaliacoes'] = async (view) => {
  const d = await adm('/quizzes');
  paint(view, head('Quizzes e avaliações', '', d.courses.length ? `<button class="btn primary" data-act="new">${icon('plus')}Nova</button>` : '') + (d.quizzes.length ? `<div class="card list">${d.quizzes.map((x) => `<a class="item" href="#admin/avaliacao/${x.id}">${icon('clipboard-check')}<div class="grow">${esc(x.title)}<div class="small muted">${esc(x.course)} · ${QKIND[x.kind]}</div></div>${x.pending ? badge(x.pending + ' para corrigir', 'warn') : ''}${badge(x.published ? 'Publicada' : 'Rascunho', x.published ? 'ok' : 'warn')}</a>`).join('')}</div>` : empty('clipboard-check', 'Nenhuma avaliação', d.courses.length ? 'Crie o primeiro quiz.' : 'Crie um curso primeiro.')));
  bind(view, { new: () => newQuiz() });
};

ROUTES['admin/avaliacao'] = async (view, id) => {
  const [d, all] = await Promise.all([adm('/quizzes/' + id), adm('/quizzes')]);
  const x = d.quiz;
  const types = { choice: 'Múltipla escolha', truefalse: 'Verdadeiro ou falso', essay: 'Discursiva' };
  const st = { in_progress: ['Em andamento', ''], pending_review: ['Corrigir', 'warn'], approved: ['Aprovado', 'ok'], failed: ['Reprovado', 'bad'], voided: ['Anulada', ''] };
  paint(view, `<div><a class="small" href="#admin/avaliacoes">← Avaliações</a>${head(x.title, QKIND[x.kind], `<button class="btn" data-act="edit">Configurar</button><button class="btn ${x.published ? '' : 'primary'}" data-act="publish">${x.published ? 'Despublicar' : 'Publicar'}</button><button class="btn danger" data-act="del">Excluir</button>`)}</div>
  <section class="card"><div class="row between"><h3>Banco de perguntas (${d.questions.length})</h3><button class="btn sm navy" data-act="q">${icon('plus')}Pergunta</button></div><div class="list">${d.questions.map((y, i) => `<div class="item"><div class="grow"><b>${i + 1}.</b> ${esc(y.prompt)}<div class="small muted">${types[y.type]} · ${y.points} pt${y.type !== 'essay' ? ' · certa: ' + esc(y.options.find((o) => o.id === y.correct)?.text || '') : ''}</div></div><button class="btn sm" data-act="q" data-id="${y.id}">Editar</button><button class="btn sm danger" data-act="delq" data-id="${y.id}">Excluir</button></div>`).join('') || '<p class="small muted">Adicione perguntas para poder publicar.</p>'}</div></section>
  <section class="card"><h3>Tentativas</h3><div class="list">${d.attempts.map((a) => `<div class="item"><div class="grow">${esc(a.name)} · tentativa ${a.attempt_no}<div class="small muted">${fmtDate(a.submitted_at || a.started_at, true)}${a.grade !== null && a.status !== 'pending_review' ? ' · ' + a.grade + '%' : ''}${a.flagged ? ' · ' + esc(a.flag_reasons.join('; ')) : ''}</div></div>${a.flagged ? badge('Sinalizada', 'bad') : ''}${badge(...st[a.status])}
    ${a.status === 'pending_review' ? `<button class="btn sm primary" data-act="grade" data-id="${a.id}">Corrigir</button>` : ''}${a.flagged ? `<button class="btn sm" data-act="clear" data-id="${a.id}">Liberar sinal</button>` : ''}${a.status !== 'voided' ? `<button class="btn sm" data-act="void" data-id="${a.id}">Anular</button>` : ''}</div>`).join('') || '<p class="small muted">Ninguém tentou ainda.</p>'}</div></section>`);

  const questionModal = (y = {}) => {
    const fields = [
      { name: 'type', label: 'Tipo', type: 'select', value: y.type || 'choice', options: opts(types) },
      { name: 'points', label: 'Pontos', type: 'number', value: y.points ?? 1, min: 0.1, step: '0.1' },
      { name: 'prompt', label: 'Pergunta', type: 'textarea', value: y.prompt, required: true, max: 3000 },
      { name: 'options', label: 'Alternativas (uma por linha)', type: 'textarea', value: y.type === 'choice' ? y.options.map((o) => o.text).join('\n') : '' },
      { name: 'right', label: 'Número da alternativa certa', type: 'number', min: 1, max: 8, value: y.type === 'choice' ? y.options.findIndex((o) => o.id === y.correct) + 1 : 1 },
      { name: 'tf', label: 'Resposta certa', type: 'select', value: y.correct || 'v', options: [['v', 'Verdadeiro'], ['f', 'Falso']] },
      { name: 'explanation', label: 'Explicação (aparece na correção)', type: 'textarea', rows: 2, value: y.explanation, max: 2000 },
    ];
    const m = modal({ title: y.id ? 'Editar pergunta' : 'Nova pergunta', fields, onSubmit: async (v) => {
      const body = { type: v.type, points: v.points, prompt: v.prompt, explanation: v.explanation, options: v.options.split('\n').map((s) => s.trim()).filter(Boolean), correct: v.type === 'truefalse' ? v.tf : Number(v.right) - 1 };
      await adm(y.id ? '/questions/' + y.id : `/quizzes/${id}/questions`, y.id ? 'PUT' : 'POST', body); await done('Pergunta salva.');
    } });
    const sync = () => {
      const t = m.form.elements.type.value;
      for (const [name, show] of [['options', t === 'choice'], ['right', t === 'choice'], ['tf', t === 'truefalse']]) m.form.elements[name].closest('label').hidden = !show;
    };
    m.form.elements.type.onchange = sync; sync();
  };
  const attemptOp = (el, op, title) => modal({ title, submit: 'Confirmar', fields: [{ name: 'reason', label: 'Motivo', type: 'textarea', required: true, max: 500 }], onSubmit: async (v) => { await adm(`/attempts/${el.dataset.id}/${op}`, 'POST', v); await done(); } });
  bind(view, {
    edit: () => modal({ title: 'Configurar avaliação', fields: quizFieldList(x, all.modules.filter((m) => m.course_id === x.course_id)), onSubmit: async (v) => { await adm('/quizzes/' + id, 'PATCH', v); await done(); } }),
    publish: async () => { await adm('/quizzes/' + id, 'PATCH', { published: !x.published }); await done(x.published ? 'Despublicada.' : 'Publicada.'); },
    del: () => confirmDel('Excluir avaliação?', 'As tentativas já feitas ficam registradas.', '/quizzes/' + id, 'admin/avaliacoes'),
    q: (el) => questionModal(d.questions.find((y) => y.id === el.dataset.id)),
    delq: (el) => confirmDel('Excluir pergunta?', '', '/questions/' + el.dataset.id),
    void: (el) => attemptOp(el, 'void', 'Anular tentativa'),
    clear: (el) => attemptOp(el, 'clear', 'Liberar sinalização'),
    grade: (el) => {
      const a = d.attempts.find((y) => y.id === el.dataset.id);
      const essays = a.questions.filter((y) => y.type === 'essay');
      modal({ title: 'Corrigir ' + a.name, submit: 'Salvar nota', fields: essays.flatMap((y, i) => [
        { type: 'html', html: `<p><b>${esc(y.prompt)}</b></p><p class="card small" style="white-space:pre-wrap;margin-top:6px">${esc(a.answers[y.id] || '(sem resposta)')}</p>` },
        { name: 'p' + i, label: `Pontos (0 a ${y.points})`, type: 'number', min: 0, max: y.points, step: '0.1', required: true },
        { name: 'c' + i, label: 'Comentário', max: 1000 }]),
        onSubmit: async (v) => { const grades = Object.fromEntries(essays.map((y, i) => [y.id, { points: v['p' + i], comment: v['c' + i] }])); const r = await adm(`/attempts/${a.id}/grade`, 'POST', { grades }); await done(`Nota final: ${r.grade}%.`); } });
    },
  });
};

ROUTES['admin/biblioteca'] = async (view) => {
  let pageNo = 1; let term = '';
  const draw = async () => {
    const d = await adm(`/library?page=${pageNo}&q=${encodeURIComponent(term)}`);
    paint(view, head('Biblioteca de materiais', `${d.total} arquivo(s)`, `<button class="btn primary" data-act="add">${icon('upload')}Enviar material</button>`)
      + `<form class="search" id="f">${icon('search')}<input name="q" value="${esc(term)}" placeholder="Buscar por nome" aria-label="Buscar arquivo"></form>`
      + (d.items.length ? `<div class="card list">${d.items.map((f) => `<div class="item">${icon({ video: 'video', image: 'image', subtitle: 'captions' }[f.kind] || 'paperclip')}<div class="grow">${esc(f.name)}<div class="small muted">${(f.size / 1048576).toFixed(1)} MB · ${fmtDate(f.created_at)}</div></div><button class="btn sm" data-act="get" data-id="${f.id}">Baixar</button><button class="btn sm danger" data-act="del" data-id="${f.id}">Excluir</button></div>`).join('')}</div>${pager(d)}` : empty('folder-open', 'Nenhum arquivo')));
    $('#f', view).onsubmit = async (e) => { e.preventDefault(); term = e.target.q.value; pageNo = 1; await draw(); };
  };
  bind(view, {
    add: async () => { const [file] = await pick(''); if (!file) return; const box = progressBox('Enviando'); try { await upload(file, 'material', null, (p) => box.set(file.name, p)); } finally { box.close(); } toast('Enviado.'); await draw(); },
    get: async (el) => { location.href = (await api('/files/' + el.dataset.id)).url; },
    del: (el) => modal({ title: 'Excluir arquivo?', submit: 'Excluir', danger: true, onSubmit: async () => { await adm('/files/' + el.dataset.id, 'DELETE'); await draw(); } }),
    page: async (el) => { pageNo = Number(el.dataset.page); await draw(); },
  });
  await draw();
};
