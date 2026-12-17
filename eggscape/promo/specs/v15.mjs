// V15 "Under the sea": the reef world, level 82 (Under the Waves), one real run on the normal setting. Eggs float up to the hen's boat; a hermit crab tucks one in its shell.
import { ROOT, newSpec, say, sfx, hook, closing, run } from '../kit.mjs';
const F = { finger: false };
const s = newSpec('v15-under-the-sea', [
  { take: 'c82-2', from: 0.1, to: 6.0, ...F },                 // the start: eggs drift up, the hermit crab tucks one in
  { take: 'c82-3', from: 0.4, to: 2.2, ...F },                 // first egg reaches the boat
  { take: 'c82-3', from: 4.6, to: 11.4, hold: 0.6, ...F },     // second egg, the vault bursts, the result screen
]);
hook(s, 0.05, 2.2, ['Underwater,', 'eggs float *up*']);
say(s, 'pc5', 0.15, { caption: false });
say(s, 'pc7', 3.3);
sfx(s, 'whoosh', 5.92, 0.5); say(s, 'pc6', 6.2);
sfx(s, 'whoosh', 7.72, 0.4);
s.layers.push({ type: 'confetti', t0: 9.85, t1: 12.2, x: 540, y: 700, n: 150, seed: 15 }); sfx(s, 'sparkle', 9.85, 0.5);
closing(s, 12.1);
s.audio.music = [{ file: ROOT + '/music/pond.wav', from: 4.0, vol: 0.9, fadeOut: 0.8 }];
s.audio.gameVol = 0.9;
await run(s, [0.6, 1.6, 4.2, 5.4, 6.8, 9.2, 10.4, 11.6, 14.0]);
