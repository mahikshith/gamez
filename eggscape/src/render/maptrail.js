// THE TRAIL LOOP on the map (2026-12-12, the 100-level road). Every world has ten levels: its first four and its last
// two stand on the road's column; its four TRAIL levels (5..8, src/trail.js) are road levels like any other and stand in
// the world's side room. The road forks just past the 4th stop: a lane peels off it (a Y, beside the nest, never out
// of its middle), runs out across the screen's edge into the side room, round a loop through the four trail stops, and
// back, joining the road again just before the world's next stop on the column. The road itself runs on between the
// two forks, so the map reads as a road with a loop hung off it. No gate, no lock: each stop opens when the one before
// it is won, like every stop of the road.
//   trailPlan(L)  lays every world's loop once a layout, and writes the trail stops' places into L.stops (so the map's
//                 own stop drawing, the hen, PLAY and the camera find them like any other stop)
//   tripPts       the way the hen walks between two stops when the loop is part of it
//   paintLane     a world with no painter of its own: its lane, painted with the band in the world's road colours
//   drawLoopLive  the live layer: the two forks over the road, the walked stretch in gold
// No DOM but canvases. main.js runs it.
import { blockers, roadDist, cubic, plen, sidePlan, sideKeep, along, roadAt, roadDir, JOIN_D } from './mapside.js';
import { roadCols } from './mapscene.js';
import { chestSpot } from './mapfarm.js';
import { START, TRAIL_AT, trailN, isTrail } from '../road.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerpN = (a, b, t) => a + (b - a) * t;
const hit = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const area = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const OWN = { 0: 1, 1: 1 }; // the worlds that paint their trail's room themselves (mapfarm.js paintFarmTrail, paintWoodsTrail)

// the level indices of world w's loop: the stop it leaves after (its 4th), its four trail stops, the stop it joins before
export const loopIdx = (w) => ({ i: START[w] + TRAIL_AT - 1, t: Array.from({ length: trailN(w) }, (_, k) => START[w] + TRAIL_AT + k), j: START[w] + TRAIL_AT + trailN(w) });
export const isTrailIdx = (i) => isTrail(i + 1);
// may the chest beside stop j step to the road's other side? (only where it fits there: near the screen's edge it stays)
function chestCanCross(L, j) {
  const st = L.stops[j]; if (!st || !(L.chestStops || []).includes(j)) return false;
  const cs = chestSpot(L, j, L.A, L.u), CS = L.chestSide || (L.chestSide = {}), had = j in CS, prev = CS[j];
  CS[j] = cs.x < st.x ? 1 : -1; const c2 = chestSpot(L, j, L.A, L.u);
  if (had) CS[j] = prev; else delete CS[j];
  return Math.sign(c2.x - st.x) !== Math.sign(cs.x - st.x);
}
// a stop's box as the map's things keep clear of it (its nest, badge and plate, the hen standing in it: mapside.js blockers)
const stopBox = (L, p) => { const u = L.u, rx = Math.max(37 * u, 30) + 6 * u; return { x0: p.x - rx, x1: p.x + rx, y0: Math.min(p.y - L.stopR * 2.2, p.y - 100 * u), y1: p.y + Math.max(44 * u, 30) }; };
// the box the overlap audit gives a stop with its hen (mapside.js mapAudit)
const auditBox = (L, p) => { const u = L.u; return { x0: p.x - 30 * u, x1: p.x + 30 * u, y0: Math.min(p.y - L.stopR * 1.9, p.y - 96 * u), y1: p.y + 34 * u }; };

// a smooth curve through key points (Catmull-Rom)
function through(K, per = 12) {
  const C = [];
  for (let k = 0; k < K.length - 1; k++) {
    const p0 = K[k - 1] || { x: 2 * K[0].x - K[1].x, y: 2 * K[0].y - K[1].y }, a = K[k], b = K[k + 1], p3 = K[k + 2] || { x: 2 * b.x - a.x, y: 2 * b.y - a.y };
    for (let i = k ? 1 : 0; i <= per; i++) {
      const t = i / per, t2 = t * t, t3 = t2 * t;
      C.push({ x: 0.5 * (2 * a.x + (-p0.x + b.x) * t + (2 * p0.x - 5 * a.x + 4 * b.x - p3.x) * t2 + (-p0.x + 3 * a.x - 3 * b.x + p3.x) * t3), y: 0.5 * (2 * a.y + (-p0.y + b.y) * t + (2 * p0.y - 5 * a.y + 4 * b.y - p3.y) * t2 + (-p0.y + 3 * a.y - 3 * b.y + p3.y) * t3), key: i === per ? b.key : k === 0 && i === 0 ? a.key : undefined });
    }
  }
  return C;
}
const cumOf = (P) => { const c = [0]; for (let k = 1; k < P.length; k++) c.push(c[k - 1] + Math.hypot(P[k].x - P[k - 1].x, P[k].y - P[k - 1].y)); return c; };

// each world's loop (see ringOf): [f, v, stop number]; drawn on the right of the road (the left side mirrors it). Laid
// out so no two of a loop's stops come closer than a stop and its hen need (about 0.24 of the room across or 0.58 of ry up)
const SHAPES = {
  0: [[0.0, 1.0], [0.1, 0.95, 1], [0.26, 0.8], [0.42, 0.9, 2], [0.6, 1.08], [0.76, 1.02, 3], [0.95, 0.8], [0.98, 0.42, 4], [0.86, 0.2], [0.66, 0.18, 5], [0.48, 0.36], [0.3, 0.3, 6], [0.1, 0.1], [0.12, -0.36, 7], [0.3, -0.56], [0.5, -0.5, 8], [0.7, -0.46], [0.86, -0.86, 9], [0.6, -1.06], [0.0, -1.0]], // the Farm: a lazy meander out along the bottom, back across the middle past a pond, up and out again
  1: [[0.0, 0.96], [0.08, 0.92, 1], [0.22, 1.08], [0.36, 1.04, 2], [0.52, 0.88], [0.66, 0.94, 3], [0.84, 1.04], [0.96, 0.8, 4], [1.0, 0.46], [0.84, 0.18, 5], [0.7, -0.1], [0.54, -0.12, 6], [0.4, 0.02], [0.28, 0.3, 7], [0.1, 0.18], [0.04, -0.06], [0.2, -0.36, 8], [0.42, -0.4], [0.62, -0.7, 9], [0.5, -0.98], [0.16, -1.0, 10], [0.0, -0.92]], // the Woods: a wide curl round the far side that hooks back in under itself
  2: [[0, 0.85], [0.22, 0.95, 1], [0.62, 0.7], [0.88, 0.25, 2], [1.0, -0.2], [0.78, -0.55], [0.52, -0.3, 3], [0.3, -0.62], [0.12, -0.95, 4], [0, -0.9]], // Frozen Lake: a long slant out, a dent on the way home
  3: [[0.0, 0.62], [0.08, 0.92], [0.22, 0.98, 1], [0.36, 0.60], [0.24, 0.36], [0.30, 0.16, 2], [0.55, -0.04], [0.92, -0.18], [0.92, -0.46, 3], [0.70, -0.76], [0.40, -0.70, 4], [0.0, -0.66]], // Crystal Caves: a narrow climb that bulges out at the top
  4: [[0.0, 0.96], [0.34, 0.90, 1], [0.86, 0.70], [0.60, 0.36, 2], [0.12, 0.10], [0.30, -0.18, 3], [0.94, -0.40], [0.70, -0.74, 4], [0.0, -0.94]],  // Volcano: mountain switchbacks, each leg a different length
  5: [[0, 0.25], [0.1, 0.72], [0.3, 0.92, 1], [0.7, 0.7, 2], [0.62, 0.3], [0.86, 0.0], [0.78, -0.25, 3], [1.0, -0.6], [0.7, -0.98], [0.3, -0.92, 4], [0.05, -0.62], [0, -0.45]], // Storm Peaks: a question mark
  6: [[0, 0.6], [0.28, 0.68, 1], [0.56, 0.58], [0.86, 0.95, 2], [1.0, 0.45], [0.92, -0.1, 3], [0.64, -0.22], [0.52, 0.1], [0.38, -0.3], [0.24, -0.72, 4], [0, -0.66]], // the Thieves' Vault: a sly zigzag back
  7: [[0, 0.6], [0.22, 0.98, 1], [0.48, 0.56], [0.72, 0.92, 2], [0.98, 0.3], [0.74, -0.18, 3], [0.48, -0.62], [0.24, -0.4, 4], [0.06, -0.7], [0, -0.85]], // Coral Reef: waves rolling out and back
  8: [[0, 0.98], [0.26, 0.7, 1], [0.62, 0.92], [0.92, 0.5, 2], [0.66, 0.06], [0.86, -0.36, 3], [0.48, -0.56], [0.3, -0.96, 4], [0, -0.78]], // Gator Bayou: a slack river meander
  9: [[0, 0.9], [0.4, 0.94, 1], [0.86, 0.86], [0.96, 0.3, 2], [0.94, -0.3], [0.7, -0.4], [0.62, -0.86, 3], [0.24, -0.92], [0.1, -0.4, 4], [0, -0.55]], // Shape Lab: a squarish test track with a kink
};
// the ring of world w's loop on side sd (-1 left, +1 right): its middle at height cy, radii rx (across) and ry (up and
// down) -> { ring (key points, the four stops keyed 1..4), entry / exit heights, bad, pen } or null (no room)
function ringOf(L, w, sd, cy, rx, ry, ctx) {
  const u = L.u, S = L.S, { top } = ctx;
  const xa = sd > 0 ? L.W : 0, X = (ox) => xa + sd * ox; // ox: how far into the room (0 at the screen's edge)
  // 2026-12-13 (mykee 18:38: "the curvatures ... are symmetric designs ... u just mirrored it and patched it into another
  // world"): every world's loop has a road shape of its own (SHAPES), drawn by hand and lopsided on purpose; only the
  // side of the screen it hangs on may flip. f: how far into the room (0 its near edge, 1 its far side), v: up (-1) and down (1)
  const K = SHAPES[w] || SHAPES[2];
  let ring;
  if (ctx.n <= 4) {
    const lo = rx + 10 * u, hi = S - rx - 62 * u; // (its middle: as far in as its near stops need, else the room's middle)
    if (hi < lo) return null;
    const ocx = clamp(S * 0.5, lo, hi);
    ring = K.map(([f, v, key]) => ({ x: X(ocx + rx * (2 * f - 1)), y: cy + ry * v, ...(key ? { key } : {}) }));
  } else { // the Farm's nine, the Woods' ten: the shape runs the room's whole width, a taller band of it (spacious: mykee 18:38-18:42)
    const xin = 28 * u, xout = S - 82 * u;
    if (xout - xin < 120 * u) return null;
    ring = K.map(([f, v, key]) => ({ x: X(xin + (xout - xin) * f), y: cy + ry * v, ...(key ? { key } : {}) }));
  }
  if (ring.filter((p) => p.key).length !== ctx.n) return null;
  const stops = ring.filter((p) => p.key);
  let bad = 0, pen = 0;
  const yT = top + L.BH * 0.03, yB = top + L.BH * 0.97, xF = sd > 0 ? L.x1 : L.x0;
  for (const p of stops) {
    const b = auditBox(L, p);
    if (b.y0 < yT || b.y1 > yB) bad++;
    if (sd > 0 ? b.x0 < L.W + 6 * u || b.x1 > xF - 4 * u : b.x1 > -6 * u || b.x0 < xF + 4 * u) bad++;
  }
  for (let a = 0; a < stops.length; a++) for (let b = a + 1; b < stops.length; b++) {
    const A1 = auditBox(L, stops[a]), B1 = auditBox(L, stops[b]);
    if (hit({ x0: A1.x0 - 4 * u, x1: A1.x1 + 4 * u, y0: A1.y0 - 4 * u, y1: A1.y1 + 4 * u }, B1)) bad++;
    pen += (area(stopBox(L, stops[a]), stopBox(L, stops[b])) / (u * u)) * 0.2;
  }
  { // 2026-12-12 (the Volcano's lava ran across the loop): the ring's own lane keeps off what stands in the room too
    const m = L.roadW * 0.5 + 4 * u, C = through(ring, 6);
    for (let k = 0; k < C.length; k += 2) {
      const p = C[k], b = { x0: p.x - m, x1: p.x + m, y0: p.y - m, y1: p.y + m };
      for (const h of ctx.hard) { if (!hit(b, h)) continue; if (h.stop != null && ctx.idx.t.includes(h.stop)) continue; if (h.lm) { const ar = area(b, h); if (ar > (b.x1 - b.x0) * (b.y1 - b.y0) * 0.3) bad++; else pen += (ar / (u * u)) * 0.6; } else bad++; }
      for (const h of ctx.keep) if (hit(b, h)) bad++;
    }
  }
  return { ring, xa, xF, sd, cy, rx, ry, bad, pen, yo: ring[0].y + ry * 0.04, yi: ring[ring.length - 1].y - ry * 0.04 };
}
// one arm across the column: it leaves (or joins) the road at J leaning along it (a Y, never a T), then runs on to the
// screen's edge at height ye. dirY: 1 the way out (up the road), -1 the way back (drawn from the road, down it).
// -> { pts (from J to the edge), bad, pen }
function armOf(L, J, dirY, sd, xa, ye, own, ctx) {
  const u = L.u, A = L.A, R = L.stopR, { hard, soft, keep, idx } = ctx, Ee = { x: xa, y: ye };
  const rd = roadDir(L, J.y), lean = { x: rd.x * dirY, y: rd.y * dirY };
  const t0x = lean.x * 0.4 + sd, t0y = lean.y * 0.4, tl = Math.hypot(t0x, t0y) || 1, len = Math.max(40 * u, Math.abs(Ee.x - J.x)), h0 = len * 0.42;
  const pts = cubic(J, { x: J.x + (t0x / tl) * h0, y: J.y + (t0y / tl) * h0 }, { x: Ee.x - sd * len * 0.4, y: Ee.y }, Ee, Math.max(10, Math.round(len / (6 * u))));
  let bad = 0, pen = 0;
  const m = L.roadW * 0.5 + 4 * u;
  for (let k = 0; k < pts.length; k += 2) {
    const p = pts[k], d = Math.hypot(p.x - J.x, p.y - J.y);
    if (d < R * 1.1) continue; // (at the fork: on the road)
    if (p.x < A.x - 2 || p.x > A.x1 + 2) continue; // (past the screen's edge: the room, its own)
    const b = { x0: p.x - m, x1: p.x + m, y0: p.y - m, y1: p.y + m };
    if (d > R * 1.9 && roadDist(L, p) < L.roadW + 2 * u) bad++; // it never runs back over the road
    for (const h of hard) {
      if (!hit(b, h)) continue;
      if (h.stop != null) { if ((h.stop === idx.i || h.stop === idx.j) && d < R * 2.6) continue; if (h.stop === own) { pen += 40; continue; } if (idx.t.includes(h.stop)) continue; bad++; continue; } // (the forks stand between the loop's own two nests: beside them, by design)
      if (h.lm) { const ar = area(b, h); if (ar > (b.x1 - b.x0) * (b.y1 - b.y0) * 0.3) bad++; else pen += (ar / (u * u)) * 0.6; } else bad++; // (a landmark's corner may be crossed, never its body (2026-12-12: the lane ran through the Farm's mill and barn); a sign, a gate, a chest never)
    }
    for (const h of keep) if (hit(b, h)) bad++; // (a bonus door and its fork)
    for (const h of soft) if (hit(b, h)) pen += (area(b, h) / (u * u)) * 0.15;
  }
  pen += plen(pts) / (u * 10); // (the shorter the better)
  return { pts, bad, pen };
}
// the two arms keep apart (a lane's width and more), away from their forks
function armsApart(L, a, b, J1, J2) {
  const R = L.stopR;
  for (let i = 0; i < a.length; i += 2) for (let j = 0; j < b.length; j += 2) {
    const p = a[i], q = b[j]; if (Math.hypot(p.x - J1.x, p.y - J1.y) < R * 2.2 || Math.hypot(q.x - J2.x, q.y - J2.y) < R * 2.2) continue; // (where they leave the road side by side)
    if (Math.hypot(p.x - q.x, p.y - q.y) < L.roadW * 1.25) return false; // (a strip of ground between the two lanes)
  }
  return true;
}
// the lane from the out fork round the ring to the in fork, smoothed where the arms meet the ring
function laneOf(aOut, ring, aIn) {
  const Eo = aOut[aOut.length - 1], Ei = aIn[aIn.length - 1], back = aIn.slice().reverse();
  const mid = through([{ x: Eo.x, y: Eo.y }, ...ring, { x: Ei.x, y: Ei.y }]);
  const P = [...aOut.slice(0, -1).map((p) => ({ x: p.x, y: p.y })), ...mid.slice(0, -1), ...back.map((p) => ({ x: p.x, y: p.y }))];
  const fix = Math.max(1, aOut.length - 5), fix2 = Math.max(1, aIn.length - 5); // (the arms stay as they were checked; only their meeting with the ring is eased)
  for (let it = 0; it < 8; it++) { const Q = P.map((p) => ({ x: p.x, y: p.y })); for (let k = fix; k < P.length - fix2; k++) { P[k].x = Q[k].x * 0.5 + (Q[k - 1].x + Q[k + 1].x) * 0.25; P[k].y = Q[k].y * 0.5 + (Q[k - 1].y + Q[k + 1].y) * 0.25; } }
  const si = []; P.forEach((p, k) => { if (p.key) si[p.key - 1] = k; });
  return { P, si };
}

// where every world's loop goes in this layout (cached on L), and its trail stops' places written into L.stops
// -> [{ w, i (its 4th stop), j (the stop it joins before), t (its trail stops), side, J1, J2 (the forks on the road), P (the
// lane from J1 to J2), cum, len, stopS (each trail stop's distance along P), PL (for the painters), box }]
export function trailPlan(L) {
  if (L._trail) return L._trail;
  const out = []; L._trail = out;
  sidePlan(L); // (the bonus doors stand first: the loops keep off them)
  L.trailKeep = (w) => trailKeep(L, w);
  if (!(L.S > 0)) return out; // (no side room: the trail stops keep their stand-in spots on the column; tools only)
  const u = L.u, R = L.stopR, BH = L.BH;
  const chestStays = new Set(); // (worlds whose chest found the lane on both sides of the road: planned again with it as a blocker)
  for (let w = 0; w < L.nw; w++) {
    const idx = loopIdx(w), s4 = L.stops[idx.i], s9 = L.stops[idx.j];
    if (!s4 || !s9 || idx.t.some((i) => !L.stops[i])) continue;
    const { out: hard0, soft } = blockers(L, w, { noProps: true, wet: true }), hard = hard0.filter((h) => (h.stop == null || !idx.t.includes(h.stop)) && (h.chest !== idx.j || chestStays.has(w) || !chestCanCross(L, idx.j))); // (2026-12-12: the chest by the stop the loop joins before steps to the road's other side when the lane needs its place: below)
    const ctx = { hard, soft, keep: sideKeep(L, w), top: L.bandTop(w), idx, n: idx.t.length };
    const J1s = [JOIN_D, 2, 2.6].map((d) => roadAt(L, s4, -1, R * d)), J2s = [JOIN_D, 2, 2.6].map((d) => roadAt(L, s9, 1, R * d));
    const midY = (J1s[0].y + J2s[0].y) / 2;
    // the rings first (the room they need), then the arms for the most promising few
    const rings = [];
    for (const sd of [-1, 1]) for (const ryF of ctx.n > 4 ? [0.34, 0.3, 0.38] : [0.26, 0.22, 0.3, 0.19, 0.16]) for (const rxF of ctx.n > 4 ? [0.3] : [0.3, 0.26, 0.34]) for (const dy of ctx.n > 4 ? [0, 0.04, -0.04, 0.08, -0.08, 0.12, 0.16, 0.2] : [0, 0.04, -0.04, 0.08, -0.08]) {
      const ry = Math.max(ryF * BH, 112 * u), rx = clamp(rxF * L.S, R * 2.2, 170 * u), cy = midY + dy * BH;
      const g = ringOf(L, w, sd, cy, rx, ry, ctx); if (g) rings.push({ g, sc0: g.bad * 1e6 + g.pen + (Math.abs(dy) * BH) / (u * 6) });
    }
    rings.sort((a, b) => a.sc0 - b.sc0);
    const tryR = [...rings.filter((r) => r.g.sd < 0).slice(0, 8), ...rings.filter((r) => r.g.sd > 0).slice(0, 8)];
    let best = null; const side = {};
    const memo = new Map();
    for (const { g, sc0 } of tryR) {
      if (best && sc0 >= best.sc) continue;
      // each arm on its own: its fork a little further along the road, its run to the edge a little higher or lower
      const pick = (Js, dirY, ye0, own) => { let b = null; Js.forEach((J, n) => { for (const e of [0, 0.05, -0.05, 0.1, -0.1]) { const ye = Math.round(ye0 + e * BH), key = dirY + ':' + g.sd + ':' + n + ':' + ye; let a = memo.get(key); if (!a) memo.set(key, (a = armOf(L, J, dirY, g.sd, g.xa, ye, own, ctx))); const s = a.bad * 1e6 + a.pen + n * 6 + Math.abs(e) * 40; if (!b || s < b.s) b = { ...a, s, J }; } }); return b; };
      const ao = pick(J1s, 1, g.yo, idx.i), ai = pick(J2s, -1, g.yi, idx.j);
      const apart = armsApart(L, ao.pts, ai.pts, ao.J, ai.J);
      const sc = sc0 + ao.s + ai.s + (apart ? 0 : 1e6);
      if (!best || sc < best.sc) best = { g, ao, ai, sc, bad: g.bad + ao.bad + ai.bad + (apart ? 0 : 1), why: [g.bad, ao.bad, ai.bad, apart ? 0 : 1] };
      const k = g.sd; if (!side[k] || sc < side[k].sc) side[k] = { sc: Math.round(sc), why: [g.bad, ao.bad, ai.bad, apart ? 0 : 1] };
    }
    if (!best) continue;
    const { P, si } = laneOf(best.ao.pts, best.g.ring, best.ai.pts);
    { // 2026-12-12: the boss's chest beside the stop the loop joins before stands on the far side of the road from the lane
      const hit = (c) => P.some((p) => Math.abs(p.x - c.x) < c.cr * 1.2 + L.roadW * 0.5 && Math.abs(p.y - c.y) < c.cr * 1.6 + L.roadW * 0.5);
      const cs = (L.chestStops || []).includes(idx.j) ? chestSpot(L, idx.j, L.A, u) : null;
      if (cs && hit(cs) && !chestStays.has(w)) {
        const CS = L.chestSide || (L.chestSide = {}); CS[idx.j] = cs.x < L.stops[idx.j].x ? 1 : -1;
        if (hit(chestSpot(L, idx.j, L.A, u))) { delete CS[idx.j]; chestStays.add(w); w--; continue; } // (the lane passes it on both sides: this world again, the chest a blocker)
      }
    }
    if (si.length !== idx.t.length || si.some((k) => k == null)) continue;
    // the trail stops stand where the loop puts them (the same objects: whoever holds one sees it move)
    idx.t.forEach((i, k) => Object.assign(L.stops[i], { x: P[si[k]].x, y: P[si[k]].y, trail: 1, side: best.g.sd }));
    const cum = cumOf(P), len = cum[cum.length - 1], stopS = si.map((k) => cum[k]);
    const ys = P.map((p) => p.y), pad = R * 2, y0 = Math.min(...ys) - pad * 1.6, y1 = Math.max(...ys) + pad;
    const stops = idx.t.map((i) => L.stops[i]), last = stops[stops.length - 1], g = best.g;
    const q = { w, i: idx.i, j: idx.j, t: idx.t, side: g.sd, J1: best.ao.J, J2: best.ai.J, P, cum, len, stopS, strict: best.bad ? -1 : 2, edge: true, own: !!OWN[w], pen: Math.round(best.sc % 1e6), bad: best.bad, why: best.why, sides: side };
    q.PL = { x0: Math.min(g.xa, g.xF), y0, w: Math.abs(g.xF - g.xa), h: y1 - y0, y1, entry: P[0], stops, chest: { x: last.x, y: last.y }, P, cum, len, at: (s) => along(P, clamp(s, 0, len)), stopS, side: g.sd, wide: false, u, map: true };
    const xs = P.map((p) => p.x);
    q.box = { x0: Math.min(...xs) - pad, x1: Math.max(...xs) + pad, y0, y1 };
    out.push(q);
  }
  // the Farm's small props (the farmhouse, the rooster's post) are placed again now that the loops are known (mapfarm.js
  // planProps reads L.sideKeep): they step off the arms
  if (L._farm) L._farm.props = null;
  // 2026-12-12: a chest that stepped across the road to give the lane its place may stand where the Farm put a landmark
  // (the barn): the Farm's landmarks are placed again, around the chests and clear of the lanes (mapfarm.js planStops)
  if (L._farm && out.some((q) => q.w === 0)) delete L._farm; // (a landmark the lane could only cross a little, where nothing else fitted, steps off it too)
  return out;
}
export const trailSpot = (L, w) => trailPlan(L).find((q) => q.w === w) || null;
// the loop a stop index belongs to: a trail stop, or the stop it leaves after or joins before
export const loopAt = (L, i) => trailPlan(L).find((q) => q.i === i || q.j === i || q.t.includes(i)) || null;
// what the map's other things keep clear of: the lane (its arms across the column too) and the trail stops with their hens
export function trailKeep(L, w) {
  const q = (L._trail || []).find((p) => p.w === w); if (!q) return [];
  const u = L.u, mm = L.roadW * 0.5 + 8 * u, out = [];
  for (let k = 0; k < q.P.length; k += 3) out.push({ x0: q.P[k].x - mm, x1: q.P[k].x + mm, y0: q.P[k].y - mm, y1: q.P[k].y + mm });
  for (const p of q.PL.stops) out.push(stopBox(L, p));
  return out;
}

// ---- the hen's way: along the road, and round the loop where it is part of the trip
const roadPts = (L, y0, y1) => { const P = [], n = Math.max(1, Math.round(Math.abs(y1 - y0) / (6 * L.u))); for (let k = 0; k <= n; k++) { const y = y0 + ((y1 - y0) * k) / n; P.push({ x: L.pathX(y), y }); } return P; };
const slice = (q, s0, s1) => { // the lane between two distances along it (either way round)
  const a = Math.min(s0, s1), b = Math.max(s0, s1), P = [q.PL.at(a)];
  for (let k = 0; k < q.P.length; k++) if (q.cum[k] > a && q.cum[k] < b) P.push({ x: q.P[k].x, y: q.P[k].y });
  P.push(q.PL.at(b));
  return s0 <= s1 ? P : P.reverse();
};
// a stop's place on its world's loop route (the road up to the out fork, the lane, the road on from the in fork):
// -> distance along that route, or null for a stop that is not on it
function routeS(L, q, i) {
  const a = L.stops[q.i], up = Math.hypot(q.J1.x - a.x, q.J1.y - a.y);
  if (i === q.i) return 0;
  const k = q.t.indexOf(i); if (k >= 0) return up + q.stopS[k];
  if (i === q.j) { const b = L.stops[q.j]; return up + q.len + Math.hypot(b.x - q.J2.x, b.y - q.J2.y); }
  return null;
}
function routePts(L, q, s0, s1) {
  const a = L.stops[q.i], b = L.stops[q.j], up = Math.hypot(q.J1.x - a.x, q.J1.y - a.y), end = up + q.len;
  const lo = Math.min(s0, s1), hi = Math.max(s0, s1), P = [];
  if (lo < up) P.push(...roadPts(L, a.y, q.J1.y)); // (from the 4th stop to the fork)
  const l0 = clamp(lo - up, 0, q.len), l1 = clamp(hi - up, 0, q.len);
  if (l1 > l0) P.push(...slice(q, l0, l1));
  if (hi > end) P.push(...roadPts(L, q.J2.y, b.y));
  if (lo <= 0) P[0] = { x: a.x, y: a.y };
  if (hi >= end + 1e-6) P[P.length - 1] = { x: b.x, y: b.y };
  return s0 <= s1 ? P : P.reverse();
}
// the hen's way from stop `from` to stop `to` when a loop is part of it ([{ x, y }], map space), or null (the plain road)
export function tripPts(L, from, to) {
  if (from === to) return null;
  const qa = loopAt(L, from), qb = loopAt(L, to);
  if (!qa && !qb) return null;
  const q = qa && qb && qa.w === qb.w ? qa : null;
  if (q) {
    const s0 = routeS(L, q, from), s1 = routeS(L, q, to);
    if ((from === q.i && to === q.j) || (from === q.j && to === q.i)) return null; // (past the loop on the road itself)
    return routePts(L, q, s0, s1);
  }
  // across worlds, with a trail stop at one end: round its loop to the road, then the road
  const P = [];
  if (qa && isTrailIdx(from)) { const s = routeS(L, qa, from), e = routeS(L, qa, qa.j); P.push(...routePts(L, qa, s, e)); from = qa.j; }
  const tail = qb && isTrailIdx(to) ? routePts(L, qb, 0, routeS(L, qb, to)) : null, ty = tail ? L.stops[qb.i].y : L.stops[to].y;
  P.push(...roadPts(L, L.stops[from].y, ty));
  if (tail) P.push(...tail.slice(1));
  return P.length > 1 ? P : null;
}

// ---- painting
// the lane itself, as the world's road (its edge, its fill, its dashes) a little narrower; worn ground under each stop
export function paintLane(c, L, q) {
  const u = L.u, K = roadCols(q.w), P = q.P, rw = L.roadW * 0.86;
  c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
  for (const p of q.PL.stops) { c.beginPath(); c.ellipse(p.x, p.y + 6 * u, 44 * u, 16 * u, 0, 0, Math.PI * 2); c.fillStyle = 'rgba(30,20,10,0.12)'; c.fill(); }
  const line = () => { c.beginPath(); P.forEach((p, k) => (k ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); };
  line(); c.strokeStyle = 'rgba(20,10,0,0.22)'; c.lineWidth = rw + 8 * u; c.stroke();
  line(); c.strokeStyle = K.edge; c.lineWidth = rw + 3 * u; c.stroke();
  line(); c.strokeStyle = K.fill; c.lineWidth = rw - 2 * u; c.stroke();
  if (K.dash && !/,\s*0\)$/.test(K.dash)) { c.lineCap = 'butt'; c.setLineDash([6 * u, 9 * u]); line(); c.strokeStyle = K.dash; c.lineWidth = 2.6 * u; c.stroke(); c.setLineDash([]); }
  c.restore();
}
// the live layer, over the road and under the stops: the walked stretch of the lane in gold (to the last trail stop won;
// all of it once he has gone on past the loop). goldTo: distance along the lane, or null
export function drawLoopGold(ctx, L, q, sy, goldTo) {
  if (goldTo == null || goldTo <= 0) return;
  const u = L.u, P = slice(q, 0, Math.min(goldTo, q.len)), rw = L.roadW;
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const line = () => { ctx.beginPath(); P.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y - sy) : ctx.moveTo(p.x, p.y - sy))); };
  line(); ctx.strokeStyle = q.w === 0 ? 'rgba(255,206,84,0.6)' : '#f6c454'; ctx.lineWidth = rw * 0.5; ctx.stroke();
  line(); ctx.strokeStyle = q.w === 0 ? 'rgba(255,244,190,0.55)' : 'rgba(255,244,190,0.3)'; ctx.lineWidth = rw * 0.15; ctx.stroke();
  ctx.restore();
  void u;
}
// the lane's two ends, as the side doors' forks (mapscene.js drawJoin): from each fork along the lane
export const joinPts = (q) => [q.P.slice(0, Math.min(q.P.length, 40)), q.P.slice(Math.max(0, q.P.length - 40)).reverse()];
