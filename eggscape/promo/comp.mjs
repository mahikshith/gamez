// The editor: turns recorded takes of the game into a finished vertical short.
// It reads the take's frames through ffmpeg, draws each output frame on a canvas (game picture, zoom, ghost finger,
// animated text, confetti, end card), pipes the frames back to ffmpeg, and mixes the sound in audio.mjs.
// Motion rules (from the owner's standing design notes): things enter with ease-out, never from scale 0
// (0.9 + fade), words stagger 30 to 80 ms, a thing leaves the way it came, bounce only on playful one-off moments.
import { createCanvas, GlobalFonts, ImageData, loadImage } from '@napi-rs/canvas';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { readAudio, Track, mixdown, writeWav, SFX, SR } from './audio.mjs';

export const W = 1080, H = 1920, FPS = 60;
import { EGG, WORK } from './paths.mjs';
const TAKES = process.env.TAKES_DIR || WORK + '/takes';
GlobalFonts.registerFromPath(path.join(EGG, 'assets/fonts/fredoka-600-latin.woff2'), 'Fredoka');
const FONT = (px) => `600 ${px}px Fredoka`;
export const COL = { white: '#ffffff', yellow: '#ffd23f', red: '#ff5a4d', green: '#8be35a', ink: '#2b1a10', blue: '#58c4ff', pink: '#ff7ab8' };

// ---------------------------------------------------------------- easing
function bez(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (t) => ((ax * t + bx) * t + cx) * t, Y = (t) => ((ay * t + by) * t + cy) * t;
  return (x) => { if (x <= 0) return 0; if (x >= 1) return 1; let lo = 0, hi = 1, t = x; for (let i = 0; i < 24; i++) { const v = X(t); if (Math.abs(v - x) < 1e-5) break; if (v < x) lo = t; else hi = t; t = (lo + hi) / 2; } return Y(t); };
}
export const easeOut = bez(0.23, 1, 0.32, 1), easeInOut = bez(0.77, 0, 0.175, 1);
const c01 = (v) => Math.max(0, Math.min(1, v));
const lerp = (a, b, u) => a + (b - a) * u;
// a small-bounce spring, 0 -> 1, settles by about `dur`
export const spring = (t, dur = 0.5, bounce = 0.22) => { if (t <= 0) return 0; const u = t / dur; return 1 - Math.exp(-6.2 * u) * Math.cos(u * 10.5 * (0.4 + bounce)); };
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

// ---------------------------------------------------------------- takes
const takeCache = new Map();
export function take(name) {
  if (!takeCache.has(name)) { const j = JSON.parse(fs.readFileSync(`${TAKES}/${name}.json`, 'utf8')); j.video = `${TAKES}/${name}.mp4`; j.audio = `${TAKES}/${name}.full.wav`; takeCache.set(name, j); }
  return takeCache.get(name);
}
export const evs = (name, type) => take(name).events.filter((e) => e.type === type).map((e) => e.t);

class Reader { // decoded frames of a take, in order, from `from` seconds
  constructor(file, from) {
    this.size = W * H * 4; this.chunks = []; this.len = 0; this.waiter = null; this.ended = false;
    this.p = spawn('ffmpeg', ['-v', 'error', '-ss', String(Math.max(0, from)), '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { stdio: ['ignore', 'pipe', 'inherit'] });
    this.p.stdout.on('data', (d) => { this.chunks.push(d); this.len += d.length; if (this.len > this.size * 3) this.p.stdout.pause(); this.wake(); });
    this.p.stdout.on('end', () => { this.ended = true; this.wake(); });
  }
  wake() { if (this.waiter) { const w = this.waiter; this.waiter = null; w(); } }
  async next() {
    while (this.len < this.size && !this.ended) await new Promise((r) => { this.waiter = r; });
    if (this.len < this.size) return null;
    const out = Buffer.allocUnsafe(this.size); let off = 0;
    while (off < this.size) { const c = this.chunks[0], need = this.size - off; if (c.length <= need) { c.copy(out, off); off += c.length; this.chunks.shift(); } else { c.copy(out, off, 0, need); this.chunks[0] = c.subarray(need); off += need; } }
    this.len -= this.size; if (this.len < this.size * 2) this.p.stdout.resume();
    return out;
  }
  close() { try { this.p.kill('SIGKILL'); } catch (e) {} }
}

// ---------------------------------------------------------------- text
// markup: *yellow*  !red!  ~green~ ; everything else white
function tokens(line) {
  const out = []; const re = /\*([^*]+)\*|!([^!]+)!|~([^~]+)~|([^*!~]+)/g; let m;
  while ((m = re.exec(line))) { const txt = m[1] || m[2] || m[3] || m[4], color = m[1] ? COL.yellow : m[2] ? COL.red : m[3] ? COL.green : COL.white; for (const w of txt.split(/\s+/).filter(Boolean)) out.push({ text: w, color }); }
  return out;
}
function drawWord(ctx, text, cx, base, px, color, alpha = 1, scale = 1, dy = 0, rot = 0) {
  if (alpha <= 0.003) return;
  ctx.save(); ctx.translate(cx, base - px * 0.32 + dy); if (rot) ctx.rotate(rot); ctx.scale(scale, scale); ctx.translate(0, px * 0.32);
  ctx.globalAlpha = alpha; ctx.font = FONT(px); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(20,10,4,0.55)'; ctx.lineWidth = px * 0.2; ctx.strokeText(text, 0, px * 0.085); // soft drop
  ctx.strokeStyle = COL.ink; ctx.lineWidth = px * 0.17; ctx.strokeText(text, 0, 0);
  ctx.fillStyle = color; ctx.fillText(text, 0, 0);
  ctx.restore();
}
function layoutLines(ctx, lines, px, maxW) { // -> [{words:[{text,color,x,w}], width}]
  ctx.font = FONT(px); const sp = px * 0.27, out = [];
  for (const line of lines) {
    let row = [], x = 0;
    for (const t of tokens(line)) { const w = ctx.measureText(t.text).width; if (row.length && x + w > maxW) { out.push({ words: row, width: x - sp }); row = []; x = 0; } row.push({ ...t, x: x + w / 2, w }); x += w + sp; }
    if (row.length) out.push({ words: row, width: x - sp });
  }
  return out;
}
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

// ---------------------------------------------------------------- layers (drawn over the game picture)
// every layer: { type, t0, t1, ... } in seconds of the finished video
const TS = 1.16; // round 3: all added text is bigger
const sparkle = (ctx, x, y, r, a) => { if (a <= 0) return; ctx.save(); ctx.translate(x, y); ctx.globalAlpha *= a; ctx.fillStyle = '#fff6c8'; ctx.beginPath(); for (let i = 0; i < 8; i++) { const ang = i * Math.PI / 4, k = i % 2 ? 0.28 : 1; ctx.lineTo(Math.cos(ang) * r * k, Math.sin(ang) * r * k); } ctx.closePath(); ctx.fill(); ctx.restore(); };
const LAYERS = {
  // the big line at the top: words pop in one after another
  hook(ctx, L, t) {
    const px = (L.size || 98) * TS, rows = layoutLines(ctx, L.lines, px, L.maxW || 980), lh = px * 1.12, cx = L.x ?? 540, y0 = L.y ?? 380, stag = L.stagger ?? 0.06, inD = 0.26, outD = 0.16;
    const outU = L.t1 - t < outD ? easeOut(c01(1 - (L.t1 - t) / outD)) : 0; let k = 0;
    if (L.scrim !== false) { const a0 = easeOut(c01((t - L.t0) / 0.2)) * (1 - outU), g = ctx.createLinearGradient(0, y0 - 150, 0, y0 + rows.length * lh + 170); g.addColorStop(0, 'rgba(10,5,3,0)'); g.addColorStop(0.3, `rgba(10,5,3,${0.5 * a0})`); g.addColorStop(0.7, `rgba(10,5,3,${0.5 * a0})`); g.addColorStop(1, 'rgba(10,5,3,0)'); ctx.fillStyle = g; ctx.fillRect(0, y0 - 150, W, rows.length * lh + 320); }
    ctx.save(); if (outU) { ctx.translate(cx, y0 + rows.length * lh / 2); ctx.scale(1 - 0.04 * outU, 1 - 0.04 * outU); ctx.translate(-cx, -(y0 + rows.length * lh / 2)); }
    rows.forEach((row, i) => { for (const w of row.words) { const u = easeOut(c01((t - L.t0 - k * stag) / inD)); k++; drawWord(ctx, w.text, cx - row.width / 2 + w.x, y0 + px + i * lh, px, w.color, u * (1 - outU), 0.9 + 0.1 * u, (1 - u) * 20); } });
    ctx.restore();
  },
  // spoken-line captions: small, quick, low in the safe area and left of the platform's buttons
  cap(ctx, L, t) {
    const px = (L.size || 62) * TS, rows = layoutLines(ctx, [L.text], px, L.maxW || 820), lh = px * 1.14, cx = L.x ?? 486, y0 = (L.y ?? 1200) - rows.length * lh;
    const u = easeOut(c01((t - L.t0) / 0.12)), o = c01((L.t1 - t) / 0.08);
    rows.forEach((row, i) => { for (const w of row.words) drawWord(ctx, w.text, cx - row.width / 2 + w.x, y0 + px + i * lh, px, w.color, u * o, 0.96 + 0.04 * u, 0); });
  },
  // a rubber stamp that slams in at an angle
  stamp(ctx, L, t) {
    const px = (L.size || 120) * TS, u = easeOut(c01((t - L.t0) / 0.16)), o = c01((L.t1 - t) / 0.14), s = lerp(1.45, 1, u), col = L.color || COL.red;
    ctx.save(); ctx.translate(L.x ?? 540, L.y ?? 760); ctx.rotate((L.rot ?? -8) * Math.PI / 180); ctx.scale(s, s); ctx.globalAlpha = u * o;
    ctx.font = FONT(px); const tw = ctx.measureText(L.text).width, bw = tw + px * 0.7, bh = px * 1.35;
    rr(ctx, -bw / 2, -bh / 2, bw, bh, px * 0.22); ctx.fillStyle = 'rgba(20,10,4,0.72)'; ctx.fill(); ctx.lineWidth = px * 0.09; ctx.strokeStyle = col; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = col; ctx.fillText(L.text, 0, px * 0.04);
    if (col !== COL.red) { const r = rng((L.seed || 5) + Math.round(L.t0 * 10)), dt = t - L.t0; for (let i = 0; i < 7; i++) { const ang = r() * 6.283, d = 0.62 + r() * 0.25, ph = r() * 6.283; sparkle(ctx, Math.cos(ang) * bw * d, Math.sin(ang) * bh * d * 1.25, px * (0.16 + r() * 0.14), c01(dt * 4 - i * 0.25) * (0.55 + 0.45 * Math.sin(dt * 9 + ph))); } } // twinkles around a happy stamp
    ctx.restore();
  },
  // a pill label in the game's own HUD style
  badge(ctx, L, t) {
    const px = (L.size || 50) * TS, u = easeOut(c01((t - L.t0) / 0.22)), o = easeOut(c01((L.t1 - t) / 0.16)), a = Math.min(u, o);
    ctx.save(); ctx.font = FONT(px); const toks = tokens(L.text), sp = px * 0.27; let tw = -sp; for (const k of toks) { k.w = ctx.measureText(k.text).width; tw += k.w + sp; }
    const bw = tw + px * 1.3, bh = px * 1.7, x = (L.x ?? 540) - bw / 2, y = (L.y ?? 310) - (1 - a) * 28;
    ctx.globalAlpha = a; rr(ctx, x, y, bw, bh, bh / 2); ctx.fillStyle = '#3a2416'; ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = '#e9c46a'; ctx.stroke();
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; let cx = x + px * 0.65; for (const k of toks) { ctx.fillStyle = k.color; ctx.fillText(k.text, cx, y + bh / 2 + px * 0.04); cx += k.w + sp; }
    ctx.restore();
  },
  // a comic burst that pops over the action: one short word
  pop(ctx, L, t) {
    const dt = t - L.t0, px = L.size || 96, o = easeOut(c01((L.t1 - t) / 0.14)), a = Math.min(easeOut(c01(dt / 0.12)), o), s = (0.9 + 0.1 * spring(dt, 0.45, 0.3)) * (0.95 + 0.05 * o), col = L.color || COL.yellow;
    ctx.save(); ctx.translate(L.x ?? 540, L.y ?? 760); ctx.rotate(((L.rot ?? -8) + Math.sin(dt * 7) * 1.6) * Math.PI / 180); ctx.scale(s, s); ctx.globalAlpha = a;
    ctx.font = FONT(px); const tw = ctx.measureText(L.text).width, rx = tw / 2 + px * 0.62, ry = px * 1.02, n = 13;
    ctx.beginPath(); for (let i = 0; i < n * 2; i++) { const ang = i * Math.PI / n + 0.2, k = i % 2 ? 1 : 1.27, x = Math.cos(ang) * rx * k, y = Math.sin(ang) * ry * k; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.closePath();
    ctx.lineJoin = 'round'; ctx.save(); ctx.translate(0, px * 0.12); ctx.lineWidth = px * 0.2; ctx.strokeStyle = 'rgba(20,10,4,0.5)'; ctx.stroke(); ctx.restore();
    ctx.lineWidth = px * 0.2; ctx.strokeStyle = COL.ink; ctx.stroke(); ctx.fillStyle = col; ctx.fill();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = px * 0.17; ctx.strokeStyle = COL.ink; ctx.strokeText(L.text, 0, px * 0.05); ctx.fillStyle = '#fff'; ctx.fillText(L.text, 0, px * 0.05);
    ctx.restore();
  },
  // paper confetti from a point
  confetti(ctx, L, t) {
    const r = rng(L.seed || 11), n = L.n || 150, dt = t - L.t0, cols = [COL.yellow, COL.red, COL.green, COL.blue, COL.pink, COL.white], life = L.t1 - L.t0;
    for (let i = 0; i < n; i++) {
      const ang = -Math.PI / 2 + (r() - 0.5) * (L.spread ?? 2.2), sp = (L.speed || 1700) * (0.45 + r() * 0.75), sz = 14 + r() * 16, col = cols[(r() * cols.length) | 0], spin = (r() - 0.5) * 16, ph = r() * 6.28, delay = r() * 0.12;
      const tt = dt - delay; if (tt < 0) continue;
      const drag = 1.9, vx = Math.cos(ang) * sp, vy = Math.sin(ang) * sp, k = (1 - Math.exp(-drag * tt)) / drag;
      const x = (L.x ?? 540) + vx * k + Math.sin(tt * 5 + ph) * 22, y = (L.y ?? 900) + vy * k + 1500 * (tt - k) / drag * 1.0;
      const a = c01((life - tt) / 0.5); if (a <= 0 || y > H + 40) continue;
      ctx.save(); ctx.translate(x, y); ctx.rotate(ph + spin * tt); ctx.scale(1, Math.cos(tt * 9 + ph)); ctx.globalAlpha = a; ctx.fillStyle = col; ctx.fillRect(-sz / 2, -sz * 0.3, sz, sz * 0.6); ctx.restore();
    }
  },
  flash(ctx, L, t) { const u = c01((t - L.t0) / (L.t1 - L.t0)); ctx.save(); ctx.globalAlpha = (L.a ?? 0.75) * (1 - easeOut(u)); ctx.fillStyle = L.color || '#fff'; ctx.fillRect(0, 0, W, H); ctx.restore(); },
  dim(ctx, L, t) { const a = Math.min(easeOut(c01((t - L.t0) / 0.25)), easeOut(c01((L.t1 - t) / 0.2))); ctx.save(); ctx.globalAlpha = (L.a ?? 0.4) * a; ctx.fillStyle = '#0a0503'; ctx.fillRect(0, 0, W, H); ctx.restore(); },
  // a ring that draws attention to a spot, with an optional label
  spot(ctx, L, t) {
    const u = easeOut(c01((t - L.t0) / 0.25)), o = c01((L.t1 - t) / 0.15), r0 = L.r || 110, r = lerp(r0 * 1.35, r0, u), pulse = 1 + 0.04 * Math.sin((t - L.t0) * 9);
    ctx.save(); ctx.globalAlpha = u * o; ctx.lineWidth = 12; ctx.strokeStyle = COL.ink; ctx.beginPath(); ctx.arc(L.x, L.y, r * pulse, 0, 6.2832); ctx.stroke();
    ctx.lineWidth = 7; ctx.strokeStyle = L.color || COL.yellow; ctx.setLineDash([26, 16]); ctx.lineDashOffset = -(t - L.t0) * 70; ctx.beginPath(); ctx.arc(L.x, L.y, r * pulse, 0, 6.2832); ctx.stroke(); ctx.restore();
    if (L.label) drawWord(ctx, L.label, L.lx ?? L.x, L.ly ?? (L.y - r0 - 30), L.size || 58, L.color || COL.yellow, u * o, 0.92 + 0.08 * u, 0);
  },
  // the closing card: the game's own icon and name, over the still-moving game
  endtag(ctx, L, t, R) {
    const dt = t - L.t0, a = easeOut(c01(dt / 0.25)), cy = L.y ?? 760, s = 0.9 + 0.1 * spring(dt, 0.55, 0.25), icon = R.images[L.icon], isz = 300;
    ctx.save(); ctx.globalAlpha = (L.dim ?? 0.62) * a; ctx.fillStyle = '#0a0503'; ctx.fillRect(0, 0, W, H); ctx.restore();
    ctx.save(); ctx.translate(540, cy); ctx.scale(s, s); ctx.globalAlpha = a;
    if (icon) { ctx.save(); rr(ctx, -isz / 2, -isz / 2, isz, isz, 66); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 14; ctx.fillStyle = '#000'; ctx.fill(); ctx.restore(); ctx.save(); rr(ctx, -isz / 2, -isz / 2, isz, isz, 66); ctx.clip(); ctx.drawImage(icon, -isz / 2, -isz / 2, isz, isz); ctx.restore(); }
    ctx.restore();
    const u2 = easeOut(c01((dt - 0.1) / 0.26)); drawWord(ctx, L.title || 'EGGSCAPE', 540, cy + isz / 2 + 150, 132, COL.yellow, u2, 0.9 + 0.1 * u2, (1 - u2) * 20);
    if (L.sub) { const u3 = easeOut(c01((dt - 0.2) / 0.26)); const rows = layoutLines(ctx, [L.sub], 62, 860); rows.forEach((row, i) => { for (const w of row.words) drawWord(ctx, w.text, 540 - row.width / 2 + w.x, cy + isz / 2 + 250 + i * 72, 62, w.color, u3, 0.94 + 0.06 * u3, (1 - u3) * 14); }); }
  },
  // the joyful closing card: icon springs in, the name pops letter by letter, a big pill button pulses with a moving shine
  cta(ctx, L, t, R) {
    const dt = t - L.t0, a = easeOut(c01(dt / 0.25)), cy = L.y ?? 640, icon = R.images[L.icon], isz = 280;
    ctx.save(); ctx.globalAlpha = (L.dim ?? 0.88) * a; ctx.fillStyle = '#0a0503'; ctx.fillRect(0, 0, W, H); ctx.restore();
    ctx.save(); ctx.translate(540, cy); ctx.rotate(dt * 0.3); ctx.globalAlpha = 0.17 * a; ctx.fillStyle = COL.yellow; for (let i = 0; i < 12; i++) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 1500, i * Math.PI / 6, i * Math.PI / 6 + Math.PI / 12); ctx.closePath(); ctx.fill(); } ctx.restore(); // slow sun rays behind the icon
    // icon: small bounce, then a slow gentle float
    const s = 0.9 + 0.1 * spring(dt, 0.55, 0.28), fl = Math.sin(dt * 2.4) * 8;
    ctx.save(); ctx.translate(540, cy + fl); ctx.rotate(Math.sin(dt * 1.7) * 0.025); ctx.scale(s, s); ctx.globalAlpha = a;
    if (icon) { ctx.save(); rr(ctx, -isz / 2, -isz / 2, isz, isz, 62); ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 44; ctx.shadowOffsetY = 16; ctx.fillStyle = '#000'; ctx.fill(); ctx.restore(); ctx.save(); rr(ctx, -isz / 2, -isz / 2, isz, isz, 62); ctx.clip(); ctx.drawImage(icon, -isz / 2, -isz / 2, isz, isz); ctx.restore(); }
    ctx.restore();
    // the name, letter by letter (40 ms apart), each with a little hop
    const title = L.title ?? '', px = L.titleSize || 136; ctx.font = FONT(px); const ws = [...title].map((ch) => ctx.measureText(ch).width + px * 0.02), tw = ws.reduce((x, y) => x + y, 0); let x = 540 - tw / 2;
    [...title].forEach((ch, i) => { const ld = dt - 0.12 - i * 0.04, u = easeOut(c01(ld / 0.24)), hop = ld > 0 ? -22 * Math.exp(-ld * 5) * Math.abs(Math.sin(ld * 9)) : 0, wave = Math.sin(dt * 3 - i * 0.55) * 5 * c01(ld - 0.4); if (ch !== ' ') drawWord(ctx, ch, x + ws[i] / 2, cy + isz / 2 + 160, px, i % 2 ? COL.yellow : '#ffe27a', u, 0.9 + 0.1 * u, (1 - u) * 24 + hop + wave); x += ws[i]; });
    if (L.sub) { const u3 = easeOut(c01((dt - 0.45) / 0.26)); const sz = title ? 60 : 104, rows = layoutLines(ctx, L.sub.split('\n'), sz, 980); L.__rows = rows.length; const stag3 = 0.18; rows.forEach((row, i) => { for (const w of row.words) drawWord(ctx, w.text, 540 - row.width / 2 + w.x, cy + isz / 2 + (title ? 252 : 150) + i * sz * 1.16, sz, w.color, u3, 0.94 + 0.06 * u3, (1 - u3) * 14); }); }
    // the button
    if (L.cta) {
      const bd = dt - 0.6, ub = easeOut(c01(bd / 0.28)); if (ub > 0) {
        const bpx = L.ctaSize || 68, by = cy + isz / 2 + (title ? 420 : 330) + (title ? 0 : ((L.__rows || 1) - 1) * 104 * 1.16 + 20), pulse = 1 + 0.035 * Math.sin(Math.max(0, bd - 0.3) * 5.2) * c01(bd - 0.3), sc = (0.9 + 0.1 * spring(bd, 0.5, 0.3)) * pulse;
        ctx.save(); ctx.translate(540, by); ctx.scale(sc, sc); ctx.globalAlpha = ub; ctx.font = FONT(bpx);
        const txt = L.cta, tw2 = ctx.measureText(txt).width, ar = bpx * 0.95, bw = tw2 + ar + bpx * 1.5, bh = bpx * 2.0;
        ctx.save(); rr(ctx, -bw / 2, -bh / 2 + 12, bw, bh, bh / 2); ctx.fillStyle = '#1f6e2a'; ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12; ctx.fill(); ctx.restore();
        rr(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2); const g = ctx.createLinearGradient(0, -bh / 2, 0, bh / 2); g.addColorStop(0, '#7be35a'); g.addColorStop(1, '#3fb53a'); ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = 8; ctx.strokeStyle = COL.ink; ctx.stroke();
        // moving shine, clipped to the pill
        ctx.save(); rr(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2); ctx.clip(); const sh = ((bd * 0.75) % 1.6) / 1.0, sx = -bw / 2 - 160 + (bw + 320) * sh; ctx.globalAlpha = ub * 0.42; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(sx, -bh / 2); ctx.lineTo(sx + 70, -bh / 2); ctx.lineTo(sx + 10, bh / 2); ctx.lineTo(sx - 60, bh / 2); ctx.closePath(); ctx.fill(); ctx.restore();
        // a down arrow that bobs, then the words
        const ax = -bw / 2 + bpx * 0.75 + ar / 2, bob = Math.sin(bd * 6) * 5; ctx.save(); ctx.translate(ax, bob); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = COL.ink; ctx.lineWidth = 20; const arrow = () => { ctx.beginPath(); ctx.moveTo(0, -bpx * 0.42); ctx.lineTo(0, bpx * 0.22); ctx.moveTo(-bpx * 0.3, -bpx * 0.06); ctx.lineTo(0, bpx * 0.26); ctx.lineTo(bpx * 0.3, -bpx * 0.06); ctx.moveTo(-bpx * 0.36, bpx * 0.5); ctx.lineTo(bpx * 0.36, bpx * 0.5); ctx.stroke(); }; arrow(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 10; arrow(); ctx.restore();
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.strokeStyle = COL.ink; ctx.lineWidth = bpx * 0.16; ctx.strokeText(txt, -bw / 2 + bpx * 0.75 + ar + bpx * 0.1, bpx * 0.05); ctx.fillStyle = '#fff'; ctx.fillText(txt, -bw / 2 + bpx * 0.75 + ar + bpx * 0.1, bpx * 0.05);
        ctx.restore();
      }
    }
  },
};

// ---------------------------------------------------------------- the ghost finger (drawn in the game's own space)
function fingerPrep(tk) {
  if (tk.__fp) return tk.__fp; const tr = tk.track, n = tr.length, near = new Float32Array(n), since = new Int32Array(n);
  let last = -1e9; for (let i = 0; i < n; i++) { if (tr[i][2]) last = i; near[i] = i - last; }
  let next = 1e9; for (let i = n - 1; i >= 0; i--) { if (tr[i][2]) next = i; near[i] = Math.min(near[i], next - i); }
  let st = -1; for (let i = 0; i < n; i++) { if (tr[i][2]) { if (st < 0) st = i; since[i] = i - st; } else { st = -1; since[i] = -1; } }
  return (tk.__fp = { near, since });
}
function drawFinger(ctx, tk, idx, k = 3) {
  const tr = tk.track; if (idx < 0 || idx >= tr.length) return; const fp = fingerPrep(tk), p = tr[idx]; if (p[0] < 0) return;
  const down = !!p[2], a = down ? 1 : c01(1 - fp.near[idx] / 16) * 0.75; if (a <= 0.01) return;
  const x = p[0] * k, y = p[1] * k;
  ctx.save();
  if (down) { // the path the finger just dragged
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let j = 1; j <= 14; j++) { const q0 = tr[idx - j], q1 = tr[idx - j + 1]; if (!q0 || !q0[2] || !q1[2]) break; ctx.globalAlpha = 0.34 * (1 - j / 15); ctx.strokeStyle = '#fff'; ctx.lineWidth = 34 * (1 - j / 18); ctx.beginPath(); ctx.moveTo(q0[0] * k, q0[1] * k); ctx.lineTo(q1[0] * k, q1[1] * k); ctx.stroke(); }
    const s = fp.since[idx]; if (s >= 0 && s < 22) { const u = easeOut(s / 22); ctx.globalAlpha = 0.7 * (1 - u); ctx.strokeStyle = '#fff'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(x, y, 58 + 80 * u, 0, 6.2832); ctx.stroke(); }
  }
  const r = down ? 50 : 58; // lifted: a little larger and fainter, like a finger hovering
  ctx.globalAlpha = a; const g = ctx.createRadialGradient(x, y, 4, x, y, r); g.addColorStop(0, 'rgba(255,255,255,0.92)'); g.addColorStop(0.7, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0.3)');
  ctx.save(); ctx.shadowColor = 'rgba(10,5,2,0.55)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 8; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill(); ctx.restore();
  ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.stroke();
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(30,18,10,0.45)'; ctx.beginPath(); ctx.arc(x, y, r + 5, 0, 6.2832); ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------- render
// spec = { out, clips:[{ take, from, to, speed=1, hold=0, finger=true, vol=1, zoom:[[t,s,cx,cy],...], shake:[[t,amp,dur],...] }],
//          layers:[...], audio:{ music:{file,from=0,vol=0.5}, vo:[{file,t,vol=1}], sfx:[{name,t,vol=1,args=[]}] , gameVol=1 }, images:{name:path} }
export function clipTimes(spec) { let t = 0; return spec.clips.map((c) => { const d = (c.to - c.from) / (c.speed || 1) + (c.hold || 0); const o = { t0: t, t1: t + d, d }; t += d; return o; }); }
export const toOut = (spec, i, tSrc) => { const c = spec.clips[i], ct = clipTimes(spec)[i]; return ct.t0 + (tSrc - c.from) / (c.speed || 1); };
function zoomAt(c, tl) {
  const z = c.zoom; if (!z || !z.length) return [1, 540, 960];
  if (tl <= z[0][0]) return z[0].slice(1); for (let i = 0; i < z.length - 1; i++) { const a = z[i], b = z[i + 1]; if (tl <= b[0]) { const u = (b[4] === 'out' ? easeOut : easeInOut)(c01((tl - a[0]) / Math.max(1e-6, b[0] - a[0]))); return [lerp(a[1], b[1], u), lerp(a[2], b[2], u), lerp(a[3], b[3], u)]; } }
  return z[z.length - 1].slice(1, 4);
}
export async function render(spec) {
  const times = clipTimes(spec), total = times[times.length - 1].t1, nFrames = Math.round(total * FPS);
  const R = { images: {} }; for (const [k, p] of Object.entries(spec.images || {})) R.images[k] = await loadImage(p);
  const tmp = spec.out.replace(/\.mp4$/, '.video.mp4'), wav = spec.out.replace(/\.mp4$/, '.mix.wav');
  const only = spec.preview; // { t: [seconds...] } -> write PNG stills instead of a video
  let enc = null;
  if (!only) {
    enc = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-maxrate', '14M', '-bufsize', '28M', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-g', '120', tmp], { stdio: ['pipe', 'inherit', 'inherit'] });
  }
  const src = createCanvas(W, H), sctx = src.getContext('2d'), out = createCanvas(W, H), ctx = out.getContext('2d');
  const layers = (spec.layers || []).slice();
  let f = 0;
  for (let ci = 0; ci < spec.clips.length; ci++) {
    const c = spec.clips[ci], tk = take(c.take), sp = c.speed || 1, T = times[ci], nOut = Math.round(T.t1 * FPS) - Math.round(T.t0 * FPS), idx0 = Math.round(c.from * FPS), nSrc = Math.round((c.to - c.from) * FPS);
    let rd = null, cur = -1, buf = null;
    for (let k = 0; k < nOut; k++, f++) {
      const t = f / FPS, tl = k / FPS;
      if (only && !only.t.some((q) => Math.round(q * FPS) === f)) { continue; }
      const j = Math.min(nSrc - 1, Math.floor(k * sp));
      if (only) { // random access for stills
        const r1 = spawnSync('ffmpeg', ['-v', 'error', '-ss', String((idx0 + j) / FPS), '-i', tk.video, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 28 }); buf = r1.stdout;
      } else {
        if (!rd) rd = new Reader(tk.video, idx0 / FPS);
        while (cur < j) { const b = await rd.next(); if (!b) break; buf = b; cur++; }
      }
      if (buf && buf.length === W * H * 4) sctx.putImageData(new ImageData(new Uint8ClampedArray(buf.buffer, buf.byteOffset, buf.length), W, H), 0, 0);
      if (c.finger !== false) drawFinger(sctx, tk, idx0 + j, W / 360);
      // camera: zoom about a point, plus shakes
      let [s, zx, zy] = zoomAt(c, tl), shx = 0, shy = 0;
      for (const [st, amp, dur] of (c.shake || [])) { const u = (tl - st) / dur; if (u >= 0 && u < 1) { const d = (1 - u) * (1 - u) * amp; shx += Math.sin(tl * 97) * d; shy += Math.cos(tl * 83) * d; s = Math.max(s, 1 + amp / 400); } }
      const tx = Math.min(0, Math.max(W * (1 - s), zx * (1 - s) + shx)), ty = Math.min(0, Math.max(H * (1 - s), zy * (1 - s) + shy));
      ctx.setTransform(s, 0, 0, s, tx, ty); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(src, 0, 0); ctx.setTransform(1, 0, 0, 1, 0, 0);
      for (const L of layers) if (t >= L.t0 && t < L.t1) LAYERS[L.type](ctx, L, t, R);
      if (only) { fs.writeFileSync(spec.out.replace(/\.mp4$/, `.t${t.toFixed(2)}.png`), out.toBuffer('image/png')); continue; }
      const data = out.data(); if (!enc.stdin.write(data)) await new Promise((r) => enc.stdin.once('drain', r));
    }
    if (rd) rd.close();
  }
  if (only) return { total };
  enc.stdin.end(); await new Promise((r) => enc.on('close', r));

  // ------------------------------------------------------------ sound
  const A = spec.audio || {}, game = new Track(total), music = new Track(total), vo = new Track(total), sfx = new Track(total);
  spec.clips.forEach((c, ci) => { const tk = take(c.take), v = c.vol ?? 1; if (!v || (c.speed || 1) !== 1 || !fs.existsSync(tk.audio)) return; const a = readAudio(tk.audio, tk.audioOffset + c.from, c.to - c.from); game.add(a, times[ci].t0, v, { fadeIn: 0.02, fadeOut: 0.03 }); });
  for (const m of [].concat(A.music || [])) { const a = readAudio(m.file, m.from || 0, (m.dur ?? total - (m.t || 0)) + 0.1); music.add(a, m.t || 0, m.vol ?? 0.5, { fadeIn: m.fadeIn ?? 0.05, fadeOut: m.fadeOut ?? 0.6 }); }
  for (const v of A.vo || []) { const a = readAudio(v.file); let pk = 0; for (let i = 0; i < a.n; i++) pk = Math.max(pk, Math.abs(a.L[i])); vo.add(a, v.t, (v.vol ?? 1) * 0.85 / Math.max(0.05, pk)); }
  for (const s of A.sfx || []) { const clip = typeof s.name === 'string' ? SFX[s.name](...(s.args || [])) : s.name; sfx.add(clip, s.t, s.vol ?? 1, { pan: s.pan || 0 }); }
  if ((A.vo || []).length) { music.duck(vo, A.musicDuck ?? -9); game.duck(vo, A.gameDuck ?? -5); }
  if (A.gameShape) game.shape(A.gameShape); if (A.musicShape) music.shape(A.musicShape);
  writeWav(wav, mixdown([[game, A.gameVol ?? 1], [music, 1], [vo, A.voVol ?? 1], [sfx, A.sfxVol ?? 1]], total));
  // two-pass loudness to about -14 LUFS, then put picture and sound together
  const m1 = spawnSync('ffmpeg', ['-hide_banner', '-i', wav, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'], { encoding: 'utf8' });
  const js = JSON.parse(m1.stderr.slice(m1.stderr.lastIndexOf('{')));
  const ln = `loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=${js.input_i}:measured_TP=${js.input_tp}:measured_LRA=${js.input_lra}:measured_thresh=${js.input_thresh}:offset=${js.target_offset}:linear=true`;
  const m2 = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', tmp, '-i', wav, '-af', ln, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-movflags', '+faststart', '-shortest', spec.out], { encoding: 'utf8' });
  if (m2.status !== 0) throw new Error('mux: ' + m2.stderr);
  fs.unlinkSync(tmp);
  return { total, loud: js.input_i };
}

// captions for a spoken line: split into short chunks, timed by their share of the letters
export function captionsFor(text, t0, dur, o = {}) {
  const words = text.replace(/[*!~]/g, '').split(/\s+/).filter(Boolean), chunks = []; let cur = [];
  for (const w of words) { cur.push(w); const len = cur.join(' ').length; if (len >= (o.max || 16) || /[.,!?]$/.test(w)) { chunks.push(cur.join(' ')); cur = []; } }
  if (cur.length) chunks.push(cur.join(' '));
  const totalLen = chunks.reduce((s, c) => s + c.length + 2, 0); let t = t0; const out = [];
  for (const c of chunks) { const d = dur * (c.length + 2) / totalLen; out.push({ type: 'cap', t0: t, t1: t + d, text: c.replace(/[.,]$/, ''), y: o.y, size: o.size }); t += d; }
  return out;
}
