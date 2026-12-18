// 2026-12-12 (mykee 18:34-20:25): THE BEAM. A lava or crystal-laser emitter rides a bar on the vault's left or right side
// (one or two of them, L.beam = spec | [spec, spec]). kind: 'lava' (Volcano), 'laser' (Crystal), 'leaf' (green, the
// forest worlds), 'eel' (an electric bolt, underwater, where the eggs float UP so it comes from below them), 'frost' (it
// freezes every ring it crosses solid for a while instead of cutting it). Each shot it glides along its bar to where the eggs are, warns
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
// hiK/loK (optional, x outerR): where the bar ends (co-op keeps it clear of the corners' buttons)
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
      return { ...B, id: i, top: B.hiK != null ? B.hiK * this.outerR - 0.15 : this.outerR - 0.2, bot: B.loK != null ? B.loK * this.outerR + 0.15 : -this.outerR - 0.1, y: 0, aim: 0, dir: 1, ph: 'wait', t: B.every * (0.5 + i * 0.5) + B.delay, n: 0, mirror: null, daze: 0, dazed: 0, cuts: [], stopX: null, refl: null };
    });
    this.beam = this.beams[0];
  },
  beamAim(B) {
    // "behind" the eggs is the way they came from: above them on land, below them underwater (they float up, sim.gy -1)
    const g = this.gy || 1; let back = -Infinity, front = Infinity;
    for (const e of this.eggs) { if (!e.alive || e.saved) continue; const y = e.body.getPosition().y * g; if (Math.abs(y) < this.outerR) { back = Math.max(back, y); front = Math.min(front, y); } }
    if (back === -Infinity) return null;
    const other = this.beams.find((o) => o !== B && o.ph !== 'wait');
    const r = this.rand();
    const ahead = front > -this.outerR + 1.2 && (other ? other.dir === 1 : B.below && r < B.below);
    if (ahead) { B.dir = 0; return g * Math.max(-this.outerR + 0.3, front - 0.7 - this.rand() * 0.6); }
    B.dir = 1; const off = r > 1 - (B.near ?? 0.2) ? 0 : 0.35 + this.rand() * 0.8; // (near: how often right onto the eggs' line; co-op 0)
    return g * Math.min(this.outerR - 0.2, back + off);
  },
  // 2026-12-13 ONE SHOT (co-op Pest Swap's laser chick): a beam that rides in, fires once and is gone (the list stays,
  // empty, so the camera keeps the bar's room)
  beamShot(sp) {
    if (!this.beams) this.beams = [];
    const B = { ...DEF, ...(sp || {}) };
    this.beams.push({ ...B, id: 90 + this.beams.length, top: B.hiK != null ? B.hiK * this.outerR - 0.15 : this.outerR - 0.2, bot: B.loK != null ? B.loK * this.outerR + 0.15 : -this.outerR - 0.1, y: 0, aim: 0, dir: 1, ph: 'wait', t: 0.69, n: 0, mirror: null, daze: 0, dazed: 0, cuts: [], stopX: null, refl: null, once: 1 });
    this.beam = this.beams[0];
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
    if (this.beams.some((B) => B.gone)) { this.beams = this.beams.filter((B) => !B.gone); this.beam = this.beams[0] || null; }
  },
  beamDt(dt) { return this.beamRage && this.beamRage.t > 0 ? dt * BEAM_RAGE.fast : dt; },
  beamStepOne(B, dt) {
    B.t -= dt;
    if (B.mirror) B.mirror.age += dt;
    for (const c of B.cuts) c.t -= dt;
    if (B.cuts.length && B.cuts[0].t <= 0) B.cuts = B.cuts.filter((c) => c.t > 0);
    if (B.ph === 'wait') { const d = B.aim - B.y, v = 3.2 * dt; B.y += Math.abs(d) < v ? d : Math.sign(d) * v; }
    if (B.ph === 'fire' || B.ph === 'rest') { const g = this.gy || 1; B.y = Math.max(B.bot, Math.min(-B.bot, B.y - g * B.slide * B.dir * dt * (B.ph === 'fire' ? 0.6 : 1))); } // (it drags after the eggs: down on land, up underwater)
    if (B.ph === 'wait' && B.t < 0.7 && !B.aimed) { const a = this.beamAim(B); if (a == null) B.t = 0.7; else { B.aim = a; B.aimed = 1; } }
    if (B.t <= 0) {
      if (B.ph === 'wait') { if (Math.abs(B.aim - B.y) > 0.05) B.t = 0.05; else { B.ph = 'warn'; B.t = B.warn; B.aimed = 0; B.dazed = 0; this.emit('beamWarn', { y: B.y, side: B.side, kind: B.kind }); } }
      else if (B.ph === 'warn') { if (B.mirror) B.mirror.age = Math.max(B.mirror.age, FLY); B.ph = 'fire'; B.t = B.fire; B.n++; this.emit('beamFire', { y: B.y, side: B.side, kind: B.kind, mirror: !!B.mirror, d: B.fire }); }
      else if (B.ph === 'fire') {
        B.ph = 'rest'; B.t = B.rest; this.emit('beamOff', { y: B.y, side: B.side });
        if (B.mirror) { if (!B.refl || !B.refl.foe) { B.daze = B.every * 3; B.dazed = 1; this.emit('beamDaze', { side: B.side }); } B.mirror = null; B.refl = null; }
      } else if (B.ph === 'rest') { if (B.once) { B.gone = 1; return; } B.ph = 'wait'; B.t = B.every + B.daze; B.daze = 0; }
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
        if (B.kind === 'frost') { // the frost beam cuts nothing: it freezes the ring it crosses solid (no turning) for a while
          if (!(ring.stun > 0.3)) { ring.stun = Math.max(ring.stun || 0, B.freeze || 2.2); B.cuts.push({ ring: ring.i, la, band, t: B.freeze || 2.2, max: B.freeze || 2.2 }); this.emit('beamFreeze', { x: sx, y: Y, ring: ring.i }); }
          continue;
        }
        for (const g of ring.segs) if (g.alive && Math.abs(wrapA((g.a0 + g.a1) / 2 - la)) < band + (g.a1 - g.a0) / 2) { if (!(g.melt > 0)) cut = true; g.melt = Math.max(g.melt || 0, B.hole); g.vh = 0; g.bh = B.hole; } // (bh: a beam's cut, drawn healing back: render/world.js)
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
