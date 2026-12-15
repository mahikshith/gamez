// THE ENDLESS FORGE (2026-12-15, mykee: "is it possible ... to create dynamic levels that the users have not seen?
// Beyond 111 ... different set of combinations of villains and power-ups, boosters, rings, ribbon/bandit/power-up chicks").
// An experiment beside src/forge.js, not wired into the road. Where the forge writes a world's four trail stops from that
// world's own pool, this writes level 111 + n for any n, from everything the road has shown by its end:
//   VAULT    any of the forge's 30 core vaults (vaultsFor(9): round plain vaults of every world, the lab's own shapes)
//   LOOK     any of the road's themes the vault does not wear
//   HURDLES  the forge's own: a ring shape, a moving thorn, a twist rule, a mod, a beam (its kind from the look)
//   CAST     one of the 9 villains (twists.js CASTS) or a cleared pair (PAIR_OK)
//   GUARDS   rogue chicks (freeze / bomb / tornado) that throw at the vault, the first lent to the player
//   GIFTS    NEW: (a) a POWER-UP loadout: the vault's plain power-up orbs are swapped for others the road has shown, at
//            the same spots (their spots were proven reachable; the flames and hatch orbs a vault may need stay), plus one
//            more orb in a free spot; (b) a POWER-UP CHICK: an egg hatched from the start into a glow, dash, swoop, bulk or
//            pick chick. A gift pays for one more point of menace, so a level with help is a harder level, not an easier one.
// The menace budget climbs with n (3 at 112, one more every six levels, 7 at most) with a breather every fifth level.
// Each level is its own seed (n), so level n is the same on every phone without walking 1..n-1; neighbours (n-1) never
// share a vault, a villain, a rule or a shape. Boosters (economy BOOSTERS) are the player's own and never part of a level:
// every proof is made without them, so a booster can only make a proven level easier.
// Nothing here is proven: tools/endless.mjs plays each level with the planner on Easy, Medium and Hard (and the fair-start
// check), and only a level that wins all three may ever ship. A level whose first recipe loses tries its next (alt).
import { fits, costOf, sigOf, specOf, vaultsFor, ownCast } from './forge.js';
import { PAIR_OK, beamKindOf, CAST_KEYS } from './data/twists.js';
import { LEVELS } from './data/levels.js';
import { ROAD_N } from './road.js';

export const FIRST_ID = ROAD_N + 1; // 112
const RULES = ['freeze', 'dark'], SHAPES = ['hex', 'square'], MODS = ['gears', 'pairs', 'portal', 'moon', 'gusts', 'thunder'];
const GUARDS = ['freeze', 'bomb', 'tornado'];
export const CHICK_GIFTS = ['glow', 'dash', 'swoop', 'bulk', 'pick'];
// power-ups a loadout may swap in: ones that act on eggs, rings or thorns, and (only with a villain in the vault) the ones
// that act on villains. Flames (fire_*), hatch orbs, water, warp, bubble, thunder and twin are left where the vault put them
const POWER_ANY = ['rockskin', 'hourglass', 'stone', 'frost', 'magnet', 'feather', 'spin', 'iron', 'shrink'];
const POWER_VS = ['shock', 'frostnova', 'pepper', 'decoy', 'laser'];
const KEEP_ORB = (t) => /^(fire_|hatch_)|^(water|warp|bubble|thunder|twin)$/.test(t);
const LOOKS = [...new Set(LEVELS.map((l) => l.theme).filter(Boolean))];

const rng = (seed) => { let a = (seed >>> 0) || 1; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const pick = (R, a) => a[Math.floor(R() * a.length)];

// level 111 + n's menace budget (n from 1)
// (run 1, 2026-12-15: a climb to 7 points proved 2 levels of 30; past 5 hurdles the planner, a strong player, loses or
// cannot finish its search. The forge's own branch tops out at 5. So: 3 to 5, a step every ten levels, a breather every
// fifth. Past 5 the menace grows by villain tempo and a shorter clock, not by stacking more hurdles: see docs/endless.md)
export const budgetOf = (n) => Math.max(2, Math.min(5, 3 + Math.floor((n - 1) / 10)) - (n % 5 === 0 ? 1 : 0));
// a vault's own weight: six rings, or a vault from the road's last third, already carry a hurdle of their own
export const vaultCost = (base) => (base.rings.length >= 6 || base.id >= 90 ? 1 : 0);

// a free angle in channel ch, at least 40 deg from every orb already there
function freeA(orbs, ch) {
  const taken = orbs.filter((o) => o.ch === ch).map((o) => o.a ?? 90), d = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  for (const a of [90, 45, 135, 0, 180, -45, -135]) if (taken.every((t) => d(a, t) >= 40)) return a;
  return null;
}
// one recipe for budget b: the forge's dials plus the gifts
function roll(R, b, vaults) {
  for (let tries = 0; tries < 600; tries++) {
    const base = pick(R, vaults), r = { base: base.id, cast: [], mods: [], guard: [], eggs: 3, target: 2 };
    const gift = R() < 0.65 ? (R() < 0.5 ? 'power' : 'chick') : '';
    let left = b + (gift && b <= 4 ? 1 : 0) - vaultCost(base); // (a gift pays for one more point, up to the top of the climb)
    if (left < 1) continue;
    const bag = ['villain', 'shape', 'creep', 'rule', 'mod', 'guard', 'pair', 'crowd', 'keep', 'beam', 'villain', 'guard'].sort(() => R() - 0.5);
    for (const part of bag) {
      if (left <= 0) break;
      if (part === 'keep' && ownCast(base).length && !r.cast.length && !r.keep) { r.keep = 1; left -= 1; }
      else if (part === 'beam' && !r.beam) { r.beam = 1; left -= 1; }
      else if (part === 'villain' && !r.cast.length && !r.keep) { r.cast.push(pick(R, CAST_KEYS)); left -= 1; }
      else if (part === 'pair' && r.cast.length === 1 && left >= 2) { const m = CAST_KEYS.filter((k) => k !== r.cast[0] && PAIR_OK.has([k, r.cast[0]].sort().join('+'))); if (m.length) { r.cast.push(pick(R, m)); left -= 2; } }
      else if (part === 'shape' && !r.shape) { r.shape = pick(R, SHAPES); left -= 1; }
      else if (part === 'creep' && !r.creep) { r.creep = 1 + Math.floor(R() * 2); left -= 1; }
      else if (part === 'rule' && !r.rule && R() < 0.5) { r.rule = pick(R, RULES); left -= 1; } // (run 1: a rule on 24 of 30 levels; half as often)
      else if (part === 'mod' && !r.mods.length) { r.mods.push(pick(R, MODS)); left -= 1; }
      else if (part === 'guard' && r.guard.length < 2) { r.guard.push(pick(R, GUARDS.filter((g) => !r.guard.includes(g)))); left -= 1; }
      else if (part === 'crowd' && r.eggs < 5) { r.eggs = 5; r.target = 4; left -= 1; }
    }
    if (left !== 0 || !fits(r, base)) continue;
    if (r.beam && r.guard.length > 1) continue; // (run 1: a beam with two guards broke eggs on its own by 3 s)
    if (r.guard.length > 1 && r.rule === 'freeze') continue; // (run 1: two throwing guards on a stopped clock never once proved)
    if (gift === 'chick' && r.rule === 'dark') continue; // (the dark already lends its glow chick: a second gift would be the same help)
    if (gift === 'power' && (base.water || base.rock)) continue; // (a water or rocking vault keeps its own orbs)
    r.gift = gift;
    if (gift === 'chick') r.chick = pick(R, CHICK_GIFTS);
    if (gift === 'power') {
      const pool = r.cast.length || r.keep ? [...POWER_ANY, ...POWER_VS] : POWER_ANY;
      r.swap = (base.orbs || []).map((o) => (KEEP_ORB(o.type) ? null : pick(R, pool)));
      r.add = pick(R, pool);
    }
    const looks = LOOKS.filter((t) => t !== base.theme);
    r.theme = pick(R, looks);
    return r;
  }
  return null;
}
export const sigOfEndless = (r) => sigOf(r) + (r.chick ? '|chick:' + r.chick : '') + (r.add ? '|pow:' + r.add + '/' + (r.swap || []).map((t) => t || '.').join(',') : '');
// a recipe's parts, for the neighbour rule
const parts = (r) => new Set([`v:${r.base}`, ...r.cast.map((c) => 'c:' + c), r.rule && 'r:' + r.rule, r.shape && 's:' + r.shape].filter(Boolean));
// the spec trail.js dealTrail builds a level from (forge.js specOf, then the gifts and the look's beam)
function specOfEndless(r, n) {
  const k = Math.min(4, n % 5);
  const s = specOf({ ...r }, k, '', 0);
  if (r.beam) { s.set.beam = { kind: beamKindOf(r.theme), side: n % 2 ? 1 : -1, warn: 1.2, fire: 1.0, rest: 0.6, every: 3.6 }; s.set.beamMirrors = 1; }
  if (r.chick) s.set.chickEggs = [{ kind: r.chick, hatched: true }];
  if (r.add) {
    const base = LEVELS.find((l) => l.id === r.base);
    const orbs = (base.orbs || []).map((o, i) => (r.swap[i] ? { ...o, type: r.swap[i] } : { ...o }));
    const ch = Math.min(2, base.rings.length - 1), a = freeA(orbs, ch);
    if (a != null) orbs.push({ type: r.add, ch, a });
    s.set.orbs = orbs;
  }
  s.name = nameOf(r, n);
  s.forge = { cost: costOf(r), gift: r.gift || '', sig: sigOfEndless(r) };
  return s;
}
const ADJ = { freeze: 'Frozen', dark: 'Midnight', gears: 'Clockwork', pairs: 'Twin-Gear', portal: 'Warp', moon: 'Moon', gusts: 'Windy', thunder: 'Stormy' };
const NOUN = { hex: 'Honeycomb', square: 'Square', raccoon: 'Bandit', snake: 'Serpent', frog: 'Frog', monkey: 'Monkey', penguin: 'Penguin', salamander: 'Salamander', chameleon: 'Chameleon', eagle: 'Eagle', rats: 'Rat', freeze: 'Frost', bomb: 'Boom', tornado: 'Twister' };
function nameOf(r, n) {
  const adj = ADJ[r.rule] || (r.beam ? 'Beam' : '') || ADJ[r.mods[0]] || 'Wild', noun = NOUN[r.shape] || NOUN[r.cast[0]] || NOUN[r.guard[0]] || 'Vault';
  return `${adj} ${noun} ${FIRST_ID + n - 1}`;
}
// level 111 + n: `alts` candidate specs in order (the prover takes the first that wins all three modes). prev: the spec
// that shipped as level n - 1; no candidate shares a vault, a villain, a rule or a shape with it. avoid: signatures
// already shipped (trail stops, earlier endless levels). The same n and seed give the same candidates on every machine.
export function endless(n, { alts = 4, seed = 0xe66, avoid = [], prev = null } = {}) {
  const vaults = vaultsFor(9), b = budgetOf(n), seen = new Set(avoid);
  const P = prev ? new Set([`v:${prev.base}`, ...(prev.cast || []).map((c) => 'c:' + c), prev.rule && 'r:' + prev.rule, prev.shape && 's:' + prev.shape].filter(Boolean)) : new Set();
  const R = rng(seed * 1000003 + n), out = [], sigs = new Set();
  for (let i = 0; i < 400 && out.length < alts; i++) {
    const r = roll(R, b, vaults);
    if (!r || seen.has(sigOfEndless(r)) || sigs.has(sigOfEndless(r))) continue;
    if ([...parts(r)].some((p) => P.has(p))) continue;
    sigs.add(sigOfEndless(r)); out.push(r);
  }
  return out.map((r) => specOfEndless(r, n));
}
