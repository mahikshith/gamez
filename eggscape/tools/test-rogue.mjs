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
