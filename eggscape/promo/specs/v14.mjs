// V14 "The chicks": special chicks that hatch from orbs. Real play from level 4 (glow chick) and level 63 (drill chick), plus the game's own "New chick!" cards.
import { ROOT, newSpec, say, sfx, hook, closing, run } from '../kit.mjs';
const F = { finger: false };
const s = newSpec('v14-chicks', [
  { take: 'w4', from: 7.4, to: 10.0, ...F },                    // an egg rolls over the yellow orb: a glow chick hatches
  { take: 'c40-1', from: 0.05, to: 1.0, hold: 0.6, ...F },                  // the game's Drill Chick card
  { take: 'c63-2', from: 0.3, to: 3.0, ...F },                  // a drill chick hatches and drills in level 63
  { take: 'c63-1', from: 0.05, to: 0.8, hold: 0.8, ...F },                  // Twister Chick card
  { take: 'c82-1', from: 0.05, to: 0.8, hold: 0.7, ...F },                  // Sticky Chick card
  { take: 'c52b-1', from: 0.05, to: 0.95, hold: 0.3, ...F },                 // Decoy Chick card
  { take: 'w4', from: 25.2, to: 29.2, ...F },                   // level 4 ends: the last egg home
]);
hook(s, 0.05, 2.3, ['Some orbs', 'hatch a *chick*']);
say(s, 'pc3', 0.15, { caption: false });
for (const t of [2.6, 4.15, 6.85, 8.4, 9.85, 11.05]) sfx(s, 'whoosh', t + 0.02, 0.45);
for (const t of [2.6, 6.85, 8.4, 9.85]) sfx(s, 'pop', t + 0.12, 0.4, [900]);
say(s, 'pc4', 4.4, { y: 1420 });
s.layers.push({ type: 'confetti', t0: 12.3, t1: 14.5, x: 540, y: 1300, n: 150, seed: 14 }); sfx(s, 'sparkle', 12.3, 0.5);
closing(s, 12.75);
s.audio.music = [{ file: ROOT + '/music/strut.wav', from: 6.0, vol: 0.9, fadeOut: 0.8 }];
s.audio.gameVol = 0.9;
await run(s, [3.9, 7.0, 8.3, 9.7, 10.9, 11.2]);
