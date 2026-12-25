/* Entrada animada de cada elemento, inclusive o que o painel carrega depois. Sem JS, nada fica escondido. */
(function () {
  document.addEventListener('visibilitychange', function () { document.documentElement.classList.toggle('off', document.hidden); });
  if (!('IntersectionObserver' in window) || !Element.prototype.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var SEL = '.field,.auth-step,.auth-feats>*,.auth-divider,.auth-card .btn,.list-item,.activity-item,.notif-item,.table-wrap tbody tr,' +
    '.chart-card,#appShell .card,.filters>*,.page-head-sm,.page-sub,.page-head-actions .btn,.vf-card>*,.legal-section,.legal-toc-inner,.legal-hero>*,' +
    '.lp-head>*,.lp-faq details,.lp-footer-col,.lp-cta-box>*,.lp-win-side b,.lp-win-stats>div,.lp-win-rows>div,.lp-mini-bars i,.lp-log>div,.nf>*';
  var seen = new WeakSet(), queue = [], waiting = false;
  function play() {
    waiting = false;
    queue.splice(0).forEach(function (el, i) {
      var side = el.matches('.list-item,.activity-item,.notif-item,tr,.legal-toc-inner');
      el.animate([{ opacity: 0, transform: side ? 'translateX(-28px)' : 'translateY(28px) scale(.96)' }, { opacity: 1, transform: 'none' }],
        { duration: 650, delay: Math.min(i, 12) * 55, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' });
    });
  }
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); queue.push(e.target); } });
    if (queue.length && !waiting) { waiting = true; requestAnimationFrame(play); }
  });
  function watch(root) {
    var list = root.querySelectorAll ? Array.prototype.slice.call(root.querySelectorAll(SEL)) : [];
    if (root.matches && root.matches(SEL)) list.unshift(root);
    list.forEach(function (el) { if (!seen.has(el) && !el.closest('[data-rb]')) { seen.add(el); io.observe(el); } });
  }
  watch(document.body);
  new MutationObserver(function (ms) {
    ms.forEach(function (m) { m.addedNodes.forEach(function (n) { if (n.nodeType === 1) watch(n); }); });
  }).observe(document.body, { childList: true, subtree: true });
})();
