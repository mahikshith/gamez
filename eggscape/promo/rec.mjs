// node rec.mjs <level> <outName> [mode] [badMoves csv] [seconds cap]
import fs from 'node:fs';
import { boot, videoWriter, writeWav } from './harness.mjs';
import { makePlayer } from './player.mjs';
import { WORK } from './paths.mjs';
const lvl = +process.argv[2], name = process.argv[3] || `L${lvl}`, mode = process.argv[4] || 'medium';
const bad = (process.argv[5] || '').split(',').filter((s) => s !== '' && s !== '-').map(Number), CAP = +(process.argv[6] || 110);
const OUT = process.env.FAST ? WORK + '/scan' : WORK + '/takes'; fs.mkdirSync(OUT, { recursive: true });
const log = (...a) => fs.writeSync(1, a.join(' ') + '\n');
const FAST = !!process.env.FAST;
const H = await boot({ fps: 60, audioSec: (FAST && !process.env.AUDIO) ? 0 : CAP + 30, w: 360, h: 640, dpr: FAST ? 1 : 3 });
for (let i = 0; i < 60; i++) await H.step();
const E = H.W.__egg;
if (!FAST) { E.perf.STEPS[0][1] = 3; E.perf.PERF.dprCap = 3; E.perf.applySettings(); }
const saveExtra = process.env.SAVE_EXTRA ? JSON.parse(process.env.SAVE_EXTRA) : null; // e.g. a worn hen outfit or egg look
{ const s0 = JSON.parse(JSON.stringify(E.save)); E.setSave({ ...s0, unlocked: 111, mode, sfx: true, music: process.env.MUSIC !== '0', ...(saveExtra ? { wallet: { ...s0.wallet, ...saveExtra } } : {}) }); }
{ // a first touch on an empty spot of the title: the game unlocks its sound on the first input
  const cvEl = H.W.document.getElementById('game'); const mk = (t) => new H.W.PointerEvent(t, { clientX: 4, clientY: 330, pointerId: 3, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true });
  cvEl.dispatchEvent(mk('pointerdown')); await H.step(); cvEl.dispatchEvent(mk('pointerup')); }
for (let i = 0; i < 5; i++) await H.step();
const cv = H.mainCanvas(); log('canvas', cv.width, cv.height, JSON.stringify(E.perfNow()));
const vw = FAST ? videoWriter(`${OUT}/${name}.mp4`, cv.width, cv.height, 60, 30) : videoWriter(`${OUT}/${name}.mp4`, cv.width, cv.height, 60, 14); // a scan keeps a small video to pick moments from
const events = []; let lastScreen = '', f0 = H.frame;
const P = makePlayer(H, { depth2: !!process.env.DEPTH2, onFrame: async () => {
  await vw.write(H.mainCanvas().data());
  const t = (H.frame - f0) / 60;
  if (E.G.screen !== lastScreen) { lastScreen = E.G.screen; events.push({ t, type: 'screen', s: lastScreen }); }
} });
// hook the sim's events as the game handles them
const hookSim = () => { const sim = E.G.sim; if (!sim || sim.__hooked) return; sim.__hooked = true; const push = sim.events.push.bind(sim.events); sim.events.push = (...evs) => { for (const e of evs) { try { events.push({ t: (H.frame - f0) / 60, type: 'sim:' + e.type, why: e.why, x: e.x, y: e.y, id: e.id, kind: e.kind }); } catch (_) {} } return push(...evs); }; };
E.start(lvl - 1);
f0 = H.frame;
await P.wait(1.2);
log('screen', E.G.screen, 'buttons', E.ui.buttons.map((b) => b.id).join(' '));
for (let k = 0; k < 8 && E.G.screen !== 'play'; k++) { const b = ['stk:gotit', 'gotit', 'inext', 'go'].find((c) => E.ui.buttons.some((x) => x.id === c)); log('press', b, E.G.screen); if (b) await P.pressButton(b); await P.wait(0.7); }
hookSim();
log('level', E.G.sim.level.id, E.G.sim.level.name, 'theme', E.G.sim.level.theme, 'time', E.G.sim.level.time, 'state', E.G.sim.state);
// the level's own intro (the clock card): let it play
for (let i = 0; i < 600 && E.G.fi && E.G.fi.run === E.G.run; i++) await P.frame();
log('intro over at', ((H.frame - f0) / 60).toFixed(2));
const tW = Date.now();
const plan = await P.play({ badMoves: bad, until: CAP, think: +(process.env.THINK || 0.12) });
log('played', plan.length, 'moves; sim', E.G.sim && E.G.sim.state, 'screen', E.G.screen, 't', ((H.frame - f0) / 60).toFixed(1), 'wall', ((Date.now() - tW) / 1000).toFixed(0));
// let the ending play out: result screen and its celebration
const tEnd = (H.frame - f0) / 60;
while ((H.frame - f0) / 60 < tEnd + 9 && (H.frame - f0) / 60 < CAP + 20) await P.frame();
log('end screen', E.G.screen, 'stats', JSON.stringify(E.G.sim ? E.G.sim.stats() : null));
await vw.end();
const dur = (H.frame - f0) / 60;
const ab = await H.finishAudio();
// audio starts at frame 0 of the page; the video starts at f0
if (ab) { writeWav(`${OUT}/${name}.full.wav`, ab, (H.frame) / 60); }
fs.writeFileSync(`${OUT}/${name}.json`, JSON.stringify({ lvl, name, mode, bad, dur, audioOffset: f0 / 60, level: { id: E.G.sim.level.id, name: E.G.sim.level.name, theme: E.G.sim.level.theme }, result: E.G.sim.state, stats: E.G.sim.stats(), plan, events, saveExtra, f0, endFrame: H.frame, evlog: P.evlog, track: P.track, logs: H.logs.slice(0, 20) }));
log('done', name, 'dur', dur.toFixed(1), 'logs', H.logs.length, H.logs.slice(0, 3).join(' | ').slice(0, 600));
process.exit(0);
