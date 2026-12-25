/* Nova interface: banner, atalhos, barra inferior e números animados. Usa a navegação já existente. */
(function () {
  var shell = document.getElementById('appShell'), dash = document.getElementById('page-dashboard');
  if (!shell || !dash) return;
  var natal = document.documentElement.classList.contains('natal');
  var h = new Date().getHours(), oi = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  var tree = '<svg class="deco" viewBox="0 0 120 150" aria-hidden="true"><path d="M60 14 88 56H74l26 38H82l28 40H10l28-40H20l26-38H32Z" fill="#1fae6c"/><rect x="52" y="134" width="16" height="16" fill="#7a4a2b"/><path d="M60 0l5 11 12 1-9 8 3 12-11-7-11 7 3-12-9-8 12-1Z" fill="#ffd76a"/><g fill="#ff5a67"><circle cx="50" cy="52" r="5"/><circle cx="76" cy="86" r="5"/><circle cx="38" cy="118" r="5"/></g><g fill="#ffd76a"><circle cx="66" cy="68" r="4"/><circle cx="44" cy="92" r="4"/><circle cx="82" cy="122" r="4"/></g></svg>';
  var hero = document.createElement('div');
  hero.className = 'p-hero';
  hero.innerHTML = '<h2>' + oi + (natal ? ', e um feliz Natal!' : '!') + '</h2><p>Seu Bot, Seu Controle. Escolha um sistema para começar.</p><div class="sys-grid">' +
    [['shield', 'Frio Security', 'Proteção do servidor'], ['ticket', 'Frio Tickets', 'Atendimento'], ['shopping-bag', 'Frio Sallers', 'Loja e vendas']].map(function (s) {
      return '<button type="button" class="sys-tile" data-nav-go="servers"><i data-lucide="' + s[0] + '"></i><span><b>' + s[1] + '</b><small>' + s[2] + '</small></span></button>';
    }).join('') + '</div>' + (natal ? tree : '');
  dash.querySelector('.page-head').after(hero);

  var bar = document.createElement('nav');
  bar.className = 'tabbar';
  bar.innerHTML = [['dashboard', 'layout-dashboard', 'Início'], ['servers', 'server', 'Servidores'], ['my-keys', 'key-round', 'Keys']].map(function (t) {
    return '<button type="button" class="tab" data-tab="' + t[0] + '"><i data-lucide="' + t[1] + '"></i>' + t[2] + '</button>';
  }).join('') + '<button type="button" class="tab" id="tabMenu"><i data-lucide="menu"></i>Menu</button>';
  shell.appendChild(bar);
  /* o painel já fecha o menu no toque fora; guarda o estado antes disso para o botão Menu não reabrir */
  var side = document.getElementById('sidebar'), wasOpen = false;
  ['pointerdown', 'touchstart'].forEach(function (ev) {
    window.addEventListener(ev, function (e) { if (e.type === 'pointerdown' && e.target.closest && e.target.closest('#tabMenu')) wasOpen = side.classList.contains('open'); }, true);
  });
  bar.addEventListener('click', function (e) {
    var b = e.target.closest('.tab'); if (!b) return;
    if (b.id === 'tabMenu') { if (!wasOpen) document.getElementById('btnBurger').click(); wasOpen = false; return; }
    var link = shell.querySelector('.nav-link[data-nav="' + b.dataset.tab + '"]'); if (link) link.click();
  });
  function sync() {
    var p = shell.querySelector('.page.active'); if (!p) return;
    bar.querySelectorAll('[data-tab]').forEach(function (b) { b.classList.toggle('on', p.id === 'page-' + b.dataset.tab); });
  }
  var mo = new MutationObserver(sync);
  shell.querySelectorAll('.page').forEach(function (p) { mo.observe(p, { attributes: true, attributeFilter: ['class'] }); });
  sync();

  /* contagem animada */
  var stats = document.getElementById('dashStats');
  if (stats && !matchMedia('(prefers-reduced-motion: reduce)').matches) new MutationObserver(function () {
    stats.querySelectorAll('.stat-value').forEach(function (v) {
      var txt = v.textContent.trim(), end = Number(txt.replace(/\./g, ''));
      if (v.dataset.done || !/^[\d.]+$/.test(txt) || !end) return;
      v.dataset.done = 1; var t0 = performance.now();
      (function step(t) { var k = Math.min(1, (t - t0) / 900); v.textContent = k < 1 ? Math.round(end * (1 - Math.pow(1 - k, 3))).toLocaleString('pt-BR') : txt; if (k < 1) requestAnimationFrame(step); })(t0);
    });
  }).observe(stats, { childList: true });
  if (window.lucide) window.lucide.createIcons();
})();
