// node tools/test-chick-charge.mjs : the in-level Chick Charge (2026-12-05, mykee 11:17: "if the user do not have enough
// coins or want to immediately use it we can let them buy inside the game it self"; 11:18: "they can even watch an ad").
// Drives the dev build (dist/dev): a tap on the chick while its ring is not full opens the sheet and the world holds
// still; Send takes the shop's Chick Charge price once and fills the ring; the flight keeps the meter's own fill; short
// of coins the sheet opens Get more coins; with the day's help used the video rests; Close resumes; none before level 6.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), page = path.join(root, 'dist/dev/index.html');
if (!fs.existsSync(page)) { console.log('FAIL no dev build: node tools/build.mjs --target web --dev'); process.exit(1); }
const srv = http.createServer((q, r) => fs.readFile(page, (e, d) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(d); })).listen(0);
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 450, height: 1000 } });
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto(`http://localhost:${srv.address().port}/?shop=app`);
await p.waitForFunction(() => window.__egg && ['title', 'levels', 'play'].includes(__egg.G.screen), null, { timeout: 60000 });
await p.evaluate(() => {
  const E = __egg; window.requestAnimationFrame = () => 0; window.F = (k) => { for (let i = 0; i < k; i++) E.frame(1 / 60); };
  const st = {}; for (let i = 1; i < 14; i++) st[i] = 2;
  E.setSave({ unlocked: 14, stars: st, age: '13+', mode: 'medium', wallet: { coins: 900 }, spin: { wins: 1, bank: 2, n: 5 }, seen: { pickN: 2, rsTried: 1, setOpen: 1, shopHand: 1 } });
  const s = E.save; for (let i = 1; i <= 60; i++) s.intro[i] = 1; s.strikeSeen = new Proxy({}, { get: () => 1 });
  window.QUIET = () => { E.G.toasts = []; E.G.toast = null; E.G.offer = null; E.G.nudge = null; E.G.stuckAsk = null; E.G.offerTried = true; };
  window.GO = () => { for (let k = 0; k < 4 && E.G.screen === 'intro'; k++) { E.press(k % 2 ? 'inext' : 'go'); F(3); } };
  window.LOSE = () => { QUIET(); F(30); E.G.sim.state = 'failed'; E.endRun(false); for (let k = 0; k < 300 && E.G.screen !== 'fail'; k++) F(1); F(60); for (let j = 0; j < 6 && E.G.got; j++) { E.press('got:tap'); F(40); } QUIET(); F(5); };
});

const r1 = await p.evaluate(() => {
  const E = __egg; E.start(11); F(20); GO(); QUIET(); for (let k = 0; k < 900 && E.G.sim.t < 4; k++) F(1); QUIET();
  const K = E.G.sim.stk; K.m = 0.3; F(5);
  const t0 = E.G.sim.t; E.press('strike'); F(60);
  const ids = E.ui.buttons.map((b) => b.id), held = E.G.sim.t === t0, C = E.chg();
  return { open: C.open, held, ids, price: C.price, sell: C.sell };
});
ok(r1.open && r1.held && ['chg:buy', 'chg:vid', 'chg:close'].every((i) => r1.ids.includes(i)), `a tap on the unfilled chick opens the sheet, the world holds (${r1.ids.join(',')})`);
const r2 = await p.evaluate(() => {
  const E = __egg, c0 = E.save.wallet.coins, n = E.chg().price; E.press('chg:buy'); F(2);
  const paid = c0 - E.save.wallet.coins, m = E.G.sim.stk.m, open = E.chg().open; F(90);
  const ready = E.G.sim.stkReady(), K = E.G.sim.stk, uses = K.uses, keep = K.keep;
  return { n, paid, m, open, ready, uses, keep, moving: E.G.sim.t > 0 };
});
ok(r2.paid === r2.n && r2.m === 1 && !r2.open && r2.ready, `Send takes ${r2.n} coins once and fills the ring; play resumes, the chick ready`);
ok(r2.uses === 0 && Math.abs(r2.keep - 0.3) < 0.05, 'the meter keeps its own fill for after the flight (no use counted)');
const r3 = await p.evaluate(() => {
  const E = __egg, S = E.G.sim; for (let k = 0; k < 600 && !(S.stkTargets().length); k++) F(1); E.press('strike'); F(5);
  return { m: S.stk.m, fly: !!S.stk.fly, uses: S.stk.uses };
});
ok(r3.fly && r3.uses === 0 && r3.m < 0.5, `the chick goes; the ring back to its own fill (${r3.m.toFixed(2)})`);
const r4 = await p.evaluate(() => {
  const E = __egg, S = E.G.sim; F(200); S.stk.fly = null; S.stk.m = 0.2; E.save.wallet = { ...E.save.wallet, coins: 40 }; F(2);
  E.press('strike'); F(20); const ids = E.ui.buttons.map((b) => b.id); E.press('chg:more'); F(10); const gm = !!E.G.getMore; E.press('gm:close'); F(10);
  const back = E.chg().open, c = E.save.wallet.coins;
  return { ids, gm, back, c };
});
ok(r4.ids.includes('chg:more') && !r4.ids.includes('chg:buy') && r4.gm && r4.back && r4.c === 40, 'short of coins: Coins opens Get more coins; closing it comes back to the sheet; nothing taken');
const r5 = await p.evaluate(() => {
  const E = __egg; const d = E.chg().day; E.save.mint = { ...(E.save.mint || {}), day: d, help: 99 }; F(10);
  const b = E.ui.buttons.find((q) => q.id === 'chg:vid'), vid = E.chg().vid; E.press('chg:vid'); F(5);
  const still = E.chg().open, t0 = E.G.sim.t; E.press('chg:close'); F(30);
  return { vid, disabled: !!(b && b.disabled), still, closed: !E.chg().open, moved: E.G.sim.t > t0 };
});
ok(!r5.vid && r5.still, 'with the day\'s free help used the video rests (Back tomorrow) and does nothing');
ok(r5.closed && r5.moved, 'Close resumes play');
const r6 = await p.evaluate(() => { const E = __egg; E.save.unlocked = 5; const s = E.chg().sell; E.save.unlocked = 14; return s; });
ok(r6 === false, 'never before level 6');
ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
await b.close(); srv.close();
console.log(fails ? `FAIL ${fails}` : 'ALL OK');
process.exit(fails ? 1 : 0);
