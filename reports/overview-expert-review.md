# Overview Page — Expert Review

**Client:** Urban Naari (urbannaari.co.in) — Indian ethnic-wear D2C, Meta Ads + Shopify, fastrr OMS, COD-heavy
**Scope:** The Overview page (`app/page.tsx`) and its data layer — audited as a performance-marketing decision surface, not as code.
**Reviewer basis:** Full read of the rendering and analytics code (cited as file:line throughout) plus a live render of the page at `http://localhost:3000/?r=30` and `http://localhost:3000/recommendations?r=30`, both fetched twice to rule out a cold cache. No code was modified; no API credentials were read.

**One routing note before anything else:** the task brief pointed at `/overview?r=30`, but that path returns **404**. The Overview lives at the application root — `app/page.tsx` is served at `/`, so the correct URL is `/?r=30`. This matters operationally: every internal link, bookmark and screenshot SOP that says "overview" will break. Either add a redirect or accept that the page has no canonical name.

---

## 1. Executive summary

**What the Overview does well.** This is a genuinely honest data layer. Every KPI rolls up from raw rows with no LLM in the path (`lib/analytics/aggregate.ts:1`), Meta's duplicate `action_type` variants are correctly de-duplicated by taking the canonical entry or the max, never the sum (`lib/live/meta.ts:113-127` — a mistake most homegrown dashboards make), the RTO tag is made to win over `cancelled_at` because fastrr voids RTO'd orders afterwards (`lib/live/shopify.ts:143-146`), "delivered" requires courier `shipment_status === "delivered"` rather than mere fulfillment (`lib/live/shopify.ts:149-151`), and COD-vs-prepaid is derived from actual payment gateway names (`lib/live/shopify.ts:139`). The three-way Shopify revenue split (gross / net / delivered) is the right mental model for a COD business, and a deterministic 13-rule finding engine with severity, evidence, expected impact and a verified-vs-hypothesis distinction (`lib/analytics/rules.ts`) is far more defensible than a black-box "AI insights" feed. Deltas compare equal-length prior windows (`lib/range.ts:104-111`), which is correct.

**What it fails at.** Three failures are severe, and all three are visible on the very first screen a media buyer sees:

1. **The Net contribution tile displays a tripled loss as a green improvement.** Net contribution fell from roughly −₹8,431 in the prior 30 days to −₹33,337.68 now — the loss is ~4× worse — yet the tile shows "+295.4%" with an up arrow in the "good" colour, because `pct()` divides by a negative prior base (`lib/analytics/aggregate.ts:300-303`) and `StatTile` colours any positive delta as good when `deltaGoodWhen` defaults to `"up"` (`components/ui.tsx:45-50`). This is the single worst failure mode a decision surface can have: it inverts the meaning of the most important number on the page. (The same negative-base arithmetic will corrupt any future tile that can go negative.)
2. **The period deltas are meaningless this cycle.** The account ramped in December (prior-30-day spend ≈ ₹9,005 vs ₹73,074 now), so +711.3% spend, +1393.2% revenue, +1075.0% purchases and +5894.5% net revenue are all just ramp artefacts. The entire KPI row glows green off tiny bases, and the dashboard offers no prior-period *table* — only sparkline deltas — to let a buyer see what actually happened.
3. **The screen never tells you which numbers to trust or how fresh they are.** Two revenue definitions (Meta-attributed ₹1,09,439.35 and Shopify gross ₹1,09,939) sit in the same row with no source badges, "Blended ROAS" is in fact pixel-attributed ROAS, there is no data-freshness timestamp anywhere on the page (the `fetchedAt` field exists in the dataset but is exposed only through `app/api/refresh/route.ts:12`), and the documented ~30–60-minute Meta insights lag (`lib/live/meta.ts:61-66`) is never surfaced.

And the decision-relevant math is missing: COD share is *computed* (`lib/analytics/aggregate.ts:285-297`) but never rendered; delivered-basis ROAS (0.85× on this data) is absent; the 2.50× ROAS target is hardcoded rather than derived from this account's actual contribution margin (which computes to ~1.56× break-even on a delivered basis). Against a "decision engine" standard the page scores **5/10**; as a plain reporting dashboard it would be 7/10. Section 8 gives the score and full justification.

---

## 2. KPI row audit — the ten tiles

The row is defined at `app/page.tsx:36-47`. Tiles in order, with the live values (30 days: 1 Dec – 30 Dec, vs prior 30 days: 1–30 Nov):

| # | Tile | Live value | Delta | Definition verified |
|---|------|-----------|-------|---------------------|
| 1 | Spend | ₹73,074.43 | +711.3% (red, "down is good") | Sum of Meta ad-level daily `spend`, paise preserved (`lib/live/meta.ts:142`) — reconciles with Ads Manager. Sound. |
| 2 | Revenue (attributed) | ₹1,09,439.35 | +1393.2% | Meta 7d-click/1d-view purchase `action_values` via `pickValue` (`lib/live/meta.ts:150`). Sound definition, but the label should say "7d-click / 1d-view". |
| 3 | ROAS | 1.50× | +84.1% | Meta attributed revenue ÷ Meta spend (`lib/analytics/aggregate.ts:289`). Pixel-basis, not "blended". |
| 4 | Purchases | 47 | +1075.0% | Meta-attributed purchases (`lib/analytics/aggregate.ts:290`). |
| 5 | Net contribution | −₹33,337.68 | **"+295.4%" green — see below** | Σ product contribution (delivered orders only) − total Meta spend (`lib/analytics/aggregate.ts:283-284`). Right concept for COD truth-telling. |
| 6 | Shopify revenue | ₹1,09,939 | +215.1% | **Gross** revenue of *all* orders incl. RTO/cancelled/returned (`lib/analytics/aggregate.ts:177`). |
| 7 | Total orders | 48 | +152.6%, hint "AOV ₹2,290.4" | All Shopify orders in window (`lib/analytics/aggregate.ts:189`). |
| 8 | RTO | 7 | **no delta** | Count, hint "18.9% of settled" where settled = delivered+RTO+returned+cancelled (`lib/analytics/aggregate.ts:188`). |
| 9 | Net revenue | ₹86,800 | +5894.5% | Gross minus RTO/cancelled/returned; keeps in-flight orders (`lib/analytics/aggregate.ts:180`). |
| 10 | Delivered revenue | ₹62,193 | +4195.1% | Delivered orders only (`lib/analytics/aggregate.ts:181`). |

### 2.1 Definition soundness

**The good parts.** The netContribution definition — Shopify product contribution minus *total* Meta spend — is deliberately conservative and correct in spirit: it charges the entire ad account against Shopify-ground-truth contribution, so it can never be flattered by Meta attribution. The cost model behind it is real (gateway 2.2% `lib/analytics/aggregate.ts:197`, reverse shipping ₹90 `:198`, forward shipping per product, COGS from Shopify GraphQL `lib/live/shopify.ts:81-89`). The RTO denominator "of settled orders" (`delivered + rto + returned + cancelled`, `lib/analytics/aggregate.ts:188`) is the right choice — RTO rate against *all* orders would understate it badly while in-flight orders pile up. The Net revenue hint ("excl. RTO, cancels, returns") accurately matches the code.

**Two caveats an operator must know, but the page doesn't say:**

- **RTO 18.9% is a lower bound, structurally.** The settled denominator excludes the in-flight tail. With fastrr courier sync, the last 7–10 days of a 30-day window are mostly confirmed/shipped and have not yet matured into delivered or RTO. The eventual RTO rate on December's orders will be higher than 18.9%; the tile reads as "under control" when the settled subset may simply not be representative yet.
- **Net revenue ₹86,800 will decay toward delivered revenue ₹62,193.** Because net revenue keeps in-flight orders (`lib/analytics/aggregate.ts:179-180`), it overstates realizable revenue for recent windows. ₹24,607 of today's net revenue is still in-flight. A buyer anchoring on ₹86.8K will over-order inventory. The hint should say so.
- Minor: the Delivered revenue hint "settled orders only" is technically wrong — delivered is a *subset* of settled (returned and RTO orders are settled too, `lib/analytics/aggregate.ts:181-188`).

### 2.2 The negative-delta bug (must fix first)

`pct()` at `lib/analytics/aggregate.ts:300-303` is `((cur - prev) / prev) * 100`. With `prev = −₹8,431` and `cur = −₹33,338`, the division by a negative number flips the sign: the tile shows **+295.4%**, `StatTile` draws `TrendingUp` and colours it `text-good` (`components/ui.tsx:45-50`, `deltaGoodWhen` defaults to `"up"` at `:37`). The loss tripled; the screen says it improved. Every reviewer, founder or investor looking at this tile is misinformed. The same defect will hit any tile whose base can cross zero. Fix: for non-positive prior or current values, render an absolute ₹ delta (e.g. "−₹24.9K worse") or suppress the delta; never divide by a negative base.

### 2.3 The Purchases tile and its sparkline — verified claim

The task asked to verify whether the Purchases tile uses Meta purchases while its sparkline uses delivered orders. **The verification shows there is no value mismatch — but there is a naming bug that proves broken intent.** The tile value is `cur.metrics.purchases`, Meta-attributed (`app/page.tsx:40` ← `lib/analytics/aggregate.ts:290`). The sparkline is `deliveredSpark = series.slice(-14).map(d => d.purchases)` (`app/page.tsx:23`) — but `series` comes from `dailySeries()` (`lib/analytics/aggregate.ts:66-78`), whose `purchases` field is built from Meta `dailyStats` rows, i.e. **Meta purchases per day, not Shopify delivered orders**. So tile and sparkline agree. However, the variable name `deliveredSpark` (`app/page.tsx:23`) states the *intent* was a delivered-orders sparkline, and the code silently doesn't do that. Either rename it or feed it a Shopify delivered-per-day series; as it stands the code documents a lie about itself.

### 2.4 What's wrong with the row as a set

- **Two conversion counts, two revenue definitions, zero source labels.** "Purchases" (47, Meta) and "Total orders" (48, Shopify) sit two tiles apart with nothing explaining that one is a 7d-click/1d-view attribution count and the other a payment-processor count. Today they happen to be within 2% — that will not survive view-through inflation or an event-loss incident, and nothing on the page prepares the reader for it.
- **Three Shopify revenue variants without grouping** (gross ₹1,09,939, net ₹86,800, delivered ₹62,193) interleaved with Meta tiles. A buyer cannot tell at a glance which is the "money" number. Delivered revenue is — for a COD business — the only one that is real.
- **Gross Shopify revenue as a headline tile is dangerous** here: it counts revenue from orders that will never deliver. On this data, ₹23,139 of gross is already RTO/cancelled/returned, and it is growing +215.1% — tile #6 celebrates the least honest number in the row.
- **Missing computed KPIs:** COD share (`codShare` is computed in `lib/analytics/aggregate.ts:285-297` and never rendered anywhere on the page), CPA/CAC (₹1,554.77 on this data, derivable but not shown), CPM, CTR, delivered-basis ROAS, contribution margin %.
- **RTO tile shows a count, not a cost.** Seven RTOs at the engine's own ₹165/order reverse-logistics cost (`lib/analytics/rules.ts:187-192`, consistent with ₹90 reverse + ₹75 forward, `lib/analytics/aggregate.ts:197-198`) is ₹1,160 of margin burned; the tile reduces that to "7".
- **Deltas from tiny bases.** Prior purchases ≈ 4, prior delivered revenue ≈ ₹1,448. Percent deltas on bases this small are noise, not signal; they should be suppressed or shown as absolute differences below a materiality threshold.
- **The row mixes scales without hierarchy.** Spend, contribution and three revenue variants all render at the same visual weight. The eye lands on Revenue (attributed) ₹1.09L with a green arrow — the happiest-looking tile — while the ₹33K loss sits in tile 5. For a media buyer the correct reading order is: contribution → delivered revenue → spend → ROAS vs break-even. The row is not sorted by decision relevance.

---

## 3. Chart audit

### 3.1 Revenue vs spend (`components/charts.tsx:47-70`, data at `app/page.tsx:17-18`)

**Correct choices:** a single shared ₹ axis is right — both series share a unit, so a dual axis would be malpractice; blue revenue vs orange spend (`#3987e5` / `#d95926`) is a distinguishable pair with the emphasis colour on the "outcome" series; the tooltip and axis both format compact INR (`inrCompact`, `lib/format.ts:7-12`); the legend uses plain-line icons.

**Problems:**

- **The revenue line is Meta-attributed**, since `trend` maps `d.revenue` from `dailySeries()` (`app/page.tsx:17`), while the KPI row leads with Shopify revenue. A reader who cross-checks the chart's December revenue against tile 6 (₹1,09,939) will find a different number (₹1,09,439) with no explanation. Chart and tiles should declare their basis.
- **No prior-period context.** For a ramping account, overlaying the prior 30 days (ghost lines) is the cheapest possible way to make the chart answer "is this good?"
- **No contribution or cumulative view.** Two lines tell you volume; the line that matters for this account — cumulative net contribution crossing zero — is absent.
- **No pacing reference.** Nothing marks the daily budget run-rate or expected month-end spend, which is the first thing a media buyer checks mid-month.
- Minor: 30 daily points on a mobile-width card will tick-crowd; Recharts thins automatically, but week-boundary markers or a 7d-average toggle would read better.

### 3.2 ROAS chart (`components/charts.tsx:73-96`, data at `app/page.tsx:18`)

**Correct choices:** the target ReferenceLine with an inline "Target 2.5×" label (`:91`) is exactly the right pattern for a threshold chart; the × suffix on ticks; single series, single axis.

**Problems:**

- **Daily ROAS on this account is noise.** At ~₹2,400/day average spend (₹73K/30d) spread across ~a dozen campaigns, single-day ROAS swings on a handful of orders; the chart invites over-reading. A 7-day rolling line with daily dots on hover is the standard fix.
- **Zero-spend days render as 0×**, because `app/page.tsx:18` maps `roas: d.spend ? d.revenue / d.spend : 0`. A day with no delivery draws as a line touching the axis, which reads as a performance collapse rather than a gap. Should be `null` (line break).
- **The 2.50× target is hardcoded** (`charts.tsx:73` default; `lib/analytics/rules.ts:10` even calls it "account break-even target") — but the account's actual break-even, derived from its own contribution margin (Section 6), is ≈ **1.56× on a delivered basis**. As drawn, the target is simultaneously unreachable-looking (account at 1.50×) and wrong.
- **"Blended ROAS" is a misnomer.** Blended normally means total revenue (all channels) ÷ total spend. This is Meta-attributed revenue ÷ Meta spend — pixel ROAS. The title should say "Meta ROAS".
- **No attribution-distortion markers.** The engine itself can detect pixel-event-loss days (`lib/analytics/rules.ts:197-237`); the ROAS chart should flag those days so a dip is not misread as performance.

### 3.3 Missing charts for this audience

MER (total spend vs all-channel revenue) trend; delivered-revenue trend beside the attributed one; COD% and RTO% as lines over the window (the single most predictive pair for COD-margin planning); a delivery-status mix (confirmed/shipped/delivered/RTO) stacked by day, which visualises the in-flight tail that is currently invisible; spend pacing vs plan.

---

## 4. What a media buyer needs on one screen that is absent

In priority order:

1. **Break-even ROAS next to actual ROAS.** With a 63.9% product contribution margin on delivered revenue (Section 6), this account needs ≈1.56× delivered ROAS to break even; it is at 0.85×. That one juxtaposition — not the 2.5× target line — is the decision.
2. **CAC vs AOV on the same row.** Meta CPA ₹1,554.77 vs Shopify AOV ₹2,290.4: CPA is 68% of AOV before any RTO/COGS — instantly diagnostic. Neither number is displayed.
3. **Delivered ROAS.** ₹62,193 delivered ÷ ₹73,074 spend = 0.85×. This is the number the business actually banked.
4. **COD share.** Computed and discarded (`lib/analytics/aggregate.ts:285-297`). For a COD-heavy ethnic-wear account this drives RTO expectation, shipping cost and checkout strategy.
5. **RTO% trend and RTO cost in ₹**, with the settled-denominator caveat.
6. **A prior-period comparison row** (current vs previous, absolute + relative) instead of only sparkline deltas.
7. **Data freshness timestamp** ("Meta data as of 17:42 · Ads Manager lags ~30–60 min", per the comment the code already carries at `lib/live/meta.ts:61-66`) and per-tile source badges (Meta / Shopify).
8. **Funnel rates summary** — the engine computes click→LPV→ATC→checkout→purchase rates and benchmarks them (`lib/analytics/rules.ts:132-157`) and even surfaces one leak as a finding (ATC→checkout 29.4% vs 55%), but the Overview has no funnel element at all.
9. **MER.** Shopify-ground-truth revenue ÷ total spend — the un-gameable headline.
10. **Contribution margin %** on the Net contribution tile (here 63.9% product-level margin, −45.6% after spend) so the sign of the number carries its structure.

---

## 5. Numbers sanity check against the live render

**Plausible for a small, ramping ethnic-wear account — with four flags.**

First, the scale: spend is ₹73,074/30d (~₹2.4K/day), below the ₹1L–2L/mo band one would expect for a managed account — consistent with an account mid-ramp, which the prior window confirms (prior spend ≈ ₹9,005, prior purchases ≈ 4). AOV ₹2,290.4 sits in the normal ₹1,500–3,000 ethnic-wear range. Meta CPA ₹1,554.77 and campaign CPAs of ₹991–₹1,565 on the larger campaigns are on the high side but not absurd for ₹2,290 AOV COD traffic.

**Flag 1 — netContribution is negative and margin math is suspiciously generous.** Net contribution −₹33,337.68 means contribution before spend was ₹39,736.75 against ₹62,193 delivered revenue — a 63.9% product contribution margin. That is high for ethnic-wear D2C (after COGS, forward shipping, gateway and reverse costs, 45–55% is typical). Two silent distortions could inflate it: the COGS fallback estimates cost at 35% of price when Shopify `unitCost` is missing (`lib/live/shopify.ts:82`), and ad-linked "Unlinked product" placeholders carry **cost 0** (`lib/live/reconcile.ts:36-44`; `lib/live/meta.ts:158-162`). If the catalog fetch lacks `read_products` scope (`lib/live/index.ts:44-47` handles exactly this), an unknown share of delivered revenue is being margined at 100% COGS-free. The −₹33K loss would be *worse* with true COGS. The Overview should disclose whether costs are actual or estimated.

**Flag 2 — Meta revenue ≈ Shopify gross revenue to within 0.5%.** ₹1,09,439.35 vs ₹1,09,939, and purchases 47 vs orders 48. For a COD-heavy account, pixel-attributed revenue normally *exceeds* Shopify gross (view-through + 7d window) by 15–40%, and the prior window shows exactly that pattern (Meta ₹7.3K vs Shopify ₹34.9K — mostly organic/other-channel orders). Near-exact parity now is either a genuine single-channel takeover during the ramp or a reconciliation artefact. It also means the R8 tracking-gap check (`lib/analytics/rules.ts:221-237`, band 0.7–1.4) is comfortably quiet — so a real event-loss incident would have to get much worse before the engine notices.

**Flag 3 — the ROAS-vs-delivered gap is the account's story, and the page hides it.** 1.50× pixel ROAS vs 0.85× delivered ROAS. Every rupee of that 43% gap is RTO, in-flight revenue and non-delivered leakage. The Overview presents 1.50× as the headline efficiency metric with a 2.5× target; the delivered basis — the one the P&L sees — appears nowhere.

**Flag 4 — finding-engine sanity.** Top findings recommend shifting ₹2,000/day *from* "Awareness - EOYS 2026" (0.00× ROAS) *to* "CBO - Sales Extend Reel - 29 Dec" (3.39×). But the worst campaign is so small it doesn't even crack the top-5-by-spend snapshot (top 5 sum ₹47,924 = 65.6% of spend). "Reallocate ₹2,000/day from" a campaign that spent a few thousand *in 30 days* is a non-action. R13 picks best/worst purely by ROAS spread (`lib/analytics/rules.ts:315-331`) with no spend-weight sanity check. Also note a reproducibility blemish: the same 30-day window renders the spread as 33.9× on Overview and 34.0× on Recommendations (fetches minutes apart) — findings are recomputed per render with no per-dataset memoisation, and finding IDs are generated by a render-scoped counter (`lib/analytics/rules.ts:17-19`).

---

## 6. Benchmarks — Indian D2C ethnic wear on Meta

| Metric | Typical band (COD-heavy ethnic wear) | This account (30d, live) | Standing |
|---|---|---|---|
| CPM | ₹80–250 | Not visible on Overview | Cannot benchmark — CPM absent from the screen |
| CTR | 1–2% | Not visible on Overview | Cannot benchmark |
| Meta CPA | ₹800–1,500 at this AOV | ₹1,554.77 (account); ₹991–₹1,565 main campaigns; ₹3,729 worst | High side; 68% of AOV is too hot for comfort |
| ROAS (gross, pixel) | 2.5–4× target | 1.50× | Below band |
| ROAS (delivered) | 1.8–2.5× healthy | **0.85×** | Far below band — account loses money on contribution basis |
| Break-even ROAS (delivered, from own margin) | — | ≈ 1.56× (₹62,193 ÷ ₹39,737) | Current 0.85× is ~55% of break-even |
| RTO rate | 20–40% COD-heavy | 18.9% of settled | Good side of band — but understated by the unsettled tail; treat as a floor |
| AOV | ₹1,500–3,000 | ₹2,290.4 | Healthy |
| COD share | 40–70% typical | Not displayed (computed in code) | Cannot benchmark from this screen |
| Product contribution margin on delivered revenue | 45–55% | 63.9% (suspect — COGS fallback/unlinked-cost-zero risk) | Too good to be trusted |

The honest summary: this is an account that spends ₹73K to land ₹62K of delivered product revenue and burns ₹33K/month of contribution — the classic COD ethnic-wear trap where pixel ROAS looks recoverable (1.50×) while the P&L is deeply negative. The Overview page, as built, leads with exactly the metrics that obscure this.

---

## 7. Top 10 improvements to the Overview page

1. **Fix negative-base deltas before anything else.** In `pct()` (`lib/analytics/aggregate.ts:300-303`) and `StatTile` (`components/ui.tsx:37-68`): when prior or current is ≤ 0, show an absolute delta ("−₹24.9K vs prior") or suppress; never allow a worsening loss to render green.
2. **Add a delivered ROAS tile (0.85×) and an account-derived break-even ROAS** next to the 2.5× reference in the ROAS chart; make the target a config input, not constants (`charts.tsx:73`, `rules.ts:10`). Derive break-even from the live contribution margin, not a hand-typed number.
3. **Suppress or downgrade small-base deltas.** When the prior base is below a materiality threshold (e.g. prior spend < 25% of current, prior count < 10), show "n/a (ramp)" instead of +1075%. Add a compact prior-vs-current comparison row under the KPI grid.
4. **Render the computed COD share tile** (`lib/analytics/aggregate.ts:285-297` already produces it) plus an RTO% trend line and RTO cost in ₹ (₹165/order is already the engine's own constant). Annotate the RTO tile with the unsettled-tail caveat.
5. **Fix the Purchases/Total orders duality.** One reconciled tile ("Shopify orders 48 · Meta purchases 47 · gap 2%") plus source badges on every tile; rename `deliveredSpark` (`app/page.tsx:23`) and make it actually plot Shopify delivered orders per day.
6. **Put a data-freshness stamp in the page header** ("Meta as of HH:MM · ~30–60 min behind Ads Manager", per the comment at `lib/live/meta.ts:61-66`) and surface `dataset.fetchedAt`/`warning` — the sidebar already has the hook (`components/sidebar.tsx:21,80-81`).
7. **Repair the ROAS chart:** 7-day rolling median line with hover dots; map zero-spend days to `null` not 0 (`app/page.tsx:18`); retitle "Meta ROAS"; mark pixel-event-loss days that R8 detects.
8. **Add CAC vs AOV and contribution margin % to the row** (CPA ₹1,554.77 · AOV ₹2,290.4 · margin 63.9% pre-spend / −45.6% post-spend on this data) — the highest-decision-value pair on the page.
9. **Re-order and group the KPI row by decision relevance and source:** contribution → delivered revenue → spend → ROAS vs break-even → COD/RTO → attribution diagnostics. Demote gross Shopify revenue below delivered revenue.
10. **Memoise findings per dataset snapshot** (kills the 33.9×/34.0× drift between pages) and add a spend-weight sanity check to R13's reallocation recommendation (`lib/analytics/rules.ts:315-331`) so it never proposes moving ₹2,000/day out of a campaign that spent a few thousand in a month.

(Honourable mentions: funnel summary strip from data the engine already computes; MER tile; prior-period ghost lines on the trend chart; fix the `/overview` 404 with a redirect.)

---

## 8. Verdict and score

**As a decision engine: 5/10. As a reporting dashboard: 7/10.**

The reporting layer is well built: honest multi-source KPIs, correct COD-aware order semantics, de-duplicated Meta conversions, equal-length prior windows, and a deterministic finding engine with evidence discipline. That foundation is real and rarer than it should be.

It fails the decision-engine bar on three counts. First, it *reliably misleads in the worst direction*: a tripled loss renders as a green improvement (Section 2.2), the KPI row glows green off ramp-artefact deltas, and gross revenue — the least realizable number — is celebrated. Second, it withholds the numbers that drive the actual decision: the account is at 0.85× delivered ROAS against a ~1.56× own-margin break-even, losing ₹33K/month, and no tile, chart or target on the screen expresses that fact; meanwhile COD share is computed and thrown away, and CAC, AOV, CPM, CTR and funnel rates are absent. Third, it lacks epistemic hygiene: no freshness timestamp, no source labels on duelling definitions, a mislabelled ROAS chart, a hardcoded target, and a sparkline whose variable name claims to show data it doesn't.

The gap between 7 and 5 is entirely fixable with the ten changes above — none requires new data sources; every one uses numbers the data layer already produces. The first three changes (delta arithmetic, delivered ROAS + break-even, small-base delta suppression) would move the page from "confidently misdirecting" to "trustworthy" and are a day or two of work.
