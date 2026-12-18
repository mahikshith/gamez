// The Director (2026-11-20, mykee: "a reasoning engine working in the background that manages ads, store, offers and
// money... if the player can't win after several retries, give them a way to spend on power-ups, ads or a skip; let them
// try freebies; keep the fun"). offers.js decides WHICH paid offer may pop up and when; the Director reads the player and
// decides the HELP and the HOOKS around play. Pure logic over the save: main.js asks, draws, and reports back.
//
// What it reads (save.dir, kept small):
//   att      per level: tries, wins, fails in a row, best eggs, help used        (the struggle on this level)
//   recent   the last 12 results, 'w' / 'f'                                       (frustration across levels)
//   spent    coins spent in all, and on what kind                                 (is this a coin spender?)
//   trials   the freebies given: per level, per day, the chicks and skins tried    (never the same freebie twice)
//   trial    an egg skin on trial: { id, left (levels), from }                    (try it, then keep it)
//   henTrial a hen outfit on trial, the same shape (2026-11-20: the shop's "Try it free" on any egg or outfit)
//   lastSeen the last time the app was open                                       (the welcome-back gift)
//
// The help ladder on the fail card (one extra card, under RETRY, never more):
//   1st loss   a near miss (one egg short): "Retry with a Slow Fuse / Stone Shell" for coins, only if they have them
//   2nd loss   a FREEBIE once per level (2 a day): a locked power chick to try free on the next go, else a free booster
//   3rd+ loss  the booster that fits why they lost, for coins (one tap: buy and retry) or for a short video;
//              Skip (ad / ticket / coins) and the Helper Bundle come from ads.js / offers.js at this point as before
// After a win: the occasional egg-skin trial (every 5-8 wins, a skin they do not own), worn for the next 3 levels;
// when it ends, home asks once "Keep it?" for its coin price (or shows how to get the coins).
// On home: a welcome-back gift after 2+ days away; "You can unlock X now" when the coins first reach a chick or skin.
// Win streak (Royal Match): 2+ levels won in a row start the next level with free boosters; a loss ends it, a Rewind on
// the fail card (video, or coins that cost more each time on the same level) brings it back.
// Research behind it (2026-11-20): Royal Match (Naavik, Udonis, Gamigion): coin continues that climb, win-streak boosters,
// no forced video; CrazyGames: revive once, coin videos ~5 a day with shrinking rewards, the reward on the button;
// Pangle: try-before-buy lifts purchases; Google Play: no interstitial as a level starts or between a tap and its action.
//
// Fun guards: never anything on a first loss unless it was a near miss; no popup and no interstitial on a losing
// streak (main.js asks frustration() before an interstitial); every level stays free to beat; one price for everyone;
// no timers. A payer is never shown ads-for-help first (coins and owned boosts first).
import { BOOSTERS, SKINS, SKIN_ORDER, CHICK_PRICES, HEN_SKINS, HEN_SKIN_ORDER, offSeasonDay } from './economy.js';
import * as MINT from './engine/mint.js';
import { now as gameNow } from './clock.js'; // 0.8.17: a day that never goes back (moving the phone's date repeats nothing)

const DAY = 864e5;
const dayKey = (now) => { const d = new Date(gameNow(now)); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
export const DIR = { trialsPerDay: 2, skinEvery: [5, 8], tasteEvery: [4, 6], skinLevels: 3, welcomeDays: 2, welcomeCoins: 100 };

export function dirState(save) {
  const d = save.dir && typeof save.dir === 'object' ? save.dir : {};
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  save.dir = {
    att: obj(d.att),
    recent: Array.isArray(d.recent) ? d.recent.filter((x) => x === 'w' || x === 'f').slice(-12) : [],
    spent: { all: Math.max(0, Number(d.spent && d.spent.all) || 0), by: obj(d.spent && d.spent.by) },
    trials: { lv: obj(d.trials && d.trials.lv), day: d.trials && typeof d.trials.day === 'string' ? d.trials.day : '', n: Math.max(0, Number(d.trials && d.trials.n) || 0), chicks: Array.isArray(d.trials && d.trials.chicks) ? d.trials.chicks : [], skins: Array.isArray(d.trials && d.trials.skins) ? d.trials.skins : [], hens: Array.isArray(d.trials && d.trials.hens) ? d.trials.hens : [], boosts: Array.isArray(d.trials && d.trials.boosts) ? d.trials.boosts : [] },
    trial: tryClean(d.trial, SKINS),
    henTrial: tryClean(d.henTrial, HEN_SKINS),
    chickTrial: tryClean(d.chickTrial, CHICK_PRICES),
    tasteN: Math.max(0, Number(d.tasteN) || 0),
    keepAsk: d.keepAsk && SKINS[d.keepAsk] ? d.keepAsk : null,
    keepAskHen: d.keepAskHen && HEN_SKINS[d.keepAskHen] ? d.keepAskHen : null,
    keepGift: d.keepGift ? 1 : 0, // 2026-12-18: the hen outfit whose try just ended was the Christmas gift (its own goodbye card)
    wish: typeof d.wish === 'string' && /^(hen|skin|set):/.test(d.wish) ? d.wish : null, // "Save for it": told once the coins are there
    winsToSkin: Number.isFinite(d.winsToSkin) ? d.winsToSkin : DIR.skinEvery[0] + 1, // (0.8.9: the wins until the next taste)
    lastSeen: Number(d.lastSeen) || 0,
    welcomeAt: Number(d.welcomeAt) || 0,
    afford: obj(d.afford), affordAt: Math.max(0, Number(d.affordAt) || 0),
    hot: Math.max(0, Number(d.hot) || 0), hotLost: Math.max(0, Number(d.hotLost) || 0),
    hotPend: d.hotPend && Number(d.hotPend.lv) > 0 && Number(d.hotPend.n) > 0 ? { lv: Number(d.hotPend.lv), n: Number(d.hotPend.n) } : null, // (2026-12-15: a streak at risk: a win short of 3 stars on lv)
    // 2026-12-04 (gifts, sales and the Lucky Spin): the first tastes given (s: the level 3 sample, c: the level 5 chick),
    // the Lucky gift boxes (per level, per day), the tries that ended unbought ({ key, won, at }) and when each was last
    // pointed at in the shop, and the last sale day the shop's hand showed
    first: { s: d.first && d.first.s ? 1 : 0, c: d.first && d.first.c ? 1 : 0 },
    box: { lv: obj(d.box && d.box.lv), day: d.box && typeof d.box.day === 'string' ? d.box.day : '', n: Math.max(0, Math.floor(Number(d.box && d.box.n) || 0)) },
    ended: Array.isArray(d.ended) ? d.ended.filter((e) => e && typeof e.key === 'string' && /^(skin|hen|chick):/.test(e.key)).map((e) => ({ key: e.key, won: Math.max(0, Math.floor(Number(e.won) || 0)), at: Number(e.at) || 0 })).slice(-30) : [],
    missAt: obj(d.missAt),
    saleHand: typeof d.saleHand === 'string' ? d.saleHand : '',
    dress: dressClean(d.dress),
    xg: d.xg ? 1 : 0, // the Christmas gift (giftHen) was given
  };
  return save.dir;
}
// a free try in the save: { id, left (levels), from, loan ('spin' | 'gift' when it is a loan), won (levels won with it) }
function tryClean(t, table) {
  if (!(t && table[t.id] && t.left > 0)) return null;
  const o = { id: t.id, left: Math.floor(t.left), from: Number(t.from) || 0 };
  if (t.loan === 'spin' || t.loan === 'gift') o.loan = t.loan;
  if (Number(t.won) > 0) o.won = Math.floor(Number(t.won));
  if (Number(t.until) > 0) o.until = Number(t.until); // (a gift worn for a time, not for levels: giftHen)
  return o;
}

// ---- what happened
// every level played, as "id:tries/wins" (the speed log carries it: real first-try win rates, on the phone only)
export function triesLine(save) {
  const A = dirState(save).att || {};
  return Object.keys(A).map(Number).filter((k) => k > 0).sort((x, y) => x - y).map((k) => `${k}:${A[k].tries | 0}/${A[k].wins | 0}`).join(' ');
}
export function noteResult(save, levelId, won, info = {}) {
  const D = dirState(save);
  const a = D.att[levelId] || { tries: 0, wins: 0, streak: 0, best: 0, help: 0 };
  a.tries++;
  // 2026-12-15 (mykee: "streak is not a level completion streak, it's a 3 star streak"): only a 3-star win grows it. A win
  // short of 3 stars puts it AT RISK (hotPend): the win card offers a retry; a 3-star retry of that level grows it, any
  // other level started (or "Continue" on the card) ends it (startHot / breakHot). A loss ends it as before (a Rewind
  // can bring it back). info.stars missing (old callers): counted as 3.
  const three = !(info.stars >= 0) || info.stars >= 3;
  if (won) { a.wins++; a.streak = 0; D.hotLost = 0; if (three) { D.hot++; D.hotPend = null; } else if (D.hot > 0) D.hotPend = { lv: levelId, n: D.hot }; }
  else { a.streak++; D.hotLost = D.hot; D.hot = 0; D.hotPend = null; }
  a.best = Math.max(a.best, info.saved || 0);
  if (info.helped) a.help++;
  D.att[levelId] = a;
  D.recent = [...D.recent, won ? 'w' : 'f'].slice(-12);
  if (won) D.winsToSkin = Math.max(0, D.winsToSkin - 1);
  if (won) for (const T of [D.trial, D.henTrial, D.chickTrial]) if (T) T.won = (T.won || 0) + 1; // a try he won with (the reminder reads it)
  return a;
}
export const triesOn = (save, levelId) => (dirState(save).att[levelId] || {}).tries | 0; // tries on a level so far (0.8.21: the perfect run counts first tries, prize.js)
export function noteSpend(save, coins, kind) {
  const D = dirState(save);
  if (!(coins > 0)) return;
  D.spent.all += coins;
  D.spent.by[kind] = (D.spent.by[kind] || 0) + coins;
}
// ---- the win streak (research: Royal Match's win-streak start boosters). Levels won in a row, any level: from 2 in a
// row the next level starts with free boosters, more as it grows. A loss ends it; a Rewind on the fail card (video or
// coins) brings it back, so the streak is worth saving. Shown on the level card; from level 6 on.
export const HOT = [[2, ['stone']], [3, ['stone', 'sponge']], [5, ['stone', 'sponge', 'golden']]]; // 0.8.15: no Wide Nest here (nobody could see it); every one of these shows on the board
export function hotBoosts(save) {
  const D = dirState(save);
  if ((save.unlocked || 1) < 6) return [];
  return hotBoostsAt(D.hot);
}
export const hotCount = (save) => dirState(save).hot;
// the streak at risk on this level (its count), else 0
export const hotRisk = (save, levelId) => { const P = dirState(save).hotPend; return P && P.lv === levelId ? P.n : 0; };
// the player let it go ("Continue" on the card): it ends, no Rewind brings it back
export function breakHot(save) { const D = dirState(save); const n = D.hotPend ? D.hotPend.n : 0; D.hot = 0; D.hotLost = 0; D.hotPend = null; return n; }
// a road level starts: a streak at risk on ANOTHER level ends here (a retry of that level keeps it at risk)
export function startHot(save, levelId) { const D = dirState(save); if (D.hotPend && D.hotPend.lv !== levelId) return breakHot(save); return 0; }
// what the streak's next step would start a level with (the HOT table at n)
// 2026-12-15 (mykee: "why every single time are we only giving the sponges and the hard shells? ... but too many boosters
// makes it less challenging"): as many as HOT says (1 at 2 in a row, 2 at 3, 3 at 5), but WHICH ones turns through the
// whole shelf with the streak's length (the level then swaps a Scarecrow for a vault with no villain: main.js fitBoost)
export const HOT_POOL = ['stone', 'sponge', 'scare', 'golden', 'snips', 'laser', 'nest', 'time'];
export function hotBoostsAt(n) {
  let c = 0; for (const [k, b] of HOT) if (n >= k) c = b.length;
  const out = []; for (let j = 0; j < c; j++) out.push(HOT_POOL[((n - 2) * 3 + j) % HOT_POOL.length]);
  return [...new Set(out)];
}
export const hotLost = (save) => dirState(save).hotLost;
export function keepHot(save) { const D = dirState(save); if (D.hotLost && !D.hot) { D.hot = D.hotLost; D.hotLost = 0; } }
// the coin price of a Rewind on the fail card: it climbs with each one bought on the same level (Royal Match's continue).
// 2026-12-05: from the Mint's table (MINT.REWIND, in wins), never cheaper than the Rewind booster in the shop
export const REWIND_COINS = MINT.REWIND.wins.map((_, i) => MINT.rewindCoins(i));
export const rewindPrice = (n) => MINT.rewindCoins(n);
export function noteSeen(save, now) { dirState(save).lastSeen = now; }

// ---- the player, in a few numbers
// frustration 0..1: losses in a row here and across the last few levels. High = help, not ads.
export function frustration(save, levelId) {
  const D = dirState(save), a = levelId != null ? D.att[levelId] : null;
  const recentF = D.recent.slice(-6).filter((x) => x === 'f').length / 6;
  const here = a ? Math.min(1, a.streak / 4) : 0;
  return Math.min(1, here * 0.65 + recentF * 0.5);
}
export function profile(save) {
  const D = dirState(save), w = save.wallet || {}, o = save.offers || {};
  const payer = !!w.payer || !!w.noAds;
  const spender = D.spent.all >= 400;
  const adFan = (o.ads || 0) >= 5;
  return { payer, spender, adFan, coins: w.coins || 0, segment: payer ? 'payer' : spender ? 'spender' : adFan ? 'watcher' : (save.unlocked || 1) < 9 ? 'new' : 'free' };
}

// ---- the fail card's one help card
// ctx: { levelId, nearMiss, timeout, thorns (the level has thorns), villains (it has thieves/hunters), struggling (the Pacer reads him so), lockedChick
//   ({ id, name } the best locked chick to try), owned ({ boosterId: count }), adReady, now, chickLevel (chicks exist) }
// -> { kind: 'trialChick' | 'trialBoost' | 'buyBoost' | 'adBoost', id, price?, label, line } | null
// The early days (2026-11-20 first-five ladder): until level SELL_AFTER is won (any mode) nothing is sold or advertised:
// main.js asks this before the level page's Boosters tab, Free booster video and coin chip, the win card's Bonus chest,
// every offer card, the home nudge and the fail help. One switch, easy to tune.
export const SELL_AFTER = 3;
export function earlyDays(save) {
  const st = (save && save.stars) || {};
  return !['', 'e', 'h'].some((m) => (st[m + SELL_AFTER] || 0) > 0);
}

export function failHelp(save, ctx) {
  const D = dirState(save), lv = ctx.levelId;
  if (lv == null) return null;
  const a = D.att[lv] || { streak: 0 }, streak = a.streak, P = profile(save), coins = P.coins;
  const fit = bestBoost(ctx);
  const B = BOOSTERS[fit];
  const owns = ctx.owned && ctx.owned[fit] > 0;
  // 2nd loss here: a freebie, once per level, a couple a day
  const today = dayKey(ctx.now || Date.now()), nToday = D.trials.day === today ? D.trials.n : 0;
  if (streak >= 2 && !D.trials.lv[lv] && (nToday < DIR.trialsPerDay || (ctx.struggling && fit !== 'time'))) { // (0.8.17: the Pacer's struggling player is not held to the daily two; never for a Slow fuse: the Pacer has no time lever)
    const c = ctx.lockedChick;
    if (c && ctx.villains && ctx.chickLevel && !D.trials.chicks.includes(c.id)) return { kind: 'trialChick', id: c.id, label: `Try ${c.name} free`, line: 'Free for your next try.' };
    if (B && !owns) return { kind: 'trialBoost', id: fit, label: `Free ${B.name}`, line: B.line };
  }
  if (owns) return null; // they already have the right tool: the intro card offers it on the retry
  // a near miss on the first loss, or stuck (3+): the fitting booster for coins, else for a video
  if ((streak === 1 && ctx.nearMiss) || streak >= 3) {
    if (B && coins >= B.price) return { kind: 'buyBoost', id: fit, price: B.price, label: B.name, line: B.line };
    if (B && ctx.adReady && !P.payer && streak >= 3) return { kind: 'adBoost', id: fit, label: `Watch: retry with ${B.name}`, line: B.line };
  }
  return null;
}
// the booster that answers why this level was lost
function bestBoost(ctx) {
  if (ctx.timeout) return 'time';
  if (ctx.thorns) return ctx.nearMiss ? 'golden' : 'snips';
  if (ctx.villains) return 'stone';
  return 'nest';
}
export function noteTrial(save, levelId, help, now) {
  const D = dirState(save), today = dayKey(now);
  if (D.trials.day !== today) { D.trials.day = today; D.trials.n = 0; }
  D.trials.n++;
  D.trials.lv[levelId] = 1;
  if (help.kind === 'trialChick') D.trials.chicks = [...D.trials.chicks, help.id].slice(-20);
}

// ---- egg-skin trials after wins
// -> { id, name } a skin to wear for the next few levels, or null
export function winGift(save, ctx = {}) {
  const D = dirState(save), w = save.wallet || {};
  if (D.trial || D.keepAsk || D.keepAskHen || D.winsToSkin > 0 || (save.unlocked || 1) < 6) return null;
  const owned = new Set(Array.isArray(w.skins) ? w.skins : ['classic']);
  const pool = SKIN_ORDER.filter((id) => id !== 'classic' && !owned.has(id) && !D.trials.skins.includes(id) && SKINS[id].price <= 1500);
  if (!pool.length) return null;
  const pick = pool[Math.floor((ctx.rand ? ctx.rand() : Math.random()) * pool.length)];
  return { id: pick, name: SKINS[pick].name };
}
export function startSkinTrial(save, id, now, rand = Math.random) {
  const D = dirState(save);
  D.trial = { id, left: DIR.skinLevels, from: now };
  D.trials.skins = [...D.trials.skins, id].slice(-30);
  D.winsToSkin = DIR.skinEvery[0] + Math.floor(rand() * (DIR.skinEvery[1] - DIR.skinEvery[0] + 1));
}
// a level finished (won or lost): one level less on each trial; at the end home asks "Keep it?". Returns the egg skin
// whose trial just ended (or null); a hen outfit's end is noted the same way (keepAskHen)
export function tickTrial(save, now = 0) {
  const D = dirState(save), w = save.wallet || {};
  if (D.henTrial && !D.henTrial.until && --D.henTrial.left <= 0) { // (a gift for a time is not counted in levels: henExpire)
    const h = D.henTrial.id, won = D.henTrial.won || 0, gift = D.henTrial.loan === 'gift';
    D.henTrial = null;
    if (!(Array.isArray(w.henSkins) && w.henSkins.includes(h))) { D.keepAskHen = h; D.keepGift = gift ? 1 : 0; noteEnded(D, 'hen:' + h, won, now); }
  }
  if (D.chickTrial && --D.chickTrial.left <= 0) { // a chick on trial goes back to locked: no ask, but it is remembered as tried
    const c = D.chickTrial.id, won = D.chickTrial.won || 0;
    D.chickTrial = null;
    if (!(Array.isArray(w.chicks) && w.chicks.includes(c))) noteEnded(D, 'chick:' + c, won, now);
  }
  if (!D.trial) return null;
  D.trial.left--;
  if (D.trial.left > 0) return null;
  const id = D.trial.id, won = D.trial.won || 0;
  D.trial = null;
  if (!(Array.isArray(w.skins) && w.skins.includes(id))) { D.keepAsk = id; noteEnded(D, 'skin:' + id, won, now); }
  return id;
}
function noteEnded(D, key, won, now) { D.ended = [...D.ended.filter((e) => e.key !== key), { key, won, at: Number(now) || 0 }].slice(-30); }
// 2026-12-10 (mykee 07:03: "provide the christmas hen skin as a limited gift for 1 day to the user right after they
// finished the level 5"): a hen outfit given for a time (ms), worn at once; when the time is up it goes, like a try that
// ended unbought ("Keep it?" on home). Once per player (D.xg). The caller checks the season and that it is not owned.
// 2026-12-18 (mykee: "the christmas skin should not be free forever ... expire after 6-7 levels, then a pop-up: buy it,
// save for it, unlock the whole set, try other skins"): the gift is counted in levels now (6 finished levels), not a day
export const XMAS_GIFT = { hen: 'santa', level: 5, levels: 6 }; // (Santa Hen: the first of the season's looks)
export function giftHen(save, id, levels, now) {
  const D = dirState(save); if (D.xg) return false;
  D.henTrial = { id, left: Math.max(1, levels | 0), from: now, loan: 'gift' }; D.trials.hens = [...D.trials.hens.filter((h) => h !== id), id].slice(-40); D.xg = 1;
  if (D.keepAskHen === id) D.keepAskHen = null;
  return true;
}
export function henExpire(save, now) { // -> true when a timed gift just ran out
  const D = dirState(save), T = D.henTrial, w = save.wallet || {};
  if (!T || !T.until || now < T.until) return false;
  D.henTrial = null;
  if (!(Array.isArray(w.henSkins) && w.henSkins.includes(T.id))) { D.keepAskHen = T.id; D.keepGift = T.loan === 'gift' ? 1 : 0; noteEnded(D, 'hen:' + T.id, T.won || 0, now); }
  return true;
}
// "Save for it" (the gift's goodbye card): the key is remembered; home says so once the coins reach its price (wishDue)
export function setWish(save, key) { dirState(save).wish = key || null; }
export const wishOf = (save) => dirState(save).wish;
export const trialSkin = (save) => { const D = dirState(save); return D.trial ? D.trial.id : null; };
export const trialHen = (save) => { const D = dirState(save); return D.henTrial ? D.henTrial.id : null; };
export const trialChick = (save) => { const D = dirState(save); return D.chickTrial ? D.chickTrial.id : null; };

// ---- tastes (0.8.9, mykee: "give the user the taste of the skins... test them out for a limited period, so the user
// understands what is in the store"): now and then a win gives a free try of a store item the player does not own,
// in a fixed rotation: an egg skin, a hen outfit, a power chick, a booster sample. The first comes with the first boss
// win (level 5, with the treasure), then one every DIR.tasteEvery wins (winsToSkin counts them down). One a win at most;
// a kind with nothing to give or still running is passed over. Same for every player; no clocks, no prices.
export const TASTE_KINDS = ['skin', 'hen', 'chick', 'boost'];
// ctx: { levelId, boss (this win was a boss), chicks: [{ id, name, price }] locked chicks the next level could use
// (empty when it cannot), rand } -> { kind, id, name } | null
// 2026-12-04 THE FIRST TASTES (the accepted rules, section 1: "every player has felt a skin, a power-up and a power chick
// by level 6"), the same for everyone: the level FIRST.sample win lends a booster sample for the next level (the level
// card shows it waiting); the first pull of the Lucky Spin lends an egg skin (spin.js); the first boss win (level
// FIRST.chick) gives a power chick to try in the next level, and the rotation goes on from there.
// ctx.taste (the Brain's model: 'looks' | 'power' | 'mixed'): which kinds of the rotation come first for THIS player (a
// player who collects looks gets the egg and outfit tries first, one who uses powers the chick and booster tries).
// Which kind leads is the only thing it changes; when tries come, and their length, are the same for everyone.
export const FIRST = { sample: 3, chick: 5 };
export function winTaste(save, ctx = {}) {
  const D = dirState(save), lv = ctx.levelId || 0;
  if (lv === FIRST.sample && !D.first.s) { const T = tasteOf(save, 'boost', ctx); if (T) return { ...T, first: 'sample' }; }
  if (lv === FIRST.chick && ctx.boss && !D.first.c && D.tasteN === 0) { const T = tasteOf(save, 'chick', ctx); if (T) return { ...T, first: 'chick' }; }
  if (D.tasteN === 0 ? !(lv >= 5 && (ctx.boss || D.winsToSkin <= 0)) : D.winsToSkin > 0) return null;
  for (const kind of tasteOrder(D.tasteN, ctx.taste)) { const T = tasteOf(save, kind, ctx); if (T) return T; }
  return null;
}
// the rotation from this taste on, the player's favoured kinds first (a stable order: the rotation itself is kept)
export function tasteOrder(n, taste) {
  const base = TASTE_KINDS.map((_, k) => TASTE_KINDS[(n + k) % TASTE_KINDS.length]);
  const fav = taste === 'looks' ? ['skin', 'hen'] : taste === 'power' ? ['chick', 'boost'] : null;
  return fav ? [...base.filter((k) => fav.includes(k)), ...base.filter((k) => !fav.includes(k))] : base;
}
// the first three tastes give the cheapest of a kind, later ones any (so the pricey ones feel like a climb)
function pickOf(D, pool, price, rand) {
  if (!pool.length) return null;
  const by = [...pool].sort((a, b) => price(a) - price(b));
  return D.tasteN < 3 ? by[0] : by[Math.floor((rand ? rand() : Math.random()) * by.length)];
}
function tasteOf(save, kind, ctx) {
  const D = dirState(save), w = save.wallet || {};
  if (kind === 'skin') {
    if (D.trial || D.keepAsk) return null;
    const own = new Set(Array.isArray(w.skins) ? w.skins : ['classic']);
    const id = pickOf(D, SKIN_ORDER.filter((q) => q !== 'classic' && !own.has(q) && !D.trials.skins.includes(q)), (q) => SKINS[q].price, ctx.rand);
    return id ? { kind, id, name: SKINS[id].name } : null;
  }
  if (kind === 'hen') {
    if (D.henTrial || D.keepAskHen) return null;
    const own = new Set(Array.isArray(w.henSkins) ? w.henSkins : ['classic']);
    const id = pickOf(D, Object.keys(HEN_SKINS).filter((q) => q !== 'classic' && !HEN_SKINS[q].premium && !own.has(q) && !D.trials.hens.includes(q)), (q) => HEN_SKINS[q].price, ctx.rand);
    return id ? { kind, id, name: HEN_SKINS[id].name } : null;
  }
  if (kind === 'chick') {
    if (D.chickTrial) return null;
    const c = (ctx.chicks || []).filter((q) => !D.trials.chicks.includes(q.id)).sort((a, b) => a.price - b.price)[0];
    return c ? { kind, id: c.id, name: c.name } : null;
  }
  // a booster sample: one the bag has none of, the dearest first, each once while others are left
  const own = (id) => (w.owned && w.owned[id]) || 0, ids = Object.keys(BOOSTERS).filter((id) => own(id) === 0).sort((a, b) => BOOSTERS[b].price - BOOSTERS[a].price);
  const id = ids.find((q) => !D.trials.boosts.includes(q)) || null;
  return id ? { kind, id, name: BOOSTERS[id].name } : null;
}
// switch the taste on (a booster's +1 is paid by the caller: economy.tasteBooster) and wind the counter up again
export function startTaste(save, T, now, rand = Math.random) {
  const D = dirState(save), L = { id: T.id, left: DIR.skinLevels, from: now };
  if (T.first === 'sample') { D.first.s = 1; D.trials.boosts = [...D.trials.boosts, T.id].slice(-20); return; } // the level 3 sample: outside the rotation
  if (T.first === 'chick') D.first.c = 1;
  if (T.kind === 'skin') { D.trial = L; D.trials.skins = [...D.trials.skins, T.id].slice(-30); }
  else if (T.kind === 'hen') { D.henTrial = L; D.trials.hens = [...D.trials.hens, T.id].slice(-40); }
  else if (T.kind === 'chick') { D.chickTrial = L; D.trials.chicks = [...D.trials.chicks, T.id].slice(-20); }
  else D.trials.boosts = [...D.trials.boosts, T.id].slice(-20);
  D.tasteN++;
  D.winsToSkin = DIR.tasteEvery[0] + Math.floor(rand() * (DIR.tasteEvery[1] - DIR.tasteEvery[0] + 1));
}
// a skin LOAN (2026-12-04): an egg skin worn for `levels` levels, lent by the Lucky Spin ('spin') or the gift box
// ('gift'). It is a free try in every way (the egg on the board, its power, the "Keep it" card and the tried bundle
// when it ends), so it uses the same place in the save; another egg on a try ends quietly.
export function startLoan(save, id, levels, now = 0, src = 'spin') {
  const D = dirState(save);
  if (!SKINS[id]) return false;
  D.trial = { id, left: Math.max(1, Math.floor(levels) || 1), from: Number(now) || 0, loan: src === 'gift' ? 'gift' : 'spin' };
  D.trials.skins = [...D.trials.skins.filter((q) => q !== id), id].slice(-30);
  if (D.keepAsk === id) D.keepAsk = null;
  return true;
}
export function clearKeepAsk(save, kind = 'skin') { const D = dirState(save); if (kind === 'hen') { D.keepAskHen = null; D.keepGift = 0; } else D.keepAsk = null; }

// ---- "Try it free" in the shop (2026-11-20): any egg skin or hen outfit the player does not own, worn for the next
// DIR.skinLevels levels. Each one once (trials.skins / trials.hens remember it); one trial per kind at a time: trying
// another egg ends the egg on trial (and the same for outfits). Premium-only outfits (the Golden Hen) are not tried.
// kind: 'skin' | 'hen'. owned: the player already owns it (the caller asks economy.js)
export function canTry(save, kind, id, owned) {
  const D = dirState(save);
  if (owned) return false;
  if (kind === 'skin') return !!SKINS[id] && id !== 'classic' && !D.trials.skins.includes(id);
  if (kind === 'hen') return !!HEN_SKINS[id] && id !== 'classic' && !HEN_SKINS[id].premium && !D.trials.hens.includes(id);
  return false;
}
export function startTry(save, kind, id, now, owned = false) {
  if (!canTry(save, kind, id, owned)) return false;
  const D = dirState(save), T = { id, left: DIR.skinLevels, from: now };
  if (kind === 'hen') { D.henTrial = T; D.trials.hens = [...D.trials.hens, id].slice(-40); if (D.keepAskHen === id) D.keepAskHen = null; }
  else { D.trial = T; D.trials.skins = [...D.trials.skins, id].slice(-30); if (D.keepAsk === id) D.keepAsk = null; }
  return true;
}
// the player put on (bought or equipped) something else of that kind: the trial ends quietly, no "Keep it?"
export function endTrial(save, kind) { const D = dirState(save); if (kind === 'hen') D.henTrial = null; else D.trial = null; }
// what is on trial right now, and how many levels are left: { skin: { id, left } | null, hen: { id, left } | null }
export function trials(save) { const D = dirState(save); return { skin: D.trial ? { id: D.trial.id, left: D.trial.left } : null, hen: D.henTrial ? { id: D.henTrial.id, left: D.henTrial.left, until: D.henTrial.until || 0 } : null, chick: D.chickTrial ? { id: D.chickTrial.id, left: D.chickTrial.left } : null }; }

// ---- home: one thing at most, in this order
// ctx: { now, chicks: [{ id, name, price }] locked chicks, money }
// -> { kind: 'keep', id, price } | { kind: 'welcome', coins } | { kind: 'afford', item, name, price } | null
export function homeNudge(save, ctx) {
  const D = dirState(save), now = ctx.now || Date.now(), coins = (save.wallet && save.wallet.coins) || 0;
  if (D.keepAsk) return { kind: 'keep', what: 'skin', id: D.keepAsk, name: SKINS[D.keepAsk].name, price: SKINS[D.keepAsk].price };
  if (D.keepAskHen) return { kind: 'keep', what: 'hen', id: D.keepAskHen, name: HEN_SKINS[D.keepAskHen].name, price: HEN_SKINS[D.keepAskHen].price, gift: !!D.keepGift };
  if (D.wish && ctx.wishPrice > 0 && coins >= ctx.wishPrice) { const [k, id] = D.wish.split(':'); if (k === 'hen' && HEN_SKINS[id]) return { kind: 'keep', what: 'hen', id, name: HEN_SKINS[id].name, price: HEN_SKINS[id].price, wish: true }; }
  if (welcomeDue(save, now)) return { kind: 'welcome', coins: welcomeCoins(now - D.lastSeen) };
  // the first time the coins reach a locked chick (the strongest pull) or a skin: say so once
  // 0.8.7: and at most one of these a day. A player sitting on a pile of coins used to get one on every visit to the
  // map, a new item each time, until every affordable item had been named: a popup in the way of playing.
  if (D.affordAt && now - D.affordAt < DAY && now >= D.affordAt) return null;
  const c = (ctx.chicks || []).find((q) => coins >= q.price && !D.afford['c:' + q.id]);
  if (c) return { kind: 'afford', item: 'chick:' + c.id, name: c.name, price: c.price };
  const w = save.wallet || {}, owned = new Set(Array.isArray(w.skins) ? w.skins : ['classic']);
  const sk = SKIN_ORDER.find((id) => !owned.has(id) && SKINS[id].price > 0 && coins >= SKINS[id].price && !D.afford['s:' + id] && coins >= SKINS[id].price * 1.5);
  if (sk) return { kind: 'afford', item: 'skin:' + sk, name: SKINS[sk].name, price: SKINS[sk].price };
  return null;
}
// 0.8.17: the welcome-back gift grows with the days away (the Herald's notes on day 3, 7, 14 and 30 say what it is by
// then, and it is given on return): a gift, never an ask, so it does not wait for the Brain's gate
export const WELCOME = [[29.5, 400], [13.5, 300], [6.5, 200], [0, DIR.welcomeCoins]]; // [days away, coins]: a note on day 7, 14 or 30 promises no more than a return at that moment gets
export function welcomeCoins(awayMs) { const d = (Number(awayMs) || 0) / DAY; return (WELCOME.find(([k]) => d >= k) || WELCOME[WELCOME.length - 1])[1]; }
export function welcomeDue(save, now = Date.now()) { const D = dirState(save); return !!D.lastSeen && now - D.lastSeen >= DIR.welcomeDays * DAY && now - D.welcomeAt >= DIR.welcomeDays * DAY && (save.unlocked || 1) >= 3; }
export function noteNudge(save, n, now) {
  const D = dirState(save);
  if (n.kind === 'welcome') D.welcomeAt = now;
  if (n.kind === 'afford') D.affordAt = now;
  if (n.kind === 'afford') D.afford[(n.item.startsWith('chick:') ? 'c:' : 's:') + n.item.split(':')[1]] = 1;
}
export { CHICK_PRICES };

// ---- the shop mark (0.8.14, mykee: "users were not aware of the skins inside the shop ... whenever the number of coins
// are higher ... show a blinking mark, so they will be able to identify that they are eligible for the shop"):
// a badge on every shop button while the coins reach something new the player has not seen in the shop yet.
// ctx: { items: [{ key, kind: 'skin' | 'hen' | 'chick' | 'set' | ..., price, owned, tried }] (things sold for coins;
//   consumables such as boosters, kits, charges and tickets are not passed or are ignored) }
// -> { on, n (things not owned the coins pay for now), pick: { key, kind, price, why: 'tried' | 'dear' } | null }
// on: n is more than the player saw the last time the shop was open (seenShop), never in the early days.
const MARK_KINDS = { skin: 1, hen: 1, chick: 1, set: 1 };
export function shopMark(save, ctx = {}) {
  const coins = (save && save.wallet && save.wallet.coins) || 0;
  const can = (Array.isArray(ctx.items) ? ctx.items : []).filter((i) => i && MARK_KINDS[i.kind] && !i.owned && i.price > 0 && i.price <= coins);
  const dear = (a, b) => b.price - a.price || String(a.key).localeCompare(String(b.key));
  const tried = can.filter((i) => i.tried).sort(dear)[0];
  const look = can.filter((i) => i.kind === 'skin' || i.kind === 'hen').sort(dear)[0];
  const best = tried || look || can.slice().sort(dear)[0] || null;
  const pick = best ? { key: best.key, kind: best.kind, price: best.price, why: tried ? 'tried' : 'dear' } : null;
  const n = can.length, saw = Math.max(0, Number(save && save.seen && save.seen.shopSawN) || 0);
  return { on: !earlyDays(save) && n > saw, n, pick };
}
// the shop was opened (or closed after a purchase): what it showed is seen; the mark waits for the coins to reach more
export function seenShop(save, mark) { save.seen = { ...(save.seen || {}), shopSawN: Math.max(0, (mark && mark.n) | 0) }; }

// ---- 0.8.21 spend821 (mykee, 2026-12-02: "make coin spending frictionless ... prompt them to spend or to visit the
// shop"). Limits he agreed to, relied on by every rule below: one price for everyone and the same faucets for everyone
// (nothing here reads who paid or how much was spent to change a price or a pay-out: the purse is read only to know
// whether a thing is within reach); no fake discount, countdown or scarcity; nothing before level 3 is won (earlyDays);
// every prompt is an invitation with one plain way to say no, and the Brain's gate (brain.js spendPick) rules it.
// The fail page's "Retry with": the booster that answers how the level was lost, sold for its normal coin price, one tap
// buys it and starts the retry with it. ctx: as failHelp, plus help (the help failHelp picked, if any).
// -> { id, price, can (the purse covers it) } | null. Selling the Slow fuse is fine (only the Pacer never GIVES it).
export function retryWith(save, ctx = {}) {
  if (earlyDays(save) || ctx.levelId == null) return null;
  const a = dirState(save).att[ctx.levelId];
  if (!a || !(a.streak >= 1)) return null; // a level lost just now
  const id = bestBoost(ctx), B = BOOSTERS[id];
  if (!B || !(B.price > 0) || (ctx.owned && ctx.owned[id] > 0)) return null; // owned: the level card arms it
  if (ctx.help && ctx.help.id === id) return null; // the help row offers this booster already
  const coins = Math.max(0, Number(save.wallet && save.wallet.coins) || 0);
  return { id, price: B.price, can: coins >= B.price };
}
// the savings goal: one thing the player pinned ("Save for it"). { key } | null
export function goalOf(save) { const g = save && save.goal; return g && typeof g.key === 'string' && /^(skin|hen|chick):/.test(g.key) ? g : null; }
export function setGoal(save, key) { save.goal = key && /^(skin|hen|chick):/.test(key) ? { key: String(key) } : null; return save.goal; }
// the spend prompt's pick ("you can afford this"): the savings goal once the purse reaches it, else the dearest thing
// the purse reaches that the player looked at in the shop, tried, or whose kind his taste favours (brain.js model).
// ctx: { items: [{ key, kind, price, owned, tried }], looks: { key: 1 }, taste: 'looks' | 'power' | 'mixed' }
// -> { key, kind, price, why: 'goal' | 'tried' | 'looked' | 'taste' } | null. Whether it is shown is the Brain's (once
// per thing, never early, backing off after "Later": brain.js spendPick with id 'prompt').
const PROMPT_KINDS = { skin: 1, hen: 1, chick: 1 };
export function promptFor(save, ctx = {}) {
  if (earlyDays(save)) return null;
  { const D = dirState(save); if (D.keepAsk || D.keepAskHen) return null; } // a free try just ended: its "Keep it?" card is the one ask, this one waits for a later visit
  const coins = Math.max(0, Number(save.wallet && save.wallet.coins) || 0);
  const items = (Array.isArray(ctx.items) ? ctx.items : []).filter((i) => i && PROMPT_KINDS[i.kind] && !i.owned && i.price > 0 && i.price <= coins);
  const g = goalOf(save), gi = g && items.find((i) => i.key === g.key);
  if (gi) return { key: gi.key, kind: gi.kind, price: gi.price, why: 'goal' };
  const fav = ctx.taste === 'looks' ? { skin: 1, hen: 1 } : ctx.taste === 'power' ? { chick: 1 } : PROMPT_KINDS, looks = ctx.looks || {}; // (a mixed taste favours all three)
  const why = (i) => (i.tried ? 'tried' : looks[i.key] ? 'looked' : fav[i.kind] ? 'taste' : '');
  const pick = items.filter((i) => why(i)).sort((a, b) => b.price - a.price || String(a.key).localeCompare(String(b.key)))[0];
  return pick ? { key: pick.key, kind: pick.kind, price: pick.price, why: why(pick) } : null;
}

// ---- 2026-12-04 THE LUCKY GIFT BOX (the accepted rules, section 2; mykee 16:38: "provide gifts as an encouragement ...
// for the people who are losing"). On the SECOND loss in a row on a level the fail page opens a small gift box (with a
// burst and the hen's cheer). At most once per level and GIFT_BOX.perDay a calendar day; it can never come on a first
// loss (the first session's included), since it needs two in a row. It is free help: it draws on the day's one free-help
// allowance (engine/mint.js HELP, main.js asks), and what it holds is for the NEXT try only (a booster is lent, a loan is
// worn for GIFT_BOX.loanLevels levels), never stocked and never doubled. It never makes the level easier: the easing
// after 2 to 3 fails is its own rule (the Pacer) and reads none of this.
// What is inside is chosen for this player (dynamic, the rules' section 6), what it may be and how often is not:
//   a skin loan when he is cruising (most of his last levels won: he is stuck HERE, not stuck), and an egg can be lent;
//   the booster that answers the villain who beat him (villains on the level);
//   a few coins when he is short of a thing he tried (its price is over his purse);
//   else the booster that answers how he lost.
export const GIFT_BOX = { at: 2, perDay: 2, loanLevels: 2, coins: 50, cruise: [8, 6] }; // cruise: [last n levels, of them won]
const dk = (now) => (typeof now === 'string' ? now : dayKey(now || Date.now()));
// ctx: { levelId, now (or a day key), villains, thorns, timeout, nearMiss, loan (an egg skin that can be lent, or null),
//   tried: [{ key, price }] things he tried and does not own } -> { kind: 'loan' | 'boost' | 'coins', id?, n?, why } | null
export function giftBox(save, ctx = {}) {
  const D = dirState(save), lv = ctx.levelId, a = lv != null ? D.att[lv] : null;
  if (!a || a.streak !== GIFT_BOX.at || a.tries < GIFT_BOX.at) return null;
  if (D.box.lv[lv]) return null;
  const day = dk(ctx.now);
  if (D.box.day === day && D.box.n >= GIFT_BOX.perDay) return null;
  const won = D.recent.slice(-GIFT_BOX.cruise[0]).filter((x) => x === 'w').length;
  if (won >= GIFT_BOX.cruise[1] && ctx.loan && !D.trial) return { kind: 'loan', id: ctx.loan, n: GIFT_BOX.loanLevels, why: `cruising (${won} of the last ${GIFT_BOX.cruise[0]} won): a skin loan` };
  if (ctx.villains) return { kind: 'boost', id: bestBoost(ctx), n: 1, why: 'a villain beat him: the booster that answers him' };
  const coins = Math.max(0, Number(save.wallet && save.wallet.coins) || 0), short = (ctx.tried || []).find((t) => t && t.price > coins);
  if (short) return { kind: 'coins', n: GIFT_BOX.coins, key: short.key, why: `short of ${short.key} he tried` };
  return { kind: 'boost', id: bestBoost(ctx), n: 1, why: 'the booster that answers how he lost' };
}
export function noteGiftBox(save, levelId, now) {
  const D = dirState(save), day = dk(now);
  if (D.box.day !== day) { D.box.day = day; D.box.n = 0; }
  D.box.n++; D.box.lv = { ...D.box.lv, [levelId]: 1 };
}

// ---- after a try ends: keep it, or the bundle of the things tried (the rules, section 1). The keys of every egg skin,
// hen outfit and level chick he tried and does not own, the one that just ended first, then the newest. The prices
// are economy.js's (unlockPrice for one, triedBundle for the bundle): one price for everyone.
export function triedKeys(save, first = null) {
  const D = dirState(save), w = save.wallet || {}, own = (k) => { const id = k.slice(k.indexOf(':') + 1); return k.startsWith('skin:') ? (w.skins || []).includes(id) : k.startsWith('hen:') ? (w.henSkins || []).includes(id) : (w.chicks || []).includes(id); };
  const all = [...D.trials.skins.map((q) => 'skin:' + q), ...D.trials.hens.map((q) => 'hen:' + q), ...D.trials.chicks.map((q) => 'chick:' + q)];
  const byAge = [...D.ended.map((e) => e.key).reverse(), ...all.reverse()];
  return [...new Set([...(first ? [first] : []), ...byAge])].filter((k) => !own(k) && (k.startsWith('skin:') ? SKINS[k.slice(5)] && SKINS[k.slice(5)].price > 0 : k.startsWith('hen:') ? HEN_SKINS[k.slice(4)] && !HEN_SKINS[k.slice(4)].premium : !!CHICK_PRICES[k.slice(6)]));
}

// ---- the missed try (the rules, section 1 and 6): a try that ended without buying is pointed at in the shop (the ghost
// finger on its glowing outline) on a later visit, at most once a week per item, never in play. Which one (dynamic):
// a tried thing on sale today first, then one his coins reach now, then one he won a level with, then the newest.
// ctx: { now, sale: { key: 1 } keys on sale today, price: (key) => coin price } -> { key, why } | null
export const MISSED = { gapDays: 7 };
export function missedPoint(save, ctx = {}) {
  const D = dirState(save), now = ctx.now || Date.now(), coins = Math.max(0, Number(save.wallet && save.wallet.coins) || 0), w = save.wallet || {};
  if (earlyDays(save)) return null;
  const own = (k) => { const id = k.slice(k.indexOf(':') + 1); return k.startsWith('skin:') ? (w.skins || []).includes(id) : k.startsWith('hen:') ? (w.henSkins || []).includes(id) : (w.chicks || []).includes(id); };
  const L = D.ended.filter((e) => !own(e.key) && !(now - (Number(D.missAt[e.key]) || 0) < MISSED.gapDays * DAY));
  if (!L.length) return null;
  const sale = ctx.sale || {}, price = ctx.price || (() => Infinity);
  const why = (e) => (sale[e.key] ? 'sale' : price(e.key) <= coins ? 'afford' : e.won > 0 ? 'won' : 'tried');
  const rank = { sale: 0, afford: 1, won: 2, tried: 3 };
  const e = L.slice().reverse().sort((a, b) => rank[why(a)] - rank[why(b)])[0];
  return { key: e.key, why: why(e) };
}
// the tries that ended without a purchase (newest last): each one's shop slot keeps a glowing outline (ui/store.js)
export function endedKeys(save) {
  const D = dirState(save), w = save.wallet || {}, own = (k) => { const id = k.slice(k.indexOf(':') + 1); return k.startsWith('skin:') ? (w.skins || []).includes(id) : k.startsWith('hen:') ? (w.henSkins || []).includes(id) : k.startsWith('chick:') ? (w.chicks || []).includes(id) : true; };
  return [...new Set(D.ended.map((e) => e.key))].filter((k) => !own(k));
}
export function noteMissed(save, key, now) { const D = dirState(save); D.missAt = { ...D.missAt, [key]: now }; const ks = Object.keys(D.missAt); if (ks.length > 40) delete D.missAt[ks[0]]; }
// ---- a sale day is a reason to show the shop once that day (the rules, section 5): true the first time it is asked
// on a sale day (the caller shows the hand and notes it), never before level 3 is won
export function saleHandDue(save, day, onSale) { const D = dirState(save); return !!onSale && !earlyDays(save) && D.saleHand !== day; }
export function noteSaleHand(save, day) { dirState(save).saleHand = String(day); }
// ---- which sale item is shown first (the rules' section 6, dynamic): the one he tried (newest try first), then the one
// his coins almost reach (the smallest gap), then the calendar's own order. The items and their prices are the sale's,
// the same for everyone; only the order is his. keys: the day's sale keys; price(key): its sale price -> keys, reordered
export function saleOrder(save, keys, price = () => 0) {
  const D = dirState(save), coins = Math.max(0, Number(save.wallet && save.wallet.coins) || 0);
  const tried = [...D.ended.map((e) => e.key).reverse(), ...D.trials.skins.map((q) => 'skin:' + q), ...D.trials.hens.map((q) => 'hen:' + q), ...D.trials.chicks.map((q) => 'chick:' + q), ...D.trials.boosts.map((q) => 'boost:' + q)];
  const ti = (k) => { const i = tried.indexOf(k); return i < 0 ? 1e9 : i; }, gap = (k) => Math.max(0, (Number(price(k)) || 0) - coins);
  return keys.map((k, i) => ({ k, i })).sort((a, b) => ti(a.k) - ti(b.k) || gap(a.k) - gap(b.k) || a.i - b.i).map((x) => x.k);
}

// ---- 2026-12-08 DRESS-UP WINS (mykee: "show the hen in different costumes during different level celebrations, not
// repetitively but after a special interval ... right after the celebrations ... unlock the skin in shop ... if the user
// already unlocks the costume then we don't have to show it"). Now and then a win is celebrated by the hen in an outfit
// the player does not own, and the win card then points at it in the shop. The moments (any one of them):
//   'back'   today's first win, on a day the player came back (the daily check-in);
//   'streak' a win streak reaching 3, 5, 8 or 12 in a row;
//   'boss'   a boss beaten;
//   'every'  otherwise every DRESS.every-th win, so a calm player still sees one now and then.
// Never closer than DRESS.gap wins, at most DRESS.perDay a day, never before level DRESS.from, never while an outfit is on
// a free try, never beside a free try, a prize or a treasure given by the same win (one present per win). The pick: an
// outfit not owned and not shown in the last DRESS.recent; in December the Christmas looks first, then this world's own
// outfit, then the one the purse is nearest (the dearest it reaches, else the cheapest beyond it). Nothing is lent or
// sold here: it is her look for this one celebration. Reads progress and the purse's size only (no spending history).
export const DRESS = { from: 6, gap: 5, every: 8, perDay: 2, recent: 5, streaks: [3, 5, 8, 12] };
const XMAS = ['santa', 'reindeer', 'elf', 'snowy', 'cocoa'];
function dressClean(d) {
  d = d && typeof d === 'object' ? d : {};
  const n0 = (v) => Math.max(0, Math.floor(Number(v) || 0));
  return { wins: n0(d.wins), last: Number.isFinite(d.last) ? Math.floor(d.last) : 0, day: typeof d.day === 'string' ? d.day : '', n: n0(d.n),
    winDay: typeof d.winDay === 'string' ? d.winDay : '', days: n0(d.days), seen: Array.isArray(d.seen) ? d.seen.filter((id) => HEN_SKINS[id]).slice(-12) : [] };
}
// what this win's dress-up would be, if any: pure (dressWin files it). ctx: { levelId, boss, hot, day, month (0..11),
// world (1..10), coins, busy (the win gives a present already), owned (the hen outfits owned) }
export function dressPick(save, ctx = {}) {
  const D = dirState(save), d = D.dress, wins = d.wins + 1;
  const back = d.winDay !== ctx.day && d.days >= 1; // today's first win, and not the player's first day
  const why = back ? 'back' : ctx.boss ? 'boss' : DRESS.streaks.includes(ctx.hot | 0) ? 'streak' : wins - d.last >= DRESS.every ? 'every' : null;
  if (!why || ctx.busy || (ctx.levelId | 0) < DRESS.from || D.henTrial || D.keepAskHen) return null;
  if (wins - d.last < DRESS.gap || (d.day === ctx.day && d.n >= DRESS.perDay)) return null;
  const own = new Set(Array.isArray(ctx.owned) ? ctx.owned : ['classic']);
  const all = HEN_SKIN_ORDER.filter((id) => id !== 'classic' && HEN_SKINS[id] && !HEN_SKINS[id].premium && HEN_SKINS[id].price > 0 && !own.has(id) && !(ctx.day && offSeasonDay('hen:' + id, ctx.day))); // (a Christmas look out of season is not for sale)
  if (!all.length) return null; // she owns every look: nothing to show
  const fresh = all.filter((id) => !d.seen.slice(-DRESS.recent).includes(id)), pool = fresh.length ? fresh : all;
  const coins = Math.max(0, Number(ctx.coins) || 0), P = (id) => HEN_SKINS[id].price;
  const near = [...pool.filter((id) => P(id) <= coins).sort((a, b) => P(b) - P(a)), ...pool.filter((id) => P(id) > coins).sort((a, b) => P(a) - P(b))];
  const pick = (ctx.month === 11 && XMAS.find((id) => pool.includes(id))) || pool.find((id) => HEN_SKINS[id].world === ctx.world) || near[0];
  return pick ? { id: pick, why, name: HEN_SKINS[pick].name, price: P(pick) } : null;
}
// count this win, and file the dress-up when there is one (call once per level win)
export function dressWin(save, ctx = {}) {
  const C = dressPick(save, ctx), d = dirState(save).dress;
  d.wins++;
  if (d.winDay !== ctx.day) { d.winDay = ctx.day || ''; d.days++; }
  if (C) { d.last = d.wins; if (d.day !== ctx.day) { d.day = ctx.day || ''; d.n = 0; } d.n++; d.seen = [...d.seen.filter((q) => q !== C.id), C.id].slice(-12); }
  return C;
}
