// node music.mjs '<spec json>' <seconds> <out.wav>   e.g. '{"tune":"strut"}' 40 music/strut.wav
// Renders the game's own music (src/audio.js) off-line: no game running, no sound effects.
import fs from 'node:fs';
import * as WA from 'node-web-audio-api';
globalThis.window = undefined;
const { EGG } = await import('./paths.mjs');
const { createAudioEngine } = await import(EGG + '/src/audio.js');
const spec = JSON.parse(process.argv[2]), SEC = +process.argv[3], out = process.argv[4];
const SR = 48000, c = new WA.OfflineAudioContext(2, SR * SEC, SR);
const q = 128 / SR, STEP = Math.round(0.05 / q) * q; // a checkpoint every ~50 ms, on a render quantum
const realSuspend = c.suspend.bind(c), realResume = c.resume.bind(c), realStart = c.startRendering.bind(c);
const marks = []; for (let t = STEP; t < SEC - STEP; t += STEP) marks.push({ t, p: realSuspend(t) });
let waiters = [];
c.suspend = (at) => new Promise((res) => waiters.push({ at, res }));
c.resume = () => Promise.resolve();
c.startRendering = () => Promise.resolve(null); // the engine only tests that it exists
const eng = createAudioEngine(c, {});
eng.unlock(); eng.setSfx && eng.setSfx(false); eng.setMusic(true);
eng.music(spec); if (process.argv[5] === 'intro') eng.musicIntro();
const done = realStart();
const tick = () => new Promise((r) => setTimeout(r, 0));
for (const m of marks) {
  await m.p;
  const due = waiters.filter((w) => w.at <= m.t + 1e-6); waiters = waiters.filter((w) => w.at > m.t + 1e-6);
  for (const w of due) w.res();
  await tick(); await tick();
  await realResume();
}
const b = await done;
const L = b.getChannelData(0), R = b.getChannelData(1), n = L.length, buf = Buffer.alloc(44 + n * 4);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
let pk = 0; for (let i = 0; i < n; i++) { pk = Math.max(pk, Math.abs(L[i])); buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(L[i] * 32767))), 44 + i * 4); buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(R[i] * 32767))), 46 + i * 4); }
fs.writeFileSync(out, buf); console.log(out, 'peak', pk.toFixed(3), JSON.stringify(eng.stats()));
process.exit(0);
