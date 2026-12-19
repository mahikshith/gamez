// A snake never stands idle (mykee 2026-12-03 17:23, level 7 Bramble Path: "the snake was completely stuck ... not
// moving at all"). Where every way through a ring is sealed (a thorn curtain, a shut door, a grate) it paces in front
// of the sealed gap and hisses at it (sim.js PROWL, event snakeProwl); it still never crosses a live curtain, and it
// goes in as soon as the curtain is gone.
import { Sim, DT } from '../src/sim/sim.js';
import { LEVELS } from '../src/data/levels.js';
import { FURY } from '../src/sim/fury.js';
import { from60 } from '../src/road.js'; // 2026-12-12: the test names levels by their place on the 60-level road
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const busy = (S) => S.stun > 0 || S.wait > 0 || S.spit || S.duel || S.back > 0 || S.rival > 0 || S.strike > 0 || S.knock > 0;
// the longest time (s) each snake that is inside and free stands on one spot, sampled twice a second
const watch = (sim, secs, each) => {
  const st = sim.snakes.map(() => ({ last: null, still: 0, worst: 0 }));
  for (let i = 0; i < secs / DT && sim.state === 'play'; i++) {
    if (each) each(sim, i);
    sim.step(DT);
    if (i % Math.round(0.5 / DT) === 0) sim.snakes.forEach((S, k) => {
      const h = S.pts && S.pts[0], T = st[k]; if (!h || !S.inside || S.gone) return;
      if (T.last && !busy(S) && Math.hypot(h.x - T.last.x, h.y - T.last.y) < 0.01) { T.still += 0.5; T.worst = Math.max(T.worst, T.still); } else T.still = 0;
      T.last = { x: h.x, y: h.y };
    });
  }
  return Math.max(0, ...st.map((T) => T.worst));
};

{ // 1. level 7: the ring with the thorn curtain keeps it out, and it paces and hisses there. (Since FURY, 2026-12-04, a
  // snake kept out that long melts its own way in through plain wall after its patience, sim/fury.js: the prowl itself is
  // held here with that rule off; the line after it holds what FURY does on the same level.)
  FURY.off = true;
  for (const mode of ['easy', 'medium', 'hard']) {
    const sim = new Sim(LEVELS[from60(7) - 1], { mode }), S = sim.snakes[0];
    let hiss = 0, deep = 9, span = [9, -9];
    const worst = watch(sim, 45, (sim) => { for (const e of sim.events) if (e.type === 'snakeProwl') hiss++; sim.events.length = 0; if (S.inside) { deep = Math.min(deep, sim.chAt(S.rad)); if (hiss && sim.chAt(S.rad) === 3) { span[0] = Math.min(span[0], S.a); span[1] = Math.max(span[1], S.a); } } });
    ok(worst <= 1.5, `level 7 ${mode}: the snake never stands still (longest ${worst} s)`);
    ok(hiss >= 2, `level 7 ${mode}: it hisses at the thorn curtain (${hiss} times in 45 s)`);
    ok(deep === 3, `level 7 ${mode}: it does not cross the live curtain (deepest channel ${deep})`);
    ok((span[1] - span[0]) * S.rad > 1.5, `level 7 ${mode}: after its first hiss it paces along the ring (${((span[1] - span[0]) * S.rad).toFixed(1)} m)`);
  }
  FURY.off = false;
  const sim = new Sim(LEVELS[from60(7) - 1], { mode: 'medium' }), S = sim.snakes[0], C = sim.rings[2].gaps[0].curtain;
  let hiss = 0, hole = -1, inAt = -1;
  for (let i = 0; i < 45 / DT && sim.state === 'play' && inAt < 0; i++) { sim.step(DT); for (const e of sim.events) { if (e.type === 'snakeProwl') hiss++; if (e.type === 'venomHole' && e.fury && hole < 0) hole = sim.t; } sim.events.length = 0; if (S.inside && sim.chAt(S.rad) < 3) inAt = sim.t; }
  ok(hiss >= 1 && hole > 0 && inAt > hole && C.alive, `level 7 medium with FURY: it prowls at the thorns, then melts plain wall (${hole.toFixed(1)} s) and comes in by its hole (${inAt.toFixed(1)} s); the thorns still stand`);
}
{ // 2. the curtain turns with its ring: the snake follows it
  const sim = new Sim(LEVELS[from60(7) - 1], { mode: 'medium' }), S = sim.snakes[0], ring = sim.rings[2];
  watch(sim, 22, (sim) => { sim.events.length = 0; });
  const a0 = ring.body.getAngle();
  ring.held = true; ring.target = a0 + 1.6;
  watch(sim, 14, (sim) => { sim.events.length = 0; });
  const ca = ring.body.getAngle() + ring.gaps[0].a, off = Math.abs(Math.atan2(Math.sin(S.a - ca), Math.cos(S.a - ca)));
  ok(Math.abs(ring.body.getAngle() - a0) > 0.5 && off < 1.2, `the ring turned ${(ring.body.getAngle() - a0).toFixed(2)} rad: the snake is still at its curtain (${off.toFixed(2)} rad from it)`);
}
{ // 3. the curtain gone: it goes in
  const sim = new Sim(LEVELS[from60(7) - 1], { mode: 'medium' }), S = sim.snakes[0];
  watch(sim, 25, (sim) => { sim.events.length = 0; });
  sim.rings[2].gaps[0].curtain.alive = false;
  let t = 0; while (t < 12 && sim.chAt(S.rad) >= 3) { sim.step(DT); sim.events.length = 0; t += DT; }
  ok(sim.chAt(S.rad) < 3, `the curtain gone: the snake is through in ${t.toFixed(1)} s`);
}
{ // 4. every level with a snake, nobody touching the vault: no snake stands idle
  let n = 0, worst = 0, where = '';
  for (const L of LEVELS) {
    if (!L.snake) continue;
    n++;
    const sim = new Sim(L, { mode: 'medium' }), w = watch(sim, 45, (sim) => { sim.events.length = 0; });
    if (w > worst) { worst = w; where = `level ${L.id}`; }
  }
  ok(worst < 3, `${n} levels with a snake: none stands still for 3 s (longest ${worst} s${where ? ', ' + where : ''})`);
}
console.log(bad ? `Prowl: ${bad} FAILED` : 'Prowl: all checks pass');
process.exit(bad ? 1 : 0);
