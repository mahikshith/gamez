// Gifts, sales and the Lucky Spin (2026-12-04, the accepted rules /rules/gifts-sales-casino.md, sections 1 to 6): every
// rule line is a check. node tools/test-sales.mjs
// mykee (16:38 to 16:58): gifts for players who are losing, a free taste of everything, real sales on a calendar that is
// the same for everyone, a Lucky Spin that grows with the road; "some static and some dynamic as per player behaviour".
import { readFileSync } from 'node:fs';
import * as S from '../src/sales.js';
import * as E from '../src/economy.js';
import * as DR from '../src/director.js';
import * as SP from '../src/spin.js';
import * as BR from '../src/brain.js';
import * as PAC from '../src/engine/pacer.js';
import { Sim, DT } from '../src/sim/sim.js';
import { LEVELS } from '../src/data/levels.js';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
const MAIN = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const keyOf = (n) => { const d = new Date(n * 864e5); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`; };
const N0 = S.dayNum('2026-12-04');
const days = (n) => Array.from({ length: n }, (_, i) => keyOf(N0 + i));

// ---- 3. the sale calendar: from the date only, the same for everyone
{
  const Y = days(364);
  const set = Y.filter((d) => S.salesOn(d).some((x) => x.kind === 'set')), power = Y.filter((d) => S.salesOn(d).some((x) => x.kind === 'power'));
  ok(set.every((d) => [0, 6].includes(S.weekday(S.dayNum(d)))), 'a skin-set sale runs on a weekend only (Saturday and Sunday)');
  const weekends = Y.filter((d) => S.weekday(S.dayNum(d)) === 6).length, saleWeekends = set.filter((d) => S.weekday(S.dayNum(d)) === 6).length;
  ok(Math.abs(saleWeekends / weekends - 0.5) < 0.03 && set.every((d) => S.weekday(S.dayNum(d)) !== 6 || set.includes(keyOf(S.dayNum(d) + 1))), `about one weekend in two (${saleWeekends} of ${weekends}), Saturday and Sunday together`);
  ok(Math.abs(power.length / Y.length - 0.1) < 0.01, `a power sale about one day in ten (${power.length} days in a year)`);
  const sets = Y.map((d) => S.salesOn(d).find((x) => x.kind === 'set')).filter(Boolean);
  ok(sets.every((x) => x.keys.length === 3 && x.off === 0.5 && (x.keys.every((k) => k.startsWith('skin:')) || x.keys.every((k) => k.startsWith('hen:')))), 'a set sale: one themed set of 3 egg skins or 3 hen outfits, at 50% off');
  ok(sets.every((x) => x.keys.every((k) => k.startsWith('skin:') ? E.SKINS[k.slice(5)] && E.SKINS[k.slice(5)].price > 0 : E.HEN_SKINS[k.slice(4)] && !E.HEN_SKINS[k.slice(4)].premium && E.HEN_SKINS[k.slice(4)].price > 0)), 'every item of every set is in the shop for coins (no premium outfit, no trail egg)');
  ok(new Set(sets.map((x) => x.id)).size === S.SALE_SETS.length, `the sets take turns: all ${S.SALE_SETS.length} come round in a year`);
  const xs = Y.map((d) => [d, S.salesOn(d).find((x) => x.kind === 'set')]).filter(([, x]) => x && x.id.startsWith('xmas')); // 2026-12-09 (mykee 11:19: real deadlines): the Christmas sets only 1 December to 6 January
  ok(xs.length > 0 && xs.every(([d]) => { const q = new Date(S.dayNum(d) * 864e5); return q.getUTCMonth() === 11 || (q.getUTCMonth() === 0 && q.getUTCDate() <= 6); }), `the Christmas sets are on sale only in the season (${xs.length} days)`);
  const pw = Y.map((d) => S.salesOn(d).find((x) => x.kind === 'power')).filter(Boolean);
  ok(pw.every((x) => x.keys.length === 2 && new Set(x.keys).size === 2 && x.off === 0.5 && x.keys.every((k) => S.POWER_POOL.includes(k))), 'a power sale: 2 different power-ups or power chicks at 50% off, never all of them');
  ok(S.POWER_POOL.every((k) => k.startsWith('boost:') ? !!E.BOOSTERS[k.slice(6)] : E.CHICK_IDS.includes(k.slice(6))), 'the power pool is the shop\'s power-ups and level chicks');
  ok(sets.every((x) => x.ends === 'Sunday') && pw.every((x) => x.ends === 'tonight') && !/\bsetTimeout|Date\.now|performance\.now/.test(src('sales.js')), 'a sale says "until Sunday" or "until tonight": no countdown, no clock in the rules');
  ok(Y.every((d) => !S.salesOn(d).some((x) => x.kind === 'money')) && S.SALES.money.on === false, 'the money sale is OFF until its store products exist');
  const M = Y.filter((d) => S.salesOn(d, { money: true }).some((x) => x.kind === 'money'));
  ok(M.length >= 22 && M.length <= 26 && M.every((d) => S.salesOn(d, { money: true, web: true }).every((x) => x.kind !== 'money')), `switched on, about two days a month (${M.length} in a year), and never on the web portals`);
  ok(S.salesOn('2026-12-04', { money: true }).concat(...M.map((d) => S.salesOn(d, { money: true }))).filter((x) => x.kind === 'money').every((x) => x.off === 0.5 && S.MONEY_SKUS[x.sku] && E.IAP[x.sku]), 'a money sale: one coin pack or the power bundle at half its dollar price, with its own sale product id');
  // determinism by date
  ok(JSON.stringify(Y.map((d) => S.salesOn(d))) === JSON.stringify(Y.map((d) => S.salesOn(d))) && JSON.stringify(S.salesOn('2026-12-05')) === JSON.stringify(S.salesOn('2026-12-5')), 'the same date gives the same sales, every time and in either day-key form');
  ok(S.salesOn('nonsense').length === 0 && S.salesOn('').length === 0, 'no date, no sale');
  const C = S.calendar('2026-12-04', 30);
  console.log(`     the next 30 days from 2026-12-04: set-sale days ${C.set}, power-sale days ${C.power}, money-sale days ${C.money} (off) | ${C.days.map((x) => x.day.slice(5) + ' ' + x.sales.join(' ')).join('; ')}`);
}
// ---- the price: a real lower price, never under half, no stacking
{
  const w = { ...E.defaultWallet(), coins: 99999 }, day = days(60).find((d) => S.salesOn(d).some((x) => x.kind === 'set')), Sx = S.salesOn(day).find((x) => x.kind === 'set');
  const P = E.salePriceOf(w, Sx.keys[0], day), list = E.saleList(w, Sx.keys[0]);
  ok(P && P.was === list && P.price === list / 2, `on sale: ${Sx.keys[0]} costs ${P && P.price}, the old price ${list} is its real list price`);
  ok(E.salePriceOf(w, Sx.keys[0], keyOf(S.dayNum(day) + 2)) === null, 'the next weekday: back to the list price');
  ok(S.bestPrice(1000, Sx, true).price === 500 && !S.bestPrice(1000, Sx, true).ticket && S.bestPrice(1000, null, true).price === 500 && S.bestPrice(1000, null, true).ticket, 'a sale and the half-price ticket never stack: the sale wins and the ticket is kept');
  ok([50, 100, 375, 2750, 9999].every((L) => S.salePrice(L, 0.9) >= Math.ceil(L / 2) && S.salePrice(L, 0.5) >= L / 2), 'no price ever goes under half of its list price');
  const b = E.buySale({ ...w, coupon: 1 }, Sx.keys[0], day);
  ok(b && b.coins === w.coins - P.price && b.coupon === 1, 'buying on sale pays the sale price and keeps the ticket');
  const wd = { ...E.defaultWallet(), coins: 99999 };
  let stack = false, deals = 0;
  for (const d of days(200)) { const D = E.dailyDeal(wd, d); if (D && !D.done) { deals++; if (S.saleOf(D.key, d)) stack = true; if (D.price < D.was * 0.5) stack = true; } }
  ok(!stack && deals > 150, `Today's Deal is never an item on sale that day and never under half price (${deals} days)`);
  ok(E.buySale(w, 'skin:sunflower', day) === null && E.salePriceOf(Sx.keys[0].startsWith('skin:') ? { ...w, skins: ['classic', Sx.keys[0].slice(5)] } : { ...w, henSkins: ['classic', Sx.keys[0].slice(4)] }, Sx.keys[0], day) === null && E.salePriceOf(w, 'hen:golden', day) === null, 'nothing owned, found or premium can be bought on sale');
}
// ---- 1. the first tastes, the loan, the keep card and the bundle of tried things
{
  const s = { unlocked: 4, wallet: { ...E.defaultWallet(), coins: 0 }, stars: { 1: 3, 2: 3, 3: 3 } };
  ok(DR.FIRST.sample === 3 && DR.FIRST.chick === 5, 'the schedule: a booster sample at the level 3 win, a power chick at the level 5 boss win');
  ok(SP.ways(s, 'd1').sure && SP.SPIN.from === 3 && !SP.open({ unlocked: 3 }) && SP.open(s), 'the Lucky Spin opens at level 4, and its first pull cannot lose');
  DR.startLoan(s, 'dino', 3, 0, 'spin');
  ok(DR.trialSkin(s) === 'dino' && DR.dirState(s).trial.loan === 'spin', 'a loan is worn like a try');
  for (let i = 0; i < 3; i++) { DR.noteResult(s, 4 + i, true, {}); DR.tickTrial(s, 1000 + i); }
  ok(DR.trialSkin(s) === null && DR.dirState(s).keepAsk === 'dino' && DR.dirState(s).ended.some((e) => e.key === 'skin:dino' && e.won === 3), 'after its 3 levels it ends, "Keep it?" waits, and the end is remembered with the levels won with it');
  DR.startTry(s, 'hen', 'santa', 0); for (let i = 0; i < 3; i++) DR.tickTrial(s, 2000);
  const K = DR.triedKeys(s, 'skin:dino');
  ok(K[0] === 'skin:dino' && K.includes('hen:santa'), `the tried things not owned, the one that just ended first (${K.join(' ')})`);
  const B = E.triedBundle(s.wallet, K, '2026-12-08');
  ok(B && B.items.length === 2 && B.price < B.now && B.save === B.now - B.price && B.price >= B.list / 2, `the bundle of tried things: ${B.keys.join(' + ')} for ${B.price} instead of ${B.now} (a true saving of ${B.save})`);
  ok(E.triedBundle(s.wallet, ['skin:dino'], '2026-12-08') === null, 'a bundle needs two tried things or more');
  const rich = { ...s.wallet, coins: B.price }, got = E.buyTriedBundle(rich, K, '2026-12-08');
  ok(got && got.coins === 0 && got.skins.includes('dino') && got.henSkins.includes('santa'), 'buying the bundle owns every piece of it');
  // the missed try: once a week per item, the reason picked by the player's state
  s.stars[3] = 3;
  const m1 = DR.missedPoint(s, { now: 5e9, price: () => 1e9 });
  ok(m1 && m1.key === 'skin:dino' && m1.why === 'won', `the shop points at a missed try he won with first (${m1 && m1.key}, ${m1 && m1.why})`);
  DR.noteMissed(s, m1.key, 5e9);
  const m2 = DR.missedPoint(s, { now: 5e9 + 864e5, price: () => 1e9 });
  ok(m2 && m2.key === 'hen:santa', 'the next visit: the other one (each item at most once a week)');
  DR.noteMissed(s, m2.key, 5e9 + 864e5);
  ok(DR.missedPoint(s, { now: 5e9 + 3 * 864e5 }) === null && DR.missedPoint(s, { now: 5e9 + 8 * 864e5 }) !== null, 'nothing more that week; a week later it may point again');
  const m3 = DR.missedPoint(s, { now: 5e9 + 30 * 864e5, sale: { 'hen:santa': 1 }, price: () => 1e9 });
  ok(m3.key === 'hen:santa' && m3.why === 'sale', 'dynamic: a tried thing on sale today leads');
  const m4 = DR.missedPoint({ ...s, wallet: { ...s.wallet, coins: 99999 } }, { now: 5e9 + 30 * 864e5, price: (k) => (k === 'hen:santa' ? 100 : 1e9) });
  ok(m4.key === 'hen:santa' && m4.why === 'afford', 'dynamic: then one his coins reach now');
  ok(DR.missedPoint({ ...s, stars: {} }, { now: 9e9 }) === null, 'never in the early days');
  // which sale item leads (dynamic): the tried one, then the one his coins almost reach; the prices are not touched
  const ks = ['skin:galaxy', 'skin:pearl', 'hen:santa'], pr = { 'skin:galaxy': 3000, 'skin:pearl': 900, 'hen:santa': 5000 };
  ok(DR.saleOrder(s, ks, (k) => pr[k])[0] === 'hen:santa', 'dynamic: on a sale day the item he tried leads the sale row');
  const fresh = { unlocked: 14, wallet: { ...E.defaultWallet(), coins: 800 }, stars: { 3: 3 } };
  ok(DR.saleOrder(fresh, ks, (k) => pr[k]).join() === 'skin:pearl,skin:galaxy,hen:santa', 'dynamic: with nothing tried, the one his coins almost reach leads');
  ok(DR.saleOrder(fresh, ks, (k) => pr[k]).length === 3 && JSON.stringify(ks) === '["skin:galaxy","skin:pearl","hen:santa"]', 'the order is all that changes: the same items, the calendar untouched');
}
// ---- 2. the Lucky gift box
{
  const mk = () => ({ unlocked: 14, wallet: { ...E.defaultWallet(), coins: 100 }, stars: { 3: 3 }, offers: { sessions: 3 } });
  const lose = (s, lv) => DR.noteResult(s, lv, false, {});
  const ctx = (o = {}) => ({ levelId: 14, now: '2026-12-04', villains: true, loan: 'dino', tried: [], ...o });
  const s = mk(); lose(s, 14);
  ok(DR.giftBox(s, ctx()) === null, 'the first loss: no box (so never on the first session\'s first loss)');
  const first = { unlocked: 1, wallet: E.defaultWallet(), offers: { sessions: 1 } }; lose(first, 1);
  ok(DR.giftBox(first, ctx({ levelId: 1 })) === null, 'a brand-new player\'s very first loss: no box');
  lose(s, 14);
  const g = DR.giftBox(s, ctx());
  ok(g && g.kind === 'boost' && g.id === 'stone', 'the 2nd loss in a row: a gift box (beaten by a villain: the booster that answers him)');
  DR.noteGiftBox(s, 14, '2026-12-04'); lose(s, 14); lose(s, 14);
  ok(DR.giftBox(s, ctx()) === null, 'once per level');
  lose(s, 15); lose(s, 15); ok(!!DR.giftBox(s, ctx({ levelId: 15 })), 'another level: another box'); DR.noteGiftBox(s, 15, '2026-12-04');
  lose(s, 16); lose(s, 16); ok(DR.giftBox(s, ctx({ levelId: 16 })) === null && DR.GIFT_BOX.perDay === 2, 'two a day at most');
  ok(!!DR.giftBox(s, ctx({ levelId: 16, now: '2026-12-05' })), 'the next day it can come again');
  // dynamic contents (the rules' section 6)
  const c = mk(); for (let i = 0; i < 8; i++) DR.noteResult(c, 20 + i, true, {}); lose(c, 30); lose(c, 30);
  const gl = DR.giftBox(c, ctx({ levelId: 30 }));
  ok(gl && gl.kind === 'loan' && gl.id === 'dino' && gl.n === DR.GIFT_BOX.loanLevels, 'cruising (most of his last levels won): a skin loan for the next 2 levels');
  const t = mk(); lose(t, 14); lose(t, 14);
  const gc = DR.giftBox(t, ctx({ villains: false, thorns: true, tried: [{ key: 'skin:galaxy', price: 3000 }] }));
  ok(gc && gc.kind === 'coins' && gc.n === DR.GIFT_BOX.coins, 'short of a thing he tried (no villain beat him): a few coins');
  const gb = DR.giftBox(t, ctx({ villains: false, thorns: true, tried: [] }));
  ok(gb && gb.kind === 'boost' && gb.id === 'snips', 'nothing tried, lost to thorns: the booster that answers thorns');
  ok(DR.giftBox(t, ctx({ villains: false, thorns: true, tried: [{ key: 'skin:galaxy', price: 50 }] })).kind === 'boost', 'a tried thing his purse already reaches: no coins (a booster)');
  // the box is free help: one allowance, next try only, never doubled
  ok(/const box = !earlyDays\(\) && helpOk\(\) \? DR\.giftBox\(/.test(MAIN) && /helpUse\('gift box'\)/.test(MAIN), 'main.js: the box opens only inside the day\'s free-help allowance, and counts in it');
  ok(/G\.giftBox\.kind === 'boost'\) lend\(/.test(MAIN) && !/giftBox[^\n]*double/i.test(MAIN), 'main.js: its booster is lent for the next try (never in the bag), and nothing doubles it');
}
// ---- 6. static and dynamic: static values never read the player; dynamic choices change with the model
{
  const day = days(60).find((d) => S.salesOn(d).length);
  const players = {
    spender: { unlocked: 33, wallet: { ...E.defaultWallet(), coins: 9000, payer: true, noAds: true, skins: ['classic', 'dino', 'lava', 'pearl'] }, offers: { ads: 0 }, dir: { spent: { all: 9000 } } },
    saver: { unlocked: 33, wallet: { ...E.defaultWallet(), coins: 40 }, offers: { ads: 40 } },
    looks: { unlocked: 33, wallet: { ...E.defaultWallet(), henSkins: ['classic', 'santa', 'elf', 'pirate'] }, offers: { ads: 2 } },
    power: { unlocked: 33, wallet: { ...E.defaultWallet(), chicks: ['bomb', 'glue', 'decoy'], owned: { stone: 5, time: 5 } }, offers: { ads: 2 } },
  };
  const tastes = Object.values(players).map((p) => BR.model(p).taste);
  ok(new Set(tastes).size >= 2, `the four players really differ (${Object.keys(players).map((k, i) => k + ':' + tastes[i]).join(' ')})`);
  const keys = ['skin:galaxy', 'hen:miner', 'boost:stone', 'chick:thunder'];
  const sig = (p) => JSON.stringify({ sale: S.salesOn(day), list: keys.map((k) => S.bestPrice(E.saleList(E.defaultWallet(), k), S.saleOf(k, day)).price), odds: SP.wheel(p).map((o) => [o.id, o.pct]), caps: [DR.GIFT_BOX.perDay, DR.GIFT_BOX.at, SP.SPIN.loan] });
  ok(new Set(Object.values(players).map(sig)).size === 1, 'static: prices, sale days and discounts, the Spin\'s odds and the gift box caps are the same for a spender, a saver, a looks lover and a power lover');
  const PAY = /\bcoins\b|payer|noAds|premium|collector|\.ads\b|spent/;
  ok(!PAY.test(src('sales.js')), 'sales.js reads nothing about the player at all');
  const fn = (file, name) => { const t = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8'), i = t.indexOf(name); return i < 0 ? '' : t.slice(i, t.indexOf('\n}', i)); };
  ok(['export const odds', 'export const table', 'export function roll(', 'export function rollSmall(', 'export const stage'].every((n) => { const b = fn('spin.js', n); return b && !PAY.test(b.split('\n')[0]); }), 'the Spin\'s odds, rolls and stage read no coins, purchase, Premium or video');
  ok(['export function dailyDeal(', 'export function salePriceOf(', 'export function triedBundle('].every((n) => { const b = fn('economy.js', n); return b && !/payer|noAds|\.ads\b|spent/.test(b); }), 'the deal, the sale price and the tried bundle read no purchase, Premium or video (only what is owned)');
  // dynamic: the same moment, two models, two answers (and the reason is logged by main.js through the Brain's why)
  ok(JSON.stringify(DR.tasteOrder(4, BR.model(players.looks).taste)) !== JSON.stringify(DR.tasteOrder(4, BR.model(players.power).taste)), 'dynamic: which try comes next follows the player\'s taste');
  ok(/BR\.why\(save, 'gift'/.test(MAIN) && /BR\.why\(save, 'taste'/.test(MAIN) && /BR\.why\(save, 'missed'/.test(MAIN) && /BR\.why\(save, 'sale'/.test(MAIN), 'main.js logs every dynamic choice (gift box, taste, missed try, sale order) to the Brain\'s trace');
}
// ---- difficulty untouched: a level plays the same with and without a sale, a gift box, a loan
{
  const base = { unlocked: 14, wallet: E.defaultWallet(), stars: { 3: 3 }, adapt: true };
  const gift = JSON.parse(JSON.stringify(base)); DR.noteResult(gift, 14, false, {}); DR.noteResult(gift, 14, false, {}); DR.noteGiftBox(gift, 14, '2026-12-05'); DR.startLoan(gift, 'dino', 2, 0, 'gift');
  const plain = JSON.parse(JSON.stringify(base)); DR.noteResult(plain, 14, false, {}); DR.noteResult(plain, 14, false, {});
  for (const x of [gift, plain]) { PAC.result(x, { id: 14, won: false }); PAC.result(x, { id: 14, won: false }); }
  const h1 = PAC.aggroFor(gift, { levelId: 14, mode: 'medium' }), h2 = PAC.aggroFor(plain, { levelId: 14, mode: 'medium' });
  ok(JSON.stringify(h1) === JSON.stringify(h2), `the heat of the level is the same with a gift box and a loan as without (${h1.why})`);
  const play = (heat) => {
    const L = PAC.dealLevel(LEVELS.find((l) => l.id === 14), heat), sim = new Sim(L, { mode: 'medium', aggro: heat.k }), log = [];
    let r = 99; const rnd = () => ((r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let s = 0; s < 12 / DT && sim.state === 'play'; s++) { if (s % 20 === 0) for (const rg of sim.rings) if (!rg.motor) rg.target = rg.body.getAngle() + (rnd() - 0.5); sim.step(); for (const e of sim.events) log.push(e.type + '@' + e.t.toFixed(3)); sim.events.length = 0; }
    return log.join('|') + sim.state;
  };
  ok(play(h1) === play(h2), 'and it plays out the same: the same events, a sale day or not (sales.js is never read by the sim or the Pacer)');
  ok(!/sales\.js|giftBox|\.box\b/.test(readFileSync(new URL('../src/engine/pacer.js', import.meta.url), 'utf8') + readFileSync(new URL('../src/sim/sim.js', import.meta.url), 'utf8')), 'the Pacer and the sim read no sale and no gift box');
}
// ---- what the player sees is wired (Part 2): the odds page says the truth about the real win rate
{
  ok(/first pull of each day/i.test(MAIN) && /more often than/i.test(MAIN), 'the odds page says the first pull of each day wins and why the real win rate is better than the stated one');
  ok(/SP\.stage\(save\)/.test(MAIN), 'the odds page shows the player\'s own stage');
}
console.log(bad ? `\n${bad} FAILED` : '\nall sales checks passed');
process.exit(bad ? 1 : 0);
