import { createCanvas, createLoop, trackKeys, beep, noise } from '../engine.js';

const W = 320;
const H = 480;
const R = 8; // firefly hit radius
const COL_W = 54;

export default {
  id: 'firefly',
  title: 'Firefly Cave',
  icon: '✨',
  description: 'Flutter a glowing firefly through the gaps in an endless dark cave.',
  help: '<span class="keys">Press <kbd>Space</kbd>, <kbd>↑</kbd> or click to flutter.</span><span class="touch">Tap anywhere to flutter upward.</span>',

  mount(root, api) {
    const { canvas, ctx } = createCanvas(W, H);
    root.append(canvas);

    let fly, cols, trail, spawnT, speed, score, state, time, shake;

    // Rock columns get jagged edges, generated once per column.
    function jag(n) { return Array.from({ length: n }, () => Math.random() * 8); }

    function reset() {
      fly = { x: 90, y: H / 2, vy: 0 };
      cols = [];
      trail = [];
      spawnT = 1.2; // a moment to get the rhythm before the first rocks
      speed = 130;
      score = 0;
      time = 0;
      shake = 0;
      api.setStat('Score', 0);
    }

    function addColumn() {
      const gap = Math.max(120, 170 - score * 2);
      const margin = 70;
      const gapY = margin + Math.random() * (H - margin * 2 - gap);
      cols.push({ x: W + 10, gapY, gap, passed: false, top: jag(12), bot: jag(12), glow: Math.random() < 0.5 });
    }

    function flap() {
      if (state === 'ready') { start(); return; }
      if (state !== 'playing') return;
      fly.vy = -300;
      beep(660, 0.06, { type: 'sine', vol: 0.04, slide: 220 });
    }

    function hit() {
      state = 'over';
      shake = 0.35;
      noise(0.3, 0.08);
      beep(220, 0.4, { type: 'sawtooth', vol: 0.04, slide: -160 });
      const best = api.submitScore(score);
      setTimeout(() => {
        if (state !== 'over') return;
        api.showOverlay({
          title: 'Bonk!',
          text: `Score: ${score}${best ? ' — new best!' : ''}`,
          button: 'Fly again',
          onClick: start,
        });
      }, 800);
    }

    function update(dt) {
      time += dt;
      if (shake > 0) shake -= dt;
      for (const t of trail) t.life -= dt;
      trail = trail.filter((t) => t.life > 0);

      if (state === 'ready') {
        fly.y = H / 2 + Math.sin(time * 3) * 10; // hover until the first tap
        return;
      }
      if (state === 'over') {
        if (fly.y < H - R) { fly.vy += 1100 * dt; fly.y = Math.min(H - R, fly.y + fly.vy * dt); }
        return;
      }

      fly.vy = Math.min(fly.vy + 1100 * dt, 520);
      fly.y += fly.vy * dt;
      if (Math.random() < dt * 30) trail.push({ x: fly.x - 4, y: fly.y + (Math.random() - 0.5) * 4, life: 0.5 });
      for (const t of trail) t.x -= speed * dt;

      spawnT -= dt;
      if (spawnT <= 0) { addColumn(); spawnT = Math.max(1.15, 1.6 - score * 0.012); }
      speed = Math.min(200, 130 + score * 2);

      for (const c of cols) {
        c.x -= speed * dt;
        if (!c.passed && c.x + COL_W < fly.x) {
          c.passed = true;
          score++;
          api.setStat('Score', score);
          beep(880, 0.07, { type: 'triangle', vol: 0.05 });
          beep(1175, 0.09, { type: 'triangle', vol: 0.05, delay: 0.07 });
        }
        // Circle vs the two rock rectangles.
        const nearX = Math.max(c.x, Math.min(fly.x, c.x + COL_W));
        for (const [y0, y1] of [[0, c.gapY], [c.gapY + c.gap, H]]) {
          const nearY = Math.max(y0, Math.min(fly.y, y1));
          if ((fly.x - nearX) ** 2 + (fly.y - nearY) ** 2 < R * R) return hit();
        }
      }
      cols = cols.filter((c) => c.x > -COL_W - 20);
      if (fly.y < R || fly.y > H - R) hit();
    }

    function rock(c, y0, y1, edge, fromTop) {
      ctx.fillStyle = '#4a3d63';
      ctx.fillRect(c.x, y0, COL_W, y1 - y0);
      ctx.fillStyle = '#5d4e7a';
      ctx.fillRect(c.x + 6, y0, 12, y1 - y0);
      ctx.fillStyle = '#7a69a0';
      ctx.fillRect(c.x + COL_W - 4, y0, 4, y1 - y0); // lit edge facing the firefly
      ctx.fillStyle = '#2e2540';
      ctx.fillRect(c.x, y0, 3, y1 - y0);
      // jagged lip at the gap
      ctx.fillStyle = '#4a3d63';
      const lipY = fromTop ? y1 : y0;
      edge.forEach((d, i) => {
        const w = COL_W / edge.length;
        ctx.fillRect(c.x + i * w, fromTop ? lipY : lipY - d, w + 0.5, d);
      });
      if (c.glow) {
        // glowing crystals on the lip
        ctx.fillStyle = '#6ee7f9';
        const gy = fromTop ? lipY - 4 : lipY + 2;
        ctx.fillRect(c.x + 12, gy, 3, 3);
        ctx.fillRect(c.x + 34, gy - 2, 3, 5);
      }
    }

    function render() {
      ctx.save();
      if (shake > 0) ctx.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
      // Cave background with slow parallax stalactites.
      ctx.fillStyle = '#100c1c';
      ctx.fillRect(-10, -10, W + 20, H + 20);
      ctx.fillStyle = '#1c1630';
      for (let i = 0; i < 8; i++) {
        const x = ((i * 70 - time * 20) % (W + 70) + W + 70) % (W + 70) - 35;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 18, 60 + (i % 3) * 25); ctx.lineTo(x + 36, 0); ctx.fill();
        ctx.beginPath(); ctx.moveTo(x + 20, H); ctx.lineTo(x + 38, H - 50 - (i % 2) * 30); ctx.lineTo(x + 56, H); ctx.fill();
      }

      for (const c of cols) {
        rock(c, 0, c.gapY, c.top, true);
        rock(c, c.gapY + c.gap, H, c.bot, false);
      }

      // Firefly light: darkness everywhere except a warm glow around it.
      const glow = ctx.createRadialGradient(fly.x, fly.y, 4, fly.x, fly.y, 110);
      glow.addColorStop(0, 'rgba(255, 240, 140, 0.25)');
      glow.addColorStop(0.4, 'rgba(255, 220, 100, 0.08)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      for (const t of trail) {
        ctx.fillStyle = `rgba(255, 236, 120, ${t.life})`;
        ctx.fillRect(t.x, t.y, 2, 2);
      }
      // Body, wings, glowing tail.
      const wing = Math.sin(time * 40) * 3;
      ctx.fillStyle = 'rgba(220, 230, 255, 0.6)';
      ctx.beginPath(); ctx.ellipse(fly.x - 1, fly.y - 6 - wing, 6, 3, -0.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe680';
      ctx.beginPath(); ctx.arc(fly.x - 4, fly.y + 1, 5 + Math.sin(time * 8) * 0.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3a2a1a';
      ctx.beginPath(); ctx.arc(fly.x + 3, fly.y - 1, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillRect(fly.x + 4, fly.y - 3, 2, 2);
      ctx.restore();

      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = 'bold 42px system-ui';
      if (state !== 'ready') ctx.fillText(score, W / 2, 64);
    }

    function start() {
      api.hideOverlay();
      reset();
      state = 'playing';
      fly.vy = -300;
    }

    const keys = trackKeys((key) => {
      if (key === ' ' || key === 'ArrowUp' || key === 'w' || key === 'W') flap();
    });
    const tap = (e) => { e.preventDefault(); flap(); };
    canvas.addEventListener('pointerdown', tap);

    const loop = createLoop(update, render);
    reset();
    state = 'ready';
    loop.start();
    api.showOverlay({ title: 'Firefly Cave', text: 'Tap to flutter up. Slip through the gaps in the rocks.', button: 'Start', onClick: () => { state = 'ready'; flap(); } });

    return () => {
      state = 'gone';
      loop.stop();
      keys.dispose();
      canvas.removeEventListener('pointerdown', tap);
    };
  },
};
