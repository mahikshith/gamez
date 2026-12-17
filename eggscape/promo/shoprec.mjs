// node shoprec.mjs <outName> <script>   records the game's own shop (and other menu screens) off-screen with real touches.
// LO=1: small and silent, prints the buttons after each step and saves pictures to shopx/ (to plan a script).
// The save is given in-game coins so things can be shown and bought with coins. No real-money button is pressed.
import fs from 'node:fs';
import { boot, videoWriter, writeWav } from './harness.mjs';
import { makePlayer } from './player.mjs';
const name = process.argv[2] || 'shop', LO = !!process.env.LO;
const steps = (process.argv[3] || '').split(/\s+/).filter(Boolean);
import { WORK } from './paths.mjs';
const OUT = WORK + '/takes';
const log = (...a) => fs.writeSync(1, a.join(' ') + '\n');
const H = await boot({ fps: 60, audioSec: LO ? 0 : 150, w: 360, h: 640, dpr: LO ? 1.5 : 3 });
for (let i = 0; i < 60; i++) await H.step();
const E = H.W.__egg;
if (!LO) { E.perf.STEPS[0][1] = 3; E.perf.PERF.dprCap = 3; E.perf.applySettings(); }
const s0 = JSON.parse(JSON.stringify(E.save));
const extra = process.env.SAVE_EXTRA ? JSON.parse(process.env.SAVE_EXTRA) : {};
E.setSave({ ...s0, unlocked: 111, sfx: true, music: false, seen: { ...(s0.seen || {}), shopOpen: 1 }, wallet: { ...s0.wallet, coins: +(process.env.COINS || 25000), ...extra } });
{ const cvEl = H.W.document.getElementById('game'); const mk = (t) => new H.W.PointerEvent(t, { clientX: 4, clientY: 330, pointerId: 3, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true });
  cvEl.dispatchEvent(mk('pointerdown')); await H.step(); cvEl.dispatchEvent(mk('pointerup')); }
for (let i = 0; i < 5; i++) await H.step();
const cv = H.mainCanvas(); log('canvas', cv.width, cv.height);
const vw = LO ? { write: async () => {}, end: async () => {} } : videoWriter(`${OUT}/${name}.mp4`, cv.width, cv.height, 60, 14);
let f0 = H.frame; const marks = [];
const P = makePlayer(H, { onFrame: async () => { await vw.write(H.mainCanvas().data()); } });
const T = () => ((H.frame - f0) / 60);
const btns = () => E.ui.buttons.map((b) => b.id + '@' + Math.round(b.x + b.w / 2) + ',' + Math.round(b.y + b.h / 2)).join(' ');
let n = 0;
const snap = (tag) => { if (LO) fs.writeFileSync(`shopx/${name}-${String(n++).padStart(2, '0')}-${tag.replace(/[^a-z0-9]/gi, '_')}.png`, H.mainCanvas().toBuffer('image/png')); };
f0 = H.frame;
await P.wait(0.8);
// steps: w:<sec>  b:<button id or prefix*>  swipe:<x0>,<y0>,<x1>,<y1>,<sec>  tap:<x>,<y>  snap
for (const st of steps) {
  const [k, ...rest] = st.split(':'); const v = rest.join(':');
  if (k === 'w') await P.wait(+v);
  else if (k === 'b') { const id = v.endsWith('*') ? (E.ui.buttons.find((q) => q.id.startsWith(v.slice(0, -1))) || {}).id : v; const ok = id && await P.pressButton(id); marks.push({ t: T(), type: 'press', id: id || v, ok: !!ok }); log(T().toFixed(2), 'press', v, '->', id, ok, 'screen', E.G.screen, 'tab', E.G.storeTab, 'coins', E.save.wallet.coins); }
  else if (k === 'tap') { const [x, y] = v.split(',').map(Number); await P.tapAt(x, y, 5); marks.push({ t: T(), type: 'tap', x, y }); }
  else if (k === 'swipe') { const [x0, y0, x1, y1, sec] = v.split(',').map(Number); const W = H.W, c = W.document.getElementById('game'); const ev = (type, x, y) => c.dispatchEvent(new W.PointerEvent(type, { clientX: x, clientY: y, pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
    P.ptr.x = x0; P.ptr.y = y0; P.ptr.down = true; ev('pointerdown', x0, y0); await P.frame(); const N = Math.max(2, Math.round((sec || 0.3) * 60)); for (let i = 1; i <= N; i++) { const u = i / N, e = 1 - Math.pow(1 - u, 2); P.ptr.x = x0 + (x1 - x0) * e; P.ptr.y = y0 + (y1 - y0) * e; ev('pointermove', P.ptr.x, P.ptr.y); await P.frame(); } ev('pointerup', P.ptr.x, P.ptr.y); P.ptr.down = false; await P.frame(); marks.push({ t: T(), type: 'swipe' }); }
  if (LO && k !== 'w') { await P.wait(0.9); log('   buttons:', btns()); log('   wallet:', JSON.stringify({ c: E.save.wallet.coins, hen: E.save.wallet.henSkin, hens: E.save.wallet.henSkins, skin: E.save.wallet.skin, skins: E.save.wallet.skins, owned: E.save.wallet.owned }), 'detail', E.G.detail, 'got', !!E.G.got); snap(st); }
}
await P.wait(0.5);
await vw.end();
const dur = T();
if (!LO) { const ab = await H.finishAudio(); if (ab) writeWav(`${OUT}/${name}.full.wav`, ab, H.frame / 60);
  fs.writeFileSync(`${OUT}/${name}.json`, JSON.stringify({ name, dur, audioOffset: f0 / 60, level: { id: 0, name: 'Shop', theme: 'shop' }, result: 'menu', stats: {}, events: [], marks, wallet: E.save.wallet })); }
log('done', name, 'dur', dur.toFixed(1), 'logs', H.logs.length, H.logs.slice(0, 2).join(' | ').slice(0, 400));
process.exit(0);
