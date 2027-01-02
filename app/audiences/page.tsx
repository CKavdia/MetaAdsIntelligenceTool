import { PageHeader, Card, Section, Th, Td, RangePresets } from "@/components/ui";
import { getRange } from "@/lib/range";
import { getDemographics, placementLabel, DemoRow, PlacementRow } from "@/lib/live/demographics";
import {
  getAudienceTypes,
  aggregateByKind,
  KIND_LABEL,
  AudienceTypeRow,
  TypeAgg,
} from "@/lib/live/audienceTypes";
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

function roasClass(roas: number): string {
  return roas >= 2.5 ? "text-good" : roas >= 1.5 ? "text-warn" : roas > 0 ? "text-crit" : "";
}

function TypeTable({ rows, totalSpend }: { rows: TypeAgg[]; totalSpend: number }) {
  return (
    <table className="w-full">
      <thead>
        <tr>
          <Th>Audience type</Th>
          <Th right>Adsets</Th>
          <Th right>Spend</Th>
          <Th right>Share</Th>
          <Th right>Purchases</Th>
          <Th right>CPA</Th>
          <Th right>ROAS</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((g) => {
          const roas = rate(g.revenue, g.spend);
          return (
            <tr key={g.kind}>
              <Td>{KIND_LABEL[g.kind]}</Td>
              <Td right className="text-muted">
                {g.activeAdsets} live / {g.adsets}
              </Td>
              <Td right>{g.spend ? inr(g.spend) : "—"}</Td>
              <Td right className="text-muted">
                {pctStr(totalSpend ? (g.spend / totalSpend) * 100 : 0, 1)}
              </Td>
              <Td right>{numCompact(g.purchases)}</Td>
              <Td right>{g.purchases ? inr(g.spend / g.purchases) : "—"}</Td>
              <Td right className={roasClass(roas)}>
                {g.spend ? x2(roas) : "—"}
              </Td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function AdsetTypeTable({ rows }: { rows: AudienceTypeRow[] }) {
  return (
    <table className="w-full">
      <thead>
        <tr>
          <Th>Adset</Th>
          <Th>Type</Th>
          <Th>Status</Th>
          <Th right>Spend</Th>
          <Th right>Purchases</Th>
          <Th right>CPA</Th>
          <Th right>ROAS</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((a) => {
          const roas = rate(a.revenue, a.spend);
          return (
            <tr key={a.adsetId}>
              <Td>
                <div>{a.name}</div>
                <div className="text-xs text-muted">{a.detail}</div>
              </Td>
              <Td className="whitespace-nowrap">{KIND_LABEL[a.kind]}</Td>
              <Td className="text-xs text-muted">{a.status}</Td>
              <Td right>{a.spend ? inr(a.spend) : "—"}</Td>
              <Td right>{numCompact(a.purchases)}</Td>
              <Td right>{a.purchases ? inr(a.spend / a.purchases) : "—"}</Td>
              <Td right className={roasClass(roas)}>
                {a.spend ? x2(roas) : "—"}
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

  let typeRows: AudienceTypeRow[] = [];
  let typeError = "";
  try {
    typeRows = await getAudienceTypes(w);
  } catch (e) {
    typeError = (e instanceof Error ? e.message : String(e)).replace(/<[^>]*>/g, "").slice(0, 200);
  }
  const kinds = aggregateByKind(typeRows);
  const typeSpend = kinds.reduce((s, k) => s + k.spend, 0);

  return (
    <>
      <PageHeader
        title="Audiences"
        subtitle={`${fmtDate(w.from)} – ${fmtDate(w.to)} · ${vs} · demographics, placement and Advantage+ audience types`}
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

      <Card className="mb-6">
        <Section
          title="Audience type"
          hint="Advantage+ seeds — adset-level Meta attribution"
        >
          {typeError ? (
            <p className="text-sm text-warn">Audience-type fetch failed: {typeError}</p>
          ) : kinds.length === 0 ? (
            <p className="text-sm text-muted">No adsets found.</p>
          ) : (
            <>
              <p className="text-sm text-muted mb-3">
                Every adset runs Advantage+ audience — the type is the seed Meta starts from. Advantage+
                broadens beyond it, so a label is not a guarantee of who converted. Break-even ROAS ≈ 1.53×.
              </p>
              <div className="mb-6">
                <TypeTable rows={kinds} totalSpend={typeSpend} />
              </div>
              <p className="text-xs text-muted mb-2">Per adset</p>
              <AdsetTypeTable rows={typeRows} />
            </>
          )}
        </Section>
      </Card>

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
