// V16 "The shop": the game's own shop, filmed off-screen with real touches (takes dh and ds from shoprec.mjs), then real play:
// level 8 (Boom Guard, normal setting, the bot's own perfect run) replayed touch for touch with the pirate outfit and golden eggs worn (take g8).
// The save was given in-game coins so things could be shown and bought with coins. No real-money button is pressed.
import { ROOT, newSpec, say, sfx, hook, closing, run } from '../kit.mjs';
const F = { finger: false };
const s = newSpec('v16-the-shop', [
  { take: 'ds', from: 1.8, to: 3.45, ...F },     // 0.00 the shop's first page
  { take: 'ds', from: 3.55, to: 4.85, ...F },    // 1.65 power-ups on the dial
  { take: 'dh', from: 8.45, to: 9.95, ...F },    // 2.95 hen outfits on the dial, ending on the pirate
  { take: 'dh', from: 9.98, to: 12.18, ...F },   // 4.45 the pirate outfit bought with coins: the game's own reveal
  { take: 'ds', from: 9.5, to: 10.7, ...F },     // 6.65 egg looks on the dial
  { take: 'g8-2', from: 1.1, to: 4.1, ...F },    // 7.85 level 8 with them worn (level 13.6-16.6): two eggs home
  { take: 'g8-3', from: 1.5, to: 4.1, ...F },    // 10.85 (level 21.0-23.6): the last catch, the vault bursts
  { take: 'g8-3', from: 4.1, to: 8.25, ...F },   // 13.45 the result screen, then the closing card
]);
hook(s, 0.05, 1.6, ['This game has', 'a *whole shop*']);
say(s, 'pd1', 0.12, { caption: false });
for (const t of [1.62, 2.92, 6.62]) sfx(s, 'whoosh', t, 0.35);
s.layers.push({ type: 'badge', t0: 1.85, t1: 2.9, text: '*Power-ups*', y: 345 }, { type: 'badge', t0: 3.1, t1: 4.4, text: '*Hen outfits*', y: 345 }, { type: 'badge', t0: 6.8, t1: 7.8, text: '*Egg looks*', y: 345 });
sfx(s, 'slam', 4.47, 0.4); s.layers.push({ type: 'confetti', t0: 4.75, t1: 6.6, x: 540, y: 900, n: 120, seed: 5 }); sfx(s, 'sparkle', 4.75, 0.35);
say(s, 'pd3', 4.75, { y: 1420, size: 58 });
sfx(s, 'whoosh', 7.82, 0.5);
say(s, 'pd10', 7.95, { y: 430 });
sfx(s, 'whoosh', 10.83, 0.4);
s.layers.push({ type: 'confetti', t0: 13.1, t1: 14.6, x: 540, y: 1250, n: 150, seed: 8 }); sfx(s, 'sparkle', 13.1, 0.5);
say(s, 'pd11', 13.15, { y: 1260 });
closing(s, 14.65);
s.audio.music = [{ file: ROOT + '/music/strut.wav', from: 20.0, vol: 0.5, fadeIn: 0.1, fadeOut: 0.8 }];
s.audio.gameVol = 1.1;
await run(s, [0.8, 2.3, 3.7, 5.5, 7.2, 8.6, 10.2, 12.0, 13.4, 14.3, 16.5]);
