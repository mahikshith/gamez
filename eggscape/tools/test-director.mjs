// The Director's rules (src/director.js): node tools/test-director.mjs
import * as DR from '../src/director.js';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const DAY = 864e5, T0 = Date.UTC(2026, 10, 20, 10);
const mk = (o = {}) => ({ unlocked: 12, wallet: { coins: 0, skins: ['classic'], owned: {} }, offers: { ads: 0 }, ...o });
const ctx = (o = {}) => ({ levelId: 12, now: T0, nearMiss: false, timeout: false, thorns: true, villains: true, chickLevel: true, lockedChick: { id: 'bomb', name: 'Bomb Chick' }, owned: {}, adReady: true, ...o });

{ // the ladder
  const s = mk();
  DR.noteResult(s, 12, false, { saved: 0 });
  ok(DR.failHelp(s, ctx()) === null, '1st loss, not close: nothing but Retry');
  s.wallet.coins = 500;
  const n = DR.failHelp(s, ctx({ nearMiss: true }));
  ok(n && n.kind === 'buyBoost' && n.id === 'golden', '1st loss, one egg short, has coins: the Golden Shell for coins');
  DR.noteResult(s, 12, false, {});
  const f = DR.failHelp(s, ctx());
  ok(f && f.kind === 'trialChick' && f.id === 'bomb', '2nd loss: a locked chick to try free');
  DR.noteTrial(s, 12, f, T0);
  ok(DR.failHelp(s, ctx()) === null, '2nd loss again after the freebie: nothing new');
  DR.noteResult(s, 12, false, {});
  const b = DR.failHelp(s, ctx({ timeout: true }));
  ok(b && b.kind === 'buyBoost' && b.id === 'time', '3rd loss, out of time: the Slow Fuse for coins');
  s.wallet.coins = 0;
  const a = DR.failHelp(s, ctx());
  ok(a && a.kind === 'adBoost', '3rd loss, no coins: the booster for a video');
  ok(DR.failHelp(s, ctx({ owned: { snips: 2 } })) === null, 'owns the right booster: no sale (the intro card offers it)');
  ok(DR.frustration(s, 12) > 0.5, 'three losses in a row: frustrated (no ad breaks)');
}
{ // freebies are rationed
  const s = mk();
  for (const lv of [20, 21, 22]) { DR.noteResult(s, lv, false, {}); DR.noteResult(s, lv, false, {}); }
  const h1 = DR.failHelp(s, ctx({ levelId: 20 })); DR.noteTrial(s, 20, h1, T0);
  const h2 = DR.failHelp(s, ctx({ levelId: 21 })); DR.noteTrial(s, 21, h2, T0);
  ok(h1.kind === 'trialChick' && h2.kind === 'trialBoost', 'a chick is tried free once, then a booster');
  const h3 = DR.failHelp(s, ctx({ levelId: 22 }));
  ok(!h3 || (h3.kind !== 'trialChick' && h3.kind !== 'trialBoost'), 'two freebies a day at most');
  const h4 = DR.failHelp(s, ctx({ levelId: 22, now: T0 + DAY }));
  ok(h4 && h4.kind === 'trialBoost', 'next day: freebies again');
}
{ // skin trials
  const s = mk({ unlocked: 10 });
  let gift = null, wins = 0;
  while (!gift && wins < 20) { DR.noteResult(s, 30 + wins, true, {}); gift = DR.winGift(s, { rand: () => 0 }); wins++; }
  ok(gift && wins >= 5 && wins <= 8, `a skin trial after ${wins} wins`);
  DR.startSkinTrial(s, gift.id, T0, () => 0);
  ok(DR.trialSkin(s) === gift.id, 'the trial skin is worn');
  ok(DR.winGift(s) === null, 'no second gift while one runs');
  DR.tickTrial(s); DR.tickTrial(s);
  ok(DR.tickTrial(s) === gift.id && DR.trialSkin(s) === null, 'it ends after 3 levels');
  const n = DR.homeNudge(s, { now: T0 });
  ok(n && n.kind === 'keep' && n.id === gift.id, 'home asks: keep it?');
  DR.clearKeepAsk(s);
  ok(!DR.homeNudge(s, { now: T0 }) || DR.homeNudge(s, { now: T0 }).kind !== 'keep', 'asked once');
}
{ // welcome back and "you can afford"
  const s = mk();
  DR.noteSeen(s, T0);
  ok(DR.homeNudge(s, { now: T0 + DAY }) === null, 'one day away: nothing');
  const w = DR.homeNudge(s, { now: T0 + 3 * DAY });
  ok(w && w.kind === 'welcome', 'three days away: a welcome-back gift');
  DR.noteNudge(s, w, T0 + 3 * DAY); DR.noteSeen(s, T0 + 3 * DAY);
  s.wallet.coins = 400;
  const a = DR.homeNudge(s, { now: T0 + 3 * DAY, chicks: [{ id: 'bomb', name: 'Bomb Chick', price: 350 }] });
  ok(a && a.kind === 'afford' && a.item === 'chick:bomb', 'coins reach a locked chick: say so');
  DR.noteNudge(s, a, T0 + 3 * DAY);
  const a2 = DR.homeNudge(s, { now: T0 + 3 * DAY, chicks: [{ id: 'bomb', name: 'Bomb Chick', price: 350 }] });
  ok(!a2 || a2.item !== 'chick:bomb', 'only once per item');
}
{ // spend tracking and the profile
  const s = mk();
  DR.noteSpend(s, 250, 'store'); DR.noteSpend(s, 200, 'fail');
  ok(DR.profile(s).segment === 'spender', 'coin spender spotted');
  s.wallet.payer = true;
  ok(DR.profile(s).segment === 'payer', 'payer first');
  DR.noteResult(s, 5, false, {}); DR.noteResult(s, 5, false, {}); DR.noteResult(s, 5, false, {});
  s.wallet.coins = 0;
  const h = DR.failHelp(s, ctx({ levelId: 5, chickLevel: false }));
  ok(!h || h.kind !== 'adBoost', 'a payer is not sent to ads for help');
}
{ // the win streak and the rewind price
  const s = mk({ unlocked: 10 });
  DR.noteResult(s, 40, true, {});
  ok(DR.hotBoosts(s).length === 0, 'one win: no streak boosters yet');
  DR.noteResult(s, 41, true, {});
  ok(DR.hotBoosts(s).join() === 'stone', 'two in a row: a free Stone shell');
  DR.noteResult(s, 42, true, {});
  ok(DR.hotBoosts(s).join() === 'golden,snips', 'three in a row: two boosters, the shelf turning (2026-12-15 mykee: not always Stone + Sponge)');
  { // 2026-12-15 the streak boosters turn through the whole shelf; the counts stay the HOT table's (1, 2, 3: no more than before)
    const seen = new Set(), cnt = (n) => DR.hotBoostsAt(n).length;
    for (let n = 2; n < 12; n++) DR.hotBoostsAt(n).forEach((b) => seen.add(b));
    ok(DR.HOT_POOL.every((b) => seen.has(b)), `every booster of the pool comes up in a long streak (${[...seen].join(', ')})`);
    ok(cnt(2) === 1 && cnt(3) === 2 && cnt(4) === 2 && cnt(5) === 3 && cnt(9) === 3, 'as many as before: 1 at two wins, 2 at three, 3 from five');
    ok([2, 3, 4, 5, 6, 7, 8].every((n) => new Set(DR.hotBoostsAt(n)).size === DR.hotBoostsAt(n).length), 'never the same booster twice in one gift');
  }
  DR.noteResult(s, 43, false, {});
  ok(DR.hotBoosts(s).length === 0 && DR.hotLost(s) === 3, 'a loss ends it (and remembers it)');
  DR.keepHot(s);
  ok(DR.hotCount(s) === 3, 'a rewind brings it back');
  DR.noteResult(s, 43, false, {}); DR.noteResult(s, 43, false, {});
  DR.keepHot(s);
  ok(DR.hotCount(s) === 0, 'an old streak is not brought back by a later rewind');
  ok(DR.hotBoosts(mk({ unlocked: 3 })).length === 0, 'no streak boosters in the first levels');
  ok(DR.rewindPrice(0) === 650 && DR.rewindPrice(1) === 950 && DR.rewindPrice(9) === 1450, 'rewind price climbs, then holds (2026-12-05: from the Mint, in wins: 650 / 950 / 1450, was 300 / 600 / 1000)');
}
{ // the early days: nothing sold before level 3 is won (any mode)
  ok(DR.earlyDays({ stars: {} }) && DR.earlyDays({}) && DR.earlyDays({ stars: { 1: 3, 2: 3 } }), 'a new player, or L1-L2 won: early days');
  ok(!DR.earlyDays({ stars: { 3: 1 } }) && !DR.earlyDays({ stars: { e3: 2 } }) && !DR.earlyDays({ stars: { h3: 1 } }), 'level 3 won in any mode: the shop and offers may show');
  ok(DR.SELL_AFTER === 3, 'the gate sits at level 3');
}
{ // tastes: a free try of a store item at a win, in a fixed rotation (0.8.9)
  const CH = [{ id: 'bomb', name: 'Boom Chick', price: 450 }, { id: 'freeze', name: 'Frost Chick', price: 400 }];
  const win = (s, lv, o = {}) => { DR.noteResult(s, lv, true, {}); DR.tickTrial(s); const T = DR.winTaste(s, { levelId: lv, boss: lv % 5 === 0, chicks: CH, rand: () => 0, ...o }); if (T) DR.startTaste(s, T, T0, () => 0); return T; };
  const s = mk({ unlocked: 1 });
  // 2026-12-04 THE FIRST TASTES (the accepted rules, section 1): the level 3 win lends a booster sample, the level 5 boss
  // win gives a power chick to try, then the rotation (it used to start with an egg skin at level 5: the egg's first
  // taste is now the Lucky Spin's first pull, spin.js)
  const { BOOSTERS } = await import('../src/economy.js'); const top = Math.max(...Object.values(BOOSTERS).map((b) => b.price));
  const e1 = win(s, 1), e2 = win(s, 2), t3 = win(s, 3), e4 = win(s, 4);
  ok(e1 === null && e2 === null && e4 === null, 'no taste at levels 1, 2 and 4');
  ok(t3 && t3.kind === 'boost' && t3.first === 'sample' && BOOSTERS[t3.id].price === top, `the level 3 win: a booster sample for level 4, the dearest the bag has none of (${t3 && t3.id})`);
  ok(DR.dirState(s).tasteN === 0 && DR.dirState(s).first.s === 1 && DR.winTaste(s, { levelId: 3, chicks: CH }) === null, 'the sample is outside the rotation, and comes once');
  const t1 = win(s, 5);
  ok(t1 && t1.kind === 'chick' && t1.id === 'freeze' && t1.first === 'chick', 'the level 5 boss win: the cheapest locked power chick to try in the next level');
  ok(DR.trialChick(s) === 'freeze', 'the chick is open for the next level');
  ok(DR.dirState(s).winsToSkin === 4 && DR.dirState(s).tasteN === 1, 'the counter winds up to 4..6: the rotation goes on from there');
  let got = [], lv = 6;
  while (got.length < 3 && lv < 40) { const T = win(s, lv++); if (T) got.push(T); }
  ok(got.map((T) => T.kind).join() === 'hen,chick,boost', `then the rotation: ${got.map((T) => T.kind).join()}`);
  ok(got[0].id === 'farmer' && !got.some((T) => T.kind === 'hen' && T.id === 'golden'), 'the cheapest outfit, never a premium one');
  ok(got[1].id === 'bomb', 'the next locked chick (the Frost Chick was tried)');
  ok(got[2].id !== t3.id && Object.keys(BOOSTERS).filter((k) => k !== t3.id).every((k) => BOOSTERS[k].price <= BOOSTERS[got[2].id].price), `the dearest booster not sampled before (${got[2].id})`);
  { // dynamic (the rules' section 6): the player's taste orders the rotation, never when a try comes
    ok(DR.tasteOrder(1, 'looks').slice(0, 2).join() === 'hen,skin' && DR.tasteOrder(2, 'power').slice(0, 2).join() === 'chick,boost' && DR.tasteOrder(1, 'mixed').join() === 'hen,chick,boost,skin', 'a looks lover gets the egg and outfit tries first, a power user the chick and booster tries; a mixed taste keeps the rotation');
    const a = mk({ unlocked: 20 }), b = mk({ unlocked: 20 });
    for (const x of [a, b]) Object.assign(DR.dirState(x), { tasteN: 2, winsToSkin: 0 });
    const ta = DR.winTaste(a, { levelId: 20, chicks: CH, taste: 'looks' }), tb = DR.winTaste(b, { levelId: 20, chicks: CH, taste: 'power' });
    ok(ta && tb && ta.kind === 'skin' && tb.kind === 'chick', `the same moment, two players: a looks lover tries an egg (${ta && ta.kind}), a power user a chick (${tb && tb.kind})`);
    for (const x of [a, b]) DR.dirState(x).winsToSkin = 3;
    ok(DR.winTaste(a, { levelId: 21, chicks: CH, taste: 'looks' }) === null && DR.winTaste(b, { levelId: 21, chicks: CH, taste: 'power' }) === null, 'and when the next try comes is the same for both (static)');
  }
  { const c = mk({ unlocked: 12 }), D = DR.dirState(c); D.tasteN = 2; D.winsToSkin = 0; DR.startTaste(c, { kind: 'chick', id: 'freeze', name: 'Frost Chick' }, T0, () => 0);
    ok(DR.trialChick(c) === 'freeze', 'a chick on trial is open'); DR.tickTrial(c); DR.tickTrial(c); DR.tickTrial(c);
    ok(DR.trialChick(c) === null && !DR.homeNudge(c, { now: T0 }), 'after 3 levels it is locked again, and nothing asks'); }
  const gaps = []; let since = 0;
  for (let i = 0; i < 40; i++) { since++; const T = win(s, 40 + i); if (T) { gaps.push(since); since = 0; } }
  ok(gaps.length > 0 && gaps.every((g) => g >= 4 && g <= 6), `one taste every 4 to 6 wins (${gaps.join(',')})`);
  const seen = DR.dirState(s).trials;
  ok(new Set(seen.skins).size === seen.skins.length && new Set(seen.hens).size === seen.hens.length && new Set(seen.chicks).size === seen.chicks.length, 'each item once');
}
{ // skip rules: a kind still running or asking "Keep it?" is passed over; a chick only where the next level can use one
  const s = mk({ unlocked: 10 });
  const set = (o) => Object.assign(DR.dirState(s), o); // (dirState rebuilds save.dir: set it fresh each time)
  set({ tasteN: 4, winsToSkin: 0, trial: { id: 'dino', left: 2, from: T0 } });
  const T = DR.winTaste(s, { levelId: 20, chicks: [] });
  ok(T && T.kind === 'hen', 'egg skin running: the hen outfit instead');
  set({ tasteN: 2 });
  const C = DR.winTaste(s, { levelId: 20, chicks: [] });
  ok(C && C.kind === 'boost', 'no chick the next level can use: a booster instead');
  set({ trial: null, keepAsk: 'dino', tasteN: 0 });
  ok(DR.winTaste(s, { levelId: 20, chicks: [] }).kind === 'hen', 'a "Keep it?" pending: no new egg skin');
}
{ // a player who owns everything gets nothing
  const { SKINS, HEN_SKINS, BOOSTERS } = await import('../src/economy.js');
  const s = mk({ unlocked: 30, wallet: { coins: 0, skins: Object.keys(SKINS), henSkins: Object.keys(HEN_SKINS), owned: Object.fromEntries(Object.keys(BOOSTERS).map((b) => [b, 2])) } });
  Object.assign(DR.dirState(s), { winsToSkin: 0, tasteN: 1 });
  ok(DR.winTaste(s, { levelId: 30, chicks: [] }) === null, 'owns everything: no taste');
}
// ---- 0.8.21 spend821: "Retry with", the savings goal, and the spend prompt's pick and its gate
{
  const BR = await import('../src/brain.js'), E = await import('../src/economy.js');
  const won3 = { 1: 3, 2: 3, 3: 3, 4: 2, 5: 3, 6: 1, 7: 2, 8: 3, 9: 3, 10: 2, 11: 3, 12: 2, 13: 3 };
  const mk2 = (coins = 2000, o = {}) => ({ unlocked: 14, stars: won3, dir: { recent: [], att: {}, spent: { all: 0, by: {} }, hot: 0 }, offers: { sessions: 4, ads: 2, firstDay: T0 - 20 * DAY }, ...o, wallet: { ...E.defaultWallet(), coins } });
  // Retry with: the booster that answers the loss, its normal price, not when owned or already the help
  const s = mk2(900); DR.noteResult(s, 12, false, { saved: 0 });
  const R = DR.retryWith(s, ctx({ thorns: true, nearMiss: false }));
  ok(R && R.id === 'snips' && R.price === E.BOOSTERS.snips.price && R.can, `Retry with: thorns lost it -> the Snips at its shop price (${R && R.price})`);
  ok(DR.retryWith(s, ctx({ timeout: true })).id === 'time', 'out of time -> the Slow fuse is SOLD (only the Pacer never gives it)');
  ok(DR.retryWith(s, ctx({ owned: { snips: 1 } })) === null, 'owned: nothing to sell (the level card arms it)');
  ok(DR.retryWith(s, ctx({ help: { kind: 'buyBoost', id: 'snips' } })) === null, 'the help row already offers it: not twice');
  ok(DR.retryWith(mk2(100), ctx()) === null, 'no loss on this level: nothing');
  { const p = mk2(100); DR.noteResult(p, 12, false, { saved: 0 }); const r = DR.retryWith(p, ctx()); ok(r && !r.can, 'short of coins: shown, its tap opens Get more coins (can false)'); }
  { const e = mk2(900, { stars: { 1: 3 } }); DR.noteResult(e, 12, false, { saved: 0 }); ok(DR.retryWith(e, ctx()) === null, 'never in the early days (level 3 not won)'); }
  // the savings goal
  const g = mk2(500); DR.setGoal(g, 'hen:santa');
  ok(DR.goalOf(g).key === 'hen:santa' && DR.setGoal(g, 'boost:stone') === null && DR.goalOf(g) === null, 'a goal is a look or a chick; anything else clears it');
  // the prompt's pick: the goal once reached, else a looked-at / tried / favoured thing the purse reaches, dearest first
  const items = [{ key: 'skin:dino', kind: 'skin', price: 900 }, { key: 'hen:santa', kind: 'hen', price: 1250 }, { key: 'chick:bomb', kind: 'chick', price: 2250 }, { key: 'set:x', kind: 'set', price: 100 }];
  const p1 = mk2(1300); DR.setGoal(p1, 'skin:dino');
  ok(DR.promptFor(p1, { items, taste: 'power' }).key === 'skin:dino' && DR.promptFor(p1, { items, taste: 'power' }).why === 'goal', 'the goal reached leads, whatever the taste');
  const p2 = mk2(1300);
  ok(DR.promptFor(p2, { items, taste: 'looks' }).key === 'hen:santa', 'looks taste: the dearest look the purse reaches');
  ok(DR.promptFor(p2, { items, taste: 'power' }) === null, 'power taste and no chick within reach: nothing');
  ok(DR.promptFor(p2, { items, taste: 'power', looks: { 'skin:dino': 1 } }).why === 'looked', 'a look he held in the shop counts');
  ok(DR.promptFor(mk2(50), { items, taste: 'looks' }) === null && DR.promptFor(mk2(5000, { stars: { 1: 3 } }), { items, taste: 'looks' }) === null, 'nothing within reach, or the early days: nothing');
  { const k = mk2(1300); DR.dirState(k).keepAsk = 'lava'; ok(DR.promptFor(k, { items, taste: 'looks' }) === null, 'a free try just ended: the Keep card is the one ask, the prompt waits'); DR.clearKeepAsk(k); ok(DR.promptFor(k, { items, taste: 'looks' }).key === 'hen:santa', 'and it comes once the Keep card is answered'); }
  // the gate: once per thing, never early, never in play, backing off after "Later"
  const q = mk2(1300), c = { id: 'prompt', key: 'hen:santa', price: 1250 };
  ok(BR.spendPick(q, 'play', [c], { now: T0 }).pick === null, 'never during play');
  ok(BR.spendPick(mk2(1300, { stars: { 1: 3 } }), 'win', [c], { now: T0, visit: 'e' }).pick === null, 'never before level 3 is won');
  ok(!!BR.spendPick(q, 'win', [c], { now: T0, visit: 'win:1' }).pick, 'a win, past the early days: it may show');
  BR.spendNote(q, 'show', { id: 'prompt', key: 'hen:santa', visit: 'win:1' }, T0); BR.spendNote(q, 'no', { id: 'prompt', key: 'hen:santa' }, T0);
  BR.note(q, 'level'); BR.note(q, 'level'); BR.note(q, 'level');
  ok(BR.spendPick(q, 'home', [c], { now: T0 + DAY, visit: 'home:2' }).pick === null, 'the same thing is never asked twice (after "Later" too)');
  const c2 = { id: 'prompt', key: 'skin:dino', price: 900 }, q2 = mk2(1300);
  BR.spendNote(q2, 'show', { id: 'prompt', key: 'hen:santa', visit: 'v1' }, T0); BR.spendNote(q2, 'no', { id: 'prompt', key: 'hen:santa' }, T0);
  ok(BR.spendPick(q2, 'home', [c2], { now: T0, visit: 'v2' }).pick === null, 'right after a "Later": the next thing waits (backing off)');
  BR.note(q2, 'level');
  ok(!!BR.spendPick(q2, 'home', [c2], { now: T0, visit: 'v3' }).pick, '... and a level later another thing may show');
}
{ // 2026-12-05 (mykee 11:13): an owned chick, or one on a free try, fills its meter CHARGE.own times faster; the sim gets
  // it as a start option (opts.stkFast) and keeps it in its state (rewind, the planner)
  const { Sim, DT } = await import('../src/sim/sim.js'), { LEVELS } = await import('../src/data/levels.js'), { CHARGE } = await import('../src/data/strikes.js');
  const L = LEVELS.find((l) => l.id === 12), run = (o, secs = 6) => { const s = new Sim(L, { mode: 'medium', strike: 'freeze', ...o }); for (let i = 0; i < secs / DT; i++) { s.step(); s.events.length = 0; } return s; };
  const a = run({}), f = run({ stkFast: true });
  ok(a.stk.on && a.stk.m > 0 && Math.abs(f.stk.m / a.stk.m - CHARGE.own) < 0.02 && CHARGE.own === 1.5, `owned / trial: ${CHARGE.own}x the fill (${a.stk.m.toFixed(3)} -> ${f.stk.m.toFixed(3)})`);
  const z = run({ stkFast: true, strike: null });
  ok(z.stk.fast === 1, 'no chick: nothing fast');
  const back = Sim.fromState(L, f.fullState(), f.opts);
  ok(back.stk.fast === CHARGE.own && !!JSON.stringify(f.fullState()).includes('"fast":1.5'), 'the speed is in the snapshot (fullState / fromState)');
  f.stkEquip('freeze', false); ok(f.stk.fast === 1, 'a lent chick picked instead: today\'s speed');
  const DRSRC = (await import('node:fs')).readFileSync(new URL('../src/director.js', import.meta.url), 'utf8'), PA = (await import('node:fs')).readFileSync(new URL('../src/engine/pacer.js', import.meta.url), 'utf8');
  ok(!/stkFast|CHARGE\.own/.test(PA), 'the Pacer never reads it');
}
{ // 2026-12-18 the Christmas hen: a gift for 6 finished levels (was a day), once per player, then its own goodbye card
  const s = mk({ wallet: { coins: 0, skins: ['classic'], owned: {}, henSkins: ['classic'] } }), G = DR.XMAS_GIFT;
  ok(G.levels >= 6 && G.levels <= 7, 'the gift lasts 6-7 levels');
  ok(DR.giftHen(s, G.hen, G.levels, T0) && DR.trialHen(s) === G.hen, 'the gift is worn at once');
  ok(!DR.giftHen(s, G.hen, G.levels, T0 + 1), 'only once per player');
  ok(!DR.henExpire(s, T0 + 9e12) && DR.trialHen(s) === G.hen, 'no clock: time alone does not end it');
  for (let i = 0; i < G.levels - 1; i++) DR.tickTrial(s, T0 + 1000);
  ok(DR.trialHen(s) === G.hen, 'still worn one level before the end');
  DR.tickTrial(s, T0 + 2000);
  ok(DR.trialHen(s) === null, 'gone after its levels');
  const n = DR.homeNudge(s, { now: T0 + 3000 });
  ok(n && n.kind === 'keep' && n.what === 'hen' && n.id === G.hen && n.gift, 'home: the gift\'s own goodbye card');
  DR.clearKeepAsk(s, 'hen'); DR.setWish(s, 'hen:' + G.hen);
  ok(!DR.homeNudge(s, { now: T0 + 4000, wishPrice: 1250 }), 'saving for it: nothing while the coins are short');
  s.wallet.coins = 1300;
  const w = DR.homeNudge(s, { now: T0 + 5000, wishPrice: 1250 });
  ok(w && w.wish && w.id === G.hen, 'saved enough: home says so');
  ok(!DR.giftHen(s, G.hen, G.levels, T0 + 6000), 'not given again after it went');
}
console.log(bad ? `${bad} FAILED` : 'all director checks passed');
process.exit(bad ? 1 : 0);
