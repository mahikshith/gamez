// Teaching moments (0.8.18, the owner: "whenever a villain enters the game, we are showing information for a split second
// ... let the user turn the rings ... with a proper finger animation, for only one or two times ... Give a split second or
// 1 or 2 seconds for them to see what is going on ... if they skipped the level they might not have seen the villain").
// The guidelines are in docs/teaching.md. This file is pure (no canvas, no sim): the rules, the table of lessons and the
// clock arithmetic, so tools/test-teach.mjs can prove them. src/main.js plays the moment (lesson*).
//
// A SUBJECT is a villain, a hazard or a power move that used to raise a text tip (its old tip key), or 'lv:<id>' for a
// level's own opening caption. save.met[subject] counts the MEETINGS: one per level try in which it showed up, wherever
// that is (a skipped level cannot hide a lesson: the first meeting is simply somewhere else). save.metOk[subject] = 1 once
// the player answered a moment by doing the gesture himself.
//
// A MOMENT: the world's time eases to TEACH.scale in TEACH.easeIn s, holds up to TEACH.hold s, eases back in TEACH.easeOut
// s. The level clock (the fuse) does not burn while it lasts (sim.clockHold, the same for every player), for at most
// TEACH.clockCap s of sim time per moment, so a subject can give back at most meetings x clockCap s in a player's life.
// Player input stays live: the gesture done for real ends the moment at once ("understood").
export const TEACH = {
  meetings: 2, // moments on the first two meetings only
  scale: 0.2, // the world's speed while the moment holds
  easeIn: 0.15, hold: 1.5, holdShort: 0.6, easeOut: 0.25, snapOut: 0.12, // s (wall); snapOut: the answer ends it
  gap: 6, // s from the end of one moment to the start of the next
  tail: 5, // s of fuse left under which no moment starts
  clockCap: 1.5, // s of sim time per moment the fuse may stand still
  wait: 8, // s a wanted moment may wait (spacing, a busy screen, a finger on another ring) before it is dropped
  turnOk: 0.12, // rad: the player's own turn of the lesson ring that counts as the answer
  stuck: 3, // fails in a row on a level after which a demo already taught there may come back once, short (a reminder)
};
// ---- 2026-12-11 ONE DEMO PER LEVEL (mykee, 13:58: "the tutorial demo is happening multiple times ... if the user focuses on
// the tutorial and understands how the tutorial works, you don't have to reshoot again and again in that same level").
// save.taught['<subject>@<level id>'] = 1 once a demo has been done (the player did the gesture, or watched it through, or
// tapped it away) on that level: it never plays there again, on a retry, a restart or later in the same try, and such a try
// is no new meeting (the subject's second meeting stays for the next level it shows up in). A player stuck there (TEACH.stuck
// fails in a row) may get it once more, short (2: the reminder given). The same record holds main.js's own coaches (level
// 1's ring hand 'coach', the power chick's badge 'stk', Papa Rooster's bubble 'rooster').
export const lvKey = (subject, level) => subject + '@' + level;
export function taughtHere(save, subject, level) { return level == null ? 0 : (save && save.taught && save.taught[lvKey(subject, level)]) | 0; }
export function markTaught(save, subject, level, n = 1) {
  if (level == null || !save) return;
  save.taught = save.taught && typeof save.taught === 'object' ? save.taught : {};
  const k = lvKey(subject, level);
  save.taught[k] = Math.max(save.taught[k] | 0, n);
}
// may a demo already done on this level come back? Only once, for a player stuck there (fails in a row), with help on
export const remindOk = (save, subject, level, fails, adapt = true) => adapt !== false && taughtHere(save, subject, level) === 1 && (fails | 0) >= TEACH.stuck;

// The gesture vocabulary (docs/teaching.md):
//   away  the finger drags the ring under the subject so the gap near it moves AWAY (no gap lines up for it)
//   open  the finger takes the nearest gap of that ring and drags it TO the subject (a way through, a drop)
//   spin  the finger turns the ring the subject sits on or rides (steer it, wind it, shake it off, against his crank)
//   shake the finger swings the ring under the subject to and fro (0.8.19: a frozen egg's ice cracks, then bursts)
//   tap   the finger taps a thing (the fire a vine fears)
//   look  no gesture: the spotlight and slow motion alone, with at most three words under it
//   none  no moment at all: the creature's own pop-up in the world already says it (a reaction, not a threat)
// ring: which ring the gesture is on. floor = the ring just outside the subject (its channel's floor), own = the ring
// nearest its radius (the one it sits on), outer = the outermost ring, ev = the event's own ring (floor when it has none).
// Each row: [gesture, ring, words]. Keys are the old tip keys (G.predToast / once(key, ...)).
const L = (g, ring = 'floor', w = '') => ({ g, ring, w });
export const LESSONS = {
  // predators (main.js predEvent, handleEvents)
  snake: L('away'), // A snake! Turn the rings so no gap lines up for it.
  vineClose: L('tap', 'ev'), // Thorn vines seal a gap ... Fire burns them back. (the finger taps the fire)
  laserFoe: L('look', 'own', 'Laser stuns them'),
  gust: L('look', 'own', 'Wind pushes eggs'),
  clash: L('none'), venomHole: L('look', 'own', 'Holes work too'), barrier: L('look', 'own', 'Venom melts walls'),
  eagle: L('away', 'outer'), eagleGrab: L('none'), eagleFeather: L('none'), bossThrow: L('look', 'own', 'Not all help'),
  // the salamander and the crawlers (main.js salEvent)
  salIn: L('spin'), salFire: L('look', 'own', 'Red-hot wall'), salCool: L('none'), salLava: L('none'),
  salRival: L('none'), salCoil: L('spin'), salFrostBite: L('shake'), salFrost: L('look', 'own', 'Ice: eggs slide'),
  salFace: L('none'), thornIn: L('look', 'own', 'Stone flips him'), spikeIn: L('look', 'own', 'Drops thorns'),
  salLash: L('away', 'ev'), // 0.8.19 Tongue Lash (it replaced the ember spit): x, y where his line crosses the ring between (ev.ring),
  // else the egg's own floor: turn the egg out of his line (main.js lashLessonEv)
  salFireUp: L('tap', 'own'), // 0.8.18 fire-up (white-hot): the finger taps the water that cools him (src/lesson.js tapTarget)
  thornHip: L('away'), thornDuel: L('look', 'own', 'Pick a winner'), chamIn: L('look', 'own', 'Feed black flame'),
  geckoIn: L('look', 'own', 'Icy feet'), geckoLick: L('shake'), // 0.8.19: the frozen egg: shake the ring under it (the ice cracks, then bursts)
  // frog (render/frog.js)
  frog: L('look', 'own', 'Plugs gaps'), frogPlug: L('none'), frogLick: L('look', 'own', 'Orb in danger'), frogScare: L('none'), frogBounce: L('none'),
  frogSnatch: L('away', 'ev'), // 0.8.18: it locks on an egg: the finger turns the ring that puts a wall into its tongue's line (ev.ring)
  // sea (render/sea.js)
  octIn: L('look', 'own', 'Carries eggs off'), octInk: L('look', 'own', 'Wait it out'), octGrab: L('none'),
  fishScatter: L('none'), fishIn: L('look', 'own', 'Fish push eggs'),
  // bayou (render/bayou.js)
  gator: L('away'), gdizzy: L('open', 'own'), turtle: L('open', 'own'), mosq: L('look', 'own', 'Fire scatters them'),
  // thieves (render/thieves.js)
  thiefRat: L('open'), thiefWeasel: L('away'), thiefKing: L('spin'), thiefGap: L('none'), thiefTrapped: L('look', 'own', 'Now hit it'),
  thiefStash: L('look', 'own', 'Bonk it back'), ratSquabble: L('look', 'own', 'Move eggs now'),
  // Bandit the raccoon (render/banditplay.js via main.js banditLesson: his ring, against his crank)
  kits: L('spin', 'kits'), // 0.8.18 mama raccoon's kits: turn the ring they carry the egg on (they tumble)
  bandit: L('spin', 'bandit'), banditSack: L('spin', 'bandit'), banditCatch: L('look', 'own', 'Caught, not broken'), banditWhistle: L('look', 'own', 'Weasel coming'),
  // reef (render/reef.js)
  hermit: L('open'), puffer: L('look', 'own', 'Thorn pops it'), jelly: L('look', 'own', 'Stings crack eggs'), kcStuck: L('look', 'own', 'Hit the claw'),
  kcBub: L('look', 'own', 'Dodge or ride'), kcWhirl: L('spin', 'ev'), kcBar: L('spin', 'ev'), kcSiltTip: L('none'),
  // the clockwork cast and the owl (render/clockwork.js, render/owl.js)
  cwSpider: L('look', 'own', 'Slip past'), cwBeetle: L('spin'), cwJack: L('look', 'own', 'It bounces eggs'),
  owlSwoop: L('away', 'outer'), owlWind: L('look', 'own', 'Arrow rings spin'), owlGears: L('spin'),
  // boss moves (render/bossmoves.js)
  mvCage: L('spin'), mvMagma: L('look', 'own', 'Hot ring'), mvWhip: L('spin', 'ev'), mvDive: L('away', 'outer'),
  mvGust: L('look', 'own', 'Wind pushes eggs'), mvPop: L('look', 'own', 'Roll into him'), mvShards: L('away'),
  // 0.8.17 creatures that never had a tip (their first telegraph is the meeting)
  pip: L('away'), // Pip the penguin slides: turn the gap away from his slide
  coco: L('spin', 'own'), // Coco the monkey rides a ring: turn that ring against him (a hard flick throws him off)
  urchin: L('open'), // Spike the urchin puffs at an egg: open the gap behind the egg
  // 0.8.18 words818: texts that used to pop up in play
  portal: L('look', 'own', 'Purple to orange'), // the portal tip: on the purple swirl
  chick: L('tap', 'own'), // a hatched chick: "tap it to use its power" (the finger taps the chick)
  // 0.8.18 the moving thorn (sim/creeper.js creeperNear): turn its ring so it is carried off the egg
  // (the way that does it is the event's away; lesson.js). The rule of each form is in its look, not in words.
  creep_thorn: L('spin', 'ev'),
  // 0.8.23 Guard the Nest (sim/guard.js): wave 1's slow sneak is the lesson. The finger turns the tower's ring to bring the
  // Twister chick round to the raider (lesson.js path: from the chick to the raider's head); doing it ends the moment.
  guard: L('spin', 'ev'),
  // a level's opening caption: the finger brings a gap to the egg it is about (main.js lessonLevel)
  lv: L('open'),
};
// ---- 0.8.18 words818: power pickups ('pw:<orb id>') are moments of their own: no finger, the power's effect shown on the
// egg that took it with its icon and name (one or two words) for about a second; the first two pickups of each power only.
// From the third: just the icon popping at the egg (powerPlan says which).
export const POWER = { hold: 1.0, holdShort: 0.6 };
const PW = { g: 'power', ring: 'own', w: '' };
export const lessonOf = (subject) => LESSONS[subject] || (String(subject).startsWith('lv:') ? LESSONS.lv : String(subject).startsWith('pw:') ? PW : null);
// a power pickup: 'moment' (meet it and play the moment: want() said yes), 'pop' (meet it, just the icon: it is a third
// pickup, or the first with Adaptive help off already seen), 'wait' (a first or second pickup that could not have its
// moment now: spacing, another moment on, the last 5 s: just the icon, and the meeting is not used up)
export function powerPlan(save, run, subject, ctx) {
  const p = want(save, run, subject, ctx);
  if (p) return { kind: 'moment', plan: { ...p, hold: Math.min(p.hold, p.hold === TEACH.hold ? POWER.hold : POWER.holdShort) } };
  const met = (save && save.met && save.met[subject]) | 0;
  if (taughtHere(save, subject, ctx.level ?? null)) return { kind: 'pop' }; // (shown on this level already: just the icon)
  return { kind: met >= (ctx.adapt !== false ? TEACH.meetings : 1) || run.n[subject] ? 'pop' : 'wait' };
}

// ---- meetings
const metOf = (save, s) => ((save && save.met && save.met[s]) | 0);
export function newRun() { return { seen: {}, n: {}, lastEnd: -1e9, active: null, moments: 0 }; }
// the subject showed up in this level try: count the meeting once per try; returns this meeting's number (1, 2, ...)
export function meet(save, run, subject, level = null) {
  if (run.n[subject]) return run.n[subject];
  save.met = save.met && typeof save.met === 'object' ? save.met : {};
  if (taughtHere(save, subject, level)) return (run.n[subject] = Math.max(1, metOf(save, subject))); // (taught on this level already: no new meeting)
  const n = Math.min(99, metOf(save, subject) + 1);
  save.met[subject] = n;
  run.n[subject] = n;
  return n;
}

// Is this appearance a teaching moment? ctx:
//   now (s, wall), timeLeft (s of fuse left, null without a fuse), held (index of the ring under a finger, or null),
//   ring (the lesson's ring index, or null), adapt (Settings "Adaptive help", on unless false), calm (save.calm), busy
//   (a card, the fuse intro, a modal: wait), replayWon (the level was won before), level (the level's id: one demo per
//   level, see taughtHere), fails (fails in a row on it: a stuck player's one reminder)
// Returns null or the plan { subject, n, hold, calm, lean, dim, level, remind }.
export function want(save, run, subject, ctx) {
  const spec = lessonOf(subject);
  if (!spec || spec.g === 'none') return null;
  const n = run.n[subject] || metOf(save, subject) + 1; // the meeting this is (counted by meet, or about to be)
  const adapt = ctx.adapt !== false, level = ctx.level ?? null;
  const remind = taughtHere(save, subject, level) > 0; // done on this level already: never again here ...
  if (remind && !remindOk(save, subject, level, ctx.fails, adapt)) return null; // ... but once, short, for a player stuck on it
  if (!remind && n > (adapt ? TEACH.meetings : 1)) return null; // the first two meetings only (adaptive help off: the first)
  if (!remind && ctx.replayWon && n > TEACH.meetings) return null;
  if (run.taught && run.taught[subject]) return null; // one moment per subject per try
  if (run.active || ctx.busy) return null; // one at a time
  if (ctx.now - run.lastEnd < TEACH.gap) return null; // never two within 6 s
  if (ctx.timeLeft != null && ctx.timeLeft < TEACH.tail) return null; // never in the last 5 s
  if (ctx.held != null && ctx.held !== ctx.ring) return null; // never while a finger turns another ring
  const ok = save && save.metOk && save.metOk[subject];
  const hold = !adapt || remind || (n > 1 && ok) ? TEACH.holdShort : TEACH.hold; // answered once already (or a reminder): short
  const calm = !!ctx.calm;
  return { subject, n, hold, calm, lean: !calm, dim: calm ? 'soft' : 'spot', g: spec.g, words: spec.w, level, remind };
}

// ---- the moment's clock (wall seconds since it began; `out` = when it started easing back, null while it holds)
const ss = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
export function begin(run, plan, now, save0 = null) {
  const m = { ...plan, t0: now, age: 0, out: null, outLen: TEACH.easeOut, simIn: 0, done: false, ok: false };
  run.active = m;
  run.taught = run.taught || {};
  run.taught[plan.subject] = 1;
  run.moments++;
  if (plan.remind && save0) markTaught(save0, plan.subject, plan.level, 2); // (a reminder is used up as it starts)
  return m;
}
// 0.8.19 (the owner: "show the ghost finger in the level until the user clicks on it ... until the user clicks, we don't
// move on"): a moment whose answer is a turn of a ring STAYS (m.stay): the slow motion and the held clock run exactly as
// before (in, hold, back), but the finger and the dimming stay up until the player turns that ring. No timeout ends it.
export function length(m) { return m.out != null ? m.out + m.outLen : m.stay ? Infinity : TEACH.easeIn + m.hold + TEACH.easeOut; }
// the world's time scale at the moment's age: 1 -> scale in easeIn, hold, back to 1 from wherever it was when it let go
const inScale = (age) => (age < TEACH.easeIn ? 1 + (TEACH.scale - 1) * ss(age / TEACH.easeIn) : TEACH.scale);
export function scaleAt(m, age = m.age) {
  if (age < 0) return 1;
  const nat = TEACH.easeIn + m.hold; // where the slow motion lets go on its own
  if (m.stay && (m.out == null || m.out >= nat)) return age < nat ? inScale(age) : age >= nat + TEACH.easeOut ? 1 : TEACH.scale + (1 - TEACH.scale) * ss((age - nat) / TEACH.easeOut);
  const outAt = m.out != null ? m.out : TEACH.easeIn + m.hold, outLen = m.out != null ? m.outLen : TEACH.easeOut;
  if (age < outAt) return inScale(age);
  const s0 = inScale(outAt);
  return age >= outAt + outLen ? 1 : s0 + (1 - s0) * ss((age - outAt) / outLen);
}
// 0..1 how much of the moment shows (dim, spotlight, finger): in with the slow-down, out with the speed-up
export function showAt(m, age = m.age) {
  if (m.stay && m.out == null) return ss(age / TEACH.easeIn);
  const outAt = m.out != null ? m.out : TEACH.easeIn + m.hold, outLen = m.out != null ? m.outLen : TEACH.easeOut;
  return ss(age / TEACH.easeIn) * (1 - ss((age - outAt) / outLen));
}
// advance by dt of wall time; returns true when the moment is over
export function tick(m, dt) { m.age += dt; return (m.done = m.age >= length(m)); }
// the player answered (ok) or tapped it away: ease back now, quicker when answered
export function finish(m, ok) {
  if (m.out != null) return;
  m.ok = !!ok;
  m.out = m.age;
  m.outLen = ok ? TEACH.snapOut : TEACH.easeOut;
}
// (2026-12-11: m.seen = the player tapped it away; a moment the level's end cut before its hold ran is not done)
export function watched(m) { return !!(m.ok || m.seen || (m.out != null ? m.out : m.age) >= TEACH.easeIn + Math.min(m.hold, TEACH.holdShort)); }
export function end(save, run, m, now) {
  if (m.ok) { save.metOk = save.metOk && typeof save.metOk === 'object' ? save.metOk : {}; save.metOk[m.subject] = 1; }
  if (watched(m)) markTaught(save, m.subject, m.level ?? null, m.remind ? 2 : 1); // done on this level: not again here
  run.active = null;
  run.lastEnd = now;
}
// the fuse stands still for the whole moment, up to clockCap s of sim time (main.js adds each sim step to m.simIn)
export function holdsClock(m) { return !!m && !m.done && m.simIn < TEACH.clockCap - 1e-9; }
