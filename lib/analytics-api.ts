import { cafeCall } from "@/lib/cafe-api";
import type { SmartAction } from "@/lib/smart-actions";

export type InsightTone = "good" | "warn" | "tip" | "info";

export interface Insight {
  area: string;
  tone: InsightTone;
  title: string;
  detail: string;
  href: string | null;
  owner_only: boolean;
  priority: number;
  /** A ready-to-create offer or pass; null when the hint is advice only. */
  action?: SmartAction | null;
}

export interface GrowthPlay {
  id: string;
  goals: ("new" | "return" | "quiet" | "spend")[];
  title: string;
  why: string;
  steps: string[];
  cta: { label: string; href: string };
  impact: string | null;
  score: number;
  action?: SmartAction | null;
}

export interface AnalyticsKpis {
  revenue: number;
  revenue_change: number | null;
  gaming_revenue: number;
  fnb_revenue: number;
  fnb_change: number | null;
  visits: number;
  visits_change: number | null;
  bookings: number;
  gamers: number;
  gamers_change: number | null;
  new_gamers: number;
  new_gamers_change: number | null;
  returning_gamers: number;
  avg_spend_per_visit: number;
  avg_session_hours: number;
  utilization: number;
  utilization_change: number | null;
  repeat_rate: number | null;
  fnb_attach_rate: number | null;
  lapsed_regulars: number;
  regulars: number;
  stations: number;
}

export interface LapsedGamer {
  user_id: number;
  name: string;
  phone: string | null;
  visits: number;
  lifetime: number;
  last_visit: string;
  days_away: number;
}

export interface OwnerAnalytics {
  generated_at: string;
  period: { days: number; from: string; to: string; previous_from: string; previous_to: string };
  opening_hours: { opening: string | null; closing: string | null; hours_per_day: number };
  kpis: AnalyticsKpis;
  series: { date: string; label: string; weekday: string; revenue: number; gaming: number; fnb: number; visits: number; new_gamers: number }[];
  by_weekday: { day: string; avg_revenue: number }[];
  by_hour: { hour: number; label: string; open: boolean; occupancy: number }[];
  heatmap: { day: string; hours: (number | null)[] }[];
  stations: { id: number; name: string; type: string | null; model: string | null; hours: number; sessions: number; utilization: number }[];
  console_types: { name: string; revenue: number; hours: number; sessions: number; utilization: number | null }[];
  gamers: {
    new: number;
    returning: number;
    frequency: { bucket: string; gamers: number }[];
    acquisition: { channel: string; gamers: number }[];
    top: { user_id: number; name: string; spend: number; visits: number; lifetime_visits: number }[];
    lapsed: LapsedGamer[];
    lapsed_total: number;
    repeat_rate: number | null;
    repeat_cohort: number;
    regular_monthly_spend?: number | null;
  };
  fnb: { revenue: number; attach_rate: number | null; top_items: { name: string; revenue: number; qty: number }[] };
  payment_mix: { method: string; amount: number }[];
  reviews: { total: number; average: number; recent: number } | null;
  setup: { active_passes: number | null; active_offers: number | null };
  price_list?: { id: number; name: string; price: number }[];
  insights: Insight[];
  plays: GrowthPlay[];
}

export const ANALYTICS_PERIODS = [7, 30, 90] as const;

export function getOwnerAnalytics(vendorId: number, days: number, fresh = false) {
  return cafeCall<OwnerAnalytics>(`/${vendorId}/analytics?days=${days}${fresh ? "&fresh=1" : ""}`);
}

export function getPageInsights(vendorId: number, page: string) {
  return cafeCall<{ page: string; insights: Insight[] }>(`/${vendorId}/insights?page=${encodeURIComponent(page)}`);
}

export const inr = (value: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value || 0);

export const compactInr = (value: number) => {
  const abs = Math.abs(value || 0);
  if (abs >= 1_00_00_000) return `₹${(value / 1_00_00_000).toFixed(1)}Cr`;
  if (abs >= 1_00_000) return `₹${(value / 1_00_000).toFixed(1)}L`;
  if (abs >= 1_000) return `₹${(value / 1_000).toFixed(1)}k`;
  return `₹${Math.round(value || 0)}`;
};
