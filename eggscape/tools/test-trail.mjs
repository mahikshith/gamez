// The star trails' rules (src/trail.js, the trail's egg in src/economy.js): node tools/test-trail.mjs   (exits 1 on a failure). No browser.
import * as TR from '../src/trail.js';
import * as E from '../src/economy.js';
import { LEVELS } from '../src/data/levels.js';
import { readFileSync } from 'fs';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const stars = (n, from = 1, to = 6) => { const s = {}; for (let i = from; i <= to; i++) s[i] = n; return s; };
const T0 = TR.trailOf(0);

ok(!!T0 && T0.levels.length >= 2 && T0.need === 18, 'the Farm has a trail: at least two levels, and its gate asks three stars on each of the six Farm levels');
ok(TR.TRAILS.every((T) => T.levels.every((L, k) => L.id === TR.TRAIL_ID0 + T.w * 10 + k + 1 && !LEVELS.some((q) => q.id === L.id) && L.name && L.target >= 1 && L.time > 0)), 'a trail level has its own id (700 and up, never a road level\'s), a name, a target and a clock');
ok(TR.TRAILS.every((T) => E.SKINS[T.skin] && E.SKINS[T.skin].trail === T.w && E.TRAIL_SKINS.includes(T.skin) && !E.SKIN_ORDER.includes(T.skin)), 'each trail ends in its own egg, which is not on the shop\'s shelf');

{ // the gate reads stars and nothing else
  const rich = { stars: stars(2), wallet: { coins: 999999, premium: true, skins: E.SKIN_ORDER.slice() }, premium: true, unlocked: 61, noAds: true };
  ok(!TR.trailOpen(rich, 0), 'coins, Premium, every egg owned and the whole road unlocked do not open the gate: two stars a level is 12 of 18');
  ok(!TR.trailOpen({ stars: { ...stars(3), 4: 2 } }, 0), 'one level at two stars keeps it shut (17 of 18)');
  ok(TR.trailOpen({ stars: stars(3) }, 0), 'three stars on all six opens it, with an empty wallet');
  ok(TR.trailOpen({ stars: { ...stars(2), e1: 3, e2: 3, e3: 3, h4: 3, h5: 3, h6: 3 } }, 0), 'the best stars of any mode count (Easy and Hard too)');
  ok(TR.trailHave({ stars: stars(9) }, 0) === 18, 'a level counts three stars at most');
  ok(!TR.trailOpen({ stars: stars(3, 7, 12) }, 0), 'another world\'s stars do not open the Farm\'s gate');
  const src = readFileSync(new URL('../src/trail.js', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  ok(!/wallet|premium|purchase|coupon|\bads?\b/i.test(src), 'the rules module never reads the wallet, purchases, Premium or ads');
}
{ // the stops in order, the chest once
  const s = { stars: stars(3) };
  ok(TR.trailPlayable(s, 0, 0) && !TR.trailPlayable(s, 0, 1), 'the first stop can be played, the second not before the first is won');
  ok(!TR.trailPlayable({ stars: stars(2), trail: { stars: { '0:0': 3 } } }, 0, 1), 'behind a shut gate no stop can be played');
  ok(TR.trailNext(s, 0) === 0 && !TR.trailChestReady(s, 0) && TR.trailChest(s, 0) === null, 'no chest before the stops are won');
  const w1 = TR.trailWin(s, 0, 0, 2), w2 = TR.trailWin(s, 0, 0, 1), w3 = TR.trailWin(s, 0, 0, 3);
  ok(w1.fresh && !w2.fresh && w1.coins > w2.coins && TR.trailStars(s, 0, 0) === 3 && w3.prev === 2, 'a first win pays more than a replay; the best stars are kept (a worse replay takes none away)');
  ok(TR.trailPay(s, 0, 0) === w2.coins && TR.trailPay(s, 0, 1) === w1.coins, 'what a win would pay is told without filing it');
  ok(TR.trailPlayable(s, 0, 1) && TR.trailNext(s, 0) === 1, 'the second stop opens');
  for (let k = 1; k < T0.levels.length; k++) TR.trailWin(s, 0, k, 1);
  ok(TR.trailWon(s, 0) && TR.trailNext(s, 0) === -1 && TR.trailChestReady(s, 0), 'every stop won: the chest is ready');
  const c = TR.trailChest(s, 0);
  ok(c && c.skin === T0.skin && c.coins === T0.coins && TR.trailChestOpened(s, 0) && TR.trailChest(s, 0) === null, 'the chest gives the trail\'s egg and its coins, once');
  ok(TR.trailTotal(s) === 3 + (T0.levels.length - 1) && TR.TRAIL_MAX >= T0.levels.length * 3, 'the trail\'s stars are counted');
}
{ // the egg: found, never bought
  const w = { coins: 999999, skins: ['classic'], skin: 'classic' };
  ok(E.buySkin(w, 'sunflower') === null, 'the Sunflower egg cannot be bought, whatever the coins');
  const g = E.giftTrailSkin(w, 'sunflower');
  ok(g !== w && E.ownsSkin(g, 'sunflower') && g.skin === 'sunflower' && g.coins === w.coins, 'the chest puts it in the wallet and on, and takes no coins');
  ok(E.giftTrailSkin(g, 'sunflower') === g && E.giftTrailSkin(w, 'golden') === w, 'given once; a shop egg is never given this way');
}
console.log(bad ? `Star trails: ${bad} FAILED` : 'Star trails: all checks pass');
process.exit(bad ? 1 : 0);
