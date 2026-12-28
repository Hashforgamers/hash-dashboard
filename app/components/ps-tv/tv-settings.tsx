"use client"
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react"
import { tvHttp } from "@/lib/tv-http"
import { toast } from "sonner"
import { Loader2, Settings2 } from "lucide-react"
import { DASHBOARD_URL } from "@/src/config/env"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { SectionSkeleton } from "@/components/ui/section-skeleton"
import { cn } from "@/lib/utils"
import { Empty } from "@/app/components/pc-manage/shared"
import { TvImagePicker } from "./tv-image-picker"
import { errorText, parseWarnMinutes, settingsPatch, type Role, type TvSettings } from "@/lib/ps-tv"

const url = (vendorId: number) => `${DASHBOARD_URL}/api/vendors/${vendorId}/console-devices/settings`

function Card({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border bg-[var(--dash-module-surface-bg)] px-4 py-3">
      <p className="text-sm font-semibold">{title}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      <div className="mt-1 divide-y divide-border/60">{children}</div>
    </div>
  )
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0"><p className="text-sm font-medium">{label}</p>{hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}</div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

function Num({ value, min, max, unit, disabled, onChange }: { value: number; min: number; max: number; unit: string; disabled?: boolean; onChange: (v: number) => void }) {
  return <label className="flex items-center gap-2 text-sm text-muted-foreground">
    <Input type="number" className="w-20" min={min} max={max} value={value} disabled={disabled}
      onChange={e => onChange(Math.max(min, Math.min(max, Math.round(Number(e.target.value) || 0))))} />{unit}</label>
}

/** What every PS TV in the cafe shows and does. Managers and the owner can change it; staff can read it. */
export function TvSettingsPanel({ vendorId, role }: { vendorId: number; role?: Role }) {
  const [saved, setSaved] = useState<TvSettings | null>(null)
  const [draft, setDraft] = useState<TvSettings | null>(null)
  const [warnText, setWarnText] = useState("")
  const [version, setVersion] = useState(0)
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  const readOnly = role === "staff"

  const load = useCallback(async () => {
    try {
      const doc = (await tvHttp.get(url(vendorId))).data
      setSaved(doc.settings); setDraft(doc.settings); setVersion(doc.settingsVersion)
      setWarnText(doc.settings.warnings.minutes_before_end.join(", ")); setError("")
    } catch (e) { setError(errorText(e)) }
  }, [vendorId])
  useEffect(() => { void load() }, [load])

  const warnMinutes = parseWarnMinutes(warnText)
  const patch = useMemo(() => (saved && draft ? settingsPatch(saved, draft) : {}), [saved, draft])
  const dirty = Object.keys(patch).length > 0

  if (error && !draft) return <Empty icon={Settings2} title="TV settings are not available">{error}</Empty>
  if (!draft || !saved) return <SectionSkeleton variant="panel" rows={4} label="Loading TV settings" />

  const set = <S extends keyof TvSettings, K extends keyof TvSettings[S]>(section: S, key: K, value: TvSettings[S][K]) =>
    setDraft(d => d && ({ ...d, [section]: { ...d[section], [key]: value } }))

  const setAlert = (change: Partial<NonNullable<TvSettings["alerts"]>>) => setDraft(d => d?.alerts ? { ...d, alerts: { ...d.alerts, ...change } } : d)

  async function save() {
    if (!warnMinutes) { toast.error("Warning minutes: up to 4 numbers between 1 and 30"); return }
    setSaving(true)
    try {
      const doc = (await tvHttp.put(url(vendorId), patch)).data
      setSaved(doc.settings); setDraft(doc.settings); setVersion(doc.settingsVersion)
      setWarnText(doc.settings.warnings.minutes_before_end.join(", "))
      toast.success("Saved. Every TV picks this up within seconds.")
    } catch (e) { toast.error(errorText(e)) } finally { setSaving(false) }
  }

  return (
    <div className="space-y-4">
      {readOnly && <p className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">Only a manager or the owner can change TV settings.</p>}
      <fieldset disabled={readOnly} className="grid gap-4 lg:grid-cols-2">
        <Card title="Lock screen" hint="What a locked TV shows between sessions">
          <Row label="Style">
            <select className="h-9 rounded-md border bg-transparent px-2 text-sm" value={draft.lock_screen.style} onChange={e => set("lock_screen", "style", e.target.value as TvSettings["lock_screen"]["style"])}>
              <option value="cafe_brand">Cafe logo and name</option><option value="slideshow">Slideshow</option><option value="clock">Clock</option>
            </select>
          </Row>
          {draft.display && (
            <Row label="Language" hint="The TV app's own words. Your message stays as you type it.">
              <select className="h-9 rounded-md border bg-transparent px-2 text-sm" value={draft.display.language} onChange={e => setDraft(d => d && ({ ...d, display: { language: e.target.value as "en" | "hi" } }))}>
                <option value="en">English</option><option value="hi">हिन्दी</option>
              </select>
            </Row>
          )}
          <Row label="Message" hint="One line under the logo, up to 140 characters">
            <Input className="w-64" maxLength={140} value={draft.lock_screen.message} onChange={e => set("lock_screen", "message", e.target.value)} placeholder="Book your next slot at the desk" />
          </Row>
          <Row label="Booking QR" hint="Gamers scan it to book or pay for this console"><Switch checked={draft.lock_screen.show_booking_qr} onCheckedChange={v => set("lock_screen", "show_booking_qr", v)} /></Row>
          <Row label="Show rates" hint="Console price per hour from Pricing & Offers"><Switch checked={draft.lock_screen.show_rates} onCheckedChange={v => set("lock_screen", "show_rates", v)} /></Row>
          {draft.lock_screen.style === "slideshow" && (
            <Row label="Slideshow pictures" hint="JPG, PNG or WEBP, up to 10. Wide pictures (16:9) fill the TV.">
              <TvImagePicker vendorId={vendorId} urls={draft.lock_screen.image_urls} disabled={readOnly} onChange={urls => set("lock_screen", "image_urls", urls)} />
            </Row>
          )}
        </Card>

        <Card title="Before time runs out" hint="Warnings over the game, before the paid time ends.">
          <Row label="Warn at" hint="Minutes before the end, e.g. 5, 1">
            <Input className={cn("w-32", !warnMinutes && "border-red-400")} value={warnText}
              onChange={e => { setWarnText(e.target.value); const v = parseWarnMinutes(e.target.value); if (v) set("warnings", "minutes_before_end", v) }} />
          </Row>
          <Row label="Countdown on screen" hint="Small timer over the game in the last minutes"><Switch checked={draft.warnings.overlay} onCheckedChange={v => set("warnings", "overlay", v)} /></Row>
          <Row label="Warning sound"><Switch checked={draft.warnings.sound} onCheckedChange={v => set("warnings", "sound", v)} /></Row>
        </Card>

        <Card title="When a session ends">
          {draft.session_end.staff_card !== undefined && (
            <Row label="Ask staff before the end" hint={`5 minutes before a booking ends, staff can extend it, end it, or ask the next gamer to come later. ${draft.session_end.hold_open ? "" : "The TV still locks on time if nobody answers."}`}>
              <Switch checked={draft.session_end.staff_card} onCheckedChange={v => set("session_end", "staff_card", v)} />
            </Row>
          )}
          {draft.session_end.staff_card && draft.session_end.hold_open !== undefined && (
            <Row label="Keep playing if nobody answers" hint="Like a PC: the TV stays open for the hold minutes set under session end settings (10 by default), billed at the desk for the minutes played. Never runs into the next booking.">
              <Switch checked={draft.session_end.hold_open} onCheckedChange={v => set("session_end", "hold_open", v)} />
            </Row>
          )}
          <Row label="Console" hint="Uses HDMI-CEC; works on TVs that report console power">
            <select className="h-9 rounded-md border bg-transparent px-2 text-sm" value={draft.session_end.console_action} onChange={e => set("session_end", "console_action", e.target.value as "none" | "standby")}>
              <option value="none">Leave it on</option><option value="standby">Put it in standby</option>
            </select>
          </Row>
          <Row label="Extend QR" hint="Gamer scans to buy more time from their phone"><Switch checked={draft.session_end.show_extend_qr} onCheckedChange={v => set("session_end", "show_extend_qr", v)} /></Row>
          {draft.session_end.review_url !== undefined && (
            <Row label="Review link" hint="Shown as a QR on the thank-you screen, for example your Google review link">
              <Input type="url" className="w-64" maxLength={300} value={draft.session_end.review_url} placeholder="https://" onChange={e => set("session_end", "review_url", e.target.value.trim())} />
            </Row>
          )}
        </Card>

        {draft.alerts && (
          <Card title="Front desk alerts" hint="Needs a TV app version that reports these">
            <Row label="Controller plugged in or out" hint="Only controllers connected to the TV itself. The TV can't see one paired to the PlayStation.">
              <Switch checked={draft.alerts.controller} onCheckedChange={v => setAlert({ controller: v })} /></Row>
            <Row label="No picture from the console" hint="A paid session is running but nothing arrives on HDMI">
              <Switch checked={draft.alerts.console_no_picture} onCheckedChange={v => setAlert({ console_no_picture: v })} /></Row>
            <Row label="Console on with no paid session" hint="0 means never">
              <Num value={draft.alerts.console_on_minutes} min={0} max={240} unit="min" onChange={v => setAlert({ console_on_minutes: v })} /></Row>
          </Card>
        )}

        <Card title="Idle power saving" hint="0 means never">
          <Row label="Turn the screen off after"><Num value={draft.idle.screen_off_minutes} min={0} max={240} unit="min idle" onChange={v => set("idle", "screen_off_minutes", v)} /></Row>
          <Row label="Console to standby after"><Num value={draft.idle.console_standby_minutes} min={0} max={240} unit="min idle" onChange={v => set("idle", "console_standby_minutes", v)} /></Row>
        </Card>

        <Card title="Volume">
          <Row label="Lock screen volume"><Num value={draft.volume.lock_screen_level} min={0} max={100} unit="%" onChange={v => set("volume", "lock_screen_level", v)} /></Row>
          <Row label="Most a gamer can set" hint="100% means no cap"><Num value={draft.volume.max_level} min={10} max={100} unit="%" onChange={v => set("volume", "max_level", v)} /></Row>
        </Card>

        <Card title="Staff">
          <Row label="Maintenance unlock, default"><Num value={draft.maintenance.default_minutes} min={1} max={240} unit="min" onChange={v => set("maintenance", "default_minutes", v)} /></Row>
          <Row label="Maintenance unlock, longest"><Num value={draft.maintenance.max_minutes} min={5} max={240} unit="min" onChange={v => set("maintenance", "max_minutes", v)} /></Row>
          <Row label="Staff menu on the TV" hint="Opened on the TV with the owner PIN"><Switch checked={draft.staff_menu.enabled} onCheckedChange={v => set("staff_menu", "enabled", v)} /></Row>
        </Card>
      </fieldset>
      <div className="flex items-center gap-3">
        <Button disabled={readOnly || !dirty || saving || !warnMinutes} onClick={save}>{saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Save</Button>
        {dirty && <Button variant="ghost" onClick={() => { setDraft(saved); setWarnText(saved.warnings.minutes_before_end.join(", ")) }}>Discard</Button>}
        <span className="text-xs text-muted-foreground">{version ? `Version ${version}` : "Using Hash defaults"}</span>
      </div>
    </div>
  )
}
