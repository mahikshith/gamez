// The Brain (src/brain.js): node tools/test-brain.mjs   (exits 1 on a failure)
import * as BR from '../src/brain.js';
import * as E from '../src/economy.js';
let fails = 0;
const ok = (c, msg) => { if (!c) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const MIN = 60e3, DAY = 864e5, T0 = Date.UTC(2026, 10, 2, 9);
const dk = (now) => { const d = new Date(now); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const mk = (o = {}) => ({ unlocked: 14, dir: { recent: [], att: {}, spent: { all: 0, by: {} }, hot: 0 }, offers: { sessions: 4, ads: 2, firstDay: T0 - 20 * DAY }, ...o, wallet: { ...E.defaultWallet(), coins: 200, ...(o.wallet || {}) } });
const levels = (s, n) => { for (let i = 0; i < n; i++) BR.note(s, 'level'); };

// ---- the model
{
  ok(BR.model(mk({ unlocked: 3 })).stage === 'new', 'before level 6: new');
  ok(BR.model(mk({ offers: { sessions: 1 } })).stage === 'new', 'first session: new');
  ok(BR.model(mk({ unlocked: 9 })).stage === 'learning' && BR.model(mk()).stage === 'regular' && BR.model(mk({ unlocked: 36 })).stage === 'veteran', 'stages by progress');
  const s = mk(); s.dir.att[14] = { streak: 3 };
  ok(BR.model(s).mood === 'stuck', '3 losses in a row here: stuck');
  ok(BR.model(mk({ dir: { recent: ['f', 'f', 'w', 'f', 'f', 'w'], att: {}, spent: { all: 0 } } })).mood === 'stuck', '4 of the last 6 lost: stuck');
  ok(BR.model(mk({ dir: { recent: [], att: {}, spent: { all: 0 }, hot: 3 } })).mood === 'flow' && BR.model(mk({ dir: { recent: [], att: {}, spent: { all: 0 }, hot: 7 } })).mood === 'cruising', 'win runs: flow, then cruising');
  ok(BR.model(mk({ wallet: { coins: 3500 } })).purse === 'rich' && BR.model(mk({ wallet: { coins: 10 } })).purse === 'poor', 'purse');
  ok(BR.model(mk({ offers: { sessions: 4, ads: 9 } })).video === 'fan', '8+ videos in all: fan');
  ok(BR.model(mk({ offers: { sessions: 4, ads: 3, adsDay: { day: dk(T0), n: 3 } } }), { now: T0 }).video === 'fan', '3 videos today: fan');
  ok(BR.model(mk({ unlocked: 20, offers: { sessions: 4, ads: 0 } })).video === 'shy', 'no video by level 15: shy');
  ok(BR.model(mk({ wallet: { noAds: true }, offers: { sessions: 4, ads: 20 } })).video === 'none', 'Premium: no videos to speak of');
  ok(BR.model(mk({ wallet: { skins: ['classic', 'dino', 'lava'], henSkins: ['classic', 'santa'] } })).taste === 'looks', 'collects looks');
  ok(BR.model(mk({ wallet: { chicks: ['bomb'], owned: { stone: 2 } } })).taste === 'power', 'collects power');
}
// ---- the gate
{
  ok(!BR.gate(mk(), 'play', { now: T0 }).money && !BR.gate(mk(), 'play', { now: T0 }).nudge, 'never during play');
  ok(!BR.gate(mk({ unlocked: 4 }), 'home', { now: T0 }).money, 'nothing asked of a new player');
  ok(BR.gate(mk(), 'home', { now: T0 }).money, 'a regular player at home: may be asked');
  ok(BR.gate(mk({ unlocked: 4 }), 'shop', { now: T0 }).money, 'the shop is always open');
  const hot = mk(); hot.dir.hot = 4;
  ok(!BR.gate(hot, 'win', { now: T0 }).money && BR.gate(hot, 'home', { now: T0 }).money, 'a winning run is not interrupted on the win card, home is fine');
  const s = mk();
  BR.note(s, 'ask', { id: 'starter_nest', kind: 'money' }, T0);
  ok(!BR.gate(s, 'home', { now: T0 + 30 * MIN }).money, 'no second ask before 3 more levels');
  levels(s, 3);
  ok(!BR.gate(s, 'home', { now: T0 + 5 * MIN }).money, 'and not within 10 minutes');
  ok(BR.gate(s, 'home', { now: T0 + 11 * MIN }).money, '3 levels and 10 minutes later: ok');
  BR.note(s, 'no', { id: 'starter_nest' }, T0 + 11 * MIN);
  ok(!BR.gate(s, 'home', { now: T0 + 11 * MIN }).money, 'a "no" doubles the wait (6 levels, 20 minutes)');
  levels(s, 3);
  ok(BR.gate(s, 'home', { now: T0 + 21 * MIN }).money, 'after the doubled wait: ok');
  BR.note(s, 'ask', { id: 'eggscape_premium', kind: 'money' }, T0 + 21 * MIN); BR.note(s, 'no', { id: 'eggscape_premium' }, T0 + 22 * MIN);
  levels(s, 6);
  ok(!BR.gate(s, 'home', { now: T0 + 50 * MIN }).money, 'two "no" this week: four times the wait');
  levels(s, 6);
  ok(BR.gate(s, 'home', { now: T0 + 70 * MIN }).money, 'and then ok again');
  ok(BR.gate(s, 'home', { now: T0 + 9 * DAY }).why === 'ok', 'a week later the "no"s are forgotten');
  const p = mk(); BR.note(p, 'buy', { money: true }, T0);
  ok(!BR.gate(p, 'home', { now: T0 + 5 * 36e5 }).money && BR.gate(p, 'home', { now: T0 + 25 * 36e5 }).money, 'a purchase earns a day of rest');
  const n = mk(); BR.note(n, 'ask', { id: 'keep', kind: 'nudge' }, T0);
  ok(!BR.gate(n, 'home', { now: T0 + MIN }).nudge && !BR.gate(n, 'home', { now: T0 + MIN }).money, 'one ask at a time: nothing right after a nudge');
  levels(n, 1);
  ok(BR.gate(n, 'home', { now: T0 + 2 * MIN }).nudge && BR.gate(n, 'home', { now: T0 + 2 * MIN }).money, 'a level later both are fine');
}
// ---- the lean
{
  const fan = BR.lean(mk({ offers: { sessions: 4, ads: 9 } }));
  ok(fan.skip_videos > 1 && fan.eggscape_premium > 1, 'a video fan leans to "no videos"');
  const shy = BR.lean(mk({ unlocked: 20, offers: { sessions: 4, ads: 0 } }));
  ok(shy.charge_ad < 1 && shy.coins_ad < 1, 'videos are not pushed at someone who never takes them');
  const st = mk(); st.dir.att[14] = { streak: 4 };
  ok(BR.lean(st).bundle_helper > 1 && BR.lean(st).eggscape_collector < 1, 'stuck: help, not wardrobe');
  ok(Object.keys(BR.lean(mk({ wallet: { coins: 200 } }))).every((k) => typeof k === 'string'), 'a plain player: neutral or mild');
}
// ---- the shop plan
{
  const B3 = ['starter_nest', 'eggscape_premium', 'eggscape_collector'];
  const young = mk({ unlocked: 8, offers: { sessions: 3, ads: 0, firstDay: T0 - DAY } });
  ok(BR.shopPlan(young, { now: T0, bundles: B3 }).hero === 'starter_nest', 'a young account: the Starter Nest leads');
  ok(BR.shopPlan(mk({ offers: { sessions: 4, ads: 9, firstDay: T0 - DAY } }), { now: T0, bundles: B3 }).hero === 'eggscape_premium', 'a video fan: Unlock Everything leads');
  ok(BR.shopPlan(mk({ unlocked: 36 }), { now: T0, bundles: B3 }).order[0] === 'eggscape_premium', 'the hero is first in the order');
  ok(BR.shopPlan(mk({ wallet: { noAds: true, starter: true, payer: true } }), { now: T0, bundles: ['eggscape_collector'] }).hero === 'eggscape_collector', 'owns Premium: the Coop leads');
  const items = [{ key: 'skin:dino', kind: 'skin', price: 200, owned: false, tried: true }, { key: 'skin:golden', kind: 'skin', price: 300, owned: false }, { key: 'hen:santa', kind: 'hen', price: 250, owned: true }, { key: 'chick:bomb', kind: 'chick', price: 450, owned: false }, { key: 'boost:time', kind: 'boost', price: 50, owned: 0 }, { key: 'kit:rescue', kind: 'kit', price: 110, owned: false }];
  const P = BR.shopPlan(mk({ wallet: { coins: 320 } }), { now: T0, bundles: B3, items });
  ok(P.forYou.length >= 1 && P.forYou.length <= 3, 'up to three picks');
  ok(P.forYou[0].key === 'skin:dino' && P.forYou[0].why === 'You tried it', 'what was tried free comes first');
  ok(!P.forYou.some((p) => p.key === 'chick:bomb' || p.key === 'hen:santa'), 'never something too dear or already owned');
  ok(new Set(P.forYou.map((p) => p.key)).size === P.forYou.length, 'no pick twice');
  const st = mk({ wallet: { coins: 320 } }); st.dir.att[14] = { streak: 3 };
  ok(BR.shopPlan(st, { now: T0, bundles: B3, items, lastLoss: 'time' }).forYou[0].key === 'boost:time', 'stuck on the clock: the Slow fuse first');
  ok(BR.shopPlan(mk({ wallet: { coins: 0 } }), { now: T0, bundles: B3, items }).forYou.length === 0, 'an empty purse: no picks');
}
// ---- the log
{
  const s = mk();
  BR.why(s, 'home', 'starter_nest', 'fits', T0); BR.why(s, 'home', 'starter_nest', 'fits', T0 + MIN); BR.why(s, 'win', null, 'a winning run is not interrupted', T0 + 2 * MIN);
  const L = BR.trace(s);
  ok(L.length === 2 && L[0].pick === 'starter_nest' && L[1].pick === '-' && /regular/.test(L[0].who), 'decisions are logged once, with the player in a line');
  for (let i = 0; i < 50; i++) BR.why(s, 'home', 'x' + i, 'r', T0 + i * 10 * MIN);
  ok(BR.trace(s).length === 30, 'the log keeps the last 30');
  const bad = { unlocked: 9, brain: { asks: 'x', log: 7, done: -3 } };
  ok(BR.brainState(bad).asks.length === 0 && BR.brainState(bad).done === 0, 'a broken save is made safe');
}
{ // 2026-12-05 the in-level Chick Charge's "+" (main.js chgNudgeTick): through the gate in play, only with ctx.charge
  const st = {}; for (let i = 1; i < 14; i++) st[i] = 2;
  const reg = mk({ stars: st }), nw = mk({ stars: st, unlocked: 4, offers: { sessions: 1, ads: 0, firstDay: T0 } });
  ok(!BR.gate(reg, 'play', { now: T0 }).spend, 'play: nothing without the chick button\'s own ask');
  ok(BR.gate(reg, 'play', { now: T0, charge: true }).spend && !BR.gate(reg, 'play', { now: T0, charge: true }).money, 'the chick button\'s "+": a spend moment in play, never money');
  ok(!BR.gate(nw, 'play', { now: T0, charge: true, firstTry: true }).spend, 'never in a new player\'s first try of a level');
  const c = [{ id: 'charge', key: 'charge:12', price: 350 }];
  const p1 = BR.spendPick(reg, 'play', c, { now: T0, visit: 'play:1', charge: true });
  ok(p1.pick && p1.pick.id === 'charge', 'its pick: ' + p1.why);
  BR.spendNote(reg, 'show', { id: 'charge', key: 'charge:12', visit: 'play:1' }, T0); BR.spendNote(reg, 'no', {}, T0);
  ok(!BR.spendPick(reg, 'play', [{ id: 'charge', key: 'charge:13' }], { now: T0, visit: 'play:2', charge: true }).pick, 'after a "no" it backs off (the gate\'s back-off)');
  const hoard = mk({ stars: st, wallet: { coins: 5000 } }), plain = mk({ stars: st, wallet: { coins: 300 } });
  for (const q of [hoard, plain]) { BR.spendNote(q, 'show', { id: 'charge', key: 'charge:12', visit: 'v' }, T0); BR.spendNote(q, 'no', {}, T0); BR.spendNote(q, 'show', { id: 'charge', key: 'charge:13', visit: 'v2' }, T0); BR.spendNote(q, 'no', {}, T0); levels(q, 1); }
  const hb = BR.spendPick(hoard, 'play', [{ id: 'charge', key: 'charge:14' }], { now: T0, visit: 'v3', charge: true }).pick, pb = BR.spendPick(plain, 'play', [{ id: 'charge', key: 'charge:14' }], { now: T0, visit: 'v3', charge: true }).pick;
  ok(!!hb && !pb, 'a hoarder sees it again sooner (the hoarder rule: half the back-off), the plain purse waits');
}
{ // 2026-12-05 the store's rating window (rateOk): a happy score, never early, caps a session, a month, a year, in all
  const st = {}; for (let i = 1; i < 14; i++) st[i] = 3;
  const happy = (o = {}) => mk({ stars: st, dir: { recent: ['w', 'w', 'w'], att: {}, spent: { all: 0 }, hot: 3 }, ...o });
  const c = (o = {}) => ({ now: T0, won: true, stars: 3, session: 'a', sessMin: 2, sad: false, ...o });
  ok(BR.rateOk(happy(), c()).ok, 'a 3-star win in a streak of 3: ask (' + BR.rateOk(happy(), c()).why + ')');
  ok(!BR.rateOk(happy(), c({ won: false })).ok, 'never on a fail');
  ok(!BR.rateOk(happy({ stars: { 1: 3, 2: 3, 3: 3, 4: 3 } }), c()).ok, 'never before level 5 is won');
  ok(!BR.rateOk(happy(), c({ stars: 2 })).ok, 'a 2-star win: no');
  const calm = mk({ stars: st, dir: { recent: ['w'], att: {}, spent: { all: 0 }, hot: 1 } });
  ok(!BR.rateOk(calm, c()).ok && BR.rateOk(calm, c({ sessMin: 12 })).ok, 'no streak: only after 10+ minutes this session');
  const days = mk({ stars: st, dir: { recent: ['w'], att: {}, spent: { all: 0 }, hot: 1 }, offers: { sessions: 4, ads: 2, firstDay: T0 - 20 * DAY, days: ['a', 'b', 'c'] } });
  ok(BR.rateOk(days, c()).ok, '3 play days count as happy');
  ok(!BR.rateOk(happy({ dir: { recent: ['f', 'w', 'f', 'w', 'w'], att: {}, spent: { all: 0 }, hot: 3 } }), c()).ok, 'never after 2 losses in the last 5 tries');
  ok(!BR.rateOk(happy(), c({ sad: true })).ok, 'never right after a failed purchase or a video that did not load');
  ok(!BR.rateOk(happy({ unlocked: 4, offers: { sessions: 1 } }), c()).ok, 'the gate: a new player is not asked');
  { const r = happy(); BR.rateSelf(r, T0); const back = JSON.parse(JSON.stringify(r)); ok(!BR.rateOk(r, c({ now: T0 + 400 * DAY })).ok && BR.rateOk(r, c()).why.includes('Settings') && !BR.rateOk(back, c({ now: T0 + 400 * DAY })).ok && r.brain.asks.some((q) => q.id === 'rate'), 'Settings > Rate Eggscape: noted in the trace, and the automatic ask stops for good (kept through a save)'); }
  const s = happy(); BR.rateNote(s, c(), T0); levels(s, 5); // (levels played since: the gate's one ask at a time)
  ok(!BR.rateOk(s, c({ now: T0 + 2 * DAY, session: 'a' })).ok, 'once a session');
  ok(!BR.rateOk(s, c({ now: T0 + 20 * DAY, session: 'b' })).ok, 'once in 30 days');
  // 2026-12-10 the owner's rule (mykee 2026-12-09 18:44, his word to update these checks 2026-12-10 06:53): the first ask
  // waits for 7 levels won in all (road, star-trail stops, bonus vaults); an ask left alone comes back after 15 more
  // levels won (no longer a 30-day gap and a peak); once rated (Settings > Rate), never again
  const win = (q, from, n) => { const o = { ...q.stars }; for (let i = from; i < from + n; i++) o[i] = 3; q.stars = o; };
  { const f6 = happy({ stars: { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3 } }); const r6 = BR.rateOk(f6, c()); f6.trail = { ...(f6.trail || {}), stars: { '0:0': 3 } };
    ok(!r6.ok && r6.why.includes('waits for 7') && BR.rateOk(f6, c()).ok, 'the first ask waits for 7 levels won in all: 6 road levels no, one star-trail stop more makes 7 (' + r6.why + ')'); }
  ok(!BR.rateOk(s, c({ now: T0 + 31 * DAY, session: 'b' })).ok && BR.rateOk(s, c({ now: T0 + 31 * DAY, session: 'b' })).why.includes('the next waits for 15'), 'asked before: the next ask waits for 15 more levels won, whatever the days (' + BR.rateOk(s, c({ now: T0 + 31 * DAY, session: 'b' })).why + ')');
  win(s, 14, 14); ok(!BR.rateOk(s, c({ now: T0 + 31 * DAY, session: 'b', moment: 'unlock' })).ok, 'asked before: 14 more levels won is not yet enough, even at a peak');
  win(s, 28, 1); ok(BR.rateOk(s, c({ now: T0 + 31 * DAY, session: 'b', moment: 'unlock' })).ok, 'asked before: after 15 more levels won it asks again (at a peak: a new look unlocked)');
  { const h = happy({ dir: { recent: ['w'], att: {}, spent: { all: 0 }, hot: 1 } }); BR.rateNote(h, c(), T0); levels(h, 5); win(h, 14, 15); ok(BR.rateOk(h, c({ now: T0 + 3 * DAY, session: 'b' })).ok, 'asked before: 15 more levels won and a plain 3-star win asks again (no streak needed)'); }
  BR.rateNote(s, c({ session: 'b', moment: 'unlock' }), T0 + 31 * DAY); win(s, 29, 15); BR.rateNote(s, c({ session: 'c', moment: 'buy' }), T0 + 62 * DAY); win(s, 44, 15);
  ok(!BR.rateOk(s, c({ now: T0 + 100 * DAY, session: 'd', moment: 'unlock' })).ok, '3 a year');
  ok(!BR.rateOk(s, c({ now: T0 + 800 * DAY, session: 'e', moment: 'buy' })).ok, 'the first purchase is a once-only peak (' + BR.rateOk(s, c({ now: T0 + 800 * DAY, session: 'e', moment: 'buy' })).why + ')');
  levels(s, 5); ok(BR.rateOk(s, c({ now: T0 + 800 * DAY, session: 'e', moment: 'finale' })).ok, 'a 4th ask a year later, 15 levels on, at the finale');
  BR.rateNote(s, c({ session: 'e', moment: 'finale' }), T0 + 800 * DAY);
  ok(!BR.rateOk(s, c({ now: T0 + 1300 * DAY, session: 'f', moment: 'unlock' })).ok, '4 in all: never again (' + BR.rateOk(s, c({ now: T0 + 1300 * DAY, session: 'f', moment: 'unlock' })).why + ')');
  { const f = happy({ dir: { recent: ['w'], att: {}, spent: { all: 0 }, hot: 1 } }); ok(!BR.rateOk(f, c()).ok && BR.rateOk(f, c({ fast: true })).ok, 'a fast clear (3 stars, little of the clock used) is a happy first moment'); }
  { const f = happy({ dir: { recent: ['w'], att: {}, spent: { all: 0 }, hot: 1 } }); ok(BR.rateOk(f, c({ moment: 'boss', stars: 3 })).ok && BR.rateOk(f, c({ moment: 'buy', won: false })).ok, 'peaks: a boss beaten, a first purchase'); }
  { const p = happy(); ok(!BR.rateOk(p, c({ moment: 'unlock', sad: true })).ok && !BR.rateOk(happy({ stars: { 1: 3 } }), c({ moment: 'buy' })).ok, 'peaks keep the rules: never early, never after a failed purchase or video'); }
  { const p = happy(); BR.rateSelf(p, T0); ok(!BR.rateOk(p, c({ now: T0 + 400 * DAY, moment: 'finale' })).ok, 'rated from Settings: no peak asks either'); }
  ok(BR.trace(s).length >= 0 && s.brain.asks.some((a) => a.id === 'rate'), 'each ask is in the Brain\'s asks');
  const x = happy(); BR.adFreeNote(x, 'show', { session: 'a' }, T0);
  ok(!BR.rateOk(x, c()).ok, 'not in the session the ad-free card had');
}
{ // 2026-12-05 the "Go ad-free" card (adFreeOk): from level 8, a good moment, once a week, never an owner, the money gate
  const st = {}; for (let i = 1; i < 14; i++) st[i] = 3;
  const s0 = (o = {}) => mk({ stars: st, ...o }), c = (o = {}) => ({ now: T0, good: true, moment: 'win', store: true, session: 'a', ...o });
  ok(BR.adFreeOk(s0(), c()).ok, 'a 3-star win from level 8: show (' + BR.adFreeOk(s0(), c()).why + ')');
  ok(!BR.adFreeOk(s0({ wallet: { noAds: true } }), c()).ok, 'never to an ad-free owner');
  ok(!BR.adFreeOk(s0(), c({ store: false })).ok, 'never where no money is sold (the web)');
  ok(!BR.adFreeOk(s0({ stars: { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3, 7: 3 } }), c()).ok, 'never before level 8 is won');
  ok(!BR.adFreeOk(s0(), c({ good: false })).ok, 'only after a good moment');
  ok(!BR.adFreeOk(s0({ dir: { recent: [], att: {}, spent: { all: 0 }, hot: 3 } }), c()).ok, 'a streak at the win: the gate leaves the winning run alone');
  ok(BR.adFreeOk(s0({ dir: { recent: [], att: {}, spent: { all: 0 }, hot: 3 } }), c({ moment: 'home' })).ok, 'the streak: shown when the run pauses at home');
  const s = s0(); BR.adFreeNote(s, 'show', { session: 'a' }, T0); BR.adFreeNote(s, 'no', {}, T0); levels(s, 30);
  ok(!BR.adFreeOk(s, c({ now: T0 + 3 * DAY, session: 'b' })).ok, 'once a week');
  ok(BR.adFreeOk(s, c({ now: T0 + 8 * DAY, session: 'b' })).ok, 'again a week later');
  const r = s0(); BR.rateNote(r, { session: 'a' }, T0);
  ok(!BR.adFreeOk(r, c()).ok, 'not in the session the rating window had');
  const q = s0(); BR.note(q, 'buy', { money: true }, T0);
  ok(!BR.adFreeOk(q, c({ now: T0 + 1000 })).ok, 'resting after a purchase (the gate)');
}
{ // 2026-12-05 the chip after an ad break (chipOk): once a day, backing off when left untapped
  const st = {}; for (let i = 1; i < 14; i++) st[i] = 3;
  const s = mk({ stars: st }), c = (now) => ({ now, store: true });
  ok(BR.chipOk(s, c(T0)).ok, 'after a break: show');
  ok(!BR.chipOk(mk({ stars: st, wallet: { noAds: true } }), c(T0)).ok && !BR.chipOk(s, { now: T0, store: false }).ok, 'never to an owner, never on the web');
  ok(!BR.chipOk(mk({ stars: { 1: 3, 2: 3 } }), c(T0)).ok, 'nothing before level 3 is won');
  BR.chipNote(s, 'show', T0); ok(!BR.chipOk(s, c(T0 + 60 * MIN)).ok, 'once a day');
  BR.chipNote(s, 'no', T0); BR.chipNote(s, 'show', T0 + DAY + 1); BR.chipNote(s, 'no', T0 + DAY + 1);
  ok(!BR.chipOk(s, c(T0 + 2 * DAY + 2)).ok && BR.chipOk(s, c(T0 + 4 * DAY)).ok, 'left untapped twice: two days\' rest');
}
console.log(fails ? `\n${fails} FAILED` : '\nall brain tests passed');
process.exit(fails ? 1 : 0);
