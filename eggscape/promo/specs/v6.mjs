// V6 "Five for five": a six-second loop from level 12. Five eggs land one after another, then the vault bursts.
import { ROOT, newSpec, say, sfx, hook, closing, run } from '../kit.mjs';
const s = newSpec('v6-five-for-five-loop', [
  { take: 'w12', from: 28.6, to: 35.0, finger: false, zoom: [[0, 1.1, 540, 1250], [4.9, 1.1, 540, 1250], [5.5, 1, 540, 960]] },
]);
hook(s, 0.05, 1.9, ['Count the *eggs*'], { y: 500 });
s.layers.push({ type: 'stamp', t0: 5.3, t1: 6.4, text: '5 / 5', color: '#8be35a', x: 540, y: 470, rot: -7, size: 150 }); sfx(s, 'slam', 5.3, 0.5);
s.layers.push({ type: 'confetti', t0: 5.3, t1: 6.5, x: 540, y: 1300, n: 150, seed: 3 });
s.audio.music = [{ file: ROOT + '/music/strut.wav', from: 6.0, vol: 0.8, fadeIn: 0.08, fadeOut: 0.25 }];
s.audio.gameVol = 1.1;
await run(s, [0.6, 2.5, 4.4, 5.6]);
