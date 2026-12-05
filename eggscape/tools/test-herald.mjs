// The Herald's timing, count and words (2026-12-05, mykee: "a dynamic notification strategy ... at a particular point
// of time ... cool, cheesy notifications that the user might want to click on ... how many times"): node tools/test-herald.mjs
// (exits 1 on a failure). The older Herald rules (truth, segments, the ask card, the back-off) are in test-engine.mjs.
import * as PU from '../src/engine/pulse.js';
import * as HE from '../src/engine/herald.js';
import { defaultWallet } from '../src/economy.js';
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
  const P = HE.plan(s, C(s, at(0, 20, 10)), at(0, 20, 10));
  ok(P && hm(P.at) === '19:30' && new Date(P.at).getDate() === 24, 'the next note: about ten minutes before the evening window, the next day: ' + (P && new Date(P.at).toString().slice(0, 21)));
  ok([P, ...P.more].every((q) => { const d = new Date(q.at).getDay(); return d === 0 || d === 6 || hm(q.at) === '19:30'; }), 'every weekday note of the series at 19:30');
  const F = HE.plan(s, C(s, at(4, 21)), at(4, 21)), wk = [F, ...F.more].filter((q) => [0, 6].includes(new Date(q.at).getDay()));
  ok(wk.length >= 2 && wk.every((q) => hm(q.at) === '19:30'), 'a weekend with no weekend play yet uses the weekday windows: ' + wk.map((q) => hm(q.at)).join(' '));
  // same day, he came back: the window he played LONGEST in leads
  const t = mk({ eng: { her: { ok: 1 } } });
  for (let d = 0; d < 5; d++) { play(t, at(d, 13, 10), 30); play(t, at(d, 19, 40), 6); }
  const Q = HE.plan(t, C(t, at(4, 21)), at(4, 21));
  ok(hm(Q.at) === '13:00', 'a long lunch game and a short evening one: the note goes ten minutes before lunch: ' + hm(Q.at));
  // weekends their own
  const u = mk({ eng: { her: { ok: 1 } } });
  for (let d = 0; d < 7; d++) if (d < 5) play(u, at(d, 18, 30), 20); else play(u, at(d, 10, 0), 40);
  const U = HE.plan(u, C(u, at(10, 21)), at(10, 21)), byDay = [U, ...U.more].map((q) => `${['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][new Date(q.at).getDay()]} ${hm(q.at)}`);
  ok([U, ...U.more].some((q) => [0, 6].includes(new Date(q.at).getDay())) && [U, ...U.more].every((q) => hm(q.at) === ([0, 6].includes(new Date(q.at).getDay()) ? '9:50' : '18:20')), 'weekdays at 18:20, weekends at 9:50: ' + byDay.join(', '));
  // a window in the quiet hours is skipped for the next best; nothing is ever in the quiet hours
  const v = mk({ eng: { her: { ok: 1 } } });
  for (let d = 0; d < 5; d++) { play(v, at(d, 22, 0), 40); play(v, at(d, 17, 0), 10); }
  const V = HE.plan(v, C(v, at(4, 23)), at(4, 23));
  ok([V, ...V.more].every((q) => hm(q.at) === '16:50'), 'his best window is at 22:00, in the quiet hours: told before the 17:00 one instead: ' + hm(V.at));
  const x = mk({ eng: { her: { ok: 1 } } });
  for (let d = 0; d < 5; d++) play(x, at(d, 7, 0), 30);
  const X = HE.plan(x, C(x, at(4, 8)), at(4, 8));
  ok(X === null || [X, ...X.more].every((q) => new Date(q.at).getHours() >= 9 && new Date(q.at).getHours() < 21), 'an early bird whose window has closed by nine: never told before nine' + (X ? ' (' + hm(X.at) + ', his usual hour)' : ''));
  // sleep gaps: hours with no play in 14 days
  const G = PU.gaps(s, at(4, 21));
  ok(G[3] && G[10] && !G[13] && !G[19], 'sleep gaps: 3:00 and 10:00 are empty hours, 13 and 19 are not');
  ok(HE.slotDay(at(6, 0), { win: { days: 5, wd: [], we: [], gaps: G }, hour: 10 }) === -1 && HE.slotDay(at(6, 0), { win: { days: 5, wd: [], we: [], gaps: G }, hour: 19 }) > 0, 'his usual hour (no windows) that is now a sleep gap: no note that day; an hour he plays in: a note');
  ok(PU.gaps(mk(), at(0, 9)).every((g) => !g), 'a new player has no sleep gaps yet (nothing is known)');
  // a new player: the clock time of his first session, the next day
  const n = mk({ eng: { her: { ok: 1 } } });
  play(n, at(2, 15, 20), 12);
  const N = HE.plan(n, C(n, at(2, 15, 40)), at(2, 15, 40));
  ok(N && hm(N.at) === '15:20' && new Date(N.at).getDate() === 26, 'a new player who first played Wednesday 15:20: the first note Thursday 15:20: ' + new Date(N.at).toString().slice(0, 21));
  const o = mk({ eng: { her: { ok: 1 } } });
  play(o, at(2, 23, 5), 12);
  ok(hm(HE.plan(o, C(o, at(2, 23, 30)), at(2, 23, 30)).at) === '20:50', 'a new night owl: told at 20:50, never in the quiet hours');
  // the record survives a save and a broken one is made safe
  const back = PU.pulseState({ eng: { pulse: JSON.parse(JSON.stringify(PU.pulseState(s))) } });
  ok(JSON.stringify(back.mins) === JSON.stringify(PU.pulseState(s).mins) && back.st.wd[19] === 40, 'the minutes per hour survive being saved and loaded');
  const b = PU.pulseState({ eng: { pulse: { mins: { wd: [1, 'x'], we: new Array(24).fill(-5) }, st: { wd: new Array(24).fill(99) }, last: 'no' } } });
  ok(b.mins.wd.length === 24 && b.mins.we.every((v) => v === 0) && b.st.wd.every((v) => v === 59) && b.last.length === 24, 'a broken record is made safe');
  // decay: two weeks later the old habit counts half
  const e = mk(); play(e, at(0, 12, 0), 20); const m0 = PU.pulseState(e).mins.wd[12]; PU.open(e, at(14, 12, 0));
  ok(Math.abs(PU.pulseState(e).mins.wd[12] - m0 / 2) < 0.05, `two weeks on, an old window counts half (${m0} > ${PU.pulseState(e).mins.wd[12]} minutes)`);
}
{ // 2. how many: earned by his taps over the last six notes
  const W = { days: 9, wd: [{ h: 18, m: 0, len: 1, min: 60 }], we: [], gaps: new Array(24).fill(false), first: 18 * 60, weekend: false };
  const who = (taps, n = 6) => { const s = mk({ eng: { her: { ok: 1, sent: Array.from({ length: n }, (_, i) => ({ t: at(-40 + i * 3, 18), id: 'spin', open: i < taps ? 1 : 0 })) } } }); return s; };
  const run = (s, o = {}) => { const p = HE.plan(s, { unlocked: 12, chestDay: '2026-11-23', dailyOn: true, giftOk: true, spins: 1, flame: 3, starsToChest: 1, hour: -1, win: { ...W, ...o }, seg: HE.segment({ stage: 'regular' }, { back: 0.3 }) }, at(0, 20)); return p ? [p, ...p.more].map((q) => q.at) : []; };
  const span = (ats) => { const d = ats.map((t) => Math.round((t - at(0, 18)) / DAY)); return d; };
  const maxIn7 = (ats) => Math.max(0, ...ats.map((t) => ats.filter((u) => u <= t && u > t - 6.5 * DAY).length));
  const gapMin = (ats) => Math.min(99, ...ats.slice(1).map((t, i) => Math.round((t - ats[i]) / DAY)));
  const hi = run(who(3)), mid = run(who(1)), lo = run(who(0)), fr = run(who(0, 2));
  ok(HE.cadence(who(3)) === 'daily' && HE.cadence(who(1)) === 'other' && HE.cadence(who(0)) === 'weekly' && HE.cadence(who(0, 2)) === 'fresh', 'cadence from the tap rate: 3/6 daily, 1/6 every other day, 0/6 weekly, two notes only: too few to judge');
  ok(gapMin(hi) === 1 && maxIn7(hi) === 4, `40% or more tapped: one a day, four in a week at most (days ${span(hi).join(', ')})`);
  ok(gapMin(mid) >= 2 && maxIn7(mid) <= 3, `10% to 40%: every other day at most (days ${span(mid).join(', ')})`);
  ok(gapMin(lo) >= 7 && maxIn7(lo) === 1, `under 10%: weekly (days ${span(lo).join(', ')})`);
  ok(fr.length === 6 && span(fr).join() === '1,2,4,8,15,30', `too few notes to judge: the series as before (days ${span(fr).join(', ')})`);
  // a weekend player: one extra note on a weekend day, beyond his cadence
  const wl = run(who(0), { weekend: true, we: [{ h: 10, m: 0, len: 2, min: 50 }] }), wd = wl.filter((t) => [0, 6].includes(new Date(t).getDay()));
  ok(wl.length === lo.length + 1 && wd.length >= 1 && new Date(wd[0]).getHours() === 9, `a weekend player under 10%: one extra note on the weekend, at 9:50 (days ${span(wl).join(', ')})`);
  const wh = run(who(3), { weekend: true, we: [{ h: 10, m: 0, len: 2, min: 50 }] });
  ok(wh.length <= 6 && maxIn7(wh) <= 5, `the extra weekend note never makes more than six in a series, nor more than one over the cap (days ${span(wh).join(', ')})`);
  // six unanswered: the series ends; nothing more until he comes back
  const s = who(3); const P = HE.plan(s, { unlocked: 12, chestDay: '2026-11-23', dailyOn: true, giftOk: true, spins: 1, flame: 3, starsToChest: 1, hour: -1, win: W, seg: HE.segment({ stage: 'regular' }, { back: 0.3 }) }, at(0, 20));
  const all = [P, ...P.more]; HE.opened(s, '', all[all.length - 1].at + DAY);
  ok(all.length <= 6 && HE.herState(s).ignored === all.length && HE.cadence(s) === 'weekly', `the whole series unanswered (${all.length}): filed as ignored, and the next series is weekly`);
}
{ // 3. tones and variants: the game learns which words this player taps
  const rich = { unlocked: 3, spins: 2, spinLeft: 1, flame: 3, stuck: 4, stuckBoost: 'Stone Shell', starsToWorld: 2, nextWorld: 'Frost Peak', starsToChest: 1, chestSkin: true, nextBoss: 12, bossKind: 'snake', nextFoe: 'monkey', quest: 'The Lost Egg', chestDay: '2026-11-01', dailyOn: true, videosOn: true, videoDay: '2026-11-01', premium: true, charges: 0, chargeMax: 3, premDay: '2026-11-01', allDone: true, newContent: true, giftOk: true };
  const G = HE.segment({ stage: 'new' }, {});
  ok(HE.CATALOGUE.every((e) => e.vars.length >= 3 && e.vars.length <= 5 && ['real', 'cheeky', 'progress'].every((t) => e.vars.some((v) => v.tone === t)) && new Set(e.vars.map((v) => v.k)).size === e.vars.length), 'every note has 3 to 5 variants, all three tones, each its own key');
  ok(HE.CATALOGUE.every((e) => e.vars.filter((v) => !v.ok).length >= 3), 'and at least three that need nothing more than the note itself');
  const texts = []; for (const e of HE.CATALOGUE) for (const v of e.vars) for (const c of [rich, { ...rich, spins: 1, flame: 2, starsToWorld: 1, chestSkin: false }]) texts.push(v.t(c, at(5, 18), at(0, 18)).join(' / '));
  const money = texts.filter((t) => /coin|price|buy|sale|offer|shop|\$|deal|discount|store|premium|limited|hurry/i.test(t));
  ok(!money.length, `no money words in any of ${texts.length} lines (coin, price, buy, sale, offer, shop, $)` + (money.length ? ': ' + money[0] : ''));
  ok(texts.every((t) => t.length <= 60 + 3 + 120 && t.split(' / ')[0].length <= 60 && t.split(' / ')[1].length <= 120), 'every title fits 60 letters and every line 120 (Reminders.java clips there)');
  ok(HE.CATALOGUE.every((e) => e.vars.every((v) => { const p = typeof v.pic === 'function' ? v.pic(rich) : v.pic; return HE.PICS.includes(p); })), 'every variant names a picture that ships: ' + HE.PICS.join(' '));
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
console.log(bad ? `${bad} FAILED` : 'all ok');
process.exit(bad ? 1 : 0);
