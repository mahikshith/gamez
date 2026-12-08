// The Herald's timing, count and words (2026-12-05, mykee: "a dynamic notification strategy ... at a particular point
// of time ... cool, cheesy notifications that the user might want to click on ... how many times"): node tools/test-herald.mjs
// (exits 1 on a failure). The older Herald rules (truth, segments, the ask card, the back-off) are in test-engine.mjs.
import * as PU from '../src/engine/pulse.js';
import * as HE from '../src/engine/herald.js';
import { defaultWallet } from '../src/economy.js';
import fs from 'node:fs';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const mk = (o = {}) => ({ unlocked: 12, wallet: { ...defaultWallet(), coins: 100 }, ...o });
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const at = (d, h, m = 0) => new Date(2026, 10, 23 + d, h, m).getTime(); // day 0: Monday 23 November 2026
const hm = (t) => { const d = new Date(t); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
// a session: opened at t, a sign of life every minute for `mins` minutes
const play = (s, t, mins) => { PU.open(s, t); for (let i = 1; i <= mins; i++) PU.tick(s, t + i * MIN); };
const C = (s, now, o = {}) => ({ unlocked: 12, chestDay: '2026-11-23', dailyOn: true, giftOk: true, spins: 1, hour: -1, win: PU.times(s, now), seg: HE.segment({ stage: 'regular' }, { back: 0.3 }), ...o });

{ // 1. timing: his free windows, weekday and weekend apart; the note ten minutes before the best one
  const s = mk({ eng: { her: { ok: 1 } } });
  for (let d = 0; d < 5; d++) { play(s, at(d, 13, 10), 4); play(s, at(d, 19, 40), 25); } // Monday to Friday: a peek at lunch, a real game in the evening
  const W = PU.windows(s, at(4, 21), 'wd');
  ok(W.length === 2 && W[0].h === 19 && W[0].m === 40 && W[1].h === 13 && W[0].min > W[1].min, 'two windows on one weekday, the evening one first (it holds more minutes): ' + W.map((w) => `${w.h}:${w.m} ${w.min} min`).join(', '));
  ok(PU.windows(s, at(4, 21), 'we').length === 0, 'weekends are learned apart: none yet');
  // 2026-12-08 (mykee: "at least send 2 to 3 notifications per day ... breakfast ... lunchtime ... evening ... record the
  // time"): each part of the day lands ten minutes before the window he plays in then
  const all = (P) => (P ? [P, ...P.more] : []);
  const P = HE.plan(s, C(s, at(0, 20, 10)), at(0, 20, 10)), wkd = all(P).filter((q) => ![0, 6].includes(new Date(q.at).getDay()));
  ok(P && hm(P.at) === '13:00' && new Date(P.at).getDate() === 24 && all(P).some((q) => hm(q.at) === '19:30' && new Date(q.at).getDate() === 24), 'the next day: one note ten minutes before his lunch window, one before his evening one: ' + all(P).slice(0, 2).map((q) => hm(q.at)).join(' and '));
  ok(wkd.every((q) => (q.p === 'lunch' && hm(q.at) === '13:00') || (q.p === 'evening' && hm(q.at) === '19:30')), 'every weekday note of the series at 13:00 (lunch) or 19:30 (evening): ' + wkd.map((q) => hm(q.at)).join(' '));
  const F = HE.plan(s, C(s, at(4, 21)), at(4, 21)), wk = all(F).filter((q) => [0, 6].includes(new Date(q.at).getDay()));
  ok(wk.length >= 2 && wk.every((q) => ['13:00', '19:30'].includes(hm(q.at))), 'a weekend with no weekend play yet uses the weekday windows: ' + wk.map((q) => hm(q.at)).join(' '));
  // weekends their own
  const u = mk({ eng: { her: { ok: 1 } } });
  for (let d = 0; d < 7; d++) if (d < 5) play(u, at(d, 18, 30), 20); else play(u, at(d, 10, 0), 40);
  const U = HE.plan(u, C(u, at(10, 21)), at(10, 21)), byDay = all(U).map((q) => `${['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][new Date(q.at).getDay()]} ${hm(q.at)}`);
  const isWe = (q) => [0, 6].includes(new Date(q.at).getDay());
  ok(all(U).some((q) => isWe(q) && hm(q.at) === '9:50') && all(U).every((q) => (isWe(q) ? q.p !== 'morning' || hm(q.at) === '9:50' : q.p !== 'evening' || hm(q.at) === '18:20')), 'weekday evenings at 18:20, weekend mornings at 9:50: ' + byDay.join(', '));
  // a window in the quiet hours is skipped for the next best; nothing is ever in the quiet hours
  const v = mk({ eng: { her: { ok: 1 } } });
  for (let d = 0; d < 5; d++) { play(v, at(d, 22, 0), 40); play(v, at(d, 17, 0), 10); }
  const V = HE.plan(v, C(v, at(4, 23)), at(4, 23));
  ok(all(V).filter((q) => q.p === 'evening').every((q) => hm(q.at) === '16:50') && all(V).every((q) => !HE.quietAt(q.at)), 'his best window is at 22:00, in the quiet hours: the evening note goes before the 17:00 one: ' + all(V).map((q) => hm(q.at)).join(' '));
  const x = mk({ eng: { her: { ok: 1 } } });
  for (let d = 0; d < 5; d++) play(x, at(d, 7, 0), 30);
  const X = HE.plan(x, C(x, at(4, 8)), at(4, 8));
  ok(all(X).every((q) => new Date(q.at).getHours() * 60 + new Date(q.at).getMinutes() >= 7 * 60 + 30 && new Date(q.at).getHours() < 21) && all(X).some((q) => q.p === 'morning' && hm(q.at) === '7:30'), 'an early bird who plays at 7:00: told at 7:30 at the earliest: ' + all(X).map((q) => hm(q.at)).join(' '));
  // sleep gaps: hours with no play in 14 days
  const G = PU.gaps(s, at(4, 21));
  ok(G[3] && G[10] && !G[13] && !G[19], 'sleep gaps: 3:00 and 10:00 are empty hours, 13 and 19 are not');
  ok(HE.slotDay(at(6, 0), { win: { days: 5, wd: [], we: [], gaps: G }, hour: 10 }) === -1 && HE.slotDay(at(6, 0), { win: { days: 5, wd: [], we: [], gaps: G }, hour: 19 }) > 0, 'his usual hour (no windows) that is now a sleep gap: no note that day; an hour he plays in: a note');
  ok(PU.gaps(mk(), at(0, 9)).every((g) => !g), 'a new player has no sleep gaps yet (nothing is known)');
  // a new player: the clock time of his first session, in the part of the day it falls nearest
  const n = mk({ eng: { her: { ok: 1 } } });
  play(n, at(2, 13, 20), 12);
  const N = HE.plan(n, C(n, at(2, 13, 40)), at(2, 13, 40));
  ok(all(N).filter((q) => q.p === 'lunch').every((q) => hm(q.at) === '13:20') && all(N).some((q) => q.p === 'lunch'), 'a new player who first played Wednesday 13:20: his lunch notes at 13:20: ' + all(N).map((q) => q.p + ' ' + hm(q.at)).slice(0, 4).join(', '));
  const o = mk({ eng: { her: { ok: 1 } } });
  play(o, at(2, 23, 5), 12);
  ok(all(HE.plan(o, C(o, at(2, 23, 30)), at(2, 23, 30))).filter((q) => q.p === 'evening').every((q) => hm(q.at) === '20:50'), 'a new night owl: his evening notes at 20:50, never in the quiet hours');
  // the record survives a save and a broken one is made safe
  const back = PU.pulseState({ eng: { pulse: JSON.parse(JSON.stringify(PU.pulseState(s))) } });
  ok(JSON.stringify(back.mins) === JSON.stringify(PU.pulseState(s).mins) && back.st.wd[19] === 40, 'the minutes per hour survive being saved and loaded');
  const b = PU.pulseState({ eng: { pulse: { mins: { wd: [1, 'x'], we: new Array(24).fill(-5) }, st: { wd: new Array(24).fill(99) }, last: 'no' } } });
  ok(b.mins.wd.length === 24 && b.mins.we.every((v) => v === 0) && b.st.wd.every((v) => v === 59) && b.last.length === 24, 'a broken record is made safe');
  // decay: two weeks later the old habit counts half
  const e = mk(); play(e, at(0, 12, 0), 20); const m0 = PU.pulseState(e).mins.wd[12]; PU.open(e, at(14, 12, 0));
  ok(Math.abs(PU.pulseState(e).mins.wd[12] - m0 / 2) < 0.05, `two weeks on, an old window counts half (${m0} > ${PU.pulseState(e).mins.wd[12]} minutes)`);
}
{ // 2. how many (2026-12-08): his taps over the last six notes set two or three a day for three days, then fewer
  const W = { days: 9, wd: [{ h: 8, m: 0, len: 1, min: 20 }, { h: 12, m: 40, len: 1, min: 20 }, { h: 18, m: 0, len: 1, min: 60 }], we: [], gaps: new Array(24).fill(false), first: 18 * 60, weekend: false };
  const who = (taps, n = 6) => mk({ eng: { her: { ok: 1, sent: Array.from({ length: n }, (_, i) => ({ t: at(-40 + i * 3, 18), id: 'spin', open: i < taps ? 1 : 0 })) } } });
  const ctx = { unlocked: 12, chestDay: '2026-11-23', dailyOn: true, giftOk: true, spins: 1, flame: 3, starsToChest: 1, hour: -1, seg: HE.segment({ stage: 'regular' }, { back: 0.3 }) };
  const run = (s, o = {}) => { const p = HE.plan(s, { ...ctx, win: { ...W, ...o } }, at(0, 7)); return p ? [p, ...p.more] : []; };
  const days = (L) => L.map((q) => Math.round((q.at - at(0, 12)) / DAY));
  const most = (L) => Math.max(...[0, 1, 2, 3].map((d) => days(L).filter((x) => x === d).length));
  const apart = (L) => L.slice(1).every((q, i) => q.at - L[i].at >= 3 * HOUR);
  const hi = run(who(3)), mid = run(who(1)), lo = run(who(0)), fr = run(who(0, 2));
  ok(HE.cadence(who(3)) === 'daily' && HE.cadence(who(1)) === 'other' && HE.cadence(who(0)) === 'weekly' && HE.cadence(who(0, 2)) === 'fresh', 'cadence from the tap rate: 3/6 taps, 1/6, 0/6, two notes only: too few to judge');
  ok(most(hi) === 3 && apart(hi) && hi.length <= HE.HERALD.slots && ['morning', 'lunch', 'evening'].every((k) => hi.some((q) => q.p === k)), `a player who taps: three a day (breakfast, lunch, evening), three hours apart (days ${days(hi).join(', ')})`);
  ok(most(mid) === 2 && apart(mid), `a player who taps now and then: two a day (days ${days(mid).join(', ')})`);
  ok(most(fr) === 2 && apart(fr), `a new player: two a day (days ${days(fr).join(', ')})`);
  ok(most(lo) === 1, `a player who never taps: one a day at most (days ${days(lo).join(', ')})`);
  ok([hi, mid, lo, fr].every((L) => days(L).slice(-2).join() === '15,30' && L.every((q) => !HE.quietAt(q.at))), 'every series backs off to day 15 and day 30, and nothing lands in the quiet hours');
  // a part of the day he never answers is dropped for him
  const pd = mk({ eng: { her: { ok: 1, part: { morning: [0, 6], evening: [3, 6] } } } });
  ok(!run(pd).some((q) => q.p === 'morning') && run(pd).some((q) => q.p === 'evening'), 'six breakfast notes never opened while his evening ones are: no more breakfast notes for him');
  // the whole series unanswered: filed, and the next series is one a day
  const s = who(3), L = run(s); HE.opened(s, '', L[L.length - 1].at + DAY);
  ok(HE.herState(s).ignored === L.length && HE.cadence(s) === 'weekly', `the whole series unanswered (${L.length}): filed as ignored, and the next series is one a day`);
}
{ // 3. tones and variants: the game learns which words this player taps
  const rich = { unlocked: 3, spins: 2, spinLeft: 1, flame: 3, stuck: 4, stuckBoost: 'Stone Shell', starsToWorld: 2, nextWorld: 'Frost Peak', starsToChest: 1, chestSkin: true, nextBoss: 12, bossKind: 'snake', nextFoe: 'monkey', quest: 'The Lost Egg', chestDay: '2026-11-01', dailyOn: true, videosOn: true, videoDay: '2026-11-01', premium: true, charges: 0, chargeMax: 3, premDay: '2026-11-01', allDone: true, newContent: true, giftOk: true };
  const G = HE.segment({ stage: 'new' }, {});
  ok(HE.CATALOGUE.every((e) => e.vars.length >= 3 && e.vars.length <= 5 && ['real', 'cheeky', 'progress'].every((t) => e.vars.some((v) => v.tone === t)) && new Set(e.vars.map((v) => v.k)).size === e.vars.length), 'every note has 3 to 5 variants, all three tones, each its own key');
  ok(HE.CATALOGUE.every((e) => e.vars.filter((v) => !v.ok).length >= 3), 'and at least three that need nothing more than the note itself');
  const texts = []; for (const e of HE.CATALOGUE) for (const v of e.vars) for (const c of [rich, { ...rich, spins: 1, flame: 2, starsToWorld: 1, chestSkin: false }]) texts.push(v.t(c, at(5, 18), at(0, 18)).join(' / '));
  const money = texts.filter((t) => /\$|€|£|usd|dollar|\bpacks?\b|premium|hurry|last chance|buy now/i.test(t));
  ok(!money.length, `2026-12-08: in-game coins and looks only: no real money, packs, Premium or pressure in any of ${texts.length} lines` + (money.length ? ': ' + money[0] : ''));
  ok(texts.every((t) => t.length <= 60 + 3 + 120 && t.split(' / ')[0].length <= 60 && t.split(' / ')[1].length <= 120), 'every title fits 60 letters and every line 120 (Reminders.java clips there)');
  const shipped = fs.readdirSync(new URL('../android/app/src/main/res/drawable-nodpi/', import.meta.url)).filter((f) => /^note_.*\.jpg$/.test(f)).map((f) => f.slice(5, -4));
  ok(HE.PICS.every((k) => shipped.includes(k)) && HE.CATALOGUE.every((e) => e.vars.every((v) => { let p = v.pic || e.pic || 'hen'; if (typeof p === 'function') p = p(rich, at(5, 18)); return HE.PICS.includes(p) || p === 'eggs'; })), `every note names a picture card that ships (${shipped.length} cards in drawable-nodpi)`);
  // the cast's lines only when they are true
  const boss = HE.entry('boss'), ok1 = (c) => boss.vars.filter((v) => !v.ok || v.ok(c, G)).map((v) => v.k);
  const c1 = boss.vars.find((v) => v.k === 'c1'), w = (c) => c1.t(c).join(' ');
  ok(/snake/.test(w(rich)) && /Bandit/.test(w({ ...rich, bossKind: 'raccoon' })) && !ok1({ ...rich, bossKind: 'owl' }).includes('c1') && ok1({ ...rich, bossKind: 'owl' }).includes('c2'), 'the boss talks as himself: the snake\'s line only when the boss is the snake, Bandit\'s for Bandit, a boss with no line gets the plain cheeky one');
  ok(!HE.entry('spin1').vars.find((v) => v.k === 'c2').ok({ ...rich, nextFoe: 'frog' }, G), 'Coco\'s banana line only when the monkey waits in the next level');
  // the bandit: a new player starts from the defaults; taps teach it; it stays repeatable
  const s0 = mk({ eng: { her: { ok: 1 } } }), e = HE.entry('flame');
  const draw = (s, n = 200) => { const T = {}; for (let i = 0; i < n; i++) { const v = HE.pick(s, e, rich, G, at(1, 18) + i * DAY, 0); T[v.tone] = (T[v.tone] || 0) + 1; } return T; };
  const d0 = draw(s0);
  ok(d0.cheeky > 130 && d0.real > 10 && d0.progress > 10, `a new player: the default tone (cheeky) about 80%, the others explored: ${JSON.stringify(d0)}`);
  ok(JSON.stringify(draw(s0)) === JSON.stringify(d0) && HE.pick(s0, e, rich, G, at(3, 18), 0).k === HE.pick(mk({ eng: { her: { ok: 1 } } }), e, rich, G, at(3, 18), 0).k, 'seeded by the note itself: the same draw every time (tests and sim-players are stable)');
  // he taps the progress lines, never the cheeky ones
  const s1 = mk({ eng: { her: { ok: 1 } } });
  for (let i = 0; i < 12; i++) {
    const P = HE.plan(s1, { ...rich, hour: 18, seg: HE.segment({ stage: 'regular' }, { back: 0.3 }) }, at(i * 3, 20)), q = P;
    HE.opened(s1, q.tone === 'progress' ? q.tag : '', P.at + HOUR);
  }
  const B = HE.herState(s1).ban, d1 = draw(s1);
  ok(B.t.progress[0] > 0 && (B.t.cheeky || [0])[0] === 0 && d1.progress > 130, `taps teach it: he opens only the progress notes, and now progress leads (${JSON.stringify(d1)}; scores ${JSON.stringify(B.t)})`);
  const s2 = mk({ eng: { her: { ok: 1 } } }), P2 = HE.plan(s2, { ...rich, hour: 18, seg: G }, at(0, 20));
  const r = HE.opened(s2, P2.tag, P2.at + HOUR), b2 = HE.herState(s2).ban;
  ok(r.hit && r.id === P2.id && b2.v[`${P2.id}.${P2.v}`][0] === 1 && /^[a-z0-9]+~[a-z0-9]+~[a-z]+$/.test(P2.tag), `opened from the note's tag (${P2.tag}): that variant is credited with the tap`);
  const s3 = mk({ eng: { her: { ok: 1 } } }), P3 = HE.plan(s3, { ...rich, hour: 18, seg: G }, at(0, 20)); HE.opened(s3, P3.id, P3.at + HOUR);
  ok(HE.herState(s3).ban.v[`${P3.id}.${P3.v}`][0] === 1, 'a bare id (an older phone shell) credits the variant planned for it');
  const back = HE.herState({ eng: { her: JSON.parse(JSON.stringify(HE.herState(s1))) } });
  ok(JSON.stringify(back.ban) === JSON.stringify(HE.herState(s1).ban) && back.sent.some((q) => q.v), 'the scores and the variants survive being saved and loaded');
  const bb = HE.herState({ eng: { her: { ban: { t: { real: [5, 2], evil: [1, 1], cheeky: 'x' }, v: { 'spin.r1': [-3, 'y'], 'x y': [1, 1] } } } } }).ban;
  ok(bb.t.real[0] <= bb.t.real[1] && !bb.t.evil && !bb.t.cheeky && bb.v['spin.r1'][0] === 0 && !bb.v['x y'], 'broken scores are made safe');
  // matched to who they are (the strategy, section 4): collectors the chest, video fans the spin
  const seg = (m) => HE.segment({ stage: 'regular', mood: 'steady', spender: 'saver', video: 'some', taste: 'mixed', ...m }, { back: 0.3 });
  const first = (g, c) => HE.candidates({ unlocked: 12, chestDay: '2026-11-01', dailyOn: false, ...c }, g, at(1, 18), at(0, 18))[0].id;
  ok(seg({ taste: 'looks' }).taste === 'collector' && first(seg({ taste: 'looks' }), { starsToChest: 1, chestSkin: true, flame: 3 }) === 'chest1' && first(seg({}), { starsToChest: 1, chestSkin: true, flame: 3 }) === 'flame', 'a collector is told about the chest with the egg skin first; another player about his flame');
  ok(first(seg({ video: 'fan' }), { spins: 1, allDone: true, newContent: true }) === 'spin' && first(seg({}), { spins: 1, allDone: true, newContent: true }) === 'fresh', 'a video fan is told about his spin before new levels; another player the other way round');
  // a child never gets a note; nothing in the quiet hours, whatever the words
  ok(HE.plan(mk({ eng: { her: { ok: 1 } } }), { ...rich, child: true, hour: 18, seg: G }, at(0, 20)) === null, 'a child profile: no note at all');
  const all = []; for (const h of [5, 8, 9, 12, 20, 21, 23]) { const p = HE.plan(mk({ eng: { her: { ok: 1 } } }), { ...rich, hour: h, seg: G }, at(0, 20)); if (p) all.push(p, ...p.more); }
  ok(all.length > 20 && all.every((q) => new Date(q.at).getHours() >= 9 && new Date(q.at).getHours() < 21), `${all.length} notes over seven usual hours: none between 21:00 and 09:00`);
}
{ // 4. personal notes (2026-12-08): his coins, his own deal of the day, the looks, the sale, Christmas, co-op; each tap lands on the thing
  const now = at(15, 21, 30), D = (k) => PU.dayOf(at(15 + k, 12));
  const deals = {}; for (let k = 0; k < 8; k++) deals[D(k)] = { key: 'hen:pirate', name: 'Pirate Captain', price: 2630, was: 3750 };
  const c = { unlocked: 23, levels: 60, coins: 2600, looks: [{ key: 'skin:speckled', name: 'Speckled Egg', price: 1500 }, { key: 'hen:skier', name: 'Ski Champ', price: 2450 }, { key: 'hen:santa', name: 'Santa Hen', price: 2700 }], deals,
    sales: { [D(2)]: { name: 'Christmas outfits', keys: ['hen:santa', 'hen:elf', 'hen:reindeer'], list: 'Santa Hen, Little Elf and Reindeer', ends: 'Sunday' } }, xmasLeft: [{ key: 'hen:elf', name: 'Little Elf' }], coopDays: -1, chestDay: PU.dayOf(now), dailyOn: true, giftOk: true, hour: -1, seg: HE.segment({ stage: 'regular' }, { back: 0.3 }) };
  const s = mk({ eng: { her: { ok: 1, sent: Array.from({ length: 6 }, (_, i) => ({ t: at(i, 12), id: 'spin', open: i < 3 ? 1 : 0 })) } } }), P = HE.plan(s, c, now), L = [P, ...P.more], ids = L.map((q) => q.id);
  ok(['deal', 'xmas', 'coop', 'next', 'sale'].every((i) => ids.includes(i)), 'a week of notes speaks of his deal of the day, the sale, Christmas, co-op and his next level: ' + ids.join(' '));
  const dl = L.find((q) => q.id === 'deal'), sl = L.find((q) => q.id === 'sale');
  ok(dl.key === 'hen:pirate' && dl.pic === 'look_pirate' && /2,630|3,750|Pirate Captain/.test(dl.title + dl.text) && dl.land === 'deal', `today's deal: his own item, its card and its price in coins: "${dl.title} / ${dl.text}"`);
  ok(sl && new Date(sl.at).toDateString() === new Date(at(17, 12)).toDateString() && sl.key === 'hen:santa', 'the sale note only on the sale day itself');
  ok(L.filter((q) => q.id === 'coop').every((q) => q.p === 'evening' || [0, 6].includes(new Date(q.at).getDay())), 'co-op is suggested in the evening or at the weekend (a friend is around)');
  ok(HE.candidates({ ...c, coins: 2500 }, c.seg, at(16, 19), now, [], null, 'evening').some((q) => q.id === 'afford') && !HE.candidates({ ...c, coins: 1000 }, c.seg, at(16, 19), now, [], null, 'evening').some((q) => q.id === 'afford'), 'a look his coins buy is told only when his coins really buy it');
  const nr = HE.entry('near'), nc = { ...c, coins: 2400, perWin: 40 };
  ok(nr.when(nc) && /50 coins to Santa Hen|Ski Champ/.test(nr.vars[0].t(nc).join(' ')) && !nr.when({ ...c, coins: 1000, looks: [{ key: 'hen:santa', name: 'Santa Hen', price: 2700 }] }), 'a look a few wins away is told; one far away is not: ' + nr.vars[0].t(nc).join(' / '));
  const r = HE.opened(s, dl.tag, dl.at + HOUR);
  ok(r.hit && r.land === 'deal' && r.key === 'hen:pirate', 'a tap on the deal note opens the shop on that very item');
  ok(!HE.candidates({ ...c, xmasLeft: [] }, c.seg, at(16, 19), now, [], null, 'evening').some((q) => q.id === 'xmas') && !HE.entry('xmas').when(c, new Date(2027, 0, 9, 19).getTime()), 'the Christmas note only while he lacks a Christmas look, and only until January 6');
  ok(L.filter((q) => ['chest', 'gift', 'coins', 'level', 'spin'].includes(q.pic.replace('_x', ''))).every((q) => q.pic.endsWith('_x') === HE.xmasDay(q.at)), 'in the season the chest, gift, coins, level and spin cards come in snow');
}
console.log(bad ? `${bad} FAILED` : 'all ok');
process.exit(bad ? 1 : 0);
