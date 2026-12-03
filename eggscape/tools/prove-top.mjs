// The whole proof of the player's heat for one mode (0.8.23): node tools/prove-top.mjs <easy|medium|hard> [ids]
// For each level: (1) as built (tier 1) with the plain planner, then the deeper one if that gives up: every level must
// be won here, or its line says UNPROVEN and its clock or the level needs another look; (2) from the mode's top tier
// down to 2, exactly as the Pacer deals it (heatK for the villains, dealLevel for the nest's one more egg), until the
// planner wins: that tier is the level's cap. One "cap" line a level; tools/heatcaps-from-logs.mjs builds
// src/data/heatcaps.js from them. A level with no cap line is played at tier 1.
import { solve } from './planner.mjs';
import { LEVELS } from '../src/data/levels.js';
import { HEATS, heatK, dealLevel } from '../src/engine/pacer.js';
const mode = process.argv[2] || 'medium', top = HEATS.mode[mode] ?? HEATS.top;
const ids = process.argv[3] ? process.argv[3].split(',').map(Number) : LEVELS.map((l) => l.id);
const play = (L0, tier, depth2) => {
  const L = dealLevel(L0, { more: tier >= HEATS.more ? 1 : 0 }), t0 = Date.now(), r = solve(L, { mode, aggro: heatK(tier), depth2 });
  const won = r.state === 'won' && r.saved >= (L.target || 1);
  console.log(`  ${mode} L${L0.id} tier${tier}${depth2 ? ' depth2' : ''} ${won ? 'won' : r.state === 'won' ? 'short' : r.state} need=${L.target}/${L.eggs} saved=${r.saved}/${r.total} t=${r.t} clock=${L.time} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  return won;
};
for (const id of ids) {
  const L0 = LEVELS.find((l) => l.id === id);
  if (!(play(L0, 1, false) || play(L0, 1, true))) { console.log(`cap ${mode} L${id} UNPROVEN`); continue; }
  let cap = 1;
  for (let t = top; t >= 2; t--) if (play(L0, t, false)) { cap = t; break; }
  console.log(`cap ${mode} L${id} ${cap}`);
}
