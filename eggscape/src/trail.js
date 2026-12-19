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
import { trailId, trailN, from60, WORLD_N } from './road.js';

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
// 2026-12-14 (mykee on 0.8.34, level 21: "the rings look way too small"; his card: drop the outer ring, re-prove; 17:18:
// "if we drop outer ring then the level becomes too easy"): a turning square sweeps its corners 1.24 x past its flat
// sides, so five square rings need a camera 60% further back than five round ones. A square vault keeps four rings, and
// the fifth ring's hazards move in: its thorns onto the new outer ring (clear of that ring's gaps), which also loses a
// gap. tools/prove-trail.mjs proves each one again; its clock is set from that proof (the forged records' proof times)
export const SQUARE_RINGS = 4;
const SQUARE_TIME = { 'Twin-Gear Foundry': 55 }; // (45 s: the planner's Medium win came in at 46 s with four rings)
const SQUARE_BOTH_GAPS = new Set(['Square Icefall', 'Frozen Strongroom', 'Twin-Gear Foundry']); // (with one gap the planner lost them on Medium: they keep both, the thorn alone moves in)
function squareFour(L) {
  if (!Array.isArray(L.rings) || L.rings.length <= SQUARE_RINGS) return;
  const cut = L.rings.slice(SQUARE_RINGS), o = { ...L.rings[SQUARE_RINGS - 1] }, gaps = Array.isArray(o.gaps) ? o.gaps : null;
  L.rings = [...L.rings.slice(0, SQUARE_RINGS - 1), o];
  if (gaps && gaps.length > 1 && !SQUARE_BOTH_GAPS.has(L.name)) { const plain = gaps.reduce((m, g, i) => ((g.x || 1) <= (gaps[m].x || 1) ? i : m), 0); o.gaps = gaps.filter((_, i) => i !== plain); } // (a plain one goes: a score gap stays)
  if (o.gear != null && o.gear >= SQUARE_RINGS) delete o.gear;
  const gA = (Array.isArray(o.gaps) ? o.gaps : []).map((g) => g.a), far = (a) => gA.every((b) => Math.abs((((a - b) % 360) + 540) % 360 - 180) > 28);
  const moved = cut.flatMap((r) => (Array.isArray(r.thorns) ? r.thorns : [])).filter((t) => far(t.a)).slice(0, 1).map((t) => ({ ...t, n: Math.min(t.n || 1, 2) })); // (one, at most two spikes: Square Icefall with both of its triple clusters moved in was lost on Medium)
  if (moved.length && Array.isArray(o.thorns ?? [])) o.thorns = [...(o.thorns || []), ...moved];
  if (L.orbs) L.orbs = L.orbs.filter((q) => (q.ch ?? 0) < SQUARE_RINGS);
  L.squareCut = cut.length;
}
// a dealt trail level: a vault of the road, emptied of its villains (mixLevel), then the trail's own parts
// spec: { base (road level id), name, shape, creep: [ring, opts], cast, eggs, target, time, drop: [keys], set: {..} }
export function dealTrail(spec, id) {
  const base = LEVELS.find((l) => l.id === spec.base);
  const L = mixLevel(base, { rule: spec.rule || '', cast: spec.cast || [], mods: spec.mods || [], name: spec.name, id, keep: !!spec.keep });
  for (const k of spec.drop || []) delete L[k];
  delete L.bonus; delete L.world;
  if (spec.shape) { L.shape = spec.shape; delete L.portals; } // (a shaped vault's rings stand at other radii: a portal's mouths would not)
  if (L.shape === 'square') squareFour(L);
  for (const c of spec.creep || []) addCreep(L, c[0], c[1]);
  if (spec.eggs) L.eggs = spec.eggs;
  if (spec.target) L.target = spec.target;
  if (spec.time) L.time = spec.time;
  Object.assign(L, spec.set || {});
  if (L.squareCut && SQUARE_TIME[L.name]) L.time = SQUARE_TIME[L.name];
  if (spec.addOrbs) L.orbs = [...(L.orbs || []), ...spec.addOrbs]; // 2026-12-13 a power put into the vault (the early laser cannon)
  L.trail = { ...spec.at };
  return L;
}

// ---- the plan: world (0-based) -> its four trail levels (specs dealTrail builds), its name and prize egg
const strip = ({ pick, proof, forge: f, ...s }) => s; // (a forged stop's record: the spec is what is dealt)
// THE FARM'S SUNFLOWER TRAIL: all nine stops, in their old order (2026-12-12 22:36, mykee on the card: "Keep all, uneven
// worlds"; 22:38: "let them try ... if they are not able to do it after 2 to 3 times, you can reduce the difficulty":
// the Director's easing after fails, as on every level). A twist, then a guardian, by turns, Villain Brawl and Guard the
// Nest last. Vault ids: B5 / B6 are the Farm's 60-road levels 5 and 6 (the weasel boss and Midnight Raid) on this road.
const B5 = from60(5), B6 = from60(6);
const FARM = [
    // 2026-12-18 (mykee: "properly introduce one of the lasers in the first 10 levels"): Honeycomb carries the road's first
    // LASER BEAM, a gentle one (a long warning, a short shot, long rests, from the right) with two Mirror Shields to learn on
    { base: 4, name: 'Honeycomb', shape: 'hex', creep: [[1, { baby: 1, len: 20, v: 0.3, rest: 1.6, delay: 3 }]], target: 3, time: 50, set: { beam: { kind: 'laser', side: 1, warn: 1.6, fire: 0.8, rest: 1.0, every: 5.2, delay: 5 }, beamMirrors: 2 } }, // (the thorn on ring 2 left the planner one egg short on Medium; on ring 1 it wins all three in 33 s)
    { base: B5, name: 'Frost Guard', target: 3, time: 42, set: { rogue: [{ k: 'freeze' }], lend: 'freeze' } },
    // LUCKY RUN (mykee 03:19: "integrate bean stack lucky run into the farm star trail but ditch the ladder, but integrate the
    // levels and like I said make them harder"): its two twists as stops, each with a villain AND a moving thorn on top of the
    // run's own deal. Freeze Frame: time moves only while a ring is turned (the planner plays it with time always running: a
    // harder game than his, so its proof holds). Lights Out: the vault at night, the glow chick is the lantern.
    { base: B6, name: 'Freeze Frame', rule: 'freeze', cast: ['snake'], creep: [[2, { len: 24, v: 0.4, rest: 1.4, delay: 3 }]], eggs: 5, target: 4, time: 50 },
    // 2026-12-13 (mykee 07:55, yes to "the laser cannon around levels 8-10"): its orb in Boom Guard, Square Dance and Twin Guards
    { base: 4, name: 'Boom Guard', creep: [[2, { len: 24, v: 0.4, rest: 1.4, delay: 3 }]], target: 3, time: 36, set: { rogue: [{ k: 'bomb' }], lend: 'bomb' }, addOrbs: [{ type: 'laser', ch: 2, a: -40 }] },
    { base: B6, name: 'Square Dance', shape: 'square', cast: ['raccoon'], creep: [[2, { len: 26, v: 0.4, rest: 1.4, delay: 4 }]], eggs: 5, target: 4, time: 60, addOrbs: [{ type: 'laser', ch: 2, a: 120 }] },
    { base: B6, name: 'Twin Guards', cast: ['raccoon'], eggs: 5, target: 4, time: 55, set: { rogue: [{ k: 'tornado' }, { k: 'freeze' }], lend: 'tornado', nest: { w: 2.9, drop: 1.5 } }, addOrbs: [{ type: 'laser', ch: 2, a: 120 }] },
    { base: B5, name: 'Lights Out', rule: 'dark', cast: ['raccoon'], creep: [[2, { len: 24, v: 0.4, rest: 1.4, delay: 3 }]], target: 3, time: 58 }, // (all three; the plain planner is an egg short on Medium, the deeper one wins in 38 s)
    // VILLAIN BRAWL (mykee 03:25: "villain brawl could also be introduced into the farm trail itself"): the way out is sealed by
    // thorns, and thorns stop snakes here as everywhere (08:50: "the snakes doesn't follow the rules ... normally snakes enter
    // from the gaps right??"). The two snakes wait outside, each prowling at its own curtain. The doors open only to the
    // villains' powers: the Boom guardian's bomb (sim/rogue.js, brawl: lead an egg to the thorns and the blast tears them
    // down, and throws clear a snake waiting there), or a snake kept out until it is FURIOUS melts the thorns it prowls at
    // (08:56: "use the venomous power to let the snakes enter through vine spikes too"; sim.js furyBrawl). A door open for the
    // eggs is open for the snakes: which door first, for whom and when is the player's play. No chick in the
    // vault (a glow chick's flash would burn the thorns by itself); the loan is the Frost Chick.
    // 2026-12-14 (mykee 08:15: "there is no opening ... unless the snakes come and melt those rings ... provide an opportunity
    // for a fire up for the thorns to melt down"): a flame orb waits in the first channel, low on the left (deep: a burning egg must be brought out through two rings in its 6 s; the planner wins Hard 5/5 with it, 3/5 without): roll an egg into
    // it and the burning egg burns down the thorns it touches (6 s), a door of HIS own making, as open to the snakes as any.
    { base: B6, name: 'Villain Brawl', rule: 'brawl', drop: ['orbs'], eggs: 5, target: 3, time: 50, set: { rogue: [{ k: 'bomb', side: 1 }], lend: 'freeze', snake: [{ delay: 4, speed: 0.35, a: 20 }, { delay: 6.5, speed: 0.35, a: 160, brain: 'greedy' }] }, addOrbs: [{ type: 'fire_red', ch: 1, a: -60 }] }, // (three of five: a brawl costs eggs. Snakes 0.35 m/s, in at 4 and 6.5 s (twists.js: 0.4, 3, 4.5): the browser bot, a move at a time as a person plays, saves three of five on Medium with them, none at 0.4 or with the second in at 8 s, all five at 0.3 in at 5 and 8 s; a longer fury patience lost every egg. The guardian sits on the right shoulder, the left one is by the gap a snake comes in through)
    // GUARD THE NEST (mykee 2026-12-02 17:44: "a simple tower defense ... villains could snatch away eggs from us"; 03:25 today:
    // "build a proper guard the nest. Don't make it too easy, and don't make it a slop"): the finale. The three guardians he
    // beat ride rings 1 to 3 as HIS towers (sim/guard.js); snakes raid the nest in three waves; no basket, no clock.
    // Wave 1 teaches (one slow sneak), wave 2 is two plain snakes from opposite sides 5 s apart, wave 3 the boss (a bruiser
    // with 7 hearts), two sneaks and a plain snake from four sides within 2 s of each other, fast. Three things make him play
    // rather than watch: the chicks sit OFF the raiders' one natural way in (with no ring turned they take few hearts; he must
    // bring them, and opening a door for a chick is the trade); the boss and the sneaks come at once from all round, more
    // than three resting chicks can meet; and these raiders lose patience sooner than the table's (0.8 x DYN.snake.fury:
    // sim/fury.js), so a gap held away from one buys a few seconds, not the wave. (The lead's stage A2 retune, 2026-12-04: at
    // most 4 raiders a wave, 9 in all; left alone it is lost in every mode with an egg taken in every wave on Medium and Hard;
    // the planner keeps 5 / 5 / 3 on Easy / Medium / Hard in 108 / 98 / 83 s, most hearts EARNED (the chick's ring turned
    // within 3 s of its throw); the browser bot, a move at a time as a person plays, keeps 4 on Medium and 5 on Easy, about
    // 16 ring turns a minute in waves 2 and 3. See tools/prove-trail.mjs 709.) Every raider comes in above the ground (the
    // lead, 2026-12-04: "raiders rise out of the ground"; sim/powers2.js GROUND_ARC, 40 deg either side of straight down).
    // 2026-12-14 (mykee 09:17: "a timer for each wave ... wave 1 starts in 3 to 1 ... when the timer closes, the villains go
    // away and the next wave starts"): each wave has its clock (waveT s, x1.4 on Easy: sim/guard.js); its raiders still in
    // play leave when it runs out
    { base: B6, name: 'Guard the Nest', rule: 'guard', drop: ['orbs', 'time'], eggs: 5, target: 3, set: {
      waveT: [30, 35, 45],
      dyn: { snake: { fury: { sneak: 3.6, hunter: 5.4, greedy: 6.6, bruiser: 7.8 } } }, // (2026-12-14: 0.75 x the 12-04 values: with the sealed nest and the wave clocks a raid left alone must still be lost, Easy too)
      rogue: [{ k: 'freeze', ours: true, ring: 1, a: -30 }, { k: 'bomb', ours: true, ring: 2, a: -135 }, { k: 'tornado', ours: true, ring: 3, a: -30 }],
      waves: [
        [{ delay: 2, speed: 0.3, a: 30, size: 0.8, kind: 'fast', brain: 'sneak' }],
        [{ delay: 2, speed: 0.55, a: -115, brain: 'hunter' }, { delay: 7, speed: 0.55, a: 65, brain: 'greedy' }],
        [{ delay: 1, speed: 1.2, a: -35, size: 1.35, kind: 'constrictor', brain: 'bruiser', hp: 7 }, { delay: 1, speed: 0.85, a: -90, size: 0.8, kind: 'fast', brain: 'sneak' }, { delay: 3, speed: 0.85, a: 25, brain: 'greedy' }, { delay: 2.5, speed: 0.85, a: 105, size: 0.8, kind: 'fast', brain: 'sneak' }],
      ] } },
];
// THE WILD WOODS' TOADSTOOL TRAIL (2026-12-08: ten forged stops): all ten, in their old order. Stop 2 carries the forest's
// LEAF BEAM (sim/beam.js; proven with it: tools/prove-trail.mjs)
const W1 = FORGED[1] || [];
const WOODS = W1.map((q) => strip(q));
if (WOODS[1]) WOODS[1] = { ...WOODS[1], name: 'Leafbeam Square', set: { ...WOODS[1].set, beam: { kind: 'leaf', side: -1, warn: 1.2, fire: 1.0, rest: 0.6, every: 3.6 }, beamMirrors: 1 } };
// the forged worlds: their proven four, else (a world the forge has not finished: development only, tools/test-forge.mjs
// fails it) the freshest candidates
const forgedOf = (w) => ((FORGED[w] || []).length >= trailN(w) ? FORGED[w].slice(0, trailN(w)).map(strip) : forge(w, { n: trailN(w) }).map((alts) => strip(alts[0])));
const NAMES = ['Sunflower Trail', 'Toadstool Trail', 'Snowdrift Trail', 'Geode Trail', 'Cinder Trail', 'Thunder Trail', 'Cog Trail', 'Kelp Trail', 'Cypress Trail', 'Circuit Trail'];
const SKIN = { 0: 'sunflower', 1: 'toadstool' };
export const PLAN = Array.from({ length: WORLD_N }, (_, w) => ({ w, name: NAMES[w], skin: SKIN[w] || null, levels: w === 0 ? FARM : w === 1 ? WOODS : forgedOf(w) }));
// the dealt trail levels: world w's k-th is the road level trailId(w, k), in world w + 1
export const TRAILS = PLAN.map((T) => ({ ...T, levels: T.levels.map((s, k) => ({ ...dealTrail({ ...s, at: { w: T.w, k } }, trailId(T.w, k)), world: T.w + 1 })) }));
export const trailOf = (w) => TRAILS.find((T) => T.w === w) || null;
export const trailLevel = (w, k) => { const T = trailOf(w); return (T && T.levels[k]) || null; };
export const trailById = (id) => { for (const T of TRAILS) for (let k = 0; k < T.levels.length; k++) if (T.levels[k].id === id) return { T, k, w: T.w }; return null; };
// ---- the prize: the trail's egg (economy SKINS with trail: w) with the first win of the world's 4th trail level -> skin or null
export const trailPrize = (id) => { const t = trailById(id); return t && t.k === trailN(t.w) - 1 && t.T.skin ? t.T.skin : null; };
