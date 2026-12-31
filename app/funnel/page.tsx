import { PageHeader, Card, Section, Th, Td, RangePresets } from "@/components/ui";
import { FunnelRatesChart } from "@/components/charts";
import { getRange } from "@/lib/range";
import { funnelFor, rate } from "@/lib/analytics/aggregate";
import { numCompact, pctStr } from "@/lib/format";

const BENCHMARKS = [
  { stage: "Click → LP view", key: "lpvRate", benchmark: 0.82, base: "clicks", cause: "Slow page load, broken tag, or bot clicks" },
  { stage: "LP view → ATC", key: "atcRate", benchmark: 0.10, base: "lpViews", cause: "Price, presentation, or shipping-cost surprise" },
  { stage: "ATC → Checkout", key: "icRate", benchmark: 0.55, base: "atc", cause: "Cart friction, forced account creation" },
  { stage: "Checkout → Purchase", key: "purchaseRate", benchmark: 0.55, base: "ic", cause: "Payment options, trust, COD friction" },
] as const;

export default async function Funnel({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  const { r } = await searchParams;
  const { w, key } = getRange(r);
  const f = funnelFor(w);

  const chartData = BENCHMARKS.map((b) => ({
    stage: b.stage,
    actual: Number(((f[b.key] as number) * 100).toFixed(1)),
    benchmark: Number((b.benchmark * 100).toFixed(1)),
  }));

  const stages = [
    { label: "Impressions", value: f.impressions },
    { label: "Clicks", value: f.clicks },
    { label: "Landing page views", value: f.lpViews },
    { label: "Add to cart", value: f.atc },
    { label: "Checkout initiated", value: f.ic },
    { label: "Purchases (Meta)", value: f.purchases },
  ];

  return (
    <>
      <PageHeader title="Funnel" subtitle="Impressions → Clicks → LP views → ATC → Checkout → Purchase" right={<RangePresets current={key} />} />

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 mb-6">
        <Card>
          <Section title="Stage conversion vs benchmark" hint="actual in blue, benchmark in gray">
            <FunnelRatesChart data={chartData} />
          </Section>
        </Card>
        <Card>
          <Section title="Stage volumes" hint="window totals">
            <div className="flex flex-col gap-2.5">
              {stages.map((s, i) => (
                <div key={s.label} className="flex items-center gap-3">
                  <span className="w-5 text-right text-[11px] text-muted tabular">{i + 1}</span>
                  <span className="text-sm flex-1">{s.label}</span>
                  <span className="text-sm tabular font-medium">{numCompact(s.value)}</span>
                  {i > 0 && (
                    <span className="text-[11px] text-muted tabular w-20 text-right">
                      {pctStr(rate(stages[i].value, stages[i - 1].value) * 100, 1)} step rate
                    </span>
                  )}
                </div>
              ))}
            </div>
          </Section>
        </Card>
      </div>

      <Card>
        <Section title="Diagnosis matrix" hint="verified rates · causes are hypotheses until checked against session data">
          <table className="w-full">
            <thead>
              <tr>
                <Th>Stage</Th>
                <Th right>Actual</Th>
                <Th right>Benchmark</Th>
                <Th right>Gap</Th>
                <Th>Likely causes</Th>
              </tr>
            </thead>
            <tbody>
              {BENCHMARKS.map((b) => {
                const actual = f[b.key] as number;
                const gap = actual / b.benchmark;
                const flag = gap < 0.85;
                return (
                  <tr key={b.stage}>
                    <Td>{b.stage}</Td>
                    <Td right>{pctStr(actual * 100, 1)}</Td>
                    <Td right className="text-muted">{pctStr(b.benchmark * 100, 1)}</Td>
                    <Td right className={flag ? "text-serious" : "text-good"}>{pctStr(gap * 100, 0)}</Td>
                    <Td className="text-xs text-muted">{b.cause}</Td>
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
