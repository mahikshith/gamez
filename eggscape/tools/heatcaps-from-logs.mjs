// node tools/heatcaps-from-logs.mjs <log files of tools/prove-top.mjs...> [--write] [--date=YYYY-MM-DD]
// Builds src/data/heatcaps.js from the proofs' `cap <mode> L<id> <tier|UNPROVEN>` lines (0.8.23). Without --write it
// prints the table and what it found; with --write it rewrites the file. It refuses to write unless all three modes
// have a line for all 60 levels, or --missing-as-built is given: a level with no line is then filed at tier 1 (the
// level as built) and listed in HEAT_UNRUN.
//
// UNPROVEN: prove-top counts a level as won only when the sim says 'won'. A run that ends in play with the nest's
// goal already met is a win all the same (a saved egg cannot be lost, and when the clock runs out with the goal met
// the level is won: sim.js, the fuse): such a level is filed at tier 1, "goal met". A level with no such line stays
// at tier 1 too (the level as built is the lowest the table can say) and is listed in HEAT_UNPROVEN: it needs a
// look at its clock or its villains before a release.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEATS } from '../src/engine/pacer.js';
import { LEVELS } from '../src/data/levels.js';

const args = process.argv.slice(2), files = args.filter((a) => !a.startsWith('--')), write = args.includes('--write'), asBuilt = args.includes('--missing-as-built');
const date = (args.find((a) => a.startsWith('--date=')) || '').slice(7) || new Date().toISOString().slice(0, 10);
if (!files.length) { console.log('usage: node tools/heatcaps-from-logs.mjs <logs...> [--write] [--date=YYYY-MM-DD]'); process.exit(1); }
const MODES = ['easy', 'medium', 'hard'], cap = {}, met = {}, clash = [];
for (const m of MODES) { cap[m] = {}; met[m] = {}; }
for (const f of files) for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
  let q = line.match(/^cap (\w+) L(\d+) (\d+|UNPROVEN)\s*$/);
  if (q && cap[q[1]]) { const [, m, id, v] = q, n = v === 'UNPROVEN' ? 0 : +v; if (cap[m][id] != null && cap[m][id] !== n) clash.push(`${m} L${id}: ${cap[m][id]} and ${n}`); cap[m][id] = Math.max(cap[m][id] ?? 0, n); continue; }
  q = line.match(/^\s+(\w+) L(\d+) tier1(?: depth2)? play need=(\d+)\/\d+ saved=(\d+)\/\d+/);
  if (q && met[q[1]] && +q[4] >= +q[3]) met[q[1]][q[2]] = 1;
}
const out = {}, unproven = {}, goal = {}, unrun = {}; let missing = 0;
for (const m of MODES) {
  const top = HEATS.mode[m] ?? HEATS.top; out[m] = {}; unproven[m] = []; goal[m] = []; unrun[m] = [];
  for (const L of LEVELS) {
    let c = cap[m][L.id];
    if (c == null) { missing++; unrun[m].push(L.id); if (!asBuilt) continue; c = 1; }
    if (c === 0) { c = 1; (met[m][L.id] ? goal[m] : unproven[m]).push(L.id); }
    if (c < top) out[m][L.id] = c;
  }
  console.log(`${m}: ${Object.keys(cap[m]).length}/60 levels, top tier ${top}, ${Object.keys(out[m]).length} under the top, goal met in play ${JSON.stringify(goal[m])}, UNPROVEN ${JSON.stringify(unproven[m])}, not run ${JSON.stringify(unrun[m])}`);
}
if (clash.length) console.log('two different caps for: ' + clash.join('; ') + ' (the higher one is taken)');
const row = (o) => '{ ' + Object.keys(o).map(Number).sort((a, b) => a - b).map((k) => `${k}: ${o[k]}`).join(', ') + ' }';
const text = `import { midOf } from '../road.js';
// THE PLAYER'S HEAT, proven (0.8.21). The Pacer raises the villains' heat for a player who wins with ease
// (src/engine/pacer.js HEATS, aggroFor; src/sim/sim.js AGGRO). A level may only be played at a heat the planner has won
// it at. BUILT BY tools/heatcaps-from-logs.mjs from the lines of tools/prove-top.mjs (all three modes, all 60 levels):
// do not edit by hand. The table lists, per mode, the levels the planner did NOT win at the mode's top tier (Easy ${HEATS.mode.easy},
// Medium ${HEATS.mode.medium}, Hard ${HEATS.mode.hard}), with the highest tier it did win them at. A level missing here is proven at the top.
// Rerun the proofs after any change to a villain, a level or a clock.
export const HEAT_TOP = ${HEATS.top};
// ${date} proofs. Filed at tier 1 because the nest's goal was met while the planner was still in play (a win: saved
// eggs stay saved): ${MODES.map((m) => `${m} ${goal[m].join(', ') || 'none'}`).join('; ')}.
export const HEAT_CAP = {
${MODES.map((m) => `  ${m}: ${row(out[m])},`).join('\n')}
};
// the levels the planner did not win even as built (they are played at tier 1; the Pacer still eases them after losses)
export const HEAT_UNPROVEN = { ${MODES.map((m) => `${m}: [${unproven[m].join(', ')}]`).join(', ')} };
// the levels whose proof was not run (played at tier 1, the level as built, until it is)
export const HEAT_UNRUN = { ${MODES.map((m) => `${m}: [${unrun[m].join(', ')}]`).join(', ')} };
// 2026-12-15 the ids above are on the road the proofs were run on (HEAT_ROAD levels). The 111-level road (2026-12-13)
// renumbered the levels: a 60-road table is read through road.js midOf (before, new level 14 got old level 14's cap:
// the World 1 bosses were held at tier 1-2 whatever the player's heat). A level the proofs never saw (a trail level) is
// played as built (tier 1) until it is proven.
export const HEAT_ROAD = ${LEVELS.length};
export const heatCap = (id, mode) => { const k = HEAT_ROAD === 60 ? midOf(id) : id; if (!k) return 1; const c = (HEAT_CAP[mode] || {})[k]; return c == null ? HEAT_TOP : c; };
`;
if (!write) { console.log(text); process.exit(missing && !asBuilt ? 2 : 0); }
if (missing && !asBuilt) { console.log(`NOT written: ${missing} level/mode pairs have no cap line yet`); process.exit(2); }
fs.writeFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/data/heatcaps.js'), text);
console.log('src/data/heatcaps.js written');
