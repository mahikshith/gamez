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
  // 2026-12-09 LOCKDOWN (mykee 13:29: "a short amount of time ... the gaps will be filled up ... move at least one egg to
  // the basket to increase the time ... then the unlock happens"): a short clock; with no egg home the doors slam shut
  // one by one (twice as fast in the last seconds); any egg home adds time and bursts every door open on both sides;
  // three eggs in a few seconds and the clock catches fire (it stops a moment)
  clock: { start: 30, add: 5, together: 8, sync: 2, max: 60, stars: [8, 14, 20], lock: { every: 3, panic: 1.5, panicAt: 10, steps: 6 }, fire: { n: 3, win: 6, hold: 3 },
    relay: { every: 3, worth: 2, fly: 1.1 } }, // 2026-12-09 EGG RELAY (mykee 14:37 liked the ideas page, idea A): every third egg a player saves flies across as a golden egg into the partner's vault, worth 2 when it is home
  pest: {
    len: 90, goal: 6,
    hold: 2, // powers held at most
    behind: 2, // powers for an egg saved by the one behind (the underdog)
    immune: 3, // seconds a hit player is safe
    fly: 1.2, bounce: 0.8, flyMin: 0.5, // the chick's flight across (the target's time to bounce it back), each bounce quicker
    kinds: ['freeze', 'tornado', 'thunder', 'glue'],
    dur: { freeze: 3, tornado: 2, thunder: 0.6, glue: 4.5 }, // (2026-12-09: the twister and the glue long enough to be felt)
    // 2026-12-10 VILLAIN SWAP (mykee 07:24, idea F): every 2 eggs a player saves earn a villain (one held at most), flung
    // like a chick (it can be bounced back the same way); where it lands a snake crawls in from outside and raids the
    // eggs for `stay` s (sim time), then gives up and leaves
    vil: { every: 2, hold: 1, stay: 12, fly: 1.4 },
  },
  boosts: ['stone', 'golden', 'sponge', 'nest', 'snips', 'scare'], // one each, free in co-op, on every vault they play
  names: ['Clucky', 'Sunny', 'Peep', 'Nugget', 'Waffles', 'Pip', 'Biscuit', 'Doodle', 'Pebble', 'Mango'],
};
export const MODES = ['clock', 'pest'];
export const MODE_INFO = {
  // 2026-12-09 (mykee: "the instructions should be easy ... crystal clear"): plain words, one idea a line, the goal last
  // 2026-12-09 13:29 (mykee): Race the Clock becomes Lockdown: a short clock, doors that slam shut, one egg opens them all
  clock: { name: 'Lockdown', line: 'Beat the clock before the doors lock you in', team: true,
    rules: ['Turn your rings to roll eggs into your nest', 'No egg for a while? The doors slam shut', 'Any egg home: +5 seconds and every door bursts open'],
    goal: 'Save 20 eggs together for 3 stars' }, // (\u00a0 kept out: the lines wrap on their own)
  pest: { name: 'Pest Swap', line: 'Save eggs and send chicks to mess up your friend', team: false,
    rules: ['Turn your rings to roll eggs into your nest', 'Each egg earns a chick, every 2 eggs a snake: send them over', 'Something coming at you? Tap it to send it back'],
    goal: 'First to save 6 eggs wins' },
};
export const PEST_INFO = {
  villain: { name: 'Snake', line: 'It raids your eggs' },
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
  (forged || []).forEach((L, k) => { if (L && !L.rule && !(L.twist && L.twist.rule) && !L.boss && !L.bossFight && !L.water) out.push(FORGE0 + k); });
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
export function clockNew() { return { left: COOP.clock.start, eggs: 0, over: false, added: 0, last: [-99, -99], syncs: 0, shut: 0, quiet: 0, acc: 0, fire: 0, recent: [], slams: 0, bursts: 0, fires: 0, mine: [0, 0], relays: 0, relayed: 0 }; }
// one step: the clock runs (not while on fire); with no egg home for a while one more door shuts on each side
// -> the event of this step: 'slam' (a door shut) or null
export function clockTick(C, dt) {
  if (C.over) return null;
  const K = COOP.clock;
  const burn = Math.min(C.fire, dt); C.fire -= burn; C.left = Math.max(0, C.left - (dt - burn)); // (on fire: the clock holds)
  if (C.left <= 0) { C.over = true; return null; }
  C.quiet += dt; C.acc += dt;
  const every = C.left <= K.lock.panicAt ? K.lock.panic : K.lock.every;
  if (C.fire <= 0 && C.quiet >= K.lock.every && C.acc >= every) { C.acc = 0; C.shut++; C.slams++; return 'slam'; }
  return null;
}
// the doors a vault of n doors keeps shut now (the rest stand open): the first k of its own order. Whatever the vault,
// COOP.clock.lock.steps slams lock it all (a big vault loses its doors in bigger bites)
export const clockShut = (C) => (C ? C.shut : 0);
export const doorsShut = (C, n) => (C && C.shut > 0 ? Math.min(n, Math.ceil((C.shut * n) / COOP.clock.lock.steps)) : 0);
// worth: what the egg counts for (a relay egg home: COOP.clock.relay.worth). -> relay: this egg sends a golden one across
export function clockEgg(C, i = 0, now = 0, worth = 1) {
  if (C.over) return { add: 0, together: false, relay: false };
  const K = COOP.clock, together = now - C.last[1 - i] <= K.sync;
  C.eggs += worth; C.last[i] = now; if (worth > 1) C.relayed++;
  C.mine[i]++; const relay = C.mine[i] % K.relay.every === 0; if (relay) C.relays++;
  if (together) { C.syncs++; C.last = [-99, -99]; } // (one pair counts once: neither egg pairs again)
  const add = Math.min(together ? K.together : K.add, Math.max(0, K.max - C.left));
  C.left += add; C.added += add;
  const burst = C.shut > 0; C.shut = 0; C.quiet = 0; C.acc = 0; if (burst) C.bursts++; // BURST: every door open again
  C.recent = [...C.recent.filter((t) => now - t <= K.fire.win), now];
  let fire = false;
  if (C.recent.length >= K.fire.n && C.fire <= 0) { C.fire = K.fire.hold; C.recent = []; C.fires++; fire = true; } // ON FIRE: the clock stops a moment
  return { add, together, burst, fire, relay };
}
export const clockStars = (eggs) => COOP.clock.stars.filter((s) => eggs >= s).length;

// ---- Pest Swap (mykee 10:14: "the players should access the power the moment they can get one egg into the basket";
// 10:15: "they can choose the powers or power chicks they want"): each player brings two chicks; every egg home is one
// power (two for the one behind), held two at most; a sent chick can be bounced back by a tap, back and forth, each flight
// quicker; a hit player is safe a moment; a tie at the bell plays on to the golden egg.
export function pestNew(picks = [['freeze', 'tornado'], ['thunder', 'glue']]) {
  const P = (k) => ({ eggs: 0, power: 0, picks: (picks[k] || []).slice(0, 2), immune: 0, hits: 0, bounces: 0, sent: 0, vil: 0, vilN: 0, vils: 0 });
  return { left: COOP.pest.len, p: [P(0), P(1)], over: false, winner: -1, golden: false, flying: [] };
}
export function pestEgg(S, i) {
  if (S.over) return 0;
  const K = COOP.pest, me = S.p[i], them = S.p[1 - i];
  const behind = me.eggs < them.eggs;
  me.eggs++;
  const before = me.power;
  me.power = Math.min(K.hold, me.power + (behind ? K.behind : 1));
  if (me.vil < K.vil.hold && ++me.vilN >= K.vil.every) { me.vil++; me.vilN = 0; } // (a villain every 2 eggs; the meter waits while one is held)
  if (me.eggs >= K.goal || S.golden) { S.over = true; S.winner = i; }
  return me.power - before;
}
// player i sends chick `kind` (one of their two): one power spent; it flies for COOP.pest.fly seconds, then lands
export function pestSend(S, i, kind) {
  if (S.over) return null;
  const me = S.p[i], vil = kind === 'villain';
  if (vil ? me.vil < 1 : me.power < 1 || !me.picks.includes(kind)) return null;
  if (vil) { me.vil--; me.vils++; } else { me.power--; me.sent++; }
  const F = { from: i, to: 1 - i, kind, t: 0, dur: vil ? COOP.pest.vil.fly : COOP.pest.fly, n: 0, id: (S.fid = (S.fid || 0) + 1), landed: false };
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
