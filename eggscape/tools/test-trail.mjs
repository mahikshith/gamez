// The star trails' rules (src/trail.js, the trail's egg in src/economy.js): node tools/test-trail.mjs   (exits 1 on a failure). No browser.
import { RUN_POWERS } from '../src/run.js';
import * as TR from '../src/trail.js';
import * as E from '../src/economy.js';
import { LEVELS } from '../src/data/levels.js';
import { readFileSync } from 'fs';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const stars = (n, from = 1, to = 6) => { const s = {}; for (let i = from; i <= to; i++) s[i] = n; return s; };
const T0 = TR.trailOf(0);

ok(!!T0 && T0.levels.length >= 2 && T0.need === 18, 'the Farm has a trail: at least two levels, and its gate asks three stars on each of the six Farm levels');
ok(TR.TRAILS.every((T) => T.levels.every((L, k) => L.id === TR.TRAIL_ID0 + T.w * 10 + k + 1 && !LEVELS.some((q) => q.id === L.id) && L.name && L.target >= 1 && (L.time > 0 || (L.rule === 'guard' && L.waves && L.waves.length > 0)))), 'a trail level has its own id (700 and up, never a road level\'s), a name, a target and a clock (Guard the Nest has none: its waves are its clock)');
ok(T0.levels.length === 9 && T0.levels.map((L) => L.id).join() === '701,702,703,704,705,706,707,708,709' && T0.levels[8].name === 'Guard the Nest' && T0.levels[8].rule === 'guard', 'the Farm trail has nine stops (701 to 709); Guard the Nest is the last');
ok(TR.TRAILS.every((T) => E.SKINS[T.skin] && E.SKINS[T.skin].trail === T.w && E.TRAIL_SKINS.includes(T.skin) && !E.SKIN_ORDER.includes(T.skin)), 'each trail ends in its own egg, which is not on the shop\'s shelf');

{ // the gate reads stars and nothing else
  const rich = { stars: stars(2), wallet: { coins: 999999, premium: true, skins: E.SKIN_ORDER.slice() }, premium: true, unlocked: 61, noAds: true };
  ok(!TR.trailOpen(rich, 0), 'coins, Premium, every egg owned and the whole road unlocked do not open the gate: two stars a level is 12 of 18');
  ok(!TR.trailOpen({ stars: { ...stars(3), 4: 2 } }, 0), 'one level at two stars keeps it shut (17 of 18)');
  ok(TR.trailOpen({ stars: stars(3) }, 0), 'three stars on all six opens it, with an empty wallet');
  ok(TR.trailOpen({ stars: { ...stars(2), e1: 3, e2: 3, e3: 3, h4: 3, h5: 3, h6: 3 } }, 0), 'the best stars of any mode count (Easy and Hard too)');
  ok(TR.trailHave({ stars: stars(9) }, 0) === 18, 'a level counts three stars at most');
  ok(!TR.trailOpen({ stars: stars(3, 13, 18) }, 0), 'another world\'s stars do not open the Farm\'s gate');
  // 2026-12-09 (mykee: "special levels should unlock after reaching a certain point anyway"): the road key
  ok(TR.trailKeyId(0) === 8 && TR.trailKeyId(1) === 14, 'the road key: level 8 opens the Farm\'s trail, level 14 the Wild Woods\'');
  ok(!TR.trailOpen({ stars: { ...stars(1), 7: 1 } }, 0), 'one star a level and the next world\'s first level: still shut');
  ok(TR.trailOpen({ stars: { ...stars(1), 7: 1, 8: 1 } }, 0), 'winning level 8 opens the Farm\'s trail without a single three-star level');
  ok(TR.trailPieces({ stars: { ...stars(1), 7: 1, 8: 1 } }, 0).every((P) => P.whole && P.fill === 1), 'opened by the road key, both pieces are whole (the lock opens with its celebration)');
  const src = readFileSync(new URL('../src/trail.js', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  ok(!/wallet|premium|purchase|coupon|\bads?\b/i.test(src), 'the rules module never reads the wallet, purchases, Premium or ads');
}
{ // the lock is a puzzle of two pieces: a piece is whole when its three levels each have three stars
  const P = TR.trailPieces({ stars: { 1: 3, 2: 2, 3: 2, 4: 1 } }, 0);
  ok(TR.PIECES === 2 && P.length === 2 && P[0].rows.map((r) => r.id).join() === '1,2,3' && P[1].rows.map((r) => r.id).join() === '4,5,6', 'the Farm\'s lock is two pieces: levels 1 to 3 and levels 4 to 6');
  ok(P[0].stars === 7 && Math.abs(P[0].fill - 7 / 9) < 1e-9 && !P[0].whole && P[0].played && P[1].stars === 1 && !P[1].played && !P[1].whole, 'a piece short of whole is filled as far as its stars go (7 of 9), and knows whether its three levels are all won');
  let same = true; for (let n = 0; n < 4096; n++) { const st = {}; for (let i = 0; i < 6; i++) st[i + 1] = (n >> (i * 2)) & 3; if (TR.trailOpen({ stars: st }, 0) !== TR.trailPieces({ stars: st }, 0).every((q) => q.whole)) same = false; }
  ok(same, 'the gate is open exactly when every piece is whole (every mix of stars on the six levels)');
  ok(TR.trailPieces({ stars: { 1: 3, 2: 3, 3: 2 } }, 0)[0].whole === false && TR.trailPieces({ stars: { 1: 2, e1: 3, 2: 3, h3: 3 } }, 0)[0].whole, 'two levels at three stars and one at two is not a whole piece; the best stars of any mode count');
  ok(TR.pieceOf(1).p === 0 && TR.pieceOf(3).p === 0 && TR.pieceOf(4).p === 1 && TR.pieceOf(6).p === 1 && TR.pieceOf(6).w === 0 && TR.pieceOf(7).w === 1 && TR.pieceOf(13) === null, 'each Farm level feeds its piece (2026-12-08: the Wild Woods\' too, its forged branch); a world without a trail has none');
  // what the map shows, one thing at a time, each once
  const s = { stars: { 1: 3 } };
  let n = TR.pieceNews(s, 0);
  ok(n && n.kind === 'feed' && n.p === 0 && n.from === 0 && n.to === 3, 'a first win: its stars go into the first piece');
  TR.pieceFile(s, 0, n);
  ok(TR.pieceNews(s, 0) === null && TR.pieceFed(s, 0, 0) === 3 && !TR.pieceAsk(s, 0), 'shown once: nothing more to show, and no finger yet');
  s.stars = { 1: 3, 2: 2, 3: 2 }; n = TR.pieceNews(s, 0);
  ok(n.kind === 'deal' && n.from === 3 && n.to === 7, 'its third level won, some short of three stars: the piece is presented, off colour and part filled');
  TR.pieceFile(s, 0, n);
  ok(TR.pieceAsk(s, 0) && TR.pieceDealt(s, 0, 0) && TR.pieceNews(s, 0) === null, 'a ghost finger asks for a tap on it');
  TR.pieceTold(s, 0);
  ok(!TR.pieceAsk(s, 0), 'the gate tapped: it has explained itself, the finger is gone');
  s.stars[2] = 3; n = TR.pieceNews(s, 0); ok(n.kind === 'feed' && n.from === 7 && n.to === 8, 'a replay for three stars feeds it'); TR.pieceFile(s, 0, n);
  s.stars[3] = 3; n = TR.pieceNews(s, 0); ok(n.kind === 'whole' && n.p === 0 && n.to === 9, 'its last star: the piece is whole'); TR.pieceFile(s, 0, n);
  ok(TR.pieceNews(s, 0) === null && !TR.trailOpen(s, 0), 'one whole piece does not open the lock');
  Object.assign(s.stars, { 4: 3, 5: 3, 6: 3 }); n = TR.pieceNews(s, 0);
  ok(n.kind === 'whole' && n.p === 1 && n.from === 0, 'three levels in a row at three stars: a whole piece at once'); TR.pieceFile(s, 0, n);
  n = TR.pieceNews(s, 0); ok(n && n.kind === 'open' && TR.trailOpen(s, 0) && !TR.lockSeenOpen(s, 0), 'both whole and shown so: the lock opens'); TR.pieceFile(s, 0, n);
  ok(TR.pieceNews(s, 0) === null && TR.lockSeenOpen(s, 0) && !TR.pieceAsk(s, 0), 'it opens once');
  const old = { stars: { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3 } }; const seq = []; for (let k = 0; k < 9 && (n = TR.pieceNews(old, 0)); k++) { seq.push(n.kind + (n.p ?? '')); TR.pieceFile(old, 0, n); }
  ok(seq.join() === 'whole0,whole1,open', 'a save that already holds every star is shown its two pieces, then the lock opening (in that order)');
  const t2 = { stars: { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2 } }; n = TR.pieceNews(t2, 0); TR.pieceFile(t2, 0, n); TR.pieceTold(t2, 0); n = TR.pieceNews(t2, 0); TR.pieceFile(t2, 0, n); TR.pieceTold(t2, 0);
  const t3 = { ...t2, stars: { ...t2.stars } }; t3.trail = JSON.parse(JSON.stringify(t2.trail)); delete t3.trail.dealt['0:1']; n = TR.pieceNews(t3, 0); TR.pieceFile(t3, 0, n);
  ok(n.kind === 'deal' && !TR.pieceAsk(t3, 0), 'the finger asks twice in all, never a third time');
}
{ // the stops in order, the chest once
  const s = { stars: stars(3) };
  ok(TR.trailPlayable(s, 0, 0) && !TR.trailPlayable(s, 0, 1), 'the first stop can be played, the second not before the first is won');
  ok(!TR.trailPlayable({ stars: stars(2), trail: { stars: { '0:0': 3 } } }, 0, 1), 'behind a shut gate no stop can be played');
  ok(TR.trailNext(s, 0) === 0 && !TR.trailChestReady(s, 0) && TR.trailChest(s, 0) === null, 'no chest before the stops are won');
  const w1 = TR.trailWin(s, 0, 0, 2), w2 = TR.trailWin(s, 0, 0, 1), w3 = TR.trailWin(s, 0, 0, 3);
  ok(w1.fresh && !w2.fresh && w1.coins > w2.coins && TR.trailStars(s, 0, 0) === 3 && w3.prev === 2, 'a first win pays more than a replay; the best stars are kept (a worse replay takes none away)');
  ok(TR.trailPay(s, 0, 0) === w2.coins && TR.trailPay(s, 0, 1) === w1.coins, 'what a win would pay is told without filing it');
  { // 2026-12-05 review: a replayed stop counts in the same daily replay cap as the road's (main.js computeResult / endRun)
    const MAIN = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
    ok(TR.trailPaid(s, 0, 0) && !TR.trailPaid(s, 0, 1) && /trOff = trRe && !MINT\.replayPays\(save\.mint, today\(\)\)/.test(MAIN) && /coins = stars && !trOff \? TRL\.trailPay\(/.test(MAIN) && /\|\| G\.result\.trRp\) save\.mint = MINT\.replayTake\(/.test(MAIN), 'a replayed trail stop pays only inside the day\'s replay.perDay, and uses one of them');
  }
  ok(TR.trailPlayable(s, 0, 1) && TR.trailNext(s, 0) === 1, 'the second stop opens');
  for (let k = 1; k < T0.levels.length; k++) TR.trailWin(s, 0, k, 1);
  ok(TR.trailWon(s, 0) && TR.trailNext(s, 0) === -1 && TR.trailChestReady(s, 0), 'every stop won: the chest is ready');
  const c = TR.trailChest(s, 0);
  ok(c && c.skin === T0.skin && c.coins === T0.coins && TR.trailChestOpened(s, 0) && TR.trailChest(s, 0) === null, 'the chest gives the trail\'s egg and its coins, once');
  ok(TR.trailTotal(s) === 3 + (T0.levels.length - 1) && TR.TRAIL_MAX >= T0.levels.length * 3, 'the trail\'s stars are counted');
}
{ // 0.8.23 the Lucky Run on the trail: one of three powers after a stop's first win, lent for the next stop until it is won; the chest grows
  const T0 = TR.trailOf(0), n = T0.levels.length, s = { stars: {}, trail: {} };
  for (let i = 1; i <= 6; i++) s.stars[i] = 3;
  ok(TR.trailOfferDue(s, 0) === null && TR.trailLent(s, 0, 0) === null, 'no pick before the first stop is won: the first stop is played bare');
  let same = 0;
  for (let k = 1; k < n; k++) { const o = TR.trailOffer(0, k), p = k > 1 ? TR.trailOffer(0, k - 1) : []; ok(o.length === 3 && new Set(o).size === 3 && o.every((id) => RUN_POWERS.includes(id)), `stop ${k + 1}: three different powers (${o.join(', ')})`); if (p.length && o.every((id) => p.includes(id))) same++; }
  ok(!same && JSON.stringify(TR.trailOffer(0, 1)) === JSON.stringify(TR.trailOffer(0, 1)), 'never the same three as the stop before; the same on every phone');
  ok(TR.trailChestNow(s, 0) === 0, 'an empty chest before the first win');
  TR.trailWin(s, 0, 0, 1);
  const D = TR.trailOfferDue(s, 0);
  ok(D && D.k === 1 && D.offer.length === 3, 'the first stop won: three powers wait for the second');
  ok(!TR.trailPick(s, 0, 1, 'rewind') && !TR.trailPick(s, 0, 2, D.offer[0]) && TR.trailPower(s, 0, 1) === null, 'only one of the three, only for the stop to play');
  ok(TR.trailPick(s, 0, 1, D.offer[1]) && TR.trailPower(s, 0, 1) === D.offer[1] && TR.trailOfferDue(s, 0) === null && !TR.trailPick(s, 0, 1, D.offer[0]), 'taken once: no second pick for the same stop');
  ok(TR.trailLent(s, 0, 1) === D.offer[1] && TR.trailLent(s, 0, 0) === null && TR.trailLent(s, 0, 2) === null, 'it is lent on that stop only');
  const c1 = TR.trailChestNow(s, 0);
  TR.trailWin(s, 0, 1, 2);
  ok(TR.trailLent(s, 0, 1) === null, 'the stop won: the loan is over (a replay for stars is played bare)');
  const D2 = TR.trailOfferDue(s, 0), c2 = TR.trailChestNow(s, 0);
  ok(D2 && D2.k === 2, 'and three more wait for the stop after it');
  ok(c1 >= 10 && c2 > c1 && c2 < T0.coins, `the chest grows with every stop won (${c1}, ${c2} of ${T0.coins})`);
  let prev = c2, grew = true; for (let k = 2; k < n; k++) { TR.trailWin(s, 0, k, 1); const c = TR.trailChestNow(s, 0); if (c <= prev) grew = false; prev = c; }
  ok(grew && prev === T0.coins && TR.trailOfferDue(s, 0) === null, 'every stop won: the chest is whole, no pick is left');
  const S2 = JSON.parse(JSON.stringify(s)); S2.wallet = { coins: 0 }; const before = JSON.stringify(TR.trailOffer(0, 3)); S2.wallet.coins = 99999; S2.premium = true;
  ok(JSON.stringify(TR.trailOffer(0, 3)) === before, 'the offer reads no coins and no purchase');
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
