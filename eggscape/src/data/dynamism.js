// THE VILLAIN DYNAMISM TABLE (0.8.19). One row per villain kind: how it moves, how long it waits, how long it warns,
// how fast it snatches, how hard it follows. Every villain sim reads its temper from here (dynOf below), and a level
// constructor reads `threat` to budget a level. docs/dynamism.md says each field, each row and how threat adds up.
//
// The owner (0.8.19): "Raccoons and other villains are not aggressive enough ... They are moving way too slow. We are not
// putting urgency in the user's mind." The pressure is the villain, never the clock: no field here touches level time.
//
// Fields (multipliers on the sim's own MEDIUM numbers, so 1 = the 0.8.18 Medium temper):
//   tempo  travel speed while it has a target (and the speed of its moves: a crank, a crossing, a hop)
//   rest   idle time between two actions while a target exists (lower = meaner)
//   tell   the visible warning before a move that can cost an egg; never under TELL_MIN seconds (fairness; a tell that
//          was already shorter, a lunge's flight, keeps its own length)
//   snatch from "egg in reach" to "egg taken" (the player's window)
//   chase  0..1 how hard it re-targets and follows when the player moves the egg away (1 = at once, across rings,
//          0 = never leaves its spot)
//   threat 1..10 the pressure it puts on a level (set by hand; checked by the hardness tables)
//   moves  what it can do (docs/dynamism.md: one line each)
// DYN_MODE scales tempo, rest, tell, snatch and chase per mode (Easy softer, never sleepy), and sets the menace engine's
// attack tokens (costly moves at once in a level) and breather (s of no new costly move after a loss): sim/menace.js.
// The pure speed-ups here are moderate on purpose (the owner: too much hardness and the player quits): the pressure is
// paced by sim/menace.js (heat from the level's progress, tokens, the breather, answers to the player's ring turns). A level may carry
// `dyn: { raccoon: { tempo: 1.2 } }`: those fields replace the row's before the mode is applied.
// No randomness: the result is a pure function of (kind, mode, level), so sims stay deterministic and the planner exact.
export const TELL_MIN = 0.45; // s

// 2026-12-11 (mykee 13:09: "make every single villain more aggressive, more powerful ... more fastness, the way they attack
// and everything ... Except for the snakes"; 13:12: "the aggressive tuning needs to be tuned even further"): every row but
// the snake's got faster (tempo), shorter rests, a shorter snatch window and a harder chase. No tell got shorter (fairness:
// what the player has learned to read stays as long as it was). The 0.8.31 rows were, tempo / rest / snatch / chase:
//   raccoon 1.4 / 0.45 / 0.7 / 1, weasel 1.4 / 0.5 / 0.7 / 1, rat 1.15 / 0.75 / 0.85 / 0.8, kits 1.3 / 0.7 / 0.8 / 1,
//   monkey 1.08 / 0.85 / 0.85 / 0.6, penguin 1.08 / 0.85 / 0.85 / 0.6, urchin 1 / 1 / 1 / 0.5, crab 1.05 / 0.9 / 0.9 / 0.7;
//   (absolute) salamander 1.15 / 0.6 / 1.3, salFrost 1.1 / 1.3 / 1.0, gecko 1.1 / 1.0 / 2.15, thornback 1.15 / 1.2 / 1.4,
//   chameleon 2.2 / 2.2, frog 1.2 / 3.2 (chase 0.85)
export const DYN = {
  // --- den and yard villains (aggroA)
  raccoon: { tempo: 1.55, rest: 0.38, tell: 0.7, snatch: 0.62, chase: 1, threat: 6, moves: ['sneak', 'climb', 'crank', 'reach', 'grab', 'shift', 'hop', 'whistle', 'catch', 'standoff'] },
  weasel: { tempo: 1.55, rest: 0.42, tell: 0.75, snatch: 0.62, chase: 1, threat: 5, moves: ['prowl', 'dart', 'stalk', 'lunge', 'pounce', 'carry', 'stash', 'standoff'] },
  rat: { tempo: 1.35, rest: 0.58, tell: 0.8, snatch: 0.75, chase: 0.95, threat: 3, moves: ['scurry', 'brace', 'roll', 'stash', 'squabble'] },
  kits: { tempo: 1.45, rest: 0.55, tell: 0.8, snatch: 0.7, chase: 1, threat: 4, moves: ['pop', 'scamper', 'climb', 'cross', 'lift', 'carry', 'lookout'] },
  monkey: { tempo: 1.3, rest: 0.65, tell: 0.85, snatch: 0.75, chase: 0.8, threat: 4, moves: ['hunt', 'aim', 'snatch', 'throw', 'coconut', 'ride', 'peel'] },
  penguin: { tempo: 1.3, rest: 0.65, tell: 1, snatch: 0.75, chase: 0.8, threat: 3, moves: ['waddle', 'windup', 'slide', 'tuck', 'shove'] },
  urchin: { tempo: 1.2, rest: 0.78, tell: 1, snatch: 0.85, chase: 0.7, threat: 3, moves: ['puff', 'roll', 'dash', 'nap'] },
  crab: { tempo: 1.2, rest: 0.75, tell: 0.9, snatch: 0.8, chase: 0.85, threat: 6, moves: ['reach', 'snap', 'pull', 'bubble', 'whirl', 'bar'] },
  owl: { tempo: 1, rest: 1, tell: 0.9, snatch: 1, chase: 0, threat: 6, moves: ['wind', 'grab', 'gearbomb'] },
  // the snake (sim.js snakeStep: its speed, its strike and its venom keep their own Medium numbers, so tempo, rest and
  // snatch stay 1; threat 3 is what menaceBudget counted for it before it had a row). tell scales the FURY rear-up (sim.js
  // FURY). fury: its patience on Medium, s shut out by the player's ring turns before it melts its way in, by temper
  // (sim.js SNAKE_BRAIN; a lone snake is a hunter), x furyK by mode (mykee 2026-12-04 08:54: "if they are furious or if
  // the user is spinning the rings and not allowing them to enter then they could use the venomous power to melt the
  // rings and force enter"). A level may carry dyn: { snake: { fury: { hunter: 12 } } }: those tempers replace the row's.
  snake: { tempo: 1, rest: 1, tell: 1, snatch: 1, chase: 1, threat: 3, moves: ['slither', 'cross', 'strike', 'prowl', 'hiss', 'fury', 'spit', 'duel', 'clash'],
    fury: { sneak: 6, hunter: 9, greedy: 11, bruiser: 13 }, furyK: { easy: 1.35, medium: 1, hard: 0.8 } },
  // --- crawlers, the frog and the volcano (aggroB). These rows are ABSOLUTE (abs: true): tempo is x the sim's hunting
  // speed, rest / tell / snatch are SECONDS; DYN_MODE_ABS scales them per mode; a level's `dyn` MULTIPLIES their fields;
  // tell never ends under TELL_MIN. (The rows above are multipliers on their sims' own Medium numbers.)
  // the lava salamander: hunts the leading egg, tongue lash in line, lava dive to a far channel, bite at the snout, breath at a wall
  salamander: { abs: true, tempo: 1.3, rest: 0.5, tell: 0.7, snatch: 1.2, chase: 1, threat: 6, moves: ['walk', 'climb', 'breath', 'lash', 'dive', 'bite', 'fireup'] },
  // the frost salamander (L28, L29): the fire one's walk and climb, an icing breath and the frost bite (no tongue, no dive)
  salFrost: { abs: true, tempo: 1.25, rest: 1.05, tell: 0.85, snatch: 0.92, chase: 0.7, threat: 4, moves: ['walk', 'climb', 'icebreath', 'frostbite'] },
  // the frost gecko (L18 boss body): walks the ring tops, icy feet, a lick freezes an egg to its ring, then a nip cracks it
  gecko: { abs: true, tempo: 1.25, rest: 0.8, tell: 1.4, snatch: 1.95, chase: 0.8, threat: 5, moves: ['rimwalk', 'icyfeet', 'lick', 'nip'] },
  // the thorn-backs (L24: Duke Quartz and Spike): drop thorns behind, hip-check at the snout, spike roll down the channel
  thornback: { abs: true, tempo: 1.3, rest: 1.0, tell: 0.9, snatch: 1.3, chase: 0.6, threat: 5, moves: ['drop', 'hip', 'roll'] },
  // the chameleon (L31, L34): orbs only; vanishes, crosses unseen, pops up by the orb, tongue
  chameleon: { abs: true, tempo: 2.5, rest: 1.8, tell: 0.6, snatch: 0.6, chase: 1, threat: 3, moves: ['ghost', 'pop', 'tongue'] },
  // the frog (L9, L49, L52): hops between channels, licks orbs, snatches an egg into its cheeks and spits it (0.8.21: chase sets how often it scoots toward the egg it watches: scoot s x 0.85 / chase; was 0.7)
  frog: { abs: true, tempo: 1.35, rest: 2.7, tell: 0.7, snatch: 0.95, chase: 0.95, threat: 4, moves: ['hop', 'lick', 'snatch', 'spit'] },
  // the volcano (lava world weather and the salamander boss's volley): bombs on marked ring sections
  volcano: { abs: true, tempo: 0.67, rest: 9, tell: 1.8, snatch: 0, chase: 0, threat: 2, moves: ['bomb', 'volley'] },
};

export const DYN_MODE = {
  easy: { tempo: 0.97, rest: 1.05, tell: 1.25, snatch: 1.08, chase: 0.95, tokens: 1, breather: 4 }, // 2026-12-11 13:00 (mykee: "the weasel is never aggressive ... tune that attacking engine for the medium as well, for easy as well ... let the users fall, let them come back"): was 0.85 / 1.35 / 1.35 / 1.3 / 0.8 / 5; 13:09-13:12 ("make every single villain more aggressive, more powerful ... more fastness"): tempo 0.95 -> 0.97 (still under Medium: Easy stays the softer mode), rest 1.15 -> 1.05, snatch 1.15 -> 1.08, chase 0.9 -> 0.95. tell stays: a warning the player has learned is never shorter
  medium: { tokens: 1, breather: 3.5 },
  hard: { tempo: 1.2, rest: 0.78, tell: 0.85, snatch: 0.85, chase: 1, tokens: 2, breather: 2.5 }, // (2026-12-11: tempo 1.12 -> 1.2, rest 0.85 -> 0.78, snatch 0.9 -> 0.85)
};
// the absolute rows' own mode scale (tokens and the breather are DYN_MODE's)
export const DYN_MODE_ABS = {
  easy: { tempo: 0.92, rest: 1.15, tell: 1.25, snatch: 1.15 }, // (2026-12-11: was 0.85 / 1.3 / 1.25 / 1.25)
  medium: {},
  hard: { tempo: 1.17, rest: 0.78, tell: 0.9, snatch: 0.85 }, // (2026-12-11: was 1.1 / 0.85 / 0.9 / 0.9)
};
const ONE = { tempo: 1, rest: 1, tell: 1, snatch: 1, chase: 1, threat: 1, moves: [] };
const SCALED = ['tempo', 'rest', 'tell', 'snatch', 'chase'];

// the temper of kind on mode, with a level's own overrides (over = level.dyn?.[kind])
export function dyn(kind, mode = 'medium', over) {
  const r = DYN[kind];
  if (r && r.abs) { // an absolute row: DYN x DYN_MODE_ABS x the level's multipliers
    const M = DYN_MODE_ABS[mode] || DYN_MODE_ABS.medium, out = { ...r };
    for (const f of ['tempo', 'rest', 'tell', 'snatch']) out[f] = r[f] * (M[f] ?? 1) * ((over && over[f]) ?? 1);
    for (const f of ['chase', 'threat']) if (over && over[f] != null) out[f] = r[f] * over[f];
    out.tell = Math.max(TELL_MIN, out.tell);
    return out;
  }
  const row = { ...ONE, ...(r || {}), ...(over || {}) }, m = DYN_MODE[mode] || {};
  for (const k of SCALED) row[k] *= m[k] ?? 1;
  row.chase = Math.min(1, Math.max(0, row.chase));
  return row;
}
// the sim's cached temper for kind (a pure function of level and mode, so it is not part of the sim's saved state)
export function dynOf(sim, kind) {
  const c = sim._dyn || (sim._dyn = {});
  return c[kind] || (c[kind] = dyn(kind, sim.mode || 'medium', sim.level && sim.level.dyn && sim.level.dyn[kind]));
}
// the row without the mode, for a sim whose own tables are already per mode (monkey, penguin, urchin, crab: their m3
// tables stay the mode's say, the row is the temper on top)
export function dynRowOf(sim, kind) {
  const c = sim._dynRow || (sim._dynRow = {});
  return c[kind] || (c[kind] = dyn(kind, 'medium', sim.level && sim.level.dyn && sim.level.dyn[kind]));
}
// a snake's FURY patience (s shut out before it spits) for its temper on mode, with the level's own tempers (level.dyn.snake.fury)
export function furyPatience(brain, mode = 'medium', level) {
  const R = DYN.snake, over = level && level.dyn && level.dyn.snake && level.dyn.snake.fury, F = { ...R.fury, ...(over || {}) };
  return (F[brain] ?? F.hunter) * (R.furyK[mode] ?? 1);
}
// a telegraph of base seconds under factor f: never under TELL_MIN (one that was already shorter keeps its length)
export const tellS = (base, f) => Math.max(Math.min(base, TELL_MIN), base * f);
