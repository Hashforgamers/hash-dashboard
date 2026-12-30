"use client"
import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "@/components/ui/app-link"
import { ArrowRightLeft, ChevronLeft, ChevronRight, Eye, Monitor, MonitorOff, MonitorPlay, Pause, Play, Plus, Send, SlidersHorizontal } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { SectionSkeleton } from "@/components/ui/section-skeleton"
import { useAccess } from "@/app/context/AccessContext"
import { useDashboardData } from "@/app/context/DashboardDataContext"
import { useSocket } from "@/app/context/SocketContext"
import { cn } from "@/lib/utils"
import { formatRupees } from "@/lib/desk-bill"
import { ago, canControlPcs, canUnlockPcs, inGame, nowPlayingLabel, remoteSupport, sortPcs, type Pc, type RemoteMode } from "@/lib/pc-manage"
import type { StartOptions } from "@/lib/pc-remote-control"
import { canMoveSession } from "@/lib/session-move"
import { STATION_STATE_LABEL, isLiveState, remainingLabel, type Station } from "@/lib/station-map"
import { usePcFleet } from "../pc-manage/pcs-panel"
import { Frame, takenAt, useScreenWatch } from "../pc-manage/screens-panel"
import { ActionDialog } from "../pc-manage/action-dialog"
import { RemoteConnectDialog, RemoteDesktopView, type RemoteRequest } from "../pc-manage/remote-desktop"
import { Empty } from "../pc-manage/shared"
import { MoveSessionDialog } from "../move-session-dialog"
import { StartOnPc, usePcStarts } from "../pc-start"
import { STATE_STYLE, StateDot } from "../station-map/station-tile"
import { REFRESH_EVENTS, requestStationBooking } from "../station-map/station-map-view"

/** Front Desk stays open all day, so ask each PC less often than the PC Kiosk page does. */
const WATCH_SECONDS = 120

/** Front Desk > Screens: every PC's live screen with who is on it and the time left.
 * Tap one for a bigger, faster picture and the things the desk does next. Start, extend and end stay
 * on the floor map (`onManage` opens the station there), so billing has one flow. */
export function FrontDeskScreens({ vendorId, stations, onManage }: {
  vendorId: number; stations: Station[]; onManage: (stationId: number) => void
}) {
  const { can } = useAccess()
  const { data, error, load } = usePcFleet(vendorId)
  const { starts, refresh: refreshStarts } = usePcStarts(true)
  const [focusId, setFocusId] = useState<number | null>(null)
  const [paused, setPaused] = useState(false)
  const [message, setMessage] = useState<Pc | null>(null)
  const [moving, setMoving] = useState<Station | null>(null)
  const [connect, setConnect] = useState<RemoteRequest | null>(null)
  const [remote, setRemote] = useState<{ pc: Pc; opts: StartOptions } | null>(null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t) }, [])

  // The floor map keeps sessions fresh while it is open; with Screens open instead, do the same here.
  const { refreshConsoles, refreshLanding } = useDashboardData()
  const { socket } = useSocket()
  useEffect(() => {
    const refresh = () => { void refreshConsoles(true); void refreshLanding(true) }
    let soon: ReturnType<typeof setTimeout> | null = null
    const onEvent = (e: { vendorId?: number; vendor_id?: number } | undefined) => {
      const eventVendor = Number(e?.vendorId ?? e?.vendor_id)
      if (eventVendor && eventVendor !== vendorId) return
      soon ??= setTimeout(() => { soon = null; refresh() }, 400)
    }
    refresh()
    const poll = setInterval(refresh, 60_000)
    REFRESH_EVENTS.forEach(event => socket?.on(event, onEvent))
    return () => { clearInterval(poll); if (soon) clearTimeout(soon); REFRESH_EVENTS.forEach(event => socket?.off(event, onEvent)) }
  }, [socket, vendorId, refreshConsoles, refreshLanding])

  const pcs = useMemo(() => sortPcs(data?.items || []), [data])
  const stationById = useMemo(() => new Map(stations.map(s => [s.id, s])), [stations])
  const remoteOpen = !!connect || !!remote
  const { images, markBlack, watchable } = useScreenWatch({ vendorId, pcs, focusId, paused: paused || remoteOpen, watchSeconds: WATCH_SECONDS })
  const focus = pcs.find(p => p.console_id === focusId) || null

  const step = useCallback((dir: 1 | -1) => {
    if (!watchable.length) return
    const i = watchable.findIndex(p => p.console_id === focusId)
    setFocusId(watchable[(i + dir + watchable.length) % watchable.length].console_id)
  }, [watchable, focusId])

  if (error && !data) return <Empty icon={MonitorOff} title="Couldn't load your PCs">{error}</Empty>
  if (!data) return <SectionSkeleton variant="slots" rows={8} className="p-2" label="Loading PC screens" />
  if (!pcs.some(p => p.linked)) return (
    <Empty icon={Monitor} title="No PC screens yet">
      Install and link the Hash kiosk app on your PCs to see them here. <Link href="/pc-kiosk" className="text-primary underline">Open PC Kiosk</Link>
    </Empty>
  )

  const openRemote = (pc: Pc, mode: RemoteMode) => { setFocusId(null); setConnect({ pc, mode }) }
  const newSession = (s: Station) => { setFocusId(null); requestStationBooking({ type: s.type, gameId: s.gameId ?? undefined, stationId: s.id }) }
  const focusStation = focus ? stationById.get(focus.console_id) : undefined

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className={cn("h-2 w-2 shrink-0 rounded-full", paused ? "bg-zinc-500" : "animate-pulse bg-emerald-400")} aria-hidden />
        <span className="min-w-0 truncate">
          {paused ? "Screens paused." : `Live from ${watchable.filter(p => !inGame(p) || p.console_id === focusId).length} of ${pcs.length} PCs.`}
          <span className="hidden sm:inline"> PCs in a game aren't pictured until you open them, so the game stays smooth.</span>
        </span>
        <Button type="button" size="sm" variant="ghost" className="ml-auto h-7 shrink-0 text-xs" onClick={() => setPaused(p => !p)}>
          {paused ? <><Play className="mr-1.5 h-3.5 w-3.5" />Resume</> : <><Pause className="mr-1.5 h-3.5 w-3.5" />Pause</>}
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(210px,46%),1fr))] gap-2.5 p-0.5">
          {pcs.map(pc => {
            const s = stationById.get(pc.console_id)
            const name = s?.code || pc.console_name
            // A PC that is switched off isn't ready for a gamer, so it doesn't get the green "Free".
            const off = !pc.online && s?.state === "free"
            const look = STATE_STYLE[off || !s ? "offline" : s.state]
            return (
              <button key={pc.console_id} type="button" onClick={() => setFocusId(pc.console_id)} aria-label={`Open ${name}`}
                className={cn("overflow-hidden rounded-lg border bg-card p-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                  look.tile)}>
                <Frame pc={pc} image={images[pc.console_id]} onBlack={markBlack} />
                <span className="mt-1.5 flex items-center gap-1.5 px-1">
                  <StateDot state={off || !s ? "offline" : s.state} />
                  <span className="min-w-0 truncate text-sm font-semibold text-foreground">{name}</span>
                  <span className={cn("ml-auto shrink-0 text-xs font-medium tabular-nums", look.text)}>{off ? (pc.linked ? "Off" : "") : timeText(s, now)}</span>
                </span>
                <span className="mb-0.5 flex min-h-[18px] items-center gap-1.5 px-1 text-xs text-muted-foreground">
                  <span className="min-w-0 truncate">{whoText(pc, s)}</span>
                  {!!s && isLiveState(s.state) && s.amountDue > 0 && <span className="ml-auto shrink-0 tabular-nums text-amber-300">{formatRupees(s.amountDue)} due</span>}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <Dialog open={!!focus} onOpenChange={open => { if (!open) setFocusId(null) }}>
        {focus && (
          <DialogContent className="max-h-[94vh] max-w-5xl gap-3 overflow-y-auto p-4" aria-describedby="front-desk-screen-info"
            onKeyDown={e => { if (e.key === "ArrowRight") step(1); else if (e.key === "ArrowLeft") step(-1) }}>
            <div className="flex items-center gap-2 pr-8">
              <Button type="button" size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => step(-1)} aria-label="Previous PC" title="Previous PC (←)"><ChevronLeft className="h-4 w-4" /></Button>
              <div className="min-w-0">
                <DialogTitle className="flex items-center gap-2 text-base">
                  {focusStation && <StateDot state={focusStation.state} />}<span className="truncate">{focusStation?.code || focus.console_name}</span>
                  <span className={cn("shrink-0 text-sm font-medium tabular-nums", focusStation && STATE_STYLE[focusStation.state].text)}>{timeText(focusStation, now)}</span>
                </DialogTitle>
                <DialogDescription id="front-desk-screen-info" className="truncate text-xs">
                  {[whoText(focus, focusStation), focusStation?.player ? nowPlayingLabel(focus.now_playing) : null,
                    focusStation && focusStation.amountDue > 0 ? `${formatRupees(focusStation.amountDue)} due` : null,
                    images[focus.console_id] ? `picture ${ago(takenAt(focus, images[focus.console_id]))}` : null].filter(Boolean).join(" · ")}
                </DialogDescription>
              </div>
              <Button type="button" size="sm" variant="ghost" className="ml-auto h-8 w-8 p-0" onClick={() => step(1)} aria-label="Next PC" title="Next PC (→)"><ChevronRight className="h-4 w-4" /></Button>
            </div>
            <StartOnPc consoleId={focus.console_id} starts={starts} onChanged={() => { void refreshStarts() }} />
            <Frame pc={focus} image={images[focus.console_id]} onBlack={markBlack} large />
            <div className="flex flex-wrap items-center gap-2">
              {focusStation && isLiveState(focusStation.state) ? (
                <Button type="button" size="sm" className="ui-action-primary h-9 gap-1.5" title="Extend, end, add meals or players"
                  onClick={() => { setFocusId(null); onManage(focusStation.id) }}><SlidersHorizontal className="h-4 w-4" />Manage session</Button>
              ) : focusStation?.state === "booked" ? (
                <Button type="button" size="sm" className="ui-action-primary h-9 gap-1.5" onClick={() => { setFocusId(null); onManage(focusStation.id) }}><SlidersHorizontal className="h-4 w-4" />Check in</Button>
              ) : focusStation?.state === "free" && can("booking.manage") ? (
                <Button type="button" size="sm" className="ui-action-primary h-9 gap-1.5" onClick={() => newSession(focusStation)}><Plus className="h-4 w-4" />New session</Button>
              ) : null}
              {focusStation && canMoveSession(focusStation, isLiveState(focusStation.state)) && can("booking.manage") && (
                <Button type="button" size="sm" variant="outline" className="h-9 gap-1.5" onClick={() => { setFocusId(null); setMoving(focusStation) }}><ArrowRightLeft className="h-4 w-4" />Move to another PC</Button>
              )}
              {focus.online && focus.supports.includes("show_message") && (
                <Button type="button" size="sm" variant="outline" className="h-9 gap-1.5" onClick={() => { setFocusId(null); setMessage(focus) }}><Send className="h-4 w-4" />Message</Button>
              )}
              {focus.online && focus.supports.includes("remote_control") && (
                <Button type="button" size="sm" variant="outline" className="h-9 gap-1.5" onClick={() => openRemote(focus, "view")}><Eye className="h-4 w-4" />Watch live</Button>
              )}
              {remoteSupport(focus).control && canControlPcs(data.catalog) && (
                <Button type="button" size="sm" variant="outline" className="h-9 gap-1.5" onClick={() => openRemote(focus, "control")}><MonitorPlay className="h-4 w-4" />Control</Button>
              )}
              <Link href={`/pc-kiosk?tab=pcs&view=screens&pc=${focus.console_id}`} className="ml-auto text-xs text-muted-foreground hover:text-foreground hover:underline">More in PC Kiosk</Link>
            </div>
          </DialogContent>
        )}
      </Dialog>

      {message && <ActionDialog open onOpenChange={open => { if (!open) setMessage(null) }} vendorId={vendorId} catalog={data.catalog}
        pcs={[message]} preset={{ action: "show_message" }} onSent={load} />}
      {moving && <MoveSessionDialog vendorId={vendorId} station={moving} stations={stations} onClose={() => setMoving(null)}
        onDone={() => { void refreshConsoles(true); void refreshLanding(true); void refreshStarts(); void load() }} />}
      {connect && <RemoteConnectDialog vendorId={vendorId} request={connect} canControl={canControlPcs(data.catalog)} mayUnlock={canUnlockPcs(data.catalog)}
        onClose={() => setConnect(null)} onStart={opts => { setRemote({ pc: connect.pc, opts }); setConnect(null) }} />}
      {remote && <RemoteDesktopView pc={remote.pc} opts={remote.opts} onClose={() => { setRemote(null); void load() }} />}
    </div>
  )
}

/** "42:10 left", "17m over", "Free", "Booked". */
function timeText(s: Station | undefined, now: number): string {
  if (!s) return ""
  if (isLiveState(s.state) && s.end !== null) return remainingLabel(s.end - Math.max(now, s.start ?? now))
  return STATION_STATE_LABEL[s.state]
}

/** The gamer, else the game on screen, else why there is nothing to see. */
function whoText(pc: Pc, s: Station | undefined): string {
  if (s?.player) return s.player
  if (!pc.linked) return "Kiosk not linked"
  if (!pc.online) return `Last seen ${ago(pc.last_seen_at)}`
  return nowPlayingLabel(pc.now_playing) || (s?.state === "booked" && s.upcoming[0] ? `Next: ${s.upcoming[0].name}` : "Nobody on it")
}
