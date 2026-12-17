// V20 "The last boss": level 111, The Clockwork Owl, played through on the normal setting by the game's own bot, with the robot
// egg look and the royal outfit worn (the save was given them as owned and worn). The owl drops gears, a beetle, a jack-in-the-box
// and a spider join in; the eggs pick up five power-ups. One egg breaks, three get home, the boss is beaten.
// Six stretches of the one run, in order (takes m111-1 to m111-5, replayed touch for touch).
import { ROOT, newSpec, say, sfx, hook, closing, run } from '../kit.mjs';
const F = { finger: false };
const s = newSpec('v20-the-last-boss', [
  { take: 'm111-1', from: 0.0, to: 4.6, ...F },    // 0.00 level 9.3-13.9: two power-ups picked up, the owl drops a gear
  { take: 'm111-1', from: 5.9, to: 10.1, ...F },   // 4.60 level 15.2-19.4: the spin power-up, thorns smashed
  { take: 'm111-2', from: 0.5, to: 1.9, ...F },    // 8.80 level 25.1-26.5: an egg breaks on a thorn
  { take: 'm111-4', from: 0.4, to: 4.3, ...F },    // 10.20 level 41.2-45.1: stone shell, two eggs home, each one hits the owl
  { take: 'm111-4', from: 5.2, to: 8.5, ...F },    // 14.10 level 46.0-49.3: phase three: a spider spins a web (the game's own label there reads "Snake incoming!")
  { take: 'm111-5', from: 0.4, to: 3.3, ...F },    // 17.40 level 52.8-55.7: the third egg home, the boss is beaten
  { take: 'm111-5', from: 3.3, to: 7.9, ...F },    // 20.30 the result screen, then the closing card
]);
hook(s, 0.05, 1.75, ['The *final boss*', 'brought !backup!']);
say(s, 'r1', 0.12, { caption: false });
say(s, 'r2', 1.9);
s.layers.push({ type: 'badge', t0: 3.3, t1: 4.55, text: '*Robot eggs*', y: 345 });
sfx(s, 'whoosh', 4.58, 0.5); say(s, 'r3', 6.2);
sfx(s, 'whoosh', 8.78, 0.45); say(s, 'r4', 8.85, { y: 1260 });
sfx(s, 'whoosh', 10.18, 0.5); say(s, 'r5', 12.4, { y: 1260 });
sfx(s, 'whoosh', 14.08, 0.5); say(s, 'r6', 14.3);
sfx(s, 'whoosh', 17.38, 0.5);
s.layers.push({ type: 'confetti', t0: 19.3, t1: 21.2, x: 540, y: 1250, n: 170, seed: 8 }); sfx(s, 'sparkle', 19.3, 0.5);
say(s, 'r7', 19.35, { y: 1260 });
closing(s, 21.4);
s.audio.music = [{ file: ROOT + '/music/strut.wav', from: 20.0, vol: 0.9, fadeIn: 0.05, fadeOut: 0.8 }];
s.audio.gameVol = 0.95;
await run(s, [0.5, 1.6, 2.6, 3.9, 5.3, 7.0, 8.2, 9.5, 10.8, 12.0, 13.5, 14.8, 16.3, 17.8, 19.3, 20.6, 22.5, 24.5]);
