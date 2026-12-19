// Eggscape simulation: planck.js (Box2D) world, rules, events. No DOM here so it runs in node for tests.
import { World, Vec2, Polygon, Circle, Box, RopeJoint } from 'planck';
import { EGG_H, EGG_W, RING_TH, TAU, eggHull, solidArcs, wrap, clamp, rng } from './geom.js';
import { v31Init, v31Step, v31State, v31Load, v31Contact, frostOrb, animalsHit } from './boss.js'; // bosses (v3.1)
import { CHICK_FALL, CHICK_DRAG, chickMethods, CHICK_KEYS } from './chicks.js'; // v3.2 chick kinds
import { guardMethods } from './guard.js'; // 0.8.23 Guard the Nest
import { salMethods, VOLC } from './salamander.js'; // v3.2 lava salamander; 0.8.19 (aggroB) the volcano's bombs
import { frogMethods } from './frog.js'; // v3.3 frog
import { allyMethods } from './allies.js'; // v3.4 farm allies (rooster, goose)
import { seaMethods } from './sea.js'; // v3.3 octopus and fish schools
import { p2Methods, P2_TYPES, P2_KEYS } from './powers2.js'; // v3.4 powers and combos
import { warpMethods } from './warp.js'; // v3.4 warp gate
import { thiefMethods } from './thieves.js';
import { banditMethods } from './bandit.js'; // 0.8.17 bandit: the raccoon boss of L6
import { menaceMethods } from './menace.js'; // 0.8.19 the menace engine: heat, attack tokens, the breather, ring reactions
import { kitMethods } from './kits.js'; // 0.8.18 kits: mama raccoon and her kits
import { reefMethods } from './reef.js'; // world 8: hermit crab, pufferfish, jellyfish
import { urchinMethods } from './urchin.js'; // 0.8.17 urchin: Spike the sea urchin (level 46)
import { kcMethods } from './kingcrab.js'; // world 8 boss: the King Crab // v3.6 the egg thieves: weasel, rats, their bosses
import { cwMethods } from './clockwork.js'; // v4 the clockwork cast: spider, wind-up beetle, spring jack
import { owlMethods } from './owl.js'; // v4 the Clockwork Owl boss
import { bayouMethods } from './bayou.js'; // v3.7 Gator Bayou: alligator, snapping turtle, mosquito swarm, Grandpa Gator
import { stkMethods } from './strike.js'; // Chick Strike powers
import { perkMethods, PERK } from './perks.js'; // 0.8.10 egg skin powers
import { pipMethods } from './pip.js'; // 0.8.17 pip: Pip the penguin (level 16)
import { cocoMethods } from './coco.js'; // 0.8.17 coco: Coco the monkey (level 10)
import { rogueMethods } from './rogue.js'; // 0.8.23 rogue chicks: a star trail's guardians
import { furyMethods, FURY } from './fury.js';
import { beamMethods } from './beam.js'; // 2026-12-12 DRAFT the Sweeper beam // 2026-12-04 FURY: a snake shut out melts its way in
import { creepMethods } from './creeper.js'; // 0.8.18 the moving thorn: one of the ring's own thorns, sliding in a groove
import { reachMethods } from './henreach.js'; // the hen runs the basket under an egg (nest.reach)
import { profileOf, shapeRadius, shapeArcs, segCount, segQuad, ringPt, ringSpd, ringRhoW, ringReach, rockOf, rockStep, chAtPt } from './shapes.js'; // v3.3 M10 vault shapes
import { WORLD_N, hardOf } from '../road.js'; // 0.8.17: sixty levels, six a world

export const DT = 1 / 120;
export const REWIND_S = 12; // the fail card's Rewind goes back this many seconds (0.8.14: 5 s gave too little time to react)
const FAST_RIM = 9.6; // m/s at a ring's wall: above this (ring speed past 350%) the physics takes half steps

// Impact thresholds: approach speed along the contact normal (m/s).
// Both are quoted at 10 m/s^2 and scale with sqrt(g / 10) (Sim.vs), so the fall HEIGHT that cracks stays the same at any gravity.
export const GRAVITY = 15; // m/s^2, dry levels (underwater keeps 10 x WATER.buoy)
export const CRACK_V = 6.0; // ~1.6 m of free fall: a one-ring drop is safe, a bigger fall onto bare ring cracks
export const MULT_CAP = 30;
export const SHATTER_V = 8.5;
// ---------- physics feel (v4.1)
export const EGG_SPIN_DAMP = 1.0; // egg angular damping (1/s)
export const EGG_BOUNCE = { wood: 0.21, stone: 0.21 }; // egg restitution on a bare ring floor, by ring material; others keep the egg's own 0.12
const PAD_BOUNCE = 0.02; // sponge and honey: dead
// A ring that turns into an egg (a gap edge, a wall) is a shove, not a fall: only this share of the ring's own
// surface speed counts toward the egg's impact speed (bump / crack). The egg's own speed always counts in full.
export const RING_PUSH = 0.35;
export const SPIN_HIT = 0.25; // same for the egg's own spin: the part of the closing speed that is only its shell turning
export const BUMP_CD = 0.08; // s: one bump event per egg per this long, unless the new hit is 1.5x harder
// Thorn grace (Medium / Hard): a slow touch on a thorn's flank is a near miss ('graze' event + a shove); the tip (the egg's
// centre within acos(GRAZE.tip) of the thorn's axis, over the point), a
// closing speed over GRAZE.v, or a second touch within GRAZE.cd still break. off: every touch breaks (the old rule).
export const GRAZE = { off: false, v: 0.6, tip: 0.7, cd: 1.0, hold: 0.3, shove: 1.3 };
// Gap nudge: a slow egg whose centre is over an open gap it can pass (two eggs arching in the hole) is eased
// through: acc m/s^2 outward, centre m/s^2 toward the gap's middle. 0 = off.
export const GAP_NUDGE = { acc: 4, centre: 3, slow: 0.6 };
const EGG_EGG = 2.0; // egg vs egg: use closing speed (reduced mass = m/2)
const NEST_SOFT = 2.3; // nest multiplies thresholds
const PAD_SOFT = 0.5; // sponge pads halve the impact
const CRACK_COOLDOWN = 0.3;

export const MATERIALS = {
  wood: { fr: 0.75, re: 0.08, burn: true },
  stone: { fr: 0.85, re: 0.04, slow: 0.7 },
  ice: { fr: 0.0, re: 0.05 },
  mushroom: { fr: 0.6, re: 0.8 },
  glass: { fr: 0.45, re: 0.12, hp: 3 },
  metal: { fr: 0.55, re: 0.12 },
  coral: { fr: 0.9, re: 0.08 },
  vine: { fr: 0.95, re: 0.0, burn: true }, // v2: no 'carry up' stickiness (F23)
  cloud: { fr: 0.6, re: 0.4 },
  obsidian: { fr: 0.65, re: 0.06 },
  bone: { fr: 0.6, re: 0.1 },
  gold: { fr: 0.6, re: 0.1 },
};

export const GUARD_BOWL = { from: -200, to: 20 }; // Guard the Nest's bowl in the middle, degrees (0 = right, -90 = straight down): up past both shoulders
const CAT = { RING: 1, EGG: 2, DEBRIS: 4, NEST: 8, GROUND: 16, ITEM: 32, BOMB: 64, ROCK: 128, FROG: 256, BAYOU: 512 };
const MASK = {
  RING: CAT.EGG | CAT.DEBRIS | CAT.BOMB | CAT.ROCK,
  EGG: CAT.RING | CAT.EGG | CAT.NEST | CAT.GROUND | CAT.ITEM | CAT.BOMB | CAT.ROCK | CAT.FROG | CAT.BAYOU,
  DEBRIS: CAT.RING | CAT.GROUND | CAT.NEST,
  NEST: CAT.EGG | CAT.DEBRIS | CAT.BOMB | CAT.ROCK,
  GROUND: CAT.EGG | CAT.DEBRIS | CAT.BOMB | CAT.ROCK,
  ITEM: CAT.EGG,
  BOMB: CAT.RING | CAT.EGG | CAT.NEST | CAT.GROUND | CAT.ROCK | CAT.BOMB,
  ROCK: CAT.RING | CAT.EGG | CAT.NEST | CAT.GROUND | CAT.BOMB | CAT.ROCK,
};
const filt = (k) => ({ filterCategoryBits: CAT[k], filterMaskBits: MASK[k] });
export { filt as wonderFilt }; // WONDER hook (sim/wonder.js): the bonus world builds its planet nest with the core collision filters

// Orb powers (F5/F13/F18/F19/F24/F25). Orbs float in the channels; an egg takes one by touching it.
export const POWER = {
  fire_red: { time: 6 }, // burns thorns only
  fire_black: { time: 3.5 }, // burns through the ring floor under the egg (and thorns)
  stone: { time: 8, mass: 4 }, // no cracks, snaps thorns, heavy
  bubble: { time: 7 },
  water: { time: 8 }, // landing impacts count half
  magnet: { time: 8, len: 0.8 },
};
export const MAGNET = { pull: 2.4, same: 1.5, lead: 0.3, vmax: 3 }; // the pull in g: the egg behind, two eggs in one chamber, the egg in front
// 0.8.21 the turn rule (step(): one grab of one ring is one turn): notch = how far (radians) a ring must go under the
// player's hand before the grab counts; regrip = seconds a stopped, released ring still belongs to the same turn
export const TURN = { notch: 0.12, regrip: 0.5 };
export const AGGRO = { min: 0.9, max: 1.6 }; // the player's heat (see the constructor)
export const ORB_TYPES = ['fire_red', 'fire_black', 'fire_green', 'fire_gold', 'stone', 'bubble', 'water', 'thunder', 'thorn', 'magnet', 'twin',
  'hourglass', 'feather', 'rockskin', 'curse', 'frost', ...P2_TYPES];
export const LEGACY_ORB = { fire: 'fire_red', steel: 'stone', foxcurse: 'curse' }; // old item ids (levels and saves); v3.6 renamed the curse orb
const ORB_R = 0.2;

// ---------- v3 physics: constants
// Global powers (G29, G30, G39, G40): the egg that takes the orb sets it off for every egg.
export const V3_POWER = { hourglass: 6, feather: 6, rockskin: 6, curse: 6 };
// Special eggs (I3): hull scale, mass factor. Ostrich can't pass gaps shorter than OSTRICH_GAP (m).
export const EGG_KIND = { ostrich: { s: 1.3, m: 2 }, quail: { s: 0.75, m: 0.45 }, duck: { s: 1, m: 1 } };
export const OSTRICH_GAP = 0.9; // a 0.78 m gap jams a 1.3x egg about one drop in four: below this it is barred outright
const PULL_R = 1.2; // portal suction radius (G18)
const HOLE_LEN = 0.95, HOLE_T = 5, ROCK_FLY = 1.1, ROCK_SIT = 1.2; // lava rocks (G31)
const CURTAIN_BURN = 1; // s for fire to clear a thorn curtain
// v3.3 thorn vines (M3): a vine creeps across its gap (grow s, slower on Easy), then seals it like a thorn curtain
// until fire burns it back; it rests `wait` s and grows again. It never seals onto an egg sitting in the gap.
const VINE = { grow: 6, wait: 2.5 }, VINE_MODE = { easy: 1.5, medium: 1, hard: 0.8 };
const GUARD_PASS = new Set(['fuse', 'thief', 'ground', 'lost', 'lava', 'surface', 'beam']);
// underwater (level.water): buoyancy x gravity (it points up), drag (1/s), spin drag, and the bob: sway / bob m/s^2 at bobW rad/s
export const WATER = { buoy: 0.36, drag: 1.6, spin: 1.6, sway: 0.35, bob: 0.25, bobW: 2.1, fr: 0.12 }; // what still ends a guarded egg

// Difficulty is the player's choice (F32). Same levels, tuned per mode.
export const MODES = {
  easy: { fuse: 1.6, nest: 0.6, nestW: 0.7, crack: 1, meteor: false, softThorns: true },
  medium: { fuse: 1, nest: 1, nestW: 0.2, crack: 1, meteor: true, softThorns: false },
  hard: { fuse: 0.8, nest: 1.3, nestW: 0, crack: 0.85, meteor: true, softThorns: false },
};

// The hard levels (0.8.15): one in each world from the second on, the level before the boss. Its fuse burns faster on
// Medium and Hard, for everyone alike. It pays half as many coins again (economy.js levelCoins) and says so on its
// card and on the map. Easy is left alone. tools/planner-modes.mjs must still win each of them (the list lives here,
// not in the generated level data, so the levels themselves are untouched).
export const SCARE_S = 6; // the Scarecrow booster stands this long (2026-12-11 mykee: 20 s -> under 6-7 s, "make it a bit challenging")
export const HARD_IDS = Array.from({ length: WORLD_N - 1 }, (_, k) => hardOf(k + 1)); // 0.8.17: 11, 17 .. 59 (road.js: six a world)
export const HARD_LEVEL = { easy: 1, medium: 0.8, hard: 0.9 };
export const isHardLevel = (level) => !!level && HARD_IDS.includes(level.id);

// ---------- predators (v3): mode scaling (G10). snake = speed x, venom/warn = telegraph time x
export const PRED = {
  easy: { snake: 1.4, venom: 1.3, warn: 1.35 },
  medium: { snake: 2, venom: 1, warn: 1 },
  hard: { snake: 2.6, venom: 0.8, warn: 0.8 },
};
// stun = clash daze x, back = back-off time x (a bite on a protected egg)
Object.assign(PRED.easy, { stun: 1.4, back: 1.3 }); Object.assign(PRED.medium, { stun: 1, back: 1 }); Object.assign(PRED.hard, { stun: 0.75, back: 0.8 });
// sal = gap between the salamander's breaths x (its telegraph uses warn)
PRED.easy.sal = 1.35; PRED.medium.sal = 1; PRED.hard.sal = 0.8;
// the crawlers' brain (sim/salamander.js BRAIN): chase = walk speed x while hunting an egg, salGap = s between proximity breaths
Object.assign(PRED.easy, { chase: 1, salGap: 3.5 }); Object.assign(PRED.medium, { chase: 1.35, salGap: 2.5 }); Object.assign(PRED.hard, { chase: 1.5, salGap: 2.5 });
// Snake kinds: only a level spec's `kind` turns a trait on; otherwise every snake is classic and the skin is cosmetic.
export const SNAKE_KIND = {
  classic: { skin: 'violet' },
  fast: { skin: 'emerald', speed: 1.3, len: 0.8 },
  constrictor: { skin: 'amber', speed: 0.8, back: 0.5 }, // armoured: half the back-off from a protected egg
  spitter: { skin: 'crimson', venom: 0.5, speed: 0.6 }, // venom melts a barrier in half the time; slow, spits holes in walls
};
const SPIT = { every: 5, rear: 0.5, fly: 0.5 }; // spitter: s between spits, rear-up (anticipation), glob flight
export const SNAKE_SKINS = ['violet', 'emerald', 'amber', 'crimson'];
// 0.8.21 OWN BRAINS (mykee 2026-12-02 18:14: "two snakes ... are coinciding with each other ... Every one of them should
// have its own brain, how they move and everything"). A lone snake is a 'hunter' and moves as it always did. Where
// two or more share a vault each gets a temper (level data `brain`, else by size and order) and a way round (`side`):
//   hunter  : the classic: the nearest prey, chicks first.
//   greedy  : wants the eggs: a chick is no bait to it.
//   sneak   : small: goes for the prey no other snake is after, gives way at once, squeezes past.
//   bruiser : big: gives way to nobody, and barges a smaller snake that is in its way.
// And for all of them: another snake's body is a wall. In one channel the head keeps to the free side of it (two slim
// snakes pass side by side); a move that would run into a body is not made; stuck for `pat` seconds it hisses, backs
// off and tries the other way round or other prey. chick: the bait bonus; spread: how much a prey another snake hunts
// puts it off. Each temper has its own PATIENCE too (sim/fury.js FURY, data/dynamism.js DYN.snake.fury): shut out by the
// player's ring turns, the sneak melts its way in first (6 s on Medium), then the hunter (9), the greedy one (11), the
// bruiser last (13).
const SNAKE_BRAIN = {
  hunter: { chick: -100, spread: 15, pat: 1.4 },
  greedy: { chick: 25, spread: 30, pat: 1.1 },
  sneak: { chick: -100, spread: 70, pat: 0.5 },
  bruiser: { chick: -100, spread: 5, pat: 3 },
};
const SNAKE_BODY = 0.29, SNAKE_LANE = 0.28; // two snakes as DRAWN (a fat, waving body, a big head) touch at SNAKE_BODY x (size + size) metres between their middle lines; a lane's offset from the channel's middle (only two slim ones fit side by side)
const CLASH = { r: 0.45, stun: 2.2, cd: 6, knock: 1.1, pts: 250, orbs: ['fire_red', 'rockskin', 'feather'] };
// THE VENOM DUEL (mykee 2026-12-03 03:25: "when two snakes see each other in the wild, they get into the fight ... a
// venom power-up ... get into a fight and get drowsy, other than getting head on"). The attack card:
//   sees    : a straight line from face to face, no longer than `far` m, through open gaps only: the player opens or
//             shuts that window by turning a ring. Each must have the other in FRONT of it: one behind the other's
//             tail never fights (his standing rule: a head at a tail is no fight). In one channel not closer than
//             `near` x their sizes (closer is the head-on crash). Never at the vault's left and right ends (off screen).
//   warns   : both stop, rear up and hiss for `spot` s (event snakeSpot), venom welling at the mouth.
//   attacks : each spits after its own draw time (its brain: the sneak is quickest, the bruiser slowest); the glob
//             flies `fly` s. A snake hit before it has spat swallows its own: the quicker one wins, equals hit each other.
//   effect  : DROWSY for `drowsy` s (x the mode's stun; a bruiser's thick hide halves it; a spitter's venom is
//             half as strong again): it crawls at `slow` x its speed and cannot bite. Not the crash's daze: it never stops dead.
//   own way : NO snake ever leaves its prey to go looking for a fight (mykee 2026-12-03 04:31: "if the snakes are
//             brawling and heading together then who follows the eggs or chicks ... each villain should have its own
//             brain"). Each keeps its own hunt; they fight only when their own ways bring them face to face, and
//             they spit from where they stand. (A first version sent hunters after a rival: taken out the same hour.)
//   limits  : `cd` s before the next fight of any kind; a drowsy snake neither fights nor is spat at; the one hit
//             turns away from the other. In a Villain Brawl the venom also eats the nearest thorns on the way out.
const DUEL = { near: 0.45, far: 3.2, cone: 0.3, spot: 0.6, fly: 0.3, drowsy: 4.5, slow: 0.3, cd: 9, pts: 150, draw: { sneak: 0.1, hunter: 0.45, greedy: 0.85, bruiser: 1.25 } };
const PROWL = { pace: 0.7, arc: 1.0, len: 1.7, hiss: 1.0, every: 4.5 }; // 0.8.23 a snake kept out by a sealed ring: its speed x, how far it paces to each side of the sealed gap (rad at most, m of arc), s it hisses at it, s between hisses
const BACK_T = 5, TRAIL = 0.05, STRIKE_T = 0.3, STRIKE_R = 0.35; // s a snake backs off a protected egg; m between trail points
const LEAVE_WAIT = 1.2; // s a leaving snake with no free way out (back or on) waits, its clock held, for the one in its way to move on (snakeEnd)
const VENOM_T = 2.5; // s from the hiss to a melted barrier (Medium)
const BURN_T = 1; // s for a flame egg to burn a barrier down
const PECK_T = 0.6; // s a chick rests on a blunt cluster before it pecks it away
// eagle (G48): lock = shadow lock-on (x PRED.warn), dive = longest swoop, daze after a slam, carry = longest
// wait for a high opening, perch = idle time before it lands on the vault. Per mode: daze x, drop = crack-ladder
// rings a dropped catch counts as (1 crack every mode), dive speed x
// 2026-12-10 (mykee 16:51: "make the eagle more aggressive and more attacking"): it circles a shorter lap before it picks
// a target (3.2 -> 2.2 s), stoops faster (1.4 -> 1.15 s), shakes off a daze sooner (3 -> 2.4 s), perches only after 3.5 s
// with nothing to hunt (was 5), and attacks every 0.7 of the level's beat. The lock-on warning (lock) is NOT shortened:
// the player keeps the same time to react that he has learned (fairness rule).
// 2026-12-11 (mykee 13:09: "make every single villain more aggressive ... more fastness"): lap 2.2 -> 1.8 s, dive 1.15 -> 1.05 s,
// daze 2.4 -> 2.1 s, perch 3.5 -> 3 s, the beat x0.7 -> x0.6; Easy dives at x0.92 (was 0.85) and is dazed x1.15 (was 1.25),
// Hard dives at x1.18 (was 1.12). lock (the warning) as it was.
const EAGLE_T = { lap: 1.8, lock: 1.6, dive: 1.05, strike: 0.28, daze: 2.1, carry: 3.5, perch: 3 };
const EAGLE_AGGRO = 0.6; // its attack beat (level.eagle.every) is multiplied by this
const EAGLE_MODE = { easy: { daze: 1.15, drop: 3, speed: 0.92 }, medium: { daze: 1, drop: 2, speed: 1 }, hard: { daze: 0.8, drop: 2, speed: 1.18 } };
const EAGLE_REACH = 0.7; // m: talons reach an egg this far (centre) from an opening in the outer ring
export const EAGLE_LEN = 3.0; // m, beak to tail: the art's size, and so where its talons are (EL below)
const EL = { foot: 0.34 * EAGLE_LEN, hover: 0.47 * EAGLE_LEN, perch: 0.33 * EAGLE_LEN, high: 0.55 * EAGLE_LEN, half: 0.5 * EAGLE_LEN };
const CHICK_R = 0.3; // chick collision radius (~1.5x an egg, G33)

const deg = (d) => (d * Math.PI) / 180;

export class Sim {
  constructor(level, opts = {}) {
    this.level = level;
    this.t = 0;
    this.events = [];
    this.rs = (level.seed || 7) >>> 0;
    this.rand = () => {
      let t = (this.rs = (this.rs + 0x6d2b79f5) | 0);
      t = Math.imul(t ^ (t >>> 15), 1 | t);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    // world 8 (Coral Reef): level.water = underwater. Buoyancy instead of gravity (weaker, pointing up), heavy drag, the
    // goal (the hen's basket under her boat) at the surface on top. this.gy = +1 normal, -1 underwater: y-sign of "down"
    this.water = !!level.water;
    this.gy = this.water ? -1 : 1;
    this.g = this.water ? (level.gravity ?? 10) * WATER.buoy : level.gravity ?? GRAVITY;
    this.vs = this.water ? 1 : Math.sqrt(this.g / 10); // impact-speed scale: the same fall heights at any gravity
    this.g0 = this.water ? this.g : 10; // the gravity that fliers and floaters were tuned at: chicks and bubbles keep their old net fall / rise (m/s^2)
    this.gk = this.water ? 1 : this.g / 10; // sideways pushes on eggs (wind, current, portal pull) keep their strength against the eggs' weight
    this.world = new World({ gravity: Vec2(0, -this.g * this.gy) });
    this.rings = [];
    this.eggs = [];
    this.debris = [];
    this.bombs = [];
    this.rocks = [];
    this.portals = [];
    this.savedLog = [];
    this.snaps = [];
    this.kill = []; // bodies to destroy after step
    this.killFix = [];
    this.later = []; // world is locked inside contact callbacks: defer mutations
    this.nextEggId = 1;
    this.state = 'play'; // play | won | failed
    this.endTimer = 0;
    this.wind = 0;
    this.maxEggs = 4;
    this.opts = opts;
    this.mode = MODES[opts.mode] ? opts.mode : 'medium';
    // 0.8.21 THE PLAYER'S HEAT (opts.aggro, from the Pacer: src/engine/pacer.js aggroFor). The owner: "the aggression engine
    // should be dynamic to the user ... not just a static level". One number, AGGRO.min .. AGGRO.max (1 = the level as built):
    // the villains' travel and rests (through the menace engine's heat), how soon a snake comes in and how fast it crawls,
    // how often the eagle dives, how short the breather after a loss is. Telegraphs, reaches, the level's time and its
    // layout never change with it. It is part of the saved state, so rewind, the hint and the planner play the same game.
    this.ag = Math.min(AGGRO.max, Math.max(AGGRO.min, +opts.aggro || 1));
    this.MD = MODES[this.mode];
    this.crackV = CRACK_V * this.vs * this.MD.crack * (opts.perk === 'striped' ? PERK.bouncy : 1); // Bouncy (Striped egg): harder landings before a crack
    this.shatterV = SHATTER_V * this.vs;
    this.golden = opts.golden || false;
    // start boosters (store): opts.stone, opts.time (+15 s), opts.sponge (pad under the first drop), opts.nest (a wider
    // basket), opts.snips (every start thorn snipped: sim/strike.js)
    // egg skin powers (sim/perks.js): opts.perk = the skin worn in play; Sweet Seconds (Candy Cane) adds 5 s
    this.timeLimit = level.time ? Math.round(level.time * this.MD.fuse * (isHardLevel(level) ? HARD_LEVEL[this.mode] || 1 : 1)) + (opts.time ? 15 : 0) + (opts.perk === 'candy' ? PERK.sweet : 0) : 0;
    this.orbs = [];
    this.embers = [];
    this.snakes = []; // predators (v3): see buildPredators
    this.turns = 0; // player ring turns (bonus objective C3)
    this.orbsTaken = 0;
    this.weather = level.weather || null;
    this.wx = { next: 4 + (level.seed || 7) % 3, bolt: null, quake: 0, qk: 0, ember: 1.5 };
    this.timeLeft = this.timeLimit;
    this.combo = 0;
    this.lastSaveT = -9;
    // v3 physics: global power timers, lava rocks, icicles
    this.slowT = 0; this.curseT = 0; this.jitT = 0; this.guardT = 0; this.skinT = 0;
    this.scareT = opts.scare ? SCARE_S : opts.ward > 0 ? Math.min(SCARE_S, opts.ward) : 0; this.scare0 = this.scareT; this.scareTick = 0; // (0.8.23 opts.ward: the spin's head start, the same rule for a few seconds) // 0.8.15 Scarecrow booster: every villain keeps away while it stands
    this.lavaRocks = []; this.icicles = [];
    const LV = typeof level.lava === 'object' && level.lava, IC = level.icicles;
    this.v3T = { lava: LV ? LV.delay ?? 5 : -1, ice: IC ? IC.delay ?? 4 : -1 };
    this.build();
    this.world.on('pre-solve', (c, old) => this.preSolve(c, old));
    this.world.on('post-solve', (c, imp) => this.postSolve(c, imp));
    this.world.on('begin-contact', (c) => this.beginContact(c));
    this.world.on('end-contact', (c) => this.endContact(c));
  }

  emit(type, data = {}) {
    this.events.push({ type, t: this.t, ...data });
  }

  // ---------- build ----------
  build() {
    const L = this.level;
    const mat0 = L.material || 'wood';
    let r = L.r0 || 1.05;
    L.rings.forEach((spec, i) => {
      if (i > 0) r = shapeRadius(L, spec, r + (spec.gapTo ?? L.spacing ?? 1.0), this.rings[i - 1]); // v3.3 M10: shapes clear each other
      this.rings.push(this.makeRing(i, r, spec, spec.mat || mat0));
    });
    this.outerR = Math.max(...this.rings.map(ringReach));
    if (L.beam) this.beamInit(L.beam);
    this.rock = rockOf(L, this.mode); // v3.3 M10: the rocking vault
    // gears: spec.gear links a ring to the next ring out. Links that touch form one gear train (a chain of 2+
    // rings); turning any ring of a train turns its neighbours the other way, and theirs the same way again.
    for (const ring of this.rings) if (ring.spec.gear != null && this.rings[ring.spec.gear]) { ring.gearOut = this.rings[ring.spec.gear]; ring.gearOut.gearIn = ring; }
    for (const ring of this.rings) {
      if (ring.gear || !(ring.gearIn || ring.gearOut)) continue;
      let a = ring;
      while (a.gearIn) a = a.gearIn;
      const train = [];
      for (let b = a; b; b = b.gearOut) train.push(b);
      for (const b of train) b.gear = train;
    }

    // nest + ground
    const n = L.nest || {};
    this.nestW = ((n.w || 1.9) + this.MD.nestW) * (this.opts.nest ? 1.35 : 1); // Wide Nest start boost: 35% wider
    this.nestPattern = n.pattern || 'sine';
    this.groundY = -(this.outerR + (n.drop ?? 0.6) + 0.35) * this.gy; // underwater: the surface, over the vault
    this.nestY = this.groundY + 0.02 * this.gy;
    this.nestAmp = n.amp || 0;
    this.nestPeriod = n.period || 6;
    this.nestX0 = n.x || 0;
    this.nest = this.world.createBody({ type: 'kinematic', position: Vec2(this.nestX0, this.nestY) });
    const w = this.nestW / 2, V = (x, y) => Vec2(x, y * this.gy); // underwater the basket hangs upside down under the boat
    const nestFix = { friction: 0.9, restitution: 0.0, ...filt('NEST'), userData: { kind: 'nest' } };
    if (L.rule !== 'guard') { // (Guard the Nest has no basket: an egg that leaves the vault is lost, sim/guard.js. The body stays, without a fixture, for the snapshot)
    this.nest.createFixture({ shape: new Polygon([V(-w, 0.12), V(-w + 0.18, 0), V(w - 0.18, 0), V(w, 0.12), V(w - 0.2, 0.16), V(-w + 0.2, 0.16)]), ...nestFix });
    this.nest.createFixture({ shape: new Polygon([V(-w - 0.08, 0.5), V(-w, 0.08), V(-w + 0.14, 0.12), V(-w + 0.04, 0.5)]), ...nestFix });
    this.nest.createFixture({ shape: new Polygon([V(w + 0.08, 0.5), V(w - 0.04, 0.5), V(w - 0.14, 0.12), V(w, 0.08)]), ...nestFix });
    this.nest.createFixture({ shape: new Box(w - 0.12, 0.25, V(0, 0.38), 0), isSensor: true, ...filt('NEST'), userData: { kind: 'nestIn' } });
    } else { // 2026-12-14 (mykee 08:15: "there is no basket present for the eggs ... they will always lose"): the nest he
      // guards is IN the middle: a straw bowl fixed to the vault (not to a ring), just inside the first ring's wall, from
      // its left shoulder round under to its right (GUARD_BOWL). The eggs rest in it, so turning the rings never spills
      // them: only a raider that snatches one takes an egg (sim/guard.js). Drawn by render/world.js drawGuardNest.
      const r0 = this.rings[0].r - RING_TH / 2 - 0.035; this.bowlR = r0;
      this.bowl = this.world.createBody({ type: 'static', position: Vec2(0, 0) });
      const A0 = deg(GUARD_BOWL.from), A1 = deg(GUARD_BOWL.to), n = 14, t2 = 0.05;
      for (let k = 0; k < n; k++) {
        const b0 = A0 + ((A1 - A0) * k) / n, b1 = A0 + ((A1 - A0) * (k + 1)) / n, P = (a, r) => Vec2(Math.cos(a) * r, Math.sin(a) * r * this.gy);
        this.bowl.createFixture({ shape: new Polygon(this.gy > 0 ? [P(b0, r0), P(b1, r0), P(b1, r0 + t2), P(b0, r0 + t2)] : [P(b0, r0), P(b0, r0 + t2), P(b1, r0 + t2), P(b1, r0)]), friction: 0.9, restitution: 0.02, ...filt('NEST'), userData: { kind: 'bowl' } });
      }
    }
    this.reachInit(L); // nest.reach: the hen runs the basket (sim/henreach.js)
    this.ground = this.world.createBody({ type: 'static', position: Vec2(0, this.groundY - 0.5 * this.gy) });
    this.ground.createFixture({ shape: new Box(60, 0.5), friction: 0.8, ...filt('GROUND'), userData: { kind: 'ground' } });

    // eggs in the center chamber
    const n0 = L.eggs || 1;
    const spots = [[-0.24, -0.62], [0.24, -0.62], [0, -0.1], [-0.3, 0.3], [0.3, 0.3]];
    for (let i = 0; i < n0; i++) {
      const egg = this.addEgg(spots[i][0] * (this.rings[0].r / 1.05), spots[i][1] * (this.rings[0].r / 1.05), 0, { ...(i === 0 && this.golden ? { golden: 1 } : {}), kind: (L.eggKinds || [])[i] });
      if (i === n0 - 1 && L.bonus && L.bonus.kind === 'prize') egg.prize = 1;
      if (i === 0 && this.opts.stone) this.setStone(egg, true);
    }

    // portals sit on channel floors; with `emit` they spit out an orb every `every` seconds
    for (const p of L.portals || []) {
      // v3: pull = suction radius (G18); later portals emit out of step with the first
      this.portals.push({ ax: p.a[0], ay: p.a[1], bx: p.b[0], by: p.b[1], r: 0.3, emit: p.emit || null, every: p.every || 8, timer: (p.every || 8) * (0.4 + 0.3 * this.portals.length), k: 0, pull: p.pull ?? PULL_R });
    }
    // floating orbs: level orbs, plus v1 ring items (they used to be pinned to the ring)
    for (const o of L.orbs || []) this.addOrb(o.type, o.ch, deg(o.a ?? 90), 'start');
    for (const ring of this.rings) for (const it of ring.spec.items || []) this.addOrb(it.type, ring.i, deg(it.a) + ring.body.getAngle(), 'start');
    this.orbsStart = this.orbs.length;
    this.buildPredators(L);
    v31Init(this); // bosses (v3.1): boss fight, falling ice, temporary walls and ring locks
    this.salInit(L); // v3.2: lava salamander (sim/salamander.js)
    this.frogInit(L); // v3.3: frog (sim/frog.js)
    this.allyInit(L); // v3.4: farm allies (sim/allies.js)
    this.seaInit(L); // v3.3: octopus and fish schools (sim/sea.js)
    this.thiefInit(L); // v3.6: the egg thieves (sim/thieves.js)
    this.pipInit(L); // 0.8.17 pip
    this.cocoInit(L); // 0.8.17 coco
    this.rogueInit(L); // 0.8.23 rogue chicks
    this.guardInit(L); // 0.8.23 Guard the Nest: the waves, the raiders' hearts (sim/guard.js)
    this.menaceInit(L); // 0.8.19 the menace engine (sim/menace.js)
    this.bandInit(L); // 0.8.17 bandit (sim/bandit.js)
    this.kitInit(L); // 0.8.18 kits (sim/kits.js)
    this.creepInit(L); // 0.8.18 the moving thorn (sim/creeper.js)
    this.reefInit(L); if (L.bossFight && L.bossFight.kind === 'kingcrab') this.kcInit(L); // world 8 (sim/reef.js, sim/kingcrab.js)
    this.cwInit(L); this.owlInit(L); // v4: the clockwork cast and the Clockwork Owl
    this.bayouInit(L); // v3.7: Gator Bayou creatures (sim/bayou.js)
    for (const b of L.bombs || []) this.addBomb(b.x, b.y);
    for (const k of L.rocks || []) this.addRock(k.x, k.y, k.s || 0.18);
    this.chickSetup(L); // v3.2: pre-tinted eggs, hard-ice rings
    this.p2Init(); // v3.4 powers
    this.stkInit(); // Chick Strike powers (sim/strike.js): data only until one is fired
    this.perkInit(); // egg skin powers (sim/perks.js)
  }

  makeRing(i, r, spec, mat) {
    if (i === 0 && this.level.rule === 'guard') spec = { ...spec, gaps: [] }; // 2026-12-14 (mykee 09:10: "keep the ring sealed so that the users will understand ... the snakes ... will use their venom to melt down the rings"): Guard the Nest's first ring is whole round the nest; a raider shut out melts its way in (sim/fury.js), the hole heals after
    const M = MATERIALS[mat] || MATERIALS.wood;
    const body = this.world.createBody({ type: 'kinematic', position: Vec2(0, 0), angle: deg(spec.angle || 0) });
    const ring = {
      i, r, mat, M, body, spec,
      target: body.getAngle(),
      motor: spec.motor ? deg(spec.motor) : 0,
      motorFlip: spec.motorFlip || 0,
      grabbable: !spec.motor,
      gaps: this.v3Gaps(spec, r),
      segs: [], thorns: [],
      honey: (spec.honey || []).map((h) => ({ a: deg(h.a), len: h.len, dry: 0 })),
      retract: spec.retract || null,
      held: false, omega: 0, stun: 0, gear: null, gearIn: null, gearOut: null, // gear: the ring's gear train (array) or null
      prof: profileOf(spec, this.level), // v3.3 M10: null = circle, else square / hex / spiral (sim/shapes.js)
    };
    const fr = this.level.weather === 'rain' ? 0.55 : 1; // rain: slippery rings
    const ri = r - RING_TH / 2, ro = r + RING_TH / 2;
    for (const [a0, a1] of ring.prof ? shapeArcs(ring, solidArcs) : solidArcs(r, ring.gaps)) {
      const n = segCount(ring, a0, a1);
      for (let k = 0; k < n; k++) {
        const b0 = a0 + ((a1 - a0) * k) / n, b1 = a0 + ((a1 - a0) * (k + 1)) / n;
        const seg = { a0: b0, a1: b1, alive: true, hp: M.hp || 0, burn: 0, hitCD: 0, ring, pad: false, press: 0, hitT: -9, hitV: 0 };
        const mid = (b0 + b1) / 2;
        const pads = this.opts.sponge && i === Math.min(1, this.level.rings.length - 1) ? [...(spec.pads || []), { a: -90 - (spec.angle || 0), len: 1.3 }] : spec.pads || [];
        for (const pd of pads) if (Math.abs(wrap(mid - deg(pd.a))) < pd.len / (2 * ringSpd(ring, deg(pd.a)))) seg.pad = true;
        for (const h of ring.honey) if (Math.abs(wrap(mid - h.a)) < h.len / (2 * r)) { seg.honey = h; seg.pad = false; }
        const soft = seg.pad || seg.honey;
        seg.fix = body.createFixture({
          shape: new Polygon(segQuad(ring, b0, b1).map(([x, y]) => Vec2(x, y))),
          friction: soft ? 0.95 : M.fr * fr, restitution: soft ? 0.02 : M.re, ...filt('RING'), userData: { kind: 'seg', seg },
        });
        ring.segs.push(seg);
      }
    }
    // gap shutters (F15c): sliding doors that close the gap on a timer; contacts with them are
    // switched off in preSolve while the door is open
    for (const g of ring.gaps) {
      if (!g.shut) continue;
      const half = g.len / (2 * ringSpd(ring, g.a)), n = Math.max(2, Math.ceil(g.len / 0.2)); // v4: shape-aware (a circle: r, as before)
      for (let k = 0; k < n; k++) {
        const b0 = g.a - half + (2 * half * k) / n, b1 = g.a - half + (2 * half * (k + 1)) / n;
        body.createFixture({
          shape: new Polygon(segQuad(ring, b0, b1).map(([x, y]) => Vec2(x, y))),
          friction: M.fr, restitution: M.re, ...filt('RING'), userData: { kind: 'shut', gap: g },
        });
      }
    }
    for (const th of spec.thorns || []) {
      const count = th.n || 1;
      for (let k = 0; k < count; k++) {
        const a = deg(th.a + (k - (count - 1) / 2) * (th.spread || 11));
        this.addThorn(ring, a, th.side || 'in', th.h || 0.24, th.kind);
      }
    }
    this.v3Ring(ring);
    return ring;
  }

  // kind: 'hook' (sharp red, breaks the egg) or 'blunt' (grey spike, cracks only) (F22)
  addThorn(ring, a, side, h, kind = 'hook', solid = true) { // solid false: no fixture (a moving thorn, sim/creeper.js)
    const r = ring.r, half = 0.13 / ringSpd(ring, a);
    const base = side === 'in' ? r - RING_TH / 2 + 0.03 : r + RING_TH / 2 - 0.03;
    const tip = side === 'in' ? base - h : base + h;
    const p = (rad, ang) => Vec2(...ringPt(ring, ang, rad)); // v3.3 M10: stands square on a shaped ring
    const thorn = { a, side, h, base, tip, alive: true, ring, ext: 1, kind, key: ring.i * 1000 + ring.thorns.length };
    const verts = side === 'in' ? [p(base, a - half), p(base, a + half), p(tip, a)] : [p(base, a + half), p(base, a - half), p(tip, a)];
    if (solid) thorn.fix = ring.body.createFixture({ shape: new Polygon(verts), friction: 0.3, ...filt('RING'), userData: { kind: 'thorn', thorn } });
    else { thorn.fix = null; thorn.shape = new Polygon(verts); }
    ring.thorns.push(thorn);
  }

  addEgg(x, y, cracks = 0, extra = {}) {
    const body = this.world.createDynamicBody({ position: Vec2(x, y), bullet: true, angularDamping: EGG_SPIN_DAMP, linearDamping: this.water ? WATER.drag : 0.02 });
    if (this.water) body.setAngularDamping(WATER.spin);
    const K = EGG_KIND[extra.kind]; // v3 special eggs: size and weight
    const hull = eggHull(12, K ? K.s : 1).map((p) => Vec2(p.x, p.y));
    const fix = body.createFixture({ shape: new Polygon(hull), density: K ? K.m / (K.s * K.s) : 1, friction: this.water ? WATER.fr : 0.5, restitution: 0.12, ...filt('EGG'), userData: { kind: 'egg' } });
    const egg = {
      id: this.nextEggId++, body, fix, cracks, alive: true, saved: false,
      fire: 0, fireKind: null, stone: 0, bubble: 0, bubbleFix: null, magnet: 0, joint: null, golden: extra.golden || 0,
      water: 0, zap: 0, glow: 0, chick: 0, meteor: 0, honey: 0, hold: null, honeyCD: 0, prize: 0, spk: new Set(), // spk: blunt spikes touching now
      icy: 0, // L15: frozen solid by the frost gecko's lick (s left; rides egg.hold's ring like honey)
      iceA: 0, iceN: 0, iceD: 0, iceBy: -1, // 0.8.19 (aggroB): the ice's shakes (sim/salamander.js salIceStep) and who froze it
      crackCD: 0, nestT: 0, inNest: 0, hc: 0, safeT: this.t < 0.5 ? 1.5 : 0, portalCD: 0, born: this.t,
      seed: (this.rand() * 1e9) | 0, impact: 0, lastV: 0, fear: 0,
      ch: 0, mult: 1, freefall: 0, comet: 0, cometUsed: false, bumpCD: 0, bumpV: 0, grazeCD: 0,
      kind: K ? extra.kind : null, guard: 0, rockskin: 0, curse: 0, drop: 0, soft: false, lavaCD: 0, // v3
    };
    fix.getUserData().egg = egg;
    body.setUserData(egg);
    this.eggs.push(egg);
    return egg;
  }

  addBomb(x, y) {
    const body = this.world.createDynamicBody({ position: Vec2(x, y), angularDamping: 0.5 });
    const bomb = { body, lit: false, fuse: 2.5, alive: true };
    body.createFixture({ shape: new Circle(0.2), density: 1.5, friction: 0.6, restitution: 0.1, ...filt('BOMB'), userData: { kind: 'bomb', bomb } });
    this.bombs.push(bomb);
    return bomb;
  }

  // A floating orb in channel ch at angle a: it sways through the low part of the channel (where
  // eggs roll) and sinks there from wherever it starts, so falling or resting eggs can always reach it.
  addOrb(type, ch, a, src = 'start', rad = null) {
    const n = this.rings.length;
    ch = clamp(ch, 0, n - 1);
    const body = this.world.createBody({ type: 'kinematic', position: Vec2(0, 0) });
    const orb = { type: LEGACY_ORB[type] || type, ch, a, rad: rad ?? this.orbFloor(ch) - 0.25, ph: this.rand() * TAU, sway: 0.7 + 0.6 * this.rand(), src, alive: true, body, x: 0, y: 0 };
    body.createFixture({ shape: new Circle(ORB_R), isSensor: true, ...filt('ITEM'), userData: { kind: 'orb', orb } });
    this.moveOrb(orb, 0);
    this.orbs.push(orb);
    return orb;
  }
  orbFloor(ch) {
    return this.rings[ch].r - RING_TH / 2 - 0.3;
  }
  moveOrb(orb, dt) {
    const floor = this.orbFloor(orb.ch);
    const lo = orb.ch ? this.rings[orb.ch - 1].r + RING_TH / 2 + 0.22 : 0;
    const A = Math.min(1.0, 1.5 / Math.max(floor, 0.6)); // sway of about 1.5 m of arc
    const want = -Math.PI / 2 + A * Math.sin(this.t * 0.3 * orb.sway + orb.ph);
    // far from the low band (spawned high up) it sinks quickly; inside it, it sways slowly
    const sp = (Math.abs(wrap(want - orb.a)) > A + 0.25 ? 1.1 : 0.4) * dt / Math.max(orb.rad, 0.3);
    orb.a += clamp(wrap(want - orb.a), -sp, sp);
    orb.rad += clamp(Math.max(lo, floor - 0.04 + 0.05 * Math.sin(this.t * 2.1 + orb.ph)) - orb.rad, -0.3 * dt, 0.3 * dt);
    orb.x = orb.rad * Math.cos(orb.a);
    orb.y = orb.rad * Math.sin(orb.a);
    orb.body.setTransform(Vec2(orb.x, orb.y), 0);
  }

  addRock(x, y, s) {
    const body = this.world.createDynamicBody({ position: Vec2(x, y), angularDamping: 0.2 });
    const pts = [];
    const n = 7;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, rr = s * (0.8 + 0.4 * this.rand());
      pts.push(Vec2(rr * Math.cos(a), rr * Math.sin(a)));
    }
    const rock = { body, s, alive: true, pts: pts.map((p) => ({ x: p.x, y: p.y })) };
    body.createFixture({ shape: new Polygon(pts), density: 2.6, friction: 0.7, restitution: 0.05, ...filt('ROCK'), userData: { kind: 'rock', rock } });
    this.rocks.push(rock);
    return rock;
  }

  addDebris(kind, verts, x, y, a, vx, vy, w, life, extra = {}) {
    if (this.debris.length > 90) {
      const old = this.debris.shift();
      this.world.destroyBody(old.body);
    }
    const body = this.world.createDynamicBody({ position: Vec2(x, y), angle: a, angularDamping: 0.1 });
    body.createFixture({ shape: new Polygon(verts.map((p) => Vec2(p.x, p.y))), density: 0.6, friction: 0.5, restitution: 0.25, ...filt('DEBRIS') });
    body.setLinearVelocity(Vec2(vx, vy));
    body.setAngularVelocity(w);
    const d = { kind, body, verts, life, max: life, ...extra };
    this.debris.push(d);
    return d;
  }

  // ---------- control ----------
  ringAt(radius, wa) {
    // Touching a channel controls the ring that is its floor (the ring just outside it). wa: the touch's world angle
    // (shaped rings are not round: v3.3 M10)
    for (const ring of this.rings) if (radius <= (wa == null ? ring.r : ringRhoW(ring, wa)) + RING_TH) return ring;
    return this.rings[this.rings.length - 1];
  }
  maxOmega(ring) {
    return Math.min(2.2, 2.7 / ring.r) * (ring.M.slow || 1) * (this.ringSpeed || 1); // ringSpeed: the player's setting
  }

  // ---------- step ----------
  step() {
    const dt = this.slowT > 0 ? DT / 2 : DT; // v3 hourglass: the world runs at half speed
    this.t += dt;
    const L = this.level;

    // 2026-12-11 FREEZE FRAME (mykee: "when the things freeze ... don't freeze those villains"): while no hand turns a ring
    // (main.js sets frz), the vault stands still (rings, motors, doors, moving thorns, the nest, the wind, the orbs, the
    // clock) and every egg hangs where it is, but the villains keep coming. Each egg's motion is kept and given back on the thaw.
    const frz = !!this.frz && this.state === 'play';
    this.frzEggs(frz);
    for (const ring of this.rings) {
      const a = ring.body.getAngle();
      let w;
      if (frz && !ring.held) { w = 0; ring.target = a; }
      else if (ring.stun > 0 || ring.lock > 0) {
        // a zapped ring locks up (bosses v3.1: so does a frozen or punched one)
        if (ring.stun > 0) ring.stun -= dt;
        w = 0;
        ring.target = a;
      } else if (ring.motor) {
        w = ring.motor;
        if (ring.motorFlip) w *= Math.floor(this.t / ring.motorFlip) % 2 ? -1 : 1;
      } else {
        const lim = this.maxOmega(ring);
        // keep the target from running away from the ring
        ring.target = a + clamp(ring.target - a, -0.7, 0.7);
        w = clamp((ring.target - a) * 14, -lim, lim);
      }
      ring.omega = w;
      ring.drive = !ring.motor && !(ring.stun > 0 || ring.lock > 0) && Math.abs(w) > 0.25; // the player's own hand is turning it (not a gear, a motor or a villain on it)
      ring.follower = false;
    }
    // gear trains (F15d): the ring being driven turns the rest, alternating direction ring by ring, at the
    // slowest ring's speed; a locked ring locks its whole train
    for (const ring of this.rings) {
      const T = ring.gear;
      if (!T || T[0] !== ring) continue;
      const err = (r) => Math.abs(r.target - r.body.getAngle());
      let drive = T[0];
      for (const r of T) if (err(r) > err(drive)) drive = r;
      const lim = T.some((r) => r.stun > 0 || r.lock > 0) ? 0 : Math.min(...T.map((r) => this.maxOmega(r)));
      drive.omega = clamp(drive.omega, -lim, lim);
      for (const r of T) {
        if (r === drive) continue;
        r.omega = (Math.abs(r.i - drive.i) % 2 ? -1 : 1) * drive.omega;
        r.target = r.body.getAngle() + r.omega * dt;
        r.follower = true;
      }
    }
    if (!frz) {
      this.v3Rings();
      this.p2Rings(); // v3.4 spin storm
      rockStep(this, dt); // v3.3 M10: the rocking vault leans every ring
    }
    this.cocoRings(dt); // 0.8.17 coco: the ring he rides swings by itself; a hard flick of it throws him off
    this.bandRings(dt); // 0.8.18 bandit: the ring he sits on turns as he cranks it; turned briskly against him, he is shaken
    for (const ring of this.rings) {
      ring.body.setAngularVelocity(ring.omega);
      const moving = !ring.motor && !ring.follower && Math.abs(ring.omega) > 0.25;
      // 0.8.21 THE TURN RULE (mykee: "even for a single thumb control ... it is counting as one single turn ... we should
      // have a proper kind of rule"). Until now every start of a ring counted, so one drag that paused twice was three
      // turns and a brush of the thumb was one. Now: ONE TURN = ONE GRAB OF ONE RING. It counts once the ring has gone a
      // notch (TURN.notch) under the player's own hand; it stays that one turn for as long as the ring is held, however far
      // it goes and however often it pauses, and for TURN.regrip seconds after it stops (lifting the thumb to grip again
      // is the same turn). Rings turned by a gear, a motor or a villain never count.
      if (ring.drive && !ring.follower) {
        if (!ring.tnOn) { ring.tnOn = true; ring.tnA = 0; ring.tnDone = false; }
        ring.tnA += Math.abs(ring.omega) * dt; ring.tnIdle = 0;
        if (!ring.tnDone && ring.tnA >= TURN.notch) { ring.tnDone = true; this.turns++; }
      } else if (ring.tnOn) {
        ring.tnIdle = (ring.tnIdle || 0) + dt;
        if (!(ring.held || ring.keyHeld) && ring.tnIdle >= TURN.regrip) ring.tnOn = false;
      }
      if (moving) this.menaceTurnSeen(ring); // 0.8.19 the player's last turn of each ring (sim/menace.js)
      ring.moving = moving;
      if (ring.retract && !this.stkFrozen()) { // (Tick-Tock's stopped time holds moving thorns where they are)
        const { period, on, phase = 0 } = ring.retract;
        const ph = (((this.t + phase) % period) + period) % period / period;
        const want = ph < on ? 1 : 0;
        for (const th of ring.thorns) if (!th.mv || this.creepLive(th.mv)) th.ext += clamp(want - th.ext, -dt * 5, dt * 5); // (a moving thorn cut back to its stub stays in: sim/creeper.js)
      }
      for (const g of ring.gaps) {
        if (!g.shut || this.p2.dark > 0 || frz) continue; // v3.4 thunderclap: doors black out where they are
        const { period, open, phase = 0 } = g.shut;
        const want = g.shut.co ? (g.shut.want ?? 1) : ((((this.t + phase) % period) + period) % period) / period < open ? 1 : 0; // (co: a co-op Lockdown door, opened and shut by the match)
        g.o += clamp(want - g.o, -dt * 2.5, dt * 2.5);
      }
      for (const h of ring.honey) if (h.dry > 0) h.dry -= dt;
      for (const s of ring.segs) if (s.hitCD > 0) s.hitCD -= dt;
    }

    // nest motion
    if (frz) { if (this.nestAmp) { this.nestT0 = (this.nestT0 || 0) + dt; this.nest.setLinearVelocity(Vec2(0, 0)); } }
    else if (this.nestAmp) {
      const cur = this.nest.getPosition().x;
      this.nest.setLinearVelocity(Vec2((this.nestXAt(this.t - (this.nestT0 || 0)) - cur) / dt, 0));
    } else if (this.reach) this.reachStep(dt);

    // wind gusts, or a steady underwater current
    if (frz) this.wind = 0;
    else if (L.wind) {
      const { strength, period = 5 } = L.wind;
      const s = Math.sin((this.t * TAU) / period);
      const w0 = this.wind;
      this.wind = strength * Math.sign(s) * Math.min(1, Math.abs(s) * 2.2);
      if (Math.abs(this.wind) >= strength * 0.95 && Math.abs(w0) < strength * 0.95) for (const S of this.snakes) this.hitSnake(S, 'gust', { dir: Math.sign(this.wind), power: Math.abs(this.wind) }); // a gust peaks
    } else if (this.weather === 'current') this.wind = L.weatherOpts?.strength ?? 1.4;

    for (const egg of this.eggs) {
      if (!egg.alive || egg.saved || egg.phx || egg.frz) continue; // (an egg in the Phoenix's talons is out of the world: sim/strike.js; a Freeze Frame egg hangs)
      const b = egg.body;
      egg.impact = 0;
      if (egg.crackCD > 0) egg.crackCD -= dt;
      if (egg.safeT > 0) egg.safeT -= dt;
      if (egg.portalCD > 0) egg.portalCD -= dt;
      if (egg.water > 0) egg.water -= dt;
      if (egg.glow > 0) egg.glow -= dt;
      if (egg.honeyCD > 0) egg.honeyCD -= dt;
      if (egg.bumpCD > 0) egg.bumpCD -= dt;
      if (egg.grazeCD > 0) egg.grazeCD -= dt;
      this.v3Egg(egg, dt);
      if (egg.fire > 0 && (egg.fire -= dt) <= 0) { egg.fire = 0; egg.fireKind = null; this.emit('fireOut', { egg }); }
      if (egg.stone > 0 && (egg.stone -= dt) <= 0) this.setStone(egg, false);
      if (egg.bubble > 0) {
        b.applyForceToCenter(Vec2(0, b.getMass() * (this.g + 0.1 * this.g0)), true); // net 0.1 g0 up, whatever the eggs weigh
        if ((egg.bubble -= dt) <= 0) this.popBubble(egg);
      }
      // a chick flutters: most of its weight is carried by its wings
      if (egg.chick) b.applyForceToCenter(Vec2(0, b.getMass() * (this.g - CHICK_FALL * this.g0)), true); // net fall CHICK_FALL g0
      if (egg.magnet > 0 && (egg.magnet -= dt) <= 0) this.unMagnet(egg);
      if (egg.joint && egg.joint.a === egg && !egg.joint.dead) this.magnetPull(egg.joint);
      if (this.wind) b.applyForceToCenter(Vec2(this.wind * this.pushK(egg) * b.getMass() * (egg.bubble > 0 ? 2.2 : 1) * (this.weather === 'current' ? this.gripK() : 1), 0), true); // Grip (Robo Egg): a current pushes less
      if (this.water && b.isActive()) { // a little bob and sway as it drifts up
        const ph = this.t * WATER.bobW + egg.id * 1.7;
        b.applyForceToCenter(Vec2(Math.sin(ph) * WATER.sway * b.getMass(), Math.cos(ph * 1.3) * WATER.bob * b.getMass()), true);
      }
      // honey pad (F24): the egg rides with the pad until the honey lets go
      if (egg.honey > 0 && egg.hold) {
        const H = egg.hold, rb = this.rings[H.ri].body;
        const wp = rb.getWorldPoint(Vec2(H.x, H.y));
        b.setTransform(wp, rb.getAngle() + H.a);
        b.setLinearVelocity(rb.getLinearVelocityFromWorldPoint(wp));
        b.setAngularVelocity(rb.getAngularVelocity());
        if ((egg.honey -= dt) <= 0) {
          egg.honey = 0;
          egg.hold = null;
          egg.honeyCD = 1.2;
          this.emit('honeyOff', { egg, x: wp.x, y: wp.y });
        }
      }
      // L15: licked frozen by the frost gecko (sim/salamander.js geckoLick): stuck to its ring until it thaws
      if (egg.icy > 0 && egg.hold) {
        const H = egg.hold, rb = this.rings[H.ri].body;
        const wp = rb.getWorldPoint(Vec2(H.x, H.y));
        b.setTransform(wp, rb.getAngle() + H.a);
        b.setLinearVelocity(rb.getLinearVelocityFromWorldPoint(wp));
        b.setAngularVelocity(rb.getAngularVelocity());
        if ((egg.icy -= dt) <= 0) { egg.icy = 0; egg.hold = null; this.emit('eggThaw', { egg, x: wp.x, y: wp.y }); }
      }
      // portals
      if (egg.portalCD <= 0) {
        const p = b.getPosition();
        for (const pt of this.portals) {
          if (Math.hypot(p.x - pt.ax, p.y - pt.ay) < pt.r) {
            b.setTransform(Vec2(pt.bx, pt.by), b.getAngle());
            egg.portalCD = 0.9;
            this.emit('portal', { egg, x: pt.ax, y: pt.ay, x2: pt.bx, y2: pt.by });
            break;
          }
        }
      }
    }
    for (const r of this.rocks) if (r.alive && this.wind) r.body.applyForceToCenter(Vec2(this.wind * r.body.getMass() * 0.5, 0), true);

    if (!frz) for (const o of this.orbs) if (o.alive) this.moveOrb(o, dt);
    this.portals.forEach((pt, i) => {
      if (!pt.emit || !pt.emit.length || this.state !== 'play' || (pt.timer -= dt) > 0) return; // (no new orbs once the level is decided: one used to pop out of thin air after the vault had burst)
      pt.timer = pt.every;
      const src = 'p' + i;
      if (this.orbs.filter((o) => o.alive && o.src === src).length >= 2) return;
      const ch = this.chAt(Math.hypot(pt.bx, pt.by));
      if (ch >= this.rings.length) return;
      const type = pt.emit[pt.k++ % pt.emit.length];
      const o = this.addOrb(type, ch, Math.atan2(pt.by, pt.bx), src, Math.hypot(pt.bx, pt.by));
      this.emit('orbSpawn', { power: type, x: o.x, y: o.y });
    });
    const cdt = this.beams ? this.beamDt(this.stkDt(dt)) : this.stkDt(dt); // (2026-12-12: and a beam-hit cast comes back furious, sim/beam.js BEAM_RAGE) // Chick Strike: creatures fooled by the decoy chick rush (dt itself otherwise)
    this.predStep(cdt);
    this.allyStep(dt); // v3.4: after the animals move, so a knocked-out one stays knocked out
    this.chickStep(dt); // v3.2 chick kinds
    this.frogStep(cdt); // v3.3 frog
    this.pipStep(cdt); // 0.8.17 pip
    this.cocoStep(cdt); // 0.8.17 coco
    this.rogueStep(cdt); // 0.8.23 rogue chicks (creature time: Tick-Tock stops them too)
    this.creepStep(dt); // 0.8.18 creeper: a plant, not fooled by the decoy chick
    this.cwStep(cdt); // v4 the clockwork cast
    this.bayouStep(cdt); // v3.7 gators, turtles, mosquitoes
    if (this.weather && this.state === 'play' && !frz) this.weatherStep(dt);
    if (this.beams && this.state === 'play' && !frz) this.beamStep(dt);
    if (this.state === 'play') this.v3Step(dt);
    this.p2Step(dt); // v3.4 powers
    this.stkStep(dt); // Chick Strike powers
    if (this.pk) this.perkStep(dt); // egg skin powers

    if (GAP_NUDGE.acc > 0 && this.state === 'play') this.gapNudge();
    // 2026-11-20 ring speeds past 350% (mykee: seasoned players want faster still): a wall edge that sweeps more than
    // about 8 cm in one step can press an egg through (tools/test-ringspeed.mjs: none up to 3.5x, 2 in 70 k steps at 4x).
    // While a ring turns that fast the physics takes two half steps (the forces of this step are kept for both).
    let fast = false;
    for (const ring of this.rings) if (Math.abs(ring.omega) * ring.r > FAST_RIM) { fast = true; break; }
    if (fast) {
      this.world.setAutoClearForces(false);
      this.world.step(dt / 2, 8, 3);
      this.world.setAutoClearForces(true);
      this.world.step(dt / 2, 8, 3);
    } else this.world.step(dt, 8, 3);
    this.afterStep(dt);
  }

  // Sticky gaps: per open gap, the slow egg nearest its middle is eased outward through it (see GAP_NUDGE).
  gapNudge() {
    for (const e of this.eggs) {
      if (!e.alive || e.saved || !e.body.isActive() || e.honey > 0 || e.octo || e.thf || e.hc || e.clamp || e.chick || e.bubbleFix) continue;
      const b = e.body, v = b.getLinearVelocity();
      if (v.x * v.x + v.y * v.y > GAP_NUDGE.slow * GAP_NUDGE.slow) continue;
      const ring = this.rings[e.ch];
      if (!ring || ring.prof) continue; // shaped rings: not needed so far
      const p = b.getPosition(), d = Math.hypot(p.x, p.y);
      if (ring.r - d > 0.5 || d < 1e-3) continue;
      if (-p.y * this.gy < 0.3 * d) continue; // only where the way out points (mostly) with gravity
      const la = Math.atan2(p.y, p.x) - ring.body.getAngle();
      for (const g of ring.gaps) {
        if (g.o <= 0.5 || !this.gapOpenFor(g, e)) continue;
        const da = wrap(g.a - la);
        if (Math.abs(da) * ring.r > g.len / 2 - 0.1) continue;
        // another slow egg nearer the middle of this gap goes first
        let first = true;
        for (const o of this.eggs) {
          if (o === e || !o.alive || o.saved || o.ch !== e.ch) continue;
          const q = o.body.getPosition(), dq = Math.hypot(q.x, q.y);
          if (ring.r - dq <= 0.5 && Math.abs(wrap(g.a - (Math.atan2(q.y, q.x) - ring.body.getAngle()))) < Math.abs(da)) { first = false; break; }
        }
        if (!first) break;
        const m = b.getMass(), ux = p.x / d, uy = p.y / d, tx = -uy, ty = ux, k = GAP_NUDGE.centre * clamp((da * ring.r) / 0.15, -1, 1);
        b.applyForceToCenter(Vec2((ux * GAP_NUDGE.acc + tx * k) * m * this.gk, (uy * GAP_NUDGE.acc + ty * k) * m * this.gk), true);
        break;
      }
    }
  }

  nestXAt(t) {
    const ph = (t * this.MD.nest) / this.nestPeriod; // cycles
    const A = this.nestAmp, x0 = this.nestX0;
    const s = (u) => u * u * (3 - 2 * u);
    switch (this.nestPattern) {
      case 'slide': { // near-constant speed, end to end; 2026-11-15: the ends are rounded (it used to reverse in one step)
        const f = (ph + 0.25) % 1, e = 0.97;
        return x0 + A * Math.asin(e * Math.sin(TAU * (f - 0.25))) / Math.asin(e);
      }
      case 'stopgo': { // glide to an end, wait there, glide back
        const f = (ph + 0.15) % 1;
        return x0 + A * (f < 0.3 ? -1 + 2 * s(f / 0.3) : f < 0.5 ? 1 : f < 0.8 ? 1 - 2 * s((f - 0.5) / 0.3) : -1);
      }
      case 'speedup': // faster as the fuse burns down
        return x0 + A * Math.sin(TAU * ph * (1 + t / 90));
      default:
        return x0 + A * Math.sin(TAU * ph);
    }
  }

  afterStep(dt) {
    for (let i = 0; i < this.later.length; i++) this.later[i]();
    this.later.length = 0;
    // impacts collected in post-solve
    for (const egg of this.eggs) {
      if (!egg.alive || egg.saved || egg.phx) continue;
      const v = egg.impact * (egg.water > 0 ? 0.5 : 1) * (egg.shrink > 0 ? 1.25 : 1); // water shell: landings count half; v3.4 a shrunk egg cracks easier
      // one bump per egg per BUMP_CD (a resting egg used to report one every step), unless this hit is clearly harder
      if (v > 0.6 && (egg.bumpCD <= 0 || v > egg.bumpV * 1.5)) { egg.bumpCD = BUMP_CD; egg.bumpV = v; this.emit('bump', { egg, v, on: egg.impactOn }); }
      const soft = egg.inNest > 0 ? NEST_SOFT : 1;
      // v3 crack ladder (G34) replaces the meteor/comet rule: a fall through 2+ rings is judged on
      // landing by the number of rings, and that landing never also counts as a hard hit
      if (egg.drop >= 2 && egg.impact > 1.2) this.landFall(egg);
      else if (egg.stone > 0 || egg.safeT > 0 || egg.chick || egg.honey > 0 || egg.guard > 0 || egg.icy > 0) { /* immune */ }
      else if (v >= this.shatterV * soft) this.breakEgg(egg, 'impact');
      else if (v >= this.crackV * soft && egg.crackCD <= 0) this.crack(egg, v);
      if (egg.freefall === 0) egg.drop = 0; // touched a ring floor: the fall is over
      egg.soft = false;
      if (!egg.alive) continue;
      const p = egg.body.getPosition();
      const ch = this.channelOf(egg);
      if (ch > egg.ch) this.passRing(egg, this.rings[ch - 1], p);
      else if (ch < egg.ch) egg.freefall = 0;
      egg.ch = ch;
      const vel = egg.body.getLinearVelocity();
      egg.lastV = Math.hypot(vel.x, vel.y);
      if (egg.inNest > 0 && (this.reach ? this.reachRelV(egg) : egg.lastV) < 1.2) { // a running basket: settled in it
        egg.nestT += dt;
        if (egg.nestT > 0.15) this.saveEgg(egg); // 2026-11-16: quicker, the egg then drops into the basket (render)
      } else egg.nestT = 0;
      if ((p.y - this.groundY) * this.gy < -3 || Math.abs(p.x) > 40) this.breakEgg(egg, 'lost');
    }

    // bombs
    for (const bomb of this.bombs) {
      if (!bomb.alive || !bomb.lit) continue;
      bomb.fuse -= dt;
      if (bomb.fuse <= 0) this.explode(bomb);
    }

    // debris aging
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      if (d.life <= 0) { this.world.destroyBody(d.body); this.debris.splice(i, 1); }
    }

    for (const [body, fix] of this.killFix) if (fix) body.destroyFixture(fix); // (a moving thorn has no fixture: sim/creeper.js)
    this.killFix.length = 0;
    for (const body of this.kill) this.world.destroyBody(body);
    this.kill.length = 0;

    // snapshots for rewind (every 0.5 s, keep 26: 13 s, so a 12 s rewind always has one to land on)
    if (this.state === 'play' && Math.floor(this.t * 2) !== Math.floor((this.t - DT) * 2)) {
      this.snaps.push(this.snapshot());
      if (this.snaps.length > 26) this.snaps.shift();
    }

    // the fuse (0.8.18: it stands still while a teaching moment holds, the same for every player: src/engine/teach.js)
    if (this.state === 'play' && this.timeLimit && !this.clockHold) {
      this.timeLeft -= dt * this.fuseRate();
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.emit('timeout', { won: this.savedLog.length >= (this.level.target || 1) });
        for (const e of this.aliveEggs()) this.breakEgg(e, 'fuse');
      }
    }
    // win / fail
    if (this.state === 'play') {
      const alive = this.eggs.filter((e) => e.alive && !e.saved).length;
      const saved = this.savedLog.length;
      const target = this.level.target || 1;
      if (this.level.rule === 'guard') { /* sim/guard.js decides */ }
      else if (saved + alive < target) { this.state = 'failing'; this.endTimer = 1.1; }
      else if (alive === 0) { this.state = 'winning'; this.endTimer = 0.9; }
    } else if (this.state === 'failing' || this.state === 'winning') {
      this.endTimer -= dt;
      if (this.endTimer <= 0) {
        this.state = this.state === 'failing' ? 'failed' : 'won';
        this.emit(this.state);
      }
    }
  }

  // ---------- contacts ----------
  parts(c) {
    const fa = c.getFixtureA(), fb = c.getFixtureB();
    return [fa, fb, fa.getUserData() || {}, fb.getUserData() || {}];
  }

  defer(fn) {
    this.later.push(fn);
  }

  // Impact speed measured when a contact first touches: closing speed along the normal.
  impactCheck(c, old, ua, ub) {
    if (old && old.pointCount > 0) return;
    if (ua.kind !== 'egg' && ub.kind !== 'egg') return;
    const wm = c.getWorldManifold(null);
    if (!wm || !wm.points || !wm.points.length) return;
    const n = wm.normal, pt = wm.points[0];
    const A = c.getFixtureA().getBody(), B = c.getFixtureB().getBody();
    const va = A.getLinearVelocityFromWorldPoint(pt), vb = B.getLinearVelocityFromWorldPoint(pt);
    const closing = -((vb.x - va.x) * n.x + (vb.y - va.y) * n.y);
    if (closing <= 0.3) return;
    const hit = (u, uo, body, other) => {
      if (u.kind !== 'egg') return;
      const egg = u.egg;
      let v = closing;
      // a turning ring (kinematic) that drives into the egg: only RING_PUSH of the ring's own share counts
      if (RING_PUSH < 1 && other.isKinematic() && other !== this.nest) {
        const vo = other === A ? va : vb, s = other === A ? 1 : -1; // + = the surface moving into the egg
        const push = Math.min(closing, Math.max(0, s * (vo.x * n.x + vo.y * n.y)));
        v = closing - (1 - RING_PUSH) * push;
      }
      // the egg's own spin (a rolling egg slaps its end down): only SPIN_HIT of that share counts
      if (SPIN_HIT < 1 && !egg.chick) {
        const vp = body === A ? va : vb, vc = body.getLinearVelocity(), s = body === A ? 1 : -1; // + = the egg's surface turning into the other
        v -= (1 - SPIN_HIT) * Math.min(v, Math.max(0, s * ((vp.x - vc.x) * n.x + (vp.y - vc.y) * n.y)));
      }
      if (uo.kind === 'bayou') { this.bayouBump(egg, v, uo, pt); return; } // v3.7: a gator's back or a turtle's shell
      if (uo.kind === 'frog') { this.frogBump(egg, v, uo.idx, pt); return; } // v3.3: a frog's back is a soft landing
      if (uo.kind === 'puffer') { this.pufferBump(egg, v, uo.pf, pt); return; } // world 8: bouncy, or its spines
      if (uo.kind === 'egg') {
        // momentum share: lighter egg takes more of the hit
        const mo = other.getMass(), me = body.getMass();
        v = closing * (2 * mo / (mo + me)) * 0.85;
        if (egg.joint && !egg.joint.dead && (egg.joint.a === egg ? egg.joint.b : egg.joint.a).body === other) v = Math.min(v, 1); // magnet partners clack together: never a crack
      }
      if (uo.kind === 'seg' && (uo.seg.pad || uo.seg.honey)) egg.soft = true; // v3: sponge landings are always safe
      if (uo.kind === 'seg' && uo.seg.pad) {
        const sg = uo.seg;
        sg.hitT = this.t;
        sg.hitV = Math.max(v, sg.hitV * 0.5);
        if (v > 1.4) this.emit('squish', { v, x: pt.x, y: pt.y });
        v *= PAD_SOFT;
      }
      if (v > egg.impact) { egg.impact = v; egg.impactOn = uo.kind || ''; }
      if (uo.kind === 'seg' && uo.seg.ring.M.hp && v > 1.7 * this.vs && uo.seg.hitCD <= 0) {
        const sg = uo.seg;
        sg.hitCD = 0.25;
        sg.hp -= v > 4 * this.vs ? 2 : 1;
        if (sg.hp <= 0 && !sg.dying) { sg.dying = true; this.defer(() => this.breakSeg(sg, 'shatter')); }
        else if (sg.hp > 0) this.emit('glassCrack', { seg: sg });
      }
    };
    hit(ua, ub, A, B);
    hit(ub, ua, B, A);
  }

  preSolve(c, old) {
    const [fa, fb, ua, ub] = this.parts(c);
    if (this.v3Pass(ua, ub) || this.chickPass(ua, ub) || this.frogPass(ua, ub) || this.cwPass(ua, ub) || this.bayouPass(ua, ub)) { c.setEnabled(false); return; } // v3: melted ring, grate, narrow gap
    if (!fa.isSensor() && !fb.isSensor()) this.impactCheck(c, old, ua, ub);
    let egg = null, other = null, ofix = null;
    if (ua.kind === 'egg') { egg = ua.egg; other = ub; ofix = fb; }
    else if (ub.kind === 'egg') { egg = ub.egg; other = ua; ofix = fa; }
    if (ua.kind === 'shut' || ub.kind === 'shut') {
      if ((ua.kind === 'shut' ? ua : ub).gap.o > 0.5) { c.setEnabled(false); return; }
    }
    if (other && other.kind === 'thorn' && other.thorn.ext < 0.5) { c.setEnabled(false); return; }
    if (this.v3Contact(c, egg, other) || this.chickContact(c, egg, other)) return;
    if (!egg || !egg.alive || egg.saved) return;
    if (other.kind === 'barrier') { this.barrierTouch(c, egg, other.barrier); return; } // predators (v3)
    if (other.kind === 'thorn') {
      this.thornTouch(c, egg, other.thorn);
    } else if (other.kind === 'seg') {
      const seg = other.seg;
      egg.freefall = 0;
      // bounce by surface: sponge and honey are dead, wood and stone give a little back
      const eb = seg.pad || seg.honey ? PAD_BOUNCE : EGG_BOUNCE[seg.ring.mat];
      if (eb !== undefined && (ua.kind === 'egg' ? fa : fb) === egg.fix) c.setRestitution(seg.pad || seg.honey ? eb : Math.max(eb, seg.ring.M.re)); // not the bubble's own skin
      if (this.pk) this.perkSeg(c, egg); // Grip (Robo Egg): a little hold on ice
      // black fire burns through whatever ring floor the egg rests on; red fire never burns rings
      if (egg.fireKind === 'fire_black' && egg.fire > 0 && seg.alive && !seg.hardIce) {
        seg.burn += DT;
        if (seg.burn > 0.45 && !seg.dying) { seg.dying = true; this.defer(() => this.breakSeg(seg, 'burn')); }
      }
      if (egg.zap) {
        // thunder ball: the first ring the egg touches is stunned
        egg.zap = 0;
        seg.ring.stun = 2;
        const p = egg.body.getPosition();
        this.emit('zap', { egg, ring: seg.ring.i, x: p.x, y: p.y });
      }
      const h = seg.honey;
      if (h && seg.alive && egg.honey <= 0 && egg.honeyCD <= 0 && h.dry <= 0) {
        h.dry = 3.5; // the pad holds one egg, then needs a moment
        egg.honey = 2;
        this.defer(() => {
          if (!egg.alive || egg.saved) { egg.honey = 0; return; }
          const rb = seg.ring.body, lp = rb.getLocalPoint(egg.body.getPosition());
          egg.hold = { ri: seg.ring.i, x: lp.x, y: lp.y, a: egg.body.getAngle() - rb.getAngle(), pad: seg.ring.honey.indexOf(h) };
          this.emit('honey', { egg, x: egg.body.getPosition().x, y: egg.body.getPosition().y });
        });
      }
    } else if (other.kind === 'bomb') {
      const bomb = other.bomb;
      if (!bomb.lit) { bomb.lit = true; this.emit('bombLit', { bomb }); }
    }
  }

  // An egg on a thorn: the one rule of every thorn (standing: from preSolve with the contact; moving: sim/creeper.js creepTouch
  // with a stand-in contact, since a moving thorn has no fixture).
  thornTouch(c, egg, th) {
    if (!th.alive) { c.setEnabled(false); return; }
    if (egg.fire > 0) { this.defer(() => this.removeThorn(th, 'burn')); c.setEnabled(false); return; }
    if (egg.comet) { egg.comet = 0; this.defer(() => this.removeThorn(th, 'snap')); egg.safeT = 0.2; c.setEnabled(false); return; }
    if (egg.stone > 0) { this.emit('stoneHit', { egg }); this.defer(() => this.removeThorn(th, 'snap')); c.setEnabled(false); return; }
    if (egg.bubbleFix) { if (!egg.popping) { egg.popping = true; egg.safeT = 0.4; this.defer(() => { egg.popping = false; this.popBubble(egg, true); }); } c.setEnabled(false); return; }
    if (egg.golden) { egg.golden = 0; egg.safeT = 0.6; this.defer(() => this.removeThorn(th, 'snap')); this.emit('goldenSave', { egg }); c.setEnabled(false); return; }
    if (egg.safeT > 0) return;
    if (egg.icy > 0) return; // L15: frozen solid, a thorn can't get in
    if (this.pk && this.pk.id === 'lava' && !egg.chick && this.perkTake('lava', egg, { th: th.key })) { egg.safeT = 0.5; this.defer(() => this.removeThorn(th, 'burn')); c.setEnabled(false); return; } // Hot Shell: the first thorn burns away
    if (egg.chick && (th.kind === 'blunt' || this.MD.softThorns || th.baby)) { egg.peckHit = th.key + 1; return; } // predators (v3): chick pecks
    // blunt spikes (and every thorn on Easy) only crack, and stay solid; a chick has no shell
    if ((th.kind === 'blunt' || this.MD.softThorns || th.baby) && !egg.chick) { // (th.baby: the first moving thorn a player meets only shoves, sim/creeper.js)
      // one crack per touch (never the breaking one), and the spike shoves the egg off
      if (!egg.spk.has(th.key)) {
        egg.spk.add(th.key);
        if (th.mv) { this.creepBit(th); egg.safeT = Math.max(egg.safeT || 0, 1.5); } // (a moving thorn comes after the egg it shoved: time to get clear before it can crack again)
        this.defer(() => {
          if (!egg.alive || egg.saved) return;
          if (egg.cracks < 2 && !th.baby) this.crack(egg, 0, 'spike'); // blunt: cracks, never breaks
          const b = egg.body, p = b.getPosition(), t = th.ring.body.getWorldPoint(Vec2(th.tip * Math.cos(th.a), th.tip * Math.sin(th.a)));
          const dx = p.x - t.x, dy = p.y - t.y, d = Math.hypot(dx, dy) || 1, m = b.getMass() * 1.6 * this.vs;
          b.applyLinearImpulse(Vec2((dx / d) * m, (dy / d) * m), p, true);
        });
      }
      return;
    }
    if (!GRAZE.off && !egg.chick && this.thornGraze(c, egg, th)) return; // a slow touch on the flank: near miss
    if (this.pk && this.pk.id === 'dino' && this.perkTake('dino', egg)) { // Thick Shell: the first popping thorn only cracks it, and it is shoved off
      egg.safeT = 1.4; egg.spk.add(th.key); c.setEnabled(false); // long enough to be pushed clear of this thorn
      this.defer(() => {
        if (!egg.alive || egg.saved) return;
        if (egg.cracks < 2) this.crack(egg, 0, 'spike');
        const b = egg.body, p = b.getPosition(), t = th.ring.body.getWorldPoint(Vec2(th.tip * Math.cos(th.a), th.tip * Math.sin(th.a)));
        const dx = p.x - t.x, dy = p.y - t.y, d = Math.hypot(dx, dy) || 1, m = b.getMass() * 2.6 * this.vs;
        b.setLinearVelocity(Vec2(0, 0));
        b.applyLinearImpulse(Vec2((dx / d) * m, (dy / d) * m), p, true);
      });
      return;
    }
    egg.safeT = 1; // one break only
    if (th.mv) this.creepBit(th);
    this.defer(() => { egg.safeT = 0; this.breakEgg(egg, 'thorn'); });
    c.setEnabled(false);
  }

  postSolve() {}

  // Thorn grace. True = this touch is a graze: the thorn stays solid, the egg is shoved off, 'graze' is emitted once.
  // False = it breaks: the contact is at the tip, or closing faster than GRAZE.v, or a graze was given < GRAZE.cd ago.
  thornGraze(c, egg, th) {
    const same = egg.spk.has(th.key); // still the same slow touch: it may last GRAZE.hold s (pinned on it = broken)
    if (same ? egg.grazeCD < GRAZE.cd - GRAZE.hold : egg.grazeCD > 0) return false;
    const wm = c.getWorldManifold(null);
    if (!wm || !wm.points || !wm.points.length) return false;
    const rb = th.ring.body, eb = egg.body, pt = wm.points[0];
    const tip = rb.getWorldPoint(Vec2(...ringPt(th.ring, th.a, th.tip)));
    const base = rb.getWorldPoint(Vec2(...ringPt(th.ring, th.a, th.base)));
    {
      // on the tip = the egg's centre sits inside a cone over the point (manifold points snap to the thorn's corners, so they can't tell)
      const p0 = eb.getPosition(), ax = tip.x - base.x, ay = tip.y - base.y, ex = p0.x - tip.x, ey = p0.y - tip.y;
      if ((ax * ex + ay * ey) / ((Math.hypot(ax, ay) || 1) * (Math.hypot(ex, ey) || 1)) > GRAZE.tip) return false;
    }
    const ve = eb.getLinearVelocityFromWorldPoint(pt), vt = rb.getLinearVelocityFromWorldPoint(pt);
    if (th.mv && th.mv.spd > 0) { const A = rb.getAngle() + th.a, sv = th.mv.spd * Math.sign(th.mv.to - th.mv.from); vt.x -= Math.sin(A) * sv; vt.y += Math.cos(A) * sv; } // a moving thorn's own slide (sim/creeper.js)
    const p = eb.getPosition();
    let nx = p.x - pt.x, ny = p.y - pt.y; const d = Math.hypot(nx, ny) || 1; nx /= d; ny /= d; // thorn -> egg
    const closing = (vt.x - ve.x) * nx + (vt.y - ve.y) * ny;
    if (closing > GRAZE.v * this.vs) return false;
    if (same) return true;
    egg.spk.add(th.key);
    egg.grazeCD = GRAZE.cd;
    this.defer(() => {
      if (!egg.alive || egg.saved) return;
      const m = eb.getMass() * GRAZE.shove * this.vs;
      eb.applyLinearImpulse(Vec2(nx * m, ny * m), eb.getPosition(), true);
      this.emit('graze', { egg, x: pt.x, y: pt.y, nx, ny, v: Math.max(0, closing), thorn: th });
    });
    return true;
  }

  beginContact(c) {
    const [fa, fb, ua, ub] = this.parts(c);
    const pair = (k1, k2) => (ua.kind === k1 && ub.kind === k2 ? [ua, ub] : ub.kind === k1 && ua.kind === k2 ? [ub, ua] : null);
    let p;
    if ((p = pair('egg', 'orb'))) {
      const orb = p[1].orb, egg = p[0].egg;
      if (orb.alive && egg.alive && !orb.taken) { orb.taken = true; this.defer(() => this.takeOrb(egg, orb)); }
    } else if ((p = pair('egg', 'ground'))) {
      const egg = p[0].egg;
      if (egg.alive && !egg.saved) this.defer(() => this.breakEgg(egg, this.level.lava ? 'lava' : this.water ? 'surface' : 'ground')); // underwater: it bobs up past the boat and floats away
    } else if ((p = pair('egg', 'nestIn'))) {
      p[0].egg.inNest++;
    } else if ((p = pair('egg', 'egg'))) {
      const a = p[0].egg, b = p[1].egg;
      if (a.fire > 0 && b.fire <= 0 && b.stone <= 0) this.emit('scorch', { egg: b });
    } else if ((p = pair('bomb', 'ground'))) {
      /* fine */
    }
  }

  endContact(c) {
    const [, , ua, ub] = this.parts(c);
    if (ua.kind === 'egg' && ub.kind === 'thorn') ua.egg.spk.delete(ub.thorn.key);
    if (ub.kind === 'egg' && ua.kind === 'thorn') ub.egg.spk.delete(ua.thorn.key);
    if (ua.kind === 'egg' && ub.kind === 'nestIn') ua.egg.inNest = Math.max(0, ua.egg.inNest - 1);
    if (ub.kind === 'egg' && ua.kind === 'nestIn') ub.egg.inNest = Math.max(0, ub.egg.inNest - 1);
    this.v3EndContact(ua, ub);
  }

  // ---------- rules ----------
  passRing(egg, ring, p) {
    const local = wrap(Math.atan2(p.y, p.x) - ring.body.getAngle());
    let gate = null, best = 1e9;
    for (const g of ring.gaps) {
      const d = Math.abs(wrap(local - g.a));
      if (d < best) { best = d; gate = g; }
    }
    const half = gate ? gate.len / (2 * ring.r) + 0.25 : 0;
    const key = ring.i * 8 + ring.gaps.indexOf(gate);
    if (!egg.gates) egg.gates = new Set();
    if (gate && best < half && gate.x > 1 && !egg.gates.has(key) && !(this.p2.dark > 0)) { // v3.4: a blackout gate pays nothing
      egg.gates.add(key); // a gate pays once per egg, however often it bobs back through
      egg.mult = Math.min(MULT_CAP, egg.mult * gate.x);
      this.emit('gate', { egg, x: p.x, y: p.y, gx: gate.x, mult: egg.mult });
    }
    egg.freefall++;
    egg.drop = egg.freefall; // v3 crack ladder: rings passed in this fall
    if (this.fallDamage(egg, egg.drop) > 0 && this.fallDamage(egg, egg.drop - 1) === 0 && !this.landSafe(egg)) this.emit('fallWarn', { egg, x: p.x, y: p.y, rings: egg.drop });
  }

  // n = cracks to add (the crack ladder can add two at once). 3 cracks = broken.
  crack(egg, v, why = 'impact', n = 1) {
    if (!egg.alive || egg.saved || egg.chick || egg.stone > 0 || egg.guard > 0 || egg.clamp > 0 || egg.icy > 0) return; // a chick never cracks; stone, the feather, a snapping turtle's beak (v3.7) and the gecko's ice (L15) take it
    if (this.pk && this.pk.id === 'speckled' && this.perkTake('speckled', egg, { why })) { egg.crackCD = CRACK_COOLDOWN; return; } // Lucky Freckles: the first crack is shrugged off
    egg.cracks += n;
    egg.crackCD = CRACK_COOLDOWN;
    const p = egg.body.getPosition();
    if (egg.cracks >= 3) this.breakEgg(egg, why === 'impact' || why === 'meteor' ? 'impact' : why);
    else this.emit('crack', { egg, v, why, x: p.x, y: p.y, n: egg.cracks, add: n });
  }

  breakEgg(egg, why) {
    if (!egg.alive || egg.saved) return;
    if (egg.guard > 0 && !GUARD_PASS.has(why)) return; // v3 guardian feather
    if (egg.clamp > 0 && !GUARD_PASS.has(why)) return; // v3.7 held by a snapping turtle
    if ((why === 'impact' || why === 'fall') && this.pk && this.pk.id === 'pearl' && !egg.chick && this.perkTake('pearl', egg, { why })) { // Pearl Shine: the first hard landing that would break it leaves it on its last crack
      egg.cracks = 2; egg.crackCD = CRACK_COOLDOWN; egg.safeT = Math.max(egg.safeT, 0.5);
      return;
    }
    egg.alive = false;
    const b = egg.body;
    const p = b.getPosition(), vel = b.getLinearVelocity(), a = b.getAngle();
    this.emit('break', { egg, why, x: p.x, y: p.y, vx: vel.x, vy: vel.y });
    if (this.reach) this.reachBroken(egg, why, p);
    if (egg.joint) this.unMagnet(egg);
    // shell shards as physics debris
    const n = 7;
    for (let i = 0; i < n; i++) {
      const t0 = (i / n) * TAU, t1 = ((i + 1) / n) * TAU;
      const r = 0.2;
      const verts = [{ x: 0, y: 0 }, { x: r * Math.cos(t0), y: r * Math.sin(t0) }, { x: r * Math.cos(t1), y: r * Math.sin(t1) }];
      const tm = (t0 + t1) / 2;
      const sp = 1.5 + this.rand() * 2.5;
      this.addDebris('shell', verts, p.x + Math.cos(tm + a) * 0.08, p.y + Math.sin(tm + a) * 0.08, a, vel.x * 0.3 + Math.cos(tm + a) * sp, vel.y * 0.3 + Math.sin(tm + a) * sp + 1.5, (this.rand() - 0.5) * 14, 2.6, { golden: egg.golden });
    }
    this.kill.push(b);
  }

  saveEgg(egg) {
    egg.saved = true;
    const p = egg.body.getPosition();
    this.combo = this.t - this.lastSaveT < 3 ? Math.min(4, this.combo + 1) : 1;
    this.lastSaveT = this.t;
    const perfect = egg.cracks === 0;
    const pts = 100 * egg.mult * (perfect ? 2 : 1) * (egg.cometUsed === true ? 2 : 1) * this.combo;
    this.savedLog.push({ id: egg.id, t: this.t, cracks: egg.cracks, pts, mult: egg.mult, combo: this.combo, prize: egg.prize, chick: egg.chick, relay: egg.relay || 0 });
    this.emit('save', { egg, x: p.x, y: p.y, n: this.savedLog.length, pts, perfect, combo: this.combo, mult: egg.mult });
    if (this.reach) this.reachSaved(egg, p);
    if (egg.joint) this.unMagnet(egg);
    this.kill.push(egg.body);
  }

  takeOrb(egg, orb) {
    if (!orb.alive) return;
    orb.alive = false;
    this.kill.push(orb.body);
    if (!egg.alive || egg.saved) return;
    if (orb.src === 'start') this.orbsTaken++;
    const p = egg.body.getPosition();
    const t = orb.type;
    this.emit('pickup', { egg, power: t, x: p.x, y: p.y });
    if (t === 'fire_red' || t === 'fire_black') { egg.fire = POWER[t].time; egg.fireMax = egg.fire; egg.fireKind = t; if (egg.bubbleFix) this.popBubble(egg); }
    else if (t === 'fire_green') { egg.glow = 1.5; if (egg.cracks > 0) { const n = egg.cracks; egg.cracks = 0; this.emit('mend', { egg, x: p.x, y: p.y, n }); } } // v3: heals every crack
    else if (t === 'fire_gold' || t.startsWith('hatch_')) this.hatchOrb(egg, t); // v3.2: hatch orbs tint the egg
    else if (t === 'stone') this.setStone(egg, true);
    else if (t === 'bubble') this.setBubble(egg);
    else if (t === 'water') egg.water = POWER.water.time;
    else if (t === 'thunder') { egg.zap = 1; this.crack(egg, 0, 'zap'); }
    else if (t === 'thorn') this.crack(egg, 0, 'thornball');
    else if (t === 'twin') {
      const alive = this.eggs.filter((e) => e.alive && !e.saved).length;
      if (alive < this.maxEggs) {
        const r = Math.hypot(p.x, p.y) || 1;
        const nx = p.x - (p.x / r) * 0.32, ny = p.y - (p.y / r) * 0.32 + 0.1;
        const twin = this.addEgg(nx, ny, 0); // 2026-12-09 (mykee: "a World 1 level whose power-up is a cracked egg can never get 3 stars"): the twin was born cracked, so Duck Pond's "No cracks" star was lost the moment its own lesson was followed; it is born whole now
        twin.body.setLinearVelocity(egg.body.getLinearVelocity());
        this.emit('twin', { egg: twin, x: nx, y: ny });
      } else this.emit('twinFull', { egg });
    } else if (t === 'magnet') this.setMagnet(egg);
    else if (V3_POWER[t]) this.v3Power(t, egg);
    else if (t === 'frost') frostOrb(this, egg); // v3.1: the ring under the egg freezes
    else this.p2Take(egg, t); // v3.4 powers (sim/powers2.js)
  }

  setStone(egg, on) {
    egg.stone = on ? POWER.stone.time : 0;
    const K = EGG_KIND[egg.kind];
    egg.fix.setDensity((on ? POWER.stone.mass : 1) * (K ? K.m / (K.s * K.s) : 1));
    egg.body.resetMassData();
    this.emit(on ? 'stoneOn' : 'stoneOff', { egg });
  }

  // gold flame (F25): the egg hatches into a chick. It flutters (slow fall, strong drag), never
  // cracks, still dies on thorns, and counts as saved in the nest.
  hatch(egg, quiet = false) {
    egg.chick = 1;
    egg.fire = 0;
    egg.fireKind = null;
    egg.comet = egg.meteor = 0;
    egg.body.setLinearDamping(this.damping(egg));
    egg.body.setFixedRotation(true);
    egg.body.setTransform(egg.body.getPosition(), 0);
    this.chickBody(egg); // predators (v3): bigger chick
    this.chickHatched(egg, quiet); // v3.2: its kind
    if (!quiet) { const p = egg.body.getPosition(); this.emit('hatch', { egg, x: p.x, y: p.y }); }
  }

  // sideways pushes scale with the eggs' weight (gk); a chick or a bubble kept its old net weight, so it keeps the old push
  pushK(egg) {
    return egg.chick || egg.bubble > 0 ? 1 : this.gk;
  }

  damping(egg) {
    return egg.chick ? CHICK_DRAG : this.water ? WATER.drag : 0.02;
  }

  setBubble(egg) {
    if (egg.bubbleFix) { egg.bubble = POWER.bubble.time; return; }
    egg.fire = 0;
    egg.fireKind = null;
    egg.bubble = POWER.bubble.time;
    egg.bubbleFix = egg.body.createFixture({ shape: new Circle(0.38), density: 0.05, friction: 0.2, restitution: 0.5, ...filt('EGG'), userData: { kind: 'egg', egg } });
    egg.body.setLinearDamping(1.6);
    this.emit('bubbleOn', { egg });
  }

  popBubble(egg, byThorn = false) {
    if (!egg.bubbleFix) return;
    this.killFix.push([egg.body, egg.bubbleFix]);
    egg.bubbleFix = null;
    egg.bubble = 0;
    egg.safeT = 0.35;
    egg.body.setLinearDamping(this.damping(egg));
    const p = egg.body.getPosition();
    this.emit('bubblePop', { egg, x: p.x, y: p.y, byThorn });
  }

  setMagnet(egg) {
    if (egg.joint) { egg.joint.a.magnet = egg.joint.b.magnet = POWER.magnet.time; this.emit('magnetOn', { egg, other: egg.joint.a === egg ? egg.joint.b : egg.joint.a }); return; }
    const p = egg.body.getPosition();
    let best = null, bd = 2.6;
    for (const o of this.eggs) {
      if (o === egg || !o.alive || o.saved || o.joint) continue;
      const q = o.body.getPosition();
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bd) { bd = d; best = o; }
    }
    if (!best) { this.emit('magnetMiss', { egg }); return; }
    const j = this.world.createJoint(new RopeJoint({ maxLength: Math.max(POWER.magnet.len, bd), collideConnected: true }, egg.body, best.body, egg.body.getPosition()));
    egg.joint = best.joint = { j, a: egg, b: best, len: POWER.magnet.len };
    egg.magnet = best.magnet = POWER.magnet.time;
    this.emit('magnetOn', { egg, other: best });
  }

  // The magnet's pull (2026-11-20, mykee: "the force of attraction is not strong enough"). The rope alone only stopped the
  // pair drifting apart; now the two eggs really attract for the 8 s: the one behind (further in) is hauled hard toward
  // the one in front, which feels only a light tug back, so the pair is never held up by its own magnet. In the same
  // chamber they rush together and clack. Stronger the closer they are, nothing once they touch (no squeezing).
  magnetPull(J) {
    const A = J.a, B = J.b;
    if (!A.alive || !B.alive || A.saved || B.saved || A.phx || B.phx) return;
    const pa = A.body.getPosition(), pb = B.body.getPosition(), dx = pb.x - pa.x, dy = pb.y - pa.y, d = Math.hypot(dx, dy);
    const ease = Math.min(1, (d - EGG_W) / 0.2);
    if (ease <= 0) { J.pull = 0; return; }
    const ux = dx / d, uy = dy / d, ca = this.channelOf(A), cb = this.channelOf(B);
    const s = Math.max(0.6, Math.min(1.3, 1.6 / d)) * ease * this.g0;
    let ka = ca === cb ? MAGNET.same : ca < cb ? MAGNET.pull : MAGNET.lead, kb = ca === cb ? MAGNET.same : cb < ca ? MAGNET.pull : MAGNET.lead;
    // an egg already moving toward its partner at vmax is not pushed any faster: hauled through a gap it would land harder
    // than a plain fall and crack (CRACK_V 6), which a helping power must never do
    const va = A.body.getLinearVelocity(), vb = B.body.getLinearVelocity();
    if (va.x * ux + va.y * uy > MAGNET.vmax) ka = 0;
    if (-(vb.x * ux + vb.y * uy) > MAGNET.vmax) kb = 0;
    A.body.applyForceToCenter(Vec2(ux * s * ka * A.body.getMass(), uy * s * ka * A.body.getMass()), true);
    B.body.applyForceToCenter(Vec2(-ux * s * kb * B.body.getMass(), -uy * s * kb * B.body.getMass()), true);
    J.pull = s / this.g0; J.ka = ka; J.kb = kb; // for the look (render/magnet.js)
  }

  unMagnet(egg) {
    const J = egg.joint;
    if (!J) return;
    // a joint dies with either body; destroy it only while both ends still exist
    if (J.a.body && J.b.body && J.a.alive && J.b.alive && !J.dead) this.world.destroyJoint(J.j);
    J.dead = true;
    for (const e of [J.a, J.b]) if (e.joint === J) { e.joint = null; e.magnet = 0; }
    this.emit('magnetOff', { egg });
  }

  removeThorn(th, how) {
    if (!th.alive) return;
    if (th.mv && how !== 'snip') { // a moving thorn (sim/creeper.js) is cut back to its stub and grows back; only Thorn Snips take it for good
      if (!this.creepLive(th.mv)) return;
      this.creepCut(th);
    } else {
      th.alive = false;
      this.killFix.push([th.ring.body, th.fix]);
    }
    const b = th.ring.body;
    const wp = b.getWorldPoint(Vec2(((th.base + th.tip) / 2) * Math.cos(th.a), ((th.base + th.tip) / 2) * Math.sin(th.a)));
    this.emit(how === 'burn' ? 'thornBurn' : 'thornSnap', { x: wp.x, y: wp.y, thorn: th });
    if (how === 'snap') {
      const hw = 0.11;
      this.addDebris('thorn', [{ x: -hw, y: 0 }, { x: hw, y: 0 }, { x: 0, y: th.h }], wp.x, wp.y, b.getAngle() + th.a - Math.PI / 2, (this.rand() - 0.5) * 3, 2.5, (this.rand() - 0.5) * 10, 2.2, { mat: th.ring.mat });
    }
  }

  burstVault() {
    // level-clear finale: the vault blows apart
    for (const ring of this.rings) {
      for (const s of ring.segs) {
        if (!s.alive) continue;
        if (this.rand() < 0.5) this.breakSeg(s, 'blast', true);
        else { s.alive = false; this.killFix.push([ring.body, s.fix]); }
      }
      for (const th of ring.thorns) if (th.alive) { th.alive = false; this.killFix.push([ring.body, th.fix]); }
    }
    for (const o of this.orbs) if (o.alive) { o.alive = false; this.kill.push(o.body); }
    this.emit('vaultBurst', {});
  }

  breakSeg(seg, how, quiet = false) {
    if (!seg.alive) return;
    seg.alive = false;
    const ring = seg.ring, b = ring.body;
    this.killFix.push([b, seg.fix]);
    const am = (seg.a0 + seg.a1) / 2;
    const wa = b.getAngle() + am;
    const r = ring.r;
    const x = r * Math.cos(wa), y = r * Math.sin(wa);
    // thorns sitting on this segment go with it
    for (const th of ring.thorns) {
      if (th.alive && wrap(th.a - am) > seg.a0 - am - 0.02 && wrap(th.a - am) < seg.a1 - am + 0.02) this.removeThorn(th, 'snap');
    }
    const half = (seg.a1 - seg.a0) / 2;
    const ri = r - RING_TH / 2, ro = r + RING_TH / 2;
    const loc = (rad, ang) => ({ x: rad * Math.cos(ang) - r, y: rad * Math.sin(ang) });
    const verts = [loc(ri, -half), loc(ro, -half), loc(ro, half), loc(ri, half)];
    const out = how === 'blast' ? 3.5 : 0.6;
    if (quiet && how === 'blast') { // the level-clear burst: every piece its own speed and spin, so the vault scatters instead of swelling as dotted circles; under water (hardly any gravity) the pieces are gone in a second
      const sp = out * (0.55 + 1.1 * this.rand()), ja = wa + (this.rand() - 0.5) * 0.9;
      this.addDebris(ring.mat, verts, x, y, wa, Math.cos(ja) * sp, Math.sin(ja) * sp + 1 * this.gy, (this.rand() - 0.5) * 12, this.water ? 0.9 + 0.5 * this.rand() : 2.8, { mat: ring.mat });
    } else
    this.addDebris(how === 'burn' ? 'char' : ring.mat, verts, x, y, wa, Math.cos(wa) * out + (this.rand() - 0.5), Math.sin(wa) * out + 1, (this.rand() - 0.5) * 6, how === 'burn' ? 1.6 : 2.8, { mat: ring.mat });
    if (!quiet) this.emit(how === 'burn' ? 'segBurn' : how === 'blast' ? 'segBlast' : 'segBreak', { x, y, mat: ring.mat });
  }

  explode(bomb) {
    bomb.alive = false;
    const p = bomb.body.getPosition();
    const R = 1.35;
    this.kill.push(bomb.body);
    this.emit('explode', { x: p.x, y: p.y, R });
    for (const ring of this.rings) {
      const a = ring.body.getAngle();
      for (const s of ring.segs) {
        if (!s.alive || s.hardIce) continue; // v3.2: only the pick chick breaks hard ice
        const am = a + (s.a0 + s.a1) / 2;
        if (Math.hypot(ring.r * Math.cos(am) - p.x, ring.r * Math.sin(am) - p.y) < R) this.breakSeg(s, 'blast');
      }
    }
    const push = (body, k) => {
      const q = body.getPosition();
      const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 0.01;
      if (d > R * 1.6) return d;
      const f = (1 - d / (R * 1.6)) * k * body.getMass();
      body.applyLinearImpulse(Vec2((dx / d) * f, (dy / d) * f + f * 0.3), q, true);
      return d;
    };
    for (const egg of this.eggs) {
      if (!egg.alive || egg.saved) continue;
      if (egg.honey > 0) { egg.honey = 0; egg.hold = null; egg.honeyCD = 1; } // the blast tears it off the pad
      const d = push(egg.body, 9);
      if (d < 1.0) this.crack(egg, 5, 'blast');
    }
    for (const r of this.rocks) if (r.alive) push(r.body, 6);
    for (const b of this.bombs) if (b.alive && !b.lit && Math.hypot(b.body.getPosition().x - p.x, b.body.getPosition().y - p.y) < R) { b.lit = true; b.fuse = 0.25; const q = b.body.getPosition(); this.emit('bombLit', { x: q.x, y: q.y, chain: true }); }
  }

  // ---------- predators (v3): snakes, barriers, eagle, chick pecks, danger cue ----------
  // level.snake {delay, speed, a, len, size, kind, skin} or an array of them (SNAKE_KIND); level.barriers [{ring, a}]; level.eagle
  // {delay, every}. All state lives in plain objects that
  // predState() copies, so rewind and the planner stay exact.
  get snake() { return this.snakes.find((s) => !s.gone) || null; } // v2 callers: the first live snake

  buildPredators(L) {
    const P = (this.PM = PRED[this.mode]);
    this.snakes = [];
    this.barriers = [];
    this.eagle = null;
    this.danger = 0;
    const list = this.guardList(L) || (!L.snake ? [] : Array.isArray(L.snake) ? L.snake : [L.snake]); // (Guard the Nest: every wave's raiders, sim/guard.js holds the later waves back)
    // skins: the spec's, the kind's, else by index (offset by level) so two snakes never share one
    const used = new Set(list.map((S) => S.skin || (SNAKE_KIND[S.kind] || {}).skin).filter(Boolean));
    let si = ((L.id || 6) - 6 + 400) % 4;
    list.forEach((S, i) => {
      const K = SNAKE_KIND[S.kind] || {};
      let skin = S.skin || K.skin;
      if (!skin) { for (let j = 0; j < 4 && used.has(SNAKE_SKINS[si % 4]); j++) si++; skin = SNAKE_SKINS[si++ % 4]; used.add(skin); }
      this.snakes.push(this.makeSnake(S, i, list.length, skin, P));
    });
    this.clashCD = 0; this.clashN = 0; this.predPts = 0;
    // a wooden wall on the floor of the channel just inside `ring`, turning with it (G14)
    for (const B of L.barriers || []) {
      const ring = this.rings[B.ring];
      if (!ring) continue;
      const base = ring.r - RING_TH / 2 + 0.01, inner = B.ring ? this.rings[B.ring - 1].r + RING_TH / 2 + 0.08 : 0;
      const h = Math.min(0.75, base - inner), w = 0.16, a = deg(B.a || 0), top = base - h;
      const p = (rad, ang) => Vec2(rad * Math.cos(ang), rad * Math.sin(ang));
      const bar = { ring: B.ring, a, h, w, base, alive: true, melt: 0, burn: 0, fire: 0, venom: 0, fix: null };
      bar.fix = ring.body.createFixture({
        shape: new Polygon([p(base, a - w / 2 / base), p(base, a + w / 2 / base), p(top, a + w / 2 / top), p(top, a - w / 2 / top)]),
        friction: 0.7, restitution: 0.05, ...filt('RING'), userData: { kind: 'barrier', barrier: bar },
      });
      this.barriers.push(bar);
    }
    this.EM = EAGLE_MODE[this.mode];
    if (L.eagle) this.makeEagle(L.eagle, (L.seed || 7) % 2 ? 1 : -1);
  }
  // the eagle from its spec ({ every, delay }), sweeping in from off screen high on side sd: buildPredators, and the co-op
  // visitor (addEagle)
  makeEagle(spec, sd) {
    {
      const R = this.outerR, L = { eagle: spec }; // it sweeps in from off screen, high on one side
      this.eagle = {
        every: ((L.eagle.every ?? 10) * EAGLE_AGGRO) / this.ag, phase: 'away', t: L.eagle.delay ?? 6, next: 0, x: sd * (R + 9), y: R + 4, vx: -sd * 6, vy: -1, face: -sd, bank: 0,
        tk: null, tid: 0, tph: 0, tx: 0, ty: 0, dtx: 0, dty: 0, mx: 0, my: 0, cx: 0, cy: 0, side: 1, lk: 0, dur: 1, reach: 0, exp: 0, res: null,
        carry: null, cid: 0, ctype: null, ct: 0, ox: 0, oy: 0, yx: 0, yy: 0, dzx: 0, dzy: 0, dk: '', dropId: 0, dropT: 0, dropArm: 0, idle: 0, n: 0, end: null, scr: 0, last: null, sx: 0, sy: 0,
      };
    }
  }

  // one villain snake from its spec (i: its id, n: how many the level has): buildPredators, and the co-op raiders (addRaider)
  makeSnake(S, i, n, skin, P = this.PM || PRED[this.mode]) {
    const size = S.size || 1, K = SNAKE_KIND[S.kind] || {}, list = { length: n };
    return {
        id: i, size, rad: this.outerR + 1.0, a: Math.PI / 2 + deg(S.a ?? [0, 125, -125][i % 3]), speed: (S.speed || 0.55) * P.snake * (K.speed || 1) * this.ag,
        wait: (S.delay ?? 3 + i * 5) / this.ag, len: (S.len || 1.7) * 3.4 * size * (K.len || 1), pts: [], mouthOpen: 0, eaten: 0, inside: false,
        gone: 0, tgt: 0, mood: null, moodT: 0, blocked: 0, spit: null, duel: null, drowsy: 0,
        kind: SNAKE_KIND[S.kind] ? S.kind : 'classic', skin, venomK: K.venom || 1, backK: K.back || 1,
        stun: 0, back: 0, knock: 0, flee: -1, lw: 0, strike: 0, lunge: 0, odo: 0, shove: 0, hurt: '', rival: 0, rivalD: 0, rivalId: -1,
        carried: false, carryX: 0, carryY: 0, held: 0, // the eagle's talons (carryStep)
        brain: SNAKE_BRAIN[S.brain] ? S.brain : list.length < 2 ? 'hunter' : size >= 1.3 ? 'bruiser' : size <= 0.85 ? 'sneak' : i ? 'greedy' : 'hunter', // 0.8.21 own brains (SNAKE_BRAIN)
        side: S.side ?? (list.length < 2 ? 0 : i % 2 ? -1 : 1), jam: 0, shun: 0, shunT: 0, // its way round (0: the nearest gap, as before), time stuck behind another snake, the prey it gave up for now
        fz: 0, fzCd: 0, fzFall: 0, fzC: -1, fzR: 0, fzA: 0, fzL: 0, fzGr: 0, fzGa: 0, fzD: 0, fzM: -1, fzHR: 0, fzHA: 0, fzN: 0, vsF: 0, vsC: 0, // FURY (sim/fury.js): its anger, cool-down, fall, channel, the gap it was about to enter, the gap it heads for, its nearest way through, its last hole, spits; vsF: a fury rear-up's length (0: the spitter's own clock); vsC: it spits at thorns (furyBrawl)
        vsT: SPIT.every, vsK: -1, vsR: 0, vsA: 0, // spitter: next spit, phase time (-1 idle), target ring and its local angle // clash daze (s), backing off (s), knock-back left (m), fleeing a won level (s)
    };
  }
  // 2026-12-10 co-op VILLAIN SWAP (mykee 07:24: "introduce villains in the co-op"): a snake flung in from the other
  // player's half. It comes in from outside at angle `ang` (radians) and raids like any snake; `stay` s on it gives up
  // and leaves (S.quit: snakeEnd), with or without an egg
  addRaider(spec = {}) {
    if (!this.PM) this.PM = PRED[this.mode];
    const id = this.snakes.reduce((m, q) => Math.max(m, q.id), -1) + 1, used = new Set(this.snakes.filter((q) => !q.gone).map((q) => q.skin));
    const skin = spec.skin || SNAKE_SKINS.find((k) => !used.has(k)) || SNAKE_SKINS[id % 4];
    const S = this.makeSnake({ delay: 0, brain: 'hunter', ...spec }, id, 1, skin);
    if (spec.ang != null) S.a = spec.ang;
    S.visit = spec.stay || 0; this.snakes.push(S); return S;
  }
  // 2026-12-10 co-op (mykee 08:17: "why do we have to include only snakes"): the eagle flung in from the other half. It
  // hunts like the levels' eagle (the same rules), for `stay` s, then flies off; a vault with its own eagle is left alone
  addEagle(spec = {}) {
    if (this.eagle) return null;
    if (!this.EM) this.EM = EAGLE_MODE[this.mode];
    this.makeEagle({ every: spec.every ?? 7, delay: spec.delay ?? 0.6 }, spec.side || (this.rand() < 0.5 ? -1 : 1));
    this.eagle.visit = spec.stay || 12;
    return this.eagle;
  }

  predStep(dt) {
    const end = this.state !== 'play';
    this._so = null; // (snakeOthers: the other villains as they stand this step)
    if (this.state === 'winning' || this.state === 'won') this.eagleFlee?.(); // the eagle's own code flies it off
    for (const S of this.snakes) {
      if (S.gone) continue;
      if (S.visit > 0 && !S.quit && (S.visit -= dt) <= 0) S.quit = true; // (a co-op raider's visit is over: addRaider)
      if (S.carried) { this.carryStep(S); continue; } // in the eagle's talons
      if (S.held) this.snakeDrop(S);
      this.trailPin(S);
      if (end || S.quit) this.snakeEnd(S, dt); else this.snakeStep(S, dt); // (S.quit: 0.8.21 Guard the Nest, a snake that gave up flees)
    }
    if (!end) this.clashStep(dt);
    else this.salEndStep(dt); // v3.2: the salamander dives (win) or grins (loss); in play boss.js v31Step drives it
    this.guardStep(dt); // 0.8.23 Guard the Nest: the waves, lost eggs, the win and the loss (sim/guard.js)
    this.seaStep(dt, end); // v3.3: octopus and fish schools
    this.menaceStep(dt); // 0.8.19 the menace engine first: heat, tokens, the breather
    this.thiefStep(dt); // v3.6: the weasel and the rats (sim/thieves.js)
    this.bandStep(dt); // 0.8.17 bandit
    this.kitStep(dt); // 0.8.18 kits
    this.reefStep(dt, end); // world 8: hermit crabs, puffers, jellyfish, the King Crab
    for (const b of this.barriers) if (b.alive && b.fire && (b.burn += dt / BURN_T) >= 1) this.removeBarrier(b, 'burn');
    if (this.eagle) this.eagleStep(dt); // after the level ends it flees (win) or gloats (loss)
    this.peckStep(dt);
    this.dangerStep();
  }

  // stone, rock skin and the guardian feather: snakes recoil, the eagle bounces off
  armored(egg) {
    return egg.stone > 0 || egg.rockskin > 0 || egg.guard > 0 || egg.bulk > 0; // v3.2: a puffed bulk chick too
  }
  snakeProof(egg) { return this.armored(egg) || egg.fire > 0 || egg.octo > 0 || egg.hc > 0; } // a flaming egg is no snack either, nor one an octopus holds

  // Snake (F26, G10-G13): enters from above the vault and hunts (chicks first, armoured eggs last). It
  // moves along channels and crosses a ring only through an open gap lined up with its head, so turning
  // rings holds it back. A barrier in its way stops it until venom melts it. Body = trail of its head (trailPt).
  // In range of its prey it coils (STRIKE_T), then bites; a protected egg (armour or fire) sends it backing off.
  snakeStep(S, dt) {
    const n = this.rings.length, br = 0.2 * S.size; // body radius (drawn thick x2)
    S.mouthOpen = Math.max(0, S.mouthOpen - dt * 1.5);
    S.lunge = Math.max(0, S.lunge - dt * 2.5);
    if (S.moodT > 0 && (S.moodT -= dt) <= 0) {
      if (S.mood === 'chew') { S.mood = 'grin'; S.moodT = 1.2; }
      else S.mood = null;
    }
    if (S.knock > 0) { const d = Math.min(S.knock, 3 * dt); S.knock -= d; if (this.snakeBack(S, d) < d - 1e-6) S.knock = 0; } // clash: shoved back fast (its tail at another body: no further, snakeBack)
    if (S.shove) this.shoveStep(S, dt);
    if (this.snakeCrowd() && S.inside && S.pts.length > 4 && !(S.knock > 0)) { // 0.8.21 a turning ring drags another snake's body into it: it flinches back along its own body (dazed or not)
      const h = S.pts[0], m = this.snakeBody(S, h.x, h.y, 1);
      if (m && m.d < SNAKE_BODY * (S.size + m.O.size) * 0.8) {
        const q = S.pts[2];
        if (Math.hypot(q.x - m.q.x, q.y - m.q.y) > m.d + 1e-4 && this.snakeBack(S, Math.max(0.6, S.speed * 1.5) * dt) > 0) { S.strike = 0; if (!(S.stun > 0)) { S.mood = 'shock'; S.moodT = 0.3; } return; } // (its tail held by a body behind it: it steps its head aside instead, the wall rule below)
      }
    }
    if (S.drowsy > 0) S.drowsy -= dt; // venom in it (a duel): slow, and it cannot bite
    if (S.duel && (S.stun > 0 || S.knock > 0)) S.duel = null; // something hit it in the middle of a duel
    if (S.stun > 0) { S.stun -= dt; return; } // dazed
    if (S.duel) { this.duelStep(S, dt); return; }
    if (S.rival > 0) { S.rival -= dt; S.strike = 0; S.blocked = 0; S.mouthOpen = Math.max(S.mouthOpen, 0.55 + 0.45 * Math.sin(this.t * 9)); return; } // face-off with the salamander
    if (S.back > 0) { S.back -= dt; const d = 0.5 * S.speed * dt; if (this.snakeBack(S, d) < d - 1e-6) S.back = 0; S.blocked = 0; return; } // backing off, head still forward; its tail meets a body: it stops backing there (snakeBack)
    if (S.spit) { this.spitStep(S, dt, br); return; }
    if (S.vsF) { if (S.vsK >= 0) { const spat = S.vsK >= S.vsF; this.venomOn(S, dt); if (!spat || this.level.rule !== 'brawl') return; } else this.furyOff(S); } // FURY: rearing up and spitting (sim/fury.js); cut short: the token goes back. 2026-12-18 (mykee on 0.8.40, the Brawl: an angry snake "is stuck there for a couple of seconds"): once the glob is out it moves on while it flies
    if (S.wait > 0) { S.wait -= dt; if (S.wait <= 0) S.dazeW = 0; return; }
    if (!S.inside) {
      if (this.snakeCrowd()) for (let k = 0; k < 8; k++) { // 0.8.21 it comes down beside the others, never through one
        const m = this.snakeBody(S, S.rad * Math.cos(S.a), S.rad * Math.sin(S.a), 1.5); if (!m) break;
        S.a += (wrap(S.a - Math.atan2(m.q.y, m.q.x)) >= 0 ? 1 : -1) * 0.22;
      }
      S.inside = true; this.emit('snakeIn', { id: S.id });
    }
    const hc = this.chAt(S.rad);
    const hx = S.rad * Math.cos(S.a), hy = S.rad * Math.sin(S.a);
    const BR = SNAKE_BRAIN[S.brain] || SNAKE_BRAIN.hunter;
    if (S.shunT > 0) S.shunT -= dt;
    let egg = null, best = 1e9;
    for (const e of this.p2Prey()) { // v3.4: the decoy first; shrunk eggs are lost from view
      const c = this.channelOf(e);
      if (c >= n) continue; // falling to the nest: out of reach
      const p = e.body.getPosition();
      let d = Math.abs(c - hc) * 10 + Math.abs(wrap(Math.atan2(p.y, p.x) - S.a));
      if (e.decoy) d -= 200;
      else if (e.chick) d += BR.chick; // bait (I2); not to a greedy one (0.8.21)
      else if (this.snakeProof(e)) d += 40;
      if (this.snakes.some((o) => o !== S && !o.gone && o.tgt === e.id)) d += BR.spread; // spread out
      if (S.shunT > 0 && S.shun === e.id) d += 60; // it gave this one up for now (another snake was in the way)
      if (d < best) { best = d; egg = e; }
    }
    S.tgt = egg ? egg.id : 0;
    if (!egg || this.channelOf(egg) !== hc) S.strike = 0;
    if (S.kind === 'spitter' && this.venomStep(S, dt, hc, egg)) return;
    const mid = (c) => (c >= n ? this.outerR + 0.35 : c === 0 ? this.rings[0].r * 0.45 : (this.rings[c - 1].r + this.rings[c].r) / 2);
    const edge = RING_TH / 2 + br * 0.7;
    const lo = hc > 0 ? this.rings[hc - 1].r + edge : 0, hi = hc < n ? this.rings[hc].r - edge : 1e9;
    let ga = S.a + 0.6 * (S.side || 1), gr = mid(hc), thru = false, pace = 1; // nothing to hunt: slither along the channel (its own way round)
    const fz = {}; // what FURY sees this step (sim/fury.js furyStep)
    if (egg) {
      const p = egg.body.getPosition(), ec = this.channelOf(egg);
      if (ec === hc) {
        fz.same = 1;
        ga = Math.atan2(p.y, p.x);
        gr = clamp(Math.hypot(p.x, p.y), lo, hi);
        const d = Math.hypot(p.x - hx, p.y - hy), reach = 0.28 + br + (egg.chick ? CHICK_R - 0.24 : 0);
        S.mouthOpen = Math.max(S.mouthOpen, clamp(1.6 - d, 0, 1));
        // strike: in range it holds still and coils (STRIKE_T), then lunges; an egg that rolls away is spared
        if (S.strike > 0 || d < reach + STRIKE_R) {
          if (d > reach + STRIKE_R + 0.15) S.strike = 0;
          else if (S.drowsy > 0) { S.strike = 0; return; } // drowsy: it sways in front of its prey and cannot bite
          else if ((S.strike += dt) < STRIKE_T) return;
        }
        if (S.strike >= STRIKE_T) {
          S.strike = 0;
          if (this.warpStrike('snake', S)) return; // v3.4: a warp gate swallows it as it lunges
          if (egg.decoy) this.decoyBite(S); // v3.4: wood!
          else if (this.snakeProof(egg)) {
            // too hard to bite: a clear hit, then it backs off along its own body for a while, still facing the egg
            S.back = BACK_T * this.PM.back * S.backK; S.mood = 'ouch'; S.moodT = 0.7; S.mouthOpen = 0;
            this.snakeBack(S, 0.12);
            this.emit('snakeRecoil', { x: (p.x + hx) / 2, y: (p.y + hy) / 2, id: S.id });
          } else {
            if (egg.chick) this.chickFlee(egg, 'snake'); // the bait flaps free: it costs an egg, never a star
            else this.breakEgg(egg, 'snake');
            S.eaten++; S.mouthOpen = 1; S.wait = 1.4; S.mood = 'chew'; S.moodT = 0.8;
            this.emit('snakeEat', { x: p.x, y: p.y, id: S.id, chick: !!egg.chick });
          }
          S.lunge = 1; // presentation: the head darts forward and settles
          return;
        }
      } else {
        const ring = this.rings[ec < hc ? hc - 1 : hc], ra = ring.body.getAngle();
        let gap = null, gd = 1e9;
        // (2026-12-14: a hole's last sliver kept open by an egg resting on it is no way in: too narrow for its head, it lay
        // in front of it for good, never shut out, never furious. Guard the Nest's sealed nest, Easy)
        for (const g of [...ring.gaps.filter((x) => this.snakeGap(x)), ...this.venomHoles(ring).filter((h) => h.len > br * 1.2 + 0.1)]) {
          if (this.snakes.length > 1 && this.gapTaken(S, ring, g)) continue; // 0.8.21 another snake's body lies in it
          const w = wrap(ra + g.a - S.a), d = Math.abs(w), dd = (S.side && d > 0.25 ? d * (Math.sign(w) === S.side ? 0.6 : 1.5) : d) + (S.gav && S.gav.until > this.t && S.gav.ri === ring.i && Math.abs(wrap(g.a - S.gav.a)) < 0.05 ? 3.5 : 0); // (0.8.21) a gap on its own way round counts as nearer; (2026-12-14) one it was jammed in counts as far for a while (guard.js)
          if (dd < gd) { gd = dd; gap = g; }
        }
        if (gap) gd = Math.abs(wrap(ra + gap.a - S.a));
        gr = clamp(mid(hc), lo, hi);
        fz.ri = ec < hc ? hc - 1 : hc;
        S.gq = gap ? { ri: ring.i, a: gap.a } : null;
        if (gap) {
          ga = ra + gap.a;
          // through only while the gap lines up with the head; otherwise back into the channel
          if (gd < (gap.len - br * 1.2) / (2 * ring.r)) { gr = ec < hc ? ring.r - 0.3 : ring.r + 0.3; thru = true; }
          fz.gap = gap; fz.thru = thru;
        } else if (ring.gaps.some((x) => this.snakeGap(x))) { // another snake lies in the only way through: wait for it
          // 2026-12-13 (the Villain Brawl, now a road level: the second snake stood stock still 7 s while the first lay in the
          // door; "it never stands idle"): it waits pacing to and fro in front of that gap, as a snake kept out by a sealed ring
          fz.wait = 1; pace = PROWL.pace;
          let g0 = null, d0 = 1e9; for (const x of ring.gaps) if (this.snakeGap(x)) { const d = Math.abs(wrap(ra + x.a - S.a)); if (d < d0) { d0 = d; g0 = x; } }
          const W = S.wq || (S.wq = { dir: S.side || 1 }), span = Math.min(PROWL.arc, PROWL.len / Math.max(S.rad, 0.5)), off = wrap(S.a - (ra + g0.a));
          if (off * W.dir > span) W.dir = -W.dir;
          ga = S.a + W.dir * 0.5;
        }
        else {
          fz.shut = 1;
          // 0.8.23 SEALED (mykee 2026-12-03 17:23, level 7: "the snake was completely stuck ... not moving at all"): every
          // way through this ring is a thorn curtain, a shut door or a grate. It never stands idle: it paces along the
          // ring in front of the nearest sealed gap, and each time it passes it noses up to it and hisses at what keeps it out.
          // Two snakes kept out never prowl at one gap while there is another (2026-12-04, the Villain Brawl: "two snakes
          // moving exactly alike" is a defect): the gap an earlier snake (by id) prowls at is not its own; all taken, the nearest.
          const P = S.prowl || (S.prowl = { dir: S.side || 1, hiss: 0, cd: 0.5 });
          const theirs = (k) => this.snakes.some((O) => O !== S && O.id < S.id && !O.gone && O.prowl && O.prowl.ri === ring.i && O.prowl.gi === k && O.prowl.at > this.t - 0.25);
          let sg = null, sd = 1e9;
          for (const free of [true, false]) { ring.gaps.forEach((g, k) => { if (free && theirs(k)) return; const d = Math.abs(wrap(ra + g.a - S.a)); if (d < sd) { sd = d; sg = g; } }); if (sg) break; }
          fz.sg = sg;
          P.ri = ring.i; P.gi = sg ? ring.gaps.indexOf(sg) : -1; P.at = this.t;
          P.cd -= dt; pace = PROWL.pace;
          if (!sg) ga = S.a + 0.6 * P.dir; // a ring with no opening at all: round and round
          else if (P.hiss > 0) {
            P.hiss -= dt; ga = ra + sg.a; gr = ec < hc ? lo : hi;
            S.mouthOpen = Math.max(S.mouthOpen, 0.55 + 0.4 * Math.sin(this.t * 11));
          } else {
            const span = Math.min(PROWL.arc, PROWL.len / Math.max(S.rad, 0.5)), off = wrap(S.a - (ra + sg.a));
            if (off * P.dir > span) P.dir = -P.dir;
            ga = S.a + P.dir * 0.5;
            if (Math.abs(off) < 0.08 && P.cd <= 0) { P.hiss = PROWL.hiss; P.cd = PROWL.every; this.emit('snakeProwl', { x: hx, y: hy, id: S.id, kind: sg.curtain ? 'curtain' : sg.grate ? 'grate' : 'door' }); }
          }
        }
      }
    }
    // 0.8.21 another snake's body is a wall
    const nb = this.snakeCrowd() ? this.snakeBody(S, hx, hy, 1.3) : null;
    // OUTSIDE, CLEAR OF ANOTHER'S BODY (2026-12-04, the trail's Brawl: the hunter stood at the door its venom melted, bound
    // for the far one, while the greedy one went in through it, the greedy one's body sliding under its head for four
    // seconds; "two creatures overlapping is a bug"): outside the vault a snake not diving through a gap that finds another
    // snake's body under its head steps its head away from it first.
    if (hc >= n && !thru && nb && !nb.O.other && nb.d < SNAKE_BODY * (S.size + nb.O.size)) {
      const ux = hx - nb.q.x, uy = hy - nb.q.y, k = 0.5 / (Math.hypot(ux, uy) || 1), tx = hx + ux * k, ty = hy + uy * k;
      ga = Math.atan2(ty, tx); gr = clamp(Math.hypot(tx, ty), lo, hi);
    }
    // A GUARDIAN'S PERCH is no road (2026-12-04, the trail's Brawl: a snake following its door round the outside crawled into
    // the Boom guardian's branch; "two creatures overlapping is a bug"): outside the vault a snake never crawls across a
    // live guardian's perch or branch as drawn (powers2.js p2PerchArcs). A way that would cross one goes round the other
    // way; one prowling up to it turns back there.
    const perch = hc >= n && this.rogues && this.rogues.length ? this.p2PerchArcs(Math.max(S.rad, this.outerR), 0.29 * (S.size || 1)) : null;
    const onPerch = (a) => perch.some((A) => { const d = wrap(a - A.c); return d > A.lo && d < A.hi; });
    if (perch && perch.length) {
      const w = wrap(ga - S.a);
      let cross = false; for (let k = 1; k <= 24 && !cross; k++) cross = onPerch(S.a + (w * k) / 24);
      if (cross && !onPerch(S.a)) { ga = S.a - Math.sign(w) * 0.5; if (fz.shut && S.prowl) S.prowl.dir = -Math.sign(w) || S.prowl.dir; }
    }
    const fzK = this.level.rule === 'brawl' && S.fz >= FURY.show && !(S.drowsy > 0) && !(S.vsK >= 0) && !(S.fzCd > 0) ? 1 + FURY.dash * clamp((S.fz - FURY.show) / (1 - FURY.show), 0, 1) : 1; // 2026-12-18 (mykee: an angry snake "is not moving fast enough"): its anger shows in its pace too
    const sp = S.speed * pace * fzK * (S.drowsy > 0 ? DUEL.slow : 1) * dt, ar = Math.max(S.rad, 0.3);
    let da = clamp(wrap(ga - S.a), -sp / ar, sp / ar);
    if (perch && perch.length && onPerch(S.a + da) && !onPerch(S.a)) da = 0;
    const bar = this.barrierAt(S, hc, da, br);
    if (bar) { da = 0; if (!bar.venom) this.startSpit(S, bar); }
    const r0 = S.rad, a0 = S.a;
    if (hc >= n) { // outside the vault there is room: they stack, the first comer lowest, and queue for the gap
      if (thru && this.snakeCrowd()) { // it dives for the gap only when no other snake is at the gap's mouth
        const R = this.rings[n - 1].r + 0.3, m = this.snakeBody(S, R * Math.cos(S.a), R * Math.sin(S.a), 1.2);
        if (m && m.d < SNAKE_BODY * (S.size + m.O.size) + 0.15) { thru = false; gr = mid(hc); }
      }
      if (!thru) for (const O of this.snakes) {
        if (O === S || O.id > S.id || O.gone || !O.inside || O.flee >= 0) continue;
        if (O.pts.some((q, i) => i % 2 === 0 && q.r > lo - 0.3 && Math.hypot(q.x - hx, q.y - hy) < 2.4)) gr += SNAKE_BODY * (S.size + O.size) + 0.1;
      }
    } else if (nb && !thru && Math.abs(nb.q.r - S.rad) < 0.9) { // in a channel: keep to the free side of it
      gr = clamp(mid(hc) + (nb.q.r - S.rad + (nb.O.id - S.id) * 1e-3 < 0 ? 1 : -1) * SNAKE_LANE, lo, hi);
    }
    let nr = S.rad + clamp(gr - S.rad, -sp, sp), na = S.a + da, jam = false;
    if (nb) {
      // a move is free when it brings the head no nearer to any body it is already too near (2026-12-05: by the nearest
      // body only, a head squeezed between two snakes outside the vault edged away from one into the other, Guard the Nest)
      const need = SNAKE_BODY * (S.size + nb.O.size), now = this.snakeBodies(S, hx, hy, 2), free = (r, a) => this.snakeBodies(S, r * Math.cos(a), r * Math.sin(a), 2).every(({ O, d }) => { const o = now.find((m) => m.O === O); return d >= SNAKE_BODY * (S.size + O.size) || (o && d > o.d + 1e-5); });
      if (!free(nr, na)) {
        if (free(nr, S.a)) na = S.a; // slide along it: sideways into its lane only
        else if (free(S.rad, na)) nr = S.rad; // or along the channel only
        else { nr = S.rad; na = S.a; jam = true; }
      }
      if (jam || (nb.d < need + 0.12 && Math.abs(nr - S.rad) + Math.abs(wrap(na - S.a)) * ar < sp * 0.3)) {
        S.jam += dt;
        S.mouthOpen = Math.max(S.mouthOpen, 0.5 + 0.4 * Math.sin(this.t * 11)); // it hisses at the one in its way
        const O = nb.O;
        if (!O.other && S.brain === 'bruiser' && O.size < S.size && nb.i < 10 && !(O.knock > 0) && S.jam > 0.35) { // the big one barges the small one's head out of its way
          O.knock = 0.9; O.stun = Math.max(O.stun, 0.6); O.mood = 'shock'; O.moodT = 0.6; S.jam = 0;
          this.emit('snakeBarge', { x: nb.q.x, y: nb.q.y, id: S.id, other: O.id });
        } else if (S.jam > BR.pat * (O.brain === 'bruiser' ? 0.5 : 1)) { // enough: back off, and try the other way round or other prey
          S.jam = 0; S.side = -(S.side || 1); S.shun = S.tgt; S.shunT = 5; S.back = 0.7; S.strike = 0;
          this.emit('snakeYield', { x: hx, y: hy, id: S.id, other: O.id, kind: O.kind || 'snake' });
        }
      } else S.jam = Math.max(0, S.jam - dt * 0.5);
    } else S.jam = Math.max(0, S.jam - dt * 0.5);
    S.rad = nr;
    S.a = na;
    S.odo += Math.hypot(S.rad - r0, wrap(S.a - a0) * S.rad); // distance crawled: the body wave is pinned to it
    S.blocked = Math.abs(S.rad - r0) + Math.abs(da) * ar < sp * 0.2 ? 1 : 0;
    const x = S.rad * Math.cos(S.a), y = S.rad * Math.sin(S.a);
    const T = S.pts;
    if (T.length < 2 || Math.hypot(T[1].x - x, T[1].y - y) > TRAIL) T.unshift(this.trailPt(S, {}, S.a, S.rad));
    else this.trailPt(S, T[0], S.a, S.rad);
    if (T.length > Math.ceil(S.len / TRAIL) + 1) T.length = Math.ceil(S.len / TRAIL) + 1;
    this.furyStep(S, dt, egg, this.chAt(S.rad), fz); // FURY (sim/fury.js): shut out, it gets angry, then melts its way in
  }

  // 0.8.21 own brains: the villains of other kinds a snake may not crawl over, one circle each (size: as a snake's
  // size, so SNAKE_BODY x (S.size + O.size) is the distance the head keeps). Built once a step (predStep clears it);
  // empty in every level that has no frog, monkey, penguin, raccoon or thief beside a snake.
  snakeOthers() { return this._so || (this._so = this.snakes.length ? this.villainSpots() : []); }
  // where every frog, monkey, penguin, thief and the raccoon stands right now (tools/test-twists.mjs measures cleared pairs with it)
  villainSpots() {
    const out = [], add = (kind, ref, x, y, size) => out.push({ other: 1, kind, ref, id: 1000 + out.length, x, y, r: Math.hypot(x, y), size });
    for (const F of this.frogs || []) add('frog', F, F.x, F.y, 1.3);
    for (const C of this.cocos || []) { if (C.alpha < 0.5 || ['away', 'out', 'gone', 'fly', 'in'].includes(C.ph)) continue; const b = this.cocoBody(C); add('monkey', C, b.x, b.y, 1.45); }
    for (const P of this.pips || []) if (!(P.alpha < 0.5) && P.ph !== 'away' && P.ph !== 'out') add('penguin', P, P.r * Math.cos(P.a), P.r * Math.sin(P.a), 1.3);
    for (const T of this.thieves || []) if (!(T.alpha < 0.5) && !['wait', 'gone', 'home', 'hide', 'defeated', 'warp'].includes(T.ph)) add('thief', T, T.r * Math.cos(T.a), T.r * Math.sin(T.a), 1);
    if (this.band && !['wait', 'hide', 'defeated'].includes(this.band.ph)) { const h = this.bandHead(this.band); if (h) add('raccoon', this.band, h.x, h.y, 1.5); }
    return out;
  }
  snakeCrowd() { return this.snakes.length > 1 || this.snakeOthers().length > 0; }

  // is another snake's body lying in this gap of this ring? (its trail points are pinned to the ring there: trailPt)
  gapTaken(S, ring, g) {
    const half = (g.len || 1) / (2 * ring.r) + 0.12;
    for (const O of this.snakes) {
      if (O === S || O.gone || !O.inside) continue;
      for (const q of O.pts) if (q.g === ring.i + 1 && Math.abs(wrap(q.la - g.a)) < half) return true;
    }
    return false;
  }
  // the nearest point of another snake's body to (x, y) within R: { O, q, i, d } or null (0.8.21 own brains)
  snakeBody(S, x, y, R) {
    let best = null;
    for (const O of this.snakeOthers()) { // a villain of another kind in its way is a wall too
      const d = Math.hypot(O.x - x, O.y - y);
      if (d < R && (!best || d < best.d)) best = { O, q: O, i: 0, d };
    }
    for (const O of this.snakes) {
      if (O === S || O.gone || !O.inside || O.carried) continue; // (a leaving one too: its body is there until it has gone, 2026-12-05)
      const T = O.pts;
      for (let i = 0; i < T.length; i++) {
        const q = T[i], dx = q.x - x, dy = q.y - y;
        if (dx > R || dx < -R || dy > R || dy < -R) continue;
        const d = Math.hypot(dx, dy);
        if (d < R && (!best || d < best.d)) best = { O, q, i, d };
      }
    }
    return best;
  }

  // every other body near (x, y): [{ O, d }], the nearest point of each within R (snakeBody's bodies, one entry each)
  snakeBodies(S, x, y, R) {
    const out = [];
    for (const O of this.snakeOthers()) { const d = Math.hypot(O.x - x, O.y - y); if (d < R) out.push({ O, d }); }
    for (const O of this.snakes) {
      if (O === S || O.gone || !O.inside || O.carried) continue;
      let b = R;
      for (const q of O.pts) { const dx = q.x - x, dy = q.y - y; if (dx > b || dx < -b || dy > b || dy < -b) continue; const d = Math.hypot(dx, dy); if (d < b) b = d; }
      if (b < R) out.push({ O, d: b });
    }
    return out;
  }

  // Trail in channel space: {a, r} (+x, y). A point recorded inside a ring's wall band (a gap it slid through)
  // is pinned to that ring (g = ring + 1, la = angle on the ring), so a turning ring drags it along in its gap.
  trailPt(S, q, a, r) {
    q.a = a; q.r = r; q.x = r * Math.cos(a); q.y = r * Math.sin(a); q.g = 0;
    const th = RING_TH / 2 + 0.12 * S.size;
    for (const ring of this.rings) if (Math.abs(r - ring.r) < th) { q.g = ring.i + 1; q.la = wrap(a - ring.body.getAngle()); }
    return q;
  }
  // THE GAP CARRIES ONLY WHAT CAN FOLLOW (2026-12-05, tools/audit-snakes.mjs on level 39, Hard: a snake's tail lay in a
  // gap while the planner turned that ring 60 degrees; the one pinned point went round with the ring and the body was
  // drawn as a loop five metres long along the ring, straight through the other snake). A pinned point the ring would
  // drag more than SLIP from a neighbour that is not in the gap slips out of it: it stays where it lies and the ring turns
  // on under it. The part of a body in a gap still goes with the ring as far as the body can follow.
  trailPin(S) {
    const T = S.pts, SLIP = 2.5 * TRAIL;
    for (let i = 0; i < T.length; i++) {
      const q = T[i];
      if (!q.g) continue;
      const a = wrap(this.rings[q.g - 1].body.getAngle() + q.la), x = q.r * Math.cos(a), y = q.r * Math.sin(a);
      if (i > 0 && [T[i - 1], T[i + 1]].some((p) => p && !p.g && Math.hypot(p.x - x, p.y - y) > SLIP && Math.hypot(p.x - x, p.y - y) > Math.hypot(p.x - q.x, p.y - q.y))) { q.g = 0; continue; } // (the head's own point is set by its step)
      q.a = a; q.x = x; q.y = y;
    }
  }
  // Slide the head back along its own trail by d (m); the tail grows on along its channel, so the body keeps
  // its length and the head keeps facing forward. Returns how far it went.
  // NEVER THROUGH ANOTHER (2026-12-05, mykee 06:18: "look up for the levels where 2 or more snakes are present and check if
  // overlap or some slop happens and fix"; tools/audit-snakes.mjs): a snake backing off, shoved back or leaving pulled its
  // tail straight through the snake behind it on the same way (Guard the Nest, the outer rim). Only the head's forward move
  // looked at other bodies. Now the tail grows on only where no other body lies (snakeTail); where none is free the
  // snake stops there, and the caller decides what it does instead (a backing-off ends early, a leaver goes on forward).
  snakeBack(S, d) {
    const T = S.pts;
    let went = 0;
    while (d > 1e-6 && T.length > 3) {
      const h = T[0], q = T[1], l = Math.hypot(q.x - h.x, q.y - h.y), s = Math.min(d, l);
      if (l - s > 1e-4) { const f = s / l; d -= s; S.odo -= s; went += s; this.trailPt(S, h, h.a + wrap(q.a - h.a) * f, h.r + (q.r - h.r) * f); continue; }
      const z = this.snakeTail(S); // a whole point backed over: the tail grows one on, along its channel
      if (!z) break;
      d -= s; S.odo -= s; went += s;
      T.shift(); T.push(z);
    }
    S.rad = T[0].r; S.a = T[0].a;
    return went;
  }
  // the next point of S's tail, one TRAIL on along its channel, easing to the channel's centre line; null when another
  // body (or another villain) lies there. In a crowd it tries the centre line, then straight on, then away from the other
  // body (two slim snakes lie side by side in one channel: the tail keeps to its own lane).
  snakeTail(S) {
    const T = S.pts, z = T[T.length - 1], y = T[T.length - 2], da = wrap(z.a - y.a), n = this.rings.length, c = this.chAt(z.r + (z.r - y.r) * 4);
    const mid = c >= n ? this.outerR + 0.35 : c === 0 ? this.rings[0].r * 0.45 : (this.rings[c - 1].r + this.rings[c].r) / 2;
    const at = (dr) => { const r = z.r + dr; return this.trailPt(S, {}, z.a + Math.sign(da || 1) * Math.sqrt(TRAIL * TRAIL - dr * dr) / Math.max(r, 0.3), r); };
    const dr0 = clamp(mid - z.r, -TRAIL * 0.7, TRAIL * 0.7);
    if (!this.snakeCrowd()) return at(dr0);
    const m0 = this.snakeBody(S, z.x, z.y, 2), near = (p) => { const m = this.snakeBody(S, p.x, p.y, 2); return m && m.d < SNAKE_BODY * (S.size + m.O.size) && !(m0 && m.d > m0.d + 1e-6) ? m : null; }; // (a tail already at a body may still move off it)
    let p = at(dr0), m = near(p);
    if (!m) return p;
    for (const dr of [0, (m.q.r > z.r ? -1 : 1) * TRAIL * 0.7]) { p = at(dr); if (!near(p)) return p; }
    return null;
  }
  // A leaver whose tail is held goes out FORWARD instead (2026-12-05): its head on round its channel, the way it faces,
  // where no body, barrier or ring wall is in the way. Returns how far it went.
  snakeAhead(S, d) {
    const T = S.pts, ar = Math.max(S.rad, 0.3);
    if (T.length < 4 || this.rings.some((ring) => Math.abs(S.rad - ring.r) < RING_TH / 2 + 0.2 * S.size)) return 0; // (its head in a gap: no way on round)
    const fwd = Math.sign(wrap(T[0].a - T[3].a)) || 1, hc = this.chAt(S.rad);
    let went = 0;
    while (d > 1e-6) {
      const s = Math.min(d, TRAIL), a = S.a + (fwd * s) / ar, x = S.rad * Math.cos(a), y = S.rad * Math.sin(a);
      const m = this.snakeBody(S, x, y, 2), m0 = this.snakeBody(S, T[0].x, T[0].y, 2);
      if (m && m.d < SNAKE_BODY * (S.size + m.O.size) && !(m0 && m.d > m0.d + 1e-6)) break;
      if (this.barriers.some((b) => b.alive && b.ring === hc && Math.abs(wrap(this.rings[b.ring].body.getAngle() + b.a - a)) * ar < 0.2 * S.size + b.w / 2 + 0.05)) break;
      S.a = a; S.odo += s; went += s; d -= s;
      if (Math.hypot(T[1].x - x, T[1].y - y) > TRAIL) T.unshift(this.trailPt(S, {}, S.a, S.rad)); else this.trailPt(S, T[0], S.a, S.rad);
      if (T.length > Math.ceil(S.len / TRAIL) + 1) T.length = Math.ceil(S.len / TRAIL) + 1;
    }
    return went;
  }

  // Clash (Breaker's rivals): two heads meeting face to face in a channel starts a fight. Both are shoved back along
  // their trails, dazed, and it sheds a helpful orb.
  // STANDING RULE (mykee 2026-12-03 03:21: "only if and only if both the snakes hit head on their faces, only then
  // they'll get into the drowsy effect, because or else they keep stalling every single time"): a head that runs into
  // another snake's body or tail is NOT a clash. It stops there, hisses and goes round (the wall rule in snakeStep).
  clashStep(dt) {
    if (this.clashCD > 0) { this.clashCD -= dt; return; }
    const L = this.snakes.filter((S) => !S.gone && S.inside && S.pts.length > 5 && !(S.stun > 0) && !(S.knock > 0) && !S.duel);
    const dir = (S) => { const h = S.pts[0], q = S.pts[3], l = Math.hypot(h.x - q.x, h.y - q.y) || 1; return [(h.x - q.x) / l, (h.y - q.y) / l]; };
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const A = L[i], B = L[j], ha = A.pts[0], hb = B.pts[0], c = this.chAt(A.rad);
      let hit = null;
      if (c === this.chAt(B.rad) && Math.hypot(ha.x - hb.x, ha.y - hb.y) < Math.max(CLASH.r / 2, SNAKE_BODY + 0.012) * (A.size + B.size)) { // (0.8.21: heads now stop at the touch)
        const [ax, ay] = dir(A), [bx, by] = dir(B);
        if (ax * bx + ay * by < -0.3) hit = { x: (ha.x + hb.x) / 2, y: (ha.y + hb.y) / 2 };
      }
      if (!hit) { if (this.duelSees(A, B)) { this.duelStart(A, B); return; } continue; }
      { const lo = A.size < B.size || (A.size === B.size && A.id > B.id) ? A : B; lo.side = -(lo.side || 1); lo.shun = lo.tgt; lo.shunT = 6; } // 0.8.21 after a fight they part: the smaller one goes round the other way, after other prey
      for (const S of [A, B]) {
        if (S.spit) { const b = this.barriers[S.spit.b]; if (b) b.venom = 0; S.spit = null; }
        S.knock = CLASH.knock * S.size; S.stun = CLASH.stun * this.PM.stun; S.back = 0; S.hurt = 'clash'; S.strike = 0; S.vsK = -1;
        S.mood = 'ouch'; S.moodT = 0.5; S.mouthOpen = 1;
      }
      const n = this.rings.length, r = Math.hypot(hit.x, hit.y), ch = clamp(this.chAt(r), 0, n - 1), type = CLASH.orbs[this.clashN++ % CLASH.orbs.length];
      this.brawlOpen(hit.x, hit.y, 0); // Villain Brawl: the crash throws sparks at the thorns on the way out
      this.addOrb(type, ch, Math.atan2(hit.y, hit.x), 'clash', Math.min(r, this.orbFloor(ch)));
      this.predPts += CLASH.pts;
      this.clashCD = CLASH.cd;
      this.emit('snakeClash', { x: hit.x, y: hit.y, power: type, pts: CLASH.pts, a: A.id, b: B.id });
      return;
    }
  }

  // Villain Brawl: a fight (a crash's sparks, a duel's venom) opens the nearest live thorn curtain on the way out
  brawlOpen(x, y, venom) {
    if (this.level.rule !== 'brawl') return;
    const n = this.rings.length, ring = this.rings[n - 1], ha = Math.atan2(y, x); let bg = null, bd = 9;
    for (const g of ring.gaps) { const C = g.curtain; if (!C || !C.alive || C.burning) continue; const d = Math.abs(wrap(ring.body.getAngle() + g.a - ha)); if (d < bd) { bd = d; bg = g; } }
    if (!bg) return;
    bg.curtain.burning = true; bg.curtain.venom = venom ? 1 : 0; // venom eats it (green), sparks burn it
    const q = ring.body.getWorldPoint(Vec2(ring.r * Math.cos(bg.a), ring.r * Math.sin(bg.a)));
    this.emit('curtainBurn', { x: q.x, y: q.y, ring: ring.i, venom });
    this.emit('brawlSpark', { x, y, tx: q.x, ty: q.y, venom });
  }
  // THE BRAWL'S DOORS (2026-12-04, mykee 08:56: "for the villain brawl, you could use the venomous power to let the snakes
  // enter through vine spikes too"; the card: sim/fury.js, brawl). A FURIOUS snake prowling at a thorn curtain, within the
  // prowl's reach of it, spits at the thorns themselves: they are marked for the whole rear-up, and its venom eats them
  // away for good (the duel's green burn, 'Melted!'); then it comes in there like any gap, and so may the eggs.
  // -> true when it has the thorns in hand (rearing, or waiting for its token), false: plain wall as anywhere
  furyBrawl(S, fz) {
    if (this.level.rule !== 'brawl' || !fz.sg) return false;
    const ring = this.rings[fz.ri], g = fz.sg, C = g.curtain;
    if (!C || !C.alive || C.burning) return false;
    if (Math.abs(wrap(ring.body.getAngle() + g.a - S.a)) > Math.min(PROWL.arc, PROWL.len / Math.max(S.rad, 0.5)) + 0.05) return false; // (out of the prowl's reach)
    if (!this.menaceMay('s' + S.id, 'fury')) return true; // no token, or the breather: it waits at the thorns, still furious
    S.vsK = 0; S.vsR = fz.ri; S.vsA = g.a; S.vsF = this.furyRear(); S.vsC = 1; S.mood = null; S.strike = 0;
    this.emit('snakeRear', { id: S.id, fury: 1, thorns: 1 });
    return true;
  }

  // THE VENOM DUEL (card at DUEL). Do A and B see each other's FACES? A straight line from head to head, no further than
  // DUEL.far, that crosses every ring between them through an open gap (a window the player can open or shut by
  // turning the ring), with no wall, body or other villain on it; and neither has the other behind it.
  snakeDir(S) { const h = S.pts[0], q = S.pts[3], l = Math.hypot(h.x - q.x, h.y - q.y) || 1; return [(h.x - q.x) / l, (h.y - q.y) / l]; }
  duelSees(A, B) {
    for (const S of [A, B]) if (S.drowsy > 0 || S.back > 0 || S.wait > 0 || S.spit || S.vsK >= 0 || S.rival > 0 || S.held || S.carried || S.flee >= 0 || S.quit) return false;
    return this.duelLine(A, B);
  }
  duelLine(A, B) {
    const n = this.rings.length, ha = A.pts[0], hb = B.pts[0], vis = this.rings[n - 1].r - 1.6; // the vault's left and right ends sit at the edge of a phone screen, and a fight must be SEEN: not there
    if (this.chAt(A.rad) >= n || this.chAt(B.rad) >= n || Math.abs(ha.x) > vis || Math.abs(hb.x) > vis) return false;
    const dx = hb.x - ha.x, dy = hb.y - ha.y, d = Math.hypot(dx, dy);
    if (d > DUEL.far || (this.chAt(A.rad) === this.chAt(B.rad) && d < DUEL.near * (A.size + B.size))) return false;
    const [ax, ay] = this.snakeDir(A), [bx, by] = this.snakeDir(B);
    if ((ax * dx + ay * dy) / d < DUEL.cone || (bx * -dx + by * -dy) / d < DUEL.cone) return false; // each must have the other in FRONT of it (its head turns to it): behind is no fight, and a tail never is
    const qa = dx * dx + dy * dy, qb = 2 * (ha.x * dx + ha.y * dy), c0 = ha.x * ha.x + ha.y * ha.y;
    for (const ring of this.rings) { // every ring the line crosses must be open there
      const r = ring.r + (ring.r < Math.min(A.rad, B.rad) ? -0.15 : 0), disc = qb * qb - 4 * qa * (c0 - r * r);
      if (disc <= 0) continue;
      for (const sg of [-1, 1]) {
        const t = (-qb + sg * Math.sqrt(disc)) / (2 * qa);
        if (t <= 0 || t >= 1) continue;
        const phi = Math.atan2(ha.y + dy * t, ha.x + dx * t), ra = ring.body.getAngle();
        if (![...ring.gaps.filter((g) => !(g.shut && g.o < 0.5) && !(g.curtain && g.curtain.alive)), ...this.venomHoles(ring)].some((g) => Math.abs(wrap(ra + g.a - phi)) < (g.len - 0.2) / (2 * ring.r))) return false;
      }
    }
    const onLine = (x, y, R) => { const t = ((x - ha.x) * dx + (y - ha.y) * dy) / qa; return t > 0.12 && t < 0.88 && Math.hypot(ha.x + dx * t - x, ha.y + dy * t - y) < R; };
    for (const b of this.barriers) if (b.alive) { const q = this.barrierPoint(b, 0.5); if (onLine(q.x, q.y, b.w / 2 + 0.1)) return false; } // a wall between them
    for (const O of this.snakes) { // a body between them (a third snake's, or one of their own curled round)
      if (O.gone || !O.inside) continue;
      for (let i = O === A || O === B ? 12 : 0; i < O.pts.length; i += 3) if (onLine(O.pts[i].x, O.pts[i].y, 0.2 * O.size)) return false;
    }
    for (const O of this.snakeOthers()) if (onLine(O.x, O.y, 0.3 * (O.size || 1))) return false; // another villain between them
    return true;
  }
  duelStart(A, B) {
    for (const [S, O] of [[A, B], [B, A]]) {
      S.duel = { o: O.id, t: 0, w: S.kind === 'spitter' ? DUEL.draw.sneak : DUEL.draw[S.brain] ?? DUEL.draw.hunter, spat: 0 };
      S.strike = 0; S.blocked = 0; S.mood = null;
      this.emit('snakeSpot', { x: S.pts[0].x, y: S.pts[0].y, id: S.id });
    }
    this.clashCD = DUEL.cd;
  }
  duelStep(S, dt) {
    const D = S.duel, O = this.snakes.find((o) => o.id === D.o), h = S.pts[0];
    S.strike = 0; S.blocked = 0;
    D.t += dt;
    if (!D.spat) {
      if (!O || O.gone || O.stun > 0 || O.held || O.carried || O.flee >= 0) { S.duel = null; return; } // the other one is out of it: it lets it be
      if (O.duel && D.t < DUEL.spot && (D.n = (D.n || 0) + 1) % 12 === 0 && !this.duelLine(S, O)) { S.duel = null; O.duel = null; S.mood = O.mood = null; this.emit('duelOff', { a: S.id, b: O.id }); return; } // the window shut while they were still hissing: they lose sight of each other
      if (D.t >= DUEL.spot + D.w) { D.spat = D.t; S.mouthOpen = 1; const q = O.pts[0]; this.emit('venomSpit', { x: h.x, y: h.y, tx: q.x, ty: q.y, id: S.id, duel: 1 }); }
      return;
    }
    if (D.t < D.spat + DUEL.fly) return;
    S.duel = null; // the glob lands
    if (!(S.drowsy > 0)) { S.mood = 'grin'; S.moodT = 0.7; }
    if (O && !O.gone && O.inside && !(O.flee >= 0)) this.venomHit(O, S);
  }
  // a glob of venom lands on snake O: drowsy
  venomHit(O, by) {
    if (O.duel && !O.duel.spat) O.duel = null; // hit before it could spit: it swallows its own
    O.drowsy = DUEL.drowsy * this.PM.stun * (O.brain === 'bruiser' ? 0.5 : 1) * (by.kind === 'spitter' ? 1.5 : 1);
    O.strike = 0; O.mood = 'ouch'; O.moodT = 0.5; O.mouthOpen = 1;
    O.side = -(O.side || 1); O.shun = O.tgt; O.shunT = 6; // it turns away from the one that got it
    const h = O.pts[0];
    this.predPts += DUEL.pts;
    this.emit('venomHit', { x: h.x, y: h.y, id: O.id, by: by.id, pts: DUEL.pts });
    this.brawlOpen(h.x, h.y, 1);
  }

  // The level is decided: on a win each snake starts (0.35 s), then flees back out along its trail and has faded
  // before the vault bursts (0.9 s, 'won'); on a fail it stops where it is and grins.
  snakeEnd(S, dt) {
    S.mouthOpen = Math.max(0, S.mouthOpen - dt * 1.5);
    if (this.state === 'failing' || this.state === 'failed') { S.mood = 'grin'; S.moodT = 9; return; }
    if (!S.inside) { S.gone = 1; return; }
    if (S.flee < 0) { S.flee = 0; S.mood = 'shock'; S.moodT = 0.35; S.spit = null; S.stun = 0; if (S.vsF) { S.vsF = 0; S.vsK = -1; S.vsC = 0; } } // (a fury rear-up ends with the level)
    S.flee += dt;
    if (S.moodT > 0) S.moodT -= dt;
    if (S.flee > 0.35) { // out the way it came; its tail held by another body (snakeBack): on forward; neither free: it waits (LEAVE_WAIT, its clock held) for the other one to move on, then fades where it is
      const d = 8 * dt, went = this.snakeBack(S, d);
      if (went < d - 1e-6 && this.snakeAhead(S, d - went) < 1e-6 && S.lw < LEAVE_WAIT && this.state === 'play') { S.lw += dt; S.flee -= dt; }
    }
    if (S.flee >= 0.9 || this.state === 'won') S.gone = 1;
  }

  // Spitter (kind 'spitter'): every SPIT.every s, when its prey is behind a wall, it stops, rears up (SPIT.rear) and
  // spits a glob in an arc at that wall just ahead of it (SPIT.fly); the glob burns a molten hole (HOLE_T) that
  // snakes and eggs can pass. True while it is busy spitting.
  venomStep(S, dt, hc, egg) {
    const n = this.rings.length;
    if (S.vsK < 0) {
      if ((S.vsT -= dt) > 0 || !egg || S.pts.length < 4) return false;
      const ec = this.channelOf(egg), ri = ec < hc ? hc - 1 : hc;
      if (ec === hc || ri >= n || ri < 0) { S.vsT = 1; return false; }
      const ring = this.rings[ri], p = egg.body.getPosition(), a = S.a + Math.sign(wrap(Math.atan2(p.y, p.x) - S.a) || 1) * 0.45 / ring.r;
      if (!this.solidAt(ring, ring.r * Math.cos(a), ring.r * Math.sin(a))) { S.vsT = 1; return false; } // already open there
      S.vsK = 0; S.vsR = ri; S.vsA = wrap(a - ring.body.getAngle()); S.mood = null;
      this.emit('snakeRear', { id: S.id });
    }
    return this.venomOn(S, dt);
  }
  // the rear-up, the spit and the hole: the spitter's own clock (S.vsF 0: SPIT.rear) and FURY's (S.vsF: its rear-up's length)
  venomOn(S, dt) {
    const rear = S.vsF || SPIT.rear, k0 = S.vsK, q = this.venomPt(S), h = S.pts[0];
    S.vsK += dt;
    if (k0 < rear && S.vsK >= rear) { S.mouthOpen = 1; this.emit('venomSpit', S.vsF ? { x: h.x, y: h.y, tx: q.x, ty: q.y, id: S.id, fury: 1 } : { x: h.x, y: h.y, tx: q.x, ty: q.y, id: S.id }); }
    if (S.vsK >= rear + SPIT.fly) {
      const ring = this.rings[S.vsR], half = HOLE_LEN / (2 * ring.r);
      const cg = S.vsC ? ring.gaps.find((g) => g.curtain && Math.abs(wrap(g.a - S.vsA)) < 1e-6) : null;
      if (cg) { // the Brawl: at the thorns (furyBrawl): its venom eats them, the wall is left whole
        const C = cg.curtain;
        if (C.alive && !C.burning) { C.burning = true; C.venom = 1; this.emit('curtainBurn', { x: q.x, y: q.y, ring: S.vsR, venom: 1, why: 'fury', id: S.id }); }
      } else {
        for (const sg of ring.segs) if (sg.alive && Math.abs(wrap((sg.a0 + sg.a1) / 2 - S.vsA)) < half) { sg.melt = HOLE_T; sg.vh = 1; }
        this.emit('venomHole', S.vsF ? { x: q.x, y: q.y, ring: S.vsR, id: S.id, fury: 1 } : { x: q.x, y: q.y, ring: S.vsR, id: S.id });
      }
      S.vsK = -1; S.vsC = 0; S.mood = 'grin'; S.moodT = 0.6;
      if (S.vsF) this.furyLand(S); else S.vsT = SPIT.every;
    }
    return true;
  }
  // FURY's wall: may a hole be melted at ring-local angle la of ring? Only plain wall: every segment under the hole alive,
  // whole, not sponge or honey; no opening of any kind (an open gap, a thorn curtain, a door, a grate) within it; no thorn
  // and no moving thorn's groove by it (sim/fury.js card: limits)
  plainWall(ring, la) {
    const half = HOLE_LEN / (2 * ring.r), pad = 0.12 / ring.r;
    let n = 0;
    for (const sg of ring.segs) {
      const lo = wrap(sg.a0 - la), hi = lo + (sg.a1 - sg.a0);
      if (hi < -half || lo > half) continue;
      if (!sg.alive || sg.melt > 0 || sg.pad || sg.honey) return false;
      n++;
    }
    if (!n) return false;
    for (const g of ring.gaps) if (Math.abs(wrap(g.a - la)) < half + g.len / (2 * ring.r) + pad) return false;
    for (const th of ring.thorns) if (th.alive && Math.abs(wrap(th.a - la)) < half + pad) return false;
    for (const C of this.creeps || []) if (C.ri === ring.i && wrap(la + half + pad - C.a0) > 0 && wrap(la - half - pad - C.a1) < 0) return false;
    return true;
  }
  venomPt(S) {
    if (S.duel) { const O = this.snakes.find((o) => o.id === S.duel.o), q = O && O.pts[0]; return q ? { x: q.x, y: q.y } : { x: S.pts[0].x, y: S.pts[0].y }; } // a duel: at the other one's face
    const ring = this.rings[S.vsR], a = ring.body.getAngle() + S.vsA; return { x: ring.r * Math.cos(a), y: ring.r * Math.sin(a) };
  }
  spitPhase(S) {
    if (S.duel) { const D = S.duel; return { rear: Math.min(1, D.t / DUEL.spot), fly: D.spat ? (D.t - D.spat) / DUEL.fly : -1, duel: 1, spot: D.t < DUEL.spot }; }
    const rear = S.vsF || SPIT.rear; // (FURY's rear-up is its own length: sim/fury.js)
    return S.vsK < 0 ? null : { rear: Math.min(1, S.vsK / rear), fly: S.vsK < rear ? -1 : (S.vsK - rear) / SPIT.fly, fury: S.vsF ? 1 : 0 };
  }
  // holes a spitter's venom burnt in a ring: gaps for snakes as well as eggs ({a, len} in ring space, like gaps)
  venomHoles(ring) {
    const out = [];
    let run = null;
    for (const sg of ring.segs) {
      if (sg.melt > 0 && sg.vh) { if (run && Math.abs(run.a1 - sg.a0) < 1e-4) run.a1 = sg.a1; else out.push((run = { a0: sg.a0, a1: sg.a1 })); } else run = null;
    }
    return out.map((h) => ({ a: (h.a0 + h.a1) / 2, len: (h.a1 - h.a0) * ring.r }));
  }

  // Hazards hit snakes too. kind: 'gust' (shoved along its channel; a strong one costs it ~1 s), 'rock' | 'lava'
  // (burnt: ouch, stunned 1.5 s, then it backs off), 'ice' (stunned 1 s), 'bolt' (dizzy 2 s), 'quake' (loses its
  // grip ~0.5 s). o: {x, y, dir ({x, y} or a sign along x), power}.
  hitSnake(S, kind, o = {}) {
    if (!S || S.gone || !S.inside || S.flee >= 0 || this.state !== 'play') return;
    const p = o.power ?? 1, h = S.pts[0] || { x: S.rad * Math.cos(S.a), y: S.rad * Math.sin(S.a) };
    if (S.spit && kind !== 'gust') { const b = this.barriers[S.spit.b]; if (b) b.venom = 0; S.spit = null; }
    if (kind !== 'gust') { S.strike = 0; S.vsK = -1; S.vsT = Math.max(S.vsT, 2); }
    if (kind === 'gust') {
      const dx = typeof o.dir === 'number' ? o.dir : (o.dir && o.dir.x) || 0, dy = (o.dir && o.dir.y) || 0;
      S.shove += clamp(-Math.sin(S.a) * dx + Math.cos(S.a) * dy, -1, 1) * 0.35 * p; // m along the channel (ccw +)
      if (p > 1.2) { S.wait = Math.max(S.wait, 1); S.mood = 'shock'; S.moodT = 0.6; }
    } else if (kind === 'rock' || kind === 'lava') {
      S.stun = Math.max(S.stun, 1.5); S.back = Math.max(S.back, 2.5 * this.PM.back); S.hurt = 'burn'; S.mood = 'ouch'; S.moodT = 0.6;
    } else if (kind === 'ice') { S.stun = Math.max(S.stun, 1); S.hurt = 'ice'; }
    else if (kind === 'bolt') { S.stun = Math.max(S.stun, 2); S.hurt = 'bolt'; S.mood = 'shock'; S.moodT = 0.3; }
    else if (kind === 'quake') { S.wait = Math.max(S.wait, 0.5); S.mood = 'shock'; S.moodT = 0.5; }
    this.emit('snakeHit', { kind, x: o.x ?? h.x, y: o.y ?? h.y, id: S.id });
  }
  // a gust's shove: forward slides the head on along the channel, backward slides it back along its own body
  shoveStep(S, dt) {
    const d = clamp(S.shove, -1.5 * dt, 1.5 * dt), T = S.pts;
    S.shove = Math.abs(S.shove - d) < 1e-4 ? 0 : S.shove - d;
    const fwd = T.length > 3 ? Math.sign(wrap(T[0].a - T[3].a)) || 1 : 1;
    if (Math.sign(d) !== fwd) { if (this.snakeBack(S, Math.abs(d)) < Math.abs(d) - 1e-6) S.shove = 0; return; } // (its tail at another body: the gust stops there)
    if (this.snakeCrowd()) { // and never forward into another body (2026-12-05)
      const a = S.a + d / Math.max(S.rad, 0.3), m = this.snakeBody(S, S.rad * Math.cos(a), S.rad * Math.sin(a), 2), h = T[0], m0 = h && this.snakeBody(S, h.x, h.y, 2);
      if (m && m.d < SNAKE_BODY * (S.size + m.O.size) && !(m0 && m.d > m0.d + 1e-6)) { S.shove = 0; return; }
    }
    S.a += d / Math.max(S.rad, 0.3); S.odo += Math.abs(d);
    if (T.length) this.trailPt(S, T[0], S.a, S.rad);
  }
  // Carried (for the eagle): while S.carried, the eagle sets S.carryX / S.carryY each step and the snake dangles from
  // there, head up; when it lets go the snake lands in the channel under that point, dazed, body laid along it.
  carryStep(S) {
    S.held = 1; S.strike = 0; S.spit = null; S.vsK = -1; S.mood = 'shock'; S.moodT = 0.2; S.inside = true;
    const x = S.carryX ?? S.pts[0]?.x ?? 0, y = S.carryY ?? S.pts[0]?.y ?? 0, n = Math.ceil(S.len / TRAIL) + 1;
    S.pts.length = Math.min(S.pts.length, n);
    while (S.pts.length < n) S.pts.push({});
    S.pts.forEach((q, i) => { const sw = Math.sin(this.t * 3 - i * 0.12) * Math.min(1, i / 20) * 0.25; this.trailPt(S, q, Math.atan2(y - i * TRAIL, x + sw), Math.hypot(x + sw, y - i * TRAIL)); q.g = 0; });
    S.rad = S.pts[0].r; S.a = S.pts[0].a;
  }
  snakeDrop(S) {
    S.held = 0;
    const n = this.rings.length, c = this.chAt(S.rad);
    S.rad = c >= n ? this.outerR + 0.35 : c === 0 ? this.rings[0].r * 0.45 : (this.rings[c - 1].r + this.rings[c].r) / 2;
    const m = Math.ceil(S.len / TRAIL) + 1;
    S.pts = [];
    for (let i = 0; i < m; i++) S.pts.push(this.trailPt(S, {}, S.a - (i * TRAIL) / Math.max(S.rad, 0.3), S.rad));
    S.stun = Math.max(S.stun, 1.5); S.hurt = 'drop'; S.mood = 'ouch'; S.moodT = 0.4;
    this.emit('snakeDrop', { x: S.pts[0].x, y: S.pts[0].y, id: S.id });
  }
  snakesNear(x, y, R) { return this.snakes.filter((S) => !S.gone && S.inside && S.pts.length && Math.hypot(S.pts[0].x - x, S.pts[0].y - y) < R); }

  // a gap the snake can slither through: not a shut door, a live thorn curtain or a grate. No exception anywhere: in the
  // Villain Brawl too the thorns stop a snake (2026-12-04, mykee on the Brawl clip: "the snakes doesn't follow the rules ...
  // normally snakes enter from the gaps right??"); there a FURIOUS one melts them with its venom (furyBrawl)
  snakeGap(g) {
    return !(g.shut && g.o < 0.5) && !(g.curtain && g.curtain.alive) && !g.grate;
  }

  // A live barrier in the snake's channel that its head would run into (moving by da). A barrier that
  // turns into the head shoves it along.
  barrierAt(S, hc, da, br) {
    for (const b of this.barriers) {
      if (!b.alive || b.ring !== hc) continue;
      const wa = this.rings[b.ring].body.getAngle() + b.a, d = wrap(wa - S.a), arc = Math.abs(d) * S.rad, touch = br + b.w / 2;
      if (arc < touch) S.a = wa - Math.sign(d || 1) * (touch / Math.max(S.rad, 0.3));
      if (arc < touch + 0.1 && (Math.sign(d) === Math.sign(da) || arc < touch)) return b;
    }
    return null;
  }

  barrierPoint(b, f = 0.5) {
    const ring = this.rings[b.ring], a = ring.body.getAngle() + b.a, r = b.base - b.h * f;
    return { x: r * Math.cos(a), y: r * Math.sin(a), a };
  }

  // venom (G14): hiss (telegraph), spit, then the barrier melts; VENOM_T in all on Medium
  startSpit(S, b) {
    b.venom = 1;
    S.spit = { b: this.barriers.indexOf(b), t: 0 };
    S.mood = null;
    const h = S.pts[0] || { x: S.rad * Math.cos(S.a), y: S.rad * Math.sin(S.a) };
    this.emit('snakeHiss', { x: h.x, y: h.y, id: S.id });
  }

  spitK(S) { return S.spit ? S.spit.t / (VENOM_T * this.PM.venom * (S.venomK || 1)) : 0; } // 0..1 through hiss, spit, melt

  spitStep(S, dt, br) {
    const b = this.barriers[S.spit.b], dur = VENOM_T * this.PM.venom * (S.venomK || 1);
    if (!b || !b.alive) { S.spit = null; return; }
    const k0 = S.spit.t / dur;
    S.spit.t += dt;
    const k = S.spit.t / dur, q = this.barrierPoint(b, 0.4), h = S.pts[0];
    if (k < 0.25 && h && Math.hypot(q.x - h.x, q.y - h.y) > br + b.w / 2 + 0.6) { S.spit = null; b.venom = 0; return; } // turned away before the spit
    if (k0 < 0.25 && k >= 0.25) { S.mouthOpen = 1; this.emit('venomSpit', { x: h ? h.x : q.x, y: h ? h.y : q.y, tx: q.x, ty: q.y, id: S.id }); }
    if (k >= 0.35) b.melt = clamp((k - 0.35) / 0.65, 0, 1);
    if (k >= 1) { this.removeBarrier(b, 'melt'); S.spit = null; S.mood = 'grin'; S.moodT = 0.6; }
  }

  // contact with a barrier (pre-solve): it is solid; a flame egg sets it alight
  barrierTouch(c, egg, b) {
    if (!b.alive) { c.setEnabled(false); return; }
    if (egg.fire > 0 && !b.fire) {
      b.fire = 1;
      const q = this.barrierPoint(b, 0.3);
      this.emit('barrierIgnite', { x: q.x, y: q.y });
    }
  }

  removeBarrier(b, how) {
    if (!b.alive) return;
    b.alive = false;
    const ring = this.rings[b.ring];
    this.killFix.push([ring.body, b.fix]);
    const q = this.barrierPoint(b, 0.5);
    if (how === 'burn') {
      const hw = b.w / 2, hh = b.h / 2;
      this.addDebris('char', [{ x: -hh, y: -hw }, { x: hh, y: -hw }, { x: hh, y: hw }, { x: -hh, y: hw }], q.x, q.y, q.a, (this.rand() - 0.5) * 1.5, 1.2, (this.rand() - 0.5) * 6, 1.4);
    }
    for (const S of this.snakes) if (S.spit && this.barriers[S.spit.b] === b) { S.spit = null; S.mood = null; }
    this.emit(how === 'melt' ? 'barrierMelt' : 'barrierBurn', { x: q.x, y: q.y });
  }

  // A chick a predator catches escapes in a flurry (I2: bait): it is out of play, but not a broken egg.
  chickFlee(egg, by) {
    egg.alive = false;
    egg.fled = 1;
    if (egg.joint) this.unMagnet(egg);
    this.kill.push(egg.body);
    const p = egg.body.getPosition();
    this.emit('chickFlee', { egg, by, x: p.x, y: p.y });
  }

  // chick (G33): resting on a blunt spike cluster for PECK_T pecks the whole cluster away. Rule: pecking
  // wins only against blunt grey spikes (every spike on Easy, where all spikes are blunt); a sharp red
  // hook still gets the chick, as before.
  chickBody(egg) {
    if (egg.chickFix) return;
    egg.body.destroyFixture(egg.fix);
    egg.fix = egg.chickFix = egg.body.createFixture({ shape: new Circle(CHICK_R), density: 0.65, friction: 0.5, restitution: 0.12, ...filt('EGG'), userData: { kind: 'egg', egg } });
  }

  peckStep(dt) {
    for (const e of this.eggs) {
      if (!e.chick || !e.alive || e.saved) continue;
      if (!e.peckHit) { e.peckK = e.peckT = 0; continue; }
      if (e.peckK === e.peckHit) e.peckT += dt;
      else { e.peckK = e.peckHit; e.peckT = 0; }
      e.peckHit = 0;
      if (e.peckT < PECK_T) continue;
      const k = e.peckK - 1, ring = this.rings[Math.floor(k / 1000)], th = ring && ring.thorns[k % 1000];
      e.peckK = e.peckT = 0;
      if (!th || !th.alive) continue;
      const cl = this.thornCluster(th), p = e.body.getPosition();
      for (const x of cl) this.removeThorn(x, 'peck');
      this.emit('chickPeck', { egg: e, x: p.x, y: p.y, n: cl.length });
    }
  }

  // the cluster a thorn belongs to: neighbours on the same ring side and kind, a few degrees apart
  thornCluster(th) {
    const R = th.ring.thorns, i = R.indexOf(th), out = [th], gap = deg(16);
    const same = (x) => x.alive && x.side === th.side && x.kind === th.kind;
    for (let j = i - 1; j >= 0 && same(R[j]) && Math.abs(wrap(R[j + 1].a - R[j].a)) < gap; j--) out.push(R[j]);
    for (let j = i + 1; j < R.length && same(R[j]) && Math.abs(wrap(R[j].a - R[j - 1].a)) < gap; j++) out.push(R[j]);
    return out;
  }

  // Eagle (G48), the sky predator. It never enters the vault: it hunts what the outer ring leaves exposed.
  // Rhythm: arrives, circles once, then every `every` s it locks on (its shadow sweeps over the rings and
  // settles on the target while it screeches), then dives. Talons reach only through an opening in the
  // outer ring (eagleReach). A catch is carried up and dropped back into the vault through a high opening
  // (the crack ladder judges the fall: progress and a crack, not instant death). A dive that finds solid
  // ring slams into it: the eagle is dazed and, if the player dodged an exposed target, drops a feather orb.
  // It also snatches snakes (an ally: carried off and dropped outside the far side) and exposed orbs.
  // Nothing to hunt: it perches on top of the vault and watches. hitEagle() lets hazards knock it about.
  // All state is flat numbers/strings in this.eagle, so predState()/fullState() keep rewind and the planner exact.
  eagleStep(dt) {
    const E = this.eagle, R = this.outerR;
    if (E.visit > 0 && (E.visit -= dt) <= 0 && this.state === 'play') { this.eagleFlee(true); E.left = 1; } // (a co-op visitor: its time is up, it flies off)
    if (this.state !== 'play' || E.left) { this.eagleEnd(dt); if (E.left && E.t > 2.5) this.eagle = null; return; }
    if (E.warp) return; // v3.4: inside a warp gate (sim/warp.js moves it)
    E.t -= dt;
    if (E.next > 0) E.next -= dt;
    this.eagleDropTrack(dt);
    const orbit = (h = EL.high) => [Math.sin(this.t * 0.42) * R * 0.72, R + h + 0.3 * Math.sin(this.t * 0.84)];
    switch (E.phase) {
      case 'away':
        if (E.t > 0) return;
        E.phase = 'enter';
        E.t = 4;
        this.emit('eagleIn', { x: E.x, y: E.y });
        return;
      case 'enter': {
        const [ox, oy] = orbit();
        if (this.eagleFly(ox, oy, 9, 12, dt) < 1.2 || E.t <= 0) { E.phase = 'circle'; E.next = Math.max(E.next, EAGLE_T.lap); E.idle = 0; }
        return;
      }
      case 'circle':
      case 'perch': {
        if (E.phase === 'circle') { const [ox, oy] = orbit(); this.eagleFly(ox, oy, 4.5, 6, dt); }
        else this.eagleFly(0, R + EL.perch, 4, 7, dt, 3);
        if (E.next > 0) return;
        const tg = this.eagleTarget(null);
        // nothing new to choose: after a snake it lets the next one be for a beat (it is not a snake catcher)
        if (tg && tg.kind === 'snake' && E.last === 'snake') { E.last = null; E.next = E.every * 0.5; return; }
        if (tg) { this.eagleLock(tg); return; }
        if (E.phase === 'circle' && (E.idle += dt) > EAGLE_T.perch) E.phase = 'perch';
        return;
      }
      case 'warn': {
        const tg = this.eagleTarget(E);
        if (!tg) { E.phase = 'up'; E.t = 1.2; this.emit('eagleMiss', { x: E.x, y: E.y, why: 'lost' }); return; }
        E.tx = tg.x; E.ty = tg.y;
        E.reach = tg.exposed ? 1 : 0;
        if (E.reach && tg.kind !== 'snake') E.exp = 1;
        E.lk = clamp(1 - E.t / E.dur, 0, 1);
        // hover off to one side of the target, high enough to dive round the vault at it
        const th = Math.atan2(tg.y, tg.x) + E.side * 0.65, hr = R + EL.hover;
        const hx = hr * Math.cos(th), hy = Math.max(hr * Math.sin(th), this.groundY + 0.75 * EAGLE_LEN);
        this.eagleFly(hx, hy, 8, 16, dt, 2.2);
        if (Math.abs(tg.x - E.x) > 0.3) E.face = tg.x > E.x ? 1 : -1;
        if (E.t > 0) return;
        if (this.warpStrike('eagle', E, tg)) return; // v3.4: the dive is swallowed by a warp gate
        this.eaglePose(tg.x, tg.y);
        E.phase = 'dive';
        E.t = E.dur = EAGLE_T.dive / this.EM.speed;
        E.sx = E.x; E.sy = E.y;
        E.last = tg.kind;
        this.emit('eagleDive', { x: E.x, y: E.y, tx: E.mx, ty: E.my });
        return;
      }
      case 'dive': {
        const tg = this.eagleTarget(E);
        E.reach = tg && tg.exposed ? 1 : 0;
        if (tg && tg.kind === 'snake') this.eaglePose(tg.x, tg.y); // a snake is followed down; an egg is dived at where it was
        // the stoop: a scripted curve (out and over, never through the vault) on an ease-in, so it gathers
        // itself, folds and drops faster and faster onto the strike point
        const u = clamp(1 - E.t / E.dur, 0, 1), s = u * u * (1.6 - 0.6 * u), b = 1 - s;
        const a0 = Math.atan2(E.sy, E.sx), a2 = Math.atan2(E.cy, E.cx), am = a0 + wrap(a2 - a0) / 2;
        const rm = Math.max(Math.hypot(E.sx, E.sy), Math.hypot(E.cx, E.cy), R) + 1.2, px = rm * Math.cos(am), py = rm * Math.sin(am);
        const x = b * b * E.sx + 2 * b * s * px + s * s * E.cx, y = b * b * E.sy + 2 * b * s * py + s * s * E.cy;
        E.vx = (x - E.x) / dt; E.vy = (y - E.y) / dt;
        E.x = x; E.y = y;
        if (u > 0.5 && Math.abs(E.mx - E.x) > 0.15) E.face = E.mx > E.x ? 1 : -1; // squares up to the catch
        else if (Math.abs(E.vx) > 0.7) E.face = E.vx > 0 ? 1 : -1;
        if (E.t <= 0) this.eagleStrike(tg);
        return;
      }
      case 'strike': {
        // a beat at the ring: the talons close on the catch (it is pulled out through the opening) or it bounces off
        E.vx *= 0.8; E.vy *= 0.8;
        const u = clamp(1 - E.t / EAGLE_T.strike, 0, 1);
        if (E.res === 'grab' && E.carry === 'egg') {
          const egg = this.eagleEgg();
          if (egg) this.eagleHold(egg, E.yx + (E.mx - E.yx) * Math.min(1, u * 2.5), E.yy + (E.my - E.yy) * Math.min(1, u * 2.5), 0, 0);
        }
        if (E.res === 'grab' && E.carry === 'snake') this.eagleCarrySnake(E.mx, E.my);
        if (E.t > 0) return;
        if (E.res === 'grab') { E.phase = 'carry'; E.ct = 0; E.ox = E.mx - E.x; E.oy = E.my - E.y; }
        // 2026-12-10 (mykee on 0.8.28: "it goes around drowsy mode too soon"): a slam into a shut ring no longer knocks it out
        // every time. The first slam it shakes off (it climbs, scowling); a second slam within 12 s dazes it. A bounce off a
        // shield or a decoy (the player's own power) still dazes it at once.
        else if (E.res === 'bounce' || (E.res === 'slam' && this.t - (E.slT ?? -99) < 12)) { E.slT = -99; this.eagleDaze(null); }
        else if (E.res === 'slam') { E.slT = this.t; E.phase = 'up'; E.t = 1.2; E.next = Math.min(E.next, 1.4); // (it comes straight back for another go)
          this.emit('eagleMiss', { x: E.x, y: E.y, why: 'slam' }); }
        else { E.phase = 'up'; E.t = 1.4; }
        return;
      }
      case 'carry': return this.eagleCarry(dt);
      case 'dazed': {
        // knocked out of the sky for a moment: drifts away from the vault, wobbling
        const n = Math.hypot(E.dzx, E.dzy) || 1;
        if (E.dk === 'frost') { E.vx *= Math.exp(-dt * 5); E.vy *= Math.exp(-dt * 5); E.x += E.vx * dt; E.y += E.vy * dt; } // frozen: coasts to a stop and hangs there
        else this.eagleFly(E.dzx + (E.dzx / n) * 0.2 * Math.sin(this.t * 3), E.dzy + 0.25 * Math.sin(this.t * 4.2), 3.5, 7, dt, 1.5);
        if (E.t <= 0) { E.phase = 'up'; E.t = 1.6; this.emit('eagleWake', { x: E.x, y: E.y }); }
        return;
      }
      case 'up': {
        const [ox, oy] = orbit();
        this.eagleFly(ox, oy, 6.5, 9, dt);
        if (E.t <= 0) { E.phase = 'circle'; E.idle = 0; }
        return;
      }
    }
  }

  // Steer toward (gx, gy) with limited acceleration (smooth arcs for the art). It may cut across the rim of
  // the vault (it flies in front of it) but a line through the middle is replaced by a swing round it on the
  // goal's side, so it never hides the inner rings. Returns the distance left.
  eagleFly(gx, gy, sp, acc, dt, arrive = 2.5, free = false) {
    const E = this.eagle, Rv = this.outerR - 1.0;
    if (!free && E.phase !== 'flee' && E.phase !== 'enter') gx = clamp(gx, -this.outerR + 0.45 * EAGLE_LEN, this.outerR - 0.45 * EAGLE_LEN); // on screen, wings and all
    const dx = gx - E.x, dy = gy - E.y, d = Math.hypot(dx, dy), pr = Math.hypot(E.x, E.y);
    let ux = d > 1e-6 ? dx / d : 0, uy = d > 1e-6 ? dy / d : 0;
    if (d > 0.7 && pr > 1) {
      const s = clamp(-(E.x * dx + E.y * dy) / (d * d), 0, 1), qx = E.x + dx * s, qy = E.y + dy * s;
      if (s < 0.9 && Math.hypot(qx, qy) < Rv + 0.35) {
        const w = Math.sign(E.x * gy - E.y * gx) || E.face, push = clamp((Rv + 0.7 - pr) / 0.7, 0, 1);
        ux = (-E.y / pr) * w + (E.x / pr) * push;
        uy = (E.x / pr) * w + (E.y / pr) * push;
        const l = Math.hypot(ux, uy) || 1;
        ux /= l; uy /= l;
      }
    }
    const v = Math.min(sp, d * arrive), h0 = Math.atan2(E.vy, E.vx), s0 = Math.hypot(E.vx, E.vy);
    let ax = ux * v - E.vx, ay = uy * v - E.vy;
    const a = Math.hypot(ax, ay), m = acc * dt;
    if (a > m) { ax *= m / a; ay *= m / a; }
    E.vx += ax; E.vy += ay;
    E.x += E.vx * dt; E.y += E.vy * dt;
    const r = Math.hypot(E.x, E.y), rmin = this.outerR - 1.2;
    if (r < rmin && r > 1e-6) { E.x *= rmin / r; E.y *= rmin / r; }
    const xm = this.outerR - 0.45 * EAGLE_LEN; // keep the whole bird on screen once it is in
    if (!free && E.phase !== 'flee' && E.phase !== 'enter' && Math.abs(E.x) > xm) {
      const sd = Math.sign(E.x);
      E.x = sd * Math.max(xm, Math.abs(E.x) - 4 * dt);
      if (E.vx * sd > 0) E.vx = 0;
    }
    // the art banks into turns and faces where it flies
    if (E.phase !== 'warn' && Math.abs(E.vx) > 0.7) E.face = E.vx > 0 ? 1 : -1;
    const turn = s0 > 0.5 ? wrap(Math.atan2(E.vy, E.vx) - h0) / dt : 0;
    E.bank += (clamp(turn * 0.3, -1, 1) - E.bank) * Math.min(1, dt * 5);
    return d;
  }

  // lock on (warn): the shadow sweeps onto the target, the screech, then the dive
  eagleLock(tg) {
    const E = this.eagle;
    E.phase = 'warn';
    E.t = E.dur = EAGLE_T.lock * this.PM.warn;
    E.next = E.every;
    E.tk = tg.kind;
    E.tid = tg.kind === 'orb' ? 0 : tg.id;
    E.tph = tg.kind === 'orb' ? tg.orb.ph : 0;
    E.tx = tg.x; E.ty = tg.y;
    E.exp = 0; E.lk = 0; E.idle = 0; E.res = null;
    E.side = Math.sign(E.x * tg.y - E.y * tg.x) < 0 ? 1 : -1; // hover on the side it comes from
    E.n++;
    this.emit('eagleWarn', { x: tg.x, y: tg.y, kind: tg.kind });
  }

  // strike pose: talons at the outer ring's surface (or at the target itself outside the vault), body just outside
  eaglePose(tx, ty) {
    const E = this.eagle, R = this.outerR, d = Math.hypot(tx, ty) || 1, nx = tx / d, ny = ty / d;
    const out = d > R + 0.1;
    E.mx = out ? tx : R * nx;
    E.my = out ? ty : R * ny;
    E.cx = E.mx + nx * EL.foot;
    E.cy = E.my + ny * EL.foot;
    // low on the vault the body would sit on the nest: it strikes from beside, talons reaching across
    const low = -R + 0.25 * EAGLE_LEN;
    if (E.cy < low) {
      const sd = Math.abs(E.mx) > 0.3 ? Math.sign(E.mx) : E.x >= 0 ? 1 : -1, dy = Math.min(low - E.my, EL.foot);
      E.cx = E.mx + sd * Math.sqrt(Math.max(0, EL.foot * EL.foot - dy * dy)); E.cy = E.my + dy;
    }
    E.dtx = tx; E.dty = ty;
  }

  eagleEgg() {
    const E = this.eagle;
    return this.eggs.find((e) => e.id === E.cid && e.alive && !e.saved) || null;
  }

  // a carried egg rides in the talons, out of the physics world
  eagleHold(egg, x, y, vx, vy) {
    const b = egg.body;
    if (b.isActive()) b.setActive(false);
    b.setTransform(Vec2(x, y), b.getAngle() * 0.9);
    b.setLinearVelocity(Vec2(vx, vy));
    b.setAngularVelocity(0);
    egg.ch = this.channelOf(egg);
    egg.freefall = 0;
    egg.drop = 0;
  }

  eagleCarrySnake(x, y) {
    const E = this.eagle, S = this.snakes.find((s) => s.id === E.cid - 1);
    if (!S) return;
    S.carried = true; S.carryX = x; S.carryY = y;
    S.wait = 99; S.spit = null; S.mood = 'ouch'; S.moodT = 1;
    // gripped a third of the way down: both ends hang from the talons and swing; the head dangles out in
    // front and wriggles, curling up now and then to snap at the bird; the tail hangs and twitches
    const n = Math.ceil(S.len / 0.05) + 1, g = Math.round(n * 0.3), f = E.face, sw = Math.sin(this.t * 3.1) * 0.3 - clamp(E.vx * 0.05, -0.5, 0.5);
    const lift = Math.max(0, Math.sin(this.t * 1.7)) ** 2;
    S.pts.length = n;
    S.pts[g] = { x, y: y - 0.03 };
    for (let j = 1; j <= g; j++) {
      const q = S.pts[g - j + 1], w = Math.min(1, j / g), end = clamp((j - g + 6) / 6, 0, 1);
      const a = -Math.PI / 2 + sw + f * (0.5 + 0.9 * Math.exp(-j / 5) + Math.sin(this.t * 6.5 - j * 0.45) * 0.5 * w + 2.2 * lift * end * end);
      S.pts[g - j] = { x: q.x + 0.05 * Math.cos(a), y: q.y + 0.05 * Math.sin(a) };
    }
    for (let j = 1; g + j < n; j++) {
      const q = S.pts[g + j - 1], a = -Math.PI / 2 + sw - f * (0.4 + 0.9 * Math.exp(-j / 5) - Math.sin(this.t * 5 - j * 0.3) * 0.22 * Math.min(1, j / 12));
      S.pts[g + j] = { x: q.x + 0.05 * Math.cos(a), y: q.y + 0.05 * Math.sin(a) };
    }
    S.rad = Math.hypot(x, y); S.a = Math.atan2(y, x);
  }

  eagleStrike(tg) {
    const E = this.eagle, n = this.rings.length;
    E.phase = 'strike';
    E.t = EAGLE_T.strike;
    E.res = 'slam';
    const near = (x, y, r) => Math.hypot(x - E.dtx, y - E.dty) < r;
    if (tg && tg.decoy && tg.exposed) { E.res = 'bounce'; this.decoyHit('eagle'); return; } // v3.4: fooled
    if (tg && tg.egg) {
      const egg = tg.egg, p = egg.body.getPosition();
      if (tg.exposed && near(p.x, p.y, 0.8) && this.channelOf(egg) >= n - 1) {
        if (this.armored(egg)) { E.res = 'bounce'; this.emit('eagleBounce', { egg, x: E.mx, y: E.my }); return; }
        if (egg.walk) egg.walk = 0; // (2026-12-10 Hatchlings: a walking hatchling is carried off like an egg)
        else if (egg.chick) { E.res = 'chick'; this.chickFlee(egg, 'eagle'); this.emit('eagleGrab', { kind: 'chick', x: p.x, y: p.y }); return; }
        E.res = 'grab'; E.carry = 'egg'; E.cid = egg.id; E.yx = p.x; E.yy = p.y;
        if (egg.joint) this.unMagnet(egg);
        if (egg.bubbleFix) this.popBubble(egg);
        egg.hold = null; egg.honey = 0;
        this.eagleHold(egg, p.x, p.y, 0, 0);
        this.emit('eagleGrab', { kind: 'egg', egg, x: p.x, y: p.y });
        return;
      }
    } else if (tg && tg.snake) {
      if (tg.exposed && near(tg.x, tg.y, 1.1)) {
        E.res = 'grab'; E.carry = 'snake'; E.cid = tg.snake.id + 1;
        this.eagleCarrySnake(E.mx, E.my);
        this.emit('eagleGrab', { kind: 'snake', x: tg.x, y: tg.y });
        return;
      }
    } else if (tg && tg.orb) {
      if (tg.exposed) {
        const o = tg.orb;
        o.alive = false;
        this.kill.push(o.body);
        E.res = 'grab'; E.carry = 'orb'; E.ctype = o.type;
        this.emit('eagleSteal', { power: o.type, x: o.x, y: o.y });
        return;
      }
    }
    if (Math.hypot(E.dtx, E.dty) > this.outerR + 0.1) { E.res = 'miss'; this.emit('eagleMiss', { x: E.x, y: E.y, why: 'dodged' }); return; }
    // solid ring under the talons: it slams into the vault
    this.emit('eagleSlam', { x: E.mx, y: E.my, exposed: E.exp });
    if (E.exp && !this.orbs.some((o) => o.alive && o.src === 'eagle')) {
      const o = this.addOrb('feather', n - 1, Math.atan2(E.my, E.mx), 'eagle');
      this.emit('eagleFeather', { x: E.mx, y: E.my, x2: o.x, y2: o.y });
    }
  }

  // carrying: an egg goes up and back in through the highest opening of the outer ring (from height when
  // that opening is near the top, else the talons put it in through the side); a snake is dropped outside
  // the top of the vault, far from the eggs; an orb is swallowed
  eagleCarry(dt) {
    const E = this.eagle, R = this.outerR, ring = this.rings[this.rings.length - 1];
    E.ct += dt;
    const k = clamp(E.ct / 0.35, 0, 1), sk = k * k * (3 - 2 * k);
    const hang = -EL.foot - (E.carry === 'egg' ? 0.22 : 0), hx = E.ox + (E.face * 0.04 * EAGLE_LEN - E.ox) * sk, hy = E.oy + (hang - E.oy) * sk; // talons swing under the body
    const out = () => { // away from the vault first: sideways and up from under it
      const d = Math.hypot(E.x, E.y) || 1, sd = E.x >= 0 ? 1 : -1, low = E.y < -R * 0.5;
      return [E.x + (E.x / d) * 1.4 + (low ? sd * 1.6 : 0), Math.max(E.y + (E.y / d) * 1.4 + 0.8, this.groundY + 1.6)];
    };
    if (E.carry === 'orb') {
      const [gx, gy] = out();
      this.eagleFly(gx, gy, 5, 9, dt);
      if (E.ct > 1.1) { this.emit('eagleEat', { power: E.ctype, x: E.x, y: E.y }); E.carry = null; E.phase = 'up'; E.t = 1.4; }
      return;
    }
    if (E.carry === 'snake') {
      const gx = clamp(E.x, -1.2, 1.2), gy = R + EL.foot + 0.6;
      const d = this.eagleFly(E.ct < 0.5 ? out()[0] : gx, E.ct < 0.5 ? out()[1] : gy, 5.5, 9, dt);
      this.eagleCarrySnake(E.x + hx, E.y + hy);
      if (E.ct > 0.8 && d < 0.4) { this.eagleRelease(); E.phase = 'up'; E.t = 1.4; }
      return;
    }
    const egg = this.eagleEgg();
    if (!egg) { E.carry = null; E.phase = 'up'; E.t = 1.4; return; }
    let best = null, bs = -2, sc = -9;
    const late = E.ct > EAGLE_T.carry, ea = Math.atan2(E.y, E.x);
    for (const g of ring.gaps) {
      if (!this.snakeGap(g) || g.len < 0.6) continue;
      const a = ring.body.getAngle() + g.a, s = Math.sin(a), v = s - (late ? 0.4 * Math.abs(wrap(a - ea)) : 0); // late: the nearest high one, not chasing round
      if (v > sc) { sc = v; bs = s; best = a; }
    }
    let d = 9, mode = 0;
    if (E.ct < 0.6) { const [gx, gy] = out(); this.eagleFly(gx, gy, 5, 10, dt); }
    else if (best != null && bs > 0.62) {
      // from height, straight down through the opening
      mode = 1;
      d = this.eagleFly(R * Math.cos(best) - hx, R * Math.sin(best) + 1.3 - hy, 5.5, 9, dt, 3);
    } else if (best != null && E.ct > EAGLE_T.carry) {
      // the player keeps the openings low: the talons put it in through the highest one
      mode = 2;
      this.eaglePose(R * Math.cos(best), R * Math.sin(best));
      d = this.eagleFly(E.cx, E.cy, 5, 10, dt, 4, true); // the camera follows it out to a side opening
    } else {
      const ox = Math.sin(this.t * 0.6) * 1.6;
      this.eagleFly(ox, R + 1.3 + EL.foot, 4.5, 7, dt);
    }
    const still = Math.abs(ring.omega || 0) < 0.3 || E.ct > EAGLE_T.carry + 4; // never let go over an opening that is swinging away (unless it never stops)
    if (mode === 2 && d < 1) {
      // the talons reach in through the opening and set it down inside
      const r = ring.r - RING_TH / 2 - 0.32, u = clamp((1 - d) / 0.75, 0, 1);
      const ix = r * Math.cos(best), iy = r * Math.sin(best);
      this.eagleHold(egg, E.x + hx + (ix - E.x - hx) * u, E.y + hy + (iy - E.y - hy) * u, 0, 0);
      if (u >= 1 && still) this.eagleRelease();
    } else {
      this.eagleHold(egg, E.x + hx, E.y + hy, E.vx, E.vy);
      if (mode === 1 && d < 0.3 && still) this.eagleRelease();
    }
  }

  // let go of whatever it holds where it is (a drop, a daze, the end of the level)
  eagleRelease() {
    const E = this.eagle;
    if (E.carry === 'egg') {
      const egg = this.eagleEgg();
      if (egg) {
        const b = egg.body;
        b.setActive(true);
        b.setLinearVelocity(Vec2(E.vx * 0.4, Math.min(0, E.vy * 0.4) - 0.4));
        b.setAwake(true);
        egg.ch = this.channelOf(egg);
        E.dropId = egg.id; E.dropT = 0; E.dropArm = 0;
        egg.eagleDropped = 1; // display only (the crack popup says why)
        const p = b.getPosition();
        this.emit('eagleDrop', { egg, x: p.x, y: p.y });
      }
    } else if (E.carry === 'snake') {
      const S = this.snakes.find((s) => s.id === E.cid - 1);
      if (S) {
        // back outside the vault, curled up on the top: it has to find its way in again
        const R = this.outerR + 1.0, a0 = clamp(Math.atan2(E.y, E.x), 0.35, Math.PI - 0.35), dir = E.face;
        S.carried = false; S.carryX = S.carryY = undefined;
        S.rad = R; S.a = a0; S.wait = 2; S.mood = 'ouch'; S.moodT = 1.5;
        const n = Math.ceil(S.len / 0.05) + 1;
        S.pts.length = 0;
        for (let i = 0; i < n; i++) S.pts.push(this.trailPt(S, {}, a0 - dir * (i * 0.05) / R, R)); // full trail points (a, r, pin), like a crawled trail
        this.emit('eagleDropSnake', { x: S.pts[0].x, y: S.pts[0].y, id: S.id });
      }
    }
    E.carry = null; E.cid = 0;
  }

  // a dropped egg: the crack ladder judges its landing (EAGLE_MODE.drop rings' worth of fall), once
  eagleDropTrack(dt) {
    const E = this.eagle;
    if (!E.dropId) return;
    const egg = this.eggs.find((e) => e.id === E.dropId);
    if (!egg || !egg.alive || egg.saved || (E.dropT += dt) > 5) { E.dropId = 0; return; }
    if (E.dropArm && egg.drop < 2) { E.dropId = 0; egg.safeT = Math.max(egg.safeT, 0.8); return; } // judged once: the tumble after is free
    egg.drop = this.EM.drop;
    egg.freefall = Math.max(egg.freefall, 1);
    E.dropArm = 1;
  }

  eagleDaze(by) {
    const E = this.eagle, R = this.outerR;
    if (E.carry) this.eagleRelease();
    E.phase = 'dazed';
    E.dk = by || E.res || ''; // why (frost, bolt, shock, flash, crow ...): the art shows a frozen eagle differently from a stunned one
    E.t = EAGLE_T.daze * this.EM.daze;
    // it reels away from the vault (out to the side when it hit the underside) and hangs there wobbling
    // it reels away and flops about in the open: beside the nest when it hit the underside, else outward
    const a = Math.atan2(E.y, E.x), sd = E.x >= 0 ? 1 : -1;
    if (Math.sin(a) < -0.45) { E.dzx = sd * Math.min(R * 0.7, 4.8); E.dzy = this.groundY + 0.8 * EAGLE_LEN; }
    else { E.dzx = clamp((R + 1.0) * Math.cos(a), -R + 0.45 * EAGLE_LEN, R - 0.45 * EAGLE_LEN); E.dzy = (R + 1.0) * Math.sin(a) + 0.5; }
    const dx = E.dzx - E.x, dy = E.dzy - E.y, l = Math.hypot(dx, dy) || 1;
    E.vx = (dx / l) * 4.5; E.vy = (dy / l) * 4.5 + 1.2;
    this.emit('eagleDazed', { x: E.x, y: E.y, by: by || E.res });
  }

  // Hazards that touch the sky call this (kind: 'gust' | 'bolt' | 'lavarock' | 'icicle' | ...). o = {x, y, dir, power, r}:
  // a gust (dir +1/-1, or {x, y}) shoves it and spoils a lock-on or dive; anything solid within o.r of it (or
  // with no position) dazes it and it lets go of what it carries. Returns true if the eagle was affected.
  hitEagle(kind, o = {}) {
    const E = this.eagle;
    if (!E || E.end || E.phase === 'away' || E.phase === 'enter') return false;
    const ox = o.x, oy = o.y;
    if (kind === 'gust') {
      const p = o.power ?? 1, dx = typeof o.dir === 'object' && o.dir ? o.dir.x : (o.dir ?? (this.wind >= 0 ? 1 : -1)), dy = typeof o.dir === 'object' && o.dir ? o.dir.y : 0.25;
      E.vx += dx * p * 3.5; E.vy += dy * p * 3.5;
      if (E.phase === 'warn' || E.phase === 'dive') { E.phase = 'up'; E.t = 1.5; this.emit('eagleMiss', { x: E.x, y: E.y, why: 'gust' }); }
      return true;
    }
    if (ox != null && oy != null && Math.hypot(ox - E.x, oy - E.y) > (o.r ?? 1.4)) return false;
    if (E.phase === 'dazed') { E.t = Math.max(E.t, 1); return true; }
    this.eagleDaze(kind);
    return true;
  }

  // the level is over: on a win it flies off; on a loss it perches on top of the vault and screeches
  eagleFlee(won) {
    const E = this.eagle;
    if (!E || E.end) return;
    if (E.carry) this.eagleRelease();
    E.end = won ? 'win' : 'lose';
    E.phase = won ? 'flee' : 'gloat';
    E.t = 0;
    this.emit('eagleFlee', { won: !!won, x: E.x, y: E.y });
  }

  eagleEnd(dt) {
    const E = this.eagle, R = this.outerR;
    if (!E.end) {
      if (E.phase === 'away') return;
      this.eagleFlee(this.state === 'winning' || this.state === 'won');
    }
    E.t += dt;
    if (E.phase === 'flee') this.eagleFly(E.face * (R + 14), R + 10, 11, 14, dt);
    else if (this.eagleFly(0, R + EL.perch, 6, 10, dt, 3) < 0.25 && !E.scr) { E.scr = 1; this.emit('eagleScreech', { x: E.x, y: E.y }); }
  }

  // Targets, best first: an exposed snake, chick, egg or orb in the outer channel; else an egg in the outer
  // channels it can still dive at (the ring shields it: a slam). A snake or orb right after the same kind of
  // catch scores lower, so it switches between them. With E, the locked target's current state.
  eagleTarget(E) {
    const n = this.rings.length, R = this.outerR;
    let best = null, bs = -1e9;
    const take = (s, o) => { if (s > bs) { bs = s; best = o; } };
    const again = (k) => (!E && this.eagle.last === k ? 200 : 0); // it took one of those last time: an egg looks better now
    const lure = this.p2EagleLure(E); // v3.4: a decoy is all it sees
    if (lure || (E && E.tk === 'decoy')) return lure;
    for (const e of this.aliveEggs()) {
      if (E && (E.tk === 'snake' || E.tk === 'orb' || E.tid !== e.id)) continue;
      if (e.id === this.eagle.cid || !e.body.isActive() || e.shrink > 0) continue; // v3.4: a shrunk egg is lost from view
      const c = this.channelOf(e), p = e.body.getPosition(), ex = c >= n - 1 && this.eagleReach(p.x, p.y);
      if (!E && (c >= n || c < n - 3 || (e.chick && c < n - 1))) continue;
      const s = (e.chick ? 320 : c === n - 1 ? 200 : 80 + c) + (ex ? 100 : 0) - (this.armored(e) ? 150 : 0);
      take(s, { kind: e.chick ? 'chick' : 'egg', id: e.id, x: p.x, y: p.y, egg: e, exposed: ex });
    }
    for (const S of this.snakes) {
      if (E && (E.tk !== 'snake' || E.tid !== S.id + 1)) continue;
      if (S.gone || S.carried || !S.inside || S.pts.length < 2) continue;
      const h = S.pts[0], d = Math.hypot(h.x, h.y), ex = d > R || (this.chAt(d) === n - 1 && this.eagleReach(h.x, h.y));
      if (!E && !ex) continue;
      take(380 - again('snake'), { kind: 'snake', id: S.id + 1, x: h.x, y: h.y, snake: S, exposed: ex });
    }
    for (const o of this.orbs) {
      if (E && (E.tk !== 'orb' || o.ph !== E.tph)) continue;
      if (!o.alive || o.src === 'eagle' || o.ch !== n - 1) continue;
      const ex = this.eagleReach(o.x, o.y);
      if (!E && !ex) continue;
      take(260 - again('orb'), { kind: 'orb', id: 0, x: o.x, y: o.y, orb: o, exposed: ex });
    }
    return best;
  }

  // Can the talons reach this point? Outside the vault always; inside, only near an opening in the outer ring.
  eagleReach(x, y) {
    const ring = this.rings[this.rings.length - 1], d = Math.hypot(x, y);
    if (d > ring.r + RING_TH / 2) return true;
    const a = Math.atan2(y, x), step = EAGLE_REACH / 6 / ring.r;
    for (let j = -6; j <= 6; j++) {
      const b = a + j * step;
      if (!this.solidAt(ring, ring.r * Math.cos(b), ring.r * Math.sin(b))) return true;
    }
    return false;
  }

  // danger cue (I8): 0..1 while a snake head is within one ring of an egg (or the eagle eyes one)
  dangerStep() {
    const n = this.rings.length;
    let lv = 0;
    for (const S of this.snakes) {
      if (S.gone || !S.inside || !S.pts.length) continue;
      const hc = this.chAt(S.rad), h = S.pts[0];
      for (const e of this.aliveEggs()) {
        const c = this.channelOf(e);
        if (c >= n || Math.abs(c - hc) > 1) continue;
        const p = e.body.getPosition();
        lv = Math.max(lv, clamp(1.25 - Math.hypot(p.x - h.x, p.y - h.y) / 3, 0.3, 1));
      }
    }
    const E = this.eagle;
    if (E && (E.phase === 'warn' || E.phase === 'dive') && E.tk !== 'snake' && E.tk !== 'orb') lv = Math.max(lv, E.reach ? 0.9 : 0.5);
    if (this.sals && this.sals.length) for (const e of this.aliveEggs()) lv = Math.max(lv, 0.7 * this.salThreat(e)); // v3.2: a breath aimed at an egg
    if (this.thieves.length) for (const e of this.aliveEggs()) lv = Math.max(lv, 0.8 * this.thiefThreat(e)); // v3.6: the thieves
    if (this.band) for (const e of this.aliveEggs()) lv = Math.max(lv, 0.8 * this.bandThreat(e)); // 0.8.17 bandit
    if (this.kit) for (const e of this.aliveEggs()) lv = Math.max(lv, 0.8 * this.kitThreat(e)); // 0.8.18 kits
    if (this.gators && (this.gators.length || this.mosqs.length)) for (const e of this.aliveEggs()) lv = Math.max(lv, 0.9 * this.bayouThreat(e)); // v3.7
    if (this.pips && this.pips.length) for (const e of this.aliveEggs()) lv = Math.max(lv, 0.5 * this.pipThreat(e)); // 0.8.17 pip: not wicked, a mild cue
    if (this.cocos && this.cocos.length) for (const e of this.aliveEggs()) lv = Math.max(lv, 0.5 * this.cocoThreat(e)); // 0.8.17 coco: cheeky, a mild cue
    if (this.rogues && this.rogues.length) for (const e of this.aliveEggs()) lv = Math.max(lv, 0.8 * this.rogueThreat(e)); // 0.8.23 rogue chicks: under a mark
    if (this.creeps && this.creeps.length) for (const e of this.aliveEggs()) lv = Math.max(lv, 0.6 * this.creepThreat(e)); // 0.8.18 creeper
    lv = Math.round(lv * 10) / 10;
    if (lv !== this.danger) { this.danger = lv; this.emit('danger', { level: lv }); }
  }

  predState() {
    return {
      snakes: this.snakes.map((S) => ({ ...S, pts: S.pts.map((q) => ({ ...q })), spit: S.spit ? { ...S.spit } : null, duel: S.duel ? { ...S.duel } : null, prowl: S.prowl ? { ...S.prowl } : undefined })), // (the prowl's pacing: its own copy, or the snapshot paces on with the live snake)
      barriers: this.barriers.map((b) => [b.alive, b.melt, b.burn, b.fire, b.venom]),
      eagle: this.eagle ? { ...this.eagle } : null,
      danger: this.danger,
      clash: [this.clashCD, this.clashN, this.predPts],
      vh: this.rings.map((r) => r.segs.map((g) => (g.vh ? 1 : 0))),
    };
  }

  predLoad(P) {
    if (!P) return;
    this.snakes = P.snakes.map((S) => ({ ...S, pts: S.pts.map((q) => ({ ...q })), spit: S.spit ? { ...S.spit } : null, duel: S.duel ? { ...S.duel } : null, prowl: S.prowl ? { ...S.prowl } : undefined }));
    P.barriers.forEach(([alive, melt, burn, fire, venom], i) => {
      const b = this.barriers[i];
      Object.assign(b, { melt, burn, fire, venom });
      if (!alive && b.alive) { b.alive = false; this.rings[b.ring].body.destroyFixture(b.fix); }
    });
    if (P.eagle) {
      this.eagle = { ...P.eagle };
      const e = this.eagle.carry === 'egg' && this.eagleEgg();
      if (e) e.body.setActive(false); // a catch in the talons is out of the physics world
    }
    this.danger = P.danger || 0;
    [this.clashCD, this.clashN, this.predPts] = P.clash || [0, 0, 0];
    (P.vh || []).forEach((r, i) => r.forEach((v, k) => { this.rings[i].segs[k].vh = v; }));
  }

  // ---------- weather (F6) ----------
  weatherStep(dt) {
    const X = this.wx, W = this.weather;
    if (W === 'thunder') {
      // a bolt picks a ring segment, flickers there for a second (fair warning), then strikes
      if (X.bolt) {
        if ((X.bolt.t -= dt) <= 0) this.strike(X.bolt);
      } else if ((X.next -= dt) <= 0) {
        X.next = 6 + this.rand() * 5;
        const ri = Math.floor(this.rand() * this.rings.length), ring = this.rings[ri];
        const alive = ring.segs.filter((g) => g.alive);
        if (alive.length) {
          X.bolt = { ri, si: ring.segs.indexOf(alive[Math.floor(this.rand() * alive.length)]), t: 1.1 };
          const p = this.boltPoint(X.bolt);
          this.emit('lightningWarn', { x: p.x, y: p.y, ring: ri });
        }
      }
    } else if (W === 'quake') {
      if (X.quake > 0) {
        X.quake -= dt;
        if ((X.qk -= dt) <= 0) {
          X.qk = 0.12;
          for (const e of this.aliveEggs()) if (e.honey <= 0) { const m = e.body.getMass(); e.body.applyLinearImpulse(Vec2((this.rand() - 0.5) * 1.2 * m, this.rand() * 0.6 * m), e.body.getPosition(), true); }
          for (const r of this.rocks) if (r.alive) { const m = r.body.getMass(); r.body.applyLinearImpulse(Vec2((this.rand() - 0.5) * 1.2 * m, this.rand() * 0.6 * m), r.body.getPosition(), true); }
        }
      } else if ((X.next -= dt) <= 0) {
        X.next = 7 + this.rand() * 2;
        X.quake = 1;
        X.qk = 0;
        this.emit('quake', { dur: 1 });
        animalsHit(this, 'quake', {}); // v3.1
      }
    } else if (W === 'embers') {
      // embers drift down from above; rings shield the eggs, gaps let embers through
      if ((X.ember -= dt) <= 0) {
        X.ember = 1.1 + this.rand() * 1.2;
        this.embers.push({ x: (this.rand() * 2 - 1) * this.outerR * 0.9, y: this.outerR + 0.8, vx: (this.rand() - 0.5) * 0.4, vy: -1.1 });
      }
      for (let i = this.embers.length - 1; i >= 0; i--) {
        const m = this.embers[i];
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        let gone = m.y < this.groundY;
        const d = Math.hypot(m.x, m.y);
        for (const ring of this.rings) if (!gone && Math.abs(d - ring.r) < RING_TH / 2 + 0.04 && this.solidAt(ring, m.x, m.y)) { gone = true; this.emit('emberFizz', { x: m.x, y: m.y }); }
        for (const e of this.aliveEggs()) {
          if (gone) break;
          const p = e.body.getPosition();
          if (Math.hypot(p.x - m.x, p.y - m.y) < 0.32) { gone = true; if (e.water > 0) this.emit('emberFizz', { x: m.x, y: m.y }); else { this.emit('emberHit', { x: m.x, y: m.y, egg: e }); this.crack(e, 0, 'ember'); } }
        }
        if (gone) this.embers.splice(i, 1);
      }
    }
  }

  boltPoint(B) {
    const ring = this.rings[B.ri], g = ring.segs[B.si];
    const a = ring.body.getAngle() + (g.a0 + g.a1) / 2;
    return { x: ring.r * Math.cos(a), y: ring.r * Math.sin(a) };
  }

  strike(B) {
    this.wx.bolt = null;
    const ring = this.rings[B.ri], p = this.boltPoint(B);
    ring.stun = Math.max(ring.stun, 1.5);
    this.emit('lightning', { x: p.x, y: p.y, ring: B.ri });
    animalsHit(this, 'bolt', { x: p.x, y: p.y, r: 0.8 }); // v3.1: snakes, the eagle and the thieves react
    for (const e of this.aliveEggs()) {
      const q = e.body.getPosition();
      if (Math.hypot(q.x - p.x, q.y - p.y) < 0.6) this.crack(e, 0, 'lightning');
    }
  }

  // Is there solid ring (a live segment or a closed shutter) at this world point's angle?
  solidAt(ring, x, y) {
    let la = Math.atan2(y, x) - ring.body.getAngle();
    la = ((la % TAU) + TAU) % TAU;
    for (const g of ring.segs) if (g.alive && !(g.melt > 0) && ((la >= g.a0 && la < g.a1) || (la + TAU >= g.a0 && la + TAU < g.a1))) return true;
    for (const g of ring.gaps) if (!this.snakeGap(g) && Math.abs(wrap(la - g.a)) < g.len / (2 * ring.r)) return true; // doors, curtains, grates
    return false;
  }

  // bonus objective (C3): level.bonus {kind:'turns', n} | {kind:'prize'} | {kind:'orbs'} | {kind:'time', s}
  bonusMet() {
    const B = this.level.bonus;
    if (!B || this.state !== 'won') return false;
    if (B.kind === 'turns') return this.turns <= B.n;
    if (B.kind === 'prize') return this.savedLog.some((s) => s.prize);
    if (B.kind === 'orbs') return this.orbsTaken >= this.orbsStart;
    if (B.kind === 'time') return this.timeLimit - this.timeLeft <= B.s * this.MD.fuse;
    return false;
  }

  // ---------- rewind (REWIND_S back; a run shorter than that goes back to its first snapshot) ----------
  // Snapshots are full world states (rings, burnt/broken segments, thorns, shutters, honey, eggs with
  // their powers and magnet ropes, orbs, bombs, rocks, snake, weather, nest), so a rewind is exact.
  snapshot() {
    return this.fullState();
  }

  canRewind() {
    return this.snaps.length > 0;
  }

  // Returns a new Sim holding the world as it was about `seconds` ago; the caller swaps it in.
  rewind(seconds = REWIND_S) {
    const want = this.t - seconds;
    let snap = this.snaps[0];
    for (const s of this.snaps) if (s.t <= want) snap = s;
    if (!snap) return null;
    const sim = Sim.fromState(this.level, { ...snap, state: 'play', endTimer: 0 }, this.opts);
    sim.snaps = this.snaps.filter((x) => x.t <= snap.t);
    sim.timeLeft = Math.max(this.timeLeft, snap.timeLeft);
    for (const e of sim.aliveEggs()) e.safeT = Math.max(e.safeT || 0, 0.8);
    sim.rewound = true;
    sim.emit('rewound', {});
    return sim;
  }

  // ---------- full state (planner / QA / rewind) ----------
  fullState() {
    const bodyS = (b) => { const p = b.getPosition(), v = b.getLinearVelocity(); return [p.x, p.y, b.getAngle(), v.x, v.y, b.getAngularVelocity()]; };
    const EGG_KEYS = ['id', 'alive', 'saved', 'cracks', 'fire', 'fireKind', 'stone', 'bubble', 'golden', 'crackCD', 'safeT', 'portalCD', 'ch', 'mult', 'freefall', 'comet', 'cometUsed', 'seed', 'magnet', 'water', 'zap', 'glow', 'chick', 'meteor', 'honey', 'honeyCD', 'prize'];
    EGG_KEYS.push('peckK', 'peckT', 'peckHit'); // predators (v3)
    EGG_KEYS.push('kind', 'guard', 'rockskin', 'curse', 'drop', 'lavaCD', 'fled'); // v3
    EGG_KEYS.push('sbub'); // the Bubble Chick's bubble (sim/strike.js)
    EGG_KEYS.push(...CHICK_KEYS); // v3.2 chick kinds
    EGG_KEYS.push('hotK'); // v3.2: the salamander breath that last scorched it
    EGG_KEYS.push('octo'); // v3.3: held by octopus (id + 1)
    EGG_KEYS.push(...P2_KEYS); // v3.4 powers
    EGG_KEYS.push('thf'); // v3.6: held by a thief (1) or in its den (2)
    EGG_KEYS.push('hc'); // world 8: in a hermit crab's shell (1), a King Crab claw (2) or its pile (3)
    EGG_KEYS.push('clamp'); // v3.7: held by a snapping turtle (id + 1)
    EGG_KEYS.push('grazeCD'); // v4.1: thorn grace cooldown
    EGG_KEYS.push('icy'); // L15: frozen by the frost gecko's lick
    EGG_KEYS.push('iceA', 'iceN', 'iceD', 'iceBy'); // 0.8.19 (aggroB): the shakes that crack the ice
    return {
      t: this.t, timeLeft: this.timeLeft, state: this.state, endTimer: this.endTimer, rs: this.rs, mode: this.mode, ag: this.ag,
      savedLog: this.savedLog.map((x) => ({ ...x })), combo: this.combo, lastSaveT: this.lastSaveT, nextEggId: this.nextEggId,
      turns: this.turns, orbsTaken: this.orbsTaken, orbsStart: this.orbsStart,
      rings: this.rings.map((r) => ({ a: r.body.getAngle(), target: r.target, stun: r.stun, moving: r.moving, tn: r.tnOn ? [r.tnA, r.tnIdle || 0, r.tnDone ? 1 : 0] : null, segs: r.segs.map((g) => [g.alive, g.hp, g.burn]), thorns: r.thorns.map((h) => [h.alive, h.ext]), gaps: r.gaps.map((g) => g.o), honey: r.honey.map((h) => h.dry) })),
      eggs: this.eggs.map((e) => {
        const o = {};
        for (const k of EGG_KEYS) o[k] = e[k];
        o.gates = [...(e.gates || [])];
        o.spk = [...(e.spk || [])];
        o.hold = e.hold ? { ...e.hold } : null;
        o.b = e.alive && !e.saved ? bodyS(e.body) : null;
        return o;
      }),
      ropes: this.eggs.filter((e) => e.joint && e.joint.a === e && e.alive && !e.saved).map((e) => ({ a: e.id, b: e.joint.b.id, len: e.joint.len })),
      bombs: this.bombs.map((b) => ({ alive: b.alive, lit: b.lit, fuse: b.fuse, b: b.alive ? bodyS(b.body) : null })),
      rocks: this.rocks.map((r) => ({ alive: r.alive, b: bodyS(r.body) })),
      orbs: this.orbs.filter((o) => o.alive).map(({ type, ch, a, rad, ph, sway, src }) => ({ type, ch, a, rad, ph, sway, src })),
      portals: this.portals.map((p) => [p.timer, p.k]),
      pred: this.predState(), // predators (v3)
      wx: { ...this.wx, bolt: this.wx.bolt ? { ...this.wx.bolt } : null },
      embers: this.embers.map((m) => ({ ...m })),
      nest: bodyS(this.nest), hr: this.reach ? this.reachState() : null,
      v3: this.v3State(),
      v31: v31State(this), // bosses (v3.1)
      chick: this.chickState(), // v3.2
      sal: this.salState(), // v3.2 lava salamander
      frog: this.frogState(), // v3.3 frog
      ally: this.allyState(), // v3.4 farm allies
      sea: this.seaState(), // v3.3 octopus and fish
      p2: this.p2State(), // v3.4 powers
      stk: this.stkState(), // Chick Strike powers
      thieves: this.thiefState(), // v3.6 the weasel and the rats
      pip: this.pipState(), // 0.8.17 pip
      coco: this.cocoState(), // 0.8.17 coco
      rogue: this.rogueState(), // 0.8.23 rogue chicks
      guard: this.guardState(), // 0.8.23 Guard the Nest: the waves
      creep: this.creepState(), // 0.8.18 creeper
      band: this.bandState(), // 0.8.17 bandit
      mn: this.menaceState(), // 0.8.19 the menace engine
      kit: this.kitState(), // 0.8.18 kits
      reef: this.reefState(), // world 8
      cw: this.cwState(), owl: this.owlState(), // v4 the clockwork cast and the Clockwork Owl
      bayou: this.bayouState(), // v3.7 Gator Bayou
      perk: this.perkState(), // egg skin powers: what is used up
      ...(this.beams ? { beam: JSON.parse(JSON.stringify({ b: this.beams, r: this.beamRage || null })) } : {}), // 2026-12-12 the beam: its phase, aim, mirror and cuts (so the planner plays the beam that is really there)
    };
  }

  static fromState(level, S, opts = {}) {
    const sim = new Sim(level, { ...opts, mode: opts.mode || S.mode, aggro: opts.aggro ?? S.ag });
    const setB = (b, a) => { b.setTransform(Vec2(a[0], a[1]), a[2]); b.setLinearVelocity(Vec2(a[3], a[4])); b.setAngularVelocity(a[5]); };
    Object.assign(sim, { t: S.t, timeLeft: S.timeLeft, state: S.state, endTimer: S.endTimer, rs: S.rs, combo: S.combo, lastSaveT: S.lastSaveT, nextEggId: S.nextEggId, turns: S.turns || 0, orbsTaken: S.orbsTaken || 0, orbsStart: S.orbsStart ?? sim.orbsStart });
    sim.savedLog = S.savedLog.map((x) => ({ ...x }));
    S.rings.forEach((rs, i) => {
      const r = sim.rings[i];
      r.body.setTransform(Vec2(0, 0), rs.a);
      r.target = r.body.getAngle() + (rs.target - rs.a); // planck wraps the angle past +-180 deg: keep the target relative
      r.stun = rs.stun || 0;
      r.moving = rs.moving;
      r.tnOn = !!rs.tn; if (rs.tn) { r.tnA = rs.tn[0]; r.tnIdle = rs.tn[1]; r.tnDone = !!rs.tn[2]; }
      rs.segs.forEach(([alive, hp, burn], k) => { const g = r.segs[k]; g.hp = hp; g.burn = burn; if (!alive && g.alive) { g.alive = false; r.body.destroyFixture(g.fix); } });
      rs.thorns.forEach(([alive, ext], k) => { const h = r.thorns[k]; h.ext = ext; if (!alive && h.alive) { h.alive = false; if (h.fix) r.body.destroyFixture(h.fix); } });
      (rs.gaps || []).forEach((o, k) => { r.gaps[k].o = o; });
      (rs.honey || []).forEach((d, k) => { r.honey[k].dry = d; });
    });
    for (const e of sim.eggs) sim.world.destroyBody(e.body);
    sim.eggs = [];
    for (const es of S.eggs) {
      if (es.b) {
        const egg = sim.addEgg(es.b[0], es.b[1], es.cracks, { golden: es.golden, kind: es.kind });
        setB(egg.body, es.b);
        const { b, gates, spk, stone, bubble, magnet, chick, hold, alive, saved, ...rest } = es;
        Object.assign(egg, rest, { gates: new Set(gates || []), spk: new Set(spk || []), hold: hold ? { ...hold } : null });
        if (stone > 0) { sim.setStone(egg, true); egg.stone = stone; }
        if (bubble > 0) { sim.setBubble(egg); egg.bubble = bubble; }
        if (chick) sim.hatch(egg, true);
      } else {
        sim.eggs.push({ id: es.id, alive: es.alive, saved: es.saved, cracks: es.cracks, body: null, mult: es.mult, prize: es.prize, chick: es.chick, kind: es.kind, fled: es.fled });
      }
    }
    for (const r of S.ropes || []) {
      const a = sim.eggs.find((e) => e.id === r.a && e.body), b = sim.eggs.find((e) => e.id === r.b && e.body);
      if (!a || !b) continue;
      const j = sim.world.createJoint(new RopeJoint({ maxLength: r.len, collideConnected: true }, a.body, b.body, a.body.getPosition()));
      a.joint = b.joint = { j, a, b, len: r.len };
      a.magnet = b.magnet = S.eggs.find((e) => e.id === r.a).magnet;
    }
    for (const o of sim.orbs) sim.world.destroyBody(o.body);
    sim.orbs = [];
    for (const o of S.orbs || []) Object.assign(sim.addOrb(o.type, o.ch, o.a, o.src, o.rad), { ph: o.ph, sway: o.sway });
    (S.portals || []).forEach(([timer, k], i) => Object.assign(sim.portals[i], { timer, k }));
    sim.predLoad(S.pred); // predators (v3)
    if (S.wx) sim.wx = { ...S.wx, bolt: S.wx.bolt ? { ...S.wx.bolt } : null };
    sim.embers = (S.embers || []).map((m) => ({ ...m }));
    sim.v3Restore(S.v3);
    v31Load(sim, S.v31); // bosses (v3.1)
    sim.chickRestore(S.chick); // v3.2
    sim.salLoad(S.sal); // v3.2 lava salamander
    sim.frogLoad(S.frog); // v3.3 frog
    sim.allyLoad(S.ally); // v3.4 farm allies
    sim.seaLoad(S.sea); // v3.3 octopus and fish
    sim.p2Load(S.p2); // v3.4 powers
    sim.stkLoad(S.stk); // Chick Strike powers
    sim.thiefLoad(S.thieves); // v3.6 the weasel and the rats
    sim.pipLoad(S.pip); // 0.8.17 pip
    sim.cocoLoad(S.coco); // 0.8.17 coco
    sim.rogueLoad(S.rogue); // 0.8.23 rogue chicks
    sim.guardLoad(S.guard); // 0.8.23 Guard the Nest: the waves
    sim.creepLoad(S.creep); // 0.8.18 creeper
    sim.bandLoad(S.band); // 0.8.17 bandit
    sim.menaceLoad(S.mn); // 0.8.19 the menace engine
    sim.kitLoad(S.kit); // 0.8.18 kits
    sim.reefLoad(S.reef); // world 8
    sim.cwLoad(S.cw); sim.owlLoad(S.owl); // v4
    sim.bayouLoad(S.bayou); // v3.7 Gator Bayou
    sim.perkLoad(S.perk); // egg skin powers
    if (S.beam && sim.beams) { sim.beams = JSON.parse(JSON.stringify(S.beam.b)); sim.beam = sim.beams[0]; sim.beamRage = S.beam.r ? { ...S.beam.r, keys: { ...(S.beam.r.keys || {}) } } : null; } // 2026-12-12 the beam
    sim.events.length = 0;
    S.bombs.forEach((bs, i) => { const b = sim.bombs[i]; Object.assign(b, { lit: bs.lit, fuse: bs.fuse }); if (!bs.alive) { b.alive = false; sim.world.destroyBody(b.body); } else setB(b.body, bs.b); });
    S.rocks.forEach((rs, i) => setB(sim.rocks[i].body, rs.b));
    setB(sim.nest, S.nest);
    if (sim.reach) sim.reachLoad(S.hr);
    sim.rs = S.rs; // re-creating eggs and orbs above drew from the rng
    sim.snaps = [];
    return sim;
  }

  // ---------- v3 physics ----------
  // Gaps of a ring: level gaps (flags curtain, grate) plus the spec shorthands: curtain: n (the first n
  // open gaps get a thorn curtain), grate: n (n grated openings in the middle of the widest solid arcs).
  v3Gaps(spec, r) {
    const cur = () => ({ alive: true, burn: 0, burning: false, fixes: [] });
    const gaps = (spec.gaps || []).map((g) => ({ a: deg(g.a), len: g.len || (g.grate ? 0.7 : 0.78), x: g.x || 1, shut: g.shut || null, o: 1, curtain: g.curtain ? cur() : null, grate: !!g.grate }));
    for (let k = 0, n = spec.curtain || 0; k < gaps.length && n > 0; k++) if (!gaps[k].grate && !gaps[k].curtain) { gaps[k].curtain = cur(); n--; }
    // v3.3 vines: spec.vine = n (or {n, grow, wait}): the first n plain gaps get a thorn vine that starts bare
    // (a level gap can also carry vine: 1 itself, which is what the generator writes)
    const V = spec.vineOpts || (typeof spec.vine === 'object' ? spec.vine : { n: spec.vine || 0 });
    const m = VINE_MODE[this.mode] || 1;
    const vine = () => ({ ...cur(), alive: false, vine: { grow: (V.grow || VINE.grow) * m, wait: (V.wait || VINE.wait) * m }, u: 0, w: (V.delay ?? 1.5) * m });
    (spec.gaps || []).forEach((g, k) => { if (g.vine && !gaps[k].curtain && !gaps[k].grate) gaps[k].curtain = vine(); });
    for (let k = 0, n = V.n || 0; k < gaps.length && n > 0; k++) {
      if (gaps[k].grate || gaps[k].curtain) continue;
      gaps[k].curtain = vine();
      n--;
    }
    for (let k = 0; k < (spec.grate || 0); k++) {
      let best = null;
      for (const arc of solidArcs(r, gaps)) if (!best || arc[1] - arc[0] > best[1] - best[0]) best = arc;
      if (!best || (best[1] - best[0]) * r < 1.6) break;
      gaps.push({ a: wrap((best[0] + best[1]) / 2), len: 0.7, x: 1, shut: null, o: 1, curtain: null, grate: true });
    }
    return gaps;
  }

  // One-way rings (G22), and fixtures across special gaps: thorn curtains (G20/I7), grates (I4), and
  // bars across gaps too narrow for an ostrich egg (only made when the level has one).
  v3Ring(ring) {
    ring.oneway = Math.sign(ring.spec.oneway || 0);
    const r = ring.r, ri = r - RING_TH / 2, ro = r + RING_TH / 2, big = (this.level.eggKinds || []).includes('ostrich');
    const across = (g, kind) => {
      const half = g.len / (2 * r), n = Math.max(2, Math.ceil(g.len / 0.2)), out = [];
      for (let k = 0; k < n; k++) {
        const b0 = g.a - half + (2 * half * k) / n, b1 = g.a - half + (2 * half * (k + 1)) / n;
        out.push(ring.body.createFixture({
          shape: new Polygon([Vec2(ri * Math.cos(b0), ri * Math.sin(b0)), Vec2(ro * Math.cos(b0), ro * Math.sin(b0)), Vec2(ro * Math.cos(b1), ro * Math.sin(b1)), Vec2(ri * Math.cos(b1), ri * Math.sin(b1))]),
          friction: 0.4, restitution: 0.1, ...filt('RING'), userData: { kind, gap: g, ring },
        }));
      }
      return out;
    };
    for (const g of ring.gaps) {
      if (g.curtain) g.curtain.fixes = across(g, 'curtain');
      else if (g.grate) across(g, 'grate');
      else if (big && g.len < OSTRICH_GAP) { g.narrow = true; across(g, 'narrow'); } // drawn as a bar (only the ostrich is held)
    }
  }

  // Contacts switched off before any impact is measured: melted ring, grate (quail and debris pass),
  // narrow-gap bar (only an ostrich is held), a burnt curtain or debris through a curtain.
  v3Pass(ua, ub) {
    if (this.p2Pass(ua, ub)) return true; // v3.4: shrunk eggs through grates, iron through sponge, iron bars
    for (const [u, o] of [[ua, ub], [ub, ua]]) {
      if (u.kind === 'seg' && u.seg.melt > 0) return true;
      if (u.kind === 'grate') return !o.kind || (o.kind === 'egg' && o.egg.kind === 'quail');
      if (u.kind === 'narrow') return !(o.kind === 'egg' && o.egg.kind === 'ostrich');
      if (u.kind === 'curtain') return !u.gap.curtain.alive || !o.kind;
    }
    return false;
  }

  // Egg contacts with v3 rules. Returns true when it has dealt with the contact.
  v3Contact(c, egg, other) {
    if (!egg || !egg.alive || egg.saved || !other) return false;
    if (this.p2Contact(c, egg, other)) return true; // v3.4: brittle thorns, cannonballs, the live ring
    if (v31Contact(this, c, egg, other)) return true; // bosses (v3.1): ice patches, temporary walls
    if (other.kind === 'curtain') { this.curtainTouch(c, egg, other); return true; }
    const heavy = egg.stone > 0 || (egg.kind === 'ostrich' && egg.drop >= 2);
    if (other.kind === 'thorn' && other.thorn.alive && egg.fire <= 0) {
      // stone, and an ostrich falling 2+ rings, flatten the whole cluster (G16, I3)
      if (heavy) { c.setEnabled(false); const th = other.thorn; this.defer(() => this.smashCluster(th, egg)); return true; }
      if (egg.guard > 0) return true; // guardian feather: thorns can't hurt, the egg bumps off
    }
    if (other.kind === 'seg' && heavy) {
      const sg = other.seg;
      if (sg.alive && sg.ring.M.hp && sg.hp < sg.ring.M.hp && !sg.dying) { sg.dying = true; this.defer(() => this.breakSeg(sg, 'shatter')); }
    }
    return false;
  }

  smashCluster(th, egg) {
    const ring = th.ring;
    let n = 0;
    for (const o of ring.thorns) if (o.alive && o.side === th.side && Math.abs(wrap(o.a - th.a)) * ring.r < 0.45) { this.removeThorn(o, 'snap'); n++; }
    if (n) { const p = egg.body.getPosition(); this.emit('smash', { egg, n, x: p.x, y: p.y }); }
  }

  // Thorn curtain: only fire (red or black flame) burns it away; it hurts everything else like a thorn.
  curtainTouch(c, egg, u) {
    const g = u.gap, C = g.curtain, ring = u.ring;
    if (!C.alive) { c.setEnabled(false); return; }
    const at = () => ring.body.getWorldPoint(Vec2(ring.r * Math.cos(g.a), ring.r * Math.sin(g.a)));
    if (egg.fire > 0 && (egg.fireKind === 'fire_red' || egg.fireKind === 'fire_black')) {
      if (!C.burning) { C.burning = true; this.defer(() => { const p = at(); this.emit('curtainBurn', { x: p.x, y: p.y, ring: ring.i }); }); }
      return; // the egg sits on it while it burns
    }
    if (C.burning || egg.stone > 0 || egg.guard > 0) return; // stone and the feather just bump off
    if (egg.bubbleFix) { if (!egg.popping) { egg.popping = true; egg.safeT = 0.4; this.defer(() => { egg.popping = false; this.popBubble(egg, true); }); } return; }
    if (egg.golden) { egg.golden = 0; egg.safeT = 0.6; this.emit('goldenSave', { egg }); return; }
    if (egg.safeT > 0) return;
    const key = 'c' + ring.i + ':' + ring.gaps.indexOf(g);
    if ((this.MD.softThorns || this.level.softCurtain) && !egg.chick) {
      // Easy, and the level that first teaches the curtain (level.softCurtain): a crack (never the breaking one) and a shove off, once per touch
      if (!egg.spk.has(key)) {
        egg.spk.add(key);
        this.defer(() => {
          if (!egg.alive || egg.saved) return;
          if (egg.cracks < 2) this.crack(egg, 0, 'curtain');
          const b = egg.body, p = b.getPosition(), q = at(), dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy) || 1, m = b.getMass() * 1.6 * this.vs;
          b.applyLinearImpulse(Vec2((dx / d) * m, (dy / d) * m), p, true);
        });
      }
      return;
    }
    egg.safeT = 1;
    c.setEnabled(false);
    this.defer(() => { egg.safeT = 0; this.breakEgg(egg, 'curtain'); });
  }

  v3EndContact(ua, ub) {
    for (const [u, o] of [[ua, ub], [ub, ua]]) if (u.kind === 'egg' && o.kind === 'curtain') u.egg.spk.delete('c' + o.ring.i + ':' + o.ring.gaps.indexOf(o.gap));
  }

  // Can ring turn by delta? One-way rings (and a gear partner's one-way) say which way.
  canTurn(ring, delta) {
    if (ring.lock > 0) return false; // bosses (v3.1): frozen or punched
    if (ring.oneway && Math.sign(delta) !== ring.oneway) return false;
    if (ring.gear) for (const r of ring.gear) if (r !== ring && r.oneway && (Math.abs(r.i - ring.i) % 2 ? -1 : 1) * Math.sign(delta) !== r.oneway) return false;
    return true;
  }
  // Is gap g a way down for this egg?
  gapOpenFor(g, egg) {
    if (g.curtain && g.curtain.alive) return false;
    if (g.grate) return !!egg && egg.kind === 'quail';
    if (egg && egg.kind === 'ostrich' && g.len < OSTRICH_GAP) return false;
    return true;
  }

  // after the gear pass: a one-way ring (and its gear partner) never turns the wrong way; under the
  // hourglass the player's rings keep their real-time speed while the world runs at half speed
  v3Rings() {
    for (const ring of this.rings) {
      if (!ring.oneway || ring.motor || ring.omega * ring.oneway >= 0) continue;
      for (const r of ring.gear || [ring]) { r.omega = 0; r.target = r.body.getAngle(); }
    }
    if (this.slowT > 0) for (const ring of this.rings) if (!ring.motor) ring.omega *= 2;
  }

  fuseRate() {
    return this.slowT > 0 ? 0 : this.curseT > 0 ? 2 : 1; // hourglass stops the fuse, the curse doubles it
  }

  // crack ladder (G34): cracks for a fall through n rings at once. 1 ring is always safe; 2 = 1 crack,
  // 3 = 2, 4+ = broken. Easy is one ring gentler, a quail one ring harsher, water halves it.
  fallDamage(egg, n) {
    if (n < 2 || this.water) return 0; // underwater nothing falls hard: cracks come from spikes, claws, stings
    let d = n - 1 - (this.mode === 'easy' ? 1 : 0) + (egg.kind === 'quail' || egg.shrink > 0 ? 1 : 0); // v3.4: shrunk = quail
    if (egg.water > 0) d = Math.floor(d / 2);
    return Math.max(0, d);
  }
  landSafe(egg) {
    return egg.soft ? 'sponge' : egg.chick ? 'chick' : egg.bubbleFix ? 'bubble' : egg.stone > 0 ? 'stone' : egg.guard > 0 ? 'feather' : egg.honey > 0 ? 'honey' : null;
  }
  landFall(egg) {
    const n = egg.drop, p = egg.body.getPosition();
    egg.drop = 0;
    const why = this.landSafe(egg), d = why ? 0 : this.fallDamage(egg, n);
    if (!d) { this.emit('softLand', { egg, rings: n, why: why || (egg.water > 0 ? 'water' : 'ok'), x: p.x, y: p.y }); return; }
    this.emit('fallLand', { egg, rings: n, dmg: d, x: p.x, y: p.y });
    if (egg.cracks + d >= 3) { egg.cracks = 3; this.breakEgg(egg, 'fall'); } else this.crack(egg, 0, 'fall', d);
  }

  // Global powers (G29 hourglass, G39 feather, G40 rock skin, G30 curse orb).
  v3Power(t, egg) {
    const T = V3_POWER[t], eggs = this.aliveEggs();
    if (t === 'hourglass') this.slowT = T;
    else if (t === 'curse') { this.curseT = T; for (const e of eggs) e.curse = T; }
    else if (t === 'feather') { this.guardT = T; for (const e of eggs) e.guard = T; }
    else if (t === 'rockskin') {
      this.skinT = T;
      for (const e of eggs) if (!e.chick) { e.rockskin = T; if (e.stone > 0) e.stone = Math.max(e.stone, T); else { this.setStone(e, true); e.stone = T; } }
    }
    this.emit('powerOn', { power: t, dur: T, egg });
  }

  // per egg, every step (inside the egg loop)
  v3Egg(egg, dt) {
    const b = egg.body;
    if (egg.guard > 0) egg.guard -= DT; // power timers run in real time, also under the hourglass
    if (egg.curse > 0) egg.curse -= DT;
    if (egg.rockskin > 0) egg.rockskin -= DT;
    if (egg.lavaCD > 0) egg.lavaCD -= DT;
    // portal suction (G18): a pull toward the mouth from every side, growing near the centre
    const p = b.getPosition(), m = b.getMass();
    for (const pt of this.portals) {
      if (!pt.pull || egg.portalCD > 0 || egg.honey > 0) continue;
      const dx = pt.ax - p.x, dy = pt.ay - p.y, d = Math.hypot(dx, dy);
      if (d > pt.pull || d < 1e-3 || this.chAt(Math.hypot(p.x, p.y)) !== this.chAt(Math.hypot(pt.ax, pt.ay))) continue;
      const k = 1 - d / pt.pull, f = m * (3 + 16 * k * k) * this.pushK(egg);
      b.applyForceToCenter(Vec2(((dx + dy * 0.25) / d) * f, ((dy - dx * 0.25) / d) * f), true);
    }
    // duck egg: floats and rides a water current
    if (egg.kind === 'duck' && this.weather === 'current') b.applyForceToCenter(Vec2(this.wind * this.gk * m * 0.8, m * this.g * 0.8), true);
  }

  // world things, every step in play
  v3Step(dt) {
    const off = (k, power) => { if (this[k] > 0 && (this[k] -= DT) <= 0) { this[k] = 0; this.emit('powerOff', { power }); } };
    off('slowT', 'hourglass');
    off('guardT', 'feather');
    off('skinT', 'rockskin');
    off('curseT', 'curse');
    if (this.scareT > 0) { // the Scarecrow: whoever is in the vault, or comes in, is scared off again and again until it falls
      // 2026-12-11 (mykee: 20 s -> 6 s, "make it a bit challenging"): its 6 s start with the first villain in the vault
      // (a short Scarecrow that ran out before a late villain came would be no help at all); until then it stands and waits
      const first = this.scareT === (this.scare0 || SCARE_S);
      if ((this.scareTick -= DT) <= 0) { this.scareTick = 0.6; if (!this.scareGo && this.stkTargets().length) this.scareGo = true; this.scareQuiet = !first; this.p2All('scare', Math.min(2.5, this.scareT + 0.6)); this.scareQuiet = false; }
      if (this.scareGo) off('scareT', 'scarecrow');
    }
    if (this.curseT > 0 && (this.jitT -= DT) <= 0) {
      this.jitT = 0.18; // cursed eggs twitch
      for (const e of this.aliveEggs()) if (e.curse > 0 && e.honey <= 0) { const m = e.body.getMass(); e.body.applyLinearImpulse(Vec2((this.rand() - 0.5) * 0.8 * m, this.rand() * 0.4 * m), e.body.getPosition(), true); }
    }
    for (const ring of this.rings) {
      for (const sg of ring.segs) {
        if (!(sg.melt > 0)) continue;
        // a melted hole re-forms after HOLE_T, but never into an egg
        if ((sg.melt -= dt) <= 0) { sg.melt = this.eggOnSeg(ring, sg) ? 0.05 : 0; if (!sg.melt) { sg.vh = 0; sg.bh = 0; this.emit('meltHeal', { ring: ring.i }); } }
      }
      for (const g of ring.gaps) {
        const C = g.curtain;
        if (!C || !C.alive || !C.burning || (C.burn += DT / CURTAIN_BURN) < 1) continue;
        C.alive = false;
        if (C.vine) { C.u = 0; C.w = C.vine.wait; C.burning = false; C.burn = 0; } // burnt back to the root: it regrows
        else for (const f of C.fixes) this.killFix.push([ring.body, f]);
        const q = ring.body.getWorldPoint(Vec2(ring.r * Math.cos(g.a), ring.r * Math.sin(g.a)));
        this.emit('curtainGone', { x: q.x, y: q.y, ring: ring.i, vine: !!C.vine, venom: C.venom ? 1 : 0 });
      }
      for (const g of ring.gaps) {
        const C = g.curtain;
        if (!C || !C.vine || C.alive) continue;
        if (C.w > 0) { C.w -= dt; continue; }
        if (C.u < 1) { C.u = Math.min(1, C.u + dt / C.vine.grow); continue; }
        if (this.eggInGap(ring, g)) continue; // it waits for the egg to get out of the way
        C.alive = true; C.burn = 0; C.burning = false;
        const q = ring.body.getWorldPoint(Vec2(ring.r * Math.cos(g.a), ring.r * Math.sin(g.a)));
        this.emit('vineClose', { x: q.x, y: q.y, ring: ring.i });
      }
    }
    if (!this.stkFrozen()) this.lavaStep(dt); // Tick-Tock: lava rocks hang where they are
    v31Step(this, dt); // bosses (v3.1): boss attacks, falling ice (replaces the old top-down icicles), walls, ring locks
  }

  // is an egg in (or right at) this gap's opening?
  eggInGap(ring, g) {
    const A = ring.body.getAngle() + g.a, half = g.len / 2 + 0.3;
    for (const e of this.aliveEggs()) {
      const p = e.body.getPosition(), d = Math.hypot(p.x, p.y);
      if (Math.abs(d - ring.r) > RING_TH / 2 + 0.38) continue;
      if (Math.abs(wrap(Math.atan2(p.y, p.x) - A)) * ring.r < half) return true;
    }
    return false;
  }

  eggOnSeg(ring, sg) {
    for (const e of this.aliveEggs()) {
      const p = e.body.getPosition(), d = Math.hypot(p.x, p.y);
      if (Math.abs(d - ring.r) > RING_TH / 2 + 0.3) continue;
      const la = ((Math.atan2(p.y, p.x) - ring.body.getAngle()) % TAU + TAU) % TAU, pad = 0.3 / ring.r;
      for (const x of [la, la + TAU, la - TAU]) if (x > sg.a0 - pad && x < sg.a1 + pad) return true;
    }
    return false;
  }

  // Lava rocks (G31): telegraphed, they arc in from the backdrop onto a ring (ROCK_FLY), sit there
  // glowing (ROCK_SIT: touching one blasts the egg away and cracks it), then melt a hole through the
  // ring that stays open for HOLE_T. A water egg cools a rock away.
  rockAt(k) {
    const ring = this.rings[k.ri];
    return ring.body.getWorldPoint(Vec2(ring.r * Math.cos(k.la), ring.r * Math.sin(k.la)));
  }
  lavaStep(dt) {
    const LV = this.level.lava;
    if (LV && typeof LV === 'object' && (this.v3T.lava -= dt) <= 0) {
      // 0.8.19 (aggroB): the volcano throws them (sim/salamander.js VOLC): the same seeded targets, sparser, a rumble first
      const vb = !!this.salHot;
      this.v3T.lava = (LV.every || 7) * (vb ? VOLC.every : 1);
      const ri = Math.floor(this.rand() * this.rings.length), ring = this.rings[ri];
      const wa = -Math.PI / 2 + (this.rand() - 0.5) * Math.PI * 1.3;
      const k = { ri, la: wa - ring.body.getAngle(), ph: vb ? 'rumble' : 'fly', t: 0, x0: (this.rand() - 0.5) * this.outerR, y0: this.outerR + 3, x: 0, y: 0, v: vb ? 1 : 0 };
      if (vb) { k.x0 = VOLC.x * this.outerR; k.y0 = this.outerR + VOLC.y; }
      const q = this.rockAt(k);
      k.x = k.x0; k.y = k.y0;
      this.lavaRocks.push(k);
      this.emit(vb ? 'volcRumble' : 'lavaWarn', { x: q.x, y: q.y, ring: ri, t: VOLC.rumble + VOLC.fly });
    }
    for (let i = this.lavaRocks.length - 1; i >= 0; i--) {
      const k = this.lavaRocks[i], q = this.rockAt(k);
      k.t += dt;
      if (k.ph === 'rumble') { k.x = q.x; k.y = q.y; if (k.t >= VOLC.rumble) { k.ph = 'fly'; k.t = 0; this.emit('lavaWarn', { x: q.x, y: q.y, ring: k.ri, volc: 1 }); } continue; } // 0.8.19 the mountain rumbles and puffs
      if (k.ph === 'fly') {
        const f = Math.min(1, k.t / (k.v ? VOLC.fly : ROCK_FLY));
        k.x = k.x0 + (q.x - k.x0) * f;
        k.y = k.y0 + (q.y - k.y0) * f + 1.6 * Math.sin(Math.PI * f);
        if (f >= 1) {
          k.ph = 'sit'; k.t = 0;
          this.emit('lavaLand', { x: q.x, y: q.y, ring: k.ri, volc: k.v ? 1 : 0 });
          animalsHit(this, 'rock', { x: q.x, y: q.y, r: 0.75 }); // v3.1: animals feel it too
          if (k.v && this.salHot) { this.salHeatArc(k.ri, k.la, VOLC.len); continue; } // 0.8.19: a volcano bomb makes its section red-hot (the salamander's hot rule)
          if (this.rockHits(k, q, 0.75)) { this.lavaRocks.splice(i, 1); continue; }
        }
        continue;
      }
      k.x = q.x; k.y = q.y;
      for (const S of this.snakesNear(q.x, q.y, 0.5)) if (!(S.stun > 0)) this.hitSnake(S, 'lava', { x: q.x, y: q.y });
      if (!k.v && this.rockHits(k, q, 0.4)) { this.lavaRocks.splice(i, 1); continue; } // (a volcano bomb's heat does the cracking)
      if (k.t >= ROCK_SIT) {
        const ring = this.rings[k.ri], half = HOLE_LEN / (2 * ring.r);
        for (const sg of ring.segs) if (sg.alive && Math.abs(wrap((sg.a0 + sg.a1) / 2 - k.la)) < half) { sg.melt = HOLE_T; sg.vh = 0; }
        this.emit('lavaMelt', { x: q.x, y: q.y, ring: k.ri });
        this.lavaRocks.splice(i, 1);
      }
    }
  }
  // eggs within R of a landed rock: a water egg cools it (returns true: rock gone), others are blasted
  rockHits(k, q, R) {
    for (const e of this.aliveEggs()) {
      const p = e.body.getPosition(), dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy);
      if (d > R) continue;
      if (e.water > 0) { this.emit('lavaCool', { egg: e, x: q.x, y: q.y }); return true; }
      if (e.lavaCD > 0) continue;
      e.lavaCD = 0.8;
      if (e.honey > 0) { e.honey = 0; e.hold = null; e.honeyCD = 1; }
      const m = e.body.getMass() * 4.5, u = d || 1;
      e.body.applyLinearImpulse(Vec2((dx / u) * m, (dy / u) * m + m * 0.3), p, true);
      this.emit('lavaBlast', { egg: e, x: p.x, y: p.y });
      this.crack(e, 0, 'lavarock');
    }
    return false;
  }

  v3State() {
    return {
      slowT: this.slowT, curseT: this.curseT, jitT: this.jitT, guardT: this.guardT || 0, skinT: this.skinT || 0, scareT: this.scareT || 0, scareTick: this.scareTick || 0, scareGo: !!this.scareGo, v3T: { ...this.v3T },
      lavaRocks: this.lavaRocks.map((k) => ({ ...k })), icicles: this.icicles.map((c) => ({ ...c })),
      rings: this.rings.map((r) => ({ melt: r.segs.map((g) => g.melt || 0), cur: r.gaps.map((g) => (g.curtain ? [g.curtain.alive, g.curtain.burn, g.curtain.burning, g.curtain.u, g.curtain.w, g.curtain.venom || 0] : null)) })),
    };
  }
  v3Restore(V) {
    if (!V) return;
    Object.assign(this, { slowT: V.slowT, curseT: V.curseT, jitT: V.jitT, guardT: V.guardT, skinT: V.skinT, scareT: V.scareT || 0, scareTick: V.scareTick || 0, scareGo: !!V.scareGo, v3T: { ...V.v3T } });
    this.lavaRocks = V.lavaRocks.map((k) => ({ ...k }));
    this.icicles = V.icicles.map((c) => ({ ...c }));
    V.rings.forEach((rs, i) => {
      const ring = this.rings[i];
      rs.melt.forEach((m, k) => { ring.segs[k].melt = m; });
      rs.cur.forEach((cs, k) => {
        const C = ring.gaps[k].curtain;
        if (!C || !cs) return;
        C.burn = cs[1]; C.burning = cs[2]; C.venom = cs[5] || 0; // (venom: eaten green, 'Melted!')
        if (C.vine) { C.alive = cs[0]; C.u = cs[3]; C.w = cs[4]; return; } // vines keep their fixtures (alive switches them)
        if (!cs[0] && C.alive) { C.alive = false; for (const f of C.fixes) ring.body.destroyFixture(f); }
      });
    });
  }

  // ---------- queries ----------
  // the player calls it a day once enough eggs are home (a creature sits on the last egg, an egg is wedged): the level
  // ends as a win with the eggs saved so far
  finish() {
    if (this.state !== 'play' || this.savedLog.length < (this.level.target || 1)) return false;
    this.state = 'winning'; this.endTimer = 0.5;
    return true;
  }
  aliveEggs() {
    return this.eggs.filter((e) => e.alive && !e.saved && !e.phx); // an egg the Phoenix is flying home is no one's to touch
  }
  channelOf(egg) {
    const p = egg.body.getPosition();
    return chAtPt(this.rings, p.x, p.y); // v3.3 M10: shape-aware (a circle ring compares its radius, as chAt does)
  }
  chAt(d) {
    let c = 0;
    for (const r of this.rings) if (d > r.r) c++;
    return c; // 0 = center chamber, rings.length = outside the vault
  }
  stats() {
    const saved = this.savedLog.length;
    const broken = this.eggs.filter((e) => !e.alive && !e.saved && !e.fled).length;
    const score = this.savedLog.reduce((a, s) => a + s.pts, 0) + (this.predPts || 0); // + snake clashes
    return { saved, broken, alive: this.aliveEggs().length, target: this.level.target || 1, total: this.eggs.length, score, perfect: this.savedLog.every((s) => s.cracks === 0) && broken === 0 };
  }
}

Object.assign(Sim.prototype, beamMethods);
Object.assign(Sim.prototype, chickMethods); // v3.2 chick kinds (sim/chicks.js)
Object.assign(Sim.prototype, guardMethods); // 0.8.21 Guard the Nest (sim/guard.js)
Object.assign(Sim.prototype, menaceMethods); // 0.8.19 the menace engine (sim/menace.js)
Object.assign(Sim.prototype, salMethods); // v3.2 lava salamander (sim/salamander.js)
Object.assign(Sim.prototype, frogMethods); // v3.3 frog (sim/frog.js)
Object.assign(Sim.prototype, allyMethods); // v3.4 farm allies (sim/allies.js)
Object.assign(Sim.prototype, seaMethods); // v3.3 octopus and fish schools (sim/sea.js)
Object.assign(Sim.prototype, p2Methods); // v3.4 powers and combos (sim/powers2.js)
Object.assign(Sim.prototype, warpMethods); // v3.4 warp gate (sim/warp.js)
Object.assign(Sim.prototype, bayouMethods); // v3.7 Gator Bayou (sim/bayou.js)
Object.assign(Sim.prototype, thiefMethods); // v3.6 the egg thieves (sim/thieves.js)
Object.assign(Sim.prototype, pipMethods); // 0.8.17 pip
Object.assign(Sim.prototype, creepMethods); // 0.8.18 creeper
Object.assign(Sim.prototype, cocoMethods); // 0.8.17 coco
Object.assign(Sim.prototype, rogueMethods); // 0.8.23 rogue chicks
Object.assign(Sim.prototype, furyMethods); // FURY (sim/fury.js)
Object.assign(Sim.prototype, banditMethods); // 0.8.17 bandit (sim/bandit.js)
Object.assign(Sim.prototype, kitMethods); // 0.8.18 kits: mama raccoon and her kits (sim/kits.js)
Object.assign(Sim.prototype, reefMethods, kcMethods); // world 8 Coral Reef (sim/reef.js, sim/kingcrab.js)
Object.assign(Sim.prototype, urchinMethods); // 0.8.17 urchin (sim/urchin.js; built, stepped and saved through reef.js)
Object.assign(Sim.prototype, cwMethods, owlMethods); // v4 the clockwork cast, the Clockwork Owl
Object.assign(Sim.prototype, stkMethods); // Chick Strike powers (sim/strike.js)
Object.assign(Sim.prototype, perkMethods); // egg skin powers (sim/perks.js)
Object.assign(Sim.prototype, reachMethods); // the hen runs the basket (sim/henreach.js)

export { EGG_H, EGG_W, RING_TH };
