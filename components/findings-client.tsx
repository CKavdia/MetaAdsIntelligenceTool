"use client";

import { useEffect, useState } from "react";
import { Check, X, ChevronDown, ShieldCheck, HelpCircle } from "lucide-react";
import type { Finding } from "@/lib/types";
import { SeverityBadge } from "@/components/ui";

const LS_KEY = "un-findings-status";

// Client workflow: approve / dismiss findings. Status persists per viewer (localStorage in Phase 0;
// Postgres via the approval workflow in Phase 1).
export function FindingsClient({ findings }: { findings: Finding[] }) {
  const [status, setStatus] = useState<Record<string, "open" | "approved" | "rejected">>({});
  const [filter, setFilter] = useState<"all" | "open" | "approved" | "rejected">("all");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) setStatus(JSON.parse(raw));
    } catch { /* private mode / cleared storage — render without it */ }
    setLoaded(true);
  }, []);

  function persist(next: Record<string, "open" | "approved" | "rejected">) {
    setStatus(next);
    try { localStorage.setItem(LS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  }

  const filtered = findings.filter((f) => {
    const s: Finding["status"] = status[f.id] ?? "open";
    return filter === "all" ? true : s === filter;
  });

  return (
    <div>
      <div className="flex gap-1.5 mb-4 text-xs">
        {(["all", "open", "approved", "rejected"] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={"px-3 py-1.5 rounded-lg border transition-colors capitalize " +
              (filter === f ? "border-s1/60 bg-s1/10 text-ink" : "border-line text-ink2 hover:bg-surface2/60")}
          >
            {f} ({f === "all" ? findings.length : findings.filter((x) => (status[x.id] ?? "open") === f).length})
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-3">
        {filtered.length === 0 && (
          <div className="card p-8 text-center text-sm text-muted">
            {loaded ? "Nothing here." : "Loading saved decisions…"}
          </div>
        )}
        {filtered.map((f) => {
          const s: Finding["status"] = status[f.id] ?? "open";
          const expanded = open[f.id] ?? (s === "open" && f.severity === "critical");
          return (
            <div key={f.id} className={"card p-4 " + (s === "rejected" ? "opacity-60" : "")}>
              <button className="w-full text-left" onClick={() => setOpen((o) => ({ ...o, [f.id]: !expanded }))}>
                <div className="flex items-start gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1.5">
                      <SeverityBadge sev={f.severity} />
                      <span className="text-[11px] text-muted capitalize">{f.module}</span>
                      {f.verified ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-good"><ShieldCheck size={11} /> verified from data</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] text-warn"><HelpCircle size={11} /> hypothesis</span>
                      )}
                      {s !== "open" && (
                        <span className="text-[11px] text-muted capitalize">· {s}</span>
                      )}
                    </div>
                    <div className="text-sm font-medium leading-snug">{f.title}</div>
                    <div className={"text-xs text-ink2 mt-1 " + (expanded ? "" : "line-clamp-1")}>{f.observation}</div>
                  </div>
                  <ChevronDown size={16} className={"text-muted mt-1 shrink-0 transition-transform " + (expanded ? "rotate-180" : "")} />
                </div>
              </button>

              {expanded && (
                <div className="mt-3 pt-3 border-t border-line flex flex-col gap-3">
                  <Block label="Evidence" items={f.evidence} />
                  <Row label="Diagnosis" text={f.diagnosis} />
                  <Row label="Recommendation" text={f.recommendation} strong />
                  <Row label="Expected impact" text={f.expectedImpact} />
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <span className="text-[11px] text-muted">
                      Confidence: <span className="text-ink2 capitalize">{f.confidence}</span>
                      {f.entity && <> · Entity: <span className="text-ink2">{f.entity}</span></>}
                    </span>
                    {s === "open" ? (
                      <div className="flex gap-2">
                        <button
                          onClick={() => persist({ ...status, [f.id]: "approved" })}
                          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium bg-good/15 text-good border border-good/30 hover:bg-good/25"
                        >
                          <Check size={13} /> Approve
                        </button>
                        <button
                          onClick={() => persist({ ...status, [f.id]: "rejected" })}
                          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium bg-surface2 text-ink2 border border-line hover:bg-surface2/70"
                        >
                          <X size={13} /> Dismiss
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => { const next = { ...status }; delete next[f.id]; persist(next); }}
                        className="text-xs text-muted hover:text-ink2 underline"
                      >
                        Reopen
                      </button>
                    )}
                  </div>
                  {s === "approved" && (
                    <div className="rounded-lg border border-good/25 bg-good/8 px-3 py-2 text-xs text-ink2">
                      Queued for execution. Phase 0 stores decisions locally; Phase 1 executes approved changes through the Meta Marketing API with an audit trail.
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Block({ label, items }: { label: string; items: string[] }) {
  return (
    <div>
      <div className="text-[11px] font-medium text-muted uppercase tracking-wide mb-1.5">{label}</div>
      <ul className="flex flex-col gap-1">
        {items.map((e, i) => (
          <li key={i} className="text-xs text-ink2 tabular flex gap-2">
            <span className="text-muted shrink-0">·</span>{e}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Row({ label, text, strong = false }: { label: string; text: string; strong?: boolean }) {
  return (
    <div>
      <div className="text-[11px] font-medium text-muted uppercase tracking-wide mb-1">{label}</div>
      <div className={"text-xs leading-relaxed " + (strong ? "text-ink" : "text-ink2")}>{text}</div>
    </div>
  );
}
