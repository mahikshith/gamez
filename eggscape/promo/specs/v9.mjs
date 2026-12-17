// V9 "Power-ups": five real pick-ups from five levels, each under its in-game name. All played on the normal setting.
import { ROOT, newSpec, say, sfx, hook, closing, run } from '../kit.mjs';
const F = { finger: false };
const s = newSpec('v9-power-ups', [
  { take: 'w3', from: 6.7, to: 8.8, ...F, zoom: [[0, 1.12, 540, 760], [2.1, 1.12, 540, 760]] },     // level 3: the twin orb clones an egg
  { take: 'w12', from: 13.0, to: 15.0, ...F },                                                        // level 12: freeze
  { take: 'w3', from: 12.9, to: 14.7, ...F, zoom: [[0, 1.12, 540, 900], [1.8, 1.12, 540, 900]] },   // level 3: the red flame burns the thorn
  { take: 'w32', from: 14.8, to: 16.6, ...F, zoom: [[0, 1.1, 540, 1250], [1.8, 1.1, 540, 1250]] },  // level 32: stone shell
  { take: 'w4', from: 7.5, to: 9.4, ...F },                                                           // level 4: the glow chick hatches
  { take: 'w12', from: 35.0, to: 38.6, ...F },                                                        // level 12's result screen under the closing card
]);
const T = [0, 2.1, 4.1, 5.9, 7.7, 9.6];
hook(s, 0.05, 1.9, ['*Power-ups*', 'change everything']);
say(s, 'pa7', 0.15, { caption: false });
const tag = (i, text, color) => { s.layers.push({ type: 'stamp', t0: T[i] + 0.35, t1: T[i + 1] - 0.1, text, color, x: 540, y: 1075, rot: -4, size: 96 }); sfx(s, 'slam', T[i] + 0.35, 0.45); if (i) sfx(s, 'whoosh', T[i] - 0.02, 0.45); };
s.layers.push({ type: 'stamp', t0: 1.0, t1: 2.0, text: 'TWIN ORB', color: '#ffd23f', x: 540, y: 1075, rot: -4, size: 96 }); sfx(s, 'slam', 1.0, 0.45);
tag(1, 'FREEZE', '#7fe0ff'); tag(2, 'RED FLAME', '#ff6a3d'); tag(3, 'STONE SHELL', '#c9c9d6'); tag(4, 'GLOW CHICK', '#fff06a');
say(s, 'pa8', 1.75, { size: 58 });
say(s, 'pa9', 7.85, { size: 58 });
closing(s, 9.75, { sub: '~29 power-ups~ to find' });
s.audio.music = [{ file: ROOT + '/music/strut.wav', from: 6.0, vol: 0.95, fadeIn: 0.05, fadeOut: 0.8 }];
s.audio.gameVol = 0.9;
await run(s, [0.6, 1.5, 2.9, 4.8, 6.6, 8.5, 10.4, 12.5]);
