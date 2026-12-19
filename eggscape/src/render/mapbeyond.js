// 0.8.25 the map's end (mykee 2026-12-07 12:44 and 12:56: "cloud it ... so the user does not know where the levels end";
// "it should be scrollable ... the pathway should continue"; 2026-12-08: the floating islands were "too cartoonish",
// "why u have added dotted things"). Above World 10 the map goes on as one more land in the map's own painted kit: a
// misty highland, its meadow, pines, trees and rocks beside the road, snowy peaks far up, the road climbing on past
// locked stones into a thickening mist and a bank of cloud lit gold from behind. No golden egg is seen. Only once the
// last level is won does the finale part the clouds (main.js mapFinGo).
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
function rng(seed) { let s = (seed * 9301 + 49297) % 233280 || 1; return () => (s = (s * 9301 + 49297) % 233280) / 233280; }

// the stops still to come along the road (fractions of T), shown as the map's own locked stones, fading into the mist
export const NEXT_FY = [0.9, 0.79, 0.68, 0.57, 0.47, 0.38, 0.3]; // (2026-12-08 the beyond is longer: more stones fading on)
export const FIN_FY = 0.17; // where the road ends, under the top cloud bank: the finale's nest rises there

// ---- the land (painted once into a picture by mapscene.js): a misty highland in the map's own painted kit, its meadow,
// pines and round trees and rocks beside the road, snowy peaks far up, the mist thickening as it climbs into the clouds.
// K: mapscene's painters { pine, tree, rock, peak, bush }. Map coordinates: y 0 = the map's top, T = World 10's crest.
export function paintBeyond(c, L, K, E) {
  const W = L.W, u = L.u, T = L.TOP, A = L.A, R = rng(41);
  const g = c.createLinearGradient(0, 0, 0, T + E);
  g.addColorStop(0, '#dfe7ef'); g.addColorStop(0.22, '#b9cdc8'); g.addColorStop(0.55, '#8fb48e'); g.addColorStop(0.85, '#6ea266'); g.addColorStop(1, '#5e955a');
  const X0 = L.x0 ?? 0, X1 = L.x1 ?? W, XW = X1 - X0; // (the whole ground, side rooms too)
  c.fillStyle = g; c.fillRect(X0, 0, XW, T + E);
  // meadow: soft darker patches and a few tufts
  for (let i = 0; i < Math.round((26 * XW) / W); i++) { const y = (0.25 + R() * 0.75) * T, x = X0 + R() * XW; c.beginPath(); c.ellipse(x, y, (30 + R() * 60) * u, (7 + R() * 9) * u, 0, 0, TAU); c.fillStyle = `rgba(40,90,40,${0.08 + R() * 0.08})`; c.fill(); }
  // far peaks, high up
  for (const [fx, fy, sz] of [[0.12, 0.1, 170], [0.42, 0.06, 210], [0.78, 0.09, 180], [1.02, 0.12, 150]]) K.peak(c, fx * W, fy * T + sz * u * 0.2, sz * u, '#7a8ca6', true);
  // a nearer range half-way up, behind the trees: the land keeps going, it is not a wall of cloud
  for (const [fx, fy, sz] of [[-0.04, 0.42, 150], [0.3, 0.38, 120], [0.7, 0.44, 160], [1.0, 0.4, 130]]) K.peak(c, fx * W, fy * T + sz * u * 0.2, sz * u, '#6f8a8a', true);
  // trees and rocks beside the road, far (high) to near (low), smaller and greyer the higher they stand
  const clear = L.roadW * 0.5 + 26 * u, items = [];
  for (let y = T * 0.26; y < T * 1.02; y += 40 * u) for (const sd of [-1, 1]) {
    const rx = L.pathX(y), lo = sd < 0 ? X0 - 10 * u : rx + clear, hi = sd < 0 ? rx - clear : X1 + 10 * u;
    if (hi - lo < 30 * u) continue;
    const n = Math.max(1, Math.min(6, Math.floor((hi - lo) / (150 * u)) + 1));
    for (let k = 0; k < n; k++) { if (R() < 0.25) continue; const x = lo + (hi - lo) * ((k + 0.2 + R() * 0.6) / n), d = y / T, r = R(); items.push({ x, y: y + (R() - 0.5) * 16 * u, s: (36 + R() * 30) * u * (0.6 + 0.4 * d), kind: r < 0.6 ? 'pine' : r < 0.9 ? 'tree' : 'rock' }); }
  }
  items.sort((a, b) => a.y - b.y);
  for (const it of items) {
    if (it.kind === 'pine') K.pine(c, it.x, it.y, it.s * 1.25, { hi: '#5e9a64', lo: '#2c5e3c' });
    else if (it.kind === 'tree') K.tree(c, it.x, it.y, it.s, { lo: '#3f7f3c', mid: '#56994a', hi: '#7fbf66' });
    else K.rock(c, it.x, it.y, it.s * 0.6, '#7e8a92', '#a9b4ba');
  }
  // the mist: thick at the top, thinning down to World 10
  const m = c.createLinearGradient(0, 0, 0, T + E);
  m.addColorStop(0, 'rgba(244,246,250,0.95)'); m.addColorStop(0.2, 'rgba(240,244,250,0.78)'); m.addColorStop(0.5, 'rgba(236,242,248,0.42)'); m.addColorStop(0.8, 'rgba(236,242,248,0.14)'); m.addColorStop(1, 'rgba(236,242,248,0)');
  c.fillStyle = m; c.fillRect(X0, 0, XW, T + E);
}

// ---- over the road: the road fading into mist, the locked stones to come (stopFn), drifting mist, the cloud bank
// fin: null, or { part 0..1 (the clouds draw aside), x, y (screen) } while the finale plays
export function drawBeyond(ctx, L, sy, vt, vb, t, calm, fin = null, stopFn = null) {
  const W = L.W, u = L.u, T = L.TOP;
  if (T - sy < vt - 40 * u) return;
  // 2026-12-13 (mykee 19:37, the map's top end zoomed out: "users are getting a white line-ish"): above the map's top edge
  // the view showed the page behind, a flat band meeting the painted mist in a hard line. The sky goes on past the edge in
  // the mist's own colour, blended over the seam, so the top end melts into haze at any zoom.
  if (-sy > vt - 400 * u) {
    const X0e = (L.x0 ?? 0) - 400 * u, XWe = (L.x1 ?? W) - (L.x0 ?? 0) + 800 * u, top = -sy;
    ctx.fillStyle = 'rgb(243,245,249)'; ctx.fillRect(X0e, top - 3000 * u, XWe, 3000 * u + 2);
    const fd = ctx.createLinearGradient(0, top - 2, 0, top + 90 * u); fd.addColorStop(0, 'rgba(243,245,249,1)'); fd.addColorStop(1, 'rgba(243,245,249,0)');
    ctx.fillStyle = fd; ctx.fillRect(X0e, top - 2, XWe, 90 * u + 2);
  }
  // the road turns to mist as it climbs
  { const y0 = T * 0.02, y1 = T + 10 * u, gr = ctx.createLinearGradient(0, y0 - sy, 0, y1 - sy);
    gr.addColorStop(0, 'rgba(246,248,252,0.95)'); gr.addColorStop(0.4, 'rgba(246,248,252,0.55)'); gr.addColorStop(1, 'rgba(246,248,252,0)');
    ctx.save(); ctx.strokeStyle = gr; ctx.lineWidth = L.roadW * 1.5; ctx.lineCap = 'round'; ctx.beginPath();
    for (let y = Math.max(y0, vt + sy - 20 * u), k = 0; y <= Math.min(y1, vb + sy + 20 * u); y += 8, k++) { const x = L.pathX(y); if (k) ctx.lineTo(x, y - sy); else ctx.moveTo(x, y - sy); }
    ctx.stroke(); ctx.restore(); }
  // the stops to come: the map's own locked stones, fading into the mist
  if (stopFn) NEXT_FY.forEach((fy, i) => { const y = fy * T; if (y - sy < vt - 80 * u || y - sy > vb + 80 * u) return; ctx.save(); ctx.globalAlpha *= 0.85 - i * 0.1; stopFn(L.pathX(y), y - sy, L.n + 1 + i); ctx.restore(); });
  const part = fin ? fin.part : 0, fx = fin ? fin.x : 0, fy = fin ? fin.y : 0;
  const R = rng(5);
  const shove = (x, y, s) => { // the finale: clouds near the spot draw aside and thin out
    if (part <= 0) return [x, 1];
    const dx = x - fx, dy = y - fy, near = 1 - clamp((Math.abs(dy) - s * 0.3) / (T * 0.45), 0, 1);
    return [x + Math.sign(dx || 1) * part * near * W * 0.55, 1 - part * near * 0.85];
  };
  const glowY = T * 0.08 - sy;
  if (glowY > vt - 300 * u) { const gl = ctx.createRadialGradient(L.pathX(T * 0.1), glowY, 10 * u, L.pathX(T * 0.1), glowY, 260 * u); gl.addColorStop(0, `rgba(255,226,140,${calm ? 0.45 : 0.4 + 0.1 * Math.sin(t * 1.4)})`); gl.addColorStop(1, 'rgba(255,226,140,0)'); ctx.fillStyle = gl; ctx.fillRect(0, Math.max(vt, glowY - 260 * u), W, 520 * u); }
  const X0 = L.x0 ?? 0, XW = (L.x1 ?? W) - X0, kx = XW / W; // (the side rooms too)
  for (let i = 0, nM = Math.round((7 * kx * T) / (900 * u)); i < nM; i++) { // mist drifting slowly across the highland
    const y = (0.3 + R() * 0.55) * T, s = (110 + R() * 90) * u, sp = 3 + R() * 4, span = XW + 400 * u, x = X0 + ((((R() * XW + (calm ? 0 : t * sp * u)) % span) + span) % span) - 200 * u, a = 0.22 + R() * 0.18;
    if (y - sy < vt - s || y - sy > vb + s) continue;
    const [X, k] = shove(x, y - sy, s); puff(ctx, X, y - sy, s, `rgba(246,248,252,${a * k})`);
  }
  for (let i = 0, nC = Math.round(9 * kx); i < nC; i++) { // (over the top edge: a higher row of the bank, so the map's end is cloud, not a line)
    const x = X0 + ((i + 0.5) / nC) * XW + (calm ? 0 : Math.sin(t * 0.2 + i * 1.7) * 12 * u), y = -0.02 * T - (i % 3) * 30 * u, s = 150 * u;
    if (y - sy > vb + s || y - sy < vt - s * 1.6) continue;
    const [X, k] = shove(x, y - sy, s); puff(ctx, X, y - sy, s, `rgba(248,249,252,${0.9 * k})`);
  }
  for (let i = 0, nC = Math.round(10 * kx); i < nC; i++) { // the top: the cloud bank the road climbs into
    const x = X0 + (i / (nC - 1)) * XW + (R() - 0.5) * 40 * u + (calm ? 0 : Math.sin(t * 0.25 + i) * 10 * u), y = (0.03 + R() * 0.15) * T, s = (120 + R() * 70) * u;
    if (y - sy > vb + s) continue;
    const [X, k] = shove(x, y - sy, s);
    puff(ctx, X, y - sy, s, `rgba(248,249,252,${0.96 * k})`);
    puff(ctx, X, y - sy + s * 0.18, s * 0.7, `rgba(255,226,180,${0.25 * k})`);
  }
}

// ---- the finale's island: a cloud with the Golden Nest and the golden egg, rising (k 0..1) into the light
export function drawFinaleIsle(ctx, L, x, y, k, t, calm, drawEgg, drawNest) {
  if (k <= 0) return;
  const u = L.u, e = ss(k), lift = (1 - e) * 120 * u, s = 1 + (calm ? 0 : 0.04 * Math.sin(t * 2));
  ctx.save(); ctx.globalAlpha *= clamp(k * 2, 0, 1); ctx.translate(x, y + lift);
  // rays behind
  ctx.save(); ctx.rotate(calm ? 0 : t * 0.25); ctx.globalAlpha *= 0.45 * e;
  for (let i = 0; i < 14; i++) { ctx.rotate(TAU / 14); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-22 * u, -230 * u); ctx.lineTo(22 * u, -230 * u); ctx.closePath(); ctx.fillStyle = 'rgba(255,236,160,0.7)'; ctx.fill(); }
  ctx.restore();
  const g = ctx.createRadialGradient(0, -20 * u, 6 * u, 0, -20 * u, 140 * u); g.addColorStop(0, 'rgba(255,230,130,0.85)'); g.addColorStop(1, 'rgba(255,230,130,0)'); ctx.fillStyle = g; ctx.fillRect(-140 * u, -160 * u, 280 * u, 280 * u);
  puff(ctx, 0, 40 * u, 150 * u, 'rgba(255,255,255,0.97)'); puff(ctx, -80 * u, 52 * u, 85 * u, 'rgba(250,244,255,0.97)'); puff(ctx, 84 * u, 50 * u, 90 * u, 'rgba(250,244,255,0.97)');
  drawNest(ctx, 0, 14 * u, 84 * u);
  const hop = calm ? 0 : Math.abs(Math.sin(t * 2.2)) * 6 * u * e;
  ctx.save(); ctx.translate(0, -hop); ctx.scale(s, s); drawEgg(ctx, 0, 2 * u, 56 * u, { kind: 'golden', rot: calm ? 0 : Math.sin(t * 1.5) * 0.06 }); ctx.restore();
  // twinkles round it
  if (!calm) for (let i = 0; i < 7; i++) { const a = t * 0.8 + (i / 7) * TAU, d = 70 * u + Math.sin(t * 2 + i) * 8 * u, tw = 0.5 + 0.5 * Math.sin(t * 5 + i * 2); star4(ctx, Math.cos(a) * d, -20 * u + Math.sin(a) * d * 0.6, (4 + tw * 4) * u, tw); }
  ctx.restore();
}

// ---- painting kit
function puff(c, x, y, s, col) { c.fillStyle = col; c.beginPath(); for (const [dx, dy, r] of [[-0.36, 0.04, 0.27], [-0.1, -0.12, 0.34], [0.2, -0.06, 0.3], [0.42, 0.06, 0.22], [0.02, 0.1, 0.32]]) { c.moveTo(x + dx * s + r * s, y + dy * s); c.arc(x + dx * s, y + dy * s, r * s, 0, TAU); } c.fill(); }
function star4(c, x, y, r, a) { c.save(); c.globalAlpha *= a; c.fillStyle = '#fffbe0'; c.beginPath(); c.ellipse(x, y, r, r * 0.22, 0, 0, TAU); c.ellipse(x, y, r * 0.22, r, 0, 0, TAU); c.fill(); c.restore(); }
