// LUCKY RUN (0.8.22). mykee 2026-12-03 03:20 UTC, picking where the twist levels live: "Lucky run + daily twist".
// What he picked (my card): "one door on the map; five dealt vaults in a row; pick one of three powers after each
// win; the chest grows; one loss ends the run."
//
// The rules, all of them here (pure: no DOM, no clock; main.js draws and runs it, tools/test-run.mjs holds it):
//   deals    five different deals of the PROVEN twist deck (src/data/twistdeck.js), only vaults he has passed and
//            villains he has met on the road (as the Daily Twist), walked from the run's own seed, easiest vault first
//   powers   after each win he takes ONE of three start boosters. It is LENT: free, on every vault left in the run,
//            never taken from his own stack, gone when the run ends. They add up: the last vault is played with four
//   chest    every win drops coins into the run's chest (engine/mint.js luckyRun.chest, a growing step); the fifth
//            win adds one booster to keep
//   the end  one loss ends the run, and so does the fifth win. Either way the chest is HIS: nothing won is ever
//            taken back (no "all or nothing": the guardrail is that play never punishes)
//   entry    one free run a calendar day (no countdown shown as pressure; a missed day changes nothing)
// Difficulty never reads coins, purchases or ads: a run's deals depend only on the seed and the road he has opened.
import { dealPick, deckFit } from './data/twists.js';
import { FAUCETS } from './engine/mint.js';

export const RUN_LEN = 5, RUN_PICKS = 3;
// what a run can lend (economy.js BOOSTERS ids). Not `rewind`: that one lives on the fail page, and a run ends on a loss.
export const RUN_POWERS = ['stone', 'golden', 'time', 'sponge', 'nest', 'snips', 'scare'];
const F = () => FAUCETS.luckyRun;

// a small seeded walk (mulberry32): the same seed deals the same run on every phone
const rng = (seed) => { let a = (seed >>> 0) || 1; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// the deals of the deck this player is ready for: vaults he has passed, villains he has met (twists.js deckFit)
export const runFit = (levels, deck, unlocked) => deckFit(levels, deck, unlocked);
// may a run start? Five different deals must fit him (a new player sees no door yet)
export const runReady = (levels, deck, unlocked) => runFit(levels, deck, unlocked).length >= RUN_LEN;
// the five deals of a run: drawn without repeats, never two of the same vault, then put in the road's order (easiest first)
export function runDeals(seed, levels, deck, unlocked) {
  const fit = runFit(levels, deck, unlocked), R = rng(seed), bag = fit.slice(), out = [], vaults = new Set();
  while (out.length < RUN_LEN && bag.length) {
    const n = bag.splice(Math.floor(R() * bag.length), 1)[0], v = dealPick(n, levels).vault;
    if (vaults.has(v)) continue;
    vaults.add(v); out.push(n);
  }
  return out.length === RUN_LEN ? out.sort((a, b) => dealPick(a, levels).vault - dealPick(b, levels).vault || a - b) : [];
}
// a new run: { seed, deals, at, powers, chest, wins, over, won }
export function runStart(seed, levels, deck, unlocked) {
  const deals = runDeals(seed, levels, deck, unlocked);
  return deals.length ? { seed: seed >>> 0, deals, at: 0, powers: [], chest: 0, wins: 0, over: false, won: false, offer: null } : null;
}
export const dealOf = (n, levels) => dealPick(n, levels); // what a deal is ({ vault, rule, cast, mods }), for the run's page
export const runDeal = (S) => (S && !S.over ? S.deals[S.at] : -1); // the deal to play now
// the three powers offered after win number `wins` (1..4): different from each other and from what he already holds
export function runOffer(S) {
  const R = rng((S.seed ^ (0x9e3779b9 * (S.wins + 1))) >>> 0), bag = RUN_POWERS.filter((p) => !S.powers.includes(p)), out = [];
  while (out.length < RUN_PICKS && bag.length) out.push(bag.splice(Math.floor(R() * bag.length), 1)[0]);
  return out;
}
// what a win at step `i` (0-based) drops into the chest
export const runStep = (i) => F().chest[Math.max(0, Math.min(F().chest.length - 1, i))];
export const runFull = () => F().chest.slice(0, RUN_LEN).reduce((a, b) => a + b, 0); // a whole run's coins
// a vault of the run was won: the chest grows; the fifth win ends the run, any other offers three powers
export function runWin(S) {
  if (!S || S.over) return S;
  const o = { ...S, chest: S.chest + runStep(S.wins), wins: S.wins + 1, powers: S.powers.slice() };
  if (o.wins >= RUN_LEN) { o.over = true; o.won = true; o.offer = null; }
  else { o.at = S.at + 1; o.offer = runOffer(o); }
  return o;
}
// he takes one of the three: it is lent for every vault left
export function runPick(S, id) {
  if (!S || S.over || !S.offer || !S.offer.includes(id)) return S;
  return { ...S, powers: [...S.powers, id], offer: null };
}
// a vault of the run was lost (or left): the run ends, the chest stays his
export function runLose(S) { return !S || S.over ? S : { ...S, over: true, won: false, offer: null }; }
// what the run pays when it ends: the chest's coins, and the booster of a whole run
export function runPay(S) {
  if (!S || !S.over) return { coins: 0, booster: null };
  return { coins: S.chest, booster: S.won ? RUN_POWERS[(S.seed >>> 3) % RUN_POWERS.length] : null };
}
// the start boosters a run vault is played with: { stone: true, ... }
export const runBoost = (S) => Object.fromEntries(((S && S.powers) || []).map((p) => [p, true]));
// one free run a calendar day: may he start one today? (save.run = { day, live })
export const runFree = (save, today) => !(save && save.run && save.run.day === today);
