/** The question a cafe answers when its plan is no longer sold. Sent by GET /subscription/status. */
import {CYCLES, money, type Cycle} from "@/lib/plans";

export type PlanNotice = {
  package_code: string; package_name: string;
  /** The cafe may stay on it. When false the plan is withdrawn and a new one must be chosen. */
  can_keep: boolean;
  /** The cafe already said it wants to stay. */
  kept: boolean;
  recurring_paise: number; billing_cycle?: Cycle | null; autopay: boolean; renews_at: string;
};

const SNOOZE_MS = 24 * 60 * 60 * 1000;
export const snoozeKey = (vendorId: number, notice: PlanNotice) => `plan_notice_later:${vendorId}:${notice.package_code}:${notice.can_keep ? "keep" : "choose"}`;

export const noticeDate = (value: string) => new Date(value).toLocaleDateString("en-IN", {day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata"});

/** Ask unless it was answered, or put off during the last day. */
export function shouldAsk(notice: PlanNotice | null | undefined, snoozedAt: string | null, now = Date.now()) {
  if (!notice || notice.kept) return false;
  const at = Number(snoozedAt || 0);
  return !(at > 0 && now - at < SNOOZE_MS);
}

export function noticeText(notice: PlanNotice) {
  const day = noticeDate(notice.renews_at);
  const price = `${money(notice.recurring_paise / 100)} every ${(CYCLES[notice.billing_cycle || "monthly"] || CYCLES.monthly).per}`;
  if (notice.can_keep) {
    return {
      title: `${notice.package_name} is no longer sold. How do you want to continue?`,
      body: `You can stay on ${notice.package_name} at ${price}, or move to one of the new plans.`,
      after: notice.autopay ? `If you do nothing, autopay renews ${notice.package_name} on ${day}.` : `Your plan is paid until ${day}. Autopay is off, so renew before then to keep working.`,
    };
  }
  return {
    title: `${notice.package_name} has been discontinued`,
    body: "Choose one of the current plans to continue with Hash.",
    after: notice.autopay
      ? `Autopay still deducts ${price} on ${day}, until you move to a new plan or turn it off.`
      : `Your plan works until ${day}. After that the dashboard locks until you choose a new plan.`,
  };
}
