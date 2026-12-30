/* Página pública da Academy (e rodapé usado na validação). */
'use strict';
(async function home() {
  if (location.pathname.includes('conquista')) return;
  const root = $('#root');
  root.className = '';
  root.innerHTML = `<div class="pub">${skeleton(3)}</div>`;
  try {
    const d = await api('/public/home');
    document.body.style.background = d.home.theme.bg;
    renderHome(root, d.home, d, d.images);
    if (location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  } catch (e) {
    root.innerHTML = `<div class="pub">${empty('cloud-off', 'Não deu para carregar a página', e.message, '<a class="btn" href="/academy/entrar">Entrar</a>')}${footer}</div>`;
    icons();
  }
})();
window.addEventListener('load', icons);
