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
import { PAIR_OK, VILLAIN_KEYS } from './data/twists.js';
import { firstOf, TRAIL_AT, TRAIL_N, isTrail, worldOfId } from './road.js';

// 2026-12-12 (mykee: the side trails are REAL road levels, four in every world after its 4th): the forge writes each
// world's four trail levels. What a world's trail may draw on is what the road has shown by its 4th level: the vaults
// up to there (its OWN world's in their own style: a reef vault keeps its water, a lab vault its shape), the villains met
// by then, and its world's beam (sim/beam.js). The Wild Woods' ten stops of 2026-12-08 were walked by the first rules
// (src/data/forged.js keeps them as proven; four of them are its trail now).
const entry = (w) => firstOf(w) + TRAIL_AT - 1; // the road level the world's trail leaves after
// villains a recipe may bring (twists.js CASTS) and the road level each is first met on
const CAST_POOL = ['raccoon', 'snake', 'frog', 'monkey', 'penguin', 'salamander', 'chameleon', 'eagle', 'rats'];
const KEY_OF = { raccoon: 'raccoon', snake: 'snake', frog: 'frog', monkey: 'monkey', penguin: 'penguin', salamander: 'salamander', chameleon: 'chameleon', eagle: 'eagle', rats: 'rats' };
export const firstMet = (k) => { const L = LEVELS.find((l) => !l.trail && l[KEY_OF[k]]); return L ? L.id : 1e9; }; // (on the core road: a trail level is itself a forge's deal)
const RULES = ['freeze', 'dark'];
const SHAPES = ['hex', 'square'];
const MODS = ['gears', 'pairs', 'portal', 'moon', 'gusts', 'thunder'];
const GUARDS = ['freeze', 'bomb', 'tornado'];
// each world's beam (sim/beam.js kinds; mykee 20:38: green for the forest, frost for snow, an eel's bolt underwater, lava
// for the volcano, a laser in the crystal caves). Tuned generously: a shot every 3.5 s at most, a long warning, short fire
export const BEAM_KIND = { 1: 'leaf', 2: 'frost', 3: 'laser', 4: 'lava', 7: 'eel', 8: 'leaf' };
export const beamSpec = (w, k) => ({ kind: BEAM_KIND[w], side: k % 2 ? 1 : -1, warn: 1.2, fire: 1.0, rest: 0.6, every: 3.6 });
// what each part costs (menace points) and the budget of stop k (0-based): every stop two hurdles or more, the last ones five
export const COST = { shape: 1, creep: 1, rule: 1, mod: 1, villain: 1, pair: 1, guard: 1, crowd: 1, keep: 1, beam: 1 };
export const BUDGET = [3, 3, 4, 4]; // a world's four trail levels (the Wild Woods' first branch climbed 2 2 3 3 3 4 4 4 5 5 over ten)
// a word for each part: a stop's name is a word of its twist (or mod) and a word of its vault's star (shape, villain, guard)
const ADJ = { freeze: 'Frozen', dark: 'Midnight', gears: 'Clockwork', pairs: 'Twin-Gear', portal: 'Warp', moon: 'Moon', gusts: 'Windy', thunder: 'Stormy', leaf: 'Leafbeam', frost: 'Frostbeam', laser: 'Laser', lava: 'Lava', eel: 'Shock' };
const NOUN = { hex: 'Honeycomb', square: 'Square', raccoon: 'Bandit', snake: 'Serpent', frog: 'Frog', monkey: 'Monkey', penguin: 'Penguin', salamander: 'Salamander', chameleon: 'Chameleon', eagle: 'Eagle', rats: 'Rat', freeze: 'Frost', bomb: 'Boom', tornado: 'Twister' };
const PLACE = ['Hollow', 'Grove', 'Run', 'Den', 'Thicket', 'Glade', 'Nook', 'Tangle', 'Ridge', 'Burrow'];
// a place word of each world (a trail level's name reads like its world: never a "Grove" under the sea)
const PLACES = { 2: ['Drift', 'Floe', 'Glacier', 'Icefall', 'Snowbank', 'Frostfield'], 3: ['Grotto', 'Geode', 'Cavern', 'Vein', 'Prism Hall', 'Shard'],
  4: ['Caldera', 'Vent', 'Crater', 'Ashfall', 'Magma Run', 'Cinder'], 5: ['Peak', 'Crag', 'Summit', 'Squall', 'Gale Pass', 'Spire'],
  6: ['Strongroom', 'Keep', 'Gallery', 'Lockup', 'Cog Hall', 'Treasury'], 7: ['Lagoon', 'Shoal', 'Kelp Bed', 'Tidepool', 'Sea Cave', 'Coral Run'],
  8: ['Marsh', 'Slough', 'Swamp', 'Delta', 'Mire', 'Backwater'], 9: ['Workshop', 'Foundry', 'Test Bay', 'Gearworks', 'Annex', 'Lab'] };

const rng = (seed) => { let a = (seed >>> 0) || 1; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const pick = (R, a) => a[Math.floor(R() * a.length)];

// the vaults of world w's trail: core road levels up to its 4th level, four rings or more, not a boss fight's arena, no
// portal. An earlier world's vault must be round and plain (a water, shaped or rocking vault keeps its own rules); the
// world's OWN vaults come in their own style (water, shape, rocking), and may keep their own villains (a remix)
const ownW = (w, l) => worldOfId(l.id) === w;
export function vaultsFor(w) {
  return LEVELS.filter((l) => l.id <= entry(w) && !isTrail(l.id) && !l.trail && l.rings.length >= 4 && !l.bossFight && !(l.portals && l.portals.length) && (ownW(w, l) || (!l.water && !l.shape && !l.rock)));
}
// the villains a vault brings itself (twists.js VILLAIN_KEYS, not a boss)
export const ownCast = (l) => VILLAIN_KEYS.filter((k) => k !== 'boss' && k !== 'bossFight' && k !== 'dyn' && l[k] != null);
// the looks of world w (its road levels' themes)
export const looksFor = (w) => [...new Set(LEVELS.filter((l) => worldOfId(l.id) === w && !isTrail(l.id)).map((l) => l.theme).filter(Boolean))];
// a recipe's signature: two recipes with the same one are the same level
export const sigOf = (r) => [r.base, r.shape || '-', r.rule || '-', (r.cast || []).slice().sort().join('+') || '-', (r.mods || []).join('+') || '-', (r.guard || []).join('+') || '-', r.creep ? 'c' : '-'].join('|') + (r.keep ? '|keep' : '') + (r.beam ? '|beam' : '');
// what a recipe costs
export function costOf(r) {
  const n = (r.cast || []).length;
  return (r.shape ? COST.shape : 0) + (r.creep ? COST.creep : 0) + (r.rule ? COST.rule : 0) + (r.mods || []).length * COST.mod + n * COST.villain + (n > 1 ? COST.pair : 0) + (r.guard || []).length * COST.guard + (r.eggs >= 5 ? COST.crowd : 0) + (r.keep ? COST.keep : 0) + (r.beam ? COST.beam : 0);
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
  if (r.keep && (cast.length || !ownCast(base).length)) return false; // a remix keeps the vault's own villains, and brings no other
  if (!cast.length && !(r.guard || []).length && !r.keep) return false; // someone is always after the eggs
  if (base.shape && r.shape) return false; // a shaped vault has its shape
  if ((base.water || base.rock) && (cast.length || (r.guard || []).length || mods.length || r.rule === 'dark')) return false; // a water or rocking vault: its own villains and rules only
  if (r.beam && (r.rule === 'dark' || mods.includes('thunder') || mods.includes('gusts'))) return false; // a beam in the dark is never seen coming; two sweeping hazards at once are noise
  return true;
}
// one random recipe for stop k under budget b. ready: the villains met by then; used: counts of the parts used so far
function roll(R, b, ctx) {
  const { vaults, looks, ready, w } = ctx;
  for (let tries = 0; tries < 400; tries++) {
    const base = pick(R, vaults), r = { base: base.id, cast: [], mods: [], guard: [], eggs: 3, target: 2 };
    let left = b;
    const bag = ['villain', 'shape', 'creep', 'rule', 'mod', 'guard', 'pair', 'crowd', 'keep', 'beam'].sort(() => R() - 0.5);
    for (const part of bag) {
      if (left <= 0) break;
      if (part === 'keep' && ownW(w, base) && ownCast(base).length && !r.cast.length) { r.keep = 1; r.keepKey = ownCast(base)[0]; left -= COST.keep; }
      else if (part === 'beam' && BEAM_KIND[w] && !r.beam) { r.beam = 1; left -= COST.beam; }
      else if (part === 'villain' && !r.cast.length && !r.keep) { r.cast.push(pick(R, ready)); left -= COST.villain; }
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
  if (prev && (prev.base === r.base || (r.rule && prev.rule === r.rule) || r.cast.some((c) => (prev.cast || []).includes(c)) || (r.shape && prev.shape === r.shape) || (r.beam && prev.beam))) return Infinity;
  const u = (k) => used[k] || 0;
  return u('v:' + r.base) * 3 + u('t:' + r.theme) * 1.5 + (r.shape ? u('s:' + r.shape) * 2 : 0) + (r.rule ? u('r:' + r.rule) * 2 : 0) + r.mods.reduce((a, m) => a + u('m:' + m) * 2, 0) + r.cast.reduce((a, c) => a + u('c:' + c) * 2, 0) + r.guard.reduce((a, g) => a + u('g:' + g) * 2, 0) + (r.creep ? u('creep') : 0) + (r.keep ? u('keep') * 2 : 0) + (r.beam ? u('beam') * 3 : 0);
}
const useAll = (used, r) => { for (const k of ['v:' + r.base, 't:' + r.theme, r.shape && 's:' + r.shape, r.rule && 'r:' + r.rule, ...r.mods.map((m) => 'm:' + m), ...r.cast.map((c) => 'c:' + c), ...r.guard.map((g) => 'g:' + g), r.creep && 'creep', r.keep && 'keep', r.beam && 'beam'].filter(Boolean)) used[k] = (used[k] || 0) + 1; };
function nameOf(r, k, taken, w) {
  const keepNoun = r.keep ? ({ octopus: 'Octopus', hermit: 'Hermit', puffer: 'Puffer', jelly: 'Jelly', urchin: 'Urchin', gator: 'Gator', turtle: 'Snapper', mosquito: 'Mosquito', spider: 'Spider', beetle: 'Beetle', jack: 'Jack', frog: 'Frog', snake: 'Serpent', penguin: 'Penguin', salamander: 'Salamander', chameleon: 'Chameleon', eagle: 'Eagle', rats: 'Rat', weasel: 'Weasel', fish: 'Piranha', thornback: 'Thornback', golem: 'Golem', kits: 'Kit', monkey: 'Monkey', raccoon: 'Bandit', snakes: 'Serpent' })[r.keepKey] : '';
  const adj = ADJ[r.rule] || (r.beam ? ADJ[BEAM_KIND[w]] : '') || ADJ[r.mods[0]] || '', noun = NOUN[r.shape] || NOUN[r.cast[0]] || keepNoun || NOUN[r.guard[0]] || 'Vault';
  const odd = !adj || (r.rule === 'freeze' && noun === 'Frost') || !(r.shape || r.cast.length || r.keep); // ("Frozen Frost", a guard alone: a place's name reads better)
  const PL = PLACES[w] || PLACE;
  // (2026-12-12, trails never repeat across worlds: a name carries its world's place word first: "Midnight Lagoon",
  // "Serpent Grotto"; a bare "Frozen Square" or "Honeycomb" could stand in any world, so it comes last)
  const own = PLACES[w] ? [adj && !odd ? `${adj} ${PL[k % PL.length]}` : '', `${noun} ${PL[k % PL.length]}`, ...PL.map((q) => `${noun} ${q}`), ...PL.map((q) => `${adj || 'Wild'} ${q}`)] : [];
  for (const p of [...own, odd ? '' : `${adj} ${noun}`, `${noun} ${PL[k % PL.length]}`, ...PL.map((q) => `${adj || 'Wild'} ${q}`)]) if (p && !taken.has(p)) { taken.add(p); return p; }
  return `${noun} ${k + 1}`;
}
// the spec trail.js dealTrail builds a stop from (a moving thorn on ring r.creep; a guard rides as set.rogue, lent to him)
export function specOf(r, k, name, w) {
  const s = { base: r.base, name, rule: r.rule || '', cast: r.cast.slice(), mods: r.mods.slice(), eggs: r.eggs, target: r.target, set: { theme: r.theme } };
  if (r.keep) s.keep = 1;
  if (r.beam) { s.set.beam = beamSpec(w, k); s.set.beamMirrors = 1; }
  if (r.shape) s.shape = r.shape;
  if (r.creep) s.creep = [[r.creep, { len: 22 + 2 * (k % 3), v: 0.32 + 0.02 * Math.min(4, k), rest: 1.6 - 0.05 * Math.min(4, k), delay: 3 }]];
  if (r.guard.length) { s.set.rogue = r.guard.map((g) => ({ k: g })); s.set.lend = r.guard[0]; }
  s.forge = { cost: costOf(r), sig: sigOf(r) };
  return s;
}
// the alternatives a stop offers the prover, freshest first. In a world with a beam, its BEAM_STOP-th stop leads with
// beam recipes (half the alternatives), so the world's beam shows up on its trail when the planner can win one
export const BEAM_STOP = 1;
function pickAlts(fresh, w, k, alts) {
  if (!BEAM_KIND[w] || k !== BEAM_STOP) return fresh.slice(0, alts);
  const b = fresh.filter((r) => r.beam).slice(0, Math.ceil(alts / 2));
  return [...b, ...fresh.filter((r) => !r.beam).slice(0, alts - b.length)];
}
// the candidates for world w's branch: for each of the n stops, `alts` recipes in order of freshness (the prover takes the
// first that wins all three modes and files its parts as used). avoid: signatures already shipped (another trail).
// -> [[spec, ...] per stop]. The same seed gives the same candidates on every machine.
export function forge(w, { n = TRAIL_N, alts = 4, seed = 0x5eed + w, avoid = [] } = {}) {
  const R = rng(seed), vaults = vaultsFor(w), looks = looksFor(w), lastId = entry(w);
  const ready = CAST_POOL.filter((k) => firstMet(k) <= lastId);
  const seen = new Set(avoid), used = {}, taken = new Set(), out = [];
  let prev = null;
  for (let k = 0; k < n; k++) {
    const b = BUDGET[Math.min(k, BUDGET.length - 1)], pool = [];
    for (let i = 0; i < 160; i++) { const r = roll(R, b, { vaults, looks, ready, w }); if (r && !seen.has(sigOf(r)) && !pool.some((q) => sigOf(q) === sigOf(r))) pool.push(r); }
    pool.sort((x, y) => stale(x, used, prev) - stale(y, used, prev));
    const keep = pickAlts(pool.filter((r) => stale(r, used, prev) < Infinity), w, k, alts);
    if (!keep.length) break;
    out.push(keep.map((r) => specOf(r, k, nameOf(r, k, new Set(taken), w), w)));
    const r0 = keep[0]; seen.add(sigOf(r0)); useAll(used, r0); taken.add(out[k][0].name); prev = r0;
  }
  return out;
}
// the walk again, with the stops the prover chose fixed (chosen[k] = the index of the alternative that won stop k), so
// stop k+1's candidates follow from what stop k really is. -> the next stop's candidates, or null when all n are chosen
export function forgeNext(w, chosen, o = {}) {
  const R = rng(o.seed ?? 0x5eed + w), vaults = vaultsFor(w), looks = looksFor(w), lastId = entry(w), n = o.n ?? BUDGET.length, alts = o.alts ?? 4;
  const ready = CAST_POOL.filter((k) => firstMet(k) <= lastId);
  const seen = new Set(o.avoid || []), used = {}, taken = new Set();
  let prev = null;
  for (let k = 0; k < n; k++) {
    const b = BUDGET[Math.min(k, BUDGET.length - 1)], pool = [];
    for (let i = 0; i < 160; i++) { const r = roll(R, b, { vaults, looks, ready, w }); if (r && !seen.has(sigOf(r)) && !pool.some((q) => sigOf(q) === sigOf(r))) pool.push(r); }
    pool.sort((x, y) => stale(x, used, prev) - stale(y, used, prev));
    const keep = pickAlts(pool.filter((r) => stale(r, used, prev) < Infinity), w, k, alts);
    if (!keep.length) return null;
    const specs = keep.map((r) => specOf(r, k, nameOf(r, k, new Set(taken), w), w));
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
