import type { Ad, Campaign, CreativeFormat, Product } from "@/lib/types";

// Urban Naari style: Indian ethnic wear D2C. Prices in INR.
export const PRODUCTS: Product[] = [
  { id: "p1", title: "Banarasi Silk Saree – Royal Blue", category: "Sarees", price: 2499, cost: 890, shipping: 75 },
  { id: "p2", title: "Kanjivaram Saree – Deep Maroon", category: "Sarees", price: 3299, cost: 1150, shipping: 75 },
  { id: "p3", title: "Georgette Printed Saree – Sage", category: "Sarees", price: 1499, cost: 480, shipping: 70 },
  { id: "p4", title: "Chikankari Anarkali Kurta Set", category: "Kurta Sets", price: 2199, cost: 760, shipping: 75 },
  { id: "p5", title: "Rayon Printed Kurti – Indigo", category: "Kurtis", price: 999, cost: 310, shipping: 65 },
  { id: "p6", title: "Cotton Straight Kurti – Mustard", category: "Kurtis", price: 899, cost: 285, shipping: 65 },
  { id: "p7", title: "Georgette Kaftan Dress – Wine", category: "Kaftans", price: 1799, cost: 560, shipping: 70 },
  { id: "p8", title: "Oversized Kaftan – Coral Blush", category: "Kaftans", price: 1599, cost: 500, shipping: 70 },
  { id: "p9", title: "Co-ord Linen Set – Off White", category: "Co-ord Sets", price: 2699, cost: 920, shipping: 75 },
  { id: "p10", title: "Festive Lehenga Choli – Emerald", category: "Lehengas", price: 4999, cost: 1850, shipping: 90 },
  { id: "p11", title: "Banarasi Dupatta – Ivory Gold", category: "Dupattas", price: 799, cost: 240, shipping: 60 },
  { id: "p12", title: "Organza Saree – Powder Pink", category: "Sarees", price: 1999, cost: 640, shipping: 70 },
];

const A = (
  id: string, campaignId: string, name: string, format: CreativeFormat,
  productId: string, hook: string, headline: string, hasModel: boolean
): Ad => ({ id, campaignId, name, format, productId, hook, headline, hasModel });

export const CAMPAIGNS: Campaign[] = [
  {
    id: "c1",
    name: "Prospecting – Sarees – Broad",
    objective: "prospecting",
    dailyBudget: 6000,
    status: "active",
    adsets: [
      {
        id: "c1a1", name: "Women 25-45 – India – Advantage+",
        audience: "Women 25-45 · India · Broad", placement: "Advantage+ placements",
        ads: [
          A("c1a1d1", "c1", "Static – Banarasi Blue – Catalog", "static", "p1", "product-first", "Pure Banarasi Silk. Festive Ready.", false),
          A("c1a1d2", "c1", "Video – Saree Draping Reel", "video", "p2", "how-to", "Drape It In 2 Minutes", true),
          A("c1a1d3", "c1", "UGC – Customer Unboxing", "ugc", "p3", "testimonial", "Don't Take Our Word For It", true),
        ],
      },
      {
        id: "c1a2", name: "Women 25-45 – Interests: Ethnic Wear",
        audience: "Women 25-45 · Ethnic wear interests", placement: "Feed + Reels",
        ads: [
          A("c1a2d1", "c1", "Video – Model Shoot – Maroon", "video", "p2", "aspiration", "Wedding Season Sorted", true),
          A("c1a2d2", "c1", "Static – Price Offer – Sage", "static", "p3", "offer", "Flat ₹500 Off. Today Only.", false),
        ],
      },
    ],
  },
  {
    id: "c2",
    name: "Prospecting – Kurtis – Adv+ Catalog",
    objective: "prospecting",
    dailyBudget: 3500,
    status: "active",
    adsets: [
      {
        id: "c2a1", name: "Women 22-40 – India – Adv+",
        audience: "Women 22-40 · India · Broad", placement: "Advantage+ placements",
        ads: [
          A("c2a1d1", "c2", "Static – Kurti Combo Offer", "static", "p5", "offer", "2 Kurtis @ ₹1,599", false),
          A("c2a1d2", "c2", "Video – Reel – Everyday Kurti", "video", "p6", "problem-solution", "Office To Evening In One Kurti", true),
        ],
      },
    ],
  },
  {
    id: "c3",
    name: "Prospecting – Kaftans – Broad",
    objective: "prospecting",
    dailyBudget: 3000,
    status: "active",
    adsets: [
      {
        id: "c3a1", name: "Women 25-45 – Kaftan Lookalike 3%",
        audience: "Women 25-45 · LAL 3% purchasers", placement: "Feed + Stories",
        ads: [
          A("c3a1d1", "c3", "Static – Wine Kaftan – Studio", "static", "p7", "product-first", "One-Piece Effortless Elegance", false),
          A("c3a1d2", "c3", "Carousel – Kaftan Colors", "carousel", "p8", "variety", "5 Shades That Sell Out Weekly", false),
        ],
      },
    ],
  },
  {
    id: "c4",
    name: "Prospecting – Co-ords & Lehenga",
    objective: "prospecting",
    dailyBudget: 4000,
    status: "active",
    adsets: [
      {
        id: "c4a1", name: "Women 24-42 – Festive Shoppers",
        audience: "Women 24-42 · Festive season behaviours", placement: "Feed + Reels",
        ads: [
          A("c4a1d1", "c4", "Video – Lehenga Fashion Week Cut", "video", "p10", "aspiration", "The Emerald Edit", true),
          A("c4a1d2", "c4", "Static – Linen Co-ord UGC", "ugc", "p9", "testimonial", "My Most Complimented Set", true),
        ],
      },
    ],
  },
  {
    id: "c5",
    name: "Retargeting – 30d Engagers",
    objective: "retargeting",
    dailyBudget: 2500,
    status: "active",
    adsets: [
      {
        id: "c5a1", name: "ATC 7d + IC 14d",
        audience: "Add-to-cart 7d · Initiated checkout 14d", placement: "All placements",
        ads: [
          A("c5a1d1", "c5", "Static – Cart Reminder – Banarasi", "static", "p1", "urgency", "Your Cart Missed You", false),
          A("c5a1d2", "c5", "UGC – Hook A – Styling UGC", "ugc", "p1", "testimonial", "3 Ways To Style One Saree", true),
          A("c5a1d3", "c5", "Static – COD Offer – Kurta Set", "static", "p4", "offer", "COD Available. 20% Off.", false),
        ],
      },
    ],
  },
  {
    id: "c6",
    name: "Retargeting – Purchase 180d",
    objective: "retargeting",
    dailyBudget: 1500,
    status: "active",
    adsets: [
      {
        id: "c6a1", name: "Past Purchasers 180d",
        audience: "Purchasers 180d · repeat", placement: "Feed + Email synced",
        ads: [
          A("c6a1d1", "c6", "Static – New Arrivals – Festive", "static", "p12", "new-drop", "Fresh This Week", false),
          A("c6a1d2", "c6", "Carousel – Dupatta Pairing", "carousel", "p11", "variety", "Pair It Right", false),
        ],
      },
    ],
  },
];

// City weights for order geography. Tier-2 cluster carries higher RTO.
export const CITIES: { name: string; weight: number; rtoBias: number }[] = [
  { name: "Mumbai", weight: 14, rtoBias: 0.8 },
  { name: "Delhi", weight: 12, rtoBias: 0.9 },
  { name: "Bengaluru", weight: 9, rtoBias: 0.6 },
  { name: "Hyderabad", weight: 8, rtoBias: 0.8 },
  { name: "Pune", weight: 8, rtoBias: 0.7 },
  { name: "Ahmedabad", weight: 6, rtoBias: 0.9 },
  { name: "Jaipur", weight: 7, rtoBias: 1.3 },
  { name: "Lucknow", weight: 7, rtoBias: 1.9 },
  { name: "Indore", weight: 6, rtoBias: 1.7 },
  { name: "Surat", weight: 5, rtoBias: 1.6 },
  { name: "Kolkata", weight: 6, rtoBias: 1.0 },
  { name: "Nagpur", weight: 4, rtoBias: 1.8 },
];
