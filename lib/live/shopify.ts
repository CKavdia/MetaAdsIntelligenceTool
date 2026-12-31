// Shopify Admin connector: product catalog (GraphQL, incl. unit cost) and
// 90-day orders (REST, paginated). Status mapping documented in README.
//
// Auth supports both store-admin custom apps (shpat_ access token) and
// Dev Dashboard apps via the OAuth client_credentials grant (client id +
// shpss_ secret → 24h token, cached) — same flow as the DTDC Order Tracker.
import type { Order, Product } from "@/lib/types";

const DAY_MS = 86400000;

export interface ShopifyCreds {
  domain: string;
  token: string;
  clientId: string;
  clientSecret: string;
}

let tokenCache: { token: string; expiresAt: number } | null = null;

async function getAccessToken(c: ShopifyCreds): Promise<string> {
  // Prefer client_credentials (Dev Dashboard app) when available — matches the
  // DTDC Order Tracker flow; a stale/invalid shpat_ token then never blocks us.
  if (c.clientId && c.clientSecret) {
    if (tokenCache && Date.now() < tokenCache.expiresAt - 300000) return tokenCache.token;
    const res = await fetch(`https://${c.domain}/admin/oauth/access_token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grant_type: "client_credentials",
        client_id: c.clientId,
        client_secret: c.clientSecret,
      }),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw new Error(`Shopify auth HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const j = (await res.json()) as { access_token: string; expires_in?: number };
    tokenCache = { token: j.access_token, expiresAt: Date.now() + (j.expires_in ?? 86400) * 1000 };
    return tokenCache.token;
  }
  if (c.token) return c.token;
  throw new Error("Shopify: no credentials configured");
}

async function apiFetch(c: ShopifyCreds, url: string, init?: RequestInit): Promise<Response> {
  const token = await getAccessToken(c);
  const res = await fetch(url, {
    ...init,
    headers: { "X-Shopify-Access-Token": token, "Content-Type": "application/json", ...init?.headers },
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`Shopify HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}

export function isoDaysAgoShopify(days: number): string {
  return new Date(Date.now() - days * DAY_MS).toISOString();
}

async function restGet(url: string, c: ShopifyCreds): Promise<Response> {
  return apiFetch(c, url);
}

// ---------- products (GraphQL — unit cost + vendor_price metafield) ----------
export async function fetchProducts(c: ShopifyCreds): Promise<Product[]> {
  const q = `query {
  products(first: 250) {
    edges {
      node {
        legacyResourceId
        title
        productType
        variants(first: 20) {
          edges {
            node {
              price
              inventoryItem { unitCost { amount } }
            }
          }
        }
        metafields(first: 50) {
          edges {
            node { namespace key value }
          }
        }
      }
    }
  }
}`;
  const res = await apiFetch(c, `https://${c.domain}/admin/api/2024-10/graphql.json`, {
    method: "POST",
    body: JSON.stringify({ query: q }),
  });
  const body = await res.json();
  if (!res.ok || body.errors) {
    throw new Error(`Shopify GraphQL: ${body.errors?.[0]?.message ?? res.status}`);
  }
  const products: Product[] = [];
  for (const edge of body.data?.products?.edges ?? []) {
    const p = edge.node;
    const variant = p.variants?.edges?.[0]?.node;
    const price = Number(variant?.price ?? 0);
    // Cost price from metafields, best source first:
    //   1. inventoryItem.unitCost (exact, but almost never filled)
    //   2. vendor_top_price + vendor_bottom_price — itemised set cost
    //   3. vendor_price — plain number ("750") or additive string ("292+390")
    //   4. 35%-of-price fallback (flagged costIsEstimate)
    const num = (s: unknown): number | null => {
      if (s == null || s === "") return null;
      const cleaned = String(s).replace(/[₹,\s]/g, "");
      if (cleaned.includes("+")) {
        const parts = cleaned.split("+").map((x) => Number(x));
        return parts.length && parts.every((n) => !Number.isNaN(n) && n >= 0) ? parts.reduce((a, b) => a + b, 0) : null;
      }
      const n = Number(cleaned);
      return !Number.isNaN(n) && n > 0 ? n : null;
    };
    const mf = new Map<string, string>(
      (p.metafields?.edges ?? []).map((e: any) => [`${e.node.namespace}/${e.node.key}`, String(e.node.value ?? "")]),
    );
    const topCost = num(mf.get("custom/vendor_top_price"));
    const bottomCost = num(mf.get("custom/vendor_bottom_price"));
    const splitCost = topCost != null && bottomCost != null ? topCost + bottomCost : null;
    const unitCostRaw = variant?.inventoryItem?.unitCost?.amount;
    const realCost = unitCostRaw != null ? Number(unitCostRaw) : (splitCost ?? num(mf.get("custom/vendor_price")));
    const estimated = realCost == null; // no real COGS — surfaced on margin math
    const cost = estimated ? Math.round(price * 0.35) : realCost;
    if (!price) continue;
    products.push({
      id: String(p.legacyResourceId),
      title: p.title,
      category: p.productType || "Uncategorised",
      price: Math.round(price),
      cost: Math.round(cost),
      shipping: 70,
      costIsEstimate: estimated,
    });
  }
  return products;
}

// ---------- orders (REST) ----------
interface RawOrder {
  id: number;
  created_at: string;
  subtotal_price: string;
  financial_status: string;
  fulfillment_status: string | null;
  cancelled_at: string | null;
  fulfillments?: { status?: string; shipment_status?: string | null }[];
  tags: string;
  landing_site: string;
  referring_site: string;
  payment_gateway_names: string[];
  shipping_address?: { city?: string };
  line_items: { product_id: number | null; quantity: number; price: string }[];
}

export async function fetchOrders(c: ShopifyCreds, days: number): Promise<Order[]> {
  const since = isoDaysAgoShopify(days);
  const orders: Order[] = [];
  let url: string | null =
    `https://${c.domain}/admin/api/2024-10/orders.json?status=any&limit=250` +
    `&created_at_min=${encodeURIComponent(since)}` +
    `&fields=id,created_at,subtotal_price,financial_status,fulfillment_status,cancelled_at,tags,landing_site,referring_site,payment_gateway_names,shipping_address,line_items,fulfillments`;

  while (url) {
    const res = await restGet(url, c);
    const rows: RawOrder[] = (await res.json()).orders ?? [];
    for (const o of rows) {
      const mapped = mapOrder(o);
      if (mapped) orders.push(mapped);
    }
    url = nextPage(res.headers.get("link"));
  }
  return orders;

  function mapOrder(o: RawOrder): Order | null {
    const li = o.line_items ?? [];
    const first = li.find((l) => l.product_id);
    if (!first) return null; // gift cards etc.
    const qty = li.reduce((s, l) => s + (l.quantity || 0), 0);

    const tags = (o.tags ?? "").toLowerCase();
    const payment: Order["payment"] = o.payment_gateway_names?.some((g) => /cash|cod/i.test(g)) ? "cod" : "prepaid";

    let status: Order["status"];
    // Exact-tag match first: store also carries prediction tags like
    // "rto_prediction_high" which must NOT count as an actual RTO, and RTO'd
    // orders get cancelled + voided afterwards — the RTO tag is the truer
    // label, so it must win over cancelled_at.
    if (tags.split(",").some((t) => { const s = t.trim(); return s === "rto" || s.startsWith("rto "); })) status = "rto";
    else if (o.cancelled_at) status = "cancelled";
    else if (["refunded", "partially_refunded"].includes(o.financial_status)) status = "returned";
    // "Delivered" needs courier tracking confirmation (fastrr syncs
    // shipment_status). Fulfilled alone only means handed to the courier.
    else if (o.fulfillments?.some((f) => f.shipment_status === "delivered")) status = "delivered";
    else if (o.fulfillment_status === "fulfilled" || o.fulfillment_status === "partial" || o.fulfillment_status === "unfulfilled") status = "shipped";
    else status = "confirmed";

    return {
      id: `SH${o.id}`,
      date: o.created_at.slice(0, 10),
      productId: String(first.product_id),
      campaignId: attributeCampaign(o),
      city: o.shipping_address?.city ?? "Unknown",
      qty,
      revenue: Math.round(Number(o.subtotal_price || 0)),
      payment,
      status,
    };
  }

  // Attribution: utm_campaign in landing_site → fuzzy match against campaign names.
  function attributeCampaign(o: RawOrder): string {
    const campaigns = campaignIndex;
    const landing = decodeURIComponent(o.landing_site ?? "");
    const utm = /[?&]utm_campaign=([^&]+)/.exec(landing)?.[1];
    if (utm) {
      const u = normalize(utm);
      for (const [name, id] of campaigns) {
        const n = normalize(name);
        if (n === u || n.includes(u) || u.includes(n)) return id;
      }
    }
    if (/facebook|fb\.|utm_source=fb/.test(landing) || /facebook/i.test(o.referring_site ?? "")) {
      return "meta-unattributed";
    }
    return "other";
  }

  function normalize(s: string): string {
    return s.toLowerCase().replace(/[^a-z0-9]/g, "");
  }

  function nextPage(link: string | null): string | null {
    if (!link) return null;
    const m = /<([^>]+)>;\s*rel="next"/.exec(link);
    return m ? m[1] : null;
  }
}

// Filled by the connector orchestrator before orders are mapped — module-level
// because REST mapping is a closure inside fetchOrders.
let campaignIndex = new Map<string, string>();
export function setCampaignIndex(entries: [string, string][]): void {
  campaignIndex = new Map(entries);
}
