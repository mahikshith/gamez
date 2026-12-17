// Shared helpers for the video specs: voice lines with captions, the closing card, cut sounds.
import fs from 'node:fs';
import { render, captionsFor, clipTimes } from './comp.mjs';
import { EGG, WORK, HERE } from './paths.mjs';
export const ROOT = WORK;
export const ICON = EGG + '/store/icon-512.png';
export const LINES = JSON.parse(fs.readFileSync(`${HERE}/voice-lines.json`, 'utf8')); // key -> text
export function wavDur(file) { const b = fs.readFileSync(file); const sr = b.readUInt32LE(24), ba = b.readUInt16LE(32); const i = b.indexOf('data', 36); return b.readUInt32LE(i + 4) / ba / sr; }
export function newSpec(name, clips) { return { out: `${ROOT}/cuts/${name}.mp4`, images: { icon: ICON }, clips, layers: [], audio: { vo: [], sfx: [], music: [] } }; }
// a spoken line + its captions; returns the time it ends
export function say(spec, key, t, o = {}) { const file = `${ROOT}/vo/${key}.wav`, d = wavDur(file); spec.audio.vo.push({ file, t, vol: o.vol ?? 1 }); if (o.caption !== false) spec.layers.push(...captionsFor(o.text || LINES[key], t, d, { y: o.y ?? 1210, size: o.size ?? 64, max: o.max ?? 14 })); return t + d; }
export const sfx = (spec, name, t, vol = 1, args = [], pan = 0) => spec.audio.sfx.push({ name, t, vol, args, pan });
// a hook line with a thump and a pop per word
export function hook(spec, t0, t1, lines, o = {}) { spec.layers.push({ type: 'hook', t0, t1, lines, y: o.y ?? 330, size: o.size ?? 100 }); sfx(spec, 'boom', t0, 0.55); const n = lines.join(' ').split(/\s+/).length; for (let i = 0; i < n; i++) sfx(spec, 'pop', t0 + i * 0.06, 0.35, [700 + i * 90]); }
// the closing card (name + animated store button), with confetti, a sparkle and the spoken call
// The game's name is left off for now (the owner will choose it later). Set NAME=... to put it back on the card and in the voice.
export const NAME = process.env.NAME || '';
export function closing(spec, t0, o = {}) { const total = clipTimes(spec).at(-1).t1; spec.layers.push({ type: 'cta', t0, t1: total + 1, icon: 'icon', title: NAME.toUpperCase(), sub: o.sub ?? '~111 levels~ of this', cta: o.cta ?? 'Download it on Play Store', y: o.y ?? (NAME ? 620 : 690) }); spec.layers.push({ type: 'confetti', t0: t0 + 0.55, t1: total + 1, x: 150, y: 1500, n: 90, seed: 21, spread: 1.3, speed: 2100 }, { type: 'confetti', t0: t0 + 0.7, t1: total + 1, x: 930, y: 1500, n: 90, seed: 22, spread: 1.3, speed: 2100 }); sfx(spec, 'whoosh', t0 - 0.12, 0.5); sfx(spec, 'sparkle', t0 + 0.55, 0.55); if (o.vo !== false) spec.audio.vo.push({ file: `${ROOT}/vo/${o.vo || 'h3'}.wav`, t: t0 + 0.3 }); }
export async function run(spec, previewTimes) { if (process.argv[2] === 'preview') spec.preview = { t: previewTimes || [] }; const t0 = Date.now(); const r = await render(spec); console.log(spec.out, JSON.stringify(r), 'wall', ((Date.now() - t0) / 1000).toFixed(0) + 's'); }
