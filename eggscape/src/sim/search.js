// One-move lookahead shared by the level planner (tools/planner.mjs) and the in-game hint (C4).
import { DT } from './sim.js';

const DEG = Math.PI / 180;
const DELTAS = [35, 80, 140, 220].flatMap((d) => [d * DEG, -d * DEG]);

// Execute one action on a sim: turn ring i by delta at full speed, then let things settle.
export function act(sim, a, maxSettle = 2.5) {
  for (const _ of actSteps(sim, a, maxSettle)) { /* run to the end */ }
}

// The same as a generator that yields every `every` sim steps (the in-game hint spreads it over frames).
export function* actSteps(sim, a, maxSettle = 2.5, every = Infinity) {
  let n = 0;
  if (a.tap) sim.tapChick(a.tap); // v3.2: use a chick's power (a.tap = egg id), then let it play out
  const ring = a.ring >= 0 ? sim.rings[a.ring] : null;
  const goal = ring ? ring.body.getAngle() + a.delta : 0;
  let t = 0;
  const cap = ring ? Math.abs(a.delta) / sim.maxOmega(ring) + 1.5 : a.wait;
  while (t < cap && sim.state === 'play') {
    for (const r of sim.rings) if (!r.motor) r.target = r.body.getAngle();
    if (ring) ring.target = ring.body.getAngle() + Math.max(-0.6, Math.min(0.6, goal - ring.body.getAngle()));
    sim.step();
    sim.events.length = 0;
    t += DT;
    if (++n % every === 0) yield;
    if (ring && Math.abs(goal - ring.body.getAngle()) < 0.01) break;
  }
  // settle
  let s = 0;
  while (s < maxSettle && sim.state === 'play') {
    for (const r of sim.rings) if (!r.motor) r.target = r.body.getAngle();
    sim.step();
    sim.events.length = 0;
    s += DT;
    if (++n % every === 0) yield;
    if (s > 0.4 && sim.aliveEggs().every((e) => e.body.getLinearVelocity().length() < 0.25)) break;
  }
  while ((sim.state === 'winning' || sim.state === 'failing')) { sim.step(); sim.events.length = 0; }
}

export function value(sim) {
  if (sim.gd) return guardValue(sim); // 0.8.23 Guard the Nest: eggs kept, not eggs out
  const st = sim.stats();
  if (sim.state === 'failed') return -1e6 + st.saved * 1000;
  let v = st.saved * 1500 - st.broken * 2500 + st.score * 0.2;
  if (sim.thieves && sim.thieves.length) v += sim.thiefScore(); // v3.6: a trapped or beaten thief boss is worth something
  if (sim.kc) v += sim.reefScore(); // world 8: a stuck or beaten King Crab claw
  const reef = sim.hermits.length || sim.puffs.length || sim.jellies.length || sim.kc || (sim.urchins || []).length; // 0.8.17 urchin
  if (sim.band) v += sim.bandScore(); // 0.8.17 bandit: a pinched or beaten raccoon
  if (sim.kit) v += sim.kitScore(); // 0.8.18 kits: a failed fetch, mama gone
  for (const e of sim.aliveEggs()) {
    const c = sim.channelOf(e);
    v += c * 300 - e.cracks * 200 + e.mult * 15;
    for (const S of sim.snakes || []) {
      if (S.gone || !S.inside || !S.pts.length) continue;
      // keep away from every snake's head
      const h = S.pts[0], p = e.body.getPosition(), d = Math.hypot(p.x - h.x, p.y - h.y);
      if (d < 2.2) v -= 900 * (1 - d / 2.2);
    }
    // v3.2: an egg on (or about to be on) a red-hot salamander section
    if (sim.salThreat) v -= 450 * sim.salThreat(e);
    if (sim.thieves.length) v -= 1600 * sim.thiefThreat(e); // v3.6: held or stashed by a thief, or about to be
    if (reef) v -= 1600 * sim.reefThreat(e); // world 8: in a claw or the King Crab's pile, a crab's shell, a jelly's reach
    if (sim.band) v -= 1600 * sim.bandThreat(e); // 0.8.17 bandit: in his paw or his sack, or about to be
    if (sim.kit) v -= 1600 * sim.kitThreat(e); // 0.8.18 kits: carried off or in mama's sack
    if (sim.bayouPlan) v -= 1500 * sim.bayouPlan(e); // v3.7: gator jaws, a turtle's clamp, a mosquito lift
    if (sim.pips && sim.pips.length) v -= 500 * sim.pipThreat(e); // 0.8.17 pip
    if (sim.cocos && sim.cocos.length) v -= 700 * sim.cocoThreat(e); // 0.8.17 coco
    if (sim.frogs && sim.frogs.length) v -= 1400 * sim.frogThreatOf(e); // 0.8.18 frog: in its cheeks, or locked on with a clear line
    if (sim.creeps && sim.creeps.length) v -= 1300 * sim.creepThreat(e); // 0.8.18 creeper: an egg on its stretch with the head coming
    // predators (v3): an egg the eagle can reach while it is locked on
    const E = sim.eagle;
    if (E && E.reach && (E.phase === 'warn' || E.phase === 'dive') && E.tk !== 'snake' && E.tid === e.id) v -= 700;
    if (c >= sim.rings.length) {
      // falling out of the vault: will the (moving) nest be under it when it lands?
      // underwater (gy -1) it rises to the basket instead, and the drag soon eats its sideways speed
      const p = e.body.getPosition(), u = e.body.getLinearVelocity(), g = sim.g, s = sim.gy || 1, uy = u.y * s;
      const h = Math.max(0, (p.y - sim.nestY) * s), tf = (uy + Math.sqrt(uy * uy + 2 * g * h)) / g;
      const nx = sim.nestAmp ? sim.nestXAt(sim.t + tf) : sim.nest.getPosition().x;
      if (Math.abs(p.x + u.x * (sim.water ? Math.min(tf, 0.6) : tf) - nx) > sim.nestW / 2 - 0.15 && !(sim.reach && sim.reachCatchable(e))) v -= 2400; // nest.reach: the hen runs it under
    }
    // shaping: how far the floor ring's nearest gap is from the egg, so "bring a gap round" scores
    const ring = sim.rings[c];
    if (ring && ring.gaps.length) {
      const p = e.body.getPosition();
      const local = Math.atan2(p.y, p.x) - ring.body.getAngle();
      let d = Math.PI;
      for (const g of ring.gaps) if (!sim.gapOpenFor || sim.gapOpenFor(g, e)) d = Math.min(d, Math.abs(Math.atan2(Math.sin(local - g.a), Math.cos(local - g.a))));
      v -= d * 60;
    }
  }
  v += (sim.chickGain || 0) * 150; // v3.2: thorns, curtains, ice and snakes a chick power cleared
  // a win that cost an egg is only a small prize: keep playing for the clean one while there is time
  if (sim.state === 'won' && st.broken === 0) v += 20000 + sim.timeLeft * 20;
  v += sim.timeLeft * 2;
  return v;
}

// GUARD THE NEST (sim/guard.js): the eggs stay in the middle, so getting them OUT is worth nothing here. Eggs kept are
// worth most, raiders' hearts taken next, a raider's nearness to the nest counts against; a tower winding up a throw at a
// raider is a heart nearly taken, and a rested tower that is near a raider is a small step towards one.
export const GV = { egg: 6000, won: 30000, heart: 700, quit: 400, ring: 260, near: 1100, nearR: 2.4, aim: 0.7, tower: 160, mid: 400 };
export function guardValue(sim) {
  const kept = sim.guardKept(), n = sim.rings.length;
  if (sim.state === 'failed' || sim.state === 'failing') return -1e6 + kept * 1000;
  let v = kept * GV.egg;
  if (sim.state === 'won' || sim.state === 'winning') v += GV.won;
  const live = [];
  for (const S of sim.snakes) {
    v += GV.heart * ((S.hp0 || 0) - Math.max(0, S.hp || 0)) + (S.hp0 && !(S.hp > 0) ? GV.quit : 0); // (one that left with an egg is no gain: the egg it took counts against)
    if (!sim.guardFoe(S)) continue;
    live.push(S);
    const hc = sim.chAt(S.rad); // each ring it has crossed towards the nest
    v -= GV.ring * (n - Math.min(n, hc));
    const h = S.pts[0];
    for (const e of sim.aliveEggs()) { const p = e.body.getPosition(), d = Math.hypot(p.x - h.x, p.y - h.y); if (d < GV.nearR) v -= GV.near * (1 - d / GV.nearR); }
  }
  for (const G of sim.rogues || []) {
    if (!G.ours) continue;
    if (G.ph === 'warn' || G.ph === 'throw') { // its mark on a raider's body: the hearts are nearly taken
      const H = { freeze: 1, bomb: 2, tornado: 1 }[G.k] || 1;
      for (const S of live) if (S.pts.some((q) => Math.hypot(q.x - G.tx, q.y - G.ty) < 0.95)) { v += GV.aim * GV.heart * Math.min(H, S.hp); break; }
    } else if (!(G.cd > 0) && live.length) { // ready: how near its perch is to the nearest raider's head
      const P = sim.towerPerch(G);
      let d = 1e9; for (const S of live) d = Math.min(d, Math.hypot(S.pts[0].x - P.x, S.pts[0].y - P.y));
      v += GV.tower * Math.max(0, 1 - d / 6);
    }
  }
  for (const e of sim.aliveEggs()) v -= GV.mid * sim.channelOf(e); // they should stay in the middle
  return v;
}

export function actions(sim) {
  // waits let the player time shutters, moving nests and the snake
  const out = [{ ring: -1, wait: 0.4 }, { ring: -1, wait: 1.2 }, { ring: -1, wait: 2.5 }];
  const floors = new Set();
  for (const e of sim.aliveEggs()) {
    const c = sim.channelOf(e);
    if (c < sim.rings.length) floors.add(c);
    if (c + 1 < sim.rings.length) floors.add(c + 1);
  }
  if (sim.cocoRingsHeld) for (const i of sim.cocoRingsHeld()) floors.add(i); // 0.8.17 coco: a flick of the ring he holds is a move
  if (sim.kit) { const K = sim.kitLesson(); if (K) floors.add(K.ring); } // 0.8.18 kits: a turn of the floor they walk on is a move
  if (sim.gd) for (const r of sim.rings) floors.add(r.i); // 0.8.23 Guard the Nest: every ring is a wall and a chick's ride
  // a geared partner turns with its ring: one of the two is enough
  for (const i of [...floors]) { const T = sim.rings[i].gear; if (T && T.some((r) => r.i < i && floors.has(r.i))) floors.delete(i); }
  for (const i of floors) if (sim.rings[i].grabbable) for (const d of DELTAS) if (!sim.canTurn || sim.canTurn(sim.rings[i], d)) out.push({ ring: i, delta: d });
  // v3.2: tap chick i (one power per chick)
  if (sim.canTap) for (const e of sim.aliveEggs()) if (sim.canTap(e)) out.push({ ring: -1, tap: e.id, wait: 0.3 });
  return out;
}

// The in-game hint: tries each ring move from state S, one per call of next(), so the caller can spread
// the work over frames. The best move found so far is kept in out.best.
export function* hintSearch(Sim, level, S, opts, out) {
  const acts = actions(Sim.fromState(level, S, opts)).filter((a) => a.ring >= 0).slice(0, 24);
  for (const a of acts) {
    const c = Sim.fromState(level, S, opts);
    yield* actSteps(c, a, 1.2, 30);
    const v = value(c);
    if (!out.best || v > out.best.v) out.best = { ring: a.ring, delta: a.delta, v };
    yield;
  }
}
