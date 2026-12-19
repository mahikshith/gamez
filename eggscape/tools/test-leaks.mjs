// The coin leaks (2026-12-04, the coin review's Part B and C, the accepted draft's section 7, 7.1 to 7.3): every rule closed here is
// a check. node tools/test-leaks.mjs
// mykee (17:03 to 17:10): players must never pile up coins from ads, daily rewards or anything; videos help but never buy
// the shop; free gifts must not replace the shop; every level is still finishable from play alone.
import { readFileSync } from 'node:fs';
import * as M from '../src/engine/mint.js';
import * as E from '../src/economy.js';
import * as SP from '../src/spin.js';
import * as WT from '../src/waiting.js';
import { Sim, DT } from '../src/sim/sim.js';
import { LEVELS } from '../src/data/levels.js';
import * as PAC from '../src/engine/pacer.js';
import { neverShops, purse, PROOF, TOLL_TARGETS } from './sim-players.mjs';
import * as ROAD from '../src/road.js'; import { from60 } from '../src/road.js'; // 2026-12-12: the uneven road
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const MAIN = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const fnBody = (name) => { const i = MAIN.indexOf(name); if (i < 0) return ''; const j = MAIN.indexOf('\n    case ', i + 10), k = MAIN.indexOf('\n}\n', i); return MAIN.slice(i, Math.min(j > 0 ? j : Infinity, k > 0 ? k : Infinity)); };
const F = M.FAUCETS, day = '2026-12-04';

// ---- A1. replays: only the first FAUCETS.replay.perDay of a day pay their share; later ones pay nothing
{
  let m = null;
  for (let i = 0; i < F.replay.perDay; i++) { ok(M.replayPays(m, day), `replay ${i + 1} of the day pays its share`); m = M.replayTake(m, day); }
  ok(!M.replayPays(m, day) && M.replayPays(m, '2026-12-05'), `the ${F.replay.perDay + 1}th replay pays no coins; the next day they pay again`);
  ok(F.replay.perDay === 5, 'five paid replays a day (the review\'s C4)');
  ok(/rpOff = replay && !MINT\.replayPays\(save\.mint, today\(\)\)/.test(MAIN) && /\(rpOff \? 0 : E\.levelCoins\(/.test(MAIN) && /if \(G\.result\.replay && !G\.result\.rpOff\) save\.mint = MINT\.replayTake\(/.test(MAIN) /* 2026-12-12: a trail level is a road level now: its replay is a replay (the old trail's own count, trRp, is gone) */, 'main.js: a replay past the day\'s paid ones is computed at 0 coins, and a paid one is counted');
  ok(/const coinH = G\.li === -3 \|\| \(!\(r\.coins > 0\) && !r\.dbl\) \? 0/.test(MAIN) && /dblOk = G\.result\.coins > 0 &&/.test(MAIN), 'the win page says nothing false: no coin row and no Double when the win paid nothing');
}
// ---- A2. a Double kept for later counts in the win-video pot when claimed; the waiting list's cap is the Mint's ceiling
{
  ok(WT.WAIT.dayCap === M.DAY.ceiling, `the waiting rewards' day cap is the Mint's ceiling (${WT.WAIT.dayCap}, was 3000)`);
  const W = fnBody('async function waitClaim(');
  ok(/MINT\.(freePay|videoPay)\(save\.mint, today\(\), r\.item\.n\)/.test(W) && /startsWith\('double:'\)\) save\.mint = MINT\.winVideoTake\(/.test(W), 'main.js waitClaim: every waiting coin reward is paid through the Mint, a Double into the win-video pot');
  ok(/const waitFull = \(it\) =>[^\n]*MINT\.(dayLeft|videoLeft)\([^\n]*!MINT\.winVideoOk\(save\.mint, today\(\), it\.n\)/.test(MAIN), 'a waiting Double that does not fit today\'s pot (or the ceiling) keeps waiting');
}
// ---- A3. the day's ceiling is a limit in code: videos, spins and daily gifts pay nothing past it
{
  let m = null, paid = 0;
  for (let i = 0; i < 40; i++) { const r = M.freePay(m, day, 100); m = r.mint; paid += r.n; }
  ok(paid === M.DAY.ceiling && M.dayLeft(m, day) === 0 && M.freePay(m, day, 50).n === 0 && M.dayLeft(m, '2026-12-05') === M.DAY.ceiling, `forty 100-coin gifts in a day pay ${paid}, the ceiling; the next pays 0; tomorrow is a new day`);
  ok(M.dayOf({ day, wv: 120 }, day).wv === 120 && M.winVideoTake({ day, wv: 0, fx: 300, rp: 2 }, day, 50).fx === 300, 'an old save keeps its pot; taking from the pot keeps the other counts');
  // a pull with no room left pays no coins, ever (a coin prize is a booster instead)
  const S = { unlocked: 30, stars: {}, wallet: { ...E.defaultWallet(), coins: 0 }, spin: null };
  for (let id = 1; id < 30; id++) S.stars[id] = 3;
  let coins = 0, conv = 0, pulls = 0, seed = 7; const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 400; i++) { const st = SP.state(S); st.bank = 1; const c0 = S.wallet.coins, r = SP.spin(S, 'free', day, rand, { room: 0 }); if (!r) break; pulls++; coins += S.wallet.coins - c0; if (r.prize && r.prize.instead === 'ceiling') conv++; S.wallet.owned = {}; }
  ok(pulls === 400 && coins === 0 && conv > 0, `${pulls} pulls with the day's coins all paid: 0 coins, ${conv} coin prizes turned into a booster`);
  const S2 = { unlocked: 30, stars: S.stars, wallet: { ...E.defaultWallet(), coins: 0 }, spin: null }; let c2 = 0, told = true;
  for (let i = 0; i < 400; i++) { const st = SP.state(S2); st.bank = 1; const c0 = S2.wallet.coins, r = SP.spin(S2, 'free', day, rand, { room: 30 }); if (!r) break; c2 = Math.max(c2, S2.wallet.coins - c0); if (!r.miss && r.coins !== S2.wallet.coins - c0) told = false; }
  ok(c2 <= 30 && told, `with 30 coins of room no pull pays more than 30 (most: ${c2}), and each pull says what it paid`);
  const src = ['case \'ad:coins\'', 'case \'bonus\'', 'case \'double\'', 'case \'home:chest\'', "n.kind === 'welcome'"].map((k) => [k, fnBody(k)]);
  ok(src.every(([, b]) => /MINT\.(freePay|videoPay|shopVideoPay)\(/.test(b)), 'main.js: the free-coins video, the Bonus chest, Double, the daily chest and the welcome gift are paid through the Mint\'s ceiling' + src.filter(([, b]) => !/MINT\.(freePay|videoPay)\(/.test(b)).map(([k]) => ' | missing: ' + k).join(''));
  ok(/SP\.spin\(save, how, day, Math\.random, \{ (?:\.\.\.spinLuck\(\), )?wardWho, room: how === 'ad' \? MINT\.videoLeft\(save\.mint, day\) : MINT\.dayLeft\(save\.mint, day\) \}\)/.test(MAIN) && /if \(res\.coins > 0\) save\.mint = \(how === 'ad' \? MINT\.videoPay : MINT\.freePay\)\(/.test(MAIN), 'main.js: a pull gets the day\'s room and its coins are counted'); // (2026-12-13: plus the player\'s luck, spin.js luck: never money)
  ok(/const adCoins = \(\) => Math\.min\(E\.freeCoinsNext\(save\.adDay, today\(\)\), MINT\.(dayLeft|videoLeft|shopVideoLeft)\(/.test(MAIN), 'the free-coins video never offers more than the day\'s room');
  { // 2026-12-15 (mykee: the shop's video paying 30 "too low"): it pays at least FAUCETS.freeCoins.min past the video budget, never past the day's ceiling
    const d = '2026-12-15', spent = { day: d, play: 0, vc: 999, fx: 0 }, full = { day: d, play: 0, vc: 0, fx: 1e9 };
    ok(M.videoLeft(spent, d) === 0 && M.shopVideoLeft(spent, d) === Math.min(M.FAUCETS.freeCoins.min, M.dayLeft(spent, d)) && M.shopVideoLeft(full, d) === 0, `the shop's video: ${M.shopVideoLeft(spent, d)} once the budget is spent, 0 at the day's ceiling`);
  }
}
// ---- A4. a star chest's egg skin already owned pays the gift share, like any gift into a full stack
{
  const at = 1, ch = E.chestFor(999, at), sk = ch.reward.skin, w0 = { ...E.defaultWallet(), skins: ['classic', sk], chests: at };
  const w = E.openChest(w0, ch), want = ch.reward.coins + Math.round((E.SKINS[sk].price * F.giftFull.share) / 5) * 5;
  ok(F.starChest.ownedSkin === F.giftFull.share && w.coins === want, `the ${sk} egg already owned pays ${w.coins - ch.reward.coins} (a quarter of ${E.SKINS[sk].price}; it paid ${E.SKINS[sk].price / 2})`);
  const fresh = E.openChest({ ...E.defaultWallet(), chests: at }, ch);
  ok(fresh.skins.includes(sk) && fresh.coins === ch.reward.coins, 'a skin not owned is given, with only the chest\'s own coins');
}
// ---- A5. Today's Deal never sells past half the list price (the finding was checked: it never did; this holds it)
{
  let worst = 0, what = '';
  const list = (w, key) => { const [k, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)]; return k === 'kit' ? E.KITS[id].parts.reduce((a, b) => a + E.BOOSTERS[b].price, 0) : k === 'set' ? E.HEN_SKINS[E.SETS[id].hen].price + E.SKINS[E.SETS[id].egg].price : k === 'skin' ? E.SKINS[id].price : E.HEN_SKINS[id].price; };
  const w = E.defaultWallet();
  for (const key of E.dealPool(w)) { const [k, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)]; const was = k === 'kit' ? E.kitPrice(id) : k === 'set' ? E.setPrice(w, id) : k === 'skin' ? E.SKINS[id].price : E.HEN_SKINS[id].price, off = 1 - E.dealPrice(was) / list(w, key); if (off > worst) { worst = off; what = key; } }
  ok(worst <= M.SALE.maxOff, `the deepest Today's Deal is ${(worst * 100).toFixed(1)}% off the list price (${what}), never past ${M.SALE.maxOff * 100}%`);
  ok(/if \(!D \|\| item\.ticket\) return item;/.test(readFileSync(new URL('../src/ui/store.js', import.meta.url), 'utf8')), 'a half-price ticket and the deal never stack (the shop shows the ticket\'s price alone)');
}
// ---- B6. one daily allowance of free help across every free source; past it the shop and coins, RETRY stays free
{
  const H = M.HELP;
  ok(H.perDay === 3 && H.newPerDay === 5 && H.newStages.join() === 'new,learning', 'free help: 3 a day, 5 while the Brain\'s stage is new or learning');
  let m = null; for (let i = 0; i < 3; i++) m = M.helpTake(m, day);
  ok(M.helpLeft(m, day, 'regular') === 0 && M.helpLeft(m, day, 'new') === 2 && M.helpLeft(m, '2026-12-05', 'regular') === 3, 'three helps used: none left today (two more for a new player); tomorrow three again');
  const sites = [
    ['the level card\'s video booster', /const adOn = showBoost && !G\.adBoost && !G\.golden && helpOk\(\)/, /helpUse\('card booster'\)/],
    ['the pause page\'s Help', /if \(!helpOk\(\)\) \{ \/\/ 2026-12-04: past the day's free help, Help is the booster for its shop price/, /helpUse\('pause help'\)/],
    ['the fail card\'s free or video booster', /function fitHelp\(H\) \{\n  if \(!H \|\| helpOk\(\)/, /helpUse\('video booster'\)/],
    ['the free chick try', /'trialChick'\]\.includes\(H\.kind\)\) return H;/, /helpUse\('chick try'\)/],
    ['the video ally', /const allyGone = \(\) => [^\n]*!helpOk\(\)/, /helpUse\('ally'\)/],
    ['the no-video Rewind of an Unlock Everything owner (2026-12-08, mykee: the VIDEO Rewind is open in every level, outside the allowance)', /if \(!free && ads\.premium && !helpOk\(\)\) break;/, /else if \(ok && ads\.premium\) helpUse\('rewind'\)/],
    ['"Keep trying"', /if \(!id \|\| !helpOk\(\) \|\| !ENG\.pacer\.retryGift/, /helpUse\('keep trying'\)/],
    ['the cheer-up spin', /const cheer = helpOk\(\) && SP\.noteLoss\(/, /helpUse\('cheer-up spin'\)/],
  ];
  for (const [what, gate, use] of sites) ok(gate.test(MAIN) && use.test(MAIN), `main.js: ${what} is inside the day's free help (asked, then counted)`);
  ok(/G\.failHelp = fitHelp\(G\.failHelp\)/.test(MAIN) && /kind: 'buyBoost', id: H\.id/.test(MAIN), 'past the allowance the fail card offers the booster for its shop price (no dead end)');
  { const R = fnBody("case 'retry':"); ok(R.length > 200 && !/helpOk\(\)/.test(R) && /startLevel\(G\.li, \{ direct: true, \.\.\.po/.test(R), 'RETRY itself never asks the allowance (a player with no coins and no connection can always retry)'); }
  ok(/const helpOk = \(\) => MINT\.helpLeft\(save\.mint, today\(\), BR\.model\(save, \{ now: Date\.now\(\) \}\)\.stage\) > 0;/.test(MAIN), 'the allowance reads the Brain\'s stage only (never coins, purchases or videos)');
  // the video coin budget (draft 7.3): videos pay at most `share` of the day's play coins (at least `floor`), under the ceiling
  let v = null; const p0 = M.videoPay(v, day, 500);
  ok(p0.n === M.FAUCETS.videoBudget.floor, `a day with no play: a video pays at most ${p0.n} coins`);
  v = M.playTake(null, day, 6000);
  const VB = Math.round(6000 * M.FAUCETS.videoBudget.share), ask = Math.ceil(VB * 0.75), p1 = M.videoPay(v, day, ask), p2 = M.videoPay(p1.mint, day, ask);
  ok(VB > M.FAUCETS.videoBudget.floor && p1.n === ask && p2.n === VB - ask && M.videoLeft(p2.mint, day) === 0 && p2.mint.fx === VB, `6,000 play coins: videos pay ${VB} in all, counted under the ceiling too`);
  ok(/MINT\.playTake\(/.test(MAIN), 'main.js: a win\'s coins raise the video budget');
}
// ---- B7. the video skip: after three losses in a row on the level, once a day; coins and a ticket as before
{
  const SK = await import('../src/skip.js');
  ok(!M.videoSkipOk(null, day, 2) && M.videoSkipOk(null, day, 3) && !M.videoSkipOk(M.videoSkipTake(null, day), day, 5) && M.videoSkipOk(M.videoSkipTake(null, day), '2026-12-05', 3), 'a video skip: from the third loss in a row, once a day');
  const s = { unlocked: 7, stars: { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3 }, skipped: {} }, lv = { id: 7, count: 60, journey: true, coaching: false, won: false };
  ok(JSON.stringify(SK.skipWays(s, lv, { adOk: false })) === '["coins"]' && JSON.stringify(SK.skipWays(s, lv, { adOk: false, tickets: 1 })) === '["ticket","coins"]' && JSON.stringify(SK.skipWays(s, lv, { adOk: true }))=== '["ad","coins"]', 'no video skip yet: coins (or a ticket owned); the video once three losses are in');
  ok(/adOk: MINT\.videoSkipOk\(save\.mint, today\(\), ENG\.pacer\.losses\(save, G\.level\.id\)\)/.test(MAIN) && /if \(way === 'ad'\) save\.mint = MINT\.videoSkipTake\(/.test(MAIN), 'main.js: the skip asks the Mint, and a video skip is counted');
}
// ---- B8. free help is for the next try: every free booster is lent (save.lent), never put in the bag
{
  ok(JSON.stringify(E.lendNext(['stone', 'stone', 'nope'], 'nest')) === '["stone","nest"]' && E.lendNext(['a', 'stone', 'golden', 'time', 'rewind'], 'nest').length === E.LEND_MAX, 'the lent list: real boosters, each once, at most four');
  const w0 = { ...E.defaultWallet(), chests: 1 }, ch = E.chestFor(999, 1), none = (w) => !Object.values(w.owned || {}).some((n) => n > 0);
  ok(none(E.openChest(w0, ch, { lend: true })) && none(E.openBossTreasure(E.defaultWallet(), 10, { lend: true }) || {}) && none(E.openBonusChest(E.defaultWallet(), 7, { lend: true })) && none(E.claimSample(E.defaultWallet(), day, { lend: true })), 'lent: a star chest, a boss treasure, the Bonus chest and the free sample put nothing in the bag');
  const paths = ["E.openChest(save.wallet, ch, { lend: true })", "E.openBossTreasure(save.wallet, T.id, { lend: true })", "E.openBossTreasure(save.wallet, L.id, { lend: true })", "E.openBonusChest(save.wallet, G.level.id, { lend: true })", "E.claimSample(save.wallet, today(), { lend: true })", "PZ.claimPrize(save, { lend: true })", "if (T.kind === 'boost') { lend(T.id);", "lend(r.stamp.booster)", "if (pay.booster) lend(pay.booster)", "lend(b); // (2026-12-04: the booster is lent for the next try)"];
  const miss = paths.filter((p) => !MAIN.includes(p));
  ok(!miss.length, 'main.js: the star chest, both treasures, Bonus chest, sample, Perfect chest, taste, stamp card, Lucky Run and welcome back all lend' + miss.map((p) => ' | missing: ' + p).join(''));
  ok(/const lent = G\.li >= 0 \? lentTake\((G\.level)?\) : \{\};/.test(MAIN) && /po\.boost = \{ \.\.\.lentTake\((LEVELS\[G\.li\])?\), \.\.\.\(po\.boost \|\| \{\}\) \}/.test(MAIN) /* 2026-12-11: lentTake(level) also swaps a Scarecrow for a vault with no villain */, 'main.js: the next road try (PLAY or RETRY) takes every lent booster, and they are gone after it');
  ok(/E\.useBooster\(save\.wallet, res\./.test(MAIN), 'main.js: a cheer-up spin\'s booster is lent too (a paid or daily pull still fills the bag)');
}
// ---- B9. the daily chest's Chick Charge comes about one day in three, from the date alone; the free sample ends
{
  let n = 0, d = new Date(Date.UTC(2026, 0, 1)); const seen = [];
  for (let i = 0; i < 365; i++, d = new Date(d.getTime() + 864e5)) { const k = d.toISOString().slice(0, 10), c = E.dailyChest(k).charges; n += c; seen.push(c === E.dailyChest(k).charges); }
  ok(F.dailyChest.chargeEvery === 3 && n >= 90 && n <= 155 && seen.every(Boolean), `a year of daily chests: ${n} Chick Charges (about one day in three, the same for everyone on a date; it was 1 or 2 every day)`);
  const all = { ...E.defaultWallet(), sampled: E.BOOSTER_ORDER.filter((b) => b !== 'laser') };
  ok(E.BOOSTER_ORDER.filter((b) => b !== 'laser').length === 8 && /* 2026-12-14: the laser cannon booster came later, not a taste */ E.sampleFor(all, day).over && E.claimSample(all, day) === null, 'the free sample ends after the eight first tastes (no daily video booster after)');
  ok(/!\(t\.key === 'free:sample' && S\.over\)/.test(readFileSync(new URL('../src/ui/store.js', import.meta.url), 'utf8')), 'the shop shows no sample tile once it is over');
}
// ---- C10. the never-shops player: his purse before and after, and the draft's proof line (7.3)
{
  const N = neverShops({ perDay: 6, seeds: 60 }), L = N.at[N.at.length - 1];
  console.log(`     never shops, after level ${N.at.join('/')}: plain ${N.at.map((l) => N.after.plain[l]).join('/')} (before ${N.at.map((l) => N.before.plain[l]).join('/')}); every video ${N.at.map((l) => N.after.maxer[l]).join('/')} (before ${N.at.map((l) => N.before.maxer[l]).join('/')})`);
  ok(N.after.maxer[L] < N.before.maxer[L] && N.after.maxer[L] > N.after.plain[L], `videos still help, less: the video maxer holds ${N.after.maxer[L]} at level ${L} (it was ${N.before.maxer[L]}; plain ${N.after.plain[L]})`);
  for (const r of N.skin) ok(r.after.ratio <= PROOF.firstSkin && r.toll.ratio <= PROOF.firstSkin, `first egg skin at ${r.perDay} levels a day: the video maxer is ${r.after.ratio.toFixed(2)}x sooner than the plain player, ${r.toll.ratio.toFixed(2)}x with the world tolls (at most ${PROOF.firstSkin} both; it was ${r.before.ratio.toFixed(2)}x)`);
  // ---- 2026-12-05 THE WORLD TOLL (mykee 00:57: "make it scarce. Users need to come to store to buy things and spend or
  // atleast watch ads"): both never-shops players run the whole road with every rule (the tolls, the stars at each gate);
  // the plain one at three, six and twelve levels a day, without the Daily Vault, and hot (2.4 stars a level asked)
  const G = N.gates, f0 = (x) => Math.round(x).toLocaleString('en-US');
  console.log('     world gate: toll | plain: play coins of the world before, purse after the gate (share), replays | video maxer: purse after (x plain)');
  for (let j = 0; j < G.plain.length; j++) { const p = G.plain[j], m = G.maxer[j]; console.log(`     ${p.end ? 'road end ' : 'world ' + String(p.k + 1).padEnd(3)}: ${String(p.toll).padStart(4)} | ${f0(p.play).padStart(5)} ${f0(p.after).padStart(6)} (${(p.after / p.play).toFixed(2)}) ${p.replays.toFixed(1)} | ${f0(m.after).padStart(6)} (${(m.after / Math.max(1, p.after)).toFixed(2)}x)`); }
  const all = [['plain', G.plain], ['video maxer', G.maxer], ['plain at 3 a day', N.paces.slow], ['plain at 12 a day', N.paces.fast], ['plain, hot (2.4 stars a level)', N.paces.hot], ['plain without the Daily Vault', N.paces.strict]];
  const walled = all.filter(([, R]) => R.some((g) => g.walled > 0)).map(([k]) => k);
  ok(!walled.length && all.every(([, R]) => R.length === ROAD.WORLD_N), 'never a dead end: every never-shops player opens every world gate from play coins alone (' + all.map(([k, R]) => `${k}: ${R.reduce((a, g) => a + g.replays, 0).toFixed(1)} replays for coins, ${R.reduce((a, g) => a + g.starRuns, 0).toFixed(1)} for stars`).join('; ') + ')' + (walled.length ? ' | walled: ' + walled.join(', ') : ''));
  const tolls = G.plain.reduce((a, g) => a + g.toll, 0), endP = G.plain[G.plain.length - 1].after;
  const free = purse({ all: false, vault: true, perDay: 6, seeds: 60, at: [L], toll: false })[L];
  ok(G.plain.every((g) => g.end || g.toll === M.tollPrice(g.k)) && endP <= free - tolls + 1, `the tolls are paid at every gate (${tolls.toLocaleString('en-US')} coins over the road): the plain player ends the road with ${f0(endP)} (${f0(free)} without them)`);
  // the brief's three targets, measured (2026-12-05): printed, with the toll share they need (the report to the lead)
  const T = TOLL_TARGETS, gp = G.plain.filter((g) => !g.end), avg = G.plain.reduce((a, g) => a + g.play, 0) / G.plain.length;
  const worst = Math.max(...gp.map((g) => g.after / g.play)), endW = endP / avg, mx = Math.max(...G.plain.map((g, j) => G.maxer[j].after / Math.max(1, g.after)));
  // 2026-12-05 review (the task 8 rule): held, not just printed: the video maxer holds at most TOLL_TARGETS.maxer x the plain purse
  // after every gate (FAUCETS.videoBudget is sized for it, at the toll share of 0.6)
  ok(mx <= T.maxer, `the video maxer holds at most ${T.maxer}x the plain purse after every gate: worst ${mx.toFixed(2)}x (toll share ${M.TOLL.share})`);
  console.log(`     targets (2026-12-05 brief), toll share ${M.TOLL.share}: purse after a gate at most ${T.after} of that world's play: worst ${worst.toFixed(2)} (${worst <= T.after ? 'met' : 'NOT met'}); road end at most ${T.end} worlds' play: ${endW.toFixed(1)} (${endW <= T.end ? 'met' : 'NOT met'}); video maxer at most ${T.maxer}x the plain purse at every gate: worst ${mx.toFixed(2)}x (${mx <= T.maxer ? 'met' : 'NOT met'})`);
}
// ---- C11. no video coin past the budget, no free coin past the ceiling, whatever the order of a day
{
  let seed = 11, worst = 0; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let d = 0; d < 300; d++) {
    let m = null, vc = 0, fx = 0;
    for (let i = 0; i < 40; i++) { const k = rnd(), n = Math.round(rnd() * 200); if (k < 0.4) m = M.playTake(m, day, n); else if (k < 0.75) { const r = M.videoPay(m, day, n); m = r.mint; vc += r.n; fx += r.n; } else { const r = M.freePay(m, day, n); m = r.mint; fx += r.n; } if (vc > M.videoBudget(m, day) || fx > M.DAY.ceiling) worst++; }
  }
  ok(worst === 0, '300 random days of play, videos and gifts: video coins never past the budget, free coins never past the ceiling');
}
// ---- C11. nothing reads purchases, Premium or videos watched to set a price or the difficulty
{
  const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  const PAY = /noAds|\.payer\b|\.premium\b|purchas|\.iap\b|ads\.|usd|rewarded/;
  const files = ['engine/mint.js', 'engine/pacer.js', 'skip.js', 'waiting.js', 'sim/sim.js', 'sim/guard.js'];
  const hit = files.filter((f) => PAY.test(src(f).replace(/HEN_SKINS\[[^\]]+\]\.premium/g, '')));
  ok(!hit.length, 'the Mint, the Pacer, the skip rules, the waiting list and the play itself read no purchase, Premium or video' + hit.map((f) => ' | ' + f).join(''));
  const fns = ['const helpOk = ', 'const skipWays = ', 'function fitHelp(', 'const adCoins = ', 'const adSoon = ', 'const lend = ', 'const lentTake = '].map((k) => { const i = MAIN.indexOf(k); return [k, i < 0 ? '' : MAIN.slice(i, MAIN.indexOf('\n', i + k.length + 40))]; });
  ok(fns.every(([, b]) => b && !PAY.test(b)), 'main.js: the help allowance, the skip ways, the fail card\'s help, the video coins and the lent boosters read no purchase, Premium or video watched' + fns.filter(([, b]) => !b || PAY.test(b)).map(([k]) => ' | ' + k).join(''));
  ok(!/premium|noAds|payer/i.test(readFileSync(new URL('../src/engine/pacer.js', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '')), 'the heat (difficulty) reads skill only');
}
// ---- C11. difficulty untouched: a level plays identically before and after this task (the same events, the same eggs)
{
  const h32 = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };
  // recorded from the code before 2026-12-04's coin leaks task, with the same fixed inputs. 2026-12-10: 36:easy re-recorded
  // after mykee's "make the eagle more aggressive" (sim.js EAGLE_T / EAGLE_AGGRO): an intended change to the eagle, not a coin
  // leak. 2026-12-11: 5, 24, 48, 60 (every mode) and 36:easy re-recorded after mykee's "make every single villain more
  // aggressive ... except for the snakes" (src/data/dynamism.js, the villain sims, boss.js BOSS_PACE, levels 1-20 tightened);
  // 1 and 12 (no villain / the snakes) are unchanged (LEAKS_HASH=1 prints every hash). 2026-12-15: 5 (every mode) and 36:easy
  // re-recorded after mykee's "chicks from eggs fly too slow" (sim/chicks.js CHICK_FALL / CHICK_DRAG): an intended change, no coin leak
  const BEFORE = {"1:medium": "7baf89cf", "1:hard": "988df8bd", "1:easy": "cd9908bb", "5:medium": "ca1e6538", "5:hard": "68d4896", "5:easy": "f930ca21", "12:medium": "f6dabf2b", "12:hard": "f4404f13", "12:easy": "96e85b1c", "24:medium": "4d4dada7", "24:hard": "eb696cdc", "24:easy": "9354a7e9", "36:medium": "dd8f408a", "36:hard": "cc591cd9", "36:easy": "a88bc3be", "48:medium": "b1ce7bb", "48:hard": "7eb86f4c", "48:easy": "f09c88ea", "60:medium": "51f0d54a", "60:hard": "d43cfc93", "60:easy": "1f47b33c"};
  const diff = [];
  for (const id of [1, 5, 12, 24, 36, 48, 60]) for (const [mode, heat] of [['medium', null], ['hard', { k: 1.3, more: 1, slack: 0 }], ['easy', { k: 1, more: 0, slack: 0.25 }]]) {
    const L = PAC.dealLevel(LEVELS.find((l) => l.id === from60(id)), heat); // (ids on the 60-level road: from60)
    let r = id * 49297 + 7; const rnd = () => ((r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const sim = new Sim(L, { mode, aggro: heat ? heat.k : 1, strike: 'freeze' }), log = [];
    let ring = 0, until = 0, dir = 1;
    for (let s = 0; s < 25 / DT && sim.state !== 'won' && sim.state !== 'failed'; s++) {
      if (sim.t >= until) { ring = Math.floor(rnd() * sim.rings.length); dir = rnd() < 0.5 ? -1 : 1; until = sim.t + 0.3 + rnd() * 1.5; if (rnd() < 0.3) ring = -1; }
      for (const rg of sim.rings) if (!rg.motor) rg.target = rg.body.getAngle();
      if (ring >= 0 && sim.rings[ring] && !sim.rings[ring].motor) sim.rings[ring].target = sim.rings[ring].body.getAngle() + 0.5 * dir;
      sim.step();
      for (const e of sim.events) log.push(e.type + '@' + e.t.toFixed(3));
      sim.events.length = 0;
    }
    const eggs = sim.aliveEggs().map((e) => { const p = e.body.getPosition(); return p.x.toFixed(4) + ',' + p.y.toFixed(4); });
    const hh = h32(log.join('|') + '#' + eggs.join(';') + '#' + sim.state + sim.t.toFixed(3)); if (process.env.LEAKS_HASH) console.log('hash', `${id}:${mode}`, hh);
    if (hh !== BEFORE[`${id}:${mode}`]) diff.push(`${id}:${mode}`);
  }
  ok(!diff.length, `21 plays (old levels 1 to 60, three modes and heats) end exactly as before: the same events, the same eggs${diff.length ? ' | differ: ' + diff.join(' ') : ''}`);
}
{ // 2026-12-05 the in-level Chick Charge (mykee 11:17, 11:18): never before level 6, one price never read from the purse, its video counted
  const { STRIKE_FROM } = await import('../src/data/strikes.js');
  const sell = fnBody('const chgSellOk'), price = fnBody('const chgPrice'), vid = fnBody("case 'chg:vid':"), buy = fnBody("case 'chg:buy':");
  ok(M.CHARGE_LV.from === STRIKE_FROM && STRIKE_FROM === 6 && /save\.unlocked \|\| 1\) >= MINT\.CHARGE_LV\.from && !earlyDays\(\)/.test(sell) && /chgSellOk\(\)\) \{ chgOpen\(\)/.test(MAIN), 'the in-level buy never sells before level 6 (the chick button\'s first level), nor in the early days');
  ok(/^const chgPrice = \(\) => MINT\.CHARGE_LV\.price;/.test(price) && !/coins|wallet|purse/.test(price.split('//')[0]) && M.CHARGE_LV.price === E.CHARGE_ITEM.price, `one price for everyone, the shop\'s Chick Charge (${M.CHARGE_LV.price}), never read from the purse`);
  ok(/coins - n/.test(buy) && /if \(save\.wallet\.coins < n\) \{ needCoins\(n\)/.test(buy), 'short of coins: Get more coins, never a dead end');
  const d = '2026-12-05', m0 = { day: d, play: 0 }, left0 = M.videoLeft(m0, d), m1 = M.chargeVideoTake(m0, d);
  ok(/rewarded\('charge'\)/.test(vid) && /helpUse\(/.test(vid) && /MINT\.chargeVideoTake\(/.test(vid) && /!chgVidOk\(\)/.test(vid) && /helpOk\(\) && MINT\.chargeVideoOk/.test(MAIN), 'its video: one chosen video, counted in the day\'s free help and in the video coin budget');
  ok(M.videoLeft(m1, d) === left0 - M.CHARGE_LV.videoWorth && M.chargeVideoOk(m0, d), `a charge video uses ${M.CHARGE_LV.videoWorth} of the day\'s video budget (${left0} -> ${M.videoLeft(m1, d)})`);
  let m = m0, n = 0; while (M.chargeVideoOk(m, d) && n < 50) { m = M.chargeVideoTake(m, d); n++; }
  ok(n > 0 && n < 50 && !M.chargeVideoOk(m, d), `the budget runs out: ${n} charge videos on a day with no play, then Back tomorrow`);
}
console.log(bad ? `\n${bad} FAILED` : '\nall leak checks passed');
process.exit(bad ? 1 : 0);
