"use client"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { BOOKING_URL } from "@/src/config/env"
import { creditAuthHeaders } from "@/lib/credit-auth"
import { cn } from "@/lib/utils"
import { DEFAULT_FLEX_SETTINGS, type FlexSettings } from "@/lib/flex-booking"
import { type SessionTimingSetting } from "@/lib/session-timing"
import { SettingBlock } from "./session-timing-link"

// One example for both, so the difference is easy to see: 8:00-9:00 PM booked, arrives 8:13 PM.
const LATE_CHOICES: { value: FlexSettings["late_arrival_policy"]; title: string; example: string }[] = [
  { value: "keep_end", title: "Stop at the booked end", example: "Booked 8:00 to 9:00 PM, arrives 8:13 PM: plays 47 minutes, until 9:00 PM." },
  { value: "shift_if_free", title: "Give the full booked time", example: "Booked 8:00 to 9:00 PM, arrives 8:13 PM: plays 1 hour, until 9:13 PM. Ends sooner if the station or next slot is booked, or the cafe closes. Uses part of the 9:00 PM slot." },
]

/** Settings > Session Timing: lets a cafe start desk sessions at any minute. */
export function FlexBookingSettings({ vendorId, canEdit }: { vendorId: number | null; canEdit: boolean }) {
  const [saved, setSaved] = useState<FlexSettings>(DEFAULT_FLEX_SETTINGS)
  const [draft, setDraft] = useState<FlexSettings>(DEFAULT_FLEX_SETTINGS)
  const [ready, setReady] = useState(true)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!vendorId) return
    const abort = new AbortController()
    setLoading(true); setError("")
    fetch(`${BOOKING_URL}/api/vendor/${vendorId}/flex-booking/settings`, { headers: creditAuthHeaders(), signal: abort.signal })
      .then(async response => {
        const data = await response.json().catch(() => ({}))
        if (!response.ok || !data.success) throw Error(data.message || data.error || "Could not load session timing.")
        const next = { ...DEFAULT_FLEX_SETTINGS, ...data.settings }
        setSaved(next); setDraft(next); setReady(data.schema_ready !== false)
      })
      .catch(e => { if (!abort.signal.aborted) setError(e.message) })
      .finally(() => { if (!abort.signal.aborted) setLoading(false) })
    return () => abort.abort()
  }, [vendorId])

  async function save() {
    if (!vendorId) return
    setSaving(true); setError("")
    try {
      const response = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/flex-booking/settings`, {
        method: "PUT", headers: creditAuthHeaders(), body: JSON.stringify(draft),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok || !data.success) throw Error(data.message || data.error || "Could not save session timing.")
      const next = { ...DEFAULT_FLEX_SETTINGS, ...data.settings }
      setSaved(next); setDraft(next)
      toast.success("Session timing saved")
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save session timing.")
    } finally {
      setSaving(false)
    }
  }

  const set = <K extends keyof FlexSettings>(key: K, value: FlexSettings[K]) => setDraft(current => ({ ...current, [key]: value }))
  const changed = JSON.stringify(saved) !== JSON.stringify(draft)
  const locked = !canEdit || !ready || loading || saving
  const off = locked || !draft.flex_enabled
  const number = (key: "min_minutes" | "step_minutes" | "partial_slot_grace_minutes", id: SessionTimingSetting, label: string, min: number, max: number, hint: string) => (
    <SettingBlock id={id} title={label}>
      <label className="flex items-center gap-2 text-sm text-muted-foreground">
        <input type="number" aria-label={label} min={min} max={max} value={draft[key]} disabled={off}
          onChange={e => set(key, Number(e.target.value))}
          className="h-9 w-24 rounded-md border border-border bg-background px-2 text-sm tabular-nums text-foreground" />
        minutes
      </label>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </SettingBlock>
  )

  return (
    <Card className="account-panel">
      <CardHeader className="pb-3">
        <CardTitle className="account-section-title">Session Timing</CardTitle>
        <CardDescription>When desk sessions may start and when they end. App and website bookings keep using slots.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!ready && <p role="status" className="rounded-md border border-border bg-muted/30 p-3 text-sm text-muted-foreground">Custom start times need a booking database update before they can be turned on.</p>}
        {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
        <SettingBlock id="custom-start" title="Custom start times">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={draft.flex_enabled} disabled={locked} onChange={e => set("flex_enabled", e.target.checked)} />
            <span className="text-foreground">Start desk sessions at any minute</span>
          </label>
          <p className="text-xs text-muted-foreground">On: a walk-in at 8:34 PM for 1 hour plays until 9:34 PM, and 11:40 PM for 2 hours plays until 1:40 AM. Off: the desk sells whole slots, so a walk-in at 8:34 PM in the 8:00 PM slot stops at 9:00 PM.</p>
        </SettingBlock>
        {!draft.flex_enabled && <p className="text-xs text-muted-foreground">Turn on custom start times to change the settings below.</p>}
        <SettingBlock id="late-arrival" title="When a gamer with a booking arrives late">
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="When a gamer with a booking arrives late">
            {LATE_CHOICES.map(choice => (
              <button key={choice.value} type="button" role="radio" aria-checked={draft.late_arrival_policy === choice.value} disabled={off}
                onClick={() => set("late_arrival_policy", choice.value)}
                className={cn("rounded-md border p-3 text-left text-sm transition-colors disabled:opacity-50",
                  draft.late_arrival_policy === choice.value ? "border-primary bg-primary/15" : "border-border hover:bg-muted")}>
                <span className="block font-medium text-foreground">{choice.title}</span>
                <span className="mt-1 block text-xs text-muted-foreground">{choice.example}</span>
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">The price stays the same either way.</p>
        </SettingBlock>
        <SettingBlock id="closing-time" title="Closing time">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={draft.allow_past_closing} disabled={off}
              onChange={e => set("allow_past_closing", e.target.checked)} />
            <span className="text-foreground">Let sessions run past the last slot of the day</span>
          </label>
          <p className="text-xs text-muted-foreground">Off: if your last slot ends at 11:00 PM, a session started at 10:30 PM can be 30 minutes at most.</p>
        </SettingBlock>
        <div className="grid gap-3 sm:grid-cols-3">
          {number("min_minutes", "shortest-session", "Shortest session", 5, 720, "The desk cannot sell less than this.")}
          {number("step_minutes", "duration-step", "Billing step", 1, 60, "Without a rate card, play is billed up to the next step. With 15, 50 minutes is billed as 60.")}
          {number("partial_slot_grace_minutes", "slot-overlap", "Slot overlap allowed", 0, 30, "A session running this little into a slot does not use one up, while another station is still free. 0 means it always does.")}
        </div>
        {canEdit ? (
          <div className="flex gap-2">
            <Button type="button" onClick={save} disabled={!changed || locked}>{saving ? "Saving…" : "Save"}</Button>
            {changed && <Button type="button" variant="outline" onClick={() => setDraft(saved)} disabled={saving}>Reset</Button>}
          </div>
        ) : <p className="text-xs text-muted-foreground">Only the cafe owner or managers with account access can change this.</p>}
      </CardContent>
    </Card>
  )
}
