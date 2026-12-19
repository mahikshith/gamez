// FURY: a snake shut out melts its way in (sim/fury.js, 2026-12-04): node tools/test-fury.mjs   (exits 1 on a failure)
// No browser. A small dry vault (four rings, one gap each, the outer one near the top) with one egg in it and one snake
// outside. Each line of the attack card is a check: it rises only while the snake is shut out (sealed, or its gap turned
// away), the snatched-gap jump, it shows from FURY.show, the rear-up's length per mode (never under TELL_MIN), the hole is
// where the mark was, lasts HOLE_T, lets a snake and an egg through and turns with its ring, the patience order by temper,
// never on thorns, a curtain, a door or a grate, the attack token and the breather, nothing in the first FURY.start s,
// a road level left alone where the snake is never shut out plays exactly as with the rule off, determinism and the
// snapshot.
import fs from 'fs';
import { Sim, DT } from '../src/sim/sim.js';
import { FURY } from '../src/sim/fury.js';
import { furyPatience, TELL_MIN, DYN } from '../src/data/dynamism.js';
import { LEVELS } from '../src/data/levels.js';
import { from60 } from '../src/road.js';
import { wrap } from '../src/sim/geom.js';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const deg = (d) => (d * Math.PI) / 180;
// outer ring 3's gap at 60 deg (the snake comes down at the top, 90 deg); ring 2 may be sealed by the test
const level = (o = {}, r3 = { gaps: [{ a: 60 }] }) => ({ id: 997, theme: 'farm', material: 'wood', spacing: 1.05, nest: { w: 2.6 }, eggs: 1, target: 1, time: 0, seed: 5, world: 1,
  rings: [{ gaps: [{ a: -90 }] }, { gaps: [{ a: -90 }] }, { gaps: [{ a: -90 }] }, r3], snake: { a: 0, delay: 0.5 }, ...o });
const fresh = (o, r3, mode = 'medium') => new Sim(level(o, r3), { mode });
const HOLD = (sim) => { for (const q of sim.rings) q.target = q.body.getAngle(); };
function run(sim, s, hook, free) {
  const log = [];
  for (let i = 0; i < Math.round(s / DT) && sim.state === 'play'; i++) {
    if (!free) HOLD(sim);
    if (hook && hook(sim, log) === false) break;
    sim.step();
    for (const ev of sim.events) log.push({ ...ev, at: sim.t });
    sim.events.length = 0;
  }
  return log;
}
const of = (log, type) => log.filter((e) => e.type === type);
const start = (sim) => { for (let i = 0; i < 2000 && sim.state !== 'play'; i++) sim.step(); sim.events.length = 0; };
// the egg sits still on the floor of channel 1 (inside ring 1, at the bottom)
const pin = (sim) => { const e = sim.eggs[0], r = sim.rings[1].r - 0.08 - 0.23; e.body.setTransform({ x: 0, y: -r }, 0); e.body.setLinearVelocity({ x: 0, y: 0 }); e.body.setAngularVelocity(0); };
// the player keeps ring ri's gap g away from the snake's head: always half a turn round from it (a steady turn)
const keepAway = (sim, ri = 3) => { const ring = sim.rings[ri], S = sim.snakes[0], a = ring.body.getAngle(), g = ring.gaps[0]; ring.target = a + wrap(S.a + Math.PI - (a + g.a)) * 0.5; };

// ---- it rises only while shut out
{
  const sim = fresh(); start(sim); pin(sim);
  let maxF = 0; run(sim, 25, (z) => { pin(z); maxF = Math.max(maxF, z.snakes[0].fz); if (z.channelOf(z.eggs[0]) !== 1) return false; });
  ok(maxF === 0, `left alone (its way in is open and nobody turns it away) it never gets angry (max fury ${maxF.toFixed(3)})`);
  const T = fresh(); start(T);
  const log = run(T, 7, (z) => { pin(z); keepAway(z); }, true);
  const S = T.snakes[0], pat = furyPatience('hunter', 'medium');
  ok(S.fz > 0.2 && S.fz < 1 && !of(log, 'snakeRear').length, `the gap held away from it: fury rises (a lone snake is a hunter: ${pat} s on Medium), ${S.fz.toFixed(2)} after 7 s`);
  const f0 = S.fz; run(T, 2, (z) => { pin(z); });
  ok(S.fz <= f0 + 0.03 && T.snakes[0].fz > 0, `the player stops turning: it gains on its gap again, the fury holds (${f0.toFixed(3)} -> ${S.fz.toFixed(3)}: only the ring's last moment of turning counts)`);
}
// ---- the snatched gap: a jump
{
  const sim = fresh(); start(sim);
  const S = sim.snakes[0], ring = sim.rings[3];
  let snatch = -1, step = 0, last = 0, a1 = 0;
  run(sim, 14, (z) => {
    pin(z);
    const d = z.furyGapD(S, ring, ring.gaps[0].a, ring.gaps[0].len);
    if (snatch < 0 && z.chAt(S.rad) === 4 && d < FURY.near * 0.7 && S.fzR) { snatch = z.t; a1 = ring.body.getAngle() - 1.2; } // its gap snatched away, just as it was about to go in
    if (snatch > 0) { ring.target = ring.body.getAngle() + Math.max(-0.7, a1 - ring.body.getAngle()); step = Math.max(step, S.fz - last); if (z.t > snatch + 1.5) return false; }
    else HOLD(z);
    last = S.fz;
  }, true);
  ok(snatch > 0 && Math.abs(step - FURY.jump) < 0.01, `a gap turned away just as it was going in: fury jumps by ${FURY.jump} in one step (the biggest step: ${step.toFixed(3)})`);
}
// ---- sealed: it rises at its patience, shows from FURY.show, rears up, spits; the hole is where the mark was
const SEAL = { gaps: [{ a: 60, curtain: 1 }] }; // the only way in is behind thorns
function sealedRun(mode, s = 40, o) {
  const sim = fresh(o, SEAL, mode); start(sim);
  const L = []; let show = -1, mark = null, k0 = 0;
  const log = run(sim, s, (z) => {
    pin(z); const S = z.snakes[0];
    if (show < 0 && S.fz >= FURY.show) show = z.t;
    if (S.vsF && S.vsK >= 0 && !mark) { const q = z.venomPt(S); mark = { x: q.x, y: q.y, ri: S.vsR, la: S.vsA }; }
    if (S.vsF && S.vsK >= 0 && mark) { const q = z.venomPt(S); mark.drift = Math.max(mark.drift || 0, Math.hypot(q.x - mark.x, q.y - mark.y)); }
    L.push(S.fz); if (S.fz > 0 && !k0) k0 = z.t;
  });
  return { sim, log, show, mark, k0 };
}
{
  const R = sealedRun('medium'), S = R.sim.snakes[0], rear = of(R.log, 'snakeRear').filter((e) => e.fury), spit = of(R.log, 'venomSpit').filter((e) => e.fury), hole = of(R.log, 'venomHole').filter((e) => e.fury);
  const pat = furyPatience('hunter', 'medium');
  ok(rear.length >= 1 && Math.abs(rear[0].at - R.k0 - pat) < 0.6, `sealed out (thorns): it rears up after its patience, ${pat} s (it took ${(rear[0] ? rear[0].at - R.k0 : -1).toFixed(2)} s)`);
  ok(R.show > 0 && Math.abs(R.show - R.k0 - pat * FURY.show) < 0.6, `it shows from ${FURY.show} fury (${(R.show - R.k0).toFixed(2)} s in)`);
  const src = fs.readFileSync(new URL('../src/render/snake.js', import.meta.url), 'utf8');
  ok(/S\.fz >= FURY_SHOW\) return 'snarl'/.test(src) && /angry: .*S\.fz >= FURY_SHOW/.test(src) && /FURY_SHOW = FURY\.show/.test(src), 'the art reads it: the snarl face and the red flush from FURY.show (render/snake.js)');
  ok(spit.length && Math.abs(spit[0].at - rear[0].at - R.sim.furyRear()) < 0.02 && R.sim.furyRear() >= 0.7, `the rear-up lasts ${R.sim.furyRear().toFixed(2)} s on Medium (at least 0.7)`);
  ok(R.mark && R.mark.drift < 1e-6 || (R.mark && R.mark.drift < 0.02), 'the marked spot stays on the wall (it turns with its ring: here it is held)');
  const ring = R.sim.rings[R.mark.ri], hs = R.sim.venomHoles(ring);
  ok(hole.length && Math.hypot(hole[0].x - R.mark.x, hole[0].y - R.mark.y) < 1e-6, 'the hole is melted where the mark was');
  ok(hole.length && R.mark.ri === 3, 'on the ring between it and its prey (the sealed outer ring)');
  const cur = ring.gaps[0];
  ok(hole.every((h) => { const la = wrap(Math.atan2(h.y, h.x) - ring.body.getAngle()); return Math.abs(wrap(la - cur.a)) > (0.95 + cur.len) / (2 * ring.r); }) && cur.curtain.alive, 'never on the thorn curtain: plain wall beside it, the thorns stand');
  ok(of(R.log, 'snakeIn').length >= 1 && R.log.some((e) => e.type === 'snakeEat' || e.type === 'break') || R.sim.chAt(S.rad) < 4, 'it comes in through its hole');
  void hs;
}
// ---- the rear-up per mode
{
  const m = {}; for (const md of ['easy', 'medium', 'hard']) { const sim = fresh({}, SEAL, md); m[md] = sim.furyRear(); }
  ok(m.easy > m.medium && m.medium > m.hard && m.hard >= TELL_MIN && m.medium >= 0.7, `rear-up Easy ${m.easy.toFixed(2)} > Medium ${m.medium.toFixed(2)} > Hard ${m.hard.toFixed(2)} s, never under TELL_MIN ${TELL_MIN}`);
}
// ---- the hole: HOLE_T, a snake and an egg pass it, it turns with the ring
{
  const sim = fresh({ snake: { a: 0, delay: 0.5 } }, SEAL); start(sim);
  let at = -1, ri = -1, la = 0, gone = -1, eggOut = false, snakeIn = false, turned = null;
  run(sim, 30, (z) => {
    const S = z.snakes[0];
    if (at < 0) pin(z);
    const h = z.venomHoles(z.rings[3]);
    if (at < 0 && h.length) { at = z.t; ri = 3; la = h[0].a; }
    if (at > 0 && gone < 0 && !z.venomHoles(z.rings[3]).length) gone = z.t;
    if (at > 0 && z.chAt(S.rad) < 4) snakeIn = true;
  });
  ok(at > 0 && gone > 0 && Math.abs(gone - at - 5) < 0.05, `the hole lasts HOLE_T (5 s): ${(gone - at).toFixed(2)} s`);
  ok(snakeIn, 'the snake crawls in through it');
  // an egg: a fresh run, the egg sits in channel 3 (inside the outer ring) at the bottom; once the hole is made the player turns it under the egg
  const E = fresh({ snake: { a: -150, delay: 0.5 } }, { gaps: [{ a: -50, curtain: 1 }] }); start(E); // (thorns low on the right: its hole is near the bottom)
  const egg = E.eggs[0], put3 = (z) => { const r = z.rings[3].r - 0.08 - 0.23; egg.body.setTransform({ x: 0, y: -r }, 0); egg.body.setLinearVelocity({ x: 0, y: 0 }); };
  let made = -1, a0 = 0;
  run(E, 30, (z) => {
    const ring = z.rings[3], h = z.venomHoles(ring);
    if (made < 0) { put3(z); HOLD(z); if (h.length) { made = z.t; a0 = ring.body.getAngle(); turned = { la: h[0].a, want: -Math.PI / 2 - h[0].a }; } }
    else {
      ring.target = ring.body.getAngle() + Math.max(-0.7, Math.min(0.7, wrap(turned.want - ring.body.getAngle()))); for (const q of z.rings) if (q !== ring) q.target = q.body.getAngle(); if (!h.length && !turned.after) turned.after = 1; if (h.length && !turned.seen) { const wa = ring.body.getAngle() + h[0].a; turned.world = wa; turned.la2 = h[0].a; } if (z.channelOf(egg) >= 4 || egg.saved) { eggOut = true; return false; } }
  }, true);
  ok(turned && Math.abs(wrap(turned.la2 - turned.la)) < 1e-9 && Math.abs(wrap(E.rings[3].body.getAngle() - a0)) > 0.1, 'the hole turns with its ring (same place on the ring, moved round with it)');
  ok(eggOut, 'an egg turned over the hole drops out through it');
}
// ---- the Villain Brawl (card: brawl): a furious snake prowling at thorns melts THEM, for good, and comes in there
{
  const R = sealedRun('medium', 40, { rule: 'brawl' }), C = R.sim.rings[3].gaps[0].curtain, S = R.sim.snakes[0];
  const burn = of(R.log, 'curtainBurn').filter((e) => e.why === 'fury'), gone = of(R.log, 'curtainGone'), holes = of(R.log, 'venomHole').filter((e) => e.fury);
  ok(burn.length === 1 && gone.length && gone[0].venom === 1 && !C.alive && !holes.length, `brawl: the furious snake spits at the thorns it prowls at: they melt away for good, green ('Melted!'), no hole in the wall (${burn.length} burn, ${holes.length} holes)`);
  ok(R.mark && Math.abs(wrap(R.mark.la - R.sim.rings[3].gaps[0].a)) < 1e-9, 'brawl: the mark is on the thorns for the whole rear-up');
  ok(R.sim.chAt(S.rad) < 4 || of(R.log, 'snakeEat').length > 0, 'brawl: it comes in where the thorns were');
}
// ---- patience by temper, the table, the level's own, the spitter
{
  const P = (b, md = 'medium') => furyPatience(b, md);
  ok(P('sneak') < P('hunter') && P('hunter') < P('greedy') && P('greedy') < P('bruiser'), `patience: sneak ${P('sneak')} < hunter ${P('hunter')} < greedy ${P('greedy')} < bruiser ${P('bruiser')} s (Medium)`);
  ok(Math.abs(P('hunter', 'easy') - P('hunter') * 1.35) < 1e-9 && Math.abs(P('hunter', 'hard') - P('hunter') * 0.8) < 1e-9, 'x1.35 on Easy, x0.8 on Hard');
  ok(DYN.snake && DYN.snake.fury && DYN.snake.moves.includes('fury'), 'the snake has a row in the dynamism table, with its fury');
  ok(furyPatience('hunter', 'medium', { dyn: { snake: { fury: { hunter: 12 } } } }) === 12 && furyPatience('greedy', 'medium', { dyn: { snake: { fury: { hunter: 12 } } } }) === P('greedy'), "a level's own patience (level.dyn.snake.fury) replaces that temper's");
  const sp = fresh({ snake: { a: 0, delay: 0.5, kind: 'spitter' } }, SEAL);
  ok(Math.abs(sp.furyPat(sp.snakes[0]) - P('hunter') * FURY.spitter) < 1e-9, `a spitter's patience is x${FURY.spitter}`);
  const two = fresh({ snake: [{ a: 0, delay: 0.5, size: 0.8 }, { a: 125, delay: 0.5, size: 1.4 }] }, SEAL); start(two);
  const first = {}; run(two, 40, (z) => { pin(z); for (const S of z.snakes) if (S.fz > 0 && first[S.brain] === undefined) first[S.brain] = z.t; }, false);
  const rears = {}; for (const S of two.snakes) rears[S.brain] = S.fzN;
  ok(two.snakes[0].brain === 'sneak' && two.snakes[1].brain === 'bruiser', 'a small and a big snake: a sneak and a bruiser');
}
// ---- never melts thorns, a curtain, a door or a grate: only plain wall
{
  const sim = fresh({}, { gaps: [{ a: 60, curtain: 1 }, { a: 150, grate: 1 }, { a: -30, shut: { period: 99, open: 0 } }], thorns: [{ a: 100, n: 1 }] });
  const ring = sim.rings[3], ok1 = (la) => sim.plainWall(ring, deg(la));
  ok(!ok1(60) && !ok1(150) && !ok1(-30) && !ok1(100) && !ok1(70) && ok1(-120) && ok1(10), 'plainWall: no to a curtain, a grate, a door, a thorn and the wall right by them; yes to plain wall');
  const sim2 = fresh({}, { gaps: [{ a: 60, curtain: 1 }] }); const r2 = sim2.rings[3];
  r2.segs.forEach((g) => { if (Math.abs(wrap((g.a0 + g.a1) / 2 - deg(-120))) < 0.3) g.honey = { a: 0 }; });
  ok(!sim2.plainWall(r2, deg(-120)), 'nor honey');
}
// ---- the token and the breather; never in the first FURY.start s
{
  const tok = fresh({}, SEAL); start(tok);
  tok.mn.tok.x = { move: 'reach', t: 0, boss: 0 }; // another villain holds the one token (Medium)
  const l1 = run(tok, 30, (z) => { pin(z); z.mn.tok.x.t = z.t; });
  ok(!of(l1, 'snakeRear').some((e) => e.fury) && tok.snakes[0].fz >= 1, 'no token free: full of fury, it waits (no rear-up)');
  delete tok.mn.tok.x;
  const l2 = run(tok, 3, (z) => { pin(z); });
  ok(of(l2, 'snakeRear').some((e) => e.fury), 'the token free: it rears up');
  const br = fresh({}, SEAL); start(br);
  const l3 = run(br, 30, (z) => { pin(z); z.mn.br = 1; });
  ok(!of(l3, 'snakeRear').some((e) => e.fury), 'the breather after a lost egg holds it back');
  const early = fresh({ snake: { a: -80, delay: 0 } }, SEAL); start(early);
  const l4 = run(early, FURY.start + 1, (z) => { pin(z); const S = z.snakes[0]; if (z.chAt(S.rad) === 4) S.fz = 1; });
  const r4 = of(l4, 'snakeRear').filter((e) => e.fury);
  ok(r4.length && r4[0].at >= FURY.start - 1e-9, `never before ${FURY.start} s of the level (first rear-up at ${r4[0] && r4[0].at.toFixed(2)} s, fury full long before)`);
  const cd = fresh({}, SEAL); start(cd);
  let land = -1, after = 0;
  run(cd, 40, (z) => { pin(z); const S = z.snakes[0]; if (land < 0 && S.fzN) land = z.t; if (land > 0 && z.t < land + FURY.cd - 0.05) after = Math.max(after, S.fz); });
  ok(land > 0 && after === 0, `after a spit its fury is 0 and cannot rise for ${FURY.cd} s`);
}
// ---- a road level left alone where the snake is never shut out plays exactly as before
{
  const L = LEVELS.find((l) => l.id === from60(13)); // (the old level 13: on the 111-level road id 13 is Guard the Nest, whose sealed nest shuts every raider out)
  const go = (off) => { FURY.off = off; const sim = new Sim(L, { mode: 'medium' }), out = []; let maxF = 0; for (let i = 0; i < 70 / DT && sim.state !== 'won' && sim.state !== 'failed'; i++) { HOLD(sim); sim.step(); for (const e of sim.events) out.push(JSON.stringify(e, (k, v) => (k && typeof v === 'object' && v && (v.body || v.ring) ? undefined : v))); sim.events.length = 0; for (const S of sim.snakes) maxF = Math.max(maxF, S.fz); } FURY.off = false; return { s: out.join('\n'), n: out.length, maxF, st: sim.state, t: sim.t }; };
  const A = go(true), B = go(false);
  ok(A.n > 20 && A.s === B.s && B.maxF === 0, `level ${L.id} (the old 13) left alone (its snake never shut out): the same ${A.n} events to the last digit with the rule on and off (${B.st} at ${B.t.toFixed(2)} s)`);
}
// ---- determinism and the snapshot (taken in the middle of a rear-up)
{
  const a = sealedRun('medium', 32), b = sealedRun('medium', 32);
  const key = (l) => l.map((e) => `${e.type}@${e.at.toFixed(4)}`).join(',');
  ok(key(a.log) === key(b.log) && of(a.log, 'venomHole').length, 'two runs: the same events at the same moments');
  const sim = fresh({}, SEAL); start(sim);
  let snap = null; run(sim, 40, (z) => { pin(z); const S = z.snakes[0]; if (S.vsF && S.vsK > 0.3 && !snap) { snap = z.fullState(); return false; } });
  const S0 = sim.snakes[0];
  ok(snap && snap.pred.snakes[0].vsF > 0 && snap.pred.snakes[0].fzCd === 0, 'the snapshot holds the rear-up and the fury (pred.snakes: vsF, fz, fzCd ...)');
  const c = Sim.fromState(level({}, SEAL), snap, { mode: 'medium' });
  const l1 = run(sim, 8, (z) => { pin(z); }), l2 = run(c, 8, (z) => { pin(z); });
  ok(key(l1) === key(l2) && of(l1, 'venomHole').length === 1 && Math.abs(c.snakes[0].fz - S0.fz) < 1e-12, 'a sim restored from it goes on exactly as the original (the spit lands, the same moment)');
}
console.log(bad ? `\n${bad} FAILED` : '\nall fury checks pass');
process.exit(bad ? 1 : 0);
