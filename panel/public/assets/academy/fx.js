/* Inclinação 5D, brilho e profundidade. Vale para mouse e toque; respeita "reduzir movimento". */
'use strict';
(function fx() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const SEL = '.t5, .card.course, .card.stat';
  let el = null, frame = 0, last = null;
  const reset = () => {
    if (!el) return;
    el.classList.remove('tilting');
    ['--rx', '--ry', '--gx', '--gy', '--px', '--py'].forEach((v) => el.style.removeProperty(v));
    el = null;
  };
  const move = () => {
    frame = 0;
    const target = last.target.closest?.(SEL);
    if (target !== el) { reset(); el = target; }
    if (!el) return;
    const root = el.closest('[data-tilt]');
    const max = root?.dataset.tilt === 'desligado' ? 0 : root?.dataset.tilt === 'forte' ? 14 : 7;
    if (!max) return;
    const r = el.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (last.x - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (last.y - r.top) / r.height));
    el.style.setProperty('--rx', `${((0.5 - y) * max).toFixed(2)}deg`);
    el.style.setProperty('--ry', `${((x - 0.5) * max).toFixed(2)}deg`);
    el.style.setProperty('--px', `${((x - 0.5) * max).toFixed(1)}px`);
    el.style.setProperty('--py', `${((y - 0.5) * max).toFixed(1)}px`);
    el.style.setProperty('--gx', `${Math.round(x * 100)}%`);
    el.style.setProperty('--gy', `${Math.round(y * 100)}%`);
    el.classList.add('tilting');
  };
  const queue = (e) => { last = { target: e.target, x: e.clientX, y: e.clientY }; if (!frame) frame = requestAnimationFrame(move); };
  addEventListener('pointermove', queue, { passive: true });
  addEventListener('pointerdown', queue, { passive: true });
  const leave = (e) => { if (e.pointerType !== 'mouse' || !e.relatedTarget) { cancelAnimationFrame(frame); frame = 0; reset(); } };
  ['pointerup', 'pointercancel', 'pointerout'].forEach((t) => addEventListener(t, t === 'pointerout' ? (e) => { if (e.pointerType === 'mouse' && !e.relatedTarget) reset(); } : leave, { passive: true }));
})();
