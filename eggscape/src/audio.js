/*
 * Eggscape audio: every sound is synthesized with WebAudio (no audio files).
 *
 *   import { audio } from './audio.js';
 *   audio.unlock();                 // on first user gesture
 *   audio.play('egg_bump', { intensity: 0.7, pan: -0.3 });
 *   audio.music({ root: 'C', scale: 'major', bpm: 112, mood: 'farm' });
 *
 * Signal flow
 *   voices -> [ui | world -> worldFilter(underwater)] -> sfx(toggle) ----\
 *   ring ticks + ring creak -> tick bus (ducked under hero SFX) -> world  |
 *   sfx sends -> sfxVerb (short, low) ---------------------------------> master -> phone master -> limiter -> soft clip -> out
 *   music instances (crossfaded) -> duck -> musicBus(-12 dB, toggle) --/
 *
 * Phone master (tuned for small phone speakers, which play almost nothing below ~150 Hz):
 *   high-pass 125 Hz (24 dB/oct) + a "presence" exciter that rebuilds bass notes as their upper harmonics
 *   (an octave-up rectifier on the 60-250 Hz band, so a bass line still reads), a +3 dB lift at 3 kHz,
 *   then a tight limiter (+4 dB drive into -6 dBFS, 1 ms attack) and the soft clip.
 *
 * Mix hierarchy: hero beats (egg saved / cracked / broken, star, combo, win, fail, unlock, power pickup,
 * strike launch / hit, the rooster's crow, UI tap) are short, dry and loud, and briefly duck the ring ticks,
 * the ring creak and the music. Ring ticks are rate-limited and quiet.
 *
 * createAudioEngine(ctx) builds an independent engine on any BaseAudioContext
 * (OfflineAudioContext included); tools/audio/render.mjs uses it to render WAVs.
 * Every public method is wrapped so it never throws.
 */

const MAX_VOICES = 24;
const MERGE_WINDOW = 0.03;      // s: same-name plays inside this window merge
const MUSIC_BUS_DB = -12;       // music fader relative to the SFX fader (both feed the limiter)
const MUSIC_TRIM_DB = -7;       // loop trim: with the bass moved up where a phone plays it, -7 dB keeps the music ~8 dB under the hero SFX in the phone band (qa/sound/after.md)
const RING_TICK_GAP = 0.085;    // s: at most ~12 ring ticks a second, however many rings turn (and softer when that fast)
const HERO_DUCK = 0.35;         // ring ticks / creak gain while a hero SFX sounds
const HERO_HOLD = 0.35;         // s: how long a hero SFX holds that duck
const XFADE = 1.0;              // s: music crossfade
const LOOKAHEAD = 0.25;         // s: music scheduler horizon
const TICK_MS = 50;
const CEILING = 0.87;           // soft-clip ceiling, about -1.2 dBFS
const POST_DB = 3.4;            // DynamicsCompressor auto make-up gain for the limiter settings below (cancelled)

export const SFX_NAMES = [
  'ui_tap', 'ui_back', 'ui_open', 'grab', 'release',
  'egg_bump', 'egg_crack', 'egg_break', 'egg_save', 'combo',
  'star', 'level_win', 'level_fail', 'unlock', 'treasure_open',
  'thorn_hit', 'thorn_snap', 'fire_ignite', 'fire_burn', 'steel_on', 'steel_clang',
  'bubble_on', 'bubble_pop', 'twin_hatch', 'portal_enter', 'portal_exit',
  'bomb_fuse', 'bomb_explode', 'glass_crack', 'glass_break', 'rock_hit', 'wood_break',
  'splash', 'lava_sizzle', 'thunder', 'wind_gust', 'motor_tick', 'rewind', 'score_tick', 'countdown', 'squish',
  'hen_hop', 'hen_land', 'flap', 'cluck', 'confetti', 'tada', 'cheer_up', // the hen's win/fail routines (render/cheer.js)
  'slot_lever', 'slot_spin', 'slot_tick', 'slot_stop', 'slot_win', 'slot_miss', // 0.8.15: the Lucky Spin's machine
  'ring_tick', 'egg_land', 'near_miss', 'hud_pop', // game feel: ring detents, weighty landings, a close shave, a prize reaching the HUD
  'power_pickup', 'strike_launch', 'strike_hit', 'crow', // hero beats: an orb taken, Chick Strike, the rooster ally
  'wing_bat', 'decoy_peep', 'goose_honk', 'power_use', // the hen bats the strike chick off her wing, the decoy, the goose ally, a power waking up
  // villain voices: each family gets a signature, so you can hear who is acting without looking
  'snake_hiss', 'snake_strike', 'eagle_screech', 'eagle_dive', 'rat_squeak', 'weasel_chitter', 'weasel_snicker', 'weasel_sniff', 'weasel_yelp', 'tongue_lick', 'fire_breath',
  'gecko_chirp', 'frost_lick', 'sal_call', 'sal_charge', 'sal_breath', 'sal_yelp', 'sal_huff', 'ember_hiss',
  'crab_snap', 'ink_squirt', 'gator_snap', 'gear_whir', 'mosquito', 'jelly_zap', 'puff_swell', 'creature_hurt', 'stun_stars',
  'boss_roar', 'boss_slam',
  'beam_charge', 'beam_fire', 'mirror_ping', // 2026-12-12 the sweeping beam: its charge, the shot (a thunder crack into a buzzing roar), the Mirror Shield's bounce
];
// Hero beats: short, dry, on top of everything; playing one ducks the ring ticks / creak and dips the music.
const HERO = new Set(['egg_save', 'egg_crack', 'egg_break', 'star', 'combo', 'level_win', 'level_fail', 'unlock', 'treasure_open',
  'power_pickup', 'strike_launch', 'strike_hit', 'crow', 'boss_slam']);

export const MATERIALS = ['wood', 'stone', 'ice', 'mushroom', 'glass', 'metal', 'coral', 'vine', 'cloud', 'obsidian', 'bone', 'gold'];

// Sounds that are interface/feedback, not world events: they bypass the underwater filter.
const UI_SOUNDS = new Set(['power_pickup', 'hud_pop', 'ui_tap', 'ui_back', 'ui_open', 'combo', 'star', 'level_win', 'level_fail', 'unlock', 'treasure_open', 'score_tick', 'countdown', 'egg_save', 'rewind',
  'hen_hop', 'hen_land', 'flap', 'cluck', 'confetti', 'tada', 'cheer_up', 'slot_lever', 'slot_spin', 'slot_tick', 'slot_stop', 'slot_win', 'slot_miss']);
// Random pitch spread per sound (fraction). Musical stings stay in tune.
const PITCH_VAR = {
  slot_lever: 0.02, slot_spin: 0, slot_tick: 0.03, slot_stop: 0, slot_win: 0, slot_miss: 0,
  ui_tap: 0.015, ring_tick: 0.02, hud_pop: 0, ui_back: 0.01, ui_open: 0.01, score_tick: 0.004, countdown: 0,
  egg_save: 0, combo: 0, star: 0, level_win: 0, level_fail: 0, unlock: 0, treasure_open: 0, rewind: 0.02, tada: 0, cheer_up: 0, cluck: 0.06,
  power_pickup: 0, strike_launch: 0.02, strike_hit: 0.02, crow: 0.02, egg_crack: 0.03, egg_break: 0.02,
  rat_squeak: 0.1, weasel_chitter: 0.07, weasel_snicker: 0.06, weasel_sniff: 0.05, weasel_yelp: 0.08, snake_hiss: 0.05, eagle_screech: 0.05, goose_honk: 0.05, decoy_peep: 0.08, creature_hurt: 0.08, gecko_chirp: 0.08, sal_yelp: 0.08, sal_call: 0.3,
};
const DEFAULT_PITCH_VAR = 0.03;
// Per-sound loudness trim (linear), from the render.mjs level analysis.
// The hero beats were redesigned for phone speakers and carry their own levels (1 here).
const SFX_GAIN = {
  ui_back: 1.2, ui_open: 1.2, ring_tick: 0.5, score_tick: 0.8, strike_launch: 1.8,
  eagle_screech: 0.5, creature_hurt: 0.55, boss_roar: 0.75, goose_honk: 0.8, weasel_chitter: 0.8, weasel_yelp: 0.55, weasel_snicker: 0.9, mosquito: 1.5, // voices sit under the hero beats
  thorn_hit: 1.6, bubble_on: 1.6, twin_hatch: 1.4,
  wind_gust: 2.4, rewind: 2.1, bomb_fuse: 0.7, fire_burn: 1.3,
  hen_hop: 1.6, hen_land: 1.8, flap: 2.6, confetti: 2, cluck: 1.4,
  // the versions before 2026-11-20, kept for the Sound Board's OLD buttons
  ring_tick_old: 0.5, creature_hurt_old: 0.55, boss_roar_old: 0.75, portal_enter_old: 1.5, portal_exit_old: 1.8, hen_hop_old: 2.4,
};

// Surface materials: f/r/d = modal knock (base Hz, partial ratios, decay s), n/nf/nq = contact noise,
// cr = stick-slip creak rate range (Hz), bp/q = creak resonances, cl = creak level,
// ru/rt/rf/rl = grind/rumble noise colour, filter type, freq, level.
const MAT = {
  wood:     { lv: 0.26, f: 380, r: [1, 2.64, 4.2], d: 0.07, n: 0.5, nf: 1600, nq: 1.2, cr: [16, 40], bp: [520, 1150], q: 9, cl: 0.5, ru: 'brown', rt: 'lowpass', rf: 320, rl: 0.35 },
  stone:    { lv: 0.38, f: 240, r: [1, 1.93, 3.2], d: 0.04, n: 0.8, nf: 900, nq: 0.8, cr: [9, 20], bp: [300, 700], q: 4, cl: 0.2, ru: 'brown', rt: 'lowpass', rf: 230, rl: 0.8 },
  ice:      { lv: 0.83, f: 1500, r: [1, 2.9, 5.1], d: 0.12, n: 0.3, nf: 5000, nq: 1.5, cr: [30, 70], bp: [1900, 3100], q: 14, cl: 0.22, ru: 'white', rt: 'highpass', rf: 4500, rl: 0.1 },
  mushroom: { lv: 0.28, f: 170, r: [1, 1.5, 2.2], d: 0.14, n: 0.15, nf: 500, nq: 1, bend: 1, cr: [8, 20], bp: [260, 520], q: 5, cl: 0.45, ru: 'brown', rt: 'lowpass', rf: 200, rl: 0.25 },
  glass:    { lv: 1.6, f: 2100, r: [1, 2.32, 4.25, 6.63], d: 0.22, n: 0.2, nf: 6000, nq: 2, cr: [40, 90], bp: [2600, 3900], q: 22, cl: 0.14, ru: 'white', rt: 'highpass', rf: 6000, rl: 0.05 },
  metal:    { lv: 0.42, f: 560, r: [1, 2.756, 5.404, 8.933], d: 0.4, n: 0.25, nf: 3000, nq: 2, cr: [45, 95], bp: [880, 1460], q: 16, cl: 0.28, ru: 'pink', rt: 'bandpass', rf: 1800, rl: 0.18 },
  coral:    { lv: 0.42, f: 760, r: [1, 2.2, 3.7], d: 0.06, n: 0.7, nf: 2800, nq: 1, cr: [20, 50], bp: [900, 1700], q: 6, cl: 0.25, ru: 'pink', rt: 'bandpass', rf: 1400, rl: 0.35 },
  vine:     { lv: 0.29, f: 230, r: [1, 2.1, 3.3], d: 0.06, n: 0.4, nf: 1100, nq: 1, cr: [12, 30], bp: [420, 900], q: 6, cl: 0.4, ru: 'brown', rt: 'lowpass', rf: 500, rl: 0.3 },
  cloud:    { lv: 4.0, f: 300, r: [1, 1.7], d: 0.05, n: 0.7, nf: 600, nq: 0.6, cr: [0, 0], bp: [500, 900], q: 1, cl: 0, ru: 'pink', rt: 'bandpass', rf: 700, rl: 0.45 },
  obsidian: { lv: 0.53, f: 920, r: [1, 2.45, 4.6], d: 0.1, n: 0.35, nf: 3800, nq: 1.4, cr: [14, 34], bp: [700, 1500], q: 10, cl: 0.25, ru: 'brown', rt: 'lowpass', rf: 260, rl: 0.6 },
  bone:     { lv: 0.41, f: 1050, r: [1, 2.1, 3.9], d: 0.045, n: 0.5, nf: 3200, nq: 1.2, cr: [22, 55], bp: [850, 1900], q: 11, cl: 0.33, ru: 'pink', rt: 'bandpass', rf: 900, rl: 0.15 },
  gold:     { lv: 0.68, f: 820, r: [1, 2.756, 5.404], d: 0.45, n: 0.2, nf: 4000, nq: 2, cr: [40, 85], bp: [1300, 2200], q: 18, cl: 0.24, ru: 'pink', rt: 'bandpass', rf: 2400, rl: 0.12 },
};

// ---------------------------------------------------------------- music theory
const NOTE = { C: 0, 'C#': 1, DB: 1, D: 2, 'D#': 3, EB: 3, E: 4, F: 5, 'F#': 6, GB: 6, G: 7, 'G#': 8, AB: 8, A: 9, 'A#': 10, BB: 10, B: 11 };
const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10], lydian: [0, 2, 4, 6, 7, 9, 11], pentatonic: [0, 2, 4, 7, 9],
  // for the composed tunes
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11], phrygianDominant: [0, 1, 4, 5, 7, 8, 10], doubleHarmonic: [0, 1, 4, 5, 7, 8, 11], mixolydian: [0, 2, 4, 5, 7, 9, 10],
};
const PENT = new Set([0, 2, 4, 7, 9]);

// Rhythm templates (onset steps within a 16-step bar)
const RH = {
  bouncy: [[0, 3, 6, 8, 10, 12], [0, 2, 4, 6, 8, 11, 14], [0, 4, 6, 8, 12], [0, 3, 4, 7, 8, 12, 14], [0, 2, 3, 6, 8, 12]],
  sparse: [[0, 6, 8], [0, 8, 12], [2, 8], [0, 10], [0, 4, 12]],
  flowing: [[0, 6, 12], [0, 4, 8, 12], [0, 8, 10], [0, 3, 8, 12], [0, 6, 8, 14]],
  driving: [[0, 2, 4, 6, 8, 10, 12, 14], [0, 3, 6, 8, 11, 14], [0, 4, 8, 10, 12], [0, 2, 3, 6, 8, 10, 12]],
  groove: [[0, 3, 6, 10, 12], [2, 5, 8, 11, 14], [0, 6, 7, 10], [0, 3, 8, 11, 13]],
};

// Mood presets. prog = chord roots as scale degrees (0-based) per section;
// bpc = bars per chord; pattern strings are 16 steps: X accent, x normal, o ghost, . rest.
// Bass tokens: R root, r ghost root, 5 fifth, 3 third, 8 octave, 7 step below, a approach to next chord, - hold.
const PRESETS = {
  happy: {
    scale: 'major', bpm: 112, trim: 1.25, swing: 0, bpc: 1, secBars: 8, form: ['A', 'A', 'B', 'A', 'C'],
    prog: { A: [0, 4, 5, 3], B: [3, 4, 0, 5], C: [5, 3, 0, 4] },
    pad: { in: ['B', 'C', 'I'], lvl: 0.035, cut: 1500, a: 0.5, r: 0.8 },
    comp: { inst: 'pluck', pat: '..x...x...x...x.', lvl: 0.065, in: ['A', 'B'] },
    bass: { inst: 'pluck', pat: 'R...5..rR...5.a.', lvl: 0.34 },
    drums: { in: ['A', 'B'], kick: 'X.......x.......', clap: '....x.......x...', shaker: 'o.x.o.x.o.x.o.xo', lvl: 0.9 },
    lead: { inst: 'marimba', alt: 'pluck', oct: 12, rh: 'bouncy', dens: 0.75, lvl: 0.2, fx: 0.18, in: ['A', 'B'] },
    verb: 0.16, delay: { steps: 3, fb: 0.25, mix: 0.5 },
  },
  calm: {
    scale: 'major', bpm: 92, trim: 0.7, swing: 0, bpc: 1, secBars: 8, form: ['A', 'B', 'A', 'C'],
    prog: { A: [0, 5, 3, 4], B: [3, 0, 4, 5], C: [3, 4, 0, 0] },
    pad: { in: ['A', 'B', 'C', 'I'], lvl: 0.03, cut: 1300, a: 0.8, r: 1.0 },
    comp: { inst: 'pluck', pat: 'x.....x...x.....', lvl: 0.05, in: ['A', 'B'] },
    bass: { inst: 'round', pat: 'R-----5-R-----5-', lvl: 0.3 },
    drums: { in: ['B'], kick: 'x.......x.......', shaker: '..o...o...o...o.', lvl: 0.7 },
    lead: { inst: 'marimba', alt: 'bell', oct: 12, rh: 'flowing', dens: 0.6, lvl: 0.18, fx: 0.22, in: ['A', 'B'] },
    verb: 0.22, delay: { steps: 3, fb: 0.3, mix: 0.5 },
  },
  adventure: {
    scale: 'dorian', bpm: 100, trim: 1.5, swing: 0.08, bpc: 1, secBars: 8, form: ['A', 'A', 'B', 'C', 'A', 'B'],
    prog: { A: [0, 6, 3, 0], B: [2, 3, 4, 3], C: [0, 3, 0, 6] },
    pad: { in: ['B', 'C', 'I'], lvl: 0.03, cut: 1300, a: 0.6, r: 0.9 },
    arp: { inst: 'pluck', pat: 'x.x.x.x.x.x.x.x.', lvl: 0.04, in: ['A', 'B'] },
    bass: { inst: 'pluck', pat: 'R.....R...5.....', lvl: 0.34 },
    drums: { in: ['A', 'B'], kick: 'X.......x..x....', rim: '....x.......x...', shaker: 'o.x.o.x.o.x.o.x.', lvl: 0.85 },
    lead: { inst: 'pluck', alt: 'bell', oct: 12, rh: 'bouncy', dens: 0.6, lvl: 0.18, fx: 0.2, in: ['A', 'B', 'C'] },
    verb: 0.2, delay: { steps: 3, fb: 0.28, mix: 0.5 },
  },
  spooky: {
    scale: 'minor', bpm: 76, trim: 1.1, swing: 0, bpc: 2, secBars: 8, form: ['A', 'B', 'A', 'C'],
    prog: { A: [0, 5, 3, 4], B: [0, 3, 5, 4], C: [5, 4, 0, 0] },
    pad: { in: ['A', 'B', 'C', 'I'], lvl: 0.045, cut: 650, a: 1.6, r: 2.0 },
    bass: { inst: 'sub', pat: 'R-------........', lvl: 0.38 },
    drums: { in: ['B'], kick: 'x..o............', lvl: 0.55 },
    lead: { inst: 'bell', alt: 'bell', oct: 12, rh: 'sparse', dens: 0.45, lvl: 0.13, fx: 0.45, in: ['A', 'B', 'C'] },
    verb: 0.38, delay: { steps: 6, fb: 0.38, mix: 0.6 },
  },
  cave: {
    scale: 'minor', bpm: 84, swing: 0, bpc: 2, secBars: 8, form: ['A', 'B', 'A', 'C'],
    prog: { A: [0, 5, 2, 6], B: [3, 5, 0, 4], C: [5, 6, 0, 0] },
    pad: { in: ['A', 'B', 'C', 'I'], lvl: 0.04, cut: 1900, a: 1.8, r: 2.2, air: true },
    arp: { inst: 'bell', pat: 'x.....x.....x...', lvl: 0.05, in: ['A', 'B', 'C'], rand: true },
    bass: { inst: 'sub', pat: 'R---------------', lvl: 0.3 },
    lead: { inst: 'bell', alt: 'marimba', oct: 12, rh: 'sparse', dens: 0.5, lvl: 0.12, fx: 0.5, in: ['A', 'B'] },
    verb: 0.45, delay: { steps: 6, fb: 0.42, mix: 0.6 },
  },
  desert: {
    scale: 'phrygian', bpm: 96, trim: 1.55, swing: 0.05, bpc: 1, secBars: 8, form: ['A', 'A', 'B', 'C'],
    prog: { A: [0, 1, 0, 6], B: [0, 6, 5, 1], C: [0, 0, 1, 0] },
    drone: { lvl: 0.04 },
    bass: { inst: 'pluck', pat: 'R.....R.R...5...', lvl: 0.3 },
    drums: { in: ['A', 'B', 'C'], dum: 'X.....x.x...x...', tek: '...x..x.....x.x.', shaker: '..o...o...o...o.', lvl: 0.8 },
    lead: { inst: 'oud', alt: 'oud', oct: 12, rh: 'flowing', dens: 0.7, lvl: 0.17, fx: 0.18, in: ['A', 'B'] },
    verb: 0.24, delay: { steps: 3, fb: 0.25, mix: 0.45 },
  },
  underwater: {
    scale: 'lydian', bpm: 88, trim: 1.1, swing: 0, bpc: 1, secBars: 8, form: ['A', 'B', 'A', 'C'],
    prog: { A: [0, 3, 5, 4], B: [5, 3, 4, 0], C: [3, 0, 3, 4] },
    filter: { f: 1100, q: 1.2, depth: 380, rate: 0.09 },
    pad: { in: ['A', 'B', 'C', 'I'], lvl: 0.035, cut: 1600, a: 1.0, r: 1.5 },
    comp: { inst: 'epiano', pat: 'x.....x...x.....', lvl: 0.07, in: ['A', 'B'] },
    arp: { inst: 'bubble', pat: 'x..x..x..x..x...', lvl: 0.04, in: ['A', 'B', 'C'], rand: true },
    bass: { inst: 'round', pat: 'R.....5...R.....', lvl: 0.34 },
    drums: { in: ['A', 'B'], shaker: '..o...o...o...o.', kick: 'x.........x.....', lvl: 0.6 },
    lead: { inst: 'vibes', alt: 'bell', oct: 12, rh: 'flowing', dens: 0.55, lvl: 0.17, fx: 0.3, in: ['A', 'B'] },
    verb: 0.36, delay: { steps: 4, fb: 0.35, mix: 0.5 },
  },
  storm: {
    scale: 'minor', bpm: 120, trim: 1.4, swing: 0, bpc: 1, secBars: 8, form: ['A', 'B', 'A', 'C'],
    prog: { A: [0, 0, 5, 6], B: [3, 3, 0, 4], C: [5, 6, 0, 0] },
    pad: { in: ['A', 'B', 'C', 'I'], lvl: 0.04, cut: 1200, a: 0.6, r: 0.8, trem: true },
    arp: { inst: 'pluck', pat: 'x.x.x.x.x.x.x.x.', lvl: 0.035, in: ['B'] },
    bass: { inst: 'saw', pat: 'R.r.R.r.R.r.R.r.', lvl: 0.26 },
    drums: { in: ['A', 'B'], kick: 'X.......X.......', hat: '..o...o...o...o.', fillTom: true, lvl: 0.85 },
    lead: { inst: 'square', alt: 'bell', oct: 12, rh: 'sparse', dens: 0.5, lvl: 0.12, fx: 0.25, in: ['A', 'C'] },
    verb: 0.3, delay: { steps: 3, fb: 0.3, mix: 0.45 },
  },
  volcano: {
    scale: 'minor', bpm: 132, trim: 0.9, swing: 0, bpc: 1, secBars: 8, form: ['A', 'A', 'B', 'C'],
    prog: { A: [0, 6, 5, 6], B: [5, 6, 0, 0], C: [0, 0, 5, 6] },
    pad: { in: ['B', 'C', 'I'], lvl: 0.035, cut: 1100, a: 0.4, r: 0.6 },
    arp: { inst: 'pluck', pat: 'x.x.x.x.x.x.x.x.', lvl: 0.035, in: ['B', 'C'] },
    bass: { inst: 'saw', pat: 'R.R.R.R5R.R.R.8.', lvl: 0.28 },
    drums: { in: ['A', 'B'], kick: 'X..x..X.X..x....', clap: '....X.......X...', hat: 'o.x.o.x.o.x.o.x.', tom: '.......x......x.', fillTom: true, lvl: 0.9 },
    lead: { inst: 'square', alt: 'square', oct: 12, rh: 'driving', dens: 0.6, lvl: 0.12, fx: 0.15, in: ['A', 'B'] },
    verb: 0.2, delay: { steps: 3, fb: 0.22, mix: 0.4 },
  },
  heist: {
    scale: 'dorian', bpm: 104, trim: 0.8, swing: 0.2, bpc: 1, secBars: 8, form: ['A', 'A', 'B', 'A', 'C'],
    prog: { A: [0, 3, 0, 3], B: [6, 2, 3, 4], C: [0, 0, 3, 3] },
    comp: { inst: 'epiano', pat: '..X...x..x....x.', lvl: 0.07, in: ['A', 'B', 'C'] },
    bass: { inst: 'round', pat: 'R..r..5.8..7..5a', lvl: 0.34 },
    drums: { in: ['A', 'B'], kick: 'X.....x...X.....', clap: '....x.......x...', hat: 'x.ox.xo.x.ox.xox', rim: '..........x....x', lvl: 0.8 },
    lead: { inst: 'vibes', alt: 'pluck', oct: 12, rh: 'groove', dens: 0.6, lvl: 0.15, fx: 0.2, in: ['A', 'B'] },
    verb: 0.2, delay: { steps: 3, fb: 0.25, mix: 0.4 },
  },
};

// First match wins, in this order (calm last: it is also the default). Every world's mood string in
// themes.js lands on a preset of its own family, e.g. 'cheerful morning' -> happy, 'hot exotic' -> desert.
const MOOD_WORDS = [
  ['happy', ['happy', 'farm', 'barn', 'orchard', 'pumpkin', 'meadow', 'sunny', 'hay', 'bouncy', 'cheerful', 'morning', 'folk', 'cozy']],
  ['cave', ['cave', 'crystal', 'frozen', 'ice', 'blizzard', 'snow', 'winter', 'airy', 'shimmer', 'wonder', 'crisp', 'dreamy']],
  ['adventure', ['adventur', 'wood', 'forest', 'bramble', 'jungle', 'ruin', 'pine', 'mushroom', 'glade', 'pirate', 'cove', 'shanty']],
  ['spooky', ['spooky', 'night', 'haunt', 'grave', 'ghost', 'creepy']],
  ['desert', ['desert', 'dune', 'pyramid', 'tomb', 'sand', 'egypt', 'exotic', 'ancient', 'hot ']],
  ['underwater', ['underwater', 'coral', 'reef', 'ocean', 'sea', 'water', 'aqua', 'floating']],
  ['storm', ['storm', 'thunder', 'sky', 'tense', 'rain']],
  ['volcano', ['volcano', 'dragon', 'lava', 'fire', 'driving', 'lair', 'urgent', 'heat', 'epic']],
  ['heist', ['heist', 'vault', 'finale', 'thief', 'clock', 'groove', 'swamp', 'blues']],
  ['calm', ['calm', 'menu', 'title', 'map', 'gentle', 'relax', 'lazy']],
];
export const MOODS = Object.keys(PRESETS);

function resolveMood(m) {
  const s = String(m || '').toLowerCase() + ' ';
  if (has(PRESETS, s.trim())) return s.trim();
  for (const [name, words] of MOOD_WORDS) for (const w of words) if (s.includes(w)) return name;
  return 'calm';
}

// Phone mix of a preset: the melody up front and dry, the accompaniment thinner, less reverb and echo.
const MIX = { lead: 1.45, leadFx: 0.55, pad: 0.55, comp: 0.7, arp: 0.55, verb: 0.5, delayMix: 0.6, delayFb: 0.8, drums: 1.0 };
const MIXED = {};
function mixedPreset(name) {
  if (MIXED[name]) return MIXED[name];
  const P = PRESETS[name], Q = { ...P };
  if (P.lead) Q.lead = { ...P.lead, lvl: P.lead.lvl * MIX.lead, fx: P.lead.fx * MIX.leadFx, in: ['A', 'B', 'C'] };
  if (P.pad) Q.pad = { ...P.pad, lvl: P.pad.lvl * MIX.pad };
  if (P.comp) Q.comp = { ...P.comp, lvl: P.comp.lvl * MIX.comp };
  if (P.arp) Q.arp = { ...P.arp, lvl: P.arp.lvl * MIX.arp, in: P.arp.in.filter((x) => x !== 'A').length ? P.arp.in.filter((x) => x !== 'A') : P.arp.in };
  if (P.drone) Q.drone = { ...P.drone, lvl: P.drone.lvl * MIX.pad };
  if (P.drums) {
    const D = { ...P.drums, lvl: P.drums.lvl * MIX.drums };
    if (D.shaker) D.shaker = D.shaker.replace(/o/g, '.');   // ghost shakers out: simpler, less hiss
    if (D.hat) D.hat = D.hat.replace(/o/g, '.') === '.'.repeat(16) ? D.hat : D.hat.replace(/o/g, '.');
    Q.drums = D;
  }
  Q.verb = P.verb * MIX.verb;
  Q.delay = { ...P.delay, mix: P.delay.mix * MIX.delayMix, fb: P.delay.fb * MIX.delayFb };
  return (MIXED[name] = Q);
}

// ---------------------------------------------------------------- composed tunes (2026-11-20, mykee: "we need a theme kind of a
// music, Angry Birds has a theme"; then: "every level the music sounds the same ... it starts very slow and then picks up").
// Every world plays a written tune, note by note: the same tune every time, so a player can hum it. All of them quote the
// main theme's hook (Chicken Strut, bars 1-2: three pecks, a leap, back down) once per 16 bars, bent into the world's
// scale, rhythm and instrument. A tune opens on a one-bar pickup fanfare with the whole band (no pad intro, no fade).
//
// Notation: one string per bar, 'chord | notes'. chord = a scale degree (0 = I), or 'a,b' for two halves of the bar.
// notes = 'degree/length' tokens in steps (a 16th; a 12-step bar is 6/8 or 3/4), 'r/len' a rest; degree 7 = the tonic an
// octave up; '#' or 'b' after the degree bends it a semitone; '!' accents, '~' softens, '@' hands the note to the answer
// voice (call and response).
const N = (...a) => a; // one note, for readability in the older tunes below
function tb(s) {
  const k = s.indexOf('|'), chs = s.slice(0, k).trim().split(',').map(Number), n = [];
  let st = 0;
  for (const tok of s.slice(k + 1).trim().split(/\s+/)) {
    const m = /^(r|-?\d+)([#b]?)([!~@]*)\/(\d+)([!~@]*)$/.exec(tok);
    if (!m) throw new Error('bad note ' + tok + ' in ' + s);
    const len = +m[4], fl = m[3] + m[5];
    if (m[1] !== 'r') n.push([st, +m[1], len, fl.includes('!') ? 1 : fl.includes('~') ? 0.62 : 0, m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0, fl.includes('@') ? 1 : 0]);
    st += len;
  }
  return { ch: chs.length > 1 ? chs : chs[0], n, len: st };
}
const tbars = (a) => a.map((b) => (typeof b === 'string' ? tb(b) : b));
// Accompaniments. bass/comp patterns: one char per step (X accent, x normal, o ghost, . rest; bass tokens R root,
// r ghost root, 5 fifth, 3 third, 8 octave, 7 step below, a approach to the next chord, - hold).
// comp.mode: 'chord' (a triad), 'arp' (one chord tone per hit, walking up and down), 'root' (root + fifth).
// d = the drum kit (first time round), d2 = the busier kit (second time round, boss levels); patterns per drum voice.
const TUNE_ACC = {
  polka: { // oom-pah: tuba on 1 and 3, banjo chops and a wood block on the off-beats
    comp: { inst: 'banjo', pat: '..x...x...x...x.', lvl: 0.05 },
    bass: { inst: 'tuba', pat: 'R...5...R...5...', lvl: 0.3 },
    d: { kick: 'X.......x.......', snare: '....x.......x...', shaker: 'x.x.x.x.x.x.x.x.', block: '..x...x...x...x.' },
    d2: { kick: 'X...x...X...x...', snare: '....x.......x..x', hat: 'x.x.x.x.x.x.x.x.', block: '..x...x...x...x.', clap: '....x.......x...' }, lvl: 0.85,
  },
  barnyard: { // the Farm on a fiddle: walking bass, stomp and clap
    comp: { inst: 'pizz', pat: '..x...x...x...x.', lvl: 0.05 },
    bass: { inst: 'pluck', pat: 'R...3...5...a...', lvl: 0.36 },
    d: { stomp: 'X.......X.......', clap: '....x.......x...', shaker: 'x.x.x.x.x.x.x.x.' },
    d2: { stomp: 'X...x...X...x...', clap: '....x.......x...', shaker: 'xxx.xxx.xxx.xxx.', block: '...x.......x....' }, lvl: 0.85,
  },
  skip: { // light and bright for the whistle: a skipping bass, shaker and rim
    comp: { inst: 'harp', pat: 'x.x.x.x.x.x.x.x.', lvl: 0.045, mode: 'arp' },
    bass: { inst: 'round', pat: 'R..r..5.R..r..a.', lvl: 0.34 },
    d: { kick: 'X......xX.......', rim: '....x.......x...', shaker: 'x.x.x.x.x.x.x.x.' },
    d2: { kick: 'X......xX.....x.', snare: '....x.......x...', shaker: 'xxxxxxxxxxxxxxxx', block: '..x...x...x...x.' }, lvl: 0.85,
  },
  squeeze: { // the accordion's polka: tuba, accordion chords on the off-beats, a snare
    comp: { inst: 'accordion', pat: '..x...x...x...x.', lvl: 0.04 },
    bass: { inst: 'tuba', pat: 'R...5...R...3...', lvl: 0.36 },
    d: { kick: 'X.......X.......', snare: '....x.......x...', shaker: 'x.x.x.x.x.x.x.x.' },
    d2: { kick: 'X...x...X...x...', snare: '....x.......x.xx', hat: 'x.x.x.x.x.x.x.x.', block: '..x...x...x...x.' }, lvl: 0.85,
  },
  bigband: { // the whole farm band: brass chords, tuba, snare and cymbals
    comp: { inst: 'brass', pat: '..x...x...x...x.', lvl: 0.04 },
    bass: { inst: 'tuba', pat: 'R...5...R.5.a...', lvl: 0.38 },
    d: { kick: 'X...x...X...x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', block: '..x...x...x...x.' },
    d2: { kick: 'X...x...X...x...', snare: '....x..x....x.xx', hat: 'xxxxxxxxxxxxxxxx', crash: 'X...............' }, lvl: 0.85,
  },
  hoedown: { // stomp-clap and a walking bass under a fiddle
    comp: { inst: 'banjo', pat: '..x...x...x...x.', lvl: 0.045 },
    bass: { inst: 'pluck', pat: 'R...3...5...3...', lvl: 0.38 },
    d: { stomp: 'X.......X.......', clap: '....x.......x...', shaker: '..x...x...x...x.' },
    d2: { stomp: 'X...X...X...X...', clap: '....x.......x...', shaker: 'x.x.x.x.x.x.x.x.', block: '.......x.......x' }, lvl: 0.9,
  },
  swing: { // pizzicato walking bass, brushes, soft pizz chords on 2 and 4
    comp: { inst: 'pizz', pat: '....x.......x...', lvl: 0.05 },
    bass: { inst: 'upright', pat: 'R...3...5...a...', lvl: 0.4 },
    d: { kick: 'x.......x.......', brush: '....x.......x...', hat: 'x..xx..xx..xx..x' },
    d2: { kick: 'x.......x.....x.', brush: '..x.x...x.x.x...', hat: 'x.xxx.xxx.xxx.xx', snap: '....x.......x...' }, lvl: 0.8,
  },
  tiptoe: { // staccato low strings on the eighths, a wood block, a soft tick
    comp: { inst: 'celesta', pat: 'x.......x.......', lvl: 0.035, mode: 'arp' },
    bass: { inst: 'upright', pat: 'R.r.5.r.R.r.5.r.', lvl: 0.36 },
    d: { block: '..x...x...x...x.', kick: 'x.......x.......', tick: 'x...x...x...x...' },
    d2: { block: '..x...x...x.x.x.', kick: 'x.....x.x.......', tick: 'x.x.x.x.x.x.x.x.', snare: '....x.......x...' }, lvl: 0.85,
  },
  jig: { // 6/8: bodhran, a drone of root and fifth, bass on the two dotted beats
    comp: { inst: 'harp', pat: 'x.x.x.x.x.x.', lvl: 0.035, mode: 'arp' }, drone: { lvl: 0.022 },
    bass: { inst: 'round', pat: 'R.....5.....', lvl: 0.34 },
    d: { bodhran: 'X...x.X...x.', shaker: '..x...x...x.' },
    d2: { bodhran: 'X.x.x.X.x.x.', shaker: 'x.x.x.x.x.x.', rim: '......x.....' }, lvl: 0.9,
  },
  glade: { // soft off-beat plucks, a round bass, a shaker
    comp: { inst: 'pluck', pat: '..x...x...x...x.', lvl: 0.04 },
    bass: { inst: 'round', pat: 'R.....5.R.....5.', lvl: 0.24 },
    d: { kick: 'X.......x.......', rim: '......x.......x.', shaker: 'x.x.x.x.x.x.x.x.' },
    d2: { kick: 'X.....x.x.......', rim: '..x...x...x...x.', shaker: 'xxxxxxxxxxxxxxxx', block: '.......x.......x' }, lvl: 0.8,
  },
  waltz: { // 3/4: bass on one, harp arpeggios, a sleigh-bell sparkle on two and three
    comp: { inst: 'harp', pat: 'x.x.x.x.x.x.', lvl: 0.04, mode: 'arp' },
    bass: { inst: 'round', pat: 'R...........', lvl: 0.34 },
    d: { kick: 'x...........', sleigh: '....x...x...' },
    d2: { kick: 'x...........', sleigh: '....x.x.x.x.', tick: '..x...x...x.' }, lvl: 0.8,
  },
  shimmer: { // a pulsing arpeggio bass, kick on the beat, hats
    comp: { inst: 'bell', pat: 'x.......x.......', lvl: 0.03, mode: 'arp' },
    bass: { inst: 'saw', pat: 'R.R.8.R.R.R.8.R.', lvl: 0.26 },
    d: { kick: 'X...x...X...x...', hat: '..x...x...x...x.', clap: '....x.......x...' },
    d2: { kick: 'X...x...X...x...', hat: 'x.xxx.xxx.xxx.xx', clap: '....x.......x...', rim: '..x.......x.....' }, lvl: 0.8,
  },
  caravan: { // dum-tek hand drums and a plucked bass, a low drone
    comp: { inst: 'pluck', pat: '..x.....x.x.....', lvl: 0.035, mode: 'root' }, drone: { lvl: 0.02 },
    bass: { inst: 'pluck', pat: 'R.....R.R...5...', lvl: 0.34 },
    d: { dum: 'X.....x.x.......', tek: '...x..x.....x.x.', shaker: '..x...x...x...x.' },
    d2: { dum: 'X.....x.x...x...', tek: '..xx..x..x..x.xx', shaker: 'x.x.x.x.x.x.x.x.' }, lvl: 0.9,
  },
  gallop: { // sleigh bells and a galloping bass
    comp: { inst: 'accordion', pat: '....x.......x...', lvl: 0.035 },
    bass: { inst: 'pluck', pat: 'R.RRR.RRR.RRR.RR', lvl: 0.32 },
    d: { kick: 'X.......X.......', snare: '....x.......x...', sleigh: 'x.xxx.xxx.xxx.xx' },
    d2: { kick: 'X...X...X...X...', snare: '....x.......x.xx', sleigh: 'xxxxxxxxxxxxxxxx', crash: 'X...............' }, lvl: 0.85,
  },
  jungle: { // toms and a shaker under the call and response
    comp: { inst: 'kalimba', pat: '..x.....x.x.....', lvl: 0.04, mode: 'arp' },
    bass: { inst: 'round', pat: 'R..R..5.R..R..a.', lvl: 0.2 },
    d: { tom: 'x.....x...x.....', kick: 'X.......X.......', shaker: 'x.xxx.xxx.xxx.xx' },
    d2: { tom: 'x..x..x...x.x.x.', kick: 'X..x....X..x....', shaker: 'xxxxxxxxxxxxxxxx', rim: '....x.......x...' }, lvl: 0.9,
  },
  charmer: { // a frame drum and a drone under the reed
    comp: { inst: 'pluck', pat: 'x.......x.......', lvl: 0.03, mode: 'root' }, drone: { lvl: 0.028 },
    bass: { inst: 'round', pat: 'R.......R...5...', lvl: 0.32 },
    d: { dum: 'X.......x.x.....', tek: '....x.......x...', shaker: '..x...x...x...x.' },
    d2: { dum: 'X..x....x.x.....', tek: '..x.x.x...x.x.xx', shaker: 'x.x.x.x.x.x.x.x.' }, lvl: 0.9,
  },
  shanty: { // 6/8: stomps, a deep "ho!" from the crew, accordion chords
    comp: { inst: 'accordion', pat: '..x.x...x.x.', lvl: 0.035 },
    bass: { inst: 'tuba', pat: 'R.....5.....', lvl: 0.36 },
    d: { stomp: 'X.....X.....', clap: '...x.....x..', ho: 'x...........' },
    d2: { stomp: 'X..x..X..x..', clap: '...x.....x..', ho: 'x.....x.....', shaker: 'x.x.x.x.x.x.' }, lvl: 0.9,
  },
  calypso: { // syncopated bass, steel chords, bubbles for percussion
    comp: { inst: 'steel', pat: '..x..x....x..x..', lvl: 0.035 },
    bass: { inst: 'round', pat: 'R..R..5.R..R..5.', lvl: 0.24 },
    d: { kick: 'X..x....X..x....', rim: '...x..x....x..x.', shaker: 'x.x.x.x.x.x.x.x.', bub: '......x.......x.' },
    d2: { kick: 'X..x....X..x....', rim: '...x..x....x..x.', shaker: 'xxxxxxxxxxxxxxxx', bub: '..x...x...x...x.', block: 'x.......x.......' }, lvl: 0.85,
  },
  heroic: { // driving sixteenths and timpani
    comp: { inst: 'brass', pat: 'x.......x.......', lvl: 0.035 },
    bass: { inst: 'saw', pat: 'RrRrRrRrRrRr5r5r', lvl: 0.22 },
    d: { kick: 'X.......X.......', snare: '....x.......x...', timp: 'X.......x.......', hat: 'x.x.x.x.x.x.x.x.' },
    d2: { kick: 'X...X...X...X...', snare: '....x.......x.xx', timp: 'X..x..x.X.......', hat: 'xxxxxxxxxxxxxxxx', crash: 'X...............' }, lvl: 0.7,
  },
  clockwork: { // tick-tock wood blocks, a ratchet, pizzicato
    comp: { inst: 'pizz', pat: '..x...x...x...x.', lvl: 0.045 },
    bass: { inst: 'upright', pat: 'R...5...R...5...', lvl: 0.36 },
    d: { tick: 'x.......x.......', tock: '....x.......x...', kick: 'x.......x.......', ratchet: '..............x.' },
    d2: { tick: 'x...x...x...x...', tock: '..x...x...x...x.', kick: 'x.......x.......', ratchet: '......x.......x.', snare: '....x.......x...' }, lvl: 0.85,
  },
  spookwaltz: { // 3/4: a low pluck on one, glassy chords on two and three
    comp: { inst: 'celesta', pat: '....x...x...', lvl: 0.035 },
    bass: { inst: 'upright', pat: 'R...........', lvl: 0.6 },
    d: { kick: 'x...........', tick: '....x...x...' },
    d2: { kick: 'x...........', tick: '....x...x...', block: '..x.......x.' }, lvl: 0.8,
  },
  wardrum: { // big war drums and toms, a stabbing bass
    comp: { inst: 'brass', pat: 'x.....x.........', lvl: 0.035 },
    bass: { inst: 'saw', pat: 'R.R.R.R.R.R.R.8.', lvl: 0.24 },
    d: { boom: 'X.....x.X.......', tom: '......x.......x.', snare: '....x.......x...' },
    d2: { boom: 'X..x..x.X..x....', tom: '..x...x...x.x.xx', snare: '....x.......x...', crash: 'X...............' }, lvl: 0.9,
  },
  halftime: { // the dragon: half-time drums under slow brass
    comp: { inst: 'brass', pat: 'x...............', lvl: 0.04 },
    bass: { inst: 'saw', pat: 'R.......R...5...', lvl: 0.34 },
    d: { boom: 'X.........x.....', snare: '........X.......', hat: 'x.x.x.x.x.x.x.x.' },
    d2: { boom: 'X...X.....x.X...', snare: '....X.......X...', hat: 'xxxxxxxxxxxxxxxx', crash: 'X...............' }, lvl: 0.9,
  },
  heist: { // a sneaky walking bass, finger snaps on two and four
    comp: { inst: 'epiano', pat: '..x.....x..x....', lvl: 0.04 },
    bass: { inst: 'round', pat: 'R..r..5.8..7..5a', lvl: 0.24 },
    d: { kick: 'X.....x...X.....', snap: '....x.......x...', hat: 'x..xx..xx..xx..x' },
    d2: { kick: 'X.....x...X...x.', snap: '....x.......x...', hat: 'xxxxxxxxxxxxxxxx', rim: '..x.......x.....' }, lvl: 0.85,
  },
  tinker: { // the lab: a bouncy synth bass, clap, shaker and little wood blocks
    comp: { inst: 'pizz', pat: 'x..x..x.x..x..x.', lvl: 0.035, mode: 'arp' },
    bass: { inst: 'round', pat: 'R..R..R.5..5..a.', lvl: 0.22 },
    d: { kick: 'X.......X.......', clap: '....x.......x...', shaker: 'x.x.x.x.x.x.x.x.', block: '...x......x....x' },
    d2: { kick: 'X.....x.X.......', clap: '....x.......x...', shaker: 'xxxxxxxxxxxxxxxx', block: '.x.x..x...x..x.x', ratchet: '..............x.' }, lvl: 0.85,
  },
  swamp: { // a shuffle: jaw harp on the off-beats, a slow walking bass, brushes
    comp: { inst: 'jaw', pat: '..x...x...x...x.', lvl: 0.05, mode: 'one' },
    bass: { inst: 'upright', pat: 'R...5...8...5...', lvl: 0.38 },
    d: { kick: 'X.......X.......', brush: '....x.......x...', hat: 'x..xx..xx..xx..x' },
    d2: { kick: 'X.....x.X.......', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.xx', brush: '..x.......x.....' }, lvl: 0.85,
  },
  shuffle: {
    comp: { inst: 'pluck', pat: '....x.....x.x...', lvl: 0.05 },
    bass: { inst: 'tuba', pat: 'R.....r.5.....a.', lvl: 0.36 },
    d: { kick: 'X.....x.x.......', clap: '....x.......x...', hat: 'x..xx..xx..xx..x', block: '......x.......x.' }, lvl: 0.85,
  },
  bounce: {
    comp: { inst: 'pluck', pat: '..x..x....x..x..', lvl: 0.045 },
    bass: { inst: 'round', pat: 'R..r..5.R..r..a.', lvl: 0.34 },
    d: { kick: 'X......xx.......', clap: '....x.......x...', shaker: 'x.x.x.x.x.x.x.x.' }, lvl: 0.8,
  },
};
const STRUT_A1 = '0 | 9/2 9/2 9/2 11/4! 9/2 7/4';     // the hook: mi mi mi SOL, mi do
const STRUT_A2 = '4 | 8/2 8/2 8/2 10/4! 8/2 6/4';     //           re re re FA, re ti
const CAPER_A1 = { ch: 0, n: [N(0, 7, 2), N(3, 7, 1, 0.7), N(4, 9, 2), N(6, 7, 2), N(8, 11, 4, 1), N(12, 9, 2), N(14, 7, 2)] };
const CAPER_A2 = { ch: [4, 0], n: [N(0, 8, 2), N(3, 8, 1, 0.7), N(4, 9, 2), N(6, 8, 2), N(8, 7, 6)] };
const SUNNY_A1 = { ch: 0, n: [N(0, 11, 2), N(2, 14, 4, 1), N(6, 16, 2), N(8, 15, 2), N(10, 14, 2), N(12, 12, 4)] };
const SUNNY_A2 = { ch: 3, n: [N(0, 12, 2), N(2, 14, 4, 1), N(6, 17, 2), N(8, 16, 2), N(10, 14, 2), N(12, 15, 4)] };
const SUNNY_E1 = { ch: 0, n: [N(0, 11, 2), N(2, 14, 4), N(6, 16, 2), N(8, 18, 4, 1), N(12, 19, 2), N(14, 18, 2)] };
const SUNNY_E2 = { ch: [4, 0], n: [N(0, 15, 2), N(2, 13, 2), N(4, 15, 2), N(6, 16, 2), N(8, 14, 8, 1)] };
// lead = { inst, alt (second time round), lvl, fx (echo send), harm (counter line second time round: degrees, -2 = a
// third below, 7 = an octave up), oct (semitones) }. arrs = the level arrangements; a level plays arrs[(level - 1) % n].
// hook = the bars (1-based) that quote Chicken Strut's hook, for the checker.
export const TUNES = {
  // "Chicken Strut", the main theme: a pecking three-note figure and a leap, stepped down and back, over an oom-pah.
  // The Farm plays it in five arrangements, one per level: banjo in C, fiddle in D, whistle in F, accordion in G and
  // the whole band with brass in A.
  strut: {
    name: 'Chicken Strut', root: 'C', scale: 'major', bpm: 126, swing: 0, acc: 'polka', trim: 0.79, hook: [1, 2],
    lead: { inst: 'banjo', alt: 'fiddle', lvl: 0.42, fx: 0.08, harm: -2 },
    pick: '4 | 11!/4 r/4 4/2 5/2 6/2 8/2',
    cluck: { 3: '............x.x.', 7: '..............x.', 15: '............x.x.' },
    bars: [
      STRUT_A1, STRUT_A2,
      '0 | 9/2 9/2 9/2 11/4 14/4! 12/2',
      '4,0 | 11/4 10/2 8/2 7/8',
      STRUT_A1, STRUT_A2,
      '3 | 10/2 10/2 10/2 12/4! 10/2 8/4',
      '4,0 | 11/2 12/2 13/2 15/2 14/8!',
      '3 | 12/6 10/2 12/4 14/4',
      '0 | 11/6 9/2 11/4 14/4',
      '1 | 10/6 8/2 10/4 12/4',
      '4 | 11/4 11/4 11/2 12/2 13/2 15/2',
      STRUT_A1, STRUT_A2,
      '3,0 | 10/2 10/2 10/2 12/4! 11/2 9/4',
      '4,0 | 8/4 6/4 7/4 14/2! r/2',
    ],
    arrs: [
      { name: 'banjo, C' },
      { name: 'fiddle, D', tr: 2, bpm: 120, lead: { inst: 'fiddle', alt: 'banjo', lvl: 0.27, harm: -2 }, acc: 'barnyard' },
      { name: 'whistle, F', tr: 5, bpm: 124, lead: { inst: 'whistle', alt: 'accordion', lvl: 0.27, harm: -2, oct: -12 }, acc: 'skip' },
      { name: 'accordion, G', tr: -5, bpm: 128, lead: { inst: 'accordion', alt: 'whistle', lvl: 0.25, harm: -2, alto: 12 }, acc: 'squeeze' },
      { name: 'full band with brass, A', tr: -3, bpm: 132, lead: { inst: 'brass', alt: 'banjo', lvl: 0.26, harm: -2, dbl: 'banjo' }, acc: 'bigband' },
    ],
  },
  // Hay Barn: a hoedown. The fiddle saws eighth-note runs over a stomp-clap; the hook comes back in the last A. G major.
  barn: {
    name: 'Hayloft Hoedown', root: 'G', scale: 'major', bpm: 134, acc: 'hoedown', trim: 0.98, hook: [13, 14],
    lead: { inst: 'fiddle', alt: 'banjo', lvl: 0.27, fx: 0.06, harm: -2 },
    pick: '4 | 8!/4 r/4 4/2 5/2 6/2 8/2',
    bars: [
      '0 | 7/2 4/2 7/2 9/2 11/2 9/2 7/2 9/2',
      '3 | 10/2 9/2 10/2 12/2 10/4! 9/2 7/2',
      '0 | 9/2 7/2 4/2 7/2 9/2 11/2 9/2 7/2',
      '4 | 8/2 6/2 4/2 6/2 8/4! 11/2 8/2',
      '0 | 7/2 4/2 7/2 9/2 11/2 9/2 7/2 9/2',
      '3 | 10/2 9/2 10/2 12/2 10/4! 9/2 7/2',
      '0 | 9/2 7/2 4/2 7/2 9/2 11/2 9/2 7/2',
      '4,0 | 8/2 6/2 4/2 6/2 7/8!',
      '3 | 12/2 14/2 12/2 10/2 12/4! 10/2 9/2',
      '0 | 11/2 9/2 7/2 9/2 11/4! 14/4',
      '1 | 12/2 13/2 12/2 10/2 8/4! 10/2 12/2',
      '4 | 13/2 11/2 10/2 8/2 4/4! 6/2 8/2',
      '0 | 11/2 11/1 11/1 13/4! 11/2 9/2 11/2 9/2',
      '4 | 8/2 8/1 8/1 10/4! 8/2 6/2 8/2 6/2',
      '0,3 | 7/2 9/2 11/2 9/2 10/2 12/2 14/4!',
      '4 | 13/2 12/2 11/2 10/2 8/2 6/2 4/2 6/2',
    ],
  },
  // Apple Orchard: an easy swing on a tin whistle, lazy long notes and swung pickups. F major.
  orchard: {
    name: 'Orchard Swing', root: 'F', scale: 'major', bpm: 112, swing: 0.22, acc: 'swing', trim: 0.86, hook: [9, 10],
    lead: { inst: 'whistle', alt: 'vibes', lvl: 0.27, fx: 0.12, harm: -2 },
    pick: '4 | 11!/4 r/4 8/2 9/2 10/2 11/2',
    bars: [
      '0 | 9/6 7/2 9/4 11/4',
      '5 | 12/6 11/2 9/8',
      '1 | 8/6 9/2 10/4 12/4',
      '4 | 11/6 10/2 8/4 r/4',
      '0 | 9/6 7/2 9/4 11/4',
      '5 | 12/6 14/2 12/8!',
      '1,4 | 10/4 8/4 11/4 10/4',
      '0 | 9/2 8/2 7/12',
      '3 | 12/2 12/2 12/2 14/4! 12/2 10/4',
      '0 | 11/2 11/2 11/2 13/4! 11/2 9/4',
      '1 | 10/4 12/4 15/4! 12/4',
      '4 | 13/4 11/4 8/4 6/4',
      '0 | 9/6 7/2 9/4 11/4',
      '5 | 12/6 14/2 12/8!',
      '1,4 | 10/4 8/4 11/4 10/4',
      '0,4 | 7/6 r/2 11/2 10/2 8/2 6/2',
    ],
  },
  // Pumpkin Patch: a spooky-cute tiptoe on a bassoon, staccato steps in D harmonic minor.
  pumpkin: {
    name: 'Pumpkin Tiptoe', root: 'D', scale: 'harmonicMinor', bpm: 104, acc: 'tiptoe', trim: 0.78, hook: [9, 10],
    lead: { inst: 'bassoon', alt: 'celesta', lvl: 0.3, fx: 0.06, harm: -2, oct: -12, alto: 12 },
    pick: '4 | 4!/2 r/2 r/4 6/1 r/1 8/1 r/1 4/2 6/2',
    bars: [
      '0 | 4/1 r/1 7/1 r/1 9/1 r/1 7/1 r/1 4/4! r/4',
      '4 | 6/1 r/1 8/1 r/1 4/1 r/1 6/1 r/1 4/4! r/4',
      '0,3 | 4/1 r/1 7/1 r/1 9/1 r/1 11/1 r/1 10/2 9/2 7/4',
      '4 | 8/2 6/2 4/2 6/2 4/8!',
      '0 | 4/1 r/1 7/1 r/1 9/1 r/1 7/1 r/1 4/4! r/4',
      '4 | 6/1 r/1 8/1 r/1 4/1 r/1 6/1 r/1 4/4! r/4',
      '5 | 5/1 r/1 7/1 r/1 9/1 r/1 7/1 r/1 5/4! r/4',
      '4,0 | 6/2 4/2 6/2 8/2 7/8!',
      '0 | 9/1 r/1 9/1 r/1 9/1 r/1 11/3! r/1 9/1 r/1 7/3 r/1',
      '4 | 8/1 r/1 8/1 r/1 8/1 r/1 10/3! r/1 8/1 r/1 6/3 r/1',
      '3 | 10/2 12/2 14/2 12/2 10/4! 7/4',
      '4 | 11/2 10/2 8/2 6/2 4/4! r/4',
      '0 | 4/1 r/1 7/1 r/1 9/1 r/1 7/1 r/1 4/4! r/4',
      '4 | 6/1 r/1 8/1 r/1 4/1 r/1 6/1 r/1 4/4! r/4',
      '5 | 5/1 r/1 7/1 r/1 9/1 r/1 7/1 r/1 5/4! r/4',
      '4 | 6/2 4/2 6/2 8/2 4/4! 6/4',
    ],
  },
  // Bramble Woods: a forest jig in 6/8 on a tin whistle, over a bodhran and a drone. A dorian.
  bramble: {
    name: 'Bramble Jig', root: 'A', scale: 'dorian', bpm: 156, spb: 12, strong: [0, 6], acc: 'jig', trim: 0.71, hook: [9, 10],
    lead: { inst: 'whistle', alt: 'fiddle', lvl: 0.26, fx: 0.08, harm: -2 },
    pick: '4 | 11!/4 r/2 11/2 12/2 13/2',
    bars: [
      '0 | 14/2 11/2 9/2 7/2 9/2 11/2',
      '6 | 13/2 10/2 8/2 6/2 8/2 10/2',
      '0 | 14/2 11/2 9/2 11/4 12/2',
      '3 | 10/4 9/2 10/2 12/2 14/2',
      '0 | 14/2 11/2 9/2 7/2 9/2 11/2',
      '6 | 13/2 10/2 8/2 6/2 8/2 10/2',
      '0 | 14/2 15/2 16/2 14/2 11/2 9/2',
      '6,0 | 13/2 15/2 13/2 14/6!',
      '0 | 14/2 14/2 14/2 16/3! 14/1 11/2',
      '6 | 13/2 13/2 13/2 15/3! 13/1 10/2',
      '3 | 17/2 16/2 14/2 12/2 14/2 15/2',
      '4 | 15/4 13/2 11/6!',
      '0 | 14/2 11/2 9/2 7/2 9/2 11/2',
      '6 | 13/2 10/2 8/2 6/2 8/2 10/2',
      '0 | 14/2 15/2 16/2 14/2 11/2 9/2',
      '6,4 | 10/2 8/2 6/2 11/2 10/2 8/2',
    ],
  },
  // Mushroom Glade: a bouncy night tune on a kalimba, dotted rhythms, the bright lydian colour. E lydian.
  mushroom: {
    name: 'Glowcap Bounce', root: 'E', scale: 'lydian', bpm: 100, swing: 0.08, acc: 'glade', trim: 0.81, hook: [9, 10],
    lead: { inst: 'kalimba', alt: 'celesta', lvl: 0.45, fx: 0.18, harm: -2 },
    pick: '4 | 11!/4 r/4 4/2 6/2 8/2 10/2',
    bars: [
      '0 | 7/3 9/1 11/4! 9/2 7/2 4/4',
      '1 | 8/3 10/1 12/4! 10/2 8/2 5/4',
      '0 | 7/3 9/1 11/2 14/2 11/4! 9/4',
      '5 | 12/4 11/2 9/2 7/8!',
      '0 | 7/3 9/1 11/4! 9/2 7/2 4/4',
      '1 | 8/3 10/1 12/4! 10/2 8/2 5/4',
      '0 | 7/3 9/1 11/2 14/2 11/4! 9/4',
      '1,0 | 8/2 10/2 12/2 10/2 7/8!',
      '0 | 9/3 9/1 9/2 11/4! 9/2 7/4',
      '1 | 8/3 8/1 8/2 10/4! 8/2 6/4',
      '5 | 12/3 13/1 14/4! 12/2 11/2 9/4',
      '1,4 | 15/4 13/4 11/4 8/4',
      '0 | 7/3 9/1 11/4! 9/2 7/2 4/4',
      '1 | 8/3 10/1 12/4! 10/2 8/2 5/4',
      '0 | 7/3 9/1 11/2 14/2 11/4! 9/4',
      '0,4 | 7/6 r/2 11/2 10/2 9/2 8/2',
    ],
  },
  // Frozen Lake: a skating waltz in 3/4 on a celesta over harp arpeggios. D major.
  frozen: {
    name: 'Skating Waltz', root: 'D', scale: 'major', bpm: 96, spb: 12, strong: [0], acc: 'waltz', trim: 0.91, hook: [9, 10],
    lead: { inst: 'celesta', alt: 'glock', lvl: 0.4, fx: 0.16, harm: -2 },
    pick: '4 | 11!/4 8/2 10/2 13/4',
    bars: [
      '0 | 7/4 9/4 11/4',
      '0 | 14/8 11/4',
      '4 | 13/4 12/4 11/4',
      '4 | 11/8 8/4',
      '4 | 8/4 11/4 13/4',
      '4 | 15/8 13/4',
      '0 | 14/4 13/4 11/4',
      '0 | 9/8 r/4',
      '0 | 9/2 9/2 9/2 11/4! 9/2',
      '4 | 8/2 8/2 8/2 10/4! 8/2',
      '3 | 10/4 12/4 14/4',
      '4 | 13/8 r/4',
      '0 | 14/4 11/4 9/4',
      '5 | 12/8 9/4',
      '1 | 8/4 10/4 12/4',
      '4 | 11/4 8/4 6/4',
    ],
  },
  // Crystal Cave: glittering and driving, glass bells with an echo over a pulsing arpeggio bass. B minor pentatonic.
  crystal: {
    name: 'Crystal Pulse', root: 'B', scale: 'minor', pent: true, bpm: 110, acc: 'shimmer', trim: 0.76, hook: [9, 10],
    lead: { inst: 'glass', alt: 'kalimba', lvl: 0.3, fx: 0.32, harm: 7 },
    delay: { steps: 3, fb: 0.3, mix: 0.45 },
    pick: '6 | 13!/4 r/4 10/2 11/2 13/2 14/2',
    bars: [
      '0 | 11/2 9/2 7/2 9/2 11/4! 14/4',
      '5 | 14/2 11/2 9/2 7/2 9/4! 7/4',
      '2 | 9/2 11/2 13/2 11/2 16/4! 13/4',
      '6 | 13/4 10/2 13/2 17/4! 13/4',
      '0 | 11/2 9/2 7/2 9/2 11/4! 14/4',
      '5 | 14/2 11/2 9/2 7/2 9/4! 7/4',
      '2 | 9/2 11/2 13/2 11/2 16/4! 13/4',
      '6,0 | 10/2 9/2 7/2 6/2 7/8!',
      '0 | 9/2 9/2 9/2 11/4! 9/2 7/4',
      '6 | 10/2 10/2 10/2 13/4! 10/2 13/4',
      '5 | 14/2 16/2 17/4! 16/2 14/2 11/4',
      '6 | 17/4 13/4 10/4 13/4',
      '0 | 11/2 9/2 7/2 9/2 11/4! 14/4',
      '5 | 14/2 11/2 9/2 7/2 9/4! 7/4',
      '2 | 9/2 11/2 13/2 11/2 16/4! 13/4',
      '6 | 10/2 9/2 10/2 13/2 10/4! 6/4',
    ],
  },
  // Desert Dunes: a caravan on a plucked oud over dum-tek hand drums. D phrygian dominant.
  dunes: {
    name: 'Caravan', root: 'D', scale: 'phrygianDominant', bpm: 116, acc: 'caravan', trim: 1.07, hook: [9, 10],
    lead: { inst: 'oud', alt: 'shehnai', lvl: 0.32, fx: 0.1, harm: -2 },
    pick: '1 | 8!/4 r/4 10/2 9/2 8/2 9/2',
    bars: [
      '0 | 7/2 8/2 9/4! 11/4 9/2 8/2',
      '1 | 8/6 9/2 8/2 7/2 8/4',
      '0 | 11/2 12/2 11/2 9/2 11/4! 14/4',
      '6 | 13/4 12/2 11/2 13/8',
      '0 | 7/2 8/2 9/4! 11/4 9/2 8/2',
      '1 | 8/6 9/2 8/2 7/2 8/4',
      '3 | 10/2 12/2 14/4! 12/2 10/2 8/4',
      '1,0 | 8/4 9/2 8/2 7/8!',
      '0 | 9/2 9/2 9/2 11/4! 9/2 7/4',
      '1 | 8/2 8/2 8/2 10/4! 8/2 13/4',
      '0 | 14/4 13/2 12/2 11/4! 12/2 13/2',
      '1 | 15/8 12/4 10/4',
      '0 | 7/2 8/2 9/4! 11/4 9/2 8/2',
      '1 | 8/6 9/2 8/2 7/2 8/4',
      '0 | 11/2 12/2 11/2 9/2 11/4! 14/4',
      '1,0 | 8/4 9/2 8/2 7/4 6/4',
    ],
  },
  // Pine Blizzard: a sleigh gallop on brass, sleigh bells and a galloping bass. G (harmonic) minor.
  blizzard: {
    name: 'Sleigh Gallop', root: 'G', scale: 'harmonicMinor', bpm: 138, acc: 'gallop', trim: 0.82, hook: [9, 10],
    lead: { inst: 'brass', alt: 'fiddle', lvl: 0.26, fx: 0.06, harm: -2, oct: -12, alto: 12 },
    pick: '4 | 11!/4 r/4 11/2 11/1 11/1 13/2 13/2',
    bars: [
      '0 | 7/2 7/1 7/1 9/2 9/1 9/1 11/4! 9/4',
      '5 | 12/2 12/1 12/1 11/2 11/1 11/1 9/4! 7/4',
      '3 | 10/2 10/1 10/1 12/2 12/1 12/1 14/4! 12/4',
      '4 | 11/4 13/4 11/8!',
      '0 | 7/2 7/1 7/1 9/2 9/1 9/1 11/4! 9/4',
      '5 | 12/2 12/1 12/1 11/2 11/1 11/1 9/4! 7/4',
      '3,4 | 14/2 12/2 10/2 12/2 11/4! 13/4',
      '0 | 7/4 11/4 14/8!',
      '0 | 16/2 16/1 16/1 18/4! 16/2 14/2 16/2 14/2',
      '4 | 15/2 15/1 15/1 17/4! 15/2 13/2 15/2 13/2',
      '5 | 16/4 14/4 12/4 14/4',
      '4 | 15/4 13/4 11/8!',
      '0 | 7/2 7/1 7/1 9/2 9/1 9/1 11/4! 9/4',
      '5 | 12/2 12/1 12/1 11/2 11/1 11/1 9/4! 7/4',
      '3,4 | 14/2 12/2 10/2 12/2 11/4! 13/4',
      '0,4 | 14/4 11/4 13/4 11/4',
    ],
  },
  // Jungle Ruins: call and response, a marimba calls and a low marimba answers, over toms. E minor pentatonic.
  jungle: {
    name: 'Ruins Call', root: 'E', scale: 'minor', pent: true, bpm: 124, acc: 'jungle', trim: 0.7, hook: [9, 10],
    lead: { inst: 'marimba', alt: 'kalimba', answer: 'woodmarimba', lvl: 0.45, fx: 0.1, harm: 7 },
    pick: '6 | 13!/4 r/4 10/2 11/2 13/2 13/2',
    bars: [
      '0 | 7/2 9/2 11/4! 9/2@ 7/2@ 4/4@',
      '6 | 13/2 11/2 10/4! 13/2@ 10/2@ 6/4@',
      '5 | 14/2 11/2 9/4! 14/2@ 11/2@ 9/4@',
      '6,0 | 13/2 10/2 13/2 10/2 7/8!',
      '0 | 7/2 9/2 11/4! 9/2@ 7/2@ 4/4@',
      '6 | 13/2 11/2 10/4! 13/2@ 10/2@ 6/4@',
      '5 | 14/2 11/2 9/4! 14/2@ 11/2@ 9/4@',
      '3,0 | 10/2 9/2 7/2 9/2 7/8!',
      '0 | 9/2 9/2 9/2 11/4! 9/2@ 7/4@',
      '6 | 10/2 10/2 10/2 13/4! 10/2@ 6/4@',
      '3 | 14/2 14/2 17/4! 14/4 10/4',
      '6 | 13/4 11/2 10/2 13/8!',
      '0 | 7/2 9/2 11/4! 9/2@ 7/2@ 4/4@',
      '6 | 13/2 11/2 10/4! 13/2@ 10/2@ 6/4@',
      '5 | 14/2 11/2 9/4! 14/2@ 11/2@ 9/4@',
      '3,6 | 10/2 9/2 7/2 9/2 10/4! 13/4',
    ],
  },
  // Pyramid Tomb: a snake charmer on a nasal reed over a frame drum and a drone. C double harmonic.
  tomb: {
    name: 'Snake Charmer', root: 'C', scale: 'doubleHarmonic', bpm: 108, acc: 'charmer', trim: 0.78, hook: [9, 10],
    lead: { inst: 'shehnai', alt: 'oud', lvl: 0.27, fx: 0.12, harm: -2 },
    pick: '1 | 8!/4 r/4 8/2 9/2 10/2 9/2',
    bars: [
      '0 | 7/6 8/2 9/4! 8/2 7/2',
      '1 | 8/6 9/2 10/4! 9/2 8/2',
      '0 | 11/4 12/2 11/2 9/4! 8/2 9/2',
      '1,0 | 8/4 10/4 7/8!',
      '0 | 7/6 8/2 9/4! 8/2 7/2',
      '1 | 8/6 9/2 10/4! 9/2 8/2',
      '3 | 10/2 12/2 14/4! 12/2 10/2 12/4',
      '1,0 | 12/2 11/2 9/2 8/2 7/8!',
      '0 | 9/2 9/2 9/2 11/4! 9/2 7/4',
      '1 | 8/2 8/2 8/2 10/4! 8/2 13/4',
      '0 | 14/4 15/2 14/2 11/4! 12/2 11/2',
      '1 | 10/4 12/4 8/8!',
      '0 | 7/6 8/2 9/4! 8/2 7/2',
      '1 | 8/6 9/2 10/4! 9/2 8/2',
      '0 | 11/4 12/2 11/2 9/4! 8/2 9/2',
      '1 | 8/4 10/4 12/4 10/4',
    ],
  },
  // Pirate Cove: a sea shanty in 6/8 on an accordion, the crew stamping and calling "ho!". D minor.
  cove: {
    name: 'Cove Shanty', root: 'D', scale: 'minor', bpm: 144, spb: 12, strong: [0, 6], acc: 'shanty', trim: 0.71, hook: [9, 10],
    lead: { inst: 'accordion', alt: 'fiddle', lvl: 0.26, fx: 0.06, harm: -2 },
    pick: '4 | 11!/4 r/2 4/2 6/2 8/2',
    bars: [
      '0 | 4/4 7/2 7/4 9/2',
      '0 | 9/4 11/2 9/4 7/2',
      '6 | 6/4 8/2 8/4 10/2',
      '6 | 10/4 8/2 6/6!',
      '0 | 4/4 7/2 7/4 9/2',
      '0 | 11/4 12/2 11/4 9/2',
      '6 | 10/4 9/2 8/4 6/2',
      '4,0 | 8/4 6/2 7/6!',
      '0 | 9/2 9/2 9/2 11/4! 9/2',
      '6 | 8/2 8/2 8/2 10/4! 8/2',
      '2 | 13/4 14/2 13/4 11/2',
      '4 | 11/4 12/2 11/4 8/2',
      '0 | 4/4 7/2 7/4 9/2',
      '0 | 11/4 12/2 11/4 9/2',
      '6 | 10/4 9/2 8/4 6/2',
      '4 | 8/4 6/2 4/4 6/2',
    ],
  },
  // Coral Reef: a calypso on a steel drum, a syncopated bass, bubbles for percussion. Bb major.
  reef: {
    name: 'Reef Calypso', root: 'BB', scale: 'major', bpm: 104, acc: 'calypso', trim: 0.79, hook: [9, 10],
    lead: { inst: 'steel', alt: 'marimba', lvl: 0.45, fx: 0.12, harm: -2 },
    pick: '4 | 11!/4 r/4 6/2 8/2 10/2 11/2',
    bars: [
      '0 | 9/3 9/3 11/2 r/2 9/2 7/4',
      '3 | 10/3 10/3 12/2 r/2 10/2 7/4',
      '0 | 9/3 11/3 14/2 r/2 12/2 11/4',
      '4 | 11/3 10/3 8/2 6/4! 8/4',
      '0 | 9/3 9/3 11/2 r/2 9/2 7/4',
      '3 | 10/3 10/3 12/2 r/2 10/2 7/4',
      '1,4 | 8/3 10/3 12/2 11/4! 8/4',
      '0 | 9/3 8/3 7/10!',
      '0 | 9/3 9/3 9/2 11/4! 9/2 7/2',
      '4 | 8/3 8/3 8/2 11/4! 8/2 6/2',
      '5 | 12/3 14/3 16/2 r/2 14/2 12/4',
      '1,4 | 15/4 13/4 11/4 8/4',
      '0 | 9/3 9/3 11/2 r/2 9/2 7/4',
      '3 | 10/3 10/3 12/2 r/2 10/2 7/4',
      '1,4 | 8/3 10/3 12/2 11/4! 8/4',
      '0,4 | 7/6 r/2 8/2 9/2 10/2 11/2',
    ],
  },
  // Storm Peaks: a heroic gallop, brass over timpani and driving sixteenths. E (harmonic) minor.
  storm: {
    name: 'Storm Rider', root: 'E', scale: 'harmonicMinor', bpm: 150, acc: 'heroic', trim: 0.6, hook: [9, 10],
    lead: { inst: 'brass', alt: 'brass', lvl: 0.33, fx: 0.06, harm: 7, oct: -12 },
    pick: '4 | 11!/4 r/4 8/2 8/2 10/2 13/2',
    bars: [
      '0 | 7/6 7/2 11/8!',
      '5 | 12/6 11/2 9/4 7/4',
      '3 | 10/6 10/2 14/8!',
      '4 | 13/4 11/4 8/8!',
      '0 | 7/6 7/2 11/8!',
      '5 | 12/6 11/2 9/4 7/4',
      '3,4 | 10/4 12/4 13/4! 11/4',
      '0 | 14/4 11/4 7/8!',
      '0 | 9/2 9/2 9/2 11/4! 9/2 7/4',
      '4 | 8/2 8/2 8/2 10/4! 8/2 6/4',
      '5 | 12/4 14/4 16/6! 14/2',
      '4 | 15/4 13/4 11/8!',
      '0 | 7/6 7/2 11/8!',
      '5 | 12/6 11/2 9/4 7/4',
      '3,4 | 10/4 12/4 13/4! 11/4',
      '0,4 | 14/4 11/4 13/4 11/4',
    ],
  },
  // Clocktower: clockwork, a music box over pizzicato and tick-tock wood blocks. A major.
  clock: {
    name: 'Clockwork', root: 'A', scale: 'major', bpm: 120, acc: 'clockwork', trim: 0.87, hook: [9, 10],
    lead: { inst: 'musicbox', alt: 'pizz', lvl: 0.32, fx: 0.12, harm: -7 },
    pick: '4 | 11!/4 r/4 11/2 13/2 15/2 13/2',
    bars: [
      '0 | 7/2 11/2 9/2 11/2 7/2 11/2 9/2 11/2',
      '4 | 13/2 11/2 8/2 11/2 13/2 11/2 8/2 11/2',
      '3 | 10/2 14/2 12/2 14/2 10/2 14/2 12/2 14/2',
      '4 | 11/4 8/4 13/4! 11/4',
      '0 | 7/2 11/2 9/2 11/2 7/2 11/2 9/2 11/2',
      '4 | 13/2 11/2 8/2 11/2 13/2 11/2 8/2 11/2',
      '1,4 | 8/2 10/2 12/2 10/2 11/4! 13/4',
      '0 | 7/4 11/4 14/8!',
      '0 | 16/2 16/2 16/2 18/4! 16/2 14/4',
      '4 | 15/2 15/2 15/2 17/4! 15/2 13/4',
      '3 | 17/4 14/4 12/4 14/4',
      '4 | 13/2 15/2 13/2 11/2 8/8!',
      '0 | 7/2 11/2 9/2 11/2 7/2 11/2 9/2 11/2',
      '4 | 13/2 11/2 8/2 11/2 13/2 11/2 8/2 11/2',
      '1,4 | 8/2 10/2 12/2 10/2 11/4! 13/4',
      '0,4 | 14/4 11/4 13/2 11/2 8/4',
    ],
  },
  // Haunted Graveyard: a spooky waltz in 3/4, a theremin gliding over a low pluck and glassy chords. C harmonic minor.
  haunted: {
    name: 'Ghost Waltz', root: 'C', scale: 'harmonicMinor', bpm: 84, spb: 12, strong: [0], acc: 'spookwaltz', trim: 0.65, hook: [9, 10],
    lead: { inst: 'theremin', alt: 'celesta', lvl: 0.26, fx: 0.2, harm: -2 },
    pick: '4 | 11!/4 8/4 13/4',
    bars: [
      '0 | 7/4 9/4 11/4',
      '0 | 14/8 11/4',
      '4 | 13/4 11/4 8/4',
      '4 | 11/12',
      '3 | 10/4 12/4 14/4',
      '0 | 14/4 11/4 9/4',
      '4 | 13/4 12/4 11/4',
      '0 | 7/12',
      '0 | 9/2 9/2 9/2 11/4! 9/2',
      '4 | 8/2 8/2 8/2 10/4! 8/2',
      '5 | 12/4 14/4 16/4',
      '4 | 15/8 13/4',
      '0 | 14/4 11/4 9/4',
      '3 | 10/4 12/4 14/4',
      '4 | 13/4 11/4 8/4',
      '4 | 8/4 11/4 13/4',
    ],
  },
  // Volcano: war drums and a gritty lead in F phrygian, the flat second grinding against the tonic.
  volcano: {
    name: 'War Drums', root: 'F', scale: 'phrygian', bpm: 146, acc: 'wardrum', trim: 0.87, hook: [9, 10],
    lead: { inst: 'square', alt: 'brass', lvl: 0.24, fx: 0.06, harm: 7, oct: -12, alto: 0 },
    pick: '1 | 8!/4 r/4 8/2 8/2 10/2 8/2',
    bars: [
      '0 | 7/4 7/2 8/2 7/4! 4/4',
      '1 | 8/4 8/2 10/2 8/4! 5/4',
      '0 | 9/4 9/2 10/2 11/4! 9/4',
      '6 | 13/4 10/4 8/8!',
      '0 | 7/4 7/2 8/2 7/4! 4/4',
      '1 | 8/4 8/2 10/2 8/4! 5/4',
      '3 | 10/4 12/4 14/4! 12/4',
      '1,0 | 8/4 10/4 7/8!',
      '0 | 9/2 9/2 9/2 11/4! 9/2 7/4',
      '1 | 8/2 8/2 8/2 10/4! 8/2 13/4',
      '0 | 14/4 13/2 12/2 11/4! 14/4',
      '1 | 15/8 12/4 10/4',
      '0 | 7/4 7/2 8/2 7/4! 4/4',
      '1 | 8/4 8/2 10/2 8/4! 5/4',
      '3 | 10/4 12/4 14/4! 12/4',
      '1 | 8/4 10/4 12/4 13/4',
    ],
  },
  // Dragon's Lair: slow heavy brass, then the B section breaks into running eighths, then the brass again. F# minor.
  dragon: {
    name: "Dragon's Hoard", root: 'F#', scale: 'harmonicMinor', bpm: 100, acc: 'halftime', trim: 0.89, hook: [9, 10],
    lead: { inst: 'brass', alt: 'shehnai', lvl: 0.27, fx: 0.08, harm: -2, oct: -12, alto: 12 },
    pick: '4 | 11!/4 r/4 8/2 10/2 11/2 13/2',
    bars: [
      '0 | 7/8 9/8',
      '5 | 12/8 14/4 12/4',
      '3 | 10/8 12/8',
      '4 | 11/12 r/4',
      '0 | 7/8 9/8',
      '5 | 12/8 14/4 12/4',
      '3,4 | 12/8 13/8',
      '0 | 14/12 r/4',
      '0 | 9/2 9/2 9/2 11/4! 9/2 7/4',
      '4 | 8/2 8/2 8/2 10/4! 8/2 6/4',
      '5 | 12/2 14/2 16/2 14/2 12/2 11/2 12/2 14/2',
      '4 | 13/2 11/2 13/2 15/2 13/4! 11/4',
      '0 | 7/8 9/8',
      '5 | 12/8 14/4 12/4',
      '3,4 | 12/8 13/8',
      '4 | 11/4 13/4 15/4 13/4',
    ],
  },
  // The Thieves' Vault: a heist, vibes over a sneaky walking bass and finger snaps. A (harmonic) minor, swung.
  vault: {
    name: 'Vault Heist', root: 'A', scale: 'harmonicMinor', bpm: 128, swing: 0.18, acc: 'heist', trim: 0.64, hook: [9, 10],
    lead: { inst: 'vibes', alt: 'brass', lvl: 0.45, fx: 0.12, harm: -2 },
    pick: '4 | 11!/4 r/4 8/2 r/2 6/2 8/2',
    bars: [
      '0 | 7/3 r/1 7/2 9/2 11/4! 9/2 r/2',
      '5 | 12/3 r/1 11/2 9/2 7/4! r/4',
      '3 | 10/3 r/1 10/2 12/2 14/4! 12/2 r/2',
      '4 | 13/3 r/1 11/2 8/2 11/8!',
      '0 | 7/3 r/1 7/2 9/2 11/4! 9/2 r/2',
      '5 | 12/3 r/1 11/2 9/2 7/4! r/4',
      '3,4 | 14/2 12/2 10/2 12/2 13/4! 11/4',
      '0 | 14/2 r/2 11/2 r/2 7/4! r/4',
      '0 | 9/2 r/1 9/1 9/2 11/4! 9/2 7/4',
      '4 | 8/2 r/1 8/1 8/2 10/4! 8/2 6/4',
      '5 | 12/4 14/4 16/6! 14/2',
      '4 | 15/4 13/4 11/8!',
      '0 | 7/3 r/1 7/2 9/2 11/4! 9/2 r/2',
      '5 | 12/3 r/1 11/2 9/2 7/4! r/4',
      '3,4 | 14/2 12/2 10/2 12/2 13/4! 11/4',
      '0,4 | 14/2 r/2 11/2 r/2 13/2 r/2 15/4',
    ],
  },
  // Shape Lab: tinkering, a glockenspiel zig-zagging over a bouncy bass, claps and little blocks. D dorian.
  lab: {
    name: 'Tinker Lab', root: 'D', scale: 'dorian', bpm: 132, acc: 'tinker', trim: 0.64, hook: [9, 10],
    lead: { inst: 'glock', alt: 'kalimba', lvl: 0.4, fx: 0.14, harm: -2 },
    pick: '4 | 11!/4 r/4 6/2 8/2 9/2 8/2',
    bars: [
      '0 | 7/2 9/2 11/2 9/2 11/2 13/2 11/4!',
      '3 | 10/2 12/2 14/2 12/2 10/2 12/2 10/4!',
      '0 | 14/2 13/2 11/2 9/2 11/2 9/2 7/4!',
      '6 | 13/2 12/2 10/2 8/2 13/8!',
      '0 | 7/2 9/2 11/2 9/2 11/2 13/2 11/4!',
      '3 | 10/2 12/2 14/2 12/2 10/2 12/2 10/4!',
      '4 | 11/2 13/2 15/2 13/2 11/4! 8/4',
      '0 | 7/4 r/4 7/8!',
      '0 | 9/1 r/1 9/1 r/1 9/2 11/4! 9/2 7/4',
      '6 | 8/1 r/1 8/1 r/1 8/2 10/4! 8/2 6/4',
      '2 | 9/2 11/2 13/2 16/2 13/4! 11/4',
      '3 | 14/2 12/2 10/2 12/2 14/8!',
      '0 | 7/2 9/2 11/2 9/2 11/2 13/2 11/4!',
      '3 | 10/2 12/2 14/2 12/2 10/2 12/2 10/4!',
      '4 | 11/2 13/2 15/2 13/2 11/4! 8/4',
      '4 | 11/2 8/2 11/2 13/2 15/4 13/4',
    ],
  },
  // Gator Bayou: swamp blues, a bottleneck slide lead and a twanging jaw harp, shuffled. E mixolydian with blue notes.
  bayou: {
    name: 'Bayou Blues', root: 'E', scale: 'mixolydian', bpm: 92, swing: 0.3, acc: 'swamp', trim: 0.76, hook: [9, 10],
    lead: { inst: 'slide', alt: 'accordion', lvl: 0.28, fx: 0.1, harm: -2 },
    pick: '4 | 11!/4 r/4 8/2 9b/2 9/2 11/2',
    bars: [
      '0 | 7/4 9b/2 9/2 11/4! 9/4',
      '0 | 14/4 13/2 11/2 9/2 r/2 7/4',
      '3 | 10/4 12/2 13/2 12/4! 10/4',
      '0 | 9/4 7/4 4/8!',
      '3 | 10/4 12/2 10/2 14/4! 12/4',
      '0 | 11/4 9/2 7/2 11/4! 9/4',
      '4 | 11/4 13/2 11/2 8/4! 6/4',
      '0 | 7/12! r/4',
      '0 | 9/2 9/2 9/2 11/4! 9/2 7/4',
      '1 | 8/2 8/2 8/2 10/4! 8/2 13/4',
      '3 | 14/4 12/2 10/2 12/4! 14/4',
      '4 | 15/4 13/4 11/8!',
      '0 | 7/4 9b/2 9/2 11/4! 9/4',
      '0 | 14/4 13/2 11/2 9/2 r/2 7/4',
      '4 | 11/4 13/2 11/2 8/4! 6/4',
      '0,4 | 7/4 9b/2 9/2 11/4 13/4',
    ],
  },
  // The two other theme candidates from 2026-11-20 (kept for the Sound Board)
  caper: {
    name: 'Coop Caper', root: 'D', scale: 'dorian', bpm: 116, swing: 0.2, acc: 'shuffle', trim: 1.05,
    lead: { inst: 'pluck', alt: 'banjo', lvl: 0.3, fx: 0.1, harm: -2 },
    pick: { ch: 4, n: [N(0, 11, 4, 1), N(10, 4, 2), N(12, 5, 2), N(14, 6, 2)] },
    cluck: { 7: '............x.x.', 15: '..............x.' },
    bars: [
      CAPER_A1, CAPER_A2,
      { ch: 6, n: [N(0, 6, 2), N(3, 6, 1, 0.7), N(4, 8, 2), N(6, 6, 2), N(8, 10, 4, 1), N(12, 8, 2), N(14, 6, 2)] },
      { ch: [4, 0], n: [N(0, 8, 2), N(2, 9, 2), N(4, 8, 2), N(6, 6, 2), N(8, 7, 4), N(12, 11, 2, 1)] },
      CAPER_A1, CAPER_A2,
      { ch: 3, n: [N(0, 10, 2), N(3, 10, 1, 0.7), N(4, 12, 2), N(6, 10, 2), N(8, 14, 4, 1), N(12, 12, 2), N(14, 10, 2)] },
      { ch: [4, 0], n: [N(0, 11, 2), N(2, 10, 2), N(4, 9, 2), N(6, 8, 2), N(8, 7, 6)] },
      { ch: 2, n: [N(0, 9, 4), N(4, 11, 4), N(8, 13, 6)] },
      { ch: 6, n: [N(0, 13, 2), N(2, 12, 2), N(4, 11, 2), N(6, 10, 2), N(8, 8, 6)] },
      { ch: 2, n: [N(0, 9, 4), N(4, 11, 4), N(8, 13, 4), N(12, 14, 4)] },
      { ch: 4, n: [N(0, 15, 4, 1), N(4, 13, 2), N(6, 11, 2), N(8, 8, 4), N(12, 8, 3)] },
      CAPER_A1, CAPER_A2,
      { ch: 3, n: [N(0, 10, 2), N(3, 10, 1, 0.7), N(4, 12, 2), N(6, 10, 2), N(8, 14, 4, 1), N(12, 12, 2), N(14, 10, 2)] },
      { ch: [4, 0], n: [N(0, 11, 2), N(2, 10, 2), N(4, 9, 2), N(6, 8, 2), N(8, 7, 4), N(12, 14, 2, 1)] },
    ],
  },
  sunny: {
    name: 'Sunny Side Up', root: 'G', scale: 'major', bpm: 108, swing: 0.1, acc: 'bounce', trim: 1.05,
    lead: { inst: 'marimba', alt: 'banjo', lvl: 0.3, fx: 0.14, harm: -2 },
    pick: { ch: 4, n: [N(0, 8, 4, 1), N(12, 11, 2), N(14, 13, 2)] },
    bars: [
      SUNNY_A1, SUNNY_A2,
      { ch: 0, n: [N(0, 11, 2), N(2, 14, 4), N(6, 16, 2), N(8, 18, 4, 1), N(12, 16, 2), N(14, 14, 2)] },
      { ch: 4, n: [N(0, 15, 6), N(6, 13, 2), N(8, 11, 6)] },
      SUNNY_A1, SUNNY_A2, SUNNY_E1, SUNNY_E2,
      { ch: 5, n: [N(0, 12, 4), N(4, 14, 2), N(6, 16, 2), N(8, 19, 6, 1)] },
      { ch: 3, n: [N(0, 17, 4), N(4, 16, 2), N(6, 14, 2), N(8, 12, 6)] },
      { ch: 1, n: [N(0, 15, 4), N(4, 17, 2), N(6, 19, 2), N(8, 17, 4), N(12, 15, 4)] },
      { ch: 4, n: [N(0, 18, 6, 1), N(6, 17, 2), N(8, 15, 4), N(12, 13, 2), N(14, 11, 2)] },
      SUNNY_A1, SUNNY_A2, SUNNY_E1, SUNNY_E2,
    ],
  },
};
for (const T of Object.values(TUNES)) { T.bars = tbars(T.bars); if (typeof T.pick === 'string') T.pick = tb(T.pick); }
// The main theme: home screen, world map, and the reference every world quotes.
export const MAIN_THEME = { tune: 'strut' };
// One preset per tune and arrangement: the accompaniment, mix and echo the scheduler needs.
// Which arrangement a level plays: spec.arr if given, else by level number, so two levels in a row never open alike.
// A tune without its own list has two: as written, and (even levels) the lead and the other instrument swapped, a tone up.
function tuneArr(T, spec) {
  const n = T.arrs ? T.arrs.length : 2;
  if (spec.arr != null && isFinite(spec.arr)) return ((Math.floor(+spec.arr) % n) + n) % n;
  return spec.lvl ? (((Math.floor(+spec.lvl) - 1) % n) + n) % n : 0;
}
function tunePreset(T, arr) {
  const key = 'P' + arr;
  if (T[key]) return T[key];
  const L0 = T.lead, swap = arr === 1 && !T.arrs && L0.alt;
  const R = (T.arrs && T.arrs[arr]) || (swap ? { name: 'second level: ' + L0.alt + ' leads, a tone up', tr: 2,
    lead: { inst: L0.alt, alt: L0.inst, oct: (L0.oct || 0) + (L0.alto || 0), alto: -(L0.alto || 0) } } : {});
  const A = TUNE_ACC[R.acc || T.acc] || TUNE_ACC.polka;
  return (T[key] = {
    scale: T.scale, bpm: R.bpm || T.bpm, trim: T.trim || 1, swing: T.swing || 0, A,
    drums: { lvl: A.lvl || 0.85 }, verb: 0.08, delay: T.delay || { steps: 3, fb: 0.2, mix: 0.3 },
    lead: { ...T.lead, ...(R.lead || {}) }, tr: R.tr || 0, arrName: R.name || '', bpmBase: R.bpm || T.bpm,
    compOct: A.comp.oct != null ? A.comp.oct : ['accordion', 'brass', 'epiano', 'jaw'].includes(A.comp.inst) ? 0 : 12,
  });
}

// ---------------------------------------------------------------- small utils
const has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const dbToGain = (db) => Math.pow(10, db / 20);
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const NOOP_HANDLE = Object.freeze({ stop() {}, duration: 0, playing: false });

// =========================================================================
export function createAudioEngine(externalCtx = null, options = {}) {
  let ctx = null, offline = false, ready = false, failed = false, unlockedOnce = false;
  let sfxOn = true, musicOn = true, paused = false;
  const useLimiter = options.limiter !== false;
  const usePhone = options.phone !== false;
  const MUTE = options.mute || {};  // dev measurements only: { lead, comp, bass, drums } silences a part of the composed tunes
  const rand = mulberry32(options.seed != null ? options.seed : (Math.random() * 4294967296) >>> 0);
  const rr = (a, b) => a + (b - a) * rand();
  const N = {};               // shared graph nodes
  const BUF = {};             // generated buffers
  let voices = [];
  const lastPlay = new Map();
  let tickTock = 0, lastRingTick = -1;

  const st = { material: 'wood', ring: 0, fire: false, wind: 0, underwater: false };
  const loops = { ring: null, fire: null, wind: null, uw: null };
  let ringIdleSince = 0, windIdleSince = 0, ringIdleTimer = 0, windIdleTimer = 0;

  let musicSpec = null;       // desired spec (kept while music is off)
  let musicErr = null;        // the last error a music step threw (diagnostics: stats().musicErr)
  let curInst = null;
  let instances = [];
  let schedTimer = null;

  // ------------------------------------------------------------- context
  function ensure() {
    if (ready) return true;
    if (failed) return false;
    try {
      if (externalCtx) ctx = externalCtx;
      else {
        const g = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {});
        const AC = g.AudioContext || g.webkitAudioContext;
        if (!AC) { failed = true; return false; }
        try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { ctx = new AC(); }
      }
      offline = typeof ctx.startRendering === 'function';
      buildGraph();
      ready = true;
      return true;
    } catch (e) {
      failed = true; ctx = null;
      return false;
    }
  }

  function mkGain(v = 1) { const g = ctx.createGain(); g.gain.value = v; return g; }
  function mkFilter(type, f, q = 0.707) {
    const b = ctx.createBiquadFilter(); b.type = type;
    b.frequency.value = clamp(f, 10, ctx.sampleRate * 0.49); b.Q.value = q; return b;
  }

  function makeNoise(kind, sec = 2) {
    const len = Math.floor(ctx.sampleRate * sec);
    const b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    const r = mulberry32(kind === 'white' ? 11 : kind === 'pink' ? 23 : 37);
    if (kind === 'white') for (let i = 0; i < len; i++) d[i] = r() * 2 - 1;
    else if (kind === 'pink') {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const w = r() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
      }
    } else {
      let last = 0;
      for (let i = 0; i < len; i++) { last = (last + 0.02 * (r() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
    }
    // normalise and fade loop seam
    let pk = 0; for (let i = 0; i < len; i++) pk = Math.max(pk, Math.abs(d[i]));
    const k = 0.95 / (pk || 1); const fade = 256;
    for (let i = 0; i < len; i++) d[i] *= k;
    for (let i = 0; i < fade; i++) { const w = i / fade; d[i] = d[i] * w + d[len - fade + i] * (1 - w); }
    return b;
  }

  function makeIR(sec, decay, damp, seed) {
    const sr = ctx.sampleRate, len = Math.floor(sr * sec);
    const b = ctx.createBuffer(2, len, sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c), r = mulberry32(seed + c * 101);
      let lp = 0; const pre = Math.floor(sr * 0.012);
      for (let i = 0; i < len; i++) {
        if (i < pre) { d[i] = 0; continue; }
        const x = (i - pre) / (len - pre);
        const a = 0.85 - damp * x;          // brighter early, darker tail
        lp += clamp(a, 0.05, 1) * ((r() * 2 - 1) - lp);
        d[i] = lp * Math.pow(1 - x, decay);
      }
    }
    return b;
  }

  // Sparse crackle texture (fire, fuse, lava)
  function makeCrackle(sec = 4, rate = 26) {
    const sr = ctx.sampleRate, len = Math.floor(sr * sec);
    const b = ctx.createBuffer(1, len, sr); const d = b.getChannelData(0); const r = mulberry32(77);
    let t = 0;
    while (true) {
      t += -Math.log(1 - r()) / rate; const i0 = Math.floor(t * sr); if (i0 >= len - 400) break;
      const a = Math.pow(r(), 2.2) * (r() < 0.12 ? 1 : 0.45);
      const L = Math.floor(sr * (0.0006 + r() * 0.004));
      const tau = L / 4;
      for (let i = 0; i < L; i++) d[i0 + i] += (r() * 2 - 1) * a * Math.exp(-i / tau);
    }
    return b;
  }

  // Bubble texture for underwater ambience
  function makeBubbles(sec = 6) {
    const sr = ctx.sampleRate, len = Math.floor(sr * sec);
    const b = ctx.createBuffer(1, len, sr); const d = b.getChannelData(0); const r = mulberry32(91);
    let t = 0.2;
    while (t < sec - 0.3) {
      const f0 = 500 + r() * 1100, L = Math.floor(sr * (0.03 + r() * 0.05)), i0 = Math.floor(t * sr);
      const a = 0.15 + r() * 0.35; let ph = 0;
      for (let i = 0; i < L; i++) {
        const x = i / L; const f = f0 * (1 + 1.6 * x * x);
        ph += 2 * Math.PI * f / sr; d[i0 + i] += Math.sin(ph) * a * Math.sin(Math.PI * Math.min(1, x * 6)) * (1 - x);
      }
      t += 0.05 + r() * (r() < 0.25 ? 0.08 : 0.9);
    }
    return b;
  }

  function buf(name) {
    if (BUF[name]) return BUF[name];
    if (name === 'crackle') BUF[name] = makeCrackle();
    else if (name === 'bubbles') BUF[name] = makeBubbles();
    else BUF[name] = makeNoise(name);
    return BUF[name];
  }

  function softClipCurve() {
    const n = 2048, c = new Float32Array(n), lin = 0.7, room = CEILING - lin;
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x);
      const y = a <= lin ? a : lin + room * Math.tanh((a - lin) / room);
      c[i] = Math.sign(x) * y;
    }
    return c;
  }
  function satCurve(k = 2.2) {
    const n = 1024, c = new Float32Array(n), norm = Math.tanh(k);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(x * k) / norm; }
    return c;
  }

  // Octave-up rectifier for the presence exciter: |x| turns a bass note into its 2nd, 4th... harmonics at any level.
  function rectCurve() {
    const n = 2048, c = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.abs(x) * 0.85 + 0.15 * Math.tanh(3 * x); }
    return c;
  }

  // Phone master: master -> HP 125 Hz x2 (+ exciter band) -> 3 kHz presence -> drive -> limiter -> soft clip.
  function buildPhoneMaster(dest) {
    const hp1 = mkFilter('highpass', 125, 0.71), hp2 = mkFilter('highpass', 125, 0.71);
    const pres = ctx.createBiquadFilter(); pres.type = 'peaking'; pres.frequency.value = 3000; pres.Q.value = 0.9; pres.gain.value = 3;
    const sum = mkGain(1);
    N.master.connect(hp1); hp1.connect(hp2); hp2.connect(sum);
    // exciter: the 60-250 Hz band, rectified, keeps only what a phone can play (> 250 Hz)
    const xb1 = mkFilter('highpass', 60, 0.7), xb2 = mkFilter('lowpass', 250, 0.7);
    const xs = ctx.createWaveShaper(); xs.curve = rectCurve(); xs.oversample = '2x';
    const xin = mkGain(2.2), xh1 = mkFilter('highpass', 250, 0.7), xh2 = mkFilter('lowpass', 2200, 0.7), xo = mkGain(0.55);
    N.master.connect(xb1); xb1.connect(xb2); xb2.connect(xin); xin.connect(xs); xs.connect(xh1); xh1.connect(xh2); xh2.connect(xo); xo.connect(sum);
    sum.connect(pres);
    N.phone = { hp1, hp2, pres, xo };
    return pres;
  }

  function buildGraph() {
    N.master = mkGain(1);
    const pre = usePhone ? buildPhoneMaster() : N.master;
    if (useLimiter) {
      const c = ctx.createDynamicsCompressor();
      // Tight limiter for phone speakers: everything is driven +4 dB into a -6 dBFS threshold with a 1 ms attack.
      // The spec'd DynamicsCompressor adds automatic make-up gain, which N.post cancels (measured, see qa/sound).
      c.threshold.value = -6; c.knee.value = 2; c.ratio.value = 20; c.attack.value = 0.001; c.release.value = 0.09;
      N.comp = c;
      N.drive = mkGain(dbToGain(usePhone ? 4 : 0));
      N.post = mkGain(dbToGain(-POST_DB));
      N.clip = ctx.createWaveShaper(); N.clip.curve = softClipCurve(); N.clip.oversample = 'none';
      pre.connect(N.drive); N.drive.connect(c); c.connect(N.post); N.post.connect(N.clip); N.clip.connect(ctx.destination);
    } else pre.connect(ctx.destination);

    N.sfx = mkGain(sfxOn ? 1 : 0); N.sfx.connect(N.master);
    N.ui = mkGain(1); N.ui.connect(N.sfx);
    N.world = mkGain(1);
    N.wf = mkFilter('lowpass', ctx.sampleRate / 2, 0.5);
    N.world.connect(N.wf); N.wf.connect(N.sfx);
    N.tick = mkGain(1); N.tick.connect(N.world);       // ring ticks and the ring creak: ducked under hero SFX
    // short, low reverb: a touch of room, never a wash on a small speaker
    N.sv = ctx.createConvolver(); N.sv.buffer = makeIR(0.45, 3.4, 0.7, 5);
    N.svOut = mkGain(0.3); N.sv.connect(N.svOut); N.svOut.connect(N.sfx);

    N.mIn = mkGain(1);
    N.duck = mkGain(1);
    N.mBus = mkGain(musicOn ? dbToGain(MUSIC_BUS_DB) : 0);
    N.mIn.connect(N.duck); N.duck.connect(N.mBus); N.mBus.connect(N.master);
    N.mVerb = ctx.createConvolver(); N.mVerb.buffer = makeIR(1.5, 2.8, 0.75, 9);
    N.mVerbOut = mkGain(0.45); N.mVerb.connect(N.mVerbOut); N.mVerbOut.connect(N.duck);
    N.sat = satCurve();
  }

  function now() { return ctx.currentTime; }
  function ramp(param, v, tau = 0.05) {
    const t = now(); param.cancelScheduledValues(t); param.setTargetAtTime(v, t, tau);
  }

  // ------------------------------------------------------------- voice primitives
  // A voice owns an output gain -> panner -> bus; builders add nodes relative to v.t.
  function newVoice(name, o, dest) {
    const t = now() + (offline ? 0.005 : 0.003);
    const out = mkGain(o.vol * (SFX_GAIN[name] || 1));
    let pan = null;
    if (ctx.createStereoPanner) { pan = ctx.createStereoPanner(); pan.pan.value = clamp(o.pan, -1, 1); out.connect(pan); pan.connect(dest); }
    else out.connect(dest);
    return { name, t, end: t, out, pan, srcs: [], nodes: [], done: false, o };
  }
  function vg(v, val = 0) { const g = mkGain(val); v.nodes.push(g); return g; }
  function vf(v, type, f, q) { const b = mkFilter(type, f, q); v.nodes.push(b); return b; }
  function vsrc(v, node, t0, t1, offset) {
    if (offset != null) node.start(t0, offset); else node.start(t0);
    node.stop(t1); v.srcs.push(node); if (t1 > v.end) v.end = t1; return node;
  }
  const fc = (f) => clamp(f, 1, ctx.sampleRate * 0.45);
  function vosc(v, type, f, t0, t1) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = fc(f); return vsrc(v, o, t0, t1); }
  function vnoise(v, color, t0, t1, rate = 1) {
    const s = ctx.createBufferSource(); s.buffer = buf(color); s.loop = true; s.playbackRate.value = rate;
    return vsrc(v, s, t0, t1, rand() * s.buffer.duration * 0.9);
  }
  // Envelope: linear (or exp) attack, optional hold, exponential decay to -60 dB.
  function env(param, t0, a, peak, hold, d, expA) {
    peak = Math.max(peak, 1e-4);
    if (expA) { param.setValueAtTime(peak * 0.001, t0); param.exponentialRampToValueAtTime(peak, t0 + Math.max(a, 0.001)); }
    else { param.setValueAtTime(0, t0); param.linearRampToValueAtTime(peak, t0 + Math.max(a, 0.0003)); }
    const td = t0 + Math.max(a, 0.0003) + (hold || 0);
    if (hold) param.setValueAtTime(peak, td);
    param.exponentialRampToValueAtTime(peak * 0.001, td + Math.max(d, 0.002));
    param.setValueAtTime(0, td + Math.max(d, 0.002) + 0.001);
    return td + d + 0.002;
  }
  function sweep(param, t0, pts) {   // pts: [[dt, value], ...] exponential segments
    param.setValueAtTime(fc(pts[0][1]), t0 + pts[0][0]);
    for (let i = 1; i < pts.length; i++) param.exponentialRampToValueAtTime(fc(pts[i][1]), t0 + pts[i][0]);
  }
  function send(v, amt) { const g = vg(v, amt); v.out.connect(g); g.connect(N.sv); }

  // tone: oscillator with optional glide / frequency points / filter
  function tone(v, p) {
    const type = p.type || 'sine', t0 = v.t + (p.t || 0), a = p.a != null ? p.a : 0.002, d = p.d != null ? p.d : 0.15;
    const tEnd = t0 + a + (p.hold || 0) + d + 0.01;
    const o = vosc(v, type, p.f, t0, tEnd + 0.01);
    if (p.det) o.detune.value = p.det;
    if (p.fp) sweep(o.frequency, t0, p.fp);
    else if (p.f2) { o.frequency.setValueAtTime(fc(p.f), t0); o.frequency.exponentialRampToValueAtTime(fc(p.f2), t0 + (p.gl || a + d)); }
    if (p.vib) {
      const l = vosc(v, 'sine', p.vib[0], t0, tEnd + 0.01), lg = vg(v, p.f * p.vib[1]);
      l.connect(lg); lg.connect(o.frequency);
    }
    const amp = vg(v, 0);
    env(amp.gain, t0, a, p.g != null ? p.g : 0.3, p.hold, d, p.expA);
    let node = o;
    if (p.lp) { const f = vf(v, 'lowpass', p.lp, p.lq || 0.7); o.connect(f); node = f; }
    node.connect(amp); amp.connect(p.to || v.out);
    return { o, amp, t0, tEnd };
  }

  // nz: filtered noise burst
  function nz(v, p) {
    const t0 = v.t + (p.t || 0), a = p.a != null ? p.a : 0.001, d = p.d != null ? p.d : 0.1;
    const tEnd = t0 + a + (p.hold || 0) + d + 0.01;
    const s = vnoise(v, p.color || 'white', t0, tEnd + 0.01, p.rate || 1);
    let node = s;
    if (p.type) {
      const f = vf(v, p.type, p.f || 1000, p.q != null ? p.q : 0.8);
      if (p.fp) sweep(f.frequency, t0, p.fp);
      else if (p.f2) { f.frequency.setValueAtTime(fc(p.f), t0); f.frequency.exponentialRampToValueAtTime(fc(p.f2), t0 + (p.sw || a + d)); }
      node.connect(f); node = f;
    }
    if (p.type2) { const f2 = vf(v, p.type2, p.f3 || 1000, p.q2 || 0.7); node.connect(f2); node = f2; }
    const amp = vg(v, 0);
    env(amp.gain, t0, a, p.g != null ? p.g : 0.3, p.hold, d, p.expA);
    node.connect(amp); amp.connect(p.to || v.out);
    return { s, amp, t0, tEnd };
  }

  // modal: struck object as a sum of decaying sine partials
  function modal(v, p) {
    const ratios = p.r || [1], n = ratios.length;
    for (let i = 0; i < n; i++) {
      const amp = p.amps ? p.amps[i] : 1 / (1 + i * 0.7);
      const dec = (p.d || 0.1) * (p.decs ? p.decs[i] : 1 / Math.sqrt(1 + i * 0.8));
      tone(v, { t: p.t, f: p.f * ratios[i] * (i ? rr(0.995, 1.005) : 1), a: p.a || 0.0008, d: dec, g: (p.g || 0.2) * amp, to: p.to });
    }
  }

  // bell: harmonic-ish chime partials
  function bell(v, p) {
    modal(v, { t: p.t, f: p.f, r: [1, 2.0, 3.01, 4.17], amps: [1, 0.32, 0.14, 0.07], decs: [1, 0.6, 0.4, 0.25], d: p.d || 0.8, g: p.g, a: 0.002, to: p.to });
  }

  // chime: the old app's clean bell tone (sine + soft octave, 3 ms attack, quick decay); d = time to -60 dB
  function chime(v, p) {
    tone(v, { t: p.t, f: p.f, a: 0.003, d: p.d || 0.5, g: p.g || 0.2, to: p.to });
    tone(v, { t: p.t, f: p.f * 2, a: 0.003, d: (p.d || 0.5) * 0.6, g: (p.g || 0.2) * (p.o2 != null ? p.o2 : 0.3), to: p.to });
    if (p.o3) tone(v, { t: p.t, f: p.f * 3.01, a: 0.002, d: (p.d || 0.5) * 0.35, g: (p.g || 0.2) * p.o3, to: p.to });
  }
  // knock: the old app's hollow knock (a gliding sine plus a little filtered noise), pitched by the caller
  function knock(v, p) {
    tone(v, { t: p.t, f: p.f, f2: p.f2 || p.f * 0.45, gl: p.d * 0.8, a: 0.0015, d: p.d, g: p.g });
    nz(v, { t: p.t, color: 'pink', a: 0.0008, d: p.d * 0.45, g: p.g * (p.n != null ? p.n : 0.5), type: 'bandpass', f: p.nf || 1600, q: 1.1 });
  }

  // voice: a buzzy formant voice, a sawtooth through two band-pass "vowels" along a pitch path (geese, roars, squawks)
  // p.pts: [[dt, Hz], ...]; p.fm: [f1, f2] formants; p.q; p.d: length; p.g: level; p.vib: [rate, depth]
  function voice(v, p) {
    const t0 = v.t + (p.t || 0), d = p.d, o1 = vosc(v, 'sawtooth', p.pts[0][1], t0, t0 + d + 0.03);
    sweep(o1.frequency, t0, p.pts);
    if (p.vib) { const l = vosc(v, 'sine', p.vib[0], t0, t0 + d + 0.03), lg = vg(v, p.pts[0][1] * p.vib[1]); l.connect(lg); lg.connect(o1.frequency); }
    const b1 = vf(v, 'bandpass', p.fm[0], p.q || 3), b2 = vf(v, 'bandpass', p.fm[1], (p.q || 3) * 1.3), amp = vg(v, 0);
    o1.connect(b1); o1.connect(b2); b1.connect(amp); b2.connect(amp); amp.connect(v.out);
    amp.gain.setValueAtTime(0, t0); amp.gain.linearRampToValueAtTime(p.g, t0 + Math.min(0.02, d * 0.2));
    amp.gain.setValueAtTime(p.g, t0 + d * 0.7); amp.gain.exponentialRampToValueAtTime(p.g * 0.005, t0 + d); amp.gain.setValueAtTime(0, t0 + d + 0.01);
  }

  // pings: random short sine tinkles
  function pings(v, p) {
    for (let i = 0; i < p.n; i++) {
      const x = Math.pow(rand(), p.curve || 1.6);
      tone(v, { t: (p.t || 0) + x * p.dur, f: rr(p.fmin, p.fmax), a: 0.0005, d: rr(p.dmin, p.dmax), g: p.g * (1 - x * (p.fade != null ? p.fade : 0.6)) * rr(0.5, 1), to: p.to });
    }
  }

  // grains: many short noise bursts using ONE source/filter/gain (cheap crackles & crunches)
  function grains(v, p) {
    const t0 = v.t + (p.t || 0), times = [];
    for (let i = 0; i < p.n; i++) times.push(Math.pow(rand(), p.curve || 1) * p.dur);
    times.sort((a, b) => a - b);
    for (let i = 1; i < times.length; i++) if (times[i] < times[i - 1] + 0.0015) times[i] = times[i - 1] + 0.0015;
    const tEnd = t0 + times[times.length - 1] + p.decay * 6 + 0.01;
    const s = vnoise(v, p.color || 'white', t0, tEnd);
    const f = vf(v, p.type || 'bandpass', p.fmin, p.q != null ? p.q : 1.2);
    const amp = vg(v, 0);
    for (let i = 0; i < times.length; i++) {
      const ti = t0 + times[i], ai = p.g * rr(0.35, 1) * (1 - (times[i] / p.dur) * (p.fade != null ? p.fade : 0.5));
      f.frequency.setValueAtTime(fc(rr(p.fmin, p.fmax)), ti);
      amp.gain.setValueAtTime(0, ti);
      amp.gain.linearRampToValueAtTime(ai, ti + 0.0004);
      amp.gain.setTargetAtTime(0, ti + 0.0004, p.decay * rr(0.6, 1.4) / 2.5);
    }
    s.connect(f); f.connect(amp); amp.connect(p.to || v.out);
  }

  // ------------------------------------------------------------- SFX designs
  // vox: a voice whose vowel moves. A sawtooth (plus a little noise rasp) through two band-pass formants that glide.
  // p.pts pitch path [[dt, Hz]], p.f1 / p.f2 formant paths, p.g level, p.rasp breath, p.vib [rate, depth],
  // p.brass opens a low-pass with the attack, p.swell makes the level grow to the end. Returns the output gain.
  function vox(v, p) {
    const t0 = v.t + (p.t || 0), d = p.d, o1 = vosc(v, 'sawtooth', p.pts[0][1], t0, t0 + d + 0.03);
    sweep(o1.frequency, t0, p.pts);
    if (p.vib) { const l = vosc(v, 'sine', p.vib[0], t0, t0 + d + 0.03), lg = vg(v, p.pts[0][1] * p.vib[1]); l.connect(lg); lg.connect(o1.frequency); }
    const b1 = vf(v, 'bandpass', p.f1[0][1], 4), b2 = vf(v, 'bandpass', p.f2[0][1], 5), amp = vg(v, 0), mix = vg(v, 1);
    sweep(b1.frequency, t0, p.f1); sweep(b2.frequency, t0, p.f2);
    let src = o1;
    if (p.brass) { const lp = vf(v, 'lowpass', 400, 1.2); lp.frequency.setValueAtTime(400, t0); lp.frequency.exponentialRampToValueAtTime(3200, t0 + 0.15); o1.connect(lp); src = lp; }
    src.connect(b1); src.connect(b2);
    if (p.rasp) { const n = vnoise(v, 'pink', t0, t0 + d + 0.03), ng = vg(v, p.rasp * 0.6); n.connect(ng); ng.connect(b1); ng.connect(b2); }
    const b2g = vg(v, 0.7); b1.connect(mix); b2.connect(b2g); b2g.connect(mix); mix.connect(amp); amp.connect(v.out);
    const g = p.g * 2.2;
    if (p.swell) { amp.gain.setValueAtTime(0, t0); amp.gain.linearRampToValueAtTime(g * 0.35, t0 + 0.04); amp.gain.linearRampToValueAtTime(g, t0 + d * 0.92); }
    else { amp.gain.setValueAtTime(0, t0); amp.gain.linearRampToValueAtTime(g, t0 + Math.min(0.02, d * 0.2)); amp.gain.setValueAtTime(g, t0 + d * 0.7); }
    amp.gain.exponentialRampToValueAtTime(g * 0.005, t0 + d); amp.gain.setValueAtTime(0, t0 + d + 0.01);
    return mix;
  }

  const SFX = {
    ui_tap(v, o) { // short and dry: a bright tick on a tiny knock
      const p = o.p;
      tone(v, { f: 1500 * p, f2: 1100 * p, gl: 0.02, a: 0.0008, d: 0.045, g: 0.34 });
      tone(v, { type: 'triangle', f: 3000 * p, a: 0.0004, d: 0.014, g: 0.08 });
      nz(v, { a: 0.0004, d: 0.006, g: 0.12, type: 'highpass', f: 4000 });
    },
    ui_back(v, o) {
      const p = o.p;
      nz(v, { color: 'pink', a: 0.01, d: 0.12, g: 0.05, type: 'bandpass', f: 3000, f2: 900, q: 1.2 });
      tone(v, { type: 'triangle', f: 784 * p, a: 0.003, d: 0.08, g: 0.2, lp: 3000 });
      tone(v, { type: 'triangle', f: 587.3 * p, t: 0.065, a: 0.003, d: 0.14, g: 0.22, lp: 2500 });
      tone(v, { f: 1568 * p, d: 0.03, g: 0.035 });
    },
    ui_open(v, o) {
      const p = o.p;
      nz(v, { color: 'pink', a: 0.06, d: 0.12, g: 0.06, type: 'bandpass', f: 600, f2: 3500, sw: 0.15, q: 1.3 });
      bell(v, { t: 0.02, f: 659.3 * p, d: 0.3, g: 0.14 });
      bell(v, { t: 0.09, f: 987.8 * p, d: 0.4, g: 0.15 });
    },
    grab_old(v, o) {
      const p = o.p, m = MAT[st.material];
      tone(v, { f: 230 * p, f2: 140 * p, gl: 0.05, a: 0.002, d: 0.07, g: 0.34 });
      nz(v, { color: 'pink', a: 0.0005, d: 0.02, g: 0.26, type: 'bandpass', f: 1800 * p, q: 1.8 });
      tone(v, { type: 'triangle', f: 1100 * p, a: 0.0005, d: 0.015, g: 0.05 });
      modal(v, { f: m.f * p, r: m.r, d: Math.min(m.d, 0.12) * 0.6, g: 0.07 });
    },
    release_old(v, o) {
      const p = o.p;
      tone(v, { f: 180 * p, f2: 120 * p, gl: 0.04, a: 0.002, d: 0.05, g: 0.22 });
      nz(v, { color: 'pink', a: 0.0008, d: 0.03, g: 0.12, type: 'lowpass', f: 1400 * p });
      tone(v, { type: 'triangle', f: 760 * p, a: 0.0005, d: 0.012, g: 0.035 });
    },
    egg_bump(v, o) {
      const p = o.p, i = o.i, m = MAT[st.material], lvl = 0.12 + 0.55 * i;
      // hollow shell
      modal(v, { f: rr(1650, 1900) * p, r: [1, 1.58, 2.37], amps: [1, 0.6, 0.35], d: 0.02 + 0.025 * i, g: lvl * 0.3 });
      // egg body thump
      tone(v, { f: 190 * p, f2: 95 * p, gl: 0.05, a: 0.0015, d: 0.05 + 0.06 * i, g: lvl * 0.75 });
      // surface material
      modal(v, { f: m.f * rr(0.95, 1.05), r: m.r, d: m.d * (0.5 + 0.6 * i), g: lvl * 0.3 });
      nz(v, { color: 'pink', a: 0.0006, d: 0.008 + 0.025 * i, g: lvl * m.n * 0.55, type: 'bandpass', f: m.nf * (0.6 + 0.6 * i), q: m.nq });
      if (m.bend) tone(v, { f: m.f * 1.7 * p, f2: m.f * 0.9 * p, gl: 0.09, a: 0.003, d: 0.12, g: lvl * 0.35 });
    },
    egg_crack(v, o) { // a hero beat: a sharp snap, the shell's crackle, and a hollow knock under it
      const p = o.p, n = 3 + Math.floor(rand() * 2);
      nz(v, { a: 0.0003, d: 0.012, g: 0.55, type: 'highpass', f: 2600 });
      let t = 0.004;
      for (let k = 0; k < n; k++) {
        nz(v, { t, a: 0.0003, d: rr(0.006, 0.014), g: rr(0.3, 0.45) * (k ? 0.7 : 1), type: 'bandpass', f: rr(2500, 5200) * p, q: 1.6 });
        t += rr(0.008, 0.02);
      }
      knock(v, { f: 420 * p, f2: 230 * p, d: 0.12, g: 0.5, nf: 1800, n: 0.6 });
      modal(v, { f: rr(2100, 2400) * p, r: [1, 1.47, 2.09], d: 0.05, g: 0.16 });
    },
    egg_break(v, o) { // a hero beat: crunch, then a short wet splat (body kept above what a phone drops)
      const p = o.p;
      nz(v, { d: 0.014, g: 0.55, type: 'highpass', f: 2200 });
      grains(v, { t: 0.002, dur: 0.08, n: 10, type: 'bandpass', fmin: 1800 * p, fmax: 5200 * p, q: 1.4, g: 0.42, decay: 0.008 });
      knock(v, { f: 330 * p, f2: 150 * p, d: 0.16, g: 0.5, nf: 1200, n: 0.4 });
      nz(v, { t: 0.012, color: 'pink', a: 0.004, d: 0.2, g: 0.5, type: 'lowpass', f: 2600, f2: 450, sw: 0.14, q: 2 });
      nz(v, { t: 0.06, color: 'pink', d: 0.09, g: 0.16, type: 'bandpass', f: 1100, f2: 600, q: 3 });
    },
    egg_save(v, o) { // a hero beat: a soft nest thump and the old app's two-note chime, a fifth up on a combo pitch
      const f = 880 * o.pitch;
      knock(v, { f: 300, f2: 180, d: 0.07, g: 0.32, nf: 1400, n: 0.35 });
      chime(v, { t: 0.0, f, d: 0.5, g: 0.3, o3: 0.12 });
      chime(v, { t: 0.075, f: f * 1.498, d: 0.65, g: 0.3, o3: 0.12 });
      tone(v, { t: 0.075, f: f * 3, a: 0.001, d: 0.12, g: 0.04 });
      send(v, 0.1);
    },
    combo(v, o) { // a hero beat: a quick rising chime run, longer and higher with the combo
      const i = o.i, steps = 3 + Math.round(i * 2), base = 1046.5 * Math.pow(2, Math.round(i * 4) / 12) * o.pitch;
      const iv = [0, 4, 7, 12, 16];
      for (let k = 0; k < steps; k++) {
        const f = base * Math.pow(2, iv[k] / 12), last = k === steps - 1;
        chime(v, { t: k * 0.05, f, d: last ? 0.5 : 0.18, g: last ? 0.26 : 0.2 });
      }
      tone(v, { t: steps * 0.05, f: base * 4, a: 0.001, d: 0.1, g: 0.035 });
      send(v, 0.1);
    },
    star(v, o) { // a hero beat: the old app's bell (fundamental, octave, a hint of the 3rd partial), one per star, rising
      const idx = o.i < 0.25 ? 0 : o.i < 0.75 ? 1 : 2, f = [1046.5, 1318.5, 1568][idx] * o.pitch;
      tone(v, { type: 'triangle', f: f * 2, a: 0.0005, d: 0.012, g: 0.14 });          // the strike transient
      tone(v, { f, a: 0.0025, d: 0.6, g: 0.32 });
      tone(v, { f: f * 2, a: 0.0025, d: 0.4, g: 0.15 });
      tone(v, { f: f * 3.01, a: 0.002, d: 0.22, g: 0.07 });
      tone(v, { t: 0.06, f: f * 1.5, a: 0.003, d: 0.35, g: 0.1 });
      if (idx === 2) tone(v, { t: 0.12, f: f * 2, a: 0.003, d: 0.4, g: 0.1 });
      send(v, 0.1);
    },
    level_win_old(v, o) { // a hero beat: the old app's fanfare (C E G C chime run) with a short brass body on the last chord
      const p = o.pitch, C5 = 523.25 * p;
      const brass = (t, f, hold, g) => {
        for (const det of [-6, 6]) tone(v, { type: 'sawtooth', t, f, det, a: 0.02, hold, d: 0.28, g, lp: Math.min(f * 3, 5000), lq: 1 });
      };
      [[0, 1], [0.1, 1.26], [0.2, 1.5]].forEach(([t, k]) => { chime(v, { t, f: C5 * k, d: 0.35, g: 0.24 }); brass(t, C5 * k, 0.04, 0.05); });
      const T = 0.32;
      for (const k of [1, 1.26, 1.5, 2]) chime(v, { t: T, f: C5 * k * 2, d: 0.9, g: 0.16, o3: 0.08 });
      for (const k of [0.5, 1, 1.26, 1.5]) brass(T, C5 * k, 0.32, 0.045);
      knock(v, { t: T, f: 260, f2: 150, d: 0.14, g: 0.4, nf: 1500, n: 0.3 });
      tone(v, { t: T + 0.05, f: C5 * 4, a: 0.002, d: 0.25, g: 0.04 });
      tone(v, { t: T + 0.12, f: C5 * 6, a: 0.002, d: 0.2, g: 0.03 });
      send(v, 0.12);
    },
    level_fail(v, o) { // a hero beat: the old app's three falling chimes (G E C), soft, then a small low bonk
      const p = o.pitch;
      [[0, 392], [0.18, 329.6], [0.36, 261.6]].forEach(([t, f], j) => {
        chime(v, { t, f: f * p, d: j === 2 ? 0.8 : 0.45, g: 0.26 });
        tone(v, { type: 'triangle', t, f: f * p, a: 0.006, d: 0.3, g: 0.06, lp: 2000 });
      });
      knock(v, { t: 0.36, f: 220 * p, f2: 140 * p, d: 0.12, g: 0.3, nf: 900, n: 0.3 });
      send(v, 0.1);
    },
    // ---- the hen's routines: short hits timed to her moves (intensity scales the bigger routines)
    hen_hop_old(v, o) {
      const p = o.p, i = o.i;
      tone(v, { f: 210 * p, f2: 560 * p * (1 + 0.3 * i), gl: 0.12, a: 0.004, d: 0.13, g: 0.2 });
      tone(v, { type: 'triangle', f: 420 * p, f2: 1100 * p, gl: 0.1, a: 0.004, d: 0.08, g: 0.05 });
      nz(v, { color: 'pink', a: 0.02, d: 0.14, g: 0.07 + 0.05 * i, type: 'bandpass', f: 700, f2: 2600, sw: 0.14, q: 1.2 });
    },
    hen_land(v, o) {
      const p = o.p, i = o.i;
      tone(v, { f: 150 * p, f2: 68 * p, gl: 0.09, a: 0.002, d: 0.11 + 0.06 * i, g: 0.3 + 0.15 * i });
      nz(v, { color: 'pink', a: 0.002, d: 0.09, g: 0.16, type: 'lowpass', f: 1300 });
      nz(v, { t: 0.02, color: 'pink', a: 0.01, d: 0.18, g: 0.05 + 0.04 * i, type: 'bandpass', f: 2400, f2: 1200, q: 1 }); // feathers settling
    },
    flap(v, o) {
      const n = 2 + Math.round(o.i * 2);
      for (let k = 0; k < n; k++) nz(v, { t: k * 0.075, color: 'pink', a: 0.008, d: 0.05, g: 0.13, type: 'bandpass', f: rr(900, 1500), q: 0.9 });
    },
    cluck(v, o) { // "bok", and at high intensity a "ba-GAWK"
      const p = o.p, bok = (t, f, d, g) => {
        tone(v, { type: 'square', t, f, fp: [[0, f], [d * 0.4, f * 1.25], [d, f * 0.7]], a: 0.004, d, g, lp: 1900, lq: 4 });
        nz(v, { t, a: 0.002, d: 0.025, g: g * 0.6, type: 'bandpass', f: 1500, q: 2 });
      };
      bok(0, 560 * p, 0.08, 0.12);
      if (o.i > 0.5) bok(0.1, 700 * p, 0.17, 0.08);
    },
    confetti(v, o) {
      const i = o.i;
      nz(v, { a: 0.0006, d: 0.025, g: 0.32, type: 'highpass', f: 1800 });
      tone(v, { f: 900, f2: 180, gl: 0.04, a: 0.001, d: 0.06, g: 0.2 });
      pings(v, { t: 0.04, dur: 0.5 + 0.3 * i, n: 6 + Math.round(8 * i), fmin: 2800, fmax: 7200, g: 0.035, dmin: 0.02, dmax: 0.07 });
      nz(v, { t: 0.03, a: 0.05, d: 0.5, g: 0.03, type: 'highpass', f: 6500 });
      send(v, 0.25);
    },
    tada(v, o) { // the routine's final pose: a bright major chord, wider the bigger the routine
      const p = o.pitch, i = o.i, C6 = 1046.5 * p;
      const ks = i > 0.6 ? [0.5, 1, 1.26, 1.5, 2] : i > 0.25 ? [1, 1.26, 1.5] : [1, 1.5];
      ks.forEach((k, j) => bell(v, { t: j * 0.025, f: C6 * k, d: 0.9, g: 0.11 }));
      for (const k of [0.5, 0.63, 0.75]) tone(v, { type: 'triangle', f: C6 * k, a: 0.01, hold: 0.12, d: 0.4, g: 0.05, lp: 3000 });
      if (i > 0.6) pings(v, { t: 0.1, dur: 0.5, n: 8, fmin: 3200, fmax: 7500, g: 0.03, dmin: 0.04, dmax: 0.1 });
      send(v, 0.32);
    },
    cheer_up(v, o) { // the fail card: she perks up, two friendly rising notes
      const p = o.pitch;
      for (const [t, f] of [[0, 783.99], [0.13, 1046.5]]) {
        tone(v, { type: 'triangle', t, f: f * p, a: 0.006, d: 0.28, g: 0.12, lp: 3200 });
        bell(v, { t, f: f * p * 2, d: 0.4, g: 0.04 });
      }
      send(v, 0.25);
    },
    unlock(v, o) { // a hero beat: a short rising whoosh into a bright four-note chime
      const p = o.pitch, f = 1046.5 * p;
      nz(v, { color: 'pink', a: 0.16, d: 0.05, g: 0.18, type: 'bandpass', f: 600, f2: 4000, sw: 0.2, q: 1.8, expA: true });
      tone(v, { f: 520 * p, f2: 1560 * p, gl: 0.18, a: 0.16, d: 0.04, g: 0.08, expA: true });
      knock(v, { t: 0.2, f: 320, f2: 190, d: 0.08, g: 0.3, nf: 1600, n: 0.3 });
      [1, 1.26, 1.5, 2].forEach((k, j) => chime(v, { t: 0.2 + j * 0.03, f: f * k, d: 0.6, g: 0.15 }));
      tone(v, { t: 0.26, f: f * 3, a: 0.002, d: 0.2, g: 0.04 });
      send(v, 0.12);
    },
    thorn_hit(v, o) {
      const p = o.p;
      nz(v, { d: 0.007, g: 0.4, type: 'highpass', f: 5000 });
      nz(v, { a: 0.002, d: 0.09, g: 0.24, type: 'bandpass', f: 2600 * p, f2: 1300 * p, q: 3 });
      tone(v, { f: 400 * p, f2: 200 * p, gl: 0.04, d: 0.05, g: 0.18 });
      grains(v, { t: 0.004, dur: 0.05, n: 4, fmin: 3000, fmax: 5200, q: 2, g: 0.2, decay: 0.005 });
    },
    thorn_snap(v, o) {
      const p = o.p;
      nz(v, { d: 0.005, g: 0.5, type: 'highpass', f: 3000 });
      grains(v, { t: 0.004, dur: 0.045, n: 6, fmin: 1200 * p, fmax: 3500 * p, q: 2, g: 0.32, decay: 0.006 });
      modal(v, { f: 1400 * p, r: [1, 2.6, 4.1], d: 0.03, g: 0.14 });
      modal(v, { t: 0.002, f: 2600 * p, r: [1, 2.756, 5.404], d: 0.16, g: 0.05 });
    },
    fire_ignite_old(v, o) {
      const p = o.p;
      nz(v, { color: 'pink', a: 0.03, d: 0.55, g: 0.42, type: 'lowpass', f: 250, f2: 3200 * p, sw: 0.12, q: 1 });
      tone(v, { f: 90, f2: 55, gl: 0.25, a: 0.02, d: 0.25, g: 0.3 });
      nz(v, { a: 0.05, d: 0.4, g: 0.05, type: 'highpass', f: 2500 });
      grains(v, { t: 0.08, dur: 0.5, n: 14, fmin: 1500, fmax: 5000, g: 0.18, decay: 0.006 });
    },
    fire_burn(v, o) {
      const p = o.p;
      nz(v, { a: 0.02, d: 0.6, g: 0.05, type: 'highpass', f: 2200 * p });
      nz(v, { color: 'brown', a: 0.05, d: 0.6, g: 0.4, type: 'lowpass', f: 480 });
      grains(v, { dur: 0.8, n: 34, fmin: 700 * p, fmax: 3200 * p, q: 1.2, g: 0.34, decay: 0.006 });
      for (let k = 0; k < 3; k++) modal(v, { t: rr(0.05, 0.6), f: rr(480, 820), r: MAT.wood.r, d: 0.03, g: 0.07 });
    },
    steel_on(v, o) {
      const p = o.p;
      nz(v, { a: 0.07, d: 0.2, g: 0.07, type: 'highpass', f: 4000, f2: 9000, sw: 0.25, expA: true });
      modal(v, { t: 0.07, f: 520 * p, r: [1, 2.756, 5.404, 8.933], amps: [1, 0.6, 0.4, 0.2], d: 0.6, g: 0.2 });
      tone(v, { t: 0.07, f: 160 * p, f2: 90 * p, gl: 0.06, d: 0.1, g: 0.28 });
      nz(v, { t: 0.07, d: 0.02, g: 0.28, type: 'bandpass', f: 2500, q: 1.5 });
      modal(v, { t: 0.17, f: 780 * p, r: [1, 2.756, 5.404], d: 0.3, g: 0.07 });
      nz(v, { t: 0.17, d: 0.012, g: 0.12, type: 'bandpass', f: 3500, q: 2 });
    },
    steel_clang(v, o) {
      const p = o.p, i = o.i, lvl = 0.12 + 0.5 * i, f = rr(430, 470) * p;
      modal(v, { f, r: [1, 1.004, 2.756, 5.404, 8.933, 13.34], amps: [1, 0.7, 0.55, 0.35, 0.2, 0.1], d: 0.35 + 0.4 * i, g: lvl * 0.28 });
      nz(v, { d: 0.015, g: lvl * 0.4, type: 'bandpass', f: 3000, q: 1.2 });
      tone(v, { f: 150 * p, f2: 80 * p, gl: 0.05, d: 0.08, g: lvl * 0.4 });
    },
    bubble_on(v, o) {
      const p = o.p;
      tone(v, { f: 280 * p, f2: 900 * p, gl: 0.18, a: 0.01, d: 0.22, g: 0.24 });
      tone(v, { t: 0.08, f: 600 * p, f2: 1500 * p, gl: 0.1, a: 0.005, d: 0.12, g: 0.1 });
      for (let k = 0; k < 4; k++) { const f = rr(800, 1600) * p, t = rr(0.15, 0.4); tone(v, { t, f, f2: f * 1.8, gl: 0.03, a: 0.002, d: 0.04, g: 0.06 }); }
      tone(v, { type: 'triangle', t: 0.12, f: 2093 * p, a: 0.01, d: 0.3, g: 0.03 });
      send(v, 0.2);
    },
    bubble_pop(v, o) {
      const p = o.p;
      tone(v, { f: 900 * p, f2: 2600 * p, gl: 0.012, a: 0.0005, d: 0.03, g: 0.36 });
      nz(v, { d: 0.008, g: 0.28, type: 'highpass', f: 3000 });
      for (let k = 0; k < 3; k++) { const f = rr(2000, 3500); tone(v, { t: rr(0.02, 0.1), f, f2: f * 1.4, gl: 0.015, d: 0.02, g: 0.06 }); }
    },
    twin_hatch(v, o) {
      const p = o.p;
      tone(v, { f: 500 * p, f2: 1200 * p, gl: 0.02, a: 0.001, d: 0.045, g: 0.28 });
      nz(v, { d: 0.006, g: 0.22, type: 'highpass', f: 2500 });
      grains(v, { t: 0.002, dur: 0.04, n: 4, fmin: 2500, fmax: 5000, g: 0.16, decay: 0.005 });
      const chirp = (t, k) => tone(v, { t, f: 2400 * k * p, fp: [[0, 2400 * k * p], [0.03, 3600 * k * p], [0.075, 3000 * k * p]], a: 0.006, d: 0.07, g: 0.12, vib: [38, 0.02] });
      chirp(0.08, 1); chirp(0.2, 1.12);
      send(v, 0.15);
    },
    portal_enter_old(v, o) {
      const p = o.p;
      if (v.pan) { const b = clamp(o.pan, -1, 1); v.pan.pan.setValueAtTime(clamp(b - 0.5, -1, 1), v.t); v.pan.pan.linearRampToValueAtTime(clamp(b + 0.5, -1, 1), v.t + 0.6); }
      nz(v, { color: 'pink', a: 0.25, d: 0.4, g: 0.36, type: 'bandpass', f: 300 * p, f2: 2800 * p, sw: 0.5, q: 2.5 });
      tone(v, { f: 900 * p, f2: 220 * p, gl: 0.6, a: 0.05, d: 0.55, g: 0.08, vib: [9, 0.04] });
      tone(v, { t: 0.5, f: 120, f2: 60, gl: 0.1, d: 0.15, g: 0.24 });
      send(v, 0.25);
    },
    portal_exit_old(v, o) {
      const p = o.p;
      if (v.pan) { const b = clamp(o.pan, -1, 1); v.pan.pan.setValueAtTime(clamp(b + 0.5, -1, 1), v.t); v.pan.pan.linearRampToValueAtTime(clamp(b - 0.5, -1, 1), v.t + 0.5); }
      nz(v, { color: 'pink', a: 0.45, d: 0.04, g: 0.36, type: 'bandpass', f: 2800 * p, f2: 350 * p, sw: 0.47, q: 2.5, expA: true });
      tone(v, { f: 220 * p, f2: 900 * p, gl: 0.45, a: 0.45, d: 0.05, g: 0.08, vib: [9, 0.04], expA: true });
      tone(v, { t: 0.45, f: 300 * p, f2: 900 * p, gl: 0.03, d: 0.05, g: 0.2 });
      send(v, 0.2);
    },
    bomb_fuse(v, o) {
      const p = o.p, dur = 2.5, t0 = v.t, tEnd = t0 + dur;
      // hiss with sputtering band
      const s = vnoise(v, 'white', t0, tEnd + 0.05);
      const bp = vf(v, 'bandpass', 5200 * p, 1.4);
      const lfo = vosc(v, 'sine', 7.3, t0, tEnd + 0.05), lg = vg(v, 900);
      lfo.connect(lg); lg.connect(bp.frequency);
      const hissAmp = vg(v, 0);
      hissAmp.gain.setValueAtTime(0, t0); hissAmp.gain.linearRampToValueAtTime(0.13, t0 + 0.06);
      hissAmp.gain.linearRampToValueAtTime(0.19, tEnd - 0.05); hissAmp.gain.linearRampToValueAtTime(0, tEnd);
      s.connect(bp); bp.connect(hissAmp); hissAmp.connect(v.out);
      // sparks
      const c = ctx.createBufferSource(); c.buffer = buf('crackle'); c.loop = true; vsrc(v, c, t0, tEnd + 0.05, rand() * 3);
      const hp = vf(v, 'highpass', 2200, 0.7), ca = vg(v, 0);
      ca.gain.setValueAtTime(0, t0); ca.gain.linearRampToValueAtTime(0.35, t0 + 0.05);
      ca.gain.linearRampToValueAtTime(0.55, tEnd - 0.05); ca.gain.linearRampToValueAtTime(0, tEnd);
      c.connect(hp); hp.connect(ca); ca.connect(v.out);
      // light igniting tick
      nz(v, { d: 0.01, g: 0.2, type: 'highpass', f: 3000 });
    },
    bomb_explode(v, o) {
      const p = o.p;
      const sh = ctx.createWaveShaper(); sh.curve = N.sat; v.nodes.push(sh);
      const shIn = vg(v, 1), shOut = vg(v, 0.75); shIn.connect(sh); sh.connect(shOut); shOut.connect(v.out);
      tone(v, { f: 110 * p, f2: 36 * p, gl: 0.35, a: 0.003, d: 0.9, g: 0.75, to: shIn });
      nz(v, { color: 'brown', a: 0.004, d: 1.2, g: 0.8, type: 'lowpass', f: 1800, f2: 150, sw: 0.6, q: 0.9, to: shIn });
      nz(v, { a: 0.001, d: 0.08, g: 0.26, type: 'bandpass', f: 2500, q: 0.7 });
      grains(v, { t: 0.08, dur: 0.9, n: 18, fmin: 600, fmax: 2500, g: 0.16, decay: 0.02, curve: 1.8 });
      nz(v, { color: 'brown', t: 0.05, a: 0.1, d: 1.4, g: 0.28, type: 'lowpass', f: 120 });
      send(v, 0.22);
    },
    glass_crack(v, o) {
      const p = o.p;
      nz(v, { d: 0.004, g: 0.36, type: 'highpass', f: 4000 });
      pings(v, { dur: 0.06, n: 6, fmin: 3000 * p, fmax: 7500 * p, g: 0.1, dmin: 0.03, dmax: 0.12 });
      modal(v, { f: 2400 * p, r: [1, 2.32, 4.25], d: 0.15, g: 0.09 });
      grains(v, { t: 0.003, dur: 0.05, n: 5, fmin: 4000, fmax: 7000, q: 2, g: 0.13, decay: 0.004 });
    },
    glass_break(v, o) {
      const p = o.p;
      nz(v, { a: 0.001, d: 0.18, g: 0.4, type: 'highpass', f: 1200 });
      tone(v, { f: 200 * p, f2: 90 * p, gl: 0.06, d: 0.08, g: 0.22 });
      pings(v, { dur: 0.9, n: 26, fmin: 2500 * p, fmax: 9000 * p, g: 0.11, dmin: 0.03, dmax: 0.25, curve: 2 });
      grains(v, { t: 0.01, dur: 0.5, n: 14, fmin: 3000, fmax: 8000, g: 0.15, decay: 0.01, curve: 1.6 });
      send(v, 0.15);
    },
    rock_hit_old(v, o) {
      const p = o.p, i = o.i, lvl = 0.35 + 0.65 * i;
      modal(v, { f: 210 * p, r: [1, 1.93, 3.2], amps: [1, 0.4, 0.15], d: 0.07, g: 0.3 * lvl });
      nz(v, { color: 'brown', a: 0.002, d: 0.14, g: 0.6 * lvl, type: 'lowpass', f: 600 });
      tone(v, { f: 115 * p, f2: 55 * p, gl: 0.08, d: 0.14, g: 0.4 * lvl });
      grains(v, { t: 0.005, dur: 0.12, n: 7, fmin: 900, fmax: 2200, g: 0.07 * lvl, decay: 0.008 });
    },
    wood_break(v, o) {
      const p = o.p;
      nz(v, { d: 0.005, g: 0.45, type: 'highpass', f: 2500 });
      grains(v, { t: 0.003, dur: 0.18, n: 12, fmin: 800 * p, fmax: 3000 * p, q: 1.5, g: 0.34, decay: 0.01 });
      modal(v, { f: 420 * p, r: MAT.wood.r, d: 0.08, g: 0.22 });
      modal(v, { t: 0.09, f: 620 * p, r: MAT.wood.r, d: 0.06, g: 0.13 });
      modal(v, { t: 0.21, f: 300 * p, r: MAT.wood.r, d: 0.07, g: 0.1 });
      tone(v, { type: 'sawtooth', f: 90 * p, f2: 60 * p, gl: 0.25, a: 0.01, d: 0.25, g: 0.1, lp: 700, lq: 5 });
      nz(v, { color: 'pink', d: 0.15, g: 0.2, type: 'bandpass', f: 1200, q: 0.8 });
    },
    splash(v, o) {
      const p = o.p;
      nz(v, { a: 0.002, d: 0.26, g: 0.42, type: 'bandpass', f: 2600 * p, f2: 900 * p, sw: 0.2, q: 0.5 });
      nz(v, { color: 'pink', a: 0.01, d: 0.45, g: 0.28, type: 'lowpass', f: 3000, f2: 600, sw: 0.4 });
      tone(v, { f: 400 * p, f2: 150 * p, gl: 0.08, d: 0.1, g: 0.22 });
      for (let k = 0; k < 7; k++) { const f = rr(900, 2400) * p; tone(v, { t: rr(0.1, 0.6), f, f2: f * 1.6, gl: 0.025, a: 0.002, d: 0.04, g: 0.06 }); }
    },
    lava_sizzle(v, o) {
      const p = o.p;
      nz(v, { a: 0.01, d: 0.9, g: 0.2, type: 'highpass', f: 3000 * p, f2: 5000 * p, sw: 0.8 });
      grains(v, { dur: 0.8, n: 22, fmin: 3000, fmax: 7000, g: 0.18, decay: 0.004 });
      tone(v, { f: 150 * p, f2: 70 * p, gl: 0.2, d: 0.25, g: 0.28 });
      tone(v, { t: 0.25, f: 120 * p, f2: 60 * p, gl: 0.15, d: 0.2, g: 0.14 });
      nz(v, { color: 'pink', a: 0.1, d: 0.8, g: 0.08, type: 'bandpass', f: 1800, q: 0.7 });
    },
    thunder_old(v, o) {
      const p = o.p;
      nz(v, { a: 0.01, d: 0.25, g: 0.1, type: 'bandpass', f: 1200 * p, q: 0.6, type2: 'lowpass', f3: 2200 });
      for (let k = 0; k < 4; k++) {
        nz(v, { color: 'brown', t: rr(0, 1.0) * (k ? 1 : 0.1), a: rr(0.1, 0.4), d: rr(1.0, 2.0), g: rr(0.35, 0.55), type: 'lowpass', f: rr(160, 300) * p, q: 0.8 });
      }
      send(v, 0.3);
    },
    wind_gust(v, o) {
      const p = o.p;
      if (v.pan) { const b = clamp(o.pan, -1, 1); v.pan.pan.setValueAtTime(clamp(b - 0.4, -1, 1), v.t); v.pan.pan.linearRampToValueAtTime(clamp(b + 0.4, -1, 1), v.t + 1.5); }
      nz(v, { color: 'pink', a: 0.6, hold: 0.2, d: 0.8, g: 0.36, type: 'bandpass', fp: [[0, 350 * p], [0.7, 1300 * p], [1.6, 500 * p]], q: 1.4 });
      nz(v, { a: 0.6, hold: 0.15, d: 0.7, g: 0.07, type: 'bandpass', fp: [[0, 900 * p], [0.7, 1700 * p], [1.5, 1100 * p]], q: 14 });
    },
    motor_tick(v, o) {
      const p = o.p * ((tickTock++ & 1) ? 0.84 : 1);
      tone(v, { f: 3400 * p, a: 0.0003, d: 0.012, g: 0.18 });
      nz(v, { d: 0.004, g: 0.24, type: 'highpass', f: 5000 });
      modal(v, { f: 1800 * p, r: [1, 2.756], d: 0.025, g: 0.08 });
      tone(v, { f: 600 * p, f2: 400 * p, gl: 0.02, d: 0.02, g: 0.08 });
    },
    rewind(v, o) {
      const p = o.p, t0 = v.t, T = 0.85;
      const saw = vosc(v, 'sawtooth', 180 * p, t0, t0 + T + 0.05);
      saw.frequency.setValueAtTime(180 * p, t0); saw.frequency.exponentialRampToValueAtTime(1400 * p, t0 + T);
      const wob = vosc(v, 'sine', 13, t0, t0 + T + 0.05), wg = vg(v, 35); wob.connect(wg); wg.connect(saw.detune);
      const bp = vf(v, 'bandpass', 360 * p, 2);
      bp.frequency.setValueAtTime(360 * p, t0); bp.frequency.exponentialRampToValueAtTime(2800 * p, t0 + T);
      const trem = vg(v, 0.55), tl = vosc(v, 'square', 8, t0, t0 + T + 0.05), tlg = vg(v, 0.45);
      tl.frequency.setValueAtTime(8, t0); tl.frequency.exponentialRampToValueAtTime(32, t0 + T);
      tl.connect(tlg); tlg.connect(trem.gain);
      const amp = vg(v, 0); env(amp.gain, t0, 0.05, 0.13, T - 0.12, 0.08);
      saw.connect(bp); bp.connect(trem); trem.connect(amp); amp.connect(v.out);
      nz(v, { color: 'pink', a: 0.1, hold: 0.6, d: 0.15, g: 0.13, type: 'bandpass', f: 800 * p, f2: 4000 * p, sw: 0.8, q: 1.2 });
      tone(v, { t: T, f: 900 * p, f2: 600 * p, gl: 0.03, d: 0.03, g: 0.1 });
    },
    // squish: egg lands on a foam/sponge pad ("safe landing"). Soft attacks only, no clicks.
    squish_old(v, o) {
      const p = o.p, i = o.i, lvl = 0.25 + 0.6 * i;
      tone(v, { f: 165 * p, f2: 85 * p, gl: 0.08, a: 0.006, d: 0.08 + 0.05 * i, g: lvl * 0.6 });
      nz(v, { color: 'pink', a: 0.008, d: 0.07 + 0.03 * i, g: lvl * 0.4, type: 'lowpass', f: 950 * p, f2: 320 * p, sw: 0.09, q: 0.9 });
      nz(v, { color: 'pink', t: 0.018, a: 0.028, d: 0.07, g: lvl * 0.14, type: 'bandpass', f: 1250 * p, f2: 650 * p, sw: 0.09, q: 1.4, type2: 'lowpass', f3: 2400 });
      tone(v, { t: 0.014, f: 320 * p, f2: 170 * p, gl: 0.05, a: 0.008, d: 0.05, g: lvl * 0.1 });
    },
    // a ring passes a detent: a short, dry ratchet click in the vault's own material (o.i = how fast it is turning)
    ring_tick_old(v, o) {
      const p = o.p, i = o.i, m = MAT[st.material];
      nz(v, { color: 'pink', a: 0.0004, d: 0.004 + 0.004 * i, g: 0.1 + 0.08 * i, type: 'bandpass', f: 2600 * p, q: 2.2 });
      modal(v, { f: m.f * 2.1 * p, r: [1, 2.3], d: Math.min(m.d, 0.04) * 0.5, g: 0.04 + 0.04 * i });
      tone(v, { f: 420 * p, f2: 300 * p, gl: 0.012, a: 0.001, d: 0.014, g: 0.05 + 0.04 * i });
    },
    // an egg lands with weight: the harder the hit (o.i), the lower and longer the body thump under the shell knock
    egg_land(v, o) {
      const p = o.p, i = o.i, m = MAT[st.material], lvl = 0.16 + 0.5 * i, f0 = (150 - 55 * i) * p;
      tone(v, { f: f0 * 1.5, f2: f0 * 0.55, gl: 0.07 + 0.05 * i, a: 0.002, d: 0.08 + 0.12 * i, g: lvl * 0.95 });
      nz(v, { color: 'brown', a: 0.001, d: 0.03 + 0.06 * i, g: lvl * 0.55, type: 'lowpass', f: 420 + 260 * i });
      modal(v, { f: rr(1500, 1700) * p * (1 - 0.15 * i), r: [1, 1.58, 2.37], amps: [1, 0.55, 0.3], d: 0.018 + 0.02 * i, g: lvl * 0.2 });
      modal(v, { f: m.f * rr(0.92, 1.02) * (1 - 0.12 * i), r: m.r, d: m.d * (0.6 + 0.8 * i), g: lvl * 0.34 });
      nz(v, { color: 'pink', a: 0.0006, d: 0.01 + 0.03 * i, g: lvl * m.n * 0.5, type: 'bandpass', f: m.nf * (0.55 + 0.4 * i), q: m.nq });
    },
    // a close shave past a thorn: a quick breath of air and one glassy ping
    near_miss(v, o) {
      const p = o.p;
      nz(v, { color: 'white', a: 0.03, d: 0.11, g: 0.16, type: 'bandpass', f: 900 * p, f2: 3600 * p, sw: 0.12, q: 1.6 });
      tone(v, { t: 0.07, f: 2350 * p, a: 0.001, d: 0.12, g: 0.07 });
      tone(v, { t: 0.07, type: 'triangle', f: 3520 * p, a: 0.001, d: 0.06, g: 0.03 });
    },
    // a prize lands in the HUD: a soft rising pop
    slot_lever(v, o) { // the Lucky Spin's lever: a ratchet going down, a thunk at the bottom, the spring coming back
      for (let k = 0; k < 4; k++) { nz(v, { t: k * 0.032, a: 0.0004, d: 0.006, g: 0.22, type: 'bandpass', f: 2400 - k * 260, q: 3 }); modal(v, { t: k * 0.032, f: 900 - k * 90, r: [1, 2.4], amps: [1, 0.3], d: 0.02, g: 0.1 }); }
      knock(v, { t: 0.14, f: 210, f2: 95, d: 0.12, g: 0.38, nf: 1100, n: 0.4 });
      tone(v, { type: 'triangle', t: 0.15, f: 300, fp: [[0, 300], [0.05, 520], [0.12, 380], [0.2, 440]], a: 0.004, d: 0.22, g: 0.07, vib: [22, 0.03] });
    },
    slot_spin(v, o) { // the reels run: a soft whirr that winds up, holds, and sinks as they slow (o.i: how long)
      const d = 1.4 + 1.8 * o.i;
      nz(v, { color: 'pink', a: 0.18, hold: d * 0.45, d: d * 0.55, g: 0.17, type: 'bandpass', f: 520, f2: 1500, sw: 0.25, q: 1.6 });
      tone(v, { type: 'triangle', f: 90, fp: [[0, 90], [0.25, 190], [d * 0.5, 180], [d, 80]], a: 0.2, hold: d * 0.4, d: d * 0.6, g: 0.05, lp: 700 });
    },
    slot_tick(v, o) { // a picture passes the row: a light metal detent
      const p = o.p;
      nz(v, { a: 0.0003, d: 0.003, g: 0.14, type: 'bandpass', f: 3400 * p, q: 3 });
      modal(v, { f: 1700 * p, r: [1, 2.9], amps: [1, 0.25], d: 0.018, g: 0.11 });
    },
    slot_stop(v, o) { // a reel locks: a firm clunk and a small bell, a step higher for each reel
      const p = o.pitch;
      knock(v, { f: 260, f2: 120, d: 0.09, g: 0.42, nf: 1300, n: 0.5 });
      nz(v, { a: 0.0005, d: 0.012, g: 0.2, type: 'highpass', f: 3000 });
      bell(v, { t: 0.012, f: 784 * p, d: 0.5, g: 0.12 });
      send(v, 0.15);
    },
    slot_win(v, o) { // three of a kind: a run up a major chord into a held chord, with coins of light (o.i: how big the prize)
      const p = o.pitch, i = o.i, C5 = 523.25 * p, run = i > 0.7 ? [1, 1.26, 1.5, 2, 2.52, 3, 4] : [1, 1.26, 1.5, 2, 2.52];
      run.forEach((k, j) => { const t = j * 0.07; chime(v, { t, f: C5 * k, d: 0.35, g: 0.14, o2: 0.4 }); tone(v, { type: 'square', t, f: C5 * k, a: 0.002, d: 0.06, g: 0.025, lp: 2600 }); });
      const T = run.length * 0.07 + 0.03;
      for (const k of [2, 2.52, 3, 4]) bell(v, { t: T, f: C5 * k, d: 1.1 + 0.5 * i, g: 0.09 });
      for (const k of [0.5, 1, 1.5]) tone(v, { type: 'triangle', t: T, f: C5 * k, a: 0.008, hold: 0.15, d: 0.5, g: 0.05, lp: 2800 });
      pings(v, { t: T + 0.05, dur: 0.6 + 0.6 * i, n: 8 + Math.round(12 * i), fmin: 2800, fmax: 7600, g: 0.035, dmin: 0.03, dmax: 0.09 });
      send(v, 0.3);
    },
    slot_miss(v, o) { // three villains: the machine sags, three notes stepping down and a long sliding last one, a dull thump
      const p = o.pitch, G4 = 392 * p, steps = [1, 0.944, 0.891];
      steps.forEach((k, j) => { const t = j * 0.19; tone(v, { type: 'sawtooth', t, f: G4 * k, a: 0.012, hold: 0.07, d: 0.1, g: 0.075, lp: 1500 }); tone(v, { type: 'triangle', t, f: G4 * k * 0.5, a: 0.012, hold: 0.07, d: 0.1, g: 0.09 }); });
      const T = steps.length * 0.19;
      tone(v, { type: 'sawtooth', t: T, f: G4 * 0.84, f2: G4 * 0.56, gl: 0.6, a: 0.015, hold: 0.25, d: 0.4, g: 0.08, lp: 1200 });
      tone(v, { type: 'triangle', t: T, f: G4 * 0.42, f2: G4 * 0.28, gl: 0.6, a: 0.015, hold: 0.25, d: 0.4, g: 0.1 });
      knock(v, { t: T + 0.02, f: 150, f2: 70, d: 0.16, g: 0.3, nf: 500, n: 0.3 });
      send(v, 0.18);
    },
    hud_pop(v, o) {
      const p = o.p;
      tone(v, { f: 620 * p, f2: 1240 * p, gl: 0.05, a: 0.002, d: 0.09, g: 0.2 });
      tone(v, { type: 'triangle', f: 1860 * p, a: 0.001, d: 0.05, g: 0.05 });
    },
    score_tick(v, o) {
      const p = o.p;
      tone(v, { f: 2000 * p, a: 0.0008, d: 0.025, g: 0.16 });
      tone(v, { type: 'triangle', f: 4000 * p, a: 0.0005, d: 0.01, g: 0.035 });
    },
    countdown(v, o) {
      const p = o.pitch, go = o.i >= 0.5;
      if (!go) {
        tone(v, { f: 880 * p, a: 0.006, hold: 0.06, d: 0.12, g: 0.22 });
        tone(v, { type: 'triangle', f: 880 * p, a: 0.006, hold: 0.06, d: 0.1, g: 0.06, lp: 3000 });
      } else {
        for (const k of [1, 1.335]) {
          tone(v, { f: 1318.5 * k * p, a: 0.006, hold: 0.14, d: 0.3, g: 0.17 });
          tone(v, { type: 'triangle', f: 1318.5 * k * p, a: 0.006, hold: 0.14, d: 0.25, g: 0.04, lp: 4000 });
        }
        send(v, 0.2);
      }
    },
    // ---- hero beats added for phone play
    power_pickup(v, o) { // an orb taken: a quick upward zip into two bright chime notes (the power's own sound plays under it)
      const p = o.pitch;
      tone(v, { f: 700 * p, f2: 2100 * p, gl: 0.08, a: 0.004, d: 0.07, g: 0.16 });
      chime(v, { t: 0.06, f: 1318.5 * p, d: 0.28, g: 0.22 });
      chime(v, { t: 0.11, f: 1975.5 * p, d: 0.4, g: 0.2 });
      send(v, 0.08);
    },
    strike_launch(v, o) { // Chick Strike leaves the wing: the old app's whoosh with a rising chirp on it
      const p = o.p;
      nz(v, { color: 'pink', a: 0.09, d: 0.16, g: 0.5, type: 'bandpass', f: 500 * p, f2: 3200 * p, sw: 0.22, q: 1.1 });
      tone(v, { type: 'triangle', t: 0.03, f: 600 * p, f2: 1600 * p, gl: 0.14, a: 0.01, d: 0.12, g: 0.14 });
      tone(v, { t: 0.12, f: 2200 * p, a: 0.002, d: 0.08, g: 0.06 });
    },
    strike_hit_old(v, o) { // Chick Strike lands: a punchy thump, a knock and a bright crack, then one bell
      const p = o.p;
      nz(v, { a: 0.0003, d: 0.016, g: 0.55, type: 'highpass', f: 3000 });
      knock(v, { f: 520 * p, f2: 210 * p, d: 0.13, g: 0.55, nf: 1600, n: 0.45 });
      tone(v, { f: 260 * p, f2: 160 * p, gl: 0.06, a: 0.001, d: 0.12, g: 0.4 });
      chime(v, { t: 0.02, f: 1568 * p, d: 0.3, g: 0.12 });
      send(v, 0.08);
    },
    crow_old(v, o) { // the rooster ally: cock-a-doodle-doo, a buzzy voice through two formants, last syllable long
      const p = o.p, f0 = 560 * p;
      const syl = (t, f1, f2, d, g) => {
        const t0 = v.t + t, o1 = vosc(v, 'sawtooth', f1, t0, t0 + d + 0.05), o2 = vosc(v, 'square', f1 * 0.5, t0, t0 + d + 0.05);
        o1.frequency.setValueAtTime(fc(f1), t0); o1.frequency.linearRampToValueAtTime(fc(f2), t0 + d * 0.6); o1.frequency.linearRampToValueAtTime(fc(f2 * 0.9), t0 + d);
        o2.frequency.setValueAtTime(fc(f1 * 0.5), t0); o2.frequency.linearRampToValueAtTime(fc(f2 * 0.5), t0 + d * 0.6); o2.frequency.linearRampToValueAtTime(fc(f2 * 0.45), t0 + d);
        const lf = vosc(v, 'sine', 24, t0, t0 + d + 0.05), lg = vg(v, f1 * 0.025); lf.connect(lg); lg.connect(o1.frequency);
        const og = vg(v, 0.35); o2.connect(og);
        const b1 = vf(v, 'bandpass', 1100, 3), b2 = vf(v, 'bandpass', 2500, 4), amp = vg(v, 0);
        o1.connect(b1); o1.connect(b2); og.connect(b1);
        b1.connect(amp); b2.connect(amp); amp.connect(v.out);
        amp.gain.setValueAtTime(0, t0); amp.gain.linearRampToValueAtTime(g, t0 + 0.02);
        amp.gain.setValueAtTime(g, t0 + d * 0.75); amp.gain.exponentialRampToValueAtTime(g * 0.01, t0 + d); amp.gain.setValueAtTime(0, t0 + d + 0.01);
      };
      syl(0, f0, f0 * 1.15, 0.1, 0.55);
      syl(0.13, f0 * 1.1, f0 * 1.25, 0.09, 0.5);
      syl(0.25, f0 * 1.2, f0 * 1.45, 0.12, 0.6);
      syl(0.41, f0 * 1.4, f0 * 1.6, 0.42, 0.6);
      // the crow's shockwave: a low whoomp that sweeps down (rebuilt as harmonics by the phone master)
      nz(v, { t: 0.5, color: 'pink', a: 0.03, d: 0.4, g: 0.35, type: 'lowpass', f: 3200, f2: 350, sw: 0.35, q: 0.9 });
      tone(v, { t: 0.5, f: 240, f2: 110, gl: 0.25, a: 0.01, d: 0.35, g: 0.3 });
      send(v, 0.1);
    },
    wing_bat(v, o) { // the hen bats the strike chick off her wing: a feathery whap with a little thump
      const p = o.p;
      nz(v, { color: 'pink', a: 0.012, d: 0.09, g: 0.5, type: 'bandpass', f: 1300 * p, f2: 800 * p, q: 0.9 });
      nz(v, { a: 0.003, d: 0.03, g: 0.2, type: 'highpass', f: 3500 });
      tone(v, { f: 300 * p, f2: 170 * p, gl: 0.05, a: 0.002, d: 0.07, g: 0.3 });
    },
    decoy_peep(v, o) { // the decoy chick: three little peeps
      const p = o.p;
      for (let k = 0; k < 3; k++) { const f = rr(2900, 3400) * p, t = k * rr(0.09, 0.12); tone(v, { t, f, fp: [[0, f], [0.03, f * 1.18], [0.06, f * 0.95]], a: 0.004, d: 0.06, g: 0.16 }); }
    },
    goose_honk(v, o) { // the goose ally: two nasal honks
      const p = o.p;
      voice(v, { t: 0, pts: [[0, 360 * p], [0.08, 390 * p], [0.16, 320 * p]], fm: [1100, 2300], q: 4, d: 0.17, g: 0.75 });
      voice(v, { t: 0.22, pts: [[0, 380 * p], [0.1, 410 * p], [0.2, 330 * p]], fm: [1150, 2400], q: 4, d: 0.21, g: 0.8 });
    },
    power_use(v, o) { // a power wakes up on the eggs: a rising shimmer
      const p = o.p;
      nz(v, { a: 0.12, d: 0.15, g: 0.12, type: 'bandpass', f: 1500 * p, f2: 6000 * p, sw: 0.25, q: 1.5, expA: true });
      tone(v, { f: 880 * p, f2: 1760 * p, gl: 0.2, a: 0.02, d: 0.2, g: 0.12 });
      chime(v, { t: 0.2, f: 1760 * p, d: 0.3, g: 0.12 });
    },
    snake_hiss(v, o) { // a long breathy hiss with a flutter
      const p = o.p, r = nz(v, { a: 0.05, hold: 0.12, d: 0.3, g: 0.34, type: 'bandpass', f: 5200 * p, q: 1.3 });
      const l = vosc(v, 'sine', 17, r.t0, r.tEnd), lg = vg(v, 0.12); l.connect(lg); lg.connect(r.amp.gain);
      nz(v, { a: 0.04, d: 0.25, g: 0.08, type: 'highpass', f: 8000 });
    },
    snake_strike_old(v, o) { // the lunge: a sharp hiss burst and a snap of the jaws
      const p = o.p;
      nz(v, { a: 0.008, d: 0.12, g: 0.4, type: 'bandpass', f: 4500 * p, f2: 6500 * p, q: 1.2 });
      knock(v, { t: 0.07, f: 700 * p, f2: 300 * p, d: 0.06, g: 0.4, nf: 2400, n: 0.6 });
    },
    eagle_screech(v, o) { // a raptor's scream: a rough falling cry high up
      const p = o.p;
      voice(v, { pts: [[0, 2400 * p], [0.06, 3000 * p], [0.3, 2100 * p], [0.42, 1700 * p]], fm: [2800, 4200], q: 3, d: 0.42, g: 0.5, vib: [32, 0.03] });
      nz(v, { a: 0.02, d: 0.3, g: 0.08, type: 'bandpass', f: 3500, q: 2 });
    },
    eagle_dive(v, o) { // a falling whistle and rushing air
      const p = o.p;
      tone(v, { f: 3200 * p, f2: 900 * p, gl: 0.5, a: 0.06, d: 0.5, g: 0.1 });
      nz(v, { color: 'pink', a: 0.25, d: 0.3, g: 0.35, type: 'bandpass', f: 600 * p, f2: 2400 * p, sw: 0.5, q: 1.2 });
    },
    rat_squeak(v, o) { // two quick squeaks
      const p = o.p;
      for (let k = 0; k < 2; k++) { const f = rr(3200, 4200) * p, t = k * 0.09; tone(v, { t, f, fp: [[0, f * 0.9], [0.025, f * 1.15], [0.06, f]], a: 0.003, d: 0.06, g: 0.14, vib: [45, 0.03] }); }
    },
    weasel_chitter(v, o) { // a fast chatter of clicks and chirps
      const p = o.p, n = 5 + Math.floor(rand() * 3);
      for (let k = 0; k < n; k++) {
        const t = k * rr(0.03, 0.045), f = rr(1700, 2500) * p;
        tone(v, { type: 'square', t, f, f2: f * 0.8, gl: 0.025, a: 0.002, d: 0.03, g: 0.08, lp: 3500 });
        nz(v, { t, a: 0.0005, d: 0.01, g: 0.12, type: 'bandpass', f: 3500, q: 2 });
      }
    },
    // The weasel's voice (2026-11-20, mykee did not like the old chitter, a burst of square-wave clicks): three little
    // character sounds instead, all voiced and above ~700 Hz so a phone plays them cleanly.
    weasel_snicker(v, o) { // "hee-hee-hee-hee": a sly giggle, each "hee" flicks up, the run slides down and slows
      const p = o.p, n = 4;
      for (let k = 0; k < n; k++) {
        const t = k * 0.085 + k * k * 0.006, f = (1180 - k * 95) * p;
        voice(v, { t, pts: [[0, f * 0.86], [0.022, f * 1.08], [0.07, f * 0.82]], fm: [1500 * p, 3100 * p], q: 3.2, d: 0.07, g: 0.34 - k * 0.04 });
        nz(v, { t, a: 0.004, d: 0.035, g: 0.045, type: 'bandpass', f: 4200, q: 1.4 }); // the breath on each "h"
      }
    },
    weasel_sniff(v, o) { // it is about to pounce: two quick sniffs and a curious little "mm?" that rises
      const p = o.p;
      for (const t of [0, 0.11]) nz(v, { t, a: 0.02, d: 0.045, g: 0.11, type: 'bandpass', f: 2200 * p, f2: 4800 * p, sw: 0.06, q: 2.2 });
      voice(v, { t: 0.24, pts: [[0, 820 * p], [0.05, 860 * p], [0.14, 1240 * p]], fm: [1300 * p, 2800 * p], q: 3, d: 0.15, g: 0.26 });
    },
    weasel_yelp(v, o) { // bonked or chased off: a startled "yipe!" that shoots up and tumbles down, then two pattering steps
      const p = o.p;
      voice(v, { pts: [[0, 950 * p], [0.035, 1900 * p], [0.09, 1500 * p], [0.2, 760 * p]], fm: [1700 * p, 3300 * p], q: 2.6, d: 0.2, g: 0.42, vib: [38, 0.03] });
      for (const t of [0.22, 0.29]) nz(v, { t, a: 0.001, d: 0.02, g: 0.07, type: 'bandpass', f: 2600, q: 2.5 });
    },
    tongue_lick_old(v, o) { // a sticky tongue out and back: a bright thwip up, then a small wet "tok" (kept above 600 Hz: low sweeps read as rude noises on phone speakers)
      const p = o.p;
      nz(v, { color: 'pink', a: 0.006, d: 0.06, g: 0.3, type: 'bandpass', f: 1200 * p, f2: 4200 * p, sw: 0.05, q: 1.8 });
      tone(v, { f: 700 * p, f2: 1900 * p, gl: 0.05, a: 0.003, d: 0.05, g: 0.12 });
      modal(v, { t: 0.09, f: 1500 * p, r: [1, 1.8], d: 0.035, g: 0.16 });
      nz(v, { t: 0.09, a: 0.0005, d: 0.012, g: 0.15, type: 'bandpass', f: 2600 * p, q: 2 });
    },
    gecko_chirp(v, o) { // a gecko's call: three or four quick bright chirps over dry clicks, no low end
      const p = o.p, n = 3 + (rand() < 0.4 ? 1 : 0);
      for (let k = 0; k < n; k++) {
        const t = k * rr(0.065, 0.08), f = rr(2300, 2700) * p * (1 - k * 0.04);
        tone(v, { t, f, fp: [[0, f * 0.85], [0.018, f * 1.12], [0.04, f]], a: 0.002, d: 0.045, g: 0.16 });
        nz(v, { t, a: 0.0004, d: 0.008, g: 0.18, type: 'bandpass', f: 4200 * p, q: 2.5 });
      }
    },
    frost_lick(v, o) { // the frost gecko's lick: a quick bright tongue swipe, then ice crystallising with a chime
      const p = o.p;
      nz(v, { a: 0.006, d: 0.06, g: 0.3, type: 'bandpass', f: 2500 * p, f2: 6500 * p, sw: 0.06, q: 1.6 });
      tone(v, { f: 1400 * p, f2: 2800 * p, gl: 0.05, a: 0.003, d: 0.05, g: 0.08 });
      nz(v, { t: 0.07, a: 0.04, d: 0.28, g: 0.1, type: 'highpass', f: 6000 });
      pings(v, { t: 0.07, dur: 0.3, n: 10, fmin: 3500 * p, fmax: 8000 * p, g: 0.07, dmin: 0.05, dmax: 0.2 });
      chime(v, { t: 0.08, f: 2093 * p, d: 0.45, g: 0.1, o2: 0.4 });
      chime(v, { t: 0.14, f: 3136 * p, d: 0.4, g: 0.06 });
    },
    sal_call(v, o) { // the lava salamander's voice: a little dragon "rrr-ah!" with a rolled purr, then embers crackling
      const p = o.p;
      voice(v, { pts: [[0, 330 * p], [0.12, 420 * p], [0.22, 560 * p], [0.36, 400 * p]], fm: [1000 * p, 2500 * p], q: 3, d: 0.38, g: 0.24, vib: [26, 0.07] });
      grains(v, { t: 0.15, dur: 0.35, n: 10, fmin: 2500, fmax: 6000, g: 0.12, decay: 0.004 });
      chime(v, { t: 0.2, f: 1568 * p, d: 0.3, g: 0.05 });
    },
    sal_charge_old(v, o) { // embers gathering in its throat before a breath: a rising crackle and shimmer
      const p = o.p;
      nz(v, { a: 0.3, d: 0.08, g: 0.22, type: 'bandpass', f: 1200 * p, f2: 3500 * p, sw: 0.35, q: 1.5, expA: true });
      grains(v, { dur: 0.4, n: 14, fmin: 2000, fmax: 6000, g: 0.12, decay: 0.004, curve: 0.6, fade: -0.6 });
      tone(v, { f: 520 * p, f2: 1040 * p, gl: 0.35, a: 0.3, d: 0.08, g: 0.06, vib: [18, 0.03] });
    },
    sal_breath(v, o) { // the salamander's fire breath: a warm rising fwoosh, ember crackle and a bright flare on top (no rumble)
      const p = o.p;
      nz(v, { color: 'pink', a: 0.06, hold: 0.08, d: 0.35, g: 0.42, type: 'bandpass', f: 900 * p, f2: 2600 * p, sw: 0.25, q: 0.9, type2: 'highpass', f3: 500 });
      nz(v, { a: 0.05, d: 0.3, g: 0.08, type: 'highpass', f: 5000 });
      grains(v, { t: 0.06, dur: 0.5, n: 18, fmin: 1800 * p, fmax: 5500 * p, g: 0.17, decay: 0.005 });
      tone(v, { type: 'triangle', f: 660 * p, f2: 1320 * p, gl: 0.3, a: 0.05, d: 0.3, g: 0.05 });
    },
    sal_yelp_old(v, o) { // the salamander hit: a short surprised squeak and a puff of sparks
      const p = o.p;
      voice(v, { pts: [[0, 620 * p], [0.05, 900 * p], [0.18, 520 * p]], fm: [1200 * p, 2800 * p], q: 3, d: 0.18, g: 0.22 });
      grains(v, { t: 0.02, dur: 0.15, n: 6, fmin: 3000, fmax: 6500, g: 0.1, decay: 0.004 });
    },
    sal_huff(v, o) { // a dismissive little huff with a few sparks
      const p = o.p;
      nz(v, { color: 'pink', a: 0.015, d: 0.1, g: 0.6, type: 'bandpass', f: 900 * p, f2: 1600 * p, sw: 0.1, q: 1.2 });
      grains(v, { t: 0.02, dur: 0.12, n: 4, fmin: 2500, fmax: 5000, g: 0.2, decay: 0.004 });
    },
    ember_hiss(v, o) { // steam / a scorch: a bright sizzle with crackle, no low tone
      const p = o.p;
      nz(v, { a: 0.01, d: 0.45, g: 0.2, type: 'highpass', f: 3000 * p, f2: 5500 * p, sw: 0.4 });
      grains(v, { dur: 0.4, n: 14, fmin: 2500, fmax: 7000, g: 0.14, decay: 0.004 });
      nz(v, { color: 'pink', a: 0.03, d: 0.3, g: 0.07, type: 'bandpass', f: 2200 * p, q: 0.8 });
    },
    fire_breath(v, o) { // a salamander / dragon breath: a roaring whoosh with crackle
      const p = o.p;
      nz(v, { color: 'pink', a: 0.04, hold: 0.1, d: 0.35, g: 0.5, type: 'bandpass', f: 500 * p, f2: 2200 * p, sw: 0.2, q: 0.8 });
      nz(v, { a: 0.03, d: 0.3, g: 0.08, type: 'highpass', f: 4000 });
      grains(v, { t: 0.05, dur: 0.4, n: 12, fmin: 1500, fmax: 4500, g: 0.16, decay: 0.006 });
    },
    crab_snap(v, o) { // claws: two hard clacks
      const p = o.p;
      for (const t of [0, rr(0.05, 0.08)]) {
        nz(v, { t, a: 0.0003, d: 0.015, g: 0.5, type: 'bandpass', f: 3000 * p, q: 2 });
        modal(v, { t, f: 1700 * p, r: [1, 2.3, 3.9], d: 0.04, g: 0.18 });
      }
    },
    ink_squirt(v, o) { // an octopus jet / ink: a wet bloop and a squirt
      const p = o.p;
      tone(v, { f: 520 * p, f2: 160 * p, gl: 0.12, a: 0.004, d: 0.14, g: 0.4 });
      nz(v, { color: 'pink', t: 0.03, a: 0.02, d: 0.18, g: 0.3, type: 'bandpass', f: 1800 * p, f2: 700 * p, q: 1.4 });
      tone(v, { t: 0.1, f: 900 * p, f2: 1800 * p, gl: 0.04, a: 0.002, d: 0.04, g: 0.12 });
    },
    gator_snap_old(v, o) { // a heavy jaw chomp
      const p = o.p;
      nz(v, { a: 0.0005, d: 0.02, g: 0.45, type: 'bandpass', f: 2200 * p, q: 1.2 });
      knock(v, { f: 420 * p, f2: 160 * p, d: 0.16, g: 0.6, nf: 900, n: 0.5 });
      modal(v, { f: 850 * p, r: [1, 2.1, 3.3], d: 0.06, g: 0.15 });
    },
    gear_whir(v, o) { // clockwork winding: a ratchet speeding up over a motor whine
      const p = o.p;
      let t = 0;
      for (let k = 0; k < 7; k++) { nz(v, { t, a: 0.0004, d: 0.008, g: 0.22, type: 'bandpass', f: 3200 * p, q: 2.5 }); modal(v, { t, f: 1900 * p, r: [1, 2.756], d: 0.02, g: 0.05 }); t += 0.07 - k * 0.007; }
      tone(v, { type: 'triangle', f: 420 * p, f2: 900 * p, gl: t, a: 0.05, d: t, g: 0.05, lp: 2000 });
    },
    mosquito(v, o) { // a thin whine that swells and fades
      const p = o.p;
      tone(v, { type: 'sawtooth', f: 620 * p, a: 0.12, hold: 0.15, d: 0.25, g: 0.06, lp: 2400, lq: 4, vib: [11, 0.04] });
    },
    jelly_zap(v, o) { // a jellyfish sting: an electric buzz
      const p = o.p;
      tone(v, { type: 'sawtooth', f: 110 * p, a: 0.003, hold: 0.12, d: 0.1, g: 0.25, lp: 3000, lq: 2 });
      tone(v, { type: 'square', f: 1600 * p, a: 0.002, hold: 0.08, d: 0.08, g: 0.04, vib: [60, 0.1] });
      grains(v, { dur: 0.22, n: 10, fmin: 2500, fmax: 6000, g: 0.25, decay: 0.003 });
    },
    puff_swell_old(v, o) { // a puffer fish blowing up: a rising bubbly inflate
      const p = o.p;
      tone(v, { f: 220 * p, f2: 760 * p, gl: 0.3, a: 0.05, d: 0.32, g: 0.25, vib: [14, 0.05] });
      nz(v, { color: 'pink', a: 0.1, d: 0.25, g: 0.12, type: 'bandpass', f: 600 * p, f2: 1800 * p, sw: 0.3, q: 2 });
    },
    creature_hurt_old(v, o) { // any villain hit: a squawky "oof" over a thump (pitch tells big from small)
      const p = o.p;
      knock(v, { f: 360 * p, f2: 200 * p, d: 0.08, g: 0.35, nf: 1500, n: 0.5 });
      voice(v, { t: 0.02, pts: [[0, 700 * p], [0.05, 900 * p], [0.2, 420 * p]], fm: [900 * p, 2200 * p], q: 3, d: 0.2, g: 0.5 });
    },
    stun_stars(v, o) { // dazed: a wobbly boing and stars twinkling round its head
      const p = o.p;
      tone(v, { f: 380 * p, fp: [[0, 380 * p], [0.08, 700 * p], [0.3, 360 * p]], a: 0.004, d: 0.3, g: 0.22, vib: [9, 0.06] });
      [2637, 3136, 3520, 3136].forEach((f, k) => tone(v, { t: 0.08 + k * 0.08, f: f * p, a: 0.002, d: 0.12, g: 0.06 }));
    },
    boss_roar_old(v, o) { // a boss's voice: a big growling roar (formants up where a phone can play them)
      const p = o.p;
      voice(v, { pts: [[0, 120 * p], [0.15, 165 * p], [0.55, 95 * p]], fm: [650, 1400], q: 2.5, d: 0.6, g: 0.9, vib: [7, 0.04] });
      nz(v, { color: 'pink', a: 0.06, d: 0.5, g: 0.25, type: 'bandpass', f: 900, q: 1.2 });
    },
    boss_slam_old(v, o) { // a boss attack lands: a heavy thump and a rattle
      const p = o.p;
      knock(v, { f: 260 * p, f2: 110 * p, d: 0.25, g: 0.7, nf: 700, n: 0.6 });
      nz(v, { a: 0.0005, d: 0.02, g: 0.4, type: 'bandpass', f: 2500, q: 1 });
      grains(v, { t: 0.03, dur: 0.25, n: 9, fmin: 600, fmax: 2200, g: 0.15, decay: 0.012 });
    },
    // ---- 2026-11-20: 22 effects rebuilt as small cartoon foley in the warm, wooden world of egg_save / cluck / the
    // weasel's voice: a transient (what touched), a body (what it is made of), a character tail (what it feels like),
    // with the body kept between ~300 Hz and 4 kHz where a phone speaker plays. The old versions stay as '<name>_old'.
    grab(v, o) { // the hand takes the ring: a soft wooden "tok" (a little of the vault's own material under it)
      const p = o.p, m = MAT[st.material];
      nz(v, { a: 0.0004, d: 0.004, g: 0.1, type: 'bandpass', f: 3200 * p, q: 2 });                       // fingertip
      modal(v, { f: 640 * p, r: [1, 2.45, 3.9], amps: [1, 0.45, 0.2], d: 0.055, g: 0.23 });               // wood
      tone(v, { type: 'triangle', f: 560 * p, f2: 440 * p, gl: 0.03, a: 0.001, d: 0.04, g: 0.08 });         // the "o" of tok
      modal(v, { f: m.f * p, r: m.r.slice(0, 2), d: Math.min(m.d, 0.05) * 0.6, g: 0.05 });
    },
    release(v, o) { // and lets go: a lighter "tk-up", the pitch lifting
      const p = o.p;
      nz(v, { a: 0.0003, d: 0.003, g: 0.08, type: 'bandpass', f: 4200 * p, q: 2 });
      modal(v, { f: 880 * p, r: [1, 2.6], amps: [1, 0.35], d: 0.03, g: 0.18 });
      tone(v, { type: 'triangle', t: 0.012, f: 700 * p, f2: 980 * p, gl: 0.03, a: 0.002, d: 0.035, g: 0.07 });
    },
    ring_tick(v, o) { // a ring passes a detent: a wooden toy ratchet, tiny, pitched by the ring (alternating tick / tock)
      const p = o.p * ((tickTock++ & 1) ? 0.9 : 1), i = o.i;
      nz(v, { a: 0.0003, d: 0.0025, g: 0.09 + 0.04 * i, type: 'bandpass', f: 2600 * p, q: 3 });
      modal(v, { f: 1250 * p, r: [1, 2.7], amps: [1, 0.3], d: 0.018, g: 0.075 + 0.03 * i });
    },
    squish(v, o) { // the egg lands on a sponge: a wet "splotch", a squelch that sinks, a tiny comic "pip" of air
      const p = o.p, i = o.i, lvl = 0.3 + 0.6 * i;
      nz(v, { color: 'pink', a: 0.002, d: 0.012, g: lvl * 0.35, type: 'bandpass', f: 1900 * p, q: 1.5 });
      nz(v, { color: 'pink', t: 0.004, a: 0.01, d: 0.08 + 0.03 * i, g: lvl * 0.7, type: 'bandpass', f: 1500 * p, f2: 520 * p, sw: 0.08, q: 3.5 });
      tone(v, { t: 0.004, f: 640 * p, f2: 300 * p, gl: 0.07, a: 0.006, d: 0.07, g: lvl * 0.28 });
      tone(v, { t: 0.075 + 0.02 * i, f: 1500 * p, f2: 2300 * p, gl: 0.025, a: 0.003, d: 0.03, g: lvl * 0.07 });
    },
    hen_hop(v, o) { // the hen hops: a feather flutter, a springy "boing", and a tiny "bok"
      const p = o.p, i = o.i;
      for (let k = 0; k < 3; k++) nz(v, { t: k * 0.016, a: 0.003, d: 0.014, g: 0.07, type: 'bandpass', f: 2600, q: 1.2 });
      tone(v, { type: 'triangle', t: 0.01, f: 360 * p, fp: [[0, 360 * p], [0.07, 720 * p * (1 + 0.15 * i)], [0.13, 640 * p]], a: 0.004, d: 0.14, g: 0.2, vib: [16, 0.025] });
      voice(v, { t: 0.12, pts: [[0, 600 * p], [0.02, 760 * p], [0.07, 520 * p]], fm: [1250, 2600], q: 3, d: 0.075, g: 0.16 });
    },
    crow(v, o) { // the rooster, a hero: a proud "cock-a-doodle-doo" in four syllables, mid-voiced, the last one long
      const p = o.p, f = 430 * p;
      // [start, length, pitch path (x f), vowel formants]
      vox(v, { t: 0, d: 0.1, pts: [[0, f], [0.05, f * 1.12], [0.1, f * 1.05]], f1: [[0, 800], [0.1, 700]], f2: [[0, 1300], [0.1, 1150]], g: 0.223, rasp: 0.25 });       // cock
      vox(v, { t: 0.13, d: 0.08, pts: [[0, f * 1.12], [0.08, f * 1.22]], f1: [[0, 850], [0.08, 900]], f2: [[0, 1500], [0.08, 1600]], g: 0.202, rasp: 0.2 });           // a
      vox(v, { t: 0.24, d: 0.12, pts: [[0, f * 1.33], [0.06, f * 1.5], [0.12, f * 1.45]], f1: [[0, 650], [0.12, 800]], f2: [[0, 1100], [0.12, 1400]], g: 0.23, rasp: 0.2 }); // doo-
      vox(v, { t: 0.37, d: 0.09, pts: [[0, f * 1.45], [0.09, f * 1.5]], f1: [[0, 800], [0.09, 700]], f2: [[0, 1400], [0.09, 1100]], g: 0.202, rasp: 0.2 });              // -dle
      vox(v, { t: 0.48, d: 0.5, pts: [[0, f * 1.5], [0.12, f * 1.6], [0.36, f * 1.42], [0.5, f * 1.1]], f1: [[0, 700], [0.5, 520]], f2: [[0, 1150], [0.5, 950]], g: 0.245, rasp: 0.28, vib: [6, 0.018] }); // doooo
      nz(v, { t: 0.5, color: 'pink', a: 0.06, d: 0.3, g: 0.086, type: 'bandpass', f: 700, f2: 1800, sw: 0.3, q: 0.9 }); // his chest of air (the stun)
      send(v, 0.08);
    },
    level_win(v, o) { // a hero beat: the main theme's hook on brass and banjo (mi mi mi SOL mi do), a cymbal swell, ending high
      const p = o.pitch, C5 = 523.25 * p, E = C5 * 1.26, G = C5 * 1.498;
      const brass = (t, f, hold, g) => { for (const det of [-7, 7]) tone(v, { type: 'sawtooth', t, f, det, a: 0.02, hold, d: 0.18, g, lp: Math.min(f * 4, 5000), lq: 1.1 }); };
      const banjo = (t, f, g) => { tone(v, { type: 'square', t, f, a: 0.002, d: 0.22, g, lp: Math.min(f * 5, 6000), lq: 2 }); nz(v, { t, a: 0.0005, d: 0.006, g: g * 0.8, type: 'bandpass', f: 3000, q: 1.5 }); };
      const hook = [[0, E, 0.07], [0.1, E, 0.07], [0.2, E, 0.07], [0.3, G, 0.16], [0.5, E, 0.07], [0.6, C5, 0.12]];
      for (const [t, f, h] of hook) { brass(t, f, h, 0.1); banjo(t, f * 2, 0.09); }
      knock(v, { t: 0, f: 260, f2: 150, d: 0.1, g: 0.25, nf: 1500, n: 0.3 });
      // the swell into the last chord, then the chord (C E G C) held, the banjo and a sparkle going up
      nz(v, { t: 0.45, a: 0.4, d: 0.05, g: 0.05, type: 'highpass', f: 5000, expA: true });
      const T = 0.86;
      for (const k of [1, 1.26, 1.5, 2]) brass(T, C5 * k, 0.55, 0.07);
      knock(v, { t: T, f: 300, f2: 170, d: 0.12, g: 0.32, nf: 1500, n: 0.3 });
      nz(v, { t: T, a: 0.002, d: 0.9, g: 0.08, type: 'highpass', f: 4500 });                   // the cymbal
      [[T, 2], [T + 0.08, 2.52], [T + 0.16, 3], [T + 0.24, 4]].forEach(([t, k]) => banjo(t, C5 * k, 0.06));
      chime(v, { t: T + 0.3, f: C5 * 4, d: 0.7, g: 0.07, o3: 0.06 });
      pings(v, { t: T + 0.1, dur: 0.8, n: 10, fmin: 3000, fmax: 6000, g: 0.035, dmin: 0.05, dmax: 0.2 });
      send(v, 0.1);
    },
    // 2026-11-23 (mykee: "the level completion celebration and treasure open have the same music"): a chest opening has
    // its own cue, unlike the win sting in key, rhythm and colour. The win is brass and banjo in C, a repeated-note hook
    // (E E E G E C) on an eighth-note pulse into a held C chord with a cymbal. The treasure is D major on harp and
    // glockenspiel: the lid's wooden thunk, an even rising run of fast sixteenths (D5 F#5 A5 D6 F#6 A6 D7), a bright
    // Dadd9 bell chord (D6 F#6 A6 E7) over a soft pad, and a shimmering tail of high sparkles. No brass, no banjo.
    treasure_open(v, o) {
      const p = o.pitch, D5 = 587.33 * p, R = [1, 1.26, 1.498, 2, 2.52, 2.997, 4];  // D F# A D F# A D (just-ish, as the win's chords)
      knock(v, { t: 0, f: 190, f2: 110, d: 0.11, g: 0.32, nf: 900, n: 0.45 });              // the lid: a hollow wooden thunk
      nz(v, { t: 0.01, color: 'pink', a: 0.04, d: 0.12, g: 0.06, type: 'bandpass', f: 500, f2: 2400, sw: 0.14, q: 1.4 }); // a creak of air
      const harp = (t, f, g) => { // a plucked string: a bright attack that darkens, plus a soft octave
        tone(v, { type: 'triangle', t, f, a: 0.0015, d: 0.5, g, lp: Math.min(f * 6, 9000), lq: 0.8 });
        tone(v, { t, f: f * 2, a: 0.001, d: 0.18, g: g * 0.35 });
      };
      R.forEach((k, j) => { const t = 0.07 + j * 0.05; harp(t, D5 * k, 0.12); if (j >= 3) bell(v, { t, f: D5 * k * 2, d: 0.35, g: 0.035 }); });
      const T = 0.45;
      for (const k of [2, 2.52, 2.997, 4.49]) bell(v, { t: T, f: D5 * k, d: 1.3, g: 0.085 });     // Dadd9 on glockenspiel
      for (const k of [1, 1.498]) tone(v, { t: T, f: D5 * k, a: 0.05, hold: 0.25, d: 0.8, g: 0.07 }); // a soft sine pad under it
      nz(v, { t: T - 0.05, a: 0.25, d: 0.9, g: 0.03, type: 'highpass', f: 7000 });            // air rising into the shimmer
      for (let i = 0; i < 8; i++) chime(v, { t: T + 0.08 + i * 0.07, f: D5 * (i % 2 ? 5.99 : 4.49) * (1 + 0.002 * i), d: 0.25, g: 0.05 * (1 - i / 10), o2: 0.15 }); // the tremolo shimmer (A7 / E7)
      pings(v, { t: T + 0.1, dur: 0.9, n: 12, fmin: 4500, fmax: 9000, g: 0.03, dmin: 0.05, dmax: 0.18 });
      send(v, 0.3);
    },
    strike_hit(v, o) { // Chick Strike lands: a meaty comic "bonk" (a hollow knock whose pitch drops) and a short ring
      const p = o.p;
      nz(v, { a: 0.0004, d: 0.008, g: 0.35, type: 'bandpass', f: 2500 * p, q: 1.2 });
      tone(v, { type: 'triangle', f: 640 * p, f2: 300 * p, gl: 0.08, a: 0.001, d: 0.11, g: 0.55 });
      modal(v, { f: 470 * p, r: [1, 2.7, 4.1], amps: [1, 0.5, 0.25], d: 0.12, g: 0.3 });
      nz(v, { color: 'pink', a: 0.002, d: 0.06, g: 0.25, type: 'bandpass', f: 900 * p, q: 1.5 });
      modal(v, { t: 0.02, f: 1480 * p, r: [1, 2.76], amps: [1, 0.3], d: 0.22, g: 0.06 });
      send(v, 0.06);
    },
    rock_hit(v, o) { // a stone knock with grit: a gritty crack, a short stony body, a trickle of grit
      const p = o.p, i = o.i, lvl = 0.45 + 0.55 * i;
      grains(v, { dur: 0.02, n: 4, fmin: 1600 * p, fmax: 3600 * p, q: 1.5, g: 0.23 * lvl, decay: 0.004 });
      modal(v, { f: 380 * p, r: [1, 1.93, 3.2], amps: [1, 0.55, 0.25], d: 0.06, g: 0.23 * lvl });
      tone(v, { type: 'triangle', f: 420 * p, f2: 240 * p, gl: 0.05, a: 0.001, d: 0.07, g: 0.18 * lvl });
      grains(v, { t: 0.02, dur: 0.1, n: 7, fmin: 800 * p, fmax: 2000 * p, q: 1.2, g: 0.086 * lvl, decay: 0.006, fade: 0.8 });
    },
    fire_ignite(v, o) { // "fwoomp": air pulled in, then a soft roar with a crackle
      const p = o.p;
      nz(v, { color: 'pink', a: 0.09, d: 0.02, g: 0.22, type: 'bandpass', f: 700 * p, f2: 1600 * p, sw: 0.1, q: 1.4, expA: true });
      nz(v, { color: 'pink', t: 0.1, a: 0.012, d: 0.4, g: 0.7, type: 'bandpass', f: 1200 * p, f2: 520 * p, sw: 0.3, q: 0.9 });
      tone(v, { type: 'triangle', t: 0.1, f: 380 * p, f2: 210 * p, gl: 0.16, a: 0.008, d: 0.2, g: 0.15 });
      grains(v, { t: 0.13, dur: 0.35, n: 9, fmin: 1800, fmax: 4500, q: 1.4, g: 0.16, decay: 0.005, fade: 0.7 });
    },
    portal_enter(v, o) { // the egg goes in: a glassy down-sweep with a gurgling slurp
      const p = o.p;
      for (const [k, g] of [[1, 0.16], [2.32, 0.07], [4.25, 0.035]]) tone(v, { f: 1500 * k * p, f2: 520 * k * p, gl: 0.3, a: 0.004, d: 0.3, g });
      const r = nz(v, { color: 'pink', t: 0.03, a: 0.03, d: 0.22, g: 0.3, type: 'bandpass', f: 2200 * p, f2: 600 * p, sw: 0.25, q: 6 });
      const l = vosc(v, 'sine', 24, r.t0, r.tEnd), lg = vg(v, 0.12); l.connect(lg); lg.connect(r.amp.gain);
      send(v, 0.12);
    },
    portal_exit(v, o) { // and comes out: a glassy up-sweep and a round "pop"
      const p = o.p;
      for (const [k, g] of [[1, 0.14], [2.32, 0.06], [4.25, 0.03]]) tone(v, { f: 520 * k * p, f2: 1500 * k * p, gl: 0.14, a: 0.02, d: 0.16, g, expA: true });
      tone(v, { t: 0.13, f: 700 * p, f2: 1500 * p, gl: 0.02, a: 0.001, d: 0.06, g: 0.32 });
      nz(v, { t: 0.13, a: 0.0004, d: 0.006, g: 0.2, type: 'bandpass', f: 2800, q: 1.5 });
      send(v, 0.12);
    },
    thunder(v, o) { // a crack overhead, then a rumble that rolls away (kept in the band a phone plays, under 1.5 s)
      const p = o.p;
      nz(v, { a: 0.0005, d: 0.03, g: 0.35, type: 'highpass', f: 1800 * p });
      grains(v, { dur: 0.08, n: 9, fmin: 1500, fmax: 5000, q: 1.2, g: 0.3, decay: 0.008 });
      const r = nz(v, { color: 'brown', t: 0.03, a: 0.06, d: 1.25, g: 0.6, type: 'lowpass', f: 1300 * p, f2: 450 * p, sw: 1.1, q: 0.7 });
      const l = vosc(v, 'sine', 7, r.t0, r.tEnd), lg = vg(v, 0.25); l.frequency.setValueAtTime(9, r.t0); l.frequency.linearRampToValueAtTime(4, r.tEnd); l.connect(lg); lg.connect(r.amp.gain);
      nz(v, { color: 'pink', t: 0.05, a: 0.05, d: 0.6, g: 0.12, type: 'bandpass', f: 500 * p, q: 0.8 });
    },
    snake_strike(v, o) { // the lunge: a whip of air, a crack, a hiss that trails off
      const p = o.p;
      nz(v, { color: 'pink', a: 0.04, d: 0.015, g: 0.714, type: 'bandpass', f: 1200 * p, f2: 3800 * p, sw: 0.05, q: 1.6, expA: true });
      nz(v, { t: 0.05, a: 0.0003, d: 0.006, g: 0.595, type: 'highpass', f: 2800 });
      tone(v, { type: 'triangle', t: 0.05, f: 900 * p, f2: 500 * p, gl: 0.03, a: 0.001, d: 0.04, g: 0.476 });
      nz(v, { t: 0.055, a: 0.006, hold: 0.05, d: 0.18, g: 0.637, type: 'bandpass', f: 4600 * p, f2: 3000 * p, sw: 0.2, q: 1.2 });
    },
    tongue_lick(v, o) { // a sticky "thwip" out, a smack, and it snaps back
      const p = o.p;
      tone(v, { f: 520 * p, f2: 1500 * p, gl: 0.05, a: 0.004, d: 0.05, g: 0.22 });
      nz(v, { color: 'pink', a: 0.004, d: 0.045, g: 0.18, type: 'bandpass', f: 1200 * p, f2: 3200 * p, sw: 0.05, q: 2 });
      for (const t of [0.06, 0.072]) nz(v, { t, a: 0.0003, d: 0.005, g: 0.3, type: 'bandpass', f: 1600 * p, q: 3 });   // sticky
      tone(v, { t: 0.09, f: 1400 * p, f2: 620 * p, gl: 0.035, a: 0.002, d: 0.04, g: 0.2 });
      modal(v, { t: 0.125, f: 1100 * p, r: [1, 1.8], d: 0.03, g: 0.2 });                                                // snap
    },
    beam_charge(v, o) { // the beam's emitter charging: a whine climbing fast with a stutter in it, sparks spitting
      const p = o.p, d = 0.8;
      tone(v, { type: 'sawtooth', f: 180 * p, f2: 1500 * p, gl: d, a: 0.05, hold: d - 0.15, d: 0.08, g: 0.07, lp: 2600, vib: [14, 0.04] });
      tone(v, { type: 'sine', f: 360 * p, f2: 3000 * p, gl: d, a: 0.05, hold: d - 0.15, d: 0.08, g: 0.1, vib: [22, 0.03] });
      grains(v, { dur: d, n: 14, fmin: 2500, fmax: 7000, g: 0.12, decay: 0.004, curve: 0.5, fade: -0.8 });
    },
    beam_fire(v, o) { // the shot: a thunder crack, then a fat buzzing roar that wobbles and dies (lava: lower and rougher)
      const p = o.p, d = o.d || 1.4, lava = !!o.lava;
      nz(v, { a: 0.0005, d: 0.05, g: 0.5, type: 'highpass', f: 1600 * p });
      grains(v, { dur: 0.1, n: 10, fmin: 1500, fmax: 6000, q: 1.2, g: 0.35, decay: 0.008 });
      const f = (lava ? 70 : 120) * p;
      tone(v, { type: 'sawtooth', t: 0.01, f: f * 2.2, f2: f, gl: 0.12, a: 0.004, hold: d - 0.25, d: 0.22, g: 0.2, lp: lava ? 900 : 1800, vib: [9, 0.05] });
      tone(v, { type: 'square', t: 0.01, f: f * 1.5, a: 0.01, hold: d - 0.25, d: 0.2, g: 0.08, lp: lava ? 700 : 2400, vib: [13, 0.06] });
      tone(v, { type: 'sine', t: 0.01, f: f * 0.5, a: 0.02, hold: d - 0.3, d: 0.3, g: 0.25 });
      nz(v, { color: lava ? 'brown' : 'pink', t: 0.02, a: 0.03, hold: d - 0.25, d: 0.25, g: lava ? 0.4 : 0.18, type: 'bandpass', f: lava ? 500 : 2600, q: 0.6 });
      grains(v, { t: 0.05, dur: d - 0.1, n: 30, fmin: 1800, fmax: 6500, g: 0.12, decay: 0.003, fade: 0.2 });
    },
    mirror_ping(v, o) { // the Mirror Shield takes the beam: a bright ring and a glassy shimmer
      const p = o.p;
      bell(v, { f: 1568 * p, d: 0.9, g: 0.22 });
      pings(v, { t: 0.02, n: 8, dur: 0.4, fmin: 2600, fmax: 5200, dmin: 0.05, dmax: 0.2, g: 0.08 });
    },
    sal_charge(v, o) { // a rising rattle growl in its throat: a rolled "rrr" climbing, embers stirring
      const p = o.p, t0 = v.t, d = 0.42;
      const r = vox(v, { t: 0, d, pts: [[0, 170 * p], [d, 330 * p]], f1: [[0, 650], [d, 900]], f2: [[0, 1300], [d, 1900]], g: 0.21, rasp: 0.6, swell: true });
      const l = vosc(v, 'square', 26, t0, t0 + d + 0.03), lg = vg(v, 0.3); l.frequency.setValueAtTime(22, t0); l.frequency.linearRampToValueAtTime(34, t0 + d);
      l.connect(lg); lg.connect(r.gain);
      grains(v, { t: 0.1, dur: 0.33, n: 9, fmin: 2000, fmax: 5000, g: 0.1, decay: 0.004, curve: 0.6, fade: -0.6 });
    },
    sal_yelp(v, o) { // the salamander is hit: a comic "yowp!" (a "y" opening to "ow", shut with a "p")
      const p = o.p;
      vox(v, { t: 0, d: 0.17, pts: [[0, 640 * p], [0.04, 980 * p], [0.17, 560 * p]], f1: [[0, 420], [0.05, 800], [0.17, 650]], f2: [[0, 2300], [0.05, 1300], [0.17, 900]], g: 0.102, rasp: 0.1 });
      nz(v, { t: 0.17, a: 0.0004, d: 0.008, g: 0.108, type: 'bandpass', f: 1500, q: 2 });
      grains(v, { t: 0.03, dur: 0.12, n: 5, fmin: 3000, fmax: 6000, g: 0.042, decay: 0.004 });
    },
    gator_snap(v, o) { // a deep hollow jaw clap (two rows of teeth), then a little water
      const p = o.p;
      for (const [t, g] of [[0, 0.34], [0.014, 0.26]]) nz(v, { t, a: 0.0004, d: 0.012, g, type: 'bandpass', f: 1900 * p, q: 1.6 });
      modal(v, { f: 520 * p, r: [1, 2.3, 3.6], amps: [1, 0.4, 0.2], d: 0.12, g: 0.68 });
      tone(v, { type: 'triangle', f: 460 * p, f2: 250 * p, gl: 0.07, a: 0.003, hold: 0.03, d: 0.12, g: 0.68 });
      nz(v, { color: 'pink', a: 0.004, hold: 0.02, d: 0.09, g: 0.637, type: 'bandpass', f: 650 * p, q: 2.2 });                     // hollow mouth
      for (const [t, f] of [[0.09, 700], [0.13, 950], [0.16, 820]]) tone(v, { t, f: f * p, f2: f * 1.7 * p, gl: 0.03, a: 0.003, d: 0.04, g: 0.107 });
      nz(v, { t: 0.08, a: 0.01, d: 0.12, g: 0.083, type: 'bandpass', f: 2200, f2: 1200, q: 1 });
    },
    puff_swell(v, o) { // a puffer fish blows up: a squeaky rubber-balloon stretch over a breath of air
      const p = o.p, t0 = v.t, d = 0.36;
      const r = tone(v, { type: 'sawtooth', f: 420 * p, fp: [[0, 420 * p], [0.12, 520 * p], [0.28, 760 * p], [d, 820 * p]], a: 0.02, hold: d - 0.08, d: 0.06, g: 0.1, lp: 2600, lq: 5 });
      const l = vosc(v, 'sine', 19, t0, t0 + d + 0.08), lg = vg(v, 22 * p); l.frequency.setValueAtTime(14, t0); l.frequency.linearRampToValueAtTime(26, t0 + d);
      l.connect(lg); lg.connect(r.o.frequency);
      nz(v, { color: 'pink', a: 0.1, hold: 0.15, d: 0.1, g: 0.1, type: 'bandpass', f: 900 * p, f2: 2000 * p, sw: d, q: 1.5 });
      tone(v, { t: d, f: 900 * p, f2: 1300 * p, gl: 0.02, a: 0.002, d: 0.03, g: 0.08 });                            // stretched tight
    },
    creature_hurt(v, o) { // any villain hit: one shared comic "oof" (a thump, an "oo" that drops, the breath out); pitch = size
      const p = o.p;
      knock(v, { f: 420 * p, f2: 240 * p, d: 0.06, g: 0.3, nf: 1500, n: 0.4 });
      vox(v, { t: 0.015, d: 0.17, pts: [[0, 330 * p], [0.04, 360 * p], [0.17, 240 * p]], f1: [[0, 520], [0.17, 450]], f2: [[0, 1050], [0.17, 900]], g: 0.48, rasp: 0.15 });
      nz(v, { t: 0.15, color: 'pink', a: 0.01, d: 0.07, g: 0.12, type: 'bandpass', f: 1600 * p, q: 1.2 });
    },
    boss_roar(v, o) { // a boss's voice: big but musical, a low brassy growl that opens into "RAAH" (root and fifth)
      const p = o.p, d = 0.95;
      const r = vox(v, { t: 0, d, pts: [[0, 98 * p], [0.18, 131 * p], [0.6, 123 * p], [d, 92 * p]], f1: [[0, 520], [0.2, 760], [d, 600]], f2: [[0, 1000], [0.2, 1250], [d, 1050]], g: 0.75, rasp: 0.45, brass: true });
      vox(v, { t: 0.04, d: d - 0.1, pts: [[0, 147 * p], [0.18, 196 * p], [0.6, 185 * p], [d - 0.1, 139 * p]], f1: [[0, 560], [0.2, 800], [d - 0.1, 620]], f2: [[0, 1100], [0.2, 1350], [d - 0.1, 1100]], g: 0.35, rasp: 0.3 });
      const l = vosc(v, 'sine', 34, v.t, v.t + d + 0.05), lg = vg(v, 0.18); l.connect(lg); lg.connect(r.gain);
      nz(v, { color: 'pink', a: 0.08, d: 0.6, g: 0.1, type: 'bandpass', f: 1100, q: 1 });
    },
    boss_slam(v, o) { // a boss attack lands: a floor-shaking thud (body a phone can still hear) and debris raining down
      const p = o.p;
      nz(v, { a: 0.0005, d: 0.012, g: 0.4, type: 'bandpass', f: 2000, q: 1 });
      tone(v, { f: 170 * p, f2: 55 * p, gl: 0.18, a: 0.002, d: 0.3, g: 0.35 });
      tone(v, { type: 'triangle', f: 420 * p, f2: 200 * p, gl: 0.1, a: 0.001, d: 0.18, g: 0.75 });
      nz(v, { color: 'pink', a: 0.002, d: 0.16, g: 0.7, type: 'bandpass', f: 560 * p, q: 1.3 });
      grains(v, { t: 0.06, dur: 0.45, n: 14, fmin: 700, fmax: 2600, q: 1.3, g: 0.26, decay: 0.008, curve: 1.4, fade: 0.7 });
      for (let k = 0; k < 3; k++) modal(v, { t: rr(0.12, 0.45), f: rr(500, 900), r: [1, 1.93], d: 0.03, g: 0.06 });
    },
  };

  // ------------------------------------------------------------- voice management
  function cleanupVoice(v) {
    if (v.cleaned) return;
    if (!offline && ctx.currentTime < v.end) { setTimeout(() => cleanupVoice(v), (v.end - ctx.currentTime + 0.1) * 1000); return; }
    v.cleaned = true; v.done = true;
    for (const n of v.nodes) { try { n.disconnect(); } catch (e) {} }
    for (const s of v.srcs) { try { s.disconnect(); } catch (e) {} }
    try { v.out.disconnect(); } catch (e) {}
    if (v.pan) { try { v.pan.disconnect(); } catch (e) {} }
    v.nodes.length = 0; v.srcs.length = 0;
  }
  function stopVoice(v, fade = 0.04) {
    if (v.done) return;
    v.done = true;
    const t = now();
    try {
      v.out.gain.cancelScheduledValues(t);
      v.out.gain.setValueAtTime(v.out.gain.value, t);
      v.out.gain.linearRampToValueAtTime(0, t + fade);
    } catch (e) {}
    for (const s of v.srcs) { try { s.stop(t + fade + 0.02); } catch (e) {} }
    v.end = Math.min(v.end, t + fade + 0.03);
    if (!offline) setTimeout(() => cleanupVoice(v), (fade + 0.1) * 1000);
  }

  function play(name, opts) {
    if (!ready || !sfxOn || paused || !has(SFX, name)) return NOOP_HANDLE;
    if (ctx.state === 'closed' || (!offline && ctx.state !== 'running')) return NOOP_HANDLE;
    opts = opts || {};
    const o = {
      vol: clamp(opts.vol != null ? +opts.vol : 1, 0, 2) || 0,
      pitch: clamp(opts.pitch != null ? +opts.pitch : 1, 0.25, 4) || 1,
      pan: clamp(opts.pan != null ? +opts.pan : 0, -1, 1) || 0,
      i: clamp(opts.intensity != null ? +opts.intensity : (name === 'star' || name === 'combo' || name === 'countdown' ? 0 : 0.6), 0, 1) || 0,
    };
    if (o.vol <= 0.001) return NOOP_HANDLE;
    const t = now(), base = name.endsWith('_old') ? name.slice(0, -4) : name; // '<name>_old': the version before 2026-11-20 (Sound Board)
    // ring ticks: a hard rate limit across all rings, so constant turning stays a light ratchet
    if (base === 'ring_tick') {
      const gap = t - lastRingTick;
      if (gap < RING_TICK_GAP && t >= lastRingTick && !opts.firm) return NOOP_HANDLE; // (firm: a gap lining up is always heard)
      lastRingTick = t; if (gap < 0.14) o.vol *= 0.65; // a fast spin: the clicks thin out and soften, never a machine gun
    }
    // merge same-name hits inside the window
    const lp = lastPlay.get(name);
    if (lp && !lp.v.done && t - lp.time < MERGE_WINDOW) {
      if (o.vol > lp.vol) { lp.vol = o.vol; try { lp.v.out.gain.value = o.vol * (SFX_GAIN[name] || 1); } catch (e) {} }
      return lp.h;
    }
    // voice cap: drop finished, then steal the oldest (fuses last)
    voices = voices.filter((x) => !x.done && x.end > t);
    while (voices.length >= MAX_VOICES) {
      let k = -1;
      for (let j = 0; j < voices.length; j++) if (voices[j].name !== 'bomb_fuse') { k = j; break; }
      if (k < 0) k = 0;
      stopVoice(voices[k], 0.015);
      voices.splice(k, 1);
    }
    const pv = PITCH_VAR[base] != null ? PITCH_VAR[base] : DEFAULT_PITCH_VAR;
    o.p = o.pitch * (pv ? rr(1 - pv, 1 + pv) : 1);
    const v = newVoice(name, o, base === 'ring_tick' ? N.tick : UI_SOUNDS.has(base) ? N.ui : N.world);
    try { SFX[name](v, o); } catch (e) { stopVoice(v, 0.01); return NOOP_HANDLE; }
    voices.push(v);
    if (!offline) setTimeout(() => cleanupVoice(v), (v.end - t + 0.15) * 1000);
    const h = { stop() { try { stopVoice(v); } catch (e) {} }, duration: v.end - v.t, get playing() { return !v.done && ctx.currentTime < v.end; } };
    lastPlay.set(name, { time: t, v, h, vol: o.vol });
    if (base === 'level_win' || base === 'treasure_open') duckMusic(0.55, 2.2);
    else if (base === 'level_fail' || base === 'unlock' || base === 'slot_win') duckMusic(0.45, 1.4);
    else if (base === 'bomb_explode' || base === 'thunder') duckMusic(0.3, 1.0);
    else if (HERO.has(base) && o.vol > 0.3) duckMusic(0.25, 0.3);
    if (HERO.has(base) && o.vol > 0.3) heroDuck();
    return h;
  }

  // ------------------------------------------------------------- continuous loops
  function loopSrc(color, rate = 1) {
    const s = ctx.createBufferSource(); s.buffer = buf(color); s.loop = true; s.playbackRate.value = rate;
    s.start(now(), rand() * s.buffer.duration * 0.9); return s;
  }
  function killLoop(L, fade = 0.08) {
    if (!L || L.dead) return;
    L.dead = true;
    const t = now();
    try { L.out.gain.cancelScheduledValues(t); L.out.gain.setValueAtTime(L.out.gain.value, t); L.out.gain.linearRampToValueAtTime(0, t + fade); } catch (e) {}
    for (const s of L.srcs) { try { s.stop(t + fade + 0.05); } catch (e) {} }
    const done = () => { for (const n of L.nodes) { try { n.disconnect(); } catch (e) {} } };
    if (!offline) setTimeout(done, (fade + 0.2) * 1000);
  }

  // Ring creak: stick-slip sawtooth pulses through material resonances + grind noise.
  function buildRingLoop() {
    const m = MAT[st.material] || MAT.wood;
    const L = { srcs: [], nodes: [], m, out: mkGain((m.lv || 1) * 0.7) };   // creak a little under the old level
    L.nodes.push(L.out); L.out.connect(N.tick);
    if (m.cl > 0) {
      const saw = ctx.createOscillator(); saw.type = 'sawtooth'; saw.frequency.value = m.cr[0]; saw.start(now());
      const jit = loopSrc('white', 0.0003), jg = mkGain((m.cr[1] - m.cr[0]) * 0.35 + 4);
      jit.connect(jg); jg.connect(saw.frequency);
      const b1 = mkFilter('bandpass', m.bp[0], m.q), b2 = mkFilter('bandpass', m.bp[1], m.q);
      const amp = mkGain(0);
      const burst = loopSrc('white', 0.00012), bg = mkGain(0);
      burst.connect(bg); bg.connect(amp.gain);
      saw.connect(b1); saw.connect(b2); b1.connect(amp); b2.connect(amp); amp.connect(L.out);
      L.srcs.push(saw, jit, burst); L.nodes.push(jg, b1, b2, amp, bg, saw, jit, burst);
      L.saw = saw; L.camp = amp; L.cdepth = bg;
    }
    const rs = loopSrc(m.ru), rf = mkFilter(m.rt, m.rf, m.rt === 'bandpass' ? 1.2 : 0.8), ramp_ = mkGain(0);
    rs.connect(rf); rf.connect(ramp_); ramp_.connect(L.out);
    L.srcs.push(rs); L.nodes.push(rs, rf, ramp_); L.ramp = ramp_;
    return L;
  }
  function applyRing() {
    if (!ready) return;
    const s = st.ring, t = now();
    if (s < 0.01 || !sfxOn) {
      if (loops.ring) {
        if (!ringIdleSince) ringIdleSince = t || 1e-6;
        setRingParams(loops.ring, 0);
        if (t - ringIdleSince > 1.5 || !sfxOn) { killLoop(loops.ring, 0.1); loops.ring = null; }
        else if (!offline && !ringIdleTimer) ringIdleTimer = setTimeout(() => { ringIdleTimer = 0; try { applyRing(); } catch (e) {} }, 1600);
      }
      return;
    }
    ringIdleSince = 0;
    if (!loops.ring || loops.ring.dead) loops.ring = buildRingLoop();
    setRingParams(loops.ring, s);
  }
  function setRingParams(L, s) {
    const m = L.m, t = now(), tau = 0.07;
    const K = 7.5;
    if (L.saw) {
      L.saw.frequency.setTargetAtTime(m.cr[0] + (m.cr[1] - m.cr[0]) * s, t, tau);
      L.camp.gain.setTargetAtTime(m.cl * Math.pow(s, 1.2) * K * 0.55, t, tau);
      L.cdepth.gain.setTargetAtTime(m.cl * s * K * 0.6, t, tau);
    }
    L.ramp.gain.setTargetAtTime(m.rl * Math.pow(s, 1.5) * 0.22, t, tau);
  }

  function buildFireLoop() {
    const L = { srcs: [], nodes: [], out: mkGain(0) };
    const c = ctx.createBufferSource(); c.buffer = buf('crackle'); c.loop = true; c.start(now(), rand() * 3);
    const chp = mkFilter('highpass', 600, 0.7), clp = mkFilter('lowpass', 4200, 0.7), cg = mkGain(0.4);
    c.connect(chp); chp.connect(clp); clp.connect(cg); cg.connect(L.out); L.nodes.push(clp);
    const roar = loopSrc('brown'), rlp = mkFilter('lowpass', 420, 0.7), rg = mkGain(0.32);
    const lfo = loopSrc('white', 0.00008), lg = mkGain(0.12); lfo.connect(lg); lg.connect(rg.gain);
    roar.connect(rlp); rlp.connect(rg); rg.connect(L.out);
    const hiss = loopSrc('white'), hhp = mkFilter('highpass', 5000, 0.7), hg = mkGain(0.008);
    hiss.connect(hhp); hhp.connect(hg); hg.connect(L.out);
    L.out.connect(N.world);
    L.srcs.push(c, roar, lfo, hiss); L.nodes.push(c, chp, cg, roar, rlp, rg, lfo, lg, hiss, hhp, hg, L.out);
    L.out.gain.setTargetAtTime(0.5, now(), 0.2);
    return L;
  }
  function applyFire() {
    if (!ready) return;
    const want = st.fire && sfxOn;
    if (want && !loops.fire) loops.fire = buildFireLoop();
    else if (!want && loops.fire) { killLoop(loops.fire, 0.4); loops.fire = null; }
  }

  function buildWindLoop() {
    const L = { srcs: [], nodes: [], out: mkGain(0) };
    const n = loopSrc('pink'), bp = mkFilter('bandpass', 500, 0.9);
    const l1 = ctx.createOscillator(); l1.frequency.value = 0.07; l1.start(now());
    const l1g = mkGain(220); l1.connect(l1g); l1g.connect(bp.frequency);
    const amp = mkGain(0.5), gust = loopSrc('white', 0.00006), gg = mkGain(0.45);
    gust.connect(gg); gg.connect(amp.gain);
    n.connect(bp); bp.connect(amp); amp.connect(L.out);
    const w = loopSrc('white'), wbp = mkFilter('bandpass', 1300, 12);
    const l2 = ctx.createOscillator(); l2.frequency.value = 0.11; l2.start(now());
    const l2g = mkGain(380); l2.connect(l2g); l2g.connect(wbp.frequency);
    const wg = mkGain(0.12); w.connect(wbp); wbp.connect(wg); wg.connect(amp);
    L.out.connect(N.world);
    L.srcs.push(n, l1, gust, w, l2); L.nodes.push(n, bp, l1, l1g, amp, gust, gg, w, wbp, l2, l2g, wg, L.out);
    L.bp = bp; L.wbp = wbp; L.wg = wg;
    return L;
  }
  function applyWind() {
    if (!ready) return;
    const lv = sfxOn ? st.wind : 0, t = now();
    if (lv < 0.01) {
      if (loops.wind) {
        loops.wind.out.gain.setTargetAtTime(0, t, 0.25);
        if (!windIdleSince) windIdleSince = t || 1e-6;
        if (t - windIdleSince > 2 || !sfxOn) { killLoop(loops.wind, 0.3); loops.wind = null; }
        else if (!offline && !windIdleTimer) windIdleTimer = setTimeout(() => { windIdleTimer = 0; try { applyWind(); } catch (e) {} }, 2100);
      }
      return;
    }
    windIdleSince = 0;
    if (!loops.wind || loops.wind.dead) loops.wind = buildWindLoop();
    const L = loops.wind;
    L.out.gain.setTargetAtTime(Math.pow(lv, 1.3) * 0.58, t, 0.3);
    L.bp.frequency.setTargetAtTime(380 + lv * 700, t, 0.3);
    L.wg.gain.setTargetAtTime(0.04 + lv * lv * 0.14, t, 0.3);
  }

  function applyUnderwater() {
    if (!ready) return;
    const t = now(), on = st.underwater;
    N.wf.frequency.cancelScheduledValues(t);
    N.wf.frequency.setTargetAtTime(on ? 700 : ctx.sampleRate / 2, t, on ? 0.12 : 0.2);
    N.wf.Q.setTargetAtTime(on ? 2.5 : 0.5, t, 0.15);
    const want = on && sfxOn;
    if (want && !loops.uw) {
      const L = { srcs: [], nodes: [], out: mkGain(0) };
      const b = loopSrc('brown'), lp = mkFilter('lowpass', 170, 0.8), bg = mkGain(0.35);
      b.connect(lp); lp.connect(bg); bg.connect(L.out);
      const bub = ctx.createBufferSource(); bub.buffer = buf('bubbles'); bub.loop = true; bub.start(now(), rand() * 5);
      const blp = mkFilter('lowpass', 1600, 0.7), bbg = mkGain(0.22);
      bub.connect(blp); blp.connect(bbg); bbg.connect(L.out);
      L.out.connect(N.sfx);
      L.srcs.push(b, bub); L.nodes.push(b, lp, bg, bub, blp, bbg, L.out);
      L.out.gain.setTargetAtTime(0.26, t, 0.4);
      loops.uw = L;
    } else if (!want && loops.uw) { killLoop(loops.uw, 0.5); loops.uw = null; }
  }
  function refreshLoops() { applyRing(); applyFire(); applyWind(); applyUnderwater(); }

  // ------------------------------------------------------------- music
  function degMidi(scale, deg, base) {
    const n = scale.length, o = Math.floor(deg / n), i = deg - o * n;
    return base + scale[i] + 12 * o;
  }
  function snapChordTone(d) {
    const pc = ((d % 7) + 7) % 7;
    if (pc === 0 || pc === 2 || pc === 4) return d;
    return (pc === 1 || pc === 3) ? d - 1 : d + (pc === 6 ? 1 : -1);
  }
  function genMotif(rng, rhythms, dens, slow) {
    const bars = [];
    let deg = [0, 2, 4][Math.floor(rng() * 3)];
    for (let b = 0; b < 2; b++) {
      const tpl = rhythms[Math.floor(rng() * rhythms.length)];
      const on = tpl.filter((s, k) => k === 0 || rng() < dens);
      const bar = new Array(16).fill(null);
      on.forEach((s, k) => {
        if (s % 8 === 0) deg = snapChordTone(deg + (rng() < 0.5 ? 0 : (rng() < 0.5 ? 1 : -1)));
        else { const r = rng(); deg += r < 0.3 ? 1 : r < 0.6 ? -1 : r < 0.75 ? 2 : r < 0.9 ? -2 : 0; }
        if (deg > 9) deg -= 3; if (deg < -3) deg += 3;
        const next = k + 1 < on.length ? on[k + 1] : 16;
        bar[s] = { deg, len: Math.min(next - s, slow ? 8 : 5), vel: (s % 4 === 0 ? 0.85 : 0.65) + rng() * 0.15 };
      });
      bars.push(bar);
    }
    return bars;
  }
  function cloneMotif(m) { return m.map((bar) => bar.map((e) => (e ? { ...e } : null))); }
  function mutate(m, rng, amt) {
    const c = cloneMotif(m);
    for (const bar of c) for (let s = 1; s < 16; s++) {
      const e = bar[s];
      if (e && rng() < amt) {
        if (rng() < 0.3) bar[s] = null;
        else e.deg = s % 8 === 0 ? snapChordTone(e.deg + (rng() < 0.5 ? 2 : -2)) : e.deg + (rng() < 0.5 ? 1 : -1);
      } else if (!e && s % 2 === 0 && rng() < amt * 0.25) {
        let p = s - 1; while (p >= 0 && !bar[p]) p--;
        if (p >= 0) { bar[s] = { deg: bar[p].deg + (rng() < 0.5 ? 1 : -1), len: 2, vel: 0.6 }; bar[p].len = Math.min(bar[p].len, s - p); }
      }
    }
    return c;
  }
  function transposeMotif(m, k) {
    const c = cloneMotif(m);
    for (const bar of c) bar.forEach((e, s) => { if (e) e.deg = s % 8 === 0 ? snapChordTone(e.deg + k) : e.deg + k; });
    return c;
  }
  function cadence(m) {
    const c = cloneMotif(m), bar = c[1];
    for (let s = 9; s < 16; s++) bar[s] = null;
    bar[8] = { deg: 0, len: 8, vel: 0.75 };
    return c;
  }

  function createInstance(spec, t0) {
    // a composed tune plays its own key, scale and tempo (per level arrangement); spec.root / scale / bpm are for the
    // generated mood music only
    const tune = has(TUNES, spec.tune) ? TUNES[spec.tune] : null, arr = tune ? tuneArr(tune, spec) : 0;
    const pname = tune ? 'tune:' + spec.tune : resolveMood(spec.mood);
    const P = tune ? tunePreset(tune, arr) : mixedPreset(pname);
    const rootKey = String((tune ? tune.root : spec.root) || 'C').trim().toUpperCase();
    const pc0 = has(NOTE, rootKey) ? NOTE[rootKey] : 0, pc = tune ? (((pc0 + P.tr) % 12) + 12) % 12 : pc0;
    const scaleName = tune ? tune.scale : has(SCALES, spec.scale) ? spec.scale : P.scale;
    const harm = scaleName === 'pentatonic' ? SCALES.major : SCALES[scaleName];
    const pent = scaleName === 'pentatonic';
    const bpm = clamp(tune ? P.bpm + (spec.boss ? 12 : 0) : +spec.bpm || P.bpm, 50, 200);
    const sd = 60 / bpm / 4;
    const rng = mulberry32(hashStr(pname + '|' + pc + '|' + scaleName + '|' + bpm));
    // pad / harmony centre (G2..F#3); a tune's arrangement moves it by its transposition, so the register stays put
    const tonic3 = tune ? (pc0 >= 7 ? 36 + pc0 : 48 + pc0) + P.tr : pc >= 7 ? 36 + pc : 48 + pc;
    const I = {
      key: pname + '|' + pc + '|' + scaleName + '|' + bpm, P, pname, sd, rng, harm, pent,
      bassBase: tonic3, padLo: tonic3 + 3,   // bass an octave up from the old mix: G2..F#3 roots a phone can play
      leadBase: tonic3 + 12 + (!tune && P.lead ? P.lead.oct : 12),   // (was swallowed by the comment above: every melody threw a non-finite frequency and never sounded)
      nt: t0, idx: 0, dead: false, stopAt: 0, secIdx: -2, sec: 'I', barInSec: 0, cycle: 0,
      chord: 0, nextChord: 0, motifA: null, motifB: null, variants: null, arpI: 0, leadInst: P.lead ? P.lead.inst : null,
      nodes: [], tune, spb: tune ? tune.spb || 16 : 16, boss: !!(tune && spec.boss), arr,
    };
    const keep = (n) => { I.nodes.push(n); return n; };
    I.xf = keep(mkGain(0)); I.xf.connect(N.mIn);
    I.vs = keep(mkGain(P.verb)); I.xf.connect(I.vs); I.vs.connect(N.mVerb);
    I.bus = keep(mkGain((P.trim || 1) * dbToGain(MUSIC_TRIM_DB)));
    if (P.filter) {
      const lp = keep(mkFilter('lowpass', P.filter.f, P.filter.q));
      const lfo = keep(ctx.createOscillator()); lfo.frequency.value = P.filter.rate; lfo.start(t0);
      const lg = keep(mkGain(P.filter.depth)); lfo.connect(lg); lg.connect(lp.frequency);
      I.bus.connect(lp); lp.connect(I.xf); I.lfo = lfo;
    } else I.bus.connect(I.xf);
    I.fx = keep(mkGain(1));
    const dl = keep(ctx.createDelay(2)); dl.delayTime.value = Math.min(1.9, P.delay.steps * sd);
    const dlf = keep(mkFilter('lowpass', 2600, 0.5)), fb = keep(mkGain(P.delay.fb)), dmix = keep(mkGain(P.delay.mix));
    I.fx.connect(dl); dl.connect(dlf); dlf.connect(fb); fb.connect(dl); dlf.connect(dmix); dmix.connect(I.bus);
    I.drums = keep(mkGain(P.drums ? P.drums.lvl : 1)); I.drums.connect(I.bus);
    // shared tremolo bus (vibes / tremolo pads): one LFO per instance
    I.trem = keep(mkGain(0.8));
    const tl = keep(ctx.createOscillator()); tl.frequency.value = pname === 'storm' ? 6.5 : 4.8; tl.start(t0);
    const tlg = keep(mkGain(0.2)); tl.connect(tlg); tlg.connect(I.trem.gain); I.trem.connect(I.bus); I.tlfo = tl;
    if (tune) {
      I.xf.gain.setValueAtTime(0, t0); I.xf.gain.linearRampToValueAtTime(1, t0 + 0.012); // a tune opens at full level
      I.hs = keep(ctx.createBufferSource()); I.hs.buffer = buf('white'); I.hs.loop = true; I.hs.start(t0);
      I.hbp = keep(mkFilter('bandpass', 6000, 1)); I.hg = keep(mkGain(0));
      I.hs.connect(I.hbp); I.hbp.connect(I.hg); I.hg.connect(I.drums);
    }
    else { I.xf.gain.setValueAtTime(0, t0); I.xf.gain.linearRampToValueAtTime(1, t0 + XFADE); }
    return I;
  }

  function destroyInstance(I) {
    I.dead = true;
    const kill = () => {
      try { I.lfo && I.lfo.stop(); } catch (e) {}
      try { I.tlfo.stop(); } catch (e) {}
      try { I.hs && I.hs.stop(); } catch (e) {}
      for (const n of I.nodes) { try { n.disconnect(); } catch (e) {} }
    };
    if (offline) return;
    setTimeout(kill, 3500);   // after reverb/delay tails
  }

  // --- music instruments: each builds a short-lived node chain that disconnects itself on end
  function mNodes(src, list) { src.onended = () => { for (const n of list) { try { n.disconnect(); } catch (e) {} } }; }
  function mOsc(type, f, t, t1, list, det) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; if (det) o.detune.value = det;
    o.start(t); o.stop(t1); list.push(o); return o;
  }
  function mEnv(g, t, a, peak, d, sus, dur, r) {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    if (sus > 0) {
      g.gain.setTargetAtTime(peak * sus, t + a, d / 3);
      g.gain.setTargetAtTime(0, t + Math.max(dur, a + 0.01), r / 4);
      return t + Math.max(dur, a + 0.01) + r * 1.1;
    }
    g.gain.setTargetAtTime(0, t + a, d / 4);
    return t + a + d * 1.25;
  }
  function mNoise(t, t1, list, rate = 1, color = 'white') {
    const s = ctx.createBufferSource(); s.buffer = buf(color); s.loop = true; s.playbackRate.value = rate;
    s.start(t, rand() * 1.5); s.stop(t1); list.push(s); return s;
  }

  // a reed (bassoon / shehnai): saw + square through one vowel formant, vibrato after the attack, a small scoop
  function reed(I, t, f, dur, vel, dest, fx, form, q, cut, scoop) {
    const L = [], g = mkGain(0), bp = mkFilter('peaking', form, q), lp = mkFilter('lowpass', cut, 0.8); L.push(g, bp, lp);
    bp.gain.value = 10;
    const end = mEnv(g, t, 0.025, vel, 0.25, 0.8, Math.max(dur, 0.06), 0.06);
    const o1 = mOsc('sawtooth', f, t, end, L), o2 = mOsc('square', f, t, end, L, 5), m2 = mkGain(0.35); L.push(m2);
    o1.frequency.setValueAtTime(f * (1 - scoop), t); o1.frequency.exponentialRampToValueAtTime(f, t + 0.05);
    if (dur > 0.22) {
      const lf = mOsc('sine', 5.2, t, end, L), lg = mkGain(0); L.push(lg);
      lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.009, t + 0.25);
      lf.connect(lg); lg.connect(o1.frequency); lg.connect(o2.frequency);
    }
    o1.connect(bp); o2.connect(m2); m2.connect(bp); bp.connect(lp); lp.connect(g); g.connect(dest);
    if (fx) { const sn = mkGain(fx); L.push(sn); g.connect(sn); sn.connect(I.fx); }
    mNodes(o1, L);
  }
  const INST = {
    pluck(I, t, f, dur, vel, dest, fx) {
      const L = [], g = mkGain(0), lp = mkFilter('lowpass', Math.min(f * 8, 7000), 1.2); L.push(g, lp);
      lp.frequency.setValueAtTime(Math.min(f * 9, 7000), t); lp.frequency.setTargetAtTime(f * 1.6, t, 0.08);
      const end = mEnv(g, t, 0.004, vel, Math.min(0.25 + dur * 0.6, 0.9), 0, 0, 0);
      const o1 = mOsc('triangle', f, t, end, L), o2 = mOsc('sawtooth', f, t, end, L, 7), m2 = mkGain(0.35); L.push(m2);
      o1.connect(lp); o2.connect(m2); m2.connect(lp); lp.connect(g); g.connect(dest); if (fx) { const s = mkGain(fx); L.push(s); g.connect(s); s.connect(I.fx); }
      mNodes(o1, L);
    },
    marimba(I, t, f, dur, vel, dest, fx) {
      const L = [], g = mkGain(0); L.push(g);
      const end = mEnv(g, t, 0.002, vel, 0.55, 0, 0, 0);
      const o1 = mOsc('sine', f, t, end, L), o2 = mOsc('sine', f * 3.99, t, t + 0.12, L), g2 = mkGain(0); L.push(g2);
      g2.gain.setValueAtTime(0.3, t); g2.gain.setTargetAtTime(0, t, 0.02);
      o1.connect(g); o2.connect(g2); g2.connect(g); g.connect(dest); if (fx) { const s = mkGain(fx); L.push(s); g.connect(s); s.connect(I.fx); }
      mNodes(o1, L);
    },
    bell(I, t, f, dur, vel, dest, fx) {
      const L = [], g = mkGain(0); L.push(g);
      const end = mEnv(g, t, 0.003, vel, 1.6, 0, 0, 0);
      const c = mOsc('sine', f, t, end, L), m = mOsc('sine', f * 3.5, t, end, L), mg = mkGain(0); L.push(mg);
      mg.gain.setValueAtTime(f * 1.4, t); mg.gain.setTargetAtTime(f * 0.15, t, 0.15);
      m.connect(mg); mg.connect(c.frequency); c.connect(g); g.connect(dest);
      if (fx) { const s = mkGain(fx); L.push(s); g.connect(s); s.connect(I.fx); }
      mNodes(c, L);
    },
    epiano(I, t, f, dur, vel, dest, fx) {
      const L = [], g = mkGain(0); L.push(g);
      const end = mEnv(g, t, 0.005, vel, 1.2, 0.35, Math.max(dur, 0.2), 0.3);
      const c = mOsc('sine', f, t, end, L), m = mOsc('sine', f, t, end, L), mg = mkGain(0); L.push(mg);
      mg.gain.setValueAtTime(f * 1.3, t); mg.gain.setTargetAtTime(f * 0.2, t, 0.12);
      m.connect(mg); mg.connect(c.frequency); c.connect(g); g.connect(dest);
      if (fx) { const s = mkGain(fx); L.push(s); g.connect(s); s.connect(I.fx); }
      mNodes(c, L);
    },
    vibes(I, t, f, dur, vel, dest, fx) {
      const L = [], g = mkGain(0); L.push(g);
      const end = mEnv(g, t, 0.003, vel, 1.4, 0, 0, 0);
      const o1 = mOsc('sine', f, t, end, L), o2 = mOsc('sine', f * 4, t, t + 0.3, L), g2 = mkGain(0); L.push(g2);
      g2.gain.setValueAtTime(0.18, t); g2.gain.setTargetAtTime(0, t, 0.05);
      o1.connect(g); o2.connect(g2); g2.connect(g); g.connect(I.trem);
      if (fx) { const s = mkGain(fx); L.push(s); g.connect(s); s.connect(I.fx); }
      mNodes(o1, L);
    },
    oud(I, t, f, dur, vel, dest, fx) {
      const L = [], g = mkGain(0), lp = mkFilter('lowpass', 4000, 2.5); L.push(g, lp);
      lp.frequency.setValueAtTime(Math.min(f * 10, 6000), t); lp.frequency.setTargetAtTime(f * 2, t, 0.1);
      const end = mEnv(g, t, 0.003, vel, 0.7, 0, 0, 0);
      const o = mOsc('sawtooth', f, t, end, L), o2 = mOsc('triangle', f, t, end, L, -5);
      o.frequency.setValueAtTime(f * 0.97, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.04);
      const m = mkGain(0.5); L.push(m);
      o.connect(m); m.connect(lp); o2.connect(lp); lp.connect(g); g.connect(dest);
      if (fx) { const s = mkGain(fx); L.push(s); g.connect(s); s.connect(I.fx); }
      mNodes(o, L);
    },
    square(I, t, f, dur, vel, dest, fx) {
      const L = [], g = mkGain(0), lp = mkFilter('lowpass', 1700, 1); L.push(g, lp);
      const end = mEnv(g, t, 0.015, vel, 0.3, 0.6, dur, 0.15);
      const o = mOsc('square', f, t, end, L), o2 = mOsc('triangle', f, t, end, L, 6), m = mkGain(0.45); L.push(m);
      const vib = mOsc('sine', 5.5, t, end, L), vg_ = mkGain(0); L.push(vg_);
      vg_.gain.setValueAtTime(0, t); vg_.gain.linearRampToValueAtTime(f * 0.006, t + 0.25);
      vib.connect(vg_); vg_.connect(o.frequency); vg_.connect(o2.frequency);
      o.connect(m); m.connect(lp); o2.connect(lp); lp.connect(g); g.connect(dest);
      if (fx) { const s = mkGain(fx); L.push(s); g.connect(s); s.connect(I.fx); }
      mNodes(o, L);
    },
    banjo(I, t, f, dur, vel, dest, fx) { // a bright twangy pluck: a quick dip into the pitch, a nasal body, gone in a quarter second
      const L = [], g = mkGain(0), bp = mkFilter('peaking', Math.min(f * 3, 3800), 2.5), lp = mkFilter('lowpass', 6500, 0.8); L.push(g, bp, lp);
      bp.gain.value = 9; lp.frequency.setValueAtTime(7000, t); lp.frequency.setTargetAtTime(Math.max(f * 2.5, 1400), t, 0.07);
      const end = mEnv(g, t, 0.002, vel, Math.min(0.2 + dur * 0.35, 0.5), 0, 0, 0);
      const o1 = mOsc('sawtooth', f, t, end, L), o2 = mOsc('square', f, t, end, L, 5), m2 = mkGain(0.3); L.push(m2);
      for (const o of [o1, o2]) { o.frequency.setValueAtTime(f * 1.025, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.03); }
      const s = mNoise(t, t + 0.02, L), ng = mkGain(0); L.push(ng); ng.gain.setValueAtTime(vel * 0.5, t); ng.gain.setTargetAtTime(0, t + 0.001, 0.004);
      o1.connect(bp); o2.connect(m2); m2.connect(bp); s.connect(ng); ng.connect(bp); bp.connect(lp); lp.connect(g); g.connect(dest);
      if (fx) { const sn = mkGain(fx); L.push(sn); g.connect(sn); sn.connect(I.fx); }
      mNodes(o1, L);
    },
    // ---- the composed tunes' band (2026-11-20). Each voice is a few oscillators, a filter or two and one envelope;
    // nothing rings longer than ~1.5 s, so the voice count stays near the old pad-based music.
    fiddle(I, t, f, dur, vel, dest, fx) { // two detuned saws, a bowed attack (rosin noise), vibrato that grows in, a wooden body peak
      const L = [], g = mkGain(0), pk = mkFilter('peaking', 2600, 1.1), lp = mkFilter('lowpass', Math.min(f * 7, 6000), 0.7); L.push(g, pk, lp);
      pk.gain.value = 5;
      const end = mEnv(g, t, 0.03, vel, 0.25, 0.72, Math.max(dur, 0.07), 0.08);
      const o1 = mOsc('sawtooth', f, t, end, L);
      if (dur > 0.22) { // vibrato grows in on held notes only
        const lf = mOsc('sine', 5.8, t, end, L), lg = mkGain(0); L.push(lg);
        lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.008, t + 0.22); lf.connect(lg); lg.connect(o1.frequency);
      }
      const s = mNoise(t, t + 0.06, L), nb = mkFilter('bandpass', 3200, 1.4), ng = mkGain(0); L.push(nb, ng);
      ng.gain.setValueAtTime(vel * 0.45, t); ng.gain.setTargetAtTime(0, t + 0.01, 0.012);
      o1.connect(pk); s.connect(nb); nb.connect(ng); ng.connect(pk); pk.connect(lp); lp.connect(g); g.connect(dest);
      if (fx) { const sn = mkGain(fx); L.push(sn); g.connect(sn); sn.connect(I.fx); }
      mNodes(o1, L);
    },
    whistle(I, t, f, dur, vel, dest, fx) { // a tin whistle: near-sine with a breathy chiff and a little scoop into the note
      const L = [], g = mkGain(0); L.push(g);
      const end = mEnv(g, t, 0.022, vel, 0.2, 0.8, Math.max(dur, 0.06), 0.05);
      const o = mOsc('sine', f, t, end, L), o2 = mOsc('triangle', f * 2, t, end, L), m2 = mkGain(0.12); L.push(m2);
      o.frequency.setValueAtTime(f * 0.975, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.035);
      const s = mNoise(t, t + 0.08, L), nb = mkFilter('bandpass', Math.min(f * 3, 7000), 2), ng = mkGain(0); L.push(nb, ng);
      ng.gain.setValueAtTime(vel * 0.55, t); ng.gain.setTargetAtTime(vel * 0.06, t + 0.02, 0.02);
      o.connect(g); o2.connect(m2); m2.connect(g); s.connect(nb); nb.connect(ng); ng.connect(g); g.connect(dest);
      if (fx) { const sn = mkGain(fx); L.push(sn); g.connect(sn); sn.connect(I.fx); }
      mNodes(o, L);
    },
    accordion(I, t, f, dur, vel, dest, fx) { // two reeds a few cents apart (the musette shimmer), a reedy square under a soft low-pass
      const L = [], g = mkGain(0), lp = mkFilter('lowpass', Math.min(f * 6, 3600), 0.9); L.push(g, lp);
      const end = mEnv(g, t, 0.018, vel, 0.2, 0.85, Math.max(dur, 0.06), 0.05);
      const o1 = mOsc('sawtooth', f, t, end, L, -9), o2 = mOsc('square', f, t, end, L, 9), m2 = mkGain(0.55); L.push(m2);
      o1.connect(lp); o2.connect(m2); m2.connect(lp); lp.connect(g); g.connect(dest);
      if (fx) { const sn = mkGain(fx); L.push(sn); g.connect(sn); sn.connect(I.fx); }
      mNodes(o1, L);
    },
    brass(I, t, f, dur, vel, dest, fx) { // two saws through a low-pass that opens with the blow ("bwah"), a touch of vibrato late
      const L = [], g = mkGain(0), lp = mkFilter('lowpass', f * 1.5, 1.2); L.push(g, lp);
      lp.frequency.setValueAtTime(f * 1.4, t); lp.frequency.linearRampToValueAtTime(Math.min(f * 7, 6000), t + 0.045); lp.frequency.setTargetAtTime(Math.min(f * 4, 4200), t + 0.05, 0.12);
      const end = mEnv(g, t, 0.028, vel, 0.3, 0.75, Math.max(dur, 0.08), 0.07);
      const o1 = mOsc('sawtooth', f, t, end, L, -6), o2 = mOsc('sawtooth', f, t, end, L, 6);
      o1.connect(lp); o2.connect(lp); lp.connect(g); g.connect(dest);
      if (fx) { const sn = mkGain(fx); L.push(sn); g.connect(sn); sn.connect(I.fx); }
      mNodes(o1, L);
    },
    harp(I, t, f, dur, vel, dest, fx) { // a plucked string, soft and round
      const L = [], g = mkGain(0), lp = mkFilter('lowpass', Math.min(f * 5, 5000), 0.7); L.push(g, lp);
      const end = mEnv(g, t, 0.003, vel, 0.7, 0, 0, 0);
      const o = mOsc('triangle', f, t, end, L), o2 = mOsc('sine', f * 2, t, t + 0.3, L), m2 = mkGain(0.25); L.push(m2);
      o.connect(lp); o2.connect(m2); m2.connect(lp); lp.connect(g); g.connect(dest);
      if (fx) { const sn = mkGain(fx); L.push(sn); g.connect(sn); sn.connect(I.fx); }
      mNodes(o, L);
    },
    pizz(I, t, f, dur, vel, dest, fx) { // a plucked violin string: short, woody
      const L = [], g = mkGain(0), lp = mkFilter('lowpass', Math.min(f * 5, 4500), 1.4); L.push(g, lp);
      lp.frequency.setValueAtTime(Math.min(f * 7, 6000), t); lp.frequency.setTargetAtTime(f * 2, t, 0.05);
      const end = mEnv(g, t, 0.002, vel, 0.22, 0, 0, 0);
      const o = mOsc('triangle', f, t, end, L), o2 = mOsc('sawtooth', f, t, end, L, 4), m2 = mkGain(0.3); L.push(m2);
      o.connect(lp); o2.connect(m2); m2.connect(lp); lp.connect(g); g.connect(dest);
      if (fx) { const sn = mkGain(fx); L.push(sn); g.connect(sn); sn.connect(I.fx); }
      mNodes(o, L);
    },
    celesta(I, t, f, dur, vel, dest, fx) { // little hammered bars: a sine with a quick 4th-harmonic sparkle and a softer octave
      const L = [], g = mkGain(0); L.push(g);
      const end = mEnv(g, t, 0.002, vel, 0.9, 0, 0, 0);
      const o = mOsc('sine', f, t, end, L), o2 = mOsc('sine', f * 2, t, t + 0.5, L), o4 = mOsc('sine', f * 4, t, t + 0.12, L), m2 = mkGain(0), m4 = mkGain(0); L.push(m2, m4);
      m2.gain.setValueAtTime(0.3, t); m2.gain.setTargetAtTime(0, t, 0.12); m4.gain.setValueAtTime(0.22, t); m4.gain.setTargetAtTime(0, t, 0.025);
      o.connect(g); o2.connect(m2); m2.connect(g); o4.connect(m4); m4.connect(g); g.connect(dest);
      if (fx) { const sn = mkGain(fx); L.push(sn); g.connect(sn); sn.connect(I.fx); }
      mNodes(o, L);
    },
    glock(I, t, f, dur, vel, dest, fx) { // a glockenspiel: steel bar partials (1, 2.76, 5.4), bright and ringing
      const L = [], g = mkGain(0); L.push(g);
      const end = mEnv(g, t, 0.001, vel, 1.0, 0, 0, 0);
      const o = mOsc('sine', f, t, end, L), o2 = mOsc('sine', f * 2.76, t, t + 0.4, L), o3 = mOsc('sine', f * 5.4, t, t + 0.1, L), m2 = mkGain(0), m3 = mkGain(0); L.push(m2, m3);
      m2.gain.setValueAtTime(0.35, t); m2.gain.setTargetAtTime(0, t, 0.09); m3.gain.setValueAtTime(0.18, t); m3.gain.setTargetAtTime(0, t, 0.02);
      o.connect(g); o2.connect(m2); m2.connect(g); o3.connect(m3); m3.connect(g); g.connect(dest);
      if (fx) { const sn = mkGain(fx); L.push(sn); g.connect(sn); sn.connect(I.fx); }
      mNodes(o, L);
    },
    glass(I, t, f, dur, vel, dest, fx) { // glass bells: a pure tone with an inharmonic shimmer (2.32, 4.25) and a slow beat
      const L = [], g = mkGain(0); L.push(g);
      const end = mEnv(g, t, 0.002, vel, 1.1, 0, 0, 0);
      const o = mOsc('sine', f, t, end, L), ob = mOsc('sine', f * 1.003, t, end, L), o2 = mOsc('sine', f * 2.32, t, t + 0.35, L), m2 = mkGain(0), mb = mkGain(0.5); L.push(m2, mb);
      m2.gain.setValueAtTime(0.3, t); m2.gain.setTargetAtTime(0, t, 0.07);
      o.connect(g); ob.connect(mb); mb.connect(g); o2.connect(m2); m2.connect(g); g.connect(dest);
      if (fx) { const sn = mkGain(fx); L.push(sn); g.connect(sn); sn.connect(I.fx); }
      mNodes(o, L);
    },
    musicbox(I, t, f, dur, vel, dest, fx) { // a comb tine: a sine that rings, a high inharmonic ping and a tiny pin click
      const L = [], g = mkGain(0); L.push(g);
      const end = mEnv(g, t, 0.001, vel, 1.2, 0, 0, 0);
      const o = mOsc('sine', f, t, end, L), o2 = mOsc('sine', f * 5.4, t, t + 0.08, L), m2 = mkGain(0); L.push(m2);
      m2.gain.setValueAtTime(0.25, t); m2.gain.setTargetAtTime(0, t, 0.015);
      const s = mNoise(t, t + 0.01, L), hp = mkFilter('highpass', 5000, 0.7), ng = mkGain(0); L.push(hp, ng);
      ng.gain.setValueAtTime(vel * 0.25, t); ng.gain.setTargetAtTime(0, t, 0.002);
      o.connect(g); o2.connect(m2); m2.connect(g); s.connect(hp); hp.connect(ng); ng.connect(g); g.connect(dest);
      if (fx) { const sn = mkGain(fx); L.push(sn); g.connect(sn); sn.connect(I.fx); }
      mNodes(o, L);
    },
    kalimba(I, t, f, dur, vel, dest, fx) { // a thumb piano: round tine, a soft woody thud and the high "tang" partial
      const L = [], g = mkGain(0); L.push(g);
      const end = mEnv(g, t, 0.002, vel, 0.65, 0, 0, 0);
      const o = mOsc('sine', f, t, end, L), o2 = mOsc('sine', f * 5.9, t, t + 0.06, L), o3 = mOsc('triangle', f, t, t + 0.08, L), m2 = mkGain(0), m3 = mkGain(0); L.push(m2, m3);
      m2.gain.setValueAtTime(0.2, t); m2.gain.setTargetAtTime(0, t, 0.012); m3.gain.setValueAtTime(0.4, t); m3.gain.setTargetAtTime(0, t, 0.02);
      o.connect(g); o2.connect(m2); m2.connect(g); o3.connect(m3); m3.connect(g); g.connect(dest);
      if (fx) { const sn = mkGain(fx); L.push(sn); g.connect(sn); sn.connect(I.fx); }
      mNodes(o, L);
    },
    woodmarimba(I, t, f, dur, vel, dest, fx) { INST.marimba(I, t, f / 2, dur, vel * 1.15, dest, fx); }, // the answer, an octave down
    bassoon(I, t, f, dur, vel, dest, fx) { reed(I, t, f, dur, vel, dest, fx, 520, 1.6, 1900, 0.04); },  // a reed: dark formant
    shehnai(I, t, f, dur, vel, dest, fx) { reed(I, t, f, dur, vel, dest, fx, 1350, 3, 3800, 0.025); }, // a nasal double reed
    steel(I, t, f, dur, vel, dest, fx) { // a steel pan: a bright FM strike settling into a sine with a strong octave
      const L = [], g = mkGain(0); L.push(g);
      const end = mEnv(g, t, 0.002, vel, 0.75, 0, 0, 0);
      const c = mOsc('sine', f, t, end, L), m = mOsc('sine', f * 2, t, t + 0.15, L), mg = mkGain(0), o2 = mOsc('sine', f * 2, t, t + 0.45, L), g2 = mkGain(0); L.push(mg, g2);
      mg.gain.setValueAtTime(f * 1.1, t); mg.gain.setTargetAtTime(0, t, 0.03);
      g2.gain.setValueAtTime(0.35, t); g2.gain.setTargetAtTime(0, t, 0.12);
      m.connect(mg); mg.connect(c.frequency); c.connect(g); o2.connect(g2); g2.connect(g); g.connect(dest);
      if (fx) { const sn = mkGain(fx); L.push(sn); g.connect(sn); sn.connect(I.fx); }
      mNodes(c, L);
    },
    theremin(I, t, f, dur, vel, dest, fx) { // a theremin: glides from the last note, wide vibrato, a soft swell
      const L = [], g = mkGain(0), lp = mkFilter('lowpass', 2600, 0.7); L.push(g, lp);
      const end = mEnv(g, t, 0.07, vel, 0.3, 0.9, Math.max(dur, 0.1), 0.12);
      const from = I.thF || f, o = mOsc('sine', f, t, end, L), o2 = mOsc('triangle', f, t, end, L), m2 = mkGain(0.35); L.push(m2);
      for (const x of [o, o2]) { x.frequency.setValueAtTime(from, t); x.frequency.exponentialRampToValueAtTime(f, t + 0.12); }
      I.thF = f;
      const lf = mOsc('sine', 6.2, t, end, L), lg = mkGain(f * 0.014); L.push(lg); lf.connect(lg); lg.connect(o.frequency); lg.connect(o2.frequency);
      o.connect(lp); o2.connect(m2); m2.connect(lp); lp.connect(g); g.connect(dest);
      if (fx) { const sn = mkGain(fx); L.push(sn); g.connect(sn); sn.connect(I.fx); }
      mNodes(o, L);
    },
    slide(I, t, f, dur, vel, dest, fx) { // a bottleneck slide guitar: slides up into each note, a slow vibrato, a twangy body
      const L = [], g = mkGain(0), pk = mkFilter('peaking', 1500, 1.5), lp = mkFilter('lowpass', Math.min(f * 6, 4200), 0.9); L.push(g, pk, lp);
      pk.gain.value = 6;
      const end = mEnv(g, t, 0.006, vel, 0.6, 0.55, Math.max(dur, 0.08), 0.1);
      const o1 = mOsc('sawtooth', f, t, end, L), o2 = mOsc('triangle', f, t, end, L, 4), m1 = mkGain(0.45); L.push(m1);
      for (const x of [o1, o2]) { x.frequency.setValueAtTime(f * 0.94, t); x.frequency.exponentialRampToValueAtTime(f, t + 0.08); }
      if (dur > 0.25) {
        const lf = mOsc('sine', 4.8, t, end, L), lg = mkGain(0); L.push(lg);
        lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.01, t + 0.3);
        lf.connect(lg); lg.connect(o1.frequency); lg.connect(o2.frequency);
      }
      o1.connect(m1); m1.connect(pk); o2.connect(pk); pk.connect(lp); lp.connect(g); g.connect(dest);
      if (fx) { const sn = mkGain(fx); L.push(sn); g.connect(sn); sn.connect(I.fx); }
      mNodes(o1, L);
    },
    jaw(I, t, f, dur, vel, dest) { // a jaw harp: a buzzy low twang whose vowel sweeps "boi-oing"
      const L = [], g = mkGain(0), bp = mkFilter('bandpass', 500, 6), lp = mkFilter('lowpass', 3000, 0.7); L.push(g, bp, lp);
      bp.frequency.setValueAtTime(450, t); bp.frequency.exponentialRampToValueAtTime(1700, t + 0.07); bp.frequency.exponentialRampToValueAtTime(700, t + 0.25);
      const end = mEnv(g, t, 0.004, vel * 2.2, 0.32, 0, 0, 0);
      const fo = f > 220 ? f / 2 : f, o = mOsc('sawtooth', fo, t, end, L);
      o.connect(bp); bp.connect(lp); lp.connect(g); g.connect(dest);
      mNodes(o, L);
    },
    bubble(I, t, f, dur, vel, dest) {
      const L = [], g = mkGain(0); L.push(g);
      const end = mEnv(g, t, 0.003, vel, 0.07, 0, 0, 0);
      const o = mOsc('sine', f, t, end + 0.02, L);
      o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 2.2, t + 0.06);
      o.connect(g); g.connect(dest); mNodes(o, L);
    },
  };
  const BASS = {
    pluck(I, t, f, dur, vel) {
      const L = [], g = mkGain(0), lp = mkFilter('lowpass', f * 6, 1); L.push(g, lp);
      lp.frequency.setValueAtTime(f * 7, t); lp.frequency.setTargetAtTime(f * 2, t, 0.06);
      const end = mEnv(g, t, 0.005, vel * 0.8, 0.5, 0.35, dur, 0.08);
      const o = mOsc('triangle', f, t, end, L), o2 = mOsc('sawtooth', f, t, end, L), m = mkGain(0.25), h = mOsc('sine', f * 2, t, end, L), hg = mkGain(0.2);
      L.push(m, hg);
      o.connect(lp); o2.connect(m); m.connect(lp); h.connect(hg); hg.connect(lp); lp.connect(g); g.connect(I.bus); mNodes(o, L);
    },
    round(I, t, f, dur, vel) {
      const L = [], g = mkGain(0), lp = mkFilter('lowpass', f * 4, 0.7); L.push(g, lp);
      const end = mEnv(g, t, 0.008, vel * 0.8, 0.4, 0.6, dur, 0.09);
      const o = mOsc('sine', f, t, end, L), o2 = mOsc('triangle', f, t, end, L), h = mOsc('sine', f * 2, t, end, L), hg = mkGain(0.4); L.push(hg);
      o.connect(lp); o2.connect(lp); h.connect(hg); hg.connect(lp); lp.connect(g); g.connect(I.bus); mNodes(o, L);
    },
    saw(I, t, f, dur, vel) {
      const L = [], g = mkGain(0), lp = mkFilter('lowpass', f * 8, 3.5); L.push(g, lp);
      lp.frequency.setValueAtTime(f * 10, t); lp.frequency.setTargetAtTime(f * 2.5, t, 0.05);
      const end = mEnv(g, t, 0.004, vel * 0.8, 0.25, 0.55, dur, 0.06);
      const o = mOsc('sawtooth', f, t, end, L), o2 = mOsc('square', f * 0.5, t, end, L, -10), m = mkGain(0.4); L.push(m);
      o.connect(lp); o2.connect(m); m.connect(lp); lp.connect(g); g.connect(I.bus); mNodes(o, L);
    },
    tuba(I, t, f, dur, vel) { // oom-pah bass: a round brass puff, its harmonics carry it on a phone
      const L = [], g = mkGain(0), lp = mkFilter('lowpass', f * 3, 1.2); L.push(g, lp);
      lp.frequency.setValueAtTime(f * 2, t); lp.frequency.linearRampToValueAtTime(f * 5, t + 0.04); lp.frequency.setTargetAtTime(f * 3, t + 0.05, 0.08);
      const end = mEnv(g, t, 0.018, vel * 0.8, 0.3, 0.7, Math.min(dur, 0.26), 0.07);
      const o = mOsc('sawtooth', f, t, end, L), h = mOsc('sine', f * 2, t, end, L), hg = mkGain(0.45), o2 = mOsc('sine', f, t, end, L); L.push(hg);
      o.connect(lp); o2.connect(lp); h.connect(hg); hg.connect(lp); lp.connect(g); g.connect(I.bus); mNodes(o, L);
    },
    upright(I, t, f, dur, vel) { // a plucked double bass: a woody thump, short and round
      const L = [], g = mkGain(0), lp = mkFilter('lowpass', f * 5, 1.1); L.push(g, lp);
      lp.frequency.setValueAtTime(f * 8, t); lp.frequency.setTargetAtTime(f * 2.5, t, 0.04);
      const end = mEnv(g, t, 0.004, vel * 0.85, 0.35, 0, 0, 0);
      const o = mOsc('triangle', f, t, end, L), h = mOsc('sine', f * 2, t, end, L), hg = mkGain(0.35), o2 = mOsc('sawtooth', f, t, t + 0.06, L), sg = mkGain(0.3); L.push(hg, sg);
      o.connect(lp); h.connect(hg); hg.connect(lp); o2.connect(sg); sg.connect(lp); lp.connect(g); g.connect(I.bus); mNodes(o, L);
    },
    sub(I, t, f, dur, vel) {
      const L = [], g = mkGain(0); L.push(g);
      const end = mEnv(g, t, 0.06, vel * 0.8, 0.5, 0.85, dur, 0.4);
      const o = mOsc('sine', f, t, end, L), h = mOsc('triangle', f * 2, t, end, L), hg = mkGain(0.35); L.push(hg);
      o.connect(g); h.connect(hg); hg.connect(g); g.connect(I.bus); mNodes(o, L);
    },
  };
  function pad(I, t, midis, dur, P) {
    const L = [], g = mkGain(0), lp = mkFilter('lowpass', P.cut, 0.6); L.push(g, lp);
    const end = mEnv(g, t, P.a, P.lvl, 0.5, 1, dur, P.r);
    let first = null;
    for (const m of midis) {
      const f = mtof(m);
      for (const det of [-9, 8]) { const o = mOsc('sawtooth', f, t, end, L, det + (rand() * 4 - 2)); o.connect(lp); first = first || o; }
      if (P.air) { const o = mOsc('sine', f * 2, t, end, L); const ag = mkGain(0.4); L.push(ag); o.connect(ag); ag.connect(lp); }
    }
    lp.connect(g); g.connect(P.trem ? I.trem : I.bus);
    if (first) mNodes(first, L);
  }
  const DRUM = {
    kick(I, t, v) { // a phone kick: a shorter, higher thump with a beater click, so it reads on a small speaker
      const L = [], g = mkGain(0); L.push(g);
      const end = mEnv(g, t, 0.002, 0.8 * v, 0.2, 0, 0, 0);
      const o = mOsc('sine', 220, t, end, L); o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(80, t + 0.08);
      const s = mNoise(t, t + 0.03, L), bp = mkFilter('bandpass', 2200, 1.2), ng = mkGain(0); L.push(bp, ng);
      ng.gain.setValueAtTime(0.18 * v, t); ng.gain.setTargetAtTime(0, t + 0.001, 0.004);
      o.connect(g); s.connect(bp); bp.connect(ng); ng.connect(g); g.connect(I.drums); mNodes(o, L);
    },
    clap(I, t, v) {
      const L = [], g = mkGain(0), bp = mkFilter('bandpass', 1300, 1.4); L.push(g, bp);
      const s = mNoise(t, t + 0.25, L), a = 0.28 * v;
      for (const dt of [0, 0.011, 0.022]) { g.gain.setValueAtTime(a, t + dt); g.gain.setTargetAtTime(0, t + dt + 0.001, 0.004); }
      g.gain.setValueAtTime(a * 0.8, t + 0.03); g.gain.setTargetAtTime(0, t + 0.031, 0.04);
      s.connect(bp); bp.connect(g); g.connect(I.drums); mNodes(s, L);
    },
    hat(I, t, v) {
      if (I.hg) { hiHit(I, t, 8500, 0.8, 0.075 * v, 0.001, 0.012); return; }
      const L = [], g = mkGain(0), hp = mkFilter('highpass', 7500, 0.7); L.push(g, hp);
      const end = mEnv(g, t, 0.001, 0.09 * v, 0.045, 0, 0, 0);
      const s = mNoise(t, end, L); s.connect(hp); hp.connect(g); g.connect(I.drums); mNodes(s, L);
    },
    shaker(I, t, v) {
      if (I.hg) { hiHit(I, t, 6500, 0.9, 0.1 * v, 0.012, 0.018); return; }
      const L = [], g = mkGain(0), bp = mkFilter('bandpass', 6500, 0.9); L.push(g, bp);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.1 * v, t + 0.012); g.gain.setTargetAtTime(0, t + 0.014, 0.018);
      const s = mNoise(t, t + 0.12, L); s.connect(bp); bp.connect(g); g.connect(I.drums); mNodes(s, L);
    },
    rim(I, t, v) {
      const L = [], g = mkGain(0); L.push(g);
      const end = mEnv(g, t, 0.0008, 0.12 * v, 0.03, 0, 0, 0);
      const o = mOsc('triangle', 1700, t, end, L); const bp = mkFilter('bandpass', 2500, 2); L.push(bp);
      const s = mNoise(t, end, L), ng = mkGain(0.6); L.push(ng);
      o.connect(g); s.connect(bp); bp.connect(ng); ng.connect(g); g.connect(I.drums); mNodes(o, L);
    },
    tom(I, t, v, f = 110) {
      const L = [], g = mkGain(0); L.push(g);
      const end = mEnv(g, t, 0.003, 0.6 * v, 0.5, 0, 0, 0);
      const o = mOsc('sine', f, t, end, L); o.frequency.setValueAtTime(f * 1.4, t); o.frequency.exponentialRampToValueAtTime(f * 0.7, t + 0.3);
      const s = mNoise(t, t + 0.1, L, 1, 'pink'), lp = mkFilter('lowpass', 900, 0.7), ng = mkGain(0); L.push(lp, ng);
      ng.gain.setValueAtTime(0.25 * v, t); ng.gain.setTargetAtTime(0, t, 0.02);
      o.connect(g); s.connect(lp); lp.connect(ng); ng.connect(g); g.connect(I.drums); mNodes(o, L);
    },
    block(I, t, v, f = 1180) { // a wood block: the "pah" of the oom-pah
      const L = [], g = mkGain(0); L.push(g);
      const end = mEnv(g, t, 0.0008, 0.13 * v, 0.05, 0, 0, 0);
      const o = mOsc('sine', f, t, end, L), o2 = mOsc('sine', f * 1.5, t, end, L), g2 = mkGain(0.5); L.push(g2);
      o.connect(g); o2.connect(g2); g2.connect(g); g.connect(I.drums); mNodes(o, L);
    },
    cluck(I, t, v) { // the hen joins the band: a short "bok" (a voiced blip through two formants)
      const L = [], g = mkGain(0), b1 = mkFilter('bandpass', 1250, 3), b2 = mkFilter('bandpass', 2600, 4); L.push(g, b1, b2);
      const end = mEnv(g, t, 0.004, 0.55 * v, 0.09, 0, 0, 0);
      const o = mOsc('sawtooth', 620, t, end, L); o.frequency.setValueAtTime(560, t); o.frequency.linearRampToValueAtTime(760, t + 0.025); o.frequency.linearRampToValueAtTime(480, t + 0.09);
      o.connect(b1); o.connect(b2); b1.connect(g); b2.connect(g); g.connect(I.drums); mNodes(o, L);
    },
    // ---- the tunes' extra percussion
    snare(I, t, v) { // a snare: a short drum tone and a crisp rattle
      const L = [], g = mkGain(0), bp = mkFilter('bandpass', 2400, 0.8); L.push(g, bp);
      const end = mEnv(g, t, 0.001, 0.32 * v, 0.14, 0, 0, 0);
      const o = mOsc('triangle', 240, t, t + 0.08, L), og = mkGain(0); L.push(og);
      o.frequency.setValueAtTime(260, t); o.frequency.exponentialRampToValueAtTime(180, t + 0.05);
      og.gain.setValueAtTime(0.9, t); og.gain.setTargetAtTime(0, t, 0.018);
      const s = mNoise(t, end, L); s.connect(bp); bp.connect(g); o.connect(og); og.connect(g); g.connect(I.drums); mNodes(s, L);
    },
    stomp(I, t, v) { // a boot on boards: a woody thud
      const L = [], g = mkGain(0); L.push(g);
      const end = mEnv(g, t, 0.002, 0.75 * v, 0.16, 0, 0, 0);
      const o = mOsc('sine', 190, t, end, L); o.frequency.setValueAtTime(200, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.07);
      const s = mNoise(t, t + 0.06, L, 1, 'pink'), bp = mkFilter('bandpass', 650, 1.3), ng = mkGain(0); L.push(bp, ng);
      ng.gain.setValueAtTime(0.5 * v, t); ng.gain.setTargetAtTime(0, t, 0.015);
      o.connect(g); s.connect(bp); bp.connect(ng); ng.connect(g); g.connect(I.drums); mNodes(o, L);
    },
    brush(I, t, v) { hiHit(I, t, 3800, 0.9, 0.13 * v, 0.025, 0.04); }, // a brush swish on the snare
    snap(I, t, v) { // a finger snap
      const L = [], g = mkGain(0), bp = mkFilter('bandpass', 2100, 3); L.push(g, bp);
      const end = mEnv(g, t, 0.0005, 0.5 * v, 0.035, 0, 0, 0);
      const s = mNoise(t, end, L); s.connect(bp); bp.connect(g); g.connect(I.drums); mNodes(s, L);
    },
    tick(I, t, v) { DRUM.block(I, t, v * 0.8, 2350); },   // the clock's tick: a high block
    tock(I, t, v) { DRUM.block(I, t, v, 1250); },         // and its tock
    ratchet(I, t, v) { // a winding ratchet: four quick clicks
      const L = [], g = mkGain(0), bp = mkFilter('bandpass', 3000, 2.5); L.push(g, bp);
      for (let k = 0; k < 4; k++) { const tk = t + k * 0.016; g.gain.setValueAtTime(0.16 * v * (1 - k * 0.15), tk); g.gain.setTargetAtTime(0, tk + 0.0005, 0.003); }
      const s = mNoise(t, t + 0.09, L); s.connect(bp); bp.connect(g); g.connect(I.drums); mNodes(s, L);
    },
    sleigh(I, t, v) { hiHit(I, t, 7200, 3, 0.16 * v, 0.0005, 0.012, 3, 0.011); }, // sleigh bells: three tiny bright strikes
    bodhran(I, t, v) { // a frame drum hit with a tipper: a low skin tone and a slap
      const L = [], g = mkGain(0); L.push(g);
      const end = mEnv(g, t, 0.002, 0.6 * v, 0.2, 0, 0, 0);
      const o = mOsc('triangle', 150, t, end, L); o.frequency.setValueAtTime(175, t); o.frequency.exponentialRampToValueAtTime(110, t + 0.1);
      const s = mNoise(t, t + 0.05, L, 1, 'pink'), bp = mkFilter('bandpass', 900, 1.2), ng = mkGain(0); L.push(bp, ng);
      ng.gain.setValueAtTime(0.4 * v, t); ng.gain.setTargetAtTime(0, t, 0.012);
      o.connect(g); s.connect(bp); bp.connect(ng); ng.connect(g); g.connect(I.drums); mNodes(o, L);
    },
    ho(I, t, v) { // the crew: a short deep "ho!" (a voice through an "o" vowel)
      const L = [], g = mkGain(0), b1 = mkFilter('bandpass', 480, 4), b2 = mkFilter('bandpass', 850, 5); L.push(g, b1, b2);
      const end = mEnv(g, t, 0.02, 0.9 * v, 0.24, 0, 0, 0);
      const f = mtof(I.bassBase), o = mOsc('sawtooth', f, t, end, L), o2 = mOsc('sawtooth', f, t, end, L, 14);
      o.frequency.setValueAtTime(f * 1.05, t); o.frequency.exponentialRampToValueAtTime(f * 0.94, t + 0.22);
      o.connect(b1); o.connect(b2); o2.connect(b1); b1.connect(g); b2.connect(g); g.connect(I.drums); mNodes(o, L);
    },
    timp(I, t, v) { // timpani on the key note: a low boom with its harmonics so a phone hears it
      const L = [], g = mkGain(0); L.push(g);
      const end = mEnv(g, t, 0.003, 0.55 * v, 0.55, 0, 0, 0);
      const f = mtof(I.bassBase), o = mOsc('sine', f, t, end, L), o2 = mOsc('sine', f * 1.5, t, t + 0.3, L), o3 = mOsc('sine', f * 2, t, t + 0.3, L), m2 = mkGain(0.4); L.push(m2);
      o.frequency.setValueAtTime(f * 1.03, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.06);
      o.connect(g); o2.connect(m2); o3.connect(m2); m2.connect(g); g.connect(I.drums); mNodes(o, L);
    },
    boom(I, t, v) { DRUM.tom(I, t, v * 1.1, 78); DRUM.tom(I, t, v * 0.45, 156); }, // a war drum: a big tom and its skin overtone
    crash(I, t, v) { // a cymbal: bright noise that rings half a second
      const L = [], g = mkGain(0), hp = mkFilter('highpass', 4800, 0.7), bp = mkFilter('peaking', 8000, 1); L.push(g, hp, bp);
      bp.gain.value = 5;
      const end = mEnv(g, t, 0.002, 0.11 * v, 0.6, 0, 0, 0);
      const s = mNoise(t, end, L); s.connect(hp); hp.connect(bp); bp.connect(g); g.connect(I.drums); mNodes(s, L);
    },
    bub(I, t, v) { INST.bubble(I, t, 500 + I.rng() * 500, 0.06, 0.16 * v, I.drums); }, // a bubble for percussion
    dum(I, t, v) { DRUM.tom(I, t, v * 0.9, 95); },
    tek(I, t, v) {
      const L = [], g = mkGain(0), bp = mkFilter('bandpass', 3200, 2.2); L.push(g, bp);
      const end = mEnv(g, t, 0.0008, 0.22 * v, 0.045, 0, 0, 0);
      const s = mNoise(t, end, L); s.connect(bp); bp.connect(g); g.connect(I.drums); mNodes(s, L);
    },
  };
  const VEL = { X: 1, x: 0.72, o: 0.4 };

  function chordAt(I, sec, barInSec) {
    const P = I.P, prog = P.prog[sec === 'I' ? 'A' : sec] || P.prog.A;
    return prog[Math.floor(barInSec / P.bpc) % prog.length];
  }
  function sectionOf(I, bar) {
    const P = I.P, intro = 2;
    if (bar < intro) return { sec: 'I', barInSec: bar, cycle: 0, secIdx: -1 };
    const b = bar - intro, secIdx = Math.floor(b / P.secBars);
    return { sec: P.form[secIdx % P.form.length], barInSec: b % P.secBars, cycle: Math.floor(secIdx / P.form.length), secIdx };
  }
  function newSection(I, info) {
    const P = I.P, L = P.lead, rng = I.rng;
    if (!L) { I.variants = null; return; }
    const rh = RH[L.rh] || RH.flowing, slow = P.bpc > 1;
    let m;
    if (info.sec === 'A') {
      I.motifA = I.motifA ? mutate(I.motifA, rng, 0.12 + 0.05 * Math.min(info.cycle, 3)) : genMotif(rng, rh, L.dens, slow);
      m = I.motifA;
      const third = rng() < 0.5 ? transposeMotif(m, 2) : mutate(m, rng, 0.3);
      I.variants = [m, rng() < 0.5 ? m : mutate(m, rng, 0.15), third, cadence(m)];
      I.leadInst = info.cycle % 2 === 1 && L.alt ? L.alt : L.inst;
      I.leadOct = 0;
    } else if (info.sec === 'B') {
      I.motifB = I.motifB ? mutate(I.motifB, rng, 0.2) : genMotif(rng, RH.flowing, L.dens * 0.85, slow);
      m = I.motifB;
      I.variants = [m, mutate(m, rng, 0.2), transposeMotif(m, -2), cadence(m)];
      I.leadInst = L.alt || L.inst; I.leadOct = (I.pname === 'spooky' || P.bpc > 1) ? 0 : -12;
    } else if (info.sec === 'C') {
      m = genMotif(rng, RH.sparse, 0.35, true);
      I.variants = [m, mutate(m, rng, 0.3), m, cadence(m)];
      I.leadInst = L.alt || L.inst; I.leadOct = 0;
    } else I.variants = null;
  }
  function inSec(list, sec) { return !list || list.includes(sec) || (sec === 'I' && list.includes('I')); }

  function stepInstance(I, idx, t) {
    if (I.tune) { stepTune(I, idx, t); return; }
    const P = I.P, bar = Math.floor(idx / 16), s = idx % 16, sd = I.sd;
    if (s === 0) {
      const info = sectionOf(I, bar);
      if (info.barInSec === 0 && info.secIdx !== I.secIdx) newSection(I, info);
      I.sec = info.sec; I.barInSec = info.barInSec; I.cycle = info.cycle; I.secIdx = info.secIdx;
      I.chord = chordAt(I, info.sec, info.barInSec);
      const nx = sectionOf(I, bar + 1); I.nextChord = chordAt(I, nx.sec, nx.barInSec);
      I.lastBarOfSec = nx.barInSec === 0;
      // pad
      if (P.pad && P.pad.in.includes(I.sec) && I.barInSec % P.bpc === 0) {
        const deg = I.chord, mids = [];
        const tones = P.pad.air ? [0, 2, 4, 6] : [0, 2, 4];
        for (const k of tones) {
          let m = degMidi(I.harm, deg + k, 0);
          m = ((m % 12) + 12) % 12; m += I.padLo - (I.padLo % 12); if (m < I.padLo) m += 12;
          mids.push(m);
        }
        const len = (I.sec === 'I' ? 2 : P.bpc) * 16 * sd;
        pad(I, t, mids, len, P.pad);
      }
      // drone (desert): root + fifth for 4 bars
      if (P.drone && bar % 4 === 0) {
        const r = I.bassBase;
        pad(I, t, [r, r + 7], 4 * 16 * sd - 0.05, { lvl: P.drone.lvl, cut: 700, a: 1.2, r: 1.2 });
      }
    }
    const sec = I.sec, swing = s % 2 === 1 ? P.swing * sd : 0, tt = t + swing;
    const hv = () => 0.9 + I.rng() * 0.2;
    // drums
    const D = P.drums;
    if (D && sec !== 'I' && inSec(D.in, sec)) {
      const fill = I.lastBarOfSec && s >= 12 && (I.secIdx % 2 === 1);
      for (const k of ['kick', 'clap', 'hat', 'shaker', 'rim', 'tom', 'dum', 'tek', 'block']) {
        const pat = D[k]; if (!pat) continue;
        const c = pat[s]; if (c === '.' || !VEL[c]) continue;
        if (fill && (k === 'clap' || k === 'tom')) continue;
        DRUM[k](I, tt, VEL[c] * hv());
      }
      if (fill) {
        if (D.fillTom) DRUM.tom(I, tt, 0.55 * hv(), 150 - (s - 12) * 15);
        else if (D.clap || D.rim) (D.rim && !D.clap ? DRUM.rim : DRUM.clap)(I, tt, (0.3 + (s - 12) * 0.1) * hv());
      }
    }
    // bass
    const B = P.bass;
    if (B) {
      const c = B.pat[s];
      if (c && c !== '.' && c !== '-') {
        let len = 1; while (s + len < 16 && B.pat[s + len] === '-') len++;
        let deg = I.chord, oct = 0, v = 1;
        if (c === '5') deg += 4; else if (c === '3') deg += 2; else if (c === '8') oct = 12; else if (c === '7') deg -= 1;
        else if (c === 'a') deg = I.nextChord + (I.rng() < 0.5 ? 1 : -1);
        else if (c === 'r') v = 0.55;
        let m = degMidi(I.harm, deg, I.bassBase) + oct;
        while (m > I.bassBase + 14) m -= 12; while (m < I.bassBase - 5) m += 12;
        const quiet = sec === 'C' ? 0.8 : 1;
        BASS[B.inst](I, tt, mtof(m), len * sd * 0.92, B.lvl * v * quiet * hv());
      }
    }
    // comp (chord stabs)
    const C = P.comp;
    if (C && inSec(C.in, sec) && sec !== 'I') {
      const c = C.pat[s];
      if (VEL[c]) {
        let len = 1; while (s + len < 16 && C.pat[s + len] === '.') len++;
        for (const k of [0, 2, 4]) {
          let m = degMidi(I.harm, I.chord + k, 0); m = ((m % 12) + 12) % 12; m += I.padLo - (I.padLo % 12); if (m < I.padLo) m += 12;
          INST[C.inst](I, tt + k * 0.004, mtof(m + (C.inst === 'pluck' ? 12 : 0)), Math.min(len, 3) * sd, C.lvl * VEL[c] * hv(), I.bus, 0);
        }
      }
    }
    // arpeggio / texture
    const A = P.arp;
    if (A && inSec(A.in, sec) && sec !== 'I' && A.pat[s] === 'x' && (!A.rand || I.rng() < 0.55)) {
      const tones = [0, 2, 4, 7, 9, 11];
      const k = A.rand ? tones[Math.floor(I.rng() * tones.length)] : tones[I.arpI++ % 4];
      let m = degMidi(I.harm, I.chord + k, I.padLo - (I.padLo % 12) + 12);
      if (I.pent) m = snapPent(m, I.bassBase);
      INST[A.inst](I, tt, mtof(m), sd * 2, A.lvl * hv(), I.bus, A.inst === 'bell' ? 0.6 : 0.25);
    }
    // lead motif
    const Ld = P.lead;
    if (Ld && I.variants && inSec(Ld.in, sec)) {
      const mv = I.variants[Math.floor(I.barInSec / 2) % 4];
      const e = mv && mv[I.barInSec % 2][s];
      if (e) {
        let m = degMidi(I.harm, I.chord + e.deg, I.leadBase - 12 + (I.leadOct || 0));
        if (I.pent) m = snapPent(m, I.bassBase);
        const lvl = Ld.lvl * (sec === 'C' ? 0.75 : 1);
        INST[I.leadInst || Ld.inst](I, tt + (I.rng() - 0.5) * 0.006, mtof(m), e.len * sd * 0.95, lvl * e.vel * hv(), I.bus, Ld.fx);
      }
    }
  }
  // ---- a composed tune, played note by note (TUNES). Bar 0 is the pickup: the whole band hits the downbeat, the lead
  // plays its fanfare over a snare roll, and bar 1 lands with a cymbal. No pad intro, no fade, no layers creeping in.
  // Second time round (and on a boss level) the drums switch to the busier kit, the lead goes to the other instrument
  // and the first one plays a counter line under it.
  const ARP = [0, 2, 4, 7, 4, 2], TRIAD = [0, 2, 4], ROOT5 = [0, 4], ONE = [0];
  // Chords: the whole chord shares one envelope and one filter (a third of the nodes of three separate notes), with a
  // timbre that stands in for each comp instrument: [wave, attack, decay, sustain, cutoff, Q]
  const CHORD_TONE = {
    banjo: ['square', 0.003, 0.16, 0, 3000, 2.2], pluck: ['triangle', 0.003, 0.3, 0, 2600, 1], pizz: ['triangle', 0.002, 0.2, 0, 1900, 1.4],
    harp: ['triangle', 0.003, 0.7, 0, 3000, 0.8], accordion: ['sawtooth', 0.015, 0.2, 0.75, 2000, 0.8], brass: ['sawtooth', 0.025, 0.25, 0.65, 2200, 1.2],
    steel: ['sine', 0.002, 0.4, 0, 6000, 0.7], celesta: ['sine', 0.002, 0.7, 0, 6000, 0.7], bell: ['sine', 0.002, 0.8, 0, 6000, 0.7],
    epiano: ['triangle', 0.004, 0.6, 0.25, 2400, 0.8], kalimba: ['sine', 0.002, 0.5, 0, 6000, 0.7],
  };
  const CF = [0, 0, 0];
  function chordVoice(I, t, n, dur, vel, inst) {
    const C = CHORD_TONE[inst] || CHORD_TONE.pluck, L = [], g = mkGain(0), lp = mkFilter('lowpass', C[4], C[5]); L.push(g, lp);
    const end = mEnv(g, t, C[1], vel, C[2], C[3], Math.max(dur, 0.05), 0.06);
    let first = null;
    for (let j = 0; j < n; j++) { const o = mOsc(C[0], CF[j], t, end, L, j ? (j - 1.5) * 6 : 0); o.connect(lp); first = first || o; }
    lp.connect(g); g.connect(I.bus); mNodes(first, L);
  }
  // The high percussion (hat, shaker, brush, sleigh bells) of a tune shares one looping noise, band-pass and gain per
  // instance: each hit only moves the filter and the gain, so a busy shaker creates no nodes at all.
  function hiHit(I, t, f, q, peak, att, tau, pulses = 1, gap = 0) {
    const g = I.hg.gain, bp = I.hbp;
    bp.frequency.setValueAtTime(f, t); bp.Q.setValueAtTime(q, t);
    g.cancelScheduledValues(t); g.setValueAtTime(0, t);
    for (let k = 0; k < pulses; k++) {
      const tk = t + k * gap, pk = peak * (1 - k * 0.25);
      if (k) g.setValueAtTime(pk, tk); else g.linearRampToValueAtTime(pk, tk + att);
      g.setTargetAtTime(0, tk + (k ? 0.0005 : att), tau);
    }
  }
  function compMidi(I, deg, oct) {
    let m = degMidi(I.harm, deg, 0); m = ((m % 12) + 12) % 12; m += I.padLo - (I.padLo % 12); if (m < I.padLo) m += 12;
    return m + oct;
  }
  function stepTune(I, idx, t) {
    const T = I.tune, P = I.P, A = P.A, spb = I.spb, bar = Math.floor(idx / spb), s = idx % spb, sd = I.sd, nb = T.bars.length;
    const pick = bar === 0, bi = pick ? -1 : (bar - 1) % nb, cycle = pick ? 0 : Math.floor((bar - 1) / nb);
    const B = pick ? T.pick : T.bars[bi], half = s * 2 < spb ? 0 : 1;
    const chord = Array.isArray(B.ch) ? B.ch[half] : B.ch;
    const nB = pick ? T.bars[0] : T.bars[(bi + 1) % nb], nextChord = Array.isArray(nB.ch) ? nB.ch[0] : nB.ch;
    const again = cycle % 2 === 1, heavy = again || I.boss, lastBar = bi === nb - 1, beat = spb === 12 && T.strong && T.strong.length > 1 ? 6 : 4;
    const tt = t + (s % 2 === 1 ? P.swing * sd : 0);
    const hv = () => 0.9 + I.rng() * 0.2;
    // drums
    if (MUTE.drums) { /* measuring */ } else if (pick) { // the groove from the first beat, a cymbal on the downbeat and a snare roll into bar 1
      if (s === 0) { DRUM.crash(I, tt, 1); DRUM.kick(I, tt, 1); }
      const roll = (s * 2 >= spb && s % 2 === 0) || s >= spb - 3;
      for (const k in A.d) { const c = A.d[k][s]; if (c && VEL[c] && k !== 'kick' && !(roll && (k === 'snare' || k === 'clap'))) DRUM[k](I, tt, VEL[c] * hv()); }
      if (roll) DRUM.snare(I, tt, 0.45 + 0.45 * (s / spb));
    } else {
      const D = heavy && A.d2 ? A.d2 : A.d, fill = lastBar && s >= spb - 4;
      for (const k in D) {
        const c = D[k][s];
        if (c && c !== '.' && VEL[c] && !(fill && (k === 'snare' || k === 'clap'))) DRUM[k](I, tt, VEL[c] * hv());
      }
      if (fill && (s % 2 === 0 || s === spb - 1)) DRUM.snare(I, tt, (0.45 + 0.12 * (s - spb + 4)) * hv());
      if (s === 0 && bi === 0) DRUM.crash(I, tt, 0.9);
      if (I.boss && s % beat === 0) DRUM.boom(I, tt, (s === 0 ? 0.8 : 0.55) * hv());
    }
    // drone (a root and fifth under the bar)
    if (A.drone && s === 0 && (pick || bi % 2 === 0)) pad(I, t, [I.bassBase + 12, I.bassBase + 19], 2 * spb * sd - 0.05, { lvl: A.drone.lvl, cut: 900, a: 0.03, r: 0.3 });
    // bass
    const BS = A.bass, bc = BS.pat[s];
    if (!MUTE.bass && bc && bc !== '.' && bc !== '-') {
      let len = 1; while (s + len < spb && BS.pat[s + len] === '-') len++;
      let deg = chord, oct = 0, v = 1;
      if (bc === '5') deg += 4; else if (bc === '3') deg += 2; else if (bc === '8') oct = 12; else if (bc === '7') deg -= 1;
      else if (bc === 'a') deg = nextChord + (I.rng() < 0.5 ? 1 : -1);
      else if (bc === 'r') v = 0.55;
      let m = degMidi(I.harm, deg, I.bassBase) + oct;
      while (m > I.bassBase + 14) m -= 12; while (m < I.bassBase - 5) m += 12;
      BASS[BS.inst](I, tt, mtof(m), len * sd * 0.92, BS.lvl * v * (pick && s === 0 ? 1.15 : 1) * hv());
    }
    // chords / arpeggio
    const C = A.comp, cc = C.pat[s];
    if (!MUTE.comp && (VEL[cc] || (pick && s === 0))) {
      let len = 1; while (s + len < spb && C.pat[s + len] === '.') len++;
      const inst = INST[C.inst] || INST.pluck, oct = P.compOct, v = C.lvl * (pick && s === 0 ? 1.6 : VEL[cc] || 1) * hv();
      if (C.mode === 'arp' && !(pick && s === 0)) inst(I, tt, mtof(compMidi(I, chord + ARP[I.arpI++ % 6], oct)), Math.min(len, 3) * sd, v * 6, I.bus, 0);
      else {
        const ks = C.mode === 'root' ? ROOT5 : C.mode === 'one' ? ONE : TRIAD, dur = (pick && s === 0 ? 6 : Math.min(len, 3)) * sd;
        if (C.mode === 'one') inst(I, tt, mtof(compMidi(I, chord, oct)), dur, v * 6, I.bus, 0);
        else { for (let j = 0; j < ks.length; j++) CF[j] = mtof(compMidi(I, chord + ks[j], oct)); chordVoice(I, tt, ks.length, dur, v * 3.6, C.inst); }
      }
    }
    // the melody
    const LD = P.lead, notes = B.n;
    for (let i = 0; i < notes.length; i++) {
      const e = notes[i]; if (e[0] !== s || MUTE.lead) continue;
      const answer = e[5] && LD.answer, useAlt = again && LD.alt && !answer;
      const inst = INST[answer ? LD.answer : useAlt ? LD.alt : LD.inst] || INST.pluck;
      const oct = (LD.oct || 0) + (useAlt ? LD.alto || 0 : 0);
      const v = LD.lvl * (e[3] || 0.82) * hv() * (pick ? 1.1 : 1), len = e[2] * sd * 0.92;
      const m = degMidi(I.harm, e[1], I.leadBase - 12) + (e[4] || 0) + oct;
      inst(I, tt, mtof(m), len, v, I.bus, LD.fx);
      if (answer) continue;
      if (useAlt && LD.harm && e[2] >= 2) { // the counter line: the first instrument, a third under (or an octave away)
        const hm = degMidi(I.harm, e[1] + LD.harm, I.leadBase - 12) + (e[4] || 0) + (LD.oct || 0);
        (INST[LD.inst] || INST.pluck)(I, tt + 0.004, mtof(hm), len, v * 0.5, I.bus, 0);
      } else if (pick && e[2] >= 4) { // the pickup's accents: a third under, for a fuller fanfare
        inst(I, tt + 0.004, mtof(degMidi(I.harm, e[1] - 2, I.leadBase - 12) + oct), len, v * 0.55, I.bus, 0);
      }
      if (LD.dbl && !useAlt) (INST[LD.dbl] || INST.pluck)(I, tt + 0.003, mtof(m + 12), len, v * 0.4, I.bus, 0);
    }
    const ck = !pick && T.cluck && T.cluck[bi];
    if (ck && VEL[ck[s]]) DRUM.cluck(I, tt, VEL[ck[s]] * hv());
  }
  function snapPent(m, base) {
    const rel = (((m - base) % 12) + 12) % 12;
    if (PENT.has(rel)) return m;
    for (const d of [-1, 1, -2, 2]) if (PENT.has((((m + d - base) % 12) + 12) % 12)) return m + d;
    return m;
  }

  function scheduleInstance(I, until, nowT) {
    while (I.nt < until) {
      if (I.stopAt && I.nt >= I.stopAt) { destroyInstance(I); return; }
      if (I.nt >= nowT - 0.02) { try { stepInstance(I, I.idx, I.nt); } catch (e) { musicErr = String(e && e.message); } }
      I.idx++; I.nt += I.sd;
    }
  }
  function schedTick() {
    schedTimer = null;
    if (!ready) return;
    const t = now();
    for (const I of instances) if (!I.dead) scheduleInstance(I, t + LOOKAHEAD, t);
    instances = instances.filter((I) => !I.dead);
    if (instances.length && !offline) schedTimer = setTimeout(schedTick, TICK_MS);
  }
  // Offline contexts have no wall clock: drive the same scheduler with suspend() checkpoints
  // so only a lookahead's worth of notes exists at a time (like real-time playback).
  let offlineChain = false;
  function offlineCheckpoint(t, k = 1) {
    const q = 128 / ctx.sampleRate, end = ctx.length / ctx.sampleRate;
    const at = Math.ceil(t / q) * q + k * q;
    if (at >= end || k > 16) { offlineChain = false; return; }
    const onSuspend = () => {
      schedTick();
      if (instances.length) offlineCheckpoint(now() + 0.15); else offlineChain = false;
      setTimeout(() => ctx.resume(), 0);   // lets a rejected (duplicate) checkpoint retry first
    };
    try { ctx.suspend(at).then(onSuspend, () => offlineCheckpoint(t, k + 1)); }
    catch (e) { offlineCheckpoint(t, k + 1); }
  }
  function startScheduler() {
    if (offline) {
      schedTick();
      if (!offlineChain && instances.length) { offlineChain = true; offlineCheckpoint(now() + 0.15); }
      return;
    }
    if (!schedTimer) schedTimer = setTimeout(schedTick, 0);
  }
  function fadeOutInstance(I, sec) {
    const t = now();
    I.xf.gain.cancelScheduledValues(t);
    I.xf.gain.setValueAtTime(I.xf.gain.value, t);
    I.xf.gain.linearRampToValueAtTime(0, t + sec);
    I.stopAt = t + sec + 0.05;
  }
  function startMusic(spec) {
    const t = now() + 0.05;
    const I = createInstance(spec, t);
    if (curInst) fadeOutInstance(curInst, I.tune ? 0.3 : XFADE);
    curInst = I; instances.push(I);
    startScheduler();
  }
  // ---- the intro sting and a clean ending, in the playing world's key on its own lead instrument
  function stingNotes(I, t, kind) {
    const P = I.P, sd = I.sd, Ld = P.lead, inst = INST[(Ld && Ld.inst) || 'pluck'] || INST.pluck;
    const lvl = (Ld ? Ld.lvl : 0.25) * 1.1, fx = Ld ? Ld.fx : 0.1;
    const note = (deg, base) => { let m = degMidi(I.harm, deg, base); if (I.pent) m = snapPent(m, I.bassBase); return mtof(m); };
    const PB = P.bass || (P.A && P.A.bass), oct = I.tune ? Ld.oct || 0 : 0;
    const lead = (step, deg, len, vel) => inst(I, t + step * sd, note(deg, I.leadBase - 12 + oct), len * sd, lvl * vel, I.bus, fx);
    const bass = (step, len, vel) => (BASS[PB && PB.inst] || BASS.round)(I, t + step * sd, note(0, I.bassBase), len * sd, (PB ? PB.lvl : 0.3) * vel);
    if (kind === 'start') {        // a pickup: 5 - 1 - 3 - 5, the last one held over the root
      lead(0, -3, 2, 0.8); lead(2, 0, 2, 0.85); lead(4, 2, 2, 0.9); lead(6, 4, 6, 1); lead(6, 7, 6, 0.45);
      bass(6, 6, 1); DRUM.kick(I, t + 6 * sd, 1);
      if (P.drums && (P.drums.clap || P.drums.rim)) (P.drums.clap ? DRUM.clap : DRUM.rim)(I, t + 6 * sd, 0.8);
      return 8;
    }
    if (kind === 'win') {          // one tonic chord, struck together
      for (const d of [0, 2, 4]) lead(0, d, 8, 0.75); lead(0, 7, 8, 0.6);
      bass(0, 8, 1); DRUM.kick(I, t, 1);
      return 8;
    }
    if (I.tune) { // fail: the theme's three pecks, falling (mi - re - do) and slowing
      lead(0, 9, 3, 0.75); lead(3, 8, 4, 0.65); lead(7, 7, 10, 0.7); bass(7, 10, 0.8);
      return 16;
    }
    lead(0, 4, 2, 0.7); lead(2, 2, 2, 0.65); lead(4, 0, 8, 0.7); bass(4, 8, 0.8);   // fail: a gentle 5 - 3 - 1
    return 12;
  }
  function stingInstance(spec, t) {
    const I = createInstance(spec, t);
    I.xf.gain.cancelScheduledValues(t); I.xf.gain.setValueAtTime(1, t);
    return I;
  }
  // A level starts: the sting, then the loop from its first full section (its pad intro skipped).
  function musicIntro() {
    if (!ready || !musicOn || !unlockedOnce || !musicSpec) return;
    if (has(TUNES, musicSpec.tune)) { // a tune: start it again from its pickup fanfare, at full level
      const T0 = now() + 0.04, J = createInstance(musicSpec, T0);
      if (curInst) fadeOutInstance(curInst, 0.15);
      curInst = J; instances.push(J); startScheduler();
      return;
    }
    const t = now() + 0.05, I = stingInstance(musicSpec, t);
    const steps = stingNotes(I, t, 'start');
    I.nt = t + steps * I.sd; I.idx = 32;
    if (curInst) fadeOutInstance(curInst, 0.25);
    curInst = I; instances.push(I);
    startScheduler();
  }
  // A level ends: the loop stops on a cadence; the same music comes back on its own after a rest.
  function musicEnd(kind) {
    if (!ready || !curInst) return;
    const spec = musicSpec, t = now() + 0.03;
    const S = stingInstance(spec || {}, t);
    stingNotes(S, t, kind === 'fail' ? 'fail' : 'win');
    destroyInstance(S);                    // never scheduled; its nodes are released after the tail
    fadeOutInstance(curInst, 0.15); curInst = null;
    if (spec && musicOn) {
      const I = createInstance(spec, t + (kind === 'fail' ? 3 : 5));
      curInst = I; instances.push(I); startScheduler();
    }
  }

  function specKey(spec) {
    const p = resolveMood(spec.mood);
    if (has(TUNES, spec.tune)) return 'tune:' + spec.tune + '|' + tuneArr(TUNES[spec.tune], spec) + '|' + (spec.boss ? 'boss' : '') + '|' + (spec.lvl || 0);
    return p + '|' + String(spec.root || '').toUpperCase() + '|' + (spec.scale || '') + '|' + (spec.bpm || '');
  }

  // a hero beat pushes the ring ticks and creak down for a moment
  function heroDuck() {
    const t = now(), g = N.tick.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
    g.setTargetAtTime(HERO_DUCK, t, 0.01); g.setTargetAtTime(1, t + HERO_HOLD, 0.12);
  }

  let duckEnd = 0, duckAmt = 0;
  function duckMusic(amount, seconds) {
    if (!ready) return;
    const t = now(), a = clamp(+amount || 0, 0, 1), s = Math.max(0.05, +seconds || 0.5);
    if (t < duckEnd && a < duckAmt) return;   // a small dip never cuts short a bigger duck
    duckEnd = t + s; duckAmt = a;
    N.duck.gain.cancelScheduledValues(t);
    N.duck.gain.setValueAtTime(N.duck.gain.value, t);
    N.duck.gain.setTargetAtTime(1 - a, t, 0.04);
    N.duck.gain.setTargetAtTime(1, t + s, 0.35);
  }

  // ------------------------------------------------------------- public API
  function unlock() {
    if (!ensure()) return;
    if (!unlockedOnce) {
      unlockedOnce = true;
      if (!offline) {
        try { const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0); } catch (e) {}
      }
      refreshLoops();
      if (musicOn && musicSpec && !curInst) startMusic(musicSpec);
    }
    if (!offline && !paused && ctx.state !== 'running' && ctx.resume) { try { ctx.resume().catch(() => {}); } catch (e) {} }
  }
  function setSfx(on) {
    sfxOn = !!on;
    if (!ready) return;
    ramp(N.sfx.gain, sfxOn ? 1 : 0, 0.04);
    if (!sfxOn) for (const v of voices) stopVoice(v, 0.05);
    refreshLoops();
  }
  function setMusic(on) {
    musicOn = !!on;
    if (!ready) return;
    ramp(N.mBus.gain, musicOn ? dbToGain(MUSIC_BUS_DB) : 0, 0.15);
    if (!musicOn) { if (curInst) { fadeOutInstance(curInst, 0.5); curInst = null; } }
    else if (musicSpec && !curInst && unlockedOnce) startMusic(musicSpec);
  }
  function pauseAll() {
    if (paused) return;
    paused = true;
    if (!ready || offline) return;
    ramp(N.master.gain, 0, 0.015);
    setTimeout(() => { if (paused && ctx.state === 'running') { try { ctx.suspend().catch(() => {}); } catch (e) {} } }, 90);
  }
  function resumeAll() {
    if (!paused) return;
    paused = false;
    if (!ready || offline) return;
    const go = () => ramp(N.master.gain, 1, 0.08);
    if (unlockedOnce && ctx.state !== 'running') { try { ctx.resume().then(go, go); } catch (e) { go(); } }
    else go();
    if (instances.length) startScheduler();
  }
  function setRingTurn(speed) {
    st.ring = clamp(+speed || 0, 0, 1);
    if (ready && unlockedOnce) applyRing();
  }
  function setMaterial(mat) {
    const m = has(MAT, mat) ? mat : 'wood';
    if (m === st.material) return;
    st.material = m;
    if (ready && loops.ring) { killLoop(loops.ring, 0.12); loops.ring = null; applyRing(); }
  }
  function setFireLoop(on) { st.fire = !!on; if (ready && unlockedOnce) applyFire(); }
  function setWind(level) { st.wind = clamp(+level || 0, 0, 1); if (ready && unlockedOnce) applyWind(); }
  function setUnderwater(on) { st.underwater = !!on; if (ready && unlockedOnce) applyUnderwater(); }
  function music(spec) {
    if (!spec || typeof spec !== 'object') return;
    const key = specKey(spec);
    if (musicSpec && specKey(musicSpec) === key && curInst) return;
    musicSpec = { ...spec };
    if (!ready || !musicOn || !unlockedOnce) return;
    startMusic(musicSpec);
  }
  function stopMusic() {
    musicSpec = null;
    if (!ready) return;
    if (curInst) { fadeOutInstance(curInst, XFADE); curInst = null; }
  }
  function duck(amount, seconds) { duckMusic(amount, seconds); }

  const safe = (fn, fallback) => function () { try { const r = fn.apply(null, arguments); return r === undefined ? fallback : r; } catch (e) { return fallback; } };
  return {
    unlock: safe(unlock), warm: safe(() => { ensure(); }), // 2026-12-09 warm: the sound graph is built while the home page idles (the context waits, silent, for the first tap)
    setSfx: safe(setSfx), setMusic: safe(setMusic), pauseAll: safe(pauseAll), resumeAll: safe(resumeAll),
    play: safe(play, NOOP_HANDLE), setRingTurn: safe(setRingTurn), setMaterial: safe(setMaterial),
    setFireLoop: safe(setFireLoop), setWind: safe(setWind), setUnderwater: safe(setUnderwater),
    music: safe(music), stopMusic: safe(stopMusic), duck: safe(duck), musicIntro: safe(musicIntro), musicEnd: safe(musicEnd),
    // diagnostics (not part of the game contract)
    get ctx() { return ctx; },
    get ready() { return ready; },
    stats: safe(() => ({ voices: voices.filter((v) => !v.done && v.end > ctx.currentTime).length, musicInstances: instances.length, mood: curInst ? curInst.pname : null, musicErr, loops: Object.keys(loops).filter((k) => loops[k]) }), {}),
    sfxNames: SFX_NAMES, materials: MATERIALS, moods: MOODS, tunes: Object.keys(TUNES),
  };
}

export const audio = createAudioEngine();
export default audio;
