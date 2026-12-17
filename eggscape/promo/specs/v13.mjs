// V13 "Worlds": a fast tour of nine of the game's ten worlds. Every clip is a real run by the test bot on the normal setting
// (levels 12, 19, 32, 50, 52, 63, 82, 92, 102). Some of those runs ended in a loss; the clips only show a moment of each world.
import { ROOT, newSpec, say, sfx, hook, closing, run } from '../kit.mjs';
const F = { finger: false };
const W = [ // take, from, to, label
  ['w12', 30.3, 32.5, null],
  ['w19', 10.4, 12.0, 'World 2 *Wild Woods*'],
  ['w32', 29.0, 30.6, 'World 3 *Frozen Lake*'],
  ['c50-2', 0.5, 2.1, 'World 4 *Crystal Caves*'],
  ['c52-1', 0.9, 2.5, 'World 5 *Volcano*'],
  ['c63-3', 0.6, 2.2, 'World 6 *Storm Peaks*'],
  ['c82-2', 2.3, 3.9, 'World 8 *Coral Reef*'],
  ['c92-1', 1.3, 2.9, 'World 9 *Gator Bayou*'],
  ['c102-1', 0.6, 2.2, 'World 10 *Shape Lab*'],
];
const s = newSpec('v13-worlds', [...W.map(([take, from, to]) => ({ take, from, to, ...F })), { take: 'w12', from: 33.3, to: 36.9, hold: 0.4, ...F }]);
hook(s, 0.05, 2.1, ['Every world,', '*new trouble*'], { y: 720 });
say(s, 'pc1', 0.15, { caption: false });
let t = 0;
W.forEach(([, from, to, label], i) => { if (label) { s.layers.push({ type: 'badge', t0: t + 0.08, t1: t + (to - from) - 0.08, text: label, y: 300 }); sfx(s, 'whoosh', t + 0.02, 0.45); sfx(s, 'pop', t + 0.1, 0.35, [700 + i * 60]); } t += to - from; });
say(s, 'pc2', 13.5);
sfx(s, 'whoosh', t + 0.02, 0.5);
s.layers.push({ type: 'confetti', t0: t + 0.6, t1: t + 3, x: 540, y: 1300, n: 160, seed: 13 }); sfx(s, 'sparkle', t + 0.6, 0.5);
closing(s, t + 1.0, { sub: '~10 worlds.~ 111 levels' });
s.audio.music = [{ file: ROOT + '/music/strut.wav', from: 6.0, vol: 0.95, fadeOut: 0.8 }];
s.audio.gameVol = 0.8;
await run(s, [0.8, 3.0, 4.6, 6.2, 7.8, 9.4, 11.0, 12.6, 14.2, 15.4, 17.5]);
