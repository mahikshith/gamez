// 2026-12-12 DRAFT (mykee 18:34: "a beam of laser or beam of lava ... from the left hand side ... goes from the top to
// bottom, and if the user does not move the rings faster ... it would completely obliterate everything in its path,
// including the rings ... it just goes off, and it moves again slowly towards the bottom"): THE SWEEPER. An emitter
// rides down the vault's left (or right) wall. It warns (a thin aiming line, the emitter charging), fires a beam right
// across the vault while sliding slowly down, then goes dark and slides on. While it fires, every egg in its band
// breaks and every ring wall it crosses is burned away (sg.melt, healing as a venom hole does). Passed the bottom, it
// rests and starts again from the top. kind: 'lava' | 'laser'. A level opts in with L.beam = { kind, side, warn, fire,
// rest, slide, every }.
const DEF = { kind: 'lava', side: -1, warn: 1.0, fire: 1.2, rest: 1.3, slide: 0.32, every: 3.0, half: 0.2, burn: 0.3, hole: 3.2, below: 0.3 };
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const beamMethods = {
  beamInit(spec) {
    const B = { ...DEF, ...(spec || {}) };
    this.beam = { ...B, top: this.outerR + 0.35, bot: -this.outerR - 0.1, y: 0, aim: 0, ph: 'wait', t: B.every, n: 0, mirror: 0, daze: 0 };
  },
  // mykee 19:51: the eggs fall DOWN and out, so the beam has no business up top. Each shot it glides along its rail to just
  // above the highest egg still in the vault (now and then right onto the eggs' own line), warns, fires and drags down
  // after them: the eggs have to keep falling ahead of it, and the walls between can shield them.
  beamAim() {
    const B = this.beam; let hi = -Infinity, lo = Infinity;
    for (const e of this.eggs) { if (!e.alive || e.saved) continue; const y = e.body.getPosition().y; if (y > -this.outerR && y < this.outerR) { hi = Math.max(hi, y); lo = Math.min(lo, y); } }
    if (hi === -Infinity) return null;
    const r = this.rand();
    // mykee 19:56: it may show up under them too. From below it holds still and pulses (a floor the eggs must drop past
    // between shots); from above it drags down after them.
    if (B.below && r < B.below && lo > -this.outerR + 1.2) { B.dir = 0; return Math.max(-this.outerR + 0.3, lo - 0.7 - this.rand() * 0.6); }
    B.dir = 1; const off = r > 0.8 ? 0 : 0.35 + this.rand() * 0.8;
    return Math.min(this.outerR - 0.2, hi + off);
  },
  // the Mirror Shield power-up: a silver plate drops on the beam's side of the vault; the next shot bounces straight back
  // into the emitter, which sputters and sits out a long while
  beamMirror() { const B = this.beam; if (!B || B.mirror) return false; B.mirror = 1; this.emit('beamMirror', {}); return true; },
  beamStep(dt) {
    const B = this.beam; if (!B) return;
    B.t -= dt;
    if (B.ph === 'wait') { const d = B.aim - B.y, v = 3.2 * dt; B.y += Math.abs(d) < v ? d : Math.sign(d) * v; }
    if (B.ph === 'fire' || B.ph === 'rest') B.y = Math.max(B.bot, B.y - B.slide * (B.dir ?? 1) * dt * (B.ph === 'fire' ? 0.6 : 1));
    if (B.ph === 'wait' && B.t < 0.7 && !B.aimed) { const a = this.beamAim(); if (a == null) B.t = 0.7; else { B.aim = a; B.aimed = 1; } }
    if (B.t <= 0) {
      if (B.ph === 'wait') { if (Math.abs(B.aim - B.y) > 0.05) B.t = 0.05; else { B.ph = 'warn'; B.t = B.warn; B.aimed = 0; B.dazed = 0; this.emit('beamWarn', { y: B.y }); } }
      else if (B.ph === 'warn') { B.ph = 'fire'; B.t = B.fire; B.n++; this.emit('beamFire', { y: B.y, kind: B.kind }); }
      else if (B.ph === 'fire') { B.hk = null; B.ph = 'rest'; B.t = B.rest; this.emit('beamOff', { y: B.y }); if (B.mirror) { B.mirror = 0; B.daze = B.every * 3; B.dazed = 1; this.emit('beamDaze', {}); } }
      else if (B.ph === 'rest') { B.ph = 'wait'; B.t = B.every + B.daze; B.daze = 0; }
    }
    if (B.ph !== 'fire') { B.stopX = null; return; }
    // mykee 20:03: nothing shields an egg from it. The beam cuts straight through every ring wall it crosses: each cut
    // is a glowing slot as tall as the beam that heals a few seconds later (and, while open, a new way down for an egg).
    // The only escape is to be out of its line when it fires; the Mirror Shield is the one thing that stops a shot.
    const sd = B.side, Y = B.y, h = B.half;
    if (B.mirror) { B.stopX = sd * (this.outerR + 0.17); return; }
    B.stopX = -sd * (this.outerR + 0.9);
    for (const ring of this.rings) {
      if (Math.abs(Y) >= ring.r) continue;
      const x = Math.sqrt(ring.r * ring.r - Y * Y), A0 = ring.body.getAngle(), band = (h + 0.1) / ring.r;
      for (const sx of [-x, x]) {
        const la = wrapA(Math.atan2(Y, sx) - A0); let cut = false;
        for (const g of ring.segs) if (g.alive && Math.abs(wrapA((g.a0 + g.a1) / 2 - la)) < band + (g.a1 - g.a0) / 2) { if (!(g.melt > 0)) cut = true; g.melt = Math.max(g.melt || 0, B.hole); g.vh = 0; }
        if (cut) this.emit('beamBurn', { x: sx, y: Y, ring: ring.i, kind: B.kind });
      }
    }
    for (const e of this.eggs) {
      if (!e.alive || e.saved) continue;
      const p = e.body.getPosition();
      if (Math.abs(p.y - Y) < h + 0.12) { this.emit('beamHit', { x: p.x, y: p.y, kind: B.kind }); this.breakEgg(e, 'beam'); }
    }
  },
};
