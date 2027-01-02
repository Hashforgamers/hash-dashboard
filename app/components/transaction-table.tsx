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
import { ActiveFilters, ColumnsButton, DateRangeButton, FilterButton } from "./transaction-toolbar";
import { Input } from "@/components/ui/input";
import { Banknote, ChevronRight, Clock, Download, IndianRupee, Pencil, Search, Trash2, Users } from 'lucide-react';
import { toast } from "sonner";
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
import { collectTarget, discardableIds, editTarget, type EditTarget } from "@/lib/split-payment";
import { formatRupees } from "@/lib/desk-bill";
import { NO_FILTERS, dayTitle, isPrepaidMovement, matchesFilters, rangeLabel, shortDate, statusOf, transactionTotals, type TransactionFilters } from "@/lib/transaction-view";
import { bookingLabel, chargeLabel, foodDiscount, paidBy, visitKey, visitParts, groupBills, playSpan, type Bill, type PlayedStation } from "@/lib/transaction-bills";
import BookingBillDialog from "./booking-bill-dialog";
import CollectPaymentDialog from "./collect-payment-dialog";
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
  { key: "settlementStatus", label: "Status" },
  { key: "modeOfPayment", label: "Paid by" },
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

// What a cafe reads every day. The rest is one tap away under Columns, and the choice is kept on this device.
const USUAL_COLUMNS: ColumnKey[] = ["bookingId", "userName", "slotTime", "bookingType", "totalWithTax", "modeOfPayment", "settlementStatus", "staffName"];
const COLUMNS_KEY = "transactions:columns:v1";
const columnSet = (shown: ColumnKey[]) => Object.fromEntries(transactionColumns.map(({ key }) => [key, shown.includes(key)])) as Record<ColumnKey, boolean>;
const RIGHT_ALIGNED = new Set<ColumnKey>(["totalWithTax", "amount", "appFeeAmount", "netAmount", "hashOwesCafe"]);

function savedColumns(): Record<ColumnKey, boolean> {
  try {
    const saved = JSON.parse(localStorage.getItem(COLUMNS_KEY) || "null");
    if (Array.isArray(saved)) return columnSet(saved);
  } catch { /* Unreadable choice: show the usual columns. */ }
  return columnSet(USUAL_COLUMNS);
}

const STATUS_TONES = {
  paid: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
  owed: "border-amber-500/40 bg-amber-500/20 text-amber-400",
  other: "border-border text-muted-foreground",
};
function StatusBadge({ status }: { status: string }) {
  const { label, tone } = statusOf(status);
  return <Badge variant="outline" className={`whitespace-nowrap text-xs ${STATUS_TONES[tone]}`}>{label}</Badge>;
}

/** One headline figure. `hint` explains what is counted, on hover. */
function Figure({ label, value, note, hint, icon: Icon, alert = false, onClick, pressed }: {
  label: string; value: string; note: string; hint: string; icon: typeof Clock; alert?: boolean; onClick?: () => void; pressed?: boolean;
}) {
  const body = <>
    <span className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground sm:text-sm">{label}<Icon aria-hidden="true" className={`h-4 w-4 shrink-0 ${alert ? "text-amber-400" : "text-muted-foreground"}`} /></span>
    <span className={`mt-1 dash-kpi-value block truncate tabular-nums !text-lg sm:!text-2xl ${alert ? "!text-amber-400" : "text-foreground"}`}>{value}</span>
    <span className="mt-0.5 block text-xs text-muted-foreground">{note}</span>
  </>;
  const look = "block min-w-0 rounded-lg border border-border bg-card p-3 text-left sm:p-4";
  return onClick
    ? <button type="button" title={hint} aria-pressed={pressed} onClick={onClick} className={`${look} transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 ${pressed ? "ring-1 ring-primary/50" : ""}`}>{body}</button>
    : <div title={hint} className={look}>{body}</div>;
}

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
  const [appliedFromDate, setAppliedFromDate] = useState<string>(getMonthStartISODate());
  const [appliedToDate, setAppliedToDate] = useState<string>(getTodayISODate());
  // Until someone picks dates, the range is "this month to today" and moves on at midnight.
  const [autoRange, setAutoRange] = useState(true);
  const [today, setToday] = useState<string>(getTodayISODate());
  const { can, activeStaff } = useAccess();
  const isOwner = activeStaff?.role === "owner";
  const [editPayment, setEditPayment] = useState<EditTarget | null>(null);
  const [collecting, setCollecting] = useState<{ bookingId: number; customer: string } | null>(null);
  const [discarding, setDiscarding] = useState<{ ids: number[]; kept: number } | null>(null);
  const [filters, setFilters] = useState<TransactionFilters>(NO_FILTERS);
  const [taxProfile, setTaxProfile] = useState<VendorTaxProfile | null>(null);
  const [deepLinkReady, setDeepLinkReady] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState<Record<ColumnKey, boolean>>(() => columnSet(USUAL_COLUMNS));
  useEffect(() => { setVisibleColumns(savedColumns()); }, []);
  const chooseColumns = (next: Record<ColumnKey, boolean>) => {
    setVisibleColumns(next);
    try { localStorage.setItem(COLUMNS_KEY, JSON.stringify(transactionColumns.map(({ key }) => key).filter((key) => next[key]))); } catch { /* Kept for this visit only. */ }
  };

  const filteredTransactions = useMemo(() => {
    // Ensure transactions is always an array before filtering
    if (!Array.isArray(transactions)) return [];
    // "#1431" is how this page writes a booking, so it finds one too.
    const wanted = searchTerm.trim().toLowerCase().replace(/^#/, "");
    return transactions.filter((t) => {
      // Search term check (case-insensitive)
      const searchFields = [
        String(t.bookingId ?? ""),
        t.userName,
        t.modeOfPayment,
        paidBy(t),
        t.bookingType,
        chargeLabel(t),
        t.paymentUseCase || "",
        t.sourceChannel || "",
        t.staffName || "",
        t.staffFamily ? `${t.staffFamily.staffName} ${t.staffFamily.memberName}` : "",
      ].map((field) => String(field).toLowerCase()
      );
      const isSearchMatch = searchFields.some((field) =>
        field.includes(wanted)
      );

      return isSearchMatch && matchesFilters(t, filters);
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

  const totals = useMemo(() => transactionTotals(filteredTransactions, getTransactionTotalWithTax), [filteredTransactions, taxProfile]);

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
      toast.error("The report could not be downloaded. Please try again.");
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
        return <TableCell className="whitespace-nowrap px-4 py-3 text-muted-foreground">{shortDate(transaction.slotDate, today)}</TableCell>;
      case "slotTime":
        return <TableCell className="whitespace-nowrap px-4 py-3"><PlayTime row={transaction} /></TableCell>;
      case "userName":
        return <TableCell className="whitespace-nowrap px-4 py-3 font-medium text-foreground"><GamerName userId={transaction.userId} name={transaction.userName} className="font-medium" />
          {transaction.staffFamily && !visibleColumns.staffFamily && <span className="mt-1 block text-xs font-normal text-muted-foreground">{transaction.staffFamily.staffName} pays ({transaction.staffFamily.relation.toLowerCase()})</span>}</TableCell>;
      case "amount":
        return <TableCell className="px-4 py-3 text-right font-medium tabular-nums text-foreground">{formatRupees(transaction.amount)}</TableCell>;
      case "appFeeAmount":
        return (
          <TableCell className="px-4 py-3 text-right tabular-nums text-muted-foreground">
            {formatRupees(Number(transaction.appFeeAmount || 0))}
          </TableCell>
        );
      case "netAmount":
        return (
          <TableCell className="px-4 py-3 text-right font-medium tabular-nums text-foreground">
            {formatRupees(Number(transaction.netAmount ?? (transaction.amount - (transaction.appFeeAmount || 0))))}
          </TableCell>
        );
      case "collectedBy": {
        const who = settlementFields(transaction).collectedBy;
        return (
          <TableCell className="px-4 py-3">
            <Badge variant="outline" className={who === "hash" ? "border-primary/40 text-primary" : "border-border text-muted-foreground"}>
              {who === "hash" ? "Hash" : "Cafe"}
            </Badge>
          </TableCell>
        );
      }
      case "hashOwesCafe": {
        const owed = transaction.source === "cafe_wallet" ? 0 : settlementFields(transaction).hashOwesCafe;
        return (
          <TableCell className={`px-4 py-3 text-right tabular-nums ${owed < 0 ? "text-red-400" : "text-foreground"}`}>
            {formatRupees(owed)}
          </TableCell>
        );
      }
      case "modeOfPayment":
        return (
          <TableCell className="px-4 py-3">
            <span className="inline-flex items-center gap-1 whitespace-nowrap text-foreground">
              {transaction.modeOfPayment}
              {collectButton(charges) || editButton(charges, true)}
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
        return <TableCell className="px-4 py-3"><StatusBadge status={transaction.settlementStatus} /></TableCell>;
      case "sourceChannel":
        return <TableCell className="px-4 py-3 text-muted-foreground">{transaction.sourceChannel || "-"}</TableCell>;
      case "staffName":
        return <TableCell className="whitespace-nowrap px-4 py-3 text-muted-foreground">{transaction.staffName || "—"}</TableCell>;
      case "shiftStaff":
        return <TableCell className="whitespace-nowrap px-4 py-3 text-muted-foreground">{transaction.shiftStaff ? `${transaction.shiftStaff}'s shift` : "No shift"}</TableCell>;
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
            {formatRupees(transaction.totalWithTax || getTransactionTotalWithTax(transaction))}
            {foodDiscount(charges) > 0 && <span className="mt-1 block whitespace-nowrap text-xs font-normal text-muted-foreground">{formatRupees(foodDiscount(charges))} discount</span>}
          </TableCell>
        );
      default:
        return <TableCell className="px-4 py-3 text-muted-foreground">-</TableCell>;
    }
  };

  /** Edit button for money taken at the desk; nothing for online, wallet, pass or credit payments. */
  const editButton = (charges: Transaction[], iconOnly = false) => {
    // Bookings of one visit may be paid in different shifts: each is edited from the opened bill.
    const target = can("wallet.refund") && visitParts(charges).length === 1 ? editTarget(charges) : null;
    return target && (
      <Button size="sm" variant={iconOnly ? "ghost" : "outline"} className={iconOnly ? "h-8 w-8 p-0 text-muted-foreground hover:text-foreground" : "h-7 gap-1 px-2 text-xs"}
        title="Edit payment" aria-label={`Edit payment of ${charges[0].userName}`}
        onClick={(event) => { event.stopPropagation(); setOpenBill(null); setEditPayment(target); }}>
        <Pencil className="h-3.5 w-3.5" />{!iconOnly && "Edit payment"}
      </Button>
    );
  };

  /** Takes the money for a bill that is still unpaid. Bookings of one visit are collected one by one, from the opened bill. */
  const collectButton = (charges: Transaction[]) => {
    const bookingId = can("booking.manage") && visitParts(charges).length === 1 ? collectTarget(charges) : null;
    return bookingId && (
      <Button size="sm" className="h-7 gap-1 px-2 text-xs" aria-label={`Collect payment from ${charges[0].userName}`}
        onClick={(event) => { event.stopPropagation(); setOpenBill(null); setCollecting({ bookingId, customer: charges[0].userName }); }}>
        <IndianRupee className="h-3 w-3" />Collect payment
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

  const reportTabs=<nav className="flex shrink-0 gap-2 overflow-x-auto border-b pb-2 md:flex-wrap md:overflow-visible [&>*]:shrink-0" aria-label="Transaction report views"><Button variant={reportView==='bookings'?'secondary':'ghost'} onClick={()=>setReportView('bookings')}>Booking transactions</Button><Button variant={reportView==='settlement'?'secondary':'ghost'} onClick={()=>setReportView('settlement')}>Settlement</Button><Button variant={reportView==='ledger'?'secondary':'ghost'} onClick={()=>setReportView('ledger')}>Money & wallet ledger</Button><Button variant={reportView==='shifts'?'secondary':'ghost'} onClick={()=>setReportView('shifts')}>Shifts & cash drawer</Button><Button variant={reportView==='family'?'secondary':'ghost'} onClick={()=>setReportView('family')}>Staff family</Button>{isOwner&&<Button variant={reportView==='discarded'?'secondary':'ghost'} onClick={()=>setReportView('discarded')}>Discarded</Button>}{vendorId && <HistoryImport key={vendorId} vendor={vendorId} />}</nav>;
  if(reportView==='settlement')return <div className="w-full min-w-0 space-y-4 md:h-full md:overflow-y-auto">{reportTabs}<div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-muted-foreground">Date-wise settlement: {rangeLabel(appliedFromDate, appliedToDate, today)}. Change the dates on Booking transactions.</p><Button variant="outline" onClick={()=>downloadFilteredData()} disabled={downloading}><Download className="h-4 w-4 mr-2" />{downloading?"Preparing...":"Download report"}</Button></div><SettlementSummaryPanel vendorId={vendorId} from={appliedFromDate} to={appliedToDate}/></div>;
  if(reportView==='family')return <div className="w-full min-w-0 space-y-4 md:h-full md:overflow-y-auto">{reportTabs}<p className="text-sm text-muted-foreground">Family of the owner and staff: {rangeLabel(appliedFromDate, appliedToDate, today)}. Change the dates on Booking transactions.</p>{loadError&&<div role="alert" className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300"><span>{loadError}</span><Button size="sm" variant="outline" onClick={()=>setReloadKey(k=>k+1)}>Retry</Button></div>}{boolTrans?<SectionSkeleton variant="table" rows={6} label="Loading transactions…" />:(!loadError||transactions.length>0)&&<StaffFamilyReport rows={transactions}/>}</div>;
  if(reportView==='discarded'&&isOwner)return <div className="w-full min-w-0 space-y-4 md:h-full md:overflow-y-auto">{reportTabs}{vendorId&&<DiscardedEntries key={vendorId} vendorId={vendorId} onRestored={()=>setRefreshKey((key)=>key+1)}/>}</div>;
  if(reportView==='shifts')return <div className="w-full min-w-0 space-y-4 md:h-full md:overflow-y-auto">{reportTabs}{vendorId&&<ShiftReport key={vendorId} vendorId={vendorId}/>}</div>;
  if(reportView==='ledger')return <div className="w-full min-w-0 space-y-4 md:h-full md:overflow-y-auto">{reportTabs}{vendorId&&<CafeAuditPanel key={vendorId} vendorId={vendorId}/>}</div>;
  if (boolTrans) return <div className="flex h-full min-h-0 w-full min-w-0 flex-col gap-3">{reportTabs}<SectionSkeleton variant="table" rows={8} label="Loading transactions…" /></div>;
  // Nothing came back from the server: say so instead of showing zeros.
  const unknown = Boolean(loadError) && transactions.length === 0;
  const narrowed = Boolean(searchTerm.trim() || filters.modeOfPayment || filters.bookingType || filters.settlementStatus);
  const emptyNote = (
    <div className="flex flex-col items-center gap-3 px-4 py-12 text-center text-sm text-muted-foreground">
      <p>{unknown ? "Transactions are not loaded." : narrowed && transactions.length ? "No transaction matches this search and filter." : "No transactions in these dates."}</p>
      {narrowed && transactions.length > 0 && <Button size="sm" variant="outline" onClick={() => { setSearchTerm(""); setFilters(NO_FILTERS); }}>Clear search and filters</Button>}
    </div>
  );
  return (
    <div className="flex w-full min-w-0 flex-col gap-3 md:h-full md:min-h-0 md:overflow-hidden">
      {reportTabs}
      {loadError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
          <span>
            {loadError}
            {transactions.length > 0 ? " Showing the last loaded figures." : ""}
          </span>
          <Button size="sm" variant="outline" onClick={() => setReloadKey((k) => k + 1)}>Retry</Button>
        </div>
      )}
      {appliedToDate < today && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-foreground">
          <span>These figures stop at {shortDate(appliedToDate, today)}. Payments after that, including today&apos;s, are not counted.</span>
          <Button size="sm" variant="outline" onClick={() => applyRange(appliedFromDate, today)}>Include today</Button>
        </div>
      )}
      <div className="grid shrink-0 grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <Figure label="Gross revenue" icon={IndianRupee} value={unknown ? "—" : formatRupees(totals.gross)}
          note={unknown ? "Not loaded" : totals.appFee ? `${formatRupees(totals.net)} after ${formatRupees(totals.appFee)} app fee` : "No app fee"}
          hint="Every sale in these dates, money still to be collected included. Wallet top-ups are not counted: they become a sale when the gamer spends them." />
        <Figure label="Still to collect" icon={Clock} alert={totals.owed > 0} value={unknown ? "—" : formatRupees(totals.owed)}
          note={unknown ? "Not loaded" : totals.owedBills ? `${totals.owedBills} ${totals.owedBills === 1 ? "bill" : "bills"}` : "All collected"}
          hint="Bills of these dates that are not paid yet. Tap to list them." pressed={filters.settlementStatus === "owed"}
          onClick={() => setFilters((now) => ({ ...now, settlementStatus: now.settlementStatus === "owed" ? null : "owed" }))} />
        <Figure label="Cash sales" icon={Banknote} value={unknown ? "—" : formatRupees(totals.cash)}
          note={unknown ? "Not loaded" : totals.cashShare === null ? "—" : `${totals.cashShare}% of gross`}
          hint="Sales paid in cash. Wallet top-ups and drawer money are under Shifts & cash drawer." />
        <Figure label="Gamers" icon={Users} value={unknown ? "—" : totals.gamers.toLocaleString("en-IN")}
          note={unknown ? "Not loaded" : `${bills.length.toLocaleString("en-IN")} ${bills.length === 1 ? "bill" : "bills"}`}
          hint="Different gamers with a bill in these dates." />
      </div>

      <div className="flex shrink-0 flex-col gap-2 md:flex-row md:items-center">
        <div className="relative min-w-0 flex-1">
          <Search data-search-icon="" aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input data-search-input="" aria-label="Search transactions" placeholder="Search gamer, booking or staff"
            className="dashboard-module-input h-10 w-full pl-10 text-sm" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
        </div>
        <div className="grid grid-cols-3 gap-2 md:flex">
          <DateRangeButton from={appliedFromDate} to={appliedToDate} today={today} onApply={applyRange} />
          <FilterButton rows={transactions} filters={filters} onChange={setFilters} />
          <ColumnsButton columns={transactionColumns} visible={visibleColumns} onChange={chooseColumns} onReset={() => chooseColumns(columnSet(USUAL_COLUMNS))} />
          <Button variant="outline" className="h-10 min-w-0 justify-center gap-2 px-3 text-sm" onClick={() => void downloadFilteredData()} disabled={downloading}
            title="Excel settlement report for these dates: summary, settlement, ledger and every transaction. Search and filters do not change it.">
            <Download className="h-4 w-4 shrink-0" /><span className="truncate">{downloading ? "Preparing…" : "Download"}</span>
          </Button>
        </div>
      </div>
      <ActiveFilters rows={transactions} filters={filters} onChange={setFilters} />

      <div className="space-y-2 md:hidden">
        {!bills.length ? emptyNote : (
          <>
          {bills.slice(0, mobileLimit).map((bill) => { const transaction = bill.summary; return (
            <MobileCompactCard key={`mobile_txn_${bill.key}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">{transaction.userName || "Unknown"}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{transaction.label || transaction.bookingType || "—"} · {transaction.modeOfPayment || "—"}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-semibold tabular-nums text-foreground">{formatRupees(transaction.totalWithTax || getTransactionTotalWithTax(transaction))}</p>
                  {foodDiscount(bill.charges) > 0 && <p className="text-xs text-muted-foreground">{formatRupees(foodDiscount(bill.charges))} discount</p>}
                  <div className="mt-1"><StatusBadge status={transaction.settlementStatus} /></div>
                </div>
              </div>
              <div className="mt-2"><PlayTime row={transaction} /></div>
              {transaction.staffFamily && <p className="mt-1 text-xs text-foreground">{transaction.staffFamily.staffName} pays ({transaction.staffFamily.relation.toLowerCase()})</p>}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  {[bookingLabel(bill.charges), shortDate(transaction.slotDate, today), Number(transaction.appFeeAmount) ? `App fee ${formatRupees(Number(transaction.appFeeAmount))}` : ""].filter(Boolean).join(" · ")}
                </p>
                <div className="flex gap-2">
                  {collectButton(bill.charges)}{editButton(bill.charges)}
                  <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => showBill(bill)}>Bill &amp; players</Button>
                </div>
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

      <div className="dashboard-module-surface relative hidden min-h-0 min-w-0 flex-1 overflow-hidden rounded-lg border md:flex">
        {/* The table scrolls inside this box only; its own 70vh limit used to push the last row off the screen. */}
        <div className="min-h-0 w-full [&>.dashboard-table-wrap]:h-full [&>.dashboard-table-wrap]:max-h-none">
          <Table className="min-w-full">
            <TableHeader className="dashboard-module-table-head sticky top-0 backdrop-blur-sm">
              <TableRow className="hover:bg-transparent border-border">
                {transactionColumns
                  .filter((col) => visibleColumns[col.key])
                  .map((col) => (
                    <TableHead key={col.key} className={`whitespace-nowrap px-4 py-3 font-semibold ${RIGHT_ALIGNED.has(col.key) ? "text-right" : ""}`}>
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
              {!bills.length && <TableRow className="hover:bg-transparent"><TableCell colSpan={transactionColumns.length} className="p-0">{emptyNote}</TableCell></TableRow>}
              {Array.from(billsByDate, ([slotDate, dayBills]) => {
                const dayTotal = dayBills.reduce((sum, bill) => sum + bill.charges.reduce((part, charge) => part + getTransactionTotalWithTax(charge), 0), 0);
                const topUps = dayBills.reduce((sum, bill) => sum + bill.charges.reduce((part, charge) => part + (isPrepaidMovement(charge) ? getTransactionTotalWithTax(charge) : 0), 0), 0);
                const visibleCols = transactionColumns.filter((col) => visibleColumns[col.key]);
                const expanded = expandedDates.includes(slotDate);
                return (
                  <React.Fragment key={slotDate}>
                    <TableRow className="border-border bg-muted/40 hover:bg-muted/70">
                      <TableCell colSpan={Math.max(visibleCols.length, 1)} className="whitespace-nowrap px-4 py-2.5">
                        <button type="button" onClick={() => toggleDateExpand(slotDate)} className="inline-flex items-center gap-2 text-left font-medium text-foreground"
                          aria-expanded={expanded} aria-label={`${expanded ? "Hide" : "Show"} transactions of ${dayTitle(slotDate, today)}`}>
                          <ChevronRight aria-hidden="true" className={`h-4 w-4 text-muted-foreground transition-transform duration-200 ${expanded ? "rotate-90" : ""}`} />
                          <span>{dayTitle(slotDate, today)}</span>
                          <span className={`font-semibold tabular-nums ${dayTotal < 0 ? "text-red-400" : ""}`}>{formatRupees(dayTotal)}</span>
                          <span className="text-xs font-normal text-muted-foreground">{dayBills.length} {dayBills.length === 1 ? "entry" : "entries"}{topUps ? ` · includes ${formatRupees(topUps)} wallet top-ups` : ""}</span>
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
      </div>
      <BookingBillDialog vendorId={vendorId} charges={openCharges.length ? openCharges : null} totalOf={getTransactionTotalWithTax}
        actions={(charges) => <>{discardButton(charges)}{editButton(charges)}{collectButton(charges)}</>} onClose={() => setOpenBill(null)} />
      <EditPaymentDialog vendorId={vendorId} target={editPayment} onClose={() => setEditPayment(null)}
        onSaved={() => setRefreshKey((key) => key + 1)} />
      <CollectPaymentDialog target={collecting} onClose={() => setCollecting(null)} onCollected={() => setRefreshKey((key) => key + 1)} />
      <DiscardTransactionDialog vendorId={vendorId} transactionIds={discarding?.ids ?? null} kept={discarding?.kept ?? 0}
        onClose={() => setDiscarding(null)} onDiscarded={() => setRefreshKey((key) => key + 1)} />
    </div>
  );
}
