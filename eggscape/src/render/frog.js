// The frog (v3.3 M8, redrawn v3.5): crisp cel-shaded code art in the crawler family's style (dark outline, base + one hard
// shadow + one hard highlight, no light rim), seen from the side. A plump squat frog with big glossy eyes on top of the head,
// a wide smile, folded back legs with toe pads and a pale belly. It hops through gaps, plugs them, and snatches orbs and
// chicks with a thick, sticky tongue.
//
// drawFrog(ctx, x, y, s, t, o): feet point at (x, y) px (y down), s = body width px (the sim's FROG.w m * FROG_ART),
// the frog faces +x and "up" is -y (the game rotates it onto the ring surface, see drawFrogs). o (all optional):
//   face  +1 | -1 (mirror)           crouch 0..1 (coiled, ready to hop)   stretch 0..1 (airborne, legs trailing)
//   squash -0.3..1 (landing)         puff 0..1 (throat sac)               blink 0..1   gulp 0..1 (swallow progress, -1 off)
//   mouth 0..1 (open)                lick -1 | 0..1 (lip-lick progress)   tongue {x, y} tip in art units, or null
//   tout 1 | 0 (tongue going out | coming back)    prey(ctx, ux, uy) draws what the tip carries
//   scared 0..1 (wide eyes, sweat)   plug 0..1 (sitting in a gap: flat, belly through the opening)
//   look {x, y} pupils -1..1         lean rad (nose up/down)              shake px-ish wobble   um art units per metre
// 0.8.18 faces and the snatch (the owner: "charm and clear faces matter"):
//   greed 0..1 (eyes lock on and bulge, big glinting pupils, a drool drop)   smug 0..1 (sitting in a gap: lazy lids, a grin)
//   off 0..1 (offended after a bop: lids half down, brows slanted, a pout)   bonk 0..1 (tongue slapped a wall: eyes squeezed)
//   cheek 0..1.2 (stuffed cheeks)  cheekEgg(ctx, x, y, r) draws the held egg inside, under the stretched skin
//   spit 0..1 (an "O" of a mouth)  glow {col, a} (a swallowed orb shining through the belly)   burp 0..1 (a bubble)
// States drawn into the frog's own art (the shared creature-state look):
//   frozen 0..1 (ice shell grows in)  crack 0..1 (hairline cracks, shiver)   shards [{x,y,a,s,al}] (thaw pieces)
//   stun 0..1 (slack, spiral eyes, loose tongue, three stars)      zap 0..1 (jagged arcs and a flash, fades out)
// In game: drawFrogs() reads the sim (sim/frog.js) and derives every channel from the frog's phase and timers.
import { TAU } from '../sim/geom.js';
import { FROG, FROG_MODE } from '../sim/frog.js';
import { drawOrb } from './powers.js';
import { PERF } from '../perf.js';
import { drawKindChick } from './chicks.js';
import { drawChick } from './characters.js';
import { RING_MAT_BASE, drawEgg } from './world.js';
import { POWER_INFO } from './powers.js';

export const FROG_ART = 1.14; // 100 art units = FROG.w * FROG_ART metres (2026-12-18 mykee "a bit bigger": was 0.96)
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (v) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
const lerp = (a, b, k) => a + (b - a) * k;
const mod = (a, b) => ((a % b) + b) % b;
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

// Two skins, picked by contrast like thornLook(): a green tree frog on brown, dark, blue, red worlds; a golden-orange frog with
// dark spots and black eyes where the rings or the backdrop are green (bramble, jungle, vines), so it never melts into them.
const LINE0 = '#0b2012';
let LINE = LINE0; // the skin's outline (set per draw)
const COMMON = { pupil: '#0b1509', mouth: '#5e1426', tongue: '#ec4d70', tongueLo: '#bd2f55', tongueHi: '#ff9db4', sweat: '#a8e4ff', blush: 'rgba(255,112,136,0.55)' };
const SKINS = {
  tree: { ...COMMON, base: '#62c94a', shade: '#3d9a42', deep: '#2a6e35', hi: '#b4f07c', belly: '#f4f8c4', bellyLo: '#d3e594', spot: '#2f7d37', flank: '#f7a63a', eye: '#ffd23a', eyeLo: '#e8961a', pad: '#f3ffb0' },
  gold: { ...COMMON, line: '#2a0f06', base: '#ffb02e', shade: '#e8761a', deep: '#b04a10', hi: '#ffe28a', belly: '#fff3d0', bellyLo: '#f0d49a', spot: '#4a1c08', flank: '#8a3010', eye: '#4a2410', eyeLo: '#2a1408', pupil: '#070302', pad: '#fff0b8' },
};
// frozen: the skin's own colours pulled 55% toward ice
const ICE = '#bfe6ff', RIM = '#2f6f9e', ICE_LINE = '#16364f';
const hexRgb = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return [0.5, 0.5, 0.5]; const n = parseInt(m[1], 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
const mix = (a, b, k) => { const p = hexRgb(a), q = hexRgb(b); return '#' + [0, 1, 2].map((i) => Math.round((p[i] + (q[i] - p[i]) * k) * 255).toString(16).padStart(2, '0')).join(''); };
const ICED = {};
const iced = (name) => ICED[name] || (ICED[name] = Object.fromEntries(Object.entries(SKINS[name]).map(([k, v]) => [k, /^#[0-9a-f]{6}$/i.test(v) ? mix(v, ICE, 0.55) : v])));
let C = SKINS.tree;
const greenish = (h) => { const [r, g, b] = hexRgb(h); return g > r * 1.04 && g > b * 1.04 && g > 0.18; };
const LOOK = new Map();
export function frogSkin(theme, mat) {
  const key = (theme?.id || '') + '|' + (mat || '');
  let L = LOOK.get(key);
  if (L) return L;
  const P = theme?.palette || {}, ring = RING_MAT_BASE[mat] || P.ring?.base || '#8f8a83';
  L = greenish(ring) || (greenish(P.skyTop) && greenish(P.skyBottom)) ? 'gold' : 'tree';
  LOOK.set(key, L);
  return L;
}

// ---- joints (art units, y down, ground at y = 0, nose at +x): hip, knee, ankle, toe base. The pose blends rest / crouch / air.
const HIND = {
  rest: [[-20, -20], [6, -11], [-12, -4], [10, -1.5]],
  crouch: [[-21, -15], [5, -8], [-14, -3], [8, -1.5]],
  air: [[-20, -17], [-38, -14], [-54, -9], [-66, -4]],
};
const FORE = {
  rest: [[5, -22], [7, -12], [9, -2], [17, 0]],
  crouch: [[6, -15], [14, -9], [14, -2], [22, 0]],
  air: [[6, -22], [18, -24], [30, -22], [38, -18]],
};
const blendJ = (P, wc, wa) => P.rest.map((r, i) => [r[0] + (P.crouch[i][0] - r[0]) * wc + (P.air[i][0] - r[0]) * wa, r[1] + (P.crouch[i][1] - r[1]) * wc + (P.air[i][1] - r[1]) * wa]);
// the body is drawn in its own frame and tilted up about PV (a sitting frog): TILT0 at rest. These are the tongue's root inside the
// mouth and its exit at the lips, in the body's frame.
const PV = [-22, -6], TILT0 = 0.55, MOUTH_B = [30, -13], EXIT_B = [44, -14];
const rotAt = (tilt, [x, y]) => { const c = Math.cos(tilt), s = Math.sin(tilt), dx = x - PV[0], dy = y - PV[1]; return { x: PV[0] + dx * c + dy * s, y: PV[1] - dx * s + dy * c }; };
export const FROG_MOUTH = rotAt(TILT0, EXIT_B); // where the tongue leaves the lips (art units, resting pose)
export const FROG_ROOT = rotAt(TILT0, MOUTH_B);

function blinkAt(t, seed = 0) {
  const p = mod(t + seed * 1.7, 3.3 + seed * 0.6);
  return p < 0.18 ? Math.sin((p / 0.18) * Math.PI) : 0;
}
// a tapered capsule (circle ra at a, circle rb at b) as a path
function capPath(ctx, a, b, ra, rb) {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  ctx.beginPath();
  ctx.arc(a[0], a[1], ra, ang + Math.PI / 2, ang + Math.PI * 1.5);
  ctx.arc(b[0], b[1], rb, ang - Math.PI / 2, ang + Math.PI / 2);
  ctx.closePath();
}
// a plump limb piece: hard shadow crescent below, one hard highlight stripe above, dark outline
function plump(ctx, a, b, ra, rb, o, fill, shade, hi) {
  capPath(ctx, a, b, ra, rb);
  ctx.fillStyle = shade; ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.translate(-0.7, -Math.max(ra, rb) * 0.36);
  capPath(ctx, a, b, ra, rb);
  ctx.fillStyle = fill; ctx.fill();
  ctx.restore();
  if (hi) {
    const n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / n, ny = -(b[0] - a[0]) / n; // up-side normal
    ctx.beginPath();
    ctx.moveTo(lerp(a[0], b[0], 0.22) + nx * ra * 0.5, lerp(a[1], b[1], 0.22) + ny * ra * 0.5);
    ctx.lineTo(lerp(a[0], b[0], 0.7) + nx * rb * 0.5, lerp(a[1], b[1], 0.7) + ny * rb * 0.5);
    ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1.6, Math.min(ra, rb) * 0.34); ctx.strokeStyle = hi; ctx.stroke();
  }
  if (o > 0) { capPath(ctx, a, b, ra, rb); ctx.lineWidth = o; ctx.strokeStyle = LINE; ctx.stroke(); }
}
function disc(ctx, x, y, r, o, fill) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = o; ctx.strokeStyle = LINE; ctx.stroke(); }
// splayed toes ending in round pads (the tree frog's sticky fingertips)
// sil: the silhouette pass (every toe and pad as one dark shape, grown by the line width); else the fills on top
function toes(ctx, wx, wy, n, len, w, pr, o, spread = 0.36, sil = false) {
  const tip = (i) => { const a = (i - (n - 1) / 2) * spread; return [wx + Math.cos(a) * len, wy + Math.sin(a) * len * 0.55]; };
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const [tx, ty] = tip(i);
    ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(tx, ty);
    ctx.lineWidth = sil ? w + o * 2 : w; ctx.strokeStyle = sil ? LINE : C.base; ctx.stroke();
  }
  for (let i = 0; i < n; i++) {
    const [tx, ty] = tip(i);
    ctx.beginPath(); ctx.arc(tx, ty, sil ? pr + o : pr, 0, TAU); ctx.fillStyle = sil ? LINE : C.pad; ctx.fill();
  }
}
function star(ctx, x, y, r, rot, o, fill) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = rot + (i / 10) * TAU - Math.PI / 2, d = i % 2 ? r * 0.46 : r; i ? ctx.lineTo(x + d * Math.cos(a), y + d * Math.sin(a)) : ctx.moveTo(x + d * Math.cos(a), y + d * Math.sin(a)); }
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = o * 0.8; ctx.strokeStyle = LINE; ctx.lineJoin = 'round'; ctx.stroke();
}

// 0.8.21 the tongue (the owner: "animate the frog tongue properly"): a frog's, fast and sticky. A thin pink shaft along a
// slightly curved line with a travelling wave, ending in a fat club of a tip (ink outline of the frog's own line weight, a
// wet highlight). root/tp in art units. k: mode 'out' (flying: the club stretches along its path), 'stick' (the pad squashes
// on the prey and wraps it), 'reel' (shortening fast, slack wobble), 'slap' (flat on a wall), 'lick' (the lip-lick tell),
// 'loll' (hanging out, dizzy); w = shaft width (never under 18 units: 6 px at phone scale), R = club radius, e = 0..1 out,
// t = time, burst 0..1 (an impact burst at the tip), pr = prey radius, prey(ctx, ux, uy) draws the catch at the tip.
function tongue(ctx, root, tp, o, k) {
  const dx = tp.x - root[0], dy = tp.y - root[1], len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, nx = uy, ny = -ux;
  const md = k.mode, w = k.w, R = k.R, t = k.t || 0;
  // the line: a gentle upward bow, plus a wave running from the mouth to the tip (bigger and looser while it reels in)
  const bow = (md === 'lick' ? 0.2 : md === 'loll' ? -0.24 : md === 'reel' ? 0.04 : md === 'slap' ? 0.05 : 0.09) * len;
  const amp = md === 'out' ? Math.min(7, 0.06 * len) * (1 - 0.6 * (k.e || 0)) : md === 'reel' ? Math.min(12, 0.12 * len) * (0.4 + 0.6 * (k.e || 0)) : md === 'stick' ? 2.5 : md === 'slap' ? 5 : 0;
  const N = 18, pts = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N, env = Math.sin(Math.PI * u);
    const off = bow * 4 * u * (1 - u) + amp * env * Math.sin(TAU * (u * 1.4 - t * (md === 'reel' ? 7 : 5)));
    pts.push({ x: root[0] + dx * u + nx * off, y: root[1] + dy * u + ny * off });
  }
  pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(N, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; p.nx = (b.y - a.y) / l; p.ny = -(b.x - a.x) / l; const u = i / N; p.h = (w * (1.2 - 0.25 * Math.min(1, u * 2.2)) + (u > 0.8 ? (u - 0.8) * 5 * (R * 0.9 - w) * 0.5 : 0)) / 2 * (u < 0.12 ? 0.6 + 0.4 * (u / 0.12) : 1); });
  const shaft = () => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x + p.nx * p.h, p.y + p.ny * p.h) : ctx.moveTo(p.x + p.nx * p.h, p.y + p.ny * p.h))); for (let i = N; i >= 0; i--) ctx.lineTo(pts[i].x - pts[i].nx * pts[i].h, pts[i].y - pts[i].ny * pts[i].h); ctx.closePath(); };
  const line = (off, from, to) => { ctx.beginPath(); for (let i = from; i <= to; i++) { const p = pts[i]; i === from ? ctx.moveTo(p.x + p.nx * p.h * off, p.y + p.ny * p.h * off) : ctx.lineTo(p.x + p.nx * p.h * off, p.y + p.ny * p.h * off); } };
  // the shaft: the darker underside, the lit pink top, a wet streak
  shaft(); ctx.fillStyle = C.tongueLo; ctx.fill();
  ctx.save(); ctx.clip();
  line(0.42, 0, N); ctx.lineCap = 'round'; ctx.lineWidth = w * 0.75; ctx.strokeStyle = C.tongue; ctx.stroke();
  line(0.5, 1, N - 3); ctx.lineWidth = Math.max(2.4, w * 0.16); ctx.strokeStyle = C.tongueHi; ctx.stroke();
  ctx.restore();
  ctx.lineWidth = o; ctx.strokeStyle = LINE; ctx.lineJoin = 'round'; line(1, 0, N); ctx.stroke(); line(-1, 0, N); ctx.stroke(); // its two edges only: the root runs on into the mouth
  // the club: its axis follows the shaft's end
  const q = pts[N], qa = pts[N - 2], ax = q.x - qa.x, ay = q.y - qa.y, al = Math.hypot(ax, ay) || 1, ang = Math.atan2(ay / al, ax / al);
  const club = (rx, ry, cx, cy) => {
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang);
    ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, TAU); ctx.fillStyle = C.tongueLo; ctx.fill();
    ctx.save(); ctx.clip(); ctx.beginPath(); ctx.ellipse(-rx * 0.12, -ry * 0.22, rx * 0.98, ry * 0.9, 0, 0, TAU); ctx.fillStyle = C.tongue; ctx.fill(); ctx.restore();
    ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, TAU); ctx.lineWidth = o; ctx.strokeStyle = LINE; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(rx * 0.1, -ry * 0.45, rx * 0.36, ry * 0.18, 0, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.85; ctx.fill(); ctx.globalAlpha = 1; // the wet glint
    ctx.beginPath(); ctx.arc(rx * 0.45, -ry * 0.12, Math.max(1.2, ry * 0.08), 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.restore();
  };
  if (md === 'slap') { // flat on the wall: a pancake across the line, two wet splats
    club(R * 0.5, R * 1.45, q.x, q.y);
    ctx.fillStyle = C.tongueHi; ctx.strokeStyle = LINE; ctx.lineWidth = o * 0.6;
    for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(q.x + nx * sd * R * 1.9 + ux * 2, q.y + ny * sd * R * 1.9 + uy * 2, R * 0.22, 0, TAU); ctx.fill(); ctx.stroke(); }
  } else if ((md === 'stick' || md === 'reel') && k.prey) { // the pad wraps the catch: the prey, then the pad cupped round its near side
    const pr = k.pr || R, cx = q.x + ux * pr * 0.75, cy = q.y + uy * pr * 0.75;
    k.prey(ctx, cx, cy);
    const sq = md === 'stick' ? 1 : 0.85, a0 = ang + Math.PI, wr = 1.15 * sq;
    ctx.save(); ctx.translate(cx, cy);
    const cup = () => { ctx.beginPath(); ctx.arc(0, 0, pr + R * 0.45, a0 - wr, a0 + wr); ctx.arc(0, 0, pr - R * 0.25, a0 + wr, a0 - wr, true); ctx.closePath(); };
    cup(); ctx.fillStyle = C.tongue; ctx.fill();
    ctx.save(); cup(); ctx.clip(); ctx.beginPath(); ctx.arc(0, 0, pr - R * 0.25, 0, TAU); ctx.lineWidth = R * 0.5; ctx.strokeStyle = C.tongueLo; ctx.stroke(); ctx.restore();
    cup(); ctx.lineWidth = o; ctx.strokeStyle = LINE; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, pr + R * 0.15, a0 - wr * 0.55, a0 - wr * 0.1); ctx.lineWidth = Math.max(2, R * 0.16); ctx.strokeStyle = C.tongueHi; ctx.lineCap = 'round'; ctx.stroke();
    ctx.restore();
    club(R * 0.62, R * 0.95, q.x - ux * R * 0.1, q.y - uy * R * 0.1); // the root of the pad, squashed against it
  } else if (md === 'out') club(R * (1 + 0.3 * (1 - (k.e || 0))), R * (0.95 - 0.12 * (1 - (k.e || 0))), q.x, q.y); // stretched along its flight
  else club(R, R * 0.9, q.x, q.y);
  if (k.burst > 0 && k.burst < 1) { // the impact: short ink-edged strokes round the tip
    const b = k.burst, r0 = R * (1.3 + 0.9 * b), r1 = R * (1.9 + 1.4 * b) + (k.pr || 0) * 0.4;
    ctx.save(); ctx.globalAlpha = 1 - b * b; ctx.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const a = ang + Math.PI + (i - 3) * 0.42, x0 = q.x + ux * (k.pr || 0) * 0.6 + Math.cos(a) * r0, y0 = q.y + uy * (k.pr || 0) * 0.6 + Math.sin(a) * r0, x1 = q.x + ux * (k.pr || 0) * 0.6 + Math.cos(a) * r1, y1 = q.y + uy * (k.pr || 0) * 0.6 + Math.sin(a) * r1;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineWidth = o * 2.1; ctx.strokeStyle = LINE; ctx.stroke(); ctx.lineWidth = o * 1.1; ctx.strokeStyle = '#fff2a8'; ctx.stroke();
    }
    ctx.restore();
  }
}

// 0.8.18 the stuffed cheeks: the throat blown round an egg. The egg (cheekEgg) is drawn inside, then the skin goes over it
// thin enough for the egg's worried face to show through; a shade, a shine and stretch marks on top. Body frame units.
export const CHEEK = { x: 31, y: -6 };
function drawCheek(ctx, k, o, egg) {
  const rx = 5 + 20 * k, ry = 4 + 19 * k, cx = CHEEK.x + 2 * k, cy = CHEEK.y + 2 * k;
  const shape = () => { ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0.2, 0, TAU); };
  shape(); ctx.fillStyle = C.bellyLo; ctx.fill();
  if (egg && k > 0.45) { ctx.save(); shape(); ctx.clip(); egg(ctx, cx, cy + 1, ry * 0.92); ctx.restore(); }
  ctx.save(); ctx.globalAlpha = egg && k > 0.45 ? 0.3 : 1; shape(); ctx.fillStyle = C.belly; ctx.fill(); ctx.restore();
  ctx.save(); shape(); ctx.clip(); // a hard shade crescent underneath, a shine on top
  ctx.globalAlpha = 0.5; ctx.fillStyle = C.bellyLo; ctx.beginPath(); ctx.ellipse(cx + rx * 0.15, cy + ry * 0.75, rx * 1.1, ry * 0.5, 0.2, 0, TAU); ctx.fill();
  ctx.globalAlpha = 0.85; ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(cx - rx * 0.35, cy - ry * 0.5, rx * 0.32, ry * 0.15, -0.35, 0, TAU); ctx.fill();
  ctx.restore();
  shape(); ctx.lineWidth = o; ctx.strokeStyle = LINE; ctx.stroke();
  if (k > 0.7) { ctx.strokeStyle = C.bellyLo; ctx.lineWidth = 1.3; for (const a of [-0.5, 0.15]) { ctx.beginPath(); ctx.arc(cx, cy, rx * 0.86, a, a + 0.35); ctx.stroke(); } } // stretch marks
}

export function drawFrog(ctx, x, y, s, t = 0, op = {}) {
  if (!(s > 0)) return;
  if (!op.inner && (op.frozen > 0 || op.zap > 0) && typeof document !== 'undefined') { drawFrogShell(ctx, x, y, s, t, op); return; }
  const face = op.face < 0 ? -1 : 1, crouch = clamp(op.crouch || 0, 0, 1), st = clamp(op.stretch || 0, 0, 1);
  const stun = clamp(op.stun || 0, 0, 1), q = (op.squash || 0) + 0.3 * stun;
  const plug = clamp(op.plug || 0, 0, 1), puff = clamp(op.puff || 0, 0, 1), scared = clamp(op.scared || 0, 0, 1);
  const mouth = clamp(Math.max(op.mouth || 0, 0.5 * stun), 0, 1), gulp = op.gulp == null ? -1 : op.gulp, lick = op.lick == null ? -1 : op.lick;
  const look = op.look || { x: 0.3, y: 0 }, tip = op.tongue || null;
  const greed = clamp(op.greed || 0, 0, 1), smug = clamp(op.smug || 0, 0, 1) * (1 - stun), off = clamp(op.off || 0, 0, 1) * (1 - stun), bonk = clamp(op.bonk || 0, 0, 1);
  const cheek = clamp(op.cheek || 0, 0, 1.3), spit = op.spit == null ? -1 : clamp(op.spit, 0, 1);
  // 2026-12-18 (mykee: "make it furious"): its resting face is a scowl (slanted lids, heavy brows, a frown, steam from
  // the nostrils); fear, a daze, a smug sit or greed take over the face when they come
  const fury = clamp(op.fury ?? 1, 0, 1) * (1 - scared) * (1 - stun) * (1 - smug) * (1 - 0.6 * greed);
  const U = s / 100, o = clamp(1.9 / U, 2.8, 7);
  const skinName = SKINS[op.skin] ? op.skin : 'tree', ice = op.tint === 'ice';
  C = ice ? iced(skinName) : SKINS[skinName];
  LINE = ice ? ICE_LINE : C.line || LINE0;
  ctx.save();
  try {
    ctx.translate(x, y);
    ctx.scale(U * face * clamp(op.sx ?? 1, 0.05, 1), U); // 0.8.21: sx < 1 while it turns round (the about-face)
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const idle = Math.sin(t * 2.4 + (op.id || 0));
    // ground shadow (not in a gap: there the ring is under it)
    if (plug < 0.5 && !op.inner) { ctx.fillStyle = `rgba(10,30,14,${0.28 * (1 - st) * (1 - plug * 2)})`; ctx.beginPath(); ctx.ellipse(-2, 1.5, 48 + 6 * q, 5, 0, 0, TAU); ctx.fill(); }
    if (op.lift || op.recoil) ctx.translate(-9 * (op.recoil || 0), -(op.lift || 0)); // 0.8.21: the hop-turn's lift; the jolt back when the tongue strikes
    // global pose: tilt (nose up/down), then squash and stretch about the ground / the body's middle
    const slack = stun * Math.sin(t * 2.1 + (op.id || 0));
    ctx.translate(0, -17 * st);
    ctx.rotate((op.lean || 0) + stun * (0.1 + 0.05 * slack));
    ctx.translate(op.shake ? Math.sin(t * 52) * op.shake : 0, 0);
    ctx.translate(0, 17 * st);
    const sy = (1 - 0.15 * crouch - 0.1 * plug - 0.26 * q + 0.02 * stun * slack) * (1 + 0.012 * idle * (1 - stun)) * (1 - 0.1 * st), sx = (1 + 0.07 * crouch + 0.05 * plug + 0.2 * q) * (1 + 0.1 * st);
    ctx.translate(0, -17 * st); ctx.scale(sx, sy); ctx.translate(0, 17 * st);
    // far stars of the stun circle pass behind the head
    const stars = (back) => {
      if (!(stun > 0.05)) return;
      for (let i = 0; i < 3; i++) {
        const th = t * 3.4 + (i / 3) * TAU, d = Math.sin(th);
        if ((d < 0) !== back) continue;
        const sx2 = 4 + Math.cos(th) * 34, sy2 = -70 - Math.cos(th) * 6 + d * 9, r = 10 + 2 * d;
        ctx.globalAlpha = stun;
        star(ctx, sx2, sy2, r, t * 2 + i, o, '#ffe14a');
        ctx.globalAlpha = 1;
      }
    };
    stars(true);
    if (plug > 0) { // the belly hangs through the opening
      ctx.save(); ctx.globalAlpha = plug; ctx.beginPath(); ctx.ellipse(-3, -2, 42, 13, 0, 0, TAU); ctx.fillStyle = C.bellyLo; ctx.fill(); ctx.lineWidth = o; ctx.strokeStyle = LINE; ctx.stroke(); ctx.restore();
    }
    const wa = st, wc = clamp(crouch + 0.55 * plug, 0, 1) * (1 - st);
    const H = blendJ(HIND, wc, wa), F = blendJ(FORE, wc * 0.8, wa);

    // eyes: big, glossy, on top of the head. The far one sits behind the near one, a size smaller.
    const lid = Math.max(op.blink || 0, gulp >= 0 ? sstep((gulp - 0.05) / 0.2) * (1 - sstep((gulp - 0.7) / 0.25)) : 0);
    const eyeSink = gulp >= 0 ? 5 * Math.sin(Math.PI * clamp(gulp, 0, 1)) : 0, bulge = 1 + 0.16 * scared + 0.24 * greed;
    const eyeAt = (ex, ey, er, far) => {
      ey += eyeSink;
      const R = er * bulge;
      ctx.beginPath(); ctx.ellipse(ex, ey + er * 0.62, er * 1.12, er * 0.55, 0, 0, TAU); ctx.fillStyle = far ? C.shade : C.base; ctx.fill(); // the socket bump the eye pops out of
      ctx.save();
      ctx.beginPath(); ctx.arc(ex, ey, R, 0, TAU);
      ctx.fillStyle = stun > 0.3 ? '#fffbe8' : far ? C.eyeLo : C.eye; ctx.fill();
      ctx.lineWidth = o; ctx.strokeStyle = LINE; ctx.stroke();
      ctx.clip();
      if (bonk > 0.3 && stun <= 0.3) { // squeezed shut: the lid over it all, a tight ">" crease
        ctx.fillStyle = far ? C.shade : C.base; ctx.fillRect(ex - R * 1.4, ey - R * 1.4, R * 2.8, R * 2.8);
        ctx.strokeStyle = LINE; ctx.lineWidth = o * 0.9; ctx.beginPath(); ctx.moveTo(ex - R * 0.55, ey - R * 0.45); ctx.lineTo(ex + R * 0.35, ey); ctx.lineTo(ex - R * 0.55, ey + R * 0.45); ctx.stroke();
        ctx.restore();
        ctx.beginPath(); ctx.arc(ex, ey, R, 0, TAU); ctx.lineWidth = o; ctx.strokeStyle = LINE; ctx.stroke();
        return;
      }
      if (stun > 0.3) { // spiral eyes: a dark spiral, slowly turning
        ctx.beginPath();
        for (let a = 0; a < TAU * 2.2; a += 0.25) { const rr = (a / (TAU * 2.2)) * R * 0.82, aa = a - t * 3 * (far ? -1 : 1); a ? ctx.lineTo(ex + rr * Math.cos(aa), ey + rr * Math.sin(aa)) : ctx.moveTo(ex, ey); }
        ctx.lineWidth = Math.max(1.6, R * 0.2); ctx.strokeStyle = LINE; ctx.stroke();
      } else {
        // iris: the lower half a shade darker (a hard cel crescent), then a big round pupil that follows `look`
        if (!far) { ctx.fillStyle = C.eyeLo; ctx.beginPath(); ctx.arc(ex, ey + R * 0.28, R * 0.98, 0, Math.PI); ctx.fill(); ctx.beginPath(); ctx.arc(ex, ey, R, 0, TAU); ctx.fillStyle = C.eye; ctx.save(); ctx.clip(); ctx.beginPath(); ctx.arc(ex - R * 0.1, ey - R * 0.12, R * 0.98, 0, TAU); ctx.fill(); ctx.restore(); }
        const pr = R * (0.62 - 0.2 * scared + 0.1 * greed - 0.12 * fury), px = ex + look.x * R * 0.3, py = ey + look.y * R * 0.26;
        ctx.fillStyle = C.pupil; ctx.beginPath(); ctx.ellipse(px, py, pr * (far ? 0.85 : 1), pr * 0.96, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.beginPath(); ctx.arc(px - pr * 0.36, py - pr * 0.4, pr * (far ? 0.26 : 0.34), 0, TAU); ctx.fill(); // the glossy glint
        if (!far) { ctx.beginPath(); ctx.arc(px + pr * 0.42, py + pr * 0.38, pr * 0.14, 0, TAU); ctx.fill(); }
        if (greed > 0.3 && !far) { ctx.beginPath(); ctx.arc(px + pr * 0.2, py - pr * 0.5, pr * 0.16 * greed, 0, TAU); ctx.fill(); } // a greedy sparkle
      }
      // the eyelid slides down from the top (a blink, or shut for a gulp); the brow ridge always covers a bit
      const cover = clamp(0.1 - 0.1 * scared - 0.1 * greed + lid * 0.95 + 0.3 * stun + 0.42 * off + 0.36 * smug + 0.2 * fury, 0, 1.1);
      ctx.save(); ctx.translate(ex, ey); ctx.rotate(0.42 * fury * (1 - lid)); ctx.translate(-ex, -ey); // the scowl: the lid slants down toward the nose
      ctx.fillStyle = far ? C.shade : C.base;
      ctx.fillRect(ex - R * 1.6, ey - R * 1.6, R * 3.2, R * (0.4 + cover * 1.8));
      ctx.fillStyle = far ? C.deep : C.shade;
      ctx.fillRect(ex - R * 1.6, ey - R * 1.6 + R * (0.4 + cover * 1.8) - 2.4, R * 3.2, 2.4);
      ctx.restore();
      if (lid > 0.5 || stun > 0.3) { ctx.strokeStyle = LINE; ctx.lineWidth = o * 0.8; ctx.beginPath(); ctx.moveTo(ex - R * 0.9, ey + R * 0.05); ctx.quadraticCurveTo(ex, ey + R * 0.5, ex + R * 0.9, ey + R * 0.05); ctx.stroke(); }
      ctx.restore();
      ctx.beginPath(); ctx.arc(ex, ey, R, 0, TAU); ctx.lineWidth = o; ctx.strokeStyle = LINE; ctx.stroke();
      const browK = Math.max(off, fury * (1 - lid));
      if (browK > 0.05) { // the brow: a heavy wedge slanted down toward the nose (offended, or the resting scowl)
        ctx.save(); ctx.globalAlpha *= clamp(browK * 2, 0, 1); ctx.fillStyle = LINE;
        const bx0 = ex - R * 1.0, by0 = ey - R * (1.2 - 0.05 * fury), bx1 = ex + R * 0.95, by1 = ey - R * (0.8 - 0.32 * fury);
        ctx.beginPath(); ctx.moveTo(bx0, by0 - o * 0.4); ctx.quadraticCurveTo((bx0 + bx1) / 2, (by0 + by1) / 2 - o * 1.4, bx1, by1 - o * 1.1);
        ctx.lineTo(bx1 - o * 0.3, by1 + o * 0.6); ctx.quadraticCurveTo((bx0 + bx1) / 2, (by0 + by1) / 2 + o * 0.2, bx0, by0 + o * 0.35); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    };
    // ---- body and head, tilted up on the straight arms like a sitting frog (drawn in the body's own frame) ----
    const tilt = (0.55 - 0.27 * crouch - 0.2 * plug - 0.28 * stun) * (1 - st) + 0.08 * st;
    const rot = (x, y) => { const c = Math.cos(tilt), s = Math.sin(tilt), dx = x - PV[0], dy = y - PV[1]; return [PV[0] + dx * c + dy * s, PV[1] - dx * s + dy * c]; };
    const body = () => {
      ctx.beginPath();
      ctx.moveTo(-30, -4);
      ctx.bezierCurveTo(-39, -10, -37, -26, -24, -31);
      ctx.bezierCurveTo(-12, -36, 4, -37, 18, -35);
      ctx.bezierCurveTo(30, -34, 40, -30, 43, -22);
      ctx.bezierCurveTo(45, -16, 42, -11, 36, -9);
      ctx.bezierCurveTo(28, -5, 18, -2, 6, -1);
      ctx.bezierCurveTo(-8, 1, -24, 0, -30, -4);
      ctx.closePath();
    };
    const [hh, hk, ha, ht] = H, [fs, fe, fw, ft] = F;
    // 2026-12-18 (mykee: "build the frog properly rather than attaching things limb by limb ... one body"): ONE outline round
    // the whole frog. Every piece is first laid down as a dark shape grown by the line width, then the pieces are filled on
    // top without their own outlines, so the head, the eye bumps, the haunch, the arm and the feet read as one body.
    {
      ctx.save(); ctx.fillStyle = LINE; ctx.strokeStyle = LINE; ctx.lineWidth = o * 2; ctx.lineJoin = 'round';
      const both = () => { ctx.fill(); ctx.stroke(); };
      ctx.save(); ctx.translate(PV[0], PV[1]); ctx.rotate(-tilt); ctx.translate(-PV[0], -PV[1]);
      body(); both();
      for (const [ex, ey, er] of [[32, -37, 8.8], [16, -40, 11.5]]) {
        const yy = ey + eyeSink; ctx.beginPath(); ctx.ellipse(ex, yy + er * 0.62, er * 1.12, er * 0.55, 0, 0, TAU); both();
        ctx.beginPath(); ctx.arc(ex, yy, er * bulge, 0, TAU); both();
      }
      ctx.restore();
      for (const [a, b, ra, rb] of [[ha, ht, 5, 4.2], [hk, ha, 7, 5.5], [hh, hk, 15, 8.5], [fs, fe, 7, 5.8], [fe, fw, 5.8, 5]]) { capPath(ctx, a, b, ra, rb); both(); }
      toes(ctx, ht[0], ht[1], 4, 10, 4.2, 3.5, o, 0.34, true);
      toes(ctx, ft[0] - 1, ft[1] - 1, 3, 7, 3.6, 3.1, o, 0.42, true);
      ctx.restore();
    }
    ctx.save();
    ctx.translate(PV[0], PV[1]); ctx.rotate(-tilt); ctx.translate(-PV[0], -PV[1]);
    eyeAt(32, -37, 8.8, true);
    body();
    ctx.fillStyle = C.shade; ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = C.base; ctx.beginPath(); ctx.ellipse(4, -34, 50, 21, -0.1, 0, TAU); ctx.fill(); // lit back, the shadow stays underneath
    ctx.fillStyle = C.hi; ctx.beginPath(); ctx.ellipse(-8, -32, 18, 2.8, -0.12, 0, TAU); ctx.fill(); // highlight along the spine
    ctx.fillStyle = C.spot; // mottled spots
    for (const [px, py, pr] of [[-14, -27, 4], [-2, -32, 3.2], [-28, -16, 3], [10, -33, 2.6], [-18, -20, 2.6]]) { ctx.beginPath(); ctx.ellipse(px, py, pr * 1.2, pr, 0.4, 0, TAU); ctx.fill(); }
    // pale belly and throat: one hard-edged scoop along the bottom
    ctx.beginPath(); ctx.moveTo(50, -12); ctx.bezierCurveTo(32, -10, 12, -12, -6, -10); ctx.bezierCurveTo(-20, -8, -32, -8, -42, -4); ctx.lineTo(-42, 8); ctx.lineTo(50, 8); ctx.closePath();
    ctx.fillStyle = C.belly; ctx.fill();
    ctx.beginPath(); ctx.moveTo(-42, 1); ctx.bezierCurveTo(-16, -2, 18, -4, 50, -5); ctx.lineTo(50, 8); ctx.lineTo(-42, 8); ctx.closePath();
    ctx.fillStyle = C.bellyLo; ctx.fill();
    if (op.glow && op.glow.a > 0.01) { // 0.8.18: the swallowed orb shines through the belly
      const g = ctx.createRadialGradient(4, -5, 1, 4, -5, 26), c0 = op.glow.col;
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.25, c0); g.addColorStop(0.7, c0 + '88'); g.addColorStop(1, c0 + '00');
      ctx.globalAlpha = op.glow.a; ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(4, -5, 30, 12, 0, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    // cheek blush (an angry flush when it scowls) and ear drum
    ctx.beginPath(); ctx.ellipse(17, -18.5, 5 + 1.2 * fury, 3.2 + 0.8 * fury, 0.1, 0, TAU); ctx.fillStyle = fury > 0.4 ? 'rgba(255,64,64,0.55)' : C.blush; ctx.fill();
    ctx.beginPath(); ctx.arc(1, -25, 5.2, 0, TAU); ctx.fillStyle = C.shade; ctx.fill(); ctx.lineWidth = o * 0.8; ctx.strokeStyle = LINE; ctx.stroke();
    ctx.beginPath(); ctx.arc(0.6, -25.4, 2.6, 0, TAU); ctx.fillStyle = C.base; ctx.fill();

    // throat sac (under the chin): pulses when idle, swells before a hop, a lump travels down it when swallowing
    const idlePulse = 0.08 + 0.06 * (0.5 + 0.5 * Math.sin(t * 2.6 + (op.id || 0))), pf = Math.max(puff, idlePulse);
    const sacX = 28, sacY = -5 + 2 * pf, sr = 5 + 11 * pf;
    if (cheek < 0.35) {
    ctx.beginPath(); ctx.ellipse(sacX, sacY, sr * 1.05, sr * (0.8 + 0.12 * pf), 0.15, 0, TAU);
    ctx.fillStyle = C.belly; ctx.fill(); ctx.lineWidth = o; ctx.strokeStyle = LINE; ctx.stroke();
    ctx.save(); ctx.clip(); ctx.fillStyle = C.bellyLo; ctx.beginPath(); ctx.ellipse(sacX + sr * 0.15, sacY + sr * 0.5, sr * 1.1, sr * 0.5, 0.15, 0, TAU); ctx.fill(); ctx.restore();
    if (pf > 0.45) { ctx.strokeStyle = C.bellyLo; ctx.lineWidth = 1.4; for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(sacX - sr * 0.6, sacY + i * sr * 0.28); ctx.quadraticCurveTo(sacX, sacY + i * sr * 0.28 + 3, sacX + sr * 0.6, sacY + i * sr * 0.28); ctx.stroke(); } }
    if (gulp >= 0 && gulp < 1) { // the swallowed lump rolls down the throat: a bulge that stretches the skin
      const u = sstep(gulp / 0.75), lx = lerp(36, 22, u), ly = lerp(-12, -4, u), lr = lerp(8.5, 6, u);
      ctx.beginPath(); ctx.ellipse(lx, ly, lr * 1.08, lr, 0.2, 0, TAU); ctx.fillStyle = C.belly; ctx.fill(); ctx.lineWidth = o; ctx.strokeStyle = LINE; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(lx - lr * 0.25, ly - lr * 0.3, lr * 0.45, lr * 0.28, 0.2, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.8; ctx.fill(); ctx.globalAlpha = 1;
    }
    } // (no sac to see under stuffed cheeks)

    // mouth: a wide smile; open, the lower jaw drops and a dark red cavity shows
    const mO = Math.max(mouth, tip ? 0.95 : 0, lick >= 0 ? 0.3 : 0);
    const lipTop = () => { ctx.moveTo(43.5, -18.5); ctx.quadraticCurveTo(28, -13.5, 8, -15); };
    const ooh = spit >= 0 ? Math.sin(Math.PI * clamp((spit - 0.3) / 0.6, 0, 1)) : 0; // the spit: lips pursed into an O
    if (ooh > 0.05) {
      ctx.beginPath(); lipTop(); ctx.quadraticCurveTo(3, -15.5, 0, -21); ctx.lineWidth = o * 0.9; ctx.strokeStyle = LINE; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(45, -14, 3 + 4 * ooh, 3.5 + 4.5 * ooh, 0.2, 0, TAU); ctx.fillStyle = C.mouth; ctx.fill(); ctx.lineWidth = o; ctx.strokeStyle = LINE; ctx.stroke();
    } else if (off > 0.3 && mO <= 0.04) { // a pout: a short line turned down at the corner
      ctx.beginPath(); ctx.moveTo(43, -17); ctx.quadraticCurveTo(32, -15.5, 22, -14.5); ctx.quadraticCurveTo(17, -14, 14, -11.5); ctx.lineWidth = o * 0.9; ctx.strokeStyle = LINE; ctx.stroke();
    } else if (mO > 0.04) {
      const jaw = (tip ? 9.5 : 6.5) * mO; // 0.8.21: wide open for the shot
      ctx.beginPath(); lipTop(); ctx.lineTo(7, -11); ctx.quadraticCurveTo(26, -9.5 + jaw * 0.7, 40, -9.5 + jaw); ctx.closePath();
      ctx.fillStyle = C.mouth; ctx.fill();
      ctx.beginPath(); ctx.moveTo(7, -11); ctx.quadraticCurveTo(26, -9.5 + jaw * 0.7, 40, -9.5 + jaw); ctx.bezierCurveTo(41, -5 + jaw, 36, -1 + jaw * 0.6, 28, -1.5); ctx.lineTo(8, -2); ctx.closePath();
      ctx.fillStyle = C.belly; ctx.fill(); ctx.lineWidth = o; ctx.strokeStyle = LINE; ctx.stroke();
      ctx.beginPath(); lipTop(); ctx.lineWidth = o; ctx.strokeStyle = LINE; ctx.stroke();
    } else if (fury > 0.4) { // the scowl: the long lip turned down hard at the corner, a crease above it
      ctx.beginPath(); ctx.moveTo(43.5, -18.5); ctx.quadraticCurveTo(28, -15.5, 10, -14.5); ctx.quadraticCurveTo(4, -14, 2, -9.5); ctx.lineWidth = o * 1.05; ctx.strokeStyle = LINE; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(8, -19.5); ctx.quadraticCurveTo(4.5, -18.5, 3, -15.5); ctx.lineWidth = o * 0.6; ctx.stroke();
    } else {
      ctx.beginPath(); lipTop(); ctx.quadraticCurveTo(3, -15.5, 0, -21); ctx.lineWidth = o * 0.9; ctx.strokeStyle = LINE; ctx.stroke();
      if (smug > 0.3) { ctx.beginPath(); ctx.moveTo(2.5, -23.5); ctx.quadraticCurveTo(-1, -22, -1.5, -18); ctx.lineWidth = o * 0.7; ctx.stroke(); } // the grin's dimple
    }
    if (greed > 0.4 && !tip) { // a drool drop at the lip
      const dd = 3 + 3 * greed;
      ctx.beginPath(); ctx.moveTo(36, -11); ctx.quadraticCurveTo(37.5, -11 + dd, 36 + 0.1, -10 + dd * 1.4); ctx.quadraticCurveTo(34.5, -11 + dd, 36, -11);
      ctx.fillStyle = '#d6f4ff'; ctx.fill(); ctx.lineWidth = o * 0.55; ctx.strokeStyle = LINE; ctx.stroke();
    }
    if (cheek > 0.02) drawCheek(ctx, cheek, o, op.cheekEgg);
    ctx.fillStyle = LINE; ctx.beginPath(); ctx.ellipse(40, -24, 1.8 + 0.5 * fury, 1.3 + 0.4 * fury, 0.3, 0, TAU); ctx.fill(); // nostril (flared when it scowls)
    eyeAt(16, -40, 11.5, false); // the near eye, the big one
    ctx.restore();

    // hind leg, folded compactly at the side: a rounded triangle of thigh with the knee out front, the foot pointing forward
    plump(ctx, ha, ht, 5, 4.2, 0, C.base, C.shade, null); // the foot, lying along the ground (no outline of its own: see the silhouette pass)
    toes(ctx, ht[0], ht[1], 4, 10, 4.2, 3.5, o, 0.34);
    plump(ctx, hk, ha, 7, 5.5, 0, C.shade, C.deep, null); // the shin, folded back under the thigh
    plump(ctx, hh, hk, 15, 8.5, 0, C.base, C.shade, C.hi); // the thigh: a plump haunch
    { // the haunch's crease: a soft fold line along its top where it meets the flank (not an outline)
      const ang = Math.atan2(hk[1] - hh[1], hk[0] - hh[0]);
      ctx.beginPath(); ctx.arc(hh[0], hh[1], 15, ang - Math.PI * 0.95, ang - Math.PI * 0.35); ctx.lineWidth = o * 0.55; ctx.strokeStyle = C.deep; ctx.stroke();
    }
    ctx.save(); // two bright flank stripes across the thigh
    ctx.strokeStyle = C.flank; ctx.lineWidth = 2.8; ctx.lineCap = 'round';
    for (const d of [-3.2, 3.2]) { const nx = hk[1] - hh[1], ny = hh[0] - hk[0], l = Math.hypot(nx, ny) || 1; ctx.beginPath(); ctx.moveTo(lerp(hh[0], hk[0], 0.28) + (nx / l) * d, lerp(hh[1], hk[1], 0.28) + (ny / l) * d + 1); ctx.lineTo(lerp(hh[0], hk[0], 0.7) + (nx / l) * d, lerp(hh[1], hk[1], 0.7) + (ny / l) * d + 1); ctx.stroke(); }
    ctx.restore();

    // front leg: straight arm propping the chest up, a hand of toe pads
    plump(ctx, fs, fe, 7, 5.8, 0, C.base, C.shade, C.hi);
    plump(ctx, fe, fw, 5.8, 5, 0, C.base, C.shade, null);
    toes(ctx, ft[0] - 1, ft[1] - 1, 3, 7, 3.6, 3.1, o, 0.42);
    // 0.8.21 the tongue leaves the FRONT of the mouth (the lips), never the throat
    const me = rot(...EXIT_B), mx = rot(EXIT_B[0] - 7, EXIT_B[1] + 1.5);
    let tp = tip, md = op.tmode || 'out';
    if (!tp && stun > 0.3) { tp = { x: me[0] + 8, y: Math.min(-3, me[1] + 30) }; md = 'loll'; }
    else if (!tp && lick >= 0) { // the lip-lick: the club sweeps up over the lip and back, twice
      const a = Math.sin(lick * TAU * 2) * 0.5 + 0.35, e = 12 + 6 * Math.sin(lick * Math.PI);
      tp = { x: me[0] + Math.cos(a) * e * 0.9, y: me[1] - 4 - Math.sin(a) * e }; md = 'lick';
    }
    if (tp) {
      const small = md === 'lick' || md === 'loll';
      tongue(ctx, mx, tp, o, { mode: md, w: small ? 13 : 18, R: small ? 8 : 15, e: op.tongueE, t, burst: op.burst || 0, pr: op.preyR || 0, prey: tip && op.prey ? op.prey : null });
      if (md !== 'lick') { // 2026-12-18 (mykee: "the tongue is not attached"): it is drawn last, in front of the arm, and the upper lip
        // goes back over its root, so it comes out of the mouth itself
        ctx.save(); ctx.translate(PV[0], PV[1]); ctx.rotate(-tilt); ctx.translate(-PV[0], -PV[1]);
        ctx.beginPath(); ctx.moveTo(46, -22); ctx.lineTo(45, -18.5); ctx.quadraticCurveTo(28, -13.5, 8, -15); ctx.lineTo(8, -22); ctx.closePath(); ctx.fillStyle = C.base; ctx.fill();
        ctx.beginPath(); ctx.moveTo(43.5, -18.5); ctx.quadraticCurveTo(28, -13.5, 8, -15); ctx.lineWidth = o; ctx.strokeStyle = LINE; ctx.stroke();
        ctx.restore();
      }
    }

    stars(false);
    if (op.burp > 0 && op.burp < 1) { // a little burp bubble from the lips, tinted like the orb
      const b = op.burp, bx = 46 + 8 * b, by = -34 - 24 * b, br = 3 + 5 * sstep(b / 0.4);
      ctx.save(); ctx.globalAlpha = 1 - sstep((b - 0.6) / 0.4);
      ctx.beginPath(); ctx.arc(bx, by, br, 0, TAU); ctx.fillStyle = 'rgba(235,250,255,0.55)'; ctx.fill(); ctx.lineWidth = o * 0.6; ctx.strokeStyle = op.glow && op.glow.col ? op.glow.col : LINE; ctx.stroke();
      ctx.beginPath(); ctx.arc(bx - br * 0.35, by - br * 0.35, br * 0.25, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.restore();
    }
    // sweat drops when scared
    if (scared > 0.05) {
      ctx.fillStyle = C.sweat; ctx.strokeStyle = LINE; ctx.lineWidth = o * 0.6;
      for (let i = 0; i < 2; i++) {
        const ph = mod(t * 2.2 + i * 0.5, 1), dx = -34 - 12 * i - ph * 14, dy = -64 - 8 * i - Math.sin(ph * Math.PI) * 10 + ph * 10;
        ctx.globalAlpha = scared * (1 - ph);
        ctx.beginPath(); ctx.moveTo(dx, dy - 5); ctx.quadraticCurveTo(dx + 4.2, dy + 1, dx, dy + 3.4); ctx.quadraticCurveTo(dx - 4.2, dy + 1, dx, dy - 5); ctx.fill(); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  } catch (e) { /* art never breaks the frame */ }
  ctx.restore();
}

// ---------- ice and zap: the frog is drawn once into a scratch canvas, then its OWN silhouette is grown into the shell
let SCR = null;
const scratch = (i, w, h) => {
  SCR = SCR || [];
  const c = SCR[i] || (SCR[i] = document.createElement('canvas'));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } else c.getContext('2d').clearRect(0, 0, w, h);
  return c;
};
// the silhouette of src grown by r px, filled with one colour
function grow(src, r, color, i) {
  const c = scratch(i, src.width, src.height), g = c.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  const n = r > 4 ? 20 : 14;
  for (let k = 0; k < n; k++) { const a = (k / n) * TAU; g.drawImage(src, Math.cos(a) * r, Math.sin(a) * r); }
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'source-over';
  return c;
}
function crystal(ctx, x, y, a, len, o) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  ctx.beginPath(); ctx.moveTo(-1.5, -2.2); ctx.lineTo(len, 0); ctx.lineTo(-1.5, 2.2); ctx.lineTo(-0.5, 0); ctx.closePath();
  ctx.moveTo(0, -1.6); ctx.lineTo(len * 0.62, -len * 0.5); ctx.lineTo(1.8, 0.4); ctx.closePath();
  ctx.moveTo(0, 1.6); ctx.lineTo(len * 0.55, len * 0.46); ctx.lineTo(1.8, -0.4); ctx.closePath();
  ctx.fillStyle = '#eaf9ff'; ctx.fill(); ctx.lineWidth = o * 0.45; ctx.strokeStyle = RIM; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.restore();
}
const CRACKS = [[[-28, -12], [-19, -22], [-23, -31], [-12, -38]], [[-6, -60], [0, -52], [-8, -46], [2, -40]], [[12, -42], [20, -35], [13, -28]], [[-30, -40], [-24, -34], [-30, -28]]];
const FACETS = [[[-28, -26], [-16, -35], [-14, -29], [-26, -20]], [[-12, -63], [-4, -68], [-3, -61]], [[14, -33], [21, -40], [22, -31]], [[22, -52], [27, -57], [28, -49]]];
const CRYST = [[-8, -73, -1.7, 9], [-35, -34, -2.7, 8], [34, -50, -0.7, 8], [38, -20, -0.2, 7], [-36, -8, 2.7, 7], [4, 1, 1.6, 6]];

function drawFrogShell(ctx, x, y, s, t, op) {
  const U = s / 100, m = ctx.getTransform(), ds = Math.hypot(m.a, m.b) || 1, sc = U * ds, face = op.face < 0 ? -1 : 1;
  const o = clamp(1.9 / U, 2.8, 7), fz = clamp(op.frozen || 0, 0, 1), zp = clamp(op.zap || 0, 0, 1), crack = clamp(op.crack || 0, 0, 1);
  const W = Math.ceil(190 * sc) + 2, Hh = Math.ceil(100 * sc) + 2, ox = 95 * sc, oy = 80 * sc;
  const A = scratch(0, W, Hh), a = A.getContext('2d');
  a.setTransform(ds, 0, 0, ds, ox, oy);
  const shiv = crack > 0.05 ? Math.sin(t * 61) * 1.1 * crack * U : 0;
  drawFrog(a, shiv, 0, s, t, { ...op, inner: 1, frozen: 0, zap: 0, tint: fz > 0 ? 'ice' : null, blink: fz > 0 ? 0.55 : op.blink });
  const blit = (cv) => ctx.drawImage(cv, -ox / ds, -oy / ds, W / ds, Hh / ds);
  ctx.save();
  ctx.translate(x, y);
  // ground shadow under the shell
  ctx.fillStyle = 'rgba(10,30,40,0.26)'; ctx.beginPath(); ctx.ellipse(-2 * U * face, 1.5 * U, 52 * U, 5 * U, 0, 0, TAU); ctx.fill();
  if (fz > 0) {
    const r = Math.max(1.6, 2.4 * sc) * sstep(fz * 1.4), rim = Math.max(2, 2.8 * sc);
    blit(grow(A, r + rim, RIM, 1));
    blit(grow(A, r, '#d7f1ff', 2));
    blit(A);
    ctx.globalAlpha = 0.3 * sstep(fz * 1.4); blit(grow(A, r, '#9fd8ff', 2)); ctx.globalAlpha = 1; // the glaze over the creature
    ctx.save();
    ctx.scale(U * face, U);
    const g = sstep(fz * 1.5);
    ctx.globalAlpha = g;
    ctx.fillStyle = '#ffffff';
    for (const f of FACETS) { ctx.beginPath(); f.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.fill(); }
    for (const [cx, cy, ca, cl] of CRYST) crystal(ctx, cx, cy, ca, cl * g, o);
    if (crack > 0) { // hairline cracks spread over the shell in the last second
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      CRACKS.forEach((cr, ci) => {
        const n = Math.max(0, Math.min(cr.length, 1 + crack * cr.length * 1.2 - ci * 0.25));
        if (n < 1.01) return;
        const path = () => { ctx.beginPath(); ctx.moveTo(cr[0][0], cr[0][1]); for (let i = 1; i < Math.ceil(n); i++) { const f = Math.min(1, n - i); ctx.lineTo(lerp(cr[i - 1][0], cr[i][0], f), lerp(cr[i - 1][1], cr[i][1], f)); } };
        path(); ctx.lineWidth = o * 0.9; ctx.strokeStyle = RIM; ctx.stroke();
        path(); ctx.lineWidth = o * 0.32; ctx.strokeStyle = '#ffffff'; ctx.stroke();
      });
    }
    ctx.restore();
  } else blit(A);
  if (zp > 0) { // the zap: a white flash over the silhouette and crisp jagged arcs along the body
    ctx.globalAlpha = 0.5 * zp * (0.6 + 0.4 * Math.sin(t * 90)); blit(grow(A, 0.01, '#ffd21a', 2)); ctx.globalAlpha = 1; // a short yellow tint pulse, the frog keeps its colours
    ctx.save();
    ctx.scale(U * face, U);
    const sd = Math.floor(t * 26) + (op.id || 0) * 17;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      let px = -44 + hash(sd + i * 3.3) * 20 + i * 22, py = -30 + hash(sd + i * 5.1) * 22;
      const pts = [[px, py]];
      for (let k = 0; k < 6; k++) { px += 6 + hash(sd * 1.7 + i * 9 + k) * 6; py += (hash(sd * 3.1 + i * 7 + k * 2) - 0.5) * 20; py = clamp(py, -36, 2); pts.push([px, py]); }
      const path = () => { ctx.beginPath(); pts.forEach((p, k) => (k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); };
      ctx.globalAlpha = Math.min(1, zp * 1.6);
      path(); ctx.lineWidth = o * 2.3; ctx.strokeStyle = '#2a1a00'; ctx.stroke();
      path(); ctx.lineWidth = o * 1.3; ctx.strokeStyle = '#e8a800'; ctx.stroke();
      path(); ctx.lineWidth = o * 0.7; ctx.strokeStyle = '#fff7b0'; ctx.stroke();
      path(); ctx.lineWidth = o * 0.28; ctx.strokeStyle = '#ffffff'; ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

// the pieces that pop off at thaw (art units, relative to the feet; the game animates them)
export function drawFrogShards(ctx, x, y, s, shards) {
  const U = s / 100, o = clamp(1.9 / U, 2.8, 7);
  ctx.save(); ctx.translate(x, y); ctx.scale(U, U); ctx.lineJoin = 'round';
  for (const p of shards) {
    ctx.save(); ctx.globalAlpha = p.al; ctx.translate(p.x, p.y); ctx.rotate(p.a);
    ctx.beginPath(); ctx.moveTo(-p.s, p.s * 0.4); ctx.lineTo(p.s * 0.1, -p.s); ctx.lineTo(p.s, p.s * 0.5); ctx.closePath();
    ctx.fillStyle = '#d7f1ff'; ctx.fill(); ctx.lineWidth = o * 0.55; ctx.strokeStyle = RIM; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-p.s * 0.2, -p.s * 0.2); ctx.lineTo(p.s * 0.1, -p.s * 0.7); ctx.lineTo(p.s * 0.3, -p.s * 0.1); ctx.closePath(); ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

// ================================================================= in game
export const frogAnim = new Map(); // id -> per-frog render state (eased looks); reset with a new sim

// Hop telegraph: while it crouches, a faint dotted arc to where it will land. Under the frog, after the rings.
export function drawFrogTele(ctx, sim, k, t) {
  for (const F of sim.frogs || []) {
    if (F.ph !== 'crouch' || !F.hk || F.sc || F.hk === 'scoot') continue; // (a scoot is no threat: no dotted arc)
    const p = clamp(F.t / F.dur, 0, 1);
    ctx.save();
    ctx.globalAlpha = 0.18 + 0.4 * sstep(p * 1.6);
    ctx.setLineDash([0.07, 0.1]);
    ctx.lineDashOffset = -t * 0.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    let c = null;
    for (let i = 0; i <= 24; i++) { c = sim.frogCurve(F, i / 24); const x = c.r * Math.cos(c.w), y = c.r * Math.sin(c.w); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
    ctx.save(); ctx.setLineDash([]); ctx.globalAlpha *= 0.55; ctx.lineWidth = 0.07; ctx.strokeStyle = '#0b2012'; ctx.stroke(); ctx.restore(); // a dark underlay so it reads on any world
    ctx.lineWidth = 0.04; ctx.strokeStyle = '#c6ef5a'; ctx.stroke();
    ctx.setLineDash([]);
    const x = c.r * Math.cos(c.w), y = c.r * Math.sin(c.w), pu = 0.5 + 0.5 * Math.sin(t * 9);
    ctx.lineWidth = 0.04; ctx.strokeStyle = `rgba(198,239,90,${0.6 + 0.4 * pu})`;
    ctx.beginPath(); ctx.ellipse(x, y, 0.3 + 0.04 * pu, 0.1 + 0.015 * pu, Math.atan2(y, x) + Math.PI / 2 + 0, 0, TAU); ctx.stroke();
    ctx.restore();
  }
}

// Marks what it is about to lick (a thin ring round the orb or chick), under the frog.
function lickMark(ctx, F, t, sim) {
  if (F.ph !== 'lick') return;
  const p = clamp(F.t / F.dur, 0, 1), pu = 0.5 + 0.5 * Math.sin(t * 14);
  ctx.save();
  if (F.lk === 'egg' && sim.frogMouth) { // 0.8.18: the line its tongue will take (put a wall across it), drawn as it locks on
    const m = sim.frogMouth(F), f = sstep(p / 0.35), x1 = m.x + (F.lx - m.x) * f, y1 = m.y + (F.ly - m.y) * f;
    ctx.lineCap = 'round'; ctx.setLineDash([0.02, 0.11]); ctx.lineDashOffset = -t * 0.4;
    ctx.globalAlpha = 0.55; ctx.lineWidth = 0.075; ctx.strokeStyle = '#3a0b18'; ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.globalAlpha = 0.6 + 0.4 * p; ctx.lineWidth = 0.04; ctx.strokeStyle = '#ff7a9c'; ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    ctx.lineWidth = 0.045; ctx.strokeStyle = `rgba(255,110,145,${0.5 + 0.35 * p + 0.15 * pu})`;
    ctx.beginPath(); ctx.arc(F.lx, F.ly, 0.42 - 0.1 * p + 0.02 * pu, 0, TAU); ctx.stroke();
    ctx.restore();
    return;
  }
  ctx.lineWidth = 0.035; ctx.strokeStyle = `rgba(255,120,150,${0.35 + 0.4 * p + 0.2 * pu})`;
  ctx.beginPath(); ctx.arc(F.lx, F.ly, 0.34 - 0.08 * p + 0.02 * pu, 0, TAU); ctx.stroke();
  ctx.restore();
}

// 0.8.18 the frog away from play (the info panel, the map, the Lucky Spin reel, the level card's faces, Practice): its
// new trick in one loop of PORTRAIT_T s: eyes lock on and it licks its lips, then sits smug with an egg in its stuffed
// cheeks (a stand-in egg with a worried face: no sim egg there), then "ptoo". frogPortrait(t) gives the drawFrog options.
const PORTRAIT_T = 6;
function portraitEgg(g, x, y, r) {
  g.save(); g.translate(x, y); g.fillStyle = '#fff3dc'; g.beginPath(); g.ellipse(0, 0, r * 0.78, r, 0, 0, TAU); g.fill(); g.lineWidth = Math.max(1.5, r * 0.09); g.strokeStyle = '#4a2a10'; g.stroke();
  g.fillStyle = '#2a1a10'; for (const sx of [-0.25, 0.25]) { g.beginPath(); g.ellipse(sx * r, -0.05 * r, 0.11 * r, 0.15 * r, 0, 0, TAU); g.fill(); }
  g.beginPath(); g.ellipse(0, 0.3 * r, 0.08 * r, 0.11 * r, 0, 0, TAU); g.fill(); g.restore();
}
export function frogPortrait(t = 0) {
  const u = ((t % PORTRAIT_T) + PORTRAIT_T) % PORTRAIT_T, sm = (a, b) => { const q = clamp((u - a) / (b - a), 0, 1); return q * q * (3 - 2 * q); };
  const cheek = sm(2.6, 3.0) * (1 - sm(5.3, 5.5)), greed = 1 - sm(2.4, 2.7);
  const op = { face: 1, look: { x: 0.4 + 0.5 * greed, y: 0.1 + 0.15 * greed }, greed, puff: 0.5 * greed, lick: u > 0.6 && u < 2.2 ? ((u - 0.6) / 0.8) % 1 : -1 };
  if (cheek > 0.01) { op.cheek = cheek; op.cheekEgg = portraitEgg; op.smug = 0.7 * cheek; op.look = { x: 0.2, y: -0.2 }; }
  if (u > 5.3 && u < 5.9) { op.spit = clamp((u - 5.3) / 0.6, 0, 1); op.mouth = 0.6 * Math.sin(op.spit * Math.PI); }
  return op;
}

export function drawFrogs(ctx, sim, t, k, theme) {
  const list = sim.frogs || [];
  if (!list.length) return;
  for (const F of list) {
    let R = frogAnim.get(F.id);
    const fresh = !R || R.sim !== sim || t < R.t - 0.5;
    if (fresh) { R = { sim, t, fa: F.face, side: F.side, tt: -9, from: F.face, lastPh: F.ph, lt: -9, plug: F.gi >= 0 ? 1 : 0, look: { x: 0.3, y: 0 }, lean: 0, tip: null, ft: t, thaw: -9, shards: null }; frogAnim.set(F.id, R); }
    const dt = clamp(t - R.t, 0, 0.1);
    R.t = t;
    const ease = (a, b, r) => a + (b - a) * Math.min(1, dt * r);
    // 0.8.21 the about-face: F.face (exact sim data) turned while it sits, crouches or locks on: it turns round on the spot
    // in TURN_T s (a little hop-turn, the eyes first). A landing on the opposite wall flips face with the surface (no turn).
    if (R.side !== F.side) { if (F.ph !== 'hop') { R.fa = -R.fa; R.from = -R.from; } R.side = F.side; }
    if (F.face !== R.fa) { if (F.ph === 'hop') { R.fa = F.face; R.tt = -9; } else { R.from = R.fa; R.fa = F.face; R.tt = t; } }
    if (F.ph !== R.lastPh) { if (R.lastPh === 'tongue' && (F.ph === 'sit' || F.ph === 'gulp')) R.lt = t; R.lastPh = F.ph; } // the tongue is home: a lick of the lips
    R.plug = ease(R.plug, F.gi >= 0 && F.ph !== 'hop' ? 1 : 0, 9);
    // basis: e1 along the surface in the frog's facing direction, e2 out of the surface
    const tx = F.ny * F.face, ty = -F.nx * F.face, nx = F.nx, ny = F.ny;
    const toLocal = (wx, wy, um) => ({ x: ((wx - F.x) * tx + (wy - F.y) * ty) * um, y: -((wx - F.x) * nx + (wy - F.y) * ny) * um });
    const sPx = FROG.w * FROG_ART * k, um = 100 / (FROG.w * FROG_ART);
    const ch = { face: F.face, id: F.id, um, scared: F.sc ? 1 : 0, skin: frogSkin(theme, sim.rings[F.fi].mat) };
    // ---- pose from the phase
    let air = 0;
    const p = F.dur > 0 ? clamp(F.t / F.dur, 0, 1) : 0;
    switch (F.ph) {
      case 'crouch': {
        const a = F.sc ? 0.16 : F.hk === 'scoot' ? 0.6 : 0.45;
        ch.crouch = sstep(F.t / (F.dur * a));
        ch.puff = F.sc ? 0.4 : clamp(p * 1.6, 0, 1) * (0.9 + 0.1 * Math.sin(t * 28));
        ch.shake = F.sc ? 1.2 : p > 0.55 ? ((p - 0.55) / 0.45) * 1.3 : 0;
        break;
      }
      case 'hop': {
        const u = F.u;
        air = sstep(u / 0.14) * (1 - sstep((u - 0.8) / 0.2));
        ch.stretch = air * (F.hh > 1 ? 1 : F.hk === 'scoot' ? 0.55 : 0.85);
        ch.crouch = Math.max(1 - sstep(u / 0.14), 0.55 * sstep((u - 0.72) / 0.2)); // 0.8.21: legs tuck forward again, feet first to land
        ch.puff = Math.max(0, 0.7 - u * 2);
        break;
      }
      case 'land': {
        const tau = clamp(F.t / FROG.land, 0, 1);
        ch.squash = (1 - tau) * (0.62 + 0.38 * Math.cos(tau * Math.PI * 2.2));
        ch.crouch = 0.5 * (1 - tau);
        ch.puff = 0.35 * (1 - tau);
        break;
      }
      case 'lick': ch.lick = p; ch.lean = 0; if (F.lk === 'egg') { ch.greed = sstep(p / 0.2); ch.puff = 0.2 + 0.7 * sstep(p); ch.lean = 0.08 * sstep(p / 0.3); } break; // 0.8.18: the lock-on
      case 'tongue': { // 0.8.21: out fast, stick (or slap), reel in fast with a slack wobble
        const g = F.t / (F.dur || FROG.tongueT), gr = FROG.grab, hold = F.bonk ? 0.14 : F.hit ? 0.09 : 0.03, r = clamp((g - gr - hold) / (1 - gr - hold), 0, 1);
        const e = g < gr ? 1 - Math.pow(1 - g / gr, 2.6) : g < gr + hold ? 1 : F.bonk ? 1 - sstep(r / 0.45) : Math.pow(1 - r, 1.7);
        ch.tmode = g < gr ? 'out' : F.bonk ? (g < gr + hold ? 'slap' : 'reel') : g < gr + hold ? 'stick' : 'reel';
        ch.mouth = g < 0.92 ? 1 : 0.4;
        ch.tongueE = e;
        if (g >= gr && (F.hit || F.bonk)) { const b = (g - gr) / 0.24; ch.burst = b < 1 ? b : 0; ch.recoil = (F.bonk ? 1.4 : 1) * Math.sin(Math.PI * clamp((g - gr) / 0.32, 0, 1)); ch.lean = -0.12 * ch.recoil; }
        if (F.lk === 'egg') ch.greed = F.bonk ? 0 : 1 - 0.5 * sstep((g - FROG.grab) / 0.3);
        if (F.bonk && g > gr) { ch.bonk = sstep((g - gr) / 0.12); ch.lean = -0.32 * ch.bonk; ch.squash = 0.25 * ch.bonk; } // it snaps back into its face
        break;
      }
      case 'stuff': { // the cheeks fill round the egg, a squeeze of the eyes
        ch.cheek = sstep(p / 0.45) * (1 + 0.14 * Math.sin(Math.PI * clamp((p - 0.35) / 0.65, 0, 1)));
        ch.blink = 0.75 * Math.sin(Math.PI * Math.min(1, p / 0.6)); ch.squash = 0.3 * Math.sin(Math.PI * clamp(p / 0.5, 0, 1));
        break;
      }
      case 'spit': { // it rears back, cheeks squeezed, then "ptoo": the lips pucker and the cheeks go flat
        const a = FROG.spitAt, w = sstep(p / a), r2 = clamp((p - a) / (1 - a), 0, 1);
        ch.spit = p;
        ch.cheek = p < a ? 1 + 0.16 * w : 1.16 * (1 - sstep(r2 / 0.3));
        ch.lean = p < a ? -0.2 * w : -0.2 + 0.36 * sstep(r2 / 0.25) - 0.16 * sstep((r2 - 0.4) / 0.6);
        ch.squash = p < a ? 0.15 * w : 0.2 * Math.sin(Math.PI * clamp(r2 / 0.5, 0, 1));
        break;
      }
      case 'gulp': ch.gulp = clamp(F.t / F.dur, 0, 1); ch.puff = 0.55 + 0.45 * Math.sin(Math.min(1, ch.gulp / 0.6) * Math.PI); ch.squash = 0.42 * Math.sin(Math.PI * clamp(ch.gulp / 0.5, 0, 1)); break; // a quick body squash for ~0.3 s
    }
    if (F.bump > 0 && F.ph === 'sit') ch.squash = 0.3 * F.bump;
    if (F.ph === 'sit' && t - R.lt < 0.4) ch.lick = (t - R.lt) / 0.4; // 0.8.21: the mouth shuts with a lick
    // 0.8.18: an egg in its cheeks (riding along, wobbling a little), smug in a gap, offended after a bop, a glowing belly
    const held = F.eg >= 0 ? sim.eggs.find((q) => q.id === F.eg && q.alive) : null;
    if (held && F.ph !== 'stuff' && F.ph !== 'spit' && F.ph !== 'tongue') ch.cheek = 1 + 0.035 * Math.sin(t * 7 + F.id);
    R.smug = ease(R.smug || 0, F.gi >= 0 && (F.ph === 'sit' || F.ph === 'land') && !held && !(F.off > 0) && !F.sc ? 1 : 0, 4);
    ch.smug = R.smug;
    if (F.off > 0) ch.off = sstep((FROG.offT - F.off) / 0.12) * sstep(F.off / 0.35);
    if (F.belly) {
      const col = POWER_INFO[F.belly] && /^#[0-9a-f]{6}$/i.test(POWER_INFO[F.belly].color) ? POWER_INFO[F.belly].color : '#ffe066', b = F.bellyT;
      ch.glow = { col, a: b < FROG.bellyT ? sstep(b / 0.5) * (1 - 0.45 * sstep((b - FROG.bellyT + 0.6) / 0.6)) : 0.5 + (PERF.low ? 0 : 0.12 * Math.sin(t * 3)) };
      if (b > 0.95 && b < 1.75) ch.burp = (b - 0.95) / 0.8;
    }
    ch.plug = R.plug;
    ch.blink = blinkAt(t, F.id);
    // ---- states (thunderclap, rooster, zap: stunned; frost nova: frozen). Frozen holds the pose it froze in.
    const frz = F.frz || 0, stn = F.stn || 0, zapT = F.zapT || 0;
    if (frz > 0) {
      if (!R.frozen) { R.frozen = 1; R.ft = t; }
      ch.frozen = Math.min(1, (F.frzMax - frz) / 0.3 + 0.01);
      ch.crack = frz < 1 ? 1 - frz : 0;
      R.thaw = -9;
    } else if (R.frozen) { // thaw: shards pop off and fall, then it shakes itself off
      R.frozen = 0; R.thaw = t;
      R.shards = Array.from({ length: 8 }, (_, i) => ({ x: -40 + i * 11 + (i % 2) * 4, y: -14 - (i % 3) * 9, vx: (i - 3.5) * 16 + (i % 2 ? 9 : -9), vy: -50 - (i % 4) * 16, a: i * 1.3, w: (i % 2 ? 1 : -1) * (4 + i % 3), s: 5 + (i % 3) * 2.2 }));
    }
    const th = t - R.thaw;
    if (th >= 0 && th < 0.7) ch.shake = Math.max(ch.shake || 0, th > 0.25 ? 2.2 * (1 - (th - 0.25) / 0.45) : 0);
    if (zapT > 0) ch.zap = clamp(zapT / 0.3, 0, 1);
    if (stn > 0 && !(zapT > 0)) ch.stun = Math.min(1, (F.stnMax - stn) / 0.3 + 0.01, stn / 0.25);
    if (frz > 0 || ch.stun > 0) { ch.crouch = ch.puff = ch.gulp = ch.lick = ch.tongue = ch.prey = undefined; ch.stretch = ch.squash = 0; ch.scared = 0; ch.greed = ch.smug = ch.off = 0; if (frz > 0) { ch.blink = 0.55; ch.look = { x: 0.3, y: 0 }; } }
    // ---- what it looks at: the prey, the threat, else the nearest egg
    let tgt = null;
    if (F.ph === 'lick' || F.ph === 'tongue') tgt = { x: F.lx, y: F.ly };
    else if (F.ph !== 'hop') {
      const aim = sim.frogAim ? sim.frogAim(F) : null; // 0.8.18: a decoy or a chick nearby: its eyes follow that
      if (aim && aim.lure) tgt = { x: aim.x, y: aim.y };
      else {
        let bd = 3;
        for (const e of sim.aliveEggs()) { if (e === held) continue; const q = e.body.getPosition(), d = Math.hypot(q.x - F.x, q.y - F.y); if (d < bd) { bd = d; tgt = { x: q.x, y: q.y }; } }
      }
    }
    const lk = tgt ? toLocal(tgt.x, tgt.y, 1) : { x: 0.35 + 0.3 * Math.sin(t * 0.6 + F.id), y: -0.05 };
    const ll = Math.hypot(lk.x, lk.y) || 1;
    R.look.x = ease(R.look.x, tgt ? clamp(lk.x / ll, -1, 1) : lk.x, 8);
    R.look.y = ease(R.look.y, tgt ? clamp(lk.y / ll, -1, 1) : lk.y, 8);
    ch.look = R.look;
    // ---- tongue: from the mouth toward where the prey was, out and back
    const mouth = FROG_MOUTH; // 0.8.21: the tongue leaves the lips
    if (F.ph === 'tongue') {
      const hitR = F.got && F.pk === 'egg' ? 0.25 * um : F.got ? 0.2 * um : 0; // the tip stops on the near side of what it hits
      const T = toLocal(F.got ? F.px : F.lx, F.got ? F.py : F.ly, um), e = ch.tongueE;
      const far = clamp(Math.hypot(T.x - mouth.x, T.y - mouth.y), 1, 1e9), reach = Math.max(1, far - hitR), cap = Math.min(1, (Math.max(FROG_MODE.hard.tongue, FROG_MODE.hard.snReach) * 1.15 * um) / reach);
      ch.tongue = { x: mouth.x + ((T.x - mouth.x) / far) * reach * e * cap, y: mouth.y + ((T.y - mouth.y) / far) * reach * e * cap };
      if (F.got && F.pk === 'egg' && held) { const r = lerp(0.2, 0.29, e) * um; ch.preyR = r * 0.82; ch.prey = (c2, x, y) => eggAt(c2, WM, held, x, y, r, t, k); }
      else if (F.got) { const pk = F.pk, ty2 = F.pty; ch.preyR = 0.2 * um * clamp(0.4 + 0.6 * sstep(e / 0.75), 0.3, 1); ch.prey = (c2, x, y) => frogPrey(c2, pk, ty2, x, y, um, e, t); }
    }
    if ((F.ph === 'lick' || F.ph === 'tongue') && F.lk === 'egg') { const le = sim.eggs.find((q) => q.id === F.lid); if (le && le.alive) le.fear = Math.max(le.fear || 0, 0.3); } // it gulps: the egg sees it coming
    if (held && ch.cheek > 0.4) { held.fear = 0.5; ch.cheekEgg = (c2, x, y, r) => eggAt(c2, WM, held, x, y, r, t, k); }
    if (F.ph === 'gulp') ch.lick = -1;
    if (frz > 0 || ch.stun > 0) { ch.tongue = null; ch.prey = undefined; }
    // ---- orientation: lie on the surface; in the air nose along the flight
    let phi = 0;
    if (air > 0.01) {
      const vx = F.vx * tx + F.vy * ty, vy = F.vx * nx + F.vy * ny; // local velocity (e1 forward, e2 up)
      if (Math.hypot(vx, vy) > 0.4) phi = clamp(Math.atan2(vy, vx), -0.7, 0.9);
    }
    R.lean = ease(R.lean, phi * air, 18);
    ch.lean = -R.lean * 0.9 + (ch.lean || 0);
    ch.face = R.fa;
    const tq = (t - R.tt) / (F.sc ? 0.15 : 0.2); // the about-face: eyes swing round, a squeeze and a little hop, the body swaps sides, a settle
    if (tq >= 0 && tq < 1) {
      if (tq < 0.5) ch.face = R.from;
      ch.sx = Math.max(0.12, Math.abs(Math.cos(Math.PI * tq)));
      ch.lift = 9 * Math.sin(Math.PI * clamp((tq - 0.15) / 0.75, 0, 1));
      ch.crouch = Math.max(ch.crouch || 0, 0.6 * (1 - sstep(tq / 0.3)) + 0.4 * sstep((tq - 0.8) / 0.2));
      ch.look = tq < 0.5 ? { x: -1, y: -0.1 } : { x: 1, y: -0.1 }; // the eyes go first
      ch.lean = (ch.lean || 0) - 0.12 * Math.sin(Math.PI * tq);
    }
    // ---- draw: rotate onto the surface (local up = the normal), at the feet point
    const theta = Math.atan2(-F.nx, F.ny);
    ch.mouth = ch.mouth || 0;
    lickMark(ctx, F, t, sim);
    const WM = ctx.getTransform(); // the world frame (eggAt draws a held egg in it)
    ctx.save();
    ctx.translate(F.x, F.y);
    ctx.scale(1 / k, -1 / k);
    try {
      ctx.rotate(-theta);
      drawFrog(ctx, 0, 0, sPx, frz > 0 ? R.ft : t, ch);
      if (R.shards && th >= 0 && th < 0.7) drawFrogShards(ctx, 0, 0, sPx, R.shards.map((p) => ({ x: p.x * ch.face + p.vx * th, y: p.y + p.vy * th + 330 * th * th, a: p.a + p.w * th, s: p.s, al: 1 - th / 0.7 })));
    } catch (e) { /* art never breaks the frame */ }
    ctx.restore();
  }
}

// 0.8.18: the held egg drawn at (ax, ay) of the current (art) frame, sized so its half height is r art units: the game's own
// egg art, drawn in the world frame WM about its body (so its face, cracks and skin are the real ones), scaled down
function eggAt(ctx, WM, e, ax, ay, r, t, k) {
  if (!e || !e.body || typeof DOMPoint === 'undefined') return;
  const m = ctx.getTransform(), d = m.transformPoint(new DOMPoint(ax, ay)), w = WM.inverse().transformPoint(d);
  const s = (r * Math.hypot(m.a, m.b)) / (0.29 * Math.hypot(WM.a, WM.b)), p = e.body.getPosition();
  ctx.save();
  try { ctx.setTransform(WM); ctx.translate(w.x, w.y); ctx.scale(s, s); ctx.translate(-p.x, -p.y); drawEgg(ctx, e, t, k * s); } catch (er) { /* art never breaks the frame */ }
  ctx.restore();
}
// the swallowed thing riding the tongue tip (art units; the frame is the frog's)
function frogPrey(ctx, kind, type, x, y, um, e, t) {
  const sc = clamp(0.4 + 0.6 * sstep(e / 0.75), 0.3, 1); // it shrinks as the tongue drags it in, and slips into the mouth
  ctx.save();
  ctx.globalAlpha = clamp(e / 0.25, 0, 1);
  ctx.translate(x, y);
  if (kind === 'orb') drawOrb(ctx, type, 0, 0, 0.2 * um * sc, t, true);
  else if (type === 'peck') drawChick(ctx, 0, 0, 0.5 * um * sc, t, 1, 0, 1);
  else drawKindChick(ctx, type, 0, 0, 0.5 * um * sc, t, { flap: 1 });
  ctx.restore();
}

// ---------------------------------------------------------------- events -> SFX/VFX
export function frogEvent(ev, fx, api) {
  const { popup, audio, once } = api;
  switch (ev.type) {
    case 'frogCrouch':
      audio.play('bubble_on', { vol: 0.35, pitch: 0.55 });
      break;
    case 'frogHop':
      audio.play('squish', { intensity: 0.5, pitch: 1.1, vol: 0.7 });
      fx.dust(ev.x, ev.y, 4, 'rgba(190,230,150,0.7)');
      once('frog', 'A frog! It hops through gaps and plugs them. Its tongue snatches orbs, chicks and eggs: turn a wall into it.');
      break;
    case 'frogLand':
      audio.play('egg_bump', { vol: 0.45, pitch: 0.6 });
      fx.dust(ev.x, ev.y, 5, 'rgba(190,230,150,0.7)');
      if (ev.plug) once('frogPlug', 'The frog is plugging a gap: eggs cannot fall through, and they land softly on it. Until it hops away!');
      break;
    case 'frogLick':
      audio.play('squish', { intensity: 0.3, pitch: 1.7, vol: 0.5 });
      if (ev.kind === 'egg') { once('frogSnatch', null); break; } // 0.8.18: locked on an egg (the lesson: turn a wall into the line)
      once('frogLick', 'The frog licks its lips: it is about to snatch that orb or chick!');
      break;
    // 0.8.18 the snatch, the bonk, the spit, the bop
    case 'frogSnatch':
      audio.play('squish', { intensity: 1, pitch: 0.65, vol: 0.8 });
      fx.dust(ev.x, ev.y, 4, 'rgba(255,170,190,0.7)');
      break;
    case 'frogBonk':
      audio.play('rock_hit', { vol: 0.55, pitch: 1.5 });
      audio.play('egg_bump', { vol: 0.4, pitch: 1.6 });
      fx.sparkle(ev.x, ev.y, 7, '#ffe14a');
      popup(ev.x, ev.y + 0.45, 'Bonk!', { color: '#ffe58a', size: 17, life: 0.9 });
      break;
    case 'frogSpit':
      if (ev.why === 'end' || !ev.egg) break;
      audio.play('bubble_pop', { vol: 0.6, pitch: 0.75 });
      fx.dust(ev.x, ev.y, 6, 'rgba(220,245,255,0.8)');
      popup(ev.x, ev.y + 0.55, 'Ptoo!', { color: '#d8f6ff', size: 16, life: 0.85 });
      break;
    case 'frogBop':
      audio.play('egg_bump', { vol: 0.5, pitch: 1.25 });
      break;
    case 'frogCough':
      audio.play('bubble_pop', { vol: 0.55, pitch: 1.3 });
      fx.sparkle(ev.x, ev.y, 8, (POWER_INFO[ev.orb] && POWER_INFO[ev.orb].color) || '#ffe066');
      break;
    case 'frogBurp':
      audio.play('bubble_pop', { vol: 0.3, pitch: 1.7 });
      break;
    case 'frogTongue':
      audio.play('thorn_snap', { vol: 0.45, pitch: 2 });
      break;
    case 'frogEat':
      audio.play('squish', { intensity: 0.9, pitch: 0.8 });
      fx.sparkle(ev.x, ev.y, 6, ev.kind === 'chick' ? '#ffe066' : '#d8ffb0');
      popup(ev.x, ev.y + 0.6, 'Gulp!', { color: '#c9ff9e', size: 17, life: 1 }); // (0.8.18: this event never reached here before: its 'type' was overwritten)
      break;
    case 'frogGulp':
      audio.play('bubble_pop', { vol: 0.5, pitch: 0.6 });
      break;
    case 'frogMiss':
      if (!ev.early) { audio.play('rock_hit', { vol: 0.3, pitch: 1.8 }); popup(ev.x, ev.y + 0.5, 'Missed!', { color: '#ffd6e0', size: 15, life: 0.8 }); }
      break;
    case 'frogScare':
      audio.play('wind_gust', { vol: 0.5, pitch: 1.9 });
      popup(ev.x, ev.y + 1.1, 'Ribbit!', { color: '#a8e4ff', size: 15, life: 0.9 });
      if (ev.by !== 'snake') once('frogScare', ev.by === 'dash' ? 'The dash chick scares the frog away!' : 'A flame scares the frog: it leaps clear of the egg.');
      break;
    case 'frogState':
      audio.play(ev.kind === 'ice' ? 'thorn_snap' : 'rock_hit', { vol: 0.3, pitch: ev.kind === 'ice' ? 2.4 : 1.3 });
      break;
    case 'frogBounce':
      audio.play('egg_bump', { vol: 0.5, pitch: 0.7 });
      fx.dust(ev.x, ev.y, 3, 'rgba(190,230,150,0.7)');
      popup(ev.x, ev.y + 0.9, 'Boing!', { color: '#c9ff9e', size: 13, life: 0.7 });
      once('frogBounce', 'Soft landing! An egg that falls on the frog never cracks.');
      break;
  }
}
