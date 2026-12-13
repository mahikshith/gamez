// TWIST MIXER (0.8.21, groundwork: not on the map yet). mykee 2026-12-02 17:29: "reproducible kind of levels with
// different combinations, with different assets, different tricks and twists. The level design could be the same,
// different combinations are okay, but never ever repeatable kind of a thing".
// A twist level is DEALT from four dials, never hand-built:
//   VAULT  the rings, thorns, pads, orbs and barriers of a campaign level (any of the 60)
//   TWIST  level.rule ('' | 'freeze' | 'dark', src/puzzle.js; 'brawl': sim.js furyBrawl and clashStep; Mama Catch was
//          dropped on 2026-12-04, mykee: "it's not good enough")
//   CAST   which villains walk in (CASTS below: each is the level data that villain needs, nothing else)
//   WORLD  the theme (backdrop, ring look), and with it the feel
//   MODS   parts the engine already has, laid onto the vault by data (MODS below): linked rings, a portal, moon
//          gravity, gusts, thunder. mykee 2026-12-02 17:56: "two opposite rings that one twists the other ... we could
//          also make the portal kind of a level ... space kind of levels as well, with a different set of twists".
// mixLevel(base, pick) returns plain level data for the Sim. Pure data: no DOM, no save, no coins.
import { midOf } from '../road.js'; // 2026-12-12 the 100-level road: a deal reads a vault by its place on the 60-level road it was proven on
export const TWIST_NAME = { freeze: 'Freeze Frame', dark: 'Lights Out', brawl: 'Villain Brawl' };

// every key of level data that brings a villain or a fight in: a mix starts from an empty vault
export const VILLAIN_KEYS = ['weasel', 'raccoon', 'snake', 'snakes', 'frog', 'monkey', 'penguin', 'rats', 'kits', 'salamander', 'chameleon', 'eagle',
  'spider', 'beetle', 'jack', 'octopus', 'hermit', 'fish', 'puffer', 'jelly', 'urchin', 'gator', 'turtle', 'mosquito', 'thornback', 'golem', 'boss', 'bossFight', 'dyn'];

// land villains that need nothing from the vault but a channel (ch is clamped to the vault's rings in mixLevel)
export const CASTS = {
  raccoon: { key: 'raccoon', spec: { delay: 3 } },
  snake: { key: 'snake', spec: { delay: 4, speed: 0.4 } },
  frog: { key: 'frog', spec: { ch: 2, a: -120, delay: 5, every: 7, sn: 1 } },
  monkey: { key: 'monkey', spec: { ch: 2, a: -100, delay: 4 } },
  penguin: { key: 'penguin', spec: { ch: 2, a: -125, delay: 4 } },
  salamander: { key: 'salamander', spec: { delay: 3, every: 6, a: 160, ch: 2, spit: 1.5 } },
  chameleon: { key: 'chameleon', spec: { delay: 2, dir: 1 } },
  eagle: { key: 'eagle', spec: { delay: 8, every: 11 } },
  rats: { key: 'rats', spec: { a: 100, n: 2, delay: 9 } },
};
export const CAST_KEYS = Object.keys(CASTS);
// PAIRS: two villains share a vault only when someone has LOOKED at a clip of that pair meeting and they neither
// overlap nor ignore each other (mykee 2026-12-02 18:14: "Every one of them should have its own brain ... to avoid these
// kind of situations"). Keys are the two cast names sorted and joined with '+'. Cleared one by one, each on a clip and
// by measure (tools/test-twists.mjs holds them to it): the frog hops clear of the snake and the snake's head stops at
// the frog; the monkey keeps to its own ring away from the raccoon, the penguin and the rats.
// NOT cleared (seen): raccoon+rats (he perches on their den). Not looked at yet: everything else.
export const PAIR_OK = new Set(['frog+snake', 'monkey+raccoon', 'monkey+penguin', 'monkey+rats']);

// each mod changes the level data in place (L is already a copy). R(c): the middle radius of channel c.
const RAD = Math.PI / 180;
export const MODS = {
  gears: (L) => { L.rings.forEach((r, i) => { if (i < L.rings.length - 1 && !r.motor && !L.rings[i + 1].motor) r.gear = i + 1; }); }, // one train: every ring turns its neighbour the other way
  pairs: (L) => { L.rings.forEach((r, i) => { if (i % 2 === 0 && i < L.rings.length - 1 && !r.motor && !L.rings[i + 1].motor) r.gear = i + 1; else delete r.gear; }); }, // rings linked two by two
  portal: (L, R) => { if (L.portals || L.rings.length < 4) return; const a = R(1), b = R(L.rings.length - 2); // a short cut from the first channel to the last but one; its mouth sits where a resting egg is just out of its pull and a nudge of the ring sends it in (tested: 222 degrees)
    L.portals = [{ a: [+(a * Math.cos(222 * RAD)).toFixed(2), +(a * Math.sin(222 * RAD)).toFixed(2)], b: [+(b * Math.cos(-30 * RAD)).toFixed(2), +(b * Math.sin(-30 * RAD)).toFixed(2)] }]; },
  moon: (L) => { L.gravity = 4.5; }, // space: everything falls slowly and bounces far
  gusts: (L) => { if (!L.gusts) L.gusts = { delay: 7, every: 11, strength: 3, dur: 2 }; },
  thunder: (L) => { if (!L.weather) L.weather = 'thunder'; },
  // 2026-12-13 (mykee 07:59: "include laser levels in daily levels too"): the sweeping beam of the vault's world (the road's
  // own kinds), one emitter, a gentler beat than the road's beam levels, and one Mirror Shield. Only on the beam deals
  // (dealMix n >= BEAM_DEAL0), so every deal proven before keeps its proof.
  beam: (L) => { L.beam = { kind: beamKindOf(L.theme), side: (L.id || 0) % 2 ? 1 : -1, warn: 1.3, fire: 1, rest: 0.6, every: 4.4 }; L.beamMirrors = 1; },
};
export const MOD_KEYS = Object.keys(MODS).filter((k) => k !== 'beam'); // (the beam is dealt on its own deals only)
export const BEAM_DEAL0 = 60; // deals from here on carry the beam (and no other mod)
const BEAM_OF = { volcano: 'lava', crystal: 'laser', lab: 'laser', storm: 'laser', vault: 'laser', clock: 'laser', reef: 'eel', bayou: 'eel', pond: 'eel', frozen: 'frost', blizzard: 'frost', jungle: 'leaf', bramble: 'leaf', mushroom: 'leaf', windmill: 'leaf', redbarn: 'leaf', hayfield: 'leaf', farm: 'leaf', coop: 'leaf' };
export const beamKindOf = (theme) => BEAM_OF[theme] || 'laser';

export const EARLY_TOP = 10; // the road levels whose early hurdles a deal leaves off (see mixLevel): the first ten of the 60-level road (ids 1-4, 9-14 now)
// base: a campaign level (never changed). pick: { rule, cast: ['snake', ...], mods: ['gears', ...], theme, name, id }
export function mixLevel(base, pick = {}) {
  const L = JSON.parse(JSON.stringify(base));
  // 0.8.23: the hurdles brought forward into the first ten levels (a ring's own six-sided or square shape on levels 2
  // and 9, the young moving thorn on level 10) belong to the road. A deal is made on the vault the deck was proven on:
  // round rings, without that thorn. (A spiral ring, and the thorns of level 11 on, are part of their vaults.)
  const m60 = midOf(base.id || 0);
  if (m60 && m60 <= EARLY_TOP) for (const r of L.rings) { if (r.shape && r.shape !== 'spiral') delete r.shape; delete r.creep; }
  // pick.keep (2026-12-12, a forged trail level's REMIX): the vault keeps its own villains; only a boss fight leaves
  for (const k of VILLAIN_KEYS) if (!pick.keep || k === 'boss' || k === 'bossFight') delete L[k];
  delete L.intro; if (!pick.keep) delete L.tip; // they speak of the villain that left
  delete L.trail;
  const top = Math.max(1, L.rings.length - 2); // the outermost channel a villain may be put in
  let k = 0;
  for (const c of pick.cast || []) {
    const C = CASTS[c]; if (!C) continue;
    const spec = { ...C.spec }; if (spec.ch != null) spec.ch = Math.min(spec.ch, top);
    if (k++) { // a second villain never starts where the first one sits: the other side of the vault, a channel away, a little later
      if (spec.a != null) spec.a = ((spec.a + 180 + 180) % 360) - 180;
      if (spec.ch != null) spec.ch = spec.ch >= top ? Math.max(1, top - 1) : spec.ch + 1;
      if (spec.delay != null) spec.delay += 3;
    }
    L[C.key] = spec;
  }
  const sp = L.spacing ?? 1, R = (c) => (L.r0 || 1.05) + (c - 0.5) * sp; // plain vaults: rings one spacing apart
  for (const m of pick.mods || []) if (MODS[m]) MODS[m](L, R);
  if (pick.theme) L.theme = pick.theme;
  if (pick.rule) L.rule = pick.rule;
  if (pick.rule === 'dark') L.chickEggs = [{ kind: 'glow', hatched: true }]; // the lantern
  if (pick.rule === 'brawl') { // Villain Brawl: thorns seal the way out and stop snakes like everywhere; two rival snakes wait outside from two sides, each prowling at its own curtain, and a FURIOUS one melts the thorns it prowls at (sim.js furyBrawl, sim/fury.js); when two crash, the sparks burn the nearest thorns away (sim.js clashStep). No other fire in the vault
    L.snake = [{ delay: 3, speed: 0.4, a: 20 }, { delay: 4.5, speed: 0.4, a: 160, brain: 'greedy' }];
    for (const g of L.rings[L.rings.length - 1].gaps) g.curtain = 1;
    L.orbs = (L.orbs || []).filter((q) => !/^fire/.test(q.type));
  }
  L.name = pick.name || TWIST_NAME[pick.rule] || L.name;
  L.id = pick.id || 900 + (base.id || 0);
  L.twist = { vault: base.id, rule: pick.rule || '', cast: [...(pick.cast || [])], mods: [...(pick.mods || [])] };
  return L;
}

// the n-th mix of a deck, the same on every phone: walks vaults, twists and casts at coprime strides so no two
// neighbours share a vault, a twist or a villain. (Which mixes SHIP is decided by proofs, not by this walk.)
export function dealMix(n, levels, rules = ['freeze', 'dark', ''], pickOnly = false) {
  const vaults = levels.filter((l) => !l.trail && !l.boss && !l.bossFight && !l.water && !l.shape); // (the road's trail levels are deals themselves: the deck was proven on the others)
  const base = vaults[(n * 7 + 3) % vaults.length], rule = n >= BEAM_DEAL0 ? (n % 2 ? '' : 'freeze') : rules[n % rules.length]; // (a beam deal is never in the dark: a beam you cannot see coming is not fair)
  const a = CAST_KEYS[(n * 5 + 1) % CAST_KEYS.length], b = CAST_KEYS[(n * 3 + 4) % CAST_KEYS.length];
  const own = menaceKey(base);
  const cast = [a === own ? CAST_KEYS[(CAST_KEYS.indexOf(a) + 1) % CAST_KEYS.length] : a];
  if (n % 4 === 3 && b !== cast[0] && PAIR_OK.has([cast[0], b].sort().join('+'))) cast.push(b); // every fourth mix may be a pair of villains, if that pair is cleared
  const mods = n >= BEAM_DEAL0 ? ['beam'] : n % 3 === 1 ? [MOD_KEYS[((n - 1) / 3 | 0) % MOD_KEYS.length]] : []; // every third mix carries one mod; the beam deals carry the beam
  return pickOnly ? { vault: base.id, rule, cast, mods } : mixLevel(base, { rule, cast, mods });
}
export const dealPick = (n, levels) => dealMix(n, levels, undefined, true); // what deal n is, without building the level
const menaceKey = (L) => CAST_KEYS.find((k) => L[CASTS[k].key]) || '';

// THE DAILY TWIST (mykee 2026-12-03 03:20 "Lucky run + daily twist"): today's deal from the proven deck
// (src/data/twistdeck.js). Only a deal the player is ready for: a vault he has already passed on the road, with
// villains he has already met there. `day` walks his own list, so two days running are never the same deal. Returns
// the deck number, or -1 (nothing fits yet: the plain Daily Vault stays).
let FIRST = null; // the first road level each villain is met on
// the deals of a deck this player is ready for (the Daily Twist and Lucky Run, src/run.js, share this)
export function deckFit(levels, deck, unlocked) {
  if (!FIRST) { FIRST = {}; for (const k of CAST_KEYS) { const L = levels.find((l) => !l.trail && l[CASTS[k].key]); FIRST[k] = L ? L.id : 1e9; } }
  if (FIRST.beam == null) { const L = levels.find((l) => l.beam); FIRST.beam = L ? L.id : 1e9; } // 2026-12-13 a beam deal only once the road has shown a beam
  return deck.filter((n) => { const T = dealPick(n, levels); return T.vault < unlocked && T.cast.every((c) => FIRST[c] < unlocked) && (n < BEAM_DEAL0 || FIRST.beam < unlocked); });
}
export function twistOfDay(day, levels, deck, unlocked) {
  const fit = deckFit(levels, deck, unlocked);
  return fit.length ? fit[((day % fit.length) + fit.length) % fit.length] : -1;
}
// a dealt level as the Daily Twist plays it (its own name where the twist has none: the cast was swapped)
export function dailyTwist(n, levels) { const L = dealMix(n, levels); if (!L.rule) L.name = 'Villain Swap'; return L; }
