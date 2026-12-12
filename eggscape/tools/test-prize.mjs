// The perfect run (0.8.21, src/prize.js): node tools/test-prize.mjs
// mykee 2026-12-02: "if the user beat all the levels in one go with 3 stars they could get a free skin or freebies".
// No browser. The run counts first-try three-star wins only, breaks only on a new level, is never moved by an old
// one; six in a row make a chest; ten chests at most; the prize is the first shelf look not owned, then a kit; and
// nothing in the module reads coins or purchases.
import fs from 'node:fs';
import { RUN_LEN, RUN_MAX, SHELF, KIT, runState, runView, noteRun, prizeFor, claimPrize } from '../src/prize.js';
import { defaultWallet, SKINS, HEN_SKINS, BOOSTERS, ownsSkin, ownsHenSkin, ownedCount, CHEST_SKINS } from '../src/economy.js';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const mk = (o = {}) => ({ wallet: { ...defaultWallet(), ...o } });
const win = (s, stars = 3, first = true) => noteRun(s, { won: true, stars, first });

{ const s = mk();
  for (let i = 1; i < RUN_LEN; i++) { const r = win(s); if (!(r.counted && !r.hit && r.n === i)) ok(false, `win ${i} counts`); }
  ok(runView(s).n === RUN_LEN - 1 && runView(s).len === RUN_LEN, 'five first-try three-star wins: 5 of 6');
  const r = win(s);
  ok(r.hit && r.n === RUN_LEN && runState(s).due === 1 && runState(s).n === 0, 'the sixth makes a chest due and the run starts again');
  const c = claimPrize(s);
  ok(c && c.prize.kind === 'look' && c.prize.key === SHELF[0] && ownsSkin(c.wallet, 'dino') && c.wallet.skin === 'classic', 'the chest: the first shelf look, owned, not put on');
  ok(c.wallet.coins === 0, 'no coins move');
  ok(runState(s).due === 0 && runState(s).got === 1 && claimPrize(s) === null, 'one chest, opened once');
}
{ const s = mk(); win(s); win(s); win(s);
  ok(noteRun(s, { won: true, stars: 2, first: false }).n === 3 && noteRun(s, { won: false, stars: 0, first: false }).n === 3, 'an old level (a replay, a loss on a second try) never moves the run');
  const r = win(s, 2);
  ok(r.broke && r.n === 0, 'a new level won with two stars breaks it');
  win(s); const r2 = noteRun(s, { won: false, stars: 0, first: true });
  ok(r2.broke && runState(s).n === 0, 'a new level lost on its first try breaks it');
  ok(noteRun(s, { won: false, stars: 0, first: true }).broke === false, 'breaking an empty run is nothing');
}
{ // the shelf walk follows what is owned, never the purse
  const rich = mk({ coins: 999999 }), poor = mk({ coins: 0 });
  ok(prizeFor(rich.wallet).key === prizeFor(poor.wallet).key && prizeFor(rich.wallet).worth === prizeFor(poor.wallet).worth, 'a full purse and an empty one: the same prize');
  const payer = mk({ payer: true, spend: 50, noAds: true });
  ok(prizeFor(payer.wallet).key === prizeFor(poor.wallet).key, 'a paying player: the same prize');
  const has = mk({ skins: ['classic', 'dino'], henSkins: ['classic', 'cocoa'] });
  ok(prizeFor(has.wallet).key === SHELF[2], 'looks already owned are stepped over');
  const all = mk({ skins: ['classic', ...SHELF.filter((k) => k.startsWith('skin:')).map((k) => k.slice(5))], henSkins: ['classic', ...SHELF.filter((k) => k.startsWith('hen:')).map((k) => k.slice(4))] });
  const P = prizeFor(all.wallet);
  ok(P.kind === 'kit' && P.boosts.join() === KIT.join(), 'the whole shelf owned: the booster kit');
  runState(all).due = 1; const c = claimPrize(all);
  ok(c && KIT.every((b) => ownedCount(c.wallet, b) === 1), 'the kit lands in the bag');
}
{ // the shelf itself
  const L = SHELF.map((k) => { const [w, id] = k.split(':'); return w === 'hen' ? HEN_SKINS[id] : SKINS[id]; });
  ok(L.every((T) => T && T.price >= 2000 && T.price <= 3750 && !T.premium && !T.world), 'every shelf look exists, is sold for 2000 to 3750 coins (0.8.23: the same looks, x2.5 with every look), is not Premium and not a world outfit');
  ok(SHELF.every((k) => !CHEST_SKINS.includes(k.slice(5))) && new Set(SHELF).size === SHELF.length, 'no star-chest skin on the shelf, nothing twice');
  ok(KIT.every((b) => BOOSTERS[b]), 'the kit is real boosters');
}
{ // ten chests at most
  const s = mk(); let hits = 0;
  for (let i = 0; i < RUN_LEN * (RUN_MAX + 3); i++) if (win(s).hit) hits++;
  ok(hits === RUN_MAX && runState(s).n === 0, `at most ${RUN_MAX} chests in a save`);
  let got = 0; while (claimPrize(s)) got++;
  ok(got === RUN_MAX && runState(s).got === RUN_MAX, 'every due chest can be opened');
}
{ // a broken save
  const s = { wallet: defaultWallet(), pr: { n: 'x', got: -4, due: 99 } };
  const p = runState(s);
  ok(p.n === 0 && p.got === 0 && p.due === RUN_MAX, 'a damaged record is brought into bounds');
}
{ const src = fs.readFileSync(new URL('../src/prize.js', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  ok(!/\.coins|payer|\.spend|noAds|premium\b(?!\))|lastBuyAt|\.bank/.test(src.replace(/T\.premium/g, '')), 'the module reads no coins, no purchase, no payer flag');
}
console.log(bad ? `Prize: ${bad} FAILED` : 'Prize: all checks pass');
process.exit(bad ? 1 : 0);
