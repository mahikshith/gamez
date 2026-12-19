// Ads and purchases: one engine for every build (2026-11-15).
//
// The game asks this module, never a portal or the app shell directly. It decides WHETHER an ad may be offered or shown
// (the policy), and HOW (the provider: the portal SDK on the web, the Android shell's AdMob / Play Billing bridge in the
// app). Nothing here draws.
//
// Business model (mykee, 2026-11-12 / 11-15): the app is free. Revenue = rewarded ads, a few interstitials in the app
// only, cosmetic skins and coins, and one PREMIUM purchase ("buy the game"): no interstitials ever again, and every
// rewarded bonus is granted at once without an ad, plus the Golden Hen skin. Web portals keep "every ad is a reward"
// (the portal itself runs its between-level breaks through commercialBreak).
//
// Rewarded placements (always the player's choice, always a reward):
//   rewind   rewind 12 s after a fail       double   double the level's coins     coins   free coins (cooldown)
//   ally     a farm friend for this attempt booster  a free booster on the intro  (0.8.19: the hint is gone; the pause page's Help is a booster)
//   skip     skip a level you are stuck on  charge   one Chick Charge             gate    open the next world early
// Stuck help: after STUCK_FAILS fails in a row on one level the fail card offers Skip (ad, or coins) and a free charge.
// Interstitials (app only): ON again since 2026-12-08 (INTER.on; off 2026-11-20 to 12-08). Only when the win page closes,
// never before level INTER.from, at least INTER.levels wins AND INTER.gapS seconds apart, at most INTER.perDay a day, none
// after a loss or on a losing streak, none for payers; INTER.whale videos watched today space them twice as far apart. The win card's Bonus
// chest video runs on its own cadence (INTER.bonus).
// Real-money products (2026-11-16 shop revamp): the table lives in economy.js (IAP). The Android shell buys through Play
// Billing and hands every purchase it sees to window.__eggGrant(sku, token); the grant is idempotent per token, and the
// shell consumes or acknowledges a purchase only after that call returned true (so a crash mid-way never loses one).
// Payers (any purchase) and No Ads owners get no interstitials; rewarded ads stay their choice.
import portal from './sdk/portal.js';
import { IAP, grantIap, usdHint, SKIP_PRICE, PRICE_WAIT, usLocale, priceGap, setBadges, localHint } from './economy.js';
import { WORLD_N, firstOf, sizeOf, ROAD_N } from './road.js';
import * as GD from './guard.js'; // 0.8.17: refunds take the unlock back (the store's own record decides)

/* global __APP__, __DEV__ */
const APP = typeof __APP__ !== 'undefined' && __APP__;
// Real money lives in the app only. Web portals (Poki and the like) allow no in-game purchases and run their own ads:
// there the shop is coins only. A dev build previews the app's shop with ?shop=app (screenshots and QA).
const DEV = typeof __DEV__ !== 'undefined' && __DEV__;
const MONEY = APP || (DEV && typeof location !== 'undefined' && /[?&]shop=app\b/.test(location.search || ''));
export const PREMIUM_SKU = 'eggscape_premium';
export const PREMIUM_PRICE_HINT = usdHint(PREMIUM_SKU); // shown until the store returns the real localized price
export const STUCK_FAILS = 3;
export const SKIP_COINS = SKIP_PRICE; // 0.8.19: economy.js decides it (near a mid booster)
// 2026-11-20 shop 2.0 (mykee: "every ad should be beneficial, for the player and for us"): the app showed no
// interstitials. 2026-12-08 (mykee 18:12, after the ads plan: "let's go with short break ads as well ... start with after
// level 5"): AD BREAKS are on in the app, for players who have never paid, at natural ends only (the win page closing,
// a co-op match over), never as a level begins, never between a tap and what it starts, never during play:
//   from     the first break follows the win of level `from` (any mode once the road is past it)
//   levels   finished levels since the last break        gapS   seconds since the last break (or since the game opened)
//   whale    videos watched today that space a player's breaks twice as far apart (2026-12-10; they used to stop them)
//   perDay   breaks a day (2026-12-10 mykee 09:44: 8 -> 20, a player can binge the whole road in a day; the 3-win and 3-minute spacing does the pacing)                                
//   coopGapS a co-op match's break: seconds since the last break (no level count: a match is one)
// Never after a loss, nor on a losing streak (frustration), never for a payer or an ad-free owner. Web portals keep their
// own commercialBreak exactly as before. The win card's Bonus chest video keeps its own cadence (bonus).
// 2026-12-13 (mykee 19:37: "rework on the ads ... how many ads the user gonna see per day ... now we have more than 100
// levels"): the road is 111 levels, so a player who binges sees many more level ends than on the 60 road. The pace now
// follows where he is and how long he has played this sitting:
//   early    below level early.below the breaks are rarer (early.levels wins and early.gapS seconds): the hook first
//   late     from level late.from on (a player who stayed this long) late.gapS seconds is enough
//   perSession breaks in one sitting (a sitting ends after sessionGapS seconds away): past it, none until he comes back
//   afterVideoS no break this soon after a rewarded video he chose to watch (he just gave us one)
// So a binge of 1.5-minute levels sees about one break every 4 to 5 minutes, at most 6 a sitting and 20 a day; a
// 15-minute daily player sees 2 or 3.
// 2026-12-14 mykee 16:07 (played to 22 on Medium: "ads are not frequent at all ... at least make more interstitial ads"):
// levels 5-19 every 3 wins and 150 s (was 4 / 240), 20-59 every 2 wins and 120 s (was 3 / 180), 60+ every 2 wins and 90 s
// (was 3 / 150); 10 a sitting (was 6), 30 a day (was 20), 60 s after a chosen video (was 90). Kept: never before level 5,
// never after a loss, none for payers, a player who watched 3 videos today 6 minutes apart (whaleGapS, his 12-10 word).
// 2026-12-15 (mykee: "a small interstitial right after level 7"; "never saw a major ad until level 12, only interstitials ...
// more often"): INTER.at = wins that always end with a break (cadence and gap aside; caps, payers and losses as ever), and
// the early pace 2 wins / 100 s (was 3 / 150), later 2 / 100 s (was 120)
// 2026-12-15 13:04 (mykee: "it's not restricted to level 7 ... add more ads in other worlds as well ... same kind of rules"):
// every world has its own fixed break points too, on the first win of its 3rd and 7th levels (World 1: 7 and 12; the long
// World 2 also its 12th). Same rules as level 7: the "Ad break" card first, never after a loss, none for payers, the day and
// sitting caps hold; a replay is paced as usual.
const breakPoints = () => { const at = [7]; for (let w = 0; w < WORLD_N; w++) { const f = firstOf(w), n = sizeOf(w); for (const k of w === 0 ? [11] : n >= 14 ? [2, 6, 11] : [2, 6]) if (f + k <= ROAD_N) at.push(f + k); } return at; };
// 2026-12-15 13:46 (mykee: "swap some of the interstitials with rewarded interstitials ... take the shop, the coin engine and
// the level engine into account"): every bonusEvery-th break is a BONUS BREAK (a rewarded interstitial) when one is loaded:
// the game's own card first (what it gives, a 5 s count, No thanks), then the video; watched to the end it lends a booster
// for the next level (never coins: the Mint's coin budget stays as proven, and a lent booster is gone after one try, so it
// shows the player what boosters do without leaving him rich). No thanks costs nothing and shows no ad; the break pace is
// not reset, so the next plain break comes on the usual pace (fewer ads lost).
// 2026-12-17 (mykee: "user could always make the decision to not see the ads ... they could anyway get the freebies from
// the casino, or easily buy them from the coins ... do a cost comparison ... we could replace them with interstitial
// ads"): BONUS BREAKS ARE OFF (bonusEvery 0). Every break is a plain interstitial again, on the same pace and the same
// fixed points; the card, the rewarded-interstitial unit and the code stay, off. The comparison is in
// /mnt/project-files/eggscape/0831/fix-1217/rewarded-interstitial-vs-interstitial.md.
// 2026-12-18 (mykee: "for every 3 levels we could introduce interstitial ads ... adjust the ads"): one break every 3 levels
// on every part of the road (was every 2), the same 100 s floor, the same fixed points, caps and rules.
export const INTER = { on: true, from: 5, at: breakPoints(), bonusEvery: 0, bonusLead: 5, gapS: 100, levels: 3, perDay: 30, perSession: 10, sessionGapS: 1800, afterVideoS: 60, early: { below: 20, levels: 3, gapS: 100 }, late: { from: 60, gapS: 90 }, whale: 3, whaleGapS: 360, coopGapS: 120, bonus: { gapS: 240, levels: 3 } };

const locale = () => { try { return (typeof navigator !== 'undefined' && (navigator.language || (navigator.languages || [])[0])) || 'en-US'; } catch (_) { return 'en-US'; } };
if (!usLocale(locale())) setBadges(false); // (until the store says it sells in US dollars)
const st = { busy: false, lastInter: Date.now(), sinceInter: 0, sessN: 0, lastEnd: Date.now(), lastVideo: 0, lastBonus: 0, sinceBonus: 0, prices: {}, amt: {}, fails: {}, seq: 0, pending: new Map(), adWait: new Set(), childSafe: false };
let save = null, persist = () => {}, onGrant = () => {}, onRevoke = () => {};

// the Android shell answers through these globals: window.__eggAd(id, ok), window.__eggBuy(id, ok, state),
// window.__eggGrant(sku, token) -> true once the grant is saved, window.__eggPrice(sku, price)
function bridge() { try { return APP && typeof window !== 'undefined' && window.EggApp ? window.EggApp : null; } catch (_) { return null; } }
// apply a purchase to the save. True when it is safely recorded (also when the token was granted before), so the shell
// may consume / acknowledge it; false when the game cannot take it yet (no save loaded): the shell keeps it for later.
// again: a one-time product the store says was granted and acknowledged before (a reinstall or a cleared save): the unlock
// comes back, its coins and boosts are not paid twice (the token list went with the old save)
function grant(sku, token, again) {
  if (!save || !save.wallet || !IAP[sku]) return false;
  const before = save.wallet, r = grantIap(before, sku, again === true && IAP[sku].type === 'once' ? '' : token, Date.now(), again === true ? null : st.amt[sku] || null); // (2026-12-18: the amount he paid, in his store's currency)
  const g = GD.onGrant(save.guard, sku, token, before, r.wallet, r.granted, Date.now()); // remembered with its token (src/guard.js)
  save.wallet = g.wallet; save.guard = g.guard;
  persist();
  if (r.granted) { try { onGrant(sku); } catch (_) { /* the game's thank-you is cosmetic */ } }
  return true;
}
if (typeof window !== 'undefined') {
  window.__eggAd = (id, ok) => { st.adWait.delete(id); const p = st.pending.get(id); if (p) { st.pending.delete(id); p(!!ok); } };
  window.__eggBuy = (id, ok, state) => { const p = st.pending.get(id); if (p) { st.pending.delete(id); p(ok ? true : state === 'pending' ? 'pending' : false); } };
  window.__eggGrant = (sku, token, again) => grant(String(sku || ''), String(token || ''), again === true);
  // older shells only report Premium ownership (no token): the entitlement is applied, nothing is paid twice
  window.__eggOwned = (sku, on) => { if (on && sku === PREMIUM_SKU) grant(PREMIUM_SKU, ''); };
  window.__eggPrice = (sku, price, micros, cur) => { if (IAP[sku] && price) { st.prices[sku] = String(price); if (Number(micros) > 0 && /^[A-Z]{3}$/.test(String(cur || ''))) st.amt[sku] = { m: Number(micros), cur: String(cur), f: String(price) }; setBadges(String(cur) === 'USD'); } }; // (12-18: the US-worked badges only in a US-dollar store)
  // 0.8.17: the one-time products the store lists for this account, after a SUCCESSFUL query only (Monetization.java
  // restore). A purchase it stops listing is taken back after two such checks an hour apart (src/guard.js).
  window.__eggStore = (json) => {
    if (!save || !save.wallet) return false;
    let owned = null;
    try { owned = JSON.parse(String(json)); } catch (_) { return false; }
    if (!Array.isArray(owned) || !online()) return false; // a phone that is offline may answer from a cache: not counted
    const r = GD.check(save.guard, save.wallet, owned, Date.now());
    save.guard = r.guard; save.wallet = r.wallet;
    persist();
    if (r.revoked.length) { try { onRevoke(r.revoked); } catch (_) { /* the game's line is cosmetic */ } }
    return true;
  };
}
const devBreaks = () => DEV && typeof location !== 'undefined' && /[?&]breaks=1\b/.test(location.search || '');
// today's ad breaks, from the save ({ day, n, all })
export function localDay(d = new Date()) { const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
function breakDay() {
  const day = localDay(), a = (save && save.adb) || {}; // (the player's own midnight, not UTC's)
  return a.day === day ? { day, n: a.n | 0 } : { day, n: 0 };
}
const online = () => { try { return typeof navigator === 'undefined' || navigator.onLine !== false; } catch (_) { return true; } };
// 0.8.17 the iPhone shell (window.EGG_APP, no __APP__) has no ad SDK yet: its videos are unavailable, never free
const iosShell = () => { try { return !APP && typeof window !== 'undefined' && window.EGG_APP === true && !(window.EggApp && typeof window.EggApp.showRewarded === 'function'); } catch (_) { return false; } };
// is a rewarded ad loaded (Android: Monetization.adReady), asked at most once a second
const rdy = { t: -1e9, v: true };
function adLoaded(b) {
  if (typeof b.adReady !== 'function') return true; // an older shell: it cannot tell
  const now = Date.now();
  if (now - rdy.t > 1000) { rdy.t = now; try { rdy.v = b.adReady() !== false; } catch (_) { rdy.v = true; } }
  return rdy.v;
}
function callNative(fn, ...args) {
  const b = bridge();
  if (!b || typeof b[fn] !== 'function') return Promise.resolve(false);
  const id = 'r' + ++st.seq;
  const ad = fn === 'showRewarded' || fn === 'showInterstitial' || fn === 'showBonusBreak';
  return new Promise((resolve) => {
    st.pending.set(id, resolve);
    if (ad) st.adWait.add(id);
    // never hold the game (main.js also lets go of an ad wait after a few seconds of the game showing again: ads.cancelWait)
    setTimeout(() => { st.adWait.delete(id); if (st.pending.has(id)) { st.pending.delete(id); resolve(false); } }, 120000);
    try { b[fn](...args, id); } catch (_) { st.adWait.delete(id); st.pending.delete(id); resolve(false); }
  });
}

export const ads = {
  // the game hands over its save (wallet.noAds lives there) and how to persist it
  attach(s, persistFn, grantFn) {
    save = s; persist = persistFn || persist; onGrant = grantFn || onGrant;
    const b = bridge();
    if (b && typeof b.restorePurchases === 'function') { try { b.restorePurchases(); } catch (_) { /* optional */ } }
  },
  rebind(s) { save = s; },
  // the game's calm line when a refunded purchase was taken back (skus)
  onRevoke(fn) { onRevoke = fn || onRevoke; },
  // 0.8.17: can a video be shown right now? Offline, no ad loaded, or the iPhone shell (no ads wired): no. Unlock
  // Everything owners need no video. Every video button shows its offline state when this is false.
  get videoOk() {
    if (this.premium) return true;
    if (!online() || iosShell()) return false;
    const b = bridge();
    if (b) return typeof b.showRewarded === 'function' && adLoaded(b);
    return true;
  },
  // why not: 'offline' (no connection) or 'none' (online, but no video loaded, or no ads on this phone yet: the iPhone)
  get videoWhy() { return this.videoOk ? '' : !online() ? 'offline' : 'none'; },
  get premium() { return !!(save && save.wallet && save.wallet.noAds); },
  get canBuyPremium() { return this.canBuy && !this.premium; },
  get premiumPrice() { return this.price(PREMIUM_SKU); },
  // real-money products are shown at all (the app; never on a web portal)
  get moneyShop() { return MONEY; },
  // the app can take real money right now (the Android bridge is there)
  get canBuy() { const b = bridge(); return !!(b && typeof b.buy === 'function'); },
  // the localized price from Google once it arrived, else the USD hint from the table
  // (2026-12-18: outside the US a neutral mark until then: prices differ by country)
  price(sku) { return st.prices[sku] || (usLocale(locale()) ? usdHint(sku) : localHint(sku, locale()) || PRICE_WAIT); },
  // "Only X more" from sku a up to b: the two store prices' gap in the store's currency; in the US before the store
  // answered, the table's dollars; else null (the caller says it without a number)
  priceGap(a, b) {
    if (st.amt[a] && st.amt[b]) return priceGap(st.amt[a], st.amt[b], locale());
    if (st.prices[a] || st.prices[b] || !usLocale(locale()) || !IAP[a] || !IAP[b] || !(IAP[b].usd > IAP[a].usd)) return null;
    return '$' + Math.round((IAP[b].usd - IAP[a].usd) * 100) / 100;
  },
  get payer() { return !!(save && save.wallet && (save.wallet.payer || save.wallet.noInter)); },
  // child-safe ads (the age gate in offers.js): ad requests are tagged child-directed from now on
  setChildSafe(on) {
    st.childSafe = !!on;
    const b = bridge();
    if (b && typeof b.setChildSafe === 'function') { try { b.setChildSafe(st.childSafe); } catch (_) { /* older shell */ } }
  },
  get childSafe() { return st.childSafe; },
  get busy() { return st.busy; },
  // 0.8.1: mykee's test ad left the game greyed out with no way back. When the ad's screen closes without telling us
  // (the system dropped it, the app was reopened from its icon), the player gets out with "Back to game" or Back.
  // A rewarded ad given up this way pays nothing (Android already answers with the real result when it can).
  cancelWait() {
    let n = 0;
    for (const id of st.adWait) { const p = st.pending.get(id); st.pending.delete(id); if (p) { p(false); n++; } }
    st.adWait.clear();
    return n;
  },

  // a rewarded placement: resolves true when the reward is earned. Premium players get it without an ad.
  async rewarded(tag) {
    if (this.premium) return true;
    if (st.busy || !this.videoOk) { if (!this.videoOk) st.sadAt = Date.now(); return false; } // no free reward in place of a video (the iPhone shell used to pay after 1.2 s)
    st.busy = true;
    let ok = false;
    try {
      const b = bridge();
      ok = b && typeof b.showRewarded === 'function' ? await callNative('showRewarded', String(tag || 'reward')) : await portal.rewarded(tag);
    } catch (_) { ok = false; }
    st.busy = false;
    if (!ok) st.sadAt = Date.now(); else this.noteVideo(); // (no ad break right after a video he chose: INTER.afterVideoS)
    return ok;
  },

  // between levels. App: an interstitial when the policy allows it. Web: the portal's own break (it paces itself).
  // info: { levelId (the road's progress for a level outside the road), afterFail, coop, videosToday }
  async between(info = {}) {
    this.sitting(); st.lastEnd = Date.now();
    st.sinceInter++; st.sinceBonus++;
    const b = bridge();
    if (!b && devBreaks() && this.breakDue(info)) { await new Promise((r) => setTimeout(r, 600)); this.noteBreak(info.levelId); st.devShown = (st.devShown | 0) + 1; return true; } // (dev ?breaks=1: a stand-in break, for tests and shots)
    if (!b) { try { await portal.commercialBreak(); } catch (_) { /* fail open */ } return; }
    if (!this.breakDue(info)) return;
    st.busy = true;
    let shown = false;
    try { if (await callNative('showInterstitial')) { this.noteBreak(info.levelId); shown = true; } } catch (_) { /* fail open */ }
    st.busy = false;
    return shown; // (2026-12-05: the chip after a break, main.js breakChip)
  },
  // 2026-12-15 is this due break a bonus break? (every INTER.bonusEvery-th break, a bonus video loaded; not in co-op)
  bonusTurn(info = {}) {
    if (info.coop || !(INTER.bonusEvery > 0)) return false;
    if ((((save && save.adb && save.adb.all) | 0) + 1) % INTER.bonusEvery !== 0) return false;
    const b = bridge();
    if (!b) return devBreaks();
    try { return typeof b.bonusReady === 'function' && b.bonusReady() === true; } catch (_) { return false; }
  },
  // the bonus break itself (watch: the player let the card run or tapped Watch). True when the video was watched to the
  // end (the reward is the game's to give). No thanks: the level counts toward the pace, no ad, no break noted.
  async bonusBreak(info = {}, watch = true) {
    this.sitting(); st.lastEnd = Date.now(); st.sinceInter++; st.sinceBonus++;
    if (!watch) { if (save && INTER.at.includes(info.levelId)) { save.adAt = { ...(save.adAt || {}), [info.levelId]: 1 }; persist(); } return false; } // (a fixed point the player said No thanks to is used up all the same)
    const b = bridge();
    if (!b) { await new Promise((r) => setTimeout(r, 600)); this.noteBreak(info.levelId); st.devShown = (st.devShown | 0) + 1; return true; } // (dev ?breaks=1 stand-in)
    st.busy = true;
    let ok = false;
    try { ok = await callNative('showBonusBreak'); } catch (_) { ok = false; }
    st.busy = false;
    if (ok) this.noteBreak(info.levelId);
    return ok;
  },
  // is an ad break due now (the app; a loaded one where the shell can tell)? info as between's, counted BEFORE between()
  breakDue(info = {}) { return this.breakWhy(info) === 'due'; },
  breakWhy({ levelId = 0, afterFail = false, coop = false, videosToday = 0, pending = 0 } = {}) {
    if (!INTER.on) return 'off';
    if (!APP && !devBreaks()) return 'web';
    if (this.premium || this.payer) return 'payer';
    if (afterFail) return 'after a loss';
    if (!coop && levelId < INTER.from) return 'before level ' + INTER.from;
    const pace = this.pace(levelId);
    const gapS = !coop && videosToday >= INTER.whale ? Math.max(pace.gapS, INTER.whaleGapS) : pace.gapS; // (2026-12-10 mykee 09:54: a player who watched INTER.whale videos today still gets breaks, twice as far apart; before: none at all)
    const d = breakDay(), now = Date.now();
    if (d.n >= INTER.perDay) return 'day cap';
    this.sitting();
    if (st.sessN >= INTER.perSession) return 'sitting cap';
    if (now - st.lastVideo < INTER.afterVideoS * 1000) return 'just watched a video';
    if (!coop && INTER.at.includes(levelId) && !(save && save.adAt && save.adAt[levelId])) { const b0 = bridge(); if (b0 && typeof b0.interReady === 'function') { try { if (!b0.interReady()) return 'none loaded'; } catch (_) { return 'none loaded'; } } return 'due'; } // (its first win only: a replay of 7 is paced as usual)
    if (coop) { if (now - st.lastInter < INTER.coopGapS * 1000) return 'co-op gap'; }
    else if (st.sinceInter + pending < pace.levels || now - st.lastInter < gapS * 1000) return 'cadence';
    const b = bridge();
    if (b && typeof b.interReady === 'function') { try { if (!b.interReady()) return 'none loaded'; } catch (_) { return 'none loaded'; } }
    return 'due';
  },
  // the break pace where he is on the road (INTER.early / late)
  pace(levelId = 0) { return levelId < INTER.early.below ? INTER.early : { levels: INTER.levels, gapS: levelId >= INTER.late.from ? INTER.late.gapS : INTER.gapS }; },
  // a new sitting after INTER.sessionGapS away: its break count starts again
  sitting() { if (Date.now() - st.lastEnd > INTER.sessionGapS * 1000) st.sessN = 0; },
  get sittingBreaks() { return st.sessN; },
  noteVideo() { st.lastVideo = Date.now(); },
  noteBreak(levelId) { st.lastInter = Date.now(); st.sinceInter = 0; st.sessN++; const d = breakDay(); d.n++; if (save) { save.adb = { ...d, all: ((save.adb && save.adb.all) | 0) + 1 }; if (INTER.at.includes(levelId)) save.adAt = { ...(save.adAt || {}), [levelId]: 1 }; persist(); } },
  get devShown() { return st.devShown | 0; },
  get breaksAll() { return (save && save.adb && save.adb.all) | 0; },
  interstitialAllowed(info = {}) { return this.breakDue(info); },
  cadence() { return st.sinceInter >= INTER.levels && Date.now() - st.lastInter >= INTER.gapS * 1000; },
  // the win card's Bonus chest (app only), on its own cadence (it was the ad break's before 2026-12-08), never on a
  // losing streak (main.js passes frustrated: DR.frustration >= 0.5). Payers and Premium get it too (Premium: no video).
  bonusDue({ levelId = 0, frustrated = false } = {}) {
    if (!MONEY || frustrated || levelId < INTER.from) return false;
    return st.sinceBonus >= INTER.bonus.levels && Date.now() - st.lastBonus >= INTER.bonus.gapS * 1000;
  },
  noteBonus() { st.lastBonus = Date.now(); st.sinceBonus = 0; },
  // tests: the break clock as if the game had been open long enough
  _breakClock(lastAgoS = 1e4, since = 99, sess = 0) { st.lastInter = Date.now() - lastAgoS * 1000; st.sinceInter = since; st.sessN = sess; st.lastVideo = 0; },

  // stuck detection: the fail card asks how many times in a row this level was lost
  fail(levelId) { st.fails[levelId] = (st.fails[levelId] || 0) + 1; return st.fails[levelId]; },
  won(levelId) { delete st.fails[levelId]; },
  fails(levelId) { return st.fails[levelId] || 0; },
  stuck(levelId) { return (st.fails[levelId] || 0) >= STUCK_FAILS; },

  // buy a real-money product (app only). Resolves 'web' (no store here), true (bought; the grant already arrived through
  // __eggGrant), 'pending' (the payment is still being processed: granted later when Play reports it), or false.
  async purchase(sku) {
    if (!IAP[sku] || !MONEY) return false;
    if (!this.canBuy) return 'web';
    if (st.busy) return false;
    st.busy = true;
    let r = false;
    try { r = await callNative('buy', sku); } catch (_) { r = false; }
    st.busy = false;
    if (r === false) st.sadAt = Date.now();
    return r;
  },
  // 2026-12-05 the store's own rating window (main.js rateMaybe): the Android shell's In-App Review, the iPhone shell's
  // requestReview, both on window.EggApp (the iPhone's bridge has no __APP__ build flag, so it is asked for directly).
  // A web page has no store window: nothing happens there. True when a shell took the ask (whether the store shows its
  // window is the store's own choice, and it never says).
  askReview() {
    try { const b = typeof window !== 'undefined' ? window.EggApp : null; if (!b || typeof b.askReview !== 'function') return false; b.askReview(); return true; } catch (_) { return false; }
  },
  // when a purchase last failed or a video did not load (the rating window waits a while after one: brain.js rateOk)
  get sadAt() { return st.sadAt || 0; },
  async buyPremium() { return this.premium || (await this.purchase(PREMIUM_SKU)) === true; },
  restore() { const b = bridge(); if (b && typeof b.restorePurchases === 'function') { try { b.restorePurchases(); } catch (_) { /* optional */ } } },
};
export default ads;
