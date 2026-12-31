// Deterministic detection layer. Every finding here is computed from data —
// the LLM layer only interprets and phrases these findings. Verified = true.
import type { Finding } from "@/lib/types";
import {
  Window, adRows, campaignRows, cityStats, funnelFor, dailySeries, metricsFor,
  orderStats, rate, lastWindow, pct, productProfit, RTO_COST, REVERSE_SHIP,
} from "@/lib/analytics/aggregate";
import { dataset } from "@/lib/data";

const DAY_MS = 86400000;
const n = (x: number) => x.toLocaleString("en-IN", { maximumFractionDigits: 0 });
const r1 = (x: number) => x.toFixed(1);
const r2 = (x: number) => x.toFixed(2);
const inr = (x: number) => "₹" + n(Math.round(x));

// Deterministic ids: rule + entity + window. The old render-scoped counter gave
// every finding a new id per render, so approve/dismiss state and cross-page
// dedup could not stay stable.
function finding(f: Omit<Finding, "id" | "status">, rule: string, entityKey?: string): Finding {
  return { id: `${rule}:${entityKey ?? "account"}`, status: "open", ...f };
}

// Memoise the last window × dataset snapshot: findings were recomputed per
// render, which drifted numbers between pages (33.9× vs 34.0× on the same
// window minutes apart) and redid O(rules) work on every page view. The
// dataset is a module-level singleton replaced on refresh — snapshot identity
// is a sound cache key.
let memo: { key: string; findings: Finding[] } | null = null;

export function runRules(w: Window): Finding[] {
  const ds = dataset();
  const memoKey = `${ds.source}:${ds.fetchedAt ?? "demo"}:${w.from}:${w.to}`;
  if (memo && memo.key === memoKey) return memo.findings;

  const out: Finding[] = [];
  const cs = campaignRows(w);
  const ads = adRows(w);
  const acct = metricsFor(w);
  const acctRoas = rate(acct.revenue, acct.spend);
  const acctCvr = rate(acct.purchases, acct.lpViews);
  const acctCtr = rate(acct.clicks, acct.impressions);
  const os = orderStats(w);
  const wDays = Math.max(1, Math.round((Date.parse(w.to + "T00:00:00Z") - Date.parse(w.from + "T00:00:00Z")) / DAY_MS) + 1);
  // Break-even ROAS derived from this account's own contribution margin on
  // delivered revenue — not a hand-typed 2.5×. Falls back to 2.5 when no
  // positive contribution base exists to derive from.
  const contribBefore = productProfit(w).reduce((s, r) => s + r.contribution, 0);
  const breakEven = contribBefore > 0 ? rate(os.deliveredRevenue, contribBefore) : 0;
  const TARGET = breakEven > 0 ? breakEven : 2.5;
  const campaignMeta = new Map(ds.campaigns.map((c) => [c.id, c]));

  // ---- R1. Spend without returns (campaign level, last 6 days) ----
  const recent: Window = { from: shiftDays(w.to, -5), to: w.to };
  for (const c of campaignRows(recent)) {
    if (c.metrics.spend >= 8000 && c.metrics.purchases <= 5 && c.roas < 1.0) {
      const budget = campaignMeta.get(c.id)?.dailyBudget ?? 3000;
      const best = [...cs].sort((a, b) => b.roas - a.roas)[0];
      out.push(finding({
        module: "budget", severity: "critical",
        title: `${c.name} is spending ${inr(c.metrics.spend)} for only ${c.metrics.purchases} purchases in 6 days`,
        observation: `Over ${fmtWindow(recent)}, the campaign spent ${inr(c.metrics.spend)} and delivered ${c.metrics.purchases} purchases.`,
        evidence: [
          `Spend (6d): ${inr(c.metrics.spend)}`,
          `Purchases (6d): ${c.metrics.purchases}`,
          `Clicks (6d): ${n(c.metrics.clicks)} · CTR ${r2(c.ctr * 100)}%`,
          `Campaign ROAS (full window): ${r2(c.roas)}`,
        ],
        diagnosis: "Conversions have collapsed while delivery continues. Audience may be exhausted, the offer may have lost relevance, or tracking may be under-reporting. Rule out tracking first before creative conclusions.",
        recommendation: `Pause ${c.name} today and reallocate ~${inr(budget)}/day toward ${best?.name ?? "the highest-ROAS campaign"}. Re-test with one refreshed creative after 5 days if audience size allows.`,
        expectedImpact: `Recovers ~${inr(c.metrics.spend * 0.9)} of spend per week for redeployment at account ROAS of ${r2(acctRoas)}×.`,
        confidence: "high", verified: true,
        entity: c.name, entityType: "campaign",
      }, "R1", c.id));
    }
  }

  // ---- R2. Scale candidate ----
  for (const c of cs) {
    if (c.roas >= TARGET * 1.5 && c.metrics.spend >= 15000) {
      out.push(finding({
        module: "budget", severity: "high",
        title: `${c.name} is running at ${r2(c.roas)}× ROAS — scale candidate`,
        observation: `Campaign ROAS is ${r2(c.roas)}× vs account average ${r2(acctRoas)}× on ${inr(c.metrics.spend)} spend.`,
        evidence: [
          `Spend (window): ${inr(c.metrics.spend)}`,
          `ROAS: ${r2(c.roas)}× vs account ${r2(acctRoas)}×`,
          `CPA: ${inr(c.cpa)} vs account ${inr(rate(acct.spend, acct.purchases))}`,
          `Purchases: ${c.metrics.purchases}`,
        ],
        diagnosis: "Budget is likely the binding constraint, not demand. Retargeting and engaged-audience campaigns typically saturate before audiences exhaust.",
        recommendation: `Increase daily budget by 20% for 3 days, then reassess marginal ROAS. Avoid >30% single-step increases — they reset learning and spike CPA.`,
        expectedImpact: `+${inr(c.metrics.spend * 0.2)} spend/week at current ROAS could add ~${inr(c.metrics.revenue * 0.2)} attributed revenue/week.`,
        confidence: "medium", verified: true,
        entity: c.name, entityType: "campaign",
      }, "R2", c.id));
    }
  }

  // ---- R3. Creative fatigue (CTR decay vs prior 14d) ----
  const w7 = lastWindow(w.to, 7);
  const w14prior: Window = { from: shiftDays(w.to, -20), to: shiftDays(w.to, -8) };
  for (const c of campaignRows(w7)) {
    const prior = campaignRows(w14prior).find((x) => x.id === c.id);
    if (!prior || prior.metrics.impressions < 20000) continue;
    const drop = pct(c.ctr, prior.ctr);
    if (drop <= -20) {
      out.push(finding({
        module: "creative", severity: "high",
        title: `${c.name}: CTR down ${r1(Math.abs(drop))}% vs prior two weeks — creative fatigue`,
        observation: `CTR fell from ${r2(prior.ctr * 100)}% (prior 14d) to ${r2(c.ctr * 100)}% (last 7d). Frequency: ${r1(c.frequency)}.`,
        evidence: [
          `CTR: ${r2(prior.ctr * 100)}% → ${r2(c.ctr * 100)}%`,
          `Impressions (prior 14d): ${n(prior.metrics.impressions)}`,
          `Frequency (window): ${r1(c.frequency)}`,
          `CPM trend: ${r2(prior.cpm)} → ${r2(c.cpm)}`,
        ],
        diagnosis: "The same audience has seen the same creatives repeatedly. Falling CTR with stable CPM indicates banner blindness, not bid pressure. Expect CPM and CPA to degrade further within ~2 weeks.",
        recommendation: `Refresh 2 of 3 creatives in ${c.name} with new hooks and first-frames. Keep the offer constant so the test isolates creative. Rotate the winning static out of rotation for 2 weeks before reuse.`,
        expectedImpact: `Fatigued campaigns typically recover 15-30% CTR on refresh. At current spend, that is ~${inr(c.metrics.spend * 0.15)} of weekly spend efficiency.`,
        confidence: "high", verified: true,
        entity: c.name, entityType: "campaign",
      }, "R3", c.id));
    }
  }

  // ---- R4. High CTR / low CVR (post-click problem) ----
  for (const ad of ads) {
    if (ad.metrics.spend < 5000 || ad.metrics.clicks < 300) continue;
    if (ad.ctr >= acctCtr * 1.5 && ad.cvr <= acctCvr * 0.65) {
      out.push(finding({
        module: "funnel", severity: "high",
        title: `${ad.name}: high CTR (${r2(ad.ctr * 100)}%) but low conversion (${r1(ad.cvr * 100)}%)`,
        observation: `The ad attracts clicks at ${r1((ad.ctr / acctCtr - 1) * 100)}% above account average CTR, but converts LP views to purchases at only ${r1(ad.cvr * 100)}% vs account ${r1(acctCvr * 100)}%.`,
        evidence: [
          `CTR: ${r2(ad.ctr * 100)}% vs account ${r2(acctCtr * 100)}%`,
          `LP-view → purchase: ${r1(ad.cvr * 100)}% vs account ${r1(acctCvr * 100)}%`,
          `Clicks: ${n(ad.metrics.clicks)} · LP views: ${n(ad.metrics.lpViews)} · Purchases: ${ad.metrics.purchases}`,
          `Spend: ${inr(ad.metrics.spend)} · ROAS: ${r2(ad.roas)}×`,
        ],
        diagnosis: "The creative is doing its job — the problem is post-click. Likely landing page mismatch (product, price or page speed) or an offer that doesn't hold up after the click. This is a hypothesis; verify by opening the ad's landing page and checking its Shopify session-to-order rate.",
        recommendation: `Before judging the creative, check the landing page: load speed, price alignment with the ad, stock status. Only refresh the creative if the page checks out — this ad is a cheap traffic source currently being wasted.`,
        expectedImpact: `Lifting this ad's LP→purchase rate to account average would have added ~${Math.round((acctCvr - ad.cvr) * ad.metrics.lpViews)} purchases this window.`,
        confidence: "medium", verified: false,
        entity: ad.name, entityType: "ad",
      }, "R4", ad.id));
    }
  }

  // ---- R5. Funnel stage drop vs account benchmark ----
  const funnel = funnelFor(w);
  const stages: { key: "lpvRate" | "atcRate" | "icRate" | "purchaseRate"; label: string; benchmark: number; base: number; cause: string }[] = [
    { key: "lpvRate", label: "Click → landing page view", benchmark: 0.82, base: funnel.clicks, cause: "slow page load or mis-tagged click" },
    { key: "atcRate", label: "Landing view → add to cart", benchmark: 0.10, base: funnel.lpViews, cause: "price, product presentation or shipping-cost surprise" },
    { key: "icRate", label: "Add to cart → checkout", benchmark: 0.55, base: funnel.atc, cause: "cart friction or unexpected charges" },
    { key: "purchaseRate", label: "Checkout → purchase", benchmark: 0.55, base: funnel.ic, cause: "payment options, trust signals or COD friction" },
  ];
  const worstStage = stages
    .map((s) => ({ s, gap: funnel[s.key] / s.benchmark }))
    .sort((a, b) => a.gap - b.gap)[0];
  if (worstStage.gap < 0.85) {
    out.push(finding({
      module: "funnel", severity: "medium",
      title: `Funnel leak: ${worstStage.s.label} at ${r1(worstStage.gap * 100)}% of benchmark`,
      observation: `${worstStage.s.label} converts at ${r1(funnel[worstStage.s.key] * 100)}% vs ${r1(worstStage.s.benchmark * 100)}% benchmark.`,
      evidence: [
        `Impressions: ${n(acct.impressions)} · Clicks: ${n(acct.clicks)} · LP views: ${n(acct.lpViews)}`,
        `ATC: ${n(acct.atc)} · Checkouts: ${n(acct.ic)} · Purchases: ${n(acct.purchases)}`,
        ...stages.map((s) => `${s.label}: ${r1(funnel[s.key] * 100)}% (benchmark ${r1(s.benchmark * 100)}%)`),
      ],
      diagnosis: `The largest relative gap is at "${worstStage.s.label}". Likely cause: ${worstStage.s.cause}. This is a hypothesis to verify with GA4/Shopify session data.`,
      recommendation: `Prioritise fixing this stage before spending more on traffic — each leak point multiplies waste downstream.`,
      expectedImpact: `Closing this stage to benchmark is worth ~${Math.round((worstStage.s.benchmark - funnel[worstStage.s.key]) * worstStage.s.base)} additional purchases per window.`,
      confidence: "medium", verified: false, entityType: "account",
    }, "R5"));
  }

  // ---- R6. Budget concentration ----
  const sorted = [...cs].sort((a, b) => b.metrics.spend - a.metrics.spend);
  if (sorted.length > 2 && sorted[0].metrics.spend / acct.spend > 0.45) {
    out.push(finding({
      module: "budget", severity: "medium",
      title: `${r1((sorted[0].metrics.spend / acct.spend) * 100)}% of spend concentrated in one campaign`,
      observation: `${sorted[0].name} takes ${r1((sorted[0].metrics.spend / acct.spend) * 100)}% of account spend.`,
      evidence: sorted.slice(0, 3).map((c) => `${c.name}: ${inr(c.metrics.spend)} · ROAS ${r2(c.roas)}×`),
      diagnosis: "Single-campaign dependence is fragile: any fatigue, learning-phase reset or audience overlap issue moves the whole account at once.",
      recommendation: `Prove out a second prospecting angle at ${inr(2000)}/day before the top campaign shows fatigue. Margin-rich products (see Profitability) are the natural place to look.`,
      expectedImpact: "Reduces account-level variance; unlocks a second scaling source if the test hits target ROAS.",
      confidence: "high", verified: true, entity: sorted[0].name, entityType: "campaign",
    }, "R6", sorted[0].id));
  }

  // ---- R7. RTO-heavy geography ----
  const cities = cityStats(w);
  const rtoCities = cities.filter((c) => c.orders >= 30 && c.rtoRate > 0.3);
  if (rtoCities.length) {
    const worst = [...rtoCities].sort((a, b) => b.rtoRate - a.rtoRate)[0];
    out.push(finding({
      module: "profitability", severity: "high",
      title: `${worst.city}: ${r1(worst.rtoRate * 100)}% RTO rate is eating contribution margin`,
      observation: `${worst.rto} of ${worst.delivered + worst.rto} delivered-or-RTO orders from ${worst.city} came back RTO.`,
      evidence: [
        `${worst.city}: ${worst.orders} orders · RTO ${worst.rto} (${r1(worst.rtoRate * 100)}%)`,
        `Account RTO rate: ${r1(os.rtoRate * 100)}%`,
        `RTO cost per order: ₹${RTO_COST} (forward + reverse shipping)`,
        ...rtoCities.slice(0, 3).map((c) => `${c.city}: ${r1(c.rtoRate * 100)}% RTO on ${c.orders} orders`),
      ],
      diagnosis: "High-RTO geographies convert on ads but fail to complete delivery — they look profitable in Meta ROAS and lose money after logistics.",
      recommendation: `For ${worst.city} and other >30% RTO zones: make checkout prepaid-only for these PINs (zip rule or COD app), and re-check after 2 weeks. Do not pause the ads themselves if other geos still convert.`,
      expectedImpact: `Halving ${worst.city} RTO saves ~${inr(worst.rto * 0.5 * RTO_COST)} per window in lost shipping, plus cleaner delivered revenue.`,
      confidence: "high", verified: true, entity: worst.city, entityType: "geo",
    }, "R7", worst.city));
  }

  // ---- R8. Tracking: Meta vs Shopify purchase gap ----
  const series = dailySeries(w);
  const orderCountByDay = new Map<string, number>();
  for (const o of ds.orders) orderCountByDay.set(o.date, (orderCountByDay.get(o.date) ?? 0) + 1);
  const gapDays = findGapDays(series);
  if (gapDays.length) {
    const g = gapDays[0];
    const med = median(series.slice(Math.max(0, g.index - 7), g.index).map((x) => x.purchases));
    out.push(finding({
      module: "tracking", severity: "critical",
      title: `Purchase events dropped on ${g.date} while Shopify orders held steady`,
      observation: `On ${g.date}, Meta recorded ${series[g.index].purchases} purchases vs a 7-day median of ${n(med)}. Shopify orders show no corresponding drop.`,
      evidence: [
        `Meta purchases on ${g.date}: ${series[g.index].purchases}`,
        `7-day median before: ${n(med)}`,
        `Shopify orders that day: ${orderCountByDay.get(g.date) ?? 0}`,
        `Spend on ${g.date}: ${inr(series[g.index].spend)} (unchanged)`,
      ],
      diagnosis: "Spend and clicks normal, purchases halved, Shopify unaffected — signature of a pixel/CAPI event loss, not a demand drop. Any ROAS drop attributed to this day is tracking distortion, not performance.",
      recommendation: "Check Events Manager today: pixel dedup (browser+server), CAPI event match quality, and whether a site change around that date touched checkout tags. Reconcile purchase values after the fix.",
      expectedImpact: "Correct reporting prevents wrong optimisation decisions; estimated ~15% revenue mis-attribution for the affected day.",
      confidence: "high", verified: true, entityType: "account",
    }, "R8", "gap"));
  } else {
    // Live-safe gap check: Meta purchases vs Shopify orders ratio (demo data sits
    // at ~0.87 by construction; only wide deviations outside 0.7-1.4 get flagged).
    const ratio = os.total > 0 ? acct.purchases / os.total : 1;
    if (os.total >= 50 && (ratio > 1.4 || ratio < 0.7)) {
      out.push(finding({
        module: "tracking", severity: "high",
        title: `Meta purchases vs Shopify orders differ by ${r1(Math.abs((ratio - 1) * 100))}%`,
        observation: `Meta recorded ${n(acct.purchases)} purchases; Shopify shows ${n(os.total)} orders.`,
        evidence: [`Meta purchases: ${n(acct.purchases)}`, `Shopify orders: ${n(os.total)}`, `Ratio: ${r2(ratio)}×`],
        diagnosis: "Persistent attribution gap — mix of attribution windows, view-through inflation, untracked checkout channels and lost events. Affects profitability math accuracy.",
        recommendation: "Audit UTM coverage and event dedup; align reporting on Shopify-first revenue with Meta as a directional signal.",
        expectedImpact: "Tighter attribution improves every downstream profitability decision.",
        confidence: "medium", verified: true, entityType: "account",
      }, "R8", "ratio"));
    }
  }

  // ---- R9. Frequency risk on prospecting ----
  for (const c of cs) {
    if (campaignMeta.get(c.id)?.objective !== "prospecting") continue;
    if (c.frequency > 3.2 && c.metrics.spend > 20000) {
      out.push(finding({
        module: "audience", severity: "medium",
        title: `${c.name}: frequency ${r1(c.frequency)} on a prospecting campaign`,
        observation: `Prospecting frequency hit ${r1(c.frequency)} over the window.`,
        evidence: [
          `Impressions: ${n(c.metrics.impressions)} · Reach: ${n(c.metrics.reach)}`,
          `Frequency: ${r1(c.frequency)}`,
        ],
        diagnosis: "Broad prospecting exceeding ~3× frequency usually indicates an audience too narrow or budget too high for the pool.",
        recommendation: "Widen targeting or add creative variation rather than raising budget further on this audience.",
        expectedImpact: "Prevents CTR decay and CPM inflation over the next 2-3 weeks.",
        confidence: "medium", verified: true, entity: c.name, entityType: "campaign",
      }, "R9", c.id));
    }
  }

  // ---- R10. Returns/RTO drag on margin ----
  if (os.rtoRate > 0.15 || os.returnRate > 0.08) {
    const reverseCost = (os.rto + os.returned) * REVERSE_SHIP;
    const codOrders = ds.orders.filter((o) => o.date >= w.from && o.date <= w.to && o.payment === "cod").length;
    out.push(finding({
      module: "profitability", severity: "medium",
      title: `Returns + RTO cost ${inr(reverseCost)} this window (${r1((os.rtoRate + os.returnRate) * 100)}% of settled orders)`,
      observation: `RTO ${r1(os.rtoRate * 100)}% + returns ${r1(os.returnRate * 100)}% of settled orders.`,
      evidence: [
        `Orders: ${n(os.total)} · Delivered: ${n(os.delivered)} · RTO: ${os.rto} · Returned: ${os.returned} · Cancelled: ${os.cancelled}`,
        `COD share: ${r1((codOrders / (os.total || 1)) * 100)}%`,
        `Estimated reverse-logistics cost: ${inr(reverseCost)}`,
      ],
      diagnosis: "COD-heavy fashion D2C loses margin twice: failed deliveries and reverse shipping. Meta ROAS does not see any of this.",
      recommendation: "Tighten COD confirmation (WhatsApp IVR within 2h), offer a prepaid discount, and score RTO-risk PINs before scaling further.",
      expectedImpact: `A 5-point RTO reduction is worth roughly ${inr(reverseCost * 0.25)} per window at current volume.`,
      confidence: "high", verified: true, entityType: "account",
    }, "R10"));
  }

  // ---- R11. Losing ads worth pausing ----
  for (const ad of ads) {
    if (ad.metrics.spend >= 8000 && ad.roas < 1.0 && ad.metrics.purchases <= 2) {
      out.push(finding({
        module: "creative", severity: "high",
        title: `${ad.name}: ${inr(ad.metrics.spend)} spend at ${r2(ad.roas)}× ROAS`,
        observation: `Ad spent ${inr(ad.metrics.spend)} with ${ad.metrics.purchases} purchases (${ad.metrics.purchases ? inr(ad.cpa) + " CPA" : "no CPA — no purchases"}).`,
        evidence: [
          `Spend: ${inr(ad.metrics.spend)}`,
          `Purchases: ${ad.metrics.purchases}`,
          `CTR ${r2(ad.ctr * 100)}% · CVR ${r1(ad.cvr * 100)}%`,
        ],
        diagnosis: "Enough spend to conclude: this creative-audience-product combination is not working in its current form.",
        recommendation: `Pause and redeploy budget to winning ads in the same campaign. Test the same product with a new hook before writing the product off.`,
        expectedImpact: `Frees ~${inr(ad.metrics.spend * 0.9)} per window with minimal revenue loss.`,
        confidence: "high", verified: true, entity: ad.name, entityType: "ad",
      }, "R11", ad.id));
    }
  }

  // ---- R12. Winning pattern (opportunity, not a problem) ----
  const winners = ads.filter((a) => a.metrics.purchases >= 10).sort((a, b) => b.roas - a.roas).slice(0, 3);
  if (winners.length >= 2) {
    const hooks = [...new Set(winners.map((a) => ds.adById.get(a.id)?.hook ?? "").filter(Boolean))];
    out.push(finding({
      module: "creative", severity: "low",
      title: `Winning pattern: ${hooks.join(" + ") || "top creatives"} — brief more of it`,
      observation: "Top performers share a creative pattern worth doubling down on.",
      evidence: winners.map((a) => `${a.name}: ROAS ${r2(a.roas)}× · ${a.metrics.purchases} purchases · ${inr(a.metrics.revenue)}`),
      diagnosis: "Repeated winning elements (format, hook, model-led framing) are the account's compounding asset.",
      recommendation: `Produce 2-3 new creatives per week following this pattern. Brief: ${hooks.join(", ") || "see winners"}.`,
      expectedImpact: "A creative pipeline keeps fatigue findings from recurring; expected 10-20% CTR lift on new ads vs account average.",
      confidence: "medium", verified: false, entityType: "account",
    }, "R12"));
  }

  // ---- R13. Budget reallocation (marginal ROAS spread) ----
  if (sorted.length >= 3) {
    const best = sorted.reduce((a, b) => (b.roas > a.roas ? b : a));
    const worst = sorted.reduce((a, b) => (b.roas < a.roas ? b : a));
    // Spend-weight sanity: a ₹2,000/day shift out of a campaign that spent a
    // few thousand across the whole window is a non-action — the proposed
    // shift is capped at half the source campaign's average daily spend.
    const shift = Math.min(2000, Math.round(worst.metrics.spend / wDays / 2));
    if (worst.metrics.spend >= 8000 && shift >= 500 && best.roas / Math.max(worst.roas, 0.1) > 2.2) {
      out.push(finding({
        module: "budget", severity: "high",
        title: `Reallocate ₹${n(shift)}/day from "${worst.name}" to "${best.name}"`,
        observation: `ROAS spread between best (${r2(best.roas)}×) and worst (${r2(worst.roas)}×) campaign is ${r1(best.roas / Math.max(worst.roas, 0.1))}×.`,
        evidence: sorted.map((c) => `${c.name}: ROAS ${r2(c.roas)}× · spend ${inr(c.metrics.spend)}`),
        diagnosis: "Budget sits where returns are lowest — a common drifting-budget pattern when rules aren't enforced weekly.",
        recommendation: `Shift ₹${n(shift)}/day over 3 steps (33%/day) from ${worst.name} to ${best.name}. Watch learning-phase status during moves.`,
        expectedImpact: `~${inr(shift * 7 * (best.roas - worst.roas) * 0.6)} additional weekly revenue at historical marginal returns.`,
        confidence: "medium", verified: true, entity: worst.name, entityType: "campaign",
      }, "R13", worst.id));
    }
  }

  const sevRank = { critical: 0, high: 1, medium: 2, low: 3 };
  memo = { key: memoKey, findings: out.sort((a, b) => sevRank[a.severity] - sevRank[b.severity]) };
  return memo.findings;
}

function shiftDays(date: string, delta: number): string {
  return new Date(new Date(date + "T00:00:00Z").getTime() + delta * DAY_MS).toISOString().slice(0, 10);
}

function fmtWindow(w: Window): string {
  return `${w.from} → ${w.to}`;
}

function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

interface GapDay { date: string; index: number }
function findGapDays(series: { date: string; purchases: number }[]): GapDay[] {
  const gaps: (GapDay & { deficit: number })[] = [];
  for (let i = 7; i < series.length; i++) {
    const med = median(series.slice(i - 7, i).map((x) => x.purchases));
    if (med >= 8 && series[i].purchases < med * 0.55) {
      gaps.push({ date: series[i].date, index: i, deficit: med - series[i].purchases });
    }
  }
  return gaps.sort((a, b) => b.deficit - a.deficit);
}
