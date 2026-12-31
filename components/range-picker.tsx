"use client";

// Meta-Ads-Manager-style date-range picker: dropdown with a "Recently used"
// section (per-viewer, localStorage) above the full preset list. Selection
// navigates via ?r=<key>; every page reads the same getRange() param.
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { CalendarDays } from "lucide-react";
import { RANGE_OPTIONS, rangeLabel } from "@/lib/range";

const RECENTS_KEY = "un-range-recents";
const MAX_RECENTS = 3;

function loadRecents(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENTS_KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? (raw as string[]).filter((k) => RANGE_OPTIONS.some((o) => o.key === k)) : [];
  } catch {
    return [];
  }
}

function saveRecent(key: string): string[] {
  const next = [key, ...loadRecents().filter((k) => k !== key)].slice(0, MAX_RECENTS);
  try {
    localStorage.setItem(RECENTS_KEY, JSON.stringify(next));
  } catch {
    // per-viewer convenience only — ignore storage failures
  }
  return next;
}

export function RangePresets({ current }: { current: string; base?: string }) {
  const [open, setOpen] = useState(false);
  const [recents, setRecents] = useState<string[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    setRecents(loadRecents());
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function pick(key: string) {
    setRecents(saveRecent(key));
    setOpen(false);
    router.push(`${pathname}?r=${key}`);
  }

  const recentOpts = recents
    .filter((k) => k !== current)
    .map((k) => ({ key: k, label: rangeLabel(k) }));

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink2 hover:bg-surface2/60 transition-colors"
      >
        <CalendarDays size={13} className="text-muted" />
        {rangeLabel(current)}
        <svg width="10" height="10" viewBox="0 0 10 10" className={"text-muted transition-transform " + (open ? "rotate-180" : "")}>
          <path d="M2 3.5 L5 6.5 L8 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute right-0 z-50 mt-1.5 w-52 rounded-xl border border-line bg-surface shadow-lg p-1.5 text-sm"
        >
          {recentOpts.length > 0 && (
            <>
              <div className="px-2.5 pt-1.5 pb-1 text-[11px] font-semibold text-muted">Recently used</div>
              {recentOpts.map((o) => (
                <button
                  key={o.key}
                  type="button"
                  role="option"
                  aria-selected={false}
                  onClick={() => pick(o.key)}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-ink2 hover:bg-surface2/60"
                >
                  <Radio checked={false} />
                  {o.label}
                </button>
              ))}
              <div className="my-1.5 border-t border-line" />
            </>
          )}
          {RANGE_OPTIONS.map((o) => (
            <button
              key={o.key}
              type="button"
              role="option"
              aria-selected={o.key === current}
              onClick={() => pick(o.key)}
              className={"flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left hover:bg-surface2/60 " + (o.key === current ? "text-ink font-medium" : "text-ink2")}
            >
              <Radio checked={o.key === current} />
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Radio({ checked }: { checked: boolean }) {
  return (
    <span
      className={
        "inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border " +
        (checked ? "border-s1" : "border-line")
      }
    >
      {checked && <span className="h-1.5 w-1.5 rounded-full bg-s1" />}
    </span>
  );
}
