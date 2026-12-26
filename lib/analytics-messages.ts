import { inr, OwnerAnalytics } from "./analytics-api";

const first = (name: string) => name.trim().split(/\s+/)[0] || "there";

export const messages = {
  lapsed: (name: string) => `Hi ${first(name)}, we miss you at the cafe! Come play this week, we'd love to see you back.`,
  firstTimer: (name: string) => `Hi ${first(name)}, thanks for playing with us! How was it? Come back this week and bring a friend.`,
  passEnding: (name: string, pass: string, days: number) =>
    `Hi ${first(name)}, your ${pass} ends ${days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`}. Want us to renew it for you?`,
  owed: (name: string, amount: number) => `Hi ${first(name)}, a quick reminder that ${inr(amount)} is pending at the cafe. You can pay by UPI or at the desk. Thank you!`,
};

const signed = (value: number | null) => (value === null ? "" : ` (${value >= 0 ? "+" : ""}${value}%)`);

/** The period as a short text an owner can send to a partner or keep on WhatsApp. */
export function reportText(data: OwnerAnalytics) {
  const { kpis: k, period, hours, money } = data;
  const best = data.series.reduce((a, b) => (b.revenue > a.revenue ? b : a), data.series[0]);
  const type = data.console_types.find((t) => t.revenue > 0);
  return [
    `*Cafe report, last ${period.days} days*`,
    `Sales: ${inr(k.revenue)}${signed(k.revenue_change)}`,
    `Gaming ${inr(k.gaming_revenue)}, food & drinks ${inr(k.fnb_revenue)}`,
    `Visits: ${k.visits}${signed(k.visits_change)}, ${inr(k.avg_spend_per_visit)} each`,
    `Gamers: ${k.gamers} (${k.new_gamers} new)`,
    `Stations busy: ${k.utilization}%`,
    best && best.revenue > 0 ? `Best day: ${best.weekday}, ${best.label} with ${inr(best.revenue)}` : "",
    hours?.busiest[0] ? `Busiest: ${hours.busiest[0].day} ${hours.busiest[0].window}` : "",
    type ? `Top earner: ${type.label || type.name}, ${inr(type.revenue)}` : "",
    money && money.to_collect.total > 0 ? `Still to collect: ${inr(money.to_collect.total)}` : "",
  ].filter(Boolean).join("\n");
}
