/* Aplicação da Academy: navegação e área do aluno. */
'use strict';
const ROUTES = {};           // nome → função(view, parâmetro)
let ME = null; let META = {}; let cleanup = []; let renderId = 0;

/* Menu em áreas: cada área junta páginas parecidas em abas. [rota, rótulo, permissões] */
const HUBS = [
  { icon: 'house', label: 'Início', tabs: [['inicio', 'Início']] },
  { icon: 'library', label: 'Cursos', tabs: [['meus-cursos', 'Meus cursos'], ['explorar', 'Explorar'], ['salvas', 'Aulas salvas'], ['resgatar', 'Resgatar Key']] },
  { icon: 'award', label: 'Conquistas e provas', short: 'Conquistas', tabs: [['conquistas', 'Conquistas'], ['avaliacoes', 'Avaliações']] },
  { icon: 'user-round', label: 'Conta', tabs: [['perfil', 'Perfil'], ['notificacoes', 'Notificações'], ['configuracoes', 'Configurações'], ['medidas', 'Medidas']] },
];
const ADMIN_HUBS = [
  { icon: 'layout-dashboard', label: 'Números', tabs: [['admin/visao', 'Visão geral', ['overview', 'stats']], ['admin/estatisticas', 'Estatísticas', ['stats']]] },
  { icon: 'layers', label: 'Conteúdo', tabs: [['admin/cursos', 'Cursos e aulas', ['courses']], ['admin/avaliacoes', 'Avaliações', ['quizzes']], ['admin/biblioteca', 'Biblioteca', ['library']], ['admin/conquistas', 'Conquistas', ['achievements']]] },
  { icon: 'users', label: 'Pessoas', tabs: [['admin/alunos', 'Alunos', ['students']], ['admin/keys', 'Keys', ['keys']]] },
  { icon: 'shield', label: 'Segurança', tabs: [['admin/moderacao', 'Moderação', ['moderation']], ['admin/seguranca', 'Frio Security', ['security']], ['admin/automacoes', 'Automações', ['automations']], ['admin/logs', 'Logs', ['logs']]] },
  { icon: 'sliders-horizontal', label: 'Ajustes', tabs: [['admin/home', 'Página inicial', ['dev']], ['admin/configuracoes', 'Configurações', ['settings']]] },
];
const allowed = (hub) => hub.tabs.filter((t) => !t[2] || (t[2].includes('dev') ? ME.role === 'dev' : can(t[2])));
const can = (perms) => perms.some((p) => ME.permissions.includes(p));

function shell() {
  const link = (href, ic, label, keys = [href]) => `<a href="#${href}" data-nav="${keys.join(' ')}">${icon(ic)}<span>${label}</span></a>`;
  const hubLink = (h) => link(allowed(h)[0][0], h.icon, h.label, allowed(h).map((t) => t[0]));
  const admin = ADMIN_HUBS.filter((h) => allowed(h).length);
  $('#root').innerHTML = `<div class="shell">
    <aside class="side" id="side"><a class="brand" href="#inicio"><img src="/assets/academy/logo.svg" alt="">Frio Academy</a>
      <nav class="nav" aria-label="Menu da Academy"><h4>Área do aluno</h4>${HUBS.map(hubLink).join('')}
      ${admin.length ? `<div class="admin"><h4>Administração — ${ME.role === 'dev' ? 'DEV' : 'ADMIN'}</h4>${admin.map(hubLink).join('')}</div>` : ''}
      <div style="margin-top:14px"><a href="#sair" id="logout">${icon('log-out')}<span>Sair</span></a></div></nav></aside>
    <div class="scrim" id="scrim"></div>
    <div style="min-width:0"><header class="top"><button class="iconbtn" id="menu" aria-label="Abrir menu">${icon('menu')}</button>
      <form class="search" id="search" role="search">${icon('search')}<input name="q" placeholder="Buscar cursos e aulas" aria-label="Buscar" autocomplete="off" maxlength="60"></form>
      <span class="grow"></span><a class="iconbtn" href="#notificacoes" aria-label="Notificações">${icon('bell')}<span class="dot" id="unread" hidden></span></a>
      <a href="#perfil" aria-label="Meu perfil">${avatar(ME.avatar, ME.name)}</a></header>
      <div class="hubtabs" id="tabs" hidden></div><main id="view" tabindex="-1"></main></div>
    <nav class="tabs-bottom" aria-label="Atalhos">${HUBS.map((h) => link(h.tabs[0][0], h.icon, h.short || h.label, h.tabs.map((t) => t[0]))).join('')}<button id="more">${icon('menu')}<span>Menu</span></button></nav></div>`;
  const root = $('.shell');
  const open = (v) => root.classList.toggle('open', v);
  $('#menu').onclick = $('#more').onclick = () => open(!root.classList.contains('open'));
  $('#menu').hidden = window.innerWidth > 820;
  window.addEventListener('resize', () => { $('#menu').hidden = window.innerWidth > 820; if (window.innerWidth > 820) open(false); });
  $('#scrim').onclick = () => open(false);
  $('#side').addEventListener('click', (e) => { if (e.target.closest('a')) open(false); });
  $('#logout').onclick = async (e) => {
    e.preventDefault();
    try { await api('/auth/logout', { method: 'POST', body: {} }); location.replace('/academy'); } catch (err) { toast(err.message, true); }
  };
  $('#search').onsubmit = (e) => { e.preventDefault(); const term = e.target.q.value.trim(); if (term.length >= 2) location.hash = 'buscar/' + encodeURIComponent(term); };
}

function setUnread(n) { const d = $('#unread'); if (d) { d.hidden = !n; d.textContent = n > 99 ? '99+' : n; } }

async function render() {
  const id = ++renderId;
  cleanup.forEach((fn) => fn()); cleanup = [];
  $$('.modal').forEach((m) => m.remove());
  const parts = location.hash.slice(1).split('/');
  const name = parts[0] === 'admin' ? `admin/${parts[1] || 'visao'}` : parts[0] || 'inicio';
  const param = parts[0] === 'admin' ? parts[2] : parts[1];
  const navKey = { curso: 'meus-cursos', aula: 'meus-cursos', avaliacao: 'avaliacoes', buscar: 'explorar', 'admin/conteudo': 'admin/cursos', 'admin/curso': 'admin/cursos', 'admin/aula': 'admin/cursos', 'admin/avaliacao': 'admin/avaliacoes', 'admin/aluno': 'admin/alunos' }[name] || name;
  $$('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav.split(' ').includes(navKey)));
  const hub = [...HUBS, ...ADMIN_HUBS].find((h) => h.tabs.some((t) => t[0] === navKey));
  const tabs = hub ? allowed(hub) : [];
  $('#tabs').hidden = tabs.length < 2;
  $('#tabs').innerHTML = tabs.map(([r, l]) => `<a href="#${r}" class="${r === navKey ? 'on' : ''}">${l}</a>`).join('');
  $('#tabs .on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  const view = document.createElement('main');
  view.id = 'view'; view.tabIndex = -1; view.innerHTML = skeleton();
  $('#view').replaceWith(view);
  window.scrollTo(0, 0);
  const route = ROUTES[name] || ROUTES.inicio;
  try {
    if (ME.restriction && !['medidas', 'notificacoes'].includes(name)) { location.hash = 'medidas'; return; }
    await route(view, param ? decodeURIComponent(param) : null);
  } catch (e) {
    if (id !== renderId) return;
    if (e.code === 'ACADEMY_LOGIN' || e.status === 401) return location.replace('/academy/entrar');
    if (e.code === 'BLOCKED' || e.code === 'SUSPENDED') { ME.restriction = { code: e.code, message: e.message }; location.hash = 'medidas'; return; }
    view.innerHTML = empty('triangle-alert', 'Não foi possível abrir esta página', e.message, '<button class="btn" onclick="location.reload()">Tentar de novo</button>');
  }
  icons();
}

/* A rota pode ter sido trocada enquanto a resposta chegava: só pinta se o elemento ainda está na tela. */
const paint = (view, html) => { view.innerHTML = html; icons(); };
const head = (title, sub = '', actions = '') => `<div class="head"><div><h1>${esc(title)}</h1>${sub ? `<p class="soft">${esc(sub)}</p>` : ''}</div>${actions ? `<div class="row">${actions}</div>` : ''}</div>`;
const pager = (d) => (d.pages > 1 ? `<div class="row" style="justify-content:center"><button class="btn sm" data-act="page" data-page="${d.page - 1}" ${d.page <= 1 ? 'disabled' : ''}>Anterior</button><span class="small muted">Página ${d.page} de ${d.pages}</span><button class="btn sm" data-act="page" data-page="${d.page + 1}" ${d.page >= d.pages ? 'disabled' : ''}>Próxima</button></div>` : '');

const courseCard = (x) => `<a class="card course" href="#curso/${x.id}"><div class="cover">${x.cover ? `<img src="${esc(x.cover)}" alt="" loading="lazy">` : icon('book-open')}</div><div class="body">
  <div class="row">${x.category ? badge(x.category) : ''}${x.owned ? badge('Liberado', 'ok') : ''}${x.percent === 100 ? badge('Concluído', 'ok') : ''}</div>
  <h3>${esc(x.title)}</h3><p class="small muted">${x.hours} h · ${esc(x.instructor || 'Equipe Frio')}</p>
  ${x.percent !== undefined ? `<div style="margin-top:auto">${bar(x.percent)}<p class="small muted">${x.completed} de ${x.total} aulas · ${x.percent}%</p></div>` : ''}</div></a>`;

ROUTES.inicio = async (view) => {
  const d = await api('/dashboard');
  const done = d.courses.reduce((n, c) => n + c.completed, 0);
  const modules = d.courses.reduce((n, c) => n + c.modules_done, 0);
  paint(view, `
  <div class="hero">${avatar(ME.avatar, ME.name)}<div class="grow"><h1>Olá, ${esc(ME.name.split(' ')[0])}</h1><p class="soft">${d.resume ? `Você parou em “${esc(d.resume.lesson)}”, de ${esc(d.resume.course)}.` : 'Escolha um curso para começar.'}</p></div>
    ${d.resume ? `<a class="btn primary" href="#aula/${d.resume.lesson_id}">${icon('play')}Continue aprendendo</a>` : `<a class="btn primary" href="#resgatar">${icon('key-round')}Resgatar Key</a>`}</div>
  <div class="stats">${[['Cursos em andamento', d.courses.filter((c) => c.percent < 100).length], ['Aulas concluídas', done], ['Módulos concluídos', modules], ['Conquistas', d.achievements.length]].map(([l, n]) => `<div class="card stat"><b>${n}</b><span>${l}</span></div>`).join('')}</div>
  <div class="cols"><div>
    <section class="stack"><h2>Meus cursos</h2>${d.courses.length ? `<div class="cards">${d.courses.slice(0, 4).map(courseCard).join('')}</div>` : empty('library', 'Nenhum curso ainda', 'Resgate uma Key para liberar seu primeiro curso.')}</section>
    ${d.available.length ? `<section class="stack"><h2>Cursos disponíveis</h2><div class="cards">${d.available.map(courseCard).join('')}</div></section>` : ''}
  </div><div>
    <section class="card"><h3>Próximas avaliações</h3><div class="list">${d.upcoming.map((x) => `<a class="item" href="#avaliacao/${x.id}">${icon('list-checks')}<div class="grow">${esc(x.title)}<div class="small muted">${esc(x.course)}</div></div></a>`).join('') || '<p class="small muted">Nada pendente.</p>'}</div></section>
    <section class="card"><h3>Conquistas</h3><div class="list">${d.achievements.map((x) => `<a class="item" href="#conquistas">${icon('award')}<div class="grow">${esc(x.course_title)}<div class="small muted">${fmtDate(x.issued_at)}</div></div></a>`).join('') || '<p class="small muted">Conclua um curso para desbloquear.</p>'}</div></section>
    <section class="card"><h3>Notificações</h3><div class="list">${d.notifications.map((x) => `<a class="item" href="${esc(x.link || '#notificacoes')}"><div class="grow">${esc(x.title)}<div class="small muted">${esc(x.body || '')}</div></div></a>`).join('') || '<p class="small muted">Sem novidades.</p>'}</div></section>
    <section class="card"><h3>Histórico de aprendizagem</h3><div class="list">${d.history.map((x) => `<div class="item small"><div class="grow">Você ${esc(x.action)} ${x.lesson ? `“${esc(x.lesson)}”` : esc(x.course || '')}<div class="muted">${fmtDate(x.at, true)}</div></div></div>`).join('') || '<p class="small muted">Seu histórico aparece aqui.</p>'}</div></section>
  </div></div>`);
};

ROUTES.explorar = async (view) => {
  const { courses } = await api('/catalog');
  const cats = [...new Set(courses.map((c) => c.category).filter(Boolean))];
  let cat = '';
  const draw = () => {
    const list = courses.filter((c) => !cat || c.category === cat);
    paint(view, head('Explorar cursos', 'Todos os cursos publicados.') + (cats.length ? `<div class="chips">${['', ...cats].map((c) => `<button class="chip ${c === cat ? 'on' : ''}" data-act="cat" data-v="${esc(c)}">${esc(c || 'Todos')}</button>`).join('')}</div>` : '')
      + (list.length ? `<div class="cards">${list.map(courseCard).join('')}</div>` : empty('compass', 'Nenhum curso publicado ainda')));
  };
  bind(view, { cat: (el) => { cat = el.dataset.v; draw(); } });
  draw();
};

ROUTES['meus-cursos'] = async (view) => {
  const { courses } = await api('/my-courses');
  paint(view, head('Meus cursos') + (courses.length ? `<div class="cards">${courses.map(courseCard).join('')}</div>` : empty('library', 'Você ainda não tem cursos', 'Use uma Key da Academy para liberar.', '<a class="btn primary" href="#resgatar">Resgatar Key</a>')));
};

const CATEGORY = { introducao: ['Introdução', 'flag'], videoaulas: ['Videoaulas', 'video'], aulas: ['Aulas', 'book-open'], textos: ['Textos', 'file-text'], revisao: ['Revisão', 'rotate-ccw'], avaliacao: ['Avaliação', 'clipboard-check'] };
const LTYPE = { introducao: ['Introdução', 'flag'], video: ['Videoaula', 'circle-play'], aula: ['Aula', 'book-open'], texto: ['Leitura', 'file-text'] };
const QKIND = { knowledge: 'Quiz', module: 'Prova do módulo', final: 'Prova final' };
const quizRow = (x) => `<a class="item" href="#avaliacao/${x.id}">${icon('clipboard-check')}<div class="grow">${esc(x.title)}</div>${badge(QKIND[x.kind] || 'Quiz', 'warn')}</a>`;

ROUTES.curso = async (view, id) => {
  const d = await api('/courses/' + id);
  const c = d.course;
  const open = d.owned || d.preview;
  const loose = d.quizzes.filter((x) => !d.modules.some((m) => m.id === x.module_id));
  const first = d.modules.flatMap((m) => m.lessons).find((l) => !l.done) || d.modules[0]?.lessons[0];
  paint(view, `
  <div class="hero">${c.banner ? `<img src="${esc(c.banner)}" alt="" style="width:100%;max-height:220px;object-fit:cover;border-radius:14px">` : ''}
    <div class="grow"><div class="row">${c.category ? badge(c.category) : ''}${badge(c.level)}${d.preview ? badge('Pré-visualização', 'warn') : ''}</div><h1 style="margin-top:8px">${esc(c.title)}</h1><p class="soft">${esc(c.description || '')}</p><p class="small muted">${c.hours} h · ${esc(c.instructor || 'Equipe Frio')} · publicado em ${fmtDate(c.published_at)}</p>
    ${open ? `<div style="max-width:420px;margin-top:10px">${bar(d.percent)}<p class="small muted">${d.percent}% concluído</p></div>` : ''}</div>
    ${open ? (first ? `<a class="btn primary" href="#aula/${first.id}">${icon('play')}${d.percent ? 'Continuar' : 'Começar'}</a>` : '') : `<a class="btn primary" href="#resgatar">${icon('key-round')}Resgatar Key</a>`}</div>
  <p class="small muted">Para concluir: ${[c.require_all_lessons && 'terminar todas as aulas', c.require_quizzes && 'ser aprovado nas avaliações obrigatórias'].filter(Boolean).join(' e ') || 'terminar o conteúdo do curso'}.</p>
  <div>${d.modules.map((m, i) => `<details class="mod" ${i === 0 || m.lessons.some((l) => l.id === first?.id) ? 'open' : ''}><summary>${icon((CATEGORY[m.category] || CATEGORY.aulas)[1])}<h3 class="grow">${esc(m.title)}</h3>${badge((CATEGORY[m.category] || CATEGORY.aulas)[0])}<span class="small muted">${m.lessons.filter((l) => l.done).length}/${m.lessons.length}</span></summary><div class="list">
    ${m.lessons.map((l) => { const t = LTYPE[l.type] || LTYPE.aula; return `<a class="item" ${open ? `href="#aula/${l.id}"` : 'aria-disabled="true"'}>${icon(l.done ? 'circle-check' : open ? t[1] : 'lock')}<div class="grow">${esc(l.title)}<div class="small muted">${t[0]}${l.duration ? ' · ' + fmtTime(l.duration) : ''}</div></div></a>`; }).join('')}
    ${d.quizzes.filter((x) => x.module_id === m.id).map(quizRow).join('')}</div></details>`).join('') || empty('layers', 'O conteúdo está sendo preparado')}</div>
  ${loose.length ? `<section class="card"><h3>Avaliações do curso</h3><div class="list">${loose.map(quizRow).join('')}</div></section>` : ''}`);
};

ROUTES.aula = async (view, id) => {
  const d = await api('/lessons/' + id);
  if (!view.isConnected) return;
  const l = d.lesson; const s = d.state;
  const toggle = (k, ic, on, off) => `<button class="btn sm ${s[k] ? 'navy' : ''}" data-act="flag" data-k="${k}" aria-pressed="${s[k]}">${icon(ic)}${s[k] ? on : off}</button>`;
  paint(view, `<div class="lesson"><div>
    <div><a class="small" href="#curso/${d.course.id}">← ${esc(d.course.title)}</a><h1>${esc(l.title)}</h1><p class="soft">${esc(l.summary || '')}</p>${d.preview ? badge('Pré-visualização: o progresso não é salvo', 'warn') : ''}</div>
    <div id="player" ${l.video ? '' : 'hidden'}></div>
    <div class="row" id="actions">${d.preview ? '' : `<button class="btn ${s.completed ? '' : 'primary'}" data-act="complete" ${s.completed ? 'disabled' : ''}>${icon('check')}${s.completed ? 'Aula concluída' : 'Marcar como concluída'}</button>`}
      ${toggle('saved', 'bookmark', 'Salva', 'Salvar')}${toggle('favorite', 'star', 'Favorita', 'Favoritar')}<span class="grow"></span>
      ${d.prev ? `<a class="btn sm" href="#aula/${d.prev}">${icon('arrow-left')}Anterior</a>` : ''}${d.next ? `<a class="btn sm" href="#aula/${d.next}">Próxima${icon('arrow-right')}</a>` : ''}</div>
    ${l.body ? `<article class="card prose">${markdown(l.body)}</article>` : ''}
    ${l.images.map((i) => `<img src="${esc(i.src)}" alt="${esc(i.name)}" style="border-radius:14px" loading="lazy">`).join('')}
    ${l.files.length || l.links.length ? `<section class="card"><h3>Materiais de apoio</h3><div class="list">${l.files.map((f) => `<div class="item">${icon('paperclip')}<span class="grow">${esc(f.name)}</span><button class="btn sm" data-act="file" data-id="${f.id}">${icon('download')}Baixar</button></div>`).join('')}${l.links.map((x) => `<a class="item" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${icon('external-link')}<span class="grow">${esc(x.label)}</span></a>`).join('')}</div></section>` : ''}
    ${d.quizzes.length ? `<section class="card"><h3>Avaliações deste módulo</h3><div class="list">${d.quizzes.map(quizRow).join('')}</div></section>` : ''}
    <section class="card"><h3>Minhas anotações</h3><p class="small muted">Só você vê.</p><textarea id="note" maxlength="4000" aria-label="Anotações">${esc(s.note)}</textarea><p style="margin-top:8px"><button class="btn sm" data-act="note">Salvar anotação</button></p></section>
    ${META.comments ? `<section class="card"><h3>Comentários</h3><textarea id="comment" maxlength="1500" placeholder="Escreva uma dúvida ou comentário" aria-label="Novo comentário"></textarea><p style="margin-top:8px"><button class="btn sm" data-act="comment">Publicar</button></p><div id="comments"></div></section>` : ''}
  </div><div><aside class="card"><h3>Aulas do curso</h3><div class="list playlist">${d.playlist.map((p) => `<a class="item small ${p.id === l.id ? 'on' : ''}" href="#aula/${p.id}">${icon(p.done ? 'circle-check' : (LTYPE[p.type] || LTYPE.aula)[1])}<span class="grow">${esc(p.title)}</span></a>`).join('')}</div></aside></div></div>`);

  const complete = async (silent) => {
    if (s.completed || d.preview) return;
    try {
      const r = await api(`/lessons/${l.id}/complete`, { method: 'POST', body: {} });
      s.completed = true;
      const b = $('[data-act="complete"]', view);
      if (b) { b.outerHTML = `<button class="btn" data-act="complete" disabled>${icon('check')}Aula concluída</button>`; icons(); }
      toast(r.achievement ? 'Curso concluído! Sua conquista está em Conquistas.' : 'Aula concluída.');
    } catch (e) { if (!silent) toast(e.message, true); }
  };
  const comments = async () => {
    if (!META.comments) return;
    const { comments: list } = await api(`/lessons/${l.id}/comments`);
    const item = (c, reply) => `<div class="comment ${reply ? 'reply' : ''}">${avatar(c.avatar, c.name)}<div class="grow"><b>${esc(c.name)}</b> <span class="small muted">${fmtDate(c.at, true)}</span><p style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(c.body)}</p>
      <button class="btn ghost sm" data-act="reply" data-id="${c.id}">Responder</button>${c.mine ? `<button class="btn ghost sm" data-act="delcomment" data-id="${c.id}">Apagar</button>` : ''}</div></div>`;
    const el = $('#comments', view);
    if (el) { el.innerHTML = list.filter((c) => !c.parent_id).map((c) => item(c) + list.filter((r) => r.parent_id === c.id).map((r) => item(r, true)).join('')).join('') || '<p class="small muted">Nenhum comentário ainda.</p>'; }
  };
  bind(view, {
    complete: () => complete(false),
    flag: async (el) => {
      const k = el.dataset.k; await api(`/lessons/${l.id}/mine`, { method: 'PATCH', body: { [k]: !s[k] } }); s[k] = !s[k];
      el.classList.toggle('navy', s[k]); el.setAttribute('aria-pressed', s[k]);
      el.lastChild.textContent = k === 'saved' ? (s[k] ? 'Salva' : 'Salvar') : (s[k] ? 'Favorita' : 'Favoritar');
    },
    note: async () => { await api(`/lessons/${l.id}/mine`, { method: 'PATCH', body: { note: $('#note', view).value } }); toast('Anotação salva.'); },
    file: async (el) => { const r = await api('/files/' + el.dataset.id); location.href = r.url; },
    comment: async () => { const t = $('#comment', view); await api(`/lessons/${l.id}/comments`, { method: 'POST', body: { body: t.value } }); t.value = ''; await comments(); icons(); },
    reply: (el) => modal({ title: 'Responder', submit: 'Publicar', fields: [{ name: 'body', label: 'Resposta', type: 'textarea', required: true, max: 1500 }], onSubmit: async (v) => { await api(`/lessons/${l.id}/comments`, { method: 'POST', body: { ...v, parent_id: el.dataset.id } }); await comments(); icons(); } }),
    delcomment: async (el) => { await api('/comments/' + el.dataset.id, { method: 'DELETE' }); await comments(); icons(); },
  });
  if (l.video) cleanup.push(mountPlayer($('#player', view), { lesson: l, state: s, preview: d.preview, prev: d.prev, next: d.next, onEnded: () => complete(true) }));
  await comments(); icons();
};

ROUTES.resgatar = async (view) => {
  const { keys } = await api('/keys/mine');
  paint(view, `${head('Resgatar Key', 'Digite a chave da Frio Academy para liberar o curso.')}
  <form class="card stack" id="redeem" style="max-width:560px">${field({ name: 'code', label: 'Sua Key', required: true, max: 25 })}<button class="btn primary">${icon('key-round')}Resgatar</button></form>
  <section class="card"><h3>Keys que você usou</h3><div class="list">${keys.map((k) => `<div class="item"><div class="grow">Final <b>${esc(k.hint)}</b><div class="small muted">${esc(k.courses.join(', '))} · ${fmtDate(k.at, true)}</div></div>${k.status === 'revoked' ? badge('Revogada', 'bad') : ''}${k.transferable ? `<button class="btn sm" data-act="release" data-id="${k.id}">Liberar para outra pessoa</button>` : ''}</div>`).join('') || '<p class="small muted">Nenhuma até agora.</p>'}</div></section>`);
  const input = $('input[name=code]', view);
  input.placeholder = 'ACAD-XXXXX-XXXXX-XXXXX'; input.autocomplete = 'off';
  $('#redeem', view).onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('button', e.target); btn.disabled = true;
    try {
      const r = await api('/keys/redeem', { method: 'POST', body: { code: input.value } });
      toast('Acesso liberado: ' + r.courses.map((c) => c.title).join(', '));
      location.hash = r.courses.length === 1 ? 'curso/' + r.courses[0].id : 'meus-cursos';
    } catch (err) { toast(err.message, true); btn.disabled = false; }
  };
  bind(view, {
    release: (el) => modal({ title: 'Liberar esta Key?', text: 'Você perde o acesso aos cursos dela e outra pessoa poderá resgatar o mesmo código.', submit: 'Liberar', danger: true, onSubmit: async () => { await api(`/keys/${el.dataset.id}/release`, { method: 'POST', body: {} }); toast('Key liberada.'); render(); } }),
  });
};

ROUTES.conquistas = async (view) => {
  const d = await api('/achievements');
  paint(view, head('Conquistas digitais', 'Reconhecimento interno da Frio Academy, sem validade de certificado oficial.') + (d.achievements.length
    ? `<div class="cards">${d.achievements.map((a) => `<div class="card stack">${badge(a.status === 'valid' ? 'Válida' : 'Revogada', a.status === 'valid' ? 'ok' : 'bad')}<h3>${esc(a.course_title)}</h3><p class="small muted">${fmtDate(a.issued_at)} · ${esc(a.code)}</p><div class="row">${a.status === 'valid' ? `<button class="btn primary sm" data-act="image" data-id="${a.id}">${icon('image')}Ver imagem</button>` : ''}<a class="btn sm" href="${esc(d.validate_base + a.code)}" target="_blank" rel="noopener">Validação</a></div></div>`).join('')}</div>`
    : empty('award', 'Nenhuma conquista ainda', 'Conclua todos os requisitos de um curso e ela é emitida sozinha.')));
  bind(view, {
    image: async (el) => {
      const a = d.achievements.find((x) => x.id === el.dataset.id);
      const m = modal({ title: 'Sua conquista', html: '<canvas class="ach" aria-label="Imagem da conquista"></canvas><button type="button" class="btn primary" id="dl">Baixar imagem (PNG)</button>' });
      const canvas = $('canvas', m.box);
      await drawAchievement(canvas, a, d.validate_base + a.code);
      $('#dl', m.box).onclick = () => {
        try {
          canvas.toBlob((blob) => { const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `conquista-${a.code}.png`; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 4000); });
        } catch { toast('Seu navegador bloqueou o download. Segure a imagem para salvar.', true); }
      };
    },
  });
};

ROUTES.avaliacoes = async (view) => {
  const { quizzes } = await api('/quizzes');
  const label = { new: ['Disponível', ''], in_progress: ['Em andamento', 'warn'], pending_review: ['Aguardando correção', 'warn'], approved: ['Aprovado', 'ok'], failed: ['Não aprovado', 'bad'] };
  paint(view, head('Avaliações', 'Quizzes e provas dos seus cursos, com o histórico de notas.') + (quizzes.length ? `<div class="card list">${quizzes.map((x) => `<a class="item" href="#avaliacao/${x.id}">${icon('list-checks')}<div class="grow">${esc(x.title)}<div class="small muted">${esc(x.course)} · tentativas ${x.used}${x.limit ? '/' + x.limit : ''}${x.best !== null ? ' · melhor nota ' + x.best + '%' : ''}${x.window ? ' · ' + esc(x.window) : ''}</div></div>${badge(...label[x.status])}</a>`).join('')}</div>` : empty('list-checks', 'Nenhuma avaliação disponível')));
};

ROUTES.salvas = async (view) => {
  const { lessons } = await api('/saved');
  paint(view, head('Aulas salvas', 'Salvas, favoritas e com anotações.') + (lessons.length ? `<div class="card list">${lessons.map((l) => `<a class="item" href="#aula/${l.id}">${icon(l.favorite ? 'star' : 'bookmark')}<div class="grow">${esc(l.title)}<div class="small muted">${esc(l.course || '')}${l.note ? ' · “' + esc(l.note.slice(0, 90)) + '”' : ''}</div></div></a>`).join('')}</div>` : empty('bookmark', 'Nada salvo ainda', 'Use “Salvar” ou “Favoritar” dentro de uma aula.')));
};

ROUTES.notificacoes = async (view) => {
  let pageNo = 1;
  const draw = async () => {
    const d = await api('/notifications?page=' + pageNo);
    paint(view, head('Notificações', '', d.items.some((n) => !n.read_at) ? '<button class="btn" data-act="all">Marcar todas como lidas</button>' : '') + (d.items.length ? `<div class="card list">${d.items.map((n) => `<div class="item">${icon(n.read_at ? 'bell' : 'bell-dot')}<div class="grow"><b class="${n.read_at ? 'muted' : ''}">${esc(n.title)}</b><div class="small muted">${esc(n.body || '')} · ${fmtDate(n.created_at, true)}</div></div>${n.link ? `<a class="btn sm" href="${esc(n.link)}">Abrir</a>` : ''}${n.read_at ? '' : `<button class="btn sm ghost" data-act="one" data-id="${n.id}" aria-label="Marcar como lida">${icon('check')}</button>`}</div>`).join('')}</div>${pager(d)}` : empty('bell', 'Sem notificações')));
  };
  const read = async (body) => { await api('/notifications/read', { method: 'POST', body }); setUnread((await api('/me')).unread); await draw(); };
  bind(view, { all: () => read({}), one: (el) => read({ id: el.dataset.id }), page: async (el) => { pageNo = Number(el.dataset.page); await draw(); } });
  await draw();
};

ROUTES.perfil = async (view) => {
  paint(view, `${head('Meu perfil')}<div class="card stack" style="max-width:560px"><div class="row">${avatar(ME.avatar, ME.name)}<div><b>${esc(ME.name)}</b><div class="small muted">${esc(ME.email)}</div></div></div>
    <p class="small muted">A foto vem do Discord. O nome completo aparece nas próximas conquistas.</p>
    <form class="stack" id="profile">${field({ name: 'name', label: 'Nome completo', value: ME.name, required: true, max: 120 })}<button class="btn primary">Salvar</button></form></div>`);
  $('#profile', view).onsubmit = async (e) => {
    e.preventDefault();
    try { await api('/me', { method: 'PATCH', body: { name: e.target.elements.name.value } }); ME.name = e.target.elements.name.value.trim(); toast('Perfil salvo.'); } catch (err) { toast(err.message, true); }
  };
};

ROUTES.configuracoes = async (view) => {
  const { sessions } = await api('/me/sessions');
  paint(view, `${head('Configurações')}<section class="card"><h3>Aparelhos conectados à Academy</h3><div class="list">${sessions.map((s) => `<div class="item">${icon('monitor-smartphone')}<div class="grow">${esc(s.device || 'Aparelho')}<div class="small muted">Entrou em ${fmtDate(s.created_at, true)}</div></div>${s.current ? badge('Este aparelho', 'ok') : `<button class="btn sm danger" data-act="end" data-id="${esc(s.id)}">Encerrar</button>`}</div>`).join('')}</div></section>
  <section class="card stack"><h3>Senha e Discord</h3><p class="small soft">A conta é a mesma do Frio Painel. Para trocar a senha, use “Esqueci a senha” na tela de login.</p><div class="row"><a class="btn sm" href="/terms">Termos de uso</a><a class="btn sm" href="/privacy">Privacidade</a>${META.support ? `<a class="btn sm" href="${esc(META.support)}" target="_blank" rel="noopener noreferrer">Suporte</a>` : ''}</div></section>`);
  bind(view, { end: async (el) => { await api('/me/sessions/end', { method: 'POST', body: { id: el.dataset.id } }); toast('Sessão encerrada.'); render(); } });
};

ROUTES.medidas = async (view) => {
  const { measures } = await api('/measures');
  const contest = { open: ['Em análise', 'warn'], accepted: ['Aceita', 'ok'], rejected: ['Mantida', 'bad'] };
  paint(view, `${head('Medidas e contestações')}${ME.restriction ? `<div class="card" style="border-color:#5a3236"><b>${esc(ME.restriction.message)}</b><p class="small soft">Se você acha que foi um engano, conteste abaixo.</p></div>` : ''}
  ${measures.length ? `<div class="card list">${measures.map((m) => `<div class="item"><div class="grow"><b>${esc(m.label)}</b> ${m.status === 'reversed' ? badge('Revertida', 'ok') : ''}<div class="small muted">${fmtDate(m.created_at, true)} · ${esc(m.reason)}</div>${m.contest ? `<div class="small">${badge(...contest[m.contest.status])} ${esc(m.contest.response || '')}</div>` : ''}</div>${m.status === 'active' && !m.contest ? `<button class="btn sm" data-act="contest" data-id="${m.id}">Contestar</button>` : ''}</div>`).join('')}</div>` : empty('shield-check', 'Nenhuma medida na sua conta')}`);
  bind(view, { contest: (el) => modal({ title: 'Contestar medida', submit: 'Enviar', fields: [{ name: 'message', label: 'Explique o que aconteceu', type: 'textarea', required: true, max: 2000 }], onSubmit: async (v) => { await api(`/measures/${el.dataset.id}/contest`, { method: 'POST', body: v }); toast('Contestação enviada.'); render(); } }) });
};

ROUTES.buscar = async (view, term) => {
  const d = await api('/search?q=' + encodeURIComponent(term || ''));
  paint(view, head(`Busca: ${term || ''}`) + (d.courses.length || d.lessons.length ? `<div class="card list">${d.courses.map((c) => `<a class="item" href="#curso/${c.id}">${icon('book-open')}<div class="grow">${esc(c.title)}</div>${badge('Curso')}</a>`).join('')}${d.lessons.map((l) => `<a class="item" href="#aula/${l.id}">${icon('circle-play')}<div class="grow">${esc(l.title)}</div>${badge('Aula')}</a>`).join('')}</div>` : empty('search-x', 'Nada encontrado', 'Tente outra palavra.')));
};

document.addEventListener('DOMContentLoaded', async () => {
  try {
    const d = await api('/me');
    ME = d.me; ME.restriction = d.restriction; META = { comments: d.comments_enabled, support: d.support_url };
    shell(); setUnread(d.unread);
    window.addEventListener('hashchange', render);
    await render();
  } catch (e) {
    if (e.status === 401 || e.code === 'ACADEMY_LOGIN') return location.replace('/academy/entrar');
    $('#root').innerHTML = `<div class="auth">${empty('cloud-off', 'Não foi possível abrir a Academy', e.message, '<button class="btn" onclick="location.reload()">Tentar de novo</button> <a class="btn" href="/academy/entrar">Entrar</a>')}</div>`;
    icons();
  }
  window.addEventListener('load', icons);
});
