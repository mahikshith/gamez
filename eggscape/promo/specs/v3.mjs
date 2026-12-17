// V3 "How it plays": level 3 Duck Pond, one whole level without a cut, explained in seven short lines.
import { ROOT, newSpec, say, sfx, hook, closing, run } from '../kit.mjs';
const F = { finger: false };
const s = newSpec('v3-how-it-plays', [
  { take: 'w3', from: 5.55, to: 25.12, ...F, shake: [[3.82, 16, 0.4]], zoom: [[0, 1, 540, 960], [15.2, 1, 540, 960], [15.9, 1.16, 540, 1500, 'out'], [18.5, 1.16, 540, 1500], [19.2, 1, 540, 960]] },
  { take: 'w3', from: 25.15, to: 31.0, ...F },
]);
hook(s, 0.05, 2.8, ['Get *every egg*', 'to the ~nest~']);
say(s, 'd1', 0.15, { caption: false });
say(s, 'd2', 3.0);
sfx(s, 'slam', 3.82, 0.5);
say(s, 'd4b', 4.5); say(s, 'd5', 6.5);
say(s, 'd8', 8.6);
say(s, 'd3', 11.3);
say(s, 'd6', 14.3);
sfx(s, 'riser', 15.3, 0.35, [1.3]);
s.layers.push({ type: 'confetti', t0: 18.5, t1: 21.2, x: 540, y: 1350, n: 170, seed: 9 }); sfx(s, 'sparkle', 18.5, 0.5);
say(s, 'd10', 18.75, { y: 1040 });
closing(s, 21.5);
s.audio.music = [{ file: ROOT + '/music/pond.wav', from: 2.0, vol: 0.9, fadeOut: 0.8 }];
s.audio.gameVol = 0.9;
await run(s, [0.5, 3.3, 3.9, 5.0, 9.8, 12.0, 16.8, 17.4, 18.9, 20.5, 23.5]);
