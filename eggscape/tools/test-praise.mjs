// In-level praise (0.8.20, src/ui/praise.js): node tools/test-praise.mjs (exits 1 on a failure). No browser. Checks the
// rules of the strategy: earned kinds only, one banner at a time, only a bigger one takes over, the gaps, silence under
// danger and in a teaching moment, the level's last banner exempt, words that do not repeat, the finish kinds.
// The module imports the star drawing from ui.js, which needs no canvas until it draws.
import { PRAISE, KINDS, newPraise, praiseAsk, praiseTick, praiseKindOf, finishKind } from '../src/ui/praise.js';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };

// ---------- what earns praise
ok(praiseKindOf({ type: 'save', combo: 1, perfect: false }) === '', 'a plain egg home: no banner (its own +points pop-up is the praise)');
ok(praiseKindOf({ type: 'save', combo: 1, perfect: true }) === 'perfect', 'a perfect drop');
ok(praiseKindOf({ type: 'save', combo: 2 }) === 'combo2' && praiseKindOf({ type: 'save', combo: 4 }) === 'combo3', 'two in a row, three and more in a row');
ok(praiseKindOf({ type: 'salLashMiss' }) === 'escape' && praiseKindOf({ type: 'thiefMiss' }) === 'escape', "a villain's strike that missed");
ok(praiseKindOf({ type: 'snakeRecoil' }) === 'beat' && praiseKindOf({ type: 'kitTumble' }) === 'beat', 'a villain beaten');
ok(praiseKindOf({ type: 'bump' }) === '' && praiseKindOf({ type: 'break' }) === '' && praiseKindOf(null) === '', 'nothing else: no filler');
for (const k in KINDS) ok(KINDS[k].words.length >= 2 && KINDS[k].words.every((w) => w.split(' ').length <= 3 && w.length <= 18), `${k}: ${KINDS[k].words.join(' / ')} (short)`);

// ---------- one at a time; only a bigger one takes over
{
  const P = newPraise();
  const a = praiseAsk(P, 'beat', 10);
  ok(a && a.tier === 2, 'a banner starts');
  ok(praiseAsk(P, 'perfect', 10.3) === null && praiseAsk(P, 'escape', 10.4) === null, 'the same size or smaller while one is up: dropped');
  const b = praiseAsk(P, 'combo3', 10.5);
  ok(b && b.tier === 3 && P.cur === b, 'a bigger one takes its place');
  ok(P.n === 2, 'dropped banners are not queued');
}
// ---------- the gaps
{
  const P = newPraise();
  praiseAsk(P, 'beat', 0); praiseTick(P, PRAISE.life[2] + 0.01);
  ok(P.cur === null, `a tier 2 banner is gone after ${PRAISE.life[2]} s`);
  const end = PRAISE.life[2];
  ok(praiseAsk(P, 'perfect', end + PRAISE.gap - 0.2) === null, `the same size again inside ${PRAISE.gap} s: dropped`);
  ok(praiseAsk(P, 'escape', end + PRAISE.gap - 0.2) === null, 'a smaller one inside the gap: dropped');
  ok(praiseAsk(P, 'combo3', end + PRAISE.over - 0.2) === null, `a bigger one inside ${PRAISE.over} s: dropped`);
  ok(!!praiseAsk(P, 'combo3', end + PRAISE.over + 0.1), `a bigger one after ${PRAISE.over} s: shown`);
  const P2 = newPraise(); praiseAsk(P2, 'beat', 0);
  ok(!!praiseAsk(P2, 'perfect', end + PRAISE.gap + 0.1), `the same size after ${PRAISE.gap} s: shown`);
  let n = 0; const P3 = newPraise(); for (let t = 0; t < 60; t += 0.25) if (praiseAsk(P3, 'beat', t)) n++;
  ok(n <= Math.ceil(60 / (PRAISE.gap + PRAISE.life[2])) + 1, `a minute of constant tier 2 events: ${n} banners at most`);
}
// ---------- never in the way
{
  const P = newPraise();
  ok(praiseAsk(P, 'beat', 0, { danger: PRAISE.danger }) === null, 'none while a villain is about to strike');
  ok(praiseAsk(P, 'combo3', 0, { busy: true }) === null, 'none in a teaching moment or under a card');
  ok(!!praiseAsk(P, 'beat', 0, { danger: PRAISE.danger - 0.1 }), 'a villain far off does not silence it');
  const F = newPraise(); praiseAsk(F, 'combo3', 0);
  ok(praiseAsk(F, 'allhome', 0.2) === null && !!praiseAsk(F, 'lightning', 0.2, { danger: 1, busy: true }), "the level's last banner: exempt from danger and gaps, but still only a bigger one takes over");
  const G = newPraise(); praiseAsk(G, 'beat', 0); praiseTick(G, 1.4);
  ok(!!praiseAsk(G, 'allhome', 1.5), 'the last banner does not wait for the gap');
}
// ---------- words rotate
{
  const P = newPraise(), seen = [];
  for (let i = 0, t = 0; i < 6; i++, t += 20) seen.push(praiseAsk(P, 'perfect', t).word);
  ok(seen.every((w, i) => !i || w !== seen[i - 1]), `never the same word twice running: ${seen.slice(0, 4).join(', ')}`);
}
// ---------- the finish
ok(finishKind({ used: 17, base: 60, lost: 0, eggs: 3 }) === 'lightning', `a win in under ${PRAISE.lightning * 100} % of the level's time: lightning`);
ok(finishKind({ used: 24, base: 60, lost: 1, eggs: 3 }) === 'speedy', `under ${PRAISE.speedy * 100} %: speedy (an egg lost does not take it away)`);
ok(finishKind({ used: 40, base: 60, lost: 0, eggs: 3 }) === 'allhome', 'not fast, every egg home: all home');
ok(finishKind({ used: 40, base: 60, lost: 1, eggs: 3 }) === '' && finishKind({ used: 40, base: 60, lost: 0, eggs: 1 }) === '', 'not fast, an egg lost (or a one-egg level): no last banner');
ok(finishKind({ used: 5, base: 0, lost: 0, eggs: 3 }) === 'allhome', 'a level without a clock has no fast finish');
ok(KINDS.lightning.tier > KINDS.combo3.tier, 'lightning is the biggest: it takes over a streak banner');

console.log(bad ? `\n${bad} FAILED` : '\nall passed');
process.exit(bad ? 1 : 0);
