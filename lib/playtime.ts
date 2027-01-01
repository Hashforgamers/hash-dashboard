import { cafeCall } from "@/lib/cafe-api";

export interface PlaytimeReport {
  from: string;
  to: string;
  generated_at: string;
  total_minutes: number;
  total_sessions: number;
  days: { date: string; minutes: number; sessions: number }[];
  /** `days` holds minutes, in the same order as the report's days. */
  consoles: { id: number | null; name: string; type: string | null; minutes: number; sessions: number; days: number[] }[];
  /** Who played. An older server fills this only for a single day, without the optional fields. */
  sessions: {
    console: string; gamer: string; start: string; end: string; minutes: number;
    console_id?: number | null; user_id?: number | null; group?: boolean;
    /** Rupees; null when there is no booking bill, as with scan and play. */
    bill?: { gaming: number; food: number; unpaid: number } | null;
  }[];
}

/** The server accepts at most this many days in one report. */
export const PLAYTIME_MAX_DAYS = 92;

export const getPlaytime = (vendorId: number, from: string, to: string) =>
  cafeCall<PlaytimeReport>(`/${vendorId}/analytics/playtime?from=${from}&to=${to}`);

/** 135 -> "2h 15m" */
export function playTime(minutes: number) {
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  if (!hours) return `${rest}m`;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

const shift = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

/** Today's date at the cafe (India), whatever the computer's clock zone is. */
export const cafeToday = (now = Date.now()) => new Date(now + 330 * 60000).toISOString().slice(0, 10);

export function playtimePresets(today: string) {
  return [
    { label: "Today", from: today, to: today },
    { label: "Yesterday", from: shift(today, -1), to: shift(today, -1) },
    { label: "Last 7 days", from: shift(today, -6), to: today },
    { label: "This month", from: `${today.slice(0, 8)}01`, to: today },
  ];
}

/** What is wrong with the chosen dates, or null. */
export function rangeProblem(from: string, to: string) {
  if (!from || !to) return "Choose both dates.";
  if (from > to) return "The start date must be before the end date.";
  if (shift(from, PLAYTIME_MAX_DAYS - 1) < to) return `Choose ${PLAYTIME_MAX_DAYS} days or less.`;
  return null;
}

/** Rows for Excel: one line per station, one column per day, in hours so they can be added up. */
export function playtimeCsv(report: PlaytimeReport) {
  const hours = (minutes: number) => (minutes / 60).toFixed(2);
  const rows: (string | number)[][] = [
    ["Play time in hours", `${report.from} to ${report.to}`],
    ["Station", "Total hours", "Sessions", ...report.days.map((d) => d.date)],
    ...report.consoles.map((c) => [c.name, hours(c.minutes), c.sessions, ...c.days.map(hours)]),
    ["All stations", hours(report.total_minutes), report.total_sessions, ...report.days.map((d) => hours(d.minutes))],
  ];
  if (report.sessions.length) {
    rows.push([], ["Station", "Gamer", "Start", "End", "Hours", "Gaming (Rs)", "Food & extras (Rs)", "Not paid yet (Rs)"]);
    for (const s of report.sessions) rows.push([s.console, s.gamer, s.start.replace("T", " "), s.end.replace("T", " "), hours(s.minutes), ...(s.bill ? [s.bill.gaming, s.bill.food, s.bill.unpaid] : ["", "", ""])]);
  }
  return rows;
}
