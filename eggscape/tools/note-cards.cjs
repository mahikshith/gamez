// Notification picture cards (2026-12-08, mykee: "I have received a notification with nothing but the frog in it ... I feel
// so uneasy watching it ... prepare a certain set of imagery for notification cards ... attractive"). Every card is a
// small scene drawn from the game's own art (the hen and her outfits, the villains' portraits, the chest, coins, gifts,
// chicks, the golden nest) on a painted sky, so a note reads like a frame of the game, never a lone creature on grass.
// 2:1 (Android's BigPictureStyle), 960x480 JPEGs into android/app/src/main/res/drawable-nodpi/note_<key>.jpg; the
// collapsed note shows the centre square (Reminders.java), so each card keeps its star in the middle.
// Usage: node tools/build.mjs --target web --dev && node tools/note-cards.cjs [outDir] [--sheet sheet.jpg] [--only k1,k2]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const argv = process.argv.slice(2);
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const OUT = path.resolve(argv.find((a, i) => !a.startsWith('--') && !['--sheet', '--only'].includes(argv[i - 1])) || 'android/app/src/main/res/drawable-nodpi');
const SHEET = opt('--sheet');
const ONLY = opt('--only') ? opt('--only').split(',') : null;
const page = path.resolve(__dirname, '../dist/dev/index.html');
fs.mkdirSync(OUT, { recursive: true });
const srv = http.createServer((q, r) => fs.readFile(page, (e, d) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(d); })).listen(0);

// ---- in the page: the painter. Logical card 480x240, drawn at 2x.
function painter() {
  const A = __egg.noteArt, W = 480, H = 240, cv = document.getElementById('game');
  window.requestAnimationFrame = () => 0;
  cv.width = W * 2; cv.height = H * 2; cv.style.width = W + 'px'; cv.style.height = H + 'px';
  const c = A.ctx();
  const R = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const TAU = Math.PI * 2;
  const lin = (y0, y1, stops) => { const g = c.createLinearGradient(0, y0, 0, y1); stops.forEach(([k, col]) => g.addColorStop(k, col)); return g; };
  const rad = (x, y, r0, r1, stops) => { const g = c.createRadialGradient(x, y, r0, x, y, r1); stops.forEach(([k, col]) => g.addColorStop(k, col)); return g; };
  const sky = (stops) => { c.fillStyle = lin(0, H, stops); c.fillRect(0, 0, W, H); };
  const glow = (x, y, r, col, a = 1) => { c.save(); c.globalAlpha = a; c.fillStyle = rad(x, y, 0, r, [[0, col], [1, 'rgba(255,255,255,0)']]); c.fillRect(x - r, y - r, r * 2, r * 2); c.restore(); };
  const rays = (x, y, n, len, col, a, rot = 0) => { c.save(); c.globalAlpha = a; c.translate(x, y); c.rotate(rot); c.fillStyle = rad(0, 0, 0, len, [[0, col], [1, 'rgba(255,255,255,0)']]); for (let i = 0; i < n; i++) { const a0 = (i / n) * TAU, w = (TAU / n) * 0.42; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, len, a0 - w / 2, a0 + w / 2); c.closePath(); c.fill(); } c.restore(); };
  const cloud = (x, y, s, a = 0.9, col = '#ffffff') => { c.save(); c.globalAlpha = a; c.fillStyle = col; for (const [dx, dy, r] of [[-1.1, 0.15, 0.55], [-0.45, -0.2, 0.75], [0.35, -0.3, 0.85], [1.05, 0.05, 0.6], [0, 0.25, 0.7]]) { c.beginPath(); c.arc(x + dx * s, y + dy * s, r * s, 0, TAU); c.fill(); } c.restore(); };
  const hill = (y, amp, f, ph, top, bot, rough = 0) => { c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W; x += 6) c.lineTo(x, y + Math.sin(x * f + ph) * amp + Math.sin(x * f * 2.7 + ph * 1.7) * amp * 0.3 * (1 + rough)); c.lineTo(W, H); c.closePath(); c.fillStyle = lin(y - amp, H, [[0, top], [1, bot]]); c.fill(); };
  const star4 = (x, y, s, col = '#fffbe0', a = 1) => { c.save(); c.globalAlpha = a; c.fillStyle = col; c.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? s * 0.22 : s, an = (i / 8) * TAU - Math.PI / 2; c.lineTo(x + Math.cos(an) * r, y + Math.sin(an) * r); } c.closePath(); c.fill(); c.restore(); };
  const sparkles = (n, seed, box, cols = ['#fffbe0', '#ffe27a', '#ffffff']) => { const r = R(seed); for (let i = 0; i < n; i++) star4(box[0] + r() * box[2], box[1] + r() * box[3], 3 + r() * 6, cols[i % cols.length], 0.65 + r() * 0.35); };
  const confetti = (n, seed, box = [0, 0, W, H * 0.7]) => { const r = R(seed), cols = ['#ff5a7a', '#ffd23f', '#3ec5ff', '#7be07b', '#b07cff', '#ff9a3c']; for (let i = 0; i < n; i++) { c.save(); c.translate(box[0] + r() * box[2], box[1] + r() * box[3]); c.rotate(r() * TAU); c.fillStyle = cols[i % cols.length]; c.globalAlpha = 0.9; if (i % 3) c.fillRect(-3, -1.6, 6, 3.2); else { c.beginPath(); c.arc(0, 0, 2.2, 0, TAU); c.fill(); } c.restore(); } };
  const snow = (n, seed, big = 1) => { const r = R(seed); c.save(); c.fillStyle = '#ffffff'; for (let i = 0; i < n; i++) { const s = (0.8 + r() * 2.2) * big; c.globalAlpha = 0.45 + r() * 0.5; c.beginPath(); c.arc(r() * W, r() * H, s, 0, TAU); c.fill(); } c.restore(); };
  const bokeh = (n, seed, cols) => { const r = R(seed); for (let i = 0; i < n; i++) glow(r() * W, r() * H * 0.75, 10 + r() * 22, cols[i % cols.length], 0.35 + r() * 0.3); };
  const vignette = (a = 0.35) => { c.save(); c.fillStyle = rad(W / 2, H * 0.55, H * 0.45, W * 0.62, [[0, 'rgba(0,0,0,0)'], [1, `rgba(20,8,30,${a})`]]); c.fillRect(0, 0, W, H); c.restore(); };
  const speed = (x, y, len, n, col = 'rgba(255,255,255,0.7)', dir = -1) => { c.save(); c.strokeStyle = col; c.lineCap = 'round'; for (let i = 0; i < n; i++) { c.lineWidth = 2.4 - i * 0.3; const yy = y + (i - (n - 1) / 2) * 9; c.beginPath(); c.moveTo(x, yy); c.lineTo(x + dir * len * (0.6 + 0.4 * ((i * 37) % 5) / 4), yy); c.stroke(); } c.restore(); };
  const shadow = (x, y, w, a = 0.25) => { c.save(); c.fillStyle = `rgba(30,20,10,${a})`; c.beginPath(); c.ellipse(x, y, w, w * 0.18, 0, 0, TAU); c.fill(); c.restore(); };
  const lights = (seed, y0 = 14) => { const r = R(seed), cols = ['#ff4a5a', '#ffd23f', '#4ad66d', '#4ab0ff', '#ff8af0']; c.save(); c.strokeStyle = '#2b4a2a'; c.lineWidth = 1.6; c.beginPath(); const pts = []; for (let x = -10; x <= W + 10; x += 4) { const y = y0 + Math.abs(Math.sin((x / W) * Math.PI * 3)) * 16; pts.push([x, y]); c.lineTo(x, y); } c.stroke(); for (let i = 0, k = 0; i < pts.length; i += 7, k++) { const [x, y] = pts[i]; glow(x, y + 5, 12, cols[k % 5], 0.55); c.fillStyle = cols[k % 5]; c.beginPath(); c.ellipse(x, y + 5, 3, 4.4, 0, 0, TAU); c.fill(); } c.restore(); };
  // the hen: her own animation, run for a moment off-card so the pose is mid-move, then drawn
  const hen = (skin, mood, x, y, h, face = 1, T = 1.15) => {
    A.henSkin(skin);
    const key = 'nc' + Math.random(), off = document.createElement('canvas').getContext('2d');
    for (let t = 0; t < T; t += 1 / 60) A.hen(off, mood, x, y, h, t, { key, face });
    A.hen(c, mood, x, y, h, T, { key, face, shadow: 0.22 });
    A.henSkin('classic');
  };
  const coin = (x, y, r, t = 0.4) => A.coin(c, x, y, r, t);
  const pile = (x, y, w, h, seed) => { const r = R(seed), rows = 6; for (let j = 0; j < rows; j++) { const k = 1 - j / rows, n = Math.round(4 + k * 8); for (let i = 0; i < n; i++) coin(x + (i - (n - 1) / 2) * (w * k / n) * 1.05 + (r() - 0.5) * 4, y - j * (h / rows) + (r() - 0.5) * 3, 9 + r() * 2.5, r() * 6); } };
  const egg = (key, x, y, h, rot = 0) => { c.save(); c.translate(x, y); c.rotate(rot); A.egg(c, key, 0, 0, h, 0.3); c.restore(); };
  const nest = (x, y, w, eggs = ['classic', 'classic', 'classic']) => {
    shadow(x, y + w * 0.12, w * 0.62, 0.28);
    eggs.forEach((k, i) => egg(k, x + (i - (eggs.length - 1) / 2) * w * 0.28, y - w * 0.12 - (i === 1 ? w * 0.06 : 0), w * 0.42, (i - 1) * 0.18));
    c.save(); c.fillStyle = lin(y - w * 0.12, y + w * 0.14, [[0, '#c98a45'], [1, '#7a4a1e']]); c.beginPath(); c.ellipse(x, y, w * 0.6, w * 0.17, 0, 0, Math.PI); c.lineTo(x - w * 0.6, y); c.closePath(); c.fill();
    c.strokeStyle = '#5a3412'; c.lineWidth = 1.6; c.beginPath(); c.ellipse(x, y, w * 0.6, w * 0.17, 0, 0, Math.PI); c.stroke();
    c.strokeStyle = 'rgba(255,220,150,0.55)'; c.lineWidth = 1.2; for (let i = 0; i < 9; i++) { const a = 0.15 + (i / 9) * 0.7 * Math.PI; c.beginPath(); c.moveTo(x + Math.cos(a) * w * 0.55, y + Math.sin(a) * w * 0.05); c.quadraticCurveTo(x + Math.cos(a + 0.2) * w * 0.4, y + Math.sin(a) * w * 0.16, x + Math.cos(a + 0.35) * w * 0.2, y + Math.sin(a + 0.2) * w * 0.15); c.stroke(); }
    c.fillStyle = '#e0a860'; c.beginPath(); c.ellipse(x, y, w * 0.6, w * 0.07, 0, 0, TAU); c.fill(); c.strokeStyle = '#5a3412'; c.stroke(); c.restore();
  };
  const wheel = (x, y, r, rot) => {
    const cols = ['#ff5a5a', '#ffd23f', '#4ad66d', '#3ea8ff', '#b07cff', '#ff9a3c', '#ff6fb5', '#2fd3c0'];
    glow(x, y, r * 1.8, 'rgba(255,240,170,0.9)', 0.7);
    c.save(); c.translate(x, y + r * 0.06); c.fillStyle = 'rgba(40,20,5,0.3)'; c.beginPath(); c.arc(0, 0, r * 1.08, 0, TAU); c.fill(); c.restore();
    c.save(); c.translate(x, y); c.rotate(rot);
    for (let i = 0; i < 8; i++) { c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, r, (i / 8) * TAU, ((i + 1) / 8) * TAU); c.closePath(); c.fillStyle = cols[i]; c.fill(); }
    c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 2; for (let i = 0; i < 8; i++) { c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos((i / 8) * TAU) * r, Math.sin((i / 8) * TAU) * r); c.stroke(); }
    for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * TAU; if (i % 2) coin(Math.cos(a) * r * 0.64, Math.sin(a) * r * 0.64, r * 0.12, i); else star4(Math.cos(a) * r * 0.64, Math.sin(a) * r * 0.64, r * 0.14, '#ffffff'); }
    c.restore();
    c.save(); c.lineWidth = r * 0.12; c.strokeStyle = lin(y - r, y + r, [[0, '#ffe680'], [0.5, '#e0a020'], [1, '#a86a08']]); c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke();
    for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; c.fillStyle = i % 2 ? '#fff6c8' : '#ffd23f'; c.beginPath(); c.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.035, 0, TAU); c.fill(); }
    c.fillStyle = rad(x - r * 0.05, y - r * 0.05, 0, r * 0.2, [[0, '#fff6c8'], [1, '#d08a10']]); c.beginPath(); c.arc(x, y, r * 0.17, 0, TAU); c.fill(); c.strokeStyle = '#8a5a06'; c.lineWidth = 2; c.stroke();
    c.fillStyle = '#ff3b4a'; c.strokeStyle = '#7a0f18'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y - r * 0.82); c.lineTo(x - r * 0.15, y - r * 1.2); c.lineTo(x + r * 0.15, y - r * 1.2); c.closePath(); c.fill(); c.stroke();
    c.restore();
  };
  const flames = (x, y, w, h, seed) => { const r = R(seed); c.save(); for (let k = 0; k < 3; k++) { const s = 1 - k * 0.28, col = ['#ff5a1a', '#ffa21a', '#ffe36a'][k]; c.fillStyle = col; c.globalAlpha = 0.92; c.beginPath(); c.moveTo(x - w * s, y); for (let i = 0; i <= 10; i++) { const xx = x - w * s + (i / 10) * 2 * w * s, tall = h * s * (0.55 + 0.45 * Math.sin((i / 10) * Math.PI)) * (0.7 + r() * 0.5); c.quadraticCurveTo(xx - w * s * 0.05, y - tall * 0.6, xx, y - tall); c.quadraticCurveTo(xx + w * s * 0.05, y - tall * 0.5, xx + w * s * 0.1, y - tall * 0.2); } c.lineTo(x + w * s, y); c.closePath(); c.fill(); } c.restore(); };
  const ember = (n, seed, box) => { const r = R(seed); for (let i = 0; i < n; i++) glow(box[0] + r() * box[2], box[1] + r() * box[3], 3 + r() * 4, i % 2 ? '#ffd23f' : '#ff7a2a', 0.9); };
  const stage = (top, bot, beams = '#fff1c4') => { sky([[0, top], [1, bot]]); for (const [x, a] of [[W * 0.2, 0.35], [W * 0.5, 0.5], [W * 0.8, 0.35]]) { c.save(); c.globalAlpha = a * 0.55; c.fillStyle = lin(0, H, [[0, beams], [1, 'rgba(255,255,255,0)']]); c.beginPath(); c.moveTo(x - 12, 0); c.lineTo(x + 12, 0); c.lineTo(W / 2 + (x - W / 2) * 0.25 + 70, H * 0.86); c.lineTo(W / 2 + (x - W / 2) * 0.25 - 70, H * 0.86); c.closePath(); c.fill(); c.restore(); } };
  const floor = (y, top, bot) => { c.fillStyle = lin(y, H, [[0, top], [1, bot]]); c.beginPath(); c.ellipse(W / 2, y + 40, W * 0.75, 52, 0, Math.PI, TAU); c.lineTo(W, H); c.lineTo(0, H); c.closePath(); c.fill(); };
  const meadow = (snowy) => { if (snowy) { hill(150, 10, 0.011, 1.2, '#dbe9f7', '#b9cfe6'); hill(178, 8, 0.016, 3.1, '#f4f9ff', '#d6e5f4'); } else { hill(150, 10, 0.011, 1.2, '#8cc85a', '#5d9c3a'); hill(178, 8, 0.016, 3.1, '#a6d86a', '#6fae44'); } };
  const pine = (x, y, s, snowy) => { c.save(); c.fillStyle = '#6a4321'; c.fillRect(x - s * 0.08, y - s * 0.25, s * 0.16, s * 0.25); for (let k = 0; k < 3; k++) { const yy = y - s * 0.2 - k * s * 0.3, ww = s * (0.5 - k * 0.12); c.fillStyle = k % 2 ? '#2f7a45' : '#276a3c'; c.beginPath(); c.moveTo(x - ww, yy); c.lineTo(x, yy - s * 0.48); c.lineTo(x + ww, yy); c.closePath(); c.fill(); if (snowy) { c.fillStyle = '#f4f9ff'; c.beginPath(); c.moveTo(x - ww * 0.55, yy - s * 0.2); c.lineTo(x, yy - s * 0.48); c.lineTo(x + ww * 0.55, yy - s * 0.2); c.quadraticCurveTo(x, yy - s * 0.12, x - ww * 0.55, yy - s * 0.2); c.fill(); } } c.restore(); };

  // ---- the backdrops by time of day
  const dawn = (snowy) => { sky(snowy ? [[0, '#7fa6d8'], [0.55, '#f6c7b4'], [1, '#ffe3b0']] : [[0, '#6fb5ef'], [0.55, '#ffd7a0'], [1, '#ffeec8']]); glow(W * 0.5, H * 0.62, 200, 'rgba(255,214,120,0.95)'); rays(W * 0.5, H * 0.66, 18, 320, 'rgba(255,240,190,0.9)', 0.35, 0.1); cloud(70, 48, 22, 0.85); cloud(410, 36, 18, 0.8); meadow(snowy); if (snowy) snow(70, 7); };
  const noon = (snowy) => { sky(snowy ? [[0, '#5d97d6'], [1, '#d4e8fb']] : [[0, '#46a2f0'], [1, '#bfe6ff']]); glow(W * 0.82, 30, 90, 'rgba(255,250,210,0.95)'); cloud(90, 44, 20); cloud(300, 30, 15, 0.85); meadow(snowy); if (snowy) snow(60, 9); };
  const dusk = (snowy) => { sky([[0, '#3b2a6e'], [0.5, '#c4567a'], [1, '#ffb070']]); glow(W * 0.5, H * 0.7, 210, 'rgba(255,150,90,0.8)'); cloud(80, 50, 20, 0.35, '#ffd0e0'); cloud(400, 40, 18, 0.3, '#ffd0e0'); if (snowy) { hill(150, 10, 0.011, 1.2, '#c9b6d8', '#9b86b9'); hill(178, 8, 0.016, 3.1, '#e8dcf2', '#c2b2dc'); snow(60, 11); } else { hill(150, 10, 0.011, 1.2, '#5a7a3a', '#3e5a28'); hill(178, 8, 0.016, 3.1, '#6f9446', '#4c6e30'); } };
  const night = () => { sky([[0, '#0e1a44'], [0.6, '#2b3f86'], [1, '#5a74b8']]); const r = R(4); for (let i = 0; i < 40; i++) star4(r() * W, r() * H * 0.5, 1.4 + r() * 2.2, '#ffffff', 0.5 + r() * 0.5); glow(W * 0.86, 36, 40, 'rgba(255,250,220,0.9)'); c.fillStyle = '#fffbe8'; c.beginPath(); c.arc(W * 0.86, 36, 13, 0, TAU); c.fill(); hill(150, 10, 0.011, 1.2, '#b8c9e8', '#8ea6d0'); hill(178, 8, 0.016, 3.1, '#eef4ff', '#c6d6ee'); };

  const VIL = { snake: 'boss:snake', raccoon: 'boss:raccoon', weasel: 'boss:weasel', frog: 'frog', monkey: 'monkey', octopus: 'octopus', penguin: 'penguin', salamander: 'boss:salamander', gator: 'boss:gator', crab: 'boss:kingcrab', eagle: 'boss:eagle' };
  const CARDS = {
    // mornings: the chest of the day, the spin
    chest: (x) => { dawn(x); A.chest(c, W * 0.56, 150, 120, 1.6, 'open', 0); glow(W * 0.56, 120, 90, 'rgba(255,240,160,0.85)', 0.75); rays(W * 0.56, 120, 14, 140, 'rgba(255,250,200,0.9)', 0.3, 0.2); sparkles(12, 3, [W * 0.4, 50, W * 0.34, 90]); coin(W * 0.48, 78, 11, 1); coin(W * 0.66, 70, 10, 2); coin(W * 0.6, 54, 9, 3); hen('classic', 'happy', W * 0.3, 150, 86, 1); },
    spin: (x) => { (x ? dawn : noon)(x); wheel(W * 0.55, 112, 74, 0.35); speed(W * 0.55 + 92, 70, 34, 3, 'rgba(255,255,255,0.8)', 1); hen('classic', 'happy', W * 0.26, 166, 82, 1); sparkles(10, 5, [W * 0.35, 20, W * 0.5, 120]); },
    coins: (x) => { (x ? dawn : noon)(x); rays(W * 0.5, 120, 16, 300, 'rgba(255,240,170,0.9)', 0.3); glow(W * 0.5, 140, 120, 'rgba(255,230,120,0.8)', 0.6); pile(W * 0.5, 196, 210, 62, 2); hen('classic', 'dance', W * 0.5, 112, 78, 1); const r = R(6); for (let i = 0; i < 9; i++) { const xx = W * (0.15 + r() * 0.7), yy = 20 + r() * 70; coin(xx, yy, 7 + r() * 5, i); } sparkles(10, 8, [40, 20, W - 80, 120]); },
    gift: (x) => { (x ? dawn : noon)(x); glow(W * 0.58, 130, 110, 'rgba(255,220,150,0.9)', 0.7); rays(W * 0.58, 130, 16, 200, 'rgba(255,240,200,0.9)', 0.28); A.gift(c, W * 0.6, 150, 92, 0.3); confetti(30, 12); hen('classic', 'happy', W * 0.33, 160, 84, 1); },
    // midday: the next level
    level: (x) => { noon(x); c.save(); c.strokeStyle = x ? '#f8fbff' : '#e9d29a'; c.lineWidth = 22; c.lineCap = 'round'; c.beginPath(); c.moveTo(-10, 214); c.bezierCurveTo(140, 200, 200, 160, 330, 168); c.bezierCurveTo(400, 172, 440, 150, 500, 140); c.stroke(); c.strokeStyle = x ? 'rgba(160,180,210,0.5)' : 'rgba(150,110,50,0.35)'; c.lineWidth = 2; c.stroke(); c.restore();
      nest(W * 0.62, 172, 70); hen('classic', 'happy', W * 0.36, 176, 80, 1); speed(W * 0.36 - 40, 150, 40, 3, 'rgba(255,255,255,0.75)'); egg('classic', W * 0.2, 196, 26, -0.4); speed(W * 0.2 - 16, 192, 26, 2, 'rgba(255,255,255,0.7)'); sparkles(6, 21, [W * 0.5, 40, W * 0.3, 70]); },
    flame: () => { dusk(); glow(W * 0.5, 150, 150, 'rgba(255,140,40,0.85)', 0.8); flames(W * 0.5, 196, 90, 120, 3); hen('classic', 'dance', W * 0.5, 160, 84, 1); ember(18, 4, [W * 0.25, 30, W * 0.5, 130]); },
    // evenings: co-op, Christmas, the looks
    coop: () => { c.fillStyle = lin(0, H, [[0, '#ff6f8f'], [1, '#ffb27a']]); c.fillRect(0, 0, W / 2, H); c.fillStyle = lin(0, H, [[0, '#6a3aa8'], [1, '#b46ad8']]); c.fillRect(W / 2, 0, W / 2, H); rays(W / 2, H / 2, 16, 300, 'rgba(255,255,255,0.9)', 0.18); floor(170, '#ffe6c4', '#e9b98a');
      hen('classic', 'happy', W * 0.3, 178, 86, 1); hen('santa', 'happy', W * 0.7, 178, 86, -1);
      const cx = W / 2, cy = 70; glow(cx, cy, 60, 'rgba(255,255,255,0.9)', 0.7); c.fillStyle = '#fffaf0'; c.strokeStyle = '#4a2a6a'; c.lineWidth = 4; c.beginPath(); c.arc(cx, cy, 28, 0, TAU); c.fill(); c.stroke(); c.strokeStyle = '#ff5a7a'; c.lineWidth = 6; c.beginPath(); c.arc(cx, cy, 20, -Math.PI / 2, Math.PI * 0.85); c.stroke(); c.strokeStyle = '#4a2a6a'; c.lineWidth = 3; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx, cy - 14); c.moveTo(cx, cy); c.lineTo(cx + 10, cy + 4); c.stroke(); c.fillStyle = '#ffd23f'; c.fillRect(cx - 6, cy - 38, 12, 8);
      confetti(36, 31); sparkles(8, 32, [40, 20, W - 80, 100]); },
    xmas: () => { night(); lights(5); for (const [px, s] of [[50, 80], [110, 60], [400, 72], [455, 92]]) pine(px, 190, s, true); A.gift(c, W * 0.7, 180, 46, 0); A.gift(c, W * 0.78, 192, 34, 0); hen('santa', 'dance', W * 0.47, 168, 88, 1); snow(110, 13, 1.1); },
    fresh: () => { sky([[0, '#5a3aa8'], [1, '#ffcf6a']]); rays(W / 2, 130, 20, 320, 'rgba(255,240,180,0.95)', 0.35, 0.1); glow(W / 2, 130, 140, 'rgba(255,220,120,0.95)', 0.8); A.nest(c, W / 2, 140, 64, 0.4, true); confetti(50, 41); sparkles(14, 42, [30, 20, W - 60, 160]); },
    chick: () => { noon(); glow(W / 2, 150, 140, 'rgba(255,250,200,0.8)', 0.6); ['glow', 'dash', 'swoop', 'bulk', 'pick'].forEach((k, i) => { const x = W * (0.2 + i * 0.15), y = 176 - (i % 2) * 10; shadow(x, y + 18, 18); __egg.chickArt.drawKindChick(c, k, x, y, 34, 0.4 + i * 0.2); }); sparkles(10, 51, [40, 30, W - 80, 90]); },
    map: () => { dawn(); c.save(); c.globalAlpha = 0.9; c.fillStyle = lin(40, 150, [[0, '#ffe6a0'], [1, '#c9a060']]); c.beginPath(); c.moveTo(W * 0.62, 150); c.lineTo(W * 0.62, 78); c.arc(W * 0.7, 78, W * 0.08, Math.PI, 0); c.lineTo(W * 0.78, 150); c.lineTo(W * 0.74, 150); c.lineTo(W * 0.74, 82); c.arc(W * 0.7, 82, W * 0.04, 0, Math.PI, true); c.lineTo(W * 0.66, 150); c.closePath(); c.fill(); c.strokeStyle = '#6a4a12'; c.lineWidth = 2.5; c.stroke(); c.restore(); glow(W * 0.7, 120, 60, 'rgba(255,255,220,1)', 0.9); rays(W * 0.7, 118, 12, 120, 'rgba(255,255,230,0.9)', 0.4);
      c.save(); c.strokeStyle = '#e9d29a'; c.lineWidth = 18; c.lineCap = 'round'; c.beginPath(); c.moveTo(60, 236); c.quadraticCurveTo(250, 200, W * 0.7, 150); c.stroke(); c.restore(); hen('classic', 'happy', W * 0.32, 196, 78, 1); sparkles(10, 61, [W * 0.55, 40, W * 0.3, 90]); },
    eggs: () => { stage('#3a1f6e', '#8a4ad0'); floor(176, '#f0d0ff', '#c89ae8'); bokeh(10, 71, ['rgba(255,200,255,0.8)', 'rgba(255,240,180,0.8)']); const ks = ['bauble', 'galaxy', 'golden', 'lava', 'candy']; ks.forEach((k, i) => egg(k, W * (0.26 + i * 0.12), 150 - Math.abs(i - 2) * -8 - (i === 2 ? 14 : 0), i === 2 ? 74 : 58, (i - 2) * 0.12)); sparkles(14, 72, [40, 20, W - 80, 120]); },
    hen: () => { dawn(); nest(W * 0.62, 186, 72); hen('classic', 'happy', W * 0.42, 176, 88, 1); sparkles(6, 81, [W * 0.3, 40, W * 0.4, 60]); },
  };
  for (const [k, v] of Object.entries(VIL)) CARDS['boss_' + k] = () => { dusk(); glow(W * 0.36, 120, 160, 'rgba(255,80,60,0.55)', 0.7); c.save(); c.beginPath(); c.arc(W * 0.37, 112, 92, 0, TAU); c.clip(); c.fillStyle = rad(W * 0.37, 112, 0, 92, [[0, 'rgba(255,210,170,0.55)'], [1, 'rgba(120,30,60,0.15)']]); c.fillRect(0, 0, W, H); A.villain(c, v, W * 0.37, 112, 184, 0.6); c.restore(); c.save(); c.strokeStyle = 'rgba(255,230,200,0.85)'; c.lineWidth = 4; c.beginPath(); c.arc(W * 0.37, 112, 92, 0, TAU); c.stroke(); c.restore(); nest(W * 0.885, 206, 64); hen('classic', 'worried', W * 0.68, 170, 92, -1); c.save(); c.fillStyle = '#ffe36a'; c.strokeStyle = '#7a2a0a'; c.lineWidth = 3; c.font = '900 34px sans-serif'; c.textAlign = 'center'; c.strokeText('!', W * 0.8, 92); c.fillText('!', W * 0.8, 92); c.restore(); };
  for (const id of __egg.HEN_SKIN_ORDER.filter((k) => k !== 'classic')) {
    const xm = ['santa', 'snowy', 'elf', 'reindeer', 'cocoa'].includes(id);
    CARDS['look_' + id] = () => { if (xm) { night(); lights(id.length * 3); snow(90, id.length, 1); } else stage('#2a1a5e', '#7a3ac0'); floor(178, xm ? '#f4f9ff' : '#ffe0f4', xm ? '#c6d6ee' : '#d49ae8'); if (!xm) bokeh(12, id.length, ['rgba(255,200,255,0.8)', 'rgba(255,240,180,0.8)', 'rgba(160,220,255,0.7)']); glow(W / 2, 150, 120, 'rgba(255,245,210,0.9)', 0.6); hen(id, 'dance', W / 2, 176, 108, 1); const r = R(id.length * 7); if (!xm) for (let i = 0; i < 5; i++) coin(W * (0.18 + r() * 0.64), 36 + r() * 60, 7 + r() * 4, i); sparkles(14, id.length * 5, [40, 20, W - 80, 130]); };
  }
  for (const k of ['chest', 'gift', 'coins', 'level', 'spin']) CARDS[k + '_x'] = () => CARDS[k](true);
  window.__cards = Object.keys(CARDS);
  window.__draw = (k) => { c.setTransform(2, 0, 0, 2, 0, 0); c.clearRect(0, 0, W, H); c.save(); try { CARDS[k](); } finally { c.restore(); } vignette(0.28); return cv.toDataURL('image/jpeg', 0.84); };
}

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 480, height: 240 }, deviceScaleFactor: 2 });
  p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.goto(`http://localhost:${srv.address().port}/`);
  await p.waitForFunction(() => window.__egg && __egg.noteArt, null, { timeout: 60000 });
  await p.waitForTimeout(300);
  await p.evaluate(painter);
  const keys = (await p.evaluate(() => window.__cards)).filter((k) => !ONLY_OK || true);
  const list = ONLY ? keys.filter((k) => ONLY.includes(k)) : keys;
  const shots = [];
  for (const k of list) {
    const url = await p.evaluate((k) => window.__draw(k), k);
    const f = path.join(OUT, `note_${k}.jpg`);
    fs.writeFileSync(f, Buffer.from(url.split(',')[1], 'base64'));
    shots.push({ k, url });
  }
  console.log(`${list.length} cards -> ${OUT}`);
  if (SHEET) { // a contact sheet, three across, each card named
    const cols = 3, w = 480, h = 240, gap = 14, lab = 22;
    await p.setViewportSize({ width: cols * (w + gap) + gap, height: Math.ceil(shots.length / cols) * (h + gap + lab) + gap });
    await p.setContent(`<body style="margin:0;background:#241a33;font:600 14px sans-serif;color:#f3e9ff"><div style="display:grid;grid-template-columns:repeat(${cols},${w}px);gap:${gap}px;padding:${gap}px">${shots.map((s) => `<div><img src="${s.url}" style="width:${w}px;height:${h}px;border-radius:12px;display:block"><div style="height:${lab}px;line-height:${lab}px">${s.k}</div></div>`).join('')}</div></body>`);
    await p.screenshot({ path: SHEET, fullPage: true, type: 'jpeg', quality: 80 });
  }
  await b.close(); srv.close();
})();
const ONLY_OK = true;
