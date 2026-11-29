import { createCanvas, createLoop, trackKeys, beep, noise } from '../engine.js';

const W = 300;
const H = 480;
const BLOCK_H = 22;
const START_W = 170;
const PERFECT = 4; // pixels of forgiveness for a "perfect" drop

export default {
  id: 'stacker',
  title: 'Stacker',
  icon: '🏗️',
  description: 'Drop the sliding block on the tower. Anything hanging over the edge gets sliced off.',
  scoreLabel: 'height',
  help: '<span class="keys">Press <kbd>Space</kbd> or click to drop.</span><span class="touch">Tap anywhere to drop the block.</span> Perfect drops in a row make it grow back.',

  mount(root, api) {
    const { canvas, ctx } = createCanvas(W, H);
    root.append(canvas);

    let stack, mover, debris, sparks, camY, state, combo, flash, score, time;

    function hueFor(i) { return (200 + i * 9) % 360; }

    function reset() {
      stack = [{ x: (W - START_W) / 2, w: START_W, hue: hueFor(0) }];
      debris = [];
      sparks = [];
      camY = 0;
      combo = 0;
      flash = null;
      score = 0;
      time = 0;
      spawn();
      api.setStat('Height', 0);
    }

    function spawn() {
      const top = stack[stack.length - 1];
      const fromLeft = stack.length % 2 === 1;
      mover = {
        x: fromLeft ? 0 : W - top.w, // start at the edge, fully on screen
        w: top.w,
        dir: fromLeft ? 1 : -1,
        speed: Math.min(330, 120 + stack.length * 7),
        hue: hueFor(stack.length),
      };
    }

    // Screen y of the top of layer i (layer 0 sits at the bottom).
    const layerY = (i) => H - 60 - (i + 1) * BLOCK_H + camY;

    function drop() {
      if (state !== 'playing') return;
      const top = stack[stack.length - 1];
      const i = stack.length;
      let x = mover.x, w = mover.w;

      if (Math.abs(x - top.x) <= PERFECT) {
        // Perfect: snap into place, and grow back after a streak.
        x = top.x;
        combo++;
        if (combo >= 3) {
          const grow = Math.min(START_W - w, 10);
          x -= grow / 2;
          w += grow;
        }
        flash = { text: combo >= 3 ? `PERFECT x${combo}` : 'PERFECT', life: 0.9 };
        for (let k = 0; k < 14; k++) {
          sparks.push({ x: x + Math.random() * w, y: layerY(i) + BLOCK_H, vx: (Math.random() - 0.5) * 120, vy: -40 - Math.random() * 120, life: 0.7 });
        }
        beep(523 + Math.min(combo, 8) * 60, 0.12, { type: 'triangle', vol: 0.06 });
      } else {
        const left = Math.max(x, top.x);
        const right = Math.min(x + w, top.x + top.w);
        if (right <= left) {
          // Missed the tower entirely.
          debris.push({ x, y: layerY(i), w, vx: mover.dir * 40, vy: 0, rot: 0, vr: mover.dir * 2, hue: mover.hue });
          noise(0.3, 0.07);
          return gameOver();
        }
        // Slice off the overhang and let it fall.
        const cutX = x < left ? x : right;
        const cutW = w - (right - left);
        debris.push({ x: cutX, y: layerY(i), w: cutW, vx: (x < left ? -1 : 1) * 30, vy: 0, rot: 0, vr: (x < left ? -1 : 1) * 2.5, hue: mover.hue });
        x = left;
        w = right - left;
        combo = 0;
        beep(330, 0.08, { type: 'square', vol: 0.04, slide: -80 });
      }

      stack.push({ x, w, hue: mover.hue });
      score = stack.length - 1;
      api.setStat('Height', score);
      spawn();
    }

    function update(dt) {
      time += dt;
      for (const d of debris) { d.vy += 900 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.rot += d.vr * dt; }
      debris = debris.filter((d) => d.y < H + 200);
      for (const s of sparks) { s.vy += 300 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt; }
      sparks = sparks.filter((s) => s.life > 0);
      if (flash) { flash.life -= dt; if (flash.life <= 0) flash = null; }

      // Keep the top of the tower around the middle of the screen.
      const target = Math.max(0, (stack.length - 9) * BLOCK_H);
      camY += (target - camY) * Math.min(1, dt * 5);

      if (state !== 'playing') return;
      mover.x += mover.dir * mover.speed * dt;
      if (mover.x + mover.w > W + 10 && mover.dir > 0) mover.dir = -1;
      if (mover.x < -10 && mover.dir < 0) mover.dir = 1;
    }

    function block(x, y, w, hue, alpha = 1) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = `hsl(${hue}, 70%, 55%)`;
      ctx.fillRect(x, y, w, BLOCK_H);
      ctx.fillStyle = `hsl(${hue}, 80%, 72%)`;
      ctx.fillRect(x, y, w, 4);
      ctx.fillStyle = `hsl(${hue}, 60%, 38%)`;
      ctx.fillRect(x, y + BLOCK_H - 4, w, 4);
      ctx.globalAlpha = 1;
    }

    function render() {
      // Sky gets darker and starrier the higher you build.
      const h = Math.min(1, camY / 2400);
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, `hsl(${230 - h * 20}, 50%, ${30 - h * 22}%)`);
      g.addColorStop(1, `hsl(${260 - h * 30}, 45%, ${18 - h * 10}%)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = `rgba(255,255,255,${0.15 + h * 0.6})`;
      for (let i = 0; i < 40; i++) {
        const sx = (i * 73) % W;
        const sy = ((i * 131 + camY * 0.3) % (H + 20)) - 10;
        ctx.fillRect(sx, sy, 2, 2);
      }

      // Ground.
      ctx.fillStyle = '#2b1d3a';
      ctx.fillRect(0, H - 60 + camY, W, 60);

      stack.forEach((b, i) => block(b.x, layerY(i), b.w, b.hue));
      if (state === 'playing') block(mover.x, layerY(stack.length), mover.w, mover.hue);
      for (const d of debris) {
        ctx.save();
        ctx.translate(d.x + d.w / 2, d.y + BLOCK_H / 2);
        ctx.rotate(d.rot);
        block(-d.w / 2, -BLOCK_H / 2, d.w, d.hue, 0.9);
        ctx.restore();
      }
      for (const s of sparks) {
        ctx.fillStyle = `rgba(255, 240, 160, ${s.life * 1.4})`;
        ctx.fillRect(s.x, s.y, 3, 3);
      }

      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 46px system-ui';
      ctx.fillText(score, W / 2, 70);
      if (flash) {
        ctx.globalAlpha = Math.min(1, flash.life * 2);
        ctx.fillStyle = '#ffe08a';
        ctx.font = 'bold 22px system-ui';
        ctx.fillText(flash.text, W / 2, 104 - (0.9 - flash.life) * 20);
        ctx.globalAlpha = 1;
      }
    }

    function start() {
      reset();
      state = 'playing';
      beep(440, 0.08, { type: 'triangle' });
    }

    function gameOver() {
      state = 'over';
      const best = api.submitScore(score);
      setTimeout(() => {
        if (state !== 'over') return;
        api.showOverlay({
          title: 'Tower toppled!',
          text: `Height: ${score}${best ? ' — new best!' : ''}`,
          button: 'Build again',
          onClick: start,
        });
      }, 700);
    }

    const keys = trackKeys((key) => {
      if (key === ' ' || key === 'Enter' || key === 'ArrowDown') drop();
    });
    const tap = (e) => { e.preventDefault(); drop(); };
    canvas.addEventListener('pointerdown', tap);

    const loop = createLoop(update, render);
    reset();
    state = 'ready';
    loop.start();
    api.showOverlay({ title: 'Stacker', text: 'Tap to drop each block. Line them up perfectly to keep the tower wide.', button: 'Start', onClick: start });

    return () => {
      state = 'gone';
      loop.stop();
      keys.dispose();
      canvas.removeEventListener('pointerdown', tap);
    };
  },
};
