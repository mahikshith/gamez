// Eggscape — procedural level themes & backdrops (Canvas 2D, no assets, no deps).
// createBackdrop(theme, seed) -> { resize, draw, drawAmbient, drawGround }
// Static scenery is prerendered into up to 3 parallax layers in resize(); draw() only blits
// them plus a handful of animated elements. World camera is y-up (planck), meters.

import { freeCanvas } from './render/cvfree.js'; // 0.8.10: a backdrop gives its layers back when it is rebuilt or dropped
import { PERF } from './perf.js'; // 2026-11-19 graphics quality: Low flattens the layers, Medium/Low drop the light shafts
import { lookOf } from './road.js'; // 0.8.17: sixty levels; the backdrop look of a level that moved
import { FARM_ART, setSceneCalm as farmCalm } from './render/farmscene.js'; // 2026-11-20: the Farm's five landmark scenes (coop .. redbarn)
let SCENE_CALM = false;
export function setSceneCalm(v) { SCENE_CALM = !!v; farmCalm(v); } // (the ground's live bits rest too)

// ---------------------------------------------------------------- math / rng / color
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const fract = (x) => x - Math.floor(x);
const wrap = (v, m) => ((v % m) + m) % m;
function hash32(s) { let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) {
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.r = (x, y) => x + (y - x) * f();
  f.i = (x, y) => Math.floor(x + (y - x + 1) * f());
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  return f;
}
const hexRgb = (h) => { h = h.slice(1); if (h.length === 3) h = h.replace(/./g, '$&$&'); const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgbHex = (c) => '#' + c.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => { const A = hexRgb(a), B = hexRgb(b); return rgbHex(A.map((v, i) => lerp(v, B[i], t))); };
const rgba = (h, a) => { const [r, g, b] = hexRgb(h); return `rgba(${r},${g},${b},${a})`; };
const shade = (h, k) => (k >= 0 ? mix(h, '#ffffff', k) : mix(h, '#000000', -k));

// ---------------------------------------------------------------- canvas helpers
function mkCanvas(w, h) {
  const c = typeof document !== 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(1, 1);
  c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
  return c;
}
// sprite: CSS-size w,h painted by fn(c) at dpr resolution
function sprite(dpr, w, h, fn) {
  const cv = mkCanvas(w * dpr, h * dpr), c = cv.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0); fn(c, w, h);
  return { cv, w, h };
}
const blit = (ctx, sp, x, y, s = 1) => ctx.drawImage(sp.cv, x - sp.w * s / 2, y - sp.h * s / 2, sp.w * s, sp.h * s);
function grad(c, x0, y0, x1, y1, stops) { const g = c.createLinearGradient(x0, y0, x1, y1); for (const [o, k] of stops) g.addColorStop(o, k); return g; }
const vg = (c, y0, y1, stops) => grad(c, 0, y0, 0, y1, stops);
function rect(c, x, y, w, h, f) { c.fillStyle = f; c.fillRect(x, y, w, h); }
function circle(c, x, y, r, f) { c.beginPath(); c.arc(x, y, Math.max(0.1, r), 0, TAU); c.fillStyle = f; c.fill(); }
function ell(c, x, y, rx, ry, f, rot = 0) { c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, TAU); c.fillStyle = f; c.fill(); }
function poly(c, p, f) { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); if (f) { c.fillStyle = f; c.fill(); } }
function rrect(c, x, y, w, h, r, f) { c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h); if (f) { c.fillStyle = f; c.fill(); } }
function glow(c, x, y, r, col, a = 1) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(col, a)); g.addColorStop(0.3, rgba(col, a * 0.5)); g.addColorStop(0.65, rgba(col, a * 0.14)); g.addColorStop(1, rgba(col, 0));
  c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r);
}
function line(c, x0, y0, x1, y1, col, w) { c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.strokeStyle = col; c.lineWidth = w; c.stroke(); }

// ---------------------------------------------------------------- terrain
function waveFn(R, y0, amp, wl) {
  const p = [R.r(0, TAU), R.r(0, TAU), R.r(0, TAU)];
  return (x) => y0 - amp * (0.55 * Math.sin(x / wl * TAU + p[0]) + 0.3 * Math.sin(x / (wl * 0.47) * TAU + p[1]) + 0.15 * Math.sin(x / (wl * 0.21) * TAU + p[2]));
}
function ridgeFn(R, W, y0, amp, rough = 0.55, lv = 7) {
  const n = 1 << lv, a = new Float32Array(n + 1);
  a[0] = R.r(-0.5, 0.5); a[n] = R.r(-0.5, 0.5);
  for (let st = n, sc = 1; st > 1; st >>= 1, sc *= rough) { const h = st >> 1; for (let i = h; i < n; i += st) a[i] = (a[i - h] + a[i + h]) / 2 + R.r(-1, 1) * sc; }
  let mn = Infinity, mx = -Infinity; for (const v of a) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
  return (x) => { const f = clamp(x / W, 0, 1) * n, i = Math.min(n - 1, f | 0), v = a[i] + (a[i + 1] - a[i]) * (f - i); return y0 - amp * ((v - mn) / (mx - mn)); };
}
function pathFn(c, W, H, fn, step = 4) { c.beginPath(); c.moveTo(-4, H + 4); for (let x = -4; x <= W + step; x += step) c.lineTo(x, fn(x)); c.lineTo(W + step, H + 4); c.closePath(); }
function fillFn(c, W, H, fn, f, step = 4) { pathFn(c, W, H, fn, step); c.fillStyle = f; c.fill(); }
function rimFn(c, W, fn, col, w, step = 4) { c.beginPath(); for (let x = -4; x <= W + step; x += step) x < 0 ? c.moveTo(x, fn(x)) : c.lineTo(x, fn(x)); c.strokeStyle = col; c.lineWidth = w; c.stroke(); }
// ---------------------------------------------------------------- props
function cloudSprite(dpr, w, top, bot, R) {
  const h = w * 0.5;
  return sprite(dpr, w, h, (c) => {
    const puffs = [], n = 5 + (R() * 3 | 0);
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; const r = w * (0.09 + 0.11 * Math.sin(t * Math.PI)) * R.r(0.85, 1.15); puffs.push([w * (0.13 + 0.74 * t), h * 0.86 - r * 0.7, r]); }
    c.save(); c.beginPath(); c.rect(0, 0, w, h * 0.86); c.clip();
    for (const [x, y, r] of puffs) circle(c, x, y, r, bot);
    for (const [x, y, r] of puffs) circle(c, x - r * 0.1, y - r * 0.14, r * 0.86, top);
    c.restore();
    rrect(c, w * 0.1, h * 0.86 - w * 0.025, w * 0.8, w * 0.025, w * 0.012, bot);
  });
}
function sun(c, x, y, r, core, halo) {
  glow(c, x, y, r * 9, halo, 0.5); glow(c, x, y, r * 3.2, halo, 0.75);
  const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#fffdf0'); g.addColorStop(1, core);
  circle(c, x, y, r, g);
}
// flat-shaded mountain range: lit left faces, shaded right faces, optional snow caps
function mountains(c, W, base, n, hmin, hmax, lit, dark, snow, R, wk = 1) {
  const pk = []; for (let i = 0; i < n; i++) pk.push({ x: (i + R.r(0.15, 0.85)) / n * W * 1.1 - W * 0.05, h: R.r(hmin, hmax) });
  pk.sort((a, b) => b.h - a.h);
  for (const p of pk) {
    const hw = p.h * R.r(1.2, 1.7) * wk, tx = p.x, ty = base - p.h, j = () => R.r(-0.04, 0.04) * p.h;
    const M = [tx - hw, base + 2, tx - hw * 0.62, base - p.h * 0.38 + j(), tx - hw * 0.4, base - p.h * 0.55 + j(), tx - hw * 0.18, base - p.h * 0.84 + j(), tx, ty,
      tx + hw * 0.16, base - p.h * 0.8 + j(), tx + hw * 0.33, base - p.h * 0.66 + j(), tx + hw * 0.6, base - p.h * 0.36 + j(), tx + hw, base + 2];
    const D = [tx, ty, ...M.slice(10), tx + hw * 0.25, base + 2, tx + hw * 0.1, base - p.h * 0.35, tx + hw * 0.05, base - p.h * 0.7];
    poly(c, M, lit); poly(c, D, dark);
    if (snow) {
      c.save(); poly(c, M); c.clip();
      const sl = ty + p.h * R.r(0.28, 0.4); c.beginPath(); c.moveTo(tx - hw, ty - 5);
      for (let k = 0; k <= 8; k++) c.lineTo(tx - hw * 0.6 + k * hw * 0.15, sl + (k % 2 ? -1 : 1) * p.h * 0.06 + R.r(-0.03, 0.03) * p.h);
      c.lineTo(tx + hw, ty - 5); c.closePath(); c.fillStyle = snow[0]; c.fill();
      poly(c, D); c.clip(); c.fillStyle = snow[1]; c.fill(); c.restore();
    }
  }
}
// sand dunes: sharp crests, curved lit windward slopes (left), shaded slip faces sweeping down-right
function dunes(c, W, H, base, amp, n, lit, dark, rim, R) {
  const C = []; let x = -R.r(0.3, 0.9) * W / n;
  while (x < W + W / n * 1.5) { C.push([x, base - amp * R.r(0.5, 1.05)]); x += W / n * R.r(0.75, 1.3); }
  const T = (i) => [lerp(C[i][0], C[i + 1][0], R.r(0.3, 0.42)), base + amp * 0.2];
  const tr = C.slice(0, -1).map((_, i) => T(i));
  const up = (t, cr) => c.bezierCurveTo(lerp(t[0], cr[0], 0.45), t[1], lerp(t[0], cr[0], 0.7), cr[1] + (t[1] - cr[1]) * 0.12, cr[0], cr[1]);
  const down = (cr, t) => c.bezierCurveTo(lerp(cr[0], t[0], 0.25), lerp(cr[1], t[1], 0.4), lerp(cr[0], t[0], 0.6), t[1], t[0], t[1]);
  c.beginPath(); c.moveTo(C[0][0], H + 4); c.lineTo(C[0][0], C[0][1]);
  for (let i = 0; i < tr.length; i++) { down(C[i], tr[i]); up(tr[i], C[i + 1]); }
  c.lineTo(C[C.length - 1][0], H + 4); c.closePath(); c.fillStyle = lit; c.fill();
  for (let i = 0; i < tr.length; i++) {
    const cr = C[i], t = tr[i], d = t[0] - cr[0];
    c.beginPath(); c.moveTo(cr[0], cr[1]); down(cr, t);
    c.bezierCurveTo(t[0] + d * 0.4, t[1] + amp * 0.2, t[0] + d * 0.3, H, t[0] + d * 0.1, H + 4);
    c.lineTo(cr[0] - d * 0.6, H + 4);
    c.bezierCurveTo(cr[0] - d * 0.5, cr[1] + amp * 1.2, cr[0] - d * 0.05, cr[1] + amp * 0.5, cr[0], cr[1]);
    c.fillStyle = dark; c.fill();
    if (rim && i > 0) { c.beginPath(); c.moveTo(lerp(tr[i - 1][0], cr[0], 0.55), lerp(tr[i - 1][1], cr[1], 0.8)); c.quadraticCurveTo(lerp(tr[i - 1][0], cr[0], 0.85), cr[1] + (tr[i - 1][1] - cr[1]) * 0.05, cr[0], cr[1]); c.strokeStyle = rim; c.lineWidth = Math.max(1, amp * 0.05); c.lineCap = 'round'; c.stroke(); }
  }
}
function roundTree(c, x, y, s, trunk, dark, light, R, fruit, mid) {
  c.fillStyle = trunk; poly(c, [x - 0.07 * s, y, x - 0.04 * s, y - 0.55 * s, x + 0.04 * s, y - 0.55 * s, x + 0.07 * s, y], trunk);
  const B = [[0, -0.72, 0.34], [-0.27, -0.6, 0.25], [0.27, -0.62, 0.27], [-0.13, -0.92, 0.27], [0.15, -0.9, 0.26]];
  for (const b of B) circle(c, x + b[0] * s, y + b[1] * s, b[2] * s, dark);
  if (mid) for (const b of B) circle(c, x + (b[0] - 0.03) * s, y + (b[1] - 0.04) * s, b[2] * s * 0.86, mid);
  for (const b of B) circle(c, x + (b[0] - 0.06) * s, y + (b[1] - 0.08) * s, b[2] * s * 0.66, light);
  if (fruit) for (let i = 0; i < 14; i++) { const a = R.r(0, TAU), d = R.r(0.05, 0.4) * s, fx = x + Math.cos(a) * d, fy = y - 0.76 * s + Math.sin(a) * d * 0.75; circle(c, fx, fy, 0.026 * s, fruit); circle(c, fx - 0.008 * s, fy - 0.008 * s, 0.009 * s, 'rgba(255,255,255,0.6)'); }
}
function pine(c, x, y, s, dark, light, snow, trunk) {
  rect(c, x - s * 0.035, y - s * 0.16, s * 0.07, s * 0.16, trunk || shade(dark, -0.3));
  for (let i = 0; i < 4; i++) {
    const ty = y - s * (0.12 + i * 0.2), wd = s * 0.3 * (1 - i * 0.19), ap = ty - s * 0.32;
    poly(c, [x - wd, ty, x, ap, x + wd, ty], dark);
    poly(c, [x - wd, ty, x, ap, x - wd * 0.1, ty + s * 0.02], light);
    if (snow) { poly(c, [x - wd * 0.62, ty - s * 0.1, x, ap, x + wd * 0.5, ty - s * 0.12, x + wd * 0.1, ty - s * 0.07, x - wd * 0.25, ty - s * 0.1], snow); }
  }
}
function deadTree(c, x, y, s, col, R, depth = 6) {
  c.strokeStyle = col; c.lineCap = 'round';
  const br = (x0, y0, a, len, w, d) => {
    const x1 = x0 + Math.cos(a) * len, y1 = y0 + Math.sin(a) * len;
    c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo((x0 + x1) / 2 + R.r(-1, 1) * len * 0.15, (y0 + y1) / 2, x1, y1); c.stroke();
    if (d <= 0) return;
    const k = d > depth - 2 ? 2 : R() < 0.7 ? 2 : 3;
    for (let i = 0; i < k; i++) br(x1, y1, a + R.r(-0.75, 0.75) + (i - (k - 1) / 2) * 0.35, len * R.r(0.62, 0.8), w * 0.62, d - 1);
  };
  br(x, y, -Math.PI / 2 + R.r(-0.15, 0.15), s * 0.3, s * 0.07, depth);
}
function palm(c, x, y, s, col, lean, R) {
  const tx = x + lean * s * 0.5, ty = y - s;
  c.strokeStyle = col; c.lineCap = 'round';
  for (let i = 0; i < 10; i++) {
    const t0 = i / 10, t1 = (i + 1) / 10;
    const px = (t) => x + lean * s * 0.5 * t * t, py = (t) => y - s * t;
    c.lineWidth = s * (0.07 - 0.03 * t0); c.beginPath(); c.moveTo(px(t0), py(t0)); c.lineTo(px(t1), py(t1)); c.stroke();
  }
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI / 2 + (i - 3) * 0.48 + R.r(-0.1, 0.1), L = s * R.r(0.42, 0.55);
    const ex = tx + Math.cos(a) * L, ey = ty + Math.sin(a) * L * 0.5 + L * 0.35;
    const mx = tx + Math.cos(a) * L * 0.5, my = ty + Math.sin(a) * L * 0.5 - L * 0.05;
    c.beginPath(); c.moveTo(tx, ty); c.quadraticCurveTo(mx, my - s * 0.07, ex, ey); c.quadraticCurveTo(mx, my + s * 0.04, tx, ty); c.fillStyle = col; c.fill();
  }
}
function stars(c, W, H, n, R, maxY, col = '#ffffff') {
  for (let i = 0; i < n; i++) { const y = R() * R() * maxY; c.globalAlpha = R.r(0.25, 0.9); circle(c, R() * W, y, R() < 0.9 ? R.r(0.4, 1) : R.r(1.2, 1.7), col); }
  c.globalAlpha = 1;
}
function moon(c, x, y, r, col, halo, crater) {
  glow(c, x, y, r * 5, halo, 0.45); glow(c, x, y, r * 2, halo, 0.5);
  circle(c, x, y, r, col);
  c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.clip();
  circle(c, x + r * 0.35, y + r * 0.2, r * 0.95, rgba(crater, 0.25));
  circle(c, x - r * 0.3, y - r * 0.2, r * 0.2, rgba(crater, 0.4)); circle(c, x + r * 0.25, y - r * 0.4, r * 0.12, rgba(crater, 0.4)); circle(c, x - r * 0.05, y + r * 0.45, r * 0.15, rgba(crater, 0.35));
  c.restore();
}
function rays(c, x, y, ang, spread, len, n, col, a, R) {
  c.save(); c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const t = ang + (i / (n - 1) - 0.5) * spread + R.r(-0.04, 0.04), w = R.r(0.02, 0.06);
    const ex = x + Math.cos(t) * len, ey = y + Math.sin(t) * len;
    c.fillStyle = grad(c, x, y, ex, ey, [[0, rgba(col, a * R.r(0.5, 1))], [1, rgba(col, 0)]]);
    poly(c, [x + Math.cos(t + 1.57) * len * 0.01, y + Math.sin(t + 1.57) * len * 0.01, x + Math.cos(t - w) * len, y + Math.sin(t - w) * len, x + Math.cos(t + w) * len, y + Math.sin(t + w) * len]); c.fill();
  }
  c.restore();
}
function grassTufts(c, W, fn, col, h, R, dens = 0.15) {
  c.fillStyle = col;
  for (let x = 0; x < W; x += 1 / dens * R.r(0.5, 1.5)) {
    const y = fn(x) + 1, k = R.i(2, 4); c.beginPath(); c.moveTo(x - h * 0.3, y);
    for (let j = 0; j < k; j++) { const bx = x - h * 0.3 + (j + 0.5) / k * h * 0.6; c.lineTo(bx + R.r(-0.2, 0.2) * h, y - h * R.r(0.6, 1)); c.lineTo(bx + h * 0.15, y); }
    c.closePath(); c.fill();
  }
}

// ---------------------------------------------------------------- scenes
// Each scene: veil [color, alpha] (center calming tint), optional prep(S), sky/far/near painters (layer coords),
// optional back/mid/front(ctx,t,S) per-frame animations (drawn after sky/far/near respectively, in layer coords).
const ART = {};

// 1 ------------------------------------------------ Sunny Farm
ART.farm = {
  atmo: { haze: ['#e6f5ff', 0.4], bloom: ['#ffffff', 0.4, 10], key: ['#fff6c0', 0.2], shadow: ['#0c3a2a', 0.22], shafts: ['#fff8d8', 0.09] },
  frame: { kit: 'leafy', cols: ['#3a2a1a', '#1c5a2a', '#2c7a34', '#4c9c40'], flowers: ['#ffffff', '#ffe066', '#ff9ec7'], tone: ['#0a2a1c', 0.22] },
  stage: { flowers: ['#ffffff', '#ffe066', '#ff9ec7', '#ffffff'] },
  variants: [null, null, null, null, 'golden', 'moon'], // 0.8.17: the sixth, Midnight Raid (road.js lookOf): the farm by moonlight
  veil: ['#3a8ad0', 0.16],
  prep(S) {
    const { u, R, dpr } = S;
    S.cl = [0, 1, 2].map((i) => cloudSprite(dpr, (24 + i * 8) * u, '#ffffff', '#cfe2f2', R));
    S.cls = Array.from({ length: 6 }, (_, i) => ({ x: R(), y: R.r(0.04, 0.3) * S.H, v: R.r(1.2, 2.6) * u, k: i % 3, s: R.r(0.75, 1.1) }));
  },
  sky(c, S) {
    const { W, H, u } = S;
    rect(c, 0, 0, W, H, vg(c, 0, S.hz, [[0, '#3f9fe6'], [0.6, '#8fcdf2'], [1, '#dff3fb']]));
    sun(c, W * 0.15, H * 0.11, 5.5 * u, '#ffe98a', '#fff3c0');
  },
  back(ctx, t, S) { driftSprites(ctx, t, S, S.cl, S.cls); },
  far(c, S) {
    const { W, H, u, R, hz } = S, B = S.gy - hz;
    const f1 = waveFn(R, hz - 6 * u, 4 * u, 75 * u);
    fillFn(c, W, H, f1, vg(c, hz - 14 * u, hz + 10 * u, [[0, '#a7dcb0'], [1, '#8ccb98']]));
    const bx = W * 0.8;
    for (let x = R.r(0, 10) * u; x < W; x += R.r(5, 14) * u) if (Math.abs(x - bx) > 9 * u) roundTree(c, x, f1(x) + 1.5 * u, R.r(4, 6.5) * u, '#6f9a74', '#79b582', '#93c999', R);
    barn(c, bx, f1(bx) + 1.2 * u, 0.72 * u);
    const f2 = waveFn(R, hz + B * 0.1, 3 * u, 58 * u);
    fillFn(c, W, H, f2, vg(c, hz - 4 * u, S.gy, [[0, '#8fd36b'], [1, '#6db84e']]));
    c.save(); pathFn(c, W, H, f2); c.clip(); c.strokeStyle = 'rgba(70,140,50,0.2)'; c.lineWidth = 0.9 * u;
    for (let x = -H; x < W + H; x += 3.2 * u) { c.beginPath(); c.moveTo(x, hz - 6 * u); c.lineTo(x + H * 0.5, H); c.stroke(); }
    c.restore(); rimFn(c, W, f2, 'rgba(200,240,150,0.6)', 0.6 * u);
  },
  near(c, S) {
    const { W, H, u, R, gy } = S, B = gy - S.hz;
    const f3 = waveFn(R, S.by(0.42), Math.min(4 * u, B * 0.1), 95 * u);
    fillFn(c, W, H, f3, vg(c, S.by(0.3), gy, [[0, '#62c247'], [1, '#3f9a35']]));
    rimFn(c, W, f3, '#9be06e', 0.7 * u);
    const fh = Math.min(6.5 * u, B * 0.24);
    fence(c, W, (x) => f3(x) + B * 0.12, fh * 0.85, fh, '#f7efe0', '#cbbd9f');
    for (let i = 0; i < W / u * 0.6; i++) { const x = R() * W, y = lerp(f3(x) + B * 0.2, gy + 2 * u, R()); circle(c, x, y, R.r(0.3, 0.5) * u, R.pick(['#ffffff', '#ffe066', '#ff9ec7', '#ffffff'])); }
    roundTree(c, W * 0.035, gy + 3 * u, 32 * u, '#7a5233', '#2f8a3a', '#5fb84a', R, null, '#43a03f');
    roundTree(c, W * 0.965, gy + 3 * u, 24 * u, '#7a5233', '#2f8a3a', '#5fb84a', R, null, '#43a03f');
    grassTufts(c, W, (x) => f3(x) + B * 0.2, '#4aa83c', 1.8 * u, R, 0.2 / u);
  },
};
function driftSprites(ctx, t, S, sps, list, f = 0.15) {
  S.tf(ctx, f);
  for (const o of list) { const sp = sps[o.k], span = S.W + sp.w * o.s; const x = wrap(o.x * span + t * o.v, span) - sp.w * o.s * 0.5; blit(ctx, sp, x, o.y, o.s); }
  ctx.restore();
}
function barn(c, x, y, s) {
  rect(c, x + 9 * s, y - 15 * s, 4.5 * s, 15 * s, '#b8c4cf'); rect(c, x + 11.2 * s, y - 15 * s, 2.3 * s, 15 * s, '#97a5b2');
  c.beginPath(); c.arc(x + 11.25 * s, y - 15 * s, 2.25 * s, Math.PI, 0); c.fillStyle = '#8d99a6'; c.fill();
  rect(c, x - 7 * s, y - 7 * s, 7 * s, 7 * s, '#d24a3f'); rect(c, x, y - 7 * s, 8 * s, 7 * s, '#a8372f');
  poly(c, [x - 7.6 * s, y - 7 * s, x - 3.5 * s, y - 11.5 * s, x + 0.6 * s, y - 7 * s], '#d24a3f');
  poly(c, [x - 3.5 * s, y - 11.5 * s, x + 4.5 * s, y - 11.5 * s, x + 8.6 * s, y - 7 * s, x + 0.6 * s, y - 7 * s], '#6a3a33');
  c.strokeStyle = '#fff4e6'; c.lineWidth = 0.45 * s; c.strokeRect(x - 5 * s, y - 4.6 * s, 3 * s, 4.6 * s);
  c.beginPath(); c.moveTo(x - 5 * s, y - 4.6 * s); c.lineTo(x - 2 * s, y); c.moveTo(x - 2 * s, y - 4.6 * s); c.lineTo(x - 5 * s, y); c.stroke();
  rect(c, x - 4.1 * s, y - 9.3 * s, 1.2 * s, 1.2 * s, '#fff4e6');
}
function fence(c, W, fn, gap, hgt, col, dark) {
  c.lineCap = 'butt';
  for (const k of [0.38, 0.75]) { c.beginPath(); for (let x = -4; x < W + 8; x += 4) { const y = fn(x) - hgt * k; x < 0 ? c.moveTo(x, y) : c.lineTo(x, y); } c.strokeStyle = dark; c.lineWidth = hgt * 0.13; c.stroke(); c.save(); c.translate(0, -hgt * 0.035); c.strokeStyle = col; c.lineWidth = hgt * 0.08; c.stroke(); c.restore(); }
  for (let x = gap * 0.3; x < W + gap; x += gap) { const y = fn(x); rect(c, x - hgt * 0.07, y - hgt, hgt * 0.14, hgt, dark); rect(c, x - hgt * 0.07, y - hgt, hgt * 0.08, hgt, col); poly(c, [x - hgt * 0.07, y - hgt, x, y - hgt * 1.1, x + hgt * 0.07, y - hgt], col); }
}

// 2 ------------------------------------------------ Hay Barn (interior)
ART.barn = {
  atmo: { key: ['#ffd9a0', 0.2], shadow: ['#140804', 0.35] },
  frame: { kit: 'timber', cols: ['#1c0e06', '#3a2212', '#7a5230'], rope: '#a8843e', hay: ['#f0cc6a', '#b8862e', '#ffe08a'], tone: ['#1c0e06', 0.2] },
  stage: { top: '#e2b955', soil: '#6a4524', straw: ['#f3d27a', '#d8aa47', '#b8862e', '#ffe9a0'] },
  veil: ['#2e1b10', 0.3],
  prep(S) { S.gl = sprite(S.dpr, 34 * S.u, 34 * S.u, (c, w) => glow(c, w / 2, w / 2, w / 2, '#ffc56a', 0.8)); },
  sky(c, S) {
    const { W, H, u, R } = S;
    rect(c, 0, 0, W, H, vg(c, 0, H, [[0, '#3c2416'], [0.5, '#6b4126'], [1, '#4a2c19']]));
    for (let x = 0; x < W; x += 7 * u) {
      const k = R.r(-0.08, 0.08); rect(c, x, 0, 7 * u, H, rgba(k > 0 ? '#ffd9a0' : '#000000', Math.abs(k)));
      rect(c, x, 0, 0.45 * u, H, 'rgba(25,12,5,0.55)');
      for (let j = 0; j < 3; j++) ell(c, x + R.r(2, 5) * u, R() * H, 0.8 * u, 0.4 * u, 'rgba(40,20,8,0.35)');
    }
    const ow = S.port ? W * 0.3 : Math.max(16 * u, W * 0.13), oh = ow * 1.1, ox = W * 0.07, oy = S.port ? H * 0.065 : H * 0.12;
    S.win = [ox, oy, ow, oh];
    rect(c, ox - 1.2 * u, oy - 1.2 * u, ow + 2.4 * u, oh + 2.4 * u, '#2a170c');
    c.save(); c.beginPath(); c.rect(ox, oy, ow, oh); c.clip();
    rect(c, ox, oy, ow, oh, vg(c, oy, oy + oh, [[0, '#9fd6f2'], [0.65, '#fff2cf'], [1, '#fff2cf']]));
    fillFn(c, ox + ow, oy + oh, (x) => oy + oh * 0.72 - Math.sin((x - ox) / ow * 3 + 1) * oh * 0.06, '#9fd27a');
    fillFn(c, ox + ow, oy + oh, (x) => oy + oh * 0.84 - Math.sin((x - ox) / ow * 5) * oh * 0.03, '#7dbf5c');
    c.restore();
    c.strokeStyle = '#3a2213'; c.lineWidth = 1.4 * u; c.beginPath(); c.moveTo(ox + ow / 2, oy); c.lineTo(ox + ow / 2, oy + oh); c.moveTo(ox, oy + oh / 2); c.lineTo(ox + ow, oy + oh / 2); c.stroke();
  },
  far(c, S) {
    const { W, H, u, R } = S, [ox, oy, ow, oh] = S.win;
    c.save(); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const x0 = ox + ow * (0.05 + i * 0.25), x1 = x0 + ow * 0.18, d = H * 0.95, sx = d * 0.5;
      c.fillStyle = grad(c, x0, oy, x0 + sx, oy + d, [[0, 'rgba(255,214,140,0.16)'], [0.55, 'rgba(255,200,120,0.05)'], [1, 'rgba(255,200,120,0)']]);
      poly(c, [x0, oy + oh * 0.2, x1, oy + oh * 0.2, x1 + sx * 1.1, oy + d, x0 + sx * 0.92, oy + d]); c.fill();
    }
    c.restore();
    const beam = '#2e1a0d', beamL = '#4d2e17', ty = H * 0.03;
    rect(c, 0, ty, W, 3.2 * u, beam); rect(c, 0, ty, W, 1 * u, beamL);
    for (let x = W * 0.3; x < W + 20 * u; x += Math.max(40 * u, W * 0.3)) {
      c.strokeStyle = beam; c.lineWidth = 2.6 * u; c.beginPath(); c.moveTo(x - 14 * u, ty); c.lineTo(x, -2 * u); c.lineTo(x + 14 * u, ty); c.stroke();
    }
    // hay loft (full width above the vault in portrait, side lofts in landscape)
    const ly = S.port ? H * 0.27 : H * 0.42, spans = S.port ? [[0, W]] : [[0, W * 0.24], [W * 0.76, W]];
    for (const [a, b] of spans) {
      for (let x = a - 4 * u; x < b + 4 * u; x += 3.6 * u) { const s = R.r(0.6, 1); ell(c, x, ly - 0.5 * u, 4 * u * s, 3.4 * u * s, '#b8862e'); ell(c, x - 0.8 * u, ly - 1.4 * u, 3 * u * s, 2.2 * u * s, '#d8aa47'); }
      rect(c, a, ly, b - a, 2.6 * u, '#2e1a0d'); rect(c, a, ly, b - a, 0.8 * u, '#5a361b');
      c.strokeStyle = '#d8aa47'; c.lineWidth = 0.3 * u; for (let k = 0; k < (b - a) / u * 0.4; k++) { const x = lerp(a, b, R()); c.beginPath(); c.moveTo(x, ly + 2.4 * u); c.lineTo(x + R.r(-1, 1) * u, ly + R.r(3.5, 6) * u); c.stroke(); }
    }
    for (const x of S.port ? [W * 0.05, W * 0.95] : [W * 0.04, W * 0.2, W * 0.8, W * 0.96]) { rect(c, x - 1.8 * u, ly, 3.6 * u, H, '#331d0f'); rect(c, x - 1.8 * u, ly, 1.1 * u, H, '#56331a'); }
    S.lan = S.port ? [[W * 0.66, H * 0.15], [W * 0.9, H * 0.19]] : [[W * 0.27, H * 0.17], [W * 0.88, H * 0.27]];
    for (const [x, y] of S.lan) lantern(c, x, y, u, ty + 3 * u);
  },
  near(c, S) {
    const { W, H, u, R, gy } = S;
    rect(c, 0, gy - 2 * u, W, H, vg(c, gy - 2 * u, H, [[0, '#7a5326'], [1, '#4f3216']]));
    const bw = 15 * u, bh = 8.5 * u;
    const stack = (x0, dir, rows) => { for (let r = 0; r < rows; r++) for (let i = 0; i < rows - r; i++) bale(c, x0 + dir * (i * bw + r * bw * 0.5) - (dir < 0 ? bw : 0), gy + 1.5 * u - (r + 1) * bh, bw, bh, R, u); };
    stack(-4 * u, 1, 3); stack(W + 4 * u, -1, S.port ? 2 : 3);
    c.strokeStyle = '#e1b552'; c.lineWidth = 0.35 * u;
    for (let i = 0; i < W / u * 0.8; i++) { const x = R() * W, y = gy - 2 * u + R() * 3 * u, a = R.r(-0.6, 0.6); c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * 2.5 * u, y + Math.sin(a) * 2.5 * u); c.stroke(); }
    const px = W * (S.port ? 0.86 : 0.78); line(c, px, gy + 1 * u, px - 6 * u, gy - 33 * u, '#8a5a2c', 0.9 * u);
    c.strokeStyle = '#9aa0a8'; c.lineWidth = 0.5 * u; for (let k = -1; k <= 1; k++) { c.beginPath(); c.moveTo(px - 6 * u, gy - 33 * u); c.quadraticCurveTo(px - 6 * u + k * 1.6 * u, gy - 35 * u, px - 6.6 * u + k * 1.8 * u, gy - 40 * u); c.stroke(); }
  },
  front(ctx, t, S) {
    S.tf(ctx, 0.4);
    for (let i = 0; i < S.lan.length; i++) { const [x, y] = S.lan[i]; ctx.globalAlpha = 0.22 + 0.1 * Math.sin(t * 7.3 + i * 2) * Math.sin(t * 3.1 + i); blit(ctx, S.gl, x, y + S.u * 1.5); }
    ctx.globalAlpha = 1; ctx.restore();
  },
};
function lantern(c, x, y, u, top) {
  line(c, x, top, x, y - 3 * u, '#1e120a', 0.4 * u);
  glow(c, x, y + 1.5 * u, 28 * u, '#ffb54d', 0.45);
  rect(c, x - 2.2 * u, y - 3 * u, 4.4 * u, 1.2 * u, '#2b1c12');
  rrect(c, x - 1.8 * u, y - 1.8 * u, 3.6 * u, 5.5 * u, 1.2 * u, '#ffd27a'); circle(c, x, y + 1.2 * u, 1.2 * u, '#fff1c4');
  c.strokeStyle = '#2b1c12'; c.lineWidth = 0.4 * u; c.beginPath(); c.moveTo(x, y - 1.8 * u); c.lineTo(x, y + 3.7 * u); c.stroke();
  rect(c, x - 2.2 * u, y + 3.7 * u, 4.4 * u, 1 * u, '#2b1c12');
}
function bale(c, x, y, w, h, R, u) {
  rrect(c, x, y, w, h, 1.4 * u, '#c99a3c');
  rrect(c, x, y, w, h * 0.45, 1.4 * u, '#e2b955');
  rect(c, x, y + h * 0.82, w, h * 0.18, 'rgba(90,55,15,0.35)');
  c.strokeStyle = 'rgba(120,80,25,0.5)'; c.lineWidth = 0.25 * u;
  for (let i = 0; i < 14; i++) { const sx = x + R() * w, sy = y + R() * h; c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx + R.r(1, 3) * u, sy + R.r(-0.5, 0.5) * u); c.stroke(); }
  for (const k of [0.28, 0.72]) rect(c, x + w * k, y, 0.6 * u, h, '#7a4d1e');
}

// 3 ------------------------------------------------ Apple Orchard
ART.orchard = {
  atmo: { haze: ['#fff0d2', 0.4], bloom: ['#fff6e0', 0.4, 10], key: ['#ffe9b0', 0.2], shadow: ['#1c3a1a', 0.22], shafts: ['#fff0c8', 0.1] },
  frame: { kit: 'leafy', cols: ['#4a321c', '#2a6a2a', '#3f8a36', '#6aac48'], fruit: '#e0392f', flowers: ['#ffffff', '#ffd0d8'], tone: ['#142a10', 0.2] },
  stage: { flowers: ['#ffffff', '#ffd0d8', '#ffe066'], leaves: ['#d9432f', '#e8a33a'] },
  veil: ['#4c7fae', 0.16],
  leaves: ['#e8a33a', '#c9612e', '#9cbc45', '#d8842f'],
  prep(S) {
    const { u, R, dpr } = S;
    S.cl = [0, 1].map((i) => cloudSprite(dpr, (22 + i * 8) * u, '#fff8ea', '#f2d6b6', R));
    S.cls = Array.from({ length: 4 }, (_, i) => ({ x: R(), y: R.r(0.05, 0.25) * S.H, v: R.r(1, 2) * u, k: i % 2, s: R.r(0.8, 1.1) }));
  },
  sky(c, S) {
    const { W, H, u, hz } = S;
    rect(c, 0, 0, W, H, vg(c, 0, hz, [[0, '#5aa5dc'], [0.55, '#a9d2e6'], [1, '#fbe1aa']]));
    sun(c, W * 0.15, H * 0.12, 5.5 * u, '#ffd77a', '#ffe2a1');
  },
  back(ctx, t, S) { driftSprites(ctx, t, S, S.cl, S.cls); },
  far(c, S) {
    const { W, H, u, R, hz } = S;
    const f0 = waveFn(R, hz - 4 * u, 3 * u, 80 * u);
    fillFn(c, W, H, f0, '#b6cf9c');
    for (let x = 0; x < W; x += 4.2 * u) roundTree(c, x + R.r(-1, 1) * u, f0(x) + 1 * u, 5 * u, '#8ea27a', '#93b07e', '#a8c491', R);
    const f1 = waveFn(R, hz + 2 * u, 1.5 * u, 90 * u);
    fillFn(c, W, H, f1, vg(c, hz, S.gy, [[0, '#9ccc63'], [1, '#86bb52']]));
    for (let x = 0; x < W; x += 8.5 * u) roundTree(c, x + R.r(-1, 1) * u, f1(x) + 1.5 * u, 9.5 * u, '#6b5338', '#5e9a3e', '#7fb64e', R, '#d8433a', '#6ba744');
  },
  near(c, S) {
    const { W, H, u, R, gy } = S, B = gy - S.hz;
    const f2 = waveFn(R, S.by(0.4), 1.5 * u, 120 * u);
    fillFn(c, W, H, f2, vg(c, S.by(0.3), gy, [[0, '#7cbf4a'], [1, '#529a36']]));
    c.save(); pathFn(c, W, H, f2); c.clip();
    for (let i = 0; i < 5; i++) rect(c, 0, f2(W / 2) + B * (0.08 + i * i * 0.04), W, B * (0.03 + i * 0.012), 'rgba(255,255,200,0.08)');
    c.restore();
    rimFn(c, W, f2, '#a6d968', 0.6 * u);
    const big = S.port ? 30 * u : 34 * u;
    roundTree(c, W * 0.03, gy + 3 * u, big * 1.15, '#6a4a2c', '#2f7a2e', '#5aa944', R, '#e0392f', '#469236');
    roundTree(c, W * 0.97, gy + 3 * u, big, '#6a4a2c', '#2f7a2e', '#5aa944', R, '#e0392f', '#469236');
    const cx = W * (S.port ? 0.8 : 0.86), cy = gy + 1 * u;
    for (let i = 0; i < 6; i++) circle(c, cx - 3 * u + i * 1.3 * u, cy - 5.6 * u + Math.sin(i * 2) * 0.4 * u, 1.1 * u, i % 2 ? '#d93b30' : '#ef5a3d');
    rect(c, cx - 4.5 * u, cy - 5.5 * u, 9 * u, 5.5 * u, '#b07a42'); rect(c, cx - 4.5 * u, cy - 3.2 * u, 9 * u, 0.6 * u, '#7e5129'); rect(c, cx - 4.5 * u, cy - 5.5 * u, 9 * u, 0.8 * u, '#cf9b5d');
    const lx = W * (S.port ? 0.12 : 0.1), ly = gy + 1 * u;
    c.strokeStyle = '#9b6b3b'; c.lineWidth = 0.8 * u; c.beginPath(); c.moveTo(lx, ly); c.lineTo(lx + 5 * u, ly - 24 * u); c.moveTo(lx + 4.5 * u, ly); c.lineTo(lx + 9.5 * u, ly - 24 * u); c.stroke();
    for (let k = 1; k < 7; k++) { const t = k / 7; line(c, lx + 5 * u * t, ly - 24 * u * t, lx + 4.5 * u + 5 * u * t, ly - 24 * u * t, '#9b6b3b', 0.6 * u); }
    for (let i = 0; i < 12; i++) { const x = R() * W, y = lerp(f2(x) + B * 0.2, gy + 2 * u, R()); circle(c, x, y, 0.8 * u, '#d9432f'); }
    grassTufts(c, W, (x) => f2(x) + B * 0.25, '#5ea83e', 1.8 * u, R, 0.15 / u);
  },
};

// 4 ------------------------------------------------ Pumpkin Patch
ART.pumpkin = {
  atmo: { haze: ['#ff9a6a', 0.35], bloom: ['#ffc070', 0.35, 12], key: ['#ffb060', 0.22], shadow: ['#1a0a24', 0.3] },
  frame: { kit: 'leafy', cols: ['#2a1420', '#5a2a1c', '#8a4a1e', '#c9772b'], tone: ['#1c0c1c', 0.35], wd: 0.36 },
  stage: { top: '#7a5a34', soil: '#40281e', tufts: ['#5a5a2a', '#7a6a30', '#8a5a2a'], leaves: ['#d9772b', '#b8461f', '#e0a33a'] },
  stageFx(c, k) { const { w, u, y0, R, quiet } = k; for (let x = R() * 8 * u; x < w; x += R.r(8, 18) * u) if (R() < quiet(x)) pumpkinShape(c, x, y0 - 1.2 * u, R.r(1.6, 2.8) * u); },
  veil: ['#4a2440', 0.24],
  leaves: ['#d9772b', '#b8461f', '#8a5a2a', '#e0a33a'],
  prep(S) { const { u, R } = S; S.crows = Array.from({ length: 4 }, () => ({ x: R(), y: R.r(0.07, 0.24) * S.H, v: R.r(3, 5) * u, s: R.r(0.7, 1.1) * u, p: R() * TAU })); },
  sky(c, S) {
    const { W, H, u, R, hz } = S;
    rect(c, 0, 0, W, H, vg(c, 0, hz, [[0, '#33275a'], [0.35, '#7e3a62'], [0.7, '#ea7449'], [1, '#ffbf5a']]));
    const sx = W * (S.port ? 0.26 : 0.2), sy = hz - 3 * u; glow(c, sx, sy, 70 * u, '#ffb050', 0.6); sun(c, sx, sy, 10 * u, '#ffd36a', '#ffb050');
    for (let i = 0; i < 7; i++) { const y = H * R.r(0.1, 0.45), x = R() * W, w = R.r(25, 60) * u; ell(c, x, y, w, R.r(0.8, 1.6) * u, rgba(y < H * 0.25 ? '#c0607a' : '#ff9a6a', 0.35)); ell(c, x - w * 0.2, y - 0.5 * u, w * 0.6, 0.6 * u, rgba('#ffc9a0', 0.25)); }
  },
  back(ctx, t, S) {
    S.tf(ctx, 0.2); ctx.fillStyle = '#2a1626';
    for (const o of S.crows) {
      const span = S.W + 20 * S.u, x = wrap(o.x * span + t * o.v, span) - 10 * S.u, y = o.y + Math.sin(t * 0.7 + o.p) * 2 * S.u, f = Math.sin(t * 7 + o.p), s = o.s;
      ctx.beginPath(); ctx.moveTo(x - 4 * s, y - f * 2.2 * s); ctx.quadraticCurveTo(x - 1.5 * s, y - 1 * s, x, y + 0.4 * s); ctx.quadraticCurveTo(x + 1.5 * s, y - 1 * s, x + 4 * s, y - f * 2.2 * s); ctx.quadraticCurveTo(x + 1.5 * s, y + 0.2 * s, x, y + 1.2 * s); ctx.quadraticCurveTo(x - 1.5 * s, y + 0.2 * s, x - 4 * s, y - f * 2.2 * s); ctx.fill();
    }
    ctx.restore();
  },
  far(c, S) {
    const { W, H, u, R, hz } = S;
    const f1 = waveFn(R, hz - 2 * u, 4 * u, 70 * u); fillFn(c, W, H, f1, '#7a3a4e');
    for (let x = R() * 10 * u; x < W; x += R.r(6, 16) * u) roundTree(c, x, f1(x) + 1 * u, R.r(5, 9) * u, '#5e2c40', '#6b3048', '#6b3048', R);
    const f2 = waveFn(R, S.by(0.12), 2.5 * u, 50 * u); fillFn(c, W, H, f2, vg(c, hz, S.gy, [[0, '#5b2c3c'], [1, '#41202f']]));
    const sx = W * (S.port ? 0.8 : 0.86); scarecrow(c, sx, f2(sx) + 1 * u, u * (S.port ? 0.85 : 0.9), '#2d1624');
    fence(c, W, (x) => f2(x) + 3 * u, 9 * u, 4 * u, '#3a1c2c', '#3a1c2c');
  },
  near(c, S) {
    const { W, H, u, R, gy } = S, B = gy - S.hz;
    const f3 = waveFn(R, S.by(0.35), 1.5 * u, 100 * u);
    fillFn(c, W, H, f3, vg(c, S.by(0.3), H, [[0, '#4a3a2a'], [1, '#2c2018']]));
    rimFn(c, W, f3, 'rgba(255,170,90,0.5)', 0.5 * u);
    c.strokeStyle = '#3d5a2a'; c.lineWidth = 0.5 * u;
    for (let r = 0; r < 3; r++) { c.beginPath(); for (let x = 0; x < W; x += 4 * u) { const y = f3(x) + B * (0.15 + r * 0.22) + Math.sin(x * 0.07 / u * 4 + r) * u; x ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); }
    const pts = []; for (let i = 0; i < 36; i++) { const x = R() * W, edge = Math.abs(x - W / 2) / (W / 2), k = R(); pts.push([x, lerp(f3(x) + B * 0.12, gy + 3 * u, k), (1.4 + edge * 2.6 + k * 1.2) * u * R.r(0.8, 1.2)]); }
    pts.sort((a, b) => a[1] - b[1]); for (const [x, y, s] of pts) pumpkinShape(c, x, y, s);
  },
};
function pumpkinShape(c, x, y, s) {
  ell(c, x, y + s * 0.8, s * 1.4, s * 0.28, 'rgba(0,0,0,0.25)');
  for (const [dx, k, col] of [[-0.55, 0.62, '#c95d14'], [0.55, 0.62, '#b85212'], [0, 0.7, '#e8771f']]) ell(c, x + dx * s, y, s * k, s * 0.85, col);
  ell(c, x - 0.25 * s, y - 0.2 * s, s * 0.22, s * 0.52, '#f6a04a');
  rect(c, x - 0.1 * s, y - 1.15 * s, 0.2 * s, 0.45 * s, '#4c5a24');
}
function scarecrow(c, x, y, u, col) {
  rect(c, x - 0.5 * u, y - 24 * u, 1 * u, 24 * u, col); rect(c, x - 9 * u, y - 18 * u, 18 * u, 1 * u, col);
  poly(c, [x - 4 * u, y - 19 * u, x + 4 * u, y - 19 * u, x + 5 * u, y - 9 * u, x + 2 * u, y - 10 * u, x, y - 8 * u, x - 2 * u, y - 10 * u, x - 5 * u, y - 9 * u], col);
  poly(c, [x - 9 * u, y - 18.5 * u, x - 10.5 * u, y - 16 * u, x - 8.5 * u, y - 17 * u], col); poly(c, [x + 9 * u, y - 18.5 * u, x + 10.5 * u, y - 16 * u, x + 8.5 * u, y - 17 * u], col);
  circle(c, x, y - 21.5 * u, 2.6 * u, col);
  ell(c, x, y - 23.6 * u, 5.5 * u, 0.9 * u, col); c.beginPath(); c.ellipse(x, y - 24 * u, 2.6 * u, 2.4 * u, 0, Math.PI, 0); c.fill();
}

// 5 ------------------------------------------------ Bramble Woods
ART.bramble = {
  atmo: { haze: ['#b8e0a0', 0.3], key: ['#e8f7b0', 0.2], shadow: ['#04140a', 0.3] },
  frame: { kit: 'leafy', cols: ['#1c140c', '#12301a', '#1e4a26', '#3a7a36'], tone: ['#06180c', 0.3] },
  stage: { top: '#3f7a36', soil: '#3a2a1c', moss: '#4f8a3a', tufts: ['#2f6a30', '#4a8a3a', '#6aa84a'], leaves: ['#8a5a2a', '#6e5a2a'] },
  variants: [null, null, null, 'dawn', null],
  veil: ['#0f2a1c', 0.38],
  leaves: ['#5b8a3a', '#3f6e2e', '#8aa046', '#6e5a2a'],
  prep(S) { const { W, H, dpr, R } = S; S.ray = sprite(dpr, W, H, (c) => rays(c, W * 0.2, -H * 0.1, 1.05, 0.7, H * 1.25, 7, '#e8f7b0', 0.22, R)); },
  sky(c, S) {
    const { W, H, u, R } = S;
    rect(c, 0, 0, W, H, vg(c, 0, H, [[0, '#9ac97e'], [0.35, '#5f9a5a'], [0.75, '#2f5e3c'], [1, '#1d3c28']]));
    glow(c, W * 0.2, 0, 60 * u, '#f4ffd0', 0.55);
    for (const [col, n, a, b] of [['#8bb985', 22, 1.2, 2.4], ['#6a9e6a', 16, 2, 3.6]]) for (let i = 0; i < n; i++) rect(c, R() * W, 0, R.r(a, b) * u, H, col);
  },
  back(ctx, t, S) { S.tf(ctx, 0.1); ctx.globalAlpha = 0.65 + 0.35 * Math.sin(t * 0.5); ctx.drawImage(S.ray.cv, 0, 0, S.ray.w, S.ray.h); ctx.globalAlpha = 1; ctx.restore(); },
  far(c, S) {
    const { W, H, u, R, hz } = S;
    for (let i = 0; i < 12; i++) { const x = R() * W, w = R.r(3, 6) * u; rect(c, x, 0, w, H, '#3f6e46'); rect(c, x, 0, w * 0.3, H, '#52845a'); }
    const f = waveFn(R, hz + 2 * u, 3 * u, 40 * u); fillFn(c, W, H, f, '#2f5a36');
    for (let x = 0; x < W; x += 3 * u) circle(c, x, f(x) + 1 * u, R.r(2, 4) * u, '#3a6a40');
    for (let x = -5 * u; x < W + 5 * u; x += 5 * u) { circle(c, x, R.r(-4, 2) * u, R.r(6, 11) * u, '#1e3d25'); circle(c, x + 2 * u, R.r(-2, 3) * u, R.r(4, 7) * u, '#2b5332'); }
  },
  near(c, S) {
    const { W, H, u, R, gy } = S, B = gy - S.hz;
    const trunk = (x, w) => { poly(c, [x - w, H, x - w * 0.6, 0, x + w * 0.6, 0, x + w, H], '#15291a'); poly(c, [x - w, H, x - w * 0.6, 0, x - w * 0.25, 0, x - w * 0.5, H], '#24402a'); };
    trunk(W * 0.03, 6 * u); trunk(W * 0.97, 7 * u); if (!S.port) { trunk(W * 0.14, 3.5 * u); trunk(W * 0.86, 4 * u); }
    const f = waveFn(R, S.by(0.35), 2 * u, 60 * u); fillFn(c, W, H, f, vg(c, S.by(0.2), H, [[0, '#24452a'], [1, '#132a18']]));
    const bram = (x0, y0, len, a0, curl) => {
      let x = x0, y = y0, a = a0; const pts = [];
      for (let i = 0; i < 24; i++) { a += curl / 24 + R.r(-0.05, 0.05); x += Math.cos(a) * len / 24; y += Math.sin(a) * len / 24; pts.push([x, y, a]); }
      c.strokeStyle = '#3c2a22'; c.lineWidth = 0.9 * u; c.lineCap = 'round'; c.beginPath(); c.moveTo(x0, y0); for (const p of pts) c.lineTo(p[0], p[1]); c.stroke();
      for (let i = 1; i < pts.length; i += 2) { const [px, py, pa] = pts[i], sd = i % 4 ? 1 : -1, na = pa + sd * 1.2; poly(c, [px + Math.cos(pa) * 0.6 * u, py + Math.sin(pa) * 0.6 * u, px + Math.cos(na) * 2 * u, py + Math.sin(na) * 2 * u, px - Math.cos(pa) * 0.6 * u, py - Math.sin(pa) * 0.6 * u], '#5a3c2e'); }
      for (let i = 3; i < pts.length; i += 5) { const [px, py, pa] = pts[i]; ell(c, px + Math.cos(pa + 1.6) * 1.8 * u, py + Math.sin(pa + 1.6) * 1.8 * u, 1.5 * u, 0.7 * u, '#2f6a2c', pa + 0.6); }
      if (R() < 0.7) circle(c, pts[12][0], pts[12][1] + 1.6 * u, 0.9 * u, '#5a1f3a');
    };
    for (let i = 0; i < W / u / 7; i++) { const x = R() * W, y = lerp(f(x), gy + 4 * u, R()); bram(x, y, R.r(14, 26) * u, -Math.PI / 2 + R.r(-1, 1), R.r(-2, 2)); }
    for (const [x, y, a] of [[0, H * 0.1, 0.4], [W, H * 0.14, Math.PI - 0.4], [0, H * 0.3, -0.2], [W, H * 0.35, Math.PI + 0.2]]) bram(x, y, 26 * u, a, a > 1.5 ? -1.5 : 1.5);
    grassTufts(c, W, (x) => f(x) + B * 0.3, '#2f5a34', 2 * u, R, 0.2 / u);
  },
};

// 6 ------------------------------------------------ Mushroom Glade (night)
const MUSH = [['#ff5fa8', '#ff9fd0', '#ffd6ec'], ['#3fe0d0', '#9ff7ee', '#e0fffb'], ['#b77bff', '#d7b4ff', '#f1e4ff']];
ART.mushroom = {
  atmo: { haze: ['#3a6a9a', 0.3], key: ['#9fd8ff', 0.16], shadow: ['#04041c', 0.3] },
  frame: { kit: 'leafy', cols: ['#0c1030', '#101a44', '#1a2a5e', '#2c4a8a'], mush: MUSH, tone: ['#080a24', 0.15] },
  stage: { top: '#3a5a9a', soil: '#232a52', flowers: ['#ff9fd0', '#9ff7ee', '#d7b4ff'], stone: '#8a90c0' },
  veil: ['#140d30', 0.3],
  sky(c, S) {
    const { W, H, u, R, hz } = S;
    rect(c, 0, 0, W, H, vg(c, 0, hz, [[0, '#0d0b2a'], [0.6, '#24215a'], [1, '#2d5a73']]));
    glow(c, W * 0.15, H * 0.25, 50 * u, '#3fd0c0', 0.12); glow(c, W * 0.85, H * 0.4, 45 * u, '#ff5fa8', 0.1);
    stars(c, W, H, 140, R, hz * 0.9);
    moon(c, W * 0.17, H * (S.port ? 0.17 : 0.13), 4.5 * u, '#eef2ff', '#9fb4ff', '#8fa0d0');
  },
  far(c, S) {
    const { W, H, u, R, hz } = S;
    const f1 = waveFn(R, hz - 3 * u, 5 * u, 60 * u); fillFn(c, W, H, f1, '#1f2c52');
    for (let x = 0; x < W; x += R.r(3, 7) * u) roundTree(c, x, f1(x) + 2 * u, R.r(7, 13) * u, '#1a2547', '#1d2a50', '#22305a', R);
    const f2 = waveFn(R, S.by(0.1), 2 * u, 45 * u); fillFn(c, W, H, f2, '#192447');
    for (let i = 0; i < 9; i++) { const x = R() * W; mush(c, x, f2(x) + 1.5 * u, R.r(3, 5.5) * u, R.pick(MUSH), R, u, 0.7); }
  },
  near(c, S) {
    const { W, H, u, R, gy } = S, B = gy - S.hz;
    const f3 = waveFn(R, S.by(0.4), 1.5 * u, 70 * u); fillFn(c, W, H, f3, vg(c, S.by(0.3), H, [[0, '#17213f'], [1, '#0d1328']]));
    const big = S.port ? 1 : 1.2;
    for (const [x, s, k, dy] of [[0.07, 26, 0, 4], [0.21, 12, 1, 2], [0.93, 22, 1, 4], [0.8, 10, 2, 2]]) { glow(c, W * x, gy, s * u * big * 1.4, MUSH[k][0], 0.18); mush(c, W * x, gy + dy * u, s * u * big, MUSH[k], R, u, 1); }
    for (let i = 0; i < 10; i++) { const x = R() * W; mush(c, x, lerp(f3(x) + B * 0.1, gy + 2 * u, R()), R.r(2, 3.5) * u, R.pick(MUSH), R, u, 1); }
    grassTufts(c, W, (x) => f3(x) + B * 0.1, '#22305a', 2.5 * u, R, 0.25 / u);
  },
};
function mush(c, x, y, s, cols, R, u, g) {
  const [cap, lit, spot] = cols;
  if (g) glow(c, x, y - s * 0.9, s * 2.2, cap, 0.34 * g);
  const sw = s * 0.15, bend = s * 0.06;
  c.beginPath(); c.moveTo(x - sw * 1.2, y); c.quadraticCurveTo(x - sw * 0.6 + bend, y - s * 0.45, x - sw * 0.7, y - s * 0.85); c.lineTo(x + sw * 0.7, y - s * 0.85); c.quadraticCurveTo(x + sw + bend, y - s * 0.45, x + sw * 1.3, y); c.closePath(); c.fillStyle = '#b9b0dc'; c.fill();
  c.beginPath(); c.moveTo(x - sw * 1.2, y); c.quadraticCurveTo(x - sw * 0.6 + bend, y - s * 0.45, x - sw * 0.7, y - s * 0.85); c.lineTo(x - sw * 0.1, y - s * 0.85); c.quadraticCurveTo(x - sw * 0.1 + bend, y - s * 0.45, x - sw * 0.2, y); c.closePath(); c.fillStyle = '#e4def5'; c.fill();
  ell(c, x, y - s * 0.85, sw * 1.6, s * 0.05, rgba(cap, 0.5));
  c.beginPath(); c.ellipse(x, y - s * 0.82, s * 0.62, s * 0.5, 0, Math.PI, 0); c.closePath(); c.fillStyle = cap; c.fill();
  c.beginPath(); c.ellipse(x - s * 0.1, y - s * 0.86, s * 0.45, s * 0.4, 0, Math.PI, 1.8 * Math.PI); c.closePath(); c.fillStyle = lit; c.fill();
  ell(c, x, y - s * 0.82, s * 0.62, s * 0.07, shade(cap, -0.35));
  for (let i = 0; i < 4; i++) ell(c, x + (i - 1.5) * s * 0.26, y - s * (1.0 + (i % 2) * 0.12), s * 0.07, s * 0.05, spot);
}

const CRYF = [['#3ee6d6', '#a8fff5', '#1f8f9a'], ['#b86cff', '#e2c4ff', '#6b33b0']];
// 7 ------------------------------------------------ Crystal Cave (v5: a deep cavern lit from a far cave mouth, top-left)
ART.crystal = {
  veil: ['#241f66', 0.42], punch: 0.75,
  spark: '#7ff7ec',
  atmo: { key: ['#9fe8ff', 0.2], shadow: ['#0a0420', 0.3], shafts: ['#a8d8ff', 0.13, 0.1, 1.0, 0.7, 6] },
  frame: { kit: 'cave', rock: '#150c2e', rim: 'rgba(120,230,225,0.35)', gems: CRYF },
  stage: { top: '#5a45a0', soil: '#2c1e56', gems: CRYF },
  variants: [null, 'rose', 'jade', 'warm', 'deep'],
  sky(c, S) {
    const { W, H, u, R } = S, mx = Math.max(W, H);
    rect(c, 0, 0, W, H, vg(c, 0, H, [[0, '#140b34'], [0.45, '#27226a'], [1, '#170f3c']]));
    // the far cave mouth: cool daylight spilling in from the upper left
    glow(c, W * 0.22, H * 0.2, mx * 0.75, '#5f86ff', 0.55); glow(c, W * 0.2, H * 0.16, mx * 0.3, '#bfe6ff', 0.45);
    // three receding ranks of columns and stalagmites: the farthest is the lightest and bluest
    for (let k = 0; k < 3; k++) {
      const col = ['#4852b4', '#35348c', '#261f66'][k], lit = ['#6f80d8', '#4f55b4', '#3a3288'][k], n = S.port ? 5 + k : 8 + k * 2;
      for (let i = 0; i < n; i++) {
        const x = (i + R.r(0.1, 0.9)) / n * W, wd = R.r(3, 6.5) * u * (1 + k * 0.35), top = R() < 0.55;
        const y1 = H * (0.5 + k * 0.1) + R.r(-6, 6) * u, hgt = R.r(14, 30) * u * (1 + k * 0.2);
        if (top) { poly(c, [x - wd * 1.6, -2, x + wd * 1.6, -2, x + wd * 0.5, y1 - hgt * 0.6, x + wd * 0.2, y1, x - wd * 0.3, y1 - hgt * 0.5], col); poly(c, [x - wd * 1.6, -2, x - wd * 0.5, -2, x - wd * 0.1, y1 - hgt * 0.5, x + wd * 0.2, y1, x - wd * 0.3, y1 - hgt * 0.5], lit); }
        poly(c, [x - wd * 1.8, H, x - wd * 0.5, y1 + hgt * 0.5, x - wd * 0.1, y1 + R.r(0, 4) * u, x + wd * 0.5, y1 + hgt * 0.55, x + wd * 1.8, H], col);
        poly(c, [x - wd * 1.8, H, x - wd * 0.5, y1 + hgt * 0.5, x - wd * 0.1, y1 + R.r(0, 4) * u, x - wd * 0.2, H], lit);
      }
      rect(c, 0, 0, W, H, rgba('#2a2a7e', 0.16)); // air between the ranks
    }
    // faint glowing seams in the far rock
    for (let i = 0; i < 9; i++) { const x = R() * W, y = R.r(0.1, 0.8) * H, cl = R.pick(CRY)[0]; glow(c, x, y, R.r(6, 12) * u, cl, 0.16); }
  },
  far(c, S) {
    const { W, H, u, R, hz } = S;
    const f = waveFn(R, hz + 2 * u, 3 * u, 40 * u); fillFn(c, W, H, f, vg(c, hz - 4 * u, S.gy, [[0, '#3a2c7c'], [1, '#221650']])); rimFn(c, W, f, 'rgba(150,200,255,0.14)', 0.4 * u);
    for (let i = 0; i < 7; i++) { const x = R() * W; crystals(c, x, f(x) + 2 * u, R.r(4, 8) * u, R.pick(CRY), R, 0.7); }
    for (let x = -2 * u; x < W + 4 * u; x += R.r(2.5, 6) * u) { const e = 0.5 + Math.abs(x / W - 0.5) * 1.4, L = R.r(6, 18) * u * e; stal(c, x, -1, R.r(1.5, 3.2) * u * e, L, '#241858', '#4a3c96'); }
    rect(c, 0, 0, W, 3 * u, '#1d1244');
  },
  near(c, S) {
    const { W, H, u, R, gy } = S;
    // cave walls framing the sides: faceted rock, rim-lit by the crystals
    for (const sd of [-1, 1]) {
      const x0 = sd < 0 ? 0 : W, d = (S.port ? 7 : 12) * u, p = [x0 + sd * 4 * u, -4];
      for (let y = 0; y <= H + 5 * u; y += 5 * u) p.push(x0 - sd * (d + Math.sin(y / u * 0.21) * 2.5 * u + R.r(-1, 1) * u + (y < H * 0.2 ? (H * 0.2 - y) * 0.25 : 0)), y);
      p.push(x0 + sd * 4 * u, H + 5 * u); rockMass(c, p, '#1a1040', R, u, sd < 0 ? 'rgba(170,150,255,0.3)' : 'rgba(90,230,220,0.4)');
    }
    const f = waveFn(R, S.by(0.4), 1.5 * u, 55 * u); fillFn(c, W, H, f, vg(c, S.by(0.3), H, [[0, '#34246a'], [1, '#170e36']])); rimFn(c, W, f, 'rgba(160,140,255,0.4)', 0.5 * u);
    for (let x = -2 * u; x < W; x += R.r(6, 14) * u) stal(c, x, f(x) + 2 * u, R.r(1.5, 3) * u, -R.r(4, 9) * u, '#2a1b58', '#4c3a92');
    const big = S.port ? 1 : 1.25;
    crystals(c, W * 0.06, gy + 4 * u, 20 * u * big, CRY[0], R, 1);
    crystals(c, W * 0.94, gy + 4 * u, 17 * u * big, CRY[1], R, 1);
    crystals(c, W * 0.24, gy + 2 * u, 6 * u * big, CRY[1], R, 1);
    crystals(c, W * 0.75, gy + 2 * u, 7 * u * big, CRY[0], R, 1);
    for (const [x, s] of [[W * 0.03, 1.4], [W * 0.13, 0.9], [W * 0.88, 1.1], [W * 0.98, 1.5]]) stal(c, x, -1, 5 * u * s, 24 * u * s * (S.port ? 0.8 : 1), '#1d1244', '#3a2a78');
    crystals(c, W * 0.09, 4 * u, 8 * u, CRY[1], R, 1, true);
    crystals(c, W * 0.91, 4 * u, 7 * u, CRY[0], R, 1, true);
  },
};
const CRY = [['#3ee6d6', '#a8fff5', '#1f8f9a'], ['#b86cff', '#e2c4ff', '#6b33b0']];
function stal(c, x, y, w, L, col, lit) { poly(c, [x - w, y, x + w, y, x + w * 0.1, y + L], col); poly(c, [x - w, y, x - w * 0.2, y, x + w * 0.05, y + L * 0.97], lit); }
function crystals(c, x, y, s, cols, R, g, down) {
  const [base, light, dark] = cols, d = down ? -1 : 1;
  if (g) glow(c, x, y - d * s * 0.6, s * 2.4, base, 0.32 * g);
  for (let i = 0; i < 5; i++) {
    const a = (i - 2) * 0.32 + R.r(-0.1, 0.1), L = s * R.r(0.55, 1.1) * (i === 2 ? 1.25 : 1), w = s * R.r(0.13, 0.2);
    const ca = Math.sin(a), cb = -Math.cos(a) * d, bx = x + (i - 2) * s * 0.12, tx = bx + ca * L, ty = y + cb * L, px = -cb, py = ca, tp = 0.75;
    poly(c, [bx + px * w, y + py * w, bx + ca * L * tp + px * w, y + cb * L * tp + py * w, tx, ty, bx + ca * L * tp, y + cb * L * tp, bx, y], g ? base : shade(base, -0.4));
    poly(c, [bx - px * w, y - py * w, bx + ca * L * tp - px * w, y + cb * L * tp - py * w, tx, ty, bx + ca * L * tp, y + cb * L * tp, bx, y], g ? light : shade(light, -0.35));
    poly(c, [bx + px * w, y + py * w, bx + ca * L * tp + px * w, y + cb * L * tp + py * w, tx, ty, bx + ca * L * tp + px * w * 0.4, y + cb * L * tp + py * w * 0.4], g ? dark : shade(dark, -0.3));
  }
}

// 8 ------------------------------------------------ Frozen Lake
ART.frozen = {
  atmo: { haze: ['#eef8ff', 0.4], bloom: ['#ffffff', 0.45, 10], key: ['#ffffff', 0.2], shadow: ['#1c3a5a', 0.18], shafts: ['#ffffff', 0.1] },
  frame: { kit: 'pine', cols: ['#244a5a', '#3a6a7c', '#2a2422'], snow: '#f4fbff', sh: '#b4cee2', tone: ['#12324a', 0.15] },
  variants: [null, null, 'dawn', 'dusk', null],
  veil: ['#4a78a8', 0.22],
  sky(c, S) {
    const { W, H, u, hz } = S;
    rect(c, 0, 0, W, H, vg(c, 0, hz, [[0, '#7fb6e3'], [0.7, '#c4e2f4'], [1, '#eef8fc']]));
    sun(c, W * 0.2, H * 0.13, 4.5 * u, '#fffbe8', '#ffffff');
  },
  far(c, S) {
    const { W, H, u, R, hz } = S, k = S.port ? 0.75 : 1;
    mountains(c, W, hz + 1 * u, 6, 16 * u * k, 30 * u * k, '#b9d2e8', '#8eaecd', ['#ffffff', '#d3e2f0'], R);
    mountains(c, W, hz + 1 * u, 8, 7 * u * k, 13 * u * k, '#9dbad6', '#7d9cbd', ['#f4f9fd', '#c4d6e8'], R);
    const sh = hz + 1 * u;
    rect(c, 0, sh, W, H, vg(c, sh, S.gy, [[0, '#a8cfe4'], [0.25, '#c6e3f1'], [1, '#93c3dd']]));
    for (let x = -2 * u; x < W + 2 * u; x += R.r(1.4, 2.6) * u) pine(c, x, sh + R.r(0, 1) * u, R.r(5, 9) * u, '#3d6a7c', '#557f90', '#e8f3fa');
    rect(c, 0, sh + 0.5 * u, W, 3 * u, vg(c, sh, sh + 3.5 * u, [[0, 'rgba(61,106,124,0.35)'], [1, 'rgba(61,106,124,0)']]));
    for (let i = 0; i < 16; i++) { const y = lerp(sh + 4 * u, S.gy, R()), x = R() * W; rect(c, x, y, R.r(8, 30) * u, 0.35 * u, 'rgba(255,255,255,0.65)'); }
    c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 0.3 * u;
    for (let i = 0; i < 6; i++) { let x = R() * W, y = lerp(sh + 6 * u, S.gy, R()); c.beginPath(); c.moveTo(x, y); for (let k2 = 0; k2 < 5; k2++) { x += R.r(-5, 5) * u; y += R.r(-1, 2) * u; c.lineTo(x, y); } c.stroke(); }
  },
  near(c, S) {
    const { W, H, u, gy } = S, big = S.port ? 1 : 1.2;
    for (const sd of [-1, 1]) {
      const x0 = sd < 0 ? 0 : W, ww = W * (S.port ? 0.4 : 0.26), f = (x) => gy - 4 * u - Math.pow(1 - clamp(Math.abs(x - x0) / ww, 0, 1), 1.5) * 18 * u;
      c.beginPath(); c.moveTo(x0, H); for (let k = 0; k <= 1.001; k += 0.04) { const x = x0 - sd * k * ww; c.lineTo(x, f(x)); } c.lineTo(x0 - sd * ww, H); c.closePath(); c.fillStyle = vg(c, gy - 22 * u, gy, [[0, '#ffffff'], [1, '#d4e7f3']]); c.fill();
      for (const [dx, s] of [[1, 44], [9, 28], [17, 17]]) pine(c, x0 - sd * dx * u, f(x0 - sd * dx * u) + 3 * u, s * u * big, '#2c5768', '#3f7387', '#f4fbff', '#3a3030');
    }
  },
};

// 9 ------------------------------------------------ Pine Blizzard
ART.blizzard = {
  atmo: { haze: ['#d4deea', 0.35], key: ['#ffffff', 0.16], shadow: ['#1c2a40', 0.24] },
  frame: { kit: 'pine', cols: ['#2a3a50', '#3f5068', '#241f1f'], snow: '#eef3f9', sh: '#a8b8cc', tone: ['#1c2a40', 0.2] },
  variants: [null, null, null, null, 'deep'],
  veil: ['#33445c', 0.3],
  sky(c, S) {
    const { W, H, u, R, hz } = S, k = S.port ? 0.75 : 1;
    rect(c, 0, 0, W, H, vg(c, 0, hz, [[0, '#5b6c86'], [0.6, '#8a9ab0'], [1, '#b8c4d2']]));
    for (let i = 0; i < 3; i++) {
      const col = mix('#aab7c8', '#6f7f95', i * 0.4);
      mountains(c, W, hz + (2 + i * 3) * u, 5 + i * 2, (22 - i * 6) * u * k, (36 - i * 9) * u * k, col, shade(col, -0.12), [mix('#f2f5f9', col, 0.25), mix('#cbd5e1', col, 0.3)], R);
      rect(c, 0, 0, W, H, 'rgba(196,206,220,0.38)');
    }
  },
  far(c, S) {
    const { W, H, u, R, hz } = S;
    const f = waveFn(R, S.by(0.08), 2 * u, 60 * u); fillFn(c, W, H, f, '#c4ceda');
    for (let x = -2 * u; x < W; x += R.r(2, 4) * u) pine(c, x, f(x) + 2 * u, R.r(7, 12) * u, '#5f7088', '#6e7f96', '#dfe6ee');
    rect(c, 0, 0, W, H, 'rgba(190,202,218,0.4)');
    for (let i = 0; i < 10; i++) { const y = R() * H, x = R() * W; c.fillStyle = grad(c, x, 0, x + 60 * u, 0, [[0, 'rgba(255,255,255,0)'], [0.5, 'rgba(255,255,255,0.16)'], [1, 'rgba(255,255,255,0)']]); c.fillRect(x, y, 60 * u, R.r(1, 3) * u); }
  },
  near(c, S) {
    const { W, H, u, R, gy } = S;
    const f = waveFn(R, S.by(0.4), 2 * u, 70 * u); fillFn(c, W, H, f, vg(c, S.by(0.3), H, [[0, '#eef2f7'], [1, '#c2cddb']]));
    const big = S.port ? 1 : 1.2;
    for (const [x, s] of [[0.02, 48], [0.11, 30], [0.98, 42], [0.88, 24]]) pine(c, W * x, gy + 4 * u, s * u * big, '#34435a', '#46566e', '#f1f5fa', '#2c2a2c');
    for (let i = 0; i < 6; i++) { const x = R() * W; rect(c, x, lerp(f(x), gy, R()), R.r(10, 25) * u, 0.4 * u, 'rgba(160,175,195,0.5)'); }
  },
};

// 10 ----------------------------------------------- Desert Dunes
ART.dunes = {
  atmo: { haze: ['#ffe9c0', 0.35], key: ['#fff0c0', 0.18], shadow: ['#5a2a10', 0.2] },
  veil: ['#9c5a3a', 0.16],
  sky(c, S) {
    const { W, H, u, hz } = S;
    rect(c, 0, 0, W, H, vg(c, 0, hz, [[0, '#2f86c9'], [0.5, '#7fb8d6'], [0.8, '#f2d59a'], [1, '#ffd98e']]));
    sun(c, W * 0.8, H * 0.12, 6.5 * u, '#fff1b0', '#fff1b8');
  },
  far(c, S) {
    const { W, H, u, R, hz } = S;
    const f0 = waveFn(R, hz - 1 * u, 1.5 * u, 90 * u); fillFn(c, W, H, f0, '#efc78f');
    const px = W * (S.port ? 0.26 : 0.18), py = f0(px) + 1.5 * u, ps = S.port ? 15 * u : 17 * u;
    for (const [dx, k] of [[0, 1], [ps * 1.3, 0.6], [-ps * 0.95, 0.42]]) { const x = px + dx, s = ps * k; poly(c, [x - s, py, x, py - s * 0.95, x + s, py], '#e8b77a'); poly(c, [x, py - s * 0.95, x + s, py, x + s * 0.15, py], '#cc9660'); }
    dunes(c, W, H, hz + 4 * u, 4 * u, S.port ? 2 : 4, '#f3bd75', '#dd9d5c', 'rgba(255,240,205,0.6)', R);
  },
  near(c, S) {
    const { W, H, u, R, gy } = S, B = gy - S.hz;
    dunes(c, W, H, S.by(0.32), B * 0.22, S.port ? 2 : 3, '#f2ac5e', '#d1813f', 'rgba(255,236,190,0.7)', R);
    dunes(c, W, H, S.by(0.72), B * 0.26, S.port ? 2 : 3, '#eea052', '#c9733a', 'rgba(255,230,180,0.7)', R);
    c.strokeStyle = 'rgba(150,80,35,0.16)'; c.lineWidth = 0.35 * u;
    for (let i = 0; i < 26; i++) { const x = R() * W, y = lerp(S.by(0.45), gy, R()); c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 4 * u, y - 1 * u, x + 9 * u, y); c.stroke(); }
  },
};

// shared animated helpers ----------------------------------------------------------------
function fogStrip(S, col, a, hgt) {
  const { W, R, dpr } = S, w = W;
  return sprite(dpr, w, hgt, (c) => { for (let x = -hgt * 0.5; x < w + hgt * 0.5; x += hgt * 0.45) { const r = hgt * R.r(0.35, 0.55), y = hgt * R.r(0.45, 0.6); const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, rgba(col, a)); g.addColorStop(1, rgba(col, 0)); c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r); } });
}
function driftStrip(ctx, sp, x, y, a) { // seamless-ish horizontal drift of a full-width strip
  const w = sp.w; x = wrap(x, w); ctx.globalAlpha = a; ctx.drawImage(sp.cv, x - w, y, w, sp.h); ctx.drawImage(sp.cv, x, y, w, sp.h); ctx.globalAlpha = 1;
}
function gearSprite(dpr, r, teeth, col, dark, light) {
  return sprite(dpr, r * 2.4, r * 2.4, (c, w) => {
    const o = w / 2; c.beginPath();
    for (let i = 0; i < teeth * 2; i++) { const a0 = i / (teeth * 2) * TAU, a1 = (i + 1) / (teeth * 2) * TAU, rr = i % 2 ? r : r * 1.13; c.arc(o, o, rr, a0, a1); }
    c.closePath(); c.fillStyle = col; c.fill();
    circle(c, o, o, r * 0.74, dark);
    c.save(); c.translate(o, o); for (let k = 0; k < 5; k++) { c.rotate(TAU / 5); rect(c, -r * 0.08, 0, r * 0.16, r * 0.76, col); } c.restore();
    circle(c, o, o, r * 0.26, col); circle(c, o, o, r * 0.1, dark);
    c.beginPath(); c.arc(o, o, r * 0.94, Math.PI * 0.9, Math.PI * 1.6); c.strokeStyle = light; c.lineWidth = r * 0.05; c.stroke();
  });
}
function spin(ctx, sp, x, y, a) { ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.drawImage(sp.cv, -sp.w / 2, -sp.h / 2, sp.w, sp.h); ctx.restore(); }
export function flame(ctx, x, y, s, t, k) { // 0.8.12: also the torch and brazier fire on the map (mapvolcano.js, mapthieves.js)
  const f = 1 + 0.18 * Math.sin(t * 13 + k) + 0.1 * Math.sin(t * 23 + k * 2), sw = Math.sin(t * 7 + k) * 0.15 * s;
  const tear = (w, h, col) => { ctx.beginPath(); ctx.moveTo(x - w, y); ctx.quadraticCurveTo(x - w, y - h * 0.5, x + sw, y - h); ctx.quadraticCurveTo(x + w, y - h * 0.5, x + w, y); ctx.quadraticCurveTo(x, y + w * 0.8, x - w, y); ctx.fillStyle = col; ctx.fill(); };
  tear(s * 0.55, s * 2 * f, '#ff7a1a'); tear(s * 0.36, s * 1.4 * f, '#ffc23a'); tear(s * 0.18, s * 0.8 * f, '#fff3c0');
}
function torchStatic(c, x, y, u) { glow(c, x, y - 3 * u, 30 * u, '#ff9a3a', 0.35); poly(c, [x - 1.6 * u, y - 1 * u, x + 1.6 * u, y - 1 * u, x + 0.7 * u, y + 5 * u, x - 0.7 * u, y + 5 * u], '#3a2412'); rect(c, x - 2 * u, y - 1.6 * u, 4 * u, 1 * u, '#c8963e'); rect(c, x - 0.5 * u, y + 5 * u, 1 * u, 3 * u, '#2a1a0c'); }
function coinPile(c, x, y, w, h, R, u, dim = 0) {
  c.beginPath(); c.moveTo(x - w, y); c.quadraticCurveTo(x - w * 0.5, y - h * 1.05, x, y - h); c.quadraticCurveTo(x + w * 0.5, y - h * 1.05, x + w, y); c.closePath();
  c.fillStyle = vg(c, y - h, y, [[0, '#ffd75a'], [0.5, '#e0a52a'], [1, '#9a6512']]); c.fill();
  c.save(); c.clip();
  for (let i = 0; i < w * h / (u * u) * 0.5; i++) { const px = x + R.r(-1, 1) * w, py = y - R() * h; ell(c, px, py, 1.3 * u, 0.6 * u, R() < 0.5 ? '#f6cc4a' : '#c58b1c'); ell(c, px - 0.2 * u, py - 0.2 * u, 0.8 * u, 0.3 * u, 'rgba(255,245,190,0.75)'); }
  if (dim) rect(c, x - w, y - h * 1.1, w * 2, h * 1.1, rgba('#1c0e04', dim));
  c.restore();
  if (!dim) for (let i = 0; i < 3; i++) { const px = x + R.r(-0.5, 0.5) * w, py = y - h * R.r(0.4, 0.85); twinkle(c, px, py, 1.4 * u); }
}
function twinkle(c, x, y, s) { glow(c, x, y, s * 1.6, '#fff4c0', 0.5); poly(c, [x, y - s, x + s * 0.18, y - s * 0.18, x + s, y, x + s * 0.18, y + s * 0.18, x, y + s, x - s * 0.18, y + s * 0.18, x - s, y, x - s * 0.18, y - s * 0.18], 'rgba(255,255,240,0.9)'); }
function rockPile(c, x, y, s, col, lit, R) { for (let i = 0; i < 4; i++) { const rx = x + R.r(-1, 1) * s, rw = s * R.r(0.5, 0.9), rh = rw * R.r(0.5, 0.8); poly(c, [rx - rw, y, rx - rw * 0.7, y - rh * 0.8, rx - rw * 0.1, y - rh, rx + rw * 0.6, y - rh * 0.7, rx + rw, y], col); poly(c, [rx - rw, y, rx - rw * 0.7, y - rh * 0.8, rx - rw * 0.1, y - rh, rx - rw * 0.2, y], lit); } }

// 11 ----------------------------------------------- Pyramid Tomb
ART.tomb = {
  veil: ['#1e1209', 0.36],
  dust: '#ffd9a0',
  prep(S) { S.gl = sprite(S.dpr, 40 * S.u, 40 * S.u, (c, w) => glow(c, w / 2, w / 2, w / 2, '#ffa040', 0.6)); },
  sky(c, S) {
    const { W, H, u, R } = S;
    rect(c, 0, 0, W, H, vg(c, 0, H, [[0, '#2c1a0e'], [0.5, '#4e321b'], [1, '#2e1c0f']]));
    const bh = 6 * u;
    for (let r = 0; r * bh < H; r++) for (let x = -(r % 2) * 7 * u; x < W; x += 14 * u) { const k = R.r(-0.06, 0.06); rect(c, x + 0.3 * u, r * bh + 0.3 * u, 13.4 * u, bh - 0.6 * u, rgba(k > 0 ? '#e8b878' : '#000000', Math.abs(k) + 0.04)); rect(c, x + 0.3 * u, r * bh + 0.3 * u, 13.4 * u, 0.4 * u, 'rgba(255,210,150,0.07)'); }
    // hieroglyph bands top & bottom
    for (const y of [H * 0.07, S.port ? H * 0.2 : H * 0.8]) {
      rect(c, 0, y - 4 * u, W, 8 * u, 'rgba(120,80,40,0.35)'); rect(c, 0, y - 4.4 * u, W, 0.5 * u, '#8a6a3a'); rect(c, 0, y + 4 * u, W, 0.5 * u, '#8a6a3a');
      for (let x = 3 * u; x < W; x += 5 * u) glyph(c, x, y, 2.6 * u, R.i(0, 6), '#2a180a', 'rgba(255,214,150,0.25)');
    }
  },
  far(c, S) {
    const { W, H, u, R } = S;
    const pil = (x, w) => {
      rect(c, x - w, 0, w * 2, H, vg(c, 0, H, [[0, '#7a5530'], [1, '#5a3c20']])); rect(c, x - w, 0, w * 0.6, H, 'rgba(255,220,160,0.14)'); rect(c, x + w * 0.6, 0, w * 0.4, H, 'rgba(0,0,0,0.25)');
      for (let y = H * 0.18; y < H; y += H * 0.16) { rect(c, x - w, y, w * 2, 1.4 * u, '#2f8a8a'); rect(c, x - w, y + 1.4 * u, w * 2, 0.7 * u, '#c8963e'); rect(c, x - w, y + 2.1 * u, w * 2, 1 * u, '#a83a2a'); }
      for (let y = H * 0.25; y < H * 0.9; y += 6 * u) glyph(c, x, y, w * 0.55, R.i(0, 6), '#3a2410', 'rgba(255,214,150,0.2)');
      poly(c, [x - w * 1.4, H * 0.06, x + w * 1.4, H * 0.06, x + w, H * 0.12, x - w, H * 0.12], '#8a6236');
    };
    const xs = S.port ? [W * 0.04, W * 0.96] : [W * 0.07, W * 0.93];
    for (const x of xs) pil(x, (S.port ? 5 : 6) * u);
    S.torch = S.port ? [[W * 0.16, H * 0.23], [W * 0.84, H * 0.23]] : [[W * 0.17, H * 0.4], [W * 0.83, H * 0.4]];
    for (const [x, y] of S.torch) torchStatic(c, x, y, u);
  },
  near(c, S) {
    const { W, H, u, R, gy } = S;
    rect(c, 0, gy - 3 * u, W, H, vg(c, gy - 3 * u, H, [[0, '#6a4626'], [1, '#3a2412']]));
    for (const [x, w, h] of [[W * 0.02, 22, 14], [W * 0.98, 18, 12], [W * 0.18, 10, 6], [W * 0.82, 12, 7]]) coinPile(c, x, gy + 2 * u, w * u, h * u, R, u);
    // urns
    for (const [x, s] of [[W * 0.11, 1.2], [W * 0.9, 1]]) { const y = gy - 2 * u; ell(c, x, y - 5 * s * u, 3.6 * s * u, 4.5 * s * u, '#2f8a8a'); ell(c, x - 1 * s * u, y - 6 * s * u, 1.6 * s * u, 3 * s * u, '#4fb0aa'); rect(c, x - 1.6 * s * u, y - 11.5 * s * u, 3.2 * s * u, 2.5 * s * u, '#c8963e'); rect(c, x - 3 * s * u, y - 5.5 * s * u, 6 * s * u, 0.8 * s * u, '#c8963e'); }
  },
  front(ctx, t, S) {
    S.tf(ctx, 0.4); const u = S.u;
    S.torch.forEach(([x, y], i) => { ctx.globalAlpha = 0.5 + 0.18 * Math.sin(t * 9 + i * 3) + 0.1 * Math.sin(t * 17 + i); blit(ctx, S.gl, x, y - 3 * u); ctx.globalAlpha = 1; flame(ctx, x, y - 1.4 * u, 1.8 * u, t, i * 2.3); });
    ctx.restore();
  },
};
function glyph(c, x, y, s, k, col, hl) {
  const g = (dx, dy, f) => { c.save(); c.translate(x + dx, y + dy); f(); c.restore(); };
  for (const [dx, dy, cc] of [[-0.06 * s, -0.08 * s, hl], [0, 0, col]]) g(dx, dy, () => {
    c.fillStyle = cc; c.strokeStyle = cc; c.lineWidth = s * 0.14; c.lineCap = 'round';
    if (k === 0) { c.beginPath(); c.ellipse(0, 0, s * 0.55, s * 0.25, 0, 0, TAU); c.stroke(); circle(c, 0, 0, s * 0.15, cc); c.beginPath(); c.moveTo(-s * 0.1, s * 0.25); c.lineTo(-s * 0.3, s * 0.6); c.stroke(); }
    else if (k === 1) { c.beginPath(); c.arc(0, -s * 0.4, s * 0.22, 0, TAU); c.stroke(); c.beginPath(); c.moveTo(0, -s * 0.18); c.lineTo(0, s * 0.6); c.moveTo(-s * 0.35, 0); c.lineTo(s * 0.35, 0); c.stroke(); }
    else if (k === 2) { c.beginPath(); for (let i = 0; i < 3; i++) { c.moveTo(-s * 0.5, (i - 1) * s * 0.3); for (let j = 0; j <= 4; j++) c.lineTo(-s * 0.5 + j * s * 0.25, (i - 1) * s * 0.3 + (j % 2 ? -1 : 1) * s * 0.1); } c.stroke(); }
    else if (k === 3) { ell(c, 0, s * 0.05, s * 0.4, s * 0.25, cc); circle(c, s * 0.35, -s * 0.25, s * 0.16, cc); poly(c, [-s * 0.35, s * 0.05, -s * 0.65, -s * 0.15, -s * 0.6, s * 0.2], cc); c.beginPath(); c.moveTo(0, s * 0.3); c.lineTo(0, s * 0.6); c.stroke(); }
    else if (k === 4) { circle(c, 0, -s * 0.2, s * 0.3, cc); poly(c, [-s * 0.45, s * 0.5, 0, s * 0.05, s * 0.45, s * 0.5], cc); }
    else { c.beginPath(); c.moveTo(-s * 0.2, s * 0.6); c.lineTo(-s * 0.2, -s * 0.5); c.moveTo(s * 0.2, s * 0.6); c.lineTo(s * 0.2, -s * 0.3); c.stroke(); ell(c, -s * 0.2, -s * 0.55, s * 0.15, s * 0.2, cc); }
  });
}

// 12 ----------------------------------------------- Jungle Ruins
ART.jungle = {
  atmo: { haze: ['#d8f0c8', 0.3], key: ['#f2ffc8', 0.2], shadow: ['#04180c', 0.3], shafts: ['#f2ffd0', 0.14, 0.14, 1.0, 0.7, 6] },
  frame: { kit: 'leafy', cols: ['#122a14', '#0e3a1a', '#1a5226', '#2f7a32'], wd: 0.42, tone: ['#04180c', 0.3] },
  stage: { flowers: ['#ff6a8a', '#ffd23f', '#ff9a3c'], stone: '#9aab97' },
  variants: [null, null, null, null, 'golden'],
  veil: ['#0c2a1a', 0.34],
  leaves: ['#3f8a3a', '#6aa83e', '#2d6a32', '#9aba4a'],
  prep(S) { S.mist = fogStrip(S, '#d8f0d0', 0.35, 26 * S.u); },
  sky(c, S) {
    const { W, H, u, R, hz } = S;
    rect(c, 0, 0, W, H, vg(c, 0, H, [[0, '#c9e3a0'], [0.3, '#7fb070'], [0.65, '#3d7a4e'], [1, '#1d4a30']]));
    glow(c, W * 0.2, 0, 80 * u, '#f6ffd8', 0.55);
    for (let k = 0; k < 2; k++) { const f = waveFn(R, hz - (14 - k * 8) * u, 6 * u, 30 * u), col = k ? '#5d9a68' : '#8cbf88'; fillFn(c, W, H, f, col); for (let x = 0; x < W; x += 4 * u) circle(c, x, f(x) + 1 * u, R.r(3, 6) * u, col); }
  },
  far(c, S) {
    const { W, H, u, R, hz } = S;
    const tx = W * (S.port ? 0.72 : 0.76), ty = hz + 2 * u, tw = (S.port ? 22 : 26) * u;
    for (let i = 0; i < 5; i++) { const w = tw * (1 - i * 0.17), y = ty - i * 4.2 * u; rect(c, tx - w, y - 4.2 * u, w * 2, 4.2 * u, '#6f8a76'); rect(c, tx - w, y - 4.2 * u, w * 2, 0.8 * u, '#93ad96'); rect(c, tx + w * 0.55, y - 4.2 * u, w * 0.45, 4.2 * u, 'rgba(30,60,40,0.25)'); }
    rect(c, tx - 3 * u, ty - 21 * u - 7 * u, 6 * u, 7 * u, '#6f8a76'); rect(c, tx - 1.2 * u, ty - 25 * u, 2.4 * u, 4 * u, '#2f4a36');
    poly(c, [tx - 4 * u, ty - 28 * u, tx, ty - 31 * u, tx + 4 * u, ty - 28 * u], '#5d7864');
    poly(c, [tx - 3 * u, ty, tx + 3 * u, ty, tx + 1.8 * u, ty - 21 * u, tx - 1.8 * u, ty - 21 * u], '#5d7864');
    for (let i = 0; i < 18; i++) { const x = tx + R.r(-1, 1) * tw, y = ty - R() * 20 * u; if (Math.abs(x - tx) < tw * (1 - (ty - y) / (24 * u))) ell(c, x, y, R.r(1.5, 3.5) * u, R.r(0.8, 1.6) * u, '#4f7a46'); }
    const f = waveFn(R, hz + 3 * u, 3 * u, 25 * u); fillFn(c, W, H, f, '#2f6a40');
    for (let x = 0; x < W; x += 3.5 * u) circle(c, x, f(x) + 1 * u, R.r(2.5, 5) * u, '#2f6a40');
    rect(c, 0, hz - 10 * u, W, 16 * u, vg(c, hz - 10 * u, hz + 6 * u, [[0, 'rgba(220,240,210,0)'], [0.6, 'rgba(220,240,210,0.35)'], [1, 'rgba(220,240,210,0)']]));
  },
  mid(ctx, t, S) { S.tf(ctx, 0.6); driftStrip(ctx, S.mist, t * 4 * S.u, S.hz - 6 * S.u, 0.7); driftStrip(ctx, S.mist, -t * 2.5 * S.u + S.W * 0.4, S.by(0.25), 0.5); ctx.restore(); },
  near(c, S) {
    const { W, H, u, R, gy } = S;
    const f = waveFn(R, S.by(0.45), 1.5 * u, 50 * u); fillFn(c, W, H, f, vg(c, S.by(0.3), H, [[0, '#2a5a30'], [1, '#163a1e']]));
    // broken pillars
    for (const [x, h] of [[W * 0.16, 22], [W * 0.86, 14]]) { const ww = 3.5 * u; rect(c, x - ww, gy - h * u, ww * 2, h * u, '#7d8f7c'); rect(c, x - ww, gy - h * u, ww * 0.7, h * u, '#9aab97'); poly(c, [x - ww, gy - h * u, x - ww * 0.2, gy - (h + 2) * u, x + ww * 0.5, gy - (h - 1) * u, x + ww, gy - (h + 1) * u, x + ww, gy - h * u], '#7d8f7c'); ell(c, x, gy - h * u, ww * 1.2, 1.2 * u, '#4f8a3e'); }
    // hanging vines
    for (let i = 0; i < (S.port ? 7 : 12); i++) {
      const edge = i % 2 ? R.r(0, 0.22) : R.r(0.78, 1), x0 = W * edge, L = R.r(0.15, S.port ? 0.3 : 0.5) * H;
      c.strokeStyle = '#2d5a26'; c.lineWidth = 0.6 * u; c.beginPath(); c.moveTo(x0, -2); c.quadraticCurveTo(x0 + R.r(-6, 6) * u, L * 0.5, x0 + R.r(-3, 3) * u, L); c.stroke();
      for (let y = 4 * u; y < L; y += 3.5 * u) { const x = x0 + Math.sin(y / L * 2) * 2 * u, sd = (y / u | 0) % 2 ? 1 : -1; ell(c, x + sd * 1.2 * u, y, 1.6 * u, 0.8 * u, sd > 0 ? '#3f8a3a' : '#5aa842', sd * 0.6); }
    }
    // big foreground leaves
    const leaf = (x, y, L, a, col, lit) => { c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(L * 0.5, -L * 0.32, L, 0); c.quadraticCurveTo(L * 0.5, L * 0.32, 0, 0); c.fillStyle = col; c.fill(); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(L * 0.5, -L * 0.32, L, 0); c.quadraticCurveTo(L * 0.5, -L * 0.05, 0, 0); c.fillStyle = lit; c.fill(); line(c, 0, 0, L * 0.95, 0, 'rgba(10,40,10,0.4)', L * 0.015); c.restore(); };
    for (const [x, sd] of [[0, 1], [W, -1]]) for (let k = 0; k < 6; k++) { const a = sd > 0 ? -0.2 - k * 0.28 : Math.PI + 0.2 + k * 0.28; leaf(x, gy + 6 * u, R.r(18, 30) * u, a, k % 2 ? '#1f5a26' : '#2b6e2c', k % 2 ? '#2f7a32' : '#3f8f38'); }
    for (const [x, sd] of [[0, 1], [W, -1]]) for (let k = 0; k < 3; k++) leaf(x, R.r(0.02, 0.12) * H, R.r(14, 22) * u, sd > 0 ? 0.3 + k * 0.35 : Math.PI - 0.3 - k * 0.35, '#1f5a26', '#2f7a32');
  },
};

// 13 ----------------------------------------------- Coral Reef
ART.reef = {
  atmo: { haze: ['#3fb8d8', 0.3], key: ['#d8ffff', 0.2], shadow: ['#021c3a', 0.3] },
  variants: [null, 'deep', 'golden', 'cool', 'deep'],
  veil: ['#06345a', 0.28],
  prep(S) {
    const { W, H, u, R, dpr } = S;
    S.ray = sprite(dpr, W, H, (c) => rays(c, W * 0.18, -H * 0.15, 1.2, 1.0, H * 1.2, 8, '#c8fbff', 0.22, R));
    S.fish = Array.from({ length: 7 }, (_, i) => ({ x: R(), y: R.r(0.12, 0.85), v: R.r(1.5, 4) * u * (i % 3 ? 1 : -1), s: R.r(1, 1.8) * u, c: R.pick(['#ffb03a', '#ff7a5a', '#ffe14d', '#5ad7ff']), p: R() * TAU }));
  },
  sky(c, S) {
    const { W, H, u, R } = S;
    rect(c, 0, 0, W, H, vg(c, 0, H, [[0, '#3fd0e0'], [0.35, '#1aa0c8'], [0.75, '#0d5f96'], [1, '#0a3f6e']]));
    for (let i = 0; i < 9; i++) ell(c, R() * W, R.r(0, 3) * u, R.r(10, 30) * u, R.r(0.6, 1.4) * u, 'rgba(230,255,255,0.4)');
  },
  back(ctx, t, S) { S.tf(ctx, 0.1); ctx.globalAlpha = 0.6 + 0.3 * Math.sin(t * 0.7); ctx.translate(Math.round(Math.sin(t * 0.4) * 3 * S.u), 0); ctx.drawImage(S.ray.cv, 0, 0, S.ray.w, S.ray.h); ctx.globalAlpha = 1; ctx.restore(); },
  far(c, S) {
    const { W, H, u, R, hz } = S;
    const f = ridgeFn(R, W, hz + 4 * u, 18 * u, 0.5); fillFn(c, W, H, f, '#13628f');
    for (let i = 0; i < 6; i++) { const x = R() * W; kelp(c, x, f(x) + 2 * u, R.r(20, 40) * u, '#147090', u, R); }
    for (let k = 0; k < 2; k++) { const sx = R.r(0.1, 0.9) * W, sy = R.r(0.1, 0.3) * H; for (let i = 0; i < 14; i++) fishShape(c, sx + R.r(-10, 10) * u, sy + R.r(-4, 4) * u, 0.7 * u, 'rgba(10,70,110,0.55)', 1); }
    const g = waveFn(R, S.by(0.15), 2 * u, 60 * u); fillFn(c, W, H, g, vg(c, S.by(0.1), S.gy, [[0, '#2a7e9a'], [1, '#c9b48a']]));
  },
  mid(ctx, t, S) {
    S.tf(ctx, 0.6);
    for (const f of S.fish) { const span = S.W + 20 * S.u, x = wrap(f.x * span + t * f.v, span) - 10 * S.u, y = f.y * S.H + Math.sin(t * 0.8 + f.p) * 2 * S.u; fishShape(ctx, x, y, f.s, f.c, f.v > 0 ? 1 : -1, Math.sin(t * 8 + f.p) * 0.25); }
    ctx.restore();
  },
  near(c, S) {
    const { W, H, u, R, gy } = S;
    const f = waveFn(R, S.by(0.55), 1.5 * u, 70 * u); fillFn(c, W, H, f, vg(c, S.by(0.4), H, [[0, '#d9c493'], [1, '#a88e5e']]));
    const big = S.port ? 1 : 1.2, cl = [['#ff6f91', '#ff9fb5'], ['#ff9a3c', '#ffc27a'], ['#b06cff', '#d4a8ff'], ['#ffd23f', '#ffe68a']];
    for (const [x, sd] of [[W * 0.02, 1], [W * 0.98, -1]]) {
      rockPile(c, x, gy + 4 * u, 12 * u * big, '#3d5f7a', '#557a96', R);
      fanCoral(c, x + sd * 4 * u, gy - 4 * u, 18 * u * big, cl[sd > 0 ? 2 : 0][0], R);
      branchCoral(c, x + sd * 12 * u, gy + 1 * u, 16 * u * big, cl[sd > 0 ? 0 : 1][0], R);
      brainCoral(c, x + sd * 21 * u, gy + 2 * u, 5 * u * big, cl[3][0], cl[3][1]);
      kelp(c, x + sd * 7 * u, gy + 2 * u, 34 * u * big, '#2a9a6a', u, R);
    }
    for (let i = 0; i < 8; i++) { const x = R() * W; brainCoral(c, x, lerp(f(x) + 2 * u, gy + 2 * u, R()), R.r(1.2, 2.5) * u, cl[i % 4][0], cl[i % 4][1]); }
  },
};
function fishShape(c, x, y, s, col, d, w = 0) { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, s * 2, s * 1.05, 0, 0, TAU); c.fill(); c.beginPath(); c.moveTo(x - d * s * 1.6, y); c.lineTo(x - d * s * 3, y - s * (1 + w)); c.lineTo(x - d * s * 3, y + s * (1 - w)); c.closePath(); c.fill(); }
function kelp(c, x, y, L, col, u, R) { c.strokeStyle = col; c.lineCap = 'round'; c.lineWidth = 1.2 * u; const p = R() * TAU; c.beginPath(); c.moveTo(x, y); for (let k = 1; k <= 10; k++) c.lineTo(x + Math.sin(k * 0.7 + p) * 2.5 * u, y - L * k / 10); c.stroke(); for (let k = 2; k <= 10; k += 2) { const yy = y - L * k / 10, xx = x + Math.sin(k * 0.7 + p) * 2.5 * u; ell(c, xx + 1.6 * u * (k % 4 ? 1 : -1), yy, 2 * u, 0.8 * u, col, (k % 4 ? -0.5 : 0.5)); } }
function fanCoral(c, x, y, s, col, R) { c.save(); c.beginPath(); c.moveTo(x, y); c.arc(x, y, s, Math.PI * 1.08, Math.PI * 1.92); c.closePath(); c.fillStyle = rgba(col, 0.85); c.fill(); c.clip(); c.strokeStyle = shade(col, -0.25); c.lineWidth = s * 0.02; for (let k = 0; k < 14; k++) { const a = Math.PI * (1.08 + k / 13 * 0.84); c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s); c.stroke(); } for (let r = 0.3; r < 1; r += 0.18) { c.beginPath(); c.arc(x, y, s * r, Math.PI, TAU); c.stroke(); } c.restore(); }
function branchCoral(c, x, y, s, col, R) { c.strokeStyle = col; c.lineCap = 'round'; const br = (x0, y0, a, L, w, d) => { const x1 = x0 + Math.cos(a) * L, y1 = y0 + Math.sin(a) * L; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); if (d) { br(x1, y1, a - R.r(0.3, 0.6), L * 0.75, w * 0.8, d - 1); br(x1, y1, a + R.r(0.3, 0.6), L * 0.75, w * 0.8, d - 1); } else circle(c, x1, y1, w * 0.7, shade(col, 0.3)); }; br(x, y, -Math.PI / 2, s * 0.35, s * 0.09, 3); }
function brainCoral(c, x, y, r, col, lit) { c.beginPath(); c.ellipse(x, y, r * 1.3, r, 0, Math.PI, 0); c.fillStyle = col; c.fill(); c.beginPath(); c.ellipse(x - r * 0.2, y - r * 0.1, r * 0.9, r * 0.75, 0, Math.PI, 1.75 * Math.PI); c.fillStyle = lit; c.fill(); c.strokeStyle = shade(col, -0.25); c.lineWidth = r * 0.08; for (let k = 1; k < 4; k++) { c.beginPath(); c.ellipse(x, y, r * 1.3 * k / 4, r * k / 4, 0, Math.PI, 0); c.stroke(); } }

// 14 ----------------------------------------------- Pirate Cove
ART.cove = {
  veil: ['#081530', 0.3],
  fog: '#8fa8d0',
  sky(c, S) {
    const { W, H, u, R, hz } = S;
    rect(c, 0, 0, W, H, vg(c, 0, hz, [[0, '#070f2a'], [0.6, '#16306a'], [1, '#3a5a92']]));
    stars(c, W, H, 160, R, hz * 0.85);
    S.moon = [W * 0.8, H * 0.12]; moon(c, S.moon[0], S.moon[1], 6 * u, '#fff6dc', '#ffe9b0', '#c9b88a');
    for (let i = 0; i < 4; i++) { const x = R() * W, y = R.r(0.08, 0.35) * H; ell(c, x, y, R.r(15, 30) * u, 1.6 * u, 'rgba(120,150,210,0.25)'); ell(c, x + 4 * u, y - 1 * u, R.r(8, 16) * u, 1 * u, 'rgba(170,190,230,0.2)'); }
  },
  far(c, S) {
    const { W, H, u, R, hz } = S;
    const isl = ridgeFn(R, W, hz, 8 * u, 0.55); c.save(); c.beginPath(); c.rect(0, 0, W * 0.45, H); c.clip(); fillFn(c, W, H, isl, '#142a52'); c.restore();
    rect(c, 0, hz, W, H, vg(c, hz, S.gy, [[0, '#2a4a80'], [1, '#0f2350']]));
    for (let i = 0; i < 40; i++) { const y = lerp(hz + 1 * u, S.gy, R() ** 1.5), x = R() * W; rect(c, x, y, R.r(3, 10) * u * (y - hz) / (S.gy - hz + 1) + 1 * u, 0.25 * u, 'rgba(150,180,230,0.25)'); }
    glow(c, S.moon[0], hz + 6 * u, 26 * u, '#ffe9b0', 0.18);
    // shipwreck (right)
    const sx = W * (S.port ? 0.74 : 0.82), sy = hz + 3 * u, k = S.port ? 0.8 : 1;
    c.save(); c.translate(sx, sy); c.rotate(-0.12); c.scale(k * u, k * u);
    poly(c, [-16, 0, 14, 0, 18, -7, 9, -6, -12, -5, -18, -9], '#0c1a36');
    line(c, -2, -5, 3, -30, '#0c1a36', 1.2); line(c, 3, -24, 13, -21, '#0c1a36', 0.8); line(c, -3, -18, 9, -16, '#0c1a36', 0.7);
    poly(c, [3, -23, 12, -21, 10, -12, 6, -14, 4, -11], '#16274a');
    line(c, 9, -6, 16, -16, '#0c1a36', 0.8);
    for (let i = 0; i < 5; i++) line(c, -14 + i * 3, -5, -15 + i * 3, -11 + (i % 2) * 2, '#0c1a36', 0.5);
    c.restore();
    for (let i = 0; i < 10; i++) rect(c, sx + R.r(-16, 16) * k * u, sy + R.r(0.5, 2) * u, R.r(2, 6) * u, 0.25 * u, 'rgba(255,233,176,0.25)');
  },
  mid(ctx, t, S) {
    S.tf(ctx, 0.6); const { u } = S, x0 = S.moon[0], hz = S.hz;
    ctx.fillStyle = 'rgba(255,236,190,0.55)';
    for (let i = 0; i < 16; i++) { const y = hz + 1 * u + i * i * 0.1 * u + i * 0.9 * u; if (y > S.gy) break; const w = (2 + i * 0.5) * u * (0.6 + 0.4 * Math.sin(t * 1.7 + i * 1.3)); ctx.fillRect(x0 - w / 2 + Math.sin(t * 0.9 + i) * 1.5 * u, y, w, 0.35 * u); }
    ctx.restore();
  },
  near(c, S) {
    const { W, H, u, R, gy } = S;
    const f = waveFn(R, S.by(0.62), 1.5 * u, 80 * u);
    fillFn(c, W, H, (x) => f(x) - 1 * u, 'rgba(200,220,255,0.35)');
    fillFn(c, W, H, f, vg(c, S.by(0.5), H, [[0, '#4a4a6a'], [1, '#2a2a44']]));
    rockPile(c, W * 0.92, gy + 2 * u, 9 * u, '#141c34', '#222c4a', R);
    const big = S.port ? 1 : 1.2;
    palm(c, W * 0.04, gy + 2 * u, 50 * u * big, '#0a1430', 0.5, R); palm(c, W * 0.14, gy + 2 * u, 34 * u * big, '#0d1838', 0.8, R);
    if (!S.port) palm(c, W * 0.96, gy + 2 * u, 40 * u, '#0a1430', -0.6, R);
    // treasure chest silhouette on the beach
    const cx = W * (S.port ? 0.82 : 0.76), cy = gy + 0.5 * u; rect(c, cx - 4 * u, cy - 4 * u, 8 * u, 4 * u, '#2a1c1a'); c.beginPath(); c.ellipse(cx, cy - 4 * u, 4 * u, 2 * u, 0, Math.PI, 0); c.fillStyle = '#3a2620'; c.fill(); rect(c, cx - 0.6 * u, cy - 4.6 * u, 1.2 * u, 1.6 * u, '#c8963e');
  },
};

// 15 ----------------------------------------------- Thunder Sky
ART.storm = {
  veil: ['#1c2660', 0.4], punch: 0.7,
  atmo: { haze: ['#6f86d8', 0.3], key: ['#cfe0ff', 0.22], shadow: ['#060a22', 0.3], shafts: ['#b8ccff', 0.1, 0.14, 1.0, 0.6, 5] },
  frame: { kit: 'cloud', top: ['#3d4a8a', '#1c2350', '#10153a'], bot: ['#ffffff', '#c3cdec', '#7f8cc0'] },
  variants: [null, 'tempest', 'cool', 'overcast', 'deep'],
  prep(S) {
    const { W, H, u, R, dpr } = S;
    S.bolts = Array.from({ length: 4 }, () => { const pts = []; let x = 0, y = 0; while (y < S.hz * 0.85) { x += R.r(-4, 4) * u; y += R.r(3, 7) * u; pts.push([x, y]); } return pts; });
    S.cl = [0, 1].map((i) => cloudSprite(dpr, (34 + i * 10) * u, '#4a5796', '#232c5e', R));
    S.cls = Array.from({ length: 5 }, (_, i) => ({ x: R(), y: R.r(0.02, 0.3) * H, v: R.r(2, 4) * u, k: i % 2, s: R.r(0.8, 1.2) }));
  },
  sky(c, S) {
    const { W, H, u, R, hz } = S;
    rect(c, 0, 0, W, H, vg(c, 0, hz, [[0, '#0d1232'], [0.5, '#1f2c68'], [1, '#4458a6']]));
    // a hidden moon, upper left, burning through the cloud
    glow(c, W * 0.17, H * 0.1, 70 * u, '#8fa8ff', 0.55); glow(c, W * 0.17, H * 0.1, 22 * u, '#e6eeff', 0.6);
    // heavy cloud decks, each puff rim-lit on the moon side
    for (let k = 0; k < 3; k++) for (let x = -10 * u; x < W + 10 * u; x += R.r(8, 16) * u) {
      const y = (k * 9 + R.r(0, 8)) * u, r = R.r(9, 16) * u, d = clamp(Math.hypot(x - W * 0.17, y - H * 0.1) / (W * 0.9), 0, 1);
      circle(c, x, y, r, mix('#161c48', '#2a366e', k * 0.3));
      c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.clip(); circle(c, x - r * 0.3, y + r * 0.45, r * 0.75, rgba(mix('#93a8f2', '#3a4a8c', d), 0.75)); c.restore();
    }
  },
  back(ctx, t, S) {
    driftSprites(ctx, t, S, S.cl, S.cls, 0.1);
    const P = 9, k = Math.floor(t / P), h = hash32('b' + k), dt = t - k * P - (h % 1000) / 1000 * 3;
    if (dt < 0 || dt > 0.45) return;
    const I = dt < 0.07 ? 1 : dt < 0.13 ? 0.25 : dt < 0.2 ? 0.85 : Math.max(0, 1 - (dt - 0.2) / 0.25) * 0.5;
    S.tf(ctx, 0.2); const b = S.bolts[k % 4], x0 = S.W * ((h >>> 10) % 2 ? lerp(0.08, 0.3, ((h >>> 12) % 100) / 100) : lerp(0.7, 0.92, ((h >>> 12) % 100) / 100)), y0 = S.H * 0.08;
    ctx.globalAlpha = I; ctx.lineJoin = 'round';
    for (const [w, col] of [[8, '#1b1350'], [6, '#2f6bff'], [3.4, '#ffc61a'], [1.6, '#fff3a6']]) { ctx.beginPath(); ctx.moveTo(x0, y0); for (const [x, y] of b) ctx.lineTo(x0 + x, y0 + y); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke(); }
    ctx.globalAlpha = 1; ctx.restore();
    S.flash = I;
  },
  far(c, S) {
    const { W, H, u, R, hz } = S, kp = S.port ? 0.8 : 1;
    // jagged peaks with wind-blown snow, rising out of a deep blue cloud sea; the far range is paler
    mountains(c, W, hz + 3 * u, 7, 14 * u * kp, 30 * u * kp, '#4f62b0', '#2c3a7c', ['#e6eeff', '#93a6e0'], R, 0.75);
    mountains(c, W, hz + 4 * u, 6, 8 * u * kp, 17 * u * kp, '#34428a', '#1c2558', ['#cfdcff', '#7386c8'], R, 0.8);
    for (let k = 0; k < 3; k++) {
      const base = hz + (k * 6 - 6) * u, col = mix('#51619e', '#27306a', k * 0.5), lit = mix('#8b9cda', '#44528f', k * 0.5);
      for (let x = -10 * u; x < W + 10 * u; x += R.r(7, 13) * u) { const r = R.r(7, 13) * u; circle(c, x, base + r * 0.4, r, col); c.save(); c.beginPath(); c.arc(x, base + r * 0.4, r, 0, TAU); c.clip(); circle(c, x - r * 0.28, base + r * 0.08, r * 0.8, lit); c.restore(); }
      rect(c, 0, base + 6 * u, W, H, col);
    }
  },
  near(c, S) {
    const { W, H, u, R, gy } = S;
    for (const [x0, sd] of [[0, 1], [W, -1]]) for (let i = 0; i < 6; i++) { const r = R.r(8, 14) * u, x = x0 + sd * R.r(0, 22) * u, y = gy - R.r(-4, 14) * u; circle(c, x + r * 0.1, y + r * 0.1, r, '#5a69a8'); circle(c, x, y, r, '#98a6d6'); c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.clip(); circle(c, x - r * 0.25, y - r * 0.3, r * 0.82, '#dbe4fb'); c.restore(); }
    for (const [x0, sd] of [[0, 1], [W, -1]]) for (let i = 0; i < 5; i++) { const r = R.r(8, 13) * u, x = x0 + sd * R.r(0, 25) * u, y = R.r(-6, 4) * u; circle(c, x, y, r, '#0e1232'); c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.clip(); circle(c, x - r * 0.3, y + r * 0.5, r * 0.7, 'rgba(70,90,170,0.6)'); c.restore(); }
  },
  front(ctx, t, S) { if (S.flash > 0.01) { ctx.fillStyle = `rgba(150,175,255,${0.16 * S.flash})`; ctx.fillRect(0, 0, S.w, S.h); S.flash = 0; } },
};

// 16 ----------------------------------------------- Clocktower
ART.clock = {
  atmo: { haze: ['#ff9a6a', 0.35], bloom: ['#ffc078', 0.35, 12], key: ['#ffc98a', 0.18], shadow: ['#0c0618', 0.3] },
  frame: { kit: 'masonry', cols: ['#120a1c', '#22162e', '#5a3e5e'], chain: '#5a4a3a' },
  stage: { top: '#7a6a78', soil: '#3a2e3a' },
  variants: [null, null, null, 'moon', null],
  veil: ['#2a1c34', 0.3],
  dust: '#ffd59a',
  prep(S) {
    const { u, dpr } = S, b = ['#8a6a3c', '#5a4428', '#b08a50'];
    S.gears = [[0.04, 0.12, 22, 16, 0.05], [0.9, 0.27, 15, 12, -0.07], [0.74, 0.08, 9, 9, 0.093], [0.17, 0.42, 11, 10, -0.08]].map(([x, y, r, n, w]) => ({ x, y, w, sp: gearSprite(dpr, r * u, n, ...b) }));
  },
  sky(c, S) {
    const { W, H, u, R, hz } = S;
    rect(c, 0, 0, W, H, vg(c, 0, hz, [[0, '#231d44'], [0.45, '#6a3f66'], [0.8, '#d9785a'], [1, '#f6b064']]));
    stars(c, W, H, 50, R, H * 0.25);
  },
  back(ctx, t, S) { S.tf(ctx, 0.15); ctx.globalAlpha = 0.55; for (const g of S.gears) spin(ctx, g.sp, g.x * S.W, g.y * S.H, t * g.w); ctx.globalAlpha = 1; ctx.restore(); },
  far(c, S) {
    const { W, H, u, R, hz } = S;
    for (const [col, by, hmin, hmax] of [['#4a2e52', hz + 2 * u, 6, 16], ['#2e1d3a', S.by(0.15), 4, 12]]) {
      for (let x = -2 * u; x < W; ) { const w = R.r(5, 11) * u, h = R.r(hmin, hmax) * u; rect(c, x, by - h, w + 0.5, H, col); if (R() < 0.5) poly(c, [x - 0.5 * u, by - h, x + w / 2, by - h - w * 0.5, x + w + 0.5 * u, by - h], col); else if (R() < 0.4) { c.beginPath(); c.arc(x + w / 2, by - h, w * 0.35, Math.PI, 0); c.fillStyle = col; c.fill(); }
        if (R() < 0.6) rect(c, x + w * 0.7, by - h - 3 * u, 1.2 * u, 3 * u, col);
        for (let wy = by - h + 2 * u; wy < by - 1 * u; wy += 2.6 * u) for (let wx = x + 1 * u; wx < x + w - 1.2 * u; wx += 2.2 * u) if (R() < 0.22) rect(c, wx, wy, 0.9 * u, 1.2 * u, R() < 0.7 ? '#ffc46a' : '#ffe2a0');
        x += w + R.r(0, 1) * u; }
    }
  },
  near(c, S) {
    const { W, H, u, R, gy } = S;
    // clocktower on the left edge
    const tx = W * (S.port ? 0.15 : 0.1), tw = (S.port ? 9 : 10) * u, top = S.port ? H * 0.16 : H * 0.18, col = '#1d1328';
    rect(c, tx - tw, top, tw * 2, H, col); rect(c, tx - tw * 1.2, top + 18 * u, tw * 2.4, 1.5 * u, col);
    poly(c, [tx - tw * 1.2, top, tx, top - 14 * u, tx + tw * 1.2, top], col); line(c, tx, top - 14 * u, tx, top - 19 * u, col, 0.6 * u);
    const cy = top + 9 * u, r = tw * 0.72; glow(c, tx, cy, r * 2.5, '#ffd58a', 0.35); circle(c, tx, cy, r * 1.12, '#b8873a'); circle(c, tx, cy, r, '#fbe8c0');
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; line(c, tx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78, tx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92, '#5a3e1c', r * (i % 3 ? 0.04 : 0.09)); }
    line(c, tx, cy, tx + r * 0.45, cy - r * 0.3, '#2a1c10', r * 0.09); line(c, tx, cy, tx - r * 0.1, cy - r * 0.7, '#2a1c10', r * 0.06);
    for (let y = top + 26 * u; y < gy - 8 * u; y += 14 * u) { rrect(c, tx - 1.4 * u, y, 2.8 * u, 4.5 * u, [1.4 * u, 1.4 * u, 0, 0], '#ffc46a'); }
    // rooftops right
    const rx = W * (S.port ? 0.86 : 0.88);
    poly(c, [rx - 18 * u, gy, rx - 18 * u, gy - 20 * u, rx - 4 * u, gy - 32 * u, rx + 12 * u, gy - 20 * u, rx + 12 * u, gy], col);
    rect(c, rx + 2 * u, gy - 38 * u, 3 * u, 12 * u, col); rect(c, rx - 10 * u, gy - 16 * u, 3 * u, 4 * u, '#ffc46a'); rect(c, rx - 3 * u, gy - 16 * u, 3 * u, 4 * u, '#ffb050');
    poly(c, [W, gy - 26 * u, rx + 10 * u, gy - 26 * u, rx + 16 * u, gy - 34 * u, W, gy - 34 * u], col); rect(c, rx + 10 * u, gy - 26 * u, W, 26 * u, col);
  },
};

// 17 ----------------------------------------------- Haunted Graveyard
ART.haunted = {
  stage: { tufts: ['#3a3a4a', '#4a4a5a'] },
  veil: ['#140a26', 0.32],
  fog: '#c8b8ee',
  prep(S) { S.fog = fogStrip(S, '#b8a8e0', 0.4, 22 * S.u); },
  sky(c, S) {
    const { W, H, u, R, hz } = S;
    rect(c, 0, 0, W, H, vg(c, 0, hz, [[0, '#120a26'], [0.55, '#33204f'], [1, '#6a4a8a']]));
    stars(c, W, H, 90, R, hz * 0.7);
    const mx = W * (S.port ? 0.72 : 0.8), my = H * 0.15; moon(c, mx, my, 9 * u, '#f4f0dc', '#c9b8ff', '#a898b8');
    for (let i = 0; i < 3; i++) { const y = my + R.r(-6, 8) * u, x = mx + R.r(-25, 10) * u; ell(c, x, y, R.r(14, 24) * u, 1.3 * u, 'rgba(60,40,90,0.65)'); }
    for (let i = 0; i < 4; i++) { const bx = mx + R.r(-24, 20) * u, by = my + R.r(-12, 16) * u, s = R.r(0.8, 1.3) * u; poly(c, [bx, by, bx - 3 * s, by - 1.5 * s, bx - 5 * s, by + 0.5 * s, bx - 2.5 * s, by - 0.2 * s, bx, by + 1.2 * s, bx + 2.5 * s, by - 0.2 * s, bx + 5 * s, by + 0.5 * s, bx + 3 * s, by - 1.5 * s], '#1a1028'); }
  },
  far(c, S) {
    const { W, H, u, R, hz } = S;
    const f = waveFn(R, hz - 2 * u, 5 * u, 60 * u); fillFn(c, W, H, f, '#3a2856');
    const cx = W * (S.port ? 0.25 : 0.22), cy = f(cx) + 1 * u, col = '#2a1c42';
    rect(c, cx - 5 * u, cy - 9 * u, 10 * u, 9 * u, col); poly(c, [cx - 6 * u, cy - 9 * u, cx, cy - 14 * u, cx + 6 * u, cy - 9 * u], col); rect(c, cx + 5 * u, cy - 6 * u, 6 * u, 6 * u, col);
    rect(c, cx - 1.5 * u, cy - 22 * u, 3 * u, 9 * u, col); poly(c, [cx - 2 * u, cy - 22 * u, cx, cy - 28 * u, cx + 2 * u, cy - 22 * u], col); rect(c, cx - 0.6 * u, cy - 7 * u, 1.2 * u, 2 * u, '#ffd27a');
    for (let i = 0; i < 6; i++) { const x = R() * W; deadTree(c, x, f(x) + 1 * u, R.r(10, 18) * u, '#2a1c42', R, 4); }
    const g = waveFn(R, S.by(0.12), 2 * u, 40 * u); fillFn(c, W, H, g, '#251838');
    for (let i = 0; i < 14; i++) { const x = R() * W; tomb(c, x, g(x) + 1.5 * u, R.r(1.6, 2.6) * u, '#1c122c', '#2c1e40', R); }
  },
  mid(ctx, t, S) { S.tf(ctx, 0.6); driftStrip(ctx, S.fog, t * 3 * S.u, S.by(0.05), 0.6); ctx.restore(); },
  near(c, S) {
    const { W, H, u, R, gy } = S;
    const f = waveFn(R, S.by(0.45), 1.5 * u, 60 * u); fillFn(c, W, H, f, vg(c, S.by(0.3), H, [[0, '#2a1c3c'], [1, '#160e22']]));
    for (let x = 1 * u; x < W; x += 2.2 * u) { const y = f(x) + 0.5 * u; rect(c, x, y - 7 * u, 0.4 * u, 7 * u, '#120a1c'); poly(c, [x - 0.4 * u, y - 7 * u, x + 0.2 * u, y - 8.4 * u, x + 0.8 * u, y - 7 * u], '#120a1c'); }
    rect(c, 0, f(0) - 6 * u, W, 0.4 * u, '#120a1c'); for (let x = 0; x < W; x += 4 * u) rect(c, x, f(x) - 6 * u, 4.4 * u, 0.4 * u, '#120a1c'); for (let x = 0; x < W; x += 4 * u) rect(c, x, f(x) - 2 * u, 4.4 * u, 0.4 * u, '#120a1c');
    for (let i = 0; i < 9; i++) { const x = R() * W, e = Math.abs(x / W - 0.5) * 2; tomb(c, x, lerp(f(x) + 3 * u, gy + 2 * u, R()), (2.5 + e * 2.5) * u, '#4a3a62', '#6a5a86', R); }
    deadTree(c, W * 0.03, gy + 3 * u, (S.port ? 46 : 60) * u, '#0e0818', R, 6);
    deadTree(c, W * 0.97, gy + 3 * u, (S.port ? 36 : 48) * u, '#0e0818', R, 6);
  },
};
function tomb(c, x, y, s, col, lit, R) {
  const k = R.i(0, 2), a = R.r(-0.12, 0.12); c.save(); c.translate(x, y); c.rotate(a);
  if (k === 0) { rrect(c, -s, -s * 2.6, s * 2, s * 2.6, [s, s, 0, 0], col); rrect(c, -s, -s * 2.6, s * 0.7, s * 2.6, [s, 0, 0, 0], lit); rect(c, -s * 0.5, -s * 1.8, s, s * 0.2, rgba('#000000', 0.25)); }
  else if (k === 1) { rect(c, -s * 0.3, -s * 3, s * 0.6, s * 3, col); rect(c, -s * 1.1, -s * 2.3, s * 2.2, s * 0.6, col); rect(c, -s * 0.3, -s * 3, s * 0.22, s * 3, lit); }
  else { rect(c, -s * 1.3, -s * 1.6, s * 2.6, s * 1.6, col); rect(c, -s * 1.3, -s * 1.6, s * 2.6, s * 0.35, lit); }
  c.restore();
}

// 18 ----------------------------------------------- Volcano
ART.volcano = {
  atmo: { haze: ['#ff6a2a', 0.1], bloom: ['#ff7a2a', 0.18, 10], key: ['#ffb070', 0.16], shadow: ['#000000', 0.35] },
  frame: { kit: 'cave', rock: '#150a0c', rim: 'rgba(255,120,40,0.5)', ember: '#ff5a1a' },
  variants: [null, 'overcast', 'warm', null, 'fierce'],
  veil: ['#100c0e', 0.55], // cool charcoal behind the vault so red thorns stand out
  prep(S) {
    const { u, dpr, R } = S; S.vg = sprite(dpr, 50 * u, 50 * u, (c, w) => glow(c, w / 2, w / 2, w / 2, '#ff6a1a', 0.7));
    S.bombs = Array.from({ length: 9 }, () => ({ vx: R.r(-1, 1) * 9 * u, vy: R.r(20, 32) * u, p: R(), s: R.r(0.5, 1) * u }));
  },
  sky(c, S) {
    const { W, H, u, R, hz } = S;
    rect(c, 0, 0, W, H, vg(c, 0, hz, [[0, '#0c0a0c'], [0.55, '#241a1a'], [1, '#5a3a2c']]));
    for (let i = 0; i < 16; i++) { const x = R() * W, y = R.r(0, 0.35) * H, r = R.r(8, 18) * u; circle(c, x, y, r, 'rgba(26,20,22,0.5)'); circle(c, x, y + r * 0.5, r * 0.6, 'rgba(110,60,40,0.14)'); }
  },
  far(c, S) {
    const { W, H, u, R, hz } = S;
    mountains(c, W, hz + 2 * u, 6, 6 * u, 14 * u, '#241618', '#171011', null, R);
    const vx = W * (S.port ? 0.74 : 0.8), top = S.port ? H * 0.22 : H * 0.2, bw = (hz - top) * 1.3, cw = 7 * u;
    S.crater = [vx, top];
    for (let i = 0; i < 9; i++) { const r = (5 + i * 2.2) * u; circle(c, vx + Math.sin(i * 1.3) * 3 * u + i * 1.5 * u, top - i * 4.5 * u - 4 * u, r, rgba(mix('#4a1a12', '#2a0e0c', i / 9), 0.85)); circle(c, vx + i * 1.5 * u - r * 0.2, top - i * 4.5 * u - 4 * u + r * 0.5, r * 0.6, 'rgba(255,90,30,' + (0.25 - i * 0.025) + ')'); }
    glow(c, vx, top, 40 * u, '#ff5a1a', 0.4);
    poly(c, [vx - bw, hz + 3 * u, vx - cw, top, vx + cw, top, vx + bw, hz + 3 * u], '#261a1c');
    poly(c, [vx + cw, top, vx + bw, hz + 3 * u, vx + bw * 0.2, hz + 3 * u, vx + cw * 0.3, top + 6 * u], '#171011');
    ell(c, vx, top, cw, 1.5 * u, '#ffb040');
    c.strokeStyle = '#ff7a1a'; c.lineCap = 'round';
    for (let k = 0; k < 3; k++) { let x = vx + (k - 1) * cw * 0.6, y = top + 1 * u; c.lineWidth = (1.4 - k * 0.3) * u; c.beginPath(); c.moveTo(x, y); while (y < hz) { y += 3 * u; x += ((k - 1) * 1.2 + R.r(-0.8, 0.8)) * u; c.lineTo(x, y); } c.stroke(); }
    c.strokeStyle = 'rgba(255,220,120,0.7)'; c.lineWidth = 0.4 * u; c.stroke();
  },
  mid(ctx, t, S) {
    S.tf(ctx, 0.4); const [x, y] = S.crater;
    ctx.globalAlpha = 0.5 + 0.25 * Math.sin(t * 2.1) * Math.sin(t * 0.7); blit(ctx, S.vg, x, y); ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffb040';
    for (const b of S.bombs) { const ph = fract(t * 0.32 + b.p), T = ph * 2.2; const bx = x + b.vx * T, by = y - b.vy * T + 0.5 * 26 * S.u * T * T; if (ph < 0.95) { ctx.beginPath(); ctx.arc(bx, by, b.s, 0, TAU); ctx.fill(); } }
    ctx.restore();
  },
  near(c, S) {
    const { W, H, u, R, gy } = S;
    const f = waveFn(R, S.by(0.2), 2 * u, 50 * u); fillFn(c, W, H, f, vg(c, S.by(0.1), H, [[0, '#241618'], [1, '#110a0c']]));
    for (let k = 0; k < 2; k++) {
      const y0 = lerp(S.by(0.4), gy, k * 0.55 + 0.1), p = R() * TAU, fy = (x) => y0 + Math.sin(x / (18 * u) + p) * 3 * u;
      c.lineCap = 'round';
      for (const [w, col] of [[5, 'rgba(255,80,20,0.25)'], [2.4, '#e2471a'], [1.2, '#ff9a2a'], [0.4, '#ffe08a']]) { c.beginPath(); for (let x = -4; x < W + 8; x += 4) x < 0 ? c.moveTo(x, fy(x)) : c.lineTo(x, fy(x)); c.strokeStyle = col; c.lineWidth = w * u * (1 - k * 0.3); c.stroke(); }
    }
    for (const [x, s] of [[W * 0.03, 14], [W * 0.97, 12]]) { const y = gy + 3 * u; poly(c, [x - s * u, y, x - s * 0.6 * u, y - s * 1.6 * u, x + s * 0.1 * u, y - s * 2.2 * u, x + s * 0.7 * u, y - s * 1.2 * u, x + s * u, y], '#120606'); poly(c, [x - s * 0.6 * u, y - s * 1.6 * u, x + s * 0.1 * u, y - s * 2.2 * u, x - s * 0.2 * u, y], '#2a0f0c'); line(c, x - s * 0.6 * u, y - s * 1.6 * u, x + s * 0.1 * u, y - s * 2.2 * u, 'rgba(255,110,40,0.6)', 0.4 * u); }
  },
};

// 19 ----------------------------------------------- Dragon's Lair (lava falls and glowing cracks, no dragon)
ART.dragon = {
  veil: ['#100c0e', 0.5],
  prep(S) {
    const { W, H, u, dpr, R } = S;
    S.lg = sprite(dpr, 40 * u, 40 * u, (c, w) => glow(c, w / 2, w / 2, w / 2, '#ff7a1a', 0.7));
    S.smoke = sprite(dpr, 12 * u, 12 * u, (c, w) => glow(c, w / 2, w / 2, w / 2, '#8a7a6a', 0.45));
    // lava falls: x (fraction), width, and where they land
    S.falls = (S.port ? [[0.07, 5.6], [0.94, 4.6], [0.27, 2.6]] : [[0.1, 6.2], [0.9, 5.6], [0.3, 3.2], [0.71, 2.8]]).map(([fx, fw], i) => ({ x: W * fx, w: fw * u, y1: S.by(0.28) + i * 0.5 * u, p: R(), v: R.r(0.7, 1.2) }));
    // glowing cracks in the cave wall: jagged polylines
    S.cracks = Array.from({ length: S.port ? 7 : 11 }, () => { let x = R() * W, y = R.r(0.05, 0.55) * H; const pts = [[x, y]], n = R.i(4, 8); for (let k = 0; k < n; k++) { x += R.r(-4, 4) * u; y += R.r(1.5, 5) * u; pts.push([x, y]); } return pts; });
  },
  sky(c, S) {
    const { W, H, u, R } = S;
    rect(c, 0, 0, W, H, vg(c, 0, H, [[0, '#0b090b'], [0.6, '#1d1514'], [1, '#33231b']]));
    for (let i = 0; i < 26; i++) { const x = R() * W, y = R() * H * 0.7, r = R.r(6, 16) * u; ell(c, x, y, r, r * 0.6, 'rgba(48,36,34,0.4)'); ell(c, x - r * 0.2, y - r * 0.2, r * 0.6, r * 0.3, 'rgba(78,60,54,0.22)'); }
    for (let x = -2 * u; x < W + 4 * u; x += R.r(4, 9) * u) { const e = 0.4 + Math.abs(x / W - 0.5) * 1.5; stal(c, x, -1, R.r(2, 4) * u * e, R.r(6, 16) * u * e, '#120c0c', '#241917'); }
    // glowing cracks (dark seam, orange fill, hot core)
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (const pts of S.cracks) for (const [w, col] of [[3.2 * u * 0.4, 'rgba(255,90,20,0.18)'], [1.1 * u * 0.4, '#ff6a1a'], [0.4 * u * 0.4, '#ffd27a']]) { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.strokeStyle = col; c.lineWidth = w; c.stroke(); }
  },
  far(c, S) {
    const { W, H, u, R } = S;
    coinPile(c, W * 0.15, S.by(0.2), W * 0.25, 9 * u, R, u, 0.6);
    coinPile(c, W * 0.85, S.by(0.2), W * 0.25, 10 * u, R, u, 0.6);
    coinPile(c, W * 0.5, S.by(0.3), W * 0.55, 12 * u, R, u, 0.66);
    // lava falls: dark rock lip, a channel of molten rock, a hot pool where it lands
    for (const f of S.falls) {
      const { x, w, y1 } = f;
      glow(c, x, y1 * 0.5, Math.max(w * 5, 18 * u), '#ff6a1a', 0.26);
      poly(c, [x - w * 2.2, -1, x + w * 2.2, -1, x + w * 1.1, 3 * u, x - w * 1.1, 3 * u], '#120c0c');
      c.fillStyle = vg(c, 0, y1, [[0, '#ffb040'], [0.5, '#e8541a'], [1, '#b02a10']]);
      c.beginPath(); c.moveTo(x - w * 0.55, 1); c.lineTo(x + w * 0.55, 1); c.lineTo(x + w * 0.65, y1); c.lineTo(x - w * 0.65, y1); c.closePath(); c.fill();
      rect(c, x - w * 0.55, 0, w * 0.18, y1, 'rgba(255,230,150,0.35)');
      c.strokeStyle = '#1a0c0a'; c.lineWidth = Math.max(1, 0.25 * u);
      c.beginPath(); c.moveTo(x - w * 0.55, 1); c.lineTo(x - w * 0.65, y1); c.moveTo(x + w * 0.55, 1); c.lineTo(x + w * 0.65, y1); c.stroke();
      ell(c, x, y1 + 0.4 * u, w * 2.3, w * 0.6, '#ff8a2a'); ell(c, x, y1 + 0.2 * u, w * 1.6, w * 0.35, '#ffd27a');
    }
  },
  mid(ctx, t, S) {
    S.tf(ctx, 0.4);
    const u = S.u;
    for (const f of S.falls) {
      const { x, w, y1 } = f;
      // bright ripples running down the fall
      for (let i = 0; i < 6; i++) {
        const ph = fract(t * 0.5 * f.v + f.p + i / 6), y = ph * y1, L = 5 * u;
        const g = ctx.createLinearGradient(0, y - L, 0, y + L); g.addColorStop(0, 'rgba(255,240,170,0)'); g.addColorStop(0.5, 'rgba(255,240,170,0.7)'); g.addColorStop(1, 'rgba(255,240,170,0)');
        ctx.fillStyle = g; ctx.fillRect(x - w * 0.35 + Math.sin(i * 2.3) * w * 0.12, y - L, w * 0.55, 2 * L);
      }
      // splash pool glow and droplets
      ctx.globalAlpha = 0.5 + 0.25 * Math.sin(t * 3 + f.p * 6); blit(ctx, S.lg, x, y1, w / (3 * u) + 0.3); ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffb040';
      for (let i = 0; i < 4; i++) { const ph = fract(t * 0.9 + f.p + i / 4), dx = (i - 1.5) * w * 0.5 * ph * 1.4; ctx.globalAlpha = 1 - ph; ctx.beginPath(); ctx.arc(x + dx, y1 - Math.sin(ph * Math.PI) * w * 1.1, Math.max(0.5, 0.35 * u * (1 - ph * 0.5)), 0, TAU); ctx.fill(); }
      ctx.globalAlpha = 0.25; blit(ctx, S.smoke, x + Math.sin(t * 0.7 + f.p * 4) * 2 * u, y1 - fract(t * 0.2 + f.p) * 14 * u, 0.6 + fract(t * 0.2 + f.p)); ctx.globalAlpha = 1;
    }
    // cracks breathe
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = `rgba(255,170,70,${0.18 + 0.16 * Math.sin(t * 1.7)})`; ctx.lineWidth = 0.9 * u * 0.4;
    for (const pts of S.cracks) { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); }
    ctx.restore();
  },
  near(c, S) {
    const { W, H, u, R, gy } = S;
    rect(c, 0, gy - 2 * u, W, H, vg(c, gy - 2 * u, H, [[0, '#6a4416'], [1, '#2a1a0a']]));
    for (const [x, w, h] of [[W * 0.03, 26, 16], [W * 0.97, 22, 14], [W * 0.22, 12, 6], [W * 0.78, 12, 7]]) coinPile(c, x, gy + 2 * u, w * u, h * u, R, u);
    // chest + goblet + sword
    const cx = W * (S.port ? 0.16 : 0.12), cy = gy - 9 * u; rect(c, cx - 5 * u, cy - 5 * u, 10 * u, 5 * u, '#6a3a1a'); c.beginPath(); c.ellipse(cx, cy - 5 * u, 5 * u, 2.6 * u, 0, Math.PI, 0); c.fillStyle = '#7a4420'; c.fill(); rect(c, cx - 5 * u, cy - 3.5 * u, 10 * u, 0.7 * u, '#d9a12c'); rect(c, cx - 0.7 * u, cy - 5.5 * u, 1.4 * u, 2 * u, '#ffd75a');
    const sx = W * (S.port ? 0.86 : 0.9), sy = gy - 8 * u; c.save(); c.translate(sx, sy); c.rotate(0.25); rect(c, -0.6 * u, -16 * u, 1.2 * u, 14 * u, '#c9d2dc'); rect(c, -0.6 * u, -16 * u, 0.5 * u, 14 * u, '#eef4fa'); rect(c, -3 * u, -2 * u, 6 * u, 1 * u, '#d9a12c'); rect(c, -0.5 * u, -1 * u, 1 * u, 3 * u, '#5a3a1a'); circle(c, 0, 2.4 * u, 0.9 * u, '#d9a12c'); c.restore();
    for (let i = 0; i < 7; i++) { const x = R() * W, y = lerp(gy - 4 * u, gy + 1 * u, R()), col = R.pick(['#e0304a', '#30c0e0', '#40d070', '#b050ff']); poly(c, [x, y - 1.2 * u, x + 1 * u, y, x, y + 1 * u, x - 1 * u, y], col); poly(c, [x, y - 1.2 * u, x - 1 * u, y, x, y], 'rgba(255,255,255,0.5)'); }
  },
};

// 20 ----------------------------------------------- The Thieves' Vault
function chest(c, x, y, s) { // an open treasure chest, lit from the top-left
  c.save(); c.translate(x, y);
  poly(c, [-s, -s * 0.95, s, -s * 0.95, s * 1.12, -s * 1.75, -s * 0.88, -s * 1.75], '#3a2412'); poly(c, [-s * 0.86, -s * 1.02, s * 0.86, -s * 1.02, s * 0.98, -s * 1.66, -s * 0.76, -s * 1.66], '#5a3a1c');
  c.beginPath(); c.ellipse(0, -s * 0.95, s * 0.92, s * 0.42, 0, Math.PI, 0); c.fillStyle = vg(c, -s * 1.4, -s * 0.9, [[0, '#ffe58a'], [1, '#d99a22']]); c.fill();
  for (let i = 0; i < 7; i++) { const a = Math.PI + (i + 0.5) / 7 * Math.PI; ell(c, Math.cos(a) * s * 0.7, -s * 0.98 + Math.sin(a) * s * 0.26, s * 0.2, s * 0.08, i % 2 ? '#fff1b0' : '#c9861a'); }
  rrect(c, -s, -s * 0.95, s * 2, s * 0.95, s * 0.1, grad(c, -s, -s, s, 0, [[0, '#9a6a34'], [0.4, '#7a4e24'], [1, '#3e2410']]));
  for (const bx of [-0.78, 0.6]) rect(c, bx * s, -s * 0.95, s * 0.18, s * 0.95, '#d9a12c'); rect(c, -s, -s * 0.95, s * 2, s * 0.14, '#e8b63a'); rect(c, -s, -s * 0.95, s * 2, s * 0.045, '#fff0b0');
  rrect(c, -s * 0.16, -s * 0.74, s * 0.32, s * 0.36, s * 0.05, '#ffd75a'); circle(c, 0, -s * 0.58, s * 0.06, '#3a2412');
  twinkle(c, -s * 0.3, -s * 1.25, s * 0.3); c.restore();
}
ART.vault = {
  veil: ['#0d1a2c', 0.5], punch: 0.8,
  spark: '#ffcf7a',
  atmo: { key: ['#ffc98a', 0.14], shadow: ['#02060e', 0.35] },
  frame: { kit: 'masonry', cols: ['#060b14', '#101b2a', '#2f4a66'], chain: '#44586c', coins: true },
  stage: { top: '#587489', soil: '#22364a', coins: true },
  variants: [null, null, 'warm', null, 'deep'],
  sky(c, S) {
    const { W, H, u, R } = S;
    rect(c, 0, 0, W, H, vg(c, 0, H, [[0, '#0e1a2a'], [0.5, '#1c3048'], [1, '#0a121c']]));
    glow(c, W * 0.2, H * 0.12, Math.max(W, H) * 0.6, '#3a6a90', 0.3);
    // big dressed stone blocks, low contrast so the vault's rings own the middle
    const pw = 18 * u, ph = 9 * u;
    for (let y = 0, r = 0; y < H; y += ph, r++) for (let x = (r % 2) * pw / 2 - pw; x < W; x += pw) { const k = R.r(-0.08, 0.08); rrect(c, x + 0.3 * u, y + 0.3 * u, pw - 0.6 * u, ph - 0.6 * u, 0.8 * u, rgba(k > 0 ? '#9fc4e0' : '#000000', Math.abs(k) + 0.03)); rect(c, x + 1 * u, y + 0.3 * u, pw - 2 * u, 0.3 * u, 'rgba(170,210,240,0.09)'); }
    // tall barred alcoves in the back wall: darkness behind iron, a cold glint far inside
    for (const fx of S.port ? [0.14, 0.86] : [0.1, 0.28, 0.72, 0.9]) {
      const x = fx * W, aw = (S.port ? 8 : 9) * u, top = H * (S.port ? 0.14 : 0.2), bot = S.gy;
      const arch = () => { c.beginPath(); c.moveTo(x - aw, bot); c.lineTo(x - aw, top + aw); c.arc(x, top + aw, aw, Math.PI, 0); c.lineTo(x + aw, bot); c.closePath(); };
      arch(); c.fillStyle = vg(c, top, bot, [[0, '#04080e'], [1, '#0c1a28']]); c.fill();
      c.save(); c.clip(); glow(c, x, lerp(top, bot, 0.72), 24 * u, '#2fb0c0', 0.2);
      for (let bx = x - aw + 1.6 * u; bx < x + aw; bx += 2.7 * u) { rect(c, bx, top, 0.8 * u, bot - top, '#16232f'); rect(c, bx, top, 0.25 * u, bot - top, '#3d566e'); }
      for (const ky of [0.3, 0.62]) rect(c, x - aw, lerp(top, bot, ky), aw * 2, 0.9 * u, '#1c2c3c');
      c.restore();
      arch(); c.lineWidth = 1.8 * u; c.strokeStyle = '#2b425a'; c.stroke(); c.lineWidth = 0.35 * u; c.strokeStyle = 'rgba(170,210,240,0.28)'; c.stroke();
    }
  },
  far(c, S) {
    const { W, H, u, R } = S;
    // round stone pillars, lit on their left
    for (const fx of S.port ? [0, 1] : [0, 0.19, 0.81, 1]) {
      const x = fx * W, pw = (S.port ? 5 : 5.5) * u;
      rect(c, x - pw, 0, pw * 2, H, grad(c, x - pw, 0, x + pw, 0, [[0, '#46647e'], [0.3, '#2c445c'], [1, '#0e1824']]));
      for (let y = 5 * u; y < H; y += 12 * u) { rect(c, x - pw, y, pw * 2, 0.45 * u, 'rgba(0,0,0,0.4)'); rect(c, x - pw, y + 0.45 * u, pw * 2, 0.3 * u, 'rgba(180,215,240,0.1)'); }
      for (const cy of [H * 0.085, S.gy - 5 * u]) { rect(c, x - pw * 1.35, cy, pw * 2.7, 2.4 * u, grad(c, x - pw * 1.35, 0, x + pw * 1.35, 0, [[0, '#5a7a94'], [0.3, '#34506a'], [1, '#132030']])); rect(c, x - pw * 1.35, cy, pw * 2.7, 0.4 * u, 'rgba(200,225,245,0.25)'); }
    }
    // wall torches with a pool of warm light
    S.torch = (S.port ? [[0.31, 0.2], [0.69, 0.2]] : [[0.19, 0.3], [0.81, 0.3]]).map(([fx, fy]) => [fx * W, fy * H]);
    for (const [x, y] of S.torch) { glow(c, x, y - 3 * u, 46 * u, '#ff9a3a', 0.2); torchStatic(c, x, y, u); }
    for (const x of S.port ? [W * 0.14, W * 0.86] : [W * 0.1, W * 0.9]) banner(c, S, x, S.port ? H * 0.2 : H * 0.47, (S.port ? 10 : 11) * u, (S.port ? 17 : 22) * u, u);
  },
  near(c, S) {
    const { W, H, u, R, gy } = S;
    rect(c, 0, gy - 2 * u, W, H, vg(c, gy - 2 * u, H, [[0, '#2a4256'], [1, '#0a141c']]));
    for (const [x, w, h] of [[W * 0.03, 24, 15], [W * 0.97, 22, 14], [W * 0.8, 10, 6]]) coinPile(c, x, gy + 2 * u, w * u, h * u, R, u);
    chest(c, W * (S.port ? 0.2 : 0.17), gy + 1.5 * u, (S.port ? 6 : 7) * u);
    for (const [x, n] of [[W * 0.9, 5]]) for (let i = 0; i < n; i++) { ell(c, x, gy - 3 * u - i * 1.4 * u, 3.4 * u, 1.2 * u, '#b8801a'); ell(c, x, gy - 3.4 * u - i * 1.4 * u, 3.4 * u, 1.1 * u, '#ffd75a'); }
  },
  front(ctx, t, S) {
    S.tf(ctx, 0.35); const u = S.u;
    for (let i = 0; i < (S.torch || []).length; i++) { const [x, y] = S.torch[i]; flame(ctx, x, y - 1.4 * u, 1.9 * u, t, i * 2.3); }
    // a golden egg with a keyhole on each banner: the vault's crest
    for (const [x, y, fs] of S.banners || []) crestEgg(ctx, x, y, fs);
    ctx.restore();
  },
};
// 20 ----------------------------------------------- Shape Lab (v4): a clockwork inventor's workshop
// Blueprint-blue walls (dark, so brass rings, cream eggs and the clockwork cast read on them), pinned blueprints, warm
// pendant lamps, slow brass wall gears, shelves of jars, a wooden workbench with tools.
function blueprint(c, x, y, w, h, u, R, kind) {
  c.save(); c.translate(x, y); c.rotate(R.r(-0.04, 0.04));
  rect(c, -w / 2 + 0.8 * u, -h / 2 + 0.8 * u, w, h, 'rgba(0,0,0,0.25)');
  rect(c, -w / 2, -h / 2, w, h, '#24507e');
  c.strokeStyle = 'rgba(170,215,255,0.16)'; c.lineWidth = 0.25 * u;
  for (let gx = -w / 2 + 2 * u; gx < w / 2; gx += 2.4 * u) { c.beginPath(); c.moveTo(gx, -h / 2); c.lineTo(gx, h / 2); c.stroke(); }
  for (let gy = -h / 2 + 2 * u; gy < h / 2; gy += 2.4 * u) { c.beginPath(); c.moveTo(-w / 2, gy); c.lineTo(w / 2, gy); c.stroke(); }
  c.strokeStyle = 'rgba(205,232,255,0.6)'; c.lineWidth = 0.35 * u;
  const m = Math.min(w, h);
  if (kind === 0) { // a cog
    c.beginPath(); for (let i = 0; i < 20; i++) { const a0 = i / 20 * TAU, rr = i % 2 ? m * 0.28 : m * 0.34; c.lineTo(Math.cos(a0) * rr, Math.sin(a0) * rr); } c.closePath(); c.stroke();
    c.beginPath(); c.arc(0, 0, m * 0.1, 0, TAU); c.stroke();
  } else if (kind === 1) { // an egg with dimension marks
    c.beginPath(); for (let i = 0; i <= 30; i++) { const a = i / 30 * TAU, s2 = Math.sin(a); c.lineTo(m * 0.22 * Math.cos(a) * (1 + 0.13 * s2), m * 0.3 * s2); } c.closePath(); c.stroke();
    c.beginPath(); c.moveTo(-m * 0.34, -m * 0.3); c.lineTo(-m * 0.34, m * 0.3); c.moveTo(-m * 0.38, -m * 0.3); c.lineTo(-m * 0.3, -m * 0.3); c.moveTo(-m * 0.38, m * 0.3); c.lineTo(-m * 0.3, m * 0.3); c.stroke();
  } else { // a square vault plan
    c.beginPath(); c.roundRect(-m * 0.32, -m * 0.32, m * 0.64, m * 0.64, m * 0.1); c.stroke();
    c.beginPath(); c.roundRect(-m * 0.18, -m * 0.18, m * 0.36, m * 0.36, m * 0.06); c.stroke();
    c.beginPath(); c.moveTo(0, -m * 0.4); c.lineTo(0, m * 0.4); c.moveTo(-m * 0.4, 0); c.lineTo(m * 0.4, 0); c.setLineDash([0.8 * u, 0.6 * u]); c.stroke(); c.setLineDash([]);
  }
  circle(c, -w / 2 + 1.2 * u, -h / 2 + 1.2 * u, 0.6 * u, '#c9963e'); circle(c, w / 2 - 1.2 * u, -h / 2 + 1.2 * u, 0.6 * u, '#c9963e');
  c.restore();
}
function jar(c, x, y, w, h, col, u) {
  rrect(c, x - w / 2, y - h, w, h, 1 * u, '#1a2a3a'); rrect(c, x - w / 2 + 0.6 * u, y - h * 0.62, w - 1.2 * u, h * 0.58, 0.8 * u, col);
  rect(c, x - w / 2 - 0.3 * u, y - h - 0.8 * u, w + 0.6 * u, 1.2 * u, '#7a5420'); rect(c, x - w / 2 + 0.8 * u, y - h + 0.8 * u, 0.6 * u, h * 0.5, 'rgba(255,255,255,0.18)');
}
ART.lab = {
  veil: ['#1d4474', 0.4], punch: 0.7,
  atmo: { key: ['#ffe2b0', 0.16], shadow: ['#040a18', 0.32], shafts: ['#ffe2b0', 0.1, 0.1, 0.95, 0.55, 5] },
  frame: { kit: 'lab', cols: ['#3a1c0c', '#8a4a26', '#e09a62'], books: ['#8a3a3a', '#3a6a8a', '#c9963e', '#4a7a4a'] },
  variants: [null, 'cool', 'jade', 'warm', 'deep'],
  dust: '#ffd59a',
  prep(S) {
    const { u, dpr } = S, b = ['#9a7434', '#5a4220', '#c9a052'];
    S.gears = [[0.08, 0.2, 16, 14, 0.04], [0.92, 0.36, 13, 12, -0.055], [0.8, 0.14, 7, 9, 0.09], [0.2, 0.52, 9, 10, -0.07]].map(([x, y, r, n, w]) => ({ x, y, w, sp: gearSprite(dpr, r * u, n, ...b) }));
  },
  sky(c, S) {
    const { W, H, u, R, gy } = S;
    rect(c, 0, 0, W, H, vg(c, 0, H, [[0, '#12284a'], [0.5, '#1f4a7c'], [0.85, '#1c3c62'], [1, '#2a2420']]));
    const wx = W * (S.port ? 0.2 : 0.13), wy = H * (S.port ? 0.2 : 0.3), wr = (S.port ? 13 : 17) * u;
    glow(c, wx, wy, Math.max(W, H) * 0.7, '#5a9ae0', 0.3);
    // wall panels with a faint blueprint grid
    c.strokeStyle = 'rgba(150,200,245,0.09)'; c.lineWidth = 0.3 * u;
    for (let x = 0; x < W; x += 6 * u) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, gy); c.stroke(); }
    for (let y = 0; y < gy; y += 6 * u) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
    for (let x = 0; x < W; x += 30 * u) { rect(c, x, 0, 0.8 * u, gy, 'rgba(0,0,0,0.2)'); rect(c, x + 0.8 * u, 0, 0.3 * u, gy, 'rgba(160,210,255,0.08)'); }
    // the round workshop window, upper left: evening light, the key light of the room
    glow(c, wx, wy, wr * 3, '#ffc98a', 0.3);
    circle(c, wx, wy, wr * 1.16, '#2a1a10'); circle(c, wx, wy, wr * 1.1, '#8a5a30'); circle(c, wx - wr * 0.03, wy - wr * 0.03, wr * 1.04, '#b8834a'); circle(c, wx, wy, wr * 0.95, '#3a2414');
    c.save(); c.beginPath(); c.arc(wx, wy, wr * 0.9, 0, TAU); c.clip();
    rect(c, wx - wr, wy - wr, wr * 2, wr * 2, vg(c, wy - wr, wy + wr, [[0, '#6a78c8'], [0.5, '#f0a078'], [0.8, '#ffd9a0'], [1, '#ffe9c0']]));
    circle(c, wx - wr * 0.25, wy + wr * 0.28, wr * 0.26, '#fff6dc'); glow(c, wx - wr * 0.25, wy + wr * 0.28, wr * 0.9, '#fff0c0', 0.6);
    for (let i = 0; i < 6; i++) { const bx = wx - wr + i * wr * 0.4, bh = wr * (0.25 + 0.2 * Math.sin(i * 2.3 + 1)); rect(c, bx, wy + wr - bh, wr * 0.36, bh, '#5a3a5a'); poly(c, [bx, wy + wr - bh, bx + wr * 0.18, wy + wr - bh - wr * 0.14, bx + wr * 0.36, wy + wr - bh], '#5a3a5a'); }
    c.restore();
    c.strokeStyle = '#4a2e18'; c.lineWidth = wr * 0.09; c.beginPath(); c.moveTo(wx - wr * 0.92, wy); c.lineTo(wx + wr * 0.92, wy); c.moveTo(wx, wy - wr * 0.92); c.lineTo(wx, wy + wr * 0.92); c.stroke(); c.beginPath(); c.arc(wx, wy, wr * 0.45, 0, TAU); c.stroke();
    c.strokeStyle = 'rgba(255,225,170,0.6)'; c.lineWidth = wr * 0.03; c.beginPath(); c.arc(wx, wy, wr * 1.07, Math.PI * 0.85, Math.PI * 1.6); c.stroke();
  },
  back(ctx, t, S) { S.tf(ctx, 0.15); ctx.globalAlpha = 0.5; for (const g of S.gears) spin(ctx, g.sp, g.x * S.W, g.y * S.H, t * g.w); ctx.globalAlpha = 1; ctx.restore(); },
  far(c, S) {
    const { W, H, u, R, gy, port } = S;
    // blueprints pinned along the walls, out at the sides of the vault
    const bw = (port ? 15 : 17) * u, bh = (port ? 11 : 12) * u;
    for (const [fx, fy, k] of [[0.9, 0.12, 1], [0.08, 0.72, 2], [0.93, 0.66, 0]]) blueprint(c, fx * W, fy * H, bw, bh, u, R, k);
    // copper pipes along the top with a valve wheel
    for (const y of [3 * u, 6.5 * u]) { rect(c, 0, y, W, 1.6 * u, '#7a4424'); rect(c, 0, y + 0.3 * u, W, 0.4 * u, '#c47a48'); }
    for (const x of [W * 0.3, W * 0.72]) { circle(c, x, 7.3 * u, 2.1 * u, '#5a2e16'); circle(c, x, 7.3 * u, 1.5 * u, '#b8873a'); circle(c, x, 7.3 * u, 0.6 * u, '#5a2e16'); }
    // shelves of jars low on both sides
    for (const [x0, x1] of [[0, W * 0.2], [W * 0.8, W]]) {
      const sy = gy - 16 * u;
      rect(c, x0, sy, x1 - x0, 1.4 * u, '#5a3a20'); rect(c, x0, sy, x1 - x0, 0.4 * u, '#8a5a34');
      for (let x = x0 + 2 * u; x < x1 - 2 * u; x += R.r(3.4, 5) * u) jar(c, x, sy, R.r(2.2, 3) * u, R.r(3.4, 5) * u, R.pick(['#3fa88a', '#d9883a', '#8a5ac9']), u);
    }
    // warm pendant lamps: a cord, a brass shade, a glow
    S.lamps = [];
    for (const fx of port ? [0.22, 0.78] : [0.18, 0.5, 0.82]) {
      const x = fx * W, y = (port ? 15 : 13) * u;
      line(c, x, 0, x, y - 2 * u, '#140c08', 0.5 * u);
      glow(c, x, y + 2 * u, 26 * u, '#ffb45a', 0.22);
      poly(c, [x - 4 * u, y + 1 * u, x - 1.4 * u, y - 2.4 * u, x + 1.4 * u, y - 2.4 * u, x + 4 * u, y + 1 * u], '#b8873a');
      poly(c, [x - 4 * u, y + 1 * u, x - 1.4 * u, y - 2.4 * u, x - 0.6 * u, y - 2.4 * u, x - 2.4 * u, y + 1 * u], '#e8c070');
      ell(c, x, y + 1.3 * u, 2.2 * u, 0.9 * u, '#ffe8b0');
      S.lamps.push([x, y + 2 * u]);
    }
  },
  near(c, S) {
    const { W, H, u, R, gy } = S;
    // the workbench
    rect(c, 0, gy - 2 * u, W, H, vg(c, gy - 2 * u, H, [[0, '#7a4e2a'], [0.25, '#5a3820'], [1, '#2a1a10']]));
    rect(c, 0, gy - 2 * u, W, 0.8 * u, '#a8744a');
    for (let x = R.r(0, 10) * u; x < W; x += R.r(14, 24) * u) rect(c, x, gy - 1.2 * u, 0.4 * u, H, 'rgba(30,16,8,0.5)');
    // tools on the bench, kept to the sides: a vise, a wrench, loose cogs
    const vx = W * 0.07;
    rect(c, vx - 4 * u, gy - 7 * u, 8 * u, 5 * u, '#4a5462'); rect(c, vx - 4 * u, gy - 7 * u, 8 * u, 1 * u, '#7a8796'); rect(c, vx - 0.5 * u, gy - 10 * u, 1 * u, 3 * u, '#2a3038'); line(c, vx - 3 * u, gy - 10 * u, vx + 3 * u, gy - 10 * u, '#2a3038', 0.8 * u);
    const wx = W * 0.9;
    c.save(); c.translate(wx, gy - 3 * u); c.rotate(-0.3); rect(c, -6 * u, -0.7 * u, 10 * u, 1.4 * u, '#8a96a6'); circle(c, 5 * u, 0, 2.2 * u, '#8a96a6'); circle(c, 5.8 * u, -0.4 * u, 1.1 * u, '#5a3820'); c.restore();
    for (const [x, r] of [[W * 0.2, 2.4], [W * 0.78, 2], [W * 0.83, 1.4]]) { const sp = gearSprite(S.dpr, r * u, 9, '#b8873a', '#6e4c1c', '#ecc673'); c.drawImage(sp.cv, x - sp.w / 2, gy - 2.6 * u - sp.h / 2, sp.w, sp.h); }
  },
  front(ctx, t, S) {
    // the lamps breathe a little
    S.tf(ctx, 0.4);
    for (const [x, y] of S.lamps || []) { const a = 0.06 + 0.03 * Math.sin(t * 1.7 + x); const g = ctx.createRadialGradient(x, y, 0, x, y, 18 * S.u); g.addColorStop(0, `rgba(255,200,120,${a})`); g.addColorStop(1, 'rgba(255,200,120,0)'); ctx.fillStyle = g; ctx.fillRect(x - 18 * S.u, y - 18 * S.u, 36 * S.u, 36 * S.u); }
    ctx.restore();
  },
};
function crestEgg(ctx, x, y, s) {
  const h = s * 0.9, w = h * 0.74;
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  for (let i = 0; i <= 24; i++) { const a = (i / 24) * TAU, sn = Math.sin(a); ctx.lineTo((w / 2) * Math.cos(a) * (1 + 0.13 * sn), (h / 2) * sn); }
  ctx.closePath();
  ctx.fillStyle = '#ffd75a'; ctx.fill();
  ctx.lineWidth = Math.max(1, s * 0.07); ctx.strokeStyle = '#5a2e0e'; ctx.stroke();
  ctx.fillStyle = '#d9a12c'; ctx.beginPath(); ctx.ellipse(w * 0.14, h * 0.12, w * 0.26, h * 0.26, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#3a1a08';
  ctx.beginPath(); ctx.arc(0, -h * 0.06, w * 0.14, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-w * 0.07, -h * 0.02); ctx.lineTo(w * 0.07, -h * 0.02); ctx.lineTo(w * 0.1, h * 0.24); ctx.lineTo(-w * 0.1, h * 0.24); ctx.closePath(); ctx.fill();
  ctx.restore();
}
function banner(c, S, x, y, w, h, u) {
  line(c, x - w * 0.6, y, x + w * 0.6, y, '#c8963e', 0.8 * u);
  poly(c, [x - w / 2, y, x + w / 2, y, x + w / 2, y + h, x, y + h - w * 0.35, x - w / 2, y + h], '#e86a1a');
  poly(c, [x - w / 2, y, x - w * 0.3, y, x - w * 0.3, y + h - w * 0.24, x - w / 2, y + h], '#ff8a34');
  rect(c, x - w / 2, y + 1 * u, w, 0.6 * u, '#ffd27a'); rect(c, x - w / 2, y + h * 0.82 - 1 * u, w, 0.4 * u, 'rgba(255,210,122,0.6)');
  // the crest on the cloth is drawn in front() (the cached layer sits under the dark vignette), so remember where
  (S.banners || (S.banners = [])).push([x, y + h * 0.43, Math.min(w * 0.8, h * 0.62)]);
}

// 21 ----------------------------------------------- Gator Bayou (dusk swamp: cypress, Spanish moss, lily pads, murky water)
function cypress(c, x, base, h, w, col, moss, R, u) {
  poly(c, [x - w * 0.9, base, x - w * 0.3, base - h * 0.22, x - w * 0.2, base - h * 0.85, x + w * 0.2, base - h * 0.85, x + w * 0.3, base - h * 0.22, x + w * 0.9, base], col);
  for (let k = 0; k < 3; k++) { const kx = x + R.r(-2.4, 2.4) * w, kh = R.r(0.5, 1) * w; poly(c, [kx - kh * 0.3, base, kx, base - kh, kx + kh * 0.3, base], col); }
  const top = base - h, cl = [];
  for (let i = 0; i < 6; i++) cl.push([x + R.r(-1.6, 1.6) * w, top + R.r(-0.25, 0.35) * w, R.r(1.1, 1.9) * w, R.r(0.35, 0.6) * w]);
  for (const [cx, cy, rx, ry] of cl) ell(c, cx, cy, rx, ry, col);
  c.strokeStyle = moss; c.lineCap = 'round'; c.lineWidth = Math.max(0.6, 0.35 * u);
  for (let i = 0; i < 5; i++) { const [cx, cy, rx] = R.pick(cl), sx = cx + R.r(-0.8, 0.8) * rx, L = R.r(0.2, 0.45) * h * 0.45, sw = R.r(-0.6, 0.6) * u; c.beginPath(); c.moveTo(sx, cy); c.quadraticCurveTo(sx + sw, cy + L * 0.6, sx + sw * 0.4, cy + L); c.stroke(); }
}
function lily(c, x, y, r, pad, padLo, flower) {
  c.beginPath(); c.ellipse(x, y, r, r * 0.34, 0, 0.35, TAU - 0.05); c.lineTo(x, y); c.closePath(); c.fillStyle = pad; c.fill();
  c.beginPath(); c.ellipse(x, y + r * 0.08, r * 0.8, r * 0.18, 0, 0, Math.PI); c.fillStyle = padLo; c.fill();
  c.lineWidth = Math.max(0.6, r * 0.08); c.strokeStyle = '#12241a'; c.beginPath(); c.ellipse(x, y, r, r * 0.34, 0, 0.35, TAU - 0.05); c.lineTo(x, y); c.closePath(); c.stroke();
  if (flower) { for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i - 2) * 0.5; ell(c, x - r * 0.3 + Math.cos(a) * r * 0.16, y - r * 0.22 + Math.sin(a) * r * 0.2, r * 0.12, r * 0.24, i % 2 ? '#d94a80' : '#ff8ab4', a + Math.PI / 2); } circle(c, x - r * 0.3, y - r * 0.24, r * 0.08, '#ffd23a'); }
}
ART.bayou = {
  atmo: { haze: ['#f09a6a', 0.3], bloom: ['#ffb070', 0.3, 12], key: ['#ffc080', 0.2], shadow: ['#0a0818', 0.32] },
  frame: { kit: 'swamp', branch: '#120e0c', moss: ['#3e5246', '#56684e', '#2c3c34'], reed: ['#22381c', '#35552a', '#4a6a32'], cat: '#4a2e18', tone: ['#0c0a14', 0.15] },
  stage: { top: '#5f8a3e', soil: '#3a3220', tufts: ['#3a5a2a', '#56783a', '#7a9a4a'], stone: '#8a8a6a' },
  variants: [null, 'golden', 'moon', 'dawn', 'dusk'],
  veil: ['#1c2230', 0.34],
  leaves: ['#4f7a3a', '#6a8a4a', '#8a7a3a'],
  prep(S) { const { W, H, u, R } = S; S.rip = Array.from({ length: S.port ? 9 : 14 }, () => ({ x: R(), y: R.r(0.02, 0.9), w: R.r(4, 10) * u, p: R() * TAU, v: R.r(0.5, 1.2) })); },
  sky(c, S) {
    const { W, H, u, R, hz } = S;
    rect(c, 0, 0, W, H, vg(c, 0, hz, [[0, '#1e1638'], [0.45, '#4a2a5a'], [0.78, '#b0506a'], [1, '#f09a52']]));
    stars(c, W, H, 26, R, hz * 0.35, '#f4e8ff');
    glow(c, W * 0.27, hz - 2 * u, 34 * u, '#ffb060', 0.5);
    c.beginPath(); c.arc(W * 0.27, hz, 9 * u, Math.PI, TAU); c.fillStyle = '#ffd08a'; c.fill();
    for (let i = 0; i < 6; i++) { const y = R.r(0.35, 0.85) * hz, x = R() * W; ell(c, x, y, R.r(14, 30) * u, R.r(1, 2.2) * u, rgba('#2a1a3a', 0.45)); ell(c, x + 2 * u, y + 1 * u, R.r(10, 20) * u, 0.7 * u, rgba('#ff9a7a', 0.25)); }
  },
  far(c, S) {
    const { W, H, u, R, hz } = S;
    for (let x = -4 * u; x < W + 8 * u; x += R.r(6, 11) * u) cypress(c, x, hz + 1 * u, R.r(16, 26) * u, R.r(1.4, 2.2) * u, '#2c1e3e', '#4a3a58', R, u);
    for (let x = -4 * u; x < W + 8 * u; x += R.r(9, 15) * u) cypress(c, x, hz + 3 * u, R.r(22, 34) * u, R.r(1.8, 2.8) * u, '#1e1a2c', '#3e4a46', R, u);
    // the murky water: green-brown, lit by the sunset in a broken streak under the sun
    rect(c, 0, hz + 2 * u, W, H, vg(c, hz, H, [[0, '#3f5a44'], [0.4, '#2a4232'], [1, '#18281e']]));
    for (let i = 0; i < 12; i++) { const y = hz + 3 * u + Math.pow(R(), 2.2) * (S.gy - hz) * 0.6, w = R.r(3, 9) * u; rect(c, W * 0.27 + R.r(-1, 1) * 5 * u - w / 2, y, w, 0.45 * u, rgba('#ffb070', R.r(0.18, 0.4))); }
    for (let i = 0; i < 10; i++) { const x = R() * W, y = lerp(hz + 4 * u, S.gy - 4 * u, R()); lily(c, x, y, R.r(1.6, 3) * u * (0.7 + (y - hz) / (S.gy - hz)), '#3d7a36', '#2a5a2a', R() < 0.3); }
  },
  mid(ctx, t, S) {
    S.tf(ctx, 0.5);
    const u = S.u, hz = S.hz;
    ctx.strokeStyle = 'rgba(190,220,190,0.22)'; ctx.lineWidth = Math.max(1, 0.4 * u); ctx.lineCap = 'round';
    for (const r of S.rip) { const y = lerp(hz + 3 * u, S.gy, r.y), x = wrap(r.x * S.W + Math.sin(t * 0.3 * r.v + r.p) * 6 * u, S.W), w = r.w * (0.8 + 0.2 * Math.sin(t * r.v + r.p)); ctx.beginPath(); ctx.moveTo(x - w / 2, y); ctx.quadraticCurveTo(x, y - 0.6 * u, x + w / 2, y); ctx.stroke(); }
    ctx.restore();
  },
  near(c, S) {
    const { W, H, u, R, gy } = S;
    // big cypress trunks framing the edges, with knees and hanging moss
    for (const [x, w, sd] of [[W * 0.02, 7, 1], [W * 0.98, 6, -1]]) {
      poly(c, [x - w * 2.2 * u, gy + 3 * u, x - w * 0.7 * u, gy - 18 * u, x - w * 0.5 * u, -2, x + w * 0.5 * u, -2, x + w * 0.7 * u, gy - 18 * u, x + w * 2.2 * u, gy + 3 * u], '#1a1410');
      poly(c, [x - w * 2.2 * u * sd, gy + 3 * u, x - w * 0.7 * u * sd, gy - 18 * u, x - w * 0.5 * u * sd, -2, x - w * 0.2 * u * sd, -2, x - w * 0.3 * u * sd, gy - 18 * u, x - w * 1.2 * u * sd, gy + 3 * u], '#2a2018');
      for (let k = 0; k < 3; k++) { const kx = x + sd * (w * 2.6 + k * 4) * u, kh = (5 - k) * u; poly(c, [kx - kh * 0.4, gy + 3 * u, kx, gy + 3 * u - kh, kx + kh * 0.4, gy + 3 * u], '#1a1410'); }
    }
    c.strokeStyle = '#46564a'; c.lineCap = 'round';
    for (const [x0, sd] of [[0, 1], [W, -1]]) for (let i = 0; i < 9; i++) { const sx = x0 + sd * R.r(0, 16) * u, L = R.r(8, 26) * u; c.lineWidth = R.r(0.5, 1.1) * u; c.beginPath(); c.moveTo(sx, -1); for (let k = 1; k <= 8; k++) c.lineTo(sx + (k % 2 ? 0.8 : -0.8) * u, (L * k) / 8); c.stroke(); }
    // reeds and cattails along the bank
    for (let i = 0; i < (S.port ? 14 : 22); i++) {
      const x = R() * W, h = R.r(6, 13) * u, b = gy + 2 * u, lean = R.r(-0.15, 0.15);
      c.strokeStyle = R() < 0.5 ? '#3a5a2a' : '#4a6a32'; c.lineWidth = Math.max(0.8, 0.5 * u); c.beginPath(); c.moveTo(x, b); c.quadraticCurveTo(x + lean * h * 0.5, b - h * 0.6, x + lean * h, b - h); c.stroke();
      if (R() < 0.45) ell(c, x + lean * h * 0.9, b - h * 0.88, 0.7 * u, 1.9 * u, '#5a3a1e', lean);
    }
    for (let i = 0; i < 6; i++) lily(c, R() * W, gy - R.r(-1, 3) * u, R.r(3, 4.5) * u, '#4a8a3a', '#2f6a2a', R() < 0.5);
  },
};

Object.assign(ART, FARM_ART); // the Farm's landmark scenes paint in src/render/farmscene.js

// ---------------------------------------------------------------- theme table
const P = (skyTop, skyBottom, text, plate, accent, ring, thorn, nestStraw, ground, groundTop) => ({ skyTop, skyBottom, text, plate, accent, ring, thorn, nestStraw, ground, groundTop });
const RING = {
  wood: { base: '#b9854e', light: '#e2b57d', dark: '#76492a' },
  darkwood: { base: '#8a5a34', light: '#b8834f', dark: '#4e2f1a' },
  stone: { base: '#8f8a83', light: '#bdb7ad', dark: '#5c5853' },
  sandstone: { base: '#c9965a', light: '#ebc189', dark: '#8a5f33' },
  ice: { base: '#8fcbea', light: '#dff4ff', dark: '#4f8fb6' },
  mushroom: { base: '#c2508f', light: '#f08cc0', dark: '#7a2c5a' },
  glass: { base: '#5ec9c4', light: '#c4fff8', dark: '#2f7a8a' },
  metal: { base: '#8f99a5', light: '#d0d8e0', dark: '#545d68' },
  brass: { base: '#b8873a', light: '#ecc673', dark: '#6e4c1c' },
  coral: { base: '#ec6f61', light: '#ffae9c', dark: '#a2413a' },
  vine: { base: '#4f8a3a', light: '#8cc463', dark: '#2a5222' },
  cloud: { base: '#aab3c6', light: '#e8edf6', dark: '#6b7489' },
  obsidian: { base: '#3b3443', light: '#72667e', dark: '#19151d' },
  bone: { base: '#cfc4ab', light: '#f3ead7', dark: '#8f8268' },
  gold: { base: '#d6a12c', light: '#ffdc72', dark: '#8a6114' },
  tech: { base: '#4b6670', light: '#8fb2bb', dark: '#253740' },
};
export const THEMES = [
  { id: 'farm', name: 'Sunny Farm', palette: P('#3f9fe6', '#dff3fb', '#ffffff', 'rgba(24,58,92,0.55)', '#ffcf3a', RING.wood, '#4a3426', '#e7bf63', '#6b4a2b', '#5cb43c'), material: 'wood', ground: 'grass', ambient: 'pollen', music: { tune: 'strut' } },
  { id: 'barn', name: 'Hay Barn', palette: P('#3c2416', '#6b4126', '#fff4e0', 'rgba(36,18,8,0.6)', '#ffb54d', RING.wood, '#3a2a1e', '#e9c46a', '#5e3d1f', '#d9b04f'), material: 'wood', ground: 'dirt', ambient: 'dust', music: { tune: 'barn' } },
  { id: 'orchard', name: 'Apple Orchard', palette: P('#5aa5dc', '#fbe1aa', '#ffffff', 'rgba(52,62,30,0.55)', '#ff5a44', RING.wood, '#4a2f20', '#e2b862', '#6a4a2c', '#6fb443'), material: 'wood', ground: 'grass', ambient: 'leaves', music: { tune: 'orchard' } },
  { id: 'pumpkin', name: 'Pumpkin Patch', palette: P('#3a2a5e', '#ffc35c', '#fff1de', 'rgba(42,18,36,0.6)', '#ff8a2a', RING.darkwood, '#2a1a12', '#d9a24e', '#3a2a1e', '#5a4a2a'), material: 'wood', ground: 'dirt', ambient: 'leaves', music: { tune: 'pumpkin' } },
  { id: 'bramble', name: 'Bramble Woods', palette: P('#9ac97e', '#1d3c28', '#f2ffe6', 'rgba(10,30,16,0.6)', '#b8e05a', RING.vine, '#5a3c2e', '#c8a456', '#3a2a1c', '#2f6a30'), material: 'vine', ground: 'dirt', ambient: 'leaves', music: { tune: 'bramble' } },
  { id: 'mushroom', name: 'Mushroom Glade', palette: P('#0d0b2a', '#2d5a73', '#f4ecff', 'rgba(12,8,36,0.6)', '#ff6fb5', RING.mushroom, '#3b2d5a', '#c9a35e', '#1c1a33', '#2c3f6e'), material: 'mushroom', ground: 'grass', ambient: 'fireflies', music: { tune: 'mushroom' } },
  { id: 'crystal', name: 'Crystal Cave', palette: P('#120a26', '#2a1a4e', '#eefcff', 'rgba(14,6,30,0.62)', '#3ee6d6', RING.glass, '#6b33b0', '#c9a35e', '#24173f', '#4a3480'), material: 'glass', ground: 'stone', ambient: 'sparkles', music: { tune: 'crystal' } },
  { id: 'frozen', name: 'Frozen Lake', palette: P('#7fb6e3', '#eef8fc', '#ffffff', 'rgba(26,56,92,0.55)', '#7fe0ff', RING.ice, '#2f5266', '#d8b56a', '#86bcd9', '#e9f6fc'), material: 'ice', ground: 'ice', ambient: 'snow', music: { tune: 'frozen' } },
  { id: 'blizzard', name: 'Pine Blizzard', palette: P('#5b6c86', '#b8c4d2', '#ffffff', 'rgba(26,36,52,0.6)', '#9fd0ff', RING.stone, '#2c3440', '#cfae6a', '#8a9ab0', '#f2f5f9'), material: 'stone', ground: 'snow', ambient: 'blizzard', music: { tune: 'blizzard' } },
  { id: 'dunes', name: 'Desert Dunes', palette: P('#2f86c9', '#ffd98e', '#ffffff', 'rgba(92,44,18,0.55)', '#ffb02e', RING.sandstone, '#5a3a20', '#e0b45a', '#c8783a', '#f2b96a'), material: 'stone', ground: 'sand', ambient: 'sand', music: { tune: 'dunes' } },
  { id: 'tomb', name: 'Pyramid Tomb', palette: P('#2c1a0e', '#4e321b', '#fff1d6', 'rgba(30,16,6,0.62)', '#ffc23a', RING.sandstone, '#2a180a', '#d9b25a', '#4a3018', '#8a6a3a'), material: 'stone', ground: 'stone', ambient: 'dust', music: { tune: 'tomb' } },
  { id: 'jungle', name: 'Jungle Ruins', palette: P('#c9e3a0', '#1d4a30', '#f2ffe8', 'rgba(8,34,18,0.6)', '#ffd23f', RING.vine, '#2a3a1a', '#cfa957', '#3a2a18', '#3f8a38'), material: 'vine', ground: 'grass', ambient: 'leaves', music: { tune: 'jungle' } },
  { id: 'reef', name: 'Coral Reef', palette: P('#3fd0e0', '#0a3f6e', '#ffffff', 'rgba(4,36,66,0.58)', '#ff7a5a', RING.coral, '#3a1a3a', '#d9c07a', '#a88e5e', '#e0cc9a'), material: 'coral', ground: 'sand', ambient: 'bubbles', music: { tune: 'reef' } },
  { id: 'cove', name: 'Pirate Cove', palette: P('#070f2a', '#3a5a92', '#fff6dc', 'rgba(6,12,34,0.62)', '#ffd27a', RING.darkwood, '#1a1424', '#c9a35e', '#4a4a6a', '#8a8aa8'), material: 'wood', ground: 'sand', ambient: 'fog', music: { tune: 'cove' } },
  { id: 'storm', name: 'Storm Peaks', palette: P('#14172a', '#4c5578', '#ffffff', 'rgba(12,14,28,0.6)', '#ffe14d', RING.cloud, '#2a2e44', '#cfae6a', '#8a93b4', '#e6eaf4'), material: 'cloud', ground: 'cloud', ambient: 'rain', music: { tune: 'storm' } },
  { id: 'clock', name: 'Clocktower', palette: P('#231d44', '#f6b064', '#fff2dc', 'rgba(26,16,36,0.6)', '#ffc46a', RING.brass, '#2a1c10', '#d9b25a', '#3a2e3a', '#6a5a66'), material: 'metal', ground: 'stone', ambient: 'dust', music: { tune: 'clock' } },
  { id: 'haunted', name: 'Haunted Graveyard', palette: P('#120a26', '#6a4a8a', '#f4ecff', 'rgba(16,8,30,0.62)', '#b8ff6a', RING.bone, '#1a1028', '#b8a070', '#2a1c3a', '#4a3a5a'), material: 'bone', ground: 'dirt', ambient: 'fog', music: { tune: 'haunted' } },
  { id: 'volcano', name: 'Volcano', palette: P('#0c0a0c', '#5a3a2c', '#fff0e0', 'rgba(24,4,2,0.62)', '#ff7a1a', RING.obsidian, '#ff5a1a', '#c9984e', '#5a0e0c', '#ff7a1a'), material: 'obsidian', ground: 'lava', ambient: 'embers', music: { tune: 'volcano' } },
  { id: 'dragon', name: "Dragon's Lair", palette: P('#0b090b', '#33231b', '#fff2d6', 'rgba(20,10,4,0.62)', '#ffd75a', RING.gold, '#1e120c', '#c9984e', '#6a4416', '#ffd75a'), material: 'gold', ground: 'gold', ambient: 'embers', music: { tune: 'dragon' } },
  { id: 'vault', name: "The Thieves' Vault", palette: P('#0a1a22', '#12303a', '#f2fdff', 'rgba(4,14,18,0.62)', '#ff9a3a', RING.tech, '#ff8a2a', '#d9b25a', '#1f3a42', '#4f8a94'), material: 'metal', ground: 'stone', ambient: 'sparkles', music: { tune: 'vault' } },
  { id: 'lab', name: 'Shape Lab', palette: P('#0d1a2e', '#22344a', '#fff4e0', 'rgba(8,14,28,0.62)', '#ffb84d', RING.brass, '#2a1c10', '#d9b25a', '#4a2e18', '#a8744a'), material: 'metal', ground: 'wood', ambient: 'dust', music: { tune: 'lab' } },
  { id: 'bayou', name: 'Gator Bayou', palette: P('#1e1638', '#f09a52', '#fff4e6', 'rgba(20,14,30,0.6)', '#ffb04a', RING.darkwood, '#2a1a12', '#d9b25a', '#2e2a1a', '#56783a'), material: 'wood', ground: 'grass', ambient: 'fireflies', music: { tune: 'bayou' } },
  // 2026-11-20: The Farm's five landmarks as level scenes (the places the world map shows), in level order
  { id: 'coop', name: 'Hen House', palette: P('#4aa6e8', '#e4f5fb', '#ffffff', 'rgba(24,58,92,0.55)', '#ffcf3a', RING.wood, '#4a3426', '#e7bf63', '#6b4a2b', '#d9b45a'), material: 'wood', ground: 'dirt', ambient: 'pollen', music: { tune: 'strut', arr: 0 } },
  { id: 'hayfield', name: 'Haystacks', palette: P('#56a6de', '#fbe7b4', '#ffffff', 'rgba(70,46,14,0.55)', '#ffbf3a', RING.wood, '#4a3020', '#e9c46a', '#7a5530', '#d8b25a'), material: 'wood', ground: 'dirt', ambient: 'pollen', music: { tune: 'strut', arr: 1 } },
  { id: 'pond', name: 'Duck Pond', palette: P('#4aa2e2', '#e2f4f8', '#ffffff', 'rgba(20,56,84,0.55)', '#ffcf3a', RING.wood, '#3a3426', '#e2bc62', '#5a4428', '#5cb43c'), material: 'wood', ground: 'grass', ambient: 'pollen', music: { tune: 'strut', arr: 2 } },
  { id: 'windmill', name: 'Windmill', palette: P('#5aa2d8', '#fde2a6', '#ffffff', 'rgba(60,52,24,0.55)', '#ff9a3a', RING.wood, '#4a2f20', '#e2b862', '#6a4a2c', '#78b443'), material: 'wood', ground: 'grass', ambient: 'pollen', music: { tune: 'strut', arr: 3 } },
  { id: 'redbarn', name: 'Big Red Barn', palette: P('#4a3a7a', '#ffc46a', '#fff1de', 'rgba(52,22,30,0.6)', '#ff8a2a', RING.wood, '#2a1a12', '#e0aa52', '#4a3020', '#b8904a'), material: 'wood', ground: 'dirt', ambient: 'dust', music: { tune: 'strut', arr: 4 } },
];

// ---------------------------------------------------------------- the stage (v5): the ground band under the nest
// One designed, non-tiling cross-section per level, painted once into an offscreen canvas (screen width x half a
// screen) and blitted at the ground line. Key light is top-left: lips and stones are lit on their top-left, the
// body falls off to a dark, quiet base so the bottom HUD buttons read. Dressing (tufts, flowers, coins) thins out
// around the nest so the stage under the nest and the hen stays clean.
const STAGE_LIFT = { grass: 7, dirt: 5, sand: 3, snow: 6, ice: 3, stone: 3, lava: 3, cloud: 9, wood: 2, gold: 6, water: 0 };
function wav(R, amp, wl) { const p = [R() * TAU, R() * TAU]; return (x) => amp * (0.65 * Math.sin(x / wl * TAU + p[0]) + 0.35 * Math.sin(x / (wl * 0.37) * TAU + p[1])); }
function strata(c, w, y0, y1, f, fill) { c.beginPath(); c.moveTo(-4, y1 + 2); for (let x = -4; x <= w + 8; x += 6) c.lineTo(x, y0 + f(x)); c.lineTo(w + 8, y1 + 2); c.closePath(); c.fillStyle = fill; c.fill(); }
function blobPath(c, x, y, rx, ry, R, n = 9, j = 0.2) {
  const pts = []; for (let i = 0; i < n; i++) { const a = i / n * TAU, k = 1 + R.r(-j, j); pts.push([x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k]); }
  c.beginPath(); c.moveTo((pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2);
  for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; c.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); }
  c.closePath();
}
// a lit form: light from the top-left, core shadow bottom-right
const formFill = (c, x, y, rx, ry, col, k = 0.32) => grad(c, x - rx * 0.7, y - ry * 0.9, x + rx * 0.6, y + ry * 0.9, [[0, shade(col, k)], [0.45, col], [1, shade(col, -k * 1.3)]]);
function pebble(c, x, y, rx, ry, col, R, k) { blobPath(c, x, y, rx, ry, R, 8, 0.18); c.fillStyle = formFill(c, x, y, rx, ry, col, k); c.fill(); }
function speckle(c, w, y0, y1, n, R, col, a, r = 0.5) { for (let i = 0; i < n; i++) { c.globalAlpha = a * R.r(0.4, 1); circle(c, R() * w, lerp(y0, y1, R()), r * R.r(0.6, 1.4), col); } c.globalAlpha = 1; }
function blade(c, x, y, h, lean, wd, col) { c.beginPath(); c.moveTo(x - wd, y); c.quadraticCurveTo(x - wd * 0.4 + lean * 0.35, y - h * 0.6, x + lean, y - h); c.quadraticCurveTo(x + wd * 0.6 + lean * 0.3, y - h * 0.5, x + wd, y); c.closePath(); c.fillStyle = col; c.fill(); }
function tuft(c, x, y, h, R, cols) { const n = R.i(4, 6); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n - 0.5; blade(c, x + t * h * 0.7, y, h * R.r(0.55, 1), t * h * 0.9 + R.r(-0.1, 0.1) * h, h * 0.085, cols[i % cols.length]); } }
function flower(c, x, y, h, r, col, R, stem = '#3f8a34') {
  const lean = R.r(-0.25, 0.25) * h; c.strokeStyle = stem; c.lineWidth = Math.max(0.8, r * 0.3); c.lineCap = 'round'; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + lean * 0.2, y - h * 0.6, x + lean, y - h); c.stroke();
  const fx = x + lean, fy = y - h; for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + 0.3; ell(c, fx + Math.cos(a) * r * 0.62, fy + Math.sin(a) * r * 0.62, r * 0.55, r * 0.36, col, a); }
  circle(c, fx, fy, r * 0.36, '#ffd23f'); circle(c, fx - r * 0.1, fy - r * 0.1, r * 0.14, 'rgba(255,255,255,0.7)');
}
function slabs(c, w, y, h, R, u, col, wmin, wmax, k = 0.2) { // one course of bevelled blocks
  for (let x = -R.r(0, wmax) * u; x < w;) {
    const bw = R.r(wmin, wmax) * u, b = shade(col, R.r(-0.1, 0.1)), g = 0.35 * u;
    rrect(c, x + g, y + g, bw - 2 * g, h - 2 * g, Math.min(1 * u, h * 0.2), grad(c, x, y, x + bw * 0.3, y + h, [[0, shade(b, k)], [0.5, b], [1, shade(b, -k)]]));
    rect(c, x + g + 0.6 * u, y + g, bw - 2 * g - 1.2 * u, 0.4 * u, rgba('#ffffff', 0.16)); rect(c, x + g + 0.6 * u, y + h - g - 0.5 * u, bw - 2 * g - 1.2 * u, 0.5 * u, rgba('#000000', 0.2));
    if (R() < 0.3) { c.strokeStyle = rgba('#000000', 0.25); c.lineWidth = 0.25 * u; c.beginPath(); let cx2 = x + bw * R.r(0.2, 0.8), cy2 = y + g; c.moveTo(cx2, cy2); for (let i = 0; i < 3; i++) { cx2 += R.r(-1, 1) * u; cy2 += h * 0.25; c.lineTo(cx2, cy2); } c.stroke(); }
    x += bw;
  }
}
function crystalBit(c, x, y, s, cols, R, a0 = 0) { // a small faceted crystal sprouting up
  for (let i = -1; i <= 1; i++) { const a = a0 + i * 0.5 + R.r(-0.1, 0.1), L = s * (i ? R.r(0.5, 0.8) : 1), wd = s * 0.22, tx = x + Math.sin(a) * L, ty = y - Math.cos(a) * L, bx = x + i * s * 0.2;
    poly(c, [bx - wd, y, bx - wd * 0.8 + Math.sin(a) * L * 0.7, y - Math.cos(a) * L * 0.7, tx, ty, bx, y], cols[1]);
    poly(c, [bx + wd, y, bx + wd * 0.8 + Math.sin(a) * L * 0.7, y - Math.cos(a) * L * 0.7, tx, ty, bx, y], cols[0]);
    poly(c, [bx + wd, y, bx + wd * 0.8 + Math.sin(a) * L * 0.7, y - Math.cos(a) * L * 0.7, tx, ty, bx + wd * 0.5, y], cols[2]); }
}
function coinStack(c, x, y, n, u) { for (let i = 0; i < n; i++) { ell(c, x, y - i * 0.9 * u, 2.2 * u, 0.8 * u, '#9a6512'); ell(c, x, y - 0.35 * u - i * 0.9 * u, 2.2 * u, 0.75 * u, i === n - 1 ? '#ffdc72' : '#e0a52a'); } ell(c, x - 0.5 * u, y - 0.5 * u - (n - 1) * 0.9 * u, 1 * u, 0.3 * u, 'rgba(255,250,210,0.8)'); }
function puffRow(c, w, y, R, u, rmin, rmax, lit, body, sh) { // a row of cloud / snow puffs, rim-lit from the top-left
  const L = []; for (let x = -rmax * u; x < w + rmax * u; x += R.r(rmin, rmax) * u * 1.15) L.push([x, R.r(rmin, rmax) * u, R.r(-0.25, 0.25)]);
  for (const [x, r, d] of L) circle(c, x + r * 0.12, y + r * (0.62 + d) + r * 0.1, r, sh);
  for (const [x, r, d] of L) circle(c, x, y + r * (0.62 + d), r, body);
  for (const [x, r, d] of L) { c.save(); c.beginPath(); c.arc(x, y + r * (0.62 + d), r, 0, TAU); c.clip(); circle(c, x - r * 0.28, y + r * (0.62 + d) - r * 0.3, r * 0.82, lit); c.restore(); }
}
// earth in section. 2026-12-10 (mykee on 0.8.28: "the brown soil with stones under the nest does not go with the game ...
// make proper mud, proper stones, dynamism, a bit lower"): a deep crumbly topsoil first (the mud starts lower), then wet
// mud in soft folds with glossy puddle sheens, round river stones half sunk in it (each with its own contact shadow and
// a lit cap), pebble clusters and roots. The sheens and the worms that peek out are LIVE (groundLife), so k.life keeps
// where they are
function soilBody(c, k, y1) {
  const { w, u, y0, H, R, bot, o } = k, warm = mix(bot, '#c08a4a', 0.3), mud = shade(mix(bot, '#3a2414', 0.35), -0.05), sc = o.stone || '#c9b08a';
  const life = k.life || (k.life = { sheen: [], worms: [], y0 });
  const TS = 13; // the topsoil's depth (u): the mud begins under it
  rect(c, 0, y0, w, H - y0, vg(c, y0, y0 + 60 * u, [[0, shade(warm, 0.12)], [TS / 60, warm], [(TS + 6) / 60, mud], [1, shade(mud, -0.45)]]));
  // the topsoil's ragged lower edge, a lit crumb line on it
  const tf = wav(R, 1.4 * u, 26 * u);
  strata(c, w, y0 + TS * u, H, tf, rgba(shade(mud, 0.05), 0.85));
  c.beginPath(); for (let x = -4; x <= w + 8; x += 5) x < 0 ? c.moveTo(x, y0 + TS * u + tf(x)) : c.lineTo(x, y0 + TS * u + tf(x)); c.strokeStyle = rgba(shade(warm, 0.35), 0.45); c.lineWidth = 0.7 * u; c.stroke();
  speckle(c, w, y0 + y1 * u, y0 + TS * u, w / u * 1.6, R, shade(warm, 0.4), 0.45, 0.32 * u); speckle(c, w, y0 + y1 * u, y0 + TS * u, w / u, R, shade(warm, -0.35), 0.4, 0.3 * u);
  for (let i = 0; i < w / u * 0.12; i++) { const x = R() * w, r = R.r(0.5, 1.1) * u; pebble(c, x, y0 + R.r(y1 + 1.5, TS - 1.5) * u, r * 1.3, r, mix(warm, sc, R.r(0.4, 0.7)), R); }
  // the mud: two soft folds, each a darker band with a wet light rim
  for (let i = 0; i < 2; i++) { const f = wav(R, 2.2 * u, R.r(50, 80) * u), yy = y0 + (TS + 11 + i * 13) * u; strata(c, w, yy, H, f, rgba(shade(mud, -0.18 - i * 0.12), 0.7)); c.beginPath(); for (let x = -4; x <= w + 8; x += 5) x < 0 ? c.moveTo(x, yy + f(x)) : c.lineTo(x, yy + f(x)); c.strokeStyle = rgba(shade(mud, 0.55), 0.22); c.lineWidth = 0.6 * u; c.stroke(); }
  // glossy wet patches (their shine moves: groundLife)
  for (let x = R.r(4, 20) * u; x < w; x += R.r(26, 50) * u) { const y = y0 + R.r(TS + 5, TS + 30) * u, rx = R.r(5, 10) * u, ry = rx * R.r(0.22, 0.32); ell(c, x, y, rx, ry, rgba(shade(mud, -0.4), 0.55)); ell(c, x, y - ry * 0.25, rx * 0.86, ry * 0.7, rgba(shade(mud, -0.15), 0.6)); life.sheen.push({ x, y: y - ry * 0.35, rx: rx * 0.7, ry: ry * 0.35, p: R() * TAU }); }
  // stones half sunk in the mud: contact shadow, the stone, the mud lip over its lower half, a lit cap
  const stone = (x, y, r, col) => {
    ell(c, x + r * 0.2, y + r * 0.42, r * 1.25, r * 0.38, 'rgba(0,0,0,0.32)');
    pebble(c, x, y, r * 1.25, r, col, R, 0.42);
    c.save(); c.beginPath(); c.ellipse(x, y + r * 0.62, r * 1.5, r * 0.5, 0, 0, TAU); c.fillStyle = rgba(shade(mud, -0.1), 0.9); c.fill(); c.restore();
    ell(c, x - r * 0.38, y - r * 0.5, r * 0.42, r * 0.2, 'rgba(255,250,235,0.45)', -0.35);
  };
  for (let x = R.r(0, 16) * u; x < w; x += R.r(14, 30) * u) stone(x, y0 + R.r(TS + 9, TS + 20) * u, R.r(1.6, 3) * u, mix(mud, sc, R.r(0.45, 0.75)));
  for (let x = R.r(0, 30) * u; x < w; x += R.r(26, 52) * u) stone(x, y0 + R.r(TS + 26, TS + 40) * u, R.r(3.4, 5.6) * u, mix(mud, sc, R.r(0.3, 0.55)));
  for (let i = 0; i < w / u * 0.05; i++) { const cx = R() * w, cy = y0 + R.r(TS + 6, TS + 36) * u; for (let j = 0; j < 4; j++) { const r = R.r(0.5, 1) * u; pebble(c, cx + R.r(-2.4, 2.4) * u, cy + R.r(-0.8, 0.8) * u, r * 1.3, r, mix(mud, sc, R.r(0.5, 0.8)), R); } }
  speckle(c, w, y0 + TS * u, y0 + 60 * u, w / u * 0.7, R, shade(mud, 0.45), 0.3, 0.28 * u);
  // roots from the topsoil down into the mud
  c.lineCap = 'round';
  for (let i = 0; i < w / u * 0.06; i++) { let x = R() * w, y = y0 + R.r(y1, TS) * u; c.strokeStyle = rgba(shade(warm, 0.3), 0.7); c.lineWidth = R.r(0.3, 0.6) * u; c.beginPath(); c.moveTo(x, y); for (let j = 0, n = R.i(4, 7); j < n; j++) { x += R.r(-1.6, 1.6) * u; y += R.r(1.4, 2.6) * u; c.lineTo(x, y); } c.stroke(); }
  // where worms may peek out: on the topsoil's lower edge, away from the nest (the middle)
  for (let x = R.r(10, 30) * u; x < w; x += R.r(60, 110) * u) if (Math.abs(x / w - 0.5) > 0.16) life.worms.push({ x, y: y0 + TS * u + tf(x), p: R() * 40, d: R() < 0.5 ? -1 : 1 });
}
// the ground's live bits, drawn over its picture each frame: the wet patches' shine slides and breathes, and now and then
// a worm pokes out of the topsoil, wiggles and slips back (Calm and Low graphics: none)
function groundLife(ctx, L, x0, y, t, u) {
  if (!L) return;
  ctx.save();
  for (const q of L.sheen) { const a = 0.18 + 0.16 * Math.sin(t * 0.9 + q.p), dx = Math.sin(t * 0.35 + q.p) * q.rx * 0.35; ctx.globalAlpha = a; ctx.fillStyle = '#fff6e6'; ctx.beginPath(); ctx.ellipse(x0 + q.x + dx, y + q.y, q.rx * 0.55, Math.max(0.5, q.ry), -0.08, 0, TAU); ctx.fill(); }
  ctx.globalAlpha = 1;
  for (const q of L.worms) {
    const ph = (t + q.p) % 9; if (ph > 3) continue; // out for 3 s of every 9
    const k = Math.sin((ph / 3) * Math.PI), len = 5.5 * u * k, bx = x0 + q.x, by = y + q.y;
    if (len < 0.6 * u) continue;
    ctx.strokeStyle = '#d98a8a'; ctx.lineWidth = 1.5 * u; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(bx, by + 0.8 * u);
    for (let j = 1; j <= 6; j++) { const f = j / 6; ctx.lineTo(bx + q.d * Math.sin(f * 3 + t * 5) * 1.2 * u * f, by + 0.8 * u - len * f); }
    ctx.stroke();
    const hx = bx + q.d * Math.sin(3 + t * 5) * 1.2 * u, hy = by + 0.8 * u - len;
    ctx.fillStyle = '#f0a8a0'; ctx.beginPath(); ctx.arc(hx, hy, 0.85 * u, 0, TAU); ctx.fill();
    ctx.fillStyle = '#2a1408'; ctx.beginPath(); ctx.arc(hx + q.d * 0.3 * u, hy - 0.2 * u, 0.22 * u, 0, TAU); ctx.fill();
    ctx.fillStyle = rgba('#3a2414', 0.8); ctx.beginPath(); ctx.ellipse(bx, by + 0.9 * u, 1.8 * u, 0.6 * u, 0, 0, TAU); ctx.fill(); // its hole
  }
  ctx.restore();
}
const STAGE = {
  grass(c, k) {
    const { w, u, y0, H, R, top, bot, o, quiet } = k, turf = 2.6 * u;
    soilBody(c, k, 4.5);
    // roots hanging out of the turf
    c.lineCap = 'round';
    for (let i = 0; i < w / u * 0.1; i++) { let x = R() * w, y = y0 + turf * 0.8; c.strokeStyle = rgba(shade(bot, 0.42), 0.8); c.lineWidth = R.r(0.25, 0.5) * u; c.beginPath(); c.moveTo(x, y); const n = R.i(3, 5); for (let j = 0; j < n; j++) { x += R.r(-1.4, 1.4) * u; y += R.r(1.2, 2.4) * u; c.lineTo(x, y); } c.stroke(); }
    // turf: a thick sod with a scalloped underside and a drop shadow onto the soil
    const sc = wav(R, 0.55 * u, 7 * u), sod = (dy) => { c.beginPath(); c.moveTo(-4, y0); c.lineTo(w + 4, y0); for (let x = w + 4; x >= -4; x -= 3) c.lineTo(x, y0 + turf + dy + sc(x) + Math.abs(Math.sin(x / (3.1 * u))) * 0.9 * u); c.closePath(); };
    sod(0.9 * u); c.fillStyle = rgba(shade(bot, -0.6), 0.45); c.fill();
    sod(0); c.fillStyle = vg(c, y0, y0 + turf + 1.5 * u, [[0, shade(top, 0.18)], [0.45, top], [1, shade(top, -0.38)]]); c.fill();
    rect(c, 0, y0, w, 0.5 * u, rgba(shade(top, 0.55), 0.7));
    const gc = [shade(top, -0.12), top, shade(top, 0.2), shade(top, 0.34)];
    for (let x = -u; x < w + u; x += R.r(0.9, 1.7) * u) blade(c, x, y0 + 0.6 * u, R.r(1.3, 2.6) * u, R.r(-0.8, 0.5) * u, 0.42 * u, gc[R.i(0, 3)]);
    for (let x = R() * 4 * u; x < w; x += R.r(3, 9) * u) { const q = quiet(x); if (R() < 0.25 + 0.75 * q) tuft(c, x, y0 + 0.7 * u, R.r(2.4, 3.6 + 2.6 * q) * u, R, gc); }
    const fl = o.flowers === undefined ? ['#ffffff', '#ffe066', '#ff9ec7'] : o.flowers;
    if (fl) for (let x = R() * 6 * u; x < w; x += R.r(4, 11) * u) if (R() < quiet(x) * 0.8) flower(c, x, y0 + 0.5 * u, R.r(2.4, 5) * u, R.r(0.8, 1.15) * u, R.pick(fl), R, shade(top, -0.25));
  },
  dirt(c, k) {
    const { w, u, y0, H, R, top, bot, o, quiet } = k;
    soilBody(c, k, 3.5);
    // lumpy lit crust
    const lip = wav(R, 0.5 * u, 9 * u);
    c.beginPath(); c.moveTo(-4, y0 + 3 * u); for (let x = -4; x <= w + 6; x += 3) c.lineTo(x, y0 + 0.5 * u + lip(x) - 0.5 * u); c.lineTo(w + 6, y0 + 3 * u); for (let x = w + 6; x >= -4; x -= 3) c.lineTo(x, y0 + 2.6 * u + lip(x * 1.7) * 1.4); c.closePath();
    c.fillStyle = vg(c, y0 - u, y0 + 3.4 * u, [[0, shade(top, 0.3)], [0.4, top], [1, shade(top, -0.35)]]); c.fill();
    c.beginPath(); for (let x = -4; x <= w + 6; x += 3) x < 0 ? c.moveTo(x, y0 + lip(x)) : c.lineTo(x, y0 + lip(x)); c.strokeStyle = rgba(shade(top, 0.55), 0.75); c.lineWidth = 0.4 * u; c.stroke();
    if (o.straw) { c.lineCap = 'round'; for (let i = 0; i < w / u * 2.2; i++) { const x = R() * w, q = quiet(x), a = R.r(-1.3, 1.3), L = R.r(1.5, 3 + 2 * q) * u, y = y0 + R.r(-0.2, 1.6) * u; c.strokeStyle = R.pick(o.straw); c.lineWidth = R.r(0.22, 0.4) * u; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.sin(a) * L, y - Math.abs(Math.cos(a)) * L * (0.25 + 0.75 * q)); c.stroke(); } }
    if (o.moss) for (let x = R() * 5 * u; x < w; x += R.r(4, 10) * u) { const r = R.r(1.6, 3.4) * u; c.beginPath(); c.ellipse(x, y0 + 0.5 * u, r, r * 0.42, 0, Math.PI, 0); c.fillStyle = vg(c, y0 - r * 0.4, y0 + 0.5 * u, [[0, shade(o.moss, 0.25)], [1, shade(o.moss, -0.2)]]); c.fill(); }
    if (o.tufts) for (let x = R() * 5 * u; x < w; x += R.r(4, 10) * u) { const q = quiet(x); if (R() < 0.2 + 0.8 * q) tuft(c, x, y0 + 0.5 * u, R.r(2, 3 + 2.5 * q) * u, R, o.tufts); }
    if (o.leaves) for (let i = 0; i < w / u * 0.3; i++) { const x = R() * w; if (R() > quiet(x) + 0.15) continue; ell(c, x, y0 + R.r(-0.3, 0.6) * u, R.r(0.9, 1.5) * u, R.r(0.35, 0.6) * u, R.pick(o.leaves), R.r(-0.5, 0.5)); }
  },
  sand(c, k) {
    const { w, u, y0, H, R, top, bot, o, quiet } = k;
    rect(c, 0, y0, w, H - y0, vg(c, y0, y0 + 44 * u, [[0, shade(top, 0.1)], [0.2, mix(top, bot, 0.5)], [0.6, bot], [1, shade(bot, -0.45)]]));
    for (let i = 0; i < 5; i++) strata(c, w, y0 + (5 + i * 6.5) * u, y0 + (5.6 + i * 6.5) * u + 3 * u, wav(R, 1.2 * u, R.r(40, 70) * u), rgba(shade(bot, -0.3), 0.14));
    speckle(c, w, y0 + 1 * u, y0 + 40 * u, w / u * 2.4, R, shade(top, 0.3), 0.5, 0.28 * u); speckle(c, w, y0 + 1 * u, y0 + 40 * u, w / u * 1.4, R, shade(bot, -0.4), 0.35, 0.28 * u);
    for (let i = 0; i < w / u * 0.22; i++) { const x = R() * w, y = y0 + (4 + R() * 30) * u, r = R.r(0.5, 1.3) * u; pebble(c, x, y, r * 1.4, r, mix(bot, '#e8d8c0', R.r(0.2, 0.6)), R); }
    const lip = wav(R, 0.45 * u, 16 * u); c.beginPath(); c.moveTo(-4, y0 + 2.4 * u); for (let x = -4; x <= w + 6; x += 3) c.lineTo(x, y0 + lip(x)); c.lineTo(w + 6, y0 + 2.4 * u); c.closePath(); c.fillStyle = vg(c, y0 - u, y0 + 2.4 * u, [[0, shade(top, 0.4)], [1, rgba(top, 0)]]); c.fill();
    for (let x = R() * 8 * u; x < w; x += R.r(7, 16) * u) if (R() < quiet(x)) { const s = R.r(0.8, 1.3) * u; c.beginPath(); c.arc(x, y0 + 0.4 * u, s, Math.PI, 0); c.fillStyle = R.pick(['#fff1e0', '#ffc9b0', '#f2d6c0']); c.fill(); c.strokeStyle = 'rgba(150,90,60,0.5)'; c.lineWidth = 0.14 * u; for (let j = 1; j < 4; j++) { const a = Math.PI + j * Math.PI / 4; c.beginPath(); c.moveTo(x, y0 + 0.4 * u); c.lineTo(x + Math.cos(a) * s, y0 + 0.4 * u + Math.sin(a) * s); c.stroke(); } }
  },
  stone(c, k) {
    const { w, u, y0, H, R, top, bot, o, quiet, P } = k;
    rect(c, 0, y0, w, H - y0, shade(bot, -0.55));
    let y = y0 + 3.2 * u, row = 0; while (y < H) { const h = (7 + row * 1.2) * u; slabs(c, w, y, h, R, u, shade(bot, 0.06 - row * 0.1), 9 + row * 2, 17 + row * 3, 0.16); y += h; row++; }
    slabs(c, w, y0, 3.4 * u, R, u, top, 8, 15, 0.22);
    rect(c, 0, y0, w, 0.45 * u, rgba(shade(top, 0.6), 0.75));
    if (o.moss) for (let x = R() * 5 * u; x < w; x += R.r(5, 13) * u) { const r = R.r(1.4, 3.2) * u; c.beginPath(); c.ellipse(x, y0 + 0.4 * u, r, r * 0.4, 0, Math.PI, 0); c.fillStyle = o.moss; c.fill(); for (let j = 0; j < 3; j++) rect(c, x + R.r(-0.8, 0.8) * r, y0 + 0.3 * u, 0.3 * u, R.r(1, 3) * u, rgba(o.moss, 0.7)); }
    if (o.gems) for (let x = R() * 6 * u; x < w; x += R.r(6, 14) * u) { const q = quiet(x); if (R() > 0.2 + q * 0.8) continue; const cols = R.pick(o.gems), s = R.r(2, 3 + 3.5 * q) * u; glow(c, x, y0 - s * 0.3, s * 2.2, cols[0], 0.3); crystalBit(c, x, y0 + 0.5 * u, s, cols, R, R.r(-0.25, 0.25)); }
    if (o.gems) for (let i = 0; i < w / u * 0.09; i++) { const x = R() * w, yy = y0 + R.r(6, 30) * u, cols = R.pick(o.gems), s = R.r(0.8, 1.6) * u; glow(c, x, yy, s * 3, cols[0], 0.35); poly(c, [x, yy - s, x + s * 0.7, yy, x, yy + s, x - s * 0.7, yy], cols[0]); poly(c, [x, yy - s, x - s * 0.7, yy, x, yy + s * 0.2], cols[1]); }
    if (o.coins) for (let x = R() * 5 * u; x < w; x += R.r(4, 9) * u) { const q = quiet(x); if (R() > q) continue; if (R() < 0.35) coinStack(c, x, y0 + 0.2 * u, R.i(2, 5), u * 0.8); else { ell(c, x, y0 + 0.1 * u, 1.5 * u, 0.5 * u, '#9a6512'); ell(c, x, y0 - 0.15 * u, 1.5 * u, 0.5 * u, '#f0bc3a'); ell(c, x - 0.4 * u, y0 - 0.25 * u, 0.7 * u, 0.2 * u, 'rgba(255,250,210,0.8)'); } }
    void P;
  },
  ice(c, k) {
    const { w, u, y0, H, R, quiet } = k, th = 13 * u, f = wav(R, 0.9 * u, 30 * u);
    // dark lake water under the slab
    rect(c, 0, y0, w, H - y0, vg(c, y0 + th, H, [[0, '#2f78a8'], [0.35, '#1b5282'], [1, '#0c2c50']]));
    for (let i = 0; i < 7; i++) { const x = R() * w, wd = R.r(3, 8) * u; c.fillStyle = grad(c, x, y0 + th, x + 10 * u, y0 + th + 34 * u, [[0, 'rgba(190,235,255,0.22)'], [1, 'rgba(190,235,255,0)']]); poly(c, [x, y0 + th, x + wd, y0 + th, x + wd + 12 * u, y0 + th + 34 * u, x + 8 * u, y0 + th + 34 * u]); c.fill(); }
    for (let i = 0; i < w / u * 0.25; i++) { const x = R() * w, y = y0 + th + R.r(2, 30) * u, r = R.r(0.25, 0.7) * u; c.beginPath(); c.arc(x, y, r, 0, TAU); c.strokeStyle = 'rgba(200,240,255,0.5)'; c.lineWidth = 0.15 * u; c.stroke(); }
    // the slab
    c.save(); c.beginPath(); c.moveTo(-4, y0); c.lineTo(w + 4, y0); for (let x = w + 4; x >= -4; x -= 4) c.lineTo(x, y0 + th + f(x)); c.closePath();
    c.fillStyle = vg(c, y0, y0 + th + u, [[0, '#f2fbff'], [0.16, '#c9ebfb'], [0.6, '#8fcbea'], [1, '#5fa6d2']]); c.fill(); c.clip();
    for (let i = 0; i < w / u * 0.12; i++) { const x = R() * w, wd = R.r(1.5, 6) * u; poly(c, [x, y0, x + wd, y0, x + wd - 7 * u, y0 + th + 2 * u, x - 7 * u, y0 + th + 2 * u], 'rgba(255,255,255,0.13)'); }
    c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 0.22 * u; c.lineJoin = 'round';
    for (let i = 0; i < w / u * 0.09; i++) { let x = R() * w, y = y0 + 0.5 * u; c.beginPath(); c.moveTo(x, y); const n = R.i(3, 6); for (let j = 0; j < n; j++) { x += R.r(-2.4, 2.4) * u; y += R.r(1, 2.6) * u; c.lineTo(x, y); if (R() < 0.4) { c.lineTo(x + R.r(-2, 2) * u, y + R.r(0.4, 1.4) * u); c.moveTo(x, y); } } c.stroke(); }
    for (let i = 0; i < w / u * 0.5; i++) { const x = R() * w, y = y0 + R.r(2, 12) * u; circle(c, x, y, R.r(0.15, 0.45) * u, 'rgba(255,255,255,0.55)'); }
    c.restore();
    c.beginPath(); for (let x = -4; x <= w + 6; x += 4) x < 0 ? c.moveTo(x, y0 + th + f(x)) : c.lineTo(x, y0 + th + f(x)); c.strokeStyle = 'rgba(225,248,255,0.8)'; c.lineWidth = 0.45 * u; c.stroke();
    // wind-packed snow on top, thinner where the nest sits
    const L = []; for (let x = -4 * u; x < w + 4 * u; x += R.r(4, 9) * u) L.push([x, R.r(3, 7) * u, R.r(0.5, 1.3) * u * (0.35 + 0.65 * quiet(x))]);
    for (const [x, rx, ry] of L) ell(c, x + 0.4 * u, y0 + 0.5 * u, rx, ry, '#b9d6ea');
    for (const [x, rx, ry] of L) { c.beginPath(); c.ellipse(x, y0 + 0.3 * u, rx, ry, 0, Math.PI, 0); c.fillStyle = '#ffffff'; c.fill(); }
    rect(c, 0, y0, w, 0.7 * u, '#ffffff'); rect(c, 0, y0 + 0.7 * u, w, 0.5 * u, 'rgba(120,170,205,0.35)');
  },
  snow(c, k) {
    const { w, u, y0, H, R, bot, quiet } = k, th = 15 * u, f = wav(R, 1.4 * u, 34 * u);
    rect(c, 0, y0, w, H - y0, vg(c, y0 + th, H, [[0, mix(bot, '#3c4a62', 0.55)], [1, '#1c2536']]));
    for (let i = 0; i < w / u * 0.3; i++) { const x = R() * w, y = y0 + th + R.r(1.5, 30) * u, r = R.r(0.6, 1.9) * u; pebble(c, x, y, r * 1.35, r, mix('#56657e', '#a9b8cc', R()), R); }
    c.save(); c.beginPath(); c.moveTo(-4, y0); c.lineTo(w + 4, y0); for (let x = w + 4; x >= -4; x -= 4) c.lineTo(x, y0 + th + f(x)); c.closePath();
    c.fillStyle = vg(c, y0, y0 + th + 2 * u, [[0, '#ffffff'], [0.3, '#e6eef8'], [1, '#aabdd6']]); c.fill(); c.clip();
    for (let i = 0; i < 3; i++) strata(c, w, y0 + (4 + i * 3.6) * u, y0 + (4.5 + i * 3.6) * u + 2 * u, wav(R, 0.8 * u, R.r(30, 60) * u), 'rgba(120,150,190,0.16)');
    speckle(c, w, y0 + 1 * u, y0 + th, w / u * 1.2, R, '#ffffff', 0.9, 0.24 * u);
    c.restore();
    c.beginPath(); for (let x = -4; x <= w + 6; x += 4) x < 0 ? c.moveTo(x, y0 + th + f(x)) : c.lineTo(x, y0 + th + f(x)); c.strokeStyle = 'rgba(70,95,130,0.5)'; c.lineWidth = 0.5 * u; c.stroke();
    // drifts along the top
    const L = []; for (let x = -6 * u; x < w + 6 * u; x += R.r(5, 11) * u) L.push([x, R.r(5, 10) * u, R.r(1.2, 2.6) * u * (0.3 + 0.7 * quiet(x))]);
    for (const [x, rx, ry] of L) { c.beginPath(); c.ellipse(x + 0.8 * u, y0 + 0.6 * u, rx, ry, 0, Math.PI, 0); c.fillStyle = '#b4c8e0'; c.fill(); }
    for (const [x, rx, ry] of L) { c.beginPath(); c.ellipse(x, y0 + 0.6 * u, rx, ry, 0, Math.PI, 0); c.fillStyle = '#ffffff'; c.fill(); }
    rect(c, 0, y0, w, 1 * u, '#ffffff');
  },
  cloud(c, k) {
    const { w, u, y0, H, R, top, bot } = k;
    rect(c, 0, y0 + 3 * u, w, H - y0, vg(c, y0, y0 + 46 * u, [[0, bot], [0.5, shade(bot, -0.45)], [1, shade(bot, -0.72)]]));
    for (let i = 3; i >= 1; i--) { const t = i / 3.6; puffRow(c, w, y0 + i * 8.5 * u - 3 * u, R, u, 6, 11, mix(top, bot, 0.35 + t * 0.5), shade(bot, -t * 0.55), shade(bot, -0.25 - t * 0.5)); rect(c, 0, y0 + i * 8.5 * u + 6 * u, w, 9 * u, shade(bot, -t * 0.55)); }
    puffRow(c, w, y0 - 5.5 * u, R, u, 5, 9, '#ffffff', top, mix(top, bot, 0.8));
  },
  lava(c, k) {
    const { w, u, y0, H, R, o } = k, crust = o.crust || '#2c1c1c', th = 8 * u;
    rect(c, 0, y0, w, H - y0, vg(c, y0, y0 + 46 * u, [[0, '#ffb23a'], [0.22, '#ff7a1a'], [0.5, '#c2300f'], [1, '#3a0806']]));
    for (let i = 0; i < 9; i++) { const x = R() * w, y = y0 + th + R.r(4, 34) * u; c.beginPath(); for (let j = 0; j <= 8; j++) { const px = x + (j - 4) * 4 * u, py = y + Math.sin(j * 1.3 + i) * 1.2 * u; j ? c.lineTo(px, py) : c.moveTo(px, py); } c.strokeStyle = 'rgba(255,225,130,0.3)'; c.lineWidth = R.r(0.3, 0.8) * u; c.lineCap = 'round'; c.stroke(); }
    for (let i = 0; i < w / u * 0.16; i++) { const x = R() * w, y = y0 + th + R.r(3, 36) * u, rx = R.r(2.5, 8) * u, ry = rx * R.r(0.22, 0.4); blobPath(c, x, y + 0.5 * u, rx, ry, R, 9, 0.25); c.fillStyle = 'rgba(255,190,70,0.5)'; c.fill(); blobPath(c, x, y, rx * 0.94, ry * 0.9, R, 9, 0.25); c.fillStyle = grad(c, x - rx, y - ry, x + rx * 0.5, y + ry, [[0, shade(crust, 0.22)], [1, shade(crust, -0.35)]]); c.fill(); }
    // a thick basalt crust: one slab, cracked into plates by glowing seams, its underside lit by the magma
    const f = wav(R, 1.1 * u, 17 * u), bt = (x) => y0 + th + f(x) + Math.abs(Math.sin(x / (5.3 * u))) * 1.2 * u;
    c.save(); c.beginPath(); c.moveTo(-4, y0); c.lineTo(w + 4, y0); for (let x = w + 4; x >= -4; x -= 3) c.lineTo(x, bt(x)); c.closePath();
    c.fillStyle = vg(c, y0, y0 + th + 2 * u, [[0, shade(crust, 0.34)], [0.2, shade(crust, 0.08)], [0.75, shade(crust, -0.35)], [1, '#7a2a12']]); c.fill(); c.clip();
    for (let x = -R.r(0, 8) * u; x < w;) { const bw = R.r(7, 15) * u; rect(c, x, y0, bw, th * 2, rgba(R() < 0.5 ? '#ffffff' : '#000000', R.r(0.02, 0.09))); x += bw;
      const pts = [[x, y0 + 0.6 * u]]; let cx2 = x, cy2 = y0 + 0.6 * u; while (cy2 < y0 + th + 3 * u) { cx2 += R.r(-1.3, 1.3) * u; cy2 += R.r(1.2, 2.4) * u; pts.push([cx2, cy2]); }
      for (const [lw, col] of [[1.5, 'rgba(255,90,20,0.35)'], [0.7, '#ff8a2a'], [0.25, '#ffe9a0']]) { c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.strokeStyle = col; c.lineWidth = lw * u; c.lineJoin = 'round'; c.stroke(); }
      if (R() < 0.6) { const p = pts[Math.min(pts.length - 1, 2)]; c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(p[0] + R.r(2, 5) * u * (R() < 0.5 ? 1 : -1), p[1] + R.r(1, 3) * u); c.strokeStyle = 'rgba(255,140,50,0.7)'; c.lineWidth = 0.35 * u; c.stroke(); } }
    speckle(c, w, y0 + 1 * u, y0 + th, w / u * 1.2, R, '#000000', 0.3, 0.4 * u);
    c.restore();
    c.beginPath(); for (let x = -4; x <= w + 6; x += 3) x < 0 ? c.moveTo(x, bt(x)) : c.lineTo(x, bt(x)); c.strokeStyle = 'rgba(255,220,130,0.85)'; c.lineWidth = 0.4 * u; c.stroke();
    rect(c, 0, y0, w, 0.5 * u, rgba('#d9b0a0', 0.55));
  },
  wood(c, k) {
    const { w, u, y0, H, R, top, bot } = k, ap = 13 * u;
    rect(c, 0, y0, w, H - y0, vg(c, y0 + ap, H, [[0, shade(bot, -0.55)], [1, shade(bot, -0.8)]]));
    // under the bench: legs and the dim shapes of crates
    for (let x = R.r(4, 14) * u; x < w; x += R.r(13, 24) * u) { const bw = R.r(7, 12) * u, bh = R.r(6, 13) * u, yy = y0 + ap + 22 * u; rrect(c, x, yy - bh, bw, bh, 0.6 * u, grad(c, x, yy - bh, x + bw, yy, [[0, shade(bot, -0.3)], [1, shade(bot, -0.6)]])); rect(c, x, yy - bh, bw, 0.5 * u, rgba(top, 0.25)); rect(c, x + bw * 0.5 - 0.2 * u, yy - bh, 0.4 * u, bh, 'rgba(0,0,0,0.25)'); }
    rect(c, 0, y0 + ap + 22 * u, w, H, vg(c, y0 + ap + 22 * u, y0 + ap + 34 * u, [[0, shade(bot, -0.35)], [1, shade(bot, -0.7)]])); rect(c, 0, y0 + ap + 22 * u, w, 0.4 * u, rgba(top, 0.3));
    for (const x of [w * 0.04, w * 0.96]) { rect(c, x - 2.2 * u, y0 + ap, 4.4 * u, 22 * u, grad(c, x - 2.2 * u, 0, x + 2.2 * u, 0, [[0, shade(bot, 0.1)], [1, shade(bot, -0.4)]])); }
    rect(c, 0, y0 + ap, w, 5 * u, vg(c, y0 + ap, y0 + ap + 5 * u, [[0, 'rgba(0,0,0,0.5)'], [1, 'rgba(0,0,0,0)']]));
    // apron: framed panels and drawers with brass pulls
    rect(c, 0, y0, w, ap, vg(c, y0, y0 + ap, [[0, shade(bot, 0.22)], [0.5, bot], [1, shade(bot, -0.25)]]));
    for (let x = -R.r(0, 10) * u; x < w;) { const pw = R.r(16, 26) * u, dr = R() < 0.6; const px = x + 1.2 * u, py = y0 + 3.6 * u, pww = pw - 2.4 * u, ph = ap - 5.4 * u;
      rrect(c, px, py, pww, ph, 0.7 * u, shade(bot, -0.3)); rrect(c, px + 0.5 * u, py + 0.5 * u, pww - 1 * u, ph - 1 * u, 0.5 * u, grad(c, px, py, px + pww * 0.2, py + ph, [[0, shade(bot, 0.2)], [1, shade(bot, -0.12)]]));
      c.strokeStyle = rgba(shade(bot, -0.5), 0.35); c.lineWidth = 0.2 * u; for (let j = 0; j < 4; j++) { const gy2 = py + ph * (0.2 + j * 0.2) + R.r(-0.4, 0.4) * u; c.beginPath(); c.moveTo(px + 1 * u, gy2); c.bezierCurveTo(px + pww * 0.3, gy2 + R.r(-0.6, 0.6) * u, px + pww * 0.6, gy2 + R.r(-0.6, 0.6) * u, px + pww - 1 * u, gy2); c.stroke(); }
      if (dr) { const hx = px + pww / 2, hy = py + ph / 2; rrect(c, hx - 2.4 * u, hy - 0.2 * u, 4.8 * u, 1.3 * u, 0.6 * u, 'rgba(0,0,0,0.3)'); rrect(c, hx - 2.4 * u, hy - 0.7 * u, 4.8 * u, 1.3 * u, 0.6 * u, vg(c, hy - 0.7 * u, hy + 0.6 * u, [[0, '#ffe08a'], [0.5, '#c9963e'], [1, '#7a5420']])); }
      else for (const [rx, ry] of [[1.3, 1.3], [pww / u - 1.3, 1.3], [1.3, ph / u - 1.3], [pww / u - 1.3, ph / u - 1.3]]) { circle(c, px + rx * u, py + ry * u, 0.42 * u, '#7a5420'); circle(c, px + rx * u - 0.1 * u, py + ry * u - 0.1 * u, 0.22 * u, '#ffe08a'); }
      x += pw; }
    // the bench top: a thick lit plank
    rect(c, 0, y0 + 2.6 * u, w, 1.6 * u, vg(c, y0 + 2.6 * u, y0 + 4.2 * u, [[0, 'rgba(0,0,0,0.45)'], [1, 'rgba(0,0,0,0)']]));
    rect(c, 0, y0, w, 2.7 * u, vg(c, y0, y0 + 2.7 * u, [[0, shade(top, 0.38)], [0.25, top], [1, shade(top, -0.38)]]));
    for (let x = R.r(0, 14) * u; x < w; x += R.r(14, 26) * u) rect(c, x, y0 + 0.3 * u, 0.3 * u, 2.4 * u, 'rgba(40,20,8,0.4)');
    rect(c, 0, y0, w, 0.45 * u, rgba('#fff0d0', 0.55));
  },
  gold(c, k) {
    const { w, u, y0, H, R, quiet } = k;
    rect(c, 0, y0, w, H - y0, vg(c, y0, y0 + 44 * u, [[0, '#d9a12c'], [0.4, '#8a5d14'], [1, '#2e1c06']]));
    for (let i = 0; i < w / u * 3; i++) { const x = R() * w, d = R() * R(), y = y0 + 1 * u + d * 36 * u, s = R.r(1.1, 1.6) * u, dim = d * 0.75; ell(c, x, y + 0.3 * u, s, s * 0.42, shade('#8a5d14', -dim)); ell(c, x, y, s, s * 0.4, shade(R() < 0.5 ? '#f3c548' : '#d9a12c', -dim)); if (d < 0.3) ell(c, x - s * 0.25, y - s * 0.08, s * 0.5, s * 0.14, 'rgba(255,250,200,0.6)'); }
    for (let x = R() * 5 * u; x < w; x += R.r(3, 7) * u) { const q = 0.3 + 0.7 * quiet(x), r = R.r(2, 5) * u * q; c.beginPath(); c.ellipse(x, y0 + 1 * u, r * 1.6, r, 0, Math.PI, 0); c.fillStyle = vg(c, y0 - r, y0 + u, [[0, '#ffdf7a'], [1, '#d9a12c']]); c.fill(); }
    rect(c, 0, y0 + 0.4 * u, w, 0.5 * u, 'rgba(255,245,190,0.5)');
  },
};
function paintStage(S, th, art) {
  const { w, u, dpr } = S, P = th.palette, st = STAGE[th.ground] ? th.ground : 'dirt', o = art.stage || {};
  const lift = Math.ceil(STAGE_LIFT[st] * u), D = Math.ceil(Math.max(S.h * 0.5, 30 * u)), R = rng(S.seed ^ 0x51a9e7);
  const top = o.top || P.groundTop, bot = o.soil || P.ground, base = shade(o.base || bot, -0.7);
  const quiet = (x) => sstep(0.09, 0.34, Math.abs(x / w - 0.5)); // 0 at the nest .. 1 out at the edges
  let life = null;
  const sp = sprite(Math.min(dpr, 2), w, lift + D, (c) => {
    const y0 = lift, H = lift + D, K = { S, w, u, y0, H, D, R, top, bot, o, quiet, P };
    STAGE[st](c, K); life = K.life || null;
    if (art.stageFx) art.stageFx(c, { S, w, u, y0, H, D, R, top, bot, o, quiet, P });
    c.save(); c.globalCompositeOperation = 'source-atop';
    if (st !== 'cloud' && st !== 'ice' && st !== 'snow') rect(c, 0, y0 + 2.8 * u, w, 4 * u, vg(c, y0 + 2.8 * u, y0 + 6.8 * u, [[0, 'rgba(0,0,0,0.3)'], [1, 'rgba(0,0,0,0)']])); // occlusion under the lip
    rect(c, 0, y0, w, D, grad(c, 0, 0, w, 0, [[0, 'rgba(255,255,255,0.07)'], [0.45, 'rgba(255,255,255,0)'], [0.6, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.2)']])); // key light from the left
    rect(c, 0, y0 + 10 * u, w, D, vg(c, y0 + 10 * u, y0 + Math.min(D, 46 * u), [[0, rgba(base, 0)], [1, rgba(base, 0.5)]])); // quiet base for the HUD
    c.restore();
  });
  return { sp, lift, D, base, st, life };
}

// ---------------------------------------------------------------- ambient particles
function makeAmbient(type, S, P, art) {
  const R = rng(S.seed ^ 0xa5a5), { dpr } = S, out = { type, list: [], sp: null, n: 0 };
  const N = { pollen: 26, dust: 30, leaves: 14, fireflies: 24, sparkles: 22, snow: 48, blizzard: 60, sand: 40, embers: 34, bubbles: 20, rain: 56, fog: 4, none: 0 }[type] || 0;
  for (let i = 0; i < N; i++) out.list.push({ x: R(), y: R(), s: R.r(0.6, 1.4), p: R() * TAU, v: R.r(0.7, 1.3), k: R.i(0, 3) });
  const soft = (col, r, a = 1) => sprite(dpr, r * 2, r * 2, (c) => { const g = c.createRadialGradient(r, r, 0, r, r, r); g.addColorStop(0, rgba(col, a)); g.addColorStop(0.45, rgba(col, a * 0.6)); g.addColorStop(1, rgba(col, 0)); c.fillStyle = g; c.fillRect(0, 0, r * 2, r * 2); });
  const dot = (col, r) => sprite(dpr, r * 2 + 2, r * 2 + 2, (c) => circle(c, r + 1, r + 1, r, col));
  switch (type) {
    case 'pollen': out.sp = [soft('#fff6c8', 3)]; break;
    case 'dust': out.sp = [soft(art.dust || '#ffe0a8', 2.4)]; break;
    case 'fireflies': out.sp = [soft('#d9ff6a', 7), dot('#f8ffd0', 1.1)]; break;
    case 'sparkles': out.sp = [sprite(dpr, 12, 12, (c) => { const col = art.spark || P.accent; glow(c, 6, 6, 6, col, 0.5); poly(c, [6, 0, 7, 5, 12, 6, 7, 7, 6, 12, 5, 7, 0, 6, 5, 5], '#ffffff'); })]; break;
    case 'snow': out.sp = [soft('#ffffff', 3, 0.95)]; break;
    case 'blizzard': out.sp = [soft('#ffffff', 2.5, 0.9)]; break;
    case 'sand': out.sp = [dot('#f3d29a', 0.9), dot('#d9a865', 0.8)]; break;
    case 'embers': out.sp = [soft('#ff8a2a', 5, 0.9), dot('#fff0b0', 1)]; break;
    case 'bubbles': out.sp = [sprite(dpr, 20, 20, (c) => { c.beginPath(); c.arc(10, 10, 8.5, 0, TAU); c.fillStyle = 'rgba(200,245,255,0.12)'; c.fill(); c.strokeStyle = 'rgba(220,250,255,0.7)'; c.lineWidth = 1.1; c.stroke(); ell(c, 7, 6.5, 2.4, 1.5, 'rgba(255,255,255,0.85)', -0.6); })]; break;
    case 'leaves': out.sp = (art.leaves || ['#7aa83a', '#c9852e', '#a8c24a']).map((col) => sprite(dpr, 14, 10, (c) => { c.beginPath(); c.moveTo(1, 5); c.quadraticCurveTo(7, -2, 13, 5); c.quadraticCurveTo(7, 12, 1, 5); c.fillStyle = col; c.fill(); line(c, 1, 5, 12, 5, shade(col, -0.3), 0.8); })); break;
    case 'fog': out.sp = [sprite(dpr, 260, 70, (c) => { for (let i = 0; i < 7; i++) { const x = 40 + i * 30, r = 30 + Math.sin(i * 1.7) * 8; const g = c.createRadialGradient(x, 38, 0, x, 38, r); g.addColorStop(0, rgba(art.fog || '#d8d0f0', 0.5)); g.addColorStop(1, rgba(art.fog || '#d8d0f0', 0)); c.fillStyle = g; c.fillRect(x - r, 38 - r, 2 * r, 2 * r); } })]; break;
  }
  return out;
}
function drawAmbientList(ctx, t, A, S) {
  const { w, h } = S, L = A.list; if (!L.length) return;
  const cx = w / 2, cy = h / 2, r0 = S.R0 * 0.55, r1 = S.R0 * 1.05;
  const fade = (x, y) => 0.4 + 0.6 * sstep(r0, r1, Math.hypot(x - cx, y - cy));
  const pad = 30, W2 = w + pad * 2, H2 = h + pad * 2;
  if (A.type === 'rain') {
    ctx.strokeStyle = 'rgba(200,215,240,0.28)'; ctx.lineWidth = 1.2; ctx.beginPath();
    for (const p of L) { const y = wrap(p.y * H2 + t * 900 * p.v, H2) - pad, x = wrap(p.x * W2 - t * 180 * p.v + y * 0.2, W2) - pad; ctx.moveTo(x, y); ctx.lineTo(x - 5 * p.s, y + 22 * p.s); }
    ctx.stroke(); return;
  }
  for (let i = 0; i < L.length; i++) {
    const p = L[i]; let x, y, a = 1, s = p.s, sp = A.sp[0], rot = 0;
    switch (A.type) {
      case 'pollen': x = wrap(p.x * W2 + t * 9 * p.v + Math.sin(t * 0.6 + p.p) * 14, W2) - pad; y = wrap(p.y * H2 - t * 6 * p.v + Math.sin(t * 0.9 + p.p) * 8, H2) - pad; a = 0.45 + 0.35 * Math.sin(t * 2 + p.p); break;
      case 'dust': x = wrap(p.x * W2 + Math.sin(t * 0.21 * p.v + p.p) * 40 + t * 3, W2) - pad; y = wrap(p.y * H2 + Math.cos(t * 0.17 * p.v + p.p * 2) * 30 - t * 2, H2) - pad; a = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * 1.3 + p.p)); break;
      case 'fireflies': x = wrap(p.x * W2 + Math.sin(t * 0.33 * p.v + p.p) * 50, W2) - pad; y = p.y * h * 0.75 + h * 0.2 + Math.sin(t * 0.47 * p.v + p.p * 3) * 30; a = Math.max(0, Math.sin(t * 1.2 * p.v + p.p)) ** 2; s = 1; break;
      case 'sparkles': x = p.x * w; y = p.y * h; const ph = fract(t * 0.25 * p.v + p.p / TAU); a = Math.max(0, Math.sin(ph * Math.PI)) ** 3; s = 0.5 + a * 0.8 * p.s; break;
      case 'snow': y = wrap(p.y * H2 + t * 32 * p.v * p.s, H2) - pad; x = wrap(p.x * W2 + Math.sin(t * 0.8 * p.v + p.p) * 16 + t * 8, W2) - pad; a = 0.85; s = p.s * 0.85; break;
      case 'blizzard': x = wrap(p.x * W2 + t * 45 * p.v + Math.sin(t * 0.9 * p.v + p.p) * 18, W2) - pad; y = wrap(p.y * H2 + t * 60 * p.v * p.s, H2) - pad; a = 0.8; break; // v3.1: gentle snowfall, so it never reads as a wind that pushes eggs (the Blizzard's gale has its own streaks)
      case 'sand': x = wrap(p.x * W2 + t * 160 * p.v, W2) - pad; y = p.y * h * 0.6 + h * 0.38 + Math.sin(t * 1.7 + p.p) * 12; sp = A.sp[p.k % 2]; a = 0.65; break;
      case 'embers': { const ph = fract(t * 0.09 * p.v + p.y); y = h + pad - ph * H2; x = wrap(p.x * W2 + Math.sin(t * 1.1 + p.p) * 18 + ph * 40, W2) - pad; a = Math.sin(ph * Math.PI) * (0.6 + 0.4 * Math.sin(t * 9 + p.p)); s = p.s * 0.8; break; }
      case 'bubbles': { const ph = fract(t * 0.06 * p.v + p.y); y = h + pad - ph * H2; x = wrap(p.x * W2 + Math.sin(t * 1.4 * p.v + p.p) * 10, W2) - pad; a = 0.85; s = p.s * 0.65; break; }
      case 'leaves': { const ph = fract(t * 0.045 * p.v + p.y); y = ph * H2 - pad; x = wrap(p.x * W2 + Math.sin(t * 1.2 * p.v + p.p) * 30 + ph * 80, W2) - pad; rot = Math.sin(t * 2 * p.v + p.p) * 1.4 + p.p; sp = A.sp[p.k % A.sp.length]; a = 0.9; break; }
      case 'fog': { x = wrap(p.x * (w + 520) + t * 7 * p.v, w + 520) - 260; y = h * (0.66 + p.y * 0.26); s = 0.9 + p.s * 0.6; a = 0.55 + 0.25 * Math.sin(t * 0.3 + p.p); ctx.globalAlpha = a; ctx.drawImage(sp.cv, x - sp.w * s / 2, y - sp.h * s / 2, sp.w * s, sp.h * s); continue; }
    }
    ctx.globalAlpha = clamp(a * fade(x, y), 0, 1);
    if (rot) { ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.drawImage(sp.cv, -sp.w * s / 2, -sp.h * s / 2, sp.w * s, sp.h * s); ctx.restore(); }
    else ctx.drawImage(sp.cv, x - sp.w * s / 2, y - sp.h * s / 2, sp.w * s, sp.h * s);
    if (A.type === 'fireflies' || A.type === 'embers') { const d = A.sp[1]; ctx.drawImage(d.cv, x - d.w / 2, y - d.h / 2, d.w, d.h); }
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- foreground framing (v5)
// Soft, dark, out-of-focus shapes at the screen corners, nearer than the board's plane: an overhang in the two top
// corners (drawn by draw(), under the board and the HUD) and a clump in each bottom corner, rooted on the stage
// (drawn by drawGround(), so it always sits on the real ground line). Painted at half resolution: the upscale is the
// lens blur. They are drawn BEFORE the world, so they can never cover the vault, an egg or a thorn.
function leafShape(c, x, y, L, a, col, wd = 0.3) { c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(L * 0.5, -L * wd, L, 0); c.quadraticCurveTo(L * 0.5, L * wd, 0, 0); c.fillStyle = col; c.fill(); c.restore(); }
function bough(c, x, y, len, ang, R, cols, ls, droop = 0.5, wd = 0.3) {
  const n = 9, pts = []; let a = ang, px = x, py = y;
  for (let i = 0; i <= n; i++) { pts.push([px, py, a]); a += droop / n; px += Math.cos(a) * len / n; py += Math.sin(a) * len / n; }
  c.lineCap = 'round'; c.strokeStyle = cols[0];
  for (let i = 0; i < n; i++) { c.lineWidth = ls * 0.16 * (1 - i / n * 0.75); c.beginPath(); c.moveTo(pts[i][0], pts[i][1]); c.lineTo(pts[i + 1][0], pts[i + 1][1]); c.stroke(); }
  for (let i = 1; i <= n; i++) { const [lx, ly, la] = pts[i], k = 1 - 0.45 * i / n; for (const sd of [-1, 1]) { const up = Math.sin(la + sd * 0.95) < 0; leafShape(c, lx, ly, ls * k * R.r(0.8, 1.15), la + sd * R.r(0.7, 1.15), up ? cols[R() < 0.4 ? 3 : 2] : cols[1], wd); } }
  leafShape(c, pts[n][0], pts[n][1], ls * 0.7, pts[n][2], cols[2], wd);
}
function pineBough(c, x, y, len, ang, R, cols, snow) {
  const n = 12; c.lineCap = 'round';
  for (let i = 0; i <= n; i++) { const t = i / n, px = x + Math.cos(ang) * len * t, py = y + Math.sin(ang) * len * t + t * t * len * 0.18, L = len * 0.3 * (1 - t * 0.6);
    for (const sd of [-1, 1]) for (let j = 0; j < 3; j++) { const a = ang + sd * (0.5 + j * 0.28) + R.r(-0.1, 0.1); c.strokeStyle = cols[(j + (sd > 0 ? 0 : 1)) % 2]; c.lineWidth = len * 0.022; c.beginPath(); c.moveTo(px, py); c.lineTo(px + Math.cos(a) * L, py + Math.sin(a) * L + L * 0.2); c.stroke(); } }
  c.strokeStyle = cols[2]; c.lineWidth = len * 0.035; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(ang) * len * 0.5, y + Math.sin(ang) * len * 0.5, x + Math.cos(ang) * len, y + Math.sin(ang) * len + len * 0.18); c.stroke();
  if (snow) for (let i = 1; i < n; i += 2) { const t = i / n, px = x + Math.cos(ang) * len * t, py = y + Math.sin(ang) * len * t + t * t * len * 0.18; ell(c, px, py - len * 0.035, len * 0.085 * (1.2 - t), len * 0.035, snow, ang); }
}
function rockMass(c, pts, col, R, u, rim) { // a faceted rock: base, lit upper-left planes, a rim light along the lit edge
  poly(c, pts, col);
  c.save(); poly(c, pts); c.clip();
  let mnx = Infinity, mxx = -Infinity, mny = Infinity, mxy = -Infinity; for (let i = 0; i < pts.length; i += 2) { mnx = Math.min(mnx, pts[i]); mxx = Math.max(mxx, pts[i]); mny = Math.min(mny, pts[i + 1]); mxy = Math.max(mxy, pts[i + 1]); }
  for (let i = 0; i < 9; i++) { const x = lerp(mnx, mxx, R()), y = lerp(mny, mxy, R()), s = R.r(4, 11) * u; poly(c, [x, y, x + s, y + s * R.r(0.2, 0.6), x + s * R.r(0.2, 0.6), y + s * R.r(0.9, 1.3), x - s * R.r(0.2, 0.5), y + s * 0.6], rgba(i % 2 ? shade(col, 0.22) : shade(col, -0.3), 0.55)); }
  c.restore();
  if (rim) { c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.strokeStyle = rim; c.lineWidth = 0.5 * u; c.lineJoin = 'round'; c.stroke(); }
}
// kit(c, S, part, sd, o): part 'top' is drawn for each top corner (corner at x0, y 0, growing inward by sd), 'bot' for each
// bottom corner (x0 at the screen edge, y 0 = the ground line).
const FRAME = {
  leafy(c, S, part, x0, sd, o) {
    const { u, R } = S, cols = o.cols, k = S.port ? 0.8 : 1.15;
    if (part === 'top') {
      const base = sd > 0 ? 0.25 : Math.PI - 0.25;
      for (let i = 0; i < 4; i++) bough(c, x0 - sd * R.r(2, 6) * u, R.r(-4, 10) * u * k + i * 5 * u * k, R.r(20, 34) * u * k, base + sd * (i * 0.26 + R.r(-0.1, 0.1)), R, cols, R.r(6, 8.5) * u * k, sd * 0.55, o.wd);
      if (o.fruit) for (let i = 0; i < 4; i++) { const x = x0 + sd * R.r(4, 22) * u * k, y = R.r(6, 22) * u * k; circle(c, x, y, 1.6 * u * k, o.fruit); circle(c, x - 0.5 * u * k, y - 0.5 * u * k, 0.5 * u * k, 'rgba(255,255,255,0.45)'); }
    } else {
      for (let i = 0; i < 16; i++) { const x = x0 + sd * R.r(-2, 15) * u * k, h = R.r(8, 19) * u * k * (1 - Math.abs(x - x0) / (26 * u * k)); blade(c, x, 3 * u, h, sd * R.r(-0.1, 0.5) * h, 0.9 * u * k, cols[1 + (i % 3)]); }
      if (o.flowers) for (let i = 0; i < 3; i++) flower(c, x0 + sd * R.r(1, 12) * u * k, 2 * u, R.r(7, 12) * u * k, 1.7 * u * k, R.pick(o.flowers), R, cols[1]);
      if (o.mush) for (let i = 0; i < 3; i++) { const x = x0 + sd * (2 + i * 4.5) * u * k; mush(c, x, 2.5 * u, R.r(5, 8) * u * k, o.mush[i % o.mush.length], R, u, 0.9); }
    }
  },
  pine(c, S, part, x0, sd, o) {
    const { u, R } = S, k = S.port ? 0.8 : 1.15, cols = o.cols;
    if (part === 'top') { for (let i = 0; i < 3; i++) pineBough(c, x0 - sd * 3 * u, (2 + i * 9) * u * k, R.r(24, 34) * u * k * (1 - i * 0.15), (sd > 0 ? 0.3 : Math.PI - 0.3) + sd * i * 0.22, R, cols, o.snow); }
    else { for (let i = 0; i < 3; i++) { const x = x0 + sd * (i * 6 - 2) * u * k, r = R.r(7, 10) * u * k * (1 - i * 0.22); c.beginPath(); c.ellipse(x + u, 3 * u, r * 1.5, r * 0.8, 0, Math.PI, 0); c.fillStyle = o.sh; c.fill(); c.beginPath(); c.ellipse(x, 3 * u, r * 1.5, r * 0.8, 0, Math.PI, 0); c.fillStyle = o.snow; c.fill(); }
      c.strokeStyle = cols[2]; c.lineCap = 'round'; for (let i = 0; i < 4; i++) { const x = x0 + sd * R.r(2, 14) * u * k, h = R.r(6, 12) * u * k; c.lineWidth = 0.45 * u; c.beginPath(); c.moveTo(x, 0); c.lineTo(x + sd * h * 0.15, -h); c.moveTo(x + sd * h * 0.07, -h * 0.5); c.lineTo(x + sd * h * 0.3, -h * 0.75); c.moveTo(x + sd * h * 0.04, -h * 0.3); c.lineTo(x - sd * h * 0.16, -h * 0.55); c.stroke(); } }
  },
  cave(c, S, part, x0, sd, o) {
    const { u, R } = S, k = S.port ? 0.8 : 1.2, col = o.rock;
    if (part === 'top') {
      const p = [x0 - sd * 6 * u, -6 * u]; let x = x0 + sd * R.r(26, 34) * u * k; p.push(x, -6 * u);
      for (let i = 0; i < 7; i++) { const t = (i + 1) / 7; x = x0 + sd * (30 * (1 - t) * (1 - t * 0.2)) * u * k + sd * R.r(-1.5, 1.5) * u; p.push(x, t * 34 * u * k + (i % 2 ? -1 : 1) * R.r(0, 2.5) * u); }
      p.push(x0 - sd * 6 * u, 36 * u * k); rockMass(c, p, col, R, u * k, o.rim);
      if (o.gems) for (let i = 0; i < 2; i++) { const gx = x0 + sd * (5 + i * 9) * u * k, gy2 = (20 - i * 12) * u * k; glow(c, gx, gy2, 9 * u * k, o.gems[i % o.gems.length][0], 0.35); c.save(); c.translate(gx, gy2); c.rotate(Math.PI + sd * 0.5); crystalBit(c, 0, 0, 6 * u * k, o.gems[i % o.gems.length], R); c.restore(); }
    } else {
      const p = [x0 - sd * 6 * u, 5 * u, x0 - sd * 6 * u, -R.r(15, 19) * u * k]; let x = x0;
      for (let i = 0; i < 6; i++) { const t = i / 5; x = x0 + sd * t * 21 * u * k; p.push(x + sd * R.r(-1, 1) * u, -(1 - t * t) * 15 * u * k - (i % 2) * R.r(0, 3) * u * k); }
      p.push(x + sd * 2 * u, 5 * u); rockMass(c, p, col, R, u * k, o.rim);
      if (o.gems) { const g = o.gems[sd > 0 ? 0 : 1 % o.gems.length]; glow(c, x0 + sd * 12 * u * k, -8 * u * k, 16 * u * k, g[0], 0.4); crystalBit(c, x0 + sd * 12 * u * k, 0, 13 * u * k, g, R, sd * 0.2); crystalBit(c, x0 + sd * 18 * u * k, 1 * u, 7 * u * k, g, R, sd * 0.5); }
      if (o.ember) glow(c, x0 + sd * 10 * u * k, 2 * u, 20 * u * k, o.ember, 0.3);
    }
  },
  cloud(c, S, part, x0, sd, o) {
    const { u, R } = S, k = S.port ? 0.8 : 1.2;
    const puffs = (n, yb, cols, up) => { const L = []; for (let i = 0; i < n; i++) L.push([x0 + sd * R.r(-4, 30 - i * 2) * u * k * (1 - i / n * 0.3), yb + up * R.r(0, 16) * u * k * (1 - i / n), R.r(6, 11) * u * k]); for (const [x, y, r] of L) circle(c, x + r * 0.15, y + r * 0.15, r, cols[2]); for (const [x, y, r] of L) circle(c, x, y, r, cols[1]); for (const [x, y, r] of L) { c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.clip(); circle(c, x - r * 0.3, y - r * 0.32, r * 0.8, cols[0]); c.restore(); } };
    if (part === 'top') puffs(7, -2 * u, o.top, 1); else puffs(6, 6 * u, o.bot, -1);
  },
  timber(c, S, part, x0, sd, o) {
    const { u, R } = S, k = S.port ? 0.8 : 1.15, [dk, md, lt] = o.cols;
    if (part === 'top') {
      const bx = x0 + sd * 34 * u * k; c.lineCap = 'butt';
      for (const [w2, col] of [[5.5, dk], [3.6, md]]) line(c, x0 - sd * 4 * u, 30 * u * k, bx, -4 * u, col, w2 * u * k);
      line(c, x0 - sd * 4 * u, 28.8 * u * k, bx - sd * 1.2 * u, -4.6 * u, lt, 0.7 * u * k);
      if (o.rope) { c.strokeStyle = o.rope; c.lineWidth = 0.9 * u * k; c.lineCap = 'round'; const rx = x0 + sd * 15 * u * k; c.beginPath(); c.moveTo(rx, 10 * u * k); c.lineTo(rx, 27 * u * k); c.stroke(); c.beginPath(); c.ellipse(rx, 30 * u * k, 2.4 * u * k, 3.2 * u * k, 0, 0, TAU); c.stroke(); }
    } else {
      const L = []; for (let i = 0; i < 6; i++) L.push([x0 + sd * R.r(-2, 16) * u * k, R.r(5, 11) * u * k]);
      for (const [x, r] of L) { c.beginPath(); c.ellipse(x, 3 * u, r * 1.5, r, 0, Math.PI, 0); c.fillStyle = vg(c, -r, 3 * u, [[0, o.hay[0]], [1, o.hay[1]]]); c.fill(); }
      c.lineCap = 'round'; for (let i = 0; i < 60; i++) { const x = x0 + sd * R.r(-2, 22) * u * k, y = -R.r(0, 9) * u * k * (1 - Math.abs(x - x0) / (26 * u * k)), a = R.r(-1.2, 1.2), L2 = R.r(2, 5) * u * k; c.strokeStyle = R() < 0.5 ? o.hay[2] : o.hay[1]; c.lineWidth = 0.4 * u; c.beginPath(); c.moveTo(x, y + 2 * u); c.lineTo(x + Math.sin(a) * L2, y + 2 * u - Math.cos(a) * L2); c.stroke(); }
    }
  },
  masonry(c, S, part, x0, sd, o) {
    const { u, R } = S, k = S.port ? 0.8 : 1.15, [dk, md, lt] = o.cols;
    if (part === 'top') { // a stone arch springing from the corner
      c.beginPath(); c.moveTo(x0 - sd * 6 * u, -6 * u); c.lineTo(x0 + sd * 40 * u * k, -6 * u); c.lineTo(x0 + sd * 40 * u * k, 3 * u * k); c.quadraticCurveTo(x0 + sd * 12 * u * k, 5 * u * k, x0 + sd * 7 * u * k, 38 * u * k); c.lineTo(x0 - sd * 6 * u, 38 * u * k); c.closePath(); c.fillStyle = md; c.fill();
      c.save(); c.clip(); c.strokeStyle = dk; c.lineWidth = 0.5 * u;
      for (let i = 0; i < 7; i++) { const a = i / 6 * Math.PI / 2, cx2 = x0 + sd * 40 * u * k, cy2 = 38 * u * k; c.beginPath(); c.moveTo(cx2 - sd * Math.cos(a) * 33 * u * k, cy2 - Math.sin(a) * 35 * u * k); c.lineTo(cx2 - sd * Math.cos(a) * 42 * u * k, cy2 - Math.sin(a) * 46 * u * k); c.stroke(); }
      c.strokeStyle = lt; c.lineWidth = 0.8 * u; c.beginPath(); c.moveTo(x0 + sd * 40 * u * k, 3 * u * k); c.quadraticCurveTo(x0 + sd * 12 * u * k, 5 * u * k, x0 + sd * 7 * u * k, 38 * u * k); c.stroke(); c.restore();
      if (o.chain) { const cx2 = x0 + sd * 17 * u * k; for (let y = 9 * u * k; y < 30 * u * k; y += 2.6 * u * k) { c.beginPath(); c.ellipse(cx2, y, 0.9 * u * k, 1.5 * u * k, 0, 0, TAU); c.strokeStyle = o.chain; c.lineWidth = 0.5 * u * k; c.stroke(); } }
    } else if (o.coins) { coinPile(c, x0 + sd * 3 * u, 4 * u, 20 * u * k, 13 * u * k, R, u, 0.25); for (let i = 0; i < 3; i++) coinStack(c, x0 + sd * (15 + i * 5) * u * k, 2.5 * u, 4 - i, u * k); }
    else { for (let i = 0; i < 3; i++) { const bw = 9 * u * k, x = x0 + sd * i * bw * 0.9 - (sd < 0 ? bw : 0) - sd * 2 * u, h = (13 - i * 4) * u * k; rrect(c, x, 3 * u - h, bw, h, 0.8 * u, grad(c, x, -h, x + bw, 3 * u, [[0, lt], [0.4, md], [1, dk]])); } }
  },
  swamp(c, S, part, x0, sd, o) {
    const { u, R } = S, k = S.port ? 0.8 : 1.15;
    if (part === 'top') {
      c.strokeStyle = o.branch; c.lineCap = 'round'; c.lineWidth = 3 * u * k; c.beginPath(); c.moveTo(x0 - sd * 4 * u, 4 * u * k); c.quadraticCurveTo(x0 + sd * 16 * u * k, 10 * u * k, x0 + sd * 36 * u * k, 3 * u * k); c.stroke();
      for (let i = 0; i < 12; i++) { const t = R(), sx = x0 + sd * t * 34 * u * k, sy = (5 + Math.sin(t * Math.PI) * 4) * u * k, L = R.r(10, 26) * u * k; c.strokeStyle = o.moss[i % o.moss.length]; c.lineWidth = R.r(0.7, 1.5) * u * k; c.beginPath(); c.moveTo(sx, sy); c.bezierCurveTo(sx + R.r(-1, 1) * u, sy + L * 0.4, sx + R.r(-2, 2) * u, sy + L * 0.7, sx + R.r(-1.5, 1.5) * u, sy + L); c.stroke(); }
    } else {
      for (let i = 0; i < 12; i++) { const x = x0 + sd * R.r(-1, 16) * u * k, h = R.r(12, 26) * u * k * (1 - Math.abs(x - x0) / (30 * u * k)), lean = sd * R.r(-0.05, 0.25) * h; blade(c, x, 3 * u, h, lean, 0.7 * u * k, o.reed[i % o.reed.length]); if (i % 3 === 0) { c.save(); c.translate(x + lean * 0.96, 3 * u - h * 0.93); c.rotate(lean / h); rrect(c, -1 * u * k, -3.2 * u * k, 2 * u * k, 6.4 * u * k, 1 * u * k, o.cat); c.restore(); } }
    }
  },
  lab(c, S, part, x0, sd, o) {
    const { u, R } = S, k = S.port ? 0.8 : 1.15, [dk, md, lt] = o.cols;
    if (part === 'top') { // a copper pipe elbow with a flange, and a hanging chain
      const pipe = (w2, col) => { c.strokeStyle = col; c.lineWidth = w2 * u * k; c.lineCap = 'butt'; c.lineJoin = 'round'; c.beginPath(); c.moveTo(x0 + sd * 34 * u * k, -4 * u); c.lineTo(x0 + sd * 34 * u * k, 5 * u * k); c.arcTo(x0 + sd * 34 * u * k, 12 * u * k, x0 + sd * 27 * u * k, 12 * u * k, 7 * u * k); c.lineTo(x0 + sd * 9 * u * k, 12 * u * k); c.arcTo(x0 + sd * 3 * u * k, 12 * u * k, x0 + sd * 3 * u * k, 19 * u * k, 6 * u * k); c.lineTo(x0 + sd * 3 * u * k, 44 * u * k); c.stroke(); };
      pipe(5, dk); pipe(3.4, md); c.save(); c.translate(-0.8 * u * k, -0.8 * u * k); pipe(0.8, lt); c.restore();
      for (const [fx, fy, hz2] of [[19, 12, 1], [3, 30, 0]]) rrect(c, x0 + sd * fx * u * k - (hz2 ? 1.2 : 3.4) * u * k, fy * u * k - (hz2 ? 3.4 : 1.2) * u * k, (hz2 ? 2.4 : 6.8) * u * k, (hz2 ? 6.8 : 2.4) * u * k, 0.6 * u, lt);
    } else { // a stack of books and a crate
      let y = 3 * u; const bx = x0 + sd * 2 * u; for (let i = 0; i < 4; i++) { const bw = R.r(11, 15) * u * k, bh = R.r(2.4, 3.4) * u * k, x = bx + sd * R.r(-1, 2) * u - (sd < 0 ? bw : 0); y -= bh; rrect(c, x, y, bw, bh, 0.5 * u, o.books[i % o.books.length]); rect(c, x + (sd > 0 ? bw - 1.6 * u : 0), y + 0.5 * u, 1.6 * u, bh - 1 * u, 'rgba(255,240,210,0.6)'); rect(c, x, y, bw, 0.5 * u, 'rgba(255,255,255,0.2)'); }
      const sp = gearSprite(S.dpr * 0.5, 4 * u * k, 9, md, dk, lt); c.drawImage(sp.cv, bx + sd * 15 * u * k - sp.w / 2, 3 * u - sp.h * 0.8, sp.w, sp.h);
    }
  },
};

// ---------------------------------------------------------------- variants (v5): sibling levels of a world differ
// Levels pass seed = id * 97, so the place inside its world of five picks a grade: time of day, weather or a hue
// shift for the interiors. Applied once, at resize, to the cached layers.
const GRADE = {
  golden: { mul: '#ffe2b6', sky: ['#ffab52', 0.34] },
  dawn: { mul: '#ffe0dc', sky: ['#ffc2a8', 0.36] },
  dusk: { mul: '#e2aabc', sky: ['#ff8a6a', 0.3] },
  overcast: { mul: '#d6dde8', tint: ['#8a94a4', 0.3] },
  moon: { mul: '#8fa2e0', tint: ['#5a78d8', 0.2] },
  deep: { mul: '#bcc6ee' },
  warm: { tint: ['#ff9a4a', 0.3] },
  cool: { tint: ['#4a6aff', 0.32] },
  rose: { tint: ['#ff5aa8', 0.34] },
  jade: { tint: ['#2ad0a0', 0.36] },
  fierce: { mul: '#ffd0bc', tint: ['#ff5a2a', 0.2] },
  tempest: { tint: ['#8a4aff', 0.36] },
};
// no ctx.filter here: a filtered canvas costs milliseconds per blit on some GPUs (measured 8 ms/frame); blend modes
// on a scratch canvas, once, at resize, cost nothing per frame
function gradeLayer(cv, S, g, sky) {
  const t = mkCanvas(cv.width, cv.height), c = t.getContext('2d');
  c.drawImage(cv, 0, 0);
  if (g.tint) { c.globalCompositeOperation = 'color'; c.globalAlpha = g.tint[1]; c.fillStyle = g.tint[0]; c.fillRect(0, 0, t.width, t.height); c.globalAlpha = 1; }
  if (g.mul) { c.globalCompositeOperation = 'multiply'; c.fillStyle = g.mul; c.fillRect(0, 0, t.width, t.height); }
  if (g.sky && sky) { c.globalCompositeOperation = 'source-over'; const k = cv.height / S.H; c.fillStyle = vg(c, S.hz * k * 0.25, S.hz * k, [[0, rgba(g.sky[0], 0)], [1, rgba(g.sky[0], g.sky[1])]]); c.fillRect(0, 0, t.width, S.hz * k); }
  c.globalCompositeOperation = 'destination-in'; c.drawImage(cv, 0, 0);
  // copy the result back: the scratch canvas falls off the GPU path after blend ops, the original stays a fast blit
  const o = cv.getContext('2d'); o.save(); o.setTransform(1, 0, 0, 1, 0, 0); o.globalCompositeOperation = 'copy'; o.globalAlpha = 1; o.drawImage(t, 0, 0); o.restore(); t.width = t.height = 1;
  return cv;
}

// ---------------------------------------------------------------- backdrop
// Layers, back to front (f = parallax depth): sky 0 | far 0.35 | near 1 | top-corner framing 1.6 | the stage (ground
// line) | bottom-corner framing 1.6. setParallax(ox, oy) adds a camera offset in CSS px, scaled by each layer's f.
export function createBackdrop(theme, seed = 1) {
  const th = typeof theme === 'string' ? THEMES.find((x) => x.id === theme) || THEMES[0] : theme || THEMES[0];
  const art = ART[th.id] || ART.farm;
  const P = th.palette;
  const lv = seed > 0 && seed % 97 === 0 ? seed / 97 : 0;
  const LK = lv ? lookOf(lv) : null; // 0.8.17 (road.js): an old level keeps its scenery and time of day at its new number
  const S = { th, P, seed: ((LK ? LK.seed : seed) >>> 0) ^ hash32(th.id), w: 0, h: 0, dpr: 1, layers: [], tf: null, ySign: 1, px: 0, py: 0, lv, vi: LK ? LK.slot : 0 };
  const grade = GRADE[(art.variants || [])[S.vi]] || null;
  let A = null, G = null, FT = null, FB = null, lavaG = null;
  S.tf = (ctx, f) => { // apply layer transform for depth f (0 sky .. 1 near)
    const cam = S.cam, M = S.M, w = S.w, h = S.h;
    const sc = 1 + clamp((cam.zoom || 1) - 1, -0.5, 0.6) * 0.05 * f;
    const lim = Math.max(0, ((w + 2 * M) * sc - w) / 2 - 1), limy = Math.max(0, ((h + 2 * M) * sc - h) / 2 - 1);
    const dx = clamp(-clamp((cam.x || 0) / 5, -1, 1) * M * f + S.px * f, -lim, lim), dy = clamp(clamp((cam.y || 0) / 5, -1, 1) * M * f * S.ySign + S.py * f, -limy, limy);
    const q = S.dpr, ox = sc === 1 ? Math.round((dx - M) * q) / q + M : dx, oy = sc === 1 ? Math.round((dy - M) * q) / q + M : dy; // pixel-snap => 1:1 blits
    ctx.save(); ctx.translate(w / 2 + ox, h / 2 + oy); ctx.scale(sc, sc); ctx.translate(-S.W / 2, -S.H / 2);
  };
  const fOff = () => { const M = S.M, cam = S.cam; return [clamp(-clamp((cam.x || 0) / 5, -1, 1) * M * 1.6 + S.px * 1.6, -2 * M, 2 * M), clamp(clamp((cam.y || 0) / 5, -1, 1) * M * 1.6 * S.ySign + S.py * 1.6, -2 * M, 2 * M)]; };
  const api = {
    theme: th,
    set parallaxYSign(v) { S.ySign = v < 0 ? -1 : 1; },
    crater() { return S.crater && S.M != null ? [S.crater[0] - S.M, S.crater[1] - S.M] : null; }, // 0.8.19 (aggroB): the volcano's mouth on screen (CSS px), for its bombs
    setParallax(ox = 0, oy = 0) { S.px = ox; S.py = oy; },
    // 0.8.10: the pictures of this backdrop (up to three full-screen layers, the light shafts, the corner framing, the
    // stage) go back to the phone before new ones are painted, and when the level cache lets the backdrop go
    dispose() {
      for (const l of S.layers) freeCanvas(l.cv);
      S.layers = [];
      freeCanvas(S.flat); S.flat = null;
      if (S.shaft) freeCanvas(S.shaft.cv); S.shaft = null;
      for (const f of [FT, FB]) if (f) for (const sp of f) if (sp) freeCanvas(sp.cv);
      FT = FB = null;
      if (G && G.sp) freeCanvas(G.sp.cv); G = null;
      if (A && A.sp) for (const sp of A.sp) if (sp) freeCanvas(sp.cv); A = null;
      // whatever else a scene keeps on S (a full-screen ray picture, fog strips, glows made in its prep)
      for (const k in S) { const v = S[k]; if (v && v.cv && v.cv.getContext) { freeCanvas(v.cv); S[k] = null; } else if (v && v.getContext && v.width > 1) { freeCanvas(v); S[k] = null; } }
    },
    resize(w, h, dpr = 1) {
      api.dispose();
      w = Math.max(1, w); h = Math.max(1, h);
      dpr = clamp(dpr || 1, 0.5, 2); const M = Math.round(Math.max(w, h) * 0.03);
      while (dpr > 0.75 && (w + 2 * M) * (h + 2 * M) * dpr * dpr > 2.8e6) dpr -= 0.25;
      Object.assign(S, { w, h, dpr, M, W: w + 2 * M, H: h + 2 * M, u: Math.min(w, h) / 100, port: w / h < 0.8, R0: Math.min(w, h) * 0.45 });
      S.cx = S.W / 2; S.cy = S.H / 2; S.cam = { x: 0, y: 0, zoom: 1 };
      // horizon & ground line in layer coords: the game's floor sits ~88% down the screen
      S.hz = M + h * lerp(0.68, 0.6, clamp((w / h - 0.6) / 1.2, 0, 1)); S.gy = M + h * 0.88; S.by = (k) => lerp(S.hz, S.gy, k);
      S.R = rng(S.seed); S.banners = []; if (art.prep) art.prep(S);
      const at = art.atmo || {};
      const paint = (fns, kind) => {
        let cv = mkCanvas(S.W * dpr, S.H * dpr); const c = cv.getContext('2d', { alpha: kind !== 'sky' });
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        fns.forEach((fn, i) => { S.R = rng(S.seed + 101 * (i + 1) + (kind === 'near' ? 7 : 0)); fn(c, S); });
        S.R = rng(S.seed + 977);
        if (kind !== 'near' && fns.includes(art.far)) atmoFar(c, S, at);
        if (kind === 'near') atmoNear(c, S, at);
        if (grade) { cv = gradeLayer(cv, S, grade, kind !== 'near'); if (kind === 'near') { const c2 = cv.getContext('2d'); c2.setTransform(dpr, 0, 0, dpr, 0, 0); calm(c2, S, art); } }
        else if (kind === 'near') calm(c, S, art);
        return cv;
      };
      const L = [];
      if (art.back) { L.push({ cv: paint([art.sky], 'sky'), f: 0 }); L.push({ cv: paint([art.far], 'far'), f: 0.35 }); }
      else L.push({ cv: paint([art.sky, art.far], 'sky'), f: 0.35 });
      L.push({ cv: paint([art.near], 'near'), f: 1 });
      S.layers = L; S.flat = null;
      // light shafts from the key light (top-left), breathing slowly
      S.shaft = null;
      if (at.shafts) { const [col, a, fx = 0.12, ang = 1.02, spread = 0.75, n = 6] = at.shafts; S.R = rng(S.seed + 55); S.shaft = sprite(Math.min(1, dpr * 0.5), S.W, S.H, (c) => rays(c, S.W * fx, -S.H * 0.12, ang, spread, S.H * 1.3, n, col, a, S.R)); }
      // foreground framing
      FT = FB = null;
      const fr = art.frame;
      if (fr && FRAME[fr.kit]) {
        const fd = Math.max(0.5, dpr * 0.5), kit = FRAME[fr.kit], fw = Math.round((S.port ? 0.36 : 0.26) * w) + 2 * M, fh = Math.round(Math.min(h * 0.4, 46 * S.u)) + 2 * M, bh = Math.round(30 * S.u);
        const tone = (c, cw, ch) => { if (fr.tone) { c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-atop'; c.fillStyle = rgba(fr.tone[0], fr.tone[1]); c.fillRect(0, 0, cw, ch); c.restore(); } };
        const mk = (part, sd, i) => { S.R = rng(S.seed + 300 + i * 17); const hh = part === 'top' ? fh : bh + 6 * S.u; const sp = sprite(fd, fw, hh, (c) => { c.translate(sd > 0 ? 2 * M : fw - 2 * M, part === 'top' ? 2 * M : bh); kit(c, S, part, 0, sd, fr); if (!S.port) { c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'destination-out'; const pw = c.canvas.width, fx = pw * 0.24, x0 = sd > 0 ? pw - fx : 0; const hg = c.createLinearGradient(x0, 0, x0 + fx, 0); hg.addColorStop(sd > 0 ? 0 : 1, 'rgba(0,0,0,0)'); hg.addColorStop(sd > 0 ? 1 : 0, 'rgba(0,0,0,1)'); c.fillStyle = hg; c.fillRect(x0, 0, fx, c.canvas.height); c.restore(); } /* 0.8.25: on a short wide screen (a co-op half, a landscape phone) the inner edge fades too: the kit's puffs were cut off in a hard straight line */ if (part === 'top') { c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'destination-out'; const ph = c.canvas.height; c.fillStyle = vg(c, ph * 0.7, ph, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,1)']]); c.fillRect(0, ph * 0.7, c.canvas.width, ph * 0.3); } }); tone(sp.cv.getContext('2d'), sp.cv.width, sp.cv.height); if (grade) { sp.cv = gradeLayer(sp.cv, S, grade, false); } return sp; };
        if (!fr.noTop) FT = [mk('top', 1, 0), mk('top', -1, 1)];
        if (!fr.noBot) FB = [mk('bot', 1, 2), mk('bot', -1, 3)];
        S.fw = fw; S.fbh = bh;
      }
      A = makeAmbient(th.ambient, S, P, art);
      G = paintStage(S, th, art); if (grade && grade.mul) G.sp.cv = gradeLayer(G.sp.cv, S, { mul: grade.mul }, false);
      lavaG = null;
    },
    draw(ctx, t = 0, cam) {
      if (!S.layers.length) return;
      S.cam = cam || S.cam;
      const L = S.layers;
      if (PERF.low) { // 2026-11-19 Low graphics: every layer (and the light shafts at their mean strength) flattened into ONE picture, one blit a frame, no parallax
        // 2026-11-20 (perf87): the picture is the visible screen only, in the canvas's own device pixels, copied 1:1 at
        // (0, 0) (it was the bigger layer with its margins, scaled and off the pixel grid every frame); the still
        // top-corner framing is baked in too when no animation is drawn between it and the layers
        const m = ctx.getTransform(), d = m.a, pw = Math.round(S.w * d), ph = Math.round(S.h * d), withFT = !!FT && !art.front;
        if (!S.flat || S.flat.width !== pw || S.flat.height !== ph || m.b || m.c || Math.abs(d - m.d) > 1e-6) {
          if (m.b || m.c || Math.abs(d - m.d) > 1e-6 || !(pw > 0 && ph > 0)) { freeCanvas(S.flat); S.flat = null; S.tf(ctx, 0); for (const l of L) ctx.drawImage(l.cv, 0, 0, S.W, S.H); ctx.restore(); if (art.front) art.front(ctx, t, S); if (FT) { const M2 = 2 * S.M; ctx.drawImage(FT[0].cv, -M2, -M2, FT[0].w, FT[0].h); ctx.drawImage(FT[1].cv, S.w - S.fw + M2, -M2, FT[1].w, FT[1].h); } return; }
          const F = S.flat && S.flat.width === pw && S.flat.height === ph ? S.flat : mkCanvas(pw, ph), c = F.getContext('2d', { alpha: false });
          c.setTransform(d, 0, 0, d, 0, 0);
          for (let i = 0; i < L.length; i++) { c.drawImage(L[i].cv, -S.M, -S.M, S.W, S.H); if (i === L.length - 2 && S.shaft) { c.globalAlpha = 0.72; c.drawImage(S.shaft.cv, -S.M, -S.M, S.W, S.H); c.globalAlpha = 1; } }
          if (withFT) { const M2 = 2 * S.M; c.drawImage(FT[0].cv, -M2, -M2, FT[0].w, FT[0].h); c.drawImage(FT[1].cv, S.w - S.fw + M2, -M2, FT[1].w, FT[1].h); }
          if (S.flat && S.flat !== F) freeCanvas(S.flat);
          S.flat = F;
        }
        ctx.save(); ctx.setTransform(1, 0, 0, 1, Math.round(m.e), Math.round(m.f)); ctx.drawImage(S.flat, 0, 0); ctx.restore();
        if (art.front) art.front(ctx, t, S);
        if (FT && !withFT) { const M2 = 2 * S.M; ctx.drawImage(FT[0].cv, -M2, -M2, FT[0].w, FT[0].h); ctx.drawImage(FT[1].cv, S.w - S.fw + M2, -M2, FT[1].w, FT[1].h); }
        return;
      }
      for (let i = 0; i < L.length; i++) {
        S.tf(ctx, L[i].f); ctx.drawImage(L[i].cv, 0, 0, S.W, S.H); ctx.restore();
        if (art.back && i === 0) art.back(ctx, t, S);
        if (i === L.length - 2) { if (S.shaft && !PERF.lite) { S.tf(ctx, 0.2); ctx.globalAlpha = 0.72 + 0.28 * Math.sin(t * 0.45); ctx.drawImage(S.shaft.cv, 0, 0, S.W, S.H); ctx.globalAlpha = 1; ctx.restore(); } if (art.mid) art.mid(ctx, t, S); }
      }
      if (art.front) art.front(ctx, t, S);
      if (FT) { const [ox, oy] = fOff(), M2 = 2 * S.M; ctx.drawImage(FT[0].cv, ox - M2, oy - M2, FT[0].w, FT[0].h); ctx.drawImage(FT[1].cv, S.w - S.fw + M2 + ox, oy - M2, FT[1].w, FT[1].h); }
    },
    drawAmbient(ctx, t = 0, cam) { if (A && A.list.length && !PERF.low) drawAmbientList(ctx, t, A, S); }, // Low graphics: no ambient creatures
    // info (optional): { x, k, nw } = the nest's screen x, px per metre and width in metres, for its contact shadow
    drawGround(ctx, x, y, w, h, t = 0, info) {
      if (!G) return;
      if (th.ground === 'water') return liquid(ctx, x, y, w, h, t, 'water', P);
      if (G.st === 'lava') { // heat shimmering up off the crust
        if (!lavaG) lavaG = vg(ctx, -34 * S.u, 0, [[0, 'rgba(255,90,20,0)'], [1, 'rgba(255,120,30,0.5)']]);
        ctx.save(); ctx.translate(0, y); ctx.globalAlpha = 0.62 + 0.3 * Math.sin(t * 1.3) * Math.sin(t * 0.47); ctx.fillStyle = lavaG; ctx.fillRect(x, -34 * S.u, w, 34 * S.u); ctx.restore();
      }
      if (h > G.D) { ctx.fillStyle = G.base; ctx.fillRect(x, y + G.D - 1, w, h - G.D + 1); }
      ctx.drawImage(G.sp.cv, x, y - G.lift, G.sp.w, G.sp.h);
      if (G.life && !PERF.low && !SCENE_CALM) groundLife(ctx, G.life, x, y - G.lift, t, S.u);
      if (info && info.k > 0) { // the nest sits ON the stage: a tight contact shadow inside a wider soft one
        const rx = info.nw * info.k * 0.6, ry = Math.max(2, info.k * 0.085);
        ctx.fillStyle = 'rgba(0,0,0,0.13)'; ctx.beginPath(); ctx.ellipse(info.x + rx * 0.06, y + ry * 0.5, rx * 1.5, ry * 1.9, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.26)'; ctx.beginPath(); ctx.ellipse(info.x + rx * 0.04, y + ry * 0.3, rx, ry, 0, 0, TAU); ctx.fill();
      }
      if (FB) { const [ox] = fOff(), M2 = 2 * S.M, yy = y - S.fbh + 0.5 * S.u; ctx.drawImage(FB[0].cv, ox - M2, yy, FB[0].w, FB[0].h); ctx.drawImage(FB[1].cv, S.w - S.fw + M2 + ox, yy, FB[1].w, FB[1].h); }
    },
  };
  return api;
}
// aerial perspective on the far layer: everything on it drifts toward the haze colour at the horizon, plus a soft
// bloom band along the horizon itself
function atmoFar(c, S, at) {
  const { W, H, u, hz } = S;
  if (at.haze) { const [col, a, band = 26] = at.haze; c.save(); c.globalCompositeOperation = 'source-atop'; rect(c, 0, 0, W, H, vg(c, hz - band * u * 1.6, S.gy, [[0, rgba(col, a * 0.55)], [0.5, rgba(col, a)], [1, rgba(col, a * 0.35)]])); c.restore(); }
  if (at.bloom) { const [col, a, band = 14] = at.bloom; rect(c, 0, hz - band * u, W, band * 2 * u, vg(c, hz - band * u, hz + band * u, [[0, rgba(col, 0)], [0.5, rgba(col, a)], [1, rgba(col, 0)]])); }
  if (at.sunGlow) { const [col, a, fx, fy, r] = at.sunGlow; glow(c, W * fx, H * fy, r * u, col, a); }
}
// one key light, top-left: the near layer is warmed on its upper-left and falls into shade to the lower-right
function atmoNear(c, S, at) {
  const { W, H } = S, [lc, la] = at.key || ['#fff2cc', 0.14], [sc, sa] = at.shadow || ['#0a0a24', 0.22];
  c.save(); c.globalCompositeOperation = 'source-atop';
  rect(c, 0, 0, W, H, grad(c, 0, 0, W * 0.75, H * 0.9, [[0, rgba(lc, la)], [0.45, rgba(lc, 0)], [0.55, rgba(sc, 0)], [1, rgba(sc, sa)]]));
  c.restore();
}
function calm(c, S, art) {
  const { W, H, R0 } = S, cx = W / 2, cy = H / 2, [vc, va] = art.veil || ['#000000', 0.2], pn = art.punch === undefined ? 0.55 : art.punch;
  c.save(); c.globalCompositeOperation = 'destination-out';
  let g = c.createRadialGradient(cx, cy, R0 * 0.2, cx, cy, R0 * 1.15); g.addColorStop(0, `rgba(0,0,0,${pn})`); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.fillRect(0, 0, W, H); c.restore();
  g = c.createRadialGradient(cx, cy, 0, cx, cy, R0 * 1.35); g.addColorStop(0, rgba(vc, va)); g.addColorStop(0.6, rgba(vc, va * 0.7)); g.addColorStop(1, rgba(vc, 0));
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  const D = Math.hypot(W, H) / 2; g = c.createRadialGradient(cx, cy, D * 0.55, cx, cy, D * 1.05); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.28)');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
}
function liquid(ctx, x, y, w, h, t, st, P) {
  const lava = st === 'lava';
  const top = lava ? '#ffb030' : P.groundTop, bot = P.ground;
  if (lava) { ctx.fillStyle = vg(ctx, y - 30, y, [[0, 'rgba(255,90,20,0)'], [1, 'rgba(255,110,30,0.35)']]); ctx.fillRect(x, y - 30, w, 30); }
  ctx.fillStyle = vg(ctx, y, y + Math.max(h, 1), lava ? [[0, '#ff7a1a'], [0.25, '#d2381a'], [1, '#5a0e0c']] : [[0, top], [1, bot]]);
  const wave = (k, amp, sp) => { ctx.beginPath(); ctx.moveTo(x, y + h); for (let i = 0; i <= w + 16; i += 16) ctx.lineTo(x + i, y + Math.sin((x + i) * 0.035 * k + t * sp) * amp + Math.sin((x + i) * 0.013 + t * sp * 0.6) * amp * 0.6); ctx.lineTo(x + w, y + h); ctx.closePath(); };
  wave(1, 2.2, 1.6); ctx.fill();
  if (lava) {
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.fillStyle = 'rgba(40,10,8,0.55)';
    for (let i = 0; i < 9; i++) { const px = x + wrap(i * 137 + t * 9 * (1 + (i % 3) * 0.3), w + 120) - 60, py = y + 10 + (i * 53 % Math.max(10, h - 14)); ctx.beginPath(); ctx.ellipse(px, py, 28 + (i % 4) * 8, 4 + (i % 3) * 1.5, 0, 0, TAU); ctx.fill(); }
    ctx.strokeStyle = 'rgba(255,220,120,0.8)'; ctx.lineWidth = 1.6; ctx.beginPath();
    for (let i = 0; i <= w + 16; i += 16) ctx.lineTo(x + i, y + 1.5 + Math.sin((x + i) * 0.035 + t * 1.6) * 2.2 + Math.sin((x + i) * 0.013 + t * 0.96) * 1.3);
    ctx.stroke(); ctx.restore();
  } else {
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1.4; ctx.beginPath();
    for (let i = 0; i <= w + 16; i += 16) ctx.lineTo(x + i, y + Math.sin((x + i) * 0.035 + t * 1.6) * 2.2 + Math.sin((x + i) * 0.013 + t * 0.96) * 1.3);
    ctx.stroke();
  }
}
