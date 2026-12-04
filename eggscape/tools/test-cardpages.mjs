// node tools/test-cardpages.mjs : the pre-level card's two pages (0.8.23, mykee: "two cards instead of one: boosters and
// the rest on one, power chicks on the other; swipe; NEXT first, then PLAY" and "show the aim at the top"). Drives the dev
// build (dist/dev, `node tools/build.mjs --target web --dev` first): page one has the aim over the stage, the boosters and
// NEXT; page two the chicks and PLAY; a sideways drag turns the page both ways and a short one springs back; a level with
// no chick to pick keeps one page with PLAY.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), page = path.join(root, 'dist/dev/index.html');
if (!fs.existsSync(page)) { console.log('FAIL no dev build: node tools/build.mjs --target web --dev'); process.exit(1); }
const srv = http.createServer((q, r) => fs.readFile(page, (e, d) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(d); })).listen(0);
const url = `http://localhost:${srv.address().port}/?shop=app`;
let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

const b = await chromium.launch();
for (const [W, H] of [[450, 1000], [853, 384]]) {
  const p = await b.newPage({ viewport: { width: W, height: H } }), errs = [], sz = `${W}x${H}`;
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(url);
  await p.waitForFunction(() => window.__egg && ['title', 'levels', 'play'].includes(__egg.G.screen), null, { timeout: 60000 });
  await p.evaluate(() => {
    const E = __egg; window.requestAnimationFrame = () => 0; window.F = (k) => { for (let i = 0; i < k; i++) E.frame(1 / 60); };
    window.CARD = (li) => { const st = {}; for (let i = 1; i <= 40; i++) st[i] = 2; E.setSave({ unlocked: 41, stars: st, age: '13+', seen: { tourShop: 1, shopHand: 1, pickN: 2, rsTried: 1 }, wallet: { coins: 2400, boosters: { stone: 2 } } }); for (let i = 1; i <= 60; i++) E.save.intro[i] = 1; E.save.strikeSeen = new Proxy({}, { get: () => 1 }); E.start(li); F(90); };
    window.IDS = () => E.ui.buttons.map((q) => q.id);
    window.BOX = (id) => { const q = E.ui.buttons.find((x) => x.id === id); return q ? { y: q.y, y1: q.y + q.h, x: q.x, x1: q.x + q.w } : null; };
  });
  // (a phone on its side: the drag is made over the stage, the left half. Since the card's dial (2026-12-04) the right
  // column at this height holds the booster strip, and a drag on that strip pages the strip, as it always has)
  const drag = async (x0, x1) => { const y = H * 0.45; if (W > H) { x0 *= 0.55; x1 *= 0.55; } await p.mouse.move(x0, y); await p.mouse.down(); for (let i = 1; i <= 8; i++) { await p.mouse.move(x0 + ((x1 - x0) * i) / 8, y); await p.evaluate(() => F(1)); } await p.mouse.up(); await p.evaluate(() => F(70)); return p.evaluate(() => __egg.G.itab || 'level'); };

  await p.evaluate(() => CARD(7));
  let r = await p.evaluate(() => ({ ids: IDS(), tab: __egg.G.itab || 'level', star: BOX('star:0'), hero: BOX('hero:tap'), face: IDS().filter((i) => /^face:/.test(i)).map(BOX)[0], next: BOX('inext') }));
  ok(r.tab === 'level' && r.ids.includes('inext') && !r.ids.includes('go'), `${sz} page one: NEXT, no PLAY yet`);
  ok(r.ids.some((i) => /^(sbuy|boost|strip):/.test(i)) && !r.ids.some((i) => /^stk:(pick|buy):/.test(i)), `${sz} page one: the boosters, no chick tiles`);
  ok(r.star && r.face && r.star.y1 <= r.face.y + 1 && (W > H || (r.hero && r.star.y1 <= r.hero.y + r.star.y1 - r.star.y)), `${sz} page one: the aim (the star goals) on top, over the faces`);
  ok(W > H || (r.star && r.star.y < H * 0.25), `${sz} page one: the aim in the top quarter of a phone`);

  ok((await drag(W * 0.5, W * 0.44)) === 'level', `${sz} a short drag springs back to page one`);
  ok((await drag(W * 0.8, W * 0.2)) === 'chicks', `${sz} a drag to the left turns to the chicks`);
  r = await p.evaluate(() => ({ ids: IDS(), words: __egg.ui.texts.filter((t) => t.a > 0.05).flatMap((t) => t.str.split(/\s+/)).filter((w) => /[A-Za-z].*[A-Za-z]/.test(w)).length }));
  ok(r.ids.includes('go') && !r.ids.includes('inext'), `${sz} page two: PLAY, no NEXT`);
  ok(r.ids.some((i) => /^stk:(pick|buy):/.test(i)) && !r.ids.some((i) => /^(sbuy|boost|strip):/.test(i)), `${sz} page two: the chick tiles, no boosters`);
  ok(r.words <= 12, `${sz} page two: ${r.words} words (12 at most: the tiles are pictures)`);
  ok((await drag(W * 0.2, W * 0.8)) === 'level', `${sz} a drag to the right turns back to page one`);

  r = await p.evaluate(() => { const E = __egg; E.press('inext'); F(2); const mid = E.ui.buttons.length; F(70); const tab = E.G.itab; E.press('go'); F(30); return { tab, mid, screen: E.G.screen }; });
  ok(r.tab === 'chicks' && r.mid === 0, `${sz} NEXT slides to the chicks (nothing pressable while the page moves)`);
  ok(r.screen === 'play', `${sz} PLAY on page two starts the level`);

  r = await p.evaluate(() => { const E = __egg; CARD(8); return { tab: E.G.itab || 'level' }; });
  ok(r.tab === 'level', `${sz} the next level's card opens on page one again`);
  r = await p.evaluate(() => { const E = __egg; E.setSave({}); E.start(0); F(90); const ids = IDS(); return { ids, pages: !!E.G.introPages }; });
  ok(r.ids.includes('go') && !r.ids.includes('inext') && !r.pages, `${sz} level 1 (no chick to pick): one page, PLAY`);
  ok((await drag(W * 0.8, W * 0.2)) === 'level', `${sz} level 1: a drag turns no page`);
  ok(!errs.length, `${sz} no page errors` + (errs.length ? ': ' + errs.join(' | ') : ''));
  await p.close();
}
await b.close(); srv.close();
console.log(fails ? `\n${fails} of ${n} FAILED` : `\nCard pages: all ${n} checks pass`);
process.exit(fails ? 1 : 0);
