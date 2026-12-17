// V10 "Meet the villains": five villains from five real runs on the normal setting
// (levels 18, 35, 34, 52, 63): the frog, the penguin, the octopus, the lava salamander and the eagle.
import { ROOT, newSpec, say, sfx, hook, closing, run } from '../kit.mjs';
const F = { finger: false };
const s = newSpec('v10-meet-the-villains', [
  { take: 'b18-1', from: 0.3, to: 3.2, ...F, zoom: [[0, 1.3, 430, 1060], [2.9, 1.3, 430, 1060]] }, // the frog gulps an egg
  { take: 'b35-1', from: 0.5, to: 3.3, ...F },   // the penguin slides in and shoves the eggs
  { take: 'b34-1', from: 2.6, to: 5.5, ...F },   // the octopus reaches in
  { take: 'b52-1', from: 0.1, to: 2.9, ...F },   // the lava salamander: an egg cracks, thorns burn
  { take: 'b63-1', from: 0.8, to: 7.2, ...F },   // the eagle dives at the eggs
]);
hook(s, 0.05, 1.5, ['Everyone wants', 'your *eggs*']);
say(s, 'pb1', 0.1, { caption: false });
const names = [['frog', 'pb2', 1.6, 2.8], ['penguin', 'pb3', 3.05, 5.6], ['octopus', 'pb4', 5.85, 8.5], ['salamander', 'pb5', 8.75, 11.3], ['eagle', 'pb6', 11.55, 14.6]];
for (const [n, k, t0, t1] of names) { s.layers.push({ type: 'badge', t0, t1, text: `The *${n}*`, y: 500, size: 64 }); say(s, k, t0 + 0.1, { caption: false }); }
for (const t of [2.9, 5.7, 8.6, 11.4]) sfx(s, 'whoosh', t - 0.08, 0.5);
closing(s, 14.9);
s.audio.music = [{ file: ROOT + '/music/strut.wav', from: 6.0, vol: 0.95, fadeOut: 0.8 }];
s.audio.gameVol = 0.9;
await run(s, [0.8, 2.2, 4.2, 7.2, 10.0, 13.2, 16.5]);
