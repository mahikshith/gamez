// node replay.mjs <scanName> <outName> <a-b,c-d,...>
// Plays a scanned run back touch for touch (no bot thinking) and records only the given
// stretches (seconds from the level's start) at full quality. Each stretch becomes its own
// take: takes/<outName>-1.mp4, -2.mp4 ... with the run's sound in takes/<outName>.full.wav.
import fs from 'node:fs';
import { boot, videoWriter, writeWav } from './harness.mjs';
import { WORK as ROOT } from './paths.mjs';
const src = process.argv[2], out = process.argv[3] || src;
const J = JSON.parse(fs.readFileSync(`${ROOT}/scan/${src}.json`, 'utf8'));
if (!J.evlog) { console.log('no touch log in this scan: scan it again'); process.exit(2); }
const wins = (process.argv[4] || '').split(',').filter(Boolean).map((s) => s.split('-').map(Number)).sort((a, b) => a[0] - b[0]);
const log = (...a) => fs.writeSync(1, a.join(' ') + '\n');
const total = J.endFrame; // page frames
const H = await boot({ fps: 60, audioSec: total / 60 + 20, w: 360, h: 640, dpr: 3 });
for (let i = 0; i < 60; i++) await H.step();
const E = H.W.__egg;
const setDpr = (d) => { E.perf.STEPS[0][1] = d; E.perf.PERF.dprCap = d; E.perf.applySettings(); };
setDpr(1);
{ const s0 = JSON.parse(JSON.stringify(E.save)); E.setSave({ ...s0, unlocked: 111, mode: J.mode, sfx: true, music: false, ...(J.saveExtra ? { wallet: { ...s0.wallet, ...J.saveExtra } } : {}) }); }
const cvEl = H.W.document.getElementById('game');
{ const mk = (t) => new H.W.PointerEvent(t, { clientX: 4, clientY: 330, pointerId: 3, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true });
  cvEl.dispatchEvent(mk('pointerdown')); await H.step(); cvEl.dispatchEvent(mk('pointerup')); }
for (let i = 0; i < 5; i++) await H.step();
E.start(J.lvl - 1);
const f0 = H.frame; if (f0 !== J.f0) log('WARN f0', f0, 'scan', J.f0);
const byFrame = new Map(); for (const e of J.evlog) { if (!byFrame.has(e[0])) byFrame.set(e[0], []); byFrame.get(e[0]).push(e); }
const ev = (type, x, y) => cvEl.dispatchEvent(new H.W.PointerEvent(type, { clientX: x, clientY: y, pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
const LEAD = 0.5; let wi = 0, vw = null, hi = false; const made = [];
fs.mkdirSync(`${ROOT}/takes`, { recursive: true });
while (H.frame < total) {
  const t = (H.frame - f0) / 60, w = wins[wi];
  if (w && !hi && t >= w[0] - LEAD) { setDpr(3); hi = true; }
  for (const e of byFrame.get(H.frame) || []) ev(e[1], e[2], e[3]);
  await H.step();
  const t1 = (H.frame - f0) / 60;
  if (w && t1 > w[0] && t1 <= w[1]) { const cv = H.mainCanvas(); if (!vw) { vw = videoWriter(`${ROOT}/takes/${out}-${wi + 1}.mp4`, cv.width, cv.height, 60, 14); made.push({ k: wi + 1, from: w[0], to: w[1], w: cv.width, h: cv.height }); } await vw.write(cv.data()); }
  if (w && t1 >= w[1]) { if (vw) { await vw.end(); vw = null; } wi++; const n = wins[wi]; if (!n || n[0] - LEAD > t1 + 0.2) { setDpr(1); hi = false; } log('stretch done', w.join('-')); }
}
if (vw) await vw.end();
const st = E.G.sim ? E.G.sim.stats() : null, same = E.G.sim && E.G.sim.state === J.result && st.saved === J.stats.saved && st.broken === J.stats.broken;
log(same ? 'MATCH' : 'MISMATCH', 'result', E.G.sim && E.G.sim.state, JSON.stringify(st), 'scan', J.result, JSON.stringify(J.stats));
const ab = await H.finishAudio();
if (ab) writeWav(`${ROOT}/takes/${out}.full.wav`, ab, H.frame / 60);
for (const m of made) {
  const base = `${ROOT}/takes/${out}-${m.k}`;
  try { fs.unlinkSync(base + '.full.wav'); } catch (_) {}
  fs.symlinkSync(`${out}.full.wav`, base + '.full.wav');
  fs.writeFileSync(base + '.json', JSON.stringify({ lvl: J.lvl, name: `${out}-${m.k}`, mode: J.mode, from: m.from, to: m.to, dur: m.to - m.from, audioOffset: f0 / 60 + m.from, level: J.level, result: J.result, stats: J.stats, same, events: (J.events || []).filter((e) => e.t >= m.from && e.t <= m.to).map((e) => ({ ...e, t: e.t - m.from })) }));
}
log('done', out, made.map((m) => `${m.k}:${m.from}-${m.to} ${m.w}x${m.h}`).join(' '));
process.exit(same ? 0 : 3);
