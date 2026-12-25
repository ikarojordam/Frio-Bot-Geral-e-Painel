/* Frio — efeitos + tema de Natal (liga sozinho de 1/dez a 6/jan) */
(function () {
  var d = new Date(), natal = d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6);
  var root = document.documentElement, body = document.body;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var small = matchMedia('(max-width:900px)').matches;
  var fine = matchMedia('(hover:hover) and (pointer:fine)').matches;
  function el(tag, cls, html, parent) { var e = document.createElement(tag); e.className = cls; if (html) e.innerHTML = html; if (parent) parent.appendChild(e); return e; }
  if (natal) root.classList.add('natal');

  /* barra de progresso da rolagem */
  var bar = el('div', 'fx-progress', '', body), tick = false;
  addEventListener('scroll', function () {
    if (tick) return; tick = true;
    requestAnimationFrame(function () { var max = root.scrollHeight - innerHeight; bar.style.transform = 'scaleX(' + (max > 0 ? scrollY / max : 0) + ')'; tick = false; });
  }, { passive: true });

  /* inclinação 3D nos cartões (só com mouse) */
  if (fine && !reduce) {
    var TILT = '.lp-card,.lp-tier,.lp-strip>div,.stat-card,.server-card,.sys-tile', last;
    document.addEventListener('pointermove', function (e) {
      var c = e.target.closest && e.target.closest(TILT);
      if (last && last !== c) last.style.transform = '';
      last = c; if (!c) return;
      var r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      c.style.transform = 'perspective(700px) rotateX(' + (-y * 8).toFixed(1) + 'deg) rotateY(' + (x * 10).toFixed(1) + 'deg) translateY(-5px)';
    }, { passive: true });
  }

  /* explosão de brilhos ao clicar nos botões */
  document.addEventListener('pointerdown', function (e) {
    if (reduce || !(e.target.closest && e.target.closest('.btn,.sys-tile,.tab'))) return;
    for (var i = 0; i < 10; i++) {
      var s = el('i', 'fx-spark', natal ? '❄' : '✦', body), a = i / 10 * 6.28;
      s.style.left = e.clientX + 'px'; s.style.top = e.clientY + 'px';
      s.style.setProperty('--x', Math.cos(a) * 60 + 'px'); s.style.setProperty('--y', Math.sin(a) * 60 + 'px');
      if (natal) s.style.color = ['#ff5a67', '#4be39a', '#ffd76a', '#e8f8ff'][i % 4];
      setTimeout(s.remove.bind(s), 750);
    }
  }, { passive: true });

  /* faixa correndo e variação da entrada ao rolar (página inicial) */
  var hero = document.querySelector('.lp-hero');
  if (hero) {
    var words = '<span>Frio Security</span><b></b><span>Frio Tickets</span><b></b><span>Frio Sallers</span><b></b>' + (natal ? '<span>Boas festas</span><b></b>' : '');
    var mq = el('div', 'fx-marquee', '<div>' + words + words + words + words + '</div>');
    mq.setAttribute('aria-hidden', 'true'); hero.after(mq);
    document.querySelectorAll('.reveal').forEach(function (r, i) { r.classList.add(['from-left', 'from-zoom', 'from-right'][i % 3]); });
  }
  if (!natal) return;

  /* luzes de Natal */
  var lights = el('div', 'xm-lights', '', body); lights.setAttribute('aria-hidden', 'true');
  var n = Math.ceil(innerWidth / 46);
  for (var i = 0; i < n; i++) el('i', '', '', lights).style.animationDelay = (i % 4) * -.5 + 's';

  /* gorro no logo */
  var HAT = '<svg viewBox="0 0 40 30"><path d="M5 23C8 8 20 1 30 8c3 2 5 6 6 11-4-4-7-4-8-2l2 7Z" fill="#e0283c"/><rect x="3" y="21" width="29" height="7" rx="3.5" fill="#fff"/><circle cx="35" cy="20" r="4.5" fill="#fff"/></svg>';
  document.querySelectorAll('.lp-brand img,.topbar-brand img').forEach(function (img) {
    var w = el('span', 'xm-logo'); img.parentNode.insertBefore(w, img); w.appendChild(img); el('span', 'xm-hat', HAT, w);
  });

  if (hero) {
    var h1 = hero.querySelector('h1');
    if (h1) h1.insertAdjacentHTML('beforebegin', '<p class="xm-badge">★ Especial de Natal</p>');
    var svg = hero.querySelector('.lp-crystal-svg');
    if (svg) svg.insertAdjacentHTML('beforeend', '<g class="xm-star"><path d="M200-34l9 24 26 2-20 17 7 25-22-14-22 14 7-25-20-17 26-2Z" fill="#ffd76a" stroke="#fff6cf" stroke-width="2"/></g>' +
      [[70, 150, '#e0283c'], [345, 200, '#1fae6c'], [55, 430, '#ffc23d'], [350, 455, '#e0283c']].map(function (b, i) {
        return '<g class="xm-ball b' + i + '"><path d="M' + b[0] + ' ' + (b[1] - 36) + 'v18" stroke="#ffd76a" stroke-width="2"/><circle cx="' + b[0] + '" cy="' + b[1] + '" r="18" fill="' + b[2] + '"/><circle cx="' + (b[0] - 6) + '" cy="' + (b[1] - 6) + '" r="5" fill="#fff" opacity=".55"/></g>';
      }).join(''));
    var sleigh = el('div', 'xm-sleigh', '<svg viewBox="0 0 220 60" fill="currentColor"><path d="M8 24h12l4 14h30l8-10v18H18Z"/><path d="M10 52h54q8 0 8-8" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="36" cy="18" r="8"/><path d="M62 34Q90 26 104 32" fill="none" stroke="currentColor" stroke-width="1.5"/><g id="rd"><ellipse cx="122" cy="34" rx="17" ry="8"/><path d="M134 32l8-14 9 3-10 14M112 38l-8 14M118 40l-2 14M130 40l10 12M134 38l14 8M142 18l-4-12M145 18l6-12M140 11l-7-2M149 10l7 1" stroke="currentColor" stroke-width="3" fill="none"/></g><use href="#rd" x="56" y="-6"/></svg>', hero);
    sleigh.setAttribute('aria-hidden', 'true');
  }

  /* neve na frente: poucos flocos, 30 qps, um único loop */
  if (reduce) return;
  var cv = el('canvas', 'xm-snow', '', body), ctx = cv.getContext('2d'), W = 0, H = 0, raf = 0, prev = 0, flakes = [];
  cv.setAttribute('aria-hidden', 'true');
  var isApp = !!document.getElementById('appShell');
  function size() { if (innerWidth === W && small) return; W = cv.width = innerWidth; H = cv.height = innerHeight; }
  size(); addEventListener('resize', size);
  for (var k = 0, total = small ? 24 : isApp ? 36 : 75; k < total; k++) flakes.push({ x: Math.random(), y: Math.random(), r: Math.random() * 2.4 + 1, p: Math.random() * 6 });
  function frame(t) {
    raf = requestAnimationFrame(frame);
    if (t - prev < 33) return;
    var dt = Math.min(t - prev, 100); prev = t; ctx.clearRect(0, 0, W, H); ctx.fillStyle = '#fff';
    flakes.forEach(function (f) {
      f.y += dt * f.r * .000018; if (f.y > 1.02) { f.y = -.02; f.x = Math.random(); }
      ctx.globalAlpha = .25 + f.r / 6;
      ctx.beginPath(); ctx.arc(f.x * W + Math.sin(t / 1400 + f.p) * 18, f.y * H, f.r, 0, 6.29); ctx.fill();
    });
  }
  raf = requestAnimationFrame(frame);
  document.addEventListener('visibilitychange', function () { cancelAnimationFrame(raf); if (!document.hidden) raf = requestAnimationFrame(frame); });
})();
