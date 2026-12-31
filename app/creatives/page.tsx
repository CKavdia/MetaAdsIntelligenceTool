import { PageHeader, Card, Section, Th, Td, RangePresets } from "@/components/ui";
import { getRange } from "@/lib/range";
import { adRows, metricsFor, rate } from "@/lib/analytics/aggregate";
import { dataset } from "@/lib/data";
import { inr, numCompact, x2, pctStr } from "@/lib/format";

const FORMAT_HUE: Record<string, string> = {
  static: "#3987e5",
  video: "#199e70",
  ugc: "#d55181",
  carousel: "#c98500",
};

export default async function Creatives({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  const { r } = await searchParams;
  const { w, key } = getRange(r);
  const ads = adRows(w);
  const acct = metricsFor(w);
  const acctCtr = rate(acct.clicks, acct.impressions);
  const acctCvr = rate(acct.purchases, acct.lpViews);

  const ds = dataset();
  // Group performance by creative dimension.
  function groupBy(keyFn: (adId: string) => string | boolean) {
    const acc = new Map<string, { spend: number; revenue: number; purchases: number; impressions: number; clicks: number; lpViews: number }>();
    for (const a of ads) {
      const k = String(keyFn(a.id));
      const g = acc.get(k) ?? { spend: 0, revenue: 0, purchases: 0, impressions: 0, clicks: 0, lpViews: 0 };
      g.spend += a.metrics.spend; g.revenue += a.metrics.revenue; g.purchases += a.metrics.purchases;
      g.impressions += a.metrics.impressions; g.clicks += a.metrics.clicks; g.lpViews += a.metrics.lpViews;
      acc.set(k, g);
    }
    return acc;
  }

  const byFormat = groupBy((id) => ds.adById.get(id)?.format ?? "static");
  const byHook = groupBy((id) => ds.adById.get(id)?.hook ?? "other");
  const byModel = groupBy((id) => (ds.adById.get(id)?.hasModel ? "Model-led" : "Product-first"));

  return (
    <>
      <PageHeader title="Creatives" subtitle="What is actually driving profitable orders" right={<RangePresets current={key} />} />

      {/* Dimension summaries */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 mb-6">
        <Card>
          <Section title="By format" hint="spend Â· ROAS Â· CTR">
            <div className="flex flex-col gap-3">
              {[...byFormat.entries()].sort((a, b) => b[1].spend - a[1].spend).map(([fmt, g]) => (
                <div key={fmt} className="flex items-center gap-3">
                  <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: FORMAT_HUE[fmt] ?? "#3987e5" }} />
                  <span className="text-sm capitalize flex-1">{fmt}</span>
                  <span className="text-xs text-muted tabular">{inr(g.spend)}</span>
                  <span className="text-sm tabular w-14 text-right">{x2(rate(g.revenue, g.spend))}</span>
                  <span className="text-xs text-muted tabular w-14 text-right">{pctStr(rate(g.clicks, g.impressions) * 100, 2)}</span>
                </div>
              ))}
            </div>
          </Section>
        </Card>
        <Card>
          <Section title="By hook pattern" hint="ROAS per hook">
            <div className="flex flex-col gap-3">
              {[...byHook.entries()].sort((a, b) => rate(b[1].revenue, b[1].spend) - rate(a[1].revenue, a[1].spend)).map(([hook, g]) => (
                <div key={hook} className="flex items-center justify-between gap-3">
                  <span className="text-sm capitalize">{hook.replace("-", " ")}</span>
                  <span className="text-xs text-muted tabular">{inr(g.spend)}</span>
                  <span className="text-sm tabular w-14 text-right">{x2(rate(g.revenue, g.spend))}</span>
                </div>
              ))}
            </div>
          </Section>
        </Card>
        <Card>
          <Section title="Model vs product-first" hint="conversion rate">
            <div className="flex flex-col gap-3">
              {[...byModel.entries()].map(([k, g]) => (
                <div key={k} className="flex items-center justify-between gap-3">
                  <span className="text-sm">{k}</span>
                  <span className="text-xs text-muted tabular">{inr(g.spend)}</span>
                  <span className="text-sm tabular w-20 text-right">{pctStr(rate(g.purchases, g.lpViews) * 100, 2)} CVR</span>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted mt-3">Model-led creatives carry a person; product-first shows the item only.</p>
          </Section>
        </Card>
      </div>

      {/* Ad table */}
      <Card>
        <Section title="All creatives" hint={`${ads.length} ads with spend Â· account CTR ${pctStr(acctCtr * 100, 2)}% Â· CVR ${pctStr(acctCvr * 100, 1)}%`}>
          <table className="w-full">
            <thead>
              <tr>
                <Th>Creative</Th>
                <Th>Product</Th>
                <Th right>Spend</Th>
                <Th right>CTR</Th>
                <Th right>CVR</Th>
                <Th right>Purchases</Th>
                <Th right>CPA</Th>
                <Th right>ROAS</Th>
              </tr>
            </thead>
            <tbody>
              {ads.map((a) => {
                const meta = ds.adById.get(a.id);
                const hue = FORMAT_HUE[meta?.format ?? "static"];
                const fatigue = a.ctr < acctCtr * 0.8;
                const postClick = a.ctr >= acctCtr * 1.3 && a.cvr < acctCvr * 0.7;
                return (
                  <tr key={a.id}>
                    <Td className="max-w-[280px]">
                      <div className="flex items-center gap-2.5">
                        <div
                          className="w-8 h-11 rounded shrink-0 flex items-end justify-center pb-0.5 text-[9px] font-bold text-black/60"
                          style={{ background: `linear-gradient(160deg, ${hue}55, ${hue}18)` }}
                        >
                          {meta?.format.slice(0, 3).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate">{a.name}</div>
                          <div className="text-[11px] text-muted">
                            {meta?.format} Â· {meta?.hook.replace("-", " ")}{fatigue && " Â· low CTR"}{postClick && " Â· post-click leak"}
                          </div>
                        </div>
                      </div>
                    </Td>
                    <Td className="text-xs text-muted max-w-[160px] truncate">{ds.productById.get(a.productId)?.title}</Td>
                    <Td right>{inr(a.metrics.spend)}</Td>
                    <Td right className={fatigue ? "text-serious" : ""}>{pctStr(a.ctr * 100, 2)}</Td>
                    <Td right className={postClick ? "text-serious" : ""}>{pctStr(a.cvr * 100, 1)}</Td>
                    <Td right>{numCompact(a.metrics.purchases)}</Td>
                    <Td right>{a.metrics.purchases ? inr(a.cpa) : "â€”"}</Td>
                    <Td right className={a.roas >= 2.5 ? "text-good" : a.roas >= 1.5 ? "text-warn" : "text-crit"}>{a.roas ? x2(a.roas) : "â€”"}</Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Section>
      </Card>
    </>
  );
}
