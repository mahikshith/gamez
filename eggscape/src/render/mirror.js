// 2026-12-13 (mykee 05:28: "the mirror ... need to be built properly"): the Mirror Shield, one drawing for every place it
// shows (the beam it parks in front of in play, its HUD button, the level card's face, demo button and flight).
// An oval looking-glass in a thick gold frame: rivets round the rim, a ruby on top, a sky-silver glass whose light
// streaks sweep across it. Drawn round (x, y), h tall; o.up = -1 for a y-up (metre) space; o.t moves the shine;
// o.glow adds the soft halo it wears while it stands guard; o.hot tints the glass with the beam it is catching.
const TAU = Math.PI * 2;
export function drawMirrorShield(c, x, y, h, o = {}) {
  const s = h / 2, t = o.t || 0;
  c.save(); c.translate(x, y); c.scale(s, s * (o.up === -1 ? -1 : 1));
  if (o.glow) { const g = c.createRadialGradient(0, 0, 0.2, 0, 0, 1.5); g.addColorStop(0, `rgba(220,240,255,${0.35 * o.glow})`); g.addColorStop(1, 'rgba(220,240,255,0)'); c.fillStyle = g; c.beginPath(); c.ellipse(0, 0, 1.1, 1.5, 0, 0, TAU); c.fill(); }
  // the frame
  const fg = c.createLinearGradient(-0.45, -1, 0.45, 1); fg.addColorStop(0, '#fff3b0'); fg.addColorStop(0.35, '#f2c23a'); fg.addColorStop(0.7, '#c98a1e'); fg.addColorStop(1, '#8a5a12');
  c.fillStyle = fg; c.strokeStyle = '#5a3608'; c.lineWidth = 0.06; c.beginPath(); c.ellipse(0, 0.02, 0.46, 0.98, 0, 0, TAU); c.fill(); c.stroke();
  c.strokeStyle = 'rgba(255,248,210,0.75)'; c.lineWidth = 0.035; c.beginPath(); c.ellipse(0, 0.02, 0.4, 0.92, 0, Math.PI * 0.95, Math.PI * 1.55); c.stroke(); // the rim's lit edge
  // the glass
  const gg = c.createLinearGradient(0, -0.84, 0, 0.84); gg.addColorStop(0, '#f4fbff'); gg.addColorStop(0.45, '#b9cfe8'); gg.addColorStop(0.62, '#8fa9cc'); gg.addColorStop(1, '#e2f0ff');
  c.save(); c.beginPath(); c.ellipse(0, 0.02, 0.33, 0.82, 0, 0, TAU); c.fillStyle = gg; c.fill(); c.clip();
  if (o.hot) { c.fillStyle = o.hot; c.globalAlpha = 0.35; c.fillRect(-0.4, -0.9, 0.8, 1.8); c.globalAlpha = 1; }
  const sw = ((t * 0.45) % 1.8) - 0.9; // the shine sweeps across, then rests a beat off the glass
  c.fillStyle = 'rgba(255,255,255,0.85)'; c.beginPath(); c.moveTo(sw - 0.5, 0.9); c.lineTo(sw - 0.3, 0.9); c.lineTo(sw + 0.3, -0.9); c.lineTo(sw + 0.1, -0.9); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.45)'; c.beginPath(); c.moveTo(sw - 0.2, 0.9); c.lineTo(sw - 0.12, 0.9); c.lineTo(sw + 0.48, -0.9); c.lineTo(sw + 0.4, -0.9); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.55)'; c.beginPath(); c.ellipse(-0.14, -0.42, 0.06, 0.22, 0.25, 0, TAU); c.fill(); // a still highlight up on the left
  c.restore();
  c.strokeStyle = '#7a4a10'; c.lineWidth = 0.03; c.beginPath(); c.ellipse(0, 0.02, 0.33, 0.82, 0, 0, TAU); c.stroke();
  // rivets round the rim
  for (const a of [0.5, 1.5, 2.5, 3.78, 5.64]) { const rx = Math.cos(a) * 0.4, ry = 0.02 + Math.sin(a) * 0.9; c.fillStyle = '#ffe9a0'; c.beginPath(); c.arc(rx, ry, 0.035, 0, TAU); c.fill(); c.strokeStyle = '#6a4410'; c.lineWidth = 0.015; c.stroke(); }
  // the ruby on top
  c.fillStyle = '#e8394a'; c.strokeStyle = '#5a0c14'; c.lineWidth = 0.025; c.beginPath(); c.moveTo(0, -1.12); c.lineTo(0.11, -0.98); c.lineTo(0, -0.84); c.lineTo(-0.11, -0.98); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = 'rgba(255,220,225,0.9)'; c.beginPath(); c.moveTo(-0.02, -1.07); c.lineTo(0.03, -1.0); c.lineTo(-0.04, -0.98); c.closePath(); c.fill();
  c.restore();
}
