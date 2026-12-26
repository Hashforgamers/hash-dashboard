import { formatClock, formatMinutes, parseClockMinutes, type TimeFormat } from "@/lib/time-format";
import { WEEKDAYS } from "@/lib/operating-hours";

/** One row of `operatingHours` from GET /api/vendor/:id/dashboard. */
export type HoursRow = { day?: string; open?: string; close?: string; slotDurationMinutes?: number | null; isEnabled?: boolean };

const DAY_LABEL = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY = 1440;

type Window = { open: number; length: number; row: HoursRow } | null;

/** Opening window of each day, Monday first. Null when closed or when no times are saved. */
function windows(rows: HoursRow[] | null | undefined): Window[] {
  return WEEKDAYS.map((day) => {
    const row = (rows || []).find((r) => String(r?.day || "").trim().toLowerCase().slice(0, 3) === day);
    const open = parseClockMinutes(row?.open), close = parseClockMinutes(row?.close);
    if (!row?.isEnabled || open === null || close === null) return null;
    // Same opening and closing time means open 24 hours; closing before opening runs past midnight.
    return { open: open % DAY, length: (close - open + DAY) % DAY || DAY, row };
  });
}

/** Weekday (Monday = 0) and minutes since midnight in India, whatever the computer's time zone. */
export function indiaNow(date = new Date()): { day: number; minutes: number } {
  const ist = new Date(date.getTime() + 330 * 60_000);
  return { day: (ist.getUTCDay() + 6) % 7, minutes: ist.getUTCHours() * 60 + ist.getUTCMinutes() };
}

/** "Open now · until 2:00 AM", worked out from the saved hours. Null when no hours are saved. */
export function openStatus(rows: HoursRow[] | null | undefined, now: { day: number; minutes: number }, format: TimeFormat): { open: boolean; label: string; detail: string } | null {
  const week = windows(rows);
  if (!week.some(Boolean)) return null;
  const today = week[now.day], yesterday = week[(now.day + 6) % 7];
  const current = today && now.minutes >= today.open && now.minutes < today.open + today.length ? today
    : yesterday && now.minutes + DAY < yesterday.open + yesterday.length ? yesterday : null;
  if (current) {
    return { open: true, label: "Open now", detail: current.length === DAY ? "24 hours" : `until ${formatMinutes(current.open + current.length, format)}` };
  }
  for (let ahead = 0; ahead <= 7; ahead++) {
    const next = week[(now.day + ahead) % 7];
    if (!next || (ahead === 0 && next.open <= now.minutes)) continue;
    const when = ahead === 0 ? "" : ahead === 1 ? "tomorrow " : `${DAY_LABEL[(now.day + ahead) % 7]} `;
    return { open: false, label: "Closed now", detail: `opens ${when}${formatMinutes(next.open, format)}` };
  }
  return null;
}

/** "Every day 10:00 AM – 2:00 AM" or "Mon–Fri …, Sat–Sun …". Empty when no hours are saved. */
export function weeklyHours(rows: HoursRow[] | null | undefined, format: TimeFormat = "12h"): string {
  const text = windows(rows).map((w) => (!w ? "" : w.length === DAY ? "24 hours" : `${formatClock(w.row.open, format)} – ${formatClock(w.row.close, format)}`));
  if (text.every((t) => t && t === text[0])) return text[0] === "24 hours" ? "Open 24 hours, every day" : `Every day ${text[0]}`;
  const groups: string[] = [];
  for (let from = 0; from < 7; ) {
    let to = from;
    while (to < 6 && text[to + 1] === text[from]) to++;
    if (text[from]) groups.push(`${DAY_LABEL[from]}${to > from ? `–${DAY_LABEL[to]}` : ""} ${text[from]}`);
    from = to + 1;
  }
  return groups.join(", ");
}

/** Slot length in minutes when it is the same on every open day, otherwise null. */
export function slotMinutes(rows: HoursRow[] | null | undefined): number | null {
  const lengths = new Set(windows(rows).filter(Boolean).map((w) => Number(w!.row.slotDurationMinutes) || 0));
  const [only] = [...lengths];
  return lengths.size === 1 && only > 0 ? only : null;
}

/** "6 PC, 2 PlayStation", most common first. */
export function stationSummary(names: string[]): string {
  const counts = new Map<string, number>();
  names.filter(Boolean).forEach((name) => counts.set(name, (counts.get(name) || 0) + 1));
  return [...counts].sort((a, b) => b[1] - a[1]).map(([name, n]) => `${n} ${name}`).join(", ");
}

/** "From ₹60 for 30 min", from the base slot prices (zero means not set). */
export function priceFrom(prices: number[], minutes: number | null): string {
  const set = prices.filter((p) => Number.isFinite(p) && p > 0);
  if (!set.length) return "";
  const span = !minutes ? "per slot" : minutes % 60 ? `for ${minutes} min` : `for ${minutes / 60} hour${minutes === 60 ? "" : "s"}`;
  return `From ₹${Math.min(...set).toLocaleString("en-IN")} ${span}`;
}

export type CafeFacts = { name: string; address: string; hours: string; stations: string; price: string };

/** The ready-made message. The link is added separately, because Facebook, X and Telegram take it on its own. */
export function shareMessage({ name, address, hours, stations, price }: CafeFacts): string {
  return [
    `🎮 Book your gaming slot at ${name}`,
    "",
    stations && `🕹️ ${stations}`,
    price && `💸 ${price}`,
    hours && `🕒 ${hours}`,
    address && `📍 ${address}`,
  ].filter((line, i) => line || i === 1).join("\n").trim();
}

export type ShareChannel = "whatsapp" | "facebook" | "x" | "telegram" | "email";

/** The app or website that opens with the message filled in. The cafe picks who gets it there. */
export function shareHref(channel: ShareChannel, { name, text, url }: { name: string; text: string; url: string }): string {
  const q = (params: Record<string, string>) => Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
  switch (channel) {
    case "whatsapp": return `https://wa.me/?${q({ text: `${text}\n\nBook here: ${url}` })}`;
    // Facebook ignores any text sent along and shows the page's own preview.
    case "facebook": return `https://www.facebook.com/sharer/sharer.php?${q({ u: url })}`;
    // X cuts posts at 280 characters, so it gets the first line only.
    case "x": return `https://twitter.com/intent/tweet?${q({ text: text.split("\n")[0], url })}`;
    case "telegram": return `https://t.me/share/url?${q({ url, text })}`;
    case "email": return `mailto:?${q({ subject: `Book a gaming slot at ${name}`, body: `${text}\n\nBook here: ${url}` })}`;
  }
}

/** A first "About" text the cafe can edit. Prices and hours are left out: the page shows them already, and they change. */
export function aboutDraft({ name, stations }: { name: string; stations: string }): string {
  const list = stations.replace(/, ([^,]*)$/, " and $1");
  return `${name} is a gaming café${list ? ` with ${list}` : ""}. Come and play solo or bring your friends. Book your slot online before you visit.`.slice(0, 400);
}
