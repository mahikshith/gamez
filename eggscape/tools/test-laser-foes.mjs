// The laser cannon reaches every villain (2026-12-15, mykee: "level 9 ... the laser cannon is not affecting the raccoon at
// all ... some of the villains at all"): node tools/test-laser-foes.mjs (exits 1 on a failure). No browser: for each kind
// of villain the strike list knows (sim/strike.js stkTargets), the first level that has one is played until it shows,
// the laser is handed over and fired straight at it; a 'laserHit' must follow. Level 9's plain raccoon is checked on its
// own in every mode (he must let go, wobble or flee, never just stand there).
import { Sim } from '../src/sim/sim.js';
import { LEVELS } from '../src/data/levels.js';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };

// play the level until a target of type ty (any if null) is in the strike list, then fire at it
function shoot(L, mode, ty, pick) {
  const sim = new Sim(L, { mode });
  for (let i = 0; i < 60 * 45 && sim.state !== 'lost' && sim.state !== 'won'; i++) {
    sim.step();
    if (sim.state !== 'play' || sim.t < 3) continue;
    const V = sim.stkTargets().find((v) => (!ty || v.type === ty) && Math.hypot(v.x, v.y) > 0.4 && (!pick || pick(sim, v)));
    if (!V) continue;
    sim.p2.laser = 5; sim.p2.shots = 2; sim.p2.sweep = -1;
    const n0 = sim.events.length;
    if (!sim.fireLaser(Math.atan2(V.y, V.x))) return { sim, V, fired: false };
    for (let k = 0; k < 6; k++) sim.step();
    return { sim, V, fired: true, ev: sim.events.slice(n0) };
  }
  return null;
}

// 1. level 9 (Square Dance): the plain raccoon, every mode, perched and in the yard
const L9 = LEVELS.find((L) => L.name === 'Square Dance');
ok(!!(L9 && L9.raccoon), 'level 9 has the plain raccoon');
for (const mode of ['easy', 'medium', 'hard']) {
  for (const where of ['yard', 'perched']) {
    const r = shoot(L9, mode, 'band', (s, V) => (where === 'yard' ? ['sneak', 'crouch'] : ['sit', 'spit', 'crank', 'eye', 'reach']).includes(V.ref.ph));
    const hit = r && r.fired && r.ev.some((e) => e.type === 'laserHit' && e.kind === 'band');
    const after = r && r.sim.band.ph;
    ok(hit && (where === 'yard' ? after === 'scared' : ['shaken', 'cower', 'hop', 'fall'].includes(after)), `${mode}: the laser hits the raccoon ${where} (now ${after})`);
  }
}

// 2. every villain kind on the road: the first level that has it
const seen = new Map();
for (const L of LEVELS) {
  if (L.rule === 'guard') continue;
  const sim = new Sim(L, { mode: 'medium' });
  for (let i = 0; i < 60 * 25 && sim.state !== 'lost' && sim.state !== 'won'; i++) {
    sim.step();
    if (sim.state !== 'play' || sim.t < 3 || (i % 30)) continue;
    for (const V of sim.stkTargets()) {
      const k = V.type + (V.boss ? ':boss' : '');
      if (!seen.has(k)) seen.set(k, L);
    }
  }
}
for (const [k, L] of seen) {
  const [ty, boss] = k.split(':');
  const r = shoot(L, 'medium', ty, (s, V) => !!V.boss === !!boss && !(ty === 'octo' && V.ref.ph === 'in')); // an octopus still climbing in is out of reach by design
  ok(r && r.fired && r.ev.some((e) => e.type === 'laserHit'), `${k} (level ${L.id} ${L.name}): the laser hits it`);
}

console.log(bad ? `\n${bad} FAILED` : '\nall laser-on-villain checks passed');
process.exit(bad ? 1 : 0);
