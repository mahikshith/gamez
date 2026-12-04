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
console.log(bad ? `Rogue chicks: ${bad} FAILED` : 'Rogue chicks: all checks pass');
process.exit(bad ? 1 : 0);
