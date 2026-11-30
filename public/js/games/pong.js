import { createCanvas, createLoop, trackKeys, pointerPos, clamp, dragAnywhere, beep } from '../engine.js';

const W = 640;
const H = 400;
const PAD_W = 10;
const PAD_H = 72;
const BALL = 10;
const WIN_SCORE = 5;

// Each level the computer gets quicker and sharper, and the ball gets faster.
function cpuFor(level) {
  return {
    speed: 200 + level * 38,
    reaction: Math.max(0.03, 0.22 - level * 0.025), // seconds of lag before it reacts
    error: Math.max(4, 30 - level * 3), // how far off-centre it aims
    ball: 280 + level * 18,
  };
}
const NAMES = ['Rookie', 'Rookie', 'Amateur', 'Club Player', 'Pro', 'Veteran', 'Champion', 'Legend', 'Machine'];

export default {
  id: 'pong',
  title: 'Pong',
  icon: '🏓',
  description: 'Paddle tennis on a ladder: beat the computer to face a faster one. How high can you climb?',
  scoreLabel: 'level',
  help: '<span class="keys">Move with <kbd>W</kbd>/<kbd>S</kbd>, <kbd>↑</kbd>/<kbd>↓</kbd> or the mouse.</span><span class="touch">Drag up and down <b>anywhere</b> on the screen — try the space below the court so your thumb stays out of the way.</span>',

  mount(root, api) {
    const { canvas, ctx } = createCanvas(W, H);
    root.append(canvas);

    const player = { y: H / 2 - PAD_H / 2 };
    const cpu = { y: H / 2 - PAD_H / 2, target: H / 2, think: 0 };
    const ball = { x: 0, y: 0, vx: 0, vy: 0 };
    let scores, state, serveTimer, level, ai, trail, rally, flashT, mouseY = null;

    function serve(toward) {
      ball.x = W / 2;
      ball.y = H / 2;
      const angle = Math.random() * 0.8 - 0.4;
      ball.vx = Math.cos(angle) * ai.ball * toward;
      ball.vy = Math.sin(angle) * ai.ball;
      serveTimer = 0.9;
      rally = 0;
      trail = [];
    }

    function startLevel(n) {
      level = n;
      ai = cpuFor(level);
      scores = { you: 0, cpu: 0 };
      player.y = cpu.y = H / 2 - PAD_H / 2;
      api.setStat('Level', level);
      api.setStat('You', 0);
      api.setStat('CPU', 0);
      serve(Math.random() < 0.5 ? -1 : 1);
      state = 'playing';
    }

    function hitPaddle(padX, padY, dirOut) {
      const rel = (ball.y + BALL / 2 - (padY + PAD_H / 2)) / (PAD_H / 2);
      const angle = clamp(rel, -1, 1) * (Math.PI / 3.2);
      rally++;
      const speed = Math.min(Math.hypot(ball.vx, ball.vy) * 1.05, 950);
      ball.vx = Math.cos(angle) * speed * dirOut;
      ball.vy = Math.sin(angle) * speed;
      ball.x = dirOut > 0 ? padX + PAD_W : padX - BALL;
      beep(dirOut > 0 ? 520 : 400, 0.05, { type: 'square', vol: 0.04 });
    }

    function point(winner) {
      scores[winner]++;
      api.setStat('You', scores.you);
      api.setStat('CPU', scores.cpu);
      flashT = 0.25;
      beep(winner === 'you' ? 784 : 196, 0.18, { type: 'triangle', vol: 0.05 });
      if (scores[winner] < WIN_SCORE) { serve(winner === 'you' ? 1 : -1); return; }

      if (winner === 'you') {
        // Level cleared: your score is the number of levels you've beaten.
        state = 'between';
        api.submitScore(level);
        [523, 659, 784].forEach((f, i) => beep(f, 0.12, { type: 'triangle', delay: i * 0.1 }));
        api.showOverlay({
          title: `Level ${level} cleared!`,
          text: `Next up: ${NAMES[Math.min(level, NAMES.length - 1)]} (level ${level + 1}) — faster and sharper.`,
          button: 'Next level',
          onClick: () => startLevel(level + 1),
        });
      } else {
        state = 'over';
        api.gameOver({
          title: 'CPU wins',
          score: level - 1,
          label: 'Levels cleared',
          note: `You lost ${scores.you}–${scores.cpu} at level ${level}.`,
          button: 'Start the climb again',
          onClick: () => startLevel(1),
        });
      }
    }

    function update(dt) {
      if (flashT > 0) flashT -= dt;
      if (state !== 'playing') return;

      const speed = 460;
      if (keys.isDown('ArrowUp') || keys.isDown('w') || keys.isDown('W')) { player.y -= speed * dt; mouseY = null; }
      if (keys.isDown('ArrowDown') || keys.isDown('s') || keys.isDown('S')) { player.y += speed * dt; mouseY = null; }
      if (mouseY !== null) player.y += clamp(mouseY - PAD_H / 2 - player.y, -900 * dt, 900 * dt);
      player.y = clamp(player.y, 0, H - PAD_H);

      // CPU: re-aims every so often (its reaction time), with a little error.
      cpu.think -= dt;
      if (cpu.think <= 0) {
        cpu.think = ai.reaction;
        cpu.target = ball.vx > 0 ? ball.y + BALL / 2 + (Math.random() - 0.5) * ai.error : H / 2;
      }
      const diff = cpu.target - (cpu.y + PAD_H / 2);
      if (Math.abs(diff) > 4) cpu.y += clamp(diff, -ai.speed * dt, ai.speed * dt);
      cpu.y = clamp(cpu.y, 0, H - PAD_H);

      if (serveTimer > 0) { serveTimer -= dt; return; }

      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      trail.push({ x: ball.x, y: ball.y });
      if (trail.length > 8) trail.shift();

      if (ball.y < 0) { ball.y = 0; ball.vy = Math.abs(ball.vy); beep(300, 0.03, { vol: 0.02 }); }
      if (ball.y > H - BALL) { ball.y = H - BALL; ball.vy = -Math.abs(ball.vy); beep(300, 0.03, { vol: 0.02 }); }

      const pX = 20, cX = W - 20 - PAD_W;
      if (ball.vx < 0 && ball.x <= pX + PAD_W && ball.x >= pX - BALL &&
          ball.y + BALL >= player.y && ball.y <= player.y + PAD_H) hitPaddle(pX, player.y, 1);
      if (ball.vx > 0 && ball.x + BALL >= cX && ball.x <= cX + PAD_W &&
          ball.y + BALL >= cpu.y && ball.y <= cpu.y + PAD_H) hitPaddle(cX, cpu.y, -1);

      if (ball.x < -BALL) point('cpu');
      else if (ball.x > W) point('you');
    }

    function render() {
      ctx.fillStyle = flashT > 0 ? '#11132a' : '#070814';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#24274a';
      for (let y = 8; y < H; y += 24) ctx.fillRect(W / 2 - 2, y, 4, 12);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#24274a';
      ctx.font = 'bold 48px system-ui';
      if (scores) {
        ctx.fillText(scores.you, W / 4, 64);
        ctx.fillText(scores.cpu, (W * 3) / 4, 64);
        ctx.font = 'bold 14px system-ui';
        ctx.fillText(`LEVEL ${level} · ${NAMES[Math.min(level - 1, NAMES.length - 1)].toUpperCase()}`, W / 2, H - 14);
      }

      ctx.fillStyle = '#5eead4';
      ctx.fillRect(20, player.y, PAD_W, PAD_H);
      ctx.fillStyle = '#f472b6';
      ctx.fillRect(W - 20 - PAD_W, cpu.y, PAD_W, PAD_H);

      if (state === 'playing' || state === 'paused') {
        trail.forEach((t, i) => {
          ctx.fillStyle = `rgba(232, 233, 255, ${(i / trail.length) * 0.25})`;
          ctx.fillRect(t.x, t.y, BALL, BALL);
        });
        ctx.fillStyle = '#e8e9ff';
        if (!(serveTimer > 0 && Math.floor(serveTimer * 8) % 2)) ctx.fillRect(ball.x, ball.y, BALL, BALL);
        if (rally >= 6) {
          ctx.fillStyle = '#fbbf24';
          ctx.font = 'bold 14px system-ui';
          ctx.fillText(`Rally ${rally}`, W / 2, 96);
        }
      }

      if (state === 'paused') {
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#e8e9ff';
        ctx.font = 'bold 28px system-ui';
        ctx.fillText('Paused', W / 2, H / 2);
      }
    }

    const keys = trackKeys((key) => {
      if (key === ' ') {
        if (state === 'playing') state = 'paused';
        else if (state === 'paused') state = 'playing';
      }
    });

    // Touch: drag anywhere on the screen; the paddle moves with your finger (relative).
    const undrag = dragAnywhere(({ type, dy, pointerType }) => {
      if (pointerType === 'mouse' || type !== 'move' || state !== 'playing') return;
      const scale = H / canvas.getBoundingClientRect().height;
      player.y = clamp(player.y + dy * scale * 1.6, 0, H - PAD_H);
      mouseY = null;
    });
    // Mouse: the paddle follows the pointer over the court.
    const mouse = (e) => { if (e.pointerType === 'mouse') mouseY = pointerPos(canvas, W, H, e).y; };
    canvas.addEventListener('pointermove', mouse);

    const loop = createLoop(update, render);
    level = 1;
    ai = cpuFor(1);
    state = 'ready';
    loop.start();
    api.showOverlay({
      title: 'Pong Ladder',
      text: `First to ${WIN_SCORE} wins. Each win moves you up a level against a faster opponent. Drag anywhere on the screen to move.`,
      button: 'Start',
      onClick: () => startLevel(1),
    });

    return () => {
      state = 'gone';
      loop.stop();
      keys.dispose();
      undrag();
      canvas.removeEventListener('pointermove', mouse);
    };
  },
};
