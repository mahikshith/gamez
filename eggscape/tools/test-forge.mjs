// THE FORGE (src/forge.js, tools/forge.mjs): the level generator's rules, and the branch it ships (src/data/forged.js).
import * as F from '../src/forge.js';
import { FORGED } from '../src/data/forged.js';
import * as TR from '../src/trail.js';
import { FAUCETS } from '../src/engine/mint.js';
import { LEVELS } from '../src/data/levels.js';
import { PAIR_OK } from '../src/data/twists.js';
import * as E from '../src/economy.js';

let bad = 0;
const ok = (c, m) => { if (c) console.log('ok   ' + m); else { bad++; console.log('FAIL ' + m); } };

// ---- 1. the recipes
const A = F.forge(1), B = F.forge(1);
ok(JSON.stringify(A) === JSON.stringify(B), 'the same seed gives the same candidates on every machine');
ok(A.length === F.BUDGET.length && A.every((alts) => alts.length >= 2), `ten stops, each with alternatives for the prover (${A.map((a) => a.length).join(',')})`);
const met = (k) => F.firstMet(k) <= 12;
let rules = true, ladder = true, cast = true, pairs = true, two = true;
A.forEach((alts, k) => alts.forEach((s) => {
  const base = LEVELS.find((l) => l.id === s.base), r = { ...s, guard: (s.set.rogue || []).map((q) => q.k), creep: s.creep ? 1 : 0 };
  if (!F.fits(r, base)) rules = false;
  if (s.forge.cost !== F.BUDGET[k]) ladder = false;
  if (!s.cast.every(met)) cast = false;
  if (s.cast.length > 1 && !PAIR_OK.has(s.cast.slice().sort().join('+'))) pairs = false;
  if (s.forge.cost < 2) two = false;
  if (!(base.id <= 12 && base.rings.length >= 4)) rules = false;
}));
ok(rules, 'every candidate is a mix the engine stands behind (no portal in a shaped vault, no guard in the dark, someone always after the eggs), on a vault of the Wild Woods or before, four rings or more');
ok(ladder, 'each stop costs exactly its budget: the branch climbs ' + F.BUDGET.join(' '));
ok(two, 'every stop has two hurdles or more (always challenging)');
ok(cast, 'only villains met on the road by the end of the Wild Woods');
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
ok(W.every((s, k) => s.forge.cost === F.BUDGET[k]), 'the shipped stops climb the budget ladder in order');
const T = TR.trailOf(1);
ok(!!T && T.forged && T.levels.length === W.length && T.levels.every((L, k) => L.id === TR.TRAIL_ID0 + 10 + k + 1 && L.name === W[k].name), 'the branch is the Wild Woods\' trail, one stop per forged level, ids 711 on');
ok(T.levels.every((L) => !LEVELS.some((R) => R.id === L.id)), 'no forged stop takes a road level\'s id');

{ const harms = []; for (const L of T.levels) for (const m of ['easy', 'medium', 'hard']) { const h = await F.idleHarm(L, m); if (h) harms.push(`${L.name} ${m}: ${h}`); }
  ok(!harms.length, 'a fair start: left alone for 6 s, no shipped stop cracks or breaks an egg in any mode' + (harms.length ? ' (' + harms.join(', ') + ')' : '')); }

// ---- 3. coins (mykee 2026-12-08 18:52: never too many coins)
const save = {};
ok(TR.trailPay(save, 1, 0) === FAUCETS.forged.first && TR.trailPay(save, 0, 0) === FAUCETS.sideQuest.first, 'a forged stop pays the Mint\'s smaller forged row; the Farm\'s trail keeps its own');
const all = FAUCETS.forged.first * 10 + FAUCETS.forged.chest;
ok(all <= 600 && FAUCETS.forged.first < FAUCETS.sideQuest.first / 3 && T.coins === FAUCETS.forged.chest, `the whole branch pays at most ${all} coins, once (the Farm's trail: ${FAUCETS.sideQuest.first * 9 + 150})`);
{ const s = {}; const w1 = TR.trailWin(s, 1, 0, 3), w2 = TR.trailWin(s, 1, 0, 3); ok(w1.coins === FAUCETS.forged.first && w2.coins === FAUCETS.forged.replay, 'a first win pays once, a replay only the token'); }
ok(E.SKINS.toadstool && E.SKINS.toadstool.trail === 1 && E.SKINS.toadstool.price === 0 && E.TRAIL_SKINS.includes('toadstool') && !E.SKIN_ORDER.includes('toadstool'), 'its chest\'s egg (Toadstool) is found nowhere else: no price, not on the shelf');

console.log(bad ? `Forge: ${bad} FAILED` : 'Forge: all checks pass');
process.exit(bad ? 1 : 0);
