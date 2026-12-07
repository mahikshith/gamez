// 0.8.25 the map's end (mykee 2026-12-07 12:44 and 12:56: "cloud it ... so the user does not know where the levels end";
// "there should be a pathway connecting the clouds ... it should be scrollable ... the pathway should continue and
// connect it to different kind of worlds ... so that the user feel that there is still more"). Above World 10 the map
// goes on: a dawn sky, the road climbing on into the clouds past ghostly stops, dotted ways off it to floating islands
// half seen through the haze (a sky castle, a jungle temple, a desert, an ice palace), cloud banks drifting over all of it.
// No golden egg is seen. Only once the last level is won does the finale part the clouds (main.js drawMapFinale).
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
function rng(seed) { let s = (seed * 9301 + 49297) % 233280 || 1; return () => (s = (s * 9301 + 49297) % 233280) / 233280; }

// where things sit, in fractions of the beyond's height T (0 = the map's top, 1 = World 10's crest) and of the width
export const ISLES = [
  { kind: 'castle', fx: 0.22, fy: 0.36, s: 0.2, haze: 0.3 },
  { kind: 'temple', fx: 0.8, fy: 0.52, s: 0.19, haze: 0.18 },
  { kind: 'desert', fx: 0.2, fy: 0.74, s: 0.17, haze: 0.08 },
  { kind: 'grove', fx: 0.82, fy: 0.86, s: 0.13, haze: 0 },
  { kind: 'ice', fx: 0.76, fy: 0.2, s: 0.17, haze: 0.45 },
];
const GHOSTS = [0.9, 0.76, 0.6, 0.44, 0.3]; // the stops still to come: fainter the higher they are
export const FIN_FY = 0.17; // where the road ends, under the top cloud bank: the finale's island rises there

// ---- the sky and the far islands (the land layer: under the road)
export function drawBeyondLand(ctx, L, sy, vt, vb, t, calm, EDGEu) {
  const W = L.W, u = L.u, T = L.TOP, bot = T + EDGEu - sy;
  if (bot <= vt) return;
  const g = ctx.createLinearGradient(0, -sy, 0, bot);
  g.addColorStop(0, '#ffd48e'); g.addColorStop(0.16, '#f6b9a0'); g.addColorStop(0.42, '#b897cf'); g.addColorStop(0.75, '#7f8fd0'); g.addColorStop(1, '#5a7ab0');
  ctx.fillStyle = g; ctx.fillRect(0, vt, W, Math.min(vb, bot) - vt + 1);
  // far cloud layer, soft, behind the islands
  const R = rng(17);
  for (let i = 0; i < 9; i++) { const x = R() * W, y = (0.25 + R() * 0.7) * T - sy, s = (90 + R() * 80) * u, dx = calm ? 0 : Math.sin(t * 0.05 + i) * 18 * u; if (y < vt - s || y > vb + s) continue; puff(ctx, x + dx, y, s, 'rgba(255,240,245,0.28)'); }
  for (const I of ISLES) {
    const s = I.s * Math.min(W, 520 * u) * 1.25, x = I.fx * W, bob = calm ? 0 : Math.sin(t * 0.7 + I.fx * 9) * 4 * u, y = I.fy * T - sy + bob;
    if (y + s < vt || y - s * 1.6 > vb) continue;
    ctx.save(); ctx.globalAlpha *= 1 - I.haze * 0.9; island(ctx, x, y, s, I.kind, t, calm, u); ctx.restore();
    if (I.haze > 0) { ctx.save(); ctx.globalAlpha = I.haze * 0.55; puff(ctx, x, y - s * 0.2, s * 1.2, 'rgba(240,230,250,0.6)'); ctx.restore(); }
  }
}

// ---- over the road: the ways to the islands, the ghost stops, the misty road, the cloud banks
// fin: null, or { part 0..1 (the clouds draw aside), x, y (screen) } while the finale plays
export function drawBeyond(ctx, L, sy, vt, vb, t, calm, fin = null) {
  const W = L.W, u = L.u, T = L.TOP;
  if (T - sy < vt - 40 * u) return;
  // the dotted ways off the road to the islands
  ctx.save(); ctx.lineCap = 'round';
  for (const I of ISLES) {
    const s = I.s * Math.min(W, 520 * u) * 1.25, ix = I.fx * W, iy = I.fy * T + s * 0.05, ry = iy + s * 0.5, rx = L.pathX(ry), side = ix < rx ? -1 : 1;
    const ex = ix - side * s * 0.75, ey = iy;
    if (Math.max(ey, ry) - sy < vt - 20 * u || Math.min(ey, ry) - sy > vb + 20 * u) continue;
    const sx = rx + side * L.roadW * 0.45, cxp = (sx + ex) / 2, cyp = Math.min(ry, ey) - 40 * u;
    const gr = ctx.createLinearGradient(sx, 0, ex, 0); gr.addColorStop(0, 'rgba(255,248,230,0.85)'); gr.addColorStop(1, `rgba(255,248,230,${0.35 - I.haze * 0.3})`);
    ctx.strokeStyle = 'rgba(80,60,120,0.18)'; ctx.lineWidth = 13 * u; ctx.beginPath(); ctx.moveTo(sx, ry - sy); ctx.quadraticCurveTo(cxp, cyp - sy, ex, ey - sy); ctx.stroke();
    ctx.setLineDash([2 * u, 11 * u]); ctx.lineDashOffset = calm ? 0 : -t * 14 * u; ctx.strokeStyle = gr; ctx.lineWidth = 6 * u; ctx.beginPath(); ctx.moveTo(sx, ry - sy); ctx.quadraticCurveTo(cxp, cyp - sy, ex, ey - sy); ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.restore();
  // the road turns to mist as it climbs
  { const y0 = T * 0.02, y1 = T + 10 * u, gr = ctx.createLinearGradient(0, y0 - sy, 0, y1 - sy);
    gr.addColorStop(0, 'rgba(255,250,240,0.9)'); gr.addColorStop(0.45, 'rgba(255,250,240,0.45)'); gr.addColorStop(1, 'rgba(255,250,240,0)');
    ctx.save(); ctx.strokeStyle = gr; ctx.lineWidth = L.roadW * 1.5; ctx.lineCap = 'round'; ctx.beginPath();
    for (let y = Math.max(y0, vt + sy - 20 * u), k = 0; y <= Math.min(y1, vb + sy + 20 * u); y += 8, k++) { const x = L.pathX(y); if (k) ctx.lineTo(x, y - sy); else ctx.moveTo(x, y - sy); }
    ctx.stroke(); ctx.restore(); }
  // the stops still to come: stepping stones of mist with a question mark
  GHOSTS.forEach((fy, i) => {
    const y = fy * T, x = L.pathX(y), r = L.stopR * 0.78, a = 0.8 - i * 0.13, by = y - sy + (calm ? 0 : Math.sin(t * 1.3 + i) * 2 * u);
    if (by < vt - r * 2 || by > vb + r * 2) return;
    ctx.save(); ctx.globalAlpha *= a;
    ctx.beginPath(); ctx.ellipse(x, by + r * 0.55, r * 1.15, r * 0.38, 0, 0, TAU); ctx.fillStyle = 'rgba(60,50,110,0.25)'; ctx.fill();
    const gd = ctx.createLinearGradient(0, by - r, 0, by + r); gd.addColorStop(0, '#ffffff'); gd.addColorStop(1, '#c9c6ea');
    ctx.beginPath(); ctx.arc(x, by, r, 0, TAU); ctx.fillStyle = gd; ctx.fill(); ctx.lineWidth = 3 * u; ctx.strokeStyle = 'rgba(120,110,190,0.9)'; ctx.stroke();
    ctx.font = `700 ${Math.round(r * 1.2)}px Fredoka, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#7a6fc0'; ctx.fillText('?', x, by + r * 0.06);
    ctx.restore();
  });
  // the clouds: wisps drifting across the middle, a deep bank at the top lit gold from behind, wisps at World 10's crest
  const part = fin ? fin.part : 0, fx = fin ? fin.x : 0, fy = fin ? fin.y : 0;
  const R = rng(5), drift = (i, sp) => (calm ? 0 : ((t * sp * u + i * 97) % (W + 400 * u)) - 200 * u);
  const shove = (x, y, s) => { // the finale: clouds near the spot draw aside and thin out
    if (part <= 0) return [x, 1];
    const dx = x - fx, dy = y - fy, near = 1 - clamp((Math.abs(dy) - s * 0.3) / (T * 0.45), 0, 1);
    return [x + Math.sign(dx || 1) * part * near * W * 0.55, 1 - part * near * 0.85];
  };
  const glowY = T * 0.08 - sy;
  if (glowY > vt - 300 * u) { const gl = ctx.createRadialGradient(L.pathX(T * 0.1), glowY, 10 * u, L.pathX(T * 0.1), glowY, 260 * u); gl.addColorStop(0, `rgba(255,226,140,${calm ? 0.55 : 0.5 + 0.1 * Math.sin(t * 1.4)})`); gl.addColorStop(1, 'rgba(255,226,140,0)'); ctx.fillStyle = gl; ctx.fillRect(0, Math.max(vt, glowY - 260 * u), W, 520 * u); }
  for (let i = 0; i < 12; i++) { // the middle: wisps that come and go across the road
    const y = (0.3 + R() * 0.62) * T, s = (70 + R() * 70) * u, sp = 4 + R() * 6, x0 = R() * W, x = ((x0 + drift(i, sp)) % (W + 300 * u) + W + 300 * u) % (W + 300 * u) - 150 * u, a = 0.5 + R() * 0.3;
    if (y - sy < vt - s || y - sy > vb + s) continue;
    const [X, k] = shove(x, y - sy, s); puff(ctx, X, y - sy, s, `rgba(255,255,255,${a * k})`);
  }
  for (let i = 0; i < 10; i++) { // the top: the bank the road climbs into
    const x = (i / 9) * W + (R() - 0.5) * 40 * u + (calm ? 0 : Math.sin(t * 0.25 + i) * 10 * u), y = (0.03 + R() * 0.16) * T, s = (120 + R() * 70) * u;
    if (y - sy > vb + s) continue;
    const [X, k] = shove(x, y - sy, s);
    puff(ctx, X, y - sy, s, `rgba(255,244,228,${0.95 * k})`);
    puff(ctx, X, y - sy + s * 0.18, s * 0.7, `rgba(255,214,170,${0.35 * k})`);
  }
  { const y = T - 6 * u - sy, Q = rng(29); if (y > vt - 80 * u && y < vb + 80 * u) for (let x = -20 * u; x < W + 60 * u;) { // World 10's top edge: an uneven drift of cloud along it (low: the stops under it stay clear)
    const ss2 = (44 + Q() * 46) * u, oy = (Q() - 0.5) * 22 * u, a = 0.55 + Q() * 0.3;
    puff(ctx, x + (calm ? 0 : Math.sin(t * 0.3 + x * 0.01) * 6 * u), y + oy, ss2, `rgba(255,255,255,${a})`);
    x += ss2 * (0.55 + Q() * 0.5);
  } }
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
const LOOK = {
  castle: { top: '#9bd08a', topE: '#5f9a58', rock: ['#a7a0c8', '#5d5684'] },
  temple: { top: '#6cc070', topE: '#3c8a48', rock: ['#a08a6c', '#5c4a36'] },
  desert: { top: '#f2cf86', topE: '#c89a4a', rock: ['#c99a6a', '#7a5434'] },
  ice: { top: '#eef6ff', topE: '#a8c8e8', rock: ['#9fb4d4', '#566c94'] },
  grove: { top: '#a6d86e', topE: '#6aa044', rock: ['#b08a8a', '#6a4a5a'] },
};
function island(c, x, y, s, kind, t, calm, u) {
  const K = LOOK[kind];
  // the rock under it, a few strata, a hanging tip
  const gr = c.createLinearGradient(0, y, 0, y + s * 1.05); gr.addColorStop(0, K.rock[0]); gr.addColorStop(1, K.rock[1]);
  c.beginPath(); c.moveTo(x - s, y); c.bezierCurveTo(x - s * 0.9, y + s * 0.45, x - s * 0.35, y + s * 0.6, x - s * 0.08, y + s * 1.05); c.lineTo(x + s * 0.06, y + s * 0.95); c.bezierCurveTo(x + s * 0.4, y + s * 0.6, x + s * 0.92, y + s * 0.4, x + s, y); c.closePath(); c.fillStyle = gr; c.fill();
  c.strokeStyle = 'rgba(40,30,60,0.22)'; c.lineWidth = Math.max(1, s * 0.025);
  for (let i = 1; i <= 3; i++) { const yy = y + s * 0.16 * i, w = s * (1 - i * 0.2); c.beginPath(); c.moveTo(x - w, yy); c.quadraticCurveTo(x, yy + s * 0.06, x + w * 0.9, yy - s * 0.02); c.stroke(); }
  // the top
  c.beginPath(); c.ellipse(x, y, s, s * 0.26, 0, 0, TAU); c.fillStyle = K.topE; c.fill();
  c.beginPath(); c.ellipse(x, y - s * 0.04, s * 0.97, s * 0.22, 0, 0, TAU); c.fillStyle = K.top; c.fill();
  const win = (wx, wy, r) => { c.beginPath(); c.arc(wx, wy, r, 0, TAU); c.fillStyle = `rgba(255,214,110,${calm ? 0.9 : 0.7 + 0.3 * Math.sin(t * 2 + wx)})`; c.fill(); };
  if (kind === 'castle') { // towers with cone roofs and pennants
    for (const [dx, h, w] of [[-0.42, 0.55, 0.16], [0.36, 0.62, 0.16], [-0.02, 0.9, 0.22]]) {
      const bx = x + dx * s, top = y - s * h, bw = s * w;
      c.fillStyle = '#e8e2f6'; c.fillRect(bx - bw / 2, top, bw, y - top); c.fillStyle = 'rgba(90,80,140,0.25)'; c.fillRect(bx + bw * 0.15, top, bw * 0.35, y - top);
      c.beginPath(); c.moveTo(bx - bw * 0.65, top); c.lineTo(bx, top - s * 0.3); c.lineTo(bx + bw * 0.65, top); c.closePath(); c.fillStyle = '#d0507a'; c.fill();
      c.fillStyle = '#5a4424'; c.fillRect(bx - s * 0.008, top - s * 0.42, s * 0.016, s * 0.13);
      c.beginPath(); c.moveTo(bx, top - s * 0.42); c.lineTo(bx + s * 0.11, top - s * 0.39 + (calm ? 0 : Math.sin(t * 4 + dx * 9) * s * 0.012)); c.lineTo(bx, top - s * 0.35); c.closePath(); c.fillStyle = '#ffd24a'; c.fill();
      win(bx, top + (y - top) * 0.4, bw * 0.17);
    }
  } else if (kind === 'temple') { // a stepped temple, vines, a waterfall off the edge
    for (let i = 0; i < 4; i++) { const w = s * (0.7 - i * 0.15), h = s * 0.14, yy = y - s * 0.04 - (i + 1) * h; c.fillStyle = i % 2 ? '#c9b48a' : '#b39c70'; c.fillRect(x - w / 2, yy, w, h); c.fillStyle = 'rgba(40,30,10,0.18)'; c.fillRect(x - w / 2, yy + h * 0.78, w, h * 0.22); }
    c.fillStyle = '#3a2a14'; c.fillRect(x - s * 0.06, y - s * 0.6, s * 0.12, s * 0.12); win(x, y - s * 0.54, s * 0.035);
    for (const dx of [-0.75, 0.68]) { c.fillStyle = '#4a9a4e'; c.beginPath(); c.arc(x + dx * s, y - s * 0.2, s * 0.16, 0, TAU); c.arc(x + dx * s + s * 0.1, y - s * 0.12, s * 0.12, 0, TAU); c.fill(); }
    const fx = x + s * 0.55, fy = y + s * 0.05; c.fillStyle = 'rgba(200,236,255,0.85)'; c.fillRect(fx, fy, s * 0.08, s * 0.85);
    if (!calm) { c.fillStyle = 'rgba(255,255,255,0.9)'; for (let i = 0; i < 4; i++) { const q = ((t * 1.2 + i / 4) % 1); c.fillRect(fx + s * 0.015, fy + q * s * 0.8, s * 0.05, s * 0.06); } }
  } else if (kind === 'desert') { // dunes, a pyramid, a palm
    c.beginPath(); c.moveTo(x - s * 0.5, y - s * 0.04); c.lineTo(x - s * 0.05, y - s * 0.62); c.lineTo(x + s * 0.4, y - s * 0.04); c.closePath(); c.fillStyle = '#e8b866'; c.fill();
    c.beginPath(); c.moveTo(x - s * 0.05, y - s * 0.62); c.lineTo(x + s * 0.4, y - s * 0.04); c.lineTo(x + s * 0.02, y - s * 0.04); c.closePath(); c.fillStyle = 'rgba(120,70,20,0.25)'; c.fill();
    c.strokeStyle = '#7a5428'; c.lineWidth = s * 0.04; c.beginPath(); c.moveTo(x + s * 0.62, y - s * 0.04); c.quadraticCurveTo(x + s * 0.68, y - s * 0.3, x + s * 0.6, y - s * 0.5); c.stroke();
    c.fillStyle = '#4e9a46'; for (const a of [-2.6, -1.9, -1.2, -0.5]) { c.beginPath(); c.ellipse(x + s * 0.6 + Math.cos(a) * s * 0.12, y - s * 0.5 + Math.sin(a) * s * 0.06, s * 0.14, s * 0.04, a, 0, TAU); c.fill(); }
  } else if (kind === 'grove') { // giant mushrooms with lit doors
    for (const [dx, h, r, col] of [[-0.4, 0.5, 0.26, '#e8504a'], [0.15, 0.8, 0.34, '#9a5ae0'], [0.55, 0.42, 0.2, '#ffa83a']]) {
      const bx = x + dx * s; c.fillStyle = '#f6ecd8'; c.fillRect(bx - s * 0.07, y - s * h, s * 0.14, s * h);
      c.beginPath(); c.ellipse(bx, y - s * h, s * r, s * r * 0.62, 0, Math.PI, TAU); c.closePath(); c.fillStyle = col; c.fill();
      c.fillStyle = 'rgba(255,255,255,0.85)'; for (const [ox, oy, rr] of [[-0.4, -0.25, 0.12], [0.2, -0.38, 0.1], [0.5, -0.12, 0.08]]) { c.beginPath(); c.arc(bx + ox * s * r, y - s * h + oy * s * r, rr * s * r, 0, TAU); c.fill(); }
      win(bx, y - s * h * 0.35, s * 0.035);
    }
  } else { // ice: crystal spires
    for (const [dx, h, w] of [[-0.35, 0.5, 0.12], [-0.12, 0.85, 0.15], [0.12, 0.65, 0.13], [0.36, 0.45, 0.11]]) {
      const bx = x + dx * s; c.beginPath(); c.moveTo(bx - s * w, y - s * 0.02); c.lineTo(bx, y - s * h); c.lineTo(bx + s * w, y - s * 0.02); c.closePath(); c.fillStyle = '#d6ecff'; c.fill();
      c.beginPath(); c.moveTo(bx, y - s * h); c.lineTo(bx + s * w, y - s * 0.02); c.lineTo(bx, y - s * 0.02); c.closePath(); c.fillStyle = 'rgba(90,140,200,0.35)'; c.fill();
    }
    win(x - s * 0.12, y - s * 0.3, s * 0.03);
  }
}
