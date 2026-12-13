// Stars and unlocks, end to end in the real game (2026-12-10, mykee: "make sure that the stars collection and unlocking
// next levels are properly implemented"). Needs the dev build: node tools/build.mjs --target web --dev
// then: node tools/test-progress.cjs
// Every win goes through the game's own win path (__egg.endRun -> onWin -> computeResult -> recordResult); every start
// through the map's own tap (press 'lv:i', which refuses a locked level); gates are paid with the map's own buttons.
// Only the run's outcome is set by hand (every egg home and clean, or just the target home), then the game judges it.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', 'dist', 'dev');
let bad = 0, n = 0;
const ok = (c, m) => { n++; if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); };
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html')); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); r.end(d); } }); }).listen(0);
  const url = `http://localhost:${srv.address().port}/`;
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 412, height: 915 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const boot = async () => { await p.goto(url); await p.waitForFunction(() => window.__egg && __egg.G && !__egg.G.opening, null, { timeout: 90000 }); };
  const frames = (k) => p.evaluate(async (k) => { for (let i = 0; i < k; i++) await new Promise((r) => requestAnimationFrame(r)); }, k);
  const prog = () => p.evaluate(() => __egg.prog());
  await boot();
  await p.evaluate(() => { __egg.setSave({ age: '13+', launches: 3 }); });
  await frames(10);
  // start level i the way the map does; -> true when the level is running
  const tap = async (i) => { await p.evaluate((i) => { __egg.G.screen = 'levels'; return __egg.press('lv:' + i); }, i); await frames(3); for (let k = 0; k < 5 && (await p.evaluate(() => __egg.G.screen)) === 'intro'; k++) { await p.evaluate(() => __egg.press('go')); await frames(20); } // the level card's PLAY (a chick to pick: PLAY again)
    return p.evaluate((i) => { const G = __egg.G; return G.screen === 'play' && G.li === i && !!G.sim && G.sim.level && G.sim.level.id === i + 1; }, i); };
  // the run's outcome, then the game's own win path
  const finish = (kind) => p.evaluate((kind) => {
    const G = __egg.G, s = G.sim, t = s.level.target || 1, best = kind === 'best';
    s.savedLog.length = 0;
    s.eggs.forEach((e, i) => { const home = best || i < t; e.alive = false; e.fled = false; e.saved = home; e.cracks = home && !best ? 1 : 0; if (home) s.savedLog.push({ id: e.id, t: 1, cracks: e.cracks, pts: 100, mult: 1, combo: 0, prize: best && !!e.prize, chick: false, relay: 0 }); });
    s.turns = best ? 0 : 999; s.orbsTaken = best ? s.orbsStart || 0 : 0; s.t = best ? 1 : 9999; if (s.timeLimit) s.timeLeft = best ? s.timeLimit - 1 : 0.01;
    s.state = 'won'; __egg.endRun(true);
    return { stars: G.result.stars, mode: s.mode, id: s.level.id };
  }, kind);
  const lose = async () => { await p.evaluate(() => { const s = __egg.G.sim; s.state = 'failed'; __egg.endRun(false); }); for (let k = 0; k < 40 && (await p.evaluate(() => __egg.G.screen)) !== 'fail'; k++) await frames(5); return p.evaluate(() => __egg.G.screen); }; // (the fail card comes after its short beat)
  const key = (id, mode) => (mode === 'medium' ? String(id) : mode[0] + id);

  // 1. a new player
  let P = await prog();
  ok(P.unlocked === 1 && P.total === 0 && P.next === 0 && P.play.filter(Boolean).length === 1 && P.play[0], 'new player: only level 1 is open, no stars, Play points at level 1');
  ok(!(await tap(1)) && !(await tap(5)) && !(await tap(P.n - 1)), `tapping a locked level (2, 6, ${P.n}) starts nothing`);

  // 2. the road: win levels in order; check every star and every unlock after every win
  const GATES = Object.keys(P.need).map(Number), walk = +(process.env.WALK || P.n), ST = P.start, wOf = (i) => { let k = 0; while (k + 1 < ST.length && i >= ST[k + 1]) k++; return k; } /* (2026-12-12: uneven worlds: a world gate stands at a world's first index) */, plan = (i) => (i % 3 === 1 ? 'worst' : 'best');
  let notThree = [];
  for (let i = 0; i < walk; i++) {
    let Q = await prog();
    if (!Q.play[i]) { // a shut gate in front of level i: it must be a gate, short of stars or toll, and it must open the proper way
      ok(GATES.includes(i), `level ${i + 1} is shut only because a gate stands before it (gate at ${i + 1}: ${GATES.includes(i)})`);
      ok(!(await tap(i)), `level ${i + 1}: its stop cannot be started while the gate is shut`);
      const world = ST.includes(i), wk = ST.indexOf(i);
      // more stars: replay the weakest earlier levels perfectly until the gate's need is met
      for (let j = 0; j < i && (await prog()).total < Q.need[i]; j++) {
        if ((await prog()).best[j] === 3) continue;
        ok(await tap(j), `replay level ${j + 1} for its missing stars (open: it was won)`);
        await finish('best');
      }
      Q = await prog();
      ok(Q.total >= Q.need[i] && Q.ok[i], `gate before level ${i + 1}: ${Q.total} stars against its need of ${Q.need[i]}: met`);
      if (world) {
        ok(!Q.play[i] && Q.toll[wk] > 0, `world gate before level ${i + 1}: stars met, still shut until its coin toll (${Q.toll[wk]}) is paid`);
        const coins = await p.evaluate((c) => { __egg.save.wallet = { ...__egg.save.wallet, coins: c + 1000 }; return __egg.save.wallet.coins; }, Q.toll[wk]);
        await p.evaluate((k) => __egg.press('gate:' + k), wk); await frames(2);
        const after = await p.evaluate(() => __egg.save.wallet.coins);
        ok(coins - after === Q.toll[wk], `the toll took exactly ${Q.toll[wk]} coins`);
      }
      Q = await prog();
      ok(Q.play[i], `level ${i + 1} opens once its gate is met`);
    }
    ok(await tap(i), `level ${i + 1} starts from its map stop`);
    const before = await prog(), r = await finish(plan(i)), A = await prog();
    if (plan(i) === 'best' && r.stars !== 3) notThree.push(i + 1);
    const want = Math.max(before.best[i], r.stars);
    const saved = await p.evaluate((k) => __egg.save.stars[k] || 0, key(r.id, r.mode));
    ok(r.stars >= 1 && saved === Math.max(r.stars, saved) && A.best[i] === want, `level ${i + 1} (${r.mode}, ${plan(i)}): ${r.stars} stars, kept ${A.best[i]}`);
    ok(A.total === before.total + (want - before.best[i]), `level ${i + 1}: star total ${before.total} -> ${A.total} (exactly the new stars)`);
    ok(A.unlocked === Math.max(before.unlocked, Math.min(P.n, i + 2)), `level ${i + 1}: next level unlocked (${A.unlocked})`);
    const nx = i + 1;
    if (nx < P.n) ok(A.play[nx] === (!GATES.includes(nx) || (A.ok[nx] && A.envOpen[wOf(nx)])), `level ${nx + 1}: open = ${A.play[nx]} (gate before it: ${GATES.includes(nx)}, met: ${A.ok[nx]})`);
    ok(A.shown[i] === A.best[i], `level ${i + 1}: the map stop shows its ${A.best[i]} stars (shows ${A.shown[i]})`);
  }
  ok(!notThree.length, `a perfect run gives 3 stars on every level walked (not: ${notThree.join(', ') || 'none'})`);

  // 3. replays never lower stars; a better replay raises them by the difference only
  {
    const P0 = await prog(); await tap(0); const r = await finish('worst'), P1 = await prog();
    ok(P1.best[0] === P0.best[0] && P1.total === P0.total, `level 1 replayed worse (${r.stars} stars): still ${P1.best[0]}, total unchanged ${P1.total}`);
    const lo = P1.best.findIndex((s, i) => i < walk && s < 3);
    if (lo >= 0) { await tap(lo); await finish('best'); const P2 = await prog(); ok(P2.best[lo] === 3 && P2.total === P1.total + 3 - P1.best[lo], `level ${lo + 1} replayed perfectly: ${P1.best[lo]} -> 3 stars, total +${3 - P1.best[lo]}`); }
  }
  // the gate the road stands at (stars met, toll unpaid): pay it with the map's button, so the next level can be played
  {
    const Q = await prog(), i = Q.next;
    if (!Q.play[i] && ST.includes(i) && Q.ok[i]) { const wk = ST.indexOf(i); await p.evaluate((c) => { __egg.save.wallet = { ...__egg.save.wallet, coins: c + 1000 }; }, Q.toll[wk]); await p.evaluate((k) => __egg.press('gate:' + k), wk); await frames(2); }
    ok((await prog()).play[i], `level ${i + 1} open for the loss and skip checks`);
  }
  // 4. a loss changes nothing
  {
    const P0 = await prog(), i = P0.next; await tap(i); const scr = await lose(), P1 = await prog();
    if (JSON.stringify(P0) !== JSON.stringify(P1)) for (const k in P0) if (JSON.stringify(P0[k]) !== JSON.stringify(P1[k])) console.log('  diff', k, JSON.stringify(P0[k]), JSON.stringify(P1[k]));
    ok(scr === 'fail' && JSON.stringify(P0) === JSON.stringify(P1), `losing level ${i + 1}: no star, no unlock, nothing moves`);
  }
  // 5. another mode: Easy's stars are its own row, the best of all modes counts and is shown
  {
    const P0 = await prog(), j = P0.best.findIndex((s, i) => i < walk && s < 3), jj = j >= 0 ? j : 1;
    await p.evaluate(() => { __egg.save.mode = 'easy'; });
    await tap(jj); const r = await finish('best'); const P1 = await prog();
    ok(r.mode === 'easy' && (await p.evaluate((k) => __egg.save.stars[k], 'e' + (jj + 1))) === r.stars && P1.best[jj] === Math.max(P0.best[jj], r.stars), `level ${jj + 1} on Easy: ${r.stars} stars kept on Easy's row, best of all modes ${P1.best[jj]}`);
    const other = P1.best.findIndex((s, i) => i < walk && i !== jj && s > 0);
    ok(P1.shown[other] === P1.best[other], `on Easy, level ${other + 1} won on Medium still shows its ${P1.best[other]} stars on the map (shows ${P1.shown[other]})`);
    await p.evaluate(() => { __egg.save.mode = 'medium'; });
  }
  // 6. skip (coins): the level counts as passed, no stars; the next opens unless a gate stands
  {
    if ((await prog()).best.every((x) => x > 0)) { await p.evaluate(() => { const st = {}; for (let i = 1; i <= 10; i++) st[i] = 3; __egg.setSave({ age: '13+', launches: 3, unlocked: 11, stars: st }); }); await frames(5); } // every level won: a player at level 11 instead
    const P0 = await prog(), i = P0.next; await tap(i); await lose();
    await p.evaluate(() => { __egg.save.wallet = { ...__egg.save.wallet, coins: 99999 }; });
    await p.evaluate(() => __egg.press('skip:coins')); await frames(5);
    const P1 = await prog();
    ok(P1.best[i] === 0 && P1.total === P0.total && P1.unlocked === Math.max(P0.unlocked, i + 2), `skipping level ${i + 1}: no stars (total ${P1.total}), level ${i + 2} unlocked`);
    ok(P1.next === i + 1, `after the skip, Play points at level ${i + 2}`);
    ok(P1.play[i], `the skipped level ${i + 1} stays playable for its stars`);
  }
  // 7. a reload keeps everything
  {
    const P0 = await prog(); await p.evaluate(() => __egg.save && window.dispatchEvent(new Event('pagehide'))); await frames(5);
    await boot(); await frames(10); const P1 = await prog();
    ok(JSON.stringify({ ...P0, early: 0 }) === JSON.stringify({ ...P1, early: 0 }), `after a reload: the same stars (${P1.total}), unlocks (${P1.unlocked}) and open levels`);
  }
  ok(!errs.length, `no page errors (${errs.slice(0, 3).join(' | ')})`);
  await b.close(); srv.close();
  console.log(bad ? `\n${bad} of ${n} FAILED` : `\nall ${n} progress checks passed`);
  process.exit(bad ? 1 : 0);
})();
