import { themeFrame, themeButton, themeShape } from './theme.js';
import { lint as layoutLint, guard as layoutGuard } from './layout-rules.js';
/* global __DEV__ */
// lint819: dev builds keep more per record (a rect's size before a strip cut it, each text's fit) and run the layout
// guard; a release build (__DEV__ false) drops all of it. Outside a build (node tests) it is off.
// (written out at each use, not as a const, so esbuild folds it to false and drops the rules module from a release)
// Screen-space UI: every text and widget goes through here so we can measure,
// fit, hit-test, and assert that nothing overlaps.
//
// UI KIT (2026-11 premium pass). One light direction (top-left), three surfaces:
//   frame()  cream card in a bevelled wooden frame (dialogs, shop cards), optional ribbon() header
//   well()   recessed area inside a card (stat tables, art stages)
//   glass()  dark translucent capsule for the HUD and anything that floats over the board
// Buttons have a hierarchy by kind: primary (green, shimmer) > secondary (blue) / gold / ad (violet: every
// rewarded ad looks the same) > tertiary (cool white, slate ink) > hud (dark glass). Spacing scale: 4 8 12 16 24 u.

export const FONT = '"Fredoka", "Arial Rounded MT Bold", "Trebuchet MS", system-ui, sans-serif';
export const HAS_LS = typeof document !== 'undefined' && (() => { try { return 'letterSpacing' in document.createElement('canvas').getContext('2d'); } catch (e) { return false; } })(); // canvas letter spacing (Chrome 99+, Safari 17+)

// palette: ink on cream, cream, outline
export const C = {
  ink: '#5b3413', ink2: '#8a6238', cream: '#fff6e0', cream2: '#f4e0b8', line: '#4a2a12',
  good: '#2f8f2a', warn: '#c9540c', info: '#1f6fb5', gold: '#ffcf3a', bad: '#d83a2a',
};

const KIND = {
  primary: { a: '#93ea52', b: '#3eb42d', lip: '#237f1d', line: '#134f0f', ink: '#fff' },
  secondary: { a: '#ff7f9c', b: '#d21f4f', lip: '#8c0c30', line: '#4a0518', ink: '#fff' }, // 2026-12-16 (mykee, standing since 12-15: "do not use the blue color ... looks cheap; always a rich color that grabs attention"): ruby, was sky blue
  gold: { a: '#ffe274', b: '#f6a21b', lip: '#b46b08', line: '#6b3d04', ink: '#fff' },
  ad: { a: '#c7a0ff', b: '#7a48e8', lip: '#4b2aa6', line: '#2b1566', ink: '#fff' },
  orange: { a: '#ffc060', b: '#f3781c', lip: '#ae4a09', line: '#692b04', ink: '#fff' },
  coop: { a: '#ff8fae', b: '#f0456f', lip: '#b02a52', line: '#5c1029', ink: '#fff' }, // 0.8.25 Co-op: magenta-coral (his word: a colour of its own, not sky blue)
  hot: { a: '#4ef0d8', b: '#0fa39a', lip: '#08665f', line: '#04332f', ink: '#fff' }, // 2026-12-14 the shop's Compare (mykee: "a proper color where the users are highly likely to click on it"; 09:08 "other than pink ... kiddish"): bright teal, a colour nothing else on the blue-and-gold shop wears
  red: { a: '#ff927c', b: '#e0412d', lip: '#9a2316', line: '#5a110a', ink: '#fff' },
  tertiary: { a: '#f3f7ff', b: '#cfdcf0', lip: '#8597b8', line: '#344462', ink: '#33415f' }, // (2026-12-05 mykee: "loose that cream color": a quiet cool white, never cream)
  hud: { a: 'rgba(86,56,32,0.94)', b: 'rgba(48,29,15,0.94)', lip: 'rgba(22,12,5,0.92)', line: 'rgba(18,9,3,0.9)', ink: '#fff', rim: 'rgba(255,232,190,0.5)' },
  off: { a: '#cdc0ae', b: '#a09383', lip: '#6d6257', line: '#463d34', ink: '#fff' },
};
const LEGACY = { '#46b83d': 'primary', '#5a8dee': 'secondary', '#4a8fe8': 'secondary', '#d49a1c': 'gold', '#e0a526': 'gold', '#ffb020': 'gold', '#9b59d0': 'ad', '#6a5a4a': 'off', '#7c7064': 'off', '#5a4a3a': 'off', '#6d5a48': 'off', '#7a6552': 'off', '#8a6a4a': 'tertiary', '#d8452f': 'red' };

// hex colour moved toward white (k > 0) or black (k < 0)
export function tint(hex, k) {
  const n = parseInt(hex.slice(1), 16), t = k > 0 ? 255 : 0, a = Math.abs(k);
  const f = (v) => Math.round(v + (t - v) * a);
  return '#' + ((f(n >> 16) << 16) | (f((n >> 8) & 255) << 8) | f(n & 255)).toString(16).padStart(6, '0');
}
export function mix(h1, h2, k) {
  const a = parseInt(h1.slice(1), 16), b = parseInt(h2.slice(1), 16);
  const f = (s) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * k);
  return '#' + ((f(16) << 16) | (f(8) << 8) | f(0)).toString(16).padStart(6, '0');
}
// a button palette from one base colour (level tiles, anything themed)
export const faceOf = (hex) => ({ a: tint(hex, 0.32), b: hex, lip: tint(hex, -0.38), line: tint(hex, -0.66), ink: '#fff' });

const bounceOut = (p) => { const n = 7.5625, d = 2.75; if (p < 1 / d) return n * p * p; if (p < 2 / d) return n * (p -= 1.5 / d) * p + 0.75; if (p < 2.5 / d) return n * (p -= 2.25 / d) * p + 0.9375; return n * (p -= 2.625 / d) * p + 0.984375; };
const backOut = (p) => { const c = 1.9; p = Math.min(1, Math.max(0, p)); return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); };

let INK = '#fff'; // the colour the glyph icons draw in (a button sets it to its ink, and to a shade for the icon's drop edge)

export class UI {
  constructor(ctx) {
    this.ctx = ctx;
    this.w = 0;
    this.h = 0;
    this.u = 1;
    this.rects = [];
    this.buttons = [];
    this.texts = []; // lint819 (dev builds): every text drawn this frame with its fit
    this.debug = false;
    this.fr = 0; // frames drawn: drives the press springs and the CTA shimmer
    this.calm = false; // reduced motion: no squash, no shimmer
    this.clock = 0; // the game's clock in seconds (main.js sets it before every frame): the words' entrances run on it
    this.life = new Map(); // text life (0.8.23): key -> { t0, fr, d }: when each worded text last came on
    this.lifeN = 0; // worded texts that came on in this frame (each a beat after the one before)
    this.skin = null; // the hen skin's UI theme (data/skin-ui.js): button palettes, ribbon, frame wood, button deco
    this.spring = {};
    this.C = C;
    this.halo = null; // frame818: a light rim colour for dark words while a frameless page draws (null: none)
    this.aBase = 1; // alpha every text returns to (a fading panel sets it for its own draw)
    this.lock = drawLock;
    this.tint = tint;
    this.mix = mix;
    this.faceOf = faceOf;
  }

  // safe: insets in CSS px {t, b, l, r} (camera cutout, status/gesture bars). Backdrops paint full-bleed; every widget
  // lays out inside the safe rect this.A = { x, y, w, h, x1, y1, cx, cy }.
  resize(w, h, safe) {
    this.w = w;
    this.h = h;
    const s = (this.safe = safe || this.safe || { t: 0, b: 0, l: 0, r: 0 });
    const A = (this.A = { x: s.l, y: s.t, w: Math.max(200, w - s.l - s.r), h: Math.max(200, h - s.t - s.b) });
    A.x1 = A.x + A.w; A.y1 = A.y + A.h; A.cx = A.x + A.w / 2; A.cy = A.y + A.h / 2;
    this.u = Math.max(0.78, Math.min(1.5, Math.min(A.w, A.h) / 420));
  }

  begin() {
    if ((typeof __DEV__ !== 'undefined' && __DEV__)) layoutGuard(this); // lint819: rules 1, 2 and 6 once a second on the frame just drawn (dev builds only)
    this.halo = null;
    if ((typeof __DEV__ !== 'undefined' && __DEV__)) this.texts = [];
    this.rects.length = 0;
    this.buttons.length = 0;
    this.fr++;
    this.lifeN = 0;
    if (this.life.size > 700) for (const [k, v] of this.life) if (v.fr < this.fr - 900) this.life.delete(k);
  }

  // 2026-12-10 the continuous map: what is drawn under the map's camera (panned, zoomed) is recorded where it shows on
  // the screen. xf: { s, dx, dy } (screen = drawn * s + d), set by the map while it draws its layer; null elsewhere
  // X.vw: the screen's width: a rect is cut to what shows across it (a stop panned off the side is not there to tap; w 0: gone)
  // X.box: the safe rect: a rect is cut to what shows in it (panned off the side or past an end: not there to tap); a sliver
  // (under half of it and under a finger's width) counts as gone (w 0)
  xfr(r) {
    const X = this.xf; if (!X) return r;
    let x = r.x * X.s + X.dx, y = r.y * X.s + X.dy, w = r.w * X.s, h = r.h * X.s;
    if (X.box) { const B = X.box, w0 = w, h0 = h, x1 = Math.min(B.x1, x + w), y1 = Math.min(B.y1, y + h); x = Math.max(B.x, x); y = Math.max(B.y, y); w = Math.max(0, x1 - x); h = Math.max(0, y1 - y); const f = 44 * this.u; if ((w < w0 * 0.5 && w < f) || (h < h0 * 0.5 && h < f)) w = 0; }
    return { ...r, x, y, w, h };
  }
  // a tap rect drawn under the map's camera: on the screen's terms, and only when enough of it shows to tap
  pushXf(b) { const r = this.xfr(b); if (r.w > 0 && r.h > 0) this.buttons.push(r); return r; }
  record(r, tag, group, extra) {
    r = this.xfr(r);
    if (this.xf && this.xf.box && !(r.w > 0)) return r; // (off the side of the screen: not recorded)
    const q = { ...r, tag, group: group || tag };
    if ((typeof __DEV__ !== 'undefined' && __DEV__)) { q.r0 = { x: r.x, y: r.y, w: r.w, h: r.h }; if (group && group !== tag && !/^btn:/.test(group)) q.set = group; if (extra) Object.assign(q, extra); } // r0: survives a strip's cut (clipRecorded spreads the rect)
    this.rects.push(q);
    return r;
  }

  // lint819: the layout rules (src/ui/layout-rules.js) on this frame's records; o: { rules, screen, flow, play }
  lint(o) { return (typeof __DEV__ !== 'undefined' && __DEV__) ? layoutLint(this, o) : []; }

  font(size) {
    return `600 ${Math.round(size)}px ${FONT}`;
  }

  // Draw text fitted into maxW (shrinks down to 62% of size, then ellipsizes). Returns its rect.
  // o.shadow: colour of a hard drop edge under the glyphs; o.grad: [top, bottom] fill
  // 2026-12-09 (mykee: "the title font and title sections and letters are congested ... everywhere"): outlined words
  // get air between their letters, so the outlines of neighbours no longer fuse ("tt" in Settings read as one blob):
  // 5.5% of the size, on every outlined word and title from 16 px; where its room is tight the air gives way first.
  // Canvas letterSpacing (a browser without it keeps 0).
  trackOf(size, o) { return HAS_LS && (o.wave || o.stroke || o.track) && size >= 16 * this.u ? 0.055 : 0; }
  // 2026-12-14 (mykee on the shop video: "violet pills ... it doesnt show anything"): how far a worded text's grow-in has
  // come (0..1), so the chip or pill it sits on comes in with it and never stands empty while its words wait their beat
  textK(tag, str) {
    if (this.calm || !/[A-Za-z]{2}/.test(str)) return 1;
    const L = this.life.get((tag || '') + '|' + str.replace(/[0-9]+/g, '#'));
    if (!L || L.fr < this.fr - 2) return 0;
    const a = this.clock - L.t0 - L.d; return a <= 0 ? 0 : Math.min(1, a / 0.3);
  }
  text(str, x, y, o = {}) {
    const ctx = this.ctx;
    let size = o.size || 18 * this.u;
    const maxW = o.maxW || Infinity, size0 = size, str0 = str; let trk = this.trackOf(size, o);
    const fnt = (sz) => { ctx.font = this.font(sz); if (HAS_LS) ctx.letterSpacing = trk ? (trk * sz).toFixed(2) + 'px' : '0px'; };
    const mw = (q) => ctx.measureText(q).width - (trk ? trk * size : 0); // (the spacing after the last letter is not part of the word)
    fnt(size);
    let w = mw(str);
    for (const t2 of [0.03, 0]) if (w > maxW && trk > t2) { trk = t2; fnt(size); w = mw(str); } // (too wide for its room: the air between the letters gives way before the size does)
    if (w > maxW) {
      // (0.8.23, mykee: "never cut off": a line too long for its room shrinks to fit, down to half its size, before a
      // single letter is dropped; the layout rules still report it as squeezed, to be worded shorter or wrapped)
      const lo = size * 0.5;
      for (let n = 0; n < 4 && w > maxW && size > lo; n++) { // (a font does not scale to the last pixel: step down until it is in)
        size = Math.max(lo, ((size * maxW) / w) * 0.985);
        fnt(size);
        w = mw(str);
      }
      while (w > maxW && str.length > 2) {
        str = str.slice(0, -2) + '…';
        w = mw(str);
      }
    }
    const align = o.align || 'left';
    const left = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    const top = y - size * 0.5; // text is vertically centered on y
    const by = y + size * 0.04;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    if (o.alpha !== undefined) ctx.globalAlpha = o.alpha * this.aBase;
    ctx.lineJoin = 'round';
    const sw = o.strokeW || Math.max(2, size * 0.16);
    const paint = (S, lx, dy) => {
      if (o.shadow) {
        const d = o.shadowD || size * 0.08;
        ctx.lineWidth = o.stroke ? sw : Math.max(1, size * 0.04);
        ctx.strokeStyle = o.shadow;
        ctx.fillStyle = o.shadow;
        if (o.stroke) ctx.strokeText(S, lx, by + dy + d);
        ctx.fillText(S, lx, by + dy + d);
      }
      if (o.stroke) {
        ctx.lineWidth = sw;
        ctx.strokeStyle = o.stroke;
        ctx.strokeText(S, lx, by + dy);
      } else if (this.halo && !o.shadow && !o.grad && darkInk(o.color)) { // frame818: dark words on a frameless page's sky get a soft light rim
        ctx.lineWidth = Math.max(2, size * 0.2);
        ctx.strokeStyle = this.halo;
        ctx.strokeText(S, lx, by + dy);
      }
      if (o.grad) {
        const g = ctx.createLinearGradient(0, top + dy, 0, top + dy + size);
        g.addColorStop(0.15, o.grad[0]);
        g.addColorStop(0.85, o.grad[1]);
        ctx.fillStyle = g;
      } else ctx.fillStyle = o.color || '#fff';
      ctx.fillText(S, lx, by + dy);
    };
    // 0.8.23 (mykee: "wherever there is text, animate it to catch the eye, never plain static text"): text life. Every
    // worded text comes on with a quick grow and a little overshoot the first time it shows, and again when it comes
    // back after being away; the texts of one frame come one a beat after the other, in drawing order. A title
    // (o.wave) comes letter by letter, each dropping in with a bounce, and a ripple runs through it every few seconds.
    // Numbers that tick (a timer, a purse) have no letters and are left alone; so is everything under reduced motion.
    let L = null;
    if (!this.calm && !o.still && !this.stillAll && /[A-Za-z]{2}/.test(str0)) { // (stillAll: a cached picture is painted once; a word growing in would be kept empty)
      const key = (o.tag || '') + '|' + str0.replace(/[0-9]+/g, '#');
      L = this.life.get(key);
      if (!L) { let h = 0; for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0; this.life.set(key, L = { t0: this.clock, fr: 0, d: 0, h: ((h >>> 0) % 997) / 997 }); }
      if (L.fr < this.fr - 2) { L.t0 = this.clock; L.d = Math.min(this.lifeN++ * 0.035, 0.42); } // new, or back after a while
      L.fr = this.fr;
    }
    const age = L ? this.clock - L.t0 - L.d : 9;
    if (L && o.wave && age < 60) {
      const a0 = ctx.globalAlpha, n = str.length;
      for (let i = 0; i < n; i++) {
        const ch = str[i];
        if (ch === ' ') continue;
        const lx = left + ctx.measureText(str.slice(0, i + 1)).width - ctx.measureText(ch).width, ti = age - i * 0.035; // (0.8.25: where the letter sits in the KERNED word: placed after the unkerned pair, "You" lost half its o under the u's outline)
        if (ti <= 0) continue;
        const k = Math.min(1, ti / 0.34), drop = k >= 1 ? 0 : -size * 0.9 * (1 - bounceOut(k));
        const ph = (age % 5.5) - 3 - i * 0.05, rip = ph > 0 && ph < 0.42 ? -size * 0.14 * Math.sin((ph / 0.42) * Math.PI) : 0;
        ctx.globalAlpha = a0 * Math.min(1, ti / 0.09);
        paint(ch, lx, drop + rip);
      }
      ctx.globalAlpha = a0;
    } else if (L && age < 0.3) {
      if (age > 0) {
        const k = age / 0.3, sc = 0.7 + 0.3 * backOut(k), a0 = ctx.globalAlpha, mx = left + w / 2;
        ctx.save(); ctx.globalAlpha = a0 * Math.min(1, k * 3.2); ctx.translate(mx, y); ctx.scale(sc, sc); ctx.translate(-mx, -y);
        paint(str, left, 0);
        ctx.restore();
      }
    } else {
      // 2026-12-09 (mykee: "static text needs a subtle text animation, everywhere"): once in, an outlined word (a title, a
      // label, a button's word) now and then stirs: a small wave runs through its letters, about every 8 s, each text at
      // its own moment so they never move together. Plain body lines (no outline) stay still to be read.
      const n = str.length, P = 8, dur = 0.4 + n * 0.04, ph = L && o.stroke && size >= 14 * this.u && age > 1.5 && n < 40 ? (age + L.h * P) % P : 99;
      if (ph < dur) {
        if (typeof __DEV__ !== 'undefined' && __DEV__) (this.ripples || (this.ripples = [])).push(str);
        for (let i = 0; i < n; i++) {
          const ch = str[i]; if (ch === ' ') continue;
          const lx = left + ctx.measureText(str.slice(0, i + 1)).width - ctx.measureText(ch).width, q = ph - i * 0.04;
          paint(ch, lx, q > 0 && q < 0.4 ? -size * 0.09 * Math.sin((q / 0.4) * Math.PI) : 0);
        }
      } else paint(str, left, 0);
    }
    const aNow = ctx.globalAlpha;
    ctx.globalAlpha = this.aBase; // as before the kit: text leaves alpha at the base (1 unless a panel is fading in)
    if (trk) ctx.letterSpacing = '0px';
    const r = { x: left, y: top, w, h: size };
    if ((typeof __DEV__ !== 'undefined' && __DEV__)) this.texts.push({ str, tag: o.tag, size, fit: size / size0, cut: str !== str0, a: aNow, x: left, y: top, w, h: size });
    if (!o.noRecord) this.record(r, o.tag || 'text:' + str, o.group, (typeof __DEV__ !== 'undefined' && __DEV__) ? { kind: 'text', size } : null);
    return r;
  }

  // Bold display numerals (score, timer, coins): gold face, dark stroke, a hard drop edge.
  num(str, x, y, o = {}) {
    const size = o.size || 24 * this.u;
    return this.text(str, x, y, { grad: o.color ? null : ['#fff8cf', '#ffc22e'], stroke: '#4a2408', strokeW: Math.max(2.5, size * 0.15), shadow: '#4a2408', shadowD: size * 0.075, ...o, size });
  }

  measure(str, size, o) { // o: the text() options it will be drawn with, for the air between its letters (default: none; a box sized on the bare letters makes text() give the air up, so nothing grows past its room)
    const ctx = this.ctx, trk = o ? this.trackOf(size, o) : 0;
    ctx.font = this.font(size); if (trk) ctx.letterSpacing = (trk * size).toFixed(2) + 'px';
    const w = ctx.measureText(str).width - trk * size;
    if (trk) ctx.letterSpacing = '0px';
    return w;
  }

  roundRect(x, y, w, h, r) {
    const ctx = this.ctx;
    r = Math.max(0, Math.min(r, h / 2, w / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // soft drop shadow without shadowBlur: three stacked translucent rounded rects
  shadow(x, y, w, h, r, d = 6 * this.u, a = 0.1) {
    const ctx = this.ctx;
    ctx.fillStyle = `rgba(20,8,0,${a})`;
    for (let i = 0; i < 3; i++) {
      const g = d * (0.25 + i * 0.3);
      this.roundRect(x - g * 0.5, y + d * 0.55 - g * 0.2, w + g, h + g * 0.9, r + g * 0.5);
      ctx.fill();
    }
  }

  // legacy flat panel (kept for callers that just want a tinted rounded box)
  panel(x, y, w, h, o = {}) {
    const ctx = this.ctx;
    this.roundRect(x, y, w, h, o.r ?? 18 * this.u);
    ctx.fillStyle = o.fill || 'rgba(28,20,14,0.82)';
    ctx.fill();
    if (o.border !== false) {
      ctx.lineWidth = o.lw || 2;
      ctx.strokeStyle = o.border || 'rgba(255,240,210,0.25)';
      ctx.stroke();
    }
    if (o.record) this.record({ x, y, w, h }, o.tag || 'panel', o.group);
  }

  // Dark glass capsule: HUD chips, toasts, anything floating over the board.
  glass(x, y, w, h, o = {}) {
    const ctx = this.ctx, u = this.u, r = o.r ?? h / 2;
    if (o.shadow !== false) { this.roundRect(x, y + 2.5 * u, w, h, r); ctx.fillStyle = 'rgba(10,4,0,0.28)'; ctx.fill(); }
    this.roundRect(x, y, w, h, r);
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, o.a || 'rgba(72,46,26,0.9)');
    g.addColorStop(1, o.b || 'rgba(34,20,10,0.9)');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = o.lw || 1.5 * u;
    ctx.strokeStyle = o.border || 'rgba(255,232,190,0.42)';
    ctx.stroke();
    // inner top light
    ctx.save();
    this.roundRect(x, y, w, h, r);
    ctx.clip();
    this.roundRect(x + 2 * u, y + 2 * u, w - 4 * u, h, r - 2 * u);
    ctx.lineWidth = 1.5 * u;
    ctx.strokeStyle = 'rgba(255,255,255,0.13)';
    ctx.stroke();
    ctx.restore();
    if (o.record) this.record({ x, y, w, h }, o.tag || 'panel', o.group);
  }

  // Cream card in a bevelled wooden frame, lit from the top-left, with a base lip and a soft shadow.
  // o.s: scale (default u), o.fw: frame width, o.r, o.glow: colour of an attention ring (0..1 alpha in o.glowA)
  frame(x, y, w, h, o = {}) {
    const ctx = this.ctx, s = o.s || this.u, r = o.r ?? 22 * s, fw = o.fw ?? 7 * s, lip = o.lip ?? 5 * s;
    if (o.shadow !== false) this.shadow(x, y + lip, w, h, r, 10 * s, 0.11);
    if (o.glow && o.glowA > 0.01) {
      ctx.globalAlpha *= o.glowA;
      this.roundRect(x - 3 * s, y - 3 * s, w + 6 * s, h + lip + 6 * s, r + 3 * s);
      ctx.fillStyle = o.glow;
      ctx.fill();
      ctx.globalAlpha /= o.glowA;
    }
    // outline + base lip
    this.roundRect(x, y, w, h + lip, r);
    ctx.fillStyle = o.line || C.line;
    ctx.fill();
    this.roundRect(x + 1.5 * s, y + 1.5 * s, w - 3 * s, h + lip - 3 * s, r - 1.5 * s);
    ctx.fillStyle = o.base || '#8a5226';
    ctx.fill();
    // wood frame
    this.roundRect(x + 1.5 * s, y + 1.5 * s, w - 3 * s, h - 3 * s, r - 1.5 * s);
    const g = ctx.createLinearGradient(x, y, x + w * 0.25, y + h);
    const WD = (this.skin && this.skin.wood) || [];
    g.addColorStop(0, o.wa || WD[0] || '#f0b972');
    g.addColorStop(0.5, o.wb || WD[1] || '#cf8c48');
    g.addColorStop(1, o.wc || WD[2] || '#b06f34');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 1.2 * s;
    ctx.strokeStyle = 'rgba(255,240,205,0.55)';
    this.roundRect(x + 3 * s, y + 3 * s, w - 6 * s, h - 6 * s, r - 3 * s);
    ctx.stroke();
    // cream body
    const bx = x + fw, by = y + fw, bw = w - 2 * fw, bh = h - 2 * fw, br = Math.max(2, r - fw);
    this.roundRect(bx - 1.2 * s, by - 1.2 * s, bw + 2.4 * s, bh + 2.4 * s, br + 1.2 * s);
    ctx.fillStyle = 'rgba(94,52,18,0.85)';
    ctx.fill();
    this.roundRect(bx, by, bw, bh, br);
    const b = ctx.createLinearGradient(0, by, 0, by + bh);
    b.addColorStop(0, o.ca || '#fffaea');
    b.addColorStop(1, o.cb || '#f6e2ba');
    ctx.fillStyle = b;
    ctx.fill();
    // the frame casts a soft shade on the top-left of the body
    ctx.save();
    ctx.clip();
    const sh = ctx.createLinearGradient(0, by, 0, by + 12 * s);
    sh.addColorStop(0, 'rgba(140,84,30,0.24)');
    sh.addColorStop(1, 'rgba(140,84,30,0)');
    ctx.fillStyle = sh;
    ctx.fillRect(bx, by, bw, 12 * s);
    ctx.restore();
    if (this.skin && this.skin.pack && !o.plain && w > 150 * s && h > 140 * s) themeFrame(ctx, this.skin, x, y, w, h, r, s); // the pack's border and corner ornaments
    if (o.record) this.record({ x, y, w, h }, o.tag || 'panel', o.group);
    return { x: bx, y: by, w: bw, h: bh };
  }

  // Recessed area inside a card. o.a / o.b: fill gradient (default a darker cream)
  well(x, y, w, h, o = {}) {
    const ctx = this.ctx, s = o.s || this.u, r = o.r ?? 12 * s;
    this.roundRect(x, y + 1.5 * s, w, h, r);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fill();
    this.roundRect(x, y, w, h, r);
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, o.a || '#ecd3a2');
    g.addColorStop(1, o.b || o.a || '#f0dbb0');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    ctx.clip();
    const sh = ctx.createLinearGradient(0, y, 0, y + 9 * s);
    sh.addColorStop(0, o.shade || 'rgba(96,56,16,0.3)');
    sh.addColorStop(1, 'rgba(96,56,16,0)');
    ctx.fillStyle = sh;
    ctx.fillRect(x, y, w, 9 * s);
    if (o.paint) o.paint();
    ctx.restore();
    this.roundRect(x, y, w, h, r);
    ctx.lineWidth = 1.5 * s;
    ctx.strokeStyle = o.border || 'rgba(110,66,24,0.5)';
    ctx.stroke();
  }

  // Header ribbon with folded tails, centred on cx; (y, h) is the band. o.color: base hex.
  ribbon(text, cx, y, w, h, o = {}) {
    const ctx = this.ctx, s = o.s || this.u, SK = this.skin, c = (SK && SK.ribbon && !o.keep) ? SK.ribbon : o.color || '#e8503a';
    const dark = tint(c, -0.34), line = tint(c, -0.62), x = cx - w / 2, tail = Math.min(16 * s, h * 0.5), drop = h * 0.22;
    // tails
    for (const d of [-1, 1]) {
      const ex = d < 0 ? x : x + w;
      ctx.beginPath();
      ctx.moveTo(ex + d * -8 * s, y + drop);
      ctx.lineTo(ex + d * tail, y + drop);
      ctx.lineTo(ex + d * (tail - h * 0.26), y + drop + h * 0.5);
      ctx.lineTo(ex + d * tail, y + drop + h);
      ctx.lineTo(ex + d * -8 * s, y + drop + h);
      ctx.closePath();
      ctx.fillStyle = dark;
      ctx.fill();
      ctx.lineWidth = 1.5 * s;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = line;
      ctx.stroke();
      // fold
      ctx.beginPath();
      ctx.moveTo(ex, y + h);
      ctx.lineTo(ex + d * -8 * s, y + h + drop);
      ctx.lineTo(ex + d * -8 * s, y + h - 1);
      ctx.closePath();
      ctx.fillStyle = line;
      ctx.fill();
    }
    // band
    this.roundRect(x, y + 2.5 * s, w, h, 5 * s);
    ctx.fillStyle = line;
    ctx.fill();
    this.roundRect(x, y, w, h, 5 * s);
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, tint(c, 0.28));
    g.addColorStop(0.55, c);
    g.addColorStop(1, tint(c, -0.12));
    ctx.fillStyle = g;
    ctx.fill();
    if (SK && SK.stripes && !o.keep) { // candy-cane stripes
      ctx.save(); ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,0.42)';
      for (let sx = x - h; sx < x + w + h; sx += 18 * s) { ctx.beginPath(); ctx.moveTo(sx, y + h); ctx.lineTo(sx + 7 * s, y + h); ctx.lineTo(sx + 7 * s + h * 0.7, y); ctx.lineTo(sx + h * 0.7, y); ctx.closePath(); ctx.fill(); }
      ctx.restore();
      this.roundRect(x, y, w, h, 5 * s);
    }
    ctx.lineWidth = 1.5 * s;
    ctx.strokeStyle = line;
    ctx.stroke();
    // stitch lines
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.2 * s;
    ctx.setLineDash([4 * s, 4 * s]);
    ctx.beginPath();
    ctx.moveTo(x + 6 * s, y + 4 * s); ctx.lineTo(x + w - 6 * s, y + 4 * s);
    ctx.moveTo(x + 6 * s, y + h - 4 * s); ctx.lineTo(x + w - 6 * s, y + h - 4 * s);
    ctx.stroke();
    ctx.setLineDash([]);
    if (text) this.text(text, cx, y + h / 2, { size: o.size || h * 0.6, align: 'center', maxW: w - 20 * s, color: '#fff', stroke: line, strokeW: Math.max(2.5, (o.size || h * 0.6) * 0.15), shadow: line, wave: o.wave !== false, tag: o.tag, group: o.group, noRecord: o.noRecord });
  }

  // ---- the one page header (0.8.14 alignment pass): every full page (shop, Settings, Extras, Practice) lays its header
  // out through these two, with the level card's metrics, so the pages cannot drift apart again.
  // pageBox(maxW, A): the page's content column and its header line. s: the page scale; pad: the side margin; x, w: the
  // column (centred in the safe rect, never wider than maxW); y, h: the header line; bottom: where the header ends.
  pageBox(maxW = Infinity, A = this.A) {
    const u = this.u, s = u * Math.max(0.82, Math.min(1, A.w / (390 * u))), pad = 16 * u;
    const w = Math.min(A.w - 2 * pad, maxW), h = 52 * s, y = A.y + 4 * s; // 52: the header buttons keep the size they had before the pass (the owner's rule: nothing shrinks)
    return { s, pad, x: A.x + A.w / 2 - w / 2, w, y, h, bottom: y + h, cy: y + h / 2 };
  }
  // pageHeader(P, o): back at the column's left edge, the title's ribbon centred on the column (= the screen), the
  // right slot (coins, stars, Done) at its right edge; all on one centre line, all P.h tall.
  // o.back: the back button's id; o.left2: { id, icon } a second button beside it (the shop's home), kept only while the
  // title still has its room; o.right: { w, draw(x, y, w, h) }; o.title, o.color, o.tag: the ribbon.
  pageHeader(P, o = {}) {
    const { s, x, y, w, h } = P, g = 8 * s, tail = 16 * s;
    const rightW = o.right ? o.right.w : 0;
    const TS = o.size || 25 * s; // o.size: a page whose type runs smaller keeps its title in its own top size (the shop: lint819 FONTS)
    const tw0 = o.title ? this.measure(o.title, TS) : 0, need = tw0 + 48 * s, want = Math.max(150 * s, need);
    const room = (leftW) => w - 2 * (Math.max(leftW, rightW) + g + tail); // centred on the column
    const span = (leftW) => w - leftW - rightW - 2 * (g + tail); // between the left buttons and the right slot
    // the second left button stays while it costs the title nothing (the right slot is as wide anyway and the title is
    // whole) or the title keeps its full width
    const two = !!o.left2 && (room(2 * h + g) >= want || (2 * h + g <= Math.max(h, rightW) + 0.5 && room(2 * h + g) >= need));
    const leftW = two ? 2 * h + g : h;
    this.button(o.back || 'back', '', x, y, h, h, { kind: 'hud', icon: ICON.left, iconS: 1.3, round: h / 2 });
    if (two) this.button(o.left2.id, '', x + h + g, y, h, h, { kind: 'hud', icon: o.left2.icon, iconS: 1.25, round: h / 2 });
    if (o.right) o.right.draw(x + w - rightW, y, rightW, h);
    if (o.title == null) return { two, ribL: x + w / 2, ribR: x + w / 2 }; // (no title for a moment: the Lucky Spin's bag chip stands there while a prize lands in it)
    // 0.8.16 (a five-digit purse cut the shop's title to "Sh..."): the title is always whole. Centred on the column
    // while it fits there; else it takes the room between the buttons and the right slot (off centre); and if even
    // that is short its letters shrink to fit. Never an ellipsis.
    let rw = Math.min(want, room(leftW)), cx = x + w / 2;
    if (rw < need) {
      const L = x + leftW + g + tail, R = x + w - rightW - g - tail;
      rw = Math.max(60 * s, Math.min(want, span(leftW)));
      cx = Math.max(L + rw / 2, Math.min(x + w / 2, R - rw / 2));
    }
    const size = Math.min(TS, TS * Math.max(0.3, (rw - 24 * s) / tw0));
    this.ribbon(o.title, cx, y + 2 * s, rw, h - 6 * s, { s, color: o.color, size, tag: o.tag });
    return { two, ribL: cx - rw / 2 - tail, ribR: cx + rw / 2 + tail };
  }

  // 0 (rest) .. 1 (held down), a springy follow of the pressed state; one step per frame per id
  pressAmt(id, down) {
    let S = this.spring[id];
    if (!S) { if (!down) return 0; S = this.spring[id] = { v: 0, vel: 0, fr: this.fr - 1 }; }
    if (this.calm) { S.v = down ? 1 : 0; S.vel = 0; S.fr = this.fr; }
    for (let n = Math.min(4, this.fr - S.fr); n > 0; n--) { S.vel = (S.vel + ((down ? 1 : 0) - S.v) * 0.42) * 0.62; S.v += S.vel; }
    S.fr = this.fr;
    if (!down && Math.abs(S.v) < 0.004 && Math.abs(S.vel) < 0.004) { delete this.spring[id]; return 0; }
    return S.v;
  }

  // Chunky game button: outline, base lip, lit face, gloss; squashes when pressed. icon: optional draw(ctx, cx, cy, s).
  // o.kind: primary | secondary | gold | ad | orange | red | tertiary | hud | off;  o.face: a custom palette (faceOf)
  // o.shimmer: a light sweeps the face now and then (primary CTAs);  o.round: radius;  o.ad: ad badge before the label
  // o.padR: room kept free at the right end of the face (art the caller puts there, the win card's FREE sticker): the label centres in the rest
  // Returns the rect; .dy = how far the face is pushed down this frame (for art drawn on top of it).
  button(id, label, x, y, w, h, o = {}) {
    const ctx = this.ctx;
    const u = this.u;
    const pressed = this.pressedId === id;
    const SK = this.skin;
    if (SK && SK.pack && (o.icon === ICON.pause || o.icon === ICON.grid)) { CURSK = SK; o = { ...o, icon: o.icon === ICON.pause ? THEMED.pause : THEMED.grid }; }
    let K = o.face || (SK && SK.kinds && SK.kinds[o.kind]) || KIND[o.kind] || KIND[LEGACY[o.color]] || (o.color ? faceOf(o.color) : KIND.gold);
    if (o.disabled && !o.keepFace) K = KIND.off;
    const lip = Math.min(6 * u, h * 0.13) * (o.disabled ? 0.55 : 1);
    const p = this.pressAmt(id, pressed);
    const dy = lip * 0.75 * Math.max(0, Math.min(1.2, p));
    const rad = o.round ?? Math.min(15 * u, h * 0.34);
    const fh = h - lip;
    ctx.save();
    if (p && !this.calm) { // squash about the base
      const cx = x + w / 2, by = y + h;
      ctx.translate(cx, by);
      ctx.scale(1 + 0.035 * p, 1 - 0.045 * p);
      ctx.translate(-cx, -by);
    }
    if (o.disabled) ctx.globalAlpha *= o.dim ?? (o.keepFace ? 1 : 0.82);
    const adOff = !!o.ad && AD_OFF && !o.disabled; // 0.8.17: no video can be shown now: the same button, dimmed, its badge a no-signal mark
    if (adOff) { ctx.globalAlpha *= 0.62; o = { ...o, shimmer: false }; }
    if (!o.ghost) {
    // contact shadow
    if (!o.flat) { this.roundRect(x - 0.5 * u, y + lip + 2.5 * u, w + u, fh, rad); ctx.fillStyle = 'rgba(16,6,0,0.22)'; ctx.fill(); }
    // base lip
    this.roundRect(x, y + lip, w, fh, rad);
    ctx.fillStyle = K.lip;
    ctx.fill();
    ctx.lineWidth = 2 * u;
    ctx.strokeStyle = K.line;
    ctx.stroke();
    // face
    this.roundRect(x, y + dy, w, fh, rad);
    const g = ctx.createLinearGradient(0, y + dy, 0, y + dy + fh);
    g.addColorStop(0, K.a);
    g.addColorStop(1, K.b);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.stroke();
    // gloss: a lighter top plane and a rim light
    ctx.save();
    ctx.clip();
    ctx.fillStyle = K === KIND.hud ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.2)';
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + dy, w * 0.62, fh * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();
    this.roundRect(x + 2.5 * u, y + dy + 2.5 * u, w - 5 * u, fh, Math.max(1, rad - 2.5 * u));
    ctx.lineWidth = 1.6 * u;
    ctx.strokeStyle = K.rim || 'rgba(255,255,255,0.5)';
    ctx.stroke();
    if (o.shimmer && !o.disabled && !this.calm) {
      const ph = ((this.fr + (o.shimmerOff || 0)) % 190) / 46;
      if (ph < 1) {
        const sx = x - h + (w + 2 * h) * ph;
        ctx.fillStyle = 'rgba(255,255,255,0.38)';
        ctx.beginPath();
        ctx.moveTo(sx, y + dy + fh); ctx.lineTo(sx + h * 0.55, y + dy); ctx.lineTo(sx + h * 0.95, y + dy); ctx.lineTo(sx + h * 0.4, y + dy + fh);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
    if (SK && SK.deco && !o.disabled && !o.face && o.kind !== 'hud' && o.kind !== 'off' && h > 26 * u) this.deco(SK.deco, x, y + dy, w, fh, rad);
    if (SK && SK.pack && !o.disabled && !o.face && o.kind !== 'hud' && o.kind !== 'off' && h > 26 * u) themeButton(ctx, SK, x, y + dy, w, fh, rad, u, o.kind === 'primary'); // the pack's material
    }
    const cy = y + dy + fh / 2;
    const size = o.size || Math.min(22 * u, h * 0.42);
    const iconS = (o.iconS || 1.05) * size;
    const adW = o.ad ? Math.min(34 * u, size * 2) : 0;
    let lw = label ? this.measure(label, size, { stroke: 1 }) : 0;
    const padR = o.padR || 0, maxLabel = w - 20 * u - padR - (o.icon ? iconS + 8 * u : 0) - adW;
    if (lw > maxLabel) lw = maxLabel;
    const total = lw + (o.icon ? iconS + (label ? 8 * u : 0) : 0) + adW;
    let cx0 = x + (w - padR) / 2 - total / 2;
    if (o.ad) {
      drawAdBadge(ctx, cx0, cy, adW - 6 * u, (adW - 6 * u) * 0.72);
      cx0 += adW;
    }
    if (o.icon) {
      if (o.icon.glyph) { INK = K.line; ctx.globalAlpha *= 0.55; o.icon(ctx, cx0 + iconS / 2, cy + iconS * 0.07, iconS); ctx.globalAlpha /= 0.55; INK = K.ink; }
      o.icon(ctx, cx0 + iconS / 2, cy, iconS);
      INK = '#fff';
      cx0 += iconS + 8 * u;
    }
    if (label) {
      const dark = K.ink !== '#fff';
      this.text(label, cx0, cy, { size, maxW: maxLabel, color: o.textColor || K.ink, stroke: dark || o.ghost ? null : K.line, strokeW: Math.max(2 * u, size * 0.15), shadow: o.ghost || (!dark && size < 17 * u) ? null : dark ? 'rgba(255,255,255,0.7)' : K.line, shadowD: dark ? size * 0.05 : size * 0.07, group: 'btn:' + id, noRecord: true });
    }
    ctx.restore();
    const r = this.xfr(o.hit || { x, y, w, h }); // o.hit: a larger tap/record rect than the drawn face (segmented rows)
    const xf0 = this.xf; this.xf = null; // (r is on the screen already)
    if (!(r.w > 0)) { this.xf = xf0; return { x, y, w, h, dy, cy }; } // (panned off the side: nothing to record or tap)
    this.record(r, 'btn:' + id, 'btn:' + id, (typeof __DEV__ !== 'undefined' && __DEV__) ? { ui: 1, kind: 'btn', set: o.group, ghost: !!o.ghost } : null); // o.group (lint819): the row / column it lines up with
    this.xf = xf0;
    if (!o.disabled) this.buttons.push({ id, ...r, cap: !o.ghost && !o.flat && o.kind !== 'hud' && o.kind !== 'off' && w > h * 2.2 && fh > 28 * u ? (xf0 ? { x: x * xf0.s + xf0.dx, y: (y + dy) * xf0.s + xf0.dy, w: w * xf0.s, rad: rad * xf0.s } : { x, y: y + dy, w, rad }) : null }); // cap: the drawn top edge of a wide face (2026-12-09: where Christmas snow may settle)
    return { x, y, w, h, dy, cy };
  }

  // the skin's button decoration: two twinkles on the corners (snow settles by itself: menufx.js)
  deco(kind, x, y, w, h, rad) {
    const ctx = this.ctx, u = this.u;
    ctx.save();
    if (kind === 'snow') {
      // 2026-12-09 (mykee: "white solid arcs on the menu bars and options"): no still mound on every button any more;
      // the snow outfits fall snow over the menus, and it settles on the buttons a flake at a time (menufx.js snowCaps)
    } else if (kind === 'sparkle') {
      const tw = this.calm ? 1 : 0.6 + 0.4 * Math.sin(this.fr * 0.08 + x * 0.05);
      for (const [px, py, k] of [[x + 9 * u, y + 7 * u, 1], [x + w - 10 * u, y + h - 9 * u, 0.75]]) {
        const r = 5 * u * k * tw;
        ctx.beginPath();
        ctx.moveTo(px, py - r); ctx.quadraticCurveTo(px, py, px + r, py); ctx.quadraticCurveTo(px, py, px, py + r); ctx.quadraticCurveTo(px, py, px - r, py); ctx.quadraticCurveTo(px, py, px, py - r);
        ctx.fillStyle = 'rgba(255,255,240,0.95)';
        ctx.fill();
      }
    }
    ctx.restore();
  }

  hit(px, py) {
    for (let i = this.buttons.length - 1; i >= 0; i--) {
      const b = this.buttons[i];
      if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) return b.id;
    }
    return null;
  }

  // Pairs of recorded rects (different groups) that overlap by more than 1px.
  overlaps() {
    const out = [];
    const R = this.rects;
    for (let i = 0; i < R.length; i++)
      for (let j = i + 1; j < R.length; j++) {
        const a = R[i], b = R[j];
        if (a.group === b.group || a.container === b.group || b.container === a.group) continue;
        if (a.tag.startsWith('panel') || b.tag.startsWith('panel')) continue;
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (ox > 1 && oy > 1) out.push([a.tag, b.tag]);
      }
    // offscreen check: nothing recorded (text, buttons, chips) may leave the safe rect (under a camera cutout or a gesture bar)
    const A = this.A || { x: 0, y: 0, x1: this.w, y1: this.h };
    for (const a of R) if (a.x < A.x - 1 || a.y < A.y - 1 || a.x + a.w > A.x1 + 1 || a.y + a.h > A.y1 + 1) out.push([a.tag, 'OFFSCREEN']);
    return out;
  }

  // pop-in for a panel: 0.86 -> overshoot -> 1 over ~0.3 s of screen time (1 when reduced motion is on)
  pop(t, dur = 0.3) { return this.calm || t >= dur ? 1 : 0.86 + 0.14 * backOut(t / dur); }
}

// frame818: is this fill colour dark (ink that needs a light rim on a sky)? '#rgb', '#rrggbb' or 'rgb(a)(...)'
const INK_CACHE = new Map();
function darkInk(c) {
  if (!c || typeof c !== 'string') return false;
  let v = INK_CACHE.get(c);
  if (v === undefined) {
    let r = 255, g = 255, b = 255;
    const m = c.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i), n = c.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
    if (m) { const h = m[1].length === 3 ? m[1].replace(/./g, (q) => q + q) : m[1]; r = parseInt(h.slice(0, 2), 16); g = parseInt(h.slice(2, 4), 16); b = parseInt(h.slice(4, 6), 16); }
    else if (n) { r = +n[1]; g = +n[2]; b = +n[3]; }
    v = 0.299 * r + 0.587 * g + 0.114 * b < 150;
    if (INK_CACHE.size < 256) INK_CACHE.set(c, v);
  }
  return v;
}

// 0.8.17: while no video can be shown (offline, no ad loaded, the iPhone shell without ads) main.js says so once a frame
// and every film badge turns into a no-signal mark (the buttons that carry one dim too); a tap says how to get it
let AD_OFF = false;
export function setAdOff(v) { AD_OFF = !!v; }
export const adOff = () => AD_OFF;
// the no-signal mark: the badge's tile in grey, the wifi fan crossed out (same size and place as the film badge)
export function drawNoSignal(ctx, x, cy, w, h) {
  ctx.save();
  const y = cy - h / 2, r = h * 0.28;
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  ctx.fillStyle = '#ece8f2'; ctx.fill();
  const fx = x + w / 2, fy = y + h * 0.8, R = h * 0.62;
  ctx.strokeStyle = '#7d7590'; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1, h * 0.11);
  for (const k of [1, 0.66]) { ctx.beginPath(); ctx.arc(fx, fy, R * k, -Math.PI * 0.78, -Math.PI * 0.22); ctx.stroke(); }
  ctx.fillStyle = '#7d7590'; ctx.beginPath(); ctx.arc(fx, fy - h * 0.04, h * 0.09, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#e8402e'; ctx.lineWidth = Math.max(1.2, h * 0.12);
  ctx.beginPath(); ctx.moveTo(x + w * 0.24, y + h * 0.18); ctx.lineTo(x + w * 0.76, y + h * 0.84); ctx.stroke();
  ctx.restore();
}

// "Watch a video" badge: a white film tile with a red play triangle. Every rewarded-ad button carries it.
export function drawAdBadge(ctx, x, cy, w, h) {
  if (AD_OFF) { drawNoSignal(ctx, x, cy, w, h); return; }
  ctx.save();
  const y = cy - h / 2, r = h * 0.28;
  const rr = (dx, dy) => {
    ctx.beginPath();
    ctx.moveTo(x + r + dx, y + dy);
    ctx.arcTo(x + w + dx, y + dy, x + w + dx, y + h + dy, r);
    ctx.arcTo(x + w + dx, y + h + dy, x + dx, y + h + dy, r);
    ctx.arcTo(x + dx, y + h + dy, x + dx, y + dy, r);
    ctx.arcTo(x + dx, y + dy, x + w + dx, y + dy, r);
    ctx.closePath();
  };
  rr(0, h * 0.1);
  ctx.fillStyle = 'rgba(30,10,60,0.45)';
  ctx.fill();
  rr(0, 0);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.fillStyle = '#e8402e';
  ctx.strokeStyle = '#e8402e';
  ctx.lineJoin = 'round';
  ctx.lineWidth = h * 0.1;
  ctx.beginPath();
  ctx.moveTo(x + w * 0.4, y + h * 0.28);
  ctx.lineTo(x + w * 0.68, y + h * 0.5);
  ctx.lineTo(x + w * 0.4, y + h * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// ---- icons (drawn centered at cx, cy with size s). One style: solid rounded glyphs in the button's ink;
// the button draws each twice (a darker drop edge, then the ink) so they sit on the face like the labels do.
const G_ = (f) => { f.glyph = true; return f; };
const tri = (ctx, x0, y0, x1, y1, x2, y2, s) => {
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.closePath();
  ctx.fillStyle = INK; ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.lineWidth = s * 0.09; ctx.fill(); ctx.stroke();
};
const bar = (ctx, x, y, w, h) => {
  const r = Math.min(w, h) / 2;
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  ctx.fillStyle = INK; ctx.fill();
};
let CURSK = null; // the skin whose pack shapes the themed pause/grid icons (set by button())
export const ICON = {
  pause: G_((ctx, cx, cy, s) => { bar(ctx, cx - s * 0.27, cy - s * 0.3, s * 0.2, s * 0.6); bar(ctx, cx + s * 0.07, cy - s * 0.3, s * 0.2, s * 0.6); }),
  play: G_((ctx, cx, cy, s) => tri(ctx, cx - s * 0.2, cy - s * 0.28, cx + s * 0.3, cy, cx - s * 0.2, cy + s * 0.28, s)),
  retry: G_((ctx, cx, cy, s) => {
    ctx.strokeStyle = INK; ctx.lineWidth = s * 0.15; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(cx, cy, s * 0.29, -0.35, Math.PI * 1.45); ctx.stroke();
    const ax = cx + s * 0.29 * Math.cos(-0.35), ay = cy + s * 0.29 * Math.sin(-0.35);
    tri(ctx, ax + s * 0.17, ay - s * 0.01, ax - s * 0.07, ay - s * 0.21, ax - s * 0.09, ay + s * 0.08, s * 0.6);
  }),
  grid: G_((ctx, cx, cy, s) => {
    const c = s * 0.25, g = s * 0.08;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const x = cx - c - g / 2 + i * (c + g), y = cy - c - g / 2 + j * (c + g); ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, c, c, c * 0.28) : ctx.rect(x, y, c, c); ctx.fillStyle = INK; ctx.fill(); }
  }),
  next: G_((ctx, cx, cy, s) => { for (const o of [-0.17, 0.13]) tri(ctx, cx + (o - 0.1) * s, cy - s * 0.24, cx + (o + 0.15) * s, cy, cx + (o - 0.1) * s, cy + s * 0.24, s); }),
  rewind: G_((ctx, cx, cy, s) => { for (const o of [0.17, -0.13]) tri(ctx, cx + (o + 0.1) * s, cy - s * 0.24, cx + (o - 0.15) * s, cy, cx + (o + 0.1) * s, cy + s * 0.24, s); }),
  // a single chevron: back / world arrows
  left: G_((ctx, cx, cy, s) => { ctx.strokeStyle = INK; ctx.lineWidth = s * 0.19; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(cx + s * 0.12, cy - s * 0.27); ctx.lineTo(cx - s * 0.16, cy); ctx.lineTo(cx + s * 0.12, cy + s * 0.27); ctx.stroke(); }),
  right: G_((ctx, cx, cy, s) => { ctx.strokeStyle = INK; ctx.lineWidth = s * 0.19; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(cx - s * 0.12, cy - s * 0.27); ctx.lineTo(cx + s * 0.16, cy); ctx.lineTo(cx - s * 0.12, cy + s * 0.27); ctx.stroke(); }),
  // magnifier with + or -
  zoom(plus) {
    return G_((ctx, cx, cy, s) => {
      ctx.strokeStyle = INK; ctx.lineCap = 'round'; ctx.lineWidth = s * 0.11;
      ctx.beginPath(); ctx.arc(cx - s * 0.06, cy - s * 0.06, s * 0.27, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = s * 0.15;
      ctx.beginPath(); ctx.moveTo(cx + s * 0.16, cy + s * 0.16); ctx.lineTo(cx + s * 0.34, cy + s * 0.34); ctx.stroke();
      ctx.lineWidth = s * 0.09;
      ctx.beginPath(); ctx.moveTo(cx - s * 0.19, cy - s * 0.06); ctx.lineTo(cx + s * 0.07, cy - s * 0.06);
      if (plus) { ctx.moveTo(cx - s * 0.06, cy - s * 0.19); ctx.lineTo(cx - s * 0.06, cy + s * 0.07); }
      ctx.stroke();
    });
  },
  // a day calendar (the daily vault)
  day: G_((ctx, cx, cy, s) => {
    ctx.strokeStyle = INK; ctx.fillStyle = INK; ctx.lineJoin = 'round'; ctx.lineWidth = s * 0.1;
    ctx.beginPath(); ctx.rect(cx - s * 0.27, cy - s * 0.2, s * 0.54, s * 0.48); ctx.stroke();
    ctx.fillRect(cx - s * 0.27, cy - s * 0.2, s * 0.54, s * 0.16);
    bar(ctx, cx - s * 0.19, cy - s * 0.36, s * 0.1, s * 0.2); bar(ctx, cx + s * 0.09, cy - s * 0.36, s * 0.1, s * 0.2);
    ctx.fillRect(cx - s * 0.07, cy + s * 0.04, s * 0.14, s * 0.13);
  }),
  // a little house (Home: back to the title from the shop or the pause card)
  home: G_((ctx, cx, cy, s) => {
    ctx.fillStyle = INK; ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.lineWidth = s * 0.08;
    ctx.beginPath(); ctx.moveTo(cx - s * 0.34, cy - s * 0.02); ctx.lineTo(cx, cy - s * 0.33); ctx.lineTo(cx + s * 0.34, cy - s * 0.02); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.rect(cx - s * 0.24, cy - s * 0.06, s * 0.48, s * 0.36); ctx.rect(cx - s * 0.07, cy + s * 0.09, s * 0.14, s * 0.21); ctx.fill('evenodd'); // the door is a hole
  }),
  plus: G_((ctx, cx, cy, s) => { bar(ctx, cx - s * 0.3, cy - s * 0.08, s * 0.6, s * 0.16); bar(ctx, cx - s * 0.08, cy - s * 0.3, s * 0.16, s * 0.6); }),
  pencil: G_((ctx, cx, cy, s) => { // 2026-12-09: rename (the co-op names)
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-Math.PI / 4); ctx.fillStyle = INK;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-s * 0.3, -s * 0.11, s * 0.5, s * 0.22, s * 0.04) : ctx.rect(-s * 0.3, -s * 0.11, s * 0.5, s * 0.22); ctx.fill();
    ctx.beginPath(); ctx.moveTo(s * 0.24, -s * 0.11); ctx.lineTo(s * 0.4, 0); ctx.lineTo(s * 0.24, s * 0.11); ctx.closePath(); ctx.fill();
    ctx.restore();
  }),
  check: G_((ctx, cx, cy, s) => { ctx.strokeStyle = INK; ctx.lineWidth = s * 0.17; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(cx - s * 0.26, cy + s * 0.02); ctx.lineTo(cx - s * 0.07, cy + s * 0.2); ctx.lineTo(cx + s * 0.28, cy - s * 0.2); ctx.stroke(); }),
  sound(on) {
    return G_((ctx, cx, cy, s) => {
      ctx.fillStyle = INK; ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.lineWidth = s * 0.06;
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.32, cy - s * 0.11); ctx.lineTo(cx - s * 0.16, cy - s * 0.11); ctx.lineTo(cx + s * 0.04, cy - s * 0.28);
      ctx.lineTo(cx + s * 0.04, cy + s * 0.28); ctx.lineTo(cx - s * 0.16, cy + s * 0.11); ctx.lineTo(cx - s * 0.32, cy + s * 0.11);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.lineWidth = s * 0.09; ctx.lineCap = 'round';
      if (on) {
        ctx.beginPath(); ctx.arc(cx + s * 0.06, cy, s * 0.17, -0.9, 0.9); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx + s * 0.06, cy, s * 0.31, -0.9, 0.9); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.moveTo(cx + s * 0.16, cy - s * 0.13); ctx.lineTo(cx + s * 0.4, cy + s * 0.13); ctx.moveTo(cx + s * 0.4, cy - s * 0.13); ctx.lineTo(cx + s * 0.16, cy + s * 0.13); ctx.stroke();
      }
    });
  },
  note(on) {
    return G_((ctx, cx, cy, s) => {
      ctx.fillStyle = INK; ctx.strokeStyle = INK; ctx.lineWidth = s * 0.09; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.ellipse(cx - s * 0.13, cy + s * 0.2, s * 0.12, s * 0.09, -0.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(cx - s * 0.03, cy + s * 0.18); ctx.lineTo(cx - s * 0.03, cy - s * 0.28); ctx.lineTo(cx + s * 0.24, cy - s * 0.18); ctx.stroke();
      if (!on) { ctx.beginPath(); ctx.moveTo(cx - s * 0.3, cy - s * 0.3); ctx.lineTo(cx + s * 0.32, cy + s * 0.32); ctx.stroke(); }
    });
  },
};
// pack shapes for the pause bars and the levels grid (ui/theme.js SH): baubles, mugs, gems, leaves, bubbles
const THEMED = {
  pause: G_((ctx, cx, cy, s) => { const f = themeShape(CURSK, 'bar'); if (!f) return ICON.pause(ctx, cx, cy, s); ctx.fillStyle = INK; f(ctx, cx - s * 0.27, cy - s * 0.3, s * 0.2, s * 0.6); f(ctx, cx + s * 0.07, cy - s * 0.3, s * 0.2, s * 0.6); }),
  grid: G_((ctx, cx, cy, s) => { const f = themeShape(CURSK, 'cell'); if (!f) return ICON.grid(ctx, cx, cy, s); ctx.fillStyle = INK; ctx.strokeStyle = INK; const r = s * 0.15, d = s * 0.22; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) f(ctx, cx + a * d, cy + b * d, r); }),
};

// A padlock with form: steel shackle, gold body, keyhole. s = half width of the body.
export function drawLock(ctx, cx, cy, s, o = {}) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const line = o.line || '#3a2410';
  // shackle
  for (const [lw, col] of [[s * 0.62, line], [s * 0.34, o.steel || '#dfe6ee']]) {
    ctx.lineWidth = lw; ctx.strokeStyle = col;
    ctx.beginPath(); ctx.moveTo(-s * 0.55, -s * 0.1); ctx.lineTo(-s * 0.55, -s * 0.55); ctx.arc(0, -s * 0.55, s * 0.55, Math.PI, 0); ctx.lineTo(s * 0.55, -s * 0.1); ctx.stroke();
  }
  // body
  const rr = (x, y, w, h, r) => { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); };
  rr(-s, -s * 0.2, s * 2, s * 1.5, s * 0.34);
  const g = ctx.createLinearGradient(0, -s * 0.2, 0, s * 1.3);
  g.addColorStop(0, o.a || '#ffe07a'); g.addColorStop(1, o.b || '#e8950f');
  ctx.fillStyle = g; ctx.fill();
  ctx.lineWidth = s * 0.16; ctx.strokeStyle = line; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = s * 0.12;
  ctx.beginPath(); ctx.moveTo(-s * 0.62, -s * 0.0); ctx.lineTo(s * 0.3, -s * 0.0); ctx.stroke();
  ctx.fillStyle = line;
  ctx.beginPath(); ctx.arc(0, s * 0.42, s * 0.22, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-s * 0.1, s * 0.5); ctx.lineTo(s * 0.1, s * 0.5); ctx.lineTo(s * 0.16, s * 0.98); ctx.lineTo(-s * 0.16, s * 0.98); ctx.closePath(); ctx.fill();
  ctx.restore();
}

// A star with form: gold face lit from the top-left, darker lower facets, dark outline, a glint.
// Unfilled: a carved socket.
function starPath(ctx, r, k = 0.47) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * k : r;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
}
export function drawStar(ctx, cx, cy, r, filled, t = 1, light = false) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(t, t);
  ctx.lineJoin = 'round';
  if (!filled) {
    starPath(ctx, r);
    ctx.lineWidth = r * 0.3;
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.translate(0, r * 0.07); ctx.stroke(); ctx.translate(0, -r * 0.07);
    ctx.strokeStyle = light ? 'rgba(110,66,24,0.6)' : 'rgba(58,30,8,0.62)';
    ctx.stroke();
    ctx.fillStyle = light ? '#d2b07c' : '#6f4a26';
    ctx.fill();
    ctx.fillStyle = light ? 'rgba(110,66,24,0.22)' : 'rgba(30,12,0,0.3)';
    starPath(ctx, r * 0.6);
    ctx.fill();
    ctx.restore();
    return;
  }
  // outline (fat, rounds the points) and a drop edge
  starPath(ctx, r);
  ctx.lineWidth = r * 0.36;
  ctx.strokeStyle = '#7a3f04';
  ctx.translate(0, r * 0.1); ctx.stroke(); ctx.translate(0, -r * 0.1);
  ctx.stroke();
  const g = ctx.createLinearGradient(-r * 0.4, -r, r * 0.4, r);
  g.addColorStop(0, '#fff3a0');
  g.addColorStop(0.45, '#ffd034');
  g.addColorStop(1, '#f59a12');
  ctx.fillStyle = g;
  ctx.strokeStyle = '#ffcf3a';
  ctx.lineWidth = r * 0.1;
  ctx.fill();
  ctx.stroke();
  // lower-right facets a step darker
  ctx.save();
  starPath(ctx, r);
  ctx.clip();
  ctx.fillStyle = 'rgba(214,110,0,0.38)';
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5, b = a + Math.PI / 5;
    ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * r * 1.1, Math.sin(a) * r * 1.1); ctx.lineTo(Math.cos(b) * r * 0.6, Math.sin(b) * r * 0.6); ctx.closePath();
  }
  ctx.fill();
  ctx.restore();
  // glint
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.28, -r * 0.3, r * 0.16, r * 0.08, -0.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Small egg icon for HUD trays. state: 'alive' | 'saved' | 'broken' | 'empty'
export function drawEggIcon(ctx, cx, cy, s, state, cracks = 0) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const h = s, w = s * 0.78;
  const path = () => {
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const t = (i / 24) * Math.PI * 2;
      const sy = Math.sin(t);
      const x = (w / 2) * Math.cos(t) * (1 + 0.13 * sy);
      const y = (h / 2) * sy;
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.closePath();
  };
  path();
  if (state === 'slot') { // an egg-shaped hole on a cream card
    ctx.fillStyle = 'rgba(96,56,16,0.32)';
    ctx.fill();
    ctx.setLineDash([s * 0.14, s * 0.14]);
    ctx.strokeStyle = 'rgba(96,56,16,0.75)';
    ctx.lineWidth = Math.max(1.5, s * 0.07);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (state === 'empty') {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fill();
    ctx.setLineDash([s * 0.14, s * 0.14]);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = Math.max(1.5, s * 0.07);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (state === 'broken') {
    ctx.fillStyle = 'rgba(60,20,12,0.55)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,140,120,0.55)';
    ctx.lineWidth = Math.max(1.5, s * 0.07);
    ctx.stroke();
    ctx.strokeStyle = '#ff7a66';
    ctx.lineWidth = Math.max(2, s * 0.13);
    ctx.beginPath();
    ctx.moveTo(-w * 0.22, -h * 0.2); ctx.lineTo(w * 0.22, h * 0.2);
    ctx.moveTo(w * 0.22, -h * 0.2); ctx.lineTo(-w * 0.22, h * 0.2);
    ctx.stroke();
  } else {
    const saved = state === 'saved';
    const g = ctx.createRadialGradient(-w * 0.16, -h * 0.2, s * 0.04, 0, 0, h * 0.62);
    g.addColorStop(0, '#fffdf2');
    g.addColorStop(0.55, saved ? '#fff1cc' : '#fff4dc');
    g.addColorStop(1, saved ? '#eac586' : '#e3c796');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#5a3414';
    ctx.lineWidth = Math.max(1.5, s * 0.085);
    ctx.stroke();
    if (cracks > 0) {
      ctx.strokeStyle = '#6b4a20';
      ctx.lineWidth = Math.max(1.2, s * 0.06);
      ctx.beginPath();
      ctx.moveTo(-w * 0.3, h * 0.05);
      ctx.lineTo(-w * 0.05, -h * 0.05);
      ctx.lineTo(w * 0.1, h * 0.1);
      ctx.stroke();
    }
    if (saved) {
      // a green tick badge at the bottom right
      const br = s * 0.27, bx = w * 0.3, by = h * 0.26;
      ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fillStyle = '#3fb62e'; ctx.fill();
      ctx.lineWidth = Math.max(1.2, s * 0.06); ctx.strokeStyle = '#134f0f'; ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1.5, s * 0.085);
      ctx.beginPath(); ctx.moveTo(bx - br * 0.45, by); ctx.lineTo(bx - br * 0.1, by + br * 0.35); ctx.lineTo(bx + br * 0.5, by - br * 0.35); ctx.stroke();
    }
  }
  ctx.restore();
}
