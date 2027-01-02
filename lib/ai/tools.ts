// Analytics tools exposed to the LLM. Thin wrappers over the deterministic
// aggregate layer — the model chooses which to call and with which window;
// every number it cites must come from here (or the system-prompt snapshot).
import type { Finding } from "@/lib/types";
import {
  Window, lastWindow, priorWindow, kpis, campaignRows, adRows, funnelFor,
  productProfit, cityStats, orderStats, dailySeries, pct, KpiSet, OrderStats,
} from "@/lib/analytics/aggregate";
import { runRules } from "@/lib/analytics/rules";
import { dataEndDate } from "@/lib/data";

const n = (x: number) => Math.round(x);
const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;

// Compact numeric JSON: integers for ₹, rates as percent (1dp). The model does
// arithmetic on these — pre-formatted strings ("₹1,234", "3.4×") waste tokens
// and break math.
function metricsOut(m: {
  spend: number; impressions: number; reach?: number; clicks: number;
  lpViews?: number; atc?: number; ic?: number; purchases: number; revenue: number;
}) {
  return {
    spend: n(m.spend), impressions: n(m.impressions), reach: n(m.reach ?? 0),
    clicks: n(m.clicks), lpViews: n(m.lpViews ?? 0), atc: n(m.atc ?? 0), ic: n(m.ic ?? 0),
    purchases: n(m.purchases), revenue: n(m.revenue),
  };
}

function entityOut(r: { name: string; metrics: { spend: number; impressions: number; clicks: number; lpViews: number; purchases: number; revenue: number }; roas: number; cpa: number; ctr: number; cvr: number }) {
  return {
    name: r.name, ...metricsOut(r.metrics),
    roas: r2(r.roas), cpa: n(r.cpa), ctrPct: r2(r.ctr * 100), cvrPct: r2(r.cvr * 100),
  };
}

function windowFrom(args: Record<string, unknown>): { w: Window; label: string } {
  const days = Math.min(90, Math.max(1, Math.round(Number(args.days) || 30)));
  const base = String(args.base ?? "last");
  const end = dataEndDate();
  const w = base === "prior" ? priorWindow(end, days) : lastWindow(end, days);
  return { w, label: `${w.from}..${w.to} (${base} ${days}d)` };
}

interface ToolSpec {
  description: string;
  params: Record<string, { type: string; description?: string }>;
  required: string[];
  run: (args: Record<string, unknown>) => unknown;
}

const WINDOW_PARAMS = {
  days: { type: "number", description: "Window length in days ending at the data end date (default 30, max 90)" } as const,
  base: { type: "string", description: '"last" (most recent window) or "prior" (the same-length window immediately before it)' } as const,
};

const TOOL_SPECS: Array<[string, ToolSpec]> = [
  ["get_data_range", {
    description: "Anchor date of the connected data (latest day with stats). All windows end here. Call once first if you need to reason about relative dates.",
    params: {},
    required: [],
    run: () => ({ dataEndDate: dataEndDate() }),
  }],
  ["get_kpis", {
    description: "Headline KPIs for a window: spend, revenue, ROAS, CPA, CTR, delivered ROAS, break-even ROAS, net contribution, order status counts, RTO/return/cancel rates, COD share, AOV.",
    params: WINDOW_PARAMS,
    required: [],
    run: (args) => {
      const { w } = windowFrom(args);
      const k: KpiSet = kpis(w);
      return {
        window: `${w.from}..${w.to}`, metrics: metricsOut(k.metrics),
        roas: r2(k.roas), cpa: n(k.cpa), ctrPct: r2(k.ctr * 100), cpm: r1(k.cpm), cpc: r1(k.cpc),
        deliveredRoas: r2(k.deliveredRoas), breakEvenRoas: r2(k.breakEvenRoas),
        netContribution: n(k.netContribution), codSharePct: r1(k.codShare * 100),
        orders: { total: k.os.total, delivered: k.os.delivered, shipped: k.os.shipped, confirmed: k.os.confirmed, cancelled: k.os.cancelled, rto: k.os.rto, returned: k.os.returned },
        rtoRatePct: r1(k.os.rtoRate * 100), returnRatePct: r1(k.os.returnRate * 100), cancelRatePct: r1(k.os.cancelRate * 100),
        grossRevenue: n(k.os.grossRevenue), deliveredRevenue: n(k.os.deliveredRevenue), netRevenue: n(k.os.netRevenue), aov: n(k.os.aov),
        rtoCost: n(k.rtoCost),
      };
    },
  }],
  ["get_campaigns", {
    description: "Per-campaign performance rows (only campaigns with spend), sorted by spend desc. Use for scaling/pausing decisions and week-over-week movers.",
    params: WINDOW_PARAMS,
    required: [],
    run: (args) => {
      const { w } = windowFrom(args);
      return campaignRows(w).slice(0, 15).map(entityOut);
    },
  }],
  ["get_ads", {
    description: "Per-ad (creative) performance rows, sorted by spend desc. Use for best/worst creative questions.",
    params: WINDOW_PARAMS,
    required: [],
    run: (args) => {
      const { w } = windowFrom(args);
      return adRows(w).slice(0, 15).map((a) => ({ campaignId: a.campaignId, ...entityOut(a) }));
    },
  }],
  ["get_products", {
    description: "Product profitability: per-product delivered revenue, contribution after COGS/shipping/gateway/reverse-logistics, margin. Sorted by contribution desc. Use for which-product-to-scale questions.",
    params: WINDOW_PARAMS,
    required: [],
    run: (args) => {
      const { w } = windowFrom(args);
      return productProfit(w).slice(0, 10).map((p) => ({
        title: p.title, category: p.category, price: n(p.price),
        orders: p.orders, delivered: p.delivered, rto: p.rto, returned: p.returned,
        deliveredRevenue: n(p.deliveredRevenue), contribution: n(p.contribution),
        marginPct: r1(p.marginPct * 100), costEstimated: p.costEstimated,
      }));
    },
  }],
  ["get_funnel", {
    description: "Funnel stages for a window: impressions, clicks, LP views, ATC, initiated checkout, purchases with per-stage conversion rates. Use for landing-page / conversion questions.",
    params: WINDOW_PARAMS,
    required: [],
    run: (args) => {
      const { w } = windowFrom(args);
      const f = funnelFor(w);
      return {
        impressions: n(f.impressions), clicks: n(f.clicks), lpViews: n(f.lpViews), atc: n(f.atc), ic: n(f.ic), purchases: n(f.purchases),
        ctrPct: r2(f.ctr * 100), lpvRatePct: r1(f.lpvRate * 100), atcRatePct: r1(f.atcRate * 100),
        icRatePct: r1(f.icRate * 100), purchaseRatePct: r1(f.purchaseRate * 100),
      };
    },
  }],
  ["get_orders", {
    description: "Order settlement summary (Shopify): delivered / RTO / returned / cancelled counts and revenue. Use for COD, RTO, returns, settlement questions.",
    params: WINDOW_PARAMS,
    required: [],
    run: (args) => {
      const { w } = windowFrom(args);
      const os: OrderStats = orderStats(w);
      return {
        window: `${w.from}..${w.to}`, total: os.total, delivered: os.delivered, shipped: os.shipped,
        confirmed: os.confirmed, cancelled: os.cancelled, rto: os.rto, returned: os.returned,
        grossRevenue: n(os.grossRevenue), deliveredRevenue: n(os.deliveredRevenue), netRevenue: n(os.netRevenue), aov: n(os.aov),
        rtoRatePct: r1(os.rtoRate * 100), returnRatePct: r1(os.returnRate * 100), cancelRatePct: r1(os.cancelRate * 100),
      };
    },
  }],
  ["get_cities", {
    description: "City-level order stats sorted by order volume: orders, delivered, RTO count and RTO rate. Use for geo/city/RTO-by-location questions.",
    params: WINDOW_PARAMS,
    required: [],
    run: (args) => {
      const { w } = windowFrom(args);
      return cityStats(w).slice(0, 10).map((c) => ({
        city: c.city, orders: c.orders, delivered: c.delivered, rto: c.rto,
        rtoRatePct: r1(c.rtoRate * 100), revenue: n(c.revenue),
      }));
    },
  }],
  ["get_daily_series", {
    description: "Day-by-day spend, revenue, purchases, impressions, clicks. Use for trend, spike, or 'when did it change' questions.",
    params: WINDOW_PARAMS,
    required: [],
    run: (args) => {
      const { w } = windowFrom(args);
      return dailySeries(w).map((d) => ({ date: d.date, spend: n(d.spend), revenue: n(d.revenue), purchases: d.purchases, impressions: n(d.impressions), clicks: n(d.clicks) }));
    },
  }],
  ["get_findings", {
    description: "Pre-computed rule findings (budget waste, funnel weakness, creative fatigue, tracking gaps) for a window, each with severity, diagnosis and recommendation. These are verified facts.",
    params: WINDOW_PARAMS,
    required: [],
    run: (args) => {
      const { w } = windowFrom(args);
      return (runRules(w) as Finding[]).slice(0, 10).map((f) => ({
        module: f.module, severity: f.severity, title: f.title,
        observation: f.observation, evidence: f.evidence,
        diagnosis: f.diagnosis, recommendation: f.recommendation,
        expectedImpact: f.expectedImpact, confidence: f.confidence,
      }));
    },
  }],
  ["compare_windows", {
    description: "Compare a window against the immediately preceding same-length window: % change in spend, revenue, purchases, ROAS, CPA.",
    params: { days: { type: "number", description: "Window length in days (default 7)" } },
    required: [],
    run: (args) => {
      const end = dataEndDate();
      const days = Math.min(90, Math.max(1, Math.round(Number(args.days) || 7)));
      const curW = lastWindow(end, days);
      const prevW = priorWindow(end, days);
      const cur = kpis(curW);
      const prev = kpis(prevW);
      return {
        current: `${curW.from}..${curW.to}`, prior: `${prevW.from}..${prevW.to}`,
        spendChangePct: r1(pct(cur.metrics.spend, prev.metrics.spend)),
        revenueChangePct: r1(pct(cur.metrics.revenue, prev.metrics.revenue)),
        purchasesChangePct: r1(pct(cur.metrics.purchases, prev.metrics.purchases)),
        roasChangePct: r1(pct(cur.roas, prev.roas)),
        cpaChangePct: r1(pct(cur.cpa, prev.cpa)),
      };
    },
  }],
];

export const TOOLS_BY_NAME: Record<string, ToolSpec> = Object.fromEntries(TOOL_SPECS);

export function toolSchemas() {
  return Object.entries(TOOLS_BY_NAME).map(([name, t]) => ({
    type: "function" as const,
    function: {
      name,
      description: t.description,
      parameters: { type: "object", properties: t.params, required: t.required },
    },
  }));
}

export function runTool(name: string, args: Record<string, unknown>): unknown {
  const t = TOOLS_BY_NAME[name];
  if (!t) return { error: `unknown tool ${name}` };
  try {
    return t.run(args);
  } catch (e) {
    return { error: String(e) };
  }
}
