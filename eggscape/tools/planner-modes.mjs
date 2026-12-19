// Run the planner on levels for one mode: node tools/planner-modes.mjs <easy|medium|hard> [ids]
import { solve } from './planner.mjs';
import { LEVELS } from '../src/data/levels.js';
const mode = process.argv[2] || 'medium';
const AG = +(process.argv.find((a) => a.startsWith('--aggro=')) || '').slice(8) || undefined; // 0.8.21: the player's heat (sim.js AGGRO), e.g. --aggro=1.36
const idArg = process.argv.slice(3).find((a) => !a.startsWith('--'));
const ids = idArg ? idArg.split(',').map(Number) : LEVELS.map((l) => l.id);
for (const id of ids) {
  const L = LEVELS.find((l) => l.id === id);
  const t0 = Date.now();
  const r = solve(L, { mode, aggro: AG, depth2: process.argv.includes('--depth2') });
  const stars = r.saved >= r.target ? (r.broken === 0 ? (r.perfect ? 3 : 2) : 1) : 0;
  console.log(`${mode}${AG ? '@' + AG : ''} L${String(id).padStart(2)} ${r.state.padEnd(7)} stars=${stars} t=${r.t} saved=${r.saved}/${r.total} moves=${r.moves} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
