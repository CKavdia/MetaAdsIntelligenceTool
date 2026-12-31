# Getting a Meta Marketing API token (read-only, for Phase 1)

The app needs an `ads_read` token bound to your ad account. Two routes:

## Route A — System User token (recommended, long-lived, ~2 minutes of clicks)

1. Go to **business.facebook.com** and make sure your ad account sits inside a Business Portfolio (your personal ad account can be added to one for free).
2. **Business Settings → Users → System users → Add.** Name it `growth-intelligence`, role **Admin** (Employee is enough for read-only).
3. Select the new system user → **Assign assets → Ad accounts** → tick your ad account → permissions: **View only** is enough for analytics.
4. Still on the system user: **Generate new token** →
   - App: create one first at **developers.facebook.com → Create App → Business** (name it anything, no product setup needed beyond agreeing).
   - Token expiration: **Never** (requires admin; otherwise 60 days).
   - Scopes: `ads_read`, `read_insights`.
5. Copy the token — store it in `.env.local` as `META_ACCESS_TOKEN` (never commit it).

## Route B — Graph API Explorer (quick test, short-lived)

1. developers.facebook.com → your app → **Tools → Graph API Explorer**.
2. Select your app, add permission `ads_read`, **Generate Access Token**.
3. Short-lived (~1h) — exchange for long-lived via `/oauth/access_token?grant_type=fb_exchange_token`. Use Route A instead unless testing.

## What the API gives (and doesn't)

- Insights at campaign/adset/ad level: spend, impressions, CTR, CPM, actions (ATC, checkouts, purchases), purchase value, breakdowns by age/gender/region/placement.
- Rate limits: batch aggressively; ~90 days of history backfill per account is one-time, then hourly/daily syncs.
- Attribution: Meta counts by its own windows (default 7-day click/1-day view) — this is why the platform reconciles against Shopify orders as ground truth.
- Ad account must be claimed/assigned to the app's business; if you hit " Ads access" errors, that's the missing step.

## Shopify (already available to you)

- Shopify Admin → **Settings → Apps → Develop apps → Create app** → configure **Admin API** scopes: `read_orders`, `read_products`, `read_customers` → install → reveal access token.
- Orders include payment gateway, fulfilment status, cancel reasons, UTM landing refs — enough for COD/RTO/returns without the logistics APIs initially.
