"use client";
import {useCallback, useEffect, useState} from "react";
import Link from "@/components/ui/app-link";
import {toast} from "sonner";
import {AlertTriangle, BadgePercent, FileText, Loader2, Repeat, ShieldCheck} from "lucide-react";
import {apiCall, subscriptionApi} from "@/lib/api";
import {useSubscription} from "@/hooks/useSubscription";
import {createRazorpayOptions, createSubscriptionOptions, openRazorpay} from "@/lib/razorpay";
import {DASHBOARD_URL} from "@/src/config/env";
import {Button} from "@/components/ui/button";
import {Badge} from "@/components/ui/badge";
import {PlanPicker, type PlanAction} from "@/app/components/plan-picker";
import {CYCLES, PLAN_FEATURES, featureLabel, isLegacy, isShared, money as rupees, planPrice, unitWord, type Cycle, type Plan} from "@/lib/plans";
import {noticeText} from "@/lib/plan-notice";
import {confirmDialog} from "@/app/components/confirm-dialog";
import { SectionSkeleton } from "@/components/ui/section-skeleton"

type Tone = "success" | "warning" | "danger" | "neutral" | "info";
type Terms = {package_name: string; package_code: string; pc_limit: number; extra_pcs: number; billing_cycle: Cycle; entitlements: string[]; recurring_paise?: number; shared_stations?: boolean; discounted_paise?: number; discount?: {label: string; payments_left: number | null; autopay?: boolean}};
type Discount = {label: string; package_code?: string | null; billing_cycle?: Cycle | null; payments_left: number | null};
type Autopay = {status: string; live: boolean; kind?: string; billing_cycle: Cycle; amount_paise: number; upfront_paise?: number; package_name?: string; pc_limit?: number; payment_method?: string | null; next_charge_at?: string | null; paid_through?: string | null; message?: string | null; short_url?: string | null; cancelled_at?: string | null};
type Purchase = {id: string; state: string; action?: string; terms: Terms; amount_paise: number; period_start: string; period_end: string; dropped_features?: string[]; cycle_changed?: boolean; description: string; tax_note: string; list_amount_paise?: number; reschedule?: {approve_by: string; kind?: "date" | "price"}; key_id?: string; order_id?: string; razorpay_subscription_id?: string; prefill?: {name?: string; email?: string; contact?: string}; autopay?: Autopay | null; invoice_number?: string; activation_error?: string; created_at?: string; paid_at?: string};
type Current = {demo_access?: boolean; status?: string; pc_limit?: number; period_end?: string; paid_through?: string; active_links?: number; commercial_terms?: Terms; package?: {code?: string; name?: string}; autopay?: Autopay | null; legacy_plan?: Plan | null; next_amount_paise?: number; discount?: Discount | null};
type Tab = "plans" | "licences" | "billing";

const money = (paise: number) => new Intl.NumberFormat("en-IN", {style: "currency", currency: "INR", maximumFractionDigits: paise % 100 ? 2 : 0}).format(paise / 100);
const date = (value?: string | null) => (value ? new Date(value).toLocaleDateString("en-IN", {day: "numeric", month: "short", year: "numeric"}) : "—");
const METHOD_LABELS: Record<string, string> = {upi: "UPI AutoPay", card: "Card", emandate: "Bank eMandate", nach: "NACH"};
const featureList = (items?: string[]) => (items || []).map(featureLabel);
const PENDING_STATES = ["ordered", "mandate_pending"];

/** What the cafe pays now and what is debited automatically afterwards. */
export function autopaySummary(row: Purchase) {
  const recurring = Number(row.terms.discounted_paise ?? row.terms.recurring_paise ?? row.amount_paise);
  const cycle = CYCLES[row.terms.billing_cycle] || CYCLES.monthly;
  const action = row.action || "new";
  const dueToday = action === "renew" ? 0 : row.amount_paise;
  const firstDebit = action === "renew" ? row.period_start : row.period_end;
  return {recurring, per: cycle.per, dueToday, firstDebit, autopayAvailable: recurring >= 100 && row.terms.discount?.autopay !== false};
}

const paymentCount = (count: number) => (count === 1 ? "payment" : `${count} payments`);

/** One sentence on the price Hash agreed with this cafe. */
export function discountText(discount: Discount, planName?: string) {
  const scope = [planName, discount.billing_cycle ? `${CYCLES[discount.billing_cycle].label.toLowerCase()} billing` : ""].filter(Boolean).join(", ");
  return `${scope ? `On ${scope}. ` : ""}${discount.payments_left === null ? "It applies to every payment." : `It applies to your next ${paymentCount(discount.payments_left)}, then the regular price returns.`} The discounted price is shown before you pay.`;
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
  const {vendorId, refreshStatus, status: planStatus} = useSubscription();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [current, setCurrent] = useState<Current | null>(null);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [preview, setPreview] = useState<Purchase | null>(null);
  const [addPcs, setAddPcs] = useState(1);
  const [tab, setTab] = useState<Tab>("plans");
  const [cycle, setCycle] = useState<Cycle>("yearly");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [stations, setStations] = useState(5);
  const base = `/api/vendors/${vendorId}/subscription`;

  const load = useCallback(async () => {
    if (!vendorId) return;
    try {
      const [catalog, subscription, history] = await Promise.all([
        subscriptionApi.getPackages(),
        subscriptionApi.getSubscription(vendorId),
        apiCall<{purchases: Purchase[]}>(`/api/vendors/${vendorId}/subscription/purchases`),
      ]);
      const kept: Plan | null | undefined = subscription.legacy_plan;
      const onSale: Plan[] = catalog.packages || [];
      const all = kept && !onSale.some((plan) => plan.code === kept.code) ? [...onSale, kept] : onSale;
      setPlans(all.map((plan: Plan) => ({
        ...plan,
        cyclePrices: {
          monthly: plan.price,
          quarterly: plan.price === 0 ? 0 : catalog.dev_mode ? plan.price : Number(plan.features.quarterly_price_inr ?? plan.price * 3),
          yearly: plan.price === 0 ? 0 : catalog.dev_mode ? plan.price : Number(plan.features.yearly_price_inr ?? plan.price * 12),
        },
      })));
      setCurrent(subscription.demo_access && !subscription.autopay?.live ? {demo_access: true} : subscription.status === "none" ? (subscription.autopay || kept ? {autopay: subscription.autopay, legacy_plan: kept, discount: subscription.discount} : subscription.discount ? {discount: subscription.discount} : null) : subscription);
      setPurchases(history.purchases || []);
      const terms = subscription.commercial_terms;
      if (terms) {
        setCycle(terms.billing_cycle);
        setStations(Math.max(1, Number(subscription.pc_limit ?? terms.pc_limit) || 0, Number(subscription.active_links) || 0));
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
          extra_pcs: options.extraPcs ?? (options.addPcs ? addPcs : 0),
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
  if (loading) return <SectionSkeleton variant="panel" rows={3} className="p-6" label="Loading subscription" />;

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
  const nextAmount = current?.next_amount_paise ?? recurring;
  const discount = current?.discount;
  const termsCycle = CYCLES[terms?.billing_cycle || "monthly"] || CYCLES.monthly;
  const linked = current?.active_links || 0;
  const limit = current?.pc_limit || 0;
  const usage = limit ? Math.min(100, Math.round((linked / limit) * 100)) : 0;
  const extraPcPrice = Number(currentPlan?.features.extra_pc_monthly || 0);
  const locked = busy || Boolean(pending);
  const legacyCycle: Cycle = terms?.billing_cycle || (cycle as Cycle);
  const legacyExtra = terms?.extra_pcs || 0;
  const onSale = plans.filter((plan) => !isLegacy(plan));
  const legacyPlan = plans.find(isLegacy);
  const planNotice = planStatus?.plan_notice;
  const withdrawn = planNotice && !planNotice.can_keep ? noticeText(planNotice) : null;
  const sharedNow = terms ? Boolean(terms.shared_stations) : onSale.some(isShared);
  const unit = unitWord(sharedNow);
  const addLabel = `Add ${unit}`;
  const method = METHOD_LABELS[autopay?.payment_method || ""];
  const showTabs = !preview && (hasPlan || purchases.length > 0);
  // While a plan is being confirmed nothing else competes with it.
  const view: Tab | null = preview ? null : !showTabs || (tab === "licences" && !hasPlan) ? "plans" : tab;

  /** What the button on a plan card does for this cafe right now. */
  function actionFor(plan: Plan, qty: number): PlanAction {
    if (!terms) return {label: `Get ${plan.name}`};
    const sameCycle = cycle === terms.billing_cycle;
    if (plan.code === currentCode) {
      const sameSize = qty === (terms.extra_pcs || 0);
      if (sameSize && sameCycle) return autopayOn ? {label: "Current plan", disabled: true} : {label: "Renew this plan"};
      if (sameSize && CYCLES[cycle].months > termsCycle.months) return {label: `Switch to ${CYCLES[cycle].label.toLowerCase()}`, note: `Starts ${date(paidThrough)}, after the time you already paid for`};
      if (sameSize) return {label: "Current plan", disabled: true, note: `You can move to shorter billing after ${date(paidThrough)}`};
      if (qty < (terms.extra_pcs || 0)) return {label: "Current plan", disabled: true, note: `You can remove ${unit} after ${date(paidThrough)}`};
      return sameCycle ? {label: `Add ${qty - (terms.extra_pcs || 0)} ${unitWord(sharedNow, qty - (terms.extra_pcs || 0))}`} : {label: `Add ${unit}`, disabled: true, note: `Choose ${termsCycle.label} above to add ${unit} now`};
    }
    // Moving plans mid-period only works upwards and on the same billing period.
    // A plan that is no longer sold may already cover as much, so moving off it is not always an upgrade.
    const bigger = plan.pc_limit + qty > limit || !legacyPlan || currentCode !== legacyPlan.code;
    const move = `${bigger ? "Upgrade" : "Switch"} to ${plan.name}`;
    if (!sameCycle) return {label: move, disabled: true, note: `You pay ${termsCycle.label.toLowerCase()} now. Choose ${termsCycle.label} above to change plan`};
    // Extra PCs can make a smaller plan cost more than the current one; that is still a move down.
    const smaller = Boolean(currentPlan && !isLegacy(currentPlan) && plan.pc_limit < currentPlan.pc_limit);
    if (smaller || Math.round(planPrice(plan, cycle, qty).total * 100) <= recurring || plan.pc_limit + qty < (terms.pc_limit || 0)) return {label: `Get ${plan.name}`, disabled: true, note: `You can move to this plan after ${date(paidThrough)}`};
    const loses = PLAN_FEATURES.filter((row) => row.key && terms.entitlements?.includes(row.key) && !(plan.features.entitlements || []).includes(row.key)).map((row) => row.label);
    return {label: move, loses, note: `Today you pay only ${recurring > 0 ? "the price difference " : ""}for the days left until ${date(paidThrough)}`};
  }

  const status: {label: string; tone: Tone} = autopay?.status === "pending" ? {label: "Payment retrying", tone: "warning"} : autopayOn ? {label: "Autopay on", tone: "success"} : {label: "Autopay off", tone: "neutral"};

  // Demo cafes are always open, so there is nothing to buy or renew.
  if (current?.demo_access) return (
    <div className={`w-full min-w-0 text-sm ${embedded ? "" : "p-4 md:p-6"}`}>
      <section aria-label="Demo cafe" className="flex gap-3 rounded-xl border border-border bg-card/60 p-4">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
        <div><h1 className="!text-base font-semibold">This is a demo cafe</h1><p className="mt-1 text-muted-foreground">It needs no plan. Every feature is open and there is nothing to pay.</p></div>
      </section>
    </div>
  );

  return (
    <div className={`w-full min-w-0 space-y-5 text-sm ${embedded ? "" : "p-4 md:p-6"}`}>
      {!embedded && (
        <header>
          <Link href="/account?section=subscription-details" className="text-xs text-muted-foreground hover:underline">← Account settings</Link>
          <h1 className="mt-1 !text-xl font-semibold">{preview ? "Confirm your plan" : hasPlan ? "Subscription" : "Pick your plan in 30 seconds"}</h1>
          {!preview && !hasPlan && <p className="text-muted-foreground">One price for the dashboard, PC kiosk and console TV lock.</p>}
        </header>
      )}

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-400/40 bg-red-500/10 p-3 text-red-100">
          <span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 shrink-0" />{error}</span>
          <Button size="sm" variant="outline" onClick={() => load()}>Reload</Button>
        </div>
      )}

      {hasPlan && !preview && (
        <section aria-label="Current plan" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/60 p-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="!text-base font-semibold">{terms?.package_name || current?.package?.name}</h2>
              <Badge variant={status.tone}>{status.label}</Badge>
            </div>
            <p className="mt-1 text-muted-foreground">
              {autopayOn
                ? <>Renews automatically on {date(autopay?.next_charge_at || paidThrough)} for {money(autopay?.amount_paise || recurring)}{method ? ` by ${method}` : ""}.</>
                : <>Paid until {date(paidThrough)}{recurring ? `, ${money(nextAmount)} / ${termsCycle.per}` : ""}.</>}
            </p>
            {limit > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <div aria-hidden="true" className="h-1.5 w-40 overflow-hidden rounded-full bg-white/10"><div className={`h-full rounded-full ${usage >= 100 ? "bg-amber-400" : "bg-primary"}`} style={{width: `${usage}%`}} /></div>
                <span className={usage >= 100 ? "text-amber-400" : "text-muted-foreground"}>{linked} of {limit} {unitWord(sharedNow, limit)} in use{usage >= 100 ? ". To link more, add PCs or move to a bigger plan." : ""}</span>
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {!autopayOn && !withdrawn && recurring >= 100 && currentCode && (
              <Button disabled={locked} onClick={() => review({code: currentCode}, {cycle: terms!.billing_cycle, extraPcs: terms!.extra_pcs || 0})}>
                <Repeat className="mr-2 h-4 w-4" />Turn on autopay
              </Button>
            )}
            {autopayOn && <Button variant="outline" disabled={busy} onClick={() => cancelAutopay()}>Turn off autopay</Button>}
          </div>
        </section>
      )}
      {!hasPlan && autopayOn && !preview && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/60 p-4">
          <p>Autopay is still on for your last plan.</p>
          <Button variant="outline" disabled={busy} onClick={() => cancelAutopay()}>Turn off autopay</Button>
        </div>
      )}

      {discount && !preview && (
        <div role="status" className="flex gap-3 rounded-lg border border-emerald-400/40 bg-emerald-500/10 p-4 text-emerald-100">
          <BadgePercent className="mt-0.5 h-4 w-4 shrink-0" />
          <div><p className="font-medium">Hash gave you a discount: {discount.label}</p><p className="text-emerald-100/80">{discountText(discount, discount.package_code ? plans.find((plan) => plan.code === discount.package_code)?.name : undefined)}</p></div>
        </div>
      )}
      {autopay?.status === "completed" && autopay.message && !preview && (
        <div role="status" className="flex gap-3 rounded-lg border border-amber-400/40 bg-amber-500/10 p-4 text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><p>{autopay.message}</p>
        </div>
      )}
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
          <Button size="sm" variant="outline" onClick={() => invoice(unapplied)}>View receipt</Button>
        </div>
      )}
      {pending && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-400/40 bg-amber-500/10 p-4">
          <div>
            <p className="font-medium text-amber-100">{pending.reschedule ? (pending.reschedule.kind === "price" ? `Approve your new price: ${money(pending.amount_paise)}` : `Approve your new payment date: ${date(pending.period_start)}`) : pending.state === "mandate_pending" ? "Finish setting up autopay" : "Finish your payment"}</p>
            <p className="text-amber-100/80">{pending.terms.package_name} · {money(pending.amount_paise)}. {pending.reschedule ? (pending.reschedule.kind === "price" ? `It starts with your payment on ${date(pending.period_start)}. Approve it by ${date(pending.reschedule.approve_by)}, or autopay keeps the current price.` : `Hash moved your next automatic payment. Approve it by ${date(pending.reschedule.approve_by)}, or cancel to keep the current date.`) : "Resume the same checkout, or cancel it to choose something else."}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy} onClick={() => resume(pending)}>{pending.reschedule ? "Approve" : "Resume"}</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => checkStatus(pending)}>Check status</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => cancelPurchase(pending)}>Cancel</Button>
          </div>
        </div>
      )}

      {preview && <ReviewPanel preview={preview} busy={busy} locked={locked} autopayOn={autopayOn}
        onAutopay={() => void startAutopay(preview)} onPayOnce={() => void payOnce(preview)}
        onInvoice={() => void invoice(preview)} onClose={() => setPreview(null)} />}

      {showTabs && <nav aria-label="Subscription sections" className="flex gap-6 border-b border-border">
        {([["plans", "Change plan"], ...(hasPlan ? [["licences", addLabel]] : []), ["billing", "Invoices"]] as [Tab, string][]).map(([key, label]) => (
          <button key={key} type="button" aria-pressed={view === key} onClick={() => { setTab(key); setPreview(null); }}
            className={`-mb-px border-b-2 px-0.5 py-2.5 text-sm font-medium transition-colors ${view === key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>{label}</button>
        ))}
      </nav>}

      {!preview && withdrawn && (
        <div role="status" className="flex gap-3 rounded-lg border border-amber-400/40 bg-amber-500/10 p-4 text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div><p className="font-medium">{withdrawn.title}</p><p className="text-amber-100/80">{withdrawn.body} {withdrawn.after}</p></div>
        </div>
      )}

      {view === "plans" && legacyPlan && (
        <section aria-label="Your earlier plan" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/60 p-4">
          <div className="min-w-0 flex-1 basis-72">
            <p className="font-medium">{hasPlan ? `Happy with ${legacyPlan.name}? You can keep it` : `You can still renew ${legacyPlan.name}`}</p>
            <p className="mt-0.5 text-muted-foreground">New cafes can no longer buy it, but you still can, with the same features, for {rupees(planPrice(legacyPlan, legacyCycle, legacyExtra).total)} every {CYCLES[legacyCycle].per}. {hasPlan ? "Or move to a new plan below." : "This offer ends 30 days after your plan ended."}</p>
          </div>
          {autopayOn ? <Badge variant="success">Renews automatically</Badge> : <Button variant="outline" disabled={locked} onClick={() => review(legacyPlan, {cycle: legacyCycle, extraPcs: legacyExtra})}>Renew {legacyPlan.name}</Button>}
        </section>
      )}

      {view === "plans" && (onSale.length === 0 ? <p className="text-muted-foreground">No plans are available right now. Contact Hash.</p> : (
        <PlanPicker plans={onSale} cycle={cycle} onCycle={(value) => { setCycle(value); setPreview(null); }}
          stations={stations} onStations={setStations} currentCode={hasPlan ? currentCode : undefined} busy={locked} actionFor={actionFor}
          onChoose={(plan, qty) => void review(plan, {extraPcs: qty})} />
      ))}

      {view === "licences" && (
        <section aria-label={addLabel} className="space-y-4 rounded-xl border border-border bg-card/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h2 className="!text-base font-semibold">{addLabel}</h2><p className="text-muted-foreground">Link new ones from {sharedNow ? <><Link href="/pc-kiosk" className="underline">PC Kiosk</Link> and <Link href="/ps-tv" className="underline">PS TV</Link></> : <Link href="/gaming" className="underline">Gaming consoles</Link>}.</p></div>
            <Badge variant={usage >= 100 ? "warning" : "neutral"}>{limit > linked ? `${limit - linked} not used yet` : "All in use"}</Badge>
          </div>
          {currentPlan && extraPcPrice > 0 ? (
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-xs text-muted-foreground">How many more
                <input className="mt-1 block w-28 rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground" type="number" min="1" max="10000" step="1" value={addPcs}
                  onChange={(e) => { setAddPcs(Number(e.target.value)); setPreview(null); }} />
              </label>
              <Button disabled={locked || !Number.isInteger(addPcs) || addPcs < 1} onClick={() => review(currentPlan, {addPcs: true})}>See price</Button>
              <p className="w-full text-xs text-muted-foreground">{money(extraPcPrice * 100)} per {unitWord(sharedNow, 1)} per month. Today you pay only for the days left until {date(paidThrough)}; {autopayOn ? "autopay then debits the new total." : "your renewal date stays the same."}</p>
            </div>
          ) : (
            <p className="text-muted-foreground">Your plan does not offer extra {unit}. Upgrade to a larger plan or contact Hash.</p>
          )}
        </section>
      )}

      {view === "billing" && (
        <section aria-label="Invoices" className="overflow-hidden rounded-xl border border-border">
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
                        <td className="px-4 py-3"><div className="font-medium">{row.terms.package_name}</div><div className="text-xs text-muted-foreground">{actionLabel(row)} · {row.terms.pc_limit} {unitWord(Boolean(row.terms.shared_stations), row.terms.pc_limit)}</div></td>
                        <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{date(row.period_start)} – {date(row.period_end)}</td>
                        <td className="px-4 py-3 text-right font-medium">{money(row.amount_paise)}</td>
                        <td className="px-4 py-3"><Badge variant={state.tone}>{state.label}</Badge></td>
                        <td className="px-4 py-3 text-right">
                          {PENDING_STATES.includes(row.state)
                            ? <Button size="sm" disabled={busy} onClick={() => resume(row)}>Resume</Button>
                            : <Button size="sm" variant="outline" onClick={() => invoice(row)}><FileText className="mr-1.5 h-3.5 w-3.5" />{row.state === "mandate" ? "Details" : "Invoice"}</Button>}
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
  const discount = preview.terms.discount;
  const listAmount = Number(preview.list_amount_paise || 0);
  return (
    <section aria-label="Review and confirm" className="rounded-xl border border-primary/50 bg-primary/5 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="!text-lg font-semibold">{preview.terms.package_name} · {preview.terms.pc_limit} {unitWord(Boolean(preview.terms.shared_stations), preview.terms.pc_limit)}</h2>
          <p className="text-muted-foreground">{CYCLES[preview.terms.billing_cycle]?.label} billing · {action === "upgrade" ? "Prorated upgrade; your renewal date stays the same" : action === "renew" ? `Starts ${date(preview.period_start)}, after the time you already paid for` : "Starts today"}</p>
        </div>
        <Button size="sm" variant="ghost" onClick={onClose}>← Back to plans</Button>
      </div>
      {Boolean(preview.dropped_features?.length) && (
        <div role="note" className="mt-4 flex gap-2 rounded-lg border border-amber-400/40 bg-amber-500/10 p-3 text-amber-100"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><p>{preview.terms.package_name} does not include features you have now: <strong>{featureList(preview.dropped_features).join(", ")}</strong>. They stop working as soon as this plan starts.</p></div>
      )}
      {discount && (
        <div role="note" className="mt-4 flex gap-2 rounded-lg border border-emerald-400/40 bg-emerald-500/10 p-3 text-emerald-100"><BadgePercent className="mt-0.5 h-4 w-4 shrink-0" /><p><strong>{discount.label}.</strong> {listAmount > preview.amount_paise ? `${money(preview.amount_paise)} instead of ${money(listAmount)}. ` : ""}{discount.payments_left === null ? "" : discount.autopay === false ? "This is for one payment. After it you can turn on autopay at the regular price." : `It applies to your next ${paymentCount(discount.payments_left)}. Autopay then ends, and you can turn it on again at the regular ${money(Number(preview.terms.recurring_paise || 0))} / ${summary.per}.`}</p></div>
      )}
      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-border bg-background/40 p-3">
          <dt className="text-xs text-muted-foreground">Due today{summary.autopayAvailable ? " with autopay" : ""}</dt>
          <dd className="mt-1 text-2xl font-semibold">{money(free ? 0 : summary.autopayAvailable ? summary.dueToday : preview.amount_paise)}</dd>
          <p className="mt-1 text-xs text-muted-foreground">{action === "renew" ? "Your bank may show a small verification charge that is refunded." : `Covers ${action === "upgrade" ? "today" : date(preview.period_start)} – ${date(preview.period_end)}`}</p>
        </div>
        {summary.autopayAvailable && (
          <div className="rounded-lg border border-border bg-background/40 p-3">
            <dt className="text-xs text-muted-foreground">Then, debited automatically</dt>
            <dd className="mt-1 text-2xl font-semibold">{money(summary.recurring)}<span className="text-sm font-normal text-muted-foreground"> / {summary.per}</span></dd>
            <p className="mt-1 text-xs text-muted-foreground">First automatic debit on {date(summary.firstDebit)}</p>
          </div>
        )}
      </dl>
      {summary.autopayAvailable && (
        <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />Pay with UPI, card or net banking. You get a reminder before every debit and can turn autopay off any time.</p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {free ? (
          <Button disabled={locked} onClick={onPayOnce}>Activate free plan</Button>
        ) : (
          <>
            {summary.autopayAvailable && (
              <Button disabled={locked} onClick={onAutopay}>
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Repeat className="mr-2 h-4 w-4" />}
                {action === "renew" ? (preview.cycle_changed ? "Switch with autopay" : "Turn on autopay") : `Set up autopay & pay ${money(summary.dueToday)}`}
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
