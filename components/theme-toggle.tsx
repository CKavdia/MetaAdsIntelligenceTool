"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

// Theme lives on <html data-theme> ("dark" default, "light" toggle) so CSS
// token overrides do all the work. Charts + UI re-read tokens via the
// MutationObserver in charts.tsx / plain CSS cascade.
export function ThemeToggle() {
  const [light, setLight] = useState(false);
  useEffect(() => {
    setLight(document.documentElement.dataset.theme === "light");
  }, []);
  return (
    <button
      type="button"
      aria-label={light ? "Switch to night mode" : "Switch to day mode"}
      title={light ? "Night mode" : "Day mode"}
      onClick={() => {
        const next = light ? "dark" : "light";
        if (next === "dark") delete document.documentElement.dataset.theme;
        else document.documentElement.dataset.theme = "light";
        try { localStorage.setItem("theme", next); } catch {}
        try { localStorage.setItem("theme", next); } catch {}
        setLight(!light);
      }}
      className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm text-ink2 hover:bg-surface2/60 hover:text-ink transition-colors"
    >
      {light ? <Moon size={15} /> : <Sun size={15} />}
      {light ? "Night" : "Day"}
    </button>
  );
}
