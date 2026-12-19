// Two snakes never overlap (2026-12-05, mykee 06:18: "look up for the levels where 2 or more snakes are present and check
// if overlap or some slop happens and fix"; his standing rule: two creatures overlapping is a bug).
// 1. Staged: the two causes tools/audit-snakes.mjs found on Guard the Nest. A snake backing off, or leaving (a raider out
//    of hearts, a won level), pulled its tail straight through the snake behind it on the same way; and a snake behind a
//    leaver crawled into it. Now the tail stops at a body (a backing-off ends there), a leaver goes on forward or waits.
// 2. The audit on a fixed set: every level with two or more snakes, one mode each, as the planner plays it and with no
//    input at all (the sim is deterministic: the levels' own seeds). Any two bodies closer than the audit's limit fail.
import { Sim, DT } from '../src/sim/sim.js';
import { LEVELS } from '../src/data/levels.js';
import { from60 } from '../src/road.js';
import { mixLevel } from '../src/data/twists.js';
import { auditLevel, snakeLevels, line, SNAKE_BODY, LIMIT } from './audit-snakes.mjs';
let bad = 0;
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };

// ---- 1. staged
const L = mixLevel(LEVELS[from60(16) - 1], { rule: 'brawl' }); // a vault with two plain snakes (old level 16)
const mid = (sim, c) => (sim.rings[c - 1].r + sim.rings[c].r) / 2;
const lay = (sim, S, a, rad) => { // laid along the channel, heading anticlockwise, head at angle a
  S.a = a; S.rad = rad; S.inside = true; S.wait = 0; S.stun = 0; S.knock = 0; S.back = 0; S.drowsy = 0; S.duel = null; S.strike = 0; S.side = 1; S.pts = [];
  for (let k = 0; k <= Math.ceil(S.len / 0.05); k++) S.pts.push(sim.trailPt(S, {}, a - (k * 0.05) / rad, rad));
};
const gapOf = (A, B) => { let d = 9; for (const p of A.pts) for (const q of B.pts) d = Math.min(d, Math.hypot(p.x - q.x, p.y - q.y)); return d; };
// A ahead, B's head `gap` m behind A's tail on the same way round channel 2
const stage = (gap = 0.7) => {
  const sim = new Sim(L, { mode: 'medium' }); for (let i = 0; i < 0.5 / DT; i++) sim.step(); sim.events.length = 0;
  const [A, B] = sim.snakes, r = mid(sim, 2), top = Math.PI / 2;
  lay(sim, A, top, r); lay(sim, B, top - (A.len + gap) / r, r);
  sim.clashCD = 99; for (const S of [A, B]) S.vsT = 99;
  return { sim, A, B, need: LIMIT * SNAKE_BODY * (A.size + B.size) };
};
const run = (sim, secs, A, B, each) => { let w = 9; for (let i = 0; i < secs / DT && sim.state === 'play'; i++) { if (each) each(); sim.step(); sim.events.length = 0; if (!A.gone && !B.gone) w = Math.min(w, gapOf(A, B)); } return w; };
{ // a snake backing off toward the one behind it stops at its head, and its backing-off ends there
  const { sim, A, B, need } = stage();
  A.back = 4; B.wait = 9; // B lies still behind it
  const a0 = A.a; let lo = a0, endT = -1;
  const w = run(sim, 2.5, A, B, () => { B.wait = 9; lo = Math.min(lo, A.a); if (endT < 0 && !(A.back > 0)) endT = sim.t; });
  ok(w >= need, `backing off: the tail stops at the body behind it (nearest ${w.toFixed(2)} m, limit ${need.toFixed(2)})`);
  ok(lo < a0 - 0.01 && endT > 0 && endT < sim.t - 1, `it backed off a little and its backing-off ended early (${(endT - 0.5).toFixed(2)} s of 4)`);
}
{ // a raider out of hearts leaves: not back through the one behind it, forward instead
  const { sim, A, B, need } = stage();
  A.quit = 1; B.wait = 9;
  const w = run(sim, 2.5, A, B, () => { B.wait = 9; });
  ok(w >= need, `leaving: never back through the snake behind it (nearest ${w.toFixed(2)} m)`);
  ok(A.gone, 'and it has gone (forward, or after a short wait)');
}
{ // the one behind a leaver does not crawl into it while it goes
  const { sim, A, B, need } = stage(0.65);
  A.quit = 1;
  const w = run(sim, 2.5, A, B);
  ok(w >= need, `a snake following a leaver stops at it (nearest ${w.toFixed(2)} m)`);
}
{ // a clash's knock-back stops at the body behind it too
  const { sim, A, B, need } = stage();
  A.knock = 1.5; A.stun = 2; B.wait = 9;
  const w = run(sim, 1.5, A, B, () => { B.wait = 9; });
  ok(w >= need && A.knock === 0, `knocked back: the tail stops at the body behind it (nearest ${w.toFixed(2)} m)`);
}

{ // a ring turned under a body lying in its gap carries it only as far as the body can follow (never a loop round the ring)
  const sim = new Sim(L, { mode: 'medium' }); for (let i = 0; i < 0.5 / DT; i++) sim.step(); sim.events.length = 0;
  const [A, B] = sim.snakes, ring = sim.rings[2], g = ring.gaps[0], ga = ring.body.getAngle() + g.a;
  B.wait = 99; A.wait = 99; A.inside = true; A.pts = [];
  for (let k = 0; k <= 16; k++) A.pts.push(sim.trailPt(A, {}, ga, ring.r - 0.4 + k * 0.05)); // head inside, the body out through the gap
  const r2 = ring.r + 0.4; while (A.pts.length < Math.ceil(A.len / 0.05) + 1) A.pts.push(sim.trailPt(A, {}, ga - ((A.pts.length - 16) * 0.05) / r2, r2));
  A.rad = A.pts[0].r; A.a = ga;
  const pinned = A.pts.filter((q) => q.g === ring.i + 1).length;
  for (let i = 0; i < 1.5 / DT; i++) { for (const r of sim.rings) r.target = r.body.getAngle(); ring.target = ring.body.getAngle() + 0.6; A.wait = B.wait = 99; sim.step(); sim.events.length = 0; }
  let gap = 0; for (let i = 1; i < A.pts.length; i++) gap = Math.max(gap, Math.hypot(A.pts[i].x - A.pts[i - 1].x, A.pts[i].y - A.pts[i - 1].y));
  const turned = Math.abs(wrapA(ring.body.getAngle() + g.a - ga));
  ok(pinned > 3 && turned > 0.5 && gap < 0.3, `ring turned ${(turned * 57.3).toFixed(0)} deg under a body in its gap (${pinned} points in it): the body stays whole (widest step ${gap.toFixed(2)} m)`);
}

// ---- 2. the audit on a fixed set (one mode each, turn about; every level with two or more snakes)
const MODE = { road30: 'easy', road31: 'hard', road71: 'easy', road74: 'medium', road12: 'hard', road13: 'medium' }; // (2026-12-12: old 11, 12, 36, 39 and the Farm trail's Villain Brawl and Guard the Nest, on the 111-level road) // (each mode twice; the quicker of each level's planner runs)
const all = snakeLevels();
ok(all.length >= 6, `the levels with two or more snakes: ${all.map((o) => o.key).join(', ')}`);
const modes = ['easy', 'medium', 'hard'];
if (process.env.QUICK !== '1') all.forEach(({ key, L: lv }, i) => { // (QUICK=1: the staged checks only)
  const mode = MODE[key] || modes[i % 3];
  for (const input of ['planner', 'none']) {
    const R = auditLevel(lv, { mode, input });
    console.log('     ' + line(key, mode, input, R));
    ok(R.pair.n === 0, `${key} ${mode} ${input}: no two snakes overlap`);
  }
});
console.log(bad ? `${bad} FAILED` : 'Snakes apart: all checks pass');
process.exit(bad ? 1 : 0);
