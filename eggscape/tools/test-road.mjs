// The road: ids, the level data, and the one-time move of a save. 0.8.17: 50 -> 60 levels. 2026-12-12: 60 -> 111 (every
// world's trail becomes required, numbered levels after its 4th: nine on the Farm, ten in the Wild Woods, four elsewhere).
// node tools/test-road.mjs
import * as R from '../src/road.js';
import { LEVELS } from '../src/data/levels.js';
import { SPECS } from '../src/data/specs.js';
import { HARD_IDS } from '../src/sim/sim.js';
import * as E from '../src/economy.js';
import { STRIKES } from '../src/data/strikes.js';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };

// ---- the numbering
const m60 = (n) => R.midOf(R.fromOld(n)); // an old (50-road) level's id on the 60-level road
{
  const ids = Array.from({ length: 50 }, (_, i) => m60(i + 1));
  ok(ids.slice(0, 5).join() === '1,2,3,4,5' && m60(6) === 7 && m60(9) === 11 && m60(10) === 12 && m60(50) === 60, '50 -> 60: world 1 keeps 1..5; old 6 -> 7, 9 -> 11, 10 -> 12, 50 -> 60');
  const all = Array.from({ length: 50 }, (_, i) => R.fromOld(i + 1));
  ok(new Set(all).size === 50 && all.every((id, i) => R.oldOf(id) === i + 1), 'the map is one to one and oldOf undoes it');
  const m = Array.from({ length: 60 }, (_, i) => R.from60(i + 1));
  ok(m.slice(0, 4).join() === '1,2,3,4' && R.from60(5) === 14 && R.from60(6) === 15 && R.from60(7) === 16 && R.from60(12) === 31 && R.from60(13) === 32 && R.from60(60) === 111, '60 -> 111: the Farm keeps 1..4, its boss 5 -> 14, Midnight Raid 6 -> 15, the Woods 7 -> 16 .. 12 -> 31, 60 -> 111');
  ok(new Set(m).size === 60 && m.every((id, i) => R.midOf(id) === i + 1 && !R.isTrail(id)), 'one to one, midOf undoes it, and no old level lands on a trail level');
  ok(R.START.join() === '0,15,31,41,51,61,71,81,91,101,111' && R.ROAD_N === 111, 'worlds of 15, 16, then 10 each: 111 levels');
  const trail = Array.from({ length: 111 }, (_, i) => i + 1).filter(R.isTrail);
  ok(trail.length === 51 && trail.slice(0, 9).join() === '5,6,7,8,9,10,11,12,13' && trail.slice(9, 19).join() === '20,21,22,23,24,25,26,27,28,29' && trail.slice(19, 23).join() === '36,37,38,39', 'the trails: 5..13 on the Farm, 20..29 in the Woods, four after every other world\'s 4th level');
  const fresh = Array.from({ length: 111 }, (_, i) => i + 1).filter(R.isNew);
  ok(fresh.join() === [6, 10, 16, 22, 28, 34, 40, 46, 52, 58].map(R.from60).join(), 'the ten 0.8.17 levels keep being new (Midnight Raid and the fourth of every other world)');
  ok(Array.from({ length: 10 }, (_, w) => R.bossOf(w)).join() === '14,31,41,51,61,71,81,91,101,111' && HARD_IDS.join() === [11, 17, 23, 29, 35, 41, 47, 53, 59].map(R.from60).join(), 'bosses and hard levels');
}

// ---- the level data
{
  ok(LEVELS.length === 111 && SPECS.length === 60 && LEVELS.every((L, i) => L.id === i + 1) && SPECS.every((S) => LEVELS.find((L) => L.id === S.id && !L.trail)), '111 levels, ids 1..111 in road order; the 60 specs are the core levels');
  ok(LEVELS.every((L) => L.world === R.worldOfId(L.id) + 1), 'every level is in its world');
  ok(LEVELS.every((L) => !!L.trail === R.isTrail(L.id)), 'the trail levels are exactly the trail ids');
  ok(LEVELS.filter((L) => L.boss).map((L) => L.id).join() === E.BOSS_TREASURE_IDS.join(), 'the boss levels are the treasure chests\' bosses');
  ok(LEVELS.every((L) => !R.isNew(L.id) || (L.name && L.theme && L.rings && L.rings.length && L.tip)), 'every 0.8.17 level has a name, a theme, rings and a tip');
  ok(SPECS.every((S) => R.isNew(S.id) ? S.gid == null : (S.gid || S.sid || S.id) === R.oldOf(S.id)), 'an old level\'s spec carries its old number (gid / sid) for the generator; a 0.8.17 one none');
  ok(STRIKES.filter((S) => !S.premium).map((S) => S.unlock).join() === [6, 13, 19, 25, 31, 37].map(R.from60).join(), 'each power chick joins the level after a boss');
  const seen = new Set();
  ok(LEVELS.filter((L) => !L.trail).every((L) => { const k = L.seed; if (seen.has(k)) return false; seen.add(k); return true; }), 'no two core levels share a seed (a trail level is a deal of a core vault: it keeps that vault\'s seed)');
}

// ---- the save
{
  const old = {
    v: 3, unlocked: 24, stars: { 1: 3, 2: 2, 5: 3, 6: 2, 9: 1, 10: 3, 11: 2, 23: 1, e7: 2, h10: 1 }, best: { 10: 3400, e7: 900 }, bonus: { 10: 1 },
    intro: { 2: 1, 6: 1, 11: 1 }, skipped: { 14: 1 }, gates: { 1: 1 }, seen: { fire_red: 1, 'strip:12': 1, 'v:snake': 1 },
    wallet: { coins: 300, treasures: [5, 10] }, dir: { att: { 9: { tries: 3, wins: 0 } }, trials: { lv: { 22: 1 }, skins: [] } },
    offers: { lvAd: { 12: 1 }, lvDeclined: {}, lvHelper: { 23: 1 } }, spin: { cheered: [9, 21] },
    eng: { tal: { lv: { 6: [4, 1, 0, 0, 0, 0] }, end: [{ sc: 'fail', lv: 9 }] }, pulse: { res: [{ id: 23, w: 1 }] } },
  };
  const s = R.migrateRoad(JSON.parse(JSON.stringify(old))), f = R.fromOld;
  ok(s.road === R.ROAD_V && s.stars[f(1)] === 3 && s.stars[f(5)] === 3 && s.stars[f(6)] === 2 && s.stars[f(9)] === 1 && s.stars[f(10)] === 3 && s.stars[f(11)] === 2 && s.stars[f(23)] === 1 && f(5) === 14 && f(10) === 31, 'stars move with their levels (old 5 -> 14, old 10 -> 31)');
  ok(!s.stars[R.from60(6)] && !s.stars[5] && s.stars['e' + f(7)] === 2 && s.stars['h' + f(10)] === 1, 'the new levels have none; Easy and Hard keys move too');
  ok(s.best[f(10)] === 3400 && s.best['e' + f(7)] === 900 && s.bonus[f(10)] === 1 && s.intro[f(6)] && s.intro[f(11)] && s.intro[2] && s.skipped[f(14)], 'best, bonus, intro and skipped move');
  ok(s.unlocked === f(23) + 1, `old frontier 24 (23 finished) -> ${f(23) + 1}: the level after old 23; the levels added behind are open`);
  const behind = Array.from({ length: f(23) }, (_, i) => i + 1).filter(R.isTrail);
  ok(behind.length === 27 && behind.every((id) => s.moved[id] && R.isMoved(s, id)) && !s.moved[f(23) + 1], 'the trail levels behind his frontier are passed (moved): they never push him back');
  ok(s.wallet.treasures.join() === [f(5), f(10)].join() && s.gates[1] === 1, 'opened treasures follow their bosses; a bought gate stays (worlds keep their number)');
  ok(s.seen['strip:' + f(12)] && !s.seen['strip:12'] && s.seen.fire_red && s.seen['v:snake'], 'only level keys in seen move');
  ok(s.dir.att[f(9)].tries === 3 && !s.dir.att[9] && s.dir.trials.lv[f(22)] && s.offers.lvAd[f(12)] && s.offers.lvHelper[f(23)] && s.spin.cheered.join() === [f(9), f(21)].join(), 'the Director, the offers and the spin follow');
  ok(s.eng.tal.lv[f(6)] && s.eng.tal.end[0].lv === f(9) && s.eng.pulse.res[0].id === f(23), 'the engine\'s tallies follow');
  ok(R.migrateRoad(s) === s, 'it runs once (save.road)');
  ok(R.migrateRoad({ road: 1, unlocked: 60 }).unlocked === 111 && R.migrateRoad({ road: 1, unlocked: 5 }).unlocked === 5 && R.migrateRoad({ road: 1, unlocked: 6 }).unlocked === 15 && R.migrateRoad({ unlocked: 1 }).unlocked === 1 && R.migrateRoad({}).unlocked === 1, 'frontiers from the 60-level road: 60 -> 111, at the Farm\'s 5th (the trail\'s first) stays 5, past the weasel -> 15 (Midnight Raid, the trail passed), nothing played stays 1');
  { const t = R.migrateRoad({ road: 1, unlocked: 9, stars: { 1: 3, 8: 2 }, mode: 'medium', trail: { stars: { '0:0': 3, '0:8': 2, '1:4': 1 } } }); ok(t.stars[5] === 3 && t.stars[13] === 2 && t.stars[24] === 1 && t.stars[R.from60(8)] === 2, 'stars won on the old optional trails go onto the road levels they became (Farm stop 1 -> 5, Guard the Nest -> 13, Woods stop 5 -> 24)'); }
  ok(old.stars[6] === 2 && old.unlocked === 24, 'the old save object is not touched');
}

console.log(bad ? `\n${bad} FAILED` : '\nall road checks passed');
process.exit(bad ? 1 : 0);
