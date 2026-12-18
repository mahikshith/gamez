// Home screen scene (2026-11-05, mykee: "remove the chicken in the middle, make it fun"):
// a bouncy logo, a little vault whose rings spin until the gaps line up and an egg pops out,
// and a parade of egg friends hopping across the meadow. Tap an egg and it jumps and flips.
// Pure canvas art in screen pixels; no physics, no save state.

const TAU = Math.PI * 2;
const ease = (p) => (p <= 0 ? 0 : p >= 1 ? 1 : p * p * (3 - 2 * p));
const back = (p) => { const c = 1.9; p = Math.min(1, Math.max(0, p)); return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); };

// egg looks: shell fill stops and an optional speckle colour
const KINDS = {
  classic: { hi: '#fffdf4', mid: '#f6e8cc', lo: '#d8bf96' },
  duck: { hi: '#f2fffa', mid: '#bfe3d6', lo: '#86bba9' },
  quail: { hi: '#fbf1dc', mid: '#e8cfa3', lo: '#c19a63', dots: '#6b4421' },
  golden: { hi: '#fff4bd', mid: '#ffcf45', lo: '#c08612' },
  choc: { hi: '#e8b98c', mid: '#b97a4c', lo: '#7d4a28' },
};
const ORDER = ['classic', 'duck', 'quail', 'classic', 'golden', 'choc', 'classic', 'duck'];
const LINE = '#4a2e15';

const S = { last: null, parade: [], spark: [], spawnN: 0, cycle: -1, popped: false, vaultEgg: null, layout: null };

function eggPath(ctx, h) {
  // y-down, centred on the egg's middle; narrower on top
  const w = h * 0.39, top = -h * 0.5, bot = h * 0.5;
  ctx.beginPath();
  ctx.moveTo(0, top);
  ctx.bezierCurveTo(w * 0.78, top, w * 1.02, -h * 0.02, w, h * 0.12);
  ctx.bezierCurveTo(w * 0.98, h * 0.38, w * 0.56, bot, 0, bot);
  ctx.bezierCurveTo(-w * 0.56, bot, -w * 0.98, h * 0.38, -w, h * 0.12);
  ctx.bezierCurveTo(-w * 1.02, -h * 0.02, -w * 0.78, top, 0, top);
  ctx.closePath();
}

// One egg friend standing on (x, y) = the middle of its base. o: kind, sq (squash, +ve = flat), rot, blink 0..1,
// look (-1..1 eye shift), mouth 'smile' | 'open' | 'o', seed
export function drawEggFriend(ctx, x, y, h, o = {}) {
  const K = KINDS[o.kind] || KINDS.classic;
  const sq = o.sq || 0;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1 + sq * 0.6, 1 - sq);
  ctx.translate(0, -h * 0.5);
  ctx.rotate(o.rot || 0);
  // soft ground shadow is drawn by the caller; here the shell
  // 2026-12-09 (mykee: "the in-game logo should reflect what the player bought"): o.shell paints the player's own egg
  // skin in place of the painted shell; the face goes on top as always
  if (o.shell) { try { o.shell(ctx, h); } catch (_) { /* art never breaks the frame */ } } else {
  eggPath(ctx, h);
  const g = ctx.createRadialGradient(-h * 0.12, -h * 0.16, h * 0.04, 0, 0, h * 0.62);
  g.addColorStop(0, K.hi);
  g.addColorStop(0.5, K.mid);
  g.addColorStop(1, K.lo);
  ctx.fillStyle = g;
  ctx.fill();
  if (K.dots) {
    ctx.save();
    eggPath(ctx, h);
    ctx.clip();
    ctx.fillStyle = K.dots;
    let s = (o.seed || 7) * 9301 + 49297;
    const R = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    for (let i = 0; i < 12; i++) { ctx.beginPath(); ctx.ellipse((R() - 0.5) * h * 0.7, (R() - 0.5) * h * 0.9, h * 0.025, h * 0.018, R() * 3, 0, TAU); ctx.fill(); }
    ctx.restore();
  }
  ctx.lineWidth = Math.max(1.5, h * 0.05);
  ctx.strokeStyle = LINE;
  eggPath(ctx, h);
  ctx.stroke();
  }
  // face
  const ey = h * 0.02, ex = h * 0.13, lk = (o.look || 0) * h * 0.035;
  const bl = Math.max(0.08, 1 - (o.blink || 0));
  ctx.fillStyle = '#2a1a0c';
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(sx * ex + lk, ey, h * 0.05, h * 0.07 * bl, 0, 0, TAU);
    ctx.fill();
  }
  if (bl > 0.5) {
    ctx.fillStyle = '#fffaf0';
    for (const sx of [-1, 1]) { ctx.beginPath(); ctx.arc(sx * ex + lk + h * 0.016, ey - h * 0.025, h * 0.017, 0, TAU); ctx.fill(); }
  }
  ctx.fillStyle = 'rgba(240,110,110,0.45)';
  for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sx * h * 0.22, h * 0.13, h * 0.055, h * 0.035, 0, 0, TAU); ctx.fill(); }
  ctx.strokeStyle = '#2a1a0c';
  ctx.fillStyle = '#7a2a1e';
  ctx.lineWidth = Math.max(1.2, h * 0.035);
  ctx.lineCap = 'round';
  const my = h * 0.16;
  if (o.mouth === 'open') {
    ctx.beginPath();
    ctx.moveTo(-h * 0.08 + lk, my);
    ctx.quadraticCurveTo(lk, my + h * 0.16, h * 0.08 + lk, my);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (o.mouth === 'o') {
    ctx.beginPath();
    ctx.ellipse(lk, my + h * 0.03, h * 0.035, h * 0.045, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(lk, my - h * 0.02, h * 0.07, 0.25, Math.PI - 0.25);
    ctx.stroke();
  }
  ctx.restore();
}

function shadow(ctx, x, y, h, lift) {
  const f = Math.max(0.35, 1 - lift / (h * 2.2));
  ctx.fillStyle = `rgba(40,30,10,${0.22 * f})`;
  ctx.beginPath();
  ctx.ellipse(x, y, h * 0.36 * f, h * 0.08 * f, 0, 0, TAU);
  ctx.fill();
}

function star(ctx, x, y, r, rot, col) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU - Math.PI / 2, rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = col;
  ctx.fill();
  ctx.lineWidth = Math.max(1, r * 0.22);
  ctx.strokeStyle = '#7a4a0a';
  ctx.stroke();
  ctx.restore();
}

// The logo: each letter bobs on its own beat and drops in with a bounce when the screen opens.
// text may hold '\n': the lines stack, centred on (cx, cy), LOGO_LEAD font sizes apart (2026-12-18, the game is now
// OKEY YOLKEY: two words on two lines read as one badge). The letters drop in one cascade across the lines, and the
// dressing counts them across the lines too (a hat on the first letter, crowns on the first and the last).
// 2026-12-18 07:17 (mykee: "change the color ... something clickable and fun, more graphics on the font, and the font
// style, something that goes with the game"): a LOOK sets the font, each letter's colours and the egg graphics (a fried
// egg stands in for an O). Every letter is painted once into a sprite (extrusion, outline, rim, face, gloss) and the
// frame only moves the sprites: the title costs no more per frame than the old one.
export const LOGO_LEAD = 0.96;
export function logoLines(text) { return String(text).split('\n'); }
const TF = (f) => `"${f}", "Fredoka", "Arial Rounded MT Bold", sans-serif`;
//          face top   face bottom  extrusion  rim
const CANDY = [['#ff6a5a', '#d81e2a', '#7a0a10', '#ffd24a'], ['#ffb24a', '#f06a0a', '#7a2e04', '#fff07a'], ['#9af05a', '#2fae1e', '#0e4a08', '#e8ff9a'], ['#ff7ad0', '#d61e8e', '#6a0a44', '#ffd0f0'], ['#c08aff', '#7a2ee0', '#360a6a', '#e8d0ff']];
export const LOOKS = {
  candy: { font: TF('Titan One'), egg: true, sp: 0.02, pal: (i, li) => CANDY[(i + li * 2) % 5], sub: ['#ffffff', '#ffe0ec', '#7a0a30', '#ff4a8a'], spark: true },
  sunny: { font: TF('Lilita One'), egg: (li) => li > 0, sp: 0.02, pal: () => ['#fff27a', '#ff9a12', '#8a3a04', '#ffffff'], sub: ['#ffffff', '#ffe9b0', '#8a3a04', '#ff9a12'], chick: true },
  ruby: { font: TF('Luckiest Guy'), egg: true, sp: 0.03, pal: (i) => (i % 2 ? ['#ff4a6a', '#b00c34', '#5a0418', '#ffd24a'] : ['#ff5a4a', '#c8181e', '#5a0a04', '#ffd24a']), sub: ['#fff27a', '#ffb312', '#7a3a04', '#5a0418'], spark: true },
};
export const LOGO_LOOK = 'candy';
const SPR = new Map(); // sprite cache: look, letter, colours, size in device px
function sprite(key, w, h, paint) {
  let c = SPR.get(key); if (c) return c;
  if (SPR.size > 160) SPR.clear();
  c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); paint(c.getContext('2d'), c.width, c.height); SPR.set(key, c); return c;
}
function letterSprite(ch, font, P, z) { // z: font size in device px
  const W = z * 1.5, H = z * 1.7;
  return sprite(`L|${ch}|${font}|${P.join()}|${Math.round(z)}`, W, H, (c, w, h) => {
    const x = w / 2, y = h * 0.44; c.font = `${z}px ${font}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    c.lineWidth = z * 0.2; c.strokeStyle = '#2a0e04';
    for (let k = 8; k > 0; k--) c.strokeText(ch, x, y + k * z * 0.016); // the deep edge
    c.strokeText(ch, x, y);
    c.lineWidth = z * 0.09; c.strokeStyle = P[3]; c.strokeText(ch, x, y);
    const g = c.createLinearGradient(0, y - z * 0.4, 0, y + z * 0.4); g.addColorStop(0, P[0]); g.addColorStop(1, P[1]); c.fillStyle = g; c.fillText(ch, x, y);
    const o = document.createElement('canvas'); o.width = w; o.height = h; const q = o.getContext('2d'); // gloss over the top half, only on the face
    q.font = c.font; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText(ch, x, y); q.globalCompositeOperation = 'source-in';
    const gg = q.createLinearGradient(0, y - z * 0.4, 0, y); gg.addColorStop(0, 'rgba(255,255,255,0.5)'); gg.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = gg; q.fillRect(0, 0, w, y - z * 0.02);
    c.drawImage(o, 0, 0);
  });
}
function eggSprite(z) { // a fried egg standing in for an O: wobbly white, a glossy yolk with a shine
  const r = z * 0.4, W = z * 1.2, H = z * 1.2;
  return sprite(`E|${Math.round(z)}`, W, H, (c, w, h) => {
    c.translate(w / 2, h / 2);
    c.beginPath(); for (let i = 0; i <= 40; i++) { const a = (i / 40) * TAU, rr = r * (1 + 0.09 * Math.sin(a * 5 + 1.3) + 0.05 * Math.sin(a * 3)); i ? c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.92) : c.moveTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.92); }
    c.closePath(); c.lineWidth = r * 0.22; c.strokeStyle = '#3a1606'; c.lineJoin = 'round'; c.stroke();
    const gw = c.createRadialGradient(-r * 0.3, -r * 0.4, r * 0.1, 0, 0, r * 1.1); gw.addColorStop(0, '#ffffff'); gw.addColorStop(1, '#e9eef5'); c.fillStyle = gw; c.fill();
    const yr = r * 0.5; c.beginPath(); c.arc(r * 0.05, r * 0.02, yr, 0, TAU); const gy = c.createRadialGradient(-yr * 0.3, -yr * 0.4, yr * 0.1, 0, 0, yr); gy.addColorStop(0, '#ffe45a'); gy.addColorStop(0.6, '#ffb312'); gy.addColorStop(1, '#f07a0a'); c.fillStyle = gy; c.fill(); c.lineWidth = r * 0.08; c.strokeStyle = '#a8460a'; c.stroke();
    c.beginPath(); c.ellipse(-yr * 0.3, -yr * 0.38, yr * 0.32, yr * 0.18, -0.5, 0, TAU); c.fillStyle = 'rgba(255,255,255,0.85)'; c.fill();
  });
}
function chickSprite(z) { // a chick hatching from half a shell (the sunny look, on the last letter of the first line)
  const s = z, W = s * 1.2, H = s * 1.1;
  return sprite(`C|${Math.round(z)}`, W, H, (c, w, h) => {
    c.translate(w / 2, h * 0.62); c.lineWidth = s * 0.07; c.strokeStyle = '#3a1606'; c.lineJoin = 'round';
    c.beginPath(); c.arc(0, -s * 0.15, s * 0.42, 0, TAU); c.fillStyle = '#ffd83a'; c.fill(); c.stroke();
    c.fillStyle = '#2a0e04'; c.beginPath(); c.arc(-s * 0.14, -s * 0.22, s * 0.06, 0, TAU); c.arc(s * 0.14, -s * 0.22, s * 0.06, 0, TAU); c.fill();
    c.beginPath(); c.moveTo(-s * 0.08, -s * 0.1); c.lineTo(s * 0.08, -s * 0.1); c.lineTo(0, s * 0.02); c.closePath(); c.fillStyle = '#ff8a1a'; c.fill();
    c.beginPath(); c.moveTo(-s * 0.5, 0); for (let i = 0; i <= 6; i++) c.lineTo(-s * 0.5 + (i * s) / 6, i % 2 ? -s * 0.12 : 0); c.arc(0, 0, s * 0.5, 0, Math.PI); c.closePath(); c.fillStyle = '#ffffff'; c.fill(); c.stroke();
  });
}
function sparkle(ctx, x, y, r, col) { ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, rr = i % 2 ? r * 0.3 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath(); ctx.fillStyle = col; ctx.fill(); }
// o.sub: the subtitle (one colour for every letter, no eggs); o.look: a LOOKS key; font: the fallback for the old callers
export function drawLogo(ctx, text, cx, cy, size, t, enter, font, dress, o = {}) {
  const L = LOOKS[o.look || LOGO_LOOK] || LOOKS.candy, F = L.font, sub = !!o.sub;
  const tr = ctx.getTransform(), dpr = Math.max(1, Math.min(4, Math.hypot(tr.a, tr.b) || 1)), z = size * dpr;
  ctx.save();
  ctx.font = `${Math.round(size)}px ${F}`;
  const lines = logoLines(text), n = lines.reduce((a, l) => a + [...l].length, 0), lead = size * LOGO_LEAD;
  const eggOn = (li) => !sub && (typeof L.egg === 'function' ? L.egg(li) : L.egg);
  let wMax = 0, k = 0;
  const marks = [];
  lines.forEach((line, li) => {
    const chars = [...line], egg = eggOn(li), ws = chars.map((c) => (c === ' ' ? size * 0.36 : c === 'O' && egg ? size * 0.82 : ctx.measureText(c).width) + size * L.sp);
    const total = ws.reduce((a, b) => a + b, 0), ly = cy + (li - (lines.length - 1) / 2) * lead;
    wMax = Math.max(wMax, total);
    let x = cx - total / 2;
    chars.forEach((c, j) => {
      const i = k++, lx = x + ws[j] / 2;
      x += ws[j];
      if (c === ' ') return;
      const p = (enter - i * 0.07) / 0.55;
      if (p <= 0) return;
      const drop = (1 - back(p)) * -size * 1.4;
      const bob = Math.sin(t * 3.2 - i * 0.7) * size * 0.045;
      const rot = Math.sin(t * 2.1 - i * 0.9) * 0.06 + (sub ? 0 : (i % 2 ? 0.05 : -0.05)); // (a toy-block tilt, alternating)
      ctx.save();
      ctx.translate(lx, ly + drop + bob);
      ctx.rotate(rot);
      if (c === 'O' && egg) { const e = eggSprite(z); ctx.drawImage(e, -e.width / dpr / 2, -e.height / dpr / 2 + size * 0.02, e.width / dpr, e.height / dpr); }
      else { const P = sub ? L.sub : L.pal(i, li), S = letterSprite(c, F, P, z); ctx.drawImage(S, -S.width / dpr / 2, -S.height / dpr * 0.44, S.width / dpr, S.height / dpr); }
      if (!sub && L.chick && li === 0 && j === chars.length - 1) { const C = chickSprite(z * 0.42); ctx.drawImage(C, -C.width / dpr / 2 + size * 0.05, -size * 0.5 - C.height / dpr * 0.8, C.width / dpr, C.height / dpr); }
      if (dress) dress(ctx, c, i, size, n); // the skin pack's dressing: a hat, snow, a crown
      ctx.restore();
      if (j === 0 || j === chars.length - 1) marks.push([lx, ly, j === 0 ? -1 : 1, li]);
    });
  });
  if (!sub && L.spark && enter > n * 0.07 + 0.4) { // two sparkles at the badge's corners, twinkling in turn
    const tw = (q) => 0.55 + 0.45 * Math.sin(t * 4 + q);
    const a = marks.find((m) => m[3] === 0 && m[2] < 0), b = marks.find((m) => m[3] === lines.length - 1 && m[2] > 0);
    if (a) sparkle(ctx, a[0] - size * 0.45, a[1] - size * 0.55, size * 0.15 * tw(0), '#ffffff');
    if (b) sparkle(ctx, b[0] + size * 0.4, b[1] - size * 0.5, size * 0.11 * tw(2), '#ffffff');
  }
  ctx.restore();
  const hh = size * 1.2 + (lines.length - 1) * lead;
  return { x: cx - wMax / 2 - size * 0.1, y: cy - hh / 2, w: wMax + size * 0.2, h: hh };
}

// ring layout for the toy vault: gap angle (screen, y-down) of ring i at cycle time
const CYCLE = 6.2, ALIGN = 3.4, OUT = 4.9;
const GAP_DOWN = Math.PI / 2; // straight down on screen
function offFor(c, i) {
  const r = Math.sin(c * 12.9898 + i * 78.233) * 43758.5453;
  const f = r - Math.floor(r);
  return (i % 2 ? -1 : 1) * (2.2 + f * 2.6);
}
function ringAngle(i, ct, c) {
  if (ct < ALIGN) return GAP_DOWN + offFor(c, i) * (1 - ease(ct / ALIGN));
  if (ct < OUT + 0.5) return GAP_DOWN;
  return GAP_DOWN + offFor(c + 1, i) * ease((ct - OUT - 0.5) / (CYCLE - OUT - 0.5));
}

function drawVault(ctx, cx, cy, R, t, c, ct) {
  const rings = 3;
  for (let i = 0; i < rings; i++) {
    const r = R * (0.42 + 0.29 * i), th = R * 0.1;
    const gap = (R * 0.36) / r; // the gap fits an egg
    const a0 = ringAngle(i, ct, c) + gap / 2, a1 = a0 + TAU - gap;
    // ring body with form: soft contact shadow, dark outline, wood, a darker lower plane, a light top-left edge
    ctx.lineCap = 'round';
    const wood = ['#cf8a4e', '#b87440', '#a26536'][i], woodD = ['#9c5f2e', '#874f25', '#74431f'][i];
    ctx.strokeStyle = 'rgba(30,20,60,0.16)';
    ctx.lineWidth = th + 6;
    ctx.beginPath(); ctx.arc(cx + th * 0.12, cy + th * 0.42, r, a0, a1); ctx.stroke();
    ctx.strokeStyle = LINE;
    ctx.lineWidth = th + 5;
    ctx.beginPath(); ctx.arc(cx, cy, r, a0, a1); ctx.stroke();
    ctx.strokeStyle = woodD;
    ctx.lineWidth = th;
    ctx.beginPath(); ctx.arc(cx, cy, r, a0, a1); ctx.stroke();
    ctx.strokeStyle = wood;
    ctx.lineWidth = th * 0.66;
    ctx.beginPath(); ctx.arc(cx - th * 0.05, cy - th * 0.1, r, a0 + 0.02, a1 - 0.02); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,226,170,0.7)';
    ctx.lineWidth = th * 0.16;
    ctx.beginPath(); ctx.arc(cx - th * 0.1, cy - th * 0.2, r, a0 + 0.06, a1 - 0.06); ctx.stroke();
    // a sponge pad and a couple of thorns ride on each ring
    const pad = a0 + (TAU - gap) * (0.3 + 0.2 * i);
    ctx.strokeStyle = LINE; ctx.lineWidth = th * 0.75 + 3;
    ctx.beginPath(); ctx.arc(cx, cy, r, pad, pad + 0.5); ctx.stroke();
    ctx.strokeStyle = '#f2cf5b'; ctx.lineWidth = th * 0.75;
    ctx.beginPath(); ctx.arc(cx, cy, r, pad, pad + 0.5); ctx.stroke();
    for (const f of [0.68, 0.82]) {
      const a = a0 + (TAU - gap) * ((f + i * 0.09) % 1);
      const px = cx + Math.cos(a) * (r - th / 2), py = cy + Math.sin(a) * (r - th / 2);
      const nx = -Math.cos(a), ny = -Math.sin(a), tx = -ny, ty = nx, L = th * 0.9;
      ctx.beginPath();
      ctx.moveTo(px + tx * L * 0.4, py + ty * L * 0.4);
      ctx.lineTo(px + nx * L, py + ny * L);
      ctx.lineTo(px - tx * L * 0.4, py - ty * L * 0.4);
      ctx.closePath();
      ctx.fillStyle = '#c0392b'; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = LINE; ctx.stroke();
    }
  }
}

function addFriend(x, h, kind) {
  S.parade.push({ x, kind, phase: Math.random(), jy: 0, jv: 0, spin: 0, rot: 0, seed: (S.spawnN++ * 37) % 97 + 3, cheer: 0, drop: null, h });
}

// State update + draw for the whole scene. L: { cx, cy, R (vault), ground, h (egg height), W, H, u }
export function drawTitleScene(ctx, L, t, calm) {
  const dt = S.last == null ? 0 : Math.min(0.05, Math.max(0, t - S.last));
  S.last = t;
  S.layout = L;
  const { u, ground, h } = L;
  const speed = (calm ? 18 : 34) * u;
  if (!S.parade.length) for (let i = 0; i < 4; i++) addFriend(L.W * (0.12 + i * 0.2), h, ORDER[i]);

  // the toy vault: rings spin until the gaps line up, the egg inside slips out and drops to the meadow
  const c = Math.floor(t / CYCLE), ct = t - c * CYCLE;
  if (c !== S.cycle) { S.cycle = c; S.popped = false; S.vaultKind = ORDER[(c + 4) % ORDER.length]; }
  if (L.R > 0) {
    drawVault(ctx, L.cx, L.cy, L.R, t, c, ct);
    const eh = Math.min(h, L.R * 0.34);
    if (ct < ALIGN + 0.35) {
      // waiting in the middle: looks around, a new egg pops in at the start of each cycle
      const pop = back(ct / 0.4);
      const look = Math.sin(t * 1.7) * 0.9;
      drawEggFriend(ctx, L.cx, L.cy + eh * 0.5, eh * pop, { kind: S.vaultKind, shell: L.shell, look, blink: (t * 0.7) % 1 < 0.06 ? 1 : 0, mouth: ct > ALIGN - 0.6 ? 'o' : 'smile', sq: Math.sin(t * 6) * 0.03, seed: c });
    } else if (!S.popped) {
      // sliding out through the lined-up gaps, then falling to the ground
      const p = (ct - ALIGN - 0.35) / (OUT - ALIGN - 0.35);
      const y0 = L.cy + eh * 0.5, y1 = ground;
      const y = y0 + (y1 - y0) * (p * p);
      drawEggFriend(ctx, L.cx, y, eh + (h - eh) * p, { kind: S.vaultKind, shell: L.shell, mouth: 'open', rot: Math.sin(t * 20) * 0.08, seed: c });
      if (p >= 1) {
        S.popped = true;
        addFriend(L.cx, h, S.vaultKind);
        const f = S.parade[S.parade.length - 1];
        f.shell = L.shell || null; // (the player's egg keeps its skin in the parade)
        f.jv = -h * 5.5; f.cheer = 1.2;
        burst(L.cx, ground - h * 0.3, u);
        L.onLand && L.onLand();
      }
    }
  }

  // the parade: everyone hops to the right; whoever leaves the screen comes back from the left
  for (const f of S.parade) {
    f.x += speed * dt * (f.jy < 0 ? 1.4 : 1);
    if (f.x > L.W + h) f.x = -h;
    if (f.jy < 0 || f.jv < 0) {
      f.jv += h * 22 * dt;
      f.jy += f.jv * dt;
      if (f.spin) f.rot = Math.min(1, f.rot + dt / 0.7);
      if (f.jy >= 0) { f.jy = 0; f.jv = 0; f.spin = 0; f.rot = 0; f.land = 0.18; }
    }
    if (f.land > 0) f.land -= dt;
    f.cheer = Math.max(0, f.cheer - dt);
  }
  // keep the line tidy: at most 7 friends (the oldest wanders off)
  while (S.parade.length > 7) S.parade.shift();
  const sorted = [...S.parade].sort((a, b) => a.x - b.x);
  for (const f of sorted) {
    const ph = (t * 1.9 + f.phase) % 1;
    const hop = f.jy < 0 ? 0 : Math.sin(ph * Math.PI) * h * 0.32;
    const lift = hop - f.jy;
    const sq = f.land > 0 ? 0.16 * (f.land / 0.18) : ph < 0.08 || ph > 0.92 ? 0.1 : -0.05 * Math.sin(ph * Math.PI);
    shadow(ctx, f.x, ground, h, lift);
    drawEggFriend(ctx, f.x, ground - lift, h, {
      kind: f.kind, shell: f.shell && L.shell ? L.shell : null, sq, rot: f.spin ? f.rot * TAU : Math.sin(ph * TAU) * 0.08,
      blink: (t * 0.5 + f.phase) % 1 < 0.05 ? 1 : 0, look: 0.6,
      mouth: f.jy < 0 || f.cheer > 0 ? 'open' : 'smile', seed: f.seed,
    });
  }

  // sparkles from taps and landings: small gold stars, no glow
  for (const s of S.spark) {
    s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 300 * u * dt; s.rot += dt * 6;
    if (s.life > 0) star(ctx, s.x, s.y, s.r * Math.min(1, s.life / 0.3), s.rot, '#ffd23a');
  }
  S.spark = S.spark.filter((s) => s.life > 0);
}

function burst(x, y, u) {
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI / 2 + (i - 3) * 0.38;
    S.spark.push({ x, y, vx: Math.cos(a) * 160 * u, vy: Math.sin(a) * 200 * u, r: (5 + (i % 3) * 1.5) * u, life: 0.7, rot: i });
  }
}

// A tap on a parade egg makes it jump and flip. Returns true when an egg took the tap.
export function titleTap(x, y) {
  const L = S.layout;
  if (!L) return false;
  for (const f of S.parade) {
    const top = L.ground - L.h * 1.4 + f.jy;
    if (Math.abs(x - f.x) < L.h * 0.75 && y > top && y < L.ground + L.h * 0.3) {
      if (f.jy < 0) return true;
      f.jv = -L.h * 7.5; f.jy = -0.01; f.spin = 1; f.rot = 0; f.cheer = 1;
      burst(f.x, L.ground - L.h * 0.5, L.u);
      return true;
    }
  }
  return false;
}

// the logo's widest line and its height per unit of size (for laying the title out without guessing at the font)
const MEAS = new Map();
export function logoMeasure(ctx, text, o = {}) {
  const L = LOOKS[o.look || LOGO_LOOK] || LOOKS.candy, key = `${o.look || LOGO_LOOK}|${o.sub ? 1 : 0}|${text}`;
  if (MEAS.has(key)) return MEAS.get(key);
  ctx.save(); ctx.font = `100px ${L.font}`;
  const lines = logoLines(text), egg = (li) => !o.sub && (typeof L.egg === 'function' ? L.egg(li) : L.egg);
  const w = Math.max(...lines.map((line, li) => [...line].reduce((a, c) => a + (c === ' ' ? 36 : c === 'O' && egg(li) ? 82 : ctx.measureText(c).width) + 100 * L.sp, 0))) / 100;
  ctx.restore();
  const r = { w: w + 0.2, h: 1.2 + (lines.length - 1) * LOGO_LEAD };
  if (document.fonts && document.fonts.check(`100px ${L.font}`)) MEAS.set(key, r); // (kept only once the real font is in)
  return r;
}
