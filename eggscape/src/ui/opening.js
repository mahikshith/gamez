// THE OPENING (0.8.22). The owner on the 0.8.21 app (2026-12-03): "you completely messed up the circular transition ...
// fix it or revert back to the original ... we are spending way too long on the app logo itself ... when the user clicks,
// just show the transition, the circular transition. Don't spend too much time on the app logo." And before that
// (0.8.20): "the circular transition is happening way too fast ... no stuttering", "let the user feel the animation".
//
// So: the circle is back, it starts at once, and it is the whole opening.
//   1. The page's FIRST PAINT (src/index.template.html #splash) is the icon's egg on the sky, the same picture as
//      Android's start window and the iPhone's launch screen. A blink later a round window of light opens in the egg
//      (#spHole) and keeps growing: CSS on the compositor, so it runs while the game's script is still being read.
//      Nothing waits on the logo: the time the game needs to start IS the circle's first part.
//   2. THE WAY THROUGH (this file) starts the moment the game has painted its first page under that layer: the light
//      clears out of the circle (the page is seen through it) and the camera flies through it as the circle grows until
//      it is the whole screen. About two seconds (0.56 s until 0.8.20: "way too fast"). 0.8.21 had swapped the hole for
//      a cross-fade after a two second wait: both are gone.
// How it stays smooth: the camera and the circle are Web Animations on transforms (compositor), sampled from one curve;
// the hole itself is a CSS mask on the picture (#spBack; the circle has its own camera over it), set once a frame from the camera animation's own clock, so they cannot
// part. Nothing is drawn on the canvas and nothing is handed over.
// A returning player gets the same move, a little shorter. Calm (or no CSS mask): the still picture, one cross-fade.
// A tap goes through at once.
//
//   const op = createOpening({ root, calm, short, sound })   // root: the template's #splash
//   op.draw()     // once a frame: starts the way through when the page is painted, then moves the hole
//   op.covers()   // the page's own entrance should not start yet (the hole is still small)
//   op.word()     // false: the page draws its own title (kept for the callers)
//   op.tap()      // true: the tap was used (to go through now)
//   op.done / op.state (QA)

// the beats (s). min: the least time the first picture gets from the page's start (a blink: the phone's own start window
// has shown the same picture before it); len: the way through; show: the part of it after which the page's own entrance
// starts (the hole is then about as wide as an upright screen)
export const BEATS = {
  first: { min: 0.3, len: 2.0, show: 0.6 },
  short: { min: 0.3, len: 1.6, show: 0.58 },
  calm: { min: 0.4, len: 0.5, show: 0.3 },
  tap: 0.7, // a tap: the way through in this long
  frames: 3, // the page has painted this many frames under the layer before it may show
};
// the circle (#spHole in the template): its half axes at scale 1 in parts of the egg's box, and its centre under the
// box's; `win` is the scale at which it is the egg's own window (the shell stays round it), which it reaches in the first
// `open` of the way if the first paint has not brought it there; the camera's zoom grows as k ** pace (a soft start, no
// rush at the end); the hole ends at `reach` of the screen's diagonal
export const HOLE = { rx: 1.08, ry: 1.24, dy: 0.02, win: 0.25, open: 0.4, pace: 1.7, reach: 0.62, clear: 0.3 };
const EASE = 'cubic-bezier(0.45, 0, 0.3, 1)';
const c01 = (k) => (k < 0 ? 0 : k > 1 ? 1 : k);
const easeOut = (k) => 1 - (1 - c01(k)) ** 3;
// at k of the way: z the camera's zoom, h the circle's own scale, rx / ry the hole's half axes on the screen (px), dy its
// centre under the screen's. g: { z0, h0 } where the first paint has brought the camera and the circle, zEnd, S (the egg's box)
export function holeAt(k, g) {
  const z = g.z0 * Math.exp(Math.log(g.zEnd / g.z0) * c01(k) ** HOLE.pace), h = g.h0 + (Math.max(g.h0, HOLE.win) - g.h0) * easeOut(k / HOLE.open);
  return { z, h, rx: g.S * HOLE.rx * h * z, ry: g.S * HOLE.ry * h * z, dy: g.S * HOLE.dy * z };
}

export function createOpening(env) {
  const root = env && env.root;
  if (!root || !root.isConnected) return null;
  const maskOk = (() => { try { const s = root.style; return 'maskImage' in s || 'webkitMaskImage' in s; } catch (e) { return false; } })();
  const calm = !!env.calm || !maskOk, short = !!env.short, B = calm ? BEATS.calm : short ? BEATS.short : BEATS.first;
  const sec = () => performance.now() / 1000, born = (typeof window !== 'undefined' && window.__t0 ? window.__t0 : performance.now()) / 1000;
  const $ = (id) => root.querySelector('#' + id), back = $('spBack') || root;
  let frames = 0, t0 = null, len = B.len, done = false, camA = null, geo = null, heard = false, rushed = false;
  const all = []; // the way through's animations (a tap speeds them up together)
  const anim = (el, frames_, o) => { try { const a = el && el.animate ? el.animate(frames_, { fill: 'forwards', easing: EASE, ...o }) : null; if (a) all.push(a); return a; } catch (e) { return null; } };
  const scaleOf = (el, d) => { try { const a = /matrix\(([^,]+)/.exec(getComputedStyle(el).transform || ''); return a && isFinite(+a[1]) ? +a[1] : d; } catch (e) { return d; } };
  const kNow = () => { // how far the way through is: by the camera's own clock while it has one
    if (t0 == null) return 0;
    let ms = null; try { if (camA && camA.currentTime != null) ms = +camA.currentTime; } catch (e) { ms = null; }
    return c01(ms != null && ms > 0 ? ms / (len * 1000) : (sec() - t0) / len);
  };
  function hole(k) {
    if (!geo) return;
    const h = holeAt(k, geo), cy = geo.cy + h.dy;
    if (h.rx < 0.5) return;
    const soft = Math.max(0, 100 - 150 / h.rx).toFixed(2); // (a 1.5 px soft edge)
    const m = `radial-gradient(ellipse ${h.rx.toFixed(1)}px ${h.ry.toFixed(1)}px at ${geo.cx.toFixed(1)}px ${cy.toFixed(1)}px, transparent ${soft}%, #000 100%)`;
    back.style.webkitMaskImage = m; back.style.maskImage = m;
  }
  function go(fast) {
    if (t0 != null) return;
    t0 = sec(); len = fast ? Math.min(B.len, BEATS.tap) : B.len;
    const ms = len * 1000, cam = $('spCam'), ring = $('spHole');
    if (calm) { // the still picture dissolves into the page
      if (ring) ring.style.display = 'none';
      if (!anim(root, [{ opacity: 1 }, { opacity: 0 }], { duration: ms * (1 - B.show), delay: ms * B.show, easing: 'ease-in-out' })) { root.style.transition = `opacity ${(len * (1 - B.show)).toFixed(2)}s ease-in-out ${(len * B.show).toFixed(2)}s`; root.style.opacity = '0'; }
      return;
    }
    const W = root.clientWidth || window.innerWidth, H = root.clientHeight || window.innerHeight, S = Math.min(242, Math.min(W, H) * 0.8);
    const z0 = Math.max(0.5, scaleOf(cam, 1)), h0 = Math.max(0, scaleOf(ring, 0)), hT = Math.max(h0, HOLE.win);
    geo = { W, H, S, cx: W / 2, cy: H / 2, z0, h0, zEnd: Math.max(z0 * 1.6, (Math.hypot(W, H) * HOLE.reach) / (S * HOLE.rx * hT)) };
    // the camera goes on from where the first paint has brought it, through the circle; the circle itself stops growing
    // by its own (it grows with the camera now). Both sampled from the curve the hole follows
    const N = 36, zs = [], hs = [];
    for (let i = 0; i <= N; i++) { const h = holeAt(i / N, geo); zs.push({ transform: `scale(${h.z.toFixed(4)})`, offset: i / N }); hs.push({ transform: `scale(${h.h.toFixed(5)})`, offset: i / N }); }
    camA = anim(cam, zs, { duration: ms, easing: 'linear' }); anim($('spCam2'), zs, { duration: ms, easing: 'linear' });
    anim(ring, hs, { duration: ms, easing: 'linear' });
    // the light clears out of the circle: the page is seen through it. The rim of light stays and thins away
    if (ring) { anim(ring.querySelector('i'), [{ opacity: 1 }, { opacity: 0 }], { duration: ms * HOLE.clear, easing: 'ease-in-out' }); anim(ring.querySelector('b'), [{ opacity: 1 }, { opacity: 0.85, offset: 0.5 }, { opacity: 0 }], { duration: ms, easing: 'linear' }); }
    if (env.sound) env.sound('egg_crack', { vol: 0.45 });
    hole(0);
  }
  const end = () => { done = true; try { root.remove(); } catch (e) { /* gone already */ } if (env.sound && !calm) env.sound('hud_pop', { vol: 0.4 }); if (env.end) env.end(api.state); };
  const api = {
    get done() { return done; },
    covers() { return !done && (t0 == null || kNow() < B.show); },
    warming() { return false; },
    word() { return false; },
    tap() {
      if (done || frames < 1) return false;
      if (t0 == null) { go(true); return true; }
      if (calm || rushed || kNow() >= B.show) return false; // (the page is there: the tap is the page's)
      rushed = true; for (const a of all) { try { a.playbackRate = 3; } catch (e) { /* it plays on at its own pace */ } }
      return true;
    },
    get state() { return { t: t0 == null ? 0 : sec() - t0, k: kNow(), age: sec() - born, len, go: t0 != null, done, short, calm, hole: !calm }; },
    draw() {
      if (done) return;
      frames++;
      if (t0 == null) { if (frames >= BEATS.frames && sec() - born >= B.min) go(false); return; }
      const k = kNow();
      if (!calm) { hole(k); if (!heard && k > 0.4) { heard = true; if (env.sound) env.sound('wind_gust', { vol: 0.4 }); } }
      if (calm ? sec() - t0 >= len : k >= 1 || sec() - t0 >= len + 0.5) end(); // (the clock has the last word)
    },
  };
  return api;
}
