import Link from "next/link";
import { ArrowRight, AlertTriangle, Lightbulb, ShieldAlert } from "lucide-react";
import { PageHeader, Card, Section, StatTile, SeverityBadge, RangePresets, DeltaText, Th, Td } from "@/components/ui";
import { TrendChart, RoasChart } from "@/components/charts";
import { getRange } from "@/lib/range";
import { kpis, dailySeries, campaignRows } from "@/lib/analytics/aggregate";
import { runRules } from "@/lib/analytics/rules";
import { dataset } from "@/lib/data";
import { inr, inrCompact, numCompact, x2, fmtDate, fmtTimeIST, safeDelta, pctStr } from "@/lib/format";
import type { Delta } from "@/lib/format";

export default async function Overview({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  const { r } = await searchParams;
  const { w, prev, vs, key } = getRange(r);

  const ds = dataset();
  const cur = kpis(w);
  const pv = kpis(prev);
  const series = dailySeries(w);
  const prevSeries = dailySeries(prev);
  const trend = series.map((d, i) => ({
    date: d.date,
    revenue: d.revenue,
    spend: d.spend,
    prevRevenue: prevSeries[i]?.revenue,
    prevSpend: prevSeries[i]?.spend,
  }));
  // Daily ROAS nulls on zero-spend days (a gap, not a collapse); roas7 is the
  // 7-day rolling ratio (revenue ÷ spend over the trailing week) — daily ROAS
  // at ~₹2.4K/day spend is noise on a line.
  const roasSeries = series.map((d, i) => {
    const wk = series.slice(Math.max(0, i - 6), i + 1);
    const wkSpend = wk.reduce((s, x) => s + x.spend, 0);
    const wkRev = wk.reduce((s, x) => s + x.revenue, 0);
    return {
      date: d.date,
      roas: d.spend ? d.revenue / d.spend : null,
      roas7: wkSpend ? wkRev / wkSpend : null,
    };
  });
  const findings = runRules(w).slice(0, 4);
  const cs = campaignRows(w).sort((a, b) => b.metrics.spend - a.metrics.spend).slice(0, 5);

  const spark = (key2: "revenue" | "spend") => series.slice(-14).map((d) => d[key2]);
  const purchasesSpark = series.slice(-14).map((d) => d.purchases);
  const ordersByDay = new Map<string, number>();
  for (const o of ds.orders) if (o.date >= w.from && o.date <= w.to) ordersByDay.set(o.date, (ordersByDay.get(o.date) ?? 0) + 1);
  const ordersSpark = series.slice(-14).map((d) => ordersByDay.get(d.date) ?? 0);
  const roasSpark = roasSeries.slice(-14).map((d) => d.roas7 ?? d.roas ?? 0);

  // Attribution parity between Meta purchases and Shopify orders — the gap a
  // reader must know before comparing the two counts.
  const gapPct = cur.os.total ? Math.abs((cur.metrics.purchases - cur.os.total) / cur.os.total) * 100 : 0;
  // Net revenue still in flight — will decay toward delivered as orders land/RTO.
  const inFlight = cur.os.netRevenue - cur.os.deliveredRevenue;

  const sevIcon = { critical: ShieldAlert, high: AlertTriangle, medium: Lightbulb, low: Lightbulb };

  const cmpRows: { label: string; cur: string; prev: string; delta: Delta | null; goodWhen: "up" | "down" }[] = [
    { label: "Spend", cur: inr(cur.metrics.spend), prev: inr(pv.metrics.spend), delta: safeDelta(cur.metrics.spend, pv.metrics.spend, "down", inrCompact), goodWhen: "down" },
    { label: "Revenue (attributed)", cur: inr(cur.metrics.revenue), prev: inr(pv.metrics.revenue), delta: safeDelta(cur.metrics.revenue, pv.metrics.revenue, "up", inrCompact), goodWhen: "up" },
    { label: "Shopify gross", cur: inr(cur.os.grossRevenue), prev: inr(pv.os.grossRevenue), delta: safeDelta(cur.os.grossRevenue, pv.os.grossRevenue, "up", inrCompact), goodWhen: "up" },
    { label: "Shopify net", cur: inr(cur.os.netRevenue), prev: inr(pv.os.netRevenue), delta: safeDelta(cur.os.netRevenue, pv.os.netRevenue, "up", inrCompact), goodWhen: "up" },
    { label: "Delivered", cur: inr(cur.os.deliveredRevenue), prev: inr(pv.os.deliveredRevenue), delta: safeDelta(cur.os.deliveredRevenue, pv.os.deliveredRevenue, "up", inrCompact), goodWhen: "up" },
    { label: "Orders", cur: numCompact(cur.os.total), prev: numCompact(pv.os.total), delta: safeDelta(cur.os.total, pv.os.total, "up", numCompact), goodWhen: "up" },
    { label: "Purchases (Meta)", cur: numCompact(cur.metrics.purchases), prev: numCompact(pv.metrics.purchases), delta: safeDelta(cur.metrics.purchases, pv.metrics.purchases, "up", numCompact), goodWhen: "up" },
    { label: "ROAS", cur: x2(cur.roas), prev: x2(pv.roas), delta: safeDelta(cur.roas, pv.roas, "up", x2), goodWhen: "up" },
    { label: "Net contribution", cur: inr(cur.netContribution), prev: inr(pv.netContribution), delta: safeDelta(cur.netContribution, pv.netContribution, "up", inrCompact), goodWhen: "up" },
  ];

  return (
    <>
      <PageHeader
        title="Overview"
        subtitle={`${fmtDate(w.from)} – ${fmtDate(w.to)} · ${vs}`}
        note={
          ds.fetchedAt
            ? `Data as of ${fmtTimeIST(ds.fetchedAt)} IST · Meta insights lag ~30–60 min behind Ads Manager`
            : undefined
        }
        right={<RangePresets current={key} />}
      />

      {/* KPI row — ordered by decision relevance: money kept → money banked →
          cost → efficiency vs break-even → attribution diagnostics */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mb-6">
        <StatTile
          label="Net contribution" badge="Shopify+costs"
          value={inr(cur.netContribution)}
          delta={safeDelta(cur.netContribution, pv.netContribution, "up", inrCompact)}
          hint={cur.estCostShare > 0.05 ? `COGS estimated for ${pctStr(cur.estCostShare * 100)} of delivered` : "actual COGS"}
        />
        <StatTile label="Delivered revenue" badge="Shopify" value={inr(cur.os.deliveredRevenue)} delta={safeDelta(cur.os.deliveredRevenue, pv.os.deliveredRevenue, "up", inrCompact)} hint="courier-confirmed only" />
        <StatTile label="Spend" badge="Meta" value={inr(cur.metrics.spend)} delta={safeDelta(cur.metrics.spend, pv.metrics.spend, "down", inrCompact)} spark={spark("spend")} />
        <StatTile label="Meta ROAS" badge="Meta" value={x2(cur.roas)} delta={safeDelta(cur.roas, pv.roas, "up", x2)} hint={cur.breakEvenRoas > 0 ? `break-even ${x2(cur.breakEvenRoas)}` : undefined} spark={roasSpark} />
        <StatTile label="Delivered ROAS" badge="Shopify+Meta" value={x2(cur.deliveredRoas)} delta={safeDelta(cur.deliveredRoas, pv.deliveredRoas, "up", x2)} hint="money banked ÷ spend" />
        <StatTile label="CAC" badge="Meta" value={inr(cur.cpa)} delta={safeDelta(cur.cpa, pv.cpa, "down", inrCompact)} hint={`AOV ${inr(cur.os.aov)}`} />
        <StatTile label="Revenue (attributed)" badge="Meta" value={inr(cur.metrics.revenue)} delta={safeDelta(cur.metrics.revenue, pv.metrics.revenue, "up", inrCompact)} hint="7d-click · 1d-view" spark={spark("revenue")} />
        <StatTile label="Orders" badge="Shopify" value={numCompact(cur.os.total)} delta={safeDelta(cur.os.total, pv.os.total, "up", numCompact)} hint={`Meta ${cur.metrics.purchases} · gap ${gapPct.toFixed(0)}%`} spark={ordersSpark} />
        <StatTile label="RTO" badge="Shopify" value={numCompact(cur.os.rto)} hint={`${pctStr(cur.os.rtoRate * 100)} of settled · ${inr(cur.rtoCost)} lost`} />
        <StatTile label="COD share" badge="Shopify" value={pctStr(cur.codShare * 100)} hint="of orders" />
        <StatTile label="Net revenue" badge="Shopify" value={inr(cur.os.netRevenue)} delta={safeDelta(cur.os.netRevenue, pv.os.netRevenue, "up", inrCompact)} hint={`in-flight ${inrCompact(inFlight)} · will decay`} />
        <StatTile label="Shopify gross" badge="Shopify" value={inr(cur.os.grossRevenue)} delta={safeDelta(cur.os.grossRevenue, pv.os.grossRevenue, "up", inrCompact)} hint="incl. RTO/cancelled" />
      </div>

      {/* Prior-period comparison — absolute numbers, not sparkline-only deltas */}
      <Card className="mb-6">
        <Section title="Prior-period comparison" hint={`${fmtDate(prev.from)} – ${fmtDate(prev.to)}`}>
          <table className="w-full text-sm">
            <thead>
              <tr>
                <Th>Metric</Th>
                <Th right>Current</Th>
                <Th right>Prior</Th>
                <Th right>Δ</Th>
              </tr>
            </thead>
            <tbody>
              {cmpRows.map((row) => (
                <tr key={row.label}>
                  <Td className="text-ink2">{row.label}</Td>
                  <Td right>{row.cur}</Td>
                  <Td right>{row.prev}</Td>
                  <Td right>
                    {row.delta === null ? (
                      <span className="text-muted">—</span>
                    ) : row.delta.kind === "pct" ? (
                      <DeltaText value={row.delta.value} good={row.goodWhen} />
                    ) : row.delta.kind === "abs" ? (
                      <span className={"tabular " + (row.delta.good ? "text-good" : "text-crit")}>{row.delta.text}</span>
                    ) : (
                      <span className="text-muted">{row.delta.text}</span>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      </Card>

      {/* Trend + ROAS */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-3 mb-6">
        <Card className="xl:col-span-3">
          <Section title="Revenue vs spend" hint="daily, Meta-attributed · prior window dashed">
            <TrendChart data={trend} />
          </Section>
        </Card>
        <Card className="xl:col-span-2">
          <Section title="Meta ROAS" hint={`daily (gray) · 7-day rolling (blue)${cur.breakEvenRoas > 0 ? ` · break-even ${x2(cur.breakEvenRoas)}` : ""}`}>
            <RoasChart data={roasSeries} target={cur.breakEvenRoas} />
          </Section>
        </Card>
      </div>

      {/* Findings preview + campaign snapshot */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-3">
        <Card className="xl:col-span-3">
          <Section title="Top findings" hint="deterministic engine">
            <div className="flex flex-col gap-2.5">
              {findings.map((f) => {
                const Icon = sevIcon[f.severity];
                return (
                  <Link
                    key={f.id}
                    href="/recommendations"
                    className="flex items-start gap-3 rounded-lg border border-line p-3 hover:bg-surface2/60 transition-colors"
                  >
                    <SeverityBadge sev={f.severity} />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium leading-snug">{f.title}</div>
                      <div className="text-xs text-muted mt-1 line-clamp-2">{f.observation}</div>
                    </div>
                    <Icon size={15} className="text-muted mt-0.5 shrink-0" />
                  </Link>
                );
              })}
            </div>
            <Link href="/recommendations" className="inline-flex items-center gap-1.5 text-xs text-s1 mt-4 hover:underline">
              All recommendations <ArrowRight size={12} />
            </Link>
          </Section>
        </Card>

        <Card className="xl:col-span-2">
          <Section title="Campaign snapshot" hint="by spend">
            <div className="flex flex-col gap-2">
              {cs.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <div className="truncate">{c.name}</div>
                    <div className="text-xs text-muted tabular">{inr(c.metrics.spend)} · {inr(c.cpa)} CPA</div>
                  </div>
                  <span className={"tabular text-sm " + (c.roas >= 2.5 ? "text-good" : c.roas >= 1.5 ? "text-warn" : "text-crit")}>{x2(c.roas)}</span>
                </div>
              ))}
            </div>
            <Link href="/campaigns" className="inline-flex items-center gap-1.5 text-xs text-s1 mt-4 hover:underline">
              All campaigns <ArrowRight size={12} />
            </Link>
          </Section>
        </Card>
      </div>
    </>
  );
}
