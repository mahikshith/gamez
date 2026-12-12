// Life on a trail's land (mykee 2026-12-04 18:42: "add other stuff like birds etc with their own set of motion and
// animation but never repetitive or duplication of birds"). One of each, each with its own way of moving:
//   robin     in the open grass: hops in short runs, stops, looks about, pecks the ground, turns
//   sparrow   on the scarecrow: hops between its arms and its hat, flicks its tail, chirps
//   crow      on the barrow of pumpkins: struts along its rim, tilts its head, caws, flaps up onto the pumpkins or down
//             to the grass beside it to peck, and back (on the fence when the land has no barrow)
//   swallow   over the field: a fast low swoop now and then, never the same line twice, its shadow on the grass
//   butterfly among the flowers: drifts and flutters, settles for a moment, drifts on
// Never a loop: every pause, hop count, turn and flight is drawn from a hash of its own step number, so no stretch of
// motion repeats. Calm (reduced motion): they rest where they are. Drawing only, nothing to tap.
const TAU = Math.PI * 2, INK = '#2b1d12';
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const lerp = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ss = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
function ell(c, x, y, rx, ry, fill, rot = 0) { c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, TAU); c.fillStyle = fill; c.fill(); }
function inkEll(c, x, y, rx, ry, fill, lw, rot = 0) { c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, TAU); c.fillStyle = fill; c.fill(); c.strokeStyle = INK; c.lineWidth = lw; c.stroke(); }
const shadow = (c, x, y, r) => ell(c, x, y, r, r * 0.32, 'rgba(30,50,15,0.22)');

// a step chain: segment k lasts dur(k); returns { k, a (0..1 into it), t0 } for time t. State kept per creature.
function chain(st, t, dur) {
  if (st.t0 == null || t < st.t0) { st.k = 0; st.t0 = t; }
  let guard = 0; while (t > st.t0 + dur(st.k) && guard++ < 50) { st.t0 += dur(st.k); st.k++; }
  return { k: st.k, a: clamp((t - st.t0) / dur(st.k), 0, 1), t0: st.t0 };
}

// ---------------------------------------------------------------- the birds' bodies (s: size, f: facing +1 right / -1 left)
function robin(c, x, y, s, f, o = {}) { // o: { peck 0..1, look -1..1, lift (hop height) }
  const peck = o.peck || 0, lw = Math.max(0.6, s * 0.07);
  c.save(); c.translate(x, y - (o.lift || 0)); c.scale(f, 1);
  c.strokeStyle = '#6a4a2a'; c.lineWidth = lw; c.beginPath(); c.moveTo(-s * 0.12, -s * 0.15); c.lineTo(-s * 0.16, 0); c.moveTo(s * 0.08, -s * 0.15); c.lineTo(s * 0.1, 0); c.stroke();
  c.rotate(peck * 0.55);
  c.beginPath(); c.moveTo(-s * 0.42, -s * 0.5); c.lineTo(-s * 0.78, -s * 0.62 - peck * s * 0.1); c.lineTo(-s * 0.72, -s * 0.42); c.closePath(); c.fillStyle = '#7a5434'; c.fill(); c.strokeStyle = INK; c.lineWidth = lw; c.stroke();
  inkEll(c, 0, -s * 0.45, s * 0.48, s * 0.34, '#8f6440', lw);
  ell(c, s * 0.16, -s * 0.4, s * 0.27, s * 0.24, '#e8622f'); // the red breast
  ell(c, -s * 0.1, -s * 0.55, s * 0.26, s * 0.13, '#76522f', -0.2); // the wing
  const hx = s * 0.38 + peck * s * 0.12, hy = -s * 0.78 + peck * s * 0.42;
  inkEll(c, hx, hy, s * 0.24, s * 0.22, '#8f6440', lw);
  ell(c, hx + s * 0.06, hy + s * 0.1, s * 0.15, s * 0.1, '#e8622f');
  const lk = o.look || 0;
  c.beginPath(); c.moveTo(hx + s * 0.2, hy - s * 0.02); c.lineTo(hx + s * 0.42 + lk * s * 0.04, hy + s * 0.04); c.lineTo(hx + s * 0.2, hy + s * 0.08); c.closePath(); c.fillStyle = '#3a2a1a'; c.fill();
  ell(c, hx + s * 0.08 + lk * s * 0.03, hy - s * 0.04, s * 0.055, s * 0.055, '#111'); ell(c, hx + s * 0.095 + lk * s * 0.03, hy - s * 0.06, s * 0.02, s * 0.02, '#fff');
  c.restore();
}
function sparrow(c, x, y, s, f, o = {}) { // o: { tail (flick 0..1), beak (open 0..1), lift, wing (0 folded .. 1 open, for a hop) }
  const lw = Math.max(0.6, s * 0.07), tl = (o.tail || 0) * 0.5, wg = o.wing || 0;
  c.save(); c.translate(x, y - (o.lift || 0)); c.scale(f, 1);
  c.strokeStyle = '#7a5a3a'; c.lineWidth = lw; c.beginPath(); c.moveTo(-s * 0.06, -s * 0.12); c.lineTo(-s * 0.08, 0); c.moveTo(s * 0.08, -s * 0.12); c.lineTo(s * 0.08, 0); c.stroke();
  c.save(); c.translate(-s * 0.36, -s * 0.42); c.rotate(-0.35 - tl); c.beginPath(); c.moveTo(0, 0); c.lineTo(-s * 0.42, -s * 0.06); c.lineTo(-s * 0.4, s * 0.1); c.closePath(); c.fillStyle = '#6e5236'; c.fill(); c.strokeStyle = INK; c.lineWidth = lw; c.stroke(); c.restore();
  inkEll(c, 0, -s * 0.4, s * 0.42, s * 0.3, '#a88560', lw);
  ell(c, s * 0.1, -s * 0.3, s * 0.26, s * 0.17, '#e2d2b4'); // a pale belly
  c.save(); c.translate(-s * 0.06, -s * 0.5); c.rotate(-wg * 0.9); ell(c, -s * 0.08, 0, s * 0.27, s * 0.13, '#7a5432', -0.15); for (let i = 0; i < 3; i++) ell(c, -s * (0.02 + i * 0.12), s * 0.02, s * 0.05, s * 0.025, '#3e2a18', -0.15); c.restore();
  const hx = s * 0.32, hy = -s * 0.68;
  inkEll(c, hx, hy, s * 0.22, s * 0.2, '#9a7a56', lw);
  ell(c, hx - s * 0.02, hy - s * 0.1, s * 0.16, s * 0.08, '#6e4e30'); // the brown cap
  ell(c, hx + s * 0.06, hy + s * 0.1, s * 0.1, s * 0.06, '#2a2018'); // the black bib
  const op = (o.beak || 0) * s * 0.08;
  c.fillStyle = '#4a3a2a'; c.beginPath(); c.moveTo(hx + s * 0.18, hy - s * 0.03); c.lineTo(hx + s * 0.34, hy - op * 0.3); c.lineTo(hx + s * 0.18, hy + s * 0.04); c.closePath(); c.fill();
  if (op > 0) { c.beginPath(); c.moveTo(hx + s * 0.18, hy + s * 0.04); c.lineTo(hx + s * 0.31, hy + s * 0.05 + op); c.lineTo(hx + s * 0.18, hy + s * 0.08); c.closePath(); c.fill(); }
  ell(c, hx + s * 0.07, hy - s * 0.03, s * 0.05, s * 0.05, '#111'); ell(c, hx + s * 0.085, hy - s * 0.05, s * 0.018, s * 0.018, '#fff');
  c.restore();
}
function crow(c, x, y, s, f, o = {}) { // o: { tilt (head), caw 0..1, step 0..1 (walking), wing 0..1 (flap), fly (in the air) }
  const lw = Math.max(0.7, s * 0.06), wg = o.wing || 0, st = o.step || 0, body = '#23232b', sheen = '#3a4058';
  c.save(); c.translate(x, y); c.scale(f, 1);
  if (!o.fly) { c.strokeStyle = '#3a3a3a'; c.lineWidth = lw * 1.2; c.beginPath(); c.moveTo(-s * 0.05, -s * 0.22); c.lineTo(-s * 0.1 - Math.sin(st * TAU) * s * 0.08, 0); c.moveTo(s * 0.1, -s * 0.22); c.lineTo(s * 0.12 + Math.sin(st * TAU) * s * 0.08, 0); c.stroke(); }
  c.beginPath(); c.moveTo(-s * 0.45, -s * 0.5); c.lineTo(-s * 0.95, -s * (o.fly ? 0.55 : 0.36)); c.lineTo(-s * 0.9, -s * (o.fly ? 0.38 : 0.24)); c.lineTo(-s * 0.42, -s * 0.36); c.closePath(); c.fillStyle = body; c.fill(); c.strokeStyle = INK; c.lineWidth = lw; c.stroke();
  inkEll(c, 0, -s * 0.48, s * 0.52, s * 0.3, body, lw, -0.08);
  c.save(); c.translate(-s * 0.05, -s * 0.56); c.rotate(-wg * 1.3); c.beginPath(); c.moveTo(s * 0.2, 0); c.quadraticCurveTo(-s * 0.2, -s * 0.12 - wg * s * 0.25, -s * 0.62, -s * 0.02 - wg * s * 0.3); c.quadraticCurveTo(-s * 0.2, s * 0.14, s * 0.2, 0); c.fillStyle = sheen; c.fill(); c.strokeStyle = INK; c.lineWidth = lw; c.stroke(); c.restore();
  const tilt = o.tilt || 0, hx = s * 0.45, hy = -s * 0.78;
  c.save(); c.translate(hx, hy); c.rotate(tilt * 0.35 - (o.caw || 0) * 0.35);
  inkEll(c, 0, 0, s * 0.25, s * 0.22, body, lw);
  const op = (o.caw || 0) * s * 0.12;
  c.fillStyle = '#4a4a52'; c.beginPath(); c.moveTo(s * 0.16, -s * 0.06); c.lineTo(s * 0.56, -op * 0.4); c.lineTo(s * 0.16, s * 0.05); c.closePath(); c.fill();
  if (op > 0) { c.beginPath(); c.moveTo(s * 0.16, s * 0.06); c.lineTo(s * 0.48, s * 0.06 + op); c.lineTo(s * 0.16, s * 0.12); c.closePath(); c.fill(); }
  ell(c, s * 0.06, -s * 0.05, s * 0.06, s * 0.06, '#f4f0e0'); ell(c, s * 0.075, -s * 0.05, s * 0.035, s * 0.035, '#111');
  c.restore();
  c.restore();
}
function swallow(c, x, y, s, ang, flap) { // seen from above, flying along ang; flap: the wingbeat phase
  const w = 0.55 + 0.45 * Math.sin(flap), lw = Math.max(0.6, s * 0.05);
  c.save(); c.translate(x, y); c.rotate(ang);
  c.fillStyle = '#1f2c5c'; c.strokeStyle = INK; c.lineWidth = lw;
  for (const sd of [-1, 1]) { c.beginPath(); c.moveTo(s * 0.15, 0); c.quadraticCurveTo(-s * 0.05, sd * s * (0.55 * w + 0.2), -s * 0.45, sd * s * (0.95 * w + 0.15)); c.quadraticCurveTo(-s * 0.1, sd * s * 0.25, -s * 0.15, 0); c.closePath(); c.fill(); c.stroke(); }
  c.beginPath(); c.moveTo(-s * 0.3, 0); c.lineTo(-s * 0.85, -s * 0.2); c.lineTo(-s * 0.62, 0); c.lineTo(-s * 0.85, s * 0.2); c.closePath(); c.fill(); c.stroke();
  inkEll(c, 0, 0, s * 0.36, s * 0.15, '#26346a', lw);
  ell(c, s * 0.28, 0, s * 0.11, s * 0.1, '#c8442e'); // the rust throat
  c.restore();
}
function butterfly(c, x, y, s, flap, rot) {
  const k = Math.abs(Math.cos(flap)), lw = Math.max(0.5, s * 0.06);
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(0.25 + 0.75 * k, 1);
  c.strokeStyle = INK; c.lineWidth = lw;
  for (const sd of [-1, 1]) {
    inkEll(c, sd * s * 0.42, -s * 0.2, s * 0.42, s * 0.36, '#ffe27a', lw, sd * 0.4);
    inkEll(c, sd * s * 0.32, s * 0.26, s * 0.28, s * 0.24, '#f5b941', lw, -sd * 0.3);
    ell(c, sd * s * 0.52, -s * 0.3, s * 0.1, s * 0.09, '#c86a1e');
  }
  c.restore();
  c.save(); c.translate(x, y); c.rotate(rot); inkEll(c, 0, 0, s * 0.08, s * 0.38, '#3a2a1a', lw);
  c.strokeStyle = '#3a2a1a'; c.beginPath(); c.moveTo(0, -s * 0.35); c.lineTo(-s * 0.18, -s * 0.62); c.moveTo(0, -s * 0.35); c.lineTo(s * 0.18, -s * 0.62); c.stroke();
  c.restore();
}

// ---------------------------------------------------------------- the land's spots for them (once per land)
// PL: the land plan; o: { u, fence: [[x, y]...] (the fence's line, feet at y), scare: { x, y } (the scarecrow's foot) or
// null, free(x, y) (open grass, nothing painted there) }
export function lifePlan(PL, o) {
  const u = o.u, x0 = PL.x0, w = PL.w, near = (x, y) => { let m = 1e9; for (let k = 0; k < PL.P.length; k += 2) m = Math.min(m, Math.hypot(PL.P[k].x - x, PL.P[k].y - y)); return m; };
  const clear = (x, y, r) => near(x, y) > 28 * u + r && PL.stops.every((p) => Math.hypot(p.x - x, p.y - y) > 72 * u + r) && Math.hypot(PL.chest.x - x, PL.chest.y - y) > 90 * u + r && (!o.free || o.free(x, y)) && (o.props || []).every((q) => Math.hypot(q.x - x, q.y - y) > q.r + 26 * u + r);
  // the robin's patch: the open grass farthest from everything, in the lower two thirds (away from the header)
  let best = null; const cands = [];
  for (let gy = PL.y0 + PL.h * 0.3; gy < PL.y0 + PL.h * 0.95; gy += 10 * u) for (let gx = x0 + 30 * u; gx < x0 + w - 30 * u; gx += 10 * u) {
    if (!clear(gx, gy, 18 * u)) continue;
    const m = Math.min(near(gx, gy), ...PL.stops.map((p) => Math.hypot(p.x - gx, p.y - gy))), edge = Math.min(gx - x0, x0 + w - gx), sc = Math.min(m, 80 * u) + Math.min(edge, 90 * u) * 0.6; // room enough, and out in the field rather than against its edge
    if (!best || sc > best.sc) best = { x: gx, y: gy, m, sc }; cands.push({ x: gx, y: gy, m, sc });
  }
  cands.sort((a, b) => b.sc - a.sc);
  const homes = []; for (const q of cands) if (homes.length < 10 && homes.every((h) => Math.hypot(h.x - q.x, h.y - q.y) > 60 * u)) homes.push({ x: q.x, y: q.y, r: clamp(q.m - 46 * u, 14 * u, 34 * u) });
  return { homes, robin: best && { x: best.x, y: best.y, r: clamp(best.m - 46 * u, 14 * u, 34 * u) }, barrow: o.barrow || null, fence: o.fence || null, scare: o.scare || null, field: { x0: x0 + 20 * u, x1: x0 + w - 20 * u, y0: PL.y0 + PL.h * 0.15, y1: PL.y0 + PL.h * 0.9 }, clear };
}

const ST = new Map(); // per land: the creatures' running state
// layer: 'ground' (under the stops) | 'air' (over everything on the land)
export function drawLandLife(ctx, key, LP, t, o = {}) {
  if (!LP) return;
  const u = o.u || 1, calm = !!o.calm;
  let S = ST.get(key); if (!S) { S = { robin: {}, spar: {}, crow: {}, swal: {}, fly: {}, rb: null }; ST.set(key, S); if (ST.size > 4) ST.delete(ST.keys().next().value); }
  const T = calm ? 0 : t;
  if (o.layer === 'ground') {
    if (LP.barrow) drawBarrowCrow(ctx, S, LP, T, u, calm); else if (LP.fence) drawCrow(ctx, S, LP, T, u, calm);
    if (LP.scare) drawSparrow(ctx, S, LP, T, u, calm);
    if (LP.homes && LP.homes.length) drawRobin(ctx, S, LP, T, u, calm, o.avoid);
  } else {
    if (!calm) drawSwallow(ctx, S, LP, t, u);
    drawButterfly(ctx, S, LP, T, u, calm);
  }
}

// the robin: runs of 1 to 4 hops, then a stop (look about, peck once or twice, maybe turn), all from its step's hash
function drawRobin(ctx, S, LP, t, u, calm, avoid) {
  if (!avoid) return; // (the guardians' places come with the second frame: no robin landing on one)
  const ok = (h) => avoid.every((g) => Math.hypot(g.x - h.x, g.y - h.y) > 64 * u + h.r);
  if (!S.home || !ok(S.home)) { S.home = LP.homes.find(ok) || null; S.rb = null; }
  if (!S.home) return;
  const R = S.home, s = 17 * u, rb = S.rb || (S.rb = { x: R.x, y: R.y, f: 1, from: null });
  const dur = (k) => (k % 2 ? 1.6 + hash(k * 3.1) * 2.8 : 0.24 * (1 + Math.floor(hash(k * 5.7) * 4)));
  const ch = chain(S.robin, t, dur), k = ch.k;
  let lift = 0, peck = 0, look = 0;
  if (k % 2 === 0 && !calm) { // a run of hops: pick its heading once, toward home when far
    if (rb.run !== k) {
      rb.run = k; const away = Math.hypot(rb.x - R.x, rb.y - R.y), back = away > R.r * 0.7;
      const ang = back ? Math.atan2(R.y - rb.y, R.x - rb.x) + (hash(k) - 0.5) * 0.8 : hash(k * 1.7) * TAU;
      const n = Math.round(dur(k) / 0.24), d = n * 7 * u; rb.from = { x: rb.x, y: rb.y }; rb.to = { x: rb.x + Math.cos(ang) * d, y: rb.y + Math.sin(ang) * d * 0.55 }; rb.n = n;
      if (!LP.clear(rb.to.x, rb.to.y, 6 * u)) rb.to = { x: lerp(rb.x, R.x, 0.6), y: lerp(rb.y, R.y, 0.6) };
      rb.f = rb.to.x >= rb.x ? 1 : -1;
    }
    const a = ch.a, hop = (a * rb.n) % 1; rb.x = lerp(rb.from.x, rb.to.x, a); rb.y = lerp(rb.from.y, rb.to.y, a); lift = Math.sin(hop * Math.PI) * 5 * u;
  } else if (!calm) { // the stop: what it does there is its own each time
    const a = ch.a, h1 = hash(k * 2.3), pecks = 1 + Math.floor(h1 * 2.5);
    look = Math.sin(a * TAU * (1 + hash(k) * 1.5)) * (h1 > 0.3 ? 1 : 0);
    for (let p = 0; p < pecks; p++) { const at = 0.25 + p * 0.22 + hash(k * 9 + p) * 0.08; peck = Math.max(peck, ss(1 - Math.abs(a - at) / 0.08)); }
    if (hash(k * 4.4) > 0.65 && a > 0.85) rb.f = hash(k * 6.1) > 0.5 ? 1 : -1;
  }
  shadow(ctx, rb.x, rb.y + 1 * u, s * 0.42);
  robin(ctx, rb.x, rb.y, s, rb.f, { lift, peck, look });
}
// the sparrow on the scarecrow: a perch for a while (tail flicks, a chirp or two), then a hop to another of its three perches
function drawSparrow(ctx, S, LP, t, u, calm) {
  const sc = LP.scare, s = 12 * u, perch = [{ x: sc.x + 17 * u, y: sc.y - 44 * u }, { x: sc.x - 17 * u, y: sc.y - 44 * u }, { x: sc.x + 2 * u, y: sc.y - 66 * u }];
  const dur = (k) => (k % 2 ? 0.42 : 2.2 + hash(k * 2.9) * 4.5), ch = chain(S.spar, t, dur), k = ch.k;
  const at = (j) => perch[Math.floor(hash(j * 7.3) * 3) % 3];
  const nextOf = (j) => { let q = Math.floor(hash(j * 7.3 + 11) * 3) % 3; if (perch[q] === at(j)) q = (q + 1) % 3; return perch[q]; };
  let x, y, f, lift = 0, tail = 0, beak = 0, wing = 0;
  if (k % 2 === 0 || calm) { const p = calm ? perch[0] : at(k); x = p.x; y = p.y; f = hash(k * 1.3) > 0.5 ? 1 : -1; if (!calm) { const a = ch.a; tail = ss(1 - Math.abs(((a * (2 + hash(k) * 3)) % 1) - 0.5) / 0.12); const c1 = 0.3 + hash(k * 3.7) * 0.4; beak = hash(k * 8.1) > 0.35 ? ss(1 - Math.abs(a - c1) / 0.05) : 0; } }
  else { const p0 = at(k - 1), p1 = nextOf(k - 1), a = ss(ch.a); x = lerp(p0.x, p1.x, a); y = lerp(p0.y, p1.y, a); lift = Math.sin(ch.a * Math.PI) * 12 * u; f = p1.x >= p0.x ? 1 : -1; wing = Math.abs(Math.sin(ch.a * Math.PI * 4)); }
  sparrow(ctx, x, y, s, f, { lift, tail, beak, wing });
}
// the crow on the fence: walks a little, stands (head tilts, a caw), and every few stops flaps off along the rail
function drawCrow(ctx, S, LP, t, u, calm) {
  const F = LP.fence, s = 17 * u, cr = S.crowAt || (S.crowAt = { d: 0.58, f: -1 });
  const len = []; let tot = 0; for (let i = 1; i < F.length; i++) { const l = Math.hypot(F[i][0] - F[i - 1][0], F[i][1] - F[i - 1][1]); len.push(l); tot += l; }
  const pt = (d) => { let r = clamp(d, 0.04, 0.96) * tot; for (let i = 0; i < len.length; i++) { if (r <= len[i] || i === len.length - 1) { const k = r / len[i]; return { x: lerp(F[i][0], F[i + 1][0], k), y: lerp(F[i][1], F[i + 1][1], k) - 9 * u }; } r -= len[i]; } return { x: F[0][0], y: F[0][1] }; };
  const kind = (k) => (k % 2 ? (hash(k * 2.1) > 0.72 ? 'fly' : 'walk') : 'stand');
  const dur = (k) => (kind(k) === 'stand' ? 2.5 + hash(k * 3.3) * 4 : kind(k) === 'fly' ? 1.4 : 0.8 + hash(k * 4.1) * 1.4);
  const ch = chain(S.crow, t, dur), k = ch.k, kd = calm ? 'stand' : kind(k);
  if (cr.seg !== k) { cr.seg = k; cr.d0 = cr.d; const span = kd === 'fly' ? 0.25 + hash(k * 5.5) * 0.3 : kd === 'walk' ? 0.03 + hash(k * 5.5) * 0.05 : 0; let dir = hash(k * 6.6) > 0.5 ? 1 : -1; if (cr.d + dir * span > 0.92 || cr.d + dir * span < 0.08) dir = -dir; cr.d1 = cr.d + dir * span; if (span) cr.f = dir; }
  const a = ch.a; let lift = 0, wing = 0, step = 0, tilt = 0, caw = 0;
  if (kd === 'fly') { cr.d = lerp(cr.d0, cr.d1, ss(a)); lift = Math.sin(a * Math.PI) * 26 * u; wing = 0.5 + 0.5 * Math.sin(a * TAU * 5); }
  else if (kd === 'walk') { cr.d = lerp(cr.d0, cr.d1, a); step = a * 3; }
  else if (!calm) { tilt = Math.sin(a * TAU * (0.8 + hash(k) * 1.2)) * (hash(k * 9.9) > 0.3 ? 1 : 0); const c1 = 0.2 + hash(k * 7.7) * 0.5; caw = hash(k * 1.9) > 0.45 ? ss(1 - Math.abs(a - c1) / 0.06) : 0; }
  const p = pt(cr.d);
  if (lift > 2 * u) shadow(ctx, p.x, p.y + 9 * u, s * 0.4);
  crow(ctx, p.x, p.y - lift, s, cr.f, { tilt, caw, step, wing, fly: kd === 'fly' && lift > 3 * u });
}
// the crow at the barrow: its perches (the rim's two ends, the top pumpkin, the handle, the grass either side); it
// stands a while (head tilts, a caw), struts the rim or the grass (pecking there), or flaps to another perch
function drawBarrowCrow(ctx, S, LP, t, u, calm) {
  const B = LP.barrow, s = 15 * u, P = [{ x: B.x - 12 * u, y: B.y - 12 * u, rim: 1 }, { x: B.x + 16 * u, y: B.y - 12 * u, rim: 1 }, { x: B.x + 1 * u, y: B.y - 25 * u }, { x: B.x - 26 * u, y: B.y - 3 * u }, { x: B.x + 36 * u, y: B.y + 8 * u, gr: 1 }, { x: B.x - 40 * u, y: B.y + 10 * u, gr: 1 }];
  const cr = S.bc || (S.bc = { at: 1, f: -1 });
  const kind = (k) => (k % 2 ? (hash(k * 2.1) > 0.45 ? 'fly' : 'walk') : 'stand');
  const dur = (k) => (kind(k) === 'stand' ? 2.2 + hash(k * 3.3) * 3.8 : kind(k) === 'fly' ? 0.9 : 1 + hash(k * 4.1) * 0.8);
  const ch = chain(S.crow, t, dur), k = ch.k, kd = calm ? 'stand' : kind(k);
  if (cr.seg !== k) {
    if (cr.to != null) cr.at = cr.to; // (the last move is done, however many frames it took)
    cr.seg = k; cr.from = cr.at; let to = cr.at;
    if (kd === 'walk' && P[cr.at].rim) to = cr.at === 0 ? 1 : 0; // (on the rim it struts to the other end; on the grass it pecks about; elsewhere it stands)
    if (kd === 'fly') { to = Math.floor(hash(k * 5.9) * P.length) % P.length; if (to === cr.at) to = (to + 1 + Math.floor(hash(k * 7.7) * 4)) % P.length; }
    cr.to = to; if (to !== cr.from) cr.f = P[to].x >= P[cr.from].x ? 1 : -1;
  }
  const a = ch.a, p0 = P[cr.from], p1 = P[cr.to]; let x = p0.x, y = p0.y, lift = 0, wing = 0, step = 0, tilt = 0, caw = 0, peck = 0;
  if (kd === 'fly' && cr.to !== cr.from) { const e = ss(a); x = lerp(p0.x, p1.x, e); y = lerp(p0.y, p1.y, e); lift = Math.sin(a * Math.PI) * 22 * u; wing = 0.5 + 0.5 * Math.sin(a * TAU * 4); }
  else if (kd === 'walk' && cr.to !== cr.from) { x = lerp(p0.x, p1.x, a); y = lerp(p0.y, p1.y, a); step = a * 4; }
  else if (kd === 'walk' && p0.gr) { const d = (hash(k * 3.1) - 0.5) * 30 * u; x = p0.x + d * Math.sin(a * Math.PI); step = a * 3; peck = ss(1 - Math.abs(a - 0.55) / 0.1); cr.f = d >= 0 ? 1 : -1; }
  else if (!calm) { tilt = Math.sin(a * TAU * (0.8 + hash(k) * 1.2)) * (hash(k * 9.9) > 0.3 ? 1 : 0); const c1 = 0.2 + hash(k * 7.7) * 0.5; caw = hash(k * 1.9) > 0.4 ? ss(1 - Math.abs(a - c1) / 0.06) : 0; }
  if (lift > 3 * u || p0.gr || p1.gr) shadow(ctx, x, (p0.gr || p1.gr) && lift < 3 * u ? y + 1 * u : lerp(p0.y, p1.y, ss(a)) + 4 * u, s * 0.38);
  ctx.save(); if (peck) { ctx.translate(x, y); ctx.rotate(cr.f * peck * 0.5); ctx.translate(-x, -y); }
  crow(ctx, x, y - lift, s, cr.f, { tilt, caw, step, wing, fly: lift > 3 * u });
  ctx.restore();
}
// the swallow: a pass, then a rest off screen; each pass has its own height, direction, dip and speed
function drawSwallow(ctx, S, LP, t, u) {
  const Fd = LP.field, dur = (k) => (k % 2 ? 1.5 + hash(k * 3.9) * 1.2 : 5 + hash(k * 2.7) * 9), ch = chain(S.swal, t, dur), k = ch.k;
  if (k % 2 === 0) return;
  const dir = hash(k * 1.1) > 0.5 ? 1 : -1, yA = lerp(Fd.y0, Fd.y1, hash(k * 4.2)), yB = lerp(Fd.y0, Fd.y1, hash(k * 5.3)), dip = (hash(k * 6.4) - 0.5) * 120 * u;
  const xa = dir > 0 ? Fd.x0 - 60 * u : Fd.x1 + 60 * u, xb = dir > 0 ? Fd.x1 + 60 * u : Fd.x0 - 60 * u, a = ch.a;
  const P = (q) => ({ x: lerp(xa, xb, q), y: lerp(yA, yB, q) + Math.sin(q * Math.PI) * dip });
  const p = P(a), q = P(Math.min(1, a + 0.01)), ang = Math.atan2(q.y - p.y, q.x - p.x), s = 19 * u;
  ell(ctx, p.x + 14 * u, p.y + 30 * u, s * 0.5, s * 0.2, 'rgba(30,50,15,0.16)');
  swallow(ctx, p.x, p.y, s, ang, t * 26 + k);
}
// the butterfly: drifts toward a spot of its own choosing, settles a moment (wings slow), picks the next
function drawButterfly(ctx, S, LP, t, u, calm) {
  const Fd = LP.field, s = 9 * u, dur = (k) => (k % 2 ? 0.9 + hash(k * 8.3) * 1.6 : 2.4 + hash(k * 3.4) * 2.6), ch = chain(S.fly, t, dur), k = ch.k;
  const spot = (j) => { for (let i = 0; i < 6; i++) { const x = lerp(Fd.x0, Fd.x1, hash(j * 13.1 + i)), y = lerp(Fd.y0, Fd.y1, hash(j * 17.3 + i)); if (LP.clear(x, y, 0)) return { x, y }; } return { x: lerp(Fd.x0, Fd.x1, 0.5), y: lerp(Fd.y0, Fd.y1, 0.5) }; };
  const m = Math.floor(k / 2), p0 = spot(m), p1 = spot(m + 1); // (a travel k = 2m goes from spot m to m + 1, the rest after it sits on m + 1)
  let x, y, flap, rot = 0;
  if (k % 2 === 1 || calm) { x = p1.x; y = p1.y; flap = calm ? 0.6 : t * 2.2; }
  else { const a = ss(ch.a); x = lerp(p0.x, p1.x, a) + Math.sin(t * 3.1 + k) * 10 * u; y = lerp(p0.y, p1.y, a) - Math.sin(ch.a * Math.PI) * 30 * u + Math.sin(t * 4.3) * 6 * u; flap = t * 17; rot = Math.sin(t * 2.3 + k) * 0.35; }
  butterfly(ctx, x, y - 10 * u, s, flap, rot);
}
