// The Lucky Spin's rules (src/spin.js): node tools/test-spin.mjs
import * as SP from '../src/spin.js';
import { from60, ROAD_N } from '../src/road.js'; // 2026-12-12: places on the 60-level road, moved to the 111-level one
import { defaultWallet, ownedCount, GIFT_MAX, HEN_SKINS, HEN_SKIN_ORDER, CHICK_IDS, ownsHenSkin, SKINS, SKIN_ORDER, CHICK_PRICES, BOOSTERS, COUPON, unlockPrice, unlockables, buySkin, buyHenSkin, buyChick, canAffordSkin } from '../src/economy.js';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const mk = (o = {}) => ({ unlocked: 8, wallet: { ...defaultWallet(), coins: 5000 }, ...o });
const C = SP.SPIN.coin; // the day's three coin prices (0.8.23: priced by the mint's shop table)
import { giftCoins, CHARGE_ITEM, GIFT_FULL } from '../src/economy.js';
const seq = (...v) => { let i = 0; return () => v[Math.min(i++, v.length - 1)]; };
const lcg = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);

{ // honest odds: the shown odds add up to 100 with the villains' row in them, every prize row pays
  const O = SP.odds(), sum = O.reduce((a, o) => a + o.pct, 0);
  ok(Math.abs(sum - 100) < 1e-9, 'the odds shown add up to 100%');
  ok(O[O.length - 1].kind === 'villain' && O[O.length - 1].pct === SP.SPIN.miss && O.filter((o) => o.kind === 'villain').length === 1, 'the villains have a row of their own on the odds sheet: 25%');
  ok(SP.TABLE.every((s) => s.w > 0 && s.n > 0), 'every prize row pays something');
  const A = SP.slices();
  ok(A.every((a, i) => Math.abs(a.a1 - a.a0 - SP.TABLE[i].w / 100) < 1e-9) && Math.abs(A[A.length - 1].a1 - 1) < 1e-9, 'a slice is as wide as its odds (the wheel shows the truth)');
  const n = 200000, hit = {}, r = lcg(7);
  for (let i = 0; i < n; i++) { const s = SP.roll(r); hit[s.id] = (hit[s.id] || 0) + 1; }
  ok(SP.TABLE.every((s) => Math.abs((hit[s.id] || 0) / n - s.w / 100) < 0.006), '200,000 rolls land on each prize at its weight');
}
{ // the roll does not look at the player
  const rich = mk({ wallet: { ...defaultWallet(), coins: 99999, payer: true, spend: 50 } }), poor = mk({ wallet: defaultWallet() });
  const a = [], b = []; let r = lcg(3); for (let i = 0; i < 300; i++) a.push(SP.roll(r).id); r = lcg(3); for (let i = 0; i < 300; i++) b.push(SP.roll(r).id);
  ok(a.join() === b.join(), 'the same draws give the same slices');
  ok(SP.roll.length <= 1 && !/wallet|save|spend|payer/.test(String(SP.roll)), 'roll() takes no player data at all');
  void rich; void poor;
}
{ // earning: nothing in the first levels, then one spin per three wins, banked up to two
  const early = mk({ unlocked: 3 });
  ok(!SP.open(early) && SP.noteWin(early) === false && SP.banked(early) === 0, 'before level 3 is won there is no wheel and no meter');
  const s = mk();
  ok(SP.left(s) === 3 && SP.noteWin(s) === false && SP.left(s) === 2 && SP.noteWin(s) === false && SP.left(s) === 1, 'the meter counts down: 3, 2, 1 levels to the spin');
  ok(SP.noteWin(s) === true && SP.banked(s) === 1 && SP.left(s) === 3, 'the third win earns a spin and the meter starts again');
  for (let i = 0; i < 12; i++) SP.noteWin(s);
  ok(SP.banked(s) === SP.SPIN.bankMax && SP.SPIN.bankMax === 2, 'spins wait in the bank, at most two (2026-12-05: was three)');
  const d = mk();
  for (let i = 0; i < 30; i++) SP.noteWin(d, false);
  ok(SP.banked(d) === 0 && SP.left(d) === 3, 'replaying old levels for the same stars earns nothing (spins come from progress only)');
  ok(typeof SP.daily === 'undefined', 'there is no free daily spin');
}
{ // the ways: free first; with nothing banked a chosen video (three a day) and coins on a climbing ladder (three a day)
  const s = mk(); for (let i = 0; i < 3; i++) SP.noteWin(s);
  let W = SP.ways(s, 'd1');
  ok(W.free && !W.ad && W.coin === null, 'a banked spin: only the free spin is offered (no ad, no price)');
  ok(SP.spin(s, 'ad', 'd1') === null && SP.spin(s, 'coin', 'd1') === null, 'and the other ways are refused while it waits');
  const r1 = SP.spin(s, 'free', 'd1', seq(0.99, 0));
  ok(r1 && r1.how === 'free' && r1.paid === 0 && SP.banked(s) === 0, 'the free spin is used');
  ok(!r1.miss && r1.prize, 'a player\'s very first pull always wins, whatever the draw');
  W = SP.ways(s, 'd1');
  ok(!W.free && W.ad && W.coin === C[0], 'then: a video spin, or the first coin price');
  const c0 = s.wallet.coins, r2 = SP.spin(s, 'coin', 'd1', seq(0.5, 0));
  ok(r2 && r2.paid === C[0] && SP.ways(s, 'd1').coin === C[1] && C[1] > C[0], 'a coin spin costs the first price, the next one more');
  SP.spin(s, 'coin', 'd1', seq(0)); ok(SP.ways(s, 'd1').coin === C[2] && C[2] > C[1], 'then more again');
  SP.spin(s, 'coin', 'd1', seq(0)); ok(SP.ways(s, 'd1').coin === C[3] && C[3] > C[2], 'a fourth coin spin, dearer again (2026-12-05: six a day, was three)');
  for (let k = 3; k < C.length; k++) { ok(SP.ways(s, 'd1').coin === C[k] && (k === 0 || C[k] > C[k - 1]), `coin spin ${k + 1} costs ${C[k]}, more than the one before`); s.wallet.coins += C[k]; SP.spin(s, 'coin', 'd1', seq(0)); }
  ok(C.length === 6 && SP.ways(s, 'd1').coin === null && SP.spin(s, 'coin', 'd1') === null, 'six coin spins a day, then no more (nobody can pour a whole purse into it)');
  ok(c0 - C[0] <= s.wallet.coins + C.slice(1).reduce((a, b) => a + b, 0) + 1, 'the coins left the purse');
  for (let i = 0; i < 3; i++) ok(!!SP.spin(s, 'ad', 'd1', seq(0)), `video spin ${i + 1} of 3`);
  ok(SP.spin(s, 'ad', 'd1') === null && !SP.ways(s, 'd1').ad, 'three video spins a day, then none');
  W = SP.ways(s, 'd2'); ok(W.ad && W.coin === C[0], 'a new day: the video spins and the price ladder start again');
  const p = mk({ wallet: { ...defaultWallet(), coins: 10 } }); ok(SP.spin(p, 'coin', 'd1') === null && p.wallet.coins === 10, 'too few coins: no spin, nothing taken');
}
{ // prizes land in the wallet; a full stack pays coins; the rare bird is something not owned
  const s = mk(); for (let i = 0; i < 3; i++) SP.noteWin(s); s.spin.n = 5; s.spin.t = { day: 'd1', pulls: 1 }; // (not his first pull, nor today's: 2026-12-04)
  const r = SP.spin(s, 'free', 'd1', seq(0)); // the first prize: 10 coins (0.8.17 the Mint; it was 30)
  ok(r.prize.kind === 'coins' && s.wallet.coins === 5050, 'coins: +50');
  const w = SP.grant(defaultWallet(), { kind: 'booster', item: 'stone', n: 2 }); ok(ownedCount(w, 'stone') === 2, 'boosters: +2 Stone shell');
  const full = { ...defaultWallet(), owned: { stone: GIFT_MAX } }, wf = SP.grant(full, { kind: 'booster', item: 'stone', n: 1 });
  ok(ownedCount(wf, 'stone') === GIFT_MAX && wf.coins === giftCoins('stone') && giftCoins('stone') === Math.round((BOOSTERS.stone.price * GIFT_FULL) / 5) * 5 && GIFT_FULL === 0.25, 'a gift into a full stack pays a quarter of its price in coins (never an empty spin, never a flood; 0.8.17 the Mint, it was half)');
  const fc = SP.grant({ ...defaultWallet(), charges: 30 }, { kind: 'charge', n: 1 }); ok(fc.charges === 30 && fc.coins === Math.round((CHARGE_ITEM.price * GIFT_FULL) / 5) * 5, 'a Chick Charge into a full sack pays a quarter of its price too (it was its whole price)');
  ok(SP.grant(defaultWallet(), { kind: 'charge', n: 1 }).charges === 1 && SP.grant(defaultWallet(), { kind: 'skip', n: 1 }).tickets.skip === 1, 'a Chick Charge and a Skip Ticket land');
  const rare = SP.TABLE.find((t) => t.kind === 'rare'), P = SP.prizeFor(rare, defaultWallet(), seq(0));
  ok((P.kind === 'hen' && !HEN_SKINS[P.item].premium) || P.kind === 'chick', 'the rare slice gives a hen outfit or a chick, never a real-money one');
  const wr = SP.grant(defaultWallet(), P); ok(P.kind === 'hen' ? ownsHenSkin(wr, P.item) : wr.chicks.includes(P.item), 'and it is owned afterwards');
  const all = { ...defaultWallet(), henSkins: HEN_SKIN_ORDER.filter((h) => !HEN_SKINS[h].premium), chicks: [...CHICK_IDS] }, PA = SP.prizeFor(rare, all, seq(0));
  ok(PA.kind === 'coins' && PA.n === 250 && SP.prizeFor(rare, all, seq(0), 2.5).n === 625, 'everything owned: the rare slice pays the big coin row (250, x the wheel\'s size), never a lump past it (2026-12-13: it was 1500 flat)');
}
{ // the economy: a coin spin is a sink on average
  const m = SP.meanWorth(defaultWallet());
  console.log('     mean worth of a spin: ' + m.toFixed(1) + ' coins');
  ok(m * SP.hitRate() < SP.SPIN.coin[0] * 0.75, 'a pull is worth well under the first coin price (' + (m * SP.hitRate()).toFixed(1) + ' against ' + SP.SPIN.coin[0] + ')');
  ok(m * SP.hitRate() > 125, 'and a free pull is a real gift even with the villains counted (' + (m * SP.hitRate()).toFixed(1) + ')');
}
{ // the engine: time in the game moves the meter, the wheel grows with the world reached, the odds never move
  const s = mk();
  let got = 0; for (let i = 0; i < 4; i++) got += SP.notePlayed(s, 'd1') ? 1 : 0;
  ok(SP.left(s) === 2 && got === 0, 'four levels played in a day (won or lost): one step on the meter');
  for (let i = 0; i < 40; i++) SP.notePlayed(s, 'd1');
  ok(SP.left(s) === 1 && SP.banked(s) === 0, 'at most two such steps a day (playing all day cannot farm spins)');
  for (let i = 0; i < 4; i++) SP.notePlayed(s, 'd2');
  ok(SP.banked(s) === 1, 'the next day the third step opens the spin');
  ok(SP.tier(mk({ unlocked: from60(5) })) === 0 && SP.tier(mk({ unlocked: from60(13) })) === 1 && SP.tier(mk({ unlocked: from60(36) })) === 2 && SP.tier(mk({ unlocked: from60(54) })) === 3, 'the wheel has four sizes: worlds 1-2, 3-5, 6-8, 9-10');
  const w0 = SP.wheel(mk({ unlocked: from60(5) })), w3 = SP.wheel(mk({ unlocked: from60(54) }));
  ok(w0.find((o) => o.id === 'c1').n === 50 && w3.find((o) => o.id === 'c1').n === 65 && w3.find((o) => o.id === 'c3').n === 325, 'coin prizes grow with the world: 50 -> 65, 250 -> 325');
  // 2026-12-04 (the accepted rules, section 4): what can be won grows by stage, so the rows differ between the sizes; at
  // one size every player meets the same odds (below and in tools/test-sales.mjs)
  ok(SP.stage(mk({ unlocked: from60(5) })) === 1 && SP.stage(mk({ unlocked: from60(54) })) === 4 && w0.every((o) => w3.some((q) => q.id === o.id)), 'the wheel grows: every row of the first stage is still on the last one');
  const late = mk({ unlocked: from60(54) }); for (let i = 0; i < 3; i++) SP.noteWin(late); late.spin.n = 5; late.spin.t = { day: 'd1', pulls: 1 };
  const c0 = late.wallet.coins, r = SP.spin(late, 'free', 'd1', seq(0));
  ok(r.prize.n === 65 && late.wallet.coins === c0 + 65, 'and the prize paid is the amount the wheel showed');
  ok([5, 13, 36, 54].every((u) => { const sv = mk({ unlocked: u }); return SP.meanWorth(defaultWallet(), SP.coinX(sv)) * SP.hitRate() < SP.ways(sv, 'd9').coin; }), 'at every size the first coin spin costs more than a spin is worth on average');
  ok(SP.ways(mk({ unlocked: from60(54) }), 'd9').coin === Math.round((C[0] * SP.SPIN.tierX[3]) / 10) * 10 && SP.SPIN.tierX[3] > 1, 'the coin price grows with the wheel (x the last worlds\' tier)');
}
{ // the cheer-up spin: the third loss in a row on a level, once per level, one a day
  const s = mk();
  ok(SP.noteLoss(s, 7, 1, 'd1') === false && SP.noteLoss(s, 7, 2, 'd1') === false && SP.banked(s) === 0, 'one or two losses: nothing yet');
  ok(SP.noteLoss(s, 7, 3, 'd1') === true && SP.banked(s) === 1, 'the third loss in a row on a level banks a free spin');
  ok(SP.noteLoss(s, 7, 4, 'd1') === false && SP.noteLoss(s, 7, 9, 'd1') === false && SP.banked(s) === 1, 'once per level');
  ok(SP.noteLoss(s, 8, 3, 'd1') === false && SP.banked(s) === 1, 'one cheer-up spin a day at most (2026-12-05: was two)');
  ok(SP.noteLoss(s, 9, 3, 'd2') === true && SP.banked(s) === 2 && SP.noteLoss(s, 7, 3, 'd3') === false, 'the next day another level can cheer again, a cheered level never twice');
  ok(SP.noteLoss(mk({ unlocked: 2 }), 2, 5, 'd1') === false, 'never in the first levels');
  const w = SP.ways(s, 'd2'); ok(w.free && !w.ad && w.coin === null, 'it is a plain free spin: no video, no price');
}
{ // the villains (0.8.16): 45 pulls in a hundred, never three times in a row, a lost pull is lost
  const fresh = (bank = 0) => { const s = mk(); s.spin = { n: 5, bank, t: { day: 'd1', pulls: 1 } }; return s; }; // (2026-12-04: today's first pull always wins: these pulls come after it)
  let s = fresh(1);
  const c0 = s.wallet.coins, m = SP.spin(s, 'free', 'd1', seq(0.56, 0));
  ok(m && m.miss && m.prize === null && m.slice.kind === 'villain' && s.wallet.coins === c0 && SP.banked(s) === 0, 'a draw in the top 45 hundredths: three villains, no prize, the banked spin is used');
  ok(!SP.spin(fresh(1), 'free', 'd1', seq(0.54, 0)).miss, 'a draw just under it wins');
  let W = SP.ways(s, 'd1');
  ok(W.retry === null && !W.sure && SP.spin(s, 'retry', 'd1') === null, 'there is no Try again: after one villain row the next pull can lose too');
  s = fresh(0);
  const a = SP.spin(s, 'ad', 'd1', seq(0.9));
  ok(a.miss && SP.ways(s, 'd1').retry === null && SP.state(s).t.ad === 1, 'a video pull the villains took is used up: one of the day\'s three');
  s = fresh(0);
  const p0 = s.wallet.coins, c = SP.spin(s, 'coin', 'd1', seq(0.8));
  ok(c.miss && c.paid === C[0] && s.wallet.coins === p0 - C[0] && SP.ways(s, 'd1').coin === C[1], 'a coin pull the villains took is paid for, and the price climbs');
  const c2 = SP.spin(s, 'coin', 'd1', seq(0.99));
  ok(c2.miss && c2.paid === C[1] && SP.ways(s, 'd1').sure, 'a second villain row can follow; after two in a row the next pull is the sure one');
  const c3 = SP.spin(s, 'coin', 'd1', seq(0.99, 0));
  ok(!c3.miss && c3.paid === C[2] && SP.ways(s, 'd1').coin === C[3] && !SP.ways(s, 'd1').sure, 'the third pull wins whatever the draw (never three in a row), and the next coin spin costs more again');
  s = fresh(2);
  ok(SP.spin(s, 'free', 'd1', seq(0.9)).miss && SP.spin(s, 'free', 'd1', seq(0.9)).miss && !SP.spin(s, 'ad', 'd1', seq(0.9, 0)).miss, 'banked spins lose the same way: two villain rows, then the sure one');
  s = fresh(0); s.spin = { n: 5, bank: 0, miss: true, again: 2 };
  ok(SP.state(s).miss === 1 && SP.state(s).again === 0 && SP.ways(s, 'd1').retry === null, 'a 0.8.15 save with a Try again open: it is simply gone, one villain row counted');
  s = fresh(0); SP.noteLoss(s, 7, 3, 'd1');
  ok(SP.ways(s, 'd1').sure && !SP.spin(s, 'free', 'd1', seq(0.99, 0)).miss, 'a cheer-up spin always wins');
  // the long run, by the rules alone: banked pulls only
  s = fresh(0); const r = lcg(11); let miss = 0, two = 0, last = false, run = 0; const n = 60000, hit = {};
  for (let i = 0; i < n; i++) { s.spin.bank = 1; const q = SP.spin(s, 'free', 'd1', r); if (q.miss) { miss++; run++; if (run > 2) two++; } else { run = 0; hit[q.slice.id] = (hit[q.slice.id] || 0) + 1; } last = q.miss; s.wallet.coins = 2500; }
  ok(two === 0, '60,000 pulls: the villains never came three times in a row');
  ok(Math.abs(miss / n - (1 - SP.hitRate())) < 0.006 && Math.abs(SP.hitRate() - 1 / 1.6525) < 1e-9, `and they took ${(miss / n * 100).toFixed(1)}% of all pulls (about 4 in 10 in the long run, as hitRate() says)`);
  ok(SP.table(SP.stage(s)).every((t2) => Math.abs((hit[t2.id] || 0) / (n - miss) - t2.w / 100) < 0.008), 'among the winning pulls every prize of his stage comes at its weight');
  const rich = fresh(0), poor = fresh(0); rich.wallet = { ...defaultWallet(), coins: 99999, payer: true, spend: 50 }; poor.wallet = { ...defaultWallet(), coins: 0 };
  let same = true; const ra = lcg(5), rb = lcg(5);
  for (let i = 0; i < 400; i++) { rich.spin.bank = 1; poor.spin.bank = 1; const x = SP.spin(rich, 'free', 'd1', ra), y = SP.spin(poor, 'free', 'd1', rb); if (x.miss !== y.miss) same = false; }
  ok(same, 'a rich payer and an empty purse meet the villains on exactly the same draws');
}
{ // 2026-12-04 THE SPIN GROWS WITH THE PLAYER (the accepted rules, section 4) and the first tastes (section 1)
  const st = (u) => SP.stage(mk({ unlocked: u }));
  ok(st(from60(4)) === 1 && st(from60(12)) === 1 && st(from60(13)) === 2 && st(from60(30)) === 2 && st(from60(31)) === 3 && st(from60(48)) === 3 && st(from60(49)) === 4 && st(from60(60)) === 4, 'stages: 1 from level 4, 2 once world 2\'s boss is won, 3 after world 5\'s, 4 after world 8\'s');
  for (let k = 1; k <= 4; k++) {
    const T = SP.table(k), O = SP.odds(k), sum = T.reduce((a, q) => a + q.w, 0), pct = O.reduce((a, o) => a + o.pct, 0);
    ok(sum === 100 && Math.abs(pct - 100) < 1e-9 && T.every((q) => Math.abs(O.find((o) => o.id === q.id).pct - q.w * (1 - SP.SPIN.miss / 100)) < 1e-9), `stage ${k}: the weights add to 100, the odds shown add to 100 and match odds()`);
    const small = T.filter((q) => q.id === 'c1' || q.kind === 'booster').reduce((a, q) => a + q.w, 0);
    ok(small >= 45 && small <= 55, `stage ${k}: small coins and boosters are about half of the winning pulls (${small})`);
    const ln = O.find((o) => o.id === 'ln');
    ok(ln && Math.abs(100 / ln.pct - 12) < 0.5, `stage ${k}: a skin loan is about 1 pull in 12 (1 in ${(100 / ln.pct).toFixed(1)})`);
  }
  const ids = (k) => SP.table(k).map((q) => q.id).sort().join();
  ok(ids(1) === ['c1', 'b1', 'ch', 'sh', 'cp', 'ln'].sort().join(), 'stage 1: small coins, boosters, Chick Charge, Scarecrow, coupon, skin loan');
  ok(['c2', 'c3', 'b2', 'sk', 'vr'].every((id) => !SP.table(1).some((q) => q.id === id) && SP.table(2).some((q) => q.id === id)), 'stage 2 adds bigger coins, 2 boosters, the skip and the villains\' row');
  ok(!SP.table(2).some((q) => q.id === 'rs') && SP.table(3).some((q) => q.id === 'rs') && Math.abs(100 / SP.odds(3).find((o) => o.id === 'rs').pct - 60) < 2, `stage 3 adds an egg skin to KEEP: about 1 pull in 60 (1 in ${(100 / SP.odds(3).find((o) => o.id === 'rs').pct).toFixed(1)})`);
  ok(!SP.table(3).some((q) => q.id === 'rare') && SP.table(4).some((q) => q.id === 'rare') && Math.abs(100 / SP.odds(4).find((o) => o.id === 'rare').pct - 100) < 10, `stage 4 adds a hen outfit or a power chick to KEEP: about 1 pull in 100 (1 in ${(100 / SP.odds(4).find((o) => o.id === 'rare').pct).toFixed(1)})`);
  // the odds read the stage only: a payer with a full purse and an empty newcomer at the same stage see the same wheel
  const rich = mk({ unlocked: from60(33), wallet: { ...defaultWallet(), coins: 99999, payer: true, noAds: true }, offers: { ads: 40 } }), poor = mk({ unlocked: from60(33), wallet: defaultWallet() });
  ok(JSON.stringify(SP.wheel(rich).map((o) => [o.id, o.pct])) === JSON.stringify(SP.wheel(poor).map((o) => [o.id, o.pct])), 'the same stage, the same odds: a rich payer who watches every video and an empty newcomer');
  ok(!/wallet|coins|payer|noAds|premium|ads/.test(String(SP.odds) + String(SP.table) + String(SP.stage) + String(SP.tier)), 'odds(), table(), stage() and tier() read no purse, purchase, Premium or video');
  { // 2026-12-13 LUCK (mykee 00:05: extremely rare, by the player's journey; the whole game unlocked: all right)
    const at = (un, st = 2, extra = {}) => mk({ unlocked: un, stars: Object.fromEntries(Array.from({ length: un - 1 }, (_, i) => [i + 1, st])), ...extra });
    const late = at(from60(54)), done = at(ROAD_N + 1), sumW = (T) => T.reduce((a, q) => a + q.w, 0);
    const k0 = SP.luck(late), kV = SP.luck(late, { videos: 3 }), k3 = SP.luck(at(from60(54), 3)), kE = SP.luck(at(from60(14)));
    ok(SP.luck(done) === 1 && JSON.stringify(SP.tableFor(done)) === JSON.stringify(SP.table(4)), 'the whole road open: the big rows at their stated weights');
    ok(k0 < SP.RARE.cap + 1e-9 && kE < k0 && k3 > k0 && kV > k0 && kV <= SP.RARE.cap + 1e-9, `before that, luck grows with the journey and stays under ${SP.RARE.cap}: world 3 ${kE.toFixed(2)}, world 9 ${k0.toFixed(2)}, three stars ${k3.toFixed(2)}, three videos today ${kV.toFixed(2)}`);
    const T = SP.tableFor(late), rare = T.find((q) => q.id === 'rare'), O = SP.oddsFor(late);
    ok(Math.abs(sumW(T) - 100) < 1e-9 && Math.abs(O.reduce((a, o) => a + o.pct, 0) - 100) < 1e-9 && rare.w < SP.table(4).find((q) => q.id === 'rare').w * 0.5, `his table still adds to 100 and his odds page shows it: the rare bird 1 pull in ${Math.round(100 / O.find((o) => o.id === 'rare').pct)} (stated at the end of the road: 1 in ${Math.round(100 / SP.odds(4).find((o) => o.id === 'rare').pct)})`);
    const rich2 = at(from60(54), 2, { wallet: { ...defaultWallet(), coins: 99999, payer: true, noAds: true, premium: true }, premium: true, offers: { ads: 40 } });
    ok(JSON.stringify(SP.oddsFor(rich2)) === JSON.stringify(SP.oddsFor(late)), 'money never moves it: a payer with Premium and a full purse has the same odds as a player at the same point who never paid');
    ok(!/wallet|coins|payer|premium|noAds|price|spent/.test(String(SP.luck)), 'luck() reads no purse, purchase, Premium or spend');
    let rares = 0; const N = 20000, Rg = (() => { let a = 7; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })();
    for (let i = 0; i < N; i++) if (['rs', 'rare'].includes(SP.roll(Rg, T).id)) rares++;
    ok(rares / N < 0.03, `extremely rare: ${rares} of ${N} winning pulls keep a rare thing in world 9 (${(100 * rares / N).toFixed(2)}%)`);
  }
  // the very first pull lends an egg skin he does not own for 3 levels
  const f = mk(); f.spin = { bank: 1 };
  const r1 = SP.spin(f, 'free', 'd1', seq(0.99, 0.5));
  ok(r1 && !r1.miss && r1.prize.kind === 'loan' && !f.wallet.skins.includes(r1.prize.item) && f.dir.trial && f.dir.trial.id === r1.prize.item && f.dir.trial.left === SP.SPIN.loan && f.dir.trial.loan === 'spin', `the very first pull always wins, and it lends an egg skin (${r1.prize.item}) for ${SP.SPIN.loan} levels`);
  // the first pull of each day wins a small prize, whatever the draw
  let smallOk = true;
  for (let d = 2; d < 40; d++) { const g = mk(); g.spin = { n: 9, bank: 1, t: { day: 'old' } }; const q = SP.spin(g, 'free', 'd' + d, seq(0.99 - d / 100, d / 50)); if (!q || q.miss || !(q.slice.id === 'c1' || q.slice.id === 'b1')) smallOk = false; }
  ok(smallOk, 'the first pull of each day always wins, and wins small coins or a booster (38 days, the top draws included)');
  const g = mk(); g.spin = { n: 9, bank: 2, t: { day: 'd1', pulls: 0 } }; SP.spin(g, 'free', 'd1', seq(0.5)); const q2 = SP.spin(g, 'free', 'd1', seq(0.99));
  ok(q2.miss, 'the second pull that day can lose again');
  // a loan while another egg is on a try, or nothing left to lend: a booster instead (said on the odds page)
  const h = mk(); h.spin = { n: 9, bank: 1, t: { day: 'd1', pulls: 1 } }; h.dir = { trial: { id: 'dino', left: 2 } };
  const T1 = SP.table(1), lo = T1.slice(0, T1.findIndex((q) => q.id === 'ln')).reduce((a, q) => a + q.w, 0) / 100, q3 = SP.spin(h, 'free', 'd1', seq((lo + 0.01) * 0.55, 0));
  ok(q3.slice.id === 'ln' && q3.prize.kind === 'booster' && q3.prize.instead === 'loan' && h.dir.trial.id === 'dino', 'a loan while another egg is on a try: a booster instead, the try goes on');
  // never the same thing to keep twice
  const k = mk({ unlocked: from60(54) }), keepRow = SP.table(4).find((q) => q.id === 'rs');
  let got = new Set(), twice = false;
  for (let i = 0; i < 40; i++) { const P = SP.prizeFor(keepRow, k.wallet, () => 0, 1, { kept: [...got] }); if (P.kind !== 'skin') break; if (got.has('skin:' + P.item)) twice = true; got.add('skin:' + P.item); k.wallet = SP.grant(k.wallet, P); }
  ok(!twice && got.size > 5, `an egg to keep never comes twice (${got.size} different ones, then coins)`);
  const P0 = SP.prizeFor(keepRow, defaultWallet(), () => 0, 1, { kept: ['skin:speckled'] });
  ok(P0.item !== 'speckled', 'one won here before (and later sold or lost) is never drawn again');
  const kk = mk({ unlocked: from60(54) }); kk.spin = { n: 9, bank: 1, t: { day: 'd1', pulls: 1 } };
  const T4 = SP.tableFor(kk), iR = T4.findIndex((q) => q.id === 'rs'), lo4 = (T4.slice(0, iR).reduce((a, q) => a + q.w, 0) + T4[iR].w / 2) / 100, q4 = SP.spin(kk, 'free', 'd1', seq(lo4 * 0.55, 0)); // (2026-12-13: aimed at the middle of HIS egg-to-keep row: luck() narrows it)
  ok(q4.prize.kind === 'skin' && kk.wallet.skins.includes(q4.prize.item) && SP.state(kk).kept.includes('skin:' + q4.prize.item), `a won egg to keep is his and remembered (${q4.prize.item})`);
  // the long run at stage 1 from a fresh start: loans come about 1 pull in 12
  const L = mk(); L.spin = { n: 9, bank: 0, t: { day: 'd1', pulls: 1 } }; const rr = lcg(21); let n = 0, loans = 0;
  for (let i = 0; i < 30000; i++) { L.spin.bank = 1; L.dir = {}; const q = SP.spin(L, 'free', 'd1', rr); n++; if (q.prize && q.prize.kind === 'loan') loans++; L.wallet.coins = 2500; L.wallet.owned = {}; }
  ok(Math.abs(n / loans - 12) < 1.6, `30,000 pulls: a skin loan every ${(n / loans).toFixed(1)} pulls (the villains, the sure pulls and all)`);
}
{ // unsafe saves
  const s = { unlocked: 9, wallet: defaultWallet(), spin: { wins: 'x', bank: 99, t: null } };
  ok(SP.banked(s) === SP.SPIN.bankMax && SP.left(s) === 3, 'a broken save is made safe');
}
{ // 0.8.15: the half-price ticket and the Scarecrow
  const cp = SP.TABLE.find((t) => t.kind === 'coupon'), sh = SP.TABLE.find((t) => t.kind === 'scare');
  const w0 = { ...defaultWallet(), coins: 2500 }, P = SP.prizeFor(cp, w0, () => 0, 1);
  ok(P.kind === 'coupon' && P.worth > 500, 'the ticket slice gives a half-price ticket');
  const w1 = SP.grant(w0, P);
  ok(w1.coupon === 1 && w1.coins === 2500, 'it is held in the purse and adds no coins');
  const P2 = SP.prizeFor(cp, w1, () => 0, 1.5);
  ok(P2.kind === 'coins' && P2.n === 150 && P2.instead === 'coupon', 'a second ticket while one is held pays coins instead (100 x the tier), as the odds sheet says');
  const U = unlockPrice(w1, SKINS.dino.price), U0 = unlockPrice(w0, SKINS.dino.price);
  ok(U.price === SKINS.dino.price / 2 && U.was === SKINS.dino.price && U.coupon && U0.price === SKINS.dino.price && !U0.coupon, 'with a ticket the Dino egg costs half, its list price crossed out; without one the list price');
  const poor = { ...w1, coins: SKINS.dino.price / 2 + 10 };
  ok(canAffordSkin(poor, 'dino') && !canAffordSkin({ ...poor, coupon: 0 }, 'dino'), 'the ticket brings a thing within reach');
  const b = buySkin(poor, 'dino');
  ok(b && b.coins === 10 && b.coupon === 0 && b.skins.includes('dino'), 'buying uses the ticket up: once, on the thing he chose');
  ok(buySkin({ ...b, coins: 5000 }, 'lava').coins === 5000 - SKINS.lava.price, 'the next thing is at its list price again');
  const h = buyHenSkin({ ...w1 }, 'royal'), c = buyChick({ ...w1, coins: 2500 }, 'bomb');
  ok(h && h.coins === w1.coins - HEN_SKINS.royal.price / 2 && h.coupon === 0 && c && c.coins === 2500 - CHICK_PRICES.bomb / 2 && c.coupon === 0, 'it works on hen outfits and power chicks the same way');
  const all = { ...defaultWallet(), skins: SKIN_ORDER.slice(), henSkins: HEN_SKIN_ORDER.slice(), chicks: Object.keys(CHICK_PRICES) };
  ok(unlockables(all).length === 0 && SP.prizeFor(cp, all, () => 0, 1).kind === 'coins', 'nothing left to own: the ticket slice pays coins');
  const S = SP.prizeFor(sh, w0, () => 0, 1), ws = SP.grant(w0, S);
  ok(S.kind === 'booster' && S.item === 'scare' && ownedCount(ws, 'scare') === 1, 'the Scarecrow slice gives one Scarecrow');
  let seen = false; const r = lcg(3);
  for (let i = 0; i < 400; i++) if (SP.prizeFor(SP.TABLE.find((t) => t.id === 'b1'), w0, r, 1).item === 'scare') seen = true;
  ok(!seen && BOOSTERS.scare.price === 700 && Object.values(BOOSTERS).every((b) => b.price <= BOOSTERS.scare.price), 'the random booster slice never gives a Scarecrow (it has its own slice and its own odds)');
  ok(COUPON.max === 1, 'one ticket at a time');
}
{ // 0.8.23 the villains' own row (mykee: "even if all the three line up for a villain, we should give benefit")
  const vr = SP.TABLE.find((t) => t.id === 'vr'), w0 = { ...defaultWallet(), coins: 100 };
  ok(vr && vr.kind === 'ward' && SP.TABLE.reduce((a, t) => a + t.w, 0) === 100, 'three of a villain is a prize in the table, and the weights still add up to 100');
  const O = SP.odds(), sum = O.reduce((a, o) => a + o.pct, 0);
  ok(Math.abs(sum - 100) < 1e-9 && O.some((o) => o.kind === 'ward' && o.pct > 0) && O.some((o) => o.kind === 'villain' && o.pct === SP.SPIN.miss), 'the odds page lists it with its own odds beside the lost pull; all of it adds up to 100%');
  const sv = mk({ unlocked: from60(20) }), ST = SP.strip(sv), WH = SP.wheel(sv); // (the villains' own row joins at stage 2)
  ok(!ST.some((o) => o.kind === 'ward') && WH.some((o) => o.kind === 'ward') && ST.filter((o) => o.kind === 'villain').length === 1 && ST.length === WH.length - 1, 'it has no tile of its own on the reels: the row is three of the one villain tile');
  const P = SP.prizeFor(vr, w0, () => 0, 1, { wardWho: 'frog' }), w1 = SP.grant(w0, P);
  ok(P.kind === 'ward' && P.item === 'frog' && P.worth > 0 && P.worth < BOOSTERS.scare.price && SP.wardsHeld(w1, 'frog') === 1 && w1.coins === 100, `the prize: a head start against that villain (worth ${P.worth}, a share of a Scarecrow), held in the purse`);
  let wf = w0; for (let i = 0; i < SP.WARD.max; i++) wf = SP.grant(wf, SP.prizeFor(vr, wf, () => 0, 1, { wardWho: 'frog' }));
  const over = SP.prizeFor(vr, wf, () => 0, 1.5, { wardWho: 'frog' }), none = SP.prizeFor(vr, w0, () => 0, 1, {});
  ok(SP.wardsHeld(wf, 'frog') === SP.WARD.max && over.kind === 'coins' && over.instead === 'ward' && over.n > 0, `at most ${SP.WARD.max} held against one villain; then it pays coins instead (x the tier)`);
  ok(none.kind === 'coins' && none.instead === 'ward' && none.n > 0, 'no villain left ahead of him: coins instead (never an empty row)');
  const s = mk({ unlocked: from60(20) }); s.spin = { ...SP.state(s), bank: 1, n: 5, t: { day: 'd1', pulls: 1 } };
  const T2 = SP.table(SP.stage(s)), vr2 = T2.find((t) => t.id === 'vr'), lo = T2.slice(0, T2.indexOf(vr2)).reduce((a, t) => a + t.w, 0) / 100, x = (lo + 0.01) * (1 - SP.SPIN.miss / 100);
  const r = SP.spin(s, 'free', 'd1', seq(x), { wardWho: 'snake' });
  ok(r && !r.miss && r.slice.id === 'vr' && r.prize.item === 'snake' && SP.wardsHeld(s.wallet, 'snake') === 1, 'a pull that lands on it wins: it is in the wallet before a reel moves');
  const { Sim } = await import('../src/sim/sim.js'); const { LEVELS } = await import('../src/data/levels.js');
  const a = new Sim(LEVELS[6], { mode: 'medium', ward: SP.WARD.secs }), b = new Sim(LEVELS[6], { mode: 'medium' }), c = new Sim(LEVELS[6], { mode: 'medium', scare: true, ward: SP.WARD.secs });
  ok(a.scareT === SP.WARD.secs && b.scareT === 0 && c.scareT > a.scareT, `in the level: every villain keeps away ${SP.WARD.secs} s at the start (the Scarecrow's rule, shorter; a ticked Scarecrow keeps its own time)`);
  const sw = (await import('../src/economy.js')).sanitizeWallet({ wards: { frog: 9, 'bad key!': 2, snake: 'x', weasel: 1 } });
  ok(sw.wards.frog === SP.WARD.max && sw.wards.weasel === 1 && Object.keys(sw.wards).length === 2, 'a broken record in the save is made safe');
}
// 2026-12-04 the reels at every stage: each of the three reels carries every tile (a stride sharing a factor with the
// count showed one tile only: 7 tiles at stage 1 with a stride of 7, 12 at stage 3 with a stride of 3)
for (let st = 1; st <= SP.STAGES; st++) {
  const n = SP.table(st).filter((r) => r.id !== 'vr').length + 1; // (the strip: every row but the ward's, and the villain)
  ok([0, 1, 2].every((r) => new Set(Array.from({ length: n }, (_, k) => SP.stripAt(r, k, n))).size === n) && new Set([0, 1, 2].map((r) => SP.stripAt(r, 1, n))).size === 3, `stage ${st}: each reel carries all ${n} tiles, each in an order of its own`);
}
console.log(bad ? `\n${bad} FAILED` : '\nall spin checks passed');
process.exit(bad ? 1 : 0);
