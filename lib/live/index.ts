// Live-fetch orchestrator: Meta + Shopify -> reconcile -> set as active dataset.
// Falls back to the current dataset with a visible warning when an API fails.
import type { Dataset, Product } from "@/lib/types";
import { dataset, setDataset, emptyDataset } from "@/lib/data";
import { liveConfig, hasLiveCredentials } from "@/lib/live/config";
import { fetchMetaLive } from "@/lib/live/meta";
import { fetchProducts, fetchOrders, setCampaignIndex } from "@/lib/live/shopify";
import { reconcile } from "@/lib/live/reconcile";

const TTL_MS = 15 * 60 * 1000;
let inflight: Promise<Dataset> | null = null;
let productWarning = "";

export async function refreshLive(force = false): Promise<Dataset> {
  const cur = dataset();
  if (
    !force &&
    cur.source.startsWith("live") &&
    cur.fetchedAt &&
    Date.now() - Date.parse(cur.fetchedAt) < TTL_MS
  ) {
    return cur;
  }
  if (inflight) return inflight;
  inflight = doFetch().finally(() => { inflight = null; });
  return inflight;
}

async function doFetch(): Promise<Dataset> {
  const cfg = liveConfig();
  const days = 90;
  try {
    const meta = await fetchMetaLive(cfg, days);
    setCampaignIndex(meta.campaigns.map((c) => [c.name, c.id] as [string, string]));
    const shopify = {
      domain: cfg.shopifyDomain,
      token: cfg.shopifyToken,
      clientId: cfg.shopifyClientId,
      clientSecret: cfg.shopifyClientSecret,
    };
    // Catalog failure is non-fatal (e.g. app lacks read_products scope):
    // orders still reconcile into placeholder products.
    let products: Product[] = [];
    try {
      products = await fetchProducts(shopify);
    } catch (pe) {
      productWarning = `Product catalog unavailable (${pe instanceof Error ? pe.message : String(pe)}) — COGS shown as unknown for catalog items.`;
    }
    const orders = await fetchOrders(shopify, days);
    const ds = reconcile(meta, products, orders);
    if (productWarning) ds.warning = ds.warning ? `${ds.warning} ${productWarning}` : productWarning;
    setDataset(ds);
    return ds;
  } catch (e) {
    // Never fabricate data when a live dataset doesn't exist yet — an empty
    // state with the reason beats fake numbers (demo-data trust hazard,
    // verifier findings N1/N2).
    const msg = e instanceof Error ? e.message : String(e);
    const cur = dataset();
    if (cur.source.startsWith("live") && cur.fetchedAt) {
      cur.warning = `Last fetch failed (${new Date().toISOString()}): ${msg} — showing data from ${cur.fetchedAt}.`;
      return cur;
    }
    const ds = emptyDataset(`Live fetch failed before any data loaded: ${msg}`);
    setDataset(ds);
    return ds;
  }
}

export { hasLiveCredentials };
