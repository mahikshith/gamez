// In-level praise (0.8.20). The owner: "one other thing that produces instant gratification is the in-level animation ...
// candy crush does it very often so that users feel good, also shows cool animations like 'delicious' ... we need a
// strategy on in-level praise, how and when to do that without obstructing the game play ... also if the users complete
// the level very fast we need to have in-level celebrations as well."
//
// THE STRATEGY
//   EARNED ONLY. A banner follows something the player did: a villain's strike dodged, a villain beaten, a perfect drop,
//     eggs home in a row, every egg home, a fast finish. Never a timer, never a filler.
//   NEVER OVER AN EGG. The word stands in the band under the top bar (where a tip would stand; under a tip that is up,
//     in the side column on a phone on its side); while an egg is up in that band no banner starts (main.js praise).
//     The spot itself keeps its small pop-up (+points, CATCH!).
//   FOUR SIZES. tier 1 a small word (a dodge), 2 a gold word with stars (a beaten villain, a perfect drop, two in a row),
//     3 a big one (three in a row, every egg home, a quick finish), 4 the biggest (a lightning finish).
//   ONE AT A TIME, AND RARE. A banner up: only a BIGGER one may take its place; the same size or smaller is dropped, never
//     queued (praise that comes late is noise). After a banner: PRAISE.gap s before the next of that size or smaller,
//     PRAISE.over s before a bigger one.
//   NEVER IN THE WAY. None while a villain is about to strike (the sim's danger), none in a teaching moment or under a
//     card. The level's last banner (kinds marked `fin`) is exempt: the level is decided, nothing can be covered.
//   WORDS: one or two, egg-flavoured, and never the same one twice running for a kind.
// Pure rules (newPraise, praiseAsk, praiseTick, finishKind, praiseKindOf; tools/test-praise.mjs) and the drawing (drawPraise).
import { drawStar } from './ui.js';

export const PRAISE = { gap: 6, over: 2, danger: 0.7, life: [0, 1.0, 1.3, 1.6, 1.9], size: [0, 24, 32, 38, 44], stars: [0, 0, 5, 7, 10], speedy: 0.42, lightning: 0.3 };
export const KINDS = {
  escape: { tier: 1, words: ['Phew!', 'Close one!', 'Too slow!'] },
  beat: { tier: 2, words: ['Gotcha!', 'Take that!', 'Scrambled!'] },
  perfect: { tier: 2, words: ['Eggcellent!', 'Sunny side up!', 'Egg-zactly!'] },
  combo2: { tier: 2, words: ['Double yolk!', 'Twice as nice!'] },
  combo3: { tier: 3, words: ['Egg-straordinary!', 'Unbeatable!', 'On a roll!'] },
  allhome: { tier: 3, fin: 1, words: ['All home!', 'Full nest!', 'Not one lost!'] },
  speedy: { tier: 3, fin: 1, icon: 'clock', words: ['Speedy!', 'Quick hands!'] },
  lightning: { tier: 4, fin: 1, icon: 'bolt', words: ['Lightning!', 'Egg-spress!'] },
};
// sim events that are praise: a strike that missed (the egg was moved out of it), a villain beaten by the player's move
const ESCAPE = new Set(['eagleMiss', 'frogMiss', 'turtleMiss', 'thiefMiss', 'salSnapMiss', 'geckoNipMiss', 'thornRollMiss', 'thornMiss', 'salLashMiss', 'owlMiss', 'mvPopMiss', 'kitMiss', 'bandMiss']);
const BEAT = new Set(['snakeRecoil', 'snakeDaze', 'thiefTrapped', 'thiefBonk', 'kitTumble', 'frogBonk', 'urFlip', 'urSplat', 'turtleFlip', 'thornFlip', 'thornRollBonk', 'ratDizzy', 'pipFall', 'kcBonk', 'mvPopBonk', 'mvDiveBonk', 'salOuch', 'salLashBurn', 'bandFall']);
// the praise an event earns, or '' (a save: its streak and how clean the drop was; level 1 counts eggs, not points)
export function praiseKindOf(ev) {
  if (!ev) return '';
  if (ev.type === 'save') return ev.combo >= 3 ? 'combo3' : ev.combo === 2 ? 'combo2' : ev.perfect ? 'perfect' : '';
  return ESCAPE.has(ev.type) ? 'escape' : BEAT.has(ev.type) ? 'beat' : '';
}
// the level's last banner. used: s of the level's clock spent; base: the level's own time on Medium (0 = no clock);
// lost: eggs not home; eggs: the level's eggs. A fast finish first (whatever was lost), else every egg home.
export function finishKind({ used, base, lost, eggs }) {
  if (base > 0 && used <= base * PRAISE.lightning) return 'lightning';
  if (base > 0 && used <= base * PRAISE.speedy) return 'speedy';
  return !lost && eggs >= 2 ? 'allhome' : '';
}

export function newPraise() { return { cur: null, lastEnd: -1e9, lastTier: 0, idx: {}, n: 0 }; }
// ctx: { danger (0..1, the sim's), busy (a teaching moment, a card, the fuse intro) }. Returns the banner or null.
export function praiseAsk(P, kind, now, ctx = {}) {
  const K = KINDS[kind];
  if (!P || !K) return null;
  praiseTick(P, now);
  if (!K.fin && (ctx.busy || (ctx.danger || 0) >= PRAISE.danger)) return null;
  if (P.cur) { if (K.tier <= P.cur.tier) return null; } // only a bigger one takes over
  else if (!K.fin && now - P.lastEnd < (K.tier > P.lastTier ? PRAISE.over : PRAISE.gap)) return null;
  const i = ((P.idx[kind] ?? -1) + 1) % K.words.length;
  P.idx[kind] = i;
  P.cur = { kind, tier: K.tier, word: K.words[i], icon: K.icon || '', t0: now, life: PRAISE.life[K.tier] };
  P.n++;
  return P.cur;
}
export function praiseTick(P, now) { if (P && P.cur && now - P.cur.t0 >= P.cur.life) { P.lastEnd = P.cur.t0 + P.cur.life; P.lastTier = P.cur.tier; P.cur = null; } }

// ---- the drawing. o: { cx, y (the top of the band), maxW, calm }. Returns the banner's rect (or null).
const cl = (x) => Math.max(0, Math.min(1, x));
const backOut = (x) => { x = cl(x); const c = 2.2; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const COL = [null, { c: '#fff6d8', s: 'rgba(40,18,4,0.85)' }, { c: '#ffe066', s: 'rgba(60,24,4,0.9)' }, { c: '#ffd23f', s: 'rgba(86,30,4,0.92)' }, { c: '#ffdf4a', s: 'rgba(110,30,6,0.95)' }];
function bolt(ctx, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s / 20, s / 20);
  ctx.beginPath(); ctx.moveTo(3, -11); ctx.lineTo(-7, 2); ctx.lineTo(-1, 2); ctx.lineTo(-4, 11); ctx.lineTo(7, -3); ctx.lineTo(1, -3); ctx.closePath();
  ctx.lineJoin = 'round'; ctx.lineWidth = 3.4; ctx.strokeStyle = 'rgba(86,30,4,0.92)'; ctx.stroke(); ctx.fillStyle = '#fff07a'; ctx.fill();
  ctx.restore();
}
function clock(ctx, x, y, s, age) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s / 20, s / 20);
  ctx.fillStyle = 'rgba(86,30,4,0.92)'; ctx.fillRect(-2.2, -12.5, 4.4, 4);
  ctx.beginPath(); ctx.arc(0, 1, 9, 0, Math.PI * 2); ctx.fillStyle = '#fff8e2'; ctx.fill(); ctx.lineWidth = 2.6; ctx.strokeStyle = 'rgba(86,30,4,0.92)'; ctx.stroke();
  ctx.rotate(age * 9); ctx.beginPath(); ctx.moveTo(0, 1); ctx.lineTo(0, -5.5); ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.strokeStyle = '#e2572b'; ctx.stroke();
  ctx.restore();
}
export function drawPraise(ctx, ui, P, now, o) {
  praiseTick(P, now);
  const B = P && P.cur;
  if (!B) return null;
  const u = ui.u, calm = !!o.calm, age = now - B.t0, left = B.life - age;
  const out = cl(left / 0.22), a = cl(age / 0.07) * out;
  if (a <= 0.01) return null;
  let size = PRAISE.size[B.tier] * u;
  const icw = B.icon ? size * 0.95 : 0;
  const w0 = ui.measure(B.word, size) + icw;
  if (w0 > o.maxW) size *= o.maxW / w0; // a narrow column: the whole banner smaller, never cut
  const ic = B.icon ? size * 0.95 : 0, w = ui.measure(B.word, size) + ic, h = size * 1.15;
  const cx = o.cx, cy = o.y + h / 2 + (calm ? 0 : -10 * u * (1 - out)); // it leaves upward
  const k = calm ? 1 : backOut(age / 0.2) * (1 + 0.035 * Math.sin(age * 10) * cl(left / 0.5));
  const tilt = calm ? 0 : (B.tier > 1 ? -0.035 : 0) + 0.02 * Math.sin(age * 6.5);
  ctx.save();
  // the stars burst out from behind the word and fade (none in Calm, none for a small word)
  const n = calm ? 0 : PRAISE.stars[B.tier];
  for (let i = 0; i < n; i++) {
    const q = cl(age / 0.6), e = 1 - Math.pow(1 - q, 3), ang = -Math.PI / 2 + ((i + 0.5) / n - 0.5) * Math.PI * 1.9 + (i % 2 ? 0.12 : -0.08);
    const rx = w / 2 + 6 * u + (16 + 9 * (i % 3)) * u * e, ry = h * 0.5 + (10 + 7 * (i % 2)) * u * e;
    const sa = cl(1.25 - age / (0.75 + 0.1 * (i % 3))) * a;
    if (sa <= 0.02) continue;
    ctx.save(); ctx.globalAlpha = sa; ctx.translate(cx + Math.cos(ang) * rx, cy + Math.sin(ang) * ry + 10 * u * q * q); ctx.rotate(age * (i % 2 ? 3 : -3) + i);
    drawStar(ctx, 0, 0, (3.6 + 1.5 * (i % 3) + B.tier * 0.5) * u * (0.6 + 0.4 * e), true, 1, false);
    ctx.restore();
  }
  ctx.globalAlpha = a; ui.aBase = a;
  ctx.translate(cx, cy); ctx.rotate(tilt); ctx.scale(k, k); ctx.translate(-cx, -cy);
  const C = COL[B.tier];
  if (B.icon === 'bolt') bolt(ctx, cx - w / 2 + ic / 2, cy, ic); else if (B.icon === 'clock') clock(ctx, cx - w / 2 + ic / 2, cy, ic, age);
  ui.text(B.word, cx + ic / 2, cy, { still: true, size, align: 'center', color: C.c, stroke: C.s, strokeW: Math.max(3, size * 0.2), shadow: C.s, alpha: a, tag: 'praise', group: 'praise' });
  ui.aBase = 1;
  ctx.restore();
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}
