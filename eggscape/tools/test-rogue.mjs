// The rogue chicks (sim/rogue.js, 0.8.23: a star trail's guardians): node tools/test-rogue.mjs   (exits 1 on a failure)
// No browser. A small dry vault (four rings, one gap each) with one egg put where the test wants it and a rogue chick on
// the rim. Checks the attack card: it warns before every throw (never shorter than the card says, longer on Easy), the
// mark is fixed when the warning starts, each kind's effect (Frost: the leader's ring cannot be turned, and thaws; Boom:
// eggs near the mark shoved, a thorn near it blown off, an egg far away untouched; Twister: the ring turns an eighth,
// one way then the other), the answer (a chick strike dazes it and takes a wound throw away; it comes back), the limits
// (two rogues never warn at once; no throw before the first delay; nothing aimed at an egg out of the vault), that it is
// a strike target on its perch outside the vault, and determinism (two runs, and a snapshot taken mid-warning, match).
import { Sim, DT } from '../src/sim/sim.js';
import { ROGUE, ROGUE_KINDS } from '../src/sim/rogue.js';
import { GROUND_ARC } from '../src/sim/powers2.js';
import { wrap } from '../src/sim/geom.js';
import { trailById } from '../src/trail.js';
import { trailId } from '../src/road.js';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const deg = (d) => (d * Math.PI) / 180;
const level = (rogue, o = {}) => ({ id: 998, theme: 'farm', material: 'wood', spacing: 1.05, nest: { w: 2.6 }, eggs: 1, target: 1, time: 0, seed: 5, world: 1,
  rings: [{ gaps: [{ a: -90 }] }, { gaps: [{ a: -90 }] }, { gaps: [{ a: -90 }], thorns: [{ a: 60, n: 1 }] }, { gaps: [{ a: -90 }] }], rogue, ...o });
const fresh = (rogue, mode = 'medium', opts = {}, L = {}) => new Sim(level(rogue, L), { mode, ...opts });
function put(sim, e, ch, a) {
  const r = sim.rings[ch].r - 0.08 - 0.23;
  e.body.setTransform({ x: r * Math.cos(deg(a)), y: r * Math.sin(deg(a)) }, 0);
  e.body.setLinearVelocity({ x: 0, y: 0 }); e.body.setAngularVelocity(0); e.body.setAwake(true);
}
function run(sim, s, hook, free) {
  const log = [];
  for (let i = 0; i < Math.round(s / DT) && sim.state === 'play'; i++) {
    if (!free) for (const q of sim.rings) q.target = q.body.getAngle();
    if (hook && hook(sim, log) === false) break;
    sim.step();
    for (const ev of sim.events) log.push({ ...ev, at: sim.t });
    sim.events.length = 0;
  }
  return log;
}
const of = (log, type) => log.filter((e) => e.type === type);
const start = (sim) => { for (let i = 0; i < 2000 && sim.state !== 'play'; i++) sim.step(); sim.events.length = 0; };

// ---- it warns, then throws, then the throw lands: Frost
{
  const sim = fresh([{ k: 'freeze', a: -160, first: 1, every: 5 }]); start(sim);
  const e = sim.eggs[0]; put(sim, e, 1, 90);
  const G = sim.rogues[0], p = sim.roguePerch(G);
  ok(sim.rogues.length === 1 && Math.hypot(p.x, p.y) > sim.outerR + 0.3, 'a rogue chick sits on its perch outside the vault');
  ok(sim.stkTargets().some((T) => T.type === 'rogue' && Math.abs(T.x - p.x) < 1e-9) && sim.stk.any, 'it is a strike target there (a level with only a rogue has a strike button)');
  const log = run(sim, 4.2);
  const w = of(log, 'rogueWarn')[0], th = of(log, 'rogueThrow')[0], hit = of(log, 'rogueHit')[0], fz = of(log, 'freeze').find((q) => q.why === 'rogue');
  ok(w && w.at >= 1 - 1e-6 && !of(log, 'rogueWarn').some((q) => q.at < 1 - 1e-6), 'no warning before its first delay');
  ok(w && th && hit && Math.abs(th.at - w.at - ROGUE.warn) < 0.02 && Math.abs(hit.at - th.at - ROGUE.fly) < 0.02, `it warns for ${ROGUE.warn} s, the throw flies ${ROGUE.fly} s (Medium)`);
  ok(w && w.ring === 1 && fz && fz.ring === 1 && sim.bx.rl[1].frost > 0 && sim.rings[1].lock === 1, 'Frost: the ring the leader stands on is frozen: it cannot be turned');
  const a0 = sim.rings[1].body.getAngle(); run(sim, 0.5, (z) => { z.rings[1].target = a0 + 1; put(z, e, 1, 90); }, true);
  ok(Math.abs(sim.rings[1].body.getAngle() - a0) < 0.02, 'a frozen ring does not follow the player');
  const log2 = run(sim, ROGUE.freeze.lock, (z) => { z.rogues[0].cd = 9; });
  ok(of(log2, 'thaw').some((q) => q.ring === 1) && sim.bx.rl[1].frost === 0, `it thaws after ${ROGUE.freeze.lock} s`);
}
// ---- the mark is fixed when the warning starts
{
  const sim = fresh([{ k: 'bomb', a: -160, first: 0.5, every: 6 }]); start(sim);
  const e = sim.eggs[0]; put(sim, e, 2, 90);
  let w = null;
  const log = run(sim, 4, (s, L) => { if (!w && (w = of(L, 'rogueWarn')[0])) put(s, e, 2, -60); }); // the egg moves on as the warning starts
  const hit = of(log, 'rogueHit')[0];
  ok(w && hit && Math.abs(hit.x - w.x) < 1e-9 && Math.abs(hit.y - w.y) < 1e-9, 'the throw lands where the mark was painted, not where the egg went');
  ok(of(log, 'stkShove').length === 0, 'an egg that moved away from the mark is not shoved');
}
// ---- Boom: shoves near eggs, blows a near thorn off
{
  const sim = fresh([{ k: 'bomb', a: -160, first: 0.5, every: 6 }], 'medium', {}, { eggs: 2, target: 1 }); start(sim);
  const [e, far] = sim.eggs; put(sim, e, 2, 68); put(sim, far, 0, -90); // by the thorn at 60 on ring 2; the other egg across the vault
  const n0 = sim.rings[2].thorns.filter((t) => t.alive).length;
  const log = run(sim, 0.5 + ROGUE.warn + ROGUE.fly + 0.1, (s) => { put(s, far, 0, -90); put(s, e, 2, 68); });
  const bl = of(log, 'rogueHit')[0];
  ok(bl && bl.k === 'bomb' && of(log, 'stkShove').some((q) => q.egg === e || (q.egg && q.egg.id === e.id)), 'Boom: the egg on the mark is shoved');
  ok(!of(log, 'stkShove').some((q) => q.egg === far || (q.egg && q.egg.id === far.id)), 'an egg out of the blast is left alone');
  ok(bl && bl.thorns >= 1 && sim.rings[2].thorns.filter((t) => t.alive).length === n0 - 1, 'a thorn within the blast is blown off (the player\'s gain)');
  ok(e.alive, 'the shove alone never breaks an egg');
}
// ---- Twister: the ring turns an eighth, one way then the other
{
  const sim = fresh([{ k: 'tornado', a: -160, first: 0.5, every: 3 }]); start(sim);
  const e = sim.eggs[0]; put(sim, e, 1, 90);
  const a0 = sim.rings[1].body.getAngle();
  let log = run(sim, 0.5 + ROGUE.warn + ROGUE.fly + 1.2, (s) => { put(s, e, 1, 90); });
  const s1 = of(log, 'rogueHit')[0], a1 = sim.rings[1].body.getAngle();
  ok(s1 && s1.ring === 1 && s1.took && Math.abs(Math.abs(a1 - a0) - ROGUE.tornado.spin) < 0.03, 'Twister: the leader\'s ring turns an eighth of a turn by itself');
  log = run(sim, 3 + ROGUE.warn + ROGUE.fly + 1.2, (s) => { put(s, e, 1, 90); });
  const s2 = of(log, 'rogueHit')[0];
  ok(s2 && s2.dir === -s1.dir && Math.abs(sim.rings[1].body.getAngle() - a0) < 0.03, 'the next one turns it back the other way');
}
// ---- the answer: a chick strike dazes it, a wound throw is lost, it comes back
{
  const sim = fresh([{ k: 'freeze', a: -160, first: 0.5, every: 4 }]); start(sim);
  const e = sim.eggs[0]; put(sim, e, 1, 90);
  let struck = false;
  const log = run(sim, 3, (s, L) => { put(s, e, 1, 90); if (!struck && of(L, 'rogueWarn').length) { struck = true; s.stkApply(s.stkTargets().find((T) => T.type === 'rogue'), 'ice', 4, 'freeze'); } });
  const dz = of(log, 'rogueDaze')[0];
  ok(dz && dz.lost && !of(log, 'rogueHit').length && !of(log, 'freeze').length && sim.bx.rl[1].frost === 0, 'struck while it warns: dazed, and that throw never comes');
  ok(sim.rogues[0].ph === 'daze' && !sim.stkTargets().some((T) => T.type === 'rogue'), 'a dazed rogue is no target and throws nothing');
  const log2 = run(sim, 8, (s) => { put(s, e, 1, 90); });
  ok(of(log2, 'rogueUp').length === 1 && of(log2, 'rogueWarn').length >= 1, 'it shakes it off and goes back to its guard');
}
// ---- limits
{
  const sim = fresh([{ k: 'freeze', a: -160, first: 0.5, every: 3 }, { k: 'bomb', a: -20, first: 0.5, every: 3 }]); start(sim);
  const e = sim.eggs[0]; put(sim, e, 1, 90);
  let both = false;
  const log = run(sim, 14, (s) => { put(s, e, 1, 90); if (s.rogues.filter((G) => G.ph === 'warn' || G.ph === 'throw').length > 1) both = true; });
  ok(!both && of(log, 'rogueWarn').some((q) => q.k === 'freeze') && of(log, 'rogueWarn').some((q) => q.k === 'bomb'), 'two rogues take turns: never two warnings at once');
  const E = fresh([{ k: 'bomb', a: -160, first: 0.5, every: 3 }], 'easy'), H = fresh([{ k: 'bomb', a: -160, first: 0.5, every: 3 }], 'hard');
  const gap = (s) => { start(s); const q = s.eggs[0]; const L = run(s, 12, (z) => { put(z, q, 1, 90); }); const w = of(L, 'rogueWarn'), t = of(L, 'rogueThrow'); return { warn: t[0].at - w[0].at, every: w[1].at - w[0].at }; };
  const ge = gap(E), gh = gap(H);
  ok(ge.warn > ROGUE.warn && gh.warn < ROGUE.warn && gh.warn >= 1.2 && ge.every > gh.every, `Easy warns longer and throws less often than Hard (warning ${ge.warn.toFixed(2)} s against ${gh.warn.toFixed(2)} s; never under 1.2 s)`);
  const out = fresh([{ k: 'bomb', a: -160, first: 0.5, every: 3 }]); start(out);
  const q = out.eggs[0], R = out.outerR + 0.6;
  const L3 = run(out, 3, (z) => { q.body.setTransform({ x: 0, y: R }, 0); q.body.setLinearVelocity({ x: 0, y: 0 }); });
  ok(!of(L3, 'rogueWarn').length, 'an egg already out of the vault is not aimed at');
  ok(ROGUE_KINDS.join() === 'freeze,bomb,tornado' && fresh([{ k: 'nope' }]).rogues.length === 0, 'three kinds; an unknown kind is no rogue');
}
// ---- determinism: two runs match; a snapshot taken mid-warning plays on the same
{
  const mk = () => { const s = fresh([{ k: 'tornado', a: -160, first: 0.5, every: 3 }, { k: 'bomb', a: -20, first: 1, every: 4 }]); start(s); put(s, s.eggs[0], 1, 80); return s; };
  const sig = (s) => JSON.stringify([s.rogueState(), s.rings.map((r) => r.body.getAngle()), s.eggs.map((e) => { const p = e.body.getPosition(); return [p.x, p.y]; })], (k, v) => (typeof v === 'number' ? +v.toFixed(5) : v)); // (to 0.01 mm: a restored world's floats differ in the last digits)
  const A = mk(), B = mk(); run(A, 9); run(B, 9);
  ok(sig(A) === sig(B), 'two runs of the same level match exactly');
  const C = mk(); run(C, 1.2); const snap = C.snapshot(); run(C, 6); const end = sig(C);
  const D = Sim.fromState(C.level, snap); run(D, 6);
  ok(sig(D) === end, 'a snapshot taken while one warns plays on to the same end');
}
// ---- VILLAIN BRAWL (the card's `brawl` line): a throw takes a villain on its mark too, Boom's blast tears a thorn curtain down
{
  for (const k of ROGUE_KINDS) {
    const sim = fresh([{ k, a: -160, first: 99 }], 'medium', {}, { eggs: 3, snake: { delay: 0.5, speed: 0.4 }, rings: [90, 90, 90, 90].map((a) => ({ gaps: [{ a }] })) }); start(sim); // (every gap at the top: the eggs stay in)
    run(sim, 3.5);
    const S = sim.p2Snakes()[0], G = sim.rogues[0], h = S && S.pts[0], pts0 = sim.predPts;
    if (!S || sim.state !== 'play') { ok(false, `${k}: the test's snake is in the vault and the level in play (${sim.state})`); continue; }
    G.tx = h.x + 3.5; G.ty = h.y + 3.5; G.ring = 1; sim.rogueLand(G);
    const far = sim.events.filter((e) => e.type === 'rogueFoe').length; sim.events.length = 0;
    G.tx = h.x; G.ty = h.y; sim.rogueLand(G);
    const hit = sim.events.filter((e) => e.type === 'rogueFoe'), land = sim.events.find((e) => e.type === 'rogueHit'), loud = sim.events.filter((e) => e.type === 'p2Hit' && !e.quiet).length; sim.events.length = 0;
    ok(loud === 0, `${k}: the hold on the villain is quiet (one word on the screen: the Backfire)`);
    ok(far === 0 && hit.length === 1 && hit[0].foe === 'snake' && land.foes === 1 && sim.predPts >= pts0 + ROGUE.vsPts && G.oops > 0, `${k}: a snake on the mark takes the throw (${ROGUE.vs[k]}), one far from it does not; the guardian sees what it did`);
    const free = fresh([{ k, a: -160, first: 99 }], 'medium', {}, { eggs: 3, snake: { delay: 0.5, speed: 0.4 }, rings: [90, 90, 90, 90].map((a) => ({ gaps: [{ a }] })) }); start(free); run(free, 3.5); // the same snake, left alone
    const F = free.p2Snakes()[0], f0 = { x: F.pts[0].x, y: F.pts[0].y }, h0 = { x: S.pts[0].x, y: S.pts[0].y }; run(sim, 1.2); run(free, 1.2);
    const moved = Math.hypot(S.pts[0].x - h0.x, S.pts[0].y - h0.y), went = Math.hypot(F.pts[0].x - f0.x, F.pts[0].y - f0.y);
    ok(went > 0.3 && (k === 'tornado' || moved < went * 0.4), `${k}: the snake is held where it was caught (moved ${moved.toFixed(2)} m in 1.2 s; left alone it goes ${went.toFixed(2)} m)`);
    ok(!sim.stkTargets().some((T) => T.type === 'rogue' && T.ref !== G) && sim.rogueLive(G), `${k}: the guardian itself is never caught by its own throw`);
  }
  // one blast, two snakes: thrown out at the same place they must not lie on top of each other
  {
    const two = fresh([{ k: 'bomb', a: -160, first: 99 }], 'medium', {}, { eggs: 3, snake: [{ delay: 0.5, speed: 0.4, a: 0 }, { delay: 0.5, speed: 0.4, a: 8 }], rings: [90, 90, 90, 90].map((a) => ({ gaps: [{ a }] })) }); start(two); run(two, 1.5);
    const [A, B] = two.snakes; B.a = A.a; two.p2Fling(A, two.outerR + 0.9); two.p2Fling(B, two.outerR + 0.9);
    let gap = 9; for (const p of A.pts) for (const q of B.pts) gap = Math.min(gap, Math.hypot(p.x - q.x, p.y - q.y));
    ok(gap >= 0.3 * (A.size + B.size), `two snakes thrown out at one place lie in two lanes (${gap.toFixed(2)} m apart at the nearest)`);
  }
  // the ground (powers2.js GROUND_ARC): a snake thrown out of the vault is laid above it, slid along its lane to the side
  // its head is on; one thrown out higher up stays where it was; one thrown within the vault is not moved
  {
    const g = fresh([{ k: 'bomb', a: -160, first: 99 }], 'medium', {}, { eggs: 3, snake: [{ delay: 0.5, speed: 0.4, a: 0, size: 1.35, kind: 'constrictor' }], rings: [90, 90, 90, 90].map((a) => ({ gaps: [{ a }] })) }); start(g); run(g, 1.5);
    const S = g.snakes[0], off = (q) => Math.abs(wrap(Math.atan2(q.y, q.x) + Math.PI / 2)), res = [];
    for (const a of [-90, -100, -80, -60, -125, -55, 90]) {
      S.a = deg(a); g.p2Fling(S, g.outerR + 0.9);
      const lo = Math.min(...S.pts.map(off)) * 180 / Math.PI, side = Math.sign(wrap(Math.atan2(S.pts[0].y, S.pts[0].x) + Math.PI / 2)) || 1;
      res.push({ a, lo, side, head: Math.atan2(S.pts[0].y, S.pts[0].x) * 180 / Math.PI });
    }
    const inside = res.filter((q) => q.lo < GROUND_ARC * 180 / Math.PI);
    ok(!inside.length, `a snake thrown out at the bottom is laid above the ground (${res.map((q) => `${q.a}: ${q.lo.toFixed(0)}`).join(', ')} deg off straight down at the nearest; the arc is ${(GROUND_ARC * 180 / Math.PI).toFixed(0)})`);
    ok(res[1].side < 0 && res[2].side > 0 && res[3].side > 0 && res[4].side < 0, 'it slides to the side its head was on');
    ok(Math.abs(res[6].head - 90) < 0.01 && Math.abs(res[5].head + 55) > 0.01 && Math.abs(res[4].head + 125) > 0.01, 'a snake thrown out clear of the ground stays where it was; one whose long body reaches in moves');
    S.a = deg(-90); const r = (g.rings[1].r + g.rings[2].r) / 2; g.p2Fling(S, r);
    ok(Math.abs(Math.atan2(S.pts[0].y, S.pts[0].x) + Math.PI / 2) < 0.01 && Math.abs(Math.hypot(S.pts[0].x, S.pts[0].y) - r) < 0.01, 'a snake laid down inside the vault (the spin) is not moved');
  }
  // ONE BLAST, TWO SNAKES on one spot (powers2.js p2Blast): thrown away from the blast to opposite sides, apart by more than
  // a drawn body's width, above the ground, each crawling back its own way round, coming to at different times; one alone
  // keeps the classic wait
  for (const at of [40, -90, -140]) {
    const two = fresh([{ k: 'bomb', a: -160, first: 99 }], 'medium', {}, { eggs: 3, snake: [{ delay: 0.5, speed: 0.4, a: 0 }, { delay: 0.5, speed: 0.4, a: 8 }], rings: [90, 90, 90, 90].map((a) => ({ gaps: [{ a }] })) }); start(two); run(two, 1.5);
    const [A, B] = two.snakes, mid = (two.rings[2].r + two.rings[3].r) / 2, G = two.rogues[0];
    for (const S of [A, B]) { S.a = deg(at); S.wait = 0; S.inside = true; two.p2Fling(S, mid); }
    G.tx = A.pts[0].x; G.ty = A.pts[0].y; G.ring = 2; two.events.length = 0; two.rogueLand(G); two.events.length = 0;
    const be = Math.atan2(G.ty, G.tx), sd = (S) => Math.sign(wrap(Math.atan2(S.pts[0].y, S.pts[0].x) - be));
    let gap = 9; for (const p of A.pts) for (const q of B.pts) gap = Math.min(gap, Math.hypot(p.x - q.x, p.y - q.y));
    const low = Math.min(...[...A.pts, ...B.pts].map((q) => Math.abs(wrap(Math.atan2(q.y, q.x) + Math.PI / 2)))) * 180 / Math.PI;
    const out = [A, B].every((S) => Math.hypot(S.pts[0].x, S.pts[0].y) > two.outerR);
    ok(out && sd(A) * sd(B) < 0 && A.side === sd(A) && B.side === sd(B), `a blast at ${at} deg: the two are thrown out to opposite sides of it, each to crawl back its own way round (sides ${A.side}, ${B.side})`);
    ok(gap - 0.29 * (A.size + B.size) >= 0.58 * Math.max(A.size, B.size), `... with more than a drawn body's width between them (${gap.toFixed(2)} m between the middle lines)`);
    ok(low >= GROUND_ARC * 180 / Math.PI, `... both above the ground (${low.toFixed(0)} deg off straight down at the nearest)`);
    ok(Math.abs(A.wait - B.wait) >= 0.3, `... and they come to at different times (${A.brain} ${A.wait.toFixed(2)} s, ${B.brain} ${B.wait.toFixed(2)} s)`);
  }
  {
    const one = fresh([{ k: 'bomb', a: -160, first: 99 }], 'medium', {}, { eggs: 3, snake: { delay: 0.5, speed: 0.4 }, rings: [90, 90, 90, 90].map((a) => ({ gaps: [{ a }] })) }); start(one); run(one, 1.5);
    const S = one.snakes[0], G = one.rogues[0], side0 = S.side; S.a = deg(40); S.wait = 0; S.inside = true; one.p2Fling(S, (one.rings[2].r + one.rings[3].r) / 2);
    G.tx = S.pts[0].x; G.ty = S.pts[0].y; G.ring = 2; one.rogueLand(G); one.events.length = 0;
    ok(S.brain === 'hunter' && Math.abs(S.wait - ROGUE.vsT) < 1e-9 && S.side === side0 && Math.abs(Math.atan2(S.pts[0].y, S.pts[0].x) - deg(40)) < 0.01, `a lone snake blown out lies where it was and keeps the classic wait (${S.wait} s) and its way round`);
  }
  // a sealed vault: the bomb is the key
  const L = { rule: 'brawl', rings: [{ gaps: [{ a: -90 }] }, { gaps: [{ a: -90 }] }, { gaps: [{ a: -90 }] }, { gaps: [{ a: -90, curtain: 1 }, { a: 90, curtain: 1 }] }] };
  const sim = fresh([{ k: 'bomb', a: -160, first: 99 }], 'medium', {}, L); start(sim);
  const ring = sim.rings[3], cur = ring.gaps.map((g) => g.curtain), at = (g) => ring.body.getWorldPoint({ x: ring.r * Math.cos(g.a), y: ring.r * Math.sin(g.a) }), G = sim.rogues[0];
  ok(cur.every((C) => C && C.alive && !C.burning), 'a brawl vault: both ways out are sealed by thorns');
  const q0 = at(ring.gaps[0]); G.tx = q0.x; G.ty = q0.y + ROGUE.bomb.curtainR + 0.5; G.ring = 3; sim.rogueLand(G);
  ok(!cur[0].burning && !cur[1].burning, 'a blast out of reach leaves the thorns shut');
  G.tx = q0.x; G.ty = q0.y + 0.4; sim.rogueLand(G); const ev = sim.events.find((e) => e.type === 'rogueHit' && e.gates); sim.events.length = 0;
  ok(cur[0].burning && !cur[1].burning && ev && ev.gates === 1, 'a blast by the thorns tears that curtain down, and only that one');
  run(sim, 1.6);
  ok(!cur[0].alive && cur[1].alive, 'the way out is open; the other one stays sealed');
  for (const k of ['freeze', 'tornado']) { const s2 = fresh([{ k, a: -160, first: 99 }], 'medium', {}, L); start(s2); const r2 = s2.rings[3], g2 = r2.gaps[0], q = r2.body.getWorldPoint({ x: r2.r * Math.cos(g2.a), y: r2.r * Math.sin(g2.a) }), G2 = s2.rogues[0]; G2.tx = q.x; G2.ty = q.y + 0.3; G2.ring = 3; s2.rogueLand(G2); ok(!g2.curtain.burning, `${k}: only the bomb opens the thorns`); }
}
// ---- THE TRAIL'S BRAWL (2026-12-04): thorns stop the snakes, they wait outside at them; a blast by a curtain with a snake
// waiting behind it opens that door AND throws the snake clear (BACKFIRE at a door); a snake thrown out is never laid across
// the guardian's perch or branch (powers2.js p2PerchArcs)
{
  const T = trailById(trailId(0, 7)) /* Villain Brawl, the Farm trail's 8th stop (was 708) */, BL = T.T.levels[T.k];
  for (const mode of ['easy', 'medium', 'hard']) {
    const sim = new Sim(BL, { mode }), G = sim.rogues[0]; G.cd = 99; // (its own throws held: this one is ours)
    const ring = sim.rings[sim.rings.length - 1], S = sim.snakes[0];
    for (let i = 0; i < 8.5 / DT && sim.state === 'play'; i++) { sim.step(); sim.events.length = 0; }
    const out = S.inside && sim.chAt(S.rad) === sim.rings.length, g = S.prowl && ring.gaps[S.prowl.gi];
    if (!out || !g) { ok(false, `${mode}: the hunter waits outside at a curtain at 8.5 s (${S.inside} ch ${sim.chAt(S.rad)})`); continue; }
    const a = ring.body.getAngle() + g.a, R = ring.r - 0.33; // the mark: an egg's place just inside that curtain
    G.tx = R * Math.cos(a); G.ty = R * Math.sin(a); G.ring = sim.rings.length - 2; G.k = 'bomb'; sim.rogueLand(G);
    const ev = sim.events.find((e) => e.type === 'rogueHit'), foe = sim.events.some((e) => e.type === 'rogueFoe' && e.foe === 'snake'); sim.events.length = 0;
    ok(foe && ev && ev.gates === 1 && g.curtain.burning && S.wait > 0 && Math.hypot(S.pts[0].x, S.pts[0].y) > sim.outerR + 0.5, `${mode}: a blast by the curtain the hunter waits at opens that door and throws the hunter clear (a Backfire at the door)`);
    // the perch, as drawn (render/rogue.js): the chick round the perch point, its branch level under its feet out to the side
    const P = sim.roguePerch(G), sx = Math.sign(P.x) || 1, bad = (q, m) => Math.hypot(q.x - P.x, q.y - (P.y - 0.05)) < 0.55 + m || ((q.x - P.x) * sx > -0.85 - m && q.y > P.y - 0.81 - m && q.y < P.y - 0.41 + m);
    let worst = 0;
    for (const da of [-20, -10, -5, 0, 5, 10, 20]) { S.a = G.a + (da * Math.PI) / 180; sim.p2Fling(S, sim.outerR + 0.9); worst = Math.max(worst, S.pts.filter((q) => bad(q, 0.29 * (S.size || 1) - 0.01)).length); }
    ok(worst === 0, `${mode}: a snake thrown out at the guardian's perch is laid clear of it and its branch (${worst} body points on it at the worst)`);
  }
}
// ---- the Scarecrow holds a guardian like every villain
{
  const sim = fresh([{ k: 'bomb', a: -160, first: 1, every: 4 }], 'medium', { scare: true }, { rings: [90, 90, 90, 90].map((a) => ({ gaps: [{ a }] })) }); start(sim); // (every gap at the top: the egg stays in)
  const T = sim.scareT, log = run(sim, T - 1);
  ok(T > 5 && sim.state === 'play' && of(log, 'rogueWarn').length === 0, `while the Scarecrow stands (${T} s) it starts no throw`);
  const log2 = run(sim, 7);
  ok(of(log2, 'rogueWarn').length >= 1, 'when it falls, the guardian goes back to work');
}
console.log(bad ? `Rogue chicks: ${bad} FAILED` : 'Rogue chicks: all checks pass');
process.exit(bad ? 1 : 0);
