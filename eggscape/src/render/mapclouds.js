// 2026-12-18 (mykee on 0.8.40: "add a cloudy kind of a thing ... from the second world ... it should go with the theme ...
// properly animate them, and when the user reaches the gate and unlocks it, the clouds should go away ... an unlockable
// kind of an effect, without displaying all the levels"). Every world still behind its gate lies under a sea of cloud,
// from just above its gate up past the map's top: no stop, number or road of it shows. Each world's clouds take that
// world's colours (snowy white over the Frozen Lake, ash and embers over the Volcano, sea mist and bubbles over the
// Reef ...), billow along their front edge and drift slowly, with a little of the world's own life in them. When a
// world's gate opens its clouds part to both sides and melt away, and the clouds of the world after it stay on.
// One small picture per world for the cloud front, a stretched strip for the body: a few draws a frame.
import { WORLD_LOOK, gateSpot } from './mapscene.js';
import { freeCanvas } from './cvfree.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
function rng(seed) { let s = (seed * 9301 + 49297) % 233280 || 1; return () => (s = (s * 9301 + 49297) % 233280) / 233280; }
const hx = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, k) => { const A = hx(a), B = hx(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join(''); };

// a world's cloud colours, from its own ground and hills: light (sunlit tops), body, shade (undersides), deep (high up)
const TONE = {}; // (a few worlds are nudged so their clouds read as that place: ash over the Volcano, storm over the Peaks, snow-cloud grey
// over the Frozen Lake, whose white hills made a pure white sheet that read as an empty screen)
const NUDGE = { 2: ['#dde3ea', '#7a8799'], 4: ['#c9a49a', '#8a5a50'], 5: ['#c7ccd6', '#6c7486'], 6: ['#c2b8a0', '#6a5a46'], 3: ['#cdbfe6', '#6c5aa0'], 9: ['#c9c3dc', '#5e5880'] };
// 2026-12-19 (mykee: "we don't have to stick to the white clouds every single world ... orangish, dark clouds with thunderous
// effects ... green clouds, which would be even more funnier"): every world's clouds have their own colour and mood
const MOOD = {
  1: { light: '#e6ffc8', body: '#a8e07e', shade: '#64aa4a', deep: '#4e8e3e', rim: '#3e7432' }, // Wild Woods: leafy green
  2: { light: '#fff4fa', body: '#e2e3f4', shade: '#aaafd2', deep: '#9097c0', rim: '#7a80a8' }, // Frozen Lake: snow cloud, pink-lit tops
  3: { light: '#f4e4ff', body: '#ba9ce8', shade: '#7858ba', deep: '#5c4098', rim: '#4a3382' }, // Crystal Caves: amethyst
  4: { gl: 0.2, light: '#8c7672', body: '#6c5654', shade: '#a6523a', deep: '#3c2c2c', rim: '#ff6a2a' }, // Volcano: ash, lava glowing on its undersides
  5: { gl: 0.25, light: '#929cb0', body: '#6c768a', shade: '#465064', deep: '#323a4c', rim: '#2a3040' }, // Storm Peaks: thunderheads
  6: { light: '#ffe2aa', body: '#f6b66c', shade: '#d6723e', deep: '#c25c3a', rim: '#a84630' }, // Thieves' Vault: sunset gold
  7: { light: '#dafff6', body: '#90e6d8', shade: '#4eb6b4', deep: '#3a9ca6', rim: '#2e8690' }, // Coral Reef: sea-foam
  8: { light: '#e4ecb2', body: '#b8c47c', shade: '#7c8c4a', deep: '#5e6c3a', rim: '#4c5830' }, // Gator Bayou: swamp mist
  9: { light: '#ffd2f2', body: '#f28cd2', shade: '#b24ca2', deep: '#8c3c8e', rim: '#72307c' }, // Shape Lab: neon pink
};
function tone(w) {
  if (TONE[w]) return TONE[w];
  if (MOOD[w]) return (TONE[w] = MOOD[w]);
  const k = WORLD_LOOK[w] || WORLD_LOOK[1], n = NUDGE[w];
  const body = n ? mix(n[0], '#ffffff', 0.25) : mix('#ffffff', k.hill, 0.22), shade = n ? mix(body, n[1], 0.38) : mix(body, k.ground[1], 0.42);
  return (TONE[w] = { light: mix(body, '#ffffff', 0.7), body, shade, deep: mix(body, n ? n[1] : k.ground[0], 0.22), rim: mix(shade, '#000000', 0.12) });
}
// where a shut world's clouds begin: just above its gate and its board (both stay in the clear, under the clouds' edge)
export function cloudEdge(L, w) {
  if (!L._cloudE) L._cloudE = [];
  if (L._cloudE[w] != null) return L._cloudE[w];
  const g = gateSpot(L, w), top = Math.min(g.y - 56 * L.u, g.board ? g.board.y - 10 * L.u : Infinity);
  return (L._cloudE[w] = top);
}

// the cloud front: a band of round billows, light on top, shaded under, tiling seamlessly sideways; painted once per world
const FRONT = new Map(), FW = 460, FH = 190, FB = 118; // (design units: width, height, where the billows' row sits)
function frontSprite(w, s) {
  const key = w + ':' + s.toFixed(2); if (FRONT.has(key)) return FRONT.get(key);
  if (typeof document === 'undefined') return null;
  if (FRONT.size > 10) { for (const e of FRONT.values()) freeCanvas(e); FRONT.clear(); }
  const T = tone(w), cv = document.createElement('canvas'); cv.width = Math.ceil(FW * s); cv.height = Math.ceil(FH * s);
  const c = cv.getContext('2d'); c.scale(s, s);
  const R = rng(17 + w * 31), back = [], front = [];
  for (let x = 0; x < FW; x += 40 + R() * 22) back.push([x, FB - 30 - R() * 22, 40 + R() * 26]);
  for (let x = 12; x < FW; x += 44 + R() * 20) front.push([x, FB - 4 + R() * 12, 34 + R() * 24]);
  const blobs = (arr, dx, dy, k = 1) => { c.beginPath(); for (const [x, y, r] of arr) for (const o of [-FW, 0, FW]) { c.moveTo(x + o + dx + r * k, y + dy); c.arc(x + o + dx, y + dy, r * k, 0, TAU); } c.fill(); };
  // the body behind the billows
  const g = c.createLinearGradient(0, 0, 0, FB - 30); g.addColorStop(0, T.body + '00'); g.addColorStop(0.7, T.body); g.addColorStop(1, T.body); c.fillStyle = g; c.fillRect(0, 0, FW, FB - 30); // (its top melts into the cloud sea behind: no straight edge)
  c.fillStyle = T.shade; blobs(back, 0, 6); // the back row: its undersides
  c.fillStyle = mix(T.body, T.shade, 0.35); blobs(back, 0, 0);
  c.fillStyle = mix(T.body, T.light, 0.35); blobs(back, -6, -8, 0.62);
  c.fillStyle = T.rim; blobs(front, 0, 9); // the front row: a soft dark underside, the body, its sunlit tops
  c.fillStyle = T.shade; blobs(front, 0, 5);
  c.fillStyle = T.body; blobs(front, 0, 0);
  c.fillStyle = T.light; blobs(front, -7, -9, 0.6);
  c.globalAlpha = T.gl != null ? T.gl : 0.7; c.fillStyle = '#ffffff'; blobs(front, -11, -14, 0.24); c.globalAlpha = 1;
  FRONT.set(key, cv); return cv;
}
// a loose puff for the body's texture (a cluster of soft rounds)
const PUFF = new Map();
function puffSprite(w, s) {
  const key = w + ':' + s.toFixed(2); if (PUFF.has(key)) return PUFF.get(key);
  if (typeof document === 'undefined') return null;
  const T = tone(w), cv = document.createElement('canvas'); cv.width = Math.ceil(240 * s); cv.height = Math.ceil(150 * s);
  const c = cv.getContext('2d'); c.scale(s, s);
  const B = [[60, 80, 40], [100, 62, 50], [148, 70, 44], [186, 86, 32], [120, 92, 40], [80, 96, 30]];
  const blobs = (dx, dy, k) => { c.beginPath(); for (const [x, y, r] of B) { c.moveTo(x + dx + r * k, y + dy); c.arc(x + dx, y + dy, r * k, 0, TAU); } c.fill(); };
  c.fillStyle = T.shade; blobs(0, 6, 1); c.fillStyle = T.body; blobs(0, 0, 1); c.fillStyle = T.light; blobs(-6, -8, 0.6);
  PUFF.set(key, cv); return cv;
}
// the cloud sea: a tile of rounded billows seen from above, row on row, tiling every way (the body's texture)
const SEA = new Map(), SW = 640, SH = 520;
function seaSprite(w, s) {
  const key = w + ':' + s.toFixed(2); if (SEA.has(key)) return SEA.get(key);
  if (typeof document === 'undefined') return null;
  if (SEA.size > 12) { for (const e of SEA.values()) freeCanvas(e); SEA.clear(); }
  const T = tone(w), cv = document.createElement('canvas'); cv.width = Math.ceil(SW * s); cv.height = Math.ceil(SH * s);
  const c = cv.getContext('2d'); c.scale(s, s);
  c.fillStyle = mix(T.body, T.shade, 0.6); c.fillRect(0, 0, SW, SH);
  const R = rng(71 + w * 19), rows = [];
  for (let y = 0; y < SH; y += 52 + R() * 26) { const row = []; for (let x = R() * 60; x < SW; x += 56 + R() * 84) { const r = 24 + R() * 46; row.push([x, y + R() * 30, r]); if (R() < 0.45) row.push([x + (R() - 0.5) * r, y - r * 0.45 + R() * 10, r * (0.45 + R() * 0.25)]); } rows.push(row); } // (uneven: big and small billows, some with a smaller one on top, never in step)
  const blobs = (row, dx, dy, k) => { c.beginPath(); for (const [x, y, r] of row) for (const ox of [-SW, 0, SW]) for (const oy of [-SH, 0, SH]) { c.moveTo(x + ox + dx + r * k, y + oy + dy); c.arc(x + ox + dx, y + oy + dy, r * k, 0, TAU); } c.fill(); };
  rows.forEach((row, ri) => { // far rows first: each nearer row's billows overlap the row behind
    const lit = 0.45 + 0.3 * ((ri * 0.618) % 1);
    c.fillStyle = T.rim; c.globalAlpha = 0.75; blobs(row, 0, 11, 1); c.globalAlpha = 1;
    c.fillStyle = T.shade; blobs(row, 0, 6, 1);
    c.fillStyle = T.body; blobs(row, 0, 0, 1);
    c.fillStyle = mix(T.body, T.light, lit); blobs(row, -6, -8, 0.6);
  });
  SEA.set(key, cv); return cv;
}
// the far sea: the same tile with the world's deep colour laid over it once (2026-12-18: was a full-screen fill over the
// tiles every frame, a whole extra layer while the overview glides)
function seaFar(w, s) {
  const key = 'far' + w + ':' + s.toFixed(2); if (SEA.has(key)) return SEA.get(key);
  const sea = seaSprite(w, s); if (!sea) return null;
  const cv = document.createElement('canvas'); cv.width = sea.width; cv.height = sea.height;
  const c = cv.getContext('2d'); c.drawImage(sea, 0, 0); c.fillStyle = tone(w).deep + '88'; c.fillRect(0, 0, cv.width, cv.height);
  SEA.set(key, cv); return cv;
}
// the body: a stretched strip, the world's body colour deepening upward
const BODY = new Map();
function bodyStrip(w) {
  if (BODY.has(w)) return BODY.get(w);
  if (typeof document === 'undefined') return null;
  const T = tone(w), cv = document.createElement('canvas'); cv.width = 2; cv.height = 128; const c = cv.getContext('2d');
  const g = c.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, T.deep); g.addColorStop(0.7, T.body); g.addColorStop(1, T.body); c.fillStyle = g; c.fillRect(0, 0, 2, 128);
  BODY.set(w, cv); return cv;
}

// a little of the world's own life in its clouds
function life(ctx, w, x0, x1, y0, y1, t, u, a) {
  if (a <= 0.02 || y1 - y0 < 40 * u) return;
  const R = rng(91 + w * 7), n = 9;
  ctx.save(); ctx.globalAlpha *= a;
  for (let i = 0; i < n; i++) {
    const sp = 0.5 + R(), bx = x0 + R() * (x1 - x0), by = y0 + (0.25 + R() * 0.7) * (y1 - y0), ph = R() * TAU;
    switch (w) {
      case 1: { const y = by + ((t * 14 * sp * u) % (90 * u)), x = bx + Math.sin(t * sp + ph) * 14 * u; ctx.fillStyle = i % 2 ? '#7cbf4a' : '#c9a23a'; ctx.beginPath(); ctx.ellipse(x, y, 5 * u, 2.4 * u, t * sp + ph, 0, TAU); ctx.fill(); break; } // leaves drifting down
      case 2: { const y = by + ((t * 18 * sp * u) % (110 * u)), x = bx + Math.sin(t * 0.8 * sp + ph) * 10 * u; ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(x, y, (1.8 + sp) * u, 0, TAU); ctx.fill(); break; } // snow
      case 3: case 6: case 9: { const k = (Math.sin(t * 1.6 * sp + ph) + 1) / 2, r = (3 + 4 * k) * u; ctx.fillStyle = w === 6 ? '#ffd35a' : w === 9 ? '#d9a8ff' : '#e6c8ff'; ctx.globalAlpha = a * k; ctx.beginPath(); ctx.ellipse(bx, by, r, r * 0.22, 0, 0, TAU); ctx.ellipse(bx, by, r * 0.22, r, 0, 0, TAU); ctx.fill(); ctx.globalAlpha = a; break; } // glints
      case 4: { const k = (t * 0.35 * sp + ph) % 1, y = by - k * 120 * u, x = bx + Math.sin(t * 2 * sp + ph) * 6 * u; ctx.fillStyle = k < 0.5 ? '#ffb04a' : '#ff6a3a'; ctx.globalAlpha = a * (1 - k); ctx.beginPath(); ctx.arc(x, y, (1.6 + sp) * u, 0, TAU); ctx.fill(); ctx.globalAlpha = a; break; } // embers rising
      case 5: { if (i === 0) { const f = (t * 0.23) % 1; if (f < 0.06) { const k = 1 - Math.abs(f - 0.03) / 0.03, g = ctx.createRadialGradient(bx, by, 0, bx, by, 160 * u); g.addColorStop(0, `rgba(255,255,240,${(0.55 * k).toFixed(3)})`); g.addColorStop(1, 'rgba(255,255,240,0)'); ctx.fillStyle = g; ctx.fillRect(bx - 160 * u, by - 160 * u, 320 * u, 320 * u);
        // and the bolt itself, forking down out of the thunderhead
        const fr = Math.floor(t * 20); let X = bx, Y = by - 150 * u; ctx.beginPath(); ctx.moveTo(X, Y); const P = [];
        for (let j = 1; j <= 6; j++) { X += (Math.sin(fr * 3.1 + j * 2.7) * 22) * u; Y += 38 * u; ctx.lineTo(X, Y); if (j === 3) P.push([X, Y]); }
        if (P.length) { ctx.moveTo(P[0][0], P[0][1]); ctx.lineTo(P[0][0] + 34 * u, P[0][1] + 46 * u); ctx.lineTo(P[0][0] + 26 * u, P[0][1] + 80 * u); }
        ctx.globalAlpha = a * k; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(255,240,160,0.7)'; ctx.lineWidth = 9 * u; ctx.stroke(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.2 * u; ctx.stroke(); ctx.globalAlpha = a; } } break; } // lightning: a glow inside, then the bolt
      case 7: { const k = (t * 0.25 * sp + ph) % 1, y = by - k * 140 * u, x = bx + Math.sin(t * 1.5 * sp + ph) * 7 * u; ctx.globalAlpha = a * (1 - k) * 0.9; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.4 * u; ctx.beginPath(); ctx.arc(x, y, (2.5 + 2 * sp) * u, 0, TAU); ctx.stroke(); ctx.globalAlpha = a; break; } // bubbles
      case 8: { const k = (Math.sin(t * 1.3 * sp + ph) + 1) / 2, x = bx + Math.sin(t * 0.5 * sp + ph) * 20 * u, y = by + Math.cos(t * 0.4 * sp + ph) * 12 * u, g = ctx.createRadialGradient(x, y, 0, x, y, 7 * u); g.addColorStop(0, `rgba(235,255,140,${(0.9 * k).toFixed(3)})`); g.addColorStop(1, 'rgba(235,255,140,0)'); ctx.fillStyle = g; ctx.fillRect(x - 7 * u, y - 7 * u, 14 * u, 14 * u); break; } // fireflies
      default: break;
    }
  }
  ctx.restore();
}

// every shut world from `first` up (and the opening one, parting: lift 0..1), drawn in map space (sy: the scroll),
// highest world first so each lower world's clouds lie over the one above's edge. vx0..vx1: the map x in view.
export function drawCloudCover(ctx, L, sy, vt, vb, t, calm, first, liftW = -1, lift = 0, vx0 = L.x0, vx1 = L.x1, DPR = 2) {
  if (first < 0 || first >= L.nw) { if (liftW < 0) return; }
  const u = L.u, X0 = Math.max(L.x0, vx0 - 8 * u), X1 = Math.min(L.x1, vx1 + 8 * u), cx = (L.x0 + L.x1) / 2, s = Math.min(2, DPR) * u * 0.75;
  const lo = liftW >= 0 ? liftW : first, tt = calm ? 0 : t;
  // only the next shut world's clouds show, its sheet running on up past the map's top (2026-12-18 mykee: world 3's clouds
  // only once world 2 is open); while a world's clouds part, the next world's sheet waits behind them
  const hi = Math.min(L.nw - 1, Math.max(first, liftW >= 0 ? liftW + 1 : first));
  for (let w = lo; w <= hi; w++) { // (nearest world first: each world's front billows then hang over the top of the sheet below
    // them, so no straight seam shows where one world's clouds meet the next; 2026-12-18)
    if (w < first && w !== liftW) continue;
    const E = cloudEdge(L, w) - sy, top = w === hi ? Math.min(vt, -sy) - 40 * u : cloudEdge(L, w + 1) - sy - 150 * u; // (each world's body fades in over the edge of the one above)
    const fy = E - (FB + 66) * u; // the front's top (its billows' undersides reach the edge): the body runs from here up
    if (E + 30 * u < vt || top > vb) continue;
    const parting = w === liftW, k = parting ? clamp(lift, 0, 1) : 0, layerA = 1 - ss(k / 0.62), fade = 1, bodyA = 1; // (parting: the whole sheet, painted whole into one layer, thins away in place while round banks roll out to both sides: partBurst)
    if (parting) partBurst(ctx, L, w, sy, fy, k, X0, X1, vt, vb, s);
    if (layerA <= 0.01) continue;
    const main = ctx; if (parting) ctx = offLayer(main);
    ctx.save();
    // the body (opaque until it parts): soft at its top where it lies over the world above's clouds
    const bs = bodyStrip(w), bt = Math.max(top, vt - 4 * u), bb = fy + 30 * u;
    if (bs && bb > bt && bodyA > 0.01) {
      ctx.globalAlpha = bodyA;
      const under = !!seaSprite(w, s); // (the sea is opaque and covers the body below its fade: the strip is drawn only without it)
      if (w !== hi) { const fz = Math.min(150 * u, bb - top), g = ctx.createLinearGradient(0, top, 0, top + fz); const T = tone(w); g.addColorStop(0, T.deep + '00'); g.addColorStop(1, T.deep); ctx.fillStyle = g; ctx.fillRect(X0, Math.max(top, vt - 4 * u), X1 - X0, Math.max(0, top + fz - Math.max(top, vt - 4 * u))); if (!under) ctx.drawImage(bs, 0, 0, 2, 128, X0, top + fz, X1 - X0, Math.max(1, bb - top - fz)); }
      else if (!under) ctx.drawImage(bs, 0, 0, 2, 128, X0, bt, X1 - X0, bb - bt);
    }
    // the cloud sea over the body, drifting slowly (from its very top: the world above's billows hang over it, no strip between); parting, its tiles slide out to their sides
    const sea = seaSprite(w, s);
    if (sea && bodyA > 0.01) {
      const tw = SW * u, th = SH * u, y0 = Math.max(w === hi ? bt : top, vt - th), y1 = fy + (FB - 10) * u, ox = ((tt * 3 * u) % tw + tw) % tw;
      if (y1 > y0) {
        // far from its edge the sea takes on the world's colour (depth): there the pre-tinted tile, near the edge the plain one
        // under a gradient into that colour; each part clipped to its own rows, so nothing is painted twice
        const T = tone(w), dz = Math.min(820 * u, y1 - y0), ym = Math.max(y0, y1 - dz), far = seaFar(w, s) || sea;
        const tiles = (img, a, b) => {
          const A0 = Math.max(a, vt), B0 = Math.min(b, vb); if (B0 <= A0) return;
          ctx.save(); ctx.beginPath(); ctx.rect(X0, A0, X1 - X0, B0 - A0); ctx.clip(); ctx.globalAlpha = bodyA;
          const ty0 = A0 - ((((A0 + sy) % th) + th) % th);
          for (let y = ty0; y < B0; y += th) for (let x = L.x0 - tw + ox; x < L.x1 + tw; x += tw) { if (x + tw < X0 || x > X1) continue; ctx.drawImage(img, x, y, tw + 1, th + 1); }
          ctx.restore();
        };
        tiles(far, y0, ym); tiles(sea, ym, y1);
        const A0 = Math.max(ym, vt), B0 = Math.min(y1, vb);
        if (B0 > A0) { const g = ctx.createLinearGradient(0, y1, 0, ym); g.addColorStop(0, T.deep + '00'); g.addColorStop(1, T.deep + '88'); ctx.save(); ctx.globalAlpha = bodyA; ctx.fillStyle = g; ctx.fillRect(X0, A0, X1 - X0, B0 - A0); ctx.restore(); }
      }
    }
    // loose puffs drifting in the body (two depths), parting outward with the rest
    const ps = puffSprite(w, s);
    if (ps) {
      const R = rng(53 + w * 13), bh = Math.max(0, fy - Math.max(top, -1e6)), n = Math.min(6, Math.ceil(bh / (260 * u)) + 2);
      for (let i = 0; i < n; i++) {
        const dep = R(), sc = (0.8 + dep * 0.9) * u / s * s, pw = 240 * sc, ph = 130 * sc, sp = (3 + dep * 5) * u * (i % 2 ? 1 : -1);
        const span = L.x1 - L.x0 + pw, bx = L.x0 - pw / 2 + ((R() * span + tt * sp) % span + span) % span, by = fy - 40 * u - R() * Math.max(60 * u, Math.min(bh, 900 * u)) + Math.sin(tt * 0.3 + i) * 6 * u;
        const off = 0;
        if (bx + off + pw < X0 || bx + off > X1 || by + ph < vt || by > vb) continue;
        ctx.globalAlpha = (0.55 + dep * 0.35) * fade; ctx.drawImage(ps, bx + off, by - (parting ? k * 50 * u : 0), pw, ph * 150 / 130);
      }
    }
    life(ctx, w, X0, X1, Math.max(top + 60 * u, vt), fy, tt, u, fade * bodyA);
    // the front: two rows of billows sliding past each other, bobbing; parting, each tile slides out to its side
    const fs = frontSprite(w, s);
    if (fs) {
      const tw = FW * u, th = FH * u;
      for (const [ly, sp, sc, a] of [[-34 * u, 5, 1.08, 0.92], [0, -7, 1, 1]]) {
        const twl = tw * sc, off0 = ((tt * sp * u) % twl + twl) % twl, bob = Math.sin(tt * 0.7 + ly) * 3 * u;
        for (let x = L.x0 - twl + off0; x < L.x1 + twl; x += twl) {
          const xx = x;
          if (xx + twl < X0 || xx > X1) continue;
          ctx.globalAlpha = a * fade; ctx.drawImage(fs, xx, fy + ly + bob - (parting ? k * 70 * u : 0), twl + 1, th * sc);
        }
      }
    }
    ctx.restore();
    if (parting) { const o = ctx; ctx = main; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = layerA; ctx.drawImage(o.canvas, 0, 0); ctx.restore(); }
  }
}
// the parting world's sheet is painted whole into this layer (the screen's size and transform), then laid on at its fading
// strength: its body, sea and front thin away together, with no seams where they overlapped
let OFF = null;
function offLayer(main) {
  const W = main.canvas.width, H = main.canvas.height;
  if (!OFF) OFF = document.createElement('canvas').getContext('2d');
  if (OFF.canvas.width !== W || OFF.canvas.height !== H) { OFF.canvas.width = W; OFF.canvas.height = H; }
  OFF.setTransform(1, 0, 0, 1, 0, 0); OFF.clearRect(0, 0, W, H); OFF.setTransform(main.getTransform()); OFF.globalAlpha = 1;
  return OFF;
}
// a world's clouds parting: big round banks roll out to both sides and up, swelling and thinning as they go
function partBurst(ctx, L, w, sy, fy, k, X0, X1, vt, vb, s) {
  const ps = puffSprite(w, s); if (!ps || k >= 1) return;
  const u = L.u, R = rng(301 + w * 17), cx = (L.x0 + L.x1) / 2, XW = L.x1 - L.x0, e = ss(k), a = 1 - ss((k - 0.35) / 0.65);
  if (a <= 0.01) return;
  ctx.save();
  for (let i = 0; i < 22; i++) {
    const fx = R(), side = fx < 0.5 ? -1 : 1, x0 = L.x0 + fx * XW, y0 = fy + 90 * u - R() * Math.min(L.BH * 0.9, 900 * u), sc = (1.3 + R() * 1.2) * u * (1 + e * 0.6);
    const x = x0 + side * e * (XW * 0.55 + Math.abs(x0 - cx) * 0.6) - 120 * sc, y = y0 - e * (60 + R() * 120) * u - 65 * sc;
    if (x + 240 * sc < X0 || x > X1 || y + 130 * sc < vt || y > vb) continue;
    ctx.globalAlpha = a * (0.8 + R() * 0.2); ctx.drawImage(ps, x, y, 240 * sc, 150 * sc);
  }
  ctx.restore();
}
export function freeClouds() { for (const m of [FRONT, PUFF, SEA]) { for (const e of m.values()) freeCanvas(e); m.clear(); } if (OFF) { freeCanvas(OFF.canvas); OFF = null; } }
