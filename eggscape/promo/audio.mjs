// Sound for the shorts: reads audio through ffmpeg, mixes tracks in plain arrays, and makes the added sound effects
// (whoosh, boom, pop, riser, sparkle, tick) from scratch with maths, so nothing is taken from a sound library.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
export const SR = 48000;

export function readAudio(file, from = 0, dur = null) {
  const a = ['-v', 'error']; if (from) a.push('-ss', String(from)); a.push('-i', file); if (dur != null) a.push('-t', String(dur));
  a.push('-f', 'f32le', '-ac', '2', '-ar', String(SR), '-');
  const r = spawnSync('ffmpeg', a, { maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error('ffmpeg read ' + file + ': ' + r.stderr);
  const f = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.byteLength >> 2), n = f.length >> 1;
  const L = new Float32Array(n), R = new Float32Array(n);
  for (let i = 0; i < n; i++) { L[i] = f[2 * i]; R[i] = f[2 * i + 1]; }
  return { L, R, n };
}
export class Track {
  constructor(sec) { this.n = Math.ceil(sec * SR); this.L = new Float32Array(this.n); this.R = new Float32Array(this.n); }
  // add a clip at time t (s); fades in seconds; pan -1..1
  add(clip, t, gain = 1, o = {}) {
    const s0 = Math.round(t * SR), fi = Math.round((o.fadeIn ?? 0.004) * SR), fo = Math.round((o.fadeOut ?? 0.004) * SR), n = clip.n;
    const pan = o.pan || 0, gl = gain * Math.min(1, 1 - pan), gr = gain * Math.min(1, 1 + pan);
    for (let i = 0; i < n; i++) {
      const j = s0 + i; if (j < 0 || j >= this.n) continue;
      let g = 1; if (i < fi) g = i / fi; if (i > n - fo) g = Math.min(g, (n - i) / fo);
      this.L[j] += clip.L[i] * g * gl; this.R[j] += clip.R[i] * g * gr;
    }
    return this;
  }
  // multiply by a gain curve given as points [[t, g], ...] (linear between)
  shape(points) {
    let k = 0;
    for (let i = 0; i < this.n; i++) {
      const t = i / SR; while (k < points.length - 2 && t > points[k + 1][0]) k++;
      const [t0, g0] = points[k], [t1, g1] = points[Math.min(k + 1, points.length - 1)];
      const u = t1 > t0 ? Math.max(0, Math.min(1, (t - t0) / (t1 - t0))) : 0, g = g0 + (g1 - g0) * u;
      this.L[i] *= g; this.R[i] *= g;
    }
    return this;
  }
  // follow another track's loudness and turn this one down while that one speaks
  duck(key, depthDb = -9, attack = 0.06, release = 0.35, thresh = 0.02) {
    const depth = Math.pow(10, depthDb / 20), aA = Math.exp(-1 / (attack * SR)), aR = Math.exp(-1 / (release * SR));
    let env = 0, hold = 0;
    for (let i = 0; i < this.n; i++) {
      const lookahead = Math.min(key.n - 1, i + 2400); // 50 ms ahead so the dip starts just before the word
      const x = Math.max(Math.abs(key.L[lookahead]), Math.abs(key.R[lookahead]));
      if (x > thresh) hold = 0.25 * SR; else if (hold > 0) hold--;
      const target = hold > 0 ? 1 : 0;
      env = target > env ? aA * env + (1 - aA) * target : aR * env + (1 - aR) * target;
      const g = 1 + (depth - 1) * env; this.L[i] *= g; this.R[i] *= g;
    }
    return this;
  }
}
export function mixdown(tracks, sec) {
  const n = Math.ceil(sec * SR), L = new Float32Array(n), R = new Float32Array(n);
  for (const [tr, g] of tracks) for (let i = 0; i < n && i < tr.n; i++) { L[i] += tr.L[i] * g; R[i] += tr.R[i] * g; }
  // gentle safety limiter
  for (let i = 0; i < n; i++) { L[i] = Math.tanh(L[i] * 1.0); R[i] = Math.tanh(R[i] * 1.0); }
  return { L, R, n };
}
export function writeWav(file, { L, R, n }) {
  const buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(L[i] * 32767))), 44 + i * 4); buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(R[i] * 32767))), 46 + i * 4); }
  fs.writeFileSync(file, buf);
}

// ---------------------------------------------------------------- made-from-scratch sound effects
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 * 2 - 1; }; }
function mk(sec, fn) { const n = Math.ceil(sec * SR), L = new Float32Array(n), R = new Float32Array(n); fn(L, R, n); return { L, R, n }; }
// a one-pole band-ish filter state helper
function svf() { let lp = 0, bp = 0; return (x, f, qv) => { const fc = 2 * Math.sin(Math.PI * Math.min(f, SR / 6) / SR); const hp = x - lp - qv * bp; bp += fc * hp; lp += fc * bp; return { lp, bp, hp }; }; }
export const SFX = {
  // air moving past: filtered noise whose pitch sweeps up then down
  whoosh(sec = 0.45, seed = 1) { return mk(sec, (L, R, n) => { const r = rng(seed), fl = svf(), fr = svf(); for (let i = 0; i < n; i++) { const u = i / n, env = Math.pow(Math.sin(Math.PI * u), 1.6), f = 500 + 3800 * Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.15)), 2); const a = fl(r(), f, 0.55).bp, b = fr(r(), f * 1.07, 0.55).bp; const pan = u * 2 - 1; L[i] = a * env * 0.55 * (1 - pan * 0.5); R[i] = b * env * 0.55 * (1 + pan * 0.5); } }); },
  // a low thump with a click on top: for a hit or a title landing
  boom(sec = 0.7, seed = 2) { return mk(sec, (L, R, n) => { const r = rng(seed); let ph = 0; for (let i = 0; i < n; i++) { const t = i / SR, f = 46 + 110 * Math.exp(-t * 22); ph += 2 * Math.PI * f / SR; const body = Math.sin(ph) * Math.exp(-t * 6.5), click = r() * Math.exp(-t * 90) * 0.5; const v = Math.tanh((body * 0.95 + click) * 1.4) * 0.8; L[i] = v; R[i] = v; } }); },
  // a small bright pop: for each word of a title
  pop(freq = 880, seed = 3) { return mk(0.12, (L, R, n) => { let ph = 0; for (let i = 0; i < n; i++) { const t = i / SR, f = freq * (1 + 0.6 * Math.exp(-t * 60)); ph += 2 * Math.PI * f / SR; const v = Math.sin(ph) * Math.exp(-t * 38) * 0.45; L[i] = v; R[i] = v; } }); },
  // tension building: noise and a tone that both climb
  riser(sec = 1.2, seed = 4) { return mk(sec, (L, R, n) => { const r = rng(seed), fl = svf(); let ph = 0; for (let i = 0; i < n; i++) { const u = i / n, env = Math.pow(u, 2.2), f = 300 + 5200 * u * u; ph += 2 * Math.PI * (180 + 700 * u * u) / SR; const v = (fl(r(), f, 0.4).bp * 0.5 + Math.sin(ph) * 0.18) * env; L[i] = v; R[i] = v; } }); },
  // a bell-like sparkle run: for a win
  sparkle(sec = 1.1, seed = 5) { return mk(sec, (L, R, n) => { const notes = [1568, 1976, 2349, 2637, 3136, 3951]; notes.forEach((f, k) => { const s0 = Math.round(k * 0.07 * SR); let ph = 0, ph2 = 0; for (let i = s0; i < n; i++) { const t = (i - s0) / SR; ph += 2 * Math.PI * f / SR; ph2 += 2 * Math.PI * f * 2.76 / SR; const v = (Math.sin(ph) + 0.35 * Math.sin(ph2)) * Math.exp(-t * 7) * 0.16; const pan = (k / (notes.length - 1)) * 1.2 - 0.6; L[i] += v * (1 - pan * 0.6); R[i] += v * (1 + pan * 0.6); } }); }); },
  // a short dry tick: for a counter
  tick(freq = 2200) { return mk(0.05, (L, R, n) => { let ph = 0; for (let i = 0; i < n; i++) { const t = i / SR; ph += 2 * Math.PI * freq / SR; const v = Math.sin(ph) * Math.exp(-t * 120) * 0.4; L[i] = v; R[i] = v; } }); },
  // a falling "wah": for a fail
  fall(sec = 0.6) { return mk(sec, (L, R, n) => { let ph = 0; for (let i = 0; i < n; i++) { const t = i / SR, u = i / n, f = 420 * Math.pow(0.42, u); ph += 2 * Math.PI * f / SR; const v = Math.tanh(Math.sin(ph) * 1.8) * Math.exp(-t * 2.2) * 0.28 * (1 - Math.pow(u, 6)); L[i] = v; R[i] = v; } }); },
  // a stamp landing: a short noisy slap with a low body
  slam(seed = 7) { return mk(0.35, (L, R, n) => { const r = rng(seed), fl = svf(); let ph = 0; for (let i = 0; i < n; i++) { const t = i / SR; ph += 2 * Math.PI * (70 + 160 * Math.exp(-t * 40)) / SR; const v = Math.tanh((Math.sin(ph) * Math.exp(-t * 12) + fl(r(), 1800, 0.7).bp * Math.exp(-t * 45) * 0.9) * 1.5) * 0.7; L[i] = v; R[i] = v; } }); },
};
