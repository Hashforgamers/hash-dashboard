"use client"
// Move a member to a bigger plan: used by the Front Desk and the Members list.
import { useEffect, useState } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { inr } from "@/lib/meal-sale"
import { ActiveMembership, SaleCustomer, membershipCall, newRequestKey, saleProblem, upgradeText } from "@/lib/memberships"
import { SALE_MODES, SaleMode } from "./booking-membership"

export function UpgradeDialog({ vendorId, userId, name, planId, onClose, onDone }: {
  vendorId: number; userId: number; name: string
  /** Plan to start on, when staff already picked one. */
  planId?: number
  onClose: () => void; onDone: (message: string) => void
}) {
  const [data, setData] = useState<{ customer: SaleCustomer; membership: ActiveMembership | null } | null>(null)
  const [chosen, setChosen] = useState<number | null>(planId ?? null)
  const [mode, setMode] = useState<SaleMode>("cash")
  const [dob, setDob] = useState("")
  const [phone, setPhone] = useState("")
  const [key] = useState(newRequestKey)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => {
    let active = true
    membershipCall<{ customer: SaleCustomer; membership: ActiveMembership | null }>(vendorId, `/memberships/customer?user_id=${userId}`)
      .then(result => { if (active) setData(result) })
      .catch(e => { if (active) setError(e instanceof Error ? e.message : "Could not load the member.") })
    return () => { active = false }
  }, [vendorId, userId])

  const options = data?.membership?.upgrades ?? []
  const pick = options.find(o => o.plan_id === chosen) ?? options[0] ?? null
  const problem = data && pick ? saleProblem({ phone, dob, email: "", known: data.customer }) : null
  const save = async () => {
    if (!pick || problem || busy) return
    setBusy(true); setError("")
    try {
      // The plan is part of the key: a retry of the same upgrade is never charged twice.
      const result = await membershipCall<{ demo?: boolean; membership?: { collect: number } }>(vendorId, "/memberships/sell", "POST", {
        user_id: userId, plan_id: pick.plan_id, upgrade_from: pick.membership_id, expected_total: pick.price,
        mode_of_payment: mode, idempotency_key: `${key}-${pick.plan_id}`,
        customer: { dob: dob || undefined, phone: phone || undefined },
      })
      onDone(result.demo ? `Demo: ${name} would move to ${pick.plan_name}. Nothing is saved.`
        : `${name} is now on the ${pick.plan_name} plan. Collect ${inr(result.membership?.collect ?? pick.collect)} by ${SALE_MODES.find(m => m[0] === mode)?.[1]}.`)
    } catch (e) { setError(e instanceof Error ? e.message : "Could not upgrade."); setBusy(false) }
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose() }}>
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle>Upgrade {name}</DialogTitle>
        <DialogDescription>{data?.membership ? `${data.membership.plan.name} member now. Unused days come off the price, and the new plan starts today.` : "Unused days come off the price, and the new plan starts today."}</DialogDescription>
      </DialogHeader>
      {!data && !error && <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Loading…</p>}
      {data && !options.length && <p className="text-sm text-muted-foreground">There is no bigger plan on sale for this member.</p>}
      {pick && <form className="space-y-3" onSubmit={e => { e.preventDefault(); void save() }}>
        <div className="space-y-2" role="group" aria-label="New plan">
          {options.map(o => <button key={o.plan_id} type="button" aria-pressed={o.plan_id === pick.plan_id} disabled={busy} onClick={() => setChosen(o.plan_id)}
            className={`w-full rounded-lg border px-3 py-2 text-left ${o.plan_id === pick.plan_id ? "border-primary/50 bg-primary/10" : "hover:bg-muted/40"}`}>
            <span className="flex justify-between gap-2 text-sm font-medium"><span>{o.plan_name}</span><span className="tabular-nums">{inr(o.price)}</span></span>
            <span className="text-xs text-muted-foreground">{upgradeText(o)}</span>
          </button>)}
        </div>
        {!data?.customer.has_dob && <label className="block text-xs font-medium">Date of birth<Input type="date" value={dob} disabled={busy} max={new Date().toISOString().slice(0, 10)} onChange={e => setDob(e.target.value)} className="mt-1 h-9" /></label>}
        {!data?.customer.has_phone && <label className="block text-xs font-medium">Phone<Input value={phone} disabled={busy} inputMode="tel" maxLength={16} onChange={e => setPhone(e.target.value)} className="mt-1 h-9" /></label>}
        <div className="flex gap-2" role="group" aria-label="Payment method">
          {SALE_MODES.map(([value, label]) => <Button key={value} type="button" size="sm" className="flex-1" disabled={busy} variant={mode === value ? "default" : "outline"} aria-pressed={mode === value} onClick={() => setMode(value)}>{label}</Button>)}
        </div>
        {problem && <p className="text-xs text-amber-500">{problem}.</p>}
        <Button type="submit" className="w-full" disabled={busy || !!problem}>{busy ? "Upgrading…" : `Upgrade · collect ${inr(pick.collect)}`}</Button>
      </form>}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </DialogContent>
  </Dialog>
}
