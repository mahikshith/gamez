// ---------- bosses (v3.1) ----------
// Boss fights, falling ice and the temporary walls/locks they leave behind. Everything here is plain data in
// sim.bx (copied by v31State / restored by v31Load), so rewind, the planner and the in-game hint stay exact.
//
// level.bossFight = { kind, hp?, delay?, gale?, throws?, phases: [{ at?: {saved, t}, attacks: [names], every, ... }] }
//   kind: weasel snake blizzard golem salamander storm ratking. A phase starts when `saved` eggs are in the nest or
//   `t` seconds have passed (Medium; scaled by the mode), whichever comes first. Attacks run in the listed order,
//   one every `every` seconds, each with a telegraph (WARN) first. Saving an egg staggers the boss: the attack it
//   is winding up is cancelled.
//   attacks: gale (blizzard wind), freeze (one ring can't turn), icicles (volley over the eggs), stomp (golem:
//   quake, crystal walls, glass cracks), punch (golem: spins a ring 90 deg), rock / rock2 (salamander: aimed lava
//   rocks), throw / throw2 (weasel, Rat King: aimed orbs), fog (Rat King: hides a ring), bolt / bolt2 (storm: lightning aimed at
//   the ring section under an egg). Phase flags: heat (salamander: eggs that wait too long in one channel crack),
//   summon (the level's waiting snakes and rats come in).
// level.gusts = { every, delay, strength, dur }: telegraphed wind (streaks first) that shoves eggs and snakes.
// level.icicles = { every, delay, big } (Frozen Lake): an icicle grows on the ring right above an egg, shakes,
//   then drops. It cracks an egg it hits; on a ring floor it leaves a frictionless ice patch. Every `big`-th drop
//   is a big chunk: it cracks twice, freezes the ring it lands on and stands as an ice wall that melts.
// orb 'frost': the ring under the egg that takes it freezes for 3 s.
import { Vec2, Polygon } from 'planck';
import { RING_TH, TAU, wrap, clamp } from './geom.js';
import { mvStart, mvAct, mvStep, wgustBeat, popContact, popHide } from './bossmoves.js'; // the variety moves: cage shards magma whip dive wgust pop

// mode scaling: every = attack gap x, warn = telegraph x, power = gale x, hold = freeze/fog/wall time x, heat = heat limit x
export const BOSS_MODE = {
  easy: { every: 1.45, warn: 1.3, power: 0.6, hold: 0.75, heat: 1.5, n: 2 },
  medium: { every: 1, warn: 1, power: 1, hold: 1, heat: 1, n: 3 },
  hard: { every: 0.85, warn: 0.85, power: 1.12, hold: 1.1, heat: 0.85, n: 3 },
};
export const WARN = { snap: 1.1, snap2: 1.2, silt: 0.8, bubbles: 1.35, barnacles: 1.25, whirl: 1.4, /* King Crab moves */ gale: 1.1, freeze: 1.0, icicles: 1.0, stomp: 1.0, punch: 1.1, rock: 1.0, rock2: 1.0, rock3: 1.1 /* 0.8.19 (aggroB): he rears and roars at the volcano */, throw: 0.9, throw2: 0.9, fog: 1.0, bolt: 1.0, bolt2: 1.0, gust: 1.0, swoop: 1.25, wind: 1.2, gears: 0.9, gears2: 0.9, sweep: 1.1, roll: 1.2, /* sim/bossmoves.js: x mode warn, Hard 0.85 keeps all >= 1.27 s */ cage: 1.5, shards: 1.6, magma: 1.8, whip: 1.5, dive: 1.8, wgust: 1.5, pop: 1.8 }; // v4: the Clockwork Owl (sim/owl.js)
const MV_POP_T = 3; // sim/bossmoves.js MV.popT
const MOVES = new Set(['cage', 'shards', 'magma', 'whip', 'dive', 'wgust', 'pop']);
const GALE_T = 2.6, FREEZE_T = 4, FROST_ORB_T = 3, CHUNK_FREEZE_T = 3, FOG_T = 3.5, WALL_T = 8, ICE_WALL_T = 6, PATCH_T = 6;
const ICE_HANG = 1.1; // s an icicle shakes before it drops (level icicles; a volley uses WARN.icicles)
const THROW_FLY = 0.6, PUNCH_W = 2.4, HEAT_T = 9;
export const BOSS_TITLE = { weasel: 'The Weasel', snake: 'Serpent Hollow', blizzard: 'Baron von Brr', golem: 'Duke Quartz', salamander: 'Lava Salamander', storm: 'Thunderstorm', eagle: 'Storm Eagle', ratking: 'The Rat King', kingcrab: 'King Crab', owl: 'Clockwork Owl', gator: 'Grandpa Gator', raccoon: 'Bandit' }; // 0.8.17 bandit
export const ATTACK_NAME = { gale: 'Gale', freeze: 'Deep freeze', icicles: 'Icicle volley', stomp: 'Stomp', punch: 'Ring punch', rock: 'Lava rock', rock2: 'Lava volley', rock3: 'Lava volley', throw: 'Throw', throw2: 'Double throw', fog: 'Curse fog', bolt: 'Lightning', bolt2: 'Twin lightning', snap: 'Claw snap', snap2: 'Twin claws', silt: 'Silt cloud', bubbles: 'Bubble barrage', barnacles: 'Barnacle toss', whirl: 'Whirlpool spin', swoop: 'Swoop', wind: 'Wind-up', gears: 'Gear bomb', gears2: 'Gear bombs', sweep: 'Tail sweep', roll: 'Death roll', cage: 'Crystal cage', shards: 'Shard rain', magma: 'Magma ring', whip: 'Tail whip', dive: 'Dive snatch', wgust: 'Wing gust', pop: 'Tunnel pop' };
const RING_FILT = { filterCategoryBits: 1, filterMaskBits: 2 | 4 | 64 | 128 }; // sim.js CAT.RING / MASK.RING

const M_ = (sim) => BOSS_MODE[sim.mode] || BOSS_MODE.medium;
// 2026-12-11 (mykee 13:09: "make every single villain more aggressive ... Except for the snakes"): every boss but Serpent
// Hollow's snakes waits this share of its phase's beat between two attacks (and of its first delay). Its warnings are as they were.
export const BOSS_PACE = 0.85;
const pace = (B) => (B && B.kind === 'snake' ? 1 : BOSS_PACE);

export function v31Init(sim) {
  const L = sim.level, F = L.bossFight, IC = L.icicles;
  sim.bx = {
    ice: [], walls: [], patches: 0, rl: sim.rings.map(() => ({ frost: 0, spin: 0, dir: 0 })), wallId: 0,
    iceT: IC ? (IC.delay ?? 4) : -1, iceK: 0, boss: null,
    gust: L.gusts ? { ph: 'wait', t: L.gusts.delay ?? 6, dur: 1, dir: 1 } : null,
  };
  if (!F) return;
  const M = M_(sim);
  sim.bx.boss = {
    kind: F.kind, den: F.den ? 1 : 0, phase: 0, saved: 0, t: (F.delay ?? 4) * M.every * pace(F), k: 0, tk: 0, atk: null, flinch: 0, quake: 0, qk: 0,
    x: 0, y: sim.outerR + 1.0, face: 1, throws: [], fog: null, heat: {}, dizzy: 0, phaseAt: 0, phaseSaved: 0, lastDir: 1,
  };
  bossPhaseOn(sim, sim.bx.boss, true);
}

// ---------- queries used by sim.js, the planner and the renderer
export function ringLocked(sim, ring) {
  const R = sim.bx && sim.bx.rl[ring.i];
  return !!R && (R.frost > 0 || R.spin > 0);
}
export function bossPhases(sim) {
  return sim.level.bossFight ? sim.level.bossFight.phases : [];
}
// progress toward the next phase, 0..1 (by eggs saved or by time, whichever is further)
export function bossProgress(sim) {
  const B = sim.bx && sim.bx.boss;
  if (!B) return 0;
  const nx = bossPhases(sim)[B.phase + 1];
  if (!nx || !nx.at) return 1;
  const M = M_(sim), a = nx.at;
  const ts = a.t ? clamp((sim.t - B.phaseAt) / Math.max(0.1, a.t * M.every - B.phaseAt), 0, 1) : 0;
  const ss = a.saved != null ? clamp((sim.savedLog.length - B.phaseSaved) / Math.max(1, a.saved - B.phaseSaved), 0, 1) : 0;
  return Math.max(ts, ss);
}
// world point of something stuck to a ring at ring-local angle la, radius rad
export function ringPoint(sim, ri, la, rad) {
  const a = sim.rings[ri].body.getAngle() + la;
  return { x: rad * Math.cos(a), y: rad * Math.sin(a), a };
}

// ---------- every step (from Sim.v3Step, before the world steps)
export function v31Step(sim, dt) {
  const X = sim.bx;
  if (!X) return;
  // the lava salamander creature (sim/salamander.js): walks, breathes fire, and in the boss fight it is the boss
  if (sim.level.boss === 'salamander' || sim.level.salamander || sim.level.chameleon || (sim.level.bossFight && (sim.level.bossFight.gecko || sim.level.bossFight.thorn))) sim.salamanderStep?.(dt); // + L15's frost gecko (the same crawler)
  for (const R of X.rl) if (R.frost > 0 && (R.frost -= dt) <= 0) { R.frost = 0; sim.emit('thaw', { ring: X.rl.indexOf(R) }); }
  sim.rings.forEach((ring, i) => {
    const R = X.rl[i];
    if (R.spin > 0) {
      // a punched ring spins round by itself; the player's hold is ignored until it stops
      const step = Math.min(R.spin, PUNCH_W * dt);
      R.spin -= step;
      ring.body.setAngularVelocity(R.dir * step / dt);
      ring.target = ring.body.getAngle() + R.dir * step;
      if (R.spin <= 1e-6) R.spin = 0;
    }
    ring.lock = R.frost > 0 || R.spin > 0 ? 1 : 0;
  });
  for (const ring of sim.rings) for (const sg of ring.segs) if (sg.ice > 0 && (sg.ice -= dt) <= 0) sg.ice = 0;
  wallsStep(sim, dt);
  iceStep(sim, dt);
  if (X.gust && sim.state === 'play') gustStep(sim, X.gust, dt);
  if (X.boss && sim.state === 'play') bossStep(sim, X.boss, dt);
}

// ---------- the weather and the bosses hit the animals too
// kind: 'gust' 'rock' 'lava' 'ice' 'bolt' 'quake'. Salamanders get sim.hitSalamander, snakes sim.hitSnake (the snakes' own reaction, when it
// exists), the eagle sim.hitEagle (its own, when it exists), the thieves sim.thiefHit (a hit when trapped, else a
// daze); a thief boss winding up a throw on a quake or lightning loses it.
// o: {x, y, r (reach; Infinity = everywhere), dir, power}. Returns how many animals it reached.
export function animalsHit(sim, kind, o = {}) {
  const x = o.x ?? 0, y = o.y ?? 0, r = o.r ?? Infinity;
  let n = 0;
  for (const S of sim.snakes || []) {
    if (S.gone || !S.inside || !S.pts || !S.pts.length) continue;
    if (r < Infinity && !S.pts.some((q) => Math.hypot(q.x - x, q.y - y) < r)) continue;
    n++;
    sim.hitSnake?.(S, kind, { x, y, dir: o.dir || 0, power: o.power ?? 1 });
  }
  // the lava salamander's own reaction (sim/salamander.js), when it exists
  if (sim.hitSalamander) for (const C of sim.sals || []) {
    if (!sim.salLive(C) || (r < Infinity && !C.pts.some((q, i) => i % 3 === 0 && Math.hypot(q.x - x, q.y - y) < r + 0.2))) continue;
    n++;
    sim.hitSalamander(C, kind, { x, y, dir: o.dir || 0, power: o.power ?? 1 });
  }
  // the eagle's own reaction (gust blows it off course, lightning stuns it, a rock or icicle scares it off), when it exists
  const E = sim.eagle;
  if (E && sim.hitEagle && (r === Infinity || Math.hypot((E.x ?? 0) - x, (E.y ?? 0) - y) < (kind === 'bolt' ? 3 : r + 0.6))) { n++; sim.hitEagle(kind, { x, y, dir: o.dir || 0, power: o.power ?? 1 }); }
  if (sim.seaHit) n += sim.seaHit(kind, o); // v3.3: the octopus lets go, fish scatter (sim/sea.js)
  if (sim.thieves && sim.thieves.length) n += sim.thiefHit(kind, o); // v3.6: the weasel and the rats
  if (sim.bayouHit) n += sim.bayouHit(kind, o); // v3.7: a quake flips snapping turtles, lightning scatters mosquitoes
  if (sim.pipHit) n += sim.pipHit(kind, o); // 0.8.17 pip
  if (sim.cocoHit) n += sim.cocoHit(kind, o); // 0.8.17 coco
  if (sim.band) n += sim.bandHit(kind, o); // 0.8.17 bandit: lightning on his paw hurts, a quake or a rock makes him reel
  if (sim.kit && (kind === 'bolt' || kind === 'quake' || kind === 'rock')) n += sim.kitHit(kind, o); // 0.8.18 kits: back into the sack
  if (kind === 'quake' || kind === 'bolt') {
    const B = sim.bx && sim.bx.boss;
    if (B && B.den && B.atk && B.atk.ph === 'warn') { B.atk = null; B.t = 1.5; B.flinch = 0.8; sim.emit('bossFlinch', { x: B.x, y: B.y }); }
  }
  return n;
}

// The rooster's crow: the boss reels for T s and skips its next attack (the one it is winding up is cancelled, otherwise the
// next one in its list is skipped). An attack already going off finishes.
export function bossStun(sim, T) {
  const B = sim.bx && sim.bx.boss;
  if (!B) return false;
  const ph = bossPhases(sim)[B.phase] || {}, every = (ph.every || 6) * M_(sim).every;
  if (B.atk && B.atk.ph === 'warn' && B.atk.name !== 'icicles') { B.atk = null; B.t = T; }
  else { B.k++; if (!B.atk) B.t = Math.max(T, B.t + every); }
  B.dizzy = Math.max(B.dizzy, T);
  sim.emit('bossStun', { kind: B.kind, x: B.x, y: B.y, t: T });
  return true;
}

// ---------- falling ice
// Spot straight above p where a ring is solid (an icicle can hang there), within 3.4 m.
function ceilingAbove(sim, p) {
  for (let h = 0.32; h < 3.4; h += 0.04) {
    const y = p.y + h, d = Math.hypot(p.x, y);
    for (const ring of sim.rings) {
      if (Math.abs(d - ring.r) < RING_TH / 2 && sim.solidAt(ring, p.x, y)) return { ri: ring.i, la: Math.atan2(y, p.x) - ring.body.getAngle(), rad: d, h };
    }
  }
  return null;
}
// eggs an icicle can target: inside the vault, most advanced first
export function bossTargets(sim) { return targets(sim); }
function targets(sim) {
  const n = sim.rings.length, D = sim.p2Lure && sim.p2Lure(); // v3.4: a decoy draws the attack first
  // v3.4: a shrunk egg is hard to spot, so it is aimed at last (bosses resist: they still find it when it is all there is)
  const T = sim.aliveEggs().filter((e) => sim.channelOf(e) < n && !e.thf).sort((a, b) => (a.shrink > 0) - (b.shrink > 0) || sim.channelOf(b) - sim.channelOf(a) || a.id - b.id);
  return D && sim.channelOf(D) < n ? [D, ...T] : T;
}
function hangIcicle(sim, egg, big, hang) {
  const c = ceilingAbove(sim, egg.body.getPosition());
  if (!c) return null;
  const I = { ri: c.ri, la: c.la, rad: c.rad, ph: 'hang', t: hang, dur: hang, x: 0, y: 0, vy: 0, big: big ? 1 : 0, eid: egg.id, fell: 0 };
  const q = ringPoint(sim, I.ri, I.la, I.rad);
  I.x = q.x; I.y = q.y;
  sim.bx.ice.push(I);
  sim.emit('iceWarn', { x: q.x, y: q.y, big: I.big });
  return I;
}
function iceStep(sim, dt) {
  const X = sim.bx, IC = sim.level.icicles, M = M_(sim);
  if (IC && sim.state === 'play' && (X.iceT -= dt) <= 0) {
    X.iceT = (IC.every || 6) * M.every;
    const T = targets(sim);
    if (T.length) {
      const big = IC.big && ++X.iceK % IC.big === 0;
      hangIcicle(sim, T[Math.floor(sim.rand() * Math.min(2, T.length))], big, ICE_HANG * M.warn);
    } else X.iceT = 1;
  }
  for (let i = X.ice.length - 1; i >= 0; i--) {
    const I = X.ice[i];
    if (I.ph === 'hang') {
      const q = ringPoint(sim, I.ri, I.la, I.rad); // it turns with its ring: turning that ring swings it away
      I.x = q.x; I.y = q.y;
      if ((I.t -= dt) <= 0) { I.ph = 'fall'; sim.emit('iceDrop', { x: I.x, y: I.y, big: I.big }); }
      continue;
    }
    I.vy = Math.max(-12, I.vy - (sim.g / sim.gk) * dt); // falling ice keeps its old fall time (the dodge window) whatever the eggs weigh
    I.y += I.vy * dt;
    I.fell -= I.vy * dt;
    const len = I.big ? 0.5 : 0.42, tip = I.y - len, d = Math.hypot(I.x, tip);
    let gone = I.y < sim.groundY;
    for (const e of sim.aliveEggs()) {
      if (gone) break;
      const p = e.body.getPosition();
      if (Math.hypot(p.x - I.x, p.y - tip) < (I.big ? 0.36 : 0.3)) {
        gone = true;
        // 0.8.18 kits: an egg the kits carry has a kit riding on top: the ice bonks HIM, they tumble and the egg is spared
        if (sim.kit && sim.kit.g && sim.kit.g.eid === e.id && (sim.kit.g.ph === 'carry' || sim.kit.g.ph === 'lift')) { sim.emit('icicleShatter', { x: I.x, y: tip, big: I.big }); sim.kitTumble(sim.kit.g, 'ice'); break; }
        sim.emit('icicleHit', { egg: e, x: I.x, y: tip, big: I.big });
        sim.crack(e, 0, 'icicle', I.big ? 2 : 1);
      }
    }
    if (!gone && animalsHit(sim, 'ice', { x: I.x, y: tip, r: 0.3, power: I.big ? 2 : 1 })) { gone = true; sim.emit('icicleShatter', { x: I.x, y: tip, big: I.big }); }
    for (const ring of sim.rings) {
      if (gone) break;
      if (ring.i === I.ri && I.fell < 0.25) continue; // leaving the ring it hung from
      if (Math.abs(d - ring.r) < RING_TH / 2 + 0.05 && sim.solidAt(ring, I.x, tip)) {
        gone = true;
        iceLand(sim, ring, I, tip, d);
      }
    }
    if (gone) X.ice.splice(i, 1);
  }
}
// an icicle shatters on a ring: an ice patch there; a big chunk freezes the ring and, on a channel floor, stands as a wall
function iceLand(sim, ring, I, tip, d) {
  const la = Math.atan2(tip, I.x) - ring.body.getAngle();
  const floor = d < ring.r && tip < -0.2; // it came down onto the floor of the channel inside this ring
  for (const sg of ring.segs) if (sg.alive && Math.abs(wrap((sg.a0 + sg.a1) / 2 - la)) * ring.r < 0.6) sg.ice = PATCH_T;
  sim.emit('icicleShatter', { x: I.x, y: tip, big: I.big, ring: ring.i, patch: 1 });
  if (!I.big) return;
  const R = sim.bx.rl[ring.i];
  if (ring.grabbable) { R.frost = Math.max(R.frost, CHUNK_FREEZE_T * M_(sim).hold); sim.emit('freeze', { ring: ring.i, why: 'chunk', x: I.x, y: tip }); }
  if (floor) addWall(sim, 'ice', ring.i, la, ICE_WALL_T);
}

// the frost orb: the ring the egg rests on can't turn for 3 s
export function frostOrb(sim, egg) {
  const c = sim.channelOf(egg), n = sim.rings.length;
  const ring = sim.rings[Math.min(c, n - 1)];
  const p = egg.body.getPosition();
  if (ring.grabbable) sim.bx.rl[ring.i].frost = Math.max(sim.bx.rl[ring.i].frost, FROST_ORB_T);
  sim.emit('freeze', { ring: ring.i, why: 'orb', x: p.x, y: p.y });
}

// ---------- temporary walls on a channel floor (golem crystals, ice blocks)
function wallFix(sim, W) {
  const ring = sim.rings[W.ri];
  if (W.kind === 'spike') { spikeFix(sim, W, ring); return; }
  const base = ring.r - RING_TH / 2 + 0.01, inner = W.ri ? sim.rings[W.ri - 1].r + RING_TH / 2 + 0.1 : 0;
  // a cage crystal (sim/bossmoves.js) grows right across the channel, up to the inner ring
  const h = W.kind === 'cage' ? base - (sim.rings[W.ri - 1].r + RING_TH / 2) - 0.02 : Math.min(W.kind === 'ice' ? 0.5 : 0.62, base - inner), w = W.kind === 'ice' ? 0.3 : W.kind === 'cage' ? 0.24 : 0.2, top = base - h;
  const p = (rad, ang) => Vec2(rad * Math.cos(ang), rad * Math.sin(ang));
  W.h = h; W.w = w;
  W.fix = ring.body.createFixture({
    shape: new Polygon([p(base, W.la - w / 2 / base), p(base, W.la + w / 2 / base), p(top, W.la + w / 2 / top), p(top, W.la - w / 2 / top)]),
    friction: W.kind === 'ice' ? 0.05 : 0.6, restitution: 0.1, ...RING_FILT, userData: { kind: 'wall', wall: W },
  });
}
// L20 (sim/thornback.js): a spike shed by a thorn-back lizard, standing on a channel floor. sk 'crystal' (Duke Quartz) or
// 'thorn' (Spike). out = 1: it stands on ring ri's outer face (the floor on the upper arc), else on its inner face.
// The thorn rule applies (spikeContact); a stone egg smashes it; a fast turn of either wall of its channel shakes it off.
export const SPIKE = { h: { crystal: 0.34, thorn: 0.27 }, w: 0.26, life: 8, smashW: 0.9, smashT: 0.25 };
function spikeFix(sim, W, ring) {
  const out = !!W.out, base = out ? ring.r + RING_TH / 2 - 0.01 : ring.r - RING_TH / 2 + 0.01;
  const far = out ? sim.rings[W.ri + 1] : sim.rings[W.ri - 1], room = far ? Math.abs(base - (far.r + (out ? -1 : 1) * RING_TH / 2)) : 1;
  const h = Math.min(SPIKE.h[W.sk] || 0.3, room * 0.45), tip = out ? base + h : base - h, w = SPIKE.w;
  const p = (rad, ang) => Vec2(rad * Math.cos(ang), rad * Math.sin(ang));
  W.h = h; W.w = w; W.base = base; W.tip = tip;
  W.fix = ring.body.createFixture({ shape: new Polygon([p(base, W.la - w / 2 / base), p(base, W.la + w / 2 / base), p(tip, W.la)]), friction: 0.3, restitution: 0.1, ...RING_FILT, userData: { kind: 'wall', wall: W } });
}
export function addSpike(sim, sk, own, ri, la, out) {
  const W = { id: ++sim.bx.wallId, kind: 'spike', sk, own, ri, la, out: out ? 1 : 0, life: SPIKE.life, max: SPIKE.life, alive: true, fix: null, h: 0, w: 0, sp: 0 };
  wallFix(sim, W);
  sim.bx.walls.push(W);
  const q = spikePt(sim, W);
  sim.emit('spikeUp', { sk, x: q.x, y: q.y, own });
  return W;
}
export function spikePt(sim, W, f = 0.5) { return ringPoint(sim, W.ri, W.la, W.base + (W.tip - W.base) * f); }
// an egg touching a spike: the thorn rule (a slow brush on the flank is a graze; a hit cracks once (crystal) or breaks (thorn))
function spikeContact(sim, c, egg, W) {
  if (!W.alive) { c.setEnabled(false); return; }
  if (egg.stone > 0 || (egg.kind === 'ostrich' && egg.drop >= 2)) { c.setEnabled(false); sim.defer(() => removeWall(sim, W, 'smash')); return; }
  if (egg.fire > 0 && W.sk === 'thorn') { c.setEnabled(false); sim.defer(() => removeWall(sim, W, 'fire')); return; }
  if (egg.fire > 0 || egg.guard > 0 || egg.icy > 0 || egg.chick || egg.safeT > 0 || egg.bubbleFix || egg.golden) return;
  const key = 700000 + W.id, th = { ring: sim.rings[W.ri], a: W.la, base: W.base, tip: W.tip, key };
  if (sim.thornGraze(c, egg, th)) return;
  if (egg.spk.has(key + 100000)) return; // one hurt per touch
  egg.spk.add(key + 100000);
  const soft = sim.MD.softThorns || W.sk === 'crystal';
  if (!soft) { egg.safeT = 1; c.setEnabled(false); sim.defer(() => { egg.safeT = 0; sim.breakEgg(egg, 'thorn'); }); return; }
  sim.defer(() => {
    if (!egg.alive || egg.saved) return;
    if (!(sim.MD.softThorns && egg.cracks >= 2)) sim.crack(egg, 0, 'spike');
    const b = egg.body, p = b.getPosition(), t = spikePt(sim, W, 1), dx = p.x - t.x, dy = p.y - t.y, d = Math.hypot(dx, dy) || 1, m = b.getMass() * 1.6 * sim.vs;
    b.applyLinearImpulse(Vec2((dx / d) * m, (dy / d) * m), p, true);
  });
}
function spikesStep(sim, dt) {
  for (const W of sim.bx.walls) {
    if (!W.alive || W.kind !== 'spike') continue;
    const ring = sim.rings[W.ri], other = sim.rings[W.out ? W.ri + 1 : W.ri - 1], lim = SPIKE.smashW * sim.maxOmega(ring);
    const fast = [ring, other].some((r) => r && r.grabbable && Math.abs(r.body.getAngularVelocity()) >= lim);
    W.sp = fast ? W.sp + dt : 0;
    if (W.sp >= SPIKE.smashT) { removeWall(sim, W, 'shake'); continue; }
    const key = 700000 + W.id, q = spikePt(sim, W);
    for (const e of sim.aliveEggs()) if (e.spk.has(key) || e.spk.has(key + 100000)) { const p = e.body.getPosition(); if (Math.hypot(p.x - q.x, p.y - q.y) > 0.6) { e.spk.delete(key); e.spk.delete(key + 100000); } }
  }
}
export function addWall(sim, kind, ri, la, life) {
  const W = { id: ++sim.bx.wallId, kind, ri, la, life: life * M_(sim).hold, max: life * M_(sim).hold, alive: true, fix: null, h: 0, w: 0 };
  wallFix(sim, W);
  sim.bx.walls.push(W);
  const q = ringPoint(sim, ri, la, sim.rings[ri].r - RING_TH / 2 - 0.25);
  sim.emit('wallUp', { kind, x: q.x, y: q.y });
  return W;
}
export function removeWall(sim, W, how) {
  if (!W.alive) return;
  W.alive = false;
  sim.killFix.push([sim.rings[W.ri].body, W.fix]);
  const q = W.kind === 'spike' ? spikePt(sim, W) : ringPoint(sim, W.ri, W.la, sim.rings[W.ri].r - RING_TH / 2 - 0.25);
  sim.emit('wallGone', { kind: W.kind, sk: W.sk, how, x: q.x, y: q.y });
}
function wallsStep(sim, dt) {
  const X = sim.bx;
  for (const W of X.walls) if (W.alive && (W.life -= dt) <= 0) removeWall(sim, W, 'melt');
  if (X.walls.some((W) => W.alive && W.kind === 'spike')) spikesStep(sim, dt);
  if (X.walls.length > 12) X.walls = X.walls.filter((W) => W.alive);
}

// contacts (from Sim.v3Contact): ice is frictionless; fire or water melts an ice wall, stone shatters a crystal one
export function v31Contact(sim, c, egg, other) {
  if (other.kind === 'seg' && other.seg.ice > 0) c.setFriction(0);
  if (other.kind !== 'wall') return false;
  const W = other.wall;
  if (W.kind === 'pop') { popContact(sim, c, egg); return true; } // the weasel popped up from its tunnel (sim/bossmoves.js)
  if (W.kind === 'spike') { spikeContact(sim, c, egg, W); return true; } // L20: a thorn-back's shed spike
  if (!W.alive) { c.setEnabled(false); return true; }
  if (W.kind === 'ice' && (egg.fire > 0 || egg.water > 0)) { c.setEnabled(false); sim.defer(() => removeWall(sim, W, egg.fire > 0 ? 'fire' : 'water')); return true; }
  if ((W.kind === 'crystal' || W.kind === 'cage') && egg.stone > 0) { c.setEnabled(false); sim.defer(() => removeWall(sim, W, 'smash')); return true; }
  return false;
}

// ---------- the boss
function bossPhaseOn(sim, B, first) {
  const P = bossPhases(sim)[B.phase] || {};
  B.phaseAt = sim.t;
  B.phaseSaved = sim.savedLog.length;
  B.k = 0;
  if (P.summon) for (const S of sim.snakes) if (!S.gone && S.wait > 1.5) { S.wait = 1.5; sim.emit('bossSummon', { x: B.x, y: B.y }); }
  if (P.summon) sim.bayouSummon?.(); // v3.7: Grandpa Gator's babies
  if (P.summon) for (const T of sim.thieves || []) if (T.ph === 'wait' && T.t > 1.5) { T.t = 1.5 + 1.2 * T.slot; sim.emit('bossSummon', { x: B.x, y: B.y, who: 'rats' }); } // v3.6: the Rat King's rats
  if (!first) B.dizzy = 1.8; // the old phase ends: the boss reels (drawn dizzy), then comes back angrier
  if (!first) sim.emit('bossPhase', { kind: B.kind, phase: B.phase, n: bossPhases(sim).length, attacks: P.attacks || [], x: B.x, y: B.y });
}

function bossStep(sim, B, dt) {
  const M = M_(sim), P = bossPhases(sim), R = sim.outerR;
  // hits: an egg in the nest staggers the boss and cancels the attack it is winding up
  const saved = sim.savedLog.length;
  if (saved > B.saved) {
    B.saved = saved;
    B.flinch = 0.9;
    if (B.atk && B.atk.ph === 'warn' && B.atk.name !== 'icicles') { B.atk = null; B.t = 1.6 * M.every; }
    sim.emit('bossHit', { kind: B.kind, x: B.x, y: B.y, n: saved });
  }
  if (B.flinch > 0) B.flinch -= dt;
  if (B.dizzy > 0) B.dizzy -= dt;
  const nx = P[B.phase + 1];
  if (nx && nx.at && (saved >= (nx.at.saved ?? 99) || sim.t >= (nx.at.t ?? 1e9) * M.every)) {
    B.phase++;
    B.t = Math.min(B.t, 2.2 * M.every);
    bossPhaseOn(sim, B, false);
  }
  const ph = P[B.phase] || {};
  // where the boss hovers: drifting over the top, leaning toward what it attacks
  let gx = Math.sin(sim.t * 0.45) * R * (B.kind === 'blizzard' ? 0.25 : 0.45), gy = R + 1.0;
  const A = B.atk;
  if (A && A.name === 'gale') gx = A.dir * R * 0.3; // upwind: the swirl runs leftward over the top when dir is +1
  else if (A && A.aim) gx = clamp(A.aim, -R * 0.6, R * 0.6);
  if (B.kind === 'golem' || B.kind === 'salamander' || B.den) gy = R + 0.75;
  if (A && A.name === 'stomp' && A.ph === 'warn') gy += 0.7 * Math.sin(Math.PI * clamp(1 - A.t / A.dur, 0, 1) * 0.5); // rises before the slam
  if (B.stk > 0) { B.stk -= dt; mvStep(sim, B, dt); if (B.kind === 'owl') sim.owlStep(B, dt); return; } // Chick Strike (sim/strike.js): frozen or glued where it hovers, its attack clock stopped
  const s = Math.min(1, dt * 3);
  if (Math.abs(gx - B.x) > 0.02) B.face = gx > B.x ? 1 : -1;
  B.x += (gx - B.x) * s;
  B.y += (gy - B.y) * Math.min(1, dt * (A && A.name === 'stomp' && A.ph === 'act' ? 30 : 4));
  if (B.kind === 'salamander') sim.salBossPose?.(B); // the creature is the boss (0.8.19: his lava comes from the volcano he roars at)
  else if (B.kind === 'blizzard' && sim.level.bossFight.gecko) sim.geckoBossPose(B); // L15: the frost gecko in the vault is the boss
  else if (B.kind === 'golem' && sim.level.bossFight.thorn) sim.thornBossPose(B); // L20: Duke Quartz in the vault is the boss
  else if (B.kind === 'gator') sim.gatorBossPose?.(B); // v3.7: Grandpa Gator lies in the outer channel
  else if (B.den) sim.thiefBossPose(B); // v3.6: the thief boss throws from its mouth
  else if (B.kind === 'raccoon') sim.bandBossPose?.(B); // 0.8.17 bandit: he stands in the yard under the vault
  // quake after a stomp
  if (B.quake > 0) {
    B.quake -= dt;
    if ((B.qk -= dt) <= 0) {
      B.qk = 0.12;
      for (const e of sim.aliveEggs()) if (e.honey <= 0) { const m = e.body.getMass() * M.power; e.body.applyLinearImpulse(Vec2((sim.rand() - 0.5) * 1.1 * m, sim.rand() * 0.55 * m), e.body.getPosition(), true); }
    }
  }
  thrownStep(sim, B, dt);
  if (ph.heat) heatStep(sim, B, dt, M);
  if (B.fog && (B.fog.t -= dt) <= 0) { B.fog = null; sim.emit('fogGone', {}); }
  mvStep(sim, B, dt); // the variety moves' after-effects (sim/bossmoves.js)
  if (B.kind === 'owl') sim.owlStep(B, dt); // v4: the Clockwork Owl's gears, bombs and jams (sim/owl.js)
  if (B.kind === 'snake') return; // its attacks are the snakes' own
  const held = (B.kind === 'blizzard' && sim.level.bossFight.gecko && sim.geckoHold()) || (B.kind === 'golem' && sim.level.bossFight.thorn && sim.thornHold()); // L20: the same for Duke Quartz // L15: an attack due while the gecko can't act waits for him
  if (!A) {
    if ((B.t -= dt) > 0 || !ph.attacks || !ph.attacks.length) return;
    if (held) { B.t = 0; return; }
    const name = ph.attacks[B.k++ % ph.attacks.length];
    const a = (B.den && !sim.thiefCanThrow()) || (B.kind === 'gator' && !sim.gatorCanAttack()) ? null : startAttack(sim, B, name, M); // v3.6: a busy or trapped thief boss can't attack
    if (!a) { B.t = 1; return; }
    a.name = name;
    a.ph = 'warn';
    a.dur = a.t = (WARN[name] || 1) * M.warn;
    B.atk = a;
    if (B.den && name === 'pop') popHide(sim, a.dur + MV_POP_T * M.hold + 0.2); // it dives into its tunnel (sim/bossmoves.js)
    else if (B.den) sim.thiefToss(a.dur + 0.35);
    sim.emit('bossWarn', { kind: B.kind, attack: name, x: B.x, y: B.y, ring: a.ring, dir: a.dir });
    return;
  }
  if (A.ph === 'warn') {
    if (held) return; // the telegraph pauses while he is dazed, frozen or licking
    if ((A.t -= dt) > 0) return;
    if (B.kind !== 'kingcrab' && sim.warpStrike('boss', B)) return; // v3.4: a warp gate cancels the attack and pushes the boss back (the King Crab's claws meet it themselves)
    A.ph = 'act';
    A.t = A.name === 'gale' ? GALE_T : 0.35;
    A.dur = A.t;
    if (A.name === 'gale' && B.kind === 'blizzard' && sim.level.bossFight.gecko) { const C = sim.geckoOf(); if (C && sim.salLive(C)) A.ch = sim.salCh(C); } // his gale blows hardest along his own channel
    if (A.name === 'gale' && B.kind === 'blizzard') A.turn = 0.7; // 2026-11-16 (mykee): the blizzard's gale also drags the rings round (gently: Grandpa Gator's roll spins them much faster)
    actAttack(sim, B, A, M);
    if (A.name === 'gale') animalsHit(sim, 'gust', { dir: A.dir, power: (sim.level.bossFight.gale ?? 5) * M.power / 5, dur: GALE_T });
    sim.emit('bossAct', { kind: B.kind, attack: A.name, x: B.x, y: B.y, ring: A.ring, dir: A.dir });
    return;
  }
  if (A.name === 'gale') galeForce(sim, A, M, dt);
  if ((A.t -= dt) <= 0) { B.atk = null; B.t = (ph.every || 6) * M.every * pace(B); }
}

// pick targets and set up the telegraph; null = nothing worth attacking now
function startAttack(sim, B, name, M) {
  if (MOVES.has(name)) return mvStart(sim, B, name, M); // sim/bossmoves.js
  if (B.kind === 'kingcrab') return sim.kcStart(B, name, M); // world 8 (sim/kingcrab.js): its claws
  const T = targets(sim), n = sim.rings.length, F = sim.level.bossFight;
  const floorOf = (e) => sim.rings[Math.min(n - 1, sim.channelOf(e))];
  switch (name) {
    case 'gale': {
      const C = B.kind === 'blizzard' && sim.level.bossFight.gecko ? sim.geckoOf() : null;
      if (C && sim.salLive(C)) { B.lastDir = C.dir; return { dir: C.dir }; } // L15: the way the gecko faces
      // blows the way that pushes the most advanced egg toward its nearest thorns or gap, else alternates
      const dir = sim.rand() < 0.7 ? -B.lastDir : B.lastDir;
      B.lastDir = dir;
      return { dir };
    }
    case 'freeze': {
      const C = B.kind === 'blizzard' && sim.level.bossFight.gecko ? sim.geckoOf() : null;
      if (C && sim.salLive(C)) { // L15: a wall of the gecko's own channel, the one nearer the leading egg (else the other)
        const c = sim.salCh(C), ec = T.length ? sim.channelOf(T[0]) : c, pick = ec < c ? [c - 1, c] : [c, c - 1];
        const ri = pick.find((i) => i >= 0 && i < n && sim.rings[i].grabbable && !ringLocked(sim, sim.rings[i]));
        return ri == null ? null : { ring: ri };
      }
      // the ring under the most eggs (ties: the furthest egg's floor) that the player can still turn
      const cnt = new Map();
      for (const e of T) { const r = floorOf(e); if (r.grabbable && !ringLocked(sim, r)) cnt.set(r.i, (cnt.get(r.i) || 0) + 1 + sim.channelOf(e) * 0.01); }
      if (!cnt.size) return null;
      const ri = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0][0];
      return { ring: ri };
    }
    case 'icicles': {
      const hang = WARN.icicles * M.warn, list = [];
      for (const e of T.slice(0, M.n)) { const I = hangIcicle(sim, e, false, hang); if (I) list.push(I); }
      return list.length ? { n: list.length } : null;
    }
    case 'stomp': {
      // crystal walls rise between the leading eggs and their nearest way down
      const spots = [];
      for (const e of T.slice(0, B.phase >= 1 ? 2 : 1)) { const w = wallSpot(sim, e); if (w && !spots.some((s) => s.ri === w.ri && Math.abs(wrap(s.la - w.la)) * sim.rings[w.ri].r < 0.8)) spots.push(w); }
      return { spots };
    }
    case 'punch': {
      const e = T[0];
      if (!e) return null;
      let ring = floorOf(e);
      const D = B.kind === 'golem' && F.thorn && sim.duke ? sim.duke() : null;
      if (D && sim.salLive(D)) { // L20: his tail swipes a wall of his own channel (the egg's floor when it is one of them, else the outer one)
        const c = sim.salCh(D), ok = (r) => r && r.i > 0 && r.grabbable && !r.gear && !ringLocked(sim, r);
        const pick = [ring.i === c || ring.i === c - 1 ? ring : null, sim.rings[c], sim.rings[c - 1]].find(ok);
        if (pick) ring = pick;
      }
      if (!ring.grabbable || ring.gear || ringLocked(sim, ring)) ring = sim.rings.find((r) => r.grabbable && !r.gear && !ringLocked(sim, r) && r.i > 0);
      if (!ring) return null;
      const dir = ring.oneway || (sim.rand() < 0.5 ? 1 : -1);
      return { ring: ring.i, dir };
    }
    case 'rock': case 'rock2': case 'rock3': {
      if (sim.menaceMay && !sim.menaceMay('boss', 'volley')) return null; // 0.8.19 (aggroB): the menace director's say
      const spots = [], nV = Math.min(3, (name === 'rock3' ? 3 : name === 'rock2' ? 2 : 1) + (B.phase >= 2 ? 1 : 0)); // more per phase: the last phase adds one
      for (const e of T.slice(0, nV)) {
        const ring = floorOf(e), p = e.body.getPosition();
        spots.push({ ri: ring.i, la: Math.atan2(p.y, p.x) - ring.body.getAngle() });
      }
      // 0.8.19 a volley with fewer eggs out than bombs: the rest land ahead of the leading egg, on its way to its nearest gap
      for (let j = 1; spots.length < nV && T[0] && j <= 2; j++) {
        const e = T[0], ring = floorOf(e), p = e.body.getPosition(), ga = nearestGap(sim, ring, e), s0 = ga ? Math.sign(ga) : 1;
        spots.push({ ri: ring.i, la: Math.atan2(p.y, p.x) + s0 * j * (1.1 / ring.r) - ring.body.getAngle() });
      }
      if (!spots.length) return null;
      return { spots, aim: T[0].body.getPosition().x };
    }
    case 'throw': case 'throw2': {
      const spots = [], two = name === 'throw2';
      const throws = F.throws || ['thorn', 'curse'];
      for (const e of T.slice(0, two ? 2 : 1)) { const p = e.body.getPosition(); spots.push({ x: p.x, y: p.y, ch: sim.channelOf(e), type: throws[B.tk++ % throws.length] }); }
      if (two && spots.length === 1) {
        // one egg left: the second throw lands ahead of it, on its way to the nearest gap
        const e = T[0], p = e.body.getPosition(), ring = floorOf(e), ch = sim.channelOf(e), rad = Math.hypot(p.x, p.y);
        const ga = nearestGap(sim, ring, e), a = Math.atan2(p.y, p.x) + (ga ? Math.sign(ga) : 1) * Math.min(0.9 / rad, Math.abs(ga || 1) * 0.6);
        spots.push({ x: rad * Math.cos(a), y: rad * Math.sin(a), ch, type: throws[B.tk++ % throws.length] });
      }
      if (!spots.length) return null;
      return { spots, aim: spots[0].x };
    }
    case 'fog': {
      const e = T[0];
      if (!e) return null;
      return { ring: floorOf(e).i };
    }
    case 'sweep': case 'roll': return sim.gatorAttack ? sim.gatorAttack(B, name, M) : null; // v3.7 Grandpa Gator (sim/bayou.js)
    case 'bolt': case 'bolt2': {
      // the section of ring right under the leading egg(s) crackles, then lightning strikes it
      const spots = [];
      for (const e of T.slice(0, name === 'bolt2' ? 2 : 1)) {
        const ring = floorOf(e), p = e.body.getPosition(), la = ((Math.atan2(p.y, p.x) - ring.body.getAngle()) % TAU + TAU) % TAU;
        let si = -1, bd = 1e9;
        ring.segs.forEach((g, k) => { if (!g.alive) return; const d = Math.abs(wrap((g.a0 + g.a1) / 2 - la)); if (d < bd) { bd = d; si = k; } });
        if (si >= 0 && !spots.some((q) => q.ri === ring.i && q.si === si)) spots.push({ ri: ring.i, si });
      }
      return spots.length ? { spots, aim: T[0].body.getPosition().x } : null;
    }
    default: return B.kind === 'owl' ? sim.owlStart(B, name) : null; // v4: the Clockwork Owl (sim/owl.js)
  }
}

// signed world-angle from egg e to the nearest open gap of ring (radians), or 0
function nearestGap(sim, ring, e) {
  const p = e.body.getPosition(), la = Math.atan2(p.y, p.x) - ring.body.getAngle();
  let best = 0, bd = 1e9;
  for (const g of ring.gaps) {
    if (!sim.gapOpenFor(g, e)) continue;
    const d = wrap(g.a - la);
    if (Math.abs(d) < bd) { bd = Math.abs(d); best = d; }
  }
  return best;
}
// a crystal wall spot on egg e's floor, between it and its nearest gap, clear of every egg
function wallSpot(sim, e) {
  const n = sim.rings.length, c = sim.channelOf(e);
  if (c >= n) return null;
  const ring = sim.rings[c], p = e.body.getPosition(), la = Math.atan2(p.y, p.x) - ring.body.getAngle();
  const ga = nearestGap(sim, ring, e), r = ring.r - RING_TH / 2;
  if (!ga) return null;
  const g = ring.gaps.reduce((b, q) => (Math.abs(wrap(q.a - la - ga)) < Math.abs(wrap(b.a - la - ga)) ? q : b), ring.gaps[0]);
  const room = Math.abs(ga) * r - g.len / 2 - 0.12;
  if (room < 0.42) return null;
  const at = la + Math.sign(ga) * Math.min(room, Math.max(0.45, room * 0.5)) / r;
  const q = ringPoint(sim, c, at, r - 0.2);
  if (!sim.solidAt(ring, q.x * 1.05, q.y * 1.05)) return null;
  for (const o of sim.aliveEggs()) { const op = o.body.getPosition(); if (Math.hypot(op.x - q.x, op.y - q.y) < 0.42) return null; }
  return { ri: c, la: at };
}

function actAttack(sim, B, A, M) {
  if (MOVES.has(A.name)) { mvAct(sim, B, A, M); return; } // sim/bossmoves.js
  if (B.kind === 'kingcrab') { sim.kcAct(B, A, M); return; }
  switch (A.name) {
    case 'freeze': {
      const R = sim.bx.rl[A.ring];
      R.frost = Math.max(R.frost, FREEZE_T * M.hold);
      const q = sim.rings[A.ring];
      sim.emit('freeze', { ring: A.ring, why: 'breath', x: 0, y: q.r });
      break;
    }
    case 'icicles':
      break; // the icicles drop on their own timers
    case 'stomp': {
      B.quake = 0.8;
      B.qk = 0;
      sim.emit('bossStomp', { x: B.x, y: sim.level.bossFight.thorn ? B.y : sim.outerR }); // L20: the shock starts where the Duke slams his feet
      animalsHit(sim, 'quake', { power: M.power });
      // glass under the eggs cracks a little more with every stomp
      for (const ring of sim.rings) {
        if (!ring.M.hp) continue;
        for (const sg of ring.segs) {
          if (!sg.alive || sg.dying) continue;
          const q = ringPoint(sim, ring.i, (sg.a0 + sg.a1) / 2, ring.r);
          if (!sim.aliveEggs().some((e) => { const p = e.body.getPosition(); return Math.hypot(p.x - q.x, p.y - q.y) < 1.1; })) continue;
          sg.hp -= 1;
          if (sg.hp <= 0) { sg.dying = true; sim.defer(() => sim.breakSeg(sg, 'shatter')); } else sim.emit('glassCrack', { seg: sg });
        }
      }
      for (const s of A.spots) {
        const q = ringPoint(sim, s.ri, s.la, sim.rings[s.ri].r - RING_TH / 2 - 0.25);
        if (sim.aliveEggs().some((e) => { const p = e.body.getPosition(); return Math.hypot(p.x - q.x, p.y - q.y) < 0.36; })) continue;
        addWall(sim, 'crystal', s.ri, s.la, WALL_T);
      }
      break;
    }
    case 'punch': {
      const R = sim.bx.rl[A.ring];
      R.spin = Math.PI / 2;
      R.dir = A.dir;
      sim.emit('bossPunch', { ring: A.ring, dir: A.dir, x: B.x, y: B.y });
      break;
    }
    case 'rock': case 'rock2': case 'rock3':
      if (sim.menaceDone) sim.menaceDone('boss', 'volley', false);
      for (const s of A.spots) {
        const V = sim.volcOrigin ? sim.volcOrigin() : { x: B.x, y: B.y }; // 0.8.19 (aggroB): the volcano throws them, not his mouth
        const k = { ri: s.ri, la: s.la, ph: 'fly', t: 0, x0: V.x, y0: V.y, x: V.x, y: V.y, v: sim.salHot ? 1 : 0 };
        sim.lavaRocks.push(k);
        const q = sim.rockAt(k);
        sim.emit('lavaWarn', { x: q.x, y: q.y, ring: s.ri });
      }
      break;
    case 'throw': case 'throw2':
      for (const s of A.spots) B.throws.push({ ...s, x0: B.x, y0: B.y, t: 0 });
      break;
    case 'bolt': case 'bolt2':
      for (const q of A.spots) { const keep = sim.wx.bolt; sim.strike(q); sim.wx.bolt = keep; }
      break;
    case 'sweep': case 'roll': sim.gatorAct?.(B, A, M); break; // v3.7
    case 'fog':
      B.fog = { ri: A.ring, t: FOG_T * M.hold, dur: FOG_T * M.hold };
      sim.emit('bossFog', { ring: A.ring });
      break;
    default: if (B.kind === 'owl') sim.owlAct(B, A); // v4: the Clockwork Owl (sim/owl.js)
  }
}

// the gale: a strong sideways shove on everything loose; stone is too heavy for it, a chick or bubble flies
export function galeForce(sim, A, M, dt) {
  const el = A.dur - A.t;
  const ramp = clamp(Math.min(el / 0.3, A.t / 0.4), 0, 1);
  const acc = (A.gale ?? (sim.level.bossFight && sim.level.bossFight.gale) ?? 5) * M.power * ramp * A.dir;
  if (!acc) return;
  // the wind swirls along the channels: dir +1 = counter-clockwise (rightward along the bottom of the vault)
  const push = (body, k) => {
    const p = body.getPosition(), d = Math.hypot(p.x, p.y) || 1, m = body.getMass();
    body.applyForceToCenter(Vec2((-p.y / d) * acc * k * m, (p.x / d) * acc * k * m), true);
  };
  for (const e of sim.aliveEggs()) {
    if (e.honey > 0 || e.icy > 0) continue;
    // L15: the gecko's gale runs hardest along his own channel; 2026-11-16 (mykee: "the wind has no effect on the
    // eggs") every other egg still feels most of it
    const own = A.ch == null || sim.channelOf(e) === A.ch ? 1 : 0.4;
    push(e.body, own * (e.stone > 0 ? 0.3 * sim.gk : e.chick ? 1.3 : e.bubbleFix ? 1.6 : sim.gk)); // gk: the gale keeps its strength against heavier eggs (chicks and bubbles kept their weight)
  }
  if (A.turn) for (const r of sim.rings) { // the rings drift with the wind (a held ring is in the player's hand)
    if (r.held || r.motor || r.lock > 0 || !r.grabbable) continue;
    r.target = r.body.getAngle() + A.dir * A.turn * ramp * 0.05; // ~0.5 rad/s at full gale
  }
  for (const r of sim.rocks) if (r.alive && (A.ch == null || sim.chAt(Math.hypot(r.body.getPosition().x, r.body.getPosition().y)) === A.ch)) push(r.body, 0.5 * sim.gk);
  void dt;
}
// level gusts: streaks first (the telegraph), then a shove along the channels; snakes are blown too
function gustStep(sim, G, dt) {
  const L = sim.level.gusts, M = M_(sim);
  if ((G.t -= dt) > 0) {
    if (G.ph === 'blow') galeForce(sim, { dir: G.dir, dur: G.dur, t: G.t, gale: (L.strength ?? 4) }, M, dt);
    return;
  }
  if (G.ph === 'wait') {
    G.ph = 'warn'; G.dir = sim.rand() < 0.5 ? -1 : 1; G.t = G.dur = WARN.gust * M.warn;
    sim.emit('gustWarn', { dir: G.dir });
  } else if (G.ph === 'warn') {
    G.ph = 'blow'; G.t = G.dur = L.dur ?? 2.2;
    sim.emit('gust', { dir: G.dir });
    animalsHit(sim, 'gust', { dir: G.dir, power: (L.strength ?? 4) * M.power / 5, dur: G.dur });
  } else { G.ph = 'wait'; G.t = (L.every || 8) * M.every; }
}

export function galeNow(sim) {
  const G = sim.bx && sim.bx.gust;
  if (G && G.ph !== 'wait') return G.ph === 'warn' ? 0.25 * G.dir * clamp(1 - G.t / G.dur, 0, 1) : G.dir * clamp(Math.min((G.dur - G.t) / 0.3, G.t / 0.4), 0, 1);
  const B = sim.bx && sim.bx.boss, A = B && B.atk;
  if (B && B.mv && B.mv.wgust) return B.mv.wgust.dir * Math.max(0.35, wgustBeat(B.mv.wgust)); // the storm eagle's wing gust (sim/bossmoves.js)
  if (A && A.name === 'wgust' && A.ph === 'warn') return 0.3 * A.dir * clamp(1 - A.t / A.dur, 0, 1);
  if (!A || A.name !== 'gale') return 0;
  if (A.ph === 'warn') return 0.25 * A.dir * clamp(1 - A.t / A.dur, 0, 1);
  return A.dir * clamp(Math.min((A.dur - A.t) / 0.3, A.t / 0.4), 0, 1);
}

// thrown orbs fly from the boss to their marked spot, then float there as orbs
function thrownStep(sim, B, dt) {
  for (let i = B.throws.length - 1; i >= 0; i--) {
    const T = B.throws[i];
    if ((T.t += dt) < THROW_FLY) continue;
    B.throws.splice(i, 1);
    const mine = sim.orbs.filter((o) => o.alive && o.src === 'boss');
    if (mine.length >= 4) { mine[0].alive = false; sim.kill.push(mine[0].body); }
    const o = sim.addOrb(T.type, Math.min(T.ch, sim.rings.length - 1), Math.atan2(T.y, T.x), 'boss', Math.hypot(T.x, T.y));
    sim.emit('bossThrow', { power: o.type, x: T.x0, y: T.y0, x2: o.x, y2: o.y });
  }
}

// rising heat: an egg that waits in one channel too long cracks (water resets it)
function heatStep(sim, B, dt, M) {
  const lim = HEAT_T * M.heat, n = sim.rings.length;
  for (const e of sim.aliveEggs()) {
    const c = sim.channelOf(e);
    let H = B.heat[e.id];
    if (!H || H.ch !== c || c >= n || e.water > 0) { B.heat[e.id] = { ch: c, t: 0 }; continue; }
    const was = H.t;
    H.t += dt;
    const p = e.body.getPosition();
    if (was < lim - 1.2 && H.t >= lim - 1.2) sim.emit('heatWarn', { egg: e, x: p.x, y: p.y });
    if (H.t >= lim) { H.t = lim - 4.5; sim.emit('heatCrack', { egg: e, x: p.x, y: p.y }); sim.crack(e, 0, 'heat'); }
  }
}
export function heatOf(sim, egg) {
  const B = sim.bx && sim.bx.boss;
  if (!B || !(bossPhases(sim)[B.phase] || {}).heat) return 0;
  const H = B.heat[egg.id];
  return H ? clamp(H.t / (HEAT_T * M_(sim).heat), 0, 1) : 0;
}

// ---------- state (planner / rewind)
export function v31State(sim) {
  const X = sim.bx;
  if (!X) return null;
  const B = X.boss;
  return {
    gust: X.gust ? { ...X.gust } : null, ice: X.ice.map((I) => ({ ...I })), walls: X.walls.filter((W) => W.alive).map(({ fix, ...W }) => ({ ...W })), wallId: X.wallId,
    rl: X.rl.map((R) => ({ ...R })), iceT: X.iceT, iceK: X.iceK,
    segIce: sim.rings.map((r) => r.segs.map((g) => g.ice || 0)),
    boss: B ? { ...B, atk: B.atk ? JSON.parse(JSON.stringify(B.atk)) : null, throws: B.throws.map((T) => ({ ...T })), fog: B.fog ? { ...B.fog } : null, heat: JSON.parse(JSON.stringify(B.heat)), mv: B.mv ? JSON.parse(JSON.stringify(B.mv)) : null } : null,
  };
}
export function v31Load(sim, S) {
  if (!S || !sim.bx) return;
  const X = sim.bx;
  X.ice = S.ice.map((I) => ({ ...I }));
  X.gust = S.gust ? { ...S.gust } : null;
  X.wallId = S.wallId;
  X.rl = S.rl.map((R) => ({ ...R }));
  X.iceT = S.iceT;
  X.iceK = S.iceK;
  X.walls = S.walls.map((W) => { const w = { ...W, fix: null }; wallFix(sim, w); return w; });
  (S.segIce || []).forEach((a, i) => a.forEach((v, k) => { if (sim.rings[i].segs[k]) sim.rings[i].segs[k].ice = v; }));
  sim.rings.forEach((ring, i) => { const R = X.rl[i]; ring.lock = R && (R.frost > 0 || R.spin > 0) ? 1 : 0; });
  if (S.boss) {
    const B = S.boss;
    X.boss = { ...B, atk: B.atk ? JSON.parse(JSON.stringify(B.atk)) : null, throws: B.throws.map((T) => ({ ...T })), fog: B.fog ? { ...B.fog } : null, heat: JSON.parse(JSON.stringify(B.heat)), mv: B.mv ? JSON.parse(JSON.stringify(B.mv)) : null };
  }
}
