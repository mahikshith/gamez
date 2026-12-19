// The road. 0.8.17 (mykee: "instead of having 5 levels per world we could include more for each world"): ten worlds of
// six. 2026-12-12 (mykee 20:39-20:40, decided on the card: the side trails become REAL, REQUIRED, numbered levels): ten
// worlds of TEN. The road leaves each world after its 4th level, runs four TRAIL levels through the world's side room on
// the map and joins back before the world's last levels; the boss stays last. No gate or lock on a trail level: each one
// opens when the level before it is won, like any level. Level ids are the position on the road (1..100), so code keyed
// by a level id keeps working. World 1: 1..4 its first four, 5..8 its trail, 9 the weasel boss, 10 Midnight Raid; in
// worlds 2 to 10 the hard level and the boss are the last two. Pure data and functions: no imports.
// 2026-12-12 22:36 (mykee, on the card: "Keep all, uneven worlds"): the Farm keeps all NINE of its Sunflower Trail stops
// and the Wild Woods all TEN of its Toadstool Trail stops, as required road levels; every other world gets four. So the
// worlds are uneven: 15, 16, then 10 each, 111 levels. Every world: its first four core levels, its trail, then its last
// two core levels (World 1: the weasel boss and Midnight Raid; the others: the hard level and the boss).
export const WORLD_N = 10, CORE_N = 6, TRAIL_AT = 4;
const OLD_PER = 5, OLD_N = 50; // the 50-level road (before 0.8.17)
const MID_PER = 6, MID_N = 60; // the 60-level road (0.8.17 to 2026-12-12)
export const TRAIL_NS = [9, 10, 4, 4, 4, 4, 4, 4, 4, 4]; // a world's trail levels
export const trailN = (w) => TRAIL_NS[w] || 0;
export const sizeOf = (w) => CORE_N + trailN(w); // a world's levels
export const START = [0]; for (let w = 0; w < WORLD_N; w++) START.push(START[w] + sizeOf(w)); // START[w]: the index of world w's first level (START[WORLD_N]: the road's length)
export const ROAD_N = START[WORLD_N];
export const TRAIL_N = 4; // (the fewest a world has: tools that ask "a trail's length" ask trailN(w))

// world w (0-based) -> the id of its first level, its boss, the hard level before the boss (none in world 1)
export const firstOf = (w) => START[w] + 1;
export const bossOf = (w) => (w === 0 ? START[0] + TRAIL_AT + trailN(0) + 1 : START[w + 1]);
export const hardOf = (w) => (w === 0 ? 0 : bossOf(w) - 1);
export const worldOfIdx = (i) => { i = Math.floor(+i); if (!(i >= 0)) return 0; for (let w = 0; w < WORLD_N; w++) if (i < START[w + 1]) return w; return WORLD_N - 1; };
export const worldOfId = (id) => worldOfIdx(id - 1);
export const placeOfIdx = (i) => i - START[worldOfIdx(i)]; // 0-based place of a level index in its world
export const isWorldStart = (i) => i > 0 && START.includes(i); // a level index that opens a world (2..10)
// trail levels: world w's k-th (0-based) is id trailId(w, k); trailOfId(id) -> { w, k } or null
export const trailId = (w, k) => START[w] + TRAIL_AT + k + 1;
export const isTrail = (id) => { id = Math.floor(+id); if (!(id >= 1 && id <= ROAD_N)) return false; const w = worldOfId(id), k = id - 1 - START[w]; return k >= TRAIL_AT && k < TRAIL_AT + trailN(w); };
export const trailOfId = (id) => (isTrail(id) ? { w: worldOfId(id), k: id - 1 - START[worldOfId(id)] - TRAIL_AT } : null);
// a column slot c (0..5: the six core levels) of world w -> its level index, and back (-1: a trail level)
export const coreIdx = (w, c) => START[w] + (c < TRAIL_AT ? c : c + trailN(w));
export const colOfIdx = (i) => { const w = worldOfIdx(i), k = i - START[w]; return k < TRAIL_AT ? k : k >= TRAIL_AT + trailN(w) ? k - trailN(w) : -1; };
// an id on the ten-a-world road the trail work was first written for (ids 5..8 of every world its trail) -> this road
export function from10(id) {
  id = Math.floor(+id); if (!(id >= 1 && id <= 100)) return 0;
  const w = Math.floor((id - 1) / 10), k = (id - 1) % 10;
  return k < TRAIL_AT ? START[w] + k + 1 : k < 8 ? START[w] + k + 1 : START[w] + TRAIL_AT + trailN(w) + (k - 8) + 1;
}

// an id on the 60-level road -> its id on this one (its world's places 0..3 stay, 4 and 5 move past the trail)
export function from60(id) {
  id = Math.floor(+id);
  if (!(id >= 1 && id <= MID_N)) return 0;
  const w = Math.floor((id - 1) / MID_PER), k = (id - 1) % MID_PER;
  return START[w] + (k < TRAIL_AT ? k : k + trailN(w)) + 1;
}
const BACK60 = {};
for (let i = 1; i <= MID_N; i++) BACK60[from60(i)] = i;
export const midOf = (id) => BACK60[id] || 0; // an id on this road -> its id on the 60-level road (0: a trail level)
// an id on the 50-level road -> its id on the 60-level one -> on this one
function from50(id) {
  id = Math.floor(+id);
  if (!(id >= 1 && id <= OLD_N)) return 0;
  const w = Math.floor((id - 1) / OLD_PER), k = (id - 1) % OLD_PER;
  return w === 0 ? id : w * MID_PER + [1, 2, 3, 5, 6][k];
}
export const fromOld = (id) => from60(from50(id)); // an id on the 50-level road -> its id on this one
const BACK = {};
for (let i = 1; i <= OLD_N; i++) BACK[fromOld(i)] = i;
export const oldOf = (id) => BACK[id] || 0; // an id on this road -> its id on the 50-level road (0: one added since)
// the ten levels 0.8.17 added (Midnight Raid and the fourth of every other world): on the 60-level road, not the 50
export const isNew = (id) => id >= 1 && id <= ROAD_N && !BACK[id] && !!BACK60[id];

// a level's backdrop look (themes.js createBackdrop: seed = id * 97). An old level keeps the scenery seed and the
// time-of-day variant it had at its old number; a 0.8.17 level keeps its own (Midnight Raid: the farm by moonlight,
// ART.farm's sixth variant); a trail level gets a seed of its own and a variant by its place. Anything off the road
// (Daily, Wonder, demos) is left as it was.
export function lookOf(id) {
  const o = oldOf(id);
  if (o) return { seed: o * 97, slot: (o - 1) % OLD_PER };
  if (isNew(id)) { const m = midOf(id); return { seed: (200 + m) * 97, slot: m === 6 ? 5 : 1 }; }
  if (isTrail(id)) return { seed: (400 + id) * 97, slot: (id - 1) % OLD_PER };
  return { seed: id * 97, slot: id > 0 ? (id - 1) % OLD_PER : 0 };
}

// ---- save migration (one pure function; main.js loadSave runs it once, save.road marks how far it went)
// Every field keyed by a level id moves to the new numbering: stars / best / bonus (keys '12', 'e12', 'h12'), intro,
// skipped, the Lucky Spin's cheer-ups, the Director's tries and freebies per level, the offer engine's per-level marks, the
// boss treasures opened, the engine's per-level tallies and recent results, and (index keyed) the star gates' needs;
// `unlocked` becomes the new frontier.
//   road 0 -> 1 (the 50 -> 60 move): a player who had finished old level N may play new level N' + 1; the 0.8.17 levels
//     behind him are open and unplayed.
//   road 1 -> 2 (the 60 -> 100 move, 2026-12-12): the trail levels behind his frontier are OPEN and PASSED (marked
//     `moved`, kept in save.skipped's sense: no stars, the Play button walks on, each one stays playable for its stars),
//     so nobody is pushed back. They never block him: a star gate's need leaves them out (main.js gateNeed) until he wins
//     them. Stars he won on the old optional trail's stops that became road levels move onto those levels.
export const ROAD_V = 2;
const reKeyBy = (f) => (k) => { const m = /^([a-z]?)(\d+)$/.exec(String(k)); if (!m) return k; const n = f(+m[2]); return n ? m[1] + n : k; };
const mapObjBy = (f) => (o) => { if (!o || typeof o !== 'object' || Array.isArray(o)) return o; const out = {}; const rk = reKeyBy(f); for (const [k, v] of Object.entries(o)) out[rk(k)] = v; return out; };
const idx = (f) => (i) => { const n = f(+i + 1); return n ? n - 1 : -1; }; // a 0-based level index through an id move
function moveIds(s, f, cap, per) {
  const mapObj = mapObjBy(f), out = { ...s };
  for (const k of ['stars', 'best', 'bonus', 'intro', 'skipped']) if (s[k]) out[k] = mapObj(s[k]);
  if (s.seen && typeof s.seen === 'object') { // only its 'strip:12' keys (the level page's booster strip) name a level
    const sn = {}; for (const [k, v] of Object.entries(s.seen)) { const m = /^strip:(\d+)$/.exec(k); sn[m && f(+m[1]) ? 'strip:' + f(+m[1]) : k] = v; } out.seen = sn; }
  const u = Math.min(cap, Math.floor(+s.unlocked || 1)); // (the old road capped it at its last level: open, won or not)
  out.unlocked = u <= 1 ? 1 : f(u - 1) + 1;
  if (s.dir && typeof s.dir === 'object') {
    out.dir = { ...s.dir, att: mapObj(s.dir.att) };
    if (s.dir.trials && typeof s.dir.trials === 'object') out.dir.trials = { ...s.dir.trials, lv: mapObj(s.dir.trials.lv) };
  }
  if (s.offers && typeof s.offers === 'object') out.offers = { ...s.offers, lvAd: mapObj(s.offers.lvAd), lvDeclined: mapObj(s.offers.lvDeclined), lvHelper: mapObj(s.offers.lvHelper) };
  if (s.spin && Array.isArray(s.spin.cheered)) out.spin = { ...s.spin, cheered: s.spin.cheered.map((id) => f(id) || id) }; // levels a cheer-up spin was given on
  if (s.wallet && Array.isArray(s.wallet.treasures)) out.wallet = { ...s.wallet, treasures: s.wallet.treasures.map((id) => f(id) || id) };
  if (s.eng && typeof s.eng === 'object') {
    const e = { ...s.eng };
    if (e.tal && typeof e.tal === 'object') e.tal = { ...e.tal, lv: mapObj(e.tal.lv), end: Array.isArray(e.tal.end) ? e.tal.end.map((q) => (q && q.lv ? { ...q, lv: f(q.lv) || q.lv } : q)) : e.tal.end };
    if (e.pulse && Array.isArray(e.pulse.res)) e.pulse = { ...e.pulse, res: e.pulse.res.map((q) => (q && q.id ? { ...q, id: f(q.id) || q.id } : q)) };
    out.eng = e;
  }
  if (s.gateNeed && typeof s.gateNeed === 'object' && !Array.isArray(s.gateNeed)) { // keyed by the level INDEX a gate stands before
    const gi = idx(f), g = {}; for (const [k, v] of Object.entries(s.gateNeed)) { const n = /^\d+$/.test(k) ? gi(+k) : -1; g[n >= 0 ? n : k] = v; } out.gateNeed = g;
  }
  void per;
  return out;
}
// the old optional trails' stops that are road levels now: world -> { old stop place k: its trail place (0..3) }
// (src/trail.js PLAN picks them; written here so the save move stays pure)
export const TRAIL_FROM = { 0: { 0: 0, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8 }, 1: { 0: 0, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9 } }; // (22:36: every stop of both old trails, in its old order)
export function migrateRoad(s) {
  if (!s || typeof s !== 'object' || s.road >= ROAD_V) return s;
  let out = s;
  if (!(s.road >= 1)) out = { ...moveIds(s, from50, OLD_N, OLD_PER), road: 1 };
  // road 1 -> 2: the 60 -> 100 move
  const before = out;
  out = { ...moveIds(before, from60, MID_N, MID_PER), road: ROAD_V };
  const front = out.unlocked || 1, moved = {};
  for (let w = 0; w < WORLD_N; w++) for (let k = 0; k < trailN(w); k++) { const id = trailId(w, k); if (id < front) moved[id] = 1; }
  // the old trail's stars (save.trail.stars 'w:k', one count for every mode) go onto the road levels they became
  const ts = before.trail && before.trail.stars && typeof before.trail.stars === 'object' ? before.trail.stars : null;
  const mk = (id) => (before.mode && before.mode !== 'medium' ? before.mode[0] + id : String(id));
  if (ts) {
    const stars = { ...(out.stars || {}) };
    for (const [key, n] of Object.entries(ts)) {
      const m = /^(\d+):(\d+)$/.exec(key), map = m && TRAIL_FROM[+m[1]];
      if (!map || map[+m[2]] == null || !(+n > 0)) continue;
      const id = trailId(+m[1], map[+m[2]]), k = mk(id);
      stars[k] = Math.max(stars[k] || 0, Math.min(3, Math.floor(+n)));
    }
    out.stars = stars;
    const won = (id) => ['', 'e', 'h'].some((p) => stars[p + id] > 0);
    let f = out.unlocked || 1; while (f < ROAD_N && won(f)) f++; // (a trail stop he had won stands at his frontier: the road walks on past it)
    out.unlocked = f;
  }
  if (Object.keys(moved).length) out.moved = { ...(out.moved || {}), ...moved };
  return out;
}
// a level opened behind the player by the 60 -> 100 move and not won since: passed, no stars, never a gate's need
export const isMoved = (save, id) => !!(save && save.moved && save.moved[id]);
// 2026-12-13 a table keyed by level number written for the 60-level road, moved to this road's numbers (main.js LC_TOYS, INTRO_KINDS)
export const on60 = (T) => Object.fromEntries(Object.entries(T).map(([k, v]) => [from60(+k), v]));
