// 0.8.25 the map's end (mykee 2026-12-07 12:44/12:56): no golden egg on show; above World 10 the road climbs on into
// clouds and half-seen worlds (it scrolls); the finale plays once the last level is won, and again on a tap in the clouds
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'fs'; import path from 'path'; import http from 'http'; import { fileURLToPath } from 'url';
let n = 0, fails = 0; const ok = (c, m) => { n++; if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + m); };
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), page = path.join(root, 'dist/dev/index.html');
if (!fs.existsSync(page)) { console.log('FAIL no dev build: node tools/build.mjs --target web --dev'); process.exit(1); }
const srv = http.createServer((q, r) => fs.readFile(page, (e, d) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(d); })).listen(0);
const b = await chromium.launch();
for (const [W, H, tag] of [[390, 844, 'phone'], [1024, 768, 'tablet']]) {
  const p = await b.newPage({ viewport: { width: W, height: H } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:${srv.address().port}/`);
  await p.waitForFunction(() => window.__egg && ['title', 'levels', 'play'].includes(__egg.G.screen), null, { timeout: 60000 });
  const ev = (f, a) => p.evaluate(f, a), pre = tag + ': ';
  const open = (won) => ev((won) => { const E = __egg, st = {}; for (let i = 1; i <= won; i++) st[i] = 3; E.setSave({ unlocked: Math.min(111, won + 1), stars: st, wallet: { coins: 300 }, calm: true }); window.requestAnimationFrame = () => 0; window.F = (k) => { for (let i = 0; i < k; i++) E.frame(1 / 30); }; E.G.mapFin = null; E.G.screen = 'levels'; E.G.screenT = 0; E.G.mscroll.seenT = Infinity; F(12); E.save.calm = false; E.G.mapFin = null; delete E.save.finaleSeen; E.G.screenT = 0; F(3); /* (calm files the star trails' puzzle news at once: no puzzle show holds the camera here) */ window.HAS = (id) => E.ui.buttons.some((q) => q.id === id); }, won);
  await open(40);
  ok(await ev(() => { const L = __egg.G.mapL; return L.TOP > L.BH * 1.2 && L.TOP < L.H; }), pre + 'above World 10 the map goes on (the beyond is over a screen tall)');
  await ev(() => { __egg.G.mscroll.y = 0; F(40); }); // (as a long drag up would leave it)
  // 2026-12-18 (mykee: "users can't scroll past the clouds of the current level"): with worlds still shut it stops at the next one's clouds
  ok(await ev(() => { const S = __egg.G.mscroll; return S.min > 0 && S.y >= S.min - 1 && !HAS('map:beyond') && !__egg.G.mapFin; }), pre + 'a world still shut: the map stops at its clouds, nothing past them; no finale');
  await open(110); await ev(() => { __egg.G.mscroll.y = 0; F(40); }); // every world open, the last level not won yet
  ok(await ev(() => __egg.G.mscroll.y < 5 && HAS('map:beyond') && !__egg.G.mapFin), pre + 'every world open: it scrolls up into the clouds; no finale before the end');
  ok(await ev(() => __egg.ui.rects.some((q) => q.tag === 'levels:title') && __egg.ui.texts !== null), pre + 'the header still names a world up there');
  await ev(() => { __egg.press('map:beyond'); F(5); });
  ok(await ev(() => !__egg.G.mapFin && !!(__egg.G.toast || (__egg.G.toasts || []).length)), pre + 'a tap in the clouds before the end: a word that more is up here, no finale');
  await open(111); await ev(() => F(60)); // (2026-12-12: the road ends at 111)
  ok(await ev(() => !!__egg.G.mapFin), pre + 'the last level won: the finale starts by itself');
  ok(await ev(() => !HAS('lv:110') && !HAS('settings')), pre + 'nothing else on the map is tapped while it plays');
  await ev(() => F(60));
  ok(await ev(() => { const L = __egg.G.mapL, S = __egg.G.mscroll; return S.y < L.TOP; }), pre + 'the camera has climbed into the clouds');
  await ev(() => { __egg.press('fin:skip'); F(20); });
  ok(await ev(() => HAS('fin:ok') && __egg.ui.rects.some((q) => q.tag === 'fin:line2')), pre + 'a tap skips to its card: "More levels are coming very soon!" and its button');
  await ev(() => { __egg.press('fin:ok'); F(40); });
  ok(await ev(() => !__egg.G.mapFin && __egg.save.finaleSeen === 1), pre + 'Can\'t wait: the clouds close again, it is kept as seen');
  await ev(() => { __egg.G.screen = 'title'; F(5); __egg.G.screen = 'levels'; __egg.G.screenT = 0; F(60); });
  ok(await ev(() => !__egg.G.mapFin), pre + 'seen once: it does not start again by itself');
  await ev(() => { __egg.G.mscroll.y = 0; F(10); __egg.press('map:beyond'); F(10); });
  ok(await ev(() => !!__egg.G.mapFin && __egg.G.mapFin.replay), pre + 'a tap in the clouds plays it again');
  await ev(() => { F(200); __egg.press('fin:ok'); F(40); });
  const ov = await ev(() => JSON.stringify([!!__egg.G.mapFin, (__egg.G.overlaps || []).filter((q) => /fin|beyond/.test(q.join()))]));
  ok(ov === '[false,[]]', pre + 'closed again, nothing of it overlapping ' + ov);
  ok(errs.length === 0, pre + 'no page errors' + (errs.length ? ': ' + errs[0] : ''));
  await p.close();
}
await b.close(); srv.close();
console.log(`${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
