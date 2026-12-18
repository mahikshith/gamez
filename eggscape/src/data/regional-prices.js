// 2026-12-18 regional prices (mykee picked Option B: about a third of the US price in price-sensitive countries; the table and
// the reasoning: /mnt/project-files/eggscape/pricing/regional-pricing-strategy.md). The prices themselves are typed into
// Play Console per country, the game shows whatever Play sends. This copy exists so tools/test-regional.mjs can check
// that each country's ladder keeps the US steps the shop's "save X%" and "x value" badges are worked out from.
// By US price tier: every product at that US price gets the same local price. The steps are 1 : 2 : 3 : 4 like the US
// 0.99 / 1.99 / 2.99 / 3.99 (within 1%). The strategy doc's first draft (₹29/59/89/119, 9,000/19,000/29,000/39,000 ₫,
// Rp 6,000/12,000/18,000/25,000) drifted 1% to 5% off those steps, enough for a badge to claim more than his prices give.
export const REGIONAL = {
  IN: { cur: 'INR', tiers: { 0.99: 30, 1.99: 60, 2.99: 90, 3.99: 120 } },
  VN: { cur: 'VND', tiers: { 0.99: 10000, 1.99: 20000, 2.99: 30000, 3.99: 40000 } },
  ID: { cur: 'IDR', tiers: { 0.99: 6000, 1.99: 12000, 2.99: 18000, 3.99: 24000 } },
};
