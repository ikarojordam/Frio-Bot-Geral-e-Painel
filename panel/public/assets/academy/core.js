/* Utilidades das páginas da Academy. */
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (v, time) => (v ? new Date(v).toLocaleString('pt-BR', time ? { dateStyle: 'short', timeStyle: 'short' } : { dateStyle: 'short' }) : '—');
const fmtTime = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600); return `${h ? h + ':' : ''}${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const icon = (n) => `<i data-lucide="${n}"></i>`;
const icons = () => { try { window.lucide?.createIcons(); } catch {} };
const avatar = (url, name) => `<span class="avatar">${url ? `<img src="${esc(url)}" alt="">` : esc((name || '?').trim().charAt(0).toUpperCase())}</span>`;
const bar = (p) => `<div class="progress" role="progressbar" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100"><i style="width:${p}%"></i></div>`;
const badge = (text, kind = '') => `<span class="badge ${kind}">${esc(text)}</span>`;
const empty = (ic, title, text = '', action = '') => `<div class="empty">${icon(ic)}<h3>${esc(title)}</h3><p class="small">${esc(text)}</p>${action ? `<p style="margin-top:14px">${action}</p>` : ''}</div>`;
const skeleton = (n = 3) => Array.from({ length: n }, () => '<div class="skel"></div>').join('');

/* Preferências de aparência: aplicadas cedo (sem piscar) nas telas da conta. */
const DEFAULT_PREFS = { theme: 'frio', accent: '', motion: 'completas', tilt: 'leve', font: 'normal', density: 'confortavel', speed: 1, autonext: false, mute: [] };
let PREFS = { ...DEFAULT_PREFS };
function applyPrefs(p) {
  PREFS = { ...DEFAULT_PREFS, ...p };
  const root = document.documentElement;
  Object.assign(root.dataset, { theme: PREFS.theme, motion: PREFS.motion, tilt: PREFS.motion === 'desligadas' ? 'desligado' : PREFS.tilt, font: PREFS.font, density: PREFS.density });
  if (/^#[0-9a-f]{6}$/i.test(PREFS.accent)) root.style.setProperty('--accent', PREFS.accent); else root.style.removeProperty('--accent');
  root.classList.toggle('accented', !!PREFS.accent);
  try { localStorage.setItem('academy_prefs', JSON.stringify(PREFS)); } catch {}
}
if (/^\/academy\/(app|entrar)/.test(location.pathname)) { try { applyPrefs(JSON.parse(localStorage.getItem('academy_prefs') || '{}')); } catch {} }
const pickFile = (accept) => new Promise((resolve) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = () => resolve([...i.files]); i.oncancel = () => resolve([]); i.click(); });

async function api(path, { method = 'GET', body } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (method !== 'GET') headers['x-csrf-token'] = decodeURIComponent((document.cookie.match(/(?:^|;\s*)frio_csrf=([^;]*)/) || [])[1] || '');
  let res, data;
  try {
    res = await fetch('/api/academy' + path, { method, headers, credentials: 'include', body: body === undefined ? undefined : JSON.stringify(body) });
    data = await res.json();
  } catch { throw Object.assign(new Error('Sem conexão com o servidor. Tente de novo.'), { code: 'NET' }); }
  if (!res.ok || data.ok === false) throw Object.assign(new Error(data.error || 'Não foi possível concluir.'), { code: data.code, status: res.status });
  return data;
}

function toast(text, bad) {
  let box = $('.toasts');
  if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('role', 'status'); document.body.append(box); }
  const t = document.createElement('div'); t.className = 'toast' + (bad ? ' bad' : ''); t.textContent = text; box.append(t);
  setTimeout(() => t.remove(), bad ? 5200 : 3200);
}

/* Campo de formulário. f = {name,label,type,value,options:[[valor,texto]],hint,full,required,...} */
function field(f) {
  const v = f.value ?? '';
  const req = f.required ? 'required' : '';
  const full = f.full || ['textarea', 'checks', 'html'].includes(f.type) ? 'full' : '';
  if (f.type === 'html') return `<div class="full">${f.html}</div>`;
  if (f.type === 'checkbox') return `<label class="check ${full}"><input type="checkbox" name="${f.name}" ${f.value ? 'checked' : ''}><span>${esc(f.label)}${f.hint ? `<br><span class="hint">${esc(f.hint)}</span>` : ''}</span></label>`;
  if (f.type === 'checks') return `<fieldset class="${full}" style="border:0"><legend class="small soft">${esc(f.label)}</legend><div class="stack" style="gap:8px;margin-top:8px">${f.options.map(([k, t]) => `<label class="check"><input type="checkbox" data-group="${f.name}" value="${esc(k)}" ${(f.value || []).includes(k) ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('') || '<span class="hint">Nada para escolher ainda.</span>'}</div></fieldset>`;
  let input;
  if (f.type === 'textarea') input = `<textarea name="${f.name}" rows="${f.rows || 4}" ${req} maxlength="${f.max || 60000}">${esc(v)}</textarea>`;
  else if (f.type === 'select') input = `<select name="${f.name}" ${req}>${f.options.map(([k, t]) => `<option value="${esc(k)}" ${String(k) === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  else if (f.type === 'datetime') {
    const d = v ? new Date(v) : null;
    const local = d ? new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
    input = `<input type="datetime-local" name="${f.name}" value="${local}">`;
  } else input = `<input type="${f.type || 'text'}" name="${f.name}" value="${esc(v)}" ${req} ${f.min !== undefined ? `min="${f.min}"` : ''} ${f.max !== undefined ? `${f.type === 'number' ? 'max' : 'maxlength'}="${f.max}"` : ''} ${f.step ? `step="${f.step}"` : ''} ${f.accept ? `accept="${f.accept}"` : ''} ${f.auto ? `autocomplete="${f.auto}"` : ''}>`;
  return `<label class="field ${full}">${esc(f.label)}${input}${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ''}</label>`;
}
function values(form, fields) {
  const out = {};
  for (const f of fields) {
    if (f.type === 'html') continue;
    if (f.type === 'checks') { out[f.name] = $$(`[data-group="${f.name}"]:checked`, form).map((x) => x.value); continue; }
    const el = form.elements[f.name];
    if (f.type === 'checkbox') out[f.name] = el.checked;
    else if (f.type === 'datetime') out[f.name] = el.value ? new Date(el.value).toISOString() : '';
    else if (f.type === 'file') out[f.name] = el.files;
    else out[f.name] = el.value;
  }
  return out;
}

/* Janela com formulário. onSubmit pode lançar erro: a janela fica aberta e mostra o motivo. */
function modal({ title, text = '', fields = [], submit = 'Salvar', danger, onSubmit, html = '' }) {
  const prev = document.activeElement;
  const box = document.createElement('div');
  box.className = 'modal';
  box.innerHTML = `<form role="dialog" aria-modal="true" aria-label="${esc(title)}" novalidate><h2>${esc(title)}</h2>${text ? `<p class="soft small">${esc(text)}</p>` : ''}${html}<div class="grid2">${fields.map(field).join('')}</div><div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-close>${onSubmit ? 'Cancelar' : 'Fechar'}</button>${onSubmit ? `<button class="btn ${danger ? 'danger' : 'primary'}">${esc(submit)}</button>` : ''}</div></form>`;
  const close = () => { box.remove(); document.removeEventListener('keydown', key); prev?.focus?.(); };
  const key = (e) => { if (e.key === 'Escape' && box === $$('.modal').at(-1)) close(); };
  document.addEventListener('keydown', key);
  box.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  const form = $('form', box);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!onSubmit) return close();
    const invalid = $$('input,select,textarea', form).find((x) => !x.checkValidity());
    if (invalid) { invalid.reportValidity(); return; }
    const btn = $('button:not([type=button])', form); btn.disabled = true;
    try { if ((await onSubmit(values(form, fields), form)) !== false) close(); } catch (err) { toast(err.message, true); }
    btn.disabled = false;
  });
  document.body.append(box); icons();
  ($('input,select,textarea', form) || $('button', form))?.focus();
  return { box, form, close };
}

/* Cliques em [data-act="nome"] chamam actions.nome(elemento). */
function bind(root, actions) {
  root.onclick = async (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || !root.contains(el) || !actions[el.dataset.act]) return;
    e.preventDefault();
    if (el.disabled) return;
    el.disabled = true;
    try { await actions[el.dataset.act](el); } catch (err) { toast(err.message, true); }
    el.disabled = false;
  };
}

/* Texto da aula: títulos (#), listas (-), **negrito** e links https. Tudo é escapado antes. */
function markdown(text) {
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\bhttps:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);
  return String(text || '').replace(/\r/g, '').split(/\n{2,}/).map((block) => {
    const lines = block.split('\n').filter((l) => l.trim());
    if (!lines.length) return '';
    if (lines.every((l) => /^\s*[-•*]\s+/.test(l))) return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-•*]\s+/, ''))}</li>`).join('')}</ul>`;
    const h = lines[0].match(/^(#{1,3})\s+(.*)/);
    if (h) return `<h${h[1].length > 2 ? 3 : 2}>${inline(h[2])}</h${h[1].length > 2 ? 3 : 2}>${lines.length > 1 ? `<p>${lines.slice(1).map(inline).join('<br>')}</p>` : ''}`;
    return `<p>${lines.map(inline).join('<br>')}</p>`;
  }).join('');
}
