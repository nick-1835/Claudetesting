import { createCanvas, createLoop, trackKeys, pointerPos, clamp, dragAnywhere, beep, noise } from '../engine.js';

const W = 480;
const H = 580;
const COLS = 10;
const GAP = 4;
const SIDE = 10;
const TOP = 78;
const BRICK_W = (W - SIDE * 2 - GAP * (COLS - 1)) / COLS;
const BRICK_H = 18;
const PAD_Y = H - 46;
const PAD_H = 12;
const R = 6;

// 1-3: bricks that take that many hits · S: steel (unbreakable)
// X: explosive (blows up its neighbours) · P: always drops a power-up · . : empty
const LEVELS = [
  ['..........', '1111111111', '1111111111', '22P2222P22', '1111111111'],
  ['....22....', '...2112...', '..21PP12..', '.21111112.', '2111XX1112', '.11111111.'],
  ['S........S', 'S.222222.S', 'S.2X11X2.S', 'S.21PP12.S', 'S.222222.S', '..........', '1111111111'],
  ['2.2.2.2.2.', '.1.1X1.1.1', '2.2.P.2.2.', '.1X1.1.X1.', '2.2.2.2.2.', '.3.3.3.3.3'],
  ['3333333333', '3SSSSSSSS3', '3S1PXXP1S3', '3S111111S3', '3S..11..S3', '3SS....SS3'],
  ['.22....22.', '2112..2112', '2111221112', '.21111P12.', '..21XX12..', '...2112...', '....22....'],
  ['X1X1X1X1X1', '1111111111', 'SS2222222S', '1P111111P1', '3333333333', '1111111111'],
];

const POWERS = {
  multi: { label: 'M', color: '#c084fc', name: 'Multi-ball' },
  wide: { label: 'W', color: '#5eead4', name: 'Wide paddle' },
  fire: { label: 'F', color: '#fb923c', name: 'Fireball' },
  slow: { label: 'S', color: '#60a5fa', name: 'Slow-mo' },
  life: { label: '+', color: '#f87171', name: 'Extra life' },
};
const ROW_HUES = [330, 20, 45, 90, 170, 200, 260];

export default {
  id: 'breakout',
  title: 'Brick Breaker',
  icon: '🧱',
  description: 'Seven designed levels with steel, explosive and power-up bricks. Chain hits for combo multipliers.',
  help: '<span class="keys">Move with <kbd>←</kbd>/<kbd>→</kbd> or the mouse. <kbd>Space</kbd> launches.</span><span class="touch">Drag left/right <b>anywhere</b> on the screen (try below the game) and tap to launch.</span> Break bricks without touching the paddle to build a combo.',

  mount(root, api) {
    const { canvas, ctx } = createCanvas(W, H);
    root.append(canvas);

    const pad = { x: W / 2, w: 84 };
    let bricks, balls, drops, sparks, popups, score, lives, level, state, combo, shake, time;
    let timers; // power-up timers in seconds
    let mouseX = null;

    function baseSpeed() {
      const loop = Math.floor((level - 1) / LEVELS.length);
      return Math.min(560, 330 + ((level - 1) % LEVELS.length) * 14 + loop * 50);
    }

    function buildLevel() {
      const rows = LEVELS[(level - 1) % LEVELS.length];
      bricks = [];
      rows.forEach((row, r) => [...row].forEach((ch, c) => {
        if (ch === '.') return;
        const hp = ch === '2' ? 2 : ch === '3' ? 3 : 1;
        bricks.push({
          x: SIDE + c * (BRICK_W + GAP), y: TOP + r * (BRICK_H + GAP), r, c,
          type: ch === 'S' ? 'steel' : ch === 'X' ? 'bomb' : ch === 'P' ? 'gift' : 'normal',
          hp, maxHp: hp, hue: ROW_HUES[r % ROW_HUES.length], flash: 0, alive: true,
        });
      }));
    }

    function newBall(stuck = true) {
      return { x: pad.x, y: PAD_Y - R - 1, vx: 0, vy: 0, stuck, trail: [] };
    }

    function stats() {
      api.setStat('Score', score);
      api.setStat('Level', level);
      api.setStat('Lives', '❤'.repeat(Math.max(0, lives)) || '0');
    }

    function start() {
      score = 0; lives = 3; level = 1;
      beginLevel();
    }

    function beginLevel() {
      buildLevel();
      balls = [newBall()];
      drops = []; sparks = []; popups = [];
      timers = { wide: 0, fire: 0, slow: 0 };
      combo = 0; shake = 0; time = 0;
      pad.x = W / 2;
      stats();
      state = 'playing';
    }

    function launch() {
      for (const b of balls) {
        if (!b.stuck) continue;
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 0.5;
        const sp = baseSpeed();
        b.vx = Math.cos(a) * sp;
        b.vy = Math.sin(a) * sp;
        b.stuck = false;
        beep(660, 0.05, { type: 'square', vol: 0.03 });
      }
    }

    function popup(x, y, text, color = '#fff') { popups.push({ x, y, text, color, life: 1 }); }

    function burst(x, y, color, n = 10) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 140;
        sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, life: 0.4 + Math.random() * 0.4, color });
      }
    }

    function brickColor(b) {
      if (b.type === 'steel') return '#8a90a6';
      if (b.type === 'bomb') return '#ef4444';
      if (b.type === 'gift') return '#f2c94c';
      if (b.maxHp === 3) return `hsl(270, 70%, ${45 + b.hp * 6}%)`;
      if (b.maxHp === 2) return `hsl(205, 75%, ${42 + b.hp * 8}%)`;
      return `hsl(${b.hue}, 72%, 58%)`;
    }

    function damage(b, ball) {
      if (!b.alive || b.type === 'steel') return;
      b.hp -= ball && timers.fire > 0 ? b.hp : 1;
      b.flash = 0.1;
      if (b.hp > 0) { beep(440 + b.hp * 80, 0.04, { type: 'square', vol: 0.03 }); return; }
      b.alive = false;
      combo++;
      const mult = Math.min(5, 1 + Math.floor(combo / 4));
      const pts = 10 * b.maxHp * mult;
      score += pts;
      popup(b.x + BRICK_W / 2, b.y, mult > 1 ? `+${pts} x${mult}` : `+${pts}`, mult > 1 ? '#ffe08a' : '#fff');
      burst(b.x + BRICK_W / 2, b.y + BRICK_H / 2, brickColor(b));
      beep(520 + Math.min(combo, 16) * 40, 0.06, { type: 'triangle', vol: 0.05 });
      if (b.type === 'gift' || Math.random() < 0.11) dropPower(b);
      if (b.type === 'bomb') explode(b);
      stats();
    }

    function explode(b) {
      shake = 0.3;
      noise(0.3, 0.1);
      burst(b.x + BRICK_W / 2, b.y + BRICK_H / 2, '#ffb02e', 24);
      for (const o of bricks) {
        if (o.alive && Math.abs(o.r - b.r) <= 1 && Math.abs(o.c - b.c) <= 1) {
          o.hp = 1;
          damage(o, null);
        }
      }
    }

    function dropPower(b) {
      const r = Math.random();
      const kind = r < 0.05 ? 'life' : r < 0.32 ? 'multi' : r < 0.58 ? 'wide' : r < 0.8 ? 'fire' : 'slow';
      drops.push({ x: b.x + BRICK_W / 2, y: b.y + BRICK_H / 2, kind });
    }

    function collect(kind) {
      const p = POWERS[kind];
      popup(pad.x, PAD_Y - 14, p.name, p.color);
      beep(660, 0.08, { type: 'triangle' });
      beep(990, 0.1, { type: 'triangle', delay: 0.08 });
      if (kind === 'multi') {
        const extra = [];
        for (const b of balls) {
          if (b.stuck) continue;
          const sp = Math.hypot(b.vx, b.vy);
          for (const off of [-0.5, 0.5]) {
            const a = Math.atan2(b.vy, b.vx) + off;
            extra.push({ x: b.x, y: b.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, stuck: false, trail: [] });
          }
        }
        balls.push(...extra.slice(0, 8));
      } else if (kind === 'life') {
        lives = Math.min(5, lives + 1);
        stats();
      } else {
        timers[kind] = kind === 'wide' ? 15 : kind === 'fire' ? 8 : 10;
      }
    }

    function loseBall() {
      lives--;
      combo = 0;
      timers = { wide: 0, fire: 0, slow: 0 };
      stats();
      noise(0.25, 0.06);
      beep(220, 0.3, { type: 'sawtooth', vol: 0.04, slide: -120 });
      if (lives <= 0) {
        state = 'over';
        api.gameOver({ title: 'Out of balls', score, note: `You reached level ${level}.`, onClick: start });
        return;
      }
      balls = [newBall()];
    }

    function levelCleared() {
      state = 'between';
      const bonus = 250 + level * 50 + lives * 50;
      score += bonus;
      stats();
      [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.12, { type: 'triangle', delay: i * 0.09 }));
      api.showOverlay({
        title: `Level ${level} cleared!`,
        text: `+${bonus} bonus · Score ${score}`,
        button: 'Next level',
        onClick: () => { level++; beginLevel(); },
      });
    }

    function update(dt) {
      time += dt;
      for (const s of sparks) { s.vy += 400 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt; }
      sparks = sparks.filter((s) => s.life > 0);
      for (const p of popups) { p.y -= 30 * dt; p.life -= dt; }
      popups = popups.filter((p) => p.life > 0);
      if (shake > 0) shake -= dt;
      if (state !== 'playing') return;
      for (const k in timers) if (timers[k] > 0) timers[k] -= dt;
      for (const b of bricks) if (b.flash > 0) b.flash -= dt;

      pad.w = timers.wide > 0 ? 136 : 84;
      const speed = 520;
      if (keys.isDown('ArrowLeft') || keys.isDown('a') || keys.isDown('A')) { pad.x -= speed * dt; mouseX = null; }
      if (keys.isDown('ArrowRight') || keys.isDown('d') || keys.isDown('D')) { pad.x += speed * dt; mouseX = null; }
      if (mouseX !== null) pad.x = mouseX;
      pad.x = clamp(pad.x, pad.w / 2, W - pad.w / 2);

      const slow = timers.slow > 0 ? 0.65 : 1;
      for (const ball of balls) {
        if (ball.stuck) { ball.x = pad.x; ball.y = PAD_Y - R - 1; continue; }
        ball.trail.push({ x: ball.x, y: ball.y });
        if (ball.trail.length > 6) ball.trail.shift();
        const steps = Math.ceil((Math.hypot(ball.vx, ball.vy) * slow * dt) / R);
        const sdt = (dt * slow) / steps;
        for (let i = 0; i < steps && !ball.dead; i++) {
          ball.x += ball.vx * sdt;
          ball.y += ball.vy * sdt;
          if (ball.x < R) { ball.x = R; ball.vx = Math.abs(ball.vx); }
          if (ball.x > W - R) { ball.x = W - R; ball.vx = -Math.abs(ball.vx); }
          if (ball.y < R + 40) { ball.y = R + 40; ball.vy = Math.abs(ball.vy); }

          // Paddle: where it hits decides the bounce angle.
          if (ball.vy > 0 && ball.y + R >= PAD_Y && ball.y - R <= PAD_Y + PAD_H &&
              ball.x >= pad.x - pad.w / 2 - R && ball.x <= pad.x + pad.w / 2 + R) {
            const rel = clamp((ball.x - pad.x) / (pad.w / 2), -1, 1);
            const a = rel * (Math.PI / 3) - Math.PI / 2;
            const sp = Math.min(Math.hypot(ball.vx, ball.vy) * 1.01, baseSpeed() * 1.5);
            ball.vx = Math.cos(a) * sp;
            ball.vy = Math.sin(a) * sp;
            ball.y = PAD_Y - R;
            if (combo >= 4) popup(pad.x, PAD_Y - 20, `${combo} combo!`, '#ffe08a');
            combo = 0;
            beep(300, 0.04, { type: 'square', vol: 0.03 });
          }

          for (const b of bricks) {
            if (!b.alive) continue;
            const cx = clamp(ball.x, b.x, b.x + BRICK_W);
            const cy = clamp(ball.y, b.y, b.y + BRICK_H);
            const dx = ball.x - cx, dy = ball.y - cy;
            if (dx * dx + dy * dy > R * R) continue;
            const pierce = timers.fire > 0 && b.type !== 'steel';
            if (!pierce) {
              if (Math.abs(dx) > Math.abs(dy)) ball.vx = Math.sign(dx || -ball.vx) * Math.abs(ball.vx);
              else ball.vy = Math.sign(dy || -ball.vy) * Math.abs(ball.vy);
            }
            if (b.type === 'steel') { b.flash = 0.08; beep(900, 0.03, { type: 'square', vol: 0.02 }); }
            damage(b, ball);
            if (!pierce) break;
          }
          if (ball.y > H + R) ball.dead = true;
        }
      }
      balls = balls.filter((b) => !b.dead);
      if (!balls.length) { loseBall(); return; }

      for (const d of drops) {
        d.y += 120 * dt;
        if (d.y > PAD_Y - 6 && d.y < PAD_Y + PAD_H + 6 && Math.abs(d.x - pad.x) < pad.w / 2 + 8) { d.got = true; collect(d.kind); }
      }
      drops = drops.filter((d) => !d.got && d.y < H + 20);

      if (!bricks.some((b) => b.alive && b.type !== 'steel')) levelCleared();
    }

    function drawBrick(b) {
      const color = b.flash > 0 ? '#ffffff' : brickColor(b);
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.roundRect(b.x, b.y, BRICK_W, BRICK_H, 4); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(b.x + 2, b.y + 2, BRICK_W - 4, 3);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(b.x + 2, b.y + BRICK_H - 4, BRICK_W - 4, 2);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.textAlign = 'center';
      ctx.font = 'bold 11px system-ui';
      if (b.type === 'steel') {
        ctx.fillStyle = '#5a6074';
        for (const rx of [5, BRICK_W - 7]) ctx.fillRect(b.x + rx, b.y + 7, 2, 2);
      } else if (b.type === 'bomb') {
        ctx.fillStyle = '#fff3b0';
        ctx.fillText('✸', b.x + BRICK_W / 2, b.y + 13);
      } else if (b.type === 'gift') {
        ctx.fillStyle = '#7a4a10';
        ctx.fillText('★', b.x + BRICK_W / 2, b.y + 13);
      } else if (b.hp < b.maxHp) {
        // cracks show damage
        ctx.strokeStyle = 'rgba(0,0,0,0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(b.x + BRICK_W * 0.3, b.y + 2); ctx.lineTo(b.x + BRICK_W * 0.45, b.y + 9); ctx.lineTo(b.x + BRICK_W * 0.38, b.y + 16);
        if (b.maxHp - b.hp > 1) { ctx.moveTo(b.x + BRICK_W * 0.7, b.y + 3); ctx.lineTo(b.x + BRICK_W * 0.6, b.y + 10); }
        ctx.stroke();
      }
    }

    function render() {
      ctx.save();
      if (shake > 0) ctx.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
      ctx.fillStyle = '#070814';
      ctx.fillRect(-10, -10, W + 20, H + 20);
      ctx.fillStyle = 'rgba(94, 234, 212, 0.04)';
      for (let x = 0; x < W; x += 24) ctx.fillRect(x, 40, 1, H);

      // Top bar: score, level, lives, active power-ups.
      ctx.fillStyle = '#11132a';
      ctx.fillRect(0, 0, W, 40);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#e8e9ff';
      ctx.font = 'bold 18px system-ui';
      ctx.fillText(score, 12, 27);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#9a9cc4';
      ctx.font = 'bold 13px system-ui';
      ctx.fillText(`LEVEL ${level}`, W / 2, 25);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#f87171';
      ctx.fillText('❤'.repeat(Math.max(0, lives)), W - 12, 26);
      let px = 120;
      for (const k of ['wide', 'fire', 'slow']) {
        if (!(timers && timers[k] > 0)) continue;
        ctx.fillStyle = POWERS[k].color;
        ctx.fillRect(px, 30, 50 * (timers[k] / (k === 'wide' ? 15 : k === 'fire' ? 8 : 10)), 4);
        px += 56;
      }

      if (bricks) for (const b of bricks) if (b.alive) drawBrick(b);

      for (const d of drops || []) {
        const p = POWERS[d.kind];
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.roundRect(d.x - 14, d.y - 8, 28, 16, 8); ctx.fill();
        ctx.fillStyle = '#1a1020';
        ctx.font = 'bold 12px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText(p.label, d.x, d.y + 4);
      }

      // Paddle.
      ctx.fillStyle = timers && timers.wide > 0 ? '#99f6e4' : '#5eead4';
      ctx.beginPath(); ctx.roundRect(pad.x - pad.w / 2, PAD_Y, pad.w, PAD_H, 6); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(pad.x - pad.w / 2 + 6, PAD_Y + 2, pad.w - 12, 2);

      const fire = timers && timers.fire > 0;
      for (const ball of balls || []) {
        ball.trail.forEach((t, i) => {
          ctx.fillStyle = fire ? `rgba(251, 146, 60, ${i / 10})` : `rgba(232, 233, 255, ${i / 18})`;
          ctx.beginPath(); ctx.arc(t.x, t.y, R * (0.4 + i / 12), 0, Math.PI * 2); ctx.fill();
        });
        ctx.fillStyle = fire ? '#ffb02e' : '#e8e9ff';
        ctx.beginPath(); ctx.arc(ball.x, ball.y, R, 0, Math.PI * 2); ctx.fill();
      }

      for (const s of sparks) {
        ctx.globalAlpha = Math.min(1, s.life * 2);
        ctx.fillStyle = s.color;
        ctx.fillRect(s.x - 1.5, s.y - 1.5, 3, 3);
      }
      ctx.globalAlpha = 1;
      ctx.textAlign = 'center';
      for (const p of popups) {
        ctx.globalAlpha = Math.min(1, p.life * 2);
        ctx.font = 'bold 13px system-ui';
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, p.x, p.y);
      }
      ctx.globalAlpha = 1;
      if (combo >= 4 && state === 'playing') {
        ctx.fillStyle = '#ffe08a';
        ctx.font = 'bold 16px system-ui';
        ctx.fillText(`COMBO x${Math.min(5, 1 + Math.floor(combo / 4))}`, W / 2, H - 14);
      }
      if (state === 'playing' && balls.some((b) => b.stuck)) {
        ctx.fillStyle = '#9a9cc4';
        ctx.font = '15px system-ui';
        ctx.fillText(matchMedia('(pointer: coarse)').matches ? 'Tap to launch' : 'Press Space or click to launch', W / 2, PAD_Y - 40);
      }
      ctx.restore();
    }

    const keys = trackKeys((key) => {
      if (key === ' ' && state === 'playing') launch();
    });
    // Touch: drag anywhere to slide the paddle (relative), tap to launch.
    const undrag = dragAnywhere(({ type, dx, pointerType }) => {
      if (state !== 'playing' || pointerType === 'mouse') return;
      if (type === 'start') launch();
      if (type === 'move') {
        const scale = W / canvas.getBoundingClientRect().width;
        pad.x = clamp(pad.x + dx * scale * 1.5, pad.w / 2, W - pad.w / 2);
        mouseX = null;
      }
    });
    const mouseMove = (e) => { if (e.pointerType === 'mouse') mouseX = pointerPos(canvas, W, H, e).x; };
    const mouseDown = (e) => { if (e.pointerType === 'mouse' && state === 'playing') launch(); };
    canvas.addEventListener('pointermove', mouseMove);
    canvas.addEventListener('pointerdown', mouseDown);

    const loop = createLoop(update, render);
    level = 1; score = 0; lives = 3;
    sparks = []; popups = []; drops = [];
    buildLevel();
    balls = [newBall()];
    state = 'ready';
    loop.start();
    api.showOverlay({
      title: 'Brick Breaker',
      text: 'Clear every brick to advance. Steel can\'t break, ✸ bricks explode, ★ bricks drop power-ups. Hit bricks back-to-back for combos.',
      button: 'Start',
      onClick: start,
    });

    return () => {
      state = 'gone';
      loop.stop();
      keys.dispose();
      undrag();
      canvas.removeEventListener('pointermove', mouseMove);
      canvas.removeEventListener('pointerdown', mouseDown);
    };
  },
};
