import { PageHeader, Card, Section, StatTile, Th, Td, RangePresets } from "@/components/ui";
import { getRange } from "@/lib/range";
import { kpis, productProfit, cityStats, pct, rate } from "@/lib/analytics/aggregate";
import { inr, inrCompact, numCompact, pctStr, safeDelta } from "@/lib/format";

export default async function Profitability({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  const { r } = await searchParams;
  const { w, prev, key } = getRange(r);

  const cur = kpis(w);
  const pv = kpis(prev);
  const profit = productProfit(w);
  const cities = cityStats(w);

  const blendedRoas = cur.roas;
  const netRoas = rate(cur.os.deliveredRevenue, cur.metrics.spend);

  return (
    <>
      <PageHeader
        title="Profitability"
        subtitle="Shopify-first economics: COD, RTO and returns priced in — Meta ROAS alone does not see these"
        right={<RangePresets current={key} />}
      />

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mb-6">
        <StatTile label="Orders" value={numCompact(cur.os.total)} delta={pct(cur.os.total, pv.os.total)} />
        <StatTile label="Delivered revenue" value={inr(cur.os.deliveredRevenue)} delta={pct(cur.os.deliveredRevenue, pv.os.deliveredRevenue)} />
        <StatTile label="Meta ROAS" value={blendedRoas.toFixed(2) + "×"} hint="attributed" />
        <StatTile label="Delivered-only ROAS" value={netRoas.toFixed(2) + "×"} hint="delivered rev ÷ spend" />
        <StatTile label="RTO rate" value={pctStr(cur.os.rtoRate * 100)} delta={pct(cur.os.rtoRate * 100, pv.os.rtoRate * 100)} deltaGoodWhen="down" />
        <StatTile label="Net contribution" value={inr(cur.netContribution)} delta={safeDelta(cur.netContribution, pv.netContribution, "up", inrCompact)} hint="after all costs" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-3 mb-6">
        <Card className="xl:col-span-2">
          <Section title="Product contribution" hint="delivered revenue − COGS − shipping − gateway − reverse logistics">
            <table className="w-full">
              <thead>
                <tr>
                  <Th>Product</Th>
                  <Th right>Orders</Th>
                  <Th right>RTO</Th>
                  <Th right>Delivered rev</Th>
                  <Th right>Costs</Th>
                  <Th right>Contribution</Th>
                  <Th right>Margin</Th>
                </tr>
              </thead>
              <tbody>
                {profit.map((p) => {
                  const costs = p.productCost + p.shipping + p.gateway + p.reverseShip;
                  return (
                    <tr key={p.productId}>
                      <Td className="max-w-[220px] truncate">{p.title}<div className="text-[11px] text-muted">{p.category} · {inr(p.price)}</div></Td>
                      <Td right>{p.orders}</Td>
                      <Td right className={p.rto / Math.max(p.orders, 1) > 0.25 ? "text-serious" : ""}>{p.rto}</Td>
                      <Td right>{inr(p.deliveredRevenue)}</Td>
                      <Td right className="text-muted">{inr(costs)}</Td>
                      <Td right className={p.contribution >= 0 ? "" : "text-crit"}>{inr(p.contribution)}</Td>
                      <Td right className={p.marginPct >= 0.15 ? "text-good" : p.marginPct >= 0 ? "" : "text-crit"}>{pctStr(p.marginPct * 100, 1)}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Section>
        </Card>

        <div className="flex flex-col gap-3">
          <Card>
            <Section title="Order settlement" hint="window">
              <SettleRow label="Delivered" value={cur.os.delivered} total={cur.os.total} color="bg-good" />
              <SettleRow label="RTO" value={cur.os.rto} total={cur.os.total} color="bg-crit" />
              <SettleRow label="Returned" value={cur.os.returned} total={cur.os.total} color="bg-serious" />
              <SettleRow label="Cancelled" value={cur.os.cancelled} total={cur.os.total} color="bg-warn" />
              <SettleRow label="In transit (shipped/confirmed)" value={cur.os.shipped + cur.os.confirmed} total={cur.os.total} color="bg-s1" />
              <div className="text-xs text-muted mt-3">
                COD share {pctStr(cur.codShare * 100, 0)} · gateway fee modelled at 2.2% on prepaid-equivalent revenue · reverse shipping ₹90 per RTO/return
              </div>
            </Section>
          </Card>

          <Card>
            <Section title="Geography: RTO hotspots" hint="min 30 orders">
              <table className="w-full">
                <thead>
                  <tr><Th>City</Th><Th right>Orders</Th><Th right>RTO%</Th></tr>
                </thead>
                <tbody>
                  {cities.slice(0, 7).map((c) => (
                    <tr key={c.city}>
                      <Td>{c.city}</Td>
                      <Td right>{c.orders}</Td>
                      <Td right className={c.rtoRate > 0.3 ? "text-crit" : c.rtoRate > 0.22 ? "text-serious" : ""}>{pctStr(c.rtoRate * 100, 1)}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>
          </Card>
        </div>
      </div>
    </>
  );
}

function SettleRow({ label, value, total, color }: { label: string; value: number; total: number; color: string }) {
  const p = total ? (value / total) * 100 : 0;
  return (
    <div className="mb-2.5">
      <div className="flex justify-between text-xs mb-1">
        <span className="text-ink2">{label}</span>
        <span className="tabular text-muted">{value} · {pctStr(p, 1)}</span>
      </div>
      <div className="h-1.5 rounded bg-surface2 overflow-hidden">
        <div className={"h-full rounded " + color} style={{ width: p + "%" }} />
      </div>
    </div>
  );
}
