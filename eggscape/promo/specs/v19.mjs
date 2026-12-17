// V19 "Villain Brawl": level 12 played through on the normal setting by the game's own bot, with the galaxy egg look and the
// firefighter outfit worn (the save was given them as owned and worn). Two snakes and a bomb-throwing guard; the eggs pick up
// the red flame. All five eggs get home. Four stretches of the one run, in order (takes m12-1 to m12-4, replayed touch for touch).
import { ROOT, newSpec, say, sfx, hook, closing, run } from '../kit.mjs';
const F = { finger: false };
const s = newSpec('v19-villain-brawl', [
  { take: 'm12-1', from: 0.4, to: 6.2, ...F, shake: [[5.1, 20, 0.4]] },  // 0.00 level 6.5-12.3: the red flame, thorns burn, a snake drops in, the bomb lands
  { take: 'm12-2', from: 0.3, to: 5.0, ...F },                            // 5.80 level 19.0-23.7: both snakes prowl, a second bomb, venom burns a curtain away
  { take: 'm12-3', from: 0.4, to: 4.7, ...F },                            // 10.50 level 28.3-32.6: venom again, three eggs home
  { take: 'm12-4', from: 0.3, to: 5.0, ...F },                            // 14.80 level 48.8-53.5: the last two home, the vault bursts
  { take: 'm12-4', from: 5.0, to: 9.6, ...F },                            // 19.50 the result screen, then the closing card
]);
hook(s, 0.05, 2.0, ['Too many', '!villains?!']);
say(s, 'q1', 0.12, { caption: false });
s.layers.push({ type: 'badge', t0: 2.2, t1: 4.3, text: '*Galaxy eggs*', y: 345 });
say(s, 'q2', 2.25);
say(s, 'q3', 4.25, { y: 1260 });
s.layers.push({ type: 'stamp', t0: 5.1, t1: 5.8, text: 'BOOM!', color: '#ff6a3d', x: 540, y: 430, rot: -6, size: 120 }); sfx(s, 'slam', 5.1, 0.6);
sfx(s, 'whoosh', 5.78, 0.5); say(s, 'q4', 6.0);
sfx(s, 'whoosh', 10.48, 0.5); say(s, 'q5', 13.45);
sfx(s, 'whoosh', 14.78, 0.5);
s.layers.push({ type: 'confetti', t0: 18.6, t1: 20.4, x: 540, y: 1250, n: 170, seed: 8 }); sfx(s, 'sparkle', 18.6, 0.5);
say(s, 'q6', 18.7, { y: 1260 });
closing(s, 20.5);
s.audio.music = [{ file: ROOT + '/music/strut.wav', from: 6.0, vol: 0.9, fadeIn: 0.05, fadeOut: 0.8 }];
s.audio.gameVol = 0.95;
await run(s, [0.5, 1.5, 3.0, 4.6, 5.4, 7.0, 8.8, 10.0, 11.5, 13.6, 14.4, 16.0, 17.6, 18.8, 19.8, 21.5, 23.5]);
