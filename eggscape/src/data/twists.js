// TWIST MIXER (0.8.21, groundwork: not on the map yet). mykee 2026-12-02 17:29: "reproducible kind of levels with
// different combinations, with different assets, different tricks and twists. The level design could be the same,
// different combinations are okay, but never ever repeatable kind of a thing".
// A twist level is DEALT from four dials, never hand-built:
//   VAULT  the rings, thorns, pads, orbs and barriers of a campaign level (any of the 60)
//   TWIST  level.rule ('' | 'freeze' | 'dark' | 'catch', src/puzzle.js)
//   CAST   which villains walk in (CASTS below: each is the level data that villain needs, nothing else)
//   WORLD  the theme (backdrop, ring look), and with it the feel
// mixLevel(base, pick) returns plain level data for the Sim. Pure data: no DOM, no save, no coins.
export const TWIST_NAME = { freeze: 'Freeze Frame', dark: 'Lights Out', catch: 'Mama Catch' };

// every key of level data that brings a villain or a fight in: a mix starts from an empty vault
export const VILLAIN_KEYS = ['weasel', 'raccoon', 'snake', 'snakes', 'frog', 'monkey', 'penguin', 'rats', 'kits', 'salamander', 'chameleon', 'eagle',
  'spider', 'beetle', 'jack', 'octopus', 'hermit', 'fish', 'puffer', 'jelly', 'urchin', 'gator', 'turtle', 'mosquito', 'thornback', 'golem', 'boss', 'bossFight', 'dyn'];

// land villains that need nothing from the vault but a channel (ch is clamped to the vault's rings in mixLevel)
export const CASTS = {
  raccoon: { key: 'raccoon', spec: { delay: 3 } },
  snake: { key: 'snake', spec: { delay: 4, speed: 0.4 } },
  frog: { key: 'frog', spec: { ch: 2, a: -120, delay: 5, every: 7, sn: 1 } },
  monkey: { key: 'monkey', spec: { ch: 2, a: -100, delay: 4 } },
  penguin: { key: 'penguin', spec: { ch: 2, a: -125, delay: 4 } },
  salamander: { key: 'salamander', spec: { delay: 3, every: 6, a: 160, ch: 2, spit: 1.5 } },
  chameleon: { key: 'chameleon', spec: { delay: 2, dir: 1 } },
  eagle: { key: 'eagle', spec: { delay: 8, every: 11 } },
  rats: { key: 'rats', spec: { a: 100, n: 2, delay: 9 } },
};
export const CAST_KEYS = Object.keys(CASTS);

// base: a campaign level (never changed). pick: { rule, cast: ['snake', ...], theme, name, id }
export function mixLevel(base, pick = {}) {
  const L = JSON.parse(JSON.stringify(base));
  for (const k of VILLAIN_KEYS) delete L[k];
  delete L.intro; delete L.tip; // they speak of the villain that left
  const top = Math.max(1, L.rings.length - 2); // the outermost channel a villain may be put in
  for (const c of pick.cast || []) {
    const C = CASTS[c]; if (!C) continue;
    const spec = { ...C.spec }; if (spec.ch != null) spec.ch = Math.min(spec.ch, top);
    L[C.key] = spec;
  }
  if (pick.theme) L.theme = pick.theme;
  if (pick.rule) L.rule = pick.rule;
  if (pick.rule === 'dark') L.chickEggs = [{ kind: 'glow', hatched: true }]; // the lantern
  L.name = pick.name || TWIST_NAME[pick.rule] || L.name;
  L.id = pick.id || 900 + (base.id || 0);
  L.twist = { vault: base.id, rule: pick.rule || '', cast: [...(pick.cast || [])] };
  return L;
}

// the n-th mix of a deck, the same on every phone: walks vaults, twists and casts at coprime strides so no two
// neighbours share a vault, a twist or a villain. (Which mixes SHIP is decided by proofs, not by this walk.)
export function dealMix(n, levels, rules = ['freeze', 'dark', '']) {
  const vaults = levels.filter((l) => !l.boss && !l.bossFight && !l.water && !l.shape);
  const base = vaults[(n * 7 + 3) % vaults.length], rule = rules[n % rules.length];
  const a = CAST_KEYS[(n * 5 + 1) % CAST_KEYS.length], b = CAST_KEYS[(n * 3 + 4) % CAST_KEYS.length];
  const own = menaceKey(base);
  const cast = [a === own ? CAST_KEYS[(CAST_KEYS.indexOf(a) + 1) % CAST_KEYS.length] : a];
  if (n % 4 === 3 && b !== cast[0]) cast.push(b); // every fourth mix is a pair of villains
  return mixLevel(base, { rule, cast });
}
const menaceKey = (L) => CAST_KEYS.find((k) => L[CASTS[k].key]) || '';
