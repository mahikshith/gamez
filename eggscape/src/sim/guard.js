// GUARD THE NEST (0.8.23, level.rule 'guard': the Farm star trail's ninth and last stop). mykee 2026-12-02 17:44: "a simple
// tower defense ... whatever the chicks that the user have, they could place at the right time, and villains could march
// ... or villains could snatch away eggs from us"; 2026-12-04 03:25: "guard the nest, build a proper guard the nest. Don't
// make it too easy, and don't make it a slop."
// The tables turn: the three rogue guardian chicks he has beaten along the trail (sim/rogue.js) take their masks off and
// guard the nest WITH him. Each rides one ring as his tower; snakes raid in waves for the eggs in the middle.
//
// THE FIELD  : a round vault. The eggs start in the middle and should stay there. There is NO basket: an egg that leaves
//              the vault falls and is lost (GUARD.outR beyond the outer ring's reach it breaks).
// THE RAIDERS: level.waves = [[snake spec, ...], ...] (the specs of level.snake, sim.js buildPredators). A wave's snakes
//              come from outside and crawl in ring by ring through open gaps, as every snake does: a ring turned so its gap
//              is away from a snake shuts it out for a while (the rings are the walls). A snake that reaches an egg SNATCHES
//              it (mykee: "villains could snatch away eggs from us"): it eats it as a snake does, and once it has swallowed
//              it, it leaves with its catch, fleeing as a beaten one does (that egg is lost; one raider, one egg). Each has HEARTS (S.hp: a sneak 2, a plain snake 3, a bruiser 5; spec.hp may say). At none
//              it gives up and flees for good (S.quit: sim.js snakeEnd). The next wave starts GUARD.next s after the last
//              raider of a wave has fled or left.
// THE TOWERS : level.rogue entries with ours: true, ring: i, a: degrees on the ring (a variant of the rogue: the same
//              phases idle / warn / throw, the same events, the same snapshot, rogueState / rogueLoad). The chick sits on a
//              perch fixed to its ring and TURNS WITH IT: the one verb of the game, turning a ring, moves a wall's gap and
//              that ring's chick at once. Bring the chick to the snake and you may open the door for it: that trade is
//              the whole game. No new buttons, no dragging of chicks.
// THE END    : every wave beaten with at least level.target eggs still in the middle is a win, and every egg kept counts
//              as saved (goals.js: 3 kept one star, 4 two, all 5 three). Fewer than the target left: lost at once. No clock:
//              the waves are the clock.
//
// A TOWER'S ATTACK CARD (one for the three; the kind only changes the effect):
//   who     : one of his own chicks (Frost, Boom, Twister), unmasked, on a perch on its ring, turning with the ring.
//   sees    : the nearest live raider whose HEAD is within GUARD.reach m of its perch (in the vault, or outside it on its
//             way in). None: it waits.
//   warns   : GUARD.warn s. The rogue's own rear-up, and a mark on the raider's head as the warning starts (FIXED from
//             then on, as the rogue's mark is).
//   attacks : the throw flies GUARD.fly s to the mark.
//   effect  : every raider with any part of its body within ROGUE.vsR m of the mark takes it:
//             FROST   1 heart, and frozen where it is for GUARD.hit.freeze.t s.
//             BOOM    2 hearts, and thrown back outside the vault (the helper Boom strike's 'out': it waits out there).
//             TWISTER 1 heart, and dizzy for GUARD.hit.tornado.t s, turned round: when it comes to it goes the other way
//                     round and leaves the egg it was after alone for a while.
//             A raider left with no hearts gives up and flees for good instead.
//   answer  : the raider's: keep away from the chicks, come in where no chick is. The player's: turn the chick's ring to
//             bring it to the raider, at the price of where that ring's gaps go.
//   limits  : then it RESTS GUARD.rest[k] s (x GUARD.mode: longer on Hard, shorter on Easy; never past GUARD.restMax).
//             A tower never harms an egg, never freezes or turns a ring, never hits another tower, never aims at a raider
//             that has not come in yet or is fleeing. Nothing while the level is not in play.
// Deterministic (no Math.random); the waves are in the snapshot (guardState / guardLoad), the hearts are on the snakes
// (predState copies them), the towers are rogue entries (rogueState).
import { ROGUE } from './rogue.js';

export const GUARD = {
  next: 4, // s from a wave's last raider gone to the next wave
  outR: 0.35, // m beyond the outer ring's reach: an egg there has left the vault and is lost
  hearts: { sneak: 2, bruiser: 5, other: 3 }, // by the snake's brain unless its spec says hp
  reach: 1.2, warn: 0.6, fly: 0.35, // (reach: the lead's brief said about 2.2 m, to be tuned, and later 1.1 to 1.8 m: at 1.2 a chick must be brought to a raider, it does not reach one passing by)
  hit: { freeze: { hp: 1, t: 4 }, bomb: { hp: 2, t: 4 }, tornado: { hp: 1, t: 4, shun: 5 } },
  rest: { freeze: 7, bomb: 7.5, tornado: 7.5 }, restMax: 9, // (x GUARD.mode: Hard 8.4 / 9 / 9, Easy 5.6 / 6 / 6)
  mode: { easy: 0.8, medium: 1, hard: 1.2 }, // a tower's rest x (the lead's brief: longer on Hard, shorter on Easy)
  pts: 60, // score a heart taken
};

export const guardMethods = {
  guardOn() { return this.level.rule === 'guard'; },
  // the raiders of every wave, in order (sim.js buildPredators makes them snakes; guardInit holds back the later waves)
  guardList(L) { return L.rule === 'guard' && Array.isArray(L.waves) ? L.waves.flat() : null; },
  guardInit(L) {
    this.gd = null;
    if (!this.guardOn() || !Array.isArray(L.waves)) return;
    this.gd = { w: 0, next: -1, n: L.waves.length, out: 0 }; // w: the wave in play; next: s to the next wave (-1: not counting)
    let i = 0;
    L.waves.forEach((wave, w) => wave.forEach((spec) => {
      const S = this.snakes[i++]; if (!S) return;
      S.wave = w; S.dl = spec.delay ?? 1; S.hp = S.hp0 = spec.hp || GUARD.hearts[S.brain] || GUARD.hearts.other;
      if (w > 0) { S.gw = 1; S.wait = 1e9; } // (held back until its wave starts)
    }));
    this.emit('guardWave', { w: 0, n: this.gd.n });
  },
  // a tower's rest on this mode
  guardRest(k) { return Math.min(GUARD.restMax, (GUARD.rest[k] || 6) * (GUARD.mode[this.mode] || 1)); },
  // a raider a tower may aim at: come in, not fleeing, not carried off, with hearts left
  guardFoe(S) { return !S.gone && S.inside && !S.quit && !S.carried && !(S.flee >= 0) && S.pts.length > 1 && S.hp > 0; },
  // where tower G sits (world space): on its ring, at its angle on the ring
  towerPerch(G) {
    const ring = this.rings[G.ring], a = (ring ? ring.body.getAngle() : 0) + G.a, r = ring ? ring.r : this.outerR;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r };
  },
  // the nearest live raider's head within reach -> S or null
  towerSees(G) {
    const P = this.towerPerch(G);
    let best = null, bd = GUARD.reach;
    for (const S of this.snakes) {
      if (!this.guardFoe(S)) continue;
      const h = S.pts[0], d = Math.hypot(h.x - P.x, h.y - P.y);
      if (d <= bd) { bd = d; best = S; }
    }
    return best;
  },
  // one tower, one step (sim/rogue.js rogueStep hands its own entries here). Idle with cd > 0: it rests.
  towerStep(G, dt) {
    if (G.ph === 'idle') {
      if (G.cd > 0) { if ((G.cd -= dt) <= 0) { G.cd = 0; this.emit('rogueUp', { i: G.id, k: G.k, ours: 1 }); } return; }
      if (this.scareT > 0) return; // (the Scarecrow booster keeps the raiders off: nothing to throw at)
      const S = this.towerSees(G); if (!S) return;
      const h = S.pts[0];
      G.ph = 'warn'; G.t = 0; G.tx = h.x; G.ty = h.y; G.tid = S.id;
      this.emit('rogueWarn', { i: G.id, k: G.k, x: G.tx, y: G.ty, ring: -1, t: GUARD.warn, ours: 1 });
    } else if (G.ph === 'warn') {
      if ((G.t += dt) >= GUARD.warn) { G.ph = 'throw'; G.t = 0; const p = this.towerPerch(G); this.emit('rogueThrow', { i: G.id, k: G.k, x0: p.x, y0: p.y, x: G.tx, y: G.ty, t: GUARD.fly, ours: 1 }); }
    } else if (G.ph === 'throw') {
      if ((G.t += dt) >= GUARD.fly) { this.towerLand(G); G.ph = 'idle'; G.t = 0; G.n++; G.cd = this.guardRest(G.k); G.rest = G.cd; }
    }
  },
  // the throw lands on its mark: every raider on it takes the tower's effect and its hearts. Never an egg, a ring or a tower.
  towerLand(G) {
    const x = G.tx, y = G.ty, H = GUARD.hit[G.k] || GUARD.hit.freeze;
    let foes = 0;
    const near = (S) => this.guardFoe(S) && S.pts.some((q) => Math.hypot(q.x - x, q.y - y) <= ROGUE.vsR);
    if (G.k === 'bomb') this.p2Blast(x, y, this.snakes.filter((S) => near(S) && S.hp > H.hp)); // (the ones it throws out, laid apart: powers2.js p2Blast)
    for (const S of this.snakes) {
      if (!this.guardFoe(S)) continue;
      let d = 1e9;
      for (const q of S.pts) d = Math.min(d, Math.hypot(q.x - x, q.y - y));
      if (d > ROGUE.vsR) continue;
      foes++;
      const h = S.pts[0];
      S.hp = Math.max(0, S.hp - H.hp);
      this.predPts += GUARD.pts * H.hp;
      this.emit('rogueFoe', { i: G.id, k: G.k, x: h.x, y: h.y, foe: 'snake', id: S.id, hp: S.hp, lost: H.hp, pts: GUARD.pts * H.hp, ours: 1 });
      if (S.hp <= 0) { this.guardQuit(S); continue; }
      const T = { key: 'sn' + S.id, type: 'snake', ref: S, x: h.x, y: h.y, boss: false }, n0 = this.events.length;
      if (G.k === 'freeze') this.stkApply(T, 'ice', H.t, 'tower');
      else if (G.k === 'bomb') this.stkApply(T, 'out', H.t, 'tower');
      else { // TWISTER: dizzy where it is, turned round (its way round flips, the egg it was after is left alone for a while)
        S.stun = Math.max(S.stun, H.t); S.hurt = 'drop'; S.strike = 0; S.back = 0; S.mood = 'shock'; S.moodT = 0.5;
        S.side = -(S.side || 1); if (S.tgt) { S.shun = S.tgt; S.shunT = H.t + H.shun; }
        this.p2Mark('s' + S.id, 'spin', Math.min(1.5, H.t), h.x, h.y);
      }
      for (let i = n0; i < this.events.length; i++) if (this.events[i].type === 'p2Hit') this.events[i].quiet = 1; // (the tower's own hit speaks for it)
    }
    this.p2B = null;
    this.emit('rogueHit', { i: G.id, k: G.k, x, y, ring: -1, took: foes > 0, thorns: 0, dir: 0, foes, gates: 0, ours: 1 });
  },
  // a raider out of hearts gives up: it flees for good (sim.js snakeEnd), and the wave is a raider shorter
  guardQuit(S) {
    if (S.quit) return;
    S.quit = 1; S.stun = 0; S.wait = 0; S.strike = 0;
    if (this.gd) this.gd.out++;
    const h = S.pts[0];
    this.emit('guardOut', { x: h ? h.x : 0, y: h ? h.y : 0, id: S.id, wave: S.wave });
  },
  // a hit by one of the player's own chicks (chicks.js stunSnake): it costs the snake a heart too
  guardHit(S) {
    if (!this.gd || S.quit || !(S.hp > 0)) return;
    S.hp--; if (S.hp <= 0) this.guardQuit(S);
  },
  // the eggs he guards: alive, in play
  guardKept() { return this.eggs.filter((e) => e.alive && !e.saved).length; },
  guardStep(dt) {
    const D = this.gd;
    if (!D || this.state !== 'play') return;
    // a raider that has snatched an egg leaves with it once it has swallowed it (sim.js snakeStep: it chews for S.wait s)
    for (const S of this.snakes) if (S.eaten > 0 && !S.quit && !S.gone && !(S.wait > 0)) { S.quit = 1; S.full = 1; const h = S.pts[0]; this.emit('guardFull', { x: h ? h.x : 0, y: h ? h.y : 0, id: S.id, wave: S.wave }); }
    // no basket: an egg that has left the vault falls and is lost
    const out = this.outerR + GUARD.outR;
    for (const e of this.aliveEggs()) { if (!e.body) continue; const p = e.body.getPosition(); if (Math.hypot(p.x, p.y) > out) this.breakEgg(e, 'lost'); }
    if (this.guardKept() < (this.level.target || 1)) { this.state = 'failing'; this.endTimer = 1.1; this.emit('guardLost', {}); return; }
    // the waves: the next starts GUARD.next s after the last raider of this one has fled or left
    const live = this.snakes.some((S) => S.wave === D.w && !S.gone);
    if (live) return;
    if (D.w >= D.n - 1) { // the last wave is beaten: every egg still here is kept
      for (const e of this.eggs) if (e.alive && !e.saved) this.saveEgg(e);
      this.state = 'winning'; this.endTimer = 0.9; D.next = -1;
      this.emit('guardWin', { kept: this.savedLog.length });
      return;
    }
    if (D.next < 0) { D.next = GUARD.next; this.emit('guardBeat', { w: D.w }); }
    if ((D.next -= dt) > 0) return;
    D.w++; D.next = -1;
    for (const S of this.snakes) if (S.wave === D.w && S.gw) { S.gw = 0; S.wait = S.dl / this.ag; } // (its own delay from the wave's start)
    this.emit('guardWave', { w: D.w, n: D.n });
  },
  // what the planner and the HUD read: { w, n, kept, live (raiders in play), hearts (left in play and to come), taken }
  guardInfo() {
    const D = this.gd; if (!D) return null;
    let live = 0, hearts = 0, taken = 0;
    for (const S of this.snakes) { taken += (S.hp0 || 0) - Math.max(0, S.hp || 0); if (!S.gone && !S.quit) { hearts += Math.max(0, S.hp || 0); if (S.wave === D.w && S.inside) live++; } }
    return { w: D.w, n: D.n, kept: this.guardKept(), live, hearts, taken };
  },
  guardState() { return this.gd ? { ...this.gd } : null; },
  guardLoad(S) { this.gd = S ? { ...S } : this.gd; },
};
