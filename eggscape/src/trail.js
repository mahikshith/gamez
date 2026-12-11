// STAR TRAILS (0.8.23, mykee 2026-12-03 19:33: "diverging map pathways with proper design elements ... only if the user
// fulfil all the levels with 3 stars, they would unlock the piece of a map ... exclusive skins only for those maps ...
// polygon rings ... moving thorns in more levels ... dynamically build things with different set of combinations").
// A world's trail is a branch off its road onto its own piece of the map: a star gate (three stars on every level of the
// world: stars only, never coins, purchases or ads), a few tougher levels DEALT by the twist mixer (a vault of the world,
// new ring shapes, a moving thorn, a villain already met there) and a mystery chest at its end with an egg found nowhere
// else. The road never needs it. Pure: no DOM. main.js runs it, render/maptrail.js draws it, tools/test-trail.mjs holds
// it to its rules, tools/prove-trail.mjs proves its levels with the planner in every mode.
import { LEVELS } from './data/levels.js';
import { mixLevel } from './data/twists.js';
import { FAUCETS } from './engine/mint.js';
import { RUN_POWERS } from './run.js';
import { FORGED } from './data/forged.js';

const PER = 6; // levels a world (road.js PER_ENV)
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
  const L = mixLevel(base, { rule: spec.rule || '', cast: spec.cast || [], mods: spec.mods || [], name: spec.name, id });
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

// ---- the plan: world (0-based) -> its trail. at: the road stop (0-based in the world) the branch leaves at.
// THE FARM'S (0.8.23, mykee 2026-12-04: "super hard with villains ... super chicks as the guardian villains"): vaults he
// knows, each with a new hurdle, and three stops held by ROGUE CHICKS (sim/rogue.js); a guardian's stop lends him the
// same chick (lend), so it is chick against its rogue cousin. Clocks: about 1.5 times the planner's own time.
const PLAN = [
  // 2026-12-10 (mykee 16:16, his pick 16:23): it leaves the road at level 4 (stones 4-1, 4-2 ...), not level 2: too soon
  // the Farm's road, nine stops when Guard the Nest stands at its end: a twist, then a guardian, by turns, and never two
  // neighbours on the same vault in the same shape
  { w: 0, at: 3, name: 'Sunflower Trail', skin: 'sunflower', coins: 150, levels: [
    { base: 4, name: 'Honeycomb', shape: 'hex', creep: [[1, { baby: 1, len: 20, v: 0.3, rest: 1.6, delay: 3 }]], target: 3, time: 45 }, // (the thorn on ring 2 left the planner one egg short on Medium; on ring 1 it wins all three in 33 s)
    { base: 5, name: 'Frost Guard', target: 3, time: 42, set: { rogue: [{ k: 'freeze' }], lend: 'freeze' } },
    // LUCKY RUN (mykee 03:19: "integrate bean stack lucky run into the farm star trail but ditch the ladder, but integrate the
    // levels and like I said make them harder"): its two twists as stops, each with a villain AND a moving thorn on top of the
    // run's own deal. Freeze Frame: time moves only while a ring is turned (the planner plays it with time always running: a
    // harder game than his, so its proof holds). Lights Out: the vault at night, the glow chick is the lantern.
    { base: 6, name: 'Freeze Frame', rule: 'freeze', cast: ['snake'], creep: [[2, { len: 24, v: 0.4, rest: 1.4, delay: 3 }]], eggs: 5, target: 4, time: 50 },
    { base: 4, name: 'Boom Guard', creep: [[2, { len: 24, v: 0.4, rest: 1.4, delay: 3 }]], target: 3, time: 36, set: { rogue: [{ k: 'bomb' }], lend: 'bomb' } },
    { base: 6, name: 'Square Dance', shape: 'square', cast: ['raccoon'], creep: [[2, { len: 26, v: 0.4, rest: 1.4, delay: 4 }]], eggs: 5, target: 4, time: 60 },
    { base: 6, name: 'Twin Guards', cast: ['raccoon'], eggs: 5, target: 4, time: 55, set: { rogue: [{ k: 'tornado' }, { k: 'freeze' }], lend: 'tornado' } },
    { base: 5, name: 'Lights Out', rule: 'dark', cast: ['raccoon'], creep: [[2, { len: 24, v: 0.4, rest: 1.4, delay: 3 }]], target: 3, time: 58 }, // (all three; the plain planner is an egg short on Medium, the deeper one wins in 38 s)
    // VILLAIN BRAWL (mykee 03:25: "villain brawl could also be introduced into the farm trail itself"): the way out is sealed by
    // thorns, and thorns stop snakes here as everywhere (08:50: "the snakes doesn't follow the rules ... normally snakes enter
    // from the gaps right??"). The two snakes wait outside, each prowling at its own curtain. The doors open only to the
    // villains' powers: the Boom guardian's bomb (sim/rogue.js, brawl: lead an egg to the thorns and the blast tears them
    // down, and throws clear a snake waiting there), or a snake kept out until it is FURIOUS melts the thorns it prowls at
    // (08:56: "use the venomous power to let the snakes enter through vine spikes too"; sim.js furyBrawl). A door open for the
    // eggs is open for the snakes: which door first, for whom and when is the player's play. No chick and no fire in the
    // vault (a glow chick's flash would burn the thorns by itself); the loan is the Frost Chick.
    { base: 6, name: 'Villain Brawl', rule: 'brawl', drop: ['orbs'], eggs: 5, target: 3, time: 50, set: { rogue: [{ k: 'bomb', side: 1 }], lend: 'freeze', snake: [{ delay: 4, speed: 0.35, a: 20 }, { delay: 6.5, speed: 0.35, a: 160, brain: 'greedy' }] } }, // (three of five: a brawl costs eggs. Snakes 0.35 m/s, in at 4 and 6.5 s (twists.js: 0.4, 3, 4.5): the browser bot, a move at a time as a person plays, saves three of five on Medium with them, none at 0.4 or with the second in at 8 s, all five at 0.3 in at 5 and 8 s; a longer fury patience lost every egg. The guardian sits on the right shoulder, the left one is by the gap a snake comes in through)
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
    { base: 6, name: 'Guard the Nest', rule: 'guard', drop: ['orbs', 'time'], eggs: 5, target: 3, set: {
      dyn: { snake: { fury: { sneak: 4.8, hunter: 7.2, greedy: 8.8, bruiser: 10.4 } } },
      rogue: [{ k: 'freeze', ours: true, ring: 1, a: -30 }, { k: 'bomb', ours: true, ring: 2, a: -135 }, { k: 'tornado', ours: true, ring: 3, a: -30 }],
      waves: [
        [{ delay: 2, speed: 0.3, a: 30, size: 0.8, kind: 'fast', brain: 'sneak' }],
        [{ delay: 2, speed: 0.55, a: -115, brain: 'hunter' }, { delay: 7, speed: 0.55, a: 65, brain: 'greedy' }],
        [{ delay: 1, speed: 0.8, a: -35, size: 1.35, kind: 'constrictor', brain: 'bruiser', hp: 7 }, { delay: 1, speed: 0.85, a: -90, size: 0.8, kind: 'fast', brain: 'sneak' }, { delay: 3, speed: 0.85, a: 25, brain: 'greedy' }, { delay: 2.5, speed: 0.85, a: 105, size: 0.8, kind: 'fast', brain: 'sneak' }],
      ] } },
  ] },
  // THE WILD WOODS' TOADSTOOL TRAIL (2026-12-08, mykee 18:30/18:52: a level generator, "10 dynamic levels first ... put
  // them in the whole map as a separate kind of a branch"): every stop is FORGED (src/forge.js recipes, proven by
  // tools/forge.mjs on Easy, Medium and Hard into src/data/forged.js). Its gate, puzzle and chest work as the Farm's; it
  // pays the Mint's smaller forged row; its chest's egg is found nowhere else.
  { w: 1, at: 2, name: 'Toadstool Trail', skin: 'toadstool', coins: FAUCETS.forged.chest, pay: 'forged', forged: true, levels: (FORGED[1] || []).map(({ pick, proof, forge, ...s }) => s) },
];
// the Mint row a trail's stops pay: the hand-made trails the sideQuest row, a forged branch its own smaller one
const payOf = (w) => FAUCETS[(trailOf(w) || {}).pay || 'sideQuest'] || FAUCETS.sideQuest;
export const TRAIL_ID0 = 700; // a trail level's id: 700 + world * 10 + its place (1-based); never a road id (1..60), a twist (900+) or the Daily
export const TRAILS = PLAN.map((T) => ({ ...T, i: T.w * PER + T.at, need: PER * 3, levels: T.levels.map((s, k) => dealTrail({ ...s, at: { w: T.w, k } }, TRAIL_ID0 + T.w * 10 + k + 1)) }));
export const trailOf = (w) => TRAILS.find((T) => T.w === w) || null;
export const trailLevel = (w, k) => { const T = trailOf(w); return (T && T.levels[k]) || null; };
export const trailById = (id) => { for (const T of TRAILS) for (let k = 0; k < T.levels.length; k++) if (T.levels[k].id === id) return { T, k, w: T.w }; return null; };
export const TRAIL_MAX = TRAILS.reduce((a, T) => a + T.levels.length * 3, 0); // the most stars the trails hold

// ---- the gate: three stars on every road level of the world. Stars only.
const best = (save, id) => Math.max(0, ...['', 'e', 'h'].map((m) => (save && save.stars && save.stars[m + id]) || 0));
// each road level of world w with its best stars: [{ id, stars }]
export const trailRows = (save, w) => Array.from({ length: PER }, (_, k) => { const id = w * PER + k + 1; return { id, stars: Math.min(3, best(save, id)) }; });
export const trailHave = (save, w) => trailRows(save, w).reduce((a, r) => a + r.stars, 0);
// 2026-12-09 18:34 (mykee: "the 3-star streaks can be impossible for beginners ... special levels should unlock after
// reaching a certain point anyway"): TWO KEYS. The star key as before (three stars on every level of the world: the
// quick way), or the ROAD KEY: winning the next world's KEY_STEP-th level opens it anyway (a beginner reaches it about
// two levels after leaving the world). The pieces then fill by themselves and the lock opens with its celebration.
export const KEY_STEP = 2;
export const trailKeyId = (w) => (w + 1) * PER + KEY_STEP; // the road level whose win opens world w's trail
export const trailKeyed = (save, w) => best(save, trailKeyId(w)) > 0;
export const trailOpen = (save, w, all = false) => { const T = trailOf(w); return !!T && (all || trailHave(save, w) >= T.need || trailKeyed(save, w)); };

// ---- the gate's lock is a PUZZLE (mykee 2026-12-04 03:25: "if the user do that continuously for 3 levels, maybe we could
// present a part of a puzzle that would unlock the farm trails ... we should show the hidden piece in a off color ... half
// filled ... once the user complete the rest, it should go to the full fill ... kind of a celebration, and the hidden lock
// unlocks ... you set up the rules"). MY RULES: a world's lock is two pieces, one for its first three levels and one for
// its last three. A piece is WHOLE when each of its three levels has three stars (a run of three 3-star levels); until
// then it is off colour and filled as far as its stars go (stars had of nine). Both whole: the lock opens. This is the
// gate's old rule told as a picture (trailOpen is every piece whole): stars only, as before.
export const PIECES = 2, PIECE_LV = PER / PIECES, PIECE_NEED = PIECE_LV * 3;
// world w's pieces: [{ p, rows: [{ id, stars }], stars, need, fill (0..1), whole, played (each of its levels won once) }]
export const trailPieces = (save, w) => { const R = trailRows(save, w), keyed = trailKeyed(save, w); return Array.from({ length: PIECES }, (_, p) => { const rows = R.slice(p * PIECE_LV, (p + 1) * PIECE_LV), stars = keyed ? PIECE_NEED : rows.reduce((a, r) => a + r.stars, 0); return { p, rows, stars, need: PIECE_NEED, fill: stars / PIECE_NEED, whole: stars >= PIECE_NEED, keyed, played: rows.every((r) => r.stars > 0) }; }); };
// the piece a road level feeds: { w, p } (null: its world has no trail)
export const pieceOf = (id) => { const i = id - 1, w = Math.floor(i / PER); return trailOf(w) && i >= 0 ? { w, p: Math.floor((i % PER) / PIECE_LV) } : null; };

// ---- what is kept: save.trail = { stars: { 'w:k': n }, paid: { 'w:k': 1 }, chest: { w: 1 }, seen: { w: 1 },
//      fed: { 'w:p': stars the map has shown going into the piece }, dealt: { 'w:p': 1 (its three levels are won: the piece
//      was presented) }, unl: { w: 1 (the lock was seen opening) }, ask: { w: 1 (a ghost finger points at the puzzle) },
//      told: { w: n (taps on the shut gate that explained it) }, pick: { 'w:k': the booster id taken for stop k } }
const key = (w, k) => w + ':' + k;
const put = (save, part, k, v) => { save.trail = { ...(save.trail || {}), [part]: { ...((save.trail && save.trail[part]) || {}), [k]: v } }; };
const kept = (save, part, k) => (save && save.trail && save.trail[part] && save.trail[part][k]) || 0;
export const pieceFed = (save, w, p) => Math.max(0, Math.min(PIECE_NEED, Math.floor(+kept(save, 'fed', key(w, p)) || 0)));
export const pieceDealt = (save, w, p) => !!kept(save, 'dealt', key(w, p));
export const lockSeenOpen = (save, w) => !!kept(save, 'unl', w);
// what the map shows next of world w's puzzle, one thing at a time, or null:
//   { kind: 'feed', p, from, to }   stars go into a piece (it stays off colour)
//   { kind: 'deal', p, from, to }   the same, and its three levels are all won now, some under three stars: the piece is
//                                   PRESENTED, off colour and part filled, and a finger asks for a tap
//   { kind: 'whole', p, from, to }  the piece's last star: it turns to its full colour, a celebration
//   { kind: 'open' }                every piece whole and shown so: the lock opens
export function pieceNews(save, w) {
  if (!trailOf(w)) return null;
  const P = trailPieces(save, w);
  for (const q of P) {
    const from = pieceFed(save, w, q.p);
    if (q.stars > from) return { kind: q.whole ? 'whole' : q.played && !pieceDealt(save, w, q.p) ? 'deal' : 'feed', p: q.p, from, to: q.stars };
    if (q.played && !q.whole && !pieceDealt(save, w, q.p)) return { kind: 'deal', p: q.p, from, to: q.stars };
  }
  return P.every((q) => q.whole) && !lockSeenOpen(save, w) ? { kind: 'open' } : null;
}
// file what pieceNews told (the map has shown it, or shows it now). A piece presented short of whole asks for a tap
export function pieceFile(save, w, news) {
  if (!news) return;
  if (news.kind === 'open') { put(save, 'unl', w, 1); put(save, 'ask', w, 0); return; }
  put(save, 'fed', key(w, news.p), news.to);
  if (news.kind !== 'feed') put(save, 'dealt', key(w, news.p), 1);
  if (news.kind === 'deal' && kept(save, 'told', w) < TOLD_MAX) put(save, 'ask', w, 1);
}
// the ghost finger on the puzzle: after a piece was presented short of whole, until the gate is tapped; the gate explains
// itself at every tap, the finger asks twice in all
const TOLD_MAX = 2;
export const pieceAsk = (save, w) => !!kept(save, 'ask', w) && !trailOpen(save, w);
export function pieceTold(save, w) { put(save, 'told', w, kept(save, 'told', w) + 1); put(save, 'ask', w, 0); }
export const trailStars = (save, w, k) => Math.max(0, Math.min(3, Math.floor(+((save && save.trail && save.trail.stars && save.trail.stars[key(w, k)]) || 0))));
export const trailTotal = (save) => TRAILS.reduce((a, T) => a + T.levels.reduce((b, _, k) => b + trailStars(save, T.w, k), 0), 0); // they count in the map's star total
// the stop to play next on world w's trail: the first not won yet; all won: -1
export const trailNext = (save, w) => { const T = trailOf(w); if (!T) return -1; for (let k = 0; k < T.levels.length; k++) if (!trailStars(save, w, k)) return k; return -1; };
// a stop may be played once the gate is open and every stop before it is won
export const trailPlayable = (save, w, k, all = false) => trailOpen(save, w, all) && (all || k === 0 || trailStars(save, w, k - 1) > 0);
export const trailWon = (save, w) => { const T = trailOf(w); return !!T && T.levels.every((_, k) => trailStars(save, w, k) > 0); };
export const trailChestOpened = (save, w) => !!(save && save.trail && save.trail.chest && save.trail.chest[w]);
export const trailChestReady = (save, w) => trailWon(save, w) && !trailChestOpened(save, w);
// 2026-12-11 (mykee on 0.8.30: "the current level that the user needs to play is 4-3 ... Where is the hen?"): the trail his
// last level was on (a road level played clears it): the map's hen waits there, at its next stop. -> its world, or -1
export const trailLast = (save) => { const v = kept(save, 'last', 'w'); return v > 0 ? v - 1 : -1; };
export function trailMarkLast(save, w) { if (trailLast(save) === w) return false; put(save, 'last', 'w', w >= 0 ? w + 1 : 0); return true; }
export const trailSeen = (save, w) => !!(save && save.trail && save.trail.seen && save.trail.seen[w]);
export function trailMarkSeen(save, w) { put(save, 'seen', w, 1); }
// file a win: the best stars are kept; its first win pays the side quest's first-win coins, later wins its replay coins
// (the Mint's sideQuest row: a tougher level off the road). -> { coins, fresh, stars, prev }
export function trailWin(save, w, k, stars) {
  const prev = trailStars(save, w, k), fresh = !(save.trail && save.trail.paid && save.trail.paid[key(w, k)]), F = payOf(w);
  if (stars > prev) put(save, 'stars', key(w, k), stars);
  put(save, 'paid', key(w, k), 1);
  return { coins: fresh ? F.first : F.replay, fresh, stars, prev };
}
// stop k's first win has been paid: a win of it now is a replay (main.js counts it in the day's FAUCETS.replay.perDay)
export const trailPaid = (save, w, k) => !!(save && save.trail && save.trail.paid && save.trail.paid[key(w, k)]);
// what a win of stop k would pay now (trailWin's coins, nothing filed)
export const trailPay = (save, w, k) => (trailPaid(save, w, k) ? payOf(w).replay : payOf(w).first);
// ---- THE LUCKY RUN ON THE TRAIL (mykee 2026-12-04 03:19: "integrate bean stack lucky run into the farm star trail but
// ditch the ladder, but integrate the levels and like I said make them harder"). What the run was (src/run.js: dealt
// twist vaults in a row, ONE of three powers after each win, a chest that grows) lives on the trail's road now:
//   deals   stops of the trail are twist deals (PLAN: rule 'dark', 'freeze', 'brawl'), each with a villain on top
//   powers  the FIRST win of a stop offers three start boosters for the stop after it. He takes one: it is LENT (free,
//           never from his own stack) on that next stop, try after try, until that stop is won. The three are the
//           stop's own (seeded by its place): the same on every phone, never the same three twice in a row.
//   chest   the chest at the trail's end grows with every stop won (trailChestNow): T.coins is the whole of it.
// No ladder page, no one-loss rule (a trail's stop may be tried again), nothing here reads coins, purchases or ads.
export const TRAIL_PICKS = 3;
const rng = (seed) => { let a = (seed >>> 0) || 1; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
// the three powers offered for stop k of world w (k >= 1)
export function trailOffer(w, k) {
  const pool = (n) => { const R = rng(0x51ed27 + w * 977 + n * 131), bag = RUN_POWERS.slice(), out = []; while (out.length < TRAIL_PICKS && bag.length) out.push(bag.splice(Math.floor(R() * bag.length), 1)[0]); return out; };
  const prev = k > 1 ? pool(k - 1) : [], out = pool(k);
  if (prev.length && out.every((id) => prev.includes(id))) { const other = RUN_POWERS.find((id) => !out.includes(id)); if (other) out[0] = other; } // (never the same three as the stop before)
  return out;
}
export const trailPower = (save, w, k) => { const id = kept(save, 'pick', key(w, k)); return RUN_POWERS.includes(id) ? id : null; }; // the power he took for stop k
// the pick that waits: the stop to play next, when the one before it is won and nothing was taken for it yet -> { k, offer } or null
export function trailOfferDue(save, w, all = false) {
  const k = trailNext(save, w);
  return k >= 1 && trailOpen(save, w, all) && trailStars(save, w, k - 1) > 0 && !trailPower(save, w, k) ? { k, offer: trailOffer(w, k) } : null;
}
export function trailPick(save, w, k, id) { const D = trailOfferDue(save, w, true); if (!D || D.k !== k || !D.offer.includes(id)) return false; put(save, 'pick', key(w, k), id); return true; }
// what stop k is played with: the power taken for it, until the stop is won -> id or null
export const trailLent = (save, w, k) => (trailStars(save, w, k) > 0 ? null : trailPower(save, w, k));
// the chest's coins as it stands: it grows a step with every stop won, later steps the bigger ones; all won: T.coins
export function trailChestNow(save, w) {
  const T = trailOf(w); if (!T) return 0;
  const n = T.levels.length, won = T.levels.reduce((a, _, k) => a + (trailStars(save, w, k) > 0 ? 1 : 0), 0);
  return won >= n ? T.coins : won ? Math.max(10, Math.round((T.coins * Math.pow(won / n, 1.5)) / 5) * 5) : 0; // (later stops add the bigger steps)
}
// open the chest at the trail's end (once): -> { skin, coins } or null
export function trailChest(save, w) {
  const T = trailOf(w);
  if (!T || !trailChestReady(save, w)) return null;
  put(save, 'chest', w, 1);
  return { skin: T.skin, coins: T.coins };
}
