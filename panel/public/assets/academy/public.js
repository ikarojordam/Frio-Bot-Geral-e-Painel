/* Página pública da Academy (e rodapé usado na validação). */
'use strict';
const brand = `<a class="brand" href="/academy"><img src="/assets/academy/logo.svg" alt="">Frio Academy</a>`;
const footer = `<footer><div class="row between">${brand}<div class="row"><a href="/terms">Termos de uso</a><a href="/privacy">Política de privacidade</a><a href="/">Frio Painel</a></div></div><p style="margin-top:12px">© ${new Date().getFullYear()} Frio. A Frio Academy emite conquistas digitais internas, sem validade de certificado ou diploma oficial.</p></footer>`;

(async function home() {
  if (location.pathname.includes('conquista')) return;
  const root = $('#root');
  const benefit = (ic, t, d) => `<div class="card reveal">${icon(ic)}<b>${t}</b><p class="small soft">${d}</p></div>`;
  root.innerHTML = `
  <nav class="pubnav">${brand}<a class="btn" href="/academy/entrar">${icon('log-in')}Entrar</a></nav>
  <header class="pubhero">
    <div><h1>Aprenda no seu ritmo, do começo à prova final.</h1>
      <p class="lead">A Frio Academy é a plataforma de cursos da empresa Frio: videoaulas, leituras, quizzes e provas organizados em módulos, com o seu progresso salvo.</p>
      <div class="row" style="margin-top:26px"><a class="btn primary" href="/academy/entrar">Entrar na plataforma</a><a class="btn" href="#como">Como funciona</a></div></div>
    <div class="mock" aria-hidden="true">
      ${[['circle-play', 'Introdução', 'Comece por aqui'], ['video', 'Videoaulas', 'Retome de onde parou'], ['book-open', 'Leituras', 'Textos e materiais'], ['list-checks', 'Quizzes e provas', 'Correção no servidor'], ['award', 'Conquista digital', 'Com QR Code de consulta']].map(([i, t, d]) => `<div class="item">${icon(i)}<div class="grow"><b>${t}</b><div class="small muted">${d}</div></div></div>`).join('')}
    </div>
  </header>
  <section class="section"><h2 class="reveal">Por que estudar aqui</h2><p class="soft reveal">Um lugar só para aprender, separado do painel dos seus sistemas.</p>
    <div class="steps">${benefit('layers', 'Tudo organizado', 'Cada curso é dividido em módulos, na ordem certa para estudar.')}${benefit('bookmark', 'Do seu jeito', 'Salve aulas, favorite, faça anotações privadas e pergunte nos comentários.')}${benefit('shield-check', 'Avaliações justas', 'Regras claras antes de começar. Sem programas espiões.')}${benefit('award', 'Reconhecimento', 'Ao cumprir os requisitos você recebe uma Conquista Digital.')}</div></section>
  <section class="section" id="cursos"><h2>Cursos</h2><p class="soft">Destaques e novidades.</p><div id="courses">${skeleton(1)}</div></section>
  <section class="section" id="como"><h2 class="reveal">Como funciona o acesso por Key</h2><p class="soft reveal">Cada curso é liberado por uma Key da Academy. Keys de outros produtos Frio não servem aqui.</p>
    <div class="steps">${[['1. Entre com o Discord', 'Primeira etapa de segurança.'], ['2. Confirme e-mail e senha', 'Os mesmos da sua conta Frio. As duas identidades precisam ser da mesma conta.'], ['3. Resgate sua Key', 'O servidor confere a chave e libera o curso na hora.'], ['4. Estude e conclua', 'Assista, leia, responda e receba sua conquista.']].map(([t, d]) => `<div class="card reveal"><b>${t}</b><p class="small soft">${d}</p></div>`).join('')}</div></section>
  <section class="section"><h2 class="reveal">Sobre a Frio</h2><p class="lead reveal" id="about"></p><p id="support"></p></section>
  ${footer}`;
  icons();
  const io = new IntersectionObserver((list) => list.forEach((x) => { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } }), { rootMargin: '0px 0px -40px' });
  $$('.reveal').forEach((x) => io.observe(x));
  try {
    const d = await api('/public/home');
    $('#about').textContent = d.about;
    if (d.support_url) $('#support').innerHTML = `<a href="${esc(d.support_url)}" target="_blank" rel="noopener noreferrer">Falar com o suporte</a>`;
    $('#courses').innerHTML = d.courses.length ? `<div class="cards">${d.courses.map((x) => `<a class="card course" href="/academy/entrar"><div class="cover">${x.cover ? `<img src="${esc(x.cover)}" alt="" loading="lazy">` : icon('book-open')}</div><div class="body"><div class="row">${x.featured ? badge('Destaque', 'warn') : ''}${x.category ? badge(x.category) : ''}</div><h3>${esc(x.title)}</h3><p class="small soft clamp">${esc(x.description || '')}</p><p class="small muted">${x.hours} h · ${esc(x.instructor || 'Equipe Frio')}</p></div></a>`).join('')}</div>` : empty('book-open', 'Os primeiros cursos estão chegando', 'Volte em breve.');
  } catch (e) { $('#courses').innerHTML = empty('cloud-off', 'Não deu para carregar os cursos', e.message); }
  icons();
})();
window.addEventListener('load', icons);
