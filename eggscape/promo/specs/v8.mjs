// V8 "Boom Guard": level 8, a perfect run on the normal setting. The guard throws bombs, portals move the eggs, all three get home.
import { ROOT, newSpec, say, sfx, hook, closing, run } from '../kit.mjs';
const F = { finger: false };
const s = newSpec('v8-boom-guard', [
  { take: 'a8-1', from: 0.3, to: 4.1, ...F, shake: [[2.3, 22, 0.45]] },   // level 8.6-12.4: warning, glow chick, portals, the bomb lands
  { take: 'a8-2', from: 0.3, to: 2.4, ...F },                              // 14.9-17.0: two eggs home
  { take: 'r8-2', from: 0.8, to: 3.5, ...F },                              // 20.8-23.5: the last catch, the vault bursts
  { take: 'r8-2', from: 3.5, to: 10.5, ...F },                             // the result screen, then the closing card
]);
hook(s, 0.05, 2.6, ['This guard', '!throws bombs!']);
say(s, 'pa1', 0.15, { caption: false });
s.layers.push({ type: 'stamp', t0: 2.35, t1: 3.4, text: 'BOOM!', color: '#ff6a3d', x: 540, y: 430, rot: -6, size: 120 }); sfx(s, 'slam', 2.35, 0.6);
sfx(s, 'whoosh', 3.78, 0.5); sfx(s, 'whoosh', 5.88, 0.5);
say(s, 'pa2', 3.95);
s.layers.push({ type: 'confetti', t0: 9.6, t1: 12.2, x: 540, y: 1250, n: 170, seed: 8 }); sfx(s, 'sparkle', 9.6, 0.5);
say(s, 'pa3', 9.9, { y: 1260 });
closing(s, 12.3);
s.audio.music = [{ file: ROOT + '/music/strut.wav', from: 6.0, vol: 0.95, fadeIn: 0.05, fadeOut: 0.8 }];
s.audio.gameVol = 0.9;
await run(s, [0.5, 1.8, 2.6, 4.5, 6.5, 8.2, 9.2, 10.6, 12.9, 14.5]);
