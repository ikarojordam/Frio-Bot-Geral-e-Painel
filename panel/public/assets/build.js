/* Reconstrução da tela, tela interativa, rolagem dos bots e barra lateral */
(function () {
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var shell = document.getElementById('appShell');
  var small = matchMedia('(max-width:900px)').matches;
  var EASE = 'cubic-bezier(.16,1,.3,1)';
  function make(cls) { var e = document.createElement('div'); e.className = cls; e.setAttribute('aria-hidden', 'true'); document.body.appendChild(e); return e; }

  /* ── reconstrução ── cada peça chega de um lado; o contorno marca onde vai encaixar */
  function rebuild(selector, total) {
    if (reduce || !Element.prototype.animate) return;
    var els = [].filter.call(document.querySelectorAll(selector), function (el) {
      var r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    }).slice(0, 40);
    var rects = els.map(function (el) { return el.getBoundingClientRect(); });   // mede antes de mover
    var step = Math.min(90, total / Math.max(els.length, 1));
    els.forEach(function (el, i) {
      var r = rects[i], d = i * step, side = i % 4;
      el.setAttribute('data-rb', '');
      var from = 'translate(' + [-60, 0, 60, 0][side] + 'px,' + [0, 70, 0, -50][side] + 'px) rotate(' + [-7, 4, 7, -4][side] + 'deg) scale(.7)';
      el.animate([{ opacity: 0, transform: from }, { opacity: 1, transform: 'none' }], { duration: 700, delay: d + 150, easing: EASE, fill: 'backwards' });
      if (small && i > 14) return;
      var g = make('rb-ghost');
      g.style.cssText = 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px';
      g.animate([{ opacity: 0, transform: 'scale(1.08)' }, { opacity: 1, transform: 'none', offset: .35 }, { opacity: 0 }], { duration: 750, delay: d, easing: EASE }).onfinish = function () { g.remove(); };
    });
    var scan = make('rb-scan');
    scan.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(' + innerHeight + 'px)' }], { duration: total + 500, easing: 'ease-in-out' }).onfinish = function () { scan.remove(); };
  }
  if (!reduce) document.documentElement.classList.add('rb');

  if (!shell) {
    rebuild('.lp-nav-inner,.lp-ghost,.tema-especial,.lp-hero h1 span,.lp-lead,.lp-hero .lp-cta .btn,.lp-checks li,.lp-crystal,.lp-strip>div', 1300);
  } else {
    var SCREEN = '#appShell .topbar,#appShell .sidebar .nav-find,#appShell .sidebar .nav-group,#appShell .page.active>.page-head,#appShell .page.active>.p-hero,#appShell .page.active>.page-sub,#appShell .page.active>.card,#appShell .page.active .stats-grid>*,#appShell .page.active>.filters,#appShell .page.active>.page-head-sm,#appShell .page.active>.servers-grid>*,#appShell .page.active>.list,#appShell .page.active .dash-cols>*,.tabbar';
    var PAGE = SCREEN.split(',').filter(function (x) { return x.indexOf('.page.active') > -1; }).join(',');
    var first = true, timer;
    var go = function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        if (shell.classList.contains('hidden')) return;
        rebuild(first ? SCREEN : PAGE, first ? 1100 : 450); first = false;
      }, 40);
    };
    var mo = new MutationObserver(function (list) {
      if (list.some(function (m) {
        var was = m.oldValue || '';
        return m.target === shell ? /\bhidden\b/.test(was) && !shell.classList.contains('hidden') : !/\bactive\b/.test(was) && m.target.classList.contains('active');
      })) go();
    });
    var opt = { attributes: true, attributeFilter: ['class'], attributeOldValue: true };
    mo.observe(shell, opt); shell.querySelectorAll('.page').forEach(function (p) { mo.observe(p, opt); });
    sidebar();
  }

  /* ── tela interativa ── brilho segue o mouse, anel onde tocar */
  if (!reduce) {
    if (matchMedia('(hover:hover) and (pointer:fine)').matches) {
      var glow = make('fx-glow');
      addEventListener('pointermove', function (e) { glow.style.opacity = 1; glow.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)'; }, { passive: true });
      document.documentElement.addEventListener('pointerleave', function () { glow.style.opacity = 0; });
    }
    addEventListener('pointerdown', function (e) {
      if (e.target.closest && e.target.closest('input,select,textarea')) return;
      var ring = make('fx-ring'); ring.style.left = e.clientX + 'px'; ring.style.top = e.clientY + 'px';
      ring.animate([{ transform: 'scale(.5)', opacity: 1 }, { transform: 'scale(5)', opacity: 0 }], { duration: 600, easing: EASE }).onfinish = function () { ring.remove(); };
    }, { passive: true });
  }

  /* ── rolagem dos três bots ── */
  var cards = [].slice.call(document.querySelectorAll('.bot-card'));
  if (cards.length && !reduce) {
    var busy = false;
    var draw = function () {
      busy = false;
      var rects = cards.map(function (c) { return c.getBoundingClientRect(); });
      cards.forEach(function (c, i) {
        var next = rects[i + 1], cover = next ? Math.min(1, Math.max(0, 1 - (next.top - rects[i].top) / rects[i].height)) : 0;
        c.style.transform = 'scale(' + (1 - cover * .08) + ')';
        c.style.opacity = 1 - cover * .45;
        c.style.setProperty('--p', Math.min(1, Math.max(0, (innerHeight - rects[i].top) / innerHeight)).toFixed(3));
      });
    };
    addEventListener('scroll', function () { if (!busy) { busy = true; requestAnimationFrame(draw); } }, { passive: true });
    draw();
  }

  /* ── barra lateral: grupos que abrem e fecham, filtro, grupos sem permissão somem ── */
  function sidebar() {
    var side = document.getElementById('sidebar'), groups = [].slice.call(side.querySelectorAll('.nav-group')), find = document.getElementById('navFind');
    function read() { try { return JSON.parse(localStorage.getItem('frio_nav')) || []; } catch (e) { return []; } }
    var closed = read();
    function clean(t) { return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
    function update() {
      var q = clean(find.value.trim());
      groups.forEach(function (g) {
        var any = false;
        g.querySelectorAll('.nav-link').forEach(function (a) {
          a.classList.toggle('nomatch', !!q && clean(a.textContent + ' ' + g.querySelector('.nav-section').textContent).indexOf(q) < 0);
          if (!a.classList.contains('hidden') && !a.classList.contains('nomatch')) any = true;
        });
        var shut = !q && closed.indexOf(g.dataset.group) > -1 && !g.querySelector('.nav-link.active');
        g.classList.toggle('empty', !any); g.classList.toggle('closed', shut);
        g.querySelector('.nav-section').setAttribute('aria-expanded', String(!shut));
      });
    }
    side.addEventListener('click', function (e) {
      var b = e.target.closest('.nav-section'); if (!b) return;
      var g = b.parentNode, k = g.dataset.group, shut = !g.classList.contains('closed');
      closed = closed.filter(function (x) { return x !== k; }); if (shut) closed.push(k);
      try { localStorage.setItem('frio_nav', JSON.stringify(closed)); } catch (err) {}
      g.classList.toggle('closed', shut); b.setAttribute('aria-expanded', String(!shut));
    });
    find.addEventListener('input', update);
    var mo = new MutationObserver(update);
    side.querySelectorAll('.nav-link').forEach(function (a) { mo.observe(a, { attributes: true, attributeFilter: ['class'] }); });
    update();
  }
})();
