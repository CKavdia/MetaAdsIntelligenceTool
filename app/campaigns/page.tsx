import { PageHeader, Card, Section, Th, Td, RangePresets } from "@/components/ui";
import { HBarChart, ShareBar } from "@/components/charts";
import { getRange } from "@/lib/range";
import { campaignRows, metricsFor, rate } from "@/lib/analytics/aggregate";
import { inr, numCompact, x2, pctStr } from "@/lib/format";

export default async function Campaigns({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  const { r } = await searchParams;
  const { w, key } = getRange(r);
  const rows = campaignRows(w);
  const acct = metricsFor(w);
  const roasData = [...rows].sort((a, b) => b.roas - a.roas).map((c) => ({ name: c.name, value: Number(c.roas.toFixed(2)) }));
  return (
    <>
      <PageHeader title="Campaigns" subtitle="Deterministic roll-ups from ad-level daily facts" right={<RangePresets current={key} />} />

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-3 mb-6">
        <Card className="xl:col-span-3">
          <Section title="ROAS by campaign" hint="target 2.50×">
            <HBarChart data={roasData} kind="roas" height={Math.max(200, roasData.length * 44)} />
          </Section>
        </Card>
        <Card className="xl:col-span-2">
          <Section title="Account totals" hint="window">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
              <Kv k="Spend" v={inr(acct.spend)} />
              <Kv k="Revenue" v={inr(acct.revenue)} />
              <Kv k="Blended ROAS" v={x2(rate(acct.revenue, acct.spend))} />
              <Kv k="CPA" v={inr(rate(acct.spend, acct.purchases))} />
              <Kv k="CPM" v={inr(rate(acct.spend * 1000, acct.impressions))} />
              <Kv k="CTR" v={pctStr(rate(acct.clicks, acct.impressions) * 100, 2)} />
              <Kv k="Impressions" v={numCompact(acct.impressions)} />
              <Kv k="Reach" v={numCompact(acct.reach)} />
            </dl>
          </Section>
        </Card>
      </div>

      <Card>
        <Section title="All campaigns">
          <table className="w-full">
            <thead>
              <tr>
                <Th>Campaign</Th>
                <Th right>Spend</Th>
                <Th right>Share</Th>
                <Th right>Revenue</Th>
                <Th right>ROAS</Th>
                <Th right>CPA</Th>
                <Th right>CTR</Th>
                <Th right>CVR (LPV→pur)</Th>
                <Th right>Freq</Th>
                <Th right>Purchases</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const share = (c.metrics.spend / (acct.spend || 1)) * 100;
                return (
                  <tr key={c.id}>
                    <Td className="max-w-[260px] truncate">{c.name}</Td>
                    <Td right>{inr(c.metrics.spend)}</Td>
                    <Td right><div className="flex items-center justify-end gap-2"><ShareBar pct={share} /><span className="text-xs text-muted tabular">{pctStr(share, 0)}</span></div></Td>
                    <Td right>{inr(c.metrics.revenue)}</Td>
                    <Td right className={c.roas >= 2.5 ? "text-good" : c.roas >= 1.5 ? "text-warn" : "text-crit"}>{x2(c.roas)}</Td>
                    <Td right>{c.metrics.purchases ? inr(c.cpa) : "—"}</Td>
                    <Td right>{pctStr(c.ctr * 100, 2)}</Td>
                    <Td right>{pctStr(c.cvr * 100, 1)}</Td>
                    <Td right>{c.frequency.toFixed(1)}</Td>
                    <Td right>{numCompact(c.metrics.purchases)}</Td>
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

function Kv({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{k}</dt>
      <dd className="text-[15px] font-medium tabular mt-0.5">{v}</dd>
    </div>
  );
}
