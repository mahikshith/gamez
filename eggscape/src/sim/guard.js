// GUARD THE NEST (0.8.21, level.rule 'guard': a first playable version, not on the map). mykee 2026-12-02 17:44:
// "a simple tower defense ... whatever the chicks that the user have, they could place at the right time, and villains
// could march ... or villains could snatch away eggs from us".
// The eggs stay in the middle. Snakes come in waves from outside (level.snake = [{ delay, speed, size }, ...]) and
// cross a ring only through an open gap, so the rings are the walls and a turn shuts a snake out. The player's chicks
// are the towers: guardPlace(kind, ch) puts one at the foot of channel ch; it fires its own power by itself when a
// snake's head comes into its reach, then rests GUARD.rest seconds. A snake that is hit GUARD.hp times gives up and
// flees. All snakes gone and enough eggs left: the level is won, and every egg still there counts as saved.
// Deterministic (no Math.random); its fields are NOT yet in the snapshot, so a guard level has no rewind.
import { Vec2 } from 'planck';
import { GLOW_R } from './chicks.js';

export const GUARD = { hp: 3, rest: 3.5, reach: { glow: GLOW_R * 0.95, dash: 3, bulk: 1.3, peck: 3.2, swoop: 0, pick: 0 }, max: 4 };

export const guardMethods = {
  guardOn() { return this.level.rule === 'guard'; },

  // a chick tower at the foot of channel ch (0 = the middle). false if the channel does not exist or the squad is full.
  guardPlace(kind, ch) {
    if (!this.guardOn() || this.state !== 'play') return false;
    const n = this.rings.length; if (!(ch >= 0 && ch < n)) return false;
    if (this.eggs.filter((e) => e.tower && e.alive).length >= GUARD.max) return false;
    const r0 = ch > 0 ? this.rings[ch - 1].r : 0, mid = (r0 + this.rings[ch].r) / 2;
    const egg = this.addEgg(0.001 * (this.eggs.length % 3 - 1), -mid, 0, {});
    egg.tint = kind; egg.tower = 1; egg.rest = 0;
    this.hatch(egg, false);
    this.emit('guardPlace', { egg, kind, ch, x: 0, y: -mid });
    return egg;
  },

  // a chick's hit on a snake (chicks.js stunSnake calls it): the snake loses heart, and at none it gives up
  guardHit(S) {
    if (!this.guardOn() || S.quit) return;
    S.hp = (S.hp ?? Math.max(1, Math.round(GUARD.hp * (S.size || 1)) - (S.brain === 'sneak' ? 1 : 0))) - 1; // (a sneak loses heart sooner)
    if (S.hp <= 0) { S.quit = 1; this.guardOut = (this.guardOut || 0) + 1; const h = S.pts[0]; if (h) this.emit('guardOut', { x: h.x, y: h.y, id: S.id }); }
  },

  guardStep(dt) {
    if (!this.guardOn() || this.state !== 'play') return;
    for (const e of this.eggs) {
      if (!e.tower || !e.alive || e.saved) continue;
      if (e.powU && !(e.powK > 0)) { e.rest = (e.rest || 0) + dt; if (e.rest >= GUARD.rest) { e.powU = 0; e.rest = 0; } } // rested: ready again
      if (!this.canTap(e)) continue;
      const R = GUARD.reach[e.chickKind] || 0; if (!R) continue;
      const p = e.body.getPosition();
      for (const S of this.snakes) {
        if (S.gone || S.quit || !S.inside || !S.pts.length || S.daze > 0) continue;
        const h = S.pts[0];
        if (Math.hypot(h.x - p.x, h.y - p.y) > R) continue;
        if (e.chickKind === 'dash') { // it shoots along its own channel: only at a snake in that channel, and it turns to face it first
          const hr = Math.hypot(h.x, h.y), pr = Math.hypot(p.x, p.y);
          if (Math.abs(hr - pr) > 0.6) continue;
          const cross = p.x * h.y - p.y * h.x; // > 0: the snake is counter-clockwise of the chick
          e.face = (cross > 0 ? 1 : -1) * (-Math.sin(Math.atan2(p.y, p.x)) >= 0 ? 1 : -1) || 1;
        }
        this.tapChick(e.id); break;
      }
    }
    // the eggs to guard: too few left is a loss; every snake gone is the win
    const keep = this.eggs.filter((e) => e.alive && !e.saved && !e.tower);
    if (keep.length + this.savedLog.length < (this.level.target || 1)) { this.state = 'failing'; this.endTimer = 1.1; return; }
    if (this.snakes.length && this.snakes.every((S) => S.gone)) {
      for (const e of this.eggs) if (e.alive && !e.saved) this.saveEgg(e);
      this.state = 'winning'; this.endTimer = 0.9;
    }
  },
};
