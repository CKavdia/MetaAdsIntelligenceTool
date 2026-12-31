import { PageHeader, Card, Section, Th, Td, RangePresets } from "@/components/ui";
import { getRange } from "@/lib/range";
import { getDemographics, placementLabel, DemoRow, PlacementRow } from "@/lib/live/demographics";
import { rate } from "@/lib/analytics/aggregate";
import { inr, numCompact, x2, pctStr, fmtDate } from "@/lib/format";

const AGE_ORDER = ["18-24", "25-34", "35-44", "45-54", "55-64", "65+", "Unknown"];
const GENDER_LABEL: Record<string, string> = { female: "Women", male: "Men", unknown: "Unknown" };

interface Agg {
  key: string;
  spend: number;
  impressions: number;
  clicks: number;
  purchases: number;
  revenue: number;
}

function aggregateDemo(rows: DemoRow[], dim: "age" | "gender"): Agg[] {
  const acc = new Map<string, Agg>();
  for (const r of rows) {
    const raw = dim === "age" ? r.age : r.gender;
    const k = dim === "age" ? raw : (GENDER_LABEL[raw] ?? raw);
    const g = acc.get(k) ?? { key: k, spend: 0, impressions: 0, clicks: 0, purchases: 0, revenue: 0 };
    g.spend += r.spend; g.impressions += r.impressions; g.clicks += r.clicks;
    g.purchases += r.purchases; g.revenue += r.revenue;
    acc.set(k, g);
  }
  return [...acc.values()];
}

function aggregatePlacement(rows: PlacementRow[]): Agg[] {
  const acc = new Map<string, Agg>();
  for (const r of rows) {
    const k = placementLabel(r.placement);
    const g = acc.get(k) ?? { key: k, spend: 0, impressions: 0, clicks: 0, purchases: 0, revenue: 0 };
    g.spend += r.spend; g.impressions += r.impressions; g.clicks += r.clicks;
    g.purchases += r.purchases; g.revenue += r.revenue;
    acc.set(k, g);
  }
  return [...acc.values()];
}

function sortAgg(list: Agg[], order?: string[]): Agg[] {
  return list
    .filter((a) => a.spend > 0 || a.impressions > 0)
    .sort((a, b) => (order ? order.indexOf(a.key) - order.indexOf(b.key) : b.spend - a.spend));
}

function BreakdownTable({ rows, label }: { rows: Agg[]; label: string }) {
  const totalSpend = rows.reduce((s, r) => s + r.spend, 0);
  return (
    <table className="w-full">
      <thead>
        <tr>
          <Th>{label}</Th>
          <Th right>Spend</Th>
          <Th right>Share</Th>
          <Th right>CTR</Th>
          <Th right>Purchases</Th>
          <Th right>CPA</Th>
          <Th right>ROAS</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((g) => {
          const roas = rate(g.revenue, g.spend);
          const cpa = g.purchases ? g.spend / g.purchases : 0;
          return (
            <tr key={g.key}>
              <Td className="capitalize">{g.key.replace("-", "–")}</Td>
              <Td right>{g.spend ? inr(g.spend) : "—"}</Td>
              <Td right className="text-muted">{pctStr(totalSpend ? (g.spend / totalSpend) * 100 : 0, 1)}</Td>
              <Td right>{pctStr(rate(g.clicks, g.impressions) * 100, 2)}</Td>
              <Td right>{numCompact(g.purchases)}</Td>
              <Td right>{g.purchases ? inr(cpa) : "—"}</Td>
              <Td right className={roas >= 2.5 ? "text-good" : roas >= 1.5 ? "text-warn" : roas > 0 ? "text-crit" : ""}>
                {g.spend ? x2(roas) : "—"}
              </Td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export default async function Audiences({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  const { r } = await searchParams;
  const { w, key, vs } = getRange(r);

  let demo: DemoRow[] = [];
  let placement: PlacementRow[] = [];
  let error = "";
  try {
    const entry = await getDemographics(w);
    demo = entry.demo;
    placement = entry.placement;
  } catch (e) {
    error = (e instanceof Error ? e.message : String(e)).replace(/<[^>]*>/g, "").slice(0, 200);
  }

  const ages = sortAgg(aggregateDemo(demo, "age"), AGE_ORDER);
  const genders = sortAgg(aggregateDemo(demo, "gender"), ["female", "male", "unknown"]);
  const placements = sortAgg(aggregatePlacement(placement));

  return (
    <>
      <PageHeader
        title="Audiences"
        subtitle={`${fmtDate(w.from)} – ${fmtDate(w.to)} · ${vs} · age, gender, placement from Meta breakdowns`}
        right={<RangePresets current={key} />}
      />

      {error && (
        <Card className="mb-6">
          <p className="text-sm text-warn">Demographics fetch failed: {error}</p>
        </Card>
      )}

      {!error && ages.length === 0 && (
        <Card className="mb-6">
          <p className="text-sm text-muted">No demographic delivery in this window.</p>
        </Card>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 mb-6">
        <Card>
          <Section title="Age group" hint="Meta-attributed">
            <BreakdownTable rows={ages} label="Age" />
          </Section>
        </Card>
        <Card>
          <Section title="Gender" hint="Meta-attributed">
            <BreakdownTable rows={genders} label="Gender" />
          </Section>
        </Card>
      </div>

      <Card>
        <Section title="Placement" hint="where ads delivered">
          <BreakdownTable rows={placements} label="Placement" />
        </Section>
      </Card>
    </>
  );
}
