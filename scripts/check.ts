// One-off sanity check of the demo dataset and findings. Run: npx tsx scripts/check.ts
import { runRules } from "@/lib/analytics/rules";
import { campaignRows, lastWindow } from "@/lib/analytics/aggregate";
import { dataEndDate, makeDemoDataset } from "@/lib/data";

const w = lastWindow(dataEndDate(), 30);
console.log("== campaigns (30d) ==");
for (const c of campaignRows(w)) {
  console.log(`${c.name} | spend ${c.metrics.spend} | purchases ${c.metrics.purchases} | roas ${c.roas.toFixed(2)} | freq ${c.frequency.toFixed(1)}`);
}

const recent = { from: new Date(new Date(w.to + "T00:00:00Z").getTime() - 5 * 86400000).toISOString().slice(0, 10), to: w.to };
console.log("\n== last 6 days ==");
for (const c of campaignRows(recent)) {
  console.log(`${c.name} | spend ${c.metrics.spend} | purchases ${c.metrics.purchases} | roas ${c.roas.toFixed(2)}`);
}

console.log("\n== findings ==");
for (const f of runRules(w)) {
  console.log(`[${f.severity}] (${f.module}) ${f.title}`);
}
console.log("\nWindows from/to:", w.from, w.to);
console.log("Campaign count:", makeDemoDataset().campaigns.length);
