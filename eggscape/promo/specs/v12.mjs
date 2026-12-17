// V12 "Boss fight": level 91, King Crab, one real run on the normal setting. The claw reaches in, gets stuck,
// an egg hits it, and two of the four eggs get home, which clears the level (one star).
import { ROOT, newSpec, say, sfx, hook, closing, run } from '../kit.mjs';
const F = { finger: false };
const s = newSpec('v12-boss-king-crab', [
  { take: 'b91-1', from: 0.1, to: 3.0, ...F },                              // the crab winds up under the rings
  { take: 'b91-2', from: 0.2, to: 2.0, ...F },                              // first egg home: the boss takes a hit
  { take: 'b91-3', from: 0.3, to: 5.0, ...F, shake: [[4.1, 14, 0.3]] },     // the claw reaches in, gets stuck, an egg hits it
  { take: 'b91-4', from: 0.2, to: 6.0, ...F },                              // second egg home, level cleared
]);
hook(s, 0.05, 2.3, ['*Boss* fight', 'The King Crab']);
say(s, 'pb10', 0.15, { caption: false });
sfx(s, 'whoosh', 2.82, 0.5);
sfx(s, 'whoosh', 4.62, 0.5); say(s, 'pb11', 5.7, { y: 1560 });
sfx(s, 'slam', 8.8, 0.4);
sfx(s, 'whoosh', 9.32, 0.5); sfx(s, 'riser', 9.4, 0.3, [1.2]);
say(s, 'pb12', 10.0, { y: 860 });
s.layers.push({ type: 'confetti', t0: 10.8, t1: 13.0, x: 540, y: 1300, n: 160, seed: 12 }); sfx(s, 'sparkle', 10.8, 0.5);
closing(s, 12.4);
s.audio.music = [{ file: ROOT + '/music/pond.wav', from: 2.0, vol: 0.9, fadeOut: 0.8 }];
s.audio.gameVol = 0.9;
await run(s, [0.9, 3.6, 6.4, 8.9, 10.6, 14.0]);
