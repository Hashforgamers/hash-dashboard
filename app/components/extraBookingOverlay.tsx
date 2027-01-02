import { buttonVariants } from "@/components/ui/button-variants";
import { cafeCall, rupees } from "@/lib/cafe-api";
import { creditAuthHeaders } from "@/lib/credit-auth";
import { bookingFamily, loadFamilyDirectory, setBookingFamily, type FamilyDirectory, type FamilyTag } from "@/lib/staff-family";
import { StaffFamilyPicker, type FamilyPickerHandle } from "./staff-family-picker";
import { AnimatePresence, motion } from "framer-motion";
import { IndianRupee, CreditCard, Split, Smartphone, X, CheckCircle, Loader2, Wallet, QrCode, Info } from "lucide-react";
import { billFormatter, canRoundOff, chargeUnmetered, collectLabel, kioskDueWithUnmetered, longOvertimeState, sessionStrip } from "@/lib/end-session-bill";
import { useState, useEffect, useRef } from "react";
import { BOOKING_URL } from "@/src/config/env";
import SplitPaymentInput from "./split-payment-input";
import { leftBody, leftQuery, payingPlayers, stillPlaying } from "@/lib/player-checkout";
import { LeftTimes } from "./dashboard/left-times";
import { useVisitBreakdown } from "./dashboard/visit-breakdown";
import { draftUsesCredit, rosterPlayers, splitState, takeParts, type PaymentPart, type SplitDraft, type SplitMode, type SplitPlayer } from "@/lib/split-payment";
import { playersUrl } from "@/lib/session-players";
import { SessionTimingLink } from "./session-timing-link";
import CreditAccountModal, { type MonthlyCreditAccountSummary } from "./credit-account-modal";
import { UpiQrPanel, cancelUpiQr, createUpiQr, useUpiQrPolling, type UpiQrState } from "./upi-qr-collect";
import { useTimeFormat } from "@/app/hooks/useTimeFormat";
import { TimeField } from "./time-field";
import { useStationLabels } from "@/app/hooks/useStationLabels";
import { istClockOf } from "@/lib/station-map";
import { durationLabel, endChoices, istIso } from "@/lib/desk-bill";
import { InlineSkeleton } from "@/components/ui/section-skeleton"

interface ExtraBookingOverlayProps {
  showOverlay: boolean;
  setShowOverlay: (value: boolean) => void;
  selectedSlot: any | null;
  vendorId: number | null;
  setRefreshSlots: (value: boolean | ((prev: boolean) => boolean)) => void;
  setSelectedSlot: (value: any | null) => void;
  calculateExtraTime: (endTime: string, date: string) => number;
  calculateExtraAmount: (extraSeconds: number, ratePerHour: number) => number;
  formatTime: (seconds: number) => string;
  releaseSlot: (consoleType: string, gameId: string, consoleId: string, vendorId: any, setRefreshSlots: any) => Promise<{ok:boolean;partial_release:boolean;payload:unknown}>;
}

interface PaymentSummaryLineItem {
  transaction_id: number;
  booking_id?: number;
  payment_use_case?: string;
  booking_type?: string;
  mode_of_payment?: string;
  settlement_status?: string;
  line_total: number;
  components?: {
    base_amount?: number;
    meals_amount?: number;
    controller_amount?: number;
    waive_off_amount?: number;
    cgst_amount?: number;
    sgst_amount?: number;
    igst_amount?: number;
  };
}

interface PaymentSummary {
  total_charged: number;
  amount_paid: number;
  amount_due: number;
  line_items: PaymentSummaryLineItem[];
}

interface OvertimeQuote {
  overtime_seconds: number;
  rate_per_hour: number;
  gross_amount: number;
  already_recorded: number;
  amount: number;
  scheduled_end: string;
  priced_until: string;
  needs_end_time: boolean;
  // Added when the server priced extra play from the cafe's own rate card.
  pricing_source?: "rate_card" | "booked_rate" | "slot_rate";
  rate_card?: { name?: string | null; profile?: string | null; revision?: number | null } | null;
  booked_minutes?: number;
  players?: number;
  // Each player's equal share of `amount`.
  amount_per_player?: number;
  /** Each player's own extra time, by the minutes they stayed. */
  by_player?: { position: number; amount: number }[];
  // false: the cafe chose not to charge extra time (Settings > Session timing).
  charge_extra_time?: boolean;
  // Most extra minutes staff may leave uncharged; 0 or missing = switched off.
  round_off_limit_minutes?: number;
}

// Kiosk-metered play past the booking, billed by the dashboard session engine.
interface RuntimeBill {
  revision: number;
  ended_at: string | null;
  billing: {
    total_paise: number;
    wallet_funded_paise: number;
    amount_due_paise: number;
    requires_reconciliation?: boolean;
    cafe_policy_credit_paise?: number;
    pricing_error?: string;
  };
  // Additive (hfg-dashboard): play past the paid end that staff may round off; null when it is switched off.
  round_off?: { limit_minutes: number; extra_seconds: number; amount_paise: number } | null;
  // Additive (hfg-dashboard): play the kiosk did not meter because it stopped reporting.
  offline_overtime?: { last_seen_at: string; metered_until: string; unmetered_seconds: number; extra_paise: number; until: string } | null;
}

// Desk payment modes the session engine records for kiosk extra time. Credit and
// Hash UPI QR move the PC time onto the booking bill and collect it there.
const KIOSK_METHODS: Record<string, string> = { cash: "cash", card: "card", upi: "cafe_upi", credit: "booking_bill", upi_qr: "booking_bill", split: "booking_bill" };
const SPLIT_MODES: SplitMode[] = ["cash", "upi", "card", "monthly_credit"];

// "2026-11-22T04:28" in IST, for the datetime-local input.
const istInputValue = (date: Date) =>
  new Date(date.getTime() + 330 * 60 * 1000).toISOString().slice(0, 16);

// Unused paid time when play ends before the booked end (hfg-booking services/early_release.py).
interface ReleaseQuote {
  booking_ids: number[];
  booked_start: string;
  booked_end: string;
  booked_minutes: number;
  played_minutes: number;
  unused_minutes: number;
  eligible: boolean;
  paid_amount: number;
  pending_amount: number;
  return_amount: number;
  pending_reduction: number;
  policy: string;
  min_unused_minutes: number;
  modes: string[];
  default_mode: string;
  refund_method: string;
  recorded: { mode: string; amount: number } | null;
}

/** Each player of a PC group has their own PC, ended on its own. */
const isPcGroup = (slot: any) => String(slot?.squadDetails?.console_group || slot?.consoleType || "").toLowerCase().startsWith("pc");

const istDate = (naive?: string | null) => (naive ? new Date(`${naive.slice(0, 19)}+05:30`) : null);
const clockOfIso = (naive?: string | null) => (naive ? naive.slice(11, 16) : "");
// Session-engine times are UTC ("…Z"); show them on the cafe clock.
const utcClock = (iso?: string | null) => (iso && Number.isFinite(Date.parse(iso)) ? istClockOf(Date.parse(iso)) : "");

interface VendorUserSummary {
  id?: number;
  name: string;
  email: string;
  phone: string;
}

const SettlementOverlay: React.FC<ExtraBookingOverlayProps> = ({
  showOverlay,
  setShowOverlay,
  selectedSlot,
  vendorId,
  setRefreshSlots,
  setSelectedSlot,
  calculateExtraTime,
  calculateExtraAmount,
  formatTime,
  releaseSlot,
}) => {
  const { time: showClock } = useTimeFormat();
  const { labelFor, machineName } = useStationLabels();
  const [paymentMode, setPaymentMode] = useState("cash");
  const [loading, setLoading] = useState(false);
  const [splitDraft, setSplitDraft] = useState<SplitDraft>({});
  const [roster, setRoster] = useState<SplitPlayer[]>([]);
  const [waiveOffAmount, setWaiveOffAmount] = useState<string>("");
  const [waiveOffError, setWaiveOffError] = useState("");
  const [settlementError,setSettlementError] = useState("");
  const settlementKey = useRef("");
  const [frozenExtraSeconds, setFrozenExtraSeconds] = useState(0);
  const [settlementPausedAt, setSettlementPausedAt] = useState<Date | null>(null);
  const [paymentSummary, setPaymentSummary] = useState<PaymentSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryVersion,setSummaryVersion] = useState(0);
  const [summaryBookingId,setSummaryBookingId] = useState<number|null>(null);
  const [summaryError, setSummaryError] = useState("");
  const [creditAccount, setCreditAccount] = useState<MonthlyCreditAccountSummary | null>(null);
  const [creditAccountLoading, setCreditAccountLoading] = useState(false);
  const [creditAccountError, setCreditAccountError] = useState("");
  const [selectedUserProfile, setSelectedUserProfile] = useState<VendorUserSummary | null>(null);
  const [showCreditAccountModal, setShowCreditAccountModal] = useState(false);
  // Family of the owner or staff: they played, that employee pays. Saved when the session is ended.
  const [familyDirectory, setFamilyDirectory] = useState<FamilyDirectory | null>(null);
  const [savedFamily, setSavedFamily] = useState<FamilyTag | null>(null);
  const [familyMode, setFamilyMode] = useState(false);
  const [family, setFamily] = useState<FamilyTag | null>(null);
  const familyPicker = useRef<FamilyPickerHandle>(null);
  const savingFamily = useRef(false);
  // End session saved a family member who was only typed in: settle once this render has them.
  const [settleFor, setSettleFor] = useState<number | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [upiQr, setUpiQr] = useState<UpiQrState | null>(null);
  const qrReleaseStarted = useRef(false);
  // Kiosk sessions meter their own extra time; it is billed on this same screen.
  const runtimeId = selectedSlot?.runtime?.runtime_id as string | undefined;
  const meteredByKiosk = Boolean(runtimeId);
  const [runtimeBill, setRuntimeBill] = useState<RuntimeBill | null>(null);
  // Staff confirmed the gamer kept playing while the PC kiosk was not reporting.
  // Unreported play is charged by default; staff can switch it off for this checkout.
  const [skipOffline, setSkipOffline] = useState(false);
  // Staff tapped "Round off": a few extra minutes are not charged. Only counts while the bill is within the cafe's limit.
  const [roundOffChosen, setRoundOffChosen] = useState(false);
  useEffect(() => { if (!showOverlay) { setSkipOffline(false); setRoundOffChosen(false) } }, [showOverlay]);
  const [runtimeError, setRuntimeError] = useState("");
  const runtimeLock = useRef(false);
  // A closed session left only its bill: no running clock and no PC to free.
  const sessionClosed = Boolean(selectedSlot?.awaitingPayment);
  const noOvertime = meteredByKiosk || sessionClosed;
  // One bill per gamer: every booking the row stands for (back-to-back slots
  // and earlier unpaid sessions) is totalled and settled together.
  const groupBookingIds: number[] = (() => {
    const raw = [selectedSlot?.bookingId || selectedSlot?.bookId, ...(selectedSlot?.billBookingIds || selectedSlot?.awaitingBookingIds || [])];
    return Array.from(new Set<number>(raw.map(Number).filter((n: number) => Number.isFinite(n) && n > 0)));
  })();
  const isGroupBill = groupBookingIds.length > 1;
  // Each player's own play and food, so a split starts from what they really owe. Not for a bill that also holds another visit.
  const visit = useVisitBreakdown(showOverlay ? vendorId : null, groupBookingIds);
  // Players who left before the end: they pay no extra time after that.
  const [left, setLeft] = useState<Record<number, string>>({});
  const [overtimeQuote, setOvertimeQuote] = useState<OvertimeQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const [playedUntil, setPlayedUntil] = useState("");
  // "When did play end?" as one tap: now, at the booked end, or a few minutes back.
  const [endKey, setEndKey] = useState("now");
  const [releaseQuote, setReleaseQuote] = useState<ReleaseQuote | null>(null);
  const [returnMode, setReturnMode] = useState("");
  const [discountKey, setDiscountKey] = useState<"none" | "10" | "20" | "custom">("none");

  // Focus management for accessibility
  useEffect(() => {
    if (showOverlay && overlayRef.current) {
      overlayRef.current.focus();
    }
  }, [showOverlay]);

  const resolveBookingId = (slot: any | null): number | null => {
    if (!slot) return null;
    const rawId = slot.bookingId || slot.bookId;
    const parsed = Number(rawId);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  };

  const normalizeBookingType = (type?: string) => String(type || "").toLowerCase().trim();

  useEffect(() => {
    const bookingId = resolveBookingId(selectedSlot);
    if (!showOverlay || !vendorId || !bookingId) return;
    let alive = true;
    // Without this list the option stays hidden; the checkout works as before.
    loadFamilyDirectory(vendorId).then((data) => { if (alive) setFamilyDirectory(data); }).catch(() => {});
    void bookingFamily(vendorId, bookingId).then((tag) => {
      if (alive && tag) { setSavedFamily(tag); setFamily(tag); setFamilyMode(true); }
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showOverlay, selectedSlot, vendorId]);

  // Who is playing, so a squad can be billed player by player. Without the list, Split works by method.
  useEffect(() => {
    const bookingId = resolveBookingId(selectedSlot);
    setRoster([]); setSplitDraft({});
    if (!showOverlay || !vendorId || !bookingId) return;
    const abort = new AbortController();
    fetch(playersUrl(BOOKING_URL, vendorId, bookingId), { headers: creditAuthHeaders(), cache: "no-store", signal: abort.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => { if (!abort.signal.aborted && Array.isArray(data?.players)) setRoster(rosterPlayers(data.players)); })
      .catch(() => {});
    return () => abort.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showOverlay, resolveBookingId(selectedSlot), vendorId]);

  const isExtraType = (type?: string) => {
    const normalized = normalizeBookingType(type);
    return normalized === "extra" || normalized === "additional_meals";
  };

  useEffect(() => {
    if (!showOverlay || !selectedSlot) {
      setSummaryLoading(false);
      return;
    }

    setPaymentSummary(null);
    setSummaryBookingId(null);
    setSummaryError("");
    const bookingId = resolveBookingId(selectedSlot);
    if (!bookingId) {
      setSummaryLoading(false);
      setPaymentSummary(null);
      setSummaryError("Cannot load settlement: booking ID is missing.");
      return;
    }

    setSettlementError("");
    settlementKey.current = crypto.randomUUID();
    let isMounted = true;
    const controller = new AbortController();
    const token = localStorage.getItem("jwtToken");

    const fetchPaymentSummary = async () => {
      try {
        setSummaryLoading(true);
        setSummaryError("");
        const ids = isGroupBill ? groupBookingIds : [bookingId];
        const summaries = await Promise.all(ids.map(async (id) => {
          const response = await fetch(`${BOOKING_URL}/api/booking/${id}/payment-summary`, {
            method: "GET",
            cache: "no-store",
            headers: {
              "Content-Type": "application/json",
              ...creditAuthHeaders(),
            },
            signal: controller.signal,
          });
          if (!response.ok) {
            throw new Error(`Failed to fetch payment summary (${response.status})`);
          }
          const result = await response.json();
          if (!result?.success || !result?.financial_summary) {
            throw new Error("The server did not return a valid payment summary.");
          }
          const summary = result.financial_summary as PaymentSummary;
          return { ...summary, line_items: (summary.line_items || []).map((item) => ({ ...item, booking_id: id })) };
        }));
        if (isMounted) {
          setPaymentSummary({
            total_charged: summaries.reduce((sum, x) => sum + Number(x.total_charged || 0), 0),
            amount_paid: summaries.reduce((sum, x) => sum + Number(x.amount_paid || 0), 0),
            amount_due: summaries.reduce((sum, x) => sum + Number(x.amount_due || 0), 0),
            line_items: summaries.flatMap((x) => x.line_items),
          });
          setSummaryBookingId(bookingId);
        }
      } catch (error: any) {
        if (error?.name === "AbortError") return;
        if (isMounted) {
          setPaymentSummary(null);
          setSummaryError("Unable to verify settlement amounts. Retry to load the latest charges.");
        }
      } finally {
        if (isMounted) {
          setSummaryLoading(false);
        }
      }
    };

    fetchPaymentSummary();
    return () => {
      isMounted = false;
      controller.abort();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showOverlay, selectedSlot, summaryVersion]);

  const leftKey = leftQuery(left);
  useEffect(() => { setLeft({}); }, [showOverlay, selectedSlot]);

  useEffect(() => {
    if (!showOverlay || !selectedSlot) {
      setFrozenExtraSeconds(0);
      setSettlementPausedAt(null);
      setOvertimeQuote(null);
      return;
    }
    setSettlementPausedAt(new Date());
    const bookingId = resolveBookingId(selectedSlot);
    if (noOvertime || !bookingId) {
      setFrozenExtraSeconds(0);
      setOvertimeQuote(null);
      setQuoteError(bookingId ? "" : "Cannot price extra time: booking ID is missing.");
      return;
    }
    const controller = new AbortController();
    const params = new URLSearchParams();
    const consoleId = selectedSlot.consoleId || selectedSlot.consoleNumber;
    if (consoleId) params.set("console_id", String(consoleId));
    if (playedUntil) params.set("played_until", playedUntil);
    if (leftKey) params.set("left", leftKey);
    setQuoteLoading(true);
    setQuoteError("");
    fetch(`${BOOKING_URL}/api/booking/${bookingId}/overtime-quote?${params}`, {
      cache: "no-store",
      headers: { "Content-Type": "application/json", ...creditAuthHeaders() },
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data?.quote) throw new Error(data?.message || "Could not price extra time");
        setOvertimeQuote(data.quote as OvertimeQuote);
        setFrozenExtraSeconds(Number(data.quote.overtime_seconds || 0));
      })
      .catch((error) => {
        if (error?.name === "AbortError") return;
        setOvertimeQuote(null);
        setQuoteError(error instanceof Error ? error.message : "Could not price extra time");
      })
      .finally(() => setQuoteLoading(false));
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showOverlay, selectedSlot, noOvertime, playedUntil, leftKey, summaryVersion]);

  useEffect(() => {
    const bookingId = resolveBookingId(selectedSlot);
    if (!showOverlay || !selectedSlot || noOvertime || !bookingId || !vendorId) {
      setReleaseQuote(null);
      return;
    }
    const controller = new AbortController();
    const params = new URLSearchParams();
    const consoleId = selectedSlot.consoleId || selectedSlot.consoleNumber;
    if (consoleId) params.set("console_id", String(consoleId));
    if (playedUntil) params.set("ended_at", `${playedUntil.slice(0, 16)}:00`);
    fetch(`${BOOKING_URL}/api/vendor/${vendorId}/booking/${bookingId}/release-quote?${params}`, {
      cache: "no-store",
      headers: { "Content-Type": "application/json", ...creditAuthHeaders() },
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        // An older booking service has no early release yet: the dialog works as before.
        if (!response.ok || !data?.quote) { setReleaseQuote(null); return; }
        const quote = data.quote as ReleaseQuote;
        setReleaseQuote(quote);
        setReturnMode((mode) => (quote.modes.includes(mode) ? mode : quote.default_mode));
      })
      .catch((error) => { if (error?.name !== "AbortError") setReleaseQuote(null); });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showOverlay, selectedSlot, noOvertime, playedUntil, summaryVersion, vendorId]);

  const recordEarlyRelease = async (bookingId: number) => {
    const response = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/booking/${bookingId}/early-release`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...creditAuthHeaders() },
      body: JSON.stringify({
        mode: returnAmount > 0 ? returnMode : undefined,
        refund_method: returnMode === "refund" ? releaseQuote?.refund_method : undefined,
        ended_at: playedUntil ? `${playedUntil.slice(0, 16)}:00` : undefined,
        console_id: selectedSlot?.consoleId || selectedSlot?.consoleNumber || undefined,
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data?.message || "Could not record the unused time. Try again.");
    return data;
  };

  useEffect(() => {
    if (!showOverlay || !runtimeId || !vendorId) {
      setRuntimeBill(null);
      setRuntimeError("");
      return;
    }
    let alive = true;
    const refresh = async () => {
      if (runtimeLock.current) return;
      try {
        const bill = await cafeCall<RuntimeBill>(`/${vendorId}/extensions/${runtimeId}`);
        if (alive && !runtimeLock.current) { setRuntimeBill(bill); setRuntimeError(""); }
      } catch (error) {
        if (alive) setRuntimeError(error instanceof Error ? error.message : "Could not load PC extra time");
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 10000);
    return () => { alive = false; clearInterval(timer); };
  }, [showOverlay, runtimeId, vendorId, summaryVersion]);

  // Stops the PC, then records its extra time with the same payment method.
  // Returns false when the final figure moved and staff should look again.
  const settleKioskTime = async (shownDuePaise: number, bookingId: number | string): Promise<boolean> => {
    if (!runtimeId || !vendorId) return true;
    const prefix = `/${vendorId}/extensions/${runtimeId}`;
    runtimeLock.current = true;
    try {
      let bill = await cafeCall<RuntimeBill>(prefix);
      if (!bill.ended_at) {
        bill = await cafeCall<RuntimeBill>(`${prefix}/end`, { mode: "now", revision: bill.revision, idempotency_key: `checkout-${runtimeId}-${bill.revision}-end${countOffline ? "-offline" : ""}`, count_offline_play: countOffline || undefined });
      }
      setRuntimeBill(bill);
      if (bill.billing.requires_reconciliation) {
        throw new Error(bill.billing.pricing_error || "PC extra time could not be priced. Refresh and try again.");
      }
      if (roundOff) {
        bill = await cafeCall<RuntimeBill>(`${prefix}/round-off`, { revision: bill.revision, idempotency_key: `checkout-${runtimeId}-round-off` });
        setRuntimeBill(bill);
      }
      const due = bill.billing.amount_due_paise;
      if (due > shownDuePaise + 100) {
        setSettlementError(`The PC is now stopped and its extra time came to ${rupees(due)}. Check the new total and confirm again.`);
        return false;
      }
      if (due > 0) {
        const method = kioskOnBill ? "booking_bill" : (KIOSK_METHODS[paymentMode] || "cash");
        bill = await cafeCall<RuntimeBill>(`${prefix}/settle`, { method, amount_paise: due, revision: bill.revision, idempotency_key: `checkout-${runtimeId}-${bill.revision}-settle-${method}` });
        setRuntimeBill(bill);
      }
      if (kioskOnBill && (due > 0 || bill.billing.amount_due_paise === 0)) {
        // Put the moved PC time on the booking bill so the discount, credit or UPI QR covers it.
        await createExtraBooking({
          consoleNumber: selectedSlot.consoleId || selectedSlot.consoleNumber,
          consoleType: selectedSlot.consoleType,
          date: String(selectedSlot.date || "").slice(0, 10),
          booking_id: bookingId,
          slotId: selectedSlot.slotId,
          userId: selectedSlot.userId,
          username: selectedSlot.username,
          gameId: selectedSlot.game_id,
          vendorId,
          modeOfPayment: "pending",
          kiosk_transfer: true,
        }).catch((error: unknown) => {
          // Nothing moved (no extra time) is fine; anything else must stop checkout.
          if (!(error instanceof Error && /No PC extra time was moved/.test(error.message))) throw error;
        });
      }
      return true;
    } finally {
      runtimeLock.current = false;
    }
  };

  // Each player's own extra time; missing on an older booking service.
  const extraByPlayer = overtimeQuote?.by_player ? Object.fromEntries(overtimeQuote.by_player.map((one) => [one.position, one.amount])) : null;
  const squad = visit && groupBookingIds.every((id) => visit.booking_ids.includes(id))
    ? payingPlayers(roster, visit, roundOffChosen ? null : extraByPlayer) : roster;
  const staying = visit ? stillPlaying(visit) : [];
  const asksWhoStayed = !noOvertime && staying.length > 1 && extraByPlayer !== null && overtimeQuote?.charge_extra_time !== false
    && overtimeQuote!.overtime_seconds >= 60 && !isPcGroup(selectedSlot);

  const usesCredit = paymentMode === "credit" || (paymentMode === "split" && draftUsesCredit(splitDraft, squad));
  useEffect(() => {
    if (!showOverlay || !selectedSlot || !vendorId || !usesCredit) return;

    let cancelled = false;
    const token = localStorage.getItem("rbac_access_token_v1") || localStorage.getItem("jwtToken");
    const headers = {
      "Content-Type": "application/json",
      ...creditAuthHeaders(),
    };

    const loadCreditState = async () => {
      setCreditAccountLoading(true);
      setCreditAccountError("");
      try {
        const [usersRes, accountsRes] = await Promise.all([
          fetch(`${BOOKING_URL}/api/vendor/${vendorId}/users`, { headers }),
          fetch(`${BOOKING_URL}/api/vendor/${vendorId}/monthly-credit/accounts`, { headers }),
        ]);
        const usersData = await usersRes.json();
        const accountsData = await accountsRes.json();
        if (!usersRes.ok) {
          throw new Error(usersData?.message || usersData?.error || "Unable to load customer details");
        }
        if (!accountsRes.ok) {
          throw new Error(accountsData?.message || accountsData?.error || "Unable to load credit account");
        }
        const users = Array.isArray(usersData) ? usersData : [];
        // A staff family session goes on the employee's credit, not the family member's.
        const matchedUser = family?.creditUserId ? {
          ...users.find((row: any) => Number(row.id) === family.creditUserId), id: family.creditUserId, name: family.staffName,
        } :
          users.find((row: any) => Number(row.id) === Number(selectedSlot.userId)) ||
          users.find((row: any) => String(row.name || "").trim().toLowerCase() === String(selectedSlot.username || "").trim().toLowerCase()) ||
          null;
        const accounts = Array.isArray(accountsData?.accounts) ? accountsData.accounts : [];
        const matchedAccount = matchedUser?.id
          ? accounts.find((row: any) => Number(row.user_id) === Number(matchedUser.id))
          : null;

        if (!cancelled) {
          setSelectedUserProfile(matchedUser);
          setCreditAccount(matchedAccount || null);
        }
      } catch (error: any) {
        if (!cancelled) {
          setCreditAccount(null);
          setCreditAccountError(error?.message || "Unable to load credit status");
        }
      } finally {
        if (!cancelled) setCreditAccountLoading(false);
      }
    };

    loadCreditState();
    return () => {
      cancelled = true;
    };
  }, [showOverlay, selectedSlot, vendorId, usesCredit, family?.creditUserId, family?.staffName]);

  // Create extra booking function
  const createExtraBooking = async (payload: any) => {
    try {
      const response = await fetch(`${BOOKING_URL}/api/extraBooking`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...creditAuthHeaders(),
        },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.message || data?.error || "Failed to create extra booking");
      }
      return data;
    } catch (error) {
      console.error("Error creating extra booking:", error);
      throw error;
    }
  };

  const settlePendingBookingCharges = async (
    bookingId: number,
    mode: string,
    waiveOffAmount: number,
    bookingTypes?: string[],
    payments?: PaymentPart[]
  ) => {
    const response = await fetch(`${BOOKING_URL}/api/booking/${bookingId}/settle-pending`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...creditAuthHeaders(),
      },
      body: JSON.stringify({
        mode_of_payment: mode,
        waive_off_amount: waiveOffAmount,
        payments,
        booking_types: bookingTypes && bookingTypes.length > 0 ? bookingTypes : ["extra", "additional_meals"],
      }),
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data?.message || data?.error || "Failed to settle pending charges");
    }
    return data;
  };

  const qrNow = useUpiQrPolling(vendorId, upiQr, setUpiQr);

  // The server prices the QR from the booking's pending rows; the customer pays HFG's Razorpay account.
  const startUpiQr = async (bookingId: number, waiveOff: number, bookingTypes: string[]) => {
    if (!vendorId) return;
    qrReleaseStarted.current = false;
    setUpiQr(await createUpiQr(vendorId, bookingId, { booking_types: bookingTypes, waive_off_amount: waiveOff }));
  };

  const handleCancelUpiQr = async () => {
    if (!vendorId) return;
    try {
      // A payment can land just before cancelling; keep showing it so the session still ends.
      setUpiQr(await cancelUpiQr(vendorId, upiQr));
    } catch (err) {
      setSettlementError(err instanceof Error ? err.message : "Could not cancel the QR.");
    }
  };

  // Paid: the bill is already marked paid server-side, so free the console automatically.
  useEffect(() => {
    if (upiQr?.status !== "paid" || qrReleaseStarted.current) return;
    qrReleaseStarted.current = true;
    setLoading(true);
    setSettlementError("");
    releaseAndClose()
      .then((released) => { if (released) setUpiQr(null); })
      .catch((err) => {
        setSettlementError(err instanceof Error ? err.message : "Payment received, but the console could not be released. Use Release.");
        setLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upiQr?.status]);

  // Frees the console(s) once the bill is settled, by any payment method.
  const releaseAndClose = async (): Promise<boolean> => {
    if (!selectedSlot || !vendorId) return false;
    const squadDetails = (selectedSlot?.squadDetails && typeof selectedSlot.squadDetails === "object")
      ? selectedSlot.squadDetails
      : {};
    const isPcSquad = String(squadDetails?.console_group || "").toLowerCase() === "pc"
      && Number(squadDetails?.player_count || selectedSlot?.squadPlayerCount || 1) > 1;

    const requestedConsoleIds = isPcSquad && Array.isArray(squadDetails?.assigned_console_ids)
      ? squadDetails.assigned_console_ids
      : [selectedSlot.consoleId || selectedSlot.consoleNumber];
    const releaseConsoleIds = Array.from(
      new Set(
        requestedConsoleIds
          .map((id: any) => Number(id))
          .filter((id: number) => Number.isFinite(id) && id > 0)
      )
    );

    let success = true;
    // The PC was already freed when the session closed and may now be someone
    // else's; releasing it again would end their session.
    for (const consoleId of sessionClosed ? [] : releaseConsoleIds) {
      const released = await releaseSlot(
        selectedSlot.consoleType,
        selectedSlot.game_id,
        String(consoleId),
        vendorId,
        setRefreshSlots
      );
      success = success && released.ok;
    }

    if (success) {
      // ✅ CRITICAL: On SUCCESS - Update UI immediately (exactly like release button)
      
      // ✅ Trigger refresh to update both CurrentSlots and BookingStats
      setRefreshSlots((prev) => !prev);
      
      // ✅ Dispatch global refresh event
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("refresh-dashboard"));
      }
      
      // ✅ Close overlay and reset state IMMEDIATELY (like release button)
      setShowOverlay(false);
      setSelectedSlot(null);
      setWaiveOffAmount("");
      setSettlementError("");
      setLoading(false);
      
      return true;
    } else {
      // ✅ Release failed - show error, don't close overlay
      setSettlementError("Failed to release slot. Please try again.");
      setLoading(false);
      return false;
    }
  };

  // ✅ FIXED: Handle settle function with IMMEDIATE UI updates (exactly like release button)
  const handleSettle = async () => {
    if (!selectedSlot || !vendorId) {
      setSettlementError("Invalid slot or vendor information");
      return;
    }
    const bookingId = resolveBookingId(selectedSlot);
    if (!bookingId) {
      setSettlementError("Missing booking ID for settlement");
      return;
    }

    if (loading) return;
    if (!noOvertime && (!overtimeQuote || quoteLoading)) {
      setSettlementError(quoteError || "Extra time is still being priced. Try again in a moment.");
      return;
    }
    if (longOvertime.blocker) {
      setSettlementError(longOvertime.blocker);
      return;
    }
    if (kioskBlocker) {
      setSettlementError(kioskBlocker);
      return;
    }
    if (familyMode && !family) {
      if (savingFamily.current) return;
      savingFamily.current = true;
      setSettlementError("");
      const typed = await (familyPicker.current?.saveTyped() ?? Promise.resolve("none" as const)).finally(() => { savingFamily.current = false; });
      if (typed === "stopped") return;
      if (typed !== "none") {
        // Credit needs a look first: the payer's account is only loaded now.
        if (usesCredit) setSettlementError(`${typed.name} is saved under ${typed.staffName}. Check ${typed.staffName}'s credit, then press the button again.`);
        else setSettleFor(typed.memberId);
        return;
      }
      setSettlementError("Choose who pays and which family member played, or switch back to Gamer.");
      return;
    }
    if (paymentMode === "split" && payableAmount > 0 && !split.ok) {
      setSettlementError("Enter amounts that add up to the bill.");
      return;
    }
    setSettlementError("");
    setLoading(true);
    // Set only for a split payment; otherwise the whole bill is one method.
    let partsLeft = paymentMode === "split" && payableAmount > 0 ? split.parts : undefined;
    const extraTime = frozenExtraSeconds;
    const amount = computedExtraAmount;
    // Unpaid gaming time not played comes off what is collected (cafe policy decides).
    const parsedWaiveOff = Math.min((parseFloat(waiveOffAmount) || 0) + pendingReduction, dueBeforeWaive + kioskDue);

    const extraBookingPayload = {
      consoleNumber: selectedSlot.consoleId || selectedSlot.consoleNumber,
      consoleType: selectedSlot.consoleType,
      date: String(selectedSlot.date || "").slice(0,10),
      booking_id: bookingId,
      reference_id: `settlement-${settlementKey.current}`,
      slotId: selectedSlot.slotId,
      userId: selectedSlot.userId,
      username: selectedSlot.username,
      amount: amount,
      gameId: selectedSlot.game_id,
      vendorId: vendorId,
      modeOfPayment: "pending",
      waiveOffAmount: 0,
      played_until: playedUntil || undefined,
      left: leftKey ? leftBody(left) : undefined,
      // Collect with "Now" selected is the staff confirmation the server asks for on 3h+ overtime.
      confirm_full_overtime: longOvertime.confirmFull,
    };

    try {
      // First, so a credit charge goes to the right person.
      if (family?.memberId !== savedFamily?.memberId) {
        await setBookingFamily(vendorId, bookingId, groupBookingIds, family?.memberId ?? null);
        setSavedFamily(family);
      }
      if (releaseQuote && !releaseQuote.recorded && (returnAmount > 0 || pendingReduction > 0)) {
        await recordEarlyRelease(bookingId);
      }
      if (meteredByKiosk && !(await settleKioskTime(kioskDuePaise, bookingId))) {
        setLoading(false);
        return;
      }
      if (amount > 0) {
        await createExtraBooking(extraBookingPayload);
      } else if (roundOff && !noOvertime) {
        // Priced at the moment on screen, so a slow tap cannot push it over the limit.
        await createExtraBooking({ ...extraBookingPayload, round_off: true, played_until: playedUntil || overtimeQuote?.priced_until });
      } else if (leftKey && !noOvertime) {
        // Nothing to charge, but the bill still shows when each player left.
        await createExtraBooking(extraBookingPayload);
      }
      const pendingTypes = (paymentSummary?.line_items || [])
        .filter((item) => isPendingStatus(item.settlement_status))
        .map((item) => normalizeBookingType(item.booking_type))
        .filter((type) => type && type !== "settlement_waive_off");
      const bookingTypesSet = new Set(pendingTypes);
      if (amount > 0 || kioskOnBill) {
        bookingTypesSet.add("extra");
      }
      if (pendingMealsAmount > 0) {
        bookingTypesSet.add("additional_meals");
      }
      const bookingTypesPayload = bookingTypesSet.size > 0
        ? Array.from(bookingTypesSet)
        : ["extra", "additional_meals"];

      const settleMode = paymentMode === "credit" ? "monthly_credit" : paymentMode === "upi_qr" ? "upi"
        : paymentMode === "split" ? partsLeft?.[0]?.mode || "cash" : paymentMode;
      if (isGroupBill) {
        // Settle every unpaid session of this gamer; the discount is used up
        // booking by booking so no single bill goes below zero.
        let waiveLeft = parsedWaiveOff;
        const primaryId = Number(bookingId);
        for (const id of groupBookingIds) {
          const items = (paymentSummary?.line_items || []).filter((item) =>
            item.booking_id === id && isPendingStatus(item.settlement_status)
            && normalizeBookingType(item.booking_type) !== "settlement_waive_off");
          // Extra time just created is recorded on the booking being checked out.
          // PC time moved to the bill is also on the booking being checked out.
          const overtime = id === primaryId ? amount + (kioskOnBill ? kioskDue : 0) : 0;
          const due = items.reduce((sum, item) => sum + Number(item.line_total || 0), 0) + overtime;
          if (due <= 0.009) continue;
          const waive = Math.min(waiveLeft, due);
          waiveLeft -= waive;
          const types = new Set(items.map((item) => normalizeBookingType(item.booking_type)).filter(Boolean));
          if (overtime > 0) types.add("extra");
          const share = partsLeft && takeParts(partsLeft, due - waive);
          if (share) partsLeft = share.rest;
          await settlePendingBookingCharges(id, share?.taken[0]?.mode || settleMode, waive, types.size > 0 ? Array.from(types) : bookingTypesPayload,
            share?.taken.length ? share.taken : undefined);
        }
        await releaseAndClose();
        return;
      }
      if (paymentMode === "upi_qr" && bookingPayable > 0) {
        await startUpiQr(bookingId, parsedWaiveOff, bookingTypesPayload);
        setLoading(false);
        return;
      }
      await settlePendingBookingCharges(bookingId, settleMode, parsedWaiveOff, bookingTypesPayload, partsLeft);

      await releaseAndClose();

    } catch (err) {
      console.error('💰 Settle process failed:', err);
      
      // ✅ On ERROR - Show error, don't close overlay (let user retry)
      setSettlementError(err instanceof Error ? err.message : "Could not end the session. Try again.");
      setLoading(false);
      
      // ✅ Don't close overlay on error - let user try again
    }
  };

  useEffect(() => {
    if (settleFor === null) return;
    setSettleFor(null);
    if (familyMode && family?.memberId === settleFor) void handleSettle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settleFor]);

  const isPendingStatus = (status?: string) =>
    ["pending", "unpaid", "due"].includes(String(status || "").toLowerCase());

  // Handle waive-off amount change with validation
  const handleWaiveOffChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!selectedSlot) return;
    const value = e.target.value;
    // Allow only numbers and decimals (e.g., "123.45" or "")
    if (value === "" || /^[0-9]{0,6}(\.[0-9]{0,2})?$/.test(value)) {
      setWaiveOffAmount(value);
      const parsedValue = parseFloat(value) || 0;
      const localPendingMeals = (paymentSummary?.line_items || [])
        .filter((item) => String(item.booking_type || "").toLowerCase() === "additional_meals" && isPendingStatus(item.settlement_status))
        .reduce((sum, item) => sum + Number(item.line_total || 0), 0);
      const localPendingExtra = (paymentSummary?.line_items || [])
        .filter((item) => String(item.booking_type || "").toLowerCase() === "extra" && isPendingStatus(item.settlement_status))
        .reduce((sum, item) => sum + Number(item.line_total || 0), 0);
      const localPendingBase = (paymentSummary?.line_items || [])
        .filter((item) => !isExtraType(item.booking_type) && isPendingStatus(item.settlement_status))
        .reduce((sum, item) => sum + Number(item.line_total || 0), 0);
      // Extra PC time can be discounted too, so the cap is the whole bill.
      const maxWaiveOff = Math.max(dueBeforeWaive + kioskDue - pendingReduction, 0);
      if (parsedValue < 0) {
        setWaiveOffError("Discount cannot be negative");
        setWaiveOffAmount("");
      } else if (parsedValue > maxWaiveOff) {
        setWaiveOffError(`Discount cannot exceed ₹${maxWaiveOff.toFixed(2)}`);
        setWaiveOffAmount(maxWaiveOff.toString());
      } else {
        setWaiveOffError("");
      }
    }
  };

  const computedExtraSeconds = frozenExtraSeconds;
  const pendingMealsAmount = (paymentSummary?.line_items || [])
    .filter((item) => String(item.booking_type || "").toLowerCase() === "additional_meals" && isPendingStatus(item.settlement_status))
    .reduce((sum, item) => sum + Number(item.line_total || 0), 0);
  const historicalPendingExtraAmount = (paymentSummary?.line_items || [])
    .filter((item) => String(item.booking_type || "").toLowerCase() === "extra" && isPendingStatus(item.settlement_status))
    .reduce((sum, item) => sum + Number(item.line_total || 0), 0);
  const pendingBaseAmount = (paymentSummary?.line_items || [])
    .filter((item) => !isExtraType(item.booking_type) && isPendingStatus(item.settlement_status))
    .reduce((sum, item) => sum + Number(item.line_total || 0), 0);
  const isSettledStatus = (status?: string) =>
    ["completed", "done", "settled", "paid"].includes(String(status || "").toLowerCase());
  const paidInitialAmount = (paymentSummary?.line_items || [])
    .filter((item) => !isExtraType(item.booking_type) && isSettledStatus(item.settlement_status))
    .reduce((sum, item) => sum + Number(item.line_total || 0), 0);
  const paidMealsAmount = (paymentSummary?.line_items || [])
    .filter((item) => String(item.booking_type || "").toLowerCase() === "additional_meals" && isSettledStatus(item.settlement_status))
    .reduce((sum, item) => sum + Number(item.line_total || 0), 0);
  const paidExtraAmount = (paymentSummary?.line_items || [])
    .filter((item) => String(item.booking_type || "").toLowerCase() === "extra" && isSettledStatus(item.settlement_status))
    .reduce((sum, item) => sum + Number(item.line_total || 0), 0);
  const totalPaidAmount = paidInitialAmount + paidMealsAmount + paidExtraAmount;
  // The server subtracts overtime already recorded on this booking.
  const fullExtraAmount = noOvertime ? 0 : Number(overtimeQuote?.amount || 0);
  const releaseEligible = Boolean(releaseQuote?.eligible && !releaseQuote?.recorded);
  const returnAmount = releaseEligible ? Number(releaseQuote?.return_amount || 0) : 0;
  const pendingReduction = releaseEligible ? Number(releaseQuote?.pending_reduction || 0) : 0;
  const parsedWaiveOff = (parseFloat(waiveOffAmount) || 0) + pendingReduction;
  const offlinePlay = meteredByKiosk && runtimeBill && !runtimeBill.ended_at ? runtimeBill.offline_overtime || null : null;
  const countOffline = chargeUnmetered(offlinePlay, skipOffline);
  // Extra time nobody bought, in rupees and seconds: what "Round off" leaves out.
  const roundable = meteredByKiosk
    ? { limit: runtimeBill?.round_off?.limit_minutes,
        seconds: Number(runtimeBill?.round_off?.extra_seconds || 0) + (countOffline && offlinePlay ? offlinePlay.unmetered_seconds : 0),
        paise: kioskDueWithUnmetered(Number(runtimeBill?.round_off?.amount_paise || 0), offlinePlay, countOffline) }
    : { limit: overtimeQuote?.round_off_limit_minutes, seconds: frozenExtraSeconds, paise: Math.round(fullExtraAmount * 100) };
  const roundOffOffered = canRoundOff(roundable.limit, roundable.seconds, roundable.paise);
  const roundOff = roundOffOffered && roundOffChosen;
  const computedExtraAmount = roundOff ? 0 : fullExtraAmount;
  const dueBeforeWaive = computedExtraAmount + pendingMealsAmount + historicalPendingExtraAmount + pendingBaseAmount;
  const kioskDuePaise = meteredByKiosk ? Math.max(0, kioskDueWithUnmetered(Number(runtimeBill?.billing.amount_due_paise || 0), offlinePlay, countOffline) - (roundOff ? roundable.paise : 0)) : 0;
  const kioskDue = kioskDuePaise / 100;
  // PC time joins the booking bill when a discount is given (so it can cover the
  // PC time too), when credit / UPI QR collects it, or for staff family, so the whole bill
  // is recorded under the employee. Otherwise it is paid directly.
  const kioskOnBill = kioskDuePaise > 0 && (parsedWaiveOff > 0 || familyMode || KIOSK_METHODS[paymentMode] === "booking_bill");
  const bookingPayable = Math.max(dueBeforeWaive + (kioskOnBill ? kioskDue : 0) - parsedWaiveOff, 0);
  const payableAmount = bookingPayable + (kioskOnBill ? 0 : kioskDue);
  const split = splitState(splitDraft, payableAmount, SPLIT_MODES, squad);
  // What would go on the gamer's credit account.
  const creditCharge = paymentMode === "credit" ? bookingPayable
    : split.parts.reduce((sum, part) => sum + (part.mode === "monthly_credit" ? part.amount : 0), 0);
  // Confirm needs a known PC figure, and a desk method the session engine records.
  const kioskBlocker = !meteredByKiosk ? ""
    : runtimeBill?.billing.requires_reconciliation ? (runtimeBill.billing.pricing_error || "PC extra time could not be priced yet.")
    : !runtimeBill ? (runtimeError || "PC extra time is still loading.")
    : "";

  // Handle keyboard navigation for payment mode buttons
  const handlePaymentModeKeyDown = (e: React.KeyboardEvent, key: string) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setPaymentMode(key);
    }
  };

  const availableCreditAmount = creditAccount
    ? Math.max(Number(creditAccount.credit_limit || 0) - Number(creditAccount.outstanding_amount || 0), 0)
    : 0;

  const pausedAt = settlementPausedAt || new Date();
  const bookedEnd = istDate(releaseQuote?.booked_end || overtimeQuote?.scheduled_end);
  const quickEnds = endChoices(pausedAt, bookedEnd);
  const pickEnd = (key: string) => {
    setEndKey(key);
    if (key === "other") return;
    const choice = quickEnds.find((item) => item.key === key);
    setPlayedUntil(key === "now" || !choice ? "" : istIso(choice.at).slice(0, 16));
  };
  const pickDiscount = (key: "none" | "10" | "20" | "custom") => {
    setDiscountKey(key);
    setWaiveOffError("");
    if (key === "none") setWaiveOffAmount("");
    else if (key !== "custom") setWaiveOffAmount(String(Math.min(Number(key), Math.max(dueBeforeWaive + kioskDue - pendingReduction, 0))));
  };
  // The server's priced window (scheduled end -> priced until) is what is charged; the local clock is the fallback.
  const quotedStart = istDate(overtimeQuote?.scheduled_end), quotedEnd = istDate(overtimeQuote?.priced_until);
  const quotedMinutes = quotedStart && quotedEnd ? Math.max(0, Math.round((quotedEnd.getTime() - quotedStart.getTime()) / 60000)) : null;
  const overtimeMinutes = quotedMinutes ?? Math.round(computedExtraSeconds / 60);
  const playedMinutes = releaseQuote ? releaseQuote.played_minutes + (releaseQuote.unused_minutes === 0 ? overtimeMinutes : 0) : null;
  const bookedPaid = releaseQuote ? releaseQuote.paid_amount : paidInitialAmount;
  const bookedUnpaid = bookedPaid <= 0 && pendingBaseAmount > 0;
  // The setting opens in a new tab; coming back to this one prices the bill again.
  const repriceOnReturn = () => window.addEventListener("focus", () => setSummaryVersion((v) => v + 1), { once: true });
  const extraTimeSetting = <SessionTimingLink setting="extra-time" onClick={repriceOnReturn}>Charge extra time: Yes / No</SessionTimingLink>;
  const rowCls = "flex items-baseline justify-between gap-3 py-1.5";
  const chip = (active: boolean) => `rounded-md border px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-50 ${active ? "border-primary bg-primary/15 text-primary" : "border-border bg-card text-foreground hover:bg-muted"}`;
  const methods = [
    { key: "cash", label: "Cash", Icon: IndianRupee },
    { key: "upi", label: "UPI", Icon: Smartphone },
    { key: "card", label: "Card", Icon: CreditCard },
    { key: "upi_qr", label: "UPI QR", Icon: QrCode },
    { key: "credit", label: "Credit", Icon: Wallet },
    { key: "split", label: "Split", Icon: Split },
  ].filter(({ key }) => !(isGroupBill && key === "upi_qr"));
  // Every amount on this bill in one format, exactly as recorded (paise kept when charged).
  const offlinePaise = offlinePlay ? Number(offlinePlay.extra_paise || 0) : 0;
  const fmt = billFormatter([bookedPaid, kioskDue, roundable.paise / 100, offlinePaise / 100, computedExtraAmount, historicalPendingExtraAmount, pendingMealsAmount,
    pendingBaseAmount, parsedWaiveOff, payableAmount, returnAmount]);
  const longOvertime = longOvertimeState({ needsEndTime: !!overtimeQuote?.needs_end_time, endKey, playedUntil,
    extraMinutes: overtimeMinutes, amount: computedExtraAmount, fmt, duration: durationLabel });
  const stripStart = istDate(releaseQuote?.booked_start);
  const stripEnd = sessionClosed ? null : (playedUntil ? istDate(playedUntil) : pausedAt);
  const strip = releaseQuote && stripStart && stripEnd ? sessionStrip(releaseQuote.booked_minutes, (stripEnd.getTime() - stripStart.getTime()) / 60000)
    : releaseQuote ? sessionStrip(releaseQuote.booked_minutes, playedMinutes ?? releaseQuote.played_minutes) : null;
  const stripClock = (d: Date | null) => (d ? showClock(istClockOf(d.getTime())) : "");
  const returnLabel = returnMode === "refund" ? `Refund ${fmt(returnAmount)}${releaseQuote?.refund_method ? ` by ${releaseQuote.refund_method === "upi" ? "UPI" : releaseQuote.refund_method}` : ""}` : `Return ${fmt(returnAmount)} as credit`;
  const primaryLabel = payableAmount > 0
    ? collectLabel(payableAmount, paymentMode, fmt)
    : returnAmount > 0 ? (returnMode === "refund" ? `End & refund ${fmt(returnAmount)}` : `End & credit ${fmt(returnAmount)}`)
    : "End session";

  return (
    <AnimatePresence>
      {showOverlay && selectedSlot && (
        <>
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center max-sm:items-end bg-black/60 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => { if (!upiQr && !loading) setShowOverlay(false); }}
          >
            <motion.div
              ref={overlayRef}
              className="session-settlement-modal dashboard-module-panel relative mx-3 flex h-[min(760px,92vh)] w-full max-w-[1120px] flex-col overflow-hidden rounded-lg shadow-xl max-sm:mx-0 max-sm:h-[100dvh] max-sm:max-h-[100dvh] max-sm:rounded-none"
              initial={{ scale: 0.97, y: 20, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.97, y: 20, opacity: 0 }}
              transition={{ type: "spring", damping: 22, stiffness: 320 }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-labelledby="extra-payment-title"
              aria-modal="true"
              tabIndex={-1}
            >
              <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-3">
                <div className="min-w-0">
                  <h2 id="extra-payment-title" className="text-lg font-semibold text-foreground">End session</h2>
                  <p className="truncate text-sm text-muted-foreground" title={machineName(selectedSlot.consoleId) || undefined}>
                    {labelFor(selectedSlot.consoleId, selectedSlot.consoleType || "Station")} · {selectedSlot.username} · {isGroupBill ? groupBookingIds.map((id) => `#${id}`).join(", ") : `#${resolveBookingId(selectedSlot) || "—"}`}
                  </p>
                </div>
                <button type="button" aria-label="Close" disabled={loading} onClick={() => setShowOverlay(false)} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-50"><X className="h-4 w-4" /></button>
              </div>

              {summaryLoading || !paymentSummary || summaryBookingId !== resolveBookingId(selectedSlot) ? (
                <div className="my-auto p-6 text-center" aria-live="polite" aria-busy={summaryLoading}>
                  {summaryError
                    ? <><p role="alert" className="text-sm text-red-300">{summaryError}</p><button type="button" className="mt-3 rounded-md border px-4 py-2 text-sm" onClick={() => { setSummaryLoading(true); setSummaryVersion((v) => v + 1); }}>Retry</button></>
                    : <><Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-muted-foreground" /><p className="text-sm">Checking the bill…</p></>}
                </div>
              ) : (
                <div className="min-h-0 flex-1 overflow-y-auto text-sm md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,460px)] md:overflow-hidden">
                <div className="px-5 py-4 md:min-h-0 md:overflow-y-auto">
                  {!noOvertime && (
                    <div className="mb-3">
                      <p className="mb-1.5 text-xs font-medium text-muted-foreground">Play ended</p>
                      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="When did play end">
                        {quickEnds.map((choice) => (
                          <button key={choice.key} type="button" role="radio" aria-checked={endKey === choice.key} disabled={loading || !!upiQr} onClick={() => pickEnd(choice.key)} className={chip(endKey === choice.key)}>{choice.label}</button>
                        ))}
                        <button type="button" role="radio" aria-checked={endKey === "other"} disabled={loading || !!upiQr} onClick={() => pickEnd("other")} className={chip(endKey === "other")}>Other</button>
                      </div>
                      {endKey === "other" && (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <input type="date" aria-label="Play ended on" className="rounded-md border border-border bg-card px-2 py-1 text-sm text-foreground"
                            max={istInputValue(new Date()).slice(0, 10)} value={playedUntil.slice(0, 10)}
                            onChange={(e) => setPlayedUntil(e.target.value ? `${e.target.value}T${playedUntil.slice(11, 16) || "00:00"}` : "")} />
                          <TimeField aria-label="Play ended at" minuteStep={1} value={playedUntil.slice(11, 16)}
                            onValueChange={(time) => setPlayedUntil(`${playedUntil.slice(0, 10) || istInputValue(new Date()).slice(0, 10)}T${time}`)} />
                        </div>
                      )}
                      {longOvertime.long && !playedUntil && (
                        <p role="status" className="mt-2 flex items-start gap-1.5 text-xs text-amber-300">
                          <Info className="mt-px h-3.5 w-3.5 shrink-0" />{longOvertime.blocker || longOvertime.note}
                        </p>
                      )}
                    </div>
                  )}

                  {asksWhoStayed && visit && (
                    <LeftTimes players={staying} left={left} onChange={setLeft} start={visit.start} bookedEnd={overtimeQuote!.scheduled_end}
                      amounts={quoteLoading ? null : extraByPlayer} disabled={loading || !!upiQr} />
                  )}

                  {strip && (
                    <div className="mb-3 rounded-lg border border-border bg-muted/20 px-3 py-2.5" aria-label="Session">
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="text-muted-foreground">Played <span className="tabular-nums text-foreground">{stripClock(stripStart)}{stripEnd ? ` – ${stripClock(stripEnd)}` : ""}</span></span>
                        <span className="font-semibold tabular-nums text-foreground">{durationLabel(strip.played)}</span>
                      </div>
                      <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                        <span className="h-full bg-primary/70" style={{ width: `${strip.bookedPct}%` }} />
                        {strip.extra > 0 && <span className="h-full bg-amber-400/80" style={{ width: `${strip.extraPct}%` }} />}
                      </div>
                      <div className="mt-1 flex justify-between text-xs tabular-nums text-muted-foreground">
                        <span><i className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-primary/70 align-middle" />Booked {durationLabel(strip.booked)}</span>
                        {strip.extra > 0 && <span><i className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-amber-400/80 align-middle" />Extra {durationLabel(strip.extra)}</span>}
                      </div>
                    </div>
                  )}

                  <div className="divide-y divide-border rounded-lg border border-border px-3" aria-label="Bill">
                    <div className={rowCls}>
                      <span className="min-w-0">
                        <span className="text-foreground">Booked{releaseQuote ? ` ${durationLabel(releaseQuote.booked_minutes)}` : ""}</span>
                        {releaseQuote && <span className="block text-xs tabular-nums text-muted-foreground">{showClock(clockOfIso(releaseQuote.booked_start))} – {showClock(clockOfIso(releaseQuote.booked_end))}</span>}
                      </span>
                      <span className="flex items-baseline gap-2 tabular-nums text-muted-foreground">{bookedUnpaid ? fmt(pendingBaseAmount) : fmt(bookedPaid)}{bookedUnpaid ? <span className="text-xs font-semibold text-amber-300">Unpaid</span> : <span className="text-xs font-semibold text-emerald-400">Paid</span>}</span>
                    </div>
                    {meteredByKiosk ? (
                      <div className={rowCls}>
                        <span className="min-w-0">
                          <span className="text-foreground">Extra time{strip && strip.extra > 0 ? ` ${durationLabel(strip.extra)}` : ""}</span>
                          <span className="block text-xs text-muted-foreground">Metered by the PC{runtimeBill && !runtimeBill.ended_at ? " · live" : ""}{countOffline && offlinePlay ? " · incl. unmetered play" : ""}</span>
                          <span className="block text-xs">{extraTimeSetting}</span>
                        </span>
                        <span className="tabular-nums text-foreground">{runtimeBill ? fmt(kioskDue) : runtimeError ? "Unavailable" : "…"}</span>
                      </div>
                    ) : null}
                    {meteredByKiosk && offlinePlay ? (
                      <div className="flex items-center justify-between gap-3 py-2 text-xs">
                        <span className="flex min-w-0 items-start gap-1.5 text-amber-300">
                          <Info className="mt-px h-3.5 w-3.5 shrink-0" />
                          <span>PC stopped reporting at {showClock(utcClock(offlinePlay.last_seen_at))} — {durationLabel(Math.round(offlinePlay.unmetered_seconds / 60))} unmetered</span>
                        </span>
                        <button type="button" role="switch" aria-checked={countOffline} aria-label="Charge unmetered time" disabled={loading || !!upiQr}
                          onClick={() => setSkipOffline(countOffline)} className="flex shrink-0 items-center gap-2 text-foreground disabled:opacity-50">
                          Charge it
                          <span className={`relative h-4 w-7 rounded-full transition-colors ${countOffline ? "bg-primary" : "bg-muted"}`}>
                            <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${countOffline ? "left-3.5" : "left-0.5"}`} />
                          </span>
                        </button>
                      </div>
                    ) : !sessionClosed && (computedExtraAmount > 0 || overtimeMinutes > 0) ? (
                      <div className={rowCls}>
                        <span className="min-w-0">
                          <span className="text-foreground">Extra time {durationLabel(overtimeMinutes)}</span>
                          {overtimeQuote ? <span className="block text-xs text-muted-foreground">{overtimeQuote.charge_extra_time === false ? "Not charged at your cafe" : <>₹{overtimeQuote.rate_per_hour.toFixed(0)}/h{overtimeQuote.pricing_source === "rate_card" ? ` · ${overtimeQuote.rate_card?.name || "rate card"}` : ""}{overtimeQuote.already_recorded > 0 ? ` · ${fmt(overtimeQuote.already_recorded)} already billed` : ""}</>}</span> : null}
                          {!asksWhoStayed && (overtimeQuote?.players || 1) > 1 && computedExtraAmount > 0 && overtimeQuote?.amount_per_player ? <span className="block text-xs text-muted-foreground">{overtimeQuote.players} players, {fmt(overtimeQuote.amount_per_player)} each</span> : null}
                          <span className="block text-xs">{extraTimeSetting}</span>
                        </span>
                        <span className="tabular-nums text-foreground">{quoteLoading && !overtimeQuote ? "…" : fmt(computedExtraAmount)}</span>
                      </div>
                    ) : null}
                    {roundOffOffered && (
                      <div className={`${rowCls} items-center`}>
                        <span className="min-w-0">
                          <span className="text-foreground">Round off</span>
                          <span className="block text-xs text-muted-foreground">{roundOff ? `${fmt(roundable.paise / 100)} extra time not charged` : `Don't charge ${durationLabel(Math.floor((roundable.seconds + 30) / 60))} extra`}</span>
                        </span>
                        <button type="button" aria-pressed={roundOff} disabled={loading || !!upiQr}
                          onClick={() => { setRoundOffChosen(!roundOff); setDiscountKey("none"); setWaiveOffAmount(""); setWaiveOffError(""); }} className={chip(roundOff)}>
                          {roundOff ? "Undo" : `Round off ${fmt(roundable.paise / 100)}`}
                        </button>
                      </div>
                    )}
                    {releaseQuote && releaseQuote.unused_minutes > 0 && !releaseQuote.recorded && (
                      <div className={rowCls}>
                        <span className="text-muted-foreground">
                          Unused −{durationLabel(releaseQuote.unused_minutes)}
                          {!releaseQuote.eligible && <span className="block text-xs">Under {releaseQuote.min_unused_minutes} min, nothing back</span>}
                          {releaseQuote.eligible && releaseQuote.policy === "none" && <span className="block text-xs">Cafe setting: no return</span>}
                        </span>
                        <span className="tabular-nums text-emerald-400">
                          {returnAmount > 0 ? fmt(-returnAmount) : pendingReduction > 0 ? `${fmt(-pendingReduction)} off` : "₹0"}
                        </span>
                      </div>
                    )}
                    {releaseQuote?.recorded && (
                      <div className={rowCls}><span className="text-muted-foreground">Unused time</span><span className="text-xs text-muted-foreground">{releaseQuote.recorded.mode === "none" ? "No return recorded" : `${fmt(releaseQuote.recorded.amount)} ${releaseQuote.recorded.mode} recorded`}</span></div>
                    )}
                    {historicalPendingExtraAmount > 0 && <div className={rowCls}><span className="text-muted-foreground">Earlier extra time</span><span className="tabular-nums">{fmt(historicalPendingExtraAmount)}</span></div>}
                    {pendingMealsAmount > 0 && <div className={rowCls}><span className="text-muted-foreground">Meals unpaid</span><span className="tabular-nums">{fmt(pendingMealsAmount)}</span></div>}
                    {pendingBaseAmount > 0 && !bookedUnpaid && <div className={rowCls}><span className="text-muted-foreground">Booking unpaid</span><span className="tabular-nums">{fmt(pendingBaseAmount)}</span></div>}
                    {!upiQr && dueBeforeWaive + kioskDue - pendingReduction > 0 && (
                      <div className={rowCls}>
                        <span className="text-muted-foreground">Discount</span>
                        <span className="flex flex-wrap items-center justify-end gap-1">
                          {(["none", "10", "20", "custom"] as const).map((key) => (
                            <button key={key} type="button" disabled={loading} onClick={() => pickDiscount(key)} className={`rounded px-2 py-0.5 text-xs ${discountKey === key ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-muted"}`}>
                              {key === "none" ? "None" : key === "custom" ? "Custom" : `₹${key}`}
                            </button>
                          ))}
                          {discountKey === "custom" && (
                            <input aria-label="Discount amount" inputMode="decimal" value={waiveOffAmount} onChange={handleWaiveOffChange} placeholder="₹"
                              className="w-16 rounded border border-border bg-card px-1.5 py-0.5 text-right text-xs" />
                          )}
                        </span>
                      </div>
                    )}
                  </div>
                  {waiveOffError && <p className="mt-1 text-xs text-red-400">{waiveOffError}</p>}
                  {quoteError && <p role="alert" className="mt-1 text-xs text-amber-300">{quoteError}</p>}
                  {meteredByKiosk && (runtimeBill?.billing.requires_reconciliation || (!runtimeBill && runtimeError)) && (
                    <p role="alert" className="mt-1 text-xs text-amber-300">{runtimeBill?.billing.pricing_error || runtimeError || "PC extra time could not be priced yet."} <button type="button" className="underline" onClick={() => setSummaryVersion((v) => v + 1)}>Retry</button></p>
                  )}

                  {familyDirectory?.available && vendorId && (
                    <div className="mt-3">
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <span className="text-xs font-medium text-muted-foreground">Bill to</span>
                        <div className="flex gap-1.5" role="radiogroup" aria-label="Bill to">
                          {[false, true].map((mode) => (
                            <button key={String(mode)} type="button" role="radio" aria-checked={familyMode === mode} disabled={loading || !!upiQr}
                              onClick={() => { if (familyMode !== mode) { setFamilyMode(mode); setFamily(mode ? savedFamily : null); setSettlementError(""); } }}
                              className={chip(familyMode === mode)}>{mode ? "Staff family" : "Gamer"}</button>
                          ))}
                        </div>
                      </div>
                      {familyMode && (
                        <StaffFamilyPicker handle={familyPicker} vendorId={vendorId} directory={familyDirectory} value={family} canRemove={false}
                          defaultName={/guest|walk/i.test(selectedSlot.username || "") ? "" : selectedSlot.username || ""}
                          disabled={loading || !!upiQr} onPick={(tag) => { setFamily(tag); setSettlementError(""); }}
                          onStaffChange={(staff) => setFamilyDirectory((prev) => prev && { ...prev, staff })} />
                      )}
                    </div>
                  )}

                </div>
                <div className="border-t border-border bg-muted/20 px-5 py-4 md:min-h-0 md:overflow-y-auto md:border-l md:border-t-0">
                  <div className="space-y-1.5">
                    {(payableAmount > 0 || returnAmount === 0) && (
                      <div className="flex items-baseline justify-between"><span className="text-sm font-medium text-foreground">To collect</span><strong className="text-3xl font-semibold tabular-nums text-foreground">{fmt(payableAmount)}</strong></div>
                    )}
                    {returnAmount > 0 && (
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-muted-foreground">{returnLabel}</span>
                        <span className="flex items-center gap-2">
                          {releaseQuote && releaseQuote.modes.length > 1 && (
                            <button type="button" disabled={loading} className="text-xs text-primary underline" onClick={() => setReturnMode(returnMode === "refund" ? "credit" : "refund")}>
                              {returnMode === "refund" ? "Give credit instead" : "Refund instead"}
                            </button>
                          )}
                          <strong className="text-2xl tabular-nums text-emerald-400">{fmt(returnAmount)}</strong>
                        </span>
                      </div>
                    )}
                  </div>

                  {!upiQr && payableAmount > 0 && (
                    <div className="mt-3 grid grid-cols-3 gap-1 rounded-lg border border-border bg-muted/20 p-1" role="radiogroup" aria-label="Payment method">
                      {methods.map(({ key, label, Icon }) => (
                        <button key={key} type="button" role="radio" aria-checked={paymentMode === key} disabled={loading} title={label}
                          onClick={() => setPaymentMode(key)} onKeyDown={(e) => handlePaymentModeKeyDown(e, key)}
                          className={`flex h-10 min-w-0 items-center justify-center gap-1.5 rounded-md px-1 text-sm font-medium transition-colors disabled:opacity-50 ${paymentMode === key ? "bg-primary/15 text-primary ring-1 ring-inset ring-primary/40" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
                          <Icon className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{label}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {!upiQr && paymentMode === "split" && payableAmount > 0 && (
                    <div className="mt-2"><SplitPaymentInput total={payableAmount} value={splitDraft} onChange={setSplitDraft} modes={SPLIT_MODES} players={squad} disabled={loading} format={fmt} /></div>
                  )}

                  {usesCredit && payableAmount > 0 && !(familyMode && !family) && (
                    <div className="mt-2 rounded-md border border-border bg-card px-3 py-2 text-xs">
                      {creditAccountLoading ? <InlineSkeleton className="w-40" label="Loading credit account" />
                        : creditAccount?.is_active ? <span className="text-muted-foreground">Credit available{selectedUserProfile?.name ? ` for ${selectedUserProfile.name}` : ""} {fmt(availableCreditAmount)}{availableCreditAmount < creditCharge ? " · not enough" : ""}</span>
                        : <span className="flex items-center justify-between gap-2 text-red-300">{creditAccountError || `No credit account for ${selectedUserProfile?.name || "this gamer"}.`}<button type="button" onClick={() => setShowCreditAccountModal(true)} className={buttonVariants({ variant: "soft-info", size: "sm" })}>Create</button></span>}
                    </div>
                  )}

                  {settlementError && <div role="alert" className="mt-3 rounded-md border border-red-500/30 bg-red-500/10 p-2.5 text-sm text-red-300">{settlementError}</div>}
                  {upiQr && (
                    <div className="mt-3">
                      <UpiQrPanel
                        vendorId={vendorId as number}
                        onUpdate={setUpiQr}
                        qr={upiQr}
                        now={qrNow}
                        busy={loading}
                        paidLabel="Ending session…"
                        paidActionLabel="Release console"
                        onCancel={handleCancelUpiQr}
                        onNewQr={() => { setUpiQr(null); void handleSettle(); }}
                        onPaidAction={() => { setLoading(true); void releaseAndClose(); }}
                      />
                    </div>
                  )}
                </div>
                </div>
              )}

              {!upiQr && paymentSummary && !summaryLoading && (
                <div className="flex justify-between gap-2 border-t border-border px-5 py-3">
                  <button type="button" onClick={() => setShowOverlay(false)} disabled={loading} className="rounded-md px-4 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50">Cancel</button>
                  <button
                    type="button"
                    onClick={handleSettle}
                    aria-label="End session"
                    className="dashboard-btn-primary flex-1 rounded-md px-4 md:max-w-[420px] py-2.5 text-sm font-semibold disabled:opacity-50"
                    disabled={loading || summaryLoading || !!summaryError || !!waiveOffError || !vendorId || !!kioskBlocker || (paymentMode === "split" && payableAmount > 0 && !split.ok) || (usesCredit && payableAmount > 0 && !(familyMode && !family) && (!creditAccount?.is_active || availableCreditAmount < creditCharge))}
                  >
                    <span className="flex items-center justify-center gap-2">
                      {loading ? <><Loader2 className="h-4 w-4 animate-spin" />Ending…</> : <><CheckCircle className="h-4 w-4" />{primaryLabel}</>}
                    </span>
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
          <CreditAccountModal
            open={showCreditAccountModal}
            vendorId={vendorId}
            customer={{
              userId: selectedUserProfile?.id ?? selectedSlot?.userId ?? null,
              name: selectedUserProfile?.name || selectedSlot?.username || "",
              email: selectedUserProfile?.email || "",
              phone: selectedUserProfile?.phone || "",
            }}
            onClose={() => setShowCreditAccountModal(false)}
            onCreated={({ account, user }) => {
              setCreditAccount(account);
              setSelectedUserProfile({ id: user.userId || undefined, name: user.name, email: user.email || "", phone: user.phone || "" });
              setShowCreditAccountModal(false);
            }}
          />
        </>
      )}
    </AnimatePresence>
  );
};


export default function ExtraBookingOverlay(props:ExtraBookingOverlayProps) {
  // One screen for every checkout: booking, meals, discount and any PC-metered extra time.
  return <SettlementOverlay key={`${props.vendorId}:${props.selectedSlot?.bookingId || props.selectedSlot?.bookId}:${props.showOverlay}`} {...props}/>;
}
