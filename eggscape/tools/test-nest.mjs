// GUARD THE NEST (sim/guard.js, the Farm star trail's ninth stop): node tools/test-nest.mjs   (exits 1 on a failure). No browser.
// (tools/test-guard.mjs is the purchase guard's test, src/guard.js: a different guard.) Each rule of the stop is a check:
// the stop as the trail deals it, no basket (an egg out of the vault is lost), the raiders' hearts and waves, the towers
// (they ride their rings, see a raider's head in reach, warn, throw, land on a fixed mark, each kind's effect, rest by
// mode, never harm an egg, a ring or a tower), giving up, the win (eggs kept are saved, 3 / 4 / 5 kept = 1 / 2 / 3 stars)
// and the loss, the planner's own value, "left alone it is lost" in every mode, and determinism with the snapshot.
import { Sim, DT } from '../src/sim/sim.js';
import { GROUND_ARC } from '../src/sim/powers2.js';
import { GUARD } from '../src/sim/guard.js';
import { ROGUE } from '../src/sim/rogue.js';
import { value, actions } from '../src/sim/search.js';
import { trailById, trailOf } from '../src/trail.js';
import { trailId, from60 } from '../src/road.js'; // 2026-12-12: the trail's stops are road levels (Guard the Nest: level 13)
import * as GL from '../src/goals.js';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const T = trailById(trailId(0, 8)), L = T && T.T.levels[T.k];
const run = (sim, s, hook) => { const log = []; for (let i = 0; i < Math.round(s / DT) && sim.state !== 'won' && sim.state !== 'failed'; i++) { for (const r of sim.rings) r.target = r.body.getAngle(); if (hook && hook(sim, log) === false) break; sim.step(); for (const e of sim.events) log.push({ ...e, at: sim.t }); sim.events.length = 0; } return log; };
const of = (log, type) => log.filter((e) => e.type === type);
// a small stand-in: the same rule on a plain vault, every gap at the top so no egg rolls out, one raider at a time
const mini = (o = {}) => ({ id: 997, theme: 'farm', material: 'wood', spacing: 1.05, eggs: 5, target: 3, seed: 5, rule: 'guard',
  rings: [90, 90, 90, 90].map((a) => ({ gaps: [{ a }] })), rogue: o.rogue || [], waves: o.waves || [[{ delay: 0.5, speed: 0.4, a: 0, size: 0.8, kind: 'fast', brain: 'sneak' }]], ...(o.L || {}) });

// ---- the stop as the trail deals it
{
  const F = trailOf(0);
  ok(!!L && T.k === 8 && F.levels.length === 9 && L.name === 'Guard the Nest' && L.id === trailId(0, 8), `Guard the Nest is the Farm trail's ninth stop (road level ${trailId(0, 8)})`);
  ok(L.rule === 'guard' && L.rings.length === 4 && L.rings.every((r) => !r.shape) && L.twist.vault === from60(6), 'a round four-ring Farm vault (old level 6, now 15), dealt like every stop');
  ok(L.eggs === 5 && L.target === 3 && !L.time && !L.orbs, 'five eggs, three to keep, no clock, no power orbs');
  const R = L.rogue || [];
  ok(R.length === 3 && R.every((q) => q.ours) && R.map((q) => q.k + q.ring).join() === 'freeze1,bomb2,tornado3', 'three towers, his own: Frost on ring 1, Boom on ring 2, Twister on ring 3');
  const W = L.waves || [], brains = (w) => w.map((s) => s.brain).sort().join();
  ok(W.length === 3 && W[0].length === 1 && W[0][0].brain === 'sneak', 'three waves; wave 1 is the lesson: one sneak');
  ok(W[0][0].speed < Math.min(...W[1].concat(W[2]).map((s) => s.speed)), 'the lesson\'s sneak is the slowest raider');
  ok(W[1].length === 2 && !W[1].some((s) => s.brain === 'sneak' || s.brain === 'bruiser') && Math.abs(((W[1][0].a - W[1][1].a + 540) % 360) - 180) >= 150 && W[1][1].delay > W[1][0].delay, 'wave 2: two plain snakes from opposite sides, a few seconds apart');
  { const off = (s) => 180 - Math.abs(((s.a ?? 0) % 360 + 540) % 360 - 180), low = Math.min(...W.flat().map(off)); // (degrees from straight down: a = 0 is the top)
    ok(low >= (GROUND_ARC * 180) / Math.PI + 5, `every raider comes in above the ground (the nearest ${low} deg from straight down; the ground arc is ${Math.round((GROUND_ARC * 180) / Math.PI)} either side, sim/powers2.js)`); }
  ok(W[2].some((s) => s.brain === 'bruiser') && W[2].filter((s) => s.brain === 'sneak').length >= 2 && new Set(W[2].map((s) => s.a)).size >= 3, `wave 3: a bruiser and sneaks from three sides or more (${brains(W[2])})`);
}
// ---- no basket: an egg out of the vault falls and is lost
{
  const sim = new Sim(L, { mode: 'medium' });
  ok(!sim.nest.getFixtureList(), 'the vault has no basket under it');
  const e = sim.eggs[0], R = sim.outerR + GUARD.outR + 0.1;
  const log = run(sim, 0.1, (s) => { if (e.alive) { e.body.setTransform({ x: R, y: 0 }, 0); e.body.setLinearVelocity({ x: 0, y: 0 }); } });
  ok(!e.alive && !e.saved && of(log, 'break').some((q) => q.why === 'lost'), 'an egg that has left the vault is lost');
}
// ---- hearts and waves
{
  const sim = new Sim(L, { mode: 'medium' });
  const specs = L.waves.flat(), own = sim.snakes.map((S, i) => specs[i] && specs[i].hp); // (a spec's own hp: the one boss raider the lead allows, 2026-12-04 stage A2)
  const hp = (b) => sim.snakes.filter((S, i) => S.brain === b && !own[i]).map((S) => S.hp);
  ok(hp('sneak').every((h) => h === 2) && hp('bruiser').every((h) => h === 5) && sim.snakes.filter((S, i) => S.brain !== 'sneak' && S.brain !== 'bruiser' && !own[i]).every((S) => S.hp === 3) && sim.snakes.every((S, i) => !own[i] || S.hp === own[i]), 'hearts: a sneak 2, a plain snake 3, a bruiser 5 (or the spec\'s own)');
  const boss = specs.filter((s) => s.hp);
  ok(boss.length <= 1 && boss.every((s) => s.hp <= 8 && L.waves[2].includes(s)), `at most one boss raider with its own hearts, in wave 3, never over 8 (${boss.map((s) => s.brain + ' ' + s.hp).join() || 'none'})`);
  ok(L.waves.every((w) => w.length <= 4) && specs.length <= 9, `never more than 4 raiders in a wave, 9 in the level (${L.waves.map((w) => w.length).join(' + ')})`);
  ok(GUARD.reach >= 1.1 && GUARD.reach <= 1.8, `a tower's reach is 1.1 to 1.8 m (${GUARD.reach})`);
  ok(sim.snakes.filter((S) => S.wave === 0).length === 1 && sim.snakes.filter((S) => S.wave > 0).every((S) => S.gw && S.wait > 1e6), 'only wave 1 comes at the start; the later waves are held back');
  const S0 = sim.snakes[0];
  run(sim, 6);
  ok(S0.inside && sim.snakes.filter((S) => S.wave > 0).every((S) => !S.inside), 'the lesson\'s sneak has come; nothing of wave 2 yet');
  for (let k = 0; k < 2; k++) sim.guardHit(S0);
  ok(S0.quit && S0.hp === 0, 'at no hearts it gives up');
  const log = run(sim, GUARD.next + 4);
  const gone = of(log, 'guardBeat')[0], w2 = of(log, 'guardWave').find((q) => q.w === 1);
  ok(S0.gone && gone && w2 && Math.abs(w2.at - gone.at - GUARD.next) < 0.05, `it flees for good; the next wave starts ${GUARD.next} s after the last raider of a wave has left`);
  ok(sim.snakes.filter((S) => S.wave === 1).every((S) => !S.gw), 'wave 2 is on its way');
}
// ---- a raider that reaches an egg snatches it and leaves with it: one raider, one egg
{
  const sim = new Sim(mini({ waves: [[{ delay: 0.3, speed: 0.5, a: 0, brain: 'hunter' }], [{ delay: 1, speed: 0.5, a: 0, brain: 'hunter' }]] }), { mode: 'medium' });
  const S = sim.snakes[0];
  const log = run(sim, 40, (s, lg) => { if (of(lg, 'guardFull').length && S.gone) return false; });
  const eat = of(log, 'snakeEat'), full = of(log, 'guardFull')[0];
  ok(eat.length === 1 && full && full.id === S.id && S.quit && S.full && S.hp === S.hp0, 'a raider that reaches an egg eats it, then leaves with its catch (its hearts untouched)');
  ok(S.gone && sim.guardKept() === 4 && sim.state === 'play', 'it flees for good: one egg lost, the raid goes on');
}
// ---- a tower: rides its ring, sees a head in reach, warns, throws, lands on a fixed mark
const tower = (k, mode = 'medium') => {
  const ring = { freeze: 1, bomb: 2, tornado: 3 }[k];
  const sim = new Sim(mini({ rogue: [{ k, ours: true, ring, a: 90 }], waves: [[{ delay: 0.3, speed: 0.4, a: 0, brain: 'hunter', hp: 9 }]] }), { mode });
  return sim;
};
{
  const sim = tower('freeze'), G = sim.rogues[0], p0 = sim.roguePerch(G), ring = sim.rings[1];
  ok(G.ours && Math.abs(Math.hypot(p0.x, p0.y) - ring.r) < 1e-6 && Math.abs(p0.x) < 1e-6 && p0.y > 0, 'a tower sits on its ring, at its angle on the ring');
  ring.body.setTransform({ x: 0, y: 0 }, 0.5);
  const p1 = sim.roguePerch(G);
  ok(Math.abs(Math.atan2(p1.y, p1.x) - (Math.PI / 2 + 0.5)) < 1e-6, 'it turns with its ring');
  ring.body.setTransform({ x: 0, y: 0 }, 0);
  ok(!sim.stkTargets().some((q) => q.type === 'rogue') && sim.rogueThreat(sim.eggs[0]) === 0, 'it is no villain: no strike target, no threat to an egg');
}
for (const k of ['freeze', 'bomb', 'tornado']) {
  const sim = tower(k), G = sim.rogues[0], S = sim.snakes[0];
  let w = null, mark = null;
  const log = run(sim, 20, (s, lg) => { if (!w && (w = of(lg, 'rogueWarn')[0])) mark = { x: G.tx, y: G.ty }; if (of(lg, 'rogueHit').length) return false; });
  const th = of(log, 'rogueThrow')[0], hit = of(log, 'rogueHit')[0], P = sim.roguePerch(G);
  const S0 = { x: w ? w.x : 0, y: w ? w.y : 0 };
  ok(w && Math.hypot(S0.x - P.x, S0.y - P.y) <= GUARD.reach + 0.05, `${k}: it sees a raider's head within ${GUARD.reach} m of its perch`);
  ok(w && th && hit && Math.abs(th.at - w.at - GUARD.warn) < 0.02 && Math.abs(hit.at - th.at - GUARD.fly) < 0.02, `${k}: it winds up ${GUARD.warn} s, the throw flies ${GUARD.fly} s`);
  ok(hit && mark && hit.x === mark.x && hit.y === mark.y && hit.foes === 1, `${k}: the throw lands where the mark was put, and takes the raider`);
  const lost = 9 - S.hp;
  ok(lost === { freeze: 1, bomb: 2, tornado: 1 }[k], `${k}: ${lost} heart${lost > 1 ? 's' : ''} taken`);
  if (k === 'freeze') ok(S.stun >= GUARD.hit.freeze.t - 0.05 && S.hurt === 'ice', 'Frost: frozen where it is for 4 s');
  if (k === 'bomb') ok(Math.hypot(S.pts[0].x, S.pts[0].y) > sim.outerR && S.wait > 3, 'Boom: thrown back outside the vault, and it waits there');
  if (k === 'tornado') ok(S.stun >= GUARD.hit.tornado.t - 0.05 && S.hurt === 'drop' && S.shunT > GUARD.hit.tornado.t, 'Twister: dizzy for 4 s, turned round (it leaves its egg alone a while)');
  ok(G.ph === 'idle' && Math.abs(G.cd - sim.guardRest(k)) < 0.05 && Math.abs(sim.guardRest(k) - GUARD.rest[k]) < 1e-9, `${k}: then it rests ${GUARD.rest[k]} s (Medium)`);
  ok(sim.eggs.every((e) => e.alive && e.cracks === 0) && (!sim.bx || sim.bx.rl.every((r) => !(r.frost > 0) && !(r.spin > 0))), `${k}: no egg harmed, no ring frozen or turned`);
}
{
  const E = new Sim(mini(), { mode: 'easy' }), H = new Sim(mini(), { mode: 'hard' });
  ok(['freeze', 'bomb', 'tornado'].every((k) => E.guardRest(k) < GUARD.rest[k] && H.guardRest(k) > GUARD.rest[k] && H.guardRest(k) <= 9), 'a tower rests less on Easy, longer on Hard, never past 9 s');
}
{ // a throw on a mark with an egg by it: the egg is not touched; a raider far from the mark is not taken; two towers never hit each other
  const sim = new Sim(mini({ rogue: [{ k: 'bomb', ours: true, ring: 2, a: 90 }, { k: 'freeze', ours: true, ring: 1, a: 90 }] }), { mode: 'medium' });
  run(sim, 3);
  const [G, F] = sim.rogues, e = sim.eggs[0], p = e.body.getPosition(), v0 = e.body.getLinearVelocity().length(), P = sim.roguePerch(F);
  G.tx = p.x; G.ty = p.y; sim.towerLand(G);
  G.tx = P.x; G.ty = P.y; sim.towerLand(G);
  ok(e.alive && e.cracks === 0 && Math.abs(e.body.getLinearVelocity().length() - v0) < 1e-6 && F.ph === 'idle' && !(F.cd > 0), 'a throw on an egg or on another tower does nothing to them');
}
// ---- the end: the win keeps every egg still there; too few left is lost at once
{
  const sim = new Sim(mini(), { mode: 'medium' });
  run(sim, 2);
  sim.eggs[0].alive = false; sim.eggs[0].body.setActive(false);
  for (const S of sim.snakes) { S.hp = 1; sim.guardHit(S); }
  run(sim, 3);
  ok(sim.state === 'won' && sim.savedLog.length === 4 && sim.stats().saved === 4, 'every raider gone: won, and the 4 eggs still in the middle are saved');
  const g = GL.levelGoals(L, 1, false, 'hard'), st = (n) => GL.score(g, { won: n >= 3, saved: n, target: 3, total: 5, broken: 5 - n, fled: 0, crackedHome: 0 }).stars;
  ok(st(5) === 3 && st(4) === 2 && st(3) === 1 && st(2) === 0 && GL.starsSound(L, 'medium', false), 'stars: 5 kept three, 4 two, 3 one');
  const f = new Sim(mini(), { mode: 'medium' });
  run(f, 1);
  for (let i = 0; i < 3; i++) { f.eggs[i].alive = false; f.eggs[i].body.setActive(false); }
  run(f, 0.1);
  ok(f.state === 'failing' || f.state === 'failed', 'two eggs left: the level is lost at once');
}
// ---- the planner's own value: eggs kept first, hearts next, a raider near the nest against
{
  const a = new Sim(L, { mode: 'medium' }); run(a, 8);
  const b = Sim.fromState(L, a.fullState()); b.eggs[0].alive = false; b.eggs[0].body.setActive(false);
  const c = Sim.fromState(L, a.fullState()); c.snakes[0].hp--;
  ok(value(b) < value(a) - 3000 && value(c) > value(a), 'an egg lost costs more than any position; a heart taken is worth something');
  ok(actions(a).filter((q) => q.ring >= 0).map((q) => q.ring).filter((r, i, s) => s.indexOf(r) === i).length === 4, 'every ring is a move (each is a wall and a chick\'s ride)');
}
// ---- left alone (no ring turned) it is lost, in every mode
for (const mode of ['easy', 'medium', 'hard']) {
  const sim = new Sim(L, { mode }), per = [0, 0, 0];
  for (const e of of(run(sim, 240), 'snakeEat')) { const S = sim.snakes.find((q) => q.id === e.id); if (S) per[S.wave]++; }
  ok(sim.state === 'failed', `${mode}: left alone it is lost (at ${sim.t.toFixed(0)} s, ${sim.guardKept()} eggs left, wave ${sim.gd.w + 1})`);
  // (the lead, stage A2: "left alone LOST in three modes with at least one egg taken in every wave on Medium and Hard")
  if (mode !== 'easy') ok(per.every((n) => n >= 1), `${mode}: left alone every wave takes an egg (${per.join(' / ')})`);
}
// ---- determinism: two runs match; a snapshot plays on to the same end
{
  // (the game's state exactly; places to 1 cm: a restored world's contacts start without their cache, so the eggs' floats
  // differ in the last digits from the first step on, as every level's do: tools/planner.mjs)
  const sig = (s) => JSON.stringify([s.state, s.gd, s.rogueState().map((G) => [G.ph, G.n, G.tid, +G.cd.toFixed(2)]), s.snakes.map((S) => [S.hp, S.quit || 0, S.gone, S.rad, S.a]), s.eggs.map((e) => e.alive)], (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v));
  const exact = (s) => JSON.stringify([s.state, s.gd, s.rogueState(), s.snakes.map((S) => [S.hp, S.quit || 0, S.gone, S.rad, S.a]), s.eggs.map((e) => e.alive && [e.body.getPosition().x, e.body.getPosition().y])]);
  const turn = (s) => { const r = s.rings[3]; if (s.t > 3 && s.t < 4.5) r.target = r.body.getAngle() + 0.3; };
  const A = new Sim(L, { mode: 'hard' }), B = new Sim(L, { mode: 'hard' });
  const go = (s, t) => { for (let i = 0; i < Math.round(t / DT) && s.state === 'play'; i++) { for (const r of s.rings) r.target = r.body.getAngle(); turn(s); s.step(); s.events.length = 0; } };
  go(A, 25); go(B, 25);
  ok(exact(A) === exact(B), 'two runs of the stop match exactly (to the last digit)');
  const C = new Sim(L, { mode: 'hard' }); go(C, 9);
  const snap = C.snapshot(); ok(!!snap.guard && snap.rogue.length === 3 && snap.pred.snakes.every((S) => S.hp != null), 'the snapshot holds the waves, the towers and the hearts');
  go(C, 6);
  const D = Sim.fromState(L, snap); go(D, 6);
  ok(sig(D) === sig(C), 'a snapshot taken in play plays on to the same end (the same waves, hearts, throws and eggs; every place to 1 cm)');
}
console.log(bad ? `Guard the Nest: ${bad} FAILED` : 'Guard the Nest: all checks pass');
process.exit(bad ? 1 : 0);
