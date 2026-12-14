// node tools/test-coop.mjs : co-op on one device (0.8.25, mykee 2026-12-07). Part one: the rules in src/coop.js (pure).
// Part two drives the dev build (dist/dev, `node tools/build.mjs --target web --dev` first) through the real pages: the
// Co-op button, the lobby (both must tap Ready; a change of game, chick or booster takes a Ready back), the 3-2-1, two
// vaults that run side by side, an egg = a power, a chick sent, landing and doing its trick, a bounce back, pause, the
// result card for each player, Again, Lobby and home, Back (Escape on the web, the phone's Back in the app: one press) in play, paused and in the lobby. No page error is allowed.
import * as CP from '../src/coop.js';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

// ---------------------------------------------------------------- rules
{
  const L = [{ target: 2 }, { target: 2, bossFight: true }, { target: 3 }, { target: 2, twist: 'x' }, { target: 2 }];
  ok(JSON.stringify(CP.coopPool(L, 5)) === '[0,2,4]', 'the pool leaves out boss fights and twists');
  ok(JSON.stringify(CP.coopPool(L, 1)) === '[0]', 'the pool keeps to the levels the player opened');
  ok(JSON.stringify(CP.coopPool([{ target: 2 }, { target: 2, raccoon: { delay: 3 } }], 2)) === '[0]', 'no raccoon vaults: his yard is where the cards sit');
  const d = CP.deck([0, 2, 4], 7, 12); let rep = false; for (let i = 1; i < d.length; i++) if (d[i] === d[i - 1]) rep = true;
  ok(d.length === 12 && !rep, 'a deck never deals the same vault twice in a row');
  ok(JSON.stringify(CP.deck([0, 2, 4], 7)) === JSON.stringify(CP.deck([0, 2, 4], 7)), 'the same seed deals the same deck (Pest Swap: both play the same vaults)');
}
{
  const C = CP.clockNew(), K = CP.COOP.clock;
  let r = CP.clockEgg(C, 0, 1); ok(r.add === K.add && !r.together && C.left === K.start + K.add, 'an egg adds ' + K.add + ' s');
  r = CP.clockEgg(C, 1, 2); ok(r.together && r.add === K.together && C.syncs === 1, 'eggs from both within ' + K.sync + ' s: Together! +' + K.together + ' s');
  r = CP.clockEgg(C, 0, 2.5); ok(!r.together, 'one pair counts once');
  r = CP.clockEgg(C, 0, 2.6); ok(!r.together, 'two eggs from one player are not together');
  C.left = K.max - 1; r = CP.clockEgg(C, 1, 50); ok(C.left === K.max && r.add === 1, 'the clock never passes ' + K.max + ' s');
  CP.clockTick(C, 999); ok(C.over && C.left === 0, 'the clock runs out');
  ok(CP.clockEgg(C, 0, 99).add === 0, 'no egg counts after the bell');
  { // 2026-12-09 LOCKDOWN (mykee 13:29): doors slam with no egg home, any egg bursts them open, three quick eggs set the clock on fire
    const L = CP.clockNew(), Q = K.lock; let ev = null;
    for (let k = 0; k < Math.round((Q.every - 0.1) * 10); k++) ev = CP.clockTick(L, 0.1) || ev;
    ok(!ev && L.shut === 0 && L.left < K.start, 'Lockdown: the clock is short (' + K.start + ' s) and the doors stay open for the first ' + Q.every + ' s');
    for (let k = 0; k < 3; k++) ev = CP.clockTick(L, 0.1) || ev;
    ok(ev === 'slam' && L.shut === 1, 'Lockdown: no egg for ' + Q.every + ' s: a door slams');
    for (let k = 0; k < Q.every * 10 + 2; k++) CP.clockTick(L, 0.1);
    ok(L.shut === 2, 'Lockdown: then another, every ' + Q.every + ' s');
    const r1 = CP.clockEgg(L, 0, 20); ok(r1.burst && L.shut === 0 && r1.add === K.add, 'Lockdown: an egg home adds ' + K.add + ' s and bursts every door open');
    L.left = Q.panicAt - 1; for (let k = 0; k < 41; k++) CP.clockTick(L, 0.1); const n0 = L.shut; for (let k = 0; k < Q.panic * 10 + 1; k++) CP.clockTick(L, 0.1);
    ok(L.shut === n0 + 1 && n0 >= 1, 'Lockdown: under ' + Q.panicAt + ' s the doors slam every ' + Q.panic + ' s');
    const F = CP.clockNew(); CP.clockEgg(F, 0, 1); CP.clockEgg(F, 0, 3); const r3 = CP.clockEgg(F, 0, 5); const l0 = F.left; CP.clockTick(F, 1);
    ok(r3.fire && F.left === l0, 'Lockdown: three eggs within ' + K.fire.win + ' s: on fire, the clock holds');
    CP.clockTick(F, K.fire.hold); ok(F.left < l0 && F.fire === 0, 'Lockdown: after ' + K.fire.hold + ' s the clock runs again');
  }
  { const R = CP.clockNew(); const a = CP.clockEgg(R, 0, 1), b2 = CP.clockEgg(R, 1, 1.5), c = CP.clockEgg(R, 0, 9), d = CP.clockEgg(R, 0, 20);
    ok(!a.relay && !b2.relay && !c.relay && d.relay && R.relays === 1, 'Egg Relay: every ' + K.relay.every + 'rd egg a player saves (their own count) sends a golden egg across');
    CP.clockEgg(R, 1, 30, K.relay.worth); ok(R.eggs === 4 + K.relay.worth && R.relayed === 1, 'Egg Relay: the golden egg home counts ' + K.relay.worth); }
  ok(CP.clockStars(7) === 0 && CP.clockStars(8) === 1 && CP.clockStars(20) === 3, 'stars at ' + K.stars.join(', '));
}
{
  const K = CP.COOP.pest, S = CP.pestNew([['freeze', 'tornado'], ['thunder', 'glue']]);
  ok(CP.pestEgg(S, 0) === 1 && S.p[0].power === 1, 'one egg home: one power at once');
  ok(CP.pestEgg(S, 1) === K.behind && S.p[1].power === K.behind, 'the one behind gets ' + K.behind);
  CP.pestEgg(S, 0); ok(S.p[0].power === Math.min(K.hold, 2), 'level: one more');
  CP.pestEgg(S, 0); ok(S.p[0].power === K.hold, 'powers held: ' + K.hold + ' at most');
  ok(CP.pestEgg(S, 1) === 0 && S.p[1].power === K.hold, '... the underdog too');
  ok(CP.pestSend(S, 0, 'glue') === null, 'a chick the player did not bring cannot be sent');
  const F = CP.pestSend(S, 0, 'freeze'); ok(F && F.to === 1 && S.p[0].power === K.hold - 1, 'a sent chick spends one power and flies at the other');
  CP.pestBounce(S, F.id); ok(F.to === 0 && F.from === 1 && F.dur < K.fly && S.p[1].bounces === 1, 'a tap bounces it back, quicker');
  for (let i = 0; i < 9; i++) CP.pestBounce(S, F.id); ok(F.dur >= K.flyMin, 'the rally never gets faster than ' + K.flyMin + ' s');
  let land = []; for (let t = 0; t < 2 && !land.length; t += 0.05) land = CP.pestTick(S, 0.05);
  ok(land.length === 1 && !land[0].blocked && S.p[land[0].to].immune > 0, 'it lands, and its target is safe a moment');
  const G = CP.pestSend(S, 1, 'thunder'); G.to = land[0].to; G.from = 1 - G.to; let l2 = []; for (let t = 0; t < 2 && !l2.length; t += 0.05) l2 = CP.pestTick(S, 0.05);
  ok(l2.length === 1 && l2[0].blocked, 'a chick on a safe player is blocked');
}
{
  const S = CP.pestNew(); for (let i = 0; i < CP.COOP.pest.goal; i++) CP.pestEgg(S, 1);
  ok(S.over && S.winner === 1, 'first to ' + CP.COOP.pest.goal + ' eggs wins');
  const T = CP.pestNew(); CP.pestEgg(T, 0); CP.pestEgg(T, 1); CP.pestTick(T, CP.COOP.pest.len + 1);
  ok(T.golden && !T.over, 'a tie at the bell: golden egg');
  CP.pestEgg(T, 1); ok(T.over && T.winner === 1, 'the golden egg wins it');
  const U = CP.pestNew(); CP.pestEgg(U, 0); CP.pestEgg(U, 0); CP.pestEgg(U, 1); CP.pestTick(U, CP.COOP.pest.len + 1);
  ok(U.over && U.winner === 0, 'at the bell the most eggs win');
}
{ // 2026-12-10 VILLAIN SWAP: a snake every 2 eggs, one held, flung like a chick and bounced back the same way
  const V = CP.COOP.pest.vil, S = CP.pestNew();
  ok(CP.pestSend(S, 0, 'villain') === null, 'no villain before ' + V.every + ' eggs');
  CP.pestEgg(S, 0); ok(S.p[0].vil === 0 && S.p[0].vilN === 1, 'one egg: the meter fills by one');
  CP.pestEgg(S, 0); ok(S.p[0].vil === 1 && S.p[0].vilN === 0, V.every + ' eggs: a villain ready');
  CP.pestEgg(S, 0); CP.pestEgg(S, 0); ok(S.p[0].vil === V.hold, 'held ' + V.hold + ' at most');
  const pw = S.p[0].power, F = CP.pestSend(S, 0, 'villain');
  ok(F && F.kind === 'villain' && F.to === 1 && S.p[0].vil === 0 && S.p[0].power === pw && F.dur === V.fly, 'flung at the other: it costs the villain, not a power');
  ok(CP.pestBounce(S, F.id) && F.to === 0, 'it can be bounced back');
  let l = []; for (let t = 0; t < 3 && !l.length; t += 0.05) l = CP.pestTick(S, 0.05);
  ok(l.length === 1 && l[0].kind === 'villain' && l[0].to === 0 && !l[0].blocked, 'it lands on the one it was bounced to');
}
{ // 2026-12-10 MIRROR RACE: three short rounds (Medium, then Hard), the power bar, the Snake and the Wormhole
  const K = CP.COOP.mirror, S = CP.pestNew(undefined, true), M = S.mirror;
  ok(CP.MODES.includes('mirror') && CP.MODE_INFO.mirror && CP.MODE_INFO.mirror.rules.length >= 2, 'Mirror Race is a game on the menu');
  ok(CP.mirrorDiff(M) === 'medium' && S.p[0].picks.length === 0, 'Mirror Race: round 1 is Medium; no chicks are brought');
  ok(CP.pestEgg(S, 0) === 0 && S.p[0].power === 0 && !S.over, 'Mirror Race: no egg counting toward powers or a goal');
  ok(CP.pestSend(S, 0, 'worm') === null && CP.pestSend(S, 0, 'freeze') === null, 'an empty bar sends nothing');
  CP.mirrorStep(M, 0, 3); ok(Math.abs(M.bar[0] - 3 * K.bar.ring) < 1e-9, 'three eggs out a ring in one twist fill the bar three times as fast');
  const g = CP.mirrorStep(M, 0, 2); ok(g === 1 && CP.mirrorCan(M, 0, 'worm') && CP.mirrorCan(M, 0, 'villain') && !CP.mirrorCan(M, 0, 'wave'), 'a notch: a Snake or a Wormhole (the Snake Wave is a game of its own)');
  CP.mirrorStep(M, 0, 50); ok(M.bar[0] === K.bar.max, 'the bar holds ' + K.bar.max + ' notches at most');
  const W = CP.pestSend(S, 0, 'worm'); ok(W && W.kind === 'worm' && W.to === 1 && Math.abs(M.bar[0] - (K.bar.max - 1)) < 1e-9 && W.dur === K.worm.fly, 'a Wormhole costs a notch and flies at the other');
  ok(CP.pestBounce(S, W.id) && W.to === 0, 'it can be tapped back too');
  const M2 = CP.mirrorNew(); CP.mirrorTick(M2, 15); ok(Math.abs(M2.bar[0] - 1) < 1e-6 && Math.abs(M2.bar[1] - 1) < 1e-6, 'the bar fills on its own: a notch in 15 s');
  const M3 = CP.mirrorNew(); M3.eggs = [2, 0]; CP.mirrorFill(M3, 1, 0.2); CP.mirrorFill(M3, 0, 0.2); ok(M3.bar[1] > M3.bar[0], 'the one behind fills it faster');
  const R = CP.mirrorNew(); CP.mirrorEgg(R, 0); ok(R.eggs[0] === 1, 'an egg home is a point for the round');
  ok(CP.mirrorRound(R, 1) && R.wins[1] === 1 && R.round === 1 && R.between > 0 && !R.over, 'cleared first: the round is won, a beat before the next');
  ok(!CP.mirrorRound(R, 0) && CP.mirrorEgg(R, 0).gained === 0 && R.wins[0] === 0, 'between rounds nothing counts');
  let ev = null; for (let t = 0; t < 5 && ev !== 'deal'; t += 0.1) ev = CP.mirrorTick(R, 0.1).ev;
  ok(ev === 'deal' && R.eggs[0] === 0 && R.left === K.len && CP.mirrorDiff(R) === 'hard', 'the next round is dealt on Hard, the eggs and the clock fresh');
  R.eggs = [1, 1]; ev = CP.mirrorTick(R, K.len + 1).ev; ok(ev === 'golden' && R.golden && !R.over, 'a tie at the bell: the golden egg');
  ok(CP.mirrorEgg(R, 0).won && R.wins[0] === 1 && R.round === 2, 'the golden egg takes the round');
  // 2026-12-11 (mykee: five rounds): best of five, first to 3; every round after the first on Hard
  ok(K.need === 3 && K.diff.length >= 2 * K.need - 1, 'Mirror Race: best of ' + (2 * K.need - 1) + ', first to ' + K.need + ' rounds');
  let bells = 0;
  for (let q = 0; q < 9 && !R.over; q++) {
    for (let t = 0; t < 5 && R.between > 0; t += 0.1) CP.mirrorTick(R, 0.1);
    ok(CP.mirrorDiff(R) === 'hard', 'round ' + (R.round + 1) + ' on Hard');
    R.eggs = [0, 2]; ev = CP.mirrorTick(R, K.len + 1).ev; if (ev === 'bell') bells++;
    if (!R.over) ok(R.wins[1] < K.need && R.between > 0, 'round ' + R.round + ': ' + R.wins[1] + ' of ' + K.need + ', the match goes on');
  }
  ok(bells === K.need - 1 && R.over && R.winner === 1 && R.wins[1] === K.need && R.hist.length === K.need + 1, 'at the bell the more eggs take it; first to ' + K.need + ' rounds wins the match');
}
{ // 2026-12-10 SNAKE WAVES: a wave on both vaults every so often, each bigger; eggs saved add snakes to the other's next
  const K = CP.COOP.waves, W = CP.wavesNew();
  ok(CP.MODES.includes('waves') && CP.MODE_INFO.waves, 'Snake Waves is a game on the menu');
  ok(CP.wavesTick(W, K.first - 0.1).ev === null && CP.wavesNext(W, 0) === K.base[0], 'no wave before ' + K.first + ' s; the first is ' + K.base[0]);
  const a = CP.wavesEgg(W, 0); ok(a.added && CP.wavesNext(W, 1) === K.base[0] + 1 && CP.wavesNext(W, 0) === K.base[0], 'an egg home adds a snake to the OTHER one\'s next wave');
  for (let q = 0; q < 5; q++) CP.wavesEgg(W, 0); ok(CP.wavesNext(W, 1) === K.base[0] + K.extra, 'a few extra at most (' + K.extra + ')');
  let r = CP.wavesTick(W, 0.2); ok(r.ev === 'wave' && r.k === 1 && r.n[1] === K.base[0] + K.extra && r.n[0] === K.base[0] && W.add[1] === 0, 'the wave hits both vaults at once, the extras on their side');
  r = CP.wavesTick(W, K.every); ok(r.ev === 'wave' && r.k === 2 && r.n[0] === K.base[1], 'the next one is bigger');
  for (let q = 0; q < 99 && !W.golden && !W.over; q++) CP.wavesTick(W, 1);
  ok(K.n === 5 && K.base.length === K.n && K.base[K.n - 1] > K.base[0], 'Snake Waves: five waves (mykee 2026-12-11: five rounds), the last the biggest');
  ok(W.over && W.winner === 0 && W.k === K.n, 'after ' + K.n + ' waves the more eggs win');
  const T = CP.wavesNew(); CP.wavesEgg(T, 0); CP.wavesEgg(T, 1); for (let q = 0; q < 99 && !T.golden; q++) CP.wavesTick(T, 1);
  ok(T.golden && !T.over && CP.wavesEgg(T, 1).won && T.winner === 1, 'a tie: the golden egg decides');
}

// ---------------------------------------------------------------- the pages
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), page = path.join(root, 'dist/dev/index.html');
if (!fs.existsSync(page)) { console.log('FAIL no dev build: node tools/build.mjs --target web --dev'); process.exit(1); }
const srv = http.createServer((q, r) => fs.readFile(page, (e, d) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(d); })).listen(0);
const b = await chromium.launch();
for (const [W, H, tag] of [[390, 844, 'phone'], [1024, 768, 'tablet']]) {
  const p = await b.newPage({ viewport: { width: W, height: H }, hasTouch: true }); // (a phone and a tablet have touch screens: 2026-12-14 a computer's mouse-only screen seats both players upright, checked below)
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:${srv.address().port}/`);
  await p.waitForFunction(() => window.__egg && ['title', 'levels', 'play'].includes(__egg.G.screen), null, { timeout: 60000 });
  const ev = (f, a) => p.evaluate(f, a);
  await ev(() => {
    const E = __egg; window.requestAnimationFrame = () => 0; window.F = (k) => { for (let i = 0; i < k; i++) E.frame(1 / 60); };
    const st = {}; for (let i = 1; i < 30; i++) st[i] = 3; E.setSave({ unlocked: 30, stars: st, age: '13+', wallet: { coins: 400 } });
    E.G.screen = 'title'; E.G.screenT = 5; F(5);
    window.EGG = (i) => { E.coop().s[i].g.sim.savedLog.push({ test: 1 }); F(2); };
    window.HAS = (id) => E.ui.buttons.some((q) => q.id === id);
  });
  const pre = `${tag}: `;
  ok(await ev(() => HAS('coop')), pre + 'the Co-op button is on the home page');
  await ev(() => { __egg.press('coop'); F(30); });
  // 2026-12-09 (his option A): co-op opens on the menu: the two names and a big card for each game
  ok(await ev(() => __egg.G.screen === 'coop' && __egg.coop().phase === 'menu'), pre + 'it opens on the co-op menu');
  ok(await ev(() => HAS('co:back') && HAS('co:name:0') && HAS('co:name:1') && HAS('co:play:clock') && HAS('co:play:pest') && !HAS('co:done:0')), pre + 'the menu: Back, both names, a Play for each game');
  ok(await ev(() => ['clock', 'pest'].every((m) => __egg.ui.rects.some((q) => q.tag === 'coop:menu:game:' + m) && __egg.ui.rects.some((q) => q.tag === 'coop:menu:art:' + m))), pre + 'each game card: its name and its picture');
  await ev(() => { __egg.press('co:play:pest'); F(40); });
  ok(await ev(() => __egg.coop().phase === 'setup' && __egg.coop().who === 0 && __egg.coop().mode === 1), pre + 'Play versus: Player 1\'s setup for Pest Swap');
  ok(await ev(() => HAS('co:done:0') && HAS('co:back') && !HAS('co:mode:clock') && HAS('co:name:0') && HAS('co:face:0') && !HAS('co:ready:0') && !HAS('co:ready:1')), pre + 'Player 1: a name, the carousel, Next (the game was picked on the menu; no Ready yet)');
  await p.keyboard.press('Escape'); await ev(() => F(30));
  ok(await ev(() => __egg.coop().phase === 'menu'), pre + 'Back from Player 1\'s setup: the menu');
  await ev(() => { __egg.press('co:play:pest'); F(40); });
  ok(await ev(() => __egg.coop().mode === 1 && __egg.ui.rects.some((q) => /^coop:rule/.test(q.tag)) && !HAS('co:take')), pre + 'Pest Swap: the rules in the middle of the carousel');
  const nf = await ev(() => __egg.ui.buttons.filter((q) => /^co:face:\d+$/.test(q.id)).length);
  ok(nf >= 4, pre + 'the carousel holds the rules, the chicks and the boosters');
  await ev(() => { __egg.press('co:face:3'); F(60); });
  ok(await ev(() => HAS('co:take') && __egg.ui.rects.some((q) => q.tag === 'coop:stagename')), pre + 'a chick turned to the middle: its scene and a Take button');
  await ev(() => { __egg.press('co:take'); F(10); });
  ok(await ev(() => (__egg.save.coop.chicks[0] || []).length === 2 && __egg.save.coop.chicks[0][1] === 'thunder'), pre + 'Take: the chick comes along (two at most)');
  await ev(() => { __egg.press('co:face:3'); F(10); });
  ok(await ev(() => __egg.save.coop.chicks[0][1] === 'thunder' && __egg.save.coop.chicks[0][0] !== 'thunder'), pre + 'taking it twice changes nothing');
  await ev(() => { __egg.press('co:done:0'); F(40); });
  ok(await ev(() => __egg.coop().who === 1 && __egg.coop().passCard != null && HAS('co:passok') && !HAS('co:done:1')), pre + 'Next: the full-screen pass-the-phone page');
  await ev(() => { __egg.press('co:passok'); F(40); });
  ok(await ev(() => __egg.coop().who === 1 && HAS('co:done:1') && HAS('co:face:1') && !HAS('co:mode:clock')), pre + 'Player 2\'s own setup (the game is not theirs to change)');
  await p.keyboard.press('Escape'); await ev(() => F(30));
  ok(await ev(() => __egg.coop().phase === 'setup' && __egg.coop().who === 0), pre + 'Back from Player 2: Player 1 again');
  await ev(() => { __egg.press('co:done:0'); F(30); __egg.press('co:passok'); F(10); __egg.press('co:boost:1:golden'); __egg.press('co:done:1'); F(120); });
  ok(await ev(() => __egg.coop().phase === 'how' && HAS('co:howok') && !HAS('co:ready:0')), pre + 'Done: the rules page, upright and full screen, before the seats (mykee 2026-12-09)');
  await ev(() => { __egg.press('co:howok'); F(30); });
  ok(await ev(() => __egg.coop().phase === 'face' && __egg.coop().s.every((S) => S.g.sim) && !!__egg.coop().shuf), pre + 'Done: the two seats, both halves dealt, the shuffle spinning');
  await ev(() => { __egg.press('co:ready:0'); F(2); });
  ok(await ev(() => !__egg.coop().ready[0]), pre + 'no Ready while the levels still spin');
  await ev(() => F(60 * 3));
  ok(await ev(() => !__egg.coop().shuf && HAS('co:ready:0') && HAS('co:ready:1') && HAS('co:shuffle')), pre + 'landed: Ready for each player, Shuffle in the middle');
  const lv0 = await ev(() => __egg.coop().s[0].g.level.id);
  await ev(() => { __egg.press('co:ready:0'); F(200); });
  ok(await ev(() => __egg.coop().phase === 'face' && __egg.coop().cnt == null), pre + 'one player ready: nothing starts');
  await ev(() => { __egg.press('co:shuffle'); F(2); });
  ok(await ev(() => !__egg.coop().ready[0] && !!__egg.coop().shuf), pre + 'Shuffle: new levels spin in, Ready is taken back');
  await ev(() => F(60 * 3));
  await ev(() => { __egg.press('co:ready:0'); __egg.press('co:ready:1'); F(2); });
  ok(await ev(() => __egg.coop().ready[0] && __egg.coop().ready[1] && __egg.coop().cnt != null), pre + 'both ready: the 3-2-1');
  await ev(() => { __egg.press('co:ready:1'); F(2); });
  ok(await ev(() => __egg.coop().cnt == null), pre + 'one taps again: the count stops');
  await ev(() => { __egg.press('co:ready:1'); F(60 * 3.2 + 60); });
  ok(await ev(() => __egg.coop().phase === 'play' && !!__egg.coop().pest && __egg.coop().s.every((S) => S.g.sim && S.g.sim.state === 'play')), pre + 'Pest Swap starts with two live vaults');
  ok(await ev(() => { const g = __egg.coop().geo; return !g.side && g.r[1].rot && g.r[0].y > g.r[1].y; }), pre + 'the players face each other (one on each end), on a tablet too');
  ok(await ev(() => { const g = __egg.coop().geo; return g.strip.h <= 40 * __egg.ui.u + 1; }), pre + 'the middle is slim');
  ok(await ev(() => __egg.coop().s[0].g.level.id === __egg.coop().s[1].g.level.id), pre + 'Pest Swap: both play the same vault');
  ok(await ev(() => __egg.coop().s[1].g.sim.timeLimit === 0), pre + 'the vaults have no clock of their own');
  const t0 = await ev(() => [__egg.coop().s[0].g.sim.t || __egg.coop().s[0].g.t, __egg.coop().s[1].g.sim.t || __egg.coop().s[1].g.t]);
  await ev(() => F(30)); const t1 = await ev(() => [__egg.coop().s[0].g.sim.t || __egg.coop().s[0].g.t, __egg.coop().s[1].g.sim.t || __egg.coop().s[1].g.t]);
  ok(t1[0] > t0[0] && t1[1] > t0[1], pre + 'both worlds run');
  await ev(() => EGG(0));
  ok(await ev(() => __egg.coop().pest.p[0].power === 1 && HAS('co:send:0:' + __egg.coop().pest.p[0].picks[0])), pre + 'an egg home: a power, and the chick card can be tapped');
  await ev(() => { __egg.press('co:send:0:' + __egg.coop().pest.p[0].picks[0]); F(2); });
  ok(await ev(() => __egg.coop().fly.length === 1 && !HAS('co:swat:' + __egg.coop().fly[0].F.id)), pre + 'the chick flies (still on its sender\'s side: not yet tappable)');
  await ev(() => F(28));
  ok(await ev(() => HAS('co:swat:' + __egg.coop().fly[0].F.id)), pre + 'over the other half: the other player can tap it');
  await ev(() => F(60));
  ok(await ev(() => !!__egg.coop().s[1].hit && __egg.coop().pest.p[1].hits === 1), pre + 'it lands on the other vault and does its trick');
  await ev(() => { F(60 * 3.5); EGG(0); __egg.press('co:send:0:' + __egg.coop().pest.p[0].picks[1]); F(30); __egg.press('co:swat:' + __egg.coop().fly.filter((q) => !q.land).pop().F.id); F(2); });
  ok(await ev(() => __egg.coop().pest.p[1].bounces === 1 && __egg.coop().fly.filter((q) => !q.land).pop().F.to === 0), pre + 'a tap bounces it back at the sender');
  await ev(() => { __egg.press('co:pause'); F(10); });
  const tp = await ev(() => __egg.coop().tt); await ev(() => F(60));
  ok(await ev((tp) => __egg.coop().pause && __egg.coop().tt === tp && HAS('co:resume:0') && HAS('co:resume:1'), tp), pre + 'pause stops both vaults, a Resume for each player');
  await p.keyboard.press('Escape'); await ev(() => F(5));
  ok(await ev(() => !__egg.coop().pause), pre + 'Back while paused: play on');
  await ev(() => { for (let i = 0; i < 6; i++) EGG(1); F(70); });
  ok(await ev(() => __egg.coop().phase === 'over' && __egg.coop().res.winner === 1 && HAS('co:again:1') && HAS('co:lobby:1') && !HAS('co:again:0')), pre + 'six eggs: one celebration, turned to the winner');
  await ev(() => F(90));
  ok(await ev(() => __egg.coop().res.winner === 1 && __egg.ui.rects.some((q) => /^coop:ribbon/.test(q.tag)) && __egg.ui.rects.some((q) => q.tag === 'coop:loser')), pre + 'the winner\'s name on its ribbon, a word for the other player');
  await ev(() => { __egg.press('co:lobby:1'); F(20); });
  ok(await ev(() => __egg.coop().phase === 'menu' && !__egg.coop().s), pre + 'Players: back to the menu, the vaults let go');
  await ev(() => { __egg.press('co:play:clock'); F(40); __egg.press('co:done:0'); F(30); __egg.press('co:passok'); F(10); __egg.press('co:done:1'); F(120); __egg.press('co:howok'); F(60 * 3); __egg.press('co:ready:0'); __egg.press('co:ready:1'); F(60 * 3.2 + 60); });
  ok(await ev(() => __egg.coop().phase === 'play' && !!__egg.coop().clock), pre + 'the other game: Race the Clock starts');
  await ev(() => { EGG(0); EGG(1); });
  ok(await ev(() => __egg.coop().clock.eggs === 2 && __egg.coop().clock.syncs === 1), pre + 'Race the Clock: two eggs together');
  // 2026-12-09 EGG RELAY: Player 1's third egg sends a golden egg across into Player 2's vault, worth 2 when it is home
  await ev(() => { __egg.coop().clock.left = 40; EGG(0); EGG(0); });
  ok(await ev(() => __egg.coop().clock.relays === 1 && __egg.coop().rfly.length === 1 && __egg.coop().rfly[0].to === 1), pre + 'Egg Relay: the third egg sends a golden egg to the partner');
  await ev(() => F(110));
  ok(await ev(() => __egg.coop().s[1].g.sim.eggs.some((e) => e.relay && e.golden && e.alive && !e.saved)), pre + 'Egg Relay: it lands in the partner\'s vault as a golden egg');
  await ev(() => { __egg.coop().s[1].g.sim.savedLog.push({ test: 1, relay: 1 }); F(2); });
  ok(await ev(() => __egg.coop().clock.eggs === 6 && __egg.coop().clock.relayed === 1), pre + 'Egg Relay: home, it counts 2');
  await ev(() => { __egg.coop().clock.left = 0.2; F(80); });
  ok(await ev(() => __egg.coop().phase === 'over' && __egg.coop().res.eggs === 6 && __egg.save.coop.best >= 6), pre + 'the bell: the team result, the best kept');
  await ev(() => { __egg.press('co:again:0'); F(30); });
  ok(await ev(() => __egg.coop().phase === 'face' && !!__egg.coop().shuf), pre + 'Rematch: new levels shuffle in');
  await ev(() => F(60 * 6));
  ok(await ev(() => __egg.coop().phase === 'play'), pre + 'Rematch: straight into the 3-2-1 and a new match');
  await ev(() => { __egg.press('co:home'); F(30); });
  ok(await ev(() => __egg.G.screen === 'title' && !__egg.coop().s), pre + 'home: the two vaults are let go');
  await ev(() => { __egg.press('coop'); F(20); }); await p.keyboard.press('Escape'); await ev(() => F(20));
  ok(await ev(() => __egg.G.screen === 'title'), pre + 'Back on the menu: home');
  ok(errs.length === 0, pre + 'no page errors' + (errs.length ? ': ' + errs[0] : ''));
  await p.close();
}
// 2026-12-14 (mykee's 10:51 pick, 15:21 side by side) at a computer (a mouse, no touch screen) on a wide screen: the
// halves side by side, both upright, the left player on W/S + A/D, the right one on the arrows; each player's keys turn
// only their own vault
{
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:${srv.address().port}/`);
  await p.waitForFunction(() => window.__egg && ['title', 'levels', 'play'].includes(__egg.G.screen), null, { timeout: 60000 });
  const ev = (f, a) => p.evaluate(f, a), fr = (k) => ev((k) => { for (let i = 0; i < k; i++) __egg.frame(1 / 60); }, k);
  await ev(() => { window.requestAnimationFrame = () => 0; const st = {}; for (let i = 1; i < 30; i++) st[i] = 3; __egg.setSave({ unlocked: 30, stars: st, age: '13+', wallet: { coins: 400 }, coop: { seen: 1 } }); });
  await fr(30);
  for (const id of ['coop', 'co:play:clock', 'co:done:0', 'co:passok', 'co:done:1', 'co:howok']) { await ev((id) => __egg.press(id), id); await fr(60); }
  for (let i = 0; i < 20; i++) { await fr(30); if (await ev(() => __egg.ui.buttons.some((q) => q.id === 'co:ready:1'))) break; }
  await ev(() => { __egg.press('co:ready:0'); __egg.press('co:ready:1'); }); await fr(280);
  ok(await ev(() => { const C = __egg.coop(), g = C.geo; return C.phase === 'play' && !g.r[1].rot && !g.r[0].rot; }), 'computer: both halves upright (keyboard co-op)');
  ok(await ev(() => { const g = __egg.coop().geo, [a, b] = g.r; return g.side && a.x < b.x && a.x + a.w <= b.x && Math.abs(a.y - b.y) < 1 && a.h > 0.85 * innerHeight - g.sw && g.strip.y < a.y; }), 'computer: the halves side by side, full height under the clock bar');
  const ang = () => ev(() => __egg.coop().s.map((S) => S.g.sim.rings[0].body.getAngle()));
  const a0 = await ang();
  await p.keyboard.down('KeyD'); await fr(60); await p.keyboard.up('KeyD'); await fr(90); // (the vault eases to its stop)
  const a1 = await ang();
  ok(Math.abs(a1[0] - a0[0]) > 0.1 && Math.abs(a1[1] - a0[1]) < 1e-3, 'computer: D turns the left player\'s vault only');
  await p.keyboard.down('ArrowLeft'); await fr(60); await p.keyboard.up('ArrowLeft');
  await fr(90);
  const a3 = await ang();
  ok(Math.abs(a3[1] - a1[1]) > 0.1 && Math.abs(a3[0] - a1[0]) < 1e-3, 'computer: the left arrow turns the right player\'s vault only');
  ok(errs.length === 0, 'computer: no page errors' + (errs.length ? ': ' + errs[0] : ''));
  await p.close();
}
await b.close(); srv.close();
console.log(`${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
