// 2026-12-10 THE TRAILS' WATCHERS (mykee on 0.8.28: "the little power chicks on the trails look pathetic, use a different
// animal"): by each guarded stop on a star trail stands one of the land's own animals instead of a masked chick. The Farm's
// Sunflower Trail has sheep, the Wild Woods' Toadstool Trail hedgehogs. Not won yet: it stands watch (it blinks, chews,
// turns its head, a sheep now and then crops the grass). Won: it lies down, content, eyes shut, a heart now and then.
// ours (the finale's three, on his side): they bounce for joy once it is won.
// Map space: (x, y) is where its feet stand, s its height. No DOM. main.js drawTrailMap calls drawTrailPal.
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function ell(c, x, y, rx, ry, fill, rot = 0) { c.beginPath(); c.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, TAU); c.fillStyle = fill; c.fill(); }
function heart(c, x, y, r, a) {
  c.save(); c.globalAlpha *= a; c.beginPath(); c.moveTo(x, y + r * 0.9);
  c.bezierCurveTo(x - r * 1.4, y - r * 0.1, x - r * 0.6, y - r * 1.2, x, y - r * 0.4);
  c.bezierCurveTo(x + r * 0.6, y - r * 1.2, x + r * 1.4, y - r * 0.1, x, y + r * 0.9);
  c.fillStyle = '#ff6f8f'; c.fill(); c.lineWidth = Math.max(0.8, r * 0.22); c.strokeStyle = '#b8344f'; c.stroke(); c.restore();
}
// an eye: open (a white with a pupil that looks ahead) or shut in a happy arc
function eye(c, x, y, r, open, ink) {
  if (open > 0.15) { ell(c, x, y, r, r * open, '#ffffff'); ell(c, x + r * 0.25, y + r * 0.1 * open, r * 0.58, r * 0.62 * open, ink); ell(c, x + r * 0.42, y - r * 0.18 * open, r * 0.2, r * 0.2 * open, '#ffffff'); c.lineWidth = Math.max(0.7, r * 0.22); c.strokeStyle = ink; c.beginPath(); c.ellipse(x, y, r, r * open, 0, 0, TAU); c.stroke(); }
  else { c.lineWidth = Math.max(0.8, r * 0.34); c.lineCap = 'round'; c.strokeStyle = ink; c.beginPath(); c.arc(x, y + r * 0.2, r * 0.75, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); }
}
// a blink every few seconds (its own beat from where it stands)
const blinkAt = (t, x) => { const p = (t + x * 0.013) % 3.7; return p < 0.12 ? 0.1 : 1; };

// a fleecy sheep, facing right (flip: left)
function sheep(c, x, y, s, t, st) {
  const lie = st.lie, bob = st.bob || 0, graze = st.graze || 0, open = st.shut ? 0 : blinkAt(t, x);
  ell(c, x, y, s * 0.62, s * 0.12, 'rgba(30,50,14,0.28)');
  const by = y - s * (lie ? 0.32 : 0.52) - bob, wool = '#fbf7ee', woolLo = '#e2d8c6', ink = '#4a3d44';
  if (!lie) for (const [dx, k] of [[-0.34, 0], [-0.16, 1], [0.2, 2], [0.36, 3]]) { // its legs, a little lift now and then
    const lift = st.walk ? Math.max(0, Math.sin(t * 9 + k * 1.6)) * s * 0.05 : 0;
    c.fillStyle = ink; c.beginPath(); c.roundRect ? c.roundRect(x + dx * s - s * 0.05, by + s * 0.12, s * 0.1, s * 0.34 - lift, s * 0.04) : c.rect(x + dx * s - s * 0.05, by + s * 0.12, s * 0.1, s * 0.34 - lift); c.fill();
    ell(c, x + dx * s, by + s * 0.46 - lift, s * 0.065, s * 0.035, '#2a2026');
  }
  // the fleece: lobes round an oval, an outline first, lit from the upper left
  const lobes = [[-0.42, -0.02, 0.2], [-0.3, -0.2, 0.21], [-0.08, -0.27, 0.22], [0.14, -0.24, 0.21], [0.32, -0.12, 0.19], [0.34, 0.08, 0.18], [0.12, 0.14, 0.21], [-0.14, 0.15, 0.21], [-0.36, 0.12, 0.18], [0, -0.02, 0.3]];
  c.beginPath(); for (const [dx, dy, r] of lobes) { c.moveTo(x + dx * s + r * s + s * 0.03, by + dy * s); c.arc(x + dx * s, by + dy * s, r * s + s * 0.03, 0, TAU); } c.fillStyle = '#b9ad98'; c.fill();
  c.beginPath(); for (const [dx, dy, r] of lobes) { c.moveTo(x + dx * s + r * s, by + dy * s); c.arc(x + dx * s, by + dy * s, r * s, 0, TAU); } c.fillStyle = woolLo; c.fill();
  c.beginPath(); for (const [dx, dy, r] of lobes) { c.moveTo(x + dx * s + r * s * 0.86, by + dy * s - r * s * 0.12); c.arc(x + dx * s - r * s * 0.08, by + dy * s - r * s * 0.12, r * s * 0.86, 0, TAU); } c.fillStyle = wool; c.fill();
  for (const [dx, dy] of [[-0.2, -0.24], [0.06, -0.3], [-0.34, -0.12]]) ell(c, x + dx * s, by + dy * s, s * 0.07, s * 0.045, '#ffffff');
  ell(c, x - s * 0.52, by - s * 0.02, s * 0.08, s * 0.08, wool); // its tail
  // the head: dark face, floppy ears, a tuft on top. Grazing: it dips to the grass
  const hx = x + s * 0.5, hy = by - s * 0.12 + graze * s * 0.3, ha = graze * 0.55;
  c.save(); c.translate(hx, hy); c.rotate(ha);
  const flick = Math.max(0, Math.sin(t * 1.3 + x * 0.07)) > 0.97 ? 0.4 : 0;
  ell(c, -s * 0.05, -s * 0.06, s * 0.13, s * 0.06, '#3a2f36', -0.6 - flick); // the far ear
  ell(c, s * 0.06, 0, s * 0.17, s * 0.2, ink); // the face
  ell(c, s * 0.12, s * 0.1, s * 0.09, s * 0.07, '#5a4a52'); // the muzzle
  ell(c, s * 0.17, s * 0.09, s * 0.018, s * 0.012, '#1e161a');
  ell(c, -s * 0.08, -s * 0.0, s * 0.15, s * 0.065, '#3a2f36', 0.5 + flick); // the near ear
  ell(c, -s * 0.09, -s * 0.0, s * 0.09, s * 0.035, '#c98b9a', 0.5 + flick);
  for (const [dx, dy, r] of [[-0.02, -0.17, 0.08], [0.07, -0.2, 0.08], [0.0, -0.24, 0.06]]) ell(c, dx * s, dy * s, r * s, r * s, wool); // the tuft
  eye(c, s * 0.08, -s * 0.06, s * 0.05, open, '#1e161a');
  if (st.shut) { ell(c, s * 0.0, s * 0.03, s * 0.035, s * 0.02, 'rgba(255,140,160,0.55)'); }
  c.restore();
}

// a round hedgehog, facing right (flip: left): a brown coat of quills, a cream face with a pointed snout
function hedgehog(c, x, y, s, t, st) {
  const lie = st.lie, bob = st.bob || 0, open = st.shut ? 0 : blinkAt(t, x), sniff = st.shut ? 0 : Math.sin(t * 7 + x) * 0.5 + 0.5;
  ell(c, x, y, s * 0.55, s * 0.11, 'rgba(20,34,10,0.3)');
  const by = y - s * (lie ? 0.24 : 0.32) - bob, breathe = 1 + 0.03 * Math.sin(t * 2.2 + x);
  // its feet
  if (!lie) for (const dx of [-0.24, 0.22]) ell(c, x + dx * s, y - s * 0.04, s * 0.08, s * 0.05, '#5a3a26');
  // the quills: rows of spikes round the dome, dark tips, then the coat
  c.save(); c.translate(x - s * 0.06, by); c.scale(breathe, 1);
  const rx = s * 0.46, ry = s * 0.34;
  for (let row = 0; row < 2; row++) {
    const n = 15, rr = row ? 0.9 : 1.05;
    for (let i = 0; i < n; i++) {
      const a = Math.PI + (i / (n - 1)) * Math.PI * 1.02 - 0.01 + (row ? 0.1 : 0), px = Math.cos(a) * rx * rr, py = Math.sin(a) * ry * rr;
      const len = s * (0.16 + (row ? 0 : 0.04)), ox = Math.cos(a - 0.35) * len, oy = Math.sin(a - 0.35) * len;
      c.beginPath(); c.moveTo(px - Math.sin(a) * s * 0.05, py + Math.cos(a) * s * 0.05); c.lineTo(px + ox, py + oy); c.lineTo(px + Math.sin(a) * s * 0.05, py - Math.cos(a) * s * 0.05); c.closePath();
      c.fillStyle = row ? '#7a4e30' : '#4a2e1c'; c.fill();
    }
  }
  c.beginPath(); c.ellipse(0, 0, rx, ry, 0, Math.PI, TAU); c.quadraticCurveTo(rx, ry * 0.5, 0, ry * 0.55); c.quadraticCurveTo(-rx, ry * 0.5, -rx, 0); c.closePath();
  c.fillStyle = '#8a5a38'; c.fill(); c.lineWidth = Math.max(0.8, s * 0.03); c.strokeStyle = '#4a2e1c'; c.stroke();
  for (let i = 0; i < 9; i++) { const a = Math.PI + 0.25 + (i / 8) * (Math.PI - 0.5), px = Math.cos(a) * rx * 0.62, py = Math.sin(a) * ry * 0.62; c.strokeStyle = 'rgba(60,36,20,0.55)'; c.lineWidth = Math.max(0.8, s * 0.025); c.beginPath(); c.moveTo(px, py); c.lineTo(px + Math.cos(a - 0.4) * s * 0.1, py + Math.sin(a - 0.4) * s * 0.1); c.stroke(); }
  c.restore();
  // the face and snout, out in front
  const fx = x + s * 0.3, fy = by + s * 0.06;
  c.beginPath(); c.moveTo(fx - s * 0.16, fy - s * 0.17); c.quadraticCurveTo(fx + s * 0.12, fy - s * 0.2, fx + s * 0.3 + sniff * s * 0.015, fy + s * 0.02); c.quadraticCurveTo(fx + s * 0.1, fy + s * 0.14, fx - s * 0.16, fy + s * 0.12); c.closePath();
  c.fillStyle = '#f0d6ae'; c.fill(); c.lineWidth = Math.max(0.8, s * 0.03); c.strokeStyle = '#8a6440'; c.stroke();
  ell(c, fx + s * 0.31 + sniff * s * 0.015, fy + s * 0.015, s * 0.045, s * 0.04, '#2a1a12'); // the nose
  ell(c, fx + s * 0.3, fy, s * 0.015, s * 0.012, '#ffffff');
  ell(c, fx - s * 0.08, fy - s * 0.14, s * 0.06, s * 0.05, '#c99a74'); // the ear
  eye(c, fx + s * 0.06, fy - s * 0.06, s * 0.045, open, '#1e120c');
  ell(c, fx + s * 0.02, fy + s * 0.04, s * 0.04, s * 0.022, 'rgba(255,130,120,0.5)');
}

const KIND = { 0: sheep, 1: hedgehog };
// kind: the world its trail is in; i: which one (each keeps its own beat); beaten: its stop is won
export function drawTrailPal(c, w, x, y, s, t, beaten, flip, ours, i = 0) {
  const draw = KIND[w] || sheep, ph = t + i * 1.37;
  let st;
  if (ours) { const hop = beaten ? Math.max(0, Math.sin(ph * 4.4)) : 0; st = { bob: hop * s * 0.3, shut: beaten && hop > 0.3 }; }
  else if (beaten) st = { lie: true, shut: true };
  else { const g = (ph * 0.23) % 1; st = { graze: draw === sheep && g > 0.7 ? Math.sin(((g - 0.7) / 0.3) * Math.PI) : 0 }; }
  c.save(); c.translate(x, 0); if (flip) c.scale(-1, 1);
  try { draw(c, 0, y, s * 1.2, ph, st); } finally { c.restore(); }
  if (beaten && !ours) { const k = (ph * 0.45) % 1; if (k < 0.6) heart(c, x + (flip ? -1 : 1) * s * 0.3 + Math.sin(k * 7) * s * 0.06, y - s * (0.7 + k * 0.7), s * 0.1, clamp(1 - k / 0.6, 0, 1) * clamp(k * 6, 0, 1)); }
}
