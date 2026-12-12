// 2026-12-12 (mykee 18:34-20:25): THE BEAM. A lava or crystal-laser emitter rides a bar on the vault's left or right side
// (one or two of them, L.beam = spec | [spec, spec]). Each shot it glides along its bar to where the eggs are, warns
// (an aiming line, the emitter charging), then fires right across the vault:
//  - the eggs only ever FALL (mykee 19:51), so a shot never wastes itself up top: it comes just over the highest egg
//    still in the vault, now and then right onto the eggs' own line, or (19:56) under them as a still, pulsing floor
//    the eggs have to drop past between shots. From above it drags down after them while it fires.
//  - nothing shields an egg (20:03): every ring wall it crosses is cut (a slot as tall as the beam that glows and heals
//    a few seconds later; while open it is also a new way down), every egg in its band breaks, every villain in its band
//    is singed (the laser cannon's own hit, sim/powers2.js p2LaserFoes).
//  - the Mirror Shield (20:20): tapped, it flies out to the next beam to fire and parks in front of it. The shot hits the
//    mirror and bounces off into the nearest villain (20:25: "deflect the laser and point it towards the villain"), or
//    back into its own emitter when there is none, which then sputters and sits out a long while.
// Two beams take turns; when both are about, one comes from above and the other from below (a squeeze).
const DEF = { kind: 'lava', side: -1, warn: 0.9, fire: 1.4, rest: 0.5, slide: 0.32, every: 2.6, half: 0.2, hole: 3.2, below: 0.3, delay: 0 };
const FLY = 0.7; // s: the mirror's flight from the button to its beam
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const segDist = (px, py, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1, u = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)); return Math.hypot(px - ax - u * dx, py - ay - u * dy); };
export const BEAM_BAR = 0.7;
// mykee 20:34: a villain the beam hits comes back FURIOUS, on every difficulty: after its flinch (the laser cannon's own
// stun or flee, p2LaserFoes) creature time runs RAGE.fast for RAGE.t s, and the ones it hit glow red
export const BEAM_RAGE = { t: 9, fast: 1.6 }; // m beyond outerR: the bar the emitter rides, clear of the outer ring

export const beamMethods = {
  beamInit(spec) {
    const list = Array.isArray(spec) ? spec : [spec];
    this.beams = list.map((sp, i) => {
      const B = { ...DEF, ...(sp || {}) };
      return { ...B, id: i, top: this.outerR - 0.2, bot: -this.outerR - 0.1, y: 0, aim: 0, dir: 1, ph: 'wait', t: B.every * (0.5 + i * 0.5) + B.delay, n: 0, mirror: null, daze: 0, dazed: 0, cuts: [], stopX: null, refl: null };
    });
    this.beam = this.beams[0];
  },
  beamAim(B) {
    let hi = -Infinity, lo = Infinity;
    for (const e of this.eggs) { if (!e.alive || e.saved) continue; const y = e.body.getPosition().y; if (y > -this.outerR && y < this.outerR) { hi = Math.max(hi, y); lo = Math.min(lo, y); } }
    if (hi === -Infinity) return null;
    const other = this.beams.find((o) => o !== B && o.ph !== 'wait');
    const r = this.rand();
    const under = lo > -this.outerR + 1.2 && (other ? other.dir === 1 : B.below && r < B.below);
    if (under) { B.dir = 0; return Math.max(-this.outerR + 0.3, lo - 0.7 - this.rand() * 0.6); }
    B.dir = 1; const off = r > 0.8 ? 0 : 0.35 + this.rand() * 0.8;
    return Math.min(this.outerR - 0.2, hi + off);
  },
  // the Mirror Shield: to the beam that fires next (one already firing is too late)
  beamMirror() {
    if (!this.beams) return false;
    let best = null, bt = Infinity;
    for (const B of this.beams) {
      if (B.mirror || B.ph === 'fire' || B.dazed) continue;
      const left = B.ph === 'warn' ? B.t : B.ph === 'wait' ? B.t + B.warn : B.t + B.every + B.warn;
      if (left < bt) { bt = left; best = B; }
    }
    if (!best) return false;
    best.mirror = { age: 0 }; this.emit('beamMirror', { side: best.side, id: best.id }); return true;
  },
  beamStep(dt) {
    const Rg = this.beamRage;
    if (Rg && Rg.t > 0 && (Rg.t -= dt) <= 0) { Rg.t = 0; Rg.keys = {}; this.emit('beamCalm', {}); }
    for (const B of this.beams) this.beamStepOne(B, dt);
  },
  beamDt(dt) { return this.beamRage && this.beamRage.t > 0 ? dt * BEAM_RAGE.fast : dt; },
  beamStepOne(B, dt) {
    B.t -= dt;
    if (B.mirror) B.mirror.age += dt;
    for (const c of B.cuts) c.t -= dt;
    if (B.cuts.length && B.cuts[0].t <= 0) B.cuts = B.cuts.filter((c) => c.t > 0);
    if (B.ph === 'wait') { const d = B.aim - B.y, v = 3.2 * dt; B.y += Math.abs(d) < v ? d : Math.sign(d) * v; }
    if (B.ph === 'fire' || B.ph === 'rest') B.y = Math.max(B.bot, B.y - B.slide * B.dir * dt * (B.ph === 'fire' ? 0.6 : 1));
    if (B.ph === 'wait' && B.t < 0.7 && !B.aimed) { const a = this.beamAim(B); if (a == null) B.t = 0.7; else { B.aim = a; B.aimed = 1; } }
    if (B.t <= 0) {
      if (B.ph === 'wait') { if (Math.abs(B.aim - B.y) > 0.05) B.t = 0.05; else { B.ph = 'warn'; B.t = B.warn; B.aimed = 0; B.dazed = 0; this.emit('beamWarn', { y: B.y, side: B.side, kind: B.kind }); } }
      else if (B.ph === 'warn') { if (B.mirror) B.mirror.age = Math.max(B.mirror.age, FLY); B.ph = 'fire'; B.t = B.fire; B.n++; this.emit('beamFire', { y: B.y, side: B.side, kind: B.kind, mirror: !!B.mirror, d: B.fire }); }
      else if (B.ph === 'fire') {
        B.ph = 'rest'; B.t = B.rest; this.emit('beamOff', { y: B.y, side: B.side });
        if (B.mirror) { if (!B.refl || !B.refl.foe) { B.daze = B.every * 3; B.dazed = 1; this.emit('beamDaze', { side: B.side }); } B.mirror = null; B.refl = null; }
      } else if (B.ph === 'rest') { B.ph = 'wait'; B.t = B.every + B.daze; B.daze = 0; }
    }
    if (B.ph !== 'fire') { B.stopX = null; return; }
    const sd = B.side, Y = B.y, h = B.half, ex = sd * (this.outerR + BEAM_BAR);
    const singe = (test) => {
      if (!this.p2 || !this.stkTargets) return;
      const lz = this.p2.lz || {}, hit = this.stkTargets().filter((V) => !(lz[V.key] > 0) && test(V.x, V.y, 0.35));
      this.p2LaserFoes(test);
      if (!hit.length) return;
      const Rg = this.beamRage || (this.beamRage = { t: 0, keys: {} });
      Rg.t = BEAM_RAGE.t; for (const V of hit) Rg.keys[V.key] = 1;
      this.emit('beamRage', { x: hit[0].x, y: hit[0].y, n: hit.length });
    };
    if (B.mirror && B.mirror.age >= FLY) { // into the mirror, and off it
      const mx = sd * (this.outerR + 0.3);
      B.stopX = mx;
      if (!B.refl) {
        let foe = null, fd = Infinity;
        if (this.stkTargets) for (const V of this.stkTargets()) { const d = Math.hypot(V.x - mx, V.y - Y); if (d < fd && Math.hypot(V.x, V.y) < this.outerR + 2) { fd = d; foe = V; } }
        B.refl = foe ? { x: foe.x, y: foe.y, foe: foe.key } : { x: ex, y: Y, foe: null };
        this.emit('beamBounce', { x: mx, y: Y, side: sd, foe: !!foe, kind: B.kind });
      }
      const R = B.refl;
      if (R.foe) singe((x, y, r) => segDist(x, y, mx, Y, R.x, R.y) < r + h);
      return;
    }
    B.stopX = -sd * (this.outerR + BEAM_BAR + 0.3);
    for (const ring of this.rings) {
      if (Math.abs(Y) >= ring.r) continue;
      const x = Math.sqrt(ring.r * ring.r - Y * Y), A0 = ring.body.getAngle(), band = (h + 0.1) / ring.r;
      for (const sx of [-x, x]) {
        const la = wrapA(Math.atan2(Y, sx) - A0); let cut = false;
        for (const g of ring.segs) if (g.alive && Math.abs(wrapA((g.a0 + g.a1) / 2 - la)) < band + (g.a1 - g.a0) / 2) { if (!(g.melt > 0)) cut = true; g.melt = Math.max(g.melt || 0, B.hole); g.vh = 0; }
        if (cut) { B.cuts.push({ ring: ring.i, la, band, t: B.hole, max: B.hole }); this.emit('beamBurn', { x: sx, y: Y, ring: ring.i, kind: B.kind }); }
      }
    }
    for (const e of this.eggs) {
      if (!e.alive || e.saved) continue;
      const p = e.body.getPosition();
      if (Math.abs(p.y - Y) < h + 0.12) { this.emit('beamHit', { x: p.x, y: p.y, kind: B.kind }); this.breakEgg(e, 'beam'); }
    }
    singe((x, y, r) => Math.abs(y - Y) < r + h);
  },
};
