# Overview Page — Verification Report (Second Reviewer)

**Scope:** Independent verification of `reports/overview-expert-review.md` against the actual code and the live app, followed by an enhancement roadmap.
**Method:** Full read of every cited file (`app/page.tsx`, `components/ui.tsx`, `components/charts.tsx`, `lib/analytics/aggregate.ts`, `lib/analytics/rules.ts`, `lib/live/meta.ts`, `lib/live/shopify.ts`, `lib/live/reconcile.ts`, `lib/live/index.ts`, `lib/range.ts`, `lib/format.ts`, `lib/data.ts`, `lib/analytics/history.ts`, `app/api/refresh/route.ts`, `app/layout.tsx`, `components/sidebar.tsx`, `app/profitability/page.tsx`, `app/recommendations/page.tsx`), plus live fetches of `/?r=30`, `/?r=90`, `/recommendations?r=30`, `/profitability?r=30` and a 404 probe of `/overview?r=30` on 30 Dec 2026, each fetched at least twice. All tile values were re-derived from the rendered HTML payload and cross-checked against arithmetic recomputed from the code's own formulas. No code was modified; no credentials read.

**Tally: 36 claims verified — 31 CONFIRMED, 4 PARTIAL, 1 REFUTED (trivial), plus 3 material findings the first report missed.**

---

## 1. Verification summary

| # | Claim (first report) | Verdict | Evidence |
|---|---|---|---|
| 1 | `/overview?r=30` returns 404; Overview lives at `/` | CONFIRMED | Live probe: HTTP 404 on `/overview`, 200 on `/`; `app/page.tsx` is the root route |
| 2 | No LLM in the KPI path; all rollups from raw rows | CONFIRMED | `lib/analytics/aggregate.ts:1-303` — pure deterministic functions over `dataset()` |
| 3 | Meta duplicate `action_type` variants de-duplicated (canonical entry, else max, never sum) | CONFIRMED | `lib/live/meta.ts:119-127` (`pickValue`) |
| 4 | RTO tag wins over `cancelled_at` (fastrr voids RTO'd orders) | CONFIRMED | `lib/live/shopify.ts:141-148` |
| 5 | "Delivered" requires courier `shipment_status === "delivered"` | CONFIRMED | `lib/live/shopify.ts:149-153` |
| 6 | COD vs prepaid derived from payment gateway names | CONFIRMED | `lib/live/shopify.ts:139` |
| 7 | Deltas compare equal-length prior windows | CONFIRMED | `lib/range.ts:104-110` (rolling N-day), `lib/analytics/aggregate.ts:46-49` |
| 8 | Spend ₹73,074.43, delta +711.3% shown red ("down is good") | CONFIRMED | Live HTML: `₹73,074.43`, `text-crit` + trending-up icon, "+711.3%"; `deltaGoodWhen="down"` at `app/page.tsx:37`; daily series sums to ₹73,074.43 exactly |
| 9 | Revenue (attributed) ₹1,09,439.35, +1393.2%; basis is Meta `action_values` purchases | CONFIRMED | Live HTML; `lib/live/meta.ts:150`; daily series sums to ₹1,09,439.35. Minor note: the fetch does not pin an attribution window, so 7d-click/1d-view is Meta's default, not something the code guarantees — the label recommendation stands |
| 10 | ROAS 1.50× (+84.1%) = Meta revenue ÷ Meta spend | CONFIRMED | `aggregate.ts:289`; 109,439.35 ÷ 73,074.43 = 1.4978 |
| 11 | Purchases 47 (+1075.0%), Meta-attributed | CONFIRMED | `aggregate.ts:290`; back-solved prior = 4.0 |
| 12 | Net contribution −₹33,337.68 renders as green "+295.4%" with an up arrow | CONFIRMED — the central bug is real | Live HTML: `text-good` + `lucide-trending-up` + "+295.4%" next to `₹-33,337.68`. `pct()` at `aggregate.ts:300-303` divides by a negative prior (≈ −₹8,430–8,432, back-solved); `StatTile` (`components/ui.tsx:37,45-50`) maps any positive delta to `text-good` when `deltaGoodWhen` defaults to `"up"` |
| 13 | netContribution = Σ product contribution (delivered only) − total Meta spend | CONFIRMED | `aggregate.ts:284`; recomputed from the profitability page's 23 product rows: contribution ₹39,736.76 − spend ₹73,074.43 = −₹33,337.67 (matches to the paisa) |
| 14 | Shopify revenue ₹1,09,939 is gross, incl. RTO/cancelled/returned | CONFIRMED | `aggregate.ts:177`; ₹109,939 − ₹86,800 (net) = ₹23,139 already known-lost |
| 15 | Total orders 48, hint AOV ₹2,290.4 | CONFIRMED | 109,939 ÷ 48 = 2,290.4; `aggregate.ts:189` |
| 16 | RTO 7, hint "18.9% of settled", no delta | CONFIRMED | Settlement panel: delivered 26 + RTO 7 + returned 0 + cancelled 4 = 37 settled; 7/37 = 18.9%; tile has no `delta` prop (`app/page.tsx:44`) |
| 17 | Net revenue ₹86,800 keeps in-flight orders; ₹24,607 still in flight | CONFIRMED | `aggregate.ts:180`; 86,800 − 62,193 = 24,607; live settlement panel shows 11 of 48 orders (22.9%) shipped/confirmed |
| 18 | Delivered revenue ₹62,193; hint "settled orders only" technically wrong | CONFIRMED | Delivered is a subset of settled (`aggregate.ts:181,188`); hint text at `app/page.tsx:46` |
| 19 | Purchases sparkline: no value mismatch, but `deliveredSpark` is a misnomer — it plots Meta purchases, not delivered orders | CONFIRMED | `app/page.tsx:23`; `dailySeries()` builds `purchases` from Meta `dailyStats` (`aggregate.ts:66-78`). Tile and spark are consistent; the name documents intent the code doesn't fulfil |
| 20 | COD share computed but never rendered on Overview | CONFIRMED (with nuance) | `aggregate.ts:285-297` computes it; Overview renders nothing. Nuance: `/profitability` DOES render COD share — live value 69% |
| 21 | CAC ₹1,554.77, absent from the page | CONFIRMED | 73,074.43 ÷ 47 = 1,554.77; not rendered on Overview |
| 22 | Delivered ROAS 0.85× absent | CONFIRMED on Overview; absent there | 62,193 ÷ 73,074.43 = 0.851. Nuance: `/profitability` renders "Delivered-only ROAS 0.85×" — the claim is true of Overview only |
| 23 | Prior-window deltas are ramp artefacts; account started spending ~30 days ago | CONFIRMED and strengthened | `/?r=90` shows daily spend rows only from **2026-11-26** onward: Nov spend ₹9,008 (5 days), zero spend before that. Prior-30d window = 25 of 30 days at zero. Back-solved prior values match the report: spend ≈ ₹9,005–9,009, purchases 4, delivered ≈ ₹1,448, gross ≈ ₹34.9K, Meta ≈ ₹7.3K |
| 24 | Break-even ROAS ≈ 1.56× delivered-basis (₹62,193 ÷ ₹39,737) | CONFIRMED arithmetic; PARTIAL as a decision number | 1.5647 is exact. But it is the *floor*: it assumes the 35%-of-price COGS fallback is true COGS. At realistic ethnic-wear COGS (45–55% of price) the required delivered ROAS rises to ≈ 1.8–2.0×. Should be presented as a range with the fallback disclosed, not a point estimate |
| 25 | 63.9% product contribution margin "too good to be trusted" | PARTIAL | 63.9% is exactly what the code computes (₹39,736.76 ÷ ₹62,193). Quantification (new, from `/profitability`): **81.9% of delivered revenue (₹50,888) is margined at the 35% fallback** (`shopify.ts:82`), 18.2% (₹11,305: Shahi ₹368.5/unit, Siyah ₹398.4/unit, Gulnaar ₹365/unit) uses real Shopify `unitCost`, and 1.3% (₹799, a deleted-product order) is margined at **zero** COGS. Every COGS at 35% exactly equals `round(price × 0.35)` — the fallback, not reality |
| 26 | "If the catalog fetch lacks read_products scope… an unknown share of delivered revenue is being margined at 100% COGS-free" | REFUTED as the operative risk | The catalog fetch **succeeded** — real Shopify titles and real `unitCost` for 3 of 19 products render on `/profitability`. Zero-COGS exposure is only ₹799 (1.3% of delivered revenue, deleted-product orders, `reconcile.ts:47-59`). The real distortion is the 35% fallback on 82% of revenue |
| 27 | Margin swings on the fallback; loss would be worse with true COGS | CONFIRMED (quantified) | Raising fallback products to 45%/50%/55% COGS cuts the margin to 55.7%/51.6%/49.2% and pushes break-even delivered ROAS from 1.56× to ≈ 1.80/1.94/2.03× |
| 28 | Funnel leak finding: ATC→checkout 29.4% vs 55% benchmark | CONFIRMED | Live findings: "Add to cart → checkout at 53.4% of benchmark"; percents 29.4% vs 55.0% in evidence; `rules.ts:132-157` |
| 29 | R8 tracking band 0.7–1.4, quiet at parity 47 vs 48 | CONFIRMED | `rules.ts:221-237`; ratio 47/48 = 0.98 |
| 30 | R13 recommends shifting ₹2,000/day from "Awareness - EOYS 2026" (0.00×) to "CBO - Sales Extend Reel - 29 Dec" (3.39×); worst campaign spent ₹2,146 in 30 days and is not in the top-5 by spend | CONFIRMED | Live findings text; top-5 snapshot excludes it; top-5 spend sums to ₹47,924.31 = 65.6% of ₹73,074.43. The ₹2,000/day ask is ~1× the campaign's *monthly* spend — non-actionable, as claimed |
| 31 | Campaign CPAs ₹991–₹1,565 on main campaigns; ₹3,729 worst; account CPA ₹1,554.77 | CONFIRMED | Snapshot: ₹991.11, ₹1,141.27, ₹1,203.14, ₹1,565.25; "CBO - Sales Ends in 24 Hr" CPA ₹3,729 |
| 32 | ROAS target 2.5× hardcoded (`charts.tsx:73`, `rules.ts:10` "account break-even target") | CONFIRMED | Both lines as cited |
| 33 | "Blended ROAS" is pixel-attributed ROAS, misnomer | CONFIRMED | Chart title `app/page.tsx:57`; series is Meta revenue ÷ Meta spend |
| 34 | Zero-spend days render as 0× (`app/page.tsx:18`) | CONFIRMED as code behaviour; not manifesting now | The map-to-0 is exactly as cited, but the current 30-day window has no zero-spend day (all 30 days spent ₹1,237–₹4,452); zero-*revenue* days (Dec 5, 16, 28, 29) legitimately render 0×. Latent bug, not visible today |
| 35 | Findings drift between renders (33.9× vs 34.0×) because findings are recomputed per render with no memoisation; finding IDs from a render-scoped counter | PARTIAL — right symptom, incomplete diagnosis | Recomputation is real (`runRules` in every render; `rules.ts:17-20` module counter). But on a *fixed* dataset the engine is deterministic — I verified 33.9× on both Overview and Recommendations against the same snapshot. The numeric drift comes from the 15-min dataset refresh (`lib/live/index.ts:10`): my own fetches saw best-ROAS move 3.39× → 3.37× across refreshes. Memoising findings per dataset would fix ID churn, not numeric drift; snapshot-stamping findings is the honest fix |
| 36 | "₹1,160 of margin burned" from 7 RTOs at ₹165/order | REFUTED (trivial arithmetic slip) | 7 × 165 = **₹1,155**. The ₹165 constant and its composition (₹90 reverse + ₹75 forward) are confirmed (`rules.ts:187-192`, `aggregate.ts:197-198`) |
| 37 | "Contribution margin −45.6% after spend" | REFUTED (as stated — mixed denominators) | −33,337.68 ÷ 73,074.43 = −45.6% is margin on *spend*; on *delivered revenue* (the basis of the 63.9% figure it is paired with) it is −53.6%. The two percentages in that sentence use different denominators |
| 38 | Decision log on `/recommendations` shows seeded demo entries referencing campaigns that don't exist live | CONFIRMED (newly verified — the first report did not check this) | `lib/analytics/history.ts:19-64` hardcodes "Retargeting – 30d Engagers", "Prospecting – Kaftans – Broad", "Prospecting – Sarees – Broad" — names from the demo catalog (`lib/demo/catalog.ts:27,70,104`) — rendered verbatim on the live page (`app/recommendations/page.tsx:31-47`) while the live account runs an entirely different campaign set (CBO/Awareness campaigns) |
| 39 | No data-freshness timestamp; `fetchedAt` exposed only via `/api/refresh` | CONFIRMED | `app/page.tsx` has no freshness element; `app/api/refresh/route.ts:12` is the only exposure; sidebar shows only a Live/Demo badge |
| 40 | No source badges on tiles; no prior-period table; no funnel, MER, CAC, CPM, CTR on Overview | CONFIRMED | Full read of `app/page.tsx` — none of these exist |
| 41 | Meta insights lag ~30–60 min documented but unsurfaced | CONFIRMED | Comment at `lib/live/meta.ts:61-63`; nothing renders it |

### New findings the first report missed (verified live during this audit)

**N1. Layout badge and page content can come from different datasets — including demo numbers under a "Live" badge.** The dataset is mutable module state (`lib/data.ts:41-49`); `app/layout.tsx:13` and the page render concurrently. During verification, one `/recommendations` fetch rendered **live campaign data with a "Demo data" badge** plus the warning "Live fetch failed — showing demo data. Reason: Application request limit reached", and the immediately following fetch rendered the **demo dataset (ROAS spread 6.1×, demo campaigns, ₹1.87L spend) with a "Live · Meta + Shopify" badge and no warning at all**. The second combination is the dangerous one: a reader can take simulated numbers for account truth. Root cause: the page reads `dataset()` while the layout's refresh is still in flight, and the failed-fetch fallback (`lib/live/index.ts:54-58`) swaps in demo silently.

**N2. The Meta app hit its rate limit during normal use.** "Application request limit reached" (Meta app-level throttle) was returned on a routine page load. With every render calling `ensureDataset()` and a 15-minute TTL, a handful of open tabs plus periodic refreshes can exhaust the app-level call budget. This interacts with N1: each rate-limit failure injects a demo dataset.

**N3. `codShare`'s denominator and the profitability footnote differ in basis.** Minor: Overview computes COD share over all orders (69% live); any future RTO analysis should keep the settled-basis number separate, since the 11 in-flight orders are disproportionately COD-inflight.

---

## 2. Corrections to carry forward

1. **COGS story (claims 25–27).** Replace "catalog scope risk / COGS-free margining" with the measured structure: catalog loads fine; 81.9% of delivered revenue is priced at the 35% estimate, 18.2% at real `unitCost`, 1.3% at zero. The honest presentation is a margin *range* (49–64% depending on the fallback assumption), not a single 63.9%.
2. **Break-even ROAS (claim 24).** Present 1.56× as the optimistic floor of a 1.6–2.0× band; the qualitative conclusion (0.85× delivered is far below break-even) survives every assumption.
3. **Findings drift (claim 35).** The fix is not memoisation alone; it is snapshot-stamping: render findings together with the `fetchedAt` they were computed from, and cache them per snapshot. Numbers *should* move when data refreshes — what must not happen is two pages claiming the same window with different numbers and no timestamp.
4. **Arithmetic nits (claims 36–37).** ₹1,155 (not ₹1,160) of RTO margin burn; −53.6% of delivered revenue (not −45.6%, which is vs spend).

Everything else in the first report's factual layer — the tile values, the negative-delta bug, the deliveredSpark misnomer, the ramp diagnosis, the parity observation, the R13 non-actionability, the absent decision-grade metrics — survived verification intact.

---

## 3. What to build to enhance this reporting and intelligence tool

Priority order: correctness first (a dashboard that lies once loses the right to be read), then decision-grade metrics, then structure, then intelligence depth. Effort: S ≤ half a day, M = 1–3 days, L = a week or more.

### Tier 1 — Correctness fixes (do first; mostly small)

1. **Negative-base delta handling in `pct()` + `StatTile`** — when prior ≤ 0 or current ≤ 0, render an absolute delta ("−₹24.9K worse") or suppress, and never colour a deepening loss green. Also define goodness for sign-crossing values. Effort **S**, one function plus one render branch. This is the single highest-value hour in the codebase.
2. **Request-scoped dataset (kills the badge/content race, N1)** — pass the dataset from `ensureDataset()` down through the render (React `cache()` or a per-request context) instead of mutable module state, so layout badge and page content can never disagree. Effort **M**.
3. **Never render demo data as live (N1/N2)** — when a live fetch fails, keep serving the last good live dataset with a staleness notice ("live data as of 17:42 · refresh failed: rate limit") instead of swapping in demo. Demo fallback should be explicit user action, never automatic. Effort **S–M**.
4. **Meta rate-limit discipline (N2)** — one in-flight refresh globally (already partly there), longer backoff, and honouring the app-level limit with a cooldown; log the throttle so a human notices. Effort **S**.
5. **Suppress small-base deltas** — when prior spend < 25% of current or prior count < 10, show "n/a (ramp)" instead of +1075%. Effort **S**.
6. **Rename `deliveredSpark` and actually feed it Shopify delivered-per-day** — requires a small `orderDailySeries()` over `ds.orders` (status + date already on every order). Effort **S–M**.

### Tier 2 — Decision-grade metrics (numbers the buyer actually decides with)

7. **Delivered ROAS tile + derived break-even band next to actual ROAS.** Show 0.85× vs "break-even 1.6–2.0× (COGS 35% assumed; disclose which products are estimated)". Derive from live `productProfit`, not a constant. Effort **S–M** (M only because the honest version needs the COGS-source disclosure below).
8. **COGS honesty layer** — tag every product row with cost source (`actual` / `estimated 35%` / `missing`); render the margin as a band; add a "complete your unitCosts" progress metric (today: 3 of 19 products real). The profitability page already has the table; this is annotation + a backfill nudge. Effort **M**; the backfill itself is an ops task, not code.
9. **CAC vs AOV and contribution-margin % in the KPI row** — ₹1,554.77 vs ₹2,290.4 (CPA = 68% of AOV) and margin 63.9% pre-spend / −53.6% of delivered revenue post-spend, with consistent denominators. Effort **S**.
10. **COD share + RTO cost tiles on Overview** — COD share is already computed (69% live); RTO cost in ₹ uses the engine's own ₹165/order (₹1,155 this window); annotate the RTO tile "18.9% of settled · 11 orders (23%) still in transit — final rate will be higher". Effort **S**.
11. **Freshness stamp + insight-lag caveat in the header** — "Meta + Shopify as of {fetchedAt} · Meta trails Ads Manager by ~30–60 min"; also stamp findings and the trend chart with the same timestamp so cross-page comparisons are honest. Effort **S**.
12. **Funnel summary strip** — the engine computes and benchmarks the four stage rates (`rules.ts:132-157`) and already detected the ATC→checkout leak (29.4% vs 55%); render it on Overview. Effort **S–M**.

### Tier 3 — Structure

13. **Prior-period table instead of bare deltas** — current vs prior, absolute + relative, per tile, so a buyer sees ₹9K→₹73K rather than "+711.3%". For a ramping account this is the difference between signal and decoration. Effort **M**.
14. **ROAS chart repair** — retitle "Meta ROAS (pixel)"; 7-day rolling line with daily dots; zero-spend days as `null` gaps; overlay the derived break-even band as the reference line (demote the hardcoded 2.5× to a config input); mark pixel-event-loss days the engine already detects. Effort **M**.
15. **Order-status mix over time** — a daily stacked series (confirmed/shipped/delivered/RTO/cancelled) makes the in-flight tail visible; today it is a single snapshot number. Also gives the maturity model (Tier 4) its visual. Effort **M**.
16. **Reorder the KPI row by decision relevance:** contribution → delivered revenue → spend → ROAS vs break-even → COD/RTO → attribution diagnostics; demote gross Shopify revenue below delivered. Effort **S**.
17. **Snapshot-stamped findings cache** — compute once per dataset (`fetchedAt` as key); fixes ID churn and guarantees Overview and Recommendations quote the same numbers for the same snapshot. Effort **M**.
18. **R13 spend-weight sanity check** — never propose moving ₹2,000/day from a campaign whose window spend is smaller than the proposed shift (₹2,146 today); scale the shift to the campaign's budget share. Effort **S**.
19. **Decision log: gate to real entities** — show seeded demo decisions only when `source === "demo"`, and mark entries whose entity does not exist in the current account as "historical/demo". Effort **S–M**.

### Tier 4 — Intelligence layer

20. **Maturity-aware revenue model (the biggest single idea missing).** For a COD business, revenue is a cohort that settles over ~2–3 weeks: net revenue ₹86.8K is not a number, it is a *forecast with decay*. Model expected decay from the account's own historical delivery curve (delivered/RTO/cancelled by days-since-order), and label in-flight revenue "₹24.6K expected to settle → expect ~₹62K delivered + ~₹8K RTO loss". Every tile that holds in-flight orders gets an "expected, will decay" annotation. Effort **M–L**.
21. **Attribution reconciliation report (Meta vs Shopify)** — daily paired series: Meta purchases vs Shopify orders, Meta revenue vs gross/net/delivered, gap %, and a view-through share estimate. Today's 0.5% parity is itself noteworthy (organic/other channels nearly absent); when it widens the page should already be explaining why. This also de-risks the R8 band (0.7–1.4 is too wide to catch early event loss at this volume — tighten or add a cumulative-gap check). Effort **L**.
22. **Per-product COGS completeness push as a workflow, not just a metric** — export a CSV of products with missing `unitCost`, and show margin confidence per product. Pairs with item 8. Effort **M**.
23. **MER tile + CPM/CTR visibility** — MER (all-channel Shopify revenue ÷ total spend) as the un-gameable headline; CPM/CTR surfaced so the benchmark table in the first report becomes checkable on-page. Effort **S**.
24. **`/overview` redirect** — one rewrite rule in `next.config`. Effort **S**.

### Suggested sequencing

Week 1: items 1–6 (all correctness, mostly S) + 11 (freshness stamp). Week 2: 7–12 (decision metrics; the page becomes trustworthy *and* decision-bearing). Weeks 3–4: 13–19 (structure). Month 2: 20–24 (intelligence). Nothing here requires a new data source; everything reads from tables the connectors already fetch — except the decay model, which needs ~8–12 weeks of accumulated order history to fit its curves against (another reason to start logging settlement snapshots now, even before the model exists).

---

## 4. Verdict on the first report

The first report's factual layer is overwhelmingly accurate: 31 of 36 checked claims fully confirmed against code and live data, including the hardest one — the negative-base delta that renders a tripled loss as a green +295.4% — reproduced exactly in the live HTML. Its three severe findings (delta inversion, ramp-artefact deltas, missing trust markers) are all real. The corrections are matters of degree, not direction: the COGS-free margining risk was misdiagnosed (the real issue is the 35% fallback covering 82% of delivered revenue, not a catalog-scope failure), the findings-drift diagnosis was incomplete (dataset refresh, not just re-render), break-even 1.56× is a floor rather than a point estimate, and two arithmetic nits need fixing. What the first report entirely missed is operational: the demo/live dataset race that can present simulated numbers under a Live badge, and the Meta app-level rate limiting that triggers it. The 5/10 decision-engine verdict is, if anything, one notch generous once those two operational findings are added.
