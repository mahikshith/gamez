// The Lucky Spin (0.8.15, mykee: "a celebration wheel ... the user pushes the lever ... a reward, or try again by
// watching an ad"). Pure rules, on the phone only. node tools/test-spin.mjs
//
// Honest by design (the owner's guardrails, and Google Play's rule for random items that can be bought):
//   - not every pull wins (mykee, 12:41: "remove every spin wins, because every spin doesn't win"): on SPIN.miss
//     pulls in a hundred a villain comes up and takes the prize (0.8.23: on a mixed row of three different
//     pictures; only a prize lines up). It has its own stated odds, and it is never a staged near miss ("two the
//     same and the third just past" is never shown);
//   - a lost pull is lost (0.8.16, mykee after playing 0.8.15: "for every turn users were able to get a reward ... it
//     shouldn't be like that ... the entire game will revolve around rotating the slot machine"). 0.8.15 gave the coins
//     back on a villain row and a free Try again after a video, so every pull ended in a prize and nothing was ever
//     spent. Now the coins or the video of a lost pull are spent, there is no Try again, and the villains come on 45
//     pulls in a hundred instead of 25: the machine is a place to spend, with its odds on the page beside the buttons;
//   - the villains never come more than SPIN.missRow times in a row (the pull after that always wins), a player's
//     very first pull always wins, and a cheer-up spin always wins (a gift to a player who is down is not taken away);
//   - 2026-12-04 (the accepted rules, sections 1 and 4): the very first pull lends an egg skin he does not own for
//     SPIN.loan levels (his first taste of the looks), and the first pull of every day wins a small prize (small coins
//     or a booster). The Prizes and Odds page says both, and why the real share of winning pulls is better than the
//     stated one;
//   - the odds are shown (oddsFor(save): the villains' row and every prize, as they stand for HIM). 2026-12-13: the big
//     rows follow his journey (luck(): reach, stars, today's chosen videos), never his purse, spend or purchases;
//   - a roll is one uniform draw; nothing about his money (purse, spend, purchases) changes it;
//   - no timer anywhere: a spin never expires.
//
// How spins are earned: by progress only (mykee: "as the user keeps progressing levels one by one it should be like an
// unlockable", and a wheel that hands out gifts every day would give the shop away). One spin for every SPIN.every
// FRESH wins: a level passed for the first time, or with more stars than before, or the day's Daily Vault. Replaying
// an old level for the same stars moves nothing. The meter on the map and the win card counts down ("2 more levels to
// your spin"). Never before level SPIN.from is won. Spins wait in the bank (at most SPIN.bankMax). With no spin banked, the wheel offers a spin by a chosen video (SPIN.adPerDay a day) and a
// spin for coins at a price that climbs through the day (SPIN.coin: six a day at most, so nobody can pour a whole purse
// into it), the odds beside the price. (2026-12-05 mykee: "Rather than 3 free spins, we should provide one or two let
// them spend more for fun": the bank holds two free spins (was three), one cheer-up spin a day (was two), and the coin
// ladder runs to six a day (was three), each dearer than the last, the odds the same as ever.)
//
// The engine around it (mykee: "the reward should also depend on how much time the user spends on the game, level and
// a lot of other factors"). What it may change, the same for every player at the same point of the game:
//   - how fast spins come: fresh wins, and time in the game (every SPIN.playEvery levels PLAYED in a day, won or lost,
//     is one more step, at most SPIN.playMax a day), so a stuck player still gets there;
//   - how big the prizes are: tier(save) grows with the world reached and multiplies the coin slices (the wheel shows
//     the real amounts);
//   - when the wheel is shown (main.js asks brain.gate).
// What it may never change: the odds by money. (2026-12-13: the big rows by his journey only, luck() below.)
//
//   - a cheer-up spin (mykee: "when the user feels down and cannot win a level and tried at least three times, we could
//     show it so that they feel great"): the third loss in a row on a level banks one free spin, once per level, at
//     most SPIN.cheerMax a day. A gift, not a sale: nothing is asked for it.
//
// save.spin = { wins, bank, sure (banked spins that are cheer-up spins), miss (villain rows in a row just now),
//   again (unused since 0.8.16, kept 0), t: { day, ad, coin, played, steps, cheer, retry, pulls (pulls today) },
//   n, cheered: [levelId, ...], kept: ['skin:dino', ...] (things to keep won here: never twice) }   (state() makes any save safe)
import { firstOf, ROAD_N } from './road.js'; // 0.8.17: sixty levels, six a world (2026-12-13: ROAD_N, the whole road, for luck())
import { FAUCETS, shopPrice } from './engine/mint.js'; // 0.8.17: the coin prizes and the wheel's sizes live in the Mint
import { BOOSTERS, BOOSTER_ORDER, HEN_SKINS, HEN_SKIN_ORDER, CHICK_IDS, CHICK_PRICES, ITEMS, CHARGE_ITEM, GIFT_MAX, GIFT_FULL, MAX_CHARGES, MAX_TICKETS, COUPON, couponHeld, unlockables, giftBooster, sanitizeWallet, ownedCount, ownsHenSkin, ownsChick, SKINS, SKIN_ORDER, ownsSkin } from './economy.js';
import { dirState, startLoan } from './director.js'; // 2026-12-04: a skin loan is worn like a free try (the Director's trial)

export const SPIN = { loan: 3, every: 3, from: 3, bankMax: 2, adPerDay: 3, coin: [400, 550, 750, 1000, 1300, 1700].map((c) => shopPrice('item', c)), rareCoins: 1500, playEvery: 4, playMax: 2, tierAt: [firstOf(2), firstOf(5), firstOf(8)], tierX: FAUCETS.spin.tierX.slice(), cheerAt: 3, cheerMax: 1, miss: 45, missRow: 2 };

// The prizes, stage by stage (2026-12-04, the accepted rules' section 4; mykee 16:41: "the casino also depends upon how
// the user interacts with the game ... how many levels they have crossed" and "daily at least for the small powers and
// the small coins, we should make it winnable. But all these skins we need to make it a bit of hard to achieve").
// What can be won grows with the road, never with the purse: stage 1 from level 4, stage 2 once world 2's boss is won,
// stage 3 after world 5's boss, stage 4 after world 8's (SPIN.tierAt, the same points as the wheel's sizes). The odds
// of every row are on the Prizes and Odds page and are the same for every player at the same stage.
// w = weight = the share in a hundred of the pulls that WIN (each stage's weights add up to 100):
//   c1 small coins, b1 a booster: half of all winning pulls at stage 1, a little under at the later ones (b2 counted)
//   ln a skin LOAN (an egg skin he does not own, worn for SPIN.loan levels): 15 of the winning pulls = 1 pull in 12
//   rs an egg skin to KEEP (stage 3 on): 3 of the winning pulls = 1 pull in 61
//   rare a hen outfit or a power chick to KEEP (stage 4): 2 of the winning pulls = 1 pull in 91
// A thing to keep never comes twice (spin state `kept`, and what is owned is never drawn).
// 0.8.23 (mykee 2026-12-03 18:16: "even if all the three line up for a villain, we should give benefit ... 2 or 3
// seconds kind of an advantage for the user during that particular villain; if the user has already crossed it, some
// other bonus"): THREE of a villain (vr, from stage 2) is a prize of its own, with its own stated odds: a head start
// against him. In the next level he lives in, every villain keeps away for WARD.secs at the start (the Scarecrow's
// rule, shorter). The villain is one still ahead on the road (main.js); with none ahead, or WARD.max held already, it
// pays coins instead. It is a row of the SAME villain tile the lost pull shows once, so it has no tile of its own.
const ROW = {
  c1: { kind: 'coins', n: FAUCETS.spin.coins[0] }, // 0.8.17 the Mint: 50 / 100 / 250 (x the wheel's size)
  b1: { kind: 'booster', n: 1 },
  cp: { kind: 'coupon', n: 1 }, // 0.8.15: a half-price ticket for one thing to own (economy.js COUPON)
  c2: { kind: 'coins', n: FAUCETS.spin.coins[1] },
  ch: { kind: 'charge', n: 1 },
  sh: { kind: 'scare', n: 1 }, // 0.8.15: a Scarecrow (villains keep away at the start of one level)
  b2: { kind: 'booster', n: 2 },
  c3: { kind: 'coins', n: FAUCETS.spin.coins[2] },
  sk: { kind: 'skip', n: 1 },
  ln: { kind: 'loan', n: SPIN.loan },
  rs: { kind: 'keepskin', n: 1 },
  rare: { kind: 'rare', n: 1 },
  vr: { kind: 'ward', n: 1 },
  // 2026-12-13 (mykee 07:55, yes to "Mirror and laser prizes in the Lucky Spin"): a spare Mirror Shield (it blocks one more
  // beam shot in a beam level, after the level's own) and a Laser cannon (the orb's power, fired from its own button in any
  // level). Both from stage 2, 3 in a hundred winning pulls each, from the half-price ticket, the charge and the middle coins (the small coins and boosters keep their half); a full stack pays coins.
  mr: { kind: 'mirror', n: 1 },
  lz: { kind: 'laser', n: 1 },
};
export const STAGE_W = {
  1: { c1: 25, b1: 25, cp: 13, ch: 14, sh: 8, ln: 15 },
  2: { c1: 20, b1: 20, cp: 4, c2: 6, ch: 5, sh: 4, b2: 8, c3: 3, sk: 3, ln: 15, vr: 6, mr: 3, lz: 3 },
  3: { c1: 20, b1: 20, cp: 4, c2: 5, ch: 5, sh: 4, b2: 8, c3: 2, sk: 3, ln: 15, rs: 3, vr: 5, mr: 3, lz: 3 },
  4: { c1: 20, b1: 20, cp: 4, c2: 4, ch: 5, sh: 4, b2: 8, c3: 1, sk: 3, ln: 15, rs: 3, rare: 2, vr: 5, mr: 3, lz: 3 },
};
export const STAGES = 4;
export const TABLES = Object.fromEntries(Object.entries(STAGE_W).map(([k, W]) => [k, Object.keys(ROW).filter((id) => W[id]).map((id) => ({ id, ...ROW[id], w: W[id] }))]));
export const table = (st = STAGES) => TABLES[Math.max(1, Math.min(STAGES, Math.floor(st) || STAGES))];
export const TABLE = TABLES[STAGES]; // the whole wheel (the last stage): every row there is
// 2026-12-13 LUCK (mykee 00:05: "make it extremely rare ... lucky spin should depend on many factors like ads watched per
// day, player journey, how are they playing the game ... if they really unlocked the entire game then it's all right").
// The big rows (RARE.ids: the egg skin to keep, the hen outfit or chick to keep, the big coin row) come at their stage's
// stated weight only to a player who has opened the whole road; before that at luck() of it, the rest going to the small
// coins and the booster. luck() reads the JOURNEY only: how far along the road (reach), how well he plays it (his stars
// on the levels won), and the videos he chose today (up to RARE.vids). Never coins, purchases, Premium or spend: odds that
// rise with money paid are the loot-box pattern stores and regulators refuse. The odds page shows HIS odds (wheel(save)).
export const RARE = { ids: ['rs', 'rare', 'c3'], floor: 0.1, reach: 0.3, play: 0.1, vids: 3, vid: 0.1, cap: 0.5 };
export function luck(save, o = {}) {
  const un = Math.max(1, Math.floor(Number(save && save.unlocked) || 1));
  if (un > ROAD_N) return 1; // the whole road open: the stated weights
  const st = (save && save.stars) || {}, won = Object.keys(st).filter((k) => /^\d+$/.test(k) && st[k] > 0), avg = won.length ? won.reduce((a, k) => a + Math.min(3, st[k]), 0) / (won.length * 3) : 0;
  const v = Math.max(0, Math.min(RARE.vids, Math.floor(Number(o.videos) || 0)));
  return Math.min(RARE.cap, RARE.floor + RARE.reach * ((un - 1) / ROAD_N) + RARE.play * avg + RARE.vid * (v / RARE.vids));
}
// the table of one save's pulls: the stage's rows, the big ones at luck() of their weight (the weights still add to 100)
export function tableFor(save, o = {}) {
  const T = table(stage(save)), k = luck(save, o); if (k >= 1) return T;
  let freed = 0; const out = T.map((q) => { if (!RARE.ids.includes(q.id)) return { ...q }; const w = q.w * k; freed += q.w - w; return { ...q, w }; });
  const c = out.find((q) => q.id === 'c1'), b = out.find((q) => q.id === 'b1'); c.w += freed / 2; b.w += freed / 2;
  return out;
}
export const WARD = { secs: 3, max: 3, share: 0.3 }; // 2026-12-11: the Scarecrow is 6 s now, a head start half of it; its worth stays 0.3 of a Scarecrow's price (as when it was 6 s of 20)
export const wardsHeld = (wallet, who) => Math.max(0, Math.min(WARD.max, Math.floor(Number(((wallet && wallet.wards) || {})[who]) || 0)));
const TOTAL = 100; // every stage's weights add up to this (tools/test-spin.mjs)
// the villains' row: no prize
export const VILLAIN = { id: 'vil', kind: 'villain', n: 0 };
// what the two tools are worth (a full stack pays this; the reveal's worth line): a booster's worth, as a Scarecrow
export const TOOL_PRIZE = { mirror: { name: 'Mirror Shield', worth: Math.round(BOOSTERS.scare.price / 5) * 5 }, laser: { name: 'Laser cannon', worth: Math.round(BOOSTERS.scare.price / 5) * 5 } };
let MISS = SPIN.miss / 100;
// 2026-12-14 the WEB portals (no money there; Poki rules out gambling-like play): the machine is free or a video only,
// never coins, and every pull wins (no villains' row). main.js calls this once with !ads.moneyShop.
export function spinWeb(on) { SPIN.web = !!on; SPIN.miss = on ? 0 : 45; MISS = SPIN.miss / 100; }
// of all pulls in the long run, the share that win: the villains come on MISS of the pulls that may lose, and never
// more than SPIN.missRow times in a row, so 1 / (1 + MISS + MISS^2) = 0.605 at 45 and 2 (six pulls in ten win)
export const hitRate = () => { let n = 0; for (let k = 0; k <= SPIN.missRow; k++) n += MISS ** k; return 1 / n; };
// the odds of one pull as shown to the player: every prize, then the villains: [{ id, kind, n, pct }] (they add up to 100)
// st: the stage (1..4; left out: the whole wheel). It reads the stage only: never the purse, a purchase or a video.
export const odds = (st = STAGES) => [...table(st).map((s) => ({ id: s.id, kind: s.kind, n: s.n, pct: ((s.w * 100) / TOTAL) * (1 - MISS) })), { ...VILLAIN, pct: SPIN.miss }];
// the wheel as drawn for this save: [{ id, kind, n (coins already x tier), pct }]
export const strip = (save, o = {}) => wheel(save, o).filter((o) => o.kind !== 'ward'); // the reels' tiles: every prize and the villain (three of him are the ward's row)
export const oddsFor = (save, o = {}) => [...tableFor(save, o).map((s) => ({ id: s.id, kind: s.kind, n: s.n, pct: ((s.w * 100) / TOTAL) * (1 - MISS) })), ...(SPIN.miss ? [{ ...VILLAIN, pct: SPIN.miss }] : [])]; // (his odds: luck() of the big rows)
export const wheel = (save, o = {}) => oddsFor(save, o).map((o) => (o.kind === 'coins' ? { ...o, n: Math.round((o.n * coinX(save)) / 5) * 5 } : o));
// each slice's arc on the wheel as fractions of a turn, clockwise from the top: [{ id, a0, a1 }]
// ---- the reels (render/slot.js draws them): // each reel carries the same prizes in an order of its own, so the three never run side by side in step. The order is
// a stride through the prizes; 2026-12-04: the stride is one that shares no factor with how many there are (the Spin's
// stages give 7, 11, 12 or 13 tiles: a stride of 7 on 7 tiles, or 3 on 12, showed one tile only on that reel).
const gcd = (a, b) => (b ? gcd(b, a % b) : a), STRIDES = new Map();
const strideOf = (reel, n) => {
  let L = STRIDES.get(n);
  if (!L) { L = []; for (const x of [1, 3, 7, 5, 11, 13, 9, 17, 19]) { const m = x % n; if (m && gcd(m, n) === 1 && !L.includes(m)) L.push(m); if (L.length === 3) break; } while (L.length < 3) L.push(1); STRIDES.set(n, L); }
  return L[reel] || 1;
};
export const stripAt = (reel, k, n) => ((((k % n) + n) % n) * strideOf(reel, n)) % n; // the prize index at place k of a reel
export function slices(st = STAGES) { let a = 0; return table(st).map((s) => { const a0 = a; a += s.w / TOTAL; return { id: s.id, a0, a1: a }; }); }

const int = (v, hi) => Math.max(0, Math.min(hi, Math.floor(Number(v) || 0)));
export function state(save) {
  const s = save.spin && typeof save.spin === 'object' ? save.spin : {};
  const v = s.t && typeof s.t === 'object' ? s.t : {};
  const bank = int(s.bank, SPIN.bankMax);
  return (save.spin = { wins: int(s.wins, SPIN.every - 1), bank, sure: int(s.sure, bank), miss: int(s.miss === true ? 1 : s.miss, SPIN.missRow), again: 0, t: { day: typeof v.day === 'string' ? v.day : '', ad: int(v.ad, 99), coin: int(v.coin, 99), played: int(v.played, 999), steps: int(v.steps, 99), cheer: int(v.cheer, 99), retry: int(v.retry, 99), pulls: int(v.pulls, 999) }, n: int(s.n, 1e9), cheered: Array.isArray(s.cheered) ? s.cheered.filter((x) => Number.isFinite(x)).slice(-80) : [], kept: Array.isArray(s.kept) ? s.kept.filter((x) => typeof x === 'string').slice(-80) : [] });
}
// the wheel exists for this player (nothing is offered in the first levels)
export const open = (save) => (save.unlocked || 1) > SPIN.from;
export const banked = (save) => (open(save) ? state(save).bank : 0);
// levels still to win for the next spin (the meter): 1..SPIN.every
export const left = (save) => SPIN.every - state(save).wins;
export const meter = (save) => ({ have: state(save).wins, of: SPIN.every, left: left(save), bank: banked(save) });

// the wheel's size: 0..3 by the level reached (worlds 3, 6 and 9 open the next one: levels 13, 31, 49 on the 60-level road). Coins on the wheel are x tierX.
export const tier = (save) => SPIN.tierAt.filter((lv) => (save.unlocked || 1) >= lv).length;
// the stage (1..4) of the prizes: the same points of the road as the wheel's sizes (world 2's, 5th's and 8th's boss won)
export const stage = (save) => tier(save) + 1;
export const coinX = (save) => SPIN.tierX[tier(save)];
const step = (S) => { S.wins++; if (S.wins < SPIN.every) return false; S.wins = 0; if (S.bank < SPIN.bankMax) S.bank++; return true; };
// a level was played to its end, won or lost (the caller leaves out runs given up in the first seconds): time in the
// game. Every SPIN.playEvery of them in a day is one step on the meter, at most SPIN.playMax steps a day.
export function notePlayed(save, dayStr) {
  if (!open(save)) return false;
  const S = today(save, dayStr);
  S.t.played++;
  if (S.t.played % SPIN.playEvery || S.t.steps >= SPIN.playMax) return false;
  S.t.steps++;
  return step(S);
}
// a level was lost. failsInRow: losses in a row on this level, this one included (director.js keeps it). The third
// banks a cheer-up spin: once per level, at most SPIN.cheerMax a day, never over the bank's size. true when given now.
export function noteLoss(save, levelId, failsInRow, dayStr) {
  if (!open(save) || !(levelId > 0) || failsInRow < SPIN.cheerAt) return false;
  const S = today(save, dayStr);
  if (S.cheered.includes(levelId) || S.t.cheer >= SPIN.cheerMax || S.bank >= SPIN.bankMax) return false;
  S.cheered = [...S.cheered, levelId].slice(-80); S.t.cheer++; S.bank++; S.sure++; // a cheer-up spin always wins
  return true;
}
// a level was won. fresh: first time passed, or more stars than before, or today's Daily Vault (the caller knows).
// The meter moves only on a fresh win; returns true when this win earned a spin.
export function noteWin(save, fresh = true) {
  if (!open(save) || !fresh) return false;
  return step(state(save));
}
// ---- the ways to spin right now (dayStr: the game's own day key; the video and coin counts start again each day).
// free: a banked spin. ad: a chosen video, only with nothing banked. coin: the price of the next coin spin today
// (null once today's ladder is used up, or while a free spin waits). retry: always null since 0.8.16 (a lost pull is
// lost). sure: the next pull cannot meet the villains (after SPIN.missRow villain rows in a row, the first pull ever, a
// cheer-up spin).
function today(save, dayStr) { const S = state(save); if (dayStr && S.t.day !== dayStr) S.t = { day: dayStr, ad: 0, coin: 0, played: 0, steps: 0, cheer: 0, retry: 0, pulls: 0 }; return S; }
export function ways(save, dayStr) {
  const S = today(save, dayStr), on = open(save);
  const coin = S.t.coin < SPIN.coin.length ? Math.round((SPIN.coin[S.t.coin] * coinX(save)) / 10) * 10 : null; // the price grows with the wheel
  return { free: on && S.bank > 0, ad: on && !S.bank && S.t.ad < SPIN.adPerDay, coin: on && !S.bank && !SPIN.web ? coin : null, adLeft: Math.max(0, SPIN.adPerDay - S.t.ad), retry: null, sure: on && !!(S.miss >= SPIN.missRow || !S.n || !S.t.pulls || (S.bank > 0 && S.sure > 0)) }; // (2026-12-04: the first pull of each day always wins too)
}

// one uniform draw over the prizes' weights: rand() in [0, 1). Returns the prize's row.
export function roll(rand = Math.random, st = STAGES) {
  const T = Array.isArray(st) ? st : table(st); // (st: a stage, or one player's table: tableFor)
  let x = Math.min(0.999999, Math.max(0, rand())) * TOTAL;
  for (const s of T) { if (x < s.w) return s; x -= s.w; }
  return T[T.length - 1];
}
// the first pull of a day: a small prize, small coins or a booster in the share their weights have at this stage
export function rollSmall(x, st = STAGES) {
  const T = Array.isArray(st) ? st : table(st), c = T.find((q) => q.id === 'c1'), b = T.find((q) => q.id === 'b1');
  return Math.min(0.999999, Math.max(0, x)) * (c.w + b.w) < c.w ? c : b;
}
// the egg skin a loan lends: one he does not own and has not worn on a try yet (else any he does not own); none while
// another skin is on a try (the loan would end it), and none when he owns every egg. rand picks among equals.
export function loanPick(save, rand = Math.random) {
  const D = dirState(save), w = sanitizeWallet(save.wallet);
  if (D.trial) return null;
  const pool = SKIN_ORDER.filter((id) => SKINS[id].price > 0 && SKINS[id].trail == null && !ownsSkin(w, id)), fresh = pool.filter((id) => !D.trials.skins.includes(id)), L = fresh.length ? fresh : pool;
  return L.length ? L[Math.min(L.length - 1, Math.floor(rand() * L.length))] : null;
}
// what a slice turns into for this wallet (which booster, which rare bird). rand picks among equals.
// -> { id, kind, n, item?, name, worth }   kind: coins | booster | charge | skip | hen | chick
export function prizeFor(slice, wallet, rand = Math.random, x = 1, ctx = {}) {
  const pick = (list) => list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
  if (slice.kind === 'ward') { // ctx.wardWho: a villain still ahead of him (main.js); none, or the most already held: coins
    const who = ctx && ctx.wardWho;
    if (!who || wardsHeld(wallet, who) >= WARD.max) { const n = Math.round((FAUCETS.spin.coins[1] * x) / 5) * 5; return { id: slice.id, kind: 'coins', n, name: `${n} coins`, worth: n, instead: 'ward' }; }
    return { id: slice.id, kind: 'ward', n: 1, item: who, name: 'Head start', worth: Math.round((BOOSTERS.scare.price * WARD.share) / 5) * 5 };
  }
  if (slice.kind === 'coins') { const n = Math.round((slice.n * x) / 5) * 5; return { id: slice.id, kind: 'coins', n, name: `${n} coins`, worth: n }; }
  if (slice.kind === 'loan') { // ctx.loan: the egg skin to lend (spin() picks it from the save); none to lend: a booster instead (the odds page says so)
    const id = ctx && ctx.loan;
    if (!id || !SKINS[id]) return { ...prizeFor(TABLE.find((q) => q.id === 'b1'), wallet, rand, x, ctx), id: slice.id, instead: 'loan' };
    return { id: slice.id, kind: 'loan', n: SPIN.loan, item: id, name: SKINS[id].name, worth: 0 }; // worn, never kept: worth no coins
  }
  if (slice.kind === 'keepskin') { // an egg skin to KEEP: one not owned and never won here; none left: coins
    const kept = (ctx && ctx.kept) || [], pool = SKIN_ORDER.filter((id) => SKINS[id].price > 0 && SKINS[id].trail == null && !ownsSkin(wallet, id) && !kept.includes('skin:' + id));
    if (!pool.length) return rareCoinsOf(slice, x);
    const id = pick(pool); return { id: slice.id, kind: 'skin', n: 1, item: id, name: SKINS[id].name, worth: SKINS[id].price, rare: true };
  }
  if (slice.kind === 'charge') return { id: slice.id, kind: 'charge', n: slice.n, name: CHARGE_ITEM.name, worth: CHARGE_ITEM.price * slice.n };
  if (slice.kind === 'skip') return { id: slice.id, kind: 'skip', n: 1, name: ITEMS.skip.name, worth: ITEMS.skip.price };
  if (slice.kind === 'mirror' || slice.kind === 'laser') return { id: slice.id, kind: slice.kind, n: 1, name: TOOL_PRIZE[slice.kind].name, worth: TOOL_PRIZE[slice.kind].worth };
  if (slice.kind === 'booster') { // any booster but the Scarecrow (it has its own slice), one with room in the bag first
    const all = BOOSTER_ORDER.filter((b) => b !== 'scare'), room = all.filter((b) => ownedCount(wallet, b) + slice.n <= GIFT_MAX), b = pick(room.length ? room : all);
    return { id: slice.id, kind: 'booster', n: slice.n, item: b, name: BOOSTERS[b].name, worth: BOOSTERS[b].price * slice.n };
  }
  if (slice.kind === 'scare') return { id: slice.id, kind: 'booster', n: slice.n, item: 'scare', name: BOOSTERS.scare.name, worth: BOOSTERS.scare.price * slice.n };
  if (slice.kind === 'coupon') { // a ticket already held, or nothing left to use one on: coins instead (said on the odds sheet)
    const U = unlockables(wallet);
    if (couponHeld(wallet) || !U.length) { const n = Math.round((COUPON.coins * x) / 5) * 5; return { id: slice.id, kind: 'coins', n, name: `${n} coins`, worth: n, instead: 'coupon' }; }
    return { id: slice.id, kind: 'coupon', n: 1, name: 'Half-price ticket', worth: Math.round(U.reduce((a, u) => a + u.price, 0) / U.length * COUPON.off) };
  }
  // the rare bird: a hen outfit or a power chick the player does not own (never a real-money one); none left: coins
  const kept = (ctx && ctx.kept) || [];
  const hens = HEN_SKIN_ORDER.filter((h) => !HEN_SKINS[h].premium && HEN_SKINS[h].price > 0 && !ownsHenSkin(wallet, h) && !kept.includes('hen:' + h));
  const chicks = CHICK_IDS.filter((c) => !ownsChick(wallet, c) && !kept.includes('chick:' + c));
  const pool = [...hens.map((h) => ({ kind: 'hen', item: h, name: HEN_SKINS[h].name, worth: HEN_SKINS[h].price })), ...chicks.map((c) => ({ kind: 'chick', item: c, name: c, worth: CHICK_PRICES[c] }))];
  if (!pool.length) return rareCoinsOf(slice, x);
  return { id: slice.id, n: 1, rare: true, ...pick(pool) };
}
// 2026-12-13: nothing rare left to win (he owns it all): the big coin row's coins, never a lump past it (it was 1500
// coins flat: a payer who owned everything could pass the Mint's day ceiling on it)
const rareCoinsOf = (slice, x) => { const n = Math.round((FAUCETS.spin.coins[2] * x) / 5) * 5; return { id: slice.id, kind: 'coins', n, name: `${n} coins`, worth: n, rare: true, instead: 'rare' }; };
// put a prize into a wallet (a full stack pays its coin price instead, so a winning pull is never empty)
export function grant(wallet, P) {
  const w = sanitizeWallet(wallet);
  if (P.kind === 'coins') w.coins += P.n;
  else if (P.kind === 'booster') return giftBooster(w, P.item, P.n); // a full stack pays the Mint's gift share in coins (a quarter), so a winning pull is never empty
  else if (P.kind === 'coupon') { w.coupon = 1; w.couponExp = Date.now() + COUPON.hours * 3600e3; } // (2026-12-17: good for a day)
  else if (P.kind === 'ward') w.wards = { ...w.wards, [P.item]: Math.min(WARD.max, wardsHeld(w, P.item) + 1) };
  else if (P.kind === 'charge') { const n = Math.min(P.n, MAX_CHARGES - w.charges); w.charges += n; w.coins += Math.round(((P.n - n) * CHARGE_ITEM.price * GIFT_FULL) / 5) * 5; } // 0.8.17: a full sack pays the Mint's gift share
  else if (P.kind === 'mirror' || P.kind === 'laser') { const k = P.kind, have = (w.tickets && w.tickets[k]) || 0; if (have < MAX_TICKETS) w.tickets = { ...w.tickets, [k]: have + 1 }; else w.coins += TOOL_PRIZE[k].worth; }
  else if (P.kind === 'skip') { if (w.tickets.skip < MAX_TICKETS) w.tickets = { ...w.tickets, skip: w.tickets.skip + 1 }; else w.coins += ITEMS.skip.price; }
  else if (P.kind === 'hen') { if (!ownsHenSkin(w, P.item)) w.henSkins = [...w.henSkins, P.item]; else w.coins += P.worth; }
  else if (P.kind === 'skin') { if (!ownsSkin(w, P.item)) { w.skins = [...w.skins, P.item]; w.skin = P.item; } else w.coins += P.worth; } // an egg to keep goes on at once
  // (a 'loan' puts nothing in the purse: spin() puts the egg on for SPIN.loan levels, director.js startLoan)
  else if (P.kind === 'chick') { if (!ownsChick(w, P.item)) w.chicks = [...w.chicks, P.item]; else w.coins += P.worth; }
  return w;
}

// ---- spin once. how: 'free' | 'ad' | 'coin'. (For 'ad' the caller has already shown the chosen video.)
// -> null when that way is not open, else { prize, slice, how, paid, miss } with save.wallet and save.spin updated.
// One draw decides: the top SPIN.miss hundredths of it are the villains' row (when this pull may lose at all), the
// rest is spread over the prizes by their weights. On a villain row prize is null; what the pull cost is spent.
export function spin(save, how, dayStr, rand = Math.random, ctx = {}) {
  const W = ways(save, dayStr), S = state(save);
  if (how === 'free' ? !W.free : how === 'ad' ? !W.ad : how !== 'coin' || W.coin == null || sanitizeWallet(save.wallet).coins < W.coin) return null;
  const sure = W.sure, x = Math.min(0.999999, Math.max(0, rand())), first = !S.n, daily = !S.t.pulls;
  let paid = 0;
  let cheer = false;
  if (how === 'free') { cheer = S.sure > 0 && S.miss < SPIN.missRow && S.n > 0; S.bank--; S.sure = Math.max(0, Math.min(S.bank, S.sure - (cheer ? 1 : 0))); } // a cheer-up spin is used first, and only when nothing else makes this pull safe
  else if (how === 'ad') S.t.ad++;
  else { paid = W.coin; save.wallet = sanitizeWallet(save.wallet); save.wallet.coins -= paid; S.t.coin++; } // the price is paid whatever comes up
  S.n++; S.again = 0; S.t.pulls++;
  if (!sure && x >= 1 - MISS) { S.miss++; return { prize: null, slice: VILLAIN, how, paid, miss: true }; } // the villains: no prize
  S.miss = 0;
  // 2026-12-04 (rules sections 1 and 4): the very first pull ever lends an egg skin (the first taste of the looks); the
  // first pull of every other day wins a small prize (small coins or a booster); every other pull is the stage's roll
  const st = stage(save), y = sure ? x : x / (1 - MISS), loan = loanPick(save, rand), cx = { ...ctx, loan, kept: S.kept };
  let slice = first && loan ? TABLE.find((q) => q.id === 'ln') : first || daily ? rollSmall(y, st) : roll(() => y, tableFor(save, { videos: ctx && ctx.videos })), prize = prizeFor(slice, save.wallet, rand, coinX(save), cx);
  // 2026-12-04 the Mint's day ceiling (engine/mint.js DAY, freePay): ctx.room = the coins still free today. A coin prize
  // bigger than that is a booster instead (the reels line up on the booster's row, and the odds page says so), and no
  // pull ever pays coins past it (a full bag's gift share included). The roll itself is the same for everyone.
  const room = ctx && ctx.room != null && Number.isFinite(+ctx.room) ? Math.max(0, Math.floor(+ctx.room)) : Infinity;
  if (prize.kind === 'coins' && prize.n > room) { slice = TABLE.find((q) => q.kind === 'booster') || slice; prize = { ...prizeFor(slice, save.wallet, rand, 1, ctx), n: 1, instead: 'ceiling' }; }
  if (prize.kind === 'loan') startLoan(save, prize.item, SPIN.loan, Number(ctx && ctx.now) || 0, 'spin');
  if (prize.rare && prize.item && (prize.kind === 'skin' || prize.kind === 'hen' || prize.kind === 'chick')) S.kept = [...S.kept, prize.kind + ':' + prize.item].slice(-80);
  const c0 = sanitizeWallet(save.wallet).coins;
  save.wallet = grant(save.wallet, prize);
  const got = Math.max(0, save.wallet.coins - c0);
  if (got > room) save.wallet = { ...save.wallet, coins: c0 + room };
  return { prize, slice, how, paid, miss: false, coins: Math.min(got, room), cheer }; // (cheer: a cheer-up spin's pull: its booster is free help, main.js lends it for the next try)
}
// the mean worth of one WINNING pull in coins (any pull is worth this x hitRate(); boosters at shop price, the rare bird at the mean of what is left): the test
// holds a pull's worth under the first coin price, so a coin spin is a sink on average
export function meanWorth(wallet, x = 1, st = STAGES) {
  let v = 0;
  for (const s of table(st)) {
    if (s.kind === 'booster') { const all = BOOSTER_ORDER.filter((b) => b !== 'scare'); v += (s.w / TOTAL) * s.n * (all.reduce((a, b) => a + BOOSTERS[b].price, 0) / all.length); }
    else if (s.kind === 'rare') {
      const hens = HEN_SKIN_ORDER.filter((h) => !HEN_SKINS[h].premium && HEN_SKINS[h].price > 0 && !ownsHenSkin(wallet, h)).map((h) => HEN_SKINS[h].price), ch = CHICK_IDS.filter((c) => !ownsChick(wallet, c)).map((c) => CHICK_PRICES[c]), all = [...hens, ...ch];
      v += (s.w / TOTAL) * (all.length ? all.reduce((a, b) => a + b, 0) / all.length : SPIN.rareCoins);
    } else if (s.kind === 'keepskin') { const L = SKIN_ORDER.filter((id) => SKINS[id].price > 0 && SKINS[id].trail == null && !ownsSkin(wallet, id)).map((id) => SKINS[id].price); v += (s.w / TOTAL) * (L.length ? L.reduce((a, b) => a + b, 0) / L.length : SPIN.rareCoins); }
    else v += (s.w / TOTAL) * prizeFor(s, wallet, () => 0, x, { wardWho: 'weasel' }).worth; // (a loan counts as the booster it is when nothing can be lent)
  }
  return v;
}
