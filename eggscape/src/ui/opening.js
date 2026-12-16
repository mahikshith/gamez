// THE OPENING (0.8.24). The owner on 0.8.23 (2026-12-07): "when the user clicks on the icon the transition should be
// buttery smooth. What I see right now: first the sky blue colour, then the icon image, stutter, icon image, laggy,
// stutter and transition." Earlier rounds (0.8.20 to 0.8.23): ONE move, a round hole opens in the egg and the home page
// is seen through it, growing until it is the whole screen; it swallows the whole logo; never a fade, never a light.
//
// ROOT CAUSES of what he saw (measured on a 4x slowed CPU, tools/opening-trace.cjs):
//   1. Four different first pictures took turns: Android 12's own start screen (a flat sky colour, the egg), the app
//      window's picture (a sky gradient, the egg), the page's first paint (the gradient with clouds, hills and rays
//      sliding in) and the kept picture of the home page. Each change was a visible jump.
//   2. Things moved while the game was still being read: the clouds, the hills, the rays, the camera drift and (from the
//      second opening) the circle itself all ran during the 1.2 s (4x) the page spends reading its 4.4 MB script and the
//      0.5 s it spends building its first picture, when the phone's CPU is full. Motion then stutters.
//   3. The hole's edge was a CSS mask the page's main thread redrew every frame while the circle's rim ran on the
//      compositor: with the main thread busy (50 to 120 ms frames during the boot) the two parted and the whole cover was
//      repainted each frame. That is the "laggy" circle.
//
// So now: ONE still picture until the game is ready, then ONE move that runs on the compositor alone.
//   - The still: the egg on the flat sky colour of Android's own start screen, at the same size and place, in the window
//     picture (android res drawable/splash_bg.xml) and in the page's first paint (index.template.html #splash). On
//     Android 12+ the shell holds its start screen until the page says the move starts (EggApp.openingGo), so the
//     player sees one picture, not three.
//   - Ready: the game has drawn its home page under the cover for a few frames and its frames have settled (two in a
//     row under 34 ms), or 0.15 s after its first frame at most (the move runs on the compositor: a busy page cannot make it stutter).
//   - The move: the game's own canvas is put inside the circle (#spWin, a round clip) and held still on the screen by
//     the opposite scale, so the circle shows the live page; the circle, the canvas and the egg's small push are Web
//     Animations on transforms, sampled from one curve. No main-thread work per frame, nothing handed over: when the
//     circle is the whole screen the canvas goes back where it was and the cover is removed.
// Calm (or no Web Animations): the still picture, one cross-fade. A tap hurries the move.
//
//   const op = createOpening({ root, calm, short, sound, end })   // root: the template's #splash
//   op.draw()     // once a frame, after the page is drawn
//   op.covers()   // the page's own entrance should not start yet
//   op.word()     // false: the page draws its own title (kept for the callers)
//   op.tap()      // true: the tap was used (to hurry)
//   op.done / op.state (QA)

// the beats (s). len: the way through; show: the part of it after which the page's own entrance starts (the hole is
// then about as wide as an upright screen); settle: a frame this fast (ms) counts as settled; wait: the most the still
// waits for settled frames after the game's first frame
// 2026-12-09 18:34 (mykee on 0.8.27: "stuck halfway and restarts"; 18:58: "make sure the initial transition is super
// simple and smooth, no matter what"): the move waits until the page's frames are calm (three in a row under 34 ms:
// the phone is no longer busy starting the game), up to 0.8 s after its first frame, and is shorter.
export const BEATS = {
  first: { len: 1.35, show: 0.6 },
  short: { len: 1.1, show: 0.58 },
  calm: { len: 0.5, show: 0.3 },
  tap: 0.6, // a tap before the move: through in this long
  frames: 3, // the page has drawn this many frames under the cover before it may show
  settle: 34,
  calmN: 3, // this many settled frames in a row
  wait: 0.8,
  // 2026-12-11 (mykee on 0.8.29: "on reopening, the logo on the sunlight, a 2-3 s wait, then the rings start in the middle,
  // abruptly"; "do not keep the loading on the home page or the map"): the loading is done under the still picture
  // (env.ready: the page's warm-up is through), and the move waits for calm frames after it, up to `hold` s; on the phone
  // the move starts only once Android's own start screen has really gone (the shell answers window.__opGo), never under it
  hold: 0.6, // 2026-12-11 12:57 (mykee: "the logo and the sun for 5 seconds ... keep it under 2 seconds"): was 2.5; 2026-12-16 (mykee: "speed up the startup"): was 0.9
  shell: 1.2, // the most the move waits for the shell's answer
};
// the circle: drawn at 4x the egg's window (rx, ry of the egg's box S), dy below the middle; grows as k ** pace from a
// dot (h0) until its edge is past the screen's corners (reach of the diagonal); the egg is pushed in by `push`
const SUN_FAST = 5; // 2026-12-16 how much faster the beams turn while the circle opens
export const CURVE = { rx: 1.08, ry: 1.24, dy: 0.02, win: 0.25, pace: 2, push: 0.06, reach: 0.62, h0: 0.012, step: 1.03 }; // (the template's script has the same: window.__op.c)
const C = CURVE;
const c01 = (k) => (k < 0 ? 0 : k > 1 ? 1 : k);
export function at(k, g) { k = c01(k); return { z: 1 + C.push * k, s: g.h0 + (C.win * g.zr - g.h0) * Math.pow(k, C.pace) }; }
// key times: one whenever the circle has grown by `step`, so the opposite scale holds the canvas still to a fraction of
// a pixel between them
export function keys(g) {
  const ks = [0]; let s0 = at(0, g).s;
  for (let k = 0.0005; k < 1; k += 0.0005) { const s = at(k, g).s; if (s / s0 >= C.step) { ks.push(k); s0 = s; } }
  ks.push(1); return ks;
}

export function createOpening(env) {
  const root = env && env.root;
  if (!root || !root.isConnected) return null;
  const $ = (id) => root.querySelector('#' + id);
  const waapi = typeof root.animate === 'function';
  const OP = (typeof window !== 'undefined' && window.__op) || null;
  const still = !!(waapi && OP && OP.still && OP.all && OP.all[0]); // the move is already on its way with the kept picture
  if (OP) OP.taken = true; // (from here on the template's script must not start it)
  const calm = !still && (!!env.calm || !waapi), short = !!env.short, B = calm ? BEATS.calm : short ? BEATS.short : BEATS.first;
  const sec = () => performance.now() / 1000, born = (typeof window !== 'undefined' && window.__t0 ? window.__t0 : performance.now()) / 1000;
  let frames = 0, f1 = null, lastF = null, calmN = 0, wf = null, pend = false, t0 = null, len = still ? OP.c.len / 1000 : B.len, done = false, clock = null, rushed = false, heard = false, wait = 0;
  // 2026-12-11 12:57 (mykee on 0.8.30: "after reopening ... the ring is at 3/4 of the screen ... it already expanded, but
  // is not showing it to the user"): the move's clock is the page's own frames, not the wall clock. Its animations are
  // held paused and moved on each frame by that frame's time, at most STEP ms: a phone that stalls (or a screen not yet
  // on show) holds the circle where it is, it never jumps ahead. The first HOLD frames after the start show it at 0.
  let prog = 0, fT = null, fN = 0, stepped = false; const STEP = 50, HOLDF = 1; // (2026-12-16: was 34 ms and two frames: on a slow frame the circle crawled, mykee "waiting for some time for the ring transition")
  let cv = null, home = null; // the game's canvas while it is in the circle, and where it goes back to
  const all = still ? OP.all.slice() : [];
  if (still) { clock = OP.all[0]; t0 = born; wait = (OP.wait || 0) / 1000; }
  const anim = (el, kf, o) => { try { const a = el && el.animate ? el.animate(kf, { fill: 'forwards', easing: 'linear', ...o }) : null; if (a) all.push(a); return a; } catch (e) { return null; } };
  const kNow = () => {
    if (t0 == null) return 0;
    let ms = null; try { if (clock) ms = clock.currentTime != null ? +clock.currentTime : 0; } catch (e) { ms = null; } // (2026-12-10: a move not started yet, its animation still pending on a busy phone, is at 0, never ahead by the wall clock)
    return c01(ms != null ? (ms - wait * 1000) / (len * 1000) : (sec() - t0 - wait) / len);
  };
  const tellShell = () => { try { const b = window.EggApp; if (b && typeof b.openingGo === 'function') b.openingGo(); } catch (e) { /* an older shell drops its start screen by itself */ } };
  function canvasBack() {
    if (!cv) return;
    try { for (const a of all) if (a.effect && a.effect.target === cv) a.cancel(); } catch (e) { /* gone */ }
    cv.style.cssText = home.css;
    if (home.next && home.next.parentNode === home.parent) home.parent.insertBefore(cv, home.next); else home.parent.appendChild(cv);
    cv = null;
  }
  function end() {
    if (done) return;
    done = true;
    canvasBack();
    try { root.remove(); } catch (e) { /* gone already */ }
    try { window.removeEventListener('resize', end); } catch (e) { /* no window */ }
    if (env.sound && !calm) env.sound('hud_pop', { vol: 0.4 });
    if (env.end) env.end(api.state);
  }
  // STILL: the game's first frame is drawn: its canvas takes the kept picture's place in the circle, in step with it
  function swap() {
    const img = $('spShot'), canvas = env.canvas || document.getElementById('game');
    if (!img || !canvas) return;
    home = { parent: canvas.parentNode, next: canvas.nextSibling, css: canvas.style.cssText };
    cv = canvas;
    cv.style.cssText = `${home.css};${img.style.cssText};pointer-events:auto`;
    img.parentNode.insertBefore(cv, img);
    const a = anim(cv, OP.cv, { duration: len * 1000, delay: wait * 1000, fill: 'both' });
    try { if (a && clock) { a.startTime = clock.startTime; if (clock.playbackRate !== 1) a.playbackRate = clock.playbackRate; } } catch (e) { /* in step to a frame */ }
    img.remove();
    try { window.addEventListener('resize', end); } catch (e) { /* no window */ }
  }
  // the shell (Android 12+) takes its start screen away first and answers window.__opGo; an older shell, or the web: at once
  function go(fast) {
    if (t0 != null || pend) return;
    let bridge = null; try { bridge = window.EggApp && typeof window.EggApp.openingReady === 'function' ? window.EggApp : null; } catch (e) { bridge = null; }
    if (!bridge) { tellShell(); start(fast); return; }
    pend = true;
    let fired = false; const fire = () => { if (fired) return; fired = true; pend = false; try { delete window.__opGo; } catch (e) { window.__opGo = null; } start(fast); };
    window.__opGo = () => { try { requestAnimationFrame(() => fire()); } catch (e) { fire(); } }; // (the next frame: the screen under the start screen is on show)
    setTimeout(fire, BEATS.shell * 1000);
    try { bridge.openingReady(); } catch (e) { fire(); }
  }
  function start(fast) {
    if (t0 != null) return;
    t0 = sec(); len = fast ? Math.min(B.len, BEATS.tap) : B.len;
    const ms = len * 1000;
    if (calm) { // the still picture dissolves into the page
      const ring = $('spHole'); if (ring) ring.style.display = 'none';
      clock = anim(root, [{ opacity: 1 }, { opacity: 0 }], { duration: ms * (1 - B.show), delay: ms * B.show, easing: 'ease-in-out' });
      if (!clock) { root.style.transition = `opacity ${(len * (1 - B.show)).toFixed(2)}s ease-in-out ${(len * B.show).toFixed(2)}s`; root.style.opacity = '0'; setTimeout(end, ms + 50); }
      else clock.onfinish = end;
      return;
    }
    const W = window.innerWidth, H = window.innerHeight, S = Math.min(242, Math.min(W, H) * 0.8), cy = H / 2 + S * C.dy;
    const g = { h0: C.h0, zr: (Math.hypot(W, H) * C.reach) / (S * C.rx * C.win) }, ks = keys(g);
    const ring = $('spHole'), win = $('spWin'), cam = $('spCam'), canvas = env.canvas || document.getElementById('game');
    const hs = [], cs = [], zs = [];
    for (const k of ks) { const q = at(k, g); hs.push({ transform: `scale(${q.s.toFixed(5)})`, offset: k }); cs.push({ transform: `scale(${(1 / q.s).toFixed(5)})`, offset: k }); zs.push({ transform: `scale(${q.z.toFixed(4)})`, offset: k }); }
    // the canvas into the circle, held still on the screen: the circle's box is (2 S rx) x (2 S ry) around (W / 2, cy)
    if (canvas && win) {
      home = { parent: canvas.parentNode, next: canvas.nextSibling, css: canvas.style.cssText };
      cv = canvas;
      cv.style.cssText = `${home.css};position:absolute;left:${(S * C.rx - W / 2).toFixed(2)}px;top:${(S * C.ry - cy).toFixed(2)}px;width:${W}px;height:${H}px;transform-origin:${(W / 2).toFixed(2)}px ${cy.toFixed(2)}px;pointer-events:auto;will-change:transform`;
      win.appendChild(cv);
      anim(cv, cs, { duration: ms });
    }
    clock = anim(ring, hs, { duration: ms });
    anim(cam, zs, { duration: ms });
    if (ring) anim(ring.querySelector('#spRim'), [{ opacity: 1 }, { opacity: 0.85, offset: 0.55 }, { opacity: 0 }], { duration: ms });
    // 2026-12-15 (mykee 13:44: "rather than a static sunrise ... show a transition ... would it feel laggy or stuck?"): the
    // sun stays still while the game is read (a busy phone stutters anything that moves then: 0.8.24-0.8.27), and comes alive
    // only now, with the circle: its beams turn (the two rings opposite ways), its glow swells. Transforms only, on the
    // same frame-held clock as the circle (paused and stepped below), so they move exactly with it and never ahead.
    // 2026-12-16 (mykee on 0.8.36: the rays "don't move or transition"): the beams have been turning since the page came
    // up (the template's CSS, on the compositor); now they speed up (updatePlaybackRate keeps their angle: no jump) and the
    // whole sun swells, its beams past the screen's edges, as the circle opens
    { for (const id of ['spBeams', 'spThin']) { const el = $(id); try { for (const a of el && el.getAnimations ? el.getAnimations() : []) { if (a.updatePlaybackRate) a.updatePlaybackRate(SUN_FAST); else a.playbackRate = SUN_FAST; } } catch (e) { /* they turn at their own pace */ } }
      anim($('spSun'), [{ transform: 'scale(1)' }, { transform: 'scale(1.22)', offset: 0.6 }, { transform: 'scale(1.32)' }], { duration: ms, easing: 'ease-out' }); }
    if (clock) clock.onfinish = end; else end();
    for (const a of all) { try { a.pause(); a.currentTime = 0; } catch (e) { /* it plays on its own clock */ } }
    stepped = true; prog = 0; fT = null; fN = 0;
    try { window.addEventListener('resize', end); } catch (e) { /* no window */ } // (turned on its side mid-way: straight to the page)
    if (env.sound) env.sound('egg_crack', { vol: 0.45 });
  }
  const api = {
    get done() { return done; },
    get moving() { return !done && t0 != null; },
    get frames() { return frames; }, // (the page may hold its picture still under the still from its second frame) // the circle is opening (the page may hold its picture still meanwhile)
    still,
    covers() { return !done && (t0 == null || (still && frames < 2) || kNow() < B.show); }, // (still: the first two frames are the kept picture's own state, the page's pieces not yet started)
    warming() { return false; },
    word() { return false; },
    tap() {
      if (done || frames < 1) return false;
      if (t0 == null) { go(true); return true; }
      if (calm || rushed || kNow() >= B.show) return false; // (the page is there: the tap is the page's)
      rushed = true; if (!stepped) for (const a of all) { try { a.playbackRate = 3; } catch (e) { /* it plays on at its own pace */ } }
      return true;
    },
    get state() { return { t: t0 == null ? 0 : sec() - t0, k: kNow(), age: sec() - born, len, go: t0 != null, done, short, calm, hole: !calm, frames, wait: f1 == null || t0 == null ? 0 : t0 - f1 }; },
    draw() {
      if (done) return;
      const now = sec();
      frames++;
      if (f1 == null) f1 = now;
      if (lastF != null) calmN = (now - lastF) * 1000 < BEATS.settle ? calmN + 1 : 0;
      lastF = now;
      if (still) {
        if (frames === 2) swap(); // (0.8.25: the second frame, the one the picture was kept from; the first can still show the home's vault half drawn, grey: mykee's recording)
        if (kNow() >= 1 && frames >= 2) end(); // (the circle is the whole screen: the canvas goes back, the cover goes; 2026-12-09: never on the first frame, which can be half drawn: a slow boot can reach here then)
        else if (frames >= 2 && now - (OP.goT ? OP.goT / 1000 : born) > wait + len / (rushed ? 3 : 1) + 1.5) end(); // (the clock has the last word; 2026-12-09: counted from when the circle started, not from the page's birth: a slow boot cut the circle off half way, a jump)
        return;
      }
      if (t0 == null) { // (2026-12-11: no quick start on the map any more: its first frames were the heaviest and the circle started in them)
        if (pend) return; // (waiting for the shell to take its start screen away)
        const warm = !env.ready || env.ready();
        if (warm && wf == null) { wf = now; calmN = 0; } // (the warm-up's own long frames do not count as calm)
        if (frames >= BEATS.frames && ((warm && calmN >= BEATS.calmN && now - wf > 0.1) || now - f1 >= BEATS.hold)) go(false);
        return;
      }
      if (stepped) { // the frame-stepped clock (above)
        fN++;
        const dt = fT == null || fN <= HOLDF ? 0 : Math.min(STEP, (now - fT) * 1000);
        fT = now; prog = Math.min(len * 1000, prog + dt * (rushed ? 3 : 1));
        for (const a of all) { try { a.currentTime = prog; } catch (e) { /* gone */ } }
        if (prog >= len * 1000) { end(); return; }
      }
      const k = kNow();
      if (!heard && k > 0.4 && !calm) { heard = true; if (env.sound) env.sound('wind_gust', { vol: 0.4 }); }
      // the move's own clock ends it (onfinish, or its time at the end); the wall clock only as a last word, well after: a
      // busy phone can hold the animation back, and the old 0.6 s cut it off before it was seen (mykee on 0.8.28: "stuck,
      // then straight to the world map, the ring animation is gone")
      if (k >= 1 || now - t0 >= len / (rushed ? 3 : 1) + (stepped ? 6 : 3)) end();
    },
  };
  return api;
}
