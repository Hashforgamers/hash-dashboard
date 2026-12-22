"use client"
import { useEffect, useState, type ReactNode } from "react"
import { toast } from "sonner"
import { Loader2 } from "lucide-react"
import { DASHBOARD_URL } from "@/src/config/env"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { tvHttp } from "@/lib/tv-http"
import { errorText, flattenOverrides, ownSettingsChange, type OwnSettings, type StationSettings, type TvSettings, type TvStation } from "@/lib/ps-tv"
import { TvImagePicker } from "./tv-image-picker"

/** Settings of one TV, or the same change on several. A ticked row differs from the cafe; the rest follows it. */
export function TvOwnSettingsDialog({ vendorId, stations, onClose, onSaved }: { vendorId: number; stations: TvStation[]; onClose: () => void; onSaved: () => void }) {
  const url = `${DASHBOARD_URL}/api/vendors/${vendorId}/console-devices/station-settings`
  const one = stations.length === 1
  const [cafe, setCafe] = useState<TvSettings | null>(null)
  const [before, setBefore] = useState<OwnSettings>({})
  const [draft, setDraft] = useState<OwnSettings>({})
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  const stationId = stations[0].stationId

  useEffect(() => {
    let alive = true
    tvHttp.get(url).then(r => {
      if (!alive) return
      const doc = r.data as StationSettings
      const own = one ? flattenOverrides(doc.stations[String(stationId)]?.overrides) : {}
      setCafe(doc.cafe); setBefore(own); setDraft(own)
    }).catch(e => { if (alive) setError(errorText(e)) })
    return () => { alive = false }
  }, [url, one, stationId])

  const change = ownSettingsChange(before, draft)
  const put = (values: OwnSettings) => setDraft(d => ({ ...d, ...values }))

  async function save(body: { set?: object; clear?: string[] | "all" }) {
    setSaving(true)
    try {
      await tvHttp.put(url, { stationIds: stations.map(s => s.stationId), ...body })
      toast.success(one ? `Saved for ${stations[0].stationName}` : `Saved for ${stations.length} TVs`)
      onSaved()
    } catch (e) { toast.error(errorText(e)); setSaving(false) }
  }

  function row(names: string[], label: string, field: ReactNode, start: () => OwnSettings) {
    const on = names[0] in draft
    return (
      <div className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <label className="flex items-center gap-2 text-sm font-medium">
          <Checkbox checked={on} onCheckedChange={v => v ? put(start()) : setDraft(d => Object.fromEntries(Object.entries(d).filter(([name]) => !names.includes(name))))} />{label}
        </label>
        <div className="shrink-0 text-sm text-muted-foreground">{on ? field : one ? "Same as the cafe" : "No change"}</div>
      </div>
    )
  }
  function number(section: "volume" | "idle", key: string, label: string, min: number, max: number, unit: string) {
    const name = `${section}.${key}`
    return row([name], label, <label className="flex items-center gap-2">
      <Input type="number" className="w-20" min={min} max={max} value={Number(draft[name] ?? 0)} onChange={e => put({ [name]: Math.max(min, Math.min(max, Math.round(Number(e.target.value) || 0))) })} />{unit}
    </label>, () => ({ [name]: (cafe![section] as Record<string, number>)[key] }))
  }

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader><DialogTitle>{one ? `Settings for ${stations[0].stationName}` : `Settings for ${stations.length} TVs`}</DialogTitle>
          <DialogDescription>{one ? "Tick what should differ from the cafe's TV settings." : `Tick what to change on ${stations.map(s => s.stationName).join(", ")}.`}</DialogDescription></DialogHeader>
        {error ? <p className="text-sm text-red-400">{error}</p> : !cafe ? <div className="flex justify-center p-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div> : (
          <div className="divide-y divide-border/60">
            {row(["lock_screen.message"], "Message", <Input className="w-64" maxLength={140} value={String(draft["lock_screen.message"] ?? "")} onChange={e => put({ "lock_screen.message": e.target.value })} />,
              () => ({ "lock_screen.message": cafe.lock_screen.message }))}
            {row(["lock_screen.image_urls", "lock_screen.style"], "Lock screen pictures", <TvImagePicker vendorId={vendorId} urls={(draft["lock_screen.image_urls"] as string[]) || []} onChange={urls => put({ "lock_screen.image_urls": urls })} />,
              () => ({ "lock_screen.image_urls": cafe.lock_screen.image_urls, "lock_screen.style": "slideshow" }))}
            {number("volume", "lock_screen_level", "Lock screen volume", 0, 100, "%")}
            {number("volume", "max_level", "Most a gamer can set", 10, 100, "%")}
            {number("idle", "screen_off_minutes", "Turn the screen off after", 0, 240, "min idle")}
            {number("idle", "console_standby_minutes", "Console to standby after", 0, 240, "min idle")}
          </div>
        )}
        <DialogFooter>
          {(!one || Object.keys(before).length > 0) && <Button variant="ghost" className="sm:mr-auto" disabled={saving || !cafe} onClick={() => save({ clear: "all" })}>Use cafe settings for everything</Button>}
          <Button variant="ghost" onClick={onClose}>Close</Button>
          <Button disabled={saving || !change.dirty} onClick={() => save({ set: change.set, clear: change.clear })}>{saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
