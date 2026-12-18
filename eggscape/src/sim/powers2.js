// v3.4 powers and combos (V3-PLAN "v3.4 powers and rivalries"). Mixed into Sim (sim.js: Object.assign(Sim.prototype,
// p2Methods)), so `this` is the Sim. No imports from sim.js (it imports this file). All state is plain data in this.p2
// (p2State / p2Load) and on eggs (P2_KEYS, in EGG_KEYS), so rewind and the planner stay exact.
//
// Every power has an upside and a downside (Easy: gentler downsides, longer creature stuns; Hard the other way):
//   frostnova   : every creature frozen FROST.t s, thorns and thorn curtains brittle (a touch shatters them) |
//                 every ring frozen solid for FROST.lock s, then icy (frictionless) until the end
//   shock       : the ring under the egg is live for SHOCK.t s: a creature touching it is zapped and runs off for
//                 SHOCK.flee s | an egg touching it is bounced away (no crack)
//   thunderclap : every creature stunned CLAP.stun s (the big ones CLAP.big s) | gate doors and portals black out:
//                 doors stay as they are, portals neither pull nor send, multiplier gates pay nothing
//   laser       : LASER.shots taps within LASER.t s: a beam from the centre cuts thorns, barriers, thorn curtains and
//                 walls on its line; every villain it crosses is singed and stunned or driven off (bosses flinch:
//                 p2LaserFoes) | it also burns every sponge pad it crosses
//   spin        : the whole rig spins as one for SPIN.t s and flings creatures out to the rim | eggs tumble too
//   pepper      : creatures sneeze and flee for PEPPER.flee s | a smoke cloud hides part of the board PEPPER.cloud s
//   shrink      : eggs shrink to quail size SHRINK.t s: through grates, creatures lose track | they crack easier
//   iron        : eggs turn steel IRON.t s: can't crack or be eaten, smash thorns | heavy: narrow gaps bar them,
//                 they sink through sponge pads and fall fast
//   decoy       : a fake egg every creature chases for DECOY.t s | it is big: it can plug a gap
//   warp        : the next creature strike is swallowed by a portal and the creature spat out far away (sim/warp.js) |
//                 the gate pulls in eggs rolling into it; it fires on the first strike
// Creatures: snakes, the salamander, the eagle, the thieves (weasel, rats) and the bosses. Bosses resist (BOSS_RESIST of the
// time); the salamander is a fire creature (frost holds it half as long); a snake boss resists like a boss.
//
// Combos (COMBOS): when a power starts while its partner is active, the combo fires (event 'p2Combo').
import { Vec2, Polygon } from 'planck';
import { RING_TH, TAU, eggHull, wrap, clamp } from './geom.js';
import { removeWall, ringPoint } from './boss.js';
import { ringSpd, segQuad } from './shapes.js';

const DT = 1 / 120; // sim.js DT: power timers run in real time, also under the hourglass
const TRAIL = 0.05; // sim.js snake trail spacing
// THE GROUND ARC (2026-12-04, the lead's review of Guard the Nest: "raiders rise out of the ground ... Boom's throw lays
// snakes in the ground"): the arc of the vault's outside, either side of straight down (straight up underwater, where the
// boat is), where the basket, the hen and the soil are drawn. Measured on a phone (450 x 1000, k ~ 45 px/m) on the Farm
// vault (outerR 4.35 m): sim.groundY = -(outerR + drop 0.6 + 0.35); the basket's rim (render/world.js drawNest) stands
// 0.6 m over it and 1.05 m to each side; the grass tufts reach ~0.6 m over it; the hen (main.js drawHenAt) stands right of
// the basket from x 1.75 to 3.1 m, her comb ~1.4 m over the ground. A body laid at outerR + 0.9 (Boom's 'out') meets the
// hen at 36 deg off straight down and the basket and grass inside 27 deg; at outerR + 0.35 (the spin) inside 34 deg. 40 deg
// either side holds all of it with the body's own width to spare. A snake thrown out is laid clear of it (p2Fling); a
// snake may still crawl in through a gap at the bottom (shutting that would make every snake level easier).
export const GROUND_ARC = (40 * Math.PI) / 180;
// THROWN OUT BY TEMPER (2026-12-04, mykee on the Villain Brawl clip: the two blasted snakes "are following the same
// patterns exactly, moving and falling the same way"): a snake blown out of the vault comes to after the blast's wait x
// its temper (sim.js SNAKE_BRAIN). The hunter (a lone classic snake's brain) keeps the wait exactly, so one-snake levels do
// not change. Two of one temper in one blast still wake OUT_STAGGER s apart.
export const OUT_WAIT = { sneak: 0.7, hunter: 1, greedy: 1.2, bruiser: 1.4 };
const OUT_STAGGER = 0.4;
export const P2_TYPES = ['frostnova', 'shock', 'thunderclap', 'laser', 'spin', 'pepper', 'shrink', 'iron', 'decoy', 'warp'];
export const P2_KEYS = ['shrink', 'iron', 'zapCD']; // egg fields (seconds left; iron is a flag that lives as long as the stone shell)

export const P2 = {
  frostnova: { t: 6, lock: 2 },
  shock: { t: 6, flee: 8, bounce: 2.4, cd: 0.6, touch: 0.42 },
  thunderclap: { stun: 5, big: 3, dark: 5 },
  laser: { t: 10, shots: 3, w: 0.16, sweep: 1.3 },
  spin: { t: 3, w: 1.6 },
  pepper: { flee: 8, cloud: 3, r: 1.7, stink: 12, stinkR: 2.6 },
  twist: { wind: 0.75, flee: 10 }, // Pepper twister: s the creatures wind up ("ah... ah...") before the sneeze that throws them to the rim; s they flee
  shrink: { t: 8, s: 0.75, crack: 1.25 },
  iron: { t: 7, gap: 0.76, sink: 0.45 },
  decoy: { t: 8, s: 1.5 },
  warp: { t: 12 }, // sim/warp.js has the rest
};
// up: creature stun / flee time x; down: downside strength x (bounce, ring lock, cloud size and time, ...)
const P2_MODE = { easy: { up: 1.15, down: 0.7 }, medium: { up: 1, down: 1 }, hard: { up: 0.9, down: 1.15 } };
const BOSS_RESIST = 0.4;
const FIRE_RESIST = 0.5; // frost on the lava salamander
const BIG = 0.6; // the eagle (a big one): stun share
const LASER_FLINCH = 0.6; // s a boss flinches when the beam crosses it (no stun, no kill)

// The combo album (future page): pairs, names and one line each, in discovery order.
export const COMBOS = [
  { id: 'shatter', a: 'frostnova', b: 'shock', name: 'Shatter', line: 'Frozen creatures are knocked clean out of the vault.' },
  { id: 'sweep', a: 'laser', b: 'spin', name: 'Sweep beam', line: 'The laser sweeps a full circle: every thorn in the vault is cut.' },
  { id: 'cannon', a: 'shrink', b: 'iron', name: 'Cannonballs', line: 'Tiny iron eggs smash thorns, barriers, walls and glass, and slip through grates.' },
  { id: 'twister', a: 'pepper', b: 'spin', name: 'Pepper twister', line: 'The spin blows the smoke away and sneezes every creature out to the rim.' },
  { id: 'magnet', a: 'shock', b: 'iron', name: 'Electromagnet', line: 'Iron eggs stick to the live ring instead of bouncing, even upside down.' },
  { id: 'bait', a: 'decoy', b: 'warp', name: 'Bait and switch', line: 'The warp gate sends the decoy through too: every creature chases it to the far side.' },
  { id: 'stink', a: 'decoy', b: 'pepper', name: 'Pepper decoy', line: 'The decoy is stuffed with pepper: whatever bites it, and all around it, flee far longer.' },
];

const CAT_DECOY = { filterCategoryBits: 64, filterMaskBits: 1 | 2 | 8 | 16 | 64 | 128 }; // sim.js CAT.BOMB / MASK.BOMB
const RING_FILT = { filterCategoryBits: 1, filterMaskBits: 2 | 4 | 64 | 128 }; // sim.js CAT.RING / MASK.RING
const bodyS = (b) => { const p = b.getPosition(), v = b.getLinearVelocity(); return [p.x, p.y, b.getAngle(), v.x, v.y, b.getAngularVelocity()]; };

export const p2Methods = {
  // ---------- build (end of Sim.build)
  p2Init() {
    this.p2M = P2_MODE[this.mode] || P2_MODE.medium;
    this.p2 = {
      nova: 0, shock: 0, shockR: -1, dark: 0, clap: 0, laser: 0, shots: 0, aim: -Math.PI / 2, sweep: -1, sweepA: 0, sweepDir: 1,
      spin: 0, spinMax: 0, spinDir: 1, pep: 0, cloud: null, shrink: 0, iron: 0, decoy: null, tw: 0, twX: 0, twY: 0, mag: 0, magR: -1, hum: 0,
      beams: [], fx: {}, lz: {}, pads: [], n: 0, warp: null,
    };
    this.p2d = null; // the decoy's body ({decoy, id, alive, chick, body}); its plain state is p2.decoy
    // narrow gaps get a bar only an iron egg feels (switched in p2Pass); drawn while iron is on.
    // Only in levels that can hand out Iron Shell: extra ring fixtures change the physics of every other level.
    if (!JSON.stringify(this.level || {}).includes('"iron"')) return;
    for (const ring of this.rings) {
      const r = ring.r, ri = r - RING_TH / 2, ro = r + RING_TH / 2;
      for (const g of ring.gaps) {
        if (g.grate || g.curtain || g.narrow || g.len >= P2.iron.gap) continue;
        g.ironBar = true;
        const half = g.len / (2 * ringSpd(ring, g.a)), n = Math.max(2, Math.ceil(g.len / 0.2)); // v4: shape-aware
        for (let k = 0; k < n; k++) {
          const b0 = g.a - half + (2 * half * k) / n, b1 = g.a - half + (2 * half * (k + 1)) / n;
          ring.body.createFixture({
            shape: new Polygon(segQuad(ring, b0, b1).map(([x, y]) => Vec2(x, y))),
            friction: 0.4, restitution: 0.1, ...RING_FILT, userData: { kind: 'ironbar', gap: g, ring },
          });
        }
      }
    }
  },

  // ---------- queries
  p2On(id) {
    const P = this.p2;
    switch (id) {
      case 'frostnova': return P.nova > 0;
      case 'shock': return P.shock > 0;
      case 'thunderclap': return P.dark > 0;
      case 'laser': return P.laser > 0 && P.shots > 0;
      case 'spin': return P.spin > 0;
      case 'pepper': return P.pep > 0;
      case 'shrink': return P.shrink > 0;
      case 'iron': return P.iron > 0;
      case 'decoy': return !!P.decoy;
      case 'warp': return this.warpOn();
    }
    return false;
  },
  p2Cannon() { return this.p2.shrink > 0 && this.p2.iron > 0; },
  p2Magnet() { return this.p2.shock > 0 && this.p2.iron > 0; },
  laserReady() { const P = this.p2; return !!P && this.state === 'play' && P.laser > 0 && P.shots > 0 && P.sweep < 0; },
  p2Small(egg) { return egg.shrink > 0 || egg.kind === 'quail'; },

  // ---------- takeOrb: true if t is one of these powers
  p2Take(egg, t) {
    if (!P2[t]) return false;
    const P = this.p2, M = this.p2M, p = egg.body.getPosition(), n = this.rings.length;
    let dur = 0;
    if (t === 'frostnova') {
      const T = P2.frostnova.t, lock = P2.frostnova.lock * M.down;
      P.nova = dur = T;
      this.rings.forEach((ring, i) => {
        if (ring.grabbable && this.bx) this.bx.rl[i].frost = Math.max(this.bx.rl[i].frost, lock);
        for (const sg of ring.segs) if (sg.alive) sg.ice = Math.max(sg.ice || 0, T);
      });
      this.p2All('ice', T * M.up);
    } else if (t === 'shock') {
      P.shock = dur = P2.shock.t;
      P.shockR = Math.min(this.channelOf(egg), n - 1);
      for (const k in P.fx) if (P.fx[k].k === 'zap') delete P.fx[k]; // a new live ring zaps everyone again
    } else if (t === 'thunderclap') {
      P.dark = dur = P2.thunderclap.dark * M.down;
      P.clap = 0.7;
      this.p2All('bolt', P2.thunderclap.stun * M.up);
    } else if (t === 'laser') {
      P.laser = dur = P2.laser.t;
      P.shots = P2.laser.shots + (this.mode === 'easy' ? 1 : 0);
      P.aim = Math.atan2(p.y, p.x);
    } else if (t === 'spin') {
      P.spin = P.spinMax = dur = P2.spin.t;
      P.spinDir = p.x > 0.05 ? -1 : 1; // the bottom of the vault swings the egg toward the middle first
      for (const e of this.aliveEggs()) {
        if (e.honey > 0) continue;
        const q = e.body.getPosition(), d = Math.hypot(q.x, q.y) || 1, m = e.body.getMass() * 1.2;
        e.body.applyLinearImpulse(Vec2((-q.y / d) * m * P.spinDir, (q.x / d) * m * P.spinDir), q, true);
        e.body.setAngularVelocity(e.body.getAngularVelocity() + 9 * P.spinDir);
      }
      if (!this.p2On('pepper')) this.p2All('spin', 1.5); // with pepper out it is a Pepper twister: the sneeze throws them (p2Combo, p2Step)
    } else if (t === 'pepper') {
      P.pep = dur = P2.pepper.flee * M.up;
      P.cloud = { x: p.x, y: p.y, t: P2.pepper.cloud * M.down, max: P2.pepper.cloud * M.down, r: P2.pepper.r * Math.sqrt(M.down) };
      this.p2All('pepper', P.pep);
    } else if (t === 'shrink') {
      P.shrink = dur = P2.shrink.t;
      for (const e of this.aliveEggs()) if (!e.chick) { if (!(e.shrink > 0)) this.p2Shrink(e, true); e.shrink = P2.shrink.t; }
    } else if (t === 'iron') {
      P.iron = dur = P2.iron.t;
      for (const e of this.aliveEggs()) {
        if (e.chick) continue;
        if (e.stone > 0) e.stone = Math.max(e.stone, dur); else { this.setStone(e, true); e.stone = dur; }
        e.iron = 1;
      }
    } else if (t === 'decoy') {
      dur = P2.decoy.t;
      this.p2Decoy(egg);
    } else if (t === 'warp') dur = this.warpArm(egg);
    this.emit('powerOn', { power: t, dur, egg, ring: P.shockR });
    this.p2Combo(t, p);
    return true;
  },

  // a power just started: a combo with any partner still active
  p2Combo(t, p) {
    const P = this.p2;
    for (const C of COMBOS) {
      if (C.a !== t && C.b !== t) continue;
      if (!this.p2On(C.a === t ? C.b : C.a)) continue;
      P.n++;
      this.emit('p2Combo', { id: C.id, name: C.name, x: p.x, y: p.y });
      if (C.id === 'shatter') this.p2All('out', 8 * this.p2M.up);
      else if (C.id === 'sweep') { P.sweep = 0; P.sweepA = P.aim; P.sweepDir = -P.spinDir; P.shots = 0; } // against the spin: the beam meets every thorn
      else if (C.id === 'twister') {
        // 0.8.15: the order is smoke -> wind-up -> SNEEZE -> thrown to the rim (they used to be flung at once and sneeze at the
        // rim). The pepper bites now (they stop hunting and start to back off); the fling waits P2.twist.wind s (p2Step).
        P.cloud = null; P.tw = P2.twist.wind; P.twX = p.x; P.twY = p.y;
        if (t !== 'pepper') this.p2All('pepper', P2.twist.flee * this.p2M.up);
      }
      else if (C.id === 'stink' && P.decoy) P.decoy.pepper = 1;
    }
  },

  // ---------- the creatures. kind: ice (frozen T), bolt (stunned T, the big ones less), pepper (sneeze, flee T),
  // spin (flung out to the rim), out (knocked out of the vault for T), zap (shock: jolt, then flee T),
  // scare (laser: back off T). Bosses resist.
  p2All(kind, T) {
    for (const S of this.p2Snakes()) this.p2Snake(S, kind, T);
    for (const C of this.p2Sals()) this.p2Sal(C, kind, T);
    if (this.p2Eagle()) this.p2EagleHit(kind, T);
    this.thiefP2(kind, kind === 'bolt' ? P2.thunderclap.stun * this.p2M.up : T); // v3.6: the weasel and the rats show their own frozen / stunned states
    this.p2Boss(kind, T);
    this.frogHit(kind, kind === 'bolt' ? P2.thunderclap.stun * this.p2M.up : T); // v3.5: the frog is a creature too (frozen / stunned)
    this.seaP2?.(kind, T); // v3.5: the octopus (sim/sea.js): frozen, or stunned
    for (const S of this.schools || []) this.p2Fish(S, kind, T);
    this.reefP2?.(kind, T); // world 8: hermit crabs, puffers, jellyfish, the King Crab
    this.urP2?.(kind, kind === 'bolt' ? P2.thunderclap.stun * this.p2M.up : T); // 0.8.17 urchin
    this.cwP2?.(kind, kind === 'bolt' ? P2.thunderclap.stun * this.p2M.up : T); // v4: the clockwork cast (sim/clockwork.js)
    this.bayouP2?.(kind, kind === 'bolt' ? P2.thunderclap.stun * this.p2M.up : T); // v3.7: gators, turtles, mosquitoes
    this.pipP2?.(kind, kind === 'bolt' ? P2.thunderclap.stun * this.p2M.up : T); // 0.8.17 pip
    this.cocoP2?.(kind, kind === 'bolt' ? P2.thunderclap.stun * this.p2M.up : T); // 0.8.17 coco
    if (this.band && !this.bandBoss()) this.bandP2(kind, kind === 'bolt' ? P2.thunderclap.stun * this.p2M.up : T); // 2026-12-15 the plain raccoon (his boss self: p2Boss)
  },
  // fish schools: frozen by ice, stunned by lightning; they just carry on for the rest
  p2Fish(S, kind, T) {
    const at = this.fishXY(S);
    if (kind === 'ice' ? this.fishFreeze(S, T) : kind === 'bolt' ? this.fishStun(S, Math.min(T, P2.thunderclap.stun), true) : false) this.emit('p2Hit', { kind: kind === 'ice' ? 'ice' : 'zap', x: at.x, y: at.y });
  },
  p2Snakes() { return this.snakes.filter((S) => !S.gone && S.inside && S.pts.length > 1 && !S.carried && !S.warp && !(S.flee >= 0)); },
  p2Sals() { return (this.sals || []).filter((C) => this.salLive(C) && C.ph !== 'in' && C.ph !== 'dive' && C.ph !== 'grin' && C.ph !== 'warp' && !(this.salHidden && this.salHidden(C))); }, // (aggroB) not while under the lava floor
  p2Eagle() { const E = this.eagle; return E && !E.end && !E.warp && E.phase !== 'away' && E.phase !== 'enter' ? E : null; },
  p2Mark(key, k, t, x, y) { this.p2.fx[key] = { k, t, max: t }; if (x != null && !this.scareQuiet) this.emit('p2Hit', { kind: k, x, y }); }, // (the Scarecrow re-scares quietly: one cue, not one every beat)

  p2Snake(S, kind, T) {
    const f = this.level.bossFight && this.level.bossFight.kind === 'snake' ? BOSS_RESIST * 1.5 : 1, h = S.pts[0];
    if (S.spit) { const b = this.barriers[S.spit.b]; if (b) b.venom = 0; S.spit = null; }
    if (S.rival > 0) { S.rival = 0; S.back = 0; }
    S.strike = 0; S.vsK = -1; S.vsT = Math.max(S.vsT, 2);
    const key = 's' + S.id;
    if (kind === 'ice') { S.stun = Math.max(S.stun, T * f); S.hurt = 'ice'; S.back = 0; S.mood = 'shock'; S.moodT = 0.4; this.p2Mark(key, 'ice', T * f, h.x, h.y); }
    else if (kind === 'bolt') { S.stun = Math.max(S.stun, T * f); S.hurt = 'bolt'; S.mood = 'shock'; S.moodT = 0.4; this.p2Mark(key, 'zap', Math.min(1.2, T * f), h.x, h.y); }
    else if (kind === 'pepper' || kind === 'scare' || kind === 'zap') {
      S.stun = Math.max(S.stun, kind === 'zap' ? 0.8 : 0.5); S.hurt = kind === 'zap' ? 'bolt' : 'drop';
      S.back = Math.max(S.back, T * f); S.mood = 'shock'; S.moodT = 0.8;
      this.p2Mark(key, kind === 'scare' ? 'scare' : kind === 'zap' ? 'zap' : 'pep', kind === 'zap' ? 1.2 : Math.min(T * f, 3), h.x, h.y);
    } else if (kind === 'spin' || kind === 'out') {
      this.p2Fling(S, kind === 'out' ? this.outerR + 0.9 : this.outerR + 0.35);
      S.stun = Math.max(S.stun, kind === 'out' ? 1.5 : T * f); S.hurt = kind === 'out' ? 'ice' : 'drop';
      if (kind === 'out') { const B = this.p2B && this.p2B.t === this.t && this.p2B.L[S.id]; S.wait = Math.max(S.wait, T * f * (OUT_WAIT[S.brain] || 1) + (B ? B.late : 0)); S.dazeW = 1; } // (dazeW: it lies dizzy through that wait, render/snake.js; 2026-12-18 mykee: a blasted snake just standing there looked stuck)
      this.p2Mark(key, kind === 'out' ? 'ice' : 'spin', kind === 'out' ? 1.5 : 1, S.pts[0].x, S.pts[0].y);
    }
  },
  // ONE BLAST, SEVERAL SNAKES (2026-12-04, mykee on the Villain Brawl clip: the two blasted snakes "are following the same
  // patterns exactly, moving and falling the same way", and they overlapped). A blast that throws two or more snakes out
  // (rogue.js rogueLand, guard.js towerLand call this first with the snakes it will throw) lays them out AWAY from its
  // centre, each on its own side: by where their heads were round the vault from the blast (equal: by id), the more
  // clockwise half goes clockwise, the rest anticlockwise, the nearest first, each next one beyond the last with a drawn
  // body's width between them; all of them above the GROUND ARC (a body that would reach into it goes on past it, the
  // same way). Head away from the blast. Each then crawls back its own way round (S.side) and comes to by its temper
  // (OUT_WAIT). One snake alone is laid as before (p2Fling). Lives for this step only (p2B.t): nothing to snapshot.
  p2Blast(x, y, list) {
    this.p2B = null;
    if (!list || list.length < 2) return;
    const R = this.outerR + 0.9, down = (this.gy || 1) < 0 ? Math.PI / 2 : -Math.PI / 2;
    const hd = (S) => (S.pts.length ? Math.atan2(S.pts[0].y, S.pts[0].x) : S.a);
    const be = Math.hypot(x, y) > 0.05 ? Math.atan2(y, x) : Math.atan2(list.reduce((a, S) => a + Math.sin(hd(S)), 0), list.reduce((a, S) => a + Math.cos(hd(S)), 0));
    const M = list.map((S) => ({ S, rel: wrap(hd(S) - be) })).sort((p, q) => p.rel - q.rel || p.S.id - q.S.id), k = Math.ceil(M.length / 2), L = {};
    const perch = this.p2PerchArcs(R, 0);
    for (const [dir, side] of [[-1, M.slice(0, k).reverse()], [1, M.slice(k)]]) {
      let c = 0, wPrev = 0, seen = {};
      for (const { S } of side) {
        const w = (0.29 * (S.size || 1)) / R, ext = (Math.ceil(S.len / TRAIL) * TRAIL) / R, ud = dir * wrap(down - be);
        c = Math.max(c + wPrev + w + 0.12 / R, (0.35 + 0.29 * (S.size || 1)) / R); // (beyond the last one; the first clear of the blast's centre)
        for (let k = 0; k < 3; k++) { // the ground and every live guardian's perch (p2PerchArcs): on past them
          const c0 = c;
          for (const u of [ud - TAU, ud, ud + TAU]) if (c - w < u + GROUND_ARC && c + ext + w > u - GROUND_ARC) c = u + GROUND_ARC + w + 1e-3;
          for (const A of perch) { const u0 = dir * wrap(A.c - be), lo = u0 + (dir > 0 ? A.lo : -A.hi), hi = u0 + (dir > 0 ? A.hi : -A.lo); for (const u of [-TAU, 0, TAU]) if (c - w < hi + u && c + ext + w > lo + u) c = hi + u + w + 1e-3; }
          if (c === c0) break;
        }
        const late = (seen[S.brain] || 0) * OUT_STAGGER; seen[S.brain] = (seen[S.brain] || 0) + 1;
        L[S.id] = { dir, a: be + dir * (c + ext), late };
        c += ext; wPrev = w;
      }
    }
    this.p2B = { t: this.t, L };
  },
  // THE GUARDIAN'S PERCH (2026-12-04, the lead on the Villain Brawl: a snake thrown out by the blast was laid across the
  // Boom guardian's branch): the arcs of a lane of radius r outside the vault that a live guardian covers as drawn
  // (render/rogue.js: the chick ROGUE_ART.size 0.92 m tall with its feet 0.49 m under the perch point; its branch level under
  // its feet, out to the screen's side on a tall screen, up past the top on a wide one), widened by m metres (a body's half
  // width). His own towers ride the rings inside: not these. -> [{ c, lo, hi }]: rad from c (the perch's angle), lo < 0 < hi.
  p2PerchArcs(r, m) {
    const out = [], top = !!(this.opts && this.opts.rogueSide);
    for (const G of this.rogues || []) {
      if (G.ours) continue;
      const P = this.roguePerch(G), sx = Math.sign(P.x) || 1, c = Math.atan2(P.y, P.x);
      const inZ = (x, y) => Math.hypot(x - P.x, y - (P.y - 0.05)) < 0.55 + m || ((x - P.x) * sx > -0.85 - m && y > P.y - 0.81 - m && (top || y < P.y - 0.41 + m));
      let lo = 0, hi = 0, any = false;
      for (let d = 0; d <= 1.2; d += 0.02) { if (inZ(r * Math.cos(c + d), r * Math.sin(c + d))) { hi = d; any = true; } if (inZ(r * Math.cos(c - d), r * Math.sin(c - d))) { lo = -d; any = true; } }
      if (any) out.push({ c, lo: lo - 0.02, hi: hi + 0.02 });
    }
    return out;
  },
  // lay the snake down whole in the channel at radius rad (outside the vault when rad > outerR), head where it was
  p2Fling(S, rad) {
    const from = S.pts[0];
    const m = Math.ceil(S.len / TRAIL) + 1;
    const B = rad > this.outerR && this.p2B && this.p2B.t === this.t ? this.p2B.L[S.id] : null; // one of a blast's several (p2Blast)
    const dir = B ? B.dir : 1;
    if (B) { S.a = B.a; S.side = B.dir; }
    const lay0 = (r, a) => { const P = []; for (let i = 0; i < m; i++) P.push(this.trailPt(S, {}, a - (dir * i * TRAIL) / Math.max(r, 0.3), r)); return P; };
    // out of the vault the body is laid ABOVE the ground (GROUND_ARC): a body that would reach into it slides along its
    // lane, on the side its head is on, until all of it is clear (its half width counted: SNAKE_BODY 0.29 x size)
    const down = (this.gy || 1) < 0 ? Math.PI / 2 : -Math.PI / 2;
    const lay = (r) => {
      let P = lay0(r, S.a);
      if (r > this.outerR && !B) { // (and never across a guardian's perch, p2PerchArcs: past the first one met, on the same way past any next one)
        const w = (0.29 * (S.size || 1)) / r, obs = [{ c: down, lo: -GROUND_ARC - w, hi: GROUND_ARC + w }, ...this.p2PerchArcs(r, 0.29 * (S.size || 1))];
        let way = 0;
        for (let k = 0; k < 6; k++) {
          let hit = false;
          for (const A of obs) {
            const h0 = wrap(S.a - A.c), d = P.map((q) => h0 + (q.a - S.a)), lo = Math.min(...d), hi = Math.max(...d); // (angles from its middle, unwrapped along the body: a body over the top is not split)
            if (hi > A.lo && lo < A.hi) { if (!way) way = d[0] >= 0 ? 1 : -1; S.a = wrap(S.a + (way > 0 ? A.hi - lo + 1e-3 : A.lo - hi - 1e-3)); P = lay0(r, S.a); hit = true; }
          }
          if (!hit) break;
        }
      }
      return P;
    };
    let pts = lay(rad);
    // "two creatures overlapping is a bug" (mykee): the last fallback (a blast's several are laid apart by p2Blast): a snake
    // thrown out onto one already lying there takes the lane beyond it, never its back.
    // (As DRAWN two snakes touch at 0.29 x (size + size) m between their middle lines, sim.js SNAKE_BODY: keep a little more.)
    const near = (O) => O !== S && !(B && this.p2B.L[O.id]) && !O.gone && O.pts.length > 1 && O.pts.some((q, i) => i % 3 === 0 && pts.some((p, j) => j % 3 === 0 && Math.hypot(p.x - q.x, p.y - q.y) < 0.34 * ((S.size || 1) + (O.size || 1))));
    if (rad > this.outerR) {
      const r0 = rad, a0 = S.a;
      for (let k = 0; k < 4 && this.snakes.some(near); k++) { rad += 0.25; pts = lay(rad); }
      // ... and when four lanes out it still lies on one (2026-12-05, tools/audit-snakes.mjs, Guard the Nest on Easy: a raider
      // thrown out onto the boss, whose body came in across every lane from outside), it is laid in its first lane further
      // round, either way, clear of every body and of the ground (GROUND_ARC); none clear: as before.
      if (this.snakes.some(near)) {
        const ground = (P) => P.some((q) => { const u = wrap(q.a - down); return u > -GROUND_ARC && u < GROUND_ARC; });
        let ok = false;
        for (let k = 1; k <= 16 && !ok; k++) for (const sg of [1, -1]) { S.a = wrap(a0 + (sg * k * 0.35) / r0); const P = lay(r0); if (!ground(P)) { pts = P; if (!this.snakes.some(near)) { rad = r0; ok = true; break; } } }
        if (!ok) { S.a = a0; pts = lay(rad); }
      }
    }
    S.rad = rad; S.pts = pts;
    S.back = 0; S.knock = 0; S.shove = 0; S.blocked = 0;
    this.emit('p2Fling', { who: 'snake', x: from.x, y: from.y, x2: S.pts[0].x, y2: S.pts[0].y });
  },

  p2Sal(C, kind, T) {
    const f = C.boss ? BOSS_RESIST : 1, h = C.pts[0], key = 'c' + C.id;
    if (kind === 'ice') { this.salDaze(C, T * f * FIRE_RESIST, 'frost'); this.p2Mark(key, 'ice', T * f * FIRE_RESIST, h.x, h.y); }
    else if (kind === 'bolt') { this.salDaze(C, P2.thunderclap.big * f, 'bolt'); this.p2Mark(key, 'zap', 1.2, h.x, h.y); }
    else if (kind === 'pepper' || kind === 'scare' || kind === 'zap') { this.p2SalFlee(C, T * f); this.p2Mark(key, kind === 'scare' ? 'scare' : kind === 'zap' ? 'zap' : 'pep', Math.min(T * f, 3), h.x, h.y); }
    else if (kind === 'spin') {
      // it grips both walls: flung to the outermost channel, dizzy
      const n = this.rings.length, r = this.salMid(n - 1);
      // 0.8.19: laid down whole round that channel behind its head (each point used to keep its own angle: a body across a
      // ring or in a gap folded onto itself, and the art turned only half of it)
      if (!C.boss && Math.abs(C.rad - r) > 0.2) { const a = C.pts[0].a, m = C.pts.length; C.pts = []; for (let i = 0; i < m; i++) C.pts.push(this.salPt({}, a - (C.dir * i * 0.05) / r, r)); C.rad = r; C.a = a; C.climb = null; C.car = -1; this.salCarry(C); }
      this.salDaze(C, 1.5 * (C.boss ? 0.6 : 1));
      this.p2Mark(key, 'spin', 1, h.x, h.y);
    } else if (kind === 'out') {
      if (C.boss) { this.salDaze(C, 2.5, 'frost'); this.p2Mark(key, 'ice', 2.5, h.x, h.y); return; }
      this.salRelease(C);
      this.emit('p2Fling', { who: 'sal', x: h.x, y: h.y, x2: h.x * 1.6, y2: h.y * 1.6 + 1 });
      C.ph = 'wait'; C.t = T; C.climb = null; // it walks back in where it first came in
    }
  },
  p2SalFlee(C, T) {
    this.salRelease(C);
    C.climb = null;
    C.next = Math.max(C.next, T);
    C.back = Math.max(C.back || 0, 2.2 * C.size);
    this.salSet(C, 'retreat');
  },

  p2EagleHit(kind, T) {
    const E = this.eagle, f = BIG;
    if (kind === 'ice' || kind === 'bolt' || kind === 'out') {
      const t = kind === 'out' ? T : kind === 'bolt' ? P2.thunderclap.big : T * f;
      if (E.phase === 'dazed') { E.t = Math.max(E.t, t); if (kind === 'ice') E.dk = 'frost'; } else { this.eagleDaze(kind === 'bolt' ? 'bolt' : 'frost'); E.t = t; }
      this.p2Mark('e', kind === 'bolt' ? 'zap' : 'ice', t, E.x, E.y);
    } else if (kind === 'pepper' || kind === 'scare' || kind === 'zap' || kind === 'spin') {
      if (E.carry || E.phase === 'carry') { this.eagleDaze('pepper'); E.t = 1.2; }
      else if (E.phase !== 'dazed') {
        if (E.phase === 'warn' || E.phase === 'dive' || E.phase === 'strike') this.emit('eagleMiss', { x: E.x, y: E.y, why: kind });
        E.phase = 'up'; E.t = 1.5;
      }
      if (kind === 'spin') { const d = Math.hypot(E.x, E.y) || 1; E.vx += (E.x / d) * 7; E.vy += (E.y / d) * 7 + 2; }
      E.next = Math.max(E.next, kind === 'spin' ? 3 : T * f);
      this.p2Mark('e', kind === 'pepper' ? 'pep' : kind === 'zap' ? 'zap' : 'scare', Math.min(T, 3), E.x, E.y);
    }
  },

  // the bosses over the vault (the snake and salamander bosses are the creatures above): a short stun, the attack it
  // was winding up is lost, the next one waits
  p2Boss(kind, T) {
    const B = this.bx && this.bx.boss;
    if (!B || B.kind === 'snake' || B.kind === 'salamander' || B.den || B.kind === 'kingcrab' || B.kind === 'gator') return; // the King Crab: sim/kingcrab.js kcP2 Grandpa Gator: sim/bayou.js
    const t = (kind === 'bolt' ? P2.thunderclap.big : T) * (B.kind === 'owl' && kind === 'bolt' ? 1 : BOSS_RESIST); // v4: lightning shorts the Clockwork Owl
    if (B.atk && B.atk.ph === 'warn') B.atk = null;
    if (!B.atk) B.t = Math.max(B.t, t + 0.8);
    B.flinch = Math.max(B.flinch, 0.9);
    if (kind === 'ice' || kind === 'bolt' || kind === 'out' || kind === 'zap') B.dizzy = Math.max(B.dizzy, t);
    this.p2Mark('b', kind === 'out' ? 'ice' : kind === 'bolt' ? 'zap' : kind === 'pepper' ? 'pep' : kind, Math.max(1, t), B.x, B.y);
  },

  // ---------- the beam on the villains (v0.8.9, mykee: "the laser could also affect the villains"). Each one once per beam
  // (P.lz: key -> s, so the sweep does not hit it every step). A plain villain is singed and stunned or driven off ~3 s in
  // its own stun / flee state and lets go of what it holds; a boss only flinches (LASER_FLINCH s) and takes a hit only where
  // powers already hurt it (a dizzy Grandpa Gator, a trapped thief boss). One 'laserHit' {kind, x, y, boss} per villain.
  p2LaserFoes(test) {
    const P = this.p2, T = 3 * this.p2M.up, F = LASER_FLINCH, lz = P.lz || (P.lz = {});
    const hit = (key, kind, x, y, boss) => { if (lz[key] > 0) return false; lz[key] = 1.4; this.emit('laserHit', { kind, x, y, boss: boss ? 1 : 0 }); return true; };
    for (const V of this.stkTargets()) {
      const R = V.ref, ty = V.type;
      if (ty === 'snake') {
        if (!R.pts.some((q, i) => i % 3 === 0 && test(q.x, q.y, 0.25)) || !hit(V.key, 'snake', V.x, V.y, V.boss)) continue;
        if (V.boss) { R.stun = Math.max(R.stun, F); R.hurt = 'drop'; R.strike = 0; R.mood = 'shock'; R.moodT = F; this.p2Mark('s' + R.id, 'scare', F); } // a snake boss: flinch
        else this.p2Snake(R, 'scare', T);
      } else if (ty === 'sal') {
        if (!R.pts.some((q, i) => i % 3 === 0 && test(q.x, q.y, 0.3)) || !hit(V.key, R.sp === 'sal' ? 'salamander' : R.sp, V.x, V.y, R.boss)) continue;
        if (R.boss) this.salDaze(R, F, 'bolt'); else this.p2Sal(R, 'scare', T);
      } else if (ty === 'gator') {
        const Fr = this.byFrame(R), len = this.gLen(R);
        let on = false;
        for (let k = -2; k <= 2 && !on; k++) { const d = (k / 2) * len * 0.45; on = test(Fr.x + Fr.tx * d + Fr.nx * 0.15, Fr.y + Fr.ty * d + Fr.ny * 0.15, 0.2 * R.s); }
        if (!on || !hit(V.key, 'gator', Fr.x, Fr.y, R.boss)) continue;
        if (!R.boss) this.gFlee(R, T, 'laser');
        else if (!this.gatorHurt(R, 'laser')) { R.flinch = Math.max(R.flinch || 0, F); R.stn = R.stnMax = Math.max(R.stn, F); } // Grandpa: a tooth only while dizzy
      } else {
        const reach = { band: 0.6, eagle: 0.9, thief: 0.3, frog: 0.4, octo: 0.5, fish: 0.6, hermit: 0.35, puff: 0.4, jelly: 0.35, kc: 0.9, spider: 0.3, beetle: 0.35, jack: 0.3, turtle: 0.45, mosq: 0.35, bx: 0.9 }[ty] ?? 0.4;
        let on = !(ty === 'octo' && R.ph === 'in') && test(V.x, V.y, reach); // an octopus still climbing in cannot be stunned yet
        if (ty === 'kc') for (const C of R.claws) if (this.kcIn(C) && test(this.kcTip(C).x, this.kcTip(C).y, 0.3)) { on = true; this.kcRecoil(C, 'zap'); } // claws on the line let go
        if (!on || !hit(V.key, ty === 'thief' ? R.kind : ty, V.x, V.y, V.boss)) continue;
        if (ty === 'eagle') this.p2EagleHit('scare', T); // it drops a carried egg
        else if (ty === 'thief') { if (!R.boss) this.thiefP2Only(R, 'scare', T); else if (R.ph === 'trapped') this.thHurt(R, 'zap', this.thBody(R)); else { R.zap = 0.3; this.thDaze(R, F, 'zap'); } }
        else if (ty === 'band') this.bandP2('zap', T); // 2026-12-15 the plain raccoon: singed, he lets go and wobbles (a hit), or flees the yard
        else if (ty === 'turtle') { if (R.eid) this.tLet(R, 'laser'); this.stkApply(V, 'bolt', T, 'laser'); }
        else if (ty === 'mosq') this.qScatter(R, Math.max(T, 3), 'laser');
        else if (ty === 'kc' || ty === 'bx') { const B = this.bx && this.bx.boss; if (B) { B.flinch = Math.max(B.flinch || 0, F); B.dizzy = Math.max(B.dizzy || 0, F); this.p2Mark('b', 'scare', F); } }
        else this.stkApply(V, 'bolt', T, 'laser'); // frog, octopus, fish, crabs, puffers, jellies, spiders, beetles, jacks: their own stun
      }
    }
  },

  // ---------- the decoy
  p2Decoy(egg) {
    const P = this.p2, p = egg.body.getPosition(), r = Math.hypot(p.x, p.y) || 1;
    this.p2Pop('new');
    const x = p.x - (p.x / r) * 0.5, y = p.y - (p.y / r) * 0.5 + 0.2;
    P.decoy = { t: P2.decoy.t, max: P2.decoy.t, pepper: 0 };
    this.p2DecoyBody([x, y, 0, egg.body.getLinearVelocity().x, 1.5, 0]);
    this.emit('decoyOn', { x, y });
  },
  p2DecoyBody(b) {
    const s = this.mode === 'easy' ? P2.decoy.s * 0.9 : P2.decoy.s;
    const body = this.world.createDynamicBody({ position: Vec2(b[0], b[1]), angle: b[2], angularDamping: 0.6, linearDamping: 0.05 });
    body.createFixture({ shape: new Polygon(eggHull(12, s).map((q) => Vec2(q.x, q.y))), density: 0.55, friction: 0.95, restitution: 0.08, ...CAT_DECOY, userData: { kind: 'decoy' } });
    body.setLinearVelocity(Vec2(b[3], b[4]));
    body.setAngularVelocity(b[5]);
    this.p2d = { decoy: 1, id: -1, alive: true, chick: 0, body, s };
  },
  p2Lure() { const D = this.p2d; return D && D.alive && this.p2.decoy ? D : null; },
  // what snakes hunt: the decoy first; shrunk eggs are too small to track
  p2Prey() {
    const L = this.aliveEggs().filter((e) => !(e.shrink > 0)), D = this.p2Lure();
    if (D) L.push(D);
    return L;
  },
  // a snake bites the decoy: wood! It reels; a pepper decoy goes off
  decoyBite(S) {
    const D = this.p2Lure();
    if (!D) return;
    S.stun = Math.max(S.stun, 1.6); S.hurt = 'clash'; S.mood = 'ouch'; S.moodT = 0.8; S.mouthOpen = 1;
    this.p2Mark('s' + S.id, 'scare', 1.6);
    this.p2Pop('snake', S);
  },
  // the eagle (talons) or a boss attack hits it
  decoyHit(by) { if (this.p2Lure()) this.p2Pop(by); },
  p2Pop(why, S) {
    const P = this.p2, D = this.p2d;
    if (!D || !P.decoy) { this.p2d = null; P.decoy = null; return; }
    const p = D.body.getPosition(), pep = P.decoy.pepper;
    D.alive = false;
    this.kill.push(D.body);
    this.p2d = null; P.decoy = null;
    this.emit('decoyPop', { x: p.x, y: p.y, why, pepper: pep });
    if (pep && why !== 'time' && why !== 'new' && why !== 'ground') {
      // pepper decoy: the biter and everything near it flee far longer
      const T = P2.pepper.stink * this.p2M.up, R = P2.pepper.stinkR;
      if (S) this.p2Snake(S, 'pepper', T);
      for (const X of this.p2Snakes()) if (X !== S && X.pts.some((q, i) => i % 4 === 0 && Math.hypot(q.x - p.x, q.y - p.y) < R)) this.p2Snake(X, 'pepper', T);
      for (const C of this.p2Sals()) if (C.pts.some((q, i) => i % 4 === 0 && Math.hypot(q.x - p.x, q.y - p.y) < R)) this.p2Sal(C, 'pepper', T);
      const E = this.p2Eagle();
      if (E && Math.hypot(E.x - p.x, E.y - p.y) < R + 1.5) this.p2EagleHit('pepper', T);
      P.cloud = { x: p.x, y: p.y, t: 1.2, max: 1.2, r: 1.0 };
    }
  },
  // eagleTarget(): while a decoy is out it is all the eagle sees (E: its locked target)
  p2EagleLure(E) {
    const D = this.p2Lure();
    if (!D || (E && E.tk !== 'decoy')) return null;
    const n = this.rings.length, p = D.body.getPosition();
    return { kind: 'decoy', id: -1, x: p.x, y: p.y, decoy: D, exposed: this.chAt(Math.hypot(p.x, p.y)) >= n - 1 && this.eagleReach(p.x, p.y) };
  },

  // ---------- the laser beak
  fireLaser(a) {
    if (!this.laserReady()) return false;
    const P = this.p2;
    P.shots--;
    P.aim = a;
    P.beams.push({ a, t: 0 });
    if (P.beams.length > 4) P.beams.shift();
    const c = Math.cos(a), s = Math.sin(a), w = P2.laser.w;
    const n = this.p2Cut((x, y, r) => x * c + y * s > -r && Math.abs(x * s - y * c) < w + r, 'laser');
    this.emit('laser', { a, n, shots: P.shots, x: (this.outerR + 0.4) * c, y: (this.outerR + 0.4) * s });
    return true;
  },
  // cut everything the test hits (test(x, y, reach): is anything within reach of (x, y) on the beam?)
  p2Cut(test, why) {
    let n = 0;
    for (const ring of this.rings) {
      for (const th of ring.thorns) {
        if (!th.alive) continue;
        const m = (th.base + th.tip) / 2, q = ring.body.getWorldPoint(Vec2(m * Math.cos(th.a), m * Math.sin(th.a)));
        if (test(q.x, q.y, 0.08)) { this.removeThorn(th, 'burn'); n++; }
      }
      for (const g of ring.gaps) {
        if (!g.curtain || !g.curtain.alive) continue;
        const q = ring.body.getWorldPoint(Vec2(ring.r * Math.cos(g.a), ring.r * Math.sin(g.a)));
        if (test(q.x, q.y, g.len / 2)) { this.p2Curtain(ring, g, why); n++; }
      }
      ring.segs.forEach((sg, si) => {
        if (!sg.alive || !sg.pad) return;
        const am = (sg.a0 + sg.a1) / 2, q = ring.body.getWorldPoint(Vec2(ring.r * Math.cos(am), ring.r * Math.sin(am)));
        if (test(q.x, q.y, ((sg.a1 - sg.a0) * ring.r) / 2)) this.p2BurnPad(ring.i, si);
      });
    }
    for (const b of this.barriers) {
      if (!b.alive) continue;
      const q = this.barrierPoint(b, 0.5);
      if (test(q.x, q.y, b.w / 2 + 0.05)) { this.removeBarrier(b, 'burn'); n++; }
    }
    if (this.bx) for (const W of this.bx.walls) {
      if (!W.alive) continue;
      const q = ringPoint(this, W.ri, W.la, this.rings[W.ri].r - RING_TH / 2 - 0.25);
      if (test(q.x, q.y, W.w / 2 + 0.05)) { removeWall(this, W, 'laser'); n++; }
    }
    this.p2LaserFoes(test); // v0.8.9: every villain on the line reacts
    return n;
  },
  p2Curtain(ring, g, why) {
    const C = g.curtain;
    if (!C || !C.alive) return;
    C.alive = false; C.burning = false; C.burn = 1;
    if (C.vine) { C.u = 0; C.w = C.vine.wait; C.burn = 0; } // a vine regrows from its root
    else for (const f of C.fixes) this.killFix.push([ring.body, f]);
    const q = ring.body.getWorldPoint(Vec2(ring.r * Math.cos(g.a), ring.r * Math.sin(g.a)));
    this.emit('p2Curtain', { x: q.x, y: q.y, ring: ring.i, why, vine: !!C.vine });
  },
  p2BurnPad(ri, si) {
    const ring = this.rings[ri], sg = ring.segs[si];
    if (!sg || !sg.pad) return;
    sg.pad = false; sg.padBurnt = 1;
    sg.fix.setFriction(ring.M.fr * (this.level.weather === 'rain' ? 0.55 : 1));
    sg.fix.setRestitution(ring.M.re);
    this.p2.pads.push(ri * 1000 + si);
    const am = ring.body.getAngle() + (sg.a0 + sg.a1) / 2;
    this.emit('padBurn', { x: (ring.r - RING_TH / 2) * Math.cos(am), y: (ring.r - RING_TH / 2) * Math.sin(am) });
  },

  // ---------- shrink: a quail-size hull (same density: a quarter of the weight gone), back when the time is up
  p2Shrink(egg, on) {
    if (!egg.body || egg.chick) return;
    const base = { ostrich: 1.3, quail: 0.75 }[egg.kind] || 1, s = on ? P2.shrink.s : base;
    const old = egg.fix, d = old.getDensity(), b = egg.body, v = b.getLinearVelocity(), vx = v.x, vy = v.y, w = b.getAngularVelocity();
    b.destroyFixture(old);
    egg.fix = b.createFixture({ shape: new Polygon(eggHull(12, s).map((q) => Vec2(q.x, q.y))), density: d, friction: 0.5, restitution: 0.12, filterCategoryBits: old.getFilterCategoryBits(), filterMaskBits: old.getFilterMaskBits(), userData: { kind: 'egg', egg } });
    b.setLinearVelocity(Vec2(vx, vy)); // the new mass centre must not change how it moves
    b.setAngularVelocity(w);
    const p = b.getPosition();
    this.emit(on ? 'shrinkOn' : 'shrinkOff', { egg, x: p.x, y: p.y });
  },
  // is the egg in a gap only a small egg fits (a grate, an ostrich bar, an iron bar)? It waits to grow back
  p2Tight(egg) {
    const p = egg.body.getPosition(), d = Math.hypot(p.x, p.y);
    for (const ring of this.rings) {
      if (Math.abs(d - ring.r) > RING_TH / 2 + 0.34) continue;
      const la = Math.atan2(p.y, p.x) - ring.body.getAngle();
      for (const g of ring.gaps) if ((g.grate || g.narrow) && Math.abs(wrap(la - g.a)) * ring.r < g.len / 2 + 0.3) return true;
    }
    return false;
  },

  // ---------- contacts (Sim.v3Pass / Sim.v3Contact)
  p2Pass(ua, ub) {
    for (const [u, o] of [[ua, ub], [ub, ua]]) {
      const egg = o.kind === 'egg' ? o.egg : null;
      if (u.kind === 'ironbar') return !(egg && egg.iron && !(egg.shrink > 0));
      if (!egg) continue;
      if (u.kind === 'grate' && egg.shrink > 0) return true;
      if (u.kind === 'narrow' && egg.shrink > 0) return true;
      if (u.kind === 'seg' && u.seg.pad && egg.iron && !(egg.shrink > 0)) return true; // iron sinks through sponge
    }
    return false;
  },
  p2Contact(c, egg, other) {
    const P = this.p2;
    if (!P) return false;
    if (P.nova > 0 && other.kind === 'thorn' && other.thorn.alive) {
      const th = other.thorn;
      c.setEnabled(false);
      if (!th.brit) { th.brit = 1; this.defer(() => { const q = this.thornAt(th); this.removeThorn(th, 'snap'); this.emit('thornShatter', { x: q.x, y: q.y }); }); }
      return true;
    }
    if (P.nova > 0 && other.kind === 'curtain' && other.gap.curtain.alive) {
      c.setEnabled(false);
      this.defer(() => this.p2Curtain(other.ring, other.gap, 'ice'));
      return true;
    }
    if (egg.iron && egg.shrink > 0) { // cannonballs
      if (other.kind === 'barrier' && other.barrier.alive) { c.setEnabled(false); const b = other.barrier; this.defer(() => { const q = this.barrierPoint(b, 0.5); this.removeBarrier(b, 'burn'); this.emit('cannonSmash', { x: q.x, y: q.y }); }); return true; }
      if (other.kind === 'wall' && other.wall.alive) { c.setEnabled(false); const W = other.wall; this.defer(() => removeWall(this, W, 'smash')); return true; }
      if (other.kind === 'seg' && other.seg.alive && other.seg.ring.M.hp && !other.seg.dying && !other.seg.hardIce) { const sg = other.seg; sg.dying = true; c.setEnabled(false); this.defer(() => this.breakSeg(sg, 'shatter')); return true; }
    }
    if (P.shock > 0 && other.kind === 'seg' && other.seg.ring.i === P.shockR) {
      if (egg.iron) { c.setFriction(4); return false; } // electromagnet (combo): it clings instead
      if (!(egg.zapCD > 0) && !egg.chick && egg.honey <= 0) {
        egg.zapCD = P2.shock.cd;
        egg.safeT = Math.max(egg.safeT, 0.3);
        const ring = other.seg.ring;
        this.defer(() => {
          if (!egg.alive || egg.saved) return;
          const b = egg.body, p = b.getPosition(), d = Math.hypot(p.x, p.y) || 1, s = d < ring.r ? -1 : 1, m = b.getMass() * P2.shock.bounce * this.p2M.down;
          const tx = -p.y / d, ty = p.x / d, side = (egg.seed & 1 ? 1 : -1) * 0.45;
          b.applyLinearImpulse(Vec2(((p.x / d) * s + tx * side) * m, ((p.y / d) * s + ty * side) * m + m * 0.35), p, true);
          this.emit('shockBounce', { egg, x: p.x, y: p.y, ring: ring.i });
        });
      }
    }
    return false;
  },
  thornAt(th) {
    const m = (th.base + th.tip) / 2;
    return th.ring.body.getWorldPoint(Vec2(m * Math.cos(th.a), m * Math.sin(th.a)));
  },

  // ---------- the spin storm turns every ring as one (after Sim.v3Rings, before the rings get their speed)
  p2Rings() {
    const P = this.p2;
    if (!P || !(P.spin > 0)) return;
    const el = P.spinMax - P.spin, w = P.spinDir * P2.spin.w * clamp(Math.min(el / 0.35, P.spin / 0.35), 0, 1);
    for (const ring of this.rings) { ring.omega = w; ring.target = ring.body.getAngle() + w * DT; ring.follower = true; }
  },

  // ---------- every step (before the world steps)
  p2Step(dt) {
    const P = this.p2;
    if (!P) return;
    const play = this.state === 'play', off = (k, power) => { if (P[k] > 0 && (P[k] -= DT) <= 0) { P[k] = 0; this.emit('powerOff', { power }); } };
    off('nova', 'frostnova');
    if (P.shock > 0 && (P.shock -= DT) <= 0) { P.shock = 0; this.emit('powerOff', { power: 'shock', ring: P.shockR }); P.shockR = -1; }
    off('dark', 'thunderclap');
    off('spin', 'spin');
    off('pep', 'pepper');
    off('shrink', 'shrink');
    off('iron', 'iron');
    if (P.laser > 0 && ((P.laser -= DT) <= 0 || (P.shots <= 0 && P.sweep < 0 && !P.beams.length))) { P.laser = 0; P.shots = 0; this.emit('powerOff', { power: 'laser' }); }
    if (P.clap > 0) P.clap = Math.max(0, P.clap - DT);
    // Electromagnet (shock + iron): on / off and a hum while it pulls. Events only (sound, the field's look): nothing reads them
    {
      const mag = P.shock > 0 && P.iron > 0 && P.shockR >= 0 ? 1 : 0;
      if (mag !== (P.mag || 0)) { if (mag) P.magR = P.shockR; P.mag = mag; P.hum = 0; this.emit(mag ? 'emagOn' : 'emagOff', { ring: P.magR }); }
      if (mag && (P.hum -= DT) <= 0) { P.hum = 0.5; this.emit('emagHum', { ring: P.shockR }); }
    }
    if (P.cloud && (P.cloud.t -= DT) <= 0) P.cloud = null;
    if (P.tw > 0 && (P.tw -= DT) <= 0) { // the Pepper twister's sneeze: it throws every creature out to the rim, and they flee
      P.tw = 0;
      this.emit('p2Sneeze', { x: P.twX, y: P.twY });
      this.p2All('spin', 1.5);
      this.p2All('pepper', (P2.twist.flee - P2.twist.wind) * this.p2M.up);
    }
    for (const B of P.beams) B.t += DT;
    while (P.beams.length && P.beams[0].t > 0.5) P.beams.shift();
    for (const k in P.fx) if ((P.fx[k].t -= DT) <= 0) delete P.fx[k];
    if (P.lz) for (const k in P.lz) if ((P.lz[k] -= DT) <= 0) delete P.lz[k];
    if (P.warp) this.warpStep(dt); // sim/warp.js: the gate, the swallowed creature, the pulled eggs
    // the sweep beam (laser + spin): a full circle in P2.laser.sweep s
    if (P.sweep >= 0) {
      const u0 = P.sweep / P2.laser.sweep;
      P.sweep += DT;
      const u1 = Math.min(1, P.sweep / P2.laser.sweep), a0 = P.sweepA + P.sweepDir * TAU * u0, span = P.sweepDir * TAU * (u1 - u0);
      this.p2Cut((x, y, r) => {
        const d = Math.hypot(x, y);
        if (d < 0.2) return false;
        const pad = r / d, rel = wrap(Math.atan2(y, x) - a0) * Math.sign(span || 1);
        return rel > -pad && rel < Math.abs(span) + pad;
      }, 'sweep');
      P.aim = a0 + span;
      if (u1 >= 1) P.sweep = -1;
    }
    // blackout: portals neither pull nor send and stop spitting orbs (doors and gates: sim.js)
    if (P.dark > 0) {
      for (const e of this.aliveEggs()) e.portalCD = Math.max(e.portalCD, 0.05);
      for (const pt of this.portals) pt.timer += dt;
    }
    for (const e of this.aliveEggs()) {
      if (e.zapCD > 0) e.zapCD -= DT;
      if (e.shrink > 0 && (e.shrink -= DT) <= 0) {
        if (this.p2Tight(e)) e.shrink = 0.05;
        else { e.shrink = 0; this.p2Shrink(e, false); }
      }
      if (e.iron) {
        if (!(e.stone > 0)) { e.iron = 0; const p = e.body.getPosition(); this.emit('ironOff', { egg: e, x: p.x, y: p.y }); continue; }
        const b = e.body, m = b.getMass();
        if (e.honey <= 0) b.applyForceToCenter(Vec2(0, -m * this.g * P2.iron.sink), true); // heavy: it falls fast
        // electromagnet (combo): an iron egg near the live ring is pulled onto it
        if (P.shock > 0 && P.shockR >= 0 && P.iron > 0) {
          const ring = this.rings[P.shockR], p = b.getPosition(), d = Math.hypot(p.x, p.y) || 1, gap = d - ring.r;
          if (Math.abs(gap) < RING_TH / 2 + 0.55) { const s = gap > 0 ? -1 : 1; b.applyForceToCenter(Vec2((p.x / d) * s * m * this.g * 1.8, (p.y / d) * s * m * this.g * 1.8 + m * this.g * 0.9), true); }
        }
      }
    }
    // cannonballs (combo): an iron mini egg rolling into a creature bonks it
    if (this.p2Cannon()) {
      for (const e of this.aliveEggs()) {
        if (!(e.shrink > 0 && e.iron)) continue;
        const p = e.body.getPosition();
        for (const S of this.p2Snakes()) if (!(S.stun > 0) && Math.hypot(S.pts[0].x - p.x, S.pts[0].y - p.y) < 0.45) { this.p2Snake(S, 'scare', 4); S.stun = Math.max(S.stun, 2); this.emit('cannonBonk', { x: p.x, y: p.y }); }
        for (const C of this.p2Sals()) if (C.ph !== 'daze' && C.pts.some((q, i) => i % 4 === 0 && Math.hypot(q.x - p.x, q.y - p.y) < 0.45)) { this.salDaze(C, C.boss ? 1 : 2); this.emit('cannonBonk', { x: p.x, y: p.y }); }
      }
    }
    // the live ring zaps creatures touching it
    if (P.shock > 0 && play && P.shockR >= 0) this.p2ShockCreatures();
    // the decoy: time, the ground, the nest
    if (P.decoy) {
      const D = this.p2d;
      if (!D) P.decoy = null;
      else {
        const p = D.body.getPosition();
        if ((P.decoy.t -= DT) <= 0) this.p2Pop('time');
        else if (p.y < this.groundY + 0.5 || Math.abs(p.x) > 30) this.p2Pop('ground');
      }
    }
  },
  p2ShockCreatures() {
    const P = this.p2, ring = this.rings[P.shockR], R = ring.r, touch = P2.shock.touch, T = P2.shock.flee * this.p2M.up;
    const near = (q) => Math.abs(Math.hypot(q.x, q.y) - R) < touch;
    for (const S of this.p2Snakes()) if (!P.fx['s' + S.id] && S.pts.some((q, i) => i % 3 === 0 && near(q))) this.p2Snake(S, 'zap', T);
    // the salamander walks mid-channel gripping both walls, so it touches a ring from a little further out
    const nearSal = (q) => Math.abs(Math.hypot(q.x, q.y) - R) < touch + 0.2;
    for (const C of this.p2Sals()) if (!P.fx['c' + C.id] && C.pts.some((q, i) => i % 3 === 0 && nearSal(q))) this.p2Sal(C, 'zap', T);
    for (const F of this.frogs || []) { // the frog stands on a ring (or sits in its gap): a live ring zaps it once, then it gets a breather
      if (F.fi !== P.shockR || F.ph === 'hop' || P.fx['g' + F.id] || F.frz > 0) continue;
      this.frogHit('zap', Math.min(2.5, T), F);
      this.p2Mark('g' + F.id, 'zap', Math.min(2.5, T) + 1.8);
    }
    for (const S of this.schools || []) if (!(S.sn > 0 || S.fz > 0) && S.f.some((f) => Math.abs(f.r - R) < touch + 0.25)) this.p2Fish(S, 'bolt', 2.5);
    this.thiefShock(P.shockR, T); // v3.6: a thief standing on the live ring
    this.reefShock?.(P.shockR, T); // world 8
    this.pipShock?.(P.shockR, T); // 0.8.17 pip
    this.cocoShock?.(P.shockR, T); // 0.8.17 coco
    if (P.shockR !== this.rings.length - 1) return; // the eagle and the bosses only meet the outer ring
    const E = this.p2Eagle();
    if (E && !P.fx.e && Math.abs(Math.hypot(E.x, E.y) - R) < 0.9) { this.eagleDaze('shock'); E.t = 2.5; this.p2Mark('e', 'zap', 1.5, E.x, E.y); }
    const B = this.bx && this.bx.boss;
    if (B && !P.fx.b && Math.hypot(B.x, B.y) < R + 1.3) this.p2Boss('zap', 3);
  },

  // ---------- state
  p2State() {
    const P = this.p2;
    if (!P) return null;
    const S = JSON.parse(JSON.stringify(P));
    if (S.decoy && this.p2d) S.decoy.b = bodyS(this.p2d.body);
    return S;
  },
  p2Load(S) {
    if (!S) return;
    const keep = this.p2;
    this.p2 = JSON.parse(JSON.stringify(S));
    for (const k of Object.keys(keep)) if (!(k in this.p2)) this.p2[k] = keep[k];
    for (const key of this.p2.pads) {
      const ring = this.rings[Math.floor(key / 1000)], sg = ring && ring.segs[key % 1000];
      if (sg && sg.pad) { sg.pad = false; sg.padBurnt = 1; sg.fix.setFriction(ring.M.fr * (this.level.weather === 'rain' ? 0.55 : 1)); sg.fix.setRestitution(ring.M.re); }
    }
    if (this.p2.decoy && this.p2.decoy.b) { this.p2DecoyBody(this.p2.decoy.b); delete this.p2.decoy.b; }
    for (const e of this.eggs) if (e.alive && !e.saved && e.body && e.shrink > 0) this.p2Shrink(e, true);
  },
};
