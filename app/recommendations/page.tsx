import { PageHeader, Card, Section, RangePresets } from "@/components/ui";
import { FindingsClient } from "@/components/findings-client";
import { getRange } from "@/lib/range";
import { runRules } from "@/lib/analytics/rules";
import { DECISIONS, LEARNED } from "@/lib/analytics/history";
import { fmtDate } from "@/lib/format";

const VERDICT_COLOR: Record<string, string> = {
  positive: "text-good", neutral: "text-muted", negative: "text-crit", pending: "text-muted",
};

export default async function Recommendations({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  const { r } = await searchParams;
  const { w, key } = getRange(r);
  const findings = runRules(w);

  return (
    <>
      <PageHeader
        title="Recommendation Centre"
        subtitle="Deterministic detection → evidence-backed recommendations → approve or dismiss"
        right={<RangePresets current={key} />}
      />

      <FindingsClient findings={findings} />

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 mt-8">
        <Card>
          <Section title="Decision log" hint="actions taken and measured outcomes">
            <div className="flex flex-col gap-3">
              {DECISIONS.length === 0 ? (
                <p className="text-sm text-muted">No decisions recorded yet — approve or dismiss a recommendation and it will be logged here.</p>
              ) : DECISIONS.map((d, i) => (
                <div key={i} className="border-t border-line first:border-0 pt-3 first:pt-0">
                  <div className="flex justify-between gap-3 text-xs text-muted mb-1">
                    <span className="tabular">{fmtDate(d.date)}</span>
                    <span className="capitalize">{d.source}</span>
                  </div>
                  <div className="text-sm">{d.action}</div>
                  <div className="text-xs text-muted mt-0.5">{d.entity}</div>
                  {d.reason && <div className="text-xs text-ink2 mt-1">Reason: {d.reason}</div>}
                  {d.outcome && (
                    <div className="text-xs mt-1.5 tabular">
                      {d.outcome.metric}: {d.outcome.before} → <span className={VERDICT_COLOR[d.outcome.verdict]}>{d.outcome.after}</span>
                      {" "}({d.outcome.verdict}, {d.outcome.windowDays}d)
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Section>
        </Card>

        <Card>
          <Section title="What the system has learned" hint="from past decisions and experiments">
            <ul className="flex flex-col gap-2.5">
              {LEARNED.length === 0 && (
                <li className="text-sm text-muted">Nothing learned yet — patterns appear once past decisions have measured outcomes.</li>
              )}
              {LEARNED.map((l, i) => (
                <li key={i} className="text-sm text-ink2 leading-relaxed flex gap-2">
                  <span className="text-muted">·</span>{l}
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-muted mt-4 leading-relaxed">
              Learned patterns stay correlational until validated by controlled experiments — the engine proposes holdout or
              geo-split tests where before/after comparisons alone would be misleading.
            </p>
          </Section>
        </Card>
      </div>
    </>
  );
}
