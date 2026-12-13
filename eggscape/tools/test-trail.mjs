// The side trails' rules (src/trail.js, the trail's egg in src/economy.js): node tools/test-trail.mjs   (exits 1 on a failure). No browser.
// 2026-12-12 (mykee 20:39/20:40/22:36): a trail is no longer a branch behind a star lock. Its stops are REQUIRED road
// levels with their own numbers: the road leaves after a world's 4th level, runs the trail, and rejoins. The Farm keeps
// all nine stops, the Wild Woods all ten, every other world four. No gate: they unlock one after another like any level.
// (The old puzzle-piece lock, the trail's own pay, chest and Lucky Run picks went with the branch; their checks with them.)
import * as TR from '../src/trail.js';
import * as E from '../src/economy.js';
import * as R from '../src/road.js';
import { LEVELS } from '../src/data/levels.js';
import { readFileSync } from 'fs';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const T0 = TR.trailOf(0), T1 = TR.trailOf(1);

ok(TR.TRAILS.length === R.WORLD_N && TR.TRAILS.every((T) => T.levels.length === R.trailN(T.w)), `every world has a trail, as long as the road says (${TR.TRAILS.map((T) => T.levels.length).join(' ')})`);
ok(R.trailN(0) === 9 && R.trailN(1) === 10 && TR.TRAILS.slice(2).every((T) => T.levels.length === 4), 'the Farm keeps all nine stops, the Wild Woods all ten, the other worlds four each');
ok(TR.TRAILS.every((T) => T.levels.every((L, k) => L.id === R.trailId(T.w, k) && L.id === R.START[T.w] + R.TRAIL_AT + k + 1)), 'a trail level\'s id is its place on the road: right after the world\'s 4th level, one after another');
ok(TR.TRAILS.every((T) => T.levels.every((L) => { const Q = LEVELS[L.id - 1]; return Q && Q.id === L.id && Q.trail && Q.name === L.name && R.worldOfId(L.id) === T.w; })), 'every trail level is a road level: in the level list at its own number, in its own world');
ok(LEVELS.length === R.ROAD_N && LEVELS.filter((L) => L.trail).length === R.TRAIL_NS.reduce((a, n) => a + n, 0) && LEVELS.every((L, i) => L.id === i + 1), `the road is ${R.ROAD_N} levels in order, ${R.TRAIL_NS.reduce((a, n) => a + n, 0)} of them trail levels`);
ok(TR.TRAILS.every((T) => T.levels.every((L) => L.name && L.target >= 1 && (L.time > 0 || (L.rule === 'guard' && L.waves && L.waves.length > 0)))), 'a trail level has a name, a target and a clock (Guard the Nest has none: its waves are its clock)');
ok(T0.levels.map((L) => L.name).join() === 'Honeycomb,Frost Guard,Freeze Frame,Boom Guard,Square Dance,Twin Guards,Lights Out,Villain Brawl,Guard the Nest', 'the Farm trail keeps its nine stops in their order');
ok(T0.levels[7].rule === 'brawl' && T0.levels[8].rule === 'guard' && T0.levels[8].id === R.bossOf(0) - 1, 'the hard stops come last (22:38: a new player may meet them hard; the easing after 2-3 fails covers them): Villain Brawl, then Guard the Nest, right before the Farm\'s 5th level');
ok(T1.levels.length === 10 && new Set(T1.levels.map((L) => L.name)).size === 10, 'the Wild Woods trail has ten stops, ten names');
ok(R.bossOf(0) === 14 && LEVELS[R.bossOf(0) - 1].boss, 'the road rejoins: the Farm\'s boss level comes after its trail');

{ // no lock: the rules module has no gate, and never reads the wallet
  ok(['trailOpen', 'trailPieces', 'pieceNews', 'trailKeyId'].every((k) => !(k in TR)), 'no star lock and no road key: a trail level opens when the one before it is won, like any level');
  const src = readFileSync(new URL('../src/trail.js', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  ok(!/wallet|premium|purchase|coupon|\bads?\b/i.test(src), 'the rules module never reads the wallet, purchases, Premium or ads');
}
{ // each trail ends in its own egg, found on its last stop, never bought
  const withEgg = TR.TRAILS.filter((T) => T.skin);
  ok(withEgg.length >= 2 && withEgg.every((T) => E.SKINS[T.skin] && E.SKINS[T.skin].trail === T.w && E.TRAIL_SKINS.includes(T.skin) && !E.SKIN_ORDER.includes(T.skin)), 'a trail\'s egg is its own, and not on the shop\'s shelf');
  ok(withEgg.every((T) => T.levels.every((L, k) => TR.trailPrize(L.id) === (k === T.levels.length - 1 ? T.skin : null))), 'only the trail\'s last stop gives the egg');
  ok(LEVELS.filter((L) => !L.trail).every((L) => TR.trailPrize(L.id) === null), 'no core road level gives a trail egg');
  const MAIN = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  ok(/const prize = TRL\.trailPrize\(id\)/.test(MAIN) && /save\.wallet = E\.giftTrailSkin\(save\.wallet, prize\)/.test(MAIN), 'a win on that stop puts the egg in the wallet (main.js)');
  const w = { coins: 999999, skins: ['classic'], skin: 'classic' };
  ok(E.buySkin(w, 'sunflower') === null, 'the Sunflower egg cannot be bought, whatever the coins');
  const g = E.giftTrailSkin(w, 'sunflower');
  ok(g !== w && E.ownsSkin(g, 'sunflower') && g.skin === 'sunflower' && g.coins === w.coins, 'the win puts it in the wallet and on, and takes no coins');
  ok(E.giftTrailSkin(g, 'sunflower') === g && E.giftTrailSkin(w, 'golden') === w, 'given once; a shop egg is never given this way');
}
console.log(bad ? `Side trails: ${bad} FAILED` : 'Side trails: all checks pass');
process.exit(bad ? 1 : 0);
