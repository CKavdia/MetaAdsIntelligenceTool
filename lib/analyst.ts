// Deterministic conversational analyst (Phase 0). Routes questions to the same
// analytics tools the LLM layer will use in Phase 3 â€” answers are always
// computed from data, never free-handed.
import { lastWindow, priorWindow, kpis, campaignRows, adRows, funnelFor, productProfit, cityStats, pct, orderStats } from "@/lib/analytics/aggregate";
import { runRules } from "@/lib/analytics/rules";
import { dataEndDate } from "@/lib/data";
import { fmtDate } from "@/lib/format";

export interface AnalystReply {
  answer: string;
  bullets: string[];
  table?: { headers: string[]; rows: string[][] };
  intent: string;
}

const n = (x: number) => x.toLocaleString("en-IN", { maximumFractionDigits: 0 });
const inr = (x: number) => "â‚¹" + n(Math.round(x));
const r2 = (x: number) => x.toFixed(2);
const r1 = (x: number) => x.toFixed(1);

export function answerQuestion(qRaw: string): AnalystReply {
  const q = qRaw.toLowerCase();
  const end = dataEndDate();

  if (/(why|reason).*(drop|down|worse|deteriorat|declin|fell|decreas)|roas.*why|performance.*(bad|worse|off)/.test(q)) {
    return whyDeterioration();
  }
  if (/(best|top|good).*(creative|ad|design)|creative.*(best|rank)/.test(q)) {
    return topCreatives();
  }
  if (/scale|more budget|budget.*(increase|raise|add)/.test(q)) {
    return scaleAdvice();
  }
  if (/product.*(profit|margin|scale|advertis)|profitab|which product/.test(q)) {
    return productAdvice();
  }
  if (/(cod|rto|return|cancel)/.test(q)) {
    return rtoAnswer();
  }
  if (/(funnel|landing|convert|website|page)/.test(q)) {
    return funnelAnswer();
  }
  if (/(city|geo|location|state|audience|placement)/.test(q)) {
    return geoAnswer();
  }
  if (/(today|what.*do|action|priorit|three|3 things|first)/.test(q)) {
    return todayActions();
  }
  if (/(compare|vs|versus|week over week|this week|last week)/.test(q)) {
    return compareWeeks();
  }
  if (/(summar|overview|performance|last 30|last 7|report|how (is|are)|doing)/.test(q)) {
    return performanceSummary();
  }
  return fallback();
}

// ---------- intents ----------
function performanceSummary(): AnalystReply {
  const w = lastWindow(dataEndDate(), 30);
  const p = priorWindow(dataEndDate(), 30);
  const cur = kpis(w), pv = kpis(p);
  return {
    intent: "performance_summary",
    answer: `Last 30 days (${fmtDate(w.from)} â€“ ${fmtDate(w.to)}) vs the prior 30:`,
    bullets: [
      `Spend ${inr(cur.metrics.spend)} (${sign(pct(cur.metrics.spend, pv.metrics.spend))}) Â· Revenue ${inr(cur.metrics.revenue)} (${sign(pct(cur.metrics.revenue, pv.metrics.revenue))})`,
      `ROAS ${r2(cur.roas)}Ã— vs ${r2(pv.roas)}Ã— prior Â· CPA ${inr(cur.cpa)} vs ${inr(pv.cpa)}`,
      `Meta purchases ${n(cur.metrics.purchases)} Â· Shopify orders ${n(cur.os.total)} Â· Delivered ${n(cur.os.delivered)}`,
      `Delivered revenue ${inr(cur.os.deliveredRevenue)} Â· Net contribution after all costs ${inr(cur.netContribution)}`,
      `RTO ${r1(cur.os.rtoRate * 100)}% Â· Returns ${r1(cur.os.returnRate * 100)}%`,
    ],
  };
}

function whyDeterioration(): AnalystReply {
  const w = lastWindow(dataEndDate(), 7);
  const p7 = lastWindow(priorWindow(dataEndDate(), 7).to, 7);
  const cur = kpis(w), pv = kpis(p7);
  const cs = campaignRows(w);
  const pvRows = campaignRows(p7);
  const movers = cs
    .map((c) => ({ c, prev: pvRows.find((x) => x.id === c.id) }))
    .map(({ c, prev }) => ({ name: c.name, roas: c.roas, prevRoas: prev?.roas ?? 0, dSpend: pct(c.metrics.spend, prev?.metrics.spend ?? 0) }))
    .sort((a, b) => a.roas - a.prevRoas - (b.roas - b.prevRoas));

  const gaps = runRules(w).filter((f) => f.module === "tracking");
  return {
    intent: "why_deterioration",
    answer: `Last 7 days ROAS ${r2(cur.roas)}Ã— vs ${r2(pv.roas)}Ã— the week before. Biggest movers:`,
    bullets: [
      ...movers.slice(0, 3).map((m) => `${m.name}: ROAS ${r2(m.prevRoas)}Ã— â†’ ${r2(m.roas)}Ã— (spend ${sign(m.dSpend)})`),
      ...(gaps.length ? [`âš  Tracking: ${gaps[0].title} â€” part of any apparent drop is measurement, not demand.`] : []),
      `Account CTR ${r2(cur.ctr * 100)}% vs ${r2(pv.ctr * 100)}% prior â€” ${cur.ctr < pv.ctr ? "click-through is softening (creative/audience)" : "click-through holding"}.`,
    ],
    table: {
      headers: ["Campaign", "ROAS now", "ROAS prior"],
      rows: movers.map((m) => [m.name, r2(m.roas) + "Ã—", r2(m.prevRoas) + "Ã—"]),
    },
  };
}

function topCreatives(): AnalystReply {
  const ads = adRows(lastWindow(dataEndDate(), 30));
  const top = ads.filter((a) => a.metrics.purchases > 0).sort((a, b) => b.metrics.revenue - a.metrics.revenue).slice(0, 5);
  return {
    intent: "top_creatives",
    answer: "Top 5 creatives by attributed revenue over the last 30 days:",
    bullets: [],
    table: {
      headers: ["Creative", "Spend", "Purchases", "Revenue", "ROAS", "CTR"],
      rows: top.map((a) => [a.name, inr(a.metrics.spend), n(a.metrics.purchases), inr(a.metrics.revenue), r2(a.roas) + "Ã—", r2(a.ctr * 100) + "%"]),
    },
  };
}

function scaleAdvice(): AnalystReply {
  const w = lastWindow(dataEndDate(), 30);
  const findings = runRules(w).filter((f) => f.module === "budget" && (f.severity === "high" || f.severity === "critical"));
  return {
    intent: "scale",
    answer: "Budget moves supported by the current window:",
    bullets: findings.map((f) => `${f.title} â€” ${f.recommendation}`),
  };
}

function productAdvice(): AnalystReply {
  const w = lastWindow(dataEndDate(), 30);
  const profit = productProfit(w).slice(0, 5);
  return {
    intent: "product_profitability",
    answer: "Best products by contribution margin (after COGS, shipping, RTO, returns, gateway):",
    bullets: [],
    table: {
      headers: ["Product", "Delivered rev", "Contribution", "Margin", "RTO"],
      rows: profit.map((p) => [p.title, inr(p.deliveredRevenue), inr(p.contribution), r1(p.marginPct * 100) + "%", String(p.rto)]),
    },
  };
}

function rtoAnswer(): AnalystReply {
  const w = lastWindow(dataEndDate(), 30);
  const os = orderStats(w);
  const cities = cityStats(w).sort((a, b) => b.rtoRate - a.rtoRate).slice(0, 4);
  return {
    intent: "cod_rto",
    answer: `Settlement economics, last 30 days: RTO ${r1(os.rtoRate * 100)}%, returns ${r1(os.returnRate * 100)}%, cancellations ${r1(os.cancelRate * 100)}%.`,
    bullets: [
      `Of ${n(os.total)} orders: ${n(os.delivered)} delivered, ${os.rto} RTO, ${os.returned} returned, ${os.cancelled} cancelled.`,
      `Worst RTO geographies: ${cities.map((c) => `${c.city} ${r1(c.rtoRate * 100)}%`).join(", ")}.`,
      `Delivered revenue ${inr(os.deliveredRevenue)} vs gross ${inr(os.grossRevenue)} â€” the gap is what Meta ROAS never sees.`,
    ],
  };
}

function funnelAnswer(): AnalystReply {
  const f = funnelFor(lastWindow(dataEndDate(), 30));
  return {
    intent: "funnel",
    answer: "Funnel, last 30 days (Meta-attributed):",
    bullets: [
      `Click â†’ LP view ${r1(f.lpvRate * 100)}% Â· LP â†’ ATC ${r1(f.atcRate * 100)}% Â· ATC â†’ Checkout ${r1(f.icRate * 100)}% Â· Checkout â†’ Purchase ${r1(f.purchaseRate * 100)}%`,
      `Weakest stage vs benchmark drives the recommendation engine's funnel finding â€” see the Funnel page.`,
    ],
  };
}

function geoAnswer(): AnalystReply {
  const cities = cityStats(lastWindow(dataEndDate(), 30)).slice(0, 6);
  return {
    intent: "geo",
    answer: "Top cities by order volume, last 30 days:",
    bullets: [],
    table: {
      headers: ["City", "Orders", "Delivered", "RTO%", "Revenue"],
      rows: cities.map((c) => [c.city, String(c.orders), String(c.delivered), r1(c.rtoRate * 100) + "%", inr(c.revenue)]),
    },
  };
}

function todayActions(): AnalystReply {
  const w = lastWindow(dataEndDate(), 7);
  const top = runRules(w).slice(0, 3);
  return {
    intent: "today_actions",
    answer: "The three highest-priority actions right now:",
    bullets: top.map((f, i) => `${i + 1}. [${f.severity.toUpperCase()}] ${f.recommendation}`),
  };
}

function compareWeeks(): AnalystReply {
  const w7 = lastWindow(dataEndDate(), 7);
  const p7 = lastWindow(priorWindow(dataEndDate(), 7).to, 7);
  const a = kpis(w7), b = kpis(p7);
  return {
    intent: "compare_weeks",
    answer: "This week vs last week:",
    bullets: [
      `Spend ${inr(a.metrics.spend)} vs ${inr(b.metrics.spend)} (${sign(pct(a.metrics.spend, b.metrics.spend))})`,
      `ROAS ${r2(a.roas)}Ã— vs ${r2(b.roas)}Ã— Â· CPA ${inr(a.cpa)} vs ${inr(b.cpa)}`,
      `Orders ${n(a.os.total)} vs ${n(b.os.total)} Â· Delivered revenue ${inr(a.os.deliveredRevenue)} vs ${inr(b.os.deliveredRevenue)}`,
    ],
  };
}

function fallback(): AnalystReply {
  return {
    intent: "fallback",
    answer: "I answer from structured analytics over the connected data (demo dataset for now). Try:",
    bullets: [
      "Analyse my Meta Ads performance over the last 30 days",
      "Why has ROAS dropped this week?",
      "Find my five best-performing creatives",
      "Which campaigns should I scale?",
      "Which products should I advertise more aggressively?",
      "What are the three most important things I should do today?",
    ],
  };
}

const sign = (x: number) => (x >= 0 ? "+" : "") + x.toFixed(1) + "%";
interface Window { from: string; to: string }
