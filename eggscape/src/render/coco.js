// Coco the monkey in play (0.8.17, level 10): the sim (sim/coco.js) moved onto the artist's rig (render/monkey.js, not
// redrawn here). Every pose is the artist's own (monkeyPose), placed from the point where he grips his ring; the tricks
// the artist did not draw are built from the rig's own numbers: the hand-over-hand crossing pins one hand on each ring
// (a0 / a1), the tail that lifts an egg coils round it (0.8.21: render/monkey.js o.egg), and his hang is shortened
// (by) so his head stays off the floor ring. drawCocos draws the peels and him in the creature layer (under the eggs);
// drawCocoOver draws the tail's pass across the front of an egg he holds and a peel in flight; cocoEvent gives each moment its
// sound and its word.
// 0.8.21: the hunt (hand over hand along the ceiling: monkeyPose 'brach' on his stride), the wind-up (the egg swings round
// him on his tail, his grin and his eyes on the middle of the vault), the throw's streak, the coconut (hanging by his tail,
// both hands holding it over the shadow on the floor under him), and the shapes of its moments: a crack burst on the egg,
// the halves and stars of a bonk, a split on a chick (no rings).
import { monkeyPose, monkeyBlend, drawMonkey, drawPeel, drawCoconut, drawFingers, TOSS_RELEASE } from './monkey.js';
import { COCO, cocoFlyAt } from '../sim/coco.js';

const RING_TH = 0.16, EGG_W = 0.42, EGG_H = 0.56; // (sim/geom.js)
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss = (a, b, v) => { const u = clamp((v - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
const lerp = (a, b, k) => a + (b - a) * k;
const back = (u, s = 1.6) => { u -= 1; return u * u * ((s + 1) * u + s) + 1; };
const wrap = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
// 0.8.18: in play Coco is drawn 1.7x the size that fits his channel, from the same grip point on his ring (at 450x1000 he
// was about one egg tall and his face did not read); hanging he reaches over the floor ring, standing over the ceiling ring.
// The rig's floor depth D is counted in the bigger units, so his feet still land on the floor and his hands on the rings;
// what he grabs and what hits him is the sim's and is unchanged.
// 0.8.21: 2.1x (the owner: "a bit larger, just like the way we did it with raccoon"): on a ring at 450x1000 he is about
// 50 x 72 px beside the raccoon's 63 x 80. He hangs a little shorter under his hands (HANG) and his tail (TAILHANG), so
// his feet reach no further down than they did. The sim is untouched: his size is only how he is painted.
export const COCO_PLAY = 2.1;
const HANG = 0.94, TAILHANG = 0.52;
const HX = -8; // rig units: his hands hold a little behind his grip point (the egg in his tail hangs clear of his far hand)
const DM = {}; // per monkey: the pose he froze in, the time he froze
let CALM = false;
export function cocoCalm(on) { CALM = !!on; }

// ---------------------------------------------------------------- the rig's numbers, placed
// metres per 100 rig units: his channel's height is COCO_FIT rig units (the ride's feet just touch the floor)
const COCO_FIT = 92;
export const cocoScale = (gap) => clamp(gap / (COCO_FIT / 100), 0.8, 1.1);
// a point (X, Y) of the anchor's frame (rig units, y down) in pose p's torso frame
function toTorso(p, X, Y) {
  const sx = 1 + p.sq * 0.7, sy = 1 - p.sq, c = Math.cos(p.rot), s = Math.sin(p.rot);
  const x = X / sx - p.dx, y = Y / sy + p.by - p.dy;
  return [x * c + y * s, -x * s + y * c];
}
function fromTorso(p, lx, ly) {
  const sx = 1 + p.sq * 0.7, sy = 1 - p.sq, c = Math.cos(p.rot), s = Math.sin(p.rot);
  return [sx * (p.dx + lx * c - ly * s), sy * (-p.by + p.dy + lx * s + ly * c)];
}
const mix = (A, B, k) => { const o = {}; for (const key in A) o[key] = typeof A[key] === 'number' ? A[key] + ((B[key] ?? A[key]) - A[key]) * k : A[key]; return o; };
// a floor pose (anchor between his feet) seen from the grip, D rig units above the floor
const onFloor = (p, D) => { p.by -= D; return p; };
// the hang, shortened (the artist's tail is long: his head would reach through the floor ring); the curl stays on the ring
function hangPose(t) {
  const p = monkeyPose('hang', t);
  p.by *= TAILHANG; p.dx *= TAILHANG;
  const [tx, ty] = toTorso(p, 0, 1); p.tx = tx; p.ty = ty;
  return p;
}
// both hands on the ring, swinging with the ring (rp: the sim's swing phase, so the pump matches the ring's rock)
// 0.8.21: hung a little shorter, his hands a stride apart on the real ring (where the hunt's first stride leaves from)
const strideL = (M) => (COCO.hunt.stride / M) * 100;
const setHands = (p, M) => { const L = strideL(M); [p.a0x, p.a0y] = toTorso(p, -L / 2 + HX, -1); [p.a1x, p.a1y] = toTorso(p, L / 2 + HX, -1); return p; };
function ridePose(rp, M) {
  const p = monkeyPose('ride', rp / 4.2);
  p.by *= HANG; p.dx = p.dx * HANG + HX;
  return setHands(p, M);
}
// 0.8.21 the coconut: he hangs from the ring by his near hand and holds the coconut out in the other, beside his head
// and over its shadow on the floor (it was held under his head hanging by his tail: at his size that was below the floor,
// and no hand was seen on it). nutUp: he takes hold of the ring and the coconut comes out from behind his back; nut: held
// out, tongue out, eyes on the floor under it; drop: the hand opens; munch: brought to his mouth, three bites.
// (The hand itself is put under the coconut where it really is: nutNow, after the blend.)
function nutPose(t, ph, u, M) {
  const p = ridePose(0, M), sw = CALM ? 0 : Math.sin(t * 2.3);
  p.dx += -7 + 1.5 * sw; p.rot = 0.1 + 0.03 * sw; p.sq = 0; p.hr = 0.16; p.f0x = -9 + 2 * sw; p.f0y = 23; p.f1x = 7 - 2 * sw; p.f1y = 22; p.tb = 10 + 3 * sw;
  setHands(p, M); p.g1 = 0; p.grip = 1;
  p.happy = 0; p.smile = 1; p.teeth = 1; p.brow = 0.8; p.look = 0.9; p.looky = 0.9; p.jaw = 0.3; p.tongue = ph === 'nut' || ph === 'nutUp' ? 1 : 0; p.ta = 0.9; p.lid = 0.1;
  if (ph === 'drop') { p.jaw = 0.6; p.brow = 1; p.lid = 0; p.pup = 0.6; }
  if (ph === 'munch') { const c = Math.abs(Math.sin(t * 13)); p.cheek = 1; p.jaw = 0.1 + 0.35 * c; p.happy = u > 0.3 ? 1 : 0; p.looky = 0; p.look = 0.6; p.tongue = 0; }
  return p;
}
// the hunt's stride, the same way: shorter under his hands, the hands' places on the ring kept
function huntPose(t, C, M) {
  const p = monkeyPose('brach', t, (C.hd || 0) / COCO.hunt.stride, { L: strideL(M) }), A = fromTorso(p, p.a0x, p.a0y), B = fromTorso(p, p.a1x, p.a1y);
  p.by *= HANG; p.dx = p.dx * HANG + HX;
  [p.a0x, p.a0y] = toTorso(p, A[0] + HX, A[1]); [p.a1x, p.a1y] = toTorso(p, B[0] + HX, B[1]);
  return p;
}
// the hand-over-hand crossing at depth v (0 = both hands on the ceiling ring, 1 = standing on the floor), from the grip's
// frame. fx: where on the floor his far hand holds (rig units along, + = the way he faces). One hand on each ring between.
function crossPose(t, v, D, fx, stretch, MM) {
  const A = ridePose(t * 4.2, MM), B = onFloor(monkeyPose('idle', t), D);
  B.dx += fx * 0.8;
  const M = mix(A, A, 0); M.dx = -4; M.by = -D * 0.54; M.rot = 1.0; M.hr = 0.25; M.look = 0.9; M.looky = 0.6; M.jaw = 0.35; M.teeth = 1; M.smile = 1; M.sq = -0.05 - 0.12 * stretch; M.grip = 1;
  M.f0x = -6; M.f0y = 24; M.f1x = 6; M.f1y = 26; M.tx = -34; M.ty = 8; M.tb = 10; M.tc = 1.3;
  const e1 = ss(0, 0.38, v), e2 = ss(0.62, 1, v);
  const p = e2 > 0 ? mix(M, B, e2) : mix(A, M, e1);
  // the hands: near one on the ceiling ring until late, far one reaches down to the floor ring early
  const ceil = [-strideL(MM) / 2 + HX, -1], flo = [fx, D + 1];
  const reach = ss(0.05, 0.34, v), letC = ss(0.66, 0.86, v), letF = ss(0.84, 1, v);
  const farX = lerp(strideL(MM) / 2 + HX, flo[0], reach), farY = lerp(-1, flo[1], reach) - Math.sin(reach * Math.PI) * 10;
  if (letF < 1) { const [hx, hy] = toTorso(p, farX, farY); p.a1x = lerp(hx, p.a1x, letF); p.a1y = lerp(hy, p.a1y, letF); }
  if (letC < 1) { const [hx, hy] = toTorso(p, ceil[0], ceil[1] - 4 * Math.sin(letC * Math.PI)); p.a0x = lerp(hx, p.a0x, letC); p.a0y = lerp(hy, p.a0y, letC); }
  p.ab = 1;
  // 0.8.21 his grips: the near hand on the ceiling ring until it lets go; the far hand opens, reaches down, closes on the floor ring
  p.g0 = 1 - letC; p.g1 = Math.max(1 - ss(0.04, 0.1, v), ss(0.28, 0.36, v) * (1 - letF));
  return p;
}

// 0.8.21 at his size his head is as tall as his channel: an egg under him would sit in front of his face. So when he looks
// at an egg, reaches for it or holds it, he hangs off to the side of it (hands where they are on the ring, the body
// swung aside), his face beside the egg.
const CLEAR = 31; // rig units between his head's middle and the egg's
function dodge(p, sim, C, M) {
  let e = C.eid ? sim.cocoEgg(C.eid) : C.tgt ? sim.cocoEgg(C.tgt) : null;
  if (!e) { let best = 9; for (const q of sim.aliveEggs()) { const r = sim.cocoRel(C, q); if (r.ch === C.ch && Math.abs(r.f) < best) { best = Math.abs(r.f); e = q; } } }
  if (!e) return p;
  const X = ((sim.cocoRel(C, e).f * (C.face < 0 ? -1 : 1)) / M) * 100, hx = p.dx + 3, d = hx - X;
  if (Math.abs(d) >= CLEAR) return p;
  const sh = clamp((d > 4 ? 1 : -1) * (CLEAR - Math.abs(d)), -27, 27);
  p.dx += sh; p.rot += sh * 0.004; p.hr -= sh * 0.006;
  return setHands(p, M);
}

// the pose (in the grip's frame) and how to draw him for the sim's phase
function lookOf(sim, C, t, D, M) {
  const u = C.dur > 0 ? clamp(1 - C.t / C.dur, 0, 1) : 0, o = { eye: undefined, alpha: C.alpha ?? 1, pop: 1, frozen: 0 };
  let p;
  switch (C.ph) {
    case 'in': p = hangPose(t); o.pop = 0.25 + 0.75 * back(ss(0, 0.8, u)); o.alpha *= ss(0, 0.35, u); break;
    case 'hang': p = hangPose(t); if (u > 0.55) { p.look = 0.6; p.brow = 0.8; } break; // a sly look before the trick
    case 'hunt': p = huntPose(t, C, M); break;
    case 'peer': p = dodge(ridePose(C.rp, M), sim, C, M); p.look = 0.25; p.looky = 1; p.brow = 0.9; p.smile = 1; p.jaw = 0.15; p.tongue = 1; p.ta = 0.4; p.happy = 0; break; // over it: a long look down, licking his lips
    case 'wind': { // the wind-up: leaning into the swing, a huge grin, his eyes on the middle of the vault
      const ph = sim.cocoWindPh(u);
      p = ridePose(C.rp, M); p.rot += 0.08 * Math.cos(ph) - 0.12 * Math.sin(ph); p.dx += -8 * Math.cos(ph) - 22 * Math.sin(ph); setHands(p, M); p.happy = 0; p.smile = 1; p.jaw = 0.55 + 0.35 * u; p.teeth = 1; p.brow = 1; p.look = 0.15; p.looky = -1; p.tongue = 0; p.hr += 0.1 * Math.sin(ph + 1); // (0.8.21 his body swings round against the egg: it passes beside his face, not over it)
      o.eye = 'lock';
      break;
    }
    case 'nutUp': case 'nut': case 'drop': case 'munch': p = nutPose(t, C.ph, u, M); break;
    case 'gloat': p = hangPose(t); p.happy = 1; p.jaw = 0.75 + 0.2 * Math.abs(Math.sin(t * 9)); p.teeth = 1; p.smile = 1; break;
    case 'ride': case 'hold': case 'bored': case 'snatch': case 'aim': {
      p = ridePose(C.rp, M);
      if (C.ph !== 'ride') dodge(p, sim, C, M); // (his face beside the egg he is after or holds, never behind it)
      if (C.ph === 'snatch' || C.ph === 'hold') { p.rot -= 0.1; p.hr += 0.14; setHands(p, M); } // (he cocks his head at the egg in his tail)
      if (C.ph === 'aim') { o.eye = 'lock'; p.happy = 0; p.brow = 0.9; p.smile = 1; p.teeth = 1; p.jaw = 0.25; p.tongue = 1; p.ta = 0.6; }
      if (C.ph === 'snatch') { p.happy = 0; o.eye = 'lock'; p.jaw = 0.4; p.teeth = 1; }
      if (C.ph === 'hold') { const h = Math.abs(Math.sin(t * 9)); p.happy = Math.sin(t * 2.3) > -0.2 ? 1 : 0; p.jaw = 0.55 + 0.3 * h; p.teeth = 1; p.smile = 1; p.tongue = 0; }
      if (C.ph === 'bored') { p.look = 1; p.looky = 0.6; p.smile = 0.2; p.jaw = 0.1; }
      break;
    }
    case 'down': case 'up': {
      const v = C.ph === 'down' ? u : 1 - u, gA = sim.cocoGripA(C), fA = sim.rings[C.ch].body.getAngle() + C.lf;
      const fx = (wrap(fA - gA) * (sim.cocoFloorR(C)) / M) * 100 * (C.face < 0 ? -1 : 1);
      p = crossPose(t, v, D, clamp(fx, -30, 60), clamp(C.cs / Math.max(0.01, sim.cocoM(COCO.crossShake)), 0, 1), M);
      break;
    }
    case 'slip': {
      const DX = Math.abs(wrap(C.sd - C.sa)) * sim.cocoFloorR(C) / M * 100;
      p = monkeyPose('slipoff', t, u, { dx: DX, drop: D * (C.sv || 1) + (1 - (C.sv || 1)) * 0 });
      if (C.sv < 1) p.dy -= D * (1 - C.sv) * (1 - u); // let go half way down: starts lower
      break;
    }
    case 'out': p = monkeyPose('slipoff', t, clamp(u * 0.8, 0, 0.8), { dx: 150, drop: 260 }); break;
    case 'leap': p = u < 0.45 ? onFloor(monkeyPose('scared', t), D * (1 - u * 0.6)) : ridePose(t * 4.2, M); break;
    case 'land': p = onFloor(monkeyPose('idle', t), D); break;
    case 'eat': p = onFloor(monkeyPose('eat', t, u), D); break;
    case 'toss': p = onFloor(monkeyPose('toss', t, u), D); break;
    case 'laugh': case 'cheer': p = C.at === 'floor' ? onFloor(monkeyPose('laugh', t), D) : hangPose(t); if (C.at !== 'floor') { p.happy = 1; p.jaw = 0.7; } break;
    case 'dizzy': p = onFloor(monkeyPose('dizzy', t), D); break;
    case 'sulk': p = onFloor(monkeyPose('sulk', t), D); break;
    case 'asleep': p = onFloor(monkeyPose('defeated', t), D); break;
    default: p = hangPose(t);
  }
  return { p, o };
}

// the anchor: his grip point on the ceiling ring (r, a) in world metres
function anchorOf(sim, C) {
  const a = C.ph === 'slip' || C.ph === 'out' ? C.sa : sim.cocoA(C);
  return { a, r: sim.cocoGripR(C) };
}
// draw f in his frame: (0, 0) = the grip point, x along the ring, y DOWN = radially out (toward his floor), px units
function inFrame(ctx, a, r, k, f) {
  ctx.save();
  ctx.translate(r * Math.cos(a), r * Math.sin(a)); ctx.scale(1 / k, -1 / k); ctx.rotate(Math.atan2(-Math.cos(a), -Math.sin(a)));
  try { f(); } catch (e) { /* never break the frame */ }
  ctx.restore();
}
// a world point in that frame (px)
function local(a, r, k, wx, wy) {
  const ox = r * Math.cos(a), oy = r * Math.sin(a), dx = (wx - ox) * k, dy = -(wy - oy) * k, rot = Math.atan2(-Math.cos(a), -Math.sin(a));
  return [dx * Math.cos(rot) + dy * Math.sin(rot), -dx * Math.sin(rot) + dy * Math.cos(rot)];
}
// the narrow top of an egg (world): where his tail's curl holds it
function eggTop(e) { const p = e.body.getPosition(), ang = e.body.getAngle(); return { x: p.x - Math.sin(ang) * 0.17, y: p.y + Math.cos(ang) * 0.17 }; }

// 0.8.21 what he holds, for the rig (render/monkey.js o.rings / o.egg), in his frame's px: the two rings of his channel
// (the ceiling he hangs from: its edge on his side is where his hands close; the floor) and the egg in his tail
function ringsOf(sim, C, r, k) {
  const f = sim.cocoFloorR(C), y = -r * k;
  return [{ x: 0, y, r0: r * k, r1: (r - RING_TH) * k }, { x: 0, y, r0: f * k, r1: (f + RING_TH) * k }];
}
function eggOf(e, a, r, k) {
  const q = e.body.getPosition(), ang = e.body.getAngle(), [x, y] = local(a, r, k, q.x, q.y), [x1, y1] = local(a, r, k, q.x - Math.sin(ang), q.y + Math.cos(ang));
  return { x, y, ang: Math.atan2(x1 - x, -(y1 - y)), w: EGG_W * k, h: EGG_H * k, side: 1 };
}
const HOLDS = new Set(['snatch', 'hold', 'bored', 'aim', 'wind']);
function poseNow(sim, C, t, k) {
  const gap = sim.cocoFloorR(C) - sim.cocoGripR(C), M = cocoScale(gap) * COCO_PLAY, D = (gap / M) * 100, s = M * k, u = s / 100, face = C.face < 0 ? -1 : 1;
  const D0 = DM[C.id] || (DM[C.id] = { ph: '', t0: 0, frz: null, ft: 0 });
  const { a, r } = anchorOf(sim, C), rings = ringsOf(sim, C, r, k);
  if (C.ph === 'frozen') {
    if (!D0.frz) { D0.frz = { ...(monkeyBlend('coco' + C.id, lookOf(sim, { ...C, ph: C.at === 'floor' ? 'sulk' : 'hang' }, t, D, M).p, t)) }; D0.ft = t; }
    const fe = C.eid ? sim.cocoEgg(C.eid) : null; // (frozen with the egg still in his tail)
    return { p: fe ? { ...D0.frz, ec: 1 } : D0.frz, o: { frozen: 1, alpha: 1, pop: 1 }, a, r, s, u, face, D, tt: D0.ft, rings, egg: fe ? eggOf(fe, a, r, k) : null };
  }
  D0.frz = null;
  const L = lookOf(sim, C, t, D, M);
  const egg = C.eid ? sim.cocoEgg(C.eid) : C.ph === 'aim' ? sim.cocoEgg(C.tgt) : null;
  const fast = C.ph === 'slip' || C.ph === 'out' || C.ph === 'down' || C.ph === 'up' || C.ph === 'leap' ? 28 : 11;
  const p = { ...monkeyBlend('coco' + C.id, L.p, t, C.ph === 'wind' || C.ph === 'hunt' ? 24 : fast) };
  handsOn(D0, C, p, L.p, t);
  const nut = NUTS.has(C.ph) ? nutNow(sim, C, { a, r, u, face }, p, t, k) : null;
  let E = null;
  if (egg && HOLDS.has(C.ph)) {
    // the tail's loop: open over the egg while he aims (wiggling: about to grab), down round it and shut as he snatches,
    // tight while he holds it and winds it up, open again just before the throw (and when he sets it down)
    const uu = C.dur > 0 ? clamp(1 - C.t / C.dur, 0, 1) : 0, w = CALM ? 0 : Math.sin(t * 11);
    E = eggOf(egg, a, r, k);
    let up = 0, kk = 1, ec = 1;
    if (C.ph === 'aim') { up = 0.6 - 0.14 * ss(0.6, 1, uu) + 0.03 * Math.abs(w); kk = ss(0, 0.45, uu); ec = 0; E.x += 0.1 * k * w * face; E.ang = 0; }
    else if (C.ph === 'snatch') { up = 0.46 * (1 - ss(0, 0.22, uu)); ec = ss(0.14, 0.4, uu); }
    else if (C.ph === 'bored') { ec = 1 - ss(0.3, 0.7, uu); kk = 1 - ss(0.55, 1, uu); up = 0.3 * ss(0.5, 1, uu); }
    else if (C.ph === 'wind') ec = 1 - ss(0.9, 0.985, uu); // (the coil opens before the egg leaves)
    E.y -= up * k;
    if (kk < 1) { const [cx, cy] = fromTorso(p, p.tx, p.ty); E.x = lerp(cx * u * face, E.x, kk); E.y = lerp(cy * u - 0.29 * E.h, E.y, kk); } // (from where the tail's own curl was)
    p.ec = ec;
  }
  return { p, o: L.o, a, r, s, u, face, D, tt: t, rings, egg: E, nut };
}
// 0.8.21 his hands never slide along the ring. When a pose moves a gripping hand's place (the hunt ended mid stride, a
// crossing ended, he took hold out of a tail hang), that hand lets go (opens), reaches under the ring and closes again
// on the new place, one hand at a time; a hand that is where it should be stays put on the ring.
// D0.H: per hand { on, x, y (the anchor's frame, rig units), mv: { x0, y0, x1, t0, grip } }
const STEP_T = 0.2;
const OWN = new Set(['hunt', 'down', 'up', 'slip', 'out', 'leap']); // (these poses step their own hands)
function handsOn(D0, C, p, tgt, t) {
  const H = D0.H || (D0.H = [{ on: false, x: 0, y: 0, mv: null }, { on: false, x: 0, y: 0, mv: null }]);
  for (let i = 0; i < 2; i++) {
    const h = H[i], o = H[1 - i], kx = i ? 'a1x' : 'a0x', ky = i ? 'a1y' : 'a0y', kg = i ? 'g1' : 'g0';
    if (h.mv && (t < h.mv.t0 || t - h.mv.t0 > 2)) h.mv = null; // (the clock jumped)
    if (OWN.has(C.ph) || !(tgt[kg] > 0.5)) { const A = fromTorso(p, p[kx], p[ky]); h.on = p[kg] > 0.5; h.x = A[0]; h.y = A[1]; h.mv = null; continue; }
    const want = fromTorso(tgt, tgt[kx], tgt[ky])[0];
    if (!h.mv && (!h.on || Math.abs(want - h.x) > 4) && !(h.on && o.mv && o.mv.grip)) h.mv = { x0: h.x, y0: h.on ? -1 : h.y, x1: want, t0: t, grip: h.on };
    let X = h.x, Y = -1, g = 1;
    if (h.mv) {
      const m = h.mv, f = clamp((t - m.t0) / STEP_T, 0, 1), e = ss(0.1, 0.9, f);
      m.x1 = want; X = lerp(m.x0, m.x1, e); Y = lerp(m.y0, -1, e) + (m.grip ? 9 * Math.sin(e * Math.PI) : 0);
      g = m.grip ? 1 - ss(0, 0.2, f) * (1 - ss(0.8, 1, f)) : ss(0.7, 1, f);
      if (f >= 1) { h.mv = null; h.on = true; h.x = want; X = want; Y = -1; g = 1; }
    } else h.on = true;
    [p[kx], p[ky]] = toTorso(p, X, Y); p[kg] = g;
  }
}

// ---------------------------------------------------------------- the peels on the floors (and in flight, over the eggs)
function drawPeels(ctx, sim, t, k, flying) {
  for (const P of sim.peels || []) {
    if ((P.ph === 'fly') !== flying) continue;
    const ring = sim.rings[P.ch]; if (!ring) continue;
    const rF = ring.r - RING_TH / 2, gap = rF - (sim.rings[P.ch - 1].r + RING_TH / 2), s = cocoScale(gap) * k * 0.95, a0 = sim.cocoPeelA(P), th = sim.cocoTheta(a0);
    // carried up the side, it slides back down the floor as it fades (gravity: ease in)
    const a = P.ph === 'drop' && Math.abs(th) > COCO.peelTh - 0.1 ? a0 - (Math.sign(th) * 2.2 * P.t * P.t) / rF : a0;
    if (P.ph === 'fly') { // from his hand along a little arc to where it lands, spinning
      const u = clamp(P.t / COCO.fly, 0, 1), e = ss(0, 1, u), aL = a, x1 = rF * Math.cos(aL), y1 = rF * Math.sin(aL);
      const x = lerp(P.x0, x1, e), y = lerp(P.y0, y1, e), lift = Math.sin(u * Math.PI) * 0.45, d = Math.hypot(x, y) || 1, ux = x / d, uy = y / d;
      const fa = Math.atan2(y - uy * lift, x - ux * lift);
      inFrame(ctx, fa, d - lift, k, () => drawPeel(ctx, 0, 0, s, t, { air: 1 - ss(0.8, 1, u), rot: CALM ? 0 : u * 9 * P.face, face: P.face }));
      continue;
    }
    let al = 1, sl = 0, sink = 0;
    if (P.ph === 'slip') sl = clamp(P.t / 0.7, 0, 1);
    if (P.ph === 'burn' || P.ph === 'old') al = 1 - clamp(P.t / 0.7, 0, 1);
    if (P.ph === 'drop') { al = 1 - clamp(P.t / 0.7, 0, 1); sink = a === a0 ? P.t * 0.6 : 0; sl = a === a0 ? 0 : clamp(P.t / 0.5, 0, 1); }
    if (P.ph === 'lie' && P.t < 0.25) sl = 0; // (it has just landed)
    inFrame(ctx, a, rF + sink, k, () => {
      ctx.globalAlpha *= al;
      if (P.ph === 'burn') { ctx.filter = 'none'; ctx.globalAlpha *= 0.9; }
      drawPeel(ctx, 0, 0, s, t, { slip: sl, face: P.face, frozen: 0 });
      if (P.ph === 'burn') { ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = `rgba(60,30,10,${0.7 * clamp(P.t / 0.3, 0, 1)})`; ctx.fillRect(-s * 0.4, -s * 0.4, s * 0.8, s * 0.5); }
    });
  }
}

// 0.8.21 he is big and painted over the rings: a thorn near him must still be seen. Each live thorn within his reach is
// cut out of him (its own shape and a margin for its sway), so it shows in front of him. World space.
function thornGuard(ctx, sim, C) {
  const b = sim.cocoBody(C); let n = 0;
  for (const ring of sim.rings) {
    if (!ring.thorns || !ring.thorns.length || typeof ring.r !== 'number') continue;
    const A = ring.body.getAngle();
    for (const th of ring.thorns) {
      if (!th.alive || !(th.base > 0) || !(th.tip > 0)) continue;
      const a = A + th.a, tx = th.tip * Math.cos(a), ty = th.tip * Math.sin(a);
      if (Math.hypot(tx - b.x, ty - b.y) > 2.6) continue;
      const out = th.tip > th.base ? 1 : -1, r0 = th.base - out * 0.02, r1 = th.tip + out * 0.1, h = 0.21 / th.base;
      if (!n++) { ctx.beginPath(); ctx.rect(-60, -60, 120, 120); }
      ctx.moveTo(r0 * Math.cos(a - h), r0 * Math.sin(a - h)); ctx.lineTo(r1 * Math.cos(a - h * 0.25), r1 * Math.sin(a - h * 0.25)); ctx.lineTo(r1 * Math.cos(a + h * 0.25), r1 * Math.sin(a + h * 0.25)); ctx.lineTo(r0 * Math.cos(a + h), r0 * Math.sin(a + h)); ctx.closePath();
    }
  }
  if (n) ctx.clip('evenodd');
}
// 0.8.21 the egg in his tail's coil is squeezed a little (longer, slimmer), in time with the swing of the wind-up.
// main.js drawEggFelt asks for it (the same shape as magnetLean: { dx, dy, a, s }); null = not his.
export function cocoPinch(sim, e, t) {
  if (!sim || !sim.cocos || !sim.cocos.length) return null;
  for (const C of sim.cocos) {
    if (C.eid !== e.id || !(C.ph === 'snatch' || C.ph === 'hold' || C.ph === 'wind')) continue;
    const u = C.dur > 0 ? clamp(1 - C.t / C.dur, 0, 1) : 0;
    const s = C.ph === 'snatch' ? 0.05 * ss(0.14, 0.45, u) : C.ph === 'hold' ? 0.045 + (CALM ? 0 : 0.012 * Math.sin(t * 5)) : (0.055 + (CALM ? 0 : 0.03 * Math.sin(sim.cocoWindPh(u) * 2))) * (1 - ss(0.9, 0.985, u));
    return s > 0.003 ? { dx: 0, dy: 0, a: e.body.getAngle() + Math.PI / 2, s } : null;
  }
  return null;
}
export function drawCocos(ctx, sim, t, k) {
  if (!sim.cocos || !sim.cocos.length) return;
  drawPeels(ctx, sim, t, k, false);
  for (const C of sim.cocos) {
    if (C.ph === 'wait' || C.ph === 'away' || C.ph === 'gone') continue;
    const N = poseNow(sim, C, t, k);
    ctx.save(); thornGuard(ctx, sim, C);
    inFrame(ctx, N.a, N.r, k, () => {
      ctx.globalAlpha *= clamp(N.o.alpha, 0, 1);
      if (N.o.pop !== 1) ctx.scale(N.o.pop, N.o.pop);
      drawMonkey(ctx, 0, 0, N.s, N.tt, N.p, { face: N.face, eye: N.o.eye, frozen: N.o.frozen, rings: N.rings, egg: N.egg, split: true });
      if (N.o.frozen) frost(ctx, N, t);
      if (N.nut) { // 0.8.21 the coconut in his hand, its fingers closed over the shell
        drawCoconut(ctx, N.nut.x, N.nut.y, N.nut.R, t, { rot: N.nut.rot, bite: N.nut.bite });
        for (const F of N.nut.fing) drawFingers(ctx, F.x, F.y, F.ang, N.s, N.nut.f, { len: Math.max(4.5, (N.nut.R / N.u) * 0.5) });
      }
    });
    ctx.restore();
  }
}
// ---------------------------------------------------------------- the coconut
const NUTS = new Set(['nutUp', 'nut', 'drop', 'munch']);
const NUT_R = 0.25; // m: the coconut's radius as drawn (13 rig units at his play size: it grew with him, 0.8.21)
// the drop zone: a soft round shadow on the floor under him, as wide as the zone (it grows as he lifts the coconut, darkens
// when it is live, shrinks under the falling coconut, fades as he eats it)
// (drawn over the eggs, in his own frame with his head and body cut out of it: he hangs down to his floor at play size)
function shadow(ctx, sim, C, t, k, N) {
  const u = C.dur > 0 ? clamp(1 - C.t / C.dur, 0, 1) : 1, R = sim.cocoM(COCO.nutR);
  let g = 1, dark = 0.55;
  if (C.ph === 'nutUp') { g = 0.35 + 0.65 * back(ss(0, 0.8, u), 1.2); dark = 0.3 + 0.2 * u; }
  if (C.ph === 'nut') dark = 0.55 + (CALM ? 0 : 0.07 * Math.sin(t * 6));
  if (C.ph === 'drop') { g = 1 - 0.35 * ss(0, 1, u); dark = 0.6 + 0.15 * u; }
  if (C.ph === 'munch') { g = 1 - 0.4 * ss(0, 0.35, u); dark = 0.55 * (1 - ss(0, 0.35, u)); }
  if (dark < 0.01) return;
  inFrame(ctx, N.a, N.r, k, () => {
    const rx = R * k * g, ry = Math.max(4, 0.24 * k * g), y0 = ry * 0.4; // (on the floor and over its rim, where it reads)
    const [hx, hy] = fromTorso(N.p, N.p.hx, N.p.hy), [bx, by] = fromTorso(N.p, 0, 0);
    ctx.beginPath(); ctx.rect(-rx * 3, -rx * 3, rx * 6, rx * 6 + (sim.cocoFloorR(C) - N.r) * k * 2);
    ctx.moveTo(hx * N.u * N.face + 27 * N.u * N.p.hsc, hy * N.u); ctx.arc(hx * N.u * N.face, hy * N.u, 27 * N.u * N.p.hsc, 0, Math.PI * 2);
    ctx.moveTo(bx * N.u * N.face + 18 * N.u, by * N.u); ctx.arc(bx * N.u * N.face, by * N.u, 18 * N.u, 0, Math.PI * 2);
    ctx.clip('evenodd');
    ctx.save(); const Z = sim.cocoZonePt(C); ctx.translate(local(N.a, N.r, k, Z.x, Z.y)[0], (sim.cocoFloorR(C) - N.r) * k + y0); ctx.scale(1, ry / rx);
    for (const [kk, al] of [[1.12, 0.45], [0.96, 0.7], [0.8, 1]]) { ctx.fillStyle = `rgba(20,8,0,${(dark * al * 0.9).toFixed(3)})`; ctx.beginPath(); ctx.arc(0, 0, rx * kk, 0, Math.PI * 2); ctx.fill(); } // a soft edge, a dark core
    ctx.restore();
  });
}
// 0.8.21 the coconut and the hand that holds it. It is held out beside his head, over its shadow; his far hand is put
// UNDER it (the palm cups its shell from below, on his side) and its fingers are painted over the shell's front
// (drawCocos). Returns it in his frame's px: { x, y, R, rot, bite, f (fingers closed 0..1), fing: [{ x, y, ang }] } and
// moves p's far hand. nutUp: it comes out from behind his back and up into the hand; drop: the hand opens and tips, it
// falls onto the egg; munch: the hand brings it to his mouth.
const NUT_AT = 1.9; // where on the shell his palm is (the angle round it, in his frame mirrored by face: under it, his side)
function nutNow(sim, C, N, p, t, k) {
  const u = C.dur > 0 ? clamp(1 - C.t / C.dur, 0, 1) : 1, R0 = NUT_R * k, U = N.u, face = N.face;
  const z = sim.cocoZonePt(C), [zx] = local(N.a, N.r, k, z.x, z.y), yN = Math.max(R0 + 0.07 * k, (sim.cocoFloorR(C) - N.r) * k * 0.5 - 0.02 * k);
  let x = zx, y = yN, R = R0, rot = CALM ? 0 : 0.08 * Math.sin(t * 3), bite = 0, f = 1, open = 0, on = 1;
  if (C.ph === 'nutUp') { const e = ss(0.3, 0.8, u), [bx, by] = fromTorso(p, -24, 2); x = lerp(bx * U * face, x, e); y = lerp(by * U, y, e) - Math.sin(e * Math.PI) * 0.1 * k; R *= Math.max(0.01, back(ss(0.3, 0.7, u), 1.4)); f = ss(0.6, 0.85, u); on = ss(0.25, 0.6, u); } // (once he has swung up onto his hand)
  if (C.ph === 'munch') { const [mx, my] = fromTorso(p, p.hx + 15, p.hy + 13), e = ss(0, 0.25, u); x = lerp(x, mx * U * face, e); y = lerp(y, my * U, e); bite = ss(0.2, 0.9, u); R *= 1 - 0.3 * ss(0.85, 1, u); }
  const cx = x, cy = y; // (where his hand is: it stays behind when the coconut falls)
  if (C.ph === 'drop') { // it falls to the top of the egg it was dropped on (ease in: gravity)
    const e = sim.cocoEgg(C.tgt); f = 0; open = ss(0, 0.35, u);
    if (e) { const q = e.body.getPosition(), ang = e.body.getAngle(), top = local(N.a, N.r, k, q.x - Math.sin(ang) * 0.3, q.y + Math.cos(ang) * 0.3), g = u * u; x = lerp(x, top[0], g); y = lerp(y, top[1] - R * 0.7, g); rot += g * 2.5 * face; }
  }
  const a = NUT_AT + 0.5 * open, Rh = Math.max(R, R0 * 0.6) / U + 1 + 5 * open, X = (cx / U) * face + Math.cos(a) * Rh, Y = cy / U + Math.sin(a) * Rh, [lx, ly] = toTorso(p, X, Y);
  p.a1x = lerp(p.a1x, lx, on); p.a1y = lerp(p.a1y, ly, on); p.g1 = 0;
  return { x, y, R, rot, bite, f, fing: [{ x: X * U * face, y: Y * U, ang: Math.atan2(cy - Y * U, cx - X * U * face) }] };
}
// a frozen monkey: a pale glaze and two glints over the rig's own icy colours
function frost(ctx, N, t) {
  const [cx, cy] = fromTorso(N.p, 0, -8), x = cx * N.u * N.face, y = cy * N.u, R = 46 * N.u;
  ctx.save(); ctx.globalAlpha *= 0.28; ctx.fillStyle = '#dff4ff'; ctx.beginPath(); ctx.ellipse(x, y, R * 0.8, R, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = Math.max(1.2, 3 * N.u); ctx.lineCap = 'round';
  for (const [gx, gy] of [[-0.35, -0.5], [0.3, 0.1]]) { const q = CALM ? 1 : 0.6 + 0.4 * Math.sin(t * 3 + gx * 9); ctx.globalAlpha = q; ctx.beginPath(); ctx.moveTo(x + gx * R - 5 * N.u, y + gy * R); ctx.lineTo(x + gx * R + 5 * N.u, y + gy * R); ctx.moveTo(x + gx * R, y + gy * R - 5 * N.u); ctx.lineTo(x + gx * R, y + gy * R + 5 * N.u); ctx.stroke(); }
  ctx.restore();
}
// over the eggs: his tail's curl round the egg he holds (the egg itself is drawn between), and a peel in flight
export function drawCocoOver(ctx, sim, t, k) {
  if (!sim.cocos || !sim.cocos.length) return;
  for (const C of sim.cocos) if (C.fly) streak(ctx, sim, C.fly, k);
  for (const C of sim.cocos) if (NUTS.has(C.ph) && C.ph !== 'munch' || (C.ph === 'munch' && C.t > C.dur - 0.5)) shadow(ctx, sim, C, t, k, poseNow(sim, C, t, k)); // (over the eggs: an egg in it is in its shade)
  for (const C of sim.cocos) { // 0.8.21 the tail's pass ACROSS the front of the egg (its pass behind the egg was painted under it)
    if (C.ph === 'wait' || C.ph === 'away' || C.ph === 'gone' || !(C.eid || (C.ph === 'aim' && C.tgt))) continue;
    const N = poseNow(sim, C, t, k);
    if (N.egg) inFrame(ctx, N.a, N.r, k, () => drawMonkey(ctx, 0, 0, N.s, N.tt, N.p, { face: N.face, frozen: N.o.frozen, egg: N.egg, layer: 'coil' }));
  }
  drawPeels(ctx, sim, t, k, true);
  drawFx(ctx, t, k);
}
// the thrown egg's streak: a tapered comet tail along its own arc (sim/coco.js cocoFlyAt), behind the egg
function streak(ctx, sim, F, k) {
  const u = clamp(F.t / F.dur, 0, 1), n = 14, back0 = Math.max(0, u - 0.28), gy = sim.gy || 1;
  if (u - back0 < 0.01) return;
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push(cocoFlyAt(F, back0 + ((u - back0) * i) / n, gy));
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const [col, w0, a0] of [['rgba(255,226,150,', 0.34, 0.55], ['rgba(255,255,255,', 0.16, 0.9]]) {
    for (let i = 1; i <= n; i++) { const f = i / n; ctx.strokeStyle = col + (a0 * f * (1 - ss(0.85, 1, u))).toFixed(3) + ')'; ctx.lineWidth = w0 * f; ctx.beginPath(); ctx.moveTo(pts[i - 1].x, pts[i - 1].y); ctx.lineTo(pts[i].x, pts[i].y); ctx.stroke(); }
  }
  ctx.restore();
  void k;
}
// ---------------------------------------------------------------- the coconut's moments (shapes, never rings)
// FXL: { kind: 'hit' | 'bonk' | 'split' | 'miss', x, y (world), s (+1 / -1), t0 (set at its first frame) }
const FXL = [];
const FX_LIFE = { hit: 0.8, bonk: 1.1, split: 0.9, miss: 0.7 };
function star5(c, x, y, r, rot) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = rot + (i * Math.PI) / 5 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } c.closePath(); }
function drawFx(ctx, t, k) {
  for (let i = FXL.length - 1; i >= 0; i--) {
    const F = FXL[i];
    if (F.t0 == null || t < F.t0) F.t0 = t;
    const a = t - F.t0, L = FX_LIFE[F.kind] || 0.8;
    if (a > L) { FXL.splice(i, 1); continue; }
    const u = a / L, R = NUT_R * k, lw = Math.max(1.6, R * 0.17);
    ctx.save(); ctx.translate(F.x, F.y); ctx.scale(1 / k, -1 / k); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (F.kind === 'hit') { // a jagged crack burst on the egg's top, the two halves of the coconut flying off
      const g = back(ss(0, 0.25, u), 2), fade = 1 - ss(0.55, 1, u);
      ctx.globalAlpha = fade; ctx.strokeStyle = '#2a1206'; ctx.fillStyle = '#fff3c4';
      for (let j = 0; j < 6; j++) { const an = -Math.PI / 2 + (j - 2.5) * 0.5, L1 = R * (1.2 + 0.9 * g) * (j % 2 ? 0.75 : 1); ctx.beginPath(); ctx.moveTo(0, -R * 0.5); for (let m = 1; m <= 3; m++) { const f = m / 3, zz = (m % 2 ? 1 : -1) * R * 0.22 * (1 - f * 0.4); ctx.lineTo(Math.cos(an) * L1 * f - Math.sin(an) * zz, -R * 0.5 + Math.sin(an) * L1 * f + Math.cos(an) * zz); } ctx.lineWidth = lw * 2.4; ctx.stroke(); ctx.lineWidth = lw * 1.1; ctx.strokeStyle = '#fff3c4'; ctx.stroke(); ctx.strokeStyle = '#2a1206'; }
      ctx.globalAlpha = 1 - ss(0.7, 1, u);
      for (const sd of [-1, 1]) { const f = ss(0, 1, u), hx = sd * R * (0.3 + 2.4 * f), hy = -R * 1.6 - R * 2.2 * Math.sin(f * Math.PI * 0.9) + R * 3 * f * f; drawCoconut(ctx, hx, hy, R, t, { half: sd, rot: sd * (CALM ? 0.3 : f * 4) }); }
    } else if (F.kind === 'bonk' || F.kind === 'miss') { // the halves bounce off his head (or the floor), little stars pop round
      const f = ss(0, 1, u);
      ctx.globalAlpha = 1 - ss(0.75, 1, u);
      for (const sd of [-1, 1]) { const hx = sd * R * (0.4 + 2.6 * f), hy = -R * 0.6 - R * 2.6 * Math.sin(f * Math.PI) + R * 1.5 * f; drawCoconut(ctx, hx, hy, R, t, { half: sd, rot: sd * (CALM ? 0.4 : f * 5) }); }
      if (F.kind === 'bonk') for (let j = 0; j < 5; j++) { const an = -Math.PI / 2 + (j - 2) * 0.55, d = R * (1.2 + 1.6 * back(ss(0, 0.35, u), 1.8)), r = R * 0.42 * (1 - ss(0.6, 1, u)) * (j % 2 ? 0.75 : 1); if (r < 0.5) continue; star5(ctx, Math.cos(an) * d, -R * 0.4 + Math.sin(an) * d, r, CALM ? 0 : t * 4 + j); ctx.fillStyle = '#ffe27a'; ctx.strokeStyle = '#2a1206'; ctx.lineWidth = lw; ctx.stroke(); ctx.fill(); }
    } else if (F.kind === 'split') { // it splits on the chick: two halves fall away, a splash of coconut milk
      const f = ss(0, 1, u);
      ctx.globalAlpha = 1 - ss(0.7, 1, u);
      for (let j = 0; j < 6; j++) { const an = -Math.PI / 2 + (j - 2.5) * 0.45, d = R * 2.4 * f, x = Math.cos(an) * d, y = -R * 0.8 + Math.sin(an) * d + R * 3 * f * f, r = R * 0.22; ctx.beginPath(); ctx.moveTo(x, y - r * 1.5); ctx.quadraticCurveTo(x + r, y, x, y + r); ctx.quadraticCurveTo(x - r, y, x, y - r * 1.5); ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#2a1206'; ctx.lineWidth = lw * 0.7; ctx.stroke(); ctx.fill(); }
      for (const sd of [-1, 1]) drawCoconut(ctx, sd * R * (0.5 + 1.6 * f), -R * 0.9 + R * 2.6 * f * f, R, t, { half: sd, rot: sd * (0.4 + (CALM ? 0 : f * 2)) });
    }
    ctx.restore();
  }
}
function fxAdd(kind, x, y) { FXL.push({ kind, x, y, t0: null }); if (FXL.length > 8) FXL.shift(); }

// ---------------------------------------------------------------- sounds, puffs and words (main.js passes popup, audio)
export function cocoEvent(ev, fx, api) {
  const { popup, audio } = api;
  switch (ev.type) {
    case 'cocoIn': audio.play('gecko_chirp', { vol: 0.5, pitch: 1.5 }); audio.play('flap', { vol: 0.35, pitch: 1.6 }); fx.dust?.(ev.x, ev.y, 5, 'rgba(120,170,80,0.8)'); break; // a rustle of leaves and a chatter
    case 'cocoRide': audio.play('grab', { vol: 0.45, pitch: 1.3 }); audio.play('gecko_chirp', { vol: 0.35, pitch: 1.7 }); break;
    case 'cocoAim': audio.play('gecko_chirp', { vol: 0.5, pitch: 1.9 }); break;
    case 'cocoSnatch': audio.play('tongue_lick', { vol: 0.45, pitch: 1.4 }); break;
    case 'cocoGrab': audio.play('grab', { vol: 0.5, pitch: 1.5 }); popup(ev.x, ev.y + 0.6, 'Gotcha!', { color: '#ffd96a', size: 18, life: 1.0 }); break;
    case 'cocoCross': audio.play('grab', { vol: 0.3, pitch: ev.dir > 0 ? 1.2 : 1.5 }); break;
    case 'cocoEat': audio.play('squish', { vol: 0.35, pitch: 1.6, intensity: 0.2 }); break;
    case 'cocoThrow': audio.play('wind_gust', { vol: 0.3, pitch: 2.1 }); break;
    case 'cocoPeel': audio.play('squish', { vol: 0.45, pitch: 1.2, intensity: 0.3 }); break;
    case 'cocoLaugh': audio.play('gecko_chirp', { vol: 0.55, pitch: 1.35 }); break;
    case 'cocoPeelSlip': audio.play('wind_gust', { vol: 0.45, pitch: 1.9 }); audio.play('squish', { vol: 0.45, pitch: 0.9, intensity: 0.4 }); popup(ev.x, ev.y + 0.55, 'Whee!', { color: '#ffe27a', size: 18, life: 1.0 }); break;
    case 'cocoPeelBurn': audio.play('fire_burn', { vol: 0.5, pitch: 1.3 }); fx.smoke?.(ev.x, ev.y, 4); popup(ev.x, ev.y + 0.5, 'Sizzle!', { color: '#ffb36a', size: 16, life: 0.9 }); break;
    case 'cocoPeelGone': if (ev.drop) audio.play('release', { vol: 0.3, pitch: 1.4 }); break;
    case 'cocoSlip': if (ev.why === 'end') break; audio.play('wind_gust', { vol: 0.5, pitch: 1.5 }); audio.play('gecko_chirp', { vol: 0.6, pitch: 1.0 }); popup(ev.x, ev.y + 0.6, 'Whoa!', { color: '#ffe27a', size: 20, life: 1.0 }); break;
    case 'cocoLand': audio.play('egg_land', { vol: 0.4, pitch: 1.2 }); audio.play('stun_stars', { vol: 0.55, pitch: 1.35 }); fx.dust?.(ev.x, ev.y, 5); break;
    case 'cocoSulk': audio.play('cluck', { vol: 0.25, pitch: 0.7 }); break;
    case 'cocoLeap': audio.play('hen_hop', { vol: 0.4, pitch: 1.6 }); break;
    case 'cocoDrop': if (ev.why !== 'end' && ev.why !== 'slip') audio.play('release', { vol: 0.35, pitch: 1.3 }); break;
    case 'cocoThaw': audio.play('glass_crack', { vol: 0.3, pitch: 1.6 }); break;
    case 'cocoHunt': audio.play('grab', { vol: 0.3, pitch: 1.7 }); audio.play('gecko_chirp', { vol: 0.35, pitch: 1.8 }); break; // off he swings
    case 'cocoPeer': audio.play('gecko_chirp', { vol: 0.4, pitch: 2.1 }); break;
    case 'cocoWind': audio.play('gear_whir', { vol: 0.35, pitch: 1.5 }); audio.play('gecko_chirp', { vol: 0.5, pitch: 1.25 }); break; // a cackle as the swing starts
    case 'cocoWhirl': audio.play('wind_gust', { vol: 0.28 + 0.08 * ev.n, pitch: 1.5 + 0.35 * ev.n }); break; // each turn's whoosh, higher and higher
    case 'cocoThrowEgg': audio.play('strike_launch', { vol: 0.45, pitch: 1.35 }); audio.play('wind_gust', { vol: 0.4, pitch: 2.4 }); break;
    case 'cocoEggLand': audio.play('hen_land', { vol: 0.45, pitch: 1.3 }); fx.dust?.(ev.x, ev.y - 0.25, 6); break; // softly, whole
    case 'cocoNut': audio.play('grab', { vol: 0.4, pitch: 0.85 }); audio.play('tongue_lick', { vol: 0.35, pitch: 1.2 }); break; // out comes the coconut
    case 'cocoNutDrop': audio.play('wind_gust', { vol: 0.3, pitch: 2.8 }); break; // the whistle down
    case 'cocoNutHit': audio.play('wood_break', { vol: 0.55, pitch: 1.5 }); fxAdd('hit', ev.x, ev.y + 0.3); break;
    case 'cocoNutMiss': audio.play('rock_hit', { vol: 0.35, pitch: 1.3 }); fxAdd('miss', ev.x, ev.y); break;
    case 'cocoSplit': audio.play('wood_break', { vol: 0.45, pitch: 1.2 }); audio.play('splash', { vol: 0.35, pitch: 1.7 }); fxAdd('split', ev.x, ev.y + 0.25); break;
    case 'cocoShrug': audio.play('steel_clang', { vol: 0.4, pitch: 1.4 }); break; // it bounces off the hard shell...
    case 'cocoBonk': audio.play('rock_hit', { vol: 0.6, pitch: 1.6 }); audio.play('stun_stars', { vol: 0.55, pitch: 1.4 }); fxAdd('bonk', ev.x, ev.y); break; // ...onto his own head
    case 'cocoMunch': audio.play('squish', { vol: 0.4, pitch: 1.8, intensity: 0.2 }); audio.play('gecko_chirp', { vol: 0.3, pitch: 1.5 }); break;
    case 'cocoHit':
      if (ev.kind === 'ice') audio.play('frost_lick', { vol: 0.5, pitch: 1.2 });
      else if (ev.kind === 'pepper') { audio.play('wind_gust', { vol: 0.45, pitch: 2.2 }); popup(ev.x, ev.y + 0.6, 'Ah-CHOO!', { color: '#ffd0a0', size: 18, life: 1.0 }); }
      else if (ev.kind === 'scare' || ev.kind === 'out') audio.play('flap', { vol: 0.5, pitch: 1.3 });
      else audio.play('stun_stars', { vol: 0.6, pitch: 1.3 });
      break;
  }
}

// 0.8.21 Coco on a ring by itself (the portrait, the size check): world space (y up, metres, the ring's centre at 0, 0), k px
// per metre. He hangs from the outer edge of a ring of radius r (to its centre line) at world angle a, his hands closed
// on it, at the size of play for a channel o.gap metres high. pose: a monkeyPose (default the ride).
export function drawCocoOn(ctx, r, a, t, k, pose, o = {}) {
  const M = cocoScale(o.gap || 0.84) * COCO_PLAY * (o.sc || 1), rg = r + RING_TH / 2;
  inFrame(ctx, a, rg, k, () => drawMonkey(ctx, 0, 0, M * k, t, pose || monkeyPose('ride', t), { face: o.face, eye: o.eye, rings: [{ x: 0, y: -rg * k, r0: rg * k, r1: (rg - RING_TH) * k }] }));
}
if (typeof __DEV__ === 'undefined' || __DEV__) { try { window.__coco = { drawCocoOn, drawMonkey, monkeyPose, cocoScale, get PLAY() { return COCO_PLAY; } }; } catch (_) { /* no window */ } }

// ---------------------------------------------------------------- the level card (howto.js, through howact.js ACTORS.monkey)
// Coco sits on the ring beside the egg with his tail curled round it (it is his now) and winds up the throw: the egg swings
// to and fro on his tail, wider and faster, a huge grin, his eyes up on the middle of the vault (0.8.21). The hand flicks
// the ring: he loses his seat, flails off and tumbles away, the egg settles; the gap the flick brought round drops it into
// the basket.
// S: howact.js's stage (at(phi, lift), k px per metre, floor, eggS, th, T, t, m, calm). Returns what the stage needs.
const G0 = 0.4; // the gap starts right of the egg; the flick turns the ring -0.4 and brings it under the egg
// the wind-up on the card: the egg's angle on the ring (swinging wider and faster on his tail until the flick, then settling)
const windPh = (T) => 2 * Math.PI * (0.9 * T + 1.5 * T * T);
const windA = (T) => 0.3 * ss(0.35, 1.0, T) * (1 - ss(1.62, 2.0, T)) * Math.sin(windPh(Math.min(T, 1.75)));
export const cocoActor = {
  stage: () => ({ g0: G0, dTh: -G0, hand: [0.45, 0.05], pan: -0.05, egg: windA }),
  aim: (S) => S.at(-0.32, 0.4 * S.k),
  draw(ctx, S) {
    const { T, t, k } = S, M = 1.3, s = M * k, u = s / 100, D = COCO_FIT; // (bigger than the egg, as in play)
    const flick = S.m === 'turn' ? ss(1.45, 1.7, T) : 0, off = T >= 1.62 && S.m === 'turn', fu = off ? clamp((T - 1.62) / 1.1, 0, 1) : 0;
    const seat = -0.4 + 0.08 * (1 - ss(0.2, 1.1, T)) + (S.m === 'turn' ? S.th * (1 - ss(1.62, 1.7, T)) : 0); // he rides the ring until his grip goes
    const phi = off ? -0.42 : seat, p0 = S.at(phi, 0), ang = -phi; // the floor point under him, the ring's slope there
    let p;
    if (!off) {
      p = monkeyPose(T < 0.4 ? 'idle' : 'laugh', t);
      if (T < 0.4) p.look = 1;
      else { const w = Math.sin(windPh(Math.min(T, 1.75))); p.happy = 0; p.smile = 1; p.teeth = 1; p.jaw = 0.6 + 0.3 * ss(0.4, 1.4, T); p.brow = 1; p.look = 0.4; p.looky = -1; p.rot += 0.12 * w; p.hand = 0; p.a0x = 20 + 6 * w; p.a0y = -20; }
    }
    else { p = monkeyPose('slipoff', t, 0.16 + fu * 0.84, { dx: -170, drop: 260 }); p.by += D; } // (the slip-off hangs from a grip: lifted to his seat)
    // the egg: on the floor at the stage's egg angle (0); his tail's curl round its top while he has it
    const eA = windA(T), e = S.at(eA, S.eggS * 0.5); // the egg's middle (0.8.21: his tail coils round it, behind it and across its front)
    ctx.save(); ctx.translate(p0.x, p0.y); ctx.rotate(ang);
    const face = 1; let EG = null;
    if (!off) {
      const ex = (e.x - p0.x) * Math.cos(-ang) - (e.y - p0.y) * Math.sin(-ang), ey = (e.x - p0.x) * Math.sin(-ang) + (e.y - p0.y) * Math.cos(-ang);
      p.ec = ss(0.2, 0.55, T) * (1 - flick);
      EG = { x: ex, y: ey - (1 - ss(0.1, 0.45, T)) * S.eggS * 0.5, ang: -ang, w: S.eggS * 0.75, h: S.eggS, side: -1, sweep: 0.1 }; // (the card's egg stands upright)
    }
    ctx.globalAlpha *= off ? 1 - ss(0.7, 1, fu) : 1;
    drawMonkey(ctx, 0, 0, s, t, p, { face, eye: off && fu > 0.5 ? 'spiral' : undefined, egg: EG, split: true });
    ctx.restore();
    S._coil = EG ? { x: p0.x, y: p0.y, ang, s, t, p, egg: EG } : null; // (over: the tail's pass across the egg's front, after the stage paints the egg)
    if (off && fu < 0.55) { // the word, at his head
      const q = fu / 0.55;
      ctx.save(); ctx.globalAlpha *= 1 - ss(0.6, 1, q); ctx.font = `900 ${Math.round(S.eggS * 0.5 * (1 + 0.25 * (1 - ss(0, 0.2, q))))}px system-ui, sans-serif`; ctx.textAlign = 'center';
      const w = { x: p0.x + S.eggS * 0.7, y: p0.y - S.eggS * 1.9 - q * S.eggS * 0.3 };
      ctx.lineWidth = Math.max(3, S.eggS * 0.12); ctx.strokeStyle = '#7a3a10'; ctx.lineJoin = 'round'; ctx.strokeText('Whoa!', w.x, w.y); ctx.fillStyle = '#ffe27a'; ctx.fillText('Whoa!', w.x, w.y);
      ctx.restore();
    }
    void D; void TOSS_RELEASE;
    return { threat: !off, bonk: 0, x: p0.x, y: p0.y - S.eggS * 1.6 };
  },
  over(ctx, S) {
    const Q = S._coil; if (!Q) return;
    ctx.translate(Q.x, Q.y); ctx.rotate(Q.ang);
    drawMonkey(ctx, 0, 0, Q.s, Q.t, Q.p, { face: 1, egg: Q.egg, layer: 'coil' });
  },
};
