// FURY: a snake that is shut out melts its way in (2026-12-04). mykee 08:54: "also snakes have venomous powers right?? if
// they are furious or if the user is spinning the rings and not allowing them to enter then they could use the venomous
// power to melt the rings and force enter right? dont forget to add this to dynamism - rules - villain brains etc.."
// Mixed into Sim (sim.js: Object.assign(Sim.prototype, furyMethods)), so `this` is the Sim. Every field is a plain number on
// the snake (S.fz...), copied with the snake by predState / predLoad, so rewind and the planner stay exact. No randomness.
//
// THE ATTACK CARD (every snake; the spitter's own clock is sim.js venomStep, and this is on top of it):
//   who     : every snake, every temper (sim.js SNAKE_BRAIN; a lone snake is a hunter), every kind.
//   sees    : its own patience. FURY (S.fz, 0 to 1) rises while it is SHUT OUT: it has prey in another channel and the
//             ring between them gives it no way through that it is moving toward: every way through is sealed (a thorn
//             curtain, a shut door, a grate: it prowls at it) or has no opening at all; or the player's own hand turns
//             that ring so its gap runs away from the head (it gains on the gap at under FURY.closing x its own speed while
//             the ring turns, or within FURY.turned s of a brisk turn of it); or spins it faster at its rim than the snake
//             can crawl, with no way through coming to its head (then no gap can be caught). A motor's or a gear's turning
//             is no one's doing (as sim.js's turn rule). It JUMPS by FURY.jump each time a gap it was about to enter (the
//             gap's mouth within FURY.near m of its head, the gap it is heading for) is turned away by the player. Once it
//             is through a ring, or its prey is in its own channel, it falls back to 0 over FURY.fall s.
//             Frozen, dazed, stunned, thrown out and waiting, backing off a protected egg, drowsy, fighting or fleeing:
//             it holds where it is (those return before it in snakeStep). Waiting behind another snake is no one's
//             fault: no rise. A wall in its own channel is the old venom (sim.js startSpit), not this.
//   warns   : from FURY.show it SHOWS: its skin reddens slowly and it snarls (render/snake.js: the snarl face it has, a
//             tint like its venom-green 'sick' one). At 1 it stops and rears up for FURY.rear s x the table's tell
//             (data/dynamism.js DYN.snake: Medium 0.8 s, Easy 1.08, Hard 0.68, never under TELL_MIN; x menaceTell on
//             the edge), the spitter's rear-up, and the wall spot it will hit is MARKED for the whole rear-up and flight
//             (render/world.js drawLavaMark in venom green). Nothing new at its mouth or head.
//   attacks : it spits (sim.js SPIT.fly s) at the wall just ahead of its head (FURY.ahead m toward its prey, else right
//             there, else FURY.ahead the other way, else twice as far either way), on the ring between it and its prey.
//   effect  : a molten hole there exactly as the spitter's (sim.js HOLE_LEN wide for HOLE_T s): snakes AND eggs pass it,
//             it turns with its ring, the ring heals after.
//   answer  : the player's: do not hold a door shut for ever; let it in where it suits you, or use its hole for your own
//             eggs. A hole can be turned away like a gap: its fury then starts again from FURY.again.
//   limits  : patience (s shut out, with no gap snatched away, until it spits) by temper on Medium: sneak 6, hunter 9,
//             greedy 11, bruiser 13; x1.35 on Easy, x0.8 on Hard (data/dynamism.js DYN.snake.fury / furyK; a level may
//             override: level.dyn.snake.fury). After a spit its fury is 0 and cannot rise for FURY.cd s. The spit needs an
//             attack token (sim/menace.js menaceMay) and waits out the breather after a lost egg. Only plain wall: never a
//             thorn curtain, a door, a grate, a thorn or a moving thorn's groove, never sponge or honey (sim.js plainWall).
//             Never before FURY.start s of the level, never while the level is not in play. A snake of kind 'spitter'
//             keeps its own clock as well and its patience is x FURY.spitter.
//   brawl   : (level.rule 'brawl' only, sim.js furyBrawl; mykee 08:56: "for the villain brawl, you could use the venomous
//             power to let the snakes enter through vine spikes too") a furious snake prowling at a thorn curtain, within
//             the prowl's reach of it, spits at the THORNS instead: marked the same, they melt away for good (the duel's
//             venom burn, 'Melted!') and it comes in there like any gap; so may the eggs. Anywhere else: plain wall.
//   where   : the mark and the hole are a little ahead of its head, and every snake's head is in the camera's frame
//             (main.js frameOf: the mark is framed too).
// FURY.off is for tests only (tools/test-fury.mjs): the rule switched off, every snake as before it.
import { wrap } from './geom.js';
import { dynOf, tellS, furyPatience } from '../data/dynamism.js';

export const FURY = {
  off: false,
  jump: 0.25, // fury added when a gap it was about to enter is turned away
  near: 0.8, // m from its head to the gap's mouth: "about to enter"
  away: 0.35, // m further than near: the gap has been turned away
  closing: 0.25, // x its own speed: gaining on its gap slower than this (with the ring turned by the player) is shut out
  turned: 1.2, // s: the player's turn of that ring this recent counts
  show: 0.6, // fury from which it shows (render/snake.js)
  fall: 2, // s from 1 to 0 once it is through
  rear: 0.8, // s of rear-up on Medium (x the table's tell)
  dash: 0.8, // the Villain Brawl: its pace x(1 + dash) at full fury while shut out (from FURY.show up, never in its rear-up or cool-down; 2026-12-18 mykee: "not moving fast enough" when angry)
  cd: 4, // s after a spit before it can get angry again
  start: 6, // s of a level before the first fury spit
  again: 0.4, // fury after its own hole was turned away
  ahead: 0.45, // m along the wall from its head to the spot it spits at
  spitter: 0.5, // a spitter's patience x
};

export const furyMethods = {
  // s of being shut out until it spits (its temper, the mode, the level's own table)
  furyPat(S) { return furyPatience(S.brain, this.mode, this.level) * (S.kind === 'spitter' ? FURY.spitter : 1); },
  // the rear-up's length on this mode (the table's tell, never under TELL_MIN, longer on the edge)
  furyRear() { return tellS(FURY.rear, dynOf(this, 'snake').tell) * (this.menaceTell ? this.menaceTell() : 1); },

  // Once a step at the end of snakeStep (it has moved). fz: what snakeStep saw this step: { same } its prey is in its
  // channel; { ri, gap, thru } a way through ring ri it heads for; { ri, wait } another snake lies in the only way; { ri,
  // shut, sg } every way through ring ri is sealed (sg: the nearest sealed gap, or none).
  furyStep(S, dt, egg, hc, fz) {
    if (FURY.off) return;
    if (S.fzCd > 0) S.fzCd = Math.max(0, S.fzCd - dt);
    if (S.fzFall > 0) S.fzFall = Math.max(0, S.fzFall - dt);
    if (S.fzC !== hc) { if (S.fzC >= 0) S.fzFall = FURY.fall; S.fzC = hc; S.fzR = 0; S.fzGr = 0; S.fzM = -1; } // through a ring
    let shut = !!(egg && fz.shut);
    if (egg && fz.gap) {
      const ring = this.rings[fz.ri], g = fz.gap, d = this.furyGapD(S, ring, g.a, g.len);
      const same = S.fzGr === fz.ri + 1 && Math.abs(wrap(S.fzGa - g.a)) < 1e-6, closing = same ? (S.fzD - d) / dt : 1e9;
      const ringSame = S.fzGr === fz.ri + 1;
      S.fzGr = fz.ri + 1; S.fzGa = g.a; S.fzD = d;
      const hand = !ring.motor && !ring.follower && Math.abs(ring.omega) > 0.02; // (the player's own hand on it: a motor's or a gear's turn is no one's doing, as in sim.js's turn rule)
      // the NEAREST way through, whichever it is (a fast turn swaps which gap it heads for, so that one alone cannot tell):
      // is the player's turn bringing a way through to its head faster than it crawls? (a jump is a swap: not a gain)
      const dm = Math.min(...[...ring.gaps.filter((x) => this.snakeGap(x)), ...this.venomHoles(ring)].map((x) => this.furyGapD(S, ring, x.a, x.len)));
      const rim = Math.abs(ring.omega) * ring.r, gain = ringSame && S.fzM >= 0 && Math.abs(S.fzM - dm) < (rim + S.speed) * dt * 1.5 ? (S.fzM - dm) / dt : 0;
      S.fzM = dm;
      shut = !fz.thru && ((hand && rim > S.speed && gain < S.speed) || (closing < FURY.closing * S.speed && (hand || !!this.menaceTurned(fz.ri, FURY.turned)))); // spun faster than it can crawl and no way through brought to it, or its gap turned away now (however slowly) or by a brisk turn lately
      if (d < FURY.near && !S.fzR) { S.fzR = fz.ri + 1; S.fzA = g.a; S.fzL = g.len; } // about to enter it: armed
    } else { S.fzGr = 0; S.fzM = -1; }
    if (S.fzR) { // the gap it was about to enter: turned away by the player?
      const ri = S.fzR - 1, ring = this.rings[ri], hole = this.venomHoles(ring).find((h) => Math.abs(wrap(h.a - S.fzA)) < 0.05);
      const live = ring.gaps.some((g) => Math.abs(wrap(g.a - S.fzA)) < 1e-6) || hole;
      const d = live ? this.furyGapD(S, ring, S.fzA, S.fzL) : 0;
      if (!live || !egg || fz.same) S.fzR = 0;
      else if (d > FURY.near + FURY.away) {
        S.fzR = 0;
        if ((!ring.motor && !ring.follower && Math.abs(ring.omega) > 0.02) || this.menaceTurned(ri, 0.6)) { // snatched away by the player's turn
          if (hole && S.fzHR === ri + 1 && Math.abs(wrap(S.fzHA - S.fzA)) < 0.1) { S.fz = Math.max(S.fz, FURY.again); S.fzCd = 0; } // its own hole
          else if (!(S.fzCd > 0)) S.fz = Math.min(1, S.fz + FURY.jump);
        }
      }
    }
    if (shut && !(S.fzCd > 0) && !(S.drowsy > 0)) S.fz = Math.min(1, S.fz + dt / this.furyPat(S));
    else if (!shut && S.fz > 0 && (!egg || fz.same || S.fzFall > 0)) S.fz = Math.max(0, S.fz - dt / FURY.fall);
    if (S.fz >= 1 && shut && this.t >= FURY.start && this.state === 'play' && !(S.vsK >= 0)) this.furyFire(S, egg, fz);
  },
  // m of wall from its head to the mouth of the opening at ring-local angle a (len m wide) on ring
  furyGapD(S, ring, a, len) { return Math.max(0, Math.abs(wrap(ring.body.getAngle() + a - S.a)) * ring.r - len / 2); },

  // fury is full and it is still shut out: pick the spot, ask for a token, rear up
  furyFire(S, egg, fz) {
    if (fz.shut && this.furyBrawl(S, fz)) return; // the Villain Brawl: at the thorns themselves (sim.js furyBrawl)
    const ring = this.rings[fz.ri], ra = ring.body.getAngle(), p = egg.body.getPosition();
    const dir = Math.sign(wrap(Math.atan2(p.y, p.x) - S.a)) || 1, step = FURY.ahead / ring.r;
    const la = [1, 0, -1, 2, -2].map((k) => wrap(S.a + dir * k * step - ra)).find((a) => this.plainWall(ring, a));
    if (la === undefined) return; // no plain wall by its head here: it keeps pacing, still furious
    if (!this.menaceMay('s' + S.id, 'fury')) return; // no token, or the breather: it waits, still furious
    S.vsK = 0; S.vsR = fz.ri; S.vsA = la; S.vsF = this.furyRear(); S.mood = null; S.strike = 0;
    this.emit('snakeRear', { id: S.id, fury: 1 });
  },
  // the glob has landed (sim.js venomOn)
  furyLand(S) {
    this.menaceDone('s' + S.id, 'fury', false);
    S.fz = 0; S.fzCd = FURY.cd; S.vsF = 0; S.fzN = (S.fzN || 0) + 1;
    S.fzHR = S.vsR + 1; S.fzHA = S.vsA;
  },
  // its rear-up was cut short (a hit, a power, a clash set S.vsK = -1): the token goes back, it is still furious
  furyOff(S) {
    if (this.menaceHolds('s' + S.id)) this.menaceDone('s' + S.id, 'fury', false);
    S.vsF = 0; S.vsC = 0;
  },
};
