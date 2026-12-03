// The proof behind the player's heat (0.8.23): node tools/prove-heat.mjs <easy|medium|hard> <tier> [ids] [--depth2]
// Plays each level with the lookahead planner exactly as the Pacer would deal it at that tier (src/engine/pacer.js:
// heatK for the villains, dealLevel for the nest's one more egg) and prints one line a level. A level may only be
// played at a tier it is `won` at here: src/data/heatcaps.js is built from these lines (tools/heatcaps-from-logs.mjs).
import { solve } from './planner.mjs';
import { LEVELS } from '../src/data/levels.js';
import { HEATS, heatK, dealLevel } from '../src/engine/pacer.js';
const mode = process.argv[2] || 'medium', tier = +process.argv[3];
if (!(tier >= 0 && tier <= HEATS.top)) { console.error('tier 0..' + HEATS.top); process.exit(2); }
const idArg = process.argv.slice(4).find((a) => !a.startsWith('--'));
const ids = idArg ? idArg.split(',').map(Number) : LEVELS.map((l) => l.id);
for (const id of ids) {
  const L0 = LEVELS.find((l) => l.id === id), L = dealLevel(L0, { more: tier >= HEATS.more ? 1 : 0 }), t0 = Date.now();
  const r = solve(L, { mode, aggro: heatK(tier), depth2: process.argv.includes('--depth2') });
  const won = r.state === 'won' && r.saved >= (L.target || 1);
  console.log(`${mode} tier${tier} L${String(id).padStart(2)} ${won ? 'won' : r.state === 'won' ? 'short' : r.state} need=${L.target}/${L.eggs} saved=${r.saved}/${r.total} t=${r.t} limit=${r.limit ?? ''} moves=${r.moves} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
