import { checkoutButtonClass, releaseButtonClass, retryButtonClass } from "./live-session-actions";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";
import { isFlexBooking } from "@/lib/flex-booking";
import { badgeVariants } from "@/components/ui/badge";
import { LiveSessionTiming } from "./live-session-timing";
import { httpJson } from "@/lib/http-client";
import { creditAuthHeaders } from "@/lib/credit-auth";
import { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { LiveSessionDue } from "./live-session-due";
import { Search, Gamepad2, Monitor, Headset, Loader2, RefreshCw, UtensilsCrossed, Plus, ChevronDown, ChevronUp, Phone, Mail, ReceiptText, Power } from "lucide-react";
import { cafeIdFromToken } from "@/lib/cafe-id";
import { BOOKING_URL, DASHBOARD_URL } from "@/src/config/env";
import { mergeConsecutiveBookings, unpaidPcRun } from "@/app/utils/slot-utils";
import QrLiveSessions from "./qr-live-sessions";
import { PcConfirmation, usePcConfirmations } from './pc-confirmation';
import { StartOnPcs, usePcStarts } from './pc-start';
import { sessionConsoleIds } from '@/lib/pc-start';
import { WholePcSwitch, useWholePc } from './whole-pc';
import { SectionSkeleton } from '@/components/ui/section-skeleton';
import ExtraBookingOverlay from "./extraBookingOverlay";
import MealDetailsModal from "./mealsDetailmodal";
import { useStationLabels } from "@/app/hooks/useStationLabels";
import { useSocket } from "../context/SocketContext";
import { useTimeFormat } from "@/app/hooks/useTimeFormat";
import { BookingQuickView } from "./booking-quick-view";

// Keep all your existing helper functions unchanged
const formatTime = (seconds: number) => {
  if (isNaN(seconds) || seconds < 0) return "00:00:00";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  return `${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
};

const IST_OFFSET_MINUTES = 330; // +05:30
const IST_OFFSET_MS = IST_OFFSET_MINUTES * 60 * 1000;

const getIstDateKey = (dateInput: string): string | null => {
  const raw = String(dateInput || "").trim();
  if (!raw) return null;

  const dashed = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dashed) return `${dashed[1]}-${dashed[2]}-${dashed[3]}`;

  const compact = raw.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (compact) return `${compact[1]}-${compact[2]}-${compact[3]}`;

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(parsed);
};

const parseTwelveHourTime = (timeInput: string) => {
  const [time, modifierRaw] = String(timeInput || "").trim().split(" ");
  const [hoursRaw, minutesRaw] = (time || "0:0").split(":");
  const hours = Number(hoursRaw || 0);
  const minutes = Number(minutesRaw || 0);
  const modifier = String(modifierRaw || "").toUpperCase();
  let adjustedHours = hours;
  if (modifier === "PM" && hours < 12) adjustedHours += 12;
  if (modifier === "AM" && hours === 12) adjustedHours = 0;
  return {
    hours: Math.max(0, Math.min(23, adjustedHours)),
    minutes: Math.max(0, Math.min(59, minutes)),
  };
};

// One live row. Two gamers on two PCs share a slot id, so that alone would give
// both rows the first one's clock.
const liveRowKey = (row: any): string =>
  `${row?.bookingId || row?.bookId || row?.slotId}-${row?.consoleId || row?.consoleNumber || ""}`;

const calculateElapsedTime = (startTime: string, date: string) => {
  if (!startTime) return 0;
  const dateKey = getIstDateKey(date);
  if (!dateKey) return 0;
  const [year, month, day] = dateKey.split("-").map(Number);
  const parsed = parseTwelveHourTime(startTime);
  const startUtcMs = Date.UTC(year, month - 1, day, parsed.hours, parsed.minutes, 0) - IST_OFFSET_MS;
  return Math.max(Math.floor((Date.now() - startUtcMs) / 1000), 0);
};

const calculateExtraTime = (endTime: string, date: string, startTime = "") => {
  if (!endTime) return 0;
  const dateKey = getIstDateKey(date);
  if (!dateKey) return 0;
  const [year, month, day] = dateKey.split("-").map(Number);
  const parsed = parseTwelveHourTime(endTime);
  let endUtcMs = Date.UTC(year, month - 1, day, parsed.hours, parsed.minutes, 0) - IST_OFFSET_MS;
  // The date is the start's: an 11:40 PM - 1:40 AM session ends the next day.
  const start = parseTwelveHourTime(startTime);
  if (startTime && parsed.hours * 60 + parsed.minutes <= start.hours * 60 + start.minutes) endUtcMs += 24 * 60 * 60 * 1000;
  return Math.max(Math.floor((Date.now() - endUtcMs) / 1000), 0);
};

// A kiosk session's clock stops when it ends or reaches its stop time, so the
// row cannot keep showing growing "Extra time" for play that was not billed.
const runtimeNow = (runtime: { ended_at?: string | null; stop_at?: string | null } | null | undefined) => {
  const now = Date.now();
  const ended = runtime?.ended_at ? Date.parse(runtime.ended_at) : NaN;
  if (Number.isFinite(ended)) return Math.min(now, ended);
  const stop = runtime?.stop_at ? Date.parse(runtime.stop_at) : NaN;
  return Number.isFinite(stop) ? Math.min(now, stop) : now;
};

// Matches the server: past this, check out asks when play really ended.
const STALE_OVERTIME_SECONDS = 3 * 3600;

// The status cell's one muted line under the pill: what the desk should know,
// in a few words, never cut off.
const liveStatusDetail = (booking: any, extraSeconds: number): string => {
  const bills = booking?.billBookingIds?.length || 1;
  const parts: string[] = [];
  if (booking?.consoleConflict) parts.push("Another session is on this PC");
  if (booking?.awaitingPayment) parts.push(bills > 1 ? `${bills} bookings, one bill` : "Session ended");
  else if (booking?.paymentDue) parts.push(`${bills} bookings, one bill`);
  if (extraSeconds > STALE_OVERTIME_SECONDS) parts.push(`Ended ${Math.floor(extraSeconds / 3600)}h ago`);
  return parts.join(" · ");
};

// Every station shows its standard label ("PC 03"); the machine name ("HASHPC01")
// is kept as consoleModel for secondary text. Two live rows on one console are flagged.
const labelLiveConsoles = (rows: any[], labelFor: (id: unknown, fallback?: string) => string = (_id, f = "") => f) => {
  const live = rows.filter((row) => !row.awaitingPayment);
  const idsByLabel = new Map<string, Set<string>>();
  const rowsByConsole = new Map<string, number>();
  for (const row of live) {
    const label = String(row.consoleType || "");
    const id = row.consoleId == null ? "" : String(row.consoleId);
    if (!label || !id) continue;
    if (!idsByLabel.has(label)) idsByLabel.set(label, new Set());
    idsByLabel.get(label)!.add(id);
    rowsByConsole.set(id, (rowsByConsole.get(id) || 0) + 1);
  }
  return rows.map((row) => {
    if (row.awaitingPayment) return row;
    const label = String(row.consoleType || "");
    const id = row.consoleId == null ? "" : String(row.consoleId);
    if (!label || !id) return row;
    const next = { ...row, consoleModel: label };
    const standard = labelFor(id, "");
    if (standard) next.consoleType = standard;
    else if ((idsByLabel.get(label)?.size || 0) > 1) {
      const code = String(row.consoleCode || row.consoleNumber || "").trim();
      next.consoleType = `${label} (${code && code !== label && code !== id ? code : `ID ${id}`})`;
    }
    if ((rowsByConsole.get(id) || 0) > 1) next.consoleConflict = true;
    return next;
  });
};

const calculateDuration = (startTime: string, endTime: string) => {
  if (!startTime || !endTime) return 0;
  const parseTimeToMinutes = (timeStr: string) => {
    const normalized = String(timeStr || "").trim();
    if (!normalized) return 0;
    const [time, modifierRaw] = normalized.split(" ");
    const [rawHours, rawMinutes] = (time || "0:0").split(":");
    let hours = Number(rawHours || 0);
    const minutes = Number(rawMinutes || 0);
    const modifier = String(modifierRaw || "").toUpperCase();
    if (modifier === "PM" && hours < 12) hours += 12;
    if (modifier === "AM" && hours === 12) hours = 0;
    return hours * 60 + minutes;
  };
  const startMinutes = parseTimeToMinutes(startTime);
  const endMinutes = parseTimeToMinutes(endTime);
  const diffMinutes = endMinutes - startMinutes;
  return (diffMinutes >= 0 ? diffMinutes : diffMinutes + 24 * 60) * 60;
};

const calculateExtraAmount = (extraSeconds: number, ratePerHour = 1) => {
  const extraHours = extraSeconds / 3600;
  return Math.ceil(extraHours * ratePerHour);
};

const getSafeBookingStartTime = (timeValue: any): string => {
  if (typeof timeValue === "string") {
    return timeValue.split(" - ")[0]?.trim() || "00:00";
  }
  if (Array.isArray(timeValue)) {
    const first = timeValue[0];
    return typeof first === "string" ? first.trim() || "00:00" : "00:00";
  }
  if (timeValue && typeof timeValue === "object") {
    const startCandidate =
      timeValue.start ||
      timeValue.start_time ||
      timeValue.from ||
      timeValue.begin ||
      "";
    return String(startCandidate || "").trim() || "00:00";
  }
  return "00:00";
};

const formatHistoryDateLabel = (dateInput: any) => {
  if (!dateInput) return "Date not available";
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return String(dateInput);
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
};

const normalizeStatusValue = (value: unknown) =>
  String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[\s-]+/g, "_");

const normalizeHistoryStatus = (booking: any) => {
  const sessionOutcome = normalizeStatusValue(booking?.sessionOutcome);
  if (sessionOutcome && ["played", "no_show", "not_played"].includes(sessionOutcome)) {
    return sessionOutcome;
  }
  const lifecycle = String(booking?.lifecycleStatus || "").toLowerCase().trim();
  if (lifecycle && !["upcoming", "current"].includes(lifecycle)) {
    return lifecycle;
  }
  const record = booking?.bookingRecordStatus;
  if (typeof record === "string") {
    const normalized = record.toLowerCase().trim();
    if (normalized && !["true", "false"].includes(normalized)) return normalized;
  }
  const status = booking?.status;
  if (typeof status === "string") {
    const normalized = status.toLowerCase().trim();
    if (normalized && !["true", "false", "active"].includes(normalized)) return normalized;
  }
  return "completed";
};

type HistoryOutcome = "played" | "no_show" | "not_played";

const getHistoryOutcome = (status: string): HistoryOutcome => {
  const value = normalizeStatusValue(status);
  if (
    ["no_show", "noshow", "discarded", "absent", "missed", "dnf_no_show"].includes(value)
  ) {
    return "no_show";
  }
  if (
    [
      "cancelled",
      "canceled",
      "rejected",
      "verification_failed",
      "payment_failed",
      "failed",
      "expired",
      "void",
      "declined",
      "refunded",
      "not_played",
    ].includes(value)
  ) {
    return "not_played";
  }
  return "played";
};

const historyStatusChipClass = (status: string) => {
  const outcome = getHistoryOutcome(status);
  if (outcome === "not_played") return "border-red-400/40 bg-red-500/15 text-red-200";
  if (outcome === "no_show") {
    return "border-amber-400/40 bg-amber-500/15 text-amber-200";
  }
  return "border-emerald-400/40 bg-emerald-500/15 text-emerald-200";
};

const historyStatusLabel = (status: string, booking?: any) => {
  const serverLabel = String(booking?.sessionOutcomeLabel || "").trim();
  const serverReason = String(booking?.sessionOutcomeReason || "").trim();
  if (serverLabel) {
    if (serverLabel.toLowerCase() === "not played" && serverReason && serverReason.toLowerCase() !== "not played") {
      return `Not Played (${serverReason})`;
    }
    return serverLabel;
  }
  const value = normalizeStatusValue(status);
  const outcome = getHistoryOutcome(status);
  if (outcome === "played") return "Played";
  if (outcome === "no_show") return "No Show";

  // Preserve reason clarity for operations while keeping a stable top-level outcome.
  if (value === "cancelled" || value === "canceled") return "Not Played (Cancelled)";
  if (value === "rejected") return "Not Played (Rejected)";
  if (value === "verification_failed" || value === "payment_failed") return "Not Played (Payment Failed)";
  return "Not Played";
};

const getConsoleVisual = (consoleType: string) => {
  const value = String(consoleType || "").toLowerCase();
  if (value.includes("ps") || value.includes("playstation") || value.includes("sony")) {
    return { icon: Gamepad2, className: "text-primary" };
  }
  if (value.includes("xbox") || value.includes("microsoft")) {
    return { icon: Gamepad2, className: "text-emerald-500" };
  }
  if (value.includes("vr") || value.includes("virtual")) {
    return { icon: Headset, className: "text-purple-400" };
  }
  if (value.includes("pc") || value.includes("computer") || value.includes("desktop")) {
    return { icon: Monitor, className: "text-primary" };
  }
  return { icon: Monitor, className: "text-muted-foreground" };
};

const getBookingPhone = (booking: any): string => {
  const raw =
    booking?.customer_phone ||
    booking?.phone ||
    booking?.phone_number ||
    booking?.user_phone ||
    booking?.contactNumber ||
    booking?.contact_number ||
    booking?.customer?.phone ||
    booking?.user?.phone ||
    booking?.customerPhone ||
    "";
  return String(raw || "").trim();
};

const getBookingEmail = (booking: any): string => {
  const raw =
    booking?.customer_email ||
    booking?.email ||
    booking?.user_email ||
    booking?.contact_email ||
    booking?.customer?.email ||
    booking?.user?.email ||
    "";
  return String(raw || "").trim();
};

const formatTo12Hour = (hours24: number, minutes: number): string => {
  const boundedHours = Math.max(0, Math.min(23, Number(hours24 || 0)));
  const boundedMinutes = Math.max(0, Math.min(59, Number(minutes || 0)));
  const period = boundedHours >= 12 ? "PM" : "AM";
  const hour12 = boundedHours % 12 || 12;
  return `${hour12}:${String(boundedMinutes).padStart(2, "0")} ${period}`;
};

const normalizeDisplayTime = (value: any): string => {
  const raw = String(value || "").trim();
  if (!raw) return "";

  const twelveHour = raw.match(/^(\d{1,2}):(\d{2})\s*([APap][Mm])$/);
  if (twelveHour) {
    const hours = Number(twelveHour[1]);
    const minutes = Number(twelveHour[2]);
    const period = twelveHour[3].toUpperCase();
    const normalizedHours = hours % 12 || 12;
    return `${normalizedHours}:${String(minutes).padStart(2, "0")} ${period}`;
  }

  const plainTime = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (plainTime) {
    return formatTo12Hour(Number(plainTime[1]), Number(plainTime[2]));
  }

  const isoTime = raw.match(/T(\d{2}):(\d{2})(?::\d{2})?/);
  if (isoTime) {
    return formatTo12Hour(Number(isoTime[1]), Number(isoTime[2]));
  }

  return raw;
};

const extractTimeRange = (value: any): { start: string; end: string } => {
  const raw = String(value || "").trim();
  if (!raw) return { start: "", end: "" };
  const parts = raw.split(/\s*-\s*/);
  if (parts.length < 2) return { start: "", end: "" };
  return {
    start: normalizeDisplayTime(parts[0]),
    end: normalizeDisplayTime(parts[1]),
  };
};

const resolveBookingIdRaw = (slot: any): any => {
  const direct =
    slot?.bookingId ??
    slot?.bookId ??
    slot?.booking_id ??
    slot?.book_id ??
    slot?.booking?.id ??
    slot?.booking?.booking_id ??
    slot?.id;
  if (direct !== null && direct !== undefined && String(direct).trim() !== "") return direct;

  const nested = Array.isArray(slot?.bookings) ? slot.bookings : [];
  for (const row of nested) {
    const nestedId =
      row?.bookingId ??
      row?.bookId ??
      row?.booking_id ??
      row?.book_id ??
      row?.booking?.id ??
      row?.booking?.booking_id ??
      row?.id;
    if (nestedId !== null && nestedId !== undefined && String(nestedId).trim() !== "") return nestedId;
  }

  return null;
};

const getBookingIdString = (slot: any): string => {
  const bookingId = resolveBookingIdRaw(slot);
  return bookingId === null || bookingId === undefined ? "" : String(bookingId).trim();
};

// Closed, unpaid sessions of one gamer are paid together: one row, one bill.
const slotBookingIds = (slot: any): number[] => Array.from(new Set(
  [slot, ...(Array.isArray(slot?.bookings) ? slot.bookings : [])]
    .map((b: any) => Number(b?.bookingId || b?.bookId || b?.booking_id))
    .filter((n: number) => Number.isFinite(n) && n > 0)
));

// One row and one bill per gamer: a gamer's closed, unpaid sessions join the
// session they are still playing (or each other when nothing is live), so the
// desk never sees the same gamer twice or collects only part of the total.
// Live sessions on different PCs stay separate rows; each frees its own PC.
const groupAwaitingPayment = (slots: any[]) => {
  const gamerKey = (slot: any) => {
    const key = slot?.userId ?? slot?.user_id ?? slot?.username;
    return key == null || key === "" ? "" : String(key);
  };
  const rows = slots.map((slot) => {
    const ids = slotBookingIds(slot);
    return slot?.awaitingPayment
      ? { ...slot, billBookingIds: ids, awaitingBookingIds: ids }
      : { ...slot, billBookingIds: ids };
  });
  const owner = new Map<string, any>();
  for (const row of rows) {
    const key = gamerKey(row);
    if (key && !row.awaitingPayment && !owner.has(key)) owner.set(key, row);
  }
  const out: any[] = [];
  for (const row of rows) {
    const key = gamerKey(row);
    if (!row.awaitingPayment || !key) { out.push(row); continue; }
    const target = owner.get(key);
    if (!target) { owner.set(key, row); out.push(row); continue; }
    // Folding would drop this row's own unpaid PC time from the bill.
    const pcRun = unpaidPcRun(row);
    if (pcRun && pcRun !== unpaidPcRun(target)) { out.push(row); continue; }
    for (const id of row.billBookingIds) if (!target.billBookingIds.includes(id)) target.billBookingIds.push(id);
    target.awaitingBookingIds = Array.from(new Set([...(target.awaitingBookingIds || []), ...row.awaitingBookingIds]));
    target.hasMeals = Boolean(target.hasMeals || row.hasMeals);
    if (target.awaitingPayment) {
      const consoles = new Set(String(target.consoleType || "").split(", ").filter(Boolean));
      if (row.consoleType) consoles.add(String(row.consoleType));
      target.consoleType = Array.from(consoles).join(", ");
      target.endTime = row.endTime || target.endTime;
    } else {
      target.paymentDue = true;
    }
  }
  return out;
};

const normalizeLiveSlot = (slot: any) => {
  const entries = Array.isArray(slot?.bookings) ? slot.bookings : [];
  const firstEntry = entries[0] || null;
  const lastEntry = entries[entries.length - 1] || firstEntry;
  const rangeFromTime = extractTimeRange(
    slot?.time ?? slot?.slot_time ?? slot?.slotTime ?? firstEntry?.time ?? firstEntry?.slot_time
  );

  const startRaw =
    slot?.startTime ??
    slot?.start_time ??
    slot?.start ??
    firstEntry?.startTime ??
    firstEntry?.start_time ??
    firstEntry?.start ??
    rangeFromTime.start;

  const endRaw =
    slot?.endTime ??
    slot?.end_time ??
    slot?.end ??
    lastEntry?.endTime ??
    lastEntry?.end_time ??
    lastEntry?.end ??
    rangeFromTime.end;

  const bookingId = resolveBookingIdRaw(slot);
  const slotId =
    slot?.slotId ??
    slot?.slot_id ??
    firstEntry?.slotId ??
    firstEntry?.slot_id ??
    null;
  const consoleId =
    slot?.consoleId ??
    slot?.console_id ??
    firstEntry?.consoleId ??
    firstEntry?.console_id ??
    null;
  const consoleNumberRaw =
    slot?.consoleNumber ??
    slot?.console_number ??
    slot?.consoleNo ??
    slot?.console_no ??
    slot?.consoleCode ??
    slot?.console_code ??
    firstEntry?.consoleNumber ??
    firstEntry?.console_number ??
    consoleId;

  const dateRaw =
    slot?.date ??
    slot?.booked_date ??
    slot?.bookedDate ??
    slot?.booking_date ??
    firstEntry?.date ??
    firstEntry?.booked_date ??
    "";

  return {
    ...slot,
    slotId: slotId,
    slot_id: slot?.slot_id ?? slotId,
    bookingId: bookingId,
    bookId: slot?.bookId ?? slot?.book_id ?? bookingId,
    booking_id: slot?.booking_id ?? bookingId,
    book_id: slot?.book_id ?? bookingId,
    startTime: normalizeDisplayTime(startRaw),
    endTime: normalizeDisplayTime(endRaw),
    date: String(dateRaw || "").trim(),
    consoleType:
      slot?.consoleType ??
      slot?.console_type ??
      slot?.consoleName ??
      slot?.console_name ??
      firstEntry?.consoleType ??
      firstEntry?.console_type ??
      slot?.game_name ??
      "Gaming Console",
    consoleNumber: consoleNumberRaw !== null && consoleNumberRaw !== undefined ? String(consoleNumberRaw) : "",
    consoleId: consoleId,
    hasMeals: Boolean(
      slot?.hasMeals ??
      slot?.has_meals ??
      firstEntry?.hasMeals ??
      firstEntry?.has_meals ??
      (Array.isArray(slot?.extra_services) && slot.extra_services.length > 0)
    ),
    customerPhone:
      slot?.customerPhone ??
      slot?.customer_phone ??
      firstEntry?.customer_phone ??
      slot?.phone ??
      slot?.phone_number ??
      slot?.contact_number ??
      "",
    customerEmail:
      slot?.customerEmail ??
      slot?.customer_email ??
      firstEntry?.customer_email ??
      slot?.email ??
      "",
  };
};

// Ended sessions still waiting for payment, one row per bill.
// Live rows are left out first, so a gamer who is playing again still shows.
const unpaidSessions = (slots: any[]): any[] =>
  groupAwaitingPayment(mergeConsecutiveBookings(
    (Array.isArray(slots) ? slots : []).filter((slot) => slot?.awaitingPayment).map(normalizeLiveSlot)
  ));

const releaseSlot = async (consoleType: string, gameId: string, consoleId: string, vendorId: any, setRefreshSlots: any) => {
  try {
    const response = await fetch(`${DASHBOARD_URL}/api/releaseDevice/consoleTypeId/${gameId}/console/${consoleId}/vendor/${vendorId}`, {
      method: "POST",
      headers: creditAuthHeaders(),
      body: JSON.stringify({ bookingStats: {} }),
    });
    if (response.ok) {
      const payload = await response.json().catch(() => ({}));
      setRefreshSlots((prev: boolean) => !prev);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("refresh-dashboard"));
      }
      return {
        ok: true,
        partial_release: Boolean(payload?.partial_release),
        payload,
      };
    }
    throw new Error("Failed to release the slot.");
  } catch (error) {
    console.error("❌ Client: Error calling release API:", error);
    return { ok: false, partial_release: false, payload: null };
  }
};

function PaymentCheckAction({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  return failed ? (
    <button type="button" className={retryButtonClass}
      aria-label="Retry payment check" onClick={onRetry}>
      <RefreshCw aria-hidden="true" /> Retry check
    </button>
  ) : (
    <span role="status" className="live-session-action inline-flex h-9 w-28 items-center justify-center gap-2 text-xs text-muted-foreground">
      <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> Checking…
    </span>
  );
}

interface CurrentSlotsProps {
  currentSlots: any[];
  historyBookings?: any[];
  refreshSlots: boolean;
  setRefreshSlots: (value: boolean | ((prev: boolean) => boolean)) => void;
}

export function CurrentSlots({ currentSlots: initialSlots, historyBookings: initialHistoryBookings = [], refreshSlots, setRefreshSlots }: CurrentSlotsProps) {
  const { time: showClock, range: showRange } = useTimeFormat();
  const { labelFor } = useStationLabels();
  const { socket, isConnected, joinVendor } = useSocket()
  
  const [currentSlots, setCurrentSlots] = useState(initialSlots || [])
  const [qrSessionCount, setQrSessionCount] = useState(0);
  const [qrLoadState,setQrLoadState]=useState<'loading'|'ready'|'error'>('loading');
  const [qrTableLayout, setQrTableLayout] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)');
    const update = () => setQrTableLayout(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const [searchQuery, setSearchQuery] = useState("");
  const [filteredSlots, setFilteredSlots] = useState(currentSlots);
  const [releasingSlots, setReleasingSlots] = useState<Record<string, boolean>>({});
  const [showOverlay, setShowOverlay] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<any>(null);
  const [vendorId, setVendorId] = useState<number | null>(null);
  const [timers, setTimers] = useState<any[]>([]);
  const [error, setError] = useState<string>("");
  const [activeTab, setActiveTab] = useState<'live' | 'history'>('live');
  const pcConfirmations = usePcConfirmations(activeTab === 'live');
  const wholePc = useWholePc(activeTab === 'live');
  const pcStarts = usePcStarts(activeTab === 'live');
  const [historyDate, setHistoryDate] = useState<string>("");
  const [historyRows, setHistoryRows] = useState<any[]>(Array.isArray(initialHistoryBookings) ? initialHistoryBookings : []);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const tableRef = useRef<HTMLTableElement>(null);

  // ✅ ENHANCED: Updated meal details modal state with mode and meal status tracking
  const [mealDetailsModal, setMealDetailsModal] = useState({
    isOpen: false,
    bookingId: '',
    customerName: '',
    mode: 'view' as 'view' | 'add',
    hasExistingMeals: false,
    targetMember: null as null | {
      member_user_id?: number | null;
      member_position?: number;
      name?: string;
    }
  });

  // ✅ NEW: Track which bookings have meals locally for instant UI updates
  const [bookingMealStatus, setBookingMealStatus] = useState<Record<string, boolean>>({});
  const [bookingOutstandingDue, setBookingOutstandingDue] = useState<Partial<Record<string, number | null>>>({});
  const [paymentCheckRetry, setPaymentCheckRetry] = useState(0);
  const retryPaymentCheck = () => setPaymentCheckRetry(value => value + 1);
  const [expandedLiveRows, setExpandedLiveRows] = useState<Record<string, boolean>>({});
  const [mealPickerBookingId, setMealPickerBookingId] = useState<string | null>(null);
  const [mealPickerMemberPosByBooking, setMealPickerMemberPosByBooking] = useState<Record<string, number>>({});
  const [contactOverlay, setContactOverlay] = useState<{
    open: boolean;
    booking: any | null;
  }>({
    open: false,
    booking: null,
  });

  const prioritizedSlots = useMemo(() => [...filteredSlots].sort((a,b)=>{
    const priority=(booking:any)=>{
      const id=String(booking.bookingId||booking.booking_id||'');
      const timer=timers.find((t:any)=>t.key===liveRowKey(booking));
      const overdue=Number(timer?.extraTime||0)>0;
      const due=Number(bookingOutstandingDue[id]||0)+Number(booking.runtime?.billing?.amount_due_paise||0)/100>0;
      return (overdue?2:0)+(due?1:0);
    };
    return priority(b)-priority(a);
  }),[filteredSlots,timers,bookingOutstandingDue]);

  // Get vendorId
  useEffect(() => {
    const token = localStorage.getItem("jwtToken");
    if (token) {
      try {
        setVendorId(cafeIdFromToken(token));
      } catch (error) {
        console.error("Error decoding token:", error);
        setError("Failed to authenticate user.");
      }
    } else {
      setError("No authentication token found.");
    }
  }, []);

  useEffect(() => {
    const todayIst = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    setHistoryDate(todayIst);
  }, []);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  // Update from props
  useEffect(() => {
    if (initialSlots && Array.isArray(initialSlots)) {
      const normalizedSlots = initialSlots.map((slot) => normalizeLiveSlot(slot))
      setCurrentSlots(normalizedSlots)
      
      // ✅ Initialize meal status tracking
      const mealStatus: Record<string, boolean> = {};
      normalizedSlots.forEach(slot => {
        const bookingId = getBookingIdString(slot);
        if (bookingId) {
          mealStatus[bookingId] = Boolean(slot.hasMeals);
        }
      });
      setBookingMealStatus(mealStatus);
    }
  }, [initialSlots])

  useEffect(() => {
    if (Array.isArray(initialHistoryBookings)) {
      setHistoryRows(initialHistoryBookings);
    }
  }, [initialHistoryBookings]);

  useEffect(() => {
    const fetchHistoryByDate = async () => {
      if (activeTab !== "history" || !vendorId || !historyDate) return;
      setHistoryLoading(true);
      try {
        const res = await fetch(`${DASHBOARD_URL}/api/getLandingPage/vendor/${vendorId}?history_date=${historyDate}`);
        const data = await res.json();
        setHistoryRows(Array.isArray(data?.historyBookings) ? data.historyBookings : []);
      } catch (e) {
        setHistoryRows([]);
      } finally {
        setHistoryLoading(false);
      }
    };
    fetchHistoryByDate();
  }, [activeTab, vendorId, historyDate]);

  // ✅ ENHANCED: Listen for meal addition events to update UI immediately
  useEffect(() => {
    const handleMealAdded = (event: CustomEvent) => {
      const { bookingId } = event.detail || {};
      if (bookingId) {
        setBookingMealStatus(prev => ({
          ...prev,
          [String(bookingId)]: true
        }));
        
        // Also update the currentSlots to reflect hasMeals = true
        setCurrentSlots(prev => 
          prev.map(slot => {
            const slotBookingId = getBookingIdString(slot);
            if (slotBookingId === String(bookingId)) {
              return { ...slot, hasMeals: true };
            }
            return slot;
          })
        );
      }
    };

    window.addEventListener('meal-added', handleMealAdded as EventListener);
    return () => {
      window.removeEventListener('meal-added', handleMealAdded as EventListener);
    };
  }, []);

  // Socket listeners (keep your existing working code)
  useEffect(() => {
    if (!socket || !vendorId || !isConnected) return

    joinVendor(vendorId)

    function handleCurrentSlot(data: any) {
      const dataVendorId = parseInt(data.vendorId || data.vendor_id)
      const shouldProcess = dataVendorId === vendorId || !data.vendorId;
      
      if (shouldProcess) {
        const newSlot = normalizeLiveSlot({
          ...data,
          status: "active",
          slot_price: data.slot_price || data.single_slot_price,
          userId: data.userId || data.user_id,
        })
        const newBookingId = getBookingIdString(newSlot)
        
        setCurrentSlots(prevSlots => {
            const exists = prevSlots.some(slot => 
            (newBookingId && getBookingIdString(slot) === newBookingId) ||
            (
              (slot.consoleId && newSlot.consoleId && Number(slot.consoleId) === Number(newSlot.consoleId)) ||
              (slot.consoleNumber === newSlot.consoleNumber && slot.status === 'active')
            )
          )
          
          if (!exists) {
            // ✅ Update meal status tracking for new slots
            if (newBookingId) {
              setBookingMealStatus(prev => ({
                ...prev,
                [newBookingId]: Boolean(newSlot.hasMeals)
              }));
            }
            
            return [newSlot, ...prevSlots]
          } else {
            return prevSlots
          }
        })
      }
    }

    function handleConsoleAvailability(data: any) {
      const dataVendorId = parseInt(data.vendorId || data.vendor_id)
      if (dataVendorId === vendorId) {
        // Console availability is not proof that a booking was released.
        // Refresh authoritative lifecycle state instead of manufacturing history.
        setRefreshSlots((prev: boolean) => !prev);
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("refresh-dashboard"));
        }
      }
    }

    socket.on('current_slot', handleCurrentSlot)
    socket.on('console_availability', handleConsoleAvailability)

    return () => {
      socket.off('current_slot', handleCurrentSlot)
      socket.off('console_availability', handleConsoleAvailability)
    }
  }, [socket, vendorId, isConnected, joinVendor])

  useEffect(() => {
    const handleHistoryAdd = (event: Event) => {
      const customEvent = event as CustomEvent;
      const payload = customEvent?.detail;
      if (!payload) return;
      setHistoryRows((prev) => {
        const rows = Array.isArray(prev) ? [...prev] : [];
        const bookingId = String(payload.bookingId || payload.booking_id || "");
        if (bookingId && rows.some((r: any) => String(r?.bookingId) === bookingId)) return rows;
        return [payload, ...rows];
      });
    };
    window.addEventListener("history-booking-add", handleHistoryAdd);
    return () => window.removeEventListener("history-booking-add", handleHistoryAdd);
  }, []);

  // Update filtered slots and timers
  useEffect(() => {
    const mergedSlots = labelLiveConsoles(groupAwaitingPayment(mergeConsecutiveBookings(currentSlots)), labelFor);
    const filtered = searchQuery
      ? mergedSlots.filter(
          (slot) =>
            (slot.username || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
            (getBookingPhone(slot).toLowerCase()).includes(searchQuery.toLowerCase()) ||
            (slot.consoleType || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
            (slot.consoleModel || '').toLowerCase().includes(searchQuery.toLowerCase())
        )
      : mergedSlots;
    setFilteredSlots(filtered);

    const initialTimers = filtered.map((slot) => ({
      key: liveRowKey(slot),
      startTime: slot.startTime,
      endTime: slot.endTime,
      date: slot.date,
      runtime: slot.runtime,
      closed: Boolean(slot.awaitingPayment),
      elapsedTime: slot.awaitingPayment ? calculateDuration(slot.startTime || '', slot.endTime || '') : slot.runtime ? Math.max(0,Math.floor((runtimeNow(slot.runtime)-Date.parse(slot.runtime.started_at))/1000)) : calculateElapsedTime(slot.startTime || '', slot.date || ''),
      extraTime: slot.awaitingPayment ? 0 : slot.runtime ? Math.max(0,Math.floor((runtimeNow(slot.runtime)-Date.parse(slot.runtime.reserved_until))/1000)) : calculateExtraTime(slot.endTime || '', slot.date || '', slot.startTime || ''),
      duration: slot.runtime ? Math.max(1,Math.floor((Date.parse(slot.runtime.reserved_until)-Date.parse(slot.runtime.started_at))/1000)) : calculateDuration(slot.startTime || '', slot.endTime || ''),
    }));
    setTimers(initialTimers);
  }, [currentSlots, searchQuery, labelFor]);

  const filteredHistoryBookings = useMemo(() => {
    if (!Array.isArray(historyRows)) return [];
    const term = searchQuery.trim().toLowerCase();
    const rows = historyRows.filter((b: any) => {
      if (!term) return true;
      return (
        String(b?.username || "").toLowerCase().includes(term) ||
        getBookingPhone(b).toLowerCase().includes(term) ||
        String(b?.consoleName || b?.consoleType || "").toLowerCase().includes(term)
      );
    });
    return rows.sort((a: any, b: any) => {
      const da = new Date(`${a?.date || ""} ${getSafeBookingStartTime(a?.time)}`);
      const db = new Date(`${b?.date || ""} ${getSafeBookingStartTime(b?.time)}`);
      return db.getTime() - da.getTime();
    });
  }, [historyRows, searchQuery]);

  const paymentBookingIds = [...new Set(currentSlots.map(getBookingIdString)
    .filter(id => /^\d+$/.test(id) && Number(id) > 0))].sort().join(",");

  useEffect(() => {
    const controller = new AbortController();
    setBookingOutstandingDue({});
    if (paymentBookingIds) {
      for (const bookingId of paymentBookingIds.split(",")) {
        void httpJson<{
          payment_status?: { amount_due?: number };
          financial_summary?: { amount_due?: number };
        }>(`${BOOKING_URL}/api/booking/${bookingId}/payment-summary`, {
          cache: "no-store",
          headers: creditAuthHeaders(),
          signal: controller.signal,
          dedupe: false,
        }).then(data => {
          const due = data?.payment_status?.amount_due ?? data?.financial_summary?.amount_due;
          if (typeof due !== "number" || !Number.isFinite(due) || due < 0) {
            throw new Error("Invalid payment balance");
          }
          if (!controller.signal.aborted) {
            setBookingOutstandingDue(previous => ({ ...previous, [bookingId]: due }));
          }
        }).catch(() => {
          if (!controller.signal.aborted) {
            setBookingOutstandingDue(previous => ({ ...previous, [bookingId]: null }));
          }
        });
      }
    }
    return () => controller.abort();
  }, [paymentBookingIds, refreshSlots, paymentCheckRetry]);

  // A row's balance is the sum over every booking it bills (chain + earlier unpaid).
  const rowOutstandingDue = (booking: any, fallbackId: string): number | null | undefined => {
    const ids: string[] = Array.isArray(booking?.billBookingIds) && booking.billBookingIds.length > 0
      ? booking.billBookingIds.map(String) : [fallbackId];
    let total = 0;
    for (const id of ids) {
      const due = bookingOutstandingDue[id];
      if (due === undefined) return undefined;
      if (due === null) return null;
      total += due;
    }
    return total;
  };

  // Debug logging (unchanged)
  useEffect(() => {
    if (filteredSlots.length > 0) {
      const sampleSlot = filteredSlots[0];
      console.log('🔍 CurrentSlots sample booking structure:', {
        bookingId: sampleSlot.bookingId,
        bookId: sampleSlot.bookId,
        resolvedBookingId: getBookingIdString(sampleSlot),
        hasMeals: sampleSlot.hasMeals,
        username: sampleSlot.username
      });
    }
  }, [filteredSlots.length]);

  // Update timers every second
  useEffect(() => {
    const intervalId = setInterval(() => {
      setTimers((prevTimers) =>
        prevTimers.map((timer) => timer.closed ? timer : ({
          ...timer,
          elapsedTime: timer.runtime ? Math.max(0,Math.floor((runtimeNow(timer.runtime)-Date.parse(timer.runtime.started_at))/1000)) : calculateElapsedTime(timer.startTime || '', timer.date || ''),
          extraTime: timer.runtime ? Math.max(0,Math.floor((runtimeNow(timer.runtime)-Date.parse(timer.runtime.reserved_until))/1000)) : calculateExtraTime(timer.endTime || '', timer.date || '', timer.startTime || ''),
        }))
      );
    }, 1000);
    return () => clearInterval(intervalId);
  }, []);

  // Handle release slot with unique identifier
  const handleRelease = async (consoleType: string, gameId: string, consoleId: string, vendorId: any, setRefreshSlots: any, rowKey: string, uniqueKey: string) => {
    setReleasingSlots((prev) => ({ ...prev, [uniqueKey]: true }));
    try {
      const releaseResult = await releaseSlot(consoleType, gameId, consoleId, vendorId, setRefreshSlots);
      if (releaseResult.ok) {
        if (!releaseResult.partial_release) {
          setCurrentSlots(prev => prev.filter(slot => liveRowKey(slot) !== rowKey))
        }
      } else {
        setError("Failed to release slot. Please try again.");
      }
    } catch (error) {
      setError("Error releasing slot. Please try again.");
    } finally {
      setReleasingSlots((prev) => ({ ...prev, [uniqueKey]: false }));
    }
  };

  const handleSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchQuery(e.target.value);
    setError("");
  };

  // ✅ ENHANCED: Meal icon click handler for existing meals
  const handleMealIconClick = (
    bookingId: string,
    customerName: string,
    targetMember?: { member_user_id?: number | null; member_position?: number; name?: string } | null
  ) => {
    console.log('🍽️ CurrentSlots: Meal icon clicked', { 
      originalBookingId: bookingId, 
      customerName,
      isValidId: Boolean(bookingId && bookingId !== 'undefined')
    });

    if (!bookingId || bookingId === 'undefined') {
      console.error('❌ Invalid booking ID for meal details');
      setError('Cannot load meal details - invalid booking ID');
      return;
    }

    setMealDetailsModal({
      isOpen: true,
      bookingId: bookingId,
      customerName: customerName || 'Guest User',
      mode: 'view',
      hasExistingMeals: true,
      targetMember: targetMember || null
    });
  };

  // ✅ NEW: Add food click handler for bookings without meals
  const handleAddFoodClick = (
    bookingId: string,
    customerName: string,
    targetMember?: { member_user_id?: number | null; member_position?: number; name?: string } | null
  ) => {
    console.log('➕ CurrentSlots: Add food clicked', { 
      bookingId, 
      customerName,
      isValidId: Boolean(bookingId && bookingId !== 'undefined')
    });

    if (!bookingId || bookingId === 'undefined') {
      console.error('❌ Invalid booking ID for adding food');
      setError('Cannot add food - invalid booking ID');
      return;
    }

    setMealDetailsModal({
      isOpen: true,
      bookingId: bookingId,
      customerName: customerName || 'Guest User',
      mode: 'add',
      hasExistingMeals: false,
      targetMember: targetMember || null
    });
  };

  // ✅ ENHANCED: Modal close handler with meal status refresh
  const closeMealDetailsModal = () => {
    setMealDetailsModal({
      isOpen: false,
      bookingId: '',
      customerName: '',
      mode: 'view',
      hasExistingMeals: false,
      targetMember: null
    });
    
    // ✅ Emit event to refresh dashboard and update meal status
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('refresh-dashboard'));
    }
  };

  const container = { hidden: { opacity: 0 }, show: { opacity: 1, transition: { staggerChildren: 0.05 } } };
  const item = { hidden: { opacity: 0, y: 20 }, show: { opacity: 1, y: 0 } };

  return (
    <div className="dashboard-module dashboard-module-panel live-session-card flex h-full min-h-0 flex-col overflow-hidden rounded-lg p-3 sm:p-4">
      {currentSlots?.available ? (
        <div className="flex h-full items-center justify-center">
          <SectionSkeleton rows={4} label="Loading live sessions…" />
        </div>
      ) : (
        <>
          <div className="live-session-head mb-3 flex shrink-0 flex-col items-start justify-between gap-3 xl:flex-row xl:items-center">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2 pr-1">
                <span className="dash-title live-session-title">
                  {activeTab === 'live' ? 'Live Sessions' : 'Session History'}
                </span>
                <span className="live-session-count">
                  {activeTab === 'live' ? filteredSlots.length + qrSessionCount : filteredHistoryBookings.length}
                </span>
              </div>
              <div className="dashboard-module-tab-group live-session-tabs ml-2 flex items-center gap-1 rounded-md p-0.5">
                <button
                  onClick={() => setActiveTab('live')}
                  aria-pressed={activeTab === 'live'}
                  className={`rounded px-2.5 py-1 text-sm ${activeTab === 'live' ? 'dashboard-module-tab-active' : 'dashboard-module-tab'}`}
                >
                  Live
                </button>
                <button
                  onClick={() => setActiveTab('history')}
                  aria-pressed={activeTab === 'history'}
                  className={`rounded px-2.5 py-1 text-sm ${activeTab === 'history' ? 'dashboard-module-tab-active' : 'dashboard-module-tab'}`}
                >
                  History
                </button>
              </div>
            </div>

            <div className="live-session-tools flex w-full items-center gap-2 xl:w-auto xl:justify-end">
              <input
                type="date"
                aria-label="Session history date"
                value={historyDate}
                onChange={(e) => setHistoryDate(e.target.value)}
                className={`dashboard-module-input w-[132px] rounded-lg px-3 py-2 text-sm sm:w-44 ${
                  activeTab === "history" ? "opacity-100" : "hidden"
                }`}
              />
              <div className="relative flex-1 sm:flex-none">
                <Search data-search-icon="" aria-hidden="true" className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground sm:h-4 sm:w-4" />
                <input data-search-input=""
                  type="text"
                  value={searchQuery}
                  onChange={handleSearch}
                  placeholder="Search sessions"
                  aria-label="Search sessions by customer or console"
                  className="dashboard-module-input w-full rounded-lg py-2.5 !pl-10 pr-3 text-sm sm:w-64 xl:w-80"
                />
              </div>
            </div>
          </div>

          {error && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="dashboard-error-banner mb-2 shrink-0 text-xs sm:text-sm"
            >
              {error}
            </motion.div>
          )}

          {activeTab === 'live' ? (
          <motion.div
            variants={container}
            initial="hidden"
            animate="show"
            className="dashboard-table-shell live-session-table-shell flex-1 min-h-0 backdrop-blur-sm"
          >
            <div className="lg:hidden h-full overflow-y-auto p-2">
              {!qrTableLayout && <QrLiveSessions search={searchQuery} showInitialLoading={filteredSlots.length === 0} onCount={setQrSessionCount} onLoadState={setQrLoadState} />}
              {Array.isArray(filteredSlots) && filteredSlots.length > 0 ? (
                <div className="space-y-2">
                  {prioritizedSlots.map((booking) => {
                    const timer = timers.find((t) => t.key === liveRowKey(booking)) || {
                      elapsedTime: 0,
                      extraTime: 0,
                      duration: 3600,
                    };
                    const uniqueKey = `${booking.slotId}-${booking.bookingId || booking.bookId}-${booking.consoleId || booking.consoleNumber}`;
                    const isReleasing = releasingSlots[uniqueKey] || false;
                    const progress = Math.min(100, (timer.elapsedTime / timer.duration) * 100);
                    const hasExtraTime = timer.extraTime > 0;
                    const bookingIdToCheck = getBookingIdString(booking);
                    const checkedDue = rowOutstandingDue(booking, bookingIdToCheck);
                    const outstandingDue = (checkedDue ?? 0)+Number(booking.runtime?.billing?.amount_due_paise||0)/100;
                    const hasOutstandingDue = outstandingDue > 0.01;
                    const needsSettlement = hasExtraTime || hasOutstandingDue || Boolean(booking.awaitingPayment || booking.paymentDue);
                    const remainingTime = Math.max((timer.duration || 0) - (timer.elapsedTime || 0), 0);
                    const hasMeals = bookingMealStatus[bookingIdToCheck] ?? booking.hasMeals ?? false;
                    const squadMembers = Array.isArray(booking?.squadMembers) ? booking.squadMembers : [];
                    const squadPlayerCount = Number(
                      booking?.squadPlayerCount ||
                      booking?.squadDetails?.player_count ||
                      (squadMembers.length || 1)
                    );
                    const squadEnabled = Boolean(booking?.squadEnabled || squadPlayerCount > 1);
                    const captainMember = squadMembers.find((member: any) => Boolean(member?.is_captain)) || squadMembers[0] || null;
                    const bookingPhone = getBookingPhone(booking);
                    return (
                      <motion.div
                        key={`live-mobile-${uniqueKey}`}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="dashboard-module-card rounded-lg p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => setContactOverlay({ open: true, booking })}
                              className="truncate text-sm font-semibold text-foreground underline decoration-dotted underline-offset-2 hover:text-primary transition-colors"
                              title="View booking and gamer details"
                            >
                              {booking.username || "Guest"}
                            </button>
                            {bookingPhone && (
                              <p className="truncate text-xs text-muted-foreground">{bookingPhone}</p>
                            )}
                            <p className="truncate text-xs text-muted-foreground">
                              {booking.consoleType || "Gaming Console"} · {showClock(booking.startTime, "N/A")} – {showClock(booking.endTime, "N/A")}
                            </p>
                            <PcConfirmation status={pcConfirmations.get(bookingIdToCheck)} />
                          </div>
                          <div className="flex max-w-[48%] flex-wrap items-center justify-end gap-1 sm:max-w-none">
                            {squadEnabled && (
                              <span className="rounded-full border border-primary/40 bg-primary/15 px-2 py-0.5 text-xs font-semibold text-primary sm:text-xs">
                                Squad x{squadPlayerCount}
                              </span>
                            )}
                            {hasMeals && (
                              <span className="rounded-full border border-emerald-400/40 bg-emerald-500/10 px-2 py-0.5 text-xs font-semibold text-emerald-200 sm:text-xs">
                                Meals Added
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-3">
                          <div><p className="mb-1 text-xs text-muted-foreground">Duration</p><LiveSessionTiming elapsed={timer.elapsedTime || 0} /></div>
                          <LiveSessionDue
                            overtime={timer.extraTime || 0}
                            paymentDue={Boolean(booking.awaitingPayment || booking.paymentDue)}
                            stale={(timer.extraTime || 0) > STALE_OVERTIME_SECONDS}
                            detail={liveStatusDetail(booking, timer.extraTime || 0)}
                          />
                        </div>

                        <StartOnPcs consoleIds={sessionConsoleIds(booking)} starts={pcStarts.starts} onChanged={() => { void pcStarts.refresh(); }} className="mt-3" />
                        <WholePcSwitch consoleId={Number(booking.consoleId)} overview={wholePc.overview} onChanged={() => { void wholePc.refresh(); }} className="mt-3" />

                        <div className="mt-3 grid grid-cols-2 gap-1.5 sm:gap-2">
                          {hasMeals ? (
                            <button
                              type="button"
                              onClick={() =>
                                handleMealIconClick(bookingIdToCheck, booking.username || "Guest User", captainMember ? {
                                  member_user_id: captainMember?.member_user_id ?? null,
                                  member_position: captainMember?.member_position,
                                  name: captainMember?.name || captainMember?.name_snapshot || undefined,
                                } : null)
                              }
                              className={buttonVariants({ variant: "soft-success", size: "sm" })}
                            >
                              Meals
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                handleAddFoodClick(bookingIdToCheck, booking.username || "Guest User", captainMember ? {
                                  member_user_id: captainMember?.member_user_id ?? null,
                                  member_position: captainMember?.member_position,
                                  name: captainMember?.name || captainMember?.name_snapshot || undefined,
                                } : null)
                              }
                              className={buttonVariants({ variant: "soft-info", size: "sm" })}
                            >
                              Add Meals
                            </button>
                          )}

                          {needsSettlement ? (
                            <button
                              onClick={() => {
                                setSelectedSlot(booking);
                                setShowOverlay(true);
                                setError("");
                              }}
                              className={checkoutButtonClass}
                            >
                              <ReceiptText aria-hidden="true" />
                              <span>Check out</span>
                            </button>
                          ) : typeof checkedDue !== "number" ? (
                            <PaymentCheckAction failed={checkedDue === null || !bookingIdToCheck} onRetry={retryPaymentCheck} />
                          ) : (
                            <button
                              onClick={() => handleRelease(
                                booking.consoleType || '',
                                booking.game_id || '',
                                String(booking.consoleId || booking.consoleNumber || ''),
                                vendorId,
                                setRefreshSlots,
                                liveRowKey(booking),
                                uniqueKey
                              )}
                              disabled={isReleasing || !vendorId}
                              className={releaseButtonClass}
                            >
                              {isReleasing ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Power aria-hidden="true" />}
                              <span>{isReleasing ? "Releasing…" : "Release"}</span>
                            </button>
                          )}
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              ) : qrSessionCount > 0 || qrLoadState!=='ready' ? null : (
                <div className="dashboard-module-empty flex h-full flex-col items-center justify-center py-8">
                  <Search className="h-8 w-8 text-muted-foreground" />
                  <p className="text-sm font-medium">No active sessions</p>
                  {!isConnected && <p className="text-xs">Check connection</p>}
                </div>
              )}
            </div>

            <div className="hidden h-full lg:block">
            <div className="dashboard-table-wrap h-full">
              <table ref={tableRef} className="dashboard-module-table live-session-data-table w-full divide-y">
                <colgroup>
                  <col style={{width:"23%"}}/><col style={{width:"20%"}}/><col style={{width:"21%"}}/>
                  <col style={{width:"12%"}}/><col style={{width:116}}/><col style={{width:136}}/>
                </colgroup>
                <thead className="dashboard-module-table-head sticky top-0 z-10">
                  <tr>
                    {['Gamer', 'Console', 'Session Time', 'Duration', 'Status', 'Action'].map((heading) => (
                      <th
                        key={heading}
                        scope="col"
                        className="dashboard-module-table-header px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider md:px-4"
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="dashboard-module-table-body divide-y">
                  {qrTableLayout && <QrLiveSessions layout="rows" search={searchQuery} showInitialLoading={filteredSlots.length === 0} onCount={setQrSessionCount} onLoadState={setQrLoadState} />}
                  {Array.isArray(filteredSlots) && filteredSlots.length > 0 ? (
                    <AnimatePresence mode="popLayout">
                      {prioritizedSlots.map((booking, index) => {
                        const timer = timers.find((t) => t.key === liveRowKey(booking)) || {
                          elapsedTime: 0,
                          extraTime: 0,
                          duration: 3600,
                        };
                        
                        const uniqueKey = `${booking.slotId}-${booking.bookingId || booking.bookId}-${booking.consoleId || booking.consoleNumber}`;
                        const isReleasing = releasingSlots[uniqueKey] || false;
                        const progress = Math.min(100, (timer.elapsedTime / timer.duration) * 100);
                        const hasExtraTime = timer.extraTime > 0;
                        const bookingIdForDue = getBookingIdString(booking);
                        const checkedDue = rowOutstandingDue(booking, bookingIdForDue);
                        const outstandingDue = (checkedDue ?? 0)+Number(booking.runtime?.billing?.amount_due_paise||0)/100;
                        const hasOutstandingDue = outstandingDue > 0.01;
                        const needsSettlement = hasExtraTime || hasOutstandingDue || Boolean(booking.awaitingPayment || booking.paymentDue);
                        const remainingTime = Math.max((timer.duration || 0) - (timer.elapsedTime || 0), 0);
                        const progressPercent = Number.isFinite(progress) ? Math.max(0, Math.round(progress)) : 0;
                        const progressState = hasExtraTime
                          ? "Overtime"
                          : progressPercent >= 90
                            ? "Ending Soon"
                            : progressPercent >= 60
                              ? "In Session"
                              : "Stable";

                        // ✅ ENHANCED: Check meal status from both original data and local tracking
                        const bookingIdToCheck = getBookingIdString(booking);
                        const hasMeals = bookingMealStatus[bookingIdToCheck] ?? booking.hasMeals ?? false;
                        const squadMembers = Array.isArray(booking?.squadMembers) ? booking.squadMembers : [];
                        const squadPlayerCount = Number(
                          booking?.squadPlayerCount ||
                          booking?.squadDetails?.player_count ||
                          (squadMembers.length || 1)
                        );
                        const squadEnabled = Boolean(booking?.squadEnabled || squadPlayerCount > 1);
                        const squadMemberNames = squadMembers
                          .map((member: any) => String(member?.name || "").trim())
                          .filter((value: string) => value.length > 0)
                          .slice(0, 2);
                        const rowExpanded = Boolean(expandedLiveRows[bookingIdToCheck]);
                        const assignedConsoleLabels = Array.isArray(booking?.squadDetails?.assigned_console_labels)
                          ? booking.squadDetails.assigned_console_labels
                          : [];
                        const assignedConsoleIds = Array.isArray(booking?.squadDetails?.assigned_console_ids)
                          ? booking.squadDetails.assigned_console_ids
                          : [];
                        const memberConsoleMap = Array.isArray(booking?.squadDetails?.member_console_map)
                          ? booking.squadDetails.member_console_map
                          : [];
                        const isPcSquad = squadEnabled && String(booking?.squadDetails?.console_group || "").toLowerCase() === "pc";
                        const sortedSquadMembers = squadMembers
                          .slice()
                          .sort((a: any, b: any) => Number(a?.member_position || 0) - Number(b?.member_position || 0));
                        const captainMember = sortedSquadMembers.find((m: any) => Boolean(m?.is_captain)) || sortedSquadMembers[0] || null;
                        const selectedMealMemberPos = mealPickerMemberPosByBooking[bookingIdToCheck] ?? Number(captainMember?.member_position || 1);
                        const selectedMealMember = sortedSquadMembers.find((m: any) => Number(m?.member_position || 0) === Number(selectedMealMemberPos)) || captainMember;
                        const assignedLabelById = new Map<number, string>();
                        assignedConsoleIds.forEach((id: any, idx: number) => {
                          const parsedId = Number(id || 0);
                          const label = String(assignedConsoleLabels[idx] || "").trim();
                          if (parsedId > 0 && label) assignedLabelById.set(parsedId, label);
                        });
                        const pcMemberRows = isPcSquad
                          ? sortedSquadMembers.map((member: any, idx: number) => {
                              const memberPos = Number(member?.member_position || idx + 1);
                              const explicitMapping = memberConsoleMap.find((m: any) => Number(m?.member_position || 0) === memberPos);
                              const memberConsoleId = Number(
                                explicitMapping?.console_id ?? assignedConsoleIds[idx] ?? 0
                              ) || null;
                              const explicitLabel = String(explicitMapping?.console_label || "").trim();
                              const explicitLooksNumeric = /^[0-9]+$/.test(explicitLabel);
                              const preferredAssignedLabel = memberConsoleId ? assignedLabelById.get(memberConsoleId) : undefined;
                              const memberConsoleLabel = String(
                                (memberConsoleId ? labelFor(memberConsoleId, "") : "") ||
                                preferredAssignedLabel ||
                                (!explicitLooksNumeric ? explicitLabel : "") ||
                                (memberConsoleId ? `Console-${memberConsoleId}` : "Unassigned")
                              );
                              const memberName = String(member?.name || `Player ${member?.member_position || idx + 1}`);
                              return {
                                member,
                                idx,
                                memberPos,
                                memberConsoleId,
                                memberConsoleLabel,
                                memberName,
                              };
                            })
                          : [];
                        const appliedControllerQty = Number(
                          booking?.squadDetails?.applied_extra_controller_qty ||
                          booking?.squadDetails?.suggested_extra_controller_qty ||
                          0
                        );
                        const bookingPhone = getBookingPhone(booking);

                        return (
                          <motion.tr
                            key={uniqueKey}
                            variants={item}
                            className="dashboard-module-row live-session-row transition-colors"
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, x: -20 }}
                            transition={{ duration: 0.3 }}
                          >
                            {/* ✅ ENHANCED: Name cell with dynamic meal/add food buttons */}
                            <td className="px-3 py-3 md:px-4">
                              <div className="flex items-center gap-1 sm:gap-2">
                                <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-xs font-semibold text-emerald-300 sm:h-8 sm:w-8">
                                  {(booking.username || 'Guest').slice(0, 2).toUpperCase()}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1 flex-wrap">
                                    <div className="truncate dash-title !text-sm">
                                      <button
                                        type="button"
                                        onClick={() => setContactOverlay({ open: true, booking })}
                                        className="live-session-customer-name truncate text-left font-semibold text-foreground underline-offset-2 hover:underline"
                                        title="View booking and gamer details"
                                      >
                                        {booking.username || 'Guest'}
                                      </button>
                                    </div>
                                    {squadEnabled && (
                                      <span className={badgeVariants({ variant: "success" })}>
                                        Captain
                                      </span>
                                    )}
                                    {squadEnabled && (
                                      <span className={badgeVariants({ variant: "info" })}>
                                        Squad x{squadPlayerCount}
                                      </span>
                                    )}
                                    {hasMeals && (
                                      <span className={badgeVariants({ variant: "success" })}>
                                        Meals Added
                                      </span>
                                    )}
                                  </div>
                                  {squadEnabled && squadMemberNames.length > 0 && (
                                    <div className="text-xs text-muted-foreground">
                                      {squadMemberNames.join(", ")}
                                      {squadPlayerCount - squadMemberNames.length > 0
                                        ? ` +${squadPlayerCount - squadMemberNames.length}`
                                        : ""}
                                    </div>
                                  )}
                                </div>
                                
                                {/* ✅ ENHANCED: Conditional rendering of meal/add food buttons */}
                                {hasMeals ? (
                                  // Show food icon for users who have meals
                                  <div className="relative">
                                    <motion.button
                                      initial={{ scale: 0 }}
                                      animate={{ scale: 1 }}
                                      whileHover={{ scale: 1.1 }}
                                      whileTap={{ scale: 0.9 }}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (isPcSquad && sortedSquadMembers.length > 0) {
                                          setMealPickerBookingId((prev) => (prev === bookingIdToCheck ? null : bookingIdToCheck));
                                          setMealPickerMemberPosByBooking((prev) => ({
                                            ...prev,
                                            [bookingIdToCheck]: Number(prev[bookingIdToCheck] || captainMember?.member_position || 1),
                                          }));
                                          return;
                                        }
                                        handleMealIconClick(bookingIdToCheck, booking.username || 'Guest User');
                                      }}
                                      className="group flex flex-shrink-0 items-center gap-1 rounded-md border border-border px-1.5 py-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                      title="View meals & add more"
                                    >
                                      <UtensilsCrossed className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                                      <span className="hidden text-xs font-medium sm:inline">
                                        Meals
                                      </span>
                                    </motion.button>
                                    {isPcSquad && sortedSquadMembers.length > 0 && mealPickerBookingId === bookingIdToCheck && (
                                      <div className="absolute right-0 top-full z-20 mt-1 w-48 rounded-md border border-border bg-card p-2 shadow-xl">
                                        <div className="text-xs font-semibold uppercase tracking-wide text-primary">Add/View Meal For</div>
                                        <select
                                          value={String(selectedMealMemberPos || "")}
                                          onChange={(e) => {
                                            const value = Number(e.target.value || 0);
                                            setMealPickerMemberPosByBooking((prev) => ({ ...prev, [bookingIdToCheck]: value }));
                                          }}
                                          className="mt-1 w-full rounded border border-border bg-muted px-2 py-1 text-xs text-foreground"
                                        >
                                          {sortedSquadMembers.map((member: any, idx: number) => {
                                            const name = String(member?.name || `Player ${member?.member_position || idx + 1}`);
                                            const pos = Number(member?.member_position || idx + 1);
                                            return (
                                              <option key={`${bookingIdToCheck}-meal-member-opt-${idx}`} value={pos}>
                                                {name}{member?.is_captain ? " (Captain)" : ""}
                                              </option>
                                            );
                                          })}
                                        </select>
                                        <div className="mt-2 flex gap-1">
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleMealIconClick(bookingIdToCheck, booking.username || 'Guest User', {
                                                member_user_id: selectedMealMember?.member_user_id ?? null,
                                                member_position: selectedMealMember?.member_position,
                                                name: selectedMealMember?.name || selectedMealMember?.name_snapshot || undefined,
                                              });
                                              setMealPickerBookingId(null);
                                            }}
                                            className={cn(buttonVariants({ variant: "soft-success", size: "sm" }), "flex-1")}
                                          >
                                            View
                                          </button>
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleAddFoodClick(bookingIdToCheck, booking.username || 'Guest User', {
                                                member_user_id: selectedMealMember?.member_user_id ?? null,
                                                member_position: selectedMealMember?.member_position,
                                                name: selectedMealMember?.name || selectedMealMember?.name_snapshot || undefined,
                                              });
                                              setMealPickerBookingId(null);
                                            }}
                                            className={cn(buttonVariants({ variant: "soft-info", size: "sm" }), "flex-1")}
                                          >
                                            Add
                                          </button>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  // Show add food button for users who haven't ordered meals
                                  <div className="relative">
                                    <motion.button
                                      initial={{ scale: 0 }}
                                      animate={{ scale: 1 }}
                                      whileHover={{ scale: 1.1 }}
                                      whileTap={{ scale: 0.9 }}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (isPcSquad && sortedSquadMembers.length > 0) {
                                          setMealPickerBookingId((prev) => (prev === bookingIdToCheck ? null : bookingIdToCheck));
                                          setMealPickerMemberPosByBooking((prev) => ({
                                            ...prev,
                                            [bookingIdToCheck]: Number(prev[bookingIdToCheck] || captainMember?.member_position || 1),
                                          }));
                                          return;
                                        }
                                        handleAddFoodClick(bookingIdToCheck, booking.username || 'Guest User');
                                      }}
                                      className="group flex flex-shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                      title="Add meals to this booking"
                                    >
                                      <Plus className="h-3 w-3" />
                                      <span className="hidden text-xs font-medium sm:inline">
                                        Meal
                                      </span>
                                    </motion.button>
                                    {isPcSquad && sortedSquadMembers.length > 0 && mealPickerBookingId === bookingIdToCheck && (
                                      <div className="absolute right-0 top-full z-20 mt-1 w-48 rounded-md border border-border bg-card p-2 shadow-xl">
                                        <div className="text-xs font-semibold uppercase tracking-wide text-primary">Add Meal For</div>
                                        <select
                                          value={String(selectedMealMemberPos || "")}
                                          onChange={(e) => {
                                            const value = Number(e.target.value || 0);
                                            setMealPickerMemberPosByBooking((prev) => ({ ...prev, [bookingIdToCheck]: value }));
                                          }}
                                          className="mt-1 w-full rounded border border-border bg-muted px-2 py-1 text-xs text-foreground"
                                        >
                                          {sortedSquadMembers.map((member: any, idx: number) => {
                                            const name = String(member?.name || `Player ${member?.member_position || idx + 1}`);
                                            const pos = Number(member?.member_position || idx + 1);
                                            return (
                                              <option key={`${bookingIdToCheck}-meal-add-member-opt-${idx}`} value={pos}>
                                                {name}{member?.is_captain ? " (Captain)" : ""}
                                              </option>
                                            );
                                          })}
                                        </select>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleAddFoodClick(bookingIdToCheck, booking.username || 'Guest User', {
                                              member_user_id: selectedMealMember?.member_user_id ?? null,
                                              member_position: selectedMealMember?.member_position,
                                              name: selectedMealMember?.name || selectedMealMember?.name_snapshot || undefined,
                                            });
                                            setMealPickerBookingId(null);
                                          }}
                                          className={cn(buttonVariants({ variant: "soft-info", size: "sm" }), "mt-2 w-full")}
                                        >
                                          Continue
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </td>

                            {/* System cell - unchanged */}
                            <td className="px-3 py-3 md:px-4">
                              <div className="space-y-1">
                                {isPcSquad && pcMemberRows.length > 0 ? (
                                  <div className="space-y-1">
                                      {(rowExpanded ? pcMemberRows : pcMemberRows.slice(0, 1)).map((entry, idx) => (
                                        <div
                                          key={`${bookingIdToCheck}-sys-member-${entry.idx}`}
                                          className="flex items-center justify-between gap-2 text-xs sm:text-sm"
                                        >
                                          <div className={`truncate inline-flex items-center ${idx === 0 ? "text-foreground" : "text-muted-foreground"}`}>
                                            {idx === 0 && (() => {
                                              const visual = getConsoleVisual(booking.consoleType || "");
                                              const Icon = visual.icon;
                                              return (
                                                <span className="mr-1 inline-flex items-center">
                                                  <Icon className={`mr-1 h-3 w-3 sm:h-4 sm:w-4 ${visual.className}`} />
                                                </span>
                                              );
                                            })()}
                                            {entry.memberConsoleLabel} ({entry.memberName})
                                          </div>
                                          {pcMemberRows.length > 1 && idx === 0 && (
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                setExpandedLiveRows((prev) => ({
                                                  ...prev,
                                                  [bookingIdToCheck]: !rowExpanded,
                                                }));
                                              }}
                                              className="px-1 py-0.5 text-primary hover:text-foreground"
                                              title={rowExpanded ? "Show less" : "Show all"}
                                            >
                                              {rowExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                                            </button>
                                          )}
                                        </div>
                                      ))}
                                  </div>
                                ) : squadEnabled ? (
                                  <div className="text-xs text-primary">Extra Controllers: {appliedControllerQty}</div>
                                ) : (
                                  <div className="flex items-center space-x-1 sm:space-x-2">
                                    {(() => {
                                      const visual = getConsoleVisual(booking.consoleType || "");
                                      const Icon = visual.icon;
                                      return (
                                        <Icon className={`w-3 h-3 sm:w-4 sm:h-4 flex-shrink-0 ${visual.className}`} />
                                      );
                                    })()}
                                    <span className="truncate text-xs text-foreground sm:text-sm">
                                      {booking.consoleType || 'Gaming Console'}
                                    </span>
                                  </div>
                                )}
                                <PcConfirmation status={pcConfirmations.get(bookingIdToCheck)} />
                                <StartOnPcs consoleIds={sessionConsoleIds(booking)} starts={pcStarts.starts} onChanged={() => { void pcStarts.refresh(); }} />
                                {!isPcSquad && <WholePcSwitch consoleId={Number(booking.consoleId)} overview={wholePc.overview} onChanged={() => { void wholePc.refresh(); }} />}
                              </div>
                            </td>

                            {/* Time cell - unchanged */}
                            <td className="px-3 py-3 md:px-4">
                              <span className="whitespace-nowrap text-sm text-foreground">{showClock(booking.startTime, '—')} – {showClock(booking.endTime, '—')}</span>
                              {isFlexBooking(booking) && <span className="ml-1.5 rounded border border-border px-1 text-[10px] font-medium uppercase text-muted-foreground" title="Custom start time: exact minutes, not slot times">Custom</span>}
                            </td>

                            {/* Progress cell - enhanced */}
                            <td className="px-3 py-3 md:px-4">
                              <LiveSessionTiming elapsed={timer.elapsedTime || 0} remaining={remainingTime} progress={progressPercent} overtime={hasExtraTime} />
                            </td>

                            {/* Extra Time cell - unchanged */}
                            <td className="px-3 py-3 md:px-4">
                              <LiveSessionDue
                                overtime={timer.extraTime || 0}
                                paymentDue={Boolean(booking.awaitingPayment || booking.paymentDue)}
                                stale={(timer.extraTime || 0) > STALE_OVERTIME_SECONDS}
                                detail={liveStatusDetail(booking, timer.extraTime || 0)}
                                detailTitle={(timer.extraTime || 0) > STALE_OVERTIME_SECONDS ? "Check out or release this session. You will be asked when play ended." : (booking.billBookingIds?.length || 1) > 1 ? "This gamer's unpaid bookings are settled together on one bill" : undefined}
                              />
                            </td>

                            {/* Action cell - unchanged */}
                            <td className="px-3 py-3 md:px-4">
                              {!needsSettlement && typeof checkedDue !== "number" ? (
                                <PaymentCheckAction failed={checkedDue === null || !bookingIdForDue} onRetry={retryPaymentCheck} />
                              ) : isPcSquad ? (
                                <div className="flex flex-col gap-1">
                                  {needsSettlement && (
                                    <button
                                      onClick={() => {
                                        setSelectedSlot(booking);
                                        setShowOverlay(true);
                                        setError("");
                                      }}
                                      className={checkoutButtonClass}
                                    >
                                      <ReceiptText aria-hidden="true" />
                                      <span>Check out</span>
                                    </button>
                                  )}
                                </div>
                              ) : needsSettlement ? (
                                <button
                                  onClick={() => {
                                    setSelectedSlot(booking);
                                    setShowOverlay(true);
                                    setError("");
                                  }}
                                  className={checkoutButtonClass}
                                >
                                  <ReceiptText aria-hidden="true" />
                                      <span>Check out</span>
                                </button>
                              ) : (
                                <button
                                  onClick={() => handleRelease(
                                    booking.consoleType || '', 
                                    booking.game_id || '', 
                                    String(booking.consoleId || booking.consoleNumber || ''), 
                                    vendorId, 
                                    setRefreshSlots, 
                                    liveRowKey(booking), 
                                    uniqueKey
                                  )}
                                  disabled={isReleasing || !vendorId}
                                  className={releaseButtonClass}
                                >
                                  {isReleasing ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Power aria-hidden="true" />}
                                  <span>{isReleasing ? "Releasing…" : "Release"}</span>
                                </button>
                              )}
                            </td>
                          </motion.tr>
                        );
                      })}
                    </AnimatePresence>
                  ) : qrSessionCount > 0 || qrLoadState!=='ready' ? null : (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                        <motion.div
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          className="flex flex-col items-center space-y-2"
                        >
                          <Search className="h-7 w-7 text-muted-foreground sm:h-8 sm:w-8" />
                          <p className="text-xs sm:text-sm font-medium">No active sessions</p>
                          {!isConnected && <p className="text-xs">Check connection</p>}
                        </motion.div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            </div>
          </motion.div>
          ) : (
            <div className="dashboard-table-shell flex-1 min-h-0">
              {historyLoading ? (
                <SectionSkeleton variant="table" rows={6} label="Loading history" />
              ) : filteredHistoryBookings.length === 0 ? (
                <div className="dashboard-module-empty flex h-full flex-col items-center justify-center">
                  <p className="text-sm font-medium">No past sessions found</p>
                </div>
              ) : (
                <>
                <div className="lg:hidden h-full overflow-y-auto p-2">
                  <div className="space-y-2">
                    {filteredHistoryBookings.map((b: any, i: number) => {
                      const normalizedStatus = normalizeHistoryStatus(b);
                      const statusLabel = historyStatusLabel(normalizedStatus, b);
                      const systemText = labelFor(b.consoleId, "") ? `${labelFor(b.consoleId)}${b.consoleName && b.consoleName !== labelFor(b.consoleId) ? ` · ${b.consoleName}` : ""}` : `${b.consoleName || b.consoleType || "Console"}${b.consoleBrand ? ` • ${b.consoleBrand}` : ""}${b.consoleNumber ? ` • ${b.consoleNumber}` : ""}`;
                      const bookingPhone = getBookingPhone(b);
                      return (
                        <div
                          key={`history-mobile-${b.bookingId || i}-${b.date}`}
                          className="dashboard-module-card rounded-lg p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <button type="button" onClick={() => setContactOverlay({ open: true, booking: b })} className="truncate text-left text-sm font-semibold text-foreground underline-offset-2 hover:underline">{b.username || "Guest"}</button>
                              {bookingPhone && (
                                <p className="truncate text-xs text-muted-foreground">{bookingPhone}</p>
                              )}
                              <p className="truncate text-xs text-muted-foreground">{systemText}</p>
                            </div>
                            <span className={`rounded-full border px-2 py-0.5 text-xs capitalize ${historyStatusChipClass(normalizedStatus)}`}>
                              {statusLabel}
                            </span>
                          </div>
                          <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                            <p>Time: {b.time ? showRange(b.time) : "Time not available"}</p>
                            <p>Date: {formatHistoryDateLabel(b.date)}</p>
                            <p>Booking: {b.bookingId ? `#${b.bookingId}` : "-"}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="hidden h-full lg:block">
                <div className="dashboard-table-wrap h-full">
                  <table className="dashboard-module-table w-full min-w-[760px] max-md:min-w-[680px] divide-y">
                    <thead className="dashboard-module-table-head sticky top-0 z-10">
                      <tr>
                        {["Name", "System", "Time", "Progress", "Extra", "Status"].map((heading) => (
                          <th
                            key={heading}
                            scope="col"
                            className="dashboard-module-table-header px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider md:px-4"
                          >
                            {heading}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="dashboard-module-table-body divide-y">
                      {filteredHistoryBookings.map((b: any, i: number) => {
                        const normalizedStatus = normalizeHistoryStatus(b);
                        const statusLabel = historyStatusLabel(normalizedStatus, b);
                        const systemText = labelFor(b.consoleId, "") ? `${labelFor(b.consoleId)}${b.consoleName && b.consoleName !== labelFor(b.consoleId) ? ` · ${b.consoleName}` : ""}` : `${b.consoleName || b.consoleType || "Console"}${b.consoleBrand ? ` • ${b.consoleBrand}` : ""}${b.consoleNumber ? ` • ${b.consoleNumber}` : ""}`;
                        const bookingPhone = getBookingPhone(b);
                        return (
                          <tr key={`${b.bookingId || i}-${b.date}`} className="dashboard-module-row transition-colors">
                            <td className="px-3 py-3 md:px-4">
                              <button type="button" onClick={() => setContactOverlay({ open: true, booking: b })} className="text-left text-sm font-semibold text-foreground underline-offset-2 hover:underline">{b.username || "Guest"}</button>
                              {bookingPhone && (
                                <div className="text-xs text-muted-foreground inline-flex items-center gap-1">
                                  <Phone className="h-3 w-3" />
                                  <span>{bookingPhone}</span>
                                </div>
                              )}
                              <div className="text-xs text-muted-foreground">{b.bookingId ? `#${b.bookingId}` : "-"}</div>
                            </td>
                            <td className="px-3 py-3 md:px-4 text-xs text-foreground">{systemText}</td>
                            <td className="px-3 py-3 md:px-4 text-xs text-muted-foreground">{b.time ? showRange(b.time) : "Time not available"}</td>
                            <td className="px-3 py-3 md:px-4 text-xs text-muted-foreground">Ended</td>
                            <td className="px-3 py-3 md:px-4 text-xs text-muted-foreground">{formatHistoryDateLabel(b.date)}</td>
                            <td className="px-3 py-3 md:px-4">
                              <span className={`rounded-full border px-2 py-0.5 text-xs capitalize ${historyStatusChipClass(normalizedStatus)}`}>
                                {statusLabel}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                </div>
                </>
              )}
            </div>
          )}
          
          {activeTab === 'live' && isMounted && createPortal(
            <ExtraBookingOverlay
              showOverlay={showOverlay}
              setShowOverlay={setShowOverlay}
              selectedSlot={selectedSlot}
              vendorId={vendorId}
              setRefreshSlots={setRefreshSlots}
              setSelectedSlot={setSelectedSlot}
              calculateExtraTime={calculateExtraTime}
              calculateExtraAmount={calculateExtraAmount}
              formatTime={formatTime}
              releaseSlot={releaseSlot}
            />,
            document.body
          )}

          {contactOverlay.open && contactOverlay.booking && (
            <BookingQuickView
              open
              onClose={() => setContactOverlay({ open: false, booking: null })}
              userId={contactOverlay.booking.userId || contactOverlay.booking.user_id}
              booking={{
                bookingId: contactOverlay.booking.bookingId || contactOverlay.booking.bookId,
                name: contactOverlay.booking.username || "Guest User",
                phone: getBookingPhone(contactOverlay.booking) || null,
                email: getBookingEmail(contactOverlay.booking) || null,
                console: contactOverlay.booking.consoleType || null,
                when: contactOverlay.booking.startTime ? `${showClock(contactOverlay.booking.startTime)} – ${contactOverlay.booking.endTime ? showClock(contactOverlay.booking.endTime) : "open"}` : null,
                status: contactOverlay.booking.status || null,
              }}
            />
          )}

          {/* ✅ Ensure meal overlay is attached to document body (mobile-safe, no clipping) */}
          {isMounted &&
            createPortal(
              <MealDetailsModal
                isOpen={mealDetailsModal.isOpen}
                onClose={closeMealDetailsModal}
                bookingId={mealDetailsModal.bookingId}
                customerName={mealDetailsModal.customerName}
                initialMode={mealDetailsModal.mode}
                hasExistingMeals={mealDetailsModal.hasExistingMeals}
                targetMember={mealDetailsModal.targetMember}
                vendorId={String(vendorId || '')}
              />,
              document.body
            )}
        </>
      )}
    </div>
  );
}

// Shared with the station map so it opens the same End session flow.
export { formatTime, calculateExtraTime, calculateExtraAmount, releaseSlot, normalizeLiveSlot, unpaidSessions };
