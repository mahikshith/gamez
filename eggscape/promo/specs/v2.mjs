// V2 "Looks easy": level 2 Haystacks. A real failed run (every egg lost on the thorns), then a real second run that gets all three home.
import { ROOT, newSpec, say, sfx, hook, closing, run } from '../kit.mjs';
const F = { finger: false };
const s = newSpec('v2-looks-easy', [
  { take: 'w2', from: 8.0, to: 12.9, ...F, shake: [[2.18, 20, 0.4], [2.97, 16, 0.35]] },      // the fail: thorns take all three
  { take: 'w2win', from: 8.3, to: 11.6, ...F },                                              // second run: grab the flame
  { take: 'w2win', from: 14.2, to: 17.6, ...F, shake: [[1.83, 12, 0.3]] },                   // burn the thorns, two close calls
  { take: 'w2win', from: 19.8, to: 25.62, ...F, zoom: [[0, 1, 540, 960], [0.5, 1, 540, 960], [1.1, 1.15, 540, 1450, 'out'], [4.3, 1.15, 540, 1450], [4.9, 1, 540, 960]] }, // all three home
  { take: 'w2win', from: 25.7, to: 31.5, ...F },
]);
hook(s, 0.05, 2.1, ['This level', '*looks easy*']);
say(s, 'b1', 0.12, { caption: false });
say(s, 'b2', 2.45, { y: 1240, size: 76 });
s.layers.push({ type: 'stamp', t0: 3.2, t1: 4.85, text: '0 / 3', color: '#ff5a4d', x: 540, y: 470, rot: -7, size: 150 }); sfx(s, 'slam', 3.2, 0.6); sfx(s, 'fall', 3.75, 0.7);
say(s, 'b7', 3.45, { caption: false });
sfx(s, 'whoosh', 4.78, 0.6);
s.layers.push({ type: 'badge', t0: 4.95, t1: 8.1, text: 'Same level. *Try 2*', y: 300 });
say(s, 'b6', 5.05);
sfx(s, 'whoosh', 8.1, 0.45);
say(s, 'd8', 8.5);
sfx(s, 'whoosh', 11.5, 0.45); sfx(s, 'riser', 11.6, 0.35, [1.1]);
s.layers.push({ type: 'confetti', t0: 16.4, t1: 19.2, x: 540, y: 1300, n: 170, seed: 4 }); sfx(s, 'sparkle', 16.4, 0.5);
s.layers.push({ type: 'stamp', t0: 16.45, t1: 17.4, text: '3 / 3', color: '#8be35a', x: 540, y: 760, rot: -7, size: 150 }); sfx(s, 'slam', 16.45, 0.5);
say(s, 'b8', 16.6, { y: 1040 });
closing(s, 19.5);
s.audio.music = [{ file: ROOT + '/music/strut.wav', from: 22.0, vol: 0.95, fadeOut: 0.8 }];
s.audio.musicShape = [[0, 1], [3.7, 1], [3.9, 0], [4.8, 0], [5.0, 1]];
s.audio.gameVol = 0.9;
await run(s, [0.6, 2.3, 3.0, 4.3, 5.6, 9.0, 10.2, 13.0, 15.4, 16.7, 21.5]);
