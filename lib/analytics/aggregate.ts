// Deterministic analytics layer. All KPIs roll up from raw rows — no LLM here.
import type { DailyAdStat, Dataset, Order } from "@/lib/types";
import { dataset } from "@/lib/data";

export interface Metrics {
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  lpViews: number;
  atc: number;
  ic: number;
  purchases: number;
  revenue: number;
}

const EMPTY: Metrics = { spend: 0, impressions: 0, reach: 0, clicks: 0, lpViews: 0, atc: 0, ic: 0, purchases: 0, revenue: 0 };

export function mergeMetrics(a: Metrics, b: Metrics): Metrics {
  return {
    spend: a.spend + b.spend, impressions: a.impressions + b.impressions, reach: a.reach + b.reach,
    clicks: a.clicks + b.clicks, lpViews: a.lpViews + b.lpViews, atc: a.atc + b.atc,
    ic: a.ic + b.ic, purchases: a.purchases + b.purchases, revenue: a.revenue + b.revenue,
  };
}

function emptyMetrics(): Metrics { return { ...EMPTY }; }

export function rate(n: number, d: number): number { return d > 0 ? n / d : 0; }

// ---------- date helpers ----------
export const DAY_MS = 86400000;

export function rangeDates(endDate: string, days: number): string[] {
  const end = new Date(endDate + "T00:00:00Z");
  const out: string[] = [];
  for (let i = days - 1; i >= 0; i--) out.push(new Date(end.getTime() - i * DAY_MS).toISOString().slice(0, 10));
  return out;
}

export interface Window { from: string; to: string }

export function lastWindow(endDate: string, days: number): Window {
  return { from: rangeDates(endDate, days)[0], to: endDate };
}
export function priorWindow(endDate: string, days: number): Window {
  const dates = rangeDates(endDate, days * 2);
  return { from: dates[0], to: dates[days - 1] };
}

// ---------- meta ads rollups ----------
export function metricsFor(w: Window, opts?: { campaignId?: string; adId?: string }): Metrics {
  const ds = dataset();
  const out = emptyMetrics();
  for (const r of ds.dailyStats) {
    if (r.date < w.from || r.date > w.to) continue;
    if (opts?.adId && r.adId !== opts.adId) continue;
    if (opts?.campaignId && ds.campaignByAd.get(r.adId) !== opts.campaignId) continue;
    out.spend += r.spend; out.impressions += r.impressions; out.reach += r.reach;
    out.clicks += r.clicks; out.lpViews += r.lpViews; out.atc += r.atc; out.ic += r.ic;
    out.purchases += r.purchases; out.revenue += r.revenue;
  }
  return out;
}

export function dailySeries(w: Window, opts?: { campaignId?: string }): { date: string; spend: number; revenue: number; purchases: number; impressions: number; clicks: number }[] {
  const ds = dataset();
  const byDay = new Map<string, Metrics>();
  for (const r of ds.dailyStats) {
    if (r.date < w.from || r.date > w.to) continue;
    if (opts?.campaignId && ds.campaignByAd.get(r.adId) !== opts.campaignId) continue;
    const m = byDay.get(r.date) ?? emptyMetrics();
    byDay.set(r.date, mergeMetrics(m, { spend: r.spend, impressions: r.impressions, reach: r.reach, clicks: r.clicks, lpViews: r.lpViews, atc: r.atc, ic: r.ic, purchases: r.purchases, revenue: r.revenue }));
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, m]) => ({ date, spend: m.spend, revenue: m.revenue, purchases: m.purchases, impressions: m.impressions, clicks: m.clicks }));
}

export interface EntityRow {
  id: string;
  name: string;
  metrics: Metrics;
  roas: number;
  cpa: number;
  ctr: number;
  cpc: number;
  cpm: number;
  cvr: number;
  frequency: number;
}

export function campaignRows(w: Window): EntityRow[] {
  const ds = dataset();
  return ds.campaigns.map((c) => {
    const m = metricsFor(w, { campaignId: c.id });
    return {
      id: c.id, name: c.name, metrics: m,
      roas: rate(m.revenue, m.spend),
      cpa: rate(m.spend, m.purchases),
      ctr: rate(m.clicks, m.impressions),
      cpc: rate(m.spend, m.clicks),
      cpm: rate(m.spend * 1000, m.impressions),
      cvr: rate(m.purchases, m.lpViews),
      frequency: rate(m.impressions, m.reach),
    };
  }).filter((r) => r.metrics.spend > 0);
}

export function adRows(w: Window): (EntityRow & { campaignId: string; productId: string; format: string })[] {
  const ds = dataset();
  const byAd = new Map<string, Metrics>();
  for (const r of ds.dailyStats) {
    if (r.date < w.from || r.date > w.to) continue;
    const m = byAd.get(r.adId) ?? emptyMetrics();
    m.spend += r.spend; m.impressions += r.impressions; m.reach += r.reach; m.clicks += r.clicks;
    m.lpViews += r.lpViews; m.atc += r.atc; m.ic += r.ic; m.purchases += r.purchases; m.revenue += r.revenue;
    byAd.set(r.adId, m);
  }
  const out: (EntityRow & { campaignId: string; productId: string; format: string })[] = [];
  for (const c of ds.campaigns) {
    for (const a of c.adsets) {
      for (const ad of a.ads) {
        const m = byAd.get(ad.id);
        if (!m || m.spend === 0) continue;
        out.push({
          id: ad.id, name: ad.name, campaignId: c.id, productId: ad.productId, format: ad.format,
          metrics: m,
          roas: rate(m.revenue, m.spend), cpa: rate(m.spend, m.purchases),
          ctr: rate(m.clicks, m.impressions), cpc: rate(m.spend, m.clicks),
          cpm: rate(m.spend * 1000, m.impressions), cvr: rate(m.purchases, m.lpViews),
          frequency: rate(m.impressions, m.reach),
        });
      }
    }
  }
  return out.sort((x, y) => y.metrics.spend - x.metrics.spend);
}

// ---------- funnel ----------
export interface Funnel {
  impressions: number; clicks: number; lpViews: number; atc: number; ic: number; purchases: number;
  ctr: number; lpvRate: number; atcRate: number; icRate: number; purchaseRate: number;
}

export function funnelFor(w: Window, opts?: { adId?: string; campaignId?: string }): Funnel {
  const m = metricsFor(w, opts);
  return {
    ...m,
    ctr: rate(m.clicks, m.impressions),
    lpvRate: rate(m.lpViews, m.clicks),
    atcRate: rate(m.atc, m.lpViews),
    icRate: rate(m.ic, m.atc),
    purchaseRate: rate(m.purchases, m.ic),
  };
}

// ---------- shopify orders ----------
export interface OrderStats {
  total: number; delivered: number; shipped: number; confirmed: number;
  cancelled: number; rto: number; returned: number;
  grossRevenue: number; deliveredRevenue: number; netRevenue: number; aov: number;
  rtoRate: number; returnRate: number; cancelRate: number;
}

export function orderStats(w: Window, opts?: { campaignId?: string; productId?: string }): OrderStats {
  const ds = dataset();
  let s: OrderStats = {
    total: 0, delivered: 0, shipped: 0, confirmed: 0, cancelled: 0, rto: 0, returned: 0,
    grossRevenue: 0, deliveredRevenue: 0, netRevenue: 0, aov: 0, rtoRate: 0, returnRate: 0, cancelRate: 0,
  };
  for (const o of ds.orders) {
    if (o.date < w.from || o.date > w.to) continue;
    if (opts?.campaignId && o.campaignId !== opts.campaignId) continue;
    if (opts?.productId && o.productId !== opts.productId) continue;
    s.total++;
    s.grossRevenue += o.revenue;
    // Net revenue keeps orders still in flight (confirmed/shipped) but drops
    // everything known lost — RTO, cancelled, returned.
    if (o.status !== "rto" && o.status !== "cancelled" && o.status !== "returned") s.netRevenue += o.revenue;
    if (o.status === "delivered") { s.delivered++; s.deliveredRevenue += o.revenue; }
    else if (o.status === "shipped") s.shipped++;
    else if (o.status === "confirmed") s.confirmed++;
    else if (o.status === "cancelled") s.cancelled++;
    else if (o.status === "rto") s.rto++;
    else if (o.status === "returned") s.returned++;
  }
  const settled = s.delivered + s.rto + s.returned + s.cancelled || 1;
  s.aov = rate(s.grossRevenue, s.total);
  s.rtoRate = rate(s.rto, settled);
  s.returnRate = rate(s.returned, settled);
  s.cancelRate = rate(s.cancelled, settled);
  return s;
}

// ---------- profitability ----------
export const GATEWAY_RATE = 0.022;
export const REVERSE_SHIP = 70;
// Full cost of one RTO: forward shipping wasted (₹70) + reverse pickup (₹70) —
// per user's actual logistics rates (₹140 total).
export const RTO_COST = REVERSE_SHIP + 70;

export interface ProfitRow {
  productId: string;
  title: string;
  category: string;
  orders: number;
  delivered: number;
  rto: number;
  returned: number;
  deliveredRevenue: number;
  productCost: number;
  shipping: number;
  gateway: number;
  reverseShip: number;
  contribution: number;
  marginPct: number;
  price: number;
  costEstimated: boolean; // COGS from 35%-of-price fallback or unlinked placeholder
}

export function productProfit(w: Window): ProfitRow[] {
  const ds = dataset();
  const acc = new Map<string, { orders: number; delivered: number; rto: number; returned: number; revenue: number }>();
  for (const o of ds.orders) {
    if (o.date < w.from || o.date > w.to) continue;
    const a = acc.get(o.productId) ?? { orders: 0, delivered: 0, rto: 0, returned: 0, revenue: 0 };
    a.orders++;
    if (o.status === "delivered") { a.delivered++; a.revenue += o.revenue; }
    else if (o.status === "rto") a.rto++;
    else if (o.status === "returned") a.returned++;
    acc.set(o.productId, a);
  }
  const rows: ProfitRow[] = [];
  for (const [pid, a] of acc) {
    const p = ds.productById.get(pid) ?? { id: pid, title: "Unknown product", category: "Uncategorised", price: 0, cost: 0, shipping: 70, costIsEstimate: true };
    const productCost = a.delivered * p.cost;
    const shipping = a.delivered * p.shipping + (a.rto + a.returned) * p.shipping;
    const gateway = a.revenue * GATEWAY_RATE;
    const reverseShip = (a.rto + a.returned) * REVERSE_SHIP;
    const contribution = a.revenue - productCost - shipping - gateway - reverseShip;
    rows.push({
      productId: pid, title: p.title, category: p.category, price: p.price,
      orders: a.orders, delivered: a.delivered, rto: a.rto, returned: a.returned,
      deliveredRevenue: a.revenue, productCost, shipping, gateway, reverseShip,
      contribution, marginPct: rate(contribution, a.revenue || 1),
      costEstimated: p.costIsEstimate === true,
    });
  }
  return rows.sort((x, y) => y.contribution - x.contribution);
}

// ---------- city stats ----------
export interface CityRow {
  city: string; orders: number; delivered: number; rto: number;
  rtoRate: number; revenue: number;
}

export function cityStats(w: Window): CityRow[] {
  const ds = dataset();
  const acc = new Map<string, { orders: number; delivered: number; rto: number; revenue: number }>();
  for (const o of ds.orders) {
    if (o.date < w.from || o.date > w.to) continue;
    const a = acc.get(o.city) ?? { orders: 0, delivered: 0, rto: 0, revenue: 0 };
    a.orders++;
    if (o.status === "delivered") { a.delivered++; a.revenue += o.revenue; }
    else if (o.status === "rto") a.rto++;
    acc.set(o.city, a);
  }
  return [...acc.entries()]
    .map(([city, a]) => ({ city, ...a, rtoRate: rate(a.rto, a.delivered + a.rto || 1) }))
    .sort((x, y) => y.orders - x.orders);
}

// ---------- headline KPIs ----------
export interface KpiSet {
  metrics: Metrics;
  roas: number; cpa: number; ctr: number; cpm: number; cpc: number;
  os: OrderStats;
  netContribution: number;
  codShare: number;
  deliveredRoas: number;   // delivered revenue ÷ spend — money actually banked per rupee
  breakEvenRoas: number;   // delivered ROAS at which contribution covers spend; 0 = not derivable
  estCostShare: number;    // share of delivered revenue margined with estimated (not actual) COGS
  rtoCost: number;         // reverse-logistics cost of known-lost orders this window
}

export function kpis(w: Window): KpiSet {
  const ds = dataset();
  const m = metricsFor(w);
  const os = orderStats(w);
  const profit = productProfit(w);
  const contribBefore = profit.reduce((s, r) => s + r.contribution, 0);
  const netContribution = contribBefore - m.spend;
  const estCostShare = rate(
    profit.filter((r) => r.costEstimated).reduce((s, r) => s + r.deliveredRevenue, 0),
    os.deliveredRevenue
  );
  let cod = 0;
  for (const o of ds.orders) if (o.date >= w.from && o.date <= w.to && o.payment === "cod") cod++;
  return {
    metrics: m,
    roas: rate(m.revenue, m.spend),
    cpa: rate(m.spend, m.purchases),
    ctr: rate(m.clicks, m.impressions),
    cpm: rate(m.spend * 1000, m.impressions),
    cpc: rate(m.spend, m.clicks),
    os,
    netContribution,
    codShare: rate(cod, os.total || 1),
    deliveredRoas: rate(os.deliveredRevenue, m.spend),
    breakEvenRoas: contribBefore > 0 ? rate(os.deliveredRevenue, contribBefore) : 0,
    estCostShare,
    rtoCost: (os.rto + os.returned) * RTO_COST,
  };
}

export function pct(cur: number, prev: number): number {
  if (!prev) return cur > 0 ? 100 : 0;
  return ((cur - prev) / prev) * 100;
}
