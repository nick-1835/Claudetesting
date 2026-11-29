import { createCanvas, createLoop, trackKeys, pointerPos, clamp, beep, noise } from '../engine.js';

const W = 320;
const H = 480;

const ENEMIES = {
  drone: { r: 11, hp: 1, points: 10, color: '#f472b6' },
  diver: { r: 10, hp: 1, points: 15, color: '#fb923c' },
  gunner: { r: 14, hp: 4, points: 40, color: '#a78bfa' },
};
const POWERS = {
  double: { color: '#5eead4', label: 'P' },
  shield: { color: '#60a5fa', label: 'S' },
  life: { color: '#f87171', label: '+' },
};

export default {
  id: 'blaster',
  title: 'Star Blaster',
  icon: '🚀',
  description: 'Fly through waves of alien ships. Your ship fires on its own — just dodge and aim.',
  help: '<span class="keys">Move with <kbd>Arrow keys</kbd> / <kbd>WASD</kbd> or the mouse. Firing is automatic.</span><span class="touch">Drag anywhere to fly — your ship stays just above your finger and fires on its own.</span>',

  mount(root, api) {
    const { canvas, ctx } = createCanvas(W, H);
    root.append(canvas);

    let ship, bullets, enemyShots, enemies, powerups, sparks, stars, score, lives, state, time;
    let fireT, spawnT, wave, pointer;

    stars = Array.from({ length: 70 }, (_, i) => ({ x: Math.random() * W, y: Math.random() * H, z: 1 + (i % 3) }));

    function reset() {
      ship = { x: W / 2, y: H - 70, inv: 1.5, double: 0, shield: false };
      bullets = [];
      enemyShots = [];
      enemies = [];
      powerups = [];
      sparks = [];
      score = 0;
      lives = 3;
      time = 0;
      fireT = 0;
      spawnT = 1;
      wave = 1;
      pointer = null;
      stats();
    }

    function stats() {
      api.setStat('Score', score);
      api.setStat('Lives', '❤'.repeat(Math.max(0, lives)) || '0');
    }

    function explode(x, y, color, n = 16) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 160;
        sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.4 + Math.random() * 0.4, color });
      }
    }

    function spawnEnemy() {
      const r = Math.random();
      const difficulty = Math.min(1, time / 120);
      let type = 'drone';
      if (r < 0.15 + difficulty * 0.2) type = 'gunner';
      else if (r < 0.45 + difficulty * 0.2) type = 'diver';
      const def = ENEMIES[type];
      enemies.push({
        type, def, hp: def.hp, flash: 0,
        x: 20 + Math.random() * (W - 40), y: -20,
        vy: type === 'gunner' ? 60 : 70 + difficulty * 60 + Math.random() * 30,
        phase: Math.random() * Math.PI * 2,
        stopY: 60 + Math.random() * 120,
        shootT: 1 + Math.random(),
        vx: 0,
      });
    }

    function hurtShip() {
      if (ship.inv > 0) return;
      if (ship.shield) {
        ship.shield = false;
        ship.inv = 1;
        beep(300, 0.15, { type: 'triangle', slide: 300 });
        return;
      }
      lives--;
      stats();
      explode(ship.x, ship.y, '#5eead4', 28);
      noise(0.4, 0.1);
      ship.inv = 2;
      ship.double = 0;
      if (lives <= 0) gameOver();
    }

    function update(dt) {
      time += dt;
      for (const s of stars) { s.y += s.z * 30 * dt * (state === 'playing' ? 1.6 : 0.6); if (s.y > H) { s.y = 0; s.x = Math.random() * W; } }
      for (const p of sparks) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.96; p.vy *= 0.96; p.life -= dt; }
      sparks = sparks.filter((p) => p.life > 0);
      if (state !== 'playing') return;

      // Ship movement: keys, or follow the pointer (kept above the finger so you can see it).
      let dx = 0, dy = 0;
      if (keys.isDown('ArrowLeft') || keys.isDown('a') || keys.isDown('A')) dx -= 1;
      if (keys.isDown('ArrowRight') || keys.isDown('d') || keys.isDown('D')) dx += 1;
      if (keys.isDown('ArrowUp') || keys.isDown('w') || keys.isDown('W')) dy -= 1;
      if (keys.isDown('ArrowDown') || keys.isDown('s') || keys.isDown('S')) dy += 1;
      if (dx || dy) { ship.x += dx * 260 * dt; ship.y += dy * 260 * dt; pointer = null; }
      else if (pointer) {
        const k = Math.min(1, dt * 14);
        ship.x += (pointer.x - ship.x) * k;
        ship.y += (pointer.y - ship.y) * k;
      }
      ship.x = clamp(ship.x, 14, W - 14);
      ship.y = clamp(ship.y, 40, H - 20);
      if (ship.inv > 0) ship.inv -= dt;
      if (ship.double > 0) ship.double -= dt;

      // Auto-fire.
      fireT -= dt;
      if (fireT <= 0) {
        if (ship.double > 0) {
          bullets.push({ x: ship.x - 7, y: ship.y - 10, vx: -40 }, { x: ship.x + 7, y: ship.y - 10, vx: 40 }, { x: ship.x, y: ship.y - 14, vx: 0 });
          fireT = 0.13;
        } else {
          bullets.push({ x: ship.x, y: ship.y - 14, vx: 0 });
          fireT = 0.17;
        }
        beep(1200, 0.03, { type: 'square', vol: 0.012, slide: -500 });
      }
      for (const b of bullets) { b.y -= 520 * dt; b.x += b.vx * dt; }
      bullets = bullets.filter((b) => b.y > -10);

      // Waves get denser over time.
      spawnT -= dt;
      if (spawnT <= 0) {
        const n = Math.random() < 0.2 + Math.min(0.4, time / 200) ? 3 : 1;
        for (let i = 0; i < n; i++) spawnEnemy();
        spawnT = Math.max(0.35, 1.2 - time / 90);
      }
      const newWave = 1 + Math.floor(time / 30);
      if (newWave !== wave) { wave = newWave; api.setStat('Wave', wave); }

      for (const e of enemies) {
        e.phase += dt;
        if (e.flash > 0) e.flash -= dt;
        if (e.type === 'drone') {
          e.y += e.vy * dt;
          e.x += Math.sin(e.phase * 3) * 60 * dt;
        } else if (e.type === 'diver') {
          if (e.y < 120) e.vx = (ship.x - e.x) * 0.9; // lock on, then commit to the dive
          e.y += e.vy * 1.3 * dt;
          e.x += e.vx * dt;
        } else {
          if (e.y < e.stopY) e.y += e.vy * dt;
          e.x += Math.sin(e.phase * 1.2) * 40 * dt;
          e.shootT -= dt;
          if (e.shootT <= 0 && e.y > 20) {
            const a = Math.atan2(ship.y - e.y, ship.x - e.x);
            for (const off of [-0.2, 0, 0.2]) enemyShots.push({ x: e.x, y: e.y + 8, vx: Math.cos(a + off) * 150, vy: Math.sin(a + off) * 150 });
            e.shootT = 1.6 + Math.random();
            beep(200, 0.08, { type: 'sawtooth', vol: 0.02, slide: -60 });
          }
          e.y += 5 * dt; // slowly creeps down
        }
        e.x = clamp(e.x, 10, W - 10);

        // Hit by player bullets.
        for (const b of bullets) {
          if (!b.dead && (b.x - e.x) ** 2 + (b.y - e.y) ** 2 < (e.def.r + 3) ** 2) {
            b.dead = true;
            e.hp--;
            e.flash = 0.08;
            if (e.hp <= 0) {
              e.dead = true;
              score += e.def.points;
              stats();
              explode(e.x, e.y, e.def.color);
              noise(0.15, 0.05);
              beep(140, 0.12, { type: 'square', vol: 0.03, slide: -80 });
              if (Math.random() < 0.09 || (e.type === 'gunner' && Math.random() < 0.35)) {
                const kinds = lives < 3 ? ['double', 'shield', 'life'] : ['double', 'shield'];
                powerups.push({ x: e.x, y: e.y, kind: kinds[Math.floor(Math.random() * kinds.length)] });
              }
            }
          }
        }
        // Rammed the ship.
        if (!e.dead && (ship.x - e.x) ** 2 + (ship.y - e.y) ** 2 < (e.def.r + 9) ** 2) {
          e.dead = true;
          explode(e.x, e.y, e.def.color);
          hurtShip();
        }
      }
      enemies = enemies.filter((e) => !e.dead && e.y < H + 30);
      bullets = bullets.filter((b) => !b.dead);

      for (const s of enemyShots) {
        s.x += s.vx * dt; s.y += s.vy * dt;
        if ((s.x - ship.x) ** 2 + (s.y - ship.y) ** 2 < 64) { s.dead = true; hurtShip(); }
      }
      enemyShots = enemyShots.filter((s) => !s.dead && s.y < H + 10 && s.y > -10 && s.x > -10 && s.x < W + 10);

      for (const p of powerups) {
        p.y += 70 * dt;
        if ((p.x - ship.x) ** 2 + (p.y - ship.y) ** 2 < 18 * 18) {
          p.dead = true;
          if (p.kind === 'double') ship.double = 10;
          if (p.kind === 'shield') ship.shield = true;
          if (p.kind === 'life') { lives = Math.min(5, lives + 1); stats(); }
          beep(660, 0.08, { type: 'triangle' });
          beep(990, 0.12, { type: 'triangle', delay: 0.08 });
        }
      }
      powerups = powerups.filter((p) => !p.dead && p.y < H + 20);
    }

    function drawShip(x, y) {
      ctx.fillStyle = '#5eead4';
      ctx.beginPath();
      ctx.moveTo(x, y - 14); ctx.lineTo(x + 11, y + 10); ctx.lineTo(x + 4, y + 6); ctx.lineTo(x - 4, y + 6); ctx.lineTo(x - 11, y + 10);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e8e9ff';
      ctx.fillRect(x - 2, y - 6, 4, 6);
      ctx.fillStyle = Math.sin(time * 40) > 0 ? '#fbbf24' : '#fb923c';
      ctx.fillRect(x - 3, y + 7, 6, 4 + Math.random() * 4);
    }

    function drawEnemy(e) {
      ctx.fillStyle = e.flash > 0 ? '#ffffff' : e.def.color;
      const { x, y } = e;
      if (e.type === 'drone') {
        ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
        ctx.fillRect(x - 13, y - 2, 26, 4);
        ctx.fillStyle = '#1a1020'; ctx.fillRect(x - 3, y - 2, 6, 4);
      } else if (e.type === 'diver') {
        ctx.beginPath(); ctx.moveTo(x, y + 12); ctx.lineTo(x + 10, y - 8); ctx.lineTo(x, y - 3); ctx.lineTo(x - 10, y - 8); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#fff3b0'; ctx.fillRect(x - 1.5, y, 3, 4);
      } else {
        ctx.beginPath(); ctx.ellipse(x, y, 16, 10, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#1a1020';
        ctx.beginPath(); ctx.arc(x, y + 2, 4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#c4b5fd'; ctx.fillRect(x - 14, y - 2, 4, 3); ctx.fillRect(x + 10, y - 2, 4, 3);
      }
    }

    function render() {
      ctx.fillStyle = '#070814';
      ctx.fillRect(0, 0, W, H);
      for (const s of stars) {
        ctx.fillStyle = `rgba(200, 210, 255, ${0.2 * s.z})`;
        ctx.fillRect(s.x, s.y, s.z === 3 ? 2 : 1, s.z === 3 ? 3 : 1);
      }
      ctx.fillStyle = '#fff3b0';
      for (const b of bullets) ctx.fillRect(b.x - 1.5, b.y - 5, 3, 9);
      ctx.fillStyle = '#ff6b5e';
      for (const s of enemyShots) { ctx.beginPath(); ctx.arc(s.x, s.y, 3.5, 0, Math.PI * 2); ctx.fill(); }
      for (const e of enemies) drawEnemy(e);
      for (const p of powerups) {
        const pw = POWERS[p.kind];
        ctx.strokeStyle = pw.color;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(p.x, p.y, 9 + Math.sin(time * 6) * 1.5, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = pw.color;
        ctx.font = 'bold 12px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText(pw.label, p.x, p.y + 4);
      }
      if (state === 'playing' && !(ship.inv > 0 && Math.floor(ship.inv * 12) % 2 === 0)) {
        drawShip(ship.x, ship.y);
        if (ship.shield) {
          ctx.strokeStyle = `rgba(96, 165, 250, ${0.6 + Math.sin(time * 8) * 0.3})`;
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(ship.x, ship.y, 18, 0, Math.PI * 2); ctx.stroke();
        }
      }
      for (const p of sparks) {
        ctx.globalAlpha = Math.min(1, p.life * 2);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - 1, p.y - 1, 3, 3);
      }
      ctx.globalAlpha = 1;
      if (state === 'playing' && ship.double > 0) {
        ctx.fillStyle = '#5eead4';
        ctx.fillRect(10, H - 10, (W - 20) * (ship.double / 10), 3);
      }
    }

    function start() {
      reset();
      state = 'playing';
      api.setStat('Wave', 1);
      beep(440, 0.1, { type: 'triangle' });
      beep(660, 0.12, { type: 'triangle', delay: 0.1 });
    }

    function gameOver() {
      state = 'over';
      const best = api.submitScore(score);
      setTimeout(() => {
        if (state !== 'over') return;
        api.showOverlay({ title: 'Game over', text: `Score: ${score} · Wave ${wave}${best ? ' — new best!' : ''}`, button: 'Play again', onClick: start });
      }, 900);
    }

    const keys = trackKeys((key) => {
      if (key === ' ' && state === 'playing') { state = 'paused'; api.showOverlay({ title: 'Paused', button: 'Resume', onClick: () => { state = 'playing'; } }); }
    });
    const move = (e) => {
      const p = pointerPos(canvas, W, H, e);
      pointer = { x: p.x, y: p.y - (e.pointerType === 'touch' ? 50 : 0) };
    };
    const down = (e) => { canvas.setPointerCapture?.(e.pointerId); move(e); };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);

    const loop = createLoop(update, render);
    reset();
    state = 'ready';
    loop.start();
    api.showOverlay({ title: 'Star Blaster', text: 'Drag to fly. Your ship fires automatically. Grab P, S and + power-ups.', button: 'Start', onClick: start });

    return () => {
      state = 'gone';
      loop.stop();
      keys.dispose();
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
    };
  },
};
