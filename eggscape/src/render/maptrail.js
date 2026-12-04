// STAR TRAILS on the map (0.8.23, mykee 2026-12-03 19:33: "diverging map pathways with proper design elements ... only
// if the user fulfil all the levels with 3 stars, they would unlock the piece of a map"). The rules live in src/trail.js;
// this file is where a trail goes and what it looks like:
//   THE BRANCH  a narrower road (the side quests' family) leaves the road at a stop and runs off the side of the map: to
//               the screen's edge where that is near, into a bank of cloud where it is not. A gate stands across it, a
//               plank over the gate carries the star count (drawn by main.js: text is the ui's). Shut: a padlock.
//               Open: the two leaves stand wide, the cloud is gone, the way glows.
//   THE LAND    its own piece of map, one screen wide, seen when the map slides aside: a path from the side he came in
//               by, the trail's stops along it, a mystery chest at its end. A world paints its own land (the Farm's:
//               mapfarm.js paintFarmTrail). Shut, it lies under cloud.
// No DOM but canvases. main.js runs it.
import { blockers, roadHit, cubic, plen, padlock, forkW, sidePlan, sideKeep, beanKeep, along } from './mapside.js';
import { roadCols, brightStar } from './mapscene.js';
import { FONT } from '../ui/ui.js';
import { TRAILS } from '../trail.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const hit = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

// ---------------------------------------------------------------- the branch on the map
// the gate's own box round its foot (map units of u): the leaves, the posts and the plank over them
export const GATE = { hw: 25, up: 40, down: 11, plankW: 60, plankH: 19, plankY: -31 };
const gateBox = (g, u) => ({ x0: g.x - Math.max(GATE.hw + 5, GATE.plankW / 2) * u, x1: g.x + Math.max(GATE.hw + 5, GATE.plankW / 2) * u, y0: g.y - GATE.up * u, y1: g.y + GATE.down * u });
// where every trail leaves the road in this layout (cached on L). -> [{ w, T, i (the stop it leaves at), side (-1 left,
// +1 right), P (its points, map space), len, gate { x, y }, end { x, y }, edge (it runs off the screen), box (tap), strict }]
export function trailPlan(L) {
  if (L._trail) return L._trail;
  const out = []; L._trail = out;
  sidePlan(L); // (the side quests' doors stand first: a trail keeps off them)
  L.trailKeep = (w) => trailKeep(L, w);
  const u = L.u, A = L.A, fw = forkW(L), m = fw * 0.5 + 6 * u;
  for (const T of TRAILS) {
    const w = T.w, { out: hard, soft } = blockers(L, w), keep = [...sideKeep(L, w), ...beanKeep(L, w)], top = L.bandTop(w);
    let best = null;
    const order = [T.at, T.at + 1, T.at - 1, T.at + 2, T.at + 3, T.at - 2].filter((k) => k >= 0 && k < 5); // (never the boss's stop)
    for (const strict of [2, 1, 0]) { // 2: clear of everything; 1: may cross a small prop; 0: may cross a landmark's corner too
      for (const k of order) {
        const i = w * 6 + k, st = L.stops[i]; if (!st || best) continue;
        const free = (b, far) => {
          if (b.y0 < top + L.BH * 0.02 || b.y1 > top + L.BH * 0.98) return false;
          for (const h of hard) { if (h.stop === i && !far) continue; if (strict < 1 && h.lm) continue; if (hit(b, h)) return false; }
          for (const h of keep) if (hit(b, h)) return false;
          if (strict > 1) for (const h of soft) if (hit(b, h)) return false;
          return true;
        };
        for (const sd of st.x - A.x <= A.x1 - st.x ? [-1, 1] : [1, -1]) {
          const toEdge = sd < 0 ? st.x - A.x : A.x1 - st.x, edge = toEdge <= 180 * u;
          for (const len of edge ? [toEdge + 16 * u] : [150 * u, 128 * u]) for (const dy of [26, 12, 40, 0, 54, -12, 68, -26, -40].map((v) => v * u)) {
            if (best) break;
            const S = { x: st.x, y: st.y }, E = { x: st.x + sd * len, y: st.y + dy };
            const P = cubic(S, { x: S.x + sd * len * 0.4, y: S.y + dy * 0.15 }, { x: E.x - sd * len * 0.4, y: E.y }, E, 22), tot = plen(P);
            // the gate: past the stop's own box, before the end's cloud
            const s0 = Math.max(37 * u * 1.0, 30) + 6 * u + (GATE.plankW / 2) * u + 3 * u, g = along(P, clamp(tot * 0.56, s0, tot - 30 * u));
            if (Math.abs(g.x - st.x) < s0 - 1) continue;
            let ok = free(gateBox(g, u), true);
            for (let q = 0; ok && q < P.length; q++) {
              const p = P[q], d = Math.hypot(p.x - S.x, p.y - S.y);
              if (d < L.stopR * 1.25) continue;
              if (p.x < A.x + 2 || p.x > A.x1 - 2) continue; // (past the screen's edge: nothing to hit)
              const b = { x0: p.x - m, x1: p.x + m, y0: p.y - m, y1: p.y + m };
              if (!free(b, d > L.stopR * 2.4) || (d > L.stopR * 1.9 && roadHit(L, b, 3 * u))) ok = false;
            }
            const end = edge ? { x: sd < 0 ? A.x + 20 * u : A.x1 - 20 * u, y: E.y } : { x: E.x, y: E.y };
            if (ok && !edge && !(free({ x0: end.x - 34 * u, x1: end.x + 34 * u, y0: end.y - 26 * u, y1: end.y + 20 * u }, true) && end.x > A.x + 40 * u && end.x < A.x1 - 40 * u)) ok = false;
            if (!ok) continue;
            const xs = P.map((p) => clamp(p.x, A.x, A.x1)), gb = gateBox(g, u);
            best = { w, T, i, side: sd, P, len: tot, gate: { x: g.x, y: g.y }, end, edge, strict,
              box: { x0: Math.min(...xs, gb.x0), x1: Math.max(...xs, gb.x1), y0: Math.min(gb.y0, ...P.map((p) => p.y - m)), y1: Math.max(gb.y1, ...P.map((p) => p.y + m)) } };
          }
        }
      }
      if (best) break;
    }
    if (best) out.push(best);
  }
  return out;
}
export const trailSpot = (L, w) => trailPlan(L).find((q) => q.w === w) || null;
// what others keep clear of (the mid gates' boards, a world's small props)
export function trailKeep(L, w) {
  const q = (L._trail || []).find((p) => p.w === w); if (!q) return [];
  const u = L.u, mm = forkW(L) * 0.5 + 10 * u, out = [gateBox(q.gate, u)];
  for (let k = 0; k < q.P.length; k += 3) out.push({ x0: q.P[k].x - mm, x1: q.P[k].x + mm, y0: q.P[k].y - mm, y1: q.P[k].y + mm });
  if (!q.edge) out.push({ x0: q.end.x - 36 * u, x1: q.end.x + 36 * u, y0: q.end.y - 28 * u, y1: q.end.y + 22 * u });
  return out;
}

// a puff of cloud: lobes on a flat foot, lit from above (x, y: its middle; s: its half width)
export function cloud(c, x, y, s, a = 1, seed = 0) {
  if (a <= 0) return;
  c.save(); c.globalAlpha *= a;
  const L = [[-0.62, 0.1, 0.36], [-0.25, -0.2, 0.46], [0.22, -0.12, 0.42], [0.6, 0.12, 0.34], [0, 0.16, 0.5]].map(([dx, dy, r], i) => [x + dx * s, y + dy * s + Math.sin(seed * 1.7 + i) * s * 0.03, r * s]);
  c.fillStyle = 'rgba(70,90,130,0.2)'; c.beginPath(); for (const [px, py, r] of L) { c.moveTo(px + r, py + s * 0.14); c.arc(px, py + s * 0.14, r, 0, TAU); } c.fill();
  const g = c.createLinearGradient(0, y - s * 0.7, 0, y + s * 0.6); g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, '#f1f6ff'); g.addColorStop(1, '#cfdcf2');
  c.fillStyle = g; c.beginPath(); for (const [px, py, r] of L) { c.moveTo(px + r, py); c.arc(px, py, r, 0, TAU); } c.fill();
  c.restore();
}
// the wooden gate with its plank, standing at (x, y) (its foot, on the path). o: { u, open (0 shut .. 1 wide), lockK
// (null: no padlock; 0..1: it breaks away), star (the plank shows only a gold star: the count is over), glow }
// -> where the plank's count goes { x, y, w, h } (main.js writes it)
export function drawGate(c, x, y, o) {
  const u = o.u, hw = GATE.hw * u, ph = 30 * u, open = ss(o.open || 0), W0 = '#b98045', W1 = '#8a5a2c', INK = '#4a2c12';
  c.save(); c.translate(x, y); c.lineJoin = 'round'; c.lineCap = 'round';
  c.fillStyle = 'rgba(20,30,10,0.26)'; c.beginPath(); c.ellipse(0, 4 * u, hw + 7 * u, 6 * u, 0, 0, TAU); c.fill();
  // the two leaves, each hinged on its post: shut they meet in the middle, open they stand edge-on at the posts
  for (const sd of [-1, 1]) {
    const k = 1 - 0.84 * open, lw = (hw - 3 * u) * k, x0 = sd * (hw - 3 * u), h0 = -5 * u, h1 = -22 * u;
    c.save();
    c.fillStyle = W0; c.strokeStyle = INK; c.lineWidth = 1.3 * u;
    for (const yy of [h1, (h0 + h1) / 2, h0]) { c.beginPath(); c.rect(Math.min(x0, x0 - sd * lw), yy - 2.2 * u, lw, 4.4 * u); c.fill(); c.stroke(); } // three bars
    c.beginPath(); c.moveTo(x0, h0); c.lineTo(x0 - sd * lw, h1); c.lineWidth = 3.4 * u; c.strokeStyle = INK; c.stroke(); c.lineWidth = 2 * u; c.strokeStyle = W1; c.stroke(); // the brace
    c.fillStyle = W1; c.strokeStyle = INK; c.lineWidth = 1.3 * u; c.beginPath(); c.rect(x0 - sd * lw - (sd > 0 ? 0 : 3.4 * u * k), h1 - 2.5 * u, 3.4 * u * k, h0 - h1 + 5 * u); c.fill(); c.stroke(); // its free end
    c.restore();
  }
  // the posts (in front of the leaves' hinges), each with a cap
  for (const sd of [-1, 1]) {
    const px = sd * hw;
    const g = c.createLinearGradient(px - 4 * u, 0, px + 4 * u, 0); g.addColorStop(0, '#c99258'); g.addColorStop(1, '#7a4c22');
    c.fillStyle = g; c.strokeStyle = INK; c.lineWidth = 1.4 * u; c.beginPath(); c.rect(px - 3.6 * u, -ph, 7.2 * u, ph + 3 * u); c.fill(); c.stroke();
    c.fillStyle = '#e0b070'; c.beginPath(); c.rect(px - 5 * u, -ph - 3 * u, 10 * u, 4 * u); c.fill(); c.stroke();
  }
  // the plank over the gate (hung between the posts' tops)
  const pw = GATE.plankW * u, pH = GATE.plankH * u, py = GATE.plankY * u - pH / 2;
  if (o.glow > 0) { const g = c.createRadialGradient(0, py + pH / 2, 0, 0, py + pH / 2, pw * 0.8); g.addColorStop(0, `rgba(255,236,150,${0.6 * o.glow})`); g.addColorStop(1, 'rgba(255,236,150,0)'); c.fillStyle = g; c.fillRect(-pw, py - pH, pw * 2, pH * 3); }
  const gp = c.createLinearGradient(0, py, 0, py + pH); gp.addColorStop(0, '#f1d39a'); gp.addColorStop(1, '#d2a360');
  c.fillStyle = gp; c.strokeStyle = INK; c.lineWidth = 1.5 * u; c.beginPath(); c.roundRect ? c.roundRect(-pw / 2, py, pw, pH, 4 * u) : c.rect(-pw / 2, py, pw, pH); c.fill(); c.stroke();
  c.strokeStyle = 'rgba(120,80,40,0.28)'; c.lineWidth = 1 * u; c.beginPath(); c.moveTo(-pw / 2 + 5 * u, py + pH * 0.36); c.lineTo(pw / 2 - 6 * u, py + pH * 0.36); c.moveTo(-pw / 2 + 8 * u, py + pH * 0.7); c.lineTo(pw / 2 - 4 * u, py + pH * 0.7); c.stroke(); // its grain
  for (const sd of [-1, 1]) { c.fillStyle = '#6a4420'; c.beginPath(); c.arc(sd * (pw / 2 - 3.4 * u), py + pH / 2, 1.3 * u, 0, TAU); c.fill(); } // nails
  { // what the plank says: a star and how many of the world's stars he has ("12 / 18"); the trail open: the star alone
    const cy = py + pH / 2 + 0.3 * u, sr = 6.6 * u;
    if (o.need && !o.star) {
      const txt = `${Math.min(o.have | 0, o.need)}/${o.need}`; c.font = `600 ${Math.round(12.5 * u)}px ${FONT}`; c.textAlign = 'left'; c.textBaseline = 'middle';
      const tw = c.measureText(txt).width, gx = -(sr * 2 + 3 * u + tw) / 2;
      brightStar(c, gx + sr, cy, sr, true);
      c.lineWidth = 2.6 * u; c.strokeStyle = 'rgba(255,244,214,0.9)'; c.strokeText(txt, gx + sr * 2 + 3 * u, cy + 0.5 * u); c.fillStyle = '#3a2008'; c.fillText(txt, gx + sr * 2 + 3 * u, cy + 0.5 * u);
    } else for (const dx of [-1, 0, 1]) brightStar(c, dx * 15 * u, cy - (dx ? 0 : 1 * u), dx ? sr * 0.85 : sr * 1.1, true);
  }
  if (o.lockK != null && o.lockK < 1) { // the padlock on the leaves' meeting; o.lockK > 0: it jumps, turns and is gone
    const k = clamp(o.lockK, 0, 1), sc = 1 + 0.35 * Math.sin(Math.PI * clamp(k * 1.6, 0, 1));
    c.save(); c.globalAlpha *= 1 - ss((k - 0.35) / 0.65); c.translate(0, -13 * u - k * k * 24 * u); c.rotate(k * 0.9); c.scale(sc, sc); padlock(c, 0, 0, 5.4 * u); c.restore();
  }
  c.restore();
  return { x: x - pw / 2, y: y + py, w: pw, h: pH };
}
// the branch as it lies on the map. st: 'locked' | 'open' | 'won'. o: { open (the gate, 0..1), lockK, cloud (0 gone .. 1
// thick), t, calm, glow } -> the plank's box (screen space)
export function drawTrailStub(ctx, L, q, sy, st, o = {}) {
  const u = L.u, P = q.P, fw = forkW(L), K = roadCols(q.w), locked = st === 'locked';
  const line = () => { ctx.beginPath(); for (let k = 0; k < P.length; k++) { const p = P[k]; if (!k) ctx.moveTo(p.x, p.y - sy); else ctx.lineTo(p.x, p.y - sy); } };
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (locked) ctx.globalAlpha *= 0.92;
  line(); ctx.strokeStyle = 'rgba(20,10,0,0.22)'; ctx.lineWidth = fw + 7 * u; ctx.stroke();
  ctx.strokeStyle = K.edge; ctx.lineWidth = fw + 3 * u; ctx.stroke();
  ctx.strokeStyle = K.fill; ctx.lineWidth = fw - 2 * u; ctx.stroke();
  if (st === 'won') { line(); ctx.strokeStyle = '#f6c454'; ctx.lineWidth = fw * 0.5; ctx.stroke(); ctx.strokeStyle = 'rgba(255,244,190,0.55)'; ctx.lineWidth = fw * 0.15; ctx.stroke(); }
  else if (!locked && K.dash && !/,\s*0\)$/.test(K.dash)) { line(); ctx.lineCap = 'butt'; ctx.setLineDash([5 * u, 8 * u]); ctx.strokeStyle = K.dash; ctx.lineWidth = 2.4 * u; ctx.stroke(); ctx.setLineDash([]); }
  ctx.restore();
  // the cloud its far end runs into (the land beyond is not on this map)
  const ck = o.cloud == null ? (locked ? 1 : 0) : o.cloud, t = o.calm ? 0 : o.t || 0;
  if (ck > 0) {
    const ex = q.end.x, ey = q.end.y - sy, drift = (1 - ck) * 26 * u * q.side;
    cloud(ctx, ex + q.side * 10 * u + drift + Math.sin(t * 0.5) * 2 * u, ey - 12 * u, 26 * u, ck, 1);
    cloud(ctx, ex - q.side * 6 * u + drift * 0.6 + Math.sin(t * 0.4 + 2) * 2.4 * u, ey + 5 * u, 30 * u, ck, 2);
    cloud(ctx, ex + q.side * 16 * u + drift * 1.3 + Math.sin(t * 0.6 + 4) * 1.6 * u, ey + 13 * u, 22 * u, ck, 3);
  }
  return drawGate(ctx, q.gate.x + (o.shake || 0), q.gate.y - sy, { u, open: o.open == null ? (locked ? 0 : 1) : o.open, lockK: o.lockK == null ? (locked ? 0 : null) : o.lockK, glow: o.glow || 0, have: o.have, need: o.need, star: o.star });
}

// ---------------------------------------------------------------- the land (its own piece of map)
// where things stand on a land (screen space). o: { A, vt, vb, u, wide, side (the branch's), n (stops), bar (the PLAY
// bar's top, or null) } -> { x0, y0, w, h, entry, stops: [{x, y}], chest {x, y}, P (the path's points), cum, at(s), stopS: [arc lengths] }
const NODES = { // fractions of the land's box: entry, the stops, the chest (side -1: he comes in from the right)
  tall: { entry: [1.06, 0.83], stops: [[0.67, 0.74], [0.3, 0.5], [0.68, 0.33]], chest: [0.34, 0.15] },
  wide: { entry: [1.05, 0.7], stops: [[0.76, 0.66], [0.52, 0.36], [0.3, 0.7]], chest: [0.14, 0.4] },
};
export function landPlan(o) {
  const { A, vt, vb, u, wide, side, n } = o, x0 = A.x, w = A.w, y0 = vt + 6 * u, y1 = (o.bar != null && !wide ? o.bar : vb) - 10 * u, h = y1 - y0;
  const N = wide ? NODES.wide : NODES.tall, X = (f) => x0 + (side < 0 ? f : 1 - f) * w, Y = (f) => y0 + f * h, pt = (q) => ({ x: X(q[0]), y: Y(q[1]) });
  // n stops spread over the plan's stations (2 stops use the first two; the chest stands after the last)
  const stops = N.stops.slice(0, n).map(pt), chest = n < N.stops.length ? pt(N.stops[n]) : pt(N.chest), entry = pt(N.entry);
  const nodes = [entry, ...stops, chest], P = [], stopS = [];
  for (let k = 0; k < nodes.length - 1; k++) { // a soft S between each pair (it leaves and arrives level: the path winds)
    const a = nodes[k], b = nodes[k + 1], dx = b.x - a.x, seg = cubic(a, { x: a.x + dx * 0.55, y: a.y }, { x: b.x - dx * 0.55, y: b.y }, b, 26);
    for (let q = k ? 1 : 0; q < seg.length; q++) P.push(seg[q]);
    stopS.push(0);
  }
  const cum = [0]; for (let k = 1; k < P.length; k++) cum.push(cum[k - 1] + Math.hypot(P[k].x - P[k - 1].x, P[k].y - P[k - 1].y));
  for (let k = 0; k < nodes.length - 1; k++) stopS[k] = cum[Math.min(P.length - 1, (k + 1) * 26)];
  const at = (s) => along(P, clamp(s, 0, cum[cum.length - 1]));
  return { x0, y0, w, h, y1, entry, stops, chest, P, cum, len: cum[cum.length - 1], at, stopS, side, wide, u };
}
// the land's path: the branch's own strokes, wider (it is this map's road). lit: 0..1 of it walked in gold
export function drawLandPath(ctx, PL, w, lit = 0, o = {}) {
  const u = PL.u, K = roadCols(w), P = PL.P, fw = (o.fw || 22) * u;
  const line = (n) => { ctx.beginPath(); for (let k = 0; k <= n; k++) { const p = P[k]; if (!k) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); } };
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (!o.gold) { line(P.length - 1); ctx.strokeStyle = 'rgba(20,10,0,0.22)'; ctx.lineWidth = fw + 8 * u; ctx.stroke();
  ctx.strokeStyle = K.edge; ctx.lineWidth = fw + 3.4 * u; ctx.stroke();
  ctx.strokeStyle = K.fill; ctx.lineWidth = fw - 2 * u; ctx.stroke(); }
  if (!o.gold && K.dash && !/,\s*0\)$/.test(K.dash)) { line(P.length - 1); ctx.lineCap = 'butt'; ctx.setLineDash([6 * u, 9 * u]); ctx.strokeStyle = K.dash; ctx.lineWidth = 2.6 * u; ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = 'round'; }
  if (lit > 0) { let n = 0; const s = lit * PL.len; while (n < P.length - 1 && PL.cum[n + 1] <= s) n++; if (n > 0) { line(n); ctx.strokeStyle = '#f6c454'; ctx.lineWidth = fw * 0.46; ctx.stroke(); ctx.strokeStyle = 'rgba(255,244,190,0.55)'; ctx.lineWidth = fw * 0.14; ctx.stroke(); } }
  ctx.restore();
}
// the cloud that lies over a shut land: banks of puffs over the whole box, k 1 thick .. 0 gone (they part to the sides and
// thin). `holes`: [{ x, y, r }] where the cloud stays thin (the board, the badges: they are read through it)
export function drawLandCloud(ctx, PL, k, t, calm, holes = []) {
  if (k <= 0) return;
  const u = PL.u, cols = PL.wide ? 7 : 4, rows = PL.wide ? 4 : 7, sx = PL.w / cols, sy = (PL.h + 60 * u) / rows, tt = calm ? 0 : t;
  ctx.save();
  ctx.fillStyle = `rgba(214,228,248,${0.5 * k})`; ctx.fillRect(PL.x0, PL.y0 - 20 * u, PL.w, PL.h + 140 * u); // the haze under the banks
  for (let r = 0; r < rows; r++) for (let q = 0; q <= cols; q++) {
    const i = r * 9 + q, bx = PL.x0 + (q + (r % 2 ? 0 : 0.5)) * sx, by = PL.y0 + (r + 0.5) * sy, away = (bx < PL.x0 + PL.w / 2 ? -1 : 1) * (1 - k) * PL.w * 0.75;
    const x = bx + away + Math.sin(tt * 0.3 + i * 1.3) * 6 * u, y = by + Math.sin(tt * 0.22 + i * 2.1) * 4 * u, s = Math.max(sx, sy) * (0.62 + 0.14 * Math.sin(i * 3.7));
    let a = k; for (const h of holes) { const d = Math.hypot(x - h.x, y - h.y); if (d < h.r + s * 0.5) a = Math.min(a, k * clamp((d - h.r * 0.5) / (h.r * 0.5 + s * 0.5), 0, 1) * 0.9); }
    cloud(ctx, x, y, s, a * (0.82 + 0.1 * Math.sin(i)), i);
  }
  ctx.restore();
}
