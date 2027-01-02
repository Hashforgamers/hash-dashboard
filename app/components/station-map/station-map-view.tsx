"use client"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { toast } from "sonner"
import {
  AlertTriangle, ArrowRightLeft, Check, Clock, Eye, LayoutGrid, LogIn, Maximize2, Minus, Move, Phone, Play, Plus, Power, RotateCcw, Tag, Trash2, X,
  UtensilsCrossed, UserPlus, Pencil, LogOut,
} from "lucide-react"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { useDashboardData } from "@/app/context/DashboardDataContext"
import { useAccess } from "@/app/context/AccessContext"
import { useSocket } from "@/app/context/SocketContext"
import { useTimeFormat } from "@/app/hooks/useTimeFormat"
import { BOOK_CONSOLE_EVENT, type BookConsoleEventDetail } from "@/app/lib/cafe-shortcuts"
import {
  STATION_STATE_LABEL, availabilitySummary, buildStations, isLiveState, mergeZones, istClockOf, layoutStations, phoneTail, remainingLabel,
  type Cell, type Station, type StationState, type Zone,
} from "@/lib/station-map"
import { formatRupees } from "@/lib/desk-bill"
import { istDate } from "@/lib/flex-booking"
import { StartOnPc, usePcStarts } from "../pc-start"
import { WholePcSwitch, useWholePc } from "../whole-pc"
import { bookingWindowOf, dropValidity, extensionStart, type WindowBooking } from "@/lib/schedule-map"
import { BookingDetailsDialog } from "../dashboard/booking-card"
import { AddPlayersDialog } from "../dashboard/session-players"
import { PlayerCheckoutDialog } from "../dashboard/player-checkout"
import { canCheckOutPlayers, headCount } from "@/lib/player-checkout"
import { PlayerFood, PlayerPays, PlayerTimes, useVisitBreakdown } from "../dashboard/visit-breakdown"
import { MoveSessionDialog } from "../move-session-dialog"
import { canMoveSession } from "@/lib/session-move"
import { withRunningExtra } from "@/lib/visit-breakdown"
import { playersOfRow } from "@/lib/session-players"
import { useCheckIn } from "../dashboard/booking-actions"
import { needsMove, walkInWindow } from "@/lib/station-move"
import MealDetailsModal from "../mealsDetailmodal"
import ExtraBookingOverlay from "../extraBookingOverlay"
import { KioskSessionEndDialog, type KioskEndTarget } from "../kiosk-session-end"
import { BookingQuickView } from "../booking-quick-view"
import { calculateExtraAmount, calculateExtraTime, formatTime, normalizeLiveSlot, releaseSlot } from "../current-slot"
import {
  applyLocalPositions, clearLocalLayout, readLocalLayout, saveFailureMessage, writeLocalLayout,
} from "@/lib/station-map-storage"
import { putStationMap, useStationLayout, zonesForCells } from "./station-picker"
import { ConsoleActionRow, ConsoleSpecs, KioskLinkedBadge, toConsoleItem, useConsoleActions, type ConsoleActions, type ConsoleItem } from "../console-actions"
import { ConsoleLockBadge, useConsoleTvStations, type ConsoleTvStation } from "../console-lock-panel"
import {
  LABEL_ROW_TRIM, MAP_CELL_H as CELL_H, MAP_CELL_W as CELL_W, MAP_COLUMNS, MAP_GAP as GAP, STATE_STYLE, StateDot, StationTile, mapCellPos, readableFit,
} from "./station-tile"
import { SectionSkeleton } from "@/components/ui/section-skeleton"

const ZOOM_MIN = 0.5
const ZOOM_MAX = 1.6
const DEFAULT_COLUMNS = MAP_COLUMNS
const LEGEND: StationState[] = ["free", "busy", "ending", "booked", "offline"]
const EXTEND_CHOICES = [15, 30, 60]
/** Socket events that change what is on the floor. */
export const REFRESH_EVENTS = ["console_availability", "booking", "upcoming_booking", "booking_payment_update", "current_slot"]

/** Opens the New session form (mounted on this page) for one station. */
export function requestStationBooking(detail: BookConsoleEventDetail): boolean {
  return !window.dispatchEvent(new CustomEvent<BookConsoleEventDetail>(BOOK_CONSOLE_EVENT, { detail, cancelable: true }))
}

const cellKey = (cell: Cell) => `${cell.x}:${cell.y}`

/** Ask an open station map to open one station's popover (Dashboard rail → map). */
export const FOCUS_STATION_EVENT = "hash:focus-station"
export function focusStation(stationId: number) {
  window.dispatchEvent(new CustomEvent(FOCUS_STATION_EVENT, { detail: { stationId } }))
}

export function StationMapView({ embedded = false, actions, placing = null, onPlace, onCancelPlace, onTypeChange, onEditConsole }: {
  /** Gaming Stations: opens the same Edit console form as the List view. */
  onEditConsole?: (console: ConsoleItem) => void
  /** The console type the map is showing, so "+ New session" opens on it. */
  onTypeChange?: (type: { type: string; gameId: number | null }) => void
  /** Dashboard overview: no Arrange (that stays in Gaming Stations), own zoom memory. */
  embedded?: boolean
  actions?: React.ReactNode
  /** An upcoming booking being placed (dragged from Coming up, or picked then tapped). */
  placing?: { booking: WindowBooking; name: string } | null
  onPlace?: (station: Station) => void
  onCancelPlace?: () => void
} = {}) {
  const { vendorId, consoles, landingData, refreshConsoles, refreshLanding, consolesLoading } = useDashboardData()
  const { can } = useAccess()
  const { socket, isConnected, joinVendor } = useSocket()
  const { time: showClock } = useTimeFormat()
  const canBook = can("booking.manage")
  const canArrange = can("gaming.manage") && !embedded
  // Same console details and Edit / Release / More actions as Gaming Stations > List.
  const manageable = !embedded
  const consoleById = useMemo(() => new Map((Array.isArray(consoles) ? consoles : []).map((c: any) => [Number(c.id), toConsoleItem(c)])), [consoles])
  const { stations: tvStations, available: tvAvailable, refresh: refreshTv } = useConsoleTvStations(manageable ? vendorId : null)
  const tvByStation = useMemo(() => new Map(tvStations.map(st => [st.stationId, st])), [tvStations])
  const consoleActions = useConsoleActions({
    vendorId,
    onChanged: () => refreshConsoles(true),
    onDeleted: () => { void refreshConsoles(true) },
  })

  const [now, setNow] = useState(() => Date.now())
  // One console type at a time (remembered per vendor and view) so tiles stay readable.
  const view = embedded ? "dashboard-overview" : "gaming-stations"
  const typeKey = `hash.stationMap.type.${vendorId || 0}.${view}`
  const [typeFilter, setTypeFilterState] = useState<string>("")
  useEffect(() => { try { setTypeFilterState(localStorage.getItem(typeKey) || "") } catch { /* ignore */ } }, [typeKey])
  const setTypeFilter = useCallback((type: string) => {
    setTypeFilterState(type)
    try { localStorage.setItem(typeKey, type) } catch { /* ignore */ }
  }, [typeKey])
  // Every map opens at 100%; −, + and Fit change only the current view (nothing is saved).
  const [zoom, setZoomState] = useState(1)
  const setZoom = useCallback((value: number) => {
    setZoomState(Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Number(value.toFixed(2)))))
  }, [])
  const [openId, setOpenId] = useState<number | null>(null)
  const [arranging, setArranging] = useState(false)
  const wholePc = useWholePc(!arranging)
  const pcStarts = usePcStarts(!arranging)
  const [draftCells, setDraftCells] = useState<Map<number, Cell>>(new Map())
  const [draftZones, setDraftZones] = useState<Zone[]>([])
  const [dragging, setDragging] = useState<{ kind: "station" | "zone"; id: number } | null>(null)
  const [editingZone, setEditingZone] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [endSlot, setEndSlot] = useState<any | null>(null)
  const [endKiosk, setEndKiosk] = useState<KioskEndTarget | null>(null)
  const [details, setDetails] = useState<Station | null>(null)
  const [checkingOut, setCheckingOut] = useState<{ bookingId: number; code: string } | null>(null)
  const [addingPlayers, setAddingPlayers] = useState<{ bookingId: number; code: string } | null>(null)
  const [moving, setMoving] = useState<Station | null>(null)
  const [meals, setMeals] = useState<{ bookingId: string; name: string; station?: string } | null>(null)
  // The tile under the pointer while placing a booking (drag or tap).
  const [dropHover, setDropHover] = useState<number | null>(null)
  useEffect(() => { if (!placing) setDropHover(null) }, [placing])
  // Booked-soon tiles check in their own booking (same flow as Coming up), not a New session.
  const checkIn = useCheckIn(vendorId, () => refreshAll())
  const viewportRef = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  useEffect(() => {
    const onFocus = (event: Event) => {
      const id = Number((event as CustomEvent<{ stationId: number }>).detail?.stationId)
      if (!id) return
      const type = stationsRef.current.find(s => s.id === id)?.type
      if (type) setTypeFilter(type)
      setOpenId(id)
      window.requestAnimationFrame(() => document.querySelector(`[data-station-id="${id}"]`)?.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" }))
    }
    window.addEventListener(FOCUS_STATION_EVENT, onFocus)
    return () => window.removeEventListener(FOCUS_STATION_EVENT, onFocus)
  }, [setTypeFilter])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  // Zone labels from the server; a layout kept on this device (server not updated / offline) wins until it syncs.
  const mapLayout = useStationLayout(vendorId, false, () => { void refreshConsoles(true) })
  const loadZones = mapLayout.reload

  const refreshAll = useCallback(() => {
    void refreshConsoles(true)
    void refreshLanding(true)
  }, [refreshConsoles, refreshLanding])

  useEffect(() => {
    if (!vendorId) return
    void refreshConsoles()
    void refreshLanding()
    void loadZones()
  }, [vendorId, refreshConsoles, refreshLanding, loadZones])

  // Live status: the same socket events the dashboard already listens to.
  const pending = useRef<number | null>(null)
  useEffect(() => {
    if (!socket || !vendorId || !isConnected) return
    joinVendor(vendorId)
    const handler = (data: any) => {
      const eventVendor = Number(data?.vendorId ?? data?.vendor_id)
      if (eventVendor && eventVendor !== vendorId) return
      if (pending.current) window.clearTimeout(pending.current)
      pending.current = window.setTimeout(refreshAll, 400)
    }
    // Additive event from the station-map save endpoint (another screen rearranged the floor).
    const onMap = (data: any) => {
      if (Number(data?.vendor_id) !== vendorId) return
      void loadZones()
      void refreshConsoles(true)
    }
    REFRESH_EVENTS.forEach(event => socket.on(event, handler))
    socket.on("station_map_updated", onMap)
    return () => {
      REFRESH_EVENTS.forEach(event => socket.off(event, handler))
      socket.off("station_map_updated", onMap)
      if (pending.current) window.clearTimeout(pending.current)
    }
  }, [socket, vendorId, isConnected, joinVendor, refreshAll, loadZones, refreshConsoles])

  useEffect(() => {
    const onRefresh = () => refreshAll()
    window.addEventListener("refresh-dashboard", onRefresh)
    const poll = window.setInterval(refreshAll, 60_000)
    return () => { window.removeEventListener("refresh-dashboard", onRefresh); window.clearInterval(poll) }
  }, [refreshAll])

  const stations = useMemo(() => applyLocalPositions(buildStations(consoles, landingData, now), mapLayout.local),
    [consoles, landingData, now, mapLayout.local])
  const stationsRef = useRef(stations)
  stationsRef.current = stations
  const types = useMemo(() => {
    const map = new Map<string, { name: string; count: number; live: number; free: number }>()
    stations.forEach(s => {
      const t = map.get(s.type) || { name: s.typeName, count: 0, live: 0, free: 0 }
      t.count += 1
      if (isLiveState(s.state)) t.live += 1
      if (s.state === "free") t.free += 1
      map.set(s.type, t)
    })
    return Array.from(map, ([type, v]) => ({ type, ...v }))
  }, [stations])
  // Default: the type with the most stations; a remembered type wins while it still exists.
  const activeType = types.some(t => t.type === typeFilter) ? typeFilter
    : [...types].sort((a, b) => b.count - a.count)[0]?.type || ""
  const typeStations = useMemo(() => stations.filter(s => s.type === activeType), [stations, activeType])
  // Back to 100% whenever the console tab changes.
  useEffect(() => setZoomState(1), [activeType])
  const onTypeChangeRef = useRef(onTypeChange)
  onTypeChangeRef.current = onTypeChange
  useEffect(() => {
    if (!activeType) return
    onTypeChangeRef.current?.({ type: activeType, gameId: stationsRef.current.find(st => st.type === activeType)?.gameId ?? null })
  }, [activeType])
  useEffect(() => {
    if (!placing) return
    const type = stationsRef.current.find(st => st.gameId === placing.booking.gameId)?.type
    if (type) setTypeFilter(type)
    setOpenId(null)
  }, [placing, setTypeFilter])
  const summary = useMemo(() => availabilitySummary(stations), [stations])
  const typePresent = useMemo(() => availabilitySummary(typeStations).present, [typeStations])
  // The attention pill briefly rings the overtime / ending-soon tiles (switching type when needed).
  const [flash, setFlash] = useState(false)
  const flashAttention = () => {
    const first = stations.find(st => st.state === "overtime") || stations.find(st => st.state === "ending")
    if (first && first.type !== activeType) setTypeFilter(first.type)
    setFlash(true)
    window.setTimeout(() => setFlash(false), 2400)
  }
  const occupied = stations.filter(s => isLiveState(s.state)).length

  // Front Desk: stations nobody arranged wrap to the panel's width, so none hide past its right edge.
  // Arranged stations keep their saved places.
  const [fitColumns, setFitColumns] = useState(DEFAULT_COLUMNS)
  useEffect(() => {
    const box = viewportRef.current
    if (!embedded || !box) return
    const observer = new ResizeObserver(() => {
      if (box.clientWidth) setFitColumns(Math.min(DEFAULT_COLUMNS, Math.floor((box.clientWidth - 32 + GAP) / (CELL_W + GAP))))
    })
    observer.observe(box)
    return () => observer.disconnect()
  }, [embedded])
  const layout = useMemo(() => layoutStations(stations, fitColumns, mapLayout.zones), [stations, fitColumns, mapLayout.zones])
  const liveZones = useMemo(() => {
    return mergeZones(mapLayout.zones, layout.autoZones)
  }, [mapLayout.zones, layout.autoZones])

  const cells = arranging ? draftCells : layout.cells
  // Outside Arrange, only the chosen type's block is drawn (its own labels, other types' space trimmed).
  const typeCells = useMemo(() => typeStations.map(s => layout.cells.get(s.id)).filter((c): c is Cell => !!c), [typeStations, layout.cells])
  const zones = arranging ? draftZones : zonesForCells(liveZones, typeCells)
  const extent = useMemo(() => {
    if (arranging) {
      let cols = DEFAULT_COLUMNS, rows = 1
      cells.forEach(c => { cols = Math.max(cols, c.x + 1); rows = Math.max(rows, c.y + 1) })
      zones.forEach(z => { cols = Math.max(cols, z.x + z.w); rows = Math.max(rows, z.y + 1) })
      return { x0: 0, y0: 0, cols: cols + 2, rows: rows + 2 } // room to drag into
    }
    let minX = Infinity, minY = Infinity, maxX = 0, maxY = 0
    typeCells.forEach(c => { minX = Math.min(minX, c.x); minY = Math.min(minY, c.y); maxX = Math.max(maxX, c.x + 1); maxY = Math.max(maxY, c.y + 1) })
    zones.forEach(z => { minX = Math.min(minX, z.x); minY = Math.min(minY, z.y); maxX = Math.max(maxX, z.x + z.w); maxY = Math.max(maxY, z.y + 1) })
    if (!Number.isFinite(minX)) return { x0: 0, y0: 0, cols: 1, rows: 1 }
    return { x0: minX, y0: minY, cols: maxX - minX, rows: maxY - minY }
  }, [cells, zones, arranging, typeCells])
  // A label-only first row needs just the label's height, not a whole tile row.
  const topTrim = !arranging && zones.some(z => z.y === extent.y0) && !typeCells.some(c => c.y === extent.y0) ? LABEL_ROW_TRIM : 0
  const at = (cell: Cell) => { const p = mapCellPos({ x: cell.x - extent.x0, y: cell.y - extent.y0 }); return { left: p.left, top: p.top - topTrim } }
  const canvasW = extent.cols * (CELL_W + GAP) - GAP
  const canvasH = extent.rows * (CELL_H + GAP) - GAP - topTrim

  const fit = useCallback(() => {
    const box = viewportRef.current
    if (!box || !box.clientWidth) return null
    return readableFit(box.clientWidth - 32, box.clientHeight - 32, canvasW, canvasH)
  }, [canvasW, canvasH])

  // ---- Arrange mode ----
  const startArrange = () => {
    setOpenId(null)
    setDraftCells(new Map(layout.cells))
    setDraftZones(liveZones.map(z => ({ ...z })))
    setArranging(true)
  }
  const cancelArrange = () => { setArranging(false); setEditingZone(null); setDragging(null) }
  const dropOn = (target: Cell) => {
    if (!dragging) return
    if (dragging.kind === "zone") {
      setDraftZones(list => list.map((z, i) => i === dragging.id ? { ...z, x: target.x, y: target.y } : z))
    } else {
      setDraftCells(prev => {
        const next = new Map(prev)
        const from = next.get(dragging.id)
        const occupant = Array.from(next).find(([, c]) => c.x === target.x && c.y === target.y)?.[0]
        if (occupant !== undefined && occupant !== dragging.id && from) next.set(occupant, from) // swap
        next.set(dragging.id, target)
        return next
      })
    }
    setDragging(null)
  }
  const autoArrange = () => {
    const fresh = layoutStations(stations.map(s => ({ ...s, mapX: null, mapY: null })), DEFAULT_COLUMNS)
    setDraftCells(new Map(fresh.cells))
    setDraftZones(fresh.autoZones)
  }
  const addZone = () => {
    const y = extent.rows - (arranging ? 2 : 0)
    setDraftZones(list => [...list, { label: "New zone", x: 0, y: Math.max(0, y), w: 4 }])
    setEditingZone(draftZones.length)
  }
  const saveArrange = async () => {
    if (!vendorId) return
    setSaving(true)
    try {
      const body = {
        positions: stations.map(s => {
          const c = draftCells.get(s.id)
          return { console_id: s.id, x: c ? c.x : null, y: c ? c.y : null }
        }),
        zones: draftZones.filter(z => z.label.trim()).map(z => ({ ...z, label: z.label.trim().slice(0, 40) })),
      }
      const saved = await putStationMap(vendorId, body)
      if (saved.ok) {
        clearLocalLayout(vendorId)
        mapLayout.setLocal(null)
        mapLayout.setServerZones(Array.isArray(saved.data?.zones) ? saved.data.zones : body.zones)
        setArranging(false)
        setEditingZone(null)
        await refreshConsoles(true)
        toast.success("Floor map saved")
        return
      }
      const failure = saveFailureMessage(saved.status, saved.data?.error)
      if (!failure.keepLocally) { toast.error(failure.message); return }
      // Keep the arrangement on this device so it is not lost; it syncs when the server accepts it.
      writeLocalLayout(vendorId, body)
      mapLayout.setLocal(readLocalLayout(vendorId))
      setArranging(false)
      setEditingZone(null)
      toast.warning(failure.message, { duration: 8000 })
    } finally {
      setSaving(false)
    }
  }

  // ---- Actions ----
  const startSession = (s: Station) => {
    setOpenId(null)
    const handled = requestStationBooking({ type: s.type, gameId: s.gameId ?? undefined, stationId: s.id })
    if (!handled) toast.info("Booking form is still loading. Try again in a moment.")
  }
  const extend = (s: Station, minutes: number) => {
    if (s.end === null) return
    setOpenId(null)
    // Starts at the booking's scheduled end so its own booking never blocks the extra time.
    const next = extensionStart(s, now)
    const handled = requestStationBooking({
      type: s.type, gameId: s.gameId ?? undefined, stationId: s.id, mode: "extend",
      date: istDate(new Date(next.start)), startClock: istClockOf(next.start), durationMin: minutes + next.overtimeMinutes,
      customer: s.player ? { name: s.player, phone: s.phone } : undefined,
      extendsBookingId: next.extendsBookingId ?? undefined,
      players: playersOfRow(s.liveSlot).length,
    })
    if (!handled) toast.info("Booking form is still loading. Try again in a moment.")
  }
  const checkInBooking = (s: Station) => {
    const next = s.upcoming[0]
    if (!next) return startSession(s)
    setOpenId(null)
    checkIn.open(next.raw || { bookingId: next.bookingId, game_id: next.gameId ?? s.gameId, username: next.name }, s.id)
  }
  const endSession = (s: Station) => {
    if (s.liveSlot) { setOpenId(null); setEndSlot(normalizeLiveSlot(s.liveSlot)); return }
    // Started on the PC (kid account, cafe wallet): no booking row, ends through the cafe session API.
    if (s.qrSessionId) { setOpenId(null); setEndKiosk({ sessionId: s.qrSessionId, code: s.code, player: s.player }) }
  }

  const tileCaption = (s: Station) => {
    if (isLiveState(s.state)) return remainingLabel(s.remainingMs)
    if (s.state === "booked" && s.upcoming[0]) return `Booked · ${Math.max(1, Math.round((s.upcoming[0].start - now) / 60000))}m`
    return undefined
  }
  // Small line under the tile: money for live sessions, the next booking otherwise.
  const tileFootnote = (s: Station): { text: string; tone: string } | null => {
    if (isLiveState(s.state)) {
      return s.amountDue > 0 ? { text: `${formatRupees(s.amountDue)} due`, tone: "text-amber-300" } : { text: "Paid", tone: "text-emerald-400/80" }
    }
    const next = s.upcoming[0]
    if (!next) return null
    return { text: s.state === "booked" ? `${showClock(istClockOf(next.start))} · ${next.name}` : `Next ${showClock(istClockOf(next.start))}`, tone: "text-muted-foreground" }
  }

  const loading = consolesLoading && stations.length === 0

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {/* Header: one summary, console tabs carry availability, an attention pill only when needed. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {!arranging && types.length > 1 && (
          <div className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-border bg-muted/40 p-1" role="radiogroup" aria-label="Console type">
            {summary.types.map(t => (
              <button key={t.type} type="button" role="radio" aria-checked={activeType === t.type} onClick={() => { setTypeFilter(t.type); setOpenId(null) }}
                title={`${t.name}: ${t.inUse} in use, ${t.free} free${t.offline ? `, ${t.offline} offline` : ""}`}
                className={cn("inline-flex h-10 flex-col items-start justify-center rounded-lg px-3 text-left transition-colors",
                  activeType === t.type ? "bg-card text-foreground shadow-sm ring-1 ring-inset ring-primary/40" : "text-muted-foreground hover:bg-white/[0.04] hover:text-foreground")}>
                <span className="flex items-baseline gap-2 text-sm font-semibold leading-none">
                  {t.name}
                  <span className="text-xs font-normal tabular-nums text-muted-foreground">{t.free} free · {t.inUse} in use</span>
                </span>
                <span aria-hidden className="mt-1.5 flex h-1 w-full min-w-[72px] overflow-hidden rounded-full bg-muted">
                  <span className="h-full bg-primary" style={{ width: `${(t.inUse / Math.max(1, t.total)) * 100}%` }} />
                  <span className="h-full bg-emerald-400/70" style={{ width: `${(t.free / Math.max(1, t.total)) * 100}%` }} />
                </span>
              </button>
            ))}
          </div>
        )}
        {!embedded && !arranging && (
          <span className="text-sm text-muted-foreground"><span className="font-semibold tabular-nums text-foreground">{summary.all.inUse}</span> of {summary.all.total} in use</span>
        )}
        {/* Overview lists these in Needs attention, so the pill is for Gaming Stations only. */}
        {!embedded && !arranging && (summary.all.overtime > 0 || summary.all.ending > 0) && (
          <button type="button" onClick={flashAttention}
            title="Show these stations on the map"
            className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold",
              summary.all.overtime > 0 ? "border-red-500/40 bg-red-500/10 text-red-300 hover:bg-red-500/20" : "border-amber-400/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20")}>
            <AlertTriangle className="h-3.5 w-3.5" />
            {[summary.all.overtime ? `${summary.all.overtime} overtime` : "", summary.all.ending ? `${summary.all.ending} ending soon` : ""].filter(Boolean).join(" · ")}
          </button>
        )}
        <div className="ml-auto flex items-center gap-2">
          {!arranging && actions}
          {!arranging && (
            <div className="inline-flex items-center rounded-lg border border-border bg-card" role="group" aria-label="Zoom">
              <button type="button" aria-label="Zoom out" className="grid h-8 w-8 place-items-center text-muted-foreground hover:text-foreground disabled:opacity-40" disabled={zoom <= ZOOM_MIN} onClick={() => setZoom(zoom - 0.1)}><Minus className="h-4 w-4" /></button>
              <span className="w-11 text-center text-xs tabular-nums text-muted-foreground">{Math.round(zoom * 100)}%</span>
              <button type="button" aria-label="Zoom in" className="grid h-8 w-8 place-items-center text-muted-foreground hover:text-foreground disabled:opacity-40" disabled={zoom >= ZOOM_MAX} onClick={() => setZoom(zoom + 0.1)}><Plus className="h-4 w-4" /></button>
              <button type="button" aria-label="Fit to screen" title="Fit" className="grid h-8 w-8 place-items-center border-l border-border text-muted-foreground hover:text-foreground" onClick={() => { const scale = fit(); if (scale) setZoom(scale) }}><Maximize2 className="h-3.5 w-3.5" /></button>
            </div>
          )}
          {canArrange && !arranging && (
            <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5" onClick={startArrange}><Move className="h-3.5 w-3.5" />Arrange</Button>
          )}
        </div>
      </div>

      {arranging && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/[0.06] px-3 py-2">
          <Move className="h-4 w-4 text-primary" />
          <p className="text-sm text-foreground">Drag stations and labels onto the grid. Drop on a station to swap.</p>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5" onClick={addZone}><Tag className="h-3.5 w-3.5" />Add zone label</Button>
            <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5" onClick={autoArrange}><RotateCcw className="h-3.5 w-3.5" />Auto-arrange</Button>
            <Button type="button" variant="ghost" size="sm" className="h-8" onClick={cancelArrange} disabled={saving}>Cancel</Button>
            <Button type="button" size="sm" className="h-8 gap-1.5" onClick={saveArrange} disabled={saving}><Check className="h-3.5 w-3.5" />{saving ? "Saving…" : "Save layout"}</Button>
          </div>
        </div>
      )}

      {placing && !arranging && (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-100">
          Drop <span className="font-semibold">{placing.name}</span> on a highlighted free station, or tap one.
          <button type="button" className="ml-auto rounded-md border border-emerald-400/40 px-2.5 py-1 text-xs font-semibold hover:bg-emerald-500/20" onClick={onCancelPlace}>Cancel</button>
        </div>
      )}

      {mapLayout.local && !arranging && (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          This layout is saved on this device only: {mapLayout.serverReady === false ? "the server is not updated for floor maps yet." : "it has not reached the server yet."} It syncs automatically.
          <button type="button" className="ml-auto underline hover:text-amber-100" onClick={() => void loadZones()}>Retry now</button>
        </div>
      )}

      {/* Canvas */}
      <div ref={viewportRef} className="relative min-h-[420px] flex-1 overflow-auto rounded-lg border border-border bg-[radial-gradient(hsl(var(--foreground)/0.06)_1px,transparent_1px)] [background-size:18px_18px]">
        {loading ? (
          <SectionSkeleton variant="slots" rows={12} className="p-6" label="Loading stations" />
        ) : stations.length === 0 ? (
          <div className="grid h-full place-items-center p-8 text-center">
            <div><LayoutGrid className="mx-auto mb-2 h-8 w-8 text-muted-foreground" /><p className="text-sm font-medium text-foreground">No stations yet</p><p className="mt-1 text-xs text-muted-foreground">Add a console to see it on the floor map.</p></div>
          </div>
        ) : (
          <div className="p-4" style={{ width: canvasW * zoom + 32, height: canvasH * zoom + 32 }}>
            <div className="relative origin-top-left" style={{ width: canvasW, height: canvasH, transform: `scale(${zoom})` }}>
              {arranging && Array.from({ length: extent.rows * extent.cols }, (_, i) => {
                const cell = { x: i % extent.cols, y: Math.floor(i / extent.cols) }
                return <div key={cellKey(cell)} className="absolute rounded-lg border border-dashed border-foreground/10"
                  style={{ ...at(cell), width: CELL_W, height: CELL_H }}
                  onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = "move" }}
                  onDrop={e => { e.preventDefault(); dropOn(cell) }} />
              })}

              {zones.map((zone, index) => (
                <div key={`zone-${index}`} className={cn("absolute flex items-end pb-1", arranging ? "z-20" : "pointer-events-none z-0")}
                  style={{ ...at(zone), width: zone.w * (CELL_W + GAP) - GAP, height: CELL_H }}
                  onDragOver={arranging ? e => e.preventDefault() : undefined}
                  onDrop={arranging ? e => { e.preventDefault(); dropOn({ x: zone.x, y: zone.y }) } : undefined}>
                  {arranging && editingZone === index ? (
                    <span className="flex w-full items-center gap-1 rounded-md border border-primary/50 bg-card p-1">
                      <input autoFocus value={zone.label} maxLength={40} aria-label="Zone label"
                        onChange={e => setDraftZones(list => list.map((z, i) => i === index ? { ...z, label: e.target.value } : z))}
                        onKeyDown={e => { if (e.key === "Enter" || e.key === "Escape") setEditingZone(null) }}
                        className="h-7 min-w-0 flex-1 rounded bg-transparent px-1.5 text-sm text-foreground outline-none" />
                      <button type="button" aria-label="Narrower" className="grid h-7 w-6 place-items-center text-muted-foreground hover:text-foreground" onClick={() => setDraftZones(list => list.map((z, i) => i === index ? { ...z, w: Math.max(1, z.w - 1) } : z))}><Minus className="h-3 w-3" /></button>
                      <button type="button" aria-label="Wider" className="grid h-7 w-6 place-items-center text-muted-foreground hover:text-foreground" onClick={() => setDraftZones(list => list.map((z, i) => i === index ? { ...z, w: Math.min(24, z.w + 1) } : z))}><Plus className="h-3 w-3" /></button>
                      <button type="button" aria-label="Remove label" className="grid h-7 w-7 place-items-center text-muted-foreground hover:text-red-300" onClick={() => { setDraftZones(list => list.filter((_, i) => i !== index)); setEditingZone(null) }}><Trash2 className="h-3.5 w-3.5" /></button>
                      <button type="button" aria-label="Done" className="grid h-7 w-7 place-items-center text-primary" onClick={() => setEditingZone(null)}><Check className="h-3.5 w-3.5" /></button>
                    </span>
                  ) : (
                    <span draggable={arranging}
                      onDragStart={arranging ? e => { e.dataTransfer.effectAllowed = "move"; setDragging({ kind: "zone", id: index }) } : undefined}
                      onDragEnd={() => setDragging(null)}
                      onClick={arranging ? () => setEditingZone(index) : undefined}
                      className={cn("flex w-full items-center gap-2 border-b border-border pb-1.5 t-label",
                        arranging && "cursor-grab rounded-md border border-dashed border-foreground/20 bg-card/80 px-2 py-1.5 hover:border-primary/60")}>
                      <Tag className="h-3 w-3 opacity-70" />{zone.label}
                    </span>
                  )}
                </div>
              ))}

              {(arranging ? stations : typeStations).map(s => {
                const cell = cells.get(s.id)
                if (!cell) return null
                const dimmed = false
                const tile = (
                  <StationTile
                    code={s.code}
                    consoleType={s.type}
                    icon={s.icon}
                    state={s.state}
                    progress={s.progress}
                    linked={!!consoleById.get(s.id)?.kioskLinked}
                    caption={arranging ? s.typeName : tileCaption(s)}
                    footnote={arranging ? null : tileFootnote(s)}
                    title={`${s.code}${s.fullName !== s.code ? ` · ${s.fullName}` : ""} · ${STATION_STATE_LABEL[s.state]}`}
                    selected={!arranging && openId === s.id}
                    dragging={dragging?.kind === "station" && dragging.id === s.id}
                    draggable={arranging}
                    onDragStart={arranging ? e => { e.dataTransfer.effectAllowed = "move"; setDragging({ kind: "station", id: s.id }) } : undefined}
                    onDragEnd={() => setDragging(null)}
                    onDragOver={arranging ? e => e.preventDefault() : undefined}
                    onDrop={arranging ? e => { e.preventDefault(); dropOn(cell) } : undefined}
                    className={cn(arranging && "cursor-grab active:cursor-grabbing",
                      flash && (s.state === "overtime" || s.state === "ending") && "ring-[3px] ring-offset-2 ring-offset-background " + (s.state === "overtime" ? "ring-red-400" : "ring-amber-300"))}
                  />
                )
                const drop = placing && !arranging ? dropValidity(placing.booking, s, now, ms => showClock(istClockOf(ms))) : null
                if (drop) {
                  const hot = drop.enabled && dropHover === s.id
                  const move = drop.enabled && needsMove(placing!.booking.raw, s.id)
                  return (
                    <div key={s.id} data-station-id={s.id} data-drop-target={drop.enabled ? (hot ? "active" : "valid") : "invalid"}
                      className={cn("absolute rounded-lg transition-[opacity,box-shadow,transform] duration-150",
                        hot ? "z-20 scale-[1.06] ring-[3px] ring-emerald-400 ring-offset-2 ring-offset-background shadow-lg shadow-emerald-500/30"
                          : drop.enabled ? "z-10 ring-1 ring-emerald-400/60 ring-offset-2 ring-offset-background" : "z-10 opacity-35")}
                      style={{ ...at(cell), width: CELL_W, height: CELL_H }} title={drop.enabled ? `${move ? "Move & start" : "Start"} ${placing!.name} on ${s.code}` : drop.reason}
                      onDragEnter={() => { if (drop.enabled) setDropHover(s.id) }}
                      onDragOver={e => { if (drop.enabled) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; if (dropHover !== s.id) setDropHover(s.id) } }}
                      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropHover(h => (h === s.id ? null : h)) }}
                      onMouseEnter={() => { if (drop.enabled) setDropHover(s.id) }}
                      onMouseLeave={() => setDropHover(h => (h === s.id ? null : h))}
                      onDrop={e => { e.preventDefault(); setDropHover(null); if (drop.enabled) onPlace?.(s) }}
                      onClickCapture={e => { e.preventDefault(); e.stopPropagation(); if (drop.enabled) onPlace?.(s); else toast.info(drop.reason) }}>
                      {tile}
                      {hot && (
                        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-lg bg-emerald-500/30 px-2 text-center backdrop-blur-[1px]">
                          <span className="grid h-6 w-6 place-items-center rounded-full bg-emerald-400 text-emerald-950">{move ? <ArrowRightLeft className="h-3.5 w-3.5" /> : <Check className="h-4 w-4" />}</span>
                          <span className="text-xs font-semibold leading-tight text-white drop-shadow">{move ? "Drop to move & start" : "Drop to start"} on {s.code}</span>
                        </div>
                      )}
                      {!drop.enabled && (
                        <div className="pointer-events-none absolute inset-x-1 bottom-1 truncate rounded bg-background/90 px-1.5 py-0.5 text-center text-[10px] leading-tight text-muted-foreground">{drop.reason}</div>
                      )}
                    </div>
                  )
                }
                return (
                  <div key={s.id} data-station-id={s.id} className={cn("absolute z-10 transition-[left,top,opacity] duration-200", dimmed && "pointer-events-none opacity-20")}
                    style={{ ...at(cell), width: CELL_W, height: CELL_H }}>
                    {arranging ? tile : (
                      <Popover open={openId === s.id} onOpenChange={open => setOpenId(open ? s.id : null)}>
                        <PopoverTrigger asChild>{tile}</PopoverTrigger>
                        <PopoverContent side="right" align="start" sideOffset={8} collisionPadding={12} className="max-h-[var(--radix-popover-content-available-height)] w-[360px] max-w-[95vw] overflow-y-auto bg-popover p-0">
                          <StationPopover station={s} vendorId={vendorId} pcAccess={isLiveState(s.state) ? <>
                              <StartOnPc consoleId={s.id} starts={pcStarts.starts} onChanged={() => { void pcStarts.refresh() }} className="border-b border-border px-4 py-3" />
                              <WholePcSwitch consoleId={s.id} overview={wholePc.overview} onChanged={() => { void wholePc.refresh() }} className="border-b border-border px-4 py-3" />
                            </> : null}
                            now={now} showClock={showClock} canBook={canBook}
                            onStart={() => startSession(s)} onCheckIn={() => checkInBooking(s)} onExtend={m => extend(s, m)} onEnd={() => endSession(s)}
                            onMove={canMoveSession(s, isLiveState(s.state)) ? () => { setOpenId(null); setMoving(s) } : undefined}
                            onCheckOut={() => { setOpenId(null); if (s.bookingId) setCheckingOut({ bookingId: s.bookingId, code: s.code }) }}
                            onAddPlayers={() => { setOpenId(null); if (s.bookingId) setAddingPlayers({ bookingId: s.bookingId, code: s.code }) }}
                            onDetails={() => { setOpenId(null); setDetails(s) }} onClose={() => setOpenId(null)}
                            onMeals={() => { setOpenId(null); if (s.bookingId) setMeals({ bookingId: String(s.bookingId), name: s.player || "Guest", station: s.code }) }}
                            manage={manageable && consoleById.get(s.id) ? (
                              <ConsoleManageSection console={consoleById.get(s.id)!} code={s.code} actions={consoleActions}
                                tv={tvByStation.get(s.id)} tvAvailable={tvAvailable} onTvChanged={() => { void refreshTv() }}
                                onEdit={onEditConsole} onBeforeAction={() => setOpenId(null)} />
                            ) : null} />
                        </PopoverContent>
                      </Popover>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {!arranging && typePresent.length > 0 && (
        <div className="-mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 t-caption text-muted-foreground" aria-label="Legend">
          {typePresent.map(state => (
            <span key={state} className="inline-flex items-center gap-1.5"><StateDot state={state} />{STATION_STATE_LABEL[state]}</span>
          ))}
          <span className={cn("ml-auto", isConnected ? "text-emerald-400/80" : "text-amber-400")}>{isConnected ? "Live" : "Reconnecting…"}</span>
        </div>
      )}

      {mounted && createPortal(
        <ExtraBookingOverlay
          showOverlay={!!endSlot}
          setShowOverlay={open => { if (!open) setEndSlot(null) }}
          selectedSlot={endSlot}
          vendorId={vendorId}
          setRefreshSlots={() => refreshAll()}
          setSelectedSlot={setEndSlot}
          calculateExtraTime={calculateExtraTime}
          calculateExtraAmount={calculateExtraAmount}
          formatTime={formatTime}
          releaseSlot={releaseSlot}
        />,
        document.body,
      )}
      {checkIn.dialog}
      {endKiosk && <KioskSessionEndDialog vendorId={vendorId} target={endKiosk} onClose={() => setEndKiosk(null)} onDone={refreshAll} />}
      {manageable && consoleActions.dialogs}
      {meals && <MealDetailsModal isOpen onClose={() => setMeals(null)} bookingId={meals.bookingId} customerName={meals.name} stationLabel={meals.station} initialMode="add" vendorId={vendorId ? String(vendorId) : undefined} />}
      {moving && vendorId && <MoveSessionDialog vendorId={vendorId} station={moving} stations={stations} onClose={() => setMoving(null)} onDone={refreshAll} />}
      {checkingOut && <PlayerCheckoutDialog vendorId={vendorId} bookingId={checkingOut.bookingId} station={checkingOut.code} onClose={() => setCheckingOut(null)} onDone={refreshAll} />}
      {addingPlayers && <AddPlayersDialog vendorId={vendorId} bookingId={addingPlayers.bookingId} station={addingPlayers.code} onClose={() => setAddingPlayers(null)} onDone={refreshAll} />}
      {details && (
        <BookingDetailsDialog live vendorId={vendorId} onMeals={() => { const d = details; setDetails(null); if (d.bookingId) setMeals({ bookingId: String(d.bookingId), name: d.player || "Guest", station: d.code }) }} code={details.code} name={details.fullName}
          booking={(details.liveSlot && bookingWindowOf(details.liveSlot)) || {
            bookingId: details.bookingId, name: details.player || "Guest", phone: details.phone, start: details.start ?? now, end: details.end ?? now,
            stationId: details.id, gameId: details.gameId, status: "current", raw: details.liveSlot || {},
          }}
          onClose={() => setDetails(null)} onAfter={refreshAll} onCheckIn={() => {}} onCancel={() => {}} onNoShow={() => {}} />
      )}
    </div>
  )
}

function StationPopover({ station: s, vendorId, now, showClock, canBook, onStart, onCheckIn, onExtend, onEnd, onMove, onAddPlayers, onCheckOut, onDetails, onClose, onMeals, manage, pcAccess }: {
  /** Kiosk or whole PC, for a running PC session. */
  pcAccess?: React.ReactNode
  /** Console details and Edit / Release / More, as in the List view. */
  manage?: React.ReactNode
  vendorId: number | null
  onMeals: () => void
  onCheckIn: () => void
  station: Station
  now: number
  showClock: (value: string) => string
  canBook: boolean
  onStart: () => void
  onExtend: (minutes: number) => void
  onEnd: () => void
  /** Move the gamer to another PC; PCs with a running session only. */
  onMove?: () => void
  onAddPlayers: () => void
  onCheckOut: () => void
  onDetails: () => void
  onClose: () => void
}) {
  const { activeStaff } = useAccess()
  const live = isLiveState(s.state)
  const walkIn = walkInWindow(s.upcoming[0]?.start, now, ms => showClock(istClockOf(ms)))
  const overtime = live && s.remainingMs !== null && s.remainingMs < 0
  const tail = phoneTail(s.phone)
  const clock = (ms: number) => showClock(istClockOf(ms))
  const label = "t-label"
  const players = live && s.liveSlot ? playersOfRow(s.liveSlot, { name: s.player, phone: s.phone }) : []
  // Read when the card opens, and again when the bill, the time or the group changes.
  const loadedVisit = useVisitBreakdown(vendorId, [live && s.liveSlot ? s.bookingId : null], `${s.amountDue}-${s.end}-${players.length}`)
  const visit = loadedVisit && withRunningExtra(loadedVisit)
  const extraNow = loadedVisit?.extra_now?.amount || 0
  return (
    <div className="text-sm">
      <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-lg font-semibold leading-none text-foreground">{s.code}</span>
            {overtime ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-red-500/40 bg-red-500/10 px-2 py-0.5 t-caption font-semibold text-red-300">
                <StateDot state="overtime" className="h-1.5 w-1.5" />Overtime {remainingLabel(s.remainingMs).replace(" over", "")}
              </span>
            ) : (
              <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 t-caption font-medium", STATE_STYLE[s.state].tile.split(" hover:")[0], STATE_STYLE[s.state].text)}>
                <StateDot state={s.state} className="h-1.5 w-1.5" />{STATION_STATE_LABEL[s.state]}
              </span>
            )}
          </div>
          <p className="mt-1 truncate text-xs text-muted-foreground" title={s.fullName}>{s.typeName}{s.fullName !== s.code ? ` · ${s.fullName}` : ""}</p>
        </div>
        <button type="button" aria-label="Close" onClick={onClose} className="-mr-1 grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><X className="h-4 w-4" /></button>
      </div>

      {live && (
        <div className="space-y-3 border-b border-border px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-medium text-foreground">{s.player || "Guest"}</p>
              {tail && <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground"><Phone className="h-3 w-3" />•••• {tail}</p>}
            </div>
            <div className="text-right">
              <p className={cn("text-lg font-semibold tabular-nums leading-none", s.state === "ending" ? "text-amber-300" : "text-foreground")}>{remainingLabel(s.remainingMs)}</p>
              {s.start !== null && s.end !== null && <p className="mt-1 text-xs tabular-nums text-muted-foreground">{clock(s.start)} – {clock(s.end)}</p>}
            </div>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div className={cn("h-full rounded-full", STATE_STYLE[s.state].bar)} style={{ width: `${Math.round(s.progress * 100)}%` }} />
          </div>
          <dl className="grid grid-cols-2 gap-3 text-xs">
            <div><dt className={label}>Rate</dt><dd className="mt-0.5 text-foreground">{s.slotPrice != null ? `${formatRupees(s.slotPrice)} / slot` : s.typeName}</dd></div>
            <div><dt className={label}>Amount</dt><dd className={cn("mt-0.5 tabular-nums", s.amountDue > 0 || overtime ? "text-amber-300" : "text-emerald-300")}>{s.amountDue + extraNow > 0 ? `${formatRupees(s.amountDue + extraNow)} due` : overtime ? "Paid + extra time due" : "Paid"}
              {extraNow > 0 && <span className="block text-muted-foreground">incl. {formatRupees(extraNow)} extra time so far</span>}</dd></div>
          </dl>
          {players.length > 0 && (
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className={label}>{headCount(players.length, visit)}</p>
                {canBook && s.bookingId && (<span className="flex items-center">
                  <button type="button" onClick={onDetails} className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground">
                    <Pencil className="h-3 w-3" />Edit names
                  </button>
                  <button type="button" onClick={onAddPlayers} className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-primary hover:bg-primary/10">
                    <UserPlus className="h-3.5 w-3.5" />Add players
                  </button>
                </span>)}
              </div>
              {players.length > 1 && (
                <ul className="mt-1 divide-y divide-border text-xs">
                  {players.map(p => {
                    const played = visit?.players.find(one => one.position === p.position)
                    const tail = phoneTail(p.phone || "")
                    return (
                      <li key={p.position} className="py-1.5">
                        <div className="flex items-baseline justify-between gap-2">
                          {p.name ? <span className="truncate font-medium text-foreground">{p.name}</span>
                            : <button type="button" onClick={onDetails} className="text-amber-300 underline-offset-2 hover:underline">Player {p.position}: name not added</button>}
                          {played ? <span className="flex shrink-0 items-baseline gap-1.5 font-medium tabular-nums text-foreground"><PlayerFood player={played} />{visit && <PlayerPays player={played} visit={visit} />}{formatRupees(played.amount)}</span>
                            : tail && <span className="shrink-0 tabular-nums text-muted-foreground">•••• {tail}</span>}
                        </div>
                        {played && (
                          <div className="mt-0.5 flex items-center justify-between gap-2">
                            <span className="tabular-nums text-muted-foreground">{tail && `•••• ${tail}`}</span><PlayerTimes player={played} />
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          )}
          <button type="button" onClick={onMeals} disabled={!s.bookingId}
            className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md border border-border bg-card text-sm font-medium text-foreground transition-colors hover:border-primary/60 hover:bg-primary/10 disabled:opacity-45">
            <UtensilsCrossed className="h-3.5 w-3.5" />Add meal / snacks
          </button>
          {canBook && s.bookingId && canCheckOutPlayers(visit) && (
            <button type="button" onClick={onCheckOut}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md border border-border bg-card text-sm font-medium text-foreground transition-colors hover:border-primary/60 hover:bg-primary/10">
              <LogOut className="h-3.5 w-3.5" />Check out a player
            </button>
          )}
          {canBook && onMove && (
            <button type="button" onClick={onMove}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md border border-border bg-card text-sm font-medium text-foreground transition-colors hover:border-primary/60 hover:bg-primary/10">
              <ArrowRightLeft className="h-3.5 w-3.5" />Move to another PC
            </button>
          )}
          {canBook && s.end !== null && !s.qrSessionId && (
            <div>
              <p className={label}>Extend</p>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                {EXTEND_CHOICES.map(m => (
                  <button key={m} type="button" onClick={() => onExtend(m)}
                    className="h-8 rounded-md border border-border bg-card text-xs font-medium text-foreground transition-colors hover:border-primary/60 hover:bg-primary/10">
                    +{m < 60 ? `${m}m` : "1h"}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {pcAccess}

      <div className="border-b border-border px-4 py-3">
        <p className={label}>Next bookings</p>
        {s.upcoming.length ? (
          <ul className="mt-1.5 space-y-1.5">
            {s.upcoming.map((b, i) => (
              <li key={`${b.bookingId}-${i}`} className="flex items-center justify-between gap-2 text-xs">
                <span className="flex min-w-0 items-center gap-1.5 text-foreground"><Clock className="h-3 w-3 shrink-0 text-muted-foreground" /><span className="truncate">{b.name}</span></span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{clock(b.start)} – {clock(b.end)}{b.start > now && b.start - now < 3600000 ? ` · in ${Math.max(1, Math.round((b.start - now) / 60000))}m` : ""}</span>
              </li>
            ))}
          </ul>
        ) : <p className="mt-1 text-xs text-muted-foreground">Nothing booked on this station.</p>}
      </div>

      {activeStaff && !canBook && <p className="px-4 pt-3 text-xs text-amber-300">Your role can't manage bookings. Ask the owner, or switch user.</p>}
      <div className="flex items-center gap-2 px-4 py-3">
        {s.state === "booked" && s.upcoming[0] ? (
          <div className="flex flex-1 flex-col gap-1.5">
            <Button type="button" size="sm" className="h-9 w-full gap-1.5" disabled={!canBook} onClick={onCheckIn}>
              <LogIn className="h-3.5 w-3.5" /><span className="truncate">Check in {s.upcoming[0].name} on {s.code}</span>
            </Button>
            {walkIn && (
              <Button type="button" size="sm" variant="outline" className="h-8 w-full gap-1.5 text-xs" disabled={!canBook} onClick={onStart}>
                <Play className="h-3 w-3" />New walk-in session · {walkIn.label.toLowerCase()}
              </Button>
            )}
          </div>
        ) : s.state === "free" ? (
          <Button type="button" size="sm" className="h-9 flex-1 gap-1.5" disabled={!canBook} onClick={onStart}><Play className="h-3.5 w-3.5" />Start session{walkIn ? <span className="font-normal opacity-80">· {walkIn.label.toLowerCase()}</span> : null}</Button>
        ) : live && (s.liveSlot || s.qrSessionId) ? (
          <Button type="button" size="sm" variant="soft-danger" className="h-9 flex-1 gap-1.5" disabled={!canBook} onClick={onEnd}><Power className="h-3.5 w-3.5" />{s.qrSessionId && s.amountDue > 0 ? "End & collect" : "End session"}</Button>
        ) : live ? (
          <a href="/dashboard" className="inline-flex h-9 flex-1 items-center justify-center rounded-md border border-border text-xs text-muted-foreground hover:text-foreground">Open in Live sessions</a>
        ) : (
          <p className="flex-1 text-xs text-muted-foreground">Under maintenance. Use Edit below to change it.</p>
        )}
        {live && <Button type="button" size="sm" variant="ghost" className="h-9 gap-1.5" onClick={onDetails}><Eye className="h-3.5 w-3.5" />Details</Button>}
      </div>
      {manage}
    </div>
  )
}

/** Linked kiosk / TV, machine name, hardware and the List view's Edit · Release · More actions. */
function ConsoleManageSection({ console: c, code, actions, tv, tvAvailable, onTvChanged, onEdit, onBeforeAction }: {
  console: ConsoleItem
  code: string
  actions: ConsoleActions
  tv?: ConsoleTvStation
  tvAvailable: boolean
  onTvChanged: () => void
  onEdit?: (console: ConsoleItem) => void
  onBeforeAction: () => void
}) {
  return (
    <div className="space-y-2.5 border-t border-border bg-muted/20 px-4 py-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="t-label">Device</p>
          <p className="mt-0.5 truncate font-medium text-foreground" title={c.name}>{c.name}</p>
        </div>
        {c.type === "pc"
          ? (c.kioskLinked ? <KioskLinkedBadge kioskId={c.kioskId} /> : <span className="shrink-0 rounded-full border border-border px-2 py-0.5 t-caption text-muted-foreground">Not linked</span>)
          : <ConsoleLockBadge station={tv} />}
      </div>
      {c.type === "pc" && c.kioskLinked && c.kioskId && (
        <p className="truncate text-muted-foreground" title={String(c.kioskId)}>Kiosk ID: <span className="text-foreground">{c.kioskId}</span></p>
      )}
      {/* Gamer, time and amount (or "Under maintenance") already show above in this popover. */}
      <details className="group rounded-md border border-border bg-card/60">
        <summary className="flex cursor-pointer list-none items-center justify-between px-2.5 py-2 font-medium text-foreground [&::-webkit-details-marker]:hidden">
          Hardware details<span aria-hidden className="text-muted-foreground transition-transform group-open:rotate-90">›</span>
        </summary>
        <ConsoleSpecs console={c} className="border-t border-border px-2.5 py-2.5" />
      </details>
      <ConsoleActionRow console={c} label={code} actions={actions} onEdit={onEdit}
        tvAvailable={tvAvailable} onTvChanged={onTvChanged} onBeforeAction={onBeforeAction}
        className="flex items-center gap-2 [&>button:not(:last-child)]:flex-1" />
    </div>
  )
}
