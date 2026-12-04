// GUARD THE NEST, what the player sees (0.8.23; the rules: sim/guard.js; his towers on their rings: render/rogue.js
// drawTower). Kids do not read, so every rule has a picture and no number:
//   hearts  over each raider's head, small; one pops (a flash, a burst of bits) as it is lost. None left: it flees.
//   waves   three small marks where the clock would be in the HUD (the waves are the clock): the one in play lit,
//           the ones beaten filled, the ones to come dark. A new wave's mark lights with a pop.
//   eggs    the HUD's egg tray holds the five he guards; one goes dark (with a little shake) as it is lost.
// World space is metres, y up (hearts); the HUD's are screen pixels.
import { clamp, ss, back, hash } from './castkit.js';

const TAU = Math.PI * 2;
// a heart, its middle at (0, 0), r its half width, y down
function heart(ctx, r) {
  ctx.beginPath(); ctx.moveTo(0, r * 0.95);
  ctx.bezierCurveTo(-r * 0.35, r * 0.62, -r * 1.05, r * 0.2, -r * 1.0, -r * 0.28);
  ctx.bezierCurveTo(-r * 0.95, -r * 0.82, -r * 0.28, -r * 0.95, 0, -r * 0.45);
  ctx.bezierCurveTo(r * 0.28, -r * 0.95, r * 0.95, -r * 0.82, r * 1.0, -r * 0.28);
  ctx.bezierCurveTo(r * 1.05, r * 0.2, r * 0.35, r * 0.62, 0, r * 0.95);
  ctx.closePath();
}
function heartArt(ctx, r, white) {
  heart(ctx, r); ctx.fillStyle = white > 0.5 ? '#fff4f0' : '#ff4a5c'; ctx.fill();
  ctx.save(); heart(ctx, r); ctx.clip(); ctx.fillStyle = white > 0.5 ? '#ffd2cc' : '#c41f3a'; ctx.beginPath(); ctx.ellipse(r * 0.35, r * 0.55, r * 1.1, r * 0.75, -0.4, 0, TAU); ctx.fill(); ctx.restore();
  heart(ctx, r); ctx.lineWidth = r * 0.22; ctx.lineJoin = 'round'; ctx.strokeStyle = '#5a0d18'; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.ellipse(-r * 0.48, -r * 0.35, r * 0.22, r * 0.14, -0.6, 0, TAU); ctx.fill();
}
const HM = { sim: null, m: {} }; // what the picture remembers per raider (drawing only): hp as last seen, its pops, when it came into view
// the hearts over every raider's head (world space, after the snakes and the towers: never under a body)
export function drawRaiderHearts(ctx, sim, k, t, calm) {
  if (!sim.gd) return;
  if (HM.sim !== sim) { HM.sim = sim; HM.m = {}; }
  for (const S of sim.snakes || []) {
    const hp = Math.max(0, Math.round(S.hp || 0)), n = Math.max(hp, S.hp0 || hp);
    let M = HM.m[S.id];
    if (!M || t < M.t - 0.5) M = HM.m[S.id] = { hp, pops: [], seen: -1, t };
    if (hp < M.hp) for (let i = hp; i < M.hp; i++) M.pops.push({ i, t0: t }); else if (hp > M.hp) M.pops = []; // (more than it had: the level was rewound)
    M.hp = hp; M.t = t;
    if (S.gone || !S.pts || S.pts.length < 2) continue;
    if (M.seen < 0) M.seen = t;
    M.pops = M.pops.filter((p) => t - p.t0 < 0.6);
    if (!hp && !M.pops.length) continue;
    const fade = S.flee > 0.4 ? clamp(1 - (S.flee - 0.4) / 0.45, 0, 1) : 1; if (fade <= 0.01) continue; // (gone with its body)
    const h = S.pts[0], r = Math.max(0.1, 6.5 / k), gap = r * 2.35, per = n > 4 ? Math.ceil(n / 2) : n, rows = Math.ceil(n / per);
    const inK = calm ? 1 : back(clamp((t - M.seen) / 0.35, 0, 1)), bob = calm ? 0 : Math.sin(t * 3 + S.id) * r * 0.15;
    const y0 = h.y + 0.4 * Math.pow(S.size || 1, 0.6) + r * 1.3 + bob; // (clear of its head and crest)
    ctx.save(); ctx.globalAlpha *= fade;
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / per), col = i - row * per, inRow = Math.min(per, n - row * per), x = h.x + (col - (inRow - 1) / 2) * gap, y = y0 + (rows - 1 - row) * gap * 0.92;
      const P = M.pops.find((p) => p.i === i);
      if (i >= hp && !P) continue; // (lost: gone)
      ctx.save(); ctx.translate(x, y); ctx.scale(1, -1);
      if (P) { // the pop: it swells white, then bursts into bits
        const u = (t - P.t0) / 0.6;
        if (u < 0.3) { const q = u / 0.3; ctx.scale(1 + 0.6 * ss(0, 1, q), 1 + 0.6 * ss(0, 1, q)); heartArt(ctx, r, q); }
        else { const q = (u - 0.3) / 0.7; ctx.globalAlpha *= 1 - q; for (let j = 0; j < 6; j++) { const a = (j / 6) * TAU + hash(S.id * 7 + i + j) * 0.6, d = r * (0.8 + 2.2 * ss(0, 1, q)); ctx.beginPath(); ctx.arc(Math.cos(a) * d, Math.sin(a) * d + q * q * r * 2, r * 0.32 * (1 - q * 0.6), 0, TAU); ctx.fillStyle = j % 2 ? '#ff4a5c' : '#ffd2cc'; ctx.fill(); } }
      } else { ctx.scale(inK, inK); heartArt(ctx, r, 0); }
      ctx.restore();
    }
    ctx.restore();
  }
}
// the HUD's three wave marks: x, y the first mark's middle, r its size, step to the next. w the wave in play, done its
// raiders all gone (counting down to the next), lit the time the current mark lit (its pop)
export function drawWaveMarks(ctx, x, y, r, step, n, w, done, t, calm, lit) {
  for (let i = 0; i < n; i++) {
    const X = x + i * step, cur = i === w && !done, past = i < w || (i === w && done);
    const pop = cur && !calm ? 1 + 0.35 * Math.max(0, 1 - (t - lit) / 0.45) * Math.sin(clamp((t - lit) / 0.45, 0, 1) * Math.PI) : 1, pulse = cur && !calm ? 1 + 0.06 * Math.sin(t * 5) : 1;
    ctx.save(); ctx.translate(X, y); ctx.scale(pop * pulse, pop * pulse);
    if (cur) { const g = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, r * 2); g.addColorStop(0, 'rgba(255,214,90,0.55)'); g.addColorStop(1, 'rgba(255,214,90,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r * 2, 0, TAU); ctx.fill(); }
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU);
    ctx.fillStyle = cur ? '#ffd23a' : past ? 'rgba(255,214,120,0.55)' : 'rgba(0,0,0,0.35)'; ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.28); ctx.strokeStyle = cur ? '#7a3c00' : past ? 'rgba(122,60,0,0.6)' : 'rgba(255,232,196,0.45)'; ctx.stroke();
    if (cur) { ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.ellipse(-r * 0.3, -r * 0.32, r * 0.3, r * 0.2, -0.6, 0, TAU); ctx.fill(); }
    ctx.restore();
  }
}
// the width the marks take (px): n marks of size r, step apart
export const waveMarksW = (n, r, step) => (n - 1) * step + 2 * r;
