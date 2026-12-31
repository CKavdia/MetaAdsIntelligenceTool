import { Window, lastWindow, priorWindow, DAY_MS } from "@/lib/analytics/aggregate";
import { dataEndDate } from "@/lib/data";

// Shared range param handling. ?r= accepts Meta-style preset keys; the clock
// anchor is dataEndDate() (latest day with data), not wall-clock today, since
// ad-platform data always lags the current date by some hours.
//
// Keys: today | yesterday | today_yd | 7 | 14 | 28 | 30 | this_week |
//       last_week | this_month | last_month | 90
export const RANGE_OPTIONS: { key: string; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "today_yd", label: "Today and yesterday" },
  { key: "7", label: "Last 7 days" },
  { key: "14", label: "Last 14 days" },
  { key: "28", label: "Last 28 days" },
  { key: "30", label: "Last 30 days" },
  { key: "this_week", label: "This week" },
  { key: "last_week", label: "Last week" },
  { key: "this_month", label: "This month" },
  { key: "last_month", label: "Last month" },
  { key: "90", label: "Last 90 days" },
];

export function rangeLabel(key: string): string {
  return RANGE_OPTIONS.find((o) => o.key === key)?.label ?? "Last 30 days";
}

function addDays(iso: string, n: number): string {
  return new Date(Date.parse(iso + "T00:00:00Z") + n * DAY_MS).toISOString().slice(0, 10);
}
function startOfWeek(iso: string): string {
  // Monday-based week, matching Meta Ads Manager.
  const dow = (new Date(iso + "T00:00:00Z").getUTCDay() + 6) % 7;
  return addDays(iso, -dow);
}
function startOfMonth(iso: string): string {
  return iso.slice(0, 8) + "01";
}
function win(from: string, to: string): Window {
  return { from, to };
}
function len(w: Window): number {
  return Math.round((Date.parse(w.to + "T00:00:00Z") - Date.parse(w.from + "T00:00:00Z")) / DAY_MS) + 1;
}

export function getRange(r?: string): {
  w: Window; prev: Window; days: number; key: string; label: string; vs: string;
} {
  const key = RANGE_OPTIONS.some((o) => o.key === r) ? (r as string) : "30";
  const label = rangeLabel(key);
  const today = dataEndDate();
  const yd = addDays(today, -1);

  let w: Window;
  let prev: Window;
  let vs: string;

  switch (key) {
    case "today":
      w = win(today, today);
      prev = win(yd, yd);
      vs = "vs yesterday";
      break;
    case "yesterday":
      w = win(yd, yd);
      prev = win(addDays(today, -2), addDays(today, -2));
      vs = "vs day before";
      break;
    case "today_yd":
      w = win(yd, today);
      prev = win(addDays(today, -3), addDays(today, -2));
      vs = "vs prior 2 days";
      break;
    case "this_week": {
      const mon = startOfWeek(today);
      w = win(mon, today);
      prev = win(addDays(mon, -7), addDays(mon, -1));
      vs = "vs last week";
      break;
    }
    case "last_week": {
      const mon = startOfWeek(today);
      w = win(addDays(mon, -7), addDays(mon, -1));
      prev = win(addDays(mon, -14), addDays(mon, -8));
      vs = "vs week before";
      break;
    }
    case "this_month": {
      const m1 = startOfMonth(today);
      w = win(m1, today);
      prev = win(startOfMonth(addDays(m1, -1)), addDays(m1, -1));
      vs = "vs last month";
      break;
    }
    case "last_month": {
      const m1 = startOfMonth(today);
      const pm1 = startOfMonth(addDays(m1, -1));
      w = win(pm1, addDays(m1, -1));
      prev = win(startOfMonth(addDays(pm1, -1)), addDays(pm1, -1));
      vs = "vs month before";
      break;
    }
    default: {
      // 7 | 14 | 28 | 30 | 90 — rolling N-day windows ending at the data anchor.
      const days = Number(key);
      w = lastWindow(today, days);
      prev = priorWindow(today, days);
      vs = `vs prior ${days} days`;
    }
  }

  return { w, prev, days: len(w), key, label, vs };
}
