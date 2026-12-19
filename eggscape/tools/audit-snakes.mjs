// THE SNAKES' OVERLAP AUDIT (2026-12-05). mykee 06:18: "Not just guard, next look up for the levels where 2 or more snakes
// are present and check if overlap or some slop happens and fix". His standing rule: two creatures overlapping is a bug.
// node tools/audit-snakes.mjs [modes] [keys]   e.g.  node tools/audit-snakes.mjs easy,medium,hard road11,trail709
// For EVERY level a player can meet with two or more snakes (snakeLevels: the road, the star trails, the side quests and
// wonder levels, the Daily Twist deck and Lucky Run, which deals from the same deck), it plays the level twice, headless,
// in each mode: once as the planner plays it (tools/planner.mjs, exactly the line of play the proofs see: the worlds it
// picked, one after the other) and once with no input at all (the snakes left alone). At every sim step it measures
//   pair  : every two snakes' bodies, every point against every point (not only heads): under LIMIT x SNAKE_BODY x
//           (size a + size b) is an overlap (as drawn, two bodies touch at SNAKE_BODY x the sizes, sim.js)
//   self  : a body lying across itself (two points more than SELF_ARC m apart along it, closer than the same limit)
//   ring  : a head in a ring's solid wall (not in a gap, a venom hole or a broken piece)
//   nest  : a body over the basket the hen holds
//   chick : a body over a guardian or tower chick's perch
// and prints, per level and run: frames under the limit, the worst distance and its time, and each snake's state then
// (f flee, q quit, b back, k knock, z stun, s shove, d duel, c carried, o outside the vault, w waiting).
// tools/test-snakes-apart.mjs runs it on a fixed set and fails on any pair overlap.
import { Sim, DT } from '../src/sim/sim.js';
import { solve } from './planner.mjs';
import { LEVELS } from '../src/data/levels.js';
import { TRAILS } from '../src/trail.js';
import { WONDER_LEVELS } from '../src/data/wonder-levels.js';
import { DECK } from '../src/data/twistdeck.js';
import { dailyTwist } from '../src/data/twists.js';
import { RING_TH, wrap } from '../src/sim/geom.js';

export const SNAKE_BODY = 0.29, LIMIT = 0.8, SELF_ARC = 1.2, CHICK_R = 0.3;

// how many snakes a level brings in (Guard the Nest: every wave's raiders)
export const snakeCount = (L) => (L.rule === 'guard' && Array.isArray(L.waves) ? L.waves.flat().length : !L.snake ? 0 : Array.isArray(L.snake) ? L.snake.length : 1);
// every level a player can meet with two or more snakes: [{ key, L }]
export function snakeLevels() {
  const out = [], add = (key, L) => { if (L && snakeCount(L) >= 2 && !out.some((o) => o.key === key)) out.push({ key, L }); };
  for (const L of LEVELS) add('road' + L.id, L);
  for (const T of TRAILS) for (const L of T.levels) if (!LEVELS.some((q) => q.id === L.id)) add('trail' + L.id, L); // (2026-12-12: a trail level is a road level now: audited once, as road<id>)
  for (const L of WONDER_LEVELS) add('wonder' + L.id, L); // (the side quests are wonder levels: src/side.js)
  for (const n of DECK) add('deal' + n, dailyTwist(n, LEVELS)); // the Daily Twist and Lucky Run (src/run.js) deal from this deck
  return out;
}

// Every world measures its own steps (sim.__R). The planner goes on from the world it picked (a copy made by Sim.fromState
// from the last one's fullState), so the line it played is the chain of parents back from the world it ended in.
const step0 = Sim.prototype.step, from0 = Sim.fromState, full0 = Sim.prototype.fullState;
let ON = false;
Sim.prototype.step = function (...a) { const r = step0.apply(this, a); if (ON) measure(this, this.__R || (this.__R = tally())); return r; };
Sim.prototype.fullState = function (...a) { const S = full0.apply(this, a); Object.defineProperty(S, '__src', { value: this }); return S; };
Sim.fromState = function (level, S, ...a) { const s = from0.call(this, level, S, ...a); s.__par = S && S.__src; return s; };
const KINDS = ['pair', 'self', 'ring', 'nest', 'chick'];
const tally = () => { const R = { frames: 0 }; for (const k of KINDS) R[k] = { n: 0, nEnd: 0, worst: null }; return R; };
const add = (R, Q) => { R.frames += Q.frames; if (Q.close && (!R.close || Q.close.d / Q.close.need < R.close.d / R.close.need)) R.close = Q.close; for (const k of KINDS) { R[k].n += Q[k].n; R[k].nEnd += Q[k].nEnd; const W = Q[k].worst; if (W && (!R[k].worst || W.d / W.need < R[k].worst.d / R[k].worst.need)) R[k].worst = W; } };

const st = (S, sim) => (S.flee >= 0 ? 'f' : '') + (S.quit ? 'q' : '') + (S.back > 0 ? 'b' : '') + (S.knock > 0 ? 'k' : '') + (S.stun > 0 ? 'z' : '') + (S.shove ? 's' : '') + (S.duel ? 'd' : '') + (S.carried ? 'c' : '') + (S.rad > sim.outerR ? 'o' : '') + (S.wait > 0 ? 'w' : '') || '-';
const box = (P) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const q of P) { if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x; if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y; } return [x0, y0, x1, y1]; };
// the nearest two points of bodies A and B (squared distance and indices), or null when they are further apart than R
function nearest(A, B, R) {
  const a = box(A), b = box(B);
  if (a[0] - b[2] > R || b[0] - a[2] > R || a[1] - b[3] > R || b[1] - a[3] > R) return null;
  let best = R * R, bi = -1, bj = -1;
  for (let i = 0; i < A.length; i++) {
    const p = A[i];
    if (p.x < b[0] - R || p.x > b[2] + R || p.y < b[1] - R || p.y > b[3] + R) continue;
    for (let j = 0; j < B.length; j++) { const dx = B[j].x - p.x, dy = B[j].y - p.y, d = dx * dx + dy * dy; if (d < best) { best = d; bi = i; bj = j; } }
  }
  return bi < 0 ? null : { d: Math.sqrt(best), i: bi, j: bj };
}

// one measure of one world, this step: adds to the tally R
function measure(sim, R) {
  R.frames++;
  const end = sim.state !== 'play';
  const L = sim.snakes.filter((S) => !S.gone && S.pts.length > 1 && !S.carried && !S.warp);
  const under = { pair: 0, self: 0, ring: 0, nest: 0, chick: 0 };
  const note = (k, d, need, info) => {
    under[k] = 1;
    const W = R[k];
    if (!W.worst || d / need < W.worst.d / W.worst.need) W.worst = { d: +d.toFixed(3), need: +need.toFixed(3), t: +sim.t.toFixed(2), end, ...info };
  };
  for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) {
    const A = L[a], B = L[b], need = LIMIT * SNAKE_BODY * ((A.size || 1) + (B.size || 1)), m = nearest(A.pts, B.pts, need / LIMIT * 1.5);
    if (m && (!R.close || m.d / need < R.close.d / R.close.need)) R.close = { d: +m.d.toFixed(3), need: +need.toFixed(3), t: +sim.t.toFixed(2), ids: `${A.id}/${B.id}`, end, st: `${st(A, sim)}/${st(B, sim)}` }; // the closest two bodies came, overlap or not
    if (m && m.d < need) note('pair', m.d, need, { ids: `${A.id}/${B.id}`, at: `${m.i}/${m.j}`, st: `${st(A, sim)}/${st(B, sim)}`, r: +Math.hypot(A.pts[m.i].x, A.pts[m.i].y).toFixed(2) });
  }
  for (const S of L) { // a body across itself (every other point: a fold is wider than that)
    const T = S.pts, need = LIMIT * SNAKE_BODY * 2 * (S.size || 1), gap = Math.ceil(SELF_ARC / 0.05);
    for (let i = 0; i + gap < T.length; i += 2) for (let j = i + gap; j < T.length; j += 2) {
      const d = Math.hypot(T[i].x - T[j].x, T[i].y - T[j].y);
      if (d < need) { note('self', d, need, { ids: '' + S.id, at: `${i}/${j}`, st: st(S, sim) }); i = T.length; break; }
    }
  }
  for (const S of L) { // a head in a ring's solid wall
    const h = S.pts[0], r = Math.hypot(h.x, h.y);
    for (const ring of sim.rings) {
      if (ring.prof || Math.abs(r - ring.r) > RING_TH / 2) continue;
      const la = wrap(Math.atan2(h.y, h.x) - ring.body.getAngle());
      const inSeg = ring.segs.some((g) => g.alive && wrap(la - g.a0) > 0.02 && wrap(g.a1 - la) > 0.02 && wrap(g.a1 - g.a0) > 0);
      const inHole = (sim.venomHoles ? sim.venomHoles(ring) : []).some((g) => Math.abs(wrap(la - g.a)) < (g.len || 0.5) / (2 * ring.r));
      if (inSeg && !inHole) note('ring', Math.abs(r - ring.r), RING_TH / 2, { ids: '' + S.id, st: st(S, sim), ring: ring.i });
    }
  }
  if (sim.nest) { // the basket the hen holds (its walls stand 0.5 m high)
    const p = sim.nest.getPosition(), w = sim.nestW / 2, gy = sim.gy || 1;
    for (const S of L) {
      const m = LIMIT * SNAKE_BODY * (S.size || 1);
      for (const q of S.pts) {
        const dx = Math.max(0, Math.abs(q.x - p.x) - w), dy = Math.max(0, gy > 0 ? Math.max(p.y - q.y, q.y - (p.y + 0.5)) : Math.max(q.y - p.y, p.y - 0.5 - q.y)), d = Math.hypot(dx, dy);
        if (d < m) { note('nest', d, m, { ids: '' + S.id, st: st(S, sim) }); break; }
      }
    }
  }
  for (const G of sim.rogues || []) { // a guardian's or a tower chick's perch
    if (G.ph === 'gone' || G.ph === 'out') continue;
    const P = sim.roguePerch(G);
    for (const S of L) {
      const m = LIMIT * (SNAKE_BODY * (S.size || 1) + CHICK_R), q = nearest(S.pts, [P], m);
      if (q) note('chick', q.d, m, { ids: `${S.id}/${G.ours ? 'tower' : 'guardian'}${G.id}`, st: st(S, sim) });
    }
  }
  for (const k in under) if (under[k]) { R[k].n++; if (end) R[k].nEnd++; }
}

// audit one level in one mode with one input ('planner' | 'none'); returns the tally
export function auditLevel(L, { mode = 'medium', input = 'planner', aggro = 1, cap = 400, depth2 = false } = {}) {
  const R = tally();
  ON = true;
  try {
    if (input === 'planner') {
      // as the proofs do: the plain planner, then the deeper one if that one did not win (its line is the one measured)
      let r = null;
      for (const d2 of depth2 ? [true] : [false, true]) { r = solve(L, { mode, aggro, depth2: d2, sim: true }); r.d2 = d2; if (r.state === 'won' && r.saved >= (L.target || 1)) break; }
      for (let s = r.sim; s; s = s.__par) if (s.__R) add(R, s.__R);
      R.result = `${r.state} ${r.saved}/${r.total} t${r.t}${r.d2 ? ' d2' : ''}`;
    } else {
      const s = new Sim(L, { mode, aggro });
      for (let i = 0; i < cap / DT && s.state !== 'won' && s.state !== 'failed'; i++) {
        if (s.state === 'play' && L.rule !== 'guard' && s.timeLeft <= 0) break;
        for (const r of s.rings) if (!r.motor) r.target = r.body.getAngle();
        s.step(); s.events.length = 0;
      }
      add(R, s.__R || tally());
      const t = s.stats(); R.result = `${s.state} ${t.saved}/${t.total} t${s.t.toFixed(1)}`;
    }
  } finally { ON = false; }
  return R;
}

export const line = (key, mode, input, R) => {
  const w = (k) => { const W = R[k].worst; return R[k].n ? `${k} ${R[k].n}${R[k].nEnd ? `(${R[k].nEnd} end)` : ''} worst ${W.d}<${W.need} t${W.t} ${W.ids || ''} ${W.at || ''} [${W.st}]${W.r != null ? ' r' + W.r : ''}${W.ring != null ? ' ring' + W.ring : ''}` : `${k} 0`; };
  return `${key.padEnd(9)} ${mode.padEnd(6)} ${input.padEnd(7)} ${R.result.padEnd(21)} frames ${String(R.frames).padStart(5)} | closest ${R.close ? `${R.close.d}/${R.close.need} t${R.close.t} ${R.close.ids} [${R.close.st}]` : '-'} | ${w('pair')} | ${w('self')} | ${w('ring')} | ${w('nest')} | ${w('chick')}`;
};

if (import.meta.url === `file://${process.argv[1]}`) {
  const modes = (process.argv[2] || 'easy,medium,hard').split(','), keys = process.argv[3] ? process.argv[3].split(',') : null;
  const inputs = (process.env.INPUT || 'planner,none').split(',');
  const all = snakeLevels();
  console.log(`levels with two or more snakes: ${all.map((o) => `${o.key} (${snakeCount(o.L)})`).join(', ')}`);
  let bad = 0;
  for (const { key, L } of all) {
    if (keys && !keys.includes(key)) continue;
    for (const mode of modes) for (const input of inputs) {
      const t0 = Date.now(), R = auditLevel(L, { mode, input });
      if (R.pair.n) bad++;
      console.log(line(key, mode, input, R) + ` (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
    }
  }
  console.log(`AUDIT ${bad ? 'OVERLAP' : 'CLEAN'} ${bad} run(s) with two snakes overlapping`);
}
