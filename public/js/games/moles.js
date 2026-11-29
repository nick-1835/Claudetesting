import { createCanvas, createLoop, trackKeys, pointerPos, beep, noise } from '../engine.js';

const W = 330;
const H = 420;
const GAME_TIME = 45;
const HOLES = [];
for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) HOLES.push({ x: 60 + c * 105, y: 140 + r * 105 });
// Keyboard: the 3x3 block of keys under your left hand (or the number pad).
const KEYMAP = { q: 0, w: 1, e: 2, a: 3, s: 4, d: 5, z: 6, x: 7, c: 8, 7: 0, 8: 1, 9: 2, 4: 3, 5: 4, 6: 5, 1: 6, 2: 7, 3: 8 };

export default {
  id: 'moles',
  title: 'Mole Bop',
  icon: '🔨',
  description: 'Bop the moles before they duck back down. Gold moles are worth more — never hit a bomb!',
  help: '<span class="keys">Click the moles, or use <kbd>Q W E</kbd> / <kbd>A S D</kbd> / <kbd>Z X C</kbd>.</span><span class="touch">Tap the moles as they pop up.</span> Golden moles = 50, bombs = −30.',

  mount(root, api) {
    const { canvas, ctx } = createCanvas(W, H);
    root.append(canvas);

    let holes, score, streak, timeLeft, spawnT, state, time, popups, hits, shake;

    function reset() {
      holes = HOLES.map((h) => ({ ...h, kind: null, up: 0, life: 0, bonked: 0 }));
      score = 0;
      streak = 0;
      timeLeft = GAME_TIME;
      spawnT = 0.6;
      time = 0;
      popups = [];
      hits = [];
      shake = 0;
      api.setStat('Score', 0);
      api.setStat('Time', `${GAME_TIME}s`);
    }

    function spawn() {
      const free = holes.filter((h) => !h.kind);
      if (!free.length) return;
      const h = free[Math.floor(Math.random() * free.length)];
      const r = Math.random();
      const progress = 1 - timeLeft / GAME_TIME;
      h.kind = r < 0.1 ? 'gold' : r < 0.1 + 0.08 + progress * 0.1 ? 'bomb' : 'mole';
      h.life = (h.kind === 'gold' ? 0.7 : 1.15) - progress * 0.45;
      h.up = 0;
      h.bonked = 0;
    }

    function bop(i) {
      if (state !== 'playing') return;
      const h = holes[i];
      hits.push({ x: h.x, y: h.y - 10, life: 0.25 });
      if (!h.kind || h.bonked || h.up < 0.4) return;
      if (h.kind === 'bomb') {
        score = Math.max(0, score - 30);
        streak = 0;
        shake = 0.3;
        popups.push({ x: h.x, y: h.y - 40, text: '-30', color: '#ff6b5e', life: 1 });
        noise(0.35, 0.1);
        h.kind = null;
      } else {
        streak++;
        const bonus = Math.min(10, Math.floor(streak / 3) * 2);
        const pts = (h.kind === 'gold' ? 50 : 10) + bonus;
        score += pts;
        popups.push({ x: h.x, y: h.y - 40, text: `+${pts}`, color: h.kind === 'gold' ? '#ffe08a' : '#ffffff', life: 1 });
        h.bonked = 0.35;
        if (h.kind === 'gold') { beep(880, 0.08, { type: 'triangle' }); beep(1320, 0.14, { type: 'triangle', delay: 0.07 }); }
        else beep(300 + Math.min(streak, 12) * 30, 0.07, { type: 'square', vol: 0.04, slide: -120 });
      }
      api.setStat('Score', score);
    }

    function update(dt) {
      time += dt;
      for (const p of popups) { p.y -= 30 * dt; p.life -= dt; }
      popups = popups.filter((p) => p.life > 0);
      for (const h of hits) h.life -= dt;
      hits = hits.filter((h) => h.life > 0);
      if (shake > 0) shake -= dt;
      if (state !== 'playing') return;

      const before = Math.ceil(timeLeft);
      timeLeft -= dt;
      if (Math.ceil(timeLeft) !== before) {
        api.setStat('Time', `${Math.max(0, Math.ceil(timeLeft))}s`);
        if (timeLeft <= 5 && timeLeft > 0) beep(1000, 0.05, { type: 'sine', vol: 0.03 });
      }
      if (timeLeft <= 0) return finish();

      const progress = 1 - timeLeft / GAME_TIME;
      spawnT -= dt;
      if (spawnT <= 0) {
        spawn();
        if (progress > 0.5 && Math.random() < 0.4) spawn();
        spawnT = 0.75 - progress * 0.4;
      }

      for (const h of holes) {
        if (!h.kind) continue;
        if (h.bonked > 0) {
          h.bonked -= dt;
          if (h.bonked <= 0) h.kind = null;
          continue;
        }
        h.life -= dt;
        if (h.life > 0) h.up = Math.min(1, h.up + dt * 7);
        else {
          h.up -= dt * 6;
          if (h.up <= 0) {
            if (h.kind !== 'bomb') streak = 0; // a mole got away
            h.kind = null;
          }
        }
      }
    }

    function drawMole(h) {
      const lift = Math.max(0, h.up) * 42;
      const x = h.x, base = h.y;
      ctx.save();
      // Clip so the mole appears to come out of the hole.
      ctx.beginPath();
      ctx.rect(x - 40, base - 80, 80, 80);
      ctx.clip();
      const y = base + 12 - lift;
      if (h.kind === 'bomb') {
        ctx.fillStyle = '#1f1f2a';
        ctx.beginPath(); ctx.arc(x, y + 6, 20, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#3a3a4a';
        ctx.beginPath(); ctx.arc(x - 6, y, 6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#8a6a4a';
        ctx.fillRect(x + 8, y - 18, 4, 10);
        ctx.fillStyle = Math.sin(time * 30) > 0 ? '#ffd23f' : '#ff7a1c';
        ctx.beginPath(); ctx.arc(x + 10, y - 20, 4, 0, Math.PI * 2); ctx.fill();
      } else {
        const gold = h.kind === 'gold';
        ctx.fillStyle = gold ? '#f2c94c' : '#8a5a3a';
        ctx.beginPath(); ctx.ellipse(x, y + 10, 24, 30, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = gold ? '#fff3b0' : '#c89a72';
        ctx.beginPath(); ctx.ellipse(x, y + 16, 14, 16, 0, 0, Math.PI * 2); ctx.fill();
        // face
        if (h.bonked > 0) {
          ctx.strokeStyle = '#1a1020'; ctx.lineWidth = 2;
          for (const ex of [-8, 8]) { ctx.beginPath(); ctx.moveTo(x + ex - 3, y - 4); ctx.lineTo(x + ex + 3, y + 2); ctx.moveTo(x + ex + 3, y - 4); ctx.lineTo(x + ex - 3, y + 2); ctx.stroke(); }
          ctx.fillStyle = '#ffe08a';
          for (let i = 0; i < 3; i++) {
            const a = time * 6 + i * 2.1;
            ctx.beginPath(); ctx.arc(x + Math.cos(a) * 18, y - 22 + Math.sin(a) * 5, 3, 0, Math.PI * 2); ctx.fill();
          }
        } else {
          ctx.fillStyle = '#1a1020';
          ctx.beginPath(); ctx.arc(x - 8, y - 2, 3, 0, Math.PI * 2); ctx.arc(x + 8, y - 2, 3, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = '#f472b6';
        ctx.beginPath(); ctx.ellipse(x, y + 5, 5, 3.5, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.fillRect(x - 3, y + 9, 3, 4); ctx.fillRect(x + 1, y + 9, 3, 4);
        if (gold) {
          ctx.fillStyle = '#e8b84a';
          ctx.beginPath(); ctx.moveTo(x - 12, y - 18); ctx.lineTo(x - 8, y - 30); ctx.lineTo(x - 2, y - 22); ctx.lineTo(x + 3, y - 32);
          ctx.lineTo(x + 7, y - 22); ctx.lineTo(x + 12, y - 30); ctx.lineTo(x + 14, y - 18); ctx.closePath(); ctx.fill();
        }
      }
      ctx.restore();
    }

    function render() {
      ctx.save();
      if (shake > 0) ctx.translate((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#7cc36a');
      g.addColorStop(1, '#4e9a48');
      ctx.fillStyle = g;
      ctx.fillRect(-10, -10, W + 20, H + 20);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      for (let i = 0; i < 40; i++) ctx.fillRect((i * 97) % W, (i * 53) % H, 2, 6);

      for (const h of holes) {
        ctx.fillStyle = '#3a2416';
        ctx.beginPath(); ctx.ellipse(h.x, h.y, 38, 14, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#1e120a';
        ctx.beginPath(); ctx.ellipse(h.x, h.y + 2, 32, 10, 0, 0, Math.PI * 2); ctx.fill();
        if (h.kind) drawMole(h);
        // front lip of the hole drawn over the mole
        ctx.fillStyle = '#5a3a22';
        ctx.beginPath(); ctx.ellipse(h.x, h.y + 6, 38, 9, 0, 0, Math.PI); ctx.fill();
      }
      for (const hit of hits) {
        ctx.strokeStyle = `rgba(255,255,255,${hit.life * 4})`;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(hit.x, hit.y, 30 - hit.life * 60, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();

      ctx.textAlign = 'center';
      for (const p of popups) {
        ctx.globalAlpha = Math.min(1, p.life * 2);
        ctx.font = 'bold 20px system-ui';
        ctx.fillStyle = '#1a1020';
        ctx.fillText(p.text, p.x + 1, p.y + 1);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, p.x, p.y);
      }
      ctx.globalAlpha = 1;
      ctx.font = 'bold 30px system-ui';
      ctx.fillStyle = '#fff';
      ctx.fillText(score, W / 2, 50);
      // Time bar.
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(20, 66, W - 40, 8);
      ctx.fillStyle = timeLeft < 10 ? '#ff6b5e' : '#ffe08a';
      ctx.fillRect(20, 66, (W - 40) * Math.max(0, timeLeft / GAME_TIME), 8);
      if (streak >= 3) {
        ctx.font = 'bold 14px system-ui';
        ctx.fillStyle = '#fff3b0';
        ctx.fillText(`Streak x${streak}`, W / 2, 96);
      }
    }

    function start() {
      reset();
      state = 'playing';
      beep(523, 0.08, { type: 'triangle' });
      beep(784, 0.12, { type: 'triangle', delay: 0.08 });
    }

    function finish() {
      state = 'over';
      for (const h of holes) h.kind = null;
      const best = api.submitScore(score);
      beep(784, 0.1, { type: 'triangle' });
      beep(523, 0.2, { type: 'triangle', delay: 0.1 });
      api.showOverlay({ title: "Time's up!", text: `Score: ${score}${best ? ' — new best!' : ''}`, button: 'Play again', onClick: start });
    }

    const keys = trackKeys((key) => {
      const i = KEYMAP[key.toLowerCase()];
      if (i !== undefined) bop(i);
    });
    const tap = (e) => {
      e.preventDefault();
      const p = pointerPos(canvas, W, H, e);
      // Generous hit area: the hole plus the space the mole pops up into.
      let best = -1, bestD = Infinity;
      holes.forEach((h, i) => {
        const dx = p.x - h.x, dy = (p.y - (h.y - 22)) * 0.8;
        const d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = i; }
      });
      if (bestD < 48 * 48) bop(best);
    };
    canvas.addEventListener('pointerdown', tap);

    const loop = createLoop(update, render);
    reset();
    state = 'ready';
    loop.start();
    api.showOverlay({ title: 'Mole Bop', text: `Bop as many moles as you can in ${GAME_TIME} seconds. Gold = bonus, bombs = ouch.`, button: 'Start', onClick: start });

    return () => {
      state = 'gone';
      loop.stop();
      keys.dispose();
      canvas.removeEventListener('pointerdown', tap);
    };
  },
};
