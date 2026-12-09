// The sale calendar (2026-12-04, the accepted rules' section 3; mykee 16:41: "50% off on all the coins, 50% off on
// different set of skins ... some of the powers could go up to 50% off on the dollar value as well. That is extremely
// rare"). Pure, no imports, no clock: every answer is worked out from the calendar day alone, so it is the same for
// every player on the same day and the same on every replay of that day. Nothing here reads a save, coins, purchases,
// Premium or ads (tools/test-sales.mjs checks the source). node tools/test-sales.mjs
//
// Three kinds of sale, each a real lower price (the list price is the "was", never a made-up one):
//   set    a themed set of three egg skins or three hen outfits at half price, one weekend in two (Saturday and
//          Sunday; "until Sunday" is all it ever says about the end: no countdown);
//   power  two chosen power-ups or power chicks at half price, one day in ten, never all of them ("until tonight");
//   money  one coin pack or the power bundle at half its dollar price, two days a month. It needs sale products of its
//          own in Play Console and App Store Connect (MONEY_SKUS below); until mykee sets them up it stays OFF
//          (SALES.money.on), and the web portals sell nothing, so it never shows there.
// No price is ever lower than half of its list price: a sale and the half-price ticket do not stack (the sale wins and
// the ticket is kept for something else), and Today's Deal never picks an item that is on sale that day.
export const SALES = {
  floor: 0.5, // the lowest any price may go, as a share of its list price
  set: { off: 0.5, everyWeekends: 2, ends: 'Sunday' },
  power: { off: 0.5, everyDays: 10, phase: 7, n: 2, ends: 'tonight' },
  money: { on: false, off: 0.5, perMonth: 2 },
};
// The themed sets, three items each, in turn: a sale weekend takes the next one. Keys are the shop's own keys.
export const SALE_SETS = [
  { id: 'xmas-eggs', name: 'Christmas eggs', keys: ['skin:bauble', 'skin:candy', 'skin:frosty'] },
  { id: 'xmas-hens', name: 'Christmas outfits', keys: ['hen:santa', 'hen:elf', 'hen:reindeer'] },
  { id: 'wild-eggs', name: 'Wild eggs', keys: ['skin:dino', 'skin:gator', 'skin:lava'] },
  { id: 'road-hens', name: 'On the road', keys: ['hen:farmer', 'hen:lumberjack', 'hen:skier'] },
  { id: 'shiny-eggs', name: 'Shiny eggs', keys: ['skin:galaxy', 'skin:pearl', 'skin:robot'] },
  { id: 'work-hens', name: 'Hard at work', keys: ['hen:miner', 'hen:firefighter', 'hen:scientist'] },
  { id: 'pattern-eggs', name: 'Patterned eggs', keys: ['skin:speckled', 'skin:striped', 'skin:thunder'] },
  { id: 'sea-hens', name: 'By the water', keys: ['hen:pirate', 'hen:diver', 'hen:fisher'] },
];
// what a power sale may pick from: the eight power-ups and the six level chicks (the premium chicks and the Chick
// Charge are not on it). Two a sale day, so never all of them.
export const POWER_POOL = ['boost:stone', 'boost:golden', 'boost:time', 'boost:rewind', 'boost:sponge', 'boost:nest', 'boost:snips', 'boost:scare', 'chick:freeze', 'chick:thunder', 'chick:bomb', 'chick:decoy', 'chick:tornado', 'chick:glue'];
// the money sale: the product on sale and the sale product it would need in the stores (half its dollar price)
export const MONEY_SKUS = { coins_850: 'coins_850_half', coins_1500: 'coins_1500_half', coins_3300: 'coins_3300_half', bundle_helper: 'bundle_helper_half' };

// ---- the day
// a day key ('2026-12-04' or '2026-12-4', the game's own) -> days since 1970-01-01 (UTC), or NaN
export function dayNum(day) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(day || ''));
  if (!m) return NaN;
  return Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5);
}
export const weekday = (n) => (((n + 4) % 7) + 7) % 7; // 0 Sunday .. 6 Saturday (1970-01-01 was a Thursday)
const keyOf = (n) => { const d = new Date(n * 864e5); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`; };
const mix = (n) => { let h = (n * 2654435761) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; return h >>> 0; };

// ---- the three calendars
// the weekend a day belongs to (its Saturday's number / 7), or null on a weekday
const weekendOf = (n) => { const wd = weekday(n); return wd === 6 ? Math.floor(n / 7) : wd === 0 ? Math.floor((n - 1) / 7) : null; };
function setSale(n) {
  const w = weekendOf(n);
  if (w == null || w % SALES.set.everyWeekends) return null;
  // (2026-12-09: the Christmas looks are sold 1 December to 6 January only: in the season its sale weekends are theirs,
  // eggs and outfits in turn; out of it the other sets take turns)
  const d = new Date(n * 864e5), xm = d.getUTCMonth() === 11 || (d.getUTCMonth() === 0 && d.getUTCDate() <= 6);
  const pool = SALE_SETS.filter((q) => q.id.startsWith('xmas') === xm), S = pool[Math.floor(w / SALES.set.everyWeekends) % pool.length];
  return { kind: 'set', id: S.id, name: S.name, keys: S.keys.slice(), off: SALES.set.off, ends: SALES.set.ends };
}
function powerSale(n) {
  if (((n % SALES.power.everyDays) + SALES.power.everyDays) % SALES.power.everyDays !== SALES.power.phase) return null;
  const L = POWER_POOL.length, h = mix(n), a = h % L, b = (a + 1 + ((h >>> 8) % (L - 1))) % L;
  return { kind: 'power', id: 'power-' + n, name: 'Power sale', keys: [POWER_POOL[a], POWER_POOL[b]], off: SALES.power.off, ends: SALES.power.ends };
}
// two days of each month, picked from the month alone (one in its first half, one in its second)
function moneyDays(y, m) { const h = mix(y * 12 + m + 7919); return [1 + (h % 14), 15 + ((h >>> 5) % 13)]; }
function moneySale(n, o) {
  if (!(SALES.money.on || o.money) || o.web) return null;
  const d = new Date(n * 864e5), y = d.getUTCFullYear(), m = d.getUTCMonth();
  if (!moneyDays(y, m).includes(d.getUTCDate())) return null;
  const skus = Object.keys(MONEY_SKUS), sku = skus[mix(n) % skus.length];
  return { kind: 'money', id: 'money-' + n, name: 'Half price', keys: ['iap:' + sku], sku, saleSku: MONEY_SKUS[sku], off: SALES.money.off, ends: 'tonight' };
}
// every sale on a day: [{ kind, id, name, keys, off, ends }] (set first, then power, then money). o: { web, money }
// (money: true pretends the money sale is switched on, for the calendar's counts and the tests; the game never passes it)
export function salesOn(day, o = {}) {
  const n = dayNum(day);
  if (!Number.isFinite(n)) return [];
  return [setSale(n), powerSale(n), moneySale(n, o)].filter(Boolean);
}
// the sale an item is in today (its key: 'skin:dino', 'hen:santa', 'boost:stone', 'chick:bomb', 'iap:coins_850'), or null
export function saleOf(key, day, o = {}) { return salesOn(day, o).find((S) => S.keys.includes(key)) || null; }
export const isSaleDay = (day, o = {}) => salesOn(day, o).length > 0;

// ---- the price
// a sale price: off the list price, never under SALES.floor of it, a whole number
export const salePrice = (list, off) => { const L = Math.max(0, Math.floor(Number(list) || 0)); return L > 0 ? Math.max(Math.ceil(L * SALES.floor), Math.round(L * (1 - Math.max(0, Math.min(1, off || 0))))) : 0; };
// the price to pay for an item today, given its list price, its sale (or null) and whether a half-price ticket is held:
// -> { price, was, sale (it is the sale price), ticket (the ticket would be used) }. The sale wins; they never stack.
export function bestPrice(list, sale, ticket = false, ticketOff = 0.5) {
  const was = Math.max(0, Math.floor(Number(list) || 0));
  if (!was) return { price: 0, was: 0, sale: false, ticket: false };
  if (sale) return { price: salePrice(was, sale.off), was, sale: true, ticket: false };
  if (ticket) return { price: Math.max(Math.ceil(was * SALES.floor), Math.max(5, Math.round((was * (1 - ticketOff)) / 5) * 5)), was, sale: false, ticket: true };
  return { price: was, was, sale: false, ticket: false };
}

// ---- the calendar over a stretch of days (the report and the tests): counts per kind, and the days themselves
export function calendar(fromDay, days = 30, o = {}) {
  const n0 = dayNum(fromDay), out = { set: 0, power: 0, money: 0, days: [] };
  for (let i = 0; i < days; i++) {
    const k = keyOf(n0 + i), L = salesOn(k, o);
    for (const S of L) out[S.kind]++;
    if (L.length) out.days.push({ day: k, sales: L.map((S) => `${S.kind}:${S.keys.join('+')}`) });
  }
  return out;
}
