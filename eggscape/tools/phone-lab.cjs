// Phone lab (2026-12-11): the real game on a real Android phone screen, without a person. Drives the lab build
// (EGG_LAB=1 sh android/sync-web.sh: a release build that also exposes window.__egg) inside the app's own WebView on an
// Android emulator (Playwright's adb bridge), or in desktop Chromium at a phone's size for a quick local try.
// Per device: the opening's smoothness, the main pages (home, map, shop, settings, level card, play, pause, win, fail)
// with the UI layer's own overlap check and layout rules, a screenshot of each (the whole phone screen too, status and
// navigation bars included, on Android), and the frame rate of a few heavy levels played for 6 s by a wiggling finger.
// Usage:
//   node tools/phone-lab.cjs android <label> <outDir>            (an emulator or phone on adb, the lab APK installed)
//   node tools/phone-lab.cjs local <label> <WxHxDPR> <outDir>    (desktop Chromium serving dist/app; THROTTLE=4 slows the CPU)
// Writes <outDir>/<label>/report.json and the shots. tools/phone-lab-report.cjs joins every device into one page.
const fs = require('fs');
const path = require('path');
const http = require('http');
const pw = require('playwright');

const [mode, label] = process.argv.slice(2);
const outDir = path.resolve(mode === 'local' ? process.argv[5] || 'qa/phone-lab' : process.argv[4] || 'qa/phone-lab', label);
fs.mkdirSync(outDir, { recursive: true });
const LEVEL_IDS = (process.env.LAB_LEVELS || '1,13,27,50').split(',').map(Number);
const PKG = process.env.LAB_PKG || 'com.eggscape.game';

// every page the lab visits: name -> code run in the page (fresh save each time, so no state leaks between pages)
const PAGES = {
  home: () => { const E = __egg; E.G.screen = 'title'; },
  map: () => { const E = __egg; E.setSave({ unlocked: 12, stars: { 1: 3, 2: 3, 3: 2, 4: 3, 5: 1, 6: 2, 7: 3, 8: 2, 9: 3, 10: 2, 11: 1 } }); E.G.screen = 'title'; E.press('levels'); },
  'map-late': () => { const E = __egg; const st = {}; for (let i = 1; i <= 44; i++) st[i] = 2 + (i % 2); E.setSave({ unlocked: 45, stars: st }); E.G.screen = 'title'; E.press('levels'); },
  shop: () => { const E = __egg; E.setSave({ unlocked: 12, wallet: { coins: 240, owned: {} } }); E.G.screen = 'title'; E.press('shop'); },
  settings: () => { const E = __egg; E.G.screen = 'title'; E.press('settings'); },
  'level-card': () => { const E = __egg; E.setSave({ unlocked: 14 }); E.start(12); },
  play: () => { const E = __egg; E.setSave({ unlocked: 14 }); E.start(3); E.press('go'); },
  pause: () => { const E = __egg; E.setSave({ unlocked: 14 }); E.start(3); E.press('go'); for (let i = 0; i < 20; i++) E.frame(1 / 60); E.press('pause'); },
  win: () => { const E = __egg; E.setSave({ unlocked: 14 }); E.start(3); E.press('go'); E.frame(1 / 60); E.showResult('win', 3); },
  fail: () => { const E = __egg; E.setSave({ unlocked: 14 }); E.start(3); E.press('go'); E.frame(1 / 60); E.showResult('fail'); },
};

// in the page: real frames (requestAnimationFrame) for ms milliseconds; a finger turns a random ring now and then
function measure(ms) {
  return new Promise((res) => {
    const E = __egg; const iv = []; let last = 0; const t0 = performance.now(); const s0 = E.sim ? E.sim.t : 0;
    let rr = 7, ring = 0, until = 0, dir = 1; const rnd = () => ((rr = (rr * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    function f(now) {
      if (last) iv.push(now - last); last = now;
      const s = E.sim;
      if (E.G.screen === 'play' && s && s.rings) { if (s.t >= until) { ring = Math.floor(rnd() * s.rings.length); dir = rnd() < 0.5 ? -1 : 1; until = s.t + 0.3 + rnd() * 1.5; } const R = s.rings[ring]; if (R && !R.motor && R.body) R.target = R.body.getAngle() + 0.5 * dir; }
      if (now - t0 < ms) { requestAnimationFrame(f); return; }
      const so = iv.slice().sort((a, b) => a - b), avg = iv.reduce((a, b) => a + b, 0) / Math.max(1, iv.length);
      const pn = E.perfNow ? E.perfNow() : {};
      res({ fps: +(1000 / avg).toFixed(1), p95ms: +(so[Math.floor(so.length * 0.95)] || 0).toFixed(1), worstMs: +(so[so.length - 1] || 0).toFixed(1),
        janky: iv.filter((x) => x > 50).length, frames: iv.length, world: E.sim ? +((E.sim.t - s0) / ((now - t0) / 1000)).toFixed(2) : null,
        screen: E.G.screen, tier: pn.tier, step: pn.step, dpr: pn.dpr, cap: pn.cap });
    }
    requestAnimationFrame(f);
  });
}

async function shoot(page, device, name) {
  await page.screenshot({ path: path.join(outDir, name + '.png') }).catch(() => {});
  if (device) { try { fs.writeFileSync(path.join(outDir, name + '-phone.png'), await device.screenshot()); } catch (_) { /* page shot is enough */ } }
}

async function run(page, device) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) errors.push('console: ' + m.text().slice(0, 300)); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`missing file (${r.status()}): ${r.url()}`); });
  const rep = { label, mode, throttle: +process.env.THROTTLE || 1, when: new Date().toISOString(), pages: {}, levels: {}, errors };
  await page.waitForFunction(() => window.__egg && __egg.G, null, { timeout: 90000 });
  rep.screen = await page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio, safe: window.__eggSafe || null, ua: navigator.userAgent, cores: navigator.hardwareConcurrency, mem: navigator.deviceMemory || null }));
  // the opening as a new player sees it: real frames from the moment the game is up
  rep.opening = await page.evaluate(measure, 5000);
  await shoot(page, device, '00-opening-end');
  await page.evaluate(() => { const E = __egg; E.G.opening = null; E.G.checkOverlaps = true; if (E.ui) E.ui.guardOff = true; });

  let n = 1;
  for (const [name, fn] of Object.entries(PAGES)) {
    const tag = String(n++).padStart(2, '0') + '-' + name;
    try {
      const bk = await page.evaluate((code) => { const E = __egg; const bk = JSON.stringify(E.save); try { E.G.settingsOpen = false; } catch (_) {} (0, eval)('(' + code + ')')(); return bk; }, fn.toString());
      // the map opens with a pulled-back overview (2026-12-11) that records no taps until it ends: wait it out, as a player does
      await page.waitForFunction(() => !(__egg.MZ && __egg.MZ.tour), null, { timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(900); // the real loop runs: pop-ups finish opening, as a player would see them
      const r = await page.evaluate(() => { const E = __egg, G = E.G; let lint = [];
        try { lint = E.ui.lint({ screen: G.screen, play: G.screen === 'play' }).map((f) => `${f.rule} ${f.tag}: ${f.msg}`); } catch (e) { lint = ['lint failed: ' + e.message]; }
        return { screen: G.screen, overlaps: (G.overlaps || []).map((o) => (Array.isArray(o) ? o.join(' x ') : JSON.stringify(o))), lint }; });
      await shoot(page, device, tag);
      rep.pages[name] = r;
      await page.evaluate((bk) => { const E = __egg; try { E.G.settingsOpen = false; E.G.paused = false; } catch (_) {} try { E.setSave(JSON.parse(bk)); } catch (_) {} E.G.screen = 'title'; }, bk);
    } catch (e) { rep.pages[name] = { error: String(e.message || e).slice(0, 400) }; }
  }

  for (const id of LEVEL_IDS) {
    try {
      await page.evaluate((id) => { const E = __egg, G = E.G; const i = E.LEVELS.findIndex((l) => l.id === id); E.setSave({ unlocked: Math.max(i + 2, 2) }); E.start(i); E.press('go'); G.screen = 'play'; G.toasts = []; G.toast = null; }, id);
      await page.waitForTimeout(1500); // the level settles, Auto graphics has a moment to pick its tier
      rep.levels['L' + id] = await page.evaluate(measure, 6000);
      rep.levels['L' + id].jsMs = await page.evaluate(() => { const E = __egg; const t = []; for (let i = 0; i < 40; i++) { const t0 = performance.now(); E.frame(1 / 60); t.push(performance.now() - t0); } t.sort((a, b) => a - b); return +t[20].toFixed(1); });
      await shoot(page, device, 'level-' + String(id).padStart(2, '0'));
    } catch (e) { rep.levels['L' + id] = { error: String(e.message || e).slice(0, 400) }; }
  }
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(rep, null, 2));
  const bad = Object.entries(rep.pages).filter(([, p]) => p.error || (p.overlaps && p.overlaps.length) || (p.lint && p.lint.length)).length;
  console.log(`[phone-lab] ${label}: ${rep.screen.w}x${rep.screen.h}@${rep.screen.dpr} opening ${rep.opening.fps}fps, ` +
    Object.entries(rep.levels).map(([k, v]) => `${k} ${v.fps}fps p95 ${v.p95ms}ms js ${v.jsMs}ms`).join(', ') + `; ${bad} page(s) with findings; ${errors.length} error(s)`);
}

(async () => {
  if (mode === 'android') {
    const [device] = await pw._android.devices({ omitDriverInstall: true });
    if (!device) throw new Error('no Android device on adb');
    await device.shell(`am force-stop ${PKG}`);
    await device.shell(`monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`);
    const web = await device.webView({ pkg: PKG }, { timeout: 120000 });
    const page = await web.page();
    if (+process.env.THROTTLE > 1) { try { const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: +process.env.THROTTLE }); } catch (e) { console.log('[phone-lab] no CPU throttle here:', e.message); } }
    try { await run(page, device); } finally { await device.close(); }
    return;
  }
  // local: desktop Chromium at the phone's size, serving the lab build in dist/app
  const [W, H, D] = (process.argv[4] || '393x851x2.75').split('x').map(Number);
  const dir = path.join(__dirname, '../dist/app');
  const srv = http.createServer((q, r) => { const u = q.url.split('?')[0]; fs.readFile(path.join(dir, u === '/' ? 'index.html' : u), (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': u.endsWith('.js') ? 'text/javascript' : 'text/html' }); r.end(d); }); }).listen(0);
  const b = await pw.chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: D || 1, hasTouch: true, isMobile: true });
  if (+process.env.THROTTLE > 1) { const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: +process.env.THROTTLE }); }
  await page.goto(`http://localhost:${srv.address().port}/`);
  try { await run(page, null); } finally { await b.close(); srv.close(); }
})().catch((e) => { console.error('[phone-lab] failed:', e); process.exit(1); });
