// The invite card (2026-12-08, mykee: "if the user hasn't tested the shop or co-op, we should show a pop-up"; "remind
// them ... a ghost finger"): node tools/test-invite.mjs (exits 1 on a failure). Rules in src/tour.js (INVITE, FEAT).
import * as TR from '../src/tour.js';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const st = (n) => { const o = {}; for (let i = 1; i <= n; i++) o[i] = 3; return o; };
const mk = (won, o = {}) => ({ unlocked: won + 1, stars: st(won), seen: { tourShop: 1 }, offers: { sessions: 3 }, dir: { recent: [], att: {}, spent: { all: 0 } }, feat: { n: won + 2, at: {} }, ...o });
const C = (won, o = {}) => ({ screen: 'levels', won, rich: true, shopOpened: false, coopPlayed: false, ...o });
ok(TR.invitePick(mk(6), C(6)) === null && TR.invitePick(mk(7), C(7)) === 'shop', 'the shop card from level 7 won, not before');
ok(TR.invitePick(mk(7), C(7, { rich: false })) === null && TR.invitePick(mk(8), C(8, { rich: false })) === 'coop', 'no shop card while his coins buy nothing; co-op from level 8');
ok(TR.invitePick(mk(9), C(9, { shopOpened: true, coopPlayed: true })) === null, 'he opened both himself: never a card');
ok(TR.invitePick(mk(9), C(9, { screen: 'play' })) === null && TR.invitePick(mk(9), C(9, { busy: true })) === null && TR.invitePick(mk(9), C(9, { sessDone: true })) === null, 'only on a quiet map, one a session');
const s = mk(8); TR.inviteMark(s, 'shop');
ok(TR.invitePick(s, C(8)) === null, 'right after a card: no second one');
s.feat.n += 2; ok(TR.invitePick(s, C(10)) === 'coop', 'two levels later the other card may come');
TR.inviteMark(s, 'coop'); s.feat.n += 3; ok(TR.invitePick(s, C(13, { shopOpened: true })) === null, '"Later" on co-op: not back before five more levels');
s.feat.n += 2; ok(TR.invitePick(s, C(15, { shopOpened: true })) === 'coop', 'five levels later it comes back');
const m = mk(8); for (let i = 0; i < TR.INVITE.coop.max - 1; i++) { TR.inviteMark(m, 'coop'); m.feat.n += 6; }
ok(TR.invitePick(m, C(40, { shopOpened: true })) === 'coop', `still asked after ${TR.INVITE.coop.max - 1} times (2026-12-13: five at most on the 111-level road)`);
TR.inviteMark(m, 'coop'); m.feat.n += 6;
ok(TR.INVITE.coop.max === 5 && TR.invitePick(m, C(50, { shopOpened: true })) === null, 'five times at most, then only the feature finger');
ok(TR.FEAT.keys.includes('coop') && TR.FEAT.screens.includes('title'), 'the feature finger points at Co-op on the home page now and then');
console.log(bad ? `${bad} FAILED` : 'all ok');
process.exit(bad ? 1 : 0);
