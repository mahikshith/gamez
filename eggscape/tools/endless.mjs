// THE ENDLESS FORGE's prover (src/endless.js writes recipes for levels 112 on; this plays them and keeps what the planner wins).
//   node tools/endless.mjs build <count> [--out=file.json] [--alts=4] [--cap=300] [--seed=N]
//       walks levels 112 .. 111 + count in order. Each level's candidates play Medium first (with the fair-start check:
//       left alone 6 s, no egg cracks or breaks); the first winner sets its clock (planner's Medium time x 1.45, 35 to
//       95 s) and must then win Easy, Medium and Hard on that clock. The next level's candidates follow from the one kept
//       (no shared vault, villain, rule or shape with it). Writes the file after every level (a stopped run resumes).
//   node tools/endless.mjs show <n>        level 111 + n's candidates, nothing played
//   node tools/endless.mjs worker <json>   one play -> one JSON line
// Experimental: nothing here ships. No boosters, no coins, no save.
import { fork } from 'node:child_process';
import { writeFileSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const [cmd, arg] = process.argv.slice(2);
const opt = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };

if (cmd === 'worker') {
  const { spec, id, mode, time, plain } = JSON.parse(arg);
  const { dealTrail } = await import('../src/trail.js');
  const { solve } = await import('./planner.mjs');
  const { idleHarm } = await import('../src/forge.js');
  const L = dealTrail({ ...spec, time, at: { w: 9, k: 0 } }, id);
  delete L.trail;
  const harm = await idleHarm(L, mode);
  if (harm) { process.stdout.write(JSON.stringify({ mode, won: false, state: 'unfair start (' + harm + ')', saved: 0, total: L.eggs, t: 0 }) + '\n'); process.exit(0); }
  let out = null;
  for (const depth2 of plain ? [false] : [false, true]) {
    const t0 = Date.now(), r = solve(L, { mode, aggro: 1, depth2 }), won = (r.state === 'won' || r.state === 'play') && r.saved >= (L.target || 1);
    out = { mode, won, depth2, state: r.state, saved: r.saved, total: r.total, t: r.t, secs: Math.round((Date.now() - t0) / 1000) };
    if (won) break;
  }
  process.stdout.write(JSON.stringify(out) + '\n');
  process.exit(0);
}

const { endless, budgetOf, FIRST_ID } = await import('../src/endless.js');
const { FORGED } = await import('../src/data/forged.js');
const CAP = +opt('cap', 300), ALTS = +opt('alts', 12), SEED = +opt('seed', 0xe66), OUT = opt('out', 'endless-proof.json');
const play = (spec, id, mode, time, plain = false) => new Promise((res) => {
  const p = fork(fileURLToPath(import.meta.url), ['worker', JSON.stringify({ spec, id, mode, time, plain })], { stdio: ['ignore', 'pipe', 'inherit', 'ipc'] });
  let buf = '', late = false; p.stdout.on('data', (d) => { buf += d; });
  const kill = setTimeout(() => { late = true; p.kill('SIGKILL'); }, CAP * 1000);
  p.on('exit', () => { clearTimeout(kill); if (late) return res({ mode, won: false, state: 'timeout' }); try { res(JSON.parse(buf.trim().split('\n').pop())); } catch (_) { res({ mode, won: false, state: 'crash' }); } });
});
const clockOf = (t) => Math.max(35, Math.min(95, Math.round((t * 1.45) / 5) * 5));

if (cmd === 'show') {
  const n = +arg; endless(n, { alts: ALTS, seed: SEED }).forEach((s) => console.log(`${s.name} [${s.forge.sig}] ${s.set.theme}`));
} else if (cmd === 'build') {
  // (2026-12-15: a pool, not a chain. Walking 112, 113, ... one at a time left three of four cores idle while one deep
  // search ran. Every level's candidates are rolled up front (without the neighbour rule), four plays run at all times,
  // then the chain is laid: level n takes its first proven candidate that shares nothing with the one kept at n - 1.)
  const count = +arg, avoid = Object.values(FORGED).flat().map((s) => s.forge && s.forge.sig).filter(Boolean);
  const all = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { seed: SEED, tried: {} };
  const save = () => writeFileSync(OUT, JSON.stringify(all, null, 1));
  // the fair start is cheap (6 s of sim, no search): screen every candidate here, in all three modes, before any play
  const { dealTrail } = await import('../src/trail.js'), { idleHarm } = await import('../src/forge.js');
  const fair = async (sp, id) => { for (const md of ['easy', 'medium', 'hard']) { const L = dealTrail({ ...sp, time: 95, at: { w: 9, k: 0 } }, id); delete L.trail; const h = await idleHarm(L, md); if (h) return `${md}: ${h}`; } return ''; };
  const cands = {}; all.screened = all.screened || [];
  for (let n = 1; n <= count; n++) {
    const raw = endless(n, { alts: ALTS * 2, seed: SEED, avoid }), ok = [];
    for (const sp of raw) { const h = await fair(sp, FIRST_ID + n - 1); if (h) all.screened.push({ n, name: sp.name, sig: sp.forge.sig, why: 'unfair start ' + h }); else ok.push(sp); }
    cands[n] = ok.slice(0, ALTS);
  }
  console.log(`fair-start screen: ${all.screened.length} candidates thrown out before any play`);
  const key = (n, i) => `${n}.${i}`, won = (n) => cands[n].some((_, i) => all.tried[key(n, i)] && all.tried[key(n, i)].ok);
  const job = async (n, i) => {
    const sp = cands[n][i], id = FIRST_ID + n - 1, t0 = Date.now();
    const m = await play(sp, id, 'medium', 150, true);
    let rec;
    if (!m.won) rec = { ok: false, why: `medium probe ${m.state} ${m.saved ?? 0}/${m.total ?? '?'}` };
    else {
      const time = clockOf(m.t), rs = [];
      for (const md of ['medium', 'hard', 'easy']) { const r = await play(sp, id, md, time); rs.push(r); if (!r.won) break; }
      const line = rs.map((r) => `${r.mode} ${r.won ? 'won' : r.state} ${r.saved}/${r.total} ${r.t}s${r.depth2 ? ' d2' : ''}`).join(', ');
      rec = rs.length === 3 && rs.every((r) => r.won) ? { ok: true, time, proof: Object.fromEntries(rs.map((r) => [r.mode, { t: r.t, saved: r.saved, total: r.total, depth2: !!r.depth2 }])), line } : { ok: false, why: `clock ${time} s: ${line}` };
    }
    rec.wall = Math.round((Date.now() - t0) / 1000); all.tried[key(n, i)] = rec; save();
    console.log(`  ${id} alt ${i + 1} ${sp.name}: ${rec.ok ? 'PROVEN ' + rec.line : rec.why}  [${sp.forge.sig}] (${rec.wall} s)`);
  };
  // the queue: each level's first two candidates, then a level's next ones only while it has no proven one
  const next = () => {
    for (const depth of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) for (let n = 1; n <= count; n++) {
      const k = key(n, depth); if (!cands[n][depth] || all.tried[k] || busy.has(k)) continue;
      if (depth >= 2 && won(n)) continue;
      return [n, depth];
    }
    return null;
  };
  const busy = new Set();
  await Promise.all([0, 1, 2, 3].map(async () => { for (let t; (t = next());) { const k = key(...t); busy.add(k); await job(...t); busy.delete(k); } }));
  lay(all, cands, count, key); save();
} else if (cmd === 'lay') {
  // lay the chain from a stopped run's results: node tools/endless.mjs lay <count> --out=file.json
  const count = +arg, avoid = Object.values(FORGED).flat().map((s) => s.forge && s.forge.sig).filter(Boolean);
  const all = JSON.parse(readFileSync(OUT, 'utf8')), key = (n, i) => `${n}.${i}`;
  const { dealTrail } = await import('../src/trail.js'), { idleHarm } = await import('../src/forge.js');
  const cands = {};
  for (let n = 1; n <= count; n++) { // (the same screen as build, so the same candidates in the same order)
    const ok = [];
    for (const sp of endless(n, { alts: ALTS * 2, seed: SEED, avoid })) { let h = ''; for (const md of ['easy', 'medium', 'hard']) { const L = dealTrail({ ...sp, time: 95, at: { w: 9, k: 0 } }, FIRST_ID + n - 1); delete L.trail; if ((h = await idleHarm(L, md))) break; } if (!h) ok.push(sp); }
    cands[n] = ok.slice(0, ALTS);
  }
  lay(all, cands, count, key); writeFileSync(OUT, JSON.stringify(all, null, 1));
} else console.log('usage: build <count> | lay <count> | show <n> | worker <json>');

// level n takes its first proven candidate that shares no vault, villain, rule or shape with the one kept at n - 1
function lay(all, cands, count, key) {
  const levels = []; let prev = null;
  for (let n = 1; n <= count; n++) {
    const P = prev ? new Set([`v:${prev.base}`, ...prev.cast.map((c) => 'c:' + c), prev.rule && 'r:' + prev.rule, prev.shape && 's:' + prev.shape].filter(Boolean)) : new Set();
    const i = cands[n].findIndex((sp, i) => all.tried[key(n, i)] && all.tried[key(n, i)].ok && ![`v:${sp.base}`, ...sp.cast.map((c) => 'c:' + c), sp.rule && 'r:' + sp.rule, sp.shape && 's:' + sp.shape].filter(Boolean).some((q) => P.has(q)));
    if (i < 0) { levels.push({ n, id: FIRST_ID + n - 1, gap: true }); prev = null; continue; }
    const rec = all.tried[key(n, i)], sp = { ...cands[n][i], time: rec.time };
    levels.push({ n, id: FIRST_ID + n - 1, alt: i + 1, spec: sp, proof: rec.proof }); prev = sp;
  }
  all.levels = levels;
  console.log(`chain: ${levels.filter((l) => !l.gap).length} of ${count} proven, gaps at ${levels.filter((l) => l.gap).map((l) => l.id).join(', ') || 'none'}`);
}

