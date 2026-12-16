// The Herald: the local notes that bring a player back (0.8.15; 0.8.17 rebuilt, mykee: "Notifications are the only way
// for the user to come back when they forgot about the game. We should have a different set of notifications for
// different sets of users ... a proper notification dynamic engine"). The phone shows them by itself; nothing is sent to
// or from any server. Pure: every input comes in `ctx`, so the tests and tools/sim-players.mjs run it as the game does.
//
//   CATALOGUE  every note there is: who it is for, what must be TRUE when it fires, its words (3 to 5 variants in three
//              tones), the picture an Android note shows, where a tap lands
//   pick()     which variant: a small bandit learns which tone and which words this player taps
//   segment()  who is playing, from what the engines already know (Brain model, Oracle `back`)
//   plan()     on leaving: a series of up to six notes, each at this player's hour, each about something real then
//   opened()   on coming back: what fired, what was tapped; the series is cancelled (the game cancels it on the phone)
//   askNow()   whether the "Want a reminder?" card may show at this happy moment
//
// Rules (research: Google Play's own data, more notifications a day means more players switching them off; send only
// for real events; ask after the player has felt the value, and say what he gets):
//   - a note only about something that is really waiting at the moment it fires (each entry's `when`)
//   - 2026-12-08 (mykee: "at least send 2 to 3 notifications per day ... at the breakfast time, or before the breakfast,
//     or at lunchtime, or in the evening ... record the time and send notifications at that particular time"): the day
//     has three moments (HERALD.parts: breakfast, lunch, evening). Each lands about ten minutes before the free window
//     this player really plays in at that part of the day (Pulse windows, weekday and weekend apart), else at the
//     part's usual time; never 21:00 to 07:30, never inside his sleep gap (an hour he has not played in for 14 days).
//   - how many a day follows his own taps over his last six notes (HERALD.perDay: three for a player who taps, two for
//     most, one for a player who never taps), for the day he leaves and the two after; then one a day on a few days,
//     then the long tail (8, 15, 30 days). A part of the day he never taps (five sent, none opened, while another part
//     gets taps) is dropped for him. Coming back cancels what is left; the next series starts when he leaves again.
//   - personal (2026-12-08, mykee: "look into the coins that they have, level progress ... exclusive deal for you ... You
//     can unlock the skin right now, today"): his own Today's Deal, a look his coins already buy, the look a few wins
//     away, the weekend sale, the Christmas looks, his next level, co-op when he has not tried it. Only in-game coins:
//     never a real-money price or a pack (Apple 4.5.4, Google Play's notification rules)
//   - every note shows a picture card drawn from the game's own art (tools/note-cards.cjs, res/drawable-nodpi/note_*.jpg)
//   - never for a child profile; a switch in Settings turns them off
import { slot } from './hub.js';
import { dayOf, weekend } from './pulse.js';
import { welcomeCoins } from '../director.js';

export const HERALD = {
  quietFrom: 21, quietTo: 7.5, hour: 18, minAheadH: 3, // 2026-12-08: from 7:30 (breakfast), the first note three hours after he leaves at the soonest
  // 2026-12-08 the day's three moments: clock minutes; def when nothing is known of him yet; base: the order for a new player
  parts: [
    { k: 'morning', from: 7 * 60 + 30, to: 9 * 60 + 50, def: 8 * 60 + 10, base: 1 },
    { k: 'lunch', from: 11 * 60 + 30, to: 14 * 60, def: 12 * 60 + 30, base: 2 },
    { k: 'evening', from: 16 * 60 + 30, to: 20 * 60 + 50, def: 19 * 60 + 10, base: 3 },
  ],
  perDay: { fresh: 2, daily: 3, other: 2, weekly: 1 }, // notes a day on the rich days, by his cadence
  rich: 3, // the day he leaves and the two after
  then: { fresh: [3, 4, 6], daily: [3, 4, 6], other: [4, 6], weekly: [5] }, // then one a day on these days
  tail: [8, 15, 30], // and the long tail, one each
  slots: 16, // the phone keeps sixteen appointments (Reminders.java SLOTS)
  partDrop: 5, // sent in a part of the day, none tapped, while another part gets taps: that part is dropped for him
  lead: 10, // minutes: a note lands this long before his free window opens (2026-12-05)
  series: [1, 2, 4, 8, 15, 30], // days after leaving
  week: 3, // notes in any seven days, at most (a player with too few notes to judge yet; see cadence)
  // 2026-12-05 (mykee: "how many times"): how many notes a player gets follows his own taps over his last six notes.
  // Each cadence: the series (days after leaving), `week` (the cap in any seven days, as above) and `gap` (days between
  // two notes at least). Fewer than three notes so far: `fresh`, the series as before.
  rateOf: 6, rateFrom: 3,
  cadence: {
    fresh: { series: [1, 2, 4, 8, 15, 30], week: 3, gap: 1 },
    daily: { series: [1, 2, 3, 5, 8, 15], week: 4, gap: 1 }, // 40% or more tapped: up to one a day, four a week
    other: { series: [1, 3, 5, 9, 15, 30], week: 3, gap: 2 }, // 10% to 40%: every other day
    weekly: { series: [1, 8, 15, 30], week: 1, gap: 7 }, // under 10%: weekly
  },
  sent: 24, // notes remembered
  askFrom: 5, // the first "Want a reminder?" card: from the first boss win
  askEvery: 3, // later cards: one per three days of play at most
  askLv: 5, // 2026-12-15 (mykee: after "Not now" "keep reminding again, like after five levels or so"): or five levels on
  backFrom: 3, // the welcome-back gift exists once level 3 is won
  giveUp: 6, // = series.length: six unanswered and the phone stays quiet until he comes back
};
const MIN = 60000, HOUR = 3600000, DAY = 24 * HOUR, num = (v) => Math.max(0, Number(v) || 0), str = (v, n = 12) => String(v || '').slice(0, n);

const SAFE = new WeakSet();
const PART_KEYS = ['morning', 'lunch', 'evening'];
const pairs = (o, keep) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k, a]) => keep(k) && Array.isArray(a)).slice(0, 120).map(([k, a]) => { const n = Math.min(1e4, num(a[1])); return [k, [Math.min(n, num(a[0])), n]]; }));
export function herState(save) {
  const cur = slot(save, 'her');
  if (cur && SAFE.has(cur)) return cur;
  const h = cur && typeof cur === 'object' ? cur : {};
  const at = (m) => m && num(m.at);
  const s = {
    ok: h.ok === 1 ? 1 : h.ok === -1 ? -1 : 0, // 1 allowed, -1 "not now" or refused on the phone, 0 never asked
    asked: num(h.asked), off: !!h.off, // off: the player's own switch in Settings
    asks: Math.floor(num(h.asks)), askT: num(h.askT), askSess: num(h.askSess), askLv: Math.floor(num(h.askLv)), // the ask card: how often, when last, in which session
    plan: h.plan && typeof h.plan === 'object' && at(h.plan) ? { at: num(h.plan.at), id: str(h.plan.id), v: str(h.plan.v, 4), p: str(h.plan.p, 8), k: str(h.plan.k, 30), more: (Array.isArray(h.plan.more) ? h.plan.more : []).filter(at).slice(0, HERALD.slots - 1).map((m) => ({ at: num(m.at), id: str(m.id), v: str(m.v, 4), p: str(m.p, 8), k: str(m.k, 30) })) } : null, // v: the variant of its words, p: the part of the day
    sent: Array.isArray(h.sent) ? h.sent.filter((q) => q && num(q.t)).slice(-HERALD.sent).map((q) => ({ t: num(q.t), id: str(q.id), v: str(q.v, 4), p: str(q.p, 8), open: q.open ? 1 : 0 })) : [],
    part: pairs(h.part, (k) => PART_KEYS.includes(k)), // [taps, sends] per part of the day
    ban: { t: pairs(h.ban && h.ban.t, (k) => TONES.includes(k)), v: pairs(h.ban && h.ban.v, (k) => /^[a-z0-9]{1,12}\.[a-z0-9]{1,4}$/.test(k)) }, // the bandit: [taps, sends] per tone and per entry.variant
    ignored: Math.floor(num(h.ignored)), n: Math.floor(num(h.n)), opened: Math.floor(num(h.opened)),
    seg: str(h.seg, 40), test: num(h.test),
  };
  save.eng.her = s; SAFE.add(s);
  return s;
}

// ---- who is playing. m: the Brain's model (brain.js model: stage, mood, spender, video); o: { back: the Oracle's
// chance he comes back tomorrow, 0..1 }
export function segment(m = {}, o = {}) {
  const life = ['new', 'learning', 'regular', 'veteran'].includes(m.stage) ? m.stage : 'new';
  const play = m.mood === 'stuck' ? 'stuck' : m.mood === 'cruising' || m.mood === 'flow' ? 'cruising' : 'steady';
  const money = m.spender === 'payer' ? 'payer' : m.video === 'fan' ? 'fan' : m.video === 'shy' || m.video === 'none' ? 'shy' : 'neither';
  const back = o.back == null || !Number.isFinite(o.back) ? 'unknown' : o.back >= 0.55 ? 'likely' : 'unlikely';
  const taste = m.taste === 'looks' ? 'collector' : ''; // 2026-12-05: he collects eggs and outfits (Brain taste 'looks'): the chest's skin speaks to him
  return { life, play, money, back, taste, key: `${life}/${play}/${money}/${back}${taste ? '/' + taste : ''}` };
}
// each segment's own order: points added to an entry's priority
export const LEAN = {
  stuck: { helper: 30, world: -15, boss: -15, flame: -25 },
  cruising: { world: 15, boss: 15, chest1: 10, flame: 10 },
  new: { newbie: 25, spin: 5 },
  veteran: { world: 5, fresh: 10 },
  fan: { videos: 25, spin: 10 }, // the strategy (2026-12-05): video fans get the spin
  collector: { chest1: 25 }, // collectors get the chest (its words name the egg skin inside when there is one)
  payer: { charge: 25 },
};
// 2026-12-08 each part of the day its own kind of note: breakfast the chest, the spin and today's deal; lunch a quick
// level; the evening co-op, the looks and Christmas
export const PART_LEAN = {
  morning: { daily: 50, ally: 24, spin: 25, deal: 22, sale: 15, charge: 15, videos: 10 },
  lunch: { next: 30, flame: 25, boss: 15, spin1: 15, helper: 15, near: 15, newbie: 10 },
  evening: { coop: 35, xmas: 22, afford: 22, deal: 12, world: 15, chest1: 15, quest: 10, sale: 10 },
};

// ---- the catalogue. ctx (what is true when the player leaves; main.js waitingCtx, sim-players waiting):
//   spins (banked), spinLeft (wins to the next), chestDay (the day the daily chest was last opened), dailyOn,
//   videosOn (free-coin videos exist for him), videoDay (the day he last took one), premium, charges, chargeMax, premDay,
//   starsToWorld, nextWorld (name), starsToChest, chestSkin, nextBoss (level id), quest (name), flame (wins in a row),
//   stuck (level id lost 3+ times in a row), stuckBoost (name of a booster really in the bag), unlocked, allDone,
//   newContent, giftOk (the welcome-back gift exists: level 3 won)
// when(ctx, at, now): is it TRUE at `at`? text(ctx, at, now): [title, line]. kind: the Conductor's kind (gift, rescue,
// progress, video). land: where a tap opens the game (main.js remLand). cool: hours before the same note again.
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const away = (at, now) => Math.floor((at - now) / DAY + 0.34); // whole days away when the note shows (the first note comes 16 to 40 hours after leaving)
// 2026-12-05 (mykee: "cool, cheesy notifications that the user might want to click on"): every note has 3 to 5 variants
// in three tones, and the game learns which ones this player taps (pick, below). real: the plain thing ("Your Lucky Spin
// is ready"); cheeky: the cast talking, always about the thing that is really waiting; progress: how near it is.
// A variant: { k, tone, t(c, at, now) -> [title, line], pic (the villain or chick an Android note shows; PICS), ok(c, g)
// (only when this is true too: the snake's line only when the boss really is the snake) }. Never a price, offer or shop.
export const TONES = ['real', 'cheeky', 'progress'];
// 2026-12-08 the picture cards (tools/note-cards.cjs draws them into android res/drawable-nodpi/note_<key>.jpg): scenes, not a
// lone creature. A variant names its own card, or takes its entry's (e.pic). In the Christmas season the morning cards
// come in snow (XMAS_PICS + '_x').
export const BOSSES = ['snake', 'raccoon', 'weasel', 'frog', 'monkey', 'octopus', 'penguin', 'salamander', 'gator', 'crab', 'eagle'];
export const LOOKS = ['santa', 'snowy', 'elf', 'reindeer', 'cocoa', 'farmer', 'lumberjack', 'skier', 'miner', 'firefighter', 'raincoat', 'pirate', 'diver', 'fisher', 'scientist', 'royal', 'golden'];
export const XMAS_PICS = ['chest', 'gift', 'coins', 'level', 'spin'];
export const PICS = ['hen', 'chick', 'chest', 'spin', 'coins', 'gift', 'level', 'flame', 'coop', 'xmas', 'fresh', 'map', 'eggs', ...BOSSES.map((k) => 'boss_' + k), ...LOOKS.map((k) => 'look_' + k), ...XMAS_PICS.map((k) => k + '_x')];
export const xmasDay = (t) => { const d = new Date(t), m = d.getMonth(), n = d.getDate(); return m === 11 || (m === 0 && n <= 6); }; // 1 December to 6 January
const lookPic = (key) => { const K = String(key || ''), k = K.replace(/^hen:/, ''); return LOOKS.includes(k) ? 'look_' + k : /^(boost|chick):/.test(K) ? 'chick' : 'eggs'; }; // an outfit's own card; an egg skin, a kit or a set: the eggs on show
const V = (k, tone, t, pic = null, ok = null) => ({ k, tone, t: typeof t === 'function' ? t : () => t, pic, ok });
const foe = (c, k) => c.nextFoe === k; // the villain of the level he plays next (main.js waitingCtx)
const BOSSLINE = { // the boss of the next level talking (bossKind: levels.js boss)
  snake: ['The snake is sitting on your nest', 'Says it is "just warming it up".'],
  raccoon: ['Bandit is in the coop', 'He says he is only counting the eggs. With a sack.'],
  weasel: ['The weasels are counting your eggs', 'Out loud.'],
};
const coins = (n) => Math.max(0, Math.floor(num(n))).toLocaleString('en-US');
const FOE = { snake: 'snake', raccoon: 'raccoon', weasel: 'weasel', frog: 'frog', monkey: 'monkey' }; // the next level's villain, named (BOSSES has their cards)
const dealAt = (c, at) => { const D = c.deals && c.deals[dayOf(at)]; return D && D.key && num(D.price) > 0 && num(D.was) > num(D.price) ? D : {}; }; // his own Today's Deal of that day (economy.js dailyDeal)
const saleAt = (c, at) => { const S = c.sales && c.sales[dayOf(at)]; return S && S.name ? S : {}; }; // the shop's sale of that day (sales.js), with its items named
const afford = (c) => { const L = (Array.isArray(c.looks) ? c.looks : []).filter((q) => q && q.key && num(q.price) > 0 && num(q.price) <= num(c.coins)); const hens = L.filter((q) => q.key.startsWith('hen:')), B = hens.length ? hens : L; return B.length ? B[B.length - 1] : {}; }; // the dearest outfit his coins buy (else the dearest egg)
const near = (c) => { const q = (Array.isArray(c.looks) ? c.looks : []).find((x) => x && x.key && num(x.price) > num(c.coins)); if (!q) return {}; const short = num(q.price) - num(c.coins), per = Math.max(10, num(c.perWin) || 40), wins = Math.ceil(short / per); return wins <= 3 ? { ...q, short, wins } : {}; }; // the next look, three wins away at most
const heShe = (q) => (String(q.key || '').startsWith('hen:') ? 'She' : 'It');
const bossPic = (c) => (BOSSES.includes(c.bossKind) ? 'boss_' + c.bossKind : 'level'); // the boss himself when there is a card of him
const backNote = (id, from, to, vars) => ({ id, kind: 'gift', pri: 100, cool: 24 * 40, land: 'home', back: from, pic: 'gift',
  when: (c, at, now) => !!c.giftOk && away(at, now) >= from && away(at, now) < to, vars });
const POUCH_NOTE = 6; // hours: how close to its end a free booster has to be for the note
const pouchSoon = (c, at) => (Array.isArray(c.pouch) ? c.pouch : []).find((p) => p && p.name && num(p.exp) > at && num(p.exp) - at <= POUCH_NOTE * HOUR) || null;
const inHours = (ms) => { const h = Math.max(1, Math.round(ms / HOUR)); return h === 1 ? '1 hour' : `${h} hours`; };
export const CATALOGUE = [
  // a refill is ready
  { id: 'spin', kind: 'gift', pri: 90, cool: 20, land: 'spin', pic: 'spin', when: (c) => num(c.spins) > 0, vars: [
    V('r1', 'real', ['Your Lucky Spin is ready', 'The hen is holding the lever for you.']),
    V('r2', 'real', ['Your first Lucky Spin is ready', 'Pull the lever. See what falls out.'], null, (c, g) => g.life === 'new'),
    V('c1', 'cheeky', ['Your Lucky Spin is humming', 'The frog keeps poking the lever.']),
    V('p1', 'progress', (c) => (num(c.spins) > 1 ? [`${plural(num(c.spins), 'Lucky Spin')} are waiting`, 'You won them. Pull the lever.'] : ['You won a Lucky Spin', 'It is still waiting for you to pull it.'])),
  ] },
  { id: 'daily', kind: 'gift', pri: 60, cool: 20, land: 'daily', pic: 'chest', when: (c, at) => c.dailyOn !== false && c.chestDay !== dayOf(at), vars: [
    V('r1', 'real', ['A fresh chest landed in the coop', 'The hen sat on it all night. Still warm.']),
    V('c1', 'cheeky', ['The daily chest is wobbling', 'Something inside wants out. The hen pretends not to look.']),
    V('p1', 'progress', ['Today\'s chest is ready', 'A new day, a new chest. One tap opens it.']),
  ] },
  { id: 'videos', kind: 'video', pri: 50, cool: 68, land: 'coins', pic: 'chick', who: (g) => g.money === 'fan', when: (c, at) => !!c.videosOn && !!c.videoDay && c.videoDay !== dayOf(at), vars: [
    V('r1', 'real', ['The bonus videos are back', 'A new day, a full set. Watch when you like.'], 'coins'),
    V('c1', 'cheeky', ['The chicks set up the screen again', 'A full set of bonus videos. Snacks not included.'], 'chick'),
    V('p1', 'progress', ['A new day of bonus videos', 'Today\'s set is full again.'], 'chick'),
  ] },
  { id: 'charge', kind: 'gift', pri: 65, cool: 44, land: 'charge', pic: 'chick', who: (g) => g.money === 'payer', when: (c, at) => !!c.premium && num(c.charges) < num(c.chargeMax) && c.premDay !== dayOf(at), vars: [
    V('r1', 'real', ['Your Chick Charge of the day is here', 'The chicks are doing their warm-ups.'], 'chick'),
    V('c1', 'cheeky', ['The chick is bored', 'It practised its big move 46 times. It wants a real egg to save.'], 'chick'),
    V('p1', 'progress', ['Your chicks are charged again', 'Today\'s charge is ready for the next level.'], 'chick'),
  ] },
  // progress within reach
  { id: 'spin1', kind: 'progress', pri: 74, cool: 44, land: 'level', pic: 'spin', when: (c) => !num(c.spins) && num(c.spinLeft) === 1, vars: [
    V('r1', 'real', ['One win to your Lucky Spin', 'Win one more and the wheel is yours.']),
    V('c2', 'cheeky', ['Coco is up to something', 'He took one banana too many. The hen wants a word.'], 'boss_monkey', (c) => foe(c, 'monkey')),
    V('c1', 'cheeky', ['The Lucky Spin is one win away', 'The frog is already sitting by the lever. Waiting. Staring.']),
    V('p1', 'progress', ['So close to a Lucky Spin', 'One more win fills the meter.']),
  ] },
  { id: 'world', kind: 'progress', pri: 72, cool: 70, land: 'map', pic: 'map', when: (c) => num(c.starsToWorld) >= 1 && num(c.starsToWorld) <= 3 && !!c.nextWorld, vars: [
    V('r1', 'real', (c) => [`${plural(num(c.starsToWorld), 'star')} to ${c.nextWorld}`, 'The gate is creaking open. Peek inside?']),
    V('c1', 'cheeky', (c) => [`${str(c.nextWorld, 30)} is peeking at you`, `${plural(num(c.starsToWorld), 'star')} more and the gate gives up. It is already wobbling.`]),
    V('p1', 'progress', (c) => [`Almost at ${str(c.nextWorld, 30)}`, `${plural(num(c.starsToWorld), 'star')} left to open the gate.`]),
  ] },
  { id: 'chest1', kind: 'progress', pri: 70, cool: 70, land: 'chest', pic: 'chest', when: (c) => num(c.starsToChest) === 1, vars: [
    V('r1', 'real', (c) => ['One star to your next chest', c.chestSkin ? 'There is an egg skin inside.' : 'A booster and a surprise are inside.']),
    V('c1', 'cheeky', ['You are 1 star from the next chest', 'The chest is shaking. Should it be shaking?']),
    V('p1', 'progress', (c) => ['1 star left', c.chestSkin ? 'Then the egg skin in the chest is yours.' : 'Then the next chest is yours.']),
  ] },
  { id: 'boss', kind: 'progress', pri: 68, cool: 70, land: 'level', when: (c) => num(c.nextBoss) > 0, vars: [
    V('r1', 'real', (c) => [`The boss of level ${c.nextBoss} is waiting`, 'He practised his scary face. It is not very good.'], bossPic),
    V('c1', 'cheeky', (c) => BOSSLINE[c.bossKind], bossPic, (c) => !!BOSSLINE[c.bossKind]), // the boss himself talking, when he has a line
    V('c2', 'cheeky', (c) => [`The boss of level ${c.nextBoss} is bored`, 'It has been waiting all day. It started doing push-ups.'], bossPic),
    V('p1', 'progress', (c) => [`Level ${c.nextBoss} is a boss fight`, 'It is the next step on your trail.'], bossPic),
  ] },
  { id: 'quest', kind: 'progress', pri: 66, cool: 70, land: 'quest', pic: 'map', when: (c) => !!c.quest, vars: [
    V('r1', 'real', (c) => ['A side quest just opened', `${str(c.quest, 40)}: the hen found a secret path.`]),
    V('c1', 'cheeky', (c) => ['The hen found a secret path', `${str(c.quest, 40)}. She will not say where it goes.`]),
    V('p1', 'progress', (c) => ['A side quest is open', `${str(c.quest, 40)} is waiting on the map.`]),
  ] },
  // a streak alive (it ends only with a loss, so it can always still be kept)
  { id: 'flame', kind: 'progress', pri: 80, cool: 44, land: 'level', pic: 'flame', when: (c) => num(c.flame) >= 2, vars: [
    V('r1', 'real', (c) => [`Your ${num(c.flame)}-win flame is still burning`, 'One more win keeps it going.']),
    V('c1', 'cheeky', (c) => [`${num(c.flame)} wins in a row and the flame still burns`, 'The raccoon is blowing on it.']),
    V('p1', 'progress', (c) => [`${num(c.flame)} wins in a row`, `Win the next one for ${num(c.flame) + 1}.`]),
  ] },
  // 2026-12-15 (mykee 14:47: "put this in the notifications as well, like your free booster is expiring, come and play"):
  // a free booster in his pouch whose clock runs out within POUCH_NOTE hours of the note (c.pouch: [{ name, exp }], the
  // soonest first). Only when it is still alive at that moment.
  { id: 'pouch', kind: 'rescue', pri: 88, cool: 20, land: 'level', pic: 'gift', when: (c, at) => !!pouchSoon(c, at), vars: [
    V('r1', 'real', (c, at) => { const p = pouchSoon(c, at) || { name: 'booster', exp: at + 2 * HOUR }; return [`Your free ${str(p.name, 24)} runs out soon`, `${inHours(p.exp - at)} left to use it. Come and play.`]; }),
    V('c1', 'cheeky', (c, at) => { const p = pouchSoon(c, at) || { name: 'booster', exp: at + 2 * HOUR }; return [`Your ${str(p.name, 24)} is packing its bags`, `It leaves in ${inHours(p.exp - at)}. Use it on a level first.`]; }),
    V('p1', 'progress', (c, at) => { const p = pouchSoon(c, at) || { name: 'booster', exp: at + 2 * HOUR }; return [`${inHours(p.exp - at)} left on your free ${str(p.name, 24)}`, 'After that it is gone. One level is enough to use it.']; }),
  ] },
  // 2026-12-16 (mykee 07:26: "when it activates, send a notification that the rooster is back"): the farm friends rested
  // after the day's free help was used (c.allyRest: that day); the next day they are back, and the note says so.
  { id: 'ally', kind: 'gift', pri: 78, cool: 44, land: 'level', pic: 'level', when: (c, at) => !!c.allyRest && dayOf(at) !== c.allyRest, vars: [
    V('r1', 'real', ['Papa Rooster is back', 'He had a good nap. He is ready to help you again.']),
    V('c1', 'cheeky', ['Papa Rooster woke up', 'He crowed at the sun. Twice. Now he wants to help.']),
    V('p1', 'progress', ['Your farm friends are back', 'Papa Rooster and Mother Goose are rested and ready.']),
  ] },
  // stuck: the booster is really in the bag
  { id: 'helper', kind: 'rescue', pri: 85, cool: 70, land: 'level', pic: 'chick', when: (c) => num(c.stuck) > 0 && !!c.stuckBoost, vars: [
    V('r1', 'real', (c) => [`Mama found a helper for level ${c.stuck}`, `A ${str(c.stuckBoost, 24)} is in your bag, ready to go.`]),
    V('c1', 'cheeky', (c) => [`Mama packed a ${str(c.stuckBoost, 24)}`, `For level ${c.stuck}. She is very proud of herself.`]),
    V('p1', 'progress', (c) => [`Level ${c.stuck} has a helper now`, `A ${str(c.stuckBoost, 24)} is in your bag.`]),
  ] },
  // a new player who stopped early; a player who has finished everything (only when there is something new)
  { id: 'newbie', kind: 'progress', pri: 75, cool: 44, land: 'level', pic: 'level', who: (g) => g.life === 'new', when: (c) => num(c.unlocked) >= 1 && num(c.unlocked) <= 5, vars: [
    V('r1', 'real', (c) => ['The eggs miss you', `Level ${num(c.unlocked) || 1} is right where you left it.`], 'hen'),
    V('c2', 'cheeky', ['The weasels are counting your eggs', 'Out loud.'], 'boss_weasel', (c) => foe(c, 'weasel')),
    V('c1', 'cheeky', (c) => ['The chick keeps asking about you', `It wants to see level ${num(c.unlocked) || 1}. It is small and very loud.`], 'chick'),
    V('p1', 'progress', (c) => [`Level ${num(c.unlocked) || 1} is next`, 'Your eggs are ready to roll.']),
  ] },
  { id: 'fresh', kind: 'gift', pri: 95, cool: 160, land: 'map', pic: 'fresh', when: (c) => !!c.allDone && !!c.newContent, vars: [
    V('r1', 'real', ['New levels just hatched', 'Fresh vaults nobody has played yet.']),
    V('c1', 'cheeky', ['Something new hatched', 'The hen counted the new levels twice. She is very excited.']),
    V('p1', 'progress', ['New levels are open', 'Your trail goes on.']),
  ] },
  // ---- 2026-12-08 personal (mykee: "look into the coins that they have, level progress ... exclusive deal for you ...
  // You can unlock the skin right now, today"). In-game coins only, every number his own at the moment he left (his
  // purse cannot change while he is away); a price is the price he would really pay that day.
  { id: 'deal', kind: 'deal', pri: 84, cool: 20, land: 'deal', key: (c, at) => dealAt(c, at).key, pic: (c, at) => lookPic(dealAt(c, at).key), when: (c, at) => !!dealAt(c, at).key, vars: [
    V('r1', 'real', (c, at) => { const D = dealAt(c, at); return [`Today's deal: ${str(D.name, 30)}`, `${coins(D.price)} coins today instead of ${coins(D.was)}. Only today.`]; }),
    V('r2', 'real', (c, at) => { const D = dealAt(c, at); return [`${str(D.name, 30)} is yours today`, `You have ${coins(c.coins)} coins. Today's price: ${coins(D.price)}.`]; }, null, (c, g, at) => num(c.coins) >= num(dealAt(c, at).price)),
    V('c1', 'cheeky', (c, at) => { const D = dealAt(c, at); return [`${str(D.name, 30)} winked at you`, `Just for you, today only: ${coins(D.price)} coins, not ${coins(D.was)}.`]; }),
    V('p1', 'progress', (c, at) => { const D = dealAt(c, at); return [`Your deal of the day is in`, `${str(D.name, 30)} for ${coins(D.price)} coins. Tomorrow it is something else.`]; }),
  ] },
  { id: 'afford', kind: 'deal', pri: 70, cool: 44, land: 'shop', key: (c) => afford(c).key, pic: (c) => lookPic(afford(c).key), when: (c, at) => !!afford(c).key && afford(c).key !== dealAt(c, at).key, vars: [
    V('r1', 'real', (c) => [`You can get ${str(afford(c).name, 30)} now`, `You have ${coins(c.coins)} coins. ${heShe(afford(c))} costs ${coins(afford(c).price)}.`]),
    V('c1', 'cheeky', (c) => [`${str(afford(c).name, 30)} is ready for you`, `Your ${coins(c.coins)} coins are enough. ${heShe(afford(c)) === 'She' ? 'She already packed.' : 'It is already shining.'}`]),
    V('p1', 'progress', (c) => [`${coins(c.coins)} coins in your purse`, `Enough for ${str(afford(c).name, 30)} (${coins(afford(c).price)}). Pick a new look?`]),
  ] },
  { id: 'near', kind: 'progress', pri: 62, cool: 70, land: 'level', key: (c) => near(c).key, pic: (c) => lookPic(near(c).key), when: (c) => !!near(c).key, vars: [
    V('r1', 'real', (c) => [`${coins(near(c).short)} coins to ${str(near(c).name, 30)}`, `About ${plural(near(c).wins, 'win')} away. One now?`]),
    V('c1', 'cheeky', (c) => [`${str(near(c).name, 30)} is almost yours`, `${coins(near(c).short)} coins short. The hen counted twice.`]),
    V('p1', 'progress', (c) => [`So close to ${str(near(c).name, 30)}`, `${plural(near(c).wins, 'win')} and the look is yours.`]),
  ] },
  { id: 'sale', kind: 'deal', pri: 82, cool: 20, land: 'shop', key: (c, at) => (saleAt(c, at).keys || [])[0], pic: (c, at) => lookPic((saleAt(c, at).keys || [])[0]), when: (c, at) => !!saleAt(c, at).name, vars: [
    V('r1', 'real', (c, at) => { const S = saleAt(c, at); return [`${str(S.name, 34)}: half price`, `${str(S.list, 70)}. Until ${str(S.ends, 10)}.`]; }),
    V('c1', 'cheeky', (c, at) => { const S = saleAt(c, at); return ['The shop went a little crazy', `${str(S.name, 34)} at half the coins, until ${str(S.ends, 10)}.`]; }),
    V('p1', 'progress', (c, at) => { const S = saleAt(c, at); return [`Half price until ${str(S.ends, 10)}`, `${str(S.list, 70)}, for half the coins.`]; }),
  ] },
  { id: 'xmas', kind: 'deal', pri: 76, cool: 44, land: 'xmas', pic: 'xmas', when: (c, at) => xmasDay(at) && Array.isArray(c.xmasLeft) && c.xmasLeft.length > 0, vars: [
    V('r1', 'real', (c) => ['Snow fell on the farm', `${plural((c.xmasLeft || []).length, 'Christmas look')} in the shop, until January 6.`]),
    V('c1', 'cheeky', ['Santa Hen is in the coop', 'She brought the Christmas looks. Only until January 6.']),
    V('p1', 'progress', (c) => [`${str(((c.xmasLeft || [])[0] || {}).name, 30)} is waiting`, 'The Christmas looks leave on January 6.'], (c) => lookPic(((c.xmasLeft || [])[0] || {}).key)),
  ] },
  { id: 'next', kind: 'progress', pri: 55, cool: 20, land: 'level', pic: 'level', when: (c) => num(c.unlocked) > 0 && !c.allDone && !num(c.nextBoss), vars: [
    V('r1', 'real', (c) => [`Level ${num(c.unlocked)} is waiting`, 'A quick one fits in a coffee break.']),
    V('c1', 'cheeky', (c) => [`Level ${num(c.unlocked)} misses you`, 'The eggs are lined up and ready to roll.']),
    V('c2', 'cheeky', (c) => [`There is a ${FOE[c.nextFoe]} in level ${num(c.unlocked)}`, 'Your eggs could use you right now.'], (c) => 'boss_' + c.nextFoe, (c) => !!FOE[c.nextFoe]),
    V('p1', 'progress', (c) => [`Level ${num(c.unlocked)} of ${num(c.levels) || 60}`, `${plural(Math.max(1, (num(c.levels) || 60) - num(c.unlocked) + 1), 'level')} to the golden egg.`]),
  ] },
  { id: 'coop', kind: 'progress', pri: 58, cool: 96, land: 'coop', pic: 'coop', when: (c, at, now, part) => (num(c.coopDays) >= 5 || c.coopDays === -1) && num(c.unlocked) > 3 && (part === 'evening' || weekend(at)), vars: [
    V('r1', 'real', ['Two players, one phone', 'Hand the phone to a friend and race the clock together.']),
    V('c1', 'cheeky', ['The hens want a rematch', 'Grab a friend: co-op is one tap from home.']),
    V('p1', 'progress', ['Play with a friend tonight', 'Co-op: split screen, one phone, a few minutes a match.']),
  ] },
  // away: the welcome-back gift (director.js welcomeCoins: it grows with the days away and is given on return), then
  // silence. Told without its amount: a note never counts money (2026-12-05).
  backNote('back3', 3, 7, [
    V('r1', 'real', ['The hen kept a gift for you', 'A gift and a booster for coming back.']),
    V('c1', 'cheeky', ['Mama hen kept your seat warm', 'And your gift. Mostly the gift.']),
    V('p1', 'progress', (c, at, now) => ['Your welcome-back gift is growing', `${plural(away(at, now), 'day')} away, and it got bigger every day.`]),
  ]),
  backNote('back7', 7, 14, [
    V('r1', 'real', ['Your welcome-back gift grew', 'It is waiting in the coop, with a booster.']),
    V('c1', 'cheeky', ['The gift got bigger', 'The hen had to move it twice.']),
    V('p1', 'progress', (c, at, now) => [`${plural(away(at, now), 'day')} away`, 'Your welcome-back gift grew while you were gone.']),
  ]),
  backNote('back14', 14, 30, [
    V('r1', 'real', ['The gift is getting heavy', 'The hen can barely lift it.']),
    V('c1', 'cheeky', ['The hen needs a hand', 'Your gift got too heavy to lift alone.']),
    V('p1', 'progress', ['Your gift is still growing', 'It is the biggest it has been.']),
  ]),
  backNote('back30', 30, 999, [
    V('r1', 'real', ['One last note from the hen', 'Your gift and a booster are kept safe. Then she stays quiet.']),
    V('c1', 'cheeky', ['The hen is still waiting', 'With your gift. After this she stays quiet. Promise.']),
    V('p1', 'progress', ['Your gift is kept safe', 'It is as big as it gets. This is the last note.']),
  ]),
];
for (const e of CATALOGUE) e.text = (c, at, now) => e.vars[0].t(c, at, now); // the plain words (older callers)
const BY_ID = Object.fromEntries(CATALOGUE.map((e) => [e.id, e]));
export const entry = (id) => BY_ID[id] || null;

// ---- which words: a small bandit on this phone, per tone and per variant (taps over sends). About 80% of the time
// the best tone and its best variant; about 20% another one at random, so tastes can change. The draw is seeded by
// the note itself (its entry, its moment, how many notes came before): no Math.random, so tests and tools/sim-players.mjs
// are repeatable. A new player starts from PRIOR. The simulator does not model tone, so PRIOR is our pick: the cast's
// cheeky lines a little ahead, as mykee asked for them.
export const BANDIT = { explore: 0.2, prior: { cheeky: [1.2, 4], real: [1, 4], progress: [1, 4] }, vprior: [1, 3], cap: 40 };
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const rng = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const rate = (a, p) => ((a ? a[0] : 0) + p[0]) / ((a ? a[1] : 0) + p[1]);
export function pick(save, e, ctx = {}, seg = {}, at = 0, salt = 0) {
  const H = herState(save), pool = e.vars.filter((v) => { try { return !v.ok || v.ok(ctx, seg, at); } catch (_) { return false; } });
  const r = rng(hash(`${e.id}|${at}|${H.n}|${salt}`));
  if (pool.length > 1 && r() < BANDIT.explore) return pool[Math.floor(r() * pool.length)];
  const tones = TONES.filter((t) => pool.some((v) => v.tone === t)).sort((a, b) => rate(H.ban.t[b], BANDIT.prior[b]) - rate(H.ban.t[a], BANDIT.prior[a]));
  const vs = pool.filter((v) => v.tone === tones[0]);
  return vs.map((v, i) => ({ v, i, s: rate(H.ban.v[`${e.id}.${v.k}`], BANDIT.vprior) })).sort((a, b) => b.s - a.s || a.i - b.i)[0].v;
}
// a note showed (and perhaps was tapped): its tone and its variant are scored
function learn(H, id, k, tap) {
  const e = BY_ID[id], v = e && e.vars.find((x) => x.k === k);
  if (!v) return;
  const add = (o, key) => { const a = o[key] || [0, 0]; a[1] += 1; if (tap) a[0] += 1; if (a[1] > BANDIT.cap) { a[0] /= 2; a[1] /= 2; } o[key] = a; }; // old taps fade, so a new taste can win
  add(H.ban.t, v.tone); add(H.ban.v, `${id}.${k}`);
}

// the next allowed moment at or after `from` that falls on the player's hour, outside the quiet hours
export function slotAt(from, hour) {
  let h = hour >= 0 ? hour : HERALD.hour;
  if (h >= HERALD.quietFrom || h < HERALD.quietTo) h = h < HERALD.quietTo ? Math.ceil(HERALD.quietTo) : HERALD.quietFrom - 1; // a night owl is told in the evening, an early bird at nine
  const d = new Date(from); d.setHours(h, 0, 0, 0);
  if (d.getTime() < from) d.setDate(d.getDate() + 1);
  return d.getTime();
}
// the cadence his taps have earned: the share of his last six notes he opened the game from
export function cadence(save) {
  const L = herState(save).sent.slice(-HERALD.rateOf);
  if (L.length < HERALD.rateFrom) return 'fresh';
  const r = L.filter((q) => q.open).length / L.length;
  return r >= 0.4 ? 'daily' : r >= 0.1 ? 'other' : 'weekly';
}
const dayN = (t) => { const d = new Date(t); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); }; // calendar days, whatever the clock change
const addDays = (t, k) => { const d = new Date(t); d.setDate(d.getDate() + k); return d.getTime(); };
const midnight = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const clock = (D, min) => { const d = new Date(D); d.setHours(0, min, 0, 0); return d.getTime(); };
const quiet = (t) => { const d = new Date(t), h = d.getHours() + d.getMinutes() / 60; return h >= HERALD.quietFrom || h < HERALD.quietTo; }; // (7:30 is the first allowed minute)
export const quietAt = quiet;
// inside a sleep gap: the hour it lands in and the hour it leads into are both hours he has not played in for 14 days
// (a note ten minutes before a window lands in an empty hour, but it leads into play, so it never wakes a sleeper)
const asleep = (t, G) => Array.isArray(G) && !!G[new Date(t).getHours()] && !!G[new Date(t + HERALD.lead * MIN).getHours()];
// 2026-12-05 (mykee: "a dynamic notification strategy ... at a particular point of time"): the moment of the note on
// day D (any time on that day), or -1 when the day has none. win: Pulse times() { wd, we (windows, best first), gaps,
// first (clock minute of his first session), days }. A new player (one day of play) is told at the clock time of his
// first session; then about ten minutes before the best free window of that kind of day (weekday or weekend; the other
// kind when this one has none yet), never in the quiet hours, never inside a sleep gap; without windows, his usual hour.
export function slotDay(D, ctx = {}) {
  D = midnight(D);
  const W = ctx.win && typeof ctx.win === 'object' ? ctx.win : null;
  if (W && num(W.days) <= 1 && W.first >= 0) {
    const t = clock(D, W.first);
    return !quiet(t) ? t : new Date(t).getHours() < HERALD.quietTo ? clock(D, HERALD.quietTo * 60) : clock(D, HERALD.quietFrom * 60 - HERALD.lead); // an early bird at nine, a night owl ten to nine in the evening
  }
  if (W) {
    const own = weekend(D) ? W.we : W.wd, other = weekend(D) ? W.wd : W.we, list = Array.isArray(own) && own.length ? own : Array.isArray(other) ? other : [];
    for (const w of list) {
      if (!w || !(w.len > 0)) continue;
      const end = clock(D, (w.h + w.len) * 60);
      let t = clock(D, w.h * 60 + num(w.m)) - HERALD.lead * MIN;
      if (t < clock(D, HERALD.quietTo * 60)) t = clock(D, HERALD.quietTo * 60); // a window that opens before nine: told at nine, if it is still open then
      if (t >= end || quiet(t) || asleep(t, W.gaps)) continue; // a window deep in the evening: the next best one
      return t;
    }
  }
  const t = slotAt(D, ctx.hour == null ? -1 : ctx.hour);
  return midnight(t) === D && !asleep(t, W && W.gaps) ? t : -1;
}

// what is true at `at`, best first for this segment. hist: [{ t, id }] already sent or planned before `at`.
// lead(cands, moment): the Conductor (engine/index.js wires conduct.lead); without it the priorities decide.
export function candidates(ctx, seg, at, now, hist = [], lead = null, part = '') {
  const last = hist[hist.length - 1];
  const list = CATALOGUE.filter((e) => { try { return (!e.who || e.who(seg)) && e.when(ctx, at, now, part); } catch (_) { return false; } })
    .filter((e) => !(last && last.id === e.id) && !hist.some((q) => q.id === e.id && at - q.t < e.cool * HOUR) && !hist.some((q) => q.id === e.id && dayN(q.t) === dayN(at)));
  const score = (e) => e.pri + ((LEAN[seg.play] || {})[e.id] || 0) + ((LEAN[seg.life] || {})[e.id] || 0) + ((LEAN[seg.money] || {})[e.id] || 0) + ((((seg.taste && LEAN[seg.taste]) || {})[e.id]) || 0) + ((PART_LEAN[part] || {})[e.id] || 0) - 20 * hist.filter((q) => q.id === e.id && q.t > now).length; // a series says many things: each repeat of a note in it ranks it lower
  let out = list.map((e) => ({ id: e.id, kind: seg.money === 'fan' && e.id === 'videos' ? 'gift' : e.kind, near: Math.min(1, score(e) / 150), score: score(e) })).sort((a, b) => b.score - a.score);
  if (out.some((c) => c.id.startsWith('back'))) out = out.filter((c) => c.id.startsWith('back')); // the gift of a long absence is the note of its day
  if (typeof lead === 'function' && out.length > 1) {
    try { const o = lead(out, seg.play === 'stuck' ? 'fail' : 'note'); if (Array.isArray(o) && o.length) { const ids = o.map((c) => c.id); out = [...out].sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); } } catch (_) { /* the Herald's own order */ }
  }
  return out;
}

// 2026-12-08 the moment of a part of the day on day D (any time on that day), or -1. The window he really plays in at
// that part of the day (Pulse: the best first, his kind of day, else the other kind) less ten minutes, kept inside the
// part; a new player's first session when it falls in the part; else the part's usual time. Never inside a sleep gap.
const nearestPart = (m) => HERALD.parts.map((P) => ({ P, d: m < P.from ? P.from - m : m > P.to ? m - P.to : 0 })).sort((a, b) => a.d - b.d)[0].P;
export function partAt(D, P, ctx = {}) {
  D = midnight(D);
  const W = ctx.win && typeof ctx.win === 'object' ? ctx.win : null;
  const inP = (m) => m >= P.from - 40 && m <= P.to + 10, keep = (m) => Math.max(P.from, Math.min(P.to, m));
  let m = -1;
  if (W && num(W.days) <= 1 && W.first >= 0 && nearestPart(W.first) === P) m = keep(W.first); // a new player: the clock time of his first session, in the part it falls nearest
  if (m < 0 && W) {
    const own = weekend(D) ? W.we : W.wd, other = weekend(D) ? W.wd : W.we;
    const list = Array.isArray(own) && own.length ? own : Array.isArray(other) ? other : []; // his kind of day; the other kind only while this one is unknown
    for (const w of list) if (m < 0 && w && w.len > 0 && inP(w.h * 60 + num(w.m))) m = keep(w.h * 60 + num(w.m) - HERALD.lead);
  }
  if (m < 0) m = P.def;
  const t = clock(D, m);
  return quiet(t) || (P.k === 'morning' && asleep(t, W && W.gaps)) ? -1 : t; // a breakfast note never wakes a late sleeper (an empty hour of his); lunch and evening wake nobody
}
// his parts of the day, best first: where he plays, where he taps, the evening before lunch before breakfast for a new
// player. A part sent to five times and never tapped, while another part gets taps, is left out.
export function partsFor(save, ctx = {}, D = Date.now()) {
  const H = herState(save), W = ctx.win && typeof ctx.win === 'object' ? ctx.win : null;
  const plays = (P) => !!W && [W.wd, W.we].some((L) => (Array.isArray(L) ? L : []).some((w) => w && w.len > 0 && w.h * 60 + num(w.m) >= P.from - 40 && w.h * 60 + num(w.m) <= P.to + 10));
  const taps = PART_KEYS.some((k) => H.part[k] && H.part[k][0] > 0);
  return HERALD.parts.filter((P) => { const a = H.part[P.k]; return !(taps && a && a[0] === 0 && a[1] >= HERALD.partDrop); })
    .map((P) => ({ P, s: P.base + (plays(P) ? 3 : 0) + 4 * rate(H.part[P.k], [1, 4]) })).sort((a, b) => b.s - a.s).map((x) => x.P);
}
// what to schedule when the game goes to the background. ctx: as the CATALOGUE, plus { hour (Pulse, -1 unknown),
// win (Pulse times), child, seg (segment()), lead }. -> { at, id, title, text, land, v, tone, pic, tag, p, more: [the same] } | null.
// tag ("id~variant~picture") is what the phone keeps and gives back when the note is tapped: Reminders.java shows the
// picture card, opened() credits the variant and the part of the day.
export function plan(save, ctx = {}, now = Date.now()) {
  const H = herState(save);
  H.plan = null;
  if (H.ok !== 1 || H.off || ctx.child) return null;
  const seg = ctx.seg && ctx.seg.key ? ctx.seg : segment();
  H.seg = seg.key;
  const soon = now + HERALD.minAheadH * HOUR, cad = cadence(save), parts = partsFor(save, ctx, now);
  if (!parts.length) return null;
  const D0 = midnight(now), days = [];
  for (let d = 0; d < HERALD.rich; d++) days.push({ d, n: HERALD.perDay[cad] });
  for (const d of [...HERALD.then[cad], ...HERALD.tail]) days.push({ d, n: 1 });
  const hist = H.sent.map((q) => ({ t: q.t, id: q.id })), out = [];
  for (const { d, n } of days) {
    const D = addDays(D0, d), mine = parts.slice(0, Math.max(1, n)).map((P) => ({ P, at: partAt(D, P, ctx) })).filter((x) => x.at >= soon).sort((a, b) => a.at - b.at);
    for (const { P, at } of mine) {
      if (out.length >= HERALD.slots) break;
      if (out.length && at - out[out.length - 1].at < 3 * HOUR) continue; // three hours apart at least
      const C = candidates(ctx, seg, at, now, hist, ctx.lead, P.k), c = C[0];
      if (!c) continue;
      const e = BY_ID[c.id], v = pick(save, e, ctx, seg, at, out.length), [title, text] = v.t(ctx, at, now);
      let pic = v.pic || e.pic || 'hen'; if (typeof pic === 'function') { try { pic = pic(ctx, at); } catch (_) { pic = 'hen'; } }
      if (!PICS.includes(pic)) pic = 'hen';
      if (xmasDay(at) && XMAS_PICS.includes(pic)) pic += '_x'; // the season's snow
      let key = ''; try { key = e.key ? str(e.key(ctx, at), 30) : ''; } catch (_) { key = ''; } // the item a personal note names: a tap opens the shop on it
      out.push({ at, id: e.id, title, text, land: e.land, v: v.k, tone: v.tone, pic, p: P.k, key, tag: `${e.id}~${v.k}~${pic}` });
      hist.push({ t: at, id: e.id });
    }
  }
  if (!out.length) return null;
  H.plan = { at: out[0].at, id: out[0].id, v: out[0].v, p: out[0].p, k: out[0].key, more: out.slice(1).map((m) => ({ at: m.at, id: m.id, v: m.v, p: m.p, k: m.key })) };
  return { ...out[0], more: out.slice(1) };
}
// the game came to the front. from: the note it was opened from ('' = by himself, 'test' = the Settings test; a note's
// id or its tag "id~variant~picture"). Settles the series that was pending: what fired is filed, the rest is cancelled,
// and each note that showed is scored for its words (tapped or not).
export function opened(save, from = '', now = Date.now()) {
  const H = herState(save), P = H.plan;
  if (from === 'test') H.test = now;
  H.plan = null;
  if (!P) return from === 'test' ? { fired: false, test: true } : null;
  if (now < P.at) return { fired: false, test: from === 'test' }; // back before the first was due: all cancelled, nothing to grade
  const [fid, fv] = String(from || '').split('~'), shown = [P, ...(P.more || [])].filter((q) => q.at <= now), hit = !!from && from !== 'test';
  const by = hit ? shown.find((q) => q.id === fid && (!fv || q.v === fv)) || shown.find((q) => q.id === fid) || shown[shown.length - 1] : null;
  H.sent = [...H.sent, ...shown.map((q) => ({ t: q.at, id: q.id, v: q.v || '', p: q.p || '', open: q === by ? 1 : 0 }))].slice(-HERALD.sent);
  for (const q of shown) { learn(H, q.id, q.v, q === by); if (PART_KEYS.includes(q.p)) { const a = H.part[q.p] || [0, 0]; a[1] += 1; if (q === by) a[0] += 1; if (a[1] > BANDIT.cap) { a[0] /= 2; a[1] /= 2; } H.part[q.p] = a; } } // which parts of his day he answers
  H.n += shown.length;
  if (hit) H.opened += 1;
  H.ignored = hit ? shown.length - 1 : shown.length; // unanswered in that absence (the next series starts afresh)
  return { fired: true, hit, id: by ? by.id : P.id, shown: shown.length, land: by && BY_ID[by.id] ? BY_ID[by.id].land : '', key: by ? by.k || '' : '' };
}
// is something waiting right now that a note would have told him about? (the dot on the bell chip)
export function waiting(ctx = {}, now = Date.now()) { return num(ctx.spins) > 0 || (ctx.dailyOn !== false && typeof ctx.chestDay === 'string' && ctx.chestDay !== dayOf(now)); }

// ---- the ask card. ctx: { moment: 'boss' | 'spin' | 'welcome' | 'chip' | anything else (never), on (reminders
// already work), child, won3, won5, sess (this session's start), days (the days played, Pulse) }
export function askNow(save, ctx = {}, now = Date.now()) {
  const H = herState(save);
  if (ctx.on || ctx.child || !ctx.won3) return false;
  if (ctx.moment === 'chip') return true; // he tapped the bell himself
  if (H.asks && H.ok !== 1 && num(ctx.lv) && H.askLv && num(ctx.lv) - H.askLv >= HERALD.askLv && ['boss', 'spin', 'welcome', 'win'].includes(ctx.moment)) return true; // "Not now": again five levels on (any win)
  if (!['boss', 'spin', 'welcome'].includes(ctx.moment)) return false; // happy moments only: never after a loss
  if (H.askSess && ctx.sess && H.askSess === ctx.sess) return false; // never twice in a session
  if (!H.asks) return !!ctx.won5; // the first: from the first boss win
  const since = dayOf(H.askT), days = (Array.isArray(ctx.days) ? ctx.days : []).filter((d) => d > since);
  return days.length >= HERALD.askEvery;
}
export function noteAsk(save, ctx = {}, now = Date.now()) { const H = herState(save); H.asks += 1; H.askT = now; H.askSess = num(ctx.sess); H.askLv = Math.floor(num(ctx.lv)); }
// kept for older callers: the first ask's rule
export function shouldAsk(save, ctx = {}) { return askNow(save, { moment: num(ctx.unlocked) > HERALD.askFrom && num(ctx.spins) > 0 ? 'spin' : 'boss', won3: num(ctx.unlocked) > 3, won5: num(ctx.unlocked) > HERALD.askFrom, ...ctx }); }
export function answer(save, yes, now = Date.now()) { const H = herState(save); H.ok = yes ? 1 : -1; H.asked = now; if (yes) H.off = false; }
export function setOff(save, off) { const H = herState(save); H.off = !!off; if (!off) H.ignored = 0; }
export function line(save) {
  const H = herState(save), P = H.plan, t = (ms) => new Date(ms).toISOString().slice(5, 16).replace('T', ' ');
  return `${H.ok === 1 ? (H.off ? 'switched off' : 'allowed') : H.ok === -1 ? 'not now' : 'not asked'}, asked ${H.asks}x, sent ${H.n}, opened ${H.opened}, unanswered last time ${H.ignored}, seg ${H.seg || '?'}${P ? `, next ${[P, ...P.more].map((q) => `${q.id}@${t(q.at)}`).join(' ')}` : ''}${H.test ? `, test ${t(H.test)}` : ''}`;
}
