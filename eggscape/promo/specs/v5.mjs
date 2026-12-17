// V5 "One rule": a fast tour of what the levels throw at the eggs. Clips from five real runs (levels 3, 32, 19, 4, 12).
import { ROOT, newSpec, say, sfx, hook, closing, run } from '../kit.mjs';
const F = { finger: false };
const s = newSpec('v5-one-rule', [
  { take: 'w3', from: 8.3, to: 10.5, ...F, shake: [[1.07, 16, 0.35]] },   // a shell cracks on the thorns
  { take: 'w32', from: 6.3, to: 9.3, ...F },                              // ice level
  { take: 'w32', from: 28.5, to: 31.9, ...F },                            // snake closing in while two eggs get home
  { take: 'w19', from: 10.2, to: 13.4, ...F },                            // the monkey
  { take: 'w4', from: 9.2, to: 11.1, ...F },                              // portals
  { take: 'w12', from: 30.3, to: 34.9, ...F, zoom: [[0, 1, 540, 960], [0.3, 1.14, 540, 1300, 'out'], [3.5, 1.14, 540, 1300], [4.1, 1, 540, 960]] }, // five eggs home
  { take: 'w12', from: 35.0, to: 38.4, ...F },
]);
hook(s, 0.05, 2.1, ['*One rule.*', "Don't !crack! the egg"]);
say(s, 'e1', 0.1, { caption: false });
sfx(s, 'slam', 1.07, 0.35);
sfx(s, 'whoosh', 2.12, 0.5); say(s, 'e3', 2.45);
sfx(s, 'whoosh', 5.12, 0.5); say(s, 'e2', 5.45);
sfx(s, 'whoosh', 8.52, 0.5); say(s, 'e6', 8.85);
sfx(s, 'whoosh', 11.72, 0.5); say(s, 'e7', 11.95);
sfx(s, 'whoosh', 13.62, 0.5); sfx(s, 'riser', 13.7, 0.3, [1.2]);
say(s, 'e5', 14.0);
s.layers.push({ type: 'confetti', t0: 17.2, t1: 19.8, x: 540, y: 1300, n: 170, seed: 5 }); sfx(s, 'sparkle', 17.2, 0.5);
closing(s, 18.5);
s.audio.music = [{ file: ROOT + '/music/strut.wav', from: 6.0, vol: 0.95, fadeOut: 0.8 }];
s.audio.gameVol = 0.85;
await run(s, [0.5, 1.3, 3.2, 4.5, 6.2, 7.9, 9.5, 11.0, 12.6, 15.0, 17.4, 20.5]);
