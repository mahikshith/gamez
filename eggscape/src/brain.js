// Brain (2026-11-23, mykee: "a robust, dynamic engine that handles the shop, suggestions, ads and others, maximising
// revenue without inhibiting the fun"). One arbiter over the two engines the game already has. Pure logic, on the
// phone only: nothing here talks to a server.
//
// The Director (director.js: help after losses, free tries, win streaks, home nudges) and the offer engine (offers.js:
// paid offers with caps) each keep their own rules and tests. The Brain reads the whole save and answers:
//   model(save, ctx)             who is playing: stage, mood, purse, spender, video habit, taste
//   gate(save, moment, ctx)      may the player be ASKED anything at this moment? { money, nudge, why }
//   lean(save, ctx)              how well each offer fits this player: { offerId: factor } (order only, never prices)
//   shopPlan(save, ctx)          the Featured tab: the bundle that leads, the order, up to three "for you" picks
//   note(save, event, data, now) what happened: 'level', 'ask', 'yes', 'no', 'buy', 'video', 'videoNo'
//   why(save, moment, pick, reason, now) / trace(save)   the last decisions with their reasons (in the speed log)
//   rateOk / adFreeOk / chipOk (+ their notes)   the store's rating window, the "Go ad-free" card, the chip after a break
//
// Fun first, in this order: free help, coin help, a chosen video, real money. An ask backs off after a "no" (the gap
// doubles, up to eight times) and rests a day after a "yes". Never a different price per player, never a changed
// difficulty, never a timer, never an ask during play or inside a winning run.

import { now as gameNow } from './clock.js'; // 0.8.17: a day that never goes back (moving the phone's date repeats nothing)
import { earlyDays } from './director.js'; // nothing sold or advertised before level 3 is won
import { hoarding } from './engine/mint.js'; // 2026-12-05: a full purse (MINT.HOARD) sees the shop's reasons sooner
const MIN = 60e3, DAY = 864e5;
// 2026-12-13 (mykee 00:05, the road is 111 levels now: "we should show more popups on shops"): a paid ask may come 8 minutes after the last (was 10); the levels' gap and the back-off after a "no" are unchanged
export const BRAIN = { gapLevels: 3, gapMin: 8, nudgeLevels: 1, backoffMax: 8, restDays: 1, richCoins: 3000, poorCoins: 200, fanToday: 3, fanAll: 8, shyFrom: 18, flowWins: 3, cruiseWins: 6 };
const dayKey = (now) => { const d = new Date(gameNow(now)); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const num = (v) => Math.max(0, Number(v) || 0);

const SAFE = new WeakSet(); // states made safe already: brainState hands the same object back (callers hold on to it)
export function brainState(save) {
  if (save.brain && SAFE.has(save.brain)) return save.brain;
  const b = save.brain && typeof save.brain === 'object' ? save.brain : {};
  save.brain = {
    done: Math.floor(num(b.done)), // levels finished in all (won or lost)
    asks: Array.isArray(b.asks) ? b.asks.filter((a) => a && typeof a.id === 'string').slice(-24) : [], // { t, id, kind: 'money' | 'nudge' | 'video', at (done then), res: 'yes' | 'no' | '' }
    restUntil: num(b.restUntil), // after a real-money purchase: no money asks until then
    videoNo: Math.floor(num(b.videoNo)), // offered videos the player turned down
    log: Array.isArray(b.log) ? b.log.slice(-30) : [],
    fx: fxClean(b.fx), // the spend moments (spendPick below)
    rate: { at: Array.isArray(b.rate && b.rate.at) ? b.rate.at.map(num).filter((t) => t > 0).slice(-12) : [], sess: String((b.rate && b.rate.sess) || ''), self: num(b.rate && b.rate.self), used: Array.isArray(b.rate && b.rate.used) ? b.rate.used.filter((k) => typeof k === 'string').slice(0, 8) : [], wins: num(b.rate && b.rate.wins) }, // the store's rating window: when it was asked for, and in which session; self: when the player tapped Settings > Rate Eggscape
    adfree: { at: num(b.adfree && b.adfree.at), n: Math.floor(num(b.adfree && b.adfree.n)), sess: String((b.adfree && b.adfree.sess) || '') }, // the "Go ad-free" card
    chip: { day: String((b.chip && b.chip.day) || ''), next: num(b.chip && b.chip.next), noes: Math.min(4, Math.floor(num(b.chip && b.chip.noes))) }, // the chip after a break
  };
  SAFE.add(save.brain);
  return save.brain;
}

// ---- who is playing. ctx: { now, levelId (the level in hand, else the furthest one) }
export function model(save, ctx = {}) {
  const now = ctx.now || Date.now(), D = save.dir || {}, o = save.offers || {}, w = save.wallet || {}, B = brainState(save);
  const unlocked = save.unlocked || 1, recent = Array.isArray(D.recent) ? D.recent : [];
  const lv = ctx.levelId != null ? ctx.levelId : unlocked, a = (D.att && D.att[lv]) || null;
  const f6 = recent.slice(-6).filter((x) => x === 'f').length, here = a ? a.streak || 0 : 0, hot = num(D.hot);
  const stage = unlocked < 6 || num(o.sessions) <= 1 ? 'new' : unlocked < 14 ? 'learning' : unlocked < 36 ? 'regular' : 'veteran'; // (0.8.17: 12 and 30 on the 50-level road)
  const mood = here >= 3 || f6 >= 4 ? 'stuck' : hot >= BRAIN.cruiseWins ? 'cruising' : hot >= BRAIN.flowWins ? 'flow' : 'steady';
  const coins = num(w.coins), purse = coins >= BRAIN.richCoins ? 'rich' : coins < BRAIN.poorCoins ? 'poor' : 'ok';
  const payer = !!w.payer || !!w.noAds || !!w.collector, spent = num(D.spent && D.spent.all);
  const spender = payer ? 'payer' : spent >= 2000 ? 'spender' : 'saver';
  const today = o.adsDay && o.adsDay.day === dayKey(now) ? num(o.adsDay.n) : 0, all = num(o.ads);
  const video = w.noAds ? 'none' : today >= BRAIN.fanToday || all >= BRAIN.fanAll ? 'fan' : all === 0 && (unlocked >= BRAIN.shyFrom || B.videoNo >= 3) ? 'shy' : 'some';
  // taste: what the player collected so far (looks: eggs and outfits beyond the classic pair; power: chicks, boosters, charges)
  const looks = Math.max(0, (Array.isArray(w.skins) ? w.skins.length : 1) - 1) + Math.max(0, (Array.isArray(w.henSkins) ? w.henSkins.length : 1) - 1);
  const power = (Array.isArray(w.chicks) ? w.chicks.length : 0) * 2 + Object.values(w.owned || {}).reduce((s, n) => s + num(n), 0) * 0.5 + num(w.charges) * 0.5;
  const taste = looks > power * 1.3 && looks >= 1 ? 'looks' : power > looks * 1.3 && power >= 1 ? 'power' : 'mixed';
  return { stage, mood, purse, spender, video, taste, coins, unlocked, hot, here, videosToday: today, videosAll: all, hoard: hoarding(coins) };
}

// ---- may the player be asked something now? 'money' = a paid offer popup, 'nudge' = a free or coin suggestion,
// 'spend' = a spend moment (spendPick: one short animation on a control already on screen, never a popup).
// moment: 'home' | 'win' | 'fail' | 'intro' | 'spin' | 'shop' | 'play'. The shop never needs a gate: the player walked in.
export function gate(save, moment, ctx = {}) {
  const now = ctx.now || Date.now(), B = brainState(save), M = model(save, ctx);
  const no = (why) => ({ money: false, nudge: false, spend: false, why });
  // 0.8.17 the first levels' tour (tour.js): showing once where a control lives is not an ask (nothing sold, nothing to
  // answer). Any moment but play; in play only a quiet spell (ctx.quiet: hands off, nothing else on screen). Never money.
  if (ctx.tour) return moment === 'play' && !ctx.quiet ? no('a tour step in play waits for a quiet spell') : { money: false, nudge: true, spend: false, why: 'a tour step: it only shows where something is' };
  // 2026-12-05 the in-level Chick Charge's "+" on the chick button (ctx.charge): a mark on a control already in play,
  // never a popup; it rests with the other spend moments (spendOk: back-off, a hoarder waits half as long, a day's
  // count) and never comes in a new player's first try of a level
  if (moment === 'play' && ctx.charge) return M.stage === 'new' && ctx.firstTry ? no('a new player\'s first try of a level') : { money: false, nudge: false, spend: spendOk(save, B, now), why: 'the chick button\'s "+" in play' };
  if (moment === 'play') return no('never during play');
  if (moment === 'shop') return { money: true, nudge: true, spend: true, why: 'the player opened the shop' };
  if (M.stage === 'new') return no('first levels: nothing is asked');
  const asks = B.asks, last = asks[asks.length - 1] || null, lastMoney = [...asks].reverse().find((a) => a.kind === 'money') || null;
  const noes = asks.filter((a) => a.kind === 'money' && a.res === 'no' && now - a.t < 7 * DAY).length;
  const back = Math.min(BRAIN.backoffMax, 2 ** noes); // every "no" this week doubles the wait
  const nudge = !last || B.done - last.at >= BRAIN.nudgeLevels;
  let money = true, why = 'ok';
  if (now < B.restUntil) { money = false; why = 'resting after a purchase'; }
  else if (moment === 'win' && (M.mood === 'flow' || M.mood === 'cruising')) { money = false; why = 'a winning run is not interrupted'; }
  else if (lastMoney && (B.done - lastMoney.at < BRAIN.gapLevels * back || now - lastMoney.t < BRAIN.gapMin * MIN * back)) { money = false; why = noes ? `backing off after ${noes} no` : 'too soon after the last ask'; }
  else if (last && last.kind !== 'money' && B.done - last.at < BRAIN.nudgeLevels) { money = false; why = 'one ask at a time'; }
  return { money, nudge, spend: spendOk(save, B, now), why: money ? why : nudge ? why : why + ', and one ask at a time' };
}

// ---- how well each offer fits this player (multiplies the offer engine's fit; 1 = neutral). Prices never change.
export function lean(save, ctx = {}) {
  const M = model(save, ctx), L = {};
  const up = (id, f) => { L[id] = (L[id] || 1) * f; };
  if (M.video === 'fan') { up('skip_videos', 1.5); up('eggscape_premium', 1.4); }
  if (M.video === 'shy') { up('charge_ad', 0.6); up('coins_ad', 0.6); } // never pushes videos at someone who never takes them
  if (M.mood === 'stuck') { up('charge_ad', 1.3); up('bundle_helper', 1.3); up('eggscape_collector', 0.7); }
  if (M.taste === 'looks') { up('eggscape_collector', 1.3); }
  if (M.taste === 'power') { up('bundle_helper', 1.2); up('eggscape_premium', 1.1); }
  if (M.purse === 'poor') { up('starter_nest', 1.2); up('egg_bank', 1.2); }
  if (M.purse === 'rich') { up('starter_nest', 0.8); } // coins to spend first: the shop's "for you" row does that
  if (M.stage === 'veteran' && M.spender !== 'payer') up('eggscape_premium', 1.2);
  return L;
}

// ---- the Featured tab for this player.
// ctx: { now, money, bundles: [sku] for sale, items: [{ key, kind: 'skin' | 'hen' | 'chick' | 'boost' | 'kit' | 'set',
//   price, owned (bool or a count for boosts), tried (was on a free try) }], lastLoss: 'time' | 'thorns' | 'villains' | 'nest' | null }
// -> { hero: sku | null, order: [sku], forYou: [{ key, why }] (at most 3, things the player can pay for in coins right now) }
const LOSS_BOOST = { time: 'time', thorns: 'snips', villains: 'stone', nest: 'nest' };
const LOSS_SKIN = { thorns: { ids: ['dino', 'lava'], why: 'Helps with thorns' }, villains: { ids: ['frosty', 'thunder', 'gator'], why: 'Helps with villains' }, time: { ids: ['candy'], why: 'Helps with the clock' } };
export function shopPlan(save, ctx = {}) {
  const M = model(save, ctx), w = save.wallet || {}, now = ctx.now || Date.now(), o = save.offers || {};
  const bundles = Array.isArray(ctx.bundles) ? ctx.bundles : [], has = (s) => bundles.includes(s);
  const young = now - (num(o.firstDay) || now) < 7 * DAY;
  let hero = null;
  if (has('eggscape_premium') && (M.video === 'fan' || M.stage === 'veteran' || (M.unlocked >= 14 && !young))) hero = 'eggscape_premium';
  else if (has('starter_nest') && !w.starter && M.spender !== 'payer') hero = 'starter_nest';
  else if (has('eggscape_premium')) hero = 'eggscape_premium';
  else if (has('eggscape_collector')) hero = 'eggscape_collector';
  const order = [...bundles].sort((x, y) => (y === hero) - (x === hero));
  const items = (Array.isArray(ctx.items) ? ctx.items : []).filter((i) => i && i.price > 0 && i.price <= M.coins);
  const free = (i) => !i.owned, pick = [], take = (i, why) => { if (i && pick.length < 3 && !pick.some((p) => p.key === i.key)) pick.push({ key: i.key, why }); };
  const cheap = (a, b) => b.price - a.price; // the best the purse can pay for comes first
  if (M.mood === 'stuck' && ctx.lastLoss) take(items.find((i) => i.kind === 'boost' && i.key === 'boost:' + LOSS_BOOST[ctx.lastLoss]), 'Helps on your level');
  // 0.8.10: egg skins carry a power, so the same stuck rule can answer with one whose power fits the last loss
  if (M.mood === 'stuck' && LOSS_SKIN[ctx.lastLoss]) take(items.filter((i) => i.kind === 'skin' && free(i) && LOSS_SKIN[ctx.lastLoss].ids.includes(i.key.slice(5))).sort(cheap)[0], LOSS_SKIN[ctx.lastLoss].why);
  take(items.filter((i) => i.tried && free(i) && (i.kind === 'skin' || i.kind === 'hen' || i.kind === 'chick')).sort(cheap)[0], 'You tried it');
  const fav = M.taste === 'looks' ? ['set', 'hen', 'skin'] : M.taste === 'power' ? ['chick', 'kit', 'boost'] : ['chick', 'hen', 'skin', 'kit'];
  for (const k of fav) take(items.filter((i) => i.kind === k && (k === 'boost' || k === 'kit' ? true : free(i))).sort(cheap)[0], 'You can get it now');
  return { hero, order, forYou: pick, model: M };
}

// ---- spend moments (0.8.17, mykee: "come up with points or situations where users are more likely to spend coins and
// build proper animations ... for those scenarios"). One short animation (under 1.5 s, any tap skips it) on a control
// already on screen: the purse and the Shop button on home and the map, the fail card's help and its coin Rewind, the
// level card's booster strip, the keep card, the Lucky Spin's coin button. Never a popup, never a new button, never a
// different price. The Brain picks at most ONE a screen visit, and only when the gate says spend:
//   never during play; nothing before level 3 is won (director.js earlyDays) nor for a new player; nothing while the
//   rest after a real-money purchase runs; SPEND.restLevels levels of rest after a coin purchase made from a moment;
//   a moment left untaken is a "no": each "no" in a row doubles the levels before the next (1, 2, 4, 8), and the same
//   thing is never shown twice (sameMax); SPEND.perDay a day at most.
// ids, the first that fits leads: save (the booster that would have saved a near miss), streak (the coin Rewind that
// keeps a win streak), keep (a free try ended), deal (today's deal, a returning player), fresh (new coins reach
// something), world (a new world's outfit), afford (the purse crossed a wanted thing's price), strip (the level card's
// booster for a boss or a lost level), spin (one more coin spin after a lost pull), chick (a locked chick the coins reach)
// 0.8.21 spend821: prompt, the one CARD among them ("you can afford this": director.js promptFor, main.js drawSpendAsk),
// shown at a calm moment (after a win's celebration, on home or the map). It goes through this same gate: never in play,
// never early, never twice for the same thing (sameMax), backing off after "Later" as after any untaken moment.
export const SPEND = { restLevels: 2, backoffMax: 8, sameMax: 1, perDay: 6, rank: { prompt: -1, hoard: -0.5, save: 0, streak: 1, keep: 2, deal: 3, fresh: 4, world: 5, afford: 6, strip: 7, spin: 8, chick: 9, charge: 10 } };
function fxClean(f) {
  const o = f && typeof f === 'object' ? f : {};
  const last = o.last && typeof o.last.id === 'string' ? { id: o.last.id, key: String(o.last.key || ''), at: Math.floor(num(o.last.at)), t: num(o.last.t), res: o.last.res === 'yes' || o.last.res === 'no' ? o.last.res : '' } : null;
  const seen = {}; if (o.seen && typeof o.seen === 'object') for (const k of Object.keys(o.seen).slice(-120)) seen[k] = Math.floor(num(o.seen[k]));
  return { visit: typeof o.visit === 'string' ? o.visit : '', last, noes: Math.min(4, Math.floor(num(o.noes))), restAt: Number.isFinite(o.restAt) ? o.restAt : -1, seen, day: typeof o.day === 'string' ? o.day : '', n: Math.floor(num(o.n)) };
}
// the levels to wait after the last moment: none after a "yes", 1, 2, 4, 8 after "no"s in a row
export const spendGap = (noes) => (noes > 0 ? Math.min(SPEND.backoffMax, 2 ** (noes - 1)) : 0);
function spendOk(save, B, now) {
  const F = B.fx;
  if (earlyDays(save)) return false; // nothing before level 3 is won
  if (now < B.restUntil) return false;
  if (F.restAt >= 0 && B.done - F.restAt < SPEND.restLevels) return false;
  const gap = spendGap(F.noes || (F.last && F.last.res === 'no' ? 1 : 0)), hoard = hoarding(save.wallet && save.wallet.coins); // 2026-12-05: a hoarder waits half as long (it still backs off)
  if (F.last && F.last.res !== 'yes' && B.done - F.last.at < (hoard ? Math.ceil(gap / 2) : gap)) return false;
  if (F.day === dayKey(now) && F.n >= SPEND.perDay) return false;
  return true;
}
// cands: [{ id (a SPEND.rank key), key (what it shows: 'boost:stone', 'skin:dino', 'strip:14:stone' ...), price, taste? ('looks' | 'power') }]
// ctx: { now, visit (a name for this screen visit: one moment a visit) } -> { pick: cand | null, why }
export function spendPick(save, moment, cands, ctx = {}) {
  const now = ctx.now || Date.now(), B = brainState(save), F = B.fx;
  const list = (Array.isArray(cands) ? cands : []).filter((c) => c && SPEND.rank[c.id] != null);
  if (!list.length) return { pick: null, why: 'nothing to show' };
  if (ctx.visit && F.visit === ctx.visit) return { pick: null, why: 'one a visit' };
  const G = gate(save, moment, ctx);
  if (!G.spend) return { pick: null, why: earlyDays(save) ? 'nothing before level 3 is won' : G.why === 'ok' || G.money || G.nudge ? 'spend moments are resting' : G.why };
  const M = model(save, ctx);
  const fresh = list.filter((c) => (F.seen[c.id + ':' + (c.key || '')] || 0) < SPEND.sameMax);
  if (!fresh.length) return { pick: null, why: 'shown before' };
  const score = (c) => SPEND.rank[c.id] - (c.taste && c.taste === M.taste ? 0.5 : 0);
  const pick = fresh.slice().sort((a, b) => score(a) - score(b))[0];
  return { pick, why: `${pick.id} leads of ${fresh.length}` };
}
// what happened to a moment: 'show' (it played), 'take' (the player went for it), 'no' (the visit ended without),
// 'buy' (a coin purchase made from it: the moments rest SPEND.restLevels levels)
export function spendNote(save, event, data = {}, now = Date.now()) {
  const B = brainState(save), F = B.fx;
  if (event === 'show') {
    const d = dayKey(now), k = String(data.id) + ':' + String(data.key || '');
    F.visit = String(data.visit || ''); F.last = { id: String(data.id), key: String(data.key || ''), at: B.done, t: now, res: '' };
    F.seen = { ...F.seen, [k]: (F.seen[k] || 0) + 1 };
    if (F.day !== d) { F.day = d; F.n = 0; }
    F.n++;
  } else if (event === 'take' || event === 'buy') {
    if (F.last && !F.last.res) F.last.res = 'yes';
    F.noes = 0;
    if (event === 'buy') F.restAt = B.done;
  } else if (event === 'no') {
    if (F.last && !F.last.res) { F.last.res = 'no'; F.noes = Math.min(4, F.noes + 1); }
  }
}

// ---- what happened
export function note(save, event, data = {}, now = Date.now()) {
  const B = brainState(save);
  if (event === 'level') B.done++;
  else if (event === 'ask') B.asks = [...B.asks, { t: now, id: String(data.id || '?'), kind: data.kind || 'money', at: B.done, res: '' }].slice(-24);
  else if (event === 'yes' || event === 'no') { const a = [...B.asks].reverse().find((q) => q.id === String(data.id) && !q.res); if (a) a.res = event; }
  else if (event === 'buy') { if (data.money) B.restUntil = now + BRAIN.restDays * DAY; }
  else if (event === 'videoNo') B.videoNo++;
  else if (event === 'video') B.videoNo = 0;
}
// one line in the decision log: what was chosen (or nothing) and why
export function why(save, moment, pick, reason, now = Date.now()) {
  const B = brainState(save), M = model(save, { now });
  const e = { t: now, m: moment, pick: pick || '-', why: String(reason || ''), who: `${M.stage}/${M.mood}/${M.purse}/${M.spender}/${M.video}/${M.taste}` };
  const l = B.log[B.log.length - 1];
  if (l && l.m === e.m && l.pick === e.pick && l.why === e.why && now - l.t < 5 * MIN) return e; // the same answer again: not logged twice
  B.log = [...B.log, e].slice(-30);
  return e;
}
export const trace = (save) => brainState(save).log.slice();

// ---- 2026-12-05 (mykee 13:00: "a popup to the user with ratings like enjoying the game etc and go ad free which
// redirects to 4.99 page"). Three asks, each through gate() above and logged in the trace with its reasons.
//
// The store's rating window (mykee 13:02: "ask for rating from time to time ... when the user cross after level 5 or
// continuously playing the game and more likely to give higher rating ... checks if they have already given the
// rating"). It is the store's OWN window (Google Play In-App Review, the App Store's requestReview) with no question of
// ours before it: Google's rules forbid asking "Do you like the app?" first. Only when a happy score says so: a 3-star
// win just now AND (a win streak of 3+, or 10+ minutes this session, or 3+ play days); never before level 5 is won,
// never after 2+ losses in the last 5 tries, never right after a purchase that failed or a video that did not load;
// once a session, once in 30 days, 3 a year, and after 3 in all never again (the stores never say whether a rating was
// given, and skip the window themselves for someone who already rated). No reward for it.
export const RATE = { fromLevel: 5, gapDays: 30, perYear: 3, lifetime: 4, sessMin: 10, days: 3, streak: 3, lossesOf5: 2, fast: 0.55, hotAgain: 5, fromWins: 7, againWins: 15 };
// 2026-12-09 (mykee 18:44: "make sure the user is synced in: at least 5 levels and the sub levels, special levels, 7 to 8
// in total, then a rating reminder. If they ignore it, remind at a later point, after 15 levels. If they already rated,
// never"): the first ask waits for 7 levels won in all (road, star-trail stops and bonus vaults); an ask he left
// (the stores never say whether he rated) comes back after 15 more levels won, not after 30 days. Settings > Rate stops it.
export function winsAll(save) {
  const ids = new Set(); for (const [k, v] of Object.entries((save && save.stars) || {})) if (v > 0) ids.add(k.replace(/^[eh]/, ''));
  const n = (o) => Object.values(o || {}).filter((v) => +v > 0).length;
  return ids.size + n(save && save.trail && save.trail.stars) + n(save && save.wonder);
}
// 2026-12-08 (mykee 19:12: "show the rate pop-up when the user is in a high celebratory moment ... a streak, or when
// they cleared levels fast ... if the user ignored it, wait for a chance where they feel really good, after the first
// purchase, or when skins get unlocked ... dynamic ... once they have rated, don't show it"). The rating window now has
// moments ('win' as before, plus the PEAKS below). The FIRST ask takes any happy moment: a 3-star win in a streak, a
// long session, 3 play days, or a FAST clear (the level won in at most 55% of its clock), or any peak. Once asked (the
// stores never say whether the player rated or closed it, so an ask is treated as ignored), the next one waits for a
// real high: a peak, or a 3-star win in a hot streak of 5+. A peak is used once where it says so (the first purchase,
// the finale). Still once a session, 30 days apart (Play's own quota), 3 a year (Apple's limit), 4 in all; Settings >
// Rate Eggscape stops it for good; a player who already rated never sees the window (the stores skip it themselves).
export const RATE_PEAKS = {
  buy: { why: 'their first purchase just landed', once: true },
  unlock: { why: 'a new look just unlocked' },
  boss: { why: 'a boss beaten with 3 stars' },
  finale: { why: 'every level won', once: true },
};
// The "Enjoying Eggscape? Go ad-free" card: a money ask (the gate's back-off after a "no", the rest after a purchase, a
// winning run left alone), at most once a week, from level 8 won, after a good moment (a 3-star win, or a streak of 3
// wins, shown when the run pauses at home), never to a player who owns ad-free, never where no money is sold (the web),
// never in the session the rating window had.
export const ADFREE = { fromLevel: 8, gapDays: 7, streak: 3 };
// The chip after an ad break ("Skip these breaks forever"): once a day at most; each one left untapped doubles the days
// before the next (1, 2, 4, 8).
export const CHIP = { backoffMax: 8 };
const wonLevel = (save, id) => { const st = (save && save.stars) || {}; return ['', 'e', 'h'].some((m) => (st[m + id] || 0) > 0); };
// ctx: { now, moment ('win' | a RATE_PEAKS key; default 'win'), won (this result was a win), stars, fast (the level was
// won in at most RATE.fast of its clock), session (this app session's id), sessMin (minutes played this session), sad
// (a purchase failed or a video did not load a moment ago) } -> { ok, why }
export function rateOk(save, ctx = {}) {
  const now = ctx.now || Date.now(), B = brainState(save), R = B.rate, D = save.dir || {}, days = ((save.offers && save.offers.days) || []).length;
  const no = (why) => ({ ok: false, why });
  const mo = RATE_PEAKS[ctx.moment] ? ctx.moment : 'win', P = RATE_PEAKS[mo];
  if (mo === 'win' && !ctx.won) return no('never on a fail');
  if (!wonLevel(save, RATE.fromLevel)) return no('before level 5 is won');
  const wins = winsAll(save);
  if (wins < RATE.fromWins) return no(`${wins} levels won in all: the first ask waits for ${RATE.fromWins}`);
  if (R.self) return no('rated from Settings: never again'); // (2026-12-05: the player rated, or chose to: the game never asks again)
  if (R.at.length >= RATE.lifetime) return no(`asked ${RATE.lifetime} times in all: never again`);
  if (P && P.once && R.used.includes(mo)) return no(`${mo}: a once-only moment, used`);
  if (ctx.session && R.sess === ctx.session) return no('once a session');
  if (ctx.session && B.adfree.sess === ctx.session) return no('the ad-free card had this session');
  const last = R.at[R.at.length - 1] || 0;
  if (R.at.length && wins - num(R.wins) < RATE.againWins) return no(`${wins - num(R.wins)} levels since the last ask: the next waits for ${RATE.againWins}`);
  if (R.at.filter((t) => now - t < 365 * DAY).length >= RATE.perYear) return no('3 this year');
  const hot = num(D.hot);
  let happy = '';
  if (P) happy = P.why;
  else {
    if (ctx.stars !== 3) return no('not a 3-star win');
    if (R.at.length) happy = `${RATE.againWins} levels won since the last ask`; // (asked before and, as far as the game can know, ignored)
    else happy = hot >= RATE.streak ? `a streak of ${hot}` : ctx.fast ? 'a fast clear' : num(ctx.sessMin) >= RATE.sessMin ? `${Math.floor(ctx.sessMin)} minutes this session` : days >= RATE.days ? `${days} play days` : '';
    if (!happy) return no('a 3-star win, but no streak, fast clear, long session or 3 play days');
  }
  const lost = (Array.isArray(D.recent) ? D.recent : []).slice(-5).filter((x) => x === 'f').length;
  if (lost >= RATE.lossesOf5) return no(`${lost} losses in the last 5 tries`);
  if (ctx.sad) return no('right after a failed purchase or a video that did not load');
  if (mo !== 'buy' && mo !== 'unlock') { const g = gate(save, 'win', ctx); if (!g.nudge) return no(g.why); } // (a shop moment: the player walked in, nothing else to wait for)
  return { ok: true, why: (P ? '' : 'a 3-star win and ') + happy };
}
export function rateNote(save, ctx = {}, now = Date.now()) {
  const B = brainState(save);
  B.rate.at = [...B.rate.at, now].slice(-12); B.rate.wins = winsAll(save); B.rate.sess = String(ctx.session || ''); if (RATE_PEAKS[ctx.moment] && !B.rate.used.includes(ctx.moment)) B.rate.used = [...B.rate.used, ctx.moment];
  note(save, 'ask', { id: 'rate', kind: 'rate' }, now);
}
// 2026-12-05 (mykee 13:54, where do users rate): Settings > "Rate Eggscape" opened the store's page by the player's own
// tap. Noted in the trace; the automatic rating ask stops for good (rateOk above).
export function rateSelf(save, now = Date.now()) {
  const B = brainState(save);
  B.rate.self = now;
  note(save, 'ask', { id: 'rate', kind: 'rate', res: 'self' }, now);
}
// ctx: { now, good (a 3-star win, or a streak of 3), moment ('win' | 'home'), store (money is sold here), session }
export function adFreeOk(save, ctx = {}) {
  const now = ctx.now || Date.now(), B = brainState(save), A = B.adfree, w = save.wallet || {};
  const no = (why) => ({ ok: false, why });
  if (w.noAds) return no('owns ad-free');
  if (!ctx.store) return no('no money is sold here');
  if (!wonLevel(save, ADFREE.fromLevel)) return no('before level 8 is won');
  if (!ctx.good) return no('not after a good moment');
  if (A.at && now - A.at < ADFREE.gapDays * DAY) return no('once a week');
  if (ctx.session && B.rate.sess === ctx.session) return no('the rating window had this session');
  const g = gate(save, ctx.moment || 'win', ctx);
  if (!g.money) return no(g.why);
  return { ok: true, why: 'a good moment, no ad-free yet' };
}
export function adFreeNote(save, event, ctx = {}, now = Date.now()) {
  const B = brainState(save);
  if (event === 'show') { B.adfree = { at: now, n: B.adfree.n + 1, sess: String(ctx.session || '') }; note(save, 'ask', { id: 'adfree', kind: 'money' }, now); }
  else if (event === 'yes' || event === 'no') note(save, event, { id: 'adfree' }, now);
}
// ctx: { now, store } -> { ok, why }
export function chipOk(save, ctx = {}) {
  const now = ctx.now || Date.now(), B = brainState(save), C = B.chip;
  if ((save.wallet || {}).noAds) return { ok: false, why: 'owns ad-free' };
  if (!ctx.store) return { ok: false, why: 'no money is sold here' };
  if (earlyDays(save)) return { ok: false, why: 'nothing before level 3 is won' };
  if (C.day === dayKey(now)) return { ok: false, why: 'once a day' };
  if (now < C.next) return { ok: false, why: `backing off after ${C.noes} untapped` };
  const g = gate(save, 'home', ctx);
  if (!g.nudge) return { ok: false, why: g.why };
  return { ok: true, why: 'a break just ended' };
}
export function chipNote(save, event, now = Date.now()) {
  const C = brainState(save).chip;
  if (event === 'show') C.day = dayKey(now);
  else if (event === 'yes') { C.noes = 0; C.next = 0; }
  else if (event === 'no') { C.noes = Math.min(4, C.noes + 1); C.next = now + Math.min(CHIP.backoffMax, 2 ** (C.noes - 1)) * DAY; }
}
