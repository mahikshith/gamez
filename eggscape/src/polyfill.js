// 2026-12-11 phone lab: CanvasRenderingContext2D.roundRect only exists from Chrome 99 / Safari 16. Android phones whose
// WebView never updated (the lab's Android 11 emulator ships Chrome 83) threw "roundRect is not a function" on every
// frame that drew a button, so pages came up half drawn. Same shape as the real one: radii a number, {x, y} or a list of 1-4.
function addRoundRect(P) {
  if (!P || typeof P.roundRect === 'function') return;
  P.roundRect = function (x, y, w, h, radii = 0) {
    let r = Array.isArray(radii) ? radii : [radii];
    r = r.map((v) => (typeof v === 'number' ? v : v && typeof v === 'object' ? v.x || 0 : 0));
    const [tl, tr, br, bl] = r.length === 1 ? [r[0], r[0], r[0], r[0]] : r.length === 2 ? [r[0], r[1], r[0], r[1]] : r.length === 3 ? [r[0], r[1], r[2], r[1]] : r;
    if (w < 0) { x += w; w = -w; }
    if (h < 0) { y += h; h = -h; }
    const k = Math.min(1, w / Math.max(1e-6, tl + tr, bl + br), h / Math.max(1e-6, tl + bl, tr + br)); // corners never cross
    const a = Math.max(0, tl * k), b = Math.max(0, tr * k), c = Math.max(0, br * k), d = Math.max(0, bl * k);
    this.moveTo(x + a, y);
    this.lineTo(x + w - b, y); this.arcTo(x + w, y, x + w, y + b, b);
    this.lineTo(x + w, y + h - c); this.arcTo(x + w, y + h, x + w - c, y + h, c);
    this.lineTo(x + d, y + h); this.arcTo(x, y + h, x, y + h - d, d);
    this.lineTo(x, y + a); this.arcTo(x, y, x + a, y, a);
    this.closePath();
    return this;
  };
}
if (typeof CanvasRenderingContext2D !== 'undefined') addRoundRect(CanvasRenderingContext2D.prototype);
if (typeof OffscreenCanvasRenderingContext2D !== 'undefined') addRoundRect(OffscreenCanvasRenderingContext2D.prototype);
if (typeof Path2D !== 'undefined') addRoundRect(Path2D.prototype);
