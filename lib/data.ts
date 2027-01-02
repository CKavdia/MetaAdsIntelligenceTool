import type { Dataset } from "@/lib/types";

// Builds the derived lookup maps for any dataset (live connectors only).
export function buildDataset(base: {
  source: Dataset["source"];
  campaigns: Dataset["campaigns"];
  products: Dataset["products"];
  dailyStats: Dataset["dailyStats"];
  orders?: Dataset["orders"];
  warning?: string;
  fetchedAt?: string;
}): Dataset {
  const adById = new Map<string, import("@/lib/types").Ad>();
  const campaignByAd = new Map<string, string>();
  for (const c of base.campaigns) {
    for (const a of c.adsets) {
      for (const ad of a.ads) {
        adById.set(ad.id, ad);
        campaignByAd.set(ad.id, c.id);
      }
    }
  }
  const productById = new Map(base.products.map((p) => [p.id, p]));
  return { ...base, orders: base.orders ?? [], adById, campaignByAd, productById };
}

// Empty placeholder so sync callers never crash before the first live fetch.
export function emptyDataset(reason: string): Dataset {
  return buildDataset({
    source: "live-partial",
    campaigns: [],
    products: [],
    dailyStats: [],
    warning: reason,
  });
}

// Module-level holder: whichever source loaded last serves every analytics call.
let current: Dataset | null = null;

export function dataset(): Dataset {
  return current ?? (current = emptyDataset("No data loaded yet — live connectors not fetched."));
}

export function setDataset(ds: Dataset): void {
  current = ds;
}

export function dataEndDate(): string {
  // Fallback to wall-clock today when no stats are loaded (live fetch failed or
  // still in flight). "" made getRange's addDays throw RangeError on every page
  // before the first successful fetch; a today-anchored empty window renders
  // zero rows instead.
  const end = dataset().dailyStats.reduce((m, r) => (r.date > m ? r.date : m), "");
  return end || new Date().toISOString().slice(0, 10);
}

export async function ensureDataset(force = false): Promise<Dataset> {
  const cfg = await import("@/lib/live/config");
  if (!cfg.hasLiveCredentials()) {
    const ds = emptyDataset(
      "Live connectors not configured — set META_ACCESS_TOKEN / Meta ad account and Shopify credentials in .env.local, then refresh.",
    );
    setDataset(ds);
    return ds;
  }
  const { refreshLive } = await import("@/lib/live");
  return refreshLive(force);
}
