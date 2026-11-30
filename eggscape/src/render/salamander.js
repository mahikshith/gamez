// The lava salamander: one species of the crawler rig (see crawlers.js for the options).
// drawSalamander(ctx, x, y, s, t, opts): snout at (x, y), s = snout-to-hips px (in game: 1.8 m * k).
// Poses: 'walk' | 'idle' | 'hiss' | 'breath' | 'dazed' | 'flee' | 'cool'.
//
// In game (v3.2): drawSalHeat() paints the red-hot ring sections and the breath's target mark (after the rings,
// under the eggs); drawSalamanders() draws each creature from the sim's trail (sim/salamander.js), with the leg
// cycle pinned to the distance it walked (C.odo), so planted feet stay put, and ride along when its ring turns.
// ctx is in world space (meters, y up) for both.
import { crawlerAnim, poseParams, drawPit } from './crawlers.js';
import { drawVenom } from './v3art.js';
import { statusClock, statusDraw, dizzyStars } from './status.js';
import { spline, blinkAt } from './castkit.js';
import { RING_TH, TAU } from '../sim/geom.js';
import { SAL, BRAIN, FACE, SPIT, FIRE, LASH, DIVE } from '../sim/salamander.js';
import { PERF } from '../perf.js';
import { drawGecko15 } from './gecko15.js'; // L15: the frost gecko is a sim crawler too
import { drawThorn20 } from './crystal20.js'; // L20: Duke Quartz and Spike, the thorn-backs
import { drawCham26 } from './cham26.js'; // L26: Sly the chameleon
import { strikeActOf } from './strikehit.js'; // Chick Strike: the pose it takes when a chick hits it

export const salamanderAnim = crawlerAnim;
export const SALAMANDER_LEN = 1.96; // snout to tail tip, in units of s (the sim's body length; the drawn tail is a touch shorter and fatter)

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (v) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
const lerp = (a, b, k) => a + (b - a) * k;
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const pxSpace = (ctx, x, y, k, f) => { ctx.save(); ctx.translate(x, y); ctx.scale(1 / k, -1 / k); try { f(); } catch (e) { /* art never breaks the frame */ } ctx.restore(); };

/* ================================================================ the fire salamander (v4 art)
   A glossy, fat-tailed amphibian seen from above with the face tipped up at the camera: a head a quarter of its
   length, heavy-lidded eyes, a mouth that acts. Bright molten body, a few big dark flame blotches, wet highlight
   down the spine. Same rig contract as the crawlers (snout at x, y; s = snout to hips; opts as in crawlers.js). */
const NS = 46, UMAX = 174, DU = UMAX / (NS - 1), U_SH = 40, U_HIP = 82, U_HEAD = 13, STRIDE = 40, DUTY = 0.6;
const HW = [[0, 13], [18, 14], [30, 16.5], [40, 18.6], [52, 19.6], [64, 18.6], [74, 18.4], [84, 18], [96, 15], [112, 12], [134, 8.6], [156, 5.4], [168, 3.4], [174, 2]];
const LEGS = [
  { g: U_SH, side: -1, off: 0, front: true }, { g: U_SH, side: 1, off: 0.5, front: true },
  { g: U_HIP, side: -1, off: 0.5, front: false }, { g: U_HIP, side: 1, off: 0, front: false },
];
// flame blotches in spine space: [u centre, v centre (fraction of the half-width), length, half-width fraction, mirror]
const BLOTS = [[39, 0, 17, 0.6, 1], [64, 0.3, 18, 0.52, 1], [88, -0.22, 18, 0.56, -1]];
const BANDS = [[113, 9], [131, 7.5], [147, 6], [160, 4.5]]; // tail bands: [u, length]
const FLAME = [[-0.5, 0], [-0.32, 0.78], [0.05, 1], [0.5, 0.95], [1.15, 0.7], [0.55, 0.3], [0.95, -0.1], [0.42, -0.3], [0.7, -0.85], [0.2, -1], [-0.25, -0.88]];
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export const mixA = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const rgb = (c, al = 1) => (al >= 1 ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${al})`);
export const palOf = (o) => { const r = {}; for (const k in o) r[k] = hex(o[k]); return r; };
const HOT = palOf({ line: '#6e1c06', lo: '#c2330a', base: '#ff7414', hi: '#ffab2c', top: '#ffd45a', blot: '#3a1108', blotHi: '#6b2610', jaw: '#ffd872', leg: '#ee5f10', legLo: '#a52c08', pad: '#ffc04a', lid: '#e25a0e', eye: '#fff6d2', eyeLo: '#f0c26a', pupil: '#1a0803', mouth: '#4a0b12', throat: '#8a1c1a', tongue: '#ff7684', tooth: '#fff8e2' });
// the frost salamander (0.8.14): the same animal in glacier blue
const ICE = palOf({ line: '#12305e', lo: '#1d5fae', base: '#3d9cf0', hi: '#7cc8ff', top: '#d6f2ff', blot: '#102c60', blotHi: '#23529a', jaw: '#d8f0ff', leg: '#2f86dc', legLo: '#184e96', pad: '#bfe6ff', lid: '#2a7fd0', eye: '#f4fbff', eyeLo: '#a8d4f0', pupil: '#03101f', mouth: '#12244a', throat: '#2a4a8a', tongue: '#ff8fa8', tooth: '#ffffff' });
// 0.8.18 white-hot (fire-up): the same animal, glowing; blotches become coals so its markings still read
const WHITE = palOf({ line: '#8a2a08', lo: '#ffb43c', base: '#ffe48a', hi: '#fff4c4', top: '#fffbea', blot: '#e2410c', blotHi: '#ff8a2a', jaw: '#fff2c0', leg: '#ffc458', legLo: '#f08a1c', pad: '#fff0b8', lid: '#ffc860', eye: '#fffdf0', eyeLo: '#ffe6a0', pupil: '#3a1004', mouth: '#7a1a0c', throat: '#d8401a', tongue: '#ff8a7a', tooth: '#fffef6' });
const ASH = palOf({ line: '#262220', lo: '#45413e', base: '#77726c', hi: '#989189', top: '#bdb7ae', blot: '#2c2927', blotHi: '#4a4643', jaw: '#aaa49b', leg: '#67625d', legLo: '#403c39', pad: '#b5afa6', lid: '#5d5853', eye: '#f3efe2', eyeLo: '#c9c3b4', pupil: '#141210', mouth: '#2e2327', throat: '#57474a', tongue: '#b9979c', tooth: '#eeeae0' });
const bx = new Float64Array(NS), by = new Float64Array(NS), sx = new Float64Array(NS), sy = new Float64Array(NS), snx = new Float64Array(NS), sny = new Float64Array(NS), sw = new Float64Array(NS);
const PT = { x: 0, y: 0, a: 0 }, Q = { x: 0, y: 0, nx: 0, ny: 0, w: 0 };
const faceUp = {};
export const LX = -0.5, LY = -0.87; // light: screen top-left
function hwAt(u) {
  if (u <= HW[0][0]) return HW[0][1];
  for (let i = 1; i < HW.length; i++) if (u <= HW[i][0]) { const a = HW[i - 1], b = HW[i], k = (u - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * (k * k * (3 - 2 * k)); }
  return HW[HW.length - 1][1];
}
function spInto(u, o) {
  const f = clamp(u / DU, 0, NS - 1.001), i = f | 0, k = f - i;
  o.x = sx[i] + (sx[i + 1] - sx[i]) * k; o.y = sy[i] + (sy[i + 1] - sy[i]) * k;
  o.nx = snx[i] + (snx[i + 1] - snx[i]) * k; o.ny = sny[i] + (sny[i + 1] - sny[i]) * k;
  o.w = sw[i] + (sw[i + 1] - sw[i]) * k;
  return o;
}
const spAt = (u) => spInto(u, { x: 0, y: 0, nx: 0, ny: 0, w: 0 });

export function drawSalamander(ctx, x, y, s, t = 0, opts = {}) {
  if (!(s > 0)) return;
  opts = opts || {};
  ctx.save();
  try {
    const st = opts.status, U = s / 100;
    if (st && (st.k === 'ice' || st.k === 'thaw' || (st.k === 'stun' && st.zap >= 0))) {
      const pts = [];
      if (typeof opts.trail === 'function') for (let d = 0; d <= UMAX * U; d += 6 * U) pts.push(opts.trail(d));
      pts.push({ x, y }, { x: x - Math.cos(opts.heading || 0) * UMAX * U, y: y - Math.sin(opts.heading || 0) * UMAX * U });
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
      const pad = 38 * U, o2 = st.k === 'stun' ? opts : { ...opts, blink: 0.5, noShadow: 1 };
      statusDraw(ctx, { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad }, (c) => drawSal(c, x, y, s, t, o2), st, { off: Math.max(1.1, 1.4 * U), crys: Math.max(1, U * 1.1) });
    } else drawSal(ctx, x, y, s, t, opts);
  } catch (e) {
    if (opts.debug) throw e;
  }
  ctx.restore();
}

function footFor(L, gait, P, path, U, t) {
  const rf = DUTY * STRIDE / 2 + (L.front ? 4 : -6);
  const lat = (L.front ? 27.5 : 29.5) + P.splay * 5;
  const q = gait / STRIDE + L.off, n = Math.floor(q), psi = q - n;
  const plantS = (m) => (m - L.off) * STRIDE - L.g + rf;
  let S, lift = 0, w = 0;
  if (psi < DUTY || P.walk < 0.01) S = psi < DUTY ? plantS(n) : plantS(n + 1);
  else { w = (psi - DUTY) / (1 - DUTY); S = lerp(plantS(n), plantS(n + 1), sstep(w)); lift = Math.sin(Math.PI * w); }
  const pt = path((gait - S) * U), nx = -Math.sin(pt.a), ny = Math.cos(pt.a), ll = lat - lift * 4;
  let fx = pt.x + nx * L.side * ll * U, fy = pt.y + ny * L.side * ll * U;
  // toes point out and forward; a lifted foot curls in, then flicks open just before it plants
  const fa = pt.a + L.side * (L.front ? 0.5 : 1.05) - L.side * 0.35 * lift * (w < 0.6 ? 1 : -0.6);
  if (L.front && P.rear > 0) { // reared: the hands come off the ground and hover by the chest
    const g = spInto(L.g + 10, Q), tx = g.x + g.nx * L.side * 23 * U, ty = g.y + g.ny * L.side * 23 * U, wv = Math.sin(t * 9 + L.side) * 2 * U * P.rear;
    fx = lerp(fx, tx + wv, P.rear); fy = lerp(fy, ty - wv, P.rear); lift = Math.max(lift, P.rear);
  }
  const g = spInto(L.g, Q), hip = { x: g.x + g.nx * L.side * g.w * 0.55, y: g.y + g.ny * L.side * g.w * 0.55 };
  const ox = g.nx * L.side, oy = g.ny * L.side, fwx = -g.ny * 1, fwy = g.nx * 1; // outward; along the body (sign fixed below)
  return { L, hip, fx, fy, fa, lift, ox, oy, pa: pt.a, fwx, fwy };
}
function ik(hx, hy, fx, fy, l1, l2, px, py) {
  let dx = fx - hx, dy = fy - hy, D = Math.hypot(dx, dy) || 1e-6;
  const max = (l1 + l2) * 0.995;
  if (D > max) { fx = hx + (dx / D) * max; fy = hy + (dy / D) * max; dx = fx - hx; dy = fy - hy; D = max; }
  const a = Math.acos(clamp((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1)), b = Math.atan2(dy, dx);
  const k1x = hx + Math.cos(b + a) * l1, k1y = hy + Math.sin(b + a) * l1, k2x = hx + Math.cos(b - a) * l1, k2y = hy + Math.sin(b - a) * l1;
  return k1x * px + k1y * py > k2x * px + k2y * py ? { kx: k1x, ky: k1y, fx, fy } : { kx: k2x, ky: k2y, fx, fy };
}
// chunky limbs: thigh, shin, a round palm and four toes with pads. Two passes (ink, then colour) so the ink stays thin.
// G: limb geometry in U (the salamander's is the default; its cousins in cousins.js pass their own)
export const LEG_G = { l1f: 14, l1h: 15.5, l2f: 14, l2h: 15, wf: 12.5, wh: 15, wl: 9.6, hf: 8, hh: 10, hl: 6, toes: 4, spread: 0.58, lenF: 8.6, lenH: 9.6, toeW: 3.3, tip: 2.9, pad: 1.9, palm: 5.6, knee: 3.3 };
export function drawLegs(ctx, feet, U, K, lw, G = LEG_G) {
  const J = feet.map((f) => {
    const fr = f.L.front, ca = Math.cos(f.pa), sa = Math.sin(f.pa), kf = fr ? -0.7 : 0.8; // elbows point back, knees forward
    const j = ik(f.hip.x, f.hip.y, f.fx, f.fy, (fr ? G.l1f : G.l1h) * U, (fr ? G.l2f : G.l2h) * U, f.ox + ca * kf, f.oy + sa * kf);
    return { f, j, k: 1 + 0.16 * f.lift };
  });
  // lifted feet throw a small shadow where they will land
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  for (const { f, j } of J) if (f.lift > 0.05) { ctx.beginPath(); ctx.ellipse(j.fx + 3 * U * f.lift, j.fy + 4.5 * U * f.lift, 6 * U, 5 * U, 0, 0, TAU); ctx.fill(); }
  const limb = (o, wU, wL) => {
    const { f, j } = o;
    ctx.lineWidth = wU; ctx.beginPath(); ctx.moveTo(f.hip.x, f.hip.y); ctx.lineTo(j.kx, j.ky); ctx.stroke();
    ctx.lineWidth = wL; ctx.beginPath(); ctx.moveTo(j.kx, j.ky); ctx.lineTo(j.fx, j.fy); ctx.stroke();
  };
  const foot = (o, grow, pads) => {
    const { f, j, k } = o, n = G.toes, len = (f.L.front ? G.lenF : G.lenH) * U * k;
    for (let i = 0; i < n; i++) {
      const a = f.fa + (i - (n - 1) / 2) * G.spread, c = Math.cos(a), s2 = Math.sin(a);
      if (!pads) { ctx.lineWidth = G.toeW * U * k + grow; ctx.beginPath(); ctx.moveTo(j.fx, j.fy); ctx.lineTo(j.fx + c * len, j.fy + s2 * len); ctx.stroke(); }
      ctx.beginPath(); ctx.arc(j.fx + c * len, j.fy + s2 * len, (pads ? G.pad : G.tip) * U * k + grow / 2, 0, TAU); ctx.fill();
    }
    if (!pads) { ctx.beginPath(); ctx.arc(j.fx, j.fy, G.palm * U * k + grow / 2, 0, TAU); ctx.fill(); }
  };
  ctx.lineCap = 'round';
  ctx.strokeStyle = ctx.fillStyle = rgb(K.line);
  for (const o of J) { limb(o, (o.f.L.front ? G.wf : G.wh) * U + 2 * lw, G.wl * U + 2 * lw); foot(o, 2 * lw, false); }
  for (const o of J) {
    const lit = mixA(K.leg, K.hi, 0.45 * o.f.lift);
    ctx.strokeStyle = ctx.fillStyle = rgb(mixA(K.legLo, lit, 0.35)); limb(o, (o.f.L.front ? G.wf : G.wh) * U, G.wl * U);
    ctx.strokeStyle = ctx.fillStyle = rgb(lit);
    // the lit top plane of the limb: the same strokes, thinner, pushed toward the light
    ctx.save(); ctx.translate(LX * 1.3 * U, LY * 1.3 * U); limb(o, (o.f.L.front ? G.hf : G.hh) * U, G.hl * U); ctx.restore();
    foot(o, 0, false);
    ctx.fillStyle = rgb(K.blot); // a dark band over the elbow / knee
    ctx.beginPath(); ctx.arc(o.j.kx, o.j.ky, G.knee * U, 0, TAU); ctx.fill();
    ctx.fillStyle = rgb(K.pad); foot(o, 0, true);
  }
}

function drawJet(ctx, x, y, a, k, U, t, len, frost) {
  const reach = sstep(k * 1.6), L = len * U * (0.3 + 0.7 * reach), ca = Math.cos(a), sa = Math.sin(a), N = 12;
  const layers = frost ? [['rgba(30,84,170,0.8)', 1.14, 1], ['#58b2ff', 0.92, 0.96], ['#bfe6ff', 0.6, 0.86], ['#ffffff', 0.3, 0.68]] : [['rgba(150,26,6,0.85)', 1.14, 1], ['#ff6a14', 0.92, 0.96], ['#ffc83a', 0.6, 0.86], ['#fff6c8', 0.3, 0.68]];
  for (let li = 0; li < layers.length; li++) {
    const [col, wk, lk] = layers[li];
    ctx.fillStyle = col; ctx.beginPath();
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i <= N; i++) {
      const f = pass ? 1 - i / N : i / N, sd = pass ? -1 : 1;
      const lick = Math.sin(t * 31 - f * 11 + li) * 0.5 + Math.sin(t * 19 - f * 7 + sd * 1.7) * 0.5;
      const r = (2.5 + 17 * Math.pow(Math.sin(Math.PI * Math.pow(f, 0.62)), 0.8)) * U * wk * k * (1 + 0.2 * lick * f);
      const d = L * lk * f, off = Math.sin(t * 13 - f * 5) * 2.4 * U * f;
      const X = x + ca * d - sa * (sd * r + off), Y = y + sa * d + ca * (sd * r + off);
      if (!pass && !i) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
    }
    ctx.closePath(); ctx.fill();
  }
  const tx = x + ca * L, ty = y + sa * L;
  ctx.fillStyle = frost ? '#eaf7ff' : '#ffd860'; ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const f = (((t * 3.1 + i * 0.29) % 1) + 1) % 1, sd = i % 2 ? 1 : -1, d = f * 17 * U * reach, X = tx - sa * sd * d - ca * f * 6 * U, Y = ty + ca * sd * d - sa * f * 6 * U, r = 1.8 * U * (1 - f) * k;
    ctx.moveTo(X + r, Y); ctx.arc(X, Y, Math.max(0.3, r), 0, TAU);
  }
  ctx.fill();
  return { x: tx, y: ty };
}

function drawSteam(ctx, U, t, k) {
  for (let i = 0; i < 8; i++) {
    const f = (((t * 0.55 + i * 0.29) % 1) + 1) % 1, q = spInto(Math.min(UMAX, 6 + i * 21), Q);
    const X = q.x + Math.sin(i * 4.1 + t * 1.3) * 5 * U, Y = q.y - 6 * U - f * 30 * U, r = (3.4 + f * 7) * U;
    ctx.fillStyle = `rgba(246,248,250,${k * 0.55 * Math.sin(f * Math.PI)})`;
    ctx.beginPath(); ctx.arc(X, Y, r, 0, TAU); ctx.arc(X + r * 0.75, Y + r * 0.25, r * 0.7, 0, TAU); ctx.arc(X - r * 0.6, Y + r * 0.35, r * 0.55, 0, TAU); ctx.fill();
  }
}

// 0.8.18 white-hot: little flames lick up off the spine (screen up), tallest at the shoulders. Calm: steady flames; Low: four.
function spineFlames(ctx, U, t, w, opts) {
  const n = opts.low ? 4 : 7, calm = !!opts.calm;
  for (let i = 0; i < n; i++) {
    const u = 30 + (i * 96) / (n - 1), q = spInto(u, Q), taper = 1 - (u - 30) / 170;
    const fl = calm ? 0.75 : 0.62 + 0.38 * Math.sin(t * 11 + i * 1.7) * Math.sin(t * 7.3 + i * 0.9);
    const h = (10 + 12 * fl) * U * w * taper, bw = 4.4 * U * taper * (0.6 + 0.4 * w), sway = calm ? 0 : Math.sin(t * 6.1 + i * 2.3) * 2.2 * U;
    for (const [col, k, al] of [['#ff6a14', 1, 0.85], ['#ffc83a', 0.66, 0.95], ['#fffbe0', 0.34, 1]]) {
      ctx.globalAlpha = al * w;
      ctx.fillStyle = col; ctx.beginPath();
      ctx.moveTo(q.x - bw * k, q.y);
      ctx.quadraticCurveTo(q.x - bw * k * 0.9 + sway * 0.4, q.y - h * k * 0.55, q.x + sway, q.y - h * (0.4 + 0.6 * k));
      ctx.quadraticCurveTo(q.x + bw * k * 0.9 + sway * 0.4, q.y - h * k * 0.55, q.x + bw * k, q.y);
      ctx.arc(q.x, q.y, bw * k, 0, Math.PI);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}
// 0.8.18 the ember spit's fuse: a spark runs up its back from the tail to the neck (f 0..1, the telegraph). Ahead of it the
// fuse still to burn (a dotted cord); behind it a short glowing trail. When it reaches the neck, it spits.
function fuseSpark(ctx, U, t, f, opts) {
  const calm = !!opts.calm, us = lerp(166, 24, sstep(f)), line = (a, b) => { ctx.beginPath(); for (let u = a; u >= b; u -= 4) { const q = spInto(u, Q); ctx.lineTo(q.x, q.y); } const q = spInto(b, Q); ctx.lineTo(q.x, q.y); ctx.stroke(); };
  ctx.save(); ctx.lineCap = 'round';
  ctx.setLineDash([2.6 * U, 3.2 * U]); ctx.strokeStyle = 'rgba(60,16,4,0.75)'; ctx.lineWidth = 2.6 * U; line(us, 22);
  ctx.strokeStyle = 'rgba(255,214,140,0.9)'; ctx.lineWidth = 1.2 * U; line(us, 22);
  ctx.setLineDash([]);
  for (let k = 0; k < 3; k++) { ctx.strokeStyle = `rgba(255,${150 + 40 * k},40,${0.25 + 0.25 * k})`; ctx.lineWidth = (5 - 1.5 * k) * U; line(Math.min(174, us + 26 - 8 * k), us); }
  const q = spInto(us, Q), sx = q.x, sy = q.y, R = (calm ? 6.5 : 6 + 1.6 * Math.sin(t * 40)) * U;
  if (!opts.low) { const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, R * 2.2); g.addColorStop(0, 'rgba(255,250,215,0.95)'); g.addColorStop(0.35, 'rgba(255,190,60,0.6)'); g.addColorStop(1, 'rgba(255,90,10,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, R * 2.2, 0, TAU); ctx.fill(); }
  ctx.strokeStyle = '#fff3b0'; ctx.lineWidth = 1.3 * U;
  for (let i = 0; i < 6; i++) { const a = i * (TAU / 6) + (calm ? 0.3 : t * 9), r0 = R * 0.45, r1 = R * (calm ? 1.25 : 1 + 0.5 * Math.abs(Math.sin(t * 23 + i))); ctx.beginPath(); ctx.moveTo(sx + Math.cos(a) * r0, sy + Math.sin(a) * r0); ctx.lineTo(sx + Math.cos(a) * r1, sy + Math.sin(a) * r1); ctx.stroke(); }
  ctx.fillStyle = '#fffbe6'; ctx.beginPath(); ctx.arc(sx, sy, 2.3 * U, 0, TAU); ctx.fill();
  ctx.restore();
}

function drawSal(ctx, x0, y0, s, t, opts) {
  const U = s / 100, pose = opts.pose || 'walk';
  const P = poseParams(pose, clamp(opts.p || 0, 0, 1));
  if (opts.blend) for (const c in P) if (opts.blend[c] !== undefined) P[c] = opts.blend[c];
  if (opts.rear !== undefined) P.rear = opts.rear;
  if (opts.mouth !== undefined) P.mouth = opts.mouth;
  const cool = clamp(opts.cool !== undefined ? opts.cool : pose === 'cool' ? 1 : 0, 0, 1);
  if (cool > 0.3) P.steam = Math.max(P.steam, cool);
  const glow = (clamp(opts.glow !== undefined ? opts.glow : 0.75, 0, 1) + P.swell * 0.5) * (1 - cool);
  const gait = (opts.gait || 0) / U;
  // palette: heat pushes the skin toward yellow-white, cooling drains it to ash
  const K = {}, heat = clamp((glow - 0.6) / 0.7, 0, 1), flick = 0.5 + 0.5 * Math.sin(t * 2.4);
  const BASE = opts.frost ? ICE : HOT;
  for (const k in BASE) K[k] = cool > 0 ? mixA(BASE[k], ASH[k], cool) : BASE[k];
  if (heat > 0 && cool < 1 && !opts.frost) {
    const h = heat * (0.75 + 0.25 * flick) * (1 - cool);
    K.base = mixA(K.base, HOT.hi, 0.55 * h); K.hi = mixA(K.hi, HOT.top, 0.6 * h); K.top = mixA(K.top, [255, 246, 200], 0.6 * h); K.lo = mixA(K.lo, HOT.base, 0.4 * h); K.lid = mixA(K.lid, HOT.base, 0.4 * h);
  }
  // 0.8.18 fire-up: WHITE-HOT. The skin goes yellow-white, the dark blotches turn to glowing red coals, the ink warms
  const white = clamp(opts.white || 0, 0, 1) * (1 - cool);
  if (white > 0 && !opts.frost) for (const k in WHITE) K[k] = mixA(K[k], WHITE[k], white * (k === 'line' || k === 'pupil' || k === 'mouth' ? 0.55 : 0.85));
  ctx.translate(x0, y0);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';

  // ---- path: d (px) behind the snout -> PT {x, y, a}
  const trail = opts.trail, h0 = opts.heading || 0, kap = opts.curve || 0;
  let path;
  if (typeof trail === 'function') {
    const e = 2 * U;
    path = (d) => {
      const dd = Math.max(0, d), q = trail(dd), qa = trail(dd + e), qb = trail(Math.max(0, dd - e));
      let a = Math.atan2(qb.y - qa.y, qb.x - qa.x);
      if (!(dd > e)) { const qc = trail(dd + 2 * e); a = Math.atan2(q.y - qc.y, q.x - qc.x); }
      PT.x = q.x - x0 + (d < 0 ? Math.cos(a) * -d : 0); PT.y = q.y - y0 + (d < 0 ? Math.sin(a) * -d : 0); PT.a = a;
      return PT;
    };
  } else {
    path = (d) => {
      const a = h0 - kap * d;
      if (Math.abs(kap) < 1e-7) { PT.x = -d * Math.cos(h0); PT.y = -d * Math.sin(h0); } else { PT.x = -(Math.sin(h0) - Math.sin(a)) / kap; PT.y = -(-Math.cos(h0) + Math.cos(a)) / kap; }
      PT.a = a;
      return PT;
    };
  }

  // ---- spine: an S-curve while walking (shoulders and hips counter-swing), the tail whips after it with a lag
  const ph = (gait / STRIDE) * TAU, wk = P.walk * (1 - P.rear * 0.8), A = 6.4 * (P.flee ? 1.25 : 1) * wk, cph = Math.cos(ph);
  const breathe = 1 + 0.04 * Math.sin(t * 2.3) * (1 - P.walk) + P.swell * 0.14, idle = (1 - P.walk) * (1 - P.dazed * 0.6);
  for (let i = 0; i < NS; i++) {
    const u = i * DU, q = path(u * U);
    let lat;
    if (u < U_SH) lat = A * 0.5 * cph * (1 - u / U_SH);
    else if (u < U_HIP) lat = -A * cph * Math.sin((Math.PI * (u - U_SH)) / (U_HIP - U_SH));
    else {
      const r = clamp((u - U_HIP) / 22, 0, 1), f = (u - U_HIP) / (UMAX - U_HIP);
      lat = -(3 + 19 * f * (0.6 + 0.4 * f)) * r * Math.cos(ph - (u - U_HIP) * (TAU / 96)) * wk; // follow-through: each bit of tail trails the bit before
      lat += idle * r * Math.sin(t * 1.25 - u * 0.045) * (2.5 + 11 * f * f); // lazy idle curl
      lat += P.shake * r * Math.sin(t * 22 - u * 0.1) * 6 * f; // rattle on a hiss
      lat += P.swell * r * 10 * f * f; // the tail cocks to one side as it winds up
    }
    const nx = -Math.sin(q.a), ny = Math.cos(q.a);
    bx[i] = q.x + nx * lat * U; by[i] = q.y + ny * lat * U;
    let w = hwAt(u);
    if (u > U_SH - 8 && u < U_HIP + 8) w *= breathe;
    sw[i] = w * U;
  }
  const hipI = Math.round(U_HIP / DU), fore = 0.22 * P.crouch + 0.26 * Math.sin(Math.PI * clamp(P.rear, 0, 1)) * (1 - P.crouch * 0.5);
  for (let i = 0; i < NS; i++) {
    let X = bx[i], Y = by[i];
    if ((P.rear > 0 || P.crouch > 0) && i < hipI) {
      const f = (U_HIP - i * DU) / U_HIP, c = 1 - f * fore + 0.07 * P.rear * f;
      X = bx[hipI] + (X - bx[hipI]) * c; Y = by[hipI] + (Y - by[hipI]) * c;
      sw[i] *= 1 + 0.26 * P.rear * f + 0.08 * P.crouch * f;
    }
    sx[i] = X; sy[i] = Y;
  }
  for (let i = 0; i < NS; i++) {
    const a = Math.max(0, i - 1), b = Math.min(NS - 1, i + 1), tx = sx[a] - sx[b], ty = sy[a] - sy[b], l = Math.hypot(tx, ty) || 1;
    snx[i] = -ty / l; sny[i] = tx / l;
  }
  const lw = Math.max(0.9, 1.5 * U), I0 = Math.round(15 / DU), WM = 19.6 * U;

  // ---- dive (flee into a lava pit): everything past the pit's centre line is under the lava
  let hole = null;
  if (opts.dive !== undefined && opts.dive !== null) {
    const q = path(opts.dive);
    hole = { x: q.x, y: q.y, a: q.a, r: 21 * U * (opts.pit === undefined ? 1 : clamp(opts.pit, 0, 1.3)) }; // 0.8.20 opts.pit: the pool opens and shuts
    if (hole.r > 0.6) drawPit(ctx, hole, U, t, true);
    if (opts.pitFx) opts.pitFx(ctx, hole, U);
    ctx.save(); ctx.beginPath(); ctx.rect(-1e4, -1e4, 2e4, 2e4);
    const ca = Math.cos(hole.a), sa = Math.sin(hole.a), L = 1e4;
    ctx.moveTo(hole.x - sa * L, hole.y + ca * L); ctx.lineTo(hole.x - sa * L + ca * L, hole.y + ca * L + sa * L); ctx.lineTo(hole.x + sa * L + ca * L, hole.y - ca * L + sa * L); ctx.lineTo(hole.x + sa * L, hole.y - ca * L);
    ctx.closePath(); ctx.clip('evenodd');
  }

  const feet = LEGS.map((L) => footFor(L, gait, P, path, U, t));
  if (opts.out) opts.out.feet = feet.map((f) => ({ x: f.fx + x0, y: f.fy + y0, lift: f.lift }));

  // body outline scaled by k about the spine, pushed (ox, oy) in proportion to the local width
  const bodyPath = (k, ox, oy, X = sx, Y = sy) => {
    ctx.beginPath();
    for (let i = I0; i < NS; i++) { const m = sw[i] / WM; ctx.lineTo(X[i] + snx[i] * sw[i] * k + ox * m, Y[i] + sny[i] * sw[i] * k + oy * m); }
    for (let i = NS - 1; i >= I0; i--) { const m = sw[i] / WM; ctx.lineTo(X[i] - snx[i] * sw[i] * k + ox * m, Y[i] - sny[i] * sw[i] * k + oy * m); }
    ctx.closePath();
  };

  // ---- head frame
  const hc = spAt(U_HEAD), hb = spAt(U_HEAD + 12), hcx = hc.x, hcy = hc.y;
  let ha = Math.atan2(hcy - hb.y, hcx - hb.x) + (opts.aim || 0);
  ha += (Math.sin(t * 1.7) * 0.22 + 0.1 * Math.sin(t * 0.9 + 1)) * P.dazed;
  ha += Math.sin(t * 2.1 + 1) * 0.035 * idle; // an idle head is never quite still
  if (P.shake) ha += Math.sin(t * 31) * 0.05 * P.shake;
  const hs = (1.28 + 0.3 * P.rear) * U;
  const id = opts.id | 0, upness = -Math.sin(ha);
  let fu = faceUp[id] === undefined ? (upness >= 0 ? 1 : -1) : faceUp[id];
  if (upness > 0.3) fu = 1; else if (upness < -0.3) fu = -1;
  faceUp[id] = fu;

  // ---- contact shadow
  if (!opts.noShadow) {
    const so = 3.4 * U;
    ctx.fillStyle = `rgba(0,0,0,${0.3 - 0.08 * P.rear})`;
    bodyPath(1, so * 1.4, so * 1.9, bx, by); ctx.fill();
    ctx.beginPath(); ctx.ellipse(bx[3] + so * 1.2 + 5 * P.rear * U, by[3] + so * 1.7 + 7 * P.rear * U, 17 * hs, 19 * hs, ha, 0, TAU); ctx.fill();
  }

  // ---- legs under the body
  const upFront = P.rear > 0.35;
  drawLegs(ctx, upFront ? feet.filter((f) => !f.L.front) : feet, U, K, lw);

  // ---- body: heat halo, dark belly edge, lit back, flame blotches, wet highlight
  if (glow > 0.05) { bodyPath(1, 0, 0); ctx.strokeStyle = opts.frost ? `rgba(120,200,255,${0.2 * glow})` : `rgba(255,110,24,${0.16 * glow})`; ctx.lineWidth = lw + 6 * U; ctx.stroke(); }
  if (white > 0.02) { // white-hot: a wide hot halo (two strokes: no gradient on the cheap path)
    bodyPath(1, 0, 0); ctx.strokeStyle = `rgba(255,150,40,${0.22 * white})`; ctx.lineWidth = lw + 15 * U; ctx.stroke();
    ctx.strokeStyle = `rgba(255,236,160,${0.3 * white})`; ctx.lineWidth = lw + 7 * U; ctx.stroke();
  }
  bodyPath(1, 0, 0); ctx.fillStyle = rgb(K.lo); ctx.fill();
  ctx.save(); ctx.clip();
  bodyPath(0.84, LX * 3.2 * U, LY * 3.2 * U); ctx.fillStyle = rgb(K.base); ctx.fill();
  bodyPath(0.5, LX * 6.5 * U, LY * 6.5 * U); ctx.fillStyle = rgb(K.hi); ctx.fill();
  ctx.fillStyle = rgb(K.blot); ctx.beginPath();
  for (const [uc, vc, L, hv, mir] of BLOTS) {
    const pts = FLAME.map(([a, b]) => { const q = spInto(uc + a * L, Q), v = clamp(vc + b * hv * mir, -1.2, 1.2) * q.w; return [q.x + q.nx * v, q.y + q.ny * v]; });
    spline(ctx, pts, true, 0.5);
  }
  for (const [u, L] of BANDS) { // tail bands: chevrons that wrap the tail
    const a = spInto(u, Q), ax = a.x, ay = a.y, anx = a.nx, any = a.ny, aw = a.w, b = spInto(u + L, Q), tx = (b.x - ax) / L, ty = (b.y - ay) / L;
    ctx.moveTo(ax + anx * aw * 1.2 + tx * L * 0.5, ay + any * aw * 1.2 + ty * L * 0.5); ctx.lineTo(ax - tx * L * 0.25, ay - ty * L * 0.25); ctx.lineTo(ax - anx * aw * 1.2 + tx * L * 0.5, ay - any * aw * 1.2 + ty * L * 0.5);
    ctx.lineTo(b.x - b.nx * b.w * 1.2 + tx * L * 0.4, b.y - b.ny * b.w * 1.2 + ty * L * 0.4); ctx.lineTo(b.x - tx * L * 0.3, b.y - ty * L * 0.3); ctx.lineTo(b.x + b.nx * b.w * 1.2 + tx * L * 0.4, b.y + b.ny * b.w * 1.2 + ty * L * 0.4); ctx.closePath();
  }
  ctx.fill();
  // wet streak: broken highlights riding the lit side of the spine, crossing the blotches (gloss)
  ctx.strokeStyle = rgb(mixA(K.top, [255, 255, 255], 0.8), 0.92); ctx.lineWidth = 1.9 * U;
  for (const [a, b] of [[45, 55], [59, 61.5], [84, 93], [97, 99], [118, 126]]) {
    ctx.beginPath();
    for (let u = a; u <= b; u += 2) { const q = spInto(u, Q), o = q.w * 0.62; ctx.lineTo(q.x + LX * o, q.y + LY * o); }
    ctx.stroke();
  }
  ctx.restore();
  bodyPath(1, 0, 0); ctx.strokeStyle = rgb(K.line); ctx.lineWidth = lw; ctx.stroke();
  if (white > 0.05) spineFlames(ctx, U, t, white, opts);
  if (opts.fuse > 0 && opts.fuse < 1) fuseSpark(ctx, U, t, opts.fuse, opts);
  if (upFront) drawLegs(ctx, feet.filter((f) => f.L.front), U, K, lw);

  // ---- head
  if (P.dazed > 0.3) dizzyStars(ctx, hcx, hcy - 12 * U, 32 * U, 11 * U, t, { layer: 'back', size: 10 * U, fade: clamp((P.dazed - 0.3) / 0.4, 0, 1) });
  ctx.save();
  ctx.translate(hcx, hcy); ctx.rotate(ha); ctx.scale(hs * 1.1, hs * 1.1);
  drawHead(ctx, t, opts, P, K, cool, lw / (hs * 1.1), fu, ha, glow);
  ctx.restore();

  const ca = Math.cos(ha), sa = Math.sin(ha);
  if (opts.out) { // 0.8.20 where the tongue leaves the mouth: under the tip of the snout, on the head's own line (px, absolute)
    const d = (19.6 - 4.5 * clamp(P.mouth * (1 - 0.92 * P.swell), 0, 1)) * hs * 1.1;
    opts.out.mouth = { x: x0 + hcx + ca * d, y: y0 + hcy + sa * d, a: ha };
  }
  if (P.fire > 0.01) {
    const mx = hcx + ca * (16 + 6 * P.mouth) * hs, my = hcy + sa * (16 + 6 * P.mouth) * hs;
    const tip = drawJet(ctx, mx, my, ha, P.fire, U, t, opts.fireLen || 60, opts.frost);
    if (opts.out) opts.out.fire = { x: tip.x + x0, y: tip.y + y0 };
  }
  if (hole) { ctx.restore(); if (hole.r > 0.6) drawPit(ctx, hole, U, t, false, opts.dive > 0 && opts.dive < UMAX * U ? 1 : 0); }
  if (P.steam > 0.01) drawSteam(ctx, U, t, P.steam * (opts.steam !== undefined ? opts.steam : 1));
  if (P.dazed > 0.3) dizzyStars(ctx, hcx, hcy - 12 * U, 32 * U, 11 * U, t, { layer: 'front', size: 10 * U, fade: clamp((P.dazed - 0.3) / 0.4, 0, 1) });
}

// The head, in its own space: +x = snout, units of hs (about 1.3 U). 34 long, 37 wide; puffs to 46 wide on the wind-up.
function drawHead(ctx, t, opts, P, K, cool, lw, fu, ha, glow) {
  // 0.8.18 faces: opts.expr {k: 'greedy' | 'smug' | 'sulk' | 'miff', a: 0..1}, opts.shock 0..1 (a splat, a dousing), opts.cheek 0..1 (the spit's glowing cheeks)
  const X = opts.expr, xa = X ? clamp(X.a, 0, 1) : 0, greedy = X && X.k === 'greedy' ? xa : 0, smug = X && X.k === 'smug' ? xa : 0, sulk = X && X.k === 'sulk' ? xa : 0, miff = X && X.k === 'miff' ? xa : 0;
  const shock = Math.max(sstep((cool - 0.25) / 0.5) * (1 - sulk), clamp(opts.shock || 0, 0, 1)) * (1 - P.dazed), sq = P.swell; // a sulk replaces the cooled stare
  const m = clamp(P.mouth * (1 - 0.92 * sq), 0, 1); // the mouth clamps shut while the cheeks fill
  const lx = LX * Math.cos(ha) + LY * Math.sin(ha), ly = -LX * Math.sin(ha) + LY * Math.cos(ha); // the light, in head space
  const fx = 19 - 4.5 * m, ck = 18.5 + 6.5 * sq + 1.2 * m, line = rgb(K.line);
  const headPath = () => {
    ctx.beginPath();
    spline(ctx, [[-14, -9.5], [-9, -15.8 - 3 * sq], [-1, -ck], [8, -15.6 - 2.6 * sq], [fx - 3.2, -9.6], [fx, -3.6], [fx, 3.6], [fx - 3.2, 9.6], [8, 15.6 + 2.6 * sq], [-1, ck], [-9, 15.8 + 3 * sq], [-14, 9.5]], true, 0.5);
  };
  // ---- lower jaw, mouth and tongue (under the skull)
  const jx = 5.5 + 10.5 * m, jrx = 13.5 + 2.5 * m, jry = 14.6 + 0.8 * m;
  if (m > 0.03) {
    ctx.beginPath(); ctx.ellipse(jx, 0, jrx, jry, 0, 0, TAU);
    ctx.fillStyle = rgb(K.jaw); ctx.fill(); ctx.strokeStyle = line; ctx.lineWidth = lw; ctx.stroke();
    ctx.save();
    ctx.beginPath(); ctx.ellipse(jx - 0.6, 0, jrx - 2.4, jry - 2.6, 0, 0, TAU);
    const g = ctx.createRadialGradient(4, 0, 2, jx, 0, jrx);
    g.addColorStop(0, rgb(mixA(K.throat, opts.frost ? [190, 232, 255] : [255, 170, 60], 0.5 * P.fire + 0.35 * clamp(glow - 0.8, 0, 1)))); g.addColorStop(0.55, rgb(K.throat)); g.addColorStop(1, rgb(K.mouth));
    ctx.fillStyle = g; ctx.fill(); ctx.clip();
    // the tongue: fat, pink, it lashes on a hiss
    const tk = P.tongue * (1 - P.dazed), wag = Math.sin(t * 19) * 3.2 * tk, tl = jx + jrx - 7 + 1.5 * tk;
    if (P.fire < 0.5) {
      ctx.beginPath(); ctx.moveTo(4, 0); ctx.quadraticCurveTo((4 + tl) / 2, wag * 0.4, tl, wag);
      ctx.strokeStyle = rgb(mixA(K.tongue, K.mouth, 0.45)); ctx.lineWidth = 9.4; ctx.stroke();
      ctx.strokeStyle = rgb(K.tongue); ctx.lineWidth = 7.6; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(8, wag * 0.15); ctx.quadraticCurveTo((6 + tl) / 2, wag * 0.45, tl - 1, wag);
      ctx.strokeStyle = rgb(mixA(K.tongue, K.mouth, 0.35)); ctx.lineWidth = 0.9; ctx.stroke();
    }
    ctx.restore();
    // lower teeth: a row of blunt pegs along the front of the jaw
    ctx.fillStyle = rgb(K.tooth);
    for (let i = -2; i <= 2; i++) { const a = i * 0.36, X = jx + Math.cos(a) * (jrx - 2.6), Y = Math.sin(a) * (jry - 2.8); ctx.beginPath(); ctx.arc(X, Y, 1.25, 0, TAU); ctx.fill(); }
    // upper teeth: two fangs and their neighbours under the lip
    ctx.strokeStyle = line; ctx.lineWidth = lw * 0.6;
    for (const [ty, tl2] of [[-7.8, 2.6], [-3.4, 3.6], [3.4, 3.6], [7.8, 2.6]]) {
      const bx0 = fx - (Math.abs(ty) > 5 ? 2.6 : 0.6);
      ctx.beginPath(); ctx.moveTo(bx0 - 1, ty - 1.7); ctx.lineTo(bx0 + tl2 * Math.min(1, m * 2.5), ty); ctx.lineTo(bx0 - 1, ty + 1.7); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }
  // ---- skull: lit form, pale muzzle, a dark flame down the crown
  const cg = clamp(opts.cheek || 0, 0, 1);
  if (cg > 0.02) { // the spit: the head glows like a coal round the ember it holds
    const pu = opts.calm ? 1 : 0.9 + 0.1 * Math.sin(t * 17);
    if (opts.low) { ctx.beginPath(); ctx.arc(-2, 0, 27 * pu, 0, TAU); ctx.fillStyle = `rgba(255,150,40,${0.28 * cg})`; ctx.fill(); }
    else { const g = ctx.createRadialGradient(-2, 0, 8, -2, 0, 34 * pu); g.addColorStop(0, `rgba(255,190,70,${0.6 * cg})`); g.addColorStop(1, 'rgba(255,90,10,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(-2, 0, 34 * pu, 0, TAU); ctx.fill(); }
  }
  ctx.save();
  headPath(); ctx.fillStyle = rgb(K.lo); ctx.fill(); ctx.clip();
  ctx.save(); ctx.translate(lx * 2.2, ly * 2.2); headPath(); ctx.fillStyle = rgb(K.base); ctx.fill(); ctx.restore();
  ctx.beginPath(); ctx.ellipse(1 + lx * 6, ly * 7, 14, 12.5 + 2 * sq, 0, 0, TAU); ctx.fillStyle = rgb(K.hi); ctx.fill();
  ctx.beginPath(); ctx.ellipse(fx - 3, 0, 8.5, 12.5, 0, 0, TAU); ctx.fillStyle = rgb(K.jaw, 0.7); ctx.fill(); // muzzle
  if (sq > 0.05) for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(0.5, sd * (ck - 5.2), 6.5, 4.6, 0, 0, TAU); ctx.fillStyle = rgb(K.top, 0.85 * sq); ctx.fill(); } // stretched cheeks
  if (cg > 0.02) { // the spit: an ember glows through the puffed cheeks (behind the eyes, where they swell) and the throat
    ctx.beginPath(); ctx.ellipse(-5, 0, 11, 9, 0, 0, TAU); ctx.fillStyle = `rgba(255,140,30,${0.4 * cg})`; ctx.fill();
    for (const sd of [-1, 1]) {
      const pu = opts.calm ? 1 : 0.85 + 0.15 * Math.sin(t * 17 + sd);
      ctx.beginPath(); ctx.ellipse(-6.5, sd * (ck - 4.6), 8 * pu, 6 * pu, 0, 0, TAU); ctx.fillStyle = `rgba(255,120,20,${0.6 * cg})`; ctx.fill();
      ctx.beginPath(); ctx.ellipse(-6, sd * (ck - 4.8), 4.8 * pu, 3.4 * pu, 0, 0, TAU); ctx.fillStyle = `rgba(255,236,150,${0.95 * cg})`; ctx.fill();
    }
  }
  if (smug > 0.05) for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(-1, sd * 15.5, 4.2, 2.6, 0, 0, TAU); ctx.fillStyle = `rgba(255,130,90,${0.45 * smug})`; ctx.fill(); } // smug: a warm flush
  ctx.beginPath(); spline(ctx, [[-16, -7.2], [-8, -5.6], [-1, -3.4], [7.5, 0], [-1, 3.4], [-8, 5.6], [-16, 7.2]], true, 0.4); ctx.fillStyle = rgb(K.blot); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-11 + lx * 2.5, ly * 2.5); ctx.lineTo(-3 + lx * 2.5, ly * 2.5); ctx.strokeStyle = rgb(K.blotHi); ctx.lineWidth = 1.5; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(fx - 4.5 + lx * 2, ly * 4.5, 3.4, 1.5, Math.atan2(ly, lx) + Math.PI / 2, 0, TAU); ctx.fillStyle = rgb(mixA(K.top, [255, 255, 255], 0.6), 0.85); ctx.fill(); // wet snout
  ctx.restore();
  headPath(); ctx.strokeStyle = line; ctx.lineWidth = lw; ctx.stroke();
  ctx.fillStyle = rgb(K.line); for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(fx - 2.3, sd * 3, 0.75, 1.15, sd * 0.5, 0, TAU); ctx.fill(); }
  if (cg > 0.3 && !opts.calm) for (const sd of [-1, 1]) { // the spit: sparks and smoke curl out of the nostrils
    const f = ((t * 2.2 + (sd > 0 ? 0.5 : 0)) % 1 + 1) % 1, X2 = fx + 1 + f * 9, Y2 = sd * (3 + f * 3.5);
    ctx.fillStyle = `rgba(110,90,80,${0.55 * (1 - f) * cg})`; ctx.beginPath(); ctx.arc(X2 + 1.5, Y2 + sd * 1.2, 1.4 + 2.4 * f, 0, TAU); ctx.fill();
    ctx.fillStyle = `rgba(255,214,90,${(1 - f) * cg})`; ctx.beginPath(); ctx.arc(X2, Y2, 1.5 * (1 - f) + 0.4, 0, TAU); ctx.fill();
  }

  // ---- mouth, closed: smirk / pursed / shocked O
  ctx.strokeStyle = line;
  if (m <= 0.03) {
    if (shock > 0.4) {
      const r = 3.6 * shock;
      ctx.beginPath(); ctx.ellipse(fx - 7, 0, r * 0.9, r * 1.1, 0, 0, TAU); ctx.fillStyle = rgb(K.mouth); ctx.fill(); ctx.lineWidth = lw * 1.2; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(fx - 7.6, 0, r * 0.4, r * 0.6, 0, 0, TAU); ctx.fillStyle = rgb(K.tongue); ctx.fill();
    } else if (sq > 0.25) {
      ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(fx - 5.4, -4.4); ctx.quadraticCurveTo(fx - 2.6, -2.2, fx - 4.6, 0); ctx.quadraticCurveTo(fx - 2.6, 2.2, fx - 5.4, 4.4); ctx.stroke();
      ctx.lineWidth = 1; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.moveTo(fx - 8, sd * 6.4); ctx.lineTo(fx - 5.6, sd * 7.6); ctx.stroke(); }
    } else if (sulk > 0.3) { // the sulk: a pout, the lower lip pushed out, the corners dragged back
      const s1 = fu;
      ctx.strokeStyle = rgb(mixA(K.blot, K.line, 0.35)); ctx.lineWidth = 2; ctx.beginPath();
      ctx.moveTo(1.5, -s1 * 13); ctx.bezierCurveTo(7, -s1 * 12.5, fx - 6.5, -s1 * 6.5, fx - 3.4, 0); ctx.bezierCurveTo(fx - 6.5, s1 * 6.5, 7, s1 * 12.5, 1.5, s1 * 13); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(fx - 3.6, s1 * 1.2, 2.4, 3.6, 0, 0, TAU); ctx.fillStyle = rgb(mixA(K.tongue, K.lo, 0.5)); ctx.fill(); ctx.lineWidth = 1.2; ctx.stroke();
    } else if (miff > 0.3) { // miffed: a gritted grimace (a zigzag of teeth), two angry puffs from the nostrils
      ctx.lineWidth = 1.7; ctx.beginPath(); ctx.moveTo(fx - 6, -6.5);
      for (let i = 1; i <= 6; i++) ctx.lineTo(fx - 6 + (i % 2 ? 1.6 : 0), -6.5 + i * (13 / 6));
      ctx.stroke();
      if (!opts.calm) for (const sd of [-1, 1]) {
        const f = ((t * 1.4 + (sd > 0 ? 0.5 : 0)) % 1 + 1) % 1, X2 = fx + 2 + f * 9, Y2 = sd * (3 + f * 4), r = 1.6 + f * 2.6;
        ctx.fillStyle = `rgba(90,80,76,${0.7 * (1 - f) * miff})`; ctx.beginPath(); ctx.arc(X2, Y2, r, 0, TAU); ctx.arc(X2 + r * 0.7, Y2 + sd * r * 0.3, r * 0.7, 0, TAU); ctx.fill();
      }
    } else if (greedy > 0.3) { // greedy: a wide happy lip line and the tongue tip licking round the lips
      const s1 = fu, lk = opts.calm ? 0.5 : 0.5 + 0.5 * Math.sin(t * 7);
      ctx.strokeStyle = rgb(mixA(K.blot, K.line, 0.35)); ctx.lineWidth = 2; ctx.beginPath();
      ctx.moveTo(4, -s1 * 14.2); ctx.bezierCurveTo(10, -s1 * 13, fx - 3.8, -s1 * 7.5, fx - 3.6, 0); ctx.bezierCurveTo(fx - 3.8, s1 * 7.5, 10, s1 * 13, 4, s1 * 14.2); ctx.stroke();
      const ty = s1 * (-6 + 12 * lk), tx = fx - 2.2 + 2.5 * Math.sin(Math.PI * lk);
      ctx.beginPath(); ctx.moveTo(fx - 5, ty * 0.6); ctx.quadraticCurveTo(fx - 1, ty, tx + 1.5, ty);
      ctx.strokeStyle = line; ctx.lineWidth = 4.6 + 2 * lw; ctx.stroke(); ctx.strokeStyle = rgb(K.tongue); ctx.lineWidth = 4.6; ctx.stroke();
    } else {
      // the smirk: a lip line round the muzzle; one corner hooks back toward the eye, the other stays flat
      const s1 = fu, grin = 0.5 + 0.5 * Math.sin(t * 0.8 + (opts.id | 0)) * 0.3 + 2.2 * smug; // smug: the corner hooks further back
      ctx.strokeStyle = rgb(mixA(K.blot, K.line, 0.35)); ctx.lineWidth = 2; ctx.beginPath();
      ctx.moveTo(6.5, -s1 * 12.6);
      ctx.bezierCurveTo(11, -s1 * 11.6, fx - 4.6, -s1 * 7, fx - 4.4, 0);
      ctx.bezierCurveTo(fx - 4.6, s1 * 7.5, 10, s1 * 12.4, 3.5, s1 * 14.2);
      ctx.quadraticCurveTo(-0.5 - grin, s1 * 15, -2.2 - grin, s1 * 12);
      ctx.stroke();
      ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-2.6, s1 * 15.6); ctx.quadraticCurveTo(-0.4, s1 * 16.6, 1.6, s1 * 16); ctx.stroke(); // cheek crease
      if (P.dazed > 0.4) { // the tongue lolls out of the low corner
        ctx.beginPath(); ctx.moveTo(fx - 5, -s1 * 5); ctx.quadraticCurveTo(fx + 1, -s1 * 7, fx + 3.5 + Math.sin(t * 3) * 0.6, -s1 * 4.5);
        ctx.strokeStyle = line; ctx.lineWidth = 5.4 + 2 * lw; ctx.stroke(); ctx.strokeStyle = rgb(K.tongue); ctx.lineWidth = 5.4; ctx.stroke(); ctx.strokeStyle = line;
      }
    }
    // 0.8.20 the tongue is home: its tip sweeps once round the lips (opts.lick 0..1; the greedy face's own lick, one pass)
    const lk1 = clamp(opts.lick || 0, 0, 1);
    if (lk1 > 0 && lk1 < 1 && greedy <= 0.3 && shock <= 0.4 && sq <= 0.25 && P.dazed <= 0.4) {
      const s1 = fu, ty = s1 * (-7 + 14 * sstep(lk1)), tx = fx - 2.2 + 2.8 * Math.sin(Math.PI * lk1);
      ctx.beginPath(); ctx.moveTo(fx - 5, ty * 0.6); ctx.quadraticCurveTo(fx - 1, ty, tx + 1.5, ty);
      ctx.strokeStyle = line; ctx.lineWidth = 4.6 + 2 * lw; ctx.stroke(); ctx.strokeStyle = rgb(K.tongue); ctx.lineWidth = 4.6; ctx.stroke(); ctx.strokeStyle = line;
    }
  }

  // ---- eyes: big, set wide on top of the head, under heavy lids that do the acting
  const blink = opts.blink !== undefined ? opts.blink : blinkAt(t, (opts.id | 0) + 1);
  const look = opts.look || { x: 0.6, y: 0 };
  for (const sd of [-1, 1]) {
    const r = 7.1 + 0.7 * sq + 0.8 * shock, ex = 3, ey = sd * (11.6 + 1.6 * sq);
    const hi = sd === fu ? 1 : 0; // the smirk side keeps one brow cocked
    let lid = 0.36 - 0.06 * P.walk + 0.08 * P.angry - 0.2 * sq + (hi ? -0.1 : 0.05) * (1 - P.angry) * (1 - sq);
    lid = lerp(lid, 0.02, greedy); lid = lerp(lid, 0.5, smug); lid = lerp(lid, sd === fu ? 0.64 : 0.56, sulk); lid = lerp(lid, 0.46, miff);
    lid = lerp(lid, 0.02, shock); lid = lerp(lid, sd === fu ? 0.62 : 0.4, P.dazed); lid = Math.max(lid, blink);
    let th = lerp(lerp(0.22, 0.62, P.angry), -0.3, shock) * (1 - P.dazed);
    th = lerp(th, 0.04, smug); th = lerp(th, -0.34, sulk); th = lerp(th, 0.74, miff);
    const lk = sulk > 0.05 ? { x: lerp(look.x, -0.55, sulk), y: lerp(look.y, -sd * 0.15 + 0.55, sulk) } : look; // the sulk looks down and away
    lidEye(ctx, ex, ey, r, sd, { K, lx, ly, lw, lid, th, t, look: lk, spin: P.dazed > 0.5, pr: r * lerp(0.6, 0.3, shock) * (1 - 0.12 * P.angry) * (1 + 0.1 * sq) * (1 + 0.32 * greedy) * (1 - 0.2 * miff), heavy: Math.max(P.angry, miff), glint: greedy });
  }
}
// One heavy-lidded eye, in head space (+x = snout; sd = which side of the head). o: K palette, lx/ly light, lw, lid 0..1 (how far the
// lid comes down from the back of the eye), th lid slant, pr pupil radius, look {x, y}, spin (dazed spiral), heavy 0..1 (brow weight),
// slit (optional: the pupil is a slit at this angle). Shared with the salamander's cousins (cousins.js).
export function lidEye(ctx, ex, ey, r, sd, o) {
  const { K, lx, ly, lw, lid, th, t, look, pr } = o;
  ctx.beginPath(); ctx.arc(ex, ey, r + 0.95, 0, TAU); ctx.fillStyle = rgb(mixA(K.blot, K.line, 0.4)); ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.arc(ex, ey, r, 0, TAU); ctx.fillStyle = rgb(K.eye); ctx.fill(); ctx.clip();
  ctx.beginPath(); ctx.arc(ex + lx * 2.2, ey + ly * 2.2, r, 0, TAU); ctx.rect(ex - 20, ey - 20, 40, 40); ctx.fillStyle = rgb(K.eyeLo); ctx.fill('evenodd'); // the ball's shaded side
  if (o.spin) {
    ctx.strokeStyle = rgb(K.pupil); ctx.lineWidth = 1.25; ctx.beginPath();
    for (let i = 0; i <= 26; i++) { const a = i * 0.48 + t * 5 * sd, rr = r * 0.09 + (i / 26) * r * 0.66; ctx.lineTo(ex + 0.6 + Math.cos(a) * rr, ey + Math.sin(a) * rr); }
    ctx.stroke();
  } else {
    const px = ex + 0.8 + clamp(look.x, -1, 1) * (r - pr) * 0.75, py = ey - sd * 0.9 + clamp(look.y, -1, 1) * (r - pr) * 0.8; // a touch cross-eyed: funnier
    ctx.beginPath();
    if (o.slit !== undefined) ctx.ellipse(px, py, pr * 0.42, pr * 1.25, o.slit, 0, TAU); else ctx.arc(px, py, pr, 0, TAU);
    ctx.fillStyle = rgb(K.pupil); ctx.fill();
    ctx.beginPath(); ctx.arc(px + lx * pr * 0.42, py + ly * pr * 0.42, pr * 0.3, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill();
    if (o.glint > 0.05) { ctx.globalAlpha = o.glint; ctx.beginPath(); ctx.arc(px - lx * pr * 0.38, py - ly * pr * 0.38, pr * 0.16, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; } // 0.8.18 greedy: a second glint
  }
  // the lid: covers the back of the eye up to a slanted edge (the brow line)
  const dx = Math.cos(th), dy = sd * Math.sin(th), h = -r + 2 * r * lid, cxl = ex + dx * h, cyl = ey + dy * h;
  if (lid > 0.01) {
    ctx.beginPath(); ctx.moveTo(cxl - dy * 30, cyl + dx * 30); ctx.lineTo(cxl + dy * 30, cyl - dx * 30); ctx.lineTo(cxl + dy * 30 - dx * 40, cyl - dx * 30 - dy * 40); ctx.lineTo(cxl - dy * 30 - dx * 40, cyl + dx * 30 - dy * 40); ctx.closePath();
    ctx.fillStyle = rgb(K.lid); ctx.fill();
    ctx.beginPath(); ctx.moveTo(cxl - dy * 30 - dx * 1.6, cyl + dx * 30 - dy * 1.6); ctx.lineTo(cxl + dy * 30 - dx * 1.6, cyl - dx * 30 - dy * 1.6); ctx.strokeStyle = rgb(K.hi); ctx.lineWidth = 1.1; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cxl - dy * 30, cyl + dx * 30); ctx.lineTo(cxl + dy * 30, cyl - dx * 30); ctx.strokeStyle = rgb(mixA(K.blot, K.line, 0.3)); ctx.lineWidth = 1.7 + 0.8 * (o.heavy || 0); ctx.stroke();
    if (lid > 0.8) { ctx.beginPath(); ctx.moveTo(ex - 1, ey - r); ctx.quadraticCurveTo(ex + r * 1.1, ey, ex - 1, ey + r); ctx.lineWidth = 1.6; ctx.stroke(); } // shut: the lash line
  }
  ctx.restore();
  ctx.beginPath(); ctx.arc(ex, ey, r, 0, TAU); ctx.strokeStyle = rgb(mixA(K.blot, K.line, 0.4)); ctx.lineWidth = lw * 0.9; ctx.stroke();
}

// ---------- red-hot sections and the breath's target mark
export function drawSalHeat(ctx, sim, k, t, calm = false) {
  if (!sim.sals || !sim.sals.length) return;
  drawPools(ctx, sim, t, calm); // 0.8.18 ember pools on the floors
  // the target: a dashed ember arc on the wall that grows hotter through the telegraph
  for (const C of sim.sals) {
    const warn = C.ph === 'warn' ? clamp(1 - C.t / C.dur, 0, 1) : C.ph === 'fire' ? 1 : -1;
    if (warn < 0) continue;
    const T = sim.salTarget(C), ring = sim.rings[T.ri], half = (sim.salHotLen ? sim.salHotLen(C) : SAL.hotLen * C.size) / (2 * ring.r), pulse = 0.5 + 0.5 * Math.sin(t * (10 + 14 * warn));
    ctx.save();
    ctx.lineCap = 'round';
    const fr = C.kind === 'frost';
    ctx.strokeStyle = fr ? `rgba(110,190,255,${0.25 + 0.35 * warn * pulse})` : `rgba(255,110,30,${0.25 + 0.35 * warn * pulse})`;
    ctx.lineWidth = RING_TH * (1.6 + 0.8 * warn);
    ctx.beginPath(); ctx.arc(0, 0, ring.r, T.a - half, T.a + half); ctx.stroke();
    ctx.setLineDash([0.12, 0.09]);
    ctx.lineDashOffset = -t * 0.6;
    ctx.strokeStyle = fr ? `rgba(${200 - 60 * warn},236,255,${0.65 + 0.35 * warn})` : `rgba(255,${200 - 80 * warn},80,${0.65 + 0.35 * warn})`;
    ctx.lineWidth = 0.045;
    for (const dr of [-1, 1]) { ctx.beginPath(); ctx.arc(0, 0, ring.r + dr * (RING_TH / 2 + 0.05), T.a - half, T.a + half); ctx.stroke(); }
    ctx.restore();
  }
  // hot sections: a glowing arc over the ring (runs of hot segments), brightest just after the breath
  for (const ring of sim.rings) {
    const ra = ring.body.getAngle();
    let run = null;
    const runs = [];
    for (const sg of ring.segs) {
      if (sg.hot > 0 && sg.alive) {
        if (run && Math.abs(run.a1 - sg.a0) < 1e-4 && run.k === sg.hotK) { run.a1 = sg.a1; run.h = Math.max(run.h, sg.hot); }
        else runs.push((run = { a0: sg.a0, a1: sg.a1, h: sg.hot, k: sg.hotK }));
      } else run = null;
    }
    for (const R of runs) {
      const f = Math.min(1, R.h / 0.9), fresh = clamp((R.h - (SAL.hotT - 0.4)) / 0.4, 0, 1), a0 = ra + R.a0, a1 = ra + R.a1;
      ctx.save();
      ctx.lineCap = 'butt';
      ctx.strokeStyle = `rgba(255,60,10,${0.35 * f})`;
      ctx.lineWidth = RING_TH * 2.4;
      ctx.beginPath(); ctx.arc(0, 0, ring.r, a0, a1); ctx.stroke();
      ctx.strokeStyle = `rgba(255,${110 + 50 * Math.sin(t * 9 + R.k)},30,${0.95 * f})`;
      ctx.lineWidth = RING_TH * 1.05;
      ctx.beginPath(); ctx.arc(0, 0, ring.r, a0, a1); ctx.stroke();
      ctx.strokeStyle = `rgba(255,240,170,${(0.55 + 0.45 * fresh) * f})`;
      ctx.lineWidth = RING_TH * 0.32;
      const m = (a1 - a0) * 0.12;
      ctx.beginPath(); ctx.arc(0, 0, ring.r, a0 + m, a1 - m); ctx.stroke();
      // rising embers
      const n = Math.max(2, Math.round(((a1 - a0) * ring.r) / 0.25));
      ctx.fillStyle = `rgba(255,190,80,${0.8 * f})`;
      for (let i = 0; i < n; i++) {
        const u = (t * 0.9 + i * 0.37 + R.k * 0.13) % 1, a = a0 + ((i + 0.5) / n) * (a1 - a0), rr = ring.r + (i % 2 ? 1 : -1) * (RING_TH / 2 + 0.05 + 0.3 * u);
        ctx.beginPath(); ctx.arc(rr * Math.cos(a), rr * Math.sin(a), 0.035 * (1 - u) + 0.01, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
  }
}

// ---------- the creatures
export const salAnim = new Map(); // id -> per-creature render state (pose blender, eased looks, last feet); reset with a new sim
const ANIM = salAnim;
function pathOf(C, k) {
  // the trail in px (y down), lightly smoothed so corners at a gap read as a bend
  let P = C.pts.map((q) => ({ x: q.x * k, y: -q.y * k }));
  for (let pass = 0; pass < 2; pass++) {
    const Q = P.slice();
    for (let i = 2; i < P.length - 1; i++) Q[i] = { x: (P[i - 1].x + 2 * P[i].x + P[i + 1].x) / 4, y: (P[i - 1].y + 2 * P[i].y + P[i + 1].y) / 4 };
    P = Q;
  }
  const n = P.length, A = new Float64Array(n);
  for (let i = 1; i < n; i++) A[i] = A[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y);
  const at = (d) => {
    if (d <= 0) { const dx = P[0].x - P[1].x, dy = P[0].y - P[1].y, l = Math.hypot(dx, dy) || 1; return { x: P[0].x - (dx / l) * d, y: P[0].y - (dy / l) * d }; }
    if (d >= A[n - 1]) { const dx = P[n - 1].x - P[n - 2].x, dy = P[n - 1].y - P[n - 2].y, l = Math.hypot(dx, dy) || 1, e = d - A[n - 1]; return { x: P[n - 1].x + (dx / l) * e, y: P[n - 1].y + (dy / l) * e }; }
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (A[m] <= d) lo = m; else hi = m; }
    const f = (d - A[lo]) / (A[hi] - A[lo] || 1);
    return { x: P[lo].x + (P[hi].x - P[lo].x) * f, y: P[lo].y + (P[hi].y - P[lo].y) * f };
  };
  return { P, at };
}

// pose for the sim phase: { pose, p, ... }
function poseOf(C) {
  const sa = strikeActOf(C);
  if (sa === 'dazed' || sa === 'ouch') return { pose: 'dazed' };
  if (sa === 'angry' || sa === 'strain') return { pose: 'hiss', p: 0.6 };
  const u = C.dur > 0 ? clamp(1 - C.t / C.dur, 0, 1) : 1;
  switch (C.ph) {
    case 'walk': case 'brake': case 'retreat': case 'turn': return { pose: 'walk' };
    case 'warn': return { pose: 'breath', p: 0.42 * u, aimAt: 'target' };
    case 'fire': return { pose: 'breath', p: 0.42 + 0.44 * u, aimAt: 'target' };
    case 'settle': return { pose: 'breath', p: 0.86 + 0.14 * u, aimAt: 'target' };
    case 'hiss': return { pose: 'hiss', p: 0.15 + 0.6 * u };
    case 'rest': return { pose: C.cool > 0 ? 'cool' : 'idle' };
    case 'daze': return { pose: 'dazed' };
    case 'dive': return { pose: 'flee' };
    case 'grin': return { pose: 'idle', grin: 1 };
    case 'in': return { pose: 'idle' };
    case 'coil': return { pose: 'bite', p: 0.8 * u, aimAt: 'egg' }; // (0.8.14) the bite: coil, eyes on the egg
    // 0.8.19 the tongue: crouch low, throat glowing, eyes locked (lash); jaws wide as it flies (fling); braced, pulling (reel)
    case 'lash': return u < 0.55 ? { pose: 'hiss', p: 0.35 + 0.65 * sstep(u / 0.55), aimAt: 'lash', throat: sstep(u) } : { pose: 'bite', p: 0.3 + 0.5 * sstep((u - 0.55) / 0.45), aimAt: 'lash', throat: 1 }; // 0.8.19 the wind-up: he rears back, throat swelling, then the jaws open on the egg
    case 'fling': return { pose: 'bite', p: 0.9, aimAt: 'lash' };
    case 'reel': return { pose: 'bite', p: 0.75, aimAt: 'lash', pull: 1 };
    case 'strain': return { pose: 'hiss', p: 0.6, aimAt: 'lash', pull: 1, shake: 1 };
    case 'stalk': return { pose: 'walk', aimAt: 'prey', low: 1 };
    // 0.8.19 the dive and the boss's roar at the volcano
    case 'sink': case 'under': case 'bubble': return { pose: 'flee' };
    case 'rise': return { pose: 'hiss', p: 0.3 + 0.4 * (1 - u), aimAt: 'prey' };
    case 'roar': return { pose: 'breath', p: 0.3 + 0.12 * sstep(u / 0.4), aimAt: 'volcano', roar: 1 };
    // 0.8.18 the ember spit: rear, the cheeks fill and glow, the fuse burns up its back; then a pop of the jaws
    case 'spitWarn': return { pose: 'breath', p: 0.39 * sstep(Math.min(1, u * 1.25)), aimAt: 'spit', fuse: u, cheek: sstep(u / 0.4) };
    case 'spit': { const el = C.dur - C.t; return el < 0.16 ? { pose: 'breath', p: 0.5, aimAt: 'spit', pop: 1 - el / 0.16 } : { pose: 'idle', aimAt: 'spit' }; }
    // fire-up: snatch the orb, then gulp it down (cheeks bulging), then the flare
    case 'gulp': return u < 0.3 ? { pose: 'bite', p: 0.55 + 1.5 * u, aimAt: 'orb' } : { pose: 'chew', p: (u - 0.3) / 0.7 };
    case 'chew': { const el = C.dur - C.t; return el < 0.2 ? { pose: 'bite', p: 0.8 + 0.2 * (el / 0.2) } : { pose: 'chew', p: clamp((el - 0.2) / 1.1, 0, 1) }; }
    case 'miss': { const el = C.dur - C.t; return el < 0.2 ? { pose: 'bite', p: 0.8 + 0.2 * (el / 0.2) } : { pose: 'idle', miss: 1 }; }
    case 'face': { // fire against frost: square up, breathe at each other, reel in the steam
      const el = C.dur - C.t;
      if (el < FACE.jet) return { pose: 'hiss', p: 0.12 + 0.6 * (el / FACE.jet), aimAt: 'face' };
      if (el < FACE.burst) return { pose: 'breath', p: 0.36 + 0.44 * ((el - FACE.jet) / (FACE.burst - FACE.jet)), aimAt: 'face' };
      return { pose: 'dazed' };
    }
    case 'rival': {
      const el = C.dur - C.t;
      if (el < 1.3) return { pose: 'hiss', p: 0.12 + 0.6 * (el / 1.3), aimAt: 'snake' };
      if (el < 2.3) return { pose: 'breath', p: 0.3 + 0.55 * ((el - 1.3) / 1.0), aimAt: 'snake', puff: 1 };
      return { pose: 'hiss', p: 0.55 + 0.45 * ((el - 2.3) / 0.7), aimAt: 'snake' };
    }
  }
  return { pose: 'idle' };
}

// 0.8.19 the tongue reads over everything in play (the owner could not see it under the pickup labels): drawn with the
// creatures, and once more, at the same place, after the labels (drawSalTop, from main.js's popup pass)
const TOP = [];
function topTongue(ctx, after, S) {
  after.push(() => { try { drawTongue(ctx, S); } catch (e) { /* art never breaks the frame */ } TOP.push({ T: ctx.getTransform(), S }); });
}
export function drawSalTop(ctx) {
  for (const q of TOP) { ctx.save(); ctx.setTransform(q.T); try { drawTongue(ctx, q.S); } catch (e) { /* art never breaks the frame */ } ctx.restore(); }
  TOP.length = 0;
}
export function drawSalamanders(ctx, sim, t, k, calm = false) {
  TOP.length = 0;
  const after = [], low = PERF.low;
  for (const C of sim.sals || []) {
    if (C.sp === 'gecko') { drawGecko15(ctx, sim, k, t, false); continue; } // Baron von Brr (render/gecko15.js)
    if (C.sp === 'thornback') { drawThorn20(ctx, sim, C, k, t, calm); continue; } // L20 (render/crystal20.js)
    if (C.sp === 'chameleon') { drawCham26(ctx, sim, C, k, t, calm); continue; } // L26: Sly the orb thief (render/cham26.js)
    if (C.ph === 'wait' || C.ph === 'gone' || C.pts.length < 3) continue;
    if (C.ph === 'under' || C.ph === 'bubble') { // 0.8.20 in the lava: the pool he left shuts, a glow runs to the pool he will leave by, and that one opens and bubbles through the whole tell
      const R0 = ANIM.get(C.id), u = C.dur > 0 ? clamp(1 - C.t / C.dur, 0, 1) : 1, s0 = SAL.svl * C.size * k;
      const el = C.ph === 'under' ? DIVE.under * u : DIVE.under + C.dur * u; // s since he went under
      after.push(() => pxSpace(ctx, 0, 0, k, () => drawDiveUnder(ctx, sim, C, R0 && R0.sim === sim ? R0.dvIn : null, s0, el, C.ph === 'bubble' ? u : -1, t, k, calm, low)));
      continue;
    }
    let R = ANIM.get(C.id);
    const fresh = !R || R.sim !== sim || t < R.t - 0.5;
    if (fresh) { R = { sim, A: crawlerAnim(), t, cool: C.cool > 0 ? 1 : 0, lookX: 1, lookY: 0, aim: 0, out: {} }; ANIM.set(C.id, R); }
    const dt = clamp(t - R.t, 0, 0.1);
    R.t = t;
    const W = poseOf(C);
    // daze: frozen (a frost nova, a frost boss) holds the pose it was caught in, mid-stride; anything else is a stun (lightning also zaps first)
    const st = statusClock(sim, 'c' + C.id, C.ph === 'daze' ? (C.dk === 'frost' ? { k: 'ice', left: C.t } : { k: 'stun', zap: C.dk === 'bolt', left: C.t }) : C.ph === 'face' && C.dur - C.t >= FACE.burst ? { k: 'stun', left: C.t } : null, t);
    const frozen = st && st.k === 'ice';
    if (fresh) for (let i = 0; i < 12; i++) R.A.update(0.1, { pose: W.pose, p: W.p, speed: 0 }); // no blend-in on the first frame
    else if (!frozen) R.A.update(dt, { pose: W.pose, p: W.p, speed: 0 });
    const B = R.A.st.B;
    const coolT = C.cool > 0.8 ? 1 : C.cool / 0.8;
    R.cool += (coolT - R.cool) * Math.min(1, dt * 4);
    const { P, at } = pathOf(C, k);
    const s = SAL.svl * C.size * k, U = s / 100;
    // aim the head (and the jet) at the target: the breath's spot on the wall, or the rival snake's head
    let aim = 0, fireLen = 44, tgt = null;
    if (W.aimAt === 'target') { const T = sim.salTarget(C); tgt = { x: T.x * k, y: -T.y * k }; }
    else if (W.aimAt === 'egg') { const e = sim.eggs.find((x) => x.id === C.bj && x.alive && !x.saved); if (e) { const q = e.body.getPosition(); tgt = { x: q.x * k, y: -q.y * k }; } }
    else if (W.aimAt === 'face') { const O = sim.sals.find((x) => x.id === C.fid); if (O && O.pts.length) { const a = C.pts[0], b = O.pts[0]; tgt = { x: (a.x + b.x) / 2 * k, y: -(a.y + b.y) / 2 * k }; } }
    else if (W.aimAt === 'snake') { const S = sim.snakes.find((x) => x.id === C.rid) || sim.snakes.find((x) => x.rivalId === C.id && x.rival > 0); if (S && S.pts.length) tgt = { x: S.pts[0].x * k, y: -S.pts[0].y * k }; }
    else if (W.aimAt === 'spit') tgt = { x: C.sx * k, y: -C.sy * k }; // 0.8.18 the ember spit: eyes and snout on where it will land
    else if (W.aimAt === 'lash' || W.aimAt === 'prey') { const e = sim.eggs.find((x) => x.id === (W.aimAt === 'lash' ? C.lj : C.ht) && x.alive && !x.saved); if (e) { const q = e.body.getPosition(); tgt = { x: q.x * k, y: -q.y * k }; } } // 0.8.19 eyes on its egg
    else if (W.aimAt === 'volcano') { const V = sim.volcXY || (sim.volcOrigin && sim.volcOrigin()); if (V) tgt = { x: V.x * k, y: -V.y * k }; } // 0.8.19 the boss roars at the mountain
    if (C.og && sim.salOrbWant) { const O = sim.salOrbWant(C); if (O) R.orb = { x: O.o.x * k, y: -O.o.y * k }; } // greedy: eyes on the flame orb
    if (!tgt && (C.og || W.aimAt === 'orb') && R.orb) tgt = R.orb;
    // the brain's alert: the head snaps round to the egg it just noticed (the "!" is drawn after, over every crawler)
    const al = C.alT > 0 && !tgt ? alertEgg(sim, C) : null;
    if (al) tgt = { x: al.x * k, y: -al.y * k };
    if (tgt) {
      const hip = at(82 * U), hd = at(13 * U), hb = at(25 * U);
      const fore = 0.22 * B.crouch + 0.26 * Math.sin(Math.PI * clamp(B.rear, 0, 1)) * (1 - B.crouch * 0.5), f = (82 - 13) / 82, c = 1 - f * fore + 0.07 * B.rear * f;
      const hc = { x: hip.x + (hd.x - hip.x) * c, y: hip.y + (hd.y - hip.y) * c };
      const base = Math.atan2(hd.y - hb.y, hd.x - hb.x), want = Math.atan2(tgt.y - hc.y, tgt.x - hc.x);
      aim = clamp(wrapA(want - base), W.aimAt === 'spit' ? -1.4 : -1.15, W.aimAt === 'spit' ? 1.4 : 1.15);
      const ha = base + aim, hs = (1.28 + 0.3 * B.rear) * U, m = (16 + 6 * B.mouth) * hs;
      fireLen = clamp(Math.hypot(tgt.x - (hc.x + Math.cos(ha) * m), tgt.y - (hc.y + Math.sin(ha) * m)) / U, 12, 90);
      if (W.puff) fireLen = Math.min(fireLen * 0.55, 26);
    }
    R.aim += (aim - R.aim) * Math.min(1, dt * (al ? 22 : 10));
    // eyes: toward the target, else ahead
    const lx = tgt ? 1 : 0.85, ly = tgt ? clamp(R.aim, -1, 1) : 0.15 * Math.sin(t * 0.7 + C.id);
    R.lookX += (lx - R.lookX) * Math.min(1, dt * 6); R.lookY += (ly - R.lookY) * Math.min(1, dt * 6);
    const glow = clamp(0.72 + 0.28 * (C.charge || 0) + (C.ph === 'walk' && C.next < 1.2 ? 0.15 * (1 - C.next / 1.2) : 0), 0, 1);
    const du = C.dur > 0 ? clamp(1 - C.t / C.dur, 0, 1) : 1, dg = DIVE.glow / DIVE.sink;
    const alpha = C.ph === 'in' ? sstep(1 - C.t / C.dur) : C.ph === 'sink' ? (calm ? 1 - sstep((du - dg) / (1 - dg)) : 1) : C.ph === 'rise' ? (calm ? sstep(du / 0.7) : clamp(du / 0.07, 0, 1)) : 1; // 0.8.19 into the lava and out (0.8.20: acted; Calm keeps the fade)
    const o = {
      ...R.A.opts(), gait: C.odo * k, trail: at, id: 50 + C.id, glow, cool: R.cool, aim: R.aim, fireLen, look: { x: R.lookX, y: R.lookY }, out: R.out, frost: C.kind === 'frost',
    };
    if (W.miss) o.blend = { ...o.blend, angry: 1, mouth: Math.max(o.blend.mouth, 0.15) }; // it snapped at air: a sour look
    // ---- 0.8.18 the powers' looks: white-hot (eased in fast, out slowly; doused: out at once), the spit's fuse and cheeks,
    // the faces (greedy at a flame orb, smug while white-hot, shocked then miffed when the ember splats, shocked then sulky when doused)
    const wantW = C.wh > 0 ? 1 : 0;
    if (R.white === undefined) R.white = wantW;
    R.white = calm ? wantW : R.white + (wantW - R.white) * Math.min(1, dt * (wantW > R.white ? 7 : C.cool > 0 ? 10 : 2.5));
    if (C.wh > 0 && !R.whOn) { R.whOn = 1; R.flareT = t; } else if (C.wh <= 0) R.whOn = 0;
    if (C.sulk > 0 && !R.sulkOn) { R.sulkOn = 1; R.puffT = t; } else if (C.sulk <= 0) R.sulkOn = 0;
    let ek = '', shock = 0;
    if (C.sulk > 0) { ek = 'sulk'; shock = 1 - sstep((FIRE.sulk - C.sulk) / 0.4); }
    else if (C.miff > 0) { ek = 'miff'; shock = 1 - sstep((SPIT.miff - C.miff) / 0.32); }
    else if (C.og || C.ph === 'gulp') ek = 'greedy';
    else if (C.wh > 0) ek = 'smug';
    if (R.ek === undefined) { R.ek = ek; R.ea = ek ? 1 : 0; }
    if (calm) { R.ek = ek; R.ea = ek ? 1 : 0; }
    else if (ek !== R.ek) { R.ea = Math.max(0, R.ea - dt * 8); if (R.ea <= 0.01) R.ek = ek; }
    else R.ea += ((ek ? 1 : 0) - R.ea) * Math.min(1, dt * 10);
    o.white = R.white; o.calm = calm; o.low = low;
    if (R.ek && R.ea > 0.01) o.expr = { k: R.ek, a: R.ea };
    if (shock > 0) o.shock = shock;
    if (W.fuse !== undefined) { o.fuse = W.fuse; o.cheek = W.cheek; o.glow = Math.max(o.glow, 0.8 + 0.2 * W.cheek); }
    if (W.pop !== undefined || W.fuse !== undefined || C.ph === 'spit') o.blend = { ...o.blend, fire: 0, mouth: Math.max(W.pop ? 0.95 * W.pop : 0, W.fuse !== undefined ? 0 : o.blend.mouth * 0.5) };
    if (W.grin) { o.mouth = 0.32; }
    if (al) { // startled: it rears a little, the cheeks flare and the brows drop, then it settles back into the walk
      const u = 1 - C.alT / BRAIN.alert, f = Math.sin(Math.PI * clamp(u / 0.85, 0, 1));
      o.blend = { ...o.blend, rear: Math.max(o.blend.rear, 0.3 * f), swell: Math.max(o.blend.swell, 0.8 * f), angry: Math.max(o.blend.angry, f), mouth: Math.max(o.blend.mouth, 0.25 * f) };
    }
    if (C.ph === 'dive') o.dive = (C.odo - C.hole) * k;
    // 0.8.19: the lash's throat glow (the old spit's cheeks), a strain's shudder, the roar's open jaws
    if (W.throat !== undefined) { o.cheek = W.throat; o.glow = Math.max(o.glow, 0.8 + 0.2 * W.throat); }
    if (W.roar) o.blend = { ...o.blend, mouth: 0.85 + 0.1 * Math.sin(t * 9), angry: 1 };
    if (W.pull) o.blend = { ...o.blend, angry: 1, mouth: Math.max(o.blend.mouth, 0.55) };
    if (W.low) o.blend = { ...o.blend, crouch: Math.max(o.blend.crouch || 0, 0.45), angry: Math.max(o.blend.angry || 0, 0.6) };
    if (C.ph === 'in') { // it climbs out of a lava pool
      const h = P[0];
      pxSpace(ctx, 0, 0, k, () => {
        const g = ctx.createRadialGradient(h.x, h.y, 0, h.x, h.y, 0.9 * s);
        g.addColorStop(0, `rgba(255,200,80,${0.9 * (1 - alpha * 0.6)})`); g.addColorStop(0.5, `rgba(255,90,20,${0.6 * (1 - alpha * 0.5)})`); g.addColorStop(1, 'rgba(120,20,0,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(h.x, h.y, 0.9 * s, 0, TAU); ctx.fill();
      });
    }
    // ---- 0.8.20 the tongue's turn this frame (what it is doing, how it comes home), and what his face does about it
    const TL = lashStep(sim, C, R, t);
    if (TL.ph === 'fling') o.blend = { ...o.blend, mouth: 0.92 };
    else if (TL.ph === 'back' && TL.b.kind !== 'slurp') o.blend = { ...o.blend, mouth: Math.max(o.blend.mouth || 0, 0.62) };
    if (C.ph === 'reel' && !calm) o.gait += (-0.05 * C.ls + 0.012 * Math.sin(t * 37)) * s; // he braces: the feet dig in, slide and scrabble
    if (R.smackT !== undefined && t >= R.smackT && t - R.smackT < 0.34) { const g = (t - R.smackT) / 0.34; o.shock = Math.max(o.shock || 0, 1 - g); if (g < 0.45) o.blink = 1; } // his own tongue in the face: eyes shut, then wide
    if (R.lickT !== undefined && t >= R.lickT && t - R.lickT < 0.36 && C.ph === 'miss') { o.lick = (t - R.lickT) / 0.36; o.blend = { ...o.blend, mouth: 0 }; } // home: the mouth shuts with a lick
    // ---- 0.8.20 the lava dive, acted. sink: the pool opens just ahead of him, he crouches, hops and dives nose first, tail last.
    // rise: he bursts up out of the exit pool head first (seen from above: short and big), flops out along the floor, lands with a squash
    let hx = P[0].x, hy = P[0].y, sz = s;
    if (C.ph === 'sink') {
      const ahead = 0.3 * s, open = clamp(du / 0.36, 0, 1), v = clamp((du - 0.36) / 0.64, 0, 1), pit = at(-ahead);
      R.dvIn = rideSet(sim, C, { x: pit.x / k, y: -pit.y / k });
      if (calm) pxSpace(ctx, 0, 0, k, () => drawDivePit(ctx, pit.x, pit.y, 21 * U * sstep(du / dg), U, t, { whirl: 0.6 }));
      else {
        const adv = (ahead + 1.8 * s) * Math.pow(v, 1.9) - 0.07 * s * Math.sin(Math.PI * open) * (1 - v), h = at(-adv);
        hx = h.x; hy = h.y; sz = s * (1 + 0.15 * Math.sin(Math.PI * clamp(v / 0.42, 0, 1)));
        o.trail = (d) => at(d - adv); o.gait = C.odo * k + adv; o.dive = adv - ahead; o.pit = backOut(open) * (s / sz);
        o.pitFx = (c, H) => pitDress(c, H.x, H.y, H.r, { rim: 1 - sstep(du / 0.5), ring: du < 0.5 ? du / 0.5 : -1, whirl: t * 5 });
        o.look = { x: 1, y: 0 }; o.aim = 0;
        o.blend = { ...o.blend, crouch: Math.max(o.blend.crouch || 0, 0.9 * Math.sin(Math.PI * open) * (1 - v)), walk: v > 0 ? 1 : 0.2, shake: v > 0.55 ? 1 : 0, mouth: 0 };
        if (v > 0.25) after.push(() => pxSpace(ctx, 0, 0, k, () => lavaDrops(ctx, pit.x, pit.y, 21 * U, ((v - 0.25) / 0.75) * 0.6, low ? 5 : 8, C.id + 0.2)));
      }
    } else if (C.ph === 'rise') {
      const X = exitPt(sim, C), px0 = X.x * k, py0 = -X.y * k;
      if (calm) pxSpace(ctx, 0, 0, k, () => drawDivePit(ctx, px0, py0, 21 * U * (1 - sstep((du - 0.4) / 0.6)), U, t, { whirl: 0.6 }));
      else {
        const b = clamp(du / 0.28, 0, 1), fl = sstep((du - 0.28) / 0.47), ld = clamp((du - 0.75) / 0.25, 0, 1);
        const c = lerp(0.3 + 0.06 * b, 1.06, fl) - 0.06 * ld - 0.07 * Math.sin(Math.PI * ld), sc = lerp(lerp(0.5, 1.2, backOut(b)), 1, fl);
        const h1 = at(0), h2 = at(4), hl = Math.hypot(h1.x - h2.x, h1.y - h2.y) || 1, sh = 13 * U * sc * (1 - fl);
        const ox = (px0 - h1.x) * (1 - fl) + ((h1.x - h2.x) / hl) * sh, oy = (py0 - h1.y) * (1 - fl) + ((h1.y - h2.y) / hl) * sh; // from the pool to where the sim has his snout
        hx = h1.x + ox; hy = h1.y + oy; sz = s * sc;
        o.trail = (d) => { const q = at(d * c); return { x: q.x + ox, y: q.y + oy }; };
        o.blend = { ...o.blend, rear: Math.max(o.blend.rear || 0, 1 - fl), mouth: Math.max(o.blend.mouth || 0, 0.9) * (1 - ld), swell: Math.max(o.blend.swell || 0, 0.8 * Math.sin(Math.PI * ld)), walk: 0, shake: ld > 0 ? 1 : o.blend.shake };
        pxSpace(ctx, 0, 0, k, () => drawDivePit(ctx, px0, py0, 21 * U * (1 - sstep((du - 0.2) / 0.5)), U, t, { dome: 1 - b, whirl: t * 6 }));
        after.push(() => pxSpace(ctx, 0, 0, k, () => lavaDrops(ctx, px0, py0, 21 * U * 1.25, clamp(du / 0.85, 0, 1), low ? 6 : 10, C.id + 0.4)));
      }
      R.riseT = t;
    }
    if (!calm && R.riseT !== undefined && t - R.riseT < 0.45 && (C.ph !== 'rise' ? t > R.riseT : du > 0.75)) { // he shakes the lava off
      const g = C.ph === 'rise' ? 0 : (t - R.riseT) / 0.45;
      if (C.ph !== 'rise') o.blend = { ...o.blend, shake: 1 - g };
      const tr = o.trail || at;
      after.push(() => pxSpace(ctx, 0, 0, k, () => shakeDrops(ctx, tr, s, C.ph === 'rise' ? (du - 0.75) * 1.2 : 0.3 + 0.7 * g, low, C.id)));
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    pxSpace(ctx, 0, 0, k, () => drawSalamander(ctx, hx, hy, sz, frozen ? st.hold : t, { ...o, status: st }));
    ctx.restore();
    if (R.flareT !== undefined && t - R.flareT < 0.75) { const u0 = (t - R.flareT) / 0.75; after.push(() => pxSpace(ctx, 0, 0, k, () => drawFlare(ctx, at, s, u0, calm, low))); }
    if (R.puffT !== undefined && t - R.puffT < 1.3) { const u0 = (t - R.puffT) / 1.3, h = at(13 * U); after.push(() => pxSpace(ctx, 0, 0, k, () => drawPuff(ctx, h.x, h.y, s, u0, calm))); }
    // 0.8.20 the tongue: the lock-on ring through the tell and the coiled tip in his jaws; then it flies, sticks, strains, comes home
    if (TL.on) lashDraw(ctx, sim, C, R, TL, t, k, du, calm, low, after, (Math.max(0.9, 1.5 * U) * 1.3) / k);
    if (R.smackT !== undefined && t >= R.smackT && t - R.smackT < 0.2 && R.out.mouth && !calm) { const mo = R.out.mouth, g = (t - R.smackT) / 0.2; after.push(() => pxSpace(ctx, 0, 0, k, () => smackStar(ctx, mo.x, mo.y, 0.2 * s, g))); }
    // the bite's telegraph: a red ring closes on the egg it is about to snap at (0.8.14)
    if (C.ph === 'coil') {
      const e = sim.eggs.find((x) => x.id === C.bj && x.alive && !x.saved), u = C.dur > 0 ? clamp(1 - C.t / C.dur, 0, 1) : 1;
      if (e) after.push(() => {
        const q = e.body.getPosition(), r = 0.62 - 0.26 * sstep(u), fr = C.kind === 'frost';
        ctx.save();
        ctx.lineWidth = 0.05 + 0.03 * u; ctx.setLineDash([0.16, 0.1]); ctx.lineDashOffset = -t * 1.4;
        ctx.strokeStyle = fr ? `rgba(120,200,255,${0.55 + 0.45 * u})` : `rgba(255,70,40,${0.55 + 0.45 * u})`;
        ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, TAU); ctx.stroke();
        ctx.restore();
      });
    }
    // fire against frost: the two jets meet in a ball of steam between them (drawn once, by the fire one)
    if (C.ph === 'face' && C.kind !== 'frost') {
      const O = sim.sals.find((x) => x.id === C.fid), el = C.dur - C.t;
      if (O && O.pts.length && el > FACE.jet) after.push(() => {
        const a = C.pts[0], b = O.pts[0], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, g = sstep((el - FACE.jet) / 0.5), end = sstep((el - FACE.burst) / 0.5);
        pxSpace(ctx, mx, my, k, () => {
          for (let i = 0; i < 7; i++) {
            const f = (((t * 0.9 + i * 0.37) % 1) + 1) % 1, an = i * 2.4 + t * 0.6, rr = (0.1 + 0.34 * f + 0.3 * end) * k, x = Math.cos(an) * rr * 0.8, y = Math.sin(an) * rr * 0.6 - f * 0.25 * k - end * 0.2 * k;
            ctx.fillStyle = `rgba(240,247,255,${0.6 * g * (1 - f * 0.7) * (1 - 0.6 * end)})`;
            ctx.beginPath(); ctx.arc(x, y, (0.12 + 0.12 * f + 0.1 * end) * k, 0, TAU); ctx.fill();
          }
        });
      });
    }
    // a face-off: the snake's venom in flight at it
    if (C.ph === 'rival') {
      const el = C.dur - C.t, S = sim.snakes.find((x) => x.id === C.rid);
      if (S && S.pts.length && el > 1.0 && el < 1.4) after.push(() => {
        const u = (el - 1.0) / 0.4, a = S.pts[0], b = C.pts[0];
        for (let j = 3; j >= 0; j--) {
          const v = Math.max(0, u - j * 0.08), x = a.x + (b.x - a.x) * v, y = a.y + (b.y - a.y) * v + Math.sin(Math.PI * v) * 0.3;
          pxSpace(ctx, x, y, k, () => drawVenom(ctx, 0, 0, 0.1 * k * (1 - j * 0.15), t, j ? 0.6 - j * 0.12 : 1));
        }
      });
    }
  }
  for (const E of sim.salEmbers || []) after.push(() => pxSpace(ctx, 0, 0, k, () => drawEmberFly(ctx, E, k, t, calm, low))); // 0.8.18 embers in flight
  for (const f of after) f();
  for (const C of sim.sals || []) if (C.alT > 0 && C.pts.length > 2 && C.ph !== 'wait' && C.ph !== 'gone' && C.ph !== 'sink' && C.ph !== 'under' && C.ph !== 'bubble' && C.ph !== 'rise') drawAlertMark(ctx, C, k); // (0.8.20: not over a dive, the pool is the show)
}
// ---------- 0.8.20 the tongue lash, redrawn as HIS tongue (world space, metres, y up)
// The owner on 0.8.19's: "an extended blob ... doesn't go with the existing animation". So: his own pink, his ink line at his
// weight, a wet broken highlight like the one down his back; it leaves the mouth under the snout (drawSal's out.mouth), thin at
// the root, a whip with a wave running down it, a cleft sticky pad on the end. It acts in beats: coiled in the jaws (the tell),
// the flight (stretched), the hit (the pad splats and wraps the egg, a burst), the pull (slack loops, or taut, thin and
// humming), and the way home (an S; a slap on a wall and a wobble; or a snap back into his own face). No sim number is read
// differently: only where the picture of it is.
const EGG_RAD = 0.25, TN = 22, TQ = [];
for (let i = 0; i <= TN; i++) TQ.push({ x: 0, y: 0, nx: 0, ny: 0, h: 0 });
const T_LINE = rgb(HOT.line), T_LO = rgb(mixA(HOT.tongue, HOT.mouth, 0.42)), T_HI = rgb(mixA(HOT.tongue, [255, 255, 255], 0.74));
const SPADE = [[-1.35, -0.4], [-0.75, -0.9], [0.15, -1.05], [0.95, -0.84], [1.45, -0.36], [0.95, 0], [1.45, 0.36], [0.95, 0.84], [0.15, 1.05], [-0.75, 0.9], [-1.35, 0.4]];
const frac = (v) => v - Math.floor(v);
// what the tongue is doing this frame: R.L { on, ph: 'lash' | 'fling' | 'reel' | 'strain' | 'back', ... }
function lashStep(sim, C, R, t) {
  const L = R.L || (R.L = { on: 0, ph: '' });
  const ph = C.ph === 'fling' || C.ph === 'reel' || C.ph === 'strain' ? C.ph : C.ph === 'lash' || (C.ph === 'brake' && C.pend === 'lash') ? 'lash' : '';
  if (ph) {
    if (!L.on || L.ph === 'back') { L.out = 0; L.maxLen = 0; L.len = 0; L.side = (C.id + Math.round(t * 3)) % 2 ? 1 : -1; L.hitT = undefined; }
    if ((ph === 'reel' || ph === 'strain') && L.ph !== ph) L.hitT = L.on && L.ph === 'fling' ? t : t - 9;
    L.on = 1; L.ph = ph; L.egg = C.lj;
  } else if (L.on && L.ph !== 'back') { // it is coming home: how depends on what ended it
    if (!L.out || !L.tip) { L.on = 0; L.ph = ''; return L; }
    const from = L.ph;
    let kind = 'whip', dur = 0.26, wall = null;
    if (from === 'lash' || (from === 'reel' && L.len < 0.8)) { kind = 'slurp'; dur = 0.09; } // only the tip was out, or the egg is at his jaws
    else if (C.ph === 'daze' && (from === 'reel' || from === 'strain')) { kind = 'snap'; dur = 0.13; } // the tug of war lost, or a stone egg: it snaps back in his face
    else if (C.ph === 'miss' && from === 'fling') { wall = lashWall(sim, C, L.egg); kind = wall ? 'slap' : 'wob'; dur = wall ? 0.46 : 0.36; } // a wall came between: it slaps it
    L.ph = 'back'; L.b = { kind, dur, t0: t, wall, x: L.tip.x, y: L.tip.y };
  }
  if (L.ph === 'back') {
    const g = (t - L.b.t0) / L.b.dur;
    if (!(g >= 0 && g < 1)) { L.on = 0; L.ph = ''; if (g >= 1 && g < 3) { if (L.b.kind === 'snap') R.smackT = t; else if (L.b.kind !== 'slurp') R.lickT = t; } }
  }
  return L;
}
// the wall that came between the mouth and the egg (the sim's own line test), on the mouth's side of it; null: none
function lashWall(sim, C, id) {
  try {
    const e = sim.eggs.find((x) => x.id === id && x.alive && !x.saved), M = sim.salMouth(C);
    if (!e) return null;
    const p = e.body.getPosition(), d = Math.hypot(p.x - M.x, p.y - M.y) || 1;
    let best = null, bd = 1e9;
    for (const q of sim.salCross(M.x, M.y, p.x, p.y)) {
      const ring = sim.rings[q.ri], la = Math.atan2(q.y, q.x) - ring.body.getAngle();
      if (sim.salOpenAt(ring, la - Math.floor(la / TAU) * TAU, LASH.clear)) continue;
      const dd = Math.hypot(q.x - M.x, q.y - M.y);
      if (dd < bd) { bd = dd; best = q; }
    }
    if (!best || bd < 0.3) return null;
    const f = Math.max(0.2, bd - RING_TH * 0.6) / d;
    return { x: M.x + (p.x - M.x) * f, y: M.y + (p.y - M.y) * f };
  } catch (err) { return null; }
}
// this frame's tongue: from where it leaves his mouth to its tip, and how it is shaped (see drawTongue)
function lashDraw(ctx, sim, C, R, L, t, k, du, calm, low, after, ol) {
  const mo = R.out && R.out.mouth, M = mo ? { x: mo.x / k, y: -mo.y / k, hx: Math.cos(mo.a), hy: -Math.sin(mo.a) } : sim.salMouth(C);
  let S = null;
  if (L.ph !== 'back') {
    const e = sim.eggs.find((x) => x.id === C.lj && x.alive && !x.saved);
    if (!e) return;
    const p = e.body.getPosition(), q = { x: p.x, y: p.y }, dx = q.x - M.x, dy = q.y - M.y, d = Math.hypot(dx, dy) || 1e-6, ux = dx / d, uy = dy / d;
    e.fear = Math.max(e.fear || 0, 0.3); // the egg sees it coming (its own scared face, as for the frog's tongue)
    if (L.ph === 'lash') {
      const u = C.ph === 'lash' ? du : 0;
      after.push(() => lockRing(ctx, q, u, t, calm));
      if (u > 0.6) { const f = sstep((u - 0.6) / 0.4), r = Math.min(0.22, d * 0.5) * f; S = { mode: 'peek', f, tip: { x: M.x + ux * r, y: M.y + uy * r } }; } // the last of the wind-up: the tip, rolled up, pushes out of his jaws
    } else if (L.ph === 'fling') {
      const r = Math.max(0, d - EGG_RAD * 0.75) * (1 - Math.pow(1 - C.lk, 1.6));
      L.maxLen = d;
      S = { mode: 'fly', f: C.lk, tip: { x: M.x + ux * r, y: M.y + uy * r } };
    } else {
      L.maxLen = Math.max(L.maxLen || 0, d);
      const r = Math.max(0, d - EGG_RAD * 0.8);
      S = { mode: 'stuck', k: C.ph === 'strain' ? 1 : C.ls, strain: C.ph === 'strain', egg: q, hit: t - L.hitT, slack: clamp((1 - d / (L.maxLen || d)) * 1.7, 0, 1), tip: { x: M.x + ux * r, y: M.y + uy * r } };
    }
  } else {
    const b = L.b, g = clamp((t - b.t0) / b.dur, 0, 1), home = (f, ax, ay) => ({ x: ax + (M.x - ax) * f, y: ay + (M.y - ay) * f });
    const dx = b.x - M.x, dy = b.y - M.y, d = Math.hypot(dx, dy) || 1e-6;
    if (b.kind === 'snap') S = { mode: 'snap', f: g, tip: home(g * g, b.x, b.y) };
    else if (b.kind === 'slurp') S = { mode: 'plain', f: g, tip: home(sstep(g), b.x, b.y) };
    else if (b.kind === 'whip') S = { mode: 'whip', f: g, tip: home(Math.pow(g, 1.7), b.x, b.y) };
    else if (b.kind === 'wob') { // a whiff: it runs on a little, then wobbles home
      const g1 = 0.28, ov = 0.16, ex = b.x + (dx / d) * ov, ey = b.y + (dy / d) * ov;
      S = g < g1 ? { mode: 'fly', f: 1, tip: { x: b.x + (ex - b.x) * Math.sin((Math.PI / 2) * (g / g1)), y: b.y + (ey - b.y) * Math.sin((Math.PI / 2) * (g / g1)) } } : { mode: 'wob', f: (g - g1) / (1 - g1), tip: home(Math.pow((g - g1) / (1 - g1), 1.5), ex, ey) };
    } else { // the slap: on to the wall, flat against it for a beat, then the recoil
      const a = 0.07 / b.dur, c = 0.19 / b.dur, W = b.wall;
      if (g < a) S = { mode: 'fly', f: 1, tip: { x: b.x + (W.x - b.x) * (g / a), y: b.y + (W.y - b.y) * (g / a) } };
      else if (g < c) S = { mode: 'flat', f: (g - a) / (c - a), hit: (g - a) * b.dur, tip: { x: W.x, y: W.y } };
      else S = { mode: 'wob', f: (g - c) / (1 - c), hit: (g - a) * b.dur, tip: home(Math.pow((g - c) / (1 - c), 1.5), W.x, W.y) };
    }
  }
  if (!S) return;
  L.out = 1; L.tip = S.tip; L.len = Math.hypot(S.tip.x - M.x, S.tip.y - M.y);
  S.M = M; S.t = t; S.calm = calm; S.low = low; S.ol = ol; S.side = L.side || 1;
  topTongue(ctx, after, S);
}
// S: { M {x, y, hx, hy: the head's line}, tip, mode: 'peek' | 'fly' | 'stuck' | 'flat' | 'whip' | 'wob' | 'snap' | 'plain', f 0..1 (the
// mode's own progress), k 0..1 tension, strain, slack 0..1, egg, hit (s since it landed), t, calm, low, ol (the ink's width), side }
function drawTongue(ctx, S) {
  const M = S.M, tip = S.tip, dx = tip.x - M.x, dy = tip.y - M.y, L = Math.hypot(dx, dy);
  if (!(L > 0.012)) return;
  const T = ctx.getTransform(), px = Math.max(1e-6, Math.hypot(T.a, T.b) / ((typeof devicePixelRatio === 'number' && devicePixelRatio) || 1)); // CSS px per m
  const ux = dx / L, uy = dy / L, vx = -uy, vy = ux, t = S.t, calm = S.calm, mode = S.mode, f = S.f || 0, hit = S.hit === undefined ? 9 : S.hit;
  const k = mode === 'stuck' ? clamp(S.k || 0, 0, 1) : 0, sd = S.side || 1;
  // it leaves along the head's own line and bends to where it is going (taut: nearly straight)
  let hx = M.hx === undefined ? ux : M.hx, hy = M.hy === undefined ? uy : M.hy;
  if (hx * ux + hy * uy < 0.25) { hx = ux; hy = uy; }
  const hw = 0.9 * (mode === 'stuck' ? 1 - 0.65 * k : 1), cx = M.x + lerp(ux, hx, hw) * L * 0.5, cy = M.y + lerp(uy, hy, hw) * L * 0.5;
  const sl = (1 - k) * (1 - k), flyA = Math.min(0.17, 0.05 + 0.1 * L);
  for (let i = 0; i <= TN; i++) {
    const s = i / TN, a = (1 - s) * (1 - s), b = 2 * s * (1 - s), c = s * s, env = Math.sin(Math.PI * s), q = TQ[i];
    let lat = 0, sag = 0;
    if (mode === 'fly') lat = (flyA * (1 - 0.75 * f) * Math.sin(TAU * (1.25 * s - 2.4 * f)) + sd * 0.1 * L * (1 - f)) * env; // a wave runs down it as it unrolls
    else if (mode === 'stuck') {
      sag = 0.16 * sl * Math.min(1, L / 1.1) * 4 * s * (1 - s); // slack: it sags
      lat = 0.12 * (S.slack || 0) * sl * Math.sin(TAU * 1.5 * s - (calm ? 0 : t * 7)) * env; // reeling in: loops of slack
      if (!calm) lat += (0.01 + 0.03 * k + (S.strain ? 0.012 : 0)) * Math.sin(t * 78) * Math.sin(Math.PI * s * (S.strain ? 2 : 1)); // taut: it hums
      if (hit < 0.3) lat += 0.07 * (1 - 0.7 * k) * (1 - hit / 0.3) * Math.sin(TAU * (2 * s + hit * 9)) * env; // the hit: a shiver runs back to him
    } else if (mode === 'whip') lat = sd * L * (0.08 + 0.17 * Math.sin(Math.PI * f)) * Math.sin(TAU * s + f * 5) * Math.pow(env, 0.6); // home in an S
    else if (mode === 'wob' || mode === 'flat') lat = Math.min(0.2, 0.04 + 0.13 * L) * (mode === 'flat' ? 0.5 + 0.5 * f : Math.exp(-3 * f)) * Math.sin(TAU * 1.5 * s - (mode === 'flat' ? 6 : 16) * f) * env; // the recoil's wobble
    else if (mode === 'snap') lat = 0.05 * Math.sin(TAU * 2 * s - 25 * f) * env;
    q.x = a * M.x + b * cx + c * tip.x + vx * lat; q.y = a * M.y + b * cy + c * tip.y + vy * lat - sag;
  }
  // width: thin at the root, full through the middle, a neck before the pad; it thins as it is stretched (never under 7 px on screen)
  const wpx = mode === 'stuck' ? lerp(9.2, 7, k) : mode === 'fly' || mode === 'snap' ? 7.4 : 8.6, wb = Math.max(0.17 * (wpx / 9), wpx / px), wr = Math.max(wb * 0.82, Math.min(wb, 7 / px));
  for (let i = 0; i <= TN; i++) {
    const s = i / TN, a = TQ[Math.max(0, i - 1)], b = TQ[Math.min(TN, i + 1)], tx = b.x - a.x, ty = b.y - a.y, l = Math.hypot(tx, ty) || 1, q = TQ[i];
    q.nx = -ty / l; q.ny = tx / l;
    q.h = 0.5 * (s < 0.3 ? lerp(wr, wb, sstep(s / 0.3)) : s > 0.8 ? lerp(wb, wr, sstep((s - 0.8) / 0.2)) : wb);
  }
  const ol = Math.max(S.ol || 0, 1.3 / px), mid = rgb(mixA(HOT.tongue, [255, 64, 80], 0.55 * k)), lxw = LX, lyw = -LY; // the light, y up
  const shaft = (kk, ox, oy) => {
    ctx.beginPath();
    for (let i = 0; i <= TN; i++) { const q = TQ[i]; ctx.lineTo(q.x + q.nx * q.h * kk + ox * q.h, q.y + q.ny * q.h * kk + oy * q.h); }
    for (let i = TN; i >= 0; i--) { const q = TQ[i]; ctx.lineTo(q.x - q.nx * q.h * kk + ox * q.h, q.y - q.ny * q.h * kk + oy * q.h); }
    ctx.closePath();
  };
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  shaft(1, 0, 0); ctx.fillStyle = T_LO; ctx.fill();
  ctx.save(); ctx.clip();
  shaft(0.74, lxw * 0.36, lyw * 0.36); ctx.fillStyle = mid; ctx.fill(); // the lit top of it
  ctx.strokeStyle = T_HI; ctx.lineWidth = wb * 0.2; // wet: a broken highlight
  for (const [a, b] of [[2, 6], [8, 9], [12, 17]]) { ctx.beginPath(); for (let i = a; i <= b; i++) { const q = TQ[i]; ctx.lineTo(q.x + lxw * q.h * 0.5, q.y + lyw * q.h * 0.5); } ctx.stroke(); }
  ctx.restore();
  ctx.strokeStyle = T_LINE; ctx.lineWidth = ol;
  for (const sg of [1, -1]) { ctx.beginPath(); for (let i = 0; i <= TN; i++) { const q = TQ[i]; ctx.lineTo(q.x + sg * q.nx * q.h, q.y + sg * q.ny * q.h); } ctx.stroke(); }
  // ---- the end of it
  const e = TQ[TN], e0 = TQ[TN - 2], ta = Math.atan2(e.y - e0.y, e.x - e0.x), pw = Math.max(0.105, 6.3 / px);
  const tone = (path, lx, ly, d) => { // the three tones and the ink, as everywhere on him
    path(); ctx.fillStyle = T_LO; ctx.fill();
    ctx.save(); ctx.clip(); ctx.translate(lx * d, ly * d); path(); ctx.fillStyle = mid; ctx.fill(); ctx.restore();
    path(); ctx.strokeStyle = T_LINE; ctx.lineWidth = ol; ctx.stroke();
  };
  if (mode === 'stuck' && S.egg) { // stuck: the pad splats and wraps round the near side of the egg
    const E = S.egg, th0 = Math.atan2(e0.y - E.y, e0.x - E.x), phi = hit < 0.08 ? lerp(0.3, 1.12, hit / 0.08) : 0.8 + 0.32 * Math.exp(-(hit - 0.08) * 13) * Math.cos((hit - 0.08) * 30);
    const ro = EGG_RAD + 0.05, th = Math.max(0.1, 5.2 / px), ri = ro - th, rm = (ro + ri) / 2;
    const band = () => {
      ctx.beginPath(); ctx.arc(E.x, E.y, ro, th0 - phi, th0 + phi);
      ctx.arc(E.x + Math.cos(th0 + phi) * rm, E.y + Math.sin(th0 + phi) * rm, th / 2, th0 + phi, th0 + phi + Math.PI);
      ctx.arc(E.x, E.y, ri, th0 + phi, th0 - phi, true);
      ctx.arc(E.x + Math.cos(th0 - phi) * rm, E.y + Math.sin(th0 - phi) * rm, th / 2, th0 - phi + Math.PI, th0 - phi + TAU);
      ctx.closePath();
    };
    tone(band, lxw, lyw, th * 0.22);
    const jx = E.x + Math.cos(th0) * (ro + th * 0.1), jy = E.y + Math.sin(th0) * (ro + th * 0.1); // where the shaft swells into it
    tone(() => { ctx.beginPath(); ctx.ellipse(jx, jy, pw * 0.72, pw * 0.98, th0, 0, TAU); }, lxw, lyw, pw * 0.2);
    ctx.fillStyle = T_HI; ctx.beginPath(); ctx.ellipse(jx + lxw * pw * 0.3, jy + lyw * pw * 0.3, pw * 0.3, pw * 0.18, -0.6, 0, TAU); ctx.fill();
  } else if (mode === 'peek') { // the tell: rolled up tight, it pushes out of his jaws
    const rc = pw * (0.75 + 0.25 * f), sp = (calm ? 0 : -t * 9) + ta;
    tone(() => { ctx.beginPath(); ctx.arc(e.x, e.y, rc, 0, TAU); }, lxw, lyw, rc * 0.2);
    ctx.beginPath(); for (let j = 0; j <= 14; j++) { const aa = sp + j * 0.62, rr = rc * 0.78 * (1 - j / 16); ctx.lineTo(e.x + Math.cos(aa) * rr, e.y + Math.sin(aa) * rr); }
    ctx.strokeStyle = T_LINE; ctx.lineWidth = ol * 0.9; ctx.stroke();
    ctx.fillStyle = T_HI; ctx.beginPath(); ctx.ellipse(e.x + lxw * rc * 0.45, e.y + lyw * rc * 0.45, rc * 0.26, rc * 0.16, -0.6, 0, TAU); ctx.fill();
  } else { // the pad: a soft spade with a cleft; long and narrow in flight, flat and wide against a wall
    const st = mode === 'fly' ? [1.32, 0.8] : mode === 'flat' ? [0.52 + 0.1 * f, 1.6 - 0.2 * f] : mode === 'wob' ? [1 + 0.16 * Math.sin(f * 20) * (1 - f), 1 - 0.16 * Math.sin(f * 20) * (1 - f)] : [1, 1];
    const ca = Math.cos(ta), sa = Math.sin(ta), llx = lxw * ca + lyw * sa, lly = -lxw * sa + lyw * ca, pts = SPADE.map(([a, b]) => [a * pw * st[0], b * pw * st[1]]);
    ctx.save(); ctx.translate(e.x + ca * pw * 0.5 * st[0], e.y + sa * pw * 0.5 * st[0]); ctx.rotate(ta);
    tone(() => { ctx.beginPath(); spline(ctx, pts, true, 0.5); }, llx, lly, pw * 0.2);
    ctx.fillStyle = T_HI; ctx.beginPath(); ctx.ellipse(llx * pw * 0.42 * st[0], lly * pw * 0.42 * st[1], pw * 0.3, pw * 0.17, Math.atan2(lly, llx) + Math.PI / 2, 0, TAU); ctx.fill();
    ctx.restore();
  }
  // ---- heat and spit: sparks trail it in flight; a burst and flung drool where it lands; marks of strain when it is taut
  if (mode === 'fly' && !calm && !S.low) {
    ctx.fillStyle = '#ffd860';
    for (let j = 0; j < 3; j++) { const q = TQ[TN - 3 - j * 3], o = (j % 2 ? 1 : -1) * (q.h + (2.5 + j) / px), r = (2.1 - 0.5 * j) / px; ctx.beginPath(); ctx.arc(q.x + q.nx * o, q.y + q.ny * o, r, 0, TAU); ctx.fill(); }
  }
  if (hit >= 0 && hit < 0.24 && !calm) {
    const u = hit / 0.24, bx = S.egg ? S.egg.x + (e0.x - S.egg.x) * 1.0 : e.x, by = S.egg ? S.egg.y + (e0.y - S.egg.y) * 1.0 : e.y, back = Math.atan2(-uy, -ux), n = S.low ? 5 : 7;
    ctx.strokeStyle = `rgba(255,246,200,${1 - u * u})`; ctx.lineWidth = Math.max(0.03, 2 / px) * (1 - 0.5 * u);
    for (let j = 0; j < n; j++) { const aa = back + (j - (n - 1) / 2) * 0.44, r0 = pw * (1.5 + 2.2 * u), r1 = r0 + pw * (1.5 - 1.1 * u); ctx.beginPath(); ctx.moveTo(bx + Math.cos(aa) * r0, by + Math.sin(aa) * r0); ctx.lineTo(bx + Math.cos(aa) * r1, by + Math.sin(aa) * r1); ctx.stroke(); }
    ctx.fillStyle = T_HI; ctx.strokeStyle = T_LINE; ctx.lineWidth = ol * 0.7; // flung drool
    for (let j = 0; j < 4; j++) { const aa = back + (j - 1.5) * 0.7, dd = pw * (1.2 + 3.4 * u), r = Math.max(0.3 / px, (2.2 / px) * (1 - u)); ctx.beginPath(); ctx.arc(bx + Math.cos(aa) * dd, by + Math.sin(aa) * dd - 0.5 * u * u, r, 0, TAU); ctx.fill(); ctx.stroke(); }
  }
  if (mode === 'stuck' && (k > 0.62 || S.strain) && !calm && Math.sin(t * 34) > -0.2) {
    ctx.strokeStyle = 'rgba(255,246,200,0.92)'; ctx.lineWidth = Math.max(0.02, 1.6 / px);
    for (const i of [8, 11, 14]) for (const sg of [1, -1]) { const q = TQ[i], o0 = q.h + 2.6 / px, o1 = q.h + (6 + 2 * Math.sin(t * 50 + i)) / px; ctx.beginPath(); ctx.moveTo(q.x + sg * q.nx * o0, q.y + sg * q.ny * o0); ctx.lineTo(q.x + sg * q.nx * o1, q.y + sg * q.ny * o1); ctx.stroke(); }
  }
  if (mode === 'stuck' && k < 0.45 && hit > 0.35 && !calm && !S.low) { // slack: a drop of drool lets go of the low point
    const q = TQ[TN >> 1], cyc = frac(t * 1.15 + sd * 0.3), r = (2.3 / px) * (cyc < 0.25 ? cyc / 0.25 : 1 - 0.5 * (cyc - 0.25));
    const X = q.x, Y = q.y - q.h - (cyc < 0.25 ? 0 : (cyc - 0.25) * (cyc - 0.25) * 0.55);
    ctx.fillStyle = T_HI; ctx.strokeStyle = T_LINE; ctx.lineWidth = ol * 0.7; ctx.beginPath(); ctx.arc(X, Y, Math.max(0.2 / px, r), 0, TAU); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}
// the lock-on: two arcs close on the egg and spin the other way as the tell runs out
function lockRing(ctx, q, u, t, calm) {
  const r = 0.62 - 0.22 * sstep(u), a0 = calm ? 0 : t * 3;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineWidth = 0.05 + 0.03 * u; ctx.strokeStyle = `rgba(255,80,110,${0.55 + 0.45 * u})`;
  for (let j = 0; j < 2; j++) { ctx.beginPath(); ctx.arc(q.x, q.y, r, a0 + j * Math.PI, a0 + j * Math.PI + 1.9); ctx.stroke(); }
  ctx.restore();
}
// his own tongue in his face (px space): a star of impact at the snout
function smackStar(ctx, x, y, r, g) {
  const R1 = r * (0.5 + 0.9 * sstep(g)), R0 = R1 * 0.45;
  ctx.save(); ctx.globalAlpha = 1 - g * g;
  ctx.beginPath(); for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU + 0.2, rr = i % 2 ? R0 : R1; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath();
  ctx.fillStyle = '#fff6c8'; ctx.fill(); ctx.strokeStyle = rgb(HOT.line); ctx.lineWidth = Math.max(1, r * 0.07); ctx.lineJoin = 'round'; ctx.stroke();
  ctx.restore();
}

// ---------- 0.8.20 the lava dive: the pool he goes into and the pool he comes out of (px space, y down). Both are his own pit
// (crawlers.js drawPit: the one he leaves a won level by), opening and shutting, dressed with a rim of bright lava, a whirl,
// rings of heat, bubbles, drops and smoke. Calm: no moving parts. Low: fewer drops and bubbles, no glow gradients of ours.
const rideSet = (sim, C, w) => { const ring = C.car >= 0 ? sim.rings[C.car] : null; w.ri = ring ? C.car : -1; w.a0 = ring ? ring.body.getAngle() : 0; return w; };
const rideAt = (sim, w) => { const ring = w.ri >= 0 ? sim.rings[w.ri] : null; if (!ring) return w; const d = ring.body.getAngle() - w.a0, c = Math.cos(d), s = Math.sin(d); return { x: w.x * c - w.y * s, y: w.x * s + w.y * c }; };
// the exit pool: in the middle of the channel he will stand in, at the sim's exit point (where his snout comes up)
function exitPt(sim, C) { const P = sim.salDivePt(C), r = sim.salMid(C.dvC); return { x: r * Math.cos(P.a), y: r * Math.sin(P.a) }; }
function drawDivePit(ctx, x, y, r, U, t, D) {
  if (!(r > 0.6)) return;
  drawPit(ctx, { x, y, a: 0, r }, U, t, true);
  pitDress(ctx, x, y, r, D);
}
// D: { rim 0..1 (just opened: its lip runs with bright lava), ring 0..1 (a ring of heat running out; -1 none), whirl (angle), dome 0..1 (the lava swells: he is coming) }
function pitDress(ctx, x, y, r, D) {
  if (!(r > 0.6)) return;
  ctx.save();
  ctx.lineCap = 'round';
  if (D.rim > 0.02) { ctx.strokeStyle = `rgba(255,214,110,${0.95 * D.rim})`; ctx.lineWidth = Math.max(1.5, r * 0.17); ctx.beginPath(); ctx.ellipse(x, y, r * 1.14, r * 1.03, 0, 0, TAU); ctx.stroke(); ctx.strokeStyle = `rgba(255,250,224,${D.rim})`; ctx.lineWidth = Math.max(0.8, r * 0.06); ctx.stroke(); }
  if (D.ring >= 0 && D.ring < 1) { const f = D.ring, rr = r * (1.2 + 1.1 * f); ctx.strokeStyle = `rgba(255,170,60,${0.85 * (1 - f)})`; ctx.lineWidth = Math.max(1.2, r * 0.13 * (1 - f) + 1); ctx.beginPath(); ctx.ellipse(x, y, rr, rr * 0.9, 0, 0, TAU); ctx.stroke(); }
  const cx = x + r * 0.2, cy = y + r * 0.24, pr = r * 0.56;
  if (D.dome > 0.02) { ctx.fillStyle = `rgba(255,236,150,${0.9 * D.dome})`; ctx.beginPath(); ctx.arc(cx - r * 0.1 * D.dome, cy - r * 0.12 * D.dome, pr * (0.7 + 0.75 * D.dome), 0, TAU); ctx.fill(); ctx.fillStyle = `rgba(255,255,240,${D.dome})`; ctx.beginPath(); ctx.arc(cx - r * 0.16 * D.dome, cy - r * 0.2 * D.dome, pr * 0.5 * D.dome, 0, TAU); ctx.fill(); }
  if (D.whirl !== undefined) { // the lava turns: three arms of a spiral
    ctx.strokeStyle = 'rgba(255,250,214,0.85)'; ctx.lineWidth = Math.max(1, r * 0.085);
    for (let j = 0; j < 3; j++) { ctx.beginPath(); for (let q = 0; q <= 6; q++) { const aa = D.whirl + j * (TAU / 3) + q * 0.36, rr = pr * (0.95 - q / 7.5); ctx.lineTo(cx + Math.cos(aa) * rr, cy + Math.sin(aa) * rr * 0.9); } ctx.stroke(); }
  }
  ctx.restore();
}
// bubbles rise off the pool and pop, faster as the tell runs out (sp)
function pitBubbles(ctx, x, y, r, t, n, sp, calm) {
  if (!(r > 0.6)) return;
  ctx.save();
  ctx.lineWidth = Math.max(0.8, r * 0.05);
  for (let i = 0; i < n; i++) {
    const ph = calm ? 0.3 + 0.1 * i : frac(t * sp * (0.8 + 0.07 * i) + i * 0.37), bx = x + (frac(i * 0.61 + 0.2) - 0.5) * r * 1.5, by = y - r * 0.2 - ph * r * 2.0, br = r * 0.15 * (0.55 + 0.7 * ph);
    if (ph < 0.8) { ctx.fillStyle = '#ffb030'; ctx.strokeStyle = '#5a1206'; ctx.beginPath(); ctx.arc(bx, by, br, 0, TAU); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff3c0'; ctx.beginPath(); ctx.arc(bx - br * 0.3, by - br * 0.3, br * 0.32, 0, TAU); ctx.fill(); }
    else { const q = (ph - 0.8) / 0.2; ctx.strokeStyle = `rgba(255,230,150,${1 - q})`; ctx.beginPath(); ctx.arc(bx, by, br * (1 + 0.8 * q), 0, TAU); ctx.stroke(); }
  }
  ctx.restore();
}
// lava drops thrown out of a pool: out and up, then back down (u 0..1), drawn as drawPit's own splash drops
function lavaDrops(ctx, x, y, r, u, n, seed) {
  if (!(u >= 0 && u < 1)) return;
  ctx.save();
  ctx.fillStyle = '#ffb030'; ctx.strokeStyle = '#5a1206'; ctx.lineWidth = Math.max(0.8, r * 0.055);
  for (let i = 0; i < n; i++) {
    const a = seed * 7 + i * 2.399, sp = 0.65 + 0.7 * frac(i * 0.618 + seed), d = r * (0.8 + 2.3 * sp * u);
    const X = x + Math.cos(a) * d, Y = y + Math.sin(a) * d * 0.7 - Math.sin(Math.PI * Math.min(1, u * 1.15)) * r * 1.5 * sp + u * u * r * 0.7, rr = r * 0.2 * (1 - 0.75 * u) * (0.7 + 0.5 * frac(i * 0.37 + seed));
    ctx.beginPath(); ctx.arc(X, Y, Math.max(0.4, rr), 0, TAU); ctx.fill(); ctx.stroke();
    if (rr > 1.6) { ctx.fillStyle = '#fff3c0'; ctx.beginPath(); ctx.arc(X - rr * 0.3, Y - rr * 0.3, rr * 0.3, 0, TAU); ctx.fill(); ctx.fillStyle = '#ffb030'; }
  }
  ctx.restore();
}
// a wisp of smoke off a pool that has shut (u 0..1)
function smokeWisp(ctx, x, y, r, u, calm) {
  if (!(u >= 0 && u < 1)) return;
  for (let i = 0; i < 3; i++) {
    const f = clamp(u * 1.25 - i * 0.12, 0, 1), X = x + (calm ? 0 : Math.sin(f * 5 + i * 2) * r * 0.25) + (i - 1) * r * 0.12, Y = y - f * r * 2.4, rr = r * (0.2 + 0.3 * f);
    ctx.fillStyle = `rgba(120,100,92,${0.6 * Math.sin(Math.PI * f)})`;
    ctx.beginPath(); ctx.arc(X, Y, rr, 0, TAU); ctx.arc(X + rr * 0.7, Y + rr * 0.25, rr * 0.65, 0, TAU); ctx.fill();
  }
}
// he shakes it off: drops fly from both sides of his back (tr: his trail in px; u 0..1)
function shakeDrops(ctx, tr, s, u, low, seed) {
  if (!(u >= 0 && u < 1)) return;
  ctx.save();
  ctx.fillStyle = '#ffb030'; ctx.strokeStyle = '#5a1206'; ctx.lineWidth = Math.max(0.8, s * 0.011);
  const n = low ? 4 : 7;
  for (let i = 0; i < n; i++) {
    const d = (0.25 + 1.2 * (i / n)) * s, a = tr(d), b = tr(d + 4), l = Math.hypot(a.x - b.x, a.y - b.y) || 1, sg = i % 2 ? 1 : -1, nx = (-(a.y - b.y) / l) * sg, ny = ((a.x - b.x) / l) * sg;
    const dd = s * (0.2 + (0.3 + 0.2 * frac(i * 0.37 + seed)) * u), rr = s * 0.035 * (1 - u);
    ctx.beginPath(); ctx.arc(a.x + nx * dd, a.y + ny * dd - Math.sin(Math.PI * u) * s * 0.1, Math.max(0.4, rr), 0, TAU); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}
// under the lava (el s since he went under; b 0..1 through the exit tell, -1 before it)
function drawDiveUnder(ctx, sim, C, IN, s, el, b, t, k, calm, low) {
  const U = s / 100, r0 = 21 * U, X = exitPt(sim, C), xx = X.x * k, xy = -X.y * k;
  if (IN) {
    const E = rideAt(sim, IN), ex = E.x * k, ey = -E.y * k, shut = 1 - sstep((el - 0.12) / 0.8);
    drawDivePit(ctx, ex, ey, r0 * shut, U, t, { whirl: calm ? 0.6 : el * 5.5 }); // it shuts with a slow whirl
    if (!calm) lavaDrops(ctx, ex, ey, r0, el / 0.45, low ? 5 : 8, C.id + 0.7); // the tail's splash
    smokeWisp(ctx, ex, ey, r0, (el - 0.55) / 1.2, calm);
    diveTrail(ctx, E, X, el, k, calm, low);
  }
  if (b >= 0) { // the way out opens first (the warning: the whole of the tell), a ring of heat running out of it, bubbles rising, the lava swelling
    const r = r0 * (0.35 + 0.65 * sstep(b / 0.35));
    drawDivePit(ctx, xx, xy, r, U, t, { rim: 1 - sstep(b / 0.45), ring: calm ? 0.35 : frac(t * (0.9 + 1.5 * b)), dome: sstep((b - 0.7) / 0.3), whirl: calm ? 0.6 : -t * (2 + 5 * b) });
    pitBubbles(ctx, xx, xy, r, t, low ? 3 : 6, 1 + 2.5 * b, calm);
  }
}
// the way he goes: a hot glow runs under the floors from the pool he left to the one he will leave by, bubbles popping behind it
function diveTrail(ctx, E, X, el, k, calm, low) {
  const aE = Math.atan2(E.y, E.x), rE = Math.hypot(E.x, E.y), da = wrapA(Math.atan2(X.y, X.x) - aE), rX = Math.hypot(X.x, X.y), T = DIVE.under, n = low ? 6 : 11;
  const pos = (w) => { const a = aE + da * w, r = lerp(rE, rX, w); return { x: r * Math.cos(a) * k, y: -r * Math.sin(a) * k }; };
  ctx.save();
  for (let i = 0; i < n; i++) {
    const w = (i + 1) / (n + 1), age = el - w * T, q = pos(w), rr = 0.085 * k * (0.5 + 0.5 * sstep(age / 0.15));
    if (age <= 0 || age > 0.8) continue;
    if (age < 0.6 || calm) { ctx.fillStyle = `rgba(255,150,40,${calm ? 0.6 : 0.9})`; ctx.beginPath(); ctx.arc(q.x, q.y, rr, 0, TAU); ctx.fill(); ctx.fillStyle = '#fff0b0'; ctx.beginPath(); ctx.arc(q.x - rr * 0.2, q.y - rr * 0.25, rr * 0.5, 0, TAU); ctx.fill(); }
    else { const f = (age - 0.6) / 0.2; ctx.strokeStyle = `rgba(255,220,130,${1 - f})`; ctx.lineWidth = Math.max(1, 0.02 * k); ctx.beginPath(); ctx.arc(q.x, q.y, rr * (1 + 0.9 * f), 0, TAU); ctx.stroke(); }
  }
  if (el < T && !calm) {
    const q = pos(el / T), R = 0.13 * k;
    if (!low) { const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, R * 2.8); g.addColorStop(0, 'rgba(255,230,140,0.85)'); g.addColorStop(0.4, 'rgba(255,130,30,0.5)'); g.addColorStop(1, 'rgba(255,90,10,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(q.x, q.y, R * 2.8, 0, TAU); ctx.fill(); }
    ctx.fillStyle = '#ff9a2a'; ctx.beginPath(); ctx.arc(q.x, q.y, R, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff6c8'; ctx.beginPath(); ctx.arc(q.x, q.y, R * 0.55, 0, TAU); ctx.fill();
  }
  ctx.restore();
}
// ---------- 0.8.18 the powers' pictures
const backOut = (u) => { u = clamp(u, 0, 1); const c = 1.7; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); };
// an ember in flight (px space, y down): on its straight line (the one the gaps are checked on), lifted a little and
// swelling mid-flight so it reads as a lob, a short trail of sparks behind
function drawEmberFly(ctx, E, k, t, calm, low) {
  const pos = (u) => ({ x: (E.x0 + (E.x1 - E.x0) * u) * k, y: -(E.y0 + (E.y1 - E.y0) * u) * k - 0.16 * Math.sin(Math.PI * u) * k });
  const u = clamp(E.u, 0, 1), q = pos(u), r = (0.08 + 0.05 * Math.sin(Math.PI * u)) * k;
  for (let j = 3; j >= 1; j--) { const p = pos(Math.max(0, u - 0.05 * j)); ctx.fillStyle = `rgba(255,${150 - 20 * j},40,${0.55 - 0.13 * j})`; ctx.beginPath(); ctx.arc(p.x, p.y, r * (1 - 0.2 * j), 0, TAU); ctx.fill(); }
  if (!low) { const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r * 2.8); g.addColorStop(0, 'rgba(255,220,120,0.55)'); g.addColorStop(1, 'rgba(255,90,10,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(q.x, q.y, r * 2.8, 0, TAU); ctx.fill(); }
  drawEmberBall(ctx, q.x, q.y, r, t, calm);
}
// the ember itself (px space): a molten ball with tumbling dark crust flecks (also the level card's harm beat, howto.js)
export function drawEmberBall(ctx, x, y, r, t, calm) {
  ctx.fillStyle = '#c3360a'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffa42a'; ctx.beginPath(); ctx.arc(x - r * 0.15, y - r * 0.18, r * 0.72, 0, TAU); ctx.fill();
  ctx.fillStyle = '#fff4c8'; ctx.beginPath(); ctx.arc(x - r * 0.25, y - r * 0.28, r * 0.34, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#5a1606'; ctx.lineWidth = Math.max(1, r * 0.16); ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) { const a = i * 2.1 + (calm ? 0.4 : t * 6); ctx.beginPath(); ctx.arc(x, y, r * 0.82, a, a + 0.55); ctx.stroke(); } // dark crust flecks tumbling
  ctx.lineWidth = Math.max(1, r * 0.12); ctx.strokeStyle = '#4a1206'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
}
// the fire-up flare round the body (px space): a hot disc, a ring and rays that burst out and fade. Calm: the soft disc only.
function drawFlare(ctx, at, s, u, calm, low) {
  const c = at(0.62 * s), R = s * (0.45 + 1.0 * sstep(u)), f = 1 - sstep(u);
  ctx.save();
  if (!low) { const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, R * 1.2); g.addColorStop(0, `rgba(255,248,210,${(calm ? 0.3 : 0.6) * f})`); g.addColorStop(0.5, `rgba(255,170,50,${(calm ? 0.15 : 0.35) * f})`); g.addColorStop(1, 'rgba(255,90,10,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c.x, c.y, R * 1.2, 0, TAU); ctx.fill(); }
  if (!calm) {
    ctx.strokeStyle = `rgba(255,236,150,${0.9 * f})`; ctx.lineWidth = Math.max(1.5, s * 0.05 * f); ctx.beginPath(); ctx.arc(c.x, c.y, R, 0, TAU); ctx.stroke();
    ctx.lineCap = 'round'; ctx.strokeStyle = `rgba(255,250,220,${f})`; ctx.lineWidth = Math.max(1.2, s * 0.035);
    for (let i = 0; i < 10; i++) { const a = i * (TAU / 10) + 0.2, r0 = R * 0.55, r1 = R * (0.8 + 0.12 * (i % 2)); ctx.beginPath(); ctx.moveTo(c.x + Math.cos(a) * r0, c.y + Math.sin(a) * r0); ctx.lineTo(c.x + Math.cos(a) * r1, c.y + Math.sin(a) * r1); ctx.stroke(); }
  }
  ctx.restore();
}
// doused while white-hot: a comic cloud of steam bursts off its head and drifts up. Calm: it only fades.
function drawPuff(ctx, x, y, s, u, calm) {
  const sz = s * (calm ? 0.3 : 0.16 + 0.16 * backOut(Math.min(1, u * 2.2))), cy = y - s * (0.28 + (calm ? 0.1 : 0.32 * sstep(u))), al = 1 - sstep((u - 0.55) / 0.45);
  const B = [[0, 0, 1], [-0.85, 0.25, 0.72], [0.85, 0.22, 0.75], [-0.4, -0.55, 0.7], [0.45, -0.5, 0.66]];
  ctx.save(); ctx.globalAlpha = al;
  ctx.fillStyle = 'rgba(110,122,134,0.55)'; for (const [dx, dy, r] of B) { ctx.beginPath(); ctx.arc(x + dx * sz, cy + dy * sz, r * sz + Math.max(1.5, sz * 0.09), 0, TAU); ctx.fill(); }
  ctx.fillStyle = '#f5f8fb'; for (const [dx, dy, r] of B) { ctx.beginPath(); ctx.arc(x + dx * sz, cy + dy * sz, r * sz, 0, TAU); ctx.fill(); }
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(x - 0.3 * sz, cy - 0.25 * sz, 0.35 * sz, 0, TAU); ctx.fill();
  ctx.restore();
}
// ember pools on the floors (world space, metres, y up): a molten blob lying on the wall it landed on, riding the ring,
// bubbling; then it cools to a dark crust with dying orange cracks, and crumbles away. Calm: no popping; Low: flat fills.
function drawPools(ctx, sim, t, calm) {
  if (!sim.salPools || !sim.salPools.length) return;
  const low = PERF.low, T0 = SPIT.pool + SPIT.crust;
  for (const P of sim.salPools) {
    const ring = sim.rings[P.ri];
    if (!ring) continue;
    const a = ring.body.getAngle() + P.la, side = P.ri === P.ch - 1 ? 1 : -1, r0 = ring.r + side * (RING_TH / 2 - 0.01), age = T0 - P.t;
    const grow = calm ? 1 : backOut(age / 0.28), ang = P.half * Math.max(0.05, grow), cool = P.t <= SPIT.crust ? 1 - P.t / SPIT.crust : 0, fade = Math.min(1, (P.t - SPIT.crust) / 0.8);
    const blob = (k, thick) => { // the blob's outline at k x its size: flat on the wall, domed into the channel
      ctx.beginPath();
      const N = 14;
      for (let i = 0; i <= N; i++) { const f = i / N, aa = a - ang * k + 2 * ang * k * f, r = r0 + side * thick * k * Math.pow(Math.sin(Math.PI * f), 0.55); ctx.lineTo(r * Math.cos(aa), r * Math.sin(aa)); }
      for (let i = N; i >= 0; i--) { const f = i / N, aa = a - ang * k + 2 * ang * k * f; ctx.lineTo(r0 * Math.cos(aa), r0 * Math.sin(aa)); }
      ctx.closePath();
    };
    ctx.save();
    if (cool <= 0) { // burning
      if (!low) { ctx.strokeStyle = `rgba(255,90,20,${0.3 * fade})`; ctx.lineWidth = 0.28; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(0, 0, r0 + side * 0.05, a - ang * 1.1, a + ang * 1.1); ctx.stroke(); }
      blob(1.06, 0.15); ctx.fillStyle = '#5a1606'; ctx.fill();
      blob(1, 0.14); ctx.fillStyle = rgb(mixA([150, 40, 10], [232, 66, 12], fade)); ctx.fill();
      blob(0.72, 0.1); ctx.fillStyle = rgb(mixA([190, 70, 20], [255, 154, 36], fade)); ctx.fill();
      blob(0.38, 0.06); ctx.fillStyle = `rgba(255,236,150,${0.95 * fade})`; ctx.fill();
      if (!low) for (let i = 0; i < 3; i++) { // bubbles swell and pop
        const c = calm ? 0.45 : (((t * 0.95 + i * 0.37 + P.k * 0.21) % 1) + 1) % 1, f = 0.25 + 0.25 * i, aa = a - ang + 2 * ang * f, rr = r0 + side * 0.07, bx = rr * Math.cos(aa), by = rr * Math.sin(aa);
        if (c < 0.85) { const br = 0.018 + 0.03 * c; ctx.fillStyle = `rgba(255,210,110,${0.9 * fade})`; ctx.beginPath(); ctx.arc(bx, by, br, 0, TAU); ctx.fill(); ctx.strokeStyle = `rgba(120,30,6,${0.7 * fade})`; ctx.lineWidth = 0.008; ctx.stroke(); }
        else { const q = (c - 0.85) / 0.15; ctx.strokeStyle = `rgba(255,230,150,${(1 - q) * fade})`; ctx.lineWidth = 0.012; ctx.beginPath(); ctx.arc(bx, by, 0.045 + 0.04 * q, 0, TAU); ctx.stroke(); }
      }
    } else { // the crust: dark, its cracks dying; at the end it crumbles off the wall
      const crumble = sstep((cool - 0.6) / 0.4);
      if (crumble < 0.02) {
        blob(1, 0.12); ctx.fillStyle = rgb(mixA([120, 40, 16], [58, 42, 36], sstep(cool * 1.6))); ctx.fill();
        ctx.strokeStyle = `rgba(255,140,40,${0.85 * (1 - sstep(cool / 0.7))})`; ctx.lineWidth = 0.014;
        for (const f of [0.3, 0.55, 0.75]) { const aa = a - ang + 2 * ang * f; ctx.beginPath(); ctx.moveTo(r0 * Math.cos(aa), r0 * Math.sin(aa)); const r = r0 + side * 0.09, ab = aa + 0.12 * ang; ctx.lineTo(r * Math.cos(ab), r * Math.sin(ab)); ctx.stroke(); }
      } else for (let i = 0; i < 5; i++) { // chunks fall away (down the screen) and shrink
        const f = 0.1 + 0.2 * i, aa = a - ang + 2 * ang * f, rr = r0 + side * 0.05, drop = 0.25 * crumble * crumble * (0.7 + 0.3 * (i % 2)), sz = 0.045 * (1 - crumble * 0.8);
        ctx.fillStyle = `rgba(62,46,40,${1 - crumble * 0.85})`; ctx.beginPath(); ctx.arc(rr * Math.cos(aa) + (i - 2) * 0.01 * crumble, rr * Math.sin(aa) - drop, sz, 0, TAU); ctx.fill();
      }
    }
    ctx.restore();
  }
}
// the egg a crawler has just noticed (its position), or null
function alertEgg(sim, C) {
  const e = C.ht >= 0 ? sim.eggs.find((x) => x.id === C.ht && x.alive && !x.saved) : null;
  return e ? e.body.getPosition() : null;
}
// the "!" over a crawler that has just noticed an egg: it pops up over the head, holds, and fades
function drawAlertMark(ctx, C, k) {
  const u = 1 - C.alT / BRAIN.alert, h = C.pts[Math.min(C.pts.length - 1, Math.round((0.2 * SAL.svl * C.size) / SAL.trail))], pop = u < 0.18 ? sstep(u / 0.18) * (1 + 0.25 * Math.sin(Math.PI * u / 0.18)) : 1, fade = 1 - sstep((u - 0.7) / 0.3);
  const s = 0.34 * k * pop, x = h.x * k, y = -h.y * k - (0.62 + 0.12 * sstep(u / 0.3)) * k;
  if (!(s > 0.5) || fade <= 0) return;
  ctx.save();
  ctx.globalAlpha *= fade;
  ctx.scale(1 / k, -1 / k); ctx.translate(x, y); // px, y down (the world ctx is y up)
  ctx.beginPath(); ctx.arc(0, 0, s, 0, TAU); ctx.fillStyle = '#fff6d6'; ctx.fill();
  ctx.lineWidth = Math.max(1.5, s * 0.14); ctx.strokeStyle = '#5a1a08'; ctx.stroke();
  ctx.fillStyle = '#d2340c';
  ctx.beginPath(); ctx.moveTo(-s * 0.17, -s * 0.66); ctx.lineTo(s * 0.17, -s * 0.66); ctx.lineTo(s * 0.09, s * 0.22); ctx.lineTo(-s * 0.09, s * 0.22); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.arc(0, s * 0.5, s * 0.14, 0, TAU); ctx.fill();
  ctx.restore();
}
