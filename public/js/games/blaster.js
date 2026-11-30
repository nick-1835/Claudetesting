import { createCanvas, createLoop, trackKeys, pointerPos, clamp, dragAnywhere, beep, noise } from '../engine.js';

const W = 320;
const H = 480;
const HIT_R = 5; // the ship's small, visible hit core

const ENEMIES = {
  drone: { r: 11, hp: 1, points: 10, color: '#f472b6' },
  diver: { r: 10, hp: 2, points: 20, color: '#fb923c' },
  gunner: { r: 14, hp: 4, points: 40, color: '#a78bfa' },
};
const POWERS = {
  power: { color: '#5eead4', label: 'P' },
  shield: { color: '#60a5fa', label: 'S' },
  life: { color: '#f87171', label: '+' },
};

// What each wave sends at you. Every 5th wave is a boss.
function waveFor(n) {
  if (n % 5 === 0) return { boss: true };
  const count = Math.min(30, 8 + n * 2);
  const types = n === 1 ? ['drone'] : n === 2 ? ['drone', 'drone', 'diver'] : ['drone', 'drone', 'diver', 'gunner'];
  return { count, types, maxOnScreen: Math.min(8, 3 + Math.floor(n / 2)) };
}

export default {
  id: 'blaster',
  title: 'Star Blaster',
  icon: '🚀',
  description: 'Clear wave after wave and beat a boss every fifth wave. Flawless waves pay big.',
  help: '<span class="keys">Move with <kbd>Arrow keys</kbd> / <kbd>WASD</kbd> or the mouse. Firing is automatic.</span><span class="touch">Drag <b>anywhere</b> on the screen to fly — the ship follows the motion of your finger and fires on its own.</span> Only the glowing core of your ship can be hit.',

  mount(root, api) {
    const { canvas, ctx } = createCanvas(W, H);
    root.append(canvas);

    let ship, bullets, shots, enemies, powerups, sparks, popups, score, lives, state, time;
    let fireT, wave, plan, toSpawn, spawnT, killed, hitThisWave, boss, banner, weapon, pointer, shake;
    sparks = []; popups = []; // effects animate even before the first game
    const stars = Array.from({ length: 60 }, (_, i) => ({ x: Math.random() * W, y: Math.random() * H, z: 1 + (i % 3) }));

    function stats() {
      api.setStat('Score', score);
      api.setStat('Wave', wave);
      api.setStat('Lives', '❤'.repeat(Math.max(0, lives)) || '0');
    }

    function start() {
      ship = { x: W / 2, y: H - 80, inv: 1.5, boost: 0, shield: false };
      bullets = []; shots = []; enemies = []; powerups = []; sparks = []; popups = [];
      score = 0; lives = 3; time = 0; fireT = 0; weapon = 1; pointer = null; shake = 0;
      wave = 0;
      state = 'playing';
      nextWave();
    }

    function nextWave() {
      wave++;
      plan = waveFor(wave);
      killed = 0;
      hitThisWave = false;
      toSpawn = plan.boss ? 0 : plan.count;
      spawnT = 1.6;
      boss = null;
      banner = { title: plan.boss ? `Wave ${wave}: BOSS` : `Wave ${wave}`, sub: plan.boss ? 'Destroy the mothership!' : `${plan.count} enemies`, life: 2 };
      if (plan.boss) {
        const tier = wave / 5;
        boss = { x: W / 2, y: -60, hp: 40 + tier * 25, maxHp: 40 + tier * 25, t: 0, attackT: 2.5, pattern: 0, flash: 0, tier };
        beep(110, 0.6, { type: 'sawtooth', vol: 0.05, slide: 60 });
      } else {
        beep(440, 0.1, { type: 'triangle' });
        beep(660, 0.12, { type: 'triangle', delay: 0.1 });
      }
      stats();
    }

    function waveCleared() {
      let bonus = wave * 50;
      let text = `+${bonus} wave bonus`;
      if (!hitThisWave) { bonus += wave * 100; text = `FLAWLESS! +${bonus}`; }
      score += bonus;
      if (plan.boss) {
        weapon = Math.min(4, weapon + 1);
        text += ' · Weapon upgraded!';
      }
      stats();
      banner = { title: plan.boss ? 'Boss destroyed!' : `Wave ${wave} cleared`, sub: text, life: 2.2, next: true };
      [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.12, { type: 'triangle', delay: i * 0.08 }));
    }

    function explode(x, y, color, n = 12) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, sp = 30 + Math.random() * 130;
        sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.3 + Math.random() * 0.4, color });
      }
    }

    function spawnEnemy() {
      const type = plan.types[Math.floor(Math.random() * plan.types.length)];
      const def = ENEMIES[type];
      enemies.push({
        type, def, hp: def.hp, flash: 0, x: 24 + Math.random() * (W - 48), y: -20, vx: 0,
        vy: type === 'gunner' ? 55 : 60 + wave * 4, phase: Math.random() * 6, stopY: 60 + Math.random() * 100,
        shootT: 1.5 + Math.random() * 1.5, warn: 0,
      });
      toSpawn--;
    }

    function hurtShip() {
      if (ship.inv > 0) return;
      hitThisWave = true;
      if (ship.shield) { ship.shield = false; ship.inv = 1; beep(300, 0.15, { type: 'triangle', slide: 300 }); return; }
      lives--;
      shake = 0.3;
      stats();
      explode(ship.x, ship.y, '#5eead4', 24);
      noise(0.4, 0.1);
      ship.inv = 2;
      shots = []; // clear the screen of bullets so you get a fair restart
      if (lives <= 0) {
        state = 'over';
        setTimeout(() => {
          if (state === 'over') api.gameOver({ title: 'Ship destroyed', score, note: `You reached wave ${wave}.`, onClick: start });
        }, 900);
      }
    }

    function killEnemy(e) {
      e.dead = true;
      killed++;
      score += e.def.points;
      popups.push({ x: e.x, y: e.y, text: `+${e.def.points}`, life: 0.7 });
      stats();
      explode(e.x, e.y, e.def.color);
      beep(160, 0.1, { type: 'square', vol: 0.03, slide: -80 });
      const chance = e.type === 'gunner' ? 0.3 : 0.07;
      if (Math.random() < chance) {
        const kinds = lives < 3 ? ['power', 'shield', 'life'] : ['power', 'power', 'shield'];
        powerups.push({ x: e.x, y: e.y, kind: kinds[Math.floor(Math.random() * kinds.length)] });
      }
    }

    function fire() {
      const lvl = Math.min(4, weapon + (ship.boost > 0 ? 1 : 0));
      const y = ship.y - 14;
      if (lvl === 1) bullets.push({ x: ship.x, y, vx: 0 });
      if (lvl === 2) bullets.push({ x: ship.x - 6, y, vx: 0 }, { x: ship.x + 6, y, vx: 0 });
      if (lvl >= 3) bullets.push({ x: ship.x, y, vx: 0 }, { x: ship.x - 6, y, vx: -70 }, { x: ship.x + 6, y, vx: 70 });
      fireT = lvl === 4 ? 0.11 : 0.16;
      beep(1200, 0.03, { type: 'square', vol: 0.01, slide: -500 });
    }

    function enemyShot(x, y, angle, speed = 130) {
      shots.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed });
    }

    function update(dt) {
      time += dt;
      for (const s of stars) { s.y += s.z * 40 * dt; if (s.y > H) { s.y = 0; s.x = Math.random() * W; } }
      for (const p of sparks) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
      sparks = sparks.filter((p) => p.life > 0);
      for (const p of popups) { p.y -= 30 * dt; p.life -= dt; }
      popups = popups.filter((p) => p.life > 0);
      if (shake > 0) shake -= dt;
      if (state !== 'playing') return;

      if (banner) {
        banner.life -= dt;
        if (banner.life <= 0) { const next = banner.next; banner = null; if (next) nextWave(); }
      }

      // Movement.
      let dx = 0, dy = 0;
      if (keys.isDown('ArrowLeft') || keys.isDown('a') || keys.isDown('A')) dx -= 1;
      if (keys.isDown('ArrowRight') || keys.isDown('d') || keys.isDown('D')) dx += 1;
      if (keys.isDown('ArrowUp') || keys.isDown('w') || keys.isDown('W')) dy -= 1;
      if (keys.isDown('ArrowDown') || keys.isDown('s') || keys.isDown('S')) dy += 1;
      if (dx || dy) { ship.x += dx * 240 * dt; ship.y += dy * 240 * dt; pointer = null; }
      else if (pointer) {
        const k = Math.min(1, dt * 14);
        ship.x += (pointer.x - ship.x) * k;
        ship.y += (pointer.y - ship.y) * k;
      }
      ship.x = clamp(ship.x, 14, W - 14);
      ship.y = clamp(ship.y, 60, H - 20);
      if (ship.inv > 0) ship.inv -= dt;
      if (ship.boost > 0) ship.boost -= dt;

      fireT -= dt;
      if (fireT <= 0 && !(banner && banner.next)) fire();
      for (const b of bullets) { b.y -= 520 * dt; b.x += b.vx * dt; }
      bullets = bullets.filter((b) => b.y > -10 && b.x > -10 && b.x < W + 10);

      // Spawning: a fixed number per wave, only a few on screen at once.
      if (!banner && toSpawn > 0) {
        spawnT -= dt;
        if (spawnT <= 0 && enemies.length < plan.maxOnScreen) { spawnEnemy(); spawnT = 0.55; }
      }

      for (const e of enemies) {
        e.phase += dt;
        if (e.flash > 0) e.flash -= dt;
        if (e.type === 'drone') {
          e.y += e.vy * dt;
          e.x += Math.sin(e.phase * 2.5) * 50 * dt;
        } else if (e.type === 'diver') {
          if (e.y < 110) e.vx = (ship.x - e.x) * 0.8;
          e.y += e.vy * 1.25 * dt;
          e.x += e.vx * dt;
        } else {
          if (e.y < e.stopY) e.y += e.vy * dt;
          else e.y += 6 * dt;
          e.x += Math.sin(e.phase) * 35 * dt;
          e.shootT -= dt;
          if (e.shootT < 0.6) e.warn = 1; // glows before firing so you can react
          if (e.shootT <= 0) {
            enemyShot(e.x, e.y + 10, Math.atan2(ship.y - e.y, ship.x - e.x));
            e.shootT = 2.2 + Math.random();
            e.warn = 0;
            beep(220, 0.06, { type: 'sawtooth', vol: 0.02 });
          }
        }
        e.x = clamp(e.x, 12, W - 12);
        if (e.y > H + 20) { e.y = -20; e.vx = 0; } // escaped enemies loop back around: you must destroy them

        for (const b of bullets) {
          if (!b.dead && (b.x - e.x) ** 2 + (b.y - e.y) ** 2 < (e.def.r + 3) ** 2) {
            b.dead = true;
            e.hp--;
            e.flash = 0.06;
            if (e.hp <= 0) { killEnemy(e); break; }
          }
        }
        if (!e.dead && (ship.x - e.x) ** 2 + (ship.y - e.y) ** 2 < (e.def.r + HIT_R) ** 2) { killEnemy(e); hurtShip(); }
      }
      enemies = enemies.filter((e) => !e.dead);

      if (boss) updateBoss(dt);

      for (const s of shots) {
        s.x += s.vx * dt; s.y += s.vy * dt;
        if ((s.x - ship.x) ** 2 + (s.y - ship.y) ** 2 < (HIT_R + 3) ** 2) { s.dead = true; hurtShip(); }
      }
      shots = shots.filter((s) => !s.dead && s.y < H + 10 && s.y > -10 && s.x > -10 && s.x < W + 10);
      bullets = bullets.filter((b) => !b.dead);

      for (const p of powerups) {
        p.y += 70 * dt;
        if ((p.x - ship.x) ** 2 + (p.y - ship.y) ** 2 < 20 * 20) {
          p.dead = true;
          if (p.kind === 'power') ship.boost = 10;
          if (p.kind === 'shield') ship.shield = true;
          if (p.kind === 'life') { lives = Math.min(5, lives + 1); stats(); }
          beep(660, 0.08, { type: 'triangle' });
          beep(990, 0.12, { type: 'triangle', delay: 0.08 });
        }
      }
      powerups = powerups.filter((p) => !p.dead && p.y < H + 20);

      // Wave complete?
      if (!banner && !plan.boss && toSpawn === 0 && enemies.length === 0) waveCleared();
      api.setStat('Left', plan.boss ? (boss ? 'BOSS' : 0) : plan.count - killed);
    }

    function updateBoss(dt) {
      const b = boss;
      b.t += dt;
      if (b.flash > 0) b.flash -= dt;
      if (b.y < 70) { b.y += 40 * dt; return; }
      b.x = W / 2 + Math.sin(b.t * 0.7) * (W / 2 - 50);
      b.attackT -= dt;
      if (b.attackT <= 0) {
        b.pattern = (b.pattern + 1) % 3;
        if (b.pattern === 0) for (let i = -2; i <= 2; i++) enemyShot(b.x, b.y + 20, Math.PI / 2 + i * 0.28, 110);
        if (b.pattern === 1) { const a = Math.atan2(ship.y - b.y, ship.x - b.x); for (const d of [0, 0.15, 0.3]) setTimeout(() => boss && enemyShot(boss.x, boss.y + 20, a, 150 + d * 100), d * 1000); }
        if (b.pattern === 2) for (let i = 0; i < 8; i++) enemyShot(b.x, b.y, (i / 8) * Math.PI * 2 + b.t, 90);
        b.attackT = Math.max(1.1, 2 - b.tier * 0.2);
        beep(160, 0.12, { type: 'sawtooth', vol: 0.03 });
      }
      for (const bl of bullets) {
        if (!bl.dead && Math.abs(bl.x - b.x) < 36 && Math.abs(bl.y - b.y) < 20) {
          bl.dead = true;
          b.hp--;
          b.flash = 0.05;
          if (b.hp <= 0) {
            score += 500 * b.tier;
            popups.push({ x: b.x, y: b.y, text: `+${500 * b.tier}`, life: 1.2 });
            for (let i = 0; i < 5; i++) setTimeout(() => explode(b.x + (Math.random() - 0.5) * 60, b.y + (Math.random() - 0.5) * 30, ['#a78bfa', '#fbbf24', '#f472b6'][i % 3], 20), i * 120);
            noise(0.8, 0.12);
            shake = 0.5;
            shots = [];
            boss = null;
            stats();
            waveCleared();
            return;
          }
        }
      }
      if ((ship.x - b.x) ** 2 < 36 * 36 && Math.abs(ship.y - b.y) < 22) hurtShip();
    }

    function drawShip(x, y) {
      ctx.fillStyle = '#5eead4';
      ctx.beginPath();
      ctx.moveTo(x, y - 14); ctx.lineTo(x + 12, y + 10); ctx.lineTo(x + 4, y + 6); ctx.lineTo(x - 4, y + 6); ctx.lineTo(x - 12, y + 10);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = Math.sin(time * 40) > 0 ? '#fbbf24' : '#fb923c';
      ctx.fillRect(x - 3, y + 7, 6, 4 + Math.random() * 4);
      // hit core
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(x, y, HIT_R - 1.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255, 80, 80, 0.8)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, HIT_R, 0, Math.PI * 2); ctx.stroke();
    }

    function drawEnemy(e) {
      const { x, y } = e;
      ctx.fillStyle = e.flash > 0 ? '#ffffff' : e.def.color;
      if (e.type === 'drone') {
        ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
        ctx.fillRect(x - 13, y - 2, 26, 4);
        ctx.fillStyle = '#1a1020'; ctx.fillRect(x - 3, y - 2, 6, 4);
      } else if (e.type === 'diver') {
        ctx.beginPath(); ctx.moveTo(x, y + 12); ctx.lineTo(x + 11, y - 8); ctx.lineTo(x, y - 3); ctx.lineTo(x - 11, y - 8); ctx.closePath(); ctx.fill();
      } else {
        if (e.warn) {
          ctx.fillStyle = `rgba(255, 90, 90, ${0.3 + Math.sin(time * 30) * 0.2})`;
          ctx.beginPath(); ctx.arc(x, y, 20, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = e.flash > 0 ? '#ffffff' : e.def.color;
        }
        ctx.beginPath(); ctx.ellipse(x, y, 16, 10, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#1a1020';
        ctx.beginPath(); ctx.arc(x, y + 2, 4, 0, Math.PI * 2); ctx.fill();
      }
    }

    function drawBoss(b) {
      ctx.fillStyle = b.flash > 0 ? '#ffffff' : '#7c3aed';
      ctx.beginPath(); ctx.ellipse(b.x, b.y, 40, 18, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = b.flash > 0 ? '#ffffff' : '#a78bfa';
      ctx.beginPath(); ctx.ellipse(b.x, b.y - 8, 20, 12, 0, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#fbbf24';
      for (let i = -2; i <= 2; i++) ctx.fillRect(b.x + i * 14 - 2, b.y + 6, 4, 4);
      // health bar
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(40, 46, W - 80, 6);
      ctx.fillStyle = '#f472b6';
      ctx.fillRect(40, 46, (W - 80) * (b.hp / b.maxHp), 6);
    }

    function render() {
      ctx.save();
      if (shake > 0) ctx.translate((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
      ctx.fillStyle = '#070814';
      ctx.fillRect(-10, -10, W + 20, H + 20);
      for (const s of stars) {
        ctx.fillStyle = `rgba(200, 210, 255, ${0.18 * s.z})`;
        ctx.fillRect(s.x, s.y, s.z === 3 ? 2 : 1, s.z === 3 ? 3 : 1);
      }
      if (state === 'ready') { ctx.restore(); return; }

      ctx.fillStyle = '#fff3b0';
      for (const b of bullets) ctx.fillRect(b.x - 1.5, b.y - 5, 3, 9);
      for (const e of enemies) drawEnemy(e);
      if (boss) drawBoss(boss);
      for (const s of shots) {
        ctx.fillStyle = '#ff6b5e';
        ctx.beginPath(); ctx.arc(s.x, s.y, 4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffd0c8';
        ctx.beginPath(); ctx.arc(s.x, s.y, 1.8, 0, Math.PI * 2); ctx.fill();
      }
      for (const p of powerups) {
        const pw = POWERS[p.kind];
        ctx.strokeStyle = pw.color;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(p.x, p.y, 10 + Math.sin(time * 6) * 1.5, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = pw.color;
        ctx.font = 'bold 12px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText(pw.label, p.x, p.y + 4);
      }
      if (lives > 0 && !(ship.inv > 0 && Math.floor(ship.inv * 12) % 2 === 0)) {
        drawShip(ship.x, ship.y);
        if (ship.shield) {
          ctx.strokeStyle = `rgba(96, 165, 250, ${0.6 + Math.sin(time * 8) * 0.3})`;
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(ship.x, ship.y, 20, 0, Math.PI * 2); ctx.stroke();
        }
      }
      for (const p of sparks) {
        ctx.globalAlpha = Math.min(1, p.life * 2);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - 1, p.y - 1, 3, 3);
      }
      ctx.globalAlpha = 1;
      ctx.textAlign = 'center';
      ctx.font = 'bold 11px system-ui';
      for (const p of popups) {
        ctx.globalAlpha = Math.min(1, p.life * 2);
        ctx.fillStyle = '#fff3b0';
        ctx.fillText(p.text, p.x, p.y);
      }
      ctx.globalAlpha = 1;

      // Wave progress bar along the top.
      if (plan && !plan.boss) {
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(40, 16, W - 80, 5);
        ctx.fillStyle = '#5eead4';
        ctx.fillRect(40, 16, (W - 80) * (killed / plan.count), 5);
      }
      ctx.fillStyle = '#9a9cc4';
      ctx.font = 'bold 11px system-ui';
      ctx.fillText(plan && plan.boss ? `WAVE ${wave} · BOSS` : `WAVE ${wave} · ${plan.count - killed} LEFT`, W / 2, 36);
      if (ship.boost > 0) {
        ctx.fillStyle = '#5eead4';
        ctx.fillRect(10, H - 8, (W - 20) * (ship.boost / 10), 3);
      }
      if (banner) {
        ctx.globalAlpha = Math.min(1, banner.life * 2);
        ctx.fillStyle = 'rgba(7, 8, 20, 0.6)';
        ctx.fillRect(0, H / 2 - 50, W, 86);
        ctx.fillStyle = '#ffe08a';
        ctx.font = 'bold 26px system-ui';
        ctx.fillText(banner.title, W / 2, H / 2 - 12);
        ctx.fillStyle = '#e8e9ff';
        ctx.font = '14px system-ui';
        ctx.fillText(banner.sub, W / 2, H / 2 + 16);
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }

    const keys = trackKeys((key) => {
      if (key === ' ' && state === 'playing') {
        state = 'paused';
        api.showOverlay({ title: 'Paused', button: 'Resume', onClick: () => { state = 'playing'; } });
      }
    });
    // Mouse: the ship follows the pointer. Touch: drag anywhere and the ship moves
    // with your finger's motion, so your thumb never has to cover it.
    const move = (e) => { if (e.pointerType === 'mouse') pointer = pointerPos(canvas, W, H, e); };
    canvas.addEventListener('pointermove', move);
    const undrag = dragAnywhere(({ type, dx, dy, pointerType }) => {
      if (pointerType === 'mouse' || type !== 'move' || state !== 'playing') return;
      const scale = W / canvas.getBoundingClientRect().width;
      ship.x = clamp(ship.x + dx * scale * 1.4, 14, W - 14);
      ship.y = clamp(ship.y + dy * scale * 1.4, 60, H - 20);
      pointer = null;
    });

    const loop = createLoop(update, render);
    state = 'ready';
    loop.start();
    api.showOverlay({
      title: 'Star Blaster',
      text: 'Clear each wave to advance — a boss waits every 5th wave. Take no hits for a Flawless bonus. Drag to fly; firing is automatic.',
      button: 'Start',
      onClick: start,
    });

    return () => {
      state = 'gone';
      loop.stop();
      keys.dispose();
      canvas.removeEventListener('pointermove', move);
      undrag();
    };
  },
};
