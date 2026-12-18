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
  ctx.lineWidth = Math.max(1.5, h * (o.bold ? 0.1 : 0.05)); // (bold: the title's egg friends match its letters' thick outline)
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
// puffy letters: a soft top light and a bottom shade inside each letter, a round shine, a thick soft outline, a drop edge
export const LOOKS = {};
// 07:40 (mykee: "scratch that, it's hard to read and doesn't go with the game, I just want something cool and funny"):
// round 3 keeps every letter a plain, readable letter in the game's own round font (Fredoka) and its gold, and puts
// the fun AROUND the letters: a chick hatching on top, an eggshell hat, yolk dripping, egg friends peeking out.
const GOLD = ['#fff3a0', '#f58e14', '#9a4a0a', '#3a1a06'], RUBY = ['#ff6a6a', '#c8102e', '#6a0a14', '#3a0610'];
// 08:15 (mykee: "reuse the colors we used for the sunrise ... from the yellow goldish to ruby, orangish"; "not too dark on
// the ruby"): the money pages' sunrise (main.js PAY_SKY, its ruby end and its gold end), its two lightest stops for the
// face and the next for the drop edge; the outline a warm dark of the same hue
const SUN_RUBY = ['#ff6f8e', '#e0264e', '#9c0a2c', '#4a0418'], SUN_GOLD = ['#ffe39a', '#f7a92e', '#c8620a', '#5e2204'];
const SUBW = [['#ff8ab0', '#e8206a', '#7a0a34', '#3a0614'], ['#ffc04a', '#f26a0a', '#8a3a04', '#3a1404'], ['#a6f25a', '#36b41e', '#16600a', '#0a2a04'], ['#ff7a6a', '#e0203a', '#8a0a1e', '#3a0610']];
Object.assign(LOOKS, { // (12-18 08:13 his pick: B, duo; golden and arch kept as alternates in the game's own font)
  golden: { font: TF('Fredoka'), wt: 600, base: 0.5, egg: false, sp: 0.03, lead: 0.98, jig: 0, pal: () => GOLD, subW: SUBW, subFont: TF('Fredoka'), subWt: 600, chick: true, shell: true, drip: true, runner: true, spark: true },
  arch: { font: TF('Fredoka'), wt: 600, base: 0.5, egg: false, sp: 0.03, one: true, arch: 0.42, jig: 0, pal: () => GOLD, subW: SUBW, subFont: TF('Fredoka'), subWt: 600, peek: true, chick: true, runner: true, spark: true },
  duo: { font: TF('Fredoka'), wt: 600, base: 0.5, egg: false, sp: 0.03, lead: 0.98, jig: 0, pal: (i, li) => (li ? SUN_GOLD : SUN_RUBY), subW: [SUN_RUBY, SUN_GOLD], subFont: TF('Fredoka'), subWt: 600, chick: true, peek: true, drip: true, shell: true, runner: true, spark: true, snow: true },
});
export const LOGO_LOOK = 'duo';
const lookNow = (o = {}) => LOOKS[(typeof window !== 'undefined' && window.__logoLook) || o.look || LOGO_LOOK] || LOOKS.duo;
export const logoLead = (o) => lookNow(o).lead || LOGO_LEAD; // the line spacing of the look in use
export const logoRows = (text, o) => (lookNow(o).one ? 1 : logoLines(text).length); // lines the look draws (the arch: one)
export const logoDrip = (o) => (lookNow(o).drip ? 0.14 : 0); // room under the title for the yolk drips, in sizes
const SPR = new Map(); // sprite cache: look, letter, colours, size in device px
function sprite(key, w, h, paint) {
  let c = SPR.get(key); if (c) return c;
  if (SPR.size > 320) SPR.clear();
  c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); paint(c.getContext('2d'), c.width, c.height); SPR.set(key, c); return c;
}
// one puffy letter: drop edge, soft outline, (an egg-white band for the yolk look), the face, a top light, a bottom shade, a shine
// 08:29 (mykee: the snow and the drips looked "put on top" of the letters: "integrate proper snow melt ... proper melting,
// not just adding on top"): both are now made OUT of the letter. The glyph is scanned column by column for its real top
// and bottom edge; the snow is a pile that follows the letter's own top (one outline round letter and snow) and turns
// into the letter's face along a wavy melt line, with tongues of melt running down INTO the letter; the yolk melt grows
// out of the letter's lowest edge (flared where it leaves the letter, the letter's own gradient running into it). Both
// creep on a slow clock (fr: one of MELT_FR frames, each painted once and kept), and at the end of a round the drop at
// the tip lets go (meltDrop) and the melt starts over short.
export const MELT_FR = 24;
const PROF = new Map();
function profile(ch, F, w, h, x, y) { // each column's first and last inked row (-1: empty)
  const key = `${ch}|${F}|${w}|${h}`; if (PROF.has(key)) return PROF.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const q = c.getContext('2d', { willReadFrequently: true });
  q.font = F; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText(ch, x, y);
  const d = q.getImageData(0, 0, w, h).data, top = new Int16Array(w).fill(-1), bot = new Int16Array(w).fill(-1), run = new Int16Array(w).fill(-1);
  for (let cx = 0; cx < w; cx++) for (let cy = 0; cy < h; cy++) if (d[(cy * w + cx) * 4 + 3] > 128) { if (top[cx] < 0) top[cx] = cy; bot[cx] = cy; if (run[cx] === cy - 1 || run[cx] < 0) run[cx] = cy; }
  const r = { top, bot, run }; PROF.set(key, r); return r; // run: the last row of the first stretch of ink down from the top
}
const mixC = (a, b, t) => { const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), A = p(a), B = p(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const hsh = (a) => { const v = Math.sin(a * 127.1 + 31.7) * 43758.5453; return v - Math.floor(v); };
function letterSprite(ch, font, wt, P, z, white, melt, snow, fr = 0) {
  const W = Math.ceil(z * 1.6), H = Math.ceil(z * (melt ? 2.1 : 1.8));
  return sprite(`L|${ch}|${font}|${wt}|${P.join()}|${Math.round(z)}|${white ? 1 : 0}|${melt ? 1 : 0}|${snow ? 1 : 0}|${fr}`, W, H, (c, w, h) => {
    const x = w / 2, y = z * 0.83, F = `${wt} ${z}px ${font}`, ol = z * (white ? 0.3 : 0.17), k = fr / MELT_FR;
    const pr = (melt || snow) ? profile(ch, F, w, h, x, y) : null;
    const cols = pr ? [...pr.top.keys()].filter((q) => pr.top[q] >= 0) : [], x0 = cols[0], x1 = cols[cols.length - 1];
    // the yolk melt (08:46): drips where the letter reaches lowest, the letter's own bottom sagging into a neck, a stem
    // that thins, and a round swollen bead at the end (how honey hangs), one longer than the other, inside the outline
    let M = null; const tips = [];
    if (melt && cols.length) {
      const low = Math.max(...cols.map((q) => pr.bot[q])), cand = cols.filter((q) => pr.bot[q] >= low - z * 0.04 && q > x0 + z * 0.06 && q < x1 - z * 0.06);
      const picks = []; for (const q of cand) if (!picks.length || q - picks[picks.length - 1] > z * 0.22) picks.push(q);
      const use = picks.length > 2 ? [picks[0], picks[picks.length - 1]] : picks;
      M = new Path2D();
      use.forEach((dx, n) => {
        const b = pr.bot[dx], seed = hsh(ch.charCodeAt(0) + n * 7.3), grow = (k + seed) % 1, len = z * ((n ? 0.08 : 0.13) + 0.05 * seed + 0.2 * grow), nw = z * (0.11 + 0.03 * seed), sw = z * 0.038, br = z * (0.05 + 0.018 * grow);
        let qL = dx, qR = dx; while (qL > x0 && pr.bot[qL - 1] >= b - z * 0.1) qL--; while (qR < x1 && pr.bot[qR + 1] >= b - z * 0.1) qR++;
        const nl = Math.max(sw * 1.4, Math.min(nw * 1.7, dx - qL)), nr = Math.max(sw * 1.4, Math.min(nw * 1.7, qR - dx)); // the neck never wider than the stroke it leaves
        M.moveTo(dx - nl, b - z * 0.07);
        M.bezierCurveTo(dx - nl * 0.6, b - z * 0.02, dx - sw * 1.3, b + z * 0.01, dx - sw, b + len * 0.5);
        M.lineTo(dx - sw, b + len); M.lineTo(dx + sw, b + len);
        M.lineTo(dx + sw, b + len * 0.5);
        M.bezierCurveTo(dx + sw * 1.3, b + z * 0.01, dx + nr * 0.6, b - z * 0.02, dx + nr, b - z * 0.07);
        M.closePath(); M.moveTo(dx + br, b + len + br * 0.6); M.arc(dx, b + len + br * 0.6, br, 0, TAU);
        tips.push([dx - x, b + len + br * 1.6 - y]);
      });
    }
    // the snow (08:46 round 3): it settles only where the sky reaches it and the ledge is flat enough to hold it (each
    // column's topmost ink: deep on flat tops, thinning to nothing down a slope), heaped a little above the letter inside
    // the same outline. And it melts: an icing drip runs down the letter's longest strokes, swells, and a drop slides off.
    let Sh = null; const thick = new Float32Array(w), sDrips = [];
    if (snow && cols.length) {
      const d = Math.max(1, Math.round(z * 0.035)), CAP = z * 0.15, raw = new Float32Array(w), sm = Math.max(1, Math.round(z * 0.035)), tMin = Math.min(...cols.map((q) => pr.top[q]));
      for (const q of cols) { const qa = Math.max(x0, q - d), qb = Math.min(x1, q + d), a = pr.top[qa], b = pr.top[qb]; const sl = a < 0 || b < 0 ? 9 : Math.abs(b - a) / Math.max(1, qb - qa); raw[q] = pr.top[q] - tMin > z * 0.22 ? 0 : CAP * Math.max(0, Math.min(1, 1.45 - sl * 1.4)); } // (none down in a deep valley, like the Y's fork)
      for (const q of cols) { let s = 0, n = 0; for (let e = -sm; e <= sm; e++) { const qq = q + e; if (qq >= x0 && qq <= x1 && pr.top[qq] >= 0) { s += raw[qq]; n++; } } thick[q] = n ? s / n : 0; }
      Sh = new Path2D(); // the heap above the letter: one shape per stretch of ledge that holds snow
      const segs = []; let cur = null;
      for (let q = x0; q <= x1; q++) { if (pr.top[q] >= 0 && thick[q] > z * 0.012) { if (!cur) segs.push(cur = []); cur.push(q); } else cur = null; }
      for (let m = segs.length - 1; m >= 0; m--) if (segs[m].length < z * 0.08) { for (const q of segs[m]) thick[q] = 0; segs.splice(m, 1); } // (no slivers)
      // the heap is soft and round: a dome over each stretch of ledge, made of even scallops (one per ~0.2 of a letter)
      const hp = new Float32Array(w);
      for (const sg of segs) {
        const n = sg.length, mx = Math.max(...sg.map((q) => thick[q])), nb = Math.max(1, Math.round(n / (z * 0.2)));
        sg.forEach((q, m) => { const p = (m + 0.5) / n, env = Math.sqrt(Math.max(0, 1 - (2 * p - 1) ** 2)), u = (p * nb) % 1, bump = Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2)); hp[q] = mx * env ** 0.6 * (0.3 + 0.32 * bump); });
      }
      const heap = (q) => hp[q];
      for (const sg of segs) { Sh.moveTo(sg[0], pr.top[sg[0]] + 2); for (const q of sg) Sh.lineTo(q, pr.top[q] - heap(q)); Sh.lineTo(sg[sg.length - 1], pr.top[sg[sg.length - 1]] + thick[sg[sg.length - 1]] * 0.5); for (let m = sg.length - 1; m >= 0; m--) Sh.lineTo(sg[m], pr.top[sg[m]] + thick[sg[m]] * 0.5); Sh.closePath(); }
      Sh.__segs = segs; Sh.__heap = heap;
      // the melt: at most two drips, on the deepest snow over the longest strokes, never side by side
      const cand = cols.filter((q) => thick[q] > CAP * 0.8 && pr.run[q] - pr.top[q] > z * 0.32).sort((a, b) => (pr.run[b] - pr.top[b]) - (pr.run[a] - pr.top[a]) || a - b);
      const pk = []; for (const q of cand) if (pk.every((p) => Math.abs(p - q) > z * 0.28)) { pk.push(q); if (pk.length === 2) break; }
      pk.forEach((dx, n) => {
        const seed = hsh(ch.charCodeAt(0) * 1.7 + n * 3.1), p = (k + seed) % 1, base = pr.top[dx] + thick[dx] * 0.9, room = pr.run[dx] - base - z * 0.07, full = Math.min(z * 0.3, room);
        if (full < z * 0.06) return;
        const grow = Math.min(1, p / 0.78), len = full * (0.22 + 0.78 * grow), drop = p > 0.78 ? (p - 0.78) / 0.22 : -1;
        sDrips.push({ dx, base, len: drop >= 0 ? full * 0.22 + full * 0.4 * (1 - drop) : len, r: z * (0.04 + 0.02 * grow), drop, dropY: base + full + drop * (room - full + z * 0.05) });
      });
    }
    const U = M || Sh; // the extra shape that joins the letter: one outline, one fill
    const T = (q, dy, fill) => { q.save(); q.translate(0, dy); if (fill) { q.fillText(ch, x, y); if (U) q.fill(U); } else { q.strokeText(ch, x, y); if (U) q.stroke(U); } q.restore(); };
    c.font = F; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineCap = 'round';
    c.lineWidth = ol; c.strokeStyle = P[3]; c.fillStyle = P[3];
    T(c, z * 0.09); T(c, z * 0.09, true); // the drop edge: the outline's colour, lower
    c.strokeStyle = P[2]; T(c, z * 0.06); // ...its lit side
    c.strokeStyle = P[3]; T(c, 0);
    if (white) { c.lineWidth = ol * 0.62; const gw = c.createLinearGradient(0, y - z * 0.5, 0, y + z * 0.5); gw.addColorStop(0, '#ffffff'); gw.addColorStop(1, '#e6ecf4'); c.strokeStyle = gw; T(c, 0); }
    // the face: ONE colour running light to deep (08:46: no pale second layer, no cream band, no shine spots)
    const face = document.createElement('canvas'); face.width = w; face.height = h; const f = face.getContext('2d');
    f.font = F; f.textAlign = 'center'; f.textBaseline = 'middle';
    const g = f.createLinearGradient(0, y - z * 0.42, 0, y + z * 0.42 + (M ? z * 0.4 : 0)); g.addColorStop(0, mixC(P[0], P[1], 0.45)); g.addColorStop(M ? 0.68 : 1, P[1]); if (M) g.addColorStop(1, P[2]); f.fillStyle = g; T(f, 0, true);
    if (Sh) { // the snow itself, laid into the face: heap + layer down to a lumpy lower edge, the melt drips and drop
      const sc = document.createElement('canvas'); sc.width = w; sc.height = h; const q = sc.getContext('2d');
      q.fillStyle = '#ffffff';
      for (const sg of Sh.__segs) { q.beginPath(); q.moveTo(sg[0], pr.top[sg[0]] - Sh.__heap(sg[0]) - 3); for (const cq of sg) q.lineTo(cq, pr.top[cq] - Sh.__heap(cq) - 3); for (let m = sg.length - 1; m >= 0; m--) { const cq = sg[m]; q.lineTo(cq, pr.top[cq] + thick[cq] * (0.85 + 0.2 * Math.sin(cq / z * 31 + ch.charCodeAt(0) * 2))); } q.closePath(); q.fill(); }
      for (const D of sDrips) {
        const sw = z * 0.03; q.beginPath(); q.moveTo(D.dx - sw * 2.6, D.base - z * 0.03); q.bezierCurveTo(D.dx - sw * 1.2, D.base, D.dx - sw, D.base + z * 0.01, D.dx - sw, D.base + D.len * 0.5);
        q.lineTo(D.dx - sw, D.base + D.len); q.lineTo(D.dx + sw, D.base + D.len); q.lineTo(D.dx + sw, D.base + D.len * 0.5);
        q.bezierCurveTo(D.dx + sw, D.base + z * 0.01, D.dx + sw * 1.2, D.base, D.dx + sw * 2.6, D.base - z * 0.03); q.closePath(); q.fill();
        q.beginPath(); q.arc(D.dx, D.base + D.len + D.r * 0.4, D.r, 0, TAU); q.fill();
        if (D.drop >= 0) { q.save(); q.globalAlpha = 1 - D.drop * 0.7; q.beginPath(); q.ellipse(D.dx, D.dropY, z * 0.038, z * 0.05, 0, 0, TAU); q.fill(); q.restore(); }
      }
      // its shadow on the colour first (the snow has depth), then the snow, cool-shaded toward its lower edge
      const sh = document.createElement('canvas'); sh.width = w; sh.height = h; const r = sh.getContext('2d'); r.drawImage(sc, 0, 0); r.globalCompositeOperation = 'source-in'; r.fillStyle = P[3]; r.fillRect(0, 0, w, h);
      f.save(); f.globalCompositeOperation = 'source-atop'; f.globalAlpha = 0.4; f.drawImage(sh, 0, z * 0.028); f.restore();
      q.globalCompositeOperation = 'source-atop'; const gs = q.createLinearGradient(0, y - z * 0.55, 0, y + z * 0.3); gs.addColorStop(0, '#ffffff'); gs.addColorStop(1, '#e8e6ef'); q.fillStyle = gs; q.fillRect(0, 0, w, h);
      f.save(); f.globalCompositeOperation = 'source-atop'; f.drawImage(sc, 0, 0); f.restore();
    }
    c.drawImage(face, 0, 0);
    c.__tips = tips; // (the drop that lets go starts at these tips)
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
function shellHat(ctx, s, t) { // the cracked-off top of an eggshell sitting on the O: its zigzag edge rests on the letter's
  // top (overlapping the outline, so it reads as part of the O, an egg just cracked open), rocking on that edge
  ctx.save(); ctx.translate(0, -s * 0.3); ctx.rotate(-0.18 + Math.sin(t * 1.7) * 0.06); ctx.lineJoin = 'round'; ctx.lineWidth = s * 0.075; ctx.strokeStyle = '#4a0418';
  const w = s * 0.3, hh = s * 0.32;
  ctx.beginPath(); ctx.moveTo(-w, 0); ctx.bezierCurveTo(-w, -hh * 1.25, w, -hh * 1.25, w, 0);
  for (let q = 1; q <= 6; q++) ctx.lineTo(w - (q * 2 * w) / 6, q % 2 ? s * 0.09 : 0);
  ctx.closePath(); const g = ctx.createLinearGradient(0, -hh, 0, s * 0.09); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#efe2cf'); ctx.fillStyle = g; ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(-w * 0.35, -hh * 0.6, s * 0.07, s * 0.035, -0.5, 0, TAU); ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.fill();
  ctx.restore();
}
// flakes falling onto the title (08:19); the snow they land on is part of the letters (letterSprite)
function snowfall(ctx, cx, top, land, w, s, t) { // flakes drifting down over the title, gone where they land on the snow caps
  ctx.save(); ctx.fillStyle = '#ffffff';
  for (let f = 0; f < 11; f++) {
    const sp = 0.16 + ((f * 37) % 10) / 70, ph = (t * sp + f * 0.137) % 1, y = top + ph * (land - top), x = cx + (((f * 0.618) % 1) - 0.5) * w + Math.sin(t * 1.3 + f) * s * 0.12;
    const r = s * (0.025 + ((f * 13) % 5) * 0.006); ctx.globalAlpha = Math.min(1, ph * 6) * (ph > 0.88 ? (1 - ph) / 0.12 : 1) * 0.95;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }
  ctx.restore();
}
function meltDrop(ctx, x, y, s, ph, P) { // the drop that was the melt's tip, falling away as the melt starts over (ph 0..1)
  if (ph >= 1) return; const r = s * 0.045;
  ctx.save(); ctx.globalAlpha = 1 - ph; ctx.lineWidth = s * 0.04; ctx.strokeStyle = P[3]; ctx.fillStyle = P[1];
  ctx.beginPath(); ctx.ellipse(x, y + ph * ph * s * 0.7, r * 0.85, r * 1.15, 0, 0, TAU); ctx.fill(); ctx.stroke(); ctx.restore();
}
// o.sub: the subtitle (one colour for every letter, no eggs); o.look: a LOOKS key; font: the fallback for the old callers
export function drawLogo(ctx, text, cx, cy, size, t, enter, font, dress, o = {}) {
  const L = LOOKS[(typeof window !== 'undefined' && window.__logoLook) || o.look || LOGO_LOOK] || LOOKS.duo, sub = !!o.sub, F = sub && L.subFont ? L.subFont : L.font, WT = sub && L.subWt ? L.subWt : L.wt;
  const tr = ctx.getTransform(), dpr = Math.max(1, Math.min(4, Math.hypot(tr.a, tr.b) || 1)), z = size * dpr;
  ctx.save();
  ctx.font = `${WT} ${Math.round(size)}px ${F}`;
  if (L.one && !sub) text = String(text).replace('\n', ' '); // (one arched line)
  const lines = logoLines(text), n = lines.reduce((a, l) => a + [...l].length, 0), lead = size * (L.lead || LOGO_LEAD);
  const eggOn = (li) => !sub && (typeof L.egg === 'function' ? L.egg(li) : L.egg);
  let wMax = 0, k = 0;
  const marks = [];
  if (!sub && L.peek && enter > n * 0.07 + 0.2) { // an egg friend peeking out from behind the last word, bobbing up and ducking
    const ln = logoLines(L.one ? String(text).replace('\n', ' ') : text), last = ln[ln.length - 1];
    const lw = [...last].reduce((a, c) => a + (c === ' ' ? size * 0.36 : ctx.measureText(c).width) + size * L.sp, 0), ly = cy + ((ln.length - 1) / 2) * lead;
    const up = 0.5 + 0.5 * Math.sin(t * 1.6), ex = cx + lw / 2 + size * 0.32, ey = ly + size * 0.1 - up * size * 0.35 + (L.arch ? size * L.arch * 0.2 : 0);
    drawEggFriend(ctx, ex, ey + size * 0.45, size * 0.95, { kind: 'quail', rot: 0.35, look: -1, blink: ((t * 0.9) % 2.7) < 0.12 ? 1 : 0, mouth: up > 0.8 ? 'open' : 'smile', bold: true });
  }
  if (L.tilt || L.skew) { const q = sub ? 0.6 : 1; ctx.translate(cx, cy); ctx.rotate((L.tilt || 0) * q); ctx.transform(1, 0, (L.skew || 0) * q, 1, 0, 0); ctx.translate(-cx, -cy); } // the badge leans and rises to the right (the subtitle with it, a little less)
  lines.forEach((line, li) => {
    const chars = [...line], egg = eggOn(li), ws = chars.map((c) => (c === ' ' ? size * 0.36 : c === 'O' && egg ? size * 0.72 : ctx.measureText(c).width) + size * L.sp);
    const total = ws.reduce((a, b) => a + b, 0), ly = cy + (li - (lines.length - 1) / 2) * lead;
    wMax = Math.max(wMax, total);
    let x = cx - total / 2 + (!sub && L.stagger && lines.length > 1 ? (li ? 1 : -1) * size * L.stagger / 2 : 0) - (sub && L.runner ? size * 0.75 : 0); // (the lower word steps right; the subtitle makes room for its runner)
    chars.forEach((c, j) => {
      const i = k++, lx = x + ws[j] / 2;
      x += ws[j];
      if (c === ' ') return;
      const p = (enter - i * 0.07) / 0.55;
      if (p <= 0) return;
      const drop = (1 - back(p)) * -size * 1.4;
      const bob = sub && (L.subPal || L.subW) ? -Math.max(0, Math.sin(t * 4.2 - i * 0.55)) * size * 0.16 : Math.sin(t * 3.2 - i * 0.7) * size * 0.045; // (the subtitle: a hop running along the words)
      const uu = (lx - cx) / Math.max(1, total / 2), arc = !sub && L.arch ? -L.arch * size * (1 - uu * uu) : 0; // (the arch: the middle letters ride highest)
      const rot = Math.sin(t * 2.1 - i * 0.9) * 0.06 + (sub ? 0 : (i % 2 ? 1 : -1) * (L.jig ?? 0.05)) + (!sub && L.arch ? uu * L.arch * 0.75 : 0); // (a toy-block tilt, alternating; along the arch)
      ctx.save();
      ctx.translate(lx, ly + drop + bob + arc);
      ctx.rotate(rot);
      if (c === 'O' && egg) { // an egg friend: blinks now and then, glances about, a squash on the beat
        const ph = t * 0.9 + i * 1.7, bl = ((ph % 3.1) < 0.14) ? 1 : 0, eh = size * 0.92;
        ctx.save(); ctx.lineWidth = size * 0.1; ctx.strokeStyle = '#3a1606'; ctx.translate(0, size * 0.42); drawEggFriend(ctx, 0, 0, eh, { kind: li ? 'golden' : 'classic', blink: bl, look: Math.sin(t * 0.7 + i) * 0.8, mouth: Math.sin(t * 1.3 + i) > 0.6 ? 'open' : 'smile', sq: Math.max(0, Math.sin(t * 3.2 - i * 0.7)) * 0.05, line: '#3a1606', bold: true }); ctx.restore(); }
      else { const P = sub ? (L.subW ? L.subW[(line.slice(0, j).split(' ').length - 1) % L.subW.length] : L.subPal ? L.subPal[(i - (text.slice(0, j).split(' ').length - 1)) % L.subPal.length] : L.sub) : L.pal(i, li), mfr = Math.floor((((t * 0.16 + i * 0.173) % 1) + 1) % 1 * MELT_FR), S = letterSprite(c, F, WT, P, z, L.white && (!sub || !!L.subPal), !sub && L.drip && li === lines.length - 1 && j % 2 === 1, !sub && L.snow && li === 0 && !(L.shell && c === 'O'), !sub && (L.drip || L.snow) ? mfr : 0); ctx.drawImage(S, -S.width / dpr / 2, -z * 0.83 / dpr - size * (L.base - 0.5) * (sub ? 0 : 1), S.width / dpr, S.height / dpr);
        if (S.__tips && S.__tips.length && mfr <= 2) { const ph = ((t * 0.16 + i * 0.173) % 1) * MELT_FR / 3; for (const [tx, ty] of S.__tips) meltDrop(ctx, tx / dpr, ty / dpr, size, ph, P); } }
      if (!sub && L.shell && !o.noShell && li === 0 && c === 'O' && j === chars.indexOf('O')) shellHat(ctx, size, t);
      
      if (!sub && L.chick && li === 0 && j === chars.length - 1) { const C = chickSprite(z * 0.42); ctx.drawImage(C, -C.width / dpr / 2 + size * 0.02, -size * 0.38 - C.height / dpr * 0.62, C.width / dpr, C.height / dpr); } // (the shell sits down on the Y's arms)
      if (dress) dress(ctx, c, i, size, n); // the skin pack's dressing: a hat, snow, a crown
      ctx.restore();
      if (j === 0 || j === chars.length - 1) marks.push([lx, ly, j === 0 ? -1 : 1, li]);
    });
  });
  if (!sub && L.snow && o.snow !== false && enter > n * 0.07 + 0.6) { const l0 = cy - ((lines.length - 1) / 2) * lead; snowfall(ctx, cx, l0 - size * 1.2, l0 - size * 0.5, wMax * 0.9, size, t); }
  if (sub && L.runner && enter > n * 0.07 + 0.3 && marks.length) { // an egg friend running after the words: hops, squashes on landing, puffs of dust
    const m = marks[marks.length - 1], hop = Math.abs(Math.sin(t * 7)), ex = m[0] + size * 1.15, ey = m[1] + size * 0.5 - hop * size * 0.45;
    ctx.save(); ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let d = 0; d < 3; d++) { const ph = (t * 2.2 + d / 3) % 1; ctx.globalAlpha = 0.8 * (1 - ph); ctx.beginPath(); ctx.arc(ex - size * (0.5 + ph * 0.9), m[1] + size * 0.42 - ph * size * 0.1, size * (0.08 + ph * 0.1), 0, TAU); ctx.fill(); }
    ctx.restore();
    drawEggFriend(ctx, ex, ey, size * 1.05, { kind: 'classic', rot: 0.18 + Math.sin(t * 7) * 0.08, sq: hop < 0.15 ? 0.12 : -0.03, mouth: 'open', look: 1, bold: true });
  }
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
  const lk = (typeof window !== 'undefined' && window.__logoLook) || o.look || LOGO_LOOK, L = LOOKS[lk] || LOOKS.duo, key = `${lk}|${o.sub ? 1 : 0}|${text}`, F = o.sub && L.subFont ? L.subFont : L.font, WT = o.sub && L.subWt ? L.subWt : L.wt;
  if (MEAS.has(key)) return MEAS.get(key);
  ctx.save(); ctx.font = `${WT} 100px ${F}`;
  if (L.one && !o.sub) text = String(text).replace('\n', ' ');
  const lines = logoLines(text), egg = (li) => !o.sub && (typeof L.egg === 'function' ? L.egg(li) : L.egg);
  const w = Math.max(...lines.map((line, li) => [...line].reduce((a, c) => a + (c === ' ' ? 36 : c === 'O' && egg(li) ? 72 : ctx.measureText(c).width) + 100 * L.sp, 0))) / 100;
  ctx.restore();
  const r = { w: w + 0.2 + (!o.sub && lines.length > 1 ? (L.stagger || 0) : 0) + (o.sub && L.runner ? 1.5 : 0) + (!o.sub && L.peek ? 0.6 : 0), h: 1.2 + (lines.length - 1) * (L.lead || LOGO_LEAD) + (!o.sub && L.tilt ? Math.abs(L.tilt) * w : 0) + (!o.sub && L.arch ? L.arch : 0) + (!o.sub && L.chick ? 0.3 : 0) };
  if (document.fonts && document.fonts.check(`${WT} 100px ${F}`)) MEAS.set(key, r); // (kept only once the real font is in)
  return r;
}
