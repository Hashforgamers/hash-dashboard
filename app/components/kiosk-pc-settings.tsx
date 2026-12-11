"use client"
import { useCallback, useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { useAccess } from "@/app/context/AccessContext"
import { useSocket } from "@/app/context/SocketContext"
import { useTimeFormat } from "@/app/hooks/useTimeFormat"
import { formatClock } from "@/lib/time-format"
import { cafeCall } from "@/lib/cafe-api"
import {
  DEFAULT_KIOSK_SETTINGS, SCREENSAVER_STYLE_LABELS, parseImageUrls, pcHealthLine, settingsPatch,
  type KioskSettings, type KioskSettingsResponse, type LauncherKey, type PcHealth, type ScreensaverStyle,
} from "@/lib/kiosk-settings"

function Toggle({ label, hint, checked, disabled, onChange }: { label: string; hint?: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-start justify-between gap-4 py-2 text-sm">
      <span><span className="font-medium text-foreground">{label}</span>{hint && <span className="block text-xs text-muted-foreground">{hint}</span>}</span>
      <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} aria-label={label} />
    </label>
  )
}

function NumberField({ label, hint, value, min, max, disabled, onChange }: { label: string; hint?: string; value: number; min: number; max: number; disabled?: boolean; onChange: (v: number) => void }) {
  return (
    <label className="block py-2 text-sm">
      <span className="font-medium text-foreground">{label}</span>
      <Input type="number" className="mt-1 w-32" min={min} max={max} value={value} disabled={disabled}
        onChange={e => onChange(Math.max(min, Math.min(max, Math.round(Number(e.target.value) || min))))} />
      {hint && <span className="mt-1 block text-xs text-muted-foreground">{hint}</span>}
    </label>
  )
}

/** Settings > PC Kiosk: what the Hash kiosk app does on this cafe's PCs. */
export function KioskPcSettings({ vendorId }: { vendorId: number | null }) {
  const { activeStaff, can } = useAccess()
  const { socket } = useSocket()
  const { format } = useTimeFormat()
  const isOwner = activeStaff?.role === "owner"
  const canEdit = can("account.manage")
  const [data, setData] = useState<KioskSettingsResponse | null>(null)
  const [draft, setDraft] = useState<KioskSettings>(DEFAULT_KIOSK_SETTINGS)
  const [imageText, setImageText] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    if (!vendorId) return
    const result = await cafeCall<KioskSettingsResponse>(`/${vendorId}/kiosk-settings`)
    setData(result); setDraft(result.settings); setImageText(result.settings.screensaver.image_urls.join("\n")); setError("")
  }, [vendorId])

  useEffect(() => {
    let alive = true
    setLoading(true)
    load().catch(e => { if (alive) setError(e instanceof Error ? e.message : "Could not load PC kiosk settings.") })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [load, activeStaff?.id])

  const saved = data?.settings ?? DEFAULT_KIOSK_SETTINGS
  const withImages = useMemo(() => ({ ...draft, screensaver: { ...draft.screensaver, image_urls: parseImageUrls(imageText) } }), [draft, imageText])
  const patch = useMemo(() => settingsPatch(saved, withImages), [saved, withImages])
  const changed = Object.keys(patch).length > 0
  const locked = !canEdit || loading || saving || (data != null && !data.ready)

  const set = <S extends keyof KioskSettings, K extends keyof KioskSettings[S]>(section: S, key: K, value: KioskSettings[S][K]) =>
    setDraft(current => ({ ...current, [section]: { ...current[section], [key]: value } }))

  function toggleLauncher(key: LauncherKey, on: boolean) {
    const allowed = new Set(draft.launchers.allowed)
    if (on) allowed.add(key); else allowed.delete(key)
    set("launchers", "allowed", (data?.launcher_catalog ?? []).map(l => l.key).filter(k => allowed.has(k)))
  }

  async function save() {
    if (!vendorId || !data) return
    setSaving(true); setError("")
    try {
      const result = await cafeCall<KioskSettingsResponse>(`/${vendorId}/kiosk-settings`, { version: data.version, settings: patch }, "PUT")
      setData(result); setDraft(result.settings); setImageText(result.settings.screensaver.image_urls.join("\n"))
      toast.success("PC kiosk settings saved. Linked PCs apply them within a minute.")
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save PC kiosk settings.")
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    if (!socket) return
    // Another device saved: reload only when nothing is being edited here.
    const onUpdate = (payload: { vendor_id?: number; version?: number }) => {
      if (payload?.vendor_id !== vendorId || changed || saving) return
      if (data && payload.version != null && payload.version <= data.version) return
      void load().catch(() => {})
    }
    socket.on("kiosk.settings.updated", onUpdate)
    return () => { socket.off("kiosk.settings.updated", onUpdate) }
  }, [socket, vendorId, changed, saving, data, load])

  if (!vendorId) return null

  return (
    <div className="space-y-4">
      <Card className="content-card">
        <CardHeader>
          <CardTitle>PC Kiosk</CardTitle>
          <CardDescription>How the Hash kiosk app behaves on your gaming PCs. Changes reach every linked PC on its own, no restart needed.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {loading && <p className="text-sm text-muted-foreground">Loading…</p>}
          {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
          {data && !data.ready && <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200">These settings need the latest server update. You can look, but saving is off until it is live.</p>}
          {!canEdit && <p className="text-sm text-muted-foreground">Only the owner or a manager can change these settings.</p>}

          <section aria-labelledby="kiosk-session-end">
            <h3 id="kiosk-session-end" className="font-semibold">When a session's time runs out</h3>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {([["auto_end", "End automatically", "The PC locks at the end of paid time, as today."],
                 ["staff_decision", "Ask staff first", "5 minutes before the end you get an alert here to Extend or End. If nobody answers, the PC stays open a few minutes and that time is billed at the desk."]] as const).map(([mode, title, hint]) => (
                <label key={mode} className={`cursor-pointer rounded-lg border p-3 text-sm ${draft.session_end.mode === mode ? "border-primary bg-primary/5" : ""} ${!isOwner || locked ? "cursor-not-allowed opacity-70" : ""}`}>
                  <input type="radio" name="session-end-mode" className="mr-2" checked={draft.session_end.mode === mode} disabled={!isOwner || locked}
                    onChange={() => set("session_end", "mode", mode)} />
                  <span className="font-medium">{title}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">{hint}</span>
                </label>
              ))}
            </div>
            {draft.session_end.mode === "staff_decision" && (
              <NumberField label="Keep the PC open for (minutes) while staff decide" min={2} max={30} value={draft.session_end.hold_minutes}
                disabled={!isOwner || locked} onChange={v => set("session_end", "hold_minutes", v)}
                hint="Never runs into the next booking on that PC." />
            )}
            {!isOwner && <p className="text-xs text-muted-foreground">Only the owner can change this.</p>}
          </section>

          <section aria-labelledby="kiosk-screensaver">
            <h3 id="kiosk-screensaver" className="font-semibold">Screensaver</h3>
            <Toggle label="Show a screensaver on idle PCs" hint="Shown on the lock screen when no session is running. Any key, click or a new session wakes the PC."
              checked={draft.screensaver.enabled} disabled={locked} onChange={v => set("screensaver", "enabled", v)} />
            {draft.screensaver.enabled && (
              <div className="space-y-1 border-l pl-4">
                <NumberField label="Start after (minutes idle)" min={1} max={120} value={draft.screensaver.idle_minutes} disabled={locked} onChange={v => set("screensaver", "idle_minutes", v)} />
                <label className="block py-2 text-sm">
                  <span className="font-medium">Style</span>
                  <select className="mt-1 block w-64 rounded-md border bg-background p-2" value={draft.screensaver.style} disabled={locked}
                    onChange={e => set("screensaver", "style", e.target.value as ScreensaverStyle)}>
                    {(data?.screensaver_styles ?? (Object.keys(SCREENSAVER_STYLE_LABELS) as ScreensaverStyle[])).map(s => <option key={s} value={s}>{SCREENSAVER_STYLE_LABELS[s] ?? s}</option>)}
                  </select>
                </label>
                <label className="block py-2 text-sm">
                  <span className="font-medium">Message</span>
                  <Input className="mt-1" maxLength={140} value={draft.screensaver.message} disabled={locked} placeholder="e.g. Happy hours 2 to 5 PM"
                    onChange={e => set("screensaver", "message", e.target.value)} />
                </label>
                {draft.screensaver.style === "slideshow" && (
                  <label className="block py-2 text-sm">
                    <span className="font-medium">Slideshow images</span>
                    <textarea className="mt-1 block h-24 w-full rounded-md border bg-background p-2 text-xs" value={imageText} disabled={locked}
                      placeholder="One https:// image link per line (up to 10)" onChange={e => setImageText(e.target.value)} />
                  </label>
                )}
                <Toggle label="Show the booking QR on the screensaver" checked={draft.screensaver.show_booking_qr} disabled={locked} onChange={v => set("screensaver", "show_booking_qr", v)} />
              </div>
            )}
          </section>

          <section aria-labelledby="kiosk-launchers">
            <h3 id="kiosk-launchers" className="font-semibold">Game launchers inside a session</h3>
            <p className="text-xs text-muted-foreground">Gamers can open these launchers during their session and play from their own account. Only launchers installed on the PC appear.</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {(data?.launcher_catalog ?? []).map(l => (
                <label key={l.key} className="flex items-center gap-2 rounded-md border p-2 text-sm">
                  <input type="checkbox" checked={draft.launchers.allowed.includes(l.key)} disabled={locked} onChange={e => toggleLauncher(l.key, e.target.checked)} />
                  {l.label}
                </label>
              ))}
            </div>
            <Toggle label="Show launchers as tiles in the game list" checked={draft.launchers.show_launcher_tiles} disabled={locked} onChange={v => set("launchers", "show_launcher_tiles", v)} />
            <Toggle label="Close launchers and games when the session ends" hint="Recommended. The next gamer never lands in someone else's launcher." checked={draft.launchers.close_on_session_end} disabled={locked} onChange={v => set("launchers", "close_on_session_end", v)} />
            <Toggle label="Sign the gamer out of launchers at session end" hint="Clears the launcher's saved login so the next gamer can't use the account. Cafe-owned accounts stay signed in when this is off." checked={draft.launchers.sign_out_on_session_end} disabled={locked} onChange={v => set("launchers", "sign_out_on_session_end", v)} />
            <Toggle label="Keep launchers running in the background between sessions" hint="Games open faster. Launchers still restart signed out if the option above is on." checked={draft.launchers.keep_running_between_sessions} disabled={locked} onChange={v => set("launchers", "keep_running_between_sessions", v)} />
          </section>

          <section aria-labelledby="kiosk-games">
            <h3 id="kiosk-games" className="font-semibold">Game loading</h3>
            <Toggle label="Remember the game list on each PC" hint="The launcher opens instantly with the saved list and refreshes in the background, instead of scanning the disk every session." checked={draft.games.cache_enabled} disabled={locked} onChange={v => set("games", "cache_enabled", v)} />
            {draft.games.cache_enabled && <NumberField label="Rescan installed games every (hours)" min={1} max={168} value={draft.games.rescan_hours} disabled={locked} onChange={v => set("games", "rescan_hours", v)} />}
            <Toggle label="Warm up launchers while the PC is idle" hint="Starts allowed launchers in the background so games open quickly." checked={draft.games.prewarm_launchers} disabled={locked} onChange={v => set("games", "prewarm_launchers", v)} />
            <Toggle label="Show a loading screen while a game opens" hint="Covers the screen with the game's art and progress, instead of a black screen with the timer." checked={draft.switching.transition_screen} disabled={locked} onChange={v => set("switching", "transition_screen", v)} />
            <NumberField label="Give up on a game that has not opened after (seconds)" min={15} max={300} value={draft.switching.launch_timeout_seconds} disabled={locked} onChange={v => set("switching", "launch_timeout_seconds", v)} hint="The gamer goes back to the game list with a message instead of a stuck screen." />
          </section>

          <section aria-labelledby="kiosk-troubleshoot">
            <h3 id="kiosk-troubleshoot" className="font-semibold">Troubleshoot panel</h3>
            <Toggle label="Allow the troubleshoot panel on PCs" hint="Lets staff check the connection, rescan games, restart a stuck launcher and send a report from the PC." checked={draft.troubleshoot.enabled} disabled={locked} onChange={v => set("troubleshoot", "enabled", v)} />
            {draft.troubleshoot.enabled && <Toggle label="Ask for the owner PIN to open it" checked={draft.troubleshoot.require_owner_pin} disabled={locked} onChange={v => set("troubleshoot", "require_owner_pin", v)} />}
          </section>

          <div className="flex flex-wrap items-center gap-3">
            <Button disabled={locked || !changed} onClick={save}>{saving ? "Saving…" : "Save PC kiosk settings"}</Button>
            {changed && <Button variant="outline" disabled={saving} onClick={() => { setDraft(saved); setImageText(saved.screensaver.image_urls.join("\n")) }}>Discard changes</Button>}
            {data?.updated_at && <span className="text-xs text-muted-foreground">Last saved {formatClock(new Date(data.updated_at), format, { fallback: "" })}{data.updated_by ? ` by ${data.updated_by}` : ""}</span>}
          </div>
        </CardContent>
      </Card>
      <KioskPcHealth vendorId={vendorId} />
    </div>
  )
}

type HealthResponse = { items: PcHealth[]; settings_version: number }

/** Per-PC health from the kiosk's reports, with remote troubleshoot actions. */
export function KioskPcHealth({ vendorId }: { vendorId: number }) {
  const { can } = useAccess()
  const { socket } = useSocket()
  const { format } = useTimeFormat()
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    const result = await cafeCall<HealthResponse>(`/${vendorId}/kiosk-pcs`)
    setHealth(result); setError("")
  }, [vendorId])

  useEffect(() => {
    let alive = true
    load().catch(e => { if (alive) setError(e instanceof Error ? e.message : "Could not load PCs.") })
    const refresh = () => { void load().catch(() => {}) }
    socket?.on("kiosk.report.updated", refresh)
    const poll = window.setInterval(refresh, 60000)
    return () => { alive = false; socket?.off("kiosk.report.updated", refresh); window.clearInterval(poll) }
  }, [load, socket])

  async function act(action: string, consoleId?: number) {
    setBusy(`${action}:${consoleId ?? "all"}`)
    try {
      const result = await cafeCall<{ sent_to: number }>(`/${vendorId}/kiosk-pcs/troubleshoot`, consoleId == null ? { action } : { action, console_id: consoleId })
      toast.success(`Sent to ${result.sent_to} PC${result.sent_to === 1 ? "" : "s"}.`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not reach the PC.")
    } finally {
      setBusy(null)
    }
  }

  const canAct = can("gaming.manage")
  return (
    <Card className="content-card">
      <CardHeader>
        <CardTitle>PC health</CardTitle>
        <CardDescription>What each PC last reported: kiosk version, cached games and launchers. Ask a PC for a fresh report or to rescan its games.</CardDescription>
      </CardHeader>
      <CardContent>
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        {canAct && !!health?.items.length && (
          <div className="mb-3 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={!!busy} onClick={() => act("send_report")}>Get report from all PCs</Button>
            <Button size="sm" variant="outline" disabled={!!busy} onClick={() => act("rescan_games")}>Rescan games on all PCs</Button>
          </div>
        )}
        {health && !health.items.length && <p className="text-sm text-muted-foreground">No PCs yet.</p>}
        <ul className="divide-y">
          {health?.items.map(pc => {
            const line = pcHealthLine(pc, health.settings_version)
            const tone = line.tone === "ok" ? "text-emerald-400" : line.tone === "warn" ? "text-amber-300" : "text-red-400"
            const launchers = pc.summary?.launchers?.filter(l => l.installed).map(l => l.key).join(", ")
            return (
              <li key={pc.console_id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium">{pc.console_name} <span className={`ml-2 text-xs ${tone}`}>{line.text}</span></p>
                  <p className="text-xs text-muted-foreground">
                    {pc.app_version ? `Kiosk ${pc.app_version}` : "Kiosk version unknown"}
                    {pc.summary?.games_cached != null && ` · ${pc.summary.games_cached} games cached`}
                    {pc.summary?.last_launch_ms != null && ` · last game opened in ${(pc.summary.last_launch_ms / 1000).toFixed(1)} s`}
                    {launchers ? ` · ${launchers}` : ""}
                    {pc.reported_at && ` · reported ${formatClock(new Date(pc.reported_at), format, { fallback: "" })}`}
                  </p>
                </div>
                {canAct && pc.linked && (
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" disabled={!!busy} onClick={() => act("send_report", pc.console_id)}>Get report</Button>
                    <Button size="sm" variant="outline" disabled={!!busy} onClick={() => act("rescan_games", pc.console_id)}>Rescan games</Button>
                    <Button size="sm" variant="outline" disabled={!!busy} onClick={() => act("close_launchers", pc.console_id)}>Close launchers</Button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}
