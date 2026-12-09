// 2026-12-09 (mykee: "when a set or costume is bought, dress the power chicks and a couple of villains to match"):
// while the hen wears a set's outfit (Winter, Explorer, Crystal, Storm), the cast wears the set's accessory. Only
// accessories: a scarf round the chicks and the snake, earmuffs or a hat on the raccoon. Shapes and hit areas never
// change, nothing covers an eye, and Reduced motion holds the scarf tails still.
// main.js calls setCastWear(set id or null) once a frame from the equipped hen outfit (economy.js SETS).
const TAU = Math.PI * 2;
export const WEAR_LOOK = {
  winter: { a: '#d8262e', b: '#ffffff', edge: '#7a0e14', hat: 'muffs' }, // red and white stripes, white earmuffs
  explorer: { a: '#c0392b', b: '#f4e3c2', edge: '#5a1a10', dots: 1, hat: 'bandana' }, // a red neckerchief with cream dots
  crystal: { a: '#7a4ae0', b: '#5ad0e0', edge: '#2c1468', gem: 1, hat: 'lamp' }, // violet with a cyan gem; a miner's lamp
  storm: { a: '#ffcf1a', b: '#f2a20e', edge: '#7a5200', hat: 'souwester' }, // a yellow oilskin collar; the rain hat
};
let WEAR = null, CALM = false;
export function setCastWear(id, calm) { WEAR = id && WEAR_LOOK[id] ? id : null; CALM = !!calm; }
export const castWear = () => WEAR;

// a scarf: a band from (x - w/2) to (x + w/2) at y, thickness h, that curves with the body (bow > 0 sags in the middle),
// and one tail hanging at the side dir (-1 left, 1 right) that sways with t
export function wearScarf(ctx, x, y, w, h, t = 0, dir = 1, bow = 0.35) {
  const L = WEAR && WEAR_LOOK[WEAR]; if (!L || !(w > 2)) return;
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const x0 = x - w / 2, x1 = x + w / 2, sag = h * bow;
  const band = () => { ctx.beginPath(); ctx.moveTo(x0, y - h / 2); ctx.quadraticCurveTo(x, y - h / 2 + sag * 2, x1, y - h / 2); ctx.lineTo(x1, y + h / 2); ctx.quadraticCurveTo(x, y + h / 2 + sag * 2, x0, y + h / 2); ctx.closePath(); };
  // the tail first (it hangs behind the knot)
  const sw = CALM ? 0 : Math.sin(t * 2.4) * 0.12, tx = x + dir * w * 0.28, ty = y + h * 0.3 + sag;
  ctx.save(); ctx.translate(tx, ty); ctx.rotate(dir * (0.18 + sw));
  ctx.beginPath(); ctx.moveTo(-h * 0.42, 0); ctx.lineTo(h * 0.42, 0); ctx.lineTo(h * 0.5, h * 1.7); ctx.lineTo(-h * 0.36, h * 1.75); ctx.closePath();
  ctx.fillStyle = L.a; ctx.fill(); ctx.lineWidth = Math.max(0.8, h * 0.12); ctx.strokeStyle = L.edge; ctx.stroke();
  if (WEAR === 'winter') { ctx.fillStyle = L.b; ctx.fillRect(-h * 0.4, h * 0.55, h * 0.84, h * 0.28); ctx.fillRect(-h * 0.36, h * 1.2, h * 0.84, h * 0.24); }
  if (WEAR === 'winter' || WEAR === 'explorer') { ctx.strokeStyle = L.b; ctx.lineWidth = Math.max(0.6, h * 0.1); ctx.beginPath(); for (let i = 0; i < 4; i++) { const fx = -h * 0.3 + i * h * 0.24; ctx.moveTo(fx, h * 1.72); ctx.lineTo(fx, h * 2.0); } ctx.stroke(); }
  ctx.restore();
  // the band
  band(); ctx.fillStyle = L.a; ctx.fill();
  ctx.save(); band(); ctx.clip();
  if (WEAR === 'winter') { ctx.fillStyle = L.b; for (let k = -6; k <= 6; k++) { const sx = x + k * h * 1.1; ctx.beginPath(); ctx.moveTo(sx, y - h); ctx.lineTo(sx + h * 0.45, y - h); ctx.lineTo(sx + h * 0.05, y + h * 1.4); ctx.lineTo(sx - h * 0.4, y + h * 1.4); ctx.closePath(); ctx.fill(); } }
  else if (L.dots) { ctx.fillStyle = L.b; for (let k = -6; k <= 6; k++) { ctx.beginPath(); ctx.arc(x + k * h * 0.9, y + sag * 0.9 + (k % 2 ? -h * 0.18 : h * 0.18), h * 0.13, 0, TAU); ctx.fill(); } }
  else if (WEAR === 'storm') { ctx.fillStyle = L.b; ctx.fillRect(x0, y + h * 0.18 + sag, w, h * 0.3); }
  ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fillRect(x0, y - h / 2 + sag * 0.2, w, h * 0.2); // the lit top edge
  ctx.restore();
  band(); ctx.lineWidth = Math.max(0.8, h * 0.12); ctx.strokeStyle = L.edge; ctx.stroke();
  // the knot (and the crystal set's gem on it)
  ctx.beginPath(); ctx.ellipse(tx, ty - h * 0.15, h * 0.42, h * 0.48, 0, 0, TAU); ctx.fillStyle = L.a; ctx.fill(); ctx.stroke();
  if (L.gem) { ctx.beginPath(); ctx.moveTo(tx, ty - h * 0.55); ctx.lineTo(tx + h * 0.32, ty - h * 0.15); ctx.lineTo(tx, ty + h * 0.28); ctx.lineTo(tx - h * 0.32, ty - h * 0.15); ctx.closePath(); ctx.fillStyle = L.b; ctx.fill(); ctx.lineWidth = Math.max(0.6, h * 0.08); ctx.strokeStyle = '#ffffff'; ctx.stroke(); }
  ctx.restore();
}

// head wear for the bigger villains: (x, y) the top of the head, r the head's half width, the ears' middles at
// (x +- ex, ey): earmuffs cover the ears, the hats sit on the crown
export function wearHead(ctx, x, y, r, ex = r * 0.9, ey = y + r * 0.4) {
  const L = WEAR && WEAR_LOOK[WEAR]; if (!L || !(r > 2)) return;
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const lw = Math.max(0.8, r * 0.08);
  if (L.hat === 'muffs') { // a band over the crown, a fluffy muff on each ear
    ctx.beginPath(); ctx.arc(x, ey, ex, Math.PI, 0); ctx.lineWidth = r * 0.2; ctx.strokeStyle = L.edge; ctx.stroke(); ctx.lineWidth = r * 0.13; ctx.strokeStyle = L.a; ctx.stroke();
    for (const s of [-1, 1]) { // fluffy: a ring of little puffs round a soft middle
      const mx = x + s * ex, R = r * 0.42; ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#a8b4c4'; ctx.lineWidth = lw;
      ctx.beginPath(); for (let k = 0; k < 9; k++) { const a = (k / 9) * TAU; ctx.moveTo(mx + Math.cos(a) * R * 0.78 + R * 0.3, ey + Math.sin(a) * R * 0.78); ctx.arc(mx + Math.cos(a) * R * 0.78, ey + Math.sin(a) * R * 0.78, R * 0.3, 0, TAU); } ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(mx, ey, R * 0.82, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(mx - R * 0.2, ey - R * 0.2, R * 0.3, 0, TAU); ctx.fillStyle = 'rgba(220,235,255,0.9)'; ctx.fill(); }
  } else if (L.hat === 'bandana') { // a red cloth tied over the crown, the knot's ends to one side
    ctx.beginPath(); ctx.moveTo(x - r, y + r * 0.35); ctx.quadraticCurveTo(x, y - r * 0.55, x + r, y + r * 0.35); ctx.quadraticCurveTo(x, y + r * 0.05, x - r, y + r * 0.35); ctx.closePath(); ctx.fillStyle = L.a; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = L.edge; ctx.stroke();
    ctx.fillStyle = L.b; for (const [dx, dy] of [[-0.45, 0.12], [0, -0.05], [0.45, 0.12]]) { ctx.beginPath(); ctx.arc(x + dx * r, y + dy * r, r * 0.07, 0, TAU); ctx.fill(); }
    ctx.beginPath(); ctx.moveTo(x + r * 0.9, y + r * 0.3); ctx.lineTo(x + r * 1.35, y + r * 0.1); ctx.lineTo(x + r * 1.3, y + r * 0.5); ctx.closePath(); ctx.fillStyle = L.a; ctx.fill(); ctx.strokeStyle = L.edge; ctx.stroke();
  } else if (L.hat === 'lamp') { // a miner's helmet: a dome with a brim and a lamp that glows
    ctx.beginPath(); ctx.arc(x, y + r * 0.3, r * 0.78, Math.PI, 0); ctx.closePath(); ctx.fillStyle = '#f2c22e'; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = '#7a5a10'; ctx.stroke();
    ctx.fillStyle = '#d8a018'; ctx.fillRect(x - r, y + r * 0.24, r * 2, r * 0.16); ctx.strokeRect(x - r, y + r * 0.24, r * 2, r * 0.16);
    ctx.beginPath(); ctx.arc(x, y - r * 0.12, r * 0.22, 0, TAU); ctx.fillStyle = '#fffbe0'; ctx.fill(); ctx.stroke();
    ctx.globalAlpha = 0.35; ctx.beginPath(); ctx.arc(x, y - r * 0.12, r * 0.42, 0, TAU); ctx.fillStyle = '#5ad0e0'; ctx.fill();
  } else if (L.hat === 'souwester') { // the yellow rain hat: a round crown and a wide brim, longer at the back
    ctx.beginPath(); ctx.ellipse(x, y + r * 0.32, r * 1.25, r * 0.26, 0, 0, TAU); ctx.fillStyle = L.b; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = L.edge; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y + r * 0.3, r * 0.7, Math.PI, 0); ctx.closePath(); ctx.fillStyle = L.a; ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}
