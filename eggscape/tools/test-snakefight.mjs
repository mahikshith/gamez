// Snake fights (mykee 2026-12-03). STANDING RULE: two snakes are dazed ONLY by a head-on crash, face to face; a head
// at another snake's tail or body never dazes ("or else they keep stalling every single time"). And the venom duel
// (sim.js DUEL card): two snakes that SEE each other's faces rear up, hiss and spit; the one hit goes drowsy.
import { Sim, DT } from '../src/sim/sim.js';
import { LEVELS } from '../src/data/levels.js';
import { mixLevel } from '../src/data/twists.js';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const L = mixLevel(LEVELS[15], { rule: 'brawl' }); // vault 16, two snakes (a hunter and a greedy one), thorns on every way out
// a staged meeting: both snakes laid along channel `c` (or straight across it), heads at the given angles
const mid = (sim, c) => (c === 0 ? sim.rings[0].r * 0.45 : (sim.rings[c - 1].r + sim.rings[c].r) / 2);
const lay = (sim, S, a, rad, sign, radial = 0) => { // sign: the way it heads along the channel (+ counter-clockwise); radial: +1 heads outward, -1 inward
  S.a = a; S.rad = rad; S.inside = true; S.wait = 0; S.stun = 0; S.knock = 0; S.back = 0; S.drowsy = 0; S.duel = null; S.strike = 0; S.pts = [];
  for (let k = 0; k < 40; k++) S.pts.push(sim.trailPt(S, {}, radial ? a : a - sign * k * 0.05 / rad, radial ? rad - radial * k * 0.05 : rad));
};
const stage = (da, o = {}) => { // heads `da` radians apart at the top of channel 2, facing each other (or as o says)
  const sim = new Sim(L, { mode: 'medium' }); for (let i = 0; i < 0.5 / DT; i++) sim.step(DT); sim.events.length = 0;
  const [A, B] = sim.snakes, r = mid(sim, 2), top = Math.PI / 2;
  if (typeof da === 'function') da = da(r);
  lay(sim, A, top - da / 2, r, 1); lay(sim, B, top + da / 2, r, o.same ? 1 : -1);
  sim.clashCD = 0; return { sim, A, B };
};
const run = (sim, secs, log = []) => { for (let i = 0; i < secs / DT; i++) { sim.step(DT); for (const e of sim.events) log.push({ ...e, at: sim.t }); sim.events.length = 0; } return log; };
const n = (log, t) => log.filter((e) => e.type === t).length;

{ // 1. a head at a tail: nothing
  const { sim, A, B } = stage((r) => (39 * 0.05 + 0.3) / r, { same: 1 }); // B heads away, A's head is at B's tail end (B's body trails back toward A)
  const tail = B.pts[B.pts.length - 1], gap = Math.hypot(A.pts[0].x - tail.x, A.pts[0].y - tail.y);
  ok(gap < 0.5, `staged: the head is at the other one's tail (${gap.toFixed(2)} m)`);
  ok(sim.duelSees(A, B) === false, 'a snake behind another one\'s tail does not see its face: no duel');
  const log = run(sim, 1.2);
  ok(n(log, 'snakeClash') === 0 && n(log, 'snakeSpot') === 0 && !(A.stun > 0) && !(B.stun > 0) && !(A.drowsy > 0) && !(B.drowsy > 0), 'STANDING RULE: a head at a tail dazes nobody and starts no fight');
}
{ // 2. head-on: the crash, both dazed
  const { sim, A, B } = stage(0.12);
  const log = run(sim, 0.4);
  ok(n(log, 'snakeClash') === 1 && A.stun > 0 && B.stun > 0, 'two heads meeting face to face crash: both dazed');
  ok(n(log, 'snakeSpot') === 0, 'a crash is not a duel');
  ok(sim.rings[sim.rings.length - 1].gaps.some((g) => g.curtain && g.curtain.burning && !g.curtain.venom), 'in a Villain Brawl the crash\'s sparks burn the nearest thorns on the way out');
}
{ // 3. the venom duel
  const { sim, A, B } = stage(0.8);
  ok(A.brain === 'hunter' && B.brain === 'greedy', 'the brawl pair: a hunter and a greedy one');
  ok(sim.duelSees(A, B) === true, 'face to face down one channel: they see each other');
  const log = run(sim, 0.3);
  ok(n(log, 'snakeSpot') === 2 && A.duel && B.duel && sim.spitPhase(A).spot && sim.spitPhase(B).rear > 0, 'both stop, rear up and hiss (the warning)');
  ok(n(log, 'venomSpit') === 0 && n(log, 'venomHit') === 0, 'nothing is spat during the warning');
  const copy = Sim.fromState(L, sim.fullState());
  run(sim, 1.6, log);
  const spits = log.filter((e) => e.type === 'venomSpit'), hits = log.filter((e) => e.type === 'venomHit');
  ok(spits.length === 1 && spits[0].id === A.id && spits[0].at - log[0].at >= 0.6, 'the quicker one (the hunter) spits, after at least 0.6 s of warning');
  ok(hits.length === 1 && hits[0].id === B.id && B.drowsy > 0 && !(A.drowsy > 0), 'the slower one is hit before it can spit, and goes drowsy; the winner does not');
  ok(!(A.stun > 0) && !(B.stun > 0) && n(log, 'snakeClash') === 0, 'drowsy is not the crash\'s daze: nobody is stopped dead');
  ok(!A.duel && !B.duel, 'the duel is over in under two seconds');
  ok(sim.rings[sim.rings.length - 1].gaps.some((g) => g.curtain && g.curtain.burning && g.curtain.venom), 'in a Villain Brawl the venom eats the nearest thorns on the way out');
  run(copy, 1.6);
  { const key = (m) => { const F = m.fullState(); return JSON.stringify([F.snakes, F.clash]); }; // (resting eggs jitter in the last digits after a restore, as they always did: the snakes must match to the bit)
    ok(key(copy) === key(sim), 'a duel saved in the middle plays on exactly the same (the planner can think through it)'); }
  // limits: no second fight straight away, a drowsy snake is left alone
  ok(sim.clashCD > 6, `the next fight of any kind waits (${sim.clashCD.toFixed(1)} s left)`);
  const d0 = B.drowsy; run(sim, d0 + 0.2);
  ok(!(B.drowsy > 0), `drowsiness wears off by itself (${d0.toFixed(1)} s)`);
}
{ // 4. who is left alone
  const { sim, A, B } = stage(0.8); B.drowsy = 3;
  ok(sim.duelSees(A, B) === false, 'a drowsy snake is not spat at again');
  B.drowsy = 0; sim.clashCD = 5; const log = run(sim, 0.5);
  ok(n(log, 'snakeSpot') === 0, 'no duel while the last fight is still fresh');
}
{ // 5. the window: a ring between them hides them; a gap lined up between their faces shows them
  const sim = new Sim(L, { mode: 'medium' }); for (let i = 0; i < 0.5 / DT; i++) sim.step(DT); sim.events.length = 0;
  const [A, B] = sim.snakes, ring = sim.rings[1], g = ring.gaps.find((q) => !q.shut && !q.curtain) || ring.gaps[0];
  const face = (a) => { lay(sim, A, a, mid(sim, 1), 0, 1); lay(sim, B, a, mid(sim, 2), 0, -1); };
  const top = Math.PI / 2; ring.body.setAngle(top - g.a); face(top); // the gap sits at the top, between the two faces
  ok(sim.duelLine(A, B) === true, 'through an open gap between their faces they see each other');
  ring.body.setAngle(top - g.a + (g.len / ring.r) * 0.5 + 0.35); face(top); // the player turns the ring: wall between them
  ok(sim.duelLine(A, B) === false, 'turn the ring so a wall is between them: they do not');
}
{ // 6. a fight must be seen: not at the vault's left and right ends
  const sim = new Sim(L, { mode: 'medium' }); for (let i = 0; i < 0.5 / DT; i++) sim.step(DT);
  const [A, B] = sim.snakes, c = sim.rings.length - 1, r = mid(sim, c);
  lay(sim, A, -0.2, r, 1); lay(sim, B, 0.2, r, -1); sim.clashCD = 0;
  ok(sim.duelSees(A, B) === false, 'no duel at the far right end of the vault (the edge of a phone screen)');
  lay(sim, A, Math.PI / 2 - 0.2, r, 1); lay(sim, B, Math.PI / 2 + 0.2, r, -1);
  ok(sim.duelSees(A, B) === true, 'the same meeting at the top of the vault is a duel');
}
{ // 7. OWN WAY (mykee 2026-12-03 04:31: "if the snakes are brawling and heading together then who follows the eggs"):
  // no snake ever leaves its prey for another snake. Two snakes in sight of each other but not allowed to fight
  // (the last fight is fresh) go on exactly as two snakes that have never heard of duels: each to its own prey.
  const a = stage(0.9), b = stage(0.9); a.sim.clashCD = 99; b.sim.clashCD = 99; b.sim.duelSees = () => false;
  ok(a.sim.duelLine(a.A, a.B) === true, 'staged: two snakes in full sight of each other');
  run(a.sim, 4); run(b.sim, 4);
  const key = (m) => JSON.stringify(m.snakes.map((S) => [S.tgt, +S.a.toFixed(6), +S.rad.toFixed(6)]));
  ok(key(a.sim) === key(b.sim) && a.sim.snakes.every((S) => !S.duel), 'in sight of a rival each snake keeps to its own prey and its own way, step for step');
  const lone = LEVELS.find((l) => Array.isArray(l.snake) ? l.snake.length === 1 : l.snake && !Array.isArray(l.snake)), s1 = new Sim(lone, { mode: 'medium' }); let any = 0;
  for (let i = 0; i < 25 / DT && s1.state === 'play'; i++) { s1.step(DT); for (const e of s1.events) if (e.type === 'snakeSpot' || e.type === 'venomHit') any++; s1.events.length = 0; if (s1.snakes.some((S) => S.duel || S.drowsy > 0)) any++; }
  ok(s1.snakes.length === 1 && any === 0, `a lone snake (level ${lone.id}) knows nothing of all this`);
}
{ // 8. fights never stall the snakes (his complaint about the old rule): rings turning on five brawl vaults for a minute
  let fights = 0, stood = 0, time = 0;
  for (const v of [9, 16, 22, 32, 49]) {
    const sim = new Sim(mixLevel(LEVELS[v - 1], { rule: 'brawl' }), { mode: 'medium' });
    for (let i = 0; i < 60 / DT && sim.state === 'play'; i++) {
      const k = Math.floor(sim.t / 2.5), r = sim.rings[1 + k % (sim.rings.length - 1)]; for (const q of sim.rings) if (q !== r) q.held = false; if (!r.motor) { r.held = true; r.target = r.body.getAngle() + (k % 2 ? -0.4 : 0.4); }
      sim.step(DT); for (const e of sim.events) if (e.type === 'venomHit' || e.type === 'snakeClash') fights++; sim.events.length = 0; for (const S of sim.snakes) { time += DT; if (S.duel || (S.stun > 0 && S.hurt === 'clash')) stood += DT; }
    }
  }
  ok(stood / time < 0.05, `five brawl vaults with the rings turning: ${fights} fights, the snakes stand still for one ${(100 * stood / time).toFixed(1)}% of the time (under 5%)`);
}
console.log(bad ? `Snake fights: ${bad} FAILED` : 'Snake fights: all checks pass');
process.exit(bad ? 1 : 0);
