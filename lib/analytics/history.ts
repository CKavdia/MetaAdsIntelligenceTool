// Decision memory: past recommendations, decisions and measured outcomes.
// Empty until the approval workflow writes real history (Phase 1+ Postgres).
// No seeded entries — every decision shown here was actually taken.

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

export const DECISIONS: Decision[] = [];

// Patterns learned from real decisions and experiments. Populated by the
// memory layer; empty until validated history exists.
export const LEARNED: string[] = [];
