// THE PERFECT RUN (0.8.21). mykee 2026-12-02 12:07: "if the user beat all the levels in one go with 3 stars they could
// get a free skin or freebies ... before that we also need to check [what] they have ... dynamic things to increase
// more fun".
//
// A level COUNTS when it is won with three stars on its first try ever. RUN_LEN such levels in a row (a world's worth)
// open the Perfect chest. The run breaks only on a NEW level (its first try lost, or won with fewer stars); going back
// to an old level for stars neither counts nor breaks it, so replaying is never punished. RUN_MAX chests in a save
// (the 60-level road holds ten runs): a bounded gift, not a coin mine.
//
// The prize is a LOOK (an egg skin or a hen outfit) from one fixed shelf, the first the player does not own yet, so
// nobody is handed something twice; with the whole shelf owned it is a kit of boosters. That is the only thing the
// prize reads: what is owned, to pick its FORM.
//
// Fair by rule (feedback-eggscape-fair-engine): the run reads stars and tries only. Nothing here reads the purse, a
// purchase, a video, Premium or what anybody paid, and nobody gets less because a purse is full. The same shelf, in the
// same order, for everyone. Pure functions over the save; the game (main.js) draws the chest.
import { SKINS, HEN_SKINS, BOOSTERS, giftBooster, sanitizeWallet, ownsSkin, ownsHenSkin } from './economy.js';

export const RUN_LEN = 6; // a world's worth of levels
export const RUN_MAX = 10; // chests in one save
// the shelf, in order: looks sold for coins, about 900 to 1400 each (never a Premium look, never a star chest's skin,
// never a world's own outfit: those have their own way in)
export const SHELF = ['skin:dino', 'hen:cocoa', 'skin:thunder', 'hen:snowy', 'skin:treasure', 'hen:elf', 'skin:gator', 'skin:galaxy', 'skin:lava', 'hen:santa', 'skin:pearl', 'hen:reindeer', 'skin:robot'];
export const KIT = ['golden', 'rewind', 'snips']; // the whole shelf owned: three boosters (about the shelf's worth in coins)

const int = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(Number(v) || 0)));
export function runState(save) {
  const p = save.pr && typeof save.pr === 'object' ? save.pr : (save.pr = {});
  p.n = int(p.n, 0, RUN_LEN - 1); p.got = int(p.got, 0, RUN_MAX); p.due = int(p.due, 0, RUN_MAX - p.got);
  return p;
}
// what the win page shows: { n, len, open } (open: chests may still be won)
export function runView(save) { const p = runState(save); return { n: p.n, len: RUN_LEN, open: p.got + p.due < RUN_MAX }; }

// A level ended. o: { won, stars, first } (first: no try on this level before this one).
// Returns { n, counted, broke, hit } (hit: the run is complete, a chest is due).
export function noteRun(save, o) {
  const p = runState(save), out = { n: p.n, counted: false, broke: false, hit: false };
  if (!o || !o.first || p.got + p.due >= RUN_MAX) return out; // an old level: nothing moves
  if (o.won && o.stars >= 3) {
    p.n++; out.counted = true;
    if (p.n >= RUN_LEN) { p.n = 0; p.due++; out.hit = true; out.n = RUN_LEN; return out; }
  } else { out.broke = p.n > 0; p.n = 0; }
  out.n = p.n;
  return out;
}

const lookOf = (key) => {
  const [what, id] = key.split(':'), T = what === 'hen' ? HEN_SKINS[id] : SKINS[id];
  return T && !T.premium && T.price > 0 ? { kind: 'look', key, what: what === 'hen' ? 'hen' : 'skin', id, name: T.name, worth: T.price } : null;
};
// the prize this wallet would open now (the same shelf walk for everyone)
export function prizeFor(wallet) {
  for (const key of SHELF) {
    const L = lookOf(key);
    if (L && !(L.what === 'hen' ? ownsHenSkin(wallet, L.id) : ownsSkin(wallet, L.id))) return L;
  }
  return { kind: 'kit', boosts: KIT.filter((b) => BOOSTERS[b]), worth: KIT.reduce((a, b) => a + (BOOSTERS[b] ? BOOSTERS[b].price : 0), 0) };
}
// Open a chest that is due: { wallet, prize } (the look is owned, not put on: the player chooses), or null.
// o.lend (2026-12-04, the accepted draft 7.2b): the boosters are not put in the bag; main.js lends them for the next try
export function claimPrize(save, o = {}) {
  const p = runState(save);
  if (p.due < 1) return null;
  const prize = prizeFor(save.wallet);
  let w = sanitizeWallet(save.wallet);
  if (prize.kind === 'look') {
    if (prize.what === 'hen') w.henSkins = [...w.henSkins, prize.id]; else w.skins = [...w.skins, prize.id];
  } else if (!o.lend) for (const b of prize.boosts) w = giftBooster(w, b); // (a full stack pays the gift share in coins: economy.js)
  p.due--; p.got++;
  return { wallet: w, prize };
}
