import type { DailyAdStat, Order } from "@/lib/types";
import { CAMPAIGNS, CITIES, PRODUCTS } from "@/lib/demo/catalog";
import { mulberry32 } from "@/lib/demo/rng";

export const DAYS = 90;
export const END_DATE = "2026-12-29"; // last full day of data

export function dateRange(): string[] {
  const out: string[] = [];
  const end = new Date(END_DATE + "T00:00:00Z");
  for (let i = DAYS - 1; i >= 0; i--) {
    const d = new Date(end.getTime() - i * 86400000);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

const TRACKING_GAP_DAY = 69; // 0-indexed day → ~21 days before end

export function simulate(): { dailyStats: DailyAdStat[]; orders: Order[] } {
  const rng = mulberry32(424242);
  const dates = dateRange();
  const dailyStats: DailyAdStat[] = [];
  const orders: Order[] = [];
  let orderSeq = 1000;

  const productById = new Map(PRODUCTS.map((p) => [p.id, p]));

  // Ad-level static traits derived from seed but assigned once.
  const adTraits = new Map<
    string,
    { ctr: number; lpvRate: number; atcRate: number; icRate: number; cvr: number; aovMult: number }
  >();
  const baseCtr = { static: 0.012, video: 0.016, ugc: 0.021, carousel: 0.013 };

  for (const c of CAMPAIGNS) {
    for (const a of c.adsets) {
      for (const ad of a.ads) {
        adTraits.set(ad.id, {
          ctr: baseCtr[ad.format] * (0.75 + rng() * 0.6),
          lpvRate: 0.82 + rng() * 0.08,
          atcRate: 0.09 + rng() * 0.07,
          icRate: 0.55 + rng() * 0.15,
          cvr: 0.5 + rng() * 0.2,
          aovMult: 0.95 + rng() * 0.25,
        });
      }
    }
  }
  // Story: UGC "Hook A" has exceptional CTR but weak post-click conversion.
  const hookA = adTraits.get("c5a1d2")!;
  hookA.ctr = 0.031;
  hookA.atcRate = 0.085;
  hookA.cvr = 0.22;

  const campaignIds = CAMPAIGNS.map((c) => c.id);

  for (let di = 0; di < DAYS; di++) {
    const date = dates[di];
    const dow = new Date(date + "T00:00:00Z").getUTCDay();
    const weekend = dow === 0 || dow === 6;
    const dayIdxFromEnd = DAYS - 1 - di; // 0 = yesterday
    const progress = di / (DAYS - 1);

    for (const c of CAMPAIGNS) {
      // Weekly & weekday budget behaviour.
      const daySpend =
        c.dailyBudget * (weekend ? 1.15 : 1.0) * (0.85 + rng() * 0.3);

      for (const a of c.adsets) {
        const adsetSpend = daySpend * (0.3 + rng() * 0.4);
        const rt = c.objective === "retargeting"; // warm audiences convert materially better
        for (const ad of a.ads) {
          const t = adTraits.get(ad.id)!;
          const product = productById.get(ad.productId)!;
          let ctr = t.ctr;
          let cpm = 290 + rng() * 80 + progress * 45; // market CPM inflation
          let cvr = t.cvr * (product.price >= 3000 ? 0.55 : 1); // high-ticket converts worse

          // Story: c1 sarees creative fatigue over the last 21 days.
          const fatigueDays = DAYS - 1 - di; // days before end
          if (c.id === "c1" && fatigueDays < 21) {
            const k = (21 - fatigueDays) / 21; // 0→1
            ctr *= 1 - 0.38 * k;
            cpm *= 1 + 0.12 * k;
          }

          const spend = (adsetSpend / a.ads.length) * (0.9 + rng() * 0.2);
          const impressions = Math.max(1, Math.round((spend / cpm) * 1000));
          const clicks = Math.max(0, Math.round(impressions * ctr));
          const lpViews = Math.round(clicks * t.lpvRate * (0.95 + rng() * 0.1));
          const atc = Math.round(lpViews * t.atcRate * (rt ? 1.35 : 1) * (0.9 + rng() * 0.2));
          const ic = Math.round(atc * t.icRate * (rt ? 1.15 : 1));
          let purchases = Math.round(ic * cvr * (rt ? 1.6 : 1) * (0.85 + rng() * 0.3));

          // Story: kaftans campaign keeps spending, conversions collapse last 6 days.
          if (c.id === "c3" && dayIdxFromEnd < 6) {
            purchases = rng() < 0.3 ? 1 : 0;
          }

          // Story: tracking gap — pixel under-reports purchases for one day.
          if (di === TRACKING_GAP_DAY) purchases = Math.round(purchases * 0.35);

          const aov = product.price * t.aovMult * (1 - rng() * 0.08);
          const revenue = Math.round(purchases * aov);

          dailyStats.push({
            adId: ad.id, date,
            spend: Math.round(spend), impressions, reach: Math.round(impressions / (1.3 + rng() * 0.5)),
            clicks, lpViews, atc, ic, purchases, revenue,
          });

          // Orders (Shopify ground truth): Meta under-counts by ~13%.
          let shopifyOrders = Math.round(purchases * 0.87 + (rng() < 0.6 ? 1 : 0));
          if (di === TRACKING_GAP_DAY) shopifyOrders = Math.round(purchases * 0.87 + 6); // orders keep flowing

          for (let o = 0; o < shopifyOrders; o++) {
            const qty = rng() < 0.12 ? 2 : 1;
            const discount = rng() < 0.4 ? 0.05 + rng() * 0.1 : 0;
            const revenueInr = Math.round(product.price * qty * (1 - discount));

            const city = pickCity(rng);
            const payment = rng() < 0.62 ? "cod" : "prepaid";
            let status: Order["status"];
            if (payment === "cod") {
              const rto = 0.22 * city.rtoBias;
              const r = rng();
              if (r < rto) status = "rto";
              else if (r < rto + 0.06) status = "cancelled";
              else if (r < rto + 0.06 + 0.07) status = "returned";
              else status = "delivered";
            } else {
              const r = rng();
              if (r < 0.03) status = "cancelled";
              else if (r < 0.03 + 0.08) status = "returned";
              else status = "delivered";
            }
            orders.push({
              id: `UN${orderSeq++}`, date, productId: ad.productId,
              campaignId: c.id, city: city.name, qty,
              revenue: revenueInr, payment, status,
            });
          }
        }
      }
    }
  }

  return { dailyStats, orders };

  function pickCity(rng: () => number) {
    const total = CITIES.reduce((s, c) => s + c.weight, 0);
    let r = rng() * total;
    for (const c of CITIES) {
      if ((r -= c.weight) <= 0) return c;
    }
    return CITIES[0];
  }
}
