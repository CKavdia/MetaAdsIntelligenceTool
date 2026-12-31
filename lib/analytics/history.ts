// Seeded memory system: past recommendations, decisions and measured outcomes.
// In Phase 1+ this lives in Postgres and is written by the approval workflow.

export interface Decision {
  date: string;
  action: string;
  entity: string;
  source: "recommendation" | "manual";
  reason?: string;
  outcome: {
    metric: string;
    before: string;
    after: string;
    windowDays: number;
    verdict: "positive" | "neutral" | "negative" | "pending";
  } | null;
}

export const DECISIONS: Decision[] = [
  {
    date: "2026-12-18",
    action: "Budget +20% (₹2,000/day → ₹2,400/day)",
    entity: "Retargeting – 30d Engagers",
    source: "recommendation",
    outcome: { metric: "ROAS", before: "5.9×", after: "5.6×", windowDays: 10, verdict: "positive" },
  },
  {
    date: "2026-12-15",
    action: "Paused ad 'Static – Price Offer – Sage'",
    entity: "Prospecting – Sarees – Broad",
    source: "recommendation",
    reason: "CPA ₹2,900 vs account ₹1,450",
    outcome: { metric: "Campaign CPA", before: "₹1,830", after: "₹1,520", windowDays: 12, verdict: "positive" },
  },
  {
    date: "2026-12-10",
    action: "Launched 3 UGC variants (hook: testimonial)",
    entity: "Creatives — product-first → model-led test",
    source: "manual",
    outcome: { metric: "CTR", before: "1.42%", after: "1.71%", windowDays: 14, verdict: "positive" },
  },
  {
    date: "2026-12-05",
    action: "Rejected: consolidate Kaftans + Co-ords campaigns",
    entity: "Account structure",
    source: "recommendation",
    reason: "Different creative testing agendas — keep separate through January",
    outcome: null,
  },
  {
    date: "2026-11-28",
    action: "Switched Jaipur + Lucknow to prepaid-only checkout",
    entity: "Geography — RTO policy",
    source: "recommendation",
    outcome: { metric: "RTO rate", before: "31%", after: "19%", windowDays: 21, verdict: "positive" },
  },
  {
    date: "2026-11-20",
    action: "Raised Kaftans daily budget ₹1,800 → ₹3,000",
    entity: "Prospecting – Kaftans – Broad",
    source: "manual",
    outcome: { metric: "ROAS", before: "2.1×", after: "1.3×", windowDays: 14, verdict: "negative" },
  },
];

// Patterns the memory layer has learned (for the prototype: static summary).
export const LEARNED: string[] = [
  "UGC + testimonial hooks beat studio statics on CTR by ~25% in this account (3 tests).",
  "Budget increases above 30% per step have twice pushed campaigns out of learning and up CPA (Nov: Kaftans).",
  "Prepaid-only PIN rules cut RTO by ~12 points in Jaipur/Lucknow without order-volume loss.",
  "Lehenga ASROAS: 3.8× avg but only ~1.9× after returns — treat Meta ROAS on high-return categories with suspicion.",
];
