// THE OPENING (0.8.22). The owner on the 0.8.21 app (2026-12-03 08:20): "you completely messed up the circular
// transition ... fix it or revert back to the original ... we are spending way too long on the app logo itself ... when
// the user clicks, just show the transition, the circular transition. Don't spend too much time on the app logo." Then
// (08:57) on my first answer, a circle of light that grew over the logo while the game loaded: "let the circle and
// transition do its thing rather than occupying the logo first." Before that (0.8.20): "the circular transition is
// happening way too fast ... no stuttering", "let the user feel the animation".
//
// So: ONE move. A round hole opens in the egg, the home page is seen through it, and the camera flies through the egg
// as the hole grows until it is the whole screen (about two seconds; 0.56 s until 0.8.20). No light, no fade, no hold.
// The game needs time before it can draw its page, and a hole can only show a page that exists. Two ways:
//   STILL (from the second opening on): at every opening the game keeps a picture of its home page as it stands under
//     the layer before its pieces arrive (env.keep, main.js shotKeep). The template's own script
//     (src/index.template.html) starts the move a blink after the first paint, on the compositor, while the game's
//     script is still being read, with that picture in the hole. This file changes the picture for the live page as
//     soon as that is painted (the same page in the same state), lets the page's pieces arrive once the hole is wide,
//     and ends the opening when the move is through.
//   LIVE (no kept picture: the very first opening, another screen size): the logo stands while the game is read; the
//     moment the page is painted this file starts the same move with the live page in the hole.
// How it stays smooth: the circle, the kept picture and the camera are Web Animations on transforms, sampled from one
// curve (window.__op, the template's script); the hole in the picture is a CSS mask, set once a frame from the circle
// animation's own clock, so they cannot part. Nothing is drawn on the canvas and nothing is handed over.
// Calm (or no CSS mask): the still picture, one cross-fade. A tap hurries the move.
//
//   const op = createOpening({ root, calm, short, sound })   // root: the template's #splash
//   op.draw()     // once a frame: the page is painted (it may show), then moves the hole
//   op.covers()   // the page's own entrance should not start yet (the hole is still small, or still shows the kept picture)
//   op.still      // STILL (QA)
//   op.word()     // false: the page draws its own title (kept for the callers)
//   op.tap()      // true: the tap was used (to hurry)
//   op.done / op.state (QA)

// the beats (s). min: the least time the first picture gets from the page's start; len: the way through (LIVE; the
// STILL way's length is the template's); show: the part of it after which the page's own entrance starts (the hole is
// then about as wide as an upright screen); swap: the kept picture gives way to the live page in this long
export const BEATS = {
  first: { min: 0.3, len: 2.0, show: 0.6 },
  short: { min: 0.3, len: 1.6, show: 0.58 },
  calm: { min: 0.4, len: 0.5, show: 0.3 },
  tap: 0.7, // a tap before the way: through in this long
  frames: 3, // the page has painted this many frames under the layer before it may show
  swap: 0.3,
};
const EASE = 'cubic-bezier(0.45, 0, 0.3, 1)';
const c01 = (k) => (k < 0 ? 0 : k > 1 ? 1 : k);

export function createOpening(env) {
  const root = env && env.root;
  if (!root || !root.isConnected) return null;
  const OP = (typeof window !== 'undefined' && window.__op) || null, C = OP && OP.c; // the circle's curve (the template's script)
  const maskOk = (() => { try { const s = root.style; return 'maskImage' in s || 'webkitMaskImage' in s; } catch (e) { return false; } })();
  const still = !!(OP && OP.still && OP.all && OP.all[0] && maskOk); // the move is already on its way, with the kept picture
  if (OP) OP.taken = true; // (from here on the template's script must not start it)
  const calm = !still && (!!env.calm || !maskOk || !OP), short = !!env.short, B = calm ? BEATS.calm : short ? BEATS.short : BEATS.first;
  const sec = () => performance.now() / 1000, born = (typeof window !== 'undefined' && window.__t0 ? window.__t0 : performance.now()) / 1000;
  const $ = (id) => root.querySelector('#' + id), back = $('spBack') || root;
  let frames = 0, t0 = null, len = still ? C.len / 1000 : B.len, done = false, clock = null, geo = null, heard = false, rushed = false, swapT = null, gone = false;
  const all = still ? OP.all.slice() : []; // the way's animations (a tap speeds them up together)
  const anim = (el, frames_, o) => { try { const a = el && el.animate ? el.animate(frames_, { fill: 'forwards', easing: EASE, ...o }) : null; if (a) all.push(a); return a; } catch (e) { return null; } };
  const scaleOf = (el, d) => { try { const a = /matrix\(([^,]+)/.exec(getComputedStyle(el).transform || ''); return a && isFinite(+a[1]) ? +a[1] : d; } catch (e) { return d; } };
  if (still) { clock = OP.all[0]; geo = { W: OP.W, H: OP.H, S: OP.S, g: OP.g }; t0 = born; }
  const wait = still ? OP.wait || 0 : 0;
  const kNow = () => { // how far the way is: by the circle animation's own clock while it has one
    if (t0 == null) return 0;
    let ms = null; try { if (clock && clock.currentTime != null) ms = +clock.currentTime; } catch (e) { ms = null; }
    return c01(ms != null && (still || ms > 0) ? (ms - wait) / (len * 1000) : (sec() - t0) / len);
  };
  function hole(k) { // the hole in the picture, exactly under the circle
    if (!geo || gone) return;
    if (k >= 1) { gone = true; back.style.visibility = 'hidden'; return; }
    const s = OP.at(k, geo.g).s, rx = geo.S * C.rx * s, ry = geo.S * C.ry * s;
    if (rx < 0.5) return;
    const soft = Math.max(0, 100 - 150 / rx).toFixed(2); // (a 1.5 px soft edge)
    const m = `radial-gradient(ellipse ${rx.toFixed(1)}px ${ry.toFixed(1)}px at ${(geo.W / 2).toFixed(1)}px ${(geo.H / 2 + geo.S * C.dy).toFixed(1)}px, transparent ${soft}%, #000 100%)`;
    back.style.webkitMaskImage = m; back.style.maskImage = m;
  }
  function go(fast) { // LIVE (and Calm): the page is painted, the way starts
    if (t0 != null) return;
    t0 = sec(); len = fast ? Math.min(B.len, BEATS.tap) : B.len;
    const ms = len * 1000, cam = $('spCam'), ring = $('spHole');
    if (calm) { // the still picture dissolves into the page
      if (ring) ring.style.display = 'none';
      if (!anim(root, [{ opacity: 1 }, { opacity: 0 }], { duration: ms * (1 - B.show), delay: ms * B.show, easing: 'ease-in-out' })) { root.style.transition = `opacity ${(len * (1 - B.show)).toFixed(2)}s ease-in-out ${(len * B.show).toFixed(2)}s`; root.style.opacity = '0'; }
      return;
    }
    const W = root.clientWidth || window.innerWidth, H = root.clientHeight || window.innerHeight, S = Math.min(242, Math.min(W, H) * 0.8);
    const z0 = Math.max(0.5, scaleOf(cam, 1)), g = { h0: 0, zr: (Math.hypot(W, H) * C.reach) / (S * C.rx * C.win) };
    geo = { W, H, S, g };
    // the camera goes on from where the first paint has brought it, through the egg; the circle opens in it. Both
    // sampled from the curve the hole follows
    const ks = OP.keys(g), zs = [], hs = [];
    for (const k of ks) { const q = OP.at(k, g); zs.push({ transform: `scale(${(z0 * q.z).toFixed(4)})`, offset: k }); hs.push({ transform: `scale(${q.s.toFixed(5)})`, offset: k }); }
    try { cam.style.animation = 'none'; } catch (e) { /* no camera */ } // (two animations on one transform would leave the compositor)
    clock = anim(ring, hs, { duration: ms, easing: 'linear' });
    anim(cam, zs, { duration: ms, easing: 'linear' });
    if (ring) anim(ring.querySelector('b'), [{ opacity: 1 }, { opacity: 0.85, offset: 0.55 }, { opacity: 0 }], { duration: ms, easing: 'linear' }); // the rim of light thins away
    if (env.sound) env.sound('egg_crack', { vol: 0.45 });
    hole(0);
  }
  function swap() { // STILL: the live page is painted under the layer: the kept picture gives way to it
    swapT = sec();
    hole(kNow());
    const fill = $('spShot') && $('spShot').parentNode;
    if (fill) { try { fill.animate([{ opacity: 1 }, { opacity: 0 }], { duration: BEATS.swap * 1000, fill: 'forwards', easing: 'ease-in-out' }); } catch (e) { fill.style.display = 'none'; } }
  }
  const end = () => { done = true; try { root.remove(); } catch (e) { /* gone already */ } if (env.sound && !calm) env.sound('hud_pop', { vol: 0.4 }); if (env.end) env.end(api.state); };
  const api = {
    get done() { return done; },
    still,
    covers() { return !done && (still ? swapT == null || kNow() < B.show : t0 == null || kNow() < B.show); },
    warming() { return false; },
    word() { return false; },
    tap() {
      if (done || frames < 1) return false;
      if (t0 == null) { go(true); return true; }
      if (calm || rushed || kNow() >= BEATS.first.show) return false; // (the page is there: the tap is the page's)
      rushed = true; for (const a of all) { try { a.playbackRate = 3; } catch (e) { /* it plays on at its own pace */ } }
      return true;
    },
    get state() { return { t: t0 == null ? 0 : sec() - t0, k: kNow(), age: sec() - born, len, go: t0 != null, done, short, calm, hole: !calm, still, swapped: swapT != null }; },
    draw() {
      if (done) return;
      frames++;
      if (frames === BEATS.frames - 1 && !calm && env.keep) env.keep(); // the page stands under the layer, its pieces not yet there: kept for the next opening
      if (still) {
        const k = sec() - born > wait / 1000 + len + 1.5 ? 1 : kNow(); // (the clock has the last word)
        if (swapT == null) { if (frames >= BEATS.frames) { swap(); if (env.sound && k < 0.7) env.sound('wind_gust', { vol: 0.35 }); } return; }
        hole(k);
        if (k >= 1 && sec() - swapT >= BEATS.swap + 0.03) end();
        return;
      }
      if (t0 == null) { if (frames >= BEATS.frames && sec() - born >= B.min) go(false); return; }
      const k = kNow();
      if (!calm) { hole(k); if (!heard && k > 0.4) { heard = true; if (env.sound) env.sound('wind_gust', { vol: 0.4 }); } }
      if (calm ? sec() - t0 >= len : k >= 1 || sec() - t0 >= len + 0.5) end(); // (the clock has the last word)
    },
  };
  return api;
}
