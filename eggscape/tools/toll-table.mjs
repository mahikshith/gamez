// The world toll's table (src/engine/mint.js TOLL.wins), built from the Mint's own model, never by hand.
// node tools/toll-table.mjs            prints the model and the table
// node tools/toll-table.mjs --write    writes TOLL.wins into src/engine/mint.js
// mykee (2026-12-05 00:57): "make it scarce. Users need to come to store to buy things and spend or atleast watch ads."
// The toll in front of world k+1 is TOLL.share of what a TYPICAL player earns by PLAYING world k, in typical wins:
//   wins     every road level of world k won at the first try, two stars, the level's goal of eggs home, online
//            (the Mint's win row and online share; a hard level pays its share more)
//   chests   the star chests those stars open (two a level and the side quest's two bonus stars, counted from the start)
//   boss     the world's boss treasure(s)
//   side     its side quest won once (the Mint's sideQuest.first)
// Not counted: videos, spins, the daily chest, the Daily Vault, replays (they are not the world's play). The same for
// every player: nothing here reads a purse, a heat, a purchase or a video.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as M from '../src/engine/mint.js';
import * as E from '../src/economy.js';
import { LEVELS } from '../src/data/levels.js';
import { HARD_IDS } from '../src/sim/sim.js';
import { sizeOf, WORLD_N, worldOfId } from '../src/road.js';
import * as SQ from '../src/side.js';

const STARS = 2, SIDE_STARS = 2;
// the typical player's play coins for world k (0-based): { wins, chests, boss, side, total }
export function worldPlay(k) {
  E.setPlatform(false);
  const Lw = LEVELS.filter((L) => worldOfId(L.id) === k);
  const wins = Lw.reduce((a, L) => { const c = E.levelCoins({ stars: STARS, saved: L.target || 1, eggs: 3, hard: HARD_IDS.includes(L.id) }).total; return a + c + M.onlineBonus(c); }, 0);
  const side = SQ.SIDE.some((q) => q.w === k) ? M.FAUCETS.sideQuest.first : 0;
  const perWorld = STARS * sizeOf(k) + (side ? SIDE_STARS : 0), before = Array.from({ length: k }, (_, j) => STARS * sizeOf(j) + (SQ.SIDE.some((q) => q.w === j) ? SIDE_STARS : 0)).reduce((a, b) => a + b, 0);
  const c0 = Math.min(E.CHEST_COUNT, Math.floor(before / E.STARS_PER_CHEST)), c1 = Math.min(E.CHEST_COUNT, Math.floor((before + perWorld) / E.STARS_PER_CHEST));
  let chests = 0; for (let i = c0; i < c1; i++) chests += M.chestCoins(i);
  const boss = E.BOSS_TREASURE_IDS.filter((b) => worldOfId(b) === k).reduce((a, b) => a + E.bossTreasure(b).coins, 0);
  return { wins, chests, boss, side, total: wins + chests + boss + side };
}
// the table: the toll in front of world k+1, in typical wins (to 0.05), for k = 0 .. WORLD_N - 2
// 2026-12-12 (the 111-level road: the Farm holds 15 levels, the Wild Woods 16, the others 10): a world's play is counted
// as a ten-level world's (its coins a level x 10), so the long first worlds do not price world 2 and 3 above the rest;
// and the toll never falls along the road (each at least the one before: a later world is never cheaper to enter)
export function tollTable() {
  const W = M.typicalWin(); let top = 0;
  return Array.from({ length: WORLD_N - 1 }, (_, k) => { const t = Math.round((M.TOLL.share * (worldPlay(k).total * 10) / sizeOf(k) * 20) / W) / 20; top = Math.max(top, t); return top; });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const T = tollTable(), W = M.typicalWin();
  console.log(`typical win ${W}; toll share ${M.TOLL.share}`);
  for (let k = 0; k < WORLD_N - 1; k++) { const P = worldPlay(k); console.log(`world ${k + 1}: wins ${P.wins} + chests ${P.chests} + boss ${P.boss} + side ${P.side} = ${P.total} play coins -> toll in front of world ${k + 2}: ${T[k]} wins = ${Math.round((T[k] * W) / M.TOLL.step) * M.TOLL.step} coins`); }
  const line = `  wins: [${T.join(', ')}],`;
  console.log(line);
  if (process.argv.includes('--write')) {
    const p = new URL('../src/engine/mint.js', import.meta.url), src = readFileSync(p, 'utf8'), out = src.replace(/^ {2}wins: \[[^\]]*\],$/m, line);
    if (out === src) console.log('(the table is already the model\'s)'); else { writeFileSync(p, out); console.log('written to src/engine/mint.js'); }
  }
}
