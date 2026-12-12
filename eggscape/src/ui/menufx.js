// Skin ambient effect for the menus (2026-11-16): the hen outfit that is worn gives every menu screen a living layer
// (snow, marshmallows, glitter, leaves, embers ...), named by the `fx` field of its row in data/skin-ui.js.
// Cheap on purpose (phones lagged): ONE pooled particle system (max 48 particles, no allocation per frame), every
// particle is a drawImage of a small cached sprite (no gradients or shadowBlur while drawing), nothing at all with
// Battery saver, and a few still particles with reduced motion (calm). back() runs behind the panels; front() runs
// after the whole screen is drawn and adds what must sit ON the UI: snow settling on button tops, a light sweep on gold.

import { PERF } from '../perf.js'; // 2026-11-19: off on Low graphics (was: off with Battery saver)
const TAU = Math.PI * 2, MAXP = 72;
const mk = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; };
const glow = (col, mid) => mk(48, 48, (g) => { const r = g.createRadialGradient(24, 24, 0, 24, 24, 24); r.addColorStop(0, col); r.addColorStop(mid || 0.35, col); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 48, 48); });
const star4 = (col, halo) => mk(48, 48, (g) => { // a four-point twinkle with a soft halo
  const r = g.createRadialGradient(24, 24, 0, 24, 24, 20); r.addColorStop(0, halo); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 48, 48);
  g.fillStyle = col; g.beginPath(); g.moveTo(24, 2); g.quadraticCurveTo(24, 24, 46, 24); g.quadraticCurveTo(24, 24, 24, 46); g.quadraticCurveTo(24, 24, 2, 24); g.quadraticCurveTo(24, 24, 24, 2); g.fill();
});
const flake = () => mk(48, 48, (g) => { // six arms with little branches
  g.translate(24, 24); g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineWidth = 4.5;
  for (let i = 0; i < 6; i++) { g.save(); g.rotate((i * TAU) / 6); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -20); g.moveTo(0, -12); g.lineTo(-6, -17); g.moveTo(0, -12); g.lineTo(6, -17); g.stroke(); g.restore(); }
});
const leaf = (a, b) => mk(48, 48, (g) => { g.translate(24, 24); g.rotate(-0.6); g.fillStyle = a; g.beginPath(); g.moveTo(-20, 0); g.quadraticCurveTo(0, -20, 20, 0); g.quadraticCurveTo(0, 20, -20, 0); g.fill(); g.strokeStyle = b; g.lineWidth = 2.5; g.beginPath(); g.moveTo(-20, 0); g.lineTo(16, 0); g.stroke(); });
const petal = (a, b) => mk(48, 48, (g) => { const r = g.createLinearGradient(8, 8, 40, 40); r.addColorStop(0, a); r.addColorStop(1, b); g.fillStyle = r; g.translate(24, 24); g.rotate(0.7); g.beginPath(); g.moveTo(-16, 0); g.quadraticCurveTo(-4, -18, 16, -2); g.quadraticCurveTo(4, 16, -16, 0); g.fill(); });
const marsh = () => mk(48, 48, (g) => { g.fillStyle = '#fff6ea'; g.strokeStyle = '#e6c8aa'; g.lineWidth = 3; g.beginPath(); g.roundRect ? g.roundRect(8, 10, 32, 28, 9) : g.rect(8, 10, 32, 28); g.fill(); g.stroke(); g.fillStyle = 'rgba(255,170,170,0.35)'; g.fillRect(12, 28, 24, 6); });
const coin = () => mk(48, 48, (g) => { g.fillStyle = '#ffd24a'; g.strokeStyle = '#b8801a'; g.lineWidth = 3; g.beginPath(); g.arc(24, 24, 18, 0, TAU); g.fill(); g.stroke(); g.strokeStyle = '#e8a82a'; g.lineWidth = 2.5; g.beginPath(); g.arc(24, 24, 11, 0, TAU); g.stroke(); });
const bubble = () => mk(48, 48, (g) => { g.fillStyle = 'rgba(200,240,255,0.18)'; g.strokeStyle = 'rgba(235,250,255,0.85)'; g.lineWidth = 2.5; g.beginPath(); g.arc(24, 24, 18, 0, TAU); g.fill(); g.stroke(); g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.arc(17, 16, 4, 0, TAU); g.fill(); });
const rain = () => mk(16, 48, (g) => { const r = g.createLinearGradient(0, 0, 0, 48); r.addColorStop(0, 'rgba(210,230,255,0)'); r.addColorStop(1, 'rgba(210,230,255,0.95)'); g.strokeStyle = r; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(8, 2); g.lineTo(8, 46); g.stroke(); });

// per effect: n particles; sprites; v = fall speed (u/s, negative rises); vx drift; sway amplitude; spin (rad/s); sz size range (u);
// a alpha range; tw = twinkle in place (life seconds); flip = coin-like squash; rot = fixed tilt (rain)
const FX = {
  snow: { n: 68, spr: () => [glow('#fff', 0.5), flake(), glow('#fff', 0.25), flake()], v: [26, 62], vx: [-4, 4], sway: 14, spin: 1.6, sz: [9, 16], a: [0.85, 1], top: 1, depth: 1 },
  marsh: { n: 18, spr: () => [marsh(), marsh(), glow('#fff', 0.15)], v: [-34, 30], vx: [-5, 5], sway: 10, spin: 0.9, sz: [16, 28], a: [0.75, 1], mix: 1 },
  glitter: { n: 26, spr: () => [star4('#fff6c0', 'rgba(255,215,90,0.55)'), star4('#fff', 'rgba(255,230,140,0.5)')], v: [-3, 3], vx: [-3, 3], sway: 0, spin: 0.3, sz: [12, 28], a: [0.7, 1], tw: [1.4, 3] },
  crystal: { n: 24, spr: () => [star4('#e8ccff', 'rgba(170,120,255,0.55)'), star4('#bff4ff', 'rgba(90,210,255,0.5)')], v: [-3, 3], vx: [-3, 3], sway: 0, spin: 0.3, sz: [12, 26], a: [0.7, 1], tw: [1.4, 3] },
  sparks: { n: 24, spr: () => [star4('#d8fff0', 'rgba(70,230,170,0.5)'), star4('#d0f0ff', 'rgba(80,190,255,0.5)')], v: [-14, -4], vx: [-4, 4], sway: 6, spin: 0.5, sz: [10, 22], a: [0.6, 1], tw: [1.6, 3.2] },
  leaves: { n: 24, spr: () => [leaf('#e8872a', '#9a4a10'), leaf('#c8402a', '#7a1e10'), leaf('#d8b02a', '#8a6a10'), leaf('#6aa83a', '#3a6a1a')], v: [22, 48], vx: [-10, 10], sway: 26, spin: 2.2, sz: [14, 26], a: [0.8, 1] },
  petals: { n: 26, spr: () => [petal('#fff0f4', '#ffb0c8'), petal('#ffffff', '#ffd0dc'), petal('#fff4c0', '#ffc860')], v: [20, 42], vx: [-8, 8], sway: 22, spin: 2, sz: [12, 22], a: [0.8, 1] },
  embers: { n: 30, spr: () => [glow('#ff9a2a', 0.2), glow('#ffd24a', 0.2), glow('#ff5a1a', 0.2)], v: [-70, -22], vx: [-6, 6], sway: 14, spin: 0, sz: [8, 18], a: [0.6, 1], fade: 1 },
  rain: { n: 40, spr: () => [rain()], v: [190, 300], vx: [-38, -38], sway: 0, spin: 0, sz: [9, 15], a: [0.3, 0.55], rot: 0.19, stretch: 2.2 },
  coins: { n: 14, spr: () => [coin()], v: [30, 58], vx: [-6, 6], sway: 14, spin: 0.8, sz: [14, 22], a: [0.85, 1], flip: 1 },
  bubbles: { n: 28, spr: () => [bubble()], v: [-60, -22], vx: [-4, 4], sway: 14, spin: 0, sz: [8, 26], a: [0.6, 0.95] },
  fireflies: { n: 22, spr: () => [glow('#e8ff6a', 0.2), glow('#ffe86a', 0.2)], v: [-6, 6], vx: [-8, 8], sway: 12, spin: 0, sz: [12, 24], a: [0.7, 1], tw: [2, 4.5] },
};

const P = []; // the pool, built once
for (let i = 0; i < MAXP; i++) P.push({ x: 0, y: 0, vx: 0, vy: 0, s: 1, r: 0, vr: 0, ph: 0, a: 1, spr: 0, age: 0, life: 1 });
const rnd = (a, b) => a + Math.random() * (b - a);
const S = { id: null, cfg: null, spr: null, n: 0, W: 0, H: 0, t: 0, ft: 0, calmed: null, pileT: 0, sweep: { t: -9, id: null, k: 0 }, ms: 0, frames: 0, sweepSpr: null };

function respawn(p, c, u, fresh) {
  const W = S.W, H = S.H, tw = !!c.tw;
  p.s = rnd(c.sz[0], c.sz[1]) * u; p.a = rnd(c.a[0], c.a[1]); p.spr = (Math.random() * S.spr.length) | 0;
  p.vy = rnd(c.v[0], c.v[1]) * u; p.vx = rnd(c.vx[0], c.vx[1]) * u; p.vr = (Math.random() - 0.5) * 2 * c.spin; p.ph = Math.random() * TAU; p.r = c.rot !== undefined ? c.rot : Math.random() * TAU;
  if (c.depth) { // two depth layers: far = tiny, slow, faint dots; near = bigger, faster, soft flakes; a few huge out-of-focus ones
    const q = Math.random();
    if (q < 0.5) { p.spr = 0; p.s = rnd(3.5, 5.5) * u; p.vy *= 0.5; p.a *= 0.5; p.vr = 0; }
    else if (q > 0.94) { p.spr = 2; p.s = rnd(26, 40) * u; p.vy *= 1.3; p.a = rnd(0.25, 0.4); p.vr = 0; }
    else if (p.spr === 0) p.spr = 2;
  }
  if (c.mix) { if (p.spr === 2) { p.vy = -Math.abs(p.vy); p.s *= 1.6; p.a *= 0.35; p.vr = 0; } else p.vy = Math.abs(p.vy); } // marshmallows sink, steam rises
  if (tw) { p.x = Math.random() * W; p.y = Math.random() * H; p.life = rnd(tw[0], tw[1]); p.age = fresh ? Math.random() * p.life : 0; return; }
  p.x = Math.random() * W; p.y = fresh ? Math.random() * H : p.vy >= 0 ? -p.s * 2 : H + p.s * 2; p.age = 0; p.life = 1;
}

function setup(id, cfgId, W, H, u, calm) {
  S.id = id; S.cfg = FX[cfgId]; S.spr = S.cfg.spr(); S.W = W; S.H = H; S.calmed = calm;
  S.n = Math.min(MAXP, calm ? 8 : Math.round(S.cfg.n * Math.min(1.3, (W * H) / (412 * 915 * 0.9)) )); // a bigger screen gets a few more
  if (calm) S.n = Math.min(S.n, 8);
  for (let i = 0; i < S.n; i++) respawn(P[i], S.cfg, u, true);
  CAPS.clear(); for (const f of LAND) f.on = 0;
}

function drawP(ctx, DPR, H, calm, k) { // k < 1: over a page's content (Settings): fainter, and no big out-of-focus flakes
  const c = S.cfg, spr = S.spr;
  for (let i = 0; i < S.n; i++) {
    const p = P[i];
    if (k < 1 && c.depth && p.spr === 2 && p.a < 0.45) continue;
    let a = p.a * k;
    if (c.tw) a *= calm ? 0.6 : Math.sin(Math.PI * p.age / p.life);
    else if (c.fade) a *= Math.max(0, Math.min(1, p.y / (H * 0.35))); // embers die out as they rise
    else if (c.top && !calm) a *= Math.min(1, (p.y + p.s) / (H * 0.08) + 0.0);
    if (a < 0.02) continue;
    const co = Math.cos(p.r), si = Math.sin(p.r), f = c.flip ? Math.cos(p.ph * 2.4) : 1, st = c.stretch || 1, d = p.s;
    ctx.globalAlpha = a;
    ctx.setTransform(DPR * co * f, DPR * si * f, -DPR * si, DPR * co, DPR * p.x, DPR * p.y);
    ctx.drawImage(spr[p.spr], -d / 2, -d / 2 * st, d, d * st);
  }
  ctx.globalAlpha = 1; ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}

// behind the panels. skin: ui.skin; t: seconds (game clock)
export function menuFxBack(ctx, skin, save, W, H, u, DPR, t, only) { // only: draw where they are, no step (a full page over the screen: the same snow on it)
  if (only) { if (S.id && skin && S.id === skin.fx && !PERF.low) drawP(ctx, DPR, H, !!save.calm, 0.75); return; }
  if (!skin || !skin.fx || !FX[skin.fx] || PERF.low) { S.id = null; return; }
  const t0 = performance.now(), calm = !!save.calm;
  if (S.id !== skin.fx || S.W !== W || S.H !== H || S.calmed !== calm) setup(skin.fx, skin.fx, W, H, u, calm);
  const dt = S.t ? Math.min(0.05, Math.max(0, t - S.t)) : 0.016; S.t = t;
  const c = S.cfg;
  // (0.8.10, mykee: "the screen is turning whitish"): the snow's frosty corners, a pale veil at half strength over the
  // whole screen and its buttons, are gone; the falling snow alone carries the look
  for (let i = 0; i < S.n; i++) {
    const p = P[i];
    if (calm) continue;
    p.ph += dt * 1.3;
    p.r += p.vr * dt; p.y += p.vy * dt;
    p.x += (p.vx + (c.sway ? Math.sin(p.ph) * c.sway * u : 0)) * dt;
    if (c.tw) { if ((p.age += dt) > p.life) respawn(p, c, u, false); }
    else if (p.y > H + p.s * 3 || p.y < -p.s * 3 || p.x < -p.s * 4 || p.x > W + p.s * 4) respawn(p, c, u, false);
  }
  drawP(ctx, DPR, H, calm, 1);
  S.ms += performance.now() - t0; S.frames++;
}


// 2026-12-09 (mykee: "a white solid arc on the menu bars ... is this snowy effect? fix it with proper animation"): the
// old piles were white humps that popped up on any tap box, rows and dividers included, with no snow to explain them.
// Now snow SETTLES: a flake falls in front of the screen onto the drawn top edge of a wide button (ui.button's cap) and
// joins a thin, soft layer that hugs that edge and tapers at the corners; a layer that is full stops taking flakes,
// rests, then melts away. Calm motion: a few still, thin layers.
const NB = 14, CAPMAX = 6.5; // bins across a button; the thickest a layer gets (u)
const LAND = []; for (let i = 0; i < 16; i++) LAND.push({ on: 0, id: null, k: 0, x: 0, y: 0, vy: 0, ph: 0, s: 1, a: 1 });
const CAPS = new Map(); // id -> { h: Float32Array(NB), last: t, full: 0 }
function capOf(id) { let c = CAPS.get(id); if (!c) { c = { h: new Float32Array(NB), last: 0, full: 0 }; CAPS.set(id, c); } return c; }
// 2026-12-10 (mykee on 0.8.28: the snow covered the BETA badge and other things "in many places"): snow never settles
// where something else stands over a button's top edge: a badge, a tag, a mark (its recorded box crosses the edge), or a
// box a screen asks to keep clear (snowKeep, e.g. the BETA tag, which records no box)
const KEEP = [];
export function snowKeep(x, y, w, h) { if (KEEP.length > 32) KEEP.shift(); KEEP.push({ x, y, w, h }); } // (cleared each frame the snow draws; bounded when it does not)
function keepOut(b, rects, u) {
  const cp = b.cap, out = [];
  for (const r of KEEP) if (r.x < cp.x + cp.w && r.x + r.w > cp.x && r.y < cp.y + 4 * u && r.y + r.h > cp.y - 14 * u) out.push(r);
  if (rects) for (const r of rects) if (r.w < cp.w * 0.8 && r.x < cp.x + cp.w && r.x + r.w > cp.x && r.y < cp.y - 2 * u && r.y + r.h > cp.y + 1 * u) out.push(r);
  return out;
}
function snowCaps(ctx, buttons, H, u, t, calm, rects) {
  const KO = new Map(); for (const b of buttons) if (b.cap) { const k = keepOut(b, rects, u); if (k.length) KO.set(b.id, k); } KEEP.length = 0;
  const clear = (b, x, pad) => { const k = KO.get(b.id); return !k || !k.some((r) => x > r.x - pad && x < r.x + r.w + pad); };
  const dt = S.ft ? Math.min(0.05, Math.max(0, t - S.ft)) : 0.016; S.ft = t;
  const ok = (b) => b.cap && b.cap.y > H * 0.08 && b.cap.y < H * 0.97;
  if (calm) { // a few still layers, no motion
    if (!CAPS.size) { let n = 0; for (const b of buttons) if (ok(b) && n++ < 3) { const c = capOf(b.id); for (let i = 0; i < NB; i++) c.h[i] = CAPMAX * 0.55 * (0.8 + 0.2 * Math.sin(i * 1.7 + n)); c.full = 1; c.last = 1e9; } }
  } else {
    if (t - S.pileT > 0.18) { // a new flake heads for a button: mostly one already gathering snow, so a layer builds up
      S.pileT = t;
      const free = LAND.find((f) => !f.on), live = buttons.filter(ok);
      if (free && live.length) {
        const gathering = live.filter((b) => { const c = CAPS.get(b.id); return c && !c.full && t - c.last < 3; });
        const pool = gathering.length && (Math.random() < 0.8 || gathering.length >= 2) ? gathering : live.filter((b) => { const c = CAPS.get(b.id); return !c || !c.full; });
        const b = pool[(Math.random() * pool.length) | 0];
        const k = 0.08 + Math.random() * 0.84;
        if (b && clear(b, b.cap.x + b.cap.w * k, 6 * u)) { const cp = b.cap; free.on = 1; free.id = b.id; free.k = k; free.x = cp.x + cp.w * k; free.y = cp.y - rnd(40, 110) * u; free.vy = rnd(38, 58) * u; free.ph = Math.random() * TAU; free.s = rnd(7, 11) * u; free.a = 0; capOf(b.id).last = t; }
      }
    }
    for (const f of LAND) { // the flakes on their way down, in front of everything
      if (!f.on) continue;
      const b = buttons.find((e) => e.id === f.id);
      if (!b || !b.cap) { f.on = 0; continue; }
      f.ph += dt * 2.2; f.y += f.vy * dt; f.a = Math.min(1, f.a + dt * 3);
      const cp = b.cap, x = cp.x + cp.w * f.k + Math.sin(f.ph) * 6 * u;
      if (f.y >= cp.y - capH(CAPS.get(f.id), f.k) * u) { // it lands: the layer grows under it, most at the spot, a little beside
        const c = capOf(f.id), i0 = f.k * (NB - 1);
        for (let i = 0; i < NB; i++) { const d = i - i0; c.h[i] = Math.min(CAPMAX, c.h[i] + 0.9 * Math.exp(-d * d / 4)); } (c.pop || (c.pop = new Float32Array(NB)))[Math.round(i0)] = t;
        c.last = t; let m = 0; for (let i = 0; i < NB; i++) m += c.h[i]; if (m / NB > CAPMAX * 0.62) { c.full = 1; c.fullT = t; }
        f.on = 0; continue;
      }
      if (S.spr) { ctx.globalAlpha = f.a; ctx.drawImage(S.spr[1], x - f.s / 2, f.y - f.s / 2, f.s, f.s); ctx.globalAlpha = 1; }
    }
    for (const [id, c] of CAPS) { // a full layer rests ~5 s, then melts; one nobody adds to for 4 s melts too
      if ((c.full && t - c.fullT > 5) || (!c.full && t - c.last > 4)) { let m = 0; const k = Math.exp(-dt / 1.6); for (let i = 0; i < NB; i++) { c.h[i] *= k; m += c.h[i]; } if (m < 0.2) CAPS.delete(id); }
    }
  }
  // 2026-12-10 (mykee: "right now it looks like a simple white line on the buttons ... proper snowy bubbly effect"): the
  // layer is drawn as soft round lumps of snow sitting on the edge (each bin a lump, its size its depth), lit from above,
  // with a pale blue shade under them on the button and a glint on the biggest; a lump that just took a flake pops a little
  for (const b of buttons) {
    const c = b.cap && CAPS.get(b.id); if (!c) continue;
    const cp = b.cap, x0 = cp.x + cp.rad * 0.5, x1 = cp.x + cp.w - cp.rad * 0.5, span = x1 - x0, y = cp.y + 0.6 * u;
    const hAt = (f) => { const k = f * (NB - 1), i = Math.min(NB - 2, Math.floor(k)), w = k - i; return c.h[i] * (1 - w) + c.h[i + 1] * w; }; // (the layer's depth along the edge, smooth)
    const popAt = (f) => { if (!c.pop) return 0; const i = Math.round(f * (NB - 1)); return c.pop[i] ? Math.max(0, 1 - (t - c.pop[i]) / 0.35) : 0; };
    const L = [], d = 4 * u, n = Math.max(2, Math.round(span / d));
    for (let j = 0; j <= n; j++) { const f = j / n, tp = Math.pow(Math.sin(Math.PI * (0.04 + 0.92 * f)), 0.5), h = hAt(f) * tp; if (h < 0.45 || !clear(b, x0 + span * f, 5 * u)) continue; const r = (1.6 + h * 0.8) * u * (1 + 0.16 * Math.sin(popAt(f) * Math.PI)) * (0.9 + 0.2 * ((Math.sin(j * 2.3) + 1) / 2)); L.push({ x: x0 + span * f, r }); }
    if (!L.length) continue;
    // its shade on the button, just under the snow
    ctx.save(); ctx.fillStyle = 'rgba(70,110,170,0.22)'; ctx.beginPath(); for (const q of L) { ctx.moveTo(q.x + q.r * 1.05, y + q.r * 0.25); ctx.ellipse(q.x, y + q.r * 0.25, q.r * 1.05, q.r * 0.55, 0, 0, TAU); } ctx.fill();
    // the lumps: one shape, lit from above
    const top = y - Math.max(...L.map((q) => q.r)) * 1.3, g = ctx.createLinearGradient(0, top, 0, y + 2 * u); g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, '#f4f9ff'); g.addColorStop(1, '#d3e4f6');
    ctx.beginPath(); for (const q of L) { ctx.moveTo(q.x + q.r, y - q.r * 0.3); ctx.arc(q.x, y - q.r * 0.3, q.r, 0, TAU); }
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(140,175,215,0.5)'; ctx.lineWidth = 0.7 * u; ctx.stroke();
    ctx.fillStyle = g; ctx.beginPath(); for (const q of L) { ctx.moveTo(q.x + q.r * 0.9, y - q.r * 0.3); ctx.arc(q.x, y - q.r * 0.3, q.r * 0.9, 0, TAU); } ctx.fill(); // (covers the inner outlines: one soft heap)
    ctx.fillStyle = 'rgba(255,255,255,0.95)'; for (let j = 1; j < L.length; j += 5) { const q = L[j]; if (q.r < 3.2 * u) continue; ctx.beginPath(); ctx.ellipse(q.x - q.r * 0.3, y - q.r * 0.85, q.r * 0.28, q.r * 0.17, -0.4, 0, TAU); ctx.fill(); } // glints
    ctx.restore();
  }
  for (const id of CAPS.keys()) if (!buttons.some((e) => e.id === id)) CAPS.delete(id); // another screen: its snow goes with it
}
const capH = (c, k) => { if (!c) return 0; const i = Math.max(0, Math.min(NB - 1, Math.round(k * (NB - 1)))); return c.h[i]; };

// after the whole screen: snow settling on button tops, a light sweep over gold buttons
export function menuFxFront(ctx, skin, save, buttons, H, u, t, rects) {
  if (!skin || !skin.fx || PERF.low || S.id !== skin.fx) { KEEP.length = 0; return; }
  const t0 = performance.now(), calm = !!save.calm;
  const usable = (b) => b.w > 60 * u && b.h > 26 * u && b.y > H * 0.1 && b.y + b.h < H * 0.98;
  if (skin.fx === 'snow') snowCaps(ctx, buttons, H, u, t, calm, rects); else KEEP.length = 0;
  if (skin.fx === 'glitter' && !calm) {
    const sw = S.sweep;
    if (t - sw.t > 3.2 && buttons.length) { const b = buttons[(Math.random() * buttons.length) | 0]; if (b && usable(b)) { sw.t = t; sw.id = b.id; } }
    const k = (t - sw.t) / 0.7, b = k >= 0 && k < 1 ? buttons.find((e) => e.id === sw.id) : null;
    if (b) { // a pale slanted band, clipped to the button
      if (!S.sweepSpr) S.sweepSpr = mk(64, 8, (g) => { const r = g.createLinearGradient(0, 0, 64, 0); r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(0.5, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 8); });
      ctx.save(); ctx.beginPath(); ctx.rect(b.x, b.y, b.w, b.h); ctx.clip();
      const bw = b.h * 1.1, bx = b.x - bw + (b.w + 2 * bw) * k;
      ctx.transform(1, 0, -0.5, 1, 0, 0); // skew
      ctx.drawImage(S.sweepSpr, bx + b.y * 0.5, b.y, bw, b.h);
      ctx.restore();
    }
  }
  S.ms += performance.now() - t0;
}
export const menuFxStats = () => { const r = { ms: S.frames ? S.ms / S.frames : 0, frames: S.frames, n: S.n, caps: [...CAPS].map(([id, c]) => [id, +(c.h.reduce((a, b) => a + b, 0) / NB).toFixed(2), c.full]), land: LAND.filter((f) => f.on).length }; S.ms = 0; S.frames = 0; return r; };
