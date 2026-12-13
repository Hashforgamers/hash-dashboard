"use client";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, Check, ChevronDown, ChevronRight, IndianRupee, Pencil, Plus, RefreshCw, Search, SlidersHorizontal, Wallet, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { confirmDialog } from "@/app/components/confirm-dialog";
import { creditAuthHeaders } from "@/lib/credit-auth";
import { useAccess } from "@/app/context/AccessContext";
import { BOOKING_URL } from "@/src/config/env";
import { useModuleCache } from "@/app/hooks/useModuleCache";
import { KidSessionDues } from "@/app/components/kid-session-dues";
import { amountError, collectErrors, emailError, intError, lengthError, nameError, normalizeIndianMobile, phoneError, pincodeError, sanitizePhoneInput } from "@/lib/validation";

/** Gamer Credit: one list, one search. Tap a gamer to see what they owe, collect a payment in two taps,
 * or change their limit. Every API call and payload is the same as before. */

interface VendorUser {
  id: number;
  name: string;
  email?: string;
  phone?: string;
}

interface MonthlyCreditAccount {
  id: number;
  vendor_id: number;
  user_id: number;
  credit_limit: number;
  outstanding_amount: number;
  amount_due?: number;
  /** Part of the balance owed for kid PC sessions; collected per session (below). */
  kid_session_due?: number;
  over_limit?: boolean;
  billing_cycle_day: number;
  grace_days: number;
  is_active: boolean;
  notes?: string;
  customer_name?: string;
  whatsapp_number?: string;
  phone_number?: string;
  email?: string;
  address_line1?: string;
  address_line2?: string;
  city?: string;
  state?: string;
  pincode?: string;
  id_proof_type?: string;
  id_proof_number?: string;
}

interface MonthlyCreditLedgerEntry {
  id: number;
  entry_type: string;
  amount: number;
  description?: string;
  booked_date?: string | null;
  due_date?: string | null;
  created_at?: string | null;
  transaction_id?: number | null;
  source_channel?: string;
  staff_name?: string;
  mode_of_payment?: string;
  payment_use_case?: string;
  booking_type?: string;
}

type Filter = "all" | "owes" | "attention" | "paused";
type AccountForm = typeof EMPTY_FORM;

const EMPTY_FORM = {
  user_id: "",
  customer_name: "",
  whatsapp_number: "",
  phone_number: "",
  email: "",
  address_line1: "",
  address_line2: "",
  city: "",
  state: "",
  pincode: "",
  id_proof_type: "",
  id_proof_number: "",
  credit_limit: "",
  billing_cycle_day: "1",
  grace_days: "5",
  is_active: true,
  notes: "",
};

const LIMIT_PRESETS = [500, 1000, 2000, 5000];
const PAY_METHODS = ["UPI", "Cash", "Bank Transfer"];

const money = (n: number) => {
  const value = Number(n || 0);
  return `₹${value.toLocaleString("en-IN", { minimumFractionDigits: value % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
};
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("") || "?";
const available = (a: MonthlyCreditAccount) => Math.max(0, Number(a.credit_limit || 0) - Number(a.outstanding_amount || 0));
const usedPct = (a: MonthlyCreditAccount) => (a.credit_limit > 0 ? Math.min(100, (Number(a.outstanding_amount || 0) / a.credit_limit) * 100) : 0);
const needsAttention = (a: MonthlyCreditAccount) => a.is_active && a.credit_limit > 0 && available(a) <= a.credit_limit * 0.1;
const when = (value?: string | null) => {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value).replace("T", " ").slice(0, 16) : d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
};

function Avatar({ name, muted }: { name: string; muted?: boolean }) {
  return <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${muted ? "bg-muted text-muted-foreground" : "bg-primary/15 text-primary ring-1 ring-primary/25"}`}>{initials(name)}</span>;
}

function Pill({ tone, children }: { tone: "amber" | "red" | "muted" | "green"; children: React.ReactNode }) {
  const cls = {
    amber: "bg-amber-500/15 text-amber-300 ring-amber-500/30",
    red: "bg-red-500/15 text-red-300 ring-red-500/30",
    green: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
    muted: "bg-muted text-muted-foreground ring-border",
  }[tone];
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ${cls}`}>{children}</span>;
}

function UsageBar({ account }: { account: MonthlyCreditAccount }) {
  const pct = usedPct(account);
  const color = pct >= 100 ? "bg-red-400" : pct >= 90 ? "bg-amber-400" : "bg-primary";
  return <span className="block h-1 w-full overflow-hidden rounded-full bg-muted"><span className={`block h-full rounded-full ${color}`} style={{ width: `${pct}%` }} /></span>;
}

function Field({ label, hint, error, children }: { label: string; hint?: React.ReactNode; error?: string | null; children: React.ReactNode }) {
  return <label className="block space-y-1.5 text-xs font-medium" data-invalid={error ? "true" : undefined}>{label}{children}
    {error
      ? <span role="alert" className="block text-[11px] font-medium text-red-400">{error}</span>
      : hint && <span className="block text-[11px] font-normal text-muted-foreground">{hint}</span>}</label>;
}

/** A balance correction: + or - up to ₹1,00,000, two decimals, not zero. */
function adjustAmountError(value: string) {
  const raw = value.trim().replace(/^\+/, "");
  if (raw.startsWith("-")) return amountError(raw.slice(1), { label: "Amount", allowZero: false });
  return amountError(raw, { label: "Amount", allowZero: false });
}

function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: readonly T[]; onChange: (v: T) => void; label: string }) {
  return <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border bg-muted/30 p-0.5">
    {options.map((option) => <button key={option} type="button" role="radio" aria-checked={value === option} onClick={() => onChange(option)}
      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${value === option ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>{option}</button>)}
  </div>;
}

export default function GamersCreditControl() {
  const { can, selectedCafeId, activeStaff } = useAccess();
  const [vendorId, setVendorId] = useState<number | null>(null);
  const [vendorUsers, setVendorUsers] = useState<VendorUser[]>([]);
  const [accounts, setAccounts] = useState<MonthlyCreditAccount[]>([]);
  const [isLoadingAccounts, setIsLoadingAccounts] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<string | null>(null);

  // list
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const searchRef = useRef<HTMLInputElement>(null);

  // account sheet
  const [openUserId, setOpenUserId] = useState<number | null>(null);
  const [statementRows, setStatementRows] = useState<MonthlyCreditLedgerEntry[]>([]);
  const [isLoadingStatement, setIsLoadingStatement] = useState(false);
  const statementRequest = useRef(0);
  const [settleAmount, setSettleAmount] = useState("");
  const [settleMode, setSettleMode] = useState("UPI");
  const [isSettling, setIsSettling] = useState(false);
  const [showAdjust, setShowAdjust] = useState(false);
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustReason, setAdjustReason] = useState("");
  const [isAdjusting, setIsAdjusting] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);

  // add / edit dialog
  const [editorOpen, setEditorOpen] = useState(false);
  const [form, setForm] = useState<AccountForm>(EMPTY_FORM);
  const [pickSearch, setPickSearch] = useState("");
  const [isCreatingUser, setIsCreatingUser] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [lockedGamer, setLockedGamer] = useState(false);
  const [isSavingAccount, setIsSavingAccount] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);

  const cacheKey = vendorId ? `gamers_credit:${vendorId}:${activeStaff?.id}` : "gamers_credit:0";
  const fetcher = async () => {
    if (!vendorId) return { users: [], accounts: [] };
    const [usersRes, accountsRes] = await Promise.all([
      fetch(`${BOOKING_URL}/api/vendor/${vendorId}/users`, { headers: creditAuthHeaders() }),
      fetch(`${BOOKING_URL}/api/vendor/${vendorId}/monthly-credit/accounts`, { headers: creditAuthHeaders() }),
    ]);
    if (!accountsRes.ok) throw Error("Unable to load credit accounts. Check your access and retry.");
    const users = usersRes.ok ? await usersRes.json() : [];
    const accounts = accountsRes.ok ? await accountsRes.json() : [];
    return {
      users: Array.isArray(users) ? users : [],
      accounts: Array.isArray(accounts?.accounts) ? accounts.accounts : Array.isArray(accounts) ? accounts : [],
    };
  };

  const { data: cachedCredit, refresh: refreshCredit } = useModuleCache<{ users: VendorUser[]; accounts: MonthlyCreditAccount[] }>(
    cacheKey,
    fetcher,
    // The cache key is per staff member; live updates bump the per-vendor key.
    120000, vendorId ? `gamers_credit:${vendorId}` : undefined, Boolean(vendorId)
  );

  useEffect(() => {
    setVendorId(selectedCafeId ? Number(selectedCafeId) : null);
    setAccounts([]); setStatementRows([]); setOpenUserId(null); setEditorOpen(false);
    statementRequest.current++;
  }, [selectedCafeId, activeStaff?.id]);

  useEffect(() => {
    if (!vendorId) return;
    if (cachedCredit) {
      setVendorUsers(Array.isArray(cachedCredit.users) ? cachedCredit.users : []);
      setAccounts(Array.isArray(cachedCredit.accounts) ? cachedCredit.accounts : []);
      return;
    }
    refreshCredit().then((data) => {
      if (!data) return;
      setVendorUsers(Array.isArray(data.users) ? data.users : []);
      setAccounts(Array.isArray(data.accounts) ? data.accounts : []);
    }).catch(() => setError("Unable to load credit accounts. Check your access and retry."));
  }, [vendorId, cachedCredit, refreshCredit]);

  useEffect(() => { searchRef.current?.focus(); }, []);

  const toast = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(""), 3500);
  };

  const fetchUsersAndAccounts = async (force = false) => {
    if (!vendorId) return;
    setIsLoadingAccounts(true);
    setError(null);
    try {
      const data = await refreshCredit(force);
      if (!data) return;
      setVendorUsers(Array.isArray(data.users) ? data.users : []);
      setAccounts(Array.isArray(data.accounts) ? data.accounts : []);
    } catch (e) {
      console.error(e);
      setAccounts([]);
      setError("Unable to load gamers credit accounts.");
    } finally {
      setIsLoadingAccounts(false);
    }
  };

  const fetchStatement = async (userId: number) => {
    if (!vendorId) return;
    const requestId = ++statementRequest.current;
    setIsLoadingStatement(true);
    try {
      const res = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/monthly-credit/statement/${userId}`, { headers: creditAuthHeaders() });
      const data = await res.json();
      if (!res.ok || !data?.success) throw new Error(data?.message || "Failed to fetch statement");
      if (requestId === statementRequest.current) setStatementRows(Array.isArray(data?.entries) ? data.entries : []);
    } catch (e) {
      console.error(e);
      if (requestId === statementRequest.current) { setStatementRows([]); setSheetError("Unable to load transactions. Please retry."); }
    } finally {
      if (requestId === statementRequest.current) setIsLoadingStatement(false);
    }
  };

  const accountName = (a: MonthlyCreditAccount) => a.customer_name || vendorUsers.find((u) => u.id === a.user_id)?.name || `Gamer #${a.user_id}`;
  const accountContact = (a: MonthlyCreditAccount) => a.phone_number || a.whatsapp_number || vendorUsers.find((u) => u.id === a.user_id)?.phone || a.email || "";
  const openAccount = accounts.find((a) => a.user_id === openUserId) || null;
  const editingAccount = accounts.find((a) => a.user_id === Number(form.user_id)) || null;

  // Kid PC-session dues are collected on their session lines, not in this box.
  const suggestedCollect = (a: MonthlyCreditAccount) => Math.max(0, Math.min(
    Number(a.amount_due || 0) > 0 ? Number(a.amount_due) : Number(a.outstanding_amount || 0),
    Number(a.outstanding_amount || 0) - Number(a.kid_session_due || 0)));

  const openSheet = (a: MonthlyCreditAccount) => {
    setSheetError(null); setStatementRows([]); setShowAdjust(false); setAdjustAmount(""); setAdjustReason("");
    const suggested = suggestedCollect(a);
    setSettleAmount(suggested > 0 ? String(Number(suggested.toFixed(2))) : "");
    setOpenUserId(a.user_id);
    void fetchStatement(a.user_id);
  };

  // --------------------------------------------------------------- collect / adjust

  const settleNow = async (account: MonthlyCreditAccount) => {
    if (!vendorId) return;
    const amount = Number(settleAmount);
    if (!(amount > 0)) { setSheetError("Enter the amount received."); return; }
    if (amount > Number(account.outstanding_amount || 0) + 0.001) { setSheetError(`Amount is more than what ${accountName(account)} owes (${money(account.outstanding_amount)}).`); return; }
    const kidDue = Number(account.kid_session_due || 0);
    if (kidDue > 0 && amount > Number(account.outstanding_amount || 0) - kidDue + 0.001) { setSheetError(`${money(kidDue)} of this balance is for kid PC sessions. Collect those from the session lines above so the PC tab clears too.`); return; }
    if (!await confirmDialog(`Record ${money(amount)} received by ${settleMode} from ${accountName(account)}?`)) return;

    setIsSettling(true);
    setSheetError(null);
    try {
      const token = localStorage.getItem("rbac_access_token_v1") || localStorage.getItem("jwtToken");
      const res = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/monthly-credit/settle`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Client-Source": "dashboard",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          user_id: Number(account.user_id),
          amount,
          mode_of_payment: settleMode,
          confirmed: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) throw new Error(data?.message || "Failed to settle");
      const remaining = Number(data?.remaining_outstanding || 0);
      toast(`${money(amount)} collected from ${accountName(account)}. ${remaining > 0 ? `${money(remaining)} still owed.` : "All clear."}`);
      setSettleAmount(remaining > 0 ? String(Number(remaining.toFixed(2))) : "");
      await fetchUsersAndAccounts(true);
      void fetchStatement(account.user_id);
    } catch (e) {
      console.error(e);
      setSheetError(e instanceof Error ? e.message : "Unable to settle.");
    } finally {
      setIsSettling(false);
    }
  };

  const adjustBalance = async (account: MonthlyCreditAccount) => {
    const change = Number(adjustAmount);
    if (!Number.isFinite(change) || change === 0 || adjustReason.trim().length < 5) { setSheetError("Enter a non-zero amount and a reason of at least 5 letters."); return; }
    if (!await confirmDialog(`Change ${accountName(account)}'s balance from ${money(account.outstanding_amount)} to ${money(account.outstanding_amount + change)}? Reason: ${adjustReason}`)) return;
    setIsAdjusting(true); setSheetError(null);
    try {
      const r = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/monthly-credit/adjust`, {
        method: "POST", headers: creditAuthHeaders(),
        body: JSON.stringify({ user_id: account.user_id, amount: change, reason: adjustReason.trim(), confirmed: true }),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.message || d.error || "Unable to save adjustment");
      setAdjustAmount(""); setAdjustReason(""); setShowAdjust(false);
      await fetchUsersAndAccounts(true);
      await fetchStatement(account.user_id);
      toast("Adjustment recorded.");
    } catch (e) {
      setSheetError(e instanceof Error ? e.message : "Unable to adjust balance");
    } finally {
      setIsAdjusting(false);
    }
  };

  // --------------------------------------------------------------- add / edit

  const formFromAccount = (account: MonthlyCreditAccount): AccountForm => ({
    user_id: String(account.user_id),
    customer_name: account.customer_name || vendorUsers.find((u) => u.id === account.user_id)?.name || "",
    whatsapp_number: account.whatsapp_number || "",
    phone_number: account.phone_number || "",
    email: account.email || "",
    address_line1: account.address_line1 || "",
    address_line2: account.address_line2 || "",
    city: account.city || "",
    state: account.state || "",
    pincode: account.pincode || "",
    id_proof_type: account.id_proof_type || "",
    id_proof_number: account.id_proof_number || "",
    credit_limit: String(account.credit_limit || ""),
    billing_cycle_day: String(account.billing_cycle_day || 1),
    grace_days: String(account.grace_days ?? 5),
    is_active: Boolean(account.is_active),
    notes: account.notes || "",
  });

  const openEditor = (account?: MonthlyCreditAccount, prefill = "") => {
    setEditorError(null); setShowMore(false); setIsCreatingUser(false); setLockedGamer(Boolean(account));
    setPickSearch(account ? "" : prefill);
    setForm(account ? formFromAccount(account) : EMPTY_FORM);
    setEditorOpen(true);
  };

  const pickUser = (u: VendorUser) => {
    const existing = accounts.find((a) => a.user_id === u.id);
    setForm(existing ? formFromAccount(existing) : { ...EMPTY_FORM, user_id: String(u.id), customer_name: u.name, phone_number: u.phone || "", email: u.email || "" });
    setIsCreatingUser(false);
    setEditorError(null);
  };

  const startNewGamer = () => {
    const q = pickSearch.trim();
    const isPhone = /^[+\d\s-]{6,}$/.test(q);
    const isEmail = q.includes("@");
    setForm({ ...EMPTY_FORM, customer_name: isPhone || isEmail ? "" : q, phone_number: isPhone ? q : "", email: isEmail ? q : "" });
    setIsCreatingUser(true);
    setEditorError(null);
  };

  const saveAccount = async () => {
    if (!vendorId) return;
    if (formCheck.hasErrors) { setEditorError(formCheck.firstError); return; }
    const limit = Number(form.credit_limit);
    if (!form.credit_limit || !Number.isFinite(limit) || limit < 0) { setEditorError("Enter a credit limit."); return; }
    if (limit < Number(editingAccount?.outstanding_amount || 0)) { setEditorError(`Limit can't be below what they owe now (${money(editingAccount!.outstanding_amount)}).`); return; }
    const day = Number(form.billing_cycle_day || 1);
    if (day < 1 || day > 28) { setEditorError("Billing day must be between 1 and 28."); setShowMore(true); return; }

    setEditorError(null);
    setIsSavingAccount(true);
    try {
      let targetUserId = Number(form.user_id || 0);

      if (isCreatingUser) {
        if (!form.customer_name.trim()) {
          throw new Error("Player name is required to create a gamer.");
        }
        if (!form.phone_number.trim() && !form.email.trim() && !form.whatsapp_number.trim()) {
          throw new Error("Mobile number or email is required to create a gamer.");
        }

        const createRes = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/users`, {
          method: "POST",
          headers: creditAuthHeaders(),
          body: JSON.stringify({
            name: form.customer_name.trim(),
            phone: normalizeIndianMobile(form.phone_number) || normalizeIndianMobile(form.whatsapp_number) || null,
            email: form.email.trim().toLowerCase() || null,
            whatsapp_number: normalizeIndianMobile(form.whatsapp_number) || null,
            address: [form.address_line1, form.address_line2, form.city, form.state, form.pincode]
              .filter(Boolean)
              .join(", "),
          }),
        });
        const createData = await createRes.json();
        if (!createRes.ok || !createData?.user?.id) {
          throw new Error(createData?.message || "Failed to create gamer");
        }
        targetUserId = Number(createData.user.id);
        setForm((prev) => ({ ...prev, user_id: String(targetUserId) }));
        setIsCreatingUser(false);
        await fetchUsersAndAccounts(true);
      }

      if (!targetUserId) {
        throw new Error("Pick a gamer or add a new one first.");
      }

      const res = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/monthly-credit/accounts`, {
        method: "PUT",
        headers: creditAuthHeaders(),
        body: JSON.stringify({
          user_id: targetUserId,
          customer_name: form.customer_name || null,
          whatsapp_number: normalizeIndianMobile(form.whatsapp_number) || null,
          phone_number: normalizeIndianMobile(form.phone_number) || null,
          email: form.email.trim().toLowerCase() || null,
          ...(can("staff.manage") ? { address_line1: form.address_line1 || null,
          address_line2: form.address_line2 || null,
          city: form.city || null,
          state: form.state || null,
          pincode: form.pincode || null,
          id_proof_type: form.id_proof_type || null,
          id_proof_number: form.id_proof_number || null } : {}),
          confirmed: true,
          credit_limit: Number(form.credit_limit || 0),
          billing_cycle_day: Number(form.billing_cycle_day || 1),
          grace_days: Number(form.grace_days || 0),
          is_active: Boolean(form.is_active),
          notes: form.notes || "",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) throw new Error(data?.message || data?.error || "Failed to save account");
      setEditorOpen(false);
      toast(`Credit account saved for ${form.customer_name || "gamer"}.`);
      fetchUsersAndAccounts(true);
    } catch (e) {
      console.error(e);
      setEditorError(e instanceof Error ? e.message : "Unable to save account.");
    } finally {
      setIsSavingAccount(false);
    }
  };

  // --------------------------------------------------------------- derived

  const totals = useMemo(() => ({
    owed: accounts.reduce((sum, a) => sum + Number(a.outstanding_amount || 0), 0),
    due: accounts.reduce((sum, a) => sum + Number(a.amount_due || 0), 0),
    owing: accounts.filter((a) => Number(a.outstanding_amount || 0) > 0).length,
    attention: accounts.filter(needsAttention).length,
    paused: accounts.filter((a) => !a.is_active).length,
  }), [accounts]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts
      .filter((a) => !q || `${accountName(a)} ${a.phone_number || ""} ${a.whatsapp_number || ""} ${a.email || ""}`.toLowerCase().includes(q))
      .filter((a) => filter === "all" ? true : filter === "owes" ? Number(a.outstanding_amount || 0) > 0 : filter === "attention" ? needsAttention(a) : !a.is_active)
      .sort((x, y) => Number(y.amount_due || 0) - Number(x.amount_due || 0) || Number(y.outstanding_amount || 0) - Number(x.outstanding_amount || 0) || accountName(x).localeCompare(accountName(y)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts, vendorUsers, search, filter]);

  const pickResults = useMemo(() => {
    const q = pickSearch.trim().toLowerCase();
    if (q.length < 2 && !/^\d+$/.test(q)) return [];
    return vendorUsers.filter((u) => `${u.name} ${u.phone || ""} ${u.email || ""}`.toLowerCase().includes(q)).slice(0, 6);
  }, [pickSearch, vendorUsers]);

  if (!can("credit.manage")) return <p role="alert" className="p-4">Credit management permission is required.</p>;

  const filters: { id: Filter; label: string; count?: number }[] = [
    { id: "all", label: "All", count: accounts.length },
    { id: "owes", label: "Owes money", count: totals.owing },
    { id: "attention", label: "Near limit", count: totals.attention },
    { id: "paused", label: "Paused", count: totals.paused },
  ];
  const collectValue = Number(settleAmount || 0);
  const chosenGamer = Boolean(form.user_id) || isCreatingUser;
  const limitChanged = editingAccount && Number(form.credit_limit) !== Number(editingAccount.credit_limit);
  // Shown as soon as a field has something wrong in it; Save stays disabled until all are clear.
  const formCheck = collectErrors({
    customer_name: isCreatingUser || form.customer_name.trim() ? (form.customer_name.trim() ? nameError(form.customer_name, { label: "Player name", max: 80 }) : null) : null,
    phone_number: phoneError(form.phone_number, { required: false }),
    whatsapp_number: phoneError(form.whatsapp_number, { required: false }),
    email: emailError(form.email, { required: false }),
    credit_limit: form.credit_limit === "" ? null : amountError(form.credit_limit, { label: "Credit limit", max: 1000000 }),
    billing_cycle_day: intError(form.billing_cycle_day, { label: "Billing day", min: 1, max: 28, required: false }),
    grace_days: intError(form.grace_days, { label: "Grace days", min: 0, max: 90, required: false }),
    notes: lengthError(form.notes, { label: "Note", max: 255 }),
    id_proof_number: form.id_proof_number.trim() && !/^[A-Za-z0-9 -]{4,30}$/.test(form.id_proof_number.trim()) ? "ID number must be 4-30 letters or digits" : null,
    pincode: pincodeError(form.pincode),
    contact: isCreatingUser && form.customer_name.trim() && !form.phone_number.trim() && !form.email.trim() && !form.whatsapp_number.trim() ? "Add a mobile number or email" : null,
  });
  const fe = formCheck.errors;

  return <div className="flex min-h-0 flex-col gap-4 overflow-y-auto p-1">
    {/* ---------- summary + primary action */}
    <div className="flex flex-wrap items-stretch gap-3">
      <button type="button" onClick={() => setFilter("owes")} className="min-w-[150px] flex-1 rounded-xl border bg-muted/20 px-4 py-3 text-left transition-colors hover:bg-muted/40">
        <span className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Total owed</span>
        <span className="mt-1 block text-2xl font-semibold tabular-nums">{money(totals.owed)}</span>
        <span className="block text-xs text-muted-foreground">{totals.owing} {totals.owing === 1 ? "gamer" : "gamers"}</span>
      </button>
      <button type="button" onClick={() => setFilter("owes")} className="min-w-[150px] flex-1 rounded-xl border bg-muted/20 px-4 py-3 text-left transition-colors hover:bg-muted/40">
        <span className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Due now</span>
        <span className={`mt-1 block text-2xl font-semibold tabular-nums ${totals.due > 0 ? "text-amber-300" : ""}`}>{money(totals.due)}</span>
        <span className="block text-xs text-muted-foreground">Past billing day</span>
      </button>
      <button type="button" onClick={() => setFilter("attention")} className="min-w-[150px] flex-1 rounded-xl border bg-muted/20 px-4 py-3 text-left transition-colors hover:bg-muted/40">
        <span className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Near limit</span>
        <span className={`mt-1 block text-2xl font-semibold tabular-nums ${totals.attention > 0 ? "text-amber-300" : ""}`}>{totals.attention}</span>
        <span className="block text-xs text-muted-foreground">of {accounts.length} accounts</span>
      </button>
      <Button className="h-11 gap-1.5 self-center px-5" onClick={() => openEditor(undefined, search.trim())}><Plus className="h-4 w-4" aria-hidden />Give credit</Button>
    </div>

    {notice && <p role="status" className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/[0.07] px-3 py-2 text-sm text-emerald-300"><Check className="h-4 w-4" aria-hidden />{notice}</p>}
    {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

    {/* ---------- search + filters */}
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input ref={searchRef} aria-label="Search credit accounts" value={search} onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && rows.length === 1) openSheet(rows[0]); if (e.key === "Escape") setSearch(""); }}
            className="h-11 pl-9 text-sm" autoComplete="off" placeholder="Search gamer name or mobile number" />
          {search && <button type="button" aria-label="Clear search" onClick={() => { setSearch(""); searchRef.current?.focus(); }} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>}
        </div>
        <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0" title="Refresh" aria-label="Refresh" disabled={isLoadingAccounts} onClick={() => fetchUsersAndAccounts(true)}>
          <RefreshCw className={`h-4 w-4 ${isLoadingAccounts ? "animate-spin" : ""}`} />
        </Button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {filters.map((f) => <button key={f.id} type="button" onClick={() => setFilter(f.id)} aria-pressed={filter === f.id}
          className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${filter === f.id ? "border-primary/40 bg-primary/15 text-foreground" : "text-muted-foreground hover:bg-muted/40 hover:text-foreground"}`}>
          {f.label}{f.count ? <span className="ml-1.5 tabular-nums opacity-70">{f.count}</span> : null}</button>)}
      </div>
    </div>

    {/* ---------- list */}
    {isLoadingAccounts && !accounts.length
      ? <div className="space-y-2" role="status" aria-label="Loading accounts">{[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-lg bg-muted/40" />)}</div>
      : rows.length > 0
        ? <ul className="divide-y overflow-hidden rounded-xl border">{rows.map((a) => {
          const owed = Number(a.outstanding_amount || 0);
          const due = Number(a.amount_due || 0);
          const left = available(a);
          return <li key={a.id} className="group flex items-center gap-3 px-3 py-3 transition-colors hover:bg-muted/30">
            <button type="button" onClick={() => openSheet(a)} className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-none">
              <Avatar name={accountName(a)} muted={!a.is_active} />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate text-sm font-medium">{accountName(a)}</span>
                  {!a.is_active && <Pill tone="muted">Paused</Pill>}
                  {due > 0 && <Pill tone="amber">Due {money(due)}</Pill>}
                  {Number(a.kid_session_due || 0) > 0 && <Pill tone="amber">Kid PC sessions {money(Number(a.kid_session_due))}</Pill>}
                  {a.is_active && a.credit_limit > 0 && left === 0 && <Pill tone="red">Limit reached</Pill>}
                  {a.is_active && a.credit_limit > 0 && left > 0 && needsAttention(a) && <Pill tone="amber">Low credit</Pill>}
                </span>
                <span className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="truncate">{accountContact(a) || "No contact"}</span>
                  <span className="hidden w-28 shrink-0 sm:block"><UsageBar account={a} /></span>
                  <span className="hidden shrink-0 tabular-nums sm:inline">{money(left)} left of {money(a.credit_limit)}</span>
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className={`block text-sm font-semibold tabular-nums ${owed > 0 ? "" : "text-muted-foreground"}`}>{money(owed)}</span>
                <span className="block text-[10px] text-muted-foreground">{owed > 0 ? "owed" : "nothing owed"}</span>
              </span>
            </button>
            <span className="flex shrink-0 items-center gap-1">
              {owed > 0 && <Button size="sm" variant="outline" className="h-8 gap-1 px-2.5 text-xs" onClick={() => openSheet(a)}><IndianRupee className="h-3.5 w-3.5" aria-hidden />Collect</Button>}
              <Button size="icon" variant="ghost" className="h-8 w-8" title="Edit limit" aria-label={`Edit ${accountName(a)}`} onClick={() => openEditor(a)}><Pencil className="h-3.5 w-3.5" /></Button>
              <ChevronRight className="hidden h-4 w-4 text-muted-foreground/50 sm:block" aria-hidden />
            </span>
          </li>;
        })}</ul>
        : <div className="rounded-xl border border-dashed p-8 text-center">
          <Wallet className="mx-auto h-8 w-8 text-muted-foreground/60" aria-hidden />
          {accounts.length === 0
            ? <><p className="mt-3 text-sm font-medium">No credit accounts yet</p><p className="mt-1 text-xs text-muted-foreground">Let trusted regulars play now and pay later.</p></>
            : <><p className="mt-3 text-sm font-medium">{search.trim() ? <>No credit account for “{search.trim()}”</> : filter === "owes" ? "Nobody owes money" : filter === "attention" ? "Nobody is near their limit" : filter === "paused" ? "No paused accounts" : "Nothing here"}</p>
              {!search.trim() && filter !== "all" && <p className="mt-1 text-xs text-muted-foreground">All good. Nothing to do here.</p>}</>}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {accounts.length > 0 && (filter !== "all" || search.trim()) && <Button size="sm" variant="outline" onClick={() => { setFilter("all"); setSearch(""); }}>Show all accounts</Button>}
            {(accounts.length === 0 || search.trim()) && <Button size="sm" className="gap-1.5" onClick={() => openEditor(undefined, search.trim())}><Plus className="h-4 w-4" aria-hidden />{search.trim() ? `Give credit to “${search.trim()}”` : "Give credit"}</Button>}
          </div>
        </div>}

    <details className="group rounded-lg text-xs text-muted-foreground">
      <summary className="flex cursor-pointer list-none items-center gap-1 hover:text-foreground"><ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden />How credit works</summary>
      <ul className="mt-2 list-disc space-y-1 pl-6">
        <li>Bookings can&apos;t go over a gamer&apos;s available credit, and a limit can&apos;t be set below what they owe.</li>
        <li>“Due now” is the unpaid amount past its billing day plus grace days. Payments clear the oldest charges first.</li>
        <li>Payments, adjustments and limit changes are saved with the staff member&apos;s name. ID and address need admin access.</li>
      </ul>
    </details>

    {/* ---------- account sheet */}
    <Sheet open={openAccount !== null} onOpenChange={(open) => { if (!open && !isSettling && !isAdjusting) setOpenUserId(null); }}>
      <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-md">
        {openAccount && <>
          <SheetHeader className="space-y-0 border-b px-5 py-4 text-left">
            <div className="flex items-center gap-3 pr-6">
              <Avatar name={accountName(openAccount)} muted={!openAccount.is_active} />
              <div className="min-w-0">
                <SheetTitle className="truncate text-base">{accountName(openAccount)}</SheetTitle>
                <SheetDescription className="truncate text-xs">{accountContact(openAccount) || "No contact"} · {openAccount.is_active ? "Active" : "Paused"} · Bills on day {openAccount.billing_cycle_day}</SheetDescription>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-4">
              {[["Owes", openAccount.outstanding_amount, ""], ["Due now", openAccount.amount_due || 0, Number(openAccount.amount_due || 0) > 0 ? "text-amber-300" : ""], ["Left", available(openAccount), ""]].map(([label, value, cls]) =>
                <div key={String(label)} className="rounded-lg bg-muted/30 px-3 py-2"><p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p><p className={`mt-0.5 text-base font-semibold tabular-nums ${cls}`}>{money(Number(value))}</p></div>)}
            </div>
            <div className="flex items-center gap-2 pt-3 text-xs text-muted-foreground">
              <span className="flex-1"><UsageBar account={openAccount} /></span>
              <span className="tabular-nums">Limit {money(openAccount.credit_limit)}</span>
              <Button size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs" onClick={() => openEditor(openAccount)}><Pencil className="h-3.5 w-3.5" aria-hidden />Edit</Button>
            </div>
          </SheetHeader>

          <div className="space-y-5 px-5 py-4">
            {sheetError && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{sheetError}</p>}

            {/* kid PC sessions: collected per session so the floor, kid account and this book clear together */}
            {Number(openAccount.kid_session_due || 0) > 0 && vendorId &&
              <KidSessionDues cafeId={vendorId} path={`/${vendorId}/kid-session-dues?user_id=${openAccount.user_id}`} canCollect={can("wallet.topup")}
                onChanged={() => { void fetchUsersAndAccounts(true); void fetchStatement(openAccount.user_id); }} />}

            {/* collect */}
            {Number(openAccount.outstanding_amount || 0) - Number(openAccount.kid_session_due || 0) > 0.001
              ? <section className="space-y-3 rounded-xl border bg-muted/10 p-4">
                <p className="text-sm font-semibold">Collect payment</p>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-lg text-muted-foreground">₹</span>
                  <Input aria-label="Payment received" type="number" inputMode="decimal" min="0.01" max={openAccount.outstanding_amount} step="0.01"
                    value={settleAmount} onChange={(e) => setSettleAmount(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void settleNow(openAccount); }}
                    className="h-12 pl-8 text-lg font-semibold tabular-nums" />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {Number(openAccount.amount_due || 0) > 0 && Number(openAccount.amount_due) < Number(openAccount.outstanding_amount) &&
                    <button type="button" onClick={() => setSettleAmount(String(Number(Number(openAccount.amount_due).toFixed(2))))} className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted/40 hover:text-foreground">Due {money(openAccount.amount_due || 0)}</button>}
                  <button type="button" onClick={() => setSettleAmount(String(Number(Number(openAccount.outstanding_amount).toFixed(2))))} className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted/40 hover:text-foreground">Full {money(openAccount.outstanding_amount)}</button>
                </div>
                <Segmented label="Payment method" value={settleMode} options={PAY_METHODS} onChange={setSettleMode} />
                <Button className="h-11 w-full" disabled={isSettling || !(collectValue > 0)} onClick={() => settleNow(openAccount)}>
                  {isSettling ? "Recording…" : collectValue > 0 ? `Collect ${money(collectValue)} by ${settleMode}` : "Enter amount"}
                </Button>
              </section>
              : Number(openAccount.kid_session_due || 0) > 0 ? null
              : <p className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/[0.07] px-4 py-3 text-sm text-emerald-300"><Check className="h-4 w-4" aria-hidden />Nothing owed. {money(available(openAccount))} credit available.</p>}

            {/* adjust */}
            <div>
              <button type="button" onClick={() => setShowAdjust(!showAdjust)} className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />Correct the balance<ChevronDown className={`h-3.5 w-3.5 transition-transform ${showAdjust ? "rotate-180" : ""}`} aria-hidden /></button>
              {showAdjust && <div className="mt-3 space-y-3 rounded-lg border bg-muted/20 p-3">
                <div className="grid grid-cols-[110px_1fr] gap-2">
                  <Field label="Amount (₹)" error={adjustAmount ? adjustAmountError(adjustAmount) : null}><Input type="number" step="0.01" placeholder="+50 or -50" aria-invalid={Boolean(adjustAmount && adjustAmountError(adjustAmount)) || undefined} value={adjustAmount} onChange={(e) => setAdjustAmount(e.target.value)} className="h-9" /></Field>
                  <Field label="Reason"><Input maxLength={200} placeholder="e.g. Wrong charge on 28 Nov" value={adjustReason} onChange={(e) => setAdjustReason(e.target.value)} className="h-9" /></Field>
                </div>
                <p className="text-[11px] text-muted-foreground">Plus adds to what they owe, minus reduces it. This is not a payment.</p>
                <Button size="sm" variant="outline" disabled={isAdjusting || !adjustAmount || Boolean(adjustAmountError(adjustAmount)) || adjustReason.trim().length < 5} onClick={() => adjustBalance(openAccount)}>{isAdjusting ? "Saving…" : "Save correction"}</Button>
              </div>}
            </div>

            {/* history */}
            <section>
              <p className="mb-2 text-sm font-semibold">History</p>
              {isLoadingStatement && !statementRows.length
                ? <div className="space-y-2" role="status" aria-label="Loading transactions">{[0, 1, 2].map((i) => <div key={i} className="h-11 animate-pulse rounded-lg bg-muted/40" />)}</div>
                : statementRows.length
                  ? <ul className="divide-y rounded-lg border">{statementRows.map((r) => {
                    const type = r.entry_type.replaceAll("_", " ");
                    const isPayment = /settle|payment|repay/i.test(r.entry_type);
                    return <li key={r.id} className="flex items-start gap-3 px-3 py-2.5 text-xs">
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium capitalize text-foreground">{type}{r.mode_of_payment ? ` · ${r.mode_of_payment}` : ""}</span>
                        <span className="block truncate text-muted-foreground">{r.description || "—"}</span>
                        <span className="block text-[11px] text-muted-foreground/80">{when(r.created_at || r.booked_date)}{r.staff_name || r.source_channel ? ` · ${r.staff_name || r.source_channel}` : ""}</span>
                      </span>
                      <span className={`shrink-0 font-semibold tabular-nums ${isPayment ? "text-emerald-300" : ""}`}>{isPayment ? "−" : ""}{money(Math.abs(r.amount))}</span>
                    </li>;
                  })}</ul>
                  : <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">No transactions yet.</p>}
            </section>
          </div>
        </>}
      </SheetContent>
    </Sheet>

    {/* ---------- add / edit */}
    <Dialog open={editorOpen} onOpenChange={(open) => { if (!isSavingAccount) setEditorOpen(open); }}>
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editingAccount ? "Edit credit" : "Give credit"}</DialogTitle>
          <DialogDescription>{editingAccount ? `${accountName(editingAccount)} owes ${money(editingAccount.outstanding_amount)} now.` : "Pick the gamer and set how much they can play on credit."}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void saveAccount(); }}>
          {/* who */}
          {!chosenGamer
            ? <div className="space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input autoFocus aria-label="Search existing gamers" value={pickSearch} onChange={(e) => setPickSearch(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (pickResults.length === 1) pickUser(pickResults[0]); } }}
                  className="h-11 pl-9" autoComplete="off" placeholder="Search gamer name, mobile or email" />
              </div>
              {pickResults.length > 0 && <ul className="divide-y overflow-hidden rounded-lg border">{pickResults.map((u) => {
                const has = accounts.find((a) => a.user_id === u.id);
                return <li key={u.id}><button type="button" onClick={() => pickUser(u)} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-muted/40">
                  <Avatar name={u.name || "?"} />
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{u.name}</span><span className="block truncate text-xs text-muted-foreground">{u.phone || u.email || "No contact"}</span></span>
                  <span className="text-xs text-muted-foreground">{has ? `Has credit · ${money(has.credit_limit)}` : "Select"}</span>
                </button></li>;
              })}</ul>}
              {pickSearch.trim().length >= 2 && pickResults.length === 0 && <p className="text-xs text-muted-foreground">No gamer found for “{pickSearch.trim()}”.</p>}
              <Button type="button" variant="outline" className="w-full gap-1.5" onClick={startNewGamer}><Plus className="h-4 w-4" aria-hidden />{pickSearch.trim() && pickResults.length === 0 ? `Add “${pickSearch.trim()}” as new gamer` : "New gamer"}</Button>
            </div>
            : isCreatingUser
              ? <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
                <div className="flex items-center justify-between"><p className="text-xs font-semibold">New gamer</p>
                  <button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => { setIsCreatingUser(false); setForm(EMPTY_FORM); }}>Change</button></div>
                <Field label="Player name" error={fe.customer_name}><Input autoFocus required maxLength={80} aria-invalid={Boolean(fe.customer_name) || undefined} value={form.customer_name} onChange={(e) => setForm((p) => ({ ...p, customer_name: e.target.value }))} className="h-10" /></Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Mobile number" error={fe.phone_number || fe.contact}><Input inputMode="tel" maxLength={14} aria-invalid={Boolean(fe.phone_number) || undefined} value={form.phone_number} onChange={(e) => setForm((p) => ({ ...p, phone_number: sanitizePhoneInput(e.target.value) }))} className="h-10" /></Field>
                  <Field label="Email (optional)" error={fe.email}><Input type="email" maxLength={254} aria-invalid={Boolean(fe.email) || undefined} value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} className="h-10" /></Field>
                </div>
              </div>
              : <div className="flex items-center gap-3 rounded-lg border bg-muted/20 px-3 py-2">
                <Avatar name={form.customer_name || "?"} />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{form.customer_name || `Gamer #${form.user_id}`}</span>
                  <span className="block truncate text-xs text-muted-foreground">{form.phone_number || form.email || "No contact"}</span></span>
                {!lockedGamer && <button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => { setForm(EMPTY_FORM); setIsCreatingUser(false); }}>Change</button>}
              </div>}

          {chosenGamer && <>
            {/* how much */}
            <Field label="Credit limit" error={fe.credit_limit} hint={editingAccount && Number(editingAccount.outstanding_amount) > 0 ? `Must be at least ${money(editingAccount.outstanding_amount)} (what they owe).` : undefined}>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-lg text-muted-foreground">₹</span>
                <Input autoFocus={!isCreatingUser} required type="number" inputMode="decimal" min={0} max={1000000} step="0.01" aria-invalid={Boolean(fe.credit_limit) || undefined} value={form.credit_limit}
                  onChange={(e) => setForm((p) => ({ ...p, credit_limit: e.target.value }))} className="h-12 pl-8 text-lg font-semibold tabular-nums" />
              </div>
            </Field>
            <div className="flex flex-wrap gap-1.5">{LIMIT_PRESETS.map((v) => <button key={v} type="button" onClick={() => setForm((p) => ({ ...p, credit_limit: String(v) }))}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${Number(form.credit_limit) === v ? "border-primary/40 bg-primary/15 text-foreground" : "text-muted-foreground hover:bg-muted/40 hover:text-foreground"}`}>{money(v)}</button>)}</div>

            <label className="flex items-center justify-between rounded-lg border px-3 py-2.5 text-sm">
              <span><span className="block font-medium">Allow credit bookings</span><span className="block text-xs text-muted-foreground">{form.is_active ? "Gamer can play on credit." : "Paused. Gamer must pay upfront."}</span></span>
              <input type="checkbox" className="h-5 w-5 accent-[hsl(var(--primary))]" checked={form.is_active} onChange={(e) => setForm((p) => ({ ...p, is_active: e.target.checked }))} />
            </label>

            {/* everything else */}
            <button type="button" onClick={() => setShowMore(!showMore)} className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showMore ? "rotate-180" : ""}`} aria-hidden />Billing day, contact and notes (optional)</button>
            {showMore && <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Billing day" hint="Day of month, 1–28" error={fe.billing_cycle_day}><Input aria-invalid={Boolean(fe.billing_cycle_day) || undefined} type="number" min={1} max={28} value={form.billing_cycle_day} onChange={(e) => setForm((p) => ({ ...p, billing_cycle_day: e.target.value }))} className="h-9" /></Field>
                <Field label="Grace days" hint="Before it counts as due" error={fe.grace_days}><Input aria-invalid={Boolean(fe.grace_days) || undefined} type="number" min={0} max={90} value={form.grace_days} onChange={(e) => setForm((p) => ({ ...p, grace_days: e.target.value }))} className="h-9" /></Field>
              </div>
              {!isCreatingUser && <div className="grid grid-cols-2 gap-3">
                <Field label="Player name" error={fe.customer_name}><Input maxLength={80} aria-invalid={Boolean(fe.customer_name) || undefined} value={form.customer_name} onChange={(e) => setForm((p) => ({ ...p, customer_name: e.target.value }))} className="h-9" /></Field>
                <Field label="Mobile number" error={fe.phone_number}><Input inputMode="tel" maxLength={14} aria-invalid={Boolean(fe.phone_number) || undefined} value={form.phone_number} onChange={(e) => setForm((p) => ({ ...p, phone_number: sanitizePhoneInput(e.target.value) }))} className="h-9" /></Field>
              </div>}
              <div className="grid grid-cols-2 gap-3">
                <Field label="WhatsApp" error={fe.whatsapp_number}><Input inputMode="tel" maxLength={14} aria-invalid={Boolean(fe.whatsapp_number) || undefined} value={form.whatsapp_number} onChange={(e) => setForm((p) => ({ ...p, whatsapp_number: sanitizePhoneInput(e.target.value) }))} className="h-9" /></Field>
                {!isCreatingUser && <Field label="Email" error={fe.email}><Input type="email" maxLength={254} aria-invalid={Boolean(fe.email) || undefined} value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} className="h-9" /></Field>}
              </div>
              <Field label="Note for staff" error={fe.notes}><Input maxLength={255} value={form.notes} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} className="h-9" /></Field>
              {can("staff.manage") && <>
                <p className="pt-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">ID and address (admin)</p>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="ID type"><Input placeholder="Aadhaar, PAN…" value={form.id_proof_type} onChange={(e) => setForm((p) => ({ ...p, id_proof_type: e.target.value }))} className="h-9" /></Field>
                  <Field label="ID number" error={fe.id_proof_number}><Input maxLength={30} aria-invalid={Boolean(fe.id_proof_number) || undefined} value={form.id_proof_number} onChange={(e) => setForm((p) => ({ ...p, id_proof_number: e.target.value }))} className="h-9" /></Field>
                </div>
                <Field label="Address"><Input maxLength={200} value={form.address_line1} onChange={(e) => setForm((p) => ({ ...p, address_line1: e.target.value }))} className="h-9" /></Field>
                <Field label="Address line 2"><Input maxLength={200} value={form.address_line2} onChange={(e) => setForm((p) => ({ ...p, address_line2: e.target.value }))} className="h-9" /></Field>
                <div className="grid grid-cols-3 gap-3">
                  <Field label="City"><Input maxLength={60} value={form.city} onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))} className="h-9" /></Field>
                  <Field label="State"><Input maxLength={60} value={form.state} onChange={(e) => setForm((p) => ({ ...p, state: e.target.value }))} className="h-9" /></Field>
                  <Field label="PIN code" error={fe.pincode}><Input inputMode="numeric" maxLength={6} aria-invalid={Boolean(fe.pincode) || undefined} value={form.pincode} onChange={(e) => setForm((p) => ({ ...p, pincode: e.target.value.replace(/\D/g, "") }))} className="h-9" /></Field>
                </div>
              </>}
            </div>}

            {limitChanged && <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><AlertTriangle className="h-3.5 w-3.5 text-amber-400" aria-hidden />Limit {money(editingAccount!.credit_limit)} → <span className="font-semibold text-foreground">{money(Number(form.credit_limit || 0))}</span></p>}
            {editorError && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{editorError}</p>}
            {!editorError && formCheck.hasErrors && !showMore && <p className="text-xs text-red-400">Fix this first: {formCheck.firstError}</p>}
            <Button type="submit" className="h-11 w-full" disabled={isSavingAccount || !form.credit_limit || formCheck.hasErrors}>
              {isSavingAccount ? "Saving…" : editingAccount ? "Save changes" : isCreatingUser ? `Add gamer and give ${money(Number(form.credit_limit || 0))}` : `Give ${money(Number(form.credit_limit || 0))} credit`}
            </Button>
          </>}
          {!chosenGamer && editorError && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{editorError}</p>}
        </form>
      </DialogContent>
    </Dialog>
  </div>;
}
