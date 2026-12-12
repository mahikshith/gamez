// node tools/test-dress.mjs : the dress-up wins (2026-12-08, mykee: "show the hen in different costumes during different
// level celebrations, not repetitively but after a special interval ... right after the celebrations ... unlock the skin
// in shop ... if the user already unlocks the costume then we don't have to show it"). Two parts:
//   1. the rules (director.js dressPick/dressWin) on their own: the moments, the gap, the day's cap, the first levels,
//      a win that already gives a present, nothing owned shown, December's looks first, no repeats while others are left;
//   2. a REAL win in the dev build (phone and a phone on its side): the win is a dress-up one, the tag pops in once the
//      page has settled, nothing overlaps, a tap opens the shop on that outfit, her own look is back after, an owned
//      outfit shows no tag. Stills to OUT (default /tmp/eggwork/dress).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as DR from '../src/director.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), page = path.join(root, 'dist/dev/index.html'), OUT = process.env.OUT || '/tmp/eggwork/dress';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

// ---- 1. the rules
const B = { levelId: 10, boss: false, hot: 1, day: 'd1', month: 5, world: 2, coins: 500, busy: false, owned: ['classic'] };
const fresh = (d = {}) => ({ wallet: { coins: 500 }, dir: { dress: { wins: 20, last: 0, days: 1, winDay: 'd0', ...d } } });
{ const s = fresh(); const C = DR.dressWin(s, B); ok(C && C.why === 'back', `today's first win on a day back is a dress-up (${C && C.why})`);
  ok(DR.dressWin(s, B) === null, 'the very next win is not (the gap)'); }
ok(DR.dressPick(fresh({ winDay: 'd1', wins: 20, last: 17 }), B) === null, 'no moment, inside the gap: none');
ok((DR.dressPick(fresh({ winDay: 'd1', wins: 20, last: 14 }), { ...B, hot: 5 }) || {}).why === 'streak', 'a streak of 5 is a moment');
ok((DR.dressPick(fresh({ winDay: 'd1', wins: 20, last: 14 }), { ...B, boss: true }) || {}).why === 'boss', 'a boss beaten is a moment');
ok((DR.dressPick(fresh({ winDay: 'd1', wins: 20, last: 12 }), B) || {}).why === 'every', 'every 8th win otherwise');
ok(DR.dressPick(fresh({ winDay: 'd1', wins: 20, last: 16 }), B) === null, 'the 5th win after one is no moment by itself');
ok(DR.dressPick(fresh(), { ...B, levelId: 4 }) === null, 'not in the first levels');
ok(DR.dressPick(fresh(), { ...B, busy: true }) === null, 'not beside another present of the same win');
ok(DR.dressPick(fresh({ day: 'd1', n: 2 }), B) === null, 'at most two a day');
{ const s = fresh(); s.dir.henTrial = { id: 'pirate', left: 2 }; ok(DR.dressPick(s, B) === null, 'not while an outfit is on a free try'); }
ok((DR.dressPick(fresh(), { ...B, month: 11 }) || {}).id === 'santa', 'December: the Christmas looks first');
ok((DR.dressPick(fresh(), { ...B, world: 7 }) || {}).id === 'pirate', "otherwise this world's own outfit");
ok((DR.dressPick(fresh(), { ...B, month: 11, owned: ['classic', 'santa'] }) || {}).id === 'reindeer', 'an owned look is never shown');
{ const all = ['classic', 'santa', 'snowy', 'elf', 'reindeer', 'cocoa', 'farmer', 'lumberjack', 'skier', 'miner', 'firefighter', 'raincoat', 'pirate', 'diver', 'fisher', 'scientist', 'royal'];
  ok(DR.dressPick(fresh(), { ...B, owned: all }) === null, 'every look owned: nothing to show'); }
{ const s = fresh(), seen = []; for (let i = 0; i < 60; i++) { const C = DR.dressWin(s, { ...B, day: 'x' + Math.floor(i / 3), hot: i % 7 }); if (C) seen.push(C.id); }
  const rep = seen.some((id, i) => seen.slice(Math.max(0, i - 5), i).includes(id));
  ok(seen.length >= 5 && seen.length <= 12 && !rep, `60 wins: ${seen.length} dress-ups, no look again within five (${seen.join(' ')})`); }

// ---- 2. a real win
if (!fs.existsSync(page)) { console.log('FAIL no dev build: node tools/build.mjs --target web --dev'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
const srv = http.createServer((q, r) => fs.readFile(page, (e, d) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(d); })).listen(0);
const b = await chromium.launch();
for (const [W, H, nm] of [[390, 844, 'phone'], [844, 390, 'side']]) for (const owned of [false, true]) {
  const p = await b.newPage({ viewport: { width: W, height: H } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:${srv.address().port}/?shop=app`);
  await p.waitForFunction(() => window.__egg && ['title', 'levels', 'play'].includes(__egg.G.screen), null, { timeout: 60000 });
  const R0 = await p.evaluate((owned) => {
    const E = __egg; window.requestAnimationFrame = () => 0; window.F = (k) => { for (let i = 0; i < k; i++) E.frame(1 / 60); };
    const LV = 33; // (old level 14, Icicle... on the 60-level road: 33 on the 111-level road, 2026-12-12)
    const st = {}; for (let i = 1; i < LV; i++) st[i] = 3;
    E.setSave({ unlocked: LV, stars: st, wallet: { coins: 400, henSkins: owned ? ['classic', 'santa', 'snowy', 'elf', 'reindeer', 'cocoa', 'farmer', 'lumberjack', 'skier', 'miner', 'firefighter', 'raincoat', 'pirate', 'diver', 'fisher', 'scientist', 'royal'] : ['classic'] } });
    const s = E.save; for (let i = 1; i <= 111; i++) s.intro[i] = 1; s.strikeSeen = new Proxy({}, { get: () => 1 });
    const D = E.DR.dirState(s); D.tasteN = 3; D.winsToSkin = 99; D.dress = { wins: 30, last: 20, days: 2, winDay: 'old', day: '', n: 0, seen: [] }; D.xg = 1; // (the Christmas gift already given: this win is about the dress-up)
    E.start(LV - 1); F(20);
    for (let k = 0; k < 4 && E.G.screen === 'intro'; k++) { E.press(k % 2 ? 'inext' : 'go'); F(3); } if (E.G.screen === 'intro') E.G.screen = 'play'; F(2);
    E.step(1); for (const e of E.G.sim.aliveEggs()) E.G.sim.saveEgg(e);
    E.G.checkOverlaps = true;
    let tagAt = -1, f = 0; for (; f < 1200; f++) { F(1); if (E.G.screen === 'win' && E.ui.buttons.some((x) => x.id === 'win:dress') && tagAt < 0) { tagAt = f; break; } }
    return { screen: E.G.screen, dress: E.G.result && E.G.result.dress, tagAt, skin: E.G.henSkinCur };
  }, owned);
  const tag = `${nm}${owned ? ', every look owned' : ''}: `;
  if (owned) { ok(!R0.dress && R0.tagAt < 0, tag + 'no dress-up and no tag'); await p.close(); continue; }
  ok(R0.dress && R0.dress.why, tag + `the win is a dress-up (${R0.dress && R0.dress.id}, ${R0.dress && R0.dress.why})`);
  ok(R0.tagAt > 0, tag + `the tag came once the page had settled (frame ${R0.tagAt})`);
  await p.evaluate(() => F(40)); await p.screenshot({ path: `${OUT}/${nm}-win.png` });
  const R1 = await p.evaluate(() => { const E = __egg; return { ov: (E.G.overlaps || []).filter((q) => /dress/.test(q.join())), skin: E.G.henSkinCur, btn: E.ui.buttons.find((x) => x.id === 'win:dress') }; });
  ok(R1.ov.length === 0, tag + `nothing overlaps the tag ${JSON.stringify(R1.ov)}`);
  ok(R1.skin === 'classic', tag + `her own look stays hers (${R1.skin})`);
  const R2 = await p.evaluate(() => { const E = __egg; E.press('win:dress'); F(40); return { screen: E.G.screen, on: E.G.store && (E.G.store.on || E.G.store.focus || E.G.store.key) }; });
  await p.screenshot({ path: `${OUT}/${nm}-shop.png` });
  ok(R2.screen === 'store' || R2.screen === 'shop', tag + `a tap opens the shop (${R2.screen}, ${JSON.stringify(R2.on)})`);
  ok(errs.length === 0, tag + `no page errors ${errs.slice(0, 2).join(' | ')}`);
  await p.close();
}
await b.close(); srv.close();
console.log(fails ? `${fails} FAILED` : 'all dress-up checks passed');
process.exit(fails ? 1 : 0);
