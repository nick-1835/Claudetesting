// Rare Find: answer each prompt with the rarest valid answer you can think of.
// Rarer answers dig deeper and strike better ore. 7 prompts per dig.
import { beep, noise } from '../engine.js';
import { PROMPTS, TIERS } from './rarefind-data.js';

const ROUNDS = 7;
const SECONDS = 25;
const ORDER = ['dirt', 'fool', 'copper', 'silver', 'gold', 'gem'];
const DAILY_KEY = 'pixel-arcade:rarefind-daily';
const RECENT_KEY = 'pixel-arcade:rarefind-recent';
const DAILY_EPOCH = Date.UTC(2026, 11, 1); // Daily Dig #1

// ---------- answer matching ----------

function norm(s) {
  return s.toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, 'and')
    .trim()
    .replace(/^(the|a|an)\s+/, '')
    .replace(/[^a-z0-9]/g, '');
}

// Simple plural folding so "bananas" matches "banana" and "berries" matches "berry".
function singular(n) {
  if (n.length > 4 && n.endsWith('ies')) return n.slice(0, -3) + 'y';
  if (n.length > 4 && /(ches|shes|xes|ses|zes)$/.test(n)) return n.slice(0, -2);
  if (n.length > 3 && n.endsWith('s') && !n.endsWith('ss')) return n.slice(0, -1);
  return n;
}

function lev(a, b, cap) {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > cap) return cap + 1;
    prev = cur;
  }
  return prev[b.length];
}

const indexCache = new Map();
function buildIndex(p) {
  if (indexCache.has(p)) return indexCache.get(p);
  const map = new Map(); // normalized -> { display, tier }
  const add = (entry, tier, override) => {
    const names = entry.split('=').map((s) => s.trim()).filter(Boolean);
    if (!names.length) return;
    const display = names[0];
    for (const name of names) {
      for (const key of new Set([norm(name), singular(norm(name))])) {
        if (!key) continue;
        // If an answer is listed twice, keep the more common tier (the Diamond always wins).
        if (override || !map.has(key)) map.set(key, { display, tier });
      }
    }
  };
  for (const tier of ['dirt', 'fool', 'copper', 'silver', 'gold']) {
    for (const entry of (p[tier] || '').split('|')) add(entry, tier, false);
  }
  add(p.gem, 'gem', true);
  indexCache.set(p, map);
  return map;
}

function judge(p, raw) {
  const map = buildIndex(p);
  const n = norm(raw);
  if (!n) return null;
  for (const key of [n, singular(n)]) if (map.has(key)) return map.get(key);
  // Typos: allow 1 letter off for 5+ letters, 2 for 9+ letters.
  const cap = n.length >= 9 ? 2 : n.length >= 5 ? 1 : 0;
  if (!cap) return null;
  let best = null, bestD = cap + 1;
  for (const [key, hit] of map) {
    const d = lev(n, key, cap);
    if (d < bestD || (d === bestD && best && ORDER.indexOf(hit.tier) < ORDER.indexOf(best.tier))) {
      bestD = d;
      best = hit;
    }
  }
  return bestD <= cap ? best : null;
}

// A few example answers from the rarer tiers, shown after each round.
function examples(p, tier, n) {
  return (p[tier] || '').split('|').map((e) => e.split('=')[0]).filter(Boolean).slice(0, 40)
    .sort(() => Math.random() - 0.5).slice(0, n);
}

// ---------- daily seed ----------

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function dailyNumber() {
  const d = new Date();
  return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - DAILY_EPOCH) / 86400000) + 1;
}
function seededPick(seedStr, n) {
  let h = 2166136261;
  for (const c of seedStr) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const rand = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
  const idx = PROMPTS.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx.slice(0, n);
}

const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export default {
  id: 'rarefind',
  title: 'Rare Find',
  icon: '💎',
  description: 'Name the rarest answer you can. Common answers barely scratch the dirt — deep cuts strike gold.',
  help: 'Type an answer to each prompt before the timer runs out. If it isn\'t on the list, just try another. Any valid answer counts, but <b>rarer answers dig deeper and score more</b>. One Diamond answer is hidden in every prompt.',

  mount(root, api) {
    // Keep the game at the top of the screen so the phone keyboard doesn't cover it.
    if (root.parentElement) root.parentElement.style.justifyContent = 'flex-start';
    Object.assign(root.style, { flex: '1', minHeight: '0', display: 'flex', flexDirection: 'column' });
    const wrap = el('div', 'rf');
    root.append(wrap);

    const top = el('div', 'rf-top');
    const dots = el('div', 'rf-dots');
    const depthEl = el('div', 'rf-stat');
    const scoreEl = el('div', 'rf-stat');
    top.append(depthEl, dots, scoreEl);
    const shaft = el('div', 'rf-shaft');
    const pick = el('div', 'rf-pick', '⛏️');
    shaft.append(pick);
    const card = el('div', 'rf-card scroll-y');
    wrap.append(top, shaft, card);

    let mode, rounds, round, score, depth, results, timer, timeLeft, current, acceptingNext;

    function setHud() {
      depthEl.innerHTML = `<small>DEPTH</small>${depth}m`;
      scoreEl.innerHTML = `<small>SCORE</small>${score}`;
      dots.replaceChildren(...Array.from({ length: ROUNDS }, (_, i) => {
        const d = el('i');
        if (results[i]) { d.textContent = TIERS[results[i].tier].emoji; d.className = 'done'; }
        else if (i === round && current) d.className = 'now';
        return d;
      }));
      pick.style.left = `${Math.min(96, (depth / (ROUNDS * 100)) * 100)}%`;
      api.setStat('Score', score);
    }

    function clearTimer() { clearInterval(timer); timer = null; }

    // ---------- screens ----------

    function home() {
      clearTimer();
      current = null;
      results = []; score = 0; depth = 0; round = 0;
      setHud();
      const daily = load(DAILY_KEY, null);
      const doneToday = daily && daily.date === todayStr();
      card.replaceChildren(
        el('h2', 'rf-title', 'Rare Find'),
        el('p', 'rf-sub', 'Seven prompts. Name the rarest valid answer you can for each one. Common answers barely scratch the dirt — deep cuts strike gold, and one Diamond answer is hidden in every prompt.'),
        tierLegend(),
      );
      const btns = el('div', 'rf-buttons');
      const dailyBtn = el('button', 'btn', doneToday ? `Daily Dig #${dailyNumber()} — see results` : `Daily Dig #${dailyNumber()}`);
      dailyBtn.onclick = () => (doneToday ? summary(daily.results, daily.score, 'daily', true) : start('daily'));
      const endlessBtn = el('button', 'btn secondary', 'Endless dig');
      endlessBtn.onclick = () => start('endless');
      btns.append(dailyBtn, endlessBtn);
      card.append(btns);
      if (doneToday) card.append(el('p', 'rf-note', 'A new Daily Dig unlocks at midnight. Endless digs never run out.'));
    }

    function tierLegend() {
      const box = el('div', 'rf-legend');
      for (const t of ['dirt', 'fool', 'copper', 'silver', 'gold', 'gem']) {
        const row = el('div', 'rf-legend-row');
        row.append(el('span', 'rf-em', TIERS[t].emoji), el('b', '', TIERS[t].name), el('span', 'rf-pts', `${TIERS[t].points}`));
        box.append(row);
      }
      return box;
    }

    function start(m) {
      mode = m;
      if (mode === 'daily') rounds = seededPick(todayStr(), ROUNDS);
      else {
        const recent = load(RECENT_KEY, []);
        const pool = PROMPTS.map((_, i) => i).filter((i) => !recent.includes(i));
        const src = pool.length >= ROUNDS ? pool : PROMPTS.map((_, i) => i);
        rounds = src.sort(() => Math.random() - 0.5).slice(0, ROUNDS);
        save(RECENT_KEY, [...rounds, ...recent].slice(0, 14));
      }
      results = []; score = 0; depth = 0; round = 0;
      beep(392, 0.08, { type: 'triangle' });
      ask();
    }

    function ask() {
      current = PROMPTS[rounds[round]];
      setHud();
      const form = el('form', 'rf-form');
      const input = el('input', 'rf-input');
      Object.assign(input, { type: 'text', placeholder: 'Type your answer…', autocomplete: 'off', spellcheck: false, enterKeyHint: 'go' });
      input.setAttribute('autocapitalize', 'off');
      input.setAttribute('autocorrect', 'off');
      const go = el('button', 'btn', 'Dig');
      go.type = 'submit';
      form.append(input, go);
      const bar = el('div', 'rf-timer');
      const fill = el('i');
      bar.append(fill);
      const secs = el('div', 'rf-secs');
      const tries = el('div', 'rf-tries');
      const misses = [];
      card.replaceChildren(
        el('div', 'rf-round', `${mode === 'daily' ? `DAILY #${dailyNumber()}` : 'ENDLESS'} · PROMPT ${round + 1} OF ${ROUNDS}`),
        el('h2', 'rf-prompt', current.prompt),
        bar, secs, form, tries,
      );
      form.onsubmit = (e) => {
        e.preventDefault();
        const value = input.value.trim();
        if (!value) { input.focus(); return; }
        if (judge(current, value)) { answer(value, false, misses); return; }
        // Not on the list: no penalty, just try something else while the clock runs.
        if (!misses.some((m) => norm(m) === norm(value))) misses.push(value);
        tries.replaceChildren(
          el('span', 'rf-tries-label', 'Not on the map — try another:'),
          ...misses.map((m) => el('s', 'rf-miss', m)),
        );
        input.value = '';
        input.classList.remove('shake');
        void input.offsetWidth; // restart the shake animation
        input.classList.add('shake');
        input.focus({ preventScroll: true });
        beep(160, 0.12, { type: 'square', vol: 0.03, slide: -60 });
      };
      input.focus({ preventScroll: true });

      timeLeft = SECONDS;
      const tick = () => {
        fill.style.width = `${(timeLeft / SECONDS) * 100}%`;
        fill.classList.toggle('low', timeLeft <= 5);
        secs.textContent = `${Math.ceil(timeLeft)}s`;
      };
      tick();
      clearTimer();
      const t0 = performance.now();
      timer = setInterval(() => {
        timeLeft = Math.max(0, SECONDS - (performance.now() - t0) / 1000);
        tick();
        if (timeLeft <= 5 && Math.abs(timeLeft - Math.round(timeLeft)) < 0.06) beep(900, 0.04, { type: 'sine', vol: 0.025 });
        if (timeLeft <= 0) answer(judge(current, input.value) ? input.value : '', true, misses);
      }, 100);
    }

    function answer(raw, timedOut = false, misses = []) {
      if (!current) return;
      clearTimer();
      const p = current;
      current = null;
      const hit = raw.trim() ? judge(p, raw) : null;
      const tier = hit ? hit.tier : (raw.trim() ? 'miss' : 'timeout');
      const T = TIERS[tier];
      score += T.points;
      depth += T.depth;
      results[round] = { prompt: p.prompt, answer: raw.trim(), matched: hit ? hit.display : null, tier };
      setHud();
      if (tier === 'miss' || tier === 'timeout') noise(0.25, 0.06);
      else {
        const notes = [262, 330, 392, 523, 659, 784];
        const n = ORDER.indexOf(tier) + 1;
        for (let i = 0; i < n; i++) beep(notes[i], 0.12, { type: 'triangle', vol: 0.05, delay: i * 0.07 });
      }

      const res = el('div', `rf-result t-${tier}`);
      res.style.setProperty('--tier', T.color);
      res.append(
        el('div', 'rf-big', T.emoji),
        el('div', 'rf-tier', T.name),
        el('div', 'rf-points', `+${T.points}`),
        el('p', 'rf-blurb', T.blurb),
      );
      if (raw.trim()) {
        const yours = el('p', 'rf-yours');
        yours.textContent = hit && norm(hit.display) !== norm(raw) ? `You said “${raw.trim()}” (counted as ${hit.display})` : `You said “${raw.trim()}”`;
        res.append(yours);
      } else if (timedOut) res.append(el('p', 'rf-yours', misses.length ? `Time ran out. You tried: ${misses.join(', ')}` : 'No answer in time.'));

      const reveal = el('div', 'rf-reveal');
      const gemName = p.gem.split('=')[0];
      reveal.append(el('div', '', `💎 The Diamond: ${gemName}`));
      const gold = examples(p, 'gold', 3);
      const silver = examples(p, 'silver', 3);
      if (gold.length) reveal.append(el('div', '', `🟡 Gold finds: ${gold.join(', ')}`));
      if (silver.length) reveal.append(el('div', '', `⚪ Silver finds: ${silver.join(', ')}`));

      const next = el('button', 'btn', round + 1 < ROUNDS ? 'Next prompt' : 'See results');
      next.onclick = () => { if (acceptingNext) advance(); };
      card.replaceChildren(el('div', 'rf-round', `PROMPT ${round + 1} OF ${ROUNDS} · ${p.prompt.toUpperCase()}`), res, reveal, next);
      next.focus({ preventScroll: true });
      // Ignore the Enter press that submitted the answer, then let Enter continue.
      acceptingNext = false;
      setTimeout(() => { acceptingNext = true; }, 350);
    }

    function advance() {
      round++;
      if (round < ROUNDS) ask();
      else finish();
    }

    function finish() {
      const isBest = api.submitScore(score);
      if (mode === 'daily') save(DAILY_KEY, { date: todayStr(), results, score });
      summary(results, score, mode, false, isBest);
    }

    function summary(res, total, m, revisit, isBest = false) {
      current = null;
      results = res; score = total; depth = res.reduce((d, r) => d + TIERS[r.tier].depth, 0); round = ROUNDS;
      setHud();
      const best = api.getBest();
      const list = el('div', 'rf-list');
      res.forEach((r) => {
        const row = el('div', 'rf-row');
        row.append(el('span', 'rf-em', TIERS[r.tier].emoji), el('span', 'rf-q', r.prompt.replace(/^Name (a|an|something) ?/i, '')),
          el('span', 'rf-a', r.matched || r.answer || '—'), el('span', 'rf-pts', `${TIERS[r.tier].points}`));
        list.append(row);
      });
      const title = m === 'daily' ? `Daily Dig #${dailyNumber()}` : 'Endless dig';
      let bestLine = '';
      if (!revisit) bestLine = isBest ? '🏆 New best score!' : best !== null ? `Best: ${best} · ${Math.max(0, best - total)} away from beating it` : '';
      const share = el('button', 'btn secondary', 'Share result');
      share.onclick = async () => {
        const text = `💎 Rare Find ${m === 'daily' ? `Daily #${dailyNumber()}` : '(endless)'} — ${total} pts, ${depth}m deep\n${res.map((r) => TIERS[r.tier].emoji).join('')}`;
        try {
          if (navigator.share) await navigator.share({ text });
          else { await navigator.clipboard.writeText(text); share.textContent = 'Copied!'; }
        } catch { /* cancelled */ }
      };
      const again = el('button', 'btn', 'Endless dig');
      again.onclick = () => start('endless');
      const homeBtn = el('button', 'btn secondary', 'Menu');
      homeBtn.onclick = home;
      const btns = el('div', 'rf-buttons');
      btns.append(again, share, homeBtn);
      card.replaceChildren(
        el('div', 'rf-round', title.toUpperCase()),
        el('div', 'rf-total', `${total}`),
        el('div', 'rf-sub center', `points · dug ${depth}m deep`),
        bestLine ? el('p', `rf-best${isBest ? ' new' : ''}`, bestLine) : '',
        el('div', 'rf-emoji', res.map((r) => TIERS[r.tier].emoji).join('')),
        list,
        btns,
      );
      if (isBest) [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.14, { type: 'triangle', delay: i * 0.09 }));
    }

    results = [];
    home();

    return () => {
      clearTimer();
    };
  },
};

// Exposed for tests.
export const _test = { judge, norm, singular };
