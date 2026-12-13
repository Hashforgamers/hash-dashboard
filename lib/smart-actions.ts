import axios from "axios";
import { DASHBOARD_URL } from "@/src/config/env";
import { creditAuthHeaders } from "@/lib/credit-auth";

/** One console type an offer can apply to, with its normal price. */
export interface OfferConsole {
  id: number;
  name: string;
  price: number;
  selected: boolean;
}

interface OfferBase {
  type: "offer";
  label: string;
  name: string;
  description: string;
  discount_pct: number;
  consoles: OfferConsole[];
}

/** Repeats every week on one weekday, between two IST clock times. */
export interface WeeklyOfferAction extends OfferBase {
  schedule: "weekly";
  weekday: number; // 0 = Monday
  weekday_label: string;
  weeks: number;
  start: string; // "HH:MM"
  end: string;
  window: string; // "10 AM–1 PM"
}

/** One continuous offer from today for `days` days. */
export interface RangeOfferAction extends OfferBase {
  schedule: "range";
  days: number;
}

export type OfferAction = WeeklyOfferAction | RangeOfferAction;

export interface PassAction {
  type: "pass";
  label: string;
  name: string;
  pass_mode: "date_based";
  days_valid: number;
  price: number;
  description: string;
  based_on?: string;
  hour_option?: { name: string; total_hours: number; days_valid: number; price: number | null };
}

export type SmartAction = OfferAction | PassAction;

export const SMART_ACTION_EVENT = "hash:smart-action-created";

/** Tell open pages (offers list, passes list, analytics, tips) that something was created. */
export function announceCreated(type: SmartAction["type"]) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(SMART_ACTION_EVENT, { detail: { type } }));
}

export interface OfferWindow {
  start_date: string;
  start_time: string;
  end_date: string;
  end_time: string;
  label: string;
}

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

/** Today's date and hour in IST, as a UTC-midnight Date plus the hour (offers are stored in IST). */
export function istNow(now = new Date()) {
  const ist = new Date(now.getTime() + 330 * 60_000);
  const day = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()));
  return { day, hour: ist.getUTCHours(), minute: ist.getUTCMinutes() };
}

const shortDate = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

/** The dated windows an offer action will create. */
export function offerWindows(action: OfferAction, opts: { weeks?: number; days?: number } = {}, now = new Date()): OfferWindow[] {
  const { day, hour } = istNow(now);
  if (action.schedule === "range") {
    const days = Math.max(1, opts.days ?? action.days);
    const end = addDays(day, days - 1);
    return [{ start_date: iso(day), start_time: "00:00", end_date: iso(end), end_time: "23:59", label: `${shortDate(day)} – ${shortDate(end)}` }];
  }
  const weeks = Math.max(1, opts.weeks ?? action.weeks);
  const startHour = parseInt(action.start.slice(0, 2), 10);
  const todayWd = (day.getUTCDay() + 6) % 7; // Monday = 0
  let offset = (action.weekday - todayWd + 7) % 7;
  if (offset === 0 && hour >= startHour) offset = 7;
  const toMidnight = action.end === "00:00";
  const overnight = !toMidnight && action.end <= action.start;
  return Array.from({ length: weeks }, (_, i) => {
    const date = addDays(day, offset + i * 7);
    return {
      start_date: iso(date),
      start_time: action.start,
      end_date: iso(overnight ? addDays(date, 1) : date),
      end_time: toMidnight ? "23:59" : action.end,
      label: shortDate(date),
    };
  });
}

export const discounted = (price: number, pct: number) => Math.max(1, Math.round(price * (1 - pct / 100)));

export interface CreateResult {
  created: number;
  skipped: { what: string; reason: string }[];
}

function apiError(body: any, fallback: string) {
  return String(body?.message || body?.error || fallback);
}

export async function createOffers(
  vendorId: number,
  action: OfferAction,
  draft: { name: string; discount_pct: number; consoleIds: number[]; weeks?: number; days?: number },
  onProgress?: (done: number, total: number) => void,
): Promise<CreateResult> {
  const windows = offerWindows(action, { weeks: draft.weeks, days: draft.days });
  const consoles = action.consoles.filter((c) => draft.consoleIds.includes(c.id));
  const jobs = consoles.flatMap((c) => windows.map((w) => ({ c, w })));
  const result: CreateResult = { created: 0, skipped: [] };
  let done = 0;
  for (const { c, w } of jobs) {
    try {
      const response = await fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/pricing-offers`, {
        method: "POST",
        headers: creditAuthHeaders(),
        body: JSON.stringify({
          available_game_id: c.id,
          offered_price: discounted(c.price, draft.discount_pct),
          start_date: w.start_date,
          start_time: w.start_time,
          end_date: w.end_date,
          end_time: w.end_time,
          offer_name: draft.name.slice(0, 100),
          offer_description: action.description.slice(0, 255),
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || body?.success === false) throw new Error(apiError(body, `Error ${response.status}`));
      result.created += 1;
    } catch (error: any) {
      result.skipped.push({ what: `${c.name}, ${w.label}`, reason: error?.message || "Could not create" });
    }
    done += 1;
    onProgress?.(done, jobs.length);
  }
  return result;
}

export async function createPass(
  vendorId: number,
  draft: { name: string; price: number; days_valid: number; description?: string; pass_mode: "date_based" | "hour_based"; total_hours?: number },
): Promise<void> {
  try {
    await axios.post(
      `${DASHBOARD_URL}/api/vendor/${vendorId}/passes`,
      {
        name: draft.name,
        price: draft.price,
        pass_mode: draft.pass_mode,
        days_valid: draft.days_valid,
        description: draft.description || null,
        ...(draft.pass_mode === "hour_based" ? { total_hours: draft.total_hours, hour_calculation_mode: "actual_duration" } : {}),
      },
      { headers: creditAuthHeaders() },
    );
  } catch (error: any) {
    throw new Error(apiError(error?.response?.data, "Could not create the pass."));
  }
}
