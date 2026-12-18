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
  const px = (k) => R.tiers[E.IAP[k].usd];
  for (const k of Object.keys(E.IAP).filter((k) => px(k) > 0)) {
    const us = [E.bundleSave(k), E.bundleTimes(k)], lo = [E.bundleSave(k, px), E.bundleTimes(k, px)];
    ok(lo[0] >= us[0] - 1 && lo[1] >= us[1], `${c} ${k}: badges never overclaim (save ${us[0]}% shown, ${lo[0]}% true, 1 point of rounding; ${us[1]}x shown, ${lo[1]}x true)`);
  }
  const ts = Object.keys(R.tiers).map(Number).sort((a, b) => a - b);
  ok(ts.every((t, i) => !i || R.tiers[t] > R.tiers[ts[i - 1]]), `${c}: a dearer US price is dearer there too`);
  ok(ts.every((t) => Math.abs(R.tiers[t] / R.tiers[ts[0]] / (t / ts[0]) - 1) <= 0.01), `${c}: the ladder keeps the US steps within 1% (${ts.map((t) => (R.tiers[t] / R.tiers[ts[0]]).toFixed(2)).join(' : ')} vs ${ts.map((t) => (t / ts[0]).toFixed(2)).join(' : ')})`);
}
// the "Only X more" gap in the store's own currency
const g = E.priceGap({ m: 90e6, cur: 'INR', f: '₹90.00' }, { m: 120e6, cur: 'INR', f: '₹120.00' }, 'en-IN');
ok(/30/.test(g) && /₹/.test(g) && !/\$/.test(g), 'gap: in rupees (' + g + ')');
const gv = E.priceGap({ m: 30000e6, cur: 'VND', f: '30.000 ₫' }, { m: 40000e6, cur: 'VND', f: '40.000 ₫' }, 'vi-VN');
ok(/10[.,\s]?000/.test(gv) && /₫/.test(gv), 'gap: in dong (' + gv + ')');
ok(E.priceGap({ m: 1e6, cur: 'MXN' }, { m: 2e6, cur: 'USD' }) === null, 'gap: two currencies: no number');
ok(E.priceGap({ m: 2e6, cur: 'USD' }, { m: 1e6, cur: 'USD' }) === null, 'gap: never a negative gap');
ok(E.usLocale('en-US') && !E.usLocale('en-IN') && !E.usLocale('vi-VN'), 'locale: the US hint only for a US locale');
// the spend log: what he really paid
const w0 = E.sanitizeWallet({ coins: 0 });
const a = E.grantIap(w0, 'eggscape_premium', 'tok1', 1, { m: 90e6, cur: 'INR' });
ok(a.granted && a.wallet.paid.INR === 90 && a.wallet.spend === 0, 'spend: ₹90 is logged as ₹90, not as $2.99');
const b = E.grantIap(w0, 'eggscape_premium', 'tok2', 1, { m: 2.99e6, cur: 'USD' });
ok(b.wallet.spend === 2.99 && b.wallet.paid.USD === 2.99, 'spend: a US buy counts its dollars');
const c = E.grantIap(w0, 'eggscape_premium', 'tok3', 1);
ok(c.wallet.spend === E.IAP.eggscape_premium.usd, 'spend: no amount from the store (old shell): the table price');
ok(E.sanitizeWallet(a.wallet).paid.INR === 90, 'spend: the per-currency log survives a save');
console.log(bad ? `${bad} FAILED` : 'all regional price checks passed');
process.exit(bad ? 1 : 0);
