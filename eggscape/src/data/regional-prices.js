// 2026-12-18 regional prices (mykee picked Option B, about a third of the US price, and kept the drafted ladder; the table
// and the reasoning: /mnt/project-files/eggscape/pricing/regional-pricing-strategy.md). The prices themselves are typed
// into Play Console per country, the game shows whatever Play sends. These ladders drift 1% to 5% off the US steps, so
// the shop's "save X%" and "x value" badges (worked out from the US table) are switched off in any store that does not
// sell in US dollars (economy.js setBadges, ads.js). tools/test-regional.mjs checks that rule.
// 2026-12-19 mykee: the Sack of coins ($4.99) is ₹99 / 33k ₫ / Rp 20k (stays above the Chest, the decoy holds).
// By US price tier: every product at that US price gets the same local price.
export const REGIONAL = {
  IN: { cur: 'INR', tiers: { 0.99: 29, 1.99: 59, 2.99: 69, 3.99: 79, 4.99: 99 } }, // (17:22 mykee: 69 / 79 so the Golden Pass to Whole Coop step is a small one: the decoy works)
  VN: { cur: 'VND', tiers: { 0.99: 9000, 1.99: 19000, 2.99: 23000, 3.99: 27000, 4.99: 33000 } }, // (the same shape as India)
  ID: { cur: 'IDR', tiers: { 0.99: 6000, 1.99: 12000, 2.99: 14000, 3.99: 16000, 4.99: 20000 } }, // (the same shape as India)
};
