import { buttonVariants } from "@/components/ui/button";
import ExtensionSettlement from './session-extension-settlement';
import { creditAuthHeaders } from "@/lib/credit-auth";
import { AnimatePresence, motion } from "framer-motion";
import { IndianRupee, CreditCard, Smartphone, X, CheckCircle, Loader2, Gamepad2, Timer, Wallet, Receipt, QrCode } from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { BOOKING_URL } from "@/src/config/env";
import CreditAccountModal, { type MonthlyCreditAccountSummary } from "./credit-account-modal";
import { UpiQrPanel, cancelUpiQr, createUpiQr, useUpiQrPolling, type UpiQrState } from "./upi-qr-collect";
import { useTimeFormat } from "@/app/hooks/useTimeFormat";
import { TimeField } from "./time-field";
import { inr } from "@/lib/money";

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
}

// "2026-11-22T04:28" in IST, for the datetime-local input.
const istInputValue = (date: Date) =>
  new Date(date.getTime() + 330 * 60 * 1000).toISOString().slice(0, 16);

// Pay-later time billed only up to when play ended, priced by the booking service.
interface PlayedTimeQuote {
  booking_id: number;
  played_until: string;
  booked_seconds: number;
  played_seconds: number;
  ended_early: boolean;
  already_applied: boolean;
  booked_amount: number;
  charge: number;
  unplayed_credit: number;
}

const formatMinutes = (seconds: number) => {
  const minutes = Math.round(Math.max(seconds, 0) / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? (m > 0 ? `${h}h ${m}m` : `${h}h`) : `${m} min`;
};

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
  const [paymentMode, setPaymentMode] = useState("cash");
  const [loading, setLoading] = useState(false);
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
  const overlayRef = useRef<HTMLDivElement>(null);
  const [upiQr, setUpiQr] = useState<UpiQrState | null>(null);
  const qrReleaseStarted = useRef(false);
  // Overtime is priced by the server; kiosk-metered time was billed in the step before.
  const meteredByKiosk = Boolean(selectedSlot?.runtime?.runtime_id);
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
  const [overtimeQuote, setOvertimeQuote] = useState<OvertimeQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const [playedUntil, setPlayedUntil] = useState("");
  const [chargeFullOvertime, setChargeFullOvertime] = useState(false);
  // A gamer who pays later and leaves early pays only for the time played.
  const [playedQuotes, setPlayedQuotes] = useState<Record<number, PlayedTimeQuote>>({});
  const [playedLoading, setPlayedLoading] = useState(false);
  const [playedError, setPlayedError] = useState("");
  const closedBookingIds: number[] = sessionClosed
    ? groupBookingIds
    : (selectedSlot?.awaitingBookingIds || []).map(Number).filter((n: number) => Number.isFinite(n) && n > 0);
  // Kiosk sessions end when the PC stopped (the step before this bill).
  const kioskEndedAt: string | null = selectedSlot?.runtime?.ended_at || null;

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
  }, [showOverlay, selectedSlot, noOvertime, playedUntil, summaryVersion]);

  useEffect(() => {
    if (!showOverlay || !selectedSlot || groupBookingIds.length === 0) {
      setPlayedQuotes({});
      setPlayedError("");
      return;
    }
    const controller = new AbortController();
    const fetchQuote = async (id: number, until?: string | null) => {
      const params = new URLSearchParams();
      if (until) params.set("played_until", until);
      const response = await fetch(`${BOOKING_URL}/api/booking/${id}/played-time-quote?${params}`, {
        cache: "no-store",
        headers: { "Content-Type": "application/json", ...creditAuthHeaders() },
        signal: controller.signal,
      });
      const data = await response.json().catch(() => ({}));
      // A booking service without this route bills the booked time as before.
      if (response.status === 404 && data?.success === undefined) return null;
      if (!response.ok || !data?.quote) throw new Error(data?.message || "Could not price the time played");
      return data.quote as PlayedTimeQuote;
    };
    setPlayedLoading(true);
    setPlayedError("");
    (async () => {
      // Every slot of the live session ends at the same moment; sessions that
      // were already closed keep the time their console was released.
      const live = groupBookingIds.filter((id) => !closedBookingIds.includes(id));
      const quotes: (PlayedTimeQuote | null)[] = [];
      if (live.length > 0) {
        const first = await fetchQuote(live[0], kioskEndedAt);
        quotes.push(first, ...(first ? await Promise.all(live.slice(1).map((id) => fetchQuote(id, first.played_until))) : []));
      }
      const closed = groupBookingIds.filter((id) => closedBookingIds.includes(id));
      quotes.push(...(await Promise.all(closed.map((id) => fetchQuote(id)))));
      setPlayedQuotes(Object.fromEntries(quotes.filter((q): q is PlayedTimeQuote => Boolean(q)).map((q) => [Number(q.booking_id), q])));
    })()
      .catch((error) => {
        if (error?.name === "AbortError") return;
        setPlayedQuotes({});
        setPlayedError(error instanceof Error ? error.message : "Could not price the time played");
      })
      .finally(() => setPlayedLoading(false));
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showOverlay, selectedSlot, kioskEndedAt, summaryVersion]);

  useEffect(() => {
    if (!showOverlay || !selectedSlot || !vendorId || paymentMode !== "credit") return;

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
        const matchedUser =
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
  }, [showOverlay, selectedSlot, vendorId, paymentMode]);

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
    bookingTypes?: string[]
  ) => {
    const played = playedQuotes[bookingId];
    const response = await fetch(`${BOOKING_URL}/api/booking/${bookingId}/settle-pending`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...creditAuthHeaders(),
      },
      body: JSON.stringify({
        mode_of_payment: mode,
        waive_off_amount: waiveOffAmount,
        booking_types: bookingTypes && bookingTypes.length > 0 ? bookingTypes : ["extra", "additional_meals"],
        bill_played_time: true,
        played_until: played?.played_until,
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
    setUpiQr(await createUpiQr(vendorId, bookingId, {
      booking_types: bookingTypes, waive_off_amount: waiveOff,
      bill_played_time: true, played_until: playedQuotes[bookingId]?.played_until,
    }));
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
    console.log('💰 Release slot result:', success);

    if (success) {
      // ✅ CRITICAL: On SUCCESS - Update UI immediately (exactly like release button)
      console.log('💰 Settle successful - updating UI immediately');
      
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
      
      console.log('💰 UI updated immediately - settle complete');
      return true;
    } else {
      // ✅ Release failed - show error, don't close overlay
      console.log('💰 Release slot failed');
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
    if (overtimeQuote?.needs_end_time && !playedUntil && !chargeFullOvertime) {
      setSettlementError("This session ran more than 3 hours over. Enter when play ended, or confirm the full time.");
      return;
    }
    if (playedLoading || playedError) {
      setSettlementError(playedError || "The time played is still being priced. Try again in a moment.");
      return;
    }
    setSettlementError("");
    setLoading(true);
    const extraTime = frozenExtraSeconds;
    const amount = computedExtraAmount;
    const parsedWaiveOff = parseFloat(waiveOffAmount) || 0;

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
      confirm_full_overtime: chargeFullOvertime,
    };

    try {
      console.log('💰 Starting settle process...');
      if (amount > 0) {
        await createExtraBooking(extraBookingPayload);
        console.log('💰 Extra booking created successfully');
      } else {
        console.log('💰 No overtime charge - skipping extra booking creation');
      }
      const pendingTypes = (paymentSummary?.line_items || [])
        .filter((item) => isPendingStatus(item.settlement_status))
        .map((item) => normalizeBookingType(item.booking_type))
        .filter((type) => type && type !== "settlement_waive_off");
      const bookingTypesSet = new Set(pendingTypes);
      if (amount > 0) {
        bookingTypesSet.add("extra");
      }
      if (pendingMealsAmount > 0) {
        bookingTypesSet.add("additional_meals");
      }
      const bookingTypesPayload = bookingTypesSet.size > 0
        ? Array.from(bookingTypesSet)
        : ["extra", "additional_meals"];

      const settleMode = paymentMode === "credit" ? "monthly_credit" : paymentMode === "upi_qr" ? "upi" : paymentMode;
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
          const overtime = id === primaryId ? amount : 0;
          const due = Math.max(items.reduce((sum, item) => sum + Number(item.line_total || 0), 0) + overtime - unplayedCreditFor(id), 0);
          // A slot that was never played still has to be closed at ₹0.
          if (items.length === 0 && overtime <= 0) continue;
          const waive = Math.min(waiveLeft, due);
          waiveLeft -= waive;
          const types = new Set(items.map((item) => normalizeBookingType(item.booking_type)).filter(Boolean));
          if (overtime > 0) types.add("extra");
          await settlePendingBookingCharges(id, settleMode, waive, types.size > 0 ? Array.from(types) : bookingTypesPayload);
        }
        await releaseAndClose();
        return;
      }
      if (paymentMode === "upi_qr" && payableAmount > 0) {
        await startUpiQr(bookingId, parsedWaiveOff, bookingTypesPayload);
        setLoading(false);
        return;
      }
      await settlePendingBookingCharges(bookingId, settleMode, parsedWaiveOff, bookingTypesPayload);
      console.log('💰 Pending charges settled successfully');

      await releaseAndClose();

    } catch (err) {
      console.error('💰 Settle process failed:', err);
      
      // ✅ On ERROR - Show error, don't close overlay (let user retry)
      setSettlementError(err instanceof Error ? err.message : "Could not end the session. Try again.");
      setLoading(false);
      
      // ✅ Don't close overlay on error - let user try again
    }
  };

  const isPendingStatus = (status?: string) =>
    ["pending", "unpaid", "due"].includes(String(status || "").toLowerCase());

  const unplayedCreditFor = (id: number) => {
    const q = playedQuotes[id];
    return q && q.ended_early && !q.already_applied ? Number(q.unplayed_credit || 0) : 0;
  };

  // Handle waive-off amount change with validation
  const handleWaiveOffChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!selectedSlot) return;
    const value = e.target.value;
    // Whole rupees only: desk cash has no paise.
    if (value === "" || /^[0-9]*$/.test(value)) {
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
      const maxWaiveOff = dueBeforeWaive;
      if (parsedValue < 0) {
        setWaiveOffError("Discount cannot be negative");
        setWaiveOffAmount("");
      } else if (parsedValue > maxWaiveOff) {
        setWaiveOffError(`Discount cannot exceed ${inr(maxWaiveOff)}`);
        setWaiveOffAmount(String(Math.ceil(maxWaiveOff)));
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
  const computedExtraAmount = noOvertime ? 0 : Number(overtimeQuote?.amount || 0);
  const parsedWaiveOff = parseFloat(waiveOffAmount) || 0;
  const playedQuoteList = Object.values(playedQuotes).filter((q) => q.ended_early && !q.already_applied && q.unplayed_credit > 0);
  const unplayedCredit = playedQuoteList.reduce((sum, q) => sum + Number(q.unplayed_credit || 0), 0);
  const unplayedSeconds = playedQuoteList.reduce((sum, q) => sum + Math.max(Number(q.booked_seconds || 0) - Number(q.played_seconds || 0), 0), 0);
  const dueBeforeWaive = Math.max(computedExtraAmount + pendingMealsAmount + historicalPendingExtraAmount + pendingBaseAmount - unplayedCredit, 0);
  const payableAmount = Math.max(dueBeforeWaive - parsedWaiveOff, 0);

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

  return (
    <AnimatePresence>
      {showOverlay && selectedSlot && (
        <>
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md max-sm:items-end"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => { if (!upiQr) setShowOverlay(false); }}
          >
            <motion.div
            ref={overlayRef}
            className="session-settlement-modal dashboard-module-panel relative w-full max-w-4xl mx-3 sm:mx-4 rounded-2xl p-4 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto max-sm:mx-0 max-sm:h-[100dvh] max-sm:max-h-[100dvh] max-sm:rounded-none max-sm:p-3"
            initial={{ scale: 0.95, y: 30, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.95, y: 30, opacity: 0 }}
            transition={{ type: "spring", damping: 20, stiffness: 300 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-labelledby="extra-payment-title"
            aria-modal="true"
            tabIndex={-1}
          >

            <div className="relative mb-3 flex flex-col justify-between gap-2 sm:mb-5 sm:flex-row sm:items-start sm:gap-3">
              <div>
                <h2 id="extra-payment-title" className="text-xl font-bold text-zinc-100 sm:text-2xl">
                  End session
                </h2>
                <p className="mt-1 text-xs text-zinc-300 sm:text-sm">
                  Check the bill before freeing up the console.
                </p>
                {settlementPausedAt ? (
                  <p className="mt-1 text-xs text-blue-300">Timer paused at {showClock(settlementPausedAt)}</p>
                ) : null}
              </div>
              <span className="w-fit rounded-full border border-amber-500/30 bg-amber-500/15 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-amber-300 sm:px-3 sm:text-[11px]">
                Live Session
              </span>
            </div>

            {summaryLoading || !paymentSummary || summaryBookingId !== resolveBookingId(selectedSlot) ? <div className="rounded-xl border border-zinc-700 p-8 text-center" aria-live="polite" aria-busy={summaryLoading}>
              {summaryError ? <><p role="alert" className="text-sm text-red-300">{summaryError}</p><button type="button" className="mt-4 rounded-md border px-4 py-2 text-sm" onClick={()=>{setSummaryLoading(true);setSummaryVersion(v=>v+1);}}>Retry</button></> : <><Loader2 className="mx-auto mb-3 h-5 w-5 animate-spin text-zinc-400"/><p className="text-sm">Checking the bill…</p></>}
              <button type="button" className="mt-4 ml-2 rounded-md border px-4 py-2 text-sm" onClick={()=>setShowOverlay(false)}>Cancel</button>
            </div> : <div className="grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-[minmax(0,1fr)_330px]">
              <div>
                <div className="relative mb-3 rounded-xl border border-zinc-700/70 bg-zinc-800/65 p-3 sm:mb-4 sm:p-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-200 sm:gap-3 sm:text-sm">
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-zinc-700/70 px-2.5 py-1">
                      <Gamepad2 className="h-4 w-4 text-blue-300" />
                      {selectedSlot.consoleType} #{selectedSlot.consoleNumber}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-zinc-700/70 px-2.5 py-1">
                      <Receipt className="h-4 w-4 text-emerald-300" />
                      {isGroupBill ? `Bookings ${groupBookingIds.map((id) => `#${id}`).join(", ")}` : `Booking #${resolveBookingId(selectedSlot) || "N/A"}`}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-zinc-300 sm:text-sm">
                    Session for <span className="font-semibold text-zinc-100">{selectedSlot.username}</span>
                    {computedExtraSeconds > 0
                      ? " has played past the booked end time."
                      : ""}
                  </p>
                </div>

                <div className="mb-3 grid grid-cols-1 gap-2 sm:mb-4 sm:grid-cols-2 sm:gap-3">
                  <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-2.5 sm:p-3">
                    <p className="text-xs font-medium text-red-200">Extra time</p>
                    <p className="mt-1 inline-flex items-center gap-1 text-base font-bold text-red-300 sm:text-lg">
                      <Timer className="h-4 w-4" />
                      {meteredByKiosk ? "None extra (kiosk bill)" : sessionClosed ? "None (session ended)" : quoteLoading && !overtimeQuote ? "Pricing…" : formatTime(computedExtraSeconds)}
                    </p>
                    {overtimeQuote && overtimeQuote.overtime_seconds > 0 && (
                      <p className="mt-1 text-[11px] text-red-200/80">
                        {inr(overtimeQuote.rate_per_hour)}/hour, priced by the server
                        {overtimeQuote.already_recorded > 0 ? ` · ${inr(overtimeQuote.already_recorded)} already recorded` : ""}
                      </p>
                    )}
                    {quoteError && <p role="alert" className="mt-1 text-[11px] text-amber-300">{quoteError}</p>}
                  </div>
                  {!noOvertime && (overtimeQuote?.needs_end_time || playedUntil) && (
                    <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 sm:p-3">
                      <label htmlFor="played-until" className="text-xs font-medium text-amber-100">
                        This session ran more than 3 hours over. When did play end?
                      </label>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <input
                          id="played-until"
                          type="date"
                          aria-label="Play ended on"
                          className="rounded-md border border-amber-500/40 bg-zinc-900 px-2 py-1 text-sm text-zinc-100"
                          max={istInputValue(new Date()).slice(0, 10)}
                          value={playedUntil.slice(0, 10)}
                          onChange={(e) => {
                            setPlayedUntil(e.target.value ? `${e.target.value}T${playedUntil.slice(11, 16) || "00:00"}` : "");
                            setChargeFullOvertime(false);
                          }}
                        />
                        <TimeField
                          aria-label="Play ended at"
                          minuteStep={1}
                          value={playedUntil.slice(11, 16)}
                          onValueChange={(time) => {
                            setPlayedUntil(`${playedUntil.slice(0, 10) || istInputValue(new Date()).slice(0, 10)}T${time}`);
                            setChargeFullOvertime(false);
                          }}
                        />
                      </div>
                      {!playedUntil && (
                        <label className="mt-2 flex items-center gap-2 text-[11px] text-amber-100">
                          <input type="checkbox" checked={chargeFullOvertime} onChange={(e) => setChargeFullOvertime(e.target.checked)} />
                          They really played the whole time. Charge it all.
                        </label>
                      )}
                    </div>
                  )}
                </div>
                {(summaryLoading || summaryError) && (
                  <div className="mb-4 rounded-lg border border-zinc-700/70 bg-zinc-800/50 px-3 py-2">
                    {summaryLoading && (
                      <p className="text-xs text-zinc-300">Loading full transaction history...</p>
                    )}
                    {summaryError && (
                      <p className="text-xs text-amber-300">{summaryError}</p>
                    )}
                  </div>
                )}

                <div className="mb-3 grid grid-cols-1 gap-2 sm:mb-4 sm:gap-3 xl:grid-cols-2">
                  <div className="rounded-xl border border-zinc-700/70 bg-zinc-800/55 p-2.5 sm:p-3">
                    <p className="mb-2 text-sm font-semibold text-zinc-100">Charges to collect</p>
                    <div className="space-y-1.5 text-xs text-zinc-300">
                      <div className="flex items-center justify-between">
                        <span>Extra time</span>
                        <span className="font-semibold text-zinc-100">{inr(computedExtraAmount)}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>Unpaid meals</span>
                        <span className="font-semibold text-zinc-100">{inr(pendingMealsAmount)}</span>
                      </div>
                      {historicalPendingExtraAmount > 0 ? (
                        <div className="flex items-center justify-between">
                          <span>Earlier extra time</span>
                          <span className="font-semibold text-zinc-100">{inr(historicalPendingExtraAmount)}</span>
                        </div>
                      ) : null}
                      {pendingBaseAmount > 0 && <div className="flex items-center justify-between"><span>Unpaid booking</span><span className="font-semibold text-zinc-100">{inr(pendingBaseAmount)}</span></div>}
                      {unplayedCredit > 0 && (
                        <div className="flex items-center justify-between">
                          <span>Not played ({formatMinutes(unplayedSeconds)}, left early)</span>
                          <span className="font-semibold text-emerald-300">− {inr(unplayedCredit)}</span>
                        </div>
                      )}
                      {playedLoading && <p className="text-zinc-400">Checking time played…</p>}
                      {playedError && <p role="alert" className="text-amber-300">{playedError} <button type="button" className="underline" onClick={() => setSummaryVersion((v) => v + 1)}>Retry</button></p>}
                      {parsedWaiveOff > 0 && (
                        <div className="flex items-center justify-between">
                          <span>Discount</span>
                          <span className="font-semibold text-amber-300">− {inr(parsedWaiveOff)}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-zinc-700/70 bg-zinc-800/55 p-2.5 sm:p-3">
                    <p className="mb-2 text-sm font-semibold text-zinc-100">Payment history</p>
                    <div className="space-y-1.5 text-xs text-zinc-300">
                      <div className="flex items-center justify-between">
                        <span>Initial booking paid</span>
                        <span className="font-semibold text-zinc-100">{inr(paidInitialAmount)}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>Meals paid</span>
                        <span className="font-semibold text-zinc-100">{inr(paidMealsAmount)}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>Extra time paid</span>
                        <span className="font-semibold text-zinc-100">{inr(paidExtraAmount)}</span>
                      </div>
                      <div className="flex items-center justify-between border-t border-zinc-700/70 pt-1.5 text-sm">
                        <span className="font-semibold text-zinc-100">Total paid amount</span>
                        <span className="font-bold text-emerald-300">{inr(totalPaidAmount)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-zinc-700/70 bg-zinc-800/55 p-2.5 sm:p-3 lg:sticky lg:top-2 lg:h-fit">
                {!upiQr && (<>
                <div className="mb-3 sm:mb-4">
                  <label htmlFor="waive-off-amount" className="mb-2 block text-sm font-medium text-zinc-200">
                    Discount (optional, ₹)
                  </label>
                  <motion.input
                    id="waive-off-amount"
                    type="text"
                    value={waiveOffAmount}
                    onChange={handleWaiveOffChange}
                    inputMode="numeric"
                    pattern="[0-9]*"
                    className={`w-full rounded-lg border bg-zinc-900/70 p-2.5 text-sm text-zinc-100 transition-all duration-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-500 sm:p-3 ${
                      waiveOffError ? "border-red-500 focus:ring-red-500" : "border-zinc-600"
                    }`}
                    placeholder="0"
                    aria-invalid={waiveOffError ? "true" : "false"}
                    aria-describedby={waiveOffError ? "waive-off-error" : undefined}
                    whileFocus={{ scale: 1.02 }}
                  />
                  {waiveOffError && (
                    <p id="waive-off-error" className="mt-1 text-sm text-red-400">
                      {waiveOffError}
                    </p>
                  )}
                </div>

                <div className="mb-4 sm:mb-5">
                  <label className="mb-2 block text-sm font-medium text-zinc-200">
                    Payment method
                  </label>
                  <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Payment method">
                    {[
                      { key: "cash", label: "Cash", Icon: IndianRupee },
                      { key: "card", label: "Card", Icon: CreditCard },
                      { key: "upi_qr", label: "UPI QR (auto)", Icon: QrCode },
                      { key: "upi", label: "Café UPI", Icon: Smartphone },
                      { key: "credit", label: "Credit", Icon: Wallet },
                    ].filter(({ key }) => !(isGroupBill && key === "upi_qr")).map(({ key, label, Icon }) => (
                      <motion.button
                        key={key}
                        disabled={!!upiQr}
                        onClick={() => setPaymentMode(key)}
                        onKeyDown={(e) => handlePaymentModeKeyDown(e, key)}
                        className={`flex min-h-16 flex-col items-center justify-center rounded-lg border p-2 sm:min-h-0 sm:p-3 transition-all duration-200
                          ${
                            paymentMode === key
                              ? "border-blue-400 bg-blue-500/20 ring-2 ring-blue-500/30"
                              : "border-zinc-600 bg-zinc-900/60 text-zinc-100 hover:bg-zinc-800"
                          }`}
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.95 }}
                        aria-checked={paymentMode === key}
                        role="radio"
                      >
                        <Icon
                          className={`mb-1.5 h-5 w-5 ${paymentMode === key ? "text-blue-300" : "text-zinc-400"}`}
                        />
                        <span
                          className={`text-xs font-medium sm:text-sm ${paymentMode === key ? "text-blue-200" : "text-zinc-200"}`}
                        >
                          {label}
                        </span>
                      </motion.button>
                    ))}
                  </div>
                </div>
                </>)}

                {paymentMode === "credit" && (
                  <div className="mb-4 rounded-xl border border-zinc-700/70 bg-zinc-900/60 p-2.5 sm:mb-5 sm:p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-zinc-100">Credit Account Status</p>
                        <p className="text-xs text-zinc-400">
                          {selectedUserProfile?.id
                            ? `Matched customer: ${selectedUserProfile.name}`
                            : "No credit-enabled customer matched yet."}
                        </p>
                      </div>
                      {!creditAccount?.is_active && (
                        <button
                          type="button"
                          onClick={() => setShowCreditAccountModal(true)}
                          className={buttonVariants({ variant: "soft-info", size: "sm" })}
                        >
                          Create Credit Account
                        </button>
                      )}
                    </div>
                    {creditAccountLoading ? (
                      <p className="mt-2 text-xs text-zinc-400">Loading credit account...</p>
                    ) : creditAccount?.is_active ? (
                      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-2">
                          <p className="text-[11px] uppercase tracking-wide text-emerald-300">Limit</p>
                          <p className="text-sm font-semibold text-emerald-100">{inr(Number(creditAccount.credit_limit || 0))}</p>
                        </div>
                        <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2">
                          <p className="text-[11px] uppercase tracking-wide text-amber-300">Outstanding</p>
                          <p className="text-sm font-semibold text-amber-100">{inr(Number(creditAccount.outstanding_amount || 0))}</p>
                        </div>
                        <div className="rounded-lg border border-blue-500/20 bg-blue-500/10 px-3 py-2">
                          <p className="text-[11px] uppercase tracking-wide text-blue-300">Available</p>
                          <p className="text-sm font-semibold text-blue-100">{inr(availableCreditAmount)}</p>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-2 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                        {creditAccountError || "No credit account configured for this customer."}
                      </div>
                    )}
                  </div>
                )}

                {settlementError && <div role="alert" className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{settlementError}</div>}
                {upiQr ? (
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
                ) : (
                <div className="settlement-actions flex flex-col gap-2">
                  <div className="mb-2 flex items-center justify-between border-t border-white/10 pt-3 text-sm"><span className="text-zinc-400">Collect now</span><strong className="text-lg tabular-nums text-zinc-100">{inr(payableAmount)}</strong></div>
                  {payableAmount > 0 && <p className="mb-2 text-xs text-zinc-400">{paymentMode === "credit" ? "This amount will be added to the customer’s credit account." : paymentMode === "upi_qr" ? "The customer scans a QR. The bill is marked paid and the session ends automatically once the payment arrives." : "Confirm only after receiving payment."}</p>}
                  <motion.button
                    onClick={handleSettle}
                    className="dashboard-btn-primary w-full rounded-md px-4 py-2.5 text-sm font-medium disabled:opacity-50 sm:px-6 sm:py-2"
                    disabled={loading || summaryLoading || !!summaryError || !!waiveOffError || !vendorId || (paymentMode === "credit" && (!creditAccount?.is_active || availableCreditAmount < payableAmount))}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    aria-label="End session"
                  >
                    <span className="flex items-center justify-center gap-2">
                      {loading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Processing...
                        </>
                      ) : (
                        <>
                          <CheckCircle className="w-4 h-4" />
                          {payableAmount === 0 ? "End session" : paymentMode === "credit" ? "Add to credit & end session" : paymentMode === "upi_qr" ? "Show payment QR" : "Payment received & end session"}
                        </>
                      )}
                    </span>
                  </motion.button>
                  <motion.button
                    onClick={() => {
                      setShowOverlay(false);
                      setWaiveOffAmount("");
                      setWaiveOffError("");
                      setPaymentSummary(null);
                      setSummaryError("");
                    }}
                    className="w-full rounded-md border border-zinc-600 bg-zinc-900/80 px-4 py-2.5 text-sm font-medium text-zinc-200 transition-all duration-200 hover:bg-zinc-800 disabled:opacity-50 sm:px-5 sm:py-2"
                    disabled={loading}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    aria-label="Cancel extra payment"
                  >
                    <span className="flex items-center justify-center gap-2">
                      <X className="w-4 h-4" />
                      Cancel
                    </span>
                  </motion.button>
                </div>
                )}
              </div>
            </div>}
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
              setSelectedUserProfile({
                id: user.userId || undefined,
                name: user.name,
                email: user.email || "",
                phone: user.phone || "",
              });
              setShowCreditAccountModal(false);
            }}
          />
        </>
      )}
    </AnimatePresence>
  );
};


export default function ExtraBookingOverlay(props:ExtraBookingOverlayProps) {
  // Kiosk sessions check out in two steps: first the metered extra time, then
  // the normal bill (unpaid booking, meals, discount) and console release.
  const runtimeId = props.selectedSlot?.runtime?.runtime_id as string | undefined;
  const [extensionPaidFor, setExtensionPaidFor] = useState<string | null>(null);
  useEffect(() => { if (!props.showOverlay) setExtensionPaidFor(null); }, [props.showOverlay]);
  if(props.showOverlay&&runtimeId&&props.vendorId&&extensionPaidFor!==runtimeId)return <ExtensionSettlement runtimeId={runtimeId} vendorId={props.vendorId} onClose={()=>props.setShowOverlay(false)} onUpdated={()=>props.setRefreshSlots(prev=>!prev)} onContinue={()=>setExtensionPaidFor(runtimeId)}/>;
  return <SettlementOverlay key={`${props.vendorId}:${props.selectedSlot?.bookingId || props.selectedSlot?.bookId}:${props.showOverlay}`} {...props}/>;
}
