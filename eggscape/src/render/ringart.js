// Ring art (premium pass): every ring is drawn as a slab of real material seen slightly from above.
//   drop shadow -> side wall (the slab's thickness, extruded straight down the screen) -> top face (material texture,
//   cached per ring on an offscreen canvas) -> crisp outline -> bevel light from the top-left on both edges.
// The top face is EXACTLY the physics band (ri..ro); the wall and shadow only ever show below a ring, never on the
// surface an egg rests on, so nothing about where eggs sit changes.
// One painter serves circles (fast arcs) and the shaped vaults (square / hex / spiral polylines via ringPt).
import { stamp } from './stamp.js';
import { freeCanvas } from './cvfree.js';
import { RING_TH, TAU, rng } from '../sim/geom.js';
import { ringPt, ringSpd, ringReach, ringNormal } from '../sim/shapes.js';

export const LIGHT = { x: -0.6, y: 0.8 }; // the one light: top-left (world space, y up)
export const WALL = 0.09; // m of slab thickness shown under each ring
const PAD_H = 0.11;

// ---------- colour helpers (memoised) ----------
const RGB = new Map();
export function rgbOf(c) {
  let v = RGB.get(c);
  if (v) return v;
  let m = /^#?([0-9a-f]{6})$/i.exec(c || '');
  if (m) { const n = parseInt(m[1], 16); v = [n >> 16, (n >> 8) & 255, n & 255]; }
  else if ((m = /^#?([0-9a-f]{3})$/i.exec(c || ''))) { const n = parseInt(m[1], 16); v = [((n >> 8) & 15) * 17, ((n >> 4) & 15) * 17, (n & 15) * 17]; }
  else if ((m = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/i.exec(c || ''))) v = [+m[1], +m[2], +m[3]];
  else v = [128, 128, 128];
  RGB.set(c, v);
  return v;
}
const MIX = new Map(); // a -> b -> [t, alpha, result, ...]: no key string is built on a hit (mix runs thousands of times a frame)
let MIXN = 0;
export function mix(a, b, t, alpha) {
  let m1 = MIX.get(a);
  if (!m1) MIX.set(a, (m1 = new Map()));
  let list = m1.get(b);
  if (list) {
    const al = alpha == null ? -1 : alpha;
    for (let i = 0; i < list.length; i += 3) if (list[i] === t && list[i + 1] === al) return list[i + 2];
  } else m1.set(b, (list = []));
  const p = rgbOf(a), q = rgbOf(b), r = Math.round(p[0] + (q[0] - p[0]) * t), g = Math.round(p[1] + (q[1] - p[1]) * t), bl = Math.round(p[2] + (q[2] - p[2]) * t);
  const v = alpha == null ? `rgb(${r},${g},${bl})` : `rgba(${r},${g},${bl},${alpha})`;
  if (++MIXN > 4000) { MIX.clear(); MIXN = 0; m1 = new Map(); MIX.set(a, m1); m1.set(b, (list = [])); }
  list.push(t, alpha == null ? -1 : alpha, v);
  return v;
}
export const lighten = (c, t, a) => mix(c, '#ffffff', t, a);
export const darken = (c, t, a) => mix(c, '#000000', t, a);

// ---------- geometry adapters ----------
const STATE = new WeakMap(); // ring -> { memo, cache... }
function stateOf(ring) {
  let s = STATE.get(ring);
  if (!s) STATE.set(ring, (s = { memo: new Map(), canvas: null, key: '', scale: 0 }));
  return s;
}
// 0.8.10: a level that ends gives its ring pictures back (a face and a body per ring, up to 16 MB each on a sharp
// screen) instead of leaving them for the garbage collector. Called with the old sim's rings when a new one is made.
// keep: the rings of the level that is starting. Every other ring that still holds a picture lets it go: the old level's,
// and the rings of level card scenes and demos, which belong to no sim.
const HELD = new Set(); // rings with a picture (strong on purpose: they are let go here, at the next level start)
const RELEASE = []; // 2026-12-11: other ring pictures (render/boardart.js door stamps) go back with these
export function onRingRelease(f) { RELEASE.push(f); }
export function releaseRings(keep) {
  const K = new Set(keep || []);
  for (const f of RELEASE) f(K);
  for (const ring of HELD) {
    if (K.has(ring)) continue;
    HELD.delete(ring);
    const S = STATE.get(ring); if (!S) continue;
    freeCanvas(S.canvas); freeCanvas(S.bcv); if (S.next) { freeCanvas(S.next.cv); S.next = null; } AHEAD.delete(ring);
    S.canvas = null; S.key = ''; S.scale = 0; S.bcv = null; S.bkey = ''; S.body = null; S.memo.clear();
  }
}
// Polyline for a shaped ring at radius rad from a0 to a1 (ends nudged inside so a spiral end stays on its own side).
function poly(ring, rad, a0, a1) {
  const S = stateOf(ring), key = rad.toFixed(4) + '|' + a0.toFixed(5) + '|' + a1.toFixed(5);
  let p = S.memo.get(key);
  if (p) return p;
  const n = Math.max(2, Math.ceil((Math.abs(a1 - a0) * ringReach(ring)) / 0.035)), e = Math.sign(a1 - a0) * 1e-6;
  p = new Float32Array((n + 1) * 2);
  for (let i = 0; i <= n; i++) {
    const a = i === 0 ? a0 + e : i === n ? a1 - e : a0 + ((a1 - a0) * i) / n, q = ringPt(ring, a, rad);
    p[i * 2] = q[0]; p[i * 2 + 1] = q[1];
  }
  if (S.memo.size > 600) S.memo.clear();
  S.memo.set(key, p);
  return p;
}
function trace(ctx, p, move) {
  for (let i = 0; i < p.length; i += 2) { if (i === 0 && move) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[i], p[i + 1]); }
}
// Open path along the ring at radius rad.
export function ringLine(ctx, ring, rad, a0, a1) {
  ctx.beginPath();
  if (!ring.prof) { ctx.arc(0, 0, rad, a0, a1); return; }
  trace(ctx, poly(ring, rad, a0, a1), true);
}
// Closed band between two radii.
export function ringBand(ctx, ring, r0, r1, a0, a1) {
  ctx.beginPath();
  if (!ring.prof) { ctx.arc(0, 0, r1, a0, a1); ctx.arc(0, 0, r0, a1, a0, true); ctx.closePath(); return; }
  trace(ctx, poly(ring, r1, a0, a1), true);
  trace(ctx, poly(ring, r0, a1, a0), false);
  ctx.closePath();
}

// Contiguous live arcs (a spiral never joins across its seam).
export function ringArcs(ring) {
  const arcs = [], seam = ring.prof && ring.prof.kind === 'spiral';
  let cur = null;
  for (const s of ring.segs) {
    if (!s.alive || s.melt > 0) { cur = null; continue; }
    const cut = seam && Math.abs(s.a0 / TAU - Math.round(s.a0 / TAU)) < 1e-6;
    if (cur && !cut && Math.abs(cur[1] - s.a0) < 1e-4) cur[1] = s.a1;
    else { cur = [s.a0, s.a1]; arcs.push(cur); }
  }
  if (!seam && arcs.length > 1) {
    const f = arcs[0], l = arcs[arcs.length - 1];
    if (Math.abs(l[1] - (f[0] + TAU)) < 1e-4) { f[0] = l[0] - TAU; arcs.pop(); }
  }
  return arcs;
}
function liveAt(ring, a) {
  for (const s of ring.segs) if (s.alive && ((a >= s.a0 && a < s.a1) || (a + TAU >= s.a0 && a + TAU < s.a1))) return true;
  return false;
}

// ---------- the static top face (what the cache holds) ----------
const BRASS = '#d39a34', BRASS_DK = '#6b4410', BRASS_LT = '#ffe08a';
const CAP = 0.05; // m: the collar on a cut end

function paintFace(ctx, ring, arcs, col, st, px) {
  const r = ring.r, ri = r - RING_TH / 2, ro = r + RING_TH / 2, mat = st.mat || ring.mat || 'wood';
  const P = (rad, a) => ringPt(ring, a, rad);
  const dot = (rad, a, s) => { const q = P(rad, a); ctx.beginPath(); ctx.arc(q[0], q[1], s, 0, TAU); ctx.fill(); };
  const hair = Math.max(px, 0.009), R = rng(ring.i * 7919 + 13);
  ctx.lineJoin = 'round';
  // gear / motor teeth sit under the face so the band's edge stays clean
  if (ring.motor) {
    for (const [a0, a1] of arcs) {
      const n = Math.max(1, Math.round(((a1 - a0) * ringSpd(ring, (a0 + a1) / 2)) / 0.22));
      for (let i = 0; i < n; i++) {
        const a = a0 + ((a1 - a0) * (i + 0.5)) / n, w = 0.05 / ringSpd(ring, a);
        ctx.beginPath();
        ctx.moveTo(...P(ro - 0.01, a - w)); ctx.lineTo(...P(ro + 0.07, a - w * 0.6)); ctx.lineTo(...P(ro + 0.07, a + w * 0.6)); ctx.lineTo(...P(ro - 0.01, a + w));
        ctx.closePath();
        ctx.fillStyle = darken(col.dark, 0.1); ctx.fill();
        ctx.strokeStyle = darken(col.dark, 0.55); ctx.lineWidth = hair * 1.4; ctx.stroke();
      }
    }
  }
  if (!ring.prof) { if (ring.gearOut) gearTeeth(ctx, ring, ro, 1, hair); if (ring.gearIn) gearTeeth(ctx, ring, ri, -1, hair); }
  for (const [a0, a1] of arcs) {
    // body, with a rounded cross-section: both edges fall away a little, the crown catches light
    ringBand(ctx, ring, ri, ro, a0, a1);
    ctx.globalAlpha = st.alpha || 1;
    ctx.fillStyle = col.base;
    ctx.fill();
    ctx.globalAlpha = 1;
    ringBand(ctx, ring, ri, ri + RING_TH * 0.26, a0, a1);
    ctx.fillStyle = mix(col.dark, col.base, 0.2, 0.34); ctx.fill();
    ringBand(ctx, ring, ro - RING_TH * 0.2, ro, a0, a1);
    ctx.fillStyle = mix(col.dark, col.base, 0.2, 0.2); ctx.fill();
    ringBand(ctx, ring, r - RING_TH * 0.1, r + RING_TH * 0.24, a0, a1);
    ctx.fillStyle = mix(col.light, col.base, 0.15, st.shine ? 0.5 : 0.34); ctx.fill();
  }
  for (const [a0, a1] of arcs) {
    const len = (a1 - a0) * ringSpd(ring, (a0 + a1) / 2), at = (i, n, f = 0.5) => a0 + ((a1 - a0) * (i + f)) / n;
    const seamLines = (n, alpha) => {
      // a cut between pieces: dark line with a lit lip beside it
      const da = 0.012 / ringSpd(ring, (a0 + a1) / 2);
      ctx.lineWidth = Math.max(px * 1.1, 0.014);
      ctx.strokeStyle = darken(col.dark, 0.25, alpha);
      ctx.beginPath();
      for (let i = 1; i < n; i++) { const a = at(i, n, 0); ctx.moveTo(...P(ri, a)); ctx.lineTo(...P(ro, a)); }
      ctx.stroke();
      ctx.strokeStyle = lighten(col.light, 0.3, alpha * 0.5);
      ctx.lineWidth = hair;
      ctx.beginPath();
      for (let i = 1; i < n; i++) { const a = at(i, n, 0) + da; ctx.moveTo(...P(ri + 0.02, a)); ctx.lineTo(...P(ro - 0.02, a)); }
      ctx.stroke();
    };
    const tintPieces = (n, amt) => {
      for (let i = 0; i < n; i++) {
        const v = R();
        ringBand(ctx, ring, ri, ro, at(i, n, 0), at(i, n, 1));
        ctx.fillStyle = v < 0.5 ? darken(col.dark, 0.2, amt * (0.4 + v)) : lighten(col.light, 0.2, amt * (v - 0.2));
        ctx.fill();
      }
    };
    if (mat === 'wood' || !MATS.has(mat)) {
      // planks: each its own tone, grain lines running along it, a nail at each end
      const n = Math.max(1, Math.round(len / 0.55));
      tintPieces(n, 0.2);
      ctx.lineCap = 'round';
      ctx.lineWidth = hair;
      for (let i = 0; i < n; i++) {
        const b0 = at(i, n, 0), b1 = at(i, n, 1), span = b1 - b0;
        for (let j = 0; j < 3; j++) {
          const rad = ri + RING_TH * (0.2 + 0.28 * j + 0.08 * (R() - 0.5)), s0 = b0 + span * (0.06 + 0.25 * R()), s1 = b1 - span * (0.06 + 0.25 * R());
          if (s1 <= s0) continue;
          ctx.strokeStyle = j === 1 ? lighten(col.light, 0.25, 0.4) : darken(col.dark, 0.1, 0.5);
          ringLine(ctx, ring, rad, s0, s1);
          ctx.stroke();
        }
        if (R() < 0.45) { // a knot
          const q = P(r + (R() - 0.5) * 0.05, b0 + span * (0.3 + 0.4 * R()));
          ctx.strokeStyle = darken(col.dark, 0.1, 0.6);
          ctx.beginPath(); ctx.ellipse(q[0], q[1], 0.024, 0.014, ringNormal(ring, b0 + span / 2) + Math.PI / 2, 0, TAU); ctx.stroke();
        }
      }
      seamLines(n, 0.8);
      ctx.fillStyle = darken(col.dark, 0.35);
      for (let i = 0; i < n; i++) for (const f of [0.07, 0.93]) dot(r, at(i, n, f), 0.013);
    } else if (mat === 'stone' || mat === 'bone') {
      const n = Math.max(1, Math.round(len / (st.seam || 0.42)));
      tintPieces(n, mat === 'bone' ? 0.12 : 0.24);
      seamLines(n, mat === 'bone' ? 0.6 : 0.85);
      // pits and chips
      const m = Math.round(len / 0.12);
      for (let i = 0; i < m; i++) {
        const a = a0 + (a1 - a0) * R(), rad = ri + RING_TH * (0.2 + 0.6 * R()), s = 0.007 + 0.009 * R();
        ctx.fillStyle = darken(col.dark, 0.15, 0.45); dot(rad, a, s);
        ctx.fillStyle = lighten(col.light, 0.3, 0.5); const q = P(rad, a); ctx.beginPath(); ctx.arc(q[0] + s * 0.5, q[1] - s * 0.6, s * 0.6, 0, TAU); ctx.fill();
      }
    } else if (mat === 'ice' || mat === 'glass') {
      // frozen-in streaks, a long sheen, hairline cracks
      ctx.lineCap = 'round';
      const n = Math.max(1, Math.round(len / 0.34)), sp = ringSpd(ring, (a0 + a1) / 2);
      for (let i = 0; i < n; i++) {
        const a = at(i, n, 0.2 + 0.6 * R()), w = (0.05 + 0.08 * R()) / sp;
        ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = Math.max(px * 1.2, 0.016);
        ringLine(ctx, ring, ro - RING_TH * 0.3, a - w, a + w); ctx.stroke();
        if (R() < 0.6) {
          const b = at(i, n, R());
          ctx.strokeStyle = mix(col.dark, '#ffffff', 0.15, 0.55); ctx.lineWidth = hair;
          ctx.beginPath(); ctx.moveTo(...P(ri + 0.01, b)); ctx.lineTo(...P(r - 0.01, b + 0.035 / sp)); ctx.lineTo(...P(ro - 0.03, b + 0.01 / sp)); ctx.stroke();
        }
      }
    } else if (mat === 'metal' || mat === 'gold') {
      // plates with a brushed sheen and domed rivets
      const n = Math.max(1, Math.round(len / 0.64));
      seamLines(n, 0.6);
      ctx.lineWidth = hair;
      ctx.strokeStyle = lighten(col.light, 0.5, 0.55);
      ringLine(ctx, ring, r + RING_TH * 0.2, a0, a1); ctx.stroke();
      ctx.strokeStyle = darken(col.dark, 0.2, 0.4);
      ringLine(ctx, ring, r - RING_TH * 0.22, a0, a1); ctx.stroke();
      const m = Math.max(1, Math.round(len / 0.32));
      for (let i = 0; i < m; i++) {
        const q = P(r, at(i, m));
        ctx.fillStyle = darken(col.dark, 0.3); ctx.beginPath(); ctx.arc(q[0], q[1], 0.026, 0, TAU); ctx.fill();
        ctx.fillStyle = mix(col.base, col.light, 0.5); ctx.beginPath(); ctx.arc(q[0], q[1], 0.018, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.arc(q[0], q[1], 0.007, 0, TAU); ctx.fill();
      }
    } else if (mat === 'mushroom') {
      const n = Math.max(1, Math.round(len / 0.3));
      for (let i = 0; i < n; i++) {
        const rad = r + (i % 2 ? 0.025 : -0.02), a = at(i, n), s = i % 3 ? 0.028 : 0.04;
        ctx.fillStyle = mix(col.dark, col.base, 0.3, 0.6); dot(rad - 0.008, a, s);
        ctx.fillStyle = '#fff4ea'; dot(rad, a, s);
      }
    } else if (mat === 'coral') {
      const n = Math.max(1, Math.round(len / 0.17));
      for (let i = 0; i < n; i++) {
        const rad = r + (((i * 7) % 3) - 1) * 0.038, a = at(i, n), s = 0.022 + 0.01 * R();
        ctx.fillStyle = mix(col.dark, col.base, 0.2, 0.7); dot(rad - 0.008, a, s);
        ctx.fillStyle = col.light; dot(rad, a, s);
        ctx.fillStyle = mix(col.dark, col.base, 0.3); dot(rad, a, s * 0.32);
      }
    } else if (mat === 'vine') {
      // two woody strands twisting round each other, rounded leaves lying flat along them (never thorn-like)
      const sp = ringSpd(ring, (a0 + a1) / 2), n = Math.max(2, Math.round(len / 0.05));
      for (const ph of [0, Math.PI]) {
        ctx.strokeStyle = ph ? darken(col.dark, 0.1, 0.65) : lighten(col.light, 0.1, 0.55);
        ctx.lineWidth = Math.max(px, 0.014);
        ctx.beginPath();
        for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n, q = P(r + RING_TH * 0.27 * Math.sin((a - a0) * sp / 0.085 + ph), a); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }
        ctx.stroke();
      }
      const m = Math.max(1, Math.round(len / 0.6));
      for (let i = 0; i < m; i++) {
        const a = at(i, m), q = P(ro - 0.005, a);
        ctx.save();
        ctx.translate(q[0], q[1]);
        ctx.rotate(ringNormal(ring, a) + Math.PI / 2 + (i % 2 ? 0.25 : -0.25));
        ctx.fillStyle = darken(col.dark, 0.2, 0.5);
        ctx.beginPath(); ctx.ellipse(0.006, -0.012, 0.068, 0.042, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = col.light;
        ctx.beginPath(); ctx.ellipse(0, 0, 0.065, 0.04, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = col.dark; ctx.lineWidth = 0.01;
        ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-0.05, 0); ctx.lineTo(0.05, 0); ctx.stroke();
        ctx.restore();
      }
    } else if (mat === 'cloud') {
      const n = Math.max(1, Math.round(len / 0.2));
      for (let i = 0; i < n; i++) { ctx.fillStyle = mix(col.dark, col.base, 0.55, 0.8); dot(ro - 0.035, at(i, n), 0.072 + (i % 3) * 0.015); }
      for (let i = 0; i < n; i++) { ctx.fillStyle = col.light; dot(ro - 0.02, at(i, n), 0.066 + (i % 3) * 0.015); }
    } else if (mat === 'obsidian') {
      // glassy facets and veins of fire
      const sp = ringSpd(ring, (a0 + a1) / 2), n = Math.max(1, Math.round(len / 0.26));
      for (let i = 0; i < n; i++) {
        const a = at(i, n, R()), w = 0.07 / sp;
        ctx.beginPath(); ctx.moveTo(...P(ro - 0.01, a - w)); ctx.lineTo(...P(ro - 0.01, a + w)); ctx.lineTo(...P(r - 0.01, a + w * 0.2)); ctx.closePath();
        ctx.fillStyle = lighten(col.light, 0.2, 0.4); ctx.fill();
      }
      const m = Math.max(1, Math.round(len / 0.5));
      ctx.lineCap = 'round';
      for (const [lw, c] of [[0.034, 'rgba(255,90,20,0.45)'], [0.014, '#ffc04a']]) {
        ctx.strokeStyle = c; ctx.lineWidth = lw;
        ctx.beginPath();
        for (let i = 0; i < m; i++) { const a = at(i, m, 0.3), j1 = (((i * 37) % 7) / 7 - 0.5) * 0.3, j2 = (((i * 53) % 5) / 5 - 0.5) * 0.3; ctx.moveTo(...P(ri + 0.02, a)); ctx.lineTo(...P(r - 0.02, a + j1 / sp)); ctx.lineTo(...P(r + 0.03, a + (j1 + j2 * 0.4) / sp)); ctx.lineTo(...P(ro - 0.02, a + (j1 + j2) / sp)); } // jagged cracks, never chevrons
        ctx.stroke();
      }
    }
    // cut ends: a dark collar with a lit lip, so every gap edge reads as a deliberate, solid end
    const cc = darken(col.dark, 0.3), cl = lighten(col.light, 0.25, 0.9);
    for (const [a, e] of [[a0, 1], [a1, -1]]) {
      const w = (CAP / ringSpd(ring, a + e * 0.01)) * e, b0 = Math.min(a, a + w), b1 = Math.max(a, a + w);
      if (b1 - b0 > (a1 - a0) * 0.45) continue;
      ringBand(ctx, ring, ri - 0.012, ro + 0.012, b0, b1);
      ctx.fillStyle = cc; ctx.fill();
      ringBand(ctx, ring, r - RING_TH * 0.05, ro - 0.012, b0 + (b1 - b0) * 0.22, b1 - (b1 - b0) * 0.22);
      ctx.fillStyle = cl; ctx.globalAlpha = 0.55; ctx.fill(); ctx.globalAlpha = 1;
    }
  }
}
const MATS = new Set(['wood', 'stone', 'ice', 'mushroom', 'glass', 'metal', 'coral', 'vine', 'cloud', 'obsidian', 'bone', 'gold']);

// Brass gear teeth on the meshing face of a geared ring: cut teeth with a lit flank, on a brass rim.
function gearTeeth(ctx, ring, edge, dir, hair) {
  const n = Math.round((TAU * edge) / 0.16), h = 0.085;
  for (const s of ring.segs) {
    if (!s.alive) continue;
    ctx.beginPath();
    ctx.arc(0, 0, dir > 0 ? edge : edge + 0.034, s.a0, s.a1); ctx.arc(0, 0, dir > 0 ? edge - 0.034 : edge, s.a1, s.a0, true); ctx.closePath();
    ctx.fillStyle = BRASS; ctx.fill();
  }
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, w = 0.045 / edge;
    if (!liveAt(ring, a)) continue;
    const e2 = edge + dir * h, e0 = edge - dir * 0.006;
    ctx.beginPath();
    ctx.moveTo(e0 * Math.cos(a - w), e0 * Math.sin(a - w));
    ctx.lineTo(e2 * Math.cos(a - w * 0.55), e2 * Math.sin(a - w * 0.55));
    ctx.lineTo(e2 * Math.cos(a + w * 0.55), e2 * Math.sin(a + w * 0.55));
    ctx.lineTo(e0 * Math.cos(a + w), e0 * Math.sin(a + w));
    ctx.closePath();
    ctx.fillStyle = BRASS; ctx.fill();
    ctx.strokeStyle = BRASS_DK; ctx.lineWidth = hair * 1.5; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(edge * Math.cos(a - w * 0.5), edge * Math.sin(a - w * 0.5));
    ctx.lineTo((edge + dir * h * 0.82) * Math.cos(a - w * 0.3), (edge + dir * h * 0.82) * Math.sin(a - w * 0.3));
    ctx.strokeStyle = BRASS_LT; ctx.lineWidth = hair * 1.2; ctx.stroke();
  }
}

// ---------- cache ----------
export const ringCache = { on: true, builds: 0 };
function faceKey(ring, col) {
  let h = 7;
  for (const s of ring.segs) h = (h * 31 + (s.alive && !(s.melt > 0) ? 1 : 0)) | 0;
  return h + '|' + col.base + '|' + col.dark + '|' + (ring.mat || '') + '|' + (ring.motor ? 1 : 0) + (ring.gearOut ? 1 : 0) + (ring.gearIn ? 1 : 0);
}
function faceCanvas(ring, arcs, col, st, scale) {
  const S = stateOf(ring), key = faceKey(ring, col);
  const half = (ring.prof ? ringReach(ring) : ring.r) + RING_TH / 2 + 0.14;
  if (S.canvas && S.key === key && scale <= S.scale * 1.04 && scale > S.scale * 0.6) return S;
  if (typeof document === 'undefined') return null;
  scale *= 1.15; // headroom: the camera eases in and out all the time, rebuild only on a real zoom
  let sc = scale;
  const MAX = 1600;
  if (2 * half * sc > MAX) sc = MAX / (2 * half);
  const size = Math.ceil(2 * half * sc);
  const cv = S.canvas || document.createElement('canvas');
  cv.width = size; cv.height = size;
  const c = cv.getContext('2d');
  if (!c) return null;
  c.setTransform(sc, 0, 0, sc, size / 2, size / 2);
  paintFace(c, ring, arcs, col, st, 1 / sc);
  S.canvas = cv; S.key = key; S.scale = scale; S.half = size / 2 / sc;
  HELD.add(ring);
  ringCache.builds++;
  return S;
}

// ---------- the ring body (called with ctx in world space, not rotated) ----------
// up: the water world, where eggs float up and rest on the underside of a ring: the slab's wall shows above the face
// (seen from below), so it never covers the surface an egg rests on.
// 2026-11-19 speed pass (mykee: rings "stuck" on a 2-3 year old phone): the whole slab (shadow, wall, outline, face,
// bevel: ~10 thick strokes per ring) is painted once onto an offscreen canvas and stamped each frame, rotated. The
// shadow and wall hang straight DOWN the screen, so a stamp turned away from the angle it was painted at would swing
// them round; it is repainted once the ring has turned BODY.turn rad from that angle (0.2 rad: the wall is off by
// under a pixel). A still ring is never repainted; a turning one a few times a second instead of every frame.
export const bodyCache = { on: true, builds: 0, turn: 0.2, ahead: 1, swaps: 0 }; // ahead: pictures painted ahead (a count; 0 turns it off)
export function drawRingBody(ctx, ring, col, st, k, up) {
  const A = ring.body.getAngle(), arcs = ringArcs(ring);
  if (bodyCache.on && ringCache.on && typeof document !== 'undefined' && ctx.getTransform) {
    let B = null;
    try { const m = ctx.getTransform(); B = bodyCanvas(ring, arcs, col, st, k, up, A, Math.hypot(m.a, m.b)); } catch (e) { B = null; }
    if (B) {
      ctx.save(); ctx.rotate(A - B.A); ctx.drawImage(B.canvas, -B.half, -B.half, B.half * 2, B.half * 2); ctx.restore();
      return arcs;
    }
  }
  paintBody(ctx, ring, arcs, col, st, k, up, A);
  return arcs;
}
// 2026-12-11 ring stutter (mykee: "rings feel jitterish and clunky" from about level 15 on, in co-op too): the re-bake
// of a turning ring's body was a whole slab painted in ONE frame, every 0.2 rad (a dropped frame every few frames while
// a ring turns: measured +14 ms a bake frame on level 3, +20 ms on level 18 at a phone's speed). Now, while a ring
// turns, the NEXT picture (half a step further along the way it turns) is painted beside the shown one, one layer a
// frame (shadow, walls, top, bevel), and swapped in when the ring gets there. A ring that turns faster than that, a
// zoom or a broken piece still bakes at once, as before.
const LAYERS = 4;
function bodyBox(ring, scale, cv) {
  const half = (ring.prof ? ringReach(ring) : ring.r) + RING_TH / 2 + 0.34;
  let sc = scale * 1.15; // the same headroom as the face: the camera eases in and out, rebuild only on a real zoom
  const MAX = 2048;
  if (2 * half * sc > MAX) sc = MAX / (2 * half);
  let size = Math.ceil(2 * half * sc), grow = false;
  // 2026-11-20 speed: keep the canvas we have when it is big enough (resizing it reallocates the picture on the graphics
  // chip, a hitch on a phone, and the camera's small zooms used to resize it 1-3 times a second); grow in steps of 64
  if (cv && cv.width >= size && cv.width <= size * 1.45 && cv.width === cv.height) { size = cv.width; sc = size / (2 * half); }
  else { size = Math.min(MAX, Math.ceil(size / 64) * 64); sc = size / (2 * half); grow = true; }
  return { half, sc, size, grow };
}
function bodyCanvas(ring, arcs, col, st, k, up, A, scale) {
  const S = stateOf(ring), key = faceKey(ring, col) + '|' + (up ? 1 : 0) + '|' + (st.alpha || 1) + '|' + (st.shine ? 1 : 0);
  let d = A - S.bA; d -= Math.round(d / TAU) * TAU;
  const turn = bodyCache.turn, fits = (bscale, bhi) => scale <= bhi * 1.04 && scale > bscale * 0.6;
  if (S.bcv && S.bkey === key && fits(S.bscale, S.bhi)) {
    const N = S.next;
    if (N && N.step >= LAYERS && N.key === key && fits(N.bscale, N.bhi)) { // the next picture is ready: take it once it is nearer
      let dn = A - N.A; dn -= Math.round(dn / TAU) * TAU;
      if (Math.abs(dn) < Math.abs(d)) { swapNext(S); return S.body; }
    }
    if (Math.abs(d) < turn) {
      const w = bodyCache.ahead && ring.body.getAngularVelocity ? ring.body.getAngularVelocity() : 0;
      if (Math.abs(w) > 0.05) paintAhead(S, ring, arcs, col, st, k, up, A, Math.sign(w), scale, key);
      return S.body;
    }
  }
  // tools/perf87/why.cjs sets bodyCache.why = {} to count why sprites re-bake (off by default: null)
  if (bodyCache.why) { const w = !S.bcv ? 'new' : S.bkey !== key ? 'key' : Math.abs(d) >= turn ? 'turn' : 'scale'; bodyCache.why[w] = (bodyCache.why[w] || 0) + 1; if (w === 'key') bodyCache.why[S.bkey + ' -> ' + key] = 1; if (w === 'scale') bodyCache.why['sc ' + (scale / S.bscale).toFixed(2)] = 1; }
  const cv = S.bcv || document.createElement('canvas'), B = bodyBox(ring, scale, cv);
  if (B.grow) { cv.width = B.size; cv.height = B.size; }
  const c = cv.getContext('2d');
  if (!c) return null;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, B.size, B.size);
  c.setTransform(B.sc, 0, 0, B.sc, B.size / 2, B.size / 2);
  paintBody(c, ring, arcs, col, st, k, up, A);
  // 2026-11-20 (perf87): zooming OUT is judged against the scale asked for, not the scale of a larger canvas kept from
  // before (that one can be up to 1.45x bigger, so a slow zoom-out failed the 0.6 test on EVERY frame: levels 27 and
  // 44 re-baked a ring body ~50 times a second while the camera eased out); zooming IN against the sharper of the two
  S.bcv = cv; S.bkey = key; S.bscale = scale * 1.15; S.bhi = Math.max(B.sc, scale * 1.15); S.bA = A; S.body = { canvas: cv, half: B.size / 2 / B.sc, A };
  if (S.next) S.next.step = 0; // (painted for a picture that is gone: start again)
  HELD.add(ring);
  bodyCache.builds++;
  return S.body;
}
const AHEAD = new Set(); // rings holding a second picture, the most recently turned last
// one layer of the next picture on the ring's second canvas. It is painted one step (bodyCache.turn) past the shown one
// as seen from where the ring will be when it is swapped in (half way between the two): 1.5 steps ahead of the ring
// when it starts. dir: the way the ring turns.
function paintAhead(S, ring, arcs, col, st, k, up, A, dir, scale, key) {
  let N = S.next;
  if (!N) S.next = N = { cv: null, step: 0, A: 0, key: '', bscale: 0, bhi: 0, sc: 0, size: 0 };
  // a second picture only for the rings turning lately (one or two at a time per player): graphics memory stays as it was
  if (!AHEAD.has(ring)) { AHEAD.add(ring); if (AHEAD.size > 4) { const r0 = AHEAD.values().next().value, S0 = STATE.get(r0); AHEAD.delete(r0); if (S0 && S0.next) { freeCanvas(S0.next.cv); S0.next = null; } } }
  else { AHEAD.delete(ring); AHEAD.add(ring); }
  let dn = N.A - A; dn -= Math.round(dn / TAU) * TAU;
  if (N.step > 0 && (N.key !== key || dn * dir <= 0)) N.step = 0; // (changed, or the ring turned back or past it: start again)
  if (N.step >= LAYERS || typeof document === 'undefined') return;
  if (N.step === 0) {
    const cv = N.cv || document.createElement('canvas'), B = bodyBox(ring, scale, cv);
    if (B.grow) { cv.width = B.size; cv.height = B.size; }
    const c = cv.getContext('2d');
    if (!c) return;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, B.size, B.size);
    Object.assign(N, { cv, A: A + dir * bodyCache.turn * 1.5, key, bscale: scale * 1.15, bhi: Math.max(B.sc, scale * 1.15), sc: B.sc, size: B.size });
  }
  const c = N.cv.getContext('2d');
  c.setTransform(N.sc, 0, 0, N.sc, N.size / 2, N.size / 2);
  paintBody(c, ring, arcs, col, st, k, up, N.A, N.step);
  N.step++;
  if (N.step >= LAYERS) bodyCache.ahead++;
}
function swapNext(S) {
  const N = S.next, old = S.bcv;
  S.bcv = N.cv; S.bkey = N.key; S.bscale = N.bscale; S.bhi = N.bhi; S.bA = N.A; S.body = { canvas: N.cv, half: N.size / 2 / N.sc, A: N.A };
  N.cv = old; N.step = 0;
  bodyCache.swaps++;
}
function paintBody(ctx, ring, arcs, col, st, k, up, A, part = -1) { // part: one layer only (0 shadow, 1 walls, 2 top, 3 bevel), -1 all
  const r = ring.r, ri = r - RING_TH / 2, ro = r + RING_TH / 2, px = 1 / k;
  const glassy = (st.alpha || 1) < 1;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  const all = part < 0;
  // soft drop shadow on whatever is behind the vault (two stacked strokes: a cheap penumbra, no blur)
  if (all || part === 0) {
  ctx.save();
  ctx.translate(0.07, -0.17);
  ctx.rotate(A);
  ctx.strokeStyle = 'rgba(6,4,14,0.13)';
  ctx.lineWidth = RING_TH + 0.16;
  for (const [a0, a1] of arcs) { ringLine(ctx, ring, r, a0, a1); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(6,4,14,0.2)';
  ctx.lineWidth = RING_TH + 0.04;
  for (const [a0, a1] of arcs) { ringLine(ctx, ring, r, a0, a1); ctx.stroke(); }
  ctx.restore();
  }
  // the slab's side wall, straight down the screen
  const ol = Math.max(1.3 * px, 0.02), edge = darken(col.dark, 0.5), wall = mix(col.dark, '#120a10', 0.28);
  if (all || part === 1) {
  ctx.save();
  ctx.translate(0, up ? WALL : -WALL);
  ctx.rotate(A);
  ctx.strokeStyle = edge;
  ctx.lineWidth = RING_TH + ol * 2;
  ctx.globalAlpha = glassy ? 0.75 : 1;
  for (const [a0, a1] of arcs) { ringLine(ctx, ring, r, a0, a1); ctx.stroke(); }
  ctx.strokeStyle = wall;
  ctx.lineWidth = RING_TH;
  for (const [a0, a1] of arcs) { ringLine(ctx, ring, r, a0, a1); ctx.stroke(); }
  ctx.restore();
  ctx.save();
  ctx.translate(0, up ? WALL / 2 : -WALL / 2);
  ctx.rotate(A);
  ctx.globalAlpha = glassy ? 0.75 : 1;
  ctx.strokeStyle = wall;
  ctx.lineWidth = RING_TH;
  for (const [a0, a1] of arcs) { ringLine(ctx, ring, r, a0, a1); ctx.stroke(); }
  ctx.restore();
  }
  if (!(all || part >= 2)) return;
  ctx.save();
  ctx.rotate(A);
  if (all || part === 2) {
  // outline first (the face covers its inner half, leaving a crisp dark edge outside the band)
  ctx.strokeStyle = edge;
  ctx.lineWidth = RING_TH + ol * 2;
  for (const [a0, a1] of arcs) { ringLine(ctx, ring, r, a0, a1); ctx.stroke(); }
  // top face
  let S = null;
  if (ringCache.on) {
    const m = ctx.getTransform ? ctx.getTransform() : null, scale = m ? Math.hypot(m.a, m.b) : k;
    try { S = faceCanvas(ring, arcs, col, st, scale); } catch (e) { S = null; }
  }
  if (S && S.canvas) ctx.drawImage(S.canvas, -S.half, -S.half, S.half * 2, S.half * 2);
  else paintFace(ctx, ring, arcs, col, st, px);
  }
  if (!(all || part === 3)) { ctx.restore(); return; }
  // bevel light: the outer edge is lit where it faces the light, the inner edge where it faces away from the centre's
  // shadow; a world-space linear gradient along the light direction is exactly the Lambert term on a circle
  const R = (ring.prof ? ringReach(ring) : r) + RING_TH, lx = LIGHT.x * Math.cos(-A) - LIGHT.y * Math.sin(-A), ly = LIGHT.x * Math.sin(-A) + LIGHT.y * Math.cos(-A);
  const hi = st.shine ? 0.95 : 0.8;
  const g1 = ctx.createLinearGradient(lx * R, ly * R, -lx * R, -ly * R);
  g1.addColorStop(0, `rgba(255,255,255,${hi})`); g1.addColorStop(0.42, 'rgba(255,255,255,0.22)'); g1.addColorStop(0.6, 'rgba(0,0,0,0.05)'); g1.addColorStop(1, 'rgba(10,4,16,0.42)');
  const g2 = ctx.createLinearGradient(-lx * R, -ly * R, lx * R, ly * R);
  g2.addColorStop(0, `rgba(255,255,255,${hi * 0.8})`); g2.addColorStop(0.42, 'rgba(255,255,255,0.14)'); g2.addColorStop(0.6, 'rgba(0,0,0,0.08)'); g2.addColorStop(1, 'rgba(10,4,16,0.5)');
  const bw = Math.max(1.2 * px, RING_TH * 0.2);
  const dim = rgbOf(col.base), dark = dim[0] * 0.3 + dim[1] * 0.59 + dim[2] * 0.11 < 95;
  ctx.lineWidth = bw;
  for (const [a0, a1] of arcs) {
    const c0 = CAP / ringSpd(ring, a0 + 0.01), c1 = CAP / ringSpd(ring, a1 - 0.01);
    if (a1 - a0 < (c0 + c1) * 1.2) continue;
    if (dark) { ctx.strokeStyle = lighten(col.light, 0.15, 0.6); ctx.lineWidth = Math.max(px, 0.018); ringLine(ctx, ring, ro - 0.012, a0 + c0, a1 - c1); ctx.stroke(); ctx.lineWidth = bw; } // dark stone on a dark world: a constant rim keeps the silhouette
    ctx.strokeStyle = g1; ringLine(ctx, ring, ro - bw / 2, a0 + c0, a1 - c1); ctx.stroke();
    ctx.strokeStyle = g2; ringLine(ctx, ring, ri + bw / 2, a0 + c0, a1 - c1); ctx.stroke();
  }
  ctx.restore();
}

// Charring where fire is working on a piece (dynamic, over the face). ctx rotated to the ring.
export function drawRingBurn(ctx, ring) {
  const ri = ring.r - RING_TH / 2, ro = ring.r + RING_TH / 2;
  for (const s of ring.segs) {
    if (!s.alive || s.burn <= 0) continue;
    ringBand(ctx, ring, ri, ro, s.a0, s.a1);
    ctx.fillStyle = '#1b0f08';
    ctx.globalAlpha = Math.min(0.85, s.burn * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

// ---------- sponge pads: a fat foam cushion wrapped round the ring; eggs sink into it, it jiggles on a hit ----------
// ctx rotated to the ring. eggs: world positions.
const PADS = new WeakMap(); // ring -> { A: angle the pad stamp was painted at, ver }
const PADC = new WeakMap(); // ring -> Map(run key -> static look: geometry + Path2D shapes, rebuilt only when an egg presses or a hit wobbles)
export function drawPads(ctx, ring, theme, px, t, eggs, simT) {
  const runs = [];
  let cur = null;
  for (const s of ring.segs) {
    if (!s.alive || !s.pad) { cur = null; continue; }
    if (cur && Math.abs(cur.a1 - s.a0) < 1e-4) { cur.a1 = s.a1; cur.segs.push(s); } else runs.push((cur = { a0: s.a0, a1: s.a1, segs: [s] }));
  }
  if (!runs.length) return;
  const r = ring.r, ri = r - RING_TH / 2, ro = r + RING_TH / 2 + 0.03, A = ring.body.getAngle();
  const cA = Math.cos(-A), sA = Math.sin(-A);
  const near = eggs.map((e) => ({ x: e.x * cA - e.y * sA, y: e.x * sA + e.y * cA }));
  const base = theme?.palette?.sponge || '#ffd257';
  const lit = lighten(base, 0.45), deep = mix(base, '#b0600a', 0.55), line = mix(base, '#4a2600', 0.8);
  const softC = mix(deep, base, 0.2, 0.55), hiC = lighten(base, 0.5, 0.7), lipC = lighten(base, 0.6, 0.6), holeC = mix(deep, '#5a2c00', 0.35, 0.8);
  const P = (rad, a) => ringPt(ring, a, rad);
  const dx = -Math.sin(A) * 0.06, dy = -Math.cos(A) * 0.06; // world-down in ring space: the cushion's thickness
  let cache = PADC.get(ring);
  if (!cache) PADC.set(ring, (cache = new Map()));
  let dynAny = false, bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
  for (const Rn of runs) {
    const ck = Rn.a0.toFixed(5) + '|' + Rn.a1.toFixed(5), n = Math.max(6, Math.ceil(((Rn.a1 - Rn.a0) * (ring.prof ? ringReach(ring) : r)) / 0.03));
    let C = cache.get(ck);
    if (!C || C.n !== n) {
      // static part: sample points, the resting heights, the pore paths (none of it depends on eggs or the ring's angle)
      C = { n, s0: [], h0: [], bump: [], ed: [], out: [], pores: null, look: null, dyn: true, ver: 0 };
      for (let i = 0; i <= n; i++) {
        const th = Rn.a0 + ((Rn.a1 - Rn.a0) * i) / n, sp = ringSpd(ring, th), ed = Math.min(th - Rn.a0, Rn.a1 - th) * sp;
        const bump = Math.abs(Math.sin(((th - Rn.a0) * sp * Math.PI) / 0.24));
        let h = PAD_H + 0.03 * bump;
        if (ed < 0.1) h *= 0.25 + 0.75 * Math.sqrt(ed / 0.1);
        C.s0.push(P(ri - 0.27, th)); C.h0.push(h); C.bump.push(bump); C.ed.push(ed);
        C.out.push(P(ro + 0.014 * bump * Math.min(1, ed / 0.1), th));
      }
      const lip = new Path2D(), hole = new Path2D();
      const pr = rng(Math.round(Rn.a0 * 1000) + ring.i * 97), pn = Math.ceil(((Rn.a1 - Rn.a0) * r) / 0.05);
      for (let i = 0; i < pn; i++) {
        const th = Rn.a0 + (0.04 + 0.92 * pr()) * (Rn.a1 - Rn.a0), q = P(ro - 0.04 - pr() * (ro - ri + PAD_H - 0.09), th), sz = 0.011 + pr() * 0.013;
        lip.moveTo(q[0] + sz, q[1]); lip.arc(q[0], q[1], sz, 0, TAU);
        hole.moveTo(q[0] + sz * 0.85, q[1]); hole.arc(q[0], q[1], sz * 0.85, 0, TAU);
      }
      C.pores = { lip, hole };
      // 2026-11-20 (perf87): the run's bounding box, once (it was measured again every frame, and the egg test below
      // walked every sample point for every egg: ~80 KB of garbage a frame on a phone's unoptimised first pass)
      C.bx0 = 1e9; C.by0 = 1e9; C.bx1 = -1e9; C.by1 = -1e9;
      for (const L of [C.out, C.s0]) for (const q of L) { if (q[0] < C.bx0) C.bx0 = q[0]; if (q[0] > C.bx1) C.bx1 = q[0]; if (q[1] < C.by0) C.by0 = q[1]; if (q[1] > C.by1) C.by1 = q[1]; }
      cache.set(ck, C);
    }
    // does anything press or wobble this run right now?
    let dyn = false;
    for (const seg of Rn.segs) { const d = simT - seg.hitT; if (d >= 0 && d < 0.6) { dyn = true; break; } }
    if (!dyn && near.length) {
      for (let j = 0; j < near.length && !dyn; j++) {
        const qx = near[j].x, qy = near[j].y;
        if (qx < C.bx0 - 0.3 || qx > C.bx1 + 0.3 || qy < C.by0 - 0.3 || qy > C.by1 + 0.3) continue; // nowhere near this run
        for (let i = 0; i <= n; i++) { const s0 = C.s0[i], ex = qx - s0[0], ey = qy - s0[1]; if (ex * ex + ey * ey < 0.09) { dyn = true; break; } }
      }
    }
    Rn.C = C; Rn.dyn = dyn; Rn.n = n; dynAny = dynAny || dyn;
    if (C.bx0 < bx0) bx0 = C.bx0; if (C.bx1 > bx1) bx1 = C.bx1; if (C.by0 < by0) by0 = C.by0; if (C.by1 > by1) by1 = C.by1;
  }
  // 2026-11-20 speed: a pad nothing presses is stamped (painted once per 0.2 rad of turn, see stamp.js)
  const paintRuns = (ctx) => {
    for (const Rn of runs) {
      const C = Rn.C, dyn = Rn.dyn, n = Rn.n;
    let L = C.look;
      if (dyn || !L) {
        const top = new Array(n + 1);
        for (let i = 0; i <= n; i++) {
          const th = Rn.a0 + ((Rn.a1 - Rn.a0) * i) / n;
          let h = C.h0[i];
          const s0 = C.s0[i];
          for (const q of near) { const d = Math.hypot(q.x - s0[0], q.y - s0[1]); if (d < 0.3) h -= 0.085 * (1 - d / 0.3) * (1 - d / 0.3); }
          const seg = Rn.segs[Math.min(Rn.segs.length - 1, Math.floor(((th - Rn.a0) / (Rn.a1 - Rn.a0)) * Rn.segs.length))], dt = simT - seg.hitT;
          if (dt >= 0 && dt < 0.6) h += Math.min(0.045, seg.hitV * 0.009) * Math.exp(-dt * 7) * Math.sin(dt * 45 + th * 12);
          top[i] = P(ri - Math.max(0.015, h), th);
        }
        const out = C.out;
        const shape = new Path2D(), topLine = new Path2D(), outLine = new Path2D(), crest = new Path2D();
        for (let i = 0; i <= n; i++) { if (i) { shape.lineTo(out[i][0], out[i][1]); outLine.lineTo(out[i][0], out[i][1]); } else { shape.moveTo(out[i][0], out[i][1]); outLine.moveTo(out[i][0], out[i][1]); } }
        for (let i = n; i >= 0; i--) { shape.lineTo(top[i][0], top[i][1]); if (i === n) topLine.moveTo(top[i][0], top[i][1]); else topLine.lineTo(top[i][0], top[i][1]); }
        shape.closePath();
        for (let i = 1; i < n; i++) { const x = top[i][0] * 0.82 + out[i][0] * 0.18, y = top[i][1] * 0.82 + out[i][1] * 0.18; if (i > 1) crest.lineTo(x, y); else crest.moveTo(x, y); }
        L = { shape, topLine, outLine, crest };
        if (!dyn) C.look = L; // resting look: keep it
      }
      if (dyn) C.look = null;
      ctx.lineJoin = 'round';
      // thickness (darker foam below) with its outline
      ctx.translate(dx, dy);
      ctx.fillStyle = deep; ctx.fill(L.shape);
      ctx.strokeStyle = line; ctx.lineWidth = Math.max(2.4 * px, 0.03); ctx.stroke(L.shape);
      ctx.translate(-dx / 2, -dy / 2);
      ctx.fillStyle = deep; ctx.fill(L.shape);
      ctx.translate(-dx / 2, -dy / 2);
      // top face
      ctx.strokeStyle = line; ctx.lineWidth = Math.max(2.4 * px, 0.03); ctx.stroke(L.shape);
      ctx.fillStyle = base; ctx.fill(L.shape);
      ctx.save();
      ctx.clip(L.shape);
      // soft form: light on the puffy inner face, warm shade where it tucks under the ring's outer side
      ctx.lineCap = 'round';
      ctx.strokeStyle = softC; ctx.lineWidth = 0.1; ctx.stroke(L.outLine);
      ctx.strokeStyle = hiC; ctx.lineWidth = 0.085; ctx.stroke(L.topLine);
      // pores: dark hole, light lower lip (pressed into the foam)
      ctx.fillStyle = lipC;
      ctx.translate(dx * 0.1, dy * 0.1); ctx.fill(C.pores.lip); ctx.translate(-dx * 0.1, -dy * 0.1);
      ctx.fillStyle = holeC; ctx.fill(C.pores.hole);
      ctx.restore();
      // crisp crest highlight along the puffy edge
      ctx.strokeStyle = 'rgba(255,252,225,0.95)';
      ctx.lineWidth = Math.max(1.3 * px, 0.016);
      ctx.lineCap = 'round';
      ctx.stroke(L.crest);
  }
  };
  if (!dynAny) {
    let ps = PADS.get(ring);
    let d = A - (ps ? ps.A : A); d -= Math.round(d / TAU) * TAU;
    if (!ps || Math.abs(d) > 0.2) PADS.set(ring, (ps = { A, ver: (ps ? ps.ver : 0) + 1 }));
    const key = runs.map((Rn) => Rn.a0.toFixed(4) + ':' + Rn.a1.toFixed(4)).join(',') + '|' + base + '|' + ps.ver;
    if (stamp(ctx, ring, key, bx0 - 0.15, by0 - 0.15, bx1 + 0.15, by1 + 0.15, paintRuns)) return;
  }
  paintRuns(ctx);

}
