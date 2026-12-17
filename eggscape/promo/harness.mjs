// Runs the Eggscape dev build (dist/dev/index.html) without a browser: jsdom for the page, @napi-rs/canvas (Skia)
// for Canvas 2D, node-web-audio-api for the game's own WebAudio engine, and a virtual clock so every frame is
// exactly 1/FPS s. Frames go to ffmpeg as raw RGBA, audio is rendered offline in step with the frames.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { JSDOM, VirtualConsole } from 'jsdom';
import * as NC from '@napi-rs/canvas';
import * as WA from 'node-web-audio-api';

import { EGG } from './paths.mjs';
NC.GlobalFonts.registerFromPath(path.join(EGG, 'assets/fonts/fredoka-600-latin.woff2'), 'Fredoka');

const P = Object.getPrototypeOf(NC.createCanvas(1, 1).getContext('2d'));
{ // unwrap <canvas> elements / loaded images handed to Skia
  const un = (x) => (x && x.__nc) || (x && x.__li) || x;
  const di = P.drawImage; P.drawImage = function (img, ...r) { return di.call(this, un(img), ...r); };
  const cp = P.createPattern; P.createPattern = function (img, rep) { return cp.call(this, un(img), rep); };
}

export async function boot(opts = {}) {
  const CSSW = opts.w || 360, CSSH = opts.h || 640, DPR = opts.dpr || 3, FPS = opts.fps || 60;
  const SR = 48000, AUDIO_SEC = opts.audioSec || 0; // 0 = no audio
  const html = fs.readFileSync(path.join(EGG, 'dist/dev/index.html'), 'utf8');
  const vc = new VirtualConsole();
  const logs = [];
  vc.on('jsdomError', (e) => { logs.push('jsdomError ' + (e.detail && e.detail.stack || e.stack || e.message)); if (opts.verbose) console.error('[jsdomError]', e.detail && e.detail.stack || e.message); });
  vc.on('error', (...a) => { logs.push('error ' + a.join(' ')); if (opts.verbose) console.error('[page error]', ...a); });
  vc.on('warn', (...a) => { if (opts.verbose) console.error('[page warn]', ...a); });
  vc.on('log', (...a) => { if (opts.verbose) console.error('[page log]', ...a); });

  // ---- virtual clock
  const clock = { t: 0, base: Date.UTC(2026, 11, 17, 10, 0, 0), timers: new Map(), id: 1, raf: [] };
  let actx = null, realResume = null, startRendering = null, rendered = null, made = false; const susp = [];

  const dom = new JSDOM(html, {
    url: 'http://localhost/' + (opts.query || '?shop=app&rec=0'),
    runScripts: 'dangerously', pretendToBeVisual: false, virtualConsole: vc,
    beforeParse(window) {
      const W = window;
      W.__fake = true;
      // the page gets the main realm's typed arrays: the audio library only accepts its own realm's Float32Array
      for (const k of ['Float32Array', 'Float64Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array', 'Uint32Array', 'ArrayBuffer']) W[k] = globalThis[k];
      // sizes
      Object.defineProperty(W, 'innerWidth', { value: CSSW, writable: true }); Object.defineProperty(W, 'innerHeight', { value: CSSH, writable: true });
      Object.defineProperty(W, 'devicePixelRatio', { value: DPR, writable: true });
      Object.defineProperty(W.Element.prototype, 'clientWidth', { get() { return CSSW; }, configurable: true }); Object.defineProperty(W.Element.prototype, 'clientHeight', { get() { return CSSH; }, configurable: true });
      W.screen = { width: CSSW, height: CSSH, availWidth: CSSW, availHeight: CSSH, orientation: { type: 'portrait-primary', addEventListener() {} } };
      W.matchMedia = (q) => ({ matches: /portrait/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
      W.navigator.vibrate = () => false;
      W.scrollTo = () => {};
      // clock
      const RealDate = W.Date;
      class VDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(clock.base + clock.t * 1000); } static now() { return clock.base + clock.t * 1000; } }
      W.Date = VDate;
      W.performance.now = () => clock.t * 1000;
      W.setTimeout = (fn, ms = 0, ...a) => { const id = clock.id++; clock.timers.set(id, { at: clock.t + Math.max(0, ms) / 1000, fn, a }); return id; };
      W.clearTimeout = (id) => { clock.timers.delete(id); };
      W.setInterval = (fn, ms = 0, ...a) => { const id = clock.id++; clock.timers.set(id, { at: clock.t + Math.max(1, ms) / 1000, fn, a, every: Math.max(1, ms) / 1000 }); return id; };
      W.clearInterval = W.clearTimeout;
      W.requestAnimationFrame = (fn) => { const id = clock.id++; clock.raf.push({ id, fn }); return id; };
      W.cancelAnimationFrame = (id) => { clock.raf = clock.raf.filter((r) => r.id !== id); };
      W.requestIdleCallback = (fn) => W.setTimeout(() => fn({ timeRemaining: () => 5, didTimeout: false }), 1);
      W.cancelIdleCallback = W.clearTimeout;
      // canvas: every <canvas> element is backed by a Skia canvas
      const HC = W.HTMLCanvasElement.prototype;
      const nc = (el) => el.__nc || (el.__nc = NC.createCanvas(300, 150));
      Object.defineProperty(HC, 'width', { get() { return nc(this).width; }, set(v) { nc(this).width = Math.max(1, v | 0); }, configurable: true });
      Object.defineProperty(HC, 'height', { get() { return nc(this).height; }, set(v) { nc(this).height = Math.max(1, v | 0); }, configurable: true });
      HC.getContext = function (kind, o) { if (kind !== '2d') return null; const c = nc(this).getContext('2d', o); if (!c.__el) { c.__el = this; } return c; };
      HC.toDataURL = function (...a) { return nc(this).toDataURL(...a); };
      HC.getBoundingClientRect = function () { return { left: 0, top: 0, x: 0, y: 0, width: CSSW, height: CSSH, right: CSSW, bottom: CSSH }; };
      HC.setPointerCapture = () => {}; HC.releasePointerCapture = () => {};
      W.OffscreenCanvas = function (w, h) { return NC.createCanvas(Math.max(1, w | 0), Math.max(1, h | 0)); };
      W.Path2D = NC.Path2D; W.DOMMatrix = NC.DOMMatrix; W.ImageData = NC.ImageData; W.DOMPoint = NC.DOMPoint;
      W.CanvasRenderingContext2D = P.constructor;
      W.Image = function () {
        const im = new NC.Image(); let src = '';
        Object.defineProperty(im, 'src', { get: () => src, set(v) { src = v; try { const m = /^data:[^;,]*(;base64)?,(.*)$/s.exec(v); const buf = m ? (m[1] ? Buffer.from(m[2], 'base64') : Buffer.from(decodeURIComponent(m[2]))) : fs.readFileSync(v); NC.loadImage(buf).then((li) => { im.__li = li; Object.defineProperty(im, 'complete', { value: true, configurable: true }); Object.defineProperty(im, 'naturalWidth', { value: li.width, configurable: true }); Object.defineProperty(im, 'naturalHeight', { value: li.height, configurable: true }); Object.defineProperty(im, 'width', { value: li.width, configurable: true }); Object.defineProperty(im, 'height', { value: li.height, configurable: true }); if (im.onload) im.onload(); }, (e) => { logs.push('img fail ' + e.message); if (im.onerror) im.onerror(e); }); } catch (e) { logs.push('img fail ' + e.message); } } });
        im.decode = () => Promise.resolve(); im.addEventListener = (t, f) => { if (t === 'load') im.onload = f; if (t === 'error') im.onerror = f; };
        return im;
      };
      // fonts
      W.FontFace = function (family) { this.family = family; this.load = () => Promise.resolve(this); };
      W.document.fonts = { add() {}, check: () => true, ready: Promise.resolve(), load: () => Promise.resolve([]), addEventListener() {} };
      // audio
      if (AUDIO_SEC > 0) {
        actx = new WA.OfflineAudioContext(2, Math.ceil(SR * AUDIO_SEC), SR);
        realResume = actx.resume.bind(actx); startRendering = actx.startRendering.bind(actx);
        const NF = Math.floor((AUDIO_SEC - 0.1) * FPS);
        for (let k = 1; k <= NF; k++) susp.push(actx.suspend(k / FPS).then(() => 1, (e) => { logs.push('suspend rejected ' + k + ' ' + e.message); return 0; }));
        Object.defineProperty(actx, 'startRendering', { value: undefined });
        Object.defineProperty(actx, 'state', { get: () => 'running' });
        Object.defineProperty(actx, 'resume', { value: () => Promise.resolve() });
        Object.defineProperty(actx, 'suspend', { value: () => Promise.resolve() });
        Object.defineProperty(actx, 'close', { value: () => Promise.resolve() });
        W.AudioContext = function () { made = true; return actx; };
        W.webkitAudioContext = W.AudioContext;
        for (const k of Object.keys(WA)) if (/Node$|^PeriodicWave$|^AudioBuffer$|^AudioParam$/.test(k)) W[k] = WA[k];
      }
    },
  });
  const W = dom.window;

  const micro = () => new Promise((r) => setImmediate(r));
  let audioStarted = false, audioDone = null, frameNo = 0;
  async function audioTo(k) {
    if (!actx || k > susp.length) return;
    if (!audioStarted) { audioStarted = true; audioDone = startRendering().then((b) => { rendered = b; }); } else await realResume();
    await susp[k - 1];
  }
  // one frame: advance the clock by 1/FPS, run due timers, then the frame callbacks, then render audio up to the new time
  async function step() {
    frameNo++; const t1 = frameNo / FPS;
    for (let guard = 0; guard < 10000; guard++) {
      let next = null, nid = 0;
      for (const [id, tm] of clock.timers) if (tm.at <= t1 && (!next || tm.at < next.at)) { next = tm; nid = id; }
      if (!next) break;
      clock.t = Math.max(clock.t, next.at);
      if (next.every) next.at += next.every; else clock.timers.delete(nid);
      try { next.fn(...next.a); } catch (e) { logs.push('timer ' + (e.stack || e)); if (opts.verbose) console.error('[timer]', e); }
      await micro();
    }
    clock.t = t1;
    const cbs = clock.raf; clock.raf = [];
    for (const r of cbs) { try { r.fn(clock.t * 1000); } catch (e) { logs.push('raf ' + (e.stack || e)); if (opts.verbose) console.error('[raf]', e); } }
    await micro();
    await audioTo(frameNo);
  }
  const mainCanvas = () => { const el = W.document.getElementById('game'); return el && el.__nc; };
  async function finishAudio() { if (!actx || !audioStarted) return null; for (let k = frameNo + 1; k <= susp.length; k++) { await realResume(); await susp[k - 1]; } await realResume(); await audioDone; return rendered; }

  return { W, dom, clock, step, logs, get audioMade() { return made; }, mainCanvas, finishAudio, FPS, SR, get frame() { return frameNo; }, get t() { return clock.t; } };
}

// ffmpeg writer for raw RGBA frames
export function videoWriter(file, w, h, fps, crf = 14) {
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-r', String(fps), '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(crf), '-pix_fmt', 'yuv420p', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((res) => ff.on('close', res));
  return {
    write(buf) { return new Promise((res) => { if (ff.stdin.write(buf)) res(); else ff.stdin.once('drain', res); }); },
    async end() { ff.stdin.end(); await done; },
  };
}

export function writeWav(file, audioBuffer, seconds) {
  const sr = audioBuffer.sampleRate, n = Math.min(audioBuffer.length, Math.round(seconds * sr));
  const L = audioBuffer.getChannelData(0), R = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : L;
  const out = Buffer.alloc(44 + n * 4);
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 4, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(2, 22);
  out.writeUInt32LE(sr, 24); out.writeUInt32LE(sr * 4, 28); out.writeUInt16LE(4, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(L[i] * 32767))), 44 + i * 4); out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(R[i] * 32767))), 46 + i * 4); }
  fs.writeFileSync(file, out);
}
