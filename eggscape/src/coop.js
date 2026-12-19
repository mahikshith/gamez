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
    relay: { every: 3, worth: 2, fly: 1.1 },
    // 2026-12-13 THE BEAM IN LOCKDOWN (mykee 07:55 "C - yes"): from each half's second vault a slow beam sweeps it (the
    // world's own kind: lava, laser, leaf, frost, eel) and each player gets one Mirror Shield a vault to stop a shot
    beam: { from: 2, warn: 1.8, fire: 0.9, rest: 0.6, every: 10, delay: 3, mirrors: 1 } }, // 2026-12-09 EGG RELAY (mykee 14:37 liked the ideas page, idea A): every third egg a player saves flies across as a golden egg into the partner's vault, worth 2 when it is home
  pest: {
    len: 90, goal: 6,
    hold: 2, // powers held at most
    behind: 2, // powers for an egg saved by the one behind (the underdog)
    immune: 3, // seconds a hit player is safe
    fly: 1.2, bounce: 0.8, flyMin: 0.5, // the chick's flight across (the target's time to bounce it back), each bounce quicker
    kinds: ['freeze', 'tornado', 'thunder', 'glue', 'laser'], // (2026-12-13 mykee 07:55 "C - yes": the laser joins: one beam shot sweeps the friend's vault)
    dur: { freeze: 3, tornado: 2, thunder: 0.6, glue: 4.5, laser: 3 }, // (2026-12-09: the twister and the glue long enough to be felt)
    // 2026-12-10 VILLAIN SWAP (mykee 07:24, idea F): every 2 eggs a player saves earn a villain (one held at most), flung
    // like a chick (it can be bounced back the same way); where it lands a snake crawls in from outside and raids the
    // eggs for `stay` s (sim time), then gives up and leaves
    vil: { every: 2, hold: 1, stay: 12, fly: 1.4 },
  },
  // 2026-12-10 MIRROR RACE (mykee 07:53: "shorter for 3 rounds with increasing difficulty ... the first round in medium
  // mode and the next two in hardmode"): both players get the same vault at the same moment; the first to clear it wins
  // the round; first to 2 rounds wins (2026-12-11: first to 3 of 5). A round lasts `len` s at most: at the bell the more eggs home wins it, a tie plays
  // on to the golden egg. A vault lost is dealt again (the same one) on that half.
  // The sabotage (mykee 08:01: "why do we have 3 egg rule ... players can move multiple eggs at the same time"): no egg
  // counts. Each player has a POWER BAR of 2 notches. It fills as the eggs make headway (every egg out one more ring, more
  // for an egg home: three eggs in one twist fill it three times as fast) and slowly on its own; the player behind fills
  // it faster. A Snake or a Wormhole costs 1 notch. Both fly across and can be tapped back, like the chicks.
  // (08:11 mykee: "lets make the snake wave seperate": it is a game of its own now, COOP.waves)
  mirror: {
    // 2026-12-11 (mykee 13:24: "rather than having 3 rounds, they would like to increase it to 5 or 6 rounds"): best of
    // five, first to 3 rounds; the first round on Medium, the rest on Hard; a round a little shorter (60 s) so five fit
    need: 3, len: 60, next: 2.4, diff: ['medium', 'hard', 'hard', 'hard', 'hard'],
    bar: { max: 2, ring: 0.2, home: 0.4, idle: 1 / 15, behind: 1.5 },
    cost: { villain: 1, worm: 1 },
    // WORMHOLE (mykee 07:56 "lets use portals for something else"): a portal opens in the rival's busiest channel for `life`
    // s and pulls; the first egg it swallows (one at most: eggs travel in groups) is gone from their vault and drops into
    // the sender's nest, a point for the round. Turning the ring keeps the eggs away from it.
    worm: { life: 6, fly: 1.2, r: 0.46 },
  },
  // 2026-12-10 SNAKE WAVES (mykee 07:58 "waves of enemies or snakes ... in the co-op", 08:11 "make the snake wave
  // seperate"): both play the same vaults (Medium); a wave of snakes hits both vaults at the same moment, each bigger than
  // the last; every egg a player saves adds a snake to the OTHER one's next wave (a few at most). After the last wave has
  // had its time, the more eggs home wins; a tie plays on to the golden egg.
  // 2026-12-11 (mykee 13:24: five rounds, not three): five waves, 18 s apart (the match about as long as four were), the
  // fourth no bigger than the third so the fifth is the big one
  waves: { n: 5, first: 6, every: 18, base: [1, 2, 3, 3, 4], extra: 2, stay: 12, gap: 1.1,
    // 2026-12-13 SABOTAGE WAVES (mykee 19:15: "new waves ... focus only on sabotage and auto sabotages. When playing coop
    // users might not have time to look at opposite users screen"): every wave also brings sabotage that lands by itself,
    // the same kinds on both vaults (fair), one after another `sgap` s apart from `sfirst` s after the snakes; every
    // `sEvery` eggs a player saves add one more to the friend's next wave (`sExtra` at most). Nobody taps anything.
    sab: [1, 1, 2, 2, 3], sfirst: 1.8, sgap: 2.8, sEvery: 2, sExtra: 1, sKinds: ['freeze', 'tornado', 'glue', 'thunder', 'laser', 'worm'] },
  // 2026-12-13 AUTO SABOTAGE (mykee 19:15): in Pest Swap and Mirror Race an earned chick, villain or card flies over by
  // itself `delay` s after it is ready (a tap still sends it sooner); it waits while the friend is safe or one is in the air
  auto: { delay: 1.6 },
  // 2026-12-13 FINISHED FIRST (mykee 19:18: "when one of the users finishes first they have to get a small booster ... so
  // they can use it next wave or level ... but dont be partial"): the same rule for both: whoever clears their Nth vault
  // before the friend clears theirs (Mirror Race: whoever clears the round's vault first) gets one free booster on their
  // next vault, never the one they brought, one held at most. The kinds take turns, the same order for both players.
  first: { kinds: ['snips', 'stone', 'sponge', 'golden', 'nest'] },
  // 2026-12-13 (mykee 19:18 "make co-op hard or tune their difficulty"; supersedes 12-09 "make co-op super easy"): a half's
  // first vault(s) on Medium, then Hard. Mirror Race keeps its own list (mirror.diff).
  diff: { clock: ['medium', 'medium', 'hard'], pest: ['medium', 'hard'], waves: ['medium', 'hard'] },
  boosts: ['stone', 'golden', 'sponge', 'nest', 'snips', 'scare'], // one each, free in co-op, on every vault they play
  names: ['Clucky', 'Sunny', 'Peep', 'Nugget', 'Waffles', 'Pip', 'Biscuit', 'Doodle', 'Pebble', 'Mango'],
};
export const MODES = ['clock', 'pest', 'mirror', 'waves'];
// the difficulty of a half's nth vault (0-based) in mode m (not Mirror Race)
export const coopDiff = (m, n) => { const L = COOP.diff[m] || ['medium']; return L[Math.min(Math.max(0, n | 0), L.length - 1)]; };
// the free booster for the one who finished first: the next kind in turn that is not the one they brought
export function firstPrize(k, own) { const K = COOP.first.kinds; for (let q = 0; q < K.length; q++) { const b = K[(k + q) % K.length]; if (b !== own) return b; } return K[0]; }
export const MODE_INFO = {
  // 2026-12-09 (mykee: "the instructions should be easy ... crystal clear"): plain words, one idea a line, the goal last
  // 2026-12-09 13:29 (mykee): Race the Clock becomes Lockdown: a short clock, doors that slam shut, one egg opens them all
  clock: { name: 'Lockdown', line: 'Beat the clock before the doors lock you in', team: true,
    rules: ['Turn your rings to roll eggs into your nest', 'No egg for a while? The doors slam shut', 'Any egg home: +5 seconds and every door bursts open'],
    goal: 'Save 20 eggs together for 3 stars' }, // (\u00a0 kept out: the lines wrap on their own)
  pest: { name: 'Pest Swap', line: 'Save eggs and send chicks to mess up your friend', team: false,
    rules: ['Turn your rings to roll eggs into your nest', 'Each egg earns a chick, every 2 eggs a villain: they fly over by themselves', 'Something coming at you? Tap it to send it back'],
    goal: 'First to save 6 eggs wins' },
  mirror: { name: 'Mirror Race', line: 'Same vault, same time: clear it first', team: false,
    rules: ['You both get the same vault: clear it first to win the round', 'Move eggs out to fill your power bar', 'A full notch sends a villain or a Wormhole by itself. Tap what comes at you to send it back'],
    goal: 'Win 3 rounds out of 5' },
  waves: { name: 'Sabotage Waves', line: 'Snakes and sabotage hit you both in waves', team: false,
    rules: ['Turn your rings to roll eggs into your nest', 'Every 18 s snakes and sabotage hit both vaults by themselves', 'Each egg you save makes your friend\'s next wave bigger'],
    goal: 'Most eggs after 5 waves wins' },
};
// 2026-12-10 THE COMIC CARDS (mykee 07:32 "the instructions should be easy to follow and should be cool", 07:54 "go ahead
// with the co-op instructions that u have shown"): one move per card, a big comic word, a moving picture, one short line;
// the last card is always WIN! with the game's goal. (pic: which moving picture, main.js coopHowPic)
// 2026-12-11 THE FIRST-TIME SHOW (mykee 13:19: "None of them read the instructions ... a 6-year-old or 12-year-old kid
// ... they could simply look at the animations and understand in a split second"): each beat is a moving scene in the
// game's own art with a big comic word and at most four small words (say). A beat with `act` waits at its moment with
// a ghost finger until a player does it ('drag': turn your ring, 'tap': tap the card or the thing flying at you); a
// beat without one plays through. The longer line stays for the screen reader of the page (line), never drawn.
export const COMIC = { // sc: the scene each card acts (main.js coopHowScene), in the game's own art
  clock: [{ word: 'SAVE!', say: 'Turn your ring', line: 'Turn your rings. Roll eggs into your nest', sc: 'save', act: 'drag' }, { word: 'HURRY!', say: 'Too slow? Locked!', line: 'No egg for a while? The doors slam shut', sc: 'hurry' }, { word: 'BURST!', say: 'Egg home: all open', line: 'Any egg home: +5 s and every door opens', sc: 'burst', act: 'drag' }],
  pest: [{ word: 'SAVE!', say: 'Turn your ring', line: 'Turn your rings. Roll eggs into your nest', sc: 'save', act: 'drag' }, { word: 'SEND!', say: 'Tap your chick', line: 'An egg home lights your chick. Tap it to send it over', sc: 'send', act: 'tap' }, { word: 'SWAT!', say: 'Tap it back!', line: 'A chick coming at you? Tap it back!', sc: 'swat', act: 'tap' }],
  mirror: [{ word: 'RACE!', say: 'Same vault. Go!', line: 'Same vault for both. Clear it first to win the round', sc: 'race', act: 'drag' }, { word: 'CHARGE!', say: 'Eggs fill the bar', line: 'Every egg you move out fills your power bar', sc: 'charge' }, { word: 'SEND!', say: 'Tap a card', line: 'Tap a card: a villain or a Wormhole hits your friend', sc: 'sendv', act: 'tap' }],
  waves: [{ word: 'SAVE!', say: 'Turn your ring', line: 'Turn your rings. Roll eggs into your nest', sc: 'save', act: 'drag' }, { word: 'WAVES!', say: 'Snakes! Turn away', line: 'Every 18 s a wave of snakes hits you. Turn them away', sc: 'waves', act: 'drag' }, { word: 'SEND!', say: 'Your eggs send snakes', line: 'Each egg you save adds a snake to your friend\'s wave', sc: 'sendw' }],
};
// the last beat's few words (WIN!) and the game's card in the setup carousel: a moving scene and a tag of a few words
export const WIN_SAY = { clock: '20 eggs: 3 stars', pest: 'First to 6 eggs', mirror: 'Win 3 rounds', waves: 'Most eggs wins' };
export const TAG = { clock: 'Beat the clock together', pest: 'Send pests. Swat back!', mirror: 'Same vault. Race!', waves: 'Waves of sabotage' };
export const PEST_INFO = {
  villain: { name: 'Snake', line: 'It raids your eggs' }, // (the card's villain: a snake or the eagle, main.js CO.vk)
  worm: { name: 'Wormhole', line: 'Keep your eggs away from it' },
  wave: { name: 'Snake Wave', line: 'Snakes are coming' }, // (Snake Waves)
  freeze: { name: 'Frost', line: 'A ring freezes' },
  tornado: { name: 'Twister', line: 'A ring spins' },
  thunder: { name: 'Thunder', line: 'Rings jam, eggs jolt' },
  glue: { name: 'Glue', line: 'Rings go slow' },
  laser: { name: 'Laser', line: 'A beam sweeps your vault' },
};

// the vaults co-op deals: road levels the player has opened, without a boss fight or a twist rule (those are one-player
// stories with their own pages), at least two eggs to save
export function coopPool(levels, unlocked) {
  const out = [];
  const n = Math.max(1, Math.min(levels.length, unlocked | 0));
  for (let i = 0; i < n; i++) {
    const L = levels[i];
    if (!L || L.bossFight || L.boss || L.rule || L.twist || L.water || L.raccoon || L.kits || (L.target | 0) < 1) continue; // (2026-12-10 no raccoon, no mama raccoon: their yard is the corner where each player's cards sit)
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
  (forged || []).forEach((L, k) => { if (L && !L.rule && !(L.twist && L.twist.rule) && !L.boss && !L.bossFight && !L.water && !L.raccoon && !L.kits) out.push(FORGE0 + k); });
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
export function pestNew(picks = [['freeze', 'tornado'], ['thunder', 'glue']], mirror = false) {
  const P = (k) => ({ eggs: 0, power: 0, picks: mirror ? [] : (picks[k] || []).slice(0, 2), immune: 0, hits: 0, bounces: 0, sent: 0, vil: 0, vilN: 0, vils: 0, worms: 0, waves: 0 });
  return { left: mirror ? Infinity : COOP.pest.len, p: [P(0), P(1)], over: false, winner: -1, golden: false, flying: [], mirror: mirror ? mirrorNew() : null };
}
export function pestEgg(S, i) {
  if (S.over || S.mirror) return 0; // (Mirror Race: the power bar, mirrorEgg)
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
  const me = S.p[i], vil = kind === 'villain', M = S.mirror;
  let dur = vil ? COOP.pest.vil.fly : COOP.pest.fly;
  if (M) { // Mirror Race: paid from the power bar
    const cost = COOP.mirror.cost[kind];
    if (!cost || !mirrorLive(M) || M.bar[i] < cost - 1e-9) return null;
    M.bar[i] -= cost; me.sent++; if (vil) me.vils++; else if (kind === 'worm') me.worms++; else me.waves++;
    dur = kind === 'worm' ? COOP.mirror.worm.fly : kind === 'wave' ? COOP.mirror.wave.fly : dur;
  } else {
    if (vil ? me.vil < 1 : me.power < 1 || !me.picks.includes(kind)) return null;
    if (vil) { me.vil--; me.vils++; } else { me.power--; me.sent++; }
  }
  const F = { from: i, to: 1 - i, kind, t: 0, dur, n: 0, id: (S.fid = (S.fid || 0) + 1), landed: false };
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

// ---- Mirror Race (the round state lives in the Pest Swap state's .mirror: the flights, the swats and the safe time are
// the same machinery)
export function mirrorNew() { return { round: 0, wins: [0, 0], eggs: [0, 0], left: COOP.mirror.len, over: false, winner: -1, between: 0, golden: false, bar: [0, 0], hist: [], steals: [0, 0], lastWin: -1 }; }
export const mirrorDiff = (M) => COOP.mirror.diff[Math.min(M ? M.round : 0, COOP.mirror.diff.length - 1)];
export const mirrorLive = (M) => !!M && !M.over && M.between <= 0;
export const mirrorCan = (M, i, kind) => mirrorLive(M) && M.bar[i] >= COOP.mirror.cost[kind] - 1e-9;
// the bar grows (the one behind in the round, or in rounds won, faster) -> whole notches gained
export function mirrorFill(M, i, amt) {
  if (!mirrorLive(M) || !(amt > 0)) return 0;
  const K = COOP.mirror.bar, behind = M.wins[i] < M.wins[1 - i] || (M.wins[i] === M.wins[1 - i] && M.eggs[i] < M.eggs[1 - i]);
  const b0 = M.bar[i]; M.bar[i] = Math.min(K.max, b0 + amt * (behind ? K.behind : 1));
  return Math.floor(M.bar[i] + 1e-9) - Math.floor(b0 + 1e-9);
}
// eggs moved out a ring (n of them, all at once if one twist did it)
export const mirrorStep = (M, i, n = 1) => mirrorFill(M, i, COOP.mirror.bar.ring * n);
// an egg home on half i (or stolen into its nest): a point for the round; on the golden egg it takes the round
export function mirrorEgg(M, i, worth = 1) {
  if (!mirrorLive(M)) return { won: false, gained: 0 };
  M.eggs[i] += worth;
  const gained = mirrorFill(M, i, COOP.mirror.bar.home * worth);
  if (M.golden) { mirrorRound(M, i); return { won: true, gained }; }
  return { won: false, gained };
}
// player w takes the round (cleared first, the bell, the golden egg): the match, or a beat before the next round
export function mirrorRound(M, w) {
  if (!mirrorLive(M) || (w !== 0 && w !== 1)) return false;
  M.hist.push({ w, eggs: M.eggs.slice() }); M.wins[w]++; M.lastWin = w; M.golden = false;
  if (M.wins[w] >= COOP.mirror.need) { M.over = true; M.winner = w; } else { M.round++; M.between = COOP.mirror.next; }
  return true;
}
// time passes -> { ev: null | 'deal' (the next round starts now) | 'bell' (time: the more eggs took it) | 'golden' (a tie:
// the next egg home takes it), gained: [notches, notches] }
export function mirrorTick(M, dt) {
  const out = { ev: null, gained: [0, 0] };
  if (M.over) return out;
  if (M.between > 0) {
    M.between -= dt;
    if (M.between <= 0) { M.between = 0; M.eggs = [0, 0]; M.left = COOP.mirror.len; out.ev = 'deal'; }
    return out;
  }
  for (let i = 0; i < 2; i++) out.gained[i] = mirrorFill(M, i, COOP.mirror.bar.idle * dt);
  if (!M.golden) {
    M.left = Math.max(0, M.left - dt);
    if (M.left <= 0) {
      if (M.eggs[0] !== M.eggs[1]) { mirrorRound(M, M.eggs[0] > M.eggs[1] ? 0 : 1); out.ev = 'bell'; }
      else { M.golden = true; out.ev = 'golden'; }
    }
  }
  return out;
}

// ---- Snake Waves
export function wavesNew(seed = 1) { const K = COOP.waves; return { t: 0, k: 0, next: K.first, add: [0, 0], sent: [0, 0], eggs: [0, 0], over: false, winner: -1, golden: false, end: K.first + (K.n - 1) * K.every + K.every, last: null, sAdd: [0, 0], sN: [0, 0], R: rng(seed), sLast: null }; }
// the sabotage of wave k (0-based) for both halves: the same kinds on each (never one kind twice running), then each
// half's extras -> [[kinds], [kinds]]
export function wavesSab(W, k) {
  const K = COOP.waves, R = W.R || (W.R = rng(7)), pick = () => { let q; do q = K.sKinds[Math.floor(R() * K.sKinds.length)]; while (q === W.sLast && K.sKinds.length > 1); W.sLast = q; return q; };
  const shared = []; for (let q = 0; q < (K.sab[k] || 0); q++) shared.push(pick());
  const out = [0, 1].map((i) => { const a = shared.slice(); for (let q = 0; q < (W.sAdd ? W.sAdd[i] : 0); q++) a.push(pick()); return a; });
  W.sAdd = [0, 0];
  return out;
}
// the sabotage half i's next wave holds (its shared share and the friend's extras)
export const wavesSabNext = (W, i) => (W.k < COOP.waves.n ? (COOP.waves.sab[W.k] || 0) + ((W.sAdd && W.sAdd[i]) || 0) : 0);
// the next wave for half i: its base size plus the snakes the other player has added
export const wavesNext = (W, i) => (W.k < COOP.waves.n ? COOP.waves.base[W.k] + W.add[i] : 0);
export const wavesLeft = (W) => Math.max(0, W.end - W.t);
// an egg home on half i: a point, and a snake more in the other one's next wave -> { added, won }
export function wavesEgg(W, i) {
  if (W.over) return { added: false, won: false };
  W.eggs[i]++;
  let added = false;
  if (W.k < COOP.waves.n && W.add[1 - i] < COOP.waves.extra) { W.add[1 - i]++; W.sent[i]++; added = true; }
  let sab = false; // (every sEvery eggs: one more sabotage in the friend's next wave)
  if (W.sAdd && W.k < COOP.waves.n && ++W.sN[i] >= COOP.waves.sEvery) { W.sN[i] = 0; if (W.sAdd[1 - i] < COOP.waves.sExtra) { W.sAdd[1 - i]++; sab = true; } }
  if (W.golden) { W.over = true; W.winner = i; return { added, sab, won: true }; }
  return { added, sab, won: false };
}
// time passes -> { ev: null | 'wave' (n: snakes for each half, k: which wave, 1-based) | 'bell' | 'golden' }
export function wavesTick(W, dt) {
  const K = COOP.waves;
  if (W.over) return { ev: null };
  if (!W.golden) W.t += dt;
  if (W.k < K.n && W.t >= W.next) {
    const n = [K.base[W.k] + W.add[0], K.base[W.k] + W.add[1]], sab = wavesSab(W, W.k);
    W.add = [0, 0]; W.k++; W.next += K.every; W.last = { n, t: W.t, sab };
    return { ev: 'wave', n, k: W.k, sab };
  }
  if (!W.golden && W.t >= W.end) {
    if (W.eggs[0] !== W.eggs[1]) { W.over = true; W.winner = W.eggs[0] > W.eggs[1] ? 0 : 1; return { ev: 'bell' }; }
    W.golden = true; return { ev: 'golden' };
  }
  return { ev: null };
}
