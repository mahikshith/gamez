// THE OPENING (0.8.21). The owner, three reviews running: "the icon shows, it waits ... then the transition starts"
// (0.8.19), "the transition should start immediately" (0.8.20), then "we are waiting 5 to 6 seconds for the logo to
// transform ... simply show the app icon and immediately, slowly, turn the animation ... the circular transition is
// happening way too fast ... no stuttering" and "you don't have to wait. Let the user feel the animation."
//
// One slow, unbroken move from the app's icon into the first page, and none of it waits for anything:
//   1. The page's FIRST PAINT (src/index.template.html #splash) is the icon's egg on the sky, the same picture as
//      Android's start window and the iPhone's launch screen. From that paint on it turns into the world by itself:
//      the camera drifts in, light grows and turns behind the egg, clouds drift in, the farmland rises. These are CSS
//      transform and opacity animations: they run on the compositor while the game's script is still being read.
//   2. THE WAY THROUGH (this file). Once the game has painted its first page under that layer, the camera goes on
//      through the egg: the egg and its light grow past the camera and fade, and the layer dissolves into the page
//      (same sky on both sides, so only the world changes). Again transform and opacity only (Web Animations), so the
//      game's first frames cannot make it stutter. The page's own entrance starts as it begins to show.
// Until 0.8.20 the canvas took the picture over and played a second, fast move (a hole opened in the egg in 0.56 s):
// that hand-over was where it waited and where it stuttered. There is no hand-over now, and the way through is slow.
// A returning player gets the same move, shorter. Calm: the still picture, one cross-fade. A tap goes through at once.
//
//   const op = createOpening({ root, calm, short, sound })   // root: the template's #splash
//   op.draw()     // once a frame: starts the way through when the page is ready and the layer has had its time
//   op.covers()   // the page is still hidden (its own entrance should not start yet)
//   op.word()     // false: the page draws its own title (kept for the callers)
//   op.tap()      // true: the tap was used (to go through now)
//   op.done / op.state (QA)

// the beats (s). min: the least time the first picture gets from the page's start (so a fast phone still shows the
// turn, never a flash); len: the way through; show: the part of it after which the page's own entrance starts
export const BEATS = {
  first: { min: 2.0, len: 1.6, show: 0.42 },
  short: { min: 1.0, len: 1.1, show: 0.4 },
  calm: { min: 0.4, len: 0.5, show: 0.3 },
  tap: 0.6, // a tap: the way through in this long
  frames: 3, // the page has painted this many frames under the layer before it may show
};
const EASE = 'cubic-bezier(0.45, 0, 0.3, 1)';

export function createOpening(env) {
  const root = env && env.root;
  if (!root || !root.isConnected) return null;
  const calm = !!env.calm, short = !!env.short, B = calm ? BEATS.calm : short ? BEATS.short : BEATS.first;
  const sec = () => performance.now() / 1000, born = (typeof window !== 'undefined' && window.__t0 ? window.__t0 : performance.now()) / 1000;
  const $ = (id) => root.querySelector('#' + id);
  let frames = 0, t0 = null, len = B.len, done = false;
  const anim = (el, frames_, o) => { try { return el && el.animate ? el.animate(frames_, { fill: 'forwards', easing: EASE, ...o }) : null; } catch (e) { return null; } };
  function go(fast) {
    if (t0 != null) return;
    t0 = sec(); len = fast ? Math.min(B.len, BEATS.tap) : B.len;
    const ms = len * 1000, cam = $('spCam'), egg = $('splashEgg'), light = $('splashFx');
    if (!calm) {
      // the camera goes on from where the first paint has brought it, through the egg
      let from = 'scale(1.2)';
      try { const m = getComputedStyle(cam).transform; if (m && m !== 'none') from = m; } catch (e) { /* the default */ }
      anim(cam, [{ transform: from }, { transform: 'scale(3.4)' }], { duration: ms });
      anim(egg, [{ opacity: 1 }, { opacity: 0 }], { duration: ms * 0.45, delay: ms * 0.28, easing: 'ease-in' });
      anim(light, [{ opacity: 1 }, { opacity: 0 }], { duration: ms * 0.5, delay: ms * 0.3, easing: 'ease-in' });
      if (env.sound) env.sound('wind_gust', { vol: 0.4 });
    }
    // the layer itself dissolves into the page
    if (!anim(root, [{ opacity: 1 }, { opacity: 0 }], { duration: ms * (1 - B.show), delay: ms * B.show, easing: 'ease-in-out' })) { root.style.transition = `opacity ${(len * (1 - B.show)).toFixed(2)}s ease-in-out ${(len * B.show).toFixed(2)}s`; root.style.opacity = '0'; }
  }
  const api = {
    get done() { return done; },
    covers() { return !done && (t0 == null || sec() - t0 < len * B.show); },
    warming() { return false; },
    word() { return false; },
    tap() { if (done || t0 != null) return false; if (frames < 1) return false; go(true); return true; },
    get state() { return { t: t0 == null ? 0 : sec() - t0, age: sec() - born, len, go: t0 != null, done, short, calm }; },
    draw() {
      if (done) return;
      frames++;
      if (t0 == null) { if (frames >= BEATS.frames && sec() - born >= B.min) go(false); return; }
      if (sec() - t0 >= len) { done = true; try { root.remove(); } catch (e) { /* gone already */ } if (env.sound && !calm) env.sound('hud_pop', { vol: 0.4 }); if (env.end) env.end(api.state); }
    },
  };
  return api;
}
