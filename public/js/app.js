// Arcade shell: lobby + hash router that mounts one game at a time.
import { getBest, submitScore } from './scores.js';
import { isMuted, setMuted, beep } from './engine.js';
import snake from './games/snake.js';
import pong from './games/pong.js';
import breakout from './games/breakout.js';
import memory from './games/memory.js';
import tictactoe from './games/tictactoe.js';
import dungeon from './games/dungeon/index.js';
import blaster from './games/blaster.js';
import stacker from './games/stacker.js';
import firefly from './games/firefly.js';
import moles from './games/moles.js';
import rarefind from './games/rarefind.js';

// To add a game: create a module in js/games/ and add it to this list.
const GAMES = [rarefind, blaster, stacker, firefly, moles, snake, breakout, pong, memory, tictactoe, dungeon];

const app = document.getElementById('app');
const nav = document.getElementById('nav');
let cleanup = null;

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of children) node.append(c);
  return node;
}

function renderLobby() {
  nav.replaceChildren();
  document.title = 'Pixel Arcade';
  const grid = el('div', { class: 'grid' });
  for (const g of GAMES) {
    const best = getBest(g.id);
    grid.append(
      el('a', { class: 'card', href: `#/play/${g.id}` },
        el('span', { class: 'icon' }, g.icon),
        el('h2', {}, g.title),
        el('p', {}, g.description),
        el('span', { class: 'best' }, best === null ? 'Not played yet' : `Best: ${best}`),
      ),
    );
  }
  app.replaceChildren(
    el('div', { class: 'lobby' },
      el('section', { class: 'hero' },
        el('h1', {}, 'Pick a game'),
        el('p', {}, 'Quick, classic-style games that run right in your browser. High scores are saved on this device.'),
      ),
      grid,
    ),
  );
}

function renderGame(game) {
  document.title = `${game.title} · Pixel Arcade`;
  const mute = el('button', { class: 'mute', 'aria-label': 'Sound on/off' });
  const showMute = () => { mute.textContent = isMuted() ? '🔇' : '🔊'; };
  mute.addEventListener('click', () => { setMuted(!isMuted()); showMute(); });
  showMute();
  nav.replaceChildren(mute, el('a', { href: '#/' }, '← All games'));

  const stats = el('div', { class: 'stats' });
  const statEls = {};
  const bestEl = el('span', { class: 'stat' });
  const updateBest = () => {
    const b = getBest(game.id);
    bestEl.innerHTML = `Best: <b>${b === null ? '—' : b}</b>`;
  };
  updateBest();
  stats.append(bestEl);

  const stage = el('div', { class: 'stage' });
  const overlay = el('div', { class: 'overlay', hidden: '' });
  const help = el('p', { class: 'help', html: game.help || '' });

  app.replaceChildren(
    el('div', { class: 'game-page' },
      el('div', { class: 'game-header' }, el('h1', {}, `${game.icon} ${game.title}`), stats),
      stage,
      help,
    ),
  );

  // The API each game receives.
  const api = {
    setStat(name, value) {
      if (!statEls[name]) {
        statEls[name] = el('span', { class: 'stat' });
        stats.insertBefore(statEls[name], bestEl);
      }
      statEls[name].innerHTML = `${name}: <b>${value}</b>`;
    },
    /** Record a score; returns true if it's a new personal best. */
    submitScore(score) {
      const isBest = submitScore(game.id, score, game.lowerIsBetter);
      updateBest();
      return isBest;
    },
    showOverlay({ title, text = '', button = 'Play', onClick }) {
      overlay.replaceChildren(
        el('h2', {}, title),
        text ? el('p', {}, text) : '',
        el('button', { class: 'btn', onclick: () => { api.hideOverlay(); onClick && onClick(); } }, button),
      );
      overlay.hidden = false;
      overlay.querySelector('button').focus();
    },
    hideOverlay() { overlay.hidden = true; },
    getBest() { return getBest(game.id); },
    /**
     * Standard game-over screen: saves the score, shows it big, and either
     * celebrates a new best or shows how close you came to it.
     */
    gameOver({ title = 'Game over', score, label = 'Score', note = '', button = 'Play again', onClick }) {
      const prev = getBest(game.id);
      const isBest = api.submitScore(score);
      let line = '';
      if (isBest && prev !== null) line = `🏆 New best! (old best: ${prev})`;
      else if (isBest) line = '🏆 First score on the board!';
      else if (prev !== null) {
        const gap = Math.abs(prev - score);
        line = gap === 0 ? `Tied your best: ${prev}!` : `Best: ${prev} · ${gap} away from beating it`;
      }
      overlay.replaceChildren(
        el('h2', {}, title),
        el('div', { class: 'go-score' }, el('small', {}, label), String(score)),
        line ? el('p', { class: isBest ? 'go-best new' : 'go-best' }, line) : '',
        note ? el('p', {}, note) : '',
        el('button', { class: 'btn', onclick: () => { api.hideOverlay(); onClick && onClick(); } }, button),
      );
      overlay.hidden = false;
      overlay.querySelector('button').focus();
      if (isBest && prev !== null) [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.14, { type: 'triangle', delay: i * 0.09 }));
      return isBest;
    },
  };

  const gameRoot = el('div');
  const frame = el('div', { class: 'frame' }, gameRoot, overlay);
  stage.append(frame);
  if (game.immersive) document.body.classList.add('immersive');
  const unmount = game.mount(gameRoot, api);

  // Scale canvas games to the largest size that fits the screen (no scrolling).
  const canvas = gameRoot.querySelector('canvas.game');
  let observer = null;
  if (canvas) {
    const w = +canvas.dataset.w, h = +canvas.dataset.h;
    const fit = () => {
      const border = 4;
      const scale = Math.min((stage.clientWidth - border) / w, (stage.clientHeight - border) / h, +canvas.dataset.maxScale || 1.6);
      if (scale <= 0) return;
      canvas.style.width = `${Math.floor(w * scale)}px`;
      canvas.style.height = `${Math.floor(h * scale)}px`;
    };
    observer = new ResizeObserver(fit);
    observer.observe(stage);
    fit();
  } else {
    frame.classList.add('dom');
  }

  cleanup = () => {
    document.body.classList.remove('immersive');
    if (observer) observer.disconnect();
    if (unmount) unmount();
  };
}

function route() {
  if (cleanup) { cleanup(); cleanup = null; }
  const match = location.hash.match(/^#\/play\/([\w-]+)/);
  const game = match && GAMES.find((g) => g.id === match[1]);
  if (game) renderGame(game);
  else renderLobby();
}

// App-like feel: block pinch-zoom, double-tap zoom and page dragging.
// Only elements marked .lobby may scroll (and only if the screen is too small).
const noDefault = (e) => e.preventDefault();
document.addEventListener('gesturestart', noDefault);
document.addEventListener('gesturechange', noDefault);
document.addEventListener('dblclick', noDefault);
document.addEventListener('touchmove', (e) => {
  if (e.touches.length > 1 || !e.target.closest('.lobby, .scroll-y')) e.preventDefault();
}, { passive: false });
document.addEventListener('contextmenu', (e) => {
  if (e.target.closest('.game-page')) e.preventDefault();
});

window.addEventListener('hashchange', route);
route();
