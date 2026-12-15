// THE ENDLESS FORGE: difficulty yardstick: the repo's own hardness (tools/planner-curve.mjs) plus time slack and egg margin, for hand-built
// levels and the endless levels kept. node compare.mjs <root> <proof.json> <out.json> [ids]
const [root, proofF, outF, idsArg] = process.argv.slice(2);
const { fork } = await import('node:child_process');
const { readFileSync, writeFileSync } = await import('node:fs');
if (process.argv[2] === '--one') {
  const { root: R, L } = JSON.parse(process.argv[3]);
  const { solve } = await import(R + '/tools/planner.mjs');
  const { hardness } = await import(R + '/tools/planner-curve.mjs');
  const p = solve(L), h = solve(L, { mode: 'hard' });
  const stars = p.state === 'won' ? (p.broken === 0 ? (p.perfect ? 3 : 2) : 1) : 0;
  const c = { stars, plannerT: p.t, moves: p.moves, hard: h.state === 'won' ? (h.broken === 0 ? 2 : 1) : 0 };
  process.stdout.write(JSON.stringify({ ...c, med: `${p.state} ${p.saved}/${p.total}`, hardRes: `${h.state} ${h.saved}/${h.total}`, margin: p.saved - (L.target || 1), slack: +(p.t / (L.time || 999)).toFixed(2), hardness: +hardness(c).toFixed(1) }) + '\n');
  process.exit(0);
}
const { LEVELS } = await import(root + '/src/data/levels.js');
const { dealTrail } = await import(root + '/src/trail.js');
const jobs = [];
const ids = (idsArg || '100,101,102,103,104,105,106,107,108,109,110,111').split(',').map(Number);
for (const id of ids) { const L = LEVELS.find((l) => l.id === id); jobs.push({ kind: 'hand', id, name: L.name, trail: !!L.trail, boss: !!(L.boss || L.bossFight), time: L.time, target: L.target, eggs: L.eggs, L }); }
const P = JSON.parse(readFileSync(proofF, 'utf8'));
for (const q of P.levels || []) if (!q.gap) { const L = dealTrail({ ...q.spec, at: { w: 9, k: 0 } }, q.id); delete L.trail; jobs.push({ kind: 'endless', id: q.id, name: q.spec.name, time: L.time, target: L.target, eggs: L.eggs, L }); }
const run = (j) => new Promise((res) => { const p = fork(new URL(import.meta.url).pathname, ['--one', JSON.stringify({ root, L: j.L })], { stdio: ['ignore', 'pipe', 'inherit', 'ipc'] }); let b = ''; p.stdout.on('data', (d) => (b += d)); const k = setTimeout(() => p.kill('SIGKILL'), 600000); p.on('exit', () => { clearTimeout(k); try { res(JSON.parse(b.trim().split('\n').pop())); } catch (_) { res({ err: 'timeout' }); } }); });
const out = []; let i = 0;
await Promise.all([0, 1, 2, 3].map(async () => { while (i < jobs.length) { const j = jobs[i++]; const r = await run(j); const { L, ...meta } = j; out.push({ ...meta, ...r }); console.log(JSON.stringify(out[out.length - 1])); } }));
out.sort((a, b) => a.id - b.id); writeFileSync(outF, JSON.stringify(out, null, 1));
