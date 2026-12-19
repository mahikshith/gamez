// The proof of the star trails' levels (0.8.23): node tools/prove-trail.mjs [easy,medium,hard] [ids]
// Every trail level must be won by the planner as built, in every mode (the plain planner, then the deeper one).
// One line a run; "TRAIL PROVEN <mode> <id>" or "TRAIL UNPROVEN <mode> <id>". Exit 1 when any is unproven.
import { solve } from './planner.mjs';
import { TRAILS } from '../src/trail.js';
const modes = (process.argv[2] || 'easy,medium,hard').split(','), ids = process.argv[3] ? process.argv[3].split(',').map(Number) : null;
let bad = 0;
for (const T of TRAILS) for (const L of T.levels) {
  if (ids && !ids.includes(L.id)) continue;
  for (const mode of modes) {
    let ok = false;
    for (const depth2 of [false, true]) {
      const t0 = Date.now(), r = solve(L, { mode, aggro: 1, depth2 }), won = (r.state === 'won' || r.state === 'play') && r.saved >= (L.target || 1);
      console.log(`  ${mode} T${L.id} ${L.name}${depth2 ? ' depth2' : ''} ${r.state} need=${L.target}/${L.eggs} saved=${r.saved}/${r.total} t=${r.t} clock=${L.time} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
      if (won) { ok = true; break; }
    }
    console.log(`TRAIL ${ok ? 'PROVEN' : 'UNPROVEN'} ${mode} ${L.id}`); if (!ok) bad++;
  }
}
process.exit(bad ? 1 : 0);
