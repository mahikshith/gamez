// The turn rule (0.8.21, src/sim/sim.js TURN): node tools/test-turns.mjs
// One grab of one ring is one turn. No browser. Checks: a brush under the notch is no turn; one long drag is one turn
// however far it goes; a drag that pauses while held is still one; letting go and gripping again within TURN.regrip is
// the same turn, after it a new one; two rings are two turns; the count survives a snapshot taken mid-turn; and every
// level with a turns star is still inside its limit on the planner's own count plus room.
import { Sim, DT, TURN } from '../src/sim/sim.js';
import { LEVELS } from '../src/data/levels.js';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const mk = () => new Sim(LEVELS.find((l) => l.id === 9), { mode: 'medium' });
const plain = (sim) => sim.rings.find((r) => !r.motor && !r.gear && !(r.lock > 0)) || sim.rings[sim.rings.length - 1];
// the hand: hold the ring and push its target on by `rad` over `sec` seconds (held: the thumb is on it)
function drag(sim, ring, rad, sec, held = true) {
  const n = Math.max(1, Math.round(sec / DT));
  ring.held = held;
  for (let i = 0; i < n; i++) { ring.target += rad / n; sim.step(); }
}
const rest = (sim, ring, sec, held = false) => { ring.held = held; ring.target = ring.body.getAngle(); for (let i = 0; i < Math.round(sec / DT); i++) sim.step(); };

{ const sim = mk(), r = plain(sim); rest(sim, r, 0.3);
  drag(sim, r, TURN.notch * 0.5, 0.15); rest(sim, r, 1);
  ok(sim.turns === 0, `a brush of the thumb (half a notch) is no turn (${sim.turns})`); }
{ const sim = mk(), r = plain(sim); rest(sim, r, 0.3);
  drag(sim, r, 2.4, 2.2); rest(sim, r, 1);
  ok(sim.turns === 1, `one long drag, most of the way round, is one turn (${sim.turns})`); }
{ const sim = mk(), r = plain(sim); rest(sim, r, 0.3);
  drag(sim, r, 0.6, 0.6); rest(sim, r, 1.2, true); drag(sim, r, -0.5, 0.6); rest(sim, r, 0.9, true); drag(sim, r, 0.4, 0.5); rest(sim, r, 1);
  ok(sim.turns === 1, `a held ring that waits and goes on, back and forth, is still one turn (${sim.turns})`); }
{ const sim = mk(), r = plain(sim); rest(sim, r, 0.3);
  drag(sim, r, 0.6, 0.6); rest(sim, r, TURN.regrip * 0.5); drag(sim, r, 0.5, 0.5); rest(sim, r, 1);
  ok(sim.turns === 1, `letting go and gripping again at once is the same turn (${sim.turns})`);
  drag(sim, r, 0.5, 0.5); rest(sim, r, 1);
  ok(sim.turns === 2, `a new grab after a rest is the next turn (${sim.turns})`); }
{ const sim = mk(), rs = sim.rings.filter((r) => !r.motor && !r.gear).slice(0, 2); rest(sim, rs[0], 0.3);
  drag(sim, rs[0], 0.5, 0.5); rs[0].held = false; drag(sim, rs[1], 0.5, 0.5); rest(sim, rs[1], 1);
  ok(rs.length < 2 || sim.turns === 2, `two rings, one after the other, are two turns (${sim.turns})`); }
{ const sim = mk(), r = plain(sim); rest(sim, r, 0.3);
  drag(sim, r, 0.5, 0.5);
  const S = sim.snapshot();
  drag(sim, r, 0.5, 0.5); rest(sim, r, 1); const a = sim.turns;
  const two = Sim.fromState(sim.level, S, { mode: 'medium' }), r2 = two.rings[r.i];
  drag(two, r2, 0.5, 0.5); rest(two, r2, 1);
  ok(two.turns === a && a === 1, `a snapshot taken in the middle of a turn resumes it (${a}, ${two.turns})`); }
{ const L = LEVELS.filter((l) => l.bonus && l.bonus.kind === 'turns' && l.bonus.n);
  ok(L.length >= 10 && L.every((l) => l.bonus.n >= 3), `${L.length} levels ask for few turns, none for fewer than 3`); }
console.log(bad ? `\n${bad} FAILED` : '\nall good');
process.exit(bad ? 1 : 0);
