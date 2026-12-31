# Urban Naari — Growth Intelligence (Phase 0 prototype)

AI-powered performance marketing decision engine for Meta Ads + Shopify.
**Phase 0 runs entirely on deterministic demo data** — no APIs, no DB. The analytics
engine, detection rules and product logic are real code; swap the data layer in Phase 1
and everything above it carries over.

## Run

```bash
npm install
npm run dev      # or: npm run build && npm start
```

Open http://localhost:3000

## Pages

| Route | What it does |
|---|---|
| `/` | KPI row (vs prior period), revenue-vs-spend trend, ROAS vs target, top findings, campaign snapshot |
| `/campaigns` | Full campaign table (spend share, ROAS, CPA, CTR, CVR, frequency), ROAS bars, account totals |
| `/creatives` | Performance grouped by format / hook / model-vs-product, all-ads table with fatigue + post-click leak flags |
| `/funnel` | Imp→click→LPV→ATC→checkout→purchase, stage conversion vs benchmark, diagnosis matrix |
| `/profitability` | Shopify-first economics: delivered revenue, RTO/returns/cancellations, product contribution margin, RTO geo hotspots |
| `/recommendations` | Detection findings with evidence → approve/dismiss workflow (persists locally), decision log, learned patterns |
| `/analyst` | Question router over the same analytics tools (LLM plugs in here in Phase 3) |

Date range: 7 / 30 / 90-day presets (top-right).

## Architecture

```
lib/demo/        seeded generator — campaigns, ads, 90d daily stats, Shopify-style orders
lib/data.ts      dataset singleton
lib/analytics/   deterministic layer: rollups, KPIs, funnel, profitability
lib/analytics/rules.ts   detection engine → 13 rule families → findings with evidence
lib/analyst.ts   question router (deterministic Phase-0 stand-in for the LLM)
app/             Next.js pages + /api/analyst
```

Detection layer is pure functions — unit-testable, and every AI claim traces to data.
The LLM layer (Phase 3) only interprets rule output; it never invents findings.

## Deliberate stories in the demo data

So you can judge the engine, the dataset embeds real-world patterns:

- **Sarees prospecting** — creative fatigue (CTR decaying over the last 21 days)
- **Kaftans prospecting** — conversions collapse while spend continues (wasted spend)
- **Hook A UGC ad** — exceptional CTR, weak post-click conversion (landing-page problem)
- **Retargeting campaigns** — 6-7× ROAS (scale candidates)
- **2026-12-09** — pixel/CAPI under-reporting day: Meta purchases drop, Shopify unaffected
- **Lucknow/Indore/etc.** — RTO-heavy geography eating contribution margin
- COD ~62% of orders, returns ~7% — realistic Indian ethnic-wear D2C economics

## Phase 1 checklist

1. Meta Marketing API token — see `docs/meta-api-token.md`
2. Supabase project (Postgres + auth) and the 4-layer schema (raw → clean → business → intelligence)
3. Connectors: Meta insights sync + Shopify orders/products sync, historical backfill
4. Meta↔Shopify order reconciliation (UTM/fbclid joins) — the hardest data problem; budget real time
5. Replace `lib/demo` with live ingestion; rules/analytics stay unchanged
