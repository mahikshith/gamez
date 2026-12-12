// THE TRAILS. 0.8.23 (mykee 2026-12-03 19:33: "diverging map pathways with proper design elements ... exclusive skins only
// for those maps ... polygon rings ... moving thorns in more levels ... dynamically build things with different set of
// combinations"): a world's trail was an optional branch behind a star gate and a puzzle lock. 2026-12-12 (mykee 20:39-
// 20:40, decided): they are REAL, REQUIRED, numbered road levels. The road leaves every world after its 4th level, runs
// four trail levels through the world's side room on the map, and joins back before the world's last levels (road.js:
// ids 5..8 of each world). No gate, no lock, no puzzle: each opens when the level before it is won, and every engine rule
// (coins, the Pacer, Easy, ads, the Lucky Spin, stars, treasures, tolls) treats them as the road levels they are.
// The Farm's four are its best proven stops (dealt by the twist mixer: a vault of the world, a new shape, a moving thorn,
// a rogue guardian chick, Villain Brawl); the Wild Woods' four are its best forged stops; worlds 3 to 10 get four FORGED
// levels each (src/forge.js, proven by tools/forge.mjs on Easy, Medium and Hard into src/data/forged.js).
// This file deals them; tools/bake-trails.mjs writes them into src/data/trails.js (the road's LEVELS reads that file, so
// nothing here runs in the game). The trail's prize egg (economy SKINS with trail: w) comes with the first win of the
// world's 4th trail level (trailPrize). Pure: no DOM.
import { LEVELS } from './data/levels.js';
import { mixLevel } from './data/twists.js';
import { FORGED } from './data/forged.js';
import { forge } from './forge.js';
import { trailId, TRAIL_N, WORLD_N } from './road.js';

// ---- the parts a trail level may add to a vault (data only: the engine has them all)
// a free stretch of a ring: `len` degrees wide, at least `pad` degrees from every gap, thorn and pad of the ring. The
// stretch nearest `want` (deg) wins. -> its middle angle, or null
function freeArc(ring, len, want = -90, pad = 16) {
  const taken = [...(ring.gaps || []), ...(ring.thorns || []), ...(ring.pads || [])].map((q) => q.a);
  const dist = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  let best = null;
  for (let a = -180; a < 180; a += 2) {
    if (taken.some((t) => dist(a, t) < len / 2 + pad)) continue;
    const d = dist(a, want);
    if (!best || d < best.d) best = { a, d };
  }
  return best ? best.a : null;
}
// a moving thorn (sim/creeper.js) on ring `ri`: its groove on a free stretch of the floor. o: { len (deg), v, rest, delay, baby, want }
function addCreep(L, ri, o = {}) {
  const ring = L.rings[ri]; if (!ring || ring.creep) return false;
  const len = o.len || 22, mid = freeArc(ring, len, o.want ?? -90);
  if (mid == null) return false;
  ring.creep = { a0: Math.round(mid - len / 2), a1: Math.round(mid + len / 2), v: o.v || 0.35, rest: o.rest || 1.6, delay: o.delay ?? 4, ...(o.baby ? { baby: 1 } : {}) };
  return true;
}
// a dealt trail level: a vault of the road, emptied of its villains (mixLevel), then the trail's own parts
// spec: { base (road level id), name, shape, creep: [ring, opts], cast, eggs, target, time, drop: [keys], set: {..} }
export function dealTrail(spec, id) {
  const base = LEVELS.find((l) => l.id === spec.base);
  const L = mixLevel(base, { rule: spec.rule || '', cast: spec.cast || [], mods: spec.mods || [], name: spec.name, id, keep: !!spec.keep });
  for (const k of spec.drop || []) delete L[k];
  delete L.bonus; delete L.world;
  if (spec.shape) { L.shape = spec.shape; delete L.portals; } // (a shaped vault's rings stand at other radii: a portal's mouths would not)
  for (const c of spec.creep || []) addCreep(L, c[0], c[1]);
  if (spec.eggs) L.eggs = spec.eggs;
  if (spec.target) L.target = spec.target;
  if (spec.time) L.time = spec.time;
  Object.assign(L, spec.set || {});
  L.trail = { ...spec.at };
  return L;
}

// ---- the plan: world (0-based) -> its four trail levels (specs dealTrail builds), its name and prize egg
const strip = ({ pick, proof, forge: f, ...s }) => s; // (a forged stop's record: the spec is what is dealt)
// THE FARM'S SUNFLOWER TRAIL (0.8.23 to 2026-12-11: nine stops behind its puzzle lock). Its four best, each proven on Easy,
// Medium and Hard (tools/prove-trail.mjs), one of each kind, climbing: a new SHAPE with a young moving thorn, a GUARDIAN
// (a rogue Frost Chick, the same chick lent to him), the Bandit in a SQUARE vault, and VILLAIN BRAWL. (Guard the Nest, the
// old trail's finale, is a game of its own with no basket and no clock: not a road level.)
const FARM = [
  { base: 4, name: 'Honeycomb', shape: 'hex', creep: [[1, { baby: 1, len: 20, v: 0.3, rest: 1.6, delay: 3 }]], target: 3, time: 45 }, // (the thorn on ring 2 left the planner one egg short on Medium; on ring 1 it wins all three in 33 s)
  { base: 9, name: 'Frost Guard', target: 3, time: 42, set: { rogue: [{ k: 'freeze' }], lend: 'freeze' } },
  { base: 10, name: 'Square Dance', shape: 'square', cast: ['raccoon'], creep: [[2, { len: 26, v: 0.4, rest: 1.4, delay: 4 }]], eggs: 5, target: 4, time: 60 },
  // VILLAIN BRAWL (mykee 2026-12-04 03:25): the way out is sealed by thorns, and thorns stop snakes here as everywhere. The
  // two snakes wait outside, each prowling at its own curtain. The doors open only to the villains' powers: the Boom
  // guardian's bomb (sim/rogue.js), or a snake kept out until it is FURIOUS melts the thorns it prowls at (sim.js
  // furyBrawl). No chick and no fire in the vault; the loan is the Frost Chick. (Snakes 0.35 m/s, in at 4 and 6.5 s: the
  // browser bot, a move at a time as a person plays, saves three of five on Medium.)
  { base: 10, name: 'Villain Brawl', rule: 'brawl', drop: ['orbs'], eggs: 5, target: 3, time: 50, set: { rogue: [{ k: 'bomb', side: 1 }], lend: 'freeze', snake: [{ delay: 4, speed: 0.35, a: 20 }, { delay: 6.5, speed: 0.35, a: 160, brain: 'greedy' }] } },
];
// THE WILD WOODS' TOADSTOOL TRAIL (2026-12-08: ten forged stops). Its four best: varied, and climbing the forge's menace
// ladder (cost 2, 4, 4, 5). The first carries the forest's LEAF BEAM (sim/beam.js; proven with it: tools/prove-trail.mjs)
export const WOODS_PICK = [1, 6, 7, 9];
const W1 = FORGED[1] || [];
const WOODS = WOODS_PICK.map((k) => strip(W1[k])).filter(Boolean);
if (WOODS[0]) WOODS[0] = { ...WOODS[0], name: 'Leafbeam Square', set: { ...WOODS[0].set, beam: { kind: 'leaf', side: -1, warn: 1.2, fire: 1.0, rest: 0.6, every: 3.6 }, beamMirrors: 1 } };
// the forged worlds: their proven four, else (a world the forge has not finished: development only, tools/test-forge.mjs
// fails it) the freshest candidates
const forgedOf = (w) => ((FORGED[w] || []).length >= TRAIL_N ? FORGED[w].slice(0, TRAIL_N).map(strip) : forge(w).map((alts) => strip(alts[0])));
const NAMES = ['Sunflower Trail', 'Toadstool Trail', 'Snowdrift Trail', 'Geode Trail', 'Cinder Trail', 'Thunder Trail', 'Cog Trail', 'Kelp Trail', 'Cypress Trail', 'Circuit Trail'];
const SKIN = { 0: 'sunflower', 1: 'toadstool' };
export const PLAN = Array.from({ length: WORLD_N }, (_, w) => ({ w, name: NAMES[w], skin: SKIN[w] || null, levels: w === 0 ? FARM : w === 1 ? WOODS : forgedOf(w) }));
// the dealt trail levels: world w's k-th is the road level trailId(w, k), in world w + 1
export const TRAILS = PLAN.map((T) => ({ ...T, levels: T.levels.map((s, k) => ({ ...dealTrail({ ...s, at: { w: T.w, k } }, trailId(T.w, k)), world: T.w + 1 })) }));
export const trailOf = (w) => TRAILS.find((T) => T.w === w) || null;
export const trailLevel = (w, k) => { const T = trailOf(w); return (T && T.levels[k]) || null; };
export const trailById = (id) => { for (const T of TRAILS) for (let k = 0; k < T.levels.length; k++) if (T.levels[k].id === id) return { T, k, w: T.w }; return null; };
// ---- the prize: the trail's egg (economy SKINS with trail: w) with the first win of the world's 4th trail level -> skin or null
export const trailPrize = (id) => { const t = trailById(id); return t && t.k === TRAIL_N - 1 && t.T.skin ? t.T.skin : null; };
