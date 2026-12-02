// 0.8.21 gates821: the mid gate on the world map (a small star arch across the road before a world's 4th level) and the
// pieces of the gate moment (stars flying into a gate's board, the marked levels' hopping stars, the arch's burst).
// mykee (2026-12-02): "star gates BETWEEN the levels ... a proper animation (get this many stars to reach the next
// level / to unlock this level)". The board speaks the world gate's language (render/mapscene.js drawGate): a star,
// have / need and a thin bar, no sentence. main.js drawLevels places it, runs the moment and the opening.
import { brightStar, lockBreak, woodRect } from './mapscene.js';
import { FONT } from '../ui/ui.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
// an overshoot (anticipation is the slot's dip before it): 0 -> 1 with a bounce past 1
export const back = (k) => { k = clamp(k, 0, 1); const q = k - 1; return 1 + 2.7 * q * q * q + 1.7 * q * q; };
function rrect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function lg(c, x0, y0, x1, y1, stops) { const g = c.createLinearGradient(x0, y0, x1, y1); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); return g; }

export const ARCH_H = 50; // the arch's height over the road (x u)
export const SLOTS = 5; // at most this many empty star slots on its crown
// where the mid gate in front of level index g stands: on the road halfway between its stop and the one before, the board
// on the roomier side (clear of the stops, the side quests' doors and the chests in `keep`: map-space boxes {x0,x1,y0,y1})
export function midSpot(L, g, keep = []) {
  L._mid = L._mid || {};
  const key = g + ':' + keep.length;
  if (L._mid[key]) return L._mid[key];
  const u = L.u, A = L.A, a = L.stops[g - 1], b = L.stops[g], y = (a.y + b.y) / 2, x = L.pathX(y);
  const slope = (L.pathX(y - 4) - L.pathX(y + 4)) / 8, half = Math.min((L.roadW / 2) * Math.sqrt(1 + slope * slope), L.roadW * 0.75) + 14 * u, pw = 10 * u; // (a road running sideways: the arch keeps its shape)
  const bw = 124 * u, bh = 50 * u, bth = Math.max(56, 50 * u), gap = 8 * u;
  const road = (yy) => L.pathX(yy);
  const make = (side, dy) => {
    const postX = x + side * (half + pw / 2), bx = clamp(side > 0 ? postX + 14 * u : postX - 14 * u - bw, A.x + 6 * u, A.x1 - 6 * u - bw);
    const by = y - ARCH_H * u * 0.5 - bh / 2 + dy, board = { x: bx, y: by, w: bw, h: bh }, btn = { x: bx, y: by + bh + gap, w: bw, h: bth };
    const box = { x0: bx - 3 * u, x1: bx + bw + 3 * u, y0: by - 4 * u, y1: btn.y + btn.h + 3 * u };
    let hit = 0;
    for (const k of keep) hit += Math.max(0, Math.min(box.x1, k.x1) - Math.max(box.x0, k.x0)) * Math.max(0, Math.min(box.y1, k.y1) - Math.max(box.y0, k.y0));
    for (let yy = box.y0; yy <= box.y1; yy += 8 * u) { const rx = road(yy), r0 = rx - L.roadW / 2 - 4 * u, r1 = rx + L.roadW / 2 + 4 * u; hit += 6 * Math.max(0, Math.min(box.x1, r1) - Math.max(box.x0, r0)) * 8 * u; } // never on the road
    hit += 8 * Math.max(0, Math.min(box.x1, x + half + pw) - Math.max(box.x0, x - half - pw)) * Math.max(0, Math.min(box.y1, y + 4 * u) - Math.max(box.y0, y - ARCH_H * u - 10 * u)); // nor over the arch
    return { x, y, half, pw, side, postX, board, btn, box, hit, g };
  };
  const pref = x < L.cx ? 1 : -1;
  let best = null;
  for (const [sd, dy] of [[pref, 0], [-pref, 0], [pref, -14], [-pref, -14], [pref, 14], [-pref, 14], [pref, -28], [-pref, -28], [pref, 28], [-pref, 28], [pref, -42], [-pref, -42]]) {
    const c = make(sd, dy * u);
    if (!c.hit) { best = c; break; }
    if (!best || c.hit < best.hit) best = c;
  }
  // where "3 more" shows in the moment: across the road from the board at the arch's height, else over the board
  const mw = 96 * u, mh = 30 * u, hitR = (r) => keep.some((k) => r.x0 < k.x1 && r.x1 > k.x0 && r.y0 < k.y1 && r.y1 > k.y0) || r.x0 < A.x + 4 * u || r.x1 > A.x1 - 4 * u;
  const ox = x - best.side * (half + pw + 10 * u + mw / 2), oy = y - ARCH_H * u * 0.55;
  const bx = best.board.x + best.board.w / 2, cands = [{ x: ox, y: oy }, { x: bx, y: best.board.y - mh / 2 - 6 * u }, { x: bx, y: best.btn.y + best.btn.h + mh / 2 + 6 * u }, { x, y: y - ARCH_H * u - mh / 2 - 8 * u }];
  best.more = cands.find((q) => !hitR({ x0: q.x - mw / 2, x1: q.x + mw / 2, y0: q.y - mh / 2, y1: q.y + mh / 2 })) || cands[0];
  L._mid[key] = best;
  return best;
}

// the board: a star, have / need, a thin bar (the world gate's); o: { have, need, a (alpha), pop (scale) }
export function drawBoard(c, B, o, u) {
  const done = o.have >= o.need, txt = done ? String(o.need) : `${o.have} / ${o.need}`, fs = 20 * u;
  c.save(); c.globalAlpha *= o.a == null ? 1 : o.a;
  c.translate(B.x + B.w / 2, B.y + B.h / 2); if (o.pop && o.pop !== 1) c.scale(o.pop, o.pop);
  const X0 = -B.w / 2, Y0 = -B.h / 2;
  c.beginPath(); c.ellipse(0, B.h / 2 + 3 * u, B.w * 0.42, 4 * u, 0, 0, TAU); c.fillStyle = 'rgba(20,10,0,0.18)'; c.fill();
  woodRect(c, X0, Y0, B.w, B.h, 9 * u, u);
  c.fillStyle = 'rgba(255,240,200,0.35)'; c.fillRect(X0 + 8 * u, Y0 + 4 * u, B.w - 16 * u, 2 * u);
  c.font = `600 ${Math.round(fs)}px ${FONT}`; c.textAlign = 'left'; c.textBaseline = 'middle';
  const tw = c.measureText(txt).width, sr = 10.5 * u, gx = -(sr * 2 + 6 * u + tw) / 2, ty = Y0 + 19 * u;
  brightStar(c, gx + sr, ty, sr * (o.starPop || 1), true);
  c.lineWidth = 4 * u; c.strokeStyle = 'rgba(255,244,214,0.9)'; c.lineJoin = 'round'; c.strokeText(txt, gx + sr * 2 + 6 * u, ty + 0.5 * u); c.fillStyle = '#3a2008'; c.fillText(txt, gx + sr * 2 + 6 * u, ty + 0.5 * u);
  const bw2 = B.w - 28 * u, by2 = Y0 + B.h - 14 * u, fr = clamp(o.have / Math.max(1, o.need), 0, 1);
  rrect(c, -bw2 / 2, by2, bw2, 7 * u, 3.5 * u); c.fillStyle = 'rgba(58,32,8,0.45)'; c.fill();
  if (fr > 0) { rrect(c, -bw2 / 2, by2, Math.max(7 * u, bw2 * fr), 7 * u, 3.5 * u); c.fillStyle = lg(c, 0, by2, 0, by2 + 7 * u, ['#ffe27a', '#f0a018']); c.fill(); }
  rrect(c, -bw2 / 2, by2, bw2, 7 * u, 3.5 * u); c.lineWidth = 1.2 * u; c.strokeStyle = 'rgba(58,32,8,0.7)'; c.stroke();
  c.restore();
  return { sx: B.x + B.w / 2 + gx + sr, sy: B.y + B.h / 2 + ty }; // the board's star (where the flying stars land)
}

// an empty star slot (an outline, a dark inside) or a filled one
function slot(c, x, y, r, fill, glow) {
  if (glow > 0) { c.save(); c.globalAlpha *= glow; c.beginPath(); c.arc(x, y, r * 1.8, 0, TAU); c.fillStyle = 'rgba(255,236,140,0.55)'; c.fill(); c.restore(); }
  if (fill >= 1) { brightStar(c, x, y, r, true); return; }
  c.save(); c.beginPath();
  for (let i = 0; i < 10; i++) { const an = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr); }
  c.closePath(); c.fillStyle = 'rgba(40,22,8,0.75)'; c.fill(); c.lineWidth = Math.max(1.2, r * 0.22); c.strokeStyle = '#ffe9a6'; c.lineJoin = 'round'; c.stroke();
  c.restore();
  if (fill > 0) { c.save(); c.translate(x, y); const k = back(fill); c.scale(k, k); brightStar(c, 0, 0, r, true); c.restore(); }
}
// the slots' places along the crown (n of them, centred)
export function slotPts(sp, sy, n, u) {
  const R = sp.half + sp.pw / 2, cy = sp.y - sy - 22 * u, out = [];
  for (let j = 0; j < n; j++) { const f = n === 1 ? 0.5 : 0.18 + (0.64 * j) / (n - 1), an = Math.PI + f * Math.PI; out.push({ x: sp.x + Math.cos(an) * R, y: cy + Math.sin(an) * (ARCH_H - 22) * u }); }
  return out;
}
// the arch. o: { slots (empty star slots on the crown), fill (0..1 each slot's fill, by index, array), pulse (0..1 glow),
// s (seconds into the opening, < 0 shut), calm, t }
export function drawArch(ctx, L, sp, sy, o) {
  const u = L.u, c = ctx, x = sp.x, y = sp.y - sy, s = o.s == null ? -1 : o.s, calm = !!o.calm;
  // opening: the arch swells and bursts into stars (calm: a plain fade)
  const gone = s < 0 ? 0 : calm ? ss((s - 0.3) / 0.6) : ss((s - 0.5) / 0.3), grow = s < 0 || calm ? 1 : 1 + 0.12 * Math.sin(clamp((s - 0.32) / 0.25, 0, 1) * Math.PI);
  if (gone < 1) {
    c.save(); c.globalAlpha *= 1 - gone; c.lineJoin = 'round'; c.lineCap = 'round';
    c.translate(x, y); c.scale(grow, grow); c.translate(-x, -y);
    const R = sp.half + sp.pw / 2, top = y - 22 * u, ah = (ARCH_H - 22) * u;
    for (const sd of [-1, 1]) { // the posts: stone, a gold cap
      const px = x + sd * R;
      c.beginPath(); c.ellipse(px, y + 2 * u, sp.pw * 1.1, 3 * u, 0, 0, TAU); c.fillStyle = 'rgba(20,10,0,0.3)'; c.fill();
      rrect(c, px - sp.pw / 2, top, sp.pw, 24 * u, 2.5 * u); c.fillStyle = lg(c, px - sp.pw / 2, 0, px + sp.pw / 2, 0, ['#d8d2c4', '#9c9384']); c.fill(); c.lineWidth = 2 * u; c.strokeStyle = '#4a3a2a'; c.stroke();
    }
    // the arc: a thick band (dark outline, a gold face, a light rim)
    const arc = () => { c.beginPath(); c.ellipse(x, top, R, ah, 0, Math.PI, TAU); };
    arc(); c.lineWidth = 13 * u; c.strokeStyle = '#4a2c10'; c.stroke();
    arc(); c.lineWidth = 9 * u; c.strokeStyle = lg(c, 0, top - ah, 0, top, ['#ffd860', '#e09a1c']); c.stroke();
    c.beginPath(); c.ellipse(x, top, R + 2.5 * u, ah + 2.5 * u, 0, Math.PI * 1.08, Math.PI * 1.92); c.lineWidth = 1.6 * u; c.strokeStyle = 'rgba(255,250,220,0.8)'; c.stroke();
    // the slots: the stars still missing (pulse while the moment shows them)
    const P = slotPts(sp, sy, o.slots || 0, u), pr = 8 * u;
    P.forEach((p, j) => { const pk = o.pop ? o.pop[j] : 1; if (!(pk > 0.01)) return; const f = o.fill ? o.fill[j] || 0 : 0, pz = o.pulse ? o.pulse * (0.5 + 0.5 * Math.sin((o.t || 0) * 6 - j * 0.9)) : 0; slot(c, p.x, p.y, pr * (1 + 0.18 * pz) * pk, f, pz * 0.9); });
    if (!(o.slots > 0)) brightStar(c, x, top - ah, 8 * u, true); // nothing missing (the opening's first beat): a keystone star
    c.restore();
  }
  // the padlock hanging under the crown (breaks as it opens)
  if (s < 0.95) lockBreak(c, x, y - 12 * u, 9.5 * u, s, calm, u);
  if (s >= 0.45 && !calm) burst(c, x, y - 26 * u, s - 0.45, u);
}
// the arch bursts into stars: a ring of them flying out and fading
function burst(c, x, y, q, u) {
  if (q > 0.9) return;
  const f = q / 0.9, e = 1 - (1 - f) * (1 - f);
  c.save(); c.globalAlpha *= 1 - f * f;
  for (let i = 0; i < 14; i++) { const an = (i / 14) * TAU + 0.2, d = (14 + e * (i % 2 ? 70 : 52)) * u; brightStar(c, x + Math.cos(an) * d, y + Math.sin(an) * d * 0.8 - e * 10 * u, (i % 2 ? 6 : 8) * u * (1 - f * 0.4), true); }
  c.beginPath(); c.arc(x, y, (10 + e * 60) * u, 0, TAU); c.lineWidth = 4 * u * (1 - f); c.strokeStyle = '#fff2a0'; c.stroke();
  c.restore();
}
// "3 more": a dark pill over the arch (the moment only)
// slots: empty star slots drawn in the pill first (a world gate has no arch to carry them); t: their pulse
export function drawMore(ctx, cx, cy, n, a, u, pop = 1, slots = 0, t = 0) {
  if (a <= 0.01 || !(n > 0)) return;
  const c = ctx, txt = `${n} more`, fs = 16 * u, sr = 7 * u, sw = slots * sr * 2.3;
  c.save(); c.globalAlpha *= a; c.font = `600 ${Math.round(fs)}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  const tw0 = c.measureText(txt).width, tw = tw0 + 22 * u + (slots ? sw + 6 * u : 0), h = 28 * u;
  c.translate(cx, cy); c.scale(pop, pop);
  rrect(c, -tw / 2, -h / 2, tw, h, h / 2); c.fillStyle = 'rgba(40,20,6,0.82)'; c.fill(); c.lineWidth = 2 * u; c.strokeStyle = '#ffd860'; c.stroke();
  for (let j = 0; j < slots; j++) { const pz = 0.5 + 0.5 * Math.sin(t * 6 - j * 0.9); slot(c, -tw / 2 + 11 * u + sr * 1.15 + j * sr * 2.3, 0, sr * (1 + 0.15 * pz), 0, pz * 0.6); }
  c.fillStyle = '#fff'; c.fillText(txt, slots ? tw / 2 - 11 * u - tw0 / 2 : 0, 1 * u);
  c.restore();
}
// a star flying from (x0, y0) to (x1, y1) on an arc; p 0..1 (eased in main.js)
export function flyStar(ctx, x0, y0, x1, y1, p, r) {
  const mx = (x0 + x1) / 2 + (y1 - y0) * 0.25, my = Math.min(y0, y1) - 40 - Math.abs(x1 - x0) * 0.1, q = 1 - p;
  const x = q * q * x0 + 2 * q * p * mx + p * p * x1, y = q * q * y0 + 2 * q * p * my + p * p * y1;
  ctx.save(); ctx.globalAlpha *= 0.4 + 0.6 * Math.min(1, p * 4);
  brightStar(ctx, x, y, r * (1 + 0.35 * Math.sin(p * Math.PI)), true);
  ctx.restore();
}
// a marked level: it lights up (a ring of light) and a star hops over it. k = seconds since it lit (Infinity: long lit)
export function drawMarkHop(ctx, x, y, R, t, k, calm, u) {
  if (k < 0) return;
  const c = ctx;
  if (k < 0.7 && !calm) { const f = k / 0.7; c.save(); c.globalAlpha = 1 - f; c.beginPath(); c.ellipse(x, y, R * (1.1 + f * 1.1), R * (0.9 + f * 0.9), 0, 0, TAU); c.lineWidth = 5 * u * (1 - f) + 1; c.strokeStyle = '#fff2a0'; c.stroke(); c.restore(); }
  const pop = calm ? 1 : back(k / 0.35), hop = calm ? 0 : Math.abs(Math.sin(t * 4.2)) * 12 * u, sq = calm ? 1 : 1 - 0.18 * Math.max(0, 1 - Math.abs(Math.sin(t * 4.2)) * 4);
  const sx = x, sy = y - R * 1.35 - hop;
  c.save(); c.beginPath(); c.ellipse(sx, y - R * 1.35 + 9 * u, 8 * u * (1 - hop / (40 * u)), 2.5 * u, 0, 0, TAU); c.fillStyle = 'rgba(0,0,0,0.22)'; c.fill(); c.restore();
  c.save(); c.translate(sx, sy); c.scale(pop / sq, pop * sq);
  c.globalAlpha *= 0.4; c.beginPath(); c.arc(0, 0, 15 * u, 0, TAU); c.fillStyle = '#fff3a0'; c.fill(); c.globalAlpha /= 0.4;
  brightStar(c, 0, 0, 11 * u, true);
  c.restore();
}
// the road behind an opened gate lights up stop by stop: a glow ring and a twinkle (k: seconds since this stop lit)
export function drawStopLight(ctx, x, y, R, k, calm, u) {
  if (k < 0 || k > 0.8) return;
  const c = ctx, f = k / 0.8;
  c.save(); c.globalAlpha = calm ? 0.6 * (1 - f) : 1 - f;
  c.beginPath(); c.arc(x, y, R * (calm ? 1.3 : 1 + f * 0.9), 0, TAU); c.fillStyle = 'rgba(255,240,160,0.35)'; c.fill();
  c.lineWidth = 4 * u * (1 - f) + 1; c.strokeStyle = '#ffe27a'; c.stroke();
  if (!calm) for (let i = 0; i < 6; i++) { const an = (i / 6) * TAU + 0.4, d = R * (1.1 + f); brightStar(c, x + Math.cos(an) * d, y + Math.sin(an) * d * 0.85, 5 * u * (1 - f * 0.5), true); }
  c.restore();
}
