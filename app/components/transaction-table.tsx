"use client";
import HistoryImport from "./history-import";
import { GamerName } from "./gamer-profile-host";
import CafeAuditPanel from "./cafe-audit-panel";
import ShiftReport from "./shift/shift-report";
import StaffFamilyReport from "./staff-family-report";
import type { StaffFamilyCharge } from "@/lib/staff-family";
import { cafeCall, type Shift } from "@/lib/cafe-api";
import {Button} from "@/components/ui/button";
import { httpJson } from "@/lib/http-client";
import { useMemo, useRef, useState, useEffect } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { motion } from "framer-motion";
import FilterComponent from "./filterComponenet";
import { Input } from "@/components/ui/input";
import { ArrowUpIcon, ArrowDownIcon, SearchIcon, DollarSignIcon, CreditCardIcon, UserIcon, ClockIcon, FilterIcon, Download, ChevronRight, Pencil, Trash2 } from 'lucide-react';
import { saveAs } from "file-saver";
import { Badge } from "@/components/ui/badge";
import { jwtDecode } from "jwt-decode";
import React from "react";
import { DASHBOARD_URL} from "@/src/config/env";
import { SectionSkeleton } from "@/components/ui/section-skeleton";
import { MobileCompactCard } from "@/components/ui/mobile-compact-card";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { readStringParam, updateSearchParams } from "@/lib/deeplink";
import { useSocket } from "@/app/context/SocketContext";
import { useDashboardData } from "@/app/context/DashboardDataContext";
import { ApiError } from "@/lib/http-client";
import { useApiClient } from "@/app/hooks/useApiClient";
import { SettlementSummaryPanel, fetchSettlementSummary } from "./settlement-summary-panel";
import { buildSettlementWorkbook, settlementReportFileName } from "@/lib/settlement-report";
import { settlementFields } from "@/lib/settlement-rules";
import { useAccess } from "@/app/context/AccessContext";
import { istDate } from "@/lib/flex-booking";
import { discardableIds, editTarget, type EditTarget } from "@/lib/split-payment";
import { bookingLabel, foodDiscount, visitKey, visitParts, groupBills, playSpan, type Bill, type PlayedStation } from "@/lib/transaction-bills";
import BookingBillDialog from "./booking-bill-dialog";
import EditPaymentDialog from "./edit-payment-dialog";
import DiscardedEntries from "./discarded-entries";
import DiscardTransactionDialog from "./discard-transaction-dialog";

// Socket events after which the money on this page may have changed.
const MONEY_EVENTS = ["booking_payment_update", "booking_updated", "booking", "session.updated",
  "cafe_session_updated", "pay_at_cafe_accepted", "current_slot"];

interface Transaction {
  id: number | string;
  /** Every payment behind this row, when the report grouped several. */
  transactionIds?: number[];
  /** The payment this row was split from, when a bill was paid more than one way. */
  splitOf?: number | null;
  source?: "cafe_wallet";
  label?: string;
  walletKind?: string;
  /** Extra time collected at the desk whose payment can be corrected. */
  collectionId?: number | null;
  channel?: string;
  paymentMethod?: string;
  paymentMethodLabel?: string;
  collectedBy?: string;
  hashOwesCafe?: number;
  bookingId?: number | null;
  visitId?: number | null;
  userName: string;
  userId: number;
  amount: number;
  appFeeAmount?: number;
  netAmount?: number;
  originalAmount: number;
  discountedAmount: number;
  modeOfPayment: string;
  paymentUseCase?: string;
  bookingType: string;
  settlementStatus: string;
  slotDate: string;
  slotTime: string;
  playStart?: string | null;
  playEnd?: string | null;
  stations?: PlayedStation[];
  sourceChannel?: string;
  staffName?: string;
  shiftStaff?: string | null;
  shiftId?: string | null;
  staffFamily?: StaffFamilyCharge | null;
  baseAmount?: number;
  mealsAmount?: number;
  controllerAmount?: number;
  waiveOffAmount?: number;
  taxableAmount?: number;
  gstRate?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  totalWithTax?: number;
}

const MOBILE_PAGE_SIZE = 50;
const LIVE_RELOAD_GAP_MS = 10_000;

function describeLoadError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return "Your session has expired. Sign in again to see transactions.";
    if (error.status === 403) return error.message && error.message !== "Forbidden"
      ? error.message
      : "Your role or plan does not include transactions.";
    if (error.status === 400) return error.message;
  }
  const message = error instanceof Error ? error.message : "";
  if (/timeout/i.test(message)) return "The report is taking too long. Try a shorter date range or retry.";
  if (typeof navigator !== "undefined" && !navigator.onLine) return "You are offline. Transactions will load when you are back online.";
  return "Could not load transactions. Please retry.";
}

interface VendorTaxProfile {
  gst_registered: boolean;
  gst_enabled: boolean;
  gst_rate: number;
  gstin?: string;
}

type ColumnKey =
  | "bookingId"
  | "slotDate"
  | "slotTime"
  | "userName"
  | "amount"
  | "appFeeAmount"
  | "netAmount"
  | "collectedBy"
  | "hashOwesCafe"
  | "modeOfPayment"
  | "paymentUseCase"
  | "bookingType"
  | "settlementStatus"
  | "sourceChannel"
  | "staffName"
  | "shiftStaff"
  | "staffFamily"
  | "breakup"
  | "gst"
  | "totalWithTax";

const transactionColumns: Array<{ key: ColumnKey; label: string }> = [
  { key: "bookingId", label: "Booking" },
  { key: "userName", label: "Gamer" },
  { key: "slotTime", label: "Time in – out" },
  { key: "bookingType", label: "For" },
  { key: "totalWithTax", label: "Total (incl. GST)" },
  { key: "modeOfPayment", label: "Paid by" },
  { key: "settlementStatus", label: "Status" },
  { key: "staffFamily", label: "Staff Family" },
  { key: "staffName", label: "Staff" },
  { key: "shiftStaff", label: "Shift" },
  { key: "collectedBy", label: "Collected By" },
  { key: "amount", label: "Amount" },
  { key: "appFeeAmount", label: "App Fee" },
  { key: "netAmount", label: "Net Amount" },
  { key: "hashOwesCafe", label: "Hash Owes You" },
  { key: "breakup", label: "Breakup" },
  { key: "gst", label: "GST" },
  { key: "paymentUseCase", label: "Use Case" },
  { key: "sourceChannel", label: "Source" },
  { key: "slotDate", label: "Date" },
];

function getToken() {
  if (typeof window !== "undefined") {
    const rbacToken = localStorage.getItem("rbac_access_token_v1");
    const jwtToken = localStorage.getItem("jwtToken");
    return rbacToken || jwtToken;
  }
  return null;
}

/** When they played, with how long and when they paid underneath. Food-only sales just say when they were paid or billed. */
function PlayTime({ row }: { row: Transaction }) {
  const span = playSpan(row);
  // Money still owed has only been billed so far.
  const owed = ["pending", "due", "unpaid", "part paid"].includes(String(row.settlementStatus || "").toLowerCase());
  const paid = `${owed ? "Billed" : "Paid"} ${String(row.slotTime || "-").replace(/^0/, "")}`;
  if (!span) return <span className="text-xs tabular-nums text-muted-foreground">{paid}</span>;
  return (
    <div className="tabular-nums leading-tight">
      <p className="text-sm font-medium text-foreground">
        {span.start}
        <span aria-hidden="true" className="mx-1.5 font-normal text-muted-foreground">→</span><span className="sr-only"> to </span>
        {span.end || <span className="text-emerald-600 dark:text-emerald-400">Playing now</span>}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{[span.day, span.length, paid].filter(Boolean).join(" · ")}</p>
    </div>
  );
}

const formatSignedRupees = (value: number) => `${value < 0 ? "−" : ""}₹${Math.abs(value).toFixed(2)}`;

function getVendorIdFromToken(decoded: any): number | null {
  if (!decoded) return null;

  if (decoded.vendor_id !== undefined && decoded.vendor_id !== null) {
    const n = Number(decoded.vendor_id);
    if (!Number.isNaN(n)) return n;
  }

  if (decoded.sub && typeof decoded.sub === "object" && decoded.sub.id !== undefined && decoded.sub.id !== null) {
    const n = Number(decoded.sub.id);
    if (!Number.isNaN(n)) return n;
  }

  if (typeof decoded.sub === "string" && /^\d+$/.test(decoded.sub)) {
    const n = Number(decoded.sub);
    if (!Number.isNaN(n)) return n;
  }

  return null;
}

export function TransactionTable() {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  // The cafe's day (India), whatever time zone this device is in: the report is in IST too.
  const getTodayISODate = () => istDate();
  const getMonthStartISODate = () => `${istDate().slice(0, 8)}01`;

  const [reportView,setReportView]=useState<'bookings'|'settlement'|'ledger'|'shifts'|'family'|'discarded'>('bookings');
  const api = useApiClient();
  const [downloading, setDownloading] = useState(false);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [boolTrans, setBoolTrans] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const { socket } = useSocket();
  // The cafe picked in the cafe switcher, like every other page; the token's
  // own cafe only when nothing is picked.
  const { vendorId: selectedVendorId } = useDashboardData();
  const [tokenVendorId, setVendorId] = useState<number | null>(null);
  const vendorId = selectedVendorId ?? tokenVendorId;
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  // Reloads the figures in place, keeping the opened days and gamers open.
  const [refreshKey, setRefreshKey] = useState(0);
  const refreshRef = useRef<() => void>(() => {});
  useEffect(() => { if (refreshKey) refreshRef.current(); }, [refreshKey]);
  const [mobileLimit, setMobileLimit] = useState(MOBILE_PAGE_SIZE);
  const [fromDate, setFromDate] = useState<string>(getMonthStartISODate());
  const [toDate, setToDate] = useState<string>(getTodayISODate());
  const [appliedFromDate, setAppliedFromDate] = useState<string>(getMonthStartISODate());
  const [appliedToDate, setAppliedToDate] = useState<string>(getTodayISODate());
  // Until someone picks dates, the range is "this month to today" and moves on at midnight.
  const [autoRange, setAutoRange] = useState(true);
  const [today, setToday] = useState<string>(getTodayISODate());
  const { can, activeStaff } = useAccess();
  const isOwner = activeStaff?.role === "owner";
  const [editPayment, setEditPayment] = useState<EditTarget | null>(null);
  const [discarding, setDiscarding] = useState<{ ids: number[]; kept: number } | null>(null);
  const [filters, setFilters] = useState({
    modeOfPayment: null as string | null,
    bookingType: null as string | null,
    settlementStatus: null as string | null,
  });
  const [showFilter, setShowFilter] = useState(false);
  const [showColumnSelector, setShowColumnSelector] = useState(false);
  const [taxProfile, setTaxProfile] = useState<VendorTaxProfile | null>(null);
  const [deepLinkReady, setDeepLinkReady] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState<Record<ColumnKey, boolean>>({
    bookingId: true,
    slotDate: true,
    slotTime: true,
    userName: true,
    amount: true,
    appFeeAmount: true,
    netAmount: true,
    collectedBy: true,
    hashOwesCafe: true,
    modeOfPayment: true,
    paymentUseCase: true,
    bookingType: true,
    settlementStatus: true,
    sourceChannel: true,
    staffName: true,
    shiftStaff: true,
    staffFamily: true,
    breakup: true,
    gst: true,
    totalWithTax: true,
  });

  const cardVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0 },
  };

  const tableVariants = {
    hidden: { opacity: 0 },
    visible: { opacity: 1 },
  };

  const boxVariants = {
    hidden: { opacity: 1, scale: 0.5 },
    visible: { opacity: 1, scale: 1 },
    hover: { scale: 1.1 },
  };

  const filteredTransactions = useMemo(() => {
    // Ensure transactions is always an array before filtering
    if (!Array.isArray(transactions)) return [];
    return transactions.filter((t) => {
      const isModeOfPaymentValid =
        !filters.modeOfPayment ||
        (t.modeOfPayment &&
          t.modeOfPayment.toLowerCase().trim() ===
            filters.modeOfPayment.toLowerCase().trim());

      const isBookingTypeValid =
        !filters.bookingType ||
        (t.bookingType &&
          t.bookingType.toLowerCase().trim() ===
            filters.bookingType.toLowerCase().trim());

      const isSettlementStatusValid =
        !filters.settlementStatus ||
        (t.settlementStatus &&
          t.settlementStatus.toLowerCase().trim() ===
            filters.settlementStatus.toLowerCase().trim());

      // Search term check (case-insensitive)
      const searchFields = [
        String(t.bookingId ?? ""),
        t.userName,
        t.modeOfPayment,
        t.bookingType,
        t.paymentUseCase || "",
        t.sourceChannel || "",
        t.staffName || "",
        t.staffFamily ? `${t.staffFamily.staffName} ${t.staffFamily.memberName}` : "",
      ].map((field) => String(field).toLowerCase()
      );
      const isSearchMatch = searchFields.some((field) =>
        field.includes(searchTerm.toLowerCase())
      );

      // Return true only if all filter conditions and search term match
      return (
        isModeOfPaymentValid &&
        isBookingTypeValid &&
        isSettlementStatusValid &&
        isSearchMatch
      );
    });
  }, [searchTerm, filters, transactions]);

  useEffect(() => {
    const candidateTokens = typeof window !== "undefined"
      ? [localStorage.getItem("rbac_access_token_v1"), localStorage.getItem("jwtToken")].filter(Boolean) as string[]
      : [];

    let resolvedToken: string | null = null;
    for (const candidate of candidateTokens) {
      try {
        const decoded: any = jwtDecode(candidate);
        const resolvedVendorId = getVendorIdFromToken(decoded);
        if (resolvedVendorId) {
          resolvedToken = candidate;
          setVendorId(resolvedVendorId);
          break;
        }
      } catch {
        // Try next token candidate.
      }
    }

    if (!resolvedToken) {
      // Keep old behavior fallback so we still send token if available.
      resolvedToken = getToken();
    }
    setToken(resolvedToken);
  }, []);

  useEffect(() => {
    const q = readStringParam(searchParams, "q", "");
    const linkedFrom = readStringParam(searchParams, "from", getMonthStartISODate());
    const linkedTo = readStringParam(searchParams, "to", getTodayISODate());
    const linkedPay = readStringParam(searchParams, "pay", "");
    const linkedType = readStringParam(searchParams, "type", "");
    const linkedSettle = readStringParam(searchParams, "settle", "");

    setSearchTerm(q);
    setFromDate(linkedFrom);
    setToDate(linkedTo);
    setAppliedFromDate(linkedFrom);
    setAppliedToDate(linkedTo);
    setFilters({
      modeOfPayment: linkedPay || null,
      bookingType: linkedType || null,
      settlementStatus: linkedSettle || null,
    });
    setAutoRange(linkedFrom === getMonthStartISODate() && linkedTo === getTodayISODate());
    setDeepLinkReady(true);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setToday(istDate()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (deepLinkReady && autoRange) applyRange(getMonthStartISODate(), today);
  }, [today]);

  const applyRange = (from: string, to: string) => {
    setFromDate(from);
    setToDate(to);
    setAppliedFromDate(from);
    setAppliedToDate(to);
    setAutoRange(from === getMonthStartISODate() && to === getTodayISODate());
  };

  useEffect(() => {
    if (!vendorId || !token) return;

    const POLL_INTERVAL = 60 * 1000; // 1 minute

    let pollingInterval: NodeJS.Timeout;

    const fromDateApi = (appliedFromDate || getMonthStartISODate()).replaceAll("-", "");
    const toDateApi = (appliedToDate || getTodayISODate()).replaceAll("-", "");
    // Backend route format: /transactionReport/<vendor_id>/<to_date>/<from_date>
    const apiUrl = `${DASHBOARD_URL}/api/transactionReport/${vendorId}/${toDateApi}/${fromDateApi}`;

    const controller = new AbortController();
    let inFlight = false;
    let lastLoadAt = 0;
    const loadData = async (initial = false) => {
      if (inFlight || controller.signal.aborted || (!initial && document.hidden)) return;
      inFlight = true;
      if (initial) {
        setBoolTrans(true);
        setTransactions([]);
        setMobileLimit(MOBILE_PAGE_SIZE);
        setLoadError(null);
      }
      lastLoadAt = Date.now();

      try {
        const data = await httpJson<Transaction[]>(apiUrl, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
          // A long range for a busy cafe can take a while on a cold server;
          // 12s used to give up and leave the page at ₹0 with no message.
          timeoutMs: 30000,
          retries: 1,
        });
        if (controller.signal.aborted) return;
        // The server already sends newest first (IST date, then time).
        setTransactions(Array.isArray(data) ? data : []);
        setLoadError(null);
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error("Error fetching transactions:", error);
        setLoadError(describeLoadError(error));
      } finally {
        inFlight = false;
        if (!controller.signal.aborted) setBoolTrans(false);
      }
    };

    void loadData(true);
    refreshRef.current = () => void loadData();
    const reloadImported = () => void loadData();
    window.addEventListener("desk-transactions-imported", reloadImported);
    // Refresh soon after any payment or session change instead of waiting for the poll.
    let liveTimer: ReturnType<typeof setTimeout> | undefined;
    // Busy cafes send many of these a minute; reload at most every 10s.
    const reloadLive = () => {
      clearTimeout(liveTimer);
      const wait = Math.max(800, LIVE_RELOAD_GAP_MS - (Date.now() - lastLoadAt));
      liveTimer = setTimeout(() => void loadData(), wait);
    };
    MONEY_EVENTS.forEach((event) => socket?.on(event, reloadLive));

    pollingInterval = setInterval(() => {
      loadData();
    }, POLL_INTERVAL);

    return () => {
      window.removeEventListener("desk-transactions-imported", reloadImported);
      MONEY_EVENTS.forEach((event) => socket?.off(event, reloadLive));
      clearTimeout(liveTimer);
      controller.abort();
      clearInterval(pollingInterval);
    };
  }, [vendorId, token, appliedFromDate, appliedToDate, socket, reloadKey]);

  useEffect(() => {
    if (!deepLinkReady) return;
    const next = updateSearchParams(searchParams, {
      q: searchTerm || null,
      // The usual range stays out of the link, so a saved tab or bookmark opens on today.
      from: autoRange ? null : appliedFromDate || null,
      to: autoRange ? null : appliedToDate || null,
      pay: filters.modeOfPayment || null,
      type: filters.bookingType || null,
      settle: filters.settlementStatus || null,
    });
    const currentQuery = searchParams.toString();
    const nextQuery = next.toString();
    if (currentQuery === nextQuery) return;
    router.replace(nextQuery ? `${pathname}?${nextQuery}` : pathname, { scroll: false });
  }, [deepLinkReady, searchTerm, autoRange, appliedFromDate, appliedToDate, filters, pathname, router, searchParams]);

  useEffect(() => {
    if (!vendorId) return;
    let cancelled = false;

    const loadTaxProfile = async () => {
      try {
        const res = await fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/tax-profile`);
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) {
          setTaxProfile(data?.profile || null);
        }
      } catch {
        // Keep GST export resilient even if tax profile endpoint fails.
      }
    };

    loadTaxProfile();
    return () => {
      cancelled = true;
    };
  }, [vendorId]);

  const getTransactionTax = (t: Transaction): number => {
    const componentTax = Number(t.cgstAmount || 0) + Number(t.sgstAmount || 0) + Number(t.igstAmount || 0);
    if (componentTax > 0) return componentTax;

    const taxable = Number(t.taxableAmount ?? t.amount ?? 0);
    const rate = Number(t.gstRate ?? (taxProfile?.gst_enabled ? taxProfile.gst_rate : 0) ?? 0);
    if (taxable > 0 && rate > 0) return (taxable * rate) / 100;

    const totalWithTax = Number(t.totalWithTax ?? 0);
    const amount = Number(t.amount ?? 0);
    const derived = totalWithTax - amount;
    return derived > 0 ? derived : 0;
  };

  const getTransactionTotalWithTax = (t: Transaction): number => {
    const totalWithTax = Number(t.totalWithTax ?? 0);
    if (totalWithTax > 0) return totalWithTax;
    const taxable = Number(t.taxableAmount ?? t.amount ?? 0);
    return taxable + getTransactionTax(t);
  };

  const metrics = useMemo(() => {
    if (!filteredTransactions.length) {
      return {
        total: 0,
        appFeeTotal: 0,
        netTotal: 0,
        uniqueUsers: 0,
        pendingSettlements: 0,
        cashTransactions: 0,
        cashPct: 0,
      };
    }

    // Gross is what gamers actually paid. It used to add an estimated GST on
    // top of every amount and count cafe wallet top-ups as sales, so money a
    // gamer prepaid was counted again when they spent it.
    const isPrepaidMovement = (t: Transaction) =>
      t.source === "cafe_wallet" && ["wallet_topup", "wallet_refund"].includes(String(t.bookingType || ""));
    const total = filteredTransactions.reduce(
      (sum, t) => sum + (isPrepaidMovement(t) ? 0 : Number(t.amount || 0)),
      0
    );
    const appFeeTotal = filteredTransactions.reduce(
      (sum, t) => sum + Number(t.appFeeAmount || 0),
      0
    );
    const netTotal = total - appFeeTotal;
    const uniqueUsers = new Set(filteredTransactions.map((t) => t.userName)).size;
    const pendingSettlements = filteredTransactions.filter(
      (t) => String(t.settlementStatus || "").toLowerCase() === "pending"
    ).length;
    const cashTransactions = filteredTransactions.filter(
      (t) => String(t.modeOfPayment || "").toLowerCase() === "cash"
    ).length;
    const cashPct = (cashTransactions / filteredTransactions.length) * 100;

    return { total, appFeeTotal, netTotal, uniqueUsers, pendingSettlements, cashTransactions, cashPct };
  }, [filteredTransactions, taxProfile]);

  async function downloadFilteredData() {
    if (!vendorId || downloading) return;
    setDownloading(true);
    try {
      const ExcelJS = (await import("exceljs")).default;
      const [summary, shifts] = await Promise.all([
        fetchSettlementSummary(api, vendorId, appliedFromDate, appliedToDate).catch(() => null),
        // Cash-drawer shifts for the same range; the report still downloads if this fails.
        cafeCall<Shift[]>(`/${vendorId}/shifts?from=${appliedFromDate}&to=${appliedToDate}`).catch(() => []),
      ]);
      let cafeName = `Cafe #${vendorId}`;
      try {
        const cafes = JSON.parse(localStorage.getItem("vendors") || "[]");
        cafeName = cafes.find((c: any) => String(c.id) === String(vendorId))?.cafe_name || cafeName;
      } catch {
        // Keep the fallback name.
      }
      // The report always covers the whole date range so it matches the
      // Settlement Report; search and filters only change the table on screen.
      const workbook = await buildSettlementWorkbook(ExcelJS, transactions, summary, {
        cafeName,
        gstin: taxProfile?.gstin || null,
        from: appliedFromDate,
        to: appliedToDate,
        shifts,
      });
      const buffer = await workbook.xlsx.writeBuffer();
      saveAs(
        new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
        settlementReportFileName(cafeName, appliedFromDate, appliedToDate),
      );
    } catch (error) {
      console.error("Settlement report download failed:", error);
    } finally {
      setDownloading(false);
    }
  }

  const [expandedDates, setExpandedDates] = useState<string[]>([]);
  const [openBill, setOpenBill] = useState<{ date: string; key: string } | null>(null);

  const toggleDateExpand = (dateKey: string) => {
    setExpandedDates(prev =>
      prev.includes(dateKey) ? prev.filter(d => d !== dateKey) : [...prev, dateKey]
    );
  };

  // One line per visit: its charges, extras, discount and split payments added up.
  const bills = useMemo(() => groupBills(filteredTransactions, getTransactionTotalWithTax), [filteredTransactions, taxProfile]);
  const billsByDate = new Map<string, Bill<Transaction>[]>();
  for (const bill of bills) billsByDate.set(bill.summary.slotDate, [...(billsByDate.get(bill.summary.slotDate) || []), bill]);
  // Opened booking: every charge of it that day, also those a search or filter hides from the list.
  const openCharges = openBill ? transactions.filter((t) => t.slotDate === openBill.date && visitKey(t) === openBill.key) : [];
  const showBill = (bill: Bill<Transaction>) => setOpenBill({ date: bill.summary.slotDate, key: visitKey(bill.charges[0]) });

  // The newest day starts open, so today's bookings show without a tap.
  const newestDate = filteredTransactions[0]?.slotDate;
  const openedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!newestDate || openedFor.current === newestDate) return;
    openedFor.current = newestDate;
    setExpandedDates((prev) => prev.includes(newestDate) ? prev : [...prev, newestDate]);
  }, [newestDate]);

  const renderTransactionCell = ({ summary: transaction, charges }: Bill<Transaction>, key: ColumnKey) => {
    switch (key) {
      case "bookingId":
        return <TableCell className="whitespace-nowrap px-4 py-3 font-medium text-primary">{bookingLabel(charges) || "View"}</TableCell>;
      case "slotDate":
        return <TableCell className="whitespace-nowrap px-4 py-3 text-muted-foreground">{transaction.slotDate}</TableCell>;
      case "slotTime":
        return <TableCell className="whitespace-nowrap px-4 py-3"><PlayTime row={transaction} /></TableCell>;
      case "userName":
        return <TableCell className="whitespace-nowrap px-4 py-3 font-medium text-foreground"><GamerName userId={transaction.userId} name={transaction.userName} className="font-medium" /></TableCell>;
      case "amount":
        return <TableCell className="px-4 py-3 text-right font-medium text-foreground">{formatSignedRupees(transaction.amount)}</TableCell>;
      case "appFeeAmount":
  return (
          <TableCell className="px-4 py-3 text-right text-muted-foreground">
            ₹{Number(transaction.appFeeAmount || 0).toFixed(2)}
          </TableCell>
        );
      case "netAmount":
        return (
          <TableCell className="px-4 py-3 text-right font-medium text-foreground">
            {formatSignedRupees(Number(transaction.netAmount ?? (transaction.amount - (transaction.appFeeAmount || 0))))}
          </TableCell>
        );
      case "collectedBy": {
        const who = settlementFields(transaction).collectedBy;
        return (
          <TableCell className="px-4 py-3">
            <Badge variant="outline" className={who === "hash" ? "border-sky-400/50 text-sky-600 dark:text-sky-300" : "border-zinc-300 text-zinc-700 dark:border-zinc-500/70 dark:text-zinc-300"}>
              {who === "hash" ? "Hash" : "Cafe"}
            </Badge>
          </TableCell>
        );
      }
      case "hashOwesCafe": {
        const owed = transaction.source === "cafe_wallet" ? 0 : settlementFields(transaction).hashOwesCafe;
        return (
          <TableCell className={`px-4 py-3 text-right ${owed < 0 ? "text-rose-500" : "text-zinc-700 dark:text-zinc-300"}`}>
            {owed < 0 ? "−" : ""}₹{Math.abs(owed).toFixed(2)}
          </TableCell>
        );
      }
      case "modeOfPayment":
        return (
          <TableCell className="px-4 py-3">
            <span className="inline-flex items-center gap-2 whitespace-nowrap">
              <Badge variant="secondary" className="bg-muted/80 text-foreground">{transaction.modeOfPayment}</Badge>
              {editButton(charges)}
            </span>
          </TableCell>
        );
      case "paymentUseCase":
        return (
          <TableCell className="px-4 py-3">
            <Badge variant="outline" className="border-border text-muted-foreground">
              {transaction.paymentUseCase || "-"}
            </Badge>
          </TableCell>
        );
      case "bookingType":
        return (
          <TableCell className="whitespace-nowrap px-4 py-3 text-foreground">
            {transaction.label || transaction.bookingType}
          </TableCell>
        );
      case "settlementStatus":
        return (
          <TableCell className="px-4 py-3">
            <Badge
              variant={
                transaction.settlementStatus === "done"
                  ? "default"
                  : transaction.settlementStatus === "pending"
                  ? "secondary"
                  : "outline"
              }
              className={
                transaction.settlementStatus === "done"
                  ? "border-emerald-500/30 bg-emerald-500/20 text-emerald-400"
                  : transaction.settlementStatus === "pending"
                  ? "border-amber-500/30 bg-amber-500/20 text-amber-400"
                  : "border-border text-muted-foreground"
              }
            >
              {transaction.settlementStatus}
            </Badge>
          </TableCell>
        );
      case "sourceChannel":
        return <TableCell className="px-4 py-3 text-muted-foreground">{transaction.sourceChannel || "-"}</TableCell>;
      case "staffName":
        return <TableCell className="px-4 py-3 text-muted-foreground">{transaction.staffName || "-"}</TableCell>;
      case "shiftStaff":
        return <TableCell className="px-4 py-3 text-muted-foreground">{transaction.shiftStaff ? `${transaction.shiftStaff}'s shift` : "No shift"}</TableCell>;
      case "staffFamily":
        return (
          <TableCell className="whitespace-nowrap px-4 py-3 text-muted-foreground">
            {transaction.staffFamily ? <><span className="text-foreground">{transaction.staffFamily.staffName}</span> pays ({transaction.staffFamily.relation.toLowerCase()})</> : "-"}
          </TableCell>
        );
      case "breakup":
        return (
          <TableCell className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
            B:{(transaction.baseAmount || 0).toFixed(0)} M:{(transaction.mealsAmount || 0).toFixed(0)} C:{(transaction.controllerAmount || 0).toFixed(0)} W:{(transaction.waiveOffAmount || 0).toFixed(0)}
          </TableCell>
        );
      case "gst":
        return (
          <TableCell className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
            {transaction.gstRate ? `${transaction.gstRate}%` : "-"}
            {transaction.gstRate
              ? ` | C:${(transaction.cgstAmount || 0).toFixed(2)} S:${(transaction.sgstAmount || 0).toFixed(2)} I:${(transaction.igstAmount || 0).toFixed(2)}`
              : ""}
          </TableCell>
        );
      case "totalWithTax":
        return (
          <TableCell className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">
            {formatSignedRupees(transaction.totalWithTax || getTransactionTotalWithTax(transaction))}
            {foodDiscount(charges) > 0 && <span className="mt-1 block whitespace-nowrap text-xs font-normal text-muted-foreground">{formatSignedRupees(foodDiscount(charges))} discount</span>}
          </TableCell>
        );
      default:
        return <TableCell className="px-4 py-3 text-muted-foreground">-</TableCell>;
    }
  };

  /** Edit button for money taken at the desk; nothing for online, wallet, pass or credit payments. */
  const editButton = (charges: Transaction[]) => {
    // Bookings of one visit may be paid in different shifts: each is edited from the opened bill.
    const target = can("wallet.refund") && visitParts(charges).length === 1 ? editTarget(charges) : null;
    return target && (
      <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" aria-label={`Edit payment of ${charges[0].userName}`}
        onClick={(event) => { event.stopPropagation(); setOpenBill(null); setEditPayment(target); }}>
        <Pencil className="h-3 w-3" />Edit payment
      </Button>
    );
  };

  /** Owner only. Takes the whole bill out of Transactions and every report. */
  const discardButton = (charges: Transaction[]) => {
    const ids = isOwner ? discardableIds(charges) : [];
    return ids.length > 0 && (
      <Button size="sm" variant="outline" className="h-7 gap-1 border-destructive/40 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
        aria-label={`Discard transaction of ${charges[0].userName}`}
        onClick={(event) => {
          event.stopPropagation(); setOpenBill(null);
          setDiscarding({ ids, kept: charges.filter((charge) => charge.source).reduce((sum, charge) => sum + getTransactionTotalWithTax(charge), 0) });
        }}>
        <Trash2 className="h-3 w-3" />Discard
      </Button>
    );
  };

  const getSettlementBadgeClass = (status: string) => {
    const normalized = String(status || "").toLowerCase();
    if (normalized === "done") {
      return "border-emerald-500/30 bg-emerald-500/20 text-emerald-400";
    }
    if (normalized === "pending") {
      return "border-amber-500/30 bg-amber-500/20 text-amber-400";
    }
    return "border-border text-muted-foreground";
  };

  if (boolTrans) {
    return <SectionSkeleton variant="table" rows={8} label="Loading transactions…" />;
  }

  const reportTabs=<nav className="flex flex-wrap gap-2 border-b pb-2" aria-label="Transaction report views"><Button variant={reportView==='bookings'?'secondary':'ghost'} onClick={()=>setReportView('bookings')}>Booking transactions</Button><Button variant={reportView==='settlement'?'secondary':'ghost'} onClick={()=>setReportView('settlement')}>Settlement</Button><Button variant={reportView==='ledger'?'secondary':'ghost'} onClick={()=>setReportView('ledger')}>Money & wallet ledger</Button><Button variant={reportView==='shifts'?'secondary':'ghost'} onClick={()=>setReportView('shifts')}>Shifts & cash drawer</Button><Button variant={reportView==='family'?'secondary':'ghost'} onClick={()=>setReportView('family')}>Staff family</Button>{isOwner&&<Button variant={reportView==='discarded'?'secondary':'ghost'} onClick={()=>setReportView('discarded')}>Discarded</Button>}{vendorId && <HistoryImport key={vendorId} vendor={vendorId} />}</nav>;
  if(reportView==='settlement')return <div className="space-y-4 overflow-y-auto p-2">{reportTabs}<div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-muted-foreground">Date-wise settlement for {appliedFromDate} to {appliedToDate}. Change the dates on Booking transactions.</p><Button variant="outline" onClick={()=>downloadFilteredData()} disabled={downloading}><Download className="h-4 w-4 mr-2" />{downloading?"Preparing...":"Download report"}</Button></div><SettlementSummaryPanel vendorId={vendorId} from={appliedFromDate} to={appliedToDate}/></div>;
  if(reportView==='family')return <div className="space-y-4 overflow-y-auto p-2">{reportTabs}<p className="text-sm text-muted-foreground">Family of the owner and staff, {appliedFromDate} to {appliedToDate}. Change the dates on Booking transactions.</p>{loadError&&<div role="alert" className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300"><span>{loadError}</span><Button size="sm" variant="outline" onClick={()=>setReloadKey(k=>k+1)}>Retry</Button></div>}{(!loadError||transactions.length>0)&&<StaffFamilyReport rows={transactions}/>}</div>;
  if(reportView==='discarded'&&isOwner)return <div className="space-y-4 overflow-y-auto p-2">{reportTabs}{vendorId&&<DiscardedEntries key={vendorId} vendorId={vendorId} onRestored={()=>setRefreshKey((key)=>key+1)}/>}</div>;
  if(reportView==='shifts')return <div className="space-y-4 overflow-y-auto p-2">{reportTabs}{vendorId&&<ShiftReport key={vendorId} vendorId={vendorId}/>}</div>;
  if(reportView==='ledger')return <div className="space-y-4 overflow-y-auto p-2">{reportTabs}{vendorId&&<CafeAuditPanel key={vendorId} vendorId={vendorId}/>}</div>;
  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col gap-3 overflow-hidden sm:gap-3">
      {reportTabs}
      {loadError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
          <span>
            {loadError}
            {transactions.length > 0 ? " Showing the last loaded figures." : " The figures below are not your real totals."}
          </span>
          <Button size="sm" variant="outline" onClick={() => setReloadKey((k) => k + 1)}>Retry</Button>
        </div>
      )}
      {appliedToDate < today && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-foreground">
          <span>These figures stop at {appliedToDate}. Payments after that, including today&apos;s ({today}), are not counted.</span>
          <Button size="sm" variant="outline" onClick={() => applyRange(appliedFromDate, today)}>Include today</Button>
        </div>
      )}
      {/* <CHANGE> Updated metric cards to use default card styling instead of colorful gradients */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-4">
        <motion.div
          variants={cardVariants}
          initial="hidden"
          animate="visible"
          transition={{ duration: 0.3, delay: 0 }}
        >
          <Card className="gaming-kpi-card">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5 sm:pb-2">
              <CardTitle className="dash-kpi-label">
                Gross Revenue
              </CardTitle>
              <DollarSignIcon className="h-4 w-4 text-emerald-400" />
            </CardHeader>
            <CardContent>
              <div className="dash-kpi-value !text-base sm:!text-2xl">
                ₹{metrics.total.toFixed(2)}
              </div>
              <p className="text-xs text-emerald-400 sm:text-xs">
                App Fee: ₹{metrics.appFeeTotal.toFixed(2)} · Net: ₹{metrics.netTotal.toFixed(2)}
              </p>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div
          variants={cardVariants}
          initial="hidden"
          animate="visible"
          transition={{ duration: 0.3, delay: 0.1 }}
        >
          <Card className="gaming-kpi-card">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5 sm:pb-2">
              <CardTitle className="dash-kpi-label">
                Unique Users
              </CardTitle>
              <UserIcon className="h-4 w-4 text-primary" />
            </CardHeader>
            <CardContent>
              <div className="dash-kpi-value !text-base sm:!text-2xl">
                {metrics.uniqueUsers}
              </div>

            </CardContent>
          </Card>
        </motion.div>

        <motion.div
          variants={cardVariants}
          initial="hidden"
          animate="visible"
          transition={{ duration: 0.3, delay: 0.2 }}
        >
          <Card className="gaming-kpi-card">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5 sm:pb-2">
              <CardTitle className="dash-kpi-label">
                Pending Settlements
              </CardTitle>
              <ClockIcon className="h-4 w-4 text-amber-400" />
            </CardHeader>
            <CardContent>
              <div className="dash-kpi-value !text-base sm:!text-2xl">
                {metrics.pendingSettlements}
              </div>

            </CardContent>
          </Card>
        </motion.div>

        <motion.div
          variants={cardVariants}
          initial="hidden"
          animate="visible"
          transition={{ duration: 0.3, delay: 0.3 }}
        >
          <Card className="gaming-kpi-card">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5 sm:pb-2">
              <CardTitle className="dash-kpi-label">
                Cash Transactions
              </CardTitle>
              <CreditCardIcon className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="dash-kpi-value !text-base sm:!text-2xl">
                {metrics.cashTransactions}
              </div>
              <p className="text-xs text-muted-foreground sm:text-xs">
                {metrics.cashPct.toFixed(1)}
                % of total
              </p>
            </CardContent>
          </Card>
        </motion.div>
      </div>

      {/* <CHANGE> Updated search bar and buttons for better responsiveness */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.4 }}
        className="dashboard-toolbar shrink-0 flex-col items-stretch gap-2 md:flex-row md:items-center"
      >
        <div className="relative min-w-0 flex-1 md:min-w-[220px]">
          <SearchIcon data-search-icon="" aria-hidden="true" className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input data-search-input=""
            placeholder="Search transactions..."
            className="dashboard-module-input h-10 w-full pl-10 text-sm"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:flex md:flex-wrap">
          <Input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="dashboard-module-input col-span-1 h-10 w-full text-xs sm:text-sm md:w-[150px]"
          />
          <Input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="dashboard-module-input col-span-1 h-10 w-full text-xs sm:text-sm md:w-[150px]"
          />
          <motion.button
            whileHover={{ scale: 1.02 }}
            initial="hidden"
            animate="visible"
            variants={boxVariants}
            transition={{ duration: 0.1 }}
            className="dashboard-action-button col-span-2 min-h-10 text-xs sm:col-span-1 sm:text-sm md:col-auto"
            onClick={() => {
              if (!fromDate || !toDate) return;
              if (fromDate > toDate) return;
              applyRange(fromDate, toDate);
            }}
          >
            <span>Apply Range</span>
          </motion.button>
          <motion.button
            whileHover={{ scale: 1.02 }}
            initial="hidden"
            animate="visible"
            variants={boxVariants}
            transition={{ duration: 0.1 }}
            className="dashboard-action-button col-span-1 min-h-10 text-xs sm:text-sm md:col-auto"
            onClick={() => setShowColumnSelector((prev) => !prev)}
          >
            <span>Columns</span>
          </motion.button>
          <motion.button
            whileHover={{ scale: 1.02 }}
            initial="hidden"
            animate="visible"
            variants={boxVariants}
            transition={{ duration: 0.1 }}
            className="dashboard-action-button col-span-1 min-h-10 text-xs sm:text-sm md:col-auto"
            onClick={() => setShowFilter(!showFilter)}
          >
            <FilterIcon className="h-4 w-4 mr-2" />
            <span>Filter</span>
          </motion.button>
          <motion.button
            whileHover={{ scale: 1.02 }}
            initial="hidden"
            animate="visible"
            variants={boxVariants}
            transition={{ duration: 0.2 }}
            className="dashboard-action-button col-span-2 min-h-10 text-xs sm:col-span-1 sm:text-sm md:col-auto"
            onClick={() => void downloadFilteredData()}
            disabled={downloading}
            title="Excel settlement report for the selected dates: summary, settlement, ledger and every transaction"
          >
            <Download className="h-4 w-4 mr-2" />
            <span>{downloading ? "Preparing..." : "Download"}</span>
          </motion.button>
        </div>
      </motion.div>

      {showColumnSelector && (
        <div
          className="fixed inset-0 z-40 md:static md:bg-transparent bg-black/60 backdrop-blur-sm"
          onClick={() => setShowColumnSelector(false)}
        >
          <div
            className="dashboard-module-surface fixed inset-x-2 bottom-2 top-20 shrink-0 overflow-y-auto rounded-lg border p-3 md:static md:max-h-none md:overflow-visible"
            onClick={(e) => e.stopPropagation()}
          >
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-semibold text-foreground">Show/Hide Columns</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                className="rounded border px-2 py-1 text-xs border-border text-foreground hover:bg-muted"
                onClick={() => {
                  setVisibleColumns((prev) => {
                    const next = { ...prev };
                    transactionColumns.forEach((col) => { next[col.key] = true; });
                    return next;
                  });
                }}
              >
                Select All
              </button>
              <button
                type="button"
                className="rounded border px-2 py-1 text-xs border-border text-foreground hover:bg-muted"
                onClick={() => {
                  setVisibleColumns((prev) => {
                    const next = { ...prev };
                    transactionColumns.forEach((col) => { next[col.key] = false; });
                    return next;
                  });
                }}
              >
                Unselect All
              </button>
              <button
                type="button"
                className="rounded border px-2 py-1 text-xs border-border text-foreground hover:bg-muted"
                onClick={() => setShowColumnSelector(false)}
              >
                Close
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-4">
            {transactionColumns.map((col) => (
              <label key={col.key} className="flex items-center gap-2 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={visibleColumns[col.key]}
                  onChange={() => {
                    setVisibleColumns((prev) => ({
                      ...prev,
                      [col.key]: !prev[col.key],
                    }));
                  }}
                />
                {col.label}
              </label>
            ))}
          </div>
          </div>
        </div>
      )}

      <FilterComponent
        filters={filters}
        setFilters={setFilters}
        showFilter={showFilter}
        setShowFilter={setShowFilter}
      />

      <div className="md:hidden space-y-3 overflow-y-auto pr-1">
        {filteredTransactions.length === 0 ? (
          <MobileCompactCard className="p-4 text-sm border-border bg-muted/40 text-muted-foreground">
            No transactions found for selected filters.
          </MobileCompactCard>
        ) : (
          <>
          {bills.slice(0, mobileLimit).map((bill) => { const transaction = bill.summary; return (
            <MobileCompactCard key={`mobile_txn_${bill.key}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-foreground">{transaction.userName || "Unknown"}</p>
                  <p className="text-xs text-muted-foreground">
                    {bookingLabel(bill.charges) ? `Booking ${bookingLabel(bill.charges)} · ` : ""}{transaction.slotDate}
                  </p>
                  <div className="mt-1.5"><PlayTime row={transaction} /></div>
                  {transaction.staffFamily && <p className="text-xs text-foreground">{transaction.staffFamily.staffName} pays ({transaction.staffFamily.relation.toLowerCase()})</p>}
                </div>
                <Badge variant="outline" className={`text-xs ${getSettlementBadgeClass(transaction.settlementStatus)}`}>
                  {transaction.settlementStatus || "-"}
                </Badge>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-md border border-border bg-muted/40 p-2">
                  <p className="text-muted-foreground">Total</p>
                  <p className="font-semibold text-foreground">{formatSignedRupees(transaction.totalWithTax || getTransactionTotalWithTax(transaction))}</p>
                  {foodDiscount(bill.charges) > 0 && <p className="text-muted-foreground">{formatSignedRupees(foodDiscount(bill.charges))} discount</p>}
                </div>
                <div className="rounded-md border border-border bg-muted/40 p-2">
                  <p className="text-muted-foreground">App Fee</p>
                  <p className="font-semibold text-foreground">₹{Number(transaction.appFeeAmount || 0).toFixed(2)}</p>
                </div>
                <div className="rounded-md border border-border bg-muted/40 p-2">
                  <p className="text-muted-foreground">Payment</p>
                  <p className="font-semibold text-foreground">{transaction.modeOfPayment || "-"}</p>
                </div>
                <div className="rounded-md border border-border bg-muted/40 p-2">
                  <p className="text-muted-foreground">For</p>
                  <p className="font-semibold text-foreground">{transaction.label || transaction.bookingType || "-"}</p>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap justify-end gap-2">
                {editButton(bill.charges)}
                <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => showBill(bill)}>Bill &amp; players</Button>
              </div>
            </MobileCompactCard>
          ); })}
          {bills.length > mobileLimit && (
            <Button variant="outline" className="w-full" onClick={() => setMobileLimit((n) => n + MOBILE_PAGE_SIZE)}>
              Show more ({bills.length - mobileLimit} left)
            </Button>
          )}
          </>
        )}
      </div>

      {/* <CHANGE> Updated table styling to match Figma reference with proper dark theme */}
      <motion.div
        variants={tableVariants}
        initial="hidden"
        animate="visible"
        transition={{ duration: 0.3, delay: 0.5 }}
        className="dashboard-module-surface relative hidden min-h-0 min-w-0 flex-1 overflow-hidden rounded-lg border md:flex"
      >
        {/* The table scrolls inside this box only; its own 70vh limit used to push the last row off the screen. */}
        <div className="min-h-0 w-full [&>.dashboard-table-wrap]:h-full [&>.dashboard-table-wrap]:max-h-none">
          <Table className="min-w-[1700px]">
            <TableHeader className="dashboard-module-table-head sticky top-0 backdrop-blur-sm">
              <TableRow className="hover:bg-transparent border-border">
                {transactionColumns
                  .filter((col) => visibleColumns[col.key])
                  .map((col) => (
                    <TableHead key={col.key} className="px-4 py-3 font-semibold text-white">
                      {col.key === "breakup" ? (
                        <span className="group relative inline-flex items-center gap-1">
                          <span>{col.label}</span>
                          <span className="inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border text-xs border-border text-muted-foreground">
                            i
                          </span>
                          <span className="pointer-events-none absolute left-0 top-6 z-50 hidden w-60 rounded-md border px-2 py-1 text-xs font-normal shadow-lg group-hover:block border-border bg-card text-muted-foreground">
                            B = Base, M = Meals, C = Controller, W = Waive-off
                          </span>
                        </span>
                      ) : (
                        col.label
                      )}
                    </TableHead>
                  ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {Array.from(billsByDate, ([slotDate, dayBills]) => {
                const dayTotal = dayBills.reduce((sum, bill) => sum + bill.charges.reduce((part, charge) => part + getTransactionTotalWithTax(charge), 0), 0);
                const visibleCols = transactionColumns.filter((col) => visibleColumns[col.key]);
                const expanded = expandedDates.includes(slotDate);
                return (
                  <React.Fragment key={slotDate}>
                    <TableRow className="border-border bg-muted/40 hover:bg-muted/70">
                      <TableCell colSpan={Math.max(visibleCols.length, 1)} className="whitespace-nowrap px-4 py-2.5">
                        <button type="button" onClick={() => toggleDateExpand(slotDate)} className="inline-flex items-center gap-2 text-left font-medium text-foreground"
                          aria-expanded={expanded} aria-label={`Toggle transactions for ${slotDate}`}>
                          <ChevronRight aria-hidden="true" className={`h-4 w-4 text-muted-foreground transition-transform duration-200 ${expanded ? "rotate-90" : ""}`} />
                          <span>{slotDate}</span>
                          <span className={`font-semibold tabular-nums ${dayTotal < 0 ? "text-red-400" : ""}`}>{formatSignedRupees(dayTotal)}</span>
                          <span className="text-xs font-normal text-muted-foreground">{dayBills.length} {dayBills.length === 1 ? "entry" : "entries"}</span>
                        </button>
                      </TableCell>
                    </TableRow>
                    {expanded && dayBills.map((bill) => (
                      <TableRow key={bill.key} tabIndex={0} aria-label={`Open the bill of ${bill.summary.userName}`}
                        className="cursor-pointer border-border hover:bg-muted/55 focus-visible:bg-muted/55 focus-visible:outline-none"
                        onClick={() => showBill(bill)}
                        onKeyDown={(event) => { if (event.key === "Enter" && event.target === event.currentTarget) showBill(bill); }}>
                        {visibleCols.map((col) => <React.Fragment key={col.key}>{renderTransactionCell(bill, col.key)}</React.Fragment>)}
                      </TableRow>
                    ))}
                  </React.Fragment>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </motion.div>
      <BookingBillDialog vendorId={vendorId} charges={openCharges.length ? openCharges : null} totalOf={getTransactionTotalWithTax}
        actions={(charges) => <>{discardButton(charges)}{editButton(charges)}</>} onClose={() => setOpenBill(null)} />
      <EditPaymentDialog vendorId={vendorId} target={editPayment} onClose={() => setEditPayment(null)}
        onSaved={() => setRefreshKey((key) => key + 1)} />
      <DiscardTransactionDialog vendorId={vendorId} transactionIds={discarding?.ids ?? null} kept={discarding?.kept ?? 0}
        onClose={() => setDiscarding(null)} onDiscarded={() => setRefreshKey((key) => key + 1)} />
    </div>
  );
}
