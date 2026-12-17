// V17 "Dress your hen": hen outfits on the shop's dial, one bought with in-game coins, then level 8
// (Boom Guard, normal setting, the bot's own perfect run) replayed touch for touch with four outfits worn, zoomed on the hen by the nest,
// then the end of the same run full screen with the pirate outfit worn (take g8).
// The save was given coins (take dh) and, for the level clips, the outfit and egg look as owned and worn (takes d8a to d8d, g8).
import { ROOT, newSpec, say, sfx, hook, closing, run } from '../kit.mjs';
const F = { finger: false }, Z = [[0, 2.2, 900, 1400], [9, 2.2, 900, 1400]];
const s = newSpec('v17-dress-your-hen', [
  { take: 'dh', from: 7.95, to: 9.95, ...F },     // 0.00 outfits turn past on the dial, ending on the pirate
  { take: 'dh', from: 9.98, to: 12.18, ...F },    // 2.00 bought with coins: the game's own reveal
  { take: 'd8a-1', from: 1.4, to: 3.2, ...F, zoom: Z },    // 4.20 level 8 played with the pirate outfit worn: the hen by the nest
  { take: 'd8b-1', from: 0.05, to: 0.95, ...F, zoom: Z },  // 6.00 ... the firefighter
  { take: 'd8c-1', from: 0.05, to: 0.95, ...F, zoom: Z },  // 6.90 ... the royal robe
  { take: 'd8d-1', from: 0.05, to: 0.95, ...F, zoom: Z },  // 7.80 ... the diver
  { take: 'g8-2', from: 1.1, to: 4.1, ...F },              // 8.70 full screen, pirate again (level 13.6-16.6): two eggs home
  { take: 'g8-3', from: 1.5, to: 4.1, ...F },              // 11.70 (level 21.0-23.6): the last catch, the vault bursts
  { take: 'g8-3', from: 4.1, to: 7.5, ...F },              // 14.30 the result screen, then the closing card
]);
hook(s, 0.05, 1.9, ['Dress your *hen*']);
say(s, 'pd4', 0.12, { caption: false });
sfx(s, 'slam', 2.02, 0.4); s.layers.push({ type: 'confetti', t0: 2.3, t1: 4.1, x: 540, y: 900, n: 120, seed: 9 }); sfx(s, 'sparkle', 2.3, 0.35);
sfx(s, 'whoosh', 4.19, 0.4); sfx(s, 'whoosh', 5.99, 0.35); sfx(s, 'whoosh', 6.89, 0.35); sfx(s, 'whoosh', 7.79, 0.35); sfx(s, 'whoosh', 8.68, 0.45); sfx(s, 'whoosh', 11.68, 0.4);
say(s, 'pd9', 4.35, { y: 560, size: 60 });
say(s, 'pd12', 8.85, { y: 430 });
s.layers.push({ type: 'confetti', t0: 14.0, t1: 15.4, x: 540, y: 1250, n: 150, seed: 8 }); sfx(s, 'sparkle', 14.0, 0.5);
closing(s, 15.45);
s.audio.music = [{ file: ROOT + '/music/strut.wav', from: 37.0, vol: 0.5, fadeIn: 0.1, fadeOut: 0.8 }];
s.audio.gameVol = 1.1;
await run(s, [1.0, 3.2, 5.0, 6.4, 7.3, 8.2, 9.6, 11.2, 12.6, 14.2, 15.0, 17.0]);
