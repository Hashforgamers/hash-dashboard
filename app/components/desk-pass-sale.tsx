"use client"
// Front Desk: sell a membership or a prepaid pass, and look up a member by phone or Member ID.
import { useCallback, useEffect, useState } from "react"
import { Cake, Clock, Crown, IdCard, Loader2, RefreshCw, Search, Ticket } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useSocket } from "@/app/context/SocketContext"
import { useAccess } from "@/app/context/AccessContext"
import { DASHBOARD_URL } from "@/src/config/env"
import { inr } from "@/lib/meal-sale"
import { emailError, phoneError } from "@/lib/validation"
import {
  ActiveMembership, MembershipPlan, SaleCustomer, dobError, freeTime, memberCode, membershipCall, newRequestKey, planSummary,
} from "@/lib/memberships"
import { UpgradeDialog } from "./membership-upgrade"
import { CustomerPicker, PickedCustomer, createCustomer } from "./customer-picker"

type Pass = { id: number; name: string; price: number; pass_mode: "date_based" | "hour_based"; days_valid: number; total_hours?: number; is_active?: boolean; description?: string }
type Item = { kind: "membership" | "pass"; id: number; name: string; price: number; detail: string }
type Sold = { title: string; lines: string[]; code?: string | null; email?: string | null; collect: number }
type Sale = { id: number; customer_name: string; kind: "membership" | "pass"; item_name: string | null; collect: number; mode_of_payment: string; staff_name: string | null; created_at: string | null }

const METHODS = [["cash", "Cash"], ["upi", "UPI"], ["card", "Card"]] as const
type Method = (typeof METHODS)[number][0]
const methodLabel = (value: string) => METHODS.find(m => m[0] === value)?.[1] ?? value
const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
const timeOf = (iso: string | null) => iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : ""

const planItem = (plan: MembershipPlan): Item => ({ kind: "membership", id: plan.id, name: plan.name, price: plan.price, detail: planSummary(plan) })
const passItem = (pass: Pass): Item => ({
  kind: "pass", id: pass.id, name: pass.name, price: Number(pass.price),
  detail: `${pass.pass_mode === "hour_based" ? `${pass.total_hours} hours · ` : ""}valid ${pass.days_valid} days`,
})

/** A member's plan at a glance: what staff need before they bill. */
export function MemberCard({ member, onRenew, onUpgrade }: { member: ActiveMembership; onRenew?: () => void; onUpgrade?: () => void }) {
  return <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-3 text-sm">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <p className="font-semibold">{member.customer_name || "Member"} <span className="font-normal text-muted-foreground">· {member.plan.name} member</span></p>
        <p className="text-xs text-muted-foreground">{[member.member_code, member.customer_phone, `valid till ${day(member.ends_on)}`].filter(Boolean).join(" · ")}</p>
      </div>
      <div className="flex gap-2">
        {onUpgrade && !!member.upgrades?.length && <Button size="sm" onClick={onUpgrade}>Upgrade</Button>}
        {onRenew && <Button size="sm" variant="outline" onClick={onRenew}>Renew</Button>}
      </div>
    </div>
    <p className="mt-2 text-xs">{planSummary(member.plan)}</p>
    {member.plan.free_offpeak_minutes > 0 && <p className="mt-1 text-xs text-muted-foreground">{member.free_minutes_left ? `${freeTime(member.free_minutes_left)} of free off-peak PC time left` : "Free off-peak PC time used up"}</p>}
    {member.birthday_month && <p className="mt-1 flex items-center gap-1 text-xs font-medium text-amber-300"><Cake className="h-3.5 w-3.5" />Birthday month</p>}
    {member.dob_missing && <p className="mt-1 text-xs text-amber-400">Birth date missing. Add it under Passes &amp; Memberships → Members.</p>}
    <p className="mt-2 text-xs text-muted-foreground">Start a session or food sale with this phone number or Member ID. The discount comes off the bill.</p>
  </div>
}

function FindMember({ vendorId, onRenew, onUpgraded }: { vendorId: number; onRenew: (member: ActiveMembership) => void; onUpgraded: () => void }) {
  const [query, setQuery] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [member, setMember] = useState<ActiveMembership | null>(null)
  const [upgrading, setUpgrading] = useState(false)
  const [done, setDone] = useState("")
  const code = memberCode(query)
  const digits = query.replace(/\D/g, "")
  const ready = !!code || digits.length >= 10
  const find = async () => {
    if (!ready || busy) return
    setBusy(true); setError(""); setDone(""); setMember(null)
    try {
      const data = await membershipCall<{ membership: ActiveMembership | null }>(vendorId, `/memberships/lookup?${code ? `code=${code}` : `phone=${digits.slice(-10)}`}`)
      setMember(data.membership)
      if (!data.membership) setError("No active membership for this phone or Member ID.")
    } catch (e) { setError(e instanceof Error ? e.message : "Could not search.") }
    finally { setBusy(false) }
  }
  return <section className="gaming-panel space-y-2 rounded-lg p-3 sm:p-4" aria-labelledby="find-member">
    <h2 id="find-member" className="flex items-center gap-2 text-base font-semibold"><IdCard className="h-4 w-4" />Find a member</h2>
    <form className="flex gap-2" onSubmit={e => { e.preventDefault(); void find() }}>
      <Input value={query} onChange={e => { setQuery(e.target.value); setError(""); setMember(null) }} aria-label="Phone or Member ID" placeholder="Phone or Member ID (HM-3F9A2C)" className="h-9" autoComplete="off" />
      <Button type="submit" size="sm" className="h-9" disabled={!ready || busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}<span className="ml-1">Find</span></Button>
    </form>
    {error && <p role="status" className="text-xs text-amber-500">{error}</p>}
    {done && <p role="status" className="text-sm text-emerald-400">{done}</p>}
    {member && <MemberCard member={member} onRenew={() => onRenew(member)} onUpgrade={() => setUpgrading(true)} />}
    {member && upgrading && <UpgradeDialog vendorId={vendorId} userId={member.user_id} name={member.customer_name || "Member"} onClose={() => setUpgrading(false)}
      onDone={message => { setUpgrading(false); onUpgraded(); void find().then(() => setDone(message)) }} />}
  </section>
}

export default function DeskPassSale({ vendorId }: { vendorId: number | null }) {
  const { can } = useAccess()
  const { socket } = useSocket()
  const [plans, setPlans] = useState<MembershipPlan[]>([])
  const [passes, setPasses] = useState<Pass[]>([])
  const [loading, setLoading] = useState(true)
  const [planError, setPlanError] = useState("")
  const [passError, setPassError] = useState("")
  const [sales, setSales] = useState<Sale[]>([])
  const [item, setItem] = useState<Item | null>(null)
  const [customer, setCustomer] = useState<PickedCustomer | null>(null)
  const [known, setKnown] = useState<{ customer: SaleCustomer; membership: ActiveMembership | null; renewal_starts: string | null } | null>(null)
  const [knownError, setKnownError] = useState("")
  const [checking, setChecking] = useState(false)
  const [dob, setDob] = useState("")
  const [email, setEmail] = useState("")
  const [phone, setPhone] = useState("")
  const [method, setMethod] = useState<Method>("cash")
  const [key, setKey] = useState(newRequestKey)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [sold, setSold] = useState<Sold | null>(null)
  const [upgradeNow, setUpgradeNow] = useState(false)
  const [upgraded, setUpgraded] = useState("")

  const loadCatalogue = useCallback(async () => {
    if (!vendorId) return
    setLoading(true); setPlanError(""); setPassError("")
    await Promise.all([
      membershipCall<{ plans: MembershipPlan[] }>(vendorId, "/membership-plans")
        .then(data => setPlans(data.plans.filter(p => p.is_active && !p.archived)))
        .catch(e => setPlanError(e instanceof Error ? e.message : "Could not load memberships.")),
      fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/passes`, { cache: "no-store" })
        .then(async response => {
          if (response.status === 404) return setPasses([])
          const data = await response.json()
          if (!response.ok) throw new Error(data?.error || "Could not load passes.")
          const rows: Pass[] = Array.isArray(data?.passes) ? data.passes : Array.isArray(data) ? data : []
          setPasses(rows.filter(p => p.is_active !== false))
        })
        .catch(e => setPassError(e instanceof Error ? e.message : "Could not load passes.")),
    ])
    setLoading(false)
  }, [vendorId])
  const loadSales = useCallback(async () => {
    if (!vendorId) return
    try { setSales((await membershipCall<{ sales: Sale[] }>(vendorId, "/desk-pass-sales")).sales ?? []) }
    catch { setSales([]) } // the list is a convenience; Transactions has every sale
  }, [vendorId])
  useEffect(() => { void loadCatalogue(); void loadSales() }, [loadCatalogue, loadSales])
  useEffect(() => {
    if (!socket) return
    const onSale = (payload: { vendorId?: number }) => { if (Number(payload?.vendorId) === Number(vendorId)) void loadSales() }
    socket.on("desk_sale", onSale)
    return () => { socket.off("desk_sale", onSale) }
  }, [socket, vendorId, loadSales])

  // What is already on file, so staff only ask for what's missing.
  const customerId = customer?.id ?? null
  useEffect(() => {
    setKnown(null); setKnownError(""); setDob(""); setEmail(""); setPhone("")
    if (!vendorId || !customerId) { setChecking(false); return }
    let active = true
    setChecking(true)
    membershipCall<{ customer: SaleCustomer; membership: ActiveMembership | null; renewal_starts: string | null }>(vendorId, `/memberships/customer?user_id=${customerId}`)
      .then(data => {
        if (!active || !data.customer) return
        setKnown(data); setDob(data.customer.dob || ""); setEmail(data.customer.email || "")
      })
      .catch(e => { if (active) setKnownError(e instanceof Error ? e.message : "Could not load the customer's details.") })
      .finally(() => { if (active) setChecking(false) })
    return () => { active = false }
  }, [vendorId, customerId])

  const touch = () => { setKey(newRequestKey()); setError("") }
  const choose = (next: Item) => { setItem(next); setSold(null); setUpgraded(""); touch() }
  const pick = (next: PickedCustomer | null) => { setCustomer(next); setSold(null); touch() }

  if (!vendorId) return <p className="p-4 text-sm">Select a cafe first.</p>
  if (!can("booking.manage")) return <p className="p-4 text-sm">You need booking access to sell passes and memberships.</p>

  const membership = item?.kind === "membership"
  const isNew = !!customer && !customer.id
  const needPhone = isNew || (membership && !!known && !known.customer.has_phone)
  const phoneValue = isNew ? customer?.phone || "" : phone
  const problems = {
    name: isNew && customer.name.trim().length < 2 ? "Enter the customer's name" : null,
    phone: needPhone ? phoneError(phoneValue) : null,
    dob: dobError(dob, membership && !known?.customer.has_dob),
    email: emailError(email, { required: false }),
  }
  const problem = problems.name || problems.phone || problems.dob || problems.email
  const renewing = membership && known?.renewal_starts

  const record = async () => {
    if (!item || !customer || problem || busy) return
    setBusy(true); setError("")
    try {
      let id = customer.id
      let name = customer.name.trim()
      if (!id) {
        const made = await createCustomer(vendorId, name, phoneValue)
        id = made.id; name = made.name
      }
      const body = {
        user_id: id, mode_of_payment: method, idempotency_key: key, expected_total: item.price,
        customer: { dob: dob || undefined, email: email.trim() || undefined, phone: needPhone && !isNew ? phoneValue : undefined },
      }
      if (membership) {
        const data = await membershipCall<{ demo?: boolean; email_to?: string | null; membership?: { starts_on: string; ends_on: string; collect: number; member_code?: string | null } }>(
          vendorId, "/memberships/sell", "POST", { ...body, plan_id: item.id })
        setSold(data.membership ? {
          title: `${name} is a ${item.name} member`, code: data.membership.member_code, email: data.email_to, collect: data.membership.collect,
          lines: [`Valid ${day(data.membership.starts_on)} to ${day(data.membership.ends_on)}`],
        } : { title: `Demo: ${item.name} membership for ${name}`, lines: ["Nothing is saved in the demo."], collect: item.price })
      } else {
        const data = await membershipCall<{ demo?: boolean; collect?: number; user_pass?: { pass_uid?: string | null; valid_to?: string | null } }>(
          vendorId, "/passes/sell", "POST", { ...body, cafe_pass_id: item.id })
        setSold({
          title: data.demo ? `Demo: ${item.name} for ${name}` : `${item.name} added for ${name}`, collect: data.collect ?? item.price,
          lines: data.demo ? ["Nothing is saved in the demo."] : [data.user_pass?.pass_uid ? `Pass ID ${data.user_pass.pass_uid}` : "", item.detail].filter(Boolean),
        })
      }
      setItem(null); setCustomer(null); setKey(newRequestKey())
      void loadSales()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not record the sale. Check today's sales before trying again.")
    } finally { setBusy(false) }
  }

  const renew = (member: ActiveMembership) => {
    const plan = plans.find(p => p.name === member.plan.name)
    setCustomer({ id: member.user_id, name: member.customer_name || "Member", phone: member.customer_phone })
    setItem(plan ? planItem(plan) : null); setSold(null); touch()
  }

  const tile = (entry: Item, extra?: string) => {
    const active = item?.kind === entry.kind && item.id === entry.id
    return <li key={`${entry.kind}-${entry.id}`}>
      <button type="button" aria-pressed={active} onClick={() => choose(entry)}
        className={`flex h-full w-full flex-col rounded-lg border p-3 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active ? "border-emerald-500 bg-emerald-500/10" : ""}`}>
        <span className="flex w-full items-baseline justify-between gap-2"><b className="text-sm">{entry.name}</b><span className="font-semibold tabular-nums">{inr(entry.price)}{extra && <span className="text-xs font-normal text-muted-foreground">{extra}</span>}</span></span>
        <span className="mt-1 text-xs text-muted-foreground">{entry.detail}</span>
      </button>
    </li>
  }
  const todayTotal = sales.reduce((sum, sale) => sum + sale.collect, 0)

  return <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_380px]">
    {upgradeNow && customer?.id && item && <UpgradeDialog vendorId={vendorId} userId={customer.id} name={customer.name} planId={item.id} onClose={() => setUpgradeNow(false)}
      onDone={message => { setUpgradeNow(false); setItem(null); setCustomer(null); setUpgraded(message); void loadSales() }} />}
    <div className="min-w-0 space-y-3">
      <FindMember vendorId={vendorId} onRenew={renew} onUpgraded={() => void loadSales()} />
      <section className="gaming-panel space-y-4 rounded-lg p-3 sm:p-4" aria-labelledby="sell-title">
        <header className="flex items-center justify-between gap-2">
          <h2 id="sell-title" className="text-base font-semibold">What are you selling?</h2>
          <Button variant="outline" size="sm" onClick={() => void loadCatalogue()} disabled={loading}><RefreshCw className="mr-1 h-3.5 w-3.5" />Refresh</Button>
        </header>
        {loading && !plans.length && !passes.length ? <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Loading…</p> : <>
          <div className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-sm font-medium"><Crown className="h-4 w-4" />Memberships</h3>
            {planError ? <p role="alert" className="text-xs text-amber-500">{planError}</p>
              : plans.length ? <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{plans.map(plan => tile(planItem(plan), plan.duration_days === 30 ? "/month" : `/${plan.duration_days} days`))}</ul>
              : <p className="text-xs text-muted-foreground">No memberships on sale.{can("passes.manage") && <> <a className="underline" href="/pass?view=plans">Set them up</a>.</>}</p>}
          </div>
          <div className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-sm font-medium"><Ticket className="h-4 w-4" />Prepaid passes</h3>
            {passError ? <p role="alert" className="text-xs text-amber-500">{passError}</p>
              : passes.length ? <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{passes.map(pass => tile(passItem(pass)))}</ul>
              : <p className="text-xs text-muted-foreground">No passes on sale.{can("passes.manage") && <> <a className="underline" href="/pass">Set them up</a>.</>}</p>}
          </div>
        </>}
      </section>
    </div>

    <aside className="gaming-panel space-y-3 rounded-lg p-3 sm:p-4" aria-labelledby="sale-title">
      <h2 id="sale-title" className="text-base font-semibold">Sale</h2>
      {upgraded && !item && <p role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-300">{upgraded}</p>}
      {sold && <div role="status" className="space-y-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm">
        <p className="font-semibold text-emerald-300">{sold.title}</p>
        {sold.code && <p className="py-1 font-mono text-2xl font-semibold tracking-wider">{sold.code}</p>}
        {sold.lines.map(line => <p key={line} className="text-xs">{line}</p>)}
        <p className="text-xs">Collect <b>{inr(sold.collect)}</b></p>
        {sold.code && <p className="text-xs text-muted-foreground">{sold.email ? `Emailing the membership card to ${sold.email}.` : "No email given, so share the Member ID with the customer now."}</p>}
      </div>}
      {!item ? <p className="text-sm text-muted-foreground">Choose a membership or pass to start a sale.</p> : <>
        <div className="rounded-lg border px-3 py-2 text-sm">
          <div className="flex justify-between gap-2"><b>{item.name}{membership ? " membership" : ""}</b><span className="font-semibold tabular-nums">{inr(item.price)}</span></div>
          <p className="text-xs text-muted-foreground">{item.detail}</p>
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-medium">Customer</h3>
          <CustomerPicker vendorId={vendorId} value={customer} onChange={pick} />
          {checking && <p role="status" className="text-xs text-muted-foreground">Checking details…</p>}
          {knownError && <p role="alert" className="text-xs text-amber-500">{knownError}</p>}
          {customer && !checking && <div className="grid grid-cols-2 gap-2">
            {needPhone && !isNew && <label className="col-span-2 text-xs font-medium">Phone<Input value={phone} inputMode="tel" maxLength={16} onChange={e => { setPhone(e.target.value); touch() }} className="mt-1 h-9" /></label>}
            <label className="text-xs font-medium">Date of birth{membership && !known?.customer.has_dob ? "" : " (optional)"}
              <Input type="date" value={dob} max={new Date().toISOString().slice(0, 10)} onChange={e => { setDob(e.target.value); touch() }} className="mt-1 h-9" aria-invalid={!!dob && !!problems.dob} />
            </label>
            <label className="text-xs font-medium">Email (optional)
              <Input type="email" value={email} maxLength={254} onChange={e => { setEmail(e.target.value); touch() }} className="mt-1 h-9" aria-invalid={!!problems.email} />
            </label>
            <p className="col-span-2 text-[11px] text-muted-foreground">
              {known?.customer.has_dob && !known.customer.dob ? "Date of birth is already on their Hash account. " : membership ? "Date of birth is used for the birthday month offer. " : ""}
              {known?.customer.has_email && !known.customer.email ? "Email is already on their Hash account." : membership ? "The Member ID and plan are sent to this email." : ""}
            </p>
          </div>}
          {renewing && <p className="text-xs text-blue-300"><Clock className="mr-1 inline h-3.5 w-3.5" />Already a {known?.membership?.plan.name || ""} member. The new one starts on {day(renewing)}.
            {known?.membership?.upgrades?.some(u => u.plan_id === item.id) && <> <button type="button" className="font-semibold underline" onClick={() => setUpgradeNow(true)}>Upgrade today instead</button></>}</p>}
        </div>
        <div className="flex gap-2" role="group" aria-label="Payment method">
          {METHODS.map(([value, label]) => <Button key={value} type="button" size="sm" className="flex-1" variant={method === value ? "default" : "outline"} aria-pressed={method === value} onClick={() => { setMethod(value); touch() }}>{label}</Button>)}
        </div>
        {customer && !checking && problem && <p className="text-xs text-amber-500">{problem}.</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button className="w-full" disabled={!customer || checking || !!problem || busy} onClick={() => void record()}>
          {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Recording…</> : `Record sale · ${inr(item.price)}`}
        </Button>
        <p className="text-[11px] text-muted-foreground">If your cafe adds GST on top, the saved bill shows it.</p>
      </>}
      <div className="border-t pt-3">
        <div className="mb-2 flex items-center justify-between text-sm"><h3 className="font-medium">Sold today</h3><span className="tabular-nums text-muted-foreground">{inr(todayTotal)}</span></div>
        {!sales.length ? <p className="text-xs text-muted-foreground">No passes or memberships sold yet today.</p>
          : <ul className="max-h-56 space-y-2 overflow-auto text-xs">{sales.map(sale => <li key={sale.id} className="rounded border p-2">
            <div className="flex justify-between gap-2 font-medium"><span className="truncate">{sale.customer_name}</span><span className="tabular-nums">{inr(sale.collect)}</span></div>
            <p className="text-muted-foreground">{sale.item_name || "Pass"}{sale.kind === "membership" ? " membership" : ""} · {timeOf(sale.created_at)} · {methodLabel(sale.mode_of_payment)}{sale.staff_name ? ` · ${sale.staff_name}` : ""}</p>
          </li>)}</ul>}
      </div>
    </aside>
  </div>
}
