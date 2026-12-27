"use client"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { BOOKING_URL } from "@/src/config/env"
import { creditAuthHeaders } from "@/lib/credit-auth"
import { cn } from "@/lib/utils"
import { SettingBlock } from "./session-timing-link"

/** Settings > Session Timing: charge for play past the booked end, yes or no. Saves on click. */
export function ExtraTimeSettings({ vendorId, canEdit }: { vendorId: number | null; canEdit: boolean }) {
  // null until the cafe's own choice has loaded, so neither button looks chosen by mistake.
  const [charge, setCharge] = useState<boolean | null>(null)
  const [ready, setReady] = useState(true)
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
      })
      .catch(e => { if (!abort.signal.aborted) setError(e.message) })
    return () => abort.abort()
  }, [vendorId])

  async function choose(next: boolean) {
    if (!vendorId || next === charge) return
    setSaving(true); setError("")
    try {
      const response = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/extra-time/settings`, {
        method: "PUT", headers: creditAuthHeaders(), body: JSON.stringify({ charge_extra_time: next }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok || !data.success) throw Error(data.message || "Could not save this setting.")
      setCharge(data.settings.charge_extra_time !== false)
      toast.success(next ? "Extra time will be charged" : "Extra time will not be charged")
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save this setting.")
    } finally {
      setSaving(false)
    }
  }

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
                className={cn("rounded-md border px-4 py-1.5 text-sm transition-colors disabled:opacity-50",
                  charge === value ? "border-primary bg-primary/15 text-primary" : "border-border hover:bg-muted")}>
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
        {!canEdit && <p className="text-xs text-muted-foreground">Only the owner, or staff with account access, can change this.</p>}
      </CardContent>
    </Card>
  )
}
