/* Player próprio. O progresso é enviado ao servidor, que decide o que conta. */
'use strict';
function mountPlayer(host, { lesson, state, preview, prev, next, onEnded }) {
  const sources = [{ label: 'Original', src: lesson.video }, ...lesson.variants].filter((s) => s.src);
  const btn = (a, ic, label, extra = '') => `<button type="button" data-p="${a}" aria-label="${label}" title="${label}" ${extra}>${icon(ic)}</button>`;
  host.innerHTML = `<div class="player" tabindex="0">
    <video playsinline preload="metadata" src="${esc(sources[0].src)}">${lesson.subtitles.map((t) => `<track kind="subtitles" label="${esc(t.label)}" srclang="${esc(t.lang)}" src="${esc(t.src)}">`).join('')}</video>
    <div class="ctrl">
      <input class="seek" type="range" min="0" max="1000" value="0" aria-label="Posição do vídeo">
      ${btn('prev', 'skip-back', 'Aula anterior', prev ? '' : 'disabled')}${btn('play', 'play', 'Reproduzir ou pausar')}${btn('next', 'skip-forward', 'Próxima aula', next ? '' : 'disabled')}
      ${btn('mute', 'volume-2', 'Ligar ou desligar o som')}<input class="vol" type="range" min="0" max="1" step="0.05" value="1" aria-label="Volume">
      <span class="time">00:00 / 00:00</span>
      <select data-s="speed" aria-label="Velocidade">${[0.75, 1, 1.25, 1.5, 1.75, 2].map((v) => `<option value="${v}" ${v === PREFS.speed ? 'selected' : ''}>${v}x</option>`).join('')}</select>
      ${sources.length > 1 ? `<select data-s="quality" aria-label="Qualidade">${sources.map((s, i) => `<option value="${i}">${esc(s.label)}</option>`).join('')}</select>` : ''}
      ${lesson.subtitles.length ? `<select data-s="subs" aria-label="Legendas"><option value="-1">Sem legenda</option>${lesson.subtitles.map((t, i) => `<option value="${i}">${esc(t.label)}</option>`).join('')}</select>` : ''}
      ${btn('full', 'maximize', 'Tela cheia')}
    </div></div>`;
  const box = $('.player', host); const video = $('video', box); const seek = $('.seek', box); const time = $('.time', box);
  let last = 0; let dead = false; let resume = state.completed ? 0 : state.position;

  const send = async (force) => {
    if (preview || (!force && Date.now() - last < 10000) || !video.readyState) return;
    last = Date.now();
    try { await api(`/lessons/${lesson.id}/progress`, { method: 'POST', body: { position: Math.floor(video.currentTime) } }); } catch {}
  };
  const setIcon = (a, ic) => { const b = $(`[data-p="${a}"]`, box); b.innerHTML = icon(ic); icons(); };
  const toggle = () => (video.paused ? video.play().catch(() => toast('Não foi possível reproduzir este vídeo.', true)) : video.pause());
  const full = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (box.requestFullscreen) box.requestFullscreen().catch(() => {});
    else video.webkitEnterFullscreen?.(); // iPhone
  };
  video.addEventListener('loadedmetadata', () => {
    if (resume > 0 && resume < video.duration - 5) video.currentTime = resume;
    time.textContent = `${fmtTime(video.currentTime)} / ${fmtTime(video.duration)}`;
  });
  video.addEventListener('play', () => { setIcon('play', 'pause'); last = 0; send(true); });
  video.addEventListener('pause', () => { setIcon('play', 'play'); send(true); });
  video.addEventListener('timeupdate', () => {
    if (video.duration) seek.value = String(Math.round((video.currentTime / video.duration) * 1000));
    time.textContent = `${fmtTime(video.currentTime)} / ${fmtTime(video.duration)}`;
    if (!video.paused) send(false);
  });
  video.playbackRate = video.defaultPlaybackRate = PREFS.speed;
  video.addEventListener('ended', async () => { await send(true); if (!dead) onEnded?.(); });
  video.addEventListener('error', () => toast('Este vídeo não pôde ser carregado. Atualize a página.', true));
  video.addEventListener('click', toggle);
  seek.addEventListener('input', () => { if (video.duration) video.currentTime = (seek.value / 1000) * video.duration; });
  $('.vol', box).addEventListener('input', (e) => { video.volume = Number(e.target.value); video.muted = false; });
  video.addEventListener('volumechange', () => setIcon('mute', video.muted || !video.volume ? 'volume-x' : 'volume-2'));
  box.addEventListener('change', (e) => {
    const kind = e.target.dataset.s;
    if (kind === 'speed') video.playbackRate = Number(e.target.value);
    if (kind === 'subs') [...video.textTracks].forEach((t, i) => { t.mode = String(i) === e.target.value ? 'showing' : 'disabled'; });
    if (kind === 'quality') {
      const playing = !video.paused; resume = video.currentTime; const rate = video.playbackRate;
      video.src = sources[e.target.value].src; video.load(); video.playbackRate = rate;
      if (playing) video.play().catch(() => {});
    }
  });
  box.addEventListener('click', (e) => {
    const a = e.target.closest('[data-p]')?.dataset.p;
    if (a === 'play') toggle();
    if (a === 'mute') video.muted = !video.muted;
    if (a === 'full') full();
    if (a === 'prev' && prev) location.hash = `aula/${prev}`;
    if (a === 'next' && next) location.hash = `aula/${next}`;
  });
  box.addEventListener('keydown', (e) => {
    if (e.target.matches('input,select')) return;
    const keys = { ' ': toggle, k: toggle, f: full, m: () => { video.muted = !video.muted; }, ArrowRight: () => { video.currentTime += 5; }, ArrowLeft: () => { video.currentTime -= 5; } };
    if (keys[e.key]) { e.preventDefault(); keys[e.key](); }
  });
  const hidden = () => { if (document.hidden) send(true); };
  document.addEventListener('visibilitychange', hidden);
  return () => { if (!video.paused) send(true); dead = true; video.pause(); video.removeAttribute('src'); video.load(); document.removeEventListener('visibilitychange', hidden); };
}
