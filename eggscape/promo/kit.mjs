// Shared helpers for the video specs: voice lines with captions, the closing card, cut sounds.
import fs from 'node:fs';
import { render, captionsFor, clipTimes } from './comp.mjs';
import { EGG, WORK, HERE } from './paths.mjs';
export const ROOT = WORK;
export const ICON = EGG + '/store/icon-512.png';
export const LINES = JSON.parse(fs.readFileSync(`${ROOT}/vo/lines.json`, 'utf8')); // key -> text
export function wavDur(file) { const b = fs.readFileSync(file); const sr = b.readUInt32LE(24), ba = b.readUInt16LE(32); const i = b.indexOf('data', 36); return b.readUInt32LE(i + 4) / ba / sr; }
export function newSpec(name, clips) { return { out: `${ROOT}/cuts/${name}.mp4`, images: { icon: ICON }, clips, layers: [], audio: { vo: [], sfx: [], music: [] } }; }
// a spoken line + its captions; returns the time it ends
export function say(spec, key, t, o = {}) { const file = `${ROOT}/vo/${key}.wav`, d = wavDur(file); spec.audio.vo.push({ file, t, vol: o.vol ?? 1 }); if (o.caption !== false) spec.layers.push(...captionsFor(o.text || LINES[key], t, d, { y: o.y ?? 1210, size: o.size ?? 66, max: o.max ?? 14 })); return t + d; }
export const sfx = (spec, name, t, vol = 1, args = [], pan = 0) => spec.audio.sfx.push({ name, t, vol, args, pan });
// a hook line with a thump and a pop per word
export function hook(spec, t0, t1, lines, o = {}) { spec.layers.push({ type: 'hook', t0, t1, lines, y: o.y ?? 330, size: o.size ?? 100 }); sfx(spec, 'boom', t0, 0.55); const n = lines.join(' ').split(/\s+/).length; for (let i = 0; i < n; i++) sfx(spec, 'pop', t0 + i * 0.06, 0.35, [700 + i * 90]); }
// the closing card (name + animated store button), with confetti, a sparkle and the spoken call
// The game's name is left off for now (the owner will choose it later). Set NAME=... to put it back on the card and in the voice.
export const NAME = process.env.NAME || '';
export function closing(spec, t0, o = {}) { const total = clipTimes(spec).at(-1).t1; const sub = (!o.sub || /111/.test(o.sub)) ? '*More levels.*\n!More villains.!' : o.sub; // (the owner asked for this ending line instead of the level count)
  spec.layers.push({ type: 'cta', t0, t1: total + 1, icon: 'icon', title: NAME.toUpperCase(), sub, cta: o.cta ?? 'Download it on Play Store', y: o.y ?? (NAME ? 620 : 560) });
  spec.layers.push({ type: 'confetti', t0: t0 + 0.55, t1: total + 1, x: 150, y: 1500, n: 120, seed: 21, spread: 1.3, speed: 2200 }, { type: 'confetti', t0: t0 + 0.7, t1: total + 1, x: 930, y: 1500, n: 120, seed: 22, spread: 1.3, speed: 2200 }, { type: 'confetti', t0: t0 + 1.25, t1: total + 1, x: 540, y: 1250, n: 140, seed: 23, spread: 2.6, speed: 1900 });
  sfx(spec, 'whoosh', t0 - 0.12, 0.5); sfx(spec, 'sparkle', t0 + 0.55, 0.55); sfx(spec, 'sparkle', t0 + 1.25, 0.4); if (o.vo !== false) spec.audio.vo.push({ file: `${ROOT}/vo/${o.vo || 'h3'}.wav`, t: t0 + 0.3 }); }
// pop-ups and confetti on real moments of the footage: an egg home, a broken egg, a won level (from the takes' own event logs)
export function autoPops(spec) { if (spec.noPops) return; const times = clipTimes(spec), cta = spec.layers.find((l) => l.type === 'cta'), end = cta ? cta.t0 : times.at(-1).t1, cand = [];
  spec.clips.forEach((c, i) => { if ((c.speed || 1) !== 1) return; let j; try { j = JSON.parse(fs.readFileSync(`${ROOT}/takes/${c.take}.json`, 'utf8')); } catch (_) { return; }
    for (const e of j.events || []) { if (e.t < c.from + 0.05 || e.t > c.to - 0.45) continue; const kind = e.type === 'sim:save' ? 'good' : /^sim:(break|frogEat|salEat)/.test(e.type) ? 'bad' : e.type === 'sim:won' ? 'won' : null; if (kind) cand.push({ t: times[i].t0 + (e.t - c.from), kind }); } });
  cand.sort((a, b) => a.t - b.t); const GOOD = ['YES!', 'NICE!', 'SAFE!', 'WOW!'], BAD = ['OUCH!', 'OH NO!', 'NOOO!']; let last = -9, n = 0, g = 0, b = 0;
  for (const c of cand) { if (c.t > end - 0.8) continue;
    if (c.kind === 'won') { if (!spec.layers.some((l) => l.type === 'confetti' && Math.abs(l.t0 - c.t) < 1.5)) { spec.layers.push({ type: 'confetti', t0: c.t + 0.05, t1: Math.min(end, c.t + 2.2), x: 540, y: 1250, n: 150, seed: 31 }); sfx(spec, 'sparkle', c.t + 0.05, 0.4); } continue; }
    if (c.t < 1.7 || c.t - last < 1.5 || n >= 5) continue; if (spec.layers.some((l) => (l.type === 'stamp' || l.type === 'pop') && l.t0 < c.t + 1.0 && l.t1 > c.t - 0.2)) continue;
    spec.layers.push({ type: 'pop', t0: c.t + 0.04, t1: c.t + 0.95, text: c.kind === 'good' ? GOOD[g++ % GOOD.length] : BAD[b++ % BAD.length], x: n % 2 ? 760 : 300, y: 720, rot: n % 2 ? 7 : -8, color: c.kind === 'good' ? '#ff9f1c' : COL_RED }); sfx(spec, 'pop', c.t + 0.04, 0.5, [c.kind === 'good' ? 980 : 420]); last = c.t; n++; } }
const COL_RED = '#ff5a4d';
export async function run(spec, previewTimes) { autoPops(spec); if (process.env.DUMP_VO) { console.log(JSON.stringify({ name: spec.out.split('/').pop().replace('.mp4', ''), total: clipTimes(spec).at(-1).t1, vo: spec.audio.vo.map((v) => [v.t, v.file.split('/').pop().replace('.wav', '')]).sort((x, y) => x[0] - y[0]) })); return; } if (process.argv[2] === 'preview') spec.preview = { t: previewTimes || [] }; const t0 = Date.now(); const r = await render(spec); console.log(spec.out, JSON.stringify(r), 'wall', ((Date.now() - t0) / 1000).toFixed(0) + 's'); }
