"use client"
import { useCallback, useEffect, useMemo, useState } from "react"
import {
  Cpu, FolderUp, Gamepad2, HardDrive, Loader2, Lock, Monitor, MonitorOff, MonitorPlay, MoreHorizontal, Power, RefreshCw, Send, Sparkles,
  Unlock, Wifi, X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { toast } from "sonner"
import { useAccess } from "@/app/context/AccessContext"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { useSocket } from "@/app/context/SocketContext"
import { cafeCall } from "@/lib/cafe-api"
import { cn } from "@/lib/utils"
import {
  ago, describeCommand, fleetCounts, formatBytes, isOpen, lowestDisk, nowPlayingLabel, pcStatus, remoteSupport, roleAtLeast, windowsName,
  type Command, type FleetResponse, type Pc, type RemoteMode,
} from "@/lib/pc-manage"
import type { StartOptions } from "@/lib/pc-remote-control"
import { RemoteConnectDialog, RemoteDesktopView, type RemoteRequest } from "./remote-desktop"
import { ActionDialog } from "./action-dialog"
import { Empty, Stat, StatusChip, Tone, sendAction } from "./shared"
import { SectionSkeleton } from "@/components/ui/section-skeleton"

type Filter = "all" | "session" | "idle" | "offline" | "attention"
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" }, { id: "session", label: "In session" }, { id: "idle", label: "Free" },
  { id: "offline", label: "Offline" }, { id: "attention", label: "Needs attention" },
]

export function usePcFleet(vendorId: number | null) {
  const { socket } = useSocket()
  const [data, setData] = useState<FleetResponse | null>(null)
  const [error, setError] = useState("")
  const load = useCallback(async () => {
    if (!vendorId) return
    try { setData(await cafeCall<FleetResponse>(`/${vendorId}/pc-fleet`)); setError("") }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load PCs") }
  }, [vendorId])
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t) }, [load])
  useEffect(() => {
    if (!socket) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const soon = () => { if (timer) return; timer = setTimeout(() => { timer = null; load() }, 1200) }
    const events = ["pc.command.updated", "pc.inventory.updated", "kiosk.report.updated", "pc.activity.updated", "pc.remote_control.updated"]
    events.forEach(e => socket.on(e, soon))
    return () => { events.forEach(e => socket.off(e, soon)); if (timer) clearTimeout(timer) }
  }, [socket, load])
  return { data, error, load }
}

function matches(pc: Pc, f: Filter) {
  const s = pcStatus(pc)
  if (f === "all") return true
  if (f === "session") return s.tone === "busy"
  if (f === "offline") return s.tone === "off"
  if (f === "attention") return s.tone === "warn" || s.tone === "bad"
  return pc.online && s.tone !== "busy"
}

export function PcsPanel({ vendorId, onOpenScreens }: { vendorId: number; onOpenScreens: (consoleId?: number) => void }) {
  const { data, error, load } = usePcFleet(vendorId)
  const [filter, setFilter] = useState<Filter>("all")
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [dialog, setDialog] = useState<{ pcs: Pc[]; preset?: { action: string; params?: Record<string, unknown> } | null } | null>(null)
  const [detail, setDetail] = useState<number | null>(null)
  const [connect, setConnect] = useState<RemoteRequest | null>(null)
  const [remote, setRemote] = useState<{ pc: Pc; opts: StartOptions } | null>(null)
  const openRemote = (pc: Pc, mode: RemoteMode = "control") => setConnect({ pc, mode })

  const items = useMemo(() => data?.items || [], [data])
  const shown = useMemo(() => items.filter(p => matches(p, filter)), [items, filter])
  const counts = useMemo(() => fleetCounts(items), [items])
  const chosen = items.filter(p => selected.has(p.console_id))
  const toggle = (id: number) => setSelected(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  if (error && !data) return <Empty icon={MonitorOff} title="Couldn't load your PCs">{error}</Empty>
  if (!data) return <SectionSkeleton variant="table" className="p-6" label="Loading PCs" />
  if (!items.length) return <Empty icon={Monitor} title="No PCs yet">Add your PCs under Gaming Stations, then install and link the Hash kiosk app on each PC.</Empty>

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="PCs online" value={`${counts.online} / ${counts.total}`} tone="ok" />
        <Stat label="In session" value={counts.inSession} tone="busy" />
        <Stat label="Offline" value={counts.offline} />
        <Stat label="Need attention" value={counts.attention} tone={counts.attention ? "warn" : undefined} />
        <Stat label="Game updates waiting" value={counts.updates} tone={counts.updates ? "warn" : undefined} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map(f => (
          <Button key={f.id} size="sm" variant={filter === f.id ? "default" : "outline"} onClick={() => setFilter(f.id)}>{f.label}</Button>
        ))}
        <div className="ml-auto flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setSelected(selected.size === shown.length ? new Set() : new Set(shown.map(p => p.console_id)))}>
            {selected.size === shown.length && shown.length ? "Clear selection" : "Select all"}
          </Button>
          <Button size="sm" variant="outline" onClick={() => { sendAction(vendorId, "send_report", "all"); load() }}><RefreshCw className="mr-1.5 h-3.5 w-3.5" />Refresh all</Button>
        </div>
      </div>

      {selected.size > 0 && (
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-primary/40 bg-card/95 px-4 py-2.5 backdrop-blur">
          <span className="text-sm font-medium">{selected.size} selected</span>
          <Button size="sm" onClick={() => setDialog({ pcs: chosen })}><Sparkles className="mr-1.5 h-3.5 w-3.5" />Actions</Button>
          <Button size="sm" variant="outline" onClick={() => setDialog({ pcs: chosen, preset: { action: "show_message" } })}><Send className="mr-1.5 h-3.5 w-3.5" />Message</Button>
          <Button size="sm" variant="outline" onClick={() => setDialog({ pcs: chosen, preset: { action: "cleanup_disk" } })}>Clean up</Button>
          <Button size="sm" variant="outline" onClick={() => setDialog({ pcs: chosen, preset: { action: "restart_pc" } })}><Power className="mr-1.5 h-3.5 w-3.5" />Restart</Button>
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSelected(new Set())}><X className="h-4 w-4" /></Button>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {shown.map(pc => <PcCard key={pc.console_id} pc={pc} selected={selected.has(pc.console_id)} onToggle={() => toggle(pc.console_id)}
          onOpen={() => setDetail(pc.console_id)} onActions={() => setDialog({ pcs: [pc] })}
          onScreen={() => onOpenScreens(pc.console_id)} onRemote={() => openRemote(pc)} />)}
      </div>

      {dialog && <ActionDialog open onOpenChange={v => !v && setDialog(null)} vendorId={vendorId} catalog={data.catalog}
        pcs={dialog.pcs} preset={dialog.preset} onSent={load} />}
      <PcDetail vendorId={vendorId} pc={items.find(p => p.console_id === detail) || null} onClose={() => setDetail(null)}
        onActions={pc => setDialog({ pcs: [pc] })} onPreset={(pc, action, params) => setDialog({ pcs: [pc], preset: { action, params } })}
        onScreen={id => onOpenScreens(id)} onRenamed={load} onRemote={openRemote} />
      {connect && <RemoteConnectDialog vendorId={vendorId} request={connect} onClose={() => setConnect(null)}
        onStart={opts => { setRemote({ pc: connect.pc, opts }); setConnect(null); setDetail(null) }} />}
      {remote && <RemoteDesktopView pc={remote.pc} opts={remote.opts} onClose={() => { setRemote(null); load() }} />}
    </div>
  )
}

function PcCard({ pc, selected, onToggle, onOpen, onActions, onScreen, onRemote }: {
  pc: Pc; selected: boolean; onToggle: () => void; onOpen: () => void; onActions: () => void; onScreen: () => void; onRemote: () => void
}) {
  const status = pcStatus(pc)
  const playing = nowPlayingLabel(pc.now_playing)
  const can = remoteSupport(pc)
  const live = (pc.remote_sessions || []).find(s => s.status === "active")
  const disk = lowestDisk(pc.summary)
  const running = pc.open_commands.filter(c => isOpen(c.status))
  return (
    <div className={cn("group rounded-xl border bg-card p-4 transition", selected && "border-primary ring-1 ring-primary")}>
      <div className="flex items-start gap-3">
        <input type="checkbox" className="mt-1" checked={selected} onChange={onToggle} aria-label={`Select ${pc.console_name}`} />
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
          <p className="truncate font-semibold">{pc.console_name}</p>
          <div className="mt-1"><Tone tone={status.tone}>{status.label}</Tone></div>
        </button>
        <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={onActions} aria-label="Actions"><MoreHorizontal className="h-4 w-4" /></Button>
      </div>
      {playing && (
        <div className="mt-3 flex items-center gap-2 rounded-lg bg-sky-500/10 px-2 py-1.5 text-xs text-sky-200">
          {pc.now_playing?.game?.image_url ? <img src={pc.now_playing.game.image_url} alt="" className="h-5 w-9 rounded object-cover" /> : <Gamepad2 className="h-3.5 w-3.5" />}
          <span className="truncate">{playing}</span>
          {pc.now_playing?.source === "inventory" && <span className="ml-auto shrink-0 text-[10px] text-sky-200/60" title="Guessed from running programs; update the kiosk app for live status">approx.</span>}
        </div>
      )}
      {live && <p className="mt-2 text-xs text-amber-300"><MonitorPlay className="mr-1 inline h-3 w-3" />{live.requested_by || "Staff"} is {live.mode === "control" ? (live.unlock_pc ? "using the whole PC" : "controlling it") : live.mode === "view" ? "watching" : "sending files"}</p>}
      <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
        <span className="truncate"><Cpu className="mr-1 inline h-3 w-3" />{pc.summary?.hardware.gpu || "GPU –"}</span>
        <span className="truncate"><Wifi className="mr-1 inline h-3 w-3" />{pc.summary?.network.lan_ip || (pc.online ? "Online" : `Seen ${ago(pc.last_seen_at)}`)}</span>
        <span>{pc.summary ? `${pc.summary.games_count} games` : "Games –"}{pc.summary?.updates_available ? <span className="text-amber-300"> · {pc.summary.updates_available} updates</span> : null}</span>
        <span className="truncate">Kiosk {pc.app_version || "–"}</span>
      </div>
      {disk && (
        <div className="mt-3">
          <div className="flex justify-between text-[11px] text-muted-foreground"><span><HardDrive className="mr-1 inline h-3 w-3" />{disk.drive}</span><span>{formatBytes(disk.free)} free</span></div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
            <div className={cn("h-full rounded-full", disk.pctUsed >= 90 ? "bg-red-400" : disk.pctUsed >= 75 ? "bg-amber-300" : "bg-emerald-400")} style={{ width: `${disk.pctUsed}%` }} />
          </div>
        </div>
      )}
      {running.length > 0 && (
        <div className="mt-3 space-y-1 border-t pt-2">
          {running.slice(0, 2).map(c => (
            <div key={c.command_id} className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate">{describeCommand(c)}</span><StatusChip status={c.status} progress={c.progress} />
            </div>
          ))}
        </div>
      )}
      <div className="mt-3 flex gap-2">
        <Button size="sm" variant="outline" className="h-7 flex-1 text-xs" onClick={onOpen}>Details</Button>
        <Button size="sm" variant="outline" className="h-7 flex-1 text-xs" disabled={!pc.online || !pc.supports.includes("screen_watch")} onClick={onScreen}>
          <Monitor className="mr-1 h-3 w-3" />Screen
        </Button>
        {can.view && (
          <Button size="sm" className="h-7 flex-1 text-xs" onClick={onRemote} disabled={!can.control && !can.files && !pc.supports.includes("remote_control")}
            title={can.control ? "Full screen remote control" : "Needs the latest kiosk app"}>
            <MonitorPlay className="mr-1 h-3 w-3" />Control
          </Button>
        )}
      </div>
    </div>
  )
}

/** Rename a station: the name staff, bookings and the PC's lock screen show; optionally the Windows computer name too. */
function RenamePc({ vendorId, pc, onRenamed }: { vendorId: number; pc: Pc; onRenamed: () => void }) {
  const { activeStaff } = useAccess()
  const canWindows = roleAtLeast(activeStaff?.role, "manager") && pc.supports.includes("rename_pc")
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(pc.console_name)
  const [alsoWindows, setAlsoWindows] = useState(false)
  const [saving, setSaving] = useState(false)
  useEffect(() => { setName(pc.console_name); setEditing(false); setAlsoWindows(false) }, [pc.console_id, pc.console_name])
  async function save() {
    setSaving(true)
    try {
      const r = await cafeCall<{ console_name: string; windows: { error?: string } | null }>(`/${vendorId}/pc-fleet/${pc.console_id}/name`,
        { name, windows_name: alsoWindows }, "PUT")
      toast.success(`Renamed to ${r.console_name}`, { description: r.windows?.error ? `Windows name not changed: ${r.windows.error}`
        : alsoWindows ? `Windows becomes ${windowsName(name)} after the PC's next restart (done when it's free).` : undefined })
      setEditing(false); onRenamed()
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not rename") }
    setSaving(false)
  }
  if (!editing) return <Button size="sm" variant="outline" onClick={() => setEditing(true)}>Rename</Button>
  return (
    <div className="mt-3 w-full space-y-2 rounded-lg border p-3">
      <Input autoFocus maxLength={50} value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === "Enter" && save()} />
      <p className="text-xs text-muted-foreground">Shown on the dashboard, in bookings and on this PC&apos;s lock screen and QR.</p>
      {canWindows && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={alsoWindows} onChange={e => setAlsoWindows(e.target.checked)} />
          Also rename the Windows computer to <span className="font-mono">{windowsName(name || "PC")}</span>
        </label>
      )}
      <div className="flex gap-2">
        <Button size="sm" disabled={saving || !name.trim() || name.trim() === pc.console_name && !alsoWindows} onClick={save}>
          {saving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}Save</Button>
        <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
      </div>
    </div>
  )
}

function PcDetail({ vendorId, pc, onClose, onActions, onPreset, onScreen, onRenamed, onRemote }: {
  vendorId: number; pc: Pc | null; onClose: () => void; onActions: (pc: Pc) => void
  onPreset: (pc: Pc, action: string, params?: Record<string, unknown>) => void; onScreen: (id: number) => void; onRenamed: () => void
  onRemote: (pc: Pc, mode?: RemoteMode) => void
}) {
  const [history, setHistory] = useState<Command[] | null>(null)
  const id = pc?.console_id
  const loadHistory = useCallback(async () => {
    if (id == null) return
    try { setHistory((await cafeCall<{ items: Command[] }>(`/${vendorId}/pc-commands?console_id=${id}&limit=20`)).items) }
    catch { setHistory([]) }
  }, [vendorId, id])
  useEffect(() => { setHistory(null); loadHistory() }, [loadHistory])

  async function cancel(c: Command) {
    try { await cafeCall(`/${vendorId}/pc-commands/${c.command_id}/cancel`, {}); loadHistory() } catch { /* toast via list refresh */ }
  }

  const s = pc?.summary
  return (
    <Sheet open={!!pc} onOpenChange={v => !v && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        {pc && (
          <>
            <SheetHeader>
              <SheetTitle>{pc.console_name}</SheetTitle>
              <SheetDescription><Tone tone={pcStatus(pc).tone}>{pcStatus(pc).label}</Tone>
                <span className="ml-2 text-xs">Last seen {ago(pc.last_seen_at)} · inventory {ago(pc.inventory_at)}</span></SheetDescription>
            </SheetHeader>
            {nowPlayingLabel(pc.now_playing) && (
              <div className="mt-4 flex items-center gap-2 rounded-lg bg-sky-500/10 p-3 text-sm text-sky-200">
                <Gamepad2 className="h-4 w-4" /><span className="flex-1">{nowPlayingLabel(pc.now_playing)}</span>
                {remoteSupport(pc).closeGame && <Button size="sm" variant="outline" className="h-7" onClick={() => onPreset(pc, "close_game")}>Close game</Button>}
              </div>
            )}
            {!nowPlayingLabel(pc.now_playing) && pc.now_playing?.foreground?.title && (
              <p className="mt-3 text-xs text-muted-foreground">On screen: {pc.now_playing.foreground.title}</p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {remoteSupport(pc).control && <Button size="sm" onClick={() => onRemote(pc, "control")}><MonitorPlay className="mr-1.5 h-3.5 w-3.5" />Remote control</Button>}
              {remoteSupport(pc).files && <Button size="sm" variant="outline" onClick={() => onRemote(pc, "files")}><FolderUp className="mr-1.5 h-3.5 w-3.5" />Send files</Button>}
              {remoteSupport(pc).unlock && <Button size="sm" variant="outline" onClick={() => onPreset(pc, "unlock_pc")}><Unlock className="mr-1.5 h-3.5 w-3.5" />Unlock PC</Button>}
              {remoteSupport(pc).unlock && <Button size="sm" variant="outline" onClick={() => sendAction(vendorId, "lock_pc", [pc.console_id])}><Lock className="mr-1.5 h-3.5 w-3.5" />Lock PC</Button>}
              <Button size="sm" variant={remoteSupport(pc).control ? "outline" : "default"} onClick={() => onActions(pc)}><Sparkles className="mr-1.5 h-3.5 w-3.5" />Actions</Button>
              <Button size="sm" variant="outline" onClick={() => onPreset(pc, "show_message")}>Message</Button>
              <Button size="sm" variant="outline" disabled={!pc.online} onClick={() => onScreen(pc.console_id)}>View screen</Button>
              {!pc.online && <Button size="sm" variant="outline" onClick={() => sendAction(vendorId, "wake_pc", [pc.console_id])}><Power className="mr-1.5 h-3.5 w-3.5" />Turn on</Button>}
              <Button size="sm" variant="outline" onClick={() => sendAction(vendorId, "send_report", [pc.console_id])}><RefreshCw className="mr-1.5 h-3.5 w-3.5" />Refresh</Button>
              <RenamePc vendorId={vendorId} pc={pc} onRenamed={onRenamed} />
            </div>
            {pc.kiosk_update_needed && (
              <p className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200">
                This PC runs an older kiosk app. Update it to use remote actions, game updates and the screen wall. Refresh, rescan and close launchers already work.
              </p>
            )}
            {!pc.kiosk_update_needed && pc.online && !remoteSupport(pc).control && (
              <p className="mt-4 rounded-lg border p-3 text-xs text-muted-foreground">
                Remote control, full access and file transfer arrive with the next kiosk app release on this PC.
              </p>
            )}
            {pc.problems.length > 0 && (
              <Section title="Problems">{pc.problems.map((p, i) => <p key={i} className="text-sm text-amber-200">• {p.message || p.code}</p>)}</Section>
            )}
            <Section title="Hardware">
              <Kv k="Processor" v={s?.hardware.cpu} /><Kv k="Graphics" v={s?.hardware.gpu} /><Kv k="GPU driver" v={s?.hardware.gpu_driver} />
              <Kv k="Memory" v={s?.hardware.ram_gb ? `${s.hardware.ram_gb} GB` : null} />
              <Kv k="Temperature" v={s?.hardware.cpu_temp_c || s?.hardware.gpu_temp_c ? `CPU ${s?.hardware.cpu_temp_c ?? "–"}°C · GPU ${s?.hardware.gpu_temp_c ?? "–"}°C` : null} />
              <Kv k="Up for" v={s?.hardware.uptime_hours != null ? `${s.hardware.uptime_hours} h` : null} />
            </Section>
            <Section title="Disks">
              {(s?.disks || []).map(d => <Kv key={d.drive} k={d.drive} v={`${formatBytes(d.free_bytes)} free of ${formatBytes(d.total_bytes)}`} />)}
              {!s?.disks.length && <p className="text-sm text-muted-foreground">Not reported yet</p>}
            </Section>
            <Section title="Windows and network">
              <Kv k="Windows" v={[s?.windows.version, s?.windows.build].filter(Boolean).join(" ") || null} />
              <Kv k="Updates" v={s?.windows.updates_pending != null ? `${s.windows.updates_pending} pending${s.windows.pending_reboot ? ", restart needed" : ""}` : null} />
              <Kv k="LAN IP" v={s?.network.lan_ip} /><Kv k="MAC (Wake-on-LAN)" v={s?.network.mac} /><Kv k="Computer name" v={s?.network.hostname} />
              <Kv k="Kiosk app" v={pc.app_version} /><Kv k="Volume" v={s?.volume_percent != null ? `${s.volume_percent}%` : null} />
            </Section>
            {!!s?.running.length && (
              <Section title="Running programs">
                <div className="flex flex-wrap gap-1.5">
                  {s.running.map(name => (
                    <button key={name} type="button" onClick={() => onPreset(pc, "kill_process", { process: name })}
                      className="rounded-md border px-2 py-0.5 text-xs hover:border-red-400/60" title="Close this program">{name}</button>
                  ))}
                </div>
              </Section>
            )}
            <Section title="Recent actions">
              {history == null && <Loader2 className="h-4 w-4 animate-spin" />}
              {history?.length === 0 && <p className="text-sm text-muted-foreground">Nothing yet</p>}
              {history?.map(c => (
                <div key={c.command_id} className="flex items-start justify-between gap-3 py-1.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate">{describeCommand(c)}</p>
                    <p className="text-xs text-muted-foreground">{c.requested_by || "–"} · {ago(c.created_at)}{c.message ? ` · ${c.message}` : ""}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <StatusChip status={c.status} progress={c.progress} />
                    {isOpen(c.status) && <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => cancel(c)}>Cancel</Button>}
                  </div>
                </div>
              ))}
            </Section>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="mt-5"><p className="pb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</p><div className="divide-y divide-border/50">{children}</div></div>
}
function Kv({ k, v }: { k: string; v?: string | number | null }) {
  return <div className="flex justify-between gap-4 py-1.5 text-sm"><span className="text-muted-foreground">{k}</span><span className="text-right">{v ?? "–"}</span></div>
}
