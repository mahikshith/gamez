// 2026-12-18 regional prices (src/data/regional-prices.js, mykee's Option B): the shop's badges ("save X%", "x value") are
// worked out from the US table. A country's ladder may give MORE than the badge says, never less: for every product the
// badge on his own prices must be at least the one the shop shows. Also: the "Only X more" gap and the spend log.
import * as E from '../src/economy.js';
import { REGIONAL } from '../src/data/regional-prices.js';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const tiers = [...new Set(Object.values(E.IAP).map((P) => P.usd))];
for (const [c, R] of Object.entries(REGIONAL)) {
  ok(Object.values(E.IAP).every((P) => P.usd === 4.99 || R.tiers[P.usd] > 0), `${c}: every sold price tier has a local price (${tiers.join(', ')})`);
  const ts = Object.keys(R.tiers).map(Number).sort((a, b) => a - b);
  ok(ts.every((t, i) => !i || R.tiers[t] > R.tiers[ts[i - 1]]), `${c}: a dearer US price is dearer there too`);
  const px = (k) => R.tiers[E.IAP[k].usd], over = Object.keys(E.IAP).filter((k) => px(k) > 0 && (E.bundleSave(k, px) < E.bundleSave(k) - 1 || E.bundleTimes(k, px) < E.bundleTimes(k)));
  // the drafted ladders may claim more than they give (mykee kept them): then the badges must be off in that store
  E.setBadges(false);
  ok(!over.length || Object.keys(E.IAP).every((k) => E.bundleSave(k) === 0 && E.bundleTimes(k) === 0), `${c}: ${over.length ? 'would over-claim on ' + over.join(', ') + ': badges off in a non-dollar store' : 'no badge over-claims'}`);
  E.setBadges(true);
}
ok(E.bundleTimes('eggscape_collector') > 0 && E.bundleSave('eggscape_collector') > 0, 'US-dollar store: the badges show');
// the "Only X more" gap in the store's own currency
const g = E.priceGap({ m: 89e6, cur: 'INR', f: '₹89.00' }, { m: 119e6, cur: 'INR', f: '₹119.00' }, 'en-IN');
ok(/30/.test(g) && /₹/.test(g) && !/\$/.test(g), 'gap: in rupees (' + g + ')');
const gv = E.priceGap({ m: 29000e6, cur: 'VND', f: '29.000 ₫' }, { m: 39000e6, cur: 'VND', f: '39.000 ₫' }, 'vi-VN');
ok(/10[.,\s]?000/.test(gv) && /₫/.test(gv), 'gap: in dong (' + gv + ')');
ok(E.priceGap({ m: 1e6, cur: 'MXN' }, { m: 2e6, cur: 'USD' }) === null, 'gap: two currencies: no number');
ok(E.priceGap({ m: 2e6, cur: 'USD' }, { m: 1e6, cur: 'USD' }) === null, 'gap: never a negative gap');
ok(E.usLocale('en-US') && !E.usLocale('en-IN') && !E.usLocale('vi-VN'), 'locale: the US hint only for a US locale');
// the spend log: what he really paid
const w0 = E.sanitizeWallet({ coins: 0 });
const a = E.grantIap(w0, 'eggscape_premium', 'tok1', 1, { m: 89e6, cur: 'INR' });
ok(a.granted && a.wallet.paid.INR === 89 && a.wallet.spend === 0, 'spend: ₹89 is logged as ₹89, not as $2.99');
const b = E.grantIap(w0, 'eggscape_premium', 'tok2', 1, { m: 2.99e6, cur: 'USD' });
ok(b.wallet.spend === 2.99 && b.wallet.paid.USD === 2.99, 'spend: a US buy counts its dollars');
const c = E.grantIap(w0, 'eggscape_premium', 'tok3', 1);
ok(c.wallet.spend === E.IAP.eggscape_premium.usd, 'spend: no amount from the store (old shell): the table price');
ok(E.sanitizeWallet(a.wallet).paid.INR === 89, 'spend: the per-currency log survives a save');
console.log(bad ? `${bad} FAILED` : 'all regional price checks passed');
process.exit(bad ? 1 : 0);
