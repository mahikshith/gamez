// PUZZLE RULES (0.8.21, first playable versions). mykee 2026-12-02 17:12: "build a 5 level, completely new kind of
// puzzle ... levels that I haven't seen before ... reuse all the assets that we have". A campaign level may carry
// `rule`, one twist on the game's premise, with every villain, chick, power and weather still at work:
//   'freeze' FREEZE FRAME: time moves only while a hand turns a ring (or a chick's power is going off). Let go and the
//            vault, the thorns, the falling eggs and the clock all stand still, but the villains keep coming (2026-12-11,
//            mykee: "don't freeze those villains ... that's when things will be more tempting"): sim.frz, sim.js step.
//   'dark'   LIGHTS OUT: a night vault. The glow chick is the lantern; every other egg, and the nest, glimmers a little.
//            The glow chick's tap (its FLASH) lights the whole vault for a moment.
// (Mama Catch, a finger dragging the nest, was dropped on 2026-12-04 on mykee's word: "it's not good enough".)
// (Chick Squad and Villain Brawl need no rule: they are level data.) No DOM here; main.js asks and draws.
export const ruleOf = (sim) => (sim && sim.level && sim.level.rule) || '';

const st = (G) => G.pz || (G.pz = { coast: 0, k: 0, flash: 0, wasPow: false });
export function puzzleReset(G) { G.pz = null; }

// FREEZE FRAME: may the world step this frame? (dt: real seconds)
export function puzzleLive(sim, G, dt) {
  if (ruleOf(sim) !== 'freeze') return true;
  if (sim.state !== 'play') return true; // 2026-12-11 (mykee: all eggs home and the level never ended): a decided level runs on to its card
  const S = st(G);
  let live = false;
  for (const r of sim.rings) if (r.held && Math.abs(r.target - r.body.getAngle()) > 0.012) { live = true; break; }
  if (!live) for (const e of sim.eggs) if (e.powK > 0 || e.hatchT > 0) { live = true; break; } // a chick's power plays out
  if (live) S.coast = 0.14; else S.coast = Math.max(0, S.coast - dt);
  return live || S.coast > 0;
}

// per frame, for the art: k eases to 1 while time stands still; the flash clock of Lights Out
export function puzzleTick(sim, G, dt, live) {
  const R = ruleOf(sim); if (!R) return;
  const S = st(G);
  if (R === 'freeze') S.k += ((live ? 0 : 1) - S.k) * Math.min(1, dt * (live ? 14 : 6));
  if (R === 'dark') {
    const pow = sim.eggs.some((e) => e.chickKind === 'glow' && e.powK > 0);
    if (pow && !S.wasPow) S.flash = 3.4;
    S.wasPow = pow; S.flash = Math.max(0, S.flash - dt);
  }
}

let dk = null;
// drawn in screen space over the world and under the HUD. toScr(x, y) -> { x, y } in the canvas' own units; mk: px per metre
export function drawPuzzle(ctx, W, H, sim, G, t, toScr, mk, o = {}) {
  const R = ruleOf(sim); if (!R) return;
  const S = st(G);
  if (R === 'freeze' && S.k > 0.01) {
    const k = S.k;
    ctx.save();
    if (!o.low) { ctx.globalCompositeOperation = 'saturation'; ctx.globalAlpha = 0.72 * k; ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'source-over'; }
    ctx.globalAlpha = 1; ctx.fillStyle = `rgba(80,130,225,${0.16 * k})`; ctx.fillRect(0, 0, W, H);
    // frost creeps in from the edges: four straight bands, not a ring
    const band = Math.min(W, H) * 0.16 * k;
    for (const [x0, y0, x1, y1, bx, by, bw, bh] of [[0, 0, 0, band, 0, 0, W, band], [0, H, 0, H - band, 0, H - band, W, band], [0, 0, band, 0, 0, 0, band, H], [W, 0, W - band, 0, W - band, 0, band, H]]) {
      const g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, `rgba(215,238,255,${0.34 * k})`); g.addColorStop(1, 'rgba(215,238,255,0)');
      ctx.fillStyle = g; ctx.fillRect(bx, by, bw, bh);
    }
    ctx.restore();
  }
  if (R === 'dark') {
    const on = S.flash > 0 ? Math.min(1, S.flash / 0.9) : 0; // 1 = the flash holds the lights on
    const a = 0.94 * (1 - on);
    if (a > 0.01) {
      const q = 0.5, w = Math.ceil(W * q), h = Math.ceil(H * q);
      if (!dk || dk.width !== w || dk.height !== h) { dk = document.createElement('canvas'); dk.width = w; dk.height = h; }
      const g = dk.getContext('2d');
      g.globalCompositeOperation = 'source-over'; g.fillStyle = '#060a1e'; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'destination-out';
      const hole = (x, y, r, s) => { const p = toScr(x, y), rr = r * mk * q; const gr = g.createRadialGradient(p.x * q, p.y * q, 0, p.x * q, p.y * q, rr); gr.addColorStop(0, `rgba(0,0,0,${s})`); gr.addColorStop(0.55, `rgba(0,0,0,${s * 0.8})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(p.x * q - rr, p.y * q - rr, rr * 2, rr * 2); };
      const fl = o.calm ? 1 : 1 + 0.05 * Math.sin(t * 7.3) + 0.03 * Math.sin(t * 13.1); // the lantern flickers
      for (const e of sim.eggs) {
        if (e.saved || e.dead || !e.body) continue;
        const p = e.body.getPosition();
        if (e.chickKind === 'glow') hole(p.x, p.y, 2.5 * fl, 1); else hole(p.x, p.y, 0.62, 0.6);
      }
      if (sim.nest) { const n = sim.nest.getPosition(); hole(n.x, n.y + 0.3, 1.5, 0.75); }
      ctx.save(); ctx.globalAlpha = a; ctx.imageSmoothingEnabled = true; ctx.drawImage(dk, 0, 0, W, H); ctx.restore();
      // the lantern's warm light
      for (const e of sim.eggs) if (e.chickKind === 'glow' && !e.saved && !e.dead && e.body) {
        const p = e.body.getPosition(), c = toScr(p.x, p.y), rr = 2.5 * mk * fl, gr = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, rr);
        gr.addColorStop(0, `rgba(255,214,110,${0.2 * (1 - on)})`); gr.addColorStop(1, 'rgba(255,214,110,0)');
        ctx.fillStyle = gr; ctx.fillRect(c.x - rr, c.y - rr, rr * 2, rr * 2);
      }
    }
  }
}
