"use client";
import {useCallback, useEffect, useState} from "react";
import Link from "next/link";
import {toast} from "sonner";
import {AlertTriangle, CheckCircle2, CreditCard, FileText, Loader2, Minus, Monitor, Plus, Repeat, ShieldCheck} from "lucide-react";
import {apiCall, subscriptionApi} from "@/lib/api";
import {useSubscription} from "@/hooks/useSubscription";
import {createRazorpayOptions, createSubscriptionOptions, openRazorpay} from "@/lib/razorpay";
import {DASHBOARD_URL} from "@/src/config/env";
import {Button} from "@/components/ui/button";
import {Badge} from "@/components/ui/badge";
import {confirmDialog} from "@/app/components/confirm-dialog";

type Cycle = "monthly" | "quarterly" | "yearly";
type Tone = "success" | "warning" | "danger" | "neutral" | "info";
type Plan = {code: string; name: string; pc_limit: number; price: number; cyclePrices?: Record<string, number>; features: {plan_features?: string[]; entitlements?: string[]; extra_pc_monthly?: number; quarterly_price_inr?: number; yearly_price_inr?: number}};
type Terms = {package_name: string; package_code: string; pc_limit: number; extra_pcs: number; billing_cycle: Cycle; entitlements: string[]; recurring_paise?: number};
type Autopay = {status: string; live: boolean; kind?: string; billing_cycle: Cycle; amount_paise: number; upfront_paise?: number; package_name?: string; pc_limit?: number; payment_method?: string | null; next_charge_at?: string | null; paid_through?: string | null; message?: string | null; short_url?: string | null; cancelled_at?: string | null};
type Purchase = {id: string; state: string; action?: string; terms: Terms; amount_paise: number; period_start: string; period_end: string; description: string; tax_note: string; key_id?: string; order_id?: string; razorpay_subscription_id?: string; prefill?: {name?: string; email?: string; contact?: string}; autopay?: Autopay | null; invoice_number?: string; activation_error?: string; created_at?: string; paid_at?: string};
type Current = {status?: string; pc_limit?: number; period_end?: string; paid_through?: string; active_links?: number; commercial_terms?: Terms; package?: {code?: string; name?: string}; autopay?: Autopay | null};
type Tab = "plans" | "licences" | "billing";

const money = (paise: number) => new Intl.NumberFormat("en-IN", {style: "currency", currency: "INR", maximumFractionDigits: paise % 100 ? 2 : 0}).format(paise / 100);
const date = (value?: string | null) => (value ? new Date(value).toLocaleDateString("en-IN", {day: "numeric", month: "short", year: "numeric"}) : "—");
const CYCLES: Record<Cycle, {label: string; months: number; per: string}> = {monthly: {label: "Monthly", months: 1, per: "month"}, quarterly: {label: "Quarterly", months: 3, per: "quarter"}, yearly: {label: "Yearly", months: 12, per: "year"}};
const FEATURE_LABELS: Record<string, string> = {kiosk: "PC kiosk", pricing: "Console pricing", cafe_wallet: "Cafe wallet", passes: "Passes", food: "Food & extras", analytics: "Reports", tournaments: "Tournaments", staff: "Team access"};
const METHOD_LABELS: Record<string, string> = {upi: "UPI AutoPay", card: "Card", emandate: "Bank eMandate", nach: "NACH"};
const featureList = (items?: string[]) => (items || []).map((item) => FEATURE_LABELS[item] || item);
const PENDING_STATES = ["ordered", "mandate_pending"];

/** What the cafe pays now and what is debited automatically afterwards. */
export function autopaySummary(row: Purchase) {
  const recurring = Number(row.terms.recurring_paise ?? row.amount_paise);
  const cycle = CYCLES[row.terms.billing_cycle] || CYCLES.monthly;
  const action = row.action || "new";
  const dueToday = action === "renew" ? 0 : row.amount_paise;
  const firstDebit = action === "renew" ? row.period_start : row.period_end;
  return {recurring, per: cycle.per, dueToday, firstDebit, autopayAvailable: recurring >= 100};
}

function stateLabel(row: Purchase): {label: string; tone: Tone} {
  if (row.state === "paid") return {label: "Paid", tone: "success"};
  if (row.state === "paid_unapplied") return {label: "Needs review", tone: "danger"};
  if (row.state === "ordered") return {label: "Awaiting payment", tone: "warning"};
  if (row.state === "mandate_pending") return {label: "Autopay not authorised", tone: "warning"};
  if (row.state === "mandate") return {label: "Autopay set up", tone: "info"};
  return {label: row.state, tone: "neutral"};
}

function actionLabel(row: Purchase) {
  if (row.action === "autopay_renewal") return "Automatic renewal";
  if (row.action === "renew") return "Renewal";
  if (row.action === "upgrade") return "Upgrade (prorated)";
  return "New plan";
}

export function SubscriptionManager({embedded = false}: {embedded?: boolean}) {
  const {vendorId, refreshStatus} = useSubscription();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [current, setCurrent] = useState<Current | null>(null);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [preview, setPreview] = useState<Purchase | null>(null);
  const [addPcs, setAddPcs] = useState(1);
  const [tab, setTab] = useState<Tab>("plans");
  const [cycle, setCycle] = useState<Cycle>("monthly");
  const [extra, setExtra] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const base = `/api/vendors/${vendorId}/subscription`;

  const load = useCallback(async () => {
    if (!vendorId) return;
    try {
      const [catalog, subscription, history] = await Promise.all([
        subscriptionApi.getPackages(),
        subscriptionApi.getSubscription(vendorId),
        apiCall<{purchases: Purchase[]}>(`/api/vendors/${vendorId}/subscription/purchases`),
      ]);
      setPlans((catalog.packages || []).map((plan: Plan) => ({
        ...plan,
        cyclePrices: {
          monthly: plan.price,
          quarterly: plan.price === 0 ? 0 : catalog.dev_mode ? plan.price : Number(plan.features.quarterly_price_inr ?? plan.price * 3),
          yearly: plan.price === 0 ? 0 : catalog.dev_mode ? plan.price : Number(plan.features.yearly_price_inr ?? plan.price * 12),
        },
      })));
      setCurrent(subscription.status === "none" ? (subscription.autopay ? {autopay: subscription.autopay} : null) : subscription);
      setPurchases(history.purchases || []);
      const terms = subscription.commercial_terms;
      if (terms) {
        setCycle(terms.billing_cycle);
        setExtra((prev) => ({...prev, [terms.package_code]: prev[terms.package_code] ?? terms.extra_pcs}));
      }
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load subscription");
    } finally {
      setLoading(false);
    }
  }, [vendorId]);
  useEffect(() => { void load(); }, [load]);

  const settled = useCallback(async (result: Purchase) => {
    if (result.state === "paid" || result.state === "mandate") {
      setPreview(null);
      await load();
      await refreshStatus();
      toast.success(result.state === "mandate" ? "Autopay is on. Your plan renews automatically." : "Payment confirmed. Subscription updated.");
    } else if (result.state === "paid_unapplied") {
      await load();
      setError("Payment received but the subscription changed before activation. Contact Hash with the payment receipt; do not pay again.");
    } else {
      setPurchases((rows) => rows.map((row) => (row.id === result.id ? {...row, ...result} : row)));
    }
    return result;
  }, [load, refreshStatus]);

  const reconcile = useCallback(async (id: string) => {
    const result = await apiCall<Purchase>(`/api/vendors/${vendorId}/subscription/purchases/${id}/reconcile`, {method: "POST"});
    return settled(result);
  }, [vendorId, settled]);

  // Webhooks can lag a few seconds behind Razorpay's checkout callback.
  const confirmAfterCheckout = useCallback(async (id: string) => {
    for (let attempt = 0; attempt < 8; attempt++) {
      try {
        const result = await reconcile(id);
        if (!PENDING_STATES.includes(result.state)) return;
      } catch { /* retry below */ }
      await new Promise((resolve) => setTimeout(resolve, 2500));
    }
    setError("Payment confirmation is taking longer than usual. It will update here automatically; do not pay again.");
  }, [reconcile]);

  useEffect(() => {
    const pending = purchases.filter((row) => PENDING_STATES.includes(row.state));
    if (!pending.length) return;
    let cancelled = false, running = false;
    const timer = setInterval(async () => {
      if (running || cancelled) return;
      running = true;
      try { for (const row of pending) { if (cancelled) break; await reconcile(row.id); } } catch { /* manual retry remains visible */ } finally { running = false; }
    }, 15000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [purchases, reconcile]);

  async function review(plan: {code: string}, options: {cycle?: Cycle; extraPcs?: number; addPcs?: boolean} = {}) {
    setBusy(true); setError("");
    try {
      setPreview(await apiCall<Purchase>(`${base}/preview`, {
        method: "POST",
        body: JSON.stringify({
          package_code: plan.code,
          billing_cycle: options.cycle || cycle,
          extra_pcs: options.extraPcs ?? (options.addPcs ? addPcs : extra[plan.code] || 0),
          ...(options.addPcs ? {action: "add_pcs"} : {}),
        }),
      }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to prepare this plan");
    } finally {
      setBusy(false);
    }
  }

  async function startAutopay(row: Purchase) {
    setBusy(true); setError("");
    try {
      const checkout = await apiCall<Purchase>(`${base}/purchases/${row.id}/autopay`, {method: "POST"});
      if (!PENDING_STATES.includes(checkout.state)) { await settled(checkout); return; }
      await load();
      const summary = autopaySummary(checkout);
      await openRazorpay(createSubscriptionOptions(
        checkout.razorpay_subscription_id!,
        `${checkout.terms.package_name} · ${money(summary.recurring)} / ${summary.per} autopay`,
        checkout.key_id!,
        checkout.prefill,
        () => { void confirmAfterCheckout(checkout.id); },
        () => setBusy(false),
      ));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to start autopay");
    } finally {
      setBusy(false);
    }
  }

  async function payOnce(row: Purchase) {
    setBusy(true); setError("");
    try {
      const order = await apiCall<Purchase>(`${base}/purchases/${row.id}/pay`, {method: "POST"});
      if (order.state === "paid_unapplied") { await load(); throw new Error("Payment received. Contact Hash to resolve activation; do not pay again."); }
      if (order.state === "paid") { await settled(order); return; }
      await load();
      await openRazorpay(createRazorpayOptions(order.order_id!, order.amount_paise / 100, order.terms.package_name, order.key_id!,
        () => { void confirmAfterCheckout(order.id); }, () => setBusy(false)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to start payment");
    } finally {
      setBusy(false);
    }
  }

  async function resume(row: Purchase) {
    return row.state === "mandate_pending" ? startAutopay(row) : payOnce(row);
  }

  async function checkStatus(row: Purchase) {
    setBusy(true); setError("");
    try {
      const result = await reconcile(row.id);
      if (PENDING_STATES.includes(result.state)) toast.info("No completed payment yet. You can resume or cancel this checkout.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to check payment");
    } finally {
      setBusy(false);
    }
  }

  async function cancelPurchase(row: Purchase) {
    if (!(await confirmDialog("Cancel this unfinished checkout? If you already paid, we will detect it and activate your plan instead."))) return;
    setBusy(true); setError("");
    try {
      const result = await apiCall<Purchase>(`${base}/purchases/${row.id}/cancel`, {method: "POST"});
      if (result.state === "abandoned") toast.success("Checkout cancelled. You can choose a plan again.");
      else await settled(result);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to cancel checkout");
    } finally {
      setBusy(false);
    }
  }

  async function cancelAutopay() {
    const paidThrough = date(current?.paid_through || current?.period_end);
    if (!(await confirmDialog(`Turn off autopay? No further automatic debits will be made. Your plan stays active until ${paidThrough}.`))) return;
    setBusy(true); setError("");
    try {
      await apiCall(`${base}/autopay/cancel`, {method: "POST"});
      toast.success("Autopay turned off.");
      await load();
      await refreshStatus();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to turn off autopay");
    } finally {
      setBusy(false);
    }
  }

  async function invoice(row: Purchase) {
    const popup = window.open("", "_blank");
    try {
      const token = localStorage.getItem("rbac_access_token_v1") || localStorage.getItem("jwtToken");
      const response = await fetch(`${DASHBOARD_URL}${base}/purchases/${row.id}/invoice`, {headers: {Authorization: `Bearer ${token}`}, cache: "no-store"});
      if (!response.ok) throw new Error("Unable to open invoice");
      const blob = new Blob([await response.text()], {type: "text/html"});
      const url = URL.createObjectURL(blob);
      if (popup) { popup.opener = null; popup.location.href = url; } else { const a = document.createElement("a"); a.href = url; a.download = `${row.invoice_number || "invoice-preview"}.html`; a.click(); }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      popup?.close();
      setError("Unable to open invoice. Please retry.");
    }
  }

  if (!vendorId) return <p className="p-6 text-sm">Select a cafe to manage its subscription. <a className="underline" href="/select-cafe">Select cafe</a></p>;
  if (loading) return <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading subscription…</div>;

  const terms = current?.commercial_terms;
  const autopay = current?.autopay || null;
  const autopayOn = Boolean(autopay?.live);
  const hasPlan = Boolean(terms);
  const currentCode = terms?.package_code || current?.package?.code;
  const currentPlan = plans.find((plan) => plan.code === currentCode);
  const pending = purchases.find((row) => PENDING_STATES.includes(row.state));
  const unapplied = purchases.find((row) => row.state === "paid_unapplied");
  const paidThrough = current?.paid_through || current?.period_end;
  const recurring = Number(terms?.recurring_paise || 0);
  const termsCycle = CYCLES[terms?.billing_cycle || "monthly"] || CYCLES.monthly;
  const linked = current?.active_links || 0;
  const limit = current?.pc_limit || 0;
  const usage = limit ? Math.min(100, Math.round((linked / limit) * 100)) : 0;
  const extraPcPrice = Number(currentPlan?.features.extra_pc_monthly || 0);
  const locked = busy || Boolean(pending);

  let status: {label: string; tone: Tone} = {label: "No plan", tone: "neutral"};
  if (hasPlan) status = autopay?.status === "pending" ? {label: "Payment retrying", tone: "warning"} : autopayOn ? {label: "Autopay on", tone: "success"} : {label: "Autopay off", tone: "info"};
  if (!hasPlan && autopay?.status === "halted") status = {label: "Autopay stopped", tone: "danger"};

  return (
    <div className={`w-full min-w-0 space-y-5 text-sm ${embedded ? "" : "p-4 md:p-6"}`}>
      {!embedded && (
        <header>
          <Link href="/account?section=subscription-details" className="text-xs text-muted-foreground hover:underline">← Account settings</Link>
          <h1 className="mt-1 !text-xl font-semibold">Subscription</h1>
          <p className="text-muted-foreground">Your plan, automatic renewals and invoices.</p>
        </header>
      )}

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-400/40 bg-red-500/10 p-3 text-red-100">
          <span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 shrink-0" />{error}</span>
          <Button size="sm" variant="outline" onClick={() => void load()}>Reload</Button>
        </div>
      )}

      <section aria-label="Current plan" className="rounded-xl border border-border bg-card/60 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Current plan</p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <h2 className="!text-lg font-semibold">{hasPlan ? terms?.package_name || current?.package?.name : "No active plan"}</h2>
              <Badge variant={status.tone}>{status.label}</Badge>
            </div>
            <p className="mt-1 text-muted-foreground">
              {!hasPlan ? "Choose a plan below to unlock the dashboard."
                : autopayOn ? <>Renews automatically on <strong className="text-foreground">{date(autopay?.next_charge_at || paidThrough)}</strong> for <strong className="text-foreground">{money(autopay?.amount_paise || recurring)}</strong> / {(CYCLES[autopay?.billing_cycle || "monthly"] || termsCycle).per}.</>
                : <>Paid until <strong className="text-foreground">{date(paidThrough)}</strong>.{recurring >= 100 ? " Turn on autopay so it renews without interruption." : ""}</>}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {hasPlan && !autopayOn && recurring >= 100 && currentCode && (
              <Button disabled={locked} onClick={() => void review({code: currentCode}, {cycle: terms!.billing_cycle, extraPcs: terms!.extra_pcs || 0})}>
                <Repeat className="mr-2 h-4 w-4" />Turn on autopay
              </Button>
            )}
            {autopayOn && <Button variant="outline" disabled={busy} onClick={() => void cancelAutopay()}>Turn off autopay</Button>}
            {hasPlan && <Button variant="ghost" onClick={() => { setTab("plans"); setPreview(null); }}>Change plan</Button>}
          </div>
        </div>

        {hasPlan && (
          <dl className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-border/70 p-3">
              <dt className="text-xs text-muted-foreground">PC licences</dt>
              <dd className="mt-1 font-medium">{linked} of {limit} in use</dd>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${usage >= 100 ? "bg-amber-400" : "bg-primary"}`} style={{width: `${usage}%`}} /></div>
            </div>
            <div className="rounded-lg border border-border/70 p-3">
              <dt className="text-xs text-muted-foreground">Billing</dt>
              <dd className="mt-1 font-medium">{recurring ? `${money(recurring)} / ${termsCycle.per}` : "Free"}</dd>
              <p className="mt-1 text-xs text-muted-foreground">{termsCycle.label}</p>
            </div>
            <div className="rounded-lg border border-border/70 p-3">
              <dt className="text-xs text-muted-foreground">Paid until</dt>
              <dd className="mt-1 font-medium">{date(paidThrough)}</dd>
              {autopayOn && <p className="mt-1 text-xs text-muted-foreground">Next debit {date(autopay?.next_charge_at || paidThrough)}</p>}
            </div>
            <div className="rounded-lg border border-border/70 p-3">
              <dt className="text-xs text-muted-foreground">Payment method</dt>
              <dd className="mt-1 flex items-center gap-1.5 font-medium"><CreditCard className="h-4 w-4 text-muted-foreground" />{autopayOn ? METHOD_LABELS[autopay?.payment_method || ""] || "Autopay mandate" : "Pay manually"}</dd>
            </div>
          </dl>
        )}
        {hasPlan && featureList(terms?.entitlements).length > 0 && (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {featureList(terms?.entitlements).map((label) => <span key={label} className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">{label}</span>)}
          </div>
        )}
      </section>

      {autopay?.status === "pending" && (
        <div role="status" className="flex gap-3 rounded-lg border border-amber-400/40 bg-amber-500/10 p-4 text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div><p className="font-medium">Your last automatic payment failed</p><p className="text-amber-100/80">Razorpay will retry it over the next few days. Make sure the UPI account, card or bank account behind your mandate has funds. Your dashboard stays unlocked meanwhile.</p></div>
        </div>
      )}
      {autopay?.status === "halted" && (
        <div role="alert" className="flex gap-3 rounded-lg border border-red-400/40 bg-red-500/10 p-4 text-red-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div><p className="font-medium">Autopay stopped after repeated failed payments</p><p className="text-red-100/80">Choose your plan again below and set up autopay with a different payment method.</p></div>
        </div>
      )}
      {unapplied && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-400/40 bg-red-500/10 p-4 text-red-100">
          <div><p className="font-medium">Payment received, activation needs Hash support</p><p className="text-red-100/80">Do not pay again. Share reference {unapplied.invoice_number || unapplied.id} with Hash.</p></div>
          <Button size="sm" variant="outline" onClick={() => void invoice(unapplied)}>View receipt</Button>
        </div>
      )}
      {pending && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-400/40 bg-amber-500/10 p-4">
          <div>
            <p className="font-medium text-amber-100">{pending.state === "mandate_pending" ? "Finish setting up autopay" : "Finish your payment"}</p>
            <p className="text-amber-100/80">{pending.terms.package_name} · {money(pending.amount_paise)}. Resume the same checkout, or cancel it to choose something else.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy} onClick={() => void resume(pending)}>Resume</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void checkStatus(pending)}>Check status</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void cancelPurchase(pending)}>Cancel</Button>
          </div>
        </div>
      )}

      {preview && <ReviewPanel preview={preview} busy={busy} locked={locked} autopayOn={autopayOn}
        onAutopay={() => void startAutopay(preview)} onPayOnce={() => void payOnce(preview)}
        onInvoice={() => void invoice(preview)} onClose={() => setPreview(null)} />}

      <nav aria-label="Subscription sections" className="flex gap-1 rounded-lg border border-border bg-card/40 p-1">
        {([["plans", "Plans"], ["licences", "PC licences"], ["billing", "Billing history"]] as const).map(([key, label]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => { setTab(key); setPreview(null); }}
            className={`flex-1 rounded-md px-3 py-2 text-sm font-medium transition-colors ${tab === key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>{label}</button>
        ))}
      </nav>

      {tab === "plans" && (
        <section aria-label="Plans" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div role="radiogroup" aria-label="Billing period" className="inline-flex rounded-lg border border-border p-1">
              {(Object.keys(CYCLES) as Cycle[]).map((value) => (
                <button key={value} type="button" role="radio" aria-checked={cycle === value} disabled={busy}
                  onClick={() => { setCycle(value); setPreview(null); }}
                  className={`rounded-md px-3 py-1.5 text-sm ${cycle === value ? "bg-muted font-medium text-foreground" : "text-muted-foreground"}`}>{CYCLES[value].label}</button>
              ))}
            </div>
            {hasPlan && <p className="text-xs text-muted-foreground">Upgrades keep your billing period and renewal date. To change billing period or downgrade, contact Hash.</p>}
          </div>
          {plans.length === 0 ? <p className="text-muted-foreground">No plans are available right now. Contact Hash.</p> : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {plans.map((plan) => {
                const months = CYCLES[cycle].months;
                const price = Number(plan.cyclePrices?.[cycle] ?? plan.price * months);
                const fullPrice = plan.price * months;
                const saving = months > 1 && fullPrice > price ? Math.round(((fullPrice - price) / fullPrice) * 100) : 0;
                const isCurrent = plan.code === currentCode;
                const extraPrice = Number(plan.features.extra_pc_monthly || 0);
                const qty = extra[plan.code] || 0;
                const bullets = plan.features.plan_features?.length ? plan.features.plan_features : featureList(plan.features.entitlements);
                return (
                  <article key={plan.code} className={`flex flex-col rounded-xl border p-5 ${isCurrent ? "border-primary/60 bg-primary/5" : "border-border bg-card/40"}`}>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="!text-base font-semibold">{plan.name}</h3>
                      {isCurrent ? <Badge variant="info">Current</Badge> : saving ? <Badge variant="success">Save {saving}%</Badge> : null}
                    </div>
                    <p className="mt-3 text-3xl font-semibold">{price ? money(Math.round(price * 100)) : "Free"}{price ? <span className="text-sm font-normal text-muted-foreground"> / {CYCLES[cycle].per}</span> : null}</p>
                    {price > 0 && months > 1 && <p className="text-xs text-muted-foreground">{money(Math.round((price / months) * 100))} / month equivalent</p>}
                    <p className="mt-3 flex items-center gap-2"><Monitor className="h-4 w-4 text-muted-foreground" />{plan.pc_limit} PCs / kiosks included</p>
                    <ul className="mt-3 flex-1 space-y-1.5">
                      {bullets.map((feature, i) => (
                        <li key={i} className="flex items-start gap-2 text-muted-foreground"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />{feature}</li>
                      ))}
                    </ul>
                    {extraPrice > 0 && (
                      <div className="mt-4 flex items-center justify-between gap-2 rounded-lg border border-border/70 p-2">
                        <span className="text-xs text-muted-foreground">Extra PCs · {money(Math.round(extraPrice * months * 100))} each / {CYCLES[cycle].per}</span>
                        <div className="flex items-center gap-1">
                          <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Fewer extra PCs for ${plan.name}`} disabled={qty <= 0}
                            onClick={() => { setExtra((prev) => ({...prev, [plan.code]: Math.max(0, qty - 1)})); setPreview(null); }}><Minus className="h-3.5 w-3.5" /></Button>
                          <span className="w-6 text-center font-medium" aria-label={`Extra PCs for ${plan.name}`}>{qty}</span>
                          <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`More extra PCs for ${plan.name}`}
                            onClick={() => { setExtra((prev) => ({...prev, [plan.code]: Math.min(10000, qty + 1)})); setPreview(null); }}><Plus className="h-3.5 w-3.5" /></Button>
                        </div>
                      </div>
                    )}
                    <Button className="mt-4 w-full" variant={isCurrent ? "outline" : "default"} disabled={locked || (isCurrent && autopayOn && qty === (terms?.extra_pcs || 0))} onClick={() => void review(plan)}>
                      {isCurrent ? (qty !== (terms?.extra_pcs || 0) ? "Update PCs" : autopayOn ? "Current plan" : "Renew this plan") : hasPlan ? "Upgrade" : "Choose plan"}
                    </Button>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {tab === "licences" && (
        <section aria-label="PC licences" className="space-y-4 rounded-xl border border-border bg-card/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h2 className="!text-base font-semibold">PC licences</h2><p className="text-muted-foreground">Link PCs within your limit from <Link href="/gaming" className="underline">Gaming consoles</Link>.</p></div>
            <Badge variant={usage >= 100 ? "warning" : "neutral"}>{Math.max(0, limit - linked)} available</Badge>
          </div>
          {hasPlan && currentPlan && extraPcPrice > 0 ? (
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-xs text-muted-foreground">PCs to add
                <input className="mt-1 block w-28 rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground" type="number" min="1" max="10000" step="1" value={addPcs}
                  onChange={(e) => { setAddPcs(Number(e.target.value)); setPreview(null); }} />
              </label>
              <Button disabled={locked || !Number.isInteger(addPcs) || addPcs < 1} onClick={() => void review(currentPlan, {addPcs: true})}>Review</Button>
              <p className="w-full text-xs text-muted-foreground">{money(extraPcPrice * 100)} per PC per month. You pay the prorated amount until {date(paidThrough)}; {autopayOn ? "autopay then debits the new total." : "your renewal date stays the same."}</p>
            </div>
          ) : (
            <p className="text-muted-foreground">{hasPlan ? "Your plan does not offer extra PCs. Upgrade to a larger plan or contact Hash." : "Choose a plan to get PC licences."}</p>
          )}
        </section>
      )}

      {tab === "billing" && (
        <section aria-label="Billing history" className="overflow-hidden rounded-xl border border-border">
          {purchases.length === 0 ? <p className="p-5 text-muted-foreground">No payments yet.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr><th className="px-4 py-3">Date</th><th className="px-4 py-3">Description</th><th className="px-4 py-3">Period</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3">Status</th><th className="px-4 py-3" /></tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {purchases.map((row) => {
                    const state = stateLabel(row);
                    return (
                      <tr key={row.id}>
                        <td className="whitespace-nowrap px-4 py-3">{date(row.paid_at || row.created_at || row.period_start)}</td>
                        <td className="px-4 py-3"><div className="font-medium">{row.terms.package_name}</div><div className="text-xs text-muted-foreground">{actionLabel(row)} · {row.terms.pc_limit} PCs</div></td>
                        <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{date(row.period_start)} – {date(row.period_end)}</td>
                        <td className="px-4 py-3 text-right font-medium">{money(row.amount_paise)}</td>
                        <td className="px-4 py-3"><Badge variant={state.tone}>{state.label}</Badge></td>
                        <td className="px-4 py-3 text-right">
                          {PENDING_STATES.includes(row.state)
                            ? <Button size="sm" disabled={busy} onClick={() => void resume(row)}>Resume</Button>
                            : <Button size="sm" variant="outline" onClick={() => void invoice(row)}><FileText className="mr-1.5 h-3.5 w-3.5" />{row.state === "mandate" ? "Details" : "Invoice"}</Button>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function ReviewPanel({preview, busy, locked, autopayOn, onAutopay, onPayOnce, onInvoice, onClose}: {
  preview: Purchase; busy: boolean; locked: boolean; autopayOn: boolean;
  onAutopay: () => void; onPayOnce: () => void; onInvoice: () => void; onClose: () => void;
}) {
  const summary = autopaySummary(preview);
  const action = preview.action || "new";
  const free = preview.amount_paise === 0 && !summary.autopayAvailable;
  const canPayOnce = !autopayOn && preview.amount_paise > 0;
  return (
    <section role="dialog" aria-label="Review and confirm" className="rounded-xl border border-primary/50 bg-primary/5 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Review & confirm</p>
          <h2 className="!text-lg font-semibold">{preview.terms.package_name} · {preview.terms.pc_limit} PCs</h2>
          <p className="text-muted-foreground">{CYCLES[preview.terms.billing_cycle]?.label} billing · {action === "upgrade" ? "Prorated upgrade; your renewal date stays the same" : action === "renew" ? "Continues after your current period" : "Starts today"}</p>
        </div>
        <Button size="sm" variant="ghost" onClick={onClose}>Close</Button>
      </div>
      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-border/70 bg-background/40 p-3">
          <dt className="text-xs text-muted-foreground">Due today{summary.autopayAvailable ? " with autopay" : ""}</dt>
          <dd className="mt-1 text-2xl font-semibold">{money(free ? 0 : summary.autopayAvailable ? summary.dueToday : preview.amount_paise)}</dd>
          <p className="mt-1 text-xs text-muted-foreground">{action === "renew" ? "Your bank may show a small verification charge that is refunded." : `Covers ${action === "upgrade" ? "today" : date(preview.period_start)} – ${date(preview.period_end)}`}</p>
        </div>
        {summary.autopayAvailable && (
          <div className="rounded-lg border border-border/70 bg-background/40 p-3">
            <dt className="text-xs text-muted-foreground">Then, debited automatically</dt>
            <dd className="mt-1 text-2xl font-semibold">{money(summary.recurring)}<span className="text-sm font-normal text-muted-foreground"> / {summary.per}</span></dd>
            <p className="mt-1 text-xs text-muted-foreground">First automatic debit on {date(summary.firstDebit)}</p>
          </div>
        )}
      </dl>
      {summary.autopayAvailable && (
        <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />Authorise once with UPI AutoPay, a card or net-banking eMandate. You get a reminder before every debit and can turn autopay off here any time; you keep access until the paid period ends.</p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {free ? (
          <Button disabled={locked} onClick={onPayOnce}>Activate free plan</Button>
        ) : (
          <>
            {summary.autopayAvailable && (
              <Button disabled={locked} onClick={onAutopay}>
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Repeat className="mr-2 h-4 w-4" />}
                {action === "renew" ? "Turn on autopay" : `Set up autopay & pay ${money(summary.dueToday)}`}
              </Button>
            )}
            {canPayOnce && <Button variant="outline" disabled={locked} onClick={onPayOnce}>Pay {money(preview.amount_paise)} once</Button>}
          </>
        )}
        <Button variant="ghost" onClick={onInvoice}><FileText className="mr-2 h-4 w-4" />Preview invoice</Button>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">{preview.tax_note} This quote is valid for 15 minutes.{canPayOnce ? " Paying once does not renew automatically." : ""}</p>
    </section>
  );
}
