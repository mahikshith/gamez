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
//   - the odds are fixed, the same for every player, and shown (odds(): the villains' row and every prize);
//   - a roll is one uniform draw; nothing about the player (purse, spend, mood) changes it;
//   - no timer anywhere: a spin never expires.
//
// How spins are earned: by progress only (mykee: "as the user keeps progressing levels one by one it should be like an
// unlockable", and a wheel that hands out gifts every day would give the shop away). One spin for every SPIN.every
// FRESH wins: a level passed for the first time, or with more stars than before, or the day's Daily Vault. Replaying
// an old level for the same stars moves nothing. The meter on the map and the win card counts down ("2 more levels to
// your spin"). Never before level SPIN.from is won. Spins wait in the bank (at most SPIN.bankMax). With no spin banked, the wheel offers a spin by a chosen video (SPIN.adPerDay a day) and a
// spin for coins at a price that climbs through the day (SPIN.coin: three a day at most, so nobody can pour a purse
// into it), the odds beside the price.
//
// The engine around it (mykee: "the reward should also depend on how much time the user spends on the game, level and
// a lot of other factors"). What it may change, the same for every player at the same point of the game:
//   - how fast spins come: fresh wins, and time in the game (every SPIN.playEvery levels PLAYED in a day, won or lost,
//     is one more step, at most SPIN.playMax a day), so a stuck player still gets there;
//   - how big the prizes are: tier(save) grows with the world reached and multiplies the coin slices (the wheel shows
//     the real amounts);
//   - when the wheel is shown (main.js asks brain.gate).
// What it may never change: the odds. Not by purse, spend, mood or anything else about the player.
//
//   - a cheer-up spin (mykee: "when the user feels down and cannot win a level and tried at least three times, we could
//     show it so that they feel great"): the third loss in a row on a level banks one free spin, once per level, at
//     most SPIN.cheerMax a day. A gift, not a sale: nothing is asked for it.
//
// save.spin = { wins, bank, sure (banked spins that are cheer-up spins), miss (villain rows in a row just now),
//   again (unused since 0.8.16, kept 0), t: { day, ad, coin, played, steps, cheer, retry },
//   n, cheered: [levelId, ...] }   (state() makes any save safe)
import { firstOf } from './road.js'; // 0.8.17: sixty levels, six a world
import { FAUCETS, shopPrice } from './engine/mint.js'; // 0.8.17: the coin prizes and the wheel's sizes live in the Mint
import { BOOSTERS, BOOSTER_ORDER, HEN_SKINS, HEN_SKIN_ORDER, CHICK_IDS, CHICK_PRICES, ITEMS, CHARGE_ITEM, GIFT_MAX, GIFT_FULL, MAX_CHARGES, MAX_TICKETS, COUPON, couponHeld, unlockables, giftBooster, sanitizeWallet, ownedCount, ownsHenSkin, ownsChick } from './economy.js';

export const SPIN = { every: 3, from: 3, bankMax: 3, adPerDay: 3, coin: [400, 550, 750].map((c) => shopPrice('item', c)), rareCoins: 1500, playEvery: 4, playMax: 2, tierAt: [firstOf(2), firstOf(5), firstOf(8)], tierX: FAUCETS.spin.tierX.slice(), cheerAt: 3, cheerMax: 2, miss: 45, missRow: 2 };

// The prizes. w = weight = the odds in percent of a pull that wins (they add up to 100).
export const TABLE = [
  { id: 'c1', kind: 'coins', n: FAUCETS.spin.coins[0], w: 16 }, // (0.8.23: 22 -> 16 and b1 17 -> 15: their share went to the villains' own row, vr) // 0.8.17 the Mint: 20 / 40 / 100 (were 30 / 60 / 150)
  { id: 'b1', kind: 'booster', n: 1, w: 15 },
  { id: 'cp', kind: 'coupon', n: 1, w: 8 }, // 0.8.15: a half-price ticket for one thing to own (economy.js COUPON)
  { id: 'c2', kind: 'coins', n: FAUCETS.spin.coins[1], w: 16 },
  { id: 'ch', kind: 'charge', n: 1, w: 12 },
  { id: 'sh', kind: 'scare', n: 1, w: 6 }, // 0.8.15: a Scarecrow (villains keep away at the start of one level)
  { id: 'b2', kind: 'booster', n: 2, w: 7 },
  { id: 'c3', kind: 'coins', n: FAUCETS.spin.coins[2], w: 5 },
  { id: 'sk', kind: 'skip', n: 1, w: 4 },
  { id: 'rare', kind: 'rare', n: 1, w: 3 },
  // 0.8.23 (mykee 2026-12-03 18:16: "even if all the three line up for a villain, we should give benefit ... 2 or 3
  // seconds kind of an advantage for the user during that particular villain; if the user has already crossed it, some
  // other bonus"): THREE of a villain is a prize of its own, with its own stated odds: a head start against him. In the
  // next level he lives in, every villain keeps away for WARD.secs at the start (the Scarecrow's rule, shorter). The
  // villain is one still ahead on the road (main.js); with none ahead, or WARD.max held already, it pays coins instead.
  // It is a row of the SAME villain tile the lost pull shows once, so it has no tile of its own on the reels (strip()).
  { id: 'vr', kind: 'ward', n: 1, w: 8 },
];
export const WARD = { secs: 6, max: 3, scareS: 20 };
export const wardsHeld = (wallet, who) => Math.max(0, Math.min(WARD.max, Math.floor(Number(((wallet && wallet.wards) || {})[who]) || 0)));
const TOTAL = TABLE.reduce((a, s) => a + s.w, 0);
// the villains' row: no prize
export const VILLAIN = { id: 'vil', kind: 'villain', n: 0 };
const MISS = SPIN.miss / 100;
// of all pulls in the long run, the share that win: the villains come on MISS of the pulls that may lose, and never
// more than SPIN.missRow times in a row, so 1 / (1 + MISS + MISS^2) = 0.605 at 45 and 2 (six pulls in ten win)
export const hitRate = () => { let n = 0; for (let k = 0; k <= SPIN.missRow; k++) n += MISS ** k; return 1 / n; };
// the odds of one pull as shown to the player: every prize, then the villains: [{ id, kind, n, pct }] (they add up to 100)
export const odds = () => [...TABLE.map((s) => ({ id: s.id, kind: s.kind, n: s.n, pct: ((s.w * 100) / TOTAL) * (1 - MISS) })), { ...VILLAIN, pct: SPIN.miss }];
// the wheel as drawn for this save: [{ id, kind, n (coins already x tier), pct }]
export const strip = (save) => wheel(save).filter((o) => o.kind !== 'ward'); // the reels' tiles: every prize and the villain (three of him are the ward's row)
export const wheel = (save) => odds().map((o) => (o.kind === 'coins' ? { ...o, n: Math.round((o.n * coinX(save)) / 5) * 5 } : o));
// each slice's arc on the wheel as fractions of a turn, clockwise from the top: [{ id, a0, a1 }]
export function slices() { let a = 0; return TABLE.map((s) => { const a0 = a; a += s.w / TOTAL; return { id: s.id, a0, a1: a }; }); }

const int = (v, hi) => Math.max(0, Math.min(hi, Math.floor(Number(v) || 0)));
export function state(save) {
  const s = save.spin && typeof save.spin === 'object' ? save.spin : {};
  const v = s.t && typeof s.t === 'object' ? s.t : {};
  const bank = int(s.bank, SPIN.bankMax);
  return (save.spin = { wins: int(s.wins, SPIN.every - 1), bank, sure: int(s.sure, bank), miss: int(s.miss === true ? 1 : s.miss, SPIN.missRow), again: 0, t: { day: typeof v.day === 'string' ? v.day : '', ad: int(v.ad, 99), coin: int(v.coin, 99), played: int(v.played, 999), steps: int(v.steps, 99), cheer: int(v.cheer, 99), retry: int(v.retry, 99) }, n: int(s.n, 1e9), cheered: Array.isArray(s.cheered) ? s.cheered.filter((x) => Number.isFinite(x)).slice(-80) : [] });
}
// the wheel exists for this player (nothing is offered in the first levels)
export const open = (save) => (save.unlocked || 1) > SPIN.from;
export const banked = (save) => (open(save) ? state(save).bank : 0);
// levels still to win for the next spin (the meter): 1..SPIN.every
export const left = (save) => SPIN.every - state(save).wins;
export const meter = (save) => ({ have: state(save).wins, of: SPIN.every, left: left(save), bank: banked(save) });

// the wheel's size: 0..3 by the level reached (worlds 3, 6 and 9 open the next one: levels 13, 31, 49 on the 60-level road). Coins on the wheel are x tierX.
export const tier = (save) => SPIN.tierAt.filter((lv) => (save.unlocked || 1) >= lv).length;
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
function today(save, dayStr) { const S = state(save); if (dayStr && S.t.day !== dayStr) S.t = { day: dayStr, ad: 0, coin: 0, played: 0, steps: 0, cheer: 0, retry: 0 }; return S; }
export function ways(save, dayStr) {
  const S = today(save, dayStr), on = open(save);
  const coin = S.t.coin < SPIN.coin.length ? Math.round((SPIN.coin[S.t.coin] * coinX(save)) / 10) * 10 : null; // the price grows with the wheel
  return { free: on && S.bank > 0, ad: on && !S.bank && S.t.ad < SPIN.adPerDay, coin: on && !S.bank ? coin : null, adLeft: Math.max(0, SPIN.adPerDay - S.t.ad), retry: null, sure: on && !!(S.miss >= SPIN.missRow || !S.n || (S.bank > 0 && S.sure > 0)) };
}

// one uniform draw over the prizes' weights: rand() in [0, 1). Returns the prize's row.
export function roll(rand = Math.random) {
  let x = Math.min(0.999999, Math.max(0, rand())) * TOTAL;
  for (const s of TABLE) { if (x < s.w) return s; x -= s.w; }
  return TABLE[TABLE.length - 1];
}
// what a slice turns into for this wallet (which booster, which rare bird). rand picks among equals.
// -> { id, kind, n, item?, name, worth }   kind: coins | booster | charge | skip | hen | chick
export function prizeFor(slice, wallet, rand = Math.random, x = 1, ctx = {}) {
  const pick = (list) => list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
  if (slice.kind === 'ward') { // ctx.wardWho: a villain still ahead of him (main.js); none, or the most already held: coins
    const who = ctx && ctx.wardWho;
    if (!who || wardsHeld(wallet, who) >= WARD.max) { const n = Math.round((FAUCETS.spin.coins[1] * x) / 5) * 5; return { id: slice.id, kind: 'coins', n, name: `${n} coins`, worth: n, instead: 'ward' }; }
    return { id: slice.id, kind: 'ward', n: 1, item: who, name: 'Head start', worth: Math.round((BOOSTERS.scare.price * WARD.secs) / WARD.scareS / 5) * 5 };
  }
  if (slice.kind === 'coins') { const n = Math.round((slice.n * x) / 5) * 5; return { id: slice.id, kind: 'coins', n, name: `${n} coins`, worth: n }; }
  if (slice.kind === 'charge') return { id: slice.id, kind: 'charge', n: slice.n, name: CHARGE_ITEM.name, worth: CHARGE_ITEM.price * slice.n };
  if (slice.kind === 'skip') return { id: slice.id, kind: 'skip', n: 1, name: ITEMS.skip.name, worth: ITEMS.skip.price };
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
  const hens = HEN_SKIN_ORDER.filter((h) => !HEN_SKINS[h].premium && HEN_SKINS[h].price > 0 && !ownsHenSkin(wallet, h));
  const chicks = CHICK_IDS.filter((c) => !ownsChick(wallet, c));
  const pool = [...hens.map((h) => ({ kind: 'hen', item: h, name: HEN_SKINS[h].name, worth: HEN_SKINS[h].price })), ...chicks.map((c) => ({ kind: 'chick', item: c, name: c, worth: CHICK_PRICES[c] }))];
  if (!pool.length) return { id: slice.id, kind: 'coins', n: SPIN.rareCoins, name: `${SPIN.rareCoins} coins`, worth: SPIN.rareCoins, rare: true };
  return { id: slice.id, n: 1, rare: true, ...pick(pool) };
}
// put a prize into a wallet (a full stack pays its coin price instead, so a winning pull is never empty)
export function grant(wallet, P) {
  const w = sanitizeWallet(wallet);
  if (P.kind === 'coins') w.coins += P.n;
  else if (P.kind === 'booster') return giftBooster(w, P.item, P.n); // a full stack pays the Mint's gift share in coins (a quarter), so a winning pull is never empty
  else if (P.kind === 'coupon') w.coupon = 1;
  else if (P.kind === 'ward') w.wards = { ...w.wards, [P.item]: Math.min(WARD.max, wardsHeld(w, P.item) + 1) };
  else if (P.kind === 'charge') { const n = Math.min(P.n, MAX_CHARGES - w.charges); w.charges += n; w.coins += Math.round(((P.n - n) * CHARGE_ITEM.price * GIFT_FULL) / 5) * 5; } // 0.8.17: a full sack pays the Mint's gift share
  else if (P.kind === 'skip') { if (w.tickets.skip < MAX_TICKETS) w.tickets = { ...w.tickets, skip: w.tickets.skip + 1 }; else w.coins += ITEMS.skip.price; }
  else if (P.kind === 'hen') { if (!ownsHenSkin(w, P.item)) w.henSkins = [...w.henSkins, P.item]; else w.coins += P.worth; }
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
  const sure = W.sure, x = Math.min(0.999999, Math.max(0, rand()));
  let paid = 0;
  let cheer = false;
  if (how === 'free') { cheer = S.sure > 0 && S.miss < SPIN.missRow && S.n > 0; S.bank--; S.sure = Math.max(0, Math.min(S.bank, S.sure - (cheer ? 1 : 0))); } // a cheer-up spin is used first, and only when nothing else makes this pull safe
  else if (how === 'ad') S.t.ad++;
  else { paid = W.coin; save.wallet = sanitizeWallet(save.wallet); save.wallet.coins -= paid; S.t.coin++; } // the price is paid whatever comes up
  S.n++; S.again = 0;
  if (!sure && x >= 1 - MISS) { S.miss++; return { prize: null, slice: VILLAIN, how, paid, miss: true }; } // the villains: no prize
  S.miss = 0;
  let slice = roll(() => (sure ? x : x / (1 - MISS))), prize = prizeFor(slice, save.wallet, rand, coinX(save), ctx);
  // 2026-12-04 the Mint's day ceiling (engine/mint.js DAY, freePay): ctx.room = the coins still free today. A coin prize
  // bigger than that is a booster instead (the reels line up on the booster's row, and the odds page says so), and no
  // pull ever pays coins past it (a full bag's gift share included). The roll itself is the same for everyone.
  const room = ctx && ctx.room != null && Number.isFinite(+ctx.room) ? Math.max(0, Math.floor(+ctx.room)) : Infinity;
  if (prize.kind === 'coins' && prize.n > room) { slice = TABLE.find((q) => q.kind === 'booster') || slice; prize = { ...prizeFor(slice, save.wallet, rand, 1, ctx), n: 1, instead: 'ceiling' }; }
  const c0 = sanitizeWallet(save.wallet).coins;
  save.wallet = grant(save.wallet, prize);
  const got = Math.max(0, save.wallet.coins - c0);
  if (got > room) save.wallet = { ...save.wallet, coins: c0 + room };
  return { prize, slice, how, paid, miss: false, coins: Math.min(got, room), cheer }; // (cheer: a cheer-up spin's pull: its booster is free help, main.js lends it for the next try)
}
// the mean worth of one WINNING pull in coins (any pull is worth this x hitRate(); boosters at shop price, the rare bird at the mean of what is left): the test
// holds a pull's worth under the first coin price, so a coin spin is a sink on average
export function meanWorth(wallet, x = 1) {
  let v = 0;
  for (const s of TABLE) {
    if (s.kind === 'booster') { const all = BOOSTER_ORDER.filter((b) => b !== 'scare'); v += (s.w / TOTAL) * s.n * (all.reduce((a, b) => a + BOOSTERS[b].price, 0) / all.length); }
    else if (s.kind === 'rare') {
      const hens = HEN_SKIN_ORDER.filter((h) => !HEN_SKINS[h].premium && HEN_SKINS[h].price > 0 && !ownsHenSkin(wallet, h)).map((h) => HEN_SKINS[h].price), ch = CHICK_IDS.filter((c) => !ownsChick(wallet, c)).map((c) => CHICK_PRICES[c]), all = [...hens, ...ch];
      v += (s.w / TOTAL) * (all.length ? all.reduce((a, b) => a + b, 0) / all.length : SPIN.rareCoins);
    } else v += (s.w / TOTAL) * prizeFor(s, wallet, () => 0, x, { wardWho: 'weasel' }).worth;
  }
  return v;
}
