// V1 "Zero cracks": level 12 Villain Brawl, a perfect run. Cold open on the snake and the bomb.
import { ROOT, newSpec, say, sfx, hook, closing, run } from '../kit.mjs';
const F = { finger: false };
const s = newSpec('v1-zero-cracks', [
  { take: 'w12', from: 9.45, to: 12.65, ...F, shake: [[2.17, 22, 0.45]], zoom: [[0, 1.06, 540, 700], [3.2, 1, 540, 700]] },   // snake slides in, bomb thrown, bang
  { take: 'w12', from: 13.0, to: 15.2, ...F },                                         // second snake, freeze
  { take: 'w12', from: 19.5, to: 22.6, ...F, shake: [[0.78, 18, 0.4]] },                // bomb again, venom
  { take: 'w12', from: 26.9, to: 34.7, ...F, zoom: [[0, 1, 540, 960], [2.6, 1, 540, 960], [3.3, 1.22, 540, 1300, 'out'], [6.6, 1.22, 540, 1300], [7.2, 1, 540, 960]] }, // the run home: five saves, vault bursts
  { take: 'w12', from: 35.0, to: 41.4, ...F },                                         // stars, then the closing card over them
]);
hook(s, 0.05, 3.0, ['*5 eggs.* !2 snakes.!', '~0 cracks?~']);
say(s, 'a1', 0.15, { caption: false });
sfx(s, 'whoosh', 3.08, 0.5); sfx(s, 'whoosh', 5.28, 0.5); sfx(s, 'whoosh', 8.38, 0.5);
s.layers.push({ type: 'stamp', t0: 4.3, t1: 5.25, text: 'FREEZE!', color: '#7fe0ff', x: 540, y: 430, rot: -6, size: 110 }); sfx(s, 'slam', 4.3, 0.6);
say(s, 'a2', 5.6);
sfx(s, 'riser', 10.3, 0.4, [1.6]);
s.layers.push({ type: 'badge', t0: 8.6, t1: 11.6, text: 'All *5* still alive', y: 300 });
s.layers.push({ type: 'confetti', t0: 15.5, t1: 18.2, x: 540, y: 1250, n: 170, seed: 5 }); sfx(s, 'sparkle', 15.5, 0.5);
say(s, 'a3', 17.2, { y: 1260 });
closing(s, 19.6);
s.audio.music = [{ file: ROOT + '/music/strut.wav', from: 6.0, vol: 0.95, fadeIn: 0.05, fadeOut: 0.8 }];
s.audio.gameVol = 0.9;
await run(s, [0.4, 1.5, 2.3, 4.1, 6.0, 9.0, 12.5, 14.0, 15.8, 17.6, 20.0, 20.6, 22.0]);
