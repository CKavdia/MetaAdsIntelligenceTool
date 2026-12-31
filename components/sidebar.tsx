"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard, Megaphone, Image as ImageIcon, Filter, Wallet, Sparkles, MessageSquareText, Users, RefreshCw,
} from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";

const NAV = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/campaigns", label: "Campaigns", icon: Megaphone },
  { href: "/creatives", label: "Creatives", icon: ImageIcon },
  { href: "/audiences", label: "Audiences", icon: Users },
  { href: "/funnel", label: "Funnel", icon: Filter },
  { href: "/profitability", label: "Profitability", icon: Wallet },
  { href: "/recommendations", label: "Recommendations", icon: Sparkles },
  { href: "/analyst", label: "AI Analyst", icon: MessageSquareText },
];

export function Sidebar({ source, warning }: { source?: string; warning?: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);
  const live = source === "live" || source === "live-partial";
  return (
    <aside className="w-60 shrink-0 border-r border-line px-4 py-6 flex flex-col gap-1 sticky top-0 h-screen">
      <div className="px-3 mb-3">
        <div className="text-[15px] font-semibold tracking-tight">Urban Naari</div>
        <div className="text-xs text-muted">Growth Intelligence</div>
        <span
          className={
            "mt-2 inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium " +
            (live ? "border-live text-liveink" : "border-line text-muted")
          }
        >
          <span className={"h-1.5 w-1.5 rounded-full " + (live ? "bg-live" : "bg-muted")} />
          {live ? "Live · Meta + Shopify" : "Demo data"}
        </span>
      </div>
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            className={
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors " +
              (active
                ? "bg-surface2 text-ink font-medium"
                : "text-ink2 hover:bg-surface2/60 hover:text-ink")
            }
          >
            <Icon size={17} strokeWidth={active ? 2.2 : 1.8} />
            {label}
          </Link>
        );
      })}
      <div className="mt-auto px-3 text-[11px] leading-relaxed text-muted">
        <div className="mb-2">
          <ThemeToggle />
        </div>
        {live && (
          <button
            type="button"
            onClick={async () => {
              if (refreshing) return;
              setRefreshing(true);
              try {
                await fetch("/api/refresh", { method: "POST" });
                router.refresh();
              } finally {
                setRefreshing(false);
              }
            }}
            disabled={refreshing}
            className="mb-2 flex w-full items-center justify-center gap-2 rounded-lg border border-line px-3 py-1.5 text-[11px] text-ink2 hover:bg-surface2/60 hover:text-ink transition-colors disabled:opacity-50"
          >
            <RefreshCw size={12} className={refreshing ? "animate-spin" : ""} />
            {refreshing ? "Refreshing…" : "Refresh data"}
          </button>
        )}
        {warning
          ? <span className="text-warntext">{warning}</span>
          : live
            ? <>Live connectors active<br />Phase 1 — read-only</>
            : <>Demo prototype · deterministic engine<br />Phase 0 — no live APIs connected</>}
      </div>
    </aside>
  );
}
