// A closed-loop player that uses the game's own planner search (window.__egg.search) to pick each move from the live
// game, and makes the move with real pointer events on the game's canvas (a finger that grabs a ring and drags it).
const TAU = Math.PI * 2;
export function makePlayer(H, opts = {}) {
  const W = H.W, E = W.__egg, canvas = W.document.getElementById('game');
  const ptr = { x: -1, y: -1, down: false };
  const track = []; // per frame: [x, y, down]
  const evlog = []; // every touch event, exact, with the frame it was sent before: replay.mjs plays these back
  const ev = (type, x, y) => { evlog.push([H.frame, type, x, y]); const e = new W.PointerEvent(type, { clientX: x, clientY: y, pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }); canvas.dispatchEvent(e); };
  const scr = (x, y) => { const G = E.G, P = G.play; return { x: P.x + P.w / 2 + (x - G.cam.x) * G.cam.k, y: P.y + P.h / 2 - (y - G.cam.y) * G.cam.k }; };
  const onFrame = opts.onFrame || (async () => {});
  async function frame() { await H.step(); track.push([Math.round(ptr.x * 10) / 10, Math.round(ptr.y * 10) / 10, ptr.down ? 1 : 0]); await onFrame(); }
  async function wait(sec) { const n = Math.round(sec * H.FPS); for (let i = 0; i < n; i++) await frame(); }
  async function tapAt(x, y, hold = 4) { ptr.x = x; ptr.y = y; ptr.down = true; ev('pointerdown', x, y); for (let i = 0; i < hold; i++) await frame(); ev('pointerup', x, y); ptr.down = false; await frame(); }
  async function pressButton(id) { const b = E.ui.buttons.find((q) => q.id === id); if (!b) return false; await tapAt(b.x + b.w / 2, b.y + b.h / 2, 5); return true; }
  // glide the (lifted) finger toward a point so it does not teleport
  async function glide(x, y, sec = 0.22) { if (ptr.x < 0) { ptr.x = x; ptr.y = y; return; } const n = Math.max(1, Math.round(sec * H.FPS)), x0 = ptr.x, y0 = ptr.y; for (let i = 1; i <= n; i++) { const u = i / n, s = u * u * (3 - 2 * u); ptr.x = x0 + (x - x0) * s; ptr.y = y0 + (y - y0) * s; await frame(); } }

  function choose(sim, bad = false) {
    const Sim = sim.constructor, S = sim.fullState(), acts = E.search.actions(sim), v0 = E.search.value(sim);
    const scored = [];
    for (const a of acts) {
      const c = Sim.fromState(sim.level, S, sim.opts);
      E.search.act(c, a);
      if (a.ring >= 0 && Math.abs(c.rings[a.ring].body.getAngle() - S.rings[a.ring].a) < 0.02) continue;
      scored.push({ a, v: E.search.value(c), S2: c.state === 'play' ? c.fullState() : null });
    }
    scored.sort((x, y) => y.v - x.v);
    if (bad) { const m = scored.filter((s) => s.a.ring >= 0); return m.length ? m[m.length - 1] : scored[scored.length - 1]; }
    if (scored.length && (opts.depth2 || scored[0].v <= v0 + 5)) { // nothing helps at once: two moves ahead from the best few
      const moves = [...scored.filter((s) => s.a.ring >= 0).slice(0, 5), ...scored.filter((s) => s.a.tap), scored.find((s) => s.a.ring < 0 && !s.a.tap)].filter(Boolean);
      for (const s of moves) {
        if (!s.S2) continue; let best = -Infinity;
        const c0 = Sim.fromState(sim.level, s.S2, sim.opts);
        for (const a2 of E.search.actions(c0)) { const c = Sim.fromState(sim.level, s.S2, sim.opts); E.search.act(c, a2); best = Math.max(best, E.search.value(c)); }
        s.v2 = best;
      }
      const m2 = moves.filter((s) => s.v2 != null).sort((x, y) => y.v2 - x.v2);
      if (m2.length && m2[0].v2 > scored[0].v + 5) return m2[0];
      if (opts.depth2 && m2.length && scored[0].v2 != null && m2[0].v2 > scored[0].v2 + 400) return m2[0]; // the best first move leads somewhere worse
    }
    return scored[0];
  }

  // pick where the finger lands on ring `ring` for a turn of `sweep` radians of finger travel
  function grabPoint(sim, ring, sweep) {
    const G = E.G, u = E.ui.u || 1, P = G.play;
    const R = (ring.r != null ? ring.r : ring.radius);
    let best = null;
    for (let k = 0; k < 72; k++) {
      const mid = -TAU * k / 72; // world angle of the middle of the finger's arc
      const a0 = mid - sweep / 2, a1 = mid + sweep / 2;
      let ok = true, cost = 0;
      for (const a of [a0, mid, a1]) { const p = scr(R * Math.cos(a), R * Math.sin(a)); if (p.x < 26 || p.x > P.x + P.w - 26 || p.y < P.y + 120 * u || p.y > P.y + P.h - 96 * u) ok = false; }
      if (!ok) continue;
      const p0 = scr(R * Math.cos(a0), R * Math.sin(a0));
      if (E.ui.hit(p0.x, p0.y)) continue;
      const w0 = { x: R * Math.cos(a0), y: R * Math.sin(a0) };
      const hitRing = sim.ringAt(Math.hypot(w0.x, w0.y), Math.atan2(w0.y, w0.x));
      if (hitRing !== ring) continue;
      if (sim.chickAt && sim.chickAt(w0.x, w0.y, 34 * u / G.cam.k)) continue;
      // prefer the lower right of the vault, away from the eggs' own spot
      const pm = scr(R * Math.cos(mid), R * Math.sin(mid));
      cost = Math.hypot(pm.x - (P.x + P.w * 0.68), pm.y - (P.y + P.h * 0.62));
      if (!best || cost < best.cost) best = { a0, cost };
    }
    return best;
  }

  async function turn(sim, a) {
    const ring = sim.rings[a.ring];
    const R = (ring.r != null ? ring.r : ring.radius);
    const GAIN = opts.gain || 1.6; // estimate; the loop below closes on the ring's own angle
    let gp = grabPoint(sim, ring, Math.min(Math.abs(a.delta) / GAIN, 2.2) * Math.sign(a.delta));
    if (!gp) gp = grabPoint(sim, ring, 0.2 * Math.sign(a.delta));
    if (!gp) { // ring not reachable on screen right now: wait a bit
      await wait(0.3); return false;
    }
    let phi = gp.a0;
    const p0 = scr(R * Math.cos(phi), R * Math.sin(phi));
    await glide(p0.x, p0.y, 0.2);
    ptr.down = true; ev('pointerdown', ptr.x, ptr.y);
    await frame();
    if (!ring.held) { ev('pointerup', ptr.x, ptr.y); ptr.down = false; await wait(0.2); return false; }
    const goal = ring.body.getAngle() + a.delta;
    const cap = Math.abs(a.delta) / sim.maxOmega(ring) + 1.5; let t = 0;
    while (t < cap && sim.state === 'play' && E.G.screen === 'play' && ring.held) {
      const ang = ring.body.getAngle();
      if (Math.abs(goal - ang) < 0.012) break;
      const want = ang + Math.max(-0.6, Math.min(0.6, goal - ang));
      let need = want - ring.target; // how much more the target has to move
      // find the finger step that makes the game add `need`: measure the game's own gain by trying
      const before = ring.target;
      const stepPhi = Math.max(-0.12, Math.min(0.12, need / (turn.gain || GAIN)));
      phi += stepPhi;
      const c = scr(0, 0), rr = Math.hypot(p0.x - c.x, p0.y - c.y);
      ptr.x = c.x + rr * Math.cos(phi); ptr.y = c.y - rr * Math.sin(phi);
      ev('pointermove', ptr.x, ptr.y);
      const got = ring.target - before;
      if (Math.abs(stepPhi) > 0.01 && Math.abs(got) > 1e-4) turn.gain = Math.max(0.5, Math.min(4, got / stepPhi));
      await frame(); t += 1 / H.FPS;
    }
    await wait(0.08);
    ev('pointerup', ptr.x, ptr.y); ptr.down = false;
    return true;
  }

  async function settle(sim, max = 2.5) {
    let s = 0;
    while (s < max && sim.state === 'play' && E.G.screen === 'play') { await frame(); s += 1 / H.FPS; if (s > 0.4 && sim.aliveEggs().every((e) => e.body.getLinearVelocity().length() < 0.25)) break; }
  }

  // play the level on screen until it ends; opts.badMoves: indexes of moves to play badly (fail bait)
  async function play(cfg = {}) {
    const log = []; let n = 0, lastProgress = H.t;
    while (E.G.screen === 'play' && E.G.sim && E.G.sim.state === 'play' && n < (cfg.maxMoves || 90) && H.t < (cfg.until || 1e9)) {
      const sim = E.G.sim;
      const pick = choose(sim, cfg.badMoves && cfg.badMoves.includes(n));
      if (!pick) { await wait(0.4); n++; continue; }
      const a = pick.a; log.push({ t: +H.t.toFixed(2), a, v: Math.round(pick.v) });
      if (a.tap) { const e = sim.eggs.find((q) => q.id === a.tap); const p = e.body.getPosition(), s = scr(p.x, p.y); await glide(s.x, s.y, 0.2); await tapAt(s.x, s.y, 3); await settle(sim, 1.5); }
      else if (a.ring >= 0) { const ok = await turn(sim, a); if (ok) await settle(sim, cfg.settle || 2.5); }
      else await wait(a.wait);
      if (cfg.think) await wait(cfg.think);
      n++;
    }
    return log;
  }
  return { frame, wait, tapAt, pressButton, play, track, evlog, ptr, scr, choose };
}
