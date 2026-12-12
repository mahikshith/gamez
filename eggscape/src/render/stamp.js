// Stamps (2026-11-20 speed pass, mykee: still stutters on real phones). A picture that does not change from frame to
// frame (the nest's straw, a resting sponge pad) is painted ONCE onto its own small canvas, in the drawing's own units,
// and then copied each frame with one drawImage. On a phone one copy costs a fraction of the dozens of curved strokes,
// clips and gradients it replaces. The stamp is repainted only when its key changes or the camera zooms in past it.
//
//   stamp(ctx, slot, key, x0, y0, x1, y1, paint)  -> true when it drew the stamp
//     slot   any object or string the stamp belongs to (one canvas per slot)
//     key    anything that changes the picture (colours, state): a different key repaints
//     box    x0..x1, y0..y1 in the drawing's units (the current transform's space)
//     paint  (c) => draw the picture on context c, in the same units
import { freeCanvas } from './cvfree.js';
const SL = new Map();
const MAX = 2048;
export const stampStats = { builds: 0, on: true };
export function stamp(ctx, slot, key, x0, y0, x1, y1, paint) {
  if (!stampStats.on || typeof document === 'undefined' || !ctx.getTransform) return false;
  const m = ctx.getTransform(), sc = Math.hypot(m.a, m.b) || 1;
  const bw = x1 - x0, bh = y1 - y0;
  if (!(bw > 0 && bh > 0)) return false;
  let S = SL.get(slot);
  if (!S || S.key !== key || sc > S.sc * 1.06 || sc < S.sc * 0.5) {
    let s = sc * 1.12; // headroom: the camera's small zooms do not repaint it
    if (bw * s > MAX || bh * s > MAX) s = MAX / Math.max(bw, bh);
    const W = Math.max(2, Math.ceil(bw * s)), H = Math.max(2, Math.ceil(bh * s));
    const cv = (S && S.cv) || document.createElement('canvas');
    if (cv.width < W || cv.height < H || cv.width > W * 1.6 || cv.height > H * 1.6) { cv.width = W; cv.height = H; }
    const c = cv.getContext('2d');
    if (!c) return false;
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, cv.width, cv.height);
    const sx = cv.width / bw, sy = cv.height / bh;
    c.setTransform(sx, 0, 0, sy, -x0 * sx, -y0 * sy);
    paint(c);
    S = { cv, key, sc: Math.max(sx, sy) };
    SL.set(slot, S);
    if (SL.size > 64) { const first = SL.keys().next().value; if (first !== slot) { freeCanvas(SL.get(first).cv); SL.delete(first); } }
    stampStats.builds++;
  }
  S.gen = GEN;
  ctx.drawImage(S.cv, x0, y0, bw, bh);
  return true;
}
// 0.8.10: at each level start the stamps nobody drew since the last level start (the old level's pads, nests, props)
// give their pictures back. Slots are often objects of the old level, so they would otherwise sit here until 64 newer
// ones pushed them out, and their canvases until the garbage collector ran.
let GEN = 1;
export function stampSweep() {
  for (const [slot, S] of SL) if ((S.gen || 0) < GEN) { freeCanvas(S.cv); SL.delete(slot); }
  GEN++;
}
export function dropStamp(slot) { SL.delete(slot); }
// 2026-12-11 ring stutter pass: a small fixed picture baked once per key at s device pixels per drawing unit (a
// one-way chevron, a door assembly). Returns the canvas, or null when there is no canvas here. cache: a Map of the
// caller's (bounded: the oldest picture goes past `cap`).
export function bakeSprite(cache, key, W, H, s, paint, cap = 96) {
  let cv = cache.get(key);
  if (cv) return cv;
  if (!stampStats.on || typeof document === 'undefined') return null;
  W = Math.ceil(W * s); H = Math.ceil(H * s);
  if (!(W >= 1 && H >= 1) || W > MAX || H > MAX) return null;
  cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  if (!c) return null;
  paint(c);
  cache.set(key, cv);
  stampStats.builds++;
  if (cache.size > cap) { const k0 = cache.keys().next().value; freeCanvas(cache.get(k0)); cache.delete(k0); }
  return cv;
}
