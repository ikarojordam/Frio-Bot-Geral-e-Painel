/* Desenha a página inicial da Academy a partir da configuração do DEV (usado no site e na prévia). */
'use strict';
/* Marca e rodapé das páginas públicas. */
const brand = `<a class="brand" href="/academy"><img src="/assets/academy/logo.svg" alt="">Frio Academy</a>`;
const footer = `<footer><div class="row between">${brand}<div class="row"><a href="/terms">Termos de uso</a><a href="/privacy">Política de privacidade</a><a href="/">Frio Painel</a></div></div><p style="margin-top:12px">© ${new Date().getFullYear()} Frio. A Frio Academy emite conquistas digitais internas, sem validade de certificado ou diploma oficial.</p></footer>`;

const HOME_WIDTH = { inteiro: 'w-full', metade: 'w-half', terco: 'w-third' };

function renderHome(el, cfg, data, urls = {}) {
  const src = (p) => (p ? urls[p] || (p.startsWith('https://') ? p : '') : '');
  const a = (href, label, cls) => (label && href ? `<a class="${cls}" href="${esc(href)}" ${href.startsWith('https://') ? 'target="_blank" rel="noopener noreferrer"' : ''}>${esc(label)}</a>` : '');
  const picture = (b) => (src(b.image) ? `<img class="ah-img" src="${esc(src(b.image))}" alt="" loading="lazy">` : '');
  const heading = (b) => `${b.title ? `<h2>${esc(b.title)}</h2>` : ''}${b.text ? `<p class="ah-sub">${esc(b.text)}</p>` : ''}`;
  const cards = (b) => (b.items.length ? `<div class="ah-cards">${b.items.map((x) => `<div class="ah-card t5">${icon(x.icon)}<b>${esc(x.title)}</b><p>${esc(x.text)}</p></div>`).join('')}</div>` : '');
  const body = {
    hero: (b) => `<div class="ah-hero l-${b.pc.layout}"><div class="ah-intro"><h1>${esc(b.title)}</h1><p class="lead">${esc(b.text)}</p><div class="ah-actions">${a(b.link, b.button, 'ah-btn main')}${a(b.link2, b.button2, 'ah-btn')}</div></div>
      ${src(b.image) ? `<div class="ah-art t5">${picture(b)}</div>` : b.items.length ? `<div class="ah-stack" aria-hidden="true">${b.items.map((x, i) => `<div class="ah-layer t5" style="--i:${i}">${icon(x.icon)}<div><b>${esc(x.title)}</b><small>${esc(x.text)}</small></div></div>`).join('')}</div>` : ''}</div>`,
    cards: (b) => heading(b) + picture(b) + cards(b) + a(b.link, b.button, 'ah-btn'),
    custom: (b) => `<div class="ah-custom t5">${picture(b)}${heading(b)}${cards(b)}<div class="ah-actions">${a(b.link, b.button, 'ah-btn main')}${a(b.link2, b.button2, 'ah-btn')}</div></div>`,
    about: (b) => `${b.title ? `<h2>${esc(b.title)}</h2>` : ''}<p class="lead">${esc(b.text || data.about || '')}</p>${picture(b)}<div class="ah-actions">${a(data.support_url, b.button, 'ah-btn')}${a(b.link2, b.button2, 'ah-btn')}</div>`,
    courses: (b) => heading(b) + (data.courses?.length
      ? `<div class="ah-cards">${data.courses.map((x) => `<a class="ah-card ah-course t5" href="/academy/entrar">${x.cover ? `<img src="${esc(x.cover)}" alt="" loading="lazy">` : icon('book-open')}<b>${esc(x.title)}</b><p>${esc(x.description || '')}</p></a>`).join('')}</div>`
      : '<p class="ah-sub">Os primeiros cursos estão chegando.</p>'),
  };
  const anchor = { como: 'como', cursos: 'cursos' };
  const blocks = cfg.blocks.map((b, i) => (b.on ? `<section ${anchor[b.id] ? `id="${anchor[b.id]}"` : ''} data-block="${esc(b.id)}" data-anim="${b.anim === 'auto' ? cfg.animation.entrance : b.anim}"
    class="ah-block rv ${HOME_WIDTH[b.pc.width]} al-${b.pc.align} m-al-${b.cel.align} cols-${b.pc.cols} mcols-${b.cel.cols} ${b.cel.on ? '' : 'cel-off'}"
    style="--od:${i};--om:${cfg.mobile_order.indexOf(b.id)}">${body[b.type](b)}</section>` : '')).join('');
  const bg = cfg.background === 'imagem' && src(cfg.background_image) ? `background-image:url('${esc(src(cfg.background_image))}')` : '';
  const hex = cfg.theme.button.slice(1);
  const light = (parseInt(hex.slice(0, 2), 16) * 299 + parseInt(hex.slice(2, 4), 16) * 587 + parseInt(hex.slice(4), 16) * 114) / 1000 > 140;
  const vars = Object.entries(cfg.theme).map(([k, v]) => `--h-${k}:${v}`).join(';');
  el.innerHTML = `<div class="ah bg-${cfg.background} sp-${cfg.animation.speed} ${cfg.animation.float ? 'floating' : ''}" data-tilt="${cfg.animation.tilt}" style="${vars};--h-on-button:${light ? '#0a0f1a' : '#ffffff'}">
    <div class="ah-bg" style="${bg}"></div>
    <div class="ah-page">
      ${cfg.notice.on && cfg.notice.text ? `<div class="ah-notice">${icon('megaphone')}<span>${esc(cfg.notice.text)}</span>${a(cfg.notice.link, 'Saiba mais', '')}</div>` : ''}
      <nav class="pubnav">${brand}<a class="ah-btn" href="/academy/entrar">${icon('log-in')}Entrar</a></nav>
      <div class="ah-grid">${blocks}</div>
      ${footer}
    </div></div>`;
  icons();
  const io = new IntersectionObserver((list) => list.forEach((x) => { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } }), { rootMargin: '0px 0px -30px' });
  $$('.rv', el).forEach((x) => io.observe(x));
}
