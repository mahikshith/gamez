// THE PLAYER'S HEAT, proven (0.8.21). The Pacer raises the villains' heat for a player who wins with ease
// (src/engine/pacer.js HEATS, aggroFor; src/sim/sim.js AGGRO). A level may only be played at a heat the planner has won
// it at: `node tools/planner-modes.mjs <mode> --aggro=<k>`. Every level is proven at tier 1 (the level as built). The
// table lists, per mode, the levels the planner did NOT win at the top tier, with the highest tier it did win them at.
// A level missing here is proven at the top. Rerun the proofs after any change to a villain or a level.
export const HEAT_TOP = 4;
export const HEAT_CAP = {
  medium: {},
  hard: {},
};
export const heatCap = (id, mode) => { const c = (HEAT_CAP[mode] || {})[id]; return c == null ? HEAT_TOP : c; };
