// Core domain types for the Growth Intelligence platform.

export type Objective = "prospecting" | "retargeting";
export type CreativeFormat = "static" | "video" | "ugc" | "carousel";
export type PaymentMode = "cod" | "prepaid";
export type OrderStatus =
  | "confirmed"
  | "shipped"
  | "delivered"
  | "cancelled"
  | "rto"
  | "returned";

export interface AdSet {
  id: string;
  name: string;
  audience: string;
  placement: string;
  ads: Ad[];
}

export interface Campaign {
  id: string;
  name: string;
  objective: Objective;
  dailyBudget: number; // INR
  status: "active" | "paused";
  adsets: AdSet[];
}

export interface Ad {
  id: string;
  campaignId: string;
  name: string;
  format: CreativeFormat;
  productId: string;
  hook: string; // creative hook pattern
  headline: string;
  hasModel: boolean;
}

export interface DailyAdStat {
  adId: string;
  date: string; // ISO yyyy-mm-dd
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  lpViews: number;
  atc: number; // adds to cart
  ic: number; // checkouts initiated
  purchases: number; // Meta-attributed purchases
  revenue: number; // Meta-attributed purchase value
}

export interface Product {
  id: string;
  title: string;
  category: string;
  price: number; // selling price INR
  cost: number; // landed product cost INR
  shipping: number; // forward shipping cost INR
  costIsEstimate?: boolean; // true when cost came from the 35% fallback or an unlinked placeholder
}

export interface Order {
  id: string;
  date: string;
  productId: string;
  campaignId: string;
  city: string;
  qty: number;
  revenue: number; // net of discounts, before shipping
  payment: PaymentMode;
  status: OrderStatus;
}

export interface Finding {
  id: string;
  module:
    | "budget"
    | "creative"
    | "funnel"
    | "audience"
    | "profitability"
    | "tracking";
  severity: "critical" | "high" | "medium" | "low";
  title: string;
  observation: string;
  evidence: string[];
  diagnosis: string;
  recommendation: string;
  expectedImpact: string;
  confidence: "high" | "medium" | "low";
  verified: boolean; // deterministic finding vs hypothesis
  entity?: string;
  entityType?: "campaign" | "ad" | "geo" | "account" | "product";
  status?: "open" | "approved" | "rejected";
}

export interface Kpi {
  spend: number;
  revenue: number;
  purchases: number;
  roas: number;
  cpa: number;
  ctr: number;
  cpc: number;
  cpm: number;
  aov: number;
  orders: number;
  delivered: number;
  rtoRate: number;
  returnRate: number;
  netMargin: number;
}

// Unified dataset the live connectors produce. "live-partial" covers the
// empty placeholder shown before the first successful fetch.
export type DataSource = "live" | "live-partial";

export interface Dataset {
  source: DataSource;
  fetchedAt?: string;
  warning?: string;
  campaigns: Campaign[];
  products: Product[];
  dailyStats: DailyAdStat[];
  orders: Order[];
  adById: Map<string, Ad>;
  campaignByAd: Map<string, string>;
  productById: Map<string, Product>;
}
