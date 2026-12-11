// STAR TRAILS on the map (0.8.23, mykee 2026-12-03 19:33: "diverging map pathways with proper design elements ... only
// if the user fulfil all the levels with 3 stars, they would unlock the piece of a map"). The rules live in src/trail.js;
// this file is where a trail goes and what it looks like:
//   THE BRANCH  a narrower road (the side quests' family) leaves the road at a stop and runs off the side of the map: to
//               the screen's edge where that is near, into a bank of cloud where it is not. A gate stands across it, the
//               lock's puzzle hung over it (two pieces: trail.js trailPieces). Shut: a padlock. Open: the two leaves
//               stand wide, the cloud is gone, the way glows.
//   THE LAND    its own piece of map, one screen wide, seen when the map slides aside: a path from the side he came in
//               by, the trail's stops along it, a mystery chest at its end. A world paints its own land (the Farm's:
//               mapfarm.js paintFarmTrail). Shut, it lies under cloud.
// No DOM but canvases. main.js runs it.
import { blockers, roadHit, cubic, plen, padlock, forkW, sidePlan, sideKeep, beanKeep, along, roadAt, roadDir } from './mapside.js';
import { roadCols, brightStar } from './mapscene.js';
import { FONT } from '../ui/ui.js';
import { TRAILS } from '../trail.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const hit = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

// ---------------------------------------------------------------- the branch on the map
// the gate's own box round its foot (map units of u): the leaves, the posts and the plank over them
export const GATE = { hw: 25, up: 72, down: 11, plankW: 60, puzR: 23, puzY: -47 };
const gateBox = (g, u) => ({ x0: g.x - Math.max(GATE.hw + 5, GATE.plankW / 2) * u, x1: g.x + Math.max(GATE.hw + 5, GATE.plankW / 2) * u, y0: g.y - GATE.up * u, y1: g.y + GATE.down * u });
// where every trail leaves the road in this layout (cached on L). -> [{ w, T, i (the stop it leaves at), side (-1 left,
// +1 right), P (its points, map space), len, gate { x, y }, end { x, y }, edge (it runs off the screen), box (tap), strict }]
export function trailPlan(L) {
  if (L._trail) return L._trail;
  const out = []; L._trail = out;
  sidePlan(L); // (the side quests' doors stand first: a trail keeps off them)
  L.trailKeep = (w) => trailKeep(L, w);
  const u = L.u, A = L.A, fw = L.roadW * 0.8, m = fw * 0.5 + 6 * u;
  for (const T of TRAILS) {
    const w = T.w, { out: hard, soft } = blockers(L, w, { noProps: true }), keep = [...sideKeep(L, w), ...beanKeep(L, w)], top = L.bandTop(w);
    let best = null;
    const order = [T.at, T.at + 1, T.at - 1, T.at + 2, T.at + 3, T.at - 2].filter((k) => k >= 0 && k < 5); // (never the boss's stop)
    // 2026-12-11 (mykee on 0.8.29: "the stones say 4-1, 4-2 but you attached it to level 3"): its own stop first, at every
    // strictness, before any neighbour (the stones are numbered from the stop it leaves at)
    // (then its neighbours, the cleanest fit first; the stones then carry that stop's number: main.js trailNo)
    const SX = [2, 1, 0, -1], tries = [...SX.map((strict) => [T.at, strict]), ...SX.flatMap((strict) => order.slice(1).map((k) => [k, strict]))];
    for (const [k, strict] of tries) { // strict 2: clear of everything; 1: may cross a small prop; 0: may cross a landmark's corner too; -1: its end's cloud too (a crowded narrow screen)
      {
        const i = w * 6 + k, st = L.stops[i]; if (!st || best) continue;
        const free = (b, far, gate) => {
          if (b.y0 < top + L.BH * 0.02 || b.y1 > top + L.BH * 0.98) return false;
          for (const h of hard) { if (h.stop === i && !far) continue; if (strict < 1 && h.lm && !gate) continue; if (hit(b, h)) return false; }
          for (const h of keep) if (hit(b, h)) return false;
          if (strict > 1) for (const h of soft) if (hit(b, h)) return false;
          return true;
        };
        for (const sd of st.x - A.x <= A.x1 - st.x ? [-1, 1] : [1, -1]) for (const jd of [1, -1]) {
          // 2026-12-11 (mykee on 0.8.30, the Sunflower Trail at level 4: "it feels like the map is completely attached"): the
          // branch leaves the road at a junction beside its stop (just below it first, else just above), peeling away from
          // the road's own line, never out of the stop's middle (mapside.js roadAt)
          const S = roadAt(L, st, jd), rd = roadDir(L, S.y), away = { x: rd.x * -jd, y: rd.y * -jd }; // (the road's way on, away from the stop)
          const toEdge = sd < 0 ? S.x - A.x : A.x1 - S.x, edge = toEdge <= 180 * u;
          for (const len of edge ? [toEdge + 16 * u] : strict > 0 ? [150 * u, 128 * u] : [150 * u, 128 * u, 110 * u, 96 * u]) for (const dy of [26, 12, 40, 0, 54, -12, 68, -26, -40, 82, 96, -54].map((v) => v * u)) for (const gf of strict > 0 ? [0.56] : [0.56, 0.7, 0.44]) { // (2026-12-09: with the gate kept off landmarks, the last pass also tries shorter trails and the gate further along)
            if (best) break;
            const E = { x: S.x + sd * len, y: st.y + dy };
            const t0x = away.x * 0.55 + sd, t0y = away.y * 0.55, t0l = Math.hypot(t0x, t0y) || 1, h0 = len * 0.42; // (its first handle: out to the side, leaning along the road: it peels off, a Y not a T)
            const P = cubic(S, { x: S.x + (t0x / t0l) * h0, y: S.y + (t0y / t0l) * h0 }, { x: E.x - sd * len * 0.4, y: E.y }, E, 22), tot = plen(P);
            // the gate: past the stop's own box, before the end's cloud
            const s0 = Math.max(37 * u * 1.0, 30) + 6 * u + (GATE.plankW / 2) * u + 3 * u, g = along(P, clamp(tot * gf, s0, tot - 30 * u));
            if (Math.abs(g.x - st.x) < s0 - 1) continue;
            let ok = free(gateBox(g, u), true, true); // (2026-12-09: the gate itself never stands on a landmark; 18:34: nor the end's cloud)
            for (let q = 0; ok && q < P.length; q++) {
              const p = P[q], d = Math.hypot(p.x - S.x, p.y - S.y);
              if (d < L.stopR * 1.25) continue;
              if (p.x < A.x + 2 || p.x > A.x1 - 2) continue; // (past the screen's edge: nothing to hit)
              const b = { x0: p.x - m, x1: p.x + m, y0: p.y - m, y1: p.y + m };
              if (!free(b, d > L.stopR * 2.4) || (d > L.stopR * 1.9 && roadHit(L, b, 3 * u))) ok = false;
            }
            const end = edge ? { x: sd < 0 ? A.x + 20 * u : A.x1 - 20 * u, y: E.y } : { x: E.x, y: E.y };
            if (ok && !edge && !(free({ x0: end.x - 37 * u, x1: end.x + 37 * u, y0: end.y - 27 * u, y1: end.y + 20 * u }, true, strict >= 0) && end.x > A.x + 40 * u && end.x < A.x1 - 40 * u)) ok = false;
            if (!ok) continue;
            // 2026-12-10 (mykee: the trail goes on sideways from the lock dial, "a single side arm as a whole"): a short
            // branch runs on, level, from its end off the screen's edge where the grass there is clear, so the land beside
            // the map meets it road to road when he swipes across (it ends with a level tangent: the run on is smooth)
            let xedge = edge;
            if (!edge) {
              const X = sd < 0 ? A.x - 16 * u : A.x1 + 16 * u, nx = Math.max(2, Math.ceil(Math.abs(X - E.x) / (10 * u))), ext = [];
              for (let q = 1; q <= nx; q++) ext.push({ x: E.x + ((X - E.x) * q) / nx, y: E.y });
              const clear = ext.every((p) => { if (p.x < A.x + 2 || p.x > A.x1 - 2) return true; const b = { x0: p.x - m, x1: p.x + m, y0: p.y - m, y1: p.y + m }; return !hard.some((h) => hit(b, h)) && !keep.some((h) => hit(b, h)) && !roadHit(L, b, 3 * u); }); // (the run on keeps off every landmark, whatever the pass)
              if (clear) { P.push(...ext); xedge = true; }
              else if (L.S > 0) { if (strict > -1) continue; P.push(...ext); xedge = true; } // (the continuous map: the branch always reaches the side room, where the trail goes on)
            }
            const xs = P.map((p) => clamp(p.x, A.x, A.x1)), gb = gateBox(g, u);
            best = { w, T, i, side: sd, join: { x: S.x, y: S.y, dir: jd }, P, len: plen(P), gate: { x: g.x, y: g.y }, end: xedge ? { x: sd < 0 ? A.x + 20 * u : A.x1 - 20 * u, y: E.y } : end, edge: xedge, strict,
              box: { x0: Math.min(...xs, gb.x0), x1: Math.max(...xs, gb.x1), y0: Math.min(gb.y0, ...P.map((p) => p.y - m)), y1: Math.max(gb.y1, ...P.map((p) => p.y + m)) } };
          }
        }
      }
      if (best) break;
    }
    if (best && L.S > 0) sideRun(L, best);
    if (best) out.push(best);
  }
  // 2026-12-10: the Farm's small props (the farmhouse, the rooster's post) are placed again now that the branches are
  // known, and keep off them (mapfarm planProps reads L.trailKeep): the branch runs on to the edge, they step aside
  if (L._farm) L._farm.props = null;
  return out;
}
// 2026-12-10 THE CONTINUOUS MAP (mykee 06:51/07:00: "one continuous road ... smooth curves fitting the world map", the
// stones numbered from the level it leaves): past the screen's edge the branch goes on into the side room as the trail
// itself, one road to the chest. Its stops stand row by row (out, back, out: a ploughman's way), each a little off the
// grid so it never reads stamped, joined by one curve (a spline through them, U-turns bowed out at the row ends, then the
// map road's smoothing). q gains PL: the trail in map space (the shape the trail's page reads: stops, chest, P, cum, at)
const rngT = (seed) => { let v = (seed * 9301 + 49297) % 233280 || 1; return () => (v = (v * 9301 + 49297) % 233280) / 233280; };
// a curve given as dense points -> the way through it: n stops and the chest at even steps along it (after a run in from
// the branch), with a bend point between each two so the spline keeps the curve; null when two stops that are not
// neighbours on the road come closer than minGap (a shape that does not fit this room)
function wayAlong(C, n, lead, minGap, R) {
  const cum = [0]; for (let k = 1; k < C.length; k++) cum.push(cum[k - 1] + Math.hypot(C[k].x - C[k - 1].x, C[k].y - C[k - 1].y));
  const tot = cum[cum.length - 1], step = (tot - lead) / n; if (step < minGap * 0.92) return null;
  const at = (sv) => { let i = 1; while (i < cum.length - 1 && cum[i] < sv) i++; const k = (sv - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]); return { x: C[i - 1].x + (C[i].x - C[i - 1].x) * k, y: C[i - 1].y + (C[i].y - C[i - 1].y) * k }; };
  const way = [], stops = []; let chest = null;
  for (let k = 0; k <= n; k++) {
    const sv = lead + step * k;
    if (k) way.push({ ...at(sv - step * 0.5) }); else if (lead > step * 0.6) way.push({ ...at(lead * 0.5) });
    const pt = { ...at(sv), stop: k < n ? 1 : 0, chest: k === n ? 1 : 0 }; way.push(pt);
    if (k < n) stops.push(pt); else chest = pt;
  }
  // 2026-12-10 (the overlap audit at 412x915): the chest's box is taller than a stop's; when the last stop sits close, the chest
  // steps on along the road's last heading until the two boxes clear (it stood on stop 9 of the Farm's trail)
  if (stops.length && chest) {
    const ls = stops[stops.length - 1], need = R * 3.4, d = Math.hypot(chest.x - ls.x, chest.y - ls.y), e = C[C.length - 1], f = C[Math.max(0, C.length - 4)], l = Math.hypot(e.x - f.x, e.y - f.y) || 1;
    if (d < need) { const m = need - d; chest.x += ((e.x - f.x) / l) * m; chest.y += ((e.y - f.y) / l) * m; } // (the same point is the way's last: the road follows it)
  }
  const all = [...stops, chest];
  for (let i = 0; i < all.length; i++) for (let j = i + 2; j < all.length; j++) if (Math.hypot(all[i].x - all[j].x, all[i].y - all[j].y) < Math.max(minGap, R * 2.5)) return null;
  return { way, stops, chest };
}
// a smooth curve through key points (Catmull-Rom, then densified): the shapes below are drawn as a few key points
function through(K, per = 24) {
  const C = [];
  for (let k = 0; k < K.length - 1; k++) {
    const p0 = K[k - 1] || { x: 2 * K[0].x - K[1].x, y: 2 * K[0].y - K[1].y }, a = K[k], b = K[k + 1], p3 = K[k + 2] || { x: 2 * b.x - a.x, y: 2 * b.y - a.y };
    for (let i = k ? 1 : 0; i <= per; i++) { const t = i / per, t2 = t * t, t3 = t2 * t;
      C.push({ x: 0.5 * (2 * a.x + (-p0.x + b.x) * t + (2 * p0.x - 5 * a.x + 4 * b.x - p3.x) * t2 + (-p0.x + 3 * a.x - 3 * b.x + p3.x) * t3), y: 0.5 * (2 * a.y + (-p0.y + b.y) * t + (2 * p0.y - 5 * a.y + 4 * b.y - p3.y) * t2 + (-p0.y + 3 * a.y - 3 * b.y + p3.y) * t3) }); }
  }
  return C;
}
const SHAPES = {
  // the Sunflower Trail: a country lane that first swoops out and round the foot of the field, then climbs back and forth
  // through it to the chest at its top: the whole room, no two swings alike
  0: (L, q, o) => {
    const { sd, xa, xb, R, minGap, top, BH, E0, yE, n } = o, u = L.u;
    const xn = xa + sd * (R * 1.1 + 14 * u), xf = xb - sd * (R * 1.4 + 10 * u), X = (f) => xn + (xf - xn) * f;
    const yA = top + BH * 0.08, yB = top + BH * 0.93, up = yE - yA, dn = yB - yE;
    for (const sc of [1, 0.9, 0.8]) {
      const K = [{ x: E0.x, y: E0.y }];
      if (dn > R * 3.2) K.push({ x: X(0.3), y: yE + dn * 0.55 * sc }, { x: X(0.62), y: yE + dn * 0.92 * sc }, { x: X(0.93), y: yE + dn * 0.35 }, { x: X(0.9), y: yE - up * 0.12 });
      else K.push({ x: X(0.45), y: yE + dn * 0.3 }, { x: X(0.9), y: yE - up * 0.1 });
      K.push({ x: X(0.5), y: yE - up * 0.32 * sc }, { x: X(0.1), y: yE - up * 0.48 }, { x: X(0.3), y: yE - up * 0.72 }, { x: X(0.82), y: yE - up * 0.8 }, { x: X(0.62), y: yA + R * 0.6 });
      const r = wayAlong(through(K), n, minGap * 0.6, minGap, R); if (r) return r;
    }
    return null;
  },
  // the Toadstool Trail: a fairy ring, a spiral that curls in to the chest at its heart
  1: (L, q, o) => {
    const { sd, xa, xb, R, minGap, top, BH, yE, n } = o, u = L.u;
    const xn = xa + sd * (R * 1.0 + 10 * u), xf = xb - sd * (R * 1.4 + 10 * u), cx = (xn + xf) / 2, rx0 = Math.abs(xf - xn) / 2;
    const ry0 = Math.min(BH * 0.41, rx0 * 2.4), cy = clamp(yE, top + BH * 0.06 + ry0, top + BH * 0.95 - ry0);
    if (rx0 < R * 2.4) return null;
    const up = yE >= cy, rot = (up ? 1 : -1) * sd, th0 = sd > 0 ? Math.PI : 0; // (round from the near side, first the way with more room)
    for (const turns of [1.15, 1.05, 1.25, 0.95]) {
      const gap = minGap * 1.02, C = [];
      for (let i = 0; i <= 320; i++) {
        const f = i / 320, ph = f * turns * Math.PI * 2, shrink = gap * (ph / (Math.PI * 2)), th = th0 + rot * ph;
        const rx = Math.max(R * 0.5, rx0 - shrink), ry = Math.max(R * 1.2, ry0 - shrink * 1.15);
        C.push({ x: cx + rx * Math.cos(th), y: cy + ry * Math.sin(th) });
      }
      const r = wayAlong(C, n, minGap * 0.35, minGap * 0.95, R); if (r) return r;
    }
    return null;
  },
};
function sideRun(L, q) {
  const u = L.u, n = q.T.levels.length, sd = q.side, S = L.S, R = L.stopR, rnd = rngT(q.w * 71 + 7);
  const xa = sd > 0 ? L.W : 0, xb = sd > 0 ? L.W + S : -S; // the room's near edge (the column's) .. its far edge
  const m = R * 1.6 + 10 * u, minGap = R * 2.7, near = xa + sd * (R * 1.3 + minGap * 0.55), far = xb - sd * m;
  const per = clamp(Math.floor(Math.abs(far - near) / minGap) + 1, 2, 4), slots = n + 1; // (+1: the chest takes the next place)
  const rows = Math.ceil(slots / per), top = L.bandTop(q.w), BH = L.BH, E0 = q.P[q.P.length - 1], yE = E0.y;
  const upRoom = yE - (top + BH * 0.08), dnRoom = top + BH * 0.95 - yE, dir = upRoom >= dnRoom ? -1 : 1, room = Math.max(upRoom, dnRoom);
  const rowGap = clamp(room / Math.max(1, rows - 0.6), R * 2.3, R * 3.6);
  let way = [], stops = [], chest = null;
  // 2026-12-10 (mykee on 0.8.28: "all the trails have exactly the same curves and layout"): each trail has its own shape.
  // The Sunflower Trail winds up through its field as a lazy country lane (wide swings, each a little smaller); the
  // Toadstool Trail is a fairy ring, a spiral that curls in to the chest at its heart. Any other trail, or a room too small
  // for its shape, keeps the rows (out, back, out)
  const shape = SHAPES[q.w] && L.S > 0 ? SHAPES[q.w](L, q, { sd, xa, xb, R, minGap, top, BH, E0, yE, dir, n, rnd }) : null;
  if (shape) ({ way, stops, chest } = shape);
  else for (let k = 0; k < slots; k++) {
    const r = Math.floor(k / per), j = k % per, f = per === 1 ? 0.5 : j / (per - 1), ff = r % 2 ? 1 - f : f; // out on the first row, back on the next
    const x = near + (far - near) * ff + (j && j < per - 1 ? (rnd() - 0.5) * minGap * 0.3 : 0), y = yE + dir * rowGap * r + (rnd() - 0.5) * R * 0.5 * (r || j ? 1 : 0);
    if (k && j === 0) { const pv = way[way.length - 1], out = r % 2 ? 1 : -1; way.push({ x: pv.x + sd * out * minGap * 0.42, y: (pv.y + y) / 2 }); } // (a row that went out bows on out; one that came back bows toward the column) // the U-turn bows out past the row's end
    const pt = { x, y, stop: k < n ? 1 : 0, chest: k === n ? 1 : 0 }; way.push(pt);
    if (k < n) stops.push(pt); else chest = pt;
  }
  // the curve: the connector as it is, then a spline through the way (each tangent the line between its neighbours)
  const W = [{ x: E0.x, y: E0.y }, ...way], P = q.P.slice(0, -1), idx = [], N = 14;
  for (let k = 0; k < W.length - 1; k++) {
    const a = W[k], b = W[k + 1], p0 = W[k - 1] || { x: a.x - sd * 40 * u, y: a.y }, p3 = W[k + 2] || { x: b.x * 2 - a.x, y: b.y * 2 - a.y }, T = 0.42;
    const seg = cubic(a, { x: a.x + (b.x - p0.x) * T, y: a.y + (b.y - p0.y) * T }, { x: b.x - (p3.x - a.x) * T, y: b.y - (p3.y - a.y) * T }, b, N);
    for (let i = 0; i < seg.length; i++) P.push(seg[i]);
    if (b.stop || b.chest) idx.push(P.length - 1);
  }
  const fixed = q.P.length - 1; // (the connector and the gate on it stay where they are)
  for (let it = 0; it < 12; it++) { const Q = P.map((p) => ({ x: p.x, y: p.y })); for (let i = fixed + 1; i < P.length - 1; i++) { P[i].x = Q[i].x * 0.5 + (Q[i - 1].x + Q[i + 1].x) * 0.25; P[i].y = Q[i].y * 0.5 + (Q[i - 1].y + Q[i + 1].y) * 0.25; } }
  stops.forEach((pt, j) => { pt.x = P[idx[j]].x; pt.y = P[idx[j]].y; });
  chest.x = P[idx[n]].x; chest.y = P[idx[n]].y;
  const cum = [0]; for (let k = 1; k < P.length; k++) cum.push(cum[k - 1] + Math.hypot(P[k].x - P[k - 1].x, P[k].y - P[k - 1].y));
  const xs = P.map((p) => p.x), ys = P.map((p) => p.y), pad = R * 2;
  const x0 = Math.min(xa, xb), y0 = Math.min(...ys) - pad * 1.6, y1 = Math.max(...ys) + pad;
  q.P = P; q.len = cum[cum.length - 1]; q.edge = true; q.end = { x: chest.x, y: chest.y };
  q.PL = { x0, y0, w: S, h: y1 - y0, y1, entry: P[0], stops, chest, P, cum, len: q.len, at: (s) => along(P, clamp(s, 0, q.len)), stopS: idx.map((i) => cum[i]).slice(0, n), side: sd, wide: false, u, map: true };
  q.box = { x0: Math.min(q.box.x0, ...xs), x1: Math.max(q.box.x1, ...xs), y0: Math.min(q.box.y0, y0), y1: Math.max(q.box.y1, y1) };
}
export const trailSpot = (L, w) => trailPlan(L).find((q) => q.w === w) || null;
// what others keep clear of (the mid gates' boards, a world's small props)
export function trailKeep(L, w) {
  const q = (L._trail || []).find((p) => p.w === w); if (!q) return [];
  const u = L.u, mm = L.roadW * 0.4 + 10 * u, out = [gateBox(q.gate, u)];
  for (let k = 0; k < q.P.length; k += 3) out.push({ x0: q.P[k].x - mm, x1: q.P[k].x + mm, y0: q.P[k].y - mm, y1: q.P[k].y + mm });
  if (!q.edge) out.push({ x0: q.end.x - 40 * u, x1: q.end.x + 40 * u, y0: q.end.y - 46 * u, y1: q.end.y + 24 * u }); // (2026-12-08: the end's cloud stands taller than its foot: the map's creatures keep off all of it)
  if (q.PL) for (const p of q.PL.stops) out.push({ x0: p.x - L.stopR * 1.1, x1: p.x + L.stopR * 1.1, y0: p.y - L.stopR * 1.6, y1: p.y + L.stopR * 1.1 }); // (2026-12-11: its stones in the side room too, as the audit boxes them: a pine at the column's edge stood on 2-1's corner)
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
// ---- the lock's puzzle (trail.js trailPieces): a round seal with the trail's flower on it, cut in two jigsaw pieces. A
// piece not whole yet is OFF COLOUR and filled from its foot as far as its stars go (the rest is bare slate); whole, it
// has its full colours. All whole and joined: the cut is gone, the rim is gold.
// pieces: [{ fill 0..1, whole }]. o: { w (the world: its flower), t, calm, joined (0 apart .. 1 one seal), pulse (0..1: the
// bare part of an unfinished piece blinks: this is what is missing), flash: [0..1 a piece] (a white burst over it) }
const PAL = {
  bare: { bg: '#525f77', petal: '#67758e', ink: '#3b465a', seed: '#465068', dot: '#3b465a' },
  off: { bg: '#8d9a86', petal: '#cdbf8c', ink: '#6a6148', seed: '#8c775c', dot: '#6a5a45' },
  full: [{ bg: '#4fb6ee', petal: '#ffd22e', petal2: '#ff9d0c', ink: '#7a3c00', seed: '#7a4418', dot: '#4a260a' }, { bg: '#2f7a46', petal: '#ff6a4e', petal2: '#d8302a', ink: '#5a1410', seed: '#fff1d6', dot: '#c8402e' }], // by world (the Farm: a sunflower on a blue sky; 2026-12-08 the Wild Woods: a red toadstool-flower on the forest's green)
};
function flower(c, R, K) {
  c.fillStyle = K.bg; c.fillRect(-R * 1.3, -R * 1.3, R * 2.6, R * 2.6);
  c.lineJoin = 'round'; c.strokeStyle = K.ink; c.lineWidth = Math.max(0.6, R * 0.05);
  for (let lay = 0; lay < 2; lay++) for (let i = 0; i < 12; i++) {
    const a = (i + lay * 0.5) * (TAU / 12), rr = lay ? 0.6 : 0.68;
    c.save(); c.rotate(a); c.beginPath(); c.ellipse(0, -R * rr, R * 0.15, R * 0.3, 0, 0, TAU);
    if (K.petal2) { const g = c.createLinearGradient(0, -R * 0.95, 0, -R * 0.35); g.addColorStop(0, K.petal); g.addColorStop(1, lay ? K.petal : K.petal2); c.fillStyle = g; } else c.fillStyle = K.petal;
    c.fill(); c.stroke(); c.restore();
  }
  c.fillStyle = K.seed; c.beginPath(); c.arc(0, 0, R * 0.42, 0, TAU); c.fill(); c.stroke();
  c.fillStyle = K.dot; for (let i = 0; i < 9; i++) { const a = i * 2.4, d = R * 0.3 * Math.sqrt((i + 0.6) / 9); c.beginPath(); c.arc(Math.cos(a) * d, Math.sin(a) * d, R * 0.045, 0, TAU); c.fill(); }
}
// one piece's outline: half the disc, the cut down the middle with a knob (the left piece has it, the right piece its hole)
function piecePath(c, R, p) {
  const A = (145 * Math.PI) / 180;
  c.beginPath(); c.moveTo(0, -R); c.arc(0, 0, R, -Math.PI / 2, Math.PI / 2, !p); c.lineTo(0, R * 0.14); c.arc(R * 0.2, 0, R * 0.244, A, -A, true); c.closePath();
}
export function drawPuzzle(c, x, y, r, pieces, o = {}) {
  const R = r * 0.84, j = ss(o.joined || 0), gap = r * 0.075 * (1 - j), whole = pieces.every((q) => q.whole), FULL = PAL.full[o.w || 0] || PAL.full[0], t = o.calm ? 0 : o.t || 0;
  c.save(); c.translate(x, y); c.lineJoin = 'round';
  c.fillStyle = 'rgba(20,12,4,0.3)'; c.beginPath(); c.ellipse(0, r * 0.1, r * 1.04, r * 1.02, 0, 0, TAU); c.fill(); // its shadow on the beam
  c.fillStyle = '#2c1a0a'; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill(); // the plate the pieces lie on
  for (const q of pieces) {
    const p = q.p, sd = p ? 1 : -1, f = clamp(q.fill, 0, 1);
    c.save(); c.translate(sd * gap, 0);
    piecePath(c, R, p); c.save(); c.clip();
    flower(c, R, q.whole ? FULL : PAL.bare);
    if (!q.whole && f > 0) { // filled from the foot, off colour; a lit line where the fill stands
      const yf = R - 2 * R * f;
      c.save(); c.beginPath(); c.rect(-R * 1.3, yf, R * 2.6, R * 2.6); c.clip(); flower(c, R, PAL.off); c.restore();
      c.strokeStyle = 'rgba(255,246,214,0.75)'; c.lineWidth = Math.max(1, r * 0.05); c.beginPath(); c.moveTo(-R * 1.3, yf); c.lineTo(R * 1.3, yf); c.stroke();
    }
    if (!q.whole && o.pulse > 0) { c.fillStyle = `rgba(255,255,255,${0.34 * o.pulse})`; c.fillRect(-R * 1.3, -R * 1.3, R * 2.6, R * 1.3 + R - 2 * R * f); } // what is missing
    if (q.whole) { // a gleam crossing it
      const k = ((t * 0.45 + p * 0.5) % 1) * 3 - 1, g = c.createLinearGradient(-R + k * R * 2 - R * 0.4, -R, -R + k * R * 2 + R * 0.4, R); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.42)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(-R * 1.3, -R * 1.3, R * 2.6, R * 2.6);
    }
    const fl = (o.flash && o.flash[p]) || 0; if (fl > 0) { c.fillStyle = `rgba(255,255,240,${0.9 * fl})`; c.fillRect(-R * 1.3, -R * 1.3, R * 2.6, R * 2.6); }
    c.restore();
    piecePath(c, R, p); c.lineWidth = Math.max(1, r * 0.075); c.strokeStyle = q.whole ? `rgba(122,60,0,${1 - j * (whole ? 1 : 0)})` : '#2a3344'; c.stroke();
    c.restore();
  }
  // the rim: bronze, gold once every piece is whole
  const g = c.createLinearGradient(0, -r, 0, r); if (whole) { g.addColorStop(0, '#fff3a8'); g.addColorStop(0.5, '#ffc928'); g.addColorStop(1, '#d98a06'); } else { g.addColorStop(0, '#d9b98a'); g.addColorStop(0.5, '#b08650'); g.addColorStop(1, '#7c5a30'); }
  c.lineWidth = r * 0.17; c.strokeStyle = '#3a2008'; c.beginPath(); c.arc(0, 0, r * 0.96, 0, TAU); c.stroke();
  c.lineWidth = r * 0.11; c.strokeStyle = g; c.stroke();
  c.restore();
}
// the wooden gate with the lock's puzzle over it, standing at (x, y) (its foot, on the path). o: { u, open (0 shut .. 1
// wide), lockK (null: no padlock; 0..1: it breaks away), glow, pieces + w, joined, pulse, flash, t, calm (drawPuzzle's),
// mk (the puzzle's size: a pop), turn (it turns on its nail) } -> the puzzle's spot { x, y, r }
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
  // the beam between the posts' tops, and the lock's PUZZLE hung on it (0.8.23, 2026-12-04: the plank with its "12/18"
  // is gone: the count is a picture now)
  const pw = GATE.plankW * u, by = -ph - 1 * u, mk = o.mk || 1, mr = GATE.puzR * u, my = GATE.puzY * u;
  c.fillStyle = '#b98045'; c.strokeStyle = INK; c.lineWidth = 1.4 * u; c.beginPath(); c.rect(-hw - 2 * u, by - 2.4 * u, hw * 2 + 4 * u, 4.8 * u); c.fill(); c.stroke();
  if (o.glow > 0) { const g = c.createRadialGradient(0, my, mr * 0.4, 0, my, mr * 2.1); g.addColorStop(0, `rgba(255,236,150,${0.7 * o.glow})`); g.addColorStop(1, 'rgba(255,236,150,0)'); c.fillStyle = g; c.fillRect(-mr * 2.2, my - mr * 2.2, mr * 4.4, mr * 4.4); }
  if (o.pieces) { c.save(); c.translate(0, my); c.rotate(o.turn || 0); drawPuzzle(c, 0, 0, mr * mk, o.pieces, { w: o.w, t: o.t, calm: o.calm, joined: o.joined, pulse: o.pulse, flash: o.flash }); c.restore(); }
  if (o.lockK != null && o.lockK < 1) { // the padlock on the leaves' meeting; o.lockK > 0: it jumps, turns and is gone
    const k = clamp(o.lockK, 0, 1), sc = 1 + 0.35 * Math.sin(Math.PI * clamp(k * 1.6, 0, 1));
    c.save(); c.globalAlpha *= 1 - ss((k - 0.35) / 0.65); c.translate(0, -13 * u - k * k * 24 * u); c.rotate(k * 0.9); c.scale(sc, sc); padlock(c, 0, 0, 5.4 * u); c.restore();
  }
  c.restore();
  return { x, y: y + my, r: mr };
}
// the branch as it lies on the map. st: 'locked' | 'open' | 'won'. o: { open (the gate, 0..1), lockK, cloud (0 gone .. 1
// thick), t, calm, glow } -> the plank's box (screen space)
export function drawTrailStub(ctx, L, q, sy, st, o = {}) {
  const u = L.u, P = q.P, fw = L.roadW * 0.8, K = roadCols(q.w), locked = st === 'locked'; // 0.8 of the road (was the side quests' 0.56: mykee 18:13, too thin)
  const line = () => { ctx.beginPath(); for (let k = 0; k < P.length; k++) { const p = P[k]; if (!k) ctx.moveTo(p.x, p.y - sy); else ctx.lineTo(p.x, p.y - sy); } };
  const painted = L.S > 0; // (2026-12-10 the continuous map: the trail's road is painted with the band, all the way to its chest)
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (!painted) {
  line(); ctx.strokeStyle = 'rgba(20,10,0,0.22)'; ctx.lineWidth = fw + 7 * u; ctx.stroke();
  ctx.strokeStyle = K.edge; ctx.lineWidth = fw + 3 * u; ctx.stroke();
  ctx.strokeStyle = K.fill; ctx.lineWidth = fw - 2 * u; ctx.stroke();
  if (st === 'won') { line(); ctx.strokeStyle = '#f6c454'; ctx.lineWidth = fw * 0.5; ctx.stroke(); ctx.strokeStyle = 'rgba(255,244,190,0.55)'; ctx.lineWidth = fw * 0.15; ctx.stroke(); }
  else if (!locked && K.dash && !/,\s*0\)$/.test(K.dash)) { line(); ctx.lineCap = 'butt'; ctx.setLineDash([5 * u, 8 * u]); ctx.strokeStyle = K.dash; ctx.lineWidth = 2.4 * u; ctx.stroke(); ctx.setLineDash([]); }
  }
  ctx.restore();
  // the cloud its far end runs into (the land beyond is not on this map)
  const ck = o.cloud == null ? (locked ? 1 : 0) : o.cloud, t = o.calm ? 0 : o.t || 0;
  // 2026-12-10 (mykee: "show the complete map locked in, all the branches ... so people comprehend the vastness"): no cloud
  // at the branch's end any more. A signpost stands there with the land's own picture on a round board (it sways a
  // little): the way goes on to a real place, and a tap on the gate shows that land whole, locked
  if (ck > 0 && !q.edge && !painted) trailSign(ctx, q.end.x, q.end.y - sy, u, q.w, q.side, t, ck); // (an arm that runs off the screen's edge needs no sign: the road itself goes on)
  return drawGate(ctx, q.gate.x + (o.shake || 0), q.gate.y - sy, { u, w: q.w, t, calm: o.calm, open: o.open == null ? (locked ? 0 : 1) : o.open, lockK: o.lockK == null ? (locked ? 0 : null) : o.lockK, glow: o.glow || 0, pieces: o.pieces, joined: o.joined, pulse: o.pulse, flash: o.flash, mk: o.mk, turn: o.turn });
}

// the signpost at a branch's end: a post, a round board in the land's colours with its picture (the Farm's trail: a
// sunflower; the Wild Woods': a toadstool), a little arrow plank pointing on (k: 0..1, it fades as the way opens)
function trailSign(c, x, y, u, w, side, t, k) {
  const sw = Math.sin(t * 1.3 + w) * 0.04, R = 15 * u, by = y - 15 * u, sc = 11 / 15; // (it stays inside the box the old cloud kept free: no new crowding)
  c.save(); c.globalAlpha *= k;
  c.fillStyle = 'rgba(30,20,5,0.22)'; c.beginPath(); c.ellipse(x, y + 2 * u, 13 * u, 4 * u, 0, 0, TAU); c.fill();
  c.fillStyle = '#7a4a24'; c.fillRect(x - 2.4 * u, by, 4.8 * u, y - by + 1 * u); c.fillStyle = '#9a6334'; c.fillRect(x - 2.4 * u, by, 1.8 * u, y - by);
  c.save(); c.translate(x + side * 6 * u, y - 4 * u); c.rotate(sw); c.scale(0.8, 0.8); // the arrow plank: on, along the way
  c.fillStyle = '#c8894a'; c.strokeStyle = '#5a3414'; c.lineWidth = 1.6 * u; c.beginPath(); const d = side, L0 = -4 * u, L1 = 17 * u;
  c.moveTo(d * L0, -4 * u); c.lineTo(d * L1, -4 * u); c.lineTo(d * (L1 + 6 * u), 0); c.lineTo(d * L1, 4 * u); c.lineTo(d * L0, 4 * u); c.closePath(); c.fill(); c.stroke(); c.restore();
  c.save(); c.translate(x, by); c.rotate(sw * 1.4); c.scale(sc, sc);
  const g = c.createRadialGradient(-R * 0.3, -R * 0.4, R * 0.1, 0, 0, R); g.addColorStop(0, w === 1 ? '#bfe3a4' : '#fff1b0'); g.addColorStop(1, w === 1 ? '#4f8a3a' : '#e7b440');
  c.beginPath(); c.arc(0, 0, R, 0, TAU); c.fillStyle = g; c.fill(); c.lineWidth = 3 * u; c.strokeStyle = '#6b3f1c'; c.stroke();
  if (w === 1) { // a toadstool
    c.fillStyle = '#fff3dc'; c.beginPath(); c.moveTo(-3.2 * u, 9 * u); c.quadraticCurveTo(-2.4 * u, 1 * u, -2.6 * u, -1 * u); c.lineTo(2.6 * u, -1 * u); c.quadraticCurveTo(2.4 * u, 1 * u, 3.2 * u, 9 * u); c.closePath(); c.fill();
    c.fillStyle = '#d8382a'; c.beginPath(); c.ellipse(0, -2 * u, 9.5 * u, 7 * u, 0, Math.PI, TAU); c.closePath(); c.fill();
    c.fillStyle = '#fff'; for (const [dx, dy, r] of [[-4.5, -4, 1.6], [1, -6.5, 1.4], [5, -3.6, 1.3]]) { c.beginPath(); c.arc(dx * u, dy * u, r * u, 0, TAU); c.fill(); }
  } else if (w === 0) { // a sunflower
    c.fillStyle = '#ffd22e'; for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + t * 0.2; c.beginPath(); c.ellipse(Math.cos(a) * 6.5 * u, Math.sin(a) * 6.5 * u, 4 * u, 2.1 * u, a, 0, TAU); c.fill(); }
    c.fillStyle = '#6b3a14'; c.beginPath(); c.arc(0, 0, 4.6 * u, 0, TAU); c.fill();
  } else brightStar(c, 0, 0, 8 * u, true);
  c.restore();
  c.restore();
}

// ---------------------------------------------------------------- the land (its own piece of map)
// where things stand on a land (screen space). o: { A, vt, vb, u, wide, side (the branch's), n (stops), bar (the PLAY
// bar's top, or null) } -> { x0, y0, w, h, entry, stops: [{x, y}], chest {x, y}, P (the path's points), cum, at(s), stopS: [arc lengths] }
// THE ROAD WINDS (mykee 2026-12-04 03:05 + 03:19: "super twists and turns and more levels ... make the road with twists and
// turns"; 11:08: "rather than having a zig zag similar or symmetric pattern in farm trail, we could have a different
// asymmetric pattern but should be visually good"). So it is a hand-laid country lane, not a switchback: a long lazy
// sweep, then two stops close together on one bend, a tight hook, a stop on a straight... No two stretches are the same
// length, no two bends the same size, and the stops do not sit at the turns only. One lane per screen shape, laid for nine
// stops: [x, y] fractions of the land's box, `1` marks a stop, the rest only shape the lane. The curve is a smooth spline
// through all of them. A shorter trail walks the first part of the same lane, stretched to fill the land.
const LANE = {
  tall: { entry: [1.06, 0.955], chest: [0.27, 0.09], pts: [
    [0.68, 0.905, 1], [0.4, 0.905], [0.23, 0.79, 1], [0.3, 0.73], [0.57, 0.7, 1], [0.77, 0.625, 1], [0.84, 0.56],
    [0.5, 0.525, 1], [0.2, 0.475], [0.22, 0.41, 1], [0.42, 0.345, 1], [0.7, 0.33], [0.78, 0.26, 1], [0.74, 0.19], [0.5, 0.175, 1]] },
  wide: { entry: [1.05, 0.6], chest: [0.07, 0.4], pts: [
    [0.925, 0.72, 1], [0.935, 0.46], [0.83, 0.3, 1], [0.735, 0.27, 1], [0.68, 0.48], [0.64, 0.7, 1], [0.585, 0.83],
    [0.53, 0.58, 1], [0.47, 0.3, 1], [0.43, 0.2], [0.37, 0.36, 1], [0.33, 0.61], [0.29, 0.68, 1], [0.2, 0.6, 1]] },
};
// 2026-12-08 a ten-stop trail (the Wild Woods' forged branch): the same lanes with one more stop before the chest
LANE.tall10 = { entry: LANE.tall.entry, chest: [0.14, 0.1], pts: [...LANE.tall.pts.slice(0, -2), [0.72, 0.18], [0.6, 0.15, 1], [0.36, 0.215, 1]] };
LANE.wide10 = { entry: LANE.wide.entry, chest: [0.075, 0.3], pts: [...LANE.wide.pts.slice(0, -1), [0.2, 0.62, 1], [0.22, 0.37, 1]] };
const SHORT = { // a trail of three stops or fewer: a short path (fractions of the land's box: entry, the stops, the chest)
  tall: { entry: [1.06, 0.83], stops: [[0.67, 0.74], [0.3, 0.5], [0.68, 0.33]], chest: [0.34, 0.15] },
  wide: { entry: [1.05, 0.7], stops: [[0.76, 0.66], [0.52, 0.36], [0.3, 0.7]], chest: [0.14, 0.4] },
};
// -> { entry, chest, way: [[x, y, stop?]] } the points the lane runs through between the entry and the chest
function nodesFor(n, wide) {
  if (n <= 3) { const N = wide ? SHORT.wide : SHORT.tall; return { entry: N.entry, way: N.stops.slice(0, n).map((q) => [q[0], q[1], 1]), chest: n < N.stops.length ? N.stops[n] : N.chest, soft: 1 }; }
  const L = n >= 10 ? (wide ? LANE.wide10 : LANE.tall10) : wide ? LANE.wide : LANE.tall, all = L.pts.filter((q) => q[2]).length;
  if (n >= all) return { entry: L.entry, way: L.pts, chest: L.chest };
  // fewer stops than the lane has: its first n, stretched along the land's long side so the last one still ends by the chest
  let cut = 0, seen = 0; while (seen < n) if (L.pts[cut++][2]) seen++;
  const way = L.pts.slice(0, cut), last = L.pts[cut - 1], end = L.pts[L.pts.length - 1], ax = wide ? 0 : 1, e0 = L.entry[ax], k = (end[ax] - e0) / (last[ax] - e0);
  return { entry: L.entry, way: way.map((q) => { const r = [q[0], q[1], q[2]]; r[ax] = e0 + (q[ax] - e0) * k; return r; }), chest: L.chest };
}
const LANE_N = 14; // points of the curve per stretch
export function landPlan(o) {
  const { A, vt, vb, u, wide, side, n } = o, x0 = A.x, w = A.w, y0 = vt + 6 * u, y1 = (o.bar != null && !wide ? o.bar : vb) - 10 * u, h = y1 - y0;
  const N = nodesFor(n, wide), X = (f) => x0 + (side < 0 ? f : 1 - f) * w, Y = (f) => y0 + f * h, pt = (q) => ({ x: X(q[0]), y: Y(q[1]), stop: q[2] ? 1 : 0 });
  const W = [pt(N.entry), ...N.way.map(pt), pt(N.chest)], stops = W.filter((q) => q.stop), chest = W[W.length - 1], entry = W[0];
  const P = [], idx = [];
  for (let k = 0; k < W.length - 1; k++) {
    const a = W[k], b = W[k + 1];
    let seg;
    if (N.soft) { const dx = b.x - a.x; seg = cubic(a, { x: a.x + dx * 0.55, y: a.y }, { x: b.x - dx * 0.55, y: b.y }, b, LANE_N); } // the short path keeps its soft S
    else { // a spline through the lane's points: the tangent at each is the line between its neighbours (it never kinks)
      const p0 = W[k - 1] || { x: a.x * 2 - b.x, y: a.y * 2 - b.y }, p3 = W[k + 2] || { x: b.x * 2 - a.x, y: b.y * 2 - a.y }, T = 0.44;
      seg = cubic(a, { x: a.x + (b.x - p0.x) * T, y: a.y + (b.y - p0.y) * T }, { x: b.x - (p3.x - a.x) * T, y: b.y - (p3.y - a.y) * T }, b, LANE_N);
    }
    for (let q = k ? 1 : 0; q < seg.length; q++) P.push(seg[q]);
    if (b.stop || k === W.length - 2) idx.push(P.length - 1);
  }
  // smoothed like the map's road (mykee 2026-12-04 19:19: "remove the rough edges ... make them smoother like world map"):
  // a few passes that take out the small wobbles where the spline's pieces meet; the ends stay put, the stops move onto it
  if (!N.soft) for (let it = 0; it < 14; it++) { const Q = P.map((p) => ({ x: p.x, y: p.y })); for (let i = 1; i < P.length - 1; i++) { P[i].x = Q[i].x * 0.5 + (Q[i - 1].x + Q[i + 1].x) * 0.25; P[i].y = Q[i].y * 0.5 + (Q[i - 1].y + Q[i + 1].y) * 0.25; } }
  stops.forEach((q, j) => { q.x = P[idx[j]].x; q.y = P[idx[j]].y; });
  const cum = [0]; for (let k = 1; k < P.length; k++) cum.push(cum[k - 1] + Math.hypot(P[k].x - P[k - 1].x, P[k].y - P[k - 1].y));
  const stopS = idx.map((i) => cum[i]);
  const at = (s) => along(P, clamp(s, 0, cum[cum.length - 1]));
  return { x0, y0, w, h, y1, entry, stops, chest, P, cum, len: cum[cum.length - 1], at, stopS, side, wide, u };
}
// the land's path: the branch's own strokes, wider (it is this map's road). lit: 0..1 of it walked in gold
export function drawLandPath(ctx, PL, w, lit = 0, o = {}) {
  const u = PL.u, K = roadCols(w), P = PL.P, fw = (o.fw || 30) * u; // 30: the map road's width (the land paints its lane as the farm road, mapfarm.js farmLane)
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
