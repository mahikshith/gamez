// node tools/test-breaks.mjs : the ad breaks (2026-12-08, mykee 18:12: "let's go with short break ads as well ... start
// with after level 5"; co-op: "right after player win ... a very short ad slot"). The dev build with ?breaks=1&shop=app
// stands a 0.6 s stand-in in for the app's interstitial. Checks, through REAL wins and NEXT:
//   - no break before level 5's win; one after a later win when the cadence allows, the "Ad break" card first;
//   - never after a loss, never for a payer, a player who watched 3 videos today gets them 6 minutes apart, at most INTER.perDay (30 since 2026-12-14, mykee 16:07: more breaks) a day;
//   - the break comes as the win page closes (NEXT), before the map: never after PLAY;
//   - co-op: the break comes 2.6 s into the winner's celebration, Rematch and Players wait for it, then arrive.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), page = path.join(root, 'dist/dev/index.html'), OUT = process.env.OUT || '';
if (!fs.existsSync(page)) { console.log('FAIL no dev build: node tools/build.mjs --target web --dev'); process.exit(1); }
const srv = http.createServer((q, r) => fs.readFile(page, (e, d) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(d); })).listen(0);
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const b = await chromium.launch();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fresh(o = {}) {
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.errs = errs;
  await p.goto(`http://localhost:${srv.address().port}/?shop=app&breaks=1`);
  await p.waitForFunction(() => window.__egg && ['title', 'levels', 'play'].includes(__egg.G.screen), null, { timeout: 60000 });
  await p.evaluate((o) => {
    const E = __egg; window.requestAnimationFrame = () => 0; window.F = (k) => { for (let i = 0; i < k; i++) E.frame(1 / 60); };
    const st = {}; for (let i = 1; i < o.unl; i++) st[i] = 3;
    E.setSave({ unlocked: o.unl, stars: st, age: '13+', wallet: { coins: 300, ...(o.wallet || {}) } });
    const s = E.save; for (let i = 1; i <= 60; i++) s.intro[i] = 1; s.strikeSeen = new Proxy({}, { get: () => 1 });
    if (o.videos) { const d = new Date(); s.offers = { ...(s.offers || {}), adsDay: { day: `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`, n: o.videos } }; }
    if (o.adb) s.adb = o.adb;
    window.WIN = (lv) => { E.start(lv - 1); F(20); for (let k = 0; k < 4 && E.G.screen === 'intro'; k++) { E.press(k % 2 ? 'inext' : 'go'); F(3); } if (E.G.screen === 'intro') E.G.screen = 'play'; F(2);
      E.step(1); for (const e of E.G.sim.aliveEggs()) E.G.sim.saveEgg(e); for (let f = 0; f < 1500 && !(E.G.screen === 'win' && E.ui.buttons.some((q) => q.id === 'next')); f++) F(1); return E.G.screen; };
  }, { unl: 12, ...o });
  return p;
}
// win level lv, tap NEXT, and watch: the card, the stand-in ad, and where it lands
async function winNext(p, lv) {
  const sc = await p.evaluate((lv) => { __egg.ads._breakClock(); return WIN(lv); }, lv);
  const n0 = await p.evaluate(() => __egg.ads.devShown);
  await p.evaluate(() => { __egg.press('next'); });
  let card = false, busy = false;
  for (let i = 0; i < 40; i++) { const s = await p.evaluate(() => { F(2); return { c: !!__egg.G.breakCard, b: !!__egg.G.adBusy, scr: __egg.G.screen }; }); card ||= s.c; busy ||= s.b; if (!s.c && !s.b && i > 3) break; await sleep(60); }
  const r = await p.evaluate((n0) => ({ shown: __egg.ads.devShown - n0, screen: __egg.G.screen, adb: __egg.save.adb }), n0);
  return { sc, card, busy, ...r };
}

{ const p = await fresh({ unl: 6 }); const r = await winNext(p, 3);
  ok(r.sc === 'win' && r.shown === 0 && !r.card, `level 3 won: no break (${JSON.stringify(r)})`);
  const r2 = await winNext(p, 5);
  ok(r2.shown === 1 && r2.card, `level 5 won: the "Ad break" card, then the break (${r2.shown}, card ${r2.card})`);
  ok(r2.screen === 'levels', `after it the map, never a level that starts by itself (${r2.screen})`);
  if (OUT) { await p.evaluate(() => { __egg.ads._breakClock(); WIN(6); __egg.press('next'); }); await sleep(450); await p.evaluate(() => F(20)); await p.screenshot({ path: OUT + '/ad-break-card.png' }); await sleep(1500); }
  const r3 = await p.evaluate(() => { __egg.ads._breakClock(9999, 0); return __egg.ads.breakWhy({ levelId: 8 }); });
  ok(r3 === 'cadence', `right after a break: none until the next wins and minutes pass (${r3})`);
  ok(p.errs.length === 0, 'no page errors ' + p.errs.slice(0, 2).join(' | '));
  await p.close(); }
{ // 2026-12-15 (mykee: "a small interstitial right after level 7"): level 7's first win always ends with a break, even
  // straight after another one; a replay of level 7 is paced as usual
  const p = await fresh({ unl: 8 }); const r5 = await winNext(p, 5);
  const w = await p.evaluate(() => __egg.ads.breakWhy({ levelId: 7 }));
  ok(r5.shown === 1 && w === 'due', `level 7 just after level 5's break: due all the same (${r5.shown}, ${w})`);
  // 2026-12-15 (mykee 13:46): the 2nd break is a BONUS break: its card (a booster for the next level, a 5 s count, No
  // thanks) first; Watch plays it and puts the booster in his free pouch (2026-12-15 14:47)
  const r7 = await p.evaluate(async () => { const n0 = __egg.ads.devShown; let card = false; WIN(7); __egg.press('next'); for (let i = 0; i < 60 && __egg.ads.devShown === n0; i++) { F(2); if (__egg.G.bonusAsk && !card) { card = __egg.G.bonusAsk.id; __egg.press('bb:go'); } await new Promise((r) => setTimeout(r, 60)); } for (let i = 0; i < 20 && !__egg.G.got; i++) { F(2); await new Promise((r) => setTimeout(r, 60)); } return { shown: __egg.ads.devShown - n0, at: __egg.save.adAt, card, lent: (__egg.save.pouch || []).map((q) => q.id), got: __egg.G.got && __egg.G.got.items[0].art }; });
  ok(r7.shown === 1 && r7.at && r7.at[7], `level 7 won: the break comes (${JSON.stringify(r7)})`);
  ok(r7.card && (r7.lent || []).includes(r7.card) && r7.got === 'boost:' + r7.card, `it is the bonus break: its card, then the booster put in his free pouch and shown (${JSON.stringify(r7)})`);
  const again = await p.evaluate(() => __egg.ads.breakWhy({ levelId: 7 }));
  ok(again === 'cadence', `level 7 replayed right after: no second fixed break (${again})`);
  ok(p.errs.length === 0, 'no page errors ' + p.errs.slice(0, 2).join(' | '));
  await p.close(); }
{ // 2026-12-15 a FULL free pouch: the bonus break's gift would only push one out, so the 2nd break is a plain one
  const p = await fresh({ unl: 8, adb: { all: 1 } });
  const r = await p.evaluate(async () => { const t = Date.now() + 9e6; __egg.save.pouch = [{ id: 'stone', exp: t }, { id: 'sponge', exp: t }, { id: 'nest', exp: t }]; __egg.ads._breakClock(); const n0 = __egg.ads.devShown; let card = false; WIN(7); __egg.press('next'); for (let i = 0; i < 60 && __egg.ads.devShown === n0; i++) { F(2); if (__egg.G.bonusAsk) card = true; await new Promise((r) => setTimeout(r, 60)); } return { card, shown: __egg.ads.devShown - n0, pouch: __egg.save.pouch.length }; });
  ok(!r.card && r.shown === 1 && r.pouch === 3, `full pouch: no bonus card, the plain break plays (${JSON.stringify(r)})`);
  ok(p.errs.length === 0, 'no page errors ' + p.errs.slice(0, 2).join(' | '));
  await p.close(); }
{ // the bonus break's No thanks: no ad, nothing given, and the break pace runs on (the next plain break comes as usual)
  const p = await fresh({ unl: 8, adb: { all: 1 } });
  const r = await p.evaluate(async () => { __egg.ads._breakClock(); const n0 = __egg.ads.devShown; let card = false; WIN(7); __egg.press('next'); for (let i = 0; i < 30 && !card; i++) { F(2); if (__egg.G.bonusAsk) { card = true; __egg.press('bb:no'); } await new Promise((r) => setTimeout(r, 60)); } for (let i = 0; i < 10; i++) { F(2); await new Promise((r) => setTimeout(r, 40)); } return { card, shown: __egg.ads.devShown - n0, lent: (__egg.save.pouch || []).map((q) => q.id), got: !!(__egg.G.got && __egg.G.got.items.some((i) => i.lent)), screen: __egg.G.screen, at: __egg.save.adAt, all: __egg.save.adb.all }; });
  ok(r.card && r.shown === 0 && !(r.lent || []).length && r.screen === 'levels', `No thanks: no video, nothing lent, on to the map (${JSON.stringify(r)})`);
  ok(r.at && r.at[7] && r.all === 1, `No thanks uses up level 7's fixed point and counts no break (${JSON.stringify(r)})`);
  // the count runs out by itself: the video plays
  const t = await p.evaluate(async () => { __egg.ads._breakClock(); __egg.save.adAt = {}; const n0 = __egg.ads.devShown; WIN(7); __egg.press('next'); for (let i = 0; i < 40 && !__egg.G.bonusAsk; i++) { F(2); await new Promise((r) => setTimeout(r, 40)); } const had = !!__egg.G.bonusAsk; for (let i = 0; i < 80 && __egg.ads.devShown === n0; i++) { F(6); await new Promise((r) => setTimeout(r, 40)); } return { had, shown: __egg.ads.devShown - n0 }; });
  ok(t.had && t.shown === 1, `left alone, the count ends and the video plays (${JSON.stringify(t)})`);
  ok(p.errs.length === 0, 'no page errors ' + p.errs.slice(0, 2).join(' | '));
  await p.close(); }
{ const p = await fresh({ wallet: { payer: true } }); const r = await winNext(p, 8); ok(r.shown === 0, `a payer: no break (${r.shown})`); await p.close(); }
{ const p = await fresh({ videos: 3 }); const r = await winNext(p, 8); ok(r.shown === 1, `three videos watched today: the breaks still come (${r.shown})`);
  const w1 = await p.evaluate(() => { __egg.ads._breakClock(240, 9); return __egg.ads.breakWhy({ levelId: 9, videosToday: 3 }); }), w2 = await p.evaluate(() => { __egg.ads._breakClock(400, 9); return __egg.ads.breakWhy({ levelId: 9, videosToday: 3 }); }), w3 = await p.evaluate(() => { __egg.ads._breakClock(240, 9); return __egg.ads.breakWhy({ levelId: 9, videosToday: 0 }); });
  ok(w1 === 'cadence' && w2 === 'due' && w3 === 'due', `three videos: six minutes apart, not three (${w1} / ${w2}; no videos at 4 min: ${w3})`); await p.close(); }
{ const dd = new Date(), pd = (n) => String(n).padStart(2, '0'), day = dd.getFullYear() + '-' + pd(dd.getMonth() + 1) + '-' + pd(dd.getDate()); const p = await fresh({ adb: { day, n: 30, all: 40 } }); const r = await winNext(p, 8); ok(r.shown === 0, `thirty breaks today already: no more (${r.shown})`); await p.close(); }
{ const dd = new Date(), pd = (n) => String(n).padStart(2, '0'), day = dd.getFullYear() + '-' + pd(dd.getMonth() + 1) + '-' + pd(dd.getDate()); const p = await fresh({ adb: { day, n: 29, all: 40 } }); const w = await p.evaluate(() => { __egg.ads._breakClock(9999, 9); return __egg.ads.breakWhy({ levelId: 8 }); }); ok(w !== 'day cap', `twenty-nine breaks today: one more may come (${w})`); await p.close(); }
{ const p = await fresh(); const w = await p.evaluate(() => __egg.ads.breakWhy({ levelId: 8, afterFail: true })); ok(w === 'after a loss', 'never after a loss (' + w + ')'); await p.close(); }

// ---- the daily chest doubled for a video
{ const p = await fresh({ unl: 12 }); const ev = (f, a) => p.evaluate(f, a);
  await ev(() => { const E = __egg; E.G.screen = 'title'; E.G.screenT = 5; F(5); E.press('home:chest'); F(150); });
  const has = await ev(() => ({ dbl: !!(__egg.G.got && __egg.G.got.dbl), btn: __egg.ui.buttons.some((q) => q.id === 'got:dbl'), c: __egg.save.wallet.coins }));
  ok(has.dbl && has.btn, 'the daily chest: a Double it video under what it gave ' + JSON.stringify(has));
  if (OUT) await p.screenshot({ path: OUT + '/chest-offer.png' });
  await ev(() => __egg.press('got:dbl')); await sleep(2500); await ev(() => F(30));
  const c1 = await ev(() => ({ c: __egg.save.wallet.coins, done: !!(__egg.G.got && __egg.G.got.dblDone), btn: __egg.ui.buttons.some((q) => q.id === 'got:dbl') }));
  ok(c1.done && c1.c > has.c && !c1.btn, `the video paid the chest's coins again (${has.c} -> ${c1.c}), the button is gone`);
  if (OUT) await p.screenshot({ path: OUT + '/chest-double.png' });
  ok(p.errs.length === 0, 'chest: no page errors ' + p.errs.slice(0, 2).join(' | '));
  await p.close(); }

// ---- co-op
{ const p = await fresh({ unl: 30 }); const ev = (f, a) => p.evaluate(f, a);
  await ev(() => { const E = __egg; E.G.screen = 'title'; E.G.screenT = 5; F(5); window.EGG = (i) => { E.coop().s[i].g.sim.savedLog.push({ test: 1 }); F(2); }; window.HAS = (id) => E.ui.buttons.some((q) => q.id === id); });
  await ev(() => { __egg.press('coop'); F(30); __egg.press('co:play:pest'); F(40); __egg.press('co:done:0'); F(40); __egg.press('co:passok'); F(40); __egg.press('co:done:1'); F(120); __egg.press('co:howok'); F(60 * 3); __egg.press('co:ready:0'); __egg.press('co:ready:1'); F(60 * 4.5); });
  ok(await ev(() => __egg.coop().phase === 'play'), 'co-op: a Pest Swap match runs');
  await ev(() => { __egg.ads._breakClock(); for (let i = 0; i < 6; i++) EGG(1); F(70); });
  ok(await ev(() => __egg.coop().phase === 'over' && !!__egg.coop().brk), 'co-op: the match is won, a break is due');
  ok(await ev(() => { F(60); return !HAS('co:again:1') && !HAS('co:lobby:1'); }), 'co-op: Rematch and Players wait for the break');
  let card = false; for (let i = 0; i < 40; i++) { const s = await ev(() => { F(2); return { c: !!__egg.G.breakCard, b: !!__egg.G.adBusy, on: __egg.coop().brkOn, brk: !!__egg.coop().brk }; }); card ||= s.c; if (i > 3 && !s.c && !s.b && !s.on && !s.brk) break; await sleep(60); }
  const dbg = await ev(() => ({ brk: __egg.coop().brk, on: __egg.coop().brkOn, t: __egg.G.t, shown: __egg.ads.devShown, scr: __egg.G.screen, ph: __egg.coop().phase }));
  ok(card && (await ev(() => __egg.ads.devShown)) === 1, 'co-op: the "Ad break" card, then the break ' + JSON.stringify(dbg));
  ok(await ev(() => { F(60); return HAS('co:again:1') && HAS('co:lobby:1'); }), 'co-op: then Rematch and Players arrive');
  ok(p.errs.length === 0, 'co-op: no page errors ' + p.errs.slice(0, 2).join(' | '));
  await p.close(); }
await b.close(); srv.close();
console.log(fails ? `${fails} FAILED` : 'all ad break checks passed');
process.exit(fails ? 1 : 0);
