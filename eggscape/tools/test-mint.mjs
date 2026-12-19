// The Mint (src/engine/mint.js): the whole coin loop against one table, and the targets the simulator must show.
// node tools/test-mint.mjs
// mykee (2026-11-25): "users cannot unlock a far distant world without unlocking the previous one" and "from the
// rewarded videos, the slot machine and the daily unlockables the user could unlock everything in the game without
// spending a single dollar. We need a proper engine for the whole coin system."
import { readFileSync } from 'node:fs';
import * as M from '../src/engine/mint.js';
import * as E from '../src/economy.js';
import * as SP from '../src/spin.js';
import { LEVELS } from '../src/data/levels.js';
import { HARD_IDS } from '../src/sim/sim.js';
import { bossOf } from '../src/road.js';
import { worldOfId } from '../src/road.js'; // 0.8.17 bandit
import { purse, owning, town, life, crowd, PERSONAS, PER_ENV, CATALOGUE, envOpen } from './sim-players.mjs';
import { START, from60, sizeOf } from '../src/road.js'; // 2026-12-12: uneven worlds (PER_ENV above is START too)
import { tollTable, worldPlay } from './toll-table.mjs';
import * as SQ from '../src/side.js';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const F = M.FAUCETS, sum = (a) => a.reduce((x, y) => x + y, 0);
const MAIN = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'), MINT_SRC = readFileSync(new URL('../src/engine/mint.js', import.meta.url), 'utf8');

// ---- 1. the game reads its amounts from the table (or is checked against it here)
E.setPlatform(false);
{
  const r = { stars: 2, saved: 2, eggs: 3, hard: false };
  ok(E.levelCoins(r).total === F.win.show + 2 * F.win.egg + 2 * F.win.star, `a win pays the table's parts (${E.levelCoins(r).total} offline for two stars)`);
  ok(E.levelCoins({ ...r, hard: true }).total === Math.round((F.win.show + 2 * F.win.egg + 2 * F.win.star) * F.win.hard), 'a hard level pays the table\'s share more');
  ok(JSON.stringify(E.AD_REWARDS.freeCoins.ladder) === JSON.stringify(F.freeCoins.ladder) && E.AD_REWARDS.freeCoins.cooldownSec === F.freeCoins.cooldownSec, 'the free-coins videos: the table\'s ladder ' + F.freeCoins.ladder.join('/'));
  ok(E.BOSS_TREASURE_IDS.every((b) => E.bossTreasure(b).coins === M.treasureCoins(worldOfId(b))), /* 0.8.17 bandit: by world */ 'boss treasures: ' + E.BOSS_TREASURE_IDS.map((b) => E.bossTreasure(b).coins).join('/'));
  ok(Array.from({ length: E.CHEST_COUNT }, (_, i) => E.chestFor(999, i).reward.coins).every((c, i) => c === M.chestCoins(i)), 'star chests: the table\'s coins');
  ok(['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26'].every((d) => F.dailyChest.coins.includes(E.dailyChest(d).coins)), 'the daily chest pays one of the table\'s amounts');
  ok(E.BONUS_CHEST.coins === F.bonusChest.coins && E.GIFT_FULL === F.giftFull.share && E.COUPON.coins === F.spin.coupon, 'bonus chest, full-stack gifts and a second ticket: the table\'s amounts');
  ok(['c1', 'c2', 'c3'].every((id, i) => SP.TABLE.find((s) => s.id === id).n === F.spin.coins[i]) && JSON.stringify(SP.SPIN.tierX) === JSON.stringify(F.spin.tierX), 'the wheel\'s coin prizes and sizes: the table\'s');
  ok(/const DAILY_COINS = MINT\.FAUCETS\.dailyVault\.coins/.test(MAIN) && /const BONUS_COINS = MINT\.FAUCETS\.bonusGoal\.coins/.test(MAIN), 'main.js: the Daily Vault reads the table; the bonus goal matches it');
  // 0.8.22 the Daily's stamp card: read from the table, never more than 20 coins a day, and nothing in it can take a stamp away
  ok(/const TWIST_CARD = MINT\.FAUCETS\.twistCard;/.test(MAIN) && F.twistCard.stamps >= 5 && F.twistCard.coins / F.twistCard.stamps <= 20 && F.twistCard.coins <= F.win.show + F.win.egg * 3 + F.win.star * 3, `the Daily's stamp card reads the table: ${F.twistCard.coins} coins per ${F.twistCard.stamps} wins, less than one level win`);
  ok(!/daily\.card\s*=\s*0\s*;/.test(MAIN.replace(/save\.daily\.card = r\.stamp\.full \? 0 : r\.stamp\.n;/, '')) && !/daily\.card\s*(-=|--)/.test(MAIN), 'the stamp card only ever adds: no line takes a stamp away or empties a card that is not full');
  // (0.8.21 gates821: the need is the one this player has, tools/test-gates.mjs; 2026-12-05: the price is the world's toll
  // and the one quote for missing stars, MINT.worldBuy, no longer MINT.gatePriceFor on his own need)
  ok(/const gateBuyNow = \(k\) => MINT\.worldBuy\(k, \{ stars: bestTotal\(\), need: envNeed\(k\)/.test(MAIN) && /const GATE_COINS = \(k\) => \{ const B = gateBuyNow\(k\);/.test(MAIN) && /const envNeed = \(k\) => \(TEST \? 0 : gateNeed\(wStart\(k\)\)\)/.test(MAIN), 'main.js: the world gates use the table\'s rules (GATE_COINS keeps its name)');
  ok(/MINT\.onlineBonus\(/.test(MAIN) && /MINT\.winVideoOk\(/.test(MAIN) && /const fresh = G\.li >= 0 \? stars > bestStarsOf\(L\.id\)/.test(MAIN) && /E\.levelCoins\(\{[^\n]*fresh, easy/.test(MAIN), 'main.js: the online share, the win-video pot and the replay share are paid through the table');
  ok(!/Date\.now|setTimeout|setInterval|performance\.now|wallet\.spend|\.payer/.test(MINT_SRC.replace(/\/\/.*$/gm, '')), 'the table has no clock and nothing in it reads who the player is');
}

// ---- 2. the rules
{ // worlds open in order; the price is the stars missing
  ok(M.worldNeed(1, 5) === 7 && M.worldNeed(3, 5) === 21 && M.worldNeed(1, 6) === 8 && M.worldNeed(2, 6) === 17, 'stars per world scale with the levels in a world (7 a world of five, about 8.4 of six)');
  ok(M.gatePrice(1, 7, 5) === 0 && M.gatePrice(1, 6, 5) === 1500 && M.gatePrice(1, 4, 5) === 2250 && M.gatePrice(2, 0, 5) === 10500, 'the price: 750 a missing star, at least 1500, nothing at the star target (0.8.23: twice what it was)');
  const open = (set) => (j) => set.includes(j), boss = (set) => (j) => set.includes(j);
  const ahead = M.gateBuy(3, { stars: 99, perEnv: 5, coins: 99999, open: open([0, 1]), bossPassed: boss([0, 1]) });
  ok(!ahead.ok && ahead.why === 'order', 'a world two ahead is refused, however rich and however many stars');
  const noBoss = M.gateBuy(2, { stars: 0, perEnv: 5, coins: 99999, open: open([0, 1]), bossPassed: boss([0]) });
  ok(!noBoss.ok && noBoss.why === 'order', 'the next world is refused until the boss before it is won');
  const next = M.gateBuy(2, { stars: 10, perEnv: 5, coins: 4000, open: open([0, 1]), bossPassed: boss([0, 1]) });
  ok(next.ok && next.price === 3000, 'the next world with its boss won: 4 stars missing cost 3000');
  ok(!M.gateBuy(2, { stars: 10, perEnv: 5, coins: 1499, open: open([0, 1]), bossPassed: boss([0, 1]) }).ok, 'too few coins: refused');
  // the simulator's copy of main.js envOpen: a bought far gate opens nothing before its turn
  const S = { stars: {}, wallet: E.defaultWallet(), gates: { 4: 1 }, skipped: {}, tolls: { 1: 1, 2: 1, 3: 1, 4: 1 } }; // (2026-12-05: every toll paid, so this checks the order alone)
  for (let id = 1; id <= START[2]; id++) S.stars[id] = 2; // (2026-12-12: the first two worlds, 31 levels on the 111-level road)
  ok(envOpen(S, 2) && !envOpen(S, 3) && !envOpen(S, 4), 'a gate bought far ahead (an old save) opens nothing before the worlds in front of it');
  S.skipped = { [bossOf(2)]: 1 }; for (let id = START[2] + 1; id < bossOf(2); id++) S.stars[id] = 3; // (0.8.17: world 3's boss is 18 on the 60-level road; it was 15)
  ok(envOpen(S, 3), 'a skipped boss counts as passed (a skip never leaves a dead end)');
}
{ // replays, the online share, the pot
  const r = { stars: 3, saved: 3, eggs: 3, perfect: true };
  const full = E.levelCoins(r).total, again = E.levelCoins({ ...r, fresh: false }).total, star = E.levelCoins({ ...r, fresh: true }).total;
  ok(again === Math.round(full * F.replay.share) && star === full, `a level replayed for the stars it has pays ${again} of ${full} (40%); a new star pays in full`);
  ok(M.onlineBonus(120) === 24 && M.onlineBonus(145) === 29 && M.onlineBonus(0) === 0 && M.onlineBonus(120, false) === 0, 'the online share: +24 on 120, +29 on 145; nothing offline or on nothing');
  // (0.8.21 spend821: the perfect bonus is 10, was 20: 135 offline + 27 online = 162, was 145 + 29 = 174)
  ok(E.levelCoins({ stars: 3, saved: 3, eggs: 3, perfect: true }).total === 135 && E.levelCoins({ stars: 3, saved: 3, eggs: 3, perfect: true }).total + M.onlineBonus(135) === 162, 'online, a perfect three-star win pays 162');
  ok(M.isOnline({ web: true, nav: { onLine: false } }) && !M.isOnline({ nav: { onLine: false } }) && M.isOnline({ nav: { onLine: true } }) && M.isOnline({}), 'online: a web portal always; the app by navigator.onLine; unknown counts as online');
  ok(!M.isOnline({ nav: { onLine: true }, bridge: { isOnline: () => false } }) && M.isOnline({ nav: { onLine: false }, bridge: { isOnline: () => true } }) && !M.isOnline({ nav: { onLine: false }, bridge: { isOnline: () => { throw new Error('x'); } } }), 'the app shell\'s own signal wins when it has one');
  let m = null; const day = '2026-12-01';
  ok(M.winVideoLeft(m, day) === F.winVideo.perDay && M.winVideoOk(m, day, 150), 'a new day: the win-video pot is full');
  m = M.winVideoTake(m, day, 150); ok(!M.winVideoOk(m, day, 150) && M.winVideoOk(m, day, F.winVideo.perDay - 150) && M.winVideoOk(m, '2026-12-02', F.winVideo.perDay), 'used up: no Double worth more than what is left today; tomorrow it is full again');
}

// ---- 3. the day's ceiling: videos + spins + daily gifts, every one taken
{
  const top = SP.SPIN.tierX[SP.SPIN.tierX.length - 1];
  let coinEV = 0; for (const s of SP.TABLE) if (s.kind === 'coins') coinEV += (s.w / 100) * Math.round((s.n * top) / 5) * 5;
  const B = M.dayBudget(coinEV * SP.hitRate(), SP.SPIN.adPerDay + SP.SPIN.playMax + SP.SPIN.cheerMax);
  ok(B.ok, `the day's most from videos, spins and daily gifts: ${B.total} (ceiling ${M.DAY.ceiling}: ${Object.entries(B.parts).map(([k, v]) => k + ' ' + v).join(', ')})`);
  const days = {}; for (const [k, P] of Object.entries(PERSONAS)) { const L = []; for (let i = 0; i < 40; i++) L.push(life(P, 900 + i * 31, 30).dayMax); L.sort((a, b) => a - b); days[k] = [L[20], L[39]]; }
  ok(Object.values(days).every(([m]) => m <= M.DAY.ceiling), 'in the town, the best day of the middle player of every kind stays under it: ' + Object.entries(days).map(([k, [m, x]]) => `${k} ${m} (most ${x})`).join(', '));
}

// ---- 4. the purse along the way
{
  const P10 = from60(10), AT = [5, 10, 12, 20, 30, P10, LEVELS.length], all = purse({ all: true, at: AT }), none = purse({ all: false, at: AT }), // (P10: four levels into world 2, where level 10 stood on the 60-level road)
    chick = Math.min(...E.CHICK_IDS.map((id) => E.CHICK_PRICES[id]));
  console.log('     purse after level ' + Object.keys(all).join(' / ') + ': every free thing ' + Object.values(all).join(' / ') + '; no videos ' + Object.values(none).join(' / '));
  const at = M.TARGETS.purseAt, p = all[at], w = worldOfId(at); // the world he is in at that level (0.8.23: level 20, it was 12: chicks cost twice as much)
  // 2026-12-05 (mykee 00:57 "make it scarce"; the world toll): it was "about one chick" at level 20. Past two world tolls,
  // play and every free thing reach a cheap thing to own, never the chicks
  const skin = Math.min(...Object.values(E.SKINS).filter((x) => x.price > 0).map((x) => x.price));
  ok(p >= skin && p < chick, `through level ${at} with every free thing taken: ${p} coins, past the cheapest egg (${skin}), short of a chick (${chick})`);
  const S = { stars: Object.fromEntries(LEVELS.slice(0, at).map((L) => [L.id, 2])), wallet: E.defaultWallet(), gates: {}, skipped: {} }, stars = 2 * at;
  const two = M.gateBuy(w + 2, { stars, perEnv: PER_ENV, coins: p, open: (j) => envOpen(S, j), bossPassed: () => false });
  ok(!two.ok && two.why === 'order', `and the purse cannot open world ${w + 3} (two ahead): refused by the order rule`);
  // 1,450 (it was 1,500): since 0.8.23 the Spin's stage 1 (levels 4 to 12) holds small coins only, no 2nd or 3rd coin row
  // (the accepted rules' section 4, mykee 16:41: "daily at least for the small powers and the small coins"), so the
  // first ten levels pay about 2% less from the Spin. Still four boosters' worth at level 10 before world 2's toll
  // (2026-12-05); past it, still more than the dearest booster
  const dear = Math.max(...Object.values(E.BOOSTERS).map((b) => b.price)), none0 = purse({ all: false, toll: false, at: AT });
  ok(none0[P10] >= 1450 && none[P10] >= dear, `four levels into world 2, play is not stingy without videos: ${none0[P10]} coins at level ${P10} before world 2's toll, ${none[P10]} after it (a booster is 300 to ${dear})`);
}

// ---- 5. owning everything: the simulator's targets
{
  const O = owning({ n: 60, days: 90, seed: 1 });
  console.log(`     catalogue ${CATALOGUE} coins; all owned on day (earliest life), owned on day 30: ` + Object.entries(O).map(([k, v]) => `${k} ${v.first > 90 ? '>90' : v.first} ${Math.round(v.at30 * 100)}%`).join(', '));
  ok(Object.values(O).every((v) => v.first >= M.TARGETS.ownAllDay), `no kind of player owns the whole coin catalogue before day ${M.TARGETS.ownAllDay}`);
  // 2026-11-26, the owner's choice: side quests pay 40 on a first win and the middle player may own "about 41%" on day 30
  // (it was 40%). Measured as the mean of three seeds of 40 lives: one seed alone swings between 39.8 and 42.1 with the
  // same table, so a single run passed or failed by luck; half a point of that noise is allowed on the mean.
  const C3 = [1, 2, 3].map((seed) => owning({ n: 40, days: 30, seed, only: 'commuter' }).commuter.at30), cm = C3.reduce((x, y) => x + y, 0) / C3.length;
  ok(cm <= M.TARGETS.commuterDay30 + 0.005, `the middle player (commuter) owns ${(cm * 100).toFixed(1)}% of it on day 30, mean of three seeds (target about ${Math.round(M.TARGETS.commuterDay30 * 100)}%)`);
}

// ---- 6. what stays as it was
{
  const T = town({ n: 15, days: 30, seed: 4 }), broke = Object.entries(T).flatMap(([k, r]) => r.bad.map((b) => k + ': ' + b));
  ok(!broke.length, 'the town under the new rules breaks no rule (no video offline, no gate out of order)' + (broke.length ? ': ' + broke.slice(0, 2).join('; ') : ''));
  const rich = E.addCoins(E.defaultWallet(), 99999);
  ok(E.buyHenSkin(rich, 'golden') === null && E.HEN_SKINS.golden.premium, 'money only: the Golden Hen (with Unlock Everything; no videos and every level open come only with it too)');
  ok(E.SKINS.golden.price > 0 && Object.keys(E.PREMIUM_CHICKS).every((id) => E.CHICK_PRICES[id] > 0), 'coin-buyable, as before: the golden egg and the three premium chicks (they are part of the coin catalogue)');
  ok(HARD_IDS.length > 0 && START[START.length - 1] === LEVELS.length && START.length === 11, 'every world is whole (the gate rules read each world\'s start, never a fixed count a world)');
}
// ---- 7. side quests (0.8.17, src/side.js): the Mint's sideQuest row, paid once in full, then a little; their stars count
{
  const Q = F.sideQuest, s = {}, key = SQ.SIDE[0].key, one = E.levelCoins({ stars: 2, saved: 2, eggs: 3 }).total + M.onlineBonus(E.levelCoins({ stars: 2, saved: 2, eggs: 3 }).total);
  const a = SQ.sideWin(s, key, 2), b = SQ.sideWin(s, key, 3), c = SQ.sideWin(s, key, 1);
  ok(a.coins === Q.first && a.fresh && b.coins === Q.replay && c.coins === Q.replay && SQ.sideStars(s, key) === 3, `a side quest pays ${Q.first} on its first win, ${Q.replay} on every later one; its best stars are kept (${SQ.sideStars(s, key)})`);
  ok(Q.first <= 3 * one && Q.replay * 2 < Q.first, `its first win is ${(Q.first / one).toFixed(1)} normal first clears (${one} online, two stars; three would be ${3 * one}: the commuter target leaves room for ${Q.first})`);
  ok(/const bestTotal = \(\) => LEVELS\.reduce\([^\n]*\+ SQ\.sideTotal\(save\)/.test(MAIN) && /SQ\.sideWin\(save/.test(MAIN) && /LEVELS\.length \* 3 \+ SQ\.SIDE_MAX/.test(MAIN), 'main.js: the map\'s star total (gates, chests, the header\'s maximum) counts the bonus stars; a side-quest win pays through side.js');
  const W = []; for (let i = 0; i < 24; i++) W.push(life(PERSONAS.commuter, 500 + i * 13, 30).sideWins);
  ok(W.filter((n) => n > 0).length >= 6, `the simulator plays them: ${W.filter((n) => n > 0).length} of 24 commuters won a side quest by day 30 (${W.reduce((x, y) => x + y, 0)} wins), so the day-30 target above includes their coins`);
}
// ---- 8. the lean purse (0.8.21 spend821): the Mint's spending targets, by design and the same for everyone
{
  const T = M.TARGETS, C = crowd({ n: 2000, days: 30, seed: 1 }), cs = C.all['spent of earned %'] / 100;
  ok(cs >= T.crowdSpend, `the crowd spends ${(cs * 100).toFixed(1)}% of what it earns, a player's mean (target ${T.crowdSpend * 100}%; ${(C.spend.sinkAll * 100).toFixed(1)}% of all its coins)`);
  const lean = (W) => W.every((w) => !w.n || !w.dear || w.purse < w.dear);
  ok(lean(C.spend.weeks), 'the crowd\'s median purse each week stays under the dearest thing still unowned: ' + C.spend.weeks.map((w) => `${w.purse} < ${w.dear}`).join(', '));
  const st = C.all['tries stuck, no help %'];
  ok(+st.toFixed(1) <= T.stuckMax, `no one starves: tries stuck with no help ${st.toFixed(2)}% (at most ${T.stuckMax}%, as in 0.8.20)`);
  const K = town({ n: 100, days: 30, seed: 1 }), held = Object.entries(K).filter(([, r]) => r.d7 >= 50), free = Object.entries(K).filter(([, r]) => r.d7 < 50);
  ok(held.every(([, r]) => r.sink7 >= T.kindSpend), 'every kind that mostly stays spends at least 60% (past the first week): ' + held.map(([k, r]) => `${k} ${Math.round(r.sink7 * 100)}%`).join(', ') + (free.length ? ' | most leave in week one, not held: ' + free.map(([k, r]) => `${k} ${Math.round(r.sink7 * 100)}% (${r.d7}% on day 7)`).join(', ') : ''));
  const bad8 = held.filter(([, r]) => !lean(r.weeks)).map(([k, r]) => k + ' ' + r.weeks.map((w) => `${w.purse}/${w.dear}`).join(' '));
  ok(!bad8.length, 'and each of them ends every week with a median purse under the dearest thing he does not own' + (bad8.length ? ': ' + bad8.join('; ') : ''));
}
// ---- 9. the shop, priced in wins (0.8.23, mykee 2026-12-03: "everything in the shop you made it way cheaper ... we
// need a robust coin engine, the shop engine"): every price sits in its kind's band of typical wins, so the shop and
// what a win pays cannot drift apart by accident; a change to either must be made on purpose, here and in mint.js SHOP
{
  const W = M.typicalWin(), S = M.SHOP, inBand = (k, list) => list.filter(([, p]) => !(p / W >= S.wins[k][0] && p / W <= S.wins[k][1])).map(([id, p]) => `${id} ${p} (${(p / W).toFixed(1)} wins)`);
  ok(W === S.winAt, `the typical win (three eggs, three stars, first try, online) pays ${W}, the number the prices were set at (${S.winAt})`);
  const prem = Object.keys(E.PREMIUM_CHICKS);
  const sets = { booster: Object.values(E.BOOSTERS).map((b) => [b.id, b.price]), charge: [[E.CHARGE_ITEM.id, E.CHARGE_ITEM.price]], item: Object.values(E.ITEMS).filter((i) => i.price > 0).map((i) => [i.id, i.price]),
    look: Object.values(E.SKINS).filter((x) => x.price > 0).map((x) => [x.id, x.price]), hen: Object.values(E.HEN_SKINS).filter((x) => x.price > 0 && !x.premium).map((x) => [x.id, x.price]),
    chick: Object.entries(E.CHICK_PRICES).filter(([id]) => !prem.includes(id)), premiumChick: Object.entries(E.PREMIUM_CHICKS) };
  for (const [k, list] of Object.entries(sets)) { const out = inBand(k, list); ok(list.length > 0 && !out.length, `${k}: ${list.length} prices, ${Math.min(...list.map((q) => q[1]))} to ${Math.max(...list.map((q) => q[1]))} coins = ${S.wins[k][0]} to ${S.wins[k][1]} typical wins` + (out.length ? ' | outside: ' + out.join(', ') : '')); }
  ok(E.BOOSTERS.stone.price === 300 && E.SKINS.speckled.price === 1500 && E.HEN_SKINS.farmer.price === 2000 && E.CHICK_PRICES.freeze === 4000 && E.IAP.coins_250.coins === 5000, 'the first of each shelf: a booster 300, an egg look 1,500, a hen 2,000, a chick 4,000; the smallest coin pack 5,000 (2026-12-09, mykee 11:15: $0.99 buys more than one look)');
  ok(E.HEN_SKINS.farmer.price / W >= 12, `the first hen is ${(E.HEN_SKINS.farmer.price / W).toFixed(1)} perfect wins away (it was 4.9: a hen after five levels)`);
  ok(M.shopPrice('hen', 800) === 2000 && M.shopPrice('hen', 0) === 0, 'a price is its base x the raise of its kind, in steps of 50; a free thing stays free');
  ok(Object.values(M.SHOP.x).every((x) => x >= 1), 'no kind was made cheaper');
}
// ---- 10. the world toll (2026-12-05, mykee 00:57: "make it scarce. Users need to come to store to buy things and spend or
// atleast watch ads"): one number per world, from the table's own model (tools/toll-table.mjs), the same for everyone
{
  const T = tollTable(), W = M.typicalWin();
  ok(JSON.stringify(T) === JSON.stringify(M.TOLL.wins), `the toll table is the model's (node tools/toll-table.mjs --write): ${M.TOLL.wins.join(' / ')} typical wins` + (JSON.stringify(T) !== JSON.stringify(M.TOLL.wins) ? ' | the model says ' + T.join(' / ') : ''));
  // 2026-12-13 (the 111-level road): a world's play counted as a ten-level world's (its coins a level x 10), and never
  // below the toll before it (tools/toll-table.mjs): about 60% of that, or the toll before it where that is higher
  const rows = M.TOLL.wins.map((w, k) => ({ k: k + 1, toll: M.tollPrice(k + 1), play: Math.round((worldPlay(k).total * 10) / sizeOf(k)) }));
  ok(rows.every((r, i) => Math.abs(r.toll / r.play - M.TOLL.share) <= 0.04 || (i > 0 && r.toll === rows[i - 1].toll && r.toll / r.play > M.TOLL.share)), `each toll is about ${M.TOLL.share * 100}% of what a typical player earns in ten levels of the world before it, or the toll before it: ` + rows.map((r) => `world ${r.k + 1} ${r.toll} of ${r.play}`).join(', '));
  ok(M.tollPrice(0) === 0 && M.tollPrice(START.length - 1) === 0 && rows.every((r, i) => i === 0 || r.toll >= rows[i - 1].toll) && M.TOLL.wins.length === START.length - 2, 'no toll in front of world 1 or past the last; it never falls along the road');
  ok(rows.every((r) => r.toll % M.TOLL.step === 0 && Math.abs(r.toll - M.TOLL.wins[r.k - 1] * W) <= M.TOLL.step / 2), 'in wins, in steps of 50: if a win\'s coins change, the tolls move with them');
  const open = (set) => (j) => set.includes(j), boss = (set) => (j) => set.includes(j), base = { stars: 99, need: 10, perEnv: PER_ENV, open: open([0, 1]), bossPassed: boss([0, 1]) };
  const B = M.worldBuy(2, { ...base, coins: 0 }), B2 = M.worldBuy(2, { ...base, coins: M.tollPrice(2) }), B3 = M.worldBuy(2, { ...base, coins: 0, tollPaid: true });
  ok(!B.ok && B.price === M.tollPrice(2) && B.quote === 0 && B2.ok && B3.ok && B3.price === 0, `stars there, the toll still asked (${M.tollPrice(2)}): short, refused (the Get more sheet); paid once, nothing more`);
  const B4 = M.worldBuy(2, { ...base, stars: 4, need: 30, coins: 1e6 }), B5 = M.worldBuy(3, { ...base, coins: 1e6 });
  ok(B4.ok && B4.price === M.tollPrice(2) + M.gateQuote(START[2], 4, 30) && B5.why === 'order', 'short of stars too: the toll and the one quote together; never a world out of order');
  const S = { stars: {}, wallet: E.defaultWallet(), gates: {}, skipped: {}, gateNeed: {} }; for (const L of LEVELS.slice(0, START[1])) S.stars[L.id] = 3;
  ok(!envOpen(S, 1) && envOpen({ ...S, tolls: { 1: 1 } }, 1) && envOpen({ ...S, wallet: { ...S.wallet, noAds: true } }, 1), 'the simulator: a world with its stars but no toll stays shut; its toll paid it opens; Unlock Everything ($2.99) opens it with no toll');
  ok(/const allOpen = \(\) => [^\n]*save\.wallet && save\.wallet\.noAds/.test(MAIN) && /function envOpen\(k\) \{\n  if \(allOpen\(\)\) return true;/.test(MAIN) && /\|\| !tollPaid\(j\)\) return false;/.test(MAIN), 'main.js: the toll is asked in envOpen, after Unlock Everything (allOpen) has opened everything');
  ok(/if \(!s \|\| !s\.tollV\) tollMigrate\(\);/.test(MAIN) && /tolls: \{\}, tollV: 1/.test(MAIN), 'main.js: an old save keeps every world it had open (once, on load); a new save starts with no toll paid');
  ok(!/coins|wallet|heat|pacer|purse/.test(String(M.tollPrice)), 'the toll reads no purse, heat or purchase: one number per world');
}
// ---- 11. the retry stake (2026-12-05, mykee 2026-12-04 17:07: "retry should also spend some coins"): the first try of a
// level in a day and its first retry free, then a third, two thirds, one win of that level's pay; a win gives it back
{
  const p = M.levelPay(), ph = M.levelPay(true), day = '2026-12-05';
  ok(p === M.typicalWin() && ph > p, `a level's win pay is the typical win (${p}); a hard level's more (${ph})`);
  const st = [0, 1, 2, 3, 4, 9].map((n) => M.stakeAt(n, p)), sh = [2, 3, 4].map((n) => M.stakeAt(n, ph));
  ok(st[0] === 0 && st[1] === 0 && st[2] > 0 && st[2] < st[3] && st[3] < st[4] && st[4] === st[5] && st[4] <= p + M.STAKE.step && st.every((x) => x % M.STAKE.step === 0), `the stakes climb and hold: free, free, ${st.slice(2, 5).join(', ')} (a hard level ${sh.join(', ')}), never more than one win`);
  let m = {}; m = M.tryTake(m, day, 12); m = M.tryTake(m, day, 12); m = M.tryTake(m, day, 7);
  ok(M.triesToday(m, day, 12) === 2 && M.triesToday(m, day, 7) === 1 && M.triesToday(m, '2026-12-06', 12) === 0, 'tries are counted per level and per calendar day: a new day starts free');
  ok(M.triesToday(M.tryWon(m, day, 12), day, 12) === 0 && M.triesToday(M.tryWon(m, day, 12), day, 7) === 1, 'a win of the level starts its count again (the next loss is free again), only for that level');
  ok(!/coins|wallet|heat|pacer|purse|video|premium/.test(String(M.stakeAt) + String(M.triesToday)), 'the stake reads the level and the count only: never a purse, a purchase or a video');
  const SG = MAIN.slice(MAIN.indexOf('function stakeGo('), MAIN.indexOf('function stakeBtn('));
  ok(/S\.way === 'video'[^\n]*rewarded\('retry'\)[^\n]*helpUse\(/.test(SG) && /S\.way === 'easy'[^\n]*save\.mode = 'easy'/.test(SG) && /function stakeNow\(\) \{[^]*?const vid = helpOk\(\) && \(ads\.videoOk \|\| ads\.premium\);[^]*?\? 'coins' : vid \? 'video' : 'easy', vid: save\.wallet\.coins >= n && vid \}/.test(MAIN) && /if \(video && S && S\.vid\) S = \{ \.\.\.S, way: 'video' \}/.test(SG) && /ui\.button\('retry:vid'/.test(MAIN), 'main.js: short of coins, one chosen video inside the day\'s free help; with none left, Easy (free): never a dead end; with the coins there, the video is still a choice beside RETRY (2026-12-05 review)');
  { const OF = MAIN.slice(MAIN.indexOf('function onFail('), MAIN.indexOf('function onFail(') + 1500); ok(!/tryTake/.test(SG) && !/MINT\.tryTake/.test(MAIN.replace(/function onFail\([^]*$/, '')) && /save\.mode !== 'easy'\) save\.mint = MINT\.tryTake\(save\.mint, today\(\), G\.level\.id\)/.test(OF), 'main.js: the stake counts LOSSES of the level today (onFail), never starts: a quit is not a loss (2026-12-05 review)'); }
  ok(/case 'retry': \{\n(?:[^\n]*\n){1,2}[^\n]*stakeGo\(/.test(MAIN) && /const mode0 = save\.mode;[^\n]*\n[^\n]*stakeGo\(/.test(MAIN) && /stakeBtn\('go', 'PLAY'/.test(MAIN) && /stakeBtn\('restart', ''/.test(MAIN) && /stakeBtn\('retry', 'RETRY'/.test(MAIN), 'main.js: every road around it pays it (RETRY, the level card\'s PLAY, the pause page\'s restart), each showing it');
  ok(/G\.result\.comeback = SP0\.n; G\.result\.coins \+= SP0\.n;/.test(MAIN) && /MINT\.tryWon\(save\.mint, today\(\), G\.level\.id\)/.test(MAIN) && /a = Math\.max\(0, \(r\.coins \|\| 0\) - \(r\.comeback \|\| 0\)\)/.test(MAIN), 'main.js: a win right after a paid try gives the stake back (Comeback), never doubled by a video');
}
// ---- 12. the coin Rewind, priced like the shop (2026-12-05): in wins, climbing, never under the Rewind booster
{
  const R = [0, 1, 2, 7].map((n) => M.rewindCoins(n)), W = M.typicalWin();
  ok(R[0] > E.BOOSTERS.rewind.price && R[0] < R[1] && R[1] < R[2] && R[2] === R[3] && R.every((x) => x % M.REWIND.step === 0), `the coin Rewind ${R.slice(0, 3).join(' / ')} (was 300 / 600 / 1000): the first above the Rewind booster in the shop (${E.BOOSTERS.rewind.price}), then it climbs and holds`);
  ok(R.slice(0, 3).every((x, i) => Math.abs(x - M.REWIND.wins[i] * W) <= M.REWIND.step / 2), 'in wins: if a win\'s coins change, the Rewind moves with them');
  ok(/export const rewindPrice = \(n\) => MINT\.rewindCoins\(n\);/.test(readFileSync(new URL('../src/director.js', import.meta.url), 'utf8')), 'director.js reads it from the Mint (no number of its own)');
}
console.log(bad ? `\n${bad} FAILED` : '\nall mint checks passed');
process.exit(bad ? 1 : 0);
