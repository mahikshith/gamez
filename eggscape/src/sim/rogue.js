// ROGUE CHICKS: a star trail's guardians (0.8.23, mykee 2026-12-04 03:05: "make farm star trail super hard with villains
// but this time with a twist like super chicks as the guardian villains"). The power chicks the player knows as his
// helpers (data/strikes.js) have a rogue cousin each: masked, perched on the vault's rim, throwing the DOWNSIDE of its own
// power at the vault. A cast entry like any other (level.rogue: [{ k, a, first, every }]): vault x twist x cast x loan.
//
// THE ATTACK CARD (one for the family; the kind only changes the effect):
//   who     : a rogue chick sits OUTSIDE the vault, on a branch beside its upper left or upper right. It never comes in, never chases, never
//             eats: it guards. (No villain leaves its prey for a fight: this one has no prey, the vault is its job.)
//   sees    : the LEADER: the free egg furthest out (nearest to escaping). No free egg: it waits.
//   warns   : `warn` s. It rears up and winds its throw; a mark is painted where the throw will land (the leader's
//             place as the warning starts: FIXED from then on) and, for Frost and Twister, on the ring it will take.
//             The player has that long to move on or to strike it.
//   attacks : the throw flies `fly` s to the mark.
//   effect  : FROST   the ring the leader stands on freezes stiff for `lock` s: it cannot be turned.
//             BOOM    a blast on the mark: eggs within `shoveR` m are shoved away from it; thorns within `thornR` m are
//                     blown off (the player's gain: a blast can be baited onto a thorn).
//             TWISTER the ring the leader stands on turns a sixth of a turn by itself (2026-12-11; was an eighth) (one way, then the other).
//   brawl   : (VILLAIN BRAWL, mykee 2026-12-04 03:25: "villain brawl could also be introduced into the farm trail itself")
//             a throw does not know friend from foe. A villain with its head or body within `vsR` m of the mark takes the
//             throw's own status for `vsT` s: FROST freezes it where it is, BOOM knocks it out, TWISTER leaves it dizzy.
//             And BOOM's blast tears down a thorn curtain within `curtainR` m: in a sealed vault (level.rule 'brawl') the
//             guardian's own bomb is one key to the way out (the other: a FURIOUS snake melts the thorns it prowls at,
//             sim/fury.js brawl). The snakes wait outside at the thorns (thorns stop snakes there as everywhere), so a blast
//             led onto a curtain with a snake behind it opens the door AND throws that snake clear (its body is within
//             `vsR` of a mark on an egg just inside the curtain: measured 2026-12-04 on the trail's Brawl, the prowling
//             snake is in reach most of the time it paces). Both are BAITED: the mark is the leader's place as the
//             warning starts, so the player leads an egg to the curtain, or lets the snake that hunts it run onto the mark.
//             A snake thrown out is never laid across a guardian's perch or branch (powers2.js p2PerchArcs).
//             The guardian never aims at a villain and no villain goes for the guardian (no villain leaves its prey).
//   answer  : the player's own chick. A strike on a rogue DAZES it (stars round its head, no throws) for the strike's
//             hold time; struck while it warns, that throw is lost. And the mark is fixed: an egg that has moved on is
//             not where the throw lands.
//   limits  : `every` s from one throw to the next warning (the mode stretches or shortens it), the first after
//             `first` s; two rogues never warn at once (the second waits its turn); nothing while the level is not
//             in play. A frozen ring is never frozen again before it thaws; a ring already turning is not turned. While the
//             Scarecrow stands it starts no throw.
// HIS OWN (Guard the Nest, sim/guard.js): an entry with ours: true, ring: i, a: degrees on the ring is one of HIS towers,
// unmasked, riding ring i. Same phases, events and snapshot; its own attack card is in sim/guard.js (towerStep, towerLand).
import { Vec2 } from 'planck';

export const ROGUE = {
  perch: 1.05, // m outside the outer ring's reach (PERCH has each layout's own)
  // 2026-12-11 (mykee 13:12: "even the power chicks with masks on make them even more bit aggressive"): the first throw
  // sooner (first 4 -> 3 s), throws closer together (every 6.5 -> 5.3 s; Easy x1.35 -> x1.2, Hard x0.82 -> x0.75), and each
  // throw hits harder (Frost holds 4.5 -> 5.2 s, Boom shoves 3.4 -> 3.9, Twister turns an eighth -> a sixth; Easy's hold
  // x0.75 -> x0.85). The warning (warn x mode) is as it was: what the player has learned to read never gets shorter.
  first: 3, every: 5.3, warn: 1.5, fly: 0.5,
  mode: { easy: { every: 1.2, warn: 1.3, hold: 0.85 }, medium: { every: 1, warn: 1, hold: 1 }, hard: { every: 0.75, warn: 0.85, hold: 1.1 } },
  freeze: { lock: 5.2 },
  bomb: { thornR: 1.2, shoveR: 2.0, push: 3.9, curtainR: 1.35 },
  vsR: 0.95, vsT: 4, vsPts: 150, vs: { freeze: 'ice', bomb: 'out', tornado: 'spin' }, // the brawl: what a throw does to a villain on the mark
  tornado: { spin: Math.PI / 3 },
  daze: 4.5, dazeMax: 7, /* (2026-12-11: was 5 / 8) */ // struck by a chick whose power has no hold time of its own; the longest a strike dazes it
  pts: 200,
};
export const ROGUE_KINDS = ['freeze', 'bomb', 'tornado'];
// where they perch: by the vault's shoulders on a tall screen (the room is over the vault), out at its sides on a wide one
// (opts.rogueSide: main.js says which when the level starts). a: degrees, out: metres beyond the outer ring's reach.
// A cast entry may name its shoulder (side: 0 left, 1 right) when the left one is where a villain comes in.
export const PERCH = { top: { a: [125, 55], out: 1.05 }, side: { a: [152, 28], out: 1.5 } };
const copy = (G) => ({ ...G });

export const rogueMethods = {
  rogueInit(L) {
    this.rogues = [];
    const list = !L.rogue ? [] : Array.isArray(L.rogue) ? L.rogue : [L.rogue];
    const PL = PERCH[this.opts && this.opts.rogueSide ? 'side' : 'top'];
    list.forEach((o, i) => {
      if (!ROGUE_KINDS.includes(o.k)) return;
      if (o.ours) { // his tower (sim/guard.js): on its ring, at a: degrees on the ring; cd > 0 while idle is its rest
        this.rogues.push({ id: i, k: o.k, ours: 1, ring: o.ring ?? 1, a: ((o.a ?? 0) * Math.PI) / 180, out: 0, every: 0, ph: 'idle', t: 0, cd: o.first ?? 0, rest: 0, tx: 0, ty: 0, tid: -1, n: 0, dz: 0, hit: 0, oops: 0 });
        return;
      }
      const every = o.every || ROGUE.every;
      this.rogues.push({ id: i, k: o.k, a: (((o.a ?? PL.a[(o.side ?? i) % PL.a.length]) * Math.PI) / 180), out: o.out ?? PL.out, every, ph: 'idle', t: 0, cd: (o.first ?? ROGUE.first) + (i * every) / Math.max(1, list.length), tx: 0, ty: 0, ring: -1, n: 0, dz: 0, hit: 0, oops: 0 });
    });
  },
  rogueM() { return ROGUE.mode[this.mode] || ROGUE.mode.medium; },
  // where it sits (world space): on the rim, at its angle
  roguePerch(G) { if (G.ours) return this.towerPerch(G); const r = this.outerR + (G.out ?? ROGUE.perch); return { x: Math.cos(G.a) * r, y: Math.sin(G.a) * r }; },
  rogueLive(G) { return G.ph !== 'daze'; },
  // the leader: the free egg furthest out. -> { e, x, y, ring } or null
  rogueLeader() {
    let best = null, bd = -1;
    for (const e of this.aliveEggs()) {
      if (!e.body || !e.body.isActive() || e.chick) continue;
      const p = e.body.getPosition(), d = Math.hypot(p.x, p.y), c = this.channelOf(e);
      if (c >= this.rings.length) continue; // out of the vault: on its way home
      if (d > bd) { bd = d; best = { e, x: p.x, y: p.y, ring: c }; }
    }
    return best;
  },
  rogueStep(dt) {
    const R = this.rogues;
    if (!R || !R.length || this.state !== 'play') return;
    const M = this.rogueM();
    let busy = R.some((G) => !G.ours && (G.ph === 'warn' || G.ph === 'throw'));
    for (const G of R) {
      if (G.ours) { this.towerStep(G, dt); continue; } // his tower (sim/guard.js)
      if (G.hit > 0) G.hit -= dt;
      if (G.oops > 0) G.oops -= dt;
      if (G.ph === 'daze') { if ((G.dz -= dt) <= 0) { G.ph = 'idle'; G.dz = 0; G.cd = Math.max(G.cd, 2); this.emit('rogueUp', { i: G.id, k: G.k }); } continue; }
      if (G.ph === 'idle') {
        G.cd -= dt;
        if (G.cd > 0 || busy) continue;
        if (this.scareT > 0) { G.cd = 0.5; continue; } // the Scarecrow stands: a guardian keeps its head down like every villain
        const T = this.rogueLeader();
        if (!T) { G.cd = 0.5; continue; }
        const X = this.bx && this.bx.rl[T.ring], ring = this.rings[T.ring];
        if (G.k !== 'bomb' && (!ring || !ring.grabbable || !X || X.frost > 0 || X.spin > 0)) { G.cd = 0.6; continue; } // (that ring is taken, or is no ring to take: it waits)
        G.ph = 'warn'; G.t = 0; G.tx = T.x; G.ty = T.y; G.ring = T.ring; busy = true;
        this.emit('rogueWarn', { i: G.id, k: G.k, x: G.tx, y: G.ty, ring: G.ring, t: ROGUE.warn * M.warn });
      } else if (G.ph === 'warn') {
        if ((G.t += dt) >= ROGUE.warn * M.warn) { G.ph = 'throw'; G.t = 0; const p = this.roguePerch(G); this.emit('rogueThrow', { i: G.id, k: G.k, x0: p.x, y0: p.y, x: G.tx, y: G.ty, t: ROGUE.fly }); }
      } else if (G.ph === 'throw') {
        if ((G.t += dt) >= ROGUE.fly) { this.rogueLand(G); G.ph = 'idle'; G.t = 0; G.n++; G.cd = G.every * M.every; }
      }
    }
  },
  // the throw lands on its mark
  rogueLand(G) {
    const x = G.tx, y = G.ty, M = this.rogueM(), ring = this.rings[G.ring], X = this.bx && ring ? this.bx.rl[G.ring] : null;
    let thorns = 0, dir = 0, took = false; // what the throw did (the picture and the sound are made from the rogueHit event: render/rogue.js)
    if (G.k === 'freeze') {
      if (X && ring.grabbable && !(X.spin > 0)) { X.frost = Math.max(X.frost, ROGUE.freeze.lock * M.hold); took = true; this.emit('freeze', { ring: G.ring, why: 'rogue', x, y }); }
    } else if (G.k === 'bomb') {
      const B = ROGUE.bomb; took = true;
      for (const rg of this.rings) for (const th of rg.thorns) { if (!th.alive) continue; const q = this.thornAt(th); if (Math.hypot(q.x - x, q.y - y) < B.thornR) { this.removeThorn(th, 'snap'); thorns++; } }
      for (const e of this.aliveEggs()) {
        if (!e.body || !e.body.isActive() || e.honey > 0) continue;
        const p = e.body.getPosition(), dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy) || 0.01;
        if (d > B.shoveR) continue;
        const m = e.body.getMass() * B.push * M.hold * (1 - d / B.shoveR);
        e.body.applyLinearImpulse(Vec2((dx / d) * m, (dy / d) * m + 0.4 * m * this.gy), p, true);
        e.safeT = Math.max(e.safeT || 0, 0.45); // (a shove never cracks an egg by itself)
        this.emit('stkShove', { egg: e, x: p.x, y: p.y });
      }
    } else if (G.k === 'tornado') {
      if (X && ring.grabbable && !(X.frost > 0) && !(X.spin > 0)) { X.spin = Math.max(X.spin, ROGUE.tornado.spin); X.dir = dir = G.n % 2 ? -1 : 1; took = true; }
    }
    // the brawl: villains on the mark take it too (a snake or a crawler by any part of its body; never a boss, never a rogue)
    let foes = 0, gates = 0;
    if (ROGUE.vs[G.k] === 'out') this.p2Blast(x, y, this.stkTargets().filter((T) => T.type === 'snake' && !T.boss && T.ref.pts && Math.min(Math.hypot(T.x - x, T.y - y), ...T.ref.pts.map((q) => Math.hypot(q.x - x, q.y - y))) <= ROGUE.vsR).map((T) => T.ref)); // (several snakes in one blast are laid apart: powers2.js p2Blast)
    for (const T of this.stkTargets()) {
      if (T.type === 'rogue' || T.boss) continue;
      let d = Math.hypot(T.x - x, T.y - y);
      if ((T.type === 'snake' || T.type === 'sal') && T.ref.pts) for (const q of T.ref.pts) d = Math.min(d, Math.hypot(q.x - x, q.y - y));
      if (d > ROGUE.vsR) continue;
      const n0 = this.events.length;
      this.stkApply(T, ROGUE.vs[G.k], ROGUE.vsT, 'rogue'); foes++;
      for (let i = n0; i < this.events.length; i++) if (this.events[i].type === 'p2Hit') this.events[i].quiet = 1; // (the Backfire speaks for it: a blasted snake said "Frozen!", the power-ups' word for the same hold)
      this.predPts += ROGUE.vsPts;
      this.emit('rogueFoe', { i: G.id, k: G.k, x: T.x, y: T.y, foe: T.type, pts: ROGUE.vsPts });
    }
    this.p2B = null;
    if (foes) G.oops = 1.6; // (it sees what it has done: render/rogue.js poseOf)
    if (G.k === 'bomb') for (const rg of this.rings) for (const g of rg.gaps) {
      const C = g.curtain; if (!C || !C.alive || C.burning) continue;
      const q = rg.body.getWorldPoint(Vec2(rg.r * Math.cos(g.a), rg.r * Math.sin(g.a)));
      if (Math.hypot(q.x - x, q.y - y) > ROGUE.bomb.curtainR) continue;
      C.burning = true; gates++; took = true;
      this.emit('curtainBurn', { x: q.x, y: q.y, ring: rg.i, why: 'rogue' });
    }
    this.emit('rogueHit', { i: G.id, k: G.k, x, y, ring: G.ring, took: took || foes > 0, thorns, dir, foes, gates });
  },
  // the player's chick strikes it: dazed (a throw it was winding is lost). kind: the strike's status; Tm its hold time
  rogueStruck(G, kind, Tm) {
    if (!G || G.ph === 'daze' || G.ours) return false;
    const lost = G.ph === 'warn' || G.ph === 'throw';
    G.ph = 'daze'; G.dz = Math.min(ROGUE.dazeMax, Math.max(2, Tm || ROGUE.daze)); G.t = 0; G.hit = 0.5; G.cd = Math.max(1.5, G.every * this.rogueM().every * 0.5);
    const p = this.roguePerch(G);
    this.predPts += ROGUE.pts;
    this.emit('rogueDaze', { i: G.id, k: G.k, x: p.x, y: p.y, t: G.dz, lost, kind, pts: ROGUE.pts });
    return true;
  },
  // how much an egg has to fear from them right now (the danger cue): the leader under a mark
  rogueThreat(e) {
    let v = 0;
    for (const G of this.rogues || []) {
      if (G.ours || (G.ph !== 'warn' && G.ph !== 'throw')) continue; // (his own towers never aim at an egg)
      const p = e.body.getPosition();
      if (G.k === 'bomb' ? Math.hypot(p.x - G.tx, p.y - G.ty) < ROGUE.bomb.shoveR : this.channelOf(e) === G.ring) v = Math.max(v, G.ph === 'throw' ? 0.7 : 0.45);
    }
    return v;
  },
  rogueState() { return (this.rogues || []).map(copy); },
  rogueLoad(S) { if (S) this.rogues = S.map(copy); },
};
