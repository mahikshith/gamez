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
//   his own  Guard the Nest's towers: the same chicks, masks off, on leafy perches on his rings (drawTower, below)
// World space is metres, y up; chick art is px space, y down (px()).
import { drawStrikeChick } from './strike.js';
import { powerFx } from './powerfx.js';
import { ROGUE } from '../sim/rogue.js';
import { GUARD } from '../sim/guard.js';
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
  } else if (G.laugh > 0) { // card831: the level card's harm beat: its throw took the egg's ring, and it cackles on its branch (head
    // thrown back, beak open on each cackle, a wing slapping its knee), the fit dying down after two seconds
    const u = G.laugh, f = 1 - ss(1.6, 2.4, u), h = Math.abs(Math.sin(u * 14)) * f;
    Q.o.mood = h > 0.45 ? 'yell' : 'smug'; Q.o.look = { x: 0.5, y: -0.5 * f };
    Q.o.squash = 0.12 * h - 0.06 * f; Q.o.wing = 0.25 + 0.6 * h; Q.o.trail = 0.3 * h; Q.rot = -0.14 * f + 0.07 * Math.sin(u * 14) * f; Q.dy = -0.07 * h; Q.dip = 0.03 * h;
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
    if (G.ours) return towerMark(ctx, G, t, calm); // (his own tower marks the raider's head, nothing else: it never takes a ring)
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
  if (G.ours) return G.off ? undefined : drawTower(ctx, sim, G, k, t, calm); // (Guard the Nest: his own, on its ring; off: in his hand or the tray, main.js draws it)
  {
    const P = sim.roguePerch(G), side = sideOf(P), Q = poseOf(sim, G, calm ? 0 : t), s = ROGUE_ART.size * k, C = COL[G.k] || COL.freeze;
    const LG = G.lunge || null, LX = LG ? LG.x || 0 : 0, LY = LG ? LG.y || 0 : 0; // card831 (the level card only): the chick springs off its branch and back (metres); the branch stays
    px(ctx, P.x, P.y - ROGUE_ART.feet, k, () => branch(ctx, k * (ROGUE_ART.size / 0.58), side, calm ? 0 : t, Q.dip * k, !!(sim.opts && sim.opts.rogueSide)));
    px(ctx, P.x + LX, P.y + LY, k, () => {
      ctx.translate(0, Q.dip * k); ctx.scale(-side, 1); // (the rig faces +x: it faces in, at the eggs)
      ctx.translate(Q.dx * k, Q.dy * k);
      ctx.save(); ctx.translate(0, 0.5 * s); ctx.rotate(Q.rot + (LG && LG.rot ? LG.rot : 0)); ctx.translate(0, -0.5 * s); // it leans about its feet
      if (Q.hold > 0.02) { const h = { x: -0.66 * s, y: -0.7 * s }; ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(-0.6 + (G.k === 'bomb' ? 0.6 : 0)); THING[G.k](ctx, s * 0.32 * Q.hold * (1 + 0.06 * Math.sin(t * 20)), t + G.id); ctx.restore(); }
      const chick = (c) => drawStrikeChick(c, G.k, 0, 0, s, t + G.id * 3.1, Q.o);
      if (G.wrap) G.wrap(ctx, chick, s); else chick(ctx); // (card831, the level card only: the player's chick's power on it, the game's own ice or zap round its outline)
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
      const v = clamp(G.t / ROGUE.fly, 0, 1), x0 = P.x + LX - side * 0.15, y0 = P.y + LY + 0.7, at = (q) => ({ x: lerp(x0, G.tx, q), y: lerp(y0, G.ty, q) + 0.7 * Math.sin(Math.PI * q) * (1 - q * 0.35) });
      for (let i = 4; i >= 1; i--) { const q = v - i * 0.07; if (q <= 0) continue; const p = at(q); ctx.save(); ctx.globalAlpha = 0.5 * (1 - i / 5); ctx.fillStyle = C[i % 2 ? 0 : 2]; ctx.beginPath(); ctx.arc(p.x, p.y, 0.1 * (1 - i / 6), 0, TAU); ctx.fill(); ctx.restore(); }
      const p = at(v), p1 = at(Math.min(1, v + 0.02)), dirA = Math.atan2(-(p1.y - p.y), p1.x - p.x);
      px(ctx, p.x, p.y, k, () => { ctx.rotate(G.k === 'freeze' ? dirA + Math.PI / 2 : G.k === 'bomb' ? t * 9 * -side : 0); THING[G.k](ctx, s * 0.32, t + G.id); });
    }
  }
}

// ---------------------------------------------------------------- HIS OWN: Guard the Nest's towers (sim/guard.js)
// The same chicks, masks off (the tables turn: they guard the nest WITH him), each on a small leafy perch lashed to its
// ring. The perch rides the ring round; the chick on it always stands upright and faces the raider it watches (else the
// nest). It rests with its eyes shut and a slow breath, wakes with a shake, and acts its throw as the rogue does: the
// crouch with the thing in its far wing, the hop and the throw, the thing flying an arc to the mark on the raider.
export const TOWER = { size: 0.6, twig: 0.36, th: 0.075 }; // its body height (m: smaller than a guardian on its branch, it stands in a channel); half its twig's length; the twig's thickness
const TW = { sim: null, m: {} }; // what the picture remembers per tower (drawing only): { rest, wake (when it woke), face (1 right, -1 left) }
function towerMem(sim, G, t) {
  if (TW.sim !== sim) { TW.sim = sim; TW.m = {}; }
  const M = TW.m[G.id] || (TW.m[G.id] = { rest: false, wake: -9, face: 0, t });
  const rest = G.ph === 'idle' && G.cd > 0;
  if (t < M.t - 0.5) M.wake = -9; // (the level began again)
  else if (M.rest && !rest) M.wake = t;
  M.rest = rest; M.t = t;
  return M;
}
// the nearest raider's head it can see coming (in the vault or on its way in), or null
function towerFoe(sim, P) {
  let best = null, bd = 4.5;
  for (const S of sim.snakes || []) { if (S.gone || S.quit || !S.pts || S.pts.length < 2) continue; const h = S.pts[0], d = Math.hypot(h.x - P.x, h.y - P.y); if (d < bd) { bd = d; best = { x: h.x, y: h.y, d }; } }
  return best;
}
// its pose from the rules' state: { o (the rig's options), rot, dx, dy (px, y down: in its heights), hold (the thing in its wing) }
function towerPose(sim, G, t, M, P) {
  const bob = Math.sin(t * 2.1 + G.id * 1.7), aim = G.ph === 'warn' || G.ph === 'throw' ? { x: G.tx, y: G.ty } : towerFoe(sim, P);
  const to = aim || { x: 0, y: 0 }, ddx = to.x - P.x;
  if ((aim && Math.abs(ddx) > 0.25) || !M.face) M.face = ddx >= 0 ? 1 : -1; // (a raider straight over it does not make it flicker; with none in sight it keeps watching where the last one went)
  const l = Math.hypot(ddx, to.y - P.y) || 1, look = { x: clamp((ddx * M.face) / l, -1, 1), y: clamp(-(to.y - P.y) / l, -0.6, 1) };
  const Q = { o: { mood: aim && aim.d < GUARD.reach + 0.6 ? 'ready' : 'idle', look, mask: false, squash: 0.03 * bob }, rot: 0, dx: 0, dy: 0, hold: 0 };
  if (G.ph === 'warn') { // the rogue's own rear-up, on the tower's quicker clock
    const u = clamp(G.t / GUARD.warn, 0, 1), c = ss(0, 0.55, u), sh = u > 0.7 ? Math.sin(t * 46) * 0.012 * ((u - 0.7) / 0.3) : 0;
    Q.o.mood = u < 0.35 ? ['ready', 'crouch', u / 0.35] : ['crouch', 'ready', ss(0.6, 1, u)];
    Q.o.squash = 0.34 * c; Q.o.wing = ss(0.05, 0.5, u); Q.o.trail = -0.5 * c; Q.rot = -0.2 * c + sh; Q.dx = -0.07 * c; Q.hold = ss(0.05, 0.6, u);
  } else if (G.ph === 'throw') {
    const v = clamp(G.t / GUARD.fly, 0, 1), w = 1 - ss(0, 0.8, v);
    Q.o.mood = 'yell'; Q.o.squash = -0.3 * w; Q.o.stretch = 0.2 * w; Q.o.wing = w; Q.o.trail = 0.8 * w; Q.rot = 0.26 * w; Q.dx = 0.1 * w; Q.dy = -0.24 * Math.sin(Math.PI * Math.min(1, v * 1.4));
  } else if (M.rest) { // it rests: eyes shut, head down a little, a slow deep breath
    const br = Math.sin(t * 1.6 + G.id);
    Q.o.mood = 'idle'; Q.o.blink = 1; Q.o.look = { x: 0.4, y: 0.5 }; Q.o.squash = 0.1 + 0.07 * br; Q.o.wing = 0; Q.o.trail = -0.2; Q.rot = 0.07 + 0.02 * br; Q.o.fog = (((t * 1.6 + G.id) / TAU + 0.75) % 1) * 1.6; // (Frost's cold breath puffs out with each breath)
  } else if (t - M.wake < 0.75) { // it wakes: a shake from head to tail, wings flicked, eyes wide
    const u = (t - M.wake) / 0.75, f = 1 - u;
    Q.o.mood = u < 0.25 ? ['idle', 'ready', u / 0.25] : 'ready'; Q.rot = 0.2 * Math.sin(u * 30) * f * f; Q.o.squash = -0.18 * Math.exp(-u * 7) + 0.04 * Math.sin(u * 22) * f; Q.o.wing = 0.7 * Math.abs(Math.sin(u * 15)) * f; Q.o.trail = 0.4 * Math.sin(u * 26) * f; Q.dy = -0.08 * Math.sin(Math.PI * Math.min(1, u * 3));
  }
  return Q;
}
// the perch (px space, the origin on the ring's line): a short level twig lashed across the ring with a vine, a leaf at
// each end. It does not turn: the chick on it stays upright, the twig goes round with the ring as the chick does.
function leafPerch(ctx, k, t, seed) {
  const L = TOWER.twig * k, th = TOWER.th * k, lw = Math.max(1, k * 0.018);
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const leaf = (x, y, a, len, lo) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a + Math.sin(t * 1.8 + seed + x * 0.03) * 0.08);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(len * 0.45, -len * 0.42, len, 0); ctx.quadraticCurveTo(len * 0.45, len * 0.42, 0, 0); ctx.closePath();
    ctx.fillStyle = lo ? BARK.leafLo : BARK.leaf; ctx.fill(); ctx.lineWidth = lw * 0.8; ctx.strokeStyle = BARK.leafLine; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(len * 0.12, 0); ctx.lineTo(len * 0.8, 0); ctx.stroke();
    ctx.restore();
  };
  leaf(-L * 0.92, th * 0.1, Math.PI + 0.5, 0.2 * k, true); leaf(L * 0.92, th * 0.1, -0.5, 0.2 * k, true); // (the far leaves, under the twig)
  const twig = () => { ctx.beginPath(); ctx.moveTo(-L, -th * 0.3); ctx.quadraticCurveTo(0, -th * 0.62, L, -th * 0.3); ctx.quadraticCurveTo(L + th * 0.45, th * 0.05, L, th * 0.35); ctx.quadraticCurveTo(0, th * 0.62, -L, th * 0.35); ctx.quadraticCurveTo(-L - th * 0.45, th * 0.05, -L, -th * 0.3); ctx.closePath(); };
  twig(); ctx.fillStyle = BARK.base; ctx.fill();
  ctx.save(); twig(); ctx.clip(); ctx.fillStyle = BARK.lo; ctx.fillRect(-L * 1.2, th * 0.08, L * 2.4, th); ctx.strokeStyle = BARK.hi; ctx.lineWidth = Math.max(1, th * 0.22); ctx.beginPath(); ctx.moveTo(-L * 0.85, -th * 0.22); ctx.quadraticCurveTo(0, -th * 0.48, L * 0.85, -th * 0.22); ctx.stroke(); ctx.restore();
  twig(); ctx.lineWidth = lw; ctx.strokeStyle = BARK.line; ctx.stroke();
  for (const x of [-0.1, 0.02, 0.14]) { // the vine that lashes it to the ring
    ctx.beginPath(); ctx.moveTo((x - 0.05) * k, -th * 0.75); ctx.quadraticCurveTo(x * k + th * 0.2, 0, (x + 0.05) * k, th * 0.8);
    ctx.lineWidth = Math.max(1.6, k * 0.034); ctx.strokeStyle = BARK.leafLine; ctx.stroke(); ctx.lineWidth = Math.max(1, k * 0.02); ctx.strokeStyle = BARK.leaf; ctx.stroke();
  }
  leaf(-L * 0.95, -th * 0.15, Math.PI - 0.35, 0.24 * k, false); leaf(L * 0.95, -th * 0.15, 0.35, 0.24 * k, false); leaf(0.17 * k, th * 0.7, 1.2, 0.17 * k, false); // (its own leaves, and one off the vine)
  ctx.restore();
}
// It never shares space with a raider (house rule: creatures never overlap). The perch rides its ring, so a chick on an
// inner ring can be turned right under a snake crawling the channel above it, or squeezed between two: then it flutters
// up off its twig, wings beating, to the nearest clear air (it keeps the spot it found while that stays clear), and
// drops back onto its twig once the bodies have passed. Drawing only: the rules (sim/guard.js) still throw from the perch.
const DODGE = { chick: 0.4, egg: 0.27, gap: 0.08, head: 0.3, max: 1.1, step: 0.1, dirs: 16, ease: 6 }; // its own radius (m, the shell cap included); the air left between them; a head is bigger than the body; the farthest it flies; the search's steps; how gently it settles back (1/s); egg: an egg's half length (m)
// where the hen stands (main.js sets it each frame she is drawn: { x, y (her feet), s (her height, m), gy }): a chick riding
// the outer ring round the bottom must not land on her head either
export const TOWER_AVOID = { hen: null };
function towerDodge(sim, G, P, up, M, t, calm) {
  const cx = P.x, cy = P.y + up + 0.02, near = [], H = sim.rings ? TOWER_AVOID.hen : null; // (not on a card's stand-in vault)
  if (H) for (const [ox, oy, r] of [[0, 0.42, 0.44], [-0.14, 0.82, 0.32], [0.14, 0.82, 0.32]]) near.push(H.x + ox * H.s, H.y + oy * H.s * (H.gy || 1), r * H.s + DODGE.chick + DODGE.gap); // (her body; her head and comb, whichever way she faces, and the chick riding on her: s is her height to the comb)
  for (const S of sim.snakes || []) { // (only the parts of a body it could meet)
    if (S.gone || !S.pts || S.pts.length < 2) continue;
    const sz = S.size || 1;
    const h = S.pts[0], h1 = S.pts[1], hl = Math.hypot(h.x - h1.x, h.y - h1.y) || 1, fx = h.x + ((h.x - h1.x) / hl) * 0.25 * sz, fy = h.y + ((h.y - h1.y) / hl) * 0.25 * sz; // (its snout and jaw reach ahead of its head's point)
    const add = (x, y, need) => { if (Math.hypot(cx - x, cy - y) < need + DODGE.max) near.push(x, y, need); };
    add(fx, fy, 0.29 * sz + DODGE.chick + DODGE.gap + DODGE.head * sz);
    add(h.x + ((h.x - h1.x) / hl) * 0.6 * sz, h.y + ((h.y - h1.y) / hl) * 0.6 * sz, DODGE.chick + DODGE.gap + 0.08 * sz); // (and its flicking tongue)
    for (let i = 0; i < S.pts.length; i++) add(S.pts[i].x, S.pts[i].y, 0.29 * sz + DODGE.chick + DODGE.gap + DODGE.head * sz * Math.max(0, 1 - i / 4)); // (the head, then the neck narrowing to the body)
  }
  // 2026-12-05 review: it keeps clear of the eggs and of the other chicks too (where they hang now), not just the hen
  // and the raiders (house rule: two creatures overlapping is a bug; an egg is not a perch)
  for (const e of sim.eggs || []) {
    if (!e.alive || e.saved || !e.body) continue;
    const p = e.body.getPosition(); if (Math.hypot(cx - p.x, cy - p.y) < DODGE.egg + DODGE.chick + DODGE.gap + DODGE.max) near.push(p.x, p.y, DODGE.egg + DODGE.chick + DODGE.gap);
  }
  for (const O of sim.rogues || []) {
    if (!O.ours || O === G) continue;
    const Q = sim.towerPerch(O), MO = TW.m[O.id] || {}, x = Q.x + (MO.ox || 0), y = Q.y + up + 0.02 + (MO.oy || 0);
    if (Math.hypot(cx - x, cy - y) < 2 * DODGE.chick + DODGE.gap + DODGE.max) near.push(x, y, 2 * DODGE.chick + DODGE.gap);
  }
  const clear = (ox, oy) => { for (let j = 0; j < near.length; j += 3) if (Math.hypot(cx + ox - near[j], cy + oy - near[j + 1]) < near[j + 2]) return false; return true; };
  let ox = 0, oy = 0;
  if (!clear(0, 0)) {
    if (M.ox !== undefined && (M.ox || M.oy) && clear(M.ox, M.oy)) { ox = M.ox; oy = M.oy; } // (where it hangs is still clear: it stays)
    else {
      const a0 = M.ox || M.oy ? Math.atan2(M.oy, M.ox) : Math.atan2(cy, cx); // (search from where it went last, else out from the vault's middle)
      let found = false;
      for (let r = DODGE.step; r <= DODGE.max + 1e-6 && !found; r += DODGE.step) {
        for (let q = 0; q < DODGE.dirs && !found; q++) { // (alternating either side of the first way: 0, +1, -1, +2, -2 ...)
          const a = a0 + (q % 2 ? 1 : -1) * Math.ceil(q / 2) * (TAU / DODGE.dirs), x = Math.cos(a) * r, y = Math.sin(a) * r;
          if (clear(x, y)) { ox = x; oy = y; found = true; }
        }
      }
      if (!found) { ox = M.ox || 0; oy = M.oy || 0; } // (2026-12-05 review: no clear air in reach: it stays where it is, never jumps into another body)
    }
  }
  if (calm || M.dt === undefined || ox || oy) { M.ox = ox; M.oy = oy; } // (it gets out of the way at once ...)
  else { const e = 1 - Math.exp(-DODGE.ease * clamp(t - M.dt, 0, 0.1)); M.ox *= 1 - e; M.oy *= 1 - e; if (Math.hypot(M.ox, M.oy) < 0.005) M.ox = M.oy = 0; } // (... and settles back gently)
  M.dt = t;
  return { x: M.ox, y: M.oy, f: clamp(Math.hypot(M.ox, M.oy) / 0.12, 0, 1) };
}
// one tower: the perch, the chick on it, the thing in the air
export function drawTower(ctx, sim, G, k, t, calm) {
  const tt = calm ? 0 : t, P = sim.towerPerch(G), M = towerMem(sim, G, t), Q = towerPose(sim, G, tt, M, P), s = TOWER.size * k, C = COL[G.k] || COL.freeze;
  const up = TOWER.th * 0.45 + 0.53 * TOWER.size; // from the ring's line up to the rig's origin (its feet are 0.53 s under it)
  const D = towerDodge(sim, G, P, up, M, t, calm);
  if (D.f > 0.01 && G.ph !== 'throw') { // off its twig: wings beating fast, eyes wide, no resting while a body slides by
    Q.o.mood = 'ready'; Q.o.blink = 0; Q.o.fog = 0; Q.o.wing = Math.max(Q.o.wing || 0, D.f * (0.55 + 0.45 * Math.abs(Math.sin(tt * 26 + G.id)))); Q.o.trail = 0.3 * Math.sin(tt * 13 + G.id) * D.f; Q.rot *= 1 - D.f;
  }
  px(ctx, P.x, P.y, k, () => leafPerch(ctx, k, tt, G.id * 2.3));
  if (D.f > 0.01) { ctx.save(); ctx.globalAlpha = 0.25 * D.f; ctx.fillStyle = '#20140c'; ctx.beginPath(); ctx.ellipse(P.x, P.y + TOWER.th * 0.6, 0.16, 0.035, 0, 0, TAU); ctx.fill(); ctx.restore(); } // (its shadow stays on the twig)
  px(ctx, P.x + D.x, P.y + up + D.y, k, () => {
    ctx.scale(M.face, 1); // (the rig faces +x)
    ctx.translate(Q.dx * s, Q.dy * s);
    ctx.translate(0, 0.53 * s); ctx.rotate(Q.rot); ctx.translate(0, -0.53 * s); // it leans about its feet
    if (Q.hold > 0.02) { ctx.save(); ctx.translate(-0.66 * s, -0.7 * s); ctx.rotate(-0.6 + (G.k === 'bomb' ? 0.6 : 0)); THING[G.k](ctx, s * 0.32 * Q.hold * (1 + 0.06 * Math.sin(tt * 20)), tt + G.id); ctx.restore(); }
    drawStrikeChick(ctx, G.k, 0, 0, s, tt + G.id * 3.1, Q.o);
  });
  if (G.ph === 'throw') { // the thing in the air: an arc from its wing to the mark, a fading wake behind it
    const v = clamp(G.t / GUARD.fly, 0, 1), x0 = P.x + D.x + M.face * 0.12, y0 = P.y + D.y + up + 0.45 * TOWER.size, at = (q) => ({ x: lerp(x0, G.tx, q), y: lerp(y0, G.ty, q) + 0.55 * Math.sin(Math.PI * q) * (1 - q * 0.35) });
    for (let i = 4; i >= 1; i--) { const q = v - i * 0.07; if (q <= 0) continue; const p = at(q); ctx.save(); ctx.globalAlpha = 0.5 * (1 - i / 5); ctx.fillStyle = C[i % 2 ? 0 : 2]; ctx.beginPath(); ctx.arc(p.x, p.y, 0.08 * (1 - i / 6), 0, TAU); ctx.fill(); ctx.restore(); }
    const p = at(v), p1 = at(Math.min(1, v + 0.02)), dirA = Math.atan2(-(p1.y - p.y), p1.x - p.x);
    px(ctx, p.x, p.y, k, () => { ctx.rotate(G.k === 'freeze' ? dirA + Math.PI / 2 : G.k === 'bomb' ? tt * 9 * M.face : 0); THING[G.k](ctx, s * 0.34, tt + G.id); });
  }
}
// where a tower stands (world): its chick's middle, for the HUD-free cues (the reach, the wake's dust)
export function towerAt(sim, G) { const P = sim.towerPerch(G); return { x: P.x, y: P.y + TOWER.th * 0.45 + 0.5 * TOWER.size }; }
// its mark on the raider's head: the rogue's reticle, closing as the throw nears
function towerMark(ctx, G, t, calm) {
  const u = G.ph === 'warn' ? clamp(G.t / GUARD.warn, 0, 1) : 1, C = COL[G.k] || COL.freeze, beat = calm ? 0.75 : 0.5 + 0.5 * Math.sin(t * (10 + 14 * u));
  const r = lerp(0.56, 0.32, ss(0, 1, u)), rot = calm ? 0 : t * 1.4;
  ctx.save(); ctx.lineCap = 'round'; ctx.globalAlpha = 0.6 + 0.4 * beat;
  for (const [lw, col] of [[0.085, C[1]], [0.045, C[2]]]) {
    ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(G.tx, G.ty, r, 0, TAU); ctx.stroke();
    for (let i = 0; i < 4; i++) { const a = rot + (i / 4) * TAU; ctx.beginPath(); ctx.moveTo(G.tx + Math.cos(a) * (r - 0.13), G.ty + Math.sin(a) * (r - 0.13)); ctx.lineTo(G.tx + Math.cos(a) * (r + 0.11), G.ty + Math.sin(a) * (r + 0.11)); ctx.stroke(); }
  }
  ctx.restore();
}
// its reach, a soft circle round its perch, only while a raider is near it (resting: faint)
export function drawTowerReach(ctx, sim, k, t, calm) {
  for (const G of sim.rogues || []) {
    if (!G.ours || G.off) continue;
    const P = sim.towerPerch(G), F = towerFoe(sim, P); if (!F) continue;
    const R = GUARD.reach, a = clamp((R + 1.1 - F.d) / 0.8, 0, 1) * (G.ph === 'idle' && G.cd > 0 ? 0.4 : 1); if (a <= 0.01) continue;
    const C = COL[G.k] || COL.freeze, beat = calm ? 0 : Math.sin(t * 3 + G.id);
    ctx.save();
    const g = ctx.createRadialGradient(P.x, P.y, R * 0.2, P.x, P.y, R);
    g.addColorStop(0, C[0] + '00'); g.addColorStop(0.75, C[0] + '22'); g.addColorStop(1, C[0] + '55');
    ctx.globalAlpha = a; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(P.x, P.y, R, 0, TAU); ctx.fill();
    ctx.globalAlpha = a * (0.65 + 0.15 * beat); ctx.strokeStyle = C[2]; ctx.lineWidth = 0.05; ctx.setLineDash([0.22, 0.16]); ctx.lineDashOffset = calm ? 0 : -t * 0.4; ctx.beginPath(); ctx.arc(P.x, P.y, R, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ctx.restore();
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
      else if (ev.k === 'freeze') { powerFx('strike:freeze', ev.x, ev.y, { mute: !ev.ours }, audio, fx); if (api.buzz) api.buzz('hit'); } // (the ring's own 'freeze' event makes the sound and the word; his tower takes no ring: its own sound)
      else { powerFx('strike:tornado', ev.x, ev.y, null, audio, fx); if (!ev.ours) popup(ev.x, ev.y + 0.6, 'Whirled!', { color: '#dcfff4', size: 18, life: 1 }); if (api.buzz) api.buzz('hit'); } // (his tower's hit is said by the raider: a heart pops over its head, render/guard.js)
      return true;
    case 'rogueFoe': // the brawl: its throw caught a villain (Guard the Nest: his tower's throw took a raider's hearts)
      fx.sparkle(ev.x, ev.y + 0.3, 10, '#ffe066'); audio.play('combo', { pitch: 1.15, vol: 0.6 });
      if (ev.ours) { popup(ev.x, ev.y + 0.95, `+${ev.pts}`, { color: '#ffe066', size: 16, life: 0.9 }); return true; }
      popup(ev.x, ev.y + 0.75, `Backfire! +${ev.pts}`, { color: '#ffe066', size: 18, life: 1.2 });
      return true;
    case 'rogueDaze':
      fx.sparkle(ev.x, ev.y + 0.4, 9, '#ffe066'); audio.play('cluck', { pitch: 0.5, vol: 0.6 });
      popup(ev.x, ev.y + 0.5, `+${ev.pts}`, { color: '#ffe066', size: 16, life: 0.9 }); // (the striking chick's own word is said by its hit: render/strike.js)
      return true;
    case 'rogueUp':
      if (ev.ours && api.sim && api.sim.rogues[ev.i]) { const p = towerAt(api.sim, api.sim.rogues[ev.i]); audio.play('cluck', { pitch: 1.1, vol: 0.45 }); fx.sparkle(p.x, p.y + 0.3, 6, '#fff3b0'); return true; } // (his tower is up again: it shakes itself awake, render above)
      audio.play('cluck', { pitch: 0.7, vol: 0.4 }); fx.dust(ev.i != null && api.sim ? api.sim.roguePerch(api.sim.rogues[ev.i]).x : 0, api.sim ? api.sim.roguePerch(api.sim.rogues[ev.i]).y - 0.3 : 0, 3); return true;
  }
  return false;
}

// ---------------------------------------------------------------- its face on the cards (villain-art.js): the masked chick, d = the disc's size
export function drawRoguePortrait(ctx, kind, x, y, d, t) {
  drawStrikeChick(ctx, kind, x - d * 0.02, y + d * 0.16, d * 0.5, t, { mood: 'rogue', mask: true, fog: false, feet: false, look: { x: 0.7, y: 0.1 }, squash: 0.03 * Math.sin(t * 2.1) });
}
// a guardian standing by its stop on the trail's land (px space, s = its body height): on watch, or dizzy once the stop is won.
// ours: one of the three by Guard the Nest, the finale: masks off, on his side; they wait, bright eyed, and once it is
// won they hop for joy, each on its own beat
export function drawRogueMap(ctx, kind, x, y, s, t, beaten, flip, ours) {
  if (ours) {
    const ph = t * 4.2 + x * 0.05, hop = beaten ? Math.max(0, Math.sin(ph)) : 0, land = beaten ? Math.max(0, -Math.sin(ph)) : 0;
    drawStrikeChick(ctx, kind, x, y - hop * s * 0.22, s, t + x * 0.01, { mood: beaten ? (hop > 0.2 ? 'yell' : 'smug') : 'idle', squash: beaten ? 0.22 * land - 0.12 * hop : 0.03 * Math.sin(t * 2.1 + x), wing: beaten ? hop : 0, trail: beaten ? 0.4 * hop : 0, look: { x: 0.8, y: 0.2 }, mask: false, shadow: true, flip });
    return;
  }
  const o = beaten ? { mood: 'hit', squash: 0.24 + 0.04 * Math.sin(t * 5), rot: 0.1 * Math.sin(t * 3.1), trail: -0.3 } : { mood: 'rogue', squash: 0.03 * Math.sin(t * 2.1 + x), look: { x: 0.8, y: 0.3 } };
  drawStrikeChick(ctx, kind, x, y, s, t + x * 0.01, { ...o, mask: true, fog: false, shadow: true, flip });
  if (!beaten) return;
  for (let i = 0; i < 3; i++) { // its stars
    const a = t * 4.2 + (i / 3) * TAU, sx = x + Math.cos(a) * 0.46 * s, sy = y - 0.92 * s + Math.sin(a) * 0.13 * s, r = s * (0.1 + 0.03 * Math.sin(a));
    ctx.beginPath(); for (let j = 0; j < 10; j++) { const b = (j / 10) * TAU - Math.PI / 2 + t * 3, rr = j % 2 ? r * 0.45 : r; ctx.lineTo(sx + Math.cos(b) * rr, sy + Math.sin(b) * rr); } ctx.closePath();
    ctx.fillStyle = Math.sin(a) > 0 ? '#ffe066' : '#f2b830'; ctx.fill(); ctx.lineWidth = Math.max(1, s * 0.022); ctx.lineJoin = 'round'; ctx.strokeStyle = '#8a5a0a'; ctx.stroke();
  }
}
