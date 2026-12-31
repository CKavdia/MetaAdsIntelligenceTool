import type { ReactNode } from "react";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import { Sparkline } from "@/components/charts";
import { RangePresets } from "@/components/range-picker";
import type { Delta } from "@/lib/format";

export { RangePresets };
export type { Delta };

export function PageHeader({ title, subtitle, note, right }: { title: string; subtitle?: string; note?: string; right?: ReactNode }) {
  return (
    <div className="flex items-end justify-between mb-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-muted mt-1">{subtitle}</p>}
        {note && <p className="text-xs text-muted mt-0.5">{note}</p>}
      </div>
      {right}
    </div>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={"card p-5 " + className}>{children}</div>;
}

export function Section({ title, hint, children, className = "" }: { title: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <section className={className}>
      <div className="flex items-baseline justify-between mb-3">
        <h2 className="text-sm font-semibold text-ink2">{title}</h2>
        {hint && <span className="text-xs text-muted">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

// Stat tile: label · badge · value · delta (color = direction × goodness) · sparkline.
// Delta accepts a legacy number (percent) or a Delta object from safeDelta() —
// abs deltas render as "Δ −₹24.9K vs prior", na renders muted "n/a".
export function StatTile({ label, value, delta, deltaGoodWhen = "up", spark, hint, badge }: {
  label: string;
  value: string;
  delta?: Delta | number;
  deltaGoodWhen?: "up" | "down";
  spark?: number[];            // sparkline values
  hint?: string;
  badge?: string;              // data-source chip, e.g. "Meta" / "Shopify"
}) {
  const d: Delta | undefined = typeof delta === "number" ? { kind: "pct", value: delta } : delta;
  return (
    <div className="card p-4 flex flex-col gap-1">
      <span className="text-xs text-muted">
        {label}
        {badge && (
          <span className="ml-1.5 rounded border border-line px-1 py-px text-[9px] uppercase tracking-wider text-muted">
            {badge}
          </span>
        )}
      </span>
      <div className="flex items-end justify-between gap-2">
        <span className="text-2xl font-semibold tracking-tight">{value}</span>
        {spark && spark.length > 1 && <Sparkline data={spark} />}
      </div>
      <div className="flex items-center gap-1.5 text-xs">
        {d && d.kind === "pct" && (() => {
          const up = d.value > 0.5;
          const down = d.value < -0.5;
          const good = deltaGoodWhen === "up" ? up : down;
          const bad = deltaGoodWhen === "up" ? down : up;
          const color = good ? "text-good" : bad ? "text-crit" : "text-muted";
          return (
            <span className={"inline-flex items-center gap-1 tabular " + color}>
              {up ? <TrendingUp size={12} /> : down ? <TrendingDown size={12} /> : <Minus size={12} />}
              {(d.value > 0 ? "+" : "") + d.value.toFixed(1)}%
            </span>
          );
        })()}
        {d && d.kind === "abs" && (
          <span className={"inline-flex items-center gap-1 tabular " + (d.good ? "text-good" : "text-crit")}>
            {d.good ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
            {d.text}
          </span>
        )}
        {d && d.kind === "na" && <span className="text-muted">{d.text}</span>}
        {hint && <span className="text-muted">{hint}</span>}
      </div>
    </div>
  );
}

const SEV: Record<string, { bg: string; fg: string; label: string }> = {
  critical: { bg: "bg-crit/15", fg: "text-crit", label: "Critical" },
  high: { bg: "bg-serious/15", fg: "text-serious", label: "High" },
  medium: { bg: "bg-warn/10", fg: "text-warn", label: "Medium" },
  low: { bg: "bg-s1/10", fg: "text-s1", label: "Opportunity" },
};

export function SeverityBadge({ sev }: { sev: string }) {
  const s = SEV[sev] ?? SEV.low;
  return (
    <span className={"inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium " + s.bg + " " + s.fg}>
      <span className={"inline-block w-1.5 h-1.5 rounded-full " + (sev === "critical" ? "bg-crit" : sev === "high" ? "bg-serious" : sev === "medium" ? "bg-warn" : "bg-s1")} />
      {s.label}
    </span>
  );
}

export function DeltaText({ value, good = "up", suffix = "%" }: { value: number; good?: "up" | "down"; suffix?: string }) {
  const goodUp = good === "up";
  const color = (value >= 0) === goodUp ? "text-good" : "text-crit";
  return <span className={"tabular " + color}>{(value > 0 ? "+" : "") + value.toFixed(1) + suffix}</span>;
}

export function Th({ children, right = false }: { children: ReactNode; right?: boolean }) {
  return <th className={"pb-2 pt-1 text-[11px] font-medium text-muted uppercase tracking-wide " + (right ? "text-right" : "text-left")}>{children}</th>;
}
export function Td({ children, right = false, className = "" }: { children: ReactNode; right?: boolean; className?: string }) {
  return <td className={"py-2.5 text-sm border-t border-line " + (right ? "text-right tabular" : "") + " " + className}>{children}</td>;
}
