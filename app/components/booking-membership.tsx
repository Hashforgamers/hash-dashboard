"use client"
// New session: sell the customer a membership together with the booking.
// The sale is recorded first (its own transaction), then the session is booked at the member price.
import { useEffect, useRef, useState } from "react"
import { Crown, Loader2 } from "lucide-react"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { inr } from "@/lib/meal-sale"
import {
  ActiveMembership, MembershipPlan, PlanSaleQuote, PlanUpgrade, SaleCustomer, membershipCall, newRequestKey, planSummary, saleProblem, salePaymentMode, upgradeText,
} from "@/lib/memberships"
import { createCustomer } from "./customer-picker"

export type SaleMode = "cash" | "upi" | "card"
export const SALE_MODES: [SaleMode, string][] = [["cash", "Cash"], ["upi", "UPI"], ["card", "Card"]]
export type BookingMembershipSold = {
  userId: number; name: string; planName: string; code: string | null; collect: number; mode: SaleMode; coversSession: boolean; demo: boolean
}

const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })

export function useBookingMembershipSale(input: {
  vendorId: number | null
  /** The form is open and this booking may include a membership. */
  enabled: boolean
  userId: number | null
  name: string
  phone: string
  /** The plan the customer already has on the session's day: they can only move to a bigger one. */
  membership: ActiveMembership | null
  paymentType: string
}) {
  const { vendorId, enabled, userId, name, phone, membership, paymentType } = input
  const [plans, setPlans] = useState<MembershipPlan[]>([])
  const [planId, setPlanId] = useState<number | null>(null)
  const [dob, setDob] = useState("")
  const [email, setEmail] = useState("")
  const [known, setKnown] = useState<SaleCustomer | null>(null)
  const [checking, setChecking] = useState(false)
  const [checkError, setCheckError] = useState("")
  const [splitMode, setSplitMode] = useState<SaleMode>("cash")
  const [sold, setSold] = useState<BookingMembershipSold | null>(null)
  // One key per plan and customer, kept across retries, so a repeated Confirm never sells twice.
  const keys = useRef<Record<string, string>>({})

  useEffect(() => {
    setPlanId(null); setDob(""); setEmail(""); setSold(null); setSplitMode("cash"); keys.current = {}
    if (!enabled || !vendorId) { setPlans([]); return }
    let active = true
    membershipCall<{ plans: MembershipPlan[] }>(vendorId, "/membership-plans")
      .then(data => { if (active) setPlans((data.plans ?? []).filter(p => p.is_active && !p.archived)) })
      .catch(() => { if (active) setPlans([]) }) // no memberships at this cafe: book as usual
    return () => { active = false }
  }, [enabled, vendorId])

  const upgrades = membership?.upgrades ?? []
  const upgradeTo = (id: number): PlanUpgrade | null => upgrades.find(u => u.plan_id === id) ?? null
  const offered = !enabled ? [] : membership ? plans.filter(p => upgradeTo(p.id)) : plans
  const plan = offered.find(p => p.id === planId) ?? null
  const upgrade = plan ? upgradeTo(plan.id) : null
  const wanted = !!plan

  // Only ask for what the cafe doesn't know yet.
  useEffect(() => {
    setKnown(null); setCheckError(""); setDob(""); setEmail("")
    if (!wanted || !vendorId || !userId) { setChecking(false); return }
    let active = true
    setChecking(true)
    membershipCall<{ customer: SaleCustomer }>(vendorId, `/memberships/customer?user_id=${userId}`)
      .then(data => {
        if (!active || !data.customer) return
        setKnown(data.customer); setDob(data.customer.dob || ""); setEmail(data.customer.email || "")
      })
      .catch(e => { if (active) setCheckError(e instanceof Error ? e.message : "Could not load the customer's details.") })
      .finally(() => { if (active) setChecking(false) })
    return () => { active = false }
  }, [wanted, vendorId, userId])

  const problem = plan ? saleProblem({ phone, dob, email, known }) : null
  const mode = salePaymentMode(paymentType) ?? splitMode

  /** Records the sale. Throws with a message staff can act on; nothing is booked in that case. */
  const sell = async (quote: PlanSaleQuote): Promise<BookingMembershipSold> => {
    if (!plan || !vendorId) throw new Error("Choose a membership first.")
    const slot = `${plan.id}:${upgrade?.membership_id ?? ""}:${phone.replace(/\D/g, "").slice(-10) || `u${userId}`}`
    const key = keys.current[slot] ??= newRequestKey()
    const customer = userId ? { id: userId, name: name.trim() } : await createCustomer(vendorId, name, phone)
    const data = await membershipCall<{ demo?: boolean; membership?: { starts_on: string; collect: number; member_code?: string | null } }>(
      vendorId, "/memberships/sell", "POST", {
        user_id: customer.id, plan_id: plan.id, mode_of_payment: mode, idempotency_key: key, expected_total: quote.price, upgrade_from: upgrade?.membership_id,
        customer: { dob: dob || undefined, email: email.trim() || undefined, phone: known?.has_phone ? undefined : phone },
      })
    const result: BookingMembershipSold = {
      userId: customer.id, name: customer.name || name.trim(), planName: plan.name, code: data.membership?.member_code ?? null,
      collect: data.membership?.collect ?? quote.collect, mode,
      // A plan that turned out to be a renewal starts later than previewed: book at the normal price.
      coversSession: quote.covers_session && (!data.membership || data.membership.starts_on <= quote.starts_on),
      demo: !!data.demo,
    }
    delete keys.current[slot]
    setSold(result); setPlanId(null)
    return result
  }

  return { plans: offered, plan, upgrade, upgradeTo, choose: setPlanId, dob, setDob, email, setEmail, known, checking, checkError, problem, mode, splitMode, setSplitMode,
    needsOwnPayment: !salePaymentMode(paymentType), sold, sell }
}

export type BookingMembershipSale = ReturnType<typeof useBookingMembershipSale>

export function BookingMembershipPanel({ sale, quote, quoteError, saving, disabled, phone, onPhone, showProblem }: {
  sale: BookingMembershipSale
  quote: PlanSaleQuote | null
  quoteError: string
  /** Rupees the plan takes off this session. */
  saving: number
  disabled: boolean
  phone: string
  /** Set when the form itself has no phone box. */
  onPhone?: (value: string) => void
  showProblem: boolean
}) {
  const { plan, known } = sale
  // The details open below the fold on a small screen: bring them into view.
  const details = useRef<HTMLDivElement>(null)
  useEffect(() => { if (plan) details.current?.scrollIntoView({ block: window.innerWidth < 1024 ? "start" : "nearest" }) }, [plan?.id, sale.checking, sale.needsOwnPayment, !!quote, showProblem]) // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="space-y-3">
    <div className="grid gap-2 sm:grid-cols-3" role="group" aria-label="Membership plans">
      {sale.plans.map(p => <button key={p.id} type="button" aria-pressed={plan?.id === p.id} disabled={disabled} title={planSummary(p)}
        onClick={() => sale.choose(plan?.id === p.id ? null : p.id)}
        className={cn("rounded-lg border px-3 py-2 text-left transition-colors disabled:opacity-40",
          plan?.id === p.id ? "border-primary/50 bg-primary/10" : "border-border hover:border-foreground/30")}>
        <span className="flex items-baseline justify-between gap-2 text-sm">
          <span className="flex min-w-0 items-center gap-1.5 font-medium"><Crown className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{p.name}</span></span>
          <span className="font-semibold tabular-nums">{inr(sale.upgradeTo(p.id)?.price ?? p.price)}</span>
        </span>
        <span className="mt-0.5 block text-[11px] text-muted-foreground">{planSummary(p)} · {p.duration_days} days</span>
      </button>)}
    </div>
    {plan && <div ref={details} className="scroll-mt-20 space-y-2 rounded-lg border border-border bg-muted/25 p-3">
      <div className="grid gap-2 sm:grid-cols-2">
        {onPhone && !known?.has_phone && <label className="text-xs font-medium">Phone
          <Input value={phone} inputMode="tel" maxLength={16} disabled={disabled} onChange={e => onPhone(e.target.value)} className="mt-1 h-9" />
        </label>}
        <label className="text-xs font-medium">Date of birth{known?.has_dob ? " (on file)" : ""}
          <Input type="date" value={sale.dob} max={new Date().toISOString().slice(0, 10)} disabled={disabled} onChange={e => sale.setDob(e.target.value)} className="mt-1 h-9" />
        </label>
        <label className="text-xs font-medium">Email for the Member ID (optional)
          <Input type="email" value={sale.email} maxLength={254} disabled={disabled} placeholder={known?.has_email && !known.email ? "On their Hash account" : ""} onChange={e => sale.setEmail(e.target.value)} className="mt-1 h-9" />
        </label>
      </div>
      {sale.needsOwnPayment && <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted-foreground">Collect the membership now by</span>
        <span className="inline-flex gap-1" role="group" aria-label="Membership payment method">
          {SALE_MODES.map(([value, label]) => <button key={value} type="button" aria-pressed={sale.splitMode === value} disabled={disabled} onClick={() => sale.setSplitMode(value)}
            className={cn("h-7 rounded-md border px-2.5 font-medium", sale.splitMode === value ? "border-primary/50 bg-primary/10 text-primary" : "border-border text-muted-foreground")}>{label}</button>)}
        </span>
      </div>}
      {sale.checking && <p role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" />Checking details…</p>}
      {(quoteError || sale.checkError) && <p role="alert" className="text-xs text-amber-400">{quoteError || sale.checkError}</p>}
      {sale.upgrade && <p className="text-xs text-muted-foreground">{upgradeText(sale.upgrade)}. {plan.name} starts today.</p>}
      {quote && (quote.covers_session
        ? <p className="text-xs text-emerald-400">{saving > 0 ? `Saves ${inr(saving)} on this session. ` : ""}Valid till {day(quote.ends_on)}.</p>
        : <p className="text-xs text-amber-400">Valid {day(quote.starts_on)} to {day(quote.ends_on)}, so this session stays at the normal price.</p>)}
      {showProblem && sale.problem && !sale.checking && <p role="alert" className="text-xs text-red-500">{sale.problem}.</p>}
    </div>}
  </div>
}
