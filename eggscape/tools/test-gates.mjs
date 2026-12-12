// The star gates between the levels (0.8.21 gates821, src/engine/mint.js GATE / gateStep, main.js gateNeed / gateSync).
// node tools/test-gates.mjs
// mykee (2026-12-02): "players pass on without enough stars. I want star gates BETWEEN the levels, not only at the boss,
// with a buffer (not everybody is perfect) ... and the star goals themselves should follow how the user plays."
import { readFileSync } from 'node:fs';
import * as M from '../src/engine/mint.js';
import { LEVELS } from '../src/data/levels.js';
import { PER_ENV, crowd } from './sim-players.mjs';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const MAIN = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'), MINT_SRC = readFileSync(new URL('../src/engine/mint.js', import.meta.url), 'utf8');
const G = M.GATE, spots = M.gateSpots(LEVELS.length, PER_ENV);
const step = (rec, o) => M.gateStep(rec, { hot: 1, adaptive: true, soft: {}, stars: 0, ...o });

// ---- where the gates stand
// 2026-12-12 (the 111-level road, worlds of uneven size: a world's trail runs between its 4th level and its last two): a
// world gate before every world but the first and a mid gate before every world's 4th level, and nothing in between
// (the trail's levels open one after another: mykee 20:40, no lock on them)
const S = PER_ENV, want = []; for (let k = 0; k < S.length - 1; k++) { if (k) want.push(S[k]); want.push(S[k] + 3); }
ok(Array.isArray(S) && S[S.length - 1] === LEVELS.length && JSON.stringify(spots) === JSON.stringify(want), `a gate before every world and before its 4th level: before level ${spots.slice(0, 5).map((g) => g + 1).join(', ')} ... (${spots.length} gates)`);
ok(spots.filter((g) => M.isMidGateAt(g, S)).length === S.length - 1 && spots.filter((g) => M.isWorldGate(g, S)).length === S.length - 2, 'a mid gate in every world (before its 4th level) and a world gate before every world but the first');
ok([0, 1, 1.5, 2, 3, 4].every((h) => M.gateBase(3, M.gateRate(h)) === 0 && M.gateBase(3, G.flat) === 0) && spots.filter((g) => g <= 5).length === 1, "world 1's mid gate (before level 4) asks nothing: the first five levels stay free of gates");

// ---- the need per heat band
ok(M.gateRate(0) === 1.5 && M.gateRate(1) === 1.5 && M.gateRate(1.49) === 1.5, 'heat under 1.5: 1.5 stars a level');
ok(M.gateRate(1.5) === 2 && M.gateRate(2.5) === 2 && M.gateRate(3) === 2, 'heat 1.5 to 3: 2.0 a level');
ok(M.gateRate(3.5) === 2.4 && M.gateRate(4) === 2.4 && M.gateRate(5) === 2.4, 'heat over 3: 2.4 a level');
ok(M.gateBase(6, 1.5) === 9 && M.gateBase(9, 1.5) === 13 && M.gateBase(9, 2) === 18 && M.gateBase(9, 2.4) === 21 && M.gateBase(30, 2.4) === 72, 'the need: the rate over the levels before the gate, floored (before level 10: 13 / 18 / 21)');
ok(step(null, { i: 9, hot: 4 }).n === 21 && step(null, { i: 9, hot: 0 }).n === 13, 'fixed when he reaches it, from his heat then');

// ---- the buffer: three stars a level; even the strongest player may miss 20% of them
const worst = Math.max(...spots.map((g) => M.gateBase(g, M.gateRate(5)) / (3 * g)));
ok(G.buffer === 0.2 && spots.every((g) => [0, 1, 2, 3, 4, 5].every((h) => M.gateBase(g, M.gateRate(h)) <= Math.floor((1 - G.buffer) * 3 * g + 1e-9))), `the buffer holds at every gate and heat: at most ${(worst * 100).toFixed(0)}% of the stars before a gate are needed (a 20% miss is always allowed)`);

// ---- never up
{
  let r = step(null, { i: 12, hot: 1 }); const n0 = r.n;
  r = step(r, { i: 12, hot: 4 }); ok(r.n === n0, `his heat rises after he reached it: the need stays ${n0} (never up)`);
  r = step(r, { i: 12, hot: 4, stars: 3 }); ok(r.n === n0, 'stars coming in change nothing but whether it is met');
  // 2026-12-05 (the coin review B5.4 / C11, mykee 00:57 "make it scarce"): a heat that falls no longer lowers it (it did:
  // 28 -> 24 -> 18): with a coin toll on the world gates, losing on purpose was the cheapest way through
  let h = step(null, { i: 12, hot: 4 }); const hi = h.n; h = step(h, { i: 12, hot: 2 }); const mid = h.n; h = step(h, { i: 12, hot: 0 }); const lo = h.n;
  ok(hi === 28 && mid === 28 && lo === 28, `the heat falls after he reached it: the need stays ${hi} (${hi} -> ${mid} -> ${lo}; it used to fall)`);
}
// ---- losses never lower a gate (2026-12-05; it eased one star for every three losses in a row on a level before it)
{
  let r = step(null, { i: 12, hot: 4 }); const n0 = r.n;
  for (const soft of [{ 10: 2 }, { 10: 3 }, { 10: 6 }, {}, { 10: 3 }, { 4: 9 }]) r = step(r, { i: 12, hot: 4, soft });
  ok(r.n === n0 && !('lossRun' in G) && !('floor' in G), `losses in a row on the levels before it change nothing: the need stays ${n0}`);
}
// ---- the Adaptive help switch off: 1.7 a level for everyone, no easing, never above what he had
{
  ok([0, 2, 4].every((h) => step(null, { i: 12, hot: h, adaptive: false }).n === 20), 'the switch off: 1.7 a level whatever the heat (20 before level 13)');
  ok(step(step(null, { i: 12, hot: 4, adaptive: false }), { i: 12, hot: 4, adaptive: false, soft: { 10: 9 } }).n === 20, 'the switch off: losses ease nothing');
  ok(step(step(null, { i: 12, hot: 4 }), { i: 12, hot: 4, adaptive: false }).n === 20, 'switched off after he reached it at a higher need: the flat need (never above what he had)');
  ok(step(step(null, { i: 12, hot: 0 }), { i: 12, adaptive: false }).n === 18, 'switched off after he reached it at a lower need: it stays the lower one (never up)');
}
// ---- passed for good; coins
{
  const r = step(null, { i: 9, hot: 4, stars: 21 });
  ok(r.ok === 1 && M.gateMet(r, 0) && M.gateMet(step(r, { i: 9, hot: 4, stars: 0 }), 0), 'met once: open for good');
  const paid = { ...step(null, { i: 9, hot: 4, stars: 17 }), ok: 1, paid: 1 };
  ok(paid.n === 21 && M.gatePriceFor(21, 17) === 3000 && M.gatePriceFor(21, 20) === M.SINKS.gate.floor && M.gatePriceFor(21, 21) === 0, 'coins open it for the stars it misses (750 a star, at least 1500, nothing at the need); the need is not touched');
  // 2026-12-05 THE ONE QUOTE (the coin review B5.12 / C11): two players with the same stars at the same gate are quoted the
  // same coins, whatever their heat: the missing stars are counted against the flat need (GATE.flat a level), never his
  const hot = step(null, { i: 12, hot: 4 }).n, cold = step(null, { i: 12, hot: 0 }).n, flat = M.gateBase(12, G.flat);
  ok(hot === 28 && cold === 18 && flat === 20 && M.gateQuote(12, 16, hot) === M.gateQuote(12, 16, cold) && M.gateQuote(12, 16, cold) === 3000, `at the gate before level 13 with 16 stars: needs ${hot} (hot) and ${cold} (cold), one quote for both (${M.gateQuote(12, 16, hot)}: the ${flat - 16} stars short of the flat need, 750 each)`);
  ok(M.gateQuote(12, 22, hot) === M.SINKS.gate.floor && M.gateQuote(12, 22, 22) === 0 && M.gateQuote(12, 18, cold) === 0, 'short of his own need but over the flat need: the floor; at his need: nothing to pay');
  ok(/save\.gateNeed = \{ \.\.\.\(save\.gateNeed \|\| \{\}\), \[g\]: \{ \.\.\.\(gateRec\(g\) \|\| \{ n: gateNeed\(g\), lc: \{\} \}\), ok: 1, paid: 1 \} \}/.test(MAIN) && /if \(g !== gateStand\(\) \|\| !isMidGate\(g\) \|\| earlyDays\(\) \|\| !price\) break;/.test(MAIN), 'main.js: coins open only the gate he stands at, never in the early days, and keep its need');
  ok(/MINT\.gateQuote\(g, bestTotal\(\), gateNeed\(g\)\)/.test(MAIN) && !/MINT\.gatePriceFor\(/.test(MAIN), 'main.js: every gate quotes through MINT.gateQuote (no per-player quote left)');
}
// ---- what the rule reads: stars, wins and losses only
{
  const body = (src, name) => { const i = src.indexOf(name); let d = 0, j = src.indexOf('{', i); const s0 = j; for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && !--d) break; } return src.slice(s0, j + 1); };
  const rule = ['export function gateRate', 'export function gateStep'].map((n) => body(MINT_SRC, n)).join('\n') + MINT_SRC.match(/export const gateBase[^\n]*/)[0];
  const game = ['function gateNeed(g)', 'function gateSync()', 'function gateMigrate()', 'function midShutAt(i)', 'function gateStand()'].map((n) => body(MAIN, n)).join('\n') + MAIN.match(/const gateOk = [^\n]*/)[0];
  const bad2 = /coin|wallet|video|\bads?\b|ads\.|online|premium|noAds|purchase|paid|iap/i;
  ok(!bad2.test(rule.replace(/\/\/.*$/gm, '')) && !bad2.test(game.replace(/\/\/.*$/gm, '')), 'the rule and the game\'s gate code read no coins, purchases, videos or online state');
  ok(/function gateNeed\(g\) \{ if \(TEST \|\| allOpen\(\)\) return 0;/.test(MAIN) && /const gateOk = \(g, st = bestTotal\(\)\) => TEST \|\| allOpen\(\)/.test(MAIN) && /function midShutAt\(i\) \{\n  if \(TEST \|\| allOpen\(\)\) return false;/.test(MAIN), 'the everything-unlocked build (allOpen) has no gate at all');
}
// ---- old saves: a gate the player is already past stays open for good
{
  ok(/if \(!s \|\| !s\.gateNeed \|\| typeof s\.gateNeed !== 'object'\) gateMigrate\(\);/.test(MAIN), 'main.js: a save from before the mid gates is migrated once, on load');
  const mig = MAIN.slice(MAIN.indexOf('function gateMigrate()'), MAIN.indexOf('function midShutAt('));
  ok(/if \(g >= \(save\.unlocked \|\| 1\)\) break;/.test(mig) && /if \(isMidGate\(g\) \|\| st >= old \|\| \(save\.gates && save\.gates\[k\]\)\) save\.gateNeed\[g\] = \{ n: Math\.min\(old, gateNeed\(g\)\), lc: \{\}, ok: 1 \};/.test(mig), 'every mid gate he could already walk past, and every world gate open by the old rule, is marked open for good; one he stands at keeps the old need if lower');
  ok(M.gateMet({ n: 30, lc: {}, ok: 1 }, 0), 'a gate marked open stays open whatever the stars');
}
// ---- the simulator: nobody walled in (shut, with nothing left to replay for a star)
{
  const C = crowd({ n: 400, days: 30, seed: 3 }), w = C.all['walled at a gate %'], waits = C.all['gates waited at'];
  ok(w <= 0.5, `the crowd (400 players, 30 days): walled at a gate with nothing to do ${w.toFixed(2)}% (gates waited at, mean ${waits.toFixed(2)})`);
}
console.log(bad ? `\n${bad} FAILED` : '\nall gate checks passed');
process.exit(bad ? 1 : 0);
