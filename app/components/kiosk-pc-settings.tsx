"use client"
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react"
import { toast } from "sonner"
import {
  AlertTriangle, CheckCircle2, Clock, FileText, Gamepad2, HeartPulse, Image as ImageIcon, Loader2, Moon, RefreshCw,
  Sparkles, Timer, UserCheck, Wrench, XCircle, Zap,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { useAccess } from "@/app/context/AccessContext"
import { useSocket } from "@/app/context/SocketContext"
import { useTimeFormat } from "@/app/hooks/useTimeFormat"
import { formatClock } from "@/lib/time-format"
import { cafeCall } from "@/lib/cafe-api"
import { cn } from "@/lib/utils"
import {
  DEFAULT_KIOSK_SETTINGS, SCREENSAVER_STYLE_LABELS, changeCount, healthCounts, launcherMonogram, parseImageUrls,
  launcherLabel, pcHealthLine, reportAnswered, reportView, settingsPatch,
  type KioskSettings, type KioskSettingsResponse, type LauncherKey, type PcHealth, type ScreensaverStyle,
} from "@/lib/kiosk-settings"

export type KioskTab = "session" | "screensaver" | "launchers" | "games" | "troubleshoot" | "health"
type Tab = KioskTab
const TABS: { id: Tab; label: string; icon: typeof Timer }[] = [
  { id: "session", label: "Session end", icon: Timer },
  { id: "screensaver", label: "Screensaver", icon: Moon },
  { id: "launchers", label: "Launchers", icon: Gamepad2 },
  { id: "games", label: "Game loading", icon: Zap },
  { id: "troubleshoot", label: "Troubleshoot", icon: Wrench },
  { id: "health", label: "PC health", icon: HeartPulse },
]

// ---------------------------------------------------------------- building blocks

function Panel({ icon: Icon, title, description, children }: { icon: typeof Timer; title: string; description: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border bg-card">
      <header className="flex items-start gap-3 border-b px-5 py-4">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Icon className="h-4 w-4" /></span>
        <div>
          <h3 className="text-base font-semibold leading-tight">{title}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
      </header>
      <div className="px-5 py-2">{children}</div>
    </section>
  )
}

function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="py-3">
      {title && <p className="pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</p>}
      <div className="divide-y divide-border/60">{children}</div>
    </div>
  )
}

function Row({ label, hint, children, muted }: { label: string; hint?: string; children: ReactNode; muted?: boolean }) {
  return (
    <div className={cn("flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6", muted && "opacity-50")}>
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

function ToggleRow({ label, hint, checked, disabled, onChange, muted }: { label: string; hint?: string; checked: boolean; disabled?: boolean; muted?: boolean; onChange: (v: boolean) => void }) {
  return <Row label={label} hint={hint} muted={muted}><Switch checked={checked} disabled={disabled} onCheckedChange={onChange} aria-label={label} /></Row>
}

function Stepper({ value, min, max, step = 1, unit, disabled, onChange }: { value: number; min: number; max: number; step?: number; unit: string; disabled?: boolean; onChange: (v: number) => void }) {
  const clamp = (v: number) => Math.max(min, Math.min(max, Math.round(v)))
  return (
    <div className="flex items-center gap-1">
      <Button type="button" size="sm" variant="outline" className="h-8 w-8 p-0" disabled={disabled || value <= min} onClick={() => onChange(clamp(value - step))} aria-label="Less">−</Button>
      <div className="flex h-8 items-center rounded-md border bg-background px-2">
        <input type="number" className="w-12 bg-transparent text-center text-sm outline-none [appearance:textfield]" min={min} max={max} value={value} disabled={disabled}
          onChange={e => onChange(clamp(Number(e.target.value) || min))} />
        <span className="text-xs text-muted-foreground">{unit}</span>
      </div>
      <Button type="button" size="sm" variant="outline" className="h-8 w-8 p-0" disabled={disabled || value >= max} onClick={() => onChange(clamp(value + step))} aria-label="More">+</Button>
    </div>
  )
}

function ChoiceCard({ selected, disabled, icon: Icon, title, hint, onSelect, children }: { selected: boolean; disabled?: boolean; icon: typeof Timer; title: string; hint: string; onSelect: () => void; children?: ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={selected} disabled={disabled} onClick={onSelect}
      className={cn("relative flex h-full flex-col rounded-xl border p-4 text-left transition",
        selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-foreground/30",
        disabled && "cursor-not-allowed opacity-70")}>
      <div className="flex items-center gap-2">
        <span className={cn("flex h-8 w-8 items-center justify-center rounded-lg", selected ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}><Icon className="h-4 w-4" /></span>
        <span className="font-semibold">{title}</span>
        {selected && <CheckCircle2 className="ml-auto h-4 w-4 text-primary" />}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{hint}</p>
      {children}
    </button>
  )
}

function SummaryTile({ icon: Icon, label, value, tone = "neutral", onClick, active }: { icon: typeof Timer; label: string; value: string; tone?: "neutral" | "on" | "warn"; onClick: () => void; active: boolean }) {
  return (
    <button type="button" onClick={onClick}
      className={cn("flex min-w-0 items-center gap-3 rounded-xl border bg-card px-3 py-2.5 text-left transition hover:border-foreground/30", active && "border-primary/60")}>
      <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
        tone === "on" ? "bg-emerald-500/15 text-emerald-400" : tone === "warn" ? "bg-amber-500/15 text-amber-300" : "bg-muted text-muted-foreground")}>
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0">
        <span className="block text-[11px] uppercase tracking-wide text-muted-foreground">{label}</span>
        <span className="block truncate text-sm font-medium">{value}</span>
      </span>
    </button>
  )
}

// ---------------------------------------------------------------- page

/** Settings > PC Kiosk: what the Hash kiosk app does on this cafe's PCs. */
export function KioskPcSettings({ vendorId, initialTab = "session" }: { vendorId: number | null; initialTab?: KioskTab }) {
  const { activeStaff, can } = useAccess()
  const { socket } = useSocket()
  const { format } = useTimeFormat()
  const isOwner = activeStaff?.role === "owner"
  const canEdit = can("account.manage")
  const [tab, setTab] = useState<Tab>(initialTab)
  const [data, setData] = useState<KioskSettingsResponse | null>(null)
  const [draft, setDraft] = useState<KioskSettings>(DEFAULT_KIOSK_SETTINGS)
  const [imageText, setImageText] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [health, setHealth] = useState<HealthResponse | null>(null)

  const load = useCallback(async () => {
    if (!vendorId) return
    const result = await cafeCall<KioskSettingsResponse>(`/${vendorId}/kiosk-settings`)
    setData(result); setDraft(result.settings); setImageText(result.settings.screensaver.image_urls.join("\n")); setError("")
  }, [vendorId])

  const loadHealth = useCallback(async () => {
    if (!vendorId) return
    setHealth(await cafeCall<HealthResponse>(`/${vendorId}/kiosk-pcs`))
  }, [vendorId])

  useEffect(() => {
    let alive = true
    setLoading(true)
    load().catch(e => { if (alive) setError(e instanceof Error ? e.message : "Could not load PC kiosk settings.") })
      .finally(() => { if (alive) setLoading(false) })
    loadHealth().catch(() => {})
    return () => { alive = false }
  }, [load, loadHealth, activeStaff?.id])

  const saved = data?.settings ?? DEFAULT_KIOSK_SETTINGS
  const withImages = useMemo(() => ({ ...draft, screensaver: { ...draft.screensaver, image_urls: parseImageUrls(imageText) } }), [draft, imageText])
  const patch = useMemo(() => settingsPatch(saved, withImages), [saved, withImages])
  const pending = changeCount(patch)
  const locked = !canEdit || loading || saving || (data != null && !data.ready)

  const set = <S extends keyof KioskSettings, K extends keyof KioskSettings[S]>(section: S, key: K, value: KioskSettings[S][K]) =>
    setDraft(current => ({ ...current, [section]: { ...current[section], [key]: value } }))

  const catalog = data?.launcher_catalog ?? []
  function setLaunchers(keys: LauncherKey[]) {
    const wanted = new Set(keys)
    set("launchers", "allowed", catalog.map(l => l.key).filter(k => wanted.has(k)))
  }
  function toggleLauncher(key: LauncherKey) {
    const allowed = new Set(draft.launchers.allowed)
    if (allowed.has(key)) allowed.delete(key); else allowed.add(key)
    setLaunchers([...allowed])
  }

  function discard() { setDraft(saved); setImageText(saved.screensaver.image_urls.join("\n")) }

  async function save() {
    if (!vendorId || !data) return
    setSaving(true); setError("")
    try {
      const result = await cafeCall<KioskSettingsResponse>(`/${vendorId}/kiosk-settings`, { version: data.version, settings: patch }, "PUT")
      setData(result); setDraft(result.settings); setImageText(result.settings.screensaver.image_urls.join("\n"))
      toast.success("Saved. Linked PCs apply it within a minute.")
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save PC kiosk settings.")
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    if (!socket) return
    const onUpdate = (payload: { vendor_id?: number; version?: number }) => {
      if (payload?.vendor_id !== vendorId || pending || saving) return
      if (data && payload.version != null && payload.version <= data.version) return
      void load().catch(() => {})
    }
    const onReport = () => { void loadHealth().catch(() => {}) }
    socket.on("kiosk.settings.updated", onUpdate)
    socket.on("kiosk.report.updated", onReport)
    return () => { socket.off("kiosk.settings.updated", onUpdate); socket.off("kiosk.report.updated", onReport) }
  }, [socket, vendorId, pending, saving, data, load, loadHealth])

  if (!vendorId) return null
  const counts = healthCounts(health?.items ?? [], health?.settings_version ?? 0)
  const ss = draft.screensaver

  return (
    <div className="space-y-4 pb-24">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">PC Kiosk</h2>
          <p className="text-sm text-muted-foreground">How the Hash kiosk app behaves on your gaming PCs. Changes reach every linked PC within a minute, no restart needed.</p>
        </div>
        {data?.updated_at && (
          <p className="text-xs text-muted-foreground">Last saved {formatClock(new Date(data.updated_at), format, { fallback: "" })}{data.updated_by ? ` by ${data.updated_by}` : ""}</p>
        )}
      </div>

      {data && !data.ready && <Notice tone="warn">These settings need the latest server update. You can look around, but saving is off until it is live.</Notice>}
      {!canEdit && <Notice>Only the owner or a manager can change these settings.</Notice>}
      {error && <Notice tone="bad">{error}</Notice>}

      {/* At a glance */}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
        <SummaryTile icon={draft.session_end.mode === "staff_decision" ? UserCheck : Timer} label="Session end" active={tab === "session"} onClick={() => setTab("session")}
          value={draft.session_end.mode === "staff_decision" ? "Ask staff first" : "Ends automatically"} tone={draft.session_end.mode === "staff_decision" ? "on" : "neutral"} />
        <SummaryTile icon={Moon} label="Screensaver" active={tab === "screensaver"} onClick={() => setTab("screensaver")}
          value={ss.enabled ? `On after ${ss.idle_minutes} min` : "Off"} tone={ss.enabled ? "on" : "neutral"} />
        <SummaryTile icon={Gamepad2} label="Launchers" active={tab === "launchers"} onClick={() => setTab("launchers")}
          value={draft.launchers.allowed.length ? `${draft.launchers.allowed.length} allowed` : "None allowed"} tone={draft.launchers.allowed.length ? "on" : "warn"} />
        <SummaryTile icon={Zap} label="Game loading" active={tab === "games"} onClick={() => setTab("games")}
          value={draft.games.cache_enabled ? "Fast start on" : "Scan every session"} tone={draft.games.cache_enabled ? "on" : "warn"} />
        <SummaryTile icon={HeartPulse} label="PC health" active={tab === "health"} onClick={() => setTab("health")}
          value={health ? (counts.attention ? `${counts.attention} need attention` : `${counts.ok} healthy`) : "…"} tone={!health ? "neutral" : counts.attention ? "warn" : "on"} />
      </div>

      {/* Segment switcher */}
      <div role="tablist" aria-label="PC kiosk sections" className="flex gap-1 overflow-x-auto rounded-xl border bg-muted/40 p-1">
        {TABS.map(t => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={cn("flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition",
              tab === t.id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            <t.icon className="h-4 w-4" />{t.label}
            {t.id !== "health" && sectionChanged(patch, t.id) && <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-label="unsaved" />}
            {t.id === "health" && counts.attention > 0 && <span className="rounded-full bg-amber-500/20 px-1.5 text-[11px] text-amber-300">{counts.attention}</span>}
          </button>
        ))}
      </div>

      {loading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading…</p>}

      {!loading && tab === "session" && (
        <Panel icon={Timer} title="When a session's time runs out" description="Choose whether the PC locks on its own or your staff decide first.">
          <div role="radiogroup" className="grid gap-3 py-4 md:grid-cols-2">
            <ChoiceCard icon={Timer} title="End automatically" selected={draft.session_end.mode === "auto_end"} disabled={!isOwner || locked}
              onSelect={() => set("session_end", "mode", "auto_end")} hint="The PC locks the moment paid time ends. Gamers can still press Continue on the PC to buy more time." />
            <ChoiceCard icon={UserCheck} title="Ask staff first" selected={draft.session_end.mode === "staff_decision"} disabled={!isOwner || locked}
              onSelect={() => set("session_end", "mode", "staff_decision")} hint="You get an alert on this dashboard and choose Extend, End now or push the next gamer back.">
              <ol className="mt-3 space-y-1.5 border-t pt-3 text-xs text-muted-foreground">
                <li className="flex gap-2"><span className="font-mono text-foreground">−5 min</span>Alert pops up on every dashboard screen</li>
                <li className="flex gap-2"><span className="font-mono text-foreground">−90 s</span>No answer: PC stays open, billed at the desk</li>
                <li className="flex gap-2"><span className="font-mono text-foreground">+{draft.session_end.hold_minutes} min</span>Still no answer: PC locks</li>
              </ol>
            </ChoiceCard>
          </div>
          {draft.session_end.mode === "staff_decision" && (
            <Group>
              <Row label="Keep the PC open while staff decide" hint="Never runs into the next booking on that PC.">
                <Stepper value={draft.session_end.hold_minutes} min={2} max={30} unit="min" disabled={!isOwner || locked} onChange={v => set("session_end", "hold_minutes", v)} />
              </Row>
            </Group>
          )}
          {!isOwner && <p className="pb-3 text-xs text-muted-foreground">Only the owner can change how sessions end.</p>}
        </Panel>
      )}

      {!loading && tab === "screensaver" && (
        <Panel icon={Moon} title="Screensaver" description="An attract screen on idle PCs. Never shown during a session; any key, click or new session wakes the PC.">
          <Group>
            <ToggleRow label="Show a screensaver on idle PCs" checked={ss.enabled} disabled={locked} onChange={v => set("screensaver", "enabled", v)} />
            <Row label="Start after" hint="Minutes with no mouse, keyboard or controller input" muted={!ss.enabled}>
              <Stepper value={ss.idle_minutes} min={1} max={120} unit="min" disabled={locked || !ss.enabled} onChange={v => set("screensaver", "idle_minutes", v)} />
            </Row>
          </Group>
          <div className={cn("grid gap-5 py-3 lg:grid-cols-[1fr_280px]", !ss.enabled && "pointer-events-none opacity-50")}>
            <div className="space-y-4">
              <div>
                <p className="pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Style</p>
                <div role="radiogroup" className="grid gap-2 sm:grid-cols-3">
                  {(data?.screensaver_styles ?? (Object.keys(SCREENSAVER_STYLE_LABELS) as ScreensaverStyle[])).map(s => (
                    <ChoiceCard key={s} icon={s === "clock" ? Clock : s === "slideshow" ? ImageIcon : Sparkles} title={SCREENSAVER_STYLE_LABELS[s] ?? s}
                      hint={s === "cafe_brand" ? "Your logo and name, slowly drifting" : s === "slideshow" ? "Your offers and posters" : "Large clock and date"}
                      selected={ss.style === s} disabled={locked || !ss.enabled} onSelect={() => set("screensaver", "style", s)} />
                  ))}
                </div>
              </div>
              {ss.style === "slideshow" && (
                <label className="block text-sm">
                  <span className="font-medium">Slideshow images</span>
                  <textarea className="mt-1 block h-24 w-full rounded-md border bg-background p-2 text-xs" value={imageText} disabled={locked || !ss.enabled}
                    placeholder="One https:// image link per line (up to 10)" onChange={e => setImageText(e.target.value)} />
                </label>
              )}
              <label className="block text-sm">
                <span className="font-medium">Message</span>
                <Input className="mt-1" maxLength={140} value={ss.message} disabled={locked || !ss.enabled} placeholder="e.g. Happy hours 2 to 5 PM"
                  onChange={e => set("screensaver", "message", e.target.value)} />
                <span className="mt-1 block text-right text-[11px] text-muted-foreground">{ss.message.length}/140</span>
              </label>
              <Group>
                <ToggleRow label="Show the booking QR" hint="Gamers can scan and book this PC straight from the screensaver." checked={ss.show_booking_qr} disabled={locked || !ss.enabled} onChange={v => set("screensaver", "show_booking_qr", v)} />
              </Group>
            </div>
            <ScreensaverPreview style={ss.style} message={ss.message} qr={ss.show_booking_qr} />
          </div>
        </Panel>
      )}

      {!loading && tab === "launchers" && (
        <Panel icon={Gamepad2} title="Game launchers inside a session" description="Gamers open these launchers during their session and play from their own account. Only launchers installed on a PC appear there.">
          <div className="flex flex-wrap items-center justify-between gap-2 pt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Allowed launchers · {draft.launchers.allowed.length} of {catalog.length}</p>
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" disabled={locked} onClick={() => setLaunchers(catalog.map(l => l.key))}>Select all</Button>
              <Button size="sm" variant="ghost" disabled={locked} onClick={() => setLaunchers([])}>Clear</Button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 py-3 sm:grid-cols-3 lg:grid-cols-5">
            {catalog.map(l => {
              const on = draft.launchers.allowed.includes(l.key)
              const mono = launcherMonogram(l.key)
              return (
                <button key={l.key} type="button" role="checkbox" aria-checked={on} disabled={locked} onClick={() => toggleLauncher(l.key)}
                  className={cn("relative flex flex-col items-center gap-2 rounded-xl border p-3 text-center transition",
                    on ? "border-primary bg-primary/5 ring-1 ring-primary" : "opacity-70 hover:opacity-100", locked && "cursor-not-allowed")}>
                  {on && <CheckCircle2 className="absolute right-2 top-2 h-4 w-4 text-primary" />}
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg text-sm font-bold text-white" style={{ background: mono.color }}>{mono.text}</span>
                  <span className="text-xs font-medium leading-tight">{l.label}</span>
                </button>
              )
            })}
          </div>
          <Group title="In the game list">
            <ToggleRow label="Show launchers as tiles" hint="A Launchers row above the games, so gamers can open Steam, Epic and the rest directly." checked={draft.launchers.show_launcher_tiles} disabled={locked} onChange={v => set("launchers", "show_launcher_tiles", v)} />
          </Group>
          <Group title="When the session ends">
            <ToggleRow label="Close launchers and games" hint="Recommended. The next gamer never lands in someone else's launcher." checked={draft.launchers.close_on_session_end} disabled={locked} onChange={v => set("launchers", "close_on_session_end", v)} />
            <ToggleRow label="Sign the gamer out" hint="Clears saved logins. Turn off if the PCs use the cafe's own accounts." checked={draft.launchers.sign_out_on_session_end} disabled={locked} onChange={v => set("launchers", "sign_out_on_session_end", v)} />
            <ToggleRow label="Keep launchers running between sessions" hint="Games open faster for the next gamer." checked={draft.launchers.keep_running_between_sessions} disabled={locked} onChange={v => set("launchers", "keep_running_between_sessions", v)} />
          </Group>
        </Panel>
      )}

      {!loading && tab === "games" && (
        <Panel icon={Zap} title="Game loading" description="Make the game list open instantly and stop the black screen while a game starts.">
          <Group title="Game list">
            <ToggleRow label="Remember the game list on each PC" hint="Opens instantly with the saved list and refreshes in the background, instead of scanning the disk every session." checked={draft.games.cache_enabled} disabled={locked} onChange={v => set("games", "cache_enabled", v)} />
            <Row label="Look for newly installed games every" muted={!draft.games.cache_enabled}>
              <Stepper value={draft.games.rescan_hours} min={1} max={168} unit="h" disabled={locked || !draft.games.cache_enabled} onChange={v => set("games", "rescan_hours", v)} />
            </Row>
            <ToggleRow label="Warm up launchers while the PC is idle" hint="Starts allowed launchers in the background so games open quickly." checked={draft.games.prewarm_launchers} disabled={locked} onChange={v => set("games", "prewarm_launchers", v)} />
          </Group>
          <Group title="Opening a game">
            <ToggleRow label="Show a loading screen" hint="The game's art and progress, instead of a black screen with the timer." checked={draft.switching.transition_screen} disabled={locked} onChange={v => set("switching", "transition_screen", v)} />
            <Row label="Give up if a game hasn't opened after" hint="The gamer goes back to the game list with a message instead of a stuck screen.">
              <Stepper value={draft.switching.launch_timeout_seconds} min={15} max={300} step={15} unit="s" disabled={locked} onChange={v => set("switching", "launch_timeout_seconds", v)} />
            </Row>
          </Group>
        </Panel>
      )}

      {!loading && tab === "troubleshoot" && (
        <Panel icon={Wrench} title="Troubleshoot panel on the PC" description="Lets staff fix a PC on the spot: check the connection, rescan games, restart a stuck launcher and send a report to this page.">
          <Group>
            <ToggleRow label="Allow the troubleshoot panel" checked={draft.troubleshoot.enabled} disabled={locked} onChange={v => set("troubleshoot", "enabled", v)} />
            <ToggleRow label="Ask for the owner PIN to open it" hint="Recommended, so gamers can't open it." muted={!draft.troubleshoot.enabled} checked={draft.troubleshoot.require_owner_pin} disabled={locked || !draft.troubleshoot.enabled} onChange={v => set("troubleshoot", "require_owner_pin", v)} />
          </Group>
        </Panel>
      )}

      {tab === "health" && <KioskPcHealth vendorId={vendorId} health={health} onReload={loadHealth} />}

      {/* Save bar */}
      {pending > 0 && canEdit && (
        <div className="fixed inset-x-0 bottom-4 z-40 mx-auto flex w-[min(40rem,calc(100vw-2rem))] items-center justify-between gap-3 rounded-xl border bg-card/95 px-4 py-3 shadow-2xl backdrop-blur">
          <p className="text-sm"><span className="font-semibold">{pending} unsaved change{pending === 1 ? "" : "s"}</span><span className="hidden text-muted-foreground sm:inline"> · applies to all PCs</span></p>
          <div className="flex gap-2">
            <Button variant="ghost" disabled={saving} onClick={discard}>Discard</Button>
            <Button disabled={locked} onClick={save}>{saving ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Saving</> : "Save changes"}</Button>
          </div>
        </div>
      )}
    </div>
  )
}

function sectionChanged(patch: ReturnType<typeof settingsPatch>, tab: Tab) {
  if (tab === "session") return !!patch.session_end
  if (tab === "games") return !!patch.games || !!patch.switching
  if (tab === "health") return false
  return !!patch[tab]
}

function Notice({ tone = "neutral", children }: { tone?: "neutral" | "warn" | "bad"; children: ReactNode }) {
  return (
    <p role={tone === "bad" ? "alert" : "status"} className={cn("rounded-lg border px-3 py-2 text-sm",
      tone === "warn" ? "border-amber-500/40 bg-amber-500/10 text-amber-200" : tone === "bad" ? "border-red-500/40 bg-red-500/10 text-red-300" : "text-muted-foreground")}>
      {children}
    </p>
  )
}

function ScreensaverPreview({ style, message, qr }: { style: ScreensaverStyle; message: string; qr: boolean }) {
  return (
    <div>
      <p className="pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Preview</p>
      <div className="relative aspect-video overflow-hidden rounded-xl border bg-gradient-to-br from-zinc-900 via-zinc-950 to-black">
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-4 text-center">
          {style === "clock" ? <span className="font-mono text-3xl font-semibold text-white">8:59</span>
            : style === "slideshow" ? <ImageIcon className="h-8 w-8 text-white/60" />
            : <span className="rounded-md bg-white/10 px-2 py-1 text-xs font-bold tracking-widest text-white">YOUR CAFE</span>}
          {message && <span className="line-clamp-2 text-[11px] text-white/80">{message}</span>}
        </div>
        {qr && <span className="absolute bottom-2 right-2 grid h-8 w-8 grid-cols-3 gap-px rounded bg-white p-1">{Array.from({ length: 9 }, (_, i) => <span key={i} className={i % 2 ? "bg-white" : "bg-black"} />)}</span>}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- PC health

type HealthResponse = { items: PcHealth[]; settings_version: number }
type Action = "send_report" | "rescan_games" | "close_launchers"
type Waiting = { requestId: string; action: Action; since: number; open: boolean }

const ACTION_ASKED: Record<Action, string> = {
  send_report: "Getting a fresh report",
  rescan_games: "Rescanning games",
  close_launchers: "Closing launchers",
}
const WAIT_MS = 60000

/** Per-PC health from the kiosk's reports, with remote troubleshoot actions. The PC answers every
 * action with a fresh report; we wait for it here and show it, so staff never have to go to the PC. */
export function KioskPcHealth({ vendorId, health, onReload }: { vendorId: number; health: HealthResponse | null; onReload: () => Promise<void> }) {
  const { can } = useAccess()
  const { format } = useTimeFormat()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState("")
  const [waiting, setWaiting] = useState<Record<number, Waiting>>({})
  const [viewing, setViewing] = useState<number | null>(null)
  const isWaiting = Object.keys(waiting).length > 0

  // Normal refresh every minute; every 3 s while a PC owes us a report (the socket event usually beats it).
  useEffect(() => {
    const poll = window.setInterval(() => { void onReload().catch(() => {}) }, isWaiting ? 3000 : 60000)
    return () => window.clearInterval(poll)
  }, [onReload, isWaiting])

  // Resolve waits as reports land, or give up after a minute.
  useEffect(() => {
    if (!isWaiting) return
    const check = () => {
      const now = Date.now()
      const done: number[] = []
      for (const [id, w] of Object.entries(waiting)) {
        const consoleId = Number(id)
        const pc = health?.items.find(p => p.console_id === consoleId)
        const name = pc?.console_name ?? `PC ${consoleId}`
        if (reportAnswered(pc, w.requestId)) {
          done.push(consoleId)
          toast.success(`${name} sent its report.`)
          if (w.open) setViewing(consoleId)
        } else if (now - w.since > WAIT_MS) {
          done.push(consoleId)
          toast.error(`${name} didn't answer. Check the PC is on and the Hash kiosk app is open.`)
        }
      }
      if (done.length) setWaiting(current => {
        const next = { ...current }
        for (const id of done) delete next[id]
        return next
      })
    }
    check()
    const timer = window.setInterval(check, 2000)
    return () => window.clearInterval(timer)
  }, [health, waiting, isWaiting])

  async function act(action: Action, consoleId?: number) {
    setBusy(`${action}:${consoleId ?? "all"}`); setError("")
    try {
      const result = await cafeCall<{ sent_to: number; request_id: string }>(`/${vendorId}/kiosk-pcs/troubleshoot`, consoleId == null ? { action } : { action, console_id: consoleId })
      const targets = (health?.items ?? []).filter(p => p.linked && (consoleId == null || p.console_id === consoleId)).map(p => p.console_id)
      const since = Date.now()
      setWaiting(current => {
        const next = { ...current }
        for (const id of targets) next[id] = { requestId: result.request_id, action, since, open: consoleId != null && action === "send_report" }
        return next
      })
      toast(`${ACTION_ASKED[action]} on ${result.sent_to} PC${result.sent_to === 1 ? "" : "s"}. The report will show here.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reach the PC.")
    } finally {
      setBusy(null)
    }
  }

  const canAct = can("gaming.manage")
  const items = health?.items ?? []
  const counts = healthCounts(items, health?.settings_version ?? 0)
  const viewed = items.find(p => p.console_id === viewing) ?? null
  return (
    <Panel icon={HeartPulse} title="PC health" description="What each PC last reported: kiosk version, games and launchers. Refresh to ask a PC for a new report; it shows up here in a few seconds.">
      <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-emerald-400">{counts.ok} healthy</span>
          <span className="rounded-full bg-amber-500/15 px-2.5 py-1 text-amber-300">{counts.warn} need attention</span>
          <span className="rounded-full bg-red-500/15 px-2.5 py-1 text-red-400">{counts.bad} not linked</span>
        </div>
        {canAct && items.some(p => p.linked) && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={!!busy || isWaiting} onClick={() => act("send_report")}><RefreshCw className={cn("mr-2 h-3.5 w-3.5", isWaiting && "animate-spin")} />Refresh all</Button>
            <Button size="sm" variant="outline" disabled={!!busy || isWaiting} onClick={() => act("rescan_games")}>Rescan all games</Button>
          </div>
        )}
      </div>
      {error && <p role="alert" className="pt-2 text-sm text-red-400">{error}</p>}
      {!health && <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading PCs…</p>}
      {health && !items.length && <p className="py-6 text-sm text-muted-foreground">No PCs yet.</p>}
      <ul className="grid gap-2 py-3 md:grid-cols-2">
        {items.map(pc => {
          const line = pcHealthLine(pc, health?.settings_version ?? 0)
          const Icon = line.tone === "ok" ? CheckCircle2 : line.tone === "warn" ? AlertTriangle : XCircle
          const tone = line.tone === "ok" ? "text-emerald-400" : line.tone === "warn" ? "text-amber-300" : "text-red-400"
          const launchers = (pc.summary?.launchers ?? []).filter(l => l.installed)
          const wait = waiting[pc.console_id]
          const hasReport = !!pc.report || !!pc.summary
          return (
            <li key={pc.console_id} className={cn("rounded-xl border p-3", wait && "border-primary/50")}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium">{pc.console_name}</p>
                  {wait
                    ? <p className="mt-0.5 flex items-center gap-1 text-xs text-primary"><Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />{ACTION_ASKED[wait.action]}… waiting for the PC</p>
                    : <p className={cn("mt-0.5 flex items-center gap-1 text-xs", tone)}><Icon className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{line.text}</span></p>}
                </div>
                <span className="shrink-0 text-[11px] text-muted-foreground">{pc.reported_at ? `Report ${formatClock(new Date(pc.reported_at), format, { fallback: "" })}` : "No report"}</span>
              </div>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
                <div><dt className="text-muted-foreground">Kiosk</dt><dd className="truncate font-medium">{pc.app_version ?? "–"}</dd></div>
                <div><dt className="text-muted-foreground">Games</dt><dd className="font-medium">{pc.summary?.games_cached ?? "–"}</dd></div>
                <div><dt className="text-muted-foreground">Last open</dt><dd className="font-medium">{pc.summary?.last_launch_ms != null ? `${(pc.summary.last_launch_ms / 1000).toFixed(1)} s` : "–"}</dd></div>
              </dl>
              {launchers.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {launchers.map(l => <span key={l.key} className="rounded bg-muted px-1.5 py-0.5 text-[11px]">{launcherLabel(l.key)}{l.running ? " ●" : ""}</span>)}
                </div>
              )}
              {(hasReport || (canAct && pc.linked)) && (
                <div className="mt-3 flex flex-wrap gap-1.5 border-t pt-3">
                  {hasReport && <Button size="sm" variant="secondary" className="h-7 px-2 text-xs" onClick={() => setViewing(pc.console_id)}><FileText className="mr-1.5 h-3.5 w-3.5" />View report</Button>}
                  {canAct && pc.linked && <>
                    <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={!!busy || !!wait} onClick={() => act("send_report", pc.console_id)}><RefreshCw className="mr-1.5 h-3.5 w-3.5" />Refresh</Button>
                    <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={!!busy || !!wait} onClick={() => act("rescan_games", pc.console_id)}>Rescan games</Button>
                    <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={!!busy || !!wait} onClick={() => act("close_launchers", pc.console_id)}>Close launchers</Button>
                  </>}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <PcReportSheet pc={viewed} settingsVersion={health?.settings_version ?? 0} waiting={viewed ? !!waiting[viewed.console_id] : false}
        canAct={canAct} busy={!!busy} onClose={() => setViewing(null)} onRefresh={() => viewed && act("send_report", viewed.console_id)} />
    </Panel>
  )
}

function PcReportSheet({ pc, settingsVersion, waiting, canAct, busy, onClose, onRefresh }: {
  pc: PcHealth | null; settingsVersion: number; waiting: boolean; canAct: boolean; busy: boolean; onClose: () => void; onRefresh: () => void
}) {
  const { format } = useTimeFormat()
  const view = reportView(pc?.report ?? (pc?.summary ? {
    kiosk_state: pc.summary.kiosk_state, settings_version: pc.summary.settings_version, app_version: pc.app_version,
    games: { cached_count: pc.summary.games_cached, last_launch_ms: pc.summary.last_launch_ms }, launchers: pc.summary.launchers, problems: pc.summary.problems,
  } : null), settingsVersion)
  const line = pc ? pcHealthLine(pc, settingsVersion) : null
  return (
    <Sheet open={!!pc} onOpenChange={open => { if (!open) onClose() }}>
      <SheetContent side="right" className="dashboard-module flex w-full flex-col gap-4 overflow-y-auto sm:max-w-lg">
        <SheetHeader className="text-left">
          <SheetTitle>{pc?.console_name} report</SheetTitle>
          <SheetDescription>
            {pc?.reported_at ? `Sent by the PC at ${formatClock(new Date(pc.reported_at), format, { fallback: "" })}` : "This PC hasn't sent a report yet."}
          </SheetDescription>
        </SheetHeader>
        {canAct && pc?.linked && (
          <Button variant="outline" size="sm" className="self-start" disabled={busy || waiting} onClick={onRefresh}>
            {waiting ? <><Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />Waiting for the PC…</> : <><RefreshCw className="mr-2 h-3.5 w-3.5" />Get a fresh report</>}
          </Button>
        )}
        <section>
          <h4 className="pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Problems</h4>
          {view.problems.length
            ? <ul className="space-y-1.5">{view.problems.map((p, i) => (
                <li key={i} className={cn("flex items-start gap-2 rounded-lg border px-3 py-2 text-sm",
                  p.severity === "bad" ? "border-red-500/40 bg-red-500/10 text-red-300" : "border-amber-500/40 bg-amber-500/10 text-amber-200")}>
                  {p.severity === "bad" ? <XCircle className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}{p.text}
                </li>))}</ul>
            : <p className={cn("flex items-center gap-2 text-sm", line?.tone === "ok" ? "text-emerald-400" : "text-muted-foreground")}>
                <CheckCircle2 className="h-4 w-4" />{line?.tone === "ok" ? "No problems reported." : line?.text}</p>}
        </section>
        <ReportGrid title="PC" rows={view.overview} />
        <ReportGrid title="Games" rows={view.games} />
        <section>
          <h4 className="pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Launchers</h4>
          {view.launchers.length ? (
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1 font-normal">Launcher</th><th className="font-normal">Installed</th><th className="font-normal">Running</th><th className="font-normal">Signed in</th></tr></thead>
              <tbody>{view.launchers.map(l => (
                <tr key={l.key} className="border-t">
                  <td className="py-1.5 font-medium">{l.label}{l.version ? <span className="ml-1 text-xs text-muted-foreground">{l.version}</span> : null}</td>
                  <td><Mark v={l.installed} /></td><td><Mark v={l.running} /></td><td><Mark v={l.signedIn} /></td>
                </tr>))}</tbody>
            </table>
          ) : <p className="text-sm text-muted-foreground">No launcher info in this report.</p>}
        </section>
      </SheetContent>
    </Sheet>
  )
}

function ReportGrid({ title, rows }: { title: string; rows: { label: string; value: string }[] }) {
  return (
    <section>
      <h4 className="pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h4>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl border p-3 text-sm">
        {rows.map(r => <div key={r.label}><dt className="text-xs text-muted-foreground">{r.label}</dt><dd className="font-medium">{r.value}</dd></div>)}
      </dl>
    </section>
  )
}

function Mark({ v }: { v?: boolean }) {
  if (v == null) return <span className="text-muted-foreground">–</span>
  return v ? <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-label="yes" /> : <XCircle className="h-4 w-4 text-muted-foreground" aria-label="no" />
}
