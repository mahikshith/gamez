// 0.8.25 Co-op on one device (mykee 2026-12-07): two players, one phone or tablet, the screen split in two with the
// clock in the middle. The rules live here (no drawing, no DOM): main.js runs the two vaults and paints the pages.
//   Race the Clock (team): one shared clock; every egg either player saves adds seconds; the team's eggs are the score.
//   Pest Swap (versus, mykee 10:06: "use the powers to sabotage each other ... certain kind of dynamic rules"): every egg
//   home is a power at once (two for the one behind); a tap on one of the player's two chicks sends it across to the
//   other vault, where it does its trick; the target can bounce it back with a tap; a hit player is safe a few seconds.
//   First to the goal wins; at the bell the most eggs win, and a tie plays on to the golden egg.

export const COOP = {
  count: 3, // the 3-2-1 after both are ready
  next: 1.3, // a cleared (or lost) vault: seconds before the next one is dealt
  clock: { start: 60, add: 3, together: 5, sync: 2, max: 120, stars: [8, 14, 20] },
  pest: {
    len: 90, goal: 6,
    hold: 2, // powers held at most
    behind: 2, // powers for an egg saved by the one behind (the underdog)
    immune: 3, // seconds a hit player is safe
    fly: 1.2, bounce: 0.8, flyMin: 0.5, // the chick's flight across (the target's time to bounce it back), each bounce quicker
    kinds: ['freeze', 'tornado', 'thunder', 'glue'],
    dur: { freeze: 3, tornado: 2, thunder: 0.6, glue: 4.5 }, // (2026-12-09: the twister and the glue long enough to be felt)
  },
  boosts: ['stone', 'golden', 'sponge', 'nest', 'snips', 'scare'], // one each, free in co-op, on every vault they play
  names: ['Clucky', 'Sunny', 'Peep', 'Nugget', 'Waffles', 'Pip', 'Biscuit', 'Doodle', 'Pebble', 'Mango'],
};
export const MODES = ['clock', 'pest'];
export const MODE_INFO = {
  // 2026-12-09 (mykee: "the instructions should be easy ... crystal clear"): plain words, one idea a line, the goal last
  clock: { name: 'Race the Clock', line: 'Work together: every egg buys more time', team: true,
    rules: ['Turn your rings to roll eggs into your nest', 'Every egg adds 3 seconds to the shared clock', 'Both save an egg together: 5 seconds more'],
    goal: 'Save 20 eggs together for 3 stars' }, // (\u00a0 kept out: the lines wrap on their own)
  pest: { name: 'Pest Swap', line: 'Save eggs and send chicks to mess up your friend', team: false,
    rules: ['Turn your rings to roll eggs into your nest', 'Each egg earns a chick: send it at your friend', 'A chick coming at you? Tap it to send it back'],
    goal: 'First to save 6 eggs wins' },
};
export const PEST_INFO = {
  freeze: { name: 'Frost', line: 'A ring freezes' },
  tornado: { name: 'Twister', line: 'A ring spins' },
  thunder: { name: 'Thunder', line: 'Rings jam, eggs jolt' },
  glue: { name: 'Glue', line: 'Rings go slow' },
};

// the vaults co-op deals: road levels the player has opened, without a boss fight or a twist rule (those are one-player
// stories with their own pages), at least two eggs to save
export function coopPool(levels, unlocked) {
  const out = [];
  const n = Math.max(1, Math.min(levels.length, unlocked | 0));
  for (let i = 0; i < n; i++) {
    const L = levels[i];
    if (!L || L.bossFight || L.boss || L.rule || L.twist || L.water || (L.target | 0) < 1) continue;
    out.push(i);
  }
  if (!out.length) out.push(0);
  return out;
}
// 2026-12-09 (mykee 09:44: "use the generator's concepts and gameplay in co-op", "more than two rings"): the generator's
// remixes join the deck (their villains and hurdles, never their rule or their guard chicks), and once the deck has a
// few vaults of three rings or more, the small two-ring ones leave it. A forged entry is FORGE0 + its stop.
export const FORGE0 = 5000;
export function coopPoolAll(levels, unlocked, forged) {
  const base = coopPool(levels, unlocked), big = base.filter((i) => (levels[i].rings || []).length >= 3);
  const out = big.length >= 4 ? big : base;
  (forged || []).forEach((L, k) => { if (L && !L.rule && !(L.twist && L.twist.rule)) out.push(FORGE0 + k); });
  return out;
}
export function rng(seed) { let s = (seed >>> 0) || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
// a deck of n vault indexes from the pool, shuffled; it runs through the pool before any vault repeats
export function deck(pool, seed, n = 24) {
  const R = rng(seed), out = [];
  while (out.length < n) {
    const p = pool.slice();
    for (let i = p.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
    if (out.length && p.length > 1 && p[0] === out[out.length - 1]) p.push(p.shift()); // (never the same vault twice in a row)
    out.push(...p);
  }
  return out.slice(0, n);
}

// ---- Race the Clock: every egg adds seconds; two eggs home within COOP.clock.sync seconds of each other, one from each
// player, make "Together!" (more seconds)
export function clockNew() { return { left: COOP.clock.start, eggs: 0, over: false, added: 0, last: [-99, -99], syncs: 0 }; }
export function clockTick(C, dt) { if (C.over) return C; C.left = Math.max(0, C.left - dt); if (C.left <= 0) C.over = true; return C; }
export function clockEgg(C, i = 0, now = 0) {
  if (C.over) return { add: 0, together: false };
  const K = COOP.clock, together = now - C.last[1 - i] <= K.sync;
  C.eggs++; C.last[i] = now;
  if (together) { C.syncs++; C.last = [-99, -99]; } // (one pair counts once: neither egg pairs again)
  const add = Math.min(together ? K.together : K.add, Math.max(0, K.max - C.left));
  C.left += add; C.added += add;
  return { add, together };
}
export const clockStars = (eggs) => COOP.clock.stars.filter((s) => eggs >= s).length;

// ---- Pest Swap (mykee 10:14: "the players should access the power the moment they can get one egg into the basket";
// 10:15: "they can choose the powers or power chicks they want"): each player brings two chicks; every egg home is one
// power (two for the one behind), held two at most; a sent chick can be bounced back by a tap, back and forth, each flight
// quicker; a hit player is safe a moment; a tie at the bell plays on to the golden egg.
export function pestNew(picks = [['freeze', 'tornado'], ['thunder', 'glue']]) {
  const P = (k) => ({ eggs: 0, power: 0, picks: (picks[k] || []).slice(0, 2), immune: 0, hits: 0, bounces: 0, sent: 0 });
  return { left: COOP.pest.len, p: [P(0), P(1)], over: false, winner: -1, golden: false, flying: [] };
}
export function pestEgg(S, i) {
  if (S.over) return 0;
  const K = COOP.pest, me = S.p[i], them = S.p[1 - i];
  const behind = me.eggs < them.eggs;
  me.eggs++;
  const before = me.power;
  me.power = Math.min(K.hold, me.power + (behind ? K.behind : 1));
  if (me.eggs >= K.goal || S.golden) { S.over = true; S.winner = i; }
  return me.power - before;
}
// player i sends chick `kind` (one of their two): one power spent; it flies for COOP.pest.fly seconds, then lands
export function pestSend(S, i, kind) {
  if (S.over) return null;
  const me = S.p[i];
  if (me.power < 1 || !me.picks.includes(kind)) return null;
  me.power--; me.sent++;
  const F = { from: i, to: 1 - i, kind, t: 0, dur: COOP.pest.fly, n: 0, id: (S.fid = (S.fid || 0) + 1), landed: false };
  S.flying.push(F);
  return F;
}
// the target taps the chick in flight: it turns round at the sender, a little quicker each time
export function pestBounce(S, id) {
  const F = S.flying.find((q) => q.id === id && !q.landed);
  if (!F || S.over) return null;
  const K = COOP.pest;
  S.p[F.to].bounces++;
  F.from = F.to; F.to = 1 - F.to; F.n++; F.t = 0; F.dur = Math.max(K.flyMin, F.dur * K.bounce);
  return F;
}
// time passes: the clock, the immunities, the flights. Returns the flights that land now (the caller runs their trick);
// a chick landing on a safe player does nothing (F.blocked)
export function pestTick(S, dt) {
  const K = COOP.pest, landed = [];
  if (S.over) return landed;
  if (!S.golden) S.left = Math.max(0, S.left - dt);
  for (const q of S.p) q.immune = Math.max(0, q.immune - dt);
  for (const F of S.flying) {
    F.t += dt;
    if (F.t >= F.dur) {
      F.landed = true;
      const T = S.p[F.to];
      F.blocked = T.immune > 0;
      if (!F.blocked) { T.immune = K.immune; T.hits++; }
      landed.push(F);
    }
  }
  S.flying = S.flying.filter((F) => !F.landed);
  if (S.left <= 0 && !S.golden) {
    const a = S.p[0].eggs, b = S.p[1].eggs;
    if (a === b) S.golden = true; // (a tie: the next egg home wins)
    else { S.over = true; S.winner = a > b ? 0 : 1; }
  }
  return landed;
}
