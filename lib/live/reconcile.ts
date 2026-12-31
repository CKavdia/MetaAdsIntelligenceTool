// Reconciles Meta delivery data with Shopify ground truth into one Dataset:
// links ads to products, merges catalogs, marks unlinked entities honestly.
import type { Dataset, Order, Product } from "@/lib/types";
import { buildDataset } from "@/lib/data";
import type { MetaLive } from "@/lib/live/meta";

export function reconcile(meta: MetaLive, shopifyProducts: Product[], orders: Order[]): Dataset {
  // 1. Catalog: Shopify products are the truth; keep an "unlinked" placeholder
  //    only when ads/orders still reference it.
  const products = new Map<string, Product>(shopifyProducts.map((p) => [p.id, p]));

  // 2. Ad → product link: attribute each campaign's top revenue product to its
  //    ads (Meta has no first-party product knowledge).
  const campaignProduct = new Map<string, string>();
  const rev = new Map<string, number>(); // `${campaignId}:${productId}` → revenue
  for (const o of orders) {
    if (!/^\d+$/.test(o.productId)) continue; // shopify product ids are numeric
    const key = `${o.campaignId}:${o.productId}`;
    rev.set(key, (rev.get(key) ?? 0) + o.revenue);
  }
  const best = new Map<string, { pid: string; value: number }>();
  for (const [key, value] of rev) {
    const [campaignId, pid] = key.split(":");
    const cur = best.get(campaignId);
    if (!cur || value > cur.value) best.set(campaignId, { pid, value });
  }
  for (const [campaignId, { pid }] of best) campaignProduct.set(campaignId, pid);

  const ads = meta.ads.map((a) => {
    const linked = campaignProduct.get(a.campaignId);
    return linked ? { ...a, productId: linked } : a;
  });

  for (const ad of ads) {
    if (!products.has(ad.productId)) {
      products.set(ad.productId, {
        id: ad.productId,
        title: "Unlinked product",
        category: "Uncategorised",
        price: 0,
        cost: 0,
        shipping: 70,
        costIsEstimate: true,
      });
    }
  }

  // Orders referencing products missing from the catalog (deleted variants etc.)
  for (const o of orders) {
    if (!products.has(o.productId)) {
      products.set(o.productId, {
        id: o.productId,
        title: "Deleted/unknown product",
        category: "Uncategorised",
        price: 0,
        cost: 0,
        shipping: 70,
        costIsEstimate: true,
      });
    }
  }

  return buildDataset({
    source: "live",
    campaigns: meta.campaigns,
    products: [...products.values()],
    dailyStats: meta.dailyStats,
    orders,
    fetchedAt: new Date().toISOString(),
  });
}
