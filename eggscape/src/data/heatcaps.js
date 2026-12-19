import { midOf } from '../road.js';
// THE PLAYER'S HEAT, proven (0.8.21). The Pacer raises the villains' heat for a player who wins with ease
// (src/engine/pacer.js HEATS, aggroFor; src/sim/sim.js AGGRO). A level may only be played at a heat the planner has won
// it at. BUILT BY tools/heatcaps-from-logs.mjs from the lines of tools/prove-top.mjs (all three modes, all 60 levels):
// do not edit by hand. The table lists, per mode, the levels the planner did NOT win at the mode's top tier (Easy 3,
// Medium 5, Hard 5), with the highest tier it did win them at. A level missing here is proven at the top.
// Rerun the proofs after any change to a villain, a level or a clock.
export const HEAT_TOP = 5;
// 2026-12-03 proofs. Filed at tier 1 because the nest's goal was met while the planner was still in play (a win: saved
// eggs stay saved): easy 37; medium 37; hard 37, 38, 59.
export const HEAT_CAP = {
  easy: { 8: 1, 11: 1, 12: 1, 15: 1, 33: 1, 37: 1, 40: 2, 44: 1, 48: 1, 52: 1, 56: 1, 60: 1 },
  medium: { 7: 3, 11: 1, 12: 1, 14: 2, 15: 1, 17: 1, 19: 4, 20: 1, 22: 4, 23: 1, 27: 2, 28: 4, 29: 1, 33: 1, 34: 4, 35: 1, 36: 1, 37: 1, 38: 1, 39: 1, 41: 1, 46: 4, 47: 1, 59: 1 },
  hard: { 7: 1, 8: 4, 11: 1, 12: 1, 13: 4, 14: 4, 15: 1, 18: 1, 19: 3, 20: 1, 22: 1, 23: 1, 25: 1, 27: 1, 32: 1, 33: 1, 35: 1, 36: 1, 37: 1, 38: 1, 39: 1, 40: 3, 41: 1, 42: 4, 46: 4, 47: 1, 52: 1, 54: 1, 56: 1, 57: 3, 58: 1, 59: 1 },
};
// the levels the planner did not win even as built (they are played at tier 1; the Pacer still eases them after losses)
export const HEAT_UNPROVEN = { easy: [], medium: [], hard: [27, 39] };
// the levels whose proof was not run (played at tier 1, the level as built, until it is)
export const HEAT_UNRUN = { easy: [44, 48, 52, 56, 60], medium: [], hard: [] };
// 2026-12-15 the ids above are on the road the proofs were run on (HEAT_ROAD levels). The 111-level road (2026-12-13)
// renumbered the levels: a 60-road table is read through road.js midOf (before, new level 14 got old level 14's cap:
// the World 1 bosses were held at tier 1-2 whatever the player's heat). A level the proofs never saw (a trail level) is
// played as built (tier 1) until it is proven.
export const HEAT_ROAD = 60;
export const heatCap = (id, mode) => { const k = HEAT_ROAD === 60 ? midOf(id) : id; if (!k) return 1; const c = (HEAT_CAP[mode] || {})[k]; return c == null ? HEAT_TOP : c; };
