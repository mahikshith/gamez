// THE PLAYER'S HEAT, proven (0.8.21). The Pacer raises the villains' heat for a player who wins with ease
// (src/engine/pacer.js HEATS, aggroFor; src/sim/sim.js AGGRO). A level may only be played at a heat the planner has won
// it at: `node tools/planner-modes.mjs <mode> --aggro=<k>`. Every level is proven at tier 1 (the level as built). The
// table lists, per mode, the levels the planner did NOT win at the top tier, with the highest tier it did win them at.
// A level missing here is proven at the top. Rerun the proofs after any change to a villain or a level.
export const HEAT_TOP = 4;
// 2026-12-02 proofs (tiers: 1 = as built, 2 = heat 1.12, 3 = 1.24, 4 = 1.36). Plain planner, and `--depth2` where it
// gave up (Medium 17, 23, 38; Hard 23, 33). Hard 38 stays at tier 1 on its 0.8.19 proof (the planner alone does not
// finish it at any heat). Medium 39 and 47: tier 1 until their depth-2 runs say more.
export const HEAT_CAP = {
  medium: { 7: 3, 11: 3, 17: 3, 23: 3, 24: 3, 37: 3, 38: 3, 39: 1, 47: 1 },
  hard: { 7: 1, 11: 2, 14: 3, 23: 3, 27: 3, 32: 1, 33: 2, 37: 2, 38: 1, 39: 1, 46: 3, 57: 3 },
};
export const heatCap = (id, mode) => { const c = (HEAT_CAP[mode] || {})[id]; return c == null ? HEAT_TOP : c; };
