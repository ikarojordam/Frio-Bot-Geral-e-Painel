'use strict';
/* Base das telas de atendimento: API, menu, janelas, avisos e navegação sem recarregar. */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (c) => (Number(c || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const when = (d) => (d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');

const ICONS = {
  back: 'M15 18l-6-6 6-6', next: 'M9 18l6-6-6-6', plus: 'M12 5v14M5 12h14', check: 'M20 6L9 17l-5-5', x: 'M18 6L6 18M6 6l12 12',
  chat: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z', inbox: 'M3 12h5l2 3h4l2-3h5M3 12l3-8h12l3 8v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  wallet: 'M3 7a2 2 0 0 1 2-2h13v4M3 7v10a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2zM16 14h.01', send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z',
  clip: 'M21 11l-9 9a6 6 0 0 1-8.500-8.500l9-9a4 4 0 0 1 5.700 5.700l-9 9a2 2 0 0 1-2.800-2.800l8.500-8.500', down: 'M12 3v12m0 0l-5-5m5 5l5-5M4 21h16',
  help: 'M9 9a3 3 0 1 1 4 2.800c-.700.300-1 1-1 1.700M12 17h.01M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', alert: 'M12 9v4m0 4h.01M10.300 3.900L1.800 18a2 2 0 0 0 1.700 3h17a2 2 0 0 0 1.700-3L13.700 3.900a2 2 0 0 0-3.400 0z',
  dots: 'M5 12h.01M12 12h.01M19 12h.01', gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.400 15l1.600 1-2 3.500-1.800-.700a8 8 0 0 1-2 1.200L15 22H9l-.300-2a8 8 0 0 1-2-1.200l-1.800.700-2-3.500 1.600-1a8 8 0 0 1 0-6L3 8l2-3.500 1.800.700a8 8 0 0 1 2-1.200L9 2h6l.300 2a8 8 0 0 1 2 1.200l1.800-.700L21 8l-1.600 1a8 8 0 0 1 0 6z',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', star: 'M12 3l2.800 5.700 6.200.900-4.500 4.400 1 6.200-5.500-2.900-5.500 2.900 1-6.200L3 9.600l6.200-.900z',
};
const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[n] || ''}"/></svg>`;

let ME = null;
let ASSUNTOS = {};
let TEAM_ONLINE = false;
let cleanup = [];
let renderId = 0;
const onLeave = (fn) => cleanup.push(fn);
const every = (ms, fn) => {
  let stop = false, timer;
  const loop = async () => {
    if (stop) return;
    if (!document.hidden) await fn().catch(() => {});
    if (!stop) timer = setTimeout(loop, ms);
  };
  timer = setTimeout(loop, ms);
  onLeave(() => { stop = true; clearTimeout(timer); });
};

const cookie = (n) => decodeURIComponent((document.cookie.match(new RegExp(`(?:^|; )${n}=([^;]*)`)) || [])[1] || '');
async function api(path, { method = 'GET', body } = {}) {
  const send = () => fetch(path, {
    method, credentials: 'same-origin',
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(method !== 'GET' ? { 'x-csrf-token': cookie('frio_csrf') } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let r = await send();
  if (r.status === 403 && method !== 'GET') { await fetch('/api/auth/me', { credentials: 'same-origin' }); r = await send(); }
  if (r.status === 401) { location.replace(`/login?next=${encodeURIComponent(location.pathname)}`); await new Promise(() => {}); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok || data.ok === false) { const e = new Error(data.error || 'Sem resposta do servidor.'); e.status = r.status; e.code = data.code; throw e; }
  return data;
}

function toast(msg, bad) {
  let box = $('.toasts');
  if (!box) { box = document.createElement('div'); box.className = 'toasts'; document.body.append(box); }
  const t = document.createElement('div');
  t.className = `toast${bad ? ' bad' : ''}`;
  t.textContent = msg;
  box.append(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, 3500);
}
async function act(btn, fn) {
  if (btn) { btn.disabled = true; btn.classList.add('busy'); }
  try { return await fn(); } catch (e) { toast(e.message, true); return undefined; } finally { if (btn) { btn.disabled = false; btn.classList.remove('busy'); } }
}

/* janela por cima da tela */
function modal(html, onMount) {
  const last = document.activeElement;
  const el = document.createElement('div');
  el.className = 'overlay';
  el.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
  const close = () => { el.remove(); document.removeEventListener('keydown', key); last?.focus?.(); };
  const key = (e) => { if (e.key === 'Escape') close(); };
  el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', key);
  document.body.append(el);
  onMount?.($('.modal', el), close);
  $('input,select,textarea,button', el)?.focus();
  onLeave(close);
  return close;
}
function confirmar(titulo, texto, ok = 'Confirmar', perigo = false) {
  return new Promise((resolve) => {
    let done = false;
    const close = modal(`<h2>${esc(titulo)}</h2><p class="muted">${esc(texto)}</p><div class="row end"><button class="btn ghost" data-close>Cancelar</button><button class="btn ${perigo ? 'danger' : ''}" data-ok>${esc(ok)}</button></div>`,
      (m) => $('[data-ok]', m).onclick = () => { done = true; close(); resolve(true); });
    const obs = new MutationObserver(() => { if (!document.querySelector('.overlay') && !done) { obs.disconnect(); resolve(false); } });
    obs.observe(document.body, { childList: true });
  });
}

function qrSvg(text) {
  const q = window.qrcode(0, 'M');
  q.addData(text); q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
  return `<svg class="qr" viewBox="0 0 ${n + 8} ${n + 8}" role="img" aria-label="QR Code do Pix"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
const copiar = async (text, msg = 'Copiado.') => { try { await navigator.clipboard.writeText(text); toast(msg); } catch { toast('Não foi possível copiar.', true); } };
const empty = (ic, t, p = '', extra = '') => `<div class="empty">${icon(ic)}<h3>${esc(t)}</h3>${p ? `<p>${esc(p)}</p>` : ''}${extra}</div>`;
const STATUS = { aberto: 'Aberto', atendimento: 'Em atendimento', resolvido: 'Resolvido', fechado: 'Fechado', analise: 'Em análise', aprovado: 'A receber', recusado: 'Recusado', pago: 'Pago', pendente: 'Pendente', cancelado: 'Cancelado' };
const chip = (s) => `<span class="chip s-${esc(s)}">${STATUS[s] || esc(s)}</span>`;
const avatar = (url, nome, cls = '') => (url ? `<img class="avatar ${cls}" src="${esc(url)}" alt="">` : `<span class="avatar ${cls}">${esc((nome || '?').trim().charAt(0).toUpperCase())}</span>`);

/* ── rotas ── */
const ROUTES = [];
const route = (re, fn) => ROUTES.push([re, fn]);
function go(url, replace) { history[replace ? 'replaceState' : 'pushState']({}, '', url); render(); }

/* Menu por categoria de cargo. O servidor confere a permissão de novo em cada pedido. */
function menu() {
  const item = (href, ic, label) => `<a href="${href}" data-link>${icon(ic)}<span>${label}</span></a>`;
  const grupo = (titulo, itens) => `<h4>${titulo}</h4>${itens}`;
  let html = grupo('Membro', item('/ticket', 'chat', 'Meus tickets') + item('/ticket/novo', 'plus', 'Novo ticket'));
  if (ME.equipe) html += grupo('Funcionário', item('/equipe/tickets', 'inbox', 'Fila') + item('/salario', 'wallet', 'Meu salário'));
  if (ME.chefe) html += grupo('Administrativa', item('/pagar-funcionario', 'send', 'Pagamentos') + item('/equipe/logs', 'list', 'Atendimentos') + item('/equipe/respostas', 'copy', 'Respostas'));
  if (ME.dev) html += grupo('Dev e Dono', item('/dev/logs', 'list', 'Logs') + item('/dev/temas', 'star', 'Temas') + item('/dev/saude', 'check', 'Saúde') + item('/salario/configurar', 'gear', 'Salário'));
  return html;
}
function shell() {
  const voltar = `<a href="/app">${icon('back')}<span>Voltar ao Painel</span></a><a href="/academy/app">${icon('back')}<span>Voltar ao Academy</span></a>`;
  $('#root').innerHTML = `<div class="shell">
    <div class="backbar">${voltar}</div>
    <aside class="side">
      <a class="brand" href="/ticket" data-link><img src="/assets/logo.svg" alt="">Atendimento</a>
      <nav aria-label="Menu">${menu()}</nav>
      <div class="out">${voltar}</div>
    </aside>
    <main id="view" tabindex="-1"></main>
  </div>`;
}

async function render() {
  const id = ++renderId;
  cleanup.splice(0).forEach((fn) => fn());
  const path = location.pathname.replace(/\/+$/, '') || '/';
  const found = ROUTES.find(([re]) => re.test(path));
  const view = document.createElement('div');
  view.className = 'view';
  view.innerHTML = '<div class="skeleton"><i></i><i></i><i></i></div>';
  $('#view').replaceChildren(view);
  $$('.side nav a').forEach((a) => a.classList.toggle('on', a.getAttribute('href') === path));
  $('.side nav a.on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  window.scrollTo(0, 0);
  try {
    if (!found) throw new Error('Página não encontrada.');
    await found[1](view, path.match(found[0]).slice(1));
  } catch (e) {
    if (id === renderId) view.innerHTML = empty('alert', 'Não foi possível abrir', e.message, '<a class="btn" href="/ticket" data-link>Voltar</a>');
  }
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-link]');
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  e.preventDefault();
  go(a.getAttribute('href'));
});
addEventListener('popstate', render);
addEventListener('DOMContentLoaded', async () => {
  try {
    await api('/api/auth/me');
    const r = await api('/api/suporte/me');
    ME = r.me; ASSUNTOS = r.assuntos; TEAM_ONLINE = r.equipe_online;
  } catch (e) {
    $('#root').innerHTML = empty('alert', 'Atendimento indisponível', e.message, '<a class="btn" href="/app">Voltar ao painel</a>');
    return;
  }
  shell();
  render();
});
