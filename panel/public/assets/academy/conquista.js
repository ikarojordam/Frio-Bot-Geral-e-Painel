/* Conquista Digital: imagem para baixar e página pública de validação. */
'use strict';
const loadImage = (src) => new Promise((resolve) => {
  if (!src) return resolve(null);
  const img = new Image(); img.crossOrigin = 'anonymous';
  img.onload = () => resolve(img); img.onerror = () => resolve(null); img.src = src;
});

async function drawAchievement(canvas, a, validateUrl) {
  const W = 1600; const H = 1130; canvas.width = W; canvas.height = H;
  const x = canvas.getContext('2d');
  try { await Promise.all(['650 60px Bricolage', '500 26px Geist'].map((f) => document.fonts.load(f))); } catch {}
  const bg = x.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#16264a'); bg.addColorStop(0.6, '#0b101b'); bg.addColorStop(1, '#07090f');
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  x.strokeStyle = '#3a4d74'; x.lineWidth = 2; x.strokeRect(36, 36, W - 72, H - 72);
  x.strokeStyle = '#202c47'; x.strokeRect(50, 50, W - 100, H - 100);
  const [logo, photo] = await Promise.all([loadImage('/assets/academy/logo.svg'), loadImage(a.avatar_url)]);
  const text = (value, px, py, font, color = '#e9edf4', align = 'center', max) => {
    x.font = font; x.fillStyle = color; x.textAlign = align; x.fillText(value, px, py, max);
  };
  if (logo) x.drawImage(logo, 96, 92, 76, 76);
  text('Frio Academy', 192, 142, '650 36px Bricolage, sans-serif', '#e9edf4', 'left');
  text('CONQUISTA DIGITAL', W - 96, 140, '600 24px Geist, sans-serif', '#9db4e0', 'right');
  x.save(); x.beginPath(); x.arc(W / 2, 318, 100, 0, Math.PI * 2); x.closePath(); x.fillStyle = '#1b2f57'; x.fill(); x.clip();
  if (photo) x.drawImage(photo, W / 2 - 100, 218, 200, 200);
  else text((a.student_name || '?').charAt(0).toUpperCase(), W / 2, 346, '650 84px Bricolage, sans-serif');
  x.restore();
  text(a.student_name, W / 2, 510, '650 68px Bricolage, sans-serif', '#fff', 'center', W - 200);
  text('concluiu o curso', W / 2, 564, '400 28px Geist, sans-serif', '#aab4c6');
  text(a.course_title, W / 2, 640, '650 48px Bricolage, sans-serif', '#c9d8f5', 'center', W - 200);
  const day = (v) => new Date(v).toLocaleDateString('pt-BR');
  [['Carga horária', `${Number(a.hours)} h`], ['Concluído em', day(a.completed_at)], ['Emitido em', day(a.issued_at)]].forEach(([k, v], i) => {
    const px = 250 + i * 250;
    text(k.toUpperCase(), px, 790, '600 18px Geist, sans-serif', '#77839a');
    text(v, px, 832, '600 32px Geist, sans-serif');
  });
  if (window.qrcode) {
    const qr = window.qrcode(0, 'M'); qr.addData(validateUrl); qr.make();
    const n = qr.getModuleCount(); const size = 220; const cell = size / n; const qx = W - 96 - size; const qy = 720;
    x.fillStyle = '#fff'; x.fillRect(qx - 14, qy - 14, size + 28, size + 28); x.fillStyle = '#000';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) x.fillRect(qx + c * cell, qy + r * cell, Math.ceil(cell), Math.ceil(cell));
  }
  text(`Identificador: ${a.code}`, 96, 965, '500 26px Geist, sans-serif', '#aab4c6', 'left');
  text('Conquista digital interna da Frio Academy. Não é certificado nem diploma oficial.', 96, 1020, '400 22px Geist, sans-serif', '#77839a', 'left');
}

(async function validation() {
  if (!location.pathname.includes('/conquista/')) return;
  const root = $('#root');
  const code = decodeURIComponent(location.pathname.split('/').filter(Boolean).pop() || '');
  let html;
  try {
    const { achievement: a } = await api('/public/achievement/' + encodeURIComponent(code));
    const valid = a.status === 'valid';
    html = `${badge(valid ? 'Conquista válida' : 'Conquista revogada', valid ? 'ok' : 'bad')}<h1>${esc(a.student_name)}</h1><div class="list">
      <div class="item"><span class="muted grow">Curso concluído</span><b>${esc(a.course_title)}</b></div>
      <div class="item"><span class="muted grow">Identificador</span><b>${esc(a.code)}</b></div>
      <div class="item"><span class="muted grow">Data de conclusão</span><b>${fmtDate(a.completed_at)}</b></div></div>
      <p class="small muted">Conquista digital interna, sem validade de certificado oficial.</p>`;
  } catch (e) { html = `${badge('Não encontrada', 'bad')}<h1>Conquista não encontrada</h1><p class="soft">${esc(e.message)} Confira o identificador ou leia o QR Code de novo.</p>`; }
  root.innerHTML = `<div class="card"><a class="brand" href="/academy"><img src="/assets/academy/logo.svg" alt="">Frio Academy</a>${html}<a class="btn" href="/academy">Conhecer a Academy</a></div>`;
  icons();
})();
