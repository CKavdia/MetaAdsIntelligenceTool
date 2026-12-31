// Shared formatters — client-safe (no server imports).
export const n0 = (x: number) => x.toLocaleString("en-IN", { maximumFractionDigits: 0 });
// Paise shown only when present — whole-rupee values stay clean, ad-platform
// spend (₹1,112.59) reconciles exactly with Ads Manager.
export const inr = (x: number) =>
  "₹" + x.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const inrCompact = (x: number) => {
  if (Math.abs(x) >= 1e7) return "₹" + (x / 1e7).toFixed(2) + "Cr";
  if (Math.abs(x) >= 1e5) return "₹" + (x / 1e5).toFixed(2) + "L";
  if (Math.abs(x) >= 1e3) return "₹" + (x / 1e3).toFixed(1) + "K";
  return "₹" + n0(Math.round(x));
};
export const pctStr = (x: number, digits = 1) => x.toFixed(digits) + "%";
export const numCompact = (x: number) => {
  if (Math.abs(x) >= 1e7) return (x / 1e7).toFixed(2) + "Cr";
  if (Math.abs(x) >= 1e5) return (x / 1e5).toFixed(2) + "L";
  if (Math.abs(x) >= 1e3) return (x / 1e3).toFixed(1) + "K";
  return n0(x);
};
export const x2 = (x: number) => x.toFixed(2) + "×";
export const fmtDate = (iso: string) =>
  new Date(iso + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
export const fmtTimeIST = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

// Prior-period delta that cannot lie. pct() divides by the prior base — with a
// negative base (net contribution loss worsening) the sign flips and a tripled
// loss renders as a green improvement. Rules:
//   prior/current ≤ 0   → absolute delta, colored by direction (never a %)
//   prior < 25% current → "n/a · small base" (ramp artefacts, e.g. +1075% off 4 orders)
//   otherwise           → percent delta
export type Delta =
  | { kind: "pct"; value: number }
  | { kind: "abs"; text: string; good: boolean }
  | { kind: "na"; text: string };

export function safeDelta(cur: number, prev: number, goodWhen: "up" | "down", fmt: (x: number) => string): Delta {
  if (prev <= 0 || cur <= 0) {
    const diff = cur - prev;
    return { kind: "abs", text: `Δ ${fmt(diff)} vs prior`, good: (diff > 0) === (goodWhen === "up") };
  }
  if (prev < 0.25 * cur) return { kind: "na", text: "n/a · small base" };
  return { kind: "pct", value: ((cur - prev) / prev) * 100 };
}
