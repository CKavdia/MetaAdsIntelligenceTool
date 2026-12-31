// Meta Marketing API connector. Fetches ad-level daily insights plus campaign/ad
// metadata and maps them onto the platform's internal shapes.
import type { Ad, Campaign, DailyAdStat, Product } from "@/lib/types";

const DAY_MS = 86400000;

export function isoDaysAgo(days: number, from = new Date()): string {
  return new Date(from.getTime() - days * DAY_MS).toISOString().slice(0, 10);
}

function isoDate(d: string): string {
  return new Date(d + "T00:00:00Z").toISOString().slice(0, 10);
}

async function graphGet(url: string, retries = 2): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
    const body = await res.json();
    if (res.ok && !body.error) return body;
    const code = body?.error?.code;
    // 4 = app rate limit, 17/32 = user/ad-account rate limit, 613 = calls-per-second
    if (res.status === 400 && [4, 17, 32, 613].includes(code) && attempt < retries) {
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      continue;
    }
    throw new Error(body?.error?.message ?? `Meta API HTTP ${res.status}`);
  }
}

async function graphPaginate(url: string): Promise<any[]> {
  const out: any[] = [];
  let next: string | null = url;
  while (next) {
    const page = await graphGet(next);
    out.push(...(page.data ?? []));
    next = page.paging?.next ?? null;
  }
  return out;
}

export interface MetaLive {
  campaigns: Campaign[];
  ads: Ad[];
  dailyStats: DailyAdStat[];
}

const formatFromObjectType = (t: string | undefined, name: string): Ad["format"] => {
  const n = name.toLowerCase();
  if (t === "VIDEO" || n.includes("video") || n.includes("reel")) return "video";
  if (n.includes("ugc")) return "ugc";
  if (t === "CAROUSEL_AD" || n.includes("carousel")) return "carousel";
  return "static";
};

export async function fetchMetaLive(
  cfg: { metaAccountId: string; metaToken: string; metaVersion: string },
  days: number
): Promise<MetaLive> {
  const base = `https://graph.facebook.com/${cfg.metaVersion}`;
  const auth = `access_token=${cfg.metaToken}`;
  // Include today's partial row so calendar ranges (This month, Today) match
  // Ads Manager month-to-date. Today's figures trail the Ads Manager UI by
  // Meta's own insights processing delay (~30–60 min).
  const until = isoDaysAgo(0);
  const since = isoDate(isoDaysAgo(days - 1));
  const range = `time_range={"since":"${since}","until":"${until}"}`;

  // Metadata: campaigns + ads (flat, one logical adset per campaign).
  const campRows = await graphPaginate(
    `${base}/act_${cfg.metaAccountId}/campaigns?fields=id,name,status,daily_budget&limit=250&${auth}`
  );
  const adRows = await graphPaginate(
    `${base}/act_${cfg.metaAccountId}/ads?fields=id,name,campaign_id,status,creative{object_type}&limit=500&${auth}`
  );

  const campaigns: Campaign[] = campRows
    .filter((c: any) => c.status !== "ARCHIVED" && c.status !== "DELETED")
    .map((c: any) => ({
      id: c.id,
      name: c.name,
      objective: /retarget|remar|engag|purchase 180|30d/i.test(c.name) ? "retargeting" as const : "prospecting" as const,
      dailyBudget: c.daily_budget ? c.daily_budget / 100 : 0,
      status: c.status === "ACTIVE" ? ("active" as const) : ("paused" as const),
      adsets: [{ id: `${c.id}a1`, name: "All live ads", audience: "—", placement: "—", ads: [] as Ad[] }],
    }));
  const campaignById = new Map(campaigns.map((c) => [c.id, c]));

  const ads: Ad[] = [];
  for (const a of adRows) {
    const campaign = campaignById.get(a.campaign_id);
    if (!campaign) continue;
    const ad: Ad = {
      id: a.id,
      campaignId: a.campaign_id,
      name: a.name ?? `Ad ${a.id}`,
      format: formatFromObjectType(a.creative?.object_type, a.name ?? ""),
      productId: inferProduct(a.name ?? ""),
      hook: inferHook(a.name ?? ""),
      headline: "",
      hasModel: /ugc|model|influencer/i.test(a.name ?? ""),
    };
    ads.push(ad);
    campaign.adsets[0].ads.push(ad);
  }

  // Ad-level daily insights.
  const rows = await graphPaginate(
    `${base}/act_${cfg.metaAccountId}/insights?level=ad&time_increment=1&${range}` +
      `&fields=ad_id,campaign_id,spend,impressions,reach,clicks,actions,action_values` +
      `&limit=500&${auth}`
  );

  const type = (a: any) => a.action_type;
  // Meta reports one conversion as SEVERAL dedup'd action_type variants
  // ("purchase", "omni_purchase", "onsite_web_purchase",
  // "offsite_conversion.fb_pixel_purchase", …) all carrying the same value.
  // Summing them multiplies the metric — count the canonical entry when
  // present, else the max variant (never the sum).
  const pickValue = (list: any[] | undefined, types: string[]): number => {
    const matches = (list ?? []).filter((a: any) =>
      types.some((t) => type(a) === t || type(a)?.endsWith(t) || type(a)?.includes(t))
    );
    if (!matches.length) return 0;
    const canonical = matches.find((a: any) => types.some((t) => type(a) === t));
    if (canonical) return Number(canonical.value || 0);
    return Math.max(...matches.map((a: any) => Number(a.value || 0)));
  };

  const PURCHASE = ["purchase"];
  const ATC = ["add_to_cart"];
  const IC = ["initiate_checkout", "checkout"];
  const LPV = ["landing_page_view"];

  const dailyStats: DailyAdStat[] = [];
  for (const r of rows) {
    const adId = r.ad_id;
    if (!adId || !campaignById.get(r.campaign_id)) continue;
    const purchases = pickValue(r.actions, PURCHASE);
    dailyStats.push({
      adId,
      date: r.date_start,
      spend: Number(r.spend || 0), // keep paise — must reconcile with Ads Manager
      impressions: Number(r.impressions || 0),
      reach: Number(r.reach || 0),
      clicks: Number(r.clicks || 0),
      lpViews: pickValue(r.actions, LPV),
      atc: pickValue(r.actions, ATC),
      ic: pickValue(r.actions, IC),
      purchases,
      revenue: pickValue(r.action_values, PURCHASE),
    });
  }

  // Placeholder product entries so attribution mapping has targets — real
  // catalog (with costs) comes from Shopify and replaces these in reconcile.
  const seenProducts = new Set<string>();
  const products: Product[] = [];
  for (const ad of ads) {
    if (seenProducts.has(ad.productId)) continue;
    seenProducts.add(ad.productId);
    products.push({ id: ad.productId, title: ad.productId, category: "Uncategorised", price: 0, cost: 0, shipping: 70 });
  }

  return { campaigns, ads, dailyStats };
}

// Meta's API doesn't know our products. Product linkage comes from Shopify
// attribution (utm/ad-name matching) — see reconcile.ts.
function inferProduct(name: string): string {
  return "unlinked";
}

function inferHook(name: string): string {
  const n = name.toLowerCase();
  if (n.includes("ugc")) return "testimonial";
  if (n.includes("offer") || n.includes("sale") || n.includes("off")) return "offer";
  if (n.includes("how") || n.includes("drap")) return "how-to";
  if (n.includes("cart")) return "urgency";
  return "product-first";
}
