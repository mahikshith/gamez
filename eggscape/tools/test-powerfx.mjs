// 0.8.21 fx821: every power its own effect and its own sound. node tools/test-powerfx.mjs (exits 1 on a failure). No browser.
// For every power id: the event it fires on is handled (a powerFx call for it, or the named drawing that already is its
// effect), an effect and a sound are registered, no two powers share an effect or a lead sound and pitch, every sound
// is in the bank, every effect draws without throwing (Calm too), and Calm is a short still flash.
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let bad = 0;
const ok = (c, m) => { if (!c) { console.log('FAIL ' + m); bad++; } return c; };

// a canvas that takes any call (the art only needs to run)
const grad = { addColorStop() {} };
const mockCtx = () => { const st = {}; return new Proxy(st, { get: (o, k) => (k in o ? o[k] : k === 'getTransform' ? () => ({}) : k === 'measureText' ? () => ({ width: 10 }) : /^create/.test(k) ? () => grad : () => {}), set: (o, k, v) => { o[k] = v; return true; } }); };
globalThis.Image = class { set src(v) {} };
globalThis.OffscreenCanvas = class { constructor() { this.width = 1; this.height = 1; } getContext() { return mockCtx(); } };
globalThis.document = { createElement: () => ({ getContext: () => mockCtx(), width: 1, height: 1, style: {} }), addEventListener() {} };
globalThis.window = globalThis.window || { addEventListener() {}, devicePixelRatio: 1, matchMedia: () => ({ matches: false }) };

const out = await build({ entryPoints: [join(ROOT, 'src/render/powerfx.js')], bundle: true, write: false, format: 'esm', platform: 'neutral', logLevel: 'silent',
  loader: { '.webp': 'empty', '.png': 'empty', '.jpg': 'empty', '.svg': 'empty', '.mp3': 'empty', '.ogg': 'empty', '.json': 'json' } });
const M = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const { PFX, PFX_DRAW, ORB_IDS, POWER_INFO, powerFx, drawPowerFx, pfxOn, pfxClear } = M;

const src = (f) => readFileSync(join(ROOT, 'src', f), 'utf8');
const ALL = ['main.js', 'render/chicks.js', 'render/strike.js', 'render/premium.js', 'render/powers2.js'].map(src).join('\n');
const BANK = new Set([...src('audio.js').matchAll(/^ {4}([a-z_0-9]+)\(v, o\) \{/gm)].map((m) => m[1]));
ok(BANK.size > 50, `the sound bank parsed (${BANK.size} voices)`);

const ids = Object.keys(PFX);
// 1. registered: an effect and a sound from the bank
for (const id of ids) {
  const P = PFX[id];
  ok(P.ev && P.fx && P.d > 0.2 && P.d <= 1.3, `${id}: event, effect and a length`);
  ok(Array.isArray(P.snd) && P.snd.length > 0, `${id}: has a sound`);
  for (const [n, p, v] of P.snd) ok(BANK.has(n) && p > 0.2 && p <= 4 && v > 0, `${id}: sound ${n} @${p} is in the bank`);
  if (P.ext) { ok(src(P.ext[0]).includes(P.ext[1]), `${id}: its own drawing (${P.ext[1]}) is in ${P.ext[0]}`); continue; }
  ok(P.fx.startsWith('emblem:') ? typeof PFX_DRAW.emblem === 'function' : typeof PFX_DRAW[P.fx] === 'function', `${id}: effect ${P.fx} is drawn`);
}
// 2. distinct: no two powers share an effect, a lead sound and pitch, or a whole recipe
const seen = (key, what) => { const m = new Map(); for (const id of ids) { const k = key(PFX[id]); ok(!m.has(k), `${id} and ${m.get(k)} share ${what} ${k}`); m.set(k, id); } };
seen((P) => P.fx, 'the effect');
seen((P) => P.snd[0][0] + '@' + P.snd[0][1], 'the lead sound');
seen((P) => JSON.stringify(P.snd), 'the sound');
// 3. handled: every power's event reaches powerFx with its id
const fired = (id) => ALL.includes(`powerFx('${id}'`) || ALL.includes(`: '${id}'`) || ALL.includes(`? '${id}'`);
const fam = { 'strike:': "powerFx('strike:' + ev.id", 'perk:': "powerFx('perk:' + ev.id", 'orb:': "powerFx('orb:' + ev.power" };
for (const id of ids) {
  if (PFX[id].ext && !/^chick:|^helper:/.test(id)) continue; // (drawn and sounded by its own code: shears)
  const f = Object.keys(fam).find((p) => id.startsWith(p));
  ok(fired(id) || (f && ALL.includes(fam[f])) || PFX[id].ev === 'start', `${id}: its event calls powerFx`);
}
ok(src('render/powerfx.js').includes("powerFx('boost:nest'") && src('render/powerfx.js').includes("powerFx('boost:time'"), 'the start boosters fire at the start');
// every power that exists has an entry
const STRIKES = [...src('data/strikes.js').matchAll(/\{ id: '([a-z]+)'/g)].map((m) => m[1]);
for (const s of STRIKES) ok(PFX['strike:' + s], `strike chick ${s} has an entry`);
for (const b of [...src('economy.js').matchAll(/^ {2}([a-z]+): \{\n {4}id: '\1'/gm)].map((m) => m[1])) ok(PFX['boost:' + b], `booster ${b} has an entry`);
const PERKS = new Set([...src('sim/perks.js').matchAll(/perkTake\('([a-z]+)'/g)].map((m) => m[1]).concat(['frosty', 'thunder', 'galaxy', 'robot']));
for (const p of PERKS) ok(PFX['perk:' + p], `egg power ${p} has an entry`);
const P2IDS = [...src('render/powers2.js').matchAll(/^ {2}([a-z]+): \['/gm)].map((m) => m[1]);
for (const p of [...Object.keys(POWER_INFO).filter((k) => !k.startsWith('combo_')), ...P2IDS, 'warp']) ok(PFX['orb:' + p] && ORB_IDS.includes(p), `orb ${p} has an entry`);
// 4. every effect draws (normal and Calm) without throwing
for (const id of ids) {
  const P = PFX[id]; if (P.ext) continue;
  const f = PFX_DRAW[P.fx.startsWith('emblem:') ? 'emblem' : P.fx], E = { x: 1.2, y: -2, o: { power: P.orb, vx: 2, vy: -1.5, ox: 0, oy: 0, w: 2.4, r: 2 }, seed: 5 };
  let threw = null;
  for (const u of [0, 0.1, 0.3, 0.6, 0.9, 1]) { try { f(mockCtx(), E, u, 0.02, u * P.d); } catch (e) { threw = e; } }
  ok(!threw, `${id}: ${P.fx} draws${threw ? ' (' + threw.message + ')' : ''}`);
}
// 5. Calm has a form: the same shape, still, gone in 0.35 s; without Calm it lasts its length
{
  const sim = { t: 9, opts: {} }, A = { play() {} };
  pfxClear(); powerFx('boost:golden', 0, 0, null, A, null);
  drawPowerFx(mockCtx(), sim, 10, 50, { calm: true }); drawPowerFx(mockCtx(), sim, 10.4, 50, { calm: true });
  ok(!pfxOn(), 'Calm: a short still flash (gone in 0.35 s)');
  pfxClear(); powerFx('boost:golden', 0, 0, null, A, null);
  drawPowerFx(mockCtx(), sim, 10, 50, {}); drawPowerFx(mockCtx(), sim, 10.4, 50, {});
  ok(pfxOn(), 'not Calm: it plays its full length');
  let played = []; powerFx('chick:bulk', 0, 0, null, { play: (n, o) => played.push(n + '@' + o.pitch) }, null);
  ok(played.join() === 'puff_swell@0.8,bubble_on@0.6', 'firing plays its own sound');
}
// 6. the vault-wide ring is the Sun Roar's alone: no power answers with fx.wave any more
for (const f of ['render/chicks.js', 'render/strike.js', 'render/premium.js']) ok(!/fx\.wave\(/.test(src(f).split('\n').filter((l) => !l.includes('0.75, `rgb(${C.glow})`')).join('\n')), `${f}: no power answers with a ring`);
ok(!/frostnova[\s\S]{0,200}fx\.wave/.test(src('render/powers2.js')), 'Frost nova: no vault ring');

console.log(bad ? `${bad} FAILED` : `powerfx: ${ids.length} powers, each its own effect and sound: all ok`);
process.exit(bad ? 1 : 0);
