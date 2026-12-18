// Shop screen, coin and booster icons, and the level-intro booster picker.
// Drawing only: every text and widget goes through ui.text / ui.button / ui.panel / ui.record so
// the game's overlap checker can verify the layout. Input is routed by the game from button ids:
//   store:  'back', 'home', 'store:coins' (jump to the coin packs), 'tab:deals|boosters|hens|skins',
//           'iap:<sku>' (real money), 'buy:<boosterId>', 'item:<ally|goldhour|skip>', 'chick:<strikeId>',
//           'charge:chick|chick3|chick10', 'skin:<skinId>' / 'hen:<henSkinId>' (buy or equip), 'ad:coins',
//           'kit:<kitId>' / 'hset:<setId>' (coin bundles), 'home:chest' (daily gift), 'sample' (free sample / free boost),
//           'tile:<key>' (a tile or a bundle's art: the detail sheet; a real-money card anywhere: 'tile:iap:<sku>', its
//           sheet pays), 'deal:buy' (TODAY'S DEAL, coins)
//   A coin button the player cannot afford stays tappable (off face): the game answers with its "Get more" sheet.
//   picker: 'boost:<boosterId>', 'shop'
import { ROAD_N } from '../road.js';
import { glideStep, snapPx } from '../scroll.js';
import { focusY, focusTrip, focusLook, focusDraw, focusHand } from './focus.js'; // 0.8.16: the one "scroll to it and point at it"
import { drawEggSkinArt } from '../render/eggskins.js';
import { pictoPerk } from './picto.js'; // an egg skin's power as one glyph
import { ICON, C, tint, drawAdBadge } from './ui.js';
import { themeBack } from './theme.js';
import { skinUI } from '../data/skin-ui.js';
import { BOOSTERS, BOOSTER_ORDER, pageOf, stripView, stripStep, SKINS, SKIN_ORDER, TRAIL_SKINS, AD_REWARDS, MAX_OWNED, canAfford, canAffordSkin, ownedCount, ownsSkin, equippedSkin,
  CHARGE_PACKS, MAX_CHARGES, HEN_SKINS, HEN_SKIN_ORDER, ownsHenSkin, ITEMS, ITEM_ORDER, itemCount, CHICK_PRICES, ownsChick, skinPerk,
  IAP, COIN_PACKS, iapAvailable, usdHint, BANK_OPEN, BANK_CAP, BUNDLES, bundleParts, bundleTimes, CHICK_IDS,
  KITS, KIT_ORDER, kitPrice, kitSave, kitFull, offSeason, SETS, SET_ORDER, setAvailable, setPrice, setSave, sampleFor, bundleValue, bundleSave, dailyDeal, DEAL_OFF, unlockPrice, couponHeld, salePriceOf } from '../economy.js';
import { salesOn } from '../sales.js'; // 2026-12-04: the sale calendar (the same for everyone, from the date)
import { drawStrikeToken, STRIKES } from '../render/strike.js';
import { drawMirrorShield } from '../render/mirror.js';
import { drawOrb, EMBLEM_ART } from '../render/powers.js';
import { drawRooster, drawGoose, roosterPose, goosePose } from '../render/allies.js'; // the Ally Ticket's stage: the two friends it calls
import { drawHenPose, henPose, setHenSkin, drawHenAnim } from '../render/hen.js';
import { skinId } from '../render/skins.js';
import { createBackdrop } from '../themes.js'; // 0.8.21: the stage's world behind a hen or an egg
import { freeCanvas } from '../render/cvfree.js';
import { bag } from '../render/celebrate.js'; // 2026-12-09 the bag a bought power-up flies into

// ---------------------------------------------------------------- icons

function eggPath(ctx, w, h) {
  ctx.beginPath();
  for (let i = 0; i <= 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const sy = Math.sin(a);
    const x = (w / 2) * Math.cos(a) * (1 + 0.13 * sy);
    const y = (h / 2) * sy;
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  }
  ctx.closePath();
}

function sparkle(ctx, x, y, r, a = 1) {
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.translate(x, y);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rr = i % 2 ? r * 0.28 : r;
    const ang = (i * Math.PI) / 4 - Math.PI / 2;
    ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = '#fffbe0';
  ctx.fill();
  ctx.restore();
}

// A shiny gold coin with an egg emblem. t drives a slight spin and a passing glint.
export function drawCoin(ctx, cx, cy, r, t = 0) {
  ctx.save();
  ctx.translate(cx, cy);
  const spin = 0.9 + 0.1 * Math.cos(t * 2.4 + cx * 0.05);
  ctx.scale(spin, 1);
  // rim
  const rim = ctx.createLinearGradient(-r, -r, r, r);
  rim.addColorStop(0, '#ffe27a');
  rim.addColorStop(1, '#c47f0a');
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = rim;
  ctx.fill();
  ctx.lineWidth = Math.max(1, r * 0.1);
  ctx.strokeStyle = '#8a5200';
  ctx.stroke();
  // face
  const face = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r * 0.85);
  face.addColorStop(0, '#fff0a0');
  face.addColorStop(0.6, '#ffc83a');
  face.addColorStop(1, '#f0a416');
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.76, 0, Math.PI * 2);
  ctx.fillStyle = face;
  ctx.fill();
  if (r >= 7) {
    ctx.lineWidth = Math.max(1, r * 0.06);
    ctx.strokeStyle = 'rgba(138,82,0,0.55)';
    ctx.stroke();
  }
  // egg emblem
  ctx.save();
  ctx.translate(0, r * 0.02);
  eggPath(ctx, r * 0.74 * 0.78, r * 0.74);
  ctx.fillStyle = '#fff6d0';
  ctx.fill();
  ctx.lineWidth = Math.max(1, r * 0.08);
  ctx.strokeStyle = '#a8670a';
  ctx.stroke();
  ctx.restore();
  // glint sweeping across every few seconds
  const ph = (t * 0.45) % 1;
  if (ph < 0.4) {
    const gx = -r * 1.2 + (ph / 0.4) * r * 2.4;
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.95, 0, Math.PI * 2);
    ctx.clip();
    ctx.rotate(0.6);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillRect(gx - r * 0.12, -r * 1.4, r * 0.24, r * 2.8);
    ctx.restore();
  }
  ctx.restore();
}

// 2026-12-14 (mykee 08:18: the shop's coins "a bit richer ... even the texture as well"): a minted coin that can turn in
// the air. flip: its turn about its upright axis (0 = face on; past a quarter turn its back shows), rot: its lean in the
// picture (a coin rolling down a slope turns like a wheel), sheen: where the light band runs over its face (0..1, off
// outside). A milled rim (fine reeds), a raised ring, the egg struck in relief (a shadow line under it), and when it turns
// edge on, its thickness shows as a reeded band.
export function drawCoinRich(ctx, cx, cy, r, flip = 0, rot = 0, sheen = -1) {
  const c = Math.cos(flip), sx = Math.max(0.07, Math.abs(c)), back = c < 0, side = Math.sin(flip) >= 0 ? 1 : -1, th = r * 0.2 * Math.sqrt(Math.max(0, 1 - sx * sx));
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
  if (th > 0.4) { // the edge: a band between the face and the far rim
    const ex = side * th;
    ctx.beginPath(); ctx.ellipse(ex, 0, sx * r, r, 0, 0, Math.PI * 2); ctx.fillStyle = '#9a5c04'; ctx.fill();
    ctx.fillStyle = '#b97408'; ctx.fillRect(Math.min(0, ex), -r, Math.abs(ex), r * 2);
    ctx.strokeStyle = 'rgba(255,214,110,0.55)'; ctx.lineWidth = Math.max(0.8, r * 0.05); ctx.beginPath();
    for (let k = -5; k <= 5; k++) { const yy = (k / 5.6) * r; const w0 = Math.sqrt(Math.max(0, 1 - (yy / r) ** 2)) * sx * r; ctx.moveTo(ex + side * w0 - side * th * 0.1, yy); ctx.lineTo(side * w0 + side * th * 0.1, yy); }
    ctx.stroke();
  }
  ctx.scale(sx, 1);
  const rim = ctx.createLinearGradient(-r, -r, r, r);
  rim.addColorStop(0, back ? '#f3cf60' : '#ffe98a'); rim.addColorStop(0.5, back ? '#d99a1c' : '#f2b02a'); rim.addColorStop(1, '#a86206');
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fillStyle = rim; ctx.fill();
  ctx.lineWidth = Math.max(1, r * 0.09); ctx.strokeStyle = '#7a4600'; ctx.stroke();
  if (r >= 5) { // the milled rim
    ctx.beginPath(); const n = Math.max(18, Math.min(40, Math.round(r * 2.4)));
    for (let k = 0; k < n; k++) { const q = (k / n) * Math.PI * 2, cq = Math.cos(q), sq = Math.sin(q); ctx.moveTo(cq * r * 0.83, sq * r * 0.83); ctx.lineTo(cq * r * 0.95, sq * r * 0.95); }
    ctx.lineWidth = Math.max(0.7, r * 0.05); ctx.strokeStyle = 'rgba(122,70,0,0.45)'; ctx.stroke();
  }
  const face = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.08, 0, 0, r * 0.82);
  face.addColorStop(0, back ? '#ffe590' : '#fff4b0'); face.addColorStop(0.55, back ? '#f4b632' : '#ffcd40'); face.addColorStop(1, '#e49812');
  ctx.beginPath(); ctx.arc(0, 0, r * 0.76, 0, Math.PI * 2); ctx.fillStyle = face; ctx.fill();
  ctx.lineWidth = Math.max(1, r * 0.07); ctx.strokeStyle = 'rgba(122,70,0,0.6)'; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, r * 0.7, Math.PI * 0.95, Math.PI * 1.75); ctx.lineWidth = Math.max(0.7, r * 0.05); ctx.strokeStyle = 'rgba(255,250,220,0.75)'; ctx.stroke(); // (the raised ring's lit top left)
  if (back) { // the back: a five-point star
    ctx.beginPath(); for (let k = 0; k < 10; k++) { const q = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? r * 0.22 : r * 0.5; ctx.lineTo(Math.cos(q) * rr, Math.sin(q) * rr + r * 0.03); }
    ctx.closePath(); ctx.fillStyle = 'rgba(138,82,0,0.5)'; ctx.save(); ctx.translate(r * 0.04, r * 0.05); ctx.fill(); ctx.restore(); ctx.fillStyle = '#ffeaa0'; ctx.fill();
  } else { // the egg in relief: a shadow struck under it, then the egg
    ctx.save(); ctx.translate(r * 0.05, r * 0.08); eggPath(ctx, r * 0.56, r * 0.72); ctx.fillStyle = 'rgba(138,82,0,0.5)'; ctx.fill(); ctx.restore();
    ctx.save(); ctx.translate(0, r * 0.02); eggPath(ctx, r * 0.56, r * 0.72); const eg = ctx.createLinearGradient(-r * 0.3, -r * 0.4, r * 0.3, r * 0.4); eg.addColorStop(0, '#fffbe6'); eg.addColorStop(1, '#ffd978'); ctx.fillStyle = eg; ctx.fill();
    ctx.lineWidth = Math.max(0.8, r * 0.06); ctx.strokeStyle = '#a8670a'; ctx.stroke(); ctx.restore();
  }
  if (sheen >= 0 && sheen <= 1) { // the light band
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r * 0.97, 0, Math.PI * 2); ctx.clip(); ctx.rotate(0.6);
    const gx = -r * 1.3 + sheen * r * 2.6; ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(gx - r * 0.13, -r * 1.5, r * 0.26, r * 3); ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(gx + r * 0.2, -r * 1.5, r * 0.1, r * 3);
    ctx.restore();
  }
  ctx.restore();
}

// Booster icons. (cx, cy) is the center, s the bounding size (diameter-ish).
export function drawBoosterIcon(ctx, id, cx, cy, s, t = 0) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s); // draw in unit space: roughly -0.5..0.5
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (id === 'laser') { // 2026-12-15 the laser cannon booster: the cannon itself, like the other boosters (no dark orb round it)
    if (EMBLEM_ART.laser) { ctx.scale(0.0054, 0.0054); ctx.translate(-12, 12); EMBLEM_ART.laser(ctx, t); } else drawOrb(ctx, 'laser', 0, 0, 0.42, t, true);
    ctx.restore(); return;
  }
  const lw = (px) => px; // unit-space line widths
  if (id === 'stone') {
    eggPath(ctx, 0.64, 0.86);
    const g = ctx.createLinearGradient(-0.3, -0.4, 0.3, 0.4);
    g.addColorStop(0, '#d3d7dc');
    g.addColorStop(0.55, '#8f969e');
    g.addColorStop(1, '#5a6068');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = lw(0.05);
    ctx.strokeStyle = '#33383e';
    ctx.stroke();
    // speckles and chips
    ctx.fillStyle = 'rgba(40,46,52,0.45)';
    for (const [x, y, r] of [[-0.12, -0.16, 0.035], [0.1, -0.02, 0.03], [-0.06, 0.14, 0.04], [0.14, 0.2, 0.025], [-0.2, 0.02, 0.022]]) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // crack
    ctx.strokeStyle = 'rgba(30,34,40,0.75)';
    ctx.lineWidth = lw(0.03);
    ctx.beginPath();
    ctx.moveTo(0.04, -0.34);
    ctx.lineTo(-0.04, -0.2);
    ctx.lineTo(0.06, -0.1);
    ctx.lineTo(0, 0.02);
    ctx.stroke();
    // highlight
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = lw(0.045);
    ctx.beginPath();
    ctx.arc(0, 0.02, 0.27, Math.PI * 1.08, Math.PI * 1.38);
    ctx.stroke();
  } else if (id === 'golden') {
    eggPath(ctx, 0.64, 0.86);
    const g = ctx.createLinearGradient(-0.3, -0.4, 0.3, 0.42);
    g.addColorStop(0, '#fff3a6');
    g.addColorStop(0.5, '#ffc628');
    g.addColorStop(1, '#c97d06');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = lw(0.05);
    ctx.strokeStyle = '#8a5200';
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = lw(0.05);
    ctx.beginPath();
    ctx.arc(0, 0.02, 0.27, Math.PI * 1.08, Math.PI * 1.38);
    ctx.stroke();
    const p1 = 0.65 + 0.35 * Math.sin(t * 3.2);
    const p2 = 0.65 + 0.35 * Math.sin(t * 3.2 + 2.1);
    sparkle(ctx, 0.3, -0.3, 0.17 * (0.7 + 0.5 * p1), 0.5 + 0.5 * p1);
    sparkle(ctx, -0.33, 0.12, 0.11 * (0.7 + 0.5 * p2), 0.5 + 0.5 * p2);
  } else if (id === 'time') {
    // bomb-style clock with a lit fuse and a "+" badge
    const ccx = -0.03, ccy = 0.06, cr = 0.32;
    ctx.strokeStyle = '#6b3a14';
    ctx.lineWidth = lw(0.045);
    ctx.beginPath();
    ctx.moveTo(ccx, ccy - cr);
    ctx.quadraticCurveTo(ccx - 0.04, ccy - cr - 0.1, ccx - 0.12, ccy - cr - 0.12);
    ctx.stroke();
    const flick = 0.75 + 0.25 * Math.sin(t * 14);
    sparkle(ctx, ccx - 0.14, ccy - cr - 0.13, 0.12 * flick, 1);
    ctx.fillStyle = '#ff7a2a';
    ctx.beginPath();
    ctx.arc(ccx - 0.14, ccy - cr - 0.13, 0.03, 0, Math.PI * 2);
    ctx.fill();
    // body
    const g = ctx.createRadialGradient(ccx - 0.1, ccy - 0.1, 0.03, ccx, ccy, cr);
    g.addColorStop(0, '#ff9a5a');
    g.addColorStop(1, '#d4481a');
    ctx.beginPath();
    ctx.arc(ccx, ccy, cr, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = lw(0.045);
    ctx.strokeStyle = '#7a2208';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ccx, ccy, cr * 0.76, 0, Math.PI * 2);
    ctx.fillStyle = '#fff3d6';
    ctx.fill();
    ctx.strokeStyle = '#4a2a14';
    ctx.lineWidth = lw(0.035);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(ccx + Math.cos(a) * cr * 0.58, ccy + Math.sin(a) * cr * 0.58);
      ctx.lineTo(ccx + Math.cos(a) * cr * 0.7, ccy + Math.sin(a) * cr * 0.7);
      ctx.stroke();
    }
    const ha = -Math.PI / 2 + t * 0.8;
    ctx.lineWidth = lw(0.04);
    ctx.beginPath();
    ctx.moveTo(ccx, ccy);
    ctx.lineTo(ccx + Math.cos(ha) * cr * 0.5, ccy + Math.sin(ha) * cr * 0.5);
    ctx.moveTo(ccx, ccy);
    ctx.lineTo(ccx + Math.cos(-0.2) * cr * 0.34, ccy + Math.sin(-0.2) * cr * 0.34);
    ctx.stroke();
    // plus badge
    ctx.beginPath();
    ctx.arc(0.3, 0.3, 0.17, 0, Math.PI * 2);
    ctx.fillStyle = '#3fbf4a';
    ctx.fill();
    ctx.lineWidth = lw(0.035);
    ctx.strokeStyle = '#1f7a2a';
    ctx.stroke();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = lw(0.055);
    ctx.beginPath();
    ctx.moveTo(0.3, 0.22);
    ctx.lineTo(0.3, 0.38);
    ctx.moveTo(0.22, 0.3);
    ctx.lineTo(0.38, 0.3);
    ctx.stroke();
  } else if (id === 'rewind') {
    ctx.beginPath();
    ctx.arc(0, 0, 0.43, 0, Math.PI * 2);
    const g = ctx.createLinearGradient(0, -0.43, 0, 0.43);
    g.addColorStop(0, '#6fa4ff');
    g.addColorStop(1, '#3466d0');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = lw(0.045);
    ctx.strokeStyle = '#1f4496';
    ctx.stroke();
    ctx.save();
    ctx.scale(-1, 1); // counter-clockwise arrow
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = lw(0.075);
    ctx.beginPath();
    ctx.arc(0, 0, 0.26, -0.4, Math.PI * 1.45);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    const ax = 0.26 * Math.cos(-0.4), ay = 0.26 * Math.sin(-0.4);
    ctx.beginPath();
    ctx.moveTo(ax + 0.17, ay - 0.02);
    ctx.lineTo(ax - 0.07, ay - 0.2);
    ctx.lineTo(ax - 0.09, ay + 0.09);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = lw(0.05);
    ctx.beginPath();
    ctx.moveTo(0, -0.12);
    ctx.lineTo(0, 0.01);
    ctx.lineTo(0.09, 0.07);
    ctx.stroke();
  } else if (id === 'sponge') {
    const x0 = -0.37, w = 0.74, y0 = -0.19, h = 0.44;
    const rr = 0.1;
    const rp = (x, y, ww, hh, r) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + ww, y, x + ww, y + hh, r);
      ctx.arcTo(x + ww, y + hh, x, y + hh, r);
      ctx.arcTo(x, y + hh, x, y, r);
      ctx.arcTo(x, y, x + ww, y, r);
      ctx.closePath();
    };
    // scrub layer
    rp(x0, y0 + h * 0.62, w, h * 0.38 + 0.03, rr);
    ctx.fillStyle = '#3fa24a';
    ctx.fill();
    ctx.lineWidth = lw(0.04);
    ctx.strokeStyle = '#1f6a2a';
    ctx.stroke();
    // foam
    rp(x0, y0 - 0.02, w, h * 0.7, rr);
    const g = ctx.createLinearGradient(0, y0, 0, y0 + h);
    g.addColorStop(0, '#fff07a');
    g.addColorStop(1, '#f3c61c');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#a77d00';
    ctx.stroke();
    ctx.fillStyle = 'rgba(176,128,0,0.55)';
    for (const [x, y, r] of [[-0.24, -0.1, 0.045], [-0.05, -0.12, 0.035], [0.17, -0.09, 0.05], [-0.14, 0.02, 0.03], [0.07, 0.0, 0.04], [0.27, 0.02, 0.028]]) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = lw(0.04);
    ctx.beginPath();
    ctx.moveTo(-0.3, -0.15);
    ctx.lineTo(-0.15, -0.15);
    ctx.stroke();
    // bubbles
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = lw(0.025);
    const b = Math.sin(t * 2) * 0.01;
    ctx.beginPath();
    ctx.arc(0.28, -0.3 + b, 0.05, 0, Math.PI * 2);
    ctx.moveTo(0.14 + 0.03, -0.36 - b);
    ctx.arc(0.14, -0.36 - b, 0.03, 0, Math.PI * 2);
    ctx.stroke();
  } else if (id === 'nest') {
    // Wide Nest: a woven basket stretched wide, arrows pushing its rims out
    ctx.beginPath(); ctx.moveTo(-0.44, -0.04); ctx.quadraticCurveTo(-0.4, 0.3, 0, 0.3); ctx.quadraticCurveTo(0.4, 0.3, 0.44, -0.04); ctx.closePath();
    const g = ctx.createLinearGradient(0, -0.05, 0, 0.3); g.addColorStop(0, '#e6b866'); g.addColorStop(1, '#a8702a');
    ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = lw(0.04); ctx.strokeStyle = '#5a3a12'; ctx.stroke();
    ctx.strokeStyle = 'rgba(90,58,18,0.55)'; ctx.lineWidth = lw(0.025);
    for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(i * 0.11, -0.02); ctx.quadraticCurveTo(i * 0.09, 0.16, i * 0.06, 0.28); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(-0.38, 0.1); ctx.quadraticCurveTo(0, 0.17, 0.38, 0.1); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, -0.04, 0.44, 0.07, 0, 0, Math.PI * 2); ctx.fillStyle = '#f2cf86'; ctx.fill(); ctx.lineWidth = lw(0.04); ctx.strokeStyle = '#5a3a12'; ctx.stroke();
    ctx.save(); ctx.translate(0, -0.12); eggPath(ctx, 0.22, 0.28); ctx.fillStyle = '#fff6e2'; ctx.fill(); ctx.lineWidth = lw(0.03); ctx.strokeStyle = '#8a6a3c'; ctx.stroke(); ctx.restore();
    const push = 0.03 * Math.sin(t * 4);
    for (const sd of [-1, 1]) {
      ctx.save(); ctx.translate(sd * (0.4 + push), -0.3); ctx.scale(sd, 1);
      ctx.beginPath(); ctx.moveTo(-0.1, 0); ctx.lineTo(0.06, 0); ctx.lineTo(0.06, -0.06); ctx.lineTo(0.16, 0.03); ctx.lineTo(0.06, 0.12); ctx.lineTo(0.06, 0.06); ctx.lineTo(-0.1, 0.06); ctx.closePath();
      ctx.fillStyle = '#3fbf4a'; ctx.fill(); ctx.lineWidth = lw(0.025); ctx.strokeStyle = '#1f6a2a'; ctx.stroke(); ctx.restore();
    }
  } else if (id === 'snips') {
    // Thorn Snips: a thorn cut in two, the shears closing on it
    ctx.save(); ctx.translate(-0.16, 0.18);
    ctx.beginPath(); ctx.moveTo(-0.12, 0.18); ctx.lineTo(0.12, 0.18); ctx.lineTo(0.02, -0.04); ctx.lineTo(-0.02, -0.04); ctx.closePath(); ctx.fillStyle = '#5f8a3a'; ctx.fill(); ctx.lineWidth = lw(0.03); ctx.strokeStyle = '#2a4418'; ctx.stroke();
    ctx.translate(0.06, -0.12); ctx.rotate(0.6 + 0.1 * Math.sin(t * 3));
    ctx.beginPath(); ctx.moveTo(-0.04, 0.06); ctx.lineTo(0.04, 0.06); ctx.lineTo(0, -0.16); ctx.closePath(); ctx.fillStyle = '#7aa84a'; ctx.fill(); ctx.stroke();
    ctx.restore();
    const cl = 0.5 + 0.5 * Math.sin(t * 5), a = 0.12 + 0.3 * cl;
    ctx.save(); ctx.translate(0.08, -0.06); ctx.rotate(-0.7);
    for (const sd of [-1, 1]) {
      ctx.save(); ctx.rotate(sd * a);
      ctx.beginPath(); ctx.moveTo(0, -0.03 * sd); ctx.lineTo(-0.42, 0); ctx.lineTo(0, 0.05 * sd); ctx.closePath(); ctx.fillStyle = '#e6eef4'; ctx.fill(); ctx.lineWidth = lw(0.025); ctx.strokeStyle = '#4a5866'; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0.17, 0.07 * sd, 0.1, 0.07, 0, 0, Math.PI * 2); ctx.lineWidth = lw(0.055); ctx.strokeStyle = '#e8402e'; ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath(); ctx.arc(0, 0, 0.03, 0, Math.PI * 2); ctx.fillStyle = '#4a5866'; ctx.fill();
    ctx.restore();
  } else if (id === 'scare') {
    // Scarecrow (0.8.15): a burlap head with button eyes and a stitched grin under a floppy straw hat, on its post.
    // It sways a little; straw sticks out at the neck and the hat brim.
    const sw = 0.05 * Math.sin(t * 2.2);
    // the post and the cross arm with straw cuffs
    ctx.fillStyle = '#8a5a2c'; ctx.strokeStyle = '#4a2c10'; ctx.lineWidth = lw(0.035);
    ctx.beginPath(); ctx.roundRect(-0.045, 0.1, 0.09, 0.4, 0.02); ctx.fill(); ctx.stroke();
    ctx.save(); ctx.translate(0, 0.27); ctx.rotate(sw * 0.5);
    ctx.beginPath(); ctx.roundRect(-0.4, -0.04, 0.8, 0.08, 0.03); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#e8b83a'; ctx.lineWidth = lw(0.03);
    for (const sd of [-1, 1]) for (const k of [-1, 0, 1]) { ctx.beginPath(); ctx.moveTo(sd * 0.36, 0); ctx.lineTo(sd * (0.47 + 0.02 * Math.abs(k)), k * 0.07); ctx.stroke(); }
    ctx.restore();
    ctx.save(); ctx.translate(0, 0.05); ctx.scale(1.16, 1.16); ctx.rotate(sw);
    // straw collar
    ctx.strokeStyle = '#e8b83a'; ctx.lineWidth = lw(0.035);
    for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(i * 0.045, 0.1); ctx.lineTo(i * 0.075, 0.22 + 0.02 * (i % 2 ? 1 : -1)); ctx.stroke(); }
    // the head: a burlap sack
    const hg = ctx.createLinearGradient(-0.22, -0.3, 0.22, 0.14);
    hg.addColorStop(0, '#f1d9a4'); hg.addColorStop(1, '#d2a866');
    ctx.beginPath(); ctx.ellipse(0, -0.08, 0.235, 0.215, 0, 0, Math.PI * 2); ctx.fillStyle = hg; ctx.fill();
    ctx.lineWidth = lw(0.04); ctx.strokeStyle = '#7a4f22'; ctx.stroke();
    // a patch
    ctx.save(); ctx.translate(0.13, 0.0); ctx.rotate(0.3);
    ctx.fillStyle = '#c46a3a'; ctx.fillRect(-0.05, -0.04, 0.1, 0.08);
    ctx.strokeStyle = '#7a3a1a'; ctx.lineWidth = lw(0.014); ctx.setLineDash([0.02, 0.02]); ctx.strokeRect(-0.05, -0.04, 0.1, 0.08); ctx.setLineDash([]);
    ctx.restore();
    // button eyes
    for (const sd of [-1, 1]) {
      ctx.beginPath(); ctx.arc(sd * 0.085, -0.1, 0.048, 0, Math.PI * 2); ctx.fillStyle = '#2e2018'; ctx.fill();
      ctx.fillStyle = '#f6e7c4'; ctx.beginPath(); ctx.arc(sd * 0.085 - 0.014, -0.112, 0.011, 0, Math.PI * 2); ctx.arc(sd * 0.085 + 0.014, -0.088, 0.011, 0, Math.PI * 2); ctx.fill();
    }
    // a carrot-stub nose and the stitched grin
    ctx.beginPath(); ctx.moveTo(-0.022, -0.045); ctx.lineTo(0.022, -0.045); ctx.lineTo(0, -0.005); ctx.closePath(); ctx.fillStyle = '#e8762a'; ctx.fill();
    ctx.strokeStyle = '#5a3414'; ctx.lineWidth = lw(0.024);
    ctx.beginPath(); ctx.arc(0, -0.02, 0.12, 0.25 * Math.PI, 0.75 * Math.PI); ctx.stroke();
    ctx.lineWidth = lw(0.018);
    for (const a of [0.33, 0.5, 0.67]) { const x = Math.cos(a * Math.PI) * 0.12, y = -0.02 + Math.sin(a * Math.PI) * 0.12; ctx.beginPath(); ctx.moveTo(x, y - 0.025); ctx.lineTo(x, y + 0.025); ctx.stroke(); }
    // the hat: wide floppy brim, dented crown, a red band
    ctx.fillStyle = '#d99a2e'; ctx.strokeStyle = '#7a4f12'; ctx.lineWidth = lw(0.04);
    ctx.beginPath(); ctx.ellipse(0, -0.235, 0.36, 0.075, -0.06, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-0.17, -0.25); ctx.quadraticCurveTo(-0.15, -0.5, 0.0, -0.47); ctx.quadraticCurveTo(0.17, -0.5, 0.17, -0.26); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-0.172, -0.3); ctx.quadraticCurveTo(0, -0.25, 0.172, -0.31); ctx.lineWidth = lw(0.055); ctx.strokeStyle = '#d8342a'; ctx.stroke();
    ctx.strokeStyle = '#f2c85a'; ctx.lineWidth = lw(0.022);
    for (const [x0, x1] of [[-0.3, -0.39], [0.27, 0.37], [-0.2, -0.26]]) { ctx.beginPath(); ctx.moveTo(x0, -0.22); ctx.lineTo(x1, -0.16); ctx.stroke(); }
    ctx.restore();
  } else {
    // unknown id: a question-mark disc
    ctx.beginPath();
    ctx.arc(0, 0, 0.4, 0, Math.PI * 2);
    ctx.fillStyle = '#888';
    ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- helpers

function wrapLines(ui, str, size, maxW) {
  // keep a number and its unit ("8 s") on one line
  const words = str.replace(/(\d) (s|seconds)\b/g, '$1\u00a0$2').split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? cur + ' ' + w : w;
    if (cur && ui.measure(next, size) > maxW) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.map((l) => l.replace(/\u00a0/g, ' '));
}

// Largest size in [minSize, maxSize] at which str wraps into <= maxLines lines of maxW.
function fitWrap(ui, str, maxW, maxLines, maxSize, minSize) {
  for (let size = maxSize; size >= minSize - 0.01; size -= 0.5) {
    const lines = wrapLines(ui, str, size, maxW);
    if (lines.length <= maxLines) return { size, lines };
  }
  const lines = wrapLines(ui, str, minSize, maxW).slice(0, maxLines);
  return { size: minSize, lines };
}

let AD_NOW = 200; // what the next free-coins video pays (drawStore sets it)
function fmtTime(sec) {
  if (sec >= 3600) return 'Tomorrow'; // the day's free videos are used up
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return m + ':' + String(s).padStart(2, '0');
}

const coinIcon = (t) => (ctx, cx, cy, sz) => drawCoin(ctx, cx, cy, sz * 0.5, t);

// ---------------------------------------------------------------- store screen

// Layout dimensions at scale s = 1 (every number below is multiplied by the chosen scale).
const D = { pad: 14, tabY: 64, tabH: 34, top: 106, gap: 9, cardH: 88, adH: 54, adGap: 14, minW1: 330, minW2: 300, packH: 156, featH: 132, headH: 22 };

const BAL = { v: null };

function planLayout(W, H, u) {
  const sMax = Math.min(1.55, u * 1.18);
  const need1 = D.top + 5 * D.cardH + 4 * D.gap + D.adGap + D.adH + D.pad;
  const need2 = D.top + 3 * D.cardH + 2 * D.gap + D.pad;
  const s1 = Math.min(sMax, H / need1, W / (D.minW1 + 2 * D.pad));
  const s2 = Math.min(sMax, H / need2, W / (2 * D.minW2 + 2 * D.pad + D.gap));
  return s2 > s1 * 1.08 ? { cols: 2, s: Math.max(0.5, s2) } : { cols: 1, s: Math.max(0.5, s1) };
}

const fmtNum = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

// One shop card. item: { key, name, line, icon(ctx, cx, cy, size, t, bounce), btn: {id, label, kind, disabled, coin, size},
// sub: { text, color } | null, flash, big (the featured offer), tag (a small pill over the name), bar: { p, mark } }
function drawCard(ui, ctx, item, x, y, cw, ch, s, t, wide) {
  const flash = item.flash;
  const fl = flash < 0.9 ? 1 - flash / 0.9 : 0;
  // a cream card in a thin wooden frame; a purchase rings it in gold for a moment (the featured offer glows softly)
  const lip = 4 * s, fh = ch - lip;
  const glowA = Math.max(fl, item.big && !ui.calm ? 0.35 + 0.2 * Math.sin(t * 2.2) : 0);
  ui.frame(x, y, cw, fh, { s, r: 16 * s, fw: 4.5 * s, lip, glow: '#ffe27a', glowA, record: true, tag: 'panel:card:' + item.key });

  const p = 10 * s;
  const it = fh - 2 * p;
  const ix = x + p, iy = y + p;
  ui.well(ix, iy, it, it, { s, r: 12 * s, a: item.owned ? '#bfe6ff' : '#cfe9fb', b: '#eaf6ff', shade: 'rgba(20,70,130,0.28)', border: 'rgba(60,90,130,0.55)' });
  ui.record({ x: ix, y: iy, w: it, h: it }, 'store:icon:' + item.key);
  const bounce = flash < 0.6 ? 1 + 0.22 * Math.sin((flash / 0.6) * Math.PI) : 1;
  item.icon(ctx, ix + it / 2, iy + it / 2, it, t, bounce);

  if (item.big && cw < 470 * s) return drawFeaturedNarrow(ui, ctx, item, ix + it + 10 * s, y, x + cw - p - 2 * s, fh, p, s, t);
  // button (right) with an optional small line underneath
  const bh = (item.big ? 48 : 42) * s;
  const bSize = (item.btn.size || 19) * s;
  // ui.button pads with ui.u (not s), so make sure the label really fits
  const need = ui.measure(item.btn.label, bSize) + 24 * ui.u + (item.btn.coin || item.btn.icon ? bSize * 1.05 + 8 * ui.u : 0);
  const bw = Math.min(Math.max((item.big ? 118 : wide ? 92 : 84) * s, need), cw * 0.4);
  const subSize = 12.5 * s;
  const stackH = bh + (item.sub ? 3 * s + subSize * 1.1 : 0);
  const bx = x + cw - p - 2 * s - bw;
  const by = y + (fh - stackH) / 2;
  const B = item.btn;
  ui.button(B.id, B.label, bx, by, bw, bh, {
    kind: B.kind, disabled: B.disabled, keepFace: B.keepFace, dim: B.keepFace ? 1 : undefined, icon: B.coin ? coinIcon(t) : B.icon || null, size: bSize, shimmer: !!item.big || !!B.ad, ad: !!B.ad,
  });
  if (item.sub) {
    ui.text(item.sub.text, bx + bw / 2, by + bh + 3 * s + subSize * 0.55, { size: subSize, align: 'center', maxW: bw, color: item.sub.color, tag: 'store:sub:' + item.key });
    strikeSub(ui, ctx, item.sub, bx + bw / 2, by + bh + 3 * s + subSize * 0.55, subSize, s, false);
  }

  // name + one-line explanation (wrapped), centered vertically in the middle column
  const tx = ix + it + 10 * s;
  const tw = bx - 8 * s - tx;
  const nameSize = (item.big ? 21 : 17.5) * s;
  const tagH = item.tag ? 20 * s : 0, barH = item.bar ? 15 * s : 0;
  const maxDescH = fh - 2 * p - nameSize * 1.2 - tagH - barH;
  const maxLines = Math.max(2, Math.min(item.big || item.tall ? 4 : 3, Math.floor(maxDescH / (10.5 * s * 1.18))));
  const desc = fitWrap(ui, item.line, tw, maxLines, (item.big ? 14.5 : 13.5) * s, 10.5 * s);
  const lineH = desc.size * 1.18;
  const blockH = tagH + nameSize * 1.2 + desc.lines.length * lineH + barH;
  let cy = y + (fh - blockH) / 2;
  if (item.tag) { pill(ui, ctx, item.tag, tx, cy + 1 * s, 13 * s, '#e8402e', 'store:tag:' + item.key, s); cy += tagH; }
  const nmS = fitWrap(ui, item.name, tw, 1, nameSize, nameSize * 0.72).size;
  ui.text(item.name, tx, cy + nameSize * 0.6, { size: nmS, maxW: tw, color: C.ink, tag: 'store:name:' + item.key });
  cy += nameSize * 1.2;
  desc.lines.forEach((ln, i) => {
    ui.text(ln, tx, cy + lineH * (i + 0.5), { size: desc.size, maxW: tw, color: C.ink2, tag: `store:desc:${item.key}:${i}` });
  });
  if (item.bar) { // a fill bar (the Golden Egg Bank), with a tick where it can be opened
    const yb = cy + desc.lines.length * lineH + 5 * s, hb = 8 * s;
    ui.roundRect(tx, yb, tw, hb, hb / 2); ctx.fillStyle = 'rgba(110,70,30,0.22)'; ctx.fill();
    if (item.bar.p > 0) { ui.roundRect(tx, yb, Math.max(hb, tw * item.bar.p), hb, hb / 2); const g = ctx.createLinearGradient(0, yb, 0, yb + hb); g.addColorStop(0, '#ffe680'); g.addColorStop(1, '#e89a10'); ctx.fillStyle = g; ctx.fill(); }
    if (item.bar.mark) { ctx.fillStyle = '#7a4a14'; ctx.fillRect(tx + tw * item.bar.mark - 1 * s, yb - 2 * s, 2 * s, hb + 4 * s); }
    ui.record({ x: tx, y: yb, w: tw, h: hb }, 'store:bar:' + item.key);
  }
}

// the featured offer on a phone held upright: tag, name and the whole line over a full-width price button
function drawFeaturedNarrow(ui, ctx, item, tx, y, xr, fh, p, s, t) {
  const tw = xr - tx, bh = 46 * s, by = y + fh - p - bh, B = item.btn;
  ui.button(B.id, B.label, tx, by, tw, bh, { kind: B.kind, disabled: B.disabled, keepFace: B.keepFace, dim: B.keepFace ? 1 : undefined, icon: B.icon || null, size: (B.size || 19) * s, shimmer: !B.disabled, ad: !!B.ad });
  let cy = y + p;
  if (item.tag) {
    const pw = pill(ui, ctx, item.tag, tx, cy, 13 * s, '#e8402e', 'store:tag:' + item.key, s);
    if (item.sub) { ui.text(item.sub.text, xr, cy + 9.5 * s, { size: 12.5 * s, align: 'right', maxW: tw - pw - 6 * s, color: item.sub.color, tag: 'store:sub:' + item.key }); strikeSub(ui, ctx, item.sub, xr, cy + 9.5 * s, 12.5 * s, s, true); }
    cy += 23 * s;
  }
  const nameSize = fitWrap(ui, item.name, tw, 1, 21 * s, 15 * s).size; // shrink a long name (Unlock Everything) rather than cut it
  ui.text(item.name, tx, cy + nameSize * 0.6, { size: nameSize, maxW: tw, color: C.ink, tag: 'store:name:' + item.key });
  cy += nameSize * 1.22;
  const room = by - 4 * s - cy, desc = fitWrap(ui, item.line, tw, Math.max(1, Math.min(3, Math.floor(room / (11 * s * 1.18)))), 14 * s, 11 * s), lineH = desc.size * 1.18;
  desc.lines.forEach((ln, i) => ui.text(ln, tx, cy + lineH * (i + 0.5), { size: desc.size, maxW: tw, color: C.ink2, tag: `store:desc:${item.key}:${i}` }));
}

// a small rounded label (Most popular, Best value, Special offer); x is its left edge, y its top
function pill(ui, ctx, str, x, y, size, color, tag, s, group) {
  const w = ui.measure(str, size) + 14 * s, h = size * 1.45;
  ui.roundRect(x, y, w, h, h / 2); ctx.fillStyle = color; ctx.fill();
  ctx.lineWidth = 1.5 * s; ctx.strokeStyle = 'rgba(80,10,0,0.55)'; ctx.stroke();
  ui.text(str, x + w / 2, y + h / 2 + 0.5 * s, { size, align: 'center', color: '#fff', tag, group });
  return w;
}

const GREEN = { kind: 'primary' };
// too few coins: the button looks off but still takes a tap, which opens the "Get more" sheet
const GREY = { kind: 'off' };
const OWNED = (id, label = 'Owned') => ({ id, label, disabled: true, keepFace: true, size: 14, kind: 'tertiary', icon: ICON.check });
const flashOf = (st, id) => (st.flash && st.flash.id === id ? st.flash.t : 99);

// TODAY'S DEAL on this item (st.deal: dailyDeal for today, set by drawStore / storeItem): the item's own tile and sheet
// show the same deal price and buy through 'deal:buy'
const dealOn = (st, key) => (st.deal && !st.deal.done && st.deal.key === key ? st.deal : null);
const OFF_TAG = Math.round(DEAL_OFF * 100) + '% off';
// THE HALF-PRICE TICKET (0.8.15, won on the wheel; economy.js COUPON): while one is held, every skin, outfit and chick
// still to own shows half its price with the old one struck through; the first one bought uses the ticket up. No clock.
const TICKET_COL = '#7a48e8';
function withTicket(item, st, list) {
  const U = unlockPrice(st.wallet, list);
  if (!U.coupon || item.owned || !item.btn || item.btn.disabled || !item.btn.coin) return item;
  return { ...item, btn: { ...item.btn, label: String(U.price), ...(st.wallet.coins >= U.price ? GREEN : GREY) }, sub: { text: String(U.was), color: 'rgba(110,70,30,0.8)', strike: true }, ticket: U };
}
// a sub line that is an old price: struck through in red (cx: its middle, or its right edge with right = true)
function strikeSub(ui, ctx, sub, x, y, size, s, right) {
  if (!sub || !sub.strike) return;
  const w = ui.measure(sub.text, size), x0 = right ? x - w : x - w / 2;
  ctx.save(); ctx.strokeStyle = '#e8402e'; ctx.lineWidth = 2.2 * s; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x0 - 2 * s, y + size * 0.16); ctx.lineTo(x0 + w + 2 * s, y - size * 0.16); ctx.stroke(); ctx.restore();
}
// THE SALE (2026-12-04, src/sales.js): an item on sale today shows its list price struck through beside the sale price,
// a red "-50%" in its corner, and buys through 'sale:<key>' at that price on its tile, its sheet and the Featured row.
// It is the outermost price: a sale item is never Today's Deal, and a held ticket is kept (the sale is already half).
const SALE_COL = '#e8402e';
function withSale(item, st, key) {
  const P = st.day && !item.owned && item.btn && !item.btn.disabled ? salePriceOf(st.wallet, key, st.day) : null;
  if (!P) return item;
  return { ...item, btn: { id: 'sale:' + key, label: String(P.price), coin: true, ...(st.wallet.coins >= P.price ? GREEN : GREY) }, sub: { text: String(P.was), color: 'rgba(110,70,30,0.8)', strike: true }, ticket: { was: P.was, price: P.price, sale: true }, sale: P, deal: null };
}
function withDeal(item, st) {
  const D = dealOn(st, item.key);
  if (!D || item.ticket) return item; // a ticket in hand is the better price: the item shows that
  return { ...item, badge: OFF_TAG + ' today', badgeCol: '#e8402e', btn: { id: 'deal:buy', label: String(D.price), coin: true, ...(st.wallet.coins >= D.price ? GREEN : GREY) }, sub: { text: `Today's deal, was ${D.was}`, color: '#c0392b' }, deal: D };
}

function boosterItem(id, st) {
  const b = BOOSTERS[id];
  const owned = ownedCount(st.wallet, id);
  const ok = canAfford(st.wallet, id);
  const maxed = owned >= MAX_OWNED;
  const it = {
    key: id, name: b.name, line: b.line, owned: owned > 0, count: owned, bag: owned, bagAdd: 1,
    flash: flashOf(st, id),
    icon: (ctx, cx, cy, it, t, bounce) => drawBoosterIcon(ctx, id, cx, cy, it * 0.78 * bounce, t),
    btn: { id: 'buy:' + id, label: maxed ? 'Max' : String(b.price), disabled: maxed, coin: !maxed, ...(ok ? GREEN : GREY) },
    sub: { text: 'Owned ' + owned, color: owned > 0 ? C.good : 'rgba(138,98,56,0.75)' },
  };
  const S = withSale({ ...it, owned: false }, st, 'boost:' + id); // (a booster held is still for sale: more of it)
  return S === it || !S.sale ? it : { ...S, owned: it.owned };
}

function skinItem(id, st) {
  const k = SKINS[id];
  const w = st.wallet;
  const owns = ownsSkin(w, id);
  const equipped = equippedSkin(w) === id;
  let btn;
  if (equipped) btn = { id: 'skin:' + id, label: 'Equipped', disabled: true, keepFace: true, size: 14, kind: 'tertiary', icon: ICON.check };
  else if (owns) btn = { id: 'skin:' + id, label: 'Equip', size: 19, kind: 'secondary' };
  else {
    const ok = canAffordSkin(w, id);
    btn = { id: 'skin:' + id, label: String(k.price), coin: true, ...(ok ? GREEN : GREY) };
  }
  const P = skinPerk(id);
  return withSale(withDeal(withTicket({
    key: 'skin:' + id, name: k.name, line: k.line, perk: P, owned: owns, trying: !owns && st.trial && st.trial.skin === id, // perk: the power shows as its own chip and row (drawTile, main.js perkRow)
    flash: flashOf(st, 'skin:' + id),
    icon: (ctx, cx, cy, it, t, bounce) => drawSkinPreview(ctx, id, cx, cy + it * 0.02, it * 0.8 * bounce, t),
    btn, sub: null,
  }, st, k.price), st), st, 'skin:' + id);
}

function chargeItem(P, st) {
  const w = st.wallet, n = P.n || 1;
  const full = (w.charges || 0) + n > MAX_CHARGES, ok = !full && w.coins >= P.price;
  return {
    key: 'charge:' + P.id, name: P.name, short: n > 1 ? `${n} Charges` : P.name, line: P.line, owned: (w.charges || 0) > 0, bag: w.charges || 0, bagAdd: n,
    flash: flashOf(st, 'charge:' + P.id),
    icon: (ctx, cx, cy, it, t, bounce) => {
      if (n === 1) drawStrikeToken(ctx, 'freeze', cx, cy, it * 0.36 * bounce, t, true);
      else if (n === 3) for (const [dx, dy, id] of [[-0.2, 0.12, 'shock'], [0.2, 0.12, 'wind'], [0, -0.14, 'freeze']]) drawStrikeToken(ctx, id, cx + dx * it, cy + dy * it, it * 0.24 * bounce, t, true);
      else for (const [dx, dy, id] of [[-0.24, 0.18, 'bomb'], [0.24, 0.18, 'glue'], [-0.13, -0.14, 'thunder'], [0.15, -0.16, 'tornado'], [0, 0.06, 'freeze']]) drawStrikeToken(ctx, id, cx + dx * it, cy + dy * it, it * 0.2 * bounce, t, true);
    },
    btn: { id: 'charge:' + P.id, label: full ? 'Full' : String(P.price), disabled: full, coin: !full, ...(ok ? GREEN : GREY) },
    sub: { text: 'In bag ' + (w.charges || 0), color: (w.charges || 0) > 0 ? C.good : 'rgba(138,98,56,0.75)' },
  };
}

function coinItemCard(id, st) {
  const I = ITEMS[id], w = st.wallet, n = itemCount(w, id), ok = w.coins >= I.price;
  return {
    key: 'item:' + id, name: I.name, line: I.line, owned: n > 0, count: n, ...(id === 'goldhour' ? {} : { bag: n, bagAdd: 1 }),
    flash: flashOf(st, 'item:' + id),
    icon: (ctx, cx, cy, it, t, bounce) => drawItemArt(ctx, id, cx, cy, it * bounce, t),
    btn: { id: 'item:' + id, label: String(I.price), coin: true, ...(ok ? GREEN : GREY) },
    sub: { text: id === 'goldhour' ? (n ? `${n} win${n > 1 ? 's' : ''} left` : 'Not active') : 'Owned ' + n, color: n > 0 ? C.good : 'rgba(138,98,56,0.75)' },
  };
}

function chickItem(S, st) {
  const w = st.wallet, mine = ownsChick(w, S.id) || (!S.premium && st.reach >= S.unlock), price = CHICK_PRICES[S.id], ok = w.coins >= price;
  return withSale(withTicket({
    key: 'chick:' + S.id, name: S.name, owned: mine, stLine: S.up, // stLine: the stage's line (what it does; the long line with the downside is on its sheet) badge: mine || S.premium ? null : 'Lv ' + S.unlock, premium: !!S.premium,
    line: S.premium ? `${S.up} Downside: ${S.down}${mine ? '' : ' Premium: coins only.'}` : mine ? 'Yours: usable in every level with villains.' : `Free at level ${S.unlock}. Or unlock it now.`,
    flash: flashOf(st, 'chick:' + S.id),
    icon: (ctx, cx, cy, it, t, bounce) => {
      drawStrikeToken(ctx, S.id, cx, cy, it * 0.38 * bounce, t, mine);
      if (!mine) padlock(ctx, cx + it * 0.27, cy + it * 0.27, it * 0.13);
    },
    btn: mine ? OWNED('chick:' + S.id, 'Yours') : { id: 'chick:' + S.id, label: String(price), coin: true, ...(ok ? GREEN : GREY) },
    sub: mine ? null : { text: S.premium ? 'Premium chick' : 'Unlock now', color: S.premium ? '#b0700a' : C.ink2 },
  }, st, mine ? 0 : price), st, 'chick:' + S.id);
}

// ---- 2026-12-05 THE COOP HERO (mykee 13:57: "Make sure that the enjoying eggscape card is properly animated, like u can
// put all the eggs circling around those and moving around hens and a need to show the hens properly tooo"; 13:58:
// "make sure those animations are present in those shop as well"). ONE drawing for the "Enjoying Eggscape?" card and
// the shop's Featured pages of The Whole Coop and Unlock Everything, so they look and move the same. The pack's own
// hens stand APART on one soft ground line (never touching: each one whole and readable), alive with the game's own
// hen (drawHenAnim: breathing, a head bob, blinks at different moments), the middle one a little bigger; its eggs (or
// chicks, hero.chicks) circle them on a tilted ellipse, one turn in about 6 s: in front of the hens
// on the near half, behind them on the far half (drawn by depth), larger and brighter when near, a glint as each passes
// the front. The orbit runs at the hens' feet, so a near egg never covers a face. Entry (age: seconds since it opened):
// the hens hop in one after the other, then the eggs fly out into their orbit. Calm: the eggs placed still, hens still.
// (cx, cy): the centre of its box (w x h); key: the hens' animation state (one per place it is drawn).
export const COOP_HERO = { eggscape_collector: { hens: ['pirate', 'royal', 'santa'], eggs: ['galaxy', 'thunder', 'golden', 'lava', 'pearl', 'robot'], chicks: [] } };
export function coopHeroOf(sku) {
  if (COOP_HERO[sku]) return COOP_HERO[sku];
  const B = bundleParts(sku);
  if (!B) return null;
  const hens = pickOf(['pirate', 'royal', 'santa'], B.hens, 3), eggs = pickOf(PACK_EGGS, B.eggs, 6);
  return { hens, eggs, chicks: [] }; // (Unlock Everything: the Golden Hen with her golden egg circling her; its chicks keep their own row)
}
// o.poses (2026-12-10, mykee: "hens animating themselves in different poses"): each hen goes through her moods in turn
// (idle, a dance, proud, a happy cheer), each on her own beat, so the three are never doing the same thing at once
const POSES = ['idle', 'dance', 'proud', 'happy'];
export function drawCoopHero(ctx, hero, cx, cy, w, h, t, age, calm, key = 'coop', o = {}) {
  const n = hero.hens.length, mid = (n - 1) / 2;
  // the hens' height: three side by side across ~80% of the width with a clear gap, and not taller than the box allows
  // (a hen in an outfit is about her height wide, tail to beak; a clear gap of 0.12 of it between two, beak to tail)
  // The ring lies round their feet like a hoop on the floor seen from a little above: the far half passes behind their
  // bodies (under the heads), the near half in front of their feet. The whole group is centred in the box.
  const big = n > 1 ? 1.16 : 1, HW = 0.98, GAP = o.poses ? 0.3 : 0.26, UP = big * 1.1, DOWN = 0.62; // (2026-12-13 mykee 19:37: a clear gap between hens on every card too)
  const H = Math.min(n > 1 ? (w * 0.92) / (HW * (n - 1 + big) + (n - 1) * GAP) : w * 0.46, h / (UP + DOWN));
  // a box taller than the hens need (a tall phone): the ring opens up and its eggs grow, so the hero fills it (no dead band)
  const grow = clamp01((h - H * (UP + DOWN)) / (H * 1.1)) * 0.7, DN = DOWN + 0.45 * grow, feet = cy - h / 2 + (h - H * (UP + DN)) / 2 + UP * H;
  const spots = hero.hens.map((id, i) => { const k = i === Math.round(mid) && n > 1 ? big : 1; return { id, k, x: cx + (i - mid) * H * (HW * (1 + big) / 2 + GAP) * (n > 1 ? 1 : 0) }; });
  // the soft ground line they all stand on
  ctx.save(); ctx.translate(cx, feet); ctx.scale(1, 0.12);
  const gw = Math.max(w * 0.5, (spots.length > 1 ? spots[spots.length - 1].x - spots[0].x : 0) + H * 1.2);
  const gg = ctx.createRadialGradient(0, 0, 0, 0, 0, gw * 0.6); gg.addColorStop(0, 'rgba(255,240,200,0.5)'); gg.addColorStop(0.7, 'rgba(255,230,170,0.18)'); gg.addColorStop(1, 'rgba(255,230,170,0)');
  ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(0, 0, gw * 0.6, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  if (o.under) o.under(feet, H); // (2026-12-14: what stands behind them all, the pack's coin pyramid)
  // the orbit: wide enough to pass outside the outer hens
  const orb = [...hero.eggs.map((id) => ({ kind: 'egg', id })), ...(hero.chicks || []).map((id) => ({ kind: 'chick', id }))], m = orb.length;
  const ext = spots.length ? Math.max(...spots.map((p) => Math.abs(p.x - cx) + H * p.k * 0.5)) : H * 0.5;
  const eggH = H * 0.44 * (1 + grow * 0.6), rx = Math.min(w * 0.5 - eggH * 0.4, Math.max(ext + eggH * 0.3, (m * eggH * 1.1) / Math.PI)), // (wide enough that many never bunch up)
    ry = H * 0.42 * (1 + grow), oy = feet - H * 0.05, tilt = -0.06;
  const spin = calm ? 0.35 : t * (Math.PI * 2 / 6);
  const eggs = orb.map((o, i) => {
    const a = spin + (i / m) * Math.PI * 2, z = Math.sin(a); // z: -1 far (behind), 1 near (in front)
    const fly = calm ? 1 : clamp01((age - 0.95 - i * 0.07) / 0.5), fk = 1 - Math.pow(1 - fly, 3);
    const ex = rx * Math.cos(a), ey = ry * z, x = cx + (ex * Math.cos(tilt) - ey * Math.sin(tilt)) * fk, y = oy - H * 0.35 * (1 - fk) + (ex * Math.sin(tilt) + ey * Math.cos(tilt)) * fk;
    return { ...o, z, x, y, fly, sz: eggH * (0.78 + 0.22 * (z + 1) / 2) * (0.4 + 0.6 * fk) };
  });
  const drawEgg = (e) => {
    if (e.fly <= 0) return;
    ctx.save(); ctx.globalAlpha *= Math.min(1, e.fly * 3) * (0.62 + 0.38 * (e.z + 1) / 2);
    ctx.fillStyle = 'rgba(40,20,0,0.22)'; ctx.beginPath(); ctx.ellipse(e.x, e.y + e.sz * 0.52, e.sz * 0.3, e.sz * 0.06, 0, 0, Math.PI * 2); ctx.fill();
    if (e.kind === 'egg') drawSkinPreview(ctx, e.id, e.x, e.y, e.sz, t); else drawStrikeToken(ctx, e.id, e.x, e.y, e.sz * 0.42, t, true);
    ctx.restore();
    if (!calm && e.z > 0.8 && e.fly >= 1) sparkle(ctx, e.x + e.sz * 0.22, e.y - e.sz * 0.32, e.sz * 0.2, Math.sin(((e.z - 0.8) / 0.2) * Math.PI));
  };
  const behind = eggs.filter((e) => e.z < 0).sort((a, b) => a.z - b.z), front = eggs.filter((e) => e.z >= 0).sort((a, b) => a.z - b.z);
  behind.forEach(drawEgg);
  const was = skinId();
  try {
    spots.forEach((p, i) => {
      // she hops in: up from below the ground line and down onto it, one after the other (the middle one last, the star)
      const order = n === 3 ? [0, 2, 1][i] : i, el = calm ? 9 : age - 0.2 - order * 0.2;
      if (el <= 0) return;
      const q = clamp01(el / 0.42), hop = calm ? 0 : Math.sin(q * Math.PI) * H * 0.32, sq = q >= 1 ? 0 : 1 - q, hh = H * p.k;
      ctx.save(); ctx.globalAlpha *= clamp01(el / 0.12);
      ctx.fillStyle = 'rgba(40,20,0,0.24)'; ctx.beginPath(); ctx.ellipse(p.x, feet, hh * 0.32 * (1 - 0.3 * hop / H), hh * 0.05, 0, 0, Math.PI * 2); ctx.fill();
      ctx.translate(p.x, feet); ctx.scale(1 + 0.08 * sq * (q > 0.85 ? 1 : 0), 1); ctx.translate(-p.x, -feet);
      setHenSkin(p.id);
      const beat = o.poses && !calm ? Math.floor((t + i * 1.4) / 3.1) : 0, mood = o.poses && !calm ? POSES[(beat + i) % POSES.length] : 'idle';
      drawHenAnim(ctx, mood, p.x, feet - hop - hh * 0.5, hh, t, { key: key + i, face: n === 1 ? 1 : p.x < cx - 1 ? 1 : p.x > cx + 1 ? -1 : 1, phase: i * 1.7 + 0.4, calm, shadow: 0, n: beat });
      ctx.restore();
    });
  } finally { setHenSkin(was); }
  front.forEach(drawEgg);
  return { x: cx - Math.max(rx + eggH * 0.45, ext), y: feet - Math.max(...spots.map((p) => H * p.k), 0) - H * 0.12, w: 2 * Math.max(rx + eggH * 0.45, ext), h: Math.max(...spots.map((p) => H * p.k), 0) + H * 0.12 + Math.max(ry + eggH * 0.6, H * 0.06) };
}
// the hen in a skin, standing, for the shop card (the global skin is put back right after)
export function drawHenSkinPreview(ctx, id, cx, cy, h, t) {
  const was = skinId();
  setHenSkin(id);
  try { drawHenPose(ctx, henPose({}), cx, cy, h, { face: 1, tt: t, shadow: false, calm: true }); } finally { setHenSkin(was); }
}

function henItem(id, st) {
  const k = HEN_SKINS[id], w = st.wallet;
  const owns = ownsHenSkin(w, id), equipped = (w.henSkin || 'classic') === id;
  let btn;
  if (equipped) btn = { id: 'hen:' + id, label: 'Equipped', disabled: true, keepFace: true, size: 14, kind: 'tertiary', icon: ICON.check };
  else if (owns) btn = { id: 'hen:' + id, label: 'Equip', size: 19, kind: 'secondary' };
  else if (k.premium) btn = { id: 'tile:iap:' + PREMIUM, label: 'Unlock all', size: 16, kind: 'gold' }; // what Unlock Everything holds first
  else { const ok = w.coins >= k.price; btn = { id: 'hen:' + id, label: String(k.price), coin: true, ...(ok ? GREEN : GREY) }; }
  return withSale(withDeal(withTicket({
    key: 'hen:' + id, name: k.name, line: k.line, owned: owns, trying: !owns && st.trial && st.trial.hen === id,
    flash: flashOf(st, 'hen:' + id),
    icon: (ctx, cx, cy, it, t, bounce) => drawHenSkinPreview(ctx, id, cx, cy + it * 0.04, it * 0.84 * bounce, t),
    btn, sub: null,
  }, st, k.premium ? 0 : k.price), st), st, 'hen:' + id);
}

const PREMIUM = 'eggscape_premium';
// a real-money product as a card: the localized price (or the USD hint) on the button, "Owned" once a one-time one is bought
function iapItem(sku, st, o = {}) {
  const P = IAP[sku], can = iapAvailable(st.wallet, sku), id = (o.pre || 'iap:') + sku;
  return {
    key: (o.pre || 'iap:') + sku, name: o.name || P.name, line: o.line || P.line, owned: !can, big: !!o.big, tag: o.tag, tall: sku === PREMIUM,
    flash: flashOf(st, 'iap:' + sku),
    icon: (ctx, cx, cy, it, t, bounce) => drawIapArt(ctx, sku, cx, cy, it * bounce, t, st.wallet),
    btn: can ? { id, label: st.price(sku), kind: sku === PREMIUM || o.big ? 'gold' : 'primary', size: o.big ? 19 : 17 } : OWNED(id),
    sub: can && P.type === 'once' ? { text: 'One time', color: C.ink2 } : null,
  };
}

function bankItem(st) {
  const b = st.wallet.bank || 0, open = b >= BANK_OPEN;
  return {
    key: 'bank', name: 'Golden Egg Bank', owned: open, flash: flashOf(st, 'iap:egg_bank'),
    line: open ? `${fmtNum(b)} coins inside!` : 'Wins fill it up.',
    bar: { p: Math.min(1, b / BANK_CAP), mark: BANK_OPEN / BANK_CAP },
    icon: (ctx, cx, cy, it, t, bounce) => drawGlassEgg(ctx, cx, cy, it * 0.8 * bounce, b / BANK_CAP, t),
    btn: open ? { id: 'iap:egg_bank', label: 'Crack it open', kind: 'gold', size: 15 } : { id: 'bank:wait', label: 'Filling', kind: 'off', disabled: true, size: 15 },
    sub: { text: open ? st.price('egg_bank') : `Opens at ${BANK_OPEN}`, color: C.ink2 },
  };
}

// ---- product art (drawn in a square well of size `it` centred at cx, cy)

// a heap of coins: n = 1..6 grows the pile
function coinPile(ctx, cx, cy, it, n, t) {
  const r = it * (n > 4 ? 0.13 : 0.15), rows = n <= 1 ? [1] : n === 2 ? [2, 1] : n === 3 ? [3, 2] : n === 4 ? [3, 2, 1] : n === 5 ? [4, 3, 2] : [4, 3, 2, 1];
  const H = rows.length * r * 1.25;
  rows.forEach((k, j) => { for (let i = 0; i < k; i++) drawCoin(ctx, cx + (i - (k - 1) / 2) * r * 1.6, cy + H / 2 - r - j * r * 1.25, r, t + i * 0.7 + j); });
  if (n >= 5) sparkle(ctx, cx + it * 0.28, cy - it * 0.26, it * 0.07, 0.6 + 0.4 * Math.sin(t * 3));
}

function padlock(ctx, x, y, r) {
  ctx.save();
  ctx.lineWidth = r * 0.32; ctx.strokeStyle = '#5a5f66';
  ctx.beginPath(); ctx.arc(x, y - r * 0.35, r * 0.48, Math.PI, 0); ctx.stroke();
  ctx.fillStyle = '#e0a526'; ctx.strokeStyle = '#6b3d04'; ctx.lineWidth = r * 0.14;
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - r * 0.75, y - r * 0.4, r * 1.5, r * 1.2, r * 0.25) : ctx.rect(x - r * 0.75, y - r * 0.4, r * 1.5, r * 1.2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#6b3d04'; ctx.beginPath(); ctx.arc(x, y + r * 0.12, r * 0.18, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// The Golden Egg Bank: a glass egg filling with gold. fill 0..1. Also the small meter on the home screen.
export function drawGlassEgg(ctx, cx, cy, h, fill, t = 0) {
  const w = h * 0.78;
  ctx.save();
  ctx.translate(cx, cy);
  eggPath(ctx, w, h);
  ctx.fillStyle = 'rgba(220,240,255,0.35)';
  ctx.fill();
  ctx.save();
  eggPath(ctx, w, h);
  ctx.clip();
  const f = Math.max(0, Math.min(1, fill)), top = h / 2 - h * (0.06 + 0.9 * f);
  if (f > 0) {
    const g = ctx.createLinearGradient(0, top, 0, h / 2);
    g.addColorStop(0, '#ffe680'); g.addColorStop(1, '#d98a06');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(-w, h);
    for (let i = 0; i <= 10; i++) ctx.lineTo(-w / 2 + (i / 10) * w, top + Math.sin(i * 1.7 + t * 2) * h * 0.012);
    ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,250,200,0.8)'; // coin glints in the gold
    for (const [x, y] of [[-0.18, 0.36], [0.14, 0.3], [0, 0.42], [0.2, 0.42], [-0.1, 0.2]]) if (y * h > top + h * 0.04) { ctx.beginPath(); ctx.ellipse(x * w, y * h, w * 0.07, h * 0.025, 0, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.restore();
  eggPath(ctx, w, h);
  ctx.lineWidth = Math.max(1.2, h * 0.05); ctx.strokeStyle = 'rgba(40,70,110,0.85)'; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = Math.max(1, h * 0.045); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(-w * 0.04, -h * 0.02, w * 0.32, Math.PI * 1.08, Math.PI * 1.42); ctx.stroke();
  ctx.restore();
  if (f >= BANK_OPEN / BANK_CAP) sparkle(ctx, cx + w * 0.42, cy - h * 0.34, h * 0.13, 0.6 + 0.4 * Math.sin(t * 4));
}

// a ticket stub (Ally / Skip) with a little symbol, an hourglass of gold (Golden Hour)
export function drawItemArt(ctx, id, cx, cy, it, t) {
  if (id === 'mirror') { drawMirrorShield(ctx, cx, cy, it * 0.78, { t, glow: 0.5 }); return; } // 2026-12-13 the game's own Mirror and laser orb
  if (id === 'laser') { drawOrb(ctx, 'laser', cx, cy, it * 0.32, t, true); return; }
  ctx.save();
  if (id === 'goldhour') {
    drawCoin(ctx, cx + it * 0.2, cy + it * 0.18, it * 0.16, t);
    ctx.translate(cx - it * 0.05, cy - it * 0.02);
    const h = it * 0.32, w = it * 0.22;
    ctx.fillStyle = '#8a5a2b'; ctx.fillRect(-w * 0.75, -h - it * 0.04, w * 1.5, it * 0.06); ctx.fillRect(-w * 0.75, h - it * 0.02, w * 1.5, it * 0.06);
    ctx.beginPath(); ctx.moveTo(-w / 2, -h); ctx.lineTo(w / 2, -h); ctx.lineTo(w * 0.08, 0); ctx.lineTo(w / 2, h); ctx.lineTo(-w / 2, h); ctx.lineTo(-w * 0.08, 0); ctx.closePath();
    ctx.fillStyle = 'rgba(220,240,255,0.7)'; ctx.fill(); ctx.lineWidth = it * 0.025; ctx.strokeStyle = '#3c5a80'; ctx.stroke();
    ctx.fillStyle = '#ffc83a';
    ctx.beginPath(); ctx.moveTo(-w * 0.3, -h * 0.55); ctx.lineTo(w * 0.3, -h * 0.55); ctx.lineTo(0, -h * 0.05); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-w * 0.45, h * 0.95); ctx.lineTo(w * 0.45, h * 0.95); ctx.lineTo(0, h * 0.4); ctx.closePath(); ctx.fill();
    ctx.restore();
    sparkle(ctx, cx - it * 0.3, cy - it * 0.28, it * 0.07, 0.6 + 0.4 * Math.sin(t * 3));
    return;
  }
  ctx.translate(cx, cy); ctx.rotate(-0.18);
  const w = it * 0.66, h = it * 0.4, n = 0.07 * it;
  ctx.beginPath();
  ctx.moveTo(-w / 2, -h / 2); ctx.lineTo(w / 2, -h / 2); ctx.lineTo(w / 2, -n); ctx.arc(w / 2, 0, n, -Math.PI / 2, Math.PI / 2, true);
  ctx.lineTo(w / 2, h / 2); ctx.lineTo(-w / 2, h / 2); ctx.lineTo(-w / 2, n); ctx.arc(-w / 2, 0, n, Math.PI / 2, -Math.PI / 2, true); ctx.closePath();
  const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  if (id === 'ally') { g.addColorStop(0, '#ff8a6a'); g.addColorStop(1, '#d8452f'); } else { g.addColorStop(0, '#8ad0ff'); g.addColorStop(1, '#3a80ea'); }
  ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = it * 0.03; ctx.strokeStyle = 'rgba(40,20,10,0.7)'; ctx.stroke();
  ctx.setLineDash([it * 0.03, it * 0.03]); ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = it * 0.015;
  ctx.beginPath(); ctx.moveTo(-w * 0.18, -h / 2 + it * 0.03); ctx.lineTo(-w * 0.18, h / 2 - it * 0.03); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#fff';
  if (id === 'ally') { // 2026-12-13 (mykee 19:37 "users does not know what exactly is an ally ticket"): Papa Rooster's own head on the stub, the friend it calls
    const hx = w * 0.17, hy = it * 0.01, r = it * 0.105;
    ctx.lineJoin = 'round'; ctx.lineWidth = it * 0.018; ctx.strokeStyle = '#4a2a12';
    ctx.fillStyle = '#e8402e';
    for (const [dx, dy, q] of [[-0.55, -0.85, 0.42], [0, -1.08, 0.5], [0.55, -0.85, 0.42]]) { ctx.beginPath(); ctx.arc(hx + dx * r, hy + dy * r, q * r, 0, 7); ctx.fill(); ctx.stroke(); }
    ctx.beginPath(); ctx.ellipse(hx + 0.5 * r, hy + 0.9 * r, 0.28 * r, 0.4 * r, 0, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f59a1c'; ctx.beginPath(); ctx.moveTo(hx + 0.7 * r, hy - 0.25 * r); ctx.lineTo(hx + 1.55 * r, hy + 0.1 * r); ctx.lineTo(hx + 0.7 * r, hy + 0.45 * r); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fffaf0'; ctx.beginPath(); ctx.arc(hx, hy, r, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#2a1608'; ctx.beginPath(); ctx.arc(hx + 0.3 * r, hy - 0.18 * r, 0.2 * r, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(hx + 0.36 * r, hy - 0.26 * r, 0.07 * r, 0, 7); ctx.fill();
  } else { // skip arrows
    for (const o of [0, 0.13]) { ctx.beginPath(); ctx.moveTo(w * (0.04 + o), -it * 0.08); ctx.lineTo(w * (0.17 + o), 0); ctx.lineTo(w * (0.04 + o), it * 0.08); ctx.closePath(); ctx.fill(); }
  }
  ctx.restore();
}

function drawIapArt(ctx, sku, cx, cy, it, t, wallet) {
  const P = IAP[sku];
  if (COIN_PACKS.includes(sku)) return coinPile(ctx, cx, cy, it, COIN_PACKS.indexOf(sku) + 2, t);
  if (sku === 'egg_bank') return drawGlassEgg(ctx, cx, cy, it * 0.8, ((wallet && wallet.bank) || 0) / BANK_CAP, t);
  if (sku === PREMIUM) { // the Golden Hen, her golden egg, and the power chicks at her feet
    drawStrikeToken(ctx, 'thunder', cx - it * 0.33, cy + it * 0.22, it * 0.13, t, true);
    drawHenSkinPreview(ctx, 'golden', cx - it * 0.02, cy + it * 0.02, it * 0.8, t);
    drawSkinPreview(ctx, 'golden', cx + it * 0.3, cy + it * 0.24, it * 0.3, t);
    sparkle(ctx, cx + it * 0.3, cy - it * 0.3, it * 0.08, 0.6 + 0.4 * Math.sin(t * 3));
    return;
  }
  if (sku === 'eggscape_collector') { // the whole coop: three hens in their best outfits, apart, and a row of eggs under them (2026-12-13: nothing stacked)
    drawHenSkinPreview(ctx, 'pirate', cx - it * 0.41, cy - it * 0.08, it * 0.34, t);
    drawHenSkinPreview(ctx, 'santa', cx + it * 0.41, cy - it * 0.08, it * 0.34, t + 1);
    drawHenSkinPreview(ctx, 'royal', cx, cy - it * 0.11, it * 0.4, t + 2);
    ['galaxy', 'golden', 'lava', 'pearl'].forEach((e, i) => drawSkinPreview(ctx, e, cx + (i - 1.5) * it * 0.2, cy + it * 0.3, it * 0.18, t));
    sparkle(ctx, cx + it * 0.36, cy - it * 0.32, it * 0.07, 0.6 + 0.4 * Math.sin(t * 3));
    return;
  }
  if (sku === 'starter_nest') { drawHenSkinPreview(ctx, P.hen, cx - it * 0.08, cy + it * 0.02, it * 0.74, t); coinPile(ctx, cx + it * 0.26, cy + it * 0.24, it * 0.6, 3, t); return; }
  // the Booster Kit: two power chicks side by side on top, its coins and an Ally Ticket apart underneath (2026-12-13 mykee
  // 19:37: nothing in a bundle stands on anything else)
  for (const [id, dx] of [['freeze', -0.25], ['thunder', 0.25]]) drawStrikeToken(ctx, id, cx + dx * it, cy - it * 0.15, it * 0.19, t, true);
  coinPile(ctx, cx - it * 0.25, cy + it * 0.28, it * 0.66, 3, t);
  drawItemArt(ctx, 'ally', cx + it * 0.26, cy + it * 0.27, it * 0.56, t);
}

// ---------------------------------------------------------------- shop 2.0 (2026-11-20): bundles as pictures
// mykee: "less text, show don't tell", "sell bundles, not single items", "the user must not feel bad in the shop".
// A bundle card is its art, a strip of what is inside (icons with count badges, all counted from economy.js
// bundleParts), a value badge computed from the price tables (bundleTimes: never typed in, never a fake "was" price)
// and one price button. The art opens the detail sheet with the whole list in words.

// a bundle's content strip: [{ art, n, word }] (n: the count badge, '' for none; word: one short word under it, 0.8.9:
// "nobody can tell what x17 or a crossed circle is")
function partsOf(sku) {
  const B = bundleParts(sku);
  if (!B) return [];
  const out = [], hens = B.hens.length > 2 ? [{ art: 'hens', n: 'x' + B.hens.length, word: 'outfits' }] : B.hens.map((h) => ({ art: 'hen:' + h, n: '', word: 'outfit' }));
  const eggs = B.eggs.length > 1 ? [{ art: 'eggs', n: 'x' + B.eggs.length, word: 'eggs' }] : B.eggs.map((e) => ({ art: 'egg:' + e, n: '', word: 'egg' }));
  const chicks = B.chicks.length ? [{ art: B.chicks.length > CHICK_IDS.length ? 'chicks9' : 'chicks', n: 'x' + B.chicks.length, word: 'chicks' }] : [];
  const perks = B.premium ? [{ art: 'bonus', n: '', word: 'every bonus' }, { art: 'levels', n: '', word: 'all levels' }] : []; // 0.8.17 (mykee): no word about videos on what is paid for
  const coins = B.coins ? [{ art: 'coins', n: fmtNum(B.coins), word: 'coins' }] : [];
  if (B.hens.length > 2) out.push(...hens, ...eggs, ...chicks, ...coins, ...perks); // the coop: the wardrobe first
  else if (B.premium) out.push(...perks, ...chicks, ...hens, ...eggs, ...coins);
  else out.push(...coins, ...hens, ...eggs, ...chicks);
  if (B.charges) out.push({ art: 'charge', n: 'x' + B.charges, word: 'charges' });
  if (B.boosts) out.push({ art: 'boosts', n: 'x' + B.boosts, word: 'boosts' });
  if (B.ally) out.push({ art: 'ally', n: 'x' + B.ally, word: 'helpers' }); // (an Ally Ticket calls a helper: the word says what it does)
  if (B.mirror || B.laser) out.push({ art: 'beamtools', n: 'x' + Math.max(B.mirror, B.laser), word: 'tools' }); // 2026-12-13 Mirror + laser in one cell (the strip keeps its width)
  if (B.daily) out.push({ art: 'daily', n: '', word: 'daily' });
  return out;
}

// one content icon, centred in a cell of size c
export function drawPart(ctx, art, cx, cy, c, t) {
  if (art.startsWith('boost:')) return drawBoosterIcon(ctx, art.slice(6), cx, cy, c * 0.82, t);
  if (art.startsWith('chick:')) return drawStrikeToken(ctx, art.slice(6), cx, cy, c * 0.34, t, true);
  if (art === 'coins') return coinPile(ctx, cx, cy, c * 0.95, 3, t);
  if (art === 'charge') return drawStrikeToken(ctx, 'freeze', cx, cy, c * 0.34, t, true);
  if (art === 'mirror') return drawMirrorShield(ctx, cx, cy, c * 0.82, { t, glow: 0.5 }); // 2026-12-13 Lucky Spin prizes
  if (art === 'laser') return drawOrb(ctx, 'laser', cx, cy, c * 0.34, t, true);
  if (art === 'beamtools') { drawOrb(ctx, 'laser', cx + c * 0.2, cy + c * 0.12, c * 0.22, t, true); drawMirrorShield(ctx, cx - c * 0.12, cy - c * 0.04, c * 0.7, { t, glow: 0.4 }); return; }
  if (art === 'ally') return drawItemArt(ctx, 'ally', cx, cy, c * 1.05, t);
  if (art === 'boosts') { drawBoosterIcon(ctx, 'stone', cx - c * 0.2, cy + c * 0.08, c * 0.5, t); drawBoosterIcon(ctx, 'time', cx + c * 0.2, cy + c * 0.1, c * 0.5, t); drawBoosterIcon(ctx, 'golden', cx, cy - c * 0.1, c * 0.52, t); return; }
  if (art === 'chicks' || art === 'chicks9') {
    const ids = art === 'chicks' ? ['bomb', 'thunder', 'freeze'] : ['tock', 'bubble', 'phoenix'];
    drawStrikeToken(ctx, ids[0], cx - c * 0.2, cy + c * 0.1, c * 0.2, t, true); drawStrikeToken(ctx, ids[1], cx + c * 0.2, cy + c * 0.1, c * 0.2, t, true); drawStrikeToken(ctx, ids[2], cx, cy - c * 0.12, c * 0.22, t, true);
    return;
  }
  if (art.startsWith('hen:')) return drawHenSkinPreview(ctx, art.slice(4), cx, cy + c * 0.03, c * 0.9, t);
  if (art === 'hens') { drawHenSkinPreview(ctx, 'pirate', cx - c * 0.2, cy + c * 0.02, c * 0.66, t); drawHenSkinPreview(ctx, 'royal', cx + c * 0.12, cy + c * 0.04, c * 0.72, t + 1); return; }
  if (art.startsWith('egg:')) return drawSkinPreview(ctx, art.slice(4), cx, cy, c * 0.72, t);
  if (art === 'eggs') { drawSkinPreview(ctx, 'galaxy', cx - c * 0.18, cy + c * 0.04, c * 0.54, t); drawSkinPreview(ctx, 'lava', cx + c * 0.18, cy + c * 0.04, c * 0.54, t); drawSkinPreview(ctx, 'golden', cx, cy - c * 0.06, c * 0.6, t); return; }
  if (art === 'bonus') { // 0.8.17 every bonus, instantly: a gift box with a lightning bolt on it
    const w = c * 0.6, h = c * 0.46, x = cx - w / 2, y = cy - h / 2 + c * 0.08;
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineWidth = c * 0.035; ctx.strokeStyle = '#6a1a10';
    ctx.fillStyle = '#e8402e'; ctx.beginPath(); ctx.rect(x, y, w, h); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ff6a50'; ctx.beginPath(); ctx.rect(x - c * 0.04, y - c * 0.12, w + c * 0.08, c * 0.14); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffd23f'; ctx.fillRect(cx - c * 0.05, y - c * 0.12, c * 0.1, h + c * 0.12);
    for (const d of [-1, 1]) { ctx.beginPath(); ctx.ellipse(cx + d * c * 0.11, y - c * 0.17, c * 0.11, c * 0.065, d * 0.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = '#fff6b0'; ctx.strokeStyle = '#8a5200'; ctx.lineWidth = c * 0.03; ctx.beginPath(); // the bolt, in front
    const bx = cx + c * 0.2, by = cy + c * 0.06;
    ctx.moveTo(bx + c * 0.06, by - c * 0.24); ctx.lineTo(bx - c * 0.1, by + c * 0.03); ctx.lineTo(bx, by + c * 0.03); ctx.lineTo(bx - c * 0.06, by + c * 0.26); ctx.lineTo(bx + c * 0.12, by - c * 0.04); ctx.lineTo(bx + c * 0.02, by - c * 0.04); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    return;
  }
  if (art === 'novideo') { // a video tile struck through: the bonuses come without one
    const w = c * 0.62, h = w * 0.72;
    drawAdBadge(ctx, cx - w / 2, cy, w, h);
    ctx.save(); ctx.strokeStyle = '#e8402e'; ctx.lineWidth = c * 0.075; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(cx, cy, c * 0.4, 0, Math.PI * 2); ctx.moveTo(cx - c * 0.28, cy - c * 0.28); ctx.lineTo(cx + c * 0.28, cy + c * 0.28); ctx.stroke(); ctx.restore();
    return;
  }
  if (art === 'levels') { // an open padlock: every level open
    ctx.save(); ctx.translate(cx, cy + c * 0.08);
    ctx.lineWidth = c * 0.09; ctx.strokeStyle = '#6a727a'; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(c * 0.14, -c * 0.2, c * 0.15, Math.PI, 0); ctx.lineTo(c * 0.29, -c * 0.08); ctx.stroke();
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-c * 0.3, -c * 0.14, c * 0.46, c * 0.38, c * 0.07) : ctx.rect(-c * 0.3, -c * 0.14, c * 0.46, c * 0.38);
    ctx.fillStyle = '#ffc83a'; ctx.fill(); ctx.lineWidth = c * 0.045; ctx.strokeStyle = '#8a5200'; ctx.stroke();
    ctx.fillStyle = '#8a5200'; ctx.beginPath(); ctx.arc(-c * 0.07, c * 0.03, c * 0.05, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return;
  }
  if (art === 'daily') { // a calendar page with a Chick Charge: one free every day
    ctx.save();
    const w = c * 0.62, h = c * 0.6, x = cx - w / 2 - c * 0.08, y = cy - h / 2 - c * 0.04;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, c * 0.08) : ctx.rect(x, y, w, h); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.lineWidth = c * 0.04; ctx.strokeStyle = '#7a5630'; ctx.stroke();
    ctx.fillStyle = '#e8402e'; ctx.fillRect(x + c * 0.02, y + c * 0.02, w - c * 0.04, h * 0.26);
    ctx.fillStyle = '#c9b89a'; for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) ctx.fillRect(x + w * (0.16 + i * 0.26), y + h * (0.44 + j * 0.24), w * 0.14, h * 0.12);
    ctx.restore();
    drawStrikeToken(ctx, 'freeze', cx + c * 0.2, cy + c * 0.18, c * 0.2, t, true);
  }
}

// a count badge under an icon: dark pill, white numerals, centred on (cx, y)
function countBadge(ui, ctx, str, cx, y, s, tag, group, maxW = 99 * s) {
  const sz = 11.5 * s, w = Math.min(maxW, Math.max(sz * 1.6, ui.measure(str, sz) + 9 * s)), h = sz * 1.4;
  ui.roundRect(cx - w / 2, y - h / 2, w, h, h / 2); ctx.fillStyle = '#5b3413'; ctx.fill();
  ctx.lineWidth = 1.2 * s; ctx.strokeStyle = 'rgba(255,236,200,0.85)'; ctx.stroke();
  ui.text(str, cx, y + 0.5 * s, { size: sz, align: 'center', color: '#fff', maxW: w - 6 * s, tag, group }); // a narrow cell shrinks the numerals, never lets them touch the next badge
}

// the strip of what a bundle holds: one or two rows of icon cells, each with its count. Returns the height used.
function stripLayout(n, w, maxH, s) {
  const g = 5 * s, badge = 24 * s; // the count badge and the word under each cell
  for (const rows of [1, 2]) {
    const per = Math.ceil(n / rows), c = Math.min(46 * s, (w - (per - 1) * g) / per, (maxH - rows * badge - (rows - 1) * g) / rows);
    if (c >= 30 * s || rows === 2) return { rows, per, c, g, badge, h: rows * (c + badge) + (rows - 1) * g };
  }
}
function drawStrip(ui, ctx, parts, x, y, w, maxH, s, t, key) {
  const L = stripLayout(parts.length, w, maxH, s), tag = 'store:strip:' + key;
  ui.record({ x, y, w, h: L.h }, tag);
  parts.forEach((P, i) => {
    const r = Math.floor(i / L.per), inRow = Math.min(L.per, parts.length - r * L.per), k = i - r * L.per;
    const x0 = x + (w - (inRow * L.c + (inRow - 1) * L.g)) / 2 + k * (L.c + L.g), y0 = y + r * (L.c + L.badge + L.g);
    ui.roundRect(x0, y0, L.c, L.c, 10 * s); ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fill();
    ctx.lineWidth = 1.2 * s; ctx.strokeStyle = 'rgba(122,80,40,0.28)'; ctx.stroke();
    drawPart(ctx, P.art, x0 + L.c / 2, y0 + L.c / 2 - (P.n ? 2 * s : 0), L.c * 0.86, t);
    if (P.n) countBadge(ui, ctx, P.n, x0 + L.c / 2, y0 + L.c + 1 * s, s, `${tag}:${i}`, tag, L.c + L.g - 2 * s);
    if (P.word) { // a narrow cell (seven at 360 px) puts "no videos" on two short lines rather than "no vide..."
      const mw = L.c + L.g - 1 * s, two = ui.measure(P.word, 11 * s) > mw && P.word.includes(' '), WL = two ? P.word.split(' ') : [P.word];
      WL.forEach((ln, q) => ui.text(ln, x0 + L.c / 2, y0 + L.c + (two ? 13.5 + q * 9.5 : 15.5) * s, { size: (two ? 9.5 : 11) * s, align: 'center', color: C.ink2, maxW: mw, tag: `${tag}:w${i}:${q}`, group: tag }));
    }
  });
  return L.h;
}

// the value badge: a gold starburst with the computed "6x" over "value"
export function valueBadge(ui, ctx, times, cx, cy, r, s, t, tag, group) {
  if (!(times >= 2)) return;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(ui.calm ? 0 : Math.sin(t * 1.3) * 0.05);
  ctx.beginPath();
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, rr = i % 2 ? r * 0.84 : r; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  ctx.closePath(); ctx.fillStyle = '#e8402e'; ctx.fill(); ctx.lineWidth = 2 * s; ctx.strokeStyle = '#7a1a0a'; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2); ctx.lineWidth = 1.2 * s; ctx.strokeStyle = 'rgba(255,230,200,0.6)'; ctx.stroke();
  ctx.restore();
  ui.text(times + 'x', cx, cy - r * 0.14, { size: r * 0.66, align: 'center', color: '#fff', stroke: '#7a1a0a', strokeW: 3 * s, maxW: r * 1.5, tag, group });
  ui.text('value', cx, cy + r * 0.4, { size: r * 0.34, align: 'center', color: '#ffe9b0', maxW: r * 1.4, tag: tag + ':l', group });
}

// a tall card's art across its banner (bw x bh): the bundle's cast spread out over the width
function drawBanner(ctx, sku, cx, cy, bw, bh, t, wallet, k = 1) {
  const sp = Math.min(bw * 0.2, bh * 0.66), H = bh * 0.86 * k;
  if (sku === PREMIUM) { // the Golden Hen with her golden egg, the power chicks at her feet
    drawStrikeToken(ctx, 'thunder', cx - sp * 1.25, cy + bh * 0.2, bh * 0.12 * k, t, true);
    drawStrikeToken(ctx, 'freeze', cx - sp * 0.85, cy + bh * 0.28, bh * 0.12 * k, t + 1, true);
    drawStrikeToken(ctx, 'bomb', cx + sp * 1.3, cy + bh * 0.26, bh * 0.12 * k, t + 2, true);
    drawHenSkinPreview(ctx, 'golden', cx - sp * 0.1, cy + bh * 0.03, H, t);
    drawSkinPreview(ctx, 'golden', cx + sp * 0.62, cy + bh * 0.2, bh * 0.38 * k, t);
    sparkle(ctx, cx + sp * 0.9, cy - bh * 0.3, bh * 0.07, 0.6 + 0.4 * Math.sin(t * 3));
    sparkle(ctx, cx - sp * 0.95, cy - bh * 0.2, bh * 0.05, 0.6 + 0.4 * Math.sin(t * 3 + 2));
    return;
  }
  if (sku === 'eggscape_collector') { // three hens in their best outfits, a row of eggs in front
    const hx = cx - bw * 0.04; // a little left: the value badge has the top right corner
    for (const [id, dx, sc] of [['pirate', -1.05, 0.76], ['santa', 1.05, 0.76], ['royal', 0, 0.9]]) drawHenSkinPreview(ctx, id, hx + dx * sp, cy - bh * 0.04 + (1 - sc) * bh * 0.3, H * sc, t + dx);
    ['galaxy', 'thunder', 'golden', 'lava', 'pearl', 'robot'].forEach((e, i) => drawSkinPreview(ctx, e, cx + (i - 2.5) * Math.min(bh * 0.24, bw * 0.12), cy + bh * 0.33, bh * 0.24 * k, t));
    return;
  }
  drawIapArt(ctx, sku, cx, cy + bh * 0.02, Math.min(bh * 1.1, bw * 0.62) * k, t, wallet);
}

// ---- the bundle sheet (0.8.9, mykee: "if the user clicks on any bundle they should be able to see what they are
// getting"): G.detail 'iap:<sku>'. What is inside as rows [{ art, text, grid? }] (grid: [{ art, name }], the outfits /
// eggs / chicks one by one), counted from bundleParts like the strip. levels: how many levels the game has.
const STRIKE_NAME = (id) => (STRIKES.find((S) => S.id === id) || {}).name || id;
export function iapRows(sku, levels = ROAD_N) {
  const P = IAP[sku];
  if (!P) return [];
  if (COIN_PACKS.includes(sku)) return [{ art: 'coins', text: fmtNum(P.coins) + ' coins' }];
  if (P.bank) return [{ art: 'coins', text: 'Every coin the bank holds' }];
  const B = bundleParts(sku), out = [];
  if (B.coins) out.push({ art: 'coins', text: fmtNum(B.coins) + ' coins' });
  const many = (ids, one, lots, art, name) => {
    if (ids.length === 1) out.push({ art: art(ids[0]), text: one(ids[0]) });
    else if (ids.length) out.push({ art: art(ids[0]), text: lots(ids.length), grid: ids.map((id) => ({ art: art(id), name: name(id) })) });
  };
  many(B.hens, (id) => HEN_SKINS[id].name + ' outfit', (n) => n + ' hen outfits', (id) => 'hen:' + id, (id) => HEN_SKINS[id].name);
  many(B.eggs, (id) => SKINS[id].name + ' egg', (n) => n + ' egg skins', (id) => 'egg:' + id, (id) => SKINS[id].name);
  many(B.chicks, (id) => STRIKE_NAME(id), (n) => n + ' power chicks', (id) => 'chick:' + id, STRIKE_NAME);
  if (B.charges) out.push({ art: 'charge', text: B.charges + ' Chick Charges' });
  if (B.boosts) out.push({ art: 'boosts', text: `${B.boosts} of every boost (${B.boosts * BOOSTER_ORDER.length} in all)` });
  if (B.ally) out.push({ art: 'ally', text: B.ally + ' Ally Tickets' });
  if (B.mirror) out.push({ art: 'mirror', text: B.mirror + ' Mirror Shields' });
  if (B.laser) out.push({ art: 'laser', text: B.laser + ' Laser cannons' });
  if (B.premium) out.push({ art: 'bonus', text: 'Every bonus, instantly' }, { art: 'levels', text: 'Unlock all levels' });
  if (B.daily) out.push({ art: 'daily', text: `${B.daily} free Chick Charge every day` });
  return out;
}
// the honest value line under the list: what the parts cost in coins, against what the same money buys as plain coins
export function iapValueLine(sku, price) {
  const sv = bundleSave(sku); void price; // (2026-12-09: one plain saving everywhere, mykee could not read the coin sums)
  return sv >= 10 ? `You save ${sv}% against buying it all with coins` : '';
}
export const drawIapBanner = (ctx, sku, cx, cy, bw, bh, t, wallet) => drawBanner(ctx, sku, cx, cy, bw, bh, t, wallet);

// one plain promise under a bundle's name (0.8.9: what it is for, in words a child reads)
export const PROMISE = { starter_nest: 'A head start: 5 outfits, 5 eggs, coins and boosts', eggscape_premium: 'No ad breaks, every level, the Golden Hen', eggscape_collector: 'Everything in the shop. Forever.', bundle_helper: 'Boosts and charges for a tricky level' };
// a bundle as a tall card: the art across the top (tag pill left, value badge right), the name, the strip, the price.
// hero: the gold frame and the bigger art (Unlock Everything)
function drawBundleTall(ui, ctx, sku, x, y, w, h, s, t, st, o = {}) {
  const P = IAP[sku], lip = 4 * s, fh = h - lip, p = 10 * s, fl = flashOf(st, 'iap:' + sku), fa = fl < 0.9 ? 1 - fl / 0.9 : 0;
  const gold = o.hero ? { wa: '#fff1a8', wb: '#ffc83a', wc: '#c98a10', glow: '#ffe27a', glowA: Math.max(fa, ui.calm ? 0 : 0.25 + 0.15 * Math.sin(t * 2.2)) } : { glow: '#ffe27a', glowA: fa };
  ui.frame(x, y, w, fh, { s, r: 18 * s, fw: (o.hero ? 6 : 4.5) * s, lip, record: true, tag: 'panel:card:' + sku, ...gold });
  ui.buttons.push({ id: 'tile:iap:' + sku, x, y, w, h: fh }); // 0.8.9: a tap anywhere on the card shows what is inside first (its sheet pays)
  const bw = w - 2 * p, bh = o.artH, bx = x + p, by = y + p;
  ui.well(bx, by, bw, bh, { s, r: 13 * s, a: o.hero ? '#ffe9a8' : '#cfe9fb', b: o.hero ? '#fff7d8' : '#eaf6ff', shade: 'rgba(20,70,130,0.25)', border: 'rgba(60,90,130,0.5)' });
  ui.record({ x: bx, y: by, w: bw, h: bh }, 'store:icon:' + sku);
  if (o.hero && !ui.calm) { // soft rays behind the hero's art
    ctx.save(); ui.roundRect(bx, by, bw, bh, 13 * s); ctx.clip(); ctx.translate(bx + bw / 2, by + bh * 0.62); ctx.rotate(t * 0.15);
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath();
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; ctx.moveTo(0, 0); ctx.arc(0, 0, bw, a, a + 0.22); }
    ctx.fill(); ctx.restore();
  }
  const bounce = fl < 0.6 ? 1 + 0.18 * Math.sin((fl / 0.6) * Math.PI) : 1;
  drawBanner(ctx, sku, bx + bw / 2, by + bh / 2, bw, bh, t, st.wallet, bounce);
  if (o.tag) pill(ui, ctx, o.tag, bx + 6 * s, by + 6 * s, 12.5 * s, '#e8402e', 'store:tag:' + sku, s, 'store:icon:' + sku);
  const vr = Math.min(30 * s, bh * 0.3);
  valueBadge(ui, ctx, bundleTimes(sku), bx + bw - vr - 5 * s, by + vr + 5 * s, vr, s, t, 'store:value:' + sku, 'store:icon:' + sku);
  let cy = by + bh + 6 * s;
  const nameS = (o.hero ? 21 : 18) * s;
  ui.text(P.name, x + w / 2, cy + nameS * 0.6, { size: nameS, align: 'center', maxW: bw, color: C.ink, tag: 'store:name:' + sku });
  cy += nameS * 1.25;
  if (PROMISE[sku]) { ui.text(PROMISE[sku], x + w / 2, cy + 7.5 * s, { size: 13.5 * s, align: 'center', maxW: bw, color: C.ink2, tag: 'store:promise:' + sku }); cy += 19 * s; }
  const btnH = (o.hero ? 50 : 44) * s, room = y + fh - p - btnH - 8 * s - cy, L = stripLayout(partsOf(sku).length, bw, room, s);
  drawStrip(ui, ctx, partsOf(sku), bx, cy + Math.max(0, (room - L.h) / 2), bw, room, s, t, sku); // a shorter strip sits centred (side by side the cards share one height)
  ui.button('tile:iap:' + sku, st.price(sku), bx + bw * 0.08, y + fh - p - btnH, bw * 0.84, btnH, { kind: o.hero ? 'gold' : 'primary', size: (o.hero ? 22 : 19) * s, shimmer: !!o.hero });
}
// the height a tall bundle card needs for its art height, promise, strip and button at width w
function bundleTallH(sku, w, artH, s, hero) {
  const L = stripLayout(partsOf(sku).length, w - 20 * s, 200 * s, s);
  return 10 * s + artH + 6 * s + (hero ? 21 : 18) * s * 1.25 + (PROMISE[sku] ? 19 * s : 0) + L.h + 8 * s + (hero ? 50 : 44) * s + 10 * s + 4 * s;
}

// a bundle as a wide card: the art square on the left, the name, the strip and the price on the right
function drawBundleWide(ui, ctx, sku, x, y, w, h, s, t, st, o = {}) {
  const P = IAP[sku], lip = 4 * s, fh = h - lip, p = 10 * s, fl = flashOf(st, 'iap:' + sku), fa = fl < 0.9 ? 1 - fl / 0.9 : 0;
  ui.frame(x, y, w, fh, { s, r: 16 * s, fw: 4.5 * s, lip, glow: '#ffe27a', glowA: fa, record: true, tag: 'panel:card:' + sku });
  const a = fh - 2 * p, ax = x + p, ay = y + p;
  ui.well(ax, ay, a, a, { s, r: 12 * s, a: '#cfe9fb', b: '#eaf6ff', shade: 'rgba(20,70,130,0.28)', border: 'rgba(60,90,130,0.55)' });
  ui.record({ x: ax, y: ay, w: a, h: a }, 'store:icon:' + sku);
  ui.buttons.push({ id: 'tile:iap:' + sku, x: ax, y: ay, w: a, h: a });
  const bounce = fl < 0.6 ? 1 + 0.18 * Math.sin((fl / 0.6) * Math.PI) : 1;
  drawIapArt(ctx, sku, ax + a / 2, ay + a / 2, a * 0.98 * bounce, t, st.wallet);
  const vr = Math.min(24 * s, a * 0.2);
  valueBadge(ui, ctx, bundleTimes(sku), ax + vr + 2 * s, ay + vr + 2 * s, vr, s, t, 'store:value:' + sku, 'store:icon:' + sku);
  if (o.tag) pill(ui, ctx, o.tag, ax + 4 * s, ay + a - 22 * s, 11.5 * s, '#2f8f2a', 'store:tag:' + sku, s, 'store:icon:' + sku);
  const tx = ax + a + 10 * s, tw = x + w - p - 2 * s - tx, btnH = 42 * s, nameS = 17.5 * s;
  ui.text(P.name, tx + tw / 2, ay + nameS * 0.6, { size: nameS, align: 'center', maxW: tw, color: C.ink, tag: 'store:name:' + sku });
  const sy = ay + nameS * 1.3, room = ay + a - btnH - 6 * s - sy;
  const L = stripLayout(partsOf(sku).length, tw, room, s);
  drawStrip(ui, ctx, partsOf(sku), tx, sy + Math.max(0, (room - L.h) / 2), tw, room, s, t, sku);
  ui.button('tile:iap:' + sku, st.price(sku), tx, ay + a - btnH, tw, btnH, { kind: 'primary', size: 19 * s });
}

// a one-time bundle the player owns: a slim "Yours" row at the end of the section
function drawOwnedRow(ui, ctx, sku, x, y, w, h, s, t, st) {
  ui.frame(x, y, w, h - 3 * s, { s, r: 14 * s, fw: 3.5 * s, lip: 3 * s, record: true, tag: 'panel:card:' + sku, ca: '#f2f8ea', cb: '#e2efd2' });
  const a = h - 3 * s - 10 * s;
  drawIapArt(ctx, sku, x + 8 * s + a / 2, y + 5 * s + a / 2, a, t, st.wallet);
  ui.record({ x: x + 8 * s, y: y + 5 * s, w: a, h: a }, 'store:icon:' + sku);
  const cy = y + (h - 3 * s) / 2, yw = 86 * s;
  ui.text(IAP[sku].name, x + a + 18 * s, cy, { size: 16 * s, maxW: w - a - yw - 30 * s, color: C.ink, tag: 'store:name:' + sku });
  ui.button('owned:' + sku, 'Yours', x + w - yw - 8 * s, cy - 15 * s, yw, 30 * s, { kind: 'tertiary', disabled: true, keepFace: true, dim: 1, icon: ICON.check, size: 14 * s });
}

// TODAY'S DEAL: one coin item at 30% off for the day (economy dailyDeal). The ribbon, the art big, the name, the normal
// price struck through beside the deal price, "30% off today", one coin button. No clock: once bought it says "Got it!
// New deal tomorrow". A tap on the art (or anywhere off the button) opens the item's own sheet, at the same deal price.
function drawDeal(ui, ctx, D, x, y, w, h, s, t, st) {
  const it = storeItem(D.key, st), lip = 4 * s, fh = h - lip, p = 10 * s, fl = flashOf(st, 'deal'), fa = fl < 0.9 ? 1 - fl / 0.9 : 0;
  if (!it) return;
  ui.frame(x, y, w, fh, { s, r: 16 * s, fw: 5 * s, lip, record: true, tag: 'panel:card:deal', wa: '#fff1a8', wb: '#ffc83a', wc: '#c98a10', glow: '#ffe27a', glowA: fa });
  if (!D.done) ui.buttons.push({ id: 'tile:' + D.key, x, y, w, h: fh });
  const bh = Math.max(44, 46 * s), a = D.done ? fh - 2 * p : fh - 2 * p - bh - 8 * s, ax = x + p, ay = y + p; // 0.8.23: the button runs the card's whole width under the picture and the words (it was a short 42 px one beside the picture)
  ui.well(ax, ay, a, a, { s, r: 12 * s, a: '#ffe9a8', b: '#fff7d8', shade: 'rgba(120,70,0,0.25)', border: 'rgba(150,100,20,0.5)' });
  ui.record({ x: ax, y: ay, w: a, h: a }, 'store:icon:deal');
  const bounce = fl < 0.6 ? 1 + 0.2 * Math.sin((fl / 0.6) * Math.PI) : 1;
  it.icon(ctx, ax + a / 2, ay + a / 2 + 4 * s, a * 0.92, t, bounce);
  pill(ui, ctx, "TODAY'S DEAL", ax + 4 * s, ay + 4 * s, 11.5 * s, '#e8402e', 'store:tag:deal', s, 'store:icon:deal');
  const tx = ax + a + 12 * s, tw = x + w - p - 2 * s - tx, nameS = 18 * s;
  if (D.done) { // bought today
    ui.text(it.name, tx + tw / 2, y + fh * 0.32, { size: nameS, align: 'center', maxW: tw, color: C.ink, tag: 'store:name:deal' });
    ui.text('Got it!', tx + tw / 2, y + fh * 0.55, { size: 17 * s, align: 'center', maxW: tw, color: C.good, tag: 'store:dealgot' });
    ui.text('New deal tomorrow', tx + tw / 2, y + fh * 0.74, { size: 14 * s, align: 'center', maxW: tw, color: C.ink2, tag: 'store:dealnext' });
    return;
  }
  ui.text(it.name, tx + tw / 2, ay + a * 0.2, { size: nameS, align: 'center', maxW: tw, color: C.ink, tag: 'store:name:deal' });
  // the normal price, struck through, then the deal price, both with a coin
  const ps = 17 * s, wasS = String(D.was), nowS = String(D.price), ww = ui.measure(wasS, 13 * s), nw = ui.measure(nowS, 18.5 * s), cr = ps * 0.5, gap = 12 * s;
  const tot = cr * 2 + 4 * s + ww + gap + cr * 2 + 4 * s + nw; let px = tx + tw / 2 - tot / 2; const py = ay + a * 0.53;
  drawCoin(ctx, px + cr, py, cr * 0.85, t); px += cr * 2 + 4 * s;
  ui.text(wasS, px, py, { size: 13 * s, color: 'rgba(110,70,30,0.75)', tag: 'store:dealwas' });
  ctx.strokeStyle = '#e8402e'; ctx.lineWidth = 2.5 * s; ctx.beginPath(); ctx.moveTo(px - 2 * s, py + 3 * s); ctx.lineTo(px + ww + 2 * s, py - 3 * s); ctx.stroke(); px += ww + gap;
  drawCoin(ctx, px + cr, py, cr, t); px += cr * 2 + 4 * s;
  ui.num(nowS, px, py, { size: 18.5 * s, tag: 'store:dealnow' }); // 2026-12-13 three type sizes a page (lint819 FONTS): small 11.5-13, the names' 13-13.5, the numbers' 18-19
  ui.text(OFF_TAG + ' today', tx + tw / 2, ay + a * 0.85, { size: 13.5 * s, align: 'center', maxW: tw, color: '#c0392b', tag: 'store:dealoff' });
  const ok = st.wallet.coins >= D.price;
  ui.button('deal:buy', nowS, x + p, y + fh - p - bh, w - 2 * p, bh, { kind: ok ? 'primary' : 'off', icon: coinIcon(t), size: 19 * s, shimmer: ok && !ui.calm });
}

// FREE TODAY: the daily gift, a free sample (or a free boost for a video), free coins for a video. Tiles that act on a tap.
function freeTiles(st, state) {
  const w = st.wallet, day = state.day || '', S = sampleFor(w, day), cd = state.adCooldownLeft || 0, prem = !!w.noAds, adOff = !prem && (cd > 0 || !state.adReady);
  // Unlock Everything: the "video" tiles pay at once (ads.rewarded), so they carry no film badge
  const DONE = { label: 'Tomorrow', keepFace: true, disabled: true };
  return [
    { key: 'free:daily', name: state.dailyOpen && state.dailyIn ? 'Opens in' : 'Daily gift', hue: '#ffc74a', tap: 'home:chest', flash: flashOf(st, 'free:daily'),
      icon: (c, cx, cy, it, tt, b) => drawChest(c, cx, cy + it * 0.08, it * 0.72 * b, tt, state.dailyOpen ? 'open' : 'ready', state.dailyOpen && st.flash && st.flash.id === 'free:daily' ? st.flash.t : undefined),
      btn: state.dailyOpen ? (state.dailyIn ? { ...DONE, label: state.dailyIn.replace(/^Opens in /, '') } : DONE) : { label: 'Open', kind: 'primary' } }, // 0.8.17: "Opens in" over "6h 12m" (main.js chestInText, the game's day)
    { key: 'free:sample', name: S.video ? 'Free boost' : 'Free sample', hue: BOOST_HUE[S.id] || '#9be37a', tap: 'sample', flash: flashOf(st, 'free:sample'),
      icon: (c, cx, cy, it, tt, b) => drawBoosterIcon(c, S.id, cx, cy, it * 0.7 * b, tt),
      btn: S.done ? DONE : S.video && !prem ? { label: 'Free', kind: 'ad', ad: true } : { label: 'Free', kind: 'primary' } },
    { key: 'free:coins', name: 'Free coins', hue: '#c7a0ff', tap: 'ad:coins', flash: state.flash && state.flash.id === 'ad' ? state.flash.t : 99, num: '+' + AD_NOW,
      icon: (c, cx, cy, it, tt, b) => coinPile(c, cx, cy - it * 0.06, it * 0.86 * b, 3, tt),
      btn: state.adSoon ? { label: 'Soon', kind: 'off', disabled: true } : cd >= 3600 ? DONE : cd > 0 ? { label: fmtTime(cd), kind: 'off', disabled: true } : prem ? { label: 'Free', kind: 'primary' } : { label: adOff ? 'Soon' : 'Free', kind: adOff ? 'off' : 'ad', ad: !adOff, disabled: adOff } },
  ].filter((t) => !(t.key === 'free:sample' && S.over) && !(state.early && !prem && (t.key === 'free:coins' || (t.key === 'free:sample' && S.video)))); // (2026-12-04 S.over: the free sample ends after the eight first tastes) 0.8.19: before level 3 is won no video is offered (the shop is open from the second opening)
}

// coin bundles: a kit of boosts, a set of hen + egg
function kitItem(id, st) {
  const K = KITS[id], w = st.wallet, price = kitPrice(id), full = kitFull(w, id), ok = !full && w.coins >= price;
  const names = K.parts.map((b) => BOOSTERS[b].name);
  return withDeal({
    key: 'kit:' + id, name: K.name, parts: K.parts.map((b) => ({ art: 'boost:' + b, text: '1 ' + BOOSTERS[b].name })), flash: flashOf(st, 'kit:' + id), hue: id === 'toolbox' ? '#ffd36a' : id === 'time' ? '#ffb38a' : '#a8d8ff',
    line: K.parts.length === BOOSTER_ORDER.length ? 'One of every boost.' : names.join(', ') + '.',
    badge: 'Save ' + kitSave(id), badgeCol: '#2f8f2a',
    icon: (ctx, cx, cy, it, t, bounce) => kitArt(ctx, K.parts, cx, cy, it * bounce, t),
    btn: { id: 'kit:' + id, label: full ? 'Full' : String(price), disabled: full, coin: !full, ...(ok ? GREEN : GREY) },
    // 2026-12-09 (mykee: struck prices everywhere, but honest): what the boosts cost one by one, struck, beside the kit's price
    sub: full ? { text: `${K.parts.length} boosts, ${Math.round(K.off * 100)}% off`, color: C.good } : { text: String(price + kitSave(id)), color: 'rgba(110,70,30,0.8)', strike: true },
  }, st);
}
function kitArt(ctx, parts, cx, cy, it, t) {
  if (parts.length <= 3) { const P = [[-0.2, 0.12], [0.2, 0.12], [0, -0.14]]; parts.forEach((b, i) => drawBoosterIcon(ctx, b, cx + P[i][0] * it, cy + P[i][1] * it, it * 0.44, t)); return; }
  parts.forEach((b, i) => { const r = i < 4 ? 0 : 1, k = r ? i - 4 : i, n = r ? 3 : 4; drawBoosterIcon(ctx, b, cx + (k - (n - 1) / 2) * it * 0.24, cy + (r ? 0.16 : -0.12) * it, it * 0.3, t); });
}
function setItem(id, st) {
  const S = SETS[id], w = st.wallet, price = setPrice(w, id), ok = w.coins >= price;
  return withDeal({
    key: 'set:' + id, name: S.name + ' set', parts: [{ art: 'hen:' + S.hen, text: HEN_SKINS[S.hen].name + ' outfit' }, { art: 'egg:' + S.egg, text: SKINS[S.egg].name + ' egg' }], flash: flashOf(st, 'set:' + id), hue: { winter: '#bfe3ff', explorer: '#ffd08a', crystal: '#d4b8ff', storm: '#ffe680' }[id],
    line: `The ${HEN_SKINS[S.hen].name} and the ${SKINS[S.egg].name} egg, worn together.`,
    badge: 'Save ' + setSave(w, id), badgeCol: '#2f8f2a',
    icon: (ctx, cx, cy, it, t, bounce) => { drawHenSkinPreview(ctx, S.hen, cx - it * 0.1, cy + it * 0.02, it * 0.8 * bounce, t); drawSkinPreview(ctx, S.egg, cx + it * 0.26, cy + it * 0.2, it * 0.36 * bounce, t); },
    btn: { id: 'hset:' + id, label: String(price), coin: true, ...(ok ? GREEN : GREY) },
    sub: { text: String(price + setSave(w, id)), color: 'rgba(110,70,30,0.8)', strike: true }, // the hen and the egg bought one by one, struck
  }, st);
}

// ---- icon tiles (2026-11-16, owner: "every item as a curvy, colourful icon tile with the price at the bottom; tap shows
// the description"). Power-ups, Hens and Eggs are grids of rounded tiles; a tap opens the detail sheet (the game draws
// it from storeItem(key)). Each tile: its own colour, the art big, the name, and a chip at the bottom: the price (coins
// or money), or Owned / Equipped / Yours.
const TILE_HUES = ['#7fc3ff', '#ff9f8a', '#9be37a', '#ffd36a', '#c7a0ff', '#7fe0c4', '#ffb3d9', '#f5b38a'];
const BOOST_HUE = { stone: '#aab4be', golden: '#ffd24a', time: '#ff9f5a', rewind: '#7fb3ff', sponge: '#f2e06a', nest: '#e0b878', snips: '#9fdc8a' };
const ITEM_HUE = { ally: '#ff8a72', goldhour: '#ffc74a', skip: '#8ac4ff', mirror: '#b9a6ff', laser: '#ff7aa8' };

const perkFit = (ui, line, room, s) => fitWrap(ui, line, room, 2, 11.5 * s, 9.5 * s); // 2026-12-13 the badges' size (lint819 FONTS: three sizes a page)
// a tile's lower stack (0.8.18): the one gap between the name, the power chip and the price chip; the power chip's height
// (two lines always), its icon and inset; the room its words have
const TILE_GAP = 5, PERK_H = 32, PERK_IC = 18, PERK_IN = 4, PERK_X = 4; // PERK_X: the chip's inset from the tile's sides
const perkRoom = (w, s) => w - 2 * PERK_X * s - 2 * PERK_IN * s - PERK_IC * s - 3 * s;
function drawTile(ui, ctx, item, x, y, w, h, s, t) {
  // item.tap: the tile acts at once (the FREE TODAY row) instead of opening the detail sheet; item.trying: worn on trial
  const lip = 5 * s, fh = h - lip, r = 18 * s, col = item.hue || '#7fc3ff', B = item.trying ? { label: 'Trying', kind: 'secondary' } : item.btn;
  const fl = item.flash < 0.9 ? 1 - item.flash / 0.9 : 0;
  if (item.missed) { // 2026-12-04 a try he let end: its slot keeps a glowing outline (gold, breathing), the rules' section 1
    const p = ui.calm ? 0.7 : 0.5 + 0.5 * Math.sin(t * 2.6);
    ctx.save(); ctx.shadowColor = 'rgba(255,214,74,0.95)'; ctx.shadowBlur = (10 + 8 * p) * s; ui.roundRect(x - 2 * s, y - 2 * s, w + 4 * s, h + 4 * s, r + 2 * s); ctx.lineWidth = (2.5 + 1.5 * p) * s; ctx.strokeStyle = `rgba(255,226,110,${0.65 + 0.35 * p})`; ctx.stroke(); ctx.restore();
  }
  if (fl > 0.01) { ui.roundRect(x - 4 * s, y - 4 * s, w + 8 * s, h + 8 * s, r + 4 * s); ctx.fillStyle = `rgba(255,226,122,${0.85 * fl})`; ctx.fill(); }
  ui.roundRect(x, y + lip, w, fh, r); ctx.fillStyle = tint(col, -0.42); ctx.fill(); // the lip
  ui.roundRect(x, y, w, fh, r);
  const g = ctx.createLinearGradient(0, y, 0, y + fh); g.addColorStop(0, tint(col, 0.6)); g.addColorStop(1, tint(col, 0.12));
  ctx.fillStyle = g; ctx.fill();
  const on = B.keepFace && B.label === 'Equipped';
  ctx.lineWidth = (on ? 4 : 2.5) * s; ctx.strokeStyle = on ? '#ffc83a' : tint(col, -0.5); ctx.stroke();
  // a soft light behind the art
  const pkH = item.pkH != null ? item.pkH * s : item.perk ? PERK_H * s : 0; // an egg skin's power: its own chip under the name (item.pkH: the grid's one chip room, 0.8.16)
  // 0.8.18 (mykee: "the textual information right above the coins is not properly aligned or equally spaced"): the lower
  // stack is laid from the bottom up with one gap between its parts: the price chip, the power chip (the grid's one room:
  // two lines always), the name. Every tile of a row has the same three lines; the name never touches a chip.
  const chipH = 26 * s, nameS = 13 * s, TG = TILE_GAP * s, top = item.why ? 30 * s : item.badgeCol ? 18 * s : 0;
  // (a tile with no power in a grid of powers: its name stands in the middle of the chip room and its art takes the rest)
  const cy0 = y + fh - 8 * s - chipH, pky = cy0 - (pkH ? TG + pkH : 0), nameY = pkH && !item.perk ? cy0 - TG - pkH / 2 : pky - TG - nameS * 0.55; // the price chip's top, the power chip's top, the name's centre line
  const ah = nameY - nameS * 0.6 - Math.max(4 * s, 6.5 - nameS * 0.1) - (y + 6 * s + top), // (lint819: the name 6 px under the art on a small screen too)
    acx = x + w / 2, acy = y + 6 * s + top + ah / 2; // a Save pill gets its own room above the art
  const lg = ctx.createRadialGradient(acx, acy, 0, acx, acy, Math.min(w, ah) * 0.55); lg.addColorStop(0, 'rgba(255,255,255,0.75)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = lg; ctx.fillRect(x, y, w, ah + 12 * s);
  const bounce = item.flash < 0.6 ? 1 + 0.2 * Math.sin((item.flash / 0.6) * Math.PI) : 1;
  item.icon(ctx, acx, acy, Math.min(w * 0.86, ah * 1.06), t, bounce);
  ui.record({ x: acx - Math.min(w * 0.86, ah) / 2, y: acy - ah / 2, w: Math.min(w * 0.86, ah), h: ah }, 'store:tart:' + item.key);
  const nm = item.short || item.name, nmw = ui.measure(nm, nameS), nmMax = w - 7 * s; // (0.8.14: "Snowy Owl Look" keeps the size of its neighbours; only a longer name still shrinks) shrink a long name to fit whole ("Snowy Owl Look" at 360 px) rather than cut it
  ui.text(nm, x + w / 2, nameY, { size: nmw > nmMax ? Math.floor(nameS * nmMax / nmw * 0.97) : nameS, align: 'center', maxW: nmMax, color: tint(col, -0.72), tag: 'store:tname:' + item.key });
  if (item.perk) { // the egg skin's power: its icon and at most four words
    // 0.8.16 (mykee: "maintain font consistency"): every power is written at one size; a line too long for the tile
    // takes a second line instead of shrinking (it used to go down to 7 units, a different size on every tile)
    // 0.8.18: the chip is the price chip's width and the grid's one height; the icon at one x, the words left after it
    // (item.pkS: the grid's one size, the largest at which every power of the grid fits its two lines)
    const ph = pkH || PERK_H * s, px2 = x + PERK_X * s, pw2 = w - 2 * PERK_X * s, ic = PERK_IC * s, room = perkRoom(w, s), F = item.pkS ? fitWrap(ui, item.perk.line, room, 2, item.pkS * s, item.pkS * s) : perkFit(ui, item.perk.line, room, s), lh = F.size * 1.12;
    const pk = ui.textK('store:perk:' + item.key, F.lines[0] || ''), pc = { x: px2 + pw2 / 2, y: pky + ph / 2 }; // (the chip grows in with its words)
    ctx.save(); ctx.globalAlpha *= Math.min(1, pk * 3); ctx.translate(pc.x, pc.y); ctx.scale(0.7 + 0.3 * pk, 0.7 + 0.3 * pk); ctx.translate(-pc.x, -pc.y);
    ui.roundRect(px2, pky, pw2, ph, Math.min(ph / 2, 11 * s)); ctx.fillStyle = 'rgba(70,40,110,0.9)'; ctx.fill();
    pictoPerk(ctx, item.perk.icon, px2 + PERK_IN * s + ic / 2, pky + ph / 2, ic * 0.76, t);
    ctx.restore();
    F.lines.forEach((ln, i) => ui.text(ln, px2 + PERK_IN * s + ic + 3 * s, pky + ph / 2 + (i - (F.lines.length - 1) / 2) * lh + 0.5 * s, { size: F.size, color: '#fff', maxW: room, tag: 'store:perk:' + item.key + (i ? ':' + i : ''), group: 'store:tart:' + item.key }));
  }
  if (item.why) { // FOR YOU: why this one, on a small ribbon across the top of the tile
    const F = fitWrap(ui, item.why, w - 26 * s, 2, 11.5 * s, 9.5 * s), lh = F.size * 1.12, rh = Math.max(18 * s, F.lines.length * lh + 5 * s), ry = y + 6 * s;
    ctx.fillStyle = '#7a48e8'; ctx.beginPath(); ctx.moveTo(x + 4 * s, ry); ctx.lineTo(x + w - 4 * s, ry); ctx.lineTo(x + w - 10 * s, ry + rh / 2); ctx.lineTo(x + w - 4 * s, ry + rh); ctx.lineTo(x + 4 * s, ry + rh); ctx.lineTo(x + 10 * s, ry + rh / 2); ctx.closePath(); ctx.fill();
    F.lines.forEach((ln, i) => ui.text(ln, x + w / 2, ry + rh / 2 + (i - (F.lines.length - 1) / 2) * lh + 0.5 * s, { size: F.size, align: 'center', color: '#fff', maxW: w - 24 * s, tag: `store:why:${item.key}:${i}` }));
  } else if (item.badge) pill(ui, ctx, item.badge, x + 7 * s, y + 7 * s, 11.5 * s, item.badgeCol || '#5b3413', 'store:badge:' + item.key, s, 'store:tart:' + item.key); // e.g. the level a chick comes free, a kit's saving
  if (item.num) ui.num(item.num, acx, acy + ah * 0.32, { size: 19 * s, align: 'center', maxW: w - 16 * s, tag: 'store:tnum:' + item.key, group: 'store:tart:' + item.key }); // what the free video pays
  if (item.premium) { ui.roundRect(x + 3 * s, y + 3 * s, w - 6 * s, fh - 6 * s, r - 3 * s); ctx.lineWidth = 2.5 * s; ctx.strokeStyle = '#ffc928'; ctx.stroke(); } // a premium chick: a gold inner rim (its token wears the crown)
  // the chip
  const cx0 = x + 8 * s, cwid = w - 16 * s;
  const coinChip = !!B.coin, ok = B.kind === 'primary' || B.kind === 'gold' || B.kind === 'secondary';
  const fill = B.keepFace ? '#fffaf0' : B.disabled ? '#b8ad9e' : coinChip ? (ok ? '#3eb42d' : '#a09383') : B.kind === 'gold' ? '#f6a21b' : B.kind === 'secondary' ? '#3a80ea' : B.kind === 'ad' ? '#7a48e8' : B.kind === 'off' ? '#a09383' : '#3eb42d';
  const ck = ui.textK('store:chip:' + item.key, B.label), cc = { x: cx0 + cwid / 2, y: cy0 + chipH / 2 }; // (a worded chip, Open or Free, grows in with its word: never an empty green bar)
  ctx.save(); ctx.globalAlpha *= Math.min(1, ck * 3); ctx.translate(cc.x, cc.y); ctx.scale(0.7 + 0.3 * ck, 0.7 + 0.3 * ck); ctx.translate(-cc.x, -cc.y);
  ui.roundRect(cx0, cy0, cwid, chipH, chipH / 2); ctx.fillStyle = fill; ctx.fill();
  ctx.lineWidth = 1.5 * s; ctx.strokeStyle = B.keepFace ? 'rgba(47,143,42,0.6)' : 'rgba(30,15,5,0.45)'; ctx.stroke();
  ctx.restore();
  const ls = 13 * s, lw = ui.measure(B.label, ls), icoW = coinChip || B.keepFace ? ls * 1.15 : B.ad ? ls * 1.45 : 0;
  // a half-price ticket in hand: the old price, small and struck through, stands before the new one
  const TK = item.ticket && coinChip && !item.trying ? item.ticket : null, ws = ls * 0.8, wasW = TK ? ui.measure(String(TK.was), ws) + 7 * s : 0, tx = x + w / 2 - (lw + icoW + wasW) / 2 + wasW;
  if (TK) {
    const wx = tx - wasW, wy = cy0 + chipH / 2 + 0.5 * s;
    ui.text(String(TK.was), wx, wy, { size: ws, color: 'rgba(255,255,255,0.82)', tag: 'store:was:' + item.key, group: 'store:chip:' + item.key });
    ctx.save(); ctx.strokeStyle = '#ff5a48'; ctx.lineWidth = 2.2 * s; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(wx - 1.5 * s, wy + ws * 0.2); ctx.lineTo(wx + wasW - 5.5 * s, wy - ws * 0.2); ctx.stroke(); ctx.restore();
    const tg = '-50%', ts = 10.5 * s, pw = ui.measure(tg, ts) + 12 * s, ph = ts * 1.7, px = x + w - pw - 5 * s, py = y + 5 * s; // the tag sits in the tile's corner, the art keeps its size
    if (!item.why) { // (0.8.21: a tile that wears the FOR YOU ribbon keeps its top for the ribbon: the struck-through price on the chip says the half price)
      ui.roundRect(px, py, pw, ph, ph / 2); ctx.fillStyle = TK.sale ? SALE_COL : TICKET_COL; ctx.fill(); ctx.lineWidth = 1.5 * s; ctx.strokeStyle = 'rgba(40,15,80,0.7)'; ctx.stroke();
      ui.text(tg, px + pw / 2, py + ph / 2 + 0.5 * s, { size: ts, align: 'center', color: '#fff', tag: 'store:off:' + item.key, group: 'store:tart:' + item.key });
    }
  }
  if (coinChip) drawCoin(ctx, tx + ls * 0.5, cy0 + chipH / 2, ls * 0.5, t);
  else if (B.ad) { ctx.save(); ctx.globalAlpha *= Math.min(1, ck * 3); drawAdBadge(ctx, tx, cy0 + chipH / 2, ls * 1.2, ls * 0.86); ctx.restore(); } // a video: the same film badge as every ad button
  else if (B.keepFace) { ctx.strokeStyle = C.good; ctx.lineWidth = 2.5 * s; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(tx + ls * 0.1, cy0 + chipH / 2); ctx.lineTo(tx + ls * 0.38, cy0 + chipH / 2 + ls * 0.28); ctx.lineTo(tx + ls * 0.85, cy0 + chipH / 2 - ls * 0.3); ctx.stroke(); }
  ui.text(B.label, tx + icoW + lw / 2, cy0 + chipH / 2 + 0.5 * s, { size: ls, align: 'center', maxW: cwid - icoW - wasW - 8 * s, color: B.keepFace ? C.good : '#fff', stroke: B.keepFace ? null : 'rgba(30,15,5,0.55)', strokeW: 3 * s, tag: 'store:chip:' + item.key });
  if (item.count > 0) { // how many the player holds
    const br = 11 * s, bx = x + w - br - 5 * s, by = y + br + 5 * s;
    ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fillStyle = '#e8402e'; ctx.fill(); ctx.lineWidth = 1.5 * s; ctx.strokeStyle = '#5a110a'; ctx.stroke();
    ui.text(String(item.count), bx, by + 0.5 * s, { size: 13 * s, align: 'center', maxW: br * 1.7, color: '#fff', tag: 'store:count:' + item.key, group: 'store:tart:' + item.key });
  }
  if (!(item.tap && B.disabled)) ui.buttons.push({ id: item.tap || 'tile:' + item.key, x, y, w, h });
  return { x: cx0, y: cy0, w: cwid, h: chipH }; // the chip: where the pointer of a wanted tile taps (ui/focus.js)
}

// one item by its key (the detail sheet asks for it): 'stone', 'item:ally', 'charge:chick3', 'chick:thunder', 'hen:elf',
// 'skin:dino', 'iap:starter_nest', 'kit:rescue', 'set:winter'. st: { wallet, t, flash, price(sku), reach }
export function storeItem(key, st0) {
  const st = { price: usdHint, reach: 1, t: 0, ...st0 };
  if (st.deal === undefined) st.deal = st.day && st.wallet ? dailyDeal(st.wallet, st.day) : null;
  const [kind, id] = key.includes(':') ? [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)] : ['boost', key];
  if (kind === 'boost' && (BOOSTERS[key] || BOOSTERS[id])) return boosterItem(BOOSTERS[key] ? key : id, st); // 'stone' or 'boost:stone'
  if (kind === 'item' && ITEMS[id]) return coinItemCard(id, st);
  if (kind === 'charge') { const P = CHARGE_PACKS.find((q) => q.id === id); return P ? chargeItem(P, st) : null; }
  if (kind === 'chick') { const S = STRIKES.find((q) => q.id === id); return S ? chickItem(S, st) : null; }
  if (kind === 'hen' && HEN_SKINS[id]) return henItem(id, st);
  if (kind === 'skin' && SKINS[id]) return skinItem(id, st);
  if (kind === 'iap' && IAP[id]) return iapItem(id, st);
  if (kind === 'kit' && KITS[id]) return kitItem(id, st);
  if (kind === 'set' && SETS[id]) return setItem(id, st);
  return null;
}
// the tile's colour and count badge for an item
function tileLook(item, i) {
  const k = item.key, id = k.slice(k.indexOf(':') + 1);
  if (BOOST_HUE[k]) item.hue = BOOST_HUE[k];
  else if (k.startsWith('item:')) item.hue = ITEM_HUE[id];
  else if (k.startsWith('charge:')) item.hue = '#8fd8ff';
  else if (k.startsWith('chick:')) { const S = STRIKES.find((q) => q.id === id); item.hue = S && S.col ? S.col[0] : '#ffd36a'; }
  else if (item.hue) return item; // kits, sets and the free tiles bring their own
  else if (k.startsWith('iap:')) item.hue = '#d7b0ff';
  else if (k.startsWith('go:')) item.hue = ['#ffd36a', '#ff9f8a', '#9be37a'][i % 3];
  else item.hue = TILE_HUES[i % TILE_HUES.length];
  return item;
}

// ---------------------------------------------------------------- 0.8.21 the shop as a stage (mykee 2026-12-02: "a
// swipeable carousel in the centre", "Swiggy Instamart: a centre ring at the bottom, the rest of the products on its
// left and right; swipe and the product takes the centre ... the background changes based on the skin")
// Hens and Eggs are one stage each: the centred item big in the middle on its own world, a dial of every item along
// the bottom edge (an arc; the centred one sits in the gold ring), and between them the name, one short line and ONE
// big button (the item's own button id: the buy and equip flows are the ones the tiles used). The Featured tab opens
// with the one-time packs on the same carousel, The Whole Coop in the centre, and a fixed compare strip under it.
// The row is one scroller in px (R.y: the offset, R.step: one item). The game moves it under a finger (main.js: the
// first clear move picks the axis); here it glides, then springs into the ring with a little overshoot.
const CAR0 = { y: 0, v: 0, max: 0, t: 0 }; // a stand-in when the game passes none (the node tests)
const WORLD_THEME = ['farm', 'bramble', 'frozen', 'crystal', 'volcano', 'storm', 'vault', 'reef', 'bayou', 'lab'];
const HEN_ROOM = { classic: 'coop', cocoa: 'coop', santa: 'blizzard', snowy: 'blizzard', elf: 'blizzard', reindeer: 'blizzard', royal: 'pack:royal', golden: 'pack:golden' }; // (2026-12-18 mykee: "there is no background for the golden hen": the castle hall of their outfit's own theme)
const EGG_ROOM = { dino: 'jungle', bauble: 'blizzard', candy: 'blizzard', frosty: 'frozen', galaxy: 'crystal', lava: 'volcano', thunder: 'storm', treasure: 'cove', pearl: 'reef', gator: 'bayou', robot: 'lab' };
const henRoom = (id) => HEN_ROOM[id] || (HEN_SKINS[id] && HEN_SKINS[id].world ? WORLD_THEME[HEN_SKINS[id].world - 1] : 'room');
function roomOf(key) {
  const id = key.slice(key.indexOf(':') + 1);
  if (key.startsWith('hen:')) return henRoom(id);
  if (key.startsWith('set:')) return SETS[id] ? henRoom(SETS[id].hen) : 'room';
  if (key.startsWith('skin:')) return EGG_ROOM[id] || 'room';
  if (key.startsWith('chick:')) { const S = STRIKES.find((q) => q.id === id); return S && !S.premium && S.unlock ? WORLD_THEME[Math.min(WORLD_THEME.length - 1, Math.floor((S.unlock - 1) / 6))] : 'room'; } // 0.8.23: a power chick stands in the world that gives it
  return 'room';
}
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const backOut = (p) => { const c = 1.9; p = clamp01(p) - 1; return 1 + (c + 1) * p * p * p + c * p * p; };
const outCubic = (p) => 1 - Math.pow(1 - clamp01(p), 3);

// ---- the backdrops: each world painted ONCE into a small canvas (CSS px, no device scale: it is a backdrop), the two
// around the row's position blended. Built lazily, at most one a frame beyond the one on screen; six kept.
const PICS = new Map();
let picFrame = -1;
function paintRoom(c, w, h) {
  const bg = c.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#2c64cf'); bg.addColorStop(0.6, '#1a3f99'); bg.addColorStop(1, '#0e2460');
  c.fillStyle = bg; c.fillRect(0, 0, w, h);
  const gl = c.createRadialGradient(w / 2, h * 0.62, 0, w / 2, h * 0.62, Math.max(w, h) * 0.55); gl.addColorStop(0, 'rgba(255,214,120,0.32)'); gl.addColorStop(1, 'rgba(255,214,120,0)');
  c.fillStyle = gl; c.fillRect(0, 0, w, h);
  // the floor the item stands on: a soft violet stage
  const fy = h * 0.88, fl = c.createLinearGradient(0, fy - h * 0.06, 0, h); fl.addColorStop(0, 'rgba(120,80,200,0)'); fl.addColorStop(0.3, 'rgba(120,80,200,0.45)'); fl.addColorStop(1, 'rgba(60,30,120,0.7)');
  c.fillStyle = fl; c.fillRect(0, fy - h * 0.06, w, h - fy + h * 0.06);
}
function stagePic(key, w, h, build) {
  const sz = Math.round(w) + 'x' + Math.round(h);
  const e = PICS.get(key);
  if (e && e.sz === sz) { PICS.delete(key); PICS.set(key, e); return e.cv; }
  if (!build || typeof document === 'undefined') return null;
  const cv = (e && e.cv) || document.createElement('canvas');
  cv.width = Math.max(1, Math.round(w)); cv.height = Math.max(1, Math.round(h));
  const c = cv.getContext('2d');
  c.setTransform(1, 0, 0, 1, 0, 0);
  try {
    if (key === 'room') paintRoom(c, w, h);
    else if (key.startsWith('pack:')) { if (!themeBack(c, skinUI(key.slice(5)), w, h, Math.round(h * 0.86))) paintRoom(c, w, h); }
    else { const b = createBackdrop(key, 7); b.resize(w, h, 1); b.draw(c, 0, { x: 0, y: 0, zoom: 1 }); if (b.dispose) b.dispose(); }
  } catch (_) { paintRoom(c, w, h); }
  PICS.delete(key); PICS.set(key, { cv, sz });
  while (PICS.size > 6) { const k0 = PICS.keys().next().value; freeCanvas(PICS.get(k0).cv); PICS.delete(k0); }
  return cv;
}
// the pictures for the row's position f: [key, weight] pairs (the one on screen built now; its neighbours one a frame)
function stageBack(ctx, items, f, W, h, fr) {
  const i0 = Math.max(0, Math.min(items.length - 1, Math.floor(f))), i1 = Math.min(items.length - 1, i0 + 1), a = clamp01(f - i0);
  const k0 = roomOf(items[i0].key), k1 = roomOf(items[i1].key);
  let built = picFrame === fr;
  const get = (k, must) => { let cv = stagePic(k, W, h, false); if (!cv && (must || !built)) { cv = stagePic(k, W, h, true); built = true; picFrame = fr; } return cv; };
  const c0 = get(k0, true), c1 = k1 !== k0 && a > 0.001 ? get(k1, true) : null;
  if (c0) ctx.drawImage(c0, 0, 0, W, h);
  if (c1) { ctx.save(); ctx.globalAlpha = a; ctx.drawImage(c1, 0, 0, W, h); ctx.restore(); }
  for (const d of [2, -1, 3, -2]) { const j = Math.round(f) + d; if (j >= 0 && j < items.length) get(roomOf(items[j].key), false); } // warm the next ones (one a frame)
  return (k0 === 'room' ? 1 - a : 0) + (k1 === 'room' && k1 !== k0 ? a : 0);
}

// ---- the row: glide (a fling), then spring into the nearest slot with a little overshoot. R.go: +1 / -1 (arrows,
// keys), R.goto: an index (a thumbnail). R.tick is set when a new item settles in the ring (main.js: a soft tick).
export function carStep(R, n, step, t, held, calm) {
  R.step = step; R.max = Math.max(0, (n - 1) * step);
  const dt = Math.min(0.05, Math.max(0, t - (R.t || t))); R.t = t;
  const idx = () => Math.max(0, Math.min(n - 1, Math.round((R.tgt != null ? R.tgt : R.y) / step)));
  if (R.go) { R.goto = Math.max(0, Math.min(n - 1, idx() + R.go)); R.go = 0; }
  if (R.goto != null) { R.tgt = R.goto * step; R.goto = null; R.v = 0; }
  if (held) { R.tgt = null; return; }
  if (R.tgt == null) R.tgt = Math.max(0, Math.min(n - 1, Math.round((R.y + R.v * 0.2) / step))) * step; // where a fling lands
  if (calm) { R.y = R.tgt; R.v = 0; }
  const K = 210, Cd = calm ? 30 : 17; // a light underdamped spring: about 6% past the slot, then back
  for (let left = dt; left > 1e-6;) { const h = Math.min(left, 1 / 120); left -= h; R.v += (K * (R.tgt - R.y) - Cd * R.v) * h; R.y += R.v * h; }
  if (Math.abs(R.tgt - R.y) < 0.3 && Math.abs(R.v) < 6) { R.y = R.tgt; R.v = 0; }
  const k = Math.round(R.y / step);
  if (Math.abs(R.y - k * step) < step * 0.08 && R.at !== k) { if (R.at != null) R.tick = 1; R.at = k; R.popT = t; }
}

// ---- thumbnails: each item's art painted once (still) into a little canvas, stamped on the dial
const THUMBS = new Map();
function thumb(item, size, dpr) {
  const px = Math.max(8, Math.round(size * dpr)), e = THUMBS.get(item.key);
  if (e && e.px === px) return e.cv;
  if (typeof document === 'undefined') return null;
  const cv = (e && e.cv) || document.createElement('canvas'); cv.width = cv.height = px;
  const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, size, size);
  item.icon(c, size / 2, size / 2, size, 0, 1);
  THUMBS.set(item.key, { cv, px });
  if (THUMBS.size > 80) { const k0 = THUMBS.keys().next().value; THUMBS.delete(k0); }
  return cv;
}
const tickMark = (ctx, x, y, r, s) => {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = '#3cb043'; ctx.fill(); ctx.lineWidth = 1.5 * s; ctx.strokeStyle = '#fff'; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - r * 0.45, y); ctx.lineTo(x - r * 0.1, y + r * 0.35); ctx.lineTo(x + r * 0.5, y - r * 0.35); ctx.lineWidth = 2 * s; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
};
// the dial: an arc that bulges upward along the bottom edge. f: the row's position; e: the entrance (0..1: it slides up
// from the bottom edge and its thumbnails fan out from the centre)
// o (the level card's dial, main.js): { paint(ctx, item, X, Y, rr, i, ad): its own thumbnail; id: (item, i) => the tap's id; tag }
// a small coin price on a dark pill (the dial's thumbnails): n coins, centred at x, its top at y; or a real-money label
function pricePill(ui, ctx, n, x, y, fs, s) {
  const usd = typeof n === 'string', str = usd ? n : Number(n).toLocaleString('en-US'), cr = fs * 0.5, tw = ui.measure(str, fs) + (usd ? 0 : cr * 2 + 3 * s), pw = tw + 10 * s, ph = fs + 6 * s;
  ui.roundRect(x - pw / 2, y, pw, ph, ph / 2); ctx.fillStyle = usd ? 'rgba(40,110,40,0.92)' : 'rgba(30,14,60,0.9)'; ctx.fill(); ctx.lineWidth = 1.5 * s; ctx.strokeStyle = usd ? '#9be07a' : 'rgba(255,214,120,0.75)'; ctx.stroke();
  let lx = x - tw / 2;
  if (!usd) { drawCoin(ctx, lx + cr, y + ph / 2, cr, 0.4); lx += cr * 2 + 3 * s; }
  ui.text(str, lx, y + ph / 2, { size: fs, color: usd ? '#fff' : '#ffe27a', noRecord: true, still: true });
}
// the packs a look comes in: its coin set (while it can be bought), and the real-money packs that hold it
function packsOf(key, st) {
  const [kind, id] = key.split(':'), out = [], w = st.wallet;
  if (kind !== 'hen' && kind !== 'skin') return out;
  for (const sid of SET_ORDER) { const S = SETS[sid]; if ((kind === 'hen' ? S.hen : S.egg) === id && setAvailable(w, sid)) out.push({ key: 'set:' + sid, name: S.name + ' set', coins: setPrice(w, sid) }); }
  if (st.money && !st.early && st.price) {
    const P = (sku, name) => { if (iapAvailable(w, sku)) out.push({ key: 'iap:' + sku, name, usd: st.price(sku) }); };
    if ((kind === 'hen' && (id === 'cocoa' || IAP.starter_nest.hens.includes(id))) || (kind === 'skin' && IAP.starter_nest.eggs.includes(id))) P('starter_nest', 'Starter Nest');
    if (id === 'golden' || (kind === 'hen' ? IAP[PREMIUM].hens : IAP[PREMIUM].eggs).includes(id)) P(PREMIUM, 'Golden Pass');
    if (id !== 'classic') P('eggscape_collector', 'The Whole Coop');
  }
  return out.slice(0, 3);
}
export function drawDial(ui, ctx, items, f, x0, w, y, h, s, t, e, dpr, mine, o = {}) {
  const r = Math.max(22, Math.min(30 * s, h * 0.3)), ring = r + 7 * s, cx = x0 + w / 2, step = 2 * r + 16 * s, cy = y + ring + 3 * s + (1 - e) * (h + 30 * s);
  const drop = (d) => Math.min(d * d, 12) * Math.min(4.6 * s, h * 0.045), edgeL = x0 + 2 * s, edgeR = x0 + w - 2 * s;
  // the track
  ctx.save();
  ctx.beginPath(); for (let q = -40; q <= 40; q++) { const d = q / 8; const X = cx + d * step; if (q === -40) ctx.moveTo(X, cy + drop(d)); else ctx.lineTo(X, cy + drop(d)); }
  const fade = (rgb, a) => { const hw = Math.min(w / 2, 3.3 * step), g = ctx.createLinearGradient(cx - hw, 0, cx + hw, 0); g.addColorStop(0, `rgba(${rgb},0)`); g.addColorStop(0.3, `rgba(${rgb},${a})`); g.addColorStop(0.7, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`); return g; }; // (it fades out before the arc goes flat, so a wide screen never shows a straight band with a hard top edge)
  ctx.lineWidth = 2 * r + 14 * s; ctx.lineCap = 'butt'; ctx.strokeStyle = fade('20,8,50', (0.42 * e).toFixed(3)); ctx.stroke();
  ctx.lineWidth = 2 * s; ctx.strokeStyle = fade('255,236,200', (0.16 * e).toFixed(3)); ctx.translate(0, -r - 7 * s); ctx.stroke();
  ctx.restore();
  const order = items.map((_, i) => i).sort((a, b) => Math.abs(b - f) - Math.abs(a - f)); // the far ones first
  let late = null; // the centre look's price: drawn after the gold ring, just under it, so the ring never covers it
  for (const i of order) {
    const d = (i - f) * e, ad = Math.abs(d);
    if (ad > 4.5) continue;
    const k = 1 - 0.13 * Math.min(ad, 3), X = cx + d * step, Y = cy + drop(d), rr = r * k;
    let a = (1 - 0.17 * Math.min(ad, 3.5)) * e;
    a *= clamp01((Math.min(X - edgeL, edgeR - X) - rr) / (16 * s)); // never touching the edge: it fades out before
    if (a < 0.02) continue;
    ctx.save(); ctx.globalAlpha *= a;
    if (o.paint) o.paint(ctx, items[i], X, Y, rr, i, ad);
    else {
      const g = ctx.createRadialGradient(X, Y - rr * 0.4, rr * 0.1, X, Y, rr); g.addColorStop(0, '#7656c8'); g.addColorStop(1, '#3a2378');
      ctx.beginPath(); ctx.arc(X, Y, rr, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = 2 * s; ctx.strokeStyle = 'rgba(255,240,214,0.45)'; ctx.stroke();
      const tc = thumb(items[i], 2 * r * 0.98, dpr);
      if (tc) ctx.drawImage(tc, X - rr * 0.98, Y - rr * 0.98, 2 * rr * 0.98, 2 * rr * 0.98);
      if (mine(items[i])) tickMark(ctx, X + rr * 0.72, Y + rr * 0.68, 8.5 * s * k, s);
      else if (o.price) { const pc = o.price(items[i]); if (pc && Y + rr + 1 * s + Math.max(9.5 * s, 11.5 * s * k) + 6 * s <= (o.floor ?? 1e9)) { const py = Y + rr + 1 * s + Math.max(0, ring + 2 * s - rr) * clamp01(1 - ad * 1.6), fz = Math.max(9.5 * s, 11.5 * s * k); if (ad < 0.6) late = () => { ctx.save(); ctx.globalAlpha *= a; pricePill(ui, ctx, pc, X, py, fz, s); ctx.restore(); }; else pricePill(ui, ctx, pc, X, py, fz, s); } } // 2026-12-09 (mykee: "when scrolling we are not showing how many coins needed"): every look's price under it
      if (o.glow && o.glow(items[i])) { const p = ui.calm ? 0.7 : 0.5 + 0.5 * Math.sin(t * 2.6); ctx.save(); ctx.shadowColor = 'rgba(255,214,74,0.95)'; ctx.shadowBlur = (8 + 6 * p) * s; ctx.beginPath(); ctx.arc(X, Y, rr + 2 * s, 0, Math.PI * 2); ctx.lineWidth = (2.5 + 1.2 * p) * s; ctx.strokeStyle = `rgba(255,226,110,${0.7 + 0.3 * p})`; ctx.stroke(); ctx.restore(); } // 2026-12-04 a try he let end: its glowing outline
    }
    ctx.restore();
    if ((ad > 0.5 || o.centre) && a > 0.45) { const hz = Math.max(48, 56 * s), ex = Math.max(0, Math.min(24 * s, y + h - (cy + hz / 2))); ui.buttons.push({ id: o.id ? o.id(items[i], i) : 'dial:' + i, x: X - hz / 2, y: cy - hz / 2, w: hz, h: hz + ex }); } // (a thumb's 56 px; the tap boxes stand in one straight row, each reaching down over its thumbnail's place on the arc)
  }
  // the ring at the top of the arc: gold, a breath of light; it gives a small pop when an item settles in it
  ctx.save(); ctx.globalAlpha *= e;
  const gl = ctx.createRadialGradient(cx, cy, ring * 0.6, cx, cy, ring * 1.6); gl.addColorStop(0, 'rgba(255,214,90,0.0)'); gl.addColorStop(0.5, 'rgba(255,214,90,0.28)'); gl.addColorStop(1, 'rgba(255,214,90,0)');
  ctx.fillStyle = gl; ctx.fillRect(cx - ring * 1.7, cy - ring * 1.7, ring * 3.4, ring * 3.4);
  ctx.beginPath(); ctx.arc(cx, cy, ring, 0, Math.PI * 2); ctx.lineWidth = 6 * s; ctx.strokeStyle = '#8a5200'; ctx.stroke();
  ctx.lineWidth = 3.6 * s; const rg = ctx.createLinearGradient(cx, cy - ring, cx, cy + ring); rg.addColorStop(0, '#fff1a8'); rg.addColorStop(1, '#e8a116'); ctx.strokeStyle = rg; ctx.stroke();
  ctx.restore();
  if (late) late();
  if (e > 0.99) ui.record({ x: x0 + 4 * s, y: cy - ring - 2 * s, w: w - 8 * s, h: Math.min(y + h - (cy - ring - 2 * s), 2 * ring + 4 * s + drop(2)) }, o.tag || 'store:dial'); // the dial, for the layout checker (its thumbnails are tap areas only)
  return { cx, cy, r, ring, step };
}

// the hen on her stage: breathing, blinking, a squash when she arrives
function stageHen(ctx, id, cx, feetY, h, t, calm, sq = 1) {
  const was = skinId();
  setHenSkin(id);
  try {
    const br = calm ? 0 : Math.sin(t * 2.3) * 0.016, ph = (t + id.length * 0.37) % 3.4, blink = calm ? 0 : ph < 0.14 ? Math.sin((ph / 0.14) * Math.PI) : 0;
    ctx.save(); ctx.translate(cx, feetY); ctx.scale((1 - br * 0.5) / Math.sqrt(sq), (1 + br) * sq); ctx.translate(-cx, -feetY);
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(cx, feetY - h * 0.005, h * 0.34, h * 0.06, 0, 0, Math.PI * 2); ctx.fill();
    drawHenPose(ctx, henPose({}), cx, feetY - h * 0.48, h, { face: 1, tt: t, shadow: 0, blink, calm });
    ctx.restore();
  } finally { setHenSkin(was); }
}
// an egg rolling gently to and fro on a piece of ring
function ringPiece(ctx, cx, feetY, h) {
  const R = h * 2.2, rw = h * 0.26; // the ring piece: a wide arc under the egg
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, feetY + R + rw * 0.5, R + rw * 0.5, Math.PI * 1.32, Math.PI * 1.68); ctx.lineWidth = rw; ctx.strokeStyle = '#7a4a26'; ctx.lineCap = 'round'; ctx.stroke();
  ctx.lineWidth = rw * 0.62; ctx.strokeStyle = '#c98a4e'; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, feetY + R + rw * 0.5, R + rw * 0.08, Math.PI * 1.34, Math.PI * 1.66); ctx.lineWidth = rw * 0.12; ctx.strokeStyle = 'rgba(255,236,190,0.6)'; ctx.stroke();
  ctx.restore();
}
function stageEgg(ctx, id, cx, feetY, h, t, calm, sq = 1) {
  const roll = calm ? 0 : Math.sin(t * 1.25) * 0.16, x = cx + roll * h * 0.5;
  ctx.save(); ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(x, feetY, h * 0.3, h * 0.05, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  ctx.save(); ctx.translate(x, feetY); ctx.scale(1 / Math.sqrt(sq), sq); ctx.rotate(roll); drawSkinPreview(ctx, id, 0, -h * 0.5, h, t); ctx.restore();
}
// one item of the stage, standing on feetY in a stage hh tall (hens, eggs, a set: the hen with her egg)
function stageItem(ctx, it, cx, feetY, hh, maxW, t, calm, sq) {
  const k = it.key, id = k.slice(k.indexOf(':') + 1);
  if (k.startsWith('hen:')) return stageHen(ctx, id, cx, feetY, Math.min(hh * 0.72, maxW * 0.78), t, calm, sq);
  if (k.startsWith('skin:')) return stageEgg(ctx, id, cx, feetY - hh * 0.08, eggH(hh, maxW), t, calm, sq);
  if (it.power) return stagePower(ctx, it, cx, feetY, hh, maxW, t, calm, sq);
  if (k.startsWith('set:') && SETS[id]) { const S = SETS[id], H = Math.min(hh * 0.8, maxW * 0.8); stageHen(ctx, S.hen, cx - H * 0.18, feetY, H, t, calm, sq); stageEgg(ctx, S.egg, cx + H * 0.34, feetY - H * 0.02, H * 0.34, t + 1, calm, sq); }
}
const eggH = (hh, maxW) => Math.min(hh * 0.6, maxW * 0.5);
// 0.8.23 a power-up on the stage: its own picture, large, floating over a pool of its colour, with slow sparks rising
// (Calm: still). The number in the bag sits on a small badge at its lower right.
function stagePower(ctx, it, cx, feetY, hh, maxW, t, calm, sq) {
  const sz = Math.min(hh * 0.78, maxW * (it.key.startsWith('kit:') && it.parts.length > 3 ? 0.8 : 0.98)), bob = calm ? 0 : Math.sin(t * 1.7) * sz * 0.022, cy = feetY - sz * 0.56 + bob, hue = it.hue || '#ffd36a';
  ctx.save();
  const pool = ctx.createRadialGradient(cx, feetY, 0, cx, feetY, sz * 0.5); pool.addColorStop(0, hue); pool.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalAlpha *= 0.42; ctx.translate(cx, feetY); ctx.scale(1, 0.2); ctx.fillStyle = pool; ctx.beginPath(); ctx.arc(0, 0, sz * 0.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.save(); ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(cx, feetY, sz * (0.24 - bob / sz), sz * 0.04, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  if (!calm) for (let i = 0; i < 6; i++) { // slow sparks in its colour
    const ph = (t * 0.22 + i / 6) % 1, a = Math.sin(ph * Math.PI), X = cx + Math.sin(i * 2.4 + t * 0.5) * sz * 0.42, Y = feetY - ph * sz * 0.95;
    ctx.save(); ctx.globalAlpha *= a * 0.7; ctx.fillStyle = hue; ctx.beginPath(); ctx.arc(X, Y, sz * 0.013 * (1 + (i % 3) * 0.4), 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  if (it.key === 'item:ally') { // 2026-12-13 (mykee 19:37 "users does not know what exactly is an ally ticket"): the ticket, and the two friends it calls standing either side
    const tt = calm ? 0 : t, R = roosterPose('idle', 0, tt), Gp = goosePose('waddle', 0, tt, 0), fs = Math.min(sz * 0.36, maxW * 0.22);
    ctx.save(); ctx.translate(cx - maxW * 0.3, feetY - fs * 0.42); drawRooster(ctx, 0, 0, fs, R); ctx.restore();
    ctx.save(); ctx.translate(cx + maxW * 0.3, feetY - fs * 0.42); ctx.scale(-1, 1); drawGoose(ctx, 0, 0, fs, Gp); ctx.restore();
    ctx.save(); ctx.translate(cx, feetY - sz * 0.5 + bob); ctx.scale(1 / Math.sqrt(sq), sq); it.icon(ctx, 0, 0, sz * 0.56, t, 1); ctx.restore();
    return;
  }
  ctx.save(); ctx.translate(cx, cy); ctx.scale(1 / Math.sqrt(sq), sq); it.icon(ctx, 0, 0, sz, t, 1); ctx.restore();
}
// every power-up in one row, the ones played with most first; sec: the old list's section names (a way in may ask for one)
function powerItems(st) {
  const L = [];
  const put = (sec, list) => list.forEach((it, i) => L.push(tileLook({ ...it, power: true, sec: i ? null : sec }, L.length)));
  put('boosts', BOOSTER_ORDER.map((id) => boosterItem(id, st)));
  put('kits', KIT_ORDER.map((id) => kitItem(id, st)));
  put('helpers', ITEM_ORDER.map((id) => coinItemCard(id, st)));
  put('charges', CHARGE_PACKS.map((P) => chargeItem(P, st)));
  put('chicks', STRIKES.filter((S) => !S.premium).map((S) => chickItem(S, st)));
  put('premium', STRIKES.filter((S) => S.premium).map((S) => chickItem(S, st)));
  return L;
}
const WEAR = { Equipped: 'Wearing', Equip: 'Wear' };
// the one big button for the centred item: its own id and state (a price with a coin, Wear, Wearing, Unlock all)
function bigButton(ui, ctx, it, x, y, w, h, s, t, st) {
  const B = it.btn, label = WEAR[B.label] || B.label;
  const r = ui.button(B.id, label, x, y, w, h, { kind: B.keepFace ? 'tertiary' : B.kind || 'primary', disabled: B.disabled, keepFace: B.keepFace, dim: B.keepFace ? 1 : undefined, size: 24 * s, shimmer: !B.disabled && (B.kind === 'primary' || B.kind === 'gold'),
    icon: B.coin ? (c, X, Y, S) => drawCoin(c, X, Y, S * 0.5, t) : B.keepFace ? ICON.check : null });
  // 2026-12-09: the old price (a sale's list price, a set's hen and egg one by one), struck, at the button's right end
  if (it.sub && it.sub.strike && B.coin && !B.disabled && /^[0-9]+$/.test(it.sub.text) && w >= 220 * s) {
    const ws = 17 * s, wx = x + w - 22 * s, wy = y + h * 0.48, pw = ui.measure(it.sub.text, ws) + 16 * s;
    ui.roundRect(wx - pw + 8 * s, wy - 13 * s, pw, 26 * s, 13 * s); ctx.fillStyle = 'rgba(30,20,50,0.32)'; ctx.fill(); // (a dark pill: it reads on the green and on the grey)
    ui.text(it.sub.text, wx, wy, { size: ws, align: 'right', color: 'rgba(255,255,255,0.88)', stroke: 'rgba(30,40,30,0.55)', strokeW: 3 * s, tag: 'store:was:' + it.key });
    strikeSub(ui, ctx, it.sub, wx, wy, ws, s, true);
  }
  return r;
}

export const SHELF = {}; // the keys each stage page's dial held when last drawn
// ---- Hens and Eggs: the whole page under the tabs is the stage
function drawStage(ui, ctx, W, H, AR, P, top, tab, st, state, t) {
  const OX = AR.x, OY = AR.y, AW = AR.w, AH = AR.h, s = P.s, calm = ui.calm, wallet = st.wallet;
  let items;
  if (tab === 'hens') items = [...HEN_SKIN_ORDER.filter((id) => st.money || !HEN_SKINS[id].premium).map((id) => henItem(id, st)), ...SET_ORDER.filter((id) => setAvailable(wallet, id)).map((id) => setItem(id, st))];
  else if (tab === 'boosters') items = powerItems(st);
  else items = [...SKIN_ORDER, ...TRAIL_SKINS.filter((id) => ownsSkin(wallet, id))].map((id) => skinItem(id, st));
  items = items.filter((it) => it.owned || !offSeason(it.key, st.now)); // (2026-12-09: a Christmas look out of season is off the shelf)
  SHELF[tab] = items.map((it) => it.key); // (what this page's dial holds: tools/test-season.mjs)
  items = items.map((it) => ({ ...it, cost: it.owned ? null : it.btn && it.btn.coin ? +String(it.btn.label).replace(/[^0-9]/g, '') || null : it.btn && /^tile:iap:/.test(it.btn.id || '') && (st.money ?? state.money) && (st.price || state.price) ? (st.price || state.price)(it.btn.id.slice(9)) || null : null })); // (the price each thumbnail shows)
  // 0.8.21 spend821: a look the purse does not reach yet can be pinned as the savings goal ("Save for it"); the one pinned
  // keeps its price on the button (a tap opens Get more coins, as before) and the purse's ring fills toward it
  if (state.goals !== false) items = items.map((it) => (it.owned || !it.btn || !it.btn.coin || it.btn.disabled || !/^(skin|hen):/.test(it.key) || !((+it.btn.label || 0) > (wallet.coins || 0)) || state.goal === it.key ? it
    : { ...it, btn: { id: 'goal:' + it.key, label: 'Save for it', kind: 'secondary', size: 20 } }));
  const n = items.length, R = state.car || CAR0, land = AW > AH * 1.3;
  const T = calm || state.enterT == null ? 9 : state.enterT;
  // the layout: the dial on the bottom edge, the button over it at thumb level, the line and the name over that
  const bottom = OY + AH - 8 * s, dialH = (land ? 86 : 112) * s, dialY = bottom - dialH, btnH = (land ? 58 : 64) * s;
  const nameS = (land ? 24 : 28) * s, lineS = (land ? 14 : 15.5) * s, row2 = tab === 'boosters' ? lineS * 1.25 : 0; // 0.8.23: a power-up's line may take two rows (never cut, never shrunk)
  let stage, col;
  if (!land) { const btnY = dialY - 16 * s - btnH, lineY = btnY - 16 * s - lineS * 0.6, nameY = lineY - row2 - lineS * 0.6 - 9 * s - nameS * 0.55; stage = { x: OX, y: top, w: AW, h: nameY - nameS * 0.7 - 4 * s - top }; col = { x: OX + P.pad, w: AW - 2 * P.pad, nameY, lineY, btnY }; }
  else { const sw = AW * 0.56, btnY = dialY - 10 * s - btnH, lineY = btnY - 14 * s - lineS * 0.6, nameY = lineY - row2 - lineS * 0.6 - 8 * s - nameS * 0.55; stage = { x: OX, y: top, w: sw, h: dialY - top }; col = { x: OX + sw, w: AW - sw - P.pad, nameY, lineY, btnY }; }
  // the row: where it opens (the wanted item, else what is worn), then its glide and spring
  const SC = state.scroll || {}, want = SC.want, wi = want ? items.findIndex((it) => it.key === want || it.sec === want) : -1, step = Math.round(stage.w * 0.92); // one item = the stage's slide: the hen follows the finger 1:1
  const keyNow = tab + ':' + n;
  if (R.key !== keyNow || wi >= 0) {
    const worn = items.findIndex((it) => it.btn && it.btn.keepFace && it.btn.label === 'Equipped'), k0 = wi >= 0 ? wi : Math.max(0, worn);
    R.key = keyNow; R.v = 0; R.tgt = null; R.goto = null; R.go = 0; R.at = k0; R.popT = t;
    if (wi >= 0 && !calm) { R.y = Math.max(0, Math.min(n - 1, k0 + (k0 > 1 ? -1.6 : 1.6))) * step; R.goto = k0; } else R.y = k0 * step; // a wanted item: the dial turns to it from close by
    if (wi >= 0 && items[wi].key === want) { SC.hl = { key: want, t0: t, dur: SC.hlDur || 1.2, point: !!SC.point }; }
  }
  if (want) SC.want = null;
  if (R.step && R.step !== step && R.key === keyNow) { R.y = (R.y / R.step) * step; if (R.tgt != null) R.tgt = (R.tgt / R.step) * step; } // the screen turned
  const held = !!state.carHeld;
  carStep(R, n, step, t, held, calm);
  const f = Math.max(-0.45, Math.min(n - 0.55, R.y / step)), ci = Math.max(0, Math.min(n - 1, Math.round(f))), it = items[ci];
  // the backdrop: the item's world, cross-fading with the row; it reaches down to the item's feet and fades into the shop's floor
  const feetY = stage.y + stage.h * (land ? 0.9 : 0.93), ext = (land ? 56 : 80) * s, bh0 = Math.max(feetY / 0.88, ext / 0.12), btop = feetY - 0.88 * bh0, bh = btop + bh0; // (the ground line sits at the feet; the sky is cropped)
  ctx.save(); ctx.translate(0, btop);
  const roomW = stageBack(ctx, items, Math.max(0, Math.min(n - 1, f)), W, Math.round(bh0), ui.fr);
  ctx.restore();
  if (roomW > 0.01 && !calm) { // the shop's slow rays over its own room
    ctx.save(); ctx.globalAlpha = roomW; ctx.translate(W / 2, -bh * 0.05); ctx.rotate(Math.sin(t * 0.15) * 0.06); ctx.fillStyle = 'rgba(255,255,255,0.05)';
    const RR = Math.hypot(W, bh) * 1.1; ctx.beginPath();
    for (let i = 0; i < 9; i++) { const a = Math.PI * (0.08 + (i / 8) * 0.84), d = 0.045; ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a - d) * RR, Math.sin(a - d) * RR); ctx.lineTo(Math.cos(a + d) * RR, Math.sin(a + d) * RR); ctx.closePath(); }
    ctx.fill(); ctx.restore();
  }
  const fy0 = feetY - 6 * s, fl = ctx.createLinearGradient(0, fy0, 0, bh);
  fl.addColorStop(0, 'rgba(14,36,96,0)'); fl.addColorStop(1, '#0e2460');
  ctx.fillStyle = fl; ctx.fillRect(0, fy0, W, H - fy0);
  // a soft shade under the header so the tabs read on a bright sky
  const hg = ctx.createLinearGradient(0, 0, 0, top + 20 * s); hg.addColorStop(0, 'rgba(20,10,50,0.45)'); hg.addColorStop(1, 'rgba(20,10,50,0)'); ctx.fillStyle = hg; ctx.fillRect(0, 0, W, top + 20 * s);
  // the stage: the outgoing item slides out as the incoming one slides in (both follow the finger)
  const scx = stage.x + stage.w / 2, slide = step, pe = T < 0.6 ? clamp01((T - 0.1) / 0.32) : 1;
  const age = t - (R.popT || -9), sq = calm ? 1 : pe < 1 ? 0.55 + 0.45 * backOut(pe) : age < 0.4 ? 1 - 0.07 * Math.sin((age / 0.4) * Math.PI * 2) * (1 - age / 0.4) : 1;
  if (tab === 'skins') ringPiece(ctx, scx, feetY - stage.h * 0.9 * 0.08, eggH(stage.h * 0.9, stage.w * 0.8)); // the piece of ring stays; the eggs roll on and off it
  ctx.save(); ctx.beginPath(); ctx.rect(stage.x, 0, stage.w, H); ctx.clip();
  for (let i = Math.floor(f) - 1; i <= Math.ceil(f) + 1; i++) {
    if (i < 0 || i >= n) continue;
    const d = i - f; if (Math.abs(d) >= 1) continue;
    ctx.save(); if (pe < 1) ctx.globalAlpha *= clamp01(pe * 3); // (no fade while it slides: a see-through hen shows her own strokes)
    const kz = 1 - 0.14 * Math.abs(d), X = scx + d * slide; ctx.translate(X, feetY); ctx.scale(kz, kz); ctx.translate(-X, -feetY);
    if (st.missed.includes(items[i].key)) { const p = calm ? 0.7 : 0.5 + 0.5 * Math.sin(t * 2.6); ctx.save(); ctx.shadowColor = 'rgba(255,214,74,0.95)'; ctx.shadowBlur = (16 + 10 * p) * s; } // 2026-12-04 a try he let end: it stands in a glowing outline
    stageItem(ctx, items[i], X, feetY, stage.h * 0.9, stage.w * 0.8, t + i * 0.7, calm, i === ci ? sq : 1);
    if (st.missed.includes(items[i].key)) ctx.restore();
    ctx.restore();
  }
  ctx.restore();
  const artH = stage.h * 0.72, artW = Math.min(stage.w - 2 * (P.pad * 0.6 + 64 * s), artH * 0.9);
  // 2026-12-09 (mykee: "buying something should show the item flying into the bag"): a thing that goes in the bag (a
  // power-up, Chick Charges, a ward) shows the bag at the stage's top left with how many are in it now; a buy lifts a copy
  // off the stage and arcs it into the bag, which squashes as it lands while its count ticks up and a "+1" rises
  // (this replaces 0.8.23's green count badge by the picture: one count, on the bag). Calm: no flight, the count changes.
  const bagOn = tab === 'boosters' && it.power && it.bag != null && Math.abs(f - ci) < 0.3;
  if (bagOn) {
    const fl = it.flash ?? 99, F0 = 0.1, FD = 0.62, fk = calm ? 1 : clamp01((fl - F0) / FD), flying = fk > 0 && fk < 1, before = !calm && fl < F0 + FD;
    const n1 = it.bag, nShow = before ? Math.max(0, n1 - (it.bagAdd || 1)) : n1, str = '\u00d7' + nShow, aL = scx - artW / 2, aT = feetY - artH;
    let bs, ts, chH, cw, cy0, kz = 1; const cx0 = stage.x + P.pad;
    for (let tries = 0; tries < 4; tries++, kz *= 0.85) { // (it keeps clear of the picture: up first, then a little smaller)
      bs = 34 * s * kz; ts = 19 * s * kz; chH = 44 * s * kz; cw = 12 * s * kz + bs + 6 * s * kz + ui.measure('\u00d7' + n1, ts) + 14 * s * kz; cy0 = stage.y + 26 * s;
      if (cx0 + cw <= aL - 4 * s || cy0 + chH <= aT - 4 * s) break;
      cy0 = Math.max(stage.y + 24 * s, aT - 4 * s - chH); if (cy0 + chH <= aT - 4 * s) break;
    }
    const lz = (fl - F0 - FD) / 0.32, bump = !calm && lz >= 0 && lz < 1 ? Math.sin(lz * Math.PI) : 0;
    ui.text('IN YOUR BAG', cx0, cy0 - 12.5 * s, { // (2026-12-13: 6 px clear of its chip, lint819 CROWD)
      size: 11 * s, color: '#ffe9a0', still: true, tag: 'store:bagcap' });
    ctx.save(); ctx.translate(cx0 + cw / 2, cy0 + chH / 2); ctx.scale(1 + 0.08 * bump, 1 + 0.08 * bump); ctx.translate(-(cx0 + cw / 2), -(cy0 + chH / 2));
    ui.roundRect(cx0, cy0, cw, chH, chH / 2); ctx.fillStyle = 'rgba(30,14,60,0.82)'; ctx.fill(); ctx.lineWidth = 2 * s; ctx.strokeStyle = bump > 0 ? `rgba(255,226,110,${0.6 + 0.4 * bump})` : 'rgba(255,214,120,0.6)'; ctx.stroke();
    const bx = cx0 + 12 * s + bs / 2, by = cy0 + chH / 2 - 1 * s;
    bag(ctx, bx, by, bs, bump);
    ui.text(str, cx0 + 12 * s + bs + 6 * s, cy0 + chH / 2, { size: ts, color: nShow > 0 ? '#ffe27a' : 'rgba(255,240,214,0.7)', noRecord: true, still: true });
    ctx.restore();
    ui.record({ x: cx0, y: cy0, w: cw, h: chH }, 'store:bag');
    if (flying) { // the copy's flight: up off the stage, over, and down into the sack's mouth, shrinking
      const e = fk * fk * (3 - 2 * fk), sx = scx, sy = feetY - artH * 0.5, dx = bx, dy = by - bs * 0.2, arc = Math.max(60 * s, Math.abs(sx - dx) * 0.35);
      const tc = thumb(it, Math.round(artH * 0.5), state.dpr || 2);
      for (let g = 3; g >= 0; g--) { // (a short trail of fading copies behind it)
        const ge = Math.max(0, e - g * 0.05), gx = sx + (dx - sx) * ge, gy = sy + (dy - sy) * ge - arc * Math.sin(Math.PI * ge), gz = artH * 0.5 + (bs * 0.45 - artH * 0.5) * ge;
        ctx.save(); ctx.globalAlpha *= (g ? 0.18 * (4 - g) / 3 : 1) * clamp01((1 - fk) / 0.12 + 0.35); if (tc) ctx.drawImage(tc, gx - gz / 2, gy - gz / 2, gz, gz); ctx.restore();
      }
    }
    if (!calm && lz >= 0 && lz < 2.6) { const q = lz / 2.6, a = q < 0.15 ? q / 0.15 : 1 - Math.max(0, (q - 0.6) / 0.4); ctx.save(); ctx.globalAlpha *= a; ui.text('+' + (it.bagAdd || 1), cx0 + cw + 8 * s, cy0 + chH / 2 - 10 * s * q, { size: 20 * s, color: '#9be07a', stroke: 'rgba(10,40,10,0.9)', strokeW: 4 * s, noRecord: true }); ctx.restore(); }
  }
  ui.record({ x: scx - artW / 2, y: feetY - artH, w: artW, h: artH }, 'store:stage:' + it.key);
  ui.buttons.push({ id: 'tile:' + it.key, x: scx - artW / 2, y: feetY - artH, w: artW, h: artH }); // the item itself: its sheet (what it is, in a few words)
  // 2026-12-09 (mykee: "if some hens and eggs are included in packs even those were not shown"): the packs this look
  // comes in, as chips at the top of its stage; a tap opens that pack
  // 2026-12-16 (mykee 07:14: the green "Also in" chips "look stale ... make a proper alignment, like horizontal ... modify the
  // texture and font"): the packs this look comes in stand side by side across the top of its stage, each a small velvet
  // card in its pack's own rich colour (Starter ruby, Golden Pass amber gold, Whole Coop royal purple; a coin set ember),
  // a gift box on it, its name in the shop's display letters and its price on a dark pill under its foot. They float a
  // little out of step and a shine runs across them every few seconds (Calm: still). A tap opens that pack.
  if (!it.owned && Math.abs(f - ci) < 0.3) {
    const room = (stage.y + stage.h * 0.5 - 28 * s - 6 * s) - (stage.y + 10 * s + 16 * s), CH = 70 * s;
    const all = packsOf(it.key, { ...st, price: st.price || state.price, money: st.money ?? state.money, early: st.early ?? state.early });
    const packs = room >= CH + 10 * s ? all.slice(0, 3) : [];
    if (packs.length) {
      const pcx = stage.x + stage.w / 2, gap = 10 * s, cw = Math.min(124 * s, (stage.w - 2 * 18 * s - gap * (packs.length - 1)) / packs.length), tw = packs.length * cw + (packs.length - 1) * gap, x0 = pcx - tw / 2;
      let py = stage.y + 10 * s;
      const lab = 'ALSO IN', ls = 12.5 * s, lw = ui.measure(lab, ls);
      ui.text(lab, pcx, py + 7 * s, { size: ls, align: 'center', grad: ['#fff8cf', '#ffc22e'], stroke: '#3a1a04', strokeW: 3 * s, still: true, tag: 'store:packs' });
      ctx.save(); ctx.strokeStyle = 'rgba(255,207,74,0.7)'; ctx.lineWidth = 1.5 * s; ctx.lineCap = 'round';
      for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(pcx + d * (lw / 2 + 8 * s), py + 7 * s); ctx.lineTo(pcx + d * (lw / 2 + 34 * s), py + 7 * s); ctx.stroke(); }
      ctx.restore();
      py += 18 * s;
      const TINT = (pk) => (/collector|coop/i.test(pk.key) ? ['#8a3cd0', '#3e1270', '#e9c6ff'] : /golden|premium/i.test(pk.key) ? ['#ffcf4a', '#b46a06', '#fff3c0'] : pk.usd ? ['#e23a5c', '#7a0620', '#ffc6d2'] : ['#f07a2a', '#8a2c06', '#ffd8b0']);
      packs.forEach((pk, i) => {
        const cx = x0 + i * (cw + gap), fy = calm ? 0 : Math.sin(t * 1.8 + i * 1.3) * 2 * s, y = py + fy, [c0, c1, rim] = TINT(pk), gold = c0 === '#ffcf4a';
        ui.roundRect(cx, y + 3 * s, cw, CH - 12 * s, 14 * s); ctx.fillStyle = 'rgba(10,4,20,0.4)'; ctx.fill();
        ui.roundRect(cx, y, cw, CH - 12 * s, 14 * s); const g = ctx.createLinearGradient(0, y, 0, y + CH - 12 * s); g.addColorStop(0, c0); g.addColorStop(1, c1); ctx.fillStyle = g; ctx.fill();
        ctx.lineWidth = 2 * s; ctx.strokeStyle = rim; ctx.stroke();
        if (!calm) { // the shine: a slanted band of light crossing the cards one after another
          const q = ((t * 0.32 - i * 0.12) % 1 + 1) % 1; if (q < 0.35) { const sx = cx - cw * 0.4 + (q / 0.35) * cw * 1.8; ctx.save(); ui.roundRect(cx, y, cw, CH - 12 * s, 14 * s); ctx.clip(); ctx.globalAlpha = 0.35; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(sx, y); ctx.lineTo(sx + 14 * s, y); ctx.lineTo(sx - 6 * s, y + CH); ctx.lineTo(sx - 20 * s, y + CH); ctx.closePath(); ctx.fill(); ctx.restore(); }
        }
        giftBox(ctx, cx + 17 * s, y + (CH - 12 * s) / 2, 22 * s, gold ? '#b3123a' : '#ffcf4a', gold ? '#ffe9a8' : '#fff', calm ? 0 : t + i);
        const nx = cx + 32 * s, nw = cw - 36 * s, words = wrapLines(ui, pk.name.replace(/^The /, ''), 12.5 * s, nw).slice(0, 2), ns = words.length > 1 ? 12.5 * s : 13.5 * s;
        words.forEach((l, j) => ui.text(l, nx, y + (CH - 12 * s) / 2 + (j - (words.length - 1) / 2) * ns * 1.15, { size: ns, color: gold ? '#4a1a00' : '#fff', stroke: gold ? 'rgba(255,248,200,0.8)' : 'rgba(30,6,20,0.85)', strokeW: 2.5 * s, maxW: nw, noRecord: true }));
        // the price, on a dark pill under the card's foot
        const cs = pk.coins ? fmtNum(pk.coins) : '', pr = pk.usd || cs, prS = 12.5 * s, pw = ui.measure(pr, prS) + (cs ? prS * 1.4 : 0) + 16 * s, ph = 20 * s, ppx = cx + cw / 2 - pw / 2, ppy = y + CH - 12 * s - ph * 0.45;
        ui.roundRect(ppx, ppy, pw, ph, ph / 2); ctx.fillStyle = '#1e0a10'; ctx.fill(); ctx.lineWidth = 1.5 * s; ctx.strokeStyle = '#ffcf4a'; ctx.stroke();
        if (cs) { drawCoin(ctx, ppx + 8 * s + prS * 0.5, ppy + ph / 2, prS * 0.5, t); ui.text(cs, ppx + 8 * s + prS * 1.4, ppy + ph / 2 + 0.5 * s, { size: prS, color: '#ffe27a', noRecord: true }); }
        else ui.text(pr, ppx + pw / 2, ppy + ph / 2 + 0.5 * s, { size: prS, align: 'center', color: '#ffe27a', noRecord: true });
        const r = { x: cx, y: py - 2 * s, w: cw, h: CH };
        ui.record(r, 'btn:tile:' + pk.key); ui.buttons.push({ id: 'tile:' + pk.key, ...r });
      });
    }
  }
  // the arrows at the stage's sides (the row turns one step)
  const az = 56 * s, ay = stage.y + stage.h * 0.5 - az / 2;
  if (ci > 0) ui.button('dial:prev', '', stage.x + P.pad * 0.6, ay, az, az, { kind: 'hud', icon: ICON.left, iconS: 1.3, round: az / 2 });
  if (ci < n - 1) ui.button('dial:next', '', stage.x + stage.w - P.pad * 0.6 - az, ay, az, az, { kind: 'hud', icon: ICON.right, iconS: 1.3, round: az / 2 });
  // the name and one line (they dim as the row passes between two items: the button never moves, only its label changes)
  const ta = calm ? 1 : clamp01(Math.abs(f - Math.round(f)) < 0.5 ? 1 - Math.abs(f - Math.round(f)) * 1.6 : 0.2);
  const ccx = col.x + col.w / 2;
  ctx.save(); ctx.globalAlpha *= ta;
  const P2 = it.perk, line = P2 ? P2.line : it.stLine || it.line || '', icW = P2 ? lineS * 1.5 : 0, lw = Math.min(ui.measure(line, lineS), col.w - 16 * s - icW);
  const LW = row2 ? wrapLines(ui, line, lineS, col.w - 16 * s).slice(0, 2) : [line], up = row2 && LW.length < 2 ? row2 : 0; // (one row: the name comes down to it, so the gap is always the same)
  ui.text(it.name, ccx, col.nameY + up, { size: nameS, align: 'center', maxW: col.w - 8 * s, color: '#fff', stroke: '#0e2460', strokeW: 4 * s, shadow: '#0e2460', shadowD: 2 * s, tag: 'store:stname' });
  if (P2) pictoPerk(ctx, P2.icon, ccx - (lw + icW) / 2 + lineS * 0.6, col.lineY, lineS * 1.2, t);
  LW.forEach((l, i) => ui.text(l, ccx + icW / 2, col.lineY - (LW.length - 1 - i) * lineS * 1.25, { size: lineS, align: 'center', maxW: col.w - 16 * s - icW, color: '#fff4e0', stroke: '#0e2460', strokeW: 3.5 * s, tag: 'store:stline' + (i || '') }));
  ctx.restore();
  const bw = Math.min(col.w - 2 * s, 340 * s), bx = ccx - bw / 2;
  const bb = bigButton(ui, ctx, it, bx, col.btnY, bw, btnH, s, t, st);
  // the dial, along the bottom edge
  const de = T < 0.7 ? outCubic((T - 0.14) / 0.3) : 1;
  const mine = (q) => !!q.owned;
  const D = drawDial(ui, ctx, items, Math.max(0, Math.min(n - 1, f)), OX + P.pad * 0.5, AW - P.pad, dialY, dialH, s, t, de, state.dpr || 2, mine, { glow: (it) => st.missed.includes(it.key), price: tab === 'boosters' ? null : (q) => q.cost, floor: H - 3 * s });
  R.gainDial = step / D.step; // a drag on the dial moves its thumbnails with the finger
  R.rect = { x: OX, y: stage.y, w: AW, h: bottom - stage.y }; R.rectX = [{ x: stage.x, y: stage.y, w: stage.w, h: stage.h }, { x: OX, y: dialY, w: AW, h: dialH + 8 * s }]; // where a sideways drag turns the row
  return { R, btn: { x: bx, y: col.btnY, w: bw, h: btnH }, item: it, dial: D };
}

// ---- each pack's own room behind the stage (mykee 10:51: "don't add a stale background ... celebratory or glory
// backgrounds for the packs, properly animated"): a still layer painted ONCE per pack and size (CSS px), plus a few
// moving things drawn live. Starter Nest: a sunrise over the farm, soft rays, drifting feathers. Unlock Everything:
// the road of worlds opening, slow rays in the ten worlds' colours, padlocks popping open. The Whole Coop: full glory,
// turning gold rays, a halo behind the pack, slow confetti, coins and sparkles rising. Calm: the still layer only.
const WORLD_COLS = ['#ee8a2a', '#3f9a4a', '#3c8fd0', '#8a5ad8', '#e2532a', '#5a72a8', '#c89a2a', '#1f9ad0', '#5a8a3a', '#4aa0e0'];
const PBACK = new Map();
function packBase(sku, w, h, cx, cy) {
  const key = `${Math.round(w)}x${Math.round(h)}x${Math.round(cx)}x${Math.round(cy)}`, e = PBACK.get(sku);
  if (e && e.key === key) return e.cv;
  if (typeof document === 'undefined') return null;
  const cv = (e && e.cv) || document.createElement('canvas'); cv.width = Math.max(1, Math.round(w)); cv.height = Math.max(1, Math.round(h));
  const c = cv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h);
  const R = Math.hypot(w, h);
  const rays = (n, col, wid, rot = 0) => { c.save(); c.translate(cx, cy); c.rotate(rot); c.fillStyle = col; c.beginPath(); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; c.moveTo(0, 0); c.arc(0, 0, R, a, a + wid); } c.fill(); c.restore(); };
  const glow = (r, c0, c1) => { const g = c.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, c0); g.addColorStop(1, c1); c.fillStyle = g; c.fillRect(0, 0, w, h); };
  if (sku === 'starter_nest') { // sunrise over the farm
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#5a7ad0'); g.addColorStop(0.45, '#f7a9a0'); g.addColorStop(0.75, '#ffd27a'); g.addColorStop(1, '#ffe7a8');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    glow(R * 0.45, 'rgba(255,244,200,0.9)', 'rgba(255,220,150,0)');
    rays(14, 'rgba(255,250,220,0.16)', 0.14, 0.1);
    c.fillStyle = '#ffe9a0'; c.beginPath(); c.arc(cx, cy + h * 0.1, Math.min(w, h) * 0.17, 0, Math.PI * 2); c.fill(); // the sun, half behind the hills
    c.fillStyle = '#7cc45a'; c.beginPath(); c.moveTo(0, h * 0.8); c.quadraticCurveTo(w * 0.3, h * 0.68, w * 0.62, h * 0.78); c.quadraticCurveTo(w * 0.85, h * 0.84, w, h * 0.74); c.lineTo(w, h); c.lineTo(0, h); c.fill();
    c.fillStyle = '#5fae45'; c.beginPath(); c.moveTo(0, h * 0.88); c.quadraticCurveTo(w * 0.45, h * 0.8, w, h * 0.9); c.lineTo(w, h); c.lineTo(0, h); c.fill();
  } else if (sku === 'eggscape_premium') { // the road of worlds opening
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#24185a'); g.addColorStop(1, '#3a2a7a'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    glow(R * 0.5, 'rgba(255,255,255,0.35)', 'rgba(255,255,255,0)');
  } else { // The Whole Coop: royal red and gold
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#5a1240'); g.addColorStop(0.55, '#8a2a2a'); g.addColorStop(1, '#a2541a'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    glow(R * 0.55, 'rgba(255,214,90,0.85)', 'rgba(255,170,40,0)');
    // the halo behind the pack: a soft gold ring
    c.save(); c.translate(cx, cy); c.scale(1, 0.62); const hr = Math.min(w, h) * 0.42; const hg = c.createRadialGradient(0, 0, hr * 0.72, 0, 0, hr * 1.12); hg.addColorStop(0, 'rgba(255,240,170,0)'); hg.addColorStop(0.5, 'rgba(255,240,170,0.55)'); hg.addColorStop(1, 'rgba(255,240,170,0)'); c.fillStyle = hg; c.beginPath(); c.arc(0, 0, hr * 1.12, 0, Math.PI * 2); c.fill(); c.restore();
  }
  // the bottom fades into the shop's room (the list under the carousel)
  c.globalCompositeOperation = 'destination-out'; const fg = c.createLinearGradient(0, h * 0.86, 0, h); fg.addColorStop(0, 'rgba(0,0,0,0)'); fg.addColorStop(1, 'rgba(0,0,0,1)'); c.fillStyle = fg; c.fillRect(0, h * 0.86, w, h * 0.14); c.globalCompositeOperation = 'source-over';
  PBACK.set(sku, { cv, key });
  return cv;
}
const hash01 = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
// the live part of a pack's room, a = its weight in the cross-fade
function packLive(ctx, sku, x, y, w, h, cx, cy, t, s, a, calm) {
  if (calm || a < 0.02) return;
  const R = Math.hypot(w, h);
  ctx.save(); ctx.globalAlpha *= a;
  if (sku === 'starter_nest') { // feathers drifting down, a sparkle now and then
    for (let i = 0; i < 7; i++) {
      const sp = 0.05 + hash01(i, 1) * 0.04, ph = (t * sp + hash01(i, 2)) % 1, fx = x + w * hash01(i, 3) + Math.sin(t * 1.3 + i) * 18 * s, fy = y + ph * h * 0.85;
      ctx.save(); ctx.translate(fx, fy); ctx.rotate(Math.sin(t * 1.7 + i * 2) * 0.7); ctx.globalAlpha *= Math.sin(ph * Math.PI);
      ctx.fillStyle = '#fffaf0'; ctx.beginPath(); ctx.ellipse(0, 0, 9 * s, 3.4 * s, 0, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = 'rgba(200,160,110,0.7)'; ctx.lineWidth = 1 * s; ctx.beginPath(); ctx.moveTo(-9 * s, 0); ctx.lineTo(9 * s, 0); ctx.stroke(); ctx.restore();
    }
    for (let i = 0; i < 3; i++) sparkle(ctx, cx + Math.cos(i * 2.2) * w * 0.32, cy - h * 0.2 + Math.sin(i * 1.7) * h * 0.12, 6 * s, Math.max(0, Math.sin(t * 1.6 + i * 2.1)));
  } else if (sku === 'eggscape_premium') { // rays in the worlds' colours, turning slowly; padlocks popping open
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 0.12);
    for (let i = 0; i < 10; i++) { const an = (i / 10) * Math.PI * 2; ctx.fillStyle = WORLD_COLS[i]; ctx.globalAlpha = a * 0.3; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R, an, an + 0.32); ctx.fill(); }
    ctx.restore(); ctx.globalAlpha = a;
    for (let i = 0; i < 4; i++) {
      const per = 2.6, ph = ((t + i * per / 4) % per) / per, k = Math.floor((t + i * per / 4) / per), px = x + w * (0.12 + 0.76 * hash01(i, k)), py = y + h * (0.1 + 0.6 * hash01(i + 9, k));
      if (Math.abs(px - cx) < w * 0.22 && Math.abs(py - cy) < h * 0.25) continue; // never over the pack
      const pop = ph < 0.25 ? backOut(ph / 0.25) : 1, fade = ph > 0.7 ? 1 - (ph - 0.7) / 0.3 : 1;
      ctx.save(); ctx.globalAlpha = a * fade; ctx.translate(px, py); ctx.scale(pop, pop); drawPart(ctx, 'levels', 0, 0, 34 * s, t); ctx.restore();
      if (ph < 0.3) sparkle(ctx, px + 12 * s, py - 12 * s, 8 * s * (1 - ph / 0.3), 1);
    }
  } else { // The Whole Coop: gold rays turning, confetti falling, coins and sparkles rising
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 0.18); ctx.fillStyle = 'rgba(255,236,150,0.22)'; ctx.beginPath();
    for (let i = 0; i < 14; i++) { const an = (i / 14) * Math.PI * 2; ctx.moveTo(0, 0); ctx.arc(0, 0, R, an, an + 0.16); } ctx.fill(); ctx.restore();
    const CF = ['#ffd23f', '#e8402e', '#3cb043', '#3a80ea', '#c77dff', '#fff4c0'];
    for (let i = 0; i < 20; i++) {
      const sp = 0.06 + hash01(i, 4) * 0.05, ph = (t * sp + hash01(i, 5)) % 1, fx = x + w * hash01(i, 6) + Math.sin(t * 1.1 + i) * 14 * s, fy = y + ph * h * 0.9;
      ctx.save(); ctx.translate(fx, fy); ctx.rotate(t * (1 + hash01(i, 7) * 2) + i); ctx.scale(1, Math.cos(t * 3 + i)); ctx.fillStyle = CF[i % CF.length]; ctx.globalAlpha = a * Math.min(1, Math.sin(ph * Math.PI) * 2); ctx.fillRect(-4 * s, -2.5 * s, 8 * s, 5 * s); ctx.restore();
    }
    for (let i = 0; i < 6; i++) { // coins rising past the pack
      const ph = (t * 0.12 + hash01(i, 8)) % 1, fx = x + w * (i < 3 ? 0.06 + 0.1 * hash01(i, 9) : 0.84 + 0.1 * hash01(i, 9)), fy = y + h * (0.85 - ph * 0.8);
      ctx.save(); ctx.globalAlpha = a * Math.sin(ph * Math.PI); drawCoin(ctx, fx, fy, 9 * s, t + i); ctx.restore();
    }
    for (let i = 0; i < 4; i++) sparkle(ctx, cx + Math.cos(i * 1.6 + 0.5) * w * 0.36, cy + Math.sin(i * 1.6 + 0.5) * h * 0.3, 9 * s, Math.max(0, Math.sin(t * 2 + i * 1.7)));
  }
  ctx.restore();
}
// the rooms of the packs around the row's position fc, over the block (x, y, w, h); (cx, cy): the stage's centre
function packRooms(ctx, skus, fc, x, y, w, h, cx, cy, t, s, calm) {
  const i0 = Math.max(0, Math.min(skus.length - 1, Math.floor(fc))), i1 = Math.min(skus.length - 1, i0 + 1), a = clamp01(fc - i0);
  const b0 = packBase(skus[i0], w, h, cx - x, cy - y), b1 = i1 !== i0 && a > 0.001 ? packBase(skus[i1], w, h, cx - x, cy - y) : null;
  if (b0) { ctx.save(); ctx.globalAlpha *= b1 ? 1 : 1; ctx.drawImage(b0, x, y, w, h); ctx.restore(); }
  if (b1) { ctx.save(); ctx.globalAlpha *= a; ctx.drawImage(b1, x, y, w, h); ctx.restore(); }
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h * 0.9); ctx.clip();
  packLive(ctx, skus[i0], x, y, w, h, cx, cy, t, s, i1 !== i0 ? 1 - a : 1, calm);
  if (i1 !== i0) packLive(ctx, skus[i1], x, y, w, h, cx, cy, t, s, a, calm);
  ctx.restore();
}
// ---- Featured: the one-time packs round The Whole Coop (mykee: "optimize for 4.99", "easy to compare")
export const PACK_ROW = ['starter_nest', 'eggscape_collector', 'eggscape_premium']; // the Coop opens in the centre
// 0.8.23 THE PACK, LAID OUT (mykee 17:23: "congested ... spread the animation over the whole screen so the player
// understands what he gets ... fix it for all the packs"; the Featured page "serene, full screen"). The pile of hens on
// eggs and the strip of seven cream tiles under it are gone. A pack is now ROWS over its whole stage, nothing on top of
// anything: the hero row (the open padlock for every level, the Golden Hen with her egg or the pack's outfit, the
// coins), then the outfits, the eggs, the chicks. Each group stands on its own pool of light with its real count on a
// badge under it (counted from bundleParts). The packs still compare at a glance: a smaller pack simply has fewer
// rows, drawn larger. The pieces pop in one after another when a pack settles, then breathe. Calm: still.
const PACK_HENS = ['pirate', 'royal', 'santa', 'elf', 'cocoa', 'snowy'], PACK_EGGS = ['galaxy', 'thunder', 'lava', 'pearl', 'robot', 'dino', 'candy'];
const pickOf = (pref, have, n) => [...pref.filter((k) => have.includes(k)), ...have.filter((k) => !pref.includes(k))].slice(0, n);
// a pack's rows: [[group...]...]; a group: { n: its badge ('' = none), items: [{ w, h (in row heights), draw(ctx, cx, feetY, H, t) }] }
function packRowsOf(sku, wide) {
  const B = bundleParts(sku), rows = [];
  const outfits = B.hens.filter((h) => h !== 'golden'), eggs = B.eggs.filter((e) => e !== 'golden'), ch = B.chicks.filter((c) => CHICK_IDS.includes(c)), pc = B.chicks.filter((c) => !CHICK_IDS.includes(c));
  const hen = (id, k) => ({ w: 1.02 * k, h: k, draw: (c, cx, fy, H, t) => drawHenSkinPreview(c, id, cx, fy - H * k * 0.5, H * k, t) });
  const egg = (id, k) => ({ w: 0.5 * k, h: 0.66 * k, draw: (c, cx, fy, H, t) => drawSkinPreview(c, id, cx, fy - H * k * 0.33, H * k * 0.66, t) });
  const tok = (id, k) => ({ w: 0.6 * k, h: 0.62 * k, draw: (c, cx, fy, H, t) => drawStrikeToken(c, id, cx, fy - H * k * 0.31, H * k * 0.28, t, true) });
  const hero = [];
  if (B.premium) { // 2026-12-05 (mykee 13:58): Unlock Everything and The Whole Coop open on the card's own hero (drawCoopHero): the
    // pack's hens apart and alive, its eggs circling them (Unlock Everything: the Golden Hen and her golden egg);
    // under it what else is inside: every level open and the coins, then (the Coop) the chicks with their counts
    const CH = coopHeroOf(sku), wide3 = CH.hens.length > 1 ? 1.95 : 1.5; // (the box that lets the hens grow as tall as wide allows)
    const top = [{ n: '', key: 'coop', items: [{ w: wide3, h: 1, orbit: true, draw: (c, cx, fy, H, t, age, calm) => drawCoopHero(c, CH, cx, fy - H * 0.5, H * wide3, H, t, age, calm, 'pk:' + sku) }] }];
    top.hero = 2;
    rows.push(top);
    const side = [{ n: '', key: 'levels', items: [{ w: 0.56, h: 0.6, draw: (c, cx, fy, H, t) => drawPart(c, 'levels', cx, fy - H * 0.3, H * 0.62, t) }] }];
    if (B.coins) side.push({ n: fmtNum(B.coins), key: 'coins', items: [{ w: 0.74, h: 0.6, draw: (c, cx, fy, H, t) => coinPile(c, cx, fy - H * 0.3, H * 0.92, 5, t) }] });
    rows.push(side);
    if (!CH.chicks.length) {
      const cr = [];
      if (ch.length) cr.push({ n: 'x' + ch.length, key: 'chicks', items: ch.slice(0, 6).map((id) => tok(id, 1.15)) });
      if (pc.length) cr.push({ n: 'x' + pc.length, key: 'chicks9', items: pc.slice(0, 3).map((id) => tok(id, 1.15)) });
      if (cr.length) rows.push(cr);
    }
    if (wide && rows.length > 2) { const m = [rows[0], [...rows[1], ...rows[2]]]; m[0].hero = 2; return m; } // (a low wide stage: the hero keeps its own row, the rest share one)
    return rows;
  }
  const one = outfits.length < 3; // a pack with one outfit: she is the hero
  if (B.premium) hero.push({ n: '', key: 'golden', items: [hen('golden', 1), egg('golden', 0.62)] });
  else if (one && outfits.length) hero.push({ n: '', key: 'hen', items: outfits.map((id) => hen(id, 1)) });
  if (B.coins) hero.push({ n: fmtNum(B.coins), key: 'coins', items: [{ w: 0.74, h: 0.6, draw: (c, cx, fy, H, t) => coinPile(c, cx, fy - H * 0.3, H * 0.92, 5, t) }] });
  rows.push(hero);
  if (!one && outfits.length) rows.push([{ n: 'x' + outfits.length, key: 'hens', items: pickOf(PACK_HENS, outfits, wide ? 3 : 4).map((id) => hen(id, 0.92)) }]);
  if (eggs.length > 1) rows.push([{ n: 'x' + eggs.length, key: 'eggs', items: pickOf(PACK_EGGS, eggs, wide ? 4 : 6).map((id) => egg(id, 1.2)) }]);
  else if (eggs.length) hero.splice(hero.length - 1, 0, { n: '', key: 'egg', items: eggs.map((id) => egg(id, 0.8)) });
  const cr = [];
  if (ch.length) cr.push({ n: 'x' + ch.length, key: 'chicks', items: ch.slice(0, 6).map((id) => tok(id, 1.15)) });
  if (pc.length) cr.push({ n: 'x' + pc.length, key: 'chicks9', items: pc.slice(0, 3).map((id) => tok(id, 1.15)) });
  if (cr.length) rows.push(cr);
  if (rows.length <= 2 && hero.length > 1 && !wide) { // a small pack: the hero stands alone, large; the padlock and the coins get the last row
    const side = hero.filter((g) => g.key === 'levels' || g.key === 'coins'); rows[0] = hero.filter((g) => !side.includes(g)); rows.push(side);
  }
  rows[0].hero = 1;
  if (wide && rows.length > 2) { // a low wide stage: two rows side by side at a time
    const m = []; for (let k = 0; k < rows.length; k += 2) m.push([...rows[k], ...(rows[k + 1] || [])]);
    return m;
  }
  return rows;
}
const GAP_IN = 0.1, GAP_GRP = 0.42; // between the pieces of a group, between two groups (in row heights)
const rowUnits = (row) => row.reduce((a, g, k) => a + g.items.reduce((b, it) => b + it.w, 0) + (g.items.length - 1) * GAP_IN + (k ? GAP_GRP : 0), 0);
// the pack `sku` over the stage (x, y, w, h), its centre at cx; age: seconds since it settled in the ring; rec: this is
// the centred pack (its badges are text for the layout check). Returns the rect it fills.
function drawPackScene(ui, ctx, sku, cx, y, w, h, s, t, age, calm, rec) {
  const badge = 24 * s, availW = w * 0.94;
  const fit = (rows) => { const wt = rows.map((row) => (row.hero === 2 ? 1.7 : row.hero ? 1.35 : 1)), wsum = wt.reduce((a, b) => a + b, 0); return rows.map((row, r) => Math.min((h * wt[r] / wsum - badge) * (row.hero === 2 ? 0.95 : 0.82), availW / rowUnits(row), w * (row.hero === 2 ? 0.6 : 0.46))); }; // the hero's row is the tallest
  // tall (a row for each kind) or two kinds to a row: whichever draws its smallest piece larger on this stage
  let rows = packRowsOf(sku, false), HS = fit(rows);
  if (rows.length > 2) { const r2 = packRowsOf(sku, true), H2 = fit(r2); if (Math.min(...H2) > Math.min(...HS) * 1.1) { rows = r2; HS = H2; } }
  const n = rows.length;
  const used = HS.reduce((a, H) => a + H + badge, 0), gap = Math.min((h - used) / (n + 1), 60 * s), top = y + (h - used - gap * (n - 1)) / 2;
  let yy = top, idx = 0, x0 = cx, x1 = cx;
  rows.forEach((row, r) => {
    const H = HS[r], fy = yy + H, tw = rowUnits(row) * H;
    let xx = cx - tw / 2;
    x0 = Math.min(x0, xx); x1 = Math.max(x1, xx + tw);
    row.forEach((g, k) => {
      if (k) xx += GAP_GRP * H;
      const gw = (g.items.reduce((b, it) => b + it.w, 0) + (g.items.length - 1) * GAP_IN) * H, gcx = xx + gw / 2;
      // the pool of light the group stands on
      ctx.save(); ctx.translate(gcx, fy); ctx.scale(1, 0.22); const pg = ctx.createRadialGradient(0, 0, 0, 0, 0, gw * 0.62); pg.addColorStop(0, 'rgba(255,255,255,0.42)'); pg.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(0, 0, gw * 0.62, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      let pop = 1;
      g.items.forEach((it, q) => {
        const el = age - 0.08 - idx * 0.045; idx++;
        pop = calm || el > 0.4 ? 1 : el <= 0 ? 0 : backOut(el / 0.32);
        const ix = xx + it.w * H / 2, bob = calm ? 0 : Math.sin(t * 1.5 + idx * 1.3) * H * 0.018;
        if (it.orbit) it.draw(ctx, ix, fy, H, t, age, calm); // (the hero hops in and spins on its own)
        else if (pop > 0.01) {
          ctx.save(); ctx.fillStyle = 'rgba(30,10,50,0.2)'; ctx.beginPath(); ctx.ellipse(ix, fy, it.w * H * 0.36 * pop, H * 0.035, 0, 0, Math.PI * 2); ctx.fill();
          ctx.translate(ix, fy); ctx.scale(pop, pop); ctx.translate(-ix, -fy);
          it.draw(ctx, ix, fy - H * 0.03 + bob, H, t + q * 0.8 + r);
          ctx.restore();
        }
        xx += (it.w + (q < g.items.length - 1 ? GAP_IN : 0)) * H;
      });
      if (g.n && pop > 0.5) { ctx.save(); ctx.globalAlpha *= clamp01(pop); countBadge(ui, ctx, g.n, gcx, fy + badge * 0.56, s * 1.25, rec ? 'store:pk:' + g.key : null, rec ? 'store:stage:' + sku : null); ctx.restore(); }
    });
    yy += H + badge + gap;
  });
  return { x: x0, y: top, w: x1 - x0, h: yy - gap - top };
}
// the packs' stage, compare strip, name, line, button and dial inside the block (x, y, w, h) of the Featured list
// the pack block's layout (the list draws it; the page's room needs the same stage centre a little earlier)
function packLay(x, y, w, h, s, land) {
  const dialH = (land ? 80 : 100) * s, btnH = (land ? 56 : 62) * s, nameS = (land ? 22 : 26) * s, lineS = (land ? 13.5 : 15) * s;
  const dialY = y + h - dialH;
  let stage, col;
  if (!land) {
    const btnY = dialY - 14 * s - btnH, lineY = btnY - 16 * s - lineS * 0.6, nameY = lineY - lineS * 0.6 - 8 * s - nameS * 0.55;
    stage = { x, y, w, h: nameY - nameS * 0.7 - 8 * s - y }; col = { x, w, nameY, lineY, btnY };
  } else {
    const sw = w * 0.56, cw2 = w - sw - 10 * s;
    const btnY = dialY - 8 * s - btnH, lineY = btnY - 14 * s - lineS * 0.6, nameY = lineY - lineS * 0.6 - 8 * s - nameS * 0.55;
    stage = { x, y, w: sw, h: dialY - y }; col = { x: x + sw + 10 * s, w: cw2, nameY, lineY, btnY };
  }
  return { dialH, btnH, nameS, lineS, dialY, stage, col, scx: stage.x + stage.w / 2, scy: stage.y + stage.h * 0.52 };
}
function drawPackBlock(ui, ctx, skus, x, y, w, h, s, t, st, state, land, T, OX, AW, roomDone) {
  const n = skus.length, R = state.car || CAR0, calm = ui.calm;
  const keyNow = 'deals:' + skus.join();
  const PST = Math.round((land ? w * 0.46 : w) * 0.95); // one pack = the stage's slide
  if (R.key !== keyNow) { const k0 = Math.max(0, skus.indexOf('eggscape_collector')); R.key = keyNow; R.v = 0; R.tgt = null; R.goto = null; R.go = 0; R.at = k0; R.popT = t; R.y = k0 * PST; }
  if (R.step && R.step !== PST) { R.y = (R.y / R.step) * PST; if (R.tgt != null) R.tgt = (R.tgt / R.step) * PST; }
  carStep(R, n, PST, t, !!state.carHeld, calm);
  const f = Math.max(-0.45, Math.min(n - 0.55, R.y / PST)), fc = Math.max(0, Math.min(n - 1, f)), ci = Math.max(0, Math.min(n - 1, Math.round(f))), sku = skus[ci];
  const items = skus.map((k) => ({ key: 'iap:' + k, owned: false, icon: (c, cx, cy, it, tt) => drawBanner(c, k, cx, cy, it * 0.96, it * 0.7, tt, st.wallet) }));
  const { dialH, btnH, nameS, lineS, dialY, stage, col } = packLay(x, y, w, h, s, land);
  // the stage: the pack laid out over all of it (drawPackScene), sliding with the row
  const scx = stage.x + stage.w / 2, scy = stage.y + stage.h * 0.52, coopW = skus.reduce((a, k, i) => a + (k === 'eggscape_collector' ? clamp01(1 - Math.abs(i - fc)) : 0), 0);
  if (!roomDone) packRooms(ctx, skus, fc, 0, y, AW + 2 * OX, h, scx, scy, t, s, calm); // (edge to edge; the page paints it full screen when it can) // each pack's own room, cross-fading with the row
  const pe = T < 0.6 ? clamp01((T - 0.1) / 0.32) : 1, age = calm ? 9 : Math.min(t - (R.popT || -9), T - 0.2), slide = PST;
  const tagH = 15 * s * 1.45 + 10 * s, sy = stage.y + tagH, sh = stage.h - tagH; // (the room over the scene: the Coop's one badge)
  let SR = null;
  ctx.save(); ctx.beginPath(); ctx.rect(OX, stage.y - 20 * s, land ? stage.x + stage.w - OX : AW, stage.h + 20 * s); ctx.clip();
  for (let i = 0; i < n; i++) {
    const d = i - f; if (Math.abs(d) >= 1) continue;
    ctx.save(); if (pe < 1) ctx.globalAlpha *= clamp01(pe * 3);
    const X = scx + d * slide, kz = 1 - 0.1 * Math.abs(d); ctx.translate(X, scy); ctx.scale(kz, kz); ctx.translate(-X, -scy);
    const r1 = drawPackScene(ui, ctx, skus[i], X, sy, stage.w, sh, s, t + i, i === ci ? age : 9, calm, i === ci && Math.abs(d) < 0.04);
    if (i === ci) SR = { x: r1.x - d * slide, y: r1.y, w: r1.w, h: r1.h };
    ctx.restore();
  }
  ctx.restore();
  if (SR) { ui.record(SR, 'store:stage:' + sku); ui.buttons.push({ id: 'tile:iap:' + sku, ...SR }); } // the art: what is inside, in its sheet
  // the one badge: "Best value" on the Coop (true: it holds all of Unlock Everything and more), over its scene
  if (coopW > 0.05) { ctx.save(); ctx.globalAlpha *= coopW; const ps = 15 * s, pw = ui.measure('Best value', ps) + 14 * s; pill(ui, ctx, 'Best value', scx - pw / 2 + (skus.indexOf('eggscape_collector') - f) * slide, stage.y + 2 * s, ps, '#e8402e', 'store:tag:best', s); ctx.restore(); }
  // the name with the row's arrows at its sides (thumb level, clear of the scene), the value line (bundleValue: priced from the tables), the button
  const ta = calm ? 1 : clamp01(1 - Math.abs(f - Math.round(f)) * 1.6), ccx = col.x + col.w / 2;
  const az = Math.max(44, 48 * s), ay = col.nameY + (col.lineY - col.nameY) * 0.4 - az / 2;
  if (ci > 0) ui.button('dial:prev', '', col.x + 2 * s, ay, az, az, { kind: 'hud', icon: ICON.left, iconS: 1.3, round: az / 2 });
  if (ci < n - 1) ui.button('dial:next', '', col.x + col.w - 2 * s - az, ay, az, az, { kind: 'hud', icon: ICON.right, iconS: 1.3, round: az / 2 });
  const nameW = col.w - 2 * (az + 10 * s);
  ctx.save(); ctx.globalAlpha *= Math.max(0.2, ta);
  ui.text(IAP[sku].name, ccx, col.nameY, { size: nameS, align: 'center', maxW: nameW, color: '#fff', stroke: '#0e2460', strokeW: 4 * s, shadow: '#0e2460', shadowD: 2 * s, tag: 'store:stname' });
  ui.text('Worth ' + fmtNum(bundleValue(sku)) + ' coins', ccx, col.lineY, { size: lineS, align: 'center', maxW: nameW, color: '#fff', stroke: '#0e2460', strokeW: 3.5 * s, tag: 'store:stline' });
  ctx.restore();
  const it = iapItem(sku, st, { big: true }), bwid = Math.min(col.w - 2 * s, 340 * s);
  ui.button(it.btn.id, it.btn.label, ccx - bwid / 2, col.btnY, bwid, btnH, { kind: sku === 'eggscape_collector' ? 'gold' : 'primary', size: 26 * s, shimmer: true });
  const de = T < 0.7 ? outCubic((T - 0.14) / 0.3) : 1;
  const DD = drawDial(ui, ctx, items, fc, OX + 8 * s, AW - 16 * s, dialY, dialH, s, t, de, state.dpr || 2, () => false);
  R.gainDial = PST / DD.step;
  R.rectX = [{ x: OX, y: stage.y, w: land ? stage.w : AW, h: stage.h }, { x: OX, y: dialY, w: AW, h: dialH }];
  return { btn: { x: ccx - bwid / 2, y: col.btnY, w: bwid, h: btnH } };
}

// ---- 2026-12-09 FEATURED A (mykee 10:53 picked option A; 11:00 the packs' contents and names; 11:05 his prices; 11:12
// "value for money, careful buyers"). The carousel of packs is gone from Featured: ONE hero card, The Whole Coop (its
// hens alive with the eggs orbiting them, BEST VALUE on its top edge, a check for each thing inside, the honest
// "bought one by one" coin sum struck through beside its price), the "$1 more" line under it, then the Golden Pass and
// the Starter Nest side by side, each with its own hens and eggs orbiting (the looks it holds, as pictures) and its
// lines. Tapping a card shows what is inside (its sheet); the price buttons buy. Everything counted from the tables.
const FEAT_SMALL = ['eggscape_premium', 'starter_nest'];
const FEAT_ART = { eggscape_premium: { hens: ['pirate', 'golden', 'firefighter'], eggs: ['golden', 'galaxy', 'thunder', 'lava'], chicks: [] }, starter_nest: { hens: ['farmer', 'cocoa', 'skier'], eggs: ['speckled', 'dino', 'striped', 'gator'], chicks: [] } };
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
function featLines(sku) {
  const B = bundleParts(sku), all = (n, of, word) => (n >= of ? 'All ' + n + ' ' + word : n + ' ' + word);
  const nH = HEN_SKIN_ORDER.length - 1, nE = SKIN_ORDER.length - 1, nC = Object.keys(CHICK_PRICES).length; // (classic is everyone's)
  const L = [];
  if (B.premium) L.push('No ad breaks', 'Every level open');
  if (sku === 'eggscape_collector') L.push(all(B.hens.length, nH, 'outfits'), all(B.eggs.length, nE, 'eggs'), all(B.chicks.length, nC, 'power chicks'));
  else { L.push(B.hens.length + ' outfits, ' + B.eggs.length + ' eggs'); if (B.chicks.length) L.push(B.chicks.length + ' power chicks'); }
  if (B.coins) L.push(fmtNum(B.coins) + ' coins');
  if (B.boosts) L.push(B.boosts + ' of every boost');
  if (B.charges && sku !== 'eggscape_premium') L.push(plural(B.charges, 'Chick Charge', 'Chick Charges'));
  return L;
}
// the hero's step up from the Golden Pass, counted from the tables ("$1 more" only where both prices are in dollars)
function featUpLine(st, owned) {
  const A = bundleParts(PREMIUM), B = bundleParts('eggscape_collector');
  const dh = B.hens.length - A.hens.length, de = B.eggs.length - A.eggs.length, dc = B.chicks.length - A.chicks.length;
  const what = [dh > 0 && dh + ' more outfits', de > 0 && de + ' more eggs', dc > 0 && dc + ' rare chicks'].filter(Boolean);
  const list = what.length > 1 ? what.slice(0, -1).join(', ') + ' and ' + what[what.length - 1] : what[0] || '';
  if (owned) return 'Adds to your Golden Pass: ' + list;
  const pa = String(st.price(PREMIUM)), pb = String(st.price('eggscape_collector'));
  const d = IAP.eggscape_collector.usd - IAP[PREMIUM].usd;
  return (pa.startsWith('$') && pb.startsWith('$') ? 'Only $' + (Math.round(d * 100) / 100).toString() + ' more than the Golden Pass: ' : 'One step up from the Golden Pass: ') + list;
}
function featCheck(ctx, x, y, r) {
  ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = '#2fa84a'; ctx.fill();
  ctx.lineWidth = r * 0.18; ctx.strokeStyle = 'rgba(10,60,20,0.55)'; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - r * 0.45, y + r * 0.02); ctx.lineTo(x - r * 0.12, y + r * 0.36); ctx.lineTo(x + r * 0.5, y - r * 0.36);
  ctx.lineWidth = r * 0.3; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.restore();
}
// the layout of the whole block (heights first: the list needs them before it draws)
function featLay(skus, w, s, wide) {
  const hero = skus.includes('eggscape_collector'), small = FEAT_SMALL.filter((k) => skus.includes(k));
  const L = { hero, small, tagH: 28 * s, pad: 14 * s };
  const hl = featLines('eggscape_collector').length, perkR = Math.ceil(hl / 2);
  L.side = wide && w >= 560 * s; // a wide screen: the hero's art on the left, its words on the right
  if (hero) {
    L.artH = L.side ? Math.min(300 * s, w * 0.3) : Math.max(150 * s, Math.min(230 * s, w * 0.52));
    L.perkH = perkR * 25 * s;
    L.btnH = 58 * s;
    L.chickH = 40 * s; // the nine power chicks it holds, as pictures (mykee 11:25: show WHICH chicks)
    L.wordsH = 34 * s + 22 * s + 10 * s + L.perkH + L.chickH + 10 * s + L.btnH;
    L.heroH = L.tagH / 2 + L.pad + (L.side ? Math.max(L.artH, L.wordsH) : L.artH + 6 * s + L.wordsH) + L.pad + 5 * s;
    L.upH = small.length || true ? 46 * s : 0;
  } else { L.heroH = 0; L.upH = 0; }
  L.cols = small.length > 1 && (w - 12 * s) / 2 >= 160 * s ? small.length : 1;
  L.cw = L.cols > 1 ? (w - 12 * s) / 2 : w;
  L.horiz = L.cw >= 330 * s; // a single card over the whole width: its art on the left
  const nl = Math.max(0, ...small.map((k) => featLines(k).length));
  L.lineH = 20 * s;
  L.sArt = L.horiz ? Math.min(170 * s, L.cw * 0.38) : Math.max(92 * s, Math.min(120 * s, L.cw * 0.62));
  L.sBtn = 46 * s;
  const chickRow = (k) => (bundleParts(k).chicks.length ? 34 * s : 0);
  const cardH = (n, k) => { const words = 26 * s + 6 * s + n * L.lineH + (k ? chickRow(k) : Math.max(0, ...small.map(chickRow))); return L.tagH / 2 + 12 * s + (L.horiz ? Math.max(L.sArt, words) : L.sArt + 6 * s + words) + 10 * s + L.sBtn + 12 * s + 4 * s; };
  L.smallH = small.length ? cardH(nl) : 0;
  L.hs = small.map((k) => (L.cols > 1 ? L.smallH : cardH(featLines(k).length, k))); // (side by side they share one height; stacked, each its own)
  L.ys = []; let acc = 0; L.hs.forEach((h, i) => { L.ys.push(L.cols > 1 ? 0 : acc); acc += h + 12 * s; });
  L.rows = L.cols > 1 ? (small.length ? 1 : 0) : small.length;
  L.h = L.heroH + L.upH + (small.length ? (L.cols > 1 ? L.smallH : acc - 12 * s) + (hero ? 4 * s : 0) : 0);
  return L;
}
// a card's own body (not the wooden frame: mykee, no cream). 2026-12-09 (mykee: "why violet? ... a colour that makes
// them pay"): the Coop rich gold (the warmest thing on the page), the Golden Pass sky blue, the Starter coral; the buy
// buttons stay green everywhere
const FEAT_TONE = {
  gold: { lip: '#9a5a06', top: '#ffe682', mid: '#ffc93c', bot: '#f39b1d', edge: '#fff3b8', ink: '#7a3a00', glow: ['rgba(255,255,235,0.85)', 'rgba(255,240,180,0)'] },
  sky: { lip: '#16508f', top: '#8fd8ff', mid: '#4fb2f5', bot: '#2a86dc', edge: 'rgba(255,255,255,0.8)', ink: '#0d3a73', glow: ['rgba(255,255,255,0.7)', 'rgba(220,240,255,0)'] },
  coral: { lip: '#a33a1c', top: '#ffb08a', mid: '#ff8a5c', bot: '#f0603a', edge: 'rgba(255,240,225,0.85)', ink: '#7a2410', glow: ['rgba(255,250,235,0.7)', 'rgba(255,220,200,0)'] },
};
const toneOf = (sku) => (sku === 'eggscape_collector' ? 'gold' : sku === 'starter_nest' ? 'coral' : 'sky');
function featCard(ui, ctx, x, y, w, h, s, tone, t, glowA) {
  const r = 22 * s, lip = 5 * s, K = FEAT_TONE[tone] || FEAT_TONE.sky;
  ctx.save();
  ctx.fillStyle = 'rgba(4,14,40,0.35)'; ui.roundRect(x, y + lip + 3 * s, w, h - lip, r); ctx.fill();
  ui.roundRect(x, y, w, h, r); ctx.fillStyle = K.lip; ctx.fill(); // the lip
  const g = ctx.createLinearGradient(0, y, 0, y + h - lip);
  g.addColorStop(0, K.top); g.addColorStop(0.5, K.mid); g.addColorStop(1, K.bot);
  ui.roundRect(x, y, w, h - lip, r); ctx.fillStyle = g; ctx.fill();
  ctx.lineWidth = 2.5 * s; ctx.strokeStyle = K.edge; ui.roundRect(x + 1.5 * s, y + 1.5 * s, w - 3 * s, h - lip - 3 * s, r - 1.5 * s); ctx.stroke();
  if (glowA > 0.01) { ctx.globalAlpha *= glowA; ctx.lineWidth = 5 * s; ctx.strokeStyle = '#fff6c0'; ui.roundRect(x - 2 * s, y - 2 * s, w + 4 * s, h + 4 * s, r + 2 * s); ctx.stroke(); }
  ctx.restore();
}
// the light the hens stand in
function featGlow(ctx, cx, cy, rw, rh, tone) {
  const K = FEAT_TONE[tone === true ? 'gold' : tone] || FEAT_TONE.sky;
  ctx.save(); ctx.translate(cx, cy); ctx.scale(1, rh / rw);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rw); g.addColorStop(0, K.glow[0]); g.addColorStop(1, K.glow[1]);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, rw, 0, Math.PI * 2); ctx.fill(); ctx.restore();
}
function featTag(ui, ctx, str, cx, y, s, col, tag) {
  const ps = 15 * s, pw = ui.measure(str, ps) + 26 * s, ph = 28 * s;
  ctx.save(); ui.roundRect(cx - pw / 2, y - ph / 2, pw, ph, ph / 2); ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 2 * s; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke(); ctx.restore();
  ui.text(str, cx, y + 0.5 * s, { size: ps, align: 'center', color: '#fff', stroke: 'rgba(60,0,0,0.6)', strokeW: 3 * s, tag });
}
function drawFeatA(ui, ctx, skus, x, y, w, s, t, st, T, mark, wide) {
  const L = featLay(skus, w, s, wide), calm = ui.calm, age = calm ? 9 : T;
  const pop = (d) => (calm ? 1 : backOut((T - d) / 0.42)), fade = (d) => (calm ? 1 : clamp01((T - d) / 0.2));
  let yy = y;
  if (L.hero) {
    const sku = 'eggscape_collector', hy = yy + L.tagH / 2, hh = L.heroH - L.tagH / 2, k = pop(0.05), fl = flashOf(st, 'iap:' + sku);
    ctx.save(); ctx.globalAlpha *= fade(0.05); ctx.translate(x + w / 2, hy + hh / 2); ctx.scale(0.9 + 0.1 * k, 0.9 + 0.1 * k); ctx.translate(-(x + w / 2), -(hy + hh / 2));
    featCard(ui, ctx, x, hy, w, hh, s, 'gold', t, fl < 0.9 ? 1 - fl / 0.9 : calm ? 0 : 0.25 + 0.2 * Math.sin(t * 2.2));
    ui.record({ x, y: hy, w, h: hh }, 'panel:card:' + sku);
    ui.buttons.push({ id: 'tile:iap:' + sku, x, y: hy, w, h: hh - 5 * s });
    const p = L.pad, ax = x + p, ay = hy + L.tagH / 2 + p - 4 * s, aw = L.side ? w * 0.46 : w - 2 * p, ah = L.artH;
    featGlow(ctx, ax + aw / 2, ay + ah * 0.6, aw * 0.55, ah * 0.5, true);
    if (!calm) { ctx.save(); ctx.beginPath(); ctx.rect(ax, ay - 6 * s, aw, ah + 6 * s); ctx.clip(); ctx.translate(ax + aw / 2, ay + ah * 0.6); ctx.rotate(t * 0.12); ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.beginPath(); for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; ctx.moveTo(0, 0); ctx.arc(0, 0, aw, a, a + 0.18); } ctx.fill(); ctx.restore(); }
    const r1 = drawCoopHero(ctx, COOP_HERO[sku], ax + aw / 2, ay + ah / 2, aw, ah, t, age, calm, 'featA');
    ui.record({ x: Math.max(ax, r1.x), y: Math.max(ay - 4 * s, r1.y), w: Math.min(aw, r1.w), h: Math.min(ah + 4 * s, r1.h) }, 'store:art:' + sku);
    ui.record({ x: ax, y: ay, w: aw, h: ah * 0.8 }, 'store:swipezone'); // (the swipe hand passes over the hens, never over words)
    const wx = L.side ? ax + aw + 14 * s : ax, ww = L.side ? x + w - p - wx : aw;
    let wy = L.side ? ay + Math.max(0, (ah - L.wordsH) / 2) : ay + ah + 6 * s;
    const cx = wx + ww / 2;
    ui.text('The Whole Coop', cx, wy + 17 * s, { size: 30 * s, align: 'center', maxW: ww, color: '#fff', stroke: '#7a3a00', strokeW: 5 * s, shadow: '#7a3a00', shadowD: 2 * s, tag: 'store:name:' + sku });
    wy += 34 * s;
    ui.text('Everything in the shop, forever', cx, wy + 10 * s, { size: 15.5 * s, align: 'center', maxW: ww, color: '#6b3300', tag: 'store:promise:' + sku });
    wy += 22 * s + 10 * s;
    const lines = featLines(sku), colW = (ww - 8 * s) / 2, ps = 15 * s;
    lines.forEach((ln, i) => {
      const c = i % 2, r = Math.floor(i / 2), lx = wx + 4 * s + c * (colW + 8 * s), ly = wy + r * 25 * s + 12 * s, d = 0.35 + i * 0.05, q = calm ? 1 : clamp01((T - d) / 0.25);
      if (q <= 0) return;
      ctx.save(); ctx.globalAlpha *= q; featCheck(ctx, lx + 10 * s, ly, 9.5 * s * (calm ? 1 : backOut(q)));
      ui.text(ln, lx + 26 * s, ly + 0.5 * s, { size: ps, maxW: colW - 30 * s, color: '#4a2000', tag: 'store:perk:' + sku + ':' + i, group: 'panel:card:' + sku }); ctx.restore();
    });
    wy += L.perkH + 4 * s;
    featChicks(ctx, bundleParts(sku).chicks, wx, wy, ww, L.chickH, s, t, T, calm, 0.7);
    ui.record({ x: wx, y: wy, w: ww, h: L.chickH }, 'store:chicks:' + sku);
    wy += L.chickH + 8 * s;
    // 2026-12-09 (mykee: "one at a time ... what is it?"): the saving in plain words beside the price: what its contents
    // cost bought with coins (at the best coin pack's rate) against what the pack costs (economy.js bundleSave)
    const sw = Math.min(ww * 0.36, 150 * s), bx = wx + sw + 8 * s, bw = wx + ww - bx, sv = bundleSave(sku);
    if (sv > 0) {
      const ts = 21 * s, txt = `SAVE ${sv}%`, pw = Math.min(sw, ui.measure(txt, ts) + 22 * s), ph = 34 * s, px = wx + sw / 2 - pw / 2, py = wy + L.btnH * 0.42 - ph / 2;
      ctx.save(); ui.roundRect(px, py, pw, ph, ph / 2); ctx.fillStyle = '#e8402e'; ctx.fill(); ctx.lineWidth = 2.5 * s; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.restore();
      ui.text(txt, px + pw / 2, py + ph / 2 + 0.5 * s, { size: ts, align: 'center', maxW: pw - 10 * s, color: '#fff', stroke: 'rgba(90,0,0,0.6)', strokeW: 3 * s, tag: 'store:save:' + sku });
      ui.text('vs. buying with coins', wx + sw / 2, py + ph + 10 * s, { size: 11.5 * s, align: 'center', maxW: sw, color: '#7a3a00', tag: 'store:savewhy' });
    }
    ui.button('iap:' + sku, st.price(sku), bx, wy, bw, L.btnH, { kind: 'primary', size: 28 * s, shimmer: true });
    mark('iap:' + sku, bx, wy, bw, L.btnH, { x: bx, y: wy, w: bw, h: L.btnH });
    ctx.restore();
    featTag(ui, ctx, 'BEST VALUE', x + w / 2, hy, s, '#e8402e', 'store:tag:best');
    yy += L.heroH;
    // the step up from the Golden Pass, in words
    const own = !skus.includes(PREMIUM);
    ctx.save(); ctx.globalAlpha *= fade(0.3);
    const ul = featUpLine(st, own), us = 14.5 * s;
    const wrap = ui.measure(ul, us) > w - 30 * s ? splitHalf(ul) : [ul];
    wrap.forEach((ln, i) => ui.text((i ? '' : '▲ ') + ln, x + w / 2, yy + L.upH / 2 + (i - (wrap.length - 1) / 2) * 19 * s + 1 * s, { size: us, align: 'center', maxW: w - 16 * s, color: '#ffe9a8', stroke: 'rgba(8,24,70,0.8)', strokeW: 3 * s, tag: 'store:upline' + i }));
    ctx.restore();
    yy += L.upH;
    if (L.rows) yy += 4 * s;
  }
  L.small.forEach((sku, i) => {
    const c = L.cols > 1 ? i : 0, r = L.cols > 1 ? 0 : i, cx0 = x + c * (L.cw + 12 * s), cy0 = yy + L.ys[i] + L.tagH / 2, ch = L.hs[i] - L.tagH / 2, d = 0.2 + i * 0.1; void r;
    const k = pop(d), fl = flashOf(st, 'iap:' + sku);
    ctx.save(); ctx.globalAlpha *= fade(d); ctx.translate(0, (1 - Math.min(1, k)) * 40 * s);
    featCard(ui, ctx, cx0, cy0, L.cw, ch, s, toneOf(sku), t, fl < 0.9 ? 1 - fl / 0.9 : 0);
    ui.record({ x: cx0, y: cy0, w: L.cw, h: ch }, 'panel:card:' + sku);
    ui.buttons.push({ id: 'tile:iap:' + sku, x: cx0, y: cy0, w: L.cw, h: ch - 5 * s });
    const p = 12 * s, ax = cx0 + p, ay = cy0 + L.tagH / 2 + p - 4 * s, aw = L.horiz ? L.sArt * 1.25 : L.cw - 2 * p, ah = L.sArt;
    featGlow(ctx, ax + aw / 2, ay + ah * 0.62, aw * 0.55, ah * 0.48, toneOf(sku));
    const r1 = drawCoopHero(ctx, FEAT_ART[sku], ax + aw / 2, ay + ah / 2, aw, ah, t + i * 2, age - d, calm, 'featA' + i);
    ui.record({ x: Math.max(ax, r1.x), y: Math.max(ay - 4 * s, r1.y), w: Math.min(aw, r1.w), h: Math.min(ah + 4 * s, r1.h) }, 'store:art:' + sku);
    const wx = L.horiz ? ax + aw + 12 * s : ax, ww = L.horiz ? cx0 + L.cw - p - wx : aw, lines = featLines(sku);
    let wy = L.horiz ? ay : ay + ah + 6 * s;
    if (L.cols > 1 && !bundleParts(sku).chicks.length) wy += Math.max(0, ...L.small.map((k) => (bundleParts(k).chicks.length ? 17 * s : 0))); // (side by side: a card with no chick row sits its words lower, no band above its button)
    ui.text(IAP[sku].name, wx + ww / 2, wy + 13 * s, { size: 21 * s, align: 'center', maxW: ww, color: '#fff', stroke: FEAT_TONE[toneOf(sku)].ink, strokeW: 4 * s, tag: 'store:name:' + sku });
    wy += 26 * s + 6 * s;
    lines.forEach((ln, j) => {
      const ly = wy + j * L.lineH + L.lineH / 2;
      featCheck(ctx, wx + 9 * s, ly, 8 * s);
      ui.text(ln, wx + 22 * s, ly + 0.5 * s, { size: 13.5 * s, maxW: ww - 24 * s, color: '#fff', stroke: FEAT_TONE[toneOf(sku)].ink, strokeW: 2.5 * s, tag: 'store:perk:' + sku + ':' + j, group: 'panel:card:' + sku });
    });
    const chs = bundleParts(sku).chicks;
    if (chs.length) { const cy1 = wy + lines.length * L.lineH + 2 * s; featChicks(ctx, chs, wx, cy1, ww, 32 * s, s, t, T, calm, 0.6 + d); ui.record({ x: wx, y: cy1, w: ww, h: 32 * s }, 'store:chicks:' + sku); }
    const by = cy0 + ch - 5 * s - p - L.sBtn, bw = L.horiz ? Math.min(L.cw - 2 * p, 360 * s) : ww, bx = L.horiz ? cx0 + (L.cw - bw) / 2 : wx;
    ui.button('iap:' + sku, st.price(sku), bx, by, bw, L.sBtn, { kind: 'primary', size: 22 * s });
    mark('iap:' + sku, bx, by, bw, L.sBtn, { x: bx, y: by, w: bw, h: L.sBtn });
    ctx.restore();
    if (sku === 'starter_nest') featTag(ui, ctx, 'ONLY ONCE', cx0 + L.cw / 2, cy0, s * 0.85, '#c0301c', 'store:tag:' + sku);
    else featTag(ui, ctx, 'POPULAR', cx0 + L.cw / 2, cy0, s * 0.85, '#1d5fc4', 'store:tag:' + sku);
  });
  return L;
}
// the power chicks a pack holds, side by side in a row (each one's own token; they pop in one after another)
function featChicks(ctx, ids, x, y, w, h, s, t, T, calm, d0) {
  const n = ids.length; if (!n) return;
  const step = Math.min(h * 1.05, w / n), r = Math.min(h * 0.4, step * 0.42), x0 = x + w / 2 - (step * (n - 1)) / 2, cy = y + h / 2;
  ids.forEach((id, i) => {
    const q = calm ? 1 : clamp01((T - d0 - i * 0.05) / 0.3); if (q <= 0) return;
    const k = calm ? 1 : backOut(q), bob = calm ? 0 : Math.sin(t * 2 + i * 0.9) * r * 0.06;
    ctx.save(); ctx.globalAlpha *= Math.min(1, q * 2);
    ctx.fillStyle = 'rgba(30,10,50,0.18)'; ctx.beginPath(); ctx.ellipse(x0 + i * step, cy + r * 1.02, r * 0.7, r * 0.16, 0, 0, Math.PI * 2); ctx.fill();
    drawStrikeToken(ctx, id, x0 + i * step, cy + bob, r * k, t + i, true);
    ctx.restore();
  });
}
// ---- 2026-12-09 COMPARE (mykee 10:53: "a compare kind of a button ... floating ... only for that menu. If they click
// on that, we should show option B ... a back button ... directly purchase from there"). The three packs side by side,
// one row per thing inside, so the step from one to the next is plain: the Coop's column lit in gold (BEST VALUE).
// Counts come from the tables (bundleParts); the bars fill toward ALL; a pack already owned says so in its column.
export const CMP_SKUS = ['starter_nest', 'eggscape_premium', 'eggscape_collector'];
export function compareOk(wallet) { return iapAvailable(wallet, 'eggscape_collector') && CMP_SKUS.filter((k) => iapAvailable(wallet, k)).length >= 2; }
// the floating button on Featured (bottom right, over the list): its rect
export function drawCompareFab(ui, ctx, A, s, t, T) {
  const k = ui.calm ? 1 : backOut((T - 0.9) / 0.4); if (k <= 0.01) return null;
  // 2026-12-14 (mykee 08:16: people miss it "because of its color or because of its dimension. Make it a bit bigger"):
  // bright teal (was gold on the gold Coop card; 09:08 not pink), 190 x 60 (was 150 x 50), a soft glow breathing round it
  const h = Math.max(52, 60 * s), w = Math.min(190 * s, A.w * 0.5), x = A.x + A.w - w - 14 * s, y = A.y + A.h - h - 18 * s - (ui.calm ? 0 : Math.sin(t * 2.2) * 2 * s);
  ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.scale(k, k); ctx.translate(-(x + w / 2), -(y + h / 2));
  if (!ui.calm) { const g = 0.5 + 0.5 * Math.sin(t * 3.1); ctx.save(); ctx.globalAlpha *= 0.28 + 0.22 * g; ctx.shadowColor = '#3ef0d8'; ctx.shadowBlur = (14 + 10 * g) * s; ui.roundRect(x, y, w, h, h / 2); ctx.fillStyle = '#4ef0d8'; ctx.fill(); ctx.restore(); }
  ctx.fillStyle = 'rgba(4,14,40,0.4)'; ui.roundRect(x + 2 * s, y + 6 * s, w, h, h / 2); ctx.fill();
  ui.button('cmp:open', 'Compare', x, y, w, h, { kind: 'hot', size: 22 * s, round: h / 2, shimmer: true, icon: (c, X, Y, Z) => cmpIcon(c, X, Y, Z * 0.5, s) });
  ctx.restore();
  return { x, y, w, h };
}
function cmpIcon(ctx, x, y, r, s) { // three bars of rising height: a comparison
  ctx.save(); ctx.fillStyle = '#fff';
  [0.45, 0.7, 1].forEach((f, i) => { const bw = r * 0.42, bh = r * 1.5 * f; ctx.beginPath(); ctx.rect(x - r * 0.75 + i * r * 0.56, y + r * 0.75 - bh, bw, bh); ctx.fill(); });
  ctx.restore();
}
function cmpCell(sku) {
  const B = bundleParts(sku), nH = HEN_SKIN_ORDER.length - 1, nE = SKIN_ORDER.length - 1, nC = Object.keys(CHICK_PRICES).length;
  return {
    outfits: { n: B.hens.length, of: nH }, eggs: { n: B.eggs.length, of: nE }, chicks: { n: B.chicks.length, of: nC },
    boosts: B.boosts ? B.boosts + ' each' : '', charges: B.charges ? String(B.charges) : '', daily: B.daily ? '+1 a day' : '',
    coins: B.coins ? fmtNum(B.coins) : '', noads: !!B.premium, levels: !!B.premium, value: bundleValue(sku),
  };
}
const CMP_ROWS = [['outfits', 'Outfits'], ['eggs', 'Eggs'], ['chicks', 'Power chicks'], ['boosts', 'Boosts'], ['charges', 'Chick Charges'], ['coins', 'Coins'], ['noads', 'No ad breaks'], ['levels', 'All levels'], ['value', 'You save']];
export function drawCompare(ui, ctx, W, H, state) {
  const { wallet, t = 0 } = state, A = state.area || { x: 0, y: 0, w: W, h: H }, calm = ui.calm, T = calm ? 9 : state.enterT ?? 9;
  // 2026-12-18 (mykee: "rather than showing the blue background"): the home's own scene (the hen's outfit paints it, as on the
  // home page; main.js state.back), and each pack its own card, roomier and a little wider
  if (state.back) state.back(); else { const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#9c0a2c'); bg.addColorStop(1, '#3a0614'); ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H); }
  const P = ui.pageBox(Math.min(A.w - 2 * 10 * ui.u, 780 * ui.u), A), s = P.s;
  ui.pageHeader(P, { back: 'cmp:back', title: 'Compare packs', color: '#e8a020', tag: 'cmp:title' });
  const x = P.x, w = P.w, bottom = A.y + A.h - 14 * s;
  const labW = Math.min(116 * s, w * 0.27), colW = (w - labW) / 3, btnH = Math.max(44, 54 * s), avail = bottom - (P.bottom + 22 * s) - btnH - 14 * s;
  // the rows take what they need (up to 60), the heads (the packs' hens) the rest, up to 220; what is still left goes above and below
  const rowH = Math.max(22 * s, Math.min(62 * s, (avail - Math.min(150 * s, avail * 0.3)) / CMP_ROWS.length)), headH = Math.max(64 * s, Math.min(colW * 1.3 + 40 * s, avail - rowH * CMP_ROWS.length));
  const top = P.bottom + 22 * s + Math.max(0, (avail - headH - rowH * CMP_ROWS.length) / 2);
  const bodyY = top + headH, tableH = headH + rowH * CMP_ROWS.length, cells = CMP_SKUS.map(cmpCell);
  const ci = 2, cx0 = (i) => x + labW + i * colW, fade = (d) => (calm ? 1 : clamp01((T - d) / 0.25));
  { // the words' column on a dark glass panel, the two other packs on ruby velvet cards of their own (the Coop's is gold, below)
    const k = fade(0.05), gy = top - 4 * s, gh = tableH + 16 * s + btnH + 8 * s;
    ctx.save(); ctx.globalAlpha *= k;
    // 2026-12-18 (mykee: the empty corner over the words "looks kind of odd"; "do not show any transparent kind of effect"): the
    // words' column is one SOLID card the height of the packs' cards, its top holding a gift and "What you get"
    { const lx = x - 2 * s, lw = labW - 6 * s, lh = gh, lg = ctx.createLinearGradient(0, gy, 0, gy + lh); lg.addColorStop(0, '#7a1430'); lg.addColorStop(1, '#3e0818');
      ctx.save(); ctx.shadowColor = 'rgba(40,0,10,0.45)'; ctx.shadowBlur = 10 * s; ctx.shadowOffsetY = 4 * s; ui.roundRect(lx, gy, lw, lh, 18 * s); ctx.fillStyle = lg; ctx.fill(); ctx.restore();
      ui.roundRect(lx, gy, lw, lh, 18 * s); ctx.lineWidth = 2.5 * s; ctx.strokeStyle = '#ffc23a'; ctx.stroke();
      const gcx = lx + lw / 2, gb = Math.min(lw * 0.42, headH * 0.34), bob = calm ? 0 : Math.sin(t * 2.2) * 3 * s, gyc = gy + headH * 0.4 + bob;
      const roomy = headH >= 120 * s; // (a short landscape head: the two words alone, centred)
      if (roomy) cmpGift(ctx, gcx, gyc, gb, s, calm ? 0 : t);
      const wz = Math.min(17 * s, (17 * s * (lw - 22 * s)) / Math.max(1, ui.measure('WHAT YOU', 17 * s))), wy = roomy ? gy + headH - 30 * s : gy + headH / 2 - wz * 0.55;
      ui.text('WHAT YOU', gcx, wy, { size: wz, align: 'center', color: '#ffd84a', stroke: '#3a0410', strokeW: 3.5 * s, tag: 'cmp:wyg' });
      ui.text('GET', gcx, wy + wz * 1.1, { size: wz, align: 'center', color: '#ffd84a', stroke: '#3a0410', strokeW: 3.5 * s, tag: 'cmp:wyg2' }); }
    for (let i = 0; i < 3; i++) { if (i === ci) continue;
      const gx = cx0(i) + 3 * s, gw = colW - 6 * s, gg = ctx.createLinearGradient(0, gy, 0, gy + gh); gg.addColorStop(0, '#e0264e'); gg.addColorStop(0.45, '#b5153a'); gg.addColorStop(1, '#6e0820');
      ctx.save(); ctx.shadowColor = 'rgba(40,0,10,0.45)'; ctx.shadowBlur = 10 * s; ctx.shadowOffsetY = 4 * s; ui.roundRect(gx, gy, gw, gh, 18 * s); ctx.fillStyle = gg; ctx.fill(); ctx.restore();
      ctx.save(); ui.roundRect(gx, gy, gw, gh, 18 * s); ctx.clip(); const sh = ctx.createLinearGradient(0, gy, 0, gy + headH); sh.addColorStop(0, 'rgba(255,255,255,0.22)'); sh.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = sh; ctx.fillRect(gx, gy, gw, headH); ctx.restore();
      ui.roundRect(gx, gy, gw, gh, 18 * s); ctx.lineWidth = 2.5 * s; ctx.strokeStyle = '#ffc23a'; ctx.stroke();
    }
    ctx.restore();
  }
  // the Coop's column, lit gold from its tag to its button
  { const gx = cx0(ci) + 3 * s, gy = top - 4 * s, gw = colW - 6 * s, gh = tableH + 16 * s + btnH + 8 * s, k = fade(0.15);
    ctx.save(); ctx.globalAlpha *= k; ui.roundRect(gx, gy, gw, gh, 18 * s); const gg = ctx.createLinearGradient(0, gy, 0, gy + gh); gg.addColorStop(0, '#ffd85e'); gg.addColorStop(0.5, '#ffc23a'); gg.addColorStop(1, '#f39b1d'); ctx.fillStyle = gg; ctx.fill();
    // 12-14 his ask: not one solid line but a heartbeat: lub-dub glow, ripples off each beat, a light running round the edge
    const per = 1.3, ph = calm ? 0.5 : ((t % per) + per) % per, bump = (c) => { const a = ph - c; return a < 0 ? 0 : Math.exp(-a * 11) * Math.min(1, a * 40); };
    const hb = calm ? 0 : Math.max(bump(0), 0.75 * bump(0.24)), R = 18 * s;
    if (hb > 0.02) { ctx.save(); ctx.globalAlpha *= 0.22 * hb; ctx.fillStyle = '#fff8d8'; ctx.fill(); ctx.restore(); } // (the column itself brightens on each beat)
    ctx.save(); ctx.shadowColor = '#ffe066'; ctx.shadowBlur = (6 + 22 * hb) * s; ctx.lineWidth = (3 + 3 * hb) * s; ctx.strokeStyle = hb > 0.05 ? `rgb(255,${Math.round(211 + 40 * hb)},${Math.round(74 + 150 * hb)})` : '#ffd34a'; ctx.stroke(); ctx.restore();
    if (!calm) {
      [[0, 1], [0.24, 0.7]].forEach(([c, m]) => { const a = ph - c, L = 0.85; if (a < 0 || a > L) return; const f = a / L, r = outCubic(f) * 20 * s;
        ctx.save(); ctx.globalAlpha *= (1 - f) * 0.7 * m; ui.roundRect(gx - r, gy - r, gw + 2 * r, gh + 2 * r, R + r); ctx.lineWidth = (1 + 3 * (1 - f)) * s; ctx.strokeStyle = '#ffe27a'; ctx.stroke(); ctx.restore(); });
      const per2 = 2 * (gw + gh) - (8 - 2 * Math.PI) * R, seg = Math.min(90 * s, per2 * 0.12);
      ctx.save(); ui.roundRect(gx, gy, gw, gh, R); ctx.setLineDash([seg, per2 / 2 - seg]); ctx.lineDashOffset = -((t * 160 * s) % per2); ctx.lineCap = 'round';
      ctx.shadowColor = '#fff6c0'; ctx.shadowBlur = 12 * s; ctx.lineWidth = 4.5 * s; ctx.strokeStyle = `rgba(255,255,255,${0.75 + 0.25 * hb})`; ctx.stroke(); ctx.restore();
    }
    ctx.restore(); }
  // the stripes behind the rows
  CMP_ROWS.forEach((r, j) => { if (j % 2) return; ctx.save(); ctx.globalAlpha *= fade(0.1); ctx.fillStyle = 'rgba(255,255,255,0.08)'; ui.roundRect(x, bodyY + j * rowH, w, rowH, 8 * s); ctx.fill(); ctx.restore(); });
  // the heads: each pack's hens (the Coop's eggs orbit) and its name
  CMP_SKUS.forEach((sku, i) => {
    const cx = cx0(i) + colW / 2, d = 0.1 + i * 0.08, k = calm ? 1 : backOut((T - d) / 0.4); if (k <= 0) return;
    ctx.save(); ctx.globalAlpha *= clamp01(k * 2); ctx.translate(cx, top + headH / 2); ctx.scale(k, k); ctx.translate(-cx, -(top + headH / 2));
    const art = sku === 'eggscape_collector' ? COOP_HERO[sku] : FEAT_ART[sku], ah = headH - 40 * s, one = { starter_nest: 'cocoa', eggscape_premium: 'golden', eggscape_collector: 'royal' }[sku];
    drawCoopHero(ctx, { hens: [one], eggs: art.eggs.slice(0, 3), chicks: [] }, cx, top + 10 * s + ah / 2, colW * 1.6, ah, t + i, T - d, calm, 'cmp' + i); // (one hen a column, large, her eggs circling)
    const nz = Math.min(16 * s, ...CMP_SKUS.map((k2) => (16 * s * (colW - 10 * s)) / Math.max(1, ui.measure(IAP[k2].name, 16 * s)))); // (one size for the three names)
    ui.text(IAP[sku].name, cx, top + headH - 16 * s, { size: nz, align: 'center', maxW: colW - 8 * s, color: '#fff', stroke: '#4a0a16', strokeW: 3.5 * s, tag: 'cmp:name:' + sku });
    ctx.restore();
  });
  featTag(ui, ctx, 'BEST VALUE', cx0(ci) + colW / 2, top - 4 * s, s * 0.8, '#e8402e', 'cmp:best');
  // the rows
  CMP_ROWS.forEach(([key, label], j) => {
    const ry = bodyY + j * rowH, cy = ry + rowH / 2, q = fade(0.25 + j * 0.04); if (q <= 0) return;
    ctx.save(); ctx.globalAlpha *= q;
    ui.text(label, x + 8 * s, cy, { size: Math.min(15.5 * s, rowH * 0.5), maxW: labW - 22 * s, color: '#fff', stroke: '#3a0c04', strokeW: 3 * s, tag: 'cmp:lab:' + key });
    cells.forEach((C, i) => {
      const cx = cx0(i) + colW / 2, v = C[key], gold = i === ci, fs = Math.min(19 * s, rowH * 0.55); // (a short landscape page: the rows' words as big as the row allows)
      if (key === 'outfits' || key === 'eggs' || key === 'chicks') {
        const all = v.n >= v.of, str = !v.n ? '—' : all ? 'ALL ' + v.n : String(v.n), bw = colW * 0.62, bh = 6 * s, by = cy + rowH * 0.22;
        ui.text(str, cx, cy - (v.n ? rowH * 0.1 : 0), { size: fs, align: 'center', maxW: colW - 8 * s, color: '#fff', stroke: all || gold ? '#7a3a00' : null, strokeW: all || gold ? 3 * s : 0, tag: 'cmp:' + key + ':' + i });
        if (v.n) { ctx.save(); ui.roundRect(cx - bw / 2, by, bw, bh, bh / 2); ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fill(); const f = calm ? v.n / v.of : (v.n / v.of) * outCubic((T - 0.4 - j * 0.04) / 0.6); if (f > 0) { ui.roundRect(cx - bw / 2, by, Math.max(bh, bw * f), bh, bh / 2); ctx.fillStyle = gold ? '#fff' : all ? '#ffcf3a' : '#ffe39a'; ctx.fill(); } ctx.restore(); }
      } else if (key === 'noads' || key === 'levels') {
        if (v) featCheck(ctx, cx, cy, Math.min(11 * s, rowH * 0.28));
        else { ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2.5 * s; ctx.lineCap = 'round'; const r = Math.min(7 * s, rowH * 0.18); ctx.beginPath(); ctx.moveTo(cx - r, cy - r); ctx.lineTo(cx + r, cy + r); ctx.moveTo(cx + r, cy - r); ctx.lineTo(cx - r, cy + r); ctx.stroke(); ctx.restore(); }
        ui.record({ x: cx - 10 * s, y: cy - 10 * s, w: 20 * s, h: 20 * s }, 'cmp:' + key + ':' + i);
      } else if (key === 'value') { // the saving against buying it all with coins (economy.js bundleSave)
        const sv = bundleSave(CMP_SKUS[i]);
        ui.text(sv > 0 ? sv + '%' : '—', cx, cy, { size: fs, align: 'center', maxW: colW - 8 * s, color: gold ? '#fff' : '#9cf27a', stroke: gold ? '#7a3a00' : 'rgba(0,30,0,0.5)', strokeW: 3 * s, tag: 'cmp:value:' + i });
      } else if (key === 'charges') {
        const two = !!C.daily && !!v;
        if (v || C.daily) ui.text(v || C.daily, cx, cy - (two ? rowH * 0.14 : 0), { size: fs, align: 'center', maxW: colW - 8 * s, color: '#fff', stroke: gold ? '#7a3a00' : null, strokeW: gold ? 3 * s : 0, tag: 'cmp:' + key + ':' + i });
        if (two) ui.text(C.daily, cx, cy + rowH * 0.24, { size: fs * 0.72, align: 'center', maxW: colW - 8 * s, color: gold ? '#6b3000' : '#ffe39a', tag: 'cmp:daily:' + i });
        if (!v && !C.daily) ui.text('—', cx, cy, { size: fs, align: 'center', color: 'rgba(255,255,255,0.5)', tag: 'cmp:' + key + ':' + i });
      } else ui.text(v || '—', cx, cy, { size: fs, align: 'center', maxW: colW - 8 * s, color: !v ? 'rgba(255,255,255,0.5)' : '#fff', stroke: v && gold ? '#7a3a00' : null, strokeW: v && gold ? 3 * s : 0, tag: 'cmp:' + key + ':' + i });
    });
    ctx.restore();
  });
  // the price under each column: buy right here (an owned pack says so)
  const by = bodyY + rowH * CMP_ROWS.length + 12 * s;
  { const q = fade(0.5), lx = x - 2 * s, lw = labW - 6 * s, fz = Math.min(14 * s, btnH * 0.3); // (the words' column's foot, beside the prices: what a pack is)
    ctx.save(); ctx.globalAlpha *= q;
    ui.text('Pay once,', lx + lw / 2, by + btnH / 2 - fz * 0.62, { size: fz, align: 'center', maxW: lw - 14 * s, color: '#ffd84a', stroke: '#3a0410', strokeW: 3 * s, tag: 'cmp:once' });
    ui.text('yours forever', lx + lw / 2, by + btnH / 2 + fz * 0.62, { size: fz, align: 'center', maxW: lw - 14 * s, color: '#fff', stroke: '#3a0410', strokeW: 3 * s, tag: 'cmp:once2' });
    ctx.restore(); }
  CMP_SKUS.forEach((sku, i) => {
    const bx = cx0(i) + 6 * s, bw = colW - 12 * s, q = calm ? 1 : backOut((T - 0.5 - i * 0.06) / 0.4); if (q <= 0) return;
    ctx.save(); ctx.translate(bx + bw / 2, by + btnH / 2); ctx.scale(q, q); ctx.translate(-(bx + bw / 2), -(by + btnH / 2));
    if (iapAvailable(wallet, sku)) ui.button('iap:' + sku, state.price(sku), bx, by, bw, btnH, { kind: 'primary', size: Math.min(20 * s, bw * 0.2), shimmer: i === ci });
    else ui.button('owned:' + sku, 'Owned', bx, by, bw, btnH, { kind: 'tertiary', disabled: true, keepFace: true, icon: ICON.check, size: 14 * s });
    ctx.restore();
  });
}

// the Compare page's gift (the words' column top): a ruby box, gold ribbon and bow, the lid lifting a little now and then
function cmpGift(ctx, x, y, r, s, t) {
  const lift = t ? Math.max(0, Math.sin(t * 1.6)) ** 6 * r * 0.18 : 0, w = r * 1.5, h = r * 1.05, by = y - h * 0.15;
  ctx.save();
  if (t) { const gl = ctx.createRadialGradient(x, y, 0, x, y, r * 1.6); gl.addColorStop(0, `rgba(255,220,90,${0.35 + 0.25 * Math.sin(t * 2.4)})`); gl.addColorStop(1, 'rgba(255,220,90,0)'); ctx.fillStyle = gl; ctx.fillRect(x - r * 1.6, y - r * 1.6, r * 3.2, r * 3.2); }
  const box = ctx.createLinearGradient(0, by, 0, by + h); box.addColorStop(0, '#ff4a6e'); box.addColorStop(1, '#b0123a');
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - w / 2, by, w, h, r * 0.12) : ctx.rect(x - w / 2, by, w, h); ctx.fillStyle = box; ctx.fill(); ctx.lineWidth = 2 * s; ctx.strokeStyle = '#5a0418'; ctx.stroke();
  ctx.fillStyle = '#ffd23a'; ctx.fillRect(x - r * 0.13, by, r * 0.26, h);
  const ly = by - r * 0.32 - lift, lw2 = w * 1.12, lh = r * 0.34;
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - lw2 / 2, ly, lw2, lh, r * 0.1) : ctx.rect(x - lw2 / 2, ly, lw2, lh); ctx.fillStyle = '#ff5a7a'; ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffd23a'; ctx.fillRect(x - r * 0.13, ly, r * 0.26, lh);
  for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(x + sd * r * 0.3, ly - r * 0.16, r * 0.3, r * 0.17, sd * 0.5, 0, Math.PI * 2); ctx.fillStyle = '#ffd23a'; ctx.fill(); ctx.lineWidth = 1.6 * s; ctx.strokeStyle = '#a86a00'; ctx.stroke(); }
  ctx.beginPath(); ctx.arc(x, ly - r * 0.12, r * 0.12, 0, Math.PI * 2); ctx.fillStyle = '#ffe46a'; ctx.fill(); ctx.stroke();
  ctx.restore();
}

// a line too long for one: split at the space nearest its middle
function splitHalf(str) {
  const m = str.length / 2; let best = -1;
  for (let i = 0; i < str.length; i++) if (str[i] === ' ' && (best < 0 || Math.abs(i - m) < Math.abs(best - m))) best = i;
  return best < 0 ? [str] : [str.slice(0, best), str.slice(best + 1)];
}

// The shop's tabs: Deals | Power-ups | Hens | Eggs.
// 2026-11-20 shop 2.0: Deals became Featured (free things first, three bundles, coin packs last); the id stays 'deals'
export const STAGE_TABS = ['boosters', 'hens', 'skins']; // the tabs that are one stage with the dial (main.js: no page scroll there)
export const STORE_TABS = [['deals', 'Featured'], ['boosters', 'Power-ups'], ['hens', 'Hens'], ['skins', 'Eggs']];
// on the web (no real money) the first tab is the free things: the daily gift, a free sample, free coins for a video
const WEB_TABS = [['deals', 'Free'], ['boosters', 'Power-ups'], ['hens', 'Hens'], ['skins', 'Eggs']];

// state: { area, wallet, t, adReady, adCooldownLeft, flash, tab, scroll (also .want: 'coins' | 'bank' jumps there once),
//   dragging, price(sku), featured: { sku } | null, reach (furthest level, for the power chicks), money (real-money
//   products shown: the app; false on web portals), dailyOpen (the daily chest was opened today), dailyIn (then: "Opens in 6h 12m") }
// 0.8.21 THE PAGER (mykee 12:15: "the swipe in shop between featured, powerups, hens"): a sideways drag anywhere above
// the bottom dial slides the whole page with the finger and the neighbour page comes in beside it; the header and the
// tabs stay put. state.pager: { x: the page's offset in px, tab2: the other page's tab (or none: the first or the last
// page stretches a little), side: -1 | 1 (which side of this page the other one sits), scroll, car: the other page's
// own scroller and row }. While a page is off its place nothing in it can be pressed.
// a grid of tiles: one row's height (drawStore1's tiles, and the sale row's height before it is laid out)
function tileRowH(items, cw, cols, tn, gap, s) {
  const tw = (cw - (tn - 1) * gap) / tn, pk2 = items.some((it) => it.perk);
  return Math.round(Math.min(tw * (cols === 1 ? 1.22 : 1.12), 200 * s) + (pk2 ? 21 * s : 5 * s));
}
// the day's sale as rows: [{ id, head, items }] (sale: main.js saleToday: { sales, keys in his order }); the row holding
// his first key comes first; an item that is not on sale for him (owned, maxed) is left out
function saleGroupsOf(sale, st) {
  const order = sale.keys || [], rank = (k) => { const i = order.indexOf(k); return i < 0 ? 99 : i; };
  return (sale.sales || []).map((S) => {
    const items = S.keys.filter((k) => order.includes(k)).sort((a, b) => rank(a) - rank(b)).map((k) => { const it = storeItem(k, st); return it && it.sale ? { ...it, fkey: 'sale:' + k, badge: null, badgeCol: null } : null; }).filter(Boolean);
    return { id: 'sale:' + S.id, head: `Half price until ${S.ends}`, items, first: Math.min(...items.map((it) => rank(it.key))) };
  }).filter((G) => G.items.length).sort((a, b) => a.first - b.first);
}
export function drawStore(ui, ctx, W, H, state) {
  const pg = state.pager;
  if (!pg || (!pg.x && !pg.tab2)) return drawStore1(ui, ctx, W, H, state);
  const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#2c64cf'); bg.addColorStop(0.55, '#1a3f99'); bg.addColorStop(1, '#0e2460');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const nb = ui.buttons.length, nr = ui.rects.length, px = snapPx(pg.x, state.dpr || 1);
  const page = (st2, x) => { if (x <= -W || x >= W) return; ctx.save(); ctx.translate(x, 0); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip(); drawStore1(ui, ctx, W, H, { ...st2, part: 'page', pager: null }); ctx.restore(); };
  if (pg.tab2) page({ ...state, tab: pg.tab2, scroll: pg.scroll, car: pg.car, enterT: null, dragging: false, carHeld: false }, px + pg.side * W);
  page(state, px);
  ui.buttons.length = nb; ui.rects.length = nr;
  drawStore1(ui, ctx, W, H, { ...state, part: 'head', pager: null });
}
function drawStore1(ui, ctx, W, H, state) {
  const { wallet, t = 0, adReady = false, adCooldownLeft = 0, flash = null } = state, part = state.part || ''; // part: 'page' (the room and the body, no header) | 'head' (the header and the tabs only): the pager draws two pages under one header
  AD_NOW = state.adCoins || AD_REWARDS.freeCoins.coins;
  const money = state.money !== false, TABS = money ? STORE_TABS : WEB_TABS;
  const tab = TABS.some(([id]) => id === state.tab) ? state.tab : 'deals';
  if (state.car) state.car.rectX = null; // (set again by whatever carousel this frame draws)
  const st = { wallet, t, flash, now: state.now || Date.now(), price: state.price || usdHint, reach: state.reach || 1, money, trial: state.trial, day: state.day || '', missed: state.missed || [] };
  st.deal = st.day ? dailyDeal(wallet, st.day) : null; // TODAY'S DEAL: its card, and the same price on the item's own tile
  // the room paints edge to edge (W x H); everything in it lays out in the safe rect (state.area, else the whole screen)
  const AR = state.area || { x: 0, y: 0, w: W, h: H }, OX = AR.x, OY = AR.y, AW = AR.w, AH = AR.h;
  const { cols, s } = planLayout(AW, AH, ui.u);
  // 0.8.14: one content column for the header, the tabs and every row (ui.pageBox: the same side margin as the level card)
  const gap = D.gap * s, pad = ui.pageBox(Infinity, AR).pad;
  const cw = cols === 1 ? Math.min(AW - 2 * pad, 520 * s) : Math.min(AW - 2 * pad, 2 * 440 * s + gap);
  const P = ui.pageBox(cw, AR);

  // the shop's own room: royal blue (2026-12-09, mykee: why violet? gold pops on blue, as in the big earners), a soft light from above, slow rays (still when reduced motion is on)
  const stageTab = STAGE_TABS.includes(tab), tabH0 = Math.max((D.tabH + 2) * s, 44); // 0.8.23: Power-ups too (mykee: he loves the centre carousel; that tab did not have it)
  let stg = null;
  if (part === 'head') { /* the pages are drawn already */ }
  else if (stageTab) stg = drawStage(ui, ctx, W, H, AR, P, P.bottom + 8 * s + tabH0 + 8 * s, tab, st, state, t); // 0.8.21: Hens and Eggs: the stage paints the whole page (its own worlds), the header over it
  else if (!themeBack(ctx, ui.skin, W, H, H * 0.8, true)) { // a skin pack paints its own room (ui/theme.js)
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#2c64cf');
  bg.addColorStop(0.55, '#1a3f99');
  bg.addColorStop(1, '#0e2460');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, -H * 0.05);
  ctx.rotate(ui.calm ? 0 : Math.sin(t * 0.15) * 0.06);
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  const RR = Math.hypot(W, H) * 1.1;
  ctx.beginPath();
  for (let i = 0; i < 9; i++) {
    const a = Math.PI * (0.08 + (i / 8) * 0.84), d = 0.045;
    ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a - d) * RR, Math.sin(a - d) * RR); ctx.lineTo(Math.cos(a + d) * RR, Math.sin(a + d) * RR); ctx.closePath();
  }
  ctx.fill();
  ctx.restore();
  }

  const tabY = P.bottom + 8 * s, tabH = tabH0, bodyTop = tabY + tabH + 6 * s, avail = OY + AH - bodyTop - pad;
  // 0.8.21 (mykee 12:17: "those effects on the shop should be full screen, we are still showing blue at the top"): the
  // Featured packs' room paints the WHOLE screen from the top edge, under the header and the tabs (it was a block that
  // began under them), and rides with the page when the list scrolls
  // 2026-12-04 THE SALE leads Featured (src/sales.js; the accepted rules' section 3): one row per sale of the day, its end
  // said in words ("until Sunday", "until tonight"), never a clock; each tile its list price struck through beside the
  // sale price. The order of the tiles is the player's (main.js saleToday, DR.saleOrder: what he tried, then what his
  // coins almost reach); the items and the prices are the calendar's, the same for everyone. Its height is known before
  // the packs' room is painted, so the room starts under it.
  const fyItems = () => (state.forYou || []).slice(0, 3).map((f) => { const it = f && storeItem(f.key, st); return it ? { ...it, why: f.why || '', badge: null, badgeCol: null } : null; }).filter(Boolean);
  const fyTop = tab === 'deals' && state.hoard ? fyItems() : []; // 2026-12-05 a hoarder (MINT.HOARD): FOR YOU leads the page, above the sale and the packs
  // 2026-12-08 (mykee 18:15: "push hard for Christmas"): in the Christmas season (state.xmas: the keys, main.js) the
  // Featured page opens on the Christmas looks not owned yet, before the sale and the packs
  const xmasIts = tab === 'deals' && state.xmas ? state.xmas.map((k) => storeItem(k, st)).filter((it) => it && !it.owned).slice(0, 6) : [];
  const saleGroups = [...(xmasIts.length ? [{ id: 'xmas', head: 'Christmas looks', items: xmasIts }] : []), ...(fyTop.length ? [{ id: 'foryou', head: 'For you', items: fyTop }] : []), ...(tab === 'deals' && state.sale ? saleGroupsOf(state.sale, st) : [])];
  const tnS = cols === 1 ? 3 : Math.max(4, Math.min(6, Math.floor((cw + gap) / (138 * s + gap))));
  const saleH = saleGroups.reduce((a, G, i) => { const nr = Math.ceil(G.items.length / tnS); return a + (i ? 16 * s : 0) + D.headH * s + 6 * s + nr * tileRowH(G.items, cw, cols, tnS, gap, s) + (nr - 1) * gap; }, 0), saleOff = saleH ? saleH + gap : 0;
  const packRow = tab === 'deals' && money ? PACK_ROW.filter((sku) => iapAvailable(wallet, sku)) : [], packCar = packRow.includes('eggscape_collector'), landP = AW > AH * 1.3;
  const packBH = Math.max(landP ? 250 * s : 380 * s, avail - (landP ? 0 : 30 * s));
  let roomDone = false;
  if (false && packCar && part !== 'head') { // (2026-12-09 Featured A: the carousel's own room is gone; the page's violet room stays)
    const SCp = state.scroll || { y: 0, v: 0, max: 0 }, lim0 = ui.calm ? 0 : 110 * s;
    { const dt0 = Math.min(0.1, Math.max(0, t - (SCp.t || t))); SCp.t = t; if (!state.dragging) glideStep(SCp, dt0, lim0); } // (the list's glide, done here so the room and the block move as one; the list's own step then finds no time left)
    const yb = bodyTop + saleOff - snapPx(Math.max(-lim0, Math.min((SCp.max || 0) + lim0, SCp.y || 0)), state.dpr || 1);
    const Rp = state.car || CAR0, k0 = Math.max(0, packRow.indexOf('eggscape_collector')), fp = Rp.key === 'deals:' + packRow.join() && Rp.step ? Math.max(0, Math.min(packRow.length - 1, Rp.y / Rp.step)) : k0;
    const L = packLay(OX + AW / 2 - cw / 2, yb, cw, packBH, P.s, landP);
    if (yb + packBH > 0) {
      packRooms(ctx, packRow, fp, 0, yb - bodyTop - saleOff, W, bodyTop + saleOff + packBH, L.scx, L.scy, t, P.s, ui.calm); // (a sale row over it: the room still begins at the screen's top)
      const shH = Math.max(bodyTop + 14 * s, yb - 8 * s), hg = ctx.createLinearGradient(0, 0, 0, shH); hg.addColorStop(0, 'rgba(20,10,50,0.45)'); hg.addColorStop(saleOff ? 0.85 : 0.0001, saleOff ? 'rgba(20,10,50,0.3)' : 'rgba(20,10,50,0.45)'); hg.addColorStop(1, 'rgba(20,10,50,0)'); ctx.fillStyle = hg; ctx.fillRect(0, 0, W, shH); // a soft shade so the header (and the sale's line) reads on a bright room // a soft shade so the header reads on a bright room
    }
    roomDone = true;
  }

  // 0.8.21 the way in: the header drops in from above (with a little overshoot) while the room wipes up behind it
  const enT = ui.calm || state.enterT == null ? 9 : state.enterT, hdrE = enT < 0.5 ? backOut((enT - 0.04) / 0.28) : 1;
  if (part !== 'page') {
  ctx.save(); if (hdrE < 1) { ctx.translate(0, -(1 - hdrE) * 90 * s); ctx.globalAlpha *= clamp01(hdrE * 2.5); }
  // ---- header (0.8.14: the one page header, ui.pageHeader): back and home on the left, the Shop ribbon in the middle of
  // the screen, the balance on the right (the same gold coin button as the level card; its "+" opens the coin packs)
  const coinFl = flash && (flash.id === 'coins' || flash.id === 'ad') && flash.t < 0.9 ? 1 - flash.t / 0.9 : 0;
  // the balance rolls to its new value (a purchase counts down, an ad reward counts up)
  if (state.balHold != null) BAL.v = state.balHold; // a purchase reveal: the balance waits for its coins to land
  else if (BAL.v == null || ui.calm || Math.abs(wallet.coins - BAL.v) > 5000) BAL.v = wallet.coins;
  else if (BAL.v !== wallet.coins) { const d = wallet.coins - BAL.v; BAL.v += Math.abs(d) < 1.5 ? d : d * 0.16; }
  const balStr = String(Math.round(BAL.v));
  const hs = P.s, balSize = 21 * hs;
  // coin, number and "+" are one group, centred in the button (as wide as its widest digits: it does not jitter while it rolls)
  const balW = ui.measure(String(wallet.coins).replace(/\d/g, '0'), balSize), cr = 11.5 * hs, pr = 9 * hs, grpW = 2 * cr + 6 * hs + balW + (state.early ? 0 : 7 * hs + 2 * pr); // (0.8.19: before level 3 is won the balance has no "+": nothing is sold)
  const coinW = Math.max(96 * hs, grpW + 24 * hs);
  ui.pageHeader(P, { back: 'back', left2: { id: 'home', icon: ICON.home }, title: 'Shop', size: 22 * hs, color: '#f0a01c', tag: 'store:title', right: { w: coinW, draw: (bx, by, bw, bh) => {
    ui.button('store:coins', '', bx, by, bw, bh, { kind: 'gold', shimmer: coinFl > 0, iconS: 1, size: balSize, icon: (c, X, Y) => {
      const gx = X - grpW / 2;
      drawCoin(c, gx + cr, Y, cr * (1 + 0.15 * coinFl), t);
      if (state.goalFrac != null) drawGoalRing(c, gx + cr, Y, cr * 1.24, state.goalFrac, t, ui.calm); // 0.8.21: the savings goal's ring
      ui.record({ x: gx, y: Y - cr, w: 2 * cr, h: 2 * cr }, 'store:coinicon', 'btn:store:coins'); // where the coins fly to (main.js)
      ui.text(balStr, gx + 2 * cr + 6 * hs + balW / 2, Y, { size: balSize, align: 'center', color: '#fff', stroke: '#6b3d04', strokeW: Math.max(2 * hs, balSize * 0.15), shadow: '#6b3d04', shadowD: balSize * 0.07, tag: 'store:balance', group: 'btn:store:coins' });
      const pcx = gx + grpW - pr; // the "+": the coin packs
      if (state.early) return;
      c.beginPath(); c.arc(pcx, Y, pr, 0, 7); c.fillStyle = '#3cb043'; c.fill(); c.lineWidth = 1.6 * hs; c.strokeStyle = '#1f6b24'; c.stroke();
      c.fillStyle = '#fff'; c.fillRect(pcx - pr * 0.5, Y - pr * 0.13, pr, pr * 0.26); c.fillRect(pcx - pr * 0.13, Y - pr * 0.5, pr * 0.26, pr);
    } });
  } } });

  // ---- tabs: the same left and right edge as the cards under them
  const tg = Math.max(6 * s, 7), tabW = Math.min(130 * s, (cw - tg * (TABS.length - 1)) / TABS.length); // (lint819: a thumb's 44 px and 7 px apart on a small screen too)
  const tabX = OX + AW / 2 - (tabW * TABS.length + tg * (TABS.length - 1)) / 2;
  // one label size for every tab, the largest at which the longest label fits
  const tabS = Math.min(17 * s, ...TABS.map(([, l]) => (tabW - 18 * s) * 17 * s / ui.measure(l, 17 * s)));
  for (const [i, [id, label]] of TABS.entries()) {
    const on = tab === id;
    ui.button('tab:' + id, label, tabX + i * (tabW + tg), tabY, tabW, tabH, { kind: on ? 'gold' : 'hud', size: tabS });
  }
  ctx.restore();
  }
  if (part === 'head') return;
  if (stg) { // the wanted item (a marked way in): a ring round its button, the hand on it
    const SC0 = state.scroll || {}, HL0 = SC0.hl, look0 = HL0 ? focusLook(HL0, t, ui.calm) : null;
    if (HL0 && !look0 && t - HL0.t0 >= 0) SC0.hl = null;
    if (look0 && stg.item.key === HL0.key) { focusDraw(ctx, ui, look0, stg.btn, 20 * s, s); if (look0.point) focusHand(ctx, look0, { x: stg.btn.x + stg.btn.w * 0.82, y: stg.btn.y + stg.btn.h * 0.7, side: stg.btn.x + stg.btn.w - 1 * s }, s, { y: 0, h: H }); }
    return;
  }

  // ---- body: one scrolling column of rows (section headings, card rows, the coin-pack grid)
  const rows = [];
  let packHit = null;
  const add = (h, draw, key, before = gap) => rows.push({ h, draw, key, before });
  // 0.8.10 (mykee: the shop must open ON the item the player tapped): which row holds each card, and where each was drawn
  const SC0 = state.scroll || {}, rowOf = {}, HL = SC0.hl, hit = (key) => { rowOf[key] = rows.length; };
  let hlR = null; const mark = (key, x, y, w, h, chip) => { if (HL && HL.key === key) hlR = { x, y, w, h, chip }; }; // chip: its price button (the hand points there)
  const head = (title, key) => { add(D.headH * s, (x, y, w) => {
    const sz = 12.5 * s, tw2 = ui.measure(title.toUpperCase(), sz), cx = x + w / 2, cy = y + D.headH * s / 2;
    ctx.fillStyle = 'rgba(255,236,200,0.28)';
    ctx.fillRect(x + 6 * s, cy - 0.75 * s, w / 2 - tw2 / 2 - 16 * s, 1.5 * s); ctx.fillRect(cx + tw2 / 2 + 10 * s, cy - 0.75 * s, w / 2 - tw2 / 2 - 16 * s, 1.5 * s);
    ui.text(title.toUpperCase(), cx, cy, { size: sz, align: 'center', color: 'rgba(255,240,214,0.9)', tag: 'store:sec:' + title });
  }, key, rows.length ? 16 * s : 0); rows[rows.length - 1].head = true; };
  // cards, `cols` to a row; an odd last card stretches over the whole row (no hole in the grid)
  const cards = (items, key, ch = D.cardH * s) => {
    for (let i = 0; i < items.length; i += cols) {
      const R = items.slice(i, i + cols), rh = R.some((it) => it.tall) ? ch * 1.2 : ch; // a long line (Premium) gets a taller row
      R.forEach((it) => hit(it.key));
      add(rh, (x, y, w) => { const k = R.length, cwi = (w - (k - 1) * gap) / k; R.forEach((it, j) => { drawCard(ui, ctx, it, x + j * (cwi + gap), y, cwi, rh, s, t, k === 1); mark(it.key, x + j * (cwi + gap), y, cwi, rh); }); }, i ? null : key, rows.length && rows[rows.length - 1].head ? 6 * s : gap);
    }
  };

  // icon tiles: 3 to a row upright, 5-6 on a wide screen; a short last row is centred
  const tn = cols === 1 ? 3 : Math.max(4, Math.min(6, Math.floor((cw + gap) / (138 * s + gap))));
  const tiles = (items, key, n = tn) => {
    const tn = n, tw = (cw - (tn - 1) * gap) / tn;
    // 0.8.16: a power that needs two lines at the one size: every tile of this grid gets the taller pill room, and the
    // tiles grow by as much, so no egg is drawn smaller for it
    // 0.8.18: a grid with any power gives every tile the one two-line chip room (a tile without a power keeps it empty,
    // so the names and the prices of a row stand on the same lines); the tiles grow by the room and the even gaps
    const pk2 = items.some((it) => it.perk);
    const th = tileRowH(items, cw, cols, tn, gap, s);
    items.forEach(tileLook);
    items.forEach((it) => { if (st.missed.includes(it.key)) it.missed = true; }); // a try he let end: its glowing outline
    const pkS = pk2 ? Math.min(...items.filter((it) => it.perk).map((it) => perkFit(ui, it.perk.line, perkRoom(tw, s), s).size / s)) : 0;
    items.forEach((it) => { it.pkH = pk2 ? PERK_H : null; it.pkS = pkS; });
    for (let i = 0; i < items.length; i += tn) {
      const R = items.slice(i, i + tn);
      R.forEach((it) => hit(it.fkey || it.key)); // (fkey: the sale row's own focus key, 'sale:skin:galaxy', so a hand lands on the sale tile)
      add(th, (x, y, w) => { const x1 = x + (w - (R.length * tw + (R.length - 1) * gap)) / 2; R.forEach((it, j) => { const chip = drawTile(ui, ctx, it, x1 + j * (tw + gap), y, tw, th, s, t); mark(it.fkey || it.key, x1 + j * (tw + gap), y, tw, th, chip); }); }, i ? null : key, rows.length && rows[rows.length - 1].head ? 6 * s : gap);
    }
  };

  const freeRow = () => { head('Free today', 'free'); tiles(freeTiles(st, { ...state, adReady, adCooldownLeft })); };
  // FOR YOU (the lead's engine fills state.forYou: [{ key, why }], 0 to 3): coin tiles with a "why" ribbon; none, no row
  const forYouRow = () => {
    if (fyTop.length) return; // (it leads the page already)
    const L = fyItems();
    if (L.length) { head('For you', 'foryou'); tiles(L); }
  };
  const dealRow = () => { // TODAY'S DEAL (none when nothing is left to offer)
    if (!st.deal) return;
    head("Today's deal", 'deal');
    const dh = Math.max(196 * s, 150 * s + 54);
    add(dh, (x, y, w) => { const dw = Math.min(w, 520 * s); drawDeal(ui, ctx, st.deal, x + (w - dw) / 2, y, dw, dh, s, t, st); }, null, 6 * s);
  };
  const saleRows = () => saleGroups.forEach((G) => { head(G.head, G.id); tiles(G.items); });
  if (tab === 'deals' && !money) { // web: nothing for money; the free row, then where coins go
    saleRows(); freeRow(); forYouRow(); dealRow();
    head('Spend your coins');
    const go = (tabId, name, chip, icon) => ({ key: 'go:' + tabId, name, line: '', flash: 99, icon, btn: { label: chip, kind: 'secondary' } });
    tiles([
      go('boosters', 'Power-ups', 'Boosts', (c, cx, cy, it, tt) => { drawBoosterIcon(c, 'golden', cx - it * 0.16, cy, it * 0.5, tt); drawStrikeToken(c, 'thunder', cx + it * 0.18, cy + it * 0.08, it * 0.2, tt, true); }),
      go('hens', 'Hens', 'Outfits', (c, cx, cy, it, tt) => drawHenSkinPreview(c, 'santa', cx, cy + it * 0.04, it * 0.84, tt)),
      go('skins', 'Eggs', 'Skins', (c, cx, cy, it, tt) => { drawSkinPreview(c, 'galaxy', cx - it * 0.16, cy, it * 0.56, tt); drawSkinPreview(c, 'dino', cx + it * 0.18, cy + it * 0.06, it * 0.5, tt); }),
    ]);
  } else if (tab === 'deals') {
    // 2026-11-20 shop 2.0 (research: Brawl Stars' free daily item, Royal Match's three-tier bundles, value badges): the shop
    // gives before it asks. FREE TODAY, then the three bundles (Unlock Everything the hero), then the repeatable Helper
    // Bundle and the bank, the coin packs last. No popups on entering.
    // 0.8.9 (mykee: "smooth and easy to understand"): one card language, in this order: FREE TODAY, FOR YOU, TODAY'S
    // DEAL, BUNDLES (the same tall card for all three, the hero gold with the page's one "Best value"), COINS, MORE
    // 0.8.21 (mykee: "the best value is 4.99, but 2.99 shows first and I have to scroll"): the page opens on the packs'
    // carousel, The Whole Coop in its centre, with nothing to scroll; today's deal, the free things and the coins below
    const row = packRow, carousel = packCar, land = landP;
    if (!carousel) saleRows(); // 2026-12-04: the sale first (2026-12-09 Featured A: the packs lead, the sale and the Christmas looks under them)
    if (carousel) {
      // 2026-12-09 FEATURED A (mykee 10:53): the hero Coop card, the step-up line, the Golden Pass and the Starter Nest
      const FL = featLay(row, cw, s, cols === 2);
      row.forEach((sku) => hit('iap:' + sku));
      add(FL.h, (x, y) => { drawFeatA(ui, ctx, row, x, y, cw, s, t, st, enT, mark, cols === 2); }, 'bundles', 18 * s);
      saleRows();
    }
    dealRow(); freeRow(); forYouRow();
    if (!carousel) head('Bundles', 'bundles');
    const H0 = BUNDLES.includes(state.hero) ? state.hero : PREMIUM; // the lead's engine may pick the hero and the order
    const ORD = Array.isArray(state.order) && state.order.length ? [...state.order.filter((k) => BUNDLES.includes(k)), ...BUNDLES.filter((k) => !state.order.includes(k))] : state.hero && BUNDLES.includes(state.hero) ? [H0, ...BUNDLES.filter((k) => k !== H0)] : BUNDLES;
    const forSale = carousel ? [] : ORD.filter((sku) => iapAvailable(wallet, sku)), owned = carousel ? [] : ORD.filter((sku) => !iapAvailable(wallet, sku));
    const hero = (sku) => sku === H0, tag = (sku) => (sku === H0 ? 'Best value' : null);
    if (cols === 2 && forSale.length) { // wide: the bundles side by side, the hero in the middle
      // each card's width by how much it holds (the hero's strip has the most icons)
      const wt = forSale.map((sku) => (hero(sku) ? 1.15 : sku === 'starter_nest' ? 0.8 : 1.05)), unit = (cw - (forSale.length - 1) * gap) / wt.reduce((a, b) => a + b, 0), artH = 92 * s;
      const rh = Math.max(...forSale.map((sku, j) => bundleTallH(sku, unit * wt[j], artH, s, hero(sku))));
      forSale.forEach((sku) => hit('iap:' + sku));
      add(rh, (x, y) => { let xx = x; forSale.forEach((sku, j) => { drawBundleTall(ui, ctx, sku, xx, y, unit * wt[j], rh, s, t, st, { hero: hero(sku), artH, tag: tag(sku) }); mark('iap:' + sku, xx, y, unit * wt[j], rh); xx += unit * wt[j] + gap; }); }, null, 6 * s);
    } else {
      forSale.forEach((sku, i) => {
        const artH = (hero(sku) ? 150 : 118) * s, h = bundleTallH(sku, cw, artH, s, hero(sku));
        hit('iap:' + sku);
        add(h, (x, y, w) => { drawBundleTall(ui, ctx, sku, x, y, w, h, s, t, st, { hero: hero(sku), artH, tag: tag(sku) }); mark('iap:' + sku, x, y, w, h); }, null, i ? gap : 6 * s);
      });
    }
    for (const sku of owned) add(52 * s, (x, y, w) => drawOwnedRow(ui, ctx, sku, x, y, w, 52 * s, s, t, st), null, forSale.length ? gap : 6 * s);
    head('Coins', 'coins');
    // the three coin packs in a row, cheapest first (2026-12-09: the $3.99 chest, "Best value", is the end of the ladder)
    const pc = 3, phh = D.packH * s;
    const PACKS = COIN_PACKS;
    for (let i = 0; i < PACKS.length; i += pc) {
      const R = PACKS.slice(i, i + pc);
      R.forEach((sku) => hit('iap:' + sku));
      add(phh, (x, y, w) => { const cwi = (w - (pc - 1) * gap) / pc; R.forEach((sku, j) => { drawPack(ui, ctx, sku, x + j * (cwi + gap), y, cwi, phh, s, t, st); mark('iap:' + sku, x + j * (cwi + gap), y, cwi, phh); }); }, null, i ? gap : 6 * s);
    }
    head('More', 'bank'); // the repeatable Helper Bundle (the same card as the bundles upright) and the bank
    if (cols === 1) { const artH = 118 * s, hh = bundleTallH('bundle_helper', cw, artH, s, false); add(hh, (x, y, w) => drawBundleTall(ui, ctx, 'bundle_helper', x, y, w, hh, s, t, st, { artH }), null, 6 * s); }
    else { const hh = 156 * s; add(hh, (x, y, w) => drawBundleWide(ui, ctx, 'bundle_helper', x, y, w, hh, s, t, st), null, 6 * s); }
    cards([bankItem(st)]);
  } else if (tab === 'hens') {
    const sets = SET_ORDER.filter((id) => setAvailable(wallet, id));
    const inS = (it) => it.owned || !offSeason(it.key, st.now); // (2026-12-09: a Christmas look out of season is off the shelf)
    if (sets.length) { head('Sets', 'sets'); tiles(sets.map((id) => setItem(id, st)).filter(inS), null, cols === 1 ? 2 : 4); head('Outfits'); } // two big tiles a row: the pair is the picture
    tiles(HEN_SKIN_ORDER.filter((id) => money || !HEN_SKINS[id].premium).map((id) => henItem(id, st)).filter(inS));
  } else tiles([...SKIN_ORDER, ...TRAIL_SKINS.filter((id) => ownsSkin(wallet, id))].map((id) => skinItem(id, st)).filter((it) => it.owned || !offSeason(it.key, st.now)));

  // a long list scrolls between the tabs and the bottom; cards cut by the edge keep a tap area only inside the list and
  // record nothing for the overlap check
  const SC = state.scroll || { y: 0, v: 0, max: 0 }, vt = Math.max(bodyTop - 4 * s, tabY + tabH + 6.5), vb = OY + AH; // (lint819: a row scrolled up stops 6 px under the tabs)
  const dt = Math.min(0.1, Math.max(0, t - (SC.t || t))); SC.t = t;
  const lim = ui.calm ? 0 : 110 * s; // 0.8.7: the one scroll feel (scroll.js): a fling glides, the ends stretch and settle
  if (!state.dragging) glideStep(SC, dt, lim);
  let total = 0;
  const at = {};
  rows.forEach((R, i) => { total += i ? R.before : 0; }); rows.forEach((R) => { total += R.h; });
  // 0.8.23 a list shorter than the page (the web's Free tab): the room left is shared out evenly over, between and under
  // its sections, so the page is one balanced column from the tabs to the bottom edge (it stood at the top over a bare band)
  const heads = rows.filter((R) => R.head).length, air = total < avail && heads ? Math.min(70 * s, (avail - total) / (heads + 1)) : 0;
  total = 0;
  rows.forEach((R, i) => { total += (i ? R.before : 0) + (R.head ? air : 0); R.off = total; if (R.key) at[R.key] = total; total += R.h; });
  SC.max = Math.max(0, total - avail);
  if (SC.want) { // a section ('coins', 'bank', 'premium'...) lands at the top; a card ('chick:frost', 'iap:coins_s') a little under it, whole, and gets a ring
    const ri = rowOf[SC.want], R = ri != null ? rows[ri] : null;
    if (R) {
      const to = focusY(R.off, R.h, avail, SC.max, s);
      if (!SC.point && !ui.calm) SC.y = Math.max(0, to - 56 * s); // a plain jump (a row, a card): set close, then one soft settle
      focusTrip(SC, to, ui.calm); // 0.8.16: the mark's pick is scrolled to from where the list stands (about 0.4 s), not jumped to
      SC.hl = { key: SC.want, t0: t, dur: SC.hlDur || 1.2, point: !!SC.point }; // the ring (and the hand) stay ~4 s or until a touch
    } else if (at[SC.want] != null) { SC.y = at[SC.want] - (rows[0] && at[SC.want] ? 4 * s : 0); SC.v = 0; }
    SC.want = null;
  }
  SC.y = Math.max(-lim, Math.min(SC.max + lim, SC.y));
  const y0 = bodyTop - snapPx(SC.y, state.dpr || 1); // 2026-11-20: a short list starts at the top (the web's Free tab floated mid-screen)
  const clipped = (y, h, draw) => {
    if (y + h < vt || y > vb) return;
    const n0 = ui.rects.length, nb = ui.buttons.length;
    draw();
    if (y < vt || y + h > vb) {
      ui.rects.length = n0;
      for (let k = ui.buttons.length - 1; k >= nb; k--) { const b = ui.buttons[k], t2 = Math.max(b.y, vt), b2 = Math.min(b.y + b.h, vb); if (b2 - t2 < 8 * s || (b2 - t2 < b.h - 0.5 && b2 - t2 < 44 * ui.u)) ui.buttons.splice(k, 1); else { b.r0 = b.r0 || { x: b.x, y: b.y, w: b.w, h: b.h }; b.y = t2; b.h = b2 - t2; } } // (r0: its size before the window cut it, for the layout checker; 2026-12-13 what shows of a cut button under a finger's width takes no tap, as on the map)
    }
  };
  const x0 = OX + AW / 2 - cw / 2;
  ctx.save(); ctx.beginPath(); ctx.rect(0, vt, W, vb - vt); ctx.clip();
  for (const R of rows) { const y = y0 + R.off; clipped(y, R.h, () => R.draw(x0, y, cw)); }
  // the wanted card: a pulsing gold ring (Calm motion: a still one), ui/focus.js
  const look = HL ? focusLook(HL, t, ui.calm) : null;
  if (HL && !look && t - HL.t0 >= 0) SC.hl = null;
  if (hlR && look) focusDraw(ctx, ui, look, hlR, 20 * s, s);
  ctx.restore();
  // the hand taps the card's price chip from below it (never over the art or the price); only while the chip is in the list
  if (hlR && look && look.point && hlR.chip && hlR.chip.y > vt && hlR.chip.y + hlR.chip.h < vb) focusHand(ctx, look, { x: hlR.chip.x + hlR.chip.w * 0.82, y: hlR.chip.y + hlR.chip.h * 0.7, side: hlR.chip.x + hlR.chip.w - 1 * s }, s, { y: vt, h: vb - vt });
  if (SC.max > 0 && !ui.calm) { // a thin scroll thumb
    const th = Math.max(30 * s, (vb - vt) * (vb - vt) / (SC.max + vb - vt)), ty = vt + Math.max(0, Math.min(1, SC.y / SC.max)) * (vb - vt - th - 4 * s);
    ui.roundRect(OX + AW - 5 * s, ty, 3 * s, th, 1.5 * s); ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fill();
  }
}

// one coin pack in the Deals grid: the pile, the amount, the price; the Sack's "Recommended" pill
function drawPack(ui, ctx, sku, x, y, w, h, s, t, st) {
  const P = IAP[sku], lip = 4 * s, fh = h - lip, p = 9 * s, fl = flashOf(st, 'iap:' + sku), fa = fl < 0.9 ? 1 - fl / 0.9 : 0;
  const rec = !!P.tag; // 0.8.21: the 4.99 Sack, the one highlighted pack (gold, "Recommended"); no other badge
  ui.frame(x, y, w, fh, { s, r: 16 * s, fw: (rec ? 6 : 4.5) * s, lip, record: true, tag: 'panel:card:' + sku, ...(rec ? { wa: '#fff1a8', wb: '#ffc83a', wc: '#c98a10', glow: '#ffe27a', glowA: Math.max(fa, ui.calm ? 0 : 0.2 + 0.12 * Math.sin(t * 2.2)) } : { glow: '#ffe27a', glowA: fa }) });
  ui.buttons.push({ id: 'tile:iap:' + sku, x, y, w, h: fh }); // the whole card: its sheet first
  const bh = 42 * s, amH = 26 * s, artH = fh - 2 * p - bh - amH - 4 * s;
  ui.well(x + p, y + p, w - 2 * p, artH, { s, r: 12 * s, a: '#cfe9fb', b: '#eaf6ff', shade: 'rgba(20,70,130,0.28)', border: 'rgba(60,90,130,0.55)' });
  ui.record({ x: x + p, y: y + p, w: w - 2 * p, h: artH }, 'store:icon:' + sku);
  const bounce = fl < 0.6 ? 1 + 0.18 * Math.sin((fl / 0.6) * Math.PI) : 1;
  coinPile(ctx, x + w / 2, y + p + artH * 0.56, Math.min(artH * 1.05, w * 0.7) * bounce, COIN_PACKS.indexOf(sku) + 2, t);
  if (rec) pill(ui, ctx, P.tag, x + p + 5 * s, y + p + 5 * s, 11.5 * s, '#e8402e', 'store:tag:' + sku, s, 'store:icon:' + sku); // 0.8.21: "Recommended" on the 4.99 Sack only (no "Most popular": we have no data to say it)
  ui.num(fmtNum(P.coins), x + w / 2, y + p + artH + 4 * s + amH / 2, { size: 21 * s, align: 'center', maxW: w - 2 * p, tag: 'store:amt:' + sku });
  ui.button('tile:iap:' + sku, st.price(sku), x + p, y + fh - p - bh, w - 2 * p, bh, { kind: rec ? 'gold' : 'primary', size: 17 * s, shimmer: rec });
}

// ---------------------------------------------------------------- egg skins and chests

// An egg of the given skin, centered at (cx, cy), egg height h (y-down local space).
export function drawSkinPreview(ctx, id, cx, cy, h, t = 0) {
  if (drawEggSkinArt(ctx, id, cx, cy, h, t)) return; // 2026-11-16: the newer egg skins (render/eggskins.js)
  const w = h * 0.78;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  eggPath(ctx, w, h);
  let fill = '#fff3d6', edge = '#6b4a20';
  if (id === 'dino') {
    const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    g.addColorStop(0, '#a6e36f');
    g.addColorStop(1, '#4fae3d');
    fill = g;
    edge = '#25601f';
  } else if (id === 'golden') {
    const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    g.addColorStop(0, '#fff3a6');
    g.addColorStop(0.5, '#ffc628');
    g.addColorStop(1, '#c97d06');
    fill = g;
    edge = '#8a5200';
  } else if (id === 'striped') {
    fill = '#fff3d6';
  }
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.save();
  ctx.clip();
  if (id === 'speckled') {
    ctx.fillStyle = '#8a5a2b';
    const sp = [[-0.2, -0.28, 0.035], [0.12, -0.34, 0.025], [0.02, -0.12, 0.04], [-0.26, 0.02, 0.028], [0.24, -0.04, 0.035], [-0.08, 0.16, 0.03], [0.16, 0.2, 0.04], [-0.22, 0.28, 0.025], [0.02, 0.36, 0.03], [0.3, 0.3, 0.02]];
    for (const [x, y, r] of sp) {
      ctx.beginPath();
      ctx.ellipse(x * w * 1.3, y * h, r * w * 1.2, r * w, 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === 'striped') {
    const cols = ['#e5483a', '#3f7be0'];
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = cols[i % 2];
      ctx.beginPath();
      const y0 = -h * 0.28 + i * h * 0.2;
      ctx.moveTo(-w, y0);
      for (let k = 0; k <= 8; k++) ctx.lineTo(-w / 2 + (k / 8) * w, y0 + (k % 2 ? 1 : -1) * h * 0.03);
      ctx.lineTo(w, y0);
      ctx.lineTo(w, y0 + h * 0.1);
      for (let k = 8; k >= 0; k--) ctx.lineTo(-w / 2 + (k / 8) * w, y0 + h * 0.1 + (k % 2 ? 1 : -1) * h * 0.03);
      ctx.lineTo(-w, y0 + h * 0.1);
      ctx.closePath();
      ctx.fill();
    }
  } else if (id === 'dino') {
    ctx.fillStyle = '#2f7d2a';
    for (const [x, y, r] of [[-0.16, -0.25, 0.1], [0.18, -0.06, 0.13], [-0.14, 0.14, 0.09], [0.1, 0.3, 0.08], [-0.02, -0.02, 0.05]]) {
      ctx.beginPath();
      ctx.ellipse(x * w * 1.4, y * h, r * w, r * w * 0.8, 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,220,0.55)';
    ctx.beginPath();
    ctx.moveTo(-w * 0.5, h * 0.36);
    for (let k = 0; k <= 6; k++) ctx.lineTo(-w * 0.5 + (k / 6) * w, h * (k % 2 ? 0.36 : 0.3));
    ctx.lineTo(w * 0.5, h * 0.6);
    ctx.lineTo(-w * 0.5, h * 0.6);
    ctx.fill();
  } else if (id === 'golden') {
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    const sw = (((t * 0.35) % 1) * 2 - 0.5) * w * 1.6 - w * 0.3;
    ctx.rotate(0.5);
    ctx.fillRect(sw, -h, w * 0.18, h * 2);
  }
  ctx.restore();
  eggPath(ctx, w, h);
  ctx.lineWidth = Math.max(1.2, h * 0.045);
  ctx.strokeStyle = edge;
  ctx.stroke();
  // gloss
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = Math.max(1.2, h * 0.04);
  ctx.beginPath();
  ctx.arc(0, h * 0.04, w * 0.36, Math.PI * 1.1, Math.PI * 1.4);
  ctx.stroke();
  ctx.restore();
}

// The treasure chest. s is the chest's width; state 'locked' | 'ready' | 'open'.
// 0.8.21 (mykee 2026-12-02: "you have animated properly everything other than the treasure chest ... rework the
// treasure animation, the opening chest animation, wherever it is"): redrawn (planks, a gold rim, riveted bands, a lock
// plate, a lined lid) and it OPENS. age = seconds since it opened: it crouches, the lock flies off, the lid is thrown
// back with a bounce, light pours out, coins fountain up and a heap rises in its mouth; then it rests open (age left
// out = at rest). rattle 0..1 = the wait before it opens (the lid jumps over a line of light). A chest that is ready
// hops and peeks by itself every few seconds. Same box as before: the rim is at cy, the lid above, the body below.
export const CHEST_OPEN_T = 1.5; // s: after this the opening has played out
const chBack = (x) => { const c1 = 1.70158, c3 = c1 + 1, q = x - 1; return 1 + c3 * q * q * q + c1 * q * q; };
const chSeg = (v, a, b) => (v <= a ? 0 : v >= b ? 1 : (v - a) / (b - a));
const chRnd = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
export function drawChest(ctx, cx, cy, s, t = 0, state = 'locked', age, rattle = 0) {
  if (!(s > 0)) return;
  ctx.save();
  ctx.translate(cx, cy);
  const ready = state === 'ready', open = state === 'open', dull = locked(state);
  const a = open ? (typeof age === 'number' ? Math.max(0, age) : 99) : -1, live = open && a < CHEST_OPEN_T + 0.3;
  rattle = ready ? Math.max(0, Math.min(1, rattle || 0)) : 0;
  // a ready chest asks to be opened: a small hop with a peek of light, every 2.6 s (not while it rattles)
  const ph = ready && !rattle ? ((t % 2.6) + 2.6) % 2.6 : 9, hop = ph < 0.46 ? Math.sin((ph / 0.46) * Math.PI) : 0;
  if (ready || open) { // the warmth round it
    const pulse = 0.5 + 0.5 * Math.sin(t * 4), g = ctx.createRadialGradient(0, 0, s * 0.1, 0, 0, s * (0.78 + 0.1 * pulse + 0.2 * rattle));
    g.addColorStop(0, `rgba(255,230,120,${(open ? 0.5 : 0.6) + 0.3 * rattle})`);
    g.addColorStop(1, 'rgba(255,230,120,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-s * 1.1, -s * 1.1, s * 2.2, s * 2.2);
  }
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // the whole chest: crouch, then a spring up as the lid goes (about its feet)
  const crouch = live ? chSeg(a, 0, 0.16) * (1 - chSeg(a, 0.17, 0.27)) : 0, spring = live && a > 0.2 ? Math.exp(-(a - 0.2) * 6.5) * Math.sin((a - 0.2) * 21) : 0;
  ctx.translate(0, 0.42 - 0.05 * hop);
  ctx.scale(1 + 0.1 * crouch - 0.09 * spring + 0.03 * hop, 1 - 0.15 * crouch + 0.13 * spring - 0.03 * hop);
  ctx.rotate(rattle ? Math.sin(t * 37) * 0.035 * rattle : hop ? Math.sin(ph * 30) * 0.03 * hop : 0);
  ctx.translate(0, -0.42);
  const edge = '#3d2410';
  const wood = dull ? ['#a8794a', '#6b4423'] : ['#d08a44', '#8a4f1f'], woodHi = dull ? '#c09460' : '#eaa860';
  const band = dull ? ['#c3cad1', '#6f777f'] : ['#ffe98a', '#d0900e'], bandHi = dull ? '#e8edf1' : '#fff7c4';
  const grad = (y0, y1, c) => { const g = ctx.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, c[0]); g.addColorStop(1, c[1]); return g; };
  const dome = () => { ctx.beginPath(); ctx.moveTo(-0.5, 0); ctx.bezierCurveTo(-0.5, -0.36, -0.3, -0.43, 0, -0.43); ctx.bezierCurveTo(0.3, -0.43, 0.5, -0.36, 0.5, 0); ctx.closePath(); };
  const rivet = (x, y) => { ctx.beginPath(); ctx.arc(x, y, 0.017, 0, Math.PI * 2); ctx.fillStyle = bandHi; ctx.fill(); ctx.lineWidth = 0.008; ctx.strokeStyle = edge; ctx.stroke(); };
  const k = open ? (a >= 0.5 ? 1 : chBack(chSeg(a, 0.2, 0.5))) : 0; // the lid's travel (it overshoots, then sits)
  const mouthY = -0.02;

  // ---- behind the body: the open lid (its lined inside), the light, the dark mouth
  if (k > 0.42) {
    const v = (k - 0.42) / 0.58;
    ctx.save();
    ctx.translate(0, -0.1); ctx.scale(0.97, 1.16 * v);
    dome(); ctx.fillStyle = grad(-0.43, 0, ['#8f2433', '#4d0f1a']); ctx.fill(); // the lining
    ctx.save(); dome(); ctx.clip();
    ctx.strokeStyle = 'rgba(255,214,110,0.9)'; ctx.lineWidth = 0.05;
    ctx.beginPath(); ctx.moveTo(-0.44, 0); ctx.bezierCurveTo(-0.44, -0.3, -0.27, -0.37, 0, -0.37); ctx.bezierCurveTo(0.27, -0.37, 0.44, -0.3, 0.44, 0); ctx.stroke(); // a gold trim inside its edge
    ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 0.014;
    for (const x of [-0.17, 0.17]) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x * 0.9, -0.42); ctx.stroke(); }
    ctx.restore();
    dome(); ctx.lineWidth = 0.04; ctx.strokeStyle = edge; ctx.stroke();
    ctx.restore();
  }
  if (open) {
    // the light out of its mouth: a fan of soft rays that sway, bright as the lid goes and calm after
    const rk = chSeg(a, 0.22, 0.5), burst = live ? 1 - chSeg(a, 0.3, 1.1) : 0;
    if (rk > 0) {
      ctx.save();
      for (let i = -3; i <= 3; i++) {
        const sway = Math.sin(t * 1.3 + i * 1.7) * 0.03, len = (0.62 + 0.1 * Math.sin(t * 2.1 + i) + 0.28 * burst) * rk, ang = i * 0.3 + sway, wd = 0.07 + 0.02 * (i % 2 ? 1 : 0);
        const x0 = i * 0.1, tx = x0 + Math.sin(ang) * len, ty = mouthY - Math.cos(ang) * len;
        const g = ctx.createLinearGradient(x0, mouthY, tx, ty);
        g.addColorStop(0, `rgba(255,244,170,${0.5 + 0.35 * burst})`); g.addColorStop(1, 'rgba(255,244,170,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(x0 - 0.035, mouthY); ctx.lineTo(tx - wd * (1 + burst), ty); ctx.lineTo(tx + wd * (1 + burst), ty); ctx.lineTo(x0 + 0.035, mouthY); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    // the mouth and the back wall
    ctx.beginPath(); ctx.ellipse(0, mouthY - 0.01, 0.47, 0.11, 0, 0, Math.PI * 2); ctx.fillStyle = '#2b1408'; ctx.fill(); ctx.lineWidth = 0.035; ctx.strokeStyle = edge; ctx.stroke();
    const fl = live ? 1 - chSeg(a, 0.2, 0.62) : 0; // the flash as the lid goes
    if (fl > 0 && a >= 0.2) {
      const r = 0.25 + 0.7 * (1 - fl), g = ctx.createRadialGradient(0, mouthY - 0.05, 0, 0, mouthY - 0.05, r);
      g.addColorStop(0, `rgba(255,255,255,${fl})`); g.addColorStop(0.5, `rgba(255,236,140,${0.7 * fl})`); g.addColorStop(1, 'rgba(255,236,140,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, mouthY - 0.05, r, 0, Math.PI * 2); ctx.fill();
    }
    // the heap rises in the mouth
    const hk = a >= 0.6 ? 1 : chBack(chSeg(a, 0.27, 0.6));
    if (hk > 0) {
      ctx.save();
      ctx.translate(0, 0.04); ctx.scale(0.6 + 0.4 * hk, hk); ctx.translate(0, -0.04);
      ctx.fillStyle = grad(-0.2, 0.05, ['#ffe27a', '#f0a81c']);
      ctx.beginPath(); ctx.moveTo(-0.44, 0.04); ctx.bezierCurveTo(-0.36, -0.11, -0.14, -0.16, 0, -0.16); ctx.bezierCurveTo(0.16, -0.16, 0.36, -0.1, 0.44, 0.04); ctx.closePath(); ctx.fill();
      ctx.lineWidth = 0.025; ctx.strokeStyle = '#8a5200'; ctx.stroke();
      for (const [x, y, r] of [[-0.27, -0.04, 0.085], [0.02, -0.12, 0.095], [0.27, -0.05, 0.085], [-0.11, -0.02, 0.075], [0.14, -0.01, 0.075]]) {
        ctx.save(); ctx.translate(x, y); ctx.scale(1 / s, 1 / s); drawCoin(ctx, 0, 0, r * s, t + x * 3); ctx.restore(); // (drawCoin works in pixels)
      }
      ctx.restore();
    }
  }

  // ---- the body
  const body = () => { ctx.beginPath(); ctx.moveTo(-0.5, 0); ctx.lineTo(0.5, 0); ctx.lineTo(0.47, 0.39); ctx.quadraticCurveTo(0, 0.45, -0.47, 0.39); ctx.closePath(); };
  body(); ctx.fillStyle = grad(0, 0.45, wood); ctx.fill();
  ctx.save(); body(); ctx.clip();
  ctx.strokeStyle = 'rgba(0,0,0,0.2)'; ctx.lineWidth = 0.014; // plank seams, and a line of light on each plank
  for (const y of [0.17, 0.29]) { ctx.beginPath(); ctx.moveTo(-0.5, y); ctx.quadraticCurveTo(0, y + 0.03, 0.5, y); ctx.stroke(); }
  ctx.strokeStyle = woodHi; ctx.globalAlpha = 0.5; ctx.lineWidth = 0.012;
  for (const y of [0.105, 0.2, 0.32]) { ctx.beginPath(); ctx.moveTo(-0.26, y); ctx.lineTo(-0.12, y + 0.004); ctx.moveTo(0.1, y + 0.02); ctx.lineTo(0.24, y + 0.016); ctx.stroke(); }
  ctx.globalAlpha = 1;
  ctx.fillStyle = grad(0, 0.08, band); ctx.fillRect(-0.5, 0, 1, 0.075); ctx.lineWidth = 0.016; ctx.strokeStyle = edge; ctx.beginPath(); ctx.moveTo(-0.5, 0.075); ctx.lineTo(0.5, 0.075); ctx.stroke(); // the rim
  for (const bx of [-0.35, 0.35]) { // the bands, riveted
    ctx.fillStyle = grad(0, 0.45, band); ctx.fillRect(bx - 0.055, 0, 0.11, 0.46);
    ctx.lineWidth = 0.016; ctx.strokeStyle = edge; ctx.strokeRect(bx - 0.055, -0.01, 0.11, 0.48);
    ctx.fillStyle = bandHi; ctx.globalAlpha = 0.6; ctx.fillRect(bx - 0.04, 0.085, 0.02, 0.3); ctx.globalAlpha = 1;
  }
  ctx.restore();
  for (const bx of [-0.35, 0.35]) { rivet(bx, 0.14); rivet(bx, 0.33); }
  body(); ctx.lineWidth = 0.04; ctx.strokeStyle = edge; ctx.stroke();
  // the lock plate
  const plate = () => { ctx.beginPath(); ctx.moveTo(-0.09, 0.01); ctx.lineTo(0.09, 0.01); ctx.lineTo(0.09, 0.15); ctx.quadraticCurveTo(0.09, 0.22, 0, 0.25); ctx.quadraticCurveTo(-0.09, 0.22, -0.09, 0.15); ctx.closePath(); };
  plate(); ctx.fillStyle = grad(0, 0.25, band); ctx.fill(); ctx.lineWidth = 0.022; ctx.strokeStyle = edge; ctx.stroke();
  ctx.fillStyle = dull ? '#3a3f45' : '#5a3200'; ctx.beginPath(); ctx.arc(0, 0.11, 0.028, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(-0.012, 0.11, 0.024, 0.07);

  // ---- the lid from outside: shut (it may jump), or on its way up (it flattens as it tips back)
  if (k <= 0.42) {
    const u = k / 0.42, jump = rattle ? rattle * 0.06 * (0.5 + 0.5 * Math.sin(t * 44)) : 0.045 * hop, lift = jump + 0.13 * u;
    if (lift > 0.004) { ctx.fillStyle = '#fff6b8'; ctx.fillRect(-0.46, -lift - 0.005, 0.92, lift + 0.01); } // the light inside
    ctx.save();
    ctx.translate(0, -lift); ctx.rotate(rattle ? rattle * 0.05 * Math.sin(t * 31) : 0); ctx.scale(1, Math.max(0.06, 1 - u * 0.94));
    dome(); ctx.fillStyle = grad(-0.43, 0, [woodHi, wood[1]]); ctx.fill();
    ctx.save(); dome(); ctx.clip();
    ctx.strokeStyle = 'rgba(0,0,0,0.2)'; ctx.lineWidth = 0.014;
    for (const y of [-0.15, -0.28]) { ctx.beginPath(); ctx.moveTo(-0.5, y); ctx.quadraticCurveTo(0, y - 0.035, 0.5, y); ctx.stroke(); }
    ctx.fillStyle = grad(-0.08, 0, band); ctx.fillRect(-0.5, -0.075, 1, 0.08); ctx.lineWidth = 0.016; ctx.strokeStyle = edge; ctx.beginPath(); ctx.moveTo(-0.5, -0.075); ctx.lineTo(0.5, -0.075); ctx.stroke();
    for (const bx of [-0.35, 0.35]) {
      ctx.fillStyle = grad(-0.43, 0, band); ctx.fillRect(bx - 0.055, -0.46, 0.11, 0.47);
      ctx.lineWidth = 0.016; ctx.strokeStyle = edge; ctx.strokeRect(bx - 0.055, -0.47, 0.11, 0.48);
      ctx.fillStyle = bandHi; ctx.globalAlpha = 0.6; ctx.fillRect(bx - 0.04, -0.36, 0.02, 0.27); ctx.globalAlpha = 1;
    }
    ctx.restore();
    for (const bx of [-0.35, 0.35]) rivet(bx, -0.2);
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 0.026;
    ctx.beginPath(); ctx.moveTo(-0.22, -0.31); ctx.quadraticCurveTo(-0.1, -0.385, 0.06, -0.385); ctx.stroke();
    dome(); ctx.lineWidth = 0.04; ctx.strokeStyle = edge; ctx.stroke();
    if (!open || a < 0.17) { // the hasp over the plate (it flies off when the chest opens)
      ctx.fillStyle = grad(-0.1, 0.06, band); ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-0.05, -0.1, 0.1, 0.17, 0.03); else ctx.rect(-0.05, -0.1, 0.1, 0.17);
      ctx.fill(); ctx.lineWidth = 0.02; ctx.strokeStyle = edge; ctx.stroke();
    }
    ctx.restore();
  }
  if (ready) {
    sparkle(ctx, 0.38 + 0.02 * Math.sin(t * 5), -0.32, 0.12, 0.7 + 0.3 * Math.sin(t * 5));
    sparkle(ctx, -0.4, 0.1, 0.08, 0.7 + 0.3 * Math.sin(t * 5 + 2));
  }

  // ---- over everything while it opens: the hasp flying off, the coins, the twinkles
  if (open) {
    if (live && a >= 0.17 && a < 0.8) { // the hasp spins away
      const q = a - 0.17, x = 0.55 * q, y = -0.04 - 1.5 * q + 2.6 * q * q;
      ctx.save(); ctx.globalAlpha *= 1 - chSeg(q, 0.35, 0.6); ctx.translate(x, y); ctx.rotate(q * 14);
      ctx.fillStyle = grad(-0.085, 0.085, band); ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-0.05, -0.085, 0.1, 0.17, 0.03); else ctx.rect(-0.05, -0.085, 0.1, 0.17);
      ctx.fill(); ctx.lineWidth = 0.02; ctx.strokeStyle = edge; ctx.stroke();
      ctx.restore();
    }
    if (live) for (let i = 0; i < 10; i++) { // the fountain: each coin has its own throw; it tumbles up, falls in front and is gone
      const q = a - (0.24 + i * 0.04);
      if (q <= 0 || q > 1.05) continue;
      const vx = (((i * 7) % 10) / 9 - 0.5) * 1.7 + (chRnd(i, 1) - 0.5) * 0.2, vy = -(1.55 + chRnd(i, 2) * 0.75), x = vx * q, y = mouthY - 0.08 + vy * q + 2.1 * q * q;
      ctx.save(); ctx.globalAlpha *= 1 - chSeg(q, 0.75, 1.05);
      ctx.translate(x, y); ctx.scale(Math.max(0.15, Math.abs(Math.cos(q * 9 + i))), 1); ctx.scale(1 / s, 1 / s);
      drawCoin(ctx, 0, 0, (0.062 + 0.02 * chRnd(i, 3)) * s, t + i);
      ctx.restore();
    }
    const tw = (x, y, r, p0) => { const v = live ? chSeg(a, p0, p0 + 0.18) * (1 - chSeg(a, p0 + 0.3, p0 + 0.62)) : 0; if (v > 0.02) sparkle(ctx, x, y, r * (0.5 + 0.7 * v), v); };
    tw(-0.5, -0.42, 0.13, 0.3); tw(0.52, -0.5, 0.15, 0.4); tw(-0.3, -0.72, 0.11, 0.5); tw(0.24, -0.78, 0.12, 0.62); tw(0.6, -0.12, 0.1, 0.72);
    if (a >= 0.6) { // at rest: two stars that breathe over the heap
      const r0 = chSeg(a, 0.6, 0.9);
      sparkle(ctx, 0.31 + 0.03 * Math.sin(t * 4), -0.4, (0.1 + 0.03 * Math.sin(t * 6)) * r0, 1);
      sparkle(ctx, -0.33, -0.32 + 0.02 * Math.sin(t * 5), 0.07 * r0, 0.8);
    }
  }
  ctx.restore();
}

function locked(state) {
  return state !== 'ready' && state !== 'open';
}

// ---------------------------------------------------------------- level-intro booster picker

// state: { wallet, selected: Set of booster ids, lastTapped: id | null, t, rows: most rows of tiles (default 1), hide: ids not to offer }
// Fits inside (x, y, w, h). Ids: 'boost:<id>' per owned booster, 'shop:boosts' per booster still to get.
// 2026-11-23 (mykee: "for those levels we don't show it as an empty kind of a thing ... it should be dynamic"): the
// row is never half empty. The boosters you own come first (tap to take one, the count on its corner); the rest of the
// row is filled with boosters you can get, in full colour with their coin price (a tap opens the shop's Boosts row, the
// same price for everyone). Few tiles grow to fill the room; given the height (rows > 1) they become a grid with names.
// the tile layout the picker will use in (w, h): the one with the biggest tiles. used: the height it really needs
export function boosterLayout(ui, w, h, state) {
  const { wallet, rows: maxRows = 1, hide = [] } = state;
  const owned = BOOSTER_ORDER.filter((id) => ownedCount(wallet, id) > 0);
  const toGet = BOOSTER_ORDER.filter((id) => !owned.includes(id) && !hide.includes(id) && BOOSTERS[id] && BOOSTERS[id].price > 0).sort((a, b) => BOOSTERS[a].price - BOOSTERS[b].price);
  const u = ui.u;
  const gapV = Math.max(2, Math.min(8 * u, h * 0.06));
  const lineSize = Math.max(9, Math.min(14 * u, h * 0.24));
  const lineH = lineSize * 1.2;
  const gridH = Math.max(10, h - lineH - gapV);
  const gap = Math.min(10 * u, w * 0.03);
  let best = null;
  for (let r = 1; r <= Math.max(1, maxRows); r++) {
    const all = owned.length + toGet.length, perRow = r === 1 ? Math.min(all, Math.max(owned.length, 4, Math.floor((w + gap) / (62 * u + gap)))) : Math.ceil(all / r);
    if (owned.length > perRow * r) continue;
    const n = Math.min(all, perRow * r), cols = Math.ceil(n / r);
    const c = Math.min((w - (cols - 1) * gap) / cols, (gridH - (r - 1) * gap) / r, 130 * u);
    if (!best || c > best.c * 1.08) best = { r, cols, n, c };
  }
  const R = Math.ceil(best.n / best.cols);
  return { ...best, R, owned, toGet, gap, gapV, lineSize, lineH, gridH, used: R * best.c + (R - 1) * gap + gapV + lineH };
}
export function drawBoosterPicker(ui, ctx, x, y, w, h, state) {
  const { wallet, selected = new Set(), lastTapped = null, t = 0 } = state;
  const Lo = boosterLayout(ui, w, h, state), { owned, toGet, gap, cols, n, c, R, lineH, gapV, lineSize, gridH } = Lo, u = ui.u;
  const lineCy = y + gridH + gapV + lineH / 2;
  const items = [...owned.map((id) => ({ id, own: true })), ...toGet.map((id) => ({ id, own: false }))].slice(0, n);
  const named = c >= 84 * u; // big tiles carry the booster's name too
  const gy0 = y + (gridH - (R * c + (R - 1) * gap)) / 2;
  items.forEach((it, i) => {
    const row = Math.floor(i / cols), col = i % cols, inRow = Math.min(cols, n - row * cols);
    const cx = x + w / 2 - (inRow * c + (inRow - 1) * gap) / 2 + col * (c + gap), cy0 = gy0 + row * (c + gap), id = it.id, B = BOOSTERS[id];
    if (it.own) {
      const on = selected.has(id);
      ui.button('boost:' + id, '', cx, cy0, c, c, { kind: on ? 'primary' : 'tertiary' });
      const body = c - 5 * u * Math.min(1, c / 40);
      drawBoosterIcon(ctx, id, cx + c * 0.46, cy0 + body * (named ? 0.42 : 0.52), c * (named ? 0.5 : 0.6), t);
      if (named) ui.text(B.name, cx + c / 2, cy0 + c * 0.82, { size: Math.min(15 * u, c * 0.15), align: 'center', maxW: c - 10 * u, color: on ? '#fff' : C.ink, noRecord: true });
      if (on) ui.panel(cx - 2, cy0 - 2, c + 4, c + 2, { fill: 'rgba(0,0,0,0)', r: 16 * u, border: '#fff6c0', lw: Math.max(2, c * 0.05) });
      const br = Math.max(6, Math.min(c * 0.2, 16 * u)), bcx = cx + c - br - c * 0.04, bcy = cy0 + br + c * 0.04;
      ctx.beginPath(); ctx.arc(bcx, bcy, br, 0, Math.PI * 2); ctx.fillStyle = '#e8402e'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#5a110a'; ctx.stroke();
      ui.text(String(ownedCount(wallet, id)), bcx, bcy, { size: br * 1.25, align: 'center', maxW: br * 1.6, color: '#fff', noRecord: true });
      ui.record({ x: bcx - br, y: bcy - br, w: br * 2, h: br * 2, container: 'btn:boost:' + id }, 'picker:badge:' + id, 'picker:badge:' + id);
      if (on) { // check mark, bottom right
        const kx = cx + c - c * 0.2, ky = cy0 + c * (named ? 0.6 : 0.7), ks = c * 0.1;
        ctx.save(); ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(2, c * 0.06); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(kx - ks, ky); ctx.lineTo(kx - ks * 0.25, ky + ks * 0.8); ctx.lineTo(kx + ks * 1.1, ky - ks * 0.8); ctx.stroke(); ctx.restore();
      }
    } else { // one to get: its art in full colour, its name on a big tile, its price in coins
      const afford = ((wallet && wallet.coins) || 0) >= B.price;
      ui.button('shop:boosts', '', cx, cy0, c, c, { kind: 'tertiary', round: 14 * u });
      drawBoosterIcon(ctx, id, cx + c / 2, cy0 + c * (named ? 0.36 : 0.42), c * (named ? 0.46 : 0.56), t);
      const ps = Math.max(8, Math.min(c * 0.2, 17 * u)), pw = Math.min(c - 4 * u, ui.measure(String(B.price), ps) + ps * 2.1);
      if (named) ui.text(B.name, cx + c / 2, cy0 + c * 0.66, { size: Math.min(15 * u, c * 0.15), align: 'center', maxW: c - 10 * u, color: C.ink, noRecord: true });
      const py = cy0 + c - ps * 1.5 - (named ? 6 : 3) * u;
      ui.roundRect(cx + c / 2 - pw / 2, py, pw, ps * 1.5, ps * 0.75);
      ctx.fillStyle = afford ? 'rgba(42,26,10,0.88)' : 'rgba(42,26,10,0.6)'; ctx.fill();
      drawCoin(ctx, cx + c / 2 - pw / 2 + ps * 0.75, py + ps * 0.75, ps * 0.52, t);
      ui.text(String(B.price), cx + c / 2 - pw / 2 + ps * 1.3, py + ps * 0.75, { size: ps, color: afford ? '#ffe27a' : '#d8c8a8', maxW: pw - ps * 1.5, noRecord: true });
    }
  });
  const tapped = lastTapped && BOOSTERS[lastTapped] && ownedCount(wallet, lastTapped) > 0 ? BOOSTERS[lastTapped] : null;
  const str = tapped ? tapped.line : owned.length ? 'Tap a booster to use it this level' : 'Boosters give you a head start. Tap to see them.';
  ui.text(str, x + w / 2, lineCy, { size: lineSize, align: 'center', maxW: w, color: tapped ? C.ink : C.ink2, tag: owned.length ? 'picker:line' : 'picker:hint' });
}

// 0.8.14 (mykee: "I have never ever seen the boosters ... they are hiding right below the chicks pane"): the level card's
// boosters strip, pinned right above its big button on both tabs. A small BOOSTERS label, then one row of square tiles:
// the free video booster first (state.ad: its booster id), the boosters you own (count on the corner; a tap arms one for
// this level, the same 'boost:<id>' as the picker), then the cheapest ones to get with their coin price (a tap opens
// the shop's Boosts row). state.mark(x, y, r): the caller's pulsing mark, on the video tile and on each owned booster
// not armed yet. state.s: the card's scale. Fits in (x, y, w, h).
// 0.8.17 (mykee: "right now it has a heartbeat effect, but we might want an even more blinking effect so that the user
// will be able to point it out"): state.attn { calm, pointer(x, y, size, t) } replaces the pulsing marks with one effect
// on the whole row: a bright gold rim that blinks twice and rests (a 2.4 s loop), a shine that sweeps across the tiles
// after the blinks, and (attn.pointer, the caller's first visits of a session) a small tapping hand on the first tile.
// Calm: the rim stays bright and still, no sweep. The caller stops it for good on a level once the strip was touched.
// 0.8.23 (mykee 2026-12-04 02:59: the boosters' name "is too small and very close to the horizontal bar of booster. Make
// it a bit animated and kind of big so that users don't feel missed"): the strip's name is a display word now, gold with
// a dark edge (it was 14.5 px of brown on the brown soil, 5 px over the row's rim), with clear air between it and the
// rim. Its letters hop one after the other, a wave from left to right every 2.6 s, and a small star twinkles at each end
// of it. A tapped booster's name takes its place the same way (it pops in letter by letter). Calm: it stands still.
// The measures are shared with the card (main.js STRIP): lab the letters, labH their row, tg the air down to the tiles.
export const stripHead = (s, land) => (land ? { lab: 21 * s, labH: 21 * s, tg: 10 * s } : { lab: 22 * s, labH: 26 * s, tg: 14 * s }); // (the sizes of the card's own words: the coins' 21 on a phone held sideways, the level's 22 upright; lint819 FONTS)
export const stripHeadH = (s, land) => { const H = stripHead(s, land); return H.labH + H.tg; };
function stripName(ui, ctx, str, x, y, w, lab, labH, s, t, stars) {
  let size = lab, tw = ui.measure(str, size);
  if (tw > w - 8 * s) { size *= (w - 8 * s) / tw; tw = ui.measure(str, size); } // (a long name is set smaller, never cut)
  const cy = y + labH / 2, x0 = x + w / 2 - tw / 2, P = 2.6, n = str.length;
  const face = { grad: ['#fff8cf', '#ffc22e'], stroke: '#4a2408', strokeW: Math.max(2.5, size * 0.15), shadow: '#4a2408', shadowD: size * 0.075 };
  let px = x0;
  for (let i = 0; i < n; i++) {
    const ch = str[i], cw = ui.measure(str.slice(0, i + 1), size) - ui.measure(str.slice(0, i), size);
    if (ch !== ' ') {
      const q = ((((t - i * 0.07) % P) + P) % P) / 0.42, dy = ui.calm || q >= 1 ? 0 : -Math.sin(q * Math.PI) * size * 0.22;
      ui.text(ch, px, cy + dy, { ...face, size, noRecord: true, tag: 'strip:label:' + i });
    }
    px += cw;
  }
  ui.record({ x: x0, y: cy - size / 2, w: tw, h: size }, 'strip:label', undefined, (typeof __DEV__ !== 'undefined' && __DEV__) ? { kind: 'text', size } : null);
  if (stars && tw < w - 90 * s) for (const d of [-1, 1]) { // a small star at each end, twinkling in turn
    const sx = x + w / 2 + d * (tw / 2 + 16 * s), k = ui.calm ? 0.8 : 0.55 + 0.45 * Math.sin(t * 3.1 + (d > 0 ? Math.PI : 0)), r = 6.5 * s * (0.75 + 0.25 * k);
    ctx.save(); ctx.translate(sx, cy); ctx.rotate(ui.calm ? 0 : 0.25 * Math.sin(t * 1.3 + d)); ctx.globalAlpha *= 0.55 + 0.45 * k;
    ctx.beginPath(); for (let j = 0; j < 8; j++) { const a = (j * Math.PI) / 4 - Math.PI / 2, rr = j % 2 ? r * 0.36 : r; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } ctx.closePath();
    ctx.fillStyle = '#ffe27a'; ctx.fill(); ctx.lineWidth = 1.6 * s; ctx.strokeStyle = '#4a2408'; ctx.stroke();
    ctx.restore();
  }
}
export function drawBoosterStrip(ui, ctx, x, y, w, h, state) {
  const { wallet, selected = new Set(), lastTapped = null, t = 0, hide = [], ad = null, mark = null, first = [], last = [], teach = null, spot = null, tip = null, headR = 0 } = state, s = state.s || ui.u;
  // 2026-12-16 (mykee: the cream "Stuck? Try the Scarecrow" card covered the stage): state.tip names the booster that answers
  // this level; its tile leads the row with a ruby-gold halo, the label says "Stuck? Try the X" in the strip's own gold
  // letters, and a tap on it arms it (owned) or buys and arms it ('btip:use'). state.headR: room kept at the label row's
  // right end (the free boosters' bag); the label stays centred in what is left between equal margins.
  // 0.8.17 spot: a spend moment on one booster not owned ({ id, xf (its hop: dy, sx, sy, a), at(rect), buy }): its picture
  // hops in, main.js swings its price tag on it, and while it runs a tap on it buys it with coins (no trip to the shop)
  // (the ones this level has a use for lead, the ones it has no use for come last: a Scarecrow where no villain lives)
  const rank = (id) => (first.includes(id) ? 0 : last.includes(id) ? 2 : 1);
  const owned = BOOSTER_ORDER.filter((id) => ownedCount(wallet, id) > 0 && !hide.includes(id)).sort((a, b) => rank(a) - rank(b));
  const toGet = BOOSTER_ORDER.filter((id) => !owned.includes(id) && !hide.includes(id) && BOOSTERS[id] && BOOSTERS[id].price > 0).sort((a, b) => BOOSTERS[a].price - BOOSTERS[b].price);
  const { lab, labH, tg } = stripHead(s, !!state.land), c = Math.min(h - labH - tg, 64 * s), gap = 8 * s; // (lint819: the tiles stand at least 6 px under the BOOSTERS label; 0.8.23: far more, see stripHead)
  const all = [...(ad && BOOSTERS[ad] ? [{ id: ad, ad: true }] : []), ...owned.map((id) => ({ id, own: true })), ...toGet.map((id) => ({ id }))];
  if (tip) { const ti = all.findIndex((it) => it.id === tip && !it.ad); if (ti > 0) all.unshift(all.splice(ti, 1)[0]); }
  // 0.8.15: there are eight boosters now and the row holds six tiles. Every booster owned must be within reach (a
  // Scarecrow won on the Lucky Spin that cannot be picked is a broken promise), and no tile shrinks: when they do not
  // all fit, the last tile turns the row to its next page
  const fit = Math.max(1, Math.floor((w + gap) / (c + gap) + 0.001));
  // 0.8.17: with state.scroll ({ k, y }, kept by the caller) the row scrolls: ">>" at the start, "<<" at the end, both
  // between (economy.js stripView); a tap glides one page (ease-out, at once with Calm). Without it, the pages wrap.
  const S = state.scroll && all.length > fit && fit >= 3 ? state.scroll : null;
  const { items, more } = S ? { items: all, more: null } : pageOf(all, fit, state.page || 0);
  const n = S ? fit : items.length + (more ? 1 : 0);
  // the label: BOOSTERS, or the one just tapped and what it does
  // (0.8.15, a booster's lesson: one he owns, has never picked and this level has a use for is named before any tap,
  // with what it does, and its tile glows; no free booster is given for it)
  const say = lastTapped && BOOSTERS[lastTapped] && ownedCount(wallet, lastTapped) > 0 ? lastTapped : teach && BOOSTERS[teach] && ownedCount(wallet, teach) > 0 && !selected.has(teach) ? teach : null, tapped = say ? BOOSTERS[say] : null;
  let str = 'BOOSTERS';
  const tipB = !tapped && tip && BOOSTERS[tip] && all.some((it) => it.id === tip && !it.ad) ? BOOSTERS[tip] : null;
  if (tapped) str = tapped.name; // 0.8.19 (mykee, three times: no text explaining the power-ups): its name only; the tap plays what it does on the stage above
  else if (tipB) str = `Stuck? Try the ${tipB.name}`;
  stripName(ui, ctx, str, x + headR, y, w - 2 * headR, lab, labH, s, t, !tapped && !tipB);
  // 0.8.16: a full row runs edge to edge (the same left and right edges as the button under it): the room is shared between the tiles
  const jg = n === fit && n > 1 ? (w - n * c) / (n - 1) : gap, ty = y + labH + tg, tw = n * c + (n - 1) * jg, x0 = x + w / 2 - tw / 2;
  let V = null, win = null;
  if (S) { // the scroller: k (whole items) is where it is going, S.y (items, eased) where it is drawn
    V = stripView(all.length, fit, S.k); S.k = V.k; S.n = all.length; S.fit = fit;
    const dt = Math.max(0, Math.min(0.1, t - (S.t ?? t))); S.t = t;
    // card819: S.hold (the caller's finger or its fling has the row): S.y is where the finger put it; else it eases to k
    if (S.hold) S.y = Math.max(-0.4, Math.min(V.max + 0.4, S.y)); else if (S.y == null || ui.calm) S.y = V.k; else { S.y += (V.k - S.y) * (1 - Math.exp(-14 * dt)); if (Math.abs(V.k - S.y) < 0.004) S.y = V.k; }
    S.step = c + jg; S.max = V.max; // (the caller's drag works in pixels)
    win = { x: x0 + (V.L ? c + jg : 0) - 1, x1: x0 + tw - (V.R ? c + jg : 0) + 1 };
    ctx.save(); ctx.beginPath(); ctx.rect(win.x, ty - 8 * s, win.x1 - win.x, c + 16 * s); ctx.clip();
  }
  items.forEach((it, i) => {
    const cx = x0 + (S ? i - S.y : i) * (c + jg), id = it.id, B = BOOSTERS[id], on = it.own && selected.has(id);
    if (S && (cx + c < win.x || cx > win.x1)) return;
    const r0 = ui.rects.length, b0 = ui.buttons.length, part = S && (cx < win.x - 0.5 || cx + c > win.x1 + 0.5); // half under an arrow while it glides: drawn, not tappable
    const isTip = !!tipB && id === tip && !it.ad;
    if (isTip) { // the tip's tile: a ruby-gold halo that breathes (Calm: steady)
      const k = ui.calm ? 0.7 : 0.5 + 0.5 * Math.sin(t * 4.2);
      ctx.save(); ui.roundRect(cx - 4 * s, ty - 4 * s, c + 8 * s, c + 8 * s, 18 * s);
      if (!ui.calm) { ctx.lineWidth = 11 * s; ctx.strokeStyle = `rgba(230,30,70,${(0.22 + 0.25 * k).toFixed(3)})`; ctx.stroke(); }
      ctx.lineWidth = (3 + 1.5 * k) * s; ctx.strokeStyle = `rgb(255,${Math.round(190 + 50 * k)},${Math.round(40 + 120 * k)})`; ctx.stroke(); ctx.restore();
    }
    if (it.ad) {
      ui.button('adboost', '', cx, ty, c, c, { kind: 'ad', round: 14 * s });
      drawBoosterIcon(ctx, id, cx + c / 2, ty + c * 0.38, c * 0.5, t);
      const bh = c * 0.26, bw = bh * 1.38; drawAdBadge(ctx, cx + c / 2 - bw / 2, ty + c * 0.76, bw, bh);
      if (mark) mark(cx + c - 9 * s, ty + 9 * s, 7.5 * s); // (inside the tile's corner: clear of its neighbours and the label)
    } else if (it.own) {
      ui.button(isTip ? 'btip:use' : 'boost:' + id, '', cx, ty, c, c, { kind: on ? 'primary' : 'tertiary', round: 14 * s });
      if (id === teach && !on && !lastTapped) { const k = ui.calm ? 0.7 : 0.5 + 0.5 * Math.sin(t * 4); ctx.save(); ui.roundRect(cx - 2 * s, ty - 2 * s, c + 4 * s, c + 4 * s, 16 * s); ctx.lineWidth = 3 * s; ctx.strokeStyle = `rgba(255,196,40,${0.35 + 0.6 * k})`; ctx.stroke(); ctx.restore(); }
      drawBoosterIcon(ctx, id, cx + c / 2, ty + c * 0.38, c * 0.5, t);
      // how many you have, on a chip where the others show their price
      const ps = Math.min(c * 0.22, 14 * s), str = '\u00d7' + ownedCount(wallet, id), pw = Math.min(c - 6 * s, ui.measure(str, ps) + ps * 1.2), py = ty + c - ps * 1.45 - 6 * s;
      ui.roundRect(cx + c / 2 - pw / 2, py, pw, ps * 1.45, ps * 0.72); ctx.fillStyle = on ? 'rgba(20,70,10,0.75)' : 'rgba(42,26,10,0.88)'; ctx.fill();
      ui.text(str, cx + c / 2, py + ps * 0.74, { size: ps, align: 'center', color: '#fff', maxW: pw - ps * 0.6, noRecord: true });
      if (on) { // armed for this level: a white disc with a green check in the corner
        const kx = cx + c - 9 * s, ky = ty + 9 * s, kr = 7.5 * s;
        ctx.save(); ctx.beginPath(); ctx.arc(kx, ky, kr, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
        ctx.strokeStyle = '#2f8a1c'; ctx.lineWidth = kr * 0.32; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(kx - kr * 0.45, ky); ctx.lineTo(kx - kr * 0.1, ky + kr * 0.38); ctx.lineTo(kx + kr * 0.5, ky - kr * 0.35); ctx.stroke(); ctx.restore();
      } else if (mark) mark(cx + c - 9 * s, ty + 9 * s, 7.5 * s);
    } else {
      const afford = ((wallet && wallet.coins) || 0) >= B.price, sp = spot && spot.id === id ? spot : null;
      // 0.8.21 spend821 (state.buy: past the early days): a booster the purse covers is bought and armed in one tap right
      // here (main.js 'sbuy:'), its normal price on the chip; one it does not cover still opens the shop's Boosts row
      ui.button(isTip ? 'btip:use' : ((sp && sp.buy) || state.buy) && afford ? 'sbuy:' + id : 'shop:boosts', '', cx, ty, c, c, { kind: 'tertiary', round: 14 * s });
      const xf = sp && sp.xf, icx = cx + c / 2, icy = ty + c * 0.38;
      if (xf) { ctx.save(); ctx.globalAlpha *= xf.a; ctx.translate(icx, icy + c * 0.25 + xf.dy * c * 0.6); ctx.scale(xf.sx, xf.sy); ctx.translate(-icx, -icy - c * 0.25); }
      drawBoosterIcon(ctx, id, icx, icy, c * 0.5, t);
      if (xf) ctx.restore();
      if (sp && sp.at) sp.at({ x: cx, y: ty, w: c, h: c });
      const ps = Math.min(c * 0.22, 14 * s), pw = Math.min(c - 6 * s, ui.measure(String(B.price), ps) + ps * 2), py = ty + c - ps * 1.45 - 6 * s;
      ui.roundRect(cx + c / 2 - pw / 2, py, pw, ps * 1.45, ps * 0.72);
      ctx.fillStyle = afford ? 'rgba(42,26,10,0.88)' : 'rgba(42,26,10,0.6)'; ctx.fill();
      drawCoin(ctx, cx + c / 2 - pw / 2 + ps * 0.72, py + ps * 0.72, ps * 0.5, t);
      ui.text(String(B.price), cx + c / 2 - pw / 2 + ps * 1.3, py + ps * 0.74, { size: ps, color: afford ? '#ffe27a' : '#d8c8a8', maxW: pw - ps * 1.4, noRecord: true });
    }
    if (part) { ui.rects.length = r0; ui.buttons.length = b0; }
  });
  if (S) {
    ctx.restore();
    const pages = [0]; for (let q = 0; q < 20; q++) { const nk = stripStep(all.length, fit, pages[pages.length - 1], 1); if (nk === pages[pages.length - 1]) break; pages.push(nk); }
    const pg = Math.max(0, pages.findIndex((q) => q >= V.k));
    if (V.L) stripArrow(ui, ctx, 'strip:back', x0, ty, c, s, -1, pages.length, pg);
    if (V.R) stripArrow(ui, ctx, 'strip:more', x0 + (fit - 1) * (c + jg), ty, c, s, 1, pages.length, pg);
  }
  if (state.attn && items.length) stripAttn(ui, ctx, x0, ty, tw, c, jg, n, t, s, state.attn);
  if (more) { // the row's next page: an arrow, and a dot for each page
    const cx = x0 + items.length * (c + jg), mx = cx + c / 2, my = ty + c * 0.4, a = c * 0.13;
    ui.button('strip:more', '', cx, ty, c, c, { kind: 'secondary', round: 14 * s });
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2, c * 0.085); ctx.strokeStyle = '#fff';
    for (const dx of [-a * 0.75, a * 0.75]) { ctx.beginPath(); ctx.moveTo(mx + dx - a * 0.5, my - a); ctx.lineTo(mx + dx + a * 0.5, my); ctx.lineTo(mx + dx - a * 0.5, my + a); ctx.stroke(); }
    const dr = Math.min(3.2 * s, c * 0.06), dg = dr * 3.2, dx0 = mx - ((more.pages - 1) * dg) / 2, dy = ty + c - 11 * s;
    for (let i = 0; i < more.pages; i++) { ctx.beginPath(); ctx.arc(dx0 + i * dg, dy, dr, 0, Math.PI * 2); ctx.fillStyle = i === more.pg ? '#fff' : 'rgba(255,255,255,0.4)'; ctx.fill(); }
    ctx.restore();
  }
}

// a small wrapped gift (the "Also in" cards): a box, its lid, a ribbon both ways and a bow that bobs (t 0: still)
function giftBox(ctx, x, y, z, box, ribbon, t) {
  const w = z, h = z * 0.78, lh = z * 0.26, b = t ? Math.sin(t * 3) * z * 0.03 : 0;
  ctx.save(); ctx.translate(x, y + z * 0.08);
  ctx.fillStyle = box; ctx.strokeStyle = 'rgba(30,6,10,0.85)'; ctx.lineWidth = Math.max(1, z * 0.06);
  ctx.beginPath(); ctx.rect(-w * 0.44, -h * 0.2, w * 0.88, h * 0.62); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.rect(-w * 0.5, -h * 0.2 - lh, w, lh); ctx.fill(); ctx.stroke();
  ctx.fillStyle = ribbon; ctx.fillRect(-w * 0.07, -h * 0.2 - lh, w * 0.14, h * 0.62 + lh);
  ctx.save(); ctx.translate(0, -h * 0.2 - lh + b);
  for (const d of [-1, 1]) { ctx.beginPath(); ctx.ellipse(d * w * 0.17, -z * 0.1, w * 0.17, z * 0.11, d * -0.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  ctx.beginPath(); ctx.arc(0, -z * 0.04, z * 0.07, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore(); ctx.restore();
}
// 0.8.21 spend821 the savings goal's ring round a purse's coin: a thin track and a gold arc filling toward the price
// (frac 0..1; full: it glows green). Calm: no glow pulse.
export function drawGoalRing(ctx, cx, cy, r, frac, t = 0, calm = false) {
  const f = Math.max(0, Math.min(1, Number(frac) || 0)), lw = Math.max(2, r * 0.2), full = f >= 1;
  ctx.save(); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.lineWidth = lw + 2; ctx.strokeStyle = 'rgba(30,14,4,0.55)'; ctx.stroke();
  if (f > 0) {
    if (full && !calm) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.lineWidth = lw * 2.4; ctx.strokeStyle = `rgba(120,240,90,${(0.25 + 0.2 * Math.sin(t * 5)).toFixed(3)})`; ctx.stroke(); }
    ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); ctx.lineWidth = lw; ctx.strokeStyle = full ? '#6ee04a' : '#ffffff'; ctx.stroke(); // (white: it reads on the gold buttons and the dark chips alike)
  }
  ctx.restore();
}
// the booster row's arrow tile: ">>" (dir 1) or "<<" (dir -1), and a dot for each page under it
function stripArrow(ui, ctx, id, cx, ty, c, s, dir, pages, pg) {
  const mx = cx + c / 2, my = ty + c * 0.4, a = c * 0.13;
  ui.button(id, '', cx, ty, c, c, { kind: 'secondary', round: 14 * s });
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2, c * 0.085); ctx.strokeStyle = '#fff';
  for (const dx of [-a * 0.75, a * 0.75]) { ctx.beginPath(); ctx.moveTo(mx + dx - a * 0.5 * dir, my - a); ctx.lineTo(mx + dx + a * 0.5 * dir, my); ctx.lineTo(mx + dx - a * 0.5 * dir, my + a); ctx.stroke(); }
  const dr = Math.min(3.2 * s, c * 0.06), dg = dr * 3.2, dx0 = mx - ((pages - 1) * dg) / 2, dy = ty + c - 11 * s;
  for (let i = 0; i < pages; i++) { ctx.beginPath(); ctx.arc(dx0 + i * dg, dy, dr, 0, Math.PI * 2); ctx.fillStyle = i === pg ? '#fff' : 'rgba(255,255,255,0.4)'; ctx.fill(); }
  ctx.restore();
}

// the strip's call for attention (see drawBoosterStrip): the rim, the sweep, the hand
function stripAttn(ui, ctx, x0, ty, tw, c, jg, n, t, s, A) {
  const P = 2.4, p = ((t % P) + P) % P, blip = (q) => (q > 0 && q < 1 ? Math.sin(q * Math.PI) : 0);
  const k = A.calm ? 1 : Math.max(blip(p / 0.3), blip((p - 0.4) / 0.3)); // two quick blinks, then it rests
  const rx = x0 - 4 * s, ry = ty - 4 * s, rw = tw + 8 * s, rh = c + 8 * s, rr = 18 * s;
  ctx.save();
  if (k > 0.02 && !A.calm) { // the halo of a blink: warm orange light round the row
    ui.roundRect(rx - 3 * s, ry - 3 * s, rw + 6 * s, rh + 6 * s, rr + 3 * s); ctx.lineWidth = 12 * s; ctx.strokeStyle = `rgba(255,150,0,${(0.38 * k).toFixed(3)})`; ctx.stroke();
  }
  ui.roundRect(rx, ry, rw, rh, rr); ctx.lineWidth = (3.5 + 2 * k) * s; // the rim: deep gold at rest, white-hot as it blinks
  ctx.strokeStyle = A.calm ? '#ffa814' : `rgb(255,${Math.round(168 + 82 * k)},${Math.round(20 + 190 * k)})`; ctx.stroke();
  ctx.restore();
  if (!A.calm) { // after the blinks a shine runs across the tiles, left to right
    const q = (p - 0.85) / 0.75;
    if (q > 0 && q < 1) {
      const e = q * q * (3 - 2 * q), sx = x0 - c + (tw + 2 * c) * e;
      for (let i = 0; i < n; i++) { // each tile's face in turn (the gaps between them stay the card's)
        const tx = x0 + i * (c + jg);
        if (sx + c * 0.8 < tx || sx > tx + c) continue;
        ctx.save(); ui.roundRect(tx, ty, c, c - 4 * s, 14 * s); ctx.clip();
        ctx.fillStyle = `rgba(255,255,255,${(0.75 * Math.sin(q * Math.PI)).toFixed(3)})`;
        ctx.beginPath(); ctx.moveTo(sx, ty + c); ctx.lineTo(sx + c * 0.45, ty); ctx.lineTo(sx + c * 0.8, ty); ctx.lineTo(sx + c * 0.35, ty + c); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
  }
  if (A.pointer) A.pointer(x0 + c * 0.7, ty + c * 0.5, c, t);
}

// Art for an offer card (offers.js): a product by sku, or an item: 'charge' (a Chick Charge), 'coins', 'chick:<id>'.
export function drawOfferArt(ctx, key, cx, cy, it, t, wallet) {
  if (IAP[key]) return drawIapArt(ctx, key, cx, cy, it, t, wallet);
  if (key === 'charge') return drawStrikeToken(ctx, 'freeze', cx, cy, it * 0.36, t, true);
  if (key === 'coins') return coinPile(ctx, cx, cy, it, 3, t);
  if (key.startsWith('chick:')) return drawStrikeToken(ctx, key.slice(6), cx, cy, it * 0.38, t, true);
}
