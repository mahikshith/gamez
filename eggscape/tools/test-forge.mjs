// THE FORGE (src/forge.js, tools/forge.mjs): the level generator's rules, and the branch it ships (src/data/forged.js).
import * as F from '../src/forge.js';
import { FORGED } from '../src/data/forged.js';
import * as TR from '../src/trail.js';
import { FAUCETS } from '../src/engine/mint.js';
import { LEVELS } from '../src/data/levels.js';
import { PAIR_OK } from '../src/data/twists.js';
import * as E from '../src/economy.js';
import { from60, trailId, trailN, isTrail } from '../src/road.js';
const WOODS_END = from60(12), WOODS_4TH = from60(10); // (2026-12-12, the 111-level road: old L12 / L10 by their new ids)

let bad = 0;
const ok = (c, m) => { if (c) console.log('ok   ' + m); else { bad++; console.log('FAIL ' + m); } };

// ---- 1. the recipes
const A = F.forge(1), B = F.forge(1);
ok(JSON.stringify(A) === JSON.stringify(B), 'the same seed gives the same candidates on every machine');
ok(A.length === F.BUDGET.length && A.every((alts) => alts.length >= 2), `${F.BUDGET.length} stops, each with alternatives for the prover (${A.map((a) => a.length).join(',')})`);
const met = (k) => F.firstMet(k) <= WOODS_4TH; // (a world's trail leaves after its 4th level: villains met by then)
let rules = true, ladder = true, cast = true, pairs = true, two = true;
A.forEach((alts, k) => alts.forEach((s) => {
  const base = LEVELS.find((l) => l.id === s.base), r = { ...s, guard: (s.set.rogue || []).map((q) => q.k), creep: s.creep ? 1 : 0 };
  if (!F.fits(r, base)) rules = false;
  if (s.forge.cost !== F.BUDGET[k]) ladder = false;
  if (!s.cast.every(met)) cast = false;
  if (s.cast.length > 1 && !PAIR_OK.has(s.cast.slice().sort().join('+'))) pairs = false;
  if (s.forge.cost < 2) two = false;
  if (!(base.id <= WOODS_4TH && !isTrail(base.id) && base.rings.length >= 4)) rules = false;
}));
ok(rules, 'every candidate is a mix the engine stands behind (no portal in a shaped vault, no guard in the dark, someone always after the eggs), on a core vault up to the Wild Woods\' 4th level, four rings or more');
ok(ladder, 'each stop costs exactly its budget: the branch climbs ' + F.BUDGET.join(' '));
ok(two, 'every stop has two hurdles or more (always challenging)');
ok(cast, 'only villains met on the road by the Wild Woods\' 4th level (where its trail leaves)');
ok(pairs, 'two villains only as a pair cleared on a clip (PAIR_OK)');
const first = A.map((alts) => alts[0]);
ok(first.every((s, k) => !k || (s.base !== first[k - 1].base && !s.cast.some((c) => first[k - 1].cast.includes(c)) && (!s.rule || s.rule !== first[k - 1].rule))), 'neighbouring stops never share a vault, a villain or a twist rule');
ok(new Set(first.map((s) => s.forge.sig)).size === first.length, 'no recipe twice');
ok(first.every((s) => s.set.theme && LEVELS.find((l) => l.id === s.base).theme !== s.set.theme) || first.filter((s) => LEVELS.find((l) => l.id === s.base).theme === s.set.theme).length <= 2, 'a vault mostly wears another level\'s look (a new light on a known vault)');

// ---- 2. what ships
const W = FORGED[1] || [];
ok(W.length >= 1, `the Wild Woods' forged branch holds ${W.length} proven stops`);
ok(W.every((s) => s.proof && ['easy', 'medium', 'hard'].every((m) => s.proof[m] > 0)), 'each shipped stop was won by the planner on Easy, Medium and Hard');
ok(W.every((s) => s.time >= 35 && s.time <= 95 && s.time % 5 === 0), 'each clock is set from the planner\'s own time (x1.45, 35 to 95 s)');
ok(new Set(W.map((s) => s.name)).size === W.length, 'every stop has its own name');
ok(W.every((s, k) => !k || s.forge.cost >= W[k - 1].forge.cost) && W[W.length - 1].forge.cost > W[0].forge.cost, `the shipped stops climb their ladder in order (${W.map((s) => s.forge.cost).join(' ')})`);
const T = TR.trailOf(1);
ok(!!T && T.levels.length === W.length && W.length === trailN(1) && T.levels.every((L, k) => L.id === trailId(1, k) && LEVELS.find((R) => R.id === L.id).name === L.name && (k === 1 || L.name === W[k].name)), `the Wild Woods' trail: every forged stop is a road level, in order, ids ${trailId(1, 0)} to ${trailId(1, W.length - 1)} (2026-12-12: required, numbered levels)`);

{ const harms = []; for (const L of T.levels) for (const m of ['easy', 'medium', 'hard']) { const h = await F.idleHarm(L, m); if (h) harms.push(`${L.name} ${m}: ${h}`); }
  ok(!harms.length, 'a fair start: left alone for 6 s, no shipped stop cracks or breaks an egg in any mode' + (harms.length ? ' (' + harms.join(', ') + ')' : '')); }

// ---- 3. coins: a trail level is a road level (2026-12-12 20:38, mykee: coins, difficulty, ads, casino all apply): it pays
// what any road level pays, with the Mint's daily replay count; no trail purse of its own is left
ok(typeof TR.trailPay !== 'function' && typeof TR.trailWin !== 'function', 'no trail coin row of its own: a trail level pays as a road level');
ok(TR.trailPrize(trailId(1, trailN(1) - 1)) === 'toadstool' && !TR.trailPrize(trailId(1, 0)), 'the Toadstool egg comes with the first win of the Woods trail\'s last level');
ok(E.SKINS.toadstool && E.SKINS.toadstool.trail === 1 && E.SKINS.toadstool.price === 0 && E.TRAIL_SKINS.includes('toadstool') && !E.SKIN_ORDER.includes('toadstool'), 'its chest\'s egg (Toadstool) is found nowhere else: no price, not on the shelf');

console.log(bad ? `Forge: ${bad} FAILED` : 'Forge: all checks pass');
process.exit(bad ? 1 : 0);
