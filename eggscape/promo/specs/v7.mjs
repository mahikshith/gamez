// V7 "Not just circles": hexagon rings (level 5 Honeycomb) and square rings (level 9 Square Dance), both on the normal setting.
import { ROOT, newSpec, say, sfx, hook, closing, run } from '../kit.mjs';
const F = { finger: false };
const s = newSpec('v7-not-just-circles', [
  { take: 'a5-1', from: 0.4, to: 3.2, ...F },   // level 5, 6.0-8.8: hexagon rings, the glow egg hatches
  { take: 'a5-2', from: 0.5, to: 2.1, ...F },   // 23.3-24.9: an egg drops home
  { take: 'a9-1', from: 1.5, to: 3.75, ...F },  // level 9, 4.9-7.15: square rings (after the level's own intro card)
  { take: 'a9-2', from: 2.6, to: 5.0, ...F },   // 30.2-32.6: three eggs home in a row
  { take: 'a9-3', from: 1.0, to: 2.9, ...F },   // 36.2-38.1: the vault bursts
  { take: 'a9-3', from: 2.9, to: 7.9, ...F },   // the result screen, then the closing card
]);
const T = [0, 2.8, 4.4, 6.65, 9.05, 10.95];
hook(s, 0.05, 2.1, ['The rings', "*aren't round*"]);
say(s, 'pa4', 0.15, { caption: false });
s.layers.push({ type: 'stamp', t0: 2.0, t1: 4.3, text: 'HEXAGONS', color: '#ffd23f', x: 540, y: 1075, rot: -4, size: 100 }); sfx(s, 'slam', 2.0, 0.5);
sfx(s, 'whoosh', T[1] - 0.02, 0.45); sfx(s, 'whoosh', T[2] - 0.02, 0.5); sfx(s, 'whoosh', T[3] - 0.02, 0.45); sfx(s, 'whoosh', T[4] - 0.02, 0.45);
s.layers.push({ type: 'stamp', t0: T[2] + 0.25, t1: T[3] - 0.1, text: 'SQUARES', color: '#8be35a', x: 540, y: 1075, rot: 4, size: 100 }); sfx(s, 'slam', T[2] + 0.25, 0.5);
say(s, 'pa5', 3.75, { caption: false });
say(s, 'pa6', T[3] + 0.2);
s.layers.push({ type: 'confetti', t0: 11.25, t1: 12.9, x: 540, y: 1250, n: 150, seed: 11 }); sfx(s, 'sparkle', 11.25, 0.5);
closing(s, 12.55);
s.audio.music = [{ file: ROOT + '/music/strut.wav', from: 6.0, vol: 0.95, fadeIn: 0.05, fadeOut: 0.8 }];
s.audio.gameVol = 0.9;
await run(s, [4.6, 5.4, 6.4, 7.6]);
