"use client"
// Cafe memberships (e.g. Basic / Pro / Elite) and counter sales of memberships and passes.
// Plans live in the booking service; the desk applies a member's discount automatically.
import { useCallback, useEffect, useState } from "react"
import { Crown, Loader2, Pencil, Plus, ShoppingCart, Star } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useAccess } from "@/app/context/AccessContext"
import { cafeCall } from "@/lib/cafe-api"
import { BOOKING_URL } from "@/src/config/env"
import { creditAuthHeaders } from "@/lib/credit-auth"
import {
  Member, MembershipPlan, MembershipSettings, PlanDraft, blankPlan, freeTime, membershipCall, newRequestKey, planSummary,
} from "@/lib/memberships"

const METHODS = [["cash", "Cash"], ["upi", "UPI"], ["card", "Card"]] as const
type Method = (typeof METHODS)[number][0]
const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`
const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
const field = "mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"

/** Common three-tier set to start from; every number can be changed before saving. */
export const STARTER_PLANS: PlanDraft[] = [
  { name: "Basic", price: 199, duration_days: 30, pc_discount_percent: 5, console_discount_percent: 5, food_discount_percent: 5,
    free_offpeak_minutes: 0, perks: ["Birthday month offer"], is_featured: false },
  { name: "Pro", price: 499, duration_days: 30, pc_discount_percent: 10, console_discount_percent: 10, food_discount_percent: 10,
    free_offpeak_minutes: 30, perks: ["Priority room booking"], is_featured: true },
  { name: "Elite", price: 999, duration_days: 30, pc_discount_percent: 10, console_discount_percent: 10, food_discount_percent: 10,
    free_offpeak_minutes: 60, perks: ["Priority booking", "Event access"], is_featured: false },
]

type Gamer = { id: number; name: string; phone?: string | null; game_username?: string }

/** Pick an existing gamer, or add a walk-in with name and phone. */
function GamerPicker({ vendorId, value, onChange }: { vendorId: number; value: Gamer | null; onChange: (gamer: Gamer | null) => void }) {
  const [query, setQuery] = useState("")
  const [rows, setRows] = useState<Gamer[]>([])
  const [searching, setSearching] = useState(false)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [error, setError] = useState("")
  useEffect(() => {
    let active = true
    setRows([]); setError("")
    const q = query.trim()
    if (q.length < 2 && !/^\d+$/.test(q)) return
    setSearching(true)
    const timer = setTimeout(() => {
      cafeCall<Gamer[]>(`/${vendorId}/gamers?q=${encodeURIComponent(q)}`)
        .then(data => { if (active) setRows(Array.isArray(data) ? data : []) })
        .catch(e => { if (active) setError(e instanceof Error ? e.message : "Search failed") })
        .finally(() => { if (active) setSearching(false) })
    }, 300)
    return () => { active = false; clearTimeout(timer) }
  }, [query, vendorId])

  const add = async () => {
    setError("")
    try {
      const response = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/users`, {
        method: "POST", headers: creditAuthHeaders(), body: JSON.stringify({ name: name.trim(), phone: phone.trim() }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok || !data?.user?.id) throw new Error(data?.message || data?.error || "Could not add the customer.")
      onChange({ id: Number(data.user.id), name: data.user.name || name.trim(), phone: phone.trim() })
      setAdding(false)
    } catch (e) { setError(e instanceof Error ? e.message : "Could not add the customer.") }
  }

  if (value) return <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
    <span><b>{value.name}</b>{value.phone ? ` · ${value.phone}` : ""}</span>
    <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>Change</Button>
  </div>
  return <div className="space-y-2">
    {!adding ? <>
      <label className="block text-xs font-medium">Customer
        <Input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Search name, phone or Hash ID" className="mt-1 h-9" autoComplete="off" />
      </label>
      {searching && <p role="status" className="text-xs text-muted-foreground">Searching…</p>}
      {rows.length > 0 && <ul className="max-h-48 overflow-auto rounded-md border text-sm">
        {rows.map(row => <li key={row.id}><button type="button" className="flex w-full justify-between gap-2 px-3 py-2 text-left hover:bg-muted/40" onClick={() => onChange(row)}>
          <span className="font-medium">{row.name}</span><span className="text-xs text-muted-foreground">{row.phone || row.game_username}</span>
        </button></li>)}
      </ul>}
      <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={() => setAdding(true)}>New customer</Button>
    </> : <div className="grid grid-cols-2 gap-2">
      <label className="text-xs font-medium">Name<Input value={name} onChange={e => setName(e.target.value)} className="mt-1 h-9" /></label>
      <label className="text-xs font-medium">Phone<Input value={phone} inputMode="tel" onChange={e => setPhone(e.target.value)} className="mt-1 h-9" /></label>
      <div className="col-span-2 flex gap-2">
        <Button type="button" size="sm" disabled={!name.trim() || phone.replace(/\D/g, "").length < 10} onClick={() => void add()}>Add customer</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(false)}>Search instead</Button>
      </div>
    </div>}
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
  </div>
}

export type SellItem = { kind: "membership" | "pass"; id: number; name: string; price: number; detail?: string }

/** Sell a membership or a prepaid pass at the counter for cash, UPI or card. */
export function SellDialog({ vendorId, item, onClose, onSold }: { vendorId: number; item: SellItem | null; onClose: () => void; onSold?: () => void }) {
  const [gamer, setGamer] = useState<Gamer | null>(null)
  const [method, setMethod] = useState<Method>("cash")
  const [key, setKey] = useState(newRequestKey)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [done, setDone] = useState("")
  useEffect(() => { setGamer(null); setMethod("cash"); setKey(newRequestKey()); setError(""); setDone("") }, [item])
  if (!item) return null
  const sell = async () => {
    if (!gamer || busy) return
    setBusy(true); setError("")
    try {
      const body = { user_id: gamer.id, mode_of_payment: method, idempotency_key: key, expected_total: item.price }
      if (item.kind === "membership") {
        const data = await membershipCall<{ membership: { starts_on: string; ends_on: string; collect: number } }>(vendorId, "/memberships/sell", "POST", { ...body, plan_id: item.id })
        setDone(`${gamer.name} is a ${item.name} member from ${day(data.membership.starts_on)} to ${day(data.membership.ends_on)}. Collect ${inr(data.membership.collect)}.`)
      } else {
        const data = await membershipCall<{ collect?: number; user_pass: { pass_uid?: string | null; remaining_hours?: number | null } }>(vendorId, "/passes/sell", "POST", { ...body, cafe_pass_id: item.id })
        setDone(`${item.name} added for ${gamer.name}${data.user_pass?.pass_uid ? ` (pass ${data.user_pass.pass_uid})` : ""}. Collect ${inr(data.collect ?? item.price)}.`)
      }
      onSold?.()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not record the sale. Nothing was charged.")
    } finally { setBusy(false) }
  }
  return <Dialog open onOpenChange={open => { if (!open) onClose() }}>
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle>Sell {item.name}</DialogTitle>
        <DialogDescription>{inr(item.price)}{item.detail ? ` · ${item.detail}` : ""}</DialogDescription>
      </DialogHeader>
      {done ? <div className="space-y-3"><p role="status" className="text-sm text-emerald-400">{done}</p><Button className="w-full" onClick={onClose}>Done</Button></div> : <div className="space-y-3">
        <GamerPicker vendorId={vendorId} value={gamer} onChange={g => { setGamer(g); setKey(newRequestKey()) }} />
        <div className="flex gap-2" role="group" aria-label="Payment method">
          {METHODS.map(([value, label]) => <Button key={value} type="button" size="sm" className="flex-1" variant={method === value ? "default" : "outline"} aria-pressed={method === value} onClick={() => { setMethod(value); setKey(newRequestKey()) }}>{label}</Button>)}
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button className="w-full" disabled={!gamer || busy} onClick={() => void sell()}>
          {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Recording…</> : `Record sale · ${inr(item.price)}`}
        </Button>
      </div>}
    </DialogContent>
  </Dialog>
}

function PlanForm({ initial, onCancel, onSave, saving }: { initial: PlanDraft; onCancel: () => void; onSave: (plan: PlanDraft) => void; saving: boolean }) {
  const [plan, setPlan] = useState<PlanDraft>(initial)
  const [perks, setPerks] = useState(initial.perks.join("\n"))
  const num = (key: keyof PlanDraft, label: string, hint?: string) => <label className="text-xs font-medium">{label}
    <input type="number" min={0} className={field} value={String(plan[key] ?? "")} onChange={e => setPlan({ ...plan, [key]: e.target.value === "" ? 0 : Number(e.target.value) })} />
    {hint && <span className="text-[11px] text-muted-foreground">{hint}</span>}
  </label>
  return <form className="space-y-3" onSubmit={e => { e.preventDefault(); onSave({ ...plan, perks: perks.split("\n").map(p => p.trim()).filter(Boolean) }) }}>
    <div className="grid grid-cols-2 gap-3">
      <label className="text-xs font-medium">Name<input className={field} value={plan.name} maxLength={60} onChange={e => setPlan({ ...plan, name: e.target.value })} /></label>
      {num("price", "Price (₹)")}
      {num("duration_days", "Days valid", "30 = monthly")}
      {num("free_offpeak_minutes", "Free off-peak PC minutes", "per membership period")}
      {num("pc_discount_percent", "% off PC")}
      {num("console_discount_percent", "% off consoles & rooms")}
      {num("food_discount_percent", "% off food & drinks")}
      <label className="flex items-end gap-2 pb-2 text-xs font-medium"><input type="checkbox" checked={plan.is_featured} onChange={e => setPlan({ ...plan, is_featured: e.target.checked })} />Mark as recommended</label>
    </div>
    <label className="block text-xs font-medium">Perks (one per line, shown to staff)
      <textarea className="mt-1 min-h-[70px] w-full rounded-md border bg-background p-2 text-sm" value={perks} onChange={e => setPerks(e.target.value)} placeholder={"Birthday month offer\nPriority booking"} />
    </label>
    <p className="text-[11px] text-muted-foreground">{planSummary(plan)}. Perks are reminders for staff; the discounts and free minutes apply automatically when you bill a member.</p>
    <div className="flex gap-2"><Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save plan"}</Button><Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button></div>
  </form>
}

export function MembershipsSection({ vendorId }: { vendorId: number | null }) {
  const { can } = useAccess()
  const manage = can("passes.manage")
  const [plans, setPlans] = useState<MembershipPlan[]>([])
  const [settings, setSettings] = useState<MembershipSettings | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [status, setStatus] = useState("")
  const [editing, setEditing] = useState<{ plan: PlanDraft; id?: number; revision?: number } | null>(null)
  const [saving, setSaving] = useState(false)
  const [selling, setSelling] = useState<SellItem | null>(null)
  const [showArchived, setShowArchived] = useState(false)

  const load = useCallback(async () => {
    if (!vendorId) return
    setLoading(true)
    try {
      const [planData, memberData] = await Promise.all([
        membershipCall<{ plans: MembershipPlan[]; settings: MembershipSettings }>(vendorId, "/membership-plans"),
        membershipCall<{ members: Member[] }>(vendorId, "/members"),
      ])
      setPlans(planData.plans); setSettings(planData.settings); setMembers(memberData.members); setError("")
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load memberships.") }
    finally { setLoading(false) }
  }, [vendorId])
  useEffect(() => { void load() }, [load])

  const save = async (plan: PlanDraft) => {
    if (!vendorId || !editing) return
    setSaving(true); setStatus("")
    try {
      if (editing.id) await membershipCall(vendorId, `/membership-plans/${editing.id}`, "PUT", { ...plan, revision: editing.revision })
      else await membershipCall(vendorId, "/membership-plans", "POST", plan)
      setEditing(null); setStatus(editing.id ? "Plan saved. Existing members keep what they bought." : "Plan created and on sale.")
      await load()
    } catch (e) { setStatus(e instanceof Error ? e.message : "Could not save the plan.") }
    finally { setSaving(false) }
  }
  const maintain = async (plan: MembershipPlan, changes: { is_active?: boolean; archived?: boolean }) => {
    if (!vendorId) return
    try { await membershipCall(vendorId, `/membership-plans/${plan.id}`, "PATCH", { ...changes, revision: plan.revision }); await load() }
    catch (e) { setStatus(e instanceof Error ? e.message : "Could not update the plan.") }
  }
  const addStarters = async () => {
    if (!vendorId) return
    setSaving(true); setStatus("")
    try {
      for (const plan of STARTER_PLANS) await membershipCall(vendorId, "/membership-plans", "POST", plan)
      setStatus("Basic, Pro and Elite added. Edit any of them to match your prices.")
      await load()
    } catch (e) { setStatus(e instanceof Error ? e.message : "Could not add the plans.") }
    finally { setSaving(false) }
  }
  const saveSettings = async (next: MembershipSettings) => {
    if (!vendorId) return
    try { const data = await membershipCall<{ settings: MembershipSettings }>(vendorId, "/membership-settings", "PUT", next); setSettings(data.settings); setStatus("Off-peak hours saved.") }
    catch (e) { setStatus(e instanceof Error ? e.message : "Could not save off-peak hours.") }
  }

  if (!vendorId) return null
  const visible = plans.filter(plan => showArchived || !plan.archived)
  const activeMembers = members.filter(m => m.status !== "expired")
  return <section className="space-y-4" aria-labelledby="memberships-title">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 id="memberships-title" className="t-section-title flex items-center gap-2 text-foreground"><Crown className="h-4 w-4" />Memberships</h2>
        <p className="text-xs text-muted-foreground">Monthly plans. Members get their discounts and free off-peak PC time automatically when you bill them.</p>
      </div>
      {manage && <div className="flex gap-2">
        {plans.some(p => p.archived) && <Button variant="outline" size="sm" onClick={() => setShowArchived(!showArchived)}>{showArchived ? "Hide archived" : "Show archived"}</Button>}
        <Button size="sm" onClick={() => { setEditing({ plan: blankPlan() }); setStatus("") }}><Plus className="mr-1 h-4 w-4" />New plan</Button>
      </div>}
    </header>
    {error && <p role="alert" className="rounded border border-amber-500/40 p-3 text-sm">{error} <Button variant="ghost" size="sm" onClick={() => void load()}>Retry</Button></p>}
    {status && <p role="status" className="text-sm text-emerald-400">{status}</p>}
    {editing && <div className="gaming-panel rounded-xl border p-4"><PlanForm initial={editing.plan} saving={saving} onCancel={() => setEditing(null)} onSave={plan => void save(plan)} /></div>}
    {loading && !plans.length ? <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Loading memberships…</p>
      : !plans.length && !error ? <div className="gaming-panel rounded-xl border border-dashed p-4 text-sm">
        <p>No membership plans yet.</p>
        {manage && <Button className="mt-2" size="sm" variant="outline" disabled={saving} onClick={() => void addStarters()}>Start with Basic, Pro and Elite</Button>}
      </div>
      : <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {visible.map(plan => <article key={plan.id} className={`gaming-panel flex flex-col rounded-xl border p-4 ${plan.is_featured ? "border-emerald-500/50" : ""} ${!plan.is_active ? "opacity-60" : ""}`}>
          <div className="flex items-start justify-between gap-2">
            <h3 className="t-body-strong flex items-center gap-1.5 text-foreground">{plan.name}{plan.is_featured && <Star className="h-3.5 w-3.5 text-emerald-400" aria-label="Recommended" />}</h3>
            <span className="text-lg font-semibold tabular-nums">{inr(plan.price)}<span className="text-xs font-normal text-muted-foreground">/{plan.duration_days === 30 ? "month" : `${plan.duration_days} days`}</span></span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{planSummary(plan)}</p>
          {plan.perks.length > 0 && <ul className="mt-2 list-disc pl-4 text-xs">{plan.perks.map(perk => <li key={perk}>{perk}</li>)}</ul>}
          <p className="mt-2 text-[11px] text-muted-foreground">{plan.archived ? "Archived" : plan.is_active ? "On sale" : "Not on sale"}</p>
          <div className="mt-auto flex flex-wrap gap-2 pt-3">
            {plan.is_active && !plan.archived && <Button size="sm" onClick={() => setSelling({ kind: "membership", id: plan.id, name: `${plan.name} membership`, price: plan.price, detail: planSummary(plan) })}><ShoppingCart className="mr-1 h-3.5 w-3.5" />Sell</Button>}
            {manage && !plan.archived && <Button size="sm" variant="outline" onClick={() => { const { id, revision, is_active: _a, archived: _b, sort_order: _c, ...draft } = plan; setEditing({ plan: draft, id, revision }) }}><Pencil className="mr-1 h-3.5 w-3.5" />Edit</Button>}
            {manage && !plan.archived && <Button size="sm" variant="ghost" onClick={() => void maintain(plan, { is_active: !plan.is_active })}>{plan.is_active ? "Stop selling" : "Sell again"}</Button>}
            {manage && <Button size="sm" variant="ghost" onClick={() => void maintain(plan, { archived: !plan.archived })}>{plan.archived ? "Restore" : "Archive"}</Button>}
          </div>
        </article>)}
      </div>}

    {settings && <OffPeakSettings settings={settings} disabled={!manage} onSave={next => void saveSettings(next)} />}

    <div className="gaming-panel overflow-hidden rounded-xl border">
      <div className="flex items-center justify-between border-b px-4 py-2.5"><h3 className="text-sm font-medium">Members</h3><span className="text-xs text-muted-foreground">{activeMembers.length} current</span></div>
      {!members.length ? <p className="p-4 text-sm text-muted-foreground">No members yet. Use Sell on a plan.</p>
        : <div className="max-h-80 overflow-auto"><table className="w-full min-w-[560px] text-left text-sm">
          <thead className="sticky top-0 bg-background text-xs text-muted-foreground"><tr><th className="px-4 py-2">Member</th><th className="px-4 py-2">Plan</th><th className="px-4 py-2">Valid</th><th className="px-4 py-2 text-right">Paid</th></tr></thead>
          <tbody>{members.map(m => <tr key={m.id} className="border-t">
            <td className="px-4 py-2"><div className="font-medium">{m.customer_name || `Gamer #${m.user_id}`}</div><div className="text-xs text-muted-foreground">{m.phone || ""}</div></td>
            <td className="px-4 py-2">{m.plan_name}</td>
            <td className="px-4 py-2 text-xs">{day(m.starts_on)} – {day(m.ends_on)}<span className={`ml-2 rounded px-1.5 py-0.5 ${m.status === "active" ? "bg-emerald-500/15 text-emerald-300" : m.status === "upcoming" ? "bg-sky-500/15 text-sky-300" : "bg-muted text-muted-foreground"}`}>{m.status === "active" ? "Active" : m.status === "upcoming" ? "Renewal" : "Expired"}</span></td>
            <td className="px-4 py-2 text-right tabular-nums">{inr(m.price)}<div className="text-xs text-muted-foreground">{m.mode_of_payment.toUpperCase()}{m.staff_name ? ` · ${m.staff_name}` : ""}</div></td>
          </tr>)}</tbody>
        </table></div>}
    </div>
    <SellDialog vendorId={vendorId} item={selling} onClose={() => setSelling(null)} onSold={() => void load()} />
  </section>
}

function OffPeakSettings({ settings, disabled, onSave }: { settings: MembershipSettings; disabled: boolean; onSave: (next: MembershipSettings) => void }) {
  const [draft, setDraft] = useState(settings)
  useEffect(() => setDraft(settings), [settings])
  const changed = JSON.stringify(draft) !== JSON.stringify(settings)
  return <div className="gaming-panel flex flex-wrap items-end gap-3 rounded-xl border p-4 text-sm">
    <div className="min-w-[180px] flex-1"><p className="font-medium">Off-peak hours</p><p className="text-xs text-muted-foreground">Free member PC minutes only count inside these hours.</p></div>
    <label className="text-xs font-medium">From<input type="time" disabled={disabled} className={field} value={draft.offpeak_start} onChange={e => setDraft({ ...draft, offpeak_start: e.target.value })} /></label>
    <label className="text-xs font-medium">To<input type="time" disabled={disabled} className={field} value={draft.offpeak_end} onChange={e => setDraft({ ...draft, offpeak_end: e.target.value })} /></label>
    <label className="flex items-center gap-2 pb-2 text-xs font-medium"><input type="checkbox" disabled={disabled} checked={draft.offpeak_weekdays_only} onChange={e => setDraft({ ...draft, offpeak_weekdays_only: e.target.checked })} />Weekdays only</label>
    {!disabled && <Button size="sm" variant="outline" disabled={!changed} onClick={() => onSave(draft)}>Save hours</Button>}
  </div>
}
