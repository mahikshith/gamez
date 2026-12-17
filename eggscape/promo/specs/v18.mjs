// V18 "Egg looks": one stretch of level 8 (Boom Guard, normal setting, the bot's own perfect run) replayed touch for touch
// with four egg looks worn, the same second shown in each look, then the golden eggs rolling home full screen (take g8).
// Then the shop's egg page, where each look shows its perk.
// The save was given the looks as owned and worn (takes d8a, d8b, d8e, d8f, g8) and coins for the shop (take ds).
import { ROOT, newSpec, say, sfx, hook, closing, run } from '../kit.mjs';
const F = { finger: false }, Z = [[0, 1.9, 440, 1330], [9, 1.9, 440, 1330]];
const s = newSpec('v18-egg-looks', [
  { take: 'd8a-1', from: 0.1, to: 1.0, ...F, zoom: Z },    // 0.00 golden
  { take: 'd8b-1', from: 0.0, to: 0.9, ...F, zoom: Z },    // 0.90 bauble (the same second, a moment later)
  { take: 'd8e-1', from: 0.05, to: 0.95, ...F, zoom: Z },  // 1.80 treasure map
  { take: 'd8f-1', from: 0.05, to: 0.95, ...F, zoom: Z },  // 2.70 dino
  { take: 'ds', from: 7.95, to: 10.0, ...F },              // 3.60 the shop's egg page: each look with its perk
  { take: 'g8-2', from: 1.1, to: 4.1, ...F },              // 5.65 golden again, full screen (level 13.6-16.6): two eggs home
  { take: 'g8-3', from: 1.5, to: 4.1, ...F },              // 8.65 (level 21.0-23.6): the last catch, the vault bursts
  { take: 'g8-3', from: 4.1, to: 7.5, ...F },              // 11.25 the result screen, then the closing card
]);
hook(s, 0.05, 3.5, ['Same level.', '*4 egg looks*'], { y: 300 });
say(s, 'pd7', 0.12, { caption: false });
for (const t of [0.9, 1.8, 2.7]) sfx(s, 'whoosh', t - 0.03, 0.35);
sfx(s, 'whoosh', 3.57, 0.45); sfx(s, 'whoosh', 5.62, 0.45); sfx(s, 'whoosh', 8.62, 0.4);
say(s, 'pd8', 3.75, { y: 430, size: 58 });
say(s, 'pd13', 5.8, { y: 430 });
s.layers.push({ type: 'confetti', t0: 10.95, t1: 12.35, x: 540, y: 1250, n: 150, seed: 4 }); sfx(s, 'sparkle', 10.95, 0.5);
closing(s, 12.4);
s.audio.music = [{ file: ROOT + '/music/strut.wav', from: 6.0, vol: 0.5, fadeIn: 0.1, fadeOut: 0.8 }];
s.audio.gameVol = 1.1;
await run(s, [0.5, 1.3, 2.2, 3.2, 4.6, 6.4, 7.8, 9.4, 10.6, 11.6, 14.0]);
