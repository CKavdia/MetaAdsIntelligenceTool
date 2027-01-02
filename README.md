# Urban Naari — Growth Intelligence

AI-powered performance marketing decision engine for Meta Ads + Shopify.
Runs on live data only: Meta Marketing API (insights, campaigns, adsets) and
Shopify Admin API (orders, product costs). No demo/seeded data anywhere.

## Run

```bash
npm install
npm run build && npm start
```

Open http://localhost:3000

Credentials live in `.env.local` (gitignored): `META_AD_ACCOUNT_ID`,
`META_ACCESS_TOKEN`, `SHOPIFY_STORE_DOMAIN`, `SHOPIFY_CLIENT_ID`,
`SHOPIFY_CLIENT_SECRET`. If connectors are not configured the app shows an
empty state with the reason — it never fabricates numbers.

## Pages

| Route | What it does |
|---|---|
| `/` | KPI row (vs prior period), revenue-vs-spend trend, ROAS vs break-even, top findings, campaign snapshot |
| `/campaigns` | Full campaign table (spend share, ROAS, CPA, CTR, PF), ROAS bars, account totals |
| `/creatives` | Performance grouped by format / hook / model-vs-product, all-ads table with fatigue + post-click leak flags |
| `/audiences` | Age / gender / placement breakdowns + Advantage+ audience-type leaderboard (per type and per adset) |
| `/funnel` | Imp→click→LPV→ATC→checkout→purchase, stage conversion vs benchmark, diagnosis matrix |
| `/profitability` | Shopify-first economics: delivered revenue, RTO/returns/cancellations, product contribution margin, RTO geo hotspots |
| `/recommendations` | Detection findings with evidence → approve/dismiss workflow (persists locally), decision log, learned patterns |
| `/analyst` | Question router over the same analytics tools (LLM plugs in here in Phase 3) |

Date range: 7 / 30 / 90-day presets (top-right).

## Architecture

```
lib/data.ts       dataset singleton + empty-state handling
lib/live/         connectors: Meta insights (ad-level daily), demographics,
                  adset targeting classification, Shopify orders/products
lib/analytics/    deterministic layer: rollups, KPIs, funnel, profitability
lib/analytics/rules.ts   detection engine → rule families → findings with evidence
lib/analyst.ts    question router (deterministic stand-in for the LLM)
app/              Next.js pages + /api/analyst, /api/refresh
```

Detection layer is pure functions — unit-testable, and every AI claim traces to data.
The LLM layer (Phase 3) only interprets rule output; it never invents findings.

## Data policy

Live-fetch failure never swaps in fabricated data: the last good dataset stays
on screen with a staleness warning, or an explicit empty state before any data
exists. Empty states before first fetch. No seeded demo dataset in the repo.

## Phase 2+ checklist

1. Supabase project (Postgres + auth) and the 4-layer schema (raw → clean → business → intelligence)
2. Historical backfill beyond the 90-day connector window
3. Meta↔Shopify order reconciliation at variant level (partial-set costs)
4. Approval workflow persisting decisions server-side (decision log is empty until then)
5. LLM interpretation layer over the rule output
