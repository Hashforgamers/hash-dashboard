"use client"
// Cafe memberships (e.g. Basic / Pro / Elite): setting up plans, and the member list.
// Selling happens at the Front Desk (desk-pass-sale.tsx).
import { useCallback, useEffect, useState } from "react"
import { ArrowUpCircle, Cake, Loader2, Mail, Pencil, Plus, Star } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useAccess } from "@/app/context/AccessContext"
import { emailError } from "@/lib/validation"
import {
  Member, MembershipPlan, MembershipSettings, PlanDraft, birthdayText, blankPlan, dobError, membershipCall, planSummary,
} from "@/lib/memberships"
import { UpgradeDialog } from "./membership-upgrade"

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`
const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
const field = "mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"

/** Common three-tier set to start from; every number can be changed before saving. */
export const STARTER_PLANS: PlanDraft[] = [
  { name: "Basic", price: 199, duration_days: 30, pc_discount_percent: 5, console_discount_percent: 5, food_discount_percent: 5, birthday_discount_percent: 0,
    free_offpeak_minutes: 0, perks: ["Birthday month offer"], is_featured: false },
  { name: "Pro", price: 499, duration_days: 30, pc_discount_percent: 10, console_discount_percent: 10, food_discount_percent: 10, birthday_discount_percent: 0,
    free_offpeak_minutes: 30, perks: ["Priority room booking"], is_featured: true },
  { name: "Elite", price: 999, duration_days: 30, pc_discount_percent: 10, console_discount_percent: 10, food_discount_percent: 10, birthday_discount_percent: 0,
    free_offpeak_minutes: 60, perks: ["Priority booking", "Event access"], is_featured: false },
]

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
      {num("birthday_discount_percent", "% off gaming in birthday month", "0 = no birthday offer")}
      <label className="flex items-end gap-2 pb-2 text-xs font-medium"><input type="checkbox" checked={plan.is_featured} onChange={e => setPlan({ ...plan, is_featured: e.target.checked })} />Mark as recommended</label>
    </div>
    <label className="block text-xs font-medium">Perks (one per line, shown to staff)
      <textarea className="mt-1 min-h-[70px] w-full rounded-md border bg-background p-2 text-sm" value={perks} onChange={e => setPerks(e.target.value)} placeholder={"Birthday month offer\nPriority booking"} />
    </label>
    <p className="text-[11px] text-muted-foreground">{planSummary(plan)}. Perks are reminders for staff; the discounts, birthday offer and free minutes apply automatically when you bill a member.</p>
    <div className="flex gap-2"><Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save plan"}</Button><Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button></div>
  </form>
}

export function MembershipPlansSection({ vendorId }: { vendorId: number | null }) {
  const { can } = useAccess()
  const manage = can("passes.manage")
  const [plans, setPlans] = useState<MembershipPlan[]>([])
  const [settings, setSettings] = useState<MembershipSettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [status, setStatus] = useState("")
  const [editing, setEditing] = useState<{ plan: PlanDraft; id?: number; revision?: number } | null>(null)
  const [saving, setSaving] = useState(false)
  const [showArchived, setShowArchived] = useState(false)

  const load = useCallback(async () => {
    if (!vendorId) return
    setLoading(true)
    try {
      const data = await membershipCall<{ plans: MembershipPlan[]; settings: MembershipSettings }>(vendorId, "/membership-plans")
      setPlans(data.plans); setSettings(data.settings); setError("")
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
  return <section className="space-y-4" aria-labelledby="memberships-title">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 id="memberships-title" className="sr-only">Membership plans</h2>
        <p className="text-xs text-muted-foreground">Sold at the Front Desk. Members get their discounts and free off-peak PC time automatically when you bill them.</p>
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
            {manage && !plan.archived && <Button size="sm" variant="outline" onClick={() => { const { id, revision, is_active: _a, archived: _b, sort_order: _c, ...draft } = plan; setEditing({ plan: draft, id, revision }) }}><Pencil className="mr-1 h-3.5 w-3.5" />Edit</Button>}
            {manage && !plan.archived && <Button size="sm" variant="ghost" onClick={() => void maintain(plan, { is_active: !plan.is_active })}>{plan.is_active ? "Stop selling" : "Sell again"}</Button>}
            {manage && <Button size="sm" variant="ghost" onClick={() => void maintain(plan, { archived: !plan.archived })}>{plan.archived ? "Restore" : "Archive"}</Button>}
          </div>
        </article>)}
      </div>}

    {settings && <OffPeakSettings settings={settings} disabled={!manage} onSave={next => void saveSettings(next)} />}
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

/** Everyone with a current membership (and those that ended in the last week). */
export function MembersSection({ vendorId }: { vendorId: number | null }) {
  const [members, setMembers] = useState<Member[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [status, setStatus] = useState("")
  const [query, setQuery] = useState("")
  const [editing, setEditing] = useState<Member | null>(null)
  const [sending, setSending] = useState<number | null>(null)
  const [upgrading, setUpgrading] = useState<Member | null>(null)

  const load = useCallback(async () => {
    if (!vendorId) return
    setLoading(true)
    try { setMembers((await membershipCall<{ members: Member[] }>(vendorId, "/members")).members ?? []); setError("") }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load members.") }
    finally { setLoading(false) }
  }, [vendorId])
  useEffect(() => { void load() }, [load])

  const emailCard = async (member: Member) => {
    if (!vendorId || sending) return
    setSending(member.id); setStatus(""); setError("")
    try {
      const data = await membershipCall<{ email_to?: string }>(vendorId, `/memberships/${member.id}/email`, "POST", {})
      setStatus(`Emailing the membership card to ${data.email_to || member.customer_name}.`)
    } catch (e) { setError(e instanceof Error ? e.message : "Could not send the email.") }
    finally { setSending(null) }
  }

  if (!vendorId) return null
  const q = query.trim().toLowerCase()
  const digits = q.replace(/\D/g, "")
  const shown = members.filter(m => !q || [m.customer_name, m.member_code, m.plan_name].some(v => (v || "").toLowerCase().includes(q)) || (digits.length > 2 && (m.phone || "").includes(digits)))
  const current = members.filter(m => m.status === "active").length
  const missing = new Set(members.filter(m => !m.birthday && m.status !== "expired").map(m => m.user_id)).size
  return <section className="space-y-3" aria-label="Members">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Input value={query} onChange={e => setQuery(e.target.value)} placeholder="Name, phone or Member ID" aria-label="Search members" className="h-9 max-w-xs" />
      <p className="text-xs text-muted-foreground">{current} active{missing ? ` · ${missing} without a birth date` : ""}</p>
    </div>
    {error && <p role="alert" className="rounded border border-amber-500/40 p-3 text-sm">{error} <Button variant="ghost" size="sm" onClick={() => void load()}>Reload</Button></p>}
    {status && <p role="status" className="text-sm text-emerald-400">{status}</p>}
    <div className="gaming-panel overflow-hidden rounded-xl border">
      {loading && !members.length ? <p role="status" className="flex items-center gap-2 p-4 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Loading members…</p>
        : !shown.length ? <p className="p-4 text-sm text-muted-foreground">{members.length ? "No member matches that search." : <>No members yet. Sell a membership from the <a className="underline" href="/dashboard?tab=passes">Front Desk</a>.</>}</p>
        : <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm">
          <thead className="text-xs text-muted-foreground"><tr><th className="px-4 py-2">Member</th><th className="px-4 py-2">Member ID</th><th className="px-4 py-2">Plan</th><th className="px-4 py-2">Valid</th><th className="px-4 py-2">Birthday</th><th className="px-4 py-2 text-right">Paid</th><th className="px-4 py-2"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{shown.map(m => <tr key={m.id} className="border-t">
            <td className="px-4 py-2"><div className="font-medium">{m.customer_name || `Gamer #${m.user_id}`}</div><div className="text-xs text-muted-foreground">{m.phone || "No phone"}</div></td>
            <td className="whitespace-nowrap px-4 py-2 font-mono text-xs">{m.member_code || "—"}</td>
            <td className="px-4 py-2">{m.plan_name}</td>
            <td className="px-4 py-2 text-xs">{day(m.starts_on)} – {day(m.ends_on)}<span className={`ml-2 rounded px-1.5 py-0.5 ${m.status === "active" ? "bg-emerald-500/15 text-emerald-300" : m.status === "upcoming" ? "bg-blue-500/15 text-blue-300" : "bg-muted text-muted-foreground"}`}>{m.status === "active" ? "Active" : m.status === "upcoming" ? "Renewal" : "Expired"}</span></td>
            <td className="whitespace-nowrap px-4 py-2 text-xs">{m.birthday ? <span className={m.birthday_month ? "font-medium text-amber-300" : ""}>{m.birthday_month && <Cake className="mr-1 inline h-3.5 w-3.5" />}{birthdayText(m.birthday)}</span>
              : <Button size="sm" variant="outline" className="h-7 text-xs text-amber-400" onClick={() => setEditing(m)}>Add birth date</Button>}</td>
            <td className="px-4 py-2 text-right tabular-nums">{inr(m.price)}<div className="text-xs text-muted-foreground">{m.mode_of_payment.toUpperCase()}{m.staff_name ? ` · ${m.staff_name}` : ""}</div></td>
            <td className="whitespace-nowrap px-4 py-2 text-right">
              {m.status === "active" && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => { setStatus(""); setUpgrading(m) }}><ArrowUpCircle className="mr-1 h-3.5 w-3.5" />Upgrade</Button>}
              {m.has_email && m.status !== "expired" && <Button size="sm" variant="ghost" className="h-7 px-2" disabled={sending === m.id} aria-label={`Email membership card to ${m.customer_name}`} title="Email membership card" onClick={() => void emailCard(m)}><Mail className="h-3.5 w-3.5" /></Button>}
              <Button size="sm" variant="ghost" className="h-7 px-2" aria-label={`Edit ${m.customer_name}'s details`} title="Edit details" onClick={() => setEditing(m)}><Pencil className="h-3.5 w-3.5" /></Button>
            </td>
          </tr>)}</tbody>
        </table></div>}
    </div>
    {upgrading && <UpgradeDialog vendorId={vendorId} userId={upgrading.user_id} name={upgrading.customer_name || "Member"} onClose={() => setUpgrading(null)}
      onDone={message => { setUpgrading(null); setStatus(message); void load() }} />}
    {editing && <MemberDetailsDialog vendorId={vendorId} member={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setStatus("Details saved."); void load() }} />}
  </section>
}

function MemberDetailsDialog({ vendorId, member, onClose, onSaved }: { vendorId: number; member: Member; onClose: () => void; onSaved: () => void }) {
  const [dob, setDob] = useState("")
  const [email, setEmail] = useState("")
  const [phone, setPhone] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const problem = dobError(dob, false) || emailError(email, { required: false })
  const save = async () => {
    setBusy(true); setError("")
    try {
      await membershipCall(vendorId, `/members/${member.user_id}/details`, "PUT", { dob: dob || undefined, email: email.trim() || undefined, phone: phone.trim() || undefined })
      onSaved()
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save."); setBusy(false) }
  }
  return <Dialog open onOpenChange={open => { if (!open) onClose() }}>
    <DialogContent className="max-w-md">
      <DialogHeader><DialogTitle>{member.customer_name}</DialogTitle><DialogDescription>{member.member_code || member.plan_name}. Fill in only what you want to add or change.</DialogDescription></DialogHeader>
      <form className="space-y-3" onSubmit={e => { e.preventDefault(); void save() }}>
        <label className="block text-xs font-medium">Date of birth<Input type="date" value={dob} max={new Date().toISOString().slice(0, 10)} onChange={e => setDob(e.target.value)} className="mt-1 h-9" /></label>
        <label className="block text-xs font-medium">Phone<Input value={phone} inputMode="tel" maxLength={16} placeholder={member.phone || ""} onChange={e => setPhone(e.target.value)} className="mt-1 h-9" /></label>
        <label className="block text-xs font-medium">Email<Input type="email" value={email} maxLength={254} placeholder={member.has_email ? "Already saved" : ""} onChange={e => setEmail(e.target.value)} className="mt-1 h-9" /></label>
        {(error || problem) && <p role="alert" className="text-xs text-destructive">{error || problem}</p>}
        <Button type="submit" className="w-full" disabled={busy || !!problem || !(dob || email.trim() || phone.trim())}>{busy ? "Saving…" : "Save details"}</Button>
      </form>
    </DialogContent>
  </Dialog>
}
