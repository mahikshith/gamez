// V4 "Sound on": level 4 Windmill, a perfect run. No voice: only the game's own sounds and music.
import { ROOT, newSpec, say, sfx, hook, closing, run } from '../kit.mjs';
const F = { finger: false };
const s = newSpec('v4-sound-on', [
  { take: 'w4', from: 5.6, to: 11.0, ...F },      // first turns, the glow chick hatches, an egg drops through the swirl
  { take: 'w4', from: 15.4, to: 17.5, ...F, zoom: [[0, 1.12, 540, 1350], [2.1, 1.12, 540, 1350]] },
  { take: 'w4', from: 19.2, to: 22.1, ...F, zoom: [[0, 1.12, 540, 1350], [2.9, 1.12, 540, 1350]] },
  { take: 'w4', from: 24.2, to: 27.55, ...F, zoom: [[0, 1.12, 540, 1350], [2.2, 1.12, 540, 1350], [2.9, 1, 540, 960]] },
  { take: 'w4', from: 27.6, to: 32.4, ...F },
]);
hook(s, 0.05, 2.6, ['*Sound on.*', '3 eggs. ~0 cracks.~']);
s.layers.push({ type: 'badge', t0: 5.5, t1: 7.4, text: 'Egg *1*', y: 300 }, { type: 'badge', t0: 7.6, t1: 10.3, text: 'Egg *2*', y: 300 }, { type: 'badge', t0: 10.5, t1: 12.45, text: 'Egg *3*', y: 300 });
s.layers.push({ type: 'confetti', t0: 12.65, t1: 15.4, x: 540, y: 1300, n: 170, seed: 8 }); sfx(s, 'sparkle', 12.65, 0.4);
closing(s, 16.0, { vo: false });
s.audio.music = [{ file: ROOT + '/music/strut.wav', from: 37.0, vol: 0.5, fadeOut: 0.8 }];
s.audio.gameVol = 1.25;
await run(s, [0.6, 3.0, 6.5, 8.5, 11.5, 12.9, 14.5, 17.5]);
