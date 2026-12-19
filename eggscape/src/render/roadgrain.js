// 2026-12-14 (mykee 08:23: "the world map itself ... richer texture ... the pathway"): the roads' grain. One small tile of
// packed-earth speckle (dark grit, light sand, a few tiny pebbles) laid along a road as a pattern stroke over its fill, so
// a road reads as ground underfoot, not one flat colour. Neutral tones at low alpha, so it sits on every world's road
// colour. One tile per context (a pattern is its context's), made once.
const TILES = new WeakMap();
let SRC = null;
function src() {
  if (SRC || typeof document === 'undefined') return SRC;
  const N = 64, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'); if (!g) return null;
  let s = 977; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const dot = (x, y, r, col) => { for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) { g.beginPath(); g.arc(x + dx, y + dy, r, 0, Math.PI * 2); g.fillStyle = col; g.fill(); } }; // (wrapped: no seam where tiles meet)
  for (let i = 0; i < 70; i++) dot(R() * N, R() * N, 0.5 + R() * 0.9, `rgba(70,40,12,${0.18 + R() * 0.2})`);
  for (let i = 0; i < 46; i++) dot(R() * N, R() * N, 0.5 + R() * 0.8, `rgba(255,248,226,${0.2 + R() * 0.25})`);
  for (let i = 0; i < 5; i++) { const x = R() * N, y = R() * N, r = 1.4 + R() * 1.2; dot(x + 0.5, y + 0.6, r, 'rgba(60,36,12,0.3)'); dot(x, y, r, 'rgba(150,122,92,0.55)'); dot(x - r * 0.3, y - r * 0.3, r * 0.4, 'rgba(255,246,226,0.55)'); }
  SRC = cv; return SRC;
}
// the grain as a stroke style for context c (null where there is no canvas)
export function roadGrain(c) {
  let p = TILES.get(c); if (p !== undefined) return p;
  const s = src(); p = s && c.createPattern ? c.createPattern(s, 'repeat') : null;
  TILES.set(c, p); return p;
}
