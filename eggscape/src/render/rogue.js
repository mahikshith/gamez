// ROGUE CHICKS (0.8.23): the star trail's guardians. Rules and the attack card: sim/rogue.js.
// The same chicks the player knows as his helpers (render/strike.js: one rig), in a bandit's mask, each perched on a
// branch that reaches in from the side of the screen beside the vault's top. Everything it does is acted on that perch:
//   sees     its eyes follow the leader (the free egg furthest out)
//   warns    it crouches, leans back and lifts what it will throw behind it in its far wing: a shard of ice, a bomb with a
//            lit fuse, a small whirl. A mark is painted where it will land, and on the ring it will take (Frost: frost
//            creeping round the ring from the mark; Twister: the ring tinted and an arrow the way it will turn; Boom:
//            the blast's reach, the thorns it will take ringed)
//   attacks  it hops and throws; the thing flies an arc to the mark
//   effect   the power's own picture and sound, the ones its helper cousin makes (render/powerfx.js)
//   dazed    struck by the player's chick: slumped, eyes shut, stars round its head
// World space is metres, y up; chick art is px space, y down (px()).
import { drawStrikeChick } from './strike.js';
import { powerFx } from './powerfx.js';
import { ROGUE } from '../sim/rogue.js';
import { RING_TH, TAU } from '../sim/geom.js';
import { clamp, lerp, ss, hash } from './castkit.js';

export const ROGUE_ART = { size: 0.92, feet: 0.49 }; // the chick's body height (m), its feet under the perch point (m)
const COL = { freeze: ['#bfeaff', '#3c86c4', '#f4fcff'], bomb: ['#ff8a4a', '#b8361c', '#ffe08a'], tornado: ['#7fe0c4', '#2f9a86', '#eafffa'] };
const BARK = { base: '#7a5230', lo: '#4e3219', hi: '#a87b4a', line: '#2f1d0d', leaf: '#63b23c', leafLo: '#3d7d27', leafLine: '#24521a' };
function px(ctx, x, y, k, draw) { ctx.save(); ctx.translate(x, y); ctx.scale(1 / k, -1 / k); draw(); ctx.restore(); }
const warnT = (sim) => ROGUE.warn * sim.rogueM().warn;
const sideOf = (P) => (P.x >= 0 ? 1 : -1); // which side of the vault it sits on: it faces the other way, in at the eggs

// ---------------------------------------------------------------- what it throws (px space, r = its size)
function iceShard(ctx, r, t) {
  ctx.save(); ctx.lineJoin = 'round';
  const P = [[0, -1.25], [0.5, -0.1], [0.16, 1.1], [-0.42, 0.2]];
  ctx.beginPath(); P.forEach(([x, y], i) => (i ? ctx.lineTo(x * r, y * r) : ctx.moveTo(x * r, y * r))); ctx.closePath(); ctx.fillStyle = '#bfeaff'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(0, -1.25 * r); ctx.lineTo(0.5 * r, -0.1 * r); ctx.lineTo(0.16 * r, 1.1 * r); ctx.lineTo(0.02 * r, 0.05 * r); ctx.closePath(); ctx.fillStyle = '#74bff0'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(0, -1.25 * r); ctx.lineTo(0.02 * r, 0.05 * r); ctx.lineTo(-0.42 * r, 0.2 * r); ctx.closePath(); ctx.fillStyle = '#f4fcff'; ctx.fill();
  ctx.beginPath(); P.forEach(([x, y], i) => (i ? ctx.lineTo(x * r, y * r) : ctx.moveTo(x * r, y * r))); ctx.closePath(); ctx.lineWidth = Math.max(1, r * 0.1); ctx.strokeStyle = '#2a78ba'; ctx.stroke();
  const g = 0.5 + 0.5 * Math.sin(t * 9); ctx.globalAlpha *= g; ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(-0.14 * r, -0.4 * r, 0.07 * r, 0.3 * r, 0.3, 0, TAU); ctx.fill();
  ctx.restore();
}
function bombBall(ctx, r, t) {
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0.3 * r, -0.85 * r); ctx.quadraticCurveTo(0.6 * r, -1.4 * r, 0.95 * r, -1.25 * r); ctx.lineWidth = r * 0.2; ctx.strokeStyle = '#3a2a1a'; ctx.stroke(); ctx.lineWidth = r * 0.1; ctx.strokeStyle = '#c9a468'; ctx.stroke(); // the fuse
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fillStyle = '#2a1a14'; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.fillStyle = '#b8361c'; ctx.fillRect(-r, -0.22 * r, 2 * r, 0.44 * r); ctx.fillStyle = '#ff6a3c'; ctx.fillRect(-r, -0.22 * r, 2 * r, 0.16 * r); // its red band
  ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.arc(0.3 * r, 0.35 * r, r, 0, TAU); ctx.rect(-2 * r, -2 * r, 4 * r, 4 * r); ctx.fill('evenodd');
  ctx.restore();
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.lineWidth = Math.max(1, r * 0.1); ctx.strokeStyle = '#120a08'; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.beginPath(); ctx.ellipse(-0.4 * r, -0.5 * r, 0.22 * r, 0.12 * r, -0.7, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.rect(0.12 * r, -1.02 * r, 0.36 * r, 0.24 * r); ctx.fillStyle = '#4a3a34'; ctx.fill(); ctx.lineWidth = Math.max(1, r * 0.08); ctx.stroke(); // the cap
  const f = 0.75 + 0.25 * Math.sin(t * 37), sx = 0.95 * r, sy = -1.25 * r; // the spark at the fuse's end
  for (const [q, col] of [[0.5, '#ff7a1a'], [0.3, '#ffe27a'], [0.14, '#ffffff']]) { const R = q * r * f; ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + t * 6, rr = i % 2 ? R * 0.45 : R; ctx.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr); } ctx.closePath(); ctx.fillStyle = col; ctx.fill(); }
  ctx.restore();
}
function whirl(ctx, r, t) {
  ctx.save(); ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const v = i / 4, y = lerp(0.9, -1.1, v) * r, w = (0.22 + v * 0.8) * r, ph = (t * 13 + i * 1.1) % TAU;
    ctx.beginPath(); ctx.ellipse(Math.sin(t * 7 + v * 3) * 0.1 * r * v, y, w, w * 0.3, 0, ph, ph + 4.4);
    ctx.lineWidth = Math.max(1.4, r * (0.2 + v * 0.1)); ctx.strokeStyle = '#2f9a86'; ctx.stroke(); ctx.lineWidth = Math.max(0.8, r * (0.1 + v * 0.06)); ctx.strokeStyle = i % 2 ? '#eafffa' : '#7fe0c4'; ctx.stroke();
  }
  ctx.restore();
}
export const THING = { freeze: iceShard, bomb: bombBall, tornado: whirl }; // (the level card's guardian scene throws the same things: howact.js rogueScene)

// ---------------------------------------------------------------- the branch it perches on (px space; the origin is under its feet)
// One tapered limb along a curve: level under the chick, its root off the screen: out past the screen's side on a tall
// screen, up past its top on a wide one (there the side columns hold the HUD: nothing is drawn behind them).
function branch(ctx, u, out, t, dip, fromTop) {
  const P0 = [-0.5 * u, 0.02 * u], P1 = fromTop ? [1.9 * u, 0.1 * u] : [1.6 * u, 0], P2 = fromTop ? [2.3 * u, -9 * u] : [60 * u, -6 * u], N = 44;
  const at = (q) => { // -> [x, y, nx, ny, w, tangent angle]: a point of the limb's top, the way to its underside, how thick it is there
    const a = (1 - q) * (1 - q), b = 2 * q * (1 - q), c = q * q, x = a * P0[0] + b * P1[0] + c * P2[0], y0 = a * P0[1] + b * P1[1] + c * P2[1];
    const tx = 2 * (1 - q) * (P1[0] - P0[0]) + 2 * q * (P2[0] - P1[0]), ty = 2 * (1 - q) * (P1[1] - P0[1]) + 2 * q * (P2[1] - P1[1]), l = Math.hypot(tx, ty) || 1;
    const d = Math.hypot(x - P0[0], y0 - P0[1]), w = u * (0.07 + 0.19 * clamp(d / (1.2 * u), 0, 1) + 0.2 * clamp((d - 1.2 * u) / (1.6 * u), 0, 1));
    return [x, y0 + dip * Math.max(0, 1 - d / (1.8 * u)), -ty / l, tx / l, w, Math.atan2(ty, tx)];
  };
  const S = Array.from({ length: N + 1 }, (_, i) => at(fromTop ? Math.pow(i / N, 1.5) : Math.pow(i / N, 2.6)));
  const edge = (f, back) => { for (let i = back ? N : 0; back ? i >= 0 : i <= N; i += back ? -1 : 1) { const [x, y, nx, ny, w] = S[i]; ctx.lineTo(x + nx * w * f, y + ny * w * f); } };
  const body = () => { ctx.beginPath(); edge(0, false); edge(1, true); ctx.closePath(); };
  const leaf = (q, side, L, lo) => { // a leaf off the limb at q, above it (side -1) or under it (side 1)
    const [x, y, nx, ny, w, ta] = at(q);
    ctx.save(); ctx.translate(x + nx * w * (side > 0 ? 0.9 : 0.1), y + ny * w * (side > 0 ? 0.9 : 0.1)); ctx.rotate(ta + side * 0.95 + Math.sin(t * 1.8 + q * 40) * 0.07);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(L * 0.45, -L * 0.42, L, 0); ctx.quadraticCurveTo(L * 0.45, L * 0.42, 0, 0); ctx.closePath();
    ctx.fillStyle = lo ? BARK.leafLo : BARK.leaf; ctx.fill(); ctx.lineWidth = Math.max(1, u * 0.014); ctx.strokeStyle = BARK.leafLine; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(L * 0.1, 0); ctx.lineTo(L * 0.82, 0); ctx.stroke();
    ctx.restore();
  };
  const Q = fromTop ? [0.1, 0.15, 0.21, 0.27, 0.34] : [0.085, 0.105, 0.128, 0.15, 0.165]; // where the leaves grow (the curve's own measure)
  ctx.save(); ctx.scale(out, 1); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  leaf(Q[0], 1, 0.3 * u, true); leaf(Q[1], -1, 0.34 * u, true); leaf(Q[3], -1, 0.36 * u, true);
  body(); ctx.fillStyle = BARK.base; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.beginPath(); edge(0.62, false); edge(1.3, true); ctx.closePath(); ctx.fillStyle = BARK.lo; ctx.fill(); // its shaded underside
  ctx.beginPath(); for (let i = 1; i <= N; i++) { const [x, y, nx, ny, w] = S[i]; ctx.lineTo(x + nx * w * 0.16, y + ny * w * 0.16); } ctx.strokeStyle = BARK.hi; ctx.lineWidth = Math.max(1, u * 0.03); ctx.stroke(); // the lit top
  ctx.strokeStyle = BARK.line; ctx.lineWidth = Math.max(0.8, u * 0.012); ctx.globalAlpha = 0.55;
  for (const [i0, n, f] of [[8, 3, 0.4], [14, 4, 0.5], [20, 3, 0.36], [25, 4, 0.75]]) { ctx.beginPath(); for (let i = i0; i <= Math.min(N, i0 + n); i++) { const [x, y, nx, ny, w] = S[i]; ctx.lineTo(x + nx * w * f, y + ny * w * f); } ctx.stroke(); } // bark grain
  ctx.restore();
  body(); ctx.lineWidth = Math.max(1.1, u * 0.02); ctx.strokeStyle = BARK.line; ctx.stroke();
  leaf(Q[1] * 0.8, -1, 0.32 * u, false); leaf(Q[1] * 1.1, 1, 0.3 * u, false); leaf(Q[2], -1, 0.38 * u, false); leaf(Q[4], -1, 0.33 * u, false); leaf(Q[4] * 1.05, 1, 0.36 * u, false);
  ctx.restore();
}

// ---------------------------------------------------------------- its pose, from the rules' state
// -> { o (the rig's options), dx, dy (px, y down), rot, hold (0..1: the thing in its wing), dip (the branch gives), stars }
function poseOf(sim, G, t) {
  const W = warnT(sim), M = sim.rogueM(), bob = Math.sin(t * 2.1 + G.id * 1.7);
  const L = G.ph === 'idle' ? sim.rogueLeader() : null, P = sim.roguePerch(G), side = sideOf(P);
  let look = { x: 0.6, y: 0.25 };
  const aim = G.ph === 'warn' || G.ph === 'throw' ? { x: G.tx, y: G.ty } : L;
  if (aim) { const dx = (aim.x - P.x) * -side, dy = -(aim.y - P.y), l = Math.hypot(dx, dy) || 1; look = { x: clamp(dx / l, -1, 1), y: clamp(dy / l, -0.6, 1) }; }
  const Q = { o: { mood: 'rogue', look, mask: true, fog: false, squash: 0.03 * bob }, dx: 0, dy: 0, rot: 0, hold: 0, dip: 0, stars: 0 };
  if (G.ph === 'warn') {
    const u = clamp(G.t / W, 0, 1), c = ss(0, 0.55, u), sh = u > 0.7 ? Math.sin(t * 46) * 0.012 * ((u - 0.7) / 0.3) : 0;
    Q.o.mood = u < 0.35 ? ['rogue', 'crouch', u / 0.35] : ['crouch', 'ready', ss(0.6, 1, u)];
    Q.o.squash = 0.34 * c; Q.o.wing = ss(0.05, 0.5, u); Q.o.trail = -0.5 * c; Q.rot = -0.2 * c + sh; Q.dx = -0.07 * c; Q.hold = ss(0.05, 0.6, u); Q.dip = 0.04 * c;
  } else if (G.ph === 'throw') {
    const v = clamp(G.t / ROGUE.fly, 0, 1), w = 1 - ss(0, 0.8, v);
    Q.o.mood = 'yell'; Q.o.squash = -0.3 * w; Q.o.stretch = 0.2 * w; Q.o.wing = w; Q.o.trail = 0.8 * w; Q.rot = 0.26 * w; Q.dx = 0.1 * w; Q.dy = -0.24 * Math.sin(Math.PI * Math.min(1, v * 1.4)); Q.dip = -0.05 * Math.sin(Math.PI * Math.min(1, v * 1.4));
  } else if (G.ph === 'daze') {
    const kn = clamp(G.hit / 0.5, 0, 1);
    Q.o.mood = 'hit'; Q.o.squash = 0.26 + 0.04 * Math.sin(t * 5); Q.o.trail = -0.3; Q.rot = 0.13 * Math.sin(t * 3.1) - 0.3 * kn; Q.dx = -0.16 * kn; Q.stars = Math.min(1, G.dz / 0.5); Q.dip = 0.05 * kn;
  } else if (G.oops > 0) { // its throw landed on a villain (the brawl): a start, beak wide open, wings up, then it sinks behind its wing
    const u = 1.6 - G.oops, pop = Math.exp(-u * 5), sink = ss(0.5, 1.1, u) * (1 - ss(1.3, 1.6, u));
    Q.o.mood = sink > 0.5 ? 'hit' : 'yell'; Q.o.look = { x: look.x, y: look.y };
    Q.o.squash = -0.26 * pop + 0.2 * sink; Q.o.stretch = 0.16 * pop; Q.o.wing = Math.max(pop, 0.55 * sink); Q.rot = -0.16 * pop - 0.08 * sink; Q.dy = -0.2 * pop; Q.dx = -0.06 * sink; Q.dip = -0.04 * pop + 0.03 * sink;
  } else if (G.cross > 0) { // the level card's answer beat (howact.js rogueScene): its throw fizzled on an empty mark. Cross: a glare,
    // a stamp on its branch, wings flicked down, a shake of the head
    const u = G.cross, st = Math.abs(Math.sin(u * 9)) * Math.exp(-u * 1.6);
    Q.o.mood = ['rogue', 'crouch', ss(0, 0.25, u)]; Q.o.look = { x: 0.7, y: -0.15 };
    Q.o.squash = 0.16 + 0.14 * st; Q.o.wing = 0.35 * st; Q.o.trail = -0.4; Q.rot = 0.07 * Math.sin(u * 13) * Math.exp(-u * 1.2) - 0.05; Q.dip = 0.04 * st;
  } else if (G.n > 0) { // just thrown: it settles, pleased with itself
    const since = G.every * M.every - G.cd;
    if (since < 1.2) { const w = Math.exp(-since * 3.2); Q.dip = 0.05 * w * Math.cos(since * 14); Q.o.squash += 0.12 * w * Math.cos(since * 14); }
  }
  return Q;
}

// ---------------------------------------------------------------- on the rings, under the eggs: the marks
export function drawRogueMarks(ctx, sim, k, t, calm) { for (const G of sim.rogues || []) drawRogueMark(ctx, sim, G, k, t, calm); }
// one guardian's mark (the level card's stage draws one with a stand-in sim: howact.js rogueScene)
export function drawRogueMark(ctx, sim, G, k, t, calm) {
  {
    if (G.ph !== 'warn' && G.ph !== 'throw') return;
    const u = G.ph === 'warn' ? clamp(G.t / warnT(sim), 0, 1) : 1, C = COL[G.k] || COL.freeze, ring = sim.rings[G.ring];
    const beat = calm ? 0.75 : 0.5 + 0.5 * Math.sin(t * (10 + 14 * u)), ang = Math.atan2(G.ty, G.tx);
    ctx.save(); ctx.lineCap = 'round';
    if (G.k === 'freeze' && ring) { // frost creeps round the ring from the mark
      const half = Math.PI * ss(0, 1, u);
      ctx.globalAlpha = 0.3 + 0.3 * u; ctx.strokeStyle = '#e6f8ff'; ctx.lineWidth = RING_TH + 0.14; ctx.beginPath(); ctx.arc(0, 0, ring.r, ang - half, ang + half); ctx.stroke();
      ctx.globalAlpha = 0.9; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.03;
      const n = Math.max(10, Math.round(ring.r * 9));
      for (let i = 0; i < n; i++) { const a = (i / n) * TAU; let d = Math.abs(((a - ang + Math.PI * 3) % TAU) - Math.PI); if (d > half) continue; const L = 0.1 + 0.08 * hash(i + G.ring * 7); for (const s of [-1, 1]) { const r0 = ring.r + s * (RING_TH / 2 + 0.02); ctx.beginPath(); ctx.moveTo(r0 * Math.cos(a), r0 * Math.sin(a)); ctx.lineTo((r0 + s * L) * Math.cos(a + 0.02 * s), (r0 + s * L) * Math.sin(a + 0.02 * s)); ctx.stroke(); } }
    } else if (G.k === 'tornado' && ring) { // the ring it will turn, and which way
      const dir = G.n % 2 ? -1 : 1;
      ctx.globalAlpha = 0.25 + 0.3 * beat * u; ctx.strokeStyle = C[0]; ctx.lineWidth = RING_TH + 0.14; ctx.beginPath(); ctx.arc(0, 0, ring.r, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 0.95; const R = ring.r + RING_TH / 2 + 0.26, len = 0.5 + 0.55 * u, a0 = ang - (dir * len) / 2, a1 = ang + (dir * len) / 2;
      for (const [lw, col] of [[0.2, C[1]], [0.11, C[2]]]) {
        ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(0, 0, R, Math.min(a0, a1), Math.max(a0, a1)); ctx.stroke();
        const hx = R * Math.cos(a1), hy = R * Math.sin(a1), tx = -Math.sin(a1) * dir, ty = Math.cos(a1) * dir, q = lw / 0.2;
        ctx.beginPath(); ctx.moveTo(hx + tx * 0.34 * q, hy + ty * 0.34 * q); ctx.lineTo(hx - tx * 0.04 + Math.cos(a1) * 0.25 * q, hy - ty * 0.04 + Math.sin(a1) * 0.25 * q); ctx.lineTo(hx - tx * 0.04 - Math.cos(a1) * 0.25 * q, hy - ty * 0.04 - Math.sin(a1) * 0.25 * q); ctx.closePath(); ctx.fill();
      }
    } else if (G.k === 'bomb') { // the blast's reach, and the thorns it will take
      const B = ROGUE.bomb, R = B.shoveR * (0.55 + 0.45 * ss(0, 0.6, u));
      ctx.globalAlpha = 0.14 + 0.1 * beat; ctx.fillStyle = C[0]; ctx.beginPath(); ctx.arc(G.tx, G.ty, R, 0, TAU); ctx.fill();
      ctx.globalAlpha = 0.7 + 0.3 * beat; ctx.strokeStyle = C[1]; ctx.lineWidth = 0.1; ctx.setLineDash([0.2, 0.14]); ctx.lineDashOffset = calm ? 0 : -t * 0.7; ctx.beginPath(); ctx.arc(G.tx, G.ty, R, 0, TAU); ctx.stroke();
      ctx.strokeStyle = C[2]; ctx.lineWidth = 0.05; ctx.setLineDash([0.2, 0.14]); ctx.lineDashOffset = calm ? 0 : -t * 0.7; ctx.beginPath(); ctx.arc(G.tx, G.ty, R, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      ctx.globalAlpha = 0.9; ctx.strokeStyle = C[2]; ctx.lineWidth = 0.04;
      for (const rg of sim.rings) for (const th of rg.thorns) { if (!th.alive) continue; const q = sim.thornAt(th); if (Math.hypot(q.x - G.tx, q.y - G.ty) < B.thornR) { ctx.beginPath(); ctx.arc(q.x, q.y, 0.2 + 0.04 * beat, 0, TAU); ctx.stroke(); } }
    }
    // the spot itself: a reticle that closes as the throw nears
    const r = lerp(0.62, 0.36, ss(0, 1, u)), rot = calm ? 0 : t * 1.4;
    ctx.globalAlpha = 0.6 + 0.4 * beat;
    for (const [lw, col] of [[0.085, C[1]], [0.045, C[2]]]) {
      ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(G.tx, G.ty, r, 0, TAU); ctx.stroke();
      for (let i = 0; i < 4; i++) { const a = rot + (i / 4) * TAU; ctx.beginPath(); ctx.moveTo(G.tx + Math.cos(a) * (r - 0.14), G.ty + Math.sin(a) * (r - 0.14)); ctx.lineTo(G.tx + Math.cos(a) * (r + 0.12), G.ty + Math.sin(a) * (r + 0.12)); ctx.stroke(); }
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------- the chicks on their branches, the throw in the air
export function drawRogues(ctx, sim, k, t, calm) { for (const G of sim.rogues || []) drawRogue(ctx, sim, G, k, t, calm); }
// one guardian: the chick on its branch, the thing in its wing or in the air (the level card's stage: howact.js rogueScene)
export function drawRogue(ctx, sim, G, k, t, calm) {
  {
    const P = sim.roguePerch(G), side = sideOf(P), Q = poseOf(sim, G, calm ? 0 : t), s = ROGUE_ART.size * k, C = COL[G.k] || COL.freeze;
    px(ctx, P.x, P.y - ROGUE_ART.feet, k, () => branch(ctx, k * (ROGUE_ART.size / 0.58), side, calm ? 0 : t, Q.dip * k, !!(sim.opts && sim.opts.rogueSide)));
    px(ctx, P.x, P.y, k, () => {
      ctx.translate(0, Q.dip * k); ctx.scale(-side, 1); // (the rig faces +x: it faces in, at the eggs)
      ctx.translate(Q.dx * k, Q.dy * k);
      ctx.save(); ctx.translate(0, 0.5 * s); ctx.rotate(Q.rot); ctx.translate(0, -0.5 * s); // it leans about its feet
      if (Q.hold > 0.02) { const h = { x: -0.66 * s, y: -0.7 * s }; ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(-0.6 + (G.k === 'bomb' ? 0.6 : 0)); THING[G.k](ctx, s * 0.32 * Q.hold * (1 + 0.06 * Math.sin(t * 20)), t + G.id); ctx.restore(); }
      drawStrikeChick(ctx, G.k, 0, 0, s, t + G.id * 3.1, Q.o);
      ctx.restore();
      if (Q.stars > 0) { // dazed: three stars round its head
        ctx.save(); ctx.globalAlpha = Q.stars;
        for (let i = 0; i < 3; i++) {
          const a = t * 4.2 + (i / 3) * TAU, x = Math.cos(a) * 0.46 * s, y = -0.92 * s + Math.sin(a) * 0.13 * s, r = s * (0.1 + 0.03 * Math.sin(a));
          ctx.beginPath(); for (let j = 0; j < 10; j++) { const b = (j / 10) * TAU - Math.PI / 2 + t * 3, rr = j % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(b) * rr, y + Math.sin(b) * rr); } ctx.closePath();
          ctx.fillStyle = Math.sin(a) > 0 ? '#ffe066' : '#f2b830'; ctx.fill(); ctx.lineWidth = Math.max(1, s * 0.022); ctx.lineJoin = 'round'; ctx.strokeStyle = '#8a5a0a'; ctx.stroke();
        }
        ctx.restore();
      }
    });
    if (G.ph === 'throw') { // the thing in the air: an arc from its wing to the mark, a fading wake behind it
      const v = clamp(G.t / ROGUE.fly, 0, 1), x0 = P.x - side * 0.15, y0 = P.y + 0.7, at = (q) => ({ x: lerp(x0, G.tx, q), y: lerp(y0, G.ty, q) + 0.7 * Math.sin(Math.PI * q) * (1 - q * 0.35) });
      for (let i = 4; i >= 1; i--) { const q = v - i * 0.07; if (q <= 0) continue; const p = at(q); ctx.save(); ctx.globalAlpha = 0.5 * (1 - i / 5); ctx.fillStyle = C[i % 2 ? 0 : 2]; ctx.beginPath(); ctx.arc(p.x, p.y, 0.1 * (1 - i / 6), 0, TAU); ctx.fill(); ctx.restore(); }
      const p = at(v), p1 = at(Math.min(1, v + 0.02)), dirA = Math.atan2(-(p1.y - p.y), p1.x - p.x);
      px(ctx, p.x, p.y, k, () => { ctx.rotate(G.k === 'freeze' ? dirA + Math.PI / 2 : G.k === 'bomb' ? t * 9 * -side : 0); THING[G.k](ctx, s * 0.32, t + G.id); });
    }
  }
}

// ---------------------------------------------------------------- events -> sound, effects, a word
// api: { audio, popup, buzz }
export function rogueEvent(ev, fx, api) {
  const { audio, popup } = api;
  switch (ev.type) {
    case 'rogueWarn':
      audio.play('cluck', { pitch: 0.62, vol: 0.7 });
      if (ev.k === 'freeze') audio.play('glass_crack', { vol: 0.3, pitch: 1.7 }); else if (ev.k === 'bomb') audio.play('fire_ignite', { vol: 0.5, pitch: 1.4 }); else audio.play('wind_gust', { vol: 0.3, pitch: 1.8 });
      return true;
    case 'rogueThrow':
      audio.play('strike_launch', { pitch: 0.8, vol: 0.7 }); audio.play('cluck', { pitch: 0.75, vol: 0.5 });
      fx.whoosh(ev.x0, ev.y0, ev.x - ev.x0, ev.y - ev.y0); fx.dust(ev.x0, ev.y0 - 0.3, 4);
      return true;
    case 'rogueHit':
      if (ev.k === 'bomb') {
        powerFx('strike:bomb', ev.x, ev.y, null, audio, fx); fx.explosion(ev.x, ev.y, 0.9, false); fx.kick(0.45); if (api.buzz) api.buzz('hit');
        if (ev.thorns) popup(ev.x, ev.y + 0.7, `${ev.thorns} thorn${ev.thorns > 1 ? 's' : ''} gone`, { color: '#ffc18a', size: 16 });
      } else if (!ev.took) { audio.play('bubble_pop', { pitch: 0.8, vol: 0.6 }); fx.dust(ev.x, ev.y, 5); } // (the ring was taken already: it fizzles)
      else if (ev.k === 'freeze') { powerFx('strike:freeze', ev.x, ev.y, { mute: true }, audio, fx); if (api.buzz) api.buzz('hit'); } // (the ring's own 'freeze' event makes the sound and the word)
      else { powerFx('strike:tornado', ev.x, ev.y, null, audio, fx); popup(ev.x, ev.y + 0.6, 'Whirled!', { color: '#dcfff4', size: 18, life: 1 }); if (api.buzz) api.buzz('hit'); }
      return true;
    case 'rogueFoe': // the brawl: its throw caught a villain
      fx.sparkle(ev.x, ev.y + 0.3, 10, '#ffe066'); audio.play('combo', { pitch: 1.15, vol: 0.6 });
      popup(ev.x, ev.y + 0.75, `Backfire! +${ev.pts}`, { color: '#ffe066', size: 18, life: 1.2 });
      return true;
    case 'rogueDaze':
      fx.sparkle(ev.x, ev.y + 0.4, 9, '#ffe066'); audio.play('cluck', { pitch: 0.5, vol: 0.6 });
      popup(ev.x, ev.y + 0.5, `+${ev.pts}`, { color: '#ffe066', size: 16, life: 0.9 }); // (the striking chick's own word is said by its hit: render/strike.js)
      return true;
    case 'rogueUp': audio.play('cluck', { pitch: 0.7, vol: 0.4 }); fx.dust(ev.i != null && api.sim ? api.sim.roguePerch(api.sim.rogues[ev.i]).x : 0, api.sim ? api.sim.roguePerch(api.sim.rogues[ev.i]).y - 0.3 : 0, 3); return true;
  }
  return false;
}

// ---------------------------------------------------------------- its face on the cards (villain-art.js): the masked chick, d = the disc's size
export function drawRoguePortrait(ctx, kind, x, y, d, t) {
  drawStrikeChick(ctx, kind, x - d * 0.02, y + d * 0.16, d * 0.5, t, { mood: 'rogue', mask: true, fog: false, feet: false, look: { x: 0.7, y: 0.1 }, squash: 0.03 * Math.sin(t * 2.1) });
}
// a guardian standing by its stop on the trail's land (px space, s = its body height): on watch, or dizzy once the stop is won
export function drawRogueMap(ctx, kind, x, y, s, t, beaten, flip) {
  const o = beaten ? { mood: 'hit', squash: 0.24 + 0.04 * Math.sin(t * 5), rot: 0.1 * Math.sin(t * 3.1), trail: -0.3 } : { mood: 'rogue', squash: 0.03 * Math.sin(t * 2.1 + x), look: { x: 0.8, y: 0.3 } };
  drawStrikeChick(ctx, kind, x, y, s, t + x * 0.01, { ...o, mask: true, fog: false, shadow: true, flip });
  if (!beaten) return;
  for (let i = 0; i < 3; i++) { // its stars
    const a = t * 4.2 + (i / 3) * TAU, sx = x + Math.cos(a) * 0.46 * s, sy = y - 0.92 * s + Math.sin(a) * 0.13 * s, r = s * (0.1 + 0.03 * Math.sin(a));
    ctx.beginPath(); for (let j = 0; j < 10; j++) { const b = (j / 10) * TAU - Math.PI / 2 + t * 3, rr = j % 2 ? r * 0.45 : r; ctx.lineTo(sx + Math.cos(b) * rr, sy + Math.sin(b) * rr); } ctx.closePath();
    ctx.fillStyle = Math.sin(a) > 0 ? '#ffe066' : '#f2b830'; ctx.fill(); ctx.lineWidth = Math.max(1, s * 0.022); ctx.lineJoin = 'round'; ctx.strokeStyle = '#8a5a0a'; ctx.stroke();
  }
}
