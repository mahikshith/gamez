// The sun chick's own power (0.8.21, src/sim/chicks.js sunRoar): node tools/test-sunroar.mjs
// The gold flame's chick has a tap power that no other chick has. No browser. Checks: it is ready once hatched; one tap
// knocks out every snake in the vault, wherever it is, for longer than a glow flash; it burns no thorn and pushes no
// egg (that is the glow chick's flash); it works once; a glow chick still flashes; a sun chick that reached the nest
// keeps its roar; and a snapshot taken while the villains are down plays on the same.
import { Sim, DT } from '../src/sim/sim.js';
import { LEVELS } from '../src/data/levels.js';
import { ROAR_T, GLOW_R } from '../src/sim/chicks.js';
import { from60 } from '../src/road.js'; // 2026-12-12: the test names levels by their place on the 60-level road
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const mk = (id = 11) => new Sim(LEVELS.find((l) => l.id === from60(id)), { mode: 'medium' });
const run = (sim, sec) => { for (let i = 0; i < Math.round(sec / DT) && sim.state === 'play'; i++) sim.step(); };
const thorns = (sim) => sim.rings.reduce((n, r) => n + r.thorns.filter((t) => t.alive).length, 0);
const until = (sim, f, max = 60) => { for (let i = 0; i < max / DT && sim.state === 'play' && !f(); i++) sim.step(); return f(); };
const ev = (sim, type, from = 0) => sim.events.slice(from).filter((e) => e.type === type);

{ const sim = mk(), e = sim.aliveEggs()[0];
  sim.hatch(e);
  ok(e.chickKind === 'peck' && sim.canTap(e), 'the gold flame chick hatches with its power ready');
  const both = until(sim, () => sim.snakes.filter((S) => S.inside && S.pts.length > 4).length >= 2);
  ok(both, `both snakes of level 11 are in the vault (${sim.snakes.map((S) => (S.inside ? 'in' : 'out')).join(', ')})`);
  const p = e.body.getPosition(), far = Math.max(...sim.snakes.map((S) => Math.hypot(S.pts[0].x - p.x, S.pts[0].y - p.y)));
  const th0 = thorns(sim), n0 = sim.events.length, others = sim.aliveEggs().filter((x) => x !== e).map((x) => ({ x, v: x.body.getLinearVelocity().clone() }));
  ok(sim.tapChick(e.id) === true, 'one tap sets it off');
  const R = ev(sim, 'chickRoar', n0);
  ok(R.length === 1 && R[0].n >= 2 && ev(sim, 'chickFlash', n0).length === 0, `it is a roar, not a flash, and it counts both snakes (${R[0] && R[0].n})`);
  ok(sim.snakes.every((S) => S.daze >= ROAR_T - 0.01), `every snake is down for ${ROAR_T} s, the far one ${far.toFixed(1)} m away too (a flash reaches ${GLOW_R} m)`);
  ok(far > GLOW_R + 0.2, `the far snake was out of a flash's reach (${far.toFixed(1)} m)`);
  ok(thorns(sim) === th0, `no thorn is burnt (${th0} before, ${thorns(sim)} after)`);
  ok(others.every((o) => { const v = o.x.body.getLinearVelocity(); return Math.hypot(v.x - o.v.x, v.y - o.v.y) < 1e-9; }), 'no egg is pushed');
  ok(!sim.canTap(e) && sim.tapChick(e.id) === false, 'it works once');
  run(sim, 1);
  const S = sim.snapshot(), twin = Sim.fromState(LEVELS.find((l) => l.id === from60(11)), S, { mode: 'medium' });
  run(sim, 2); run(twin, 2);
  ok(sim.snakes.every((s, i) => Math.abs(s.daze - twin.snakes[i].daze) < 1e-9 && Math.abs(s.pts[0].x - twin.snakes[i].pts[0].x) < 1e-6), 'a snapshot taken while they are down plays on the same');
  run(sim, ROAR_T);
  ok(sim.snakes.every((s) => !(s.daze > 0)), 'they get up again'); }
{ const sim = mk(), e = sim.aliveEggs()[0];
  e.tint = 'glow'; sim.hatch(e);
  run(sim, 0.5); const n0 = sim.events.length;
  sim.tapChick(e.id);
  ok(ev(sim, 'chickFlash', n0).length === 1 && ev(sim, 'chickRoar', n0).length === 0, 'a glow chick still flashes (its own power, untouched)'); }
{ const sim = mk(), e = sim.aliveEggs()[0];
  sim.hatch(e);
  until(sim, () => sim.snakes.some((S) => S.inside && S.pts.length > 4));
  e.saved = true; // home with the power unused: it is kept (banked)
  const n0 = sim.events.length;
  ok(sim.banked().length === 1 && sim.fireBanked() === true && ev(sim, 'chickRoar', n0).length === 1 && ev(sim, 'chickFlash', n0).length === 0, 'a sun chick in the nest keeps its roar');
  ok(sim.snakes.filter((S) => S.inside).every((S) => S.daze >= ROAR_T - 0.01), 'and that roar knocks the snakes out too'); }
{ const have = LEVELS.filter((L) => (L.orbs || []).some((o) => (o.type || o.t) === 'fire_gold')).map((L) => L.id);
  ok(have.length >= 4, `levels with the gold flame: ${have.join(', ')}`); }
console.log(bad ? `\n${bad} FAILED` : '\nsun roar: all good');
process.exit(bad ? 1 : 0);
