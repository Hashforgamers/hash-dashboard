import { cafeCall } from "@/lib/cafe-api";
import type { PlaytimeReport } from "@/lib/playtime";

/** One payment or bill. `gaming` and `food` add up to `amount`; refunds are negative. */
export interface SaleLine {
  id: string; date: string; time: string; user_id: number | null; gamer: string;
  amount: number; gaming: number; food: number; discount: number;
  /** As in the payment mix; "unpaid" while the desk still has to collect it. */
  method: string;
  staff: string | null; channel: string | null; type: string | null; type_label: string | null; kind: string;
  booking_id: number | null; lost: "no_show" | "cancelled" | null; lost_value: number;
  /** The gamer really came, and whether their first ever visit is in these dates. */
  came: boolean; first_time?: boolean;
}

export interface ItemLine {
  name: string; category: string; qty: number; revenue: number; date: string; time: string | null;
  user_id: number | null; gamer: string; station: string | null; staff: string | null;
  source: "session" | "desk" | "order" | "return"; booking_id: number | null;
}

export interface SalesReport {
  from: string; to: string; generated_at: string;
  total: number; food: number; visits: number; visits_with_food: number;
  sales: SaleLine[]; items: ItemLine[];
  /** The same items in the same number of days before. */
  before: Record<string, { qty: number; revenue: number }>;
  menu: { name: string; category: string; price: number; stock: number | null; unit: string | null; low: number | null }[];
}

export type PlaySession = PlaytimeReport["sessions"][number];

export const getSales = (vendorId: number, from: string, to: string) =>
  cafeCall<SalesReport>(`/${vendorId}/analytics/sales?from=${from}&to=${to}`);

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const weekdayOf = (iso: string) => WEEKDAYS[new Date(`${iso.slice(0, 10)}T00:00:00Z`).getUTCDay()];

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export interface ItemTotal { name: string; category: string; qty: number; revenue: number; before: number | null; buyers: number; stock: number | null; unit: string | null; low: boolean }

/** What sold, best first. Items returned in full drop out. */
export function itemTotals(report: SalesReport): ItemTotal[] {
  const names: string[] = [];
  for (const i of report.items) if (!names.some((n) => same(n, i.name))) names.push(i.name);
  const hasBefore = Object.keys(report.before).length > 0;
  return names
    .map((name) => {
      const lines = report.items.filter((i) => same(i.name, name));
      const menu = report.menu.find((m) => same(m.name, name));
      const before = Object.entries(report.before).filter(([n]) => same(n, name)).reduce((sum, [, v]) => sum + v.qty, 0);
      return {
        name, category: lines[0].category,
        qty: lines.reduce((sum, i) => sum + i.qty, 0), revenue: lines.reduce((sum, i) => sum + i.revenue, 0),
        before: hasBefore ? before : null, buyers: people(lines).length,
        stock: menu?.stock ?? null, unit: menu?.unit ?? null, low: menu?.stock != null && menu.stock <= (menu.low || 0),
      };
    })
    .filter((i) => i.qty > 0)
    .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty);
}

/** Things on the menu that nobody bought in these dates. */
export const unsold = (report: SalesReport) => {
  const sold = itemTotals(report);
  return report.menu.filter((m) => !sold.some((s) => same(s.name, m.name)));
};

export const isItem = (name: string) => (line: ItemLine) => same(line.name, name);

/** Lines put together per gamer. Walk-ins without an account are told apart by name. */
export function people<T extends { user_id: number | null; gamer: string }>(lines: T[]) {
  const groups = new Map<string, { user_id: number | null; gamer: string; lines: T[] }>();
  for (const line of lines) {
    const key = line.user_id ? `u${line.user_id}` : `n${line.gamer.trim().toLowerCase()}`;
    const group = groups.get(key) || { user_id: line.user_id, gamer: line.gamer, lines: [] };
    group.lines.push(line);
    groups.set(key, group);
  }
  return Array.from(groups.values());
}

/** Was this session being played on that weekday ("Mon" or "Monday") during any of these hours (0-23)? */
export function playedAt(session: Pick<PlaySession, "start" | "end">, weekday: string, hours: number[]) {
  const end = Date.parse(`${session.end}:00Z`);
  for (let t = Math.floor(Date.parse(`${session.start}:00Z`) / 3600000) * 3600000; t < end; t += 3600000) {
    const at = new Date(t);
    if (WEEKDAYS[at.getUTCDay()] === weekday.slice(0, 3) && hours.includes(at.getUTCHours())) return true;
  }
  return false;
}

/** "6 PM–9 PM" -> [18, 19, 20]; empty when it can't be read. */
export function windowHours(window: string) {
  const ends = Array.from(window.matchAll(/(\d{1,2})\s*(AM|PM)/gi)).map((m) => (Number(m[1]) % 12) + (m[2].toUpperCase() === "PM" ? 12 : 0));
  if (ends.length !== 2) return [];
  return Array.from({ length: (ends[1] - ends[0] + 24) % 24 || 24 }, (_, i) => (ends[0] + i) % 24);
}

/** Every day from first to last with its total, so quiet days show as gaps. */
export function perDay<T>(from: string, to: string, lines: T[], date: (line: T) => string, value: (line: T) => number) {
  const totals = new Map<string, number>();
  for (const line of lines) totals.set(date(line), (totals.get(date(line)) || 0) + value(line));
  const days: { date: string; label: string; value: number }[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86400000) {
    const iso = new Date(t).toISOString().slice(0, 10);
    days.push({ date: iso, label: new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }), value: totals.get(iso) || 0 });
  }
  return days;
}
