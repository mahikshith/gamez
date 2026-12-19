// 0.8.21 fx821 (mykee: "for every of these power-ups and power chicks, when it uses its power we need to have an effect
// and sfx. Don't make everything circular, especially the effects"). One effect and one sound for every power moment,
// each a SHAPE that says what the power does: beams, wings, cracks, a drill's spiral of chips, ice shards on the ring,
// a fork of lightning, a stone plate, a gold star, a hat tip ... Render and sound only: nothing here touches
// the sim. The Dash chick's blades and the Sun Roar stay in render/chicks.js (the pattern these follow).
//
//   PFX[id] = { ev, fx, d, snd: [[sound, pitch, vol], ...], ext? }   the registry (tools/test-powerfx.mjs checks it)
//   powerFx(id, x, y, o, audio, fx)   a power fires: files its effect, plays its sound, throws its particles
//   drawPowerFx(ctx, sim, t, k, api)  world space (y up), over the weather like the Sun Roar; api: { calm, audio, fx }
// Flat fills, the cast's warm-brown ink line, no per-frame gradients, a capped list. Calm motion: a still, short
// flash of the same shape (no motion, no shake). PERF.low: fewer pieces.
import { PERF } from '../perf.js';
import { drawPowerEmblem, POWER_INFO } from './powers.js';
export const HATCH_ART = { draw: null }; // render/chicks.js puts drawKindChick here (no import cycle)

const TAU = Math.PI * 2;
const LINE = '#6e3a12';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const out3 = (u) => 1 - Math.pow(1 - clamp(u, 0, 1), 3);
const back = (u, c = 1.9) => { u = clamp(u, 0, 1); return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); };
const ss = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
const rnd = (i) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
const low = () => !!(PERF && PERF.low);

function poly(ctx, P) { ctx.beginPath(); for (let i = 0; i < P.length; i++) (i ? ctx.lineTo : ctx.moveTo).call(ctx, P[i][0], P[i][1]); ctx.closePath(); }
function ink(ctx, fill, px, w = 3, line = LINE) { ctx.fillStyle = fill; ctx.fill(); ctx.lineJoin = 'round'; ctx.lineWidth = w * px; ctx.strokeStyle = line; ctx.stroke(); }
function line(ctx, P, w, col) { ctx.beginPath(); for (let i = 0; i < P.length; i++) (i ? ctx.lineTo : ctx.moveTo).call(ctx, P[i][0], P[i][1]); ctx.lineWidth = w; ctx.strokeStyle = col; ctx.stroke(); }
// a leaf / feather / flame tongue: from (0,0) to (0,L), widest at f of its length
function leaf(ctx, L, W, f = 0.4) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(W, L * f, 0, L); ctx.quadraticCurveTo(-W, L * f, 0, 0); ctx.closePath(); }
function star(ctx, n, R, r, rot = 0) { const P = []; for (let i = 0; i < n * 2; i++) { const a = rot + Math.PI / 2 + (i / (n * 2)) * TAU, q = i % 2 ? r : R; P.push([Math.cos(a) * q, Math.sin(a) * q]); } poly(ctx, P); }
function twinkle(ctx, x, y, s, col) { if (s <= 0.004) return; ctx.fillStyle = col; poly(ctx, [[x, y + s], [x + s * 0.22, y + s * 0.22], [x + s, y], [x + s * 0.22, y - s * 0.22], [x, y - s], [x - s * 0.22, y - s * 0.22], [x - s, y], [x - s * 0.22, y + s * 0.22]]); ctx.fill(); }

/* ---------------------------------------------------------------- the effects (local frame at the anchor, y up) */
// u 0..1 through the effect; px = metres per pixel; E = { x, y, o, seed }
const FX = {
  // GLOW chick FLASH: crystals of hard light burst out of it (the same crystals as its crown), a white star at its heart (no disc, no ring)
  beams(ctx, E, u, px) {
    const R = (E.o.r || 2) * (0.3 + 0.7 * out3(u / 0.4)), n = low() ? 6 : 10, fade = 1 - ss(0.55, 1, u);
    ctx.rotate(0.12 + 0.3 * out3(u));
    for (let i = 0; i < n; i++) {
      const L = R * (i % 2 ? 0.62 : 1), w = Math.min(0.16, L * 0.09) * (1 + 0.4 * (1 - u));
      ctx.save(); ctx.rotate((i / n) * TAU);
      const r0 = 0.42; // (starts clear of the chick and its neighbours: the eggs stay seen through the light)
      ctx.globalAlpha = fade;
      poly(ctx, [[-w * 0.6, r0], [-w, r0 + (L - r0) * 0.25], [-w * 0.7, L * 0.85], [0, L], [w * 0.7, L * 0.85], [w, r0 + (L - r0) * 0.25], [w * 0.6, r0]]); ink(ctx, 'rgba(255,214,70,0.7)', px, 2.6, '#9a5a08');
      poly(ctx, [[-w * 0.6, r0], [-w, r0 + (L - r0) * 0.25], [-w * 0.7, L * 0.85], [0, L], [0, r0]]); ctx.fillStyle = 'rgba(255,246,170,0.85)'; ctx.fill();
      poly(ctx, [[-w * 0.35, r0 + 0.05], [-w * 0.45, L * 0.75], [-w * 0.1, L * 0.9], [-w * 0.05, r0 + 0.05]]); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    const st = (1 - ss(0, 0.5, u)) * 0.95; // the white star at its heart, shrinking away
    if (st > 0.02) { ctx.save(); ctx.rotate(-0.4 * u); star(ctx, 4, st, st * 0.16); ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.fill(); ctx.rotate(Math.PI / 4); star(ctx, 4, st * 0.55, st * 0.1); ctx.fill(); ctx.restore(); }
    if (!low()) for (let i = 0; i < 8; i++) { const a = rnd(i + 3) * TAU, d = 0.5 + R * 0.9 * out3(u) * (0.6 + 0.4 * rnd(i + 9)); twinkle(ctx, Math.cos(a) * d, Math.sin(a) * d, 0.09 * (1 - u) * (0.6 + 0.4 * Math.sin(u * 30 + i)), '#ffffff'); }
  },
  // SWOOP chick: two feather fans beat down once (the lift), air streaks shoot out below it
  wings(ctx, E, u, px) {
    const beat = out3(u / 0.4), sw = 1.25 - 1.6 * beat; // from raised to swept down
    for (const sd of [-1, 1]) {
      ctx.save(); ctx.translate(sd * 0.2, 0.05); ctx.scale(sd, 1); ctx.rotate(-Math.PI / 2 + sw);
      for (let i = 3; i >= 0; i--) {
        ctx.save(); ctx.rotate(-0.28 * i); leaf(ctx, 0.78 - i * 0.1, 0.13, 0.45); ink(ctx, i % 2 ? '#55aef7' : '#7cc2ff', px, 2.6, '#2f72cc');
        line(ctx, [[0, 0.04], [0, (0.78 - i * 0.1) * 0.85]], 1.6 * px, '#e6f5ff'); ctx.restore();
      }
      ctx.restore();
    }
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) { const y0 = -0.35 - u * 0.9 - i * 0.08, x0 = (i - 1) * 0.17; line(ctx, [[x0, y0], [x0, y0 - 0.32 * (1 - u * 0.5)]], 4 * px, `rgba(230,246,255,${0.9 * (1 - u)})`); }
    for (let i = 0; i < 2; i++) { const g = clamp(u * 1.6 - i * 0.25, 0, 1); if (g <= 0 || g >= 1) continue; const r = 0.35 + g * 0.8, y0 = -0.1 - g * 0.5; // two gusts of air rolling away under it
      ctx.beginPath(); ctx.ellipse(0, y0, r, r * 0.32, 0, Math.PI * 0.15, Math.PI * 0.85); ctx.lineWidth = (7 - i * 2) * px * (1 - g * 0.5); ctx.strokeStyle = `rgba(255,255,255,${0.85 * (1 - g)})`; ctx.stroke(); }
    if (!low()) for (let i = 0; i < 5; i++) { const g = clamp(u * 1.3, 0, 1), a = -Math.PI / 2 + (rnd(i + 21) - 0.5) * 2.2, d = 0.4 + g * 1.1 * (0.6 + 0.4 * rnd(i + 5)); // loose feathers fluttering off
      ctx.save(); ctx.translate(Math.cos(a) * d + Math.sin(u * 9 + i) * 0.08, Math.sin(a) * d - g * 0.2); ctx.rotate(u * 6 + i * 1.3); ctx.globalAlpha = 1 - g; leaf(ctx, 0.2, 0.05, 0.45); ink(ctx, '#7cc2ff', px, 1.6, '#2f72cc'); ctx.restore(); }
    ctx.globalAlpha = 1;
  },
  // BULK chick PUFF: it swells: four riveted, rusty iron arrowheads shove out from it on the diagonals (bigger!) with a heavy
  // overshoot, steam bursting out between them
  stomp(ctx, E, u, px) {
    const g = back(u / 0.3, 2.6), d = 0.42 + 0.38 * g, fade = 1 - ss(0.7, 1, u);
    ctx.globalAlpha = fade;
    if (!low()) for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2, v = clamp(u * 1.4, 0, 1); for (let j = 0; j < 2; j++) { const r = 0.08 + v * 0.16 - j * 0.04, dd = 0.4 + v * 0.7 + j * 0.16; ctx.fillStyle = `rgba(245,245,240,${0.75 * (1 - v)})`; ctx.beginPath(); ctx.arc(Math.cos(a) * dd, Math.sin(a) * dd, Math.max(0.01, r), 0, TAU); ctx.fill(); } }
    for (let i = 0; i < 4; i++) {
      ctx.save(); ctx.rotate(Math.PI / 4 + (i * Math.PI) / 2); ctx.translate(0, d); ctx.scale(1.4, 1.4);
      poly(ctx, [[-0.2, 0], [0, 0.17], [0.2, 0], [0.09, 0], [0.09, -0.1], [-0.09, -0.1], [-0.09, 0]]); ink(ctx, '#8d939a', px, 3, '#2c3036');
      poly(ctx, [[-0.16, 0.01], [0, 0.14], [0.02, 0.11], [-0.1, 0.01]]); ctx.fillStyle = '#c8cdd3'; ctx.fill();
      ctx.beginPath(); ctx.ellipse(0.07, 0.04, 0.045, 0.025, 0.4, 0, TAU); ctx.fillStyle = '#b8642c'; ctx.fill(); // rust
      for (const [x, y] of [[-0.12, 0.02], [0.12, 0.02], [0, -0.06]]) { ctx.beginPath(); ctx.arc(x, y, 0.022, 0, TAU); ctx.fillStyle = '#dfe3e8'; ctx.fill(); ctx.lineWidth = 1.4 * px; ctx.strokeStyle = '#2c3036'; ctx.stroke(); }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  },
  // DRILL chick: a bit spins into the ring under it, chips thrown back out along its bore in a spiral
  drill(ctx, E, u, px) {
    const d = Math.hypot(E.x, E.y) || 1, dx = E.x / d, dy = E.y / d;
    ctx.rotate(Math.atan2(dy, dx) - Math.PI / 2); // +y = into the ring
    const sp = u * 40;
    poly(ctx, [[-0.14, 0.18], [0.14, 0.18], [0, 0.62]]); ink(ctx, '#8a929c', px, 2.6, '#2c323a');
    ctx.save(); poly(ctx, [[-0.14, 0.18], [0.14, 0.18], [0, 0.62]]); ctx.clip();
    poly(ctx, [[-0.14, 0.18], [0, 0.18], [0, 0.62]]); ctx.fillStyle = '#c8d0d8'; ctx.fill();
    for (let i = -3; i < 4; i++) { const y = 0.2 + ((i * 0.09 + (sp * 0.02)) % 0.45 + 0.45) % 0.45; line(ctx, [[-0.16, y], [0.16, y + 0.07]], 3 * px, '#4a525c'); line(ctx, [[-0.16, y - 0.02], [0.16, y + 0.05]], 1.6 * px, '#f4f7fa'); }
    ctx.restore();
    poly(ctx, [[-0.17, 0.12], [0.17, 0.12], [0.15, 0.2], [-0.15, 0.2]]); ink(ctx, '#b4622a', px, 2.2, '#2c323a'); // its rusty collar
    if (!low()) { ctx.lineCap = 'round'; for (let i = 0; i < 9; i++) { const k = ((i / 9) + u * 2.2) % 1, a = (rnd(i + 40) - 0.5) * 2.6 + Math.PI / 2, r0 = 0.6, r1 = r0 - 0.15 - k * 0.6; // orange sparks spraying back off the bit
      const x0 = Math.cos(a) * (r0 - r1) * 0.9, y0 = r0 - Math.abs(Math.sin(a)) * (r0 - r1) * 0.2 - k * 0.7; line(ctx, [[x0, y0], [x0 * 1.15, y0 + 0.08]], 2.6 * px, `rgba(255,${180 + (i % 3) * 25},60,${1 - k})`); } }
    const n = low() ? 7 : 12;
    for (let i = 0; i < n; i++) {
      const s = ((i / n) + u * 1.4) % 1, y = 0.55 - s * 1.35, x = Math.sin(s * 13 + i * 0.7 + u * 20) * 0.2 * (0.25 + s), r = 0.065 + 0.025 * (i % 3);
      ctx.globalAlpha *= 1; ctx.save(); ctx.translate(x, y); ctx.rotate(s * 9 + i);
      poly(ctx, [[r, 0], [-r * 0.6, r * 0.8], [-r * 0.7, -r * 0.7]]); ink(ctx, i % 2 ? '#e8d2a0' : '#a89a8a', px, 1.6, '#3a2a1a');
      ctx.restore();
    }
  },
  // FROST chick: ice shards grow along the curve of the ring the villain stands on, both sides of it
  iceshards(ctx, E, u, px) {
    const R = Math.hypot(E.x, E.y), a0 = Math.atan2(E.y, E.x), m = low() ? 3 : 4;
    ctx.translate(-E.x, -E.y);
    for (let i = -m; i <= m; i++) {
      const g = back((u - Math.abs(i) * 0.04) / 0.28), an = a0 + i * (0.5 / Math.max(1, R)), L = (0.8 - Math.abs(i) * 0.08) * g * (i % 2 ? 0.75 : 1), sd = i % 2 ? 1 : -1;
      if (g <= 0) continue;
      const cx = Math.cos(an), cy = Math.sin(an), tx = -cy, ty = cx, w = 0.1, bx = cx * R, by = cy * R, tip = [bx + cx * L * sd, by + cy * L * sd];
      poly(ctx, [[bx + tx * w, by + ty * w], tip, [bx - tx * w, by - ty * w]]); ink(ctx, '#bfeaff', px, 2.6, '#2a6aa8');
      line(ctx, [[bx, by], [bx + (tip[0] - bx) * 0.8, by + (tip[1] - by) * 0.8]], 1.6 * px, '#ffffff');
    }
  },
  // THUNDER chick: a forked bolt drops out of the sky onto the villain it hits (it reaches it)
  forkbolt(ctx, E, u, px) {
    const on = u < 0.1 || (u > 0.16 && u < 0.5) || u > 0.56; if (!on) return;
    const s = E.seed, H = 5, P = [[0.5, H]];
    for (let i = 1; i < 9; i++) P.push([0.5 * (1 - i / 9) + (rnd(s + i) - 0.5) * 0.5, H * (1 - i / 9)]);
    P.push([0, 0]);
    const forks = [[3, -1], [5, 1]].map(([j, sd]) => { const F = [P[j]]; for (let i = 1; i < 4; i++) F.push([P[j][0] + sd * i * 0.32 + (rnd(s * 3 + j + i) - 0.5) * 0.2, P[j][1] - i * 0.36]); return F; });
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const [w, c] of [[17, '#2a3fa8'], [10, '#ffd23a'], [4, '#ffffff']]) { line(ctx, P, w * px, c); for (const F of forks) line(ctx, F, w * 0.7 * px, c); }
  },
  // BOOM chick: a jagged comic blast cloud, three layers, outlined (no shock ring)
  kaboom(ctx, E, u, px) {
    const R = 1.05 * back(u / 0.22), n = low() ? 10 : 14;
    ctx.rotate(0.25 * u);
    for (const [k, f, l] of [[1, '#ff6a3c', '#2a1a14'], [0.66, '#ffc18a', null], [0.34, '#fff3b0', null]]) {
      const P = []; for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * TAU, r = R * k * (i % 2 ? 0.6 : 1) * (0.88 + 0.24 * rnd(E.seed + i)); P.push([Math.cos(a) * r, Math.sin(a) * r * 0.85]); }
      poly(ctx, P); if (l) ink(ctx, f, px, 3.4, l); else { ctx.fillStyle = f; ctx.fill(); }
    }
  },
  // DECOY chick: a puff of its own tan feathers flies up and flutters down (it fooled them)
  feathers(ctx, E, u, px) {
    const n = low() ? 4 : 7, T = u * 0.9;
    for (let i = 0; i < n; i++) {
      const a = Math.PI / 2 + (i - (n - 1) / 2) * 0.42, v = 2.4 + rnd(E.seed + i) * 1.2, x = Math.cos(a) * v * T * 0.8 + Math.sin(T * 9 + i) * 0.08, y = Math.sin(a) * v * T - 4.5 * T * T;
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(T * 8 + i * 2) * 0.9 + a - Math.PI / 2);
      leaf(ctx, 0.5, 0.13, 0.5); ink(ctx, i % 2 ? '#f2c58c' : '#fff0d8', px, 2.6, '#a8713a');
      line(ctx, [[0, -0.04], [0, 0.46]], 2 * px, '#a8713a');
      ctx.restore();
    }
  },
  // TWISTER chick: three spiral arms wind in on the villain (a swirl, not a ring)
  twist(ctx, E, u, px) {
    const g = out3(u / 0.4), sp = u * 9, m = low() ? 10 : 16;
    ctx.scale(1, 0.8); ctx.lineCap = 'round';
    for (let j = 0; j < 3; j++) {
      const P = []; for (let k = 0; k <= m; k++) { const s = k / m, r = (0.12 + 1.05 * s) * g, a = -sp + (j / 3) * TAU + s * 3.4; P.push([Math.cos(a) * r, Math.sin(a) * r]); }
      for (let k = 0; k < m; k++) { const w = (1 - k / m); line(ctx, [P[k], P[k + 1]], (3 + 9 * w) * px, '#2f9a86'); }
      for (let k = 0; k < m; k++) { const w = (1 - k / m); line(ctx, [P[k], P[k + 1]], (1.5 + 5 * w) * px, k % 3 ? '#7fe0c4' : '#dcfff4'); }
    }
  },
  // STICKY chick: a goo splat lands on the spot and drips
  goo(ctx, E, u, px) {
    const R = 0.55 * back(u / 0.2), n = 10, P = [];
    for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * TAU, r = R * (i % 2 ? 0.72 : 1) * (0.85 + 0.3 * rnd(E.seed + i)); P.push([Math.cos(a) * r, Math.sin(a) * r * 0.62]); }
    poly(ctx, P); ink(ctx, '#c78cff', px, 3, '#4f2386');
    for (let i = 0; i < 3; i++) { const x = (i - 1) * R * 0.45, L = 0.08 + 0.5 * ss(0.15, 0.95, u) * (0.6 + 0.4 * rnd(E.seed + 9 + i)); ctx.save(); ctx.translate(x, -R * 0.45); ctx.rotate(Math.PI); leaf(ctx, L, 0.07, 0.8); ink(ctx, '#b77cf2', px, 2.4, '#4f2386'); ctx.restore(); }
    ctx.fillStyle = '#f0dcff'; poly(ctx, [[-R * 0.45, R * 0.18], [-R * 0.2, R * 0.3], [-R * 0.12, R * 0.2], [-R * 0.38, R * 0.08]]); ctx.fill();
  },
  // SNAKE VENOM DUEL, the spit: a thick stream of venom arcs from the mouth to the other snake's face, a fat glob at
  // its head, the tail of the stream catching up (E.o.tx, E.o.ty: where it lands)
  venomJet(ctx, E, u, px) {
    const dx = (E.o.tx ?? E.x) - E.x, dy = (E.o.ty ?? E.y) - E.y, D = Math.hypot(dx, dy) || 1, nx = -dy / D, ny = dx / D, bow = Math.min(0.55, D * 0.24) * (E.seed % 2 ? 1 : -1);
    const at = (q) => [dx * q + nx * bow * Math.sin(q * Math.PI), dy * q + ny * bow * Math.sin(q * Math.PI)];
    const h = clamp(u / 0.6, 0, 1), tl = clamp((u - 0.22) / 0.6, 0, 1), N = 12, A = [], B = [];
    for (let i = 0; i <= N; i++) {
      const q = tl + (h - tl) * (i / N), [x, y] = at(q), [x2, y2] = at(Math.min(1, q + 0.02)), l = Math.hypot(x2 - x, y2 - y) || 1, ox = -(y2 - y) / l, oy = (x2 - x) / l;
      const w = (0.035 + 0.13 * Math.pow(i / N, 1.4)) * (1 + 0.22 * Math.sin(i * 1.7 + u * 30));
      A.push([x + ox * w, y + oy * w]); B.unshift([x - ox * w, y - oy * w]);
    }
    if (h > tl + 0.01) { poly(ctx, [...A, ...B]); ink(ctx, '#8fe04a', px, 2.8, '#2f6b14'); line(ctx, A.slice(2, N - 1), 1.6 * px, '#e4ffb0'); }
    for (let i = 0; i < (low() ? 3 : 6); i++) { const q = tl + (h - tl) * rnd(E.seed + i), [x, y] = at(q), o = (rnd(E.seed + 20 + i) - 0.5) * 0.6; ctx.save(); ctx.translate(x + nx * o, y + ny * o - 0.25 * u * rnd(E.seed + 30 + i)); ctx.rotate(Math.PI); leaf(ctx, 0.1, 0.035, 0.75); ink(ctx, '#8fe04a', px, 1.8, '#2f6b14'); ctx.restore(); }
    if (h < 0.999 || u < 0.66) { // the glob: wobbling, glossy
      const [x, y] = at(h), r = 0.21, P = []; for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU, q = r * (1 + 0.2 * Math.sin(a * 3 + u * 42)); P.push([x + Math.cos(a) * q, y + Math.sin(a) * q]); }
      poly(ctx, P); ink(ctx, '#a6ee5a', px, 3, '#2f6b14'); ctx.fillStyle = '#f2ffd6'; poly(ctx, [[x - r * 0.5, y + r * 0.2], [x - r * 0.2, y + r * 0.5], [x - r * 0.05, y + r * 0.3], [x - r * 0.35, y + r * 0.05]]); ctx.fill();
    }
  },
  // SNAKE VENOM DUEL, the hit: a jagged splat bursts over the face, long drops fly off it, and it runs down in drips
  venomSplat(ctx, E, u, px) {
    const R = 0.82 * back(u / 0.16), n = 11, P = [];
    for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * TAU + 0.2, r = R * (i % 2 ? 0.52 : 1) * (0.75 + 0.5 * rnd(E.seed + i)); P.push([Math.cos(a) * r, Math.sin(a) * r]); }
    for (let i = 0; i < (low() ? 4 : 7); i++) { // drops flung outward, long first, shortening as they fly
      const a = (i / 7) * TAU + rnd(E.seed + 40 + i), d = R * (0.9 + 1.6 * out3(u / 0.5) * (0.6 + 0.4 * rnd(E.seed + 50 + i))), L = 0.36 * (1 - ss(0.35, 0.8, u)) + 0.07;
      ctx.save(); ctx.rotate(a - Math.PI / 2); ctx.translate(0, d - L); leaf(ctx, L, 0.08, 0.7); ink(ctx, '#8fe04a', px, 2.4, '#2f6b14'); ctx.restore();
    }
    poly(ctx, P); ink(ctx, '#8fe04a', px, 3.2, '#2f6b14');
    ctx.save(); ctx.scale(0.56, 0.56); poly(ctx, P); ctx.fillStyle = '#c4f77a'; ctx.fill(); ctx.restore();
    for (let i = 0; i < 4; i++) { const x = (i - 1.5) * R * 0.36, L = 0.1 + 0.75 * ss(0.12, 0.9, u) * (0.5 + 0.5 * rnd(E.seed + 9 + i)); ctx.save(); ctx.translate(x, -R * 0.35); ctx.rotate(Math.PI); leaf(ctx, L, 0.085, 0.82); ink(ctx, '#7fd03e', px, 2.4, '#2f6b14'); ctx.restore(); }
    ctx.fillStyle = '#f2ffd6'; poly(ctx, [[-R * 0.4, R * 0.22], [-R * 0.16, R * 0.36], [-R * 0.08, R * 0.24], [-R * 0.32, R * 0.1]]); ctx.fill();
  },
  // PHOENIX chick: two wings of flame sweep up over the spot
  flamewings(ctx, E, u, px) {
    const sw = -0.5 + 0.85 * out3(u / 0.45);
    for (const sd of [-1, 1]) {
      ctx.save(); ctx.translate(sd * 0.15, 0.1); ctx.scale(sd, 1);
      for (let i = 3; i >= 0; i--) {
        const L = (1.0 - i * 0.14) * (0.5 + 0.5 * out3(u / 0.3)), a = -(0.35 + i * 0.34) + sw;
        ctx.save(); ctx.rotate(a); leaf(ctx, L, 0.14, 0.3); ink(ctx, i % 2 ? '#ff7a2a' : '#ff9a3a', px, 2.6, '#a8260e');
        ctx.scale(0.5, 0.75); leaf(ctx, L, 0.14, 0.3); ctx.fillStyle = '#ffd86a'; ctx.fill(); ctx.restore();
      }
      ctx.restore();
    }
  },
  // TICK-TOCK chick: two meshed cogs spin, then jolt to a stop (time stops)
  cogs(ctx, E, u, px) {
    const stop = clamp(u / 0.4, 0, 1), turn = (1 - Math.pow(1 - stop, 2)) * 2.4 + (stop >= 1 ? Math.sin((u - 0.4) * 30) * 0.05 * (1 - u) : 0);
    for (const [x, y, r, n, dir] of [[-0.3, 0.12, 0.36, 10, 1], [0.3, -0.2, 0.25, 7, -1.43]]) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(turn * dir);
      const P = []; for (let i = 0; i < n * 4; i++) { const a = (i / (n * 4)) * TAU, q = i % 4 < 2 ? r : r * 0.78; P.push([Math.cos(a) * q, Math.sin(a) * q]); }
      poly(ctx, P); ink(ctx, '#e2ae48', px, 3, '#5a3a10');
      star(ctx, 3, r * 0.42, r * 0.2); ink(ctx, '#2f7a8a', px, 2, '#5a3a10');
      ctx.restore();
    }
  },
  // BUBBLE chick: a cluster of bubbles wobbles up and pops (round: they are bubbles)
  bubbles(ctx, E, u, px) {
    const n = low() ? 5 : 8;
    for (let i = 0; i < n; i++) {
      const b = rnd(E.seed + i), r = 0.12 + 0.15 * b, y = u * (0.9 + b) + (i % 3) * 0.12, x = (i - (n - 1) / 2) * 0.2 + Math.sin(u * 10 + i) * 0.05, pop = u > 0.7 + b * 0.25;
      if (pop) continue;
      ctx.beginPath(); ctx.ellipse(x, y, r * (1 + 0.08 * Math.sin(u * 20 + i)), r, 0, 0, TAU);
      ctx.fillStyle = 'rgba(200,240,255,0.35)'; ctx.fill(); ctx.lineWidth = 2.2 * px; ctx.strokeStyle = '#2f8fd0'; ctx.stroke();
      twinkle(ctx, x - r * 0.35, y + r * 0.35, r * 0.35, '#ffffff'); if (i % 3 === 0) twinkle(ctx, x + r * 0.4, y - r * 0.3, r * 0.2, '#ff8ad0');
    }
  },
  // STONE shell shrugs a hit: a square stone plate slams over the shell
  stoneplate(ctx, E, u, px) {
    const s = 0.4 * (1.5 - 0.5 * back(u / 0.22)), r = 0.07;
    ctx.rotate(-0.14);
    poly(ctx, [[-s + r, -s], [s - r, -s], [s, -s + r], [s, s - r], [s - r, s], [-s + r, s], [-s, s - r], [-s, -s + r]]); ink(ctx, 'rgba(155,145,137,0.9)', px, 3.6, '#3a3430');
    poly(ctx, [[-s * 0.8, s * 0.35], [-s * 0.8, s * 0.8], [s * 0.35, s * 0.8], [s * 0.2, s * 0.6], [-s * 0.6, s * 0.6]]); ctx.fillStyle = 'rgba(214,206,196,0.95)'; ctx.fill();
    line(ctx, [[s * 0.1, s], [0, s * 0.3], [s * 0.25, -s * 0.1], [s * 0.05, -s * 0.5]], 2.4 * px, '#3a3430');
  },
  // GOLDEN shell saves it: a five-point gold star pops with points thrown off along its arms
  goldstar(ctx, E, u, px) {
    const R = 0.5 * back(u / 0.25), rot = 0.6 * (1 - out3(u));
    star(ctx, 5, R, R * 0.45, rot); ink(ctx, '#ffcf3a', px, 3.2, '#8a5208');
    ctx.save(); ctx.translate(-R * 0.12, R * 0.12); star(ctx, 5, R * 0.42, R * 0.2, rot); ctx.fillStyle = '#fff3b0'; ctx.fill(); ctx.restore();
    for (let i = 0; i < 5; i++) { const a = rot + Math.PI / 2 + (i / 5) * TAU, d = R * (1.15 + 1.3 * out3(u)); ctx.save(); ctx.translate(Math.cos(a) * d, Math.sin(a) * d); ctx.rotate(a - Math.PI / 2); poly(ctx, [[0, 0.1], [0.04, 0], [0, -0.1], [-0.04, 0]]); ink(ctx, '#fff3b0', px, 1.6, '#8a5208'); ctx.restore(); }
  },
  // SLOW FUSE: a fuse rope, its spark crawling slowly back along it, the burnt part behind
  fuse(ctx, E, u, px) {
    ctx.scale(1.6, 1.6);
    const m = 20, P = []; for (let i = 0; i <= m; i++) { const s = i / m; P.push([-0.9 + 1.8 * s, Math.sin(s * 9) * 0.08]); }
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    line(ctx, P, 9 * px, LINE); line(ctx, P, 5.5 * px, '#d9b070');
    const at = 0.85 - 0.25 * out3(u), j = Math.round(at * m);
    line(ctx, P.slice(j), 5.5 * px, '#5a5048');
    const [sx, sy] = P[j], fl = 0.75 + 0.25 * Math.sin(u * 60);
    twinkle(ctx, sx, sy, 0.2 * fl, '#ffb347'); twinkle(ctx, sx, sy, 0.11 * fl, '#fff3b0');
    for (let i = 0; i < 3; i++) { const x = sx - 0.35 - i * 0.16 - u * 0.2; ctx.globalAlpha *= 1; line(ctx, [[x + 0.07, sy + 0.12], [x, sy + 0.2], [x + 0.07, sy + 0.28]], 3 * px, 'rgba(255,240,200,0.8)'); }
  },
  // LASER CANNON booster (2026-12-14): red sparks rush in to a point and a charge ring snaps shut on it, a lens flash
  chargeup(ctx, E, u, px) {
    const k = out3(Math.min(1, u / 0.6)), n = low() ? 6 : 10;
    ctx.lineCap = 'round';
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU + 0.4, r0 = 1.3 - 1.1 * k, r1 = r0 + 0.28 * (1 - k); line(ctx, [[Math.cos(a) * r0, Math.sin(a) * r0], [Math.cos(a) * r1, Math.sin(a) * r1]], 4 * px, '#ff5a3c'); }
    ctx.strokeStyle = '#ff3b24'; ctx.lineWidth = 5 * px; ctx.beginPath(); ctx.arc(0, 0, 0.75 - 0.45 * k, 0, TAU * Math.min(1, u / 0.5)); ctx.stroke();
    if (u > 0.5) { const f = 1 - (u - 0.5) / 0.5; twinkle(ctx, 0, 0, 0.45 * f, '#ffb08a'); twinkle(ctx, 0, 0, 0.22 * f, '#fff6ee'); }
  },
  // REWIND: clock hands sweep backwards, ghosts of the hand trailing behind them
  clockhands(ctx, E, u, px) {
    const g = 1.6 * back(u / 0.2), m = Math.PI / 2 + out3(u) * TAU * 1.25, h = Math.PI / 2 + out3(u) * TAU * 0.3;
    ctx.scale(g, g); ctx.lineCap = 'round';
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, r0 = i % 3 ? 0.56 : 0.5; line(ctx, [[Math.cos(a) * r0, Math.sin(a) * r0], [Math.cos(a) * 0.64, Math.sin(a) * 0.64]], (i % 3 ? 3 : 5) * px, '#e8c36a'); }
    for (let k = 3; k >= 0; k--) { const a = m - k * 0.22; ctx.globalAlpha *= 1; line(ctx, [[0, 0], [Math.cos(a) * 0.52, Math.sin(a) * 0.52]], (k ? 4 : 8) * px, k ? `rgba(255,240,200,${0.5 - k * 0.1})` : LINE); }
    line(ctx, [[0, 0], [Math.cos(m) * 0.5, Math.sin(m) * 0.5]], 4.5 * px, '#fff3c0');
    line(ctx, [[0, 0], [Math.cos(h) * 0.32, Math.sin(h) * 0.32]], 9 * px, LINE); line(ctx, [[0, 0], [Math.cos(h) * 0.3, Math.sin(h) * 0.3]], 5 * px, '#e8c36a');
    star(ctx, 4, 0.07, 0.035, 0); ink(ctx, '#e8c36a', px, 2);
  },
  // SPONGE pad: the sponge under the egg squashes flat and drips
  sponge(ctx, E, u, px) {
    const q = Math.sin(clamp(u / 0.4, 0, 1) * Math.PI), sy = 1 - 0.5 * q, sx = 1 + 0.2 * q, w = 0.5 * sx, h = 0.16 * sy;
    ctx.translate(0, -0.34);
    poly(ctx, [[-w, -h], [w, -h], [w + 0.03, h], [-w - 0.03, h]]); ink(ctx, '#ffd84a', px, 3, '#8a5a08');
    for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.ellipse(-w * 0.75 + i * w * 0.3, (i % 2 ? 0.4 : -0.35) * h, 0.035 * sx, 0.025 * sy, 0, 0, TAU); ctx.fillStyle = '#c98a12'; ctx.fill(); }
    for (let i = 0; i < 3; i++) { const L = 0.05 + 0.3 * ss(0.2, 0.9, u) * (0.6 + 0.4 * rnd(E.seed + i)); ctx.save(); ctx.translate((i - 1) * w * 0.7, -h); ctx.rotate(Math.PI); leaf(ctx, L, 0.045, 0.8); ink(ctx, '#bfe6ff', px, 1.8, '#2f72cc'); ctx.restore(); }
  },
  // WIDE NEST: woven straw strips stretch out of both sides of the basket, chevrons pushing outwards
  weave(ctx, E, u, px) {
    const W = (E.o.w || 2.4) / 2, ext = (E.o.w || 2.4) * 0.2 * out3(u / 0.45), h = 0.13;
    for (const sd of [-1, 1]) {
      const x0 = sd * W * 0.8, x1 = sd * (W * 0.8 + ext);
      ctx.save(); poly(ctx, [[x0, -h], [x1, -h * 0.8], [x1, h * 0.8], [x0, h]]); ink(ctx, '#d9b45a', px, 2.6, '#6b4a14'); ctx.clip();
      for (let i = -8; i < 8; i++) { const x = x0 + i * 0.1; line(ctx, [[x, -h], [x + 0.26, h]], 2 * px, '#8a6420'); line(ctx, [[x + 0.26, -h], [x, h]], 1.4 * px, '#f3dc9a'); }
      ctx.restore();
      for (let i = 0; i < 2; i++) { const x = x1 + sd * (0.14 + i * 0.14 + 0.1 * out3(u)); line(ctx, [[x - sd * 0.08, 0.12], [x, 0], [x - sd * 0.08, -0.12]], 4 * px, `rgba(255,236,170,${1 - u * 0.6})`); }
    }
  },
  // SCARECROW: straw bursts out of the ground and the hat pops up and tips to the villains
  straw(ctx, E, u, px) {
    const g = out3(u / 0.3), n = low() ? 6 : 9;
    ctx.lineCap = 'round';
    for (let i = 0; i < n; i++) { const a = Math.PI / 2 + (i - (n - 1) / 2) * 0.2, L = (0.45 + 0.25 * rnd(E.seed + i)) * g; const P = [[0, 0], [Math.cos(a) * L, Math.sin(a) * L]]; line(ctx, P, 6 * px, '#8a6420'); line(ctx, P, 3 * px, '#f0d060'); }
    const hy = 0.5 + 0.45 * back(u / 0.3), tip = Math.sin(clamp((u - 0.3) / 0.5, 0, 1) * Math.PI) * 0.45;
    ctx.save(); ctx.translate(0, hy); ctx.rotate(tip);
    poly(ctx, [[-0.42, 0], [0.42, 0], [0.38, 0.06], [-0.38, 0.06]]); ink(ctx, '#a8742a', px, 2.6, '#4a2a0a');
    poly(ctx, [[-0.2, 0.05], [0.2, 0.05], [0.14, 0.34], [-0.14, 0.34]]); ink(ctx, '#a8742a', px, 2.6, '#4a2a0a');
    poly(ctx, [[-0.19, 0.08], [0.19, 0.08], [0.18, 0.13], [-0.18, 0.13]]); ctx.fillStyle = '#d23a2a'; ctx.fill();
    ctx.restore();
  },
  // LUCKY FRECKLES: a four-leaf clover pops and turns
  clover(ctx, E, u, px) {
    const s = 0.34 * back(u / 0.25);
    ctx.translate(0, 0.45); ctx.rotate(0.6 * out3(u));
    line(ctx, [[0, 0], [0.05, -s * 1.4]], 4 * px, '#2f7a35');
    for (let i = 0; i < 4; i++) {
      ctx.save(); ctx.rotate((i / 4) * TAU + Math.PI / 4);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(-s * 0.9, s * 0.5, -s * 0.5, s * 1.25, 0, s * 0.9); ctx.bezierCurveTo(s * 0.5, s * 1.25, s * 0.9, s * 0.5, 0, 0); ctx.closePath();
      ink(ctx, '#5fd16a', px, 2.6, '#1f5a22'); line(ctx, [[0, 0.02], [0, s * 0.75]], 1.6 * px, '#b6ffa0'); ctx.restore();
    }
  },
  // THICK SHELL (dino): a row of back plates stands up over the shell
  plates(ctx, E, u, px) {
    for (let i = 0; i < 4; i++) {
      const a = Math.PI * (0.72 - i * 0.147), g = back((u - i * 0.05) / 0.22), h = (i === 1 || i === 2 ? 0.42 : 0.3) * g;
      if (g <= 0) continue;
      const cx = Math.cos(a), cy = Math.sin(a), tx = -cy, ty = cx, b = 0.28;
      poly(ctx, [[cx * b + tx * 0.12, cy * b + ty * 0.12], [cx * (b + h), cy * (b + h)], [cx * b - tx * 0.12, cy * b - ty * 0.12]]); ink(ctx, '#7fe08a', px, 3, '#1f5a22');
      line(ctx, [[cx * b, cy * b], [cx * (b + h * 0.8), cy * (b + h * 0.8)]], 1.6 * px, '#d8ffd0');
    }
  },
  // HOT SHELL (lava): the shell glows: wavy heat ribbons rise off it, an ember on each
  heat(ctx, E, u, px) {
    const g = out3(u / 0.35);
    for (let i = 0; i < 3; i++) {
      const x0 = (i - 1) * 0.22, P = [];
      for (let k = 0; k <= 10; k++) { const s2 = k / 10; P.push([x0 + Math.sin(s2 * 9 - u * 14 + i * 2) * 0.07 * (0.4 + s2), 0.25 + s2 * 0.75 * g]); }
      line(ctx, P, 11 * px, '#8a2208'); line(ctx, P, 7 * px, i % 2 ? '#ffb347' : '#ff7a1a'); line(ctx, P.slice(0, 7), 2.6 * px, '#fff3b0');
      twinkle(ctx, P[10][0], P[10][1] + 0.05, 0.08, '#ffd84a');
    }
  },
  // FROST TOUCH: a frost cap clamps on the villain it touched, icicles growing down from it
  icecap(ctx, E, u, px) {
    const g = back(u / 0.28);
    ctx.translate((E.o.vx ?? E.x) - E.x, (E.o.vy ?? E.y) - E.y + 0.25);
    const P = [[-0.5 * g, 0]]; for (let i = 0; i <= 8; i++) P.push([-0.5 * g + i * 0.125 * g, 0.12 + (i % 2 ? 0.1 : 0.02) * g]); P.push([0.5 * g, 0]);
    for (let i = 4; i >= 0; i--) { const x = -0.4 * g + i * 0.2 * g, L = (0.16 + 0.22 * ((i * 7) % 3) / 2) * ss(0.1, 0.6, u); P.push([x + 0.05, 0], [x, -L], [x - 0.05, 0]); }
    poly(ctx, P); ink(ctx, '#d6f2ff', px, 3, '#2a6aa8');
    line(ctx, [[-0.38 * g, 0.08], [0.3 * g, 0.12]], 2.4 * px, '#ffffff');
  },
  // ZAP (thunder egg): a crackling arc jumps from the egg to the villain it touched
  arc(ctx, E, u, px, T) {
    const vx = (E.o.vx ?? E.x + 0.6) - E.x, vy = (E.o.vy ?? E.y) - E.y, L = Math.hypot(vx, vy) || 1, nx = -vy / L, ny = vx / L, f = Math.floor(T * 22);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let s = 0; s < 2; s++) {
      const P = [[0, 0]]; for (let i = 1; i < 7; i++) { const j = (rnd(f * 7 + i + s * 31) - 0.5) * 0.3; P.push([vx * i / 7 + nx * j, vy * i / 7 + ny * j]); } P.push([vx, vy]);
      for (const [w, c] of [[11, '#1b5f9e'], [5.5, '#9fdcff'], [2, '#ffffff']]) line(ctx, P, w * (s ? 0.6 : 1) * px, c);
    }
  },
  // PEARL SHINE: a scallop shell opens like a fan behind the egg
  scallop(ctx, E, u, px) {
    const open = out3(u / 0.35), n = 7, R = 0.62, span = 2.4 * open, a0 = Math.PI / 2 - span / 2;
    if (span < 0.05) return;
    ctx.translate(0, -0.25);
    ctx.beginPath(); ctx.moveTo(0, 0);
    for (let i = 0; i <= n; i++) { const a = a0 + (i / n) * span, am = a0 + ((i + 0.5) / n) * span; ctx.lineTo(Math.cos(a) * R, Math.sin(a) * R); if (i < n) ctx.quadraticCurveTo(Math.cos(am) * R * 1.12, Math.sin(am) * R * 1.12, Math.cos(a + span / n) * R, Math.sin(a + span / n) * R); }
    ctx.closePath(); ink(ctx, '#ffd8ef', px, 2.8, '#a04a80');
    for (let i = 1; i < n; i++) { const a = a0 + (i / n) * span; line(ctx, [[0, 0], [Math.cos(a) * R * 0.95, Math.sin(a) * R * 0.95]], 1.8 * px, '#e88ac0'); }
    twinkle(ctx, -0.2, 0.42, 0.12 * Math.sin(Math.PI * clamp(u * 1.6, 0, 1)), '#ffffff');
  },
  // SNAP BACK (gator): a pair of toothy jaws snaps shut on the villain carrying the egg
  jaws(ctx, E, u, px) {
    const gap = 0.32 * (1 - out3(u / 0.28));
    ctx.translate((E.o.vx ?? E.x) - E.x, (E.o.vy ?? E.y) - E.y);
    for (const sd of [1, -1]) {
      const P = [[-0.55, sd * gap], [-0.4, sd * (gap + 0.2)], [0.5, sd * (gap + 0.12)], [0.58, sd * gap]];
      for (let i = 6; i >= 0; i--) { const x = -0.5 + i * 0.16; P.push([x + 0.08, sd * gap], [x, sd * (gap - 0.1)]); }
      poly(ctx, P); ink(ctx, '#4aa84f', px, 2.8, '#1f4a22');
      for (let i = 0; i < 7; i++) { const x = -0.5 + i * 0.16; poly(ctx, [[x, sd * gap], [x + 0.08, sd * gap], [x + 0.04, sd * (gap - 0.09)]]); ctx.fillStyle = '#ffffff'; ctx.fill(); }
    }
  },
  // STAR PULL (galaxy): a tapered starry streak from the orb into the egg
  starstreak(ctx, E, u, px) {
    const ox = (E.o.ox ?? E.x) - E.x, oy = (E.o.oy ?? E.y) - E.y, L = Math.hypot(ox, oy) || 1, nx = -oy / L, ny = ox / L, w = 0.18 * (1 - u * 0.5);
    poly(ctx, [[nx * w, ny * w], [ox, oy], [-nx * w, -ny * w]]); ctx.fillStyle = 'rgba(191,168,255,0.7)'; ctx.fill();
    for (let i = 0; i < 4; i++) { const s = ((i / 4) + u * 1.6) % 1; twinkle(ctx, ox * (1 - s), oy * (1 - s), 0.15 * (1 - s * 0.5), i % 2 ? '#ffffff' : '#d8ccff'); }
  },
  // GRIP (robot): cleats bite into the ice under the egg
  cleats(ctx, E, u, px) {
    const d = 0.04 * Math.sin(clamp(u / 0.4, 0, 1) * Math.PI);
    for (let i = 0; i < 3; i++) { const x = (i - 1) * 0.22; ctx.save(); ctx.translate(x, -0.3 - d); poly(ctx, [[-0.08, 0.05], [0.08, 0.05], [0.05, -0.11], [-0.05, -0.11]]); ink(ctx, '#cfe4ff', px, 2.6, '#33404a'); ctx.beginPath(); ctx.arc(0, 0, 0.02, 0, TAU); ctx.fillStyle = '#33404a'; ctx.fill(); ctx.restore(); }
  },
  // an orb is taken: the power's own emblem jumps out of the egg (its shape is the power's), straight streaks round it
  emblem(ctx, E, u, px, T) {
    const s = 0.8 * back(u / 0.25) * (1 - 0.15 * u), y = 0.25 + 0.4 * out3(u / 0.5), id = E.o.power;
    if (id && id.startsWith('hatch_')) { ctx.save(); ctx.translate(0, y); ctx.scale(s / 100, -s / 100); if (HATCH_ART.draw) HATCH_ART.draw(ctx, id.slice(6), 0, 0, 70, T); ctx.restore(); } // a hatch orb: the chick itself
    else drawPowerEmblem(ctx, id, 0, y, s, T);
  },
};

/* ---------------------------------------------------------------- the registry */
// snd: [sound, pitch, vol] layers from the bank (src/audio.js); the first layer is the power's own voice
const R = (ev, fx, d, snd, more) => ({ ev, fx, d, snd, ...more });
export const PFX = {
  // a villain's own attack (sim.js DUEL card): the snakes' venom duel
  'snake:spit': R('venomSpit', 'venomJet', 0.5, [['wind_gust', 2.6, 0.7], ['squish', 1.5, 0.8]]),
  'snake:venom': R('venomHit', 'venomSplat', 1.1, [['lava_sizzle', 1.7, 0.9], ['squish', 0.55, 1]]),
  // power chicks (render/chicks.js chickEvent)
  'chick:glow': R('chickFlash', 'beams', 0.6, [['thunder', 1.6, 0.8], ['fire_ignite', 1.4, 1]]),
  'chick:dash': R('chickPower', 'dashBlades', 0.34, [['wind_gust', 1.8, 0.8]], { ext: ['render/chicks.js', 'drawSlashes'] }),
  'chick:swoop': R('chickPower', 'wings', 0.55, [['wing_bat', 1.2, 0.8], ['wind_gust', 1.3, 0.7]]),
  'chick:bulk': R('chickPower', 'stomp', 0.55, [['puff_swell', 0.8, 0.9], ['bubble_on', 0.6, 0.6]]),
  'chick:pick': R('chickPower', 'drill', 0.6, [['motor_tick', 2.2, 1], ['gear_whir', 1.6, 0.5]]),
  'chick:peck': R('chickRoar', 'sunRoar', 1.25, [['thunder', 0.75, 1], ['wind_gust', 0.7, 0.9], ['twin_hatch', 1.5, 0.8]], { ext: ['render/chicks.js', 'drawRoars'] }),
  // the strike chicks (render/strike.js strikeEvent, render/premium.js)
  'strike:freeze': R('stkHit', 'iceshards', 0.6, [['glass_crack', 0.75, 1], ['glass_break', 1.3, 0.5]]),
  'strike:thunder': R('stkHit', 'forkbolt', 0.6, [['thunder', 1.2, 0.8], ['jelly_zap', 0.8, 0.5]]),
  'strike:bomb': R('stkHit', 'kaboom', 0.5, [['bomb_explode', 1, 1]]),
  'strike:decoy': R('stkHit', 'feathers', 0.6, [['decoy_peep', 1, 0.9], ['hen_land', 1.6, 0.6]]),
  'strike:tornado': R('stkHit', 'twist', 0.6, [['wind_gust', 1.1, 0.9], ['gear_whir', 0.7, 0.4]]),
  'strike:glue': R('stkHit', 'goo', 0.6, [['squish', 0.7, 1]]),
  'strike:phoenix': R('stkHit', 'flamewings', 0.6, [['fire_burn', 1.3, 0.6], ['fire_breath', 1.2, 0.5]]),
  'strike:tock': R('stkTock', 'cogs', 0.6, [['strike_hit', 1.4, 1], ['unlock', 0.8, 0.7]]),
  'strike:bubble': R('stkHit', 'bubbles', 0.6, [['bubble_on', 0.9, 1], ['bubble_pop', 1.7, 0.4]]),
  // start boosters (store)
  'boost:stone': R('stoneHit softLand', 'stoneplate', 0.5, [['rock_hit', 0.6, 0.8], ['steel_on', 0.8, 0.5]]),
  'boost:golden': R('goldenSave', 'goldstar', 0.55, [['steel_clang', 1.6, 0.6], ['thorn_snap', 1.2, 0.8]]),
  'boost:time': R('start', 'fuse', 0.6, [['ember_hiss', 0.55, 0.6], ['slot_tick', 0.6, 0.5]]),
  'boost:rewind': R('rewind', 'clockhands', 0.6, [['rewind', 0.8, 0.9]]),
  'boost:sponge': R('softLand', 'sponge', 0.5, [['squish', 1.5, 0.8], ['splash', 1.8, 0.4]]),
  'boost:nest': R('start', 'weave', 0.6, [['gear_whir', 0.9, 0.5], ['cluck', 1.3, 0.6]]),
  'boost:snips': R('stkSnip', 'shears', 0.7, [['thorn_snap', 1.5, 0.55]], { ext: ['render/premium.js', 'function shears'] }), // (already its own: shears close on each thorn; its sound is main.js EVENT_SFX)
  'boost:scare': R('start', 'straw', 0.6, [['wood_break', 1.5, 0.5], ['wing_bat', 0.7, 0.6]]),
  'boost:laser': R('start', 'chargeup', 0.55, [['steel_on', 1.1, 0.7], ['fire_ignite', 1.4, 0.4]]), // 2026-12-14 the laser cannon start booster (its shot is the laser orb's own power)
  // helpers (ITEM_ORDER): the rooster's crow is its own sound wave (render/allies.js soundRings)
  'helper:ally': R('allyCrow', 'crowWave', 0.75, [['crow_old', 1, 1]], { ext: ['render/allies.js', 'soundRings'] }),
  // the egg skins' powers (sim/perks.js 'perk', main.js perkBeat)
  'perk:speckled': R('perk', 'clover', 0.55, [['near_miss', 1, 0.8]]),
  'perk:dino': R('perk', 'plates', 0.5, [['thorn_snap', 1, 1], ['steel_on', 1.4, 0.4]]),
  'perk:lava': R('perk', 'heat', 0.55, [['fire_burn', 1, 1], ['fire_ignite', 1.3, 0.5]]),
  'perk:frosty': R('perk', 'icecap', 0.55, [['frost_lick', 1, 0.7], ['glass_crack', 1.1, 0.6]]),
  'perk:thunder': R('perk', 'arc', 0.45, [['jelly_zap', 1.3, 0.8], ['thunder', 1.5, 0.4]]),
  'perk:pearl': R('perk', 'scallop', 0.55, [['glass_crack', 1.5, 0.5], ['unlock', 1.2, 0.5]]),
  'perk:gator': R('perk', 'jaws', 0.45, [['gator_snap', 1, 0.8]]),
  'perk:galaxy': R('perk', 'starstreak', 0.4, [['power_pickup', 1.35, 0.5]]),
  'perk:robot': R('perk', 'cleats', 0.35, [['motor_tick', 1.6, 0.35]]),
};
// orbs: taking one is the power's moment; its emblem is the shape, its own sound under the pickup's hero beat
const ORB_SND = {
  fire_red: ['fire_ignite', 1], fire_black: ['fire_ignite', 0.7], fire_green: ['unlock', 1.3], fire_gold: ['twin_hatch', 1], stone: ['steel_on', 1], bubble: ['bubble_on', 1.2],
  water: ['splash', 1], thunder: ['thunder', 1], thorn: ['thorn_hit', 1], magnet: ['unlock', 0.9], twin: ['twin_hatch', 1.25], golden: ['steel_clang', 1.2], hourglass: ['rewind', 1.2],
  feather: ['unlock', 1.6], rockskin: ['steel_on', 0.75], curse: ['thorn_hit', 0.7], frost: ['glass_crack', 1.25], frostnova: ['glass_crack', 1], shock: ['thunder', 1.8],
  thunderclap: ['thunder', 0.9], laser: ['fire_ignite', 1.8], spin: ['wind_gust', 0.9], pepper: ['squish', 0.9], shrink: ['bubble_pop', 1.5], iron: ['steel_on', 1.3],
  decoy: ['twin_hatch', 0.8], warp: ['portal_enter', 1], hatch_glow: ['twin_hatch', 1.4], hatch_dash: ['twin_hatch', 1.6], hatch_swoop: ['twin_hatch', 1.8], hatch_bulk: ['twin_hatch', 2],
  hatch_pick: ['twin_hatch', 2.2],
};
for (const id in ORB_SND) PFX['orb:' + id] = R('pickup', 'emblem:' + id, 0.6, [[ORB_SND[id][0], ORB_SND[id][1], 0.7]], { orb: id });
export const ORB_IDS = Object.keys(ORB_SND);

// the particles each power throws (the fx pool; capped and halved on PERF.low there)
const SPAWN = {
  'chick:glow': (fx, x, y) => fx.sparkle(x, y, 14, '#fff2a0'),
  'chick:swoop': (fx, x, y) => fx.dust(x, y - 0.3, 4, 'rgba(225,242,255,0.8)'),
  'chick:bulk': (fx, x, y) => fx.dust(x, y - 0.35, 8, 'rgba(200,240,160,0.8)'),
  'chick:pick': (fx, x, y) => fx.chips(x, y, '#e8d2a0', 5, 2),
  'strike:freeze': (fx, x, y) => fx.chips(x, y, '#cfefff', 8, 2.6),
  'strike:bomb': (fx, x, y) => fx.chips(x, y, '#5a3a2a', 8, 3.2),
  'strike:glue': (fx, x, y) => fx.burst(x, y, 8, (i, a, b) => ({ x, y, vx: (a - 0.5) * 4, vy: b * 3.5, g: 9, life: 0.6 + b * 0.4, size: 0.05 + a * 0.04, color: i % 2 ? '#c08af6' : '#8a52cc', type: 'drop', floor: y - 0.3 })),
  'strike:phoenix': (fx, x, y) => fx.burst(x, y, 10, (i, a, b) => ({ x: x + (a - 0.5) * 0.5, y, vx: (a - 0.5) * 2, vy: 1.2 + b * 2.2, drag: 1.3, life: 0.5 + b * 0.5, size: 0.05 + a * 0.05, color: i % 3 ? '#ff6a1a' : '#ffb02a', hot: '#fff3b0', type: 'flame' })),
  'boost:stone': (fx, x, y) => fx.chips(x, y - 0.2, '#8a8078', 7, 2.4),
  'boost:sponge': (fx, x, y) => fx.burst(x, y - 0.3, 6, (i, a, b) => ({ x: x + (a - 0.5) * 0.8, y: y - 0.3, vx: (a - 0.5) * 2.4, vy: 0.8 + b * 1.4, g: 9, life: 0.6, size: 0.035 + a * 0.02, color: '#bfe6ff', type: 'drop', floor: y - 0.7 })),
  'snake:venom': (fx, x, y) => { fx.chips(x, y, '#8be04e', 14, 3); fx.smoke(x, y, 4, 'rgba(120,200,80,0.5)'); },
  'perk:lava': (fx, x, y) => fx.smoke(x, y + 0.25, 2),
  'perk:dino': (fx, x, y) => fx.chips(x, y, '#5fd16a', 5, 2),
  'perk:gator': (fx, x, y, o) => fx.chips(o.vx ?? x, o.vy ?? y, '#4aa84f', 5, 2),
};

/* ---------------------------------------------------------------- firing and drawing */
const LIVE = []; // { id, f, x, y, o, d, seed, t0 }
const STARTED = new WeakSet(); // sims whose start boosters have had their moment
const MAXLIVE = 16;
let seedN = 1;
export function powerFx(id, x, y, o, audio, fx) {
  const P = PFX[id];
  if (!P) return false;
  o = o || {};
  if (audio && !o.mute) for (const [n, p, v] of P.snd) audio.play(n, { pitch: p, vol: v });
  if (!P.ext) {
    LIVE.push({ id, f: P.fx.startsWith('emblem:') ? 'emblem' : P.fx, x, y, o: P.orb ? { ...o, power: P.orb } : o, d: P.d, seed: (seedN = (seedN * 7 + 13) % 997), t0: null });
    if (LIVE.length > MAXLIVE) LIVE.shift();
  }
  if (fx && SPAWN[id]) SPAWN[id](fx, x, y, o);
  return true;
}
export function pfxOn() { return LIVE.length > 0; }
export function pfxWants(sim) { return LIVE.length > 0 || (!!sim && !STARTED.has(sim)); }

// the start boosters' moment: the first frames of a run with them armed
function startMoments(sim, api) {
  if (!sim || STARTED.has(sim) || !(sim.t > 0.35)) return;
  STARTED.add(sim);
  if (sim.t > 3) return; // (a rewound or resumed run)
  const O = sim.opts || {};
  if (O.nest && sim.nest) { const n = sim.nest.getPosition(); powerFx('boost:nest', n.x, n.y + 0.15, { w: sim.nestW }, api.audio, api.fx); }
  if (O.time) powerFx('boost:time', 0, (sim.outerR || 3) + 0.35, null, api.audio, api.fx);
}

// world space, last of the world (main.js, beside drawRoars), so the colours stay true over the weather and tint
export function drawPowerFx(ctx, sim, t, k, api = {}) {
  startMoments(sim, api);
  if (!LIVE.length) return;
  const px = 1 / k, calm = !!api.calm;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (let i = LIVE.length - 1; i >= 0; i--) {
    const E = LIVE[i];
    if (E.t0 == null || t < E.t0) E.t0 = t;
    const T = t - E.t0, D = calm ? 0.35 : E.d;
    if (T > D) { LIVE.splice(i, 1); continue; }
    const u = calm ? 0.6 : T / D, a = calm ? 1 - T / D : 1 - ss(0.62, 1, u);
    const f = FX[E.f];
    if (!f || a <= 0.01) continue;
    const eg = E.o.egg; if (eg && eg.body && eg.alive && E.f !== 'drill') { const q = eg.body.getPosition(); E.x = q.x; E.y = q.y; } // it rides on the chick
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(E.x, E.y);
    try { f(ctx, E, u, px, calm ? 0 : T); } catch (e) { /* art must never break the frame */ }
    ctx.restore();
  }
  ctx.restore();
}
// for tools/test-powerfx.mjs and the proof strips
export const PFX_DRAW = FX;
export function pfxClear() { LIVE.length = 0; }
export { POWER_INFO };
