import { simulate } from "@/lib/demo/simulate";
import { CAMPAIGNS, PRODUCTS } from "@/lib/demo/catalog";
import type { Ad, Campaign, DailyAdStat, Dataset, Order, Product } from "@/lib/types";

// Builds the derived lookup maps for any dataset (demo or live).
export function buildDataset(base: {
  source: Dataset["source"];
  campaigns: Campaign[];
  products: Product[];
  dailyStats: DailyAdStat[];
  orders: Order[];
  fetchedAt?: string;
  warning?: string;
}): Dataset {
  const adById = new Map<string, Ad>();
  const campaignByAd = new Map<string, string>();
  for (const c of base.campaigns) {
    for (const a of c.adsets) {
      for (const ad of a.ads) {
        adById.set(ad.id, ad);
        campaignByAd.set(ad.id, c.id);
      }
    }
  }
  const productById = new Map<string, Product>(base.products.map((p) => [p.id, p]));
  return { ...base, adById, campaignByAd, productById };
}

export function makeDemoDataset(): Dataset {
  const { dailyStats, orders } = simulate();
  return buildDataset({
    source: "demo",
    campaigns: CAMPAIGNS,
    products: PRODUCTS,
    dailyStats,
    orders,
  });
}

// Module-level holder: whichever source loaded last serves every analytics call.
let current: Dataset | null = null;

export function dataset(): Dataset {
  return current ?? (current = makeDemoDataset());
}

export function setDataset(ds: Dataset): void {
  current = ds;
}

export function dataEndDate(): string {
  return dataset().dailyStats.reduce((m, r) => (r.date > m ? r.date : m), "");
}

export async function ensureDataset(force = false): Promise<Dataset> {
  const cfg = await import("@/lib/live/config");
  if (!cfg.hasLiveCredentials()) {
    return dataset();
  }
  const { refreshLive } = await import("@/lib/live");
  return refreshLive(force);
}
