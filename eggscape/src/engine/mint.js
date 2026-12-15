// The Mint: one table for the whole coin loop (0.8.17). Pure, no DOM, no imports. node tools/test-mint.mjs
//
// mykee (2026-11-25): "From the rewarded videos, the slot machine and the daily unlockables the user could unlock
// everything in the game without spending a single dollar. We need a proper engine for the whole coin system." and
// "users cannot unlock a far distant world without unlocking the previous one".
//
// Measured before this table (players/README.md, findings 19 to 24): a player who took every video and spin held 1,497
// coins at level 12 (enough for every world gate up to world 6, or three chicks); Double coins paid on every win with
// no daily limit; a level already won at three stars paid in full again, for ever; any world gate could be bought from
// the first world on; the middle player (commuter, never leaving, buying all he could) owned 81% of everything to own
// on day 30 and all of it by day 41 (the earliest on day 23).
//
// Every faucet and every sink of the played economy is a row here: its amount, its ceiling and the reason for it. The
// game reads its amounts from this table (economy.js, spin.js, main.js), and tools/test-mint.mjs checks the rest of the
// game against it, so a later change cannot quietly break the balance. Nothing here depends on who the player is
// (no per-player price), and nothing has a clock on it (the "day" is the calendar day, never a countdown).

//
// 2026-12-05 COINS STAY SCARCE (mykee 00:57: "make it scarce. Users need to come to store to buy things and spend or
// atleast watch ads"; the middle of three choices). Four sinks, each the same for everyone, each with a way through:
//   TOLL    a coin toll at each world gate, 60% of what a typical player earns playing the world before it, in typical
//           wins (tools/toll-table.mjs builds the row): 600 / 600 / 650 / 650 / 650 / 650 / 700 / 700 / 700 coins
//           (5,900 over the road). Stars stay the key; short of coins the Get more sheet (a level again, a video, a pack).
//   STAKE   a retry stake from the third try of a level in a day: a third, two thirds, one win of its pay (55 / 110 /
//           160; a hard level 80 / 165 / 245); a video in the day's free help instead, else Easy, free. A win right
//           after a paid try gives it back (Comeback).
//   REWIND  the fail card's coin Rewind 650 / 950 / 1450 (was 300 / 600 / 1000, under the Rewind booster's 550).
//   HOARD   over six wins' worth held (950), the shop's reasons come sooner (brain.js); nothing costs more.
//   CHARGE  the in-level Chick Charge (2026-12-05, mykee 11:17 and 11:18; CHARGE_LV below): a tap on the chick while
//           its ring is not full offers it for the shop's Chick Charge price (SHOP 'charge', grows with the typical
//           win like every price, the same for everyone), or one chosen video counted in the day's free help AND in the
//           video coin budget (as much as the day's first free-coins video). Never before level 6.
// Measured (tools/test-leaks.mjs C10, a never-shops player, 6 levels a day, every rule on): nobody is walled, the plain
// player never needs a replay at a gate; his purse after the gates runs 316 / 785 / 1,261 / ... / 4,313 coins and he ends
// the road with 5,540 (11,440 without the tolls), 6.2 worlds of play; the video maxer holds at most
// 1.6x the plain purse after a gate (FAUCETS.videoBudget: 6% of the day's play, never less than one Double a day).
// The brief's targets (at most 35% of a world's play after its gate, 4 worlds at the end, the maxer at most 1.35x) are
// printed there, not held: a player who never shops keeps 40% of each world, so they need a toll of 80% to 120% or
// the shop's spending; a player who buys anything holds far less.

// ---------------------------------------------------------------- faucets: what puts coins in the purse
// 0.8.21 (mykee: "increase every coins by a factor of at least 4 to 5 times ... not at the levels as well, but also the
// shop, the same type of increment ... the higher number feels better"): every coin amount in the game is five times
// what it was until 0.8.20: what a win, a chest, a video or a spin pays, every price, every coin pack. One factor for
// all of them, so what a win buys is unchanged. COIN_X is that factor: economy.js sanitizeWallet uses it once to bring
// a purse saved by an older version up to the new money (wallet.cx).
export const COIN_X = 5;
// 0.8.23 THE SHOP, PRICED IN WINS (mykee 2026-12-03 17:35, after 0.8.22: "the eggs, the hens, everything in the shop
// you made it way cheaper ... we need a robust coin engine, the shop engine"). The x5 of 0.8.21 kept every ratio, and
// that ratio was the trouble: a hen after five levels. Every price is now its 0.8.21 number times the raise of its
// kind (SHOP.x), and it follows the typical win (three eggs, three stars, first try, online): if a win's coins are
// ever changed, the prices move by the same share, so what a win buys cannot drift by accident. `wins` is the band
// each kind must stay in, counted in typical wins (tools/test-mint.mjs fails outside it). Coin packs for money grow
// by `coins`, so money buys about what it bought. One price for everyone; nothing here reads the player.
export const SHOP = { step: 50, winAt: 162, x: { booster: 1.5, charge: 1.5, item: 1.5, look: 2.5, hen: 2.5, chick: 2, coins: 2, gate: 2 },
  wins: { booster: [1.5, 4.5], charge: [1.5, 2.5], item: [3, 7.5], look: [9, 24], hen: [12, 32], chick: [24, 38], premiumChick: [70, 115] } };
export const typicalWin = () => { const w = winParts({ stars: 3, saved: 3, eggs: 3, perfect: true, fresh: true }).total; return w + onlineBonus(w); };
export const shopPrice = (kind, base) => (base > 0 ? Math.max(SHOP.step, Math.round((base * SHOP.x[kind] * typicalWin()) / SHOP.winAt / SHOP.step) * SHOP.step) : 0);
export const FAUCETS = {
  // a level won. The parts are paid offline; online play adds `online` on top (below). Hard levels pay `hard` times.
  // 0.8.21 spend821: perfect 20 -> 10. Measured (tools/sim-players.mjs, the crowd): the players who left with the biggest
  // piles (a tenth of the crowd spending under 30% of what they earned) were fast winners, level 31 by day 4, holding
  // about 9,800 coins; the perfect bonus paid them a second time for three stars that already pay 20 each
  win: { show: 35, egg: 10, star: 20, perfect: 10, hard: 1.5, ceiling: 'once per win', why: 'the backbone: a booster is two or three wins away' },
  // a win that earns no new star (a level replayed for the stars it already has) pays this share: replaying is not a farm.
  // 2026-12-04 (the coin review, C4; mykee 17:07: "we don't want the user to end up with too many coins, either by ads or
  // daily rewards or anything"): only the first `perDay` such wins of a calendar day pay it; after them a replay pays no
  // coins at all (its stars, its fun and its spin step stay). Unlimited, it was the grind that would pay any coin gate.
  replay: { share: 0.4, perDay: 5, ceiling: 'per win at 40%, the first five of a day; then 0', why: 'a new star pays in full; the same stars again pay little, and not for ever' },
  // online play pays this share on top of a win, shown on the win page as its own line. Offline players see no videos,
  // so the engine says it in the open, the same for everyone: the base is set so ONLINE play earns what was intended.
  online: { share: 0.2, ceiling: 'per win', why: 'offline play earns less (no videos), so online play is paid a little more, openly' },
  // 0.8.21 spend821: bossTreasure 100 + 20 a world -> 60 + 10, starChest 50 + 25 a chest -> 25 + 10. Gifts that arrive
  // whatever the purse holds, measured as part of the pile above; the treasure's boosters and the chests' skins stay
  bossTreasure: { base: 60, step: 10, ceiling: 'once per boss', why: 'the big moment of each world (its boosters are the prize); it was 120 + 40 a world, a third of all coins' },
  // ownedSkin: a chest's egg skin the player already owns pays this share of its price (2026-12-04, the coin review B5.6:
  // it paid half, 750 to 1,125 coins, the biggest single coin gift in the game; now the gift share, like any gift into a
  // full stack)
  starChest: { base: 25, step: 10, ownedSkin: 0.25, ceiling: 'once per 15 stars', why: 'stars are the reason to replay; the chest skins are the prize, not the coins' },
  // chargeEvery: the daily chest holds one Chick Charge on one day in this many, picked from the date alone (the same day
  // for everyone). 2026-12-04 (the coin review B4/C5): one or two charges EVERY day meant a daily player never needed to
  // buy one (350 coins in the shop)
  dailyChest: { coins: [40, 40, 50, 40, 75, 40, 100], chargeEvery: 3, ceiling: 'once a day', why: 'a reason to come back, never a wage' },
  freeCoins: { ladder: [100, 75, 50, 25], min: 40, cooldownSec: 180, ceiling: 'four videos a day, 250 coins', why: 'a chosen video is worth a little, never a living' }, // min (2026-12-15 mykee: the shop's video paying 30 "too low"): the shop's own video pays at least this (its rung allowing), even when the day's video budget is spent; the day's ceiling still holds
  // the win page's videos: Double coins and the Bonus chest's coins share one pot a day. Once it is spent, the win page
  // offers neither until tomorrow (the video was a chosen reward, so nothing is cut short after it is offered).
  // A Double tapped offline and claimed later (src/waiting.js) counts in the same pot when it is claimed (2026-12-04, the
  // coin review B5.2: it escaped the pot).
  winVideo: { perDay: 200, ceiling: '200 coins a day', why: 'Double coins on every win was a second wage with no limit' },
  // 2026-12-04 THE VIDEO COIN BUDGET (the accepted draft 7.3, mykee 17:03: "if the video ads double the coins then the
  // users could easily buy things ... reachable but not enough"): all the coins videos pay in one calendar day (the
  // free-coins videos, the win page's Double and Bonus chest, a waiting reward claimed, a video spin's coins) stay under
  // `share` of the coins that player won by PLAYING that day, or `floor` when that is more (a new player still gets
  // something). Past it a video still gives its booster or its pull, never coins. The proof (tools/test-leaks.mjs): a
  // player who takes every video reaches the first egg skin at most 1.35 times sooner than one who takes none (it was
  // about 1.43 at six levels a day and 2.5 at three).
  // 2026-12-05 review (the task 8 rule with the world tolls on): a third (at least 100) let the maxer hold 1.6x the plain
  // purse after every gate and reach the first skin 1.52x sooner, because the toll leaves the plain player little and the
  // videos' coins come on top of it. Trimmed to 6% (at least 50), the toll share being 0.6 for good: the maxer holds at
  // most 1.19x the plain purse after a gate and reaches the first skin at most 1.11x sooner, tolls on or off (8% sits
  // on the line at 1.34x, 10% crosses it). Play pay is untouched.
  // 2026-12-05 12:04 mykee chose "Once a day" for the win page's Double coins: at 6% the budget almost never held a
  // whole win, so Double was hardly offered. The floor is now one typical win (+5%, 180), so every player can double one
  // win a day; the maxer then holds at most 1.6x the plain purse after a gate and reaches the first skin about 1.5x sooner
  // (tools/sim-players.mjs PROOF and TOLL_TARGETS hold 1.55 and 1.65).
  videoBudget: { share: 0.06, get floor() { return Math.ceil((typicalWin() * 1.05) / 10) * 10; }, ceiling: '6% of the day\'s play coins, and never less than one typical win (2026-12-05 mykee chose "Once a day" for the win page\'s Double coins: the budget always holds one Double of a typical win)', why: 'videos help, they never buy the shop' },
  bonusChest: { coins: 150, ceiling: 'inside the win-video pot', why: 'a boost and a few coins' },
  // the Lucky Spin's coin prizes (spin.js TABLE ids c1, c2, c3) and the wheel's size by the world reached
  // coupon: what a second half-price ticket pays while one is held (economy.js COUPON.coins, x the wheel size; was 40);
  // a Chick Charge won into a full sack pays the giftFull share of its price (was its whole price)
  spin: { coins: [50, 100, 250], tierX: [1, 1.1, 1.2, 1.3], coupon: 100, ceiling: 'three video spins a day, two spins for time played, two cheer-up spins', why: 'the wheel is for fun and items, not a second purse' },
  dailyVault: { coins: 25, ceiling: 'once a day, won', why: 'main.js DAILY_COINS: on top of the level\'s own coins; at 40 it paid more than the daily chest' },
  // 0.8.22 the Daily's stamp card (mykee 2026-12-03 picked "Lucky run + daily twist", a daily mix "with a streak reward").
  // Every Daily won, once a day, is one stamp; the card's last stamp opens a chest (these coins and one booster) and the
  // card starts again. It only ever adds: a day missed takes no stamp away, there is no clock on it, and it is the same
  // for everyone. Five wins for less than one level win's coins: 20 coins a day at the very most.
  twistCard: { stamps: 5, coins: 100, ceiling: 'once per five Daily wins (five days at the fastest)', why: 'a reason to come back to the Daily that never punishes a missed day; measured: under 3% of a daily player\'s coins' },
  // 0.8.22 Lucky Run (src/run.js; mykee 2026-12-03: "Lucky run + daily twist"): five dealt vaults in a row, one free
  // run a calendar day. Each win drops the next step into the run's chest; a loss ends the run and the chest stays his.
  // A whole run pays `chest` summed (175) and one booster: about a win and a half for five wins without a miss.
  luckyRun: { chest: [15, 20, 30, 45, 65], perDay: 1, ceiling: 'one free run a day, 175 coins at the very most', why: 'the powers lent inside the run are the fun; the chest is a thank-you, smaller than the wins it took' },
  // a free booster into a full stack (GIFT_MAX) pays this share of its price in coins (economy.js GIFT_FULL): was 0.5,
  // which made every booster prize of a strong player's spins a coin prize
  giftFull: { share: 0.25, ceiling: 'per gift into a full stack', why: 'a winning pull is never empty, but a full bag is no coin mine' },
  bonusGoal: { coins: 75, ceiling: 'once per level and mode', why: 'main.js BONUS_COINS' },
  // the combo album (src/album.js): every power combo found in play. Paid once ever, on the album page.
  album: { coins: 250, ceiling: 'once ever', why: 'a thank-you for finding all seven combos, not a wage' },
  // a win on Easy pays this share of a Medium win, and a level marked hard pays no extra there (the Pacer, 0.8.17)
  easy: { share: 0.7, ceiling: 'per win on Easy', why: 'Easy is the safety net, not the better-paying way through' },
  // a dare met (the Pacer's optional dare for a cruising player) pays this share of the win's coins on top
  dare: { share: 0.5, ceiling: 'one dare a level, offered only to a cruising player, fewer after each one declined', why: 'a chosen harder way pays a little more, never a penalty' },
  // a side quest on the map (src/side.js: one Wonder Vault a world, off the road, tougher than the road). Its first win pays
  // `first`, every later win `replay`; its 1 to 3 bonus stars count in the map's star total (worlds, star chests).
  // The brief asked for about three normal first clears (69); the commuter's day-30 target (at most 40%) leaves room for
  // less: 18 (0.8 of a first clear). Measured over 8 seeds, the pay moves the commuter by less than the seeds' own spread.
  // 2026-12-08 the FORGED branch (src/forge.js: a world's generated trail, ten stops). mykee 18:52: "never ever make too
  // many coins ... always let the user have less number of coins". A stop pays a little over a road first clear (about
  // 35), once; replays a token; its chest is smaller than the hand-made trail's (150). Ten stops, all won: 540 in all.
  forged: { first: 45, replay: 8, chest: 90, ceiling: 'first: once per forged stop (ten a branch); replay: per win', why: 'a generated stop is tougher than the road and optional: a fair first clear, no coin farm (the standing low-coins rule)' },
  sideQuest: { first: 200, replay: 20, ceiling: 'first: once per side quest (ten); replay: per win', why: 'a tougher, optional detour pays a bit more than a road win, once (chosen by the owner, 2026-11-26); its bonus stars are the real prize; replays are no farm' },
};

// ---------------------------------------------------------------- sinks: what takes coins out
export const SINKS = {
  // a world opens by stars, or for the stars it is missing. Only the NEXT world can be opened, and only once the world
  // before it is open and its boss is won (or skipped). A player at the star target pays nothing: it simply opens.
  gate: { starsPerLevel: 1.4, get perStar() { return shopPrice('gate', 375); }, get floor() { return shopPrice('gate', 750); }, why: 'a star is worth four to five wins (0.8.23: it was about three, and worlds were bought instead of earned); a world is earned in order' },
  things: { why: 'egg skins, hen outfits and the premium chicks: the coin catalogue (economy.js), counted by tools/test-mint.mjs' },
  boosters: { why: 'boosters, kits, charges and tickets: endless, counted apart' },
  coinSpin: { why: 'six a day at a climbing price (spin.js SPIN.coin x the wheel size): always more than a pull is worth' },
};

// ---------------------------------------------------------------- the whole day
// coins from videos + spins + daily gifts in one day, however many are taken (the Daily Vault and level wins are play).
// 2026-12-04 (the coin review B1/C7: "the 1,250 ceiling is a test on the middle player, not a limit in the code"; the
// simulation saw days of 1,855 and 2,306): it is a limit now. Every coin those sources pay goes through freePay below
// (the free-coins videos, the win page's videos, a waiting reward, a spin's coins, the daily chest, the welcome-back
// gift); past the ceiling they pay nothing in coins (a spin's coin prize turns into a booster, src/spin.js), never more.
export const DAY = { ceiling: 1250 };
// Today's Deal and every other sale (2026-12-04, the coin review B5.11 and the draft's section 3: "sales never stack
// beyond 50%"): an item already sold below its list price (a set, a kit) is never sold under `maxOff` of that list price
export const SALE = { maxOff: 0.5 };
// targets the simulator must show (tools/test-mint.mjs)
export const TARGETS = { ownAllDay: 45, commuterDay30: 0.41, purseAt: 20,
  // 0.8.21 spend821 (mykee, 2026-12-02: "users always have a smaller amount of coins, so that they will see the ads and
  // spend money"), held by DESIGN and the same for everyone: one-tap spending at the moment of need, the spend prompt,
  // the savings goal, and these faucets. Nothing reads who paid or what someone owns to pay him less or charge him more.
  // crowdSpend: the random crowd (2000 players, 30 days) spends at least this share of what it earns, a player's mean
  // (it was 0.74 in 0.8.20: coins piled up with nothing to spend them on at the moment)
  crowdSpend: 0.85,
  // kindSpend: every kind of player spends at least this share, counted over those who stay past the first week; a
  // kind most of whom leave in the first week (the quitter) is not held to it (they leave with what they won)
  kindSpend: 0.6,
  // leanWeeks: the median purse at the end of every week stays under the price of the dearest thing still unowned (for
  // the crowd and every kind held to kindSpend): something is always worth saving for, the shortfall stays visible
  leanWeeks: true,
  // stuckMax: no one starves: the crowd's "tries stuck, no help" share stays at most what it was (0.4% in 0.8.20)
  stuckMax: 0.4 };

// ---------------------------------------------------------------- the rules, pure
const int = (v) => Math.max(0, Math.floor(Number(v) || 0));
// what a win pays before the online share: fresh = it earned a new star (or it is the first clear); easy = won on Easy;
// k = platform factor
export function winParts(r, k = 1) {
  const W = FAUCETS.win, stars = Math.max(0, Math.min(3, int(r.stars))), saved = Math.max(0, Math.min(r.eggs > 0 ? r.eggs : 6, int(r.saved)));
  const base = (W.show + W.egg * saved) * k, star = W.star * stars * k, perfect = r.perfect && stars > 0 ? W.perfect * k : 0;
  const sum = base + star + perfect, hard = r.hard && !r.easy && stars > 0 ? Math.round(sum * (W.hard - 1)) : 0;
  const easy = r.easy ? -Math.round((sum + hard) * (1 - FAUCETS.easy.share)) : 0; // Easy: its share, no hard-level extra
  const replay = r.fresh === false ? -Math.round((sum + hard + easy) * (1 - FAUCETS.replay.share)) : 0;
  return { base, stars: star, perfect, hard, easy, replay, total: sum + hard + easy + replay };
}
// the online share of a win's coins (shown as its own line); 0 offline
export const onlineBonus = (coins, online = true) => (online && coins > 0 ? Math.max(1, Math.round(coins * FAUCETS.online.share)) : 0);
// is the device online? A web portal build always counts as online (it cannot run without the network). The app asks
// its shell when it can tell (EggApp.isOnline), else the WebView's navigator.onLine. Never blocks play: offline only
// means the online line is not paid.
export function isOnline({ web = false, nav = null, bridge = null } = {}) {
  if (web) return true;
  try { if (bridge && typeof bridge.isOnline === 'function') return !!bridge.isOnline(); } catch (_) { /* an older shell */ }
  return !(nav && nav.onLine === false);
}

export const treasureCoins = (w) => FAUCETS.bossTreasure.base + FAUCETS.bossTreasure.step * int(w);
export const chestCoins = (i) => FAUCETS.starChest.base + FAUCETS.starChest.step * int(i);
// the coins of a met dare, on top of the win's own coins (the win pays its normal amount whatever happens to the dare)
export const dareCoins = (coins) => Math.round(Math.max(0, Number(coins) || 0) * FAUCETS.dare.share);

// ---- the day's counts: save.mint. Every count is for one calendar day (the game's day key) and starts at 0 on the
// next; nothing here is a clock. wv: coins paid by the win page's videos (the pot); rp: replays paid today; fx: coins
// paid today by the sources under DAY.ceiling; play, vc: the video budget's two sides; help: the free help used (HELP);
// vs: video skips (VIDEO_SKIP). A save from before keeps its pot (only { day, wv } existed).
const KEYS = ['wv', 'rp', 'fx', 'play', 'vc', 'help', 'vs']; // play: coins won by playing; vc: coins paid by videos; help: free helps used; vs: video skips
export function dayOf(mint, day) {
  const m = mint && typeof mint === 'object' && mint.day === day ? mint : null, out = { day };
  for (const k of KEYS) out[k] = m ? int(m[k]) : 0;
  for (const k of Object.keys(m || {})) if (!(k in out) && k !== 'day') out[k] = m[k]; // (counts added later keep their place)
  return out;
}
// the win-video pot: mint = save.mint, day = the game's day key
const pot = (mint, day) => dayOf(mint, day).wv;
export const winVideoLeft = (mint, day) => Math.max(0, FAUCETS.winVideo.perDay - pot(mint, day));
// a win page may offer a video worth n coins (Double coins: the win's coins; Bonus chest: its coins)
export const winVideoOk = (mint, day, n) => int(n) <= winVideoLeft(mint, day);
// count n coins paid by a win-page video: returns the new mint object
export const winVideoTake = (mint, day, n) => ({ ...dayOf(mint, day), wv: pot(mint, day) + int(n) });
// replays: may a win with no new star still pay its replay share today? (the first FAUCETS.replay.perDay of a day)
export const replayPays = (mint, day) => dayOf(mint, day).rp < FAUCETS.replay.perDay;
export const replayTake = (mint, day) => { const m = dayOf(mint, day); return { ...m, rp: m.rp + 1 }; };
// the day's ceiling (DAY.ceiling): what is still free today
export const dayLeft = (mint, day) => Math.max(0, DAY.ceiling - dayOf(mint, day).fx);
// pay n coins from a source under the ceiling: -> { mint (counted), n (what may be paid: n, or less, or 0) }
export function freePay(mint, day, n) {
  const m = dayOf(mint, day), paid = Math.min(int(n), dayLeft(m, day));
  return { mint: { ...m, fx: m.fx + paid }, n: paid };
}
// ---- the video coin budget (FAUCETS.videoBudget): play coins won today raise it; video coins use it up
export const playTake = (mint, day, n) => { const m = dayOf(mint, day); return { ...m, play: m.play + int(n) }; };
export const videoBudget = (mint, day) => { const V = FAUCETS.videoBudget; return Math.max(V.floor, Math.round(dayOf(mint, day).play * V.share)); };
// the coins a video may still pay today: the budget's rest, and never past the day's ceiling
export const videoLeft = (mint, day) => Math.max(0, Math.min(videoBudget(mint, day) - dayOf(mint, day).vc, dayLeft(mint, day)));
// the shop's free-coins video: the budget's rest, or FAUCETS.freeCoins.min when that is more (never past the day's ceiling)
export const shopVideoLeft = (mint, day) => Math.max(videoLeft(mint, day), Math.min(FAUCETS.freeCoins.min, dayLeft(mint, day)));
export function shopVideoPay(mint, day, n) {
  const m = dayOf(mint, day), paid = Math.min(int(n), shopVideoLeft(m, day));
  return { mint: { ...m, vc: m.vc + paid, fx: m.fx + paid }, n: paid };
}
// pay n coins from a video: -> { mint (counted in the budget and the ceiling), n (what may be paid) }
export function videoPay(mint, day, n) {
  const m = dayOf(mint, day), paid = Math.min(int(n), videoLeft(m, day));
  return { mint: { ...m, vc: m.vc + paid, fx: m.fx + paid }, n: paid };
}

// ---- 2026-12-05 THE IN-LEVEL CHICK CHARGE (mykee 11:17: "if the user do not have enough coins or want to immediately
// use it we can let them buy inside the game it self"; 11:18: "if the user doesn't want to spend coins they can even
// watch an ad"). price: the shop's Chick Charge (economy.js CHARGE_ITEM is the same row); from: the first level with a
// chick button. A video instead uses one free help (HELP) and videoWorth of the day's video coin budget, so the videos'
// worth in a day stays inside the one budget whatever they give. Nothing here reads the purse or the player.
export const CHARGE_LV = { from: 6, get price() { return shopPrice('charge', 225); }, get videoWorth() { return FAUCETS.freeCoins.ladder[0]; }, why: 'the power now, for coins or one chosen video; the meter itself is never sold slower' };
export const chargeVideoOk = (mint, day) => videoLeft(mint, day) >= CHARGE_LV.videoWorth;
export const chargeVideoTake = (mint, day) => { const m = dayOf(mint, day); return { ...m, vc: m.vc + Math.min(CHARGE_LV.videoWorth, videoLeft(m, day)) }; };

// ---------------------------------------------------------------- free help, one daily allowance (2026-12-04)
// The accepted draft 7.2c and the coin review's A6/C2 (Unity on match-3 videos: "cap Add moves placements per session,
// since unlimited access removes any reason to pay"): every free help draws on ONE allowance a calendar day: the level
// card's video booster, the pause page's Help, the fail card's free or video booster ("Watch: retry with"), a video
// ally, a video Rewind, the Pacer's free booster or Scarecrow, "Keep trying"'s free booster and the cheer-up spin.
// `perDay` uses, `newPerDay` while the Brain's stage is new or learning (a new player tastes more). Past it the help card
// offers the shop and coins instead; a plain retry of the level is always free (no dead end, with no coins and no
// connection). It reads the stage (how far he has come and how often he played), never coins, purchases or videos.
export const HELP = { perDay: 3, newPerDay: 5, newStages: ['new', 'learning'], why: 'free help is a taste, the shop keeps power ready' };
export const helpLeft = (mint, day, stage) => Math.max(0, (HELP.newStages.includes(stage) ? HELP.newPerDay : HELP.perDay) - dayOf(mint, day).help);
export const helpTake = (mint, day) => { const m = dayOf(mint, day); return { ...m, help: m.help + 1 }; };
// a skip by video (the coin review B4: "the largest give-away per video in the game", 1,150 coins in the shop): only once
// the level was lost `losses` times in a row, and `perDay` a calendar day. Coins and a Skip Ticket work as before.
export const VIDEO_SKIP = { losses: 3, perDay: 1 };
export const videoSkipOk = (mint, day, losses) => int(losses) >= VIDEO_SKIP.losses && dayOf(mint, day).vs < VIDEO_SKIP.perDay;
export const videoSkipTake = (mint, day) => { const m = dayOf(mint, day); return { ...m, vs: m.vs + 1 }; };

// ---------------------------------------------------------------- the hoarder (2026-12-05)
// mykee (2026-12-04 17:07): "at some point the user must and should spend the coins"; (2026-12-05 00:57) "Users need to
// come to store". A player holding more than `wins` typical wins of coins sees the shop's reasons sooner (brain.js: FOR
// YOU first in the shop, the ghost finger once a visit at a thing tried or within reach, the spend moments' back-off
// halved). It reads the purse only to choose WHEN to show the shop; prices, odds and difficulty never move.
export const HOARD = { wins: 6, step: 50, why: 'a full purse is shown where it can go, sooner; nothing costs more' };
export const hoardAt = () => Math.round((HOARD.wins * typicalWin()) / HOARD.step) * HOARD.step;
export const hoarding = (coins) => int(coins) > hoardAt();

// ---------------------------------------------------------------- the coin Rewind (2026-12-05)
// The fail card's Rewind for coins, priced like the shop (in typical wins, steps of 50) and climbing with each one bought
// on the same level (Royal Match's continue). It was 300 / 600 / 1000 fixed in director.js: the first was cheaper than the
// Rewind booster in the shop (550), so buying it at the moment of need beat stocking it. Now the first is above the
// booster, the climb stays. The same for everyone; it reads the count on that level only.
export const REWIND = { wins: [4, 6, 9], step: 50, why: 'never cheaper at the moment of need than the Rewind booster in the shop' };
export const rewindCoins = (n) => { const w = REWIND.wins[Math.min(REWIND.wins.length - 1, Math.max(0, int(n)))]; return Math.round((w * typicalWin()) / REWIND.step) * REWIND.step; };

// ---------------------------------------------------------------- the retry stake (2026-12-05)
// mykee (2026-12-04 17:07): "retry should also spend some coins"; (2026-12-05 00:57) "make it scarce". The coin review's
// C3 in place of the draft's flat fee (a flat fee with "free if you have no coins" made staying at zero the cheapest way):
// the first try of a level on a calendar day and its first retry are free; from the next try of the SAME level that day
// a stake, the same for everyone, that climbs: `steps` of that level's win pay (a third, two thirds, one whole win), held
// at the last. A win right after a paid try gives the stake back on the win page ("Comeback"), so it costs only the
// tries that were lost. Instead of coins: one chosen video, counted in the day's free help (HELP). Short of coins with
// the free help used: Easy for that level, always free (Easy pays its share, FAUCETS.easy). Easy tries are never staked
// and not counted. A win of the level starts its count again. It reads the level and the count only: never coins,
// purchases or videos, and it never changes how hard a level is (the Pacer's easing after two or three losses is its own).
export const STAKE = { free: 2, steps: [1 / 3, 2 / 3, 1], step: 5, why: 'a lost retry costs a little, a won one costs nothing; Easy is always free' };
// a level's win pay: the typical win (three eggs, three stars, first try, online); a level marked hard pays its share more
export const levelPay = (hard = false) => { const w = winParts({ stars: 3, saved: 3, eggs: 3, perfect: true, fresh: true, hard: !!hard }).total; return w + onlineBonus(w); };
// the stake of the try that starts after n losses of the level today (0 and 1: free; 2026-12-05 review: losses, not starts)
export const stakeAt = (n, pay) => { const k = int(n) - STAKE.free; return k < 0 ? 0 : Math.max(STAKE.step, Math.round((int(pay) * STAKE.steps[Math.min(STAKE.steps.length - 1, k)]) / STAKE.step) * STAKE.step); };
// the day's count of losses of level id (save.mint.rt: since its last win, Easy not counted; main.js onFail), one more, and a win's reset
export const triesToday = (mint, day, id) => { const rt = dayOf(mint, day).rt; return rt && typeof rt === 'object' ? int(rt[id]) : 0; };
export const tryTake = (mint, day, id) => { const m = dayOf(mint, day), rt = { ...(m.rt && typeof m.rt === 'object' ? m.rt : {}) }; rt[id] = int(rt[id]) + 1; return { ...m, rt }; };
export const tryWon = (mint, day, id) => { const m = dayOf(mint, day), rt = { ...(m.rt && typeof m.rt === 'object' ? m.rt : {}) }; delete rt[id]; return { ...m, rt }; };

// worlds: k is 0-based. need = stars that open world k; ready = the world before is open and its boss passed.
// perEnv: the levels a world (a number) or, since the uneven road (2026-12-12 22:36), road.js START (the index each world
// begins at): startOf reads either
export const startOf = (k, perEnv) => (Array.isArray(perEnv) ? int(perEnv[int(k)]) : int(k) * perEnv);
export const worldNeed = (k, perEnv) => Math.round(SINKS.gate.starsPerLevel * startOf(k, perEnv));
// open(j): world j is open; bossPassed(j): world j's boss is won (or skipped). World 0 is always ready.
export const worldReady = (k, open, bossPassed) => int(k) <= 0 || (!!open(k - 1) && !!bossPassed(k - 1));
// the coin price of opening world k with `stars` stars: the stars it is missing, at least the floor; 0 when no star
// is missing (it opens by itself)
export function gatePrice(k, stars, perEnv) { return gatePriceFor(worldNeed(k, perEnv), stars); }
// 0.8.21 gates821: the same price for any gate whose need is known (a world's or a mid gate's, the need the player has)
export function gatePriceFor(need, stars) {
  const missing = Math.max(0, int(need) - int(stars));
  return missing ? Math.max(SINKS.gate.floor, SINKS.gate.perStar * missing) : 0;
}

// ---------------------------------------------------------------- star gates between the levels (0.8.21 gates821)
// mykee (2026-12-02): "players pass on without enough stars. I want star gates BETWEEN the levels, not only at the
// boss, with a buffer (not everybody is perfect) ... and the star goals themselves should follow how the user plays."
// A gate stands before every third level: before each world's first level (the world gate, k * perEnv) and before its
// fourth (the mid gate, k * perEnv + 3). A gate at level index i asks for `rate` stars a level over the i levels before
// it (the star total counts each level's best over every mode, plus the side quests' bonus stars, as before).
// What it reads: the Pacer's heat (made of first-try wins and losses only) when he reaches it, and stars. Never coins,
// purchases, videos or being online: one rule for every player. Coins can open the gate he stands at (gatePriceFor),
// which never changes his need.
export const GATE = {
  mid: 3, // the mid gate: before a world's 4th level
  free: 5, // a gate in front of the first five levels asks nothing (world 1's mid gate): the teaching levels stay open
  // the rate by the Pacer's heat (0..4, 1 to start): a player who wins easily is asked for more, one who struggles for less
  // 0.8.23 (mykee 2026-12-03 17:44: "we are making the total number of stars for unlocking way more easier ... user should
  // go back and play the game to earn the stars"): 1.2 / 1.5 / 1.8 became 1.5 / 2.0 / 2.4 (the heat now goes 0..5)
  rates: [[1.5, 1.5], [3, 2.0], [Infinity, 2.4]], // [heat below, rate]; heat 3 exactly is the middle band
  flat: 1.7, // the Adaptive help switch off: one rate for everyone (it was the old world rule, 1.4 a level); also the one
  // need every coin quote is counted against (gateQuote, 2026-12-05), so the quote never depends on the player's heat
  // (2026-12-05: `floor` and `lossRun`, the easing after three losses in a row, are gone: see gateStep)
  // THE BUFFER: three stars are possible a level; even the top rate leaves 20% of all of them to miss (2.4 of 3).
  // Needs are floored (never rounded up), so a gate never asks more than buffer allows.
  buffer: 0.2,
};
// the level indices that have a gate in front of them (0-based, in road order): 3, 6, 9, ...
export const gateSpots = (n, perEnv) => { const r = []; if (Array.isArray(perEnv)) { for (let k = 0; k < perEnv.length; k++) for (const i of [int(perEnv[k]), int(perEnv[k]) + GATE.mid]) if (i > 0 && i < int(n) && (k + 1 >= perEnv.length || i < int(perEnv[k + 1]))) r.push(i); return r.sort((a, b) => a - b); } for (let i = 1; i < int(n); i++) if (i % perEnv === 0 || i % perEnv === GATE.mid) r.push(i); return r; };
export const isWorldGate = (i, perEnv) => int(i) > 0 && (Array.isArray(perEnv) ? perEnv.slice(0, -1).includes(int(i)) : int(i) % perEnv === 0);
export const isMidGateAt = (i, perEnv) => int(i) > 0 && (Array.isArray(perEnv) ? perEnv.some((s) => int(s) + GATE.mid === int(i)) : int(i) % perEnv === GATE.mid);
// the rate for a heat; adaptive = the Adaptive help switch (save.adapt !== false)
export function gateRate(hot, adaptive = true) {
  if (!adaptive) return GATE.flat;
  const h = Number.isFinite(+hot) ? +hot : 1;
  for (const [below, rate] of GATE.rates) if (h < below || (below === 3 && h === 3)) return rate;
  return GATE.rates[GATE.rates.length - 1][1];
}
// the need of the gate at level index i at a rate (before it is fixed): floored, so the buffer always holds
export const gateBase = (i, rate) => (int(i) <= GATE.free ? 0 : Math.floor(rate * int(i) + 1e-9));
// one step of a gate the player has reached (the level before it won or skipped). rec = what the save holds for it
// ({ n: the need, ok: passed for good }) or null the first time. ctx: { i, hot, adaptive, stars }. -> the new rec.
// The need is fixed the first time (n), from his heat then, and afterwards it stays: 2026-12-05 (the coin review B5.4 and
// C11, mykee's "make it scarce" of 00:57): losses no longer take it down, neither three in a row on a level before it nor
// a heat that falls, because once a world gate also asks a coin toll, losing on purpose was the cheapest way through. The
// Adaptive help switch off: the flat rate (never above a need already held). Stars at the need (or coins, elsewhere)
// pass it for good (ok).
export function gateStep(rec, ctx) {
  const i = int(ctx.i), was = rec && typeof rec === 'object' ? rec : null, adaptive = ctx.adaptive !== false;
  const now = gateBase(i, gateRate(ctx.hot, adaptive));
  const n = was && Number.isFinite(+was.n) ? (adaptive ? int(was.n) : Math.min(int(was.n), now)) : now;
  const ok = !!(was && was.ok) || int(ctx.stars) >= n;
  return ok ? { n, lc: {}, ok: 1 } : { n, lc: {} };
}
// is the gate open by its record (passed for good, or the stars are there now)?
export const gateMet = (rec, stars) => !!rec && (!!rec.ok || int(stars) >= int(rec.n));
// may world k be opened for coins now? -> { ok, why: 'open' | 'order' | 'free' | 'coins', price }
export function gateBuy(k, { stars, perEnv, coins, open, bossPassed }) {
  if (open(k)) return { ok: false, why: 'open', price: 0 };
  if (!worldReady(k, open, bossPassed)) return { ok: false, why: 'order', price: 0 };
  const price = gatePrice(k, stars, perEnv);
  if (!price) return { ok: true, why: 'free', price: 0 };
  return int(coins) >= price ? { ok: true, why: 'coins', price } : { ok: false, why: 'coins', price };
}

// ---------------------------------------------------------------- the world toll (2026-12-05)
// mykee (2026-12-05 00:57, choosing the "Middle" way): "let's go with recommendation. But make it scarce. Users need to
// come to store to buy things and spend or atleast watch ads. Or else all the hardwork that we put in is wasted." The
// recommendation (the coin review, C1 and C6): stars stay the key to a world gate, and ON TOP, opening the next world
// costs a flat coin toll, about `share` of what a typical player earns by PLAYING the world before it (its wins, the stars
// they bring, the chests those stars open, its boss treasure and its side quest; never videos, spins or daily gifts).
// So play buys only a few things over the whole road, slowly; the shop, the coin packs and the videos he chooses are the
// way to have plenty. ONE number per world, the same for every player: `wins` is that world's toll in typical wins,
// written by a tool from this table's own model (node tools/toll-table.mjs --write), never by hand and never from
// anyone's purse, heat, purchases or videos; tools/test-mint.mjs fails when the table and the model part. In wins, like
// the shop's prices: if a win's coins ever change, the tolls move with them. wins[0] is the gate in front of world 2.
// A player who never shops and has no connection can always earn it: every road level he has won can be played again
// for coins (main.js replayPick, the Get more sheet). Unlock Everything ($2.99) opens every level: no toll (it is what
// he bought).
export const TOLL = { share: 0.6, step: 50,
  wins: [4.95, 5.4, 5.8, 6.15, 6.15, 6.55, 6.55, 6.55, 6.55],
  why: 'progress costs most of what playing a world pays; the rest buys a few things over the whole road' };
// the coin toll in front of world k (0-based; world 0 has none)
export const tollPrice = (k) => { const w = TOLL.wins[int(k) - 1]; return int(k) >= 1 && w > 0 ? Math.max(TOLL.step, Math.round((w * typicalWin()) / TOLL.step) * TOLL.step) : 0; };
// THE ONE QUOTE for stars a gate still misses (2026-12-05, the coin review B5.12 and C11: "two players with the same stars
// at the same gate can be quoted different coin prices, and the better player pays more"). A player short of HIS need
// (heat-made, unchanged) may pay coins instead of the stars, as before, but the quote is counted against the one flat
// need (GATE.flat a level, the need of the Adaptive switch off): it depends on the gate and the stars he has only. 750 a
// star, at least the floor; 0 when he has his stars.
export function gateQuote(i, stars, need) {
  if (int(stars) >= int(need)) return 0;
  return Math.max(SINKS.gate.floor, SINKS.gate.perStar * Math.max(0, gateBase(i, GATE.flat) - int(stars)));
}
// may world k be opened now, and for what? -> { ok, why: 'open' | 'order' | 'coins', price, toll, quote }
// need: the stars his gate asks (main.js envNeed); tollPaid: the toll of world k is paid; the price is the toll (unless
// paid) and the quote for missing stars (unless he has them, or bought them before). Short of coins: ok false, why
// 'coins' (the game shows the Get more sheet: replay a level, a chosen video, a coin pack).
export function worldBuy(k, { stars, need, coins, open, bossPassed, tollPaid = false, starsBought = false, perEnv }) {
  if (open(k)) return { ok: false, why: 'open', price: 0, toll: 0, quote: 0 };
  if (!worldReady(k, open, bossPassed)) return { ok: false, why: 'order', price: 0, toll: 0, quote: 0 };
  const toll = tollPaid ? 0 : tollPrice(k), quote = starsBought ? 0 : gateQuote(startOf(k, perEnv), stars, need), price = toll + quote;
  return { ok: int(coins) >= price, why: 'coins', price, toll, quote };
}

// the day's ceiling: what videos, spins and daily gifts can pay in one day with every one of them taken.
// spinCoins: the coins one pull pays on average at the biggest wheel (spin.js), spinsPerDay: pulls a day not earned by
// a fresh win (videos, time played, cheer-up). -> { parts, total, ok }
export function dayBudget(spinCoins, spinsPerDay) {
  const F = FAUCETS, parts = {
    'free-coins videos': F.freeCoins.ladder.reduce((a, b) => a + b, 0),
    'win-page videos': F.winVideo.perDay,
    'daily chest (most)': Math.max(...F.dailyChest.coins),
    'spins (mean, biggest wheel)': Math.round(spinCoins * spinsPerDay),
  };
  const total = Object.values(parts).reduce((a, b) => a + b, 0);
  return { parts, total, ok: total <= DAY.ceiling };
}
