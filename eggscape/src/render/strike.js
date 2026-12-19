// Chick Strike powers: the six strike chicks, their flight, hits and effects, the HUD button and the intro picker.
// Rules: sim/strike.js. Data: data/strikes.js. One light top-left, cel bands (castkit form), thin same-hue lines.
// One rig for all six (the Frost Chick is the model): a just-hatched chick still wearing the top of its eggshell as a helmet.
// Each power dresses the shell and colours the chick, so they read apart by silhouette and colour:
//   freeze  ice blue, iced shell, icicles, a shard crest        thunder  storm yellow, scorched shell, two prongs and a spark
//   bomb    orange, a red firecracker casing, a lit fuse              decoy    cream, a nearly whole shell with eye-holes
//   tornado teal, a swirl of head feathers, a spiral crack      glue     purple, green goo dripping off the shell
// The three premium chicks (2026-11-16) wear the same shell, dressed up more, and carry a gold crown badge:
//   phoenix flame orange, a crest of live flame, a long burning tail   tock  brass, twin alarm bells, a clock-face shell, a wind-up key
//   bubble  sky blue with pink wings, a bubble wand, a bubble blown off the beak
// Chick art is drawn in px space, y down, centred on the body; s = the body height in px.
import { powerFx } from './powerfx.js'; // 0.8.21 fx821: each strike chick its own effect and sound
import { geckoAnchor } from './gecko15.js';
import { clamp, lerp, ss, hash, blinkAt, form, contact, bake } from './castkit.js';
import { boltStroke } from './status.js';
import { STRIKE, STRIKES, FLIGHT } from '../data/strikes.js';

import { hitBegin, hitRage, drawHitFx } from './strikehit.js';
import { premiumWorld, premiumEvent, drawPremiumBadge, flameTongue, cog, bubbleBall } from './premium.js'; // the premium chicks' effects
import { henStrike, henAnchors, henWingOver } from './hen.js'; // the hen's wing launches the chick
import { castWear, wearScarf } from './castwear.js';
const TAU = Math.PI * 2;
export const strikeColor = (id) => (STRIKE[id] ? STRIKE[id].col[0] : '#fff');

// ---------------------------------------------------------------- the Frost Chick (hero art: the style the other five follow)
// A just-hatched chick with attitude, facing +x in three-quarter view, still wearing the top of its eggshell as a helmet (the
// shared mark of every strike chick). Pear body, downy chest and cheek tufts, stubby acting wings, legs and big feet, a fan
// tail, a short beak. Its shell is iced over: icicles off the rim, a shard crest. s = the BODY height (helmet and crest add ~0.6 s).
// o: { mood ('idle' | 'crouch' | 'yell' | 'hit' | 'smug' | 'ready', or [from, to, k]), squash (about the feet), stretch (along
//      the facing axis), trail (-1 crest whipped forward .. 1 streaming back), wing 0..1, look {x, y}, feet, fog (false = none),
//      mask (a rogue chick's bandit mask: render/rogue.js) }
const FROSTP = {
  base: '#38aef0', lo: '#1873c4', hi: '#8fdcff', line: '#114a86', down: '#bfeaff', downLo: '#7fc4f0',
  ice: '#f4fcff', iceLo: '#74bff0', iceLine: '#2a78ba', frost: '#d6f1ff',
  shell: '#fff1d6', shellLo: '#d6bd90', shellLine: '#8a6a3c',
  wing: '#2379cf', wingLo: '#154f99', wingHi: '#56b6f6',
  brow: '#0d2f5c', lid: '#2585d8', white: '#ffffff', eyeSh: '#c4dcf0', iris: '#0f5aa8', irisHi: '#35b8f2', pupil: '#0a1626',
  beak: '#ffb21e', beakHi: '#ffe27e', beakLo: '#e07a10', beakLine: '#9a4a0a', mouth: '#5a1022', tongue: '#ff7282', teeth: '#fffdf2',
};
const MOODS = { // lid / low: upper / lower lid 0..1; brow: inward tilt (rad); cock: lifts the near brow; pup: pupil size; open: beak
  idle: { lid: 0.44, low: 0, brow: 0.2, cock: 0.55, pup: 1, open: 0, grit: 0, smirk: 0.5, shut: 0 },
  crouch: { lid: 0.36, low: 0.36, brow: 0.5, cock: 0, pup: 0.85, open: 0.16, grit: 1, smirk: 0, shut: 0 },
  yell: { lid: 0.1, low: 0, brow: 0.46, cock: 0, pup: 0.66, open: 1, grit: 0, smirk: 0, shut: 0 },
  hit: { lid: 0.3, low: 0.2, brow: 0.55, cock: 0, pup: 0.8, open: 0.2, grit: 1, smirk: 0, shut: 1 },
  smug: { lid: 0.5, low: 0.4, brow: -0.12, cock: 0.9, pup: 1, open: 0, grit: 0, smirk: 1, shut: 0 },
  ready: { lid: 0.16, low: 0.12, brow: 0.4, cock: 0, pup: 0.82, open: 0.5, grit: 0, smirk: 0.3, shut: 0 },
  rogue: { lid: 0.24, low: 0.1, brow: 0.44, cock: 0.25, pup: 0.9, open: 0, grit: 0, smirk: 1, shut: 0 }, // a rogue chick at rest: eyes wide open in its mask, a mean brow, a smirk
};
let FR = FROSTP; // the palette of the chick being drawn
function moodOf(o) {
  const m = o.mood || (o.open > 0.5 ? 'yell' : 'idle');
  if (!Array.isArray(m)) return MOODS[m] || MOODS.idle;
  const a = MOODS[m[0]] || MOODS.idle, b = MOODS[m[1]] || MOODS.idle, k = clamp(m[2], 0, 1), r = {};
  for (const f in a) r[f] = lerp(a[f], b[f], k);
  r.shut = k > 0.5 ? b.shut : a.shut; r.grit = k > 0.5 ? b.grit : a.grit;
  return r;
}
function frBody(ctx, s) { // a pear: small head, full chest and rump, downy tufts at the cheek and the back
  ctx.beginPath();
  ctx.moveTo(0.02 * s, -0.44 * s);
  ctx.bezierCurveTo(0.26 * s, -0.44 * s, 0.4 * s, -0.27 * s, 0.4 * s, -0.08 * s);
  ctx.bezierCurveTo(0.41 * s, 0.03 * s, 0.53 * s, 0.1 * s, 0.53 * s, 0.23 * s);
  ctx.bezierCurveTo(0.53 * s, 0.37 * s, 0.32 * s, 0.45 * s, 0.03 * s, 0.45 * s);
  ctx.bezierCurveTo(-0.26 * s, 0.45 * s, -0.5 * s, 0.4 * s, -0.53 * s, 0.22 * s);
  ctx.lineTo(-0.62 * s, 0.13 * s); ctx.lineTo(-0.49 * s, 0.1 * s); ctx.lineTo(-0.57 * s, -0.01 * s); ctx.lineTo(-0.44 * s, -0.02 * s); ctx.lineTo(-0.5 * s, -0.13 * s); ctx.lineTo(-0.4 * s, -0.12 * s);
  ctx.bezierCurveTo(-0.38 * s, -0.3 * s, -0.22 * s, -0.44 * s, 0.02 * s, -0.44 * s);
  ctx.closePath();
}
// an ice shard from its base to its tip: a lit facet and a shaded one, a thin same-hue edge, one glint
function shard(ctx, bx, by, tx, ty, hw, lw) {
  const dx = tx - bx, dy = ty - by, l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * hw, ny = (dx / l) * hw, lit = nx * -0.5 + ny * -0.87 > 0;
  const ex = bx - (dx / l) * hw * 0.5, ey = by - (dy / l) * hw * 0.5; // the root, sunk into what it grows from
  ctx.beginPath(); ctx.moveTo(bx + nx, by + ny); ctx.lineTo(tx, ty); ctx.lineTo(ex, ey); ctx.closePath(); ctx.fillStyle = lit ? FR.ice : FR.iceLo; ctx.fill();
  ctx.beginPath(); ctx.moveTo(bx - nx, by - ny); ctx.lineTo(tx, ty); ctx.lineTo(ex, ey); ctx.closePath(); ctx.fillStyle = lit ? FR.iceLo : FR.ice; ctx.fill();
  ctx.beginPath(); ctx.moveTo(bx + nx, by + ny); ctx.lineTo(tx, ty); ctx.lineTo(bx - nx, by - ny); ctx.lineJoin = 'round'; ctx.lineWidth = lw; ctx.strokeStyle = FR.iceLine; ctx.stroke();
  const k = lit ? 0.45 : -0.45;
  ctx.beginPath(); ctx.moveTo(lerp(bx, tx, 0.18) + nx * k, lerp(by, ty, 0.18) + ny * k); ctx.lineTo(lerp(bx, tx, 0.62) + nx * k * 0.5, lerp(by, ty, 0.62) + ny * k * 0.5);
  ctx.lineCap = 'round'; ctx.lineWidth = lw * 1.5; ctx.strokeStyle = '#ffffff'; ctx.stroke();
}
// a stubby wing that acts: back = swept behind (a: down .. up), or thrown forward as a fist
function frWing(ctx, s, x, y, a, far, lw, fwd) {
  ctx.save(); ctx.translate(x * s, y * s); if (!fwd) ctx.scale(-1, 1); ctx.rotate(a); if (CID === 'h_swoop') ctx.scale(WINGK, WINGK); // (the Flyer's wings: half as big again, near twice spread in flight)
  const p = (c) => {
    c.beginPath(); c.moveTo(-0.04 * s, -0.08 * s); c.quadraticCurveTo(0.14 * s, -0.16 * s, 0.29 * s, -0.05 * s);
    c.quadraticCurveTo(0.31 * s, -0.01 * s, 0.22 * s, 0.01 * s); c.quadraticCurveTo(0.3 * s, 0.05 * s, 0.25 * s, 0.08 * s); c.quadraticCurveTo(0.2 * s, 0.08 * s, 0.17 * s, 0.07 * s); c.quadraticCurveTo(0.21 * s, 0.13 * s, 0.14 * s, 0.14 * s);
    c.quadraticCurveTo(-0.02 * s, 0.15 * s, -0.06 * s, 0.03 * s); c.closePath();
  };
  form(ctx, p, { d: s * 0.035, lo: FR.wingLo, base: far ? FR.wingLo : FR.wing, hi: far ? FR.wing : FR.wingHi, line: FR.line, lw, noWeight: true, key: 'stkW' + s.toFixed(2), box: [-0.06 * s, -0.16 * s, 0.31 * s, 0.15 * s] });
  ctx.restore();
}
let MASKC = null; // a rogue's mask: the lids are the mask's cloth (o.mask)
function frEye(ctx, s, E, M, lk, bl, lw) {
  const { cx, cy, rx, ry, sd } = E, lidC = MASKC || FR.lid, cheekC = MASKC || FR.base, lid = lerp(M.lid - (sd > 0 ? M.cock * 0.16 : 0), 1.04, bl), ang = M.brow * 0.8 * (sd > 0 ? 1 - M.cock * 0.7 : 1);
  const yb = cy - ry * 1.08 + 2 * ry * lid, sl = sd * Math.tan(ang), Y = (x) => yb + (x - cx) * sl;
  const el = () => { ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU); };
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (M.shut) { // scrunched shut: > <
    el(); ctx.fillStyle = lidC; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = FR.line; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - sd * rx * 0.55, cy - ry * 0.3); ctx.lineTo(cx + sd * rx * 0.5, cy + ry * 0.12); ctx.lineTo(cx - sd * rx * 0.55, cy + ry * 0.5);
    ctx.lineWidth = s * 0.034; ctx.strokeStyle = FR.brow; ctx.stroke();
  } else {
    el(); ctx.fillStyle = FR.white; ctx.fill(); ctx.save(); ctx.clip();
    ctx.beginPath(); ctx.ellipse(cx + rx * 0.16, cy + ry * 0.2, rx, ry, 0, 0, TAU); ctx.rect(cx - rx * 2, cy - ry * 2, rx * 4, ry * 4); ctx.fillStyle = FR.eyeSh; ctx.fill('evenodd'); // the socket's shade, top-left
    const ir = s * 0.098 * (0.55 + 0.45 * M.pup) * (sd > 0 ? 1 : 0.86), pxx = cx + lk.x * (rx - ir * 0.8) * 0.8 + sd * rx * 0.06, pyy = Math.max(cy + lk.y * ry * 0.3, Math.min(cy + ry * 0.4, Y(pxx) + ir * 0.55));
    ctx.beginPath(); ctx.arc(pxx, pyy, ir, 0, TAU); ctx.fillStyle = FR.iris; ctx.fill();
    ctx.beginPath(); ctx.arc(pxx, pyy + ir * 0.25, ir * 0.72, 0, TAU); ctx.fillStyle = FR.irisHi; ctx.fill();
    ctx.beginPath(); ctx.arc(pxx, pyy, ir * 0.52 * (1.25 - 0.25 * M.pup), 0, TAU); ctx.fillStyle = FR.pupil; ctx.fill();
    ctx.beginPath(); ctx.arc(pxx - ir * 0.38, pyy - ir * 0.4, ir * 0.27, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx - rx * 2, Y(cx - rx * 2)); ctx.lineTo(cx + rx * 2, Y(cx + rx * 2)); ctx.lineTo(cx + rx * 2, cy - ry * 2); ctx.lineTo(cx - rx * 2, cy - ry * 2); ctx.closePath(); ctx.fillStyle = lidC; ctx.fill();
    ctx.lineWidth = Math.max(0.9, s * 0.026); ctx.strokeStyle = FR.brow; ctx.stroke(); // the lid's edge carries the attitude
    if (M.low > 0.01) { // the lower lid: the cheek pushes up in an arc
      const yl = cy + ry - 2 * ry * M.low;
      ctx.beginPath(); ctx.moveTo(cx - rx * 1.4, cy + ry * 1.3); ctx.lineTo(cx - rx * 1.4, yl + ry * 0.3); ctx.quadraticCurveTo(cx, yl - ry * 0.4, cx + rx * 1.4, yl + ry * 0.3); ctx.lineTo(cx + rx * 1.4, cy + ry * 1.3); ctx.closePath();
      ctx.fillStyle = cheekC; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = FR.line; ctx.stroke();
    }
    ctx.restore();
    el(); ctx.lineWidth = lw; ctx.strokeStyle = FR.line; ctx.stroke();
  }
  ctx.restore();
}
// a bandit's mask (0.8.23 rogue chicks): a dark band round both eyes, knotted at the back of the head, its two tails loose
const MASK = { c: '#2b2136', lid: '#463757', hi: '#54446a', line: '#120c1a' };
function frMask(ctx, s, sw, tr, lw) {
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const [dy, len, ph] of [[-0.05, 0.3, 0], [0.05, 0.25, 1.3]]) { // the tails
    const fl = Math.sin(sw * 1.2 + ph) * 0.035 - tr * 0.06, x0 = -0.41 * s, y0 = -0.07 * s, x1 = x0 - len * s, y1 = y0 + (dy * 2.4 + fl) * s;
    ctx.beginPath(); ctx.moveTo(x0, y0 - 0.035 * s); ctx.quadraticCurveTo(lerp(x0, x1, 0.5), y0 + (dy - 0.06) * s, x1, y1 - 0.045 * s); ctx.lineTo(x1 + 0.05 * s, y1 + 0.01 * s); ctx.lineTo(x1 - 0.01 * s, y1 + 0.055 * s);
    ctx.quadraticCurveTo(lerp(x0, x1, 0.5), y0 + (dy + 0.07) * s, x0, y0 + 0.035 * s); ctx.closePath(); ctx.fillStyle = MASK.c; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = MASK.line; ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(-0.41 * s, -0.15 * s); ctx.bezierCurveTo(-0.2 * s, -0.27 * s, 0.2 * s, -0.3 * s, 0.4 * s, -0.17 * s);
  ctx.quadraticCurveTo(0.43 * s, -0.06 * s, 0.39 * s, 0.05 * s); ctx.quadraticCurveTo(0.3 * s, 0.13 * s, 0.2 * s, 0.085 * s); ctx.quadraticCurveTo(0.1 * s, 0.17 * s, -0.06 * s, 0.14 * s);
  ctx.bezierCurveTo(-0.2 * s, 0.11 * s, -0.3 * s, 0.03 * s, -0.41 * s, 0.01 * s); ctx.closePath();
  ctx.fillStyle = MASK.c; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = MASK.line; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-0.3 * s, 0.045 * s); ctx.quadraticCurveTo(-0.16 * s, 0.1 * s, -0.05 * s, 0.115 * s); ctx.lineWidth = Math.max(0.8, s * 0.018); ctx.strokeStyle = MASK.hi; ctx.stroke(); // a fold catching the light
  ctx.beginPath(); ctx.arc(-0.42 * s, -0.07 * s, 0.05 * s, 0, TAU); ctx.fillStyle = MASK.c; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = MASK.line; ctx.stroke(); // the knot
  ctx.restore();
}
function frBeak(ctx, s, M, lw) { // a short chick beak; it gapes wide for the yell
  const open = clamp(M.open, 0, 1), a = open * 0.95, hx = -0.09 * s, hy = 0.035 * s, c = Math.cos(a), sn = Math.sin(a);
  const R = (x, y) => [hx + (x * s - hx) * c - (y * s - hy) * sn, hy + (x * s - hx) * sn + (y * s - hy) * c]; // the lower beak swings on its hinge
  ctx.save(); ctx.translate(0.31 * s, 0.1 * s); ctx.rotate(-0.06 * M.smirk); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const t0 = R(0.15, 0.045), t1 = R(0.07, 0.14), t3 = R(-0.07, 0.12), h0 = R(-0.1, 0.04);
  const ua = -open * 0.42, uc = Math.cos(ua), us = Math.sin(ua), U = (x, y) => [hx + (x * s - hx) * uc - (y * s - hy) * us, hy + (x * s - hx) * us + (y * s - hy) * uc];
  if (open > 0.04) { // the mouth
    const u0 = U(0.2, 0.035);
    ctx.beginPath(); ctx.moveTo(hx - 0.03 * s, hy - 0.01 * s); ctx.lineTo(u0[0], u0[1]); ctx.lineTo(t0[0], t0[1]); ctx.lineTo(t3[0], t3[1]); ctx.closePath(); ctx.fillStyle = FR.mouth; ctx.fill();
    ctx.save(); ctx.clip();
    if (M.grit) { ctx.fillStyle = FR.teeth; ctx.fillRect(-0.2 * s, -0.2 * s, 0.6 * s, 0.6 * s); ctx.strokeStyle = '#b9a98a'; ctx.lineWidth = lw; ctx.beginPath(); for (let i = 0; i < 4; i++) { const x = (-0.04 + i * 0.06) * s; ctx.moveTo(x, -0.05 * s); ctx.lineTo(x + 0.01 * s, 0.2 * s); } ctx.stroke(); }
    else { const q = R(0.03, 0.1); ctx.beginPath(); ctx.ellipse(q[0], q[1], 0.09 * s, 0.05 * s, a, 0, TAU); ctx.fillStyle = FR.tongue; ctx.fill(); }
    ctx.restore();
  }
  ctx.beginPath(); ctx.moveTo(h0[0], h0[1]); ctx.lineTo(t0[0], t0[1]); ctx.quadraticCurveTo(t1[0], t1[1], t3[0], t3[1]); ctx.closePath();
  ctx.fillStyle = FR.beakLo; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = FR.beakLine; ctx.stroke();
  ctx.save(); ctx.translate(hx, hy); ctx.rotate(ua); ctx.translate(-hx, -hy);
  const up = (c) => { c.beginPath(); c.moveTo(-0.12 * s, 0.01 * s); c.quadraticCurveTo(-0.04 * s, -0.11 * s, 0.06 * s, -0.07 * s); c.lineTo(0.21 * s, 0.035 * s); c.lineTo(-0.1 * s, 0.05 * s); c.closePath(); };
  form(ctx, up, { d: s * 0.035, lo: FR.beakLo, base: FR.beak, hi: FR.beakHi, line: FR.beakLine, lw, noWeight: true, hiK: 0.7, key: 'stkK' + s.toFixed(2), box: [-0.12 * s, -0.11 * s, 0.21 * s, 0.05 * s] });
  ctx.restore();
  if (M.smirk > 0.05 && open < 0.3) { ctx.beginPath(); ctx.moveTo(-0.1 * s, 0.045 * s); ctx.quadraticCurveTo(-0.17 * s, 0.055 * s, -0.2 * s, (0.045 - 0.1 * M.smirk) * s); ctx.lineWidth = Math.max(0.9, s * 0.026); ctx.strokeStyle = FR.line; ctx.stroke(); }
  ctx.restore();
}
// the eggshell helmet every strike chick still wears; the Frost Chick's is iced over: a frost coat, icicles off the cracked
// rim, the shard crest growing from the shell. It tips down over the eyes when the chick means business.
const HELM_STILL = { freeze: 1, bomb: 1, decoy: 1, tornado: 1, bubble: 1, glue: 1 }; // shells whose markings do not move (thunder, phoenix, tock animate)
function frHelmet(ctx, s, t, M, tr, sw, lw) {
  const id = CID; ctx.save();
  if (id === 'decoy') { ctx.translate(0, -0.03 * s); ctx.rotate(0.02 - tr * 0.06 + M.brow * 0.06); ctx.scale(1.04, 1.3); } // a nearly whole shell, down past the eyes
  else { ctx.translate(0.0, (-0.3 + M.lid * 0.07 - M.cock * 0.03) * s); ctx.rotate(0.02 + M.brow * 0.34 * (1 - M.cock * 0.9) - M.cock * 0.12 - tr * 0.1); }
  if (id !== 'freeze') helmCrest(ctx, id, s, t, tr, sw, lw);
  else for (const [x, y, len, a0, hw, k] of [[-0.21, -0.36, 0.3, 0.95, 0.08, 1.0], [0.19, -0.38, 0.22, 0.05, 0.07, 0.55], [-0.01, -0.46, 0.42, 0.45, 0.095, 0.8]]) {
    const a = a0 + tr * 0.62 * k + sw * 0.035 * k, L = len * (1 + Math.abs(tr) * 0.12);
    shard(ctx, x * s, y * s, (x - Math.sin(a) * L) * s, (y - Math.cos(a) * L) * s, hw * s, lw);
  }
  const Z = [[0.38, 0.1], [0.29, -0.01], [0.19, 0.11], [0.09, 0.0], [-0.02, 0.11], [-0.13, 0.0], [-0.24, 0.1], [-0.35, -0.01]];
  const dome = (c) => { c.beginPath(); c.moveTo(-0.45 * s, 0.02 * s); c.bezierCurveTo(-0.47 * s, -0.28 * s, -0.25 * s, -0.5 * s, 0.01 * s, -0.5 * s); c.bezierCurveTo(0.27 * s, -0.5 * s, 0.49 * s, -0.28 * s, 0.47 * s, 0.02 * s); for (const [x, y] of Z) c.lineTo(x * s, y * s); c.closePath(); };
  form(ctx, dome, { d: s * 0.07, lo: FR.shellLo, base: FR.shell, hi: FR.shellHi || '#ffffff', line: FR.shellLine, lw, noWeight: true, hiK: 0.5,
    key: HELM_STILL[id] ? 'stkH' + id + s.toFixed(2) : null, box: [-0.48 * s, -0.51 * s, 0.5 * s, 0.12 * s], // (baked unless its markings move)
    inner: (c) => {
      if (id !== 'freeze') { helmInner(c, id, s, t, lw); return; }
      const C = [[-0.5, -0.3], [-0.36, -0.22], [-0.29, -0.33], [-0.19, -0.25], [-0.1, -0.37], [0.02, -0.29], [0.11, -0.4], [0.22, -0.33], [0.3, -0.42], [0.5, -0.4], [0.5, -0.6], [-0.5, -0.6]];
      for (const [ox, oy, col] of [[0.015, 0.03, FR.iceLo], [0, 0, FR.frost]]) { c.beginPath(); C.forEach(([x, y], i) => (i ? c.lineTo((x + ox) * s, (y + oy) * s) : c.moveTo((x + ox) * s, (y + oy) * s))); c.closePath(); c.fillStyle = col; c.fill(); }
      c.fillStyle = 'rgba(255,255,255,0.9)'; c.beginPath(); c.ellipse(-0.22 * s, -0.37 * s, 0.08 * s, 0.03 * s, -0.6, 0, TAU); c.fill();
      c.fillStyle = FR.shellLo; for (const [x, y, r] of [[0.3, -0.1, 0.024], [0.08, -0.12, 0.017], [-0.3, -0.06, 0.02], [-0.12, -0.16, 0.014], [0.33, -0.24, 0.015]]) { c.beginPath(); c.arc(x * s, y * s, r * s, 0, TAU); c.fill(); }
      c.strokeStyle = FR.shellLine; c.lineWidth = lw; c.beginPath(); c.moveTo(0.19 * s, 0.11 * s); c.lineTo(0.21 * s, -0.02 * s); c.lineTo(0.16 * s, -0.08 * s); c.stroke(); // a crack up from the rim
    } });
  if (id !== 'freeze') helmRim(ctx, id, s, t, tr, sw, lw);
  else for (const [x, y, len] of [[-0.4, 0.0, 0.17], [-0.3, 0.02, 0.1], [0.43, 0.02, 0.12]]) shard(ctx, x * s, y * s, (x + sw * 0.01 - tr * 0.05) * s, (y + len) * s, 0.04 * s, lw); // icicles off the rim
  ctx.restore();
}
function frostChick(ctx, s, t, o) {
  const M = moodOf(o), sq = clamp(o.squash || 0, -0.6, 0.8), st = clamp(o.stretch || 0, -0.5, 0.6), tr = clamp(o.trail || 0, -1, 1), wing = clamp(o.wing || 0, 0, 1);
  const lw = Math.max(1.1, s * 0.02), sw = Math.sin(t * 2.6), lk = o.look || { x: 0.5, y: 0 };
  const bl = M.shut ? 0 : (o.blink ?? blinkAt(t, 34));
  if (o.shadow) contact(ctx, 0, s * 0.56, s * 0.44 * (1 + sq * 0.3), s * 0.06, 0.25);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (o.feet !== false) { // little legs, big planted feet
    const top = (0.4 + sq * 0.05) * s;
    for (const fx of [-0.2, 0.1]) {
      ctx.beginPath(); ctx.moveTo((fx + 0.02) * s, top); ctx.lineTo(fx * s, 0.53 * s); ctx.lineWidth = s * 0.06; ctx.strokeStyle = FR.beakLine; ctx.stroke(); ctx.lineWidth = s * 0.04; ctx.strokeStyle = FR.beakLo; ctx.stroke();
      ctx.beginPath(); ctx.moveTo((fx - 0.07) * s, 0.53 * s); ctx.quadraticCurveTo((fx - 0.03) * s, 0.47 * s, (fx + 0.05) * s, 0.485 * s);
      ctx.lineTo((fx + 0.21) * s, 0.5 * s); ctx.lineTo((fx + 0.12) * s, 0.525 * s); ctx.lineTo((fx + 0.23) * s, 0.55 * s); ctx.lineTo((fx + 0.1) * s, 0.553 * s); ctx.lineTo((fx + 0.16) * s, 0.585 * s); ctx.lineTo((fx - 0.05) * s, 0.57 * s); ctx.closePath();
      ctx.fillStyle = FR.beak; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = FR.beakLine; ctx.stroke();
    }
  }
  ctx.save();
  ctx.translate(0, s * 0.5); ctx.scale(1 + sq * 0.32, 1 - sq * 0.34); ctx.translate(0, -s * 0.5);
  if (st) ctx.scale(1 + st, 1 - st * 0.5);
  // a short fan tail: three stubby feathers (they stream back in flight)
  for (let i = 0; i < 3; i++) {
    const b = (0.95 - i * 0.5) * (1 - Math.max(0, tr) * 0.7) - Math.min(0, tr) * 0.5 + sw * 0.05, L = (0.25 - Math.abs(i - 1) * 0.03) * (1 + Math.max(0, tr) * 0.3) * s, c = Math.cos(b), sn = Math.sin(b);
    ctx.save(); ctx.translate(-0.46 * s, 0.24 * s); ctx.transform(-c, -sn, sn, -c, 0, 0);
    form(ctx, (c) => { c.beginPath(); c.moveTo(0, -0.07 * s); c.quadraticCurveTo(L * 0.8, -0.1 * s, L, 0); c.quadraticCurveTo(L * 0.8, 0.09 * s, 0, 0.07 * s); c.closePath(); }, { d: s * 0.03, lo: FR.wingLo, base: FR.wing, hi: FR.wingHi, line: FR.line, lw, noWeight: true,
      key: 'stkT' + s.toFixed(2) + ',' + L.toFixed(2), box: [0, -0.1 * s, L, 0.1 * s] }); // (baked: the feather only turns)
    ctx.restore();
  }
  if (CID === 'phoenix') phoenixTail(ctx, s, t, tr, sw, lw);
  if (isHatch(CID)) hatchBack(ctx, s, t, tr, sw, lw);
  if (CID === 'tock') windKey(ctx, s, t, lw);
  const FLY = CID === 'h_swoop' && wing > 0.25; WINGK = FLY ? 1.5 + 0.4 * wing : 1.5; // (the Flyer in the air: wings from the shoulders, up over its back)
  if (wing > 0.25) frWing(ctx, s, FLY ? -0.2 : -0.1, FLY ? -0.12 : -0.02, FLY ? lerp(0.1, -1.15, wing) : lerp(0.5, -0.85, wing), true, lw);
  form(ctx, (c) => frBody(c, s), { d: s * 0.085, lo: FR.lo, base: FR.base, hi: FR.hi, line: FR.line, lw, noWeight: true, hiK: 0.55, key: 'stkB' + CID + s.toFixed(2), box: [-0.62 * s, -0.45 * s, 0.54 * s, 0.46 * s],
    inner: (c) => {
      // the downy chest: a ruff of pale tufts
      const T = [[0.6, 0.06], [0.4, 0.1], [0.44, 0.17], [0.27, 0.17], [0.33, 0.25], [0.15, 0.25], [0.22, 0.33], [0.03, 0.34], [0.1, 0.42], [-0.1, 0.5], [0.6, 0.5]];
      for (const [ox, oy, col] of [[0.02, 0.025, FR.downLo], [0, 0, FR.down]]) { c.beginPath(); T.forEach(([x, y], i) => (i ? c.lineTo((x + ox) * s, (y + oy) * s) : c.moveTo((x + ox) * s, (y + oy) * s))); c.closePath(); c.fillStyle = col; c.fill(); }
      c.strokeStyle = FR.lo; c.lineWidth = Math.max(0.8, s * 0.02); c.beginPath(); // cheek fluff
      for (const [x, y] of [[-0.3, 0.02], [-0.22, 0.1], [-0.33, 0.16]]) { c.moveTo((x - 0.05) * s, (y - 0.03) * s); c.lineTo(x * s, (y + 0.03) * s); c.lineTo((x + 0.05) * s, (y - 0.03) * s); }
      c.stroke();
      if (CID === 'decoy') { c.fillStyle = '#c9a468'; for (const [x, y, r] of [[-0.3, 0.3, 0.03], [0.36, 0.12, 0.022], [-0.1, 0.36, 0.02], [-0.38, 0.14, 0.018]]) { c.beginPath(); c.arc(x * s, y * s, r * s, 0, TAU); c.fill(); } } // painted like an egg
    } });
  if (castWear()) wearScarf(ctx, 0.0 * s, 0.25 * s, 0.8 * s, 0.13 * s, t, -1, 0.5); // 2026-12-09 a bought set dresses the chicks (render/castwear.js)
  // the near wing: tucked, flapping, swept back, or thrown forward as a fist when it grits its beak
  if (M.grit && wing < 0.5) frWing(ctx, s, -0.02, 0.2, -0.75, false, lw, true);
  else frWing(ctx, s, FLY ? -0.28 : -0.2, FLY ? 0.0 : 0.14, FLY ? lerp(0.3, -1.0, wing) : lerp(0.8, -0.5, wing) + (wing > 0.9 ? Math.sin(t * 30) * 0.06 : 0), false, lw);
  const e0 = { cx: 0.27 * s, cy: -0.07 * s, rx: 0.108 * s, ry: 0.15 * s, sd: -1 }, e1 = { cx: 0.03 * s, cy: -0.065 * s, rx: 0.15 * s, ry: 0.168 * s, sd: 1 };
  if (o.mask) { frMask(ctx, s, t * 2.6, tr, lw); MASKC = MASK.lid; }
  if (CID === 'freeze') { frEye(ctx, s, e0, M, lk, bl, lw); frEye(ctx, s, e1, M, lk, bl, lw); frBeak(ctx, s, M, lw); frHelmet(ctx, s, t, M, tr, sw, lw); }
  else castFace(ctx, s, t, M, lk, bl, lw, tr, sw, e0, e1, o);
  MASKC = null;
  if (CID === 'bubble' && o.fog !== false && M.open < 0.3) { // blowing a bubble off the beak now and then; it pops at full size
    const u = (t * 0.38) % 1, g = ss(0.05, 0.85, u);
    if (u < 0.9 && g > 0.02) bubbleBall(ctx, (0.56 + g * 0.16) * s, (0.12 - g * 0.06) * s, (0.03 + g * 0.17) * s, t, 1);
  }
  ctx.restore();
  // cold breath: a few pale puffs off the beak
  const fog = CID !== 'freeze' || o.fog === false ? -1 : typeof o.fog === 'number' ? o.fog : (o.mood === undefined || o.mood === 'idle' || o.mood === 'smug') ? ((t * 0.42) % 1) / 0.5 : -1;
  if (fog >= 0 && fog < 1) {
    ctx.save(); ctx.fillStyle = '#eefaff';
    for (let i = 0; i < 3; i++) { const v = clamp(fog * 1.25 - i * 0.12, 0, 1); if (v <= 0) continue; ctx.globalAlpha = 0.6 * (1 - v) * (1 - i * 0.2); ctx.beginPath(); ctx.arc((0.6 + v * 0.42 + i * 0.05) * s, (0.14 - v * 0.16 - i * 0.07 * v) * s, (0.045 + v * 0.1) * s * (1 - i * 0.18), 0, TAU); ctx.fill(); }
    ctx.restore();
  }
  // a glint on the tall shard now and then
  const g = (t * 0.6 + 0.3) % 1;
  if (g < 0.22 && o.fog !== false && CID === 'freeze') { const q = Math.sin((g / 0.22) * Math.PI), gx = -0.19 * s, gy = -1.0 * s, r = s * 0.11 * q; ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(gx, gy - r); ctx.quadraticCurveTo(gx, gy, gx + r, gy); ctx.quadraticCurveTo(gx, gy, gx, gy + r); ctx.quadraticCurveTo(gx, gy, gx - r, gy); ctx.quadraticCurveTo(gx, gy, gx, gy - r); ctx.fill(); }
}

// ---------------------------------------------------------------- the other five: the same rig, their own colours, shells and wakes
const CAST_COMMON = { ice: '#f4fcff', iceLo: '#74bff0', iceLine: '#2a78ba', frost: '#d6f1ff', white: '#ffffff', eyeSh: '#d6d8e2', pupil: '#0a1626', shell: '#fff1d6', shellLo: '#d6bd90', shellHi: '#ffffff', shellLine: '#8a6a3c',
  beak: '#ffb21e', beakHi: '#ffe27e', beakLo: '#e07a10', beakLine: '#9a4a0a', mouth: '#5a1022', tongue: '#ff7282', teeth: '#fffdf2' };
const CAST = {
  freeze: FROSTP,
  thunder: { ...CAST_COMMON, base: '#ffcc1f', lo: '#e08a0a', hi: '#fff08a', line: '#8a5200', down: '#fff3b8', downLo: '#f2c14a', wing: '#f09a10', wingLo: '#b86a04', wingHi: '#ffc23a', brow: '#5a3200', lid: '#f4b012', iris: '#2a3fb0', irisHi: '#5a86ff', shell: '#f3e6c8', shellLo: '#b89e74', shellLine: '#6a4e2a' },
  bomb: { ...CAST_COMMON, base: '#f08a24', lo: '#c25e12', hi: '#ffb45a', line: '#7a3408', down: '#ffe2a0', downLo: '#f2b866', wing: '#d9661a', wingLo: '#a8440c', wingHi: '#ffa64a', brow: '#6a2a06', lid: '#d9741c', iris: '#b02a0e', irisHi: '#ff8a2a', shell: '#c8302a', shellLo: '#8c1a16', shellHi: '#f0635a', shellLine: '#4c0c0a' },
  decoy: { ...CAST_COMMON, base: '#f0d49e', lo: '#c79a58', hi: '#fff0cc', line: '#7a5426', down: '#fff6de', downLo: '#e6c88e', wing: '#d8a860', wingLo: '#a87a38', wingHi: '#f0cc8a', brow: '#4a2e10', lid: '#e2c084', iris: '#5a3410', irisHi: '#b87a2a', shell: '#fff6e2', shellLo: '#dcc7a0' },
  tornado: { ...CAST_COMMON, base: '#35cdb0', lo: '#12907e', hi: '#9af2dc', line: '#0c5a4e', down: '#d2fff2', downLo: '#8ae0cc', wing: '#17a08c', wingLo: '#0c6e60', wingHi: '#58dcc4', brow: '#083f38', lid: '#22b49a', iris: '#0c6a5c', irisHi: '#3fe0c0' },
  phoenix: { ...CAST_COMMON, base: '#ff6a1c', lo: '#c8380e', hi: '#ffbe4a', line: '#7a1c06', down: '#ffe68a', downLo: '#ffb23a', wing: '#e8461a', wingLo: '#a82a0a', wingHi: '#ff9e3a', brow: '#4a1004', lid: '#f0581a', iris: '#b85a00', irisHi: '#ffd23a',
    shell: '#ffe9ae', shellLo: '#d69a3a', shellHi: '#fff8de', shellLine: '#7a4206', flame: '#ff5a12', flameHi: '#ffd23a', flameCore: '#fff6c8' },
  tock: { ...CAST_COMMON, base: '#dca447', lo: '#9e6a1c', hi: '#ffe08e', line: '#583808', down: '#fff1cc', downLo: '#e8c47c', wing: '#b47c2a', wingLo: '#7a4e14', wingHi: '#e6b65c', brow: '#3a2406', lid: '#c88e2e', iris: '#1d6878', irisHi: '#48d2da',
    shell: '#fbf6ea', shellLo: '#cfc2a2', shellLine: '#6a5530', brass: '#e8b84a', brassLo: '#9a6a18', brassHi: '#fff0a8', ink: '#2b1d0c' },
  bubble: { ...CAST_COMMON, base: '#7cd6ff', lo: '#3a98d6', hi: '#d2f6ff', line: '#17568a', down: '#ffffff', downLo: '#c8ecff', wing: '#ff8ccc', wingLo: '#cc5498', wingHi: '#ffc6e6', brow: '#14406a', lid: '#58bdee', iris: '#b8287e', irisHi: '#ff78c4',
    shell: '#f4fbff', shellLo: '#b6d6ea', shellLine: '#47789a' },
  glue: { ...CAST_COMMON, base: '#a866ee', lo: '#6f34bc', hi: '#d6acff', line: '#3f1680', down: '#ecd6ff', downLo: '#c096f0', wing: '#7e3fd0', wingLo: '#52209a', wingHi: '#b07af0', brow: '#2c0c5e', lid: '#9450e0', iris: '#4a1a90', irisHi: '#b46aff', goo: '#8cf56a', gooLo: '#3fb83a', gooLine: '#1f7a22' },
};
let CID = 'freeze', FUSE = 1; // the chick being drawn; how much of the Boom Chick's fuse is left

// ---------------------------------------------------------------- the hatch chicks: the same rig, their own gear
// 2026-12-18 (mykee: the chicks that hatch out of the eggs "does not go with the art and style of the power chicks ... make
// them properly built ... each one of them has its own character, each one of it has its own power"). The chicks a hatch
// orb gives are drawn on the Frost Chick's rig (render/strike.js: pear body, cel bands, thin same-hue lines, acting wings,
// big feet) so they sit beside the strike chicks as one cast. They wear no eggshell helmet (that is the strike chicks'
// mark): each one wears its power instead.
//   h_glow  Sunflower: a ring of sunflower petals round its head (they flare and spin when it flashes), a sprout on top
//   h_dash  Racer: goggles pushed up on the forehead, a swept crest, a scarf streaming behind it
//   h_swoop Flyer: a leather flying cap with ear flaps and goggles, wings half as big again
//   h_bulk  Tank: a battered, rusty iron pot of a helmet with rivets; a stockier body
//   h_pick  Driller: a rusty miner's hat with a lamp, a steel drill for a beak (it spins when it drills)
//   h_sun   Flame: a crest of live flame feathers growing from its head, flame-tipped tail
const HATCH_CAST = {
  h_glow: { ...CAST_COMMON, base: '#ffd83a', lo: '#e8960e', hi: '#fff5a8', line: '#7a4a04', down: '#fff8d2', downLo: '#f5d26a', wing: '#f4ae1c', wingLo: '#c27806', wingHi: '#ffd85a', brow: '#5a3400', lid: '#f2b81c', iris: '#7a3e06', irisHi: '#d4881a',
    ray: '#ffd23a', rayLo: '#ffab1a', rayHi: '#fff8d6', rayLine: '#a8620a', crys: '#fff2a0', crysLo: '#ffc23a', crysHi: '#ffffff', crysLine: '#9a5a08', band: '#f0a81a', bandLo: '#b8700a', bandHi: '#ffe27a' },
  h_dash: { ...CAST_COMMON, base: '#ff6a2a', lo: '#c93a10', hi: '#ffb070', line: '#7a2406', down: '#ffe0b8', downLo: '#f5b27a', wing: '#e5501a', wingLo: '#a8320a', wingHi: '#ff9450', brow: '#4a1404', lid: '#ec5a1e', iris: '#24306a', irisHi: '#5a78e0',
    strap: '#3b2b2b', strapHi: '#6a5252', lens: '#8fe6ff', lensLo: '#2a86c4', rim: '#d6dae2', rimLo: '#7c828e', rimLine: '#33373e', scarf: '#ffe14a', scarfLo: '#d99a14', scarfLine: '#7a5004' },
  h_swoop: { ...CAST_COMMON, base: '#62a8ff', lo: '#2f68d0', hi: '#c2e2ff', line: '#13398a', down: '#eef7ff', downLo: '#b8d8f8', wing: '#3a7fe6', wingLo: '#2050b0', wingHi: '#8cc4ff', brow: '#0e2a66', lid: '#4c90ee', iris: '#173f8a', irisHi: '#4fa2ff',
    cap: '#9a5a2a', capLo: '#6a3614', capHi: '#c98a4e', capLine: '#3e1e08', fur: '#fff1d8', furLo: '#d8bf94', lens: '#ffd86a', lensLo: '#c8861a', rim: '#d6dae2', rimLo: '#7c828e', rimLine: '#33373e' },
  h_bulk: { ...CAST_COMMON, base: '#7ccc44', lo: '#4a8e22', hi: '#c4f08a', line: '#285a0a', down: '#e6f8c4', downLo: '#b4e07a', wing: '#5aa82c', wingLo: '#3a7414', wingHi: '#94dc58', brow: '#1c3a06', lid: '#62b232', iris: '#4a2a08', irisHi: '#a0681e',
    iron: '#8d939a', ironLo: '#5a6068', ironHi: '#c8cdd3', ironLine: '#2c3036', rust: '#b8642c', rustLo: '#7c3c14' },
  h_pick: { ...CAST_COMMON, base: '#b07ae8', lo: '#7448b8', hi: '#dcc0ff', line: '#3c1a78', down: '#f2e6ff', downLo: '#cdb0f0', wing: '#8a58d4', wingLo: '#5c32a0', wingHi: '#c09af2', brow: '#2a0c5a', lid: '#9a64e0', iris: '#3a1a7a', irisHi: '#9a6aff',
    hat: '#ffc21e', hatLo: '#d0820a', hatHi: '#fff08a', hatLine: '#6a3a04', rust: '#b4622a', rustLo: '#7a3a14', steel: '#b8c0ca', steelLo: '#6e7682', steelHi: '#f4f7fa', steelLine: '#2c323a', lamp: '#fff6c0' },
  h_sun: { ...CAST_COMMON, base: '#ff9424', lo: '#d64e0c', hi: '#ffd07a', line: '#7a2404', down: '#fff0b4', downLo: '#ffbe5a', wing: '#f06a18', wingLo: '#b03c08', wingHi: '#ffac48', brow: '#4a1400', lid: '#f07a1e', iris: '#8a1a04', irisHi: '#ff7a1a',
    flame: '#ff4a12', flameHi: '#ffb21e', flameCore: '#fff6c8', flameDeep: '#c81e08', flameDeepHi: '#ff6a1a' },
};
Object.assign(CAST, HATCH_CAST);
const isHatch = (id) => id.charCodeAt(0) === 104 && id[1] === '_'; // 'h_...'
let HPOW = 0, HSPIN = 0, HT = 0, WINGK = 1.5; // the hatch chick's power (0..1: petals flare, flames roar) and its drill's turn (rad)
// behind the body: what stands out round the head and behind the neck
function hatchBack(ctx, s, t, tr, sw, lw) {
  const id = CID;
  if (id === 'h_glow') { // the Glow chick is pure power: a fan of hard light rays behind its head, light crystals growing out of its crown
    const cx = 0.06 * s, cy = -0.12 * s, P = Math.max(0, HPOW), n = 9, sway = Math.sin(t * 0.8) * 0.06;
    for (let i = 0; i < n; i++) { // the rays: long and short by turns; a pulse of light runs along them
      const a = Math.PI * (0.86 + i / (n - 1) * 1.28) + sway, lg = i % 2 === 0, pul = Math.max(0, Math.sin(t * 3.2 - i * 0.8)), r0 = 0.34 * s;
      const L = (lg ? 0.3 : 0.17) * (1 + 0.14 * pul + P * 0.8) * s, w = (lg ? 0.075 : 0.05) * s * (1 + P * 0.3);
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(a);
      ctx.beginPath(); ctx.moveTo(r0 - 0.04 * s, -w); ctx.lineTo(r0 + L, 0); ctx.lineTo(r0 - 0.04 * s, w); ctx.closePath(); ctx.fillStyle = lg ? FR.ray : FR.rayLo; ctx.fill(); ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.strokeStyle = FR.rayLine; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(r0 - 0.02 * s, -w * 0.38); ctx.lineTo(r0 + L * 0.8, 0); ctx.lineTo(r0 - 0.02 * s, w * 0.38); ctx.closePath(); ctx.fillStyle = P > 0.3 || pul > 0.8 ? '#ffffff' : FR.rayHi; ctx.fill();
      ctx.restore();
    }
    // three crystals of light out of the crown (their roots hide behind the head); a glint climbs them now and then
    for (const [x, L, w, a, k] of [[-0.1, 0.3, 0.07, -0.42, 0], [0.07, 0.42, 0.085, 0.02, 1], [0.24, 0.26, 0.065, 0.46, 2]]) {
      const l = L * (1 + 0.06 * Math.sin(t * 2.4 + k * 2) + P * 0.25) * s, W = w * s;
      ctx.save(); ctx.translate(x * s, -0.3 * s); ctx.rotate(a + Math.sin(t * 1.6 + k) * 0.03);
      const gem = (c) => { c.beginPath(); c.moveTo(-W, 0.08 * s); c.lineTo(-W, -l * 0.72); c.lineTo(0, -l); c.lineTo(W, -l * 0.72); c.lineTo(W, 0.08 * s); c.closePath(); };
      gem(ctx); ctx.fillStyle = FR.crysLo; ctx.fill(); ctx.save(); gem(ctx); ctx.clip();
      ctx.beginPath(); ctx.moveTo(-W, 0.08 * s); ctx.lineTo(-W, -l * 0.72); ctx.lineTo(0, -l); ctx.lineTo(0.1 * W, 0.08 * s); ctx.closePath(); ctx.fillStyle = FR.crys; ctx.fill(); // the lit facet
      ctx.beginPath(); ctx.moveTo(-W * 0.55, -0.02 * s); ctx.lineTo(-W * 0.55, -l * 0.66); ctx.lineTo(-W * 0.1, -l * 0.86); ctx.lineTo(-W * 0.1, -0.02 * s); ctx.closePath(); ctx.fillStyle = 'rgba(255,255,255,' + (0.55 + 0.35 * Math.sin(t * 4 + k * 1.7)).toFixed(3) + ')'; ctx.fill();
      const g = (t * 0.45 + k * 0.23) % 1; if (g < 0.3) { const y = 0.08 * s - (g / 0.3) * (l + 0.2 * s); ctx.beginPath(); ctx.moveTo(-W * 1.2, y + 0.05 * s); ctx.lineTo(W * 1.2, y - 0.03 * s); ctx.lineTo(W * 1.2, y - 0.08 * s); ctx.lineTo(-W * 1.2, y); ctx.closePath(); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill(); }
      ctx.restore(); gem(ctx); ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.strokeStyle = FR.crysLine; ctx.stroke();
      ctx.restore();
    }
    glowMotes(ctx, s, t, P, false);
  } else if (id === 'h_dash') { // the scarf streams behind the neck (longer and flatter at speed), then the swept crest
    const n = 12, fast = Math.max(0, tr), x0 = -0.3 * s, y0 = 0.12 * s, P = [];
    for (let i = 0; i <= n; i++) { // at rest it hangs down the back and sways; at speed it streams out behind and flaps
      const u = i / n, len = 0.42 + 0.38 * fast, ang = lerp(0.85, 0.12, fast) + Math.sin(t * 2.2) * 0.08 * (1 - fast);
      const wv = Math.sin(t * lerp(3, 16, fast) - u * lerp(3, 7, fast)) * lerp(0.035, 0.07, fast) * u;
      P.push([x0 - Math.cos(ang) * u * len * s - Math.sin(ang) * wv * s, y0 + Math.sin(ang) * u * len * s + Math.cos(ang) * wv * s]);
    }
    const W = 0.24 * s, side = (k) => P.map(([x, y], i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, w = W * (0.62 + 0.38 * (1 - i / n)) * 0.5 * k; return [x - (dy / l) * w, y + (dx / l) * w]; });
    const A = side(1), B = side(-1), band = () => { ctx.beginPath(); A.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); for (let i = n; i >= 0; i--) ctx.lineTo(B[i][0], B[i][1]); ctx.closePath(); };
    band(); ctx.fillStyle = FR.scarfLo; ctx.fill(); ctx.save(); ctx.clip();
    const C = side(-0.15); ctx.beginPath(); A.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); for (let i = n; i >= 0; i--) ctx.lineTo(C[i][0], C[i][1]); ctx.closePath(); ctx.fillStyle = FR.scarf; ctx.fill();
    for (let i = 2; i < n; i += 3) { ctx.beginPath(); ctx.moveTo(A[i][0], A[i][1]); ctx.lineTo(B[i][0], B[i][1]); ctx.lineWidth = s * 0.03; ctx.strokeStyle = '#e8402a'; ctx.stroke(); } // red stripes across it
    ctx.restore(); band(); ctx.lineWidth = lw; ctx.strokeStyle = FR.scarfLine; ctx.lineJoin = 'round'; ctx.stroke();
    const [ex, ey] = P[n], [px2, py2] = P[n - 1], ea = Math.atan2(ey - py2, ex - px2); // its fringe
    ctx.strokeStyle = FR.scarfLo; ctx.lineWidth = s * 0.018; ctx.lineCap = 'round';
    for (let k = -2; k <= 2; k++) { const bx = ex + Math.cos(ea + Math.PI / 2) * k * W * 0.13, by = ey + Math.sin(ea + Math.PI / 2) * k * W * 0.13; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(ea) * 0.06 * s, by + Math.sin(ea) * 0.06 * s); ctx.stroke(); }
    dashBolts(ctx, s, t, tr, sw, lw); // its crest: two swept lightning bolts that crackle
  } else if (id === 'h_sun') { // live flame: a two-row crest (deep red behind, gold in front), the tail feathers burning at their tips
    const P = HPOW, fl = (i) => (0.84 + 0.16 * Math.sin(t * 13 + i * 2.1) * Math.sin(t * 7.3 + i)) * (1 + P * 0.55);
    for (let i = 0; i < 4; i++) { const x = -0.22 + i * 0.15, L = (0.4 + (i === 1 || i === 2 ? 0.12 : 0)) * fl(i + 11); flameTongue(ctx, x * s, -0.34 * s, L * s, 0.11 * s, -0.5 + i * 0.32 - tr * 0.6 + Math.sin(t * 4 + i) * 0.1, FR.flameDeep, FR.flameDeepHi, FR.flameHi); }
    for (let i = 0; i < 5; i++) { const x = -0.26 + i * 0.13, L = (0.28 + (i === 2 ? 0.16 : i % 2 ? 0.08 : 0)) * fl(i); flameTongue(ctx, x * s, -0.36 * s, L * s, 0.095 * s, -0.55 + i * 0.27 - tr * 0.6 + Math.sin(t * 5 + i) * 0.08, FR.flame, FR.flameHi, FR.flameCore); }
    for (let i = 0; i < 3; i++) { const b = (0.95 - i * 0.5) * (1 - Math.max(0, tr) * 0.7) - Math.min(0, tr) * 0.5 + sw * 0.05, L = 0.24 * s, x = -0.46 * s - Math.cos(b) * L, y = 0.24 * s - Math.sin(b) * L; flameTongue(ctx, x, y, 0.2 * s * fl(i + 5), 0.06 * s, -Math.PI / 2 - b + Math.sin(t * 6 + i) * 0.1, FR.flame, FR.flameHi, FR.flameCore); }
  }
}
// the Glow chick's motes of light circling its head (back half behind it, front half in front)
function glowMotes(ctx, s, t, P, front) {
  for (let i = 0; i < 3; i++) {
    const a = t * (1.3 + P * 2) + i * TAU / 3, z = Math.sin(a); if (front ? z < 0 : z >= 0) continue;
    const x = 0.06 * s + Math.cos(a) * 0.5 * s, y = -0.5 * s + Math.sin(a) * 0.09 * s + Math.cos(a) * 0.08 * s, r = (0.04 + 0.015 * z + P * 0.03) * s;
    ctx.fillStyle = 'rgba(255,236,120,0.7)'; ctx.beginPath(); ctx.arc(x, y, r * 0.9, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(x, y - r * 1.5); ctx.quadraticCurveTo(x, y, x + r * 1.5, y); ctx.quadraticCurveTo(x, y, x, y + r * 1.5); ctx.quadraticCurveTo(x, y, x - r * 1.5, y); ctx.quadraticCurveTo(x, y, x, y - r * 1.5); ctx.fill();
  }
}
// the Racer's crest: two swept-back lightning bolts; now and then (and all the time at speed) a crackle of sparks jumps off them
function dashBolts(ctx, s, t, tr, sw, lw) {
  const fast = Math.max(0, tr);
  for (const [x, y, k, a] of [[-0.06, -0.38, 1.3, 1.0], [-0.22, -0.32, 1.0, 1.3]]) {
    ctx.save(); ctx.translate(x * s, y * s); ctx.rotate(-(a + fast * 0.35 + sw * 0.04 + Math.sin(t * 5 + k * 3) * 0.04)); ctx.scale(k * s, k * s);
    const bolt = (c) => { c.beginPath(); c.moveTo(-0.06, 0.04); c.lineTo(0.05, 0.02); c.lineTo(0.0, -0.13); c.lineTo(0.1, -0.15); c.lineTo(0.03, -0.42); c.lineTo(-0.02, -0.2); c.lineTo(-0.11, -0.19); c.closePath(); };
    bolt(ctx); ctx.fillStyle = '#ffd21e'; ctx.fill(); ctx.save(); bolt(ctx); ctx.clip();
    ctx.beginPath(); ctx.moveTo(-0.06, 0.04); ctx.lineTo(0.0, -0.13); ctx.lineTo(0.03, -0.42); ctx.lineTo(-0.02, -0.2); ctx.lineTo(-0.11, -0.19); ctx.closePath(); ctx.fillStyle = '#fff6a0'; ctx.fill();
    ctx.restore(); bolt(ctx); ctx.lineWidth = lw / (k * s); ctx.lineJoin = 'round'; ctx.strokeStyle = '#7a3a04'; ctx.stroke();
    ctx.restore();
  }
  const cr = (t * 0.9) % 1;
  if (fast > 0.3 || cr < 0.12) {
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let j = 0; j < 3; j++) {
      const ph = Math.floor(t * 18) + j * 7, r = (q) => { const v = Math.sin((ph + q) * 91.7) * 43758.5; return v - Math.floor(v); };
      let x = (-0.2 - r(1) * 0.15) * s, y = (-0.55 - r(2) * 0.2) * s; ctx.beginPath(); ctx.moveTo(x, y);
      for (let q = 0; q < 3; q++) { x -= (0.05 + r(q + 3) * 0.05) * s; y += (r(q + 6) - 0.5) * 0.1 * s; ctx.lineTo(x, y); }
      ctx.lineWidth = s * 0.03; ctx.strokeStyle = 'rgba(255,210,40,0.6)'; ctx.stroke(); ctx.lineWidth = s * 0.012; ctx.strokeStyle = '#ffffff'; ctx.stroke();
    }
    ctx.restore();
  }
}
// a glint sweeping across a lens (inside the caller's clip)
function lensGlint(ctx, s, t, x, y, r, ph) {
  const g = (t * 0.5 + ph) % 1; if (g > 0.25) return;
  const u = x + (g / 0.25 * 2.4 - 1.2) * r; ctx.beginPath(); ctx.moveTo(u - r * 0.25, y - r * 1.2); ctx.lineTo(u + r * 0.1, y - r * 1.2); ctx.lineTo(u + r * 0.45, y + r * 1.2); ctx.lineTo(u + 0.1 * r, y + r * 1.2); ctx.closePath(); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fill();
}
// in front: the gear on the head (and the face's extras)
function hatchFront(ctx, s, t, M, tr, sw, lw) {
  const id = CID;
  const tip = (c) => { c.translate(0, (-0.3 + M.lid * 0.06) * s); c.rotate(0.02 + M.brow * 0.25 - tr * 0.08); }; // gear tips down over the eyes when it means business, as the helmets do
  if (id === 'h_glow') { // a gold circlet with a blazing gem on its brow, a core of light on its chest; its eyes flare when it flashes
    const P = Math.max(0, HPOW), pul = 0.5 + 0.5 * Math.sin(t * 3.2);
    ctx.save(); tip(ctx);
    ctx.beginPath(); ctx.moveTo(-0.42 * s, 0.1 * s); ctx.bezierCurveTo(-0.28 * s, -0.05 * s, 0.12 * s, -0.1 * s, 0.42 * s, 0.0); two(ctx, s * 0.085, FR.bandLo, s * 0.06, FR.band);
    ctx.beginPath(); ctx.moveTo(-0.4 * s, 0.075 * s); ctx.bezierCurveTo(-0.28 * s, -0.065 * s, 0.12 * s, -0.11 * s, 0.4 * s, -0.018 * s); ctx.lineWidth = s * 0.018; ctx.strokeStyle = FR.bandHi; ctx.stroke();
    glowGem(ctx, 0.14 * s, -0.07 * s, 0.075 * s, pul, P, lw);
    ctx.restore();
    glowGem(ctx, 0.3 * s, 0.27 * s, 0.085 * s, 0.5 + 0.5 * Math.sin(t * 3.2 - 1.2), P, lw); // the chest core
    if (P > 0.25) for (const [x, y, r] of [[0.27, -0.07, 0.15], [0.03, -0.065, 0.19]]) { const k = clamp((P - 0.25) / 0.5, 0, 1), gl = ctx.createRadialGradient(x * s, y * s, 0, x * s, y * s, r * 1.4 * s); gl.addColorStop(0, 'rgba(255,255,255,' + (0.9 * k).toFixed(3) + ')'); gl.addColorStop(0.55, 'rgba(255,240,140,' + (0.55 * k).toFixed(3) + ')'); gl.addColorStop(1, 'rgba(255,220,90,0)'); ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(x * s, y * s, r * 1.4 * s, 0, TAU); ctx.fill(); }
    glowMotes(ctx, s, t, P, true);
  } else if (id === 'h_dash') { // racing goggles pushed up on the forehead, on a strap round the head
    ctx.save(); tip(ctx);
    ctx.beginPath(); ctx.moveTo(-0.44 * s, 0.1 * s); ctx.bezierCurveTo(-0.3 * s, -0.02 * s, 0.1 * s, -0.06 * s, 0.42 * s, 0.03 * s); two(ctx, s * 0.1, FR.rimLine, s * 0.075, FR.strap);
    ctx.beginPath(); ctx.moveTo(-0.4 * s, 0.07 * s); ctx.bezierCurveTo(-0.28 * s, -0.02 * s, 0.1 * s, -0.05 * s, 0.4 * s, 0.01 * s); ctx.lineWidth = s * 0.018; ctx.strokeStyle = FR.strapHi; ctx.stroke();
    for (const [x, y, rx, ry] of [[0.05, -0.04, 0.12, 0.1], [0.29, -0.02, 0.085, 0.09]]) {
      ctx.beginPath(); ctx.ellipse(x * s, y * s, (rx + 0.03) * s, (ry + 0.03) * s, 0, 0, TAU); ctx.fillStyle = FR.rimLo; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = FR.rimLine; ctx.stroke();
      ctx.beginPath(); ctx.ellipse((x - 0.008) * s, (y - 0.01) * s, (rx + 0.018) * s, (ry + 0.018) * s, 0, 0, TAU); ctx.fillStyle = FR.rim; ctx.fill();
      ctx.save(); ctx.beginPath(); ctx.ellipse(x * s, y * s, rx * s, ry * s, 0, 0, TAU); ctx.fillStyle = FR.lensLo; ctx.fill(); ctx.clip();
      ctx.beginPath(); ctx.ellipse((x - 0.025) * s, (y - 0.025) * s, rx * s, ry * s, 0, 0, TAU); ctx.fillStyle = FR.lens; ctx.fill();
      ctx.beginPath(); ctx.ellipse((x - rx * 0.35) * s, (y - ry * 0.35) * s, rx * 0.32 * s, ry * 0.18 * s, -0.6, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill();
      lensGlint(ctx, s, t, x * s, y * s, rx * s, x);
      ctx.restore(); ctx.beginPath(); ctx.ellipse(x * s, y * s, rx * s, ry * s, 0, 0, TAU); ctx.lineWidth = lw; ctx.strokeStyle = FR.rimLine; ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(0.17 * s, -0.04 * s); ctx.lineTo(0.205 * s, -0.035 * s); ctx.lineWidth = s * 0.035; ctx.strokeStyle = FR.rimLine; ctx.stroke(); // the bridge
    ctx.restore();
    // the scarf wrapped round its neck, knotted at the back (its end streams behind: hatchBack)
    const wrap = () => { ctx.beginPath(); ctx.moveTo(-0.36 * s, 0.06 * s); ctx.bezierCurveTo(-0.1 * s, 0.24 * s, 0.2 * s, 0.26 * s, 0.4 * s, 0.14 * s); ctx.lineTo(0.42 * s, 0.24 * s); ctx.bezierCurveTo(0.2 * s, 0.36 * s, -0.12 * s, 0.34 * s, -0.36 * s, 0.17 * s); ctx.closePath(); };
    wrap(); ctx.fillStyle = FR.scarfLo; ctx.fill(); ctx.save(); ctx.clip(); ctx.translate(-0.01 * s, -0.025 * s); wrap(); ctx.fillStyle = FR.scarf; ctx.fill();
    for (const x of [-0.18, 0.02, 0.22]) { ctx.beginPath(); ctx.moveTo(x * s, 0.1 * s); ctx.lineTo((x + 0.02) * s, 0.4 * s); ctx.lineWidth = s * 0.035; ctx.strokeStyle = '#e8402a'; ctx.stroke(); }
    ctx.restore(); wrap(); ctx.lineWidth = lw; ctx.strokeStyle = FR.scarfLine; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-0.36 * s, 0.12 * s, 0.07 * s, 0.075 * s, 0, 0, TAU); ctx.fillStyle = FR.scarfLo; ctx.fill(); ctx.stroke(); // the knot
  } else if (id === 'h_swoop') { // a leather flying cap: fur trim, an ear flap with its strap, goggles up on top
    ctx.save(); tip(ctx);
    const dome = (c) => { c.beginPath(); c.moveTo(-0.44 * s, 0.06 * s); c.bezierCurveTo(-0.46 * s, -0.26 * s, -0.22 * s, -0.44 * s, 0.02 * s, -0.44 * s); c.bezierCurveTo(0.26 * s, -0.44 * s, 0.44 * s, -0.26 * s, 0.43 * s, 0.03 * s); c.quadraticCurveTo(0, -0.04 * s, -0.44 * s, 0.06 * s); c.closePath(); };
    form(ctx, dome, { d: s * 0.06, lo: FR.capLo, base: FR.cap, hi: FR.capHi, line: FR.capLine, lw, noWeight: true, hiK: 0.5, key: 'hSwCap' + s.toFixed(2), box: [-0.47 * s, -0.45 * s, 0.45 * s, 0.08 * s],
      inner: (c) => { c.beginPath(); c.moveTo(0.0, -0.44 * s); c.quadraticCurveTo(0.04 * s, -0.2 * s, 0.02 * s, -0.02 * s); c.setLineDash([s * 0.03, s * 0.025]); c.lineWidth = Math.max(0.8, s * 0.014); c.strokeStyle = FR.capLine; c.stroke(); c.setLineDash([]); } });
    ctx.beginPath(); ctx.moveTo(-0.45 * s, 0.07 * s); ctx.quadraticCurveTo(0, -0.05 * s, 0.44 * s, 0.04 * s); two(ctx, s * 0.085, FR.furLo, s * 0.06, FR.fur); // the fur trim
    form(ctx, (c) => { c.beginPath(); c.moveTo(-0.43 * s, 0.05 * s); c.lineTo(-0.25 * s, 0.03 * s); c.quadraticCurveTo(-0.22 * s, 0.26 * s, -0.31 * s, 0.3 * s); c.quadraticCurveTo(-0.43 * s, 0.28 * s, -0.43 * s, 0.05 * s); c.closePath(); }, { d: s * 0.035, lo: FR.capLo, base: FR.cap, hi: FR.capHi, line: FR.capLine, lw, noWeight: true }); // the ear flap
    ctx.beginPath(); ctx.moveTo(-0.3 * s, 0.29 * s); ctx.quadraticCurveTo(-0.2 * s + Math.sin(t * 4) * 0.02 * s, 0.38 * s, -0.12 * s, 0.34 * s); two(ctx, s * 0.04, FR.capLine, s * 0.022, FR.capLo); // its loose strap
    for (const [x, r] of [[-0.04, 0.085], [0.17, 0.075]]) { ctx.beginPath(); ctx.arc(x * s, -0.2 * s, (r + 0.025) * s, 0, TAU); ctx.fillStyle = FR.rim; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = FR.rimLine; ctx.stroke(); ctx.beginPath(); ctx.arc(x * s, -0.2 * s, r * s, 0, TAU); ctx.fillStyle = FR.lensLo; ctx.fill(); ctx.beginPath(); ctx.arc((x - 0.015) * s, -0.215 * s, r * 0.85 * s, 0, TAU); ctx.fillStyle = FR.lens; ctx.fill(); ctx.beginPath(); ctx.ellipse((x - r * 0.4) * s, (-0.2 - r * 0.4) * s, r * 0.3 * s, r * 0.16 * s, -0.6, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill(); }
    ctx.beginPath(); ctx.moveTo(0.04 * s, -0.2 * s); ctx.lineTo(0.1 * s, -0.2 * s); ctx.lineWidth = s * 0.03; ctx.strokeStyle = FR.rimLine; ctx.stroke();
    for (const [x, r] of [[-0.04, 0.085], [0.17, 0.075]]) { ctx.save(); ctx.beginPath(); ctx.arc(x * s, -0.2 * s, r * s, 0, TAU); ctx.clip(); lensGlint(ctx, s, t, x * s, -0.2 * s, r * s, 0.3 + x); ctx.restore(); }
    skyBadge(ctx, s, t, 0.3 * s, -0.06 * s, lw); // a gold pilot's wings pin on the front of the cap
    ctx.restore();
    skyWind(ctx, s, t, tr);
  } else if (id === 'h_bulk') { // a battered iron pot of a helmet: rivets round the brim, rust, a dent
    ctx.save(); tip(ctx);
    tankHorns(ctx, s, lw);
    const dome = (c) => { c.beginPath(); c.moveTo(-0.43 * s, 0.0); c.bezierCurveTo(-0.45 * s, -0.3 * s, -0.24 * s, -0.47 * s, 0.01 * s, -0.47 * s); c.bezierCurveTo(0.26 * s, -0.47 * s, 0.46 * s, -0.3 * s, 0.44 * s, 0.0); c.closePath(); };
    form(ctx, dome, { d: s * 0.07, lo: FR.ironLo, base: FR.iron, hi: FR.ironHi, line: FR.ironLine, lw, noWeight: true, hiK: 0.45, key: 'hBkHelm' + s.toFixed(2), box: [-0.46 * s, -0.48 * s, 0.46 * s, 0.02 * s],
      inner: (c) => {
        for (const [x, y, rx, ry, a] of [[0.22, -0.18, 0.09, 0.05, 0.4], [-0.25, -0.1, 0.07, 0.04, -0.3], [-0.02, -0.36, 0.05, 0.03, 0.1]]) { c.beginPath(); c.ellipse(x * s, y * s, rx * s, ry * s, a, 0, TAU); c.fillStyle = FR.rustLo; c.fill(); c.beginPath(); c.ellipse((x - 0.01) * s, (y - 0.008) * s, rx * 0.75 * s, ry * 0.7 * s, a, 0, TAU); c.fillStyle = FR.rust; c.fill(); }
        c.beginPath(); c.moveTo(0.06 * s, -0.42 * s); c.quadraticCurveTo(0.13 * s, -0.36 * s, 0.1 * s, -0.28 * s); c.lineWidth = Math.max(0.8, s * 0.016); c.strokeStyle = FR.ironLine; c.stroke(); // the dent
        c.beginPath(); c.moveTo(0.075 * s, -0.41 * s); c.quadraticCurveTo(0.14 * s, -0.35 * s, 0.115 * s, -0.29 * s); c.strokeStyle = FR.ironHi; c.stroke();
      } });
    form(ctx, (c) => { c.beginPath(); c.ellipse(0.01 * s, 0.0, 0.5 * s, 0.075 * s, 0.02, 0, TAU); }, { d: s * 0.03, lo: FR.ironLo, base: FR.iron, hi: FR.ironHi, line: FR.ironLine, lw, noWeight: true, key: 'hBkBrim' + s.toFixed(2), box: [-0.5 * s, -0.08 * s, 0.52 * s, 0.08 * s] }); // the brim
    for (let i = 0; i < 7; i++) { const a = Math.PI * (0.08 + i * 0.14), x = Math.cos(a) * -0.46 * s + 0.01 * s, y = Math.sin(a) * 0.05 * s; ctx.beginPath(); ctx.arc(x, y, 0.022 * s, 0, TAU); ctx.fillStyle = FR.ironHi; ctx.fill(); ctx.lineWidth = lw * 0.8; ctx.strokeStyle = FR.ironLine; ctx.stroke(); }
    tankHelm(ctx, s, t, M, lw);
    ctx.restore();
  } else if (id === 'h_pick') { // a rusty miner's hard hat with its lamp
    ctx.save(); tip(ctx);
    const dome = (c) => { c.beginPath(); c.moveTo(-0.42 * s, 0.0); c.bezierCurveTo(-0.44 * s, -0.3 * s, -0.24 * s, -0.46 * s, 0.0, -0.46 * s); c.bezierCurveTo(0.24 * s, -0.46 * s, 0.44 * s, -0.3 * s, 0.42 * s, 0.0); c.closePath(); };
    form(ctx, dome, { d: s * 0.07, lo: FR.hatLo, base: FR.hat, hi: FR.hatHi, line: FR.hatLine, lw, noWeight: true, hiK: 0.5, key: 'hPkHat' + s.toFixed(2), box: [-0.45 * s, -0.47 * s, 0.45 * s, 0.02 * s],
      inner: (c) => {
        c.beginPath(); c.moveTo(-0.02 * s, -0.46 * s); c.quadraticCurveTo(0.0, -0.2 * s, -0.01 * s, 0.0); c.lineWidth = s * 0.05; c.strokeStyle = FR.hatLo; c.stroke(); // the ridge
        for (const [x, y, r] of [[-0.28, -0.12, 0.05], [0.3, -0.08, 0.035], [-0.12, -0.32, 0.03], [0.18, -0.3, 0.025]]) { c.beginPath(); c.arc(x * s, y * s, r * s, 0, TAU); c.fillStyle = FR.rustLo; c.fill(); c.beginPath(); c.arc((x - 0.008) * s, (y - 0.008) * s, r * 0.7 * s, 0, TAU); c.fillStyle = FR.rust; c.fill(); }
      } });
    form(ctx, (c) => { c.beginPath(); c.ellipse(0.04 * s, 0.0, 0.5 * s, 0.07 * s, 0.03, 0, TAU); }, { d: s * 0.03, lo: FR.hatLo, base: FR.hat, hi: FR.hatHi, line: FR.hatLine, lw, noWeight: true, key: 'hPkBrim' + s.toFixed(2), box: [-0.47 * s, -0.08 * s, 0.55 * s, 0.08 * s] });
    // the lamp: a steel housing on the front, its lens lit
    ctx.save(); ctx.translate(0.3 * s, -0.2 * s); ctx.rotate(0.35);
    form(ctx, (c) => { c.beginPath(); c.roundRect(-0.07 * s, -0.06 * s, 0.14 * s, 0.12 * s, 0.03 * s); }, { d: s * 0.02, lo: FR.steelLo, base: FR.steel, hi: FR.steelHi, line: FR.steelLine, lw, noWeight: true });
    const fl = 0.85 + 0.15 * Math.sin(t * 7);
    { const gl = ctx.createRadialGradient(0.08 * s, 0, 0, 0.08 * s, 0, 0.14 * s); gl.addColorStop(0, 'rgba(255,236,150,' + (0.7 * fl).toFixed(3) + ')'); gl.addColorStop(1, 'rgba(255,220,120,0)'); ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(0.08 * s, 0, 0.14 * s, 0, TAU); ctx.fill(); }
    ctx.beginPath(); ctx.ellipse(0.075 * s, 0, 0.03 * s, 0.05 * s, 0, 0, TAU); ctx.fillStyle = FR.lamp; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = FR.steelLine; ctx.stroke();
    { const sweep = Math.sin(t * 0.9) * 0.12, fl2 = 0.8 + 0.2 * Math.sin(t * 11) * Math.sin(t * 3.7); ctx.save(); ctx.rotate(sweep); ctx.globalAlpha = 0.22 * fl2; ctx.beginPath(); ctx.moveTo(0.09 * s, -0.04 * s); ctx.lineTo(0.95 * s, -0.24 * s); ctx.quadraticCurveTo(1.02 * s, 0, 0.95 * s, 0.24 * s); ctx.lineTo(0.09 * s, 0.04 * s); ctx.closePath(); ctx.fillStyle = '#fff2a8'; ctx.fill(); ctx.globalAlpha = 0.3 * fl2; ctx.beginPath(); ctx.moveTo(0.09 * s, -0.02 * s); ctx.lineTo(0.8 * s, -0.09 * s); ctx.lineTo(0.8 * s, 0.09 * s); ctx.lineTo(0.09 * s, 0.02 * s); ctx.closePath(); ctx.fill(); ctx.restore(); } // its beam sweeps the dark
    ctx.restore();
    minerGoggles(ctx, s, t, lw);
    ctx.restore();
    ctx.fillStyle = 'rgba(60,40,50,0.28)'; for (const [x, y, rx, ry] of [[-0.24, 0.14, 0.07, 0.035], [0.4, 0.06, 0.04, 0.022], [-0.1, 0.3, 0.05, 0.025]]) { ctx.beginPath(); ctx.ellipse(x * s, y * s, rx * s, ry * s, 0.2, 0, TAU); ctx.fill(); } // soot from the mine
  } else if (id === 'h_sun') { // embers always rising off it (a shower of them on the roar); its eyes burn
    const P = Math.max(0, HPOW), n = 7 + Math.round(P * 7);
    for (let i = 0; i < n; i++) { const u = (t * (0.55 + P * 0.6) + i / n) % 1, x = (Math.sin(i * 2.3 + 1) * 0.3 + 0.02 + Math.sin(t * 2 + i) * 0.06 * u) * s, y = (-0.45 - u * 0.6) * s, r = (0.03 + 0.014 * (i % 2)) * s * (1 - u * 0.6); ctx.globalAlpha = Math.min(1, (1 - u) * 1.6); ctx.fillStyle = i % 2 ? '#ffd23a' : '#ff7a1a'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
  }
}
// the Flyer's gold wings pin: two swept wings on a round boss; a shine runs across it
function skyBadge(ctx, s, t, x, y, lw) {
  ctx.save(); ctx.translate(x, y);
  for (const sd of [-1, 1]) { ctx.save(); ctx.scale(sd, 1); ctx.beginPath(); ctx.moveTo(0.03 * s, -0.02 * s); ctx.quadraticCurveTo(0.1 * s, -0.06 * s, 0.17 * s, -0.045 * s); ctx.lineTo(0.13 * s, -0.02 * s); ctx.lineTo(0.15 * s, -0.005 * s); ctx.lineTo(0.1 * s, 0.005 * s); ctx.lineTo(0.11 * s, 0.022 * s); ctx.quadraticCurveTo(0.06 * s, 0.03 * s, 0.03 * s, 0.02 * s); ctx.closePath(); ctx.fillStyle = '#f2b52a'; ctx.fill(); ctx.lineWidth = lw * 0.8; ctx.strokeStyle = '#7a4a04'; ctx.stroke(); ctx.restore(); }
  ctx.beginPath(); ctx.arc(0, 0, 0.04 * s, 0, TAU); ctx.fillStyle = '#ffd84a'; ctx.fill(); ctx.lineWidth = lw * 0.8; ctx.strokeStyle = '#7a4a04'; ctx.stroke();
  ctx.beginPath(); ctx.arc(-0.01 * s, -0.01 * s, 0.018 * s, 0, TAU); ctx.fillStyle = '#fff6c0'; ctx.fill();
  const g = (t * 0.4 + 0.5) % 1; if (g < 0.2) { const u = (g / 0.2 * 2 - 1) * 0.2 * s; ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.moveTo(u - 0.012 * s, -0.06 * s); ctx.lineTo(u + 0.02 * s, -0.06 * s); ctx.lineTo(u + 0.01 * s, 0.04 * s); ctx.lineTo(u - 0.022 * s, 0.04 * s); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}
// curls of wind always playing round the Flyer (streaming straight back when it flies)
function skyWind(ctx, s, t, tr) {
  ctx.save(); ctx.lineCap = 'round'; const fast = Math.max(0, tr);
  for (let i = 0; i < 2; i++) {
    const u = (t * 0.45 + i * 0.5) % 1, a = Math.sin(u * Math.PI), x = (-0.45 - u * 0.6) * s, y = (i ? 0.3 : -0.55) * s + Math.sin(u * 6 + i) * 0.04 * s;
    ctx.globalAlpha = 0.9 * a; ctx.lineWidth = s * 0.028; ctx.strokeStyle = '#ffffff'; ctx.beginPath();
    if (fast > 0.3) { ctx.moveTo(x, y); ctx.lineTo(x - 0.35 * s, y); }
    else { ctx.moveTo(x + 0.22 * s, y + 0.02 * s); ctx.quadraticCurveTo(x + 0.05 * s, y + 0.05 * s, x, y - 0.03 * s); ctx.arc(x + 0.05 * s, y - 0.03 * s, 0.05 * s, Math.PI, Math.PI * 2.6); }
    ctx.stroke();
  }
  ctx.restore();
}
// the Tank's helmet extras (in the helmet's frame): two stubby iron horns, a riveted ridge, rust running from the rivets, steam out of a vent
function tankHelm(ctx, s, t, M, lw) {
  ctx.beginPath(); ctx.moveTo(-0.28 * s, -0.33 * s); ctx.quadraticCurveTo(0.01 * s, -0.54 * s, 0.3 * s, -0.33 * s); two(ctx, s * 0.06, FR.ironLine, s * 0.04, FR.ironLo);
  for (let i = 0; i < 5; i++) { const u = 0.15 + i * 0.175, x = lerp(-0.28, 0.3, u) * s, y = (-0.33 - Math.sin(u * Math.PI) * 0.105) * s; ctx.beginPath(); ctx.moveTo(x, y + 0.02 * s); ctx.quadraticCurveTo(x + 0.01 * s, y + 0.06 * s, x, y + (0.07 + (i % 2) * 0.04) * s); ctx.lineWidth = s * 0.014; ctx.strokeStyle = 'rgba(184,100,44,0.75)'; ctx.stroke(); ctx.beginPath(); ctx.arc(x, y, 0.02 * s, 0, TAU); ctx.fillStyle = FR.ironHi; ctx.fill(); ctx.lineWidth = lw * 0.8; ctx.strokeStyle = FR.ironLine; ctx.stroke(); }
  const u = (t * (M.brow > 0.3 ? 0.9 : 0.45)) % 1; if (u < 0.55) for (let i = 0; i < 3; i++) { const v = clamp(u / 0.55 * 1.3 - i * 0.15, 0, 1); if (v <= 0) continue; ctx.globalAlpha = 0.7 * (1 - v); ctx.fillStyle = '#f2f2ee'; ctx.beginPath(); ctx.arc((-0.36 - v * 0.2 - i * 0.03) * s, (-0.2 - v * 0.35) * s, (0.04 + v * 0.07) * s, 0, TAU); ctx.fill(); } // a puff of steam off the vent
  ctx.globalAlpha = 1;
  ctx.beginPath(); ctx.ellipse(-0.36 * s, -0.17 * s, 0.035 * s, 0.025 * s, -0.5, 0, TAU); ctx.fillStyle = FR.ironLine; ctx.fill();
}
function tankHorns(ctx, s, lw) { // two stubby iron horns rising out of the helmet's sides (roots behind the dome)
  for (const sd of [-1, 1]) { ctx.save(); ctx.translate((0.01 + sd * 0.35) * s, -0.2 * s); ctx.scale(sd, 1); ctx.rotate(0.3); ctx.scale(1.45, 1.45);
    form(ctx, (c) => { c.beginPath(); c.moveTo(-0.07 * s, 0.05 * s); c.quadraticCurveTo(0.02 * s, -0.02 * s, 0.1 * s, -0.17 * s); c.quadraticCurveTo(0.09 * s, -0.02 * s, 0.07 * s, 0.07 * s); c.closePath(); }, { d: s * 0.02, lo: FR.ironLo, base: FR.iron, hi: FR.ironHi, line: FR.ironLine, lw: lw / 1.45, noWeight: true });
    ctx.beginPath(); ctx.moveTo(0.06 * s, -0.08 * s); ctx.quadraticCurveTo(0.075 * s, -0.04 * s, 0.07 * s, 0.0); ctx.lineWidth = s * 0.018; ctx.strokeStyle = FR.rust; ctx.stroke();
    ctx.restore(); }
}
// the Driller's welding goggles strapped round its hard hat (in the hat's frame)
function minerGoggles(ctx, s, t, lw) {
  ctx.beginPath(); ctx.moveTo(-0.42 * s, -0.12 * s); ctx.quadraticCurveTo(-0.1 * s, -0.2 * s, 0.2 * s, -0.17 * s); two(ctx, s * 0.06, FR.steelLine, s * 0.04, '#4a3a30');
  for (const [x, y, r] of [[-0.2, -0.155, 0.075], [0.02, -0.175, 0.07]]) {
    ctx.beginPath(); ctx.arc(x * s, y * s, (r + 0.022) * s, 0, TAU); ctx.fillStyle = FR.rust; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = FR.steelLine; ctx.stroke();
    ctx.save(); ctx.beginPath(); ctx.arc(x * s, y * s, r * s, 0, TAU); ctx.fillStyle = '#2e3a2c'; ctx.fill(); ctx.clip();
    ctx.beginPath(); ctx.arc((x - 0.02) * s, (y - 0.02) * s, r * 0.8 * s, 0, TAU); ctx.fillStyle = '#4e6a48'; ctx.fill(); lensGlint(ctx, s, t, x * s, y * s, r * s, 0.6 + x);
    ctx.restore(); ctx.beginPath(); ctx.arc(x * s, y * s, r * s, 0, TAU); ctx.lineWidth = lw; ctx.strokeStyle = FR.steelLine; ctx.stroke();
  }
}
// a cut gem of light: a rounded diamond in a gold setting, a star in its heart that pulses
function glowGem(ctx, x, y, r, pul, P, lw) {
  const R = r * (1 + 0.08 * pul + 0.25 * P);
  const gl = ctx.createRadialGradient(x, y, 0, x, y, R * 2.4); gl.addColorStop(0, 'rgba(255,250,200,' + (0.5 + 0.3 * pul + 0.2 * P).toFixed(3) + ')'); gl.addColorStop(1, 'rgba(255,220,90,0)'); ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(x, y, R * 2.4, 0, TAU); ctx.fill();
  const d = (k) => { ctx.beginPath(); ctx.moveTo(x, y - R * k); ctx.quadraticCurveTo(x + R * 0.2 * k, y - R * 0.2 * k, x + R * k, y); ctx.quadraticCurveTo(x + R * 0.2 * k, y + R * 0.2 * k, x, y + R * k); ctx.quadraticCurveTo(x - R * 0.2 * k, y + R * 0.2 * k, x - R * k, y); ctx.quadraticCurveTo(x - R * 0.2 * k, y - R * 0.2 * k, x, y - R * k); ctx.closePath(); };
  ctx.beginPath(); ctx.arc(x, y, R * 0.95, 0, TAU); ctx.fillStyle = FR.bandLo; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = FR.crysLine; ctx.stroke();
  ctx.beginPath(); ctx.arc(x - R * 0.06, y - R * 0.06, R * 0.78, 0, TAU); ctx.fillStyle = FR.crys; ctx.fill();
  d(0.85 + 0.3 * pul + P * 0.4); ctx.fillStyle = '#ffffff'; ctx.fill();
}
// the Driller's beak: a steel drill, rusty at its collar; it spins (HSPIN) when it drills
function hatchDrill(ctx, s, M, lw) {
  if (!HSPIN) { const r = (HT * 0.35) % 1; if (r < 0.18) HSPIN = HT * 60; } // at rest it revs its drill now and then
  ctx.save(); ctx.translate(0.3 * s, 0.1 * s); ctx.rotate(-0.06 * M.smirk);
  const L = 0.34 * s, R = 0.085 * s;
  ctx.beginPath(); ctx.ellipse(0, 0, 0.05 * s, R * 1.25, 0, 0, TAU); ctx.fillStyle = FR.rustLo; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = FR.steelLine; ctx.stroke(); // the collar
  ctx.beginPath(); ctx.ellipse(-0.006 * s, -0.01 * s, 0.035 * s, R * 1.05, 0, 0, TAU); ctx.fillStyle = FR.rust; ctx.fill();
  const cone = () => { ctx.beginPath(); ctx.moveTo(0.02 * s, -R); ctx.lineTo(L, 0); ctx.lineTo(0.02 * s, R); ctx.quadraticCurveTo(-0.01 * s, 0, 0.02 * s, -R); ctx.closePath(); };
  cone(); ctx.fillStyle = FR.steelLo; ctx.fill(); ctx.save(); ctx.clip();
  ctx.beginPath(); ctx.moveTo(0.02 * s, -R); ctx.lineTo(L, 0); ctx.lineTo(0.02 * s, -R * 0.15); ctx.closePath(); ctx.fillStyle = FR.steel; ctx.fill();
  const ph = ((HSPIN / TAU) % 1 + 1) % 1; // the thread: diagonal ridges sliding along as it turns
  for (let i = -1; i < 6; i++) { const x = 0.02 * s + (i + ph) * 0.06 * s; ctx.beginPath(); ctx.moveTo(x, -R * 1.1); ctx.lineTo(x + 0.05 * s, R * 1.1); ctx.lineWidth = s * 0.016; ctx.strokeStyle = FR.steelLine; ctx.globalAlpha = 0.55; ctx.stroke(); ctx.beginPath(); ctx.moveTo(x - 0.012 * s, -R * 1.1); ctx.lineTo(x + 0.038 * s, R * 1.1); ctx.lineWidth = s * 0.01; ctx.strokeStyle = FR.steelHi; ctx.globalAlpha = 0.8; ctx.stroke(); }
  ctx.globalAlpha = 1; ctx.fillStyle = FR.rust; for (const [x, y, r] of [[0.07, 0.03, 0.014], [0.12, -0.03, 0.01]]) { ctx.beginPath(); ctx.arc(x * s, y * s, r * s, 0, TAU); ctx.fill(); }
  ctx.restore(); cone(); ctx.lineWidth = lw; ctx.strokeStyle = FR.steelLine; ctx.lineJoin = 'round'; ctx.stroke();
  if (HSPIN > 20) { ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = s * 0.012; for (let i = 0; i < 3; i++) { const y = (-0.6 + i * 0.6) * R; ctx.beginPath(); ctx.moveTo(L * 0.4, y * 1.6); ctx.lineTo(L * 0.85, y * 1.25); ctx.stroke(); } } // a blur of speed
  ctx.restore();
}
function spike(ctx, bx, by, tx, ty, hw, c1, c2, line, lw) { // a pointed feather / shell prong: lit half, shaded half, thin edge
  const dx = tx - bx, dy = ty - by, l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * hw, ny = (dx / l) * hw, k = nx * -0.5 + ny * -0.87 > 0 ? 1 : -1;
  ctx.beginPath(); ctx.moveTo(bx + nx, by + ny); ctx.lineTo(tx, ty); ctx.lineTo(bx - nx, by - ny); ctx.closePath(); ctx.fillStyle = c2; ctx.fill();
  ctx.beginPath(); ctx.moveTo(bx + nx * k, by + ny * k); ctx.lineTo(tx, ty); ctx.lineTo(bx, by); ctx.closePath(); ctx.fillStyle = c1; ctx.fill();
  ctx.beginPath(); ctx.moveTo(bx + nx, by + ny); ctx.lineTo(tx, ty); ctx.lineTo(bx - nx, by - ny); ctx.lineJoin = 'round'; ctx.lineWidth = lw; ctx.strokeStyle = line; ctx.stroke();
}
const poly = (c, P, s, ox = 0, oy = 0) => { c.beginPath(); P.forEach(([x, y], i) => (i ? c.lineTo((x + ox) * s, (y + oy) * s) : c.moveTo((x + ox) * s, (y + oy) * s))); };
const two = (c, w1, c1, w2, c2) => { c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = w1; c.strokeStyle = c1; c.stroke(); c.lineWidth = w2; c.strokeStyle = c2; c.stroke(); };
const PRONG = [[-0.33, -0.3, -0.5, -0.6], [0.3, -0.32, 0.45, -0.6]];
// behind the shell: what sticks up out of it
function helmCrest(ctx, id, s, t, tr, sw, lw) {
  if (id === 'thunder') { // feathers on end, two broken shell prongs
    for (let i = 0; i < 5; i++) { const x = -0.3 + i * 0.14, a = 0.8 - i * 0.32 + tr * 0.5 + Math.sin(t * 31 + i * 2) * 0.04, L = 0.34 + (i % 2) * 0.12; spike(ctx, x * s, -0.4 * s, (x - Math.sin(a) * L) * s, (-0.4 - Math.cos(a) * L) * s, 0.05 * s, FR.hi, FR.base, FR.line, lw); }
    for (const [bx, by, tx, ty] of PRONG) spike(ctx, bx * s, by * s, tx * s, ty * s, 0.075 * s, FR.shellHi, FR.shellLo, FR.shellLine, lw);
  } else if (id === 'bomb') { // the fuse twig, burning down
    const f = clamp(FUSE, 0.12, 1), tx = (0.03 + 0.2 * f) * s, ty = (-0.5 - 0.26 * f) * s, fl = 0.8 + 0.3 * Math.sin(t * 40) * Math.sin(t * 17);
    ctx.beginPath(); ctx.moveTo(0.02 * s, -0.46 * s); ctx.quadraticCurveTo(0.03 * s, (-0.5 - 0.22 * f) * s, tx, ty); two(ctx, s * 0.085, '#1a1210', s * 0.05, '#a2805a');
    ctx.fillStyle = 'rgba(255,110,30,0.4)'; ctx.beginPath(); ctx.arc(tx, ty, s * 0.15 * fl, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffd23a'; ctx.beginPath(); ctx.arc(tx, ty, s * 0.085 * fl, 0, TAU); ctx.fill(); ctx.fillStyle = '#fffbe0'; ctx.beginPath(); ctx.arc(tx, ty, s * 0.04, 0, TAU); ctx.fill();
    ctx.beginPath(); for (let i = 0; i < 4; i++) { const a = t * 9 + i * 1.57; ctx.moveTo(tx + Math.cos(a) * 0.07 * s, ty + Math.sin(a) * 0.07 * s); ctx.lineTo(tx + Math.cos(a) * 0.17 * s * fl, ty + Math.sin(a) * 0.17 * s * fl); }
    ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1, s * 0.022); ctx.strokeStyle = '#ffe27a'; ctx.stroke();
  } else if (id === 'tornado') { // head feathers swept into a swirl
    const cx = (-0.06 - tr * 0.12) * s, cy = -0.66 * s;
    ctx.beginPath(); ctx.moveTo(0.02 * s, -0.44 * s);
    for (let i = 24; i >= 0; i--) { const u = i / 24, a = 1.2 + u * TAU * 1.15 + sw * 0.12, r = (0.035 + u * 0.19) * s; ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.85); }
    two(ctx, s * 0.12, FR.line, s * 0.085, FR.base);
    ctx.beginPath(); for (let i = 20; i >= 4; i--) { const u = i / 24, a = 1.2 + u * TAU * 1.15 + sw * 0.12, r = (0.035 + u * 0.19) * s - s * 0.018; const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.85; if (i === 20) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.lineWidth = s * 0.025; ctx.strokeStyle = FR.hi; ctx.stroke();
  } else if (id === 'phoenix') { // a crest of live flame: five tongues, each with its own flicker, licking back in flight
    for (let i = 0; i < 5; i++) {
      const x = -0.3 + i * 0.15, f = 0.85 + 0.15 * Math.sin(t * 13 + i * 2.1) * Math.sin(t * 7.3 + i), L = (0.36 + (i === 2 ? 0.2 : i % 2 ? 0.1 : 0)) * f;
      flameTongue(ctx, x * s, -0.4 * s, L * s, 0.1 * s, -0.5 + i * 0.25 - tr * 0.6 + Math.sin(t * 5 + i) * 0.08, FR.flame, FR.flameHi, FR.flameCore);
    }
  } else if (id === 'tock') { // twin alarm bells on a brass bow, the hammer between them (it rattles when it rings)
    const ring = tr > 0.3 || Math.sin(t * 1.3) > 0.85, jit = ring ? Math.sin(t * 60) * 0.12 : 0;
    ctx.beginPath(); ctx.arc(0.01 * s, -0.5 * s, 0.3 * s, Math.PI * 1.12, Math.PI * 1.88); two(ctx, s * 0.07, FR.brassLo, s * 0.04, FR.brass);
    for (const sd of [-1, 1]) {
      ctx.save(); ctx.translate(sd * 0.24 * s, -0.66 * s); ctx.rotate(sd * (0.5 + jit * 0.3));
      form(ctx, (c) => { c.beginPath(); c.moveTo(-0.15 * s, 0.07 * s); c.bezierCurveTo(-0.15 * s, -0.12 * s, 0.15 * s, -0.12 * s, 0.15 * s, 0.07 * s); c.closePath(); }, { d: s * 0.04, lo: FR.brassLo, base: FR.brass, hi: FR.brassHi, line: FR.line, lw, noWeight: true, key: 'stkBell' + s.toFixed(2), box: [-0.15 * s, -0.08 * s, 0.15 * s, 0.07 * s] });
      ctx.beginPath(); ctx.arc(0, -0.1 * s, 0.03 * s, 0, TAU); ctx.fillStyle = FR.brassLo; ctx.fill();
      ctx.restore();
    }
    ctx.save(); ctx.translate(0.01 * s, -0.5 * s); ctx.rotate(jit * 3);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -0.2 * s); two(ctx, s * 0.05, FR.line, s * 0.025, FR.brassHi);
    ctx.beginPath(); ctx.arc(0, -0.22 * s, 0.045 * s, 0, TAU); ctx.fillStyle = FR.brass; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = FR.line; ctx.stroke();
    ctx.restore();
  } else if (id === 'bubble') { // a bubble wand stuck in the shell, a soap film shimmering in its ring
    const wx = (0.34 - tr * 0.1) * s, wy = (-0.86 + Math.sin(t * 2.2) * 0.02) * s;
    ctx.beginPath(); ctx.moveTo(0.1 * s, -0.42 * s); ctx.quadraticCurveTo(0.2 * s, -0.6 * s, wx - 0.08 * s, wy + 0.1 * s); two(ctx, s * 0.06, FR.wingLo, s * 0.035, FR.wing);
    bubbleBall(ctx, wx, wy, 0.13 * s, t, 0.75);
    ctx.beginPath(); ctx.arc(wx, wy, 0.13 * s, 0, TAU); two(ctx, s * 0.055, FR.wingLo, s * 0.03, FR.wingHi);
  } else if (id === 'glue') { // a blob of goo sat on top
    const w = Math.sin(t * 5) * 0.02;
    ctx.beginPath(); ctx.ellipse(0.02 * s, -0.5 * s, (0.2 + w) * s, (0.11 - w) * s, 0, 0, TAU); ctx.fillStyle = FR.goo; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = FR.gooLine; ctx.stroke();
    ctx.beginPath(); ctx.arc((0.05 + w) * s, -0.66 * s, 0.055 * s, 0, TAU); ctx.fill(); ctx.stroke();
  }
}
// painted on the shell (clipped to it)
function helmInner(c, id, s, t, lw) {
  if (id === 'thunder') { // scorched, a zigzag crack that glows
    c.fillStyle = 'rgba(52,36,22,0.6)'; poly(c, [[-0.5, -0.3], [-0.36, -0.22], [-0.29, -0.33], [-0.19, -0.25], [-0.1, -0.37], [0.02, -0.29], [0.11, -0.4], [0.22, -0.33], [0.3, -0.42], [0.5, -0.4], [0.5, -0.6], [-0.5, -0.6]], s); c.fill();
    poly(c, [[-0.02, -0.52], [0.08, -0.36], [-0.03, -0.27], [0.11, -0.15], [0.03, -0.07], [0.13, 0.06]], s); two(c, s * (0.075 + 0.02 * Math.sin(t * 9)), '#ff9a1a', s * 0.03, '#fff6b0');
  } else if (id === 'bomb') { // a blackened casing: one hard glint, a seam
    c.fillStyle = 'rgba(255,255,255,0.32)'; c.beginPath(); c.ellipse(-0.23 * s, -0.3 * s, 0.11 * s, 0.045 * s, -0.75, 0, TAU); c.fill();
    c.beginPath(); c.moveTo(-0.5 * s, -0.1 * s); c.quadraticCurveTo(0, -0.02 * s, 0.5 * s, -0.12 * s); c.lineWidth = s * 0.09; c.strokeStyle = '#ffcf3a'; c.stroke(); c.lineWidth = s * 0.03; c.strokeStyle = '#fff3b0'; c.stroke(); // a yellow band round the firecracker casing
  } else if (id === 'decoy') { // painted like an egg: speckles, one hairline crack
    c.fillStyle = '#c9a468'; for (const [x, y, r] of [[-0.3, -0.3, 0.035], [0.08, -0.38, 0.028], [0.32, -0.26, 0.03], [-0.12, -0.2, 0.02], [0.2, -0.16, 0.022], [-0.36, -0.1, 0.02], [0.38, -0.06, 0.018], [-0.02, -0.44, 0.016]]) { c.beginPath(); c.arc(x * s, y * s, r * s, 0, TAU); c.fill(); }
    poly(c, [[-0.2, -0.5], [-0.16, -0.4], [-0.22, -0.34], [-0.17, -0.27]], s); c.lineWidth = lw; c.strokeStyle = FR.shellLine; c.stroke();
  } else if (id === 'tornado') { // a spiral crack
    c.beginPath(); for (let i = 0; i <= 26; i++) { const u = i / 26, a = u * TAU * 1.6 + 0.6, r = (0.02 + u * 0.2) * s, x = 0.06 * s + Math.cos(a) * r, y = -0.2 * s + Math.sin(a) * r * 0.8; if (i) c.lineTo(x, y); else c.moveTo(x, y); }
    c.lineCap = 'round'; c.lineWidth = Math.max(1, s * 0.022); c.strokeStyle = FR.shellLine; c.stroke();
    c.fillStyle = FR.shellLo; for (const [x, y, r] of [[-0.3, -0.12, 0.02], [0.33, -0.28, 0.018]]) { c.beginPath(); c.arc(x * s, y * s, r * s, 0, TAU); c.fill(); }
  } else if (id === 'phoenix') { // scorched gold: a sooty crown, a glowing ember crack, a flame mark
    c.fillStyle = 'rgba(110,40,10,0.45)'; poly(c, [[-0.5, -0.34], [-0.34, -0.27], [-0.22, -0.38], [-0.08, -0.3], [0.06, -0.42], [0.2, -0.33], [0.34, -0.4], [0.5, -0.36], [0.5, -0.6], [-0.5, -0.6]], s); c.fill();
    poly(c, [[0.24, -0.48], [0.18, -0.36], [0.26, -0.28], [0.19, -0.16], [0.24, -0.06]], s); two(c, s * (0.07 + 0.02 * Math.sin(t * 8)), '#ff5a12', s * 0.028, '#fff2a0');
    flameTongue(c, -0.12 * s, -0.04 * s, 0.24 * s, 0.075 * s, 0, '#e8461a', '#ffb22a', '#fff1b8');
  } else if (id === 'tock') { // the shell is a clock face: twelve ticks, two hands that keep time
    const cx = 0.02 * s, cy = -0.2 * s, R = 0.2 * s;
    c.beginPath(); c.arc(cx, cy, R * 1.12, 0, TAU); c.fillStyle = FR.brass; c.fill();
    c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.fillStyle = '#fffdf6'; c.fill(); c.lineWidth = lw; c.strokeStyle = FR.brassLo; c.stroke();
    c.strokeStyle = FR.ink; c.lineCap = 'round';
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, k = i % 3 ? 0.84 : 0.72; c.lineWidth = Math.max(0.7, s * (i % 3 ? 0.012 : 0.022)); c.beginPath(); c.moveTo(cx + Math.cos(a) * R * k, cy + Math.sin(a) * R * k); c.lineTo(cx + Math.cos(a) * R * 0.94, cy + Math.sin(a) * R * 0.94); c.stroke(); }
    const ah = t * 0.5 - Math.PI / 2, am = Math.floor(t) * (TAU / 12) - Math.PI / 2; // the minute hand jumps a tick a second
    c.lineWidth = Math.max(1, s * 0.03); c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(ah) * R * 0.5, cy + Math.sin(ah) * R * 0.5); c.stroke();
    c.lineWidth = Math.max(0.8, s * 0.02); c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(am) * R * 0.8, cy + Math.sin(am) * R * 0.8); c.stroke();
    c.beginPath(); c.arc(cx, cy, s * 0.025, 0, TAU); c.fillStyle = '#c8302a'; c.fill();
  } else if (id === 'bubble') { // little soap bubbles printed on a pearly shell
    for (const [x, y, r, col] of [[-0.3, -0.26, 0.06, '#ff9ad6'], [0.12, -0.36, 0.05, '#8fe0ff'], [0.32, -0.18, 0.045, '#c8a8ff'], [-0.1, -0.12, 0.04, '#9cf0d8'], [-0.38, -0.06, 0.03, '#8fe0ff']]) {
      c.beginPath(); c.arc(x * s, y * s, r * s, 0, TAU); c.lineWidth = Math.max(0.8, s * 0.018); c.strokeStyle = col; c.stroke();
      c.beginPath(); c.arc((x - r * 0.35) * s, (y - r * 0.35) * s, r * 0.28 * s, 0, TAU); c.fillStyle = '#ffffff'; c.fill();
    }
  } else if (id === 'glue') { // goo running down from the top
    for (const [oy, col] of [[0.025, FR.gooLo], [0, FR.goo]]) { c.fillStyle = col; c.fillRect(-0.6 * s, -0.7 * s, 1.2 * s, (0.44 + oy) * s); for (const [x, d] of [[-0.36, 0.1], [-0.2, 0.02], [-0.04, 0.14], [0.13, 0.04], [0.28, 0.11], [0.42, 0.0]]) { c.beginPath(); c.ellipse(x * s, (-0.27 + oy + d * 0.5) * s, 0.085 * s, (0.08 + d) * s, 0, 0, TAU); c.fill(); } }
    c.fillStyle = 'rgba(255,255,255,0.7)'; c.beginPath(); c.ellipse(-0.22 * s, -0.37 * s, 0.08 * s, 0.03 * s, -0.6, 0, TAU); c.fill();
  }
}
// in front of the shell: what hangs off it or jumps across it
function helmRim(ctx, id, s, t, tr, sw, lw) {
  if (id === 'thunder') { // static jumps between the two prongs
    const q = Math.floor(t * 16);
    if (q % 4 !== 3) { const R = rnd(q * 7 + 3), [, , ax, ay] = PRONG[0], [, , bx, by] = PRONG[1]; ctx.beginPath(); ctx.moveTo(ax * s, ay * s); for (let i = 1; i < 5; i++) ctx.lineTo(lerp(ax, bx, i / 5) * s, (lerp(ay, by, i / 5) + (R() - 0.5) * 0.2) * s); ctx.lineTo(bx * s, by * s); two(ctx, s * 0.06, '#ffc61a', s * 0.024, '#fffbe0'); }
    ctx.fillStyle = '#fffbe0'; for (const [, , x, y] of PRONG) { ctx.beginPath(); ctx.arc(x * s, y * s, s * 0.035, 0, TAU); ctx.fill(); }
  } else if (id === 'bomb') { // the fuse's collar
    ctx.beginPath(); ctx.ellipse(0.02 * s, -0.48 * s, 0.1 * s, 0.045 * s, 0, 0, TAU); ctx.fillStyle = '#8d858b'; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = FR.shellLine; ctx.stroke();
  } else if (id === 'phoenix') { // embers drift up off the rim
    for (let i = 0; i < 4; i++) { const u = (t * 0.8 + i / 4) % 1, x = (-0.36 + i * 0.24 + Math.sin(t * 3 + i * 2) * 0.05) * s, y = (0.02 - u * 0.75) * s; ctx.globalAlpha = Math.sin(u * Math.PI); ctx.fillStyle = i % 2 ? '#ffd23a' : '#ff7a1a'; ctx.beginPath(); ctx.arc(x, y, s * (0.035 - u * 0.02), 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
  } else if (id === 'tock') { // a little cog on the side of the shell, turning a tick at a time
    cog(ctx, 0.42 * s, -0.08 * s, 0.1 * s, Math.floor(t * 2) * 0.35 + ss(0, 0.12, (t * 2) % 1) * 0.35, FR.brass, FR.brassLo, lw);
  } else if (id === 'bubble') { // two bubbles float up off the rim
    for (let i = 0; i < 2; i++) { const u = (t * 0.45 + i * 0.5) % 1; ctx.globalAlpha = Math.sin(u * Math.PI); bubbleBall(ctx, (i ? 0.44 : -0.42) * s + Math.sin(t * 3 + i) * 0.03 * s, (0.02 - u * 0.6) * s, (0.05 + 0.02 * i) * s, t, 1); }
    ctx.globalAlpha = 1;
  } else if (id === 'glue') { // strands dripping off the rim
    for (const [x, len, ph] of [[-0.4, 0.2, 0], [-0.27, 0.1, 2], [0.43, 0.26, 4]]) { const L = len * (1 + 0.25 * Math.sin(t * 2.4 + ph)), ex = (x - tr * 0.08 + sw * 0.01) * s, ey = (0.02 + L) * s; ctx.beginPath(); ctx.moveTo(x * s, 0); ctx.lineTo(ex, ey); two(ctx, s * 0.075, FR.gooLine, s * 0.05, FR.goo); ctx.beginPath(); ctx.arc(ex, ey, s * 0.045, 0, TAU); ctx.fillStyle = FR.goo; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = FR.gooLine; ctx.stroke(); }
  }
}
// the Phoenix's tail: three long burning plumes that sweep behind it, an eye of gold near each tip
function phoenixTail(ctx, s, t, tr, sw, lw) {
  for (let i = 0; i < 3; i++) {
    const b = (0.55 - i * 0.42) * (1 - Math.max(0, tr) * 0.6) - Math.min(0, tr) * 0.4 + Math.sin(t * 3 + i) * 0.07, L = (0.5 + (i === 1 ? 0.14 : 0)) * (1 + Math.max(0, tr) * 0.35) * s;
    ctx.save(); ctx.translate(-0.44 * s, 0.2 * s); ctx.rotate(Math.PI - b);
    const plume = () => { ctx.beginPath(); ctx.moveTo(0, -0.05 * s); ctx.bezierCurveTo(L * 0.4, -0.16 * s, L * 0.8, -0.1 * s, L, Math.sin(t * 9 + i * 2) * 0.03 * s); ctx.bezierCurveTo(L * 0.8, 0.1 * s, L * 0.4, 0.14 * s, 0, 0.05 * s); ctx.closePath(); };
    form(ctx, plume, { d: s * 0.04, lo: FR.lo, base: FR.flame, hi: FR.flameHi, line: FR.line, lw, noWeight: true, hiK: 0.6 });
    ctx.beginPath(); ctx.ellipse(L * 0.78, 0, 0.06 * s, 0.04 * s, 0, 0, TAU); ctx.fillStyle = FR.flameCore; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = FR.lo; ctx.stroke();
    flameTongue(ctx, L * 0.98, 0, 0.18 * s, 0.05 * s, Math.PI / 2 + Math.sin(t * 11 + i) * 0.2, FR.flame, FR.flameHi, FR.flameCore); // the burning tip
    ctx.restore();
  }
}
// Tick-Tock's wind-up key in its back: it turns (seen edge-on half the time)
function windKey(ctx, s, t, lw) {
  ctx.save(); ctx.translate(-0.48 * s, 0.0); ctx.rotate(-0.25);
  ctx.beginPath(); ctx.moveTo(0.08 * s, 0); ctx.lineTo(-0.16 * s, 0); two(ctx, s * 0.07, FR.line, s * 0.045, FR.brass);
  const k = Math.cos(t * 3.2);
  ctx.translate(-0.24 * s, 0); ctx.scale(1, Math.max(0.12, Math.abs(k)));
  for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(0, sd * 0.09 * s, 0.08 * s, 0.09 * s, 0, 0, TAU); ctx.fillStyle = k > 0 ? FR.brass : FR.brassLo; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = FR.line; ctx.stroke(); ctx.beginPath(); ctx.arc(0, sd * 0.09 * s, 0.03 * s, 0, TAU); ctx.fillStyle = FR.line; ctx.fill(); }
  ctx.restore();
}
// the face of the other five: the decoy peeks through eye-holes in a nearly whole shell, the twister's eyes roll, one of the
// sticky chick's is half glued shut
function castFace(ctx, s, t, M, lk, bl, lw, tr, sw, e0, e1, o) {
  const id = CID, calm = M === MOODS.idle; let l0 = lk, l1 = lk, M1 = M;
  if (isHatch(id)) { frEye(ctx, s, e0, M, lk, bl, lw); frEye(ctx, s, e1, M, lk, bl, lw); if (id === 'h_pick') hatchDrill(ctx, s, M, lw); else frBeak(ctx, s, M, lw); hatchFront(ctx, s, t, M, tr, sw, lw); return; }
  if (id === 'decoy') {
    frHelmet(ctx, s, t, M, tr, sw, lw);
    ctx.fillStyle = '#3b2812'; for (const E of [e0, e1]) { ctx.beginPath(); ctx.ellipse(E.cx, E.cy, E.rx * 1.22, E.ry * 1.16, 0, 0, TAU); ctx.fill(); }
    if (calm) l0 = l1 = { x: Math.sin(t * 2.4) > 0 ? 0.95 : -0.95, y: 0.15 }; // shifty
  }
  if (id === 'tornado' && calm) { l0 = { x: Math.cos(t * 5), y: Math.sin(t * 5) }; l1 = { x: Math.cos(t * 5 + 2.4), y: Math.sin(t * 5 + 2.4) }; } // dizzy
  if (id === 'glue' && !M.shut) M1 = { ...M, lid: Math.max(M.lid, 0.64), cock: 0 };
  frEye(ctx, s, e0, M, l0, bl, lw); frEye(ctx, s, e1, M1, l1, bl, lw);
  if (id === 'glue') { ctx.beginPath(); ctx.moveTo(e1.cx - e1.rx * 0.45, e1.cy - e1.ry * 1.05); ctx.quadraticCurveTo(e1.cx - e1.rx * 0.6, e1.cy, e1.cx - e1.rx * 0.25, e1.cy + e1.ry * 0.95); two(ctx, s * 0.07, FR.gooLine, s * 0.045, FR.goo); }
  frBeak(ctx, s, M, lw);
  if (id !== 'decoy') frHelmet(ctx, s, t, M, tr, sw, lw);
}
// the wake behind each of the five in flight (the Frost Chick's is iceWake)
const WAKE = {
  thunder: { chip: 'star', c1: '#fffbe0', c2: '#ffd23a' },
  bomb: { rib: ['#ff7a1a', '#ffe08a', 0.3], puff: '#352d30', pa: 0.5, chip: 'ember', c1: '#ffe27a', c2: '#ff5a1a' },
  decoy: { puff: '#fff6e2', pa: 0.55, chip: 'feather', c1: '#fff6e2', c2: '#dcc08a' },
  tornado: { puff: '#dcfff4', pa: 0.25, chip: 'feather', c1: '#eafffa', c2: '#58dcc4' },
  glue: { rib: ['#3fb83a', '#a8ff86', 0.62], chip: 'drop', c1: '#8cf56a', c2: '#3fb83a' },
  phoenix: { rib: ['#ff4a12', '#ffd84a', 0.5], puff: '#5a3a30', pa: 0.25, chip: 'ember', c1: '#fff3b0', c2: '#ff6a1a' },
  tock: { puff: '#fff4d8', pa: 0.35, chip: 'gear', c1: '#ffe08a', c2: '#a8741e' },
  bubble: { chip: 'bubble', c1: '#ffffff', c2: '#8fe0ff' },
};
function castWake(ctx, id, a, tgt, ue, k, S, t) {
  const W = WAKE[id]; if (!W) return;
  const fade = clamp((1.34 - ue) / 0.2, 0, 1), N = 14, u1 = Math.min(1, ue), len = W.rib ? W.rib[2] : 0.4, u0 = Math.max(0, ue - len);
  const at = (u) => { const p = arcAt(a, tgt, u), q = arcAt(a, tgt, u + 0.01), dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1; return [p.x, p.y, -dy / l, dx / l]; };
  if (u1 - u0 > 0.01 && fade > 0) {
    if (W.rib) for (const [kk, col, al] of [[1, W.rib[0], 0.75], [0.4, W.rib[1], 0.9]]) { // a tapered ribbon (flame / a rope of goo)
      ctx.beginPath();
      for (let j = 0; j <= N; j++) { const f = j / N, [x, y, nx, ny] = at(lerp(u0, u1, f)), w = (S * 0.3 * (id === 'glue' ? 0.35 + 0.65 * f * f : f) * kk) / k; if (j) ctx.lineTo(x + nx * w, y + ny * w); else ctx.moveTo(x + nx * w, y + ny * w); }
      for (let j = N; j >= 0; j--) { const f = j / N, [x, y, nx, ny] = at(lerp(u0, u1, f)), w = (S * 0.3 * (id === 'glue' ? 0.35 + 0.65 * f * f : f) * kk) / k; ctx.lineTo(x - nx * w, y - ny * w); }
      ctx.closePath(); ctx.globalAlpha = al * fade; ctx.fillStyle = col; ctx.fill();
    }
    if (id === 'thunder') { // a crackling bolt down the path
      const R = rnd(Math.floor(t * 24) + 11); ctx.globalAlpha = fade; ctx.beginPath();
      for (let j = 0; j <= 9; j++) { const f = j / 9, [x, y, nx, ny] = at(lerp(u0, u1, f)), o2 = j && j < 9 ? ((R() - 0.5) * S * 0.7) / k : 0; if (j) ctx.lineTo(x + nx * o2, y + ny * o2); else ctx.moveTo(x, y); }
      boltStroke(ctx, Math.max(0.03, 2.4 / k), 1);
    }
    if (id === 'tornado') for (const [ph, col, lw] of [[0, '#2fb89e', 3.2], [Math.PI, '#eafffa', 2.2]]) { // two strands wound round the path
      ctx.beginPath(); for (let j = 0; j <= 30; j++) { const f = j / 30, [x, y, nx, ny] = at(lerp(u0, u1, f)), w = (Math.sin(f * 16 - t * 22 + ph) * S * 0.42 * (0.25 + 0.75 * f)) / k; if (j) ctx.lineTo(x + nx * w, y + ny * w); else ctx.moveTo(x + nx * w, y + ny * w); }
      ctx.globalAlpha = 0.85 * fade; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = lw / k; ctx.strokeStyle = col; ctx.stroke();
    }
  }
  for (let i = 0; i < 9; i++) { // puffs and bits, each born as the chick passes its point on the arc
    const ub = 0.06 + i * 0.105, age = (ue - ub) * FLIGHT.fly; if (age <= 0) continue;
    const [x, y, nx, ny] = at(ub), sd = i % 2 ? 1 : -1, m = clamp(age / 0.5, 0, 1), c = clamp(age / 0.4, 0, 1);
    if (W.puff && m < 1) { ctx.globalAlpha = W.pa * (1 - m); ctx.fillStyle = W.puff; ctx.beginPath(); ctx.arc(x + sd * 0.05, y + age * 0.3, (S * (0.16 + m * 0.34)) / k, 0, TAU); ctx.fill(); }
    if (c >= 1) continue;
    const g = W.chip === 'drop' ? 9 : W.chip === 'feather' ? 1.5 : 4, sp = W.chip === 'drop' ? 0.5 : 1.6, r = S * (0.09 + hash(i) * 0.06) * (1 - c * 0.4);
    px(ctx, x + nx * sd * age * sp + ny * age * 0.5, y + ny * sd * age * sp - nx * age * 0.5 - age * age * g, k, () => {
      ctx.globalAlpha = 1 - c * c; ctx.rotate(W.chip === 'drop' ? 0 : i * 1.3 + age * (W.chip === 'feather' ? 5 : 13) * sd);
      ctx.beginPath();
      if (W.chip === 'gear') { cog(ctx, 0, 0, r * 1.1, 0, W.c1, W.c2, Math.max(0.6, r * 0.12)); return; }
      if (W.chip === 'bubble') { bubbleBall(ctx, 0, 0, r * 1.2, t, 1); return; }
      if (W.chip === 'star') { ctx.moveTo(0, -r * 1.3); ctx.quadraticCurveTo(0, 0, r * 1.3, 0); ctx.quadraticCurveTo(0, 0, 0, r * 1.3); ctx.quadraticCurveTo(0, 0, -r * 1.3, 0); ctx.quadraticCurveTo(0, 0, 0, -r * 1.3); }
      else if (W.chip === 'feather') ctx.ellipse(0, 0, r * 1.2, r * 0.45, 0, 0, TAU);
      else ctx.arc(0, 0, r * 0.7, 0, TAU);
      ctx.fillStyle = W.c2; ctx.fill();
      ctx.beginPath(); if (W.chip === 'feather') ctx.ellipse(-r * 0.1, -r * 0.1, r * 0.9, r * 0.22, 0, 0, TAU); else ctx.arc(-r * 0.12, -r * 0.12, r * 0.36, 0, TAU); ctx.fillStyle = W.c1; ctx.fill();
    });
  }
  ctx.globalAlpha = 1;
}

// o: see the rig (frostChick), plus rot, flip, shadow
// a hatch chick on the rig: kind = glow | dash | swoop | bulk | pick | sun; o as drawStrikeChick plus pow (0..1) and spin (rad)
export function drawHatchChick(ctx, kind, x, y, s, t, o = {}) { HPOW = clamp(o.pow || 0, -0.6, 1); HT = t;
  if (kind === 'glow' && HPOW > 0.02) { const cy = y - 0.15 * s, gl = ctx.createRadialGradient(x, cy, 0.2 * s, x, cy, 1.2 * s); gl.addColorStop(0, 'rgba(255,250,200,' + (0.8 * HPOW).toFixed(3) + ')'); gl.addColorStop(1, 'rgba(255,220,90,0)'); ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(x, cy, 1.2 * s, 0, TAU); ctx.fill(); } // the flash: a warm light behind the whole chick // (below 0: the Flame chick's crest burns low, its roar spent)
  HSPIN = o.spin || 0; drawStrikeChick(ctx, 'h_' + kind, x, y, s, t, { fog: false, ...o }); HPOW = 0; HSPIN = 0; }
export function drawStrikeChick(ctx, id, x, y, s, t, o = {}) {
  ctx.save();
  ctx.translate(x, y);
  if (o.rot) ctx.rotate(o.rot);
  if (o.flip) ctx.scale(-1, 1);
  CID = CAST[id] ? id : 'freeze'; FR = CAST[CID];
  // (p87: its size snaps to 5% steps and the rest is a scale, so a camera that eases its zoom does not make a new set of
  // baked parts every frame; lines differ from the exact size by under 2.5%)
  const q = s > 0 ? Math.pow(1.05, Math.round(Math.log(s) / Math.log(1.05))) : s;
  if (q !== s && q > 0) ctx.scale(s / q, s / q);
  frostChick(ctx, q, t, o);
  ctx.restore();
}

// ---------------------------------------------------------------- world: the rider, the flight, the effects
function px(ctx, x, y, k, draw) { ctx.save(); ctx.translate(x, y); ctx.scale(1 / k, -1 / k); draw(); ctx.restore(); }
function zig(ctx, x0, y0, x1, y1, n, amp, R) {
  ctx.beginPath(); ctx.moveTo(x0, y0);
  const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
  for (let i = 1; i < n; i++) { const f = i / n, o = (R() - 0.5) * 2 * amp; ctx.lineTo(x0 + dx * f + nx * o, y0 + dy * f + ny * o); }
  ctx.lineTo(x1, y1);
}
const rnd = (seed) => { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };

// where the chick rides (world, y up): on the hen's back. hen = { x, y (her feet), s (her height, m), gy }
export function strikeSeat(hen) { return { x: hen.x + 0.16 * hen.s, y: hen.y + (0.86 * hen.s) * (hen.gy || 1) }; }
// the arc of the flight at u (0..1)
function arcAt(a, b, u) {
  const d = Math.hypot(b.x - a.x, b.y - a.y), h = 0.35 * d + 0.6;
  return { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u) + h * 4 * u * (1 - u) };
}

// ---------------------------------------------------------------- the chick in the world (rider, hop, flight, the beat after)
const FROST_H = 0.44; // riding, the chick (feet to helmet top) stands this fraction of the hen's height: clearly her small chick
const POST = { sim: null, was: false, t0: -99, a: null, tgt: null, ang: 0 };
const RIDE = { sim: null, b: 1, t: 0, land: -99, hit: -99, rel: null }; // b: 0 on the ground behind the hen .. 1 on her back; rel: where her wing released it
// the icy wake: a serrated ribbon of cold along the arc, chips of ice thrown off it, mist that hangs. ue may run past 1.
function iceWake(ctx, a, tgt, ue, k, S) {
  const N = 14, u1 = Math.min(1, ue), u0 = Math.max(0, ue - 0.34);
  if (u1 - u0 > 0.01) {
    const L = [], Rr = [];
    for (let j = 0; j <= N; j++) {
      const f = j / N, u = lerp(u0, u1, f), p = arcAt(a, tgt, u), q = arcAt(a, tgt, u + 0.01), dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1;
      const w = (S * 0.36 * f * (j % 2 ? 1 : 0.62)) / k;
      L.push([p.x - (dy / l) * w, p.y + (dx / l) * w]); Rr.push([p.x + (dy / l) * w, p.y - (dx / l) * w]);
    }
    for (const [kk, col, al] of [[1, '#9fdcff', 0.5], [0.45, '#ffffff', 0.85]]) {
      ctx.beginPath(); const p0 = arcAt(a, tgt, u0); ctx.moveTo(p0.x, p0.y);
      for (let j = 1; j <= N; j++) { const p = arcAt(a, tgt, lerp(u0, u1, j / N)); ctx.lineTo(lerp(p.x, L[j][0], kk), lerp(p.y, L[j][1], kk)); }
      for (let j = N; j >= 1; j--) { const p = arcAt(a, tgt, lerp(u0, u1, j / N)); ctx.lineTo(lerp(p.x, Rr[j][0], kk), lerp(p.y, Rr[j][1], kk)); }
      ctx.closePath(); ctx.globalAlpha = al * clamp((1.34 - ue) / 0.2, 0, 1); ctx.fillStyle = col; ctx.fill();
    }
  }
  for (let i = 0; i < 9; i++) { // mist puffs and ice chips, each born as the chick passes its point on the arc
    const ub = 0.06 + i * 0.105, age = (ue - ub) * FLIGHT.fly; if (age <= 0) continue;
    const p = arcAt(a, tgt, ub), q = arcAt(a, tgt, ub + 0.01), dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1, sd = i % 2 ? 1 : -1;
    const m = clamp(age / 0.45, 0, 1);
    if (m < 1) { ctx.globalAlpha = 0.42 * (1 - m); ctx.fillStyle = '#e8f8ff'; ctx.beginPath(); ctx.arc(p.x + sd * 0.05, p.y + age * 0.25, (S * (0.16 + m * 0.3)) / k, 0, TAU); ctx.fill(); }
    const c = clamp(age / 0.38, 0, 1);
    if (c < 1) {
      const cx = p.x - (dy / l) * sd * age * 1.7 - (dx / l) * age * 0.6, cy = p.y + (dx / l) * sd * age * 1.7 - age * age * 5, r = S * (0.1 + hash(i) * 0.07) * (1 - c * 0.5);
      px(ctx, cx, cy, k, () => { ctx.rotate(i * 1.3 + age * 14 * sd); ctx.globalAlpha = 1 - c * c; ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(r * 0.5, 0); ctx.lineTo(0, r); ctx.lineTo(-r * 0.5, 0); ctx.closePath(); ctx.fillStyle = '#f4fcff'; ctx.fill(); ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(r * 0.5, 0); ctx.lineTo(0, r); ctx.closePath(); ctx.fillStyle = '#8ccdf4'; ctx.fill(); });
    }
  }
  ctx.globalAlpha = 1;
}
function frostWorld(ctx, sim, K, k, t, hen, S, id) {
  const wake = (a, tg, ue) => (id === 'freeze' ? iceWake(ctx, a, tg, ue, k, S) : castWake(ctx, id, a, tg, ue, k, S, t));
  FUSE = 1;
  const gy = hen.gy || 1, s0 = strikeSeat(hen), seat = { x: s0.x + 0.05 * hen.s, y: s0.y - 0.21 * hen.s * gy }, F = K.fly, R = clamp((hen.s * k * FROST_H) / 1.38, 15, S), B = R * 1.3; S = B * 0.85; // R: riding body height (px), B: in flight
  const up = (s) => (s * 0.47 / k) * gy; // body centre above the spot its feet stand on
  if (POST.sim !== sim) { POST.sim = sim; POST.was = false; POST.t0 = -99; }
  const at = (x, y, draw) => px(ctx, x, y, k, () => { if (globalThis.__stkDbg) { const m = ctx.getTransform(); globalThis.__stkDbg.x = m.e; globalThis.__stkDbg.y = m.f; } draw(); }); // (QA strips follow the chick)
  const chick = (x, y, s, o) => at(x, y, () => drawStrikeChick(ctx, id, 0, 0, s, t, o));
  // v5, the wing launch. Charging, the chick stands on the ground behind her (the side away from the nest); when the meter
  // fills it hops onto her back; on fire she winds her near wing under it and bats it away; after the hit it backflips home
  // to the ground. The hen (render/hen.js) is told what the chick does and answers with where her back and her wing are.
  const m = ctx.getTransform(), det = m.a * m.d - m.b * m.c || 1;
  const toW = (p) => ({ x: (m.d * (p[0] - m.e) - m.c * (p[1] - m.f)) / det, y: (-m.b * (p[0] - m.e) + m.a * (p[1] - m.f)) / det }); // canvas px -> world
  const toC = (p) => [m.a * p.x + m.c * p.y + m.e, m.b * p.x + m.d * p.y + m.f];
  const A = henAnchors(), sw = A ? toW(A.seat) : seat, back = { x: sw.x, y: sw.y + up(R) }; // sitting on her back (the seat rides her breathing, her dip, her squash)
  const boat = !!sim.water, edge = toW([ctx.canvas.width, 0]).x; // in the boat there is no ground beside her: it rides her back
  const gp = { x: Math.max(hen.x + 0.34 * hen.s, Math.min(hen.x + 0.7 * hen.s, edge - (R * 0.8) / k)), y: hen.y + up(R) };
  if (RIDE.sim !== sim) { RIDE.sim = sim; RIDE.b = K.m >= 1 || boat || F ? 1 : 0; RIDE.t = t; RIDE.land = -99; RIDE.hit = -99; RIDE.rel = null; }
  const dT = clamp(t - RIDE.t, 0, 0.05); RIDE.t = t;
  if (!F) {
    if (POST.was) { POST.was = false; POST.t0 = id === 'decoy' || id === 'phoenix' ? -99 : t; RIDE.hit = t; RIDE.rel = null; RIDE.b = boat ? 1 : 0; } // the decoy stays out there, posing as an egg
    const hit = t - RIDE.hit, look = toC(POST.tgt || back);
    if (id === 'decoy' && sim.p2d && sim.p2d.alive && sim.p2.decoy && sim.p2.decoy.stk) { if (hit < 0.7) henStrike({ phase: 'after', u: hit, tx: look[0], ty: look[1] }); return; }
    const tau = t - POST.t0, home = boat ? back : gp;
    if (tau >= 0 && tau < 2.6 && POST.tgt) { // the beat after the hit: smack, recoil in a backflip to the ground beside her, land, gloat
      const tg = POST.tgt, dir = Math.cos(POST.ang) < 0 ? -1 : 1;
      ctx.save(); wake(POST.a, tg, 1 + tau / FLIGHT.fly); ctx.restore();
      if (tau < 0.1) { // flat against it
        at(tg.x - Math.cos(POST.ang) * 0.12, tg.y - Math.sin(POST.ang) * 0.12, () => { ctx.rotate(-POST.ang); if (dir < 0) ctx.scale(1, -1); drawStrikeChick(ctx, id, 0, 0, B, t, { mood: 'hit', stretch: -0.32, feet: false, wing: 0.7, trail: -1, fog: false }); });
        if (hit < 0.7) henStrike({ phase: 'after', u: hit, tx: look[0], ty: look[1] });
      } else if (tau < 0.78) {
        const v = (tau - 0.1) / 0.68, e = 1 - Math.pow(1 - v, 1.6), to = home, p = { x: lerp(tg.x, to.x, e), y: lerp(tg.y, to.y, e) + (0.9 + 0.12 * Math.abs(tg.y - to.y)) * 4 * e * (1 - e) * gy };
        at(p.x, p.y, () => { ctx.rotate(dir * TAU * ss(0, 0.9, v)); drawStrikeChick(ctx, id, 0, 0, lerp(B, R, e), t, { flip: v > 0.5 ? true : dir < 0, mood: ['hit', 'smug', ss(0.3, 0.8, v)], squash: 0.12, feet: false, wing: v > 0.75 ? 0.8 : 0.1, trail: -0.5 * (1 - v), fog: false }); });
        if (hit < 0.7) { const c = toC(p); henStrike({ phase: 'after', u: hit, tx: c[0], ty: c[1] }); }
      } else {
        const v = tau - 0.78, sq = 0.5 * Math.exp(-7 * v) * Math.cos(v * 15), out = ss(2.1, 2.6, tau);
        if (boat) { RIDE.land = POST.t0 + 0.78; henStrike({ phase: 'land', u: v }); }
        chick(home.x, home.y, R, { flip: true, shadow: !boat, mood: ['smug', 'idle', out], squash: sq, wing: 0, trail: -0.6 * Math.exp(-6 * v) * Math.cos(v * 13), look: { x: -0.5, y: 0.25 }, blink: 0, fog: v > 0.25 && v < 1.15 ? (v - 0.25) / 0.9 : false, rot: Math.sin(v * 3.2) * 0.07 * (1 - out) });
      }
      return;
    }
    // b: 0 on the ground behind her, 1 on her back; it hops up when the meter fills (already full at level start = already up)
    const full = K.m >= 1, want = full || boat ? 1 : 0, b0 = RIDE.b;
    RIDE.b = clamp(b0 + (want ? 1 : -1) * (dT / 0.36), 0, 1);
    if (RIDE.b >= 1 && b0 < 1) RIDE.land = t;
    const b = RIDE.b, ld = t - RIDE.land;
    if (hit < 0.7) henStrike({ phase: 'after', u: hit, tx: look[0], ty: look[1] });
    else if (b >= 1 && ld < 0.7) henStrike({ phase: 'land', u: ld });
    if (b <= 0) { // bored on the ground: breathing, a slow look around, now and then a hop of impatience
      const hp = Math.max(0, Math.sin(t * 1.3) - 0.93) / 0.07, hh = Math.abs(Math.sin(t * 9)) * hp;
      chick(gp.x, gp.y + (hh * R * 0.1 / k) * gy, R, { flip: true, shadow: true, mood: 'idle', squash: Math.sin(t * 2.3) * 0.035 - 0.08 * hh, rot: Math.sin(t * 0.9) * 0.035, wing: 0.3 * hp, look: { x: Math.sin(t * 0.7) > 0.55 ? -0.7 : 0.6, y: -0.1 } });
    } else if (b < 1) { // the hop between the ground and her back: crouch, a tucked arc over her tail, wings out
      if (b < 0.22) { const v = b / 0.22; chick(gp.x, gp.y, R, { flip: true, shadow: true, mood: ['idle', 'crouch', v * 2], squash: 0.5 * ss(0, 1, v), wing: 0.15, trail: -0.4 * v, look: { x: 0.6, y: -0.8 }, fog: false }); }
      else { const v = (b - 0.22) / 0.78; chick(lerp(gp.x, back.x, v), lerp(gp.y, back.y, v) + 0.3 * hen.s * 4 * v * (1 - v) * gy, R, { flip: true, rot: (want ? -1 : 1) * 0.4 * Math.sin(v * Math.PI), mood: 'ready', squash: -0.3 * Math.sin(v * Math.PI), wing: 1, trail: 0.6, feet: false, look: { x: 0.6, y: want ? -0.4 : 0.6 }, fog: false }); }
    } else if (ld < 0.3) { // it lands on her (she dips under it)
      chick(back.x, back.y, R, { flip: true, mood: 'ready', squash: 0.5 * Math.exp(-9 * ld) * Math.cos(ld * 16), wing: 0.4, trail: -0.5 * Math.exp(-8 * ld), look: { x: 0.7, y: -0.3 }, fog: false });
    } else if (full) { // up on its toes, bouncing, raring to go
      const h = Math.abs(Math.sin(t * 6.5)), land = 1 - h; chick(back.x, back.y + (h * R * 0.14 / k) * gy, R, { flip: true, mood: 'ready', squash: land > 0.8 ? (land - 0.8) * 1.6 : -0.1 * h, wing: 0.55 + 0.45 * Math.sin(t * 26), trail: 0.25 - h * 0.5, look: { x: 0.7, y: -0.3 }, fog: false });
    } else chick(back.x, back.y, R, { flip: true, mood: 'idle', squash: Math.sin(t * 2.3) * 0.035, rot: Math.sin(t * 0.9) * 0.035, look: { x: Math.sin(t * 0.7) > 0.55 ? -0.7 : 0.6, y: -0.1 } });
    return;
  }
  const tgt = (F.key === 'bx' && geckoAnchor(sim)) || { x: F.tx, y: F.ty };
  FUSE = F.ph === 'hop' ? 1 - 0.55 * clamp(F.t / FLIGHT.hop, 0, 1) : 0.45 - 0.4 * clamp(F.t / FLIGHT.fly, 0, 1); // the Boom Chick's fuse burns down
  if (F.ph === 'hop') { // on her back: it coils while her wing winds down and back, then the wing bats up under it (contact at the end)
    const u = clamp(F.t / FLIGHT.hop, 0, 1), c = toC(tgt), ride = A && A.ride, pw = ride ? toW(A.palm) : null;
    henStrike({ phase: 'wind', u, tx: c[0], ty: c[1] });
    const p = pw ? { x: pw.x, y: pw.y + up(R) } : back, lf = tgt.x < p.x ? 1 : -1, go = ss(0.8, 1, u);
    RIDE.b = 1; RIDE.rel = { x: p.x, y: p.y + (ride ? 0 : 0.1 * hen.s * gy) };
    chick(p.x, p.y, lerp(R, B, 0.5 * go), { flip: true, mood: go > 0.5 ? 'yell' : ['ready', 'crouch', u * 3], squash: lerp(0.5 * ss(0, 0.5, u), -0.3, go), trail: lerp(-0.5, 0.7, go), wing: 0.15 + 0.85 * go, feet: go < 0.5, look: { x: lf * 0.9, y: -0.6 }, fog: false });
    if (A && A.over) henWingOver(ctx); // behind her wing only while the wing is under it
    return;
  }
  const a = RIDE.rel || { x: back.x, y: back.y + 0.1 * hen.s * gy }; // the arc starts where the wing let go of it: above her back
  // the flight: launch stretched, tuck into one fast spin, snap open into a screaming dive, the crest and tail streaming
  const u = clamp(F.t / FLIGHT.fly, 0, 1), ue = Math.pow(u, 1.15), p = arcAt(a, tgt, ue), q = arcAt(a, tgt, Math.min(1, ue + 0.02));
  const ang = Math.atan2(q.y - p.y, q.x - p.x), dir = Math.cos(ang) < 0 ? -1 : 1, spin = ss(0.16, 0.6, u), tuck = Math.sin(spin * Math.PI);
  POST.was = true; POST.a = a; POST.tgt = tgt; POST.ang = ang;
  { const c = toC(p); henStrike({ phase: 'fly', u, tx: c[0], ty: c[1] }); }
  ctx.save(); wake(a, tgt, ue); ctx.restore();
  at(p.x, p.y, () => {
    ctx.rotate(-ang); if (dir < 0) ctx.scale(1, -1);
    ctx.rotate(-TAU * spin);
    drawStrikeChick(ctx, id, 0, 0, B * 1.05, t, { mood: tuck > 0.5 ? 'crouch' : 'yell', stretch: lerp(0.24, -0.06, tuck), feet: false, wing: 1 - tuck * 0.9, trail: lerp(1, 0.35, tuck), look: { x: 1, y: 0 }, fog: false });
  });
}

// egg(e): draws an egg as the game does (the Phoenix carries one; Tick-Tock's sepia leaves them in colour)
export function drawStrikeWorld(ctx, sim, k, t, hen, egg = () => {}) {
  const K = sim.stk;
  if (!K) return;
  const cs = Math.min(0.95, Math.max(0.6, 40 / k)), S = cs * k; // the chick: 0.6 m, never under ~40 px (it must read on a phone)
  premiumWorld(ctx, sim, k, t, S, (id, x, y, s, o) => drawStrikeChick(ctx, id, x, y, s, t, o), egg); // premium chicks, Thorn Snips
  if (!K.id || K.phx) return; // (while the Phoenix flies an egg home it is drawn there, not on the hen)
  // glue patches (under everything else here)
  for (const P of K.glue) drawGoo(ctx, P, k, t);
  // tornado funnels, thunder chains
  const done = drawHitFx(ctx, sim, k, t, S, (id, x, y, s, o) => drawStrikeChick(ctx, id, x, y, s, t, o)); // the villain's reaction props (strikehit.js)
  const gk = geckoAnchor(sim);
  for (let E of K.fx) {
    if (gk && E.key === 'bx') E = { ...E, x: gk.x, y: gk.y }; // L15: the boss is the gecko on the ring
    if (done.has(E.key)) { if (E.k === 'thunder') drawChain(ctx, E, k, t); continue; }
    if (E.k === 'tornado') drawTwister(ctx, E, k, t);
    else if (E.k === 'thunder') drawChain(ctx, E, k, t);
    else if (E.k === 'freeze') drawFrost(ctx, E, k, t);
  }
  // goo on held eggs
  for (const id in K.held) {
    const H = K.held[id];
    if (H.cd > 0) continue;
    px(ctx, H.x, H.y, k, () => gooStrands(ctx, 0.3 * k, t, H.t));
  }
  // the decoy chick sits where the decoy egg is
  const D = sim.p2d;
  if (D && D.alive && sim.p2.decoy && sim.p2.decoy.stk) {
    const p = D.body.getPosition(), dc = sim.p2.decoy, blink = dc.t < 1.5 && Math.sin(t * 22) < -0.2;
    px(ctx, p.x, p.y, k, () => { ctx.globalAlpha = blink ? 0.5 : 1; ctx.rotate(-D.body.getAngle() * 0.6); drawStrikeChick(ctx, 'decoy', 0, S * 0.1, S * 0.5, t, { feet: false, wing: 0, squash: Math.sin(t * 3) * 0.05 }); });
  }
  // rage: the fooled creatures fume
  if (K.rage > 0) for (const T of sim.stkTargets()) px(ctx, T.x, T.y + 0.45, k, () => rageMark(ctx, S * 0.5, t + T.x));
  if (!hen || !K.on) return;
  frostWorld(ctx, sim, K, k, t, hen, S, K.fly ? K.fly.id : K.id);
}

function drawGoo(ctx, P, k, t) {
  const a = Math.min(1, P.t / 0.6, (P.max - P.t) / 0.25 + 0.3), r = P.r;
  ctx.save(); ctx.globalAlpha *= a;
  ctx.beginPath();
  for (let i = 0; i <= 16; i++) { const an = (i / 16) * TAU, w = r * (0.85 + 0.15 * Math.sin(an * 3 + t * 2) + 0.08 * Math.sin(an * 5 - t)); if (i) ctx.lineTo(P.x + Math.cos(an) * w, P.y + Math.sin(an) * w * 0.8); else ctx.moveTo(P.x + Math.cos(an) * w, P.y + Math.sin(an) * w * 0.8); }
  ctx.closePath();
  ctx.fillStyle = 'rgba(168,104,236,0.72)'; ctx.fill();
  ctx.lineWidth = 1.6 / k; ctx.strokeStyle = '#5a2a92'; ctx.stroke();
  ctx.fillStyle = 'rgba(236,214,255,0.8)'; ctx.beginPath(); ctx.ellipse(P.x - r * 0.3, P.y + r * 0.25, r * 0.22, r * 0.09, 0.3, 0, TAU); ctx.fill();
  for (let i = 0; i < 3; i++) { const u = (t * 0.7 + i / 3) % 1, bx = P.x + (hash(i + 3) - 0.5) * r, by = P.y + (hash(i + 7) - 0.5) * r * 0.6; ctx.globalAlpha = a * Math.sin(u * Math.PI) * 0.9; ctx.beginPath(); ctx.arc(bx, by, r * 0.07 * (0.5 + u), 0, TAU); ctx.strokeStyle = '#f0dcff'; ctx.lineWidth = 1.2 / k; ctx.stroke(); }
  ctx.restore();
}
function gooStrands(ctx, s, t, left) {
  ctx.save(); ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * s * 0.28, sag = s * (0.35 + 0.12 * Math.sin(t * 3 + i));
    ctx.beginPath(); ctx.moveTo(x, -s * 0.3); ctx.quadraticCurveTo(x + s * 0.08, sag * 0.4, x - s * 0.02, sag);
    ctx.strokeStyle = '#7a3fc0'; ctx.lineWidth = s * 0.12; ctx.stroke(); ctx.strokeStyle = '#d4a8ff'; ctx.lineWidth = s * 0.06; ctx.stroke();
    ctx.fillStyle = '#c08af6'; ctx.beginPath(); ctx.arc(x - s * 0.02, sag, s * 0.07, 0, TAU); ctx.fill();
  }
  if (left < 0.6) { ctx.globalAlpha = 0.8; ctx.fillStyle = '#ecd6ff'; ctx.beginPath(); ctx.arc(0, -s * 0.5, s * 0.08 * (1 + Math.sin(t * 20)), 0, TAU); ctx.fill(); }
  ctx.restore();
}
function rageMark(ctx, s, t) { // a throbbing anger vein
  const p = 1 + 0.18 * Math.max(0, Math.sin(t * 12));
  ctx.save(); ctx.scale(p, p); ctx.lineCap = 'round'; ctx.strokeStyle = '#e8302a'; ctx.lineWidth = s * 0.14;
  for (const [a, b] of [[0, 1], [Math.PI / 2, 1], [Math.PI, 1], [-Math.PI / 2, 1]]) { const c = Math.cos(a), d = Math.sin(a); ctx.beginPath(); ctx.moveTo(c * s * 0.12 - d * s * 0.2, d * s * 0.12 + c * s * 0.2); ctx.quadraticCurveTo(c * s * 0.32 * b, d * s * 0.32 * b, c * s * 0.12 + d * s * 0.2, d * s * 0.12 - c * s * 0.2); ctx.stroke(); }
  ctx.restore();
}
function drawTwister(ctx, E, k, t) {
  const u = 1 - E.t / E.max, a = Math.min(1, E.t / 0.35, u / 0.12);
  ctx.save(); ctx.globalAlpha *= a; ctx.lineCap = 'round';
  const H = 1.9, x0 = E.x, y0 = E.y - 0.2;
  for (let i = 0; i < 9; i++) {
    const v = i / 8, y = y0 + v * H, w = 0.12 + v * v * 0.75, ph = t * 11 + i * 0.9;
    ctx.strokeStyle = i % 2 ? 'rgba(220,255,245,0.85)' : 'rgba(110,200,180,0.75)'; ctx.lineWidth = (2.6 + v * 2.5) / k;
    ctx.beginPath(); ctx.ellipse(x0 + Math.sin(t * 5 + v * 3) * 0.12 * v, y, w, w * 0.22, 0, ph % TAU, (ph % TAU) + 4.2); ctx.stroke();
  }
  for (let i = 0; i < 6; i++) { const v = (t * 1.6 + i / 6) % 1, an = t * 9 + i * 2.1, r = 0.15 + v * 0.7; ctx.fillStyle = '#5a8a6a'; ctx.globalAlpha = a * (1 - v); ctx.beginPath(); ctx.ellipse(x0 + Math.cos(an) * r, y0 + v * H, 0.05, 0.025, an, 0, TAU); ctx.fill(); }
  ctx.restore();
}
function drawChain(ctx, E, k, t) {
  const f = E.t / E.max, R = rnd(Math.floor(t * 18) + 7), pts = E.pts || [{ x: E.x, y: E.y }];
  ctx.save(); ctx.globalAlpha *= Math.min(1, f * 1.6);
  zig(ctx, pts[0].x + (R() - 0.5) * 1.5, pts[0].y + 6, pts[0].x, pts[0].y, 10, 0.3, R); boltStroke(ctx, Math.max(0.03, 2.4 / k), 1);
  for (let i = 1; i < pts.length; i++) { zig(ctx, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y, 7, 0.22, R); boltStroke(ctx, Math.max(0.022, 1.6 / k), 1); }
  ctx.restore();
}
function drawFrost(ctx, E, k, t) {
  const u = 1 - E.t / E.max; if (u > 0.25) return;
  const a = 1 - u / 0.25;
  ctx.save(); ctx.globalAlpha *= a; ctx.strokeStyle = '#e6f8ff'; ctx.lineWidth = 2 / k; ctx.lineCap = 'round';
  for (let i = 0; i < 8; i++) { const an = (i / 8) * TAU + 0.3, r0 = 0.3 + u * 2, r1 = r0 + 0.35; ctx.beginPath(); ctx.moveTo(E.x + Math.cos(an) * r0, E.y + Math.sin(an) * r0); ctx.lineTo(E.x + Math.cos(an) * r1, E.y + Math.sin(an) * r1); ctx.stroke(); }
  ctx.restore();
}

// ---------------------------------------------------------------- events -> feel, SFX, VFX
// api: { audio, popup, once, sim, hitStop(s), punch(amt, x, y), slow(left, scale) }
export function strikeEvent(ev, fx, api) {
  const { audio, popup, once } = api;
  if (premiumEvent(ev, fx, api)) return true;
  switch (ev.type) {
    case 'stkReady': audio.play('decoy_peep', { pitch: 1.25, vol: 0.55 }); return true; // 2026-12-05: a chick's chirp, once, as the ring fills
    case 'stkFire':
      api.slow(0.3, 0.4); audio.play('hen_hop', { pitch: 1.6, vol: 0.6 });
      if (ev.id === 'phoenix') { // it rises from a burst of embers on her back
        audio.play('fire_ignite', { vol: 0.7, pitch: 1.2 });
        fx.burst(ev.x, ev.y, 18, (i, a, b) => ({ x: ev.x + (a - 0.5) * 0.5, y: ev.y - 0.1, vx: (a - 0.5) * 2.4, vy: 1.2 + b * 2.6, drag: 1.3, life: 0.5 + b * 0.6, size: 0.05 + a * 0.06, color: i % 3 ? '#ff6a1a' : '#ffb02a', hot: '#fff3b0', type: 'flame' }));
      }
      return true;
    case 'stkLaunch': {
      audio.play('strike_launch'); audio.play('cluck', { intensity: 1, pitch: 1.75, vol: 0.7 });
      fx.whoosh(ev.x, ev.y, ev.tx - ev.x, ev.ty - ev.y);
      fx.dust(ev.x, ev.y - 0.1, 6);
      return true;
    }
    case 'stkHit': {
      const S = STRIKE[ev.id], col = S ? S.col : ['#fff', '#fff', '#fff'];
      if (ev.miss) { audio.play('bubble_pop', { pitch: 0.8 }); popup(ev.x, ev.y + 0.5, 'Missed!', { color: '#ffe0b0', size: 18 }); return true; }
      if (S && S.premium) { // no villain takes this hit: the Phoenix grabs an egg, the Bubble Chick blows, Tick-Tock rings (premium.js)
        api.hitStop(0.06); fx.kick(0.25);
        if (ev.id === 'phoenix') powerFx('strike:phoenix', ev.x, ev.y, null, audio, fx); // its wings of flame
        else if (ev.id === 'bubble') { powerFx('strike:bubble', ev.x, ev.y, null, audio, fx); popup(ev.x, ev.y + 1.2, 'Bubbles!', { color: col[2], size: 22 }); }
        if (api.buzz) api.buzz('strike');
        return true;
      }
      hitBegin(ev, POST.ang);
      audio.play('strike_hit', { pitch: ev.boss ? 0.8 : 1 }); if (api.buzz) api.buzz('strike'); // the hero beat; the chick's own effect sound plays with it
      api.hitStop(ev.boss ? 0.12 : 0.08); api.punch(ev.boss ? 0.09 : 0.06, ev.x, ev.y); fx.kick(ev.boss ? 0.55 : 0.4);
      fx.impact(ev.x, ev.y, 0.6, col[2], false); // (the comic star only: fx821, no ring)
      powerFx('strike:' + ev.id, ev.x, ev.y, null, audio, fx); // its own shape and sound (render/powerfx.js): ice shards on the ring, a forked bolt, a blast cloud, feathers, a swirl, a goo splat
      if (ev.id === 'thunder') { fx.flash = 0.35; fx.flashColor = '#fff6c0'; fx.sparkle(ev.x, ev.y, 8, '#fff27a'); }
      else if (ev.id === 'bomb') fx.explosion(ev.x, ev.y, 0.9, false);
      else if (ev.id === 'decoy') fx.dust(ev.x, ev.y, 6);
      if (ev.cancel) popup(ev.x, ev.y + 0.8, ev.hurt ? 'Interrupted! Hit!' : 'Interrupted!', { color: '#ffd76a', size: 22 });
      else popup(ev.x, ev.y + 1.45, { freeze: 'Frozen solid!', thunder: 'Thunderstruck!', bomb: 'Boom!', decoy: 'Peep?', tornado: 'Whirled away!', glue: 'Glued!' }[ev.id] || '', { color: col[2], size: 18 });
      return true;
    }
    case 'stkIcy': once('stkIcy', 'Frost Chick: the rings near it are icy for a while. Eggs slide!', 3); return true;
    case 'stkJolt': fx.sparkle(ev.x, ev.y, 5, '#fff27a'); once('stkJolt', 'Thunder Chick: eggs near the bolt got a jolt.', 2.6); return true;
    case 'stkShove': fx.dust(ev.x, ev.y, 3); return true;
    case 'stkBlast': if (ev.thorns) popup(ev.x, ev.y - 0.5, `${ev.thorns} thorn${ev.thorns > 1 ? 's' : ''} gone`, { color: '#ffc18a', size: 16 }); once('stkShove', 'Boom Chick: the shockwave shoves your eggs too.', 2.6); return true;
    case 'stkRage': hitRage(ev); audio.play('thorn_hit', { pitch: 0.6, vol: 0.6 }); popup(ev.x, ev.y + 0.6, 'They noticed!', { color: '#ff7a5a', size: 20 }); once('stkRage', 'Decoy Chick: the fooled creatures are furious and rush for a while.', 3); return true;
    case 'stkSpin': audio.play('wind_gust', { vol: 0.5, pitch: 1.5 }); once('stkSpin', 'Twister Chick: the nearest ring got spun round.', 2.6); return true;
    case 'stkStick': audio.play('squish', { pitch: 1.3, vol: 0.6 }); popup(ev.x, ev.y + 0.45, 'Stuck!', { color: '#d4a8ff', size: 15, life: 0.8 }); return true;
    case 'stkUnstick': audio.play('bubble_pop', { pitch: 1.2, vol: 0.5 }); return true;
  }
  return false;
}

// ---------------------------------------------------------------- the HUD button
// st: { id, m (0..1), busy, t, fullT (when it filled), wobT (last "not yet" tap), pressed, calm }
// heartbeat: two quick thumps (lub at 0, dub at 0.22 s) every BEAT seconds; returns the extra scale
const BEAT = 1.05;
export function heartbeat(since) {
  if (since < 0) return 0;
  const p = since % BEAT, thump = (c, a) => a * Math.exp(-((p - c) * (p - c)) / 0.0035);
  return thump(0.06, 0.16) + thump(0.28, 0.1);
}
// 2026-12-05 (mykee 11:13: "we already have a round or circle around the chicks inside the level right but not
// noticible, pls make it more noticible and blinking or hearbeat or some kind of effect"): a thick, bright track; the
// fill glows from three quarters; each gain (an egg saved, an orb: st.gainT, when main.js sees the value jump) pops the
// button and flashes the ring; full: a strong heartbeat, big gold rings going out, the chick bouncing on its plate.
// Calm (save.calm): no rings, no bounce, no pop; the ring still shows how full it is.
export const RING_GLOW = 0.75;
export function drawStrikeButton(ctx, x, y, d, st) {
  const id = st.id, col = STRIKE[id].col, full = st.m >= 1 && !st.busy, t = st.t, r = d / 2;
  const gw = t - (st.gainT ?? -9), pop = !st.calm && gw >= 0 && gw < 0.5 ? Math.exp(-7 * gw) : 0; // a gain's pop (0..1)
  let sc = 1, rot = 0;
  if (!st.calm) {
    if (full) sc = 1 + 1.45 * heartbeat(t - (st.fullT || 0)); // 2026-11-15: a lub-dub heartbeat while the power is ready (2026-12-05: stronger)
    sc += 0.14 * pop * Math.cos(gw * 22);
    const w = t - (st.wobT ?? -9); if (w < 0.55) rot = 0.22 * Math.exp(-7 * w) * Math.sin(w * 34);
    if (st.pressed) sc *= 0.92;
  }
  const cx = x + r, cy = y + r;
  if (full && !st.calm) { // each beat sends a gold ring out from the button (2026-12-05: bigger and brighter)
    const since = t - (st.fullT || 0);
    ctx.save();
    const hg = ctx.createRadialGradient(cx, cy, r * 0.8, cx, cy, r * 1.55); // a soft gold halo that breathes with the beat
    hg.addColorStop(0, `rgba(255,214,70,${0.42 + 1.6 * heartbeat(since)})`); hg.addColorStop(1, 'rgba(255,214,70,0)');
    ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(cx, cy, r * 1.55, 0, TAU); ctx.fill();
    for (const off of [0, 0.22]) {
      const q = (((since - off) % BEAT) + BEAT) % BEAT / 0.8;
      if (since < off || q >= 1) continue;
      ctx.globalAlpha = (1 - q) * (off ? 0.7 : 1); ctx.strokeStyle = off ? '#fff1a8' : '#ffcf3a'; ctx.lineWidth = r * 0.22 * (1 - q) + 1.5;
      ctx.beginPath(); ctx.arc(cx, cy, r * (1.02 + 0.7 * q), 0, TAU); ctx.stroke();
    }
    ctx.restore();
  }
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot); ctx.scale(sc, sc);
  const ri = r * 0.7, rr = r * 0.86, lw = r * 0.24;
  const plate = (c) => { // drop shadow and the rim, the well the chick sits in, the ring's track (p87: one baked picture)
    c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.ellipse(0, r * 0.1, r * 0.98, r * 0.98, 0, 0, TAU); c.fill();
    const g = c.createLinearGradient(0, -r, 0, r); g.addColorStop(0, '#5a3c26'); g.addColorStop(1, '#2c1a10');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
    const g2 = c.createRadialGradient(-ri * 0.3, -ri * 0.4, ri * 0.1, 0, 0, ri);
    g2.addColorStop(0, full ? '#fff3c4' : '#e9dcc4'); g2.addColorStop(1, full ? '#f0b54a' : '#a88e70');
    c.fillStyle = g2; c.beginPath(); c.arc(0, 0, ri, 0, TAU); c.fill();
    // the track: a dark groove with a light floor, so the empty part reads as "to fill" on any backdrop
    c.strokeStyle = 'rgba(14,8,3,0.85)'; c.lineWidth = lw; c.beginPath(); c.arc(0, 0, rr, 0, TAU); c.stroke();
    c.strokeStyle = 'rgba(255,238,200,0.4)'; c.lineWidth = lw * 0.58; c.beginPath(); c.arc(0, 0, rr, 0, TAU); c.stroke();
  };
  ctx.lineCap = 'round';
  if (!bake(ctx, 'stkPlate2' + (full ? 1 : 0) + r.toFixed(2), -r, -r, r, r * 1.1, plate)) plate(ctx);
  // the ring: the charge clockwise from the top (gold when full); from three quarters it glows, brighter as it nears full
  const m = clamp(st.m, 0, 1), a1 = -Math.PI / 2 + TAU * m;
  if (m > 0.005) {
    const near = !full && m >= RING_GLOW ? (m - RING_GLOW) / (1 - RING_GLOW) : 0;
    if (near > 0 && !st.calm) { ctx.shadowColor = col[2]; ctx.shadowBlur = r * (0.25 + 0.35 * near) * (0.75 + 0.25 * Math.sin(t * 9)); }
    ctx.strokeStyle = full ? '#ffcf3a' : col[0]; ctx.lineWidth = lw * 0.78;
    ctx.beginPath(); ctx.arc(0, 0, rr, -Math.PI / 2, a1); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = full ? '#fff6c8' : col[2]; ctx.lineWidth = lw * 0.3; ctx.globalAlpha = 0.95;
    ctx.beginPath(); ctx.arc(0, 0, rr - lw * 0.1, -Math.PI / 2, a1); ctx.stroke(); ctx.globalAlpha = 1;
    if (!full) { ctx.fillStyle = '#fff'; ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.arc(Math.cos(a1) * rr, Math.sin(a1) * rr, lw * 0.3, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; } // the fill's leading bead
  }
  if (pop > 0.02) { // a gain: the whole ring flashes bright
    ctx.globalAlpha = 0.85 * pop; ctx.strokeStyle = '#fffbe6'; ctx.lineWidth = lw * (0.9 + 0.5 * pop);
    ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
  }
  if (full && !st.calm) { // a glint travels round the gold ring
    const a = -Math.PI / 2 + ((t * 1.4) % 1) * TAU;
    ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.95; ctx.beginPath(); ctx.arc(Math.cos(a) * rr, Math.sin(a) * rr, lw * 0.36, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
  }
  // the chick (full: it bounces on its plate, landing on the beat with a little squash)
  const bp = full && !st.calm ? ((t - (st.fullT || 0)) % (BEAT / 2)) / (BEAT / 2) : -1, hop = bp >= 0 ? Math.sin(bp * Math.PI) : 0;
  ctx.save(); ctx.beginPath(); ctx.arc(0, 0, ri, 0, TAU); ctx.clip();
  if (st.busy) ctx.globalAlpha = 0.35;
  drawStrikeChick(ctx, id, -ri * 0.22, ri * 0.2 - hop * ri * 0.16, ri * 1.62, st.calm ? 0.4 : t, { feet: false, fog: false, mood: full ? 'ready' : 'idle', look: { x: 0.6, y: full ? -0.2 : 0.1 }, wing: hop > 0.5 ? 0.8 : 0, squash: bp >= 0 && bp < 0.12 ? 0.12 : 0, trail: full && !st.calm ? hop * 0.3 : 0 }); // the face fills the well
  ctx.restore();
  if (!full && !st.busy) { // dim it a touch while it charges
    ctx.fillStyle = `rgba(30,18,8,${0.32 * (1 - m)})`; ctx.beginPath(); ctx.arc(0, 0, ri, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- the intro picker and the unlock card
// a token: the chick in a little round frame; sel: the one equipped
export function drawStrikeToken(ctx, id, cx, cy, r, t, sel) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.arc(cx, cy + r * 0.08, r, 0, TAU); ctx.fill();
  const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.4, r * 0.1, cx, cy, r);
  g.addColorStop(0, sel ? '#fff3c4' : '#f4e6cc'); g.addColorStop(1, sel ? '#f0b54a' : '#cdb48e');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
  ctx.lineWidth = sel ? r * 0.14 : r * 0.07; ctx.strokeStyle = sel ? '#e8962a' : 'rgba(110,74,42,0.6)'; ctx.stroke();
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r * 0.94, 0, TAU); ctx.clip();
  drawStrikeChick(ctx, id, cx - r * 0.2, cy + r * 0.26, r * 1.45, sel ? t : 0.4, { feet: false, fog: false, mood: sel ? 'smug' : 'idle', squash: sel ? Math.sin(t * 6) * 0.03 : 0 });
  ctx.restore();
  if (STRIKE[id] && STRIKE[id].premium) { // premium: a gold double rim and the crown on top
    ctx.lineWidth = r * 0.08; ctx.strokeStyle = '#ffd23a'; ctx.beginPath(); ctx.arc(cx, cy, r * 1.02, 0, TAU); ctx.stroke();
    drawPremiumBadge(ctx, cx + r * 0.62, cy - r * 0.78, r * 0.34, t);
  }
  ctx.restore();
}
export function drawStrikeStage(ctx, id, x, y, w, h, t) {
  if (!(w > 14 && h > 14)) return; // a card squeezed too small for art (many chicks on a short screen): no art, never a negative arc radius
  if (STRIKE[id] && STRIKE[id].premium) stageBack(ctx, id, x, y, w, h, t);
  // 2026-11-19 (mykee: "all the birds are bouncing at the same time"): each chick hops on its own beat and period
  let hsh = 0; for (let i = 0; i < id.length; i++) hsh = (hsh * 31 + id.charCodeAt(i)) % 997;
  const per = 1.35 + (hsh % 7) * 0.11, ph = (hsh % 13) / 13 * per;
  const s = h * 0.82, u = ((t + ph) % per) / per, hop = Math.max(0, Math.sin(u * TAU)) * h * 0.08, sq = u > 0.5 ? 0.25 * Math.exp(-(u - 0.5) * 18) : -0.1 * Math.sin(u * TAU);
  contact(ctx, x + w / 2, y + h * 0.9, s * 0.3, s * 0.05, 0.3);
  const f = s * 0.6; drawStrikeChick(ctx, id, x + w / 2 - f * 0.05, y + h * 0.9 - f * 0.56 - hop, f, t, { squash: sq, wing: hop > 2 ? 0.9 : 0, mood: hop > 2 ? 'ready' : 'smug', trail: hop > 2 ? 0.5 : -sq, look: { x: 0.3, y: 0.2 } });
}
// behind a premium chick on its card: what its power looks like (a ring of fire, a ticking clock, bubbles rising)
function stageBack(ctx, id, x, y, w, h, t) {
  const cx = x + w / 2, cy = y + h * 0.56, R = Math.min(w, h) * 0.42;
  ctx.save();
  if (id === 'phoenix') {
    for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + t * 0.6, f = 0.75 + 0.25 * Math.sin(t * 9 + i * 1.7); flameTongue(ctx, cx + Math.cos(a) * R * 0.8, cy + Math.sin(a) * R * 0.8, R * 0.42 * f, R * 0.11, a + Math.PI / 2, 'rgba(255,90,20,0.55)', 'rgba(255,200,60,0.6)', 'rgba(255,246,200,0.6)'); }
    for (let i = 0; i < 6; i++) { const u = (t * 0.5 + i / 6) % 1; ctx.globalAlpha = Math.sin(u * Math.PI); ctx.fillStyle = i % 2 ? '#ffd23a' : '#ff7a1a'; ctx.beginPath(); ctx.arc(x + w * (0.15 + 0.7 * hash(i)), y + h * (1 - u), Math.max(1, h * 0.018), 0, TAU); ctx.fill(); }
  } else if (id === 'tock') {
    ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fillStyle = '#fff4d8'; ctx.fill(); ctx.lineWidth = Math.max(1.5, R * 0.06); ctx.strokeStyle = '#a8741e'; ctx.stroke();
    ctx.strokeStyle = '#6a4a1a'; ctx.lineCap = 'round';
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; ctx.lineWidth = Math.max(1, R * (i % 3 ? 0.025 : 0.05)); ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * R * 0.82, cy + Math.sin(a) * R * 0.82); ctx.lineTo(cx + Math.cos(a) * R * 0.94, cy + Math.sin(a) * R * 0.94); ctx.stroke(); }
    const a = Math.floor(t) * (TAU / 60) * 5 - Math.PI / 2; ctx.strokeStyle = '#a8241a'; ctx.lineWidth = Math.max(1, R * 0.03); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * R * 0.85, cy + Math.sin(a) * R * 0.85); ctx.stroke();
  } else if (id === 'bubble') {
    for (let i = 0; i < 7; i++) { const u = (t * 0.3 + i / 7) % 1; bubbleBall(ctx, x + w * (0.1 + 0.8 * hash(i + 2)) + Math.sin(t * 2 + i) * w * 0.03, y + h * (1.05 - u * 1.1), h * (0.05 + 0.06 * hash(i + 9)), t, Math.sin(u * Math.PI)); }
  }
  ctx.restore();
}
export { STRIKES };
