// Lucky Run's rules (src/run.js): node tools/test-run.mjs   (exits 1 on a failure). No browser.
import { LEVELS } from '../src/data/levels.js';
import { DECK } from '../src/data/twistdeck.js';
import { dealPick, dealMix } from '../src/data/twists.js';
import * as RN from '../src/run.js';
import * as MINT from '../src/engine/mint.js';
import { BOOSTERS } from '../src/economy.js';
import { readFileSync } from 'fs';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const ALL = LEVELS.length + 1;

ok(RN.RUN_POWERS.every((p) => BOOSTERS[p]) && !RN.RUN_POWERS.includes('rewind') && RN.RUN_POWERS.length >= RN.RUN_PICKS + RN.RUN_LEN - 2, 'every power a run lends is a real booster, never the rewind, and there are enough for four picks of three');
ok(!RN.runReady(LEVELS, DECK, 1) && RN.runStart(7, LEVELS, DECK, 1) === null, 'a new player has no run (nothing in the deck fits him)');
ok(RN.runReady(LEVELS, DECK, ALL), 'a player at the end of the road has one');
{ // deals
  let good = 0, sorted = 0, proven = 0, distinct = 0, same = 0; const seen = new Set();
  for (let seed = 1; seed <= 200; seed++) {
    const d = RN.runDeals(seed, LEVELS, DECK, ALL), v = d.map((n) => dealPick(n, LEVELS).vault);
    if (d.length === RN.RUN_LEN) good++;
    if (v.every((x, i) => !i || x > v[i - 1])) sorted++;
    if (d.every((n) => DECK.includes(n))) proven++;
    if (new Set(v).size === RN.RUN_LEN) distinct++;
    if (String(RN.runDeals(seed, LEVELS, DECK, ALL)) === String(d)) same++;
    seen.add(String(d));
  }
  ok(good === 200 && proven === 200, '200 seeds: five deals each, every one from the proven deck');
  ok(distinct === 200 && sorted === 200, 'never the same vault twice in a run, and the vaults come in the road\'s order');
  ok(same === 200 && seen.size > 150, `the same seed deals the same run; different seeds differ (${seen.size} different runs of 200)`);
  const mid = RN.runFit(LEVELS, DECK, 25);
  ok(mid.every((n) => dealPick(n, LEVELS).vault < 25), 'a player at level 25 is only dealt vaults he has passed');
  ok(RN.runDeals(3, LEVELS, DECK, ALL).every((n) => dealMix(n, LEVELS).rings.length >= 4), 'every dealt level builds');
}
{ // a whole run
  let S = RN.runStart(11, LEVELS, DECK, ALL); const chest = MINT.FAUCETS.luckyRun.chest;
  ok(S && S.at === 0 && S.chest === 0 && !S.over && RN.runDeal(S) === S.deals[0], 'a run starts at its first deal with an empty chest');
  let fine = true, held = [];
  for (let i = 0; i < RN.RUN_LEN; i++) {
    S = RN.runWin(S);
    if (i < RN.RUN_LEN - 1) {
      const o = S.offer;
      fine = fine && o && o.length === RN.RUN_PICKS && new Set(o).size === RN.RUN_PICKS && o.every((p) => RN.RUN_POWERS.includes(p) && !held.includes(p)) && RN.runDeal(S) === S.deals[i + 1];
      const again = RN.runOffer(S); fine = fine && String(again) === String(o);
      S = RN.runPick(RN.runPick(S, 'not-a-power'), o[0]); held.push(o[0]);
      fine = fine && S.offer === null && String(S.powers) === String(held);
    }
  }
  ok(fine, 'after each of the first four wins: three different powers he does not hold yet, the same three if asked again, one taken');
  ok(S.over && S.won && S.chest === chest.reduce((a, b) => a + b, 0) && S.chest === RN.runFull() && RN.runPay(S).coins === S.chest && !!BOOSTERS[RN.runPay(S).booster], `the fifth win ends the run: ${S.chest} coins and one booster`);
  ok(Object.keys(RN.runBoost(S)).length === 4 && RN.runWin(S) === S && RN.runLose(S) === S, 'the last vault was played with four lent powers; an ended run does not move');
  let L = RN.runWin(RN.runWin(RN.runStart(11, LEVELS, DECK, ALL))); L = RN.runLose(RN.runPick(L, L.offer[1]));
  ok(L.over && !L.won && L.chest === chest[0] + chest[1] && RN.runPay(L).coins === L.chest && RN.runPay(L).booster === null, 'a loss ends the run and the chest stays his: nothing won is taken back');
  ok(RN.runPay(RN.runStart(11, LEVELS, DECK, ALL)).coins === 0, 'a run still going pays nothing yet');
}
{ // the purse
  const F = MINT.FAUCETS, win = F.win.show + F.win.egg * 3 + F.win.star * 3;
  ok(F.luckyRun.chest.length === RN.RUN_LEN && F.luckyRun.chest.every((c, i, a) => !i || c > a[i - 1]), 'the chest\'s steps grow');
  ok(RN.runFull() < win * 2 && F.luckyRun.perDay === 1, `a whole run (${RN.runFull()} coins, one a day) pays less than two level wins (${win} each)`);
  ok(RN.runFree({}, '2026-12-03') && !RN.runFree({ run: { day: '2026-12-03' } }, '2026-12-03') && RN.runFree({ run: { day: '2026-12-02' } }, '2026-12-03'), 'one free run a calendar day; a missed day changes nothing');
}
{ // the game (src/main.js, read as text: it cannot be loaded without a browser)
  const M = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const has = (t) => M.includes(t);
  ok(has("import * as RUN from './run.js'") && has('RUN.runWin(luckyS())') && has('RUN.runLose(luckyS())') && has('RUN.runPay(S)') && has('RUN.runBoost(luckyS())'), 'the game plays a run by the rules module: a win, a loss, the pay and the lent powers all come from src/run.js');
  ok(has("if (G.li === -3) luckyEnd(); else setScreen('fail')") && has("if (G.li === -3) { await press('levels'); break; } // a run's vault has one try"), 'a run vault lost goes to the run\'s end, never to the fail page, and Retry cannot replay it');
  ok(has("if (G.li === -3 && (G.screen === 'pause' || G.screen === 'play')) { luckyEnd(); break; }"), 'leaving a run vault in play ends the run (the chest is paid)');
  ok(has("save.run = { day: pay.coins > 0 ? today() : ''"), 'a run that ends with an empty chest does not use up the day');
  ok(/if \(G\.li < 0\) coins = G\.li === -1 /.test(M) && /const coinH = G\.li === -3( \|\| [^?]+)? \? 0 : D\.coinH/.test(M), 'a run vault pays no coins of its own: its win goes into the run\'s chest (no coin row on its win page)');
  ok(!/luckyRun\.chest|\[15, 20, 30, 45, 65\]/.test(M), 'the game holds none of the chest\'s numbers itself (they live in engine/mint.js)');
  { const m = M.match(/const LUCKY_LINE = (\{[^}]*\});/), LL = m ? Function('return ' + m[1])() : {}; ok(RN.RUN_POWERS.every((p) => LL[p] && LL[p].split(/\s+/).length <= 6), 'every power a run lends says what it does in six words at most'); }
  ok(has("case 'lucky:pick:stone':") && RN.RUN_POWERS.every((p) => has(`case 'lucky:pick:${p}':`)), 'every power a run can offer has its tap in the game');
}
console.log(bad ? `Lucky Run: ${bad} FAILED` : 'Lucky Run: all checks pass');
process.exit(bad ? 1 : 0);
