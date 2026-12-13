import { readFileSync } from 'fs';
import { from60, midOf, ROAD_N } from '../src/road.js'; // 2026-12-12: the test names levels by their place on the 60-level road
// The twist mixer (0.8.21, src/data/twists.js, src/puzzle.js): node tools/test-twists.mjs   (exits 1 on a failure)
// No browser. Every plain vault of the 60 with every cast of the mixer builds a Sim and runs ten seconds without an
// error and without an egg lost by the mix alone standing still; the mix never changes the campaign level it came from;
// the deck is the same twice and never deals the same vault, twist or lead villain twice in a row; Freeze Frame holds
// the world unless a ring is turning.
import { Sim, DT } from '../src/sim/sim.js';
import { LEVELS } from '../src/data/levels.js';
import { CASTS, CAST_KEYS, VILLAIN_KEYS, MODS, MOD_KEYS, PAIR_OK, EARLY_TOP, mixLevel, dealMix, dealPick, twistOfDay, dailyTwist } from '../src/data/twists.js';
import { DECK } from '../src/data/twistdeck.js';
import { puzzleLive, ruleOf } from '../src/puzzle.js';
import { Vec2 } from 'planck';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const run = (L, s = 10) => { const sim = new Sim(L, { mode: 'medium' }); for (let i = 0; i < s / DT; i++) sim.step(DT); return sim; };

const vaults = LEVELS.filter((l) => !l.boss && !l.bossFight && !l.water && !l.shape);
ok(vaults.length >= 30, `${vaults.length} plain vaults to mix on`);
{ // every vault x every cast builds and runs
  const fails = []; let n = 0;
  for (const base of vaults) for (const c of CAST_KEYS) {
    n++;
    try { const sim = run(mixLevel(base, { cast: [c] }), 10); if (!sim.eggs.length) fails.push(`L${base.id}+${c}: no eggs`); }
    catch (e) { fails.push(`L${base.id}+${c}: ${String(e.message).slice(0, 80)}`); }
  }
  ok(!fails.length, `${n} mixes (every plain vault, every cast) build and run ten seconds` + (fails.length ? ': ' + fails.slice(0, 6).join(' | ') + ` (${fails.length})` : ''));
}
{ // every vault x every mod builds and runs; each mod does what it says
  const fails = []; let n = 0;
  for (const base of vaults) for (const m of MOD_KEYS) {
    n++;
    try { run(mixLevel(base, { mods: [m], cast: ['snake'] }), 6); } catch (e) { fails.push(`L${base.id}+${m}: ${String(e.message).slice(0, 80)}`); }
  }
  ok(!fails.length, `${n} mixes (every plain vault, every mod) build and run` + (fails.length ? ': ' + fails.slice(0, 6).join(' | ') + ` (${fails.length})` : ''));
  const base = LEVELS[from60(9) - 1];
  { const sim = new Sim(mixLevel(base, { mods: ['gears'] }), { mode: 'medium' }); const a0 = sim.rings.map((r) => r.body.getAngle()); const r = sim.rings[1]; r.held = true; r.target = r.body.getAngle() + 0.6;
    for (let i = 0; i < 0.5 / DT; i++) { r.target = r.body.getAngle() + 0.3; sim.step(DT); }
    const d = sim.rings.map((r, i) => r.body.getAngle() - a0[i]);
    ok(d[1] > 0.1 && d[0] < -0.1 && d[2] < -0.1 && d[3] > 0.1, 'gears: one hand turns the whole vault, each ring against its neighbour'); }
  { const L = mixLevel(base, { mods: ['portal'] }), sim = new Sim(L, { mode: 'medium' }); const P = sim.portals[0];
    const ra = Math.hypot(P.ax, P.ay), rb = Math.hypot(P.bx, P.by);
    ok(sim.portals.length === 1 && ra > sim.rings[0].r + 0.2 && ra < sim.rings[1].r - 0.2 && rb > sim.rings[sim.rings.length - 3].r + 0.2 && rb < sim.rings[sim.rings.length - 2].r - 0.2, 'portal: one pair, its ends in the middle of the first channel and the last but one'); }
  ok(new Sim(mixLevel(base, { mods: ['moon'] }), { mode: 'medium' }).g < 5, 'moon: low gravity');
  ok(mixLevel(LEVELS.find((l) => l.portals && !l.boss && !l.water && !l.shape), { mods: ['portal'] }).portals.length >= 1, 'a vault that has portals keeps its own');
}
{ // a mix leaves its vault alone, and carries only the cast asked for
  const base = LEVELS[from60(9) - 1], before = JSON.stringify(base), L = mixLevel(base, { rule: 'freeze', cast: ['raccoon', 'snake'] });
  ok(JSON.stringify(base) === before, 'the campaign level is not touched');
  ok(!L.frog && L.raccoon && L.snake && L.rule === 'freeze' && L.name === 'Freeze Frame', 'level 9: the frog leaves, the raccoon and the snake come, the rule is set');
  ok(VILLAIN_KEYS.filter((k) => L[k]).sort().join() === 'raccoon,snake', 'no other villain rides along');
  // (0.8.23: the same rings, less the early hurdle the road gave them: level 9's square heart)
  const plain = (rs) => JSON.stringify(rs.map((r) => { const q = { ...r }; if (q.shape !== 'spiral') delete q.shape; delete q.creep; return q; }));
  ok(base.rings.some((r) => r.shape === 'square') && JSON.stringify(L.rings) === plain(base.rings), 'the vault is the same rings, round (level 9\'s square heart is the road\'s)');
  { // 0.8.23: the early hurdles stay on the road, and the list of plain vaults (so every deal of the deck) is what it was
    const early = LEVELS.filter((l) => midOf(l.id) && midOf(l.id) <= EARLY_TOP && l.rings.some((r) => r.creep || (r.shape && r.shape !== 'spiral'))); // (2026-12-12: the first ten of the 60-level road, by their old place)
    ok(early.map((l) => midOf(l.id)).join() === '2,9,10' && early.every((l) => !l.shape && vaults.includes(l)), 'the early hurdles (levels 2, 9, 10) are ring fields: their vaults stay in the mixer\'s list');
    ok(early.every((l) => mixLevel(l, { cast: ['snake'] }).rings.every((r) => !r.shape && !r.creep)), 'a deal on one of them is round and has no moving thorn');
    const L11 = LEVELS.find((l) => l.id === from60(11)), sp = LEVELS.find((l) => !l.boss && !l.water && !l.shape && l.rings.some((r) => r.shape === 'spiral'));
    ok(mixLevel(L11, {}).rings.some((r) => r.creep) && (!sp || mixLevel(sp, {}).rings.some((r) => r.shape === 'spiral')), 'a later vault keeps its own moving thorn and its spiral ring');
  }
  const D = mixLevel(base, { rule: 'dark', cast: ['snake'] }), sim = run(D, 1);
  ok(sim.eggs.some((e) => e.chickKind === 'glow'), 'Lights Out starts with the glow chick as the lantern');
  const two = mixLevel(base, { cast: ['monkey', 'frog'] });
  ok(two.monkey.ch !== two.frog.ch && Math.abs(two.monkey.a - two.frog.a) > 90, 'two villains start apart: another channel, the other side');
  const small = mixLevel({ ...base, rings: base.rings.slice(0, 3) }, { cast: ['monkey'] });
  ok(small.monkey.ch <= 1, 'a villain is never put outside a small vault');
}
{ // the deck
  const a = [], b = [];
  for (let i = 0; i < 60; i++) { a.push(dealMix(i, LEVELS)); b.push(dealMix(i, LEVELS)); }
  ok(JSON.stringify(a) === JSON.stringify(b), 'the deck is the same twice');
  let rep = 0; for (let i = 1; i < a.length; i++) { const x = a[i].twist, y = a[i - 1].twist; if (x.vault === y.vault || x.rule === y.rule || x.cast[0] === y.cast[0]) rep++; }
  ok(rep === 0, 'no two neighbours share a vault, a twist or a lead villain' + (rep ? ` (${rep})` : ''));
  ok(new Set(a.map((l) => JSON.stringify(l.twist))).size === a.length, 'sixty deals, sixty different mixes');
  ok(a.every((l) => l.twist.cast.length && l.twist.cast.every((c) => CASTS[c])), 'every deal has a cast');
  ok(a.every((l) => l.twist.cast.length === 1 || PAIR_OK.has([...l.twist.cast].sort().join('+'))), 'two villains are dealt together only as a cleared pair');
}
{ // every cleared pair keeps apart: 40 s on five vaults with the outer rings turning, no villain ever on another
  const fails = []; let n = 0;
  for (const pair of PAIR_OK) for (const v of [7, 9, 22, 26, 32].map(from60)) { // (the five vaults, by their place on the 60-level road)
    const sim = new Sim(mixLevel(LEVELS[v - 1], { cast: pair.split('+') }), { mode: 'medium' }); n++;
    for (let i = 0; i < 40 / DT && sim.state === 'play'; i++) {
      const k = Math.floor(sim.t / 2.5), r = sim.rings[1 + k % (sim.rings.length - 1)]; for (const q of sim.rings) if (q !== r) q.held = false;
      if (!r.motor) { r.held = true; r.target = r.body.getAngle() + (k % 2 ? -0.4 : 0.4); }
      sim.step(DT); if (i % 6) continue;
      const S = sim.villainSpots(); for (const sn of sim.snakes) if (!sn.gone && sn.inside && sn.pts[0]) S.push({ kind: 'snake', x: sn.pts[0].x, y: sn.pts[0].y, size: sn.size });
      for (const a of S) for (const b of S) if (a.kind < b.kind && Math.hypot(a.x - b.x, a.y - b.y) < 0.29 * (a.size + b.size) * 0.75) { fails.push(`${pair} L${v} t=${sim.t.toFixed(1)}`); i = 1e9; }
    }
  }
  ok(PAIR_OK.size >= 4 && !fails.length, `${n} runs of the cleared pairs: no villain ever stands on another` + (fails.length ? ': ' + fails.slice(0, 6).join(' | ') : ''));
  ok([...PAIR_OK].every((p) => p === p.split('+').sort().join('+') && p.split('+').every((c) => CASTS[c])), 'cleared pairs are named sorted, from the cast list');
}
{ // Villain Brawl: thorns seal the way out and stop snakes as everywhere (2026-12-04, mykee: "the snakes doesn't follow the
  // rules"); the two snakes prowl outside, each at its own curtain, and a FURIOUS one melts the thorns it prowls at (sim.js
  // furyBrawl, 08:56: "use the venomous power to let the snakes enter through vine spikes too"); a crash's sparks burn them too
  const base = LEVELS[from60(57) - 1], before = JSON.stringify(base), L = mixLevel(base, { rule: 'brawl' }), out = L.rings[L.rings.length - 1];
  ok(L.name === 'Villain Brawl' && Array.isArray(L.snake) && L.snake.length === 2 && out.gaps.every((g) => g.curtain) && !(L.orbs || []).some((o) => /^fire/.test(o.type)), 'brawl: two snakes, every way out sealed with thorns, no fire lying in the vault');
  ok(JSON.stringify(base) === before, 'brawl: the vault it came from is not touched');
  const sim = new Sim(L, { mode: 'medium' }), ring = () => sim.rings[sim.rings.length - 1], n0 = sim.rings.length;
  let inside = -1, melt = -1, early = 0; const at = {};
  for (let i = 0; i < 40 / DT && sim.state === 'play' && inside < 0; i++) {
    sim.step(DT);
    for (const e of sim.events) if (e.type === 'curtainBurn' && e.why === 'fury' && melt < 0) melt = sim.t;
    sim.events.length = 0;
    const live = ring().gaps.every((g) => g.curtain && g.curtain.alive);
    for (const S of sim.snakes) { if (!S.inside || !S.pts[0]) continue; if (Math.hypot(S.pts[0].x, S.pts[0].y) < ring().r - 0.2) { if (live) early++; else inside = sim.t; } if (S.prowl && S.prowl.at === sim.t) at[S.id] = S.prowl.gi; }
  }
  ok(!early && melt > 0 && inside > melt, `brawl: no snake passes a live curtain; a furious one melts the thorns it prowls at (${melt.toFixed(1)} s) and comes in there (${inside.toFixed(1)} s)`);
  ok(Object.keys(at).length === 2 && at[0] !== at[1], `brawl: the two snakes prowl at different curtains (${JSON.stringify(at)})`);
  const plain = new Sim(mixLevel(base, { cast: ['snake'] }), { mode: 'medium' }), g = { curtain: { alive: true } };
  ok(plain.snakeGap(g) === false && sim.snakeGap(g) === false, 'no snake passes a live thorn curtain, in a brawl or not');
  let lost = 0, n = 0; // nobody plays: the level is not won by waiting
  for (const v of [7, 9, 11, 22, 26, 32]) { const s2 = new Sim(mixLevel(LEVELS[v - 1], { rule: 'brawl' }), { mode: 'medium' }); for (let i = 0; i < 60 / DT && s2.state === 'play'; i++) s2.step(DT); n++; if (!s2.savedLog.length) lost++; }
  ok(lost === n, `brawl: nobody plays on ${n} vaults, no egg gets home by itself`);
}
{ // Freeze Frame: the gate
  const L = mixLevel(LEVELS[from60(9) - 1], { rule: 'freeze', cast: ['raccoon'] }), sim = new Sim(L, { mode: 'medium' }), G = {};
  ok(ruleOf(sim) === 'freeze', 'the rule is read from the level');
  let live = 0; for (let i = 0; i < 60; i++) if (puzzleLive(sim, G, DT)) live++;
  ok(live === 0, 'nobody turns a ring: the world stands still');
  const r = sim.rings[1]; r.held = true; r.target = r.body.getAngle() + 0.5;
  ok(puzzleLive(sim, G, DT) === true, 'a held ring on its way: the world moves');
  r.held = false; let coast = 0; for (let i = 0; i < 60; i++) if (puzzleLive(sim, G, DT)) coast++;
  ok(coast > 0 && coast < 0.3 / DT, 'let go: a short coast, then still again');
  ok(puzzleLive(new Sim(mixLevel(LEVELS[from60(9) - 1], { cast: ['raccoon'] }), { mode: 'medium' }), {}, DT) === true, 'no rule: always live');
  // 2026-12-11 (mykee): a pause holds the vault, the eggs and the clock, but the villains keep coming; a decided level
  // always runs on to its card (all eggs home under a pause used to stand still for ever)
  { const S2 = new Sim(mixLevel(LEVELS[from60(9) - 1], { rule: 'freeze', cast: ['raccoon'] }), { mode: 'medium' }); for (let i = 0; i < 1.5 / DT; i++) S2.step(DT);
    const eg = () => S2.eggs.filter((e) => e.alive && !e.saved).map((e) => { const p = e.body.getPosition(); return [p.x, p.y]; }), ang = () => S2.rings.map((r) => r.body.getAngle());
    const vil = () => JSON.stringify([S2.band && [S2.band.x, S2.band.y, S2.band.a, S2.band.ph, S2.band.t], S2.snakes.map((q) => q.pts && q.pts[0])]);
    { const b0 = S2.eggs[0].body; b0.setLinearVelocity(Vec2(0.9, 0.6)); b0.setAwake(true); } // (an egg on its way when the hand lets go)
    const e0 = eg(), a0 = ang(), t0 = S2.timeLeft, v0 = vil();
    for (let i = 0; i < 3 / DT; i++) { S2.frz = true; S2.clockHold = true; S2.step(DT); }
    const e1 = eg(), moved = e1.some((p, i) => Math.hypot(p[0] - e0[i][0], p[1] - e0[i][1]) > 0.02), turned = ang().some((x, i) => Math.abs(x - a0[i]) > 1e-3);
    ok(!moved && !turned && S2.timeLeft === t0, 'paused: the eggs hang, the rings and the clock stand still');
    ok(vil() !== v0, 'paused: the villain keeps going');
    S2.frz = false; S2.clockHold = false; for (let i = 0; i < 0.5 / DT; i++) S2.step(DT);
    ok(eg().some((p, i) => Math.hypot(p[0] - e1[i][0], p[1] - e1[i][1]) > 0.02) || S2.state !== 'play', 'thawed: the egg goes on with the motion it had');
    for (const e of S2.eggs) if (e.alive && !e.saved) S2.saveEgg(e);
    const G2 = {}; let n = 0; while (S2.state !== 'won' && n++ < 4 / DT) { S2.frz = !puzzleLive(S2, G2, DT); S2.step(DT); }
    ok(S2.state === 'won', `every egg home under a pause: the level is won (${S2.state})`);
  }
}
{ // the Daily Twist: today's deal from the proven deck, only one the player is ready for
  const all = Array.from({ length: 60 }, (_, i) => i), first = {}; for (const k of CAST_KEYS) { const L = LEVELS.find((l) => l[CASTS[k].key]); first[k] = L ? L.id : 1e9; }
  ok(twistOfDay(100, LEVELS, all, 1) === -1 && twistOfDay(100, LEVELS, [], ROAD_N + 1) === -1, 'daily twist: a new player, or an empty deck, keeps the plain Daily Vault');
  let ready = 0, seen = new Set(), same = 0, prev = -2;
  for (const un of [from60(6), from60(12), from60(25), ROAD_N + 1]) for (let d = 0; d < 40; d++) {
    const n = twistOfDay(d, LEVELS, all, un); if (n < 0) continue; const T = dealPick(n, LEVELS);
    if (T.vault < un && T.cast.every((c) => first[c] < un)) ready++; else ready = -1e9;
    if (un === ROAD_N + 1) { seen.add(n); if (n === prev) same++; prev = n; }
  }
  ok(ready > 0, 'daily twist: always a vault he has passed, with villains he has met on the road');
  ok(seen.size === 40 && same === 0, 'daily twist: forty days, forty different deals for a player at the end of the road');
  const P = dealPick(7, LEVELS), L7 = dealMix(7, LEVELS);
  ok(P.vault === L7.twist.vault && P.rule === L7.twist.rule && String(P.cast) === String(L7.twist.cast) && String(P.mods) === String(L7.twist.mods), 'what a deal is can be read without building the level');
  ok(dailyTwist(2, LEVELS).name === 'Villain Swap' && dailyTwist(0, LEVELS).name === 'Freeze Frame', 'a swapped cast with no other twist is named Villain Swap');
  ok(DECK.every((n) => Number.isInteger(n) && n >= 0) && DECK.every((n) => dealMix(n, LEVELS).rings.length >= 4), `the shipped deck (${DECK.length} deals) holds only vaults of four rings or more`);
  // the Daily Twist's card acts the day's own rule (render/howto.js move 'rule'; that file needs the art, so its table is read as text)
  const how = readFileSync(new URL('../src/render/howto.js', import.meta.url), 'utf8'), tab = (how.match(/const RULE = \{([^\n]*)\};/) || [])[1] || '';
  const dealt = [...new Set(DECK.map((n) => dealPick(n, LEVELS).rule).filter(Boolean))];
  ok(dealt.length > 0 && dealt.every((r) => new RegExp('\\b' + r + ': \\[').test(tab)), `every rule the deck deals (${dealt.join(', ')}) has its own acted scene for the card`);
  ok(/type: 'rule'/.test(readFileSync(new URL('../src/main.js', import.meta.url), 'utf8')) && /rule: -1/.test(readFileSync(new URL('../src/main.js', import.meta.url), 'utf8')), "the card puts the rule's scene first in its row");
}
console.log(bad ? `Twists: ${bad} FAILED` : 'Twists: all checks pass');
process.exit(bad ? 1 : 0);
