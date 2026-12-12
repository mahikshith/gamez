// THE FORGE (2026-12-08, mykee 18:30: "build a first robust level generator ... recipes combining farms, trails and common
// levels, villains, power-ups, combinations never seen ... build 10 dynamic levels first"; 18:52: "include them in the whole
// map as a separate kind of a branch"). A level generator: it WRITES trail stops from recipes, never by hand.
//
// A recipe is five dials turned from a seed, each one a part the engine already has and a player has already met:
//   VAULT   the rings of a road level of this world or an earlier one (its villains taken out: twists.js mixLevel)
//   LOOK    the theme of a world level it is not (a Farm windmill under the jungle canopy: a vault seen in a new light)
//   HURDLES a ring shape (hex, square), a moving thorn, a twist rule (Freeze Frame, Lights Out), a mod (geared rings,
//           a portal, moon gravity, gusts, thunder)
//   CAST    one villain met on the road by then, or a pair the twist mixer has cleared (PAIR_OK)
//   GUARDS  a rogue chick (sim/rogue.js) that throws at the vault, and the same chick lent to the player
// Each part costs MENACE points; stop k of a branch gets a budget that climbs (BUDGET), so the branch ramps up and every
// stop has two hurdles or more (mykee's standing rule: always challenging). The walk prefers the parts used least so far,
// never gives two neighbouring stops the same vault, rule or villain, never repeats a recipe (its signature) of another
// trail or of an earlier stop, and refuses mixes the engine was never proven on (a portal in a shaped vault, a guard chick
// in the dark). Nothing here is proven: tools/forge.mjs plays every candidate with the planner in Easy, Medium and Hard,
// sets its clock from the planner's own time and writes the stops that won all three into src/data/forged.js. Only those
// ship. Pure data: no DOM, no save, no coins (a stop pays the Mint's sideQuest row like every trail stop).
import { LEVELS } from './data/levels.js';
import { PAIR_OK } from './data/twists.js';

const PER = 6; // levels a world (road.js PER_ENV)
// villains a recipe may bring (twists.js CASTS) and the road level each is first met on
const CAST_POOL = ['raccoon', 'snake', 'frog', 'monkey', 'penguin', 'salamander', 'chameleon', 'eagle', 'rats'];
const KEY_OF = { raccoon: 'raccoon', snake: 'snake', frog: 'frog', monkey: 'monkey', penguin: 'penguin', salamander: 'salamander', chameleon: 'chameleon', eagle: 'eagle', rats: 'rats' };
export const firstMet = (k) => { const L = LEVELS.find((l) => l[KEY_OF[k]]); return L ? L.id : 1e9; };
const RULES = ['freeze', 'dark'];
const SHAPES = ['hex', 'square'];
const MODS = ['gears', 'pairs', 'portal', 'moon', 'gusts', 'thunder'];
const GUARDS = ['freeze', 'bomb', 'tornado'];
// what each part costs (menace points) and the budget of stop k (0-based): every stop two hurdles or more, the last ones five
export const COST = { shape: 1, creep: 1, rule: 1, mod: 1, villain: 1, pair: 1, guard: 1, crowd: 1 };
export const BUDGET = [2, 2, 3, 3, 3, 4, 4, 4, 5, 5];
// a word for each part: a stop's name is a word of its twist (or mod) and a word of its vault's star (shape, villain, guard)
const ADJ = { freeze: 'Frozen', dark: 'Midnight', gears: 'Clockwork', pairs: 'Twin-Gear', portal: 'Warp', moon: 'Moon', gusts: 'Windy', thunder: 'Stormy' };
const NOUN = { hex: 'Honeycomb', square: 'Square', raccoon: 'Bandit', snake: 'Serpent', frog: 'Frog', monkey: 'Monkey', penguin: 'Penguin', salamander: 'Salamander', chameleon: 'Chameleon', eagle: 'Eagle', rats: 'Rat', freeze: 'Frost', bomb: 'Boom', tornado: 'Twister' };
const PLACE = ['Hollow', 'Grove', 'Run', 'Den', 'Thicket', 'Glade', 'Nook', 'Tangle', 'Ridge', 'Burrow'];

const rng = (seed) => { let a = (seed >>> 0) || 1; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const pick = (R, a) => a[Math.floor(R() * a.length)];

// the vaults of world w's branch: road levels up to the end of world w, four rings or more, round (a water, shaped or
// rocking vault keeps its own rules), not a boss fight's arena
export function vaultsFor(w) {
  return LEVELS.filter((l) => l.id <= (w + 1) * PER && l.rings.length >= 4 && !l.water && !l.shape && !l.rock && !l.bossFight && !(l.portals && l.portals.length));
}
// the looks of world w (its road levels' themes)
export const looksFor = (w) => [...new Set(LEVELS.filter((l) => l.id > w * PER && l.id <= (w + 1) * PER).map((l) => l.theme).filter(Boolean))];
// a recipe's signature: two recipes with the same one are the same level
export const sigOf = (r) => [r.base, r.shape || '-', r.rule || '-', (r.cast || []).slice().sort().join('+') || '-', (r.mods || []).join('+') || '-', (r.guard || []).join('+') || '-', r.creep ? 'c' : '-'].join('|');
// what a recipe costs
export function costOf(r) {
  const n = (r.cast || []).length;
  return (r.shape ? COST.shape : 0) + (r.creep ? COST.creep : 0) + (r.rule ? COST.rule : 0) + (r.mods || []).length * COST.mod + n * COST.villain + (n > 1 ? COST.pair : 0) + (r.guard || []).length * COST.guard + (r.eggs >= 5 ? COST.crowd : 0);
}
// may these parts share a vault (the mixes the engine and its proofs have stood behind)
export function fits(r, base) {
  const cast = r.cast || [], mods = r.mods || [];
  if (cast.length > 1 && !PAIR_OK.has(cast.slice().sort().join('+'))) return false; // a pair only when it was cleared on a clip
  if (r.shape && mods.includes('portal')) return false; // a shaped vault's rings stand at other radii: a portal's mouths would not
  if (r.rule === 'dark' && (r.guard || []).length) return false; // a guard's throw in the dark: never shown, never proven
  if (r.rule === 'freeze' && mods.includes('gusts')) return false; // gusts on a stopped clock would blow in a frozen world
  if (mods.includes('portal') && base.rings.length < 4) return false;
  if ((r.guard || []).length > 1 && cast.length > 1) return false; // two guards and two villains: a crowd, not a puzzle
  if (!cast.length && !(r.guard || []).length) return false; // someone is always after the eggs
  return true;
}
// one random recipe for stop k under budget b. ready: the villains met by then; used: counts of the parts used so far
function roll(R, b, ctx) {
  const { vaults, looks, ready } = ctx;
  for (let tries = 0; tries < 400; tries++) {
    const base = pick(R, vaults), r = { base: base.id, cast: [], mods: [], guard: [], eggs: 3, target: 2 };
    let left = b;
    const bag = ['villain', 'shape', 'creep', 'rule', 'mod', 'guard', 'pair', 'crowd'].sort(() => R() - 0.5);
    for (const part of bag) {
      if (left <= 0) break;
      if (part === 'villain' && !r.cast.length) { r.cast.push(pick(R, ready)); left -= COST.villain; }
      else if (part === 'pair' && r.cast.length === 1 && left >= COST.villain + COST.pair) { const mates = ready.filter((k) => k !== r.cast[0] && PAIR_OK.has([k, r.cast[0]].sort().join('+'))); if (mates.length) { r.cast.push(pick(R, mates)); left -= COST.villain + COST.pair; } }
      else if (part === 'shape' && !r.shape) { r.shape = pick(R, SHAPES); left -= COST.shape; }
      else if (part === 'creep' && !r.creep) { r.creep = 1 + Math.floor(R() * 2); left -= COST.creep; }
      else if (part === 'rule' && !r.rule) { r.rule = pick(R, RULES); left -= COST.rule; }
      else if (part === 'mod' && !r.mods.length) { r.mods.push(pick(R, MODS)); left -= COST.mod; }
      else if (part === 'guard' && r.guard.length < 2) { r.guard.push(pick(R, GUARDS.filter((g) => !r.guard.includes(g)))); left -= COST.guard; }
      else if (part === 'crowd' && r.eggs < 5) { r.eggs = 5; r.target = 4; left -= COST.crowd; }
    }
    if (left !== 0 || costOf(r) !== b || !fits(r, base)) continue;
    const own = looks.filter((t) => t !== base.theme);
    r.theme = own.length ? pick(R, own) : base.theme;
    return r;
  }
  return null;
}
// how stale a recipe is: parts used often score high; neighbours that share a vault, a rule or a villain are refused
function stale(r, used, prev) {
  if (prev && (prev.base === r.base || (r.rule && prev.rule === r.rule) || r.cast.some((c) => (prev.cast || []).includes(c)) || (r.shape && prev.shape === r.shape))) return Infinity;
  const u = (k) => used[k] || 0;
  return u('v:' + r.base) * 3 + u('t:' + r.theme) * 1.5 + (r.shape ? u('s:' + r.shape) * 2 : 0) + (r.rule ? u('r:' + r.rule) * 2 : 0) + r.mods.reduce((a, m) => a + u('m:' + m) * 2, 0) + r.cast.reduce((a, c) => a + u('c:' + c) * 2, 0) + r.guard.reduce((a, g) => a + u('g:' + g) * 2, 0) + (r.creep ? u('creep') : 0);
}
const useAll = (used, r) => { for (const k of ['v:' + r.base, 't:' + r.theme, r.shape && 's:' + r.shape, r.rule && 'r:' + r.rule, ...r.mods.map((m) => 'm:' + m), ...r.cast.map((c) => 'c:' + c), ...r.guard.map((g) => 'g:' + g), r.creep && 'creep'].filter(Boolean)) used[k] = (used[k] || 0) + 1; };
function nameOf(r, k, taken) {
  const adj = ADJ[r.rule] || ADJ[r.mods[0]] || '', noun = NOUN[r.shape] || NOUN[r.cast[0]] || NOUN[r.guard[0]] || 'Vault';
  const odd = !adj || (r.rule === 'freeze' && noun === 'Frost') || !(r.shape || r.cast.length); // ("Frozen Frost", a guard alone: a place's name reads better)
  for (const p of [odd ? '' : `${adj} ${noun}`, `${noun} ${PLACE[k % PLACE.length]}`, ...PLACE.map((q) => `${adj || 'Wild'} ${q}`)]) if (p && !taken.has(p)) { taken.add(p); return p; }
  return `${noun} ${k + 1}`;
}
// the spec trail.js dealTrail builds a stop from (a moving thorn on ring r.creep; a guard rides as set.rogue, lent to him)
export function specOf(r, k, name) {
  const s = { base: r.base, name, rule: r.rule || '', cast: r.cast.slice(), mods: r.mods.slice(), eggs: r.eggs, target: r.target, set: { theme: r.theme } };
  if (r.shape) s.shape = r.shape;
  if (r.creep) s.creep = [[r.creep, { len: 22 + 2 * (k % 3), v: 0.32 + 0.02 * Math.min(4, k), rest: 1.6 - 0.05 * Math.min(4, k), delay: 3 }]];
  if (r.guard.length) { s.set.rogue = r.guard.map((g) => ({ k: g })); s.set.lend = r.guard[0]; }
  s.forge = { cost: costOf(r), sig: sigOf(r) };
  return s;
}
// the candidates for world w's branch: for each of the n stops, `alts` recipes in order of freshness (the prover takes the
// first that wins all three modes and files its parts as used). avoid: signatures already shipped (another trail).
// -> [[spec, ...] per stop]. The same seed gives the same candidates on every machine.
export function forge(w, { n = BUDGET.length, alts = 4, seed = 0x5eed + w, avoid = [] } = {}) {
  const R = rng(seed), vaults = vaultsFor(w), looks = looksFor(w), lastId = (w + 1) * PER;
  const ready = CAST_POOL.filter((k) => firstMet(k) <= lastId);
  const seen = new Set(avoid), used = {}, taken = new Set(), out = [];
  let prev = null;
  for (let k = 0; k < n; k++) {
    const b = BUDGET[Math.min(k, BUDGET.length - 1)], pool = [];
    for (let i = 0; i < 160; i++) { const r = roll(R, b, { vaults, looks, ready }); if (r && !seen.has(sigOf(r)) && !pool.some((q) => sigOf(q) === sigOf(r))) pool.push(r); }
    pool.sort((x, y) => stale(x, used, prev) - stale(y, used, prev));
    const keep = pool.filter((r) => stale(r, used, prev) < Infinity).slice(0, alts);
    if (!keep.length) break;
    out.push(keep.map((r) => specOf(r, k, nameOf(r, k, new Set(taken)))));
    const r0 = keep[0]; seen.add(sigOf(r0)); useAll(used, r0); taken.add(out[k][0].name); prev = r0;
  }
  return out;
}
// the walk again, with the stops the prover chose fixed (chosen[k] = the index of the alternative that won stop k), so
// stop k+1's candidates follow from what stop k really is. -> the next stop's candidates, or null when all n are chosen
export function forgeNext(w, chosen, o = {}) {
  const R = rng(o.seed ?? 0x5eed + w), vaults = vaultsFor(w), looks = looksFor(w), lastId = (w + 1) * PER, n = o.n ?? BUDGET.length, alts = o.alts ?? 4;
  const ready = CAST_POOL.filter((k) => firstMet(k) <= lastId);
  const seen = new Set(o.avoid || []), used = {}, taken = new Set();
  let prev = null;
  for (let k = 0; k < n; k++) {
    const b = BUDGET[Math.min(k, BUDGET.length - 1)], pool = [];
    for (let i = 0; i < 160; i++) { const r = roll(R, b, { vaults, looks, ready }); if (r && !seen.has(sigOf(r)) && !pool.some((q) => sigOf(q) === sigOf(r))) pool.push(r); }
    pool.sort((x, y) => stale(x, used, prev) - stale(y, used, prev));
    const keep = pool.filter((r) => stale(r, used, prev) < Infinity).slice(0, alts);
    if (!keep.length) return null;
    const specs = keep.map((r) => specOf(r, k, nameOf(r, k, new Set(taken))));
    if (k >= chosen.length) return { k, specs };
    const r0 = keep[Math.min(chosen[k], keep.length - 1)]; seen.add(sigOf(r0)); useAll(used, r0); taken.add(specs[Math.min(chosen[k], keep.length - 1)].name); prev = r0;
  }
  return null;
}

// FAIR START: what harms an egg in a stop's first `secs` seconds when nobody touches anything (a crack or a break; a
// thunder mod's telegraphed bolt is the player's to dodge, not the vault's). -> '' (fair) or what happened. The prover and
// tools/test-forge.mjs refuse a stop that harms an egg on its own (mykee's standing rule: never an unfair loss).
export async function idleHarm(L, mode = 'medium', secs = 6) {
  const { Sim } = await import('./sim/sim.js');
  const sim = new Sim(L, { mode });
  while (sim.t < secs && sim.state === 'play') {
    sim.step();
    for (const e of sim.events) if ((e.type === 'break' || e.type === 'crack') && e.why !== 'lightning') return `${e.type}:${e.why || '?'} at ${e.t.toFixed(1)} s`;
    sim.events.length = 0;
  }
  return '';
}
