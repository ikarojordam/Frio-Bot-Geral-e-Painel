/* Temas: aplica o tema do dia em qualquer tela (cores, ícones, animações, enfeites). */
(function () {
  'use strict';
  var D = window.FrioDatas, I = window.FrioIcones, cfg = window.FRIO_TEMAS || {};
  var doc = document, html = doc.documentElement;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var academy = location.pathname.indexOf('/academy') === 0;
  function el(tag, cls, dentro) { var e = doc.createElement(tag); e.className = cls; e.setAttribute('aria-hidden', 'true'); if (dentro) dentro.appendChild(e); return e; }
  function pronto(fn) { if (doc.body) fn(); else doc.addEventListener('DOMContentLoaded', fn); }

  /* aviso global definido na Central do Site */
  if (cfg.aviso) pronto(function () {
    var chave = 'frio_aviso';
    try { if (sessionStorage.getItem(chave) === cfg.aviso) return; } catch (e) {}
    var caixa = doc.createElement('div'); caixa.className = 'tema-aviso'; caixa.setAttribute('role', 'status');
    var txt = doc.createElement('span'); txt.textContent = cfg.aviso;
    var x = doc.createElement('button'); x.type = 'button'; x.textContent = 'Fechar';
    x.onclick = function () { try { sessionStorage.setItem(chave, cfg.aviso); } catch (e) {} caixa.remove(); };
    caixa.appendChild(txt); caixa.appendChild(x); doc.body.appendChild(caixa);
  });

  /* pré-visualização: ?tema=natal vale só nesta aba; ?tema=sair volta ao normal */
  var previa = null;
  try {
    var pedido = new URLSearchParams(location.search).get('tema');
    if (pedido) { if (pedido === 'sair') sessionStorage.removeItem('frio_previa'); else sessionStorage.setItem('frio_previa', pedido); }
    previa = sessionStorage.getItem('frio_previa');
  } catch (e) {}
  var achado = previa && D.TEMAS.filter(function (t) { return t.id === previa; })[0];
  var tema = achado || D.ativo(cfg);
  window.FrioTema = tema;
  if (!tema) return;

  /* ── cores ── */
  var cor = academy ? tema.cor2 : tema.cor;
  function clara(hex) { var n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) > 150; }
  html.dataset.tema = tema.id;
  html.dataset.anim = tema.anim;
  var poe = function (k, v) { html.style.setProperty(k, v); };
  poe('--tema', cor);
  poe('--tema2', academy ? tema.cor : tema.cor2);
  poe('--tema-txt', clara(cor) ? '#0a0d14' : '#ffffff');
  /* quanto girar o azul original (200°) até o tom do tema */
  var v = parseInt(cor.slice(1), 16), r = (v >> 16) / 255, g = (v >> 8 & 255) / 255, b = (v & 255) / 255;
  var max = Math.max(r, g, b), dif = max - Math.min(r, g, b);
  var tom = !dif ? 0 : max === r ? 60 * (((g - b) / dif) % 6) : max === g ? 60 * ((b - r) / dif + 2) : 60 * ((r - g) / dif + 4);
  poe('--tema-giro', Math.round((tom - 200 + 540) % 360 - 180) + 'deg');
  poe('--tema-sat', max && dif / max < .35 ? '.25' : '1.15');
  var icone = function (nome) { return 'url("data:image/svg+xml,' + encodeURIComponent(I.svg(nome, 'm', '#000')) + '")'; };
  poe('--tema-icone', icone(tema.icones[0]));

  /* ── peças ── */
  var estreito = innerWidth < 900;
  var nome = function (i) { return tema.icones[i % tema.icones.length]; };
  function particulas() {
    if (reduce) return;
    var trabalho = /^\/(app|academy\/app|ticket|equipe|salario|pagar|central|dev)/.test(location.pathname);
    var caixa = el('div', trabalho ? 'tema-cena calma' : 'tema-cena', doc.body);
    var n = tema.anim === 'suave' ? (estreito ? 4 : 7) : trabalho ? (estreito ? 5 : 10) : estreito ? 9 : 20;
    for (var i = 0; i < n; i++) {
      var p = el('i', 'tema-p', caixa); p.innerHTML = I.svg(nome(i));
      p.style.cssText = '--x:' + ((i + Math.random()) * (100 / n)).toFixed(1) + 'vw;--y:' + (8 + Math.random() * 80).toFixed(0) + 'vh;--t:' + (10 + Math.random() * 12).toFixed(1) +
        's;--a:-' + (Math.random() * 20).toFixed(1) + 's;--s:' + (11 + Math.random() * (estreito ? 8 : 14)).toFixed(0) + 'px;--d:' + (Math.random() < .5 ? -1 : 1) + ';' + (i % 3 === 2 ? 'color:var(--tema2)' : '');
    }
  }
  /* varal no topo: luzes no Natal, bandeirinhas na Junina, ícones nas outras festas */
  function varal() {
    if (tema.anim === 'suave') return;
    var v = el('div', 'tema-varal', doc.body), n = Math.ceil(innerWidth / (estreito ? 52 : 64));
    for (var i = 0; i < n; i++) {
      var p = el('i', tema.id === 'natal' ? 'luz' : '', v);
      p.style.animationDelay = (i % 5) * -.4 + 's';
      if (tema.id !== 'natal') p.innerHTML = I.svg(tema.id === 'junina' ? 'bandeirinha' : nome(i));
    }
  }
  var GORRO = '<svg viewBox="0 0 40 30"><path d="M5 23C8 8 20 1 30 8c3 2 5 6 6 11-4-4-7-4-8-2l2 7Z" fill="#e0283c"/><rect x="3" y="21" width="29" height="7" rx="3.5" fill="#fff"/><circle cx="35" cy="20" r="4.5" fill="#fff"/></svg>';
  /* o tema também assina a marca */
  function marca() {
    doc.querySelectorAll('.lp-brand img,.topbar-brand img,.sidebar-brand img,.brand img,.side .brand svg').forEach(function (img) {
      if (img.parentNode.classList.contains('tema-marca')) return;
      var w = doc.createElement('span'); w.className = 'tema-marca'; img.parentNode.insertBefore(w, img); w.appendChild(img);
      el('span', tema.id === 'natal' ? 'gorro' : '', w).innerHTML = tema.id === 'natal' ? GORRO : I.svg(tema.icones[tema.icones.length - 1]);
    });
  }
  function selo() {
    var s = el('div', achado ? 'tema-selo previa' : 'tema-selo', doc.body); s.removeAttribute('aria-hidden');
    s.innerHTML = I.svg(nome(0)) + '<span></span>';
    s.lastChild.textContent = achado ? 'Pré-visualização: ' + tema.nome : tema.nome;
    if (achado) { var a = doc.createElement('a'); a.href = '?tema=sair'; a.textContent = 'Sair'; s.appendChild(a); }
    else setTimeout(function () { s.remove(); }, 7000);
  }
  var destaque = function () {
    var h1 = doc.querySelector('.lp-hero h1');
    if (!h1) return;
    var b = doc.createElement('p'); b.className = 'tema-especial'; b.innerHTML = I.svg(nome(0)) + '<span></span>';
    b.lastChild.textContent = 'Especial de ' + tema.nome; h1.parentNode.insertBefore(b, h1);
  };
  /* brilho ao clicar, com o ícone do tema */
  doc.addEventListener('pointerdown', function (e) {
    if (reduce || tema.anim === 'suave' || !(e.target.closest && e.target.closest('button,.btn,.sys-tile,.tab,a[data-link]'))) return;
    for (var i = 0; i < 8; i++) {
      var s = el('i', 'tema-clique', doc.body), a = i / 8 * 6.283;
      s.innerHTML = I.svg(nome(i));
      s.style.cssText = 'left:' + e.clientX + 'px;top:' + e.clientY + 'px;--x:' + (Math.cos(a) * 55).toFixed(0) + 'px;--y:' + (Math.sin(a) * 55).toFixed(0) + 'px';
      setTimeout(s.remove.bind(s), 750);
    }
  }, { passive: true });

  /* enfeites exclusivos do Natal na página inicial: estrela, bolas no cristal e trenó */
  function natalHome() {
    var hero = doc.querySelector('.lp-hero');
    if (!hero || tema.id !== 'natal') return;
    var svg = hero.querySelector('.lp-crystal-svg');
    if (svg) svg.insertAdjacentHTML('beforeend', '<g class="xm-star"><path d="M200-34l9 24 26 2-20 17 7 25-22-14-22 14 7-25-20-17 26-2Z" fill="#ffd76a" stroke="#fff6cf" stroke-width="2"/></g>' +
      [[70, 150, '#e0283c'], [345, 200, '#1fae6c'], [55, 430, '#ffc23d'], [350, 455, '#e0283c']].map(function (b, i) {
        return '<g class="xm-ball b' + i + '"><path d="M' + b[0] + ' ' + (b[1] - 36) + 'v18" stroke="#ffd76a" stroke-width="2"/><circle cx="' + b[0] + '" cy="' + b[1] + '" r="18" fill="' + b[2] + '"/><circle cx="' + (b[0] - 6) + '" cy="' + (b[1] - 6) + '" r="5" fill="#fff" opacity=".55"/></g>';
      }).join(''));
    var sleigh = el('div', 'xm-sleigh', hero); sleigh.innerHTML = '<svg viewBox="0 0 220 60" fill="currentColor"><path d="M8 24h12l4 14h30l8-10v18H18Z"/><path d="M10 52h54q8 0 8-8" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="36" cy="18" r="8"/><path d="M62 34Q90 26 104 32" fill="none" stroke="currentColor" stroke-width="1.5"/><g id="rd"><ellipse cx="122" cy="34" rx="17" ry="8"/><path d="M134 32l8-14 9 3-10 14M112 38l-8 14M118 40l-2 14M130 40l10 12M134 38l14 8M142 18l-4-12M145 18l6-12M140 11l-7-2M149 10l7 1" stroke="currentColor" stroke-width="3" fill="none"/></g><use href="#rd" x="56" y="-6"/></svg>';
    sleigh.setAttribute('aria-hidden', 'true');
  }

  pronto(function () {
    el('div', 'tema-faixa', doc.body);
    varal(); particulas(); selo(); destaque(); natalHome(); marca();
    /* telas montadas por script criam a marca depois */
    var t = 0, obs = new MutationObserver(function () { clearTimeout(t); t = setTimeout(marca, 120); });
    obs.observe(doc.body, { childList: true, subtree: true });
    setTimeout(function () { obs.disconnect(); }, 15000);
  });
})();
