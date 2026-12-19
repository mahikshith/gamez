// Draws the playfield in world space: ctx is pre-transformed (meters, y up).
import { stamp, stampStats } from './stamp.js';
import { freeCanvas } from './cvfree.js';
import { EGG_H, EGG_W, RING_TH, TAU, eggPoint, rng } from '../sim/geom.js';
import { drawHatchChick } from './strike.js'; // 2026-12-18 the Flame chick on the strike chicks' rig
import { isSpriteCalm } from './sprites.js';
import { drawEagle, drawEagleShadow, drawBarrier, drawVenom } from './v3art.js';
import { statusClock, statusDraw, boltStroke } from './status.js';
import { drawEggPower, drawOrb, eggFireBack, fireGrow } from './powers.js';
import { EAGLE_LEN } from '../sim/sim.js';
import { P2 } from '../sim/powers2.js'; // v3.4: shrink ray size
import { drawLavaRock, drawMeltHole, drawIcicle, drawEggKind, drawThornCurtain, drawGrate, drawOneWayMark } from './v3art.js';
import { drawSkinPreview } from '../ui/store.js';
import { ringPt, ringSpd, ringNormal, ringReach } from '../sim/shapes.js'; // v3.3 M10 vault shapes
import { LIGHT, WALL, mix, lighten, darken, rgbOf, drawRingBody, drawRingBurn, drawPads, ringLine, ringBand } from './ringart.js';
import { drawHoney, drawShutters, drawShuttersShaped } from './boardart.js';
import { moverPose, drawGroove, drawMoverFx, bitKind } from './movethorn.js'; // 0.8.18 the moving thorn: one of these thorns, sliding in a groove

let skin = 'classic';
export function setSkin(id) { skin = id || 'classic'; }

const EGG_PATH = (() => {
  const pts = [];
  for (let i = 0; i < 40; i++) pts.push(eggPoint((i / 40) * TAU));
  return pts;
})();

function eggPath(ctx, s = 1) {
  ctx.beginPath();
  for (let i = 0; i < EGG_PATH.length; i++) {
    const p = EGG_PATH[i];
    if (i) ctx.lineTo(p.x * s, p.y * s);
    else ctx.moveTo(p.x * s, p.y * s);
  }
  ctx.closePath();
}

function annulus(ctx, ri, ro, a0, a1) {
  ctx.beginPath();
  ctx.arc(0, 0, ro, a0, a1);
  ctx.arc(0, 0, ri, a1, a0, true);
  ctx.closePath();
}

// Contiguous alive arcs of a ring.
function liveArcs(ring) {
  const arcs = [];
  let cur = null;
  for (const s of ring.segs) {
    if (!s.alive || s.melt > 0) { cur = null; continue; } // v3: a lava-melted hole draws as a gap
    if (cur && Math.abs(cur[1] - s.a0) < 1e-4) cur[1] = s.a1;
    else { cur = [s.a0, s.a1]; arcs.push(cur); }
  }
  // merge wrap-around
  if (arcs.length > 1) {
    const f = arcs[0], l = arcs[arcs.length - 1];
    if (Math.abs(l[1] - TAU - f[0]) < 1e-4 || Math.abs(l[1] - (f[0] + TAU)) < 1e-4) { f[0] = l[0] - TAU; arcs.pop(); }
  }
  return arcs;
}

const MAT_STYLE = {
  wood: { seam: 0.55, grain: true },
  stone: { seam: 0.42, blocks: true },
  ice: { alpha: 0.78, shine: true },
  mushroom: { dots: true, mat: 'mushroom' },
  glass: { alpha: 0.55, shine: true },
  metal: { rivets: true, shine: true },
  coral: { bumps: true },
  vine: { leaves: true },
  cloud: { puffs: true },
  obsidian: { veins: true },
  bone: { seam: 0.3 },
  gold: { shine: true, rivets: true },
};

const DEFAULT_RING = { base: '#b27a45', light: '#d9a46a', dark: '#5a3a20' };
const MAT_COLORS = {
  ice: { base: '#a8dcf5', light: '#eaf8ff', dark: '#3f7fa8' },
  mushroom: { base: '#d8423a', light: '#ff8a78', dark: '#6e1c18' },
  glass: { base: '#9fe6e8', light: '#ffffff', dark: '#3b8f9c' },
  metal: { base: '#8e9aa8', light: '#d7dfe8', dark: '#3c4552' },
  cloud: { base: '#eef3fb', light: '#ffffff', dark: '#8fa0bf' },
  obsidian: { base: '#4a3f55', light: '#8d7aa0', dark: '#140f19' },
  gold: { base: '#e2ac2f', light: '#ffe58a', dark: '#7a5208' },
  stone: { base: '#a39a8c', light: '#d1c8b8', dark: '#5a5248' },
  vine: { base: '#4f8a3a', light: '#86c25e', dark: '#21401a' },
  coral: { base: '#ef7f6b', light: '#ffb7a3', dark: '#8e3a35' },
  bone: { base: '#e6dcc4', light: '#fffaf0', dark: '#8c826c' },
};

// What a ring is drawn as. The Mushroom Glade's vaults are plain wood to the sim (level data), but the world's own
// material is mushroom cap: draw them as that. Physics still reads ring.mat.
export function ringLook(ring, theme) {
  return theme?.id === 'mushroom' && (ring.mat || 'wood') === 'wood' ? 'mushroom' : ring.mat;
}
export function ringColors(ring, theme) {
  const mat = ringLook(ring, theme);
  const own = theme?.material === mat && theme?.palette?.ring;
  return own || MAT_COLORS[mat] || theme?.palette?.ring || DEFAULT_RING;
}

// A soft dark plate behind the vault: lifts the rings off busy backdrops (lava streams, crystals, rain) without hiding
// the world. Light skies get a faint cool tint, dark worlds a deeper well.
let plateKey = '', plateG = null;
export function drawVaultBack(ctx, sim, theme) {
  const outer = sim.rings[sim.rings.length - 1];
  if (!outer) return;
  const R = (outer.prof ? ringReach(outer) : outer.r) + RING_TH / 2 + 0.34, P = theme?.palette || {};
  const key = (theme?.id || '') + '|' + R.toFixed(2);
  if (key !== plateKey) {
    const sky = (luma(P.skyTop) + luma(P.skyBottom)) / 2, a = sky > 0.3 ? 0.2 : sky > 0.12 ? 0.36 : 0.5;
    const tint = mix(P.skyTop || '#102030', '#05040c', sky > 0.3 ? 0.72 : 0.8);
    const [r, g, b] = rgbOf(tint);
    plateG = ctx.createRadialGradient(0, 0, 0, 0, 0, R + 0.7);
    plateG.addColorStop(0, `rgba(${r},${g},${b},${a * 0.8})`);
    plateG.addColorStop(R / (R + 0.7) - 0.02, `rgba(${r},${g},${b},${a})`);
    plateG.addColorStop(R / (R + 0.7), `rgba(${r},${g},${b},${a * 0.62})`);
    plateG.addColorStop(1, `rgba(${r},${g},${b},0)`);
    plateKey = key; PLATE_COL[key] = `rgba(${r},${g},${b},${a * 0.85})`;
  }
  if (outer.prof && outer.prof.kind !== 'spiral' && outer.body) { // 2026-12-14 (mykee on 0.8.34, level 21: "why are u showing a circular shadow silhouette"): a square or hex vault's plate follows its outer ring's shape, turning with it, not a disc reaching out to where its corners sweep
    const a0 = outer.body.getAngle(), sh = (off) => { ctx.beginPath(); for (let i = 0; i <= 72; i++) { const a = (i / 72) * TAU, [x, y] = ringPt(outer, a, outer.r + off), c = Math.cos(a0), s = Math.sin(a0); if (i) ctx.lineTo(x * c - y * s, x * s + y * c); else ctx.moveTo(x * c - y * s, x * s + y * c); } ctx.closePath(); };
    ctx.fillStyle = PLATE_COL[key]; sh(RING_TH / 2 + 0.3); ctx.fill();
    ctx.save(); ctx.globalAlpha *= 0.45; sh(RING_TH / 2 + 0.52); ctx.fill(); ctx.restore();
    return;
  }
  ctx.fillStyle = plateG;
  ctx.beginPath();
  ctx.arc(0, 0, R + 0.7, 0, TAU);
  ctx.fill();
}
const PLATE_COL = {};

export function drawRing(ctx, ring, theme, k, t, opts = {}) {
  const look = ringLook(ring, theme), st = MAT_STYLE[look] || MAT_STYLE.wood;
  const col = ringColors(ring, theme);
  const r = ring.r, ri = r - RING_TH / 2, ro = r + RING_TH / 2;
  const px = 1 / k;
  // slab: drop shadow, side wall, cached top face, outline, bevel light (render/ringart.js)
  const arcs = drawRingBody(ctx, ring, col, st, k, opts.water);
  ctx.save();
  ctx.rotate(ring.body.getAngle());
  // glass damage
  if (ring.M.hp && !ring.prof) {
    ctx.lineCap = 'round';
    for (const s of ring.segs) {
      if (!s.alive || s.hp >= ring.M.hp) continue;
      const a = (s.a0 + s.a1) / 2;
      const dmg = ring.M.hp - s.hp;
      for (const [lw, c] of [[0.03, 'rgba(20,40,60,0.55)'], [0.012, '#ffffff']]) {
        ctx.strokeStyle = c;
        ctx.lineWidth = lw;
        ctx.beginPath();
        for (let j = 0; j < dmg + 1; j++) {
          const aa = a + (j - dmg / 2) * 0.04;
          ctx.moveTo(ri * Math.cos(aa), ri * Math.sin(aa));
          ctx.lineTo((r + 0.02) * Math.cos(aa + 0.03), (r + 0.02) * Math.sin(aa + 0.03));
          ctx.lineTo(ro * Math.cos(aa - 0.01), ro * Math.sin(aa - 0.01));
        }
        ctx.stroke();
      }
    }
  }
  drawRingBurn(ctx, ring);
  drawPads(ctx, ring, theme, px, t, opts.eggs || [], opts.simT || 0);
  if (!ring.prof) {
    drawHoney(ctx, ring, px, t, opts.stuck);
    drawShutters(ctx, ring, col, px, look);
  } else drawShuttersShaped(ctx, ring, px); // 2026-12-09: shaped rings show their doors too (co-op Lockdown shuts every gap)
  drawThorns(ctx, ring, theme, px, t, opts);
  // grab highlight (screen-constant width, not a glow)
  // 2026-11-15: gold with a dark core line, never white: thorns are white (bone) or red, and a white rim read as thorns
  if (opts.held || opts.hover) {
    ctx.lineCap = 'butt';
    ctx.setLineDash(opts.held ? [] : [8 * px, 6 * px]);
    const pass = opts.held ? [[9 * px, 'rgba(255,190,40,0.22)'], [4.5 * px, 'rgba(60,30,0,0.55)'], [2.6 * px, '#ffc83a']] : [[3.5 * px, 'rgba(60,30,0,0.45)'], [2 * px, 'rgba(255,200,58,0.85)']];
    for (const [lw, c] of pass) {
      ctx.strokeStyle = c; ctx.lineWidth = lw;
      for (const [a0, a1] of arcs) {
        ringLine(ctx, ring, ro + 5 * px, a0, a1);
        ctx.stroke();
        ringLine(ctx, ring, ri - 5 * px, a0, a1);
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);
  }
  ctx.restore();
  if (ring.stun > 0) drawStun(ctx, ring, t, px);
}

const BRASS = '#d39a34', BRASS_DK = '#6b4410', BRASS_LT = '#ffe08a';

// The idler cog between two geared rings, at the top of the channel between them: brass, meshing with
// both rings' teeth, spinning as they turn.
export function drawGearCog(ctx, inner, outer, t) {
  const rc = (outer.r - inner.r - RING_TH - 0.04) / 2;
  if (rc < 0.08) return;
  const R = (inner.r + outer.r) / 2, a = Math.PI / 2 + 0.35;
  ctx.save();
  ctx.translate(R * Math.cos(a), R * Math.sin(a));
  const spin = (-inner.body.getAngle() * (inner.r + RING_TH / 2)) / rc;
  const n = 12;
  const teeth = () => {
    ctx.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const rr = i % 2 ? rc * 0.8 : rc;
      const b = (i / (n * 2)) * TAU;
      ctx.lineTo(rr * Math.cos(b - 0.1), rr * Math.sin(b - 0.1));
      ctx.lineTo(rr * Math.cos(b + 0.1), rr * Math.sin(b + 0.1));
    }
    ctx.closePath();
  };
  ctx.lineJoin = 'round';
  // drop shadow and the cog's own thickness
  for (const [ox, oy, c] of [[0.05, -0.12, 'rgba(6,4,14,0.26)'], [0, -0.07, '#4a2e08'], [0, -0.035, '#6b4410']]) {
    ctx.save(); ctx.translate(ox, oy); ctx.rotate(spin); teeth(); ctx.fillStyle = c; ctx.fill();
    if (oy === -0.07) { ctx.strokeStyle = '#2e1c04'; ctx.lineWidth = 0.03; ctx.stroke(); }
    ctx.restore();
  }
  ctx.save();
  ctx.rotate(spin);
  teeth();
  ctx.strokeStyle = '#3a2406'; ctx.lineWidth = 0.034; ctx.stroke();
  ctx.fillStyle = BRASS;
  ctx.fill();
  ctx.restore();
  // lighting stays put while the cog turns: lit top-left, shaded bottom-right
  ctx.save();
  ctx.rotate(spin); teeth(); ctx.rotate(-spin);
  ctx.clip();
  const g = ctx.createLinearGradient(-rc * 0.7, rc * 0.7, rc * 0.7, -rc * 0.7);
  g.addColorStop(0, 'rgba(255,244,190,0.7)'); g.addColorStop(0.45, 'rgba(255,230,150,0.05)'); g.addColorStop(1, 'rgba(70,34,0,0.55)');
  ctx.fillStyle = g;
  ctx.fillRect(-rc, -rc, rc * 2, rc * 2);
  ctx.restore();
  ctx.save();
  ctx.rotate(spin);
  // dished face with four windows cut through it
  ctx.beginPath(); ctx.arc(0, 0, rc * 0.68, 0, TAU);
  ctx.strokeStyle = BRASS_DK; ctx.lineWidth = 0.022; ctx.stroke();
  ctx.fillStyle = '#2a1806';
  for (let i = 0; i < 4; i++) {
    const b = (i / 4) * TAU + 0.3;
    ctx.beginPath();
    ctx.arc(0, 0, rc * 0.58, b, b + 0.95); ctx.arc(0, 0, rc * 0.3, b + 0.85, b + 0.1, true);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // hub
  ctx.beginPath(); ctx.arc(0, 0, rc * 0.24, 0, TAU);
  ctx.fillStyle = BRASS_DK; ctx.fill();
  ctx.beginPath(); ctx.arc(-rc * 0.03, rc * 0.03, rc * 0.17, 0, TAU);
  ctx.fillStyle = BRASS_LT; ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, rc * 0.08, 0, TAU);
  ctx.fillStyle = '#3a2406'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,250,220,0.85)'; ctx.lineWidth = 0.02; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, 0, rc * 0.74, Math.PI * 0.6, Math.PI * 0.95); ctx.stroke();
  ctx.restore();
}

// While the player turns a geared ring, every other ring of its train shows a brass arrow the way it is
// being turned, so the link is never a surprise. strength 0..1 fades it in and out.
export function drawGearArrow(ctx, ring, dir, strength, t) {
  if (strength <= 0.02) return;
  // just right of the top of the ring: always on screen, away from the idler cogs (left of the top)
  const r = ring.r, span = Math.min(0.9, 2.2 / r), a0 = Math.PI / 2 - 0.3 - span / 2 + ((t * dir * 0.5) % 0.25);
  ctx.save();
  ctx.globalAlpha = Math.min(1, strength);
  ctx.lineCap = 'round';
  for (const [lw, c] of [[0.2, BRASS_DK], [0.12, BRASS_LT]]) {
    ctx.strokeStyle = c;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.arc(0, 0, r, a0 - span / 2, a0 + span / 2);
    ctx.stroke();
    // head at the leading end (dir > 0: counter-clockwise in world space)
    const ah = a0 + (dir * span) / 2, tx = -Math.sin(ah) * dir, ty = Math.cos(ah) * dir;
    const hx = r * Math.cos(ah), hy = r * Math.sin(ah), nx = Math.cos(ah), ny = Math.sin(ah), L = 0.3 + lw * 0.8;
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(hx + tx * L * 0.9, hy + ty * L * 0.9);
    ctx.lineTo(hx + nx * L * 0.55, hy + ny * L * 0.55);
    ctx.lineTo(hx - nx * L * 0.55, hy - ny * L * 0.55);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// A stunned ring crackles with electric arcs.
function drawStun(ctx, ring, t, px) {
  ctx.save();
  const k = Math.floor(t * 20), bw = Math.max(1.4 * px, 0.016);
  const R = rng(k * 31 + ring.i);
  for (let j = 0; j < 6; j++) {
    const a = R() * TAU;
    ctx.beginPath();
    for (let q = 0; q < 5; q++) {
      const rr = ring.r + (R() - 0.5) * RING_TH * 1.6, b = a + q * 0.05;
      if (q) ctx.lineTo(rr * Math.cos(b), rr * Math.sin(b)); else ctx.moveTo(rr * Math.cos(b), rr * Math.sin(b));
    }
    boltStroke(ctx, bw, 1);
  }
  ctx.restore();
}

function wrapA(a) {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
}

// Living thorns (v3.3 M3), render only (the sim's thorn is unchanged): every thorn sways a little on its own beat,
// bristles and quivers when an egg comes close, stabs out when it breaks one, shivers just before a retracting
// thorn springs back out, and a burnt thorn chars, then crumbles into falling shards.
const TH_BITE = new Map(); // thorn key -> render time of its last bite
const crumbles = []; // burnt thorns: { ring, a, base, tip, out, t0 }
export function thornBite(sim, x, y, t) {
  let best = null, bd = 0.9;
  for (const ring of sim.rings) {
    const A = ring.body.getAngle();
    for (const th of ring.thorns) {
      if (!th.alive) continue;
      const [lx, ly] = ringPt(ring, th.a, th.tip), d = Math.hypot(lx * Math.cos(A) - ly * Math.sin(A) - x, lx * Math.sin(A) + ly * Math.cos(A) - y);
      if (d < bd) { bd = d; best = th; }
    }
  }
  if (best) TH_BITE.set(best.key, t);
}
export function thornCrumble(th, t) {
  if (th && th.ring) crumbles.push({ ring: th.ring, a: th.a, base: th.base, tip: th.tip, out: th.tip > th.base, t0: t });
  if (crumbles.length > 40) crumbles.shift();
}
function drawCrumbles(ctx, ring, t, px) {
  const A = ring.body.getAngle(), dx = -Math.sin(A), dy = -Math.cos(A); // world down, in ring space
  for (let i = crumbles.length - 1; i >= 0; i--) {
    const c = crumbles[i];
    if (c.ring !== ring) continue;
    const age = t - c.t0;
    if (age > 1.4 || age < 0) { crumbles.splice(i, 1); continue; }
    const half = 0.13 / ringSpd(ring, c.a), P = (rad, an) => ringPt(ring, an, rad);
    if (age < 0.45) {
      // charring husk: orange glow fading to black, embers along the edge
      const u = age / 0.45, [x0, y0] = P(c.base, c.a - half), [x1, y1] = P(c.base, c.a + half), [x2, y2] = P(c.base + (c.tip - c.base) * (1 - 0.15 * u), c.a);
      const [gx, gy] = P(c.base + (c.tip - c.base) * 0.5, c.a), gl = ctx.createRadialGradient(gx, gy, 0, gx, gy, 0.3);
      gl.addColorStop(0, `rgba(255,150,50,${(0.8 * (1 - u)).toFixed(3)})`);
      gl.addColorStop(1, 'rgba(255,80,20,0)');
      ctx.fillStyle = gl;
      ctx.beginPath();
      ctx.arc(gx, gy, 0.3, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x0, y0); ctx.lineTo(x2, y2); ctx.lineTo(x1, y1); ctx.closePath();
      ctx.fillStyle = `rgb(${Math.round(210 - 170 * u)},${Math.round(90 - 70 * u)},${Math.round(40 - 25 * u)})`;
      ctx.fill();
      ctx.lineWidth = Math.max(2 * px, 0.02);
      ctx.strokeStyle = '#1a0a06';
      ctx.stroke();
      for (let k = 0; k < 3; k++) {
        const f = 0.25 + 0.25 * k, ex = x0 + (x2 - x0) * f, ey = y0 + (y2 - y0) * f;
        ctx.beginPath();
        ctx.arc(ex, ey, 0.018 * (1 - u) + 0.006, 0, TAU);
        ctx.fillStyle = Math.sin(t * 30 + k) > 0 ? '#ffd27a' : '#ff6a1a';
        ctx.fill();
      }
      continue;
    }
    // shards: three dark pieces tumble down and fade
    const u = (age - 0.45) / 0.95;
    for (let k = 0; k < 3; k++) {
      const f = 0.2 + 0.3 * k, rr = c.base + (c.tip - c.base) * f, [sx, sy] = P(rr, c.a + (k - 1) * half * 0.6);
      // each shard pops up and out to the side (clear of the egg that burnt it), then falls
      const s = age - 0.45, g = 9 * s * s - 1.6 * s, side = (k - 1 || 0.6) * 1.1 * s;
      const x = sx + dx * g - dy * side, y = sy + dy * g + dx * side, sz = 0.075 * (1 - 0.3 * k / 2);
      ctx.save();
      ctx.globalAlpha = 1 - u;
      ctx.translate(x, y);
      ctx.rotate((age - 0.45) * (k - 1 || 1) * 9);
      ctx.beginPath();
      ctx.moveTo(-sz, -sz * 0.6); ctx.lineTo(sz, 0); ctx.lineTo(-sz * 0.4, sz * 0.7); ctx.closePath();
      ctx.fillStyle = '#2a1712';
      ctx.fill();
      ctx.lineWidth = Math.max(1.5 * px, 0.014);
      ctx.strokeStyle = u < 0.5 ? '#ff7a2a' : '#5a2a18';
      ctx.stroke();
      ctx.restore();
    }
  }
}

// Thorn colours per world, picked by contrast (mykee: red thorns vanish on red or dark backdrops). Light worlds keep
// the classic red thorn; dark, red or pink worlds get pale bone thorns with a red tip, so the danger colour stays
// but the shape pops. Blunt spikes go dark steel on grey rings so they never melt into stone or metal.
const TH_RED = { fill: '#d23a3a', edge: '#3a0d0d', hl: 'rgba(255,220,200,0.8)', tip: null, tint: 0.35 };
const TH_BONE = { fill: '#f6ecd6', edge: '#1c0809', hl: 'rgba(255,255,255,0.95)', tip: '#ff2e4a', tint: 0 };
const TH_LOOK = new Map();
const hexRgb = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return [0.5, 0.5, 0.5]; const n = parseInt(m[1], 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
const luma = (h) => { const [r, g, b] = hexRgb(h).map((v) => (v <= 0.04 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const reddish = (h) => { const [r, g, b] = hexRgb(h); return r > 0.45 && r > g * 1.45 && r > b * 1.25; }; // red or pink
const sunset = (h) => { const [r, g, b] = hexRgb(h); return r > 0.7 && r > g * 1.15 && b < 0.5; }; // an orange sky
export function thornLook(theme, mat) {
  const key = (theme?.id || '') + '|' + (mat || '');
  let L = TH_LOOK.get(key);
  if (L) return L;
  const P = theme?.palette || {}, ring = RING_MAT_BASE[mat] || P.ring?.base || '#8f8a83';
  const bg = (luma(P.skyTop) + luma(P.skyBottom)) / 2;
  const bone = bg < 0.12 || luma(ring) < 0.05 || reddish(P.skyTop) || reddish(P.skyBottom) || sunset(P.skyTop) || sunset(P.skyBottom) || reddish(ring) || reddish(P.ground);
  const [r, g, b] = hexRgb(ring), grey = Math.max(r, g, b) - Math.min(r, g, b) < 0.12;
  // 2026-11-16 (mykee: thorns looked white in some worlds and red in others): one thorn everywhere, red with a cream
  // rim that keeps it readable on dark and red backdrops (the rim is drawn in drawThorns)
  void bone;
  L = { ...TH_RED, halo: true, blunt: grey ? ['#4a515b', '#14171b', 'rgba(220,230,240,0.85)'] : ['#8d939b', '#2f3338', 'rgba(235,240,245,0.7)'] };
  TH_LOOK.set(key, L);
  return L;
}
export const RING_MAT_BASE = { wood: '#b9854e', stone: '#8f8a83', ice: '#8fcbea', glass: '#5ec9c4', metal: '#8f99a5', cloud: '#aab3c6', obsidian: '#3b3443', vine: '#4f8a3a', mushroom: '#c2508f', coral: '#ec6f61', bone: '#cfc4ab', gold: '#d6a12c', brass: '#b8873a' };

// One thorn's art (shadow, root collar, outlined two-facet body, glint) from its key points, in whatever frame they are in.
function paintThornArt(ctx, x0, y0, x1, y1, x2, y2, mx, my, bx, by, t0x, t0y, t1x, t1y, sdx, sdy, litA, blunt, fill, edge, lit, shade, look, cl, px, parts = 3) {
  const shape = (ox, oy) => {
    ctx.beginPath();
    ctx.moveTo(x0 + ox, y0 + oy);
    if (blunt) {
      // blunt grey spike: a stubby cone with a rounded tip (cracks, never breaks)
      ctx.lineTo(t0x + ox, t0y + oy);
      ctx.quadraticCurveTo(x2 + (x2 - mx) * 0.25 + ox, y2 + (y2 - my) * 0.25 + oy, t1x + ox, t1y + oy);
    } else {
      // a curved, hooked silhouette drawn to a needle point
      ctx.quadraticCurveTo(mx + (y1 - y0) * 0.14 + ox, my - (x1 - x0) * 0.14 + oy, x2 + ox, y2 + oy);
      ctx.quadraticCurveTo(mx - (y1 - y0) * 0.06 + ox, my + (x1 - x0) * 0.06 + oy, x1 + ox, y1 + oy);
    }
    ctx.lineTo(x1 + ox, y1 + oy);
    ctx.closePath();
  };
  // cast shadow, then the root collar where it grows out of the ring
  if (parts & 1) {
    shape(sdx, sdy);
    ctx.fillStyle = 'rgba(10,4,14,0.3)';
    ctx.fill();
  }
  if (!(parts & 2)) return;
  ctx.lineCap = 'round';
  ctx.strokeStyle = edge;
  ctx.lineWidth = 0.07;
  ctx.beginPath(); ctx.moveTo(x0 + (x1 - x0) * 0.12, y0 + (y1 - y0) * 0.12); ctx.lineTo(x1 + (x0 - x1) * 0.12, y1 + (y0 - y1) * 0.12); ctx.stroke();
  // body: outline under, then two facets meeting on a ridge that runs from the root to the point
  shape(0, 0);
  ctx.lineJoin = 'miter';
  ctx.miterLimit = 8;
  if (look.halo && !blunt) { ctx.lineWidth = Math.max(5.2 * px, 0.07); ctx.strokeStyle = 'rgba(255,240,214,0.92)'; ctx.stroke(); }
  ctx.lineWidth = Math.max(2.6 * px, 0.036);
  ctx.strokeStyle = edge;
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.save();
  ctx.clip();
  const rx = blunt ? x2 : x2 * 0.92 + mx * 0.08, ry = blunt ? y2 : y2 * 0.92 + my * 0.08;
  for (const side of [0, 1]) {
    const ex = side ? x1 : x0, ey = side ? y1 : y0, isLit = side ? !litA : litA;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(ex + (ex - bx) * 0.6, ey + (ey - by) * 0.6);
    ctx.lineTo(x2 + (ex - bx) * 0.8 + (x2 - bx) * 0.3, y2 + (ey - by) * 0.8 + (y2 - by) * 0.3);
    ctx.lineTo(rx + (x2 - bx) * 0.3, ry + (y2 - by) * 0.3);
    ctx.closePath();
    ctx.fillStyle = isLit ? lit : shade;
    ctx.fill();
  }
  if (look.tip && !blunt) {
    // bone thorns keep a blood-red point: the danger colour, on a shape that pops
    ctx.beginPath();
    ctx.moveTo(x0 + (x2 - x0) * 0.56, y0 + (y2 - y0) * 0.56);
    ctx.lineTo(x2 + (x2 - bx) * 0.3, y2 + (y2 - by) * 0.3);
    ctx.lineTo(x1 + (x2 - x1) * 0.56, y1 + (y2 - y1) * 0.56);
    ctx.closePath();
    ctx.fillStyle = look.tip;
    ctx.fill();
    const lx0 = litA ? x0 : x1, ly0 = litA ? y0 : y1;
    ctx.beginPath();
    ctx.moveTo(lx0 + (x2 - lx0) * 0.56, ly0 + (y2 - ly0) * 0.56);
    ctx.lineTo(x2, y2);
    ctx.lineTo(bx + (x2 - bx) * 0.56, by + (y2 - by) * 0.56);
    ctx.closePath();
    ctx.fillStyle = cl.tipLit;
    ctx.fill();
  }
  ctx.restore();
  // a hard glint down the lit edge, and now and then the point itself catches the light
  const gx = litA ? x0 : x1, gy = litA ? y0 : y1, tx = blunt ? (litA ? t0x : t1x) : x2, ty = blunt ? (litA ? t0y : t1y) : y2;
  ctx.strokeStyle = look.hl;
  ctx.lineWidth = Math.max(px, 0.014);
  ctx.beginPath();
  ctx.moveTo(gx * 0.72 + tx * 0.28 + (bx - gx) * 0.22, gy * 0.72 + ty * 0.28 + (by - gy) * 0.22);
  ctx.lineTo(gx * 0.3 + tx * 0.7 + (bx - gx) * 0.12, gy * 0.3 + ty * 0.7 + (by - gy) * 0.12);
  ctx.stroke();
}

// 2026-11-20 speed pass (mykee: stutters on 3-4 year old phones): a thorn is ~15 curved fills, strokes and a clip. It is
// painted once per look and size into a small picture in its own frame (x along the root, y up to the point), then each
// frame it is placed with one transform: the sway is a lean of that frame, a retract/bristle a stretch along it.
const TH_SPR = new Map();
function thornSprite(ctx, art, blunt, litA, look, x1, y1, x2, y2, bx, by, Lf, sdx, sdy) {
  if (!stampStats.on || typeof document === 'undefined' || !ctx.getTransform) return false;
  const hx = x1 - bx, hy = y1 - by, hw = Math.hypot(hx, hy);
  if (!(hw > 0.005)) return false;
  const ux = hx / hw, uy = hy / hw;
  const m = ctx.getTransform(), sc = Math.hypot(m.a, m.b) || 1;
  const sq = Math.pow(1.15, Math.ceil(Math.log(sc) / Math.log(1.15)));
  const key = look.fill + look.edge + (look.halo ? 'h' : '') + (look.tip || '') + look.hl + '|' + (blunt ? 'b' : 'n') + (litA ? 1 : 0) + '|' + Math.round(hw * 250) + '|' + Math.round(Lf * 100) + '|' + sq.toFixed(1);
  let S = TH_SPR.get(key);
  const pad = 0.06 + 6 / sq, X = hw * 1.25 + pad, Y0 = -pad, Y1 = Lf * 1.2 + pad;
  if (!S) {
    const W = Math.ceil(2 * X * sq), H = Math.ceil((Y1 - Y0) * sq);
    if (W > 512 || H > 512 || W < 2 || H < 2) return false;
    const vx = (x2 - bx) / Lf, vy = (y2 - by) / Lf, det = ux * vy - uy * vx; // baked along the axis it has right now
    if (Math.abs(det) < 1e-6) return false;
    const mk = (parts) => {
      const cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      const c = cv.getContext('2d');
      if (!c) return null;
      // ring space -> the thorn's own frame -> sprite pixels (x from -X, y from Y0)
      const a = (sq * vy) / det, b = (-sq * uy) / det, cc = (-sq * vx) / det, d = (sq * ux) / det;
      c.setTransform(a, b, cc, d, -(a * bx + cc * by) + X * sq, -(b * bx + d * by) - Y0 * sq);
      art(c, parts, 0, 0);
      return cv;
    };
    S = { body: mk(2), shadow: mk(1) };
    if (!S.body || !S.shadow) return false;
    TH_SPR.set(key, S);
    stampStats.builds++; // (perf.js: a frame that bakes a picture is not a measure of the phone)
    if (TH_SPR.size > 200) { const k0 = TH_SPR.keys().next().value, old = TH_SPR.get(k0); freeCanvas(old.body); freeCanvas(old.shadow); TH_SPR.delete(k0); }
  }
  const vx = (x2 - bx) / Lf, vy = (y2 - by) / Lf; // the live (swayed, stretched) axis
  ctx.save();
  ctx.transform(ux, uy, vx, vy, bx + sdx, by + sdy);
  ctx.drawImage(S.shadow, -X, Y0, 2 * X, Y1 - Y0);
  ctx.restore();
  ctx.save();
  ctx.transform(ux, uy, vx, vy, bx, by);
  ctx.drawImage(S.body, -X, Y0, 2 * X, Y1 - Y0);
  ctx.restore();
  return true;
}

// the facet colours of a look (worked out once per look and theme thorn colour, not per thorn per frame)
function thornCols(look, c, blunt) {
  const ck = blunt ? 'b' : 'n', cc = look.cols || (look.cols = {}), fill = blunt ? look.blunt[0] : look.fill;
  let cl = cc[ck];
  if (!cl || cl.c !== c) cl = cc[ck] = { c, tipLit: look.tip ? lighten(look.tip, 0.35) : null, lit: blunt || look.tip ? lighten(fill, blunt ? 0.4 : 0.6) : mix(fill, '#ff8a5c', 0.55), shade: look.tint && !blunt ? mix(darken(fill, 0.3), c, look.tint) : mix(fill, look.tip && !blunt ? '#8a6f52' : '#000000', look.tip && !blunt ? 0.55 : 0.36) };
  return cl;
}
// 0.8.18 the standing thorn's own art outside a ring (the moving thorn's pictures: the "i" panel, the level card): one
// sharp thorn painted by paintThornArt, its root's middle at (x, y) in ctx space (screen px, y down), its axis turned by
// ang (0 = pointing up the screen), k px per metre. o: { h (m, 0.24), lean (the sway: tip sideways by lean x its length),
// stretch (x length), hot (0..1 the hot tip of a wind-up), steady (calm: the glow does not flicker), theme }
export function drawThornIcon(ctx, x, y, ang, k, t, o = {}) {
  const look = thornLook(o.theme, undefined), c = o.theme?.palette?.thorn || '#3a2a2a', cl = thornCols(look, c, false);
  const h = (o.h || 0.24) * (o.stretch ?? 1), half = 0.13, px = 1 / k, ca = Math.cos(-ang), sa = Math.sin(-ang);
  const x2 = h * (o.lean || 0), y2 = -h;
  ctx.save();
  ctx.translate(x, y); ctx.rotate(ang); ctx.scale(k, k);
  if (o.hot > 0) {
    const gl = ctx.createRadialGradient(x2, y2, 0, x2, y2, 0.16);
    gl.addColorStop(0, `rgba(255,120,60,${(0.75 * o.hot * (o.steady ? 0.8 : 0.65 + 0.35 * Math.sin(t * 24))).toFixed(3)})`);
    gl.addColorStop(1, 'rgba(255,60,30,0)');
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(x2, y2, 0.16, 0, TAU); ctx.fill();
  }
  const lx = -0.6 * ca + 0.8 * sa, sdx = 0.035 * ca - 0.07 * sa, sdy = 0.035 * sa + 0.07 * ca; // the light (top-left) and the shadow (down-right), in the thorn's frame
  paintThornArt(ctx, -half, 0, half, 0, x2, y2, 0, -h * 0.45, 0, 0, 0, 0, 0, 0, sdx, sdy, -lx > 0, false, look.fill, look.edge, cl.lit, cl.shade, look, cl, px, 3);
  ctx.restore();
}

function drawThorns(ctx, ring, theme, px, t = 0, opts = {}) {
  const c = theme?.palette?.thorn || '#3a2a2a', look = thornLook(theme, ring.mat);
  const A = ring.body.getAngle(), eggs = opts.eggs || [];
  const soft = ring.mat === 'vine' || ring.mat === 'wood' || !ring.mat;
  const calm = isSpriteCalm();
  const lcx = LIGHT.x * Math.cos(-A) - LIGHT.y * Math.sin(-A), lcy = LIGHT.x * Math.sin(-A) + LIGHT.y * Math.cos(-A); // the light, in ring space
  const sdx = 0.035 * Math.cos(-A) + 0.07 * Math.sin(-A), sdy = 0.035 * Math.sin(-A) - 0.07 * Math.cos(-A); // shadow offset (world down-right), in ring space
  // a retracting ring: how long until its thorns spring back out (they shiver for the last 0.5 s)
  let comeback = 9;
  if (ring.retract && opts.simT != null) {
    const { period, on, phase = 0 } = ring.retract, ph = ((((opts.simT + phase) % period) + period) % period) / period;
    if (ph >= on) comeback = (1 - ph) * period;
  }
  let movers = 0;
  for (const th of ring.thorns) if (th.mv) { movers++; drawGroove(ctx, ring, th, ringColors(ring, theme), px); } // 0.8.18: a moving thorn's road, under every thorn (it stays when the thorn is snipped)
  for (const th of ring.thorns) {
    if (!th.alive) continue;
    // an egg close by: the thorn bristles (reaches a little further) and quivers
    let near = 0;
    if (eggs.length) {
      const [lx, ly] = ringPt(ring, th.a, th.tip), tx = lx * Math.cos(A) - ly * Math.sin(A), ty = lx * Math.sin(A) + ly * Math.cos(A);
      for (const p of eggs) near = Math.max(near, clamp01(1 - (Math.hypot(p.x - tx, p.y - ty) - 0.35) / 0.9));
    }
    const bt = TH_BITE.get(th.key), bite = bt != null ? clamp01(1 - (t - bt) / 0.4) : 0;
    // 0.8.18 a moving thorn (th.mv) speaks the same language: its wind-up is this shiver and hot tip, its slide and stop a lean and a stretch
    const mp = th.mv ? moverPose(th, t, calm) : null;
    const shiver = mp ? mp.pop : ring.retract && th.ext < 0.5 && comeback < 0.5 ? 1 - comeback / 0.5 : 0;
    const hot = mp ? Math.max(mp.pop, mp.hot) : shiver, quiv = mp && mp.steady ? 0 : hot;
    const k0 = th.key * 0.73;
    const sway = (soft ? 0.07 : 0.04) * Math.sin(t * 1.6 + k0) + near * 0.07 * Math.sin(t * 31 + k0) + quiv * 0.1 * Math.sin(t * 45 + k0) + bite * 0.12 * Math.sin(t * 60) + (mp ? mp.lean : 0);
    const e = Math.min(1.25, 0.25 + 0.75 * th.ext + 0.1 * near + 0.3 * bite * Math.sin(Math.PI * Math.min(1, (t - (bt || 0)) / 0.2)) + 0.3 * shiver) * (mp ? mp.stretch : 1);
    const half = 0.13 / ringSpd(ring, th.a);
    const tip = th.base + (th.tip - th.base) * e;
    const a = th.a, na = ringNormal(ring, a); // v3.3 M10: a shaped ring's thorn stands on the surface normal
    const P = (rad, an) => ringPt(ring, an, rad);
    const [x0, y0] = P(th.base, a - half), [x1, y1] = P(th.base, a + half);
    let [x2, y2] = P(tip, a);
    if (hot > 0) {
      // about to spring out (a moving thorn: about to set off): the tip glows hot so the player sees the warning, not just a twitch
      const gl = ctx.createRadialGradient(x2, y2, 0, x2, y2, 0.16);
      gl.addColorStop(0, `rgba(255,120,60,${(0.75 * hot * (mp && mp.steady ? 0.8 : 0.65 + 0.35 * Math.sin(t * 24 + k0))).toFixed(3)})`);
      gl.addColorStop(1, 'rgba(255,60,30,0)');
      ctx.fillStyle = gl;
      ctx.beginPath();
      ctx.arc(x2, y2, 0.16, 0, TAU);
      ctx.fill();
    }
    // sway bends the tip sideways (tangentially), the base stays planted
    const L = Math.abs(tip - th.base);
    x2 += -Math.sin(na) * L * sway; y2 += Math.cos(na) * L * sway;
    const [mx, my] = P(th.base + (tip - th.base) * 0.45, a);
    const bx = (x0 + x1) / 2, by = (y0 + y1) / 2;
    // which flank faces the light (world top-left)? that facet is lit, the other falls into shade
    const litA = (x0 - x1) * lcx + (y0 - y1) * lcy > 0;
    const blunt = th.kind === 'blunt';
    const fill = blunt ? look.blunt[0] : look.fill, edge = blunt ? look.blunt[1] : look.edge;
    const cl = thornCols(look, c, blunt);
    const lit = cl.lit, shade = cl.shade;
    let t0x, t0y, t1x, t1y;
    if (blunt) { [t0x, t0y] = P(tip, a - half * 0.35); [t1x, t1y] = P(tip, a + half * 0.35); }
    const art = (g, parts, ox = sdx, oy = sdy) => paintThornArt(g, x0, y0, x1, y1, x2, y2, mx, my, bx, by, t0x, t0y, t1x, t1y, ox, oy, litA, blunt, fill, edge, lit, shade, look, cl, px, parts);
    const Lf = Math.abs(th.tip - th.base);
    if (!(Lf > 0.02 && L >= Lf * 0.6 && thornSprite(ctx, art, blunt, litA, look, x1, y1, x2, y2, bx, by, Lf, sdx, sdy))) art(ctx, 3);
    if (!blunt && !calm) {
      const tw = ((t * 0.45 + ((th.key * 0.618) % 1) + 1) % 1) * 9; // each point twinkles for a moment every couple of seconds
      if (tw < 1) {
        const s = Math.sin(Math.PI * tw) * 0.075;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(x2 - s, y2); ctx.quadraticCurveTo(x2, y2, x2, y2 + s); ctx.quadraticCurveTo(x2, y2, x2 + s, y2); ctx.quadraticCurveTo(x2, y2, x2, y2 - s); ctx.quadraticCurveTo(x2, y2, x2 - s, y2);
        ctx.fill();
      }
    }
  }
  if (movers) for (const th of ring.thorns) if (th.mv && th.alive) drawMoverFx(ctx, ring, th, t, ringColors(ring, theme), bitKind(ring.mat || theme?.material, ringLook(ring, theme)), calm);
  if (crumbles.length) drawCrumbles(ctx, ring, t, px);
}

// Eggs are the heroes: a lit shell (form shadow, bounce light, specular, heavier line on the shadow side), a contact
// shadow on whatever it rests on, a face that reads at phone scale, and squash and stretch driven purely by the
// velocity the sim already has (render-only state, the body is untouched).
export const EGG_DRAW = 1.06; // drawn a touch larger than the hull; the outline sits on the contact line
const EGG_FX = new WeakMap(); // egg -> { vx, vy, t, amp, ang, t0 }
function eggDeform(egg, v, t) {
  let F = EGG_FX.get(egg);
  if (!F) { EGG_FX.set(egg, (F = { vx: v.x, vy: v.y, t, amp: 0, ang: 0, t0: -9 })); return null; }
  const dt = t - F.t;
  if (dt > 0 && dt < 0.1) {
    const dx = v.x - F.vx, dy = v.y - F.vy, dv = Math.hypot(dx, dy);
    if (dv > 1.6 && dv / dt > 60) { F.amp = Math.min(1, dv / 6); F.ang = Math.atan2(dy, dx); F.t0 = t; } // an impact: a sudden change of velocity
  }
  if (dt !== 0) { F.vx = v.x; F.vy = v.y; F.t = t; }
  if (isSpriteCalm()) return null;
  const age = t - F.t0;
  if (age >= 0 && age < 0.5) {
    const s = F.amp * 0.2 * Math.exp(-age * 9) * Math.cos(age * 26);
    if (Math.abs(s) > 0.004) return { ang: F.ang, s: 1 - s };
  }
  const sp = Math.hypot(v.x, v.y);
  if (Math.abs(v.y) > 3 && sp > 3.4) return { ang: Math.atan2(v.y, v.x), s: 1 + Math.min(0.11, (sp - 3.4) * 0.035) }; // a fast fall stretches
  return null;
}
function shellGradient(ctx, c0, c1, c2, c3) {
  const g = ctx.createRadialGradient(-0.085, 0.12, 0.015, -0.02, 0.02, 0.36);
  g.addColorStop(0, c0); g.addColorStop(0.42, c1); g.addColorStop(0.78, c2); g.addColorStop(1, c3);
  return g;
}

// The egg's shell in the egg's scaled frame: call it rotated by rot; it leaves the context rotated by rot.
function paintEggBody(ctx, egg, rot, t, k, px, ds, special) {
  eggPath(ctx);
  ctx.rotate(-rot);
  if (egg.stone > 0) ctx.fillStyle = shellGradient(ctx, '#f1eee6', '#b3afa6', '#7d7a74', '#4a4743');
  else if (egg.golden) ctx.fillStyle = shellGradient(ctx, '#fffbe0', '#ffd95a', '#f0a81c', '#a8690a');
  else if (egg.fire > 0) ctx.fillStyle = shellGradient(ctx, '#fffaf0', '#ffe2b8', '#ffc078', '#d9762e');
  else ctx.fillStyle = shellGradient(ctx, '#fffaf0', '#fbeed6', '#efd9b4', '#cfae80');
  ctx.fill();
  ctx.rotate(rot);
  if (special) {
    ctx.save();
    ctx.scale(px / ds, -px / ds);
    drawEggKind(ctx, egg.kind, 0, 0, (EGG_W / 2) * ds * k, (EGG_H / 2) * ds * k, 0, t, egg.cracks); // shell + its own cracks
    ctx.restore();
  } else if (skin !== 'classic' && !(egg.stone > 0) && !egg.golden && !egg.fire) {
    ctx.save();
    ctx.scale(px / ds, -px / ds);
    drawSkinPreview(ctx, skin, 0, 0, EGG_H * ds * k, t);
    ctx.restore();
  }
  if (egg.prize) {
    // gold speckles: the prize egg of a 'save the speckled egg' bonus
    const R = rng(egg.seed);
    for (let i = 0; i < 14; i++) {
      const q = eggPoint(R() * TAU), f = 0.2 + 0.7 * R();
      ctx.fillStyle = i % 3 ? '#d9a21c' : '#f4c64a';
      ctx.beginPath();
      ctx.arc(q.x * f, q.y * f, 0.016, 0, TAU);
      ctx.fill();
    }
  }
  if (egg.honey > 0) {
    eggPath(ctx, 1.08);
    ctx.fillStyle = 'rgba(232,146,12,0.35)';
    ctx.fill();
  }
  // v3 cracks (G34): a bold cartoon zig-zag across the top of the shell. 1 = half way across,
  // 2 = all the way plus a crack down the side, a missing chip and a tremble.
  if (egg.cracks > 0 && !special) {
    const n = Math.min(egg.cracks, 3), m = egg.seed & 1 ? 1 : -1, y = 0.12;
    const zig = [];
    const x1 = n >= 2 ? 0.2 : 0.05;
    for (let i = 0, N = n >= 2 ? 8 : 5; i <= N; i++) { const x = -0.2 + ((x1 + 0.2) * i) / N; zig.push([m * x, y + (i % 2 ? 0.045 : -0.025) + (i === N ? 0.01 : 0)]); }
    const side = [[m * 0.11, y + 0.02], [m * 0.15, y - 0.06], [m * 0.12, y - 0.1], [m * 0.17, y - 0.19]];
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.save();
    eggPath(ctx);
    ctx.clip();
    if (n >= 2) {
      ctx.fillStyle = 'rgba(80,50,25,0.14)';
      ctx.fillRect(-0.3, -0.35, 0.6, 0.7);
      ctx.beginPath();
      ctx.moveTo(m * -0.07, y + 0.035);
      ctx.lineTo(m * 0.0, y + 0.115);
      ctx.lineTo(m * 0.06, y + 0.03);
      ctx.lineTo(m * 0.0, y - 0.01);
      ctx.closePath();
      ctx.fillStyle = '#3a2210';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,250,235,0.9)'; ctx.lineWidth = 0.012; ctx.stroke();
    }
    for (const pass of [0, 1]) {
      ctx.strokeStyle = pass ? '#3a2210' : 'rgba(255,250,235,0.95)';
      ctx.lineWidth = pass ? Math.max(2.4 * px, 0.026) : Math.max(4.6 * px, 0.05);
      ctx.beginPath();
      zig.forEach(([x, yy], j) => (j ? ctx.lineTo(x, yy) : ctx.moveTo(x, yy)));
      if (n >= 2) side.forEach(([x, yy], j) => (j ? ctx.lineTo(x, yy) : ctx.moveTo(x, yy)));
      ctx.stroke();
    }
    ctx.restore();
  }
  // v3: the curse tints the shell violet
  if (egg.curse > 0) {
    eggPath(ctx);
    ctx.fillStyle = `rgba(150,60,210,${0.22 + 0.08 * Math.sin(t * 9)})`;
    ctx.fill();
  }
  // lighting over whatever the shell wears: form shadow on the far side, warm bounce on the lower rim, specular
  ctx.save();
  eggPath(ctx);
  ctx.clip();
  ctx.rotate(-rot);
  const sh = ctx.createRadialGradient(-0.1, 0.13, 0.12, -0.03, 0.03, 0.4);
  sh.addColorStop(0, 'rgba(70,30,20,0)'); sh.addColorStop(0.55, 'rgba(70,30,20,0.04)'); sh.addColorStop(0.85, egg.stone > 0 ? 'rgba(20,16,20,0.34)' : 'rgba(96,48,26,0.3)'); sh.addColorStop(1, egg.stone > 0 ? 'rgba(20,16,20,0.5)' : 'rgba(96,48,26,0.44)');
  ctx.fillStyle = sh;
  ctx.fillRect(-0.4, -0.4, 0.8, 0.8);
  // bounce light: a thin warm rim low on the shadow side
  const rim = ctx.createLinearGradient(-0.12, 0.16, 0.14, -0.2);
  rim.addColorStop(0, 'rgba(255,244,220,0)'); rim.addColorStop(0.62, 'rgba(255,244,220,0)'); rim.addColorStop(1, 'rgba(255,244,220,0.75)');
  ctx.rotate(rot);
  eggPath(ctx, 0.93);
  ctx.rotate(-rot);
  ctx.strokeStyle = rim;
  ctx.lineWidth = 0.028;
  ctx.stroke();
  // specular: one crisp window highlight and its little echo
  ctx.fillStyle = egg.stone > 0 ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.95)';
  ctx.save();
  ctx.translate(-0.088, 0.125);
  ctx.rotate(0.62);
  ctx.beginPath(); ctx.ellipse(0, 0, 0.026, 0.058, 0, 0, TAU); ctx.fill();
  ctx.restore();
  ctx.beginPath(); ctx.arc(-0.128, 0.04, 0.013, 0, TAU); ctx.fill();
  ctx.restore();
  // outline: warm dark, heavier on the shadow side
  eggPath(ctx);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = egg.stone > 0 ? '#2b2926' : egg.golden ? '#7a4a08' : '#6b4526';
  ctx.lineWidth = Math.max(1.5 * px, 0.02) / ds;
  ctx.stroke();
  ctx.rotate(-rot);
  const ol = ctx.createLinearGradient(-0.1, 0.14, 0.12, -0.18);
  ol.addColorStop(0, 'rgba(60,34,18,0)'); ol.addColorStop(0.5, 'rgba(60,34,18,0)'); ol.addColorStop(1, egg.stone > 0 ? 'rgba(20,18,16,0.9)' : 'rgba(74,40,20,0.9)');
  ctx.strokeStyle = ol;
  ctx.lineWidth = Math.max(2.4 * px, 0.034) / ds;
  ctx.stroke();
  ctx.rotate(rot);
}
const EGG_ATL = new Map();
const EGG_ANIM_SKIN = new Set(['galaxy', 'lava', 'pearl', 'robot']);
const EGG_STEP = TAU / 48, EGG_COLS = 8, EGG_MAXATL = 16;
// 2026-12-11 (mykee: "the rings are jitterish again ... beyond 15 ... the same in the normal game ... as the level
// progresses ... filling up the GPUs with the images"; co-op worst): every egg picture used to be a canvas of its own,
// one per 7.5 degrees of turn, per look (cracks, golden, stone...) and per zoom step, 240 kept. A rolling egg made a new
// canvas every few frames (25-40 a second in a co-op match, each a new picture on the graphics chip), and once thorns
// had cracked a few eggs (later vaults: thorns on every ring) the looks outgrew the 240 and the oldest were thrown out
// and made again, over and over. Now each look at each zoom step has ONE picture, a sheet of its 48 turns, filled in a
// cell at a time as the egg reaches that turn: a new canvas only for a new look (a handful a level), never for a turn.
function eggSprite(ctx, egg, rot, t, k, px, ds, special) {
  if (!stampStats.on || special || egg.curse > 0 || typeof document === 'undefined' || !ctx.getTransform) return false;
  const plain = egg.stone > 0 || egg.golden || egg.fire > 0 || skin === 'classic';
  // the animated skins (galaxy, lava, pearl, robot) are always drawn live: a skin the player paid for keeps its
  // animation on every graphics setting (a helper's Low-only freeze was measured at ~40 canvas calls a frame: not
  // worth taking a bought look away)
  if (!plain && EGG_ANIM_SKIN.has(skin)) return false;
  const m = ctx.getTransform(), sc = Math.hypot(m.a, m.b) || 1; // device pixels per unit of the egg's frame
  const sq = Math.pow(1.15, Math.ceil(Math.log(sc) / Math.log(1.15)));
  const bi = ((Math.round(rot / EGG_STEP) % 48) + 48) % 48, rb = bi * EGG_STEP;
  const look = (egg.stone > 0 ? 's' : egg.golden ? 'g' : egg.fire > 0 ? 'f' : 'n' + skin) + '|' + (egg.prize ? egg.seed : 0) + '|' + (egg.honey > 0 ? 1 : 0) + '|' + Math.min(egg.cracks || 0, 3) + (egg.seed & 1) + '|' + ds.toFixed(3);
  const key = look + '|' + sq.toFixed(1);
  const B = 0.36; // half box, egg units (shell 0.21 x 0.28 plus honey and rims)
  const W = Math.max(8, Math.ceil(2 * B * sq));
  if (W > 512) return false;
  let A = EGG_ATL.get(key);
  if (!A) {
    const cell = W + 2, cv = document.createElement('canvas'); // (a pixel of clear gutter round each cell: no neighbour bleeds in)
    cv.width = cell * EGG_COLS; cv.height = cell * Math.ceil(48 / EGG_COLS);
    const c = cv.getContext('2d');
    if (!c) return false;
    A = { cv, c, cell, W, done: new Uint8Array(48), used: 0 };
    EGG_ATL.set(key, A);
    if (stampStats.dbg) { const D = stampStats.dbg; D.atl = (D.atl || 0) + 1; D.seen = D.seen || new Set(); if (D.seen.has(key)) D.eggAgain = (D.eggAgain || 0) + 1; D.seen.add(key); D.sq = D.sq || {}; D.sq[sq.toFixed(2)] = 1; }
    if (EGG_ATL.size > EGG_MAXATL) { // the sheet used least lately goes back at once
      let ko = null, ku = Infinity; for (const [q, v] of EGG_ATL) if (v !== A && v.used < ku) { ku = v.used; ko = q; }
      if (ko != null) { freeCanvas(EGG_ATL.get(ko).cv); EGG_ATL.delete(ko); }
    }
  }
  A.used = ++EGG_USE;
  const ox = (bi % EGG_COLS) * A.cell + 1, oy = Math.floor(bi / EGG_COLS) * A.cell + 1;
  if (!A.done[bi]) {
    const c = A.c;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(ox - 1, oy - 1, A.cell, A.cell);
    c.beginPath(); c.rect(ox, oy, W, W); c.clip();
    c.setTransform(W / (2 * B), 0, 0, W / (2 * B), ox + W / 2, oy + W / 2);
    c.rotate(rb);
    paintEggBody(c, egg, rb, t, k, px, ds, special);
    c.restore();
    A.done[bi] = 1;
    // tools/perf87/eggwhy.cjs: egg sprite churn (off by default)
    if (stampStats.dbg) { const D = stampStats.dbg; D.egg = (D.egg || 0) + 1; }
    stampStats.builds++; // (perf.js: a frame that bakes a picture is not a measure of the phone)
  }
  ctx.rotate(rot - rb);
  ctx.drawImage(A.cv, ox, oy, W, W, -B, -B, 2 * B, 2 * B);
  ctx.rotate(rb);
  return true;
}
let EGG_USE = 0;

export function drawEgg(ctx, egg, t, k) {
  const b = egg.body;
  const p = b.getPosition();
  const a = b.getAngle();
  const px = 1 / k;
  if (egg.chick) {
    // hatched (gold flame): the chick flaps hard while it falls
    const v = b.getLinearVelocity();
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(px, -px); // helpers draw in pixels, y down
    { // 2026-12-18 (mykee: the flame chick "a red colour ball attached on top ... rebuild"): the Flame chick on the strike chicks'
      // rig (render/strike.js), its crest of live flame burning high until its roar is spent, roaring up on the roar
      const sz = 0.5 * k, roar = egg.peckK ? Math.min(1, (egg.peckT || 0) / 0.6) : 0, fall = v.y < -0.3;
      ctx.translate(0, -0.08 * sz + Math.sin(t * 3) * 0.012 * sz); if ((egg.face || 1) < 0) ctx.scale(-1, 1);
      drawHatchChick(ctx, 'sun', 0, 0, sz * 1.12, t + (egg.id || 0) * 0.37, { mood: roar > 0 ? 'yell' : fall ? 'crouch' : egg.powU ? 'smug' : 'ready', pow: roar > 0 ? 1 : egg.powU ? -0.5 : 0, wing: fall ? 0.55 + 0.3 * Math.sin(t * 24) : 0 });
    }
    ctx.restore();
    return;
  }
  const v = b.getLinearVelocity();
  const sp = Math.hypot(v.x, v.y);
  // v3: special eggs are bigger/smaller; a badly cracked egg trembles
  const sc = egg.shrink > 0 ? SHRINK_S : KIND_S[egg.kind] || 1; // v3.4: a shrunk egg is quail size
  const ds = sc * EGG_DRAW;
  const rot = a + (egg.cracks >= 2 ? Math.sin(t * 17 + egg.seed) * 0.05 : 0);
  const special = egg.kind && !(egg.stone > 0) && !egg.golden;
  // contact shadow: a soft dark pool on the surface under a resting or rolling egg (toward the ring below it)
  if (sp < 2.6 && !egg.home) { // (an egg at home sits in the straw: the basket's hollow is its shade)
    const d = Math.hypot(p.x, p.y), up = d > 0.01 ? Math.max(0, p.y / d) : 0;
    let nx = d > 0.3 ? p.x / d : 0, ny = d > 0.3 ? p.y / d : -1;
    nx = nx * (1 - up); ny = ny * (1 - up) - up; // upper half of the vault: the support is below, not outward
    if (egg.wsh) { nx = egg.wsh.x; ny = egg.wsh.y; } // WONDER hook: bonus vaults with their own gravity say where the egg's support is
    const nl = Math.hypot(nx, ny) || 1, na = Math.atan2(ny / nl, nx / nl), f = 1 - sp / 2.6;
    ctx.save();
    ctx.translate(p.x + (nx / nl) * 0.215 * sc, p.y + (ny / nl) * 0.215 * sc);
    ctx.rotate(na);
    ctx.fillStyle = `rgba(14,6,18,${(0.2 * f).toFixed(3)})`;
    ctx.beginPath(); ctx.ellipse(0, 0, 0.085 * sc, 0.27 * sc, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = `rgba(14,6,18,${(0.3 * f).toFixed(3)})`;
    ctx.beginPath(); ctx.ellipse(0.012 * sc, 0, 0.05 * sc, 0.2 * sc, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }
  // a burning egg sits INSIDE its flame: the body of the fire goes behind the shell, the licks before it (powers.js)
  const fireO = egg.fire > 0 ? { lean: Math.max(-0.32, Math.min(0.32, -v.x * 0.09)), grow: egg.fireGrow != null ? egg.fireGrow : Math.min(1, egg.fire / 0.45) * (egg.fireMax ? fireGrow(egg.fireMax - egg.fire) : 1) * (1 + Math.min(0.25, Math.max(0, -v.y) * 0.04)) } : null;
  if (fireO) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(px, -px);
    eggFireBack(ctx, egg.fireKind, t, EGG_H * k * ds, fireO);
    ctx.restore();
  }
  ctx.save();
  ctx.translate(p.x, p.y);
  const D = null; // squash and stretch come from the feel layer in main.js (one source, driven by real impacts)
  if (D) { ctx.rotate(D.ang); ctx.scale(D.s, 1 / D.s); ctx.rotate(-D.ang); }
  ctx.save();
  ctx.scale(ds, ds);
  // 2026-11-20 speed pass: the shell (paint, cracks, light, outline) is one picture per 7.5 degrees of turn; the light
  // barely moves inside a step, and one drawImage replaces ~30 curved fills, clips and gradients per egg per frame
  if (!eggSprite(ctx, egg, rot, t, k, px, ds, special)) { ctx.rotate(rot); paintEggBody(ctx, egg, rot, t, k, px, ds, special); }
  if (egg.glow > 0) {
    eggPath(ctx, 1.1);
    ctx.strokeStyle = `rgba(110,255,120,${Math.min(1, egg.glow)})`;
    ctx.lineWidth = 0.035;
    ctx.stroke();
  }
  // the guardian feather wraps it in a cool shimmer
  if (egg.guard > 0 && !(egg.sbub > 0)) { // (the Bubble Chick's guard shows as its bubble: render/premium.js)
    eggPath(ctx, 1.16);
    ctx.strokeStyle = `rgba(140,230,255,${egg.guard < 1.5 ? 0.4 + 0.4 * Math.sin(t * 20) : 0.85})`;
    ctx.lineWidth = Math.max(2.5 * px, 0.03);
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();

  // power overlay (powers.js, local y-down): flames stay upright, shells turn with the egg
  const pw = egg.fire > 0 ? egg.fireKind : egg.iron && egg.stone > 0 ? 'iron' : egg.rockskin > 0 && egg.stone > 0 ? 'rockskin' : egg.stone > 0 ? 'stone' : egg.bubbleFix ? 'bubble' : egg.water > 0 ? 'water' : egg.zap ? 'thunder' : egg.golden ? 'golden' : null;
  if (pw) {
    ctx.save();
    ctx.translate(p.x, p.y);
    if (egg.fire <= 0) ctx.rotate(a);
    ctx.scale(px, -px);
    drawEggPower(ctx, pw, t, EGG_H * k * ds, fireO);
    ctx.restore();
  }
  // v3 global-power overlays (art in powers.js)
  for (const id of [egg.guard > 0 && !(egg.sbub > 0) && 'feather', egg.curse > 0 && 'curse', egg.shrink > 0 && 'shrink']) { // v3.4 shrink ray
    if (!id) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(px, -px);
    drawEggPower(ctx, id, t, EGG_H * k * ds);
    ctx.restore();
  }
  if (egg.zap) {
    ctx.save();
    ctx.translate(p.x, p.y);
    const R = rng(Math.floor(t * 18) + egg.seed);
    for (let j = 0; j < 3; j++) {
      const b0 = R() * TAU;
      ctx.beginPath();
      for (let q = 0; q < 4; q++) { const rr = 0.3 + R() * 0.08, bb = b0 + q * 0.2; q ? ctx.lineTo(rr * Math.cos(bb), rr * Math.sin(bb)) : ctx.moveTo(rr * Math.cos(bb), rr * Math.sin(bb)); }
      boltStroke(ctx, Math.max(1.1 * px, 0.011), 1);
    }
    ctx.restore();
  }
  // face: big glossy eyes that read at phone scale; it leans a little with the roll, looks where the egg is going,
  // frets when the shell is cracked and gasps when it falls fast or something scares it
  ctx.save();
  ctx.translate(p.x, p.y);
  if (D) { ctx.rotate(D.ang); ctx.scale(D.s, 1 / D.s); ctx.rotate(-D.ang); }
  ctx.rotate(Math.sin(a) * 0.3);
  ctx.scale(ds, ds);
  const look = sp > 0.3 ? { x: (v.x / sp) * 0.022, y: (v.y / sp) * 0.02 } : { x: 0, y: 0 };
  const scared = sp > 3.2 || egg.fear > 0;
  const hurt = egg.cracks > 0 && !scared;
  const blink = egg.home || (!scared && Math.sin(t * 1.3 + egg.seed) > 0.985); // at home: content, eyes shut in happy arcs
  const eyeY = 0.03, ex = 0.082, ink = egg.stone > 0 ? '#1c1a18' : '#2a1a10';
  ctx.lineCap = 'round';
  for (const sx of [-ex, ex]) {
    if (blink) {
      ctx.strokeStyle = ink; ctx.lineWidth = 0.02;
      ctx.beginPath(); ctx.arc(sx, eyeY + 0.02, 0.04, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
      continue;
    }
    const rx = scared ? 0.05 : 0.043, ry = scared ? 0.066 : 0.056, cx = sx + look.x, cy = eyeY + look.y;
    if (scared) { ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(cx, cy, rx + 0.014, ry + 0.014, 0, 0, TAU); ctx.fill(); }
    ctx.fillStyle = ink;
    ctx.beginPath(); ctx.ellipse(cx, cy, scared ? rx * 0.8 : rx, scared ? ry * 0.8 : ry, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(cx - 0.014 - look.x * 0.4, cy + 0.02 - look.y * 0.4, scared ? 0.014 : 0.017, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 0.016, cy - 0.022, 0.007, 0, TAU); ctx.fill();
    if (hurt) { // worried brows
      ctx.strokeStyle = ink; ctx.lineWidth = 0.018;
      ctx.beginPath(); ctx.moveTo(sx - Math.sign(sx) * 0.035, eyeY + 0.105); ctx.lineTo(sx + Math.sign(sx) * 0.03, eyeY + 0.082); ctx.stroke();
    }
  }
  // cheeks
  ctx.fillStyle = egg.stone > 0 ? 'rgba(255,150,140,0.25)' : 'rgba(255,105,110,0.42)';
  ctx.beginPath();
  ctx.ellipse(-0.135, -0.04, 0.036, 0.026, 0, 0, TAU);
  ctx.ellipse(0.135, -0.04, 0.036, 0.026, 0, 0, TAU);
  ctx.fill();
  // mouth
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = 0.018;
  ctx.beginPath();
  if (egg.curse > 0) { /* the curse overlay draws its own grin */ }
  else if (scared) {
    ctx.ellipse(0, -0.075, 0.03, 0.04, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e8606a'; ctx.beginPath(); ctx.ellipse(0, -0.092, 0.018, 0.016, 0, 0, TAU); ctx.fill();
  } else if (hurt) { ctx.moveTo(-0.036, -0.066); ctx.quadraticCurveTo(-0.018, -0.046, 0, -0.062); ctx.quadraticCurveTo(0.018, -0.078, 0.036, -0.058); ctx.stroke(); }
  else if (egg.home) { ctx.arc(0, -0.012, 0.055, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); }
  else { ctx.arc(0, -0.022, 0.045, Math.PI * 1.22, Math.PI * 1.78); ctx.stroke(); }
  ctx.restore();
}

export function drawEggMult(ctx, egg, k, font) {
  // multiplier painted on the egg belly, screen-space-sized text inside the shell
  if (egg.mult <= 1) return;
  const p = egg.body.getPosition();
  ctx.save();
  ctx.translate(p.x, p.y - 0.15);
  ctx.scale(1 / k, -1 / k);
  const s = Math.max(10, Math.min(16, k * 0.16));
  ctx.font = `${s}px ${font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#6b3a00';
  ctx.strokeText('x' + egg.mult, 0, 0);
  ctx.fillStyle = '#ffd23f';
  ctx.fillText('x' + egg.mult, 0, 0);
  ctx.restore();
}

// o: { k (px per m: the egg sprites' scale), mid() (draws the live eggs over the basket, in world space, between the eggs
// at home and the front wall) }
export function drawNest(ctx, sim, theme, t, savedCount, drops = null, now = 0, o = {}) {
  const p = sim.nest.getPosition();
  const w = sim.nestW / 2;
  // a richer, deeper straw than the palette's flat tone, so the nest holds its own against the ground at phone size
  const straw = mix(theme?.palette?.nestStraw || '#c9a24a', '#d08a1c', 0.42);
  const dk = mix(straw, '#3a1a02', 0.66), line = mix(straw, '#241002', 0.86), lt = lighten(straw, 0.42);
  // a new egg at home weighs the basket down for a moment: it dips and springs back (render only)
  let dip = 0;
  if (drops && savedCount > 0) { const D = drops[Math.min(4, savedCount) - 1], age = D ? now - D.t0 : 9; if (age < 0.6) dip = -0.06 * Math.sin(Math.min(1, age / 0.6) * Math.PI) * Math.exp(-age * 3); }
  const nestXf = () => {
    ctx.translate(p.x, p.y + dip);
    // a moving basket leans a touch into its travel and settles when it stops (render only)
    const vx = sim.nest.getLinearVelocity().x, sk = clamp(-vx * 0.035, -0.06, 0.06); if (sk) ctx.transform(1, 0, sk, 1, 0, 0);
  };
  ctx.save();
  nestXf();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // 2026-11-20 speed: the straw is painted once into two stamps (behind and in front of the saved eggs), see stamp.js
  const NK = straw + '|' + w.toFixed(3), BX0 = -w - 0.5, BX1 = w + 0.5, BY0 = -0.2, BY1 = 0.78;
  const nestBack = (ctx) => {
  // contact shadow on the ground
  ctx.fillStyle = 'rgba(10,6,14,0.24)';
  ctx.beginPath(); ctx.ellipse(0.05, -0.03, w + 0.32, 0.1, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(10,6,14,0.34)';
  ctx.beginPath(); ctx.ellipse(0.02, -0.02, w * 0.82, 0.06, 0, 0, TAU); ctx.fill();
  // the hollow: the back of the rim (in shade) and the dark inside, darkest at the front lip
  ctx.beginPath(); ctx.ellipse(0, 0.47, w + 0.1, 0.13, 0, 0, TAU);
  ctx.strokeStyle = line; ctx.lineWidth = 0.19; ctx.stroke();
  ctx.strokeStyle = mix(straw, dk, 0.62); ctx.lineWidth = 0.14; ctx.stroke();
  ctx.strokeStyle = mix(straw, dk, 0.3, 0.8); ctx.lineWidth = 0.03;
  ctx.beginPath(); ctx.ellipse(0, 0.5, w + 0.1, 0.13, 0, 0.12, Math.PI - 0.12); ctx.stroke(); // light catching the back rim's top
  const hg = ctx.createLinearGradient(0, 0.6, 0, 0.34);
  hg.addColorStop(0, mix(straw, '#1a0c02', 0.72)); hg.addColorStop(1, mix(straw, '#090402', 0.93));
  ctx.beginPath(); ctx.ellipse(0, 0.47, w + 0.1, 0.13, 0, 0, TAU);
  ctx.fillStyle = hg; ctx.fill();
  };
  if (!o.frontOnly && !stamp(ctx, 'nest:back:' + NK, NK, BX0, BY0, BX1, BY1, nestBack)) nestBack(ctx); // (frontOnly: just the front wall, again over eggs drawn since: the level card)
  // the eggs at home: the real eggs (skin, kind, cracks), sitting in the straw with their lower part behind the front wall
  if (!o.frontOnly) drawHomeEggs(ctx, sim, savedCount, drops, now, t, o.k || 60);
  if (o.mid) { ctx.restore(); o.mid(); ctx.save(); nestXf(); } // live eggs over / in the basket: behind the front wall too
  const nestFront = (ctx) => {
  // bowl: lit from the top-left, falling into shade underneath
  const bowl = () => {
    ctx.beginPath();
    ctx.moveTo(-w - 0.13, 0.5);
    ctx.bezierCurveTo(-w - 0.1, 0.1, -w * 0.55, -0.05, 0, -0.05);
    ctx.bezierCurveTo(w * 0.55, -0.05, w + 0.1, 0.1, w + 0.13, 0.5);
    ctx.quadraticCurveTo(0, 0.36, -w - 0.13, 0.5);
    ctx.closePath();
  };
  bowl();
  ctx.strokeStyle = line; ctx.lineWidth = 0.05; ctx.stroke();
  ctx.fillStyle = dk;
  ctx.fill();
  ctx.save();
  ctx.clip();
  // woven coils: four fat ropes of straw wound round the bowl, each one a herringbone of strands, the gaps between
  // them in deep shade. Lower coils turn away from the light.
  const W2 = w + 0.2, rows = 4, rh = 0.118;
  const cy = (j, x) => 0.405 - j * rh - 0.075 + 0.085 * (x / W2) * (x / W2) + 0.02 * j * (x / W2) * (x / W2);
  for (let j = 0; j < rows; j++) {
    const body = mix(lighten(straw, 0.1), dk, j * 0.2), hi = mix(lt, straw, j * 0.22), lo = mix(dk, '#1c0c02', 0.35);
    const run = (dy) => { ctx.beginPath(); for (let i = 0; i <= 24; i++) { const x = -W2 + (2 * W2 * i) / 24; if (i) ctx.lineTo(x, cy(j, x) + dy); else ctx.moveTo(x, cy(j, x) + dy); } };
    run(0); ctx.strokeStyle = body; ctx.lineWidth = rh - 0.024; ctx.lineCap = 'butt'; ctx.stroke();
    run(0.03); ctx.strokeStyle = mix(hi, body, 0.35, 0.8); ctx.lineWidth = 0.03; ctx.stroke(); // each coil is round: lit crown
    run(-0.036); ctx.strokeStyle = mix(lo, body, 0.3, 0.7); ctx.lineWidth = 0.026; ctx.stroke(); // and a shaded belly
    // strands: slanted one way on this coil, the other way on the next
    const dir = j % 2 ? 1 : -1, st = 0.088, h2 = rh * 0.36;
    ctx.lineCap = 'round';
    for (const [c, lw, off] of [[mix(lo, body, 0.15, 0.8), 0.026, 0], [mix(hi, '#fff6d8', 0.25, 0.85), 0.016, 0.02]]) {
      ctx.strokeStyle = c; ctx.lineWidth = lw;
      ctx.beginPath();
      for (let x = -W2 + (j % 2) * st * 0.5; x < W2; x += st) { const y = cy(j, x + off); ctx.moveTo(x + off - dir * 0.03, y - h2); ctx.lineTo(x + off + dir * 0.03, y + h2); }
      ctx.stroke();
    }
  }
  // form: shade under the rim's overhang, a dark underside, light on the left shoulder, shade on the right
  const g = ctx.createLinearGradient(0, 0.5, 0, -0.05);
  g.addColorStop(0, 'rgba(30,12,0,0.6)'); g.addColorStop(0.24, 'rgba(30,12,0,0.1)'); g.addColorStop(0.5, 'rgba(255,236,170,0.1)'); g.addColorStop(0.74, 'rgba(30,12,0,0.2)'); g.addColorStop(1, 'rgba(22,8,0,0.72)');
  ctx.fillStyle = g;
  ctx.fillRect(-w - 0.3, -0.1, 2 * w + 0.6, 0.7);
  const sd = ctx.createLinearGradient(-w, 0, w, 0);
  sd.addColorStop(0, 'rgba(255,240,180,0.26)'); sd.addColorStop(0.38, 'rgba(255,240,180,0)'); sd.addColorStop(0.62, 'rgba(40,16,0,0)'); sd.addColorStop(1, 'rgba(40,16,0,0.5)');
  ctx.fillStyle = sd;
  ctx.fillRect(-w - 0.3, -0.1, 2 * w + 0.6, 0.7);
  ctx.restore();
  // front of the rim: a fat twisted rope of straw, lit along its top-left
  const rim = (dy, a0 = Math.PI, a1 = TAU) => { ctx.beginPath(); ctx.ellipse(0, 0.47 + dy, w + 0.1, 0.13, 0, a0, a1); };
  ctx.lineCap = 'round';
  rim(0); ctx.strokeStyle = line; ctx.lineWidth = 0.215; ctx.stroke();
  rim(0); ctx.strokeStyle = straw; ctx.lineWidth = 0.165; ctx.stroke();
  ctx.lineCap = 'butt';
  rim(-0.045, Math.PI * 1.03, Math.PI * 1.97); ctx.strokeStyle = mix(dk, straw, 0.25, 0.75); ctx.lineWidth = 0.06; ctx.stroke();
  rim(0.035, Math.PI * 1.03, Math.PI * 1.97); ctx.strokeStyle = mix(lt, straw, 0.3, 0.85); ctx.lineWidth = 0.06; ctx.stroke();
  // the twist: slanted turns of the rope
  const tw = Math.round((w + 0.1) * 2 / 0.115);
  for (const [c, lw, off] of [[mix(dk, '#1c0c02', 0.3, 0.85), 0.03, 0], [mix(lt, '#fff6d8', 0.3, 0.8), 0.016, 0.022]]) {
    ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 1; i < tw; i++) {
      const a = Math.PI + (i / tw) * Math.PI, x = (w + 0.1) * Math.cos(a) + off, y = 0.47 + 0.13 * Math.sin(a);
      ctx.moveTo(x - 0.035, y + 0.062); ctx.lineTo(x + 0.035, y - 0.062);
    }
    ctx.stroke();
  }
  rim(0.062, Math.PI * 1.05, Math.PI * 1.62); ctx.strokeStyle = 'rgba(255,250,224,0.9)'; ctx.lineWidth = 0.026; ctx.lineCap = 'round'; ctx.stroke();
  // a few stray straws
  const stray = [[-w - 0.12, 0.44, -0.16, 0.1], [w + 0.1, 0.42, 0.17, 0.08], [-w * 0.6, 0.02, -0.14, -0.03], [w * 0.7, 0.05, 0.13, -0.02], [-w * 0.2, 0.56, -0.07, 0.1]];
  for (const pass of [0, 1]) {
    ctx.strokeStyle = pass ? lighten(straw, 0.35) : line; ctx.lineWidth = pass ? 0.022 : 0.05;
    ctx.beginPath();
    for (const [x, y, ddx, ddy] of stray) { ctx.moveTo(x, y); ctx.lineTo(x + ddx, y + ddy); }
    ctx.stroke();
  }
  };
  if (!stamp(ctx, 'nest:front:' + NK, NK, BX0, BY0, BX1, BY1, nestFront)) nestFront(ctx);
  ctx.restore();
}

// The eggs at home in the basket (nest-local frame: y up from the basket floor, x from its middle). Each is the egg
// itself (its skin, kind, cracks, gold) drawn through drawEgg's sprite cache with a content face: up to four side by side,
// the later ones tucked a little behind, the lower ~40 % behind the basket's front wall (drawn after this). A new one
// starts exactly where the live egg was saved (drops[i] = {x, y, a, t0}, nest-local) and settles into its place with a
// squash; the ones already there bob. gy -1 (underwater) mirrors it: the caller flips the frame.
const HOME_SLOT = [[-0.21, -0.1], [0.21, 0.12], [-0.6, -0.2], [0.6, 0.22]]; // x (at w 1.4), tilt
const HOME = new WeakMap(); // real egg -> its stand-in drawn at home (made once)
const HOME_V = { x: 0, y: 0 };
function homeEgg(e) {
  let h = HOME.get(e);
  if (!h) {
    const body = { p: { x: 0, y: 0 }, a: 0, getPosition() { return this.p; }, getAngle() { return this.a; }, getLinearVelocity() { return HOME_V; } };
    h = { body, home: 1, kind: e.kind, cracks: e.cracks || 0, seed: e.seed || 0, golden: e.golden, prize: e.prize, chick: e.chick, mult: 1 };
    HOME.set(e, h);
  }
  return h;
}
// 2026-12-17 (players: "when the chick lands in the basket ... it is turning into a flame chick immediately"): the
// stand-in at home copied only egg.chick, so drawEgg drew the classic chick with its power-ready sun crest (powU unset)
// for every kind. It now carries the chick's kind and whether its power is spent, and a kind chick is drawn by
// render/chicks.js (set by main.js: HOME_DRAW.egg = drawChickEgg; chicks.js imports this file, so not imported here).
export const HOME_DRAW = { egg: null };
export function drawHomeEggs(ctx, sim, savedCount, drops, now, t, k, depth = 0) {
  const n = Math.min(4, savedCount);
  if (!n) return;
  const w = sim.nestW / 2, f = clamp((w - 0.35) / 1.05, 0.62, 1.15), W = w + 0.13;
  const latest = drops && drops[n - 1] ? now - drops[n - 1].t0 : 9;
  for (let i = n - 1; i >= 0; i--) { // the later ones first: they sit a touch further back
    const S = sim.savedLog[i], e = S && sim.eggs.find((q) => q.id === S.id);
    if (!e) continue;
    const H = homeEgg(e), B = H.body, ds = (KIND_S[e.kind] || 1) * EGG_DRAW;
    H.id = e.id; H.chick = e.chick; H.chickKind = e.chickKind; H.powU = e.chick ? 1 : 0; H.saved = true; // (at home its power is the bank button's: no sun crest burning in the basket)
    const sx = HOME_SLOT[i][0] * f, s = sx / W, lip = depth || 0.5 - 0.07 * (1 - s * s) - 0.03; // the front rope's top edge here
    const sy = lip + 0.07 * ds + (i >= 2 ? 0.035 : 0), tilt = HOME_SLOT[i][1];
    const D = drops && drops[i], age = D ? now - D.t0 : 9;
    let x = sx, y = sy, a = tilt, sq = 0;
    if (age < 0.5) {
      const u = clamp(age / 0.3, 0, 1), e2 = u * u * (3 - 2 * u); // from where it was saved into its place
      x = D.x + (sx - D.x) * e2; y = D.y + (sy - D.y) * e2;
      const a0 = Math.atan2(Math.sin(D.a || 0), Math.cos(D.a || 0)); a = a0 + (tilt - a0) * e2;
      if (age > 0.22) sq = 0.14 * Math.sin(Math.PI * clamp((age - 0.22) / 0.2, 0, 1)) * Math.exp(-(age - 0.22) * 4);
    } else if (latest < 0.6 && i < n - 1) y -= 0.035 * Math.sin(Math.PI * clamp((latest - 0.18) / 0.32, 0, 1)) * (1 - 0.3 * i); // nudged by the new one
    B.p.x = x; B.p.y = y; B.a = a;
    if (sq) { ctx.save(); ctx.translate(x, y - 0.28 * ds); ctx.scale(1 + sq * 0.7, 1 - sq); ctx.translate(-x, -(y - 0.28 * ds)); }
    if (!(H.chick && H.chickKind && H.chickKind !== 'peck' && HOME_DRAW.egg && HOME_DRAW.egg(ctx, H, t, k))) drawEgg(ctx, H, t, k);
    if (sq) ctx.restore();
  }
}

export function drawPortal(ctx, x, y, t, out) {
  const c1 = out ? '#ff9a3c' : '#7c5cff';
  const c2 = out ? '#ffd27a' : '#45d3ff';
  ctx.save();
  ctx.translate(x, y);
  // 2026-11-20 speed (perf87: one portal was ~63 canvas calls a frame, 378 on level 20): the well and its spiral only
  // turn, so they are one stamp drawn rotated; the rim is a still stamp; only the riding sparks are drawn live
  const spin = (out ? -1 : 1) * t * 2.6;
  ctx.rotate(spin);
  const well = (c) => portalWell(c, 0, out, c1, c2);
  if (!stamp(ctx, out ? 'portal:well:o' : 'portal:well:i', 1, -0.47, -0.47, 0.47, 0.47, well)) well(ctx);
  ctx.rotate(-spin);
  const rim = (c) => portalRim(c, out, c1, c2);
  if (!stamp(ctx, out ? 'portal:rim:o' : 'portal:rim:i', 1, -0.45, -0.45, 0.45, 0.45, rim)) rim(ctx);
  // sparks riding the rim
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 3; i++) {
    const an = (out ? 1 : -1) * t * 1.4 + (i * TAU) / 3, s = 0.016 + 0.01 * Math.sin(t * 7 + i * 2);
    ctx.beginPath(); ctx.arc(0.375 * Math.cos(an), 0.375 * Math.sin(an), s, 0, TAU); ctx.fill();
  }
  ctx.restore();
}
// the well: deep centre, a lit lip; spiral arms, fat at the rim and drawn to nothing at the centre (base: their turn)
function portalWell(ctx, base0, out, c1, c2) {
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 0.46);
  g.addColorStop(0, '#020108');
  g.addColorStop(0.5, out ? '#2a0f06' : '#140c2a');
  g.addColorStop(0.8, mix(c1, '#0a0618', 0.55));
  g.addColorStop(1, mix(c1, '#0a0618', 0.55, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 0.46, 0, TAU);
  ctx.fill();
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const base = base0 + (i * TAU) / 4;
    ctx.strokeStyle = i % 2 ? c1 : c2;
    let px0 = 0, py0 = 0;
    for (let s = 0; s <= 14; s++) {
      const f = s / 14;
      const rr = 0.35 * (1 - f) + 0.03;
      const an = base + f * 3.4;
      const qx = rr * Math.cos(an), qy = rr * Math.sin(an);
      if (s) { ctx.lineWidth = 0.062 * (1 - f) + 0.008; ctx.beginPath(); ctx.moveTo(px0, py0); ctx.lineTo(qx, qy); ctx.stroke(); }
      px0 = qx; py0 = qy;
    }
  }
}
// rim: a solid ring of light with a dark seat and a hot inner edge (lit from a fixed side: it does not turn)
function portalRim(ctx, out, c1, c2) {
  ctx.strokeStyle = 'rgba(8,4,20,0.75)'; ctx.lineWidth = 0.1;
  ctx.beginPath(); ctx.arc(0, 0, 0.375, 0, TAU); ctx.stroke();
  const rg = ctx.createLinearGradient(-0.3, 0.3, 0.3, -0.3);
  rg.addColorStop(0, lighten(c2, 0.5)); rg.addColorStop(0.5, c1); rg.addColorStop(1, darken(c1, 0.45));
  ctx.strokeStyle = rg; ctx.lineWidth = 0.062;
  ctx.beginPath(); ctx.arc(0, 0, 0.375, 0, TAU); ctx.stroke();
  ctx.strokeStyle = lighten(c2, 0.6, 0.9); ctx.lineWidth = 0.014;
  ctx.beginPath(); ctx.arc(0, 0, 0.39, Math.PI * 0.55, Math.PI * 1.0); ctx.stroke();
}

// 2026-11-16 (mykee: "portals appear but don't suck"): a swirl that only gives out orbs (entry = exit, no pull) is
// drawn as an orb spring, a golden fountain of light, so it never reads as a portal
export function drawOrbSpring(ctx, x, y, t) {
  ctx.save();
  ctx.translate(x, y);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 0.5);
  g.addColorStop(0, 'rgba(255,248,200,0.95)'); g.addColorStop(0.35, 'rgba(255,214,90,0.55)'); g.addColorStop(1, 'rgba(255,190,60,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 0.5, 0, TAU); ctx.fill();
  // a ring of light that breathes
  const br = 0.27 + 0.03 * Math.sin(t * 3);
  ctx.strokeStyle = 'rgba(255,236,150,0.95)'; ctx.lineWidth = 0.04;
  ctx.beginPath(); ctx.arc(0, 0, br, 0, TAU); ctx.stroke();
  // sparkles rising out of it (y up in world space)
  for (let i = 0; i < 6; i++) {
    const ph = (t * 0.6 + i / 6) % 1, a = i * 2.4, rx = Math.cos(a) * 0.18 * (1 - ph);
    const sz = 0.05 * Math.sin(Math.PI * ph);
    ctx.fillStyle = `rgba(255,250,215,${0.9 * Math.sin(Math.PI * ph)})`;
    ctx.save(); ctx.translate(rx, 0.1 + ph * 0.55); ctx.rotate(t * 2 + i);
    ctx.beginPath(); for (let k = 0; k < 8; k++) { const r = k % 2 ? sz * 0.35 : sz, an = (k * Math.PI) / 4; ctx.lineTo(Math.cos(an) * r, Math.sin(an) * r); } ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}
// a real portal: a dotted trail of light runs from the entry to its exit, so the player sees where an egg will go
export function drawPortalLink(ctx, pt, t) {
  const dx = pt.bx - pt.ax, dy = pt.by - pt.ay, L = Math.hypot(dx, dy);
  if (L < 0.5) return;
  const nx = -dy / L, ny = dx / L, bend = Math.min(1.2, L * 0.2);
  const mx = (pt.ax + pt.bx) / 2 + nx * bend, my = (pt.ay + pt.by) / 2 + ny * bend;
  const n = Math.max(8, Math.round(L / 0.35));
  for (let i = 1; i < n; i++) {
    const f = ((i + t * 1.6) % n) / n, u = 1 - f;
    const x = u * u * pt.ax + 2 * u * f * mx + f * f * pt.bx, y = u * u * pt.ay + 2 * u * f * my + f * f * pt.by;
    const a = 0.7 * Math.sin(Math.PI * f);
    ctx.fillStyle = f < 0.5 ? `rgba(170,150,255,${a})` : `rgba(255,190,110,${a})`;
    ctx.beginPath(); ctx.arc(x, y, 0.06, 0, TAU); ctx.fill();
  }
}

export function drawBomb(ctx, bomb, t) {
  const b = bomb.body, p = b.getPosition(), A = b.getAngle();
  const fl = bomb.lit ? 0.04 + 0.12 * Math.max(0, bomb.fuse / 2.5) : 0.16;
  ctx.save();
  ctx.translate(p.x, p.y);
  // contact shadow
  ctx.fillStyle = 'rgba(8,4,12,0.3)';
  ctx.beginPath(); ctx.ellipse(0.03, -0.19, 0.19, 0.06, 0, 0, TAU); ctx.fill();
  // cap and fuse turn with the body
  ctx.save();
  ctx.rotate(A);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#3a2410'; ctx.lineWidth = 0.05;
  ctx.beginPath(); ctx.moveTo(0, 0.23); ctx.quadraticCurveTo(0.05, 0.23 + fl * 0.6, 0.08, 0.23 + fl); ctx.stroke();
  ctx.strokeStyle = '#e2c08a'; ctx.lineWidth = 0.028; ctx.stroke();
  ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 0.028; ctx.setLineDash([0.015, 0.03]); ctx.lineCap = 'butt'; ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#15171c';
  ctx.beginPath(); ctx.roundRect(-0.075, 0.15, 0.15, 0.1, 0.02); ctx.fill();
  ctx.fillStyle = '#5b6370';
  ctx.beginPath(); ctx.roundRect(-0.06, 0.165, 0.12, 0.07, 0.015); ctx.fill();
  ctx.fillStyle = '#a9b3c2';
  ctx.fillRect(-0.05, 0.205, 0.04, 0.02);
  ctx.restore();
  // body: a heavy iron ball, lit from the top-left
  ctx.beginPath();
  ctx.arc(0, 0, 0.2, 0, TAU);
  ctx.strokeStyle = '#07080b'; ctx.lineWidth = 0.035; ctx.stroke();
  const g = ctx.createRadialGradient(-0.075, 0.085, 0.01, -0.02, 0.02, 0.22);
  g.addColorStop(0, '#8b94a6');
  g.addColorStop(0.35, '#3b414d');
  g.addColorStop(0.8, '#15171d');
  g.addColorStop(1, '#2a2f3a');
  ctx.fillStyle = g;
  ctx.fill();
  if (bomb.lit && Math.sin(t * (12 + (2.5 - bomb.fuse) * 10)) > 0) {
    ctx.fillStyle = 'rgba(255,60,40,0.55)';
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.save(); ctx.translate(-0.085, 0.095); ctx.rotate(0.75); ctx.beginPath(); ctx.ellipse(0, 0, 0.022, 0.05, 0, 0, TAU); ctx.fill(); ctx.restore();
  ctx.strokeStyle = 'rgba(150,170,210,0.5)'; ctx.lineWidth = 0.016;
  ctx.beginPath(); ctx.arc(0, 0, 0.17, -Math.PI * 0.42, -Math.PI * 0.05); ctx.stroke();
  ctx.restore();
  return { x: p.x + 0.08 * Math.cos(A), y: p.y + 0.23 + fl };
}

export function drawRock(ctx, rock, theme) {
  const b = rock.body, p = b.getPosition(), A = b.getAngle();
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.fillStyle = 'rgba(8,4,12,0.28)';
  ctx.beginPath(); ctx.ellipse(0.03, -rock.s * 0.85, rock.s * 0.95, rock.s * 0.28, 0, 0, TAU); ctx.fill();
  ctx.rotate(A);
  const path = () => { ctx.beginPath(); rock.pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.closePath(); };
  path();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#23262b'; ctx.lineWidth = 0.05; ctx.stroke();
  ctx.fillStyle = '#7f858e';
  ctx.fill();
  // facets: each face of the boulder takes the light by the way it points (world top-left)
  const lx = LIGHT.x * Math.cos(-A) - LIGHT.y * Math.sin(-A), ly = LIGHT.x * Math.sin(-A) + LIGHT.y * Math.cos(-A), n = rock.pts.length;
  let cx = 0, cy = 0;
  for (const q of rock.pts) { cx += q.x / n; cy += q.y / n; }
  cx += lx * rock.s * 0.18; cy += ly * rock.s * 0.18;
  for (let i = 0; i < n; i++) {
    const q0 = rock.pts[i], q1 = rock.pts[(i + 1) % n], mx = (q0.x + q1.x) / 2 - cx, my = (q0.y + q1.y) / 2 - cy, d = (mx * lx + my * ly) / (Math.hypot(mx, my) || 1);
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(q0.x, q0.y); ctx.lineTo(q1.x, q1.y); ctx.closePath();
    ctx.fillStyle = d > 0 ? `rgba(255,255,255,${(0.42 * d).toFixed(3)})` : `rgba(10,12,22,${(-0.5 * d).toFixed(3)})`;
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(30,32,38,0.35)'; ctx.lineWidth = 0.012;
  ctx.beginPath();
  for (let i = 0; i < n; i += 2) { ctx.moveTo(cx, cy); ctx.lineTo(rock.pts[i].x, rock.pts[i].y); }
  ctx.stroke();
  ctx.restore();
}

export function drawDebris(ctx, d, theme) {
  const b = d.body, p = b.getPosition();
  const t = Math.min(1, d.life / 0.6);
  ctx.save();
  ctx.globalAlpha = t;
  ctx.translate(p.x, p.y);
  ctx.rotate(b.getAngle());
  ctx.beginPath();
  d.verts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
  ctx.closePath();
  let fill = '#f3e8d2', stroke = 'rgba(90,64,40,0.8)';
  if (d.kind === 'shell') { fill = d.golden ? '#ffd34d' : '#f3e8d2'; }
  else if (d.kind === 'char') { fill = '#2a1a10'; stroke = '#ff6a1a'; }
  else if (d.kind === 'thorn') { fill = theme?.palette?.thorn || '#3a2a2a'; stroke = '#000'; }
  else { const c = MAT_COLORS[d.mat] || theme?.palette?.ring || DEFAULT_RING; fill = c.base; stroke = c.dark; }
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 0.014;
  ctx.stroke();
  ctx.restore();
}

// The fuse: a rope circling the vault that burns down. v4: on a shaped vault (ring = the outer ring) it hugs the shape.
export const FUSE_TIP = { x: 0, y: 0 }; // where the spark was last drawn (world units): the fuse intro links it to the timer
const FUSE_LOOP = new WeakMap(); // ring -> { off, p }: the fuse's track round a shaped ring, in the ring's frame
function fuseLoop(ring, off) {
  let F = FUSE_LOOP.get(ring);
  if (!F || F.off !== off) {
    const p = new Path2D(), n = 252;
    for (let i = 0; i < n; i++) { const [x, y] = ringPt(ring, (TAU * i) / n, off); if (i) p.lineTo(x, y); else p.moveTo(x, y); }
    p.closePath();
    FUSE_LOOP.set(ring, (F = { off, p }));
  }
  return F.p;
}
export function drawFuse(ctx, R, frac, t, fx, ring) {
  const start = Math.PI / 2;
  const end = start + TAU * frac;
  const shaped = ring && ring.prof, A = shaped ? ring.body.getAngle() : 0, off = shaped ? ring.r + RING_TH / 2 + (R - ringReach(ring)) : 0;
  const at = (wa) => { if (!shaped) return [R * Math.cos(wa), R * Math.sin(wa)]; const [x, y] = ringPt(ring, wa - A, off); return [x * Math.cos(A) - y * Math.sin(A), x * Math.sin(A) + y * Math.cos(A)]; };
  const path = (a0, a1) => {
    ctx.beginPath();
    if (!shaped) { ctx.arc(0, 0, R, a0, a1); return; }
    const n = Math.max(2, Math.ceil((a1 - a0) * 40));
    for (let i = 0; i <= n; i++) { const [x, y] = at(a0 + ((a1 - a0) * i) / n); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
  };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 0.09;
  // 0.8.15 speed: round a shaped vault the track was ~250 ring points worked out again every frame, and the burnt part
  // twice more. The whole track is one outline in the ring's own frame, built once per ring and turned with it; the
  // burnt part is built once a frame and stroked twice (a stroke leaves the path in place).
  const loop = shaped && typeof Path2D !== 'undefined' ? fuseLoop(ring, off) : null;
  if (loop) { ctx.rotate(A); ctx.stroke(loop); ctx.rotate(-A); }
  else { path(start, start + TAU); ctx.stroke(); }
  if (frac > 0) {
    ctx.strokeStyle = frac < 0.2 ? '#ff5a3c' : '#e9d3a1';
    ctx.lineWidth = 0.06;
    path(start, end);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(120,80,30,0.7)';
    ctx.lineWidth = 0.015;
    ctx.setLineDash([0.06, 0.06]);
    ctx.stroke();
    ctx.setLineDash([]);
    const [x, y] = at(end);
    FUSE_TIP.x = x; FUSE_TIP.y = y;
    if (fx && Math.random() < 0.7) {
      fx.add({ x, y, vx: (Math.random() - 0.5) * 2.5, vy: Math.random() * 2.5, g: 5, life: 0.3 + Math.random() * 0.2, size: 0.02, color: '#ffd34d', type: 'spark' });
    }
    ctx.fillStyle = '#ffef9a';
    ctx.beginPath();
    ctx.arc(x, y, 0.05 + 0.015 * Math.sin(t * 30), 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

export { eggPath };

// Drop guide on the outermost ring: a chevron under each low gap, green when an egg falling
// out of it would land in the nest, faint white when it would miss.
export function drawDropGuide(ctx, ring, nestX, nestW, t) {
  const ang = ring.body.getAngle();
  for (const g of ring.gaps) {
    if ((g.curtain && g.curtain.alive) || g.grate) continue; // v3: not a way down for most eggs
    const th = ang + g.a;
    const s = Math.sin(th), c = Math.cos(th);
    if (s > -0.25) continue;
    const [gx, gy] = ringPt(ring, g.a, ring.r), x = gx * Math.cos(ang) - gy * Math.sin(ang);
    const over = Math.abs(x - nestX) < nestW / 2 - 0.12;
    const [lx, ly] = ringPt(ring, g.a, ring.r + 0.3), px = lx * Math.cos(ang) - ly * Math.sin(ang), py = lx * Math.sin(ang) + ly * Math.cos(ang);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(th - Math.PI / 2);
    const pulse = over ? 0.8 + 0.2 * Math.sin(t * 6) : 0.55;
    ctx.globalAlpha = pulse;
    ctx.fillStyle = over ? '#6dff6a' : '#ff8a7a';
    ctx.strokeStyle = 'rgba(20,40,10,0.8)';
    ctx.lineWidth = 0.035;
    for (const off of [0, 0.17]) {
      ctx.beginPath();
      ctx.moveTo(-0.18, off);
      ctx.lineTo(0, off + 0.15);
      ctx.lineTo(0.18, off);
      ctx.lineTo(0, off + 0.07);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
}

// Falling embers and the lightning warning flicker.
export function drawEmber(ctx, m, t) {
  // a hot coal with a short glowing trail: it must read against any backdrop
  ctx.strokeStyle = 'rgba(255,140,40,0.45)';
  ctx.lineWidth = 0.09;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(m.x, m.y);
  ctx.lineTo(m.x - m.vx * 0.35, m.y - m.vy * 0.35);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(m.x, m.y, 0.14, 0, TAU);
  ctx.fillStyle = 'rgba(255,110,20,0.35)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(m.x, m.y, 0.08 + 0.012 * Math.sin(t * 20 + m.x * 7), 0, TAU);
  ctx.fillStyle = '#ffd24a';
  ctx.fill();
  ctx.strokeStyle = '#7a1e00';
  ctx.lineWidth = 0.018;
  ctx.stroke();
}
export function drawBoltWarn(ctx, x, y, t) {
  if (Math.sin(t * 30) < 0) return;
  ctx.beginPath();
  ctx.arc(x, y, 0.3, 0, TAU);
  boltStroke(ctx, 0.016, 1);
}

// ---------- predators (v3): barriers, snakes, eagle ----------
// All take the world-space ctx (meters, y up) and k = px per meter; art helpers draw in px, y down.
const pxSpace = (ctx, x, y, k, f) => { ctx.save(); ctx.translate(x, y); ctx.scale(1 / k, -1 / k); try { f(); } catch (e) { /* art never breaks the frame */ } ctx.restore(); };

// Wooden walls on channel floors, turning with their ring (G14). Venom splashes while one melts.
export function drawBarriers(ctx, sim, t, k) {
  for (const b of sim.barriers || []) {
    if (!b.alive) continue;
    const q = sim.barrierPoint(b, 0), a = q.a;
    ctx.save();
    ctx.translate(q.x, q.y);
    ctx.rotate(a + Math.PI / 2); // art up (-y) points at the vault centre
    ctx.scale(1 / k, -1 / k);
    drawBarrier(ctx, 0, 0, b.w * k * 1.25, b.h * k, t, b.melt, b.fire ? b.burn : 0);
    if (b.melt > 0) drawVenom(ctx, 0, -b.h * k * 0.55, 0.11 * k * (1 - 0.4 * b.melt), t, 1 - 0.5 * b.melt);
    ctx.restore();
  }
}

// Snakes: drawn by render/snake.js (body rig, face, states, entry).
export { drawSnakes, snAnim } from './snake.js';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// Eagle (G48). layer 'back' = its shadow on the vault (drawn under the eggs): faint and soft while it soars,
// sweeping onto the target and turning dark and sharp as it locks on; 'front' = the bird. Pose weights,
// wing beat, the turn-round and blinks are smoothed here per frame; the sim only says what it is doing.
const EA = { t: -1, ph: 0, w: {}, face: 1, turnT: 0, pitch: 0, roll: 0, blink: 2.5, feathers: [], phase: null, res: null, stars: 0, toes: 1, flapT: 0, smug: 0, shock: 0, mood: null };
const EASE = (u) => u * u * (3 - 2 * u);

function eagleShadowAt(ctx, sim, E, t, k) {
  const R = sim.outerR;
  let x, y, lock, alpha = 1;
  if (E.phase === 'warn') {
    // sweeps from under the bird over the rings onto the target, then holds it
    const u = EASE(clamp01(E.lk / 0.45)), a0 = Math.atan2(E.y, E.x), a1 = Math.atan2(E.ty, E.tx);
    const da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)), r0 = R * 0.7, r1 = Math.hypot(E.tx, E.ty);
    const a = a0 + da * u, r = r0 + (r1 - r0) * u;
    x = r * Math.cos(a); y = r * Math.sin(a);
    lock = 0.15 + 0.85 * EASE(clamp01((E.lk - 0.3) / 0.7));
  } else if (E.phase === 'dive' || (E.phase === 'strike' && E.res !== 'grab')) {
    x = E.dtx; y = E.dty; lock = 1;
  } else if (E.phase === 'circle' || E.phase === 'perch' || E.phase === 'up' || E.phase === 'enter') {
    if (E.y < R * 0.3) return; // only from above the vault
    const d = Math.hypot(E.x, E.y) || 1;
    x = (E.x / d) * R * 0.62; y = (E.y / d) * R * 0.62; lock = 0; alpha = E.phase === 'perch' ? 0 : 0.7;
  } else return;
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  pxSpace(ctx, x, y, k, () => drawEagleShadow(ctx, 0, 0, EAGLE_LEN * 1.45 * k * (1.15 - 0.15 * lock), -Math.PI / 2 + 0.15 * Math.sin(t * 0.9) * (1 - lock), lock, t));
  ctx.restore();
}

function eagleFeathers(ctx, dt, k) {
  const F = EA.feathers;
  for (let i = F.length - 1; i >= 0; i--) {
    const f = F[i];
    f.life -= dt;
    if (f.life <= 0) { F.splice(i, 1); continue; }
    // a loose feather flutters down: drag, a sideways sway, a slow tumble
    f.vx *= Math.exp(-dt * 2.5); f.vy = Math.max(-0.7, (f.vy - 6 * dt) * Math.exp(-dt * 2.5));
    f.x += (f.vx + Math.sin(f.age * 5 + f.s) * 0.5) * dt; f.y += f.vy * dt; f.age += dt; f.a += f.va * dt;
    pxSpace(ctx, f.x, f.y, k, () => {
      ctx.globalAlpha = Math.min(1, f.life / 0.5);
      ctx.rotate(f.a + Math.sin(f.age * 5 + f.s) * 0.5);
      const L = 0.2 * k * f.sz, W = L * 0.32;
      ctx.beginPath();
      ctx.moveTo(-L / 2, 0);
      ctx.quadraticCurveTo(-L * 0.1, -W, L / 2, -W * 0.15);
      ctx.quadraticCurveTo(L * 0.1, W, -L / 2, 0);
      ctx.fillStyle = f.c; ctx.fill();
      ctx.lineWidth = Math.max(0.8, L * 0.06); ctx.strokeStyle = '#3b2211'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-L * 0.62, 0); ctx.lineTo(L * 0.4, -W * 0.1); ctx.stroke();
    });
  }
}

export function drawEagleAt(ctx, sim, t, k, layer = 'front') {
  const E = sim.eagle;
  if (!E || E.phase === 'away') return;
  if (layer === 'back') { eagleShadowAt(ctx, sim, E, t, k); return; }
  const dt = clamp(t - EA.t, 0, 0.1);
  EA.t = t;
  const calm = isSpriteCalm(), R = sim.outerR;
  // what it is doing -> target pose weights, wing-beat rate
  let W, rate = 8.5;
  const ph = E.phase;
  if (ph !== EA.phase) {
    if ((ph === 'strike' && (E.res === 'slam' || E.res === 'bounce')) || (ph === 'dazed' && EA.phase !== 'strike')) {
      for (let i = 0; i < 6; i++) EA.feathers.push({ x: E.x, y: E.y, vx: (Math.sin(i * 2.4 + t) * 2.2), vy: 1 + (i % 3) * 0.7, a: i, va: (i % 2 ? 1 : -1) * (2 + i), life: 1.6 + (i % 3) * 0.4, age: 0, s: i * 1.7, sz: 0.8 + (i % 3) * 0.25, c: i % 3 ? '#8a5a2b' : '#fbf7ee' });
    }
    EA.phase = ph;
  }
  if (ph === 'warn') { W = { hover: 1 }; rate = 13; }
  else if (ph === 'dive') {
    // gathers itself (wings half up), tucks into the stoop, throws the talons forward at the very end
    const u = clamp01(1 - E.t / (E.dur || 1)), s = clamp01((u - 0.8) / 0.2), h = clamp01(1 - u / 0.25);
    W = { hover: h, dive: (1 - s) * (1 - h), strike: s }; rate = 6;
  } else if (ph === 'strike') { W = { strike: 1 }; rate = 6; }
  else if (ph === 'carry') { W = { carry: 1 }; rate = 10.5; }
  else if (ph === 'dazed') { W = { dazed: 1 }; rate = 0; }
  else if (ph === 'perch' || ph === 'gloat') {
    const d = Math.hypot(E.vx, E.vy);
    W = d > 1.2 ? { flap: 1 } : { perch: 1 }; rate = 11;
  } else {
    // soaring: glides, with a few strong beats when it climbs, speeds up or every few seconds
    const climb = E.vy > 0.5 || ph === 'enter' || ph === 'flee' || ph === 'up';
    if (climb) EA.flapT = 0.8;
    else if (Math.sin(t * 0.7) > 0.93) EA.flapT = Math.max(EA.flapT, 0.4);
    EA.flapT -= dt;
    const f = EA.flapT > 0 ? 1 : 0;
    W = { glide: 1 - f, flap: f }; rate = ph === 'flee' ? 13 : 9;
  }
  // frozen: a held pose (no wing beat, no blend, no blink); stunned: the sim's dazed phase, by lightning or a shock it zaps first
  const st = statusClock(sim, 'e', ph === 'dazed' ? (E.dk === 'frost' ? { k: 'ice', left: E.t } : { k: 'stun', zap: E.dk === 'bolt' || E.dk === 'shock' || E.dk === 'zap', left: E.t }) : null, t);
  const frozen = st && st.k === 'ice';
  const kw = frozen ? 0 : 1 - Math.exp(-dt * 8);
  for (const key of ['glide', 'flap', 'hover', 'dive', 'strike', 'carry', 'dazed', 'perch']) EA.w[key] = (EA.w[key] || 0) + ((W[key] || 0) - (EA.w[key] || 0)) * kw;
  if (!frozen) EA.ph += dt * rate * (calm ? 0.6 : 1);
  // facing, with a quick turn-round (squash through the middle) instead of a snap
  let want = E.face;
  if ((ph === 'strike' || ph === 'carry' && E.ct < 0.3) && Math.abs(E.mx - E.x) > 0.15) want = E.mx > E.x ? 1 : -1;
  if (want !== EA.face && EA.turnT <= 0) EA.turnT = 0.3;
  let turn = 0;
  if (EA.turnT > 0) {
    EA.turnT -= dt;
    const u = 1 - EA.turnT / 0.3;
    turn = 1 - Math.abs(1 - 2 * u);
    if (u >= 0.5) EA.face = want;
    if (EA.turnT <= 0) EA.face = want;
  }
  // body pitch follows the flight path (fully in a dive); in a strike it swings the talons at the target
  const sp = Math.hypot(E.vx, E.vy);
  let pitch = sp > 0.8 ? clamp(-Math.atan2(E.vy, Math.abs(E.vx)) * 0.65, -0.6, 0.75) : 0;
  if (ph === 'dive') pitch = clamp(-Math.atan2(E.vy, Math.abs(E.vx) + 0.01), -1.2, 1.25) * (1 - EA.w.strike);
  let grab = null, toes = null;
  const rel = (x, y) => ({ x: (x - E.x) * k, y: -(y - E.y) * k });
  if (ph === 'strike' || (ph === 'dive' && EA.w.strike > 0.3)) {
    grab = rel(E.mx, E.my);
    const ta = Math.atan2(grab.y, grab.x * EA.face); // talons point at the opening: the body pitches to bring them round
    pitch = clamp(ta - Math.PI / 4, -1.3, 1.0) * clamp01(EA.w.strike * 1.2);
    toes = ph === 'strike' && E.res === 'grab' ? clamp01(1 - (1 - E.t / 0.28) * 1.6) * 0.9 + 0.1 : 1;
  } else if (ph === 'carry') {
    if (E.carry === 'egg') {
      const egg = sim.eggs.find((e) => e.id === E.cid && e.alive);
      if (egg) { const p = egg.body.getPosition(); grab = rel(p.x, p.y + 0.22); }
    } else if (E.carry === 'snake') {
      const S = (sim.snakes || []).find((s) => s.id === E.cid - 1);
      if (S && S.carryX != null) grab = rel(S.carryX, S.carryY);
    } else if (E.carry === 'orb') grab = rel(E.x + E.face * 0.12, E.y - 0.3 * EAGLE_LEN);
    toes = 0.1;
  } else if ((ph === 'perch' || ph === 'gloat') && EA.w.perch > 0.5) {
    grab = rel(E.x + EA.face * 0.05, R + 0.02);
    toes = 0.25;
  }
  if (!frozen) {
    EA.pitch += (pitch - EA.pitch) * (1 - Math.exp(-dt * (ph === 'dive' || ph === 'strike' ? 14 : 5)));
    EA.roll += (clamp(E.bank, -1, 1) - EA.roll) * (1 - Math.exp(-dt * 4));
  }
  // turning round, it rolls through a bank (wings swing over) rather than flattening to a sliver
  const roll = clamp(EA.roll + turn * (EA.roll >= 0 ? 1 : -1), -1, 1);
  EA.stars += ((ph === 'dazed' ? 1 : 0) - EA.stars) * (1 - Math.exp(-dt * 6));
  // blink every few seconds, never while locked on
  EA.blink -= dt;
  if (EA.blink < -0.13) EA.blink = 2.2 + ((t * 7.3) % 1.8);
  const eye = frozen ? 0.5 : EA.blink < 0 && ph !== 'warn' && ph !== 'dive' ? 0.08 : 1;
  const gloat = ph === 'gloat' && E.scr ? 0.55 + 0.45 * Math.sin(t * 9) : 0;
  // 0.8.18 faces: smug while it carries off what it grabbed and while it gloats; a start of shock when a strike comes up
  // empty (slammed the ring, bounced off a shield or a decoy, the target slipped away), then a scowl as it climbs out
  const missed = E.res && E.res !== 'grab';
  if (ph === 'strike' || ph === 'carry' || ph === 'gloat' || ph === 'dive' || ph === 'warn') EA.mood = missed && ph === 'strike' ? 'miss' : ph === 'carry' || ph === 'gloat' ? 'smug' : null;
  const wantSmug = EA.mood === 'smug' && (ph === 'carry' || ph === 'gloat' || ph === 'up') ? 1 : 0, wantShock = EA.mood === 'miss' && (ph === 'strike' || ph === 'up') ? (ph === 'strike' ? 1 : 0.3) : 0;
  if (!frozen) { EA.smug += (wantSmug - EA.smug) * (1 - Math.exp(-dt * 7)); EA.shock += (wantShock - EA.shock) * (1 - Math.exp(-dt * (wantShock > EA.shock ? 18 : 4))); }
  eagleFeathers(ctx, dt, k);
  if (ph === 'carry' && E.carry === 'orb') pxSpace(ctx, E.x + E.face * 0.12, E.y - 0.3 * EAGLE_LEN - 0.12, k, () => drawOrb(ctx, E.ctype, 0, 0, 0.2 * k, t, true));
  const sz = EAGLE_LEN * k, tt = frozen ? st.hold : t, box = { x0: -1.3 * sz, y0: -1.2 * sz, x1: 1.3 * sz, y1: 1.2 * sz };
  // faces3: its eye on the egg it hunts (else the nearest): forward / down in its own frame
  let look = null; { let te = sim.eggs.find((e) => e.id === E.tid && e.alive && !e.saved), bd = 1e9; if (!te) for (const e of sim.eggs) { if (!e.alive || e.saved) continue; const p = e.body.getPosition(), d = Math.hypot(p.x - E.x, p.y - E.y); if (d < bd) { bd = d; te = e; } } if (te && ph !== 'carry') { const p = te.body.getPosition(), dx = (p.x - E.x) * EA.face, dy = E.y - p.y, l = Math.hypot(dx, dy) || 1, c = Math.cos(EA.pitch || 0), s2 = Math.sin(EA.pitch || 0); look = { x: (dx * c + dy * s2) / l, y: (dy * c - dx * s2) / l }; } }
  pxSpace(ctx, E.x, E.y, k, () => {
    statusDraw(ctx, box, (c) => drawEagle(c, 0, 0, sz, tt, { w: EA.w, phase: EA.ph, face: EA.face, turn, pitch: EA.pitch, roll, grab, toes, eye, stars: EA.stars, beak: gloat || null, smug: EA.smug, shock: EA.shock, look }), st, { off: Math.max(1, sz * 0.015), crys: Math.max(1, sz / 80) });
  });
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// ---------- v3 physics: drawing ----------
const KIND_S = { ostrich: 1.3, quail: 0.75, duck: 1 };
const SHRINK_S = P2.shrink.s;

// Run draw() in the art helpers' local y-down pixel space, at ring angle `ang` (radians, world) and radius
// rad: local +x runs along the ring counter-clockwise, local +y points out of the ring.
function onRing(ctx, k, rad, ang, draw) {
  ctx.save();
  ctx.translate(rad * Math.cos(ang), rad * Math.sin(ang));
  ctx.rotate(ang + Math.PI / 2);
  ctx.scale(1 / k, -1 / k);
  draw();
  ctx.restore();
}

// Ring extras: thorn curtains, grates, molten holes, one-way chevrons. ctx in world space (not rotated).
export function drawV3Ring(ctx, ring, k, t, theme, o = null) {
  const A = ring.body.getAngle(), r = ring.r;
  for (const g of ring.gaps) {
    if (g.grate) onRing(ctx, k, r, A + g.a, () => drawGrate(ctx, 0, 0, g.len * k, RING_TH * k, t));
    if (g.narrow) onRing(ctx, k, r, A + g.a, () => drawNarrowBar(ctx, g.len * k, RING_TH * k));
    const C = g.curtain;
    if (C && C.vine) { // v3.3 thorn vine: the same bramble as the curtain, creeping across, sealed, or burning back from its tip
      const burn = C.alive ? C.burn : 0, uE = (C.alive ? 1 : C.u) * (1 - burn * 0.85);
      if (uE > 0.02) onRing(ctx, k, r, A + g.a, () => drawThornCurtain(ctx, g.len * k, RING_TH * k, r * k, t, 0, { u: C.alive && !burn ? 1 : uE, warn: C.alive ? 0 : clamp01((C.u - 0.7) / 0.3), ember: burn > 0, calm: isSpriteCalm() }));
      continue;
    }
    if (C && (C.alive || C.burn < 1)) {
      onRing(ctx, k, r, A + g.a, () => drawThornCurtain(ctx, g.len * k, RING_TH * k, r * k, t, C.alive ? C.burn : 1, { hot: !!(o && o.hot), calm: isSpriteCalm() }));
      if (C.burning && C.alive) {
        // flames eat it from the bottom up
        const q = { x: r * Math.cos(A + g.a), y: r * Math.sin(A + g.a) };
        ctx.save();
        ctx.globalAlpha = 0.5 + 0.3 * Math.sin(t * 30);
        const gr = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, g.len * 0.7);
        gr.addColorStop(0, 'rgba(255,220,90,0.9)');
        gr.addColorStop(1, 'rgba(255,90,20,0)');
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.arc(q.x, q.y, g.len * 0.7, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }
  }
  // molten holes: runs of melted segments
  let run = null;
  const holes = [];
  for (const sg of ring.segs) {
    if (sg.melt > 0) { if (run && Math.abs(run.a1 - sg.a0) < 1e-4) { run.a1 = sg.a1; run.m = Math.max(run.m, sg.melt); run.v = run.v || sg.vh; run.bh = run.bh || sg.bh; } else holes.push((run = { a0: sg.a0, a1: sg.a1, m: sg.melt, v: sg.vh, bh: sg.bh })); }
    else run = null;
  }
  for (const h of holes) {
    if (h.bh > 0) { mendHole(ctx, ring, k, r, A, h, t, ringColors(ring, theme)); continue; }
    onRing(ctx, k, r, A + (h.a0 + h.a1) / 2, () => drawMeltHole(ctx, 0, 0, (h.a1 - h.a0) * r * k, RING_TH * k, t, Math.min(1, h.m / 5), !!h.v));
  }
  // one-way chevrons on the solid parts, every ~1.3 m
  if (ring.oneway) {
    const n = Math.max(3, Math.round((TAU * r) / 1.3));
    for (let i = 0; i < n; i++) {
      const la = (i / n) * TAU + 0.2;
      if (!liveAtV3(ring, la)) continue;
      onRing(ctx, k, r, A + la, () => drawOneWayMark(ctx, 0, 0, RING_TH * k * 1.25, ring.oneway, t));
    }
  }
}
// ostrich levels: a gap too narrow for the big egg gets an iron bar across its middle (small eggs slip past it)
function drawNarrowBar(ctx, len, th) {
  const h = Math.max(3, th * 0.32);
  ctx.fillStyle = '#3b3f47';
  ctx.strokeStyle = '#15171b';
  ctx.lineWidth = Math.max(1, th * 0.08);
  ctx.beginPath();
  ctx.rect(-len / 2 - 2, -h / 2, len + 4, h);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#c9ced6';
  for (const x of [-len * 0.3, 0, len * 0.3]) { ctx.beginPath(); ctx.arc(x, 0, h * 0.28, 0, TAU); ctx.fill(); }
}
// 2026-12-18 (mykee: on the laser levels "the healing was not properly shown ... greenish kind of a thing that was melted
// away ... directly show that the rings are getting healed back"): a beam's cut is a clean open slot for its first half;
// then the ring grows back into it from both cut ends in its own colours (two slabs creeping toward the middle, their
// fronts glowing white with sparks) until it is whole; a faint outline shows the ring's shape across the slot meanwhile.
function mendHole(ctx, ring, k, r, A, h, t, col) {
  const ro = r + RING_TH / 2, ri = r - RING_TH / 2, px = 1 / k, a0 = A + h.a0, a1 = A + h.a1, span = a1 - a0;
  const left = clamp01(h.m / h.bh), grow = clamp01((0.6 - left) / 0.6), e = grow * grow * (3 - 2 * grow); // 0 open .. 1 whole
  ctx.save();
  ctx.beginPath(); ctx.arc(0, 0, ro, a0, a1); ctx.arc(0, 0, ri, a1, a0, true); ctx.closePath();
  ctx.setLineDash([RING_TH * 0.35, RING_TH * 0.3]); ctx.lineWidth = Math.max(px, RING_TH * 0.06); ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.stroke(); ctx.setLineDash([]);
  if (e > 0) {
    const reach = (span / 2) * e;
    for (const [b0, b1] of [[a0, a0 + reach], [a1 - reach, a1]]) {
      ctx.beginPath(); ctx.arc(0, 0, ro, b0, b1); ctx.arc(0, 0, ri, b1, b0, true); ctx.closePath();
      const g = ctx.createRadialGradient(0, 0, ri, 0, 0, ro); g.addColorStop(0, col.dark); g.addColorStop(0.5, col.base); g.addColorStop(1, col.light);
      ctx.fillStyle = g; ctx.fill();
    }
    if (e < 1) for (const fa of [a0 + reach, a1 - reach]) { // the growing fronts: a white-hot seam and a few sparks
      const mx = Math.cos(fa) * (ro + ri) / 2, my = Math.sin(fa) * (ro + ri) / 2, th = (ro - ri);
      const gl = ctx.createRadialGradient(mx, my, 0, mx, my, th * 1.1); gl.addColorStop(0, 'rgba(255,255,255,0.95)'); gl.addColorStop(0.4, 'rgba(255,246,190,0.6)'); gl.addColorStop(1, 'rgba(255,246,190,0)');
      ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(mx, my, th * 1.1, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(1.5 * px, th * 0.12); ctx.beginPath(); ctx.moveTo(Math.cos(fa) * ri, Math.sin(fa) * ri); ctx.lineTo(Math.cos(fa) * ro, Math.sin(fa) * ro); ctx.stroke();
      for (let i = 0; i < 4; i++) { const q = (t * 2.2 + i * 0.25) % 1, an = fa + (i % 2 ? 1 : -1) * 0.04 * q, rr = (ri + ro) / 2 + (i - 1.5) * th * 0.3 * q; ctx.globalAlpha = 1 - q; ctx.fillStyle = '#fff6c0'; ctx.beginPath(); ctx.arc(Math.cos(an) * rr, Math.sin(an) * rr + q * th * 0.8, Math.max(px, th * 0.07), 0, TAU); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
}
function liveAtV3(ring, a) {
  a = ((a % TAU) + TAU) % TAU;
  for (const s of ring.segs) if (s.alive && !(s.melt > 0) && ((a >= s.a0 && a < s.a1) || (a + TAU >= s.a0 && a + TAU < s.a1))) return true;
  return false;
}

// Lava rocks: a target mark on the ring while one flies in (fair warning), the rock growing as it
// comes out of the backdrop, then sitting on the ring glowing.
// 0.8.19 (aggroB) a volcano bomb's marked section: the stretch of ring that will go red-hot glows and pulses, ringed by a bright
// line, from the rumble until it lands (u 0..1 through the tell). Also the salamander boss's volley marks (render/boss.js).
export function drawLavaMark(ctx, sim, ri, la, len, u, t, calm, venom = false) {
  const ring = sim.rings[ri];
  if (!ring) return;
  const a = ring.body.getAngle() + la, half = len / (2 * ring.r), pulse = calm ? 0.6 : 0.5 + 0.5 * Math.sin(t * (8 + 10 * u));
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = venom ? `rgba(${90 + 40 * u},${210 - 30 * u},40,${0.45 + 0.35 * u})` : `rgba(255,${120 - 60 * u},30,${0.25 + 0.35 * u})`; ctx.lineWidth = RING_TH * 2.6;
  ctx.beginPath(); ctx.arc(0, 0, ring.r, a - half, a + half); ctx.stroke();
  ctx.strokeStyle = venom ? `rgba(170,255,${90 - 40 * u},${0.7 + 0.3 * pulse})` : `rgba(255,${200 - 80 * u},80,${0.55 + 0.4 * pulse})`; ctx.lineWidth = RING_TH * 1.25;
  ctx.beginPath(); ctx.arc(0, 0, ring.r, a - half, a + half); ctx.stroke();
  ctx.strokeStyle = venom ? `rgba(230,255,190,${0.5 + 0.5 * pulse})` : `rgba(255,240,190,${0.5 + 0.5 * pulse})`; ctx.lineWidth = Math.max(0.03, 2.5 / Math.max(1, ctx.getTransform().a || 1));
  for (const d of [-1, 1]) { ctx.beginPath(); ctx.arc(0, 0, ring.r + d * RING_TH * 1.3, a - half, a + half); ctx.stroke(); }
  ctx.restore();
}
// FURY (sim/fury.js): the wall spot a furious snake will spit at, marked in its venom's green for the whole rear-up and
// the glob's flight (the volcano's mark, the same shape: one look for "this spot of wall is about to melt")
export function drawFuryMarks(ctx, sim, t, calm) {
  for (const S of sim.snakes || []) {
    if (S.gone || !S.vsF || !(S.vsK >= 0)) continue;
    const sp = sim.spitPhase(S), u = sp ? (sp.fly < 0 ? 0.33 * sp.rear : 0.33 + 0.67 * Math.min(1, sp.fly)) : 0;
    drawLavaMark(ctx, sim, S.vsR, S.vsA, 0.95, u, t, calm, true);
  }
}
// a lava bomb: a big glowing rock with a flame tail along its path (dir: the way it flies)
function drawVolcBomb(ctx, x, y, dx, dy, k, t, calm) {
  const l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
  ctx.save();
  for (let j = 5; j >= 1; j--) { ctx.fillStyle = `rgba(255,${150 - j * 15},40,${0.5 - j * 0.08})`; ctx.beginPath(); ctx.arc(x - ux * j * 0.16, y - uy * j * 0.16, 0.26 - j * 0.03, 0, TAU); ctx.fill(); }
  const g = ctx.createRadialGradient(x, y, 0, x, y, 0.75);
  g.addColorStop(0, 'rgba(255,200,90,0.55)'); g.addColorStop(1, 'rgba(255,80,20,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 0.75, 0, TAU); ctx.fill();
  ctx.translate(x, y); ctx.scale(1 / k, -1 / k);
  drawLavaRock(ctx, 0, 0, 0.3 * k, calm ? 0 : t, 1);
  ctx.restore();
}
export function drawLavaRocks(ctx, sim, k, t, calm = false) {
  for (const R of sim.lavaRocks) {
    const ring = sim.rings[R.ri], q = sim.rockAt(R);
    if (R.v && (R.ph === 'rumble' || R.ph === 'fly')) { // 0.8.19 a volcano bomb: the mark, the crater's puff, the high arc
      const V = sim.volcXY || { x: R.x0, y: R.y0 }, fl = R.ph === 'fly' ? Math.min(1, R.t / 1.2) : 0, u = R.ph === 'rumble' ? 0.33 * Math.min(1, R.t / 0.6) : 0.33 + 0.67 * fl;
      drawLavaMark(ctx, sim, R.ri, R.la, 1.0, u, t, calm);
      if (R.ph === 'rumble' || fl < 0.25) { // the crater coughs: smoke and a glow
        const pu = R.ph === 'rumble' ? R.t / 0.6 : 1 + fl * 4;
        ctx.save();
        for (let j = 0; j < 4; j++) { const r = 0.35 + 0.3 * pu + j * 0.12; ctx.fillStyle = `rgba(70,45,40,${0.45 * Math.max(0, 1 - pu * 0.45)})`; ctx.beginPath(); ctx.arc(V.x + (j - 1.5) * 0.22, V.y + 0.2 + pu * 0.5 + j * 0.1, r, 0, TAU); ctx.fill(); }
        const g = ctx.createRadialGradient(V.x, V.y, 0, V.x, V.y, 1.1);
        g.addColorStop(0, `rgba(255,170,60,${0.6 * Math.min(1, pu)})`); g.addColorStop(1, 'rgba(255,80,20,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(V.x, V.y, 1.1, 0, TAU); ctx.fill();
        ctx.restore();
      }
      if (R.ph === 'fly') { // up out of the crater and down onto the mark: a high arc, slow at the top, fast at the end
        const top = Math.max(V.y, q.y) + 2.2, P = (f) => { const x = V.x + (q.x - V.x) * f, y0 = V.y + (q.y - V.y) * f; return { x, y: y0 + 4 * (top - (V.y + q.y) / 2) * f * (1 - f) }; };
        const a = P(fl), b = P(Math.max(0, fl - 0.04));
        drawVolcBomb(ctx, a.x, a.y, a.x - b.x, a.y - b.y, k, t, calm);
      }
      continue;
    }
    if (R.ph === 'fly') {
      const f = Math.min(1, R.t / 1.1);
      ctx.save();
      ctx.beginPath();
      ctx.arc(q.x, q.y, 0.42 - 0.15 * f, 0, TAU);
      ctx.fillStyle = `rgba(255,90,20,${0.12 + 0.18 * f})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(255,214,90,${0.6 + 0.4 * Math.sin(t * 16)})`;
      ctx.lineWidth = Math.max(3 / k, 0.035);
      ctx.setLineDash([0.08, 0.06]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      // smoke trail back toward where it came from
      ctx.strokeStyle = 'rgba(60,40,35,0.35)';
      ctx.lineWidth = 0.12 * (0.4 + 0.6 * f);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(R.x, R.y);
      ctx.lineTo(R.x + (R.x0 - R.x) * 0.15, R.y + (R.y0 - R.y) * 0.15 + 0.2);
      ctx.stroke();
      ctx.save();
      ctx.translate(R.x, R.y);
      ctx.scale(1 / k, -1 / k);
      drawLavaRock(ctx, 0, 0, 0.2 * k * (0.4 + 0.6 * f), t, 1);
      ctx.restore();
    } else {
      // sitting: the ring under it glows as it melts
      const heat = 1 - Math.min(1, R.t / 1.2) * 0.3;
      ctx.save();
      const gr = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, 0.6);
      gr.addColorStop(0, `rgba(255,150,40,${0.55 * heat})`);
      gr.addColorStop(1, 'rgba(255,80,20,0)');
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(q.x, q.y, 0.6, 0, TAU);
      ctx.fill();
      ctx.translate(q.x, q.y);
      ctx.scale(1 / k, -1 / k);
      drawLavaRock(ctx, 0, 0, 0.2 * k * (1 - 0.25 * Math.max(0, R.t - 0.8) / 0.4), t, heat);
      ctx.restore();
    }
    void ring;
  }
}

export function drawIcicles(ctx, sim, k, t) {
  for (const c of sim.icicles) {
    ctx.save();
    ctx.translate(c.x + (c.warn > 0 ? Math.sin(t * 50) * 0.015 : 0), c.y);
    if (c.warn > 0) {
      // shimmer before it drops
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(t * 25);
      ctx.strokeStyle = 'rgba(200,240,255,0.9)';
      ctx.lineWidth = Math.max(2 / k, 0.02);
      ctx.beginPath();
      ctx.arc(0, 0, 0.3, 0, TAU);
      ctx.stroke();
    }
    ctx.scale(1 / k, -1 / k);
    drawIcicle(ctx, 0, 0, 0.42 * k, t);
    ctx.restore();
  }
}

// Portal suction field (G18): faint spiral streaks turning in toward the mouth.
export function drawPortalPull(ctx, pt, t) {
  const R = pt.pull;
  if (!R) return;
  ctx.save();
  ctx.translate(pt.ax, pt.ay);
  const g = ctx.createRadialGradient(0, 0, 0.3, 0, 0, R);
  g.addColorStop(0, 'rgba(110,80,255,0.32)');
  g.addColorStop(1, 'rgba(110,80,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, TAU);
  ctx.fill();
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const ph = ((t * 0.7 + i / 6) % 1); // each streak spirals inward and fades in
    ctx.strokeStyle = `rgba(200,185,255,${0.85 * Math.sin(Math.PI * ph)})`;
    ctx.lineWidth = 0.035;
    ctx.beginPath();
    for (let s = 0; s <= 8; s++) {
      const f = s / 8, rr = R * (1 - ph) * (1 - f * 0.35) + 0.3 * ph, an = (i * TAU) / 6 + t * 1.6 + f * 0.9 + ph * 2.2;
      if (s) ctx.lineTo(rr * Math.cos(an), rr * Math.sin(an));
      else ctx.moveTo(rr * Math.cos(an), rr * Math.sin(an));
    }
    ctx.stroke();
  }
  ctx.restore();
}
