/* Frio FX: neve lenta, spotlight nos cartões, reveal. Sem dependências. */
(function () {
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var isApp = document.body.classList.contains('app-body') || !!document.getElementById('app');

  // ── Aurora ──
  var cv = document.createElement('canvas');
  cv.id = 'fxAurora'; cv.setAttribute('aria-hidden', 'true');
  document.body.insertBefore(cv, document.body.firstChild);
  var ctx = cv.getContext('2d'), W = 0, H = 0, dpr = Math.min(window.devicePixelRatio || 1, 1.5), t0 = performance.now();
  var dots = [], lowPower = (navigator.hardwareConcurrency || 4) <= 2 || (window.matchMedia && matchMedia('(max-width:700px)').matches);
  var lastT = 0, frameGap = isApp || lowPower ? 1000 / 24 : 1000 / 40;   // app/aparelho fraco: menos quadros
  function size() {
    W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr;
    cv.style.width = W + 'px'; cv.style.height = H + 'px'; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var n = Math.round(Math.min(isApp || lowPower ? 36 : 90, W * H / 16000)); dots = [];
    for (var i = 0; i < n; i++) dots.push({ x: Math.random(), y: Math.random(), r: Math.random() * 1.7 + .5, s: Math.random() * .6 + .2, p: Math.random() * 6.28 });
  }
  function frame(now) {
    if (!reduce && now - lastT < frameGap) { requestAnimationFrame(frame); return; }
    lastT = now;
    var t = now - t0; ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(214,240,255,1)';
    dots.forEach(function (d) {
      var depth = d.r / 1.7;                           // flocos maiores caem mais rápido e brilham mais
      var y = ((d.y + t * 0.000012 * (0.4 + depth * 1.6) * d.s * 4) % 1) * H;
      var x = ((d.x + Math.sin(t * 0.0004 * d.s + d.p) * 0.015) % 1) * W;
      ctx.globalAlpha = 0.12 + depth * 0.5;
      ctx.beginPath(); ctx.arc(x, y, d.r, 0, 6.28); ctx.fill();
    });
    ctx.globalAlpha = 1;
    if (!reduce && !document.hidden) requestAnimationFrame(frame);
  }
  size(); addEventListener('resize', size);
  if (reduce) frame(t0 + 4000); else requestAnimationFrame(frame);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !reduce) requestAnimationFrame(frame); });

  // ── Spotlight que segue o mouse nos cartões de vidro ──
  var SEL = '.card,.stat-card,.chart-card,.lp-card,.lp-tier,.lp-strip > div,.fx-glass,.auth-card,.auth-form-card,.lp-float';
  document.addEventListener('pointermove', function (e) {
    var el = e.target.closest && e.target.closest(SEL);
    if (!el) return;
    var r = el.getBoundingClientRect();
    el.style.setProperty('--mx', (e.clientX - r.left) + 'px');
    el.style.setProperty('--my', (e.clientY - r.top) + 'px');
  }, { passive: true });

  // ── Parallax leve no hero ──
  var hero = document.querySelector('.lp-hero');
  var cry = document.querySelector('.lp-crystal');
  if (hero && !reduce) {
    hero.addEventListener('pointermove', function (e) {
      var x = (e.clientX / innerWidth - .5), y = (e.clientY / innerHeight - .5);
      hero.style.setProperty('--px', (x * 16).toFixed(1) + 'px');
      hero.style.setProperty('--py', (y * 12).toFixed(1) + 'px');
    }, { passive: true });
  }
})();
