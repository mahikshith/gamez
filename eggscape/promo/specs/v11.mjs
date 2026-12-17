// V11 "The octopus": level 34 (Duck Creek), one real run on the normal setting. The octopus reaches in and
// carries eggs off; two of the three eggs still get home.
import { ROOT, newSpec, say, sfx, hook, closing, run } from '../kit.mjs';
const F = { finger: false };
const s = newSpec('v11-octopus', [
  { take: 'b34-1', from: 0.35, to: 7.35, ...F, zoom: [[0, 1, 540, 960], [2.6, 1, 540, 960], [3.3, 1.22, 700, 1500, 'out'], [6.4, 1.22, 700, 1500], [7.0, 1, 540, 960]] },
  { take: 'b34-2', from: 0.3, to: 7.9, ...F },
]);
hook(s, 0.05, 2.3, ['It *steals* eggs']);
say(s, 'pb7', 0.25, { caption: false });
sfx(s, 'whoosh', 2.5, 0.45);
sfx(s, 'whoosh', 7.0, 0.5); sfx(s, 'riser', 7.1, 0.3, [1.2]);
say(s, 'pb9', 9.7, { y: 820 });
s.layers.push({ type: 'confetti', t0: 9.5, t1: 11.8, x: 540, y: 1300, n: 150, seed: 11 }); sfx(s, 'sparkle', 9.5, 0.5);
closing(s, 12.0);
s.audio.music = [{ file: ROOT + '/music/frozen.wav', from: 2.0, vol: 0.9, fadeOut: 0.8 }];
s.audio.gameVol = 0.9;
await run(s, [0.9, 4.8, 10.2, 13.6]);
