"use client"
import { useCallback, useEffect, useMemo, useState } from "react"
import {
  AlertTriangle, CheckCircle2, Cpu, Download, FolderUp, Gamepad2, HardDrive, ImageIcon, LayoutGrid, Loader2, Lock, Monitor, MonitorOff, MonitorPlay, MoreHorizontal, Power, RefreshCw, Search, Send, Sparkles,
  Unlock, Wifi, X, XCircle,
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
  ago, DOWNLOAD_ACTIONS, describeCommand, downloadName, downloadSummary, downloadText, fleetCounts, formatBytes, HELPER_FIX, helperDown, isOpen, lowestDisk, nowPlayingLabel, pcStatus, remoteSupport, canControlPcs, canUnlockPcs, roleAtLeast, sortPcs, windowsName,
  type Command, type Download as GameDownload, type FleetResponse, type Pc, type PcView, type RemoteMode,
} from "@/lib/pc-manage"
import type { StartOptions } from "@/lib/pc-remote-control"
import { RemoteConnectDialog, RemoteDesktopView, type RemoteRequest } from "./remote-desktop"
import { useConsoleActions } from "../console-actions"
import { ActionDialog } from "./action-dialog"
import { Empty, HelperWarning, StatusChip, Tone, sendAction } from "./shared"
import { ScreenWall } from "./screens-panel"
import { StartOnPc, usePcStarts } from "../pc-start"
import { SectionSkeleton } from "@/components/ui/section-skeleton"

type Filter = "all" | "session" | "idle" | "offline" | "attention"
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
    const soon = () => { if (timer) return; timer = setTimeout(() => { timer = null; load() }, 2000) }
    const events = ["pc.command.updated", "pc.inventory.updated", "kiosk.report.updated", "pc.activity.updated", "pc.remote_control.updated", "pc.whole_session.updated"]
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

type FilterTile = { id: Filter; label: string; icon: typeof Monitor; tone?: "ok" | "busy" | "warn"; value: React.ReactNode; hint: string }

/** The PCs tab: one list of PCs shown as cards or as a live screen wall. Filters, search, selection, Details,
 * Actions and remote control are shared, so switching view keeps what you were doing. */
export function PcsPanel({ vendorId, view, onView, focusId, onFocus }: {
  vendorId: number; view: PcView; onView: (view: PcView, focus?: number | null) => void
  focusId: number | null; onFocus: (id: number | null) => void
}) {
  const { data, error, load } = usePcFleet(vendorId)
  const pcStarts = usePcStarts(true)
  const startOnPc = (pc: Pc, className?: string) =>
    <StartOnPc consoleId={pc.console_id} starts={pcStarts.starts} onChanged={() => { void pcStarts.refresh() }} className={className} />
  const [filter, setFilter] = useState<Filter>("all")
  const [query, setQuery] = useState("")
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [dialog, setDialog] = useState<{ pcs: Pc[]; preset?: { action: string; params?: Record<string, unknown> } | null } | null>(null)
  const [detail, setDetail] = useState<number | null>(null)
  const [connect, setConnect] = useState<RemoteRequest | null>(null)
  const [remote, setRemote] = useState<{ pc: Pc; opts: StartOptions } | null>(null)
  const { can } = useAccess()
  const { requestDelete, deletingId, dialogs: deleteDialogs } = useConsoleActions({ vendorId, onChanged: load, onDeleted: () => { void load() } })
  const openRemote = (pc: Pc, mode: RemoteMode = "control") => setConnect({ pc, mode })

  const items = useMemo(() => sortPcs(data?.items || []), [data])
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items.filter(p => matches(p, filter) && (!q || p.console_name.toLowerCase().includes(q)
      || (p.summary?.network.lan_ip || "").includes(q) || (nowPlayingLabel(p.now_playing) || "").toLowerCase().includes(q)))
  }, [items, filter, query])
  const counts = useMemo(() => fleetCounts(items), [items])
  const chosen = items.filter(p => selected.has(p.console_id))
  const toggle = (id: number) => setSelected(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const n = (f: Filter) => items.filter(p => matches(p, f)).length

  if (error && !data) return <Empty icon={MonitorOff} title="Couldn't load your PCs">{error}</Empty>
  if (!data) return <SectionSkeleton variant="table" className="p-6" label="Loading PCs" />
  if (!items.length) return <Empty icon={Monitor} title="No PCs yet">Add your PCs under Gaming Stations, then install and link the Hash kiosk app on each PC.</Empty>

  const tiles: FilterTile[] = [
    { id: "all", label: "All PCs", icon: Wifi, tone: "ok", value: <>{counts.online}<span className="text-base font-medium text-muted-foreground"> / {counts.total} online</span></>, hint: `${counts.total} PCs` },
    { id: "session", label: "In session", icon: Gamepad2, tone: "busy", value: counts.inSession, hint: "Gamers playing now" },
    { id: "idle", label: "Free", icon: Monitor, value: n("idle"), hint: "Online, ready for a gamer" },
    { id: "offline", label: "Offline", icon: MonitorOff, value: counts.offline, hint: "Off or kiosk not linked" },
    { id: "attention", label: "Needs attention", icon: AlertTriangle, tone: counts.attention ? "warn" : undefined, value: counts.attention, hint: counts.attention ? "Disk, updates or kiosk app" : "All good" },
  ]
  const liveOpen = !!connect || !!remote

  return (
    <div className="space-y-4">
      {can("gaming.manage") && (data.leftovers || []).map(pc => (
        <div key={pc.console_id} className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-500/[0.07] px-4 py-2.5 text-sm">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
          <span className="min-w-0 flex-1"><span className="font-semibold">{pc.console_name}</span> was deleted earlier, but the delete didn&apos;t finish{pc.linked ? " and it still uses a kiosk licence" : ""}.</span>
          <Button size="sm" variant="outline" disabled={deletingId === pc.console_id} onClick={() => requestDelete({ id: pc.console_id, name: pc.console_name })}>
            {deletingId === pc.console_id ? "Removing…" : "Finish removing"}
          </Button>
        </div>
      ))}
      {deleteDialogs}
      <div role="tablist" aria-label="Filter PCs" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {tiles.map(t => {
          const active = filter === t.id
          const tint = t.tone === "ok" ? "text-emerald-400" : t.tone === "busy" ? "text-blue-300" : t.tone === "warn" ? "text-amber-300" : "text-foreground"
          return (
            <button key={t.id} type="button" role="tab" aria-selected={active} onClick={() => setFilter(active && t.id !== "all" ? "all" : t.id)}
              className={cn("rounded-2xl border bg-[var(--dash-module-surface-bg)] px-4 py-3 text-left transition",
                active ? "border-primary/60 ring-1 ring-primary/40" : "border-white/[0.07] hover:border-white/[0.16]")}>
              <span className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                {t.label}<t.icon className={cn("h-3.5 w-3.5", active ? "text-primary" : "opacity-70")} />
              </span>
              <span className={cn("mt-1 block text-2xl font-semibold leading-none tracking-tight tabular-nums", tint)}>{t.value}</span>
              <span className="mt-1.5 block truncate text-xs text-muted-foreground">{t.hint}</span>
            </button>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="View" className="flex gap-0.5 rounded-xl border border-white/[0.07] bg-white/[0.025] p-1">
          {([["cards", "PC cards", LayoutGrid], ["screens", "Screen wall", MonitorPlay]] as const).map(([id, label, Icon]) => (
            <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => onView(id, view === id ? focusId : null)}
              className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-[13px] font-medium transition",
                view === id ? "bg-white/[0.09] text-foreground ring-1 ring-white/[0.08]" : "text-muted-foreground hover:text-foreground")}>
              <Icon className={cn("h-3.5 w-3.5", view === id && "text-primary")} />{label}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-56">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={e => setQuery(e.target.value)} placeholder="Find a PC, IP or game" className="h-8 pl-8 text-sm" aria-label="Find a PC" />
        </div>
        {filter !== "all" && (
          <button type="button" onClick={() => setFilter("all")} className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2.5 py-1 text-xs text-blue-200 hover:bg-primary/25">
            {tiles.find(t => t.id === filter)?.label} · {shown.length}<X className="h-3 w-3" />
          </button>
        )}
        {counts.updates > 0 && <span className="inline-flex items-center gap-1 text-xs text-amber-300"><Download className="h-3.5 w-3.5" />{counts.updates} game update{counts.updates === 1 ? "" : "s"}</span>}
        {(counts.downloading > 0 || counts.downloadsWaiting > 0) && (
          <span className="inline-flex items-center gap-1 text-xs text-blue-300"><Loader2 className="h-3.5 w-3.5 animate-spin" />
            {counts.downloading ? `${counts.downloading} downloading` : `${counts.downloadsWaiting} waiting to download`}</span>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => setSelected(selected.size === shown.length && shown.length ? new Set() : new Set(shown.map(p => p.console_id)))}>
            {selected.size === shown.length && shown.length ? "Clear selection" : "Select all"}
          </Button>
          <Button size="sm" variant="outline" onClick={() => { sendAction(vendorId, "send_report", "all"); load() }}><RefreshCw className="mr-1.5 h-3.5 w-3.5" />Refresh all</Button>
        </div>
      </div>

      {selected.size > 0 && (
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-primary/40 bg-card/90 px-4 py-2.5 shadow-xl shadow-black/30 backdrop-blur-xl">
          <span className="text-sm font-medium">{selected.size} selected</span>
          <Button size="sm" onClick={() => setDialog({ pcs: chosen })}><Sparkles className="mr-1.5 h-3.5 w-3.5" />Actions</Button>
          <Button size="sm" variant="outline" onClick={() => setDialog({ pcs: chosen, preset: { action: "show_message" } })}><Send className="mr-1.5 h-3.5 w-3.5" />Message</Button>
          {data.catalog.actions.some(a => a.key === "set_wallpaper" && a.allowed) && (
            <Button size="sm" variant="outline" onClick={() => setDialog({ pcs: chosen, preset: { action: "set_wallpaper" } })}><ImageIcon className="mr-1.5 h-3.5 w-3.5" />Wallpaper</Button>
          )}
          <Button size="sm" variant="outline" onClick={() => setDialog({ pcs: chosen, preset: { action: "cleanup_disk" } })}>Clean up</Button>
          <Button size="sm" variant="outline" onClick={() => setDialog({ pcs: chosen, preset: { action: "restart_pc" } })}><Power className="mr-1.5 h-3.5 w-3.5" />Restart</Button>
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSelected(new Set())}><X className="h-4 w-4" /></Button>
        </div>
      )}

      {view === "cards" ? (
        <>
          {!shown.length && <Empty icon={MonitorOff} title="No PCs match this filter" />}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {shown.map(pc => <PcCard key={pc.console_id} pc={pc} selected={selected.has(pc.console_id)} onToggle={() => toggle(pc.console_id)}
              onOpen={() => setDetail(pc.console_id)} onActions={() => setDialog({ pcs: [pc] })}
              onScreen={() => onView("screens", pc.console_id)} onRemote={() => openRemote(pc)} start={startOnPc(pc, "mx-4 mt-3")} />)}
          </div>
        </>
      ) : (
        <ScreenWall vendorId={vendorId} startOnPc={startOnPc} pcs={shown} focusId={focusId} onFocus={onFocus} liveOpen={liveOpen}
          selected={selected} onToggle={toggle} onDetails={pc => setDetail(pc.console_id)} onActions={pc => setDialog({ pcs: [pc] })} onRemote={openRemote} />
      )}

      {dialog && <ActionDialog open onOpenChange={v => !v && setDialog(null)} vendorId={vendorId} catalog={data.catalog}
        pcs={dialog.pcs} preset={dialog.preset} onSent={load} />}
      <PcDetail vendorId={vendorId} pc={items.find(p => p.console_id === detail) || null} onClose={() => setDetail(null)}
        onActions={pc => setDialog({ pcs: [pc] })} onPreset={(pc, action, params) => setDialog({ pcs: [pc], preset: { action, params } })}
        onScreen={id => { setDetail(null); onView("screens", id) }} onRenamed={load} onRemote={openRemote} startOnPc={startOnPc} />
      {connect && <RemoteConnectDialog vendorId={vendorId} request={connect} canControl={canControlPcs(data?.catalog)} mayUnlock={canUnlockPcs(data?.catalog)} onClose={() => setConnect(null)}
        onStart={opts => { setRemote({ pc: connect.pc, opts }); setConnect(null); setDetail(null) }} />}
      {remote && <RemoteDesktopView pc={remote.pc} opts={remote.opts} onClose={() => { setRemote(null); load() }} />}
    </div>
  )
}

const TONE_DOT: Record<string, string> = {
  ok: "bg-emerald-400 shadow-[0_0_0_3px_rgba(52,211,153,0.15)]", busy: "bg-primary shadow-[0_0_0_3px_rgba(56,189,248,0.18)]",
  warn: "bg-amber-300 shadow-[0_0_0_3px_rgba(252,211,77,0.15)]", bad: "bg-red-400 shadow-[0_0_0_3px_rgba(248,113,113,0.18)]", off: "bg-zinc-500",
}

function PcCard({ pc, selected, onToggle, onOpen, onActions, onScreen, onRemote, start }: {
  pc: Pc; selected: boolean; onToggle: () => void; onOpen: () => void; onActions: () => void; onScreen: () => void; onRemote: () => void
  /** "Still locked, start on PC", when its session needs it. */
  start?: React.ReactNode
}) {
  const status = pcStatus(pc)
  const playing = nowPlayingLabel(pc.now_playing)
  const can = remoteSupport(pc)
  const live = (pc.remote_sessions || []).find(s => s.status === "active")
  const disk = lowestDisk(pc.summary)
  // Downloads get their own line with a progress bar, so the open-actions list leaves them out.
  const running = pc.open_commands.filter(c => isOpen(c.status) && !(pc.downloads && DOWNLOAD_ACTIONS.includes(c.action)))
  const dl = downloadSummary(pc)
  const cover = pc.now_playing?.game?.image_url
  // The now-playing banner already names the game, so the status line says "In session" instead of repeating it.
  const statusLabel = playing && status.tone === "busy" ? "In session" : status.label
  return (
    <div className={cn("group relative flex flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-[var(--dash-module-surface-bg)] transition",
      "hover:border-white/[0.14] hover:shadow-[0_12px_32px_-16px_rgba(0,0,0,0.7)]",
      selected && "border-primary/70 ring-1 ring-primary/60", status.tone === "off" && "opacity-75")}>
      <div className="flex items-center gap-3 px-4 pt-3.5">
        <input type="checkbox" className="h-4 w-4 shrink-0 accent-[hsl(var(--primary))]" checked={selected} onChange={onToggle} aria-label={`Select ${pc.console_name}`} />
        <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
          <span className={cn("h-2 w-2 shrink-0 rounded-full", TONE_DOT[status.tone])} aria-hidden />
          <span className="min-w-0">
            <span className="block truncate text-base font-semibold tracking-tight">{pc.console_name}</span>
            <span className={cn("block truncate text-xs", !pc.online && pc.lan_online ? "text-amber-300" : status.tone === "bad" ? "text-red-400" : status.tone === "warn" ? "text-amber-300" : status.tone === "busy" ? "text-blue-300" : "text-muted-foreground")}>{statusLabel}</span>
          </span>
        </button>
        <Button size="sm" variant="ghost" className="h-8 w-8 shrink-0 p-0 text-muted-foreground" onClick={onActions} aria-label="Actions"><MoreHorizontal className="h-4 w-4" /></Button>
      </div>

      {playing ? (
        <div className="relative mx-4 mt-3 h-[68px] overflow-hidden rounded-xl ring-1 ring-white/10">
          {cover
            ? <img src={cover} loading="lazy" decoding="async" alt="" className="absolute inset-0 h-full w-full scale-105 object-cover" />
            : <div className="absolute inset-0 bg-[#1e3a8a]/50" />}
          <div className="absolute inset-0" style={{ background: "linear-gradient(90deg, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.62) 55%, rgba(0,0,0,0.25) 100%)" }} />
          <div className="relative flex h-full items-center gap-2.5 px-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/10 backdrop-blur"><Gamepad2 className="h-4 w-4 text-white" /></span>
            <span className="min-w-0">
              <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-blue-300">Now playing</span>
              <span className="block truncate text-sm font-semibold text-white">{playing}</span>
            </span>
            {pc.now_playing?.source === "inventory" && <span className="ml-auto shrink-0 text-[10px] text-white/60" title="Guessed from running programs; update the kiosk app for live status">approx.</span>}
          </div>
        </div>
      ) : (
        <div className="mx-4 mt-3 flex h-[68px] items-center gap-2.5 rounded-xl border border-dashed border-white/[0.08] px-3 text-sm text-muted-foreground">
          {pc.online ? <Monitor className="h-4 w-4" /> : <MonitorOff className="h-4 w-4" />}
          {!pc.linked ? "Install and link the kiosk app" : !pc.online && pc.lan_online ? <span className="text-amber-300" title={lanTitle(pc)}>Heard on LAN {ago(pc.lan_seen_at)} · server last saw it {ago(pc.last_seen_at)}</span> : !pc.online ? `Last seen ${ago(pc.last_seen_at)}` : pc.busy ? "In session" : pc.kiosk_state === "screensaver" ? "Free · screensaver on" : "Free · ready for a gamer"}
        </div>
      )}

      {start}

      {helperDown(pc) && <p className="mx-4 mt-2 text-xs text-amber-300" title={HELPER_FIX}><AlertTriangle className="mr-1 inline h-3 w-3" />Helper not running. Open Details to fix it.</p>}
      {live && <p className="mx-4 mt-2 text-xs text-amber-300"><MonitorPlay className="mr-1 inline h-3 w-3" />{live.requested_by || "Staff"} is {live.mode === "control" ? (live.unlock_pc ? "using the whole PC" : "controlling it") : live.mode === "view" ? "watching" : "sending files"}</p>}

      <dl className="mx-4 mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
        <div className="flex min-w-0 items-center gap-1.5 text-muted-foreground"><Cpu className="h-3 w-3 shrink-0" /><span className="truncate" title={pc.summary?.hardware.gpu}>{(pc.summary?.hardware.gpu || "GPU –").replace(/^NVIDIA GeForce /, "")}</span></div>
        <div className="flex min-w-0 items-center gap-1.5 text-muted-foreground"><Wifi className="h-3 w-3 shrink-0" /><span className="truncate">{pc.summary?.network.lan_ip || (pc.online ? "Online" : "–")}</span></div>
        <div className="flex min-w-0 items-center gap-1.5 text-muted-foreground"><Gamepad2 className="h-3 w-3 shrink-0" />
          <span className="truncate">{pc.summary ? `${pc.summary.games_count} games` : "Games –"}{pc.summary?.updates_available ? <span className="text-amber-300"> · {pc.summary.updates_available} update{pc.summary.updates_available === 1 ? "" : "s"}</span> : null}</span></div>
        <div className="flex min-w-0 items-center gap-1.5 text-muted-foreground"><Sparkles className="h-3 w-3 shrink-0" /><span className="truncate">Kiosk {pc.app_version || "–"}</span></div>
      </dl>

      {dl && <DownloadLine summary={dl} />}

      {disk && (
        <div className="mx-4 mt-3">
          <div className="flex justify-between text-[11px] text-muted-foreground"><span className="inline-flex items-center gap-1"><HardDrive className="h-3 w-3" />Disk {disk.drive} {disk.pctUsed}% used</span><span className="tabular-nums">{formatBytes(disk.free)} free</span></div>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.06]">
            <div className={cn("h-full rounded-full", disk.pctUsed >= 90 ? "bg-red-400" : disk.pctUsed >= 75 ? "bg-amber-300" : "bg-emerald-400/80")} style={{ width: `${disk.pctUsed}%` }} />
          </div>
        </div>
      )}
      {running.length > 0 && (
        <div className="mx-4 mt-3 space-y-1 border-t border-white/[0.06] pt-2">
          {running.slice(0, 2).map(c => (
            <div key={c.command_id} className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate">{describeCommand(c)}</span><StatusChip status={c.status} progress={c.progress} />
            </div>
          ))}
        </div>
      )}
      <div className="min-h-4 flex-1" />
      <div className="flex gap-1.5 border-t border-white/[0.06] bg-black/10 px-3 py-2.5">
        <Button size="sm" variant="ghost" className="h-8 flex-1 text-xs" onClick={onOpen}>Details</Button>
        <Button size="sm" variant="ghost" className="h-8 flex-1 text-xs" disabled={!pc.online || !pc.supports.includes("screen_watch")} onClick={onScreen}>
          <Monitor className="mr-1 h-3.5 w-3.5" />Screen
        </Button>
        {can.view && (
          <Button size="sm" className="h-8 flex-1 text-xs" onClick={onRemote} disabled={!can.control && !can.files && !pc.supports.includes("remote_control")}
            title={can.control ? "Full screen remote control" : "Needs the latest kiosk app"}>
            <MonitorPlay className="mr-1 h-3.5 w-3.5" />Control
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

function PcDetail({ vendorId, pc, onClose, onActions, onPreset, onScreen, onRenamed, onRemote, startOnPc }: {
  vendorId: number; pc: Pc | null; onClose: () => void; onActions: (pc: Pc) => void
  onPreset: (pc: Pc, action: string, params?: Record<string, unknown>) => void; onScreen: (id: number) => void; onRenamed: () => void
  onRemote: (pc: Pc, mode?: RemoteMode) => void
  startOnPc: (pc: Pc, className?: string) => React.ReactNode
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
                <span className="ml-2 text-xs">Last seen {ago(pc.last_seen_at)} · inventory {ago(pc.inventory_at)}</span>
                {!pc.online && pc.lan_online && <span className="mt-1 block text-xs text-amber-300">{lanTitle(pc)}</span>}</SheetDescription>
            </SheetHeader>
            {startOnPc(pc, "mt-4")}
            {nowPlayingLabel(pc.now_playing) && (
              <div className="mt-4 flex items-center gap-2 rounded-lg bg-primary/10 p-3 text-sm text-blue-200">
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
            {helperDown(pc) && <HelperWarning vendorId={vendorId} pcs={[pc]} className="mt-4" />}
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
            {(pc.downloads !== undefined || pc.last_download) && (
              <Section title="Downloads">
                {(pc.downloads || []).map(d => <DownloadRow key={d.command_id} d={d} />)}
                {pc.last_download && <DownloadRow d={pc.last_download} />}
                {!pc.downloads?.length && !pc.last_download && <p className="py-1.5 text-sm text-muted-foreground">No game downloads in the last day</p>}
              </Section>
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

function lanTitle(pc: Pc) {
  return `Another PC heard this one on the cafe LAN ${ago(pc.lan_seen_at ?? null)}, but it can't reach the Hash server. Check its internet, or restart the kiosk app.`
}

function ProgressBar({ value, className }: { value: number | null; className?: string }) {
  return (
    <div className={cn("relative h-1 overflow-hidden rounded-full bg-white/[0.06]", className)}>
      {value != null
        ? <div className="h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: `${Math.max(2, Math.min(100, value))}%` }} />
        : <div className="absolute inset-y-0 w-1/3 animate-pulse rounded-full bg-primary/50" />}
    </div>
  )
}

/** The card's download line: "<game> · Downloading 42%" with a bar, waiting, or the last result. */
function DownloadLine({ summary }: { summary: NonNullable<ReturnType<typeof downloadSummary>> }) {
  const { download: d, tone, text, more } = summary
  const name = downloadName(d)
  if (tone === "busy") {
    const pct = d.state === "downloading" && d.progress != null ? `${Math.round(d.progress)}%` : d.state === "waiting" ? "Waiting" : ""
    const detail = d.state === "waiting" ? text : d.message || text
    return (
      <div className="mx-4 mt-3" title={[`${name}: ${text}`, d.message].filter(Boolean).join(" · ")}>
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="inline-flex min-w-0 items-center gap-1">
            <Download className="h-3 w-3 shrink-0 text-blue-300" /><span className="truncate font-medium">{name}</span>
          </span>
          <span className="shrink-0 tabular-nums text-blue-300">{pct}</span>
        </div>
        <ProgressBar className="mt-1.5" value={d.state === "downloading" ? d.progress : 0} />
        <p className="mt-1 truncate text-[11px] text-muted-foreground">{detail}{more > 0 ? ` · +${more} more` : ""}</p>
      </div>
    )
  }
  return (
    <p className={cn("mx-4 mt-3 flex min-w-0 items-center gap-1 text-[11px]", tone === "bad" ? "text-red-400" : "text-muted-foreground")} title={d.message || undefined}>
      {tone === "bad" ? <XCircle className="h-3 w-3 shrink-0" /> : <CheckCircle2 className="h-3 w-3 shrink-0" />}
      <span className="truncate">{name} {text}{d.finished_at ? ` · ${ago(d.finished_at)}` : ""}</span>
    </p>
  )
}

function DownloadRow({ d }: { d: GameDownload }) {
  const tone = d.state === "done" ? "text-emerald-400" : d.state === "failed" ? "text-red-400" : "text-blue-300"
  return (
    <div className="py-2 text-sm">
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 truncate font-medium">{downloadName(d)}</span>
        <span className={cn("shrink-0 text-xs", tone)}>{d.state === "done" || d.state === "failed" ? downloadText(d).replace(/^./, c => c.toUpperCase()).split(":")[0] : downloadText(d)}</span>
      </div>
      {(d.state === "downloading" || d.state === "waiting") && <ProgressBar className="mt-1.5" value={d.state === "downloading" ? d.progress : 0} />}
      <p className="mt-1 text-xs text-muted-foreground">
        {[d.store ? d.store[0].toUpperCase() + d.store.slice(1) : null, d.message, ago(d.finished_at || d.started_at || d.created_at)].filter(Boolean).join(" · ")}
      </p>
    </div>
  )
}
