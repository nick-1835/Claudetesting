// Shared helpers used by the games.

/** Create a canvas with a fixed logical size, sharp on high-DPI screens. */
export function createCanvas(width, height) {
  const canvas = document.createElement('canvas');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.dataset.w = width; // logical size; the app scales it to fit the screen
  canvas.dataset.h = height;
  canvas.className = 'game';
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  return { canvas, ctx, width, height };
}

/**
 * Fixed-timestep game loop. `update(dt)` runs at `hz` per second,
 * `render()` runs once per animation frame. Returns { start, stop, running }.
 */
export function createLoop(update, render, hz = 60) {
  const step = 1000 / hz;
  let acc = 0;
  let last = 0;
  let raf = 0;
  let running = false;

  function frame(now) {
    if (!running) return;
    acc += Math.min(now - last, 250);
    last = now;
    while (acc >= step) {
      update(step / 1000);
      acc -= step;
      if (!running) break;
    }
    render();
    raf = requestAnimationFrame(frame);
  }

  return {
    start() {
      if (running) return;
      running = true;
      last = performance.now();
      acc = 0;
      raf = requestAnimationFrame(frame);
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf);
    },
    get running() { return running; },
  };
}

/** Track which keys are held. Returns { isDown(key), dispose() }. */
export function trackKeys(onPress) {
  const down = new Set();
  const gameKeys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ']);
  const kd = (e) => {
    if (gameKeys.has(e.key)) e.preventDefault();
    if (!down.has(e.key) && onPress) onPress(e.key, e);
    down.add(e.key);
  };
  const ku = (e) => down.delete(e.key);
  const blur = () => down.clear();
  window.addEventListener('keydown', kd);
  window.addEventListener('keyup', ku);
  window.addEventListener('blur', blur);
  return {
    isDown: (k) => down.has(k),
    dispose() {
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('blur', blur);
    },
  };
}

/** Convert a pointer event to the canvas' logical coordinates. */
export function pointerPos(canvas, logicalW, logicalH, e) {
  const r = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - r.left) / r.width) * logicalW,
    y: ((e.clientY - r.top) / r.height) * logicalH,
  };
}

/** Detect swipe direction on an element. Calls onSwipe('up'|'down'|'left'|'right'). */
export function onSwipe(el, onSwipeDir) {
  let sx = 0, sy = 0, active = false;
  const start = (e) => { active = true; sx = e.clientX; sy = e.clientY; };
  const end = (e) => {
    if (!active) return;
    active = false;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;
    if (Math.abs(dx) > Math.abs(dy)) onSwipeDir(dx > 0 ? 'right' : 'left');
    else onSwipeDir(dy > 0 ? 'down' : 'up');
  };
  el.addEventListener('pointerdown', start);
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  return () => {
    el.removeEventListener('pointercancel', end);
    el.removeEventListener('pointerdown', start);
    el.removeEventListener('pointerup', end);
  };
}

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const randInt = (n) => Math.floor(Math.random() * n);

export function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// ---------- Sound effects (tiny synthesized beeps, no audio files) ----------

const MUTE_KEY = 'pixel-arcade:muted';
let audio = null;

export function isMuted() {
  try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; }
}

export function setMuted(on) {
  try { localStorage.setItem(MUTE_KEY, on ? '1' : '0'); } catch { /* ignore */ }
}

/**
 * Play a short tone. `slide` bends the pitch by that many Hz over the duration.
 * Browsers only allow sound after a tap/click, so call it from game input or later.
 */
export function beep(freq = 440, dur = 0.08, { type = 'square', vol = 0.05, slide = 0, delay = 0 } = {}) {
  if (isMuted()) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    const t = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  } catch {
    /* audio unavailable */
  }
}

/** A white-noise burst, for explosions and thuds. */
export function noise(dur = 0.2, vol = 0.08) {
  if (isMuted()) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const len = Math.floor(audio.sampleRate * dur);
    const buf = audio.createBuffer(1, len, audio.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = audio.createBufferSource();
    const gain = audio.createGain();
    gain.gain.value = vol;
    src.buffer = buf;
    src.connect(gain).connect(audio.destination);
    src.start();
  } catch {
    /* audio unavailable */
  }
}

/**
 * Drag anywhere on the screen (not just on the game canvas), so your thumb
 * never has to cover the action. Calls handler({ type, dx, dy, x, y, pointerType })
 * with type 'start' | 'move' | 'end'; dx/dy are screen pixels since the last event.
 * Taps on buttons, links and open overlays are ignored.
 */
export function dragAnywhere(handler) {
  let id = null, lx = 0, ly = 0;
  const skip = (e) => e.target.closest && e.target.closest('button, a, .overlay:not([hidden]), .topbar');
  const down = (e) => {
    if (id !== null || skip(e)) return;
    id = e.pointerId;
    lx = e.clientX; ly = e.clientY;
    handler({ type: 'start', dx: 0, dy: 0, x: lx, y: ly, pointerType: e.pointerType, target: e.target });
  };
  const move = (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - lx, dy = e.clientY - ly;
    lx = e.clientX; ly = e.clientY;
    handler({ type: 'move', dx, dy, x: lx, y: ly, pointerType: e.pointerType, target: e.target });
  };
  const up = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    handler({ type: 'end', dx: 0, dy: 0, x: e.clientX, y: e.clientY, pointerType: e.pointerType, target: e.target });
  };
  window.addEventListener('pointerdown', down);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  return () => {
    window.removeEventListener('pointerdown', down);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
  };
}
