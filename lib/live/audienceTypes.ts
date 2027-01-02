// Audience-type leaderboard: classifies every adset by its Advantage+ seed
// (lookalike, retargeting, interest stack, broad) and joins it with adset-level
// insights for the selected range. Advantage+ audience is ON for all adsets in
// this account (targeting_automation.advantage_audience=1), so the type label
// describes the seed Meta starts from — Meta still broadens beyond it, so the
// label is attribution to the adset, not to individual interest strings.
// Cached 15 min per (window); the adset targeting metadata itself is
// window-independent but cheap enough to refetch with the insights.
import { liveConfig } from "@/lib/live/config";

export type AudienceKind = "lookalike" | "retargeting" | "interest" | "broad";

export const KIND_LABEL: Record<AudienceKind, string> = {
  lookalike: "Lookalike",
  retargeting: "Retargeting",
  interest: "Interest stack",
  broad: "Broad",
};

export interface AudienceTypeRow {
  adsetId: string;
  name: string;
  status: string; // ACTIVE | PAUSED | …
  campaignId: string;
  kind: AudienceKind;
  detail: string; // seed detail: CA names, interest sample, geo note
  spend: number;
  impressions: number;
  clicks: number;
  purchases: number;
  revenue: number;
}

export interface TypeAgg extends Omit<AudienceTypeRow, "adsetId" | "name" | "status" | "campaignId" | "detail"> {
  kind: AudienceKind;
  adsets: number;
  activeAdsets: number;
}

interface CacheEntry {
  at: number;
  rows: AudienceTypeRow[];
}
const TTL_MS = 15 * 60 * 1000;
const cache = new Map<string, CacheEntry>();
let inflight: Promise<CacheEntry> | null = null;

// Same dedup rule as everywhere else: one conversion arrives as several
// action_type variants with the same value — canonical "purchase" when
// present, else the max variant. Never the sum.
function sumActions(list: any[] | undefined, prefixes: string[]): number {
  const matches = (list ?? []).filter((a: any) =>
    prefixes.some((p) => a.action_type === p || String(a.action_type).endsWith(p) || String(a.action_type).includes(p))
  );
  if (!matches.length) return 0;
  const canonical = matches.find((a: any) => prefixes.some((p) => a.action_type === p));
  if (canonical) return Number(canonical.value || 0);
  return Math.max(...matches.map((a: any) => Number(a.value || 0)));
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

export function classifyTargeting(t: any): { kind: AudienceKind; detail: string } {
  const cas: string[] = (t?.custom_audiences ?? []).map((c: any) => String(c.name ?? ""));
  if (cas.length) {
    const lookalike = cas.filter((n) => /lookalike|look alike|1%/i.test(n));
    if (lookalike.length) return { kind: "lookalike", detail: lookalike.join(", ") };
    return { kind: "retargeting", detail: cas.join(", ") };
  }
  const interests: string[] = (t?.flexible_spec ?? [])
    .flatMap((f: any) => (f?.interests ?? []).map((i: any) => String(i.name ?? "")))
    .filter(Boolean);
  if (interests.length) {
    const sample = interests.slice(0, 3).join(", ");
    const more = interests.length > 3 ? ` +${interests.length - 3} more` : "";
    return { kind: "interest", detail: `${sample}${more}` };
  }
  return { kind: "broad", detail: "no seed restrictions — Advantage+ free rein" };
}

async function fetchAudienceTypes(w: { from: string; to: string }): Promise<AudienceTypeRow[]> {
  const cfg = liveConfig();
  const base = `https://graph.facebook.com/${cfg.metaVersion}`;
  const auth = `access_token=${cfg.metaToken}`;
  const range = `time_range={"since":"${w.from}","until":"${w.to}"}`;

  const [adsetRows, insightRows] = await Promise.all([
    graphPaginate(
      `${base}/act_${cfg.metaAccountId}/adsets?fields=id,name,status,campaign_id,targeting&limit=500&${auth}`
    ),
    graphPaginate(
      `${base}/act_${cfg.metaAccountId}/insights?level=adset&${range}` +
        `&fields=adset_id,spend,impressions,clicks,actions,action_values&limit=500&${auth}`
    ),
  ]);

  const stats = new Map(
    insightRows.map((r: any) => [
      r.adset_id,
      {
        spend: Number(r.spend || 0),
        impressions: Number(r.impressions || 0),
        clicks: Number(r.clicks || 0),
        purchases: sumActions(r.actions, ["purchase"]),
        revenue: sumActions(r.action_values, ["purchase"]),
      },
    ])
  );

  return adsetRows
    .filter((a: any) => a.status !== "ARCHIVED" && a.status !== "DELETED")
    .map((a: any) => {
      const { kind, detail } = classifyTargeting(a.targeting ?? {});
      const s = stats.get(a.id) ?? { spend: 0, impressions: 0, clicks: 0, purchases: 0, revenue: 0 };
      return {
        adsetId: a.id,
        name: a.name ?? `Adset ${a.id}`,
        status: a.status ?? "",
        campaignId: a.campaign_id ?? "",
        kind,
        detail,
        ...s,
      } satisfies AudienceTypeRow;
    })
    .sort((x, y) => y.spend - x.spend);
}

export async function getAudienceTypes(w: { from: string; to: string }): Promise<AudienceTypeRow[]> {
  const key = `${w.from}_${w.to}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.rows;
  if (inflight) return (await inflight).rows;
  inflight = fetchAudienceTypes(w).then((rows) => ({ at: Date.now(), rows }));
  inflight.finally(() => {
    inflight = null;
  });
  const rows = await inflight;
  cache.set(key, rows);
  return rows.rows;
}

export function aggregateByKind(rows: AudienceTypeRow[]): TypeAgg[] {
  const acc = new Map<AudienceKind, TypeAgg>();
  for (const r of rows) {
    const g = acc.get(r.kind) ?? {
      kind: r.kind,
      adsets: 0,
      activeAdsets: 0,
      spend: 0,
      impressions: 0,
      clicks: 0,
      purchases: 0,
      revenue: 0,
    };
    g.adsets += 1;
    if (r.status === "ACTIVE") g.activeAdsets += 1;
    g.spend += r.spend;
    g.impressions += r.impressions;
    g.clicks += r.clicks;
    g.purchases += r.purchases;
    g.revenue += r.revenue;
    acc.set(r.kind, g);
  }
  return [...acc.values()].sort((a, b) => b.spend - a.spend);
}
