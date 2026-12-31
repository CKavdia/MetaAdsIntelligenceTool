// Live connector configuration. Credentials live in .env.local (never committed).
//
// Shopify auth, two supported styles:
//  - Client credentials (Dev Dashboard app): SHOPIFY_CLIENT_ID + SHOPIFY_CLIENT_SECRET
//    — same flow as the DTDC Order Tracker; exchanges for a 24h token automatically.
//  - Admin API access token (store-admin custom app): SHOPIFY_ADMIN_API_TOKEN.
export interface LiveConfig {
  metaAccountId: string; // numeric id, without "act_"
  metaToken: string;
  metaVersion: string;
  shopifyDomain: string; // your-store.myshopify.com
  shopifyToken: string; // shpat_ (optional when client credentials present)
  shopifyClientId: string; // Dev Dashboard app client id (optional)
  shopifyClientSecret: string; // shpss_ (optional)
}

export function hasLiveCredentials(): boolean {
  const metaOk = Boolean(process.env.META_AD_ACCOUNT_ID && process.env.META_ACCESS_TOKEN);
  const domain = process.env.SHOPIFY_STORE_DOMAIN ?? process.env.SHOPIFY_STORE_URL ?? "";
  const shopOk = Boolean(
    domain &&
    (process.env.SHOPIFY_ADMIN_API_TOKEN ||
      (process.env.SHOPIFY_CLIENT_ID && process.env.SHOPIFY_CLIENT_SECRET))
  );
  // Live mode requires both sources: profitability needs Shopify, delivery metrics need Meta.
  return metaOk && shopOk;
}

export function liveConfig(): LiveConfig {
  const rawAcct = process.env.META_AD_ACCOUNT_ID ?? "";
  return {
    metaAccountId: rawAcct.replace(/^act_/i, ""),
    metaToken: process.env.META_ACCESS_TOKEN ?? "",
    metaVersion: process.env.META_API_VERSION ?? "v21.0",
    shopifyDomain: process.env.SHOPIFY_STORE_DOMAIN ?? process.env.SHOPIFY_STORE_URL ?? "",
    shopifyToken: process.env.SHOPIFY_ADMIN_API_TOKEN ?? "",
    shopifyClientId: process.env.SHOPIFY_CLIENT_ID ?? "",
    shopifyClientSecret: process.env.SHOPIFY_CLIENT_SECRET ?? "",
  };
}
