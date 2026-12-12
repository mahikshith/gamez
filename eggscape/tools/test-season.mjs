// node tools/test-season.mjs : the Christmas looks really leave (2026-12-09, mykee 11:19: "if you are having real
// deadlines, make sure they are workable ... rather than showing things, make sure they are workable"). The notes say
// "The Christmas looks leave on January 6", so from January 7 to November 30 a Christmas look not owned is off every
// shelf: the Hens and Eggs pages, the sets, Today's Deal, the weekend sales, the dress-up wins, the shop's tips and the
// notes. One owned stays the player's. December 1 they come back. Pure checks, then the real shop at a moved clock.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../src/economy.js';
import * as SALE from '../src/sales.js';
import * as DR from '../src/director.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const at = (y, m, d) => new Date(y, m - 1, d, 12).getTime();
const XH = ['santa', 'elf', 'reindeer'], XE = ['bauble', 'candy', 'frosty'];

ok(!E.offSeason('hen:santa', at(2026, 12, 1)) && !E.offSeason('hen:santa', at(2026, 12, 25)) && !E.offSeason('hen:santa', at(2027, 1, 6)), 'in season 1 December to 6 January');
ok(E.offSeason('hen:santa', at(2027, 1, 7)) && E.offSeason('skin:candy', at(2027, 6, 1)) && E.offSeason('set:winter', at(2027, 11, 30)), 'off sale from 7 January to 30 November');
ok(!E.offSeason('hen:farmer', at(2027, 6, 1)) && !E.offSeason('hen:snowy', at(2027, 6, 1)) && !E.offSeason('hen:cocoa', at(2027, 6, 1)), 'every other look all year (the snowy and cocoa winter outfits too: the Starter Nest holds Cocoa)');

// Today's Deal and the weekend sales, every day of a year
const key = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
let dealBad = [], saleBad = [], xmasSaleSeen = false;
for (let ms = at(2026, 12, 1); ms < at(2027, 12, 31); ms += 864e5) {
  const day = key(ms), off = !E.xmasDay(ms), D = E.dailyDeal(E.defaultWallet(), day);
  if (off && D && E.XMAS_ONLY.includes(D.key)) dealBad.push(day + ' ' + D.key);
  for (const S of SALE.salesOn(day)) for (const k of S.keys || []) { if (E.XMAS_ONLY.includes(k)) { if (off) saleBad.push(day + ' ' + k); else xmasSaleSeen = true; } }
}
ok(!dealBad.length, `Today's Deal never offers a Christmas look out of season ${dealBad.slice(0, 3).join(' ')}`);
ok(!saleBad.length, `no weekend sale of Christmas looks out of season ${saleBad.slice(0, 3).join(' ')}`);
ok(xmasSaleSeen, 'the Christmas sets still get their sale weekends in the season');

// the dress-up wins
let dressBad = [];
for (let ms = at(2027, 1, 7); ms < at(2027, 11, 30); ms += 864e5 * 3) {
  const d = new Date(ms), save = {};
  for (let w = 0; w < 40; w++) { const C = DR.dressWin(save, { levelId: 20, day: key(ms), month: d.getMonth(), world: 1, coins: 9000, owned: ['classic'], hot: 5 }); if (C && XH.includes(C.id)) dressBad.push(key(ms) + ' ' + C.id); }
}
ok(!dressBad.length, `a dress-up win never shows a Christmas outfit out of season ${dressBad.slice(0, 3).join(' ')}`);

// the real shop with the clock moved to March: no Christmas look on its shelves, one owned still there
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), page = path.join(root, 'dist/dev/index.html');
if (!fs.existsSync(page)) { console.log('FAIL no dev build: node tools/build.mjs --target web --dev'); process.exit(1); }
const srv = http.createServer((q, r) => fs.readFile(page, (e, d) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(d); })).listen(0);
const b = await chromium.launch();
async function shop(when, owned) {
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  await p.clock.install({ time: new Date(when) });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:${srv.address().port}/?shop=app`);
  await p.waitForFunction(() => window.__egg && ['title', 'levels', 'play'].includes(__egg.G.screen), null, { timeout: 60000 });
  const r = await p.evaluate(async (owned) => {
    const X = __egg; window.requestAnimationFrame = () => 0; const F = (k) => { for (let i = 0; i < k; i++) X.frame(1 / 60); };
    const st = {}; for (let i = 1; i < 25; i++) st[i] = 3;
    X.setSave({ unlocked: 25, stars: st, age: '13+', wallet: { coins: 90000, henSkins: ['classic', ...owned] }, firstDay: '2026-11-01', days: 30 });
    X.G.screen = 'title'; F(10); await X.press('store'); F(30);
    const out = {};
    for (const tab of ['hens', 'skins', 'deals']) {
      await X.press('tab:' + tab); F(60);
      const seen = new Set(), grab = () => { X.ui.rects.forEach((q) => q.tag && seen.add(q.tag)); X.ui.buttons.forEach((q) => seen.add(q.id)); };
      grab();
      if (tab !== 'deals') X.shelf(tab).forEach((k) => seen.add('stage:' + k)); // (every look the page's dial holds)
      out[tab] = [...seen].join(' ');
    }
    return out;
  }, owned);
  await p.close();
  return { ...r, errs };
}
const mar = await shop('2027-03-10T12:00:00', ['elf']);
if (process.env.DBG) console.log(mar.hens.split(' ').filter((q) => q.includes('stage')).join(' '));
ok(/stage:hen:farmer/.test(mar.hens) && !/hen:santa|hen:reindeer|set:winter/.test(mar.hens), 'March: no Santa, Reindeer or Winter set on the Hens page');
ok(/stage:hen:elf/.test(mar.hens), 'March: the Little Elf he owns is still on his Hens page');
ok(!/skin:bauble|skin:candy|skin:frosty/.test(mar.skins), 'March: no Christmas egg on the Eggs page');
ok(!/CHRISTMAS|Christmas looks|hen:santa|skin:candy/.test(mar.deals), 'March: Featured has no Christmas row');
const dec = await shop('2027-12-02T12:00:00', []);
ok(/stage:hen:santa/.test(dec.hens) && /stage:skin:(candy|bauble)/.test(dec.skins), 'December 2: the Christmas looks are back on the shelves');
ok(!mar.errs.length && !dec.errs.length, `no page errors ${[...mar.errs, ...dec.errs].slice(0, 2).join(' | ')}`);
await b.close(); srv.close();
console.log(fails ? `${fails} FAILED` : 'all season checks passed');
process.exit(fails ? 1 : 0);
