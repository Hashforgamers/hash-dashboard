"use client"
import { useMemo, useState } from "react"
import { tvHttp } from "@/lib/tv-http"
import { toast } from "sonner"
import {
  BellRing, CheckSquare, Gamepad2, Link2, Loader2, Lock, LockOpen, MessageSquare, MoreHorizontal, Power, RotateCcw,
  FileText, ShieldAlert, SlidersHorizontal, Square, TriangleAlert, X, Timer, Tv, Volume2, Wifi, WifiOff, Wrench, Download, MonitorPlay, MonitorOff,
} from "lucide-react"
import { DASHBOARD_URL } from "@/src/config/env"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"
import { useTimeFormat } from "@/app/hooks/useTimeFormat"
import { formatClock } from "@/lib/time-format"
import ConsoleLockPanel from "@/app/components/console-lock-panel"
import { Empty, Stat, Tone } from "@/app/components/pc-manage/shared"
import { TvOwnSettingsDialog } from "./tv-own-settings"
import { TvReportDialog } from "./tv-report-dialog"
import {
  COMMAND_LABELS, CONSOLE_STATIONS, ROLE_RANK, actionText, ago, appUpdateState, canMaintain, commandBlock, consolePowerLabel, counts, errorText, minutesLeft,
  needsAttention, pairedTvs, tvStatus, type TvCommandType, type TvFleet, type TvStation,
} from "@/lib/ps-tv"

const api = (vendorId: number, path = "") => `${DASHBOARD_URL}/api/vendors/${vendorId}/console-devices${path}`

type Ask = { kind: "message" | "volume" | "maintenance"; targets: TvStation[] }

const MENU: { type: TvCommandType; icon: typeof Lock }[] = [
  { type: "CONSOLE_WAKE", icon: Power }, { type: "CONSOLE_STANDBY", icon: Power },
  { type: "SCREEN_ON", icon: MonitorPlay }, { type: "SCREEN_OFF", icon: MonitorOff },
  { type: "HDMI_TEST", icon: MonitorPlay }, { type: "RESTART_APP", icon: RotateCcw },
  { type: "REBOOT_TV", icon: RotateCcw }, { type: "UPDATE_APP", icon: Download },
]

/** Every console station with its TV: live state, session time, and the actions staff need at the desk. */
export function TvsPanel({ vendorId, fleet, available, refresh }: {
  vendorId: number; fleet: TvFleet | null; available: boolean; refresh: () => Promise<void> | void
}) {
  const { format } = useTimeFormat()
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState<string | null>(null)
  const [details, setDetails] = useState<TvStation | null>(null)
  const [ask, setAsk] = useState<Ask | null>(null)
  const [pairing, setPairing] = useState(false)
  const [onlyProblems, setOnlyProblems] = useState(false)
  const [own, setOwn] = useState<TvStation[] | null>(null)
  const [report, setReport] = useState<TvStation | null>(null)

  const stations = useMemo(() => CONSOLE_STATIONS(fleet?.stations || []), [fleet])
  const tvs = useMemo(() => pairedTvs(stations), [stations])
  const c = counts(fleet?.stations || [])
  const chosen = tvs.filter(s => selected.has(s.device!.deviceId))

  const problems = tvs.filter(needsAttention)
  const filtering = onlyProblems && problems.length > 0
  const shown = filtering ? problems : stations
  const fleetReady = !!fleet?.features?.fleet
  const manager = ROLE_RANK[fleet?.role || "staff"] >= ROLE_RANK.manager

  if (!available) return <Empty icon={Tv} title="PS TV is not enabled on the server yet">Run the console lock migration on the server, then reload this page.</Empty>
  if (!fleet) return <div className="flex justify-center p-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>

  async function send(targets: TvStation[], commandType: TvCommandType, extra: Record<string, unknown> = {}) {
    if (!targets.length || busy) return
    setBusy(commandType)
    try {
      if (targets.length === 1) {
        await tvHttp.post(api(vendorId, `/${targets[0].device!.deviceId}/commands`), { commandType, ...extra })
        if (!targets[0].device!.online && fleet?.queueable?.includes(commandType)) toast.info(`${targets[0].stationName} is offline. ${COMMAND_LABELS[commandType]} will run when it is back.`)
        else toast.success(`${COMMAND_LABELS[commandType]} sent to ${targets[0].stationName}`)
      } else {
        const r = (await tvHttp.post(api(vendorId, "/commands"), { commandType, deviceIds: targets.map(s => s.device!.deviceId), ...extra })).data
        if (r.refused) toast.warning(`${COMMAND_LABELS[commandType]}: sent to ${r.sent}, ${r.refused} TV${r.refused === 1 ? "" : "s"} refused`)
        else toast.success(`${COMMAND_LABELS[commandType]} sent to ${r.sent} TVs`)
      }
      await refresh()
    } catch (e) { toast.error(errorText(e)) } finally { setBusy(null) }
  }

  async function cancel(s: TvStation, commandId: string) {
    if (busy) return
    setBusy(commandId)
    try {
      await tvHttp.post(api(vendorId, `/${s.device!.deviceId}/commands/${commandId}/cancel`))
      toast.success("Cancelled")
    } catch (e) { toast.error(errorText(e)) } finally { setBusy(null); void refresh() }
  }

  const toggle = (id: number) => setSelected(prev => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next })
  const allSelected = tvs.length > 0 && chosen.length === tvs.length

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="TVs online" value={`${c.online}/${c.paired}`} icon={Wifi} tone={c.offline ? "warn" : "ok"} hint={c.offline ? `${c.offline} offline` : "All connected"} />
        <Stat label="In session" value={c.inSession} icon={Gamepad2} tone="busy" />
        {fleet.stations.some(s => s.issues) ? (
          <button type="button" className="text-left" aria-pressed={filtering} disabled={!problems.length} onClick={() => setOnlyProblems(v => !v)}>
            <Stat label="Need attention" value={problems.length} icon={TriangleAlert} tone={problems.length ? "warn" : "ok"} hint={filtering ? "Showing only these. Press to show all" : problems.length ? "Press to show only these" : "No problems found"} />
          </button>
        ) : <Stat label="Not securely locked" value={c.notSecure} icon={ShieldAlert} tone={c.notSecure ? "warn" : undefined} hint="Idle TVs without a confirmed lock" />}
        <Stat label="Consoles without a TV" value={c.unpaired} icon={Tv} hint={c.unpaired ? "Pair a TV to lock them" : "Every console has a TV"} />
        <div className="flex items-center justify-center rounded-2xl border border-dashed p-3">
          <Button size="sm" onClick={() => setPairing(true)}><Link2 className="mr-1.5 h-4 w-4" />Pair a TV</Button>
        </div>
      </div>

      {tvs.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card px-3 py-2 text-sm">
          <button className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground" onClick={() => setSelected(allSelected ? new Set() : new Set(tvs.map(s => s.device!.deviceId)))}>
            {allSelected ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}{chosen.length ? `${chosen.length} selected` : "Select TVs"}
          </button>
          <span className="flex-1" />
          <Button size="sm" variant="outline" disabled={!chosen.length || !!busy} onClick={() => send(chosen, "LOCK")}><Lock className="mr-1 h-4 w-4" />Lock</Button>
          <Button size="sm" variant="outline" disabled={!chosen.length || !!busy || !fleet.features?.psTvV2} onClick={() => setAsk({ kind: "message", targets: chosen })}><MessageSquare className="mr-1 h-4 w-4" />Message</Button>
          <Button size="sm" variant="outline" disabled={!chosen.length || !!busy || !fleet.features?.psTvV2} onClick={() => send(chosen, "CONSOLE_STANDBY")}><Power className="mr-1 h-4 w-4" />Console standby</Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button size="sm" variant="outline" disabled={!chosen.length || !!busy || !fleet.features?.psTvV2}><MoreHorizontal className="mr-1 h-4 w-4" />More</Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              {fleetReady && <><DropdownMenuItem disabled={!manager} onSelect={() => setOwn(chosen)}><SlidersHorizontal className="mr-2 h-4 w-4" />Settings and pictures{!manager && <span className="ml-auto text-[10px] text-muted-foreground">Managers only</span>}</DropdownMenuItem><DropdownMenuSeparator /></>}
              <DropdownMenuItem onSelect={() => setAsk({ kind: "volume", targets: chosen })}><Volume2 className="mr-2 h-4 w-4" />Set volume</DropdownMenuItem>
              {MENU.filter(m => m.type !== "HDMI_TEST").map(({ type, icon: Icon }) => {
                const managers = fleet.commandRoles?.[type] === "manager" && !manager
                return <DropdownMenuItem key={type} disabled={managers} onSelect={() => send(chosen, type)}><Icon className="mr-2 h-4 w-4" />{COMMAND_LABELS[type]}{managers && <span className="ml-auto text-[10px] text-muted-foreground">Managers only</span>}</DropdownMenuItem>
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}

      {!stations.length ? (
        <Empty icon={Tv} title="No console stations yet">Add your PS5, PS4 or Xbox stations under Gaming Stations, then pair a TV to each one.</Empty>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map(s => {
            const status = tvStatus(s)
            const left = minutesLeft(s)
            const power = consolePowerLabel(s.device?.heartbeat)
            const beat = s.device?.heartbeat
            const id = s.device?.deviceId
            const lockBlock = commandBlock(s, "LOCK", fleet), unlockBlock = commandBlock(s, "UNLOCK", fleet)
            return (
              <div key={s.stationId} className={cn("rounded-2xl border bg-[var(--dash-module-surface-bg)] p-4", id && selected.has(id) && "ring-1 ring-primary")}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2">
                    {id && <button aria-label="Select TV" className="mt-0.5 text-muted-foreground" onClick={() => toggle(id)}>{selected.has(id) ? <CheckSquare className="h-4 w-4 text-primary" /> : <Square className="h-4 w-4" />}</button>}
                    <div className="min-w-0">
                      <p className="truncate font-medium">{s.stationName}</p>
                      <p className="text-xs text-muted-foreground">{s.consoleType}{s.hdmiInput ? ` · ${s.hdmiInput.replace("_", " ")}` : ""}{s.device ? ` · ${[s.device.tvManufacturer, s.device.tvModel].filter(Boolean).join(" ") || "TV"}` : ""}</p>
                    </div>
                  </div>
                  <Tone tone={status.tone}>{status.label}</Tone>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg border px-2.5 py-1.5"><p className="text-muted-foreground">Session</p>
                    <p className="font-medium">{left != null ? <><Timer className="mr-1 inline h-3 w-3" />{left} min left · ends {formatClock(new Date(s.session!.expiresAt!), format, { fallback: "--" })}</> : s.session ? s.session.status.toLowerCase() : "None"}</p></div>
                  <div className="rounded-lg border px-2.5 py-1.5"><p className="text-muted-foreground">Console</p>
                    <p className="font-medium">{power || (beat?.hdmiSignal === false ? "No HDMI signal" : beat?.hdmiSignal ? "Signal on HDMI" : "Unknown")}</p></div>
                </div>

                {s.device && (
                  <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">{s.device.online ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}seen {ago(s.device.lastHeartbeatAt)}</span>
                    {beat?.volume != null && <span className="inline-flex items-center gap-1"><Volume2 className="h-3 w-3" />{beat.muted ? "muted" : `${beat.volume}%`}</span>}
                    {s.device.appVersion && <span>App {s.device.heartbeat?.appVersion || s.device.appVersion}</span>}
                    {(() => { const u = appUpdateState(s, fleet.app); return u ? <span className={u.tone === "bad" ? "text-red-400" : "text-amber-300"}>{u.label}</span> : null })()}
                    {s.display?.maintenance?.active && s.display.maintenance.until && <span className="text-amber-300">Maintenance until {formatClock(new Date(s.display.maintenance.until), format, { fallback: "--" })}</span>}
                  </p>
                )}
                {s.offlineReason && <p className="mt-1 text-xs text-red-400">{s.offlineReason.label}.</p>}
                {(s.issues || []).filter(i => i.code !== "OFFLINE" && i.code !== "OFFLINE_DURING_SESSION").map(i =>
                  <p key={i.code} className="mt-1 flex items-start gap-1.5 text-xs text-amber-300"><TriangleAlert className="mt-0.5 h-3 w-3 shrink-0" />{i.message}</p>)}
                {(s.actions || []).map(a => (
                  <div key={a.commandId} className="mt-2 rounded-lg border px-2.5 py-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2"><span className="min-w-0">{actionText(a)}</span>
                      <button type="button" className="inline-flex shrink-0 items-center gap-1 text-muted-foreground hover:text-foreground disabled:opacity-50" disabled={!!busy || (fleet.commandRoles?.[a.commandType] === "manager" && !manager)} onClick={() => cancel(s, a.commandId)}><X className="h-3 w-3" />Cancel</button></div>
                    {a.progress != null && <div className="mt-1.5 h-1 rounded-full bg-muted"><div className="h-1 rounded-full bg-primary" style={{ width: `${a.progress}%` }} /></div>}
                  </div>
                ))}
                {!!s.ownSettings?.length && <p className="mt-1 text-xs text-muted-foreground">Has its own settings</p>}
                {s.display?.warning && s.display.security === "NOT_SECURE" && <p className="mt-1 text-xs text-amber-300">{s.display.warning}.</p>}

                <div className="mt-3 flex flex-wrap gap-2">
                  {!s.device ? (
                    <Button size="sm" variant="outline" onClick={() => setPairing(true)}><Link2 className="mr-1 h-4 w-4" />Pair TV</Button>
                  ) : (
                    <>
                      <Button size="sm" variant="outline" disabled={!!busy || !!lockBlock} onClick={() => send([s], "LOCK")}><Lock className="mr-1 h-4 w-4" />Lock</Button>
                      <Button size="sm" variant="outline" disabled={!!busy || !!unlockBlock} title={unlockBlock || undefined} onClick={() => send([s], "UNLOCK")}><LockOpen className="mr-1 h-4 w-4" />Unlock</Button>
                      <Button size="sm" variant="outline" disabled={!!busy || !!commandBlock(s, "SHOW_MESSAGE", fleet)} title={commandBlock(s, "SHOW_MESSAGE", fleet) || undefined} onClick={() => setAsk({ kind: "message", targets: [s] })}><BellRing className="mr-1 h-4 w-4" />Message</Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild><Button size="sm" variant="ghost" aria-label="More actions"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-60">
                          <DropdownMenuLabel>{s.stationName}</DropdownMenuLabel>
                          <DropdownMenuItem disabled={!!canMaintain(s, fleet)} onSelect={() => setAsk({ kind: "maintenance", targets: [s] })}>
                            <Wrench className="mr-2 h-4 w-4" />Unlock for maintenance{canMaintain(s, fleet) && <span className="ml-auto text-[10px] text-muted-foreground">{canMaintain(s, fleet)}</span>}
                          </DropdownMenuItem>
                          <DropdownMenuItem disabled={!!commandBlock(s, "SET_VOLUME", fleet)} onSelect={() => setAsk({ kind: "volume", targets: [s] })}><Volume2 className="mr-2 h-4 w-4" />Set volume</DropdownMenuItem>
                          <DropdownMenuSeparator />
                          {MENU.map(({ type, icon: Icon }) => {
                            const block = commandBlock(s, type, fleet)
                            return <DropdownMenuItem key={type} disabled={!!block} onSelect={() => send([s], type)}>
                              <Icon className="mr-2 h-4 w-4" />{COMMAND_LABELS[type]}{block && <span className="ml-auto text-[10px] text-muted-foreground">{block}</span>}
                            </DropdownMenuItem>
                          })}
                          <DropdownMenuSeparator />
                          {fleetReady && <>
                            <DropdownMenuItem disabled={!manager} onSelect={() => setOwn([s])}><SlidersHorizontal className="mr-2 h-4 w-4" />Settings for this TV{!manager && <span className="ml-auto text-[10px] text-muted-foreground">Managers only</span>}</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setReport(s)}><FileText className="mr-2 h-4 w-4" />TV reports</DropdownMenuItem>
                          </>}
                          <DropdownMenuItem onSelect={() => setDetails(s)}><Tv className="mr-2 h-4 w-4" />TV details, move, unpair</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <Dialog open={!!details} onOpenChange={open => { if (!open) { setDetails(null); void refresh() } }}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader><DialogTitle>{details?.stationName} · PS TV</DialogTitle></DialogHeader>
          {details && <ConsoleLockPanel key={details.stationId} vendorId={vendorId} consoleId={details.stationId} onChanged={() => { void refresh() }} />}
        </DialogContent>
      </Dialog>

      {ask && <AskDialog ask={ask} fleet={fleet} busy={!!busy} onClose={() => setAsk(null)} onSend={async (type, extra) => { await send(ask.targets, type, extra); setAsk(null) }} />}
      {own && <TvOwnSettingsDialog vendorId={vendorId} stations={own} onClose={() => setOwn(null)} onSaved={() => { setOwn(null); void refresh() }} />}
      {report && <TvReportDialog vendorId={vendorId} station={fleet.stations.find(s => s.stationId === report.stationId) || report} block={commandBlock(report, "SEND_REPORT", fleet)}
        onAsk={() => send([report], "SEND_REPORT")} onClose={() => setReport(null)} />}
      {pairing && <PairDialog vendorId={vendorId} stations={stations} onClose={() => setPairing(false)} onPaired={() => { setPairing(false); void refresh() }} />}
    </div>
  )
}

function AskDialog({ ask, fleet, busy, onClose, onSend }: {
  ask: Ask; fleet: TvFleet; busy: boolean; onClose: () => void; onSend: (type: TvCommandType, extra: Record<string, unknown>) => Promise<void>
}) {
  const [text, setText] = useState("")
  const [seconds, setSeconds] = useState(15)
  const [level, setLevel] = useState(ask.targets[0]?.device?.heartbeat?.volume ?? 30)
  const [muted, setMuted] = useState(!!ask.targets[0]?.device?.heartbeat?.muted)
  const [minutes, setMinutes] = useState(15)
  const names = ask.targets.map(s => s.stationName).join(", ")
  const title = ask.kind === "message" ? "Show a message on the TV" : ask.kind === "volume" ? "Set TV volume" : "Unlock for maintenance"
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{names}</DialogDescription></DialogHeader>
        {ask.kind === "message" && (
          <div className="space-y-3">
            <Input autoFocus maxLength={200} placeholder="e.g. Your 1 hour is up in 5 minutes. Extend at the desk." value={text} onChange={e => setText(e.target.value)} />
            <label className="flex items-center gap-2 text-sm text-muted-foreground">Show for
              <Input type="number" min={5} max={120} className="w-20" value={seconds} onChange={e => setSeconds(Number(e.target.value))} />seconds</label>
          </div>
        )}
        {ask.kind === "volume" && (
          <div className="space-y-3">
            <input type="range" min={0} max={100} value={level} onChange={e => setLevel(Number(e.target.value))} className="w-full" aria-label="Volume" />
            <div className="flex items-center justify-between text-sm"><span>{level}%</span>
              <label className="flex items-center gap-2">Mute <Switch checked={muted} onCheckedChange={setMuted} /></label></div>
          </div>
        )}
        {ask.kind === "maintenance" && (
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">The TV goes to the console with no paid session, for updates, game installs or fixing the console. It locks again by itself when the time is up, or when you press Lock.</p>
            <label className="flex items-center gap-2">For
              <Input type="number" min={1} max={240} className="w-20" value={minutes} onChange={e => setMinutes(Number(e.target.value))} />minutes</label>
            {fleet.role === "staff" && <p className="text-xs text-amber-300">Only a manager or the owner can do this.</p>}
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={busy || (ask.kind === "message" && !text.trim())} onClick={() => {
            if (ask.kind === "message") return onSend("SHOW_MESSAGE", { params: { text: text.trim(), seconds: Math.max(5, Math.min(120, seconds || 15)) } })
            if (ask.kind === "volume") return onSend("SET_VOLUME", { params: { level, muted } })
            return onSend("UNLOCK", { maintenanceMinutes: Math.max(1, Math.round(minutes || 15)) })
          }}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Send</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function PairDialog({ vendorId, stations, onClose, onPaired }: { vendorId: number; stations: TvStation[]; onClose: () => void; onPaired: () => void }) {
  const free = stations.filter(s => !s.linked)
  const [code, setCode] = useState("")
  const [station, setStation] = useState(free[0]?.stationId ? String(free[0].stationId) : "")
  const [input, setInput] = useState("HDMI_1")
  const [busy, setBusy] = useState(false)
  async function approve() {
    setBusy(true)
    try {
      await tvHttp.post(api(vendorId, "/pairing/approve"), { pairingCode: code, consoleId: Number(station), hdmiInput: input || undefined })
      toast.success("Pairing approved. The TV finishes setup on its own.")
      onPaired()
    } catch (e) { toast.error(errorText(e)) } finally { setBusy(false) }
  }
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Pair a TV</DialogTitle>
          <DialogDescription>Open the Hash PS TV app on the TV. It shows an 8-character code. Enter it here and pick the console it plays.</DialogDescription></DialogHeader>
        {!free.length ? <p className="text-sm text-muted-foreground">Every console station already has a TV. Unpair one first, or add a station under Gaming Stations.</p> : (
          <div className="grid gap-3 text-sm">
            <label className="grid gap-1">Code on the TV<Input autoFocus className="font-mono uppercase" placeholder="ABCD-2345" maxLength={9} value={code} onChange={e => setCode(e.target.value.toUpperCase())} /></label>
            <label className="grid gap-1">Console station
              <select className="h-9 rounded-md border bg-transparent px-2" value={station} onChange={e => setStation(e.target.value)}>
                {free.map(s => <option key={s.stationId} value={s.stationId}>{s.stationName} ({s.consoleType})</option>)}
              </select></label>
            <label className="grid gap-1">TV input the console is plugged into<Input placeholder="HDMI_1" maxLength={32} value={input} onChange={e => setInput(e.target.value.toUpperCase())} /></label>
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={busy || !free.length || code.replace("-", "").length !== 8 || !station} onClick={approve}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Approve pairing</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
