"use client"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { BOOKING_URL } from "@/src/config/env"
import { creditAuthHeaders } from "@/lib/credit-auth"
import { cn } from "@/lib/utils"
import { SettingBlock } from "./session-timing-link"

const MAX_ROUND_OFF = 10 // minutes; the server refuses more

/** Settings > Session Timing: charge for play past the booked end, and round off a few minutes of it. Saves on click. */
export function ExtraTimeSettings({ vendorId, canEdit }: { vendorId: number | null; canEdit: boolean }) {
  // null until the cafe's own choice has loaded, so neither button looks chosen by mistake.
  const [charge, setCharge] = useState<boolean | null>(null)
  const [ready, setReady] = useState(true)
  // Most extra minutes staff may round off; 0 = off.
  const [roundOff, setRoundOff] = useState(0)
  const [roundOffReady, setRoundOffReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!vendorId) return
    const abort = new AbortController()
    setCharge(null); setError("")
    fetch(`${BOOKING_URL}/api/vendor/${vendorId}/extra-time/settings`, { headers: creditAuthHeaders(), cache: "no-store", signal: abort.signal })
      .then(async response => {
        const data = await response.json().catch(() => ({}))
        if (!response.ok || !data.success) throw Error(data.message || "Could not load this setting.")
        setCharge(data.settings.charge_extra_time !== false); setReady(data.schema_ready !== false)
        setRoundOff(Number(data.settings.round_off_minutes || 0)); setRoundOffReady(data.round_off_ready === true)
      })
      .catch(e => { if (!abort.signal.aborted) setError(e.message) })
    return () => abort.abort()
  }, [vendorId])

  async function save(change: { charge_extra_time: boolean } | { round_off_minutes: number }, done: string) {
    if (!vendorId) return
    setSaving(true); setError("")
    try {
      const response = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/extra-time/settings`, {
        method: "PUT", headers: creditAuthHeaders(), body: JSON.stringify(change),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok || !data.success) throw Error(data.message || "Could not save this setting.")
      setCharge(data.settings.charge_extra_time !== false)
      setRoundOff(Number(data.settings.round_off_minutes || 0))
      toast.success(done)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save this setting.")
    } finally {
      setSaving(false)
    }
  }

  const choose = (next: boolean) => {
    if (next !== charge) void save({ charge_extra_time: next }, next ? "Extra time will be charged" : "Extra time will not be charged")
  }
  const chooseRoundOff = (minutes: number) => {
    if (minutes !== roundOff) void save({ round_off_minutes: minutes }, minutes ? `Staff can round off up to ${minutes} min` : "Round off is switched off")
  }
  const choiceClass = (active: boolean) => cn("rounded-md border px-4 py-1.5 text-sm transition-colors disabled:opacity-50",
    active ? "border-primary bg-primary/15 text-primary" : "border-border hover:bg-muted")
  const roundOffLocked = !canEdit || !ready || !roundOffReady || saving || charge === null

  return (
    <Card className="account-panel">
      <CardHeader className="pb-3">
        <CardTitle className="account-section-title">Playing past the booked end</CardTitle>
        <CardDescription>What happens when a gamer keeps playing after their booked time. Example: booked 1 hour and played 2 hours, so 1 hour is extra.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!ready && <p role="status" className="rounded-md border border-border bg-muted/30 p-3 text-sm text-muted-foreground">Needs a booking database update before it can be changed. Extra time is charged meanwhile.</p>}
        {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
        <SettingBlock id="extra-time" title="Charge extra time">
          <div className="flex gap-1.5" role="radiogroup" aria-label="Charge extra time">
            {[true, false].map(value => (
              <button key={String(value)} type="button" role="radio" aria-checked={charge === value} disabled={!canEdit || !ready || saving || charge === null}
                onClick={() => choose(value)}
                className={choiceClass(charge === value)}>
                {value ? "Yes" : "No"}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {charge === false
              ? "Extra time shows on the bill at ₹0. Time that staff or the gamer add on purpose is still charged."
              : "Extra time is added to the bill at your rate card or slot price."}
          </p>
        </SettingBlock>
        {charge !== false && (
          <SettingBlock id="round-off" title="Round off extra time">
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="flex gap-1.5" role="radiogroup" aria-label="Round off extra time">
                {[true, false].map(on => (
                  <button key={String(on)} type="button" role="radio" aria-checked={charge !== null && (roundOff > 0) === on} disabled={roundOffLocked}
                    onClick={() => chooseRoundOff(on ? roundOff || 5 : 0)} className={choiceClass(charge !== null && (roundOff > 0) === on)}>
                    {on ? "On" : "Off"}
                  </button>
                ))}
              </div>
              {roundOff > 0 && (
                <label className="ml-2 flex items-center gap-2 text-sm text-muted-foreground">
                  Up to
                  <select value={roundOff} disabled={roundOffLocked} onChange={e => chooseRoundOff(Number(e.target.value))}
                    className="h-8 rounded-md border border-border bg-background px-2 text-sm tabular-nums text-foreground disabled:opacity-50">
                    {Array.from({ length: MAX_ROUND_OFF }, (_, i) => i + 1).map(m => <option key={m} value={m}>{m} min</option>)}
                  </select>
                </label>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {charge !== null && ready && !roundOffReady
                ? "Needs a booking database update before it can be switched on."
                : roundOff > 0
                  ? `When extra time is ${roundOff} min or less, staff see a Round off button on the End session bill. They choose each time; if they skip it, the extra time is charged.`
                  : "Let staff leave a few extra minutes uncharged when they end a session, up to 10 min."}
            </p>
          </SettingBlock>
        )}
        {!canEdit && <p className="text-xs text-muted-foreground">Only the owner, or staff with account access, can change this.</p>}
      </CardContent>
    </Card>
  )
}
