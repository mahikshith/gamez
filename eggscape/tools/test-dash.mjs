// The dash chick clears its path (0.8.21, src/sim/chicks.js dashStep): node tools/test-dash.mjs
// mykee 2026-12-02: "the dash chick is redundant, it dashes through and does nothing; what if it dashes and clears the
// obstacles in that ring?" No browser. Checks on level 27 (Honey Vents, the first dash level): a dash knocks off every
// thorn it passes, red ones too; thorns it never came near stay; each cluster is reported once with the run's
// direction; the end of the dash reports the count; it works once; and a snapshot taken in the middle of the dash plays
// on to the same vault.
import { Sim, DT } from '../src/sim/sim.js';
import { LEVELS } from '../src/data/levels.js';
import { DASH_T, DASH_REACH, CHICK_R } from '../src/sim/chicks.js';
import { RING_TH } from '../src/sim/geom.js';
const STAGE_A = -90; // deg: low in the vault (as robust at -110 and -70)
import { from60 } from '../src/road.js'; // 2026-12-12: the test names levels by their place on the 60-level road
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const L = LEVELS.find((l) => l.id === from60(27));
const mid = (ring, th) => { const a = ring.body.getAngle() + th.a, r = (th.base + th.tip) / 2, c = ring.body.getPosition(); return { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) }; };
const all = (sim) => sim.rings.flatMap((ring) => ring.thorns.map((th) => ({ ring, th })));
const alive = (sim) => all(sim).filter((q) => q.th.alive).length;
const ev = (sim, type, from = 0) => sim.events.slice(from).filter((e) => e.type === type);

// 2026-12-15 the chicks fall faster (sim/chicks.js CHICK_FALL / CHICK_DRAG): the tiny middle chamber, where a dash only
// bounced about, gave way to a real channel: the chick rests on the floor of the second ring, low in the vault
const stage = () => { // a dash chick at rest on the floor of channel 1
  const sim = new Sim(L, { mode: 'medium' }), e = sim.aliveEggs()[0], R1 = sim.rings[1];
  e.tint = 'dash'; sim.hatch(e);
  const rr = R1.r - RING_TH / 2 - CHICK_R - 0.01, a = (STAGE_A * Math.PI) / 180;
  e.body.setTransform({ x: rr * Math.cos(a), y: rr * Math.sin(a) }, 0); e.body.setLinearVelocity({ x: 0, y: 0 }); e.body.setAwake(true);
  for (let i = 0; i < Math.round(1.2 / DT); i++) sim.step();
  return { sim, e };
};

{ const { sim, e } = stage();
  ok(e.chick && e.chickKind === 'dash' && sim.canTap(e), 'a dash chick, hatched, its power ready');
  const T0 = all(sim).filter((q) => q.th.alive), n0 = alive(sim), ev0 = sim.events.length, near = new Map();
  ok(sim.tapChick(e.id) === true, 'one tap sets it off');
  let mid1 = null;
  for (let i = 0; i < Math.round((DASH_T + 0.3) / DT) && sim.state === 'play'; i++) {
    if (e.powK) for (const q of T0) { if (!q.th.alive) continue; const m = mid(q.ring, q.th), p = e.body.getPosition(), d = Math.hypot(m.x - p.x, m.y - p.y); if (d < (near.get(q.th) ?? 9)) near.set(q.th, d); }
    if (i === Math.round(0.4 / DT)) mid1 = sim.fullState();
    sim.step();
  }
  const gone = T0.filter((q) => !q.th.alive), kept = T0.filter((q) => q.th.alive);
  ok(gone.length >= 1, `the dash knocked thorns off (${gone.length} of ${n0})`);
  ok(gone.some((q) => q.th.kind !== 'blunt'), 'red thorns go too, not only the grey ones');
  ok(kept.every((q) => (near.get(q.th) ?? 9) > CHICK_R + DASH_REACH - 0.02), `no thorn it passed within reach (${(CHICK_R + DASH_REACH).toFixed(2)} m) is left standing`);
  ok(kept.length >= 1 && kept.some((q) => (near.get(q.th) ?? 9) > 1.5), `thorns far from its run stay (${kept.length} left in the vault)`);
  const C = ev(sim, 'chickDashClear', ev0), E = ev(sim, 'chickDashEnd', ev0);
  ok(C.length >= 1 && C.reduce((n, c) => n + c.n, 0) === gone.length, `every thorn gone was reported, a cluster at a time (${C.length} events, ${gone.length} thorns)`);
  ok(C.every((c) => Math.abs(Math.hypot(c.dx, c.dy) - 1) < 1e-6), 'each report carries the direction of the run (for the cut drawn across it)');
  ok(E.length === 1 && E[0].n === gone.length && e.dashN === gone.length, `the end of the dash says how many (${E[0] && E[0].n})`);
  ok(!sim.canTap(e) && sim.tapChick(e.id) !== true, 'it works once');
  const after = alive(sim);
  for (let i = 0; i < Math.round(1.5 / DT) && sim.state === 'play'; i++) sim.step();
  ok(alive(sim) === after, 'once the dash is over it knocks nothing more off');
  // the same run from a snapshot taken 0.4 s into the dash
  const two = Sim.fromState(L, mid1), e2 = two.eggs.find((x) => x.id === e.id);
  for (let i = 0; i < Math.round((DASH_T + 0.3 - 0.4) / DT) + Math.round(1.5 / DT) && two.state === 'play'; i++) two.step();
  ok(alive(two) === after && e2.dashN === e.dashN, `a snapshot taken in the middle of the dash plays on to the same vault (${alive(two)} thorns, ${e2.dashN} cleared)`);
}

{ // an ordinary egg, and a chick that is not dashing, clear nothing
  const { sim, e } = stage(), n0 = alive(sim);
  for (let i = 0; i < Math.round(2 / DT) && sim.state === 'play'; i++) sim.step();
  ok(alive(sim) === n0 && !e.dashN, 'a dash chick that is not dashing clears nothing');
}

console.log(bad ? `${bad} FAILED` : 'Dash: all checks pass');
process.exit(bad ? 1 : 0);
