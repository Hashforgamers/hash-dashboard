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
  sessions?: number;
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

export interface Pulse {
  today: { weekday: string; revenue: number; usual_by_now: number | null; usual_total: number | null; yesterday: number };
  week: { revenue: number; last_week_same_point: number; change: number | null };
  month: {
    name: string; revenue: number; last_month_same_point: number; last_month_name: string; last_month_total: number;
    change: number | null; forecast: number | null;
  };
  best_day: { date: string; label: string; revenue: number } | null;
  weeks: { week: string; label: string; revenue: number; current: boolean }[];
}

export interface SalesDrivers {
  total: number; from_visits: number; from_spend: number;
  visits: number; visits_before: number; spend: number; spend_before: number;
  parts: { name: string; change: number }[];
}

export interface OwedBill {
  user_id: number | null; name: string; phone: string | null; amount: number; days: number | null; kind: "bill" | "credit";
}

export interface MoneyReport {
  to_collect: { total: number; gamers: number; bills: number; credit: number; list: OwedBill[] };
  discounts: { total: number; share: number };
  lost: { no_show: { bookings: number; value: number }; cancelled: { bookings: number; value: number } };
  channels: { channel: string; revenue: number; visits: number }[];
  staff: { name: string; sales: number; bills: number; food: number; discount: number; avg_bill: number }[];
}

export interface HourWindow { day: string; window: string; occupancy: number; revenue: number; action: SmartAction | null }

export interface GamerSegment { key: string; label: string; hint: string; gamers: number; lifetime: number; share: number }

export interface CohortRow { month: string; gamers: number; returned: (number | null)[]; partial_index: number | null }

/** Fields marked optional come from the newer hfg-dashboard; the page hides their panels until it is live. */
export interface OwnerAnalytics {
  pulse?: Pulse;
  drivers?: SalesDrivers | null;
  money?: MoneyReport;
  session_lengths?: { bucket: string; sessions: number }[];
  hours?: { value_per_hour: number | null; one_percent_worth: number | null; busiest: HourWindow[]; quietest: HourWindow[] };
  generated_at: string;
  period: { days: number; from: string; to: string; previous_from: string; previous_to: string };
  opening_hours: { opening: string | null; closing: string | null; hours_per_day: number };
  kpis: AnalyticsKpis;
  series: { date: string; label: string; weekday: string; revenue: number; gaming: number; fnb: number; visits: number; new_gamers: number; previous?: number | null }[];
  by_weekday: { day: string; avg_revenue: number }[];
  by_hour: { hour: number; label: string; open: boolean; occupancy: number }[];
  heatmap: { day: string; hours: (number | null)[]; money?: (number | null)[] }[];
  stations: { id: number; name: string; type: string | null; model: string | null; hours: number; sessions: number; utilization: number; revenue?: number; per_hour?: number | null }[];
  console_types: { name: string; label?: string; stations?: number; per_hour?: number | null; revenue: number; hours: number; sessions: number; utilization: number | null }[];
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
    cohorts?: CohortRow[];
    habits?: { days_to_second_visit: number | null; regular_gap_days: number | null };
    segments?: GamerSegment[];
    concentration?: { top10_share: number; half_of_sales_from: number; gamers: number } | null;
    first_timers?: { user_id: number; name: string; phone: string | null; lifetime: number; days_away: number }[];
    first_timers_total?: number;
    passes_ending?: { user_id: number; name: string; phone: string | null; pass_name: string; days_left: number }[];
  };
  fnb: { revenue: number; attach_rate: number | null; per_visit?: number; visits_with_food?: number; top_items: { name: string; revenue: number; qty: number; qty_before?: number }[] };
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
