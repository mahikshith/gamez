// The first levels' tour (0.8.17; mykee: "Initial levels like 1, 2 and 3: introduce the user to the settings and
// everything in the pause menu, and shop too"; "many users feel there are too many buttons"). No new buttons and one
// or two words at most: a gold ring and the teaching hand on what is already there. Each step once ever (save.seen),
// never a sheet, never holding a tap (any touch ends it and still does its job), never in play's busy moments.
//   pauseBtn   once level 1 is won, the first quiet spell of play (hands off, nothing else on screen): the ring and the
//              hand on the pause button, "Pause" under it (~2.6 s)
//   pausePage  the first time the pause page opens: the ring speed, the sound switches and Resume light up in turn (~2 s)
//              (0.8.19, the rebuilt page: the turtle-to-hare slider, the three round switches top right, the big Resume)
//   shop       once level 3 is won (director.js earlyDays over), on the map or the pause page: the hand on the shop
//              button and one free taste (an egg to try free). It shows where the shop is: never a price, never an offer.
// Every step asks the Brain's gate first (brain.js: a tour step is not an ask; in play only in a quiet spell).
// Pure: the numbers and rules here (tools/test-tour.mjs); main.js draws.
import { gate } from './brain.js';
import { earlyDays } from './director.js';

export const TOUR = { pauseAfter: 3, pauseIdle: 2.5, pauseLen: 2.6, pageDelay: 0.3, pageStep: 0.7, pageLen: 2.3, shopLen: 4.5 };
const KEY = { pauseBtn: 'tourPause', pausePage: 'tourPP', shop: 'tourShop' };
export const TOUR_STEPS = Object.keys(KEY);

export const tourSeen = (save, step) => !!(save && save.seen && save.seen[KEY[step]]);
export function tourMark(save, step) { if (KEY[step]) save.seen = { ...(save.seen || {}), [KEY[step]]: 1 }; return save; }

// may this step start now? ctx: { screen, levelId (the road level in hand; 0 for none), won1 (level 1 is won),
//   quiet (play: hands off long enough and nothing else on screen), busy (a sheet, a trip, another hand ...), now }
export function tourMay(save, step, ctx = {}) {
  if (!save || !KEY[step] || tourSeen(save, step) || ctx.busy) return false;
  const lv = Number(ctx.levelId) || 0;
  if (step === 'pauseBtn') {
    if (ctx.screen !== 'play' || !ctx.won1 || lv < 2 || !ctx.quiet) return false;
    return gate(save, 'play', { ...ctx, tour: true }).nudge;
  }
  if (step === 'pausePage') {
    if (ctx.screen !== 'pause' || lv < 1) return false;
    return gate(save, 'pause', { ...ctx, tour: true }).nudge;
  }
  if (step === 'shop') { // nothing of the shop is pointed at before level 3 is won, and never in play
    if (earlyDays(save) || !['levels', 'title', 'pause'].includes(ctx.screen)) return false;
    return gate(save, ctx.screen === 'pause' ? 'pause' : 'home', { ...ctx, tour: true }).nudge;
  }
  return false;
}

// the pause page's steps at el seconds since it opened: 'rs' (ring speed), 'snd' (the switches), 'go' (Resume), the
// ring's opacity a, and done. Calm motion: the three at once, steady. has: which of them the page shows.
export function tourPageAt(el, calm = false, has = { rs: true, snd: true, go: true }) {
  const T = TOUR, t = el - T.pageDelay, order = ['rs', 'snd', 'go'].filter((k) => has[k]);
  if (t < 0) return { on: [], a: 0, done: false };
  if (t >= T.pageLen || !order.length) return { on: [], a: 0, done: true };
  const a = Math.min(1, t / 0.15, (T.pageLen - t) / 0.3);
  if (calm) return { on: order, a, done: false };
  const step = Math.min(order.length - 1, Math.floor(t / T.pageStep));
  return { on: [order[step]], a, step, done: false };
}

// the free taste: the first egg (else outfit) not owned that may be tried free now. items: [{ key, owned, canTry }].
// Only the key goes out: the tour shows the thing, never what it costs.
export function shopTaste(items) {
  const L = (Array.isArray(items) ? items : []).filter((i) => i && !i.owned && i.canTry && /^(skin|hen):/.test(i.key));
  const t = L.find((i) => /^skin:/.test(i.key)) || L[0];
  return t ? t.key : null;
}

// ---------------------------------------------------------------- 0.8.23 THE FEATURE FINGER
// mykee 2026-12-03 18:17: "if the user did not click on the shop button for 5 to 7 levels ... show ghost finger on top
// of the shop ... we should have some dynamic rule: if the user did not interact with any of the features ... a ghost
// finger, or blinking ... the user should be able to interact with all the features that we properly build"; 17:23:
// "when the player has enough coins after 3 or 4 levels, a ghost finger should point to the shop, once in a while".
// One rule for every feature that has a button on the page (FEAT.keys, in the order they are asked): the save counts
// the levels he finishes (won or lost); a feature he has not opened, nor been shown, for FEAT.idle of them gets the ring
// and the teaching hand for FEAT.len seconds, on the map or on a win page whose show is over. The shop sooner
// (FEAT.rich) while his coins reach something there he does not own. One feature a page visit, the longest wait first
// only by this order; being shown counts as a visit, so it comes back only after FEAT.idle more levels: once in a
// while, never every page. Never before level 3 is won, never in play, never a price, a word, a clock or an offer:
// it shows where the thing is, and any tap ends it. The same for every player: nothing here reads what he paid.
export const FEAT = { idle: 5, rich: 3, len: 4.5, keys: ['shop', 'spin', 'side', 'run', 'coop'], screens: ['levels', 'win', 'title'] }; // 2026-12-08: 'coop' (the home page's Co-op button) and the home page itself
const featS = (save) => { const f = save && save.feat && typeof save.feat === 'object' ? save.feat : {}; return { n: Math.max(0, Math.floor(Number(f.n) || 0)), at: f.at && typeof f.at === 'object' ? { ...f.at } : {} }; };
// a level was finished (a win or a loss)
export function featPlayed(save) { const f = featS(save); save.feat = { n: f.n + 1, at: f.at }; return save; }
// he opened the feature himself, or it was just pointed at
export function featNote(save, key) { if (!FEAT.keys.includes(key)) return save; const f = featS(save); save.feat = { n: f.n, at: { ...f.at, [key]: f.n } }; return save; }
export const featIdle = (save, key) => { const f = featS(save); return f.n - Math.min(f.n, Math.max(0, Math.floor(Number(f.at[key]) || 0))); };
// which feature to point at now, or null. ctx: { screen, busy, on: { key: its button is on the page and may be tapped },
//   rich (his coins reach something in the shop he does not own), fresh (they reach something new since his last visit) }
export function featPick(save, ctx = {}) {
  if (!save || ctx.busy || !FEAT.screens.includes(ctx.screen) || earlyDays(save)) return null;
  if (!tourSeen(save, 'shop')) return null; // the shop's own first tour comes first
  if (!gate(save, 'home', { ...ctx, tour: true }).nudge) return null;
  const on = ctx.on || {};
  // 0.8.24 (mykee 2026-12-07: "figure out where the coins start increasing and nudge the user into the shop ... if they
  // don't go, that's fine, but nudge them properly later"): the moment his coins first reach something new in the shop
  // (ctx.fresh, the shop's red mark), the very next still page; after that every FEAT.rich levels while they reach
  // something, else every FEAT.idle
  for (const key of FEAT.keys) if (on[key] && featIdle(save, key) >= (key === 'shop' && ctx.fresh ? 1 : key === 'shop' && ctx.rich ? FEAT.rich : FEAT.idle)) return key;
  return null;
}

// ---------------------------------------------------------------- 2026-12-08 THE INVITE CARD
// mykee 2026-12-08 18:30: "If the user keep on going solo playing and forget about the co-op and the shop, we need to
// remind them properly ... redirect them to the co-op and add a ghost finger"; 18:50: "after finishing a couple of
// levels ... somewhere between 7 or 8 ... if the user hasn't tested the shop or co-op, we should show a pop-up".
// A card on the map after a level, for a player who has NEVER opened that thing: the shop from INVITE.shop.from road
// levels won (only while his coins really buy a look: the card names it and its price in coins), co-op from
// INVITE.coop.from. "Later" brings it back after INVITE[k].again more finished levels, INVITE[k].max times in all; one
// card a session, INVITE.gap finished levels at least between any two. Once he has opened it himself, never again: from
// then on the feature finger (FEAT, 'coop' on the home page) points at it now and then when he leaves it alone.
export const INVITE = { shop: { from: 7, again: 5, max: 5 }, coop: { from: 8, again: 5, max: 5 }, gap: 2 }; // (2026-12-13: five times at most, was three: the road is 111 levels now)
const invS = (save) => { const v = save && save.inv && typeof save.inv === 'object' ? save.inv : {}; const one = (o) => ({ n: Math.max(0, Math.floor(Number(o && o.n) || 0)), at: Math.max(0, Math.floor(Number(o && o.at) || 0)) }); return { shop: one(v.shop), coop: one(v.coop), last: Math.max(-1e9, Math.floor(Number(v.last) || -1e9)) }; };
export const inviteState = invS;
// which card now, or null. ctx: { screen, busy, sessDone (a card already came this session), won (road levels won),
//   shopOpened (he has opened the shop himself), rich (his coins buy a look he does not own), coopPlayed (a co-op match played) }
export function invitePick(save, ctx = {}) {
  if (!save || ctx.busy || ctx.sessDone || ctx.screen !== 'levels' || earlyDays(save)) return null;
  const S = invS(save), n = featS(save).n, won = Math.max(0, Number(ctx.won) || 0);
  if (n - S.last < INVITE.gap) return null;
  const due = (k) => { const R = INVITE[k], s = S[k]; return won >= R.from && s.n < R.max && (s.n === 0 || n - s.at >= R.again); };
  if (!ctx.shopOpened && ctx.rich && due('shop')) return 'shop';
  if (!ctx.coopPlayed && due('coop')) return 'coop';
  return null;
}
// the card showed: counted (its answer does not matter: "Later" and a tap on it both count as shown)
export function inviteMark(save, key) { if (!INVITE[key]) return save; const S = invS(save), n = featS(save).n; save.inv = { ...S, [key]: { n: S[key].n + 1, at: n }, last: n }; return save; }
