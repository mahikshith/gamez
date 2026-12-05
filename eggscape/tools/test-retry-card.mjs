// node tools/test-retry-card.mjs : RETRY opens the level card (2026-12-05, mykee 11:06: "make sure when users click on
// retry show the level card again to let the users select things they want"). Drives the dev build (dist/dev,
// `node tools/build.mjs --target web --dev` first): a road level lost on the fail page, RETRY shows its level card (not
// play); a staked retry takes its coins once (RETRY), never again on the card's PLAY; what was lent for the try is on
// the card and PLAY starts with it; backing out of the card keeps the paid stake and the lent boosters for the next try.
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
// a first loss: RETRY (free) opens the card, PLAY plays
const r1 = await p.evaluate(async () => {
  const E = __egg; E.start(11); F(20); GO(); LOSE();
  const at = E.G.screen, c0 = E.save.wallet.coins; await E.press('retry'); F(20);
  return { at, card: E.G.screen, coins: E.save.wallet.coins - c0, lv: E.G.level.id };
});
ok(r1.at === 'fail' && r1.card === 'intro' && r1.lv === 12 && r1.coins === 0, `a free RETRY opens level 12's card (${JSON.stringify(r1)})`);
const r2 = await p.evaluate(async () => { const E = __egg; GO(); return { scr: E.G.screen }; });
ok(r2.scr === 'play', 'the card\'s PLAY starts the try');
// two losses today: the next RETRY is staked; something lent for it; the Pacer's own gift may join
const r3 = await p.evaluate(async () => {
  const E = __egg; LOSE(); E.save.lent = ['snips']; E.save.wallet = { ...E.save.wallet, coins: 900 };
  const c0 = E.save.wallet.coins; await E.press('retry'); F(30); const c1 = E.save.wallet.coins;
  const lent = [...(E.save.lent || [])], held = E.save.stakeHeld ? { ...E.save.stakeHeld } : null, playBtn = E.ui.buttons.find((q) => q.id === 'go' || q.id === 'inext');
  GO(); F(10);
  return { scr1: 'intro', paid: c0 - c1, again: c1 - E.save.wallet.coins, lent, held, play: !!playBtn, scr: E.G.screen, boost: { ...E.G.boost }, lentAfter: (E.save.lent || []).length, heldAfter: !!E.save.stakeHeld };
});
ok(r3.paid > 0 && r3.held && r3.held.n === r3.paid, `the staked RETRY takes ${r3.paid} coins once and holds them for the try (${JSON.stringify(r3.held)})`);
ok(r3.lent.includes('snips') && r3.play, 'the lent Snips waits on the card (its PLAY, or the way to it, there)');
ok(r3.again === 0 && r3.scr === 'play' && !r3.heldAfter, 'the card\'s PLAY does not charge again; the try starts');
ok(r3.boost.snips === true && r3.lentAfter === 0, 'PLAY starts with what was lent (and it is used up)');
// back out of the card: the stake and the loan wait for the next try
const r4 = await p.evaluate(async () => {
  const E = __egg; LOSE(); E.save.lent = ['time']; const c0 = E.save.wallet.coins; await E.press('retry'); F(30);
  const paid = c0 - E.save.wallet.coins, card = E.G.screen; await E.press('levels'); F(30);
  const out = { scr: E.G.screen, held: !!E.save.stakeHeld, lent: [...(E.save.lent || [])] };
  E.start(11); F(20); const c1 = E.save.wallet.coins; GO(); F(10);
  return { paid, card, out, again: c1 - E.save.wallet.coins, scr: E.G.screen, boost: { ...E.G.boost } };
});
ok(r4.card === 'intro' && r4.out.scr === 'levels' && r4.out.held && r4.out.lent.includes('time'), `backing out keeps the paid stake (${r4.paid}) and the loan`);
ok(r4.again === 0 && r4.scr === 'play' && r4.boost.time === true, 'the next try from the map pays nothing more and starts with the loan');
ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
await b.close(); srv.close();
console.log(fails ? `FAIL ${fails}` : 'ALL OK');
process.exit(fails ? 1 : 0);
