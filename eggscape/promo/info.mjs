import fs from 'node:fs';
import { WORK } from './paths.mjs';
const n = process.argv[2], j = JSON.parse(fs.readFileSync(`${WORK}/takes/${n}.json`, 'utf8'));
console.log(n, 'L' + j.lvl, j.level.name, j.level.theme, j.mode, j.result, 'dur', j.dur.toFixed(1), 'aoff', j.audioOffset.toFixed(2), JSON.stringify(j.stats));
const skip = new Set(['sim:tick', 'sim:roll', 'sim:step']);
let last = '', cnt = 0; const out = [];
for (const e of j.events) { if (skip.has(e.type)) continue; const k = e.type + (e.why ? ':' + e.why : '') + (e.kind ? ':' + e.kind : '') + (e.s ? ':' + e.s : ''); out.push(e.t.toFixed(2) + ' ' + k); }
// collapse repeats
const res = []; for (const l of out) { const k = l.split(' ')[1]; if (k === last) { cnt++; continue; } if (cnt) res[res.length - 1] += ` (x${cnt + 1})`; res.push(l); last = k; cnt = 0; }
console.log(res.join(' | '));
// finger strokes
const tr = j.track; let st = -1; const strokes = []; for (let i = 0; i < tr.length; i++) { if (tr[i][2] && st < 0) st = i; if ((!tr[i][2] || i === tr.length - 1) && st >= 0) { strokes.push([(st / 60).toFixed(1), ((i - st) / 60).toFixed(1)]); st = -1; } }
console.log('strokes(start,len):', strokes.map((s) => s.join('+')).join(' '));
