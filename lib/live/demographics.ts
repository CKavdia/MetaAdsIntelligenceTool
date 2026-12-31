// Meta insights demographic breakdowns (age, gender, placement), fetched on
// demand for the selected range â€” these are not part of the 90-day daily pull,
// because breakdowns multiply row volume ~14Ã— and most ranges never view them.
// Cached 15 min per (window, breakdown).
import { liveConfig } from "@/lib/live/config";

export interface DemoRow {
  adId: string;
  age: string; // "18-24" ... "65+", "Unknown" ("" when not an age breakdown)
  gender: string; // "male" | "female" | "unknown" ("" when not a gender breakdown)
  spend: number;
  impressions: number;
  clicks: number;
  purchases: number;
  revenue: number;
}

export interface PlacementRow {
  adId: string;
  placement: string;
  spend: number;
  impressions: number;
  clicks: number;
  purchases: number;
  revenue: number;
}

interface CacheEntry {
  at: number;
  demo: DemoRow[];
  placement: PlacementRow[];
}
const TTL_MS = 15 * 60 * 1000;
const cache = new Map<string, CacheEntry>();
let inflight: Promise<CacheEntry> | null = null;

// Meta reports one conversion as several dedup'd action_type variants
// ("purchase", "omni_purchase", …) all with the same value — summing them
// multiplies the metric. Canonical entry when present, else max variant.
function sumActions(list: any[] | undefined, prefixes: string[]): number {
  const matches = (list ?? []).filter((a: any) =>
    prefixes.some((p) => a.action_type === p || String(a.action_type).endsWith(p) || String(a.action_type).includes(p))
  );
  if (!matches.length) return 0;
  const canonical = matches.find((a: any) => prefixes.some((p) => a.action_type === p));
  if (canonical) return Number(canonical.value || 0);
  return Math.max(...matches.map((a: any) => Number(a.value || 0)));
}

const PLATFORM_LABEL: Record<string, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  audience_network: "Audience Network",
  messenger: "Messenger",
  threads: "Threads",
  whatsapp: "WhatsApp",
};

function titleCase(s: string): string {
  return s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

const POSITION_LABEL: Record<string, string> = {
  an_classic: "Classic",
  rewarded_video: "Rewarded Video",
};

export function placementLabel(raw: string): string {
  const [platform, position = ""] = raw.split("/");
  const p = PLATFORM_LABEL[platform] ?? titleCase(platform);
  const stripped = position.replace(new RegExp(`^(${platform.replace(/_/g, "_")})_`), "");
  const pos = POSITION_LABEL[position] ?? POSITION_LABEL[stripped] ?? titleCase(stripped);
  return pos ? `${p} ${pos}` : p;
}

async function graphPaginate(url: string): Promise<any[]> {
  const out: any[] = [];
  let next: string | null = url;
  while (next) {
    const res: Response = await fetch(next, { signal: AbortSignal.timeout(30000) });
    const body: any = await res.json();
    if (!res.ok || body.error) throw new Error(body?.error?.message ?? `Meta API HTTP ${res.status}`);
    out.push(...(body.data ?? []));
    next = body.paging?.next ?? null;
  }
  return out;
}

async function fetchBreakdowns(w: { from: string; to: string }): Promise<CacheEntry> {
  const cfg = liveConfig();
  const base = `https://graph.facebook.com/${cfg.metaVersion}`;
  const auth = `access_token=${cfg.metaToken}`;
  const range = `time_range={"since":"${w.from}","until":"${w.to}"}`;
  const fields = "ad_id,spend,impressions,clicks,actions,action_values";

  const [demoRows, placeRows] = await Promise.all([
    graphPaginate(
      `${base}/act_${cfg.metaAccountId}/insights?level=ad&breakdowns=age,gender&${range}` +
        `&fields=${fields}&limit=500&${auth}`
    ),
    graphPaginate(
      `${base}/act_${cfg.metaAccountId}/insights?level=account&breakdowns=publisher_platform,platform_position&${range}` +
        `&fields=${fields}&limit=500&${auth}`
    ),
  ]);

  const demo: DemoRow[] = demoRows.map((r: any) => ({
    adId: r.ad_id,
    age: r.age ?? "Unknown",
    gender: r.gender ?? "unknown",
    spend: Number(r.spend || 0),
    impressions: Number(r.impressions || 0),
    clicks: Number(r.clicks || 0),
    purchases: sumActions(r.actions, ["purchase"]),
    revenue: sumActions(r.action_values, ["purchase"]),
  }));

  const placement: PlacementRow[] = placeRows.map((r: any) => ({
    adId: r.ad_id ?? "",
    placement: `${r.publisher_platform ?? "unknown"}/${r.platform_position ?? "unknown"}`,
    spend: Number(r.spend || 0),
    impressions: Number(r.impressions || 0),
    clicks: Number(r.clicks || 0),
    purchases: sumActions(r.actions, ["purchase"]),
    revenue: sumActions(r.action_values, ["purchase"]),
  }));

  return { at: Date.now(), demo, placement };
}

export async function getDemographics(w: { from: string; to: string }): Promise<CacheEntry> {
  const key = `${w.from}_${w.to}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit;
  if (inflight) return inflight;
  inflight = fetchBreakdowns(w).finally(() => { inflight = null; });
  const entry = await inflight;
  cache.set(key, entry);
  return entry;
}
