// The level clocks, cut for everyone (0.8.23, mykee 2026-12-03 17:41: "why should we always make it 1 minute? make it
// challenging, reduce the time; only then users will use coins to increase the time").
//   node tools/retime.mjs <planner log> [--write]
// Reads the as-built Medium planner run (node tools/planner-modes.mjs medium: one "medium L<id> won ... t=<s>" line a
// level), sets every level's `time` from how long that good win took, and brings a time goal back under the new clock.
// The same clock for every player: nothing here reads who is playing. Easy and Hard scale it at run time (x1.6, x0.8).
// After a rewrite: prove every level again (tools/prove-heat.mjs, all modes) and rebuild src/data/heatcaps.js.
// The planner times it was last run with are kept in tools/retime-times.json.
import fs from 'node:fs';
export const CLOCK = { firstX: 1.8, firstAdd: 8, first: 5, x: 1.5, add: 6, min: 20, firstMin: 30, goalGap: 10 };
// A clock the rule would cut too far: Hard runs on 0.8 of it. Level 52's Hard win takes 97.3 s (the proof at 115 s lost,
// at 140 s won: 2026-12-03), so its clock does not go under 140.
export const FLOOR = { 52: 140 };
const r5 = (v) => Math.round(v / 5) * 5;
export const clockFor = (id, t) => Math.max(id <= CLOCK.first ? CLOCK.firstMin : CLOCK.min, r5(id <= CLOCK.first ? t * CLOCK.firstX + CLOCK.firstAdd : t * CLOCK.x + CLOCK.add));
if (process.argv[1] && process.argv[1].endsWith('retime.mjs')) {
  const log = process.argv[2], write = process.argv.includes('--write');
  const T = log.endsWith('.json') ? JSON.parse(fs.readFileSync(log, 'utf8')) : {};
  if (!log.endsWith('.json')) for (const l of fs.readFileSync(log, 'utf8').split('\n')) { const m = /^medium L\s*(\d+) won .* t=([\d.]+)/.exec(l); if (m) T[+m[1]] = +m[2]; }
  const file = new URL('../src/data/levels.js', import.meta.url);
  let src = fs.readFileSync(file, 'utf8'), n = 0;
  const out = [];
  src = src.replace(/(\bid: (\d+), [^\n]*?\btime: )(\d+)([^\n]*)/g, (all, pre, id, old, rest) => {
    id = +id; old = +old;
    if (!old || T[id] == null) { out.push(`L${id}: kept ${old}${old ? ' (no planner time)' : ' (no clock)'}`); return all; }
    const t = Math.min(old, Math.max(FLOOR[id] || 0, clockFor(id, T[id]))); // a clock is only ever cut here
    let note = '';
    rest = rest.replace(/(bonus: \{kind: "time", s: )(\d+)/, (b, p, s) => { const s2 = Math.min(+s, t - CLOCK.goalGap); if (s2 !== +s) note = `, time goal ${s} -> ${s2}`; return p + s2; });
    n++; out.push(`L${id}: planner ${T[id]}s, clock ${old} -> ${t}${note}`);
    return pre + t + rest;
  });
  console.log(out.join('\n')); console.log(`${n} clocks set${write ? '' : ' (dry run: add --write)'}`);
  if (write) { fs.writeFileSync(file, src); fs.writeFileSync(new URL('./retime-times.json', import.meta.url), JSON.stringify(T)); }
}
