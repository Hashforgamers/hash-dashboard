"use client"
import { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { toast } from "sonner"
import {
  AlarmClock, AlertTriangle, CalendarClock, ChevronRight, X, Eye, EyeOff, IndianRupee, LayoutGrid, List, MonitorPlay, Plus, Wallet,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { useDashboardData } from "@/app/context/DashboardDataContext"
import { useTimeFormat } from "@/app/hooks/useTimeFormat"
import { availabilitySummary, buildStations, istClockOf, phoneTail, remainingLabel } from "@/lib/station-map"
import { bookingWindowOf, dedupeBookings, istDayOf, needsAttention, overviewKpis, paymentLabel, type WindowBooking } from "@/lib/schedule-map"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { Station } from "@/lib/station-map"
import { BookingSummary, PayChip, UpcomingActionGrid, useBookingActionHost } from "./booking-card"
import { durationLabel, formatRupees } from "@/lib/desk-bill"
import { StationMapView, focusStation, requestStationBooking } from "../station-map/station-map-view"
import { FrontDeskScreens } from "./front-desk-screens"
import { useAccess } from "@/app/context/AccessContext"
import { calculateExtraAmount, calculateExtraTime, CurrentSlots, formatTime, releaseSlot, unpaidSessions } from "../current-slot"
import ExtraBookingOverlay from "../extraBookingOverlay"
import PayAtCafeRequests from "../pay-at-cafe-requests"
import { FRESH_ROW, RailCard, RailEmpty, useFreshKeys } from "./rail-card"
import { heldConsoleIds, needsMove } from "@/lib/station-move"
import { requestTimeRange } from "@/lib/pay-at-cafe"
import { dayLabel } from "@/lib/find-booking"
import { groupVisits, visitMembers } from "@/lib/booking-visits"

type View = "map" | "list" | "screens"
const viewKey = (vendorId: number | null) => `hash.dashboard.overviewView.${vendorId || 0}`

const VIEW_TEXT: Record<View, { title: string; hint: string }> = {
  map: { title: "Floor", hint: "Tap a station to start, extend or end a session" },
  list: { title: "Live sessions", hint: "Release, add meals and settle from the table" },
  screens: { title: "PC screens", hint: "Tap a PC to see it bigger, message the gamer or manage the session" },
}

function readView(vendorId: number | null): View {
  try { const saved = localStorage.getItem(viewKey(vendorId)); return saved === "list" || saved === "screens" ? saved : "map" } catch { return "map" }
}

/**
 * Dashboard Overview: KPIs, the cafe's live floor map (or the Live Sessions
 * table), and a rail with what needs the desk's attention.
 */
export function OverviewBoard({ vendorId, landing, stats, isOwner, isConnected, refreshSlots, setRefreshSlots, onOpenSchedule, showStation, onStationShown }: {
  vendorId: number | null
  landing: any
  stats: { netEarnings: number; netPendingAmount: number; todayBookings: number }
  isOwner: boolean
  isConnected: boolean
  refreshSlots: boolean
  setRefreshSlots: React.Dispatch<React.SetStateAction<boolean>>
  onOpenSchedule: () => void
  /** A station picked in Find booking: open it on the map. */
  showStation?: number | null
  onStationShown?: () => void
}) {
  const { consoles } = useDashboardData()
  const { time: showClock } = useTimeFormat()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 15_000); return () => window.clearInterval(t) }, [])
  const [savedView, setView] = useState<View>("map")
  useEffect(() => setView(readView(vendorId)), [vendorId])
  const pickView = (next: View) => { setView(next); try { localStorage.setItem(viewKey(vendorId), next) } catch { /* ignore */ } }
  const showPayAtCafe = () => {
    const card = document.getElementById("overview-pay-at-cafe")
    if (!card) return
    card.scrollIntoView({ behavior: "smooth", block: "center" })
    card.classList.add("ring-2", "ring-amber-400/70")
    window.setTimeout(() => card.classList.remove("ring-2", "ring-amber-400/70"), 1600)
  }
  const [payAtCafe, setPayAtCafe] = useState<number | null>(null)

  const stations = useMemo(() => buildStations(consoles, landing, now), [consoles, landing, now])
  // Live screens of the PCs, for people who may use PC Kiosk (same rule as the server).
  const { can } = useAccess()
  const hasScreens = can("pc.kiosk") && stations.some(s => s.type === "pc")
  const view: View = savedView === "screens" && !hasScreens ? "map" : savedView
  const upcoming = useMemo<WindowBooking[]>(() => {
    const rows: any[] = Array.isArray(landing?.upcomingBookings) ? landing.upcomingBookings : []
    // A gamer's next slot that starts when their running session ends is part of
    // that session (the booking service joins it): it needs no check-in row.
    const running = new Set(stations.flatMap(s => [...s.bookingIds, ...s.followOnIds]))
    const open = dedupeBookings(rows.map(bookingWindowOf).filter((b): b is WindowBooking => !!b && b.end > now && !(b.bookingId && running.has(b.bookingId))))
    // Back-to-back bookings of one gamer are one visit: one row, one check-in.
    return groupVisits(open, paymentLabel)
  }, [landing, now, stations])
  const attention = useMemo(() => needsAttention(stations), [stations])
  // Ended but never paid: the station is free again, so the floor has nothing to show for it.
  const unpaid = useMemo(() => unpaidSessions(landing?.currentSlots).map(row => ({ row, window: bookingWindowOf(row) }))
    .sort((a, b) => (b.window?.end ?? 0) - (a.window?.end ?? 0)), [landing])
  const [bill, setBill] = useState<any | null>(null)
  const soon = upcoming.filter(b => b.start <= now + 3 * 3600_000).slice(0, 12)
  const freshAttention = useFreshKeys([...attention.map(item => `${item.kind}-${item.stationId}`), ...unpaid.map(({ row }) => `due-${row.bookId}`)])
  const freshSoon = useFreshKeys(soon.map(b => `${b.bookingId}-${b.start}`))
  const [openBooking, setOpenBooking] = useState<string | null>(null)
  // Drag a Coming up booking onto a free tile (or pick it, then tap a tile) to start it there.
  const [placing, setPlacing] = useState<{ booking: WindowBooking; name: string } | null>(null)
  const [confirmPlace, setConfirmPlace] = useState<{ booking: WindowBooking; station: Station } | null>(null)
  const [starting, setStarting] = useState(false)
  const startPlacing = (b: WindowBooking) => { if (view !== "map") pickView("map"); setPlacing({ booking: b, name: b.name }) }
  const actions = useBookingActionHost(vendorId, () => { setOpenBooking(null); refreshDashboard() })
  const stationCode = (id: number | null) => stations.find(s => s.id === id)?.code

  const openStation = (id: number | null) => {
    if (!id) { onOpenSchedule(); return }
    if (view !== "map") pickView("map")
    window.setTimeout(() => focusStation(id), view === "map" ? 0 : 120)
  }
  useEffect(() => {
    if (!showStation) return
    pickView("map")
    // Not cleared on cleanup: onStationShown re-renders this right away.
    window.setTimeout(() => focusStation(showStation), 150)
    onStationShown?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showStation])
  // "+ New session" opens on the console type being shown (PC tab or Screens -> PC).
  const mapType = useRef<{ type: string; gameId: number | null } | null>(null)
  const newSession = () => {
    const shown = view === "screens" ? { type: "pc" } : mapType.current
    const pick = (shown && (stations.find(s => s.type === shown.type && s.state === "free") || stations.find(s => s.type === shown.type)))
      || stations.find(s => s.state === "free") || stations[0]
    if (!pick) { toast.info("Add a station in Gaming Stations first."); return }
    if (!requestStationBooking({ type: pick.type, gameId: pick.gameId ?? undefined })) toast.info("Booking form is still loading. Try again in a moment.")
  }

  const availability = useMemo(() => availabilitySummary(stations), [stations])

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto xl:overflow-hidden">
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 xl:grid-cols-12">
        {/* Floor / Live sessions */}
        <section className="gaming-panel flex min-h-[560px] min-w-0 flex-col overflow-hidden rounded-xl border border-border p-4 xl:col-span-8 xl:min-h-0 2xl:col-span-9" aria-label="Floor">
          {/* One line that never wraps: a Pay at Cafe pill appearing must not push the floor down. */}
          <header className="mb-3 flex items-center gap-3">
            <div className="min-w-0 flex-1 basis-0">
              <h2 className="t-section-title text-foreground">{VIEW_TEXT[view].title}</h2>
              <p className="truncate text-xs text-muted-foreground">{VIEW_TEXT[view].hint}</p>
            </div>
            {/* One slim strip instead of KPI cards: the map chips, Needs attention and Coming up cover the rest. */}
            <div className="flex shrink-0 items-center gap-x-3 border-border text-sm whitespace-nowrap sm:border-l sm:pl-3" aria-label="Today at a glance">
              <span className="hidden items-center gap-2 sm:inline-flex">
                <span className="tabular-nums font-semibold text-foreground">{availability.all.inUse}</span>
                <span className="text-muted-foreground">of {availability.all.total} in use</span>
                <span aria-hidden className="hidden h-1.5 w-16 overflow-hidden 2xl:block rounded-full bg-muted"><span className="block h-full rounded-full bg-primary" style={{ width: `${Math.round((availability.all.inUse / Math.max(1, availability.all.total)) * 100)}%` }} /></span>
              </span>

              {!!payAtCafe && payAtCafe > 0 && (
                <button type="button" onClick={showPayAtCafe} className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/25">
                  <Wallet className="h-3.5 w-3.5" />{payAtCafe} Pay at Cafe
                </button>
              )}
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <div className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-1" role="radiogroup" aria-label="Floor view">
                {([["map", LayoutGrid, "Map"], ["list", List, "List"], ["screens", MonitorPlay, "Screens"]] as const).filter(([key]) => key !== "screens" || hasScreens).map(([key, Icon, label]) => (
                  <button key={key} type="button" role="radio" aria-checked={view === key} aria-label={label} title={label} onClick={() => pickView(key)}
                    className={cn("inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors",
                      view === key ? "bg-primary/15 text-primary ring-1 ring-inset ring-primary/40" : "text-muted-foreground hover:text-foreground")}>
                    <Icon className="h-3.5 w-3.5" /><span className="hidden sm:inline">{label}</span>
                  </button>
                ))}
              </div>
              <Button type="button" size="sm" className="ui-action-primary h-9 gap-1.5 px-4" onClick={newSession}><Plus className="h-4 w-4" />New session</Button>
            </div>
          </header>
          <div className="min-h-0 flex-1">
            {view === "map" ? <StationMapView embedded placing={placing} onTypeChange={type => { mapType.current = type }} onCancelPlace={() => setPlacing(null)}
              onPlace={station => { if (placing) setConfirmPlace({ booking: placing.booking, station }); setPlacing(null) }} /> : view === "screens" && vendorId ? (
              <FrontDeskScreens vendorId={vendorId} stations={stations} onManage={openStation} />
            ) : (
              <div className="relative h-full overflow-hidden">
                <CurrentSlots currentSlots={landing?.currentSlots} historyBookings={landing?.historyBookings || []} refreshSlots={refreshSlots} setRefreshSlots={setRefreshSlots} />
              </div>
            )}
          </div>
        </section>

        {/* Rail */}
        <aside className="overview-rail min-w-0 xl:col-span-4 xl:overflow-y-auto 2xl:col-span-3" aria-label="Needs attention and upcoming">
          <div className="rail-slot rail-slot-attention"><RailCard title="Needs attention" count={attention.length + unpaid.length} icon={AlertTriangle}>
            {attention.length + unpaid.length === 0 && <RailEmpty text="All sessions on track" />}
            {attention.map(item => (
              <RailRow key={`${item.kind}-${item.stationId}`} fresh={freshAttention.has(`${item.kind}-${item.stationId}`)} onClick={() => openStation(item.stationId)}
                lead={<span className={cn("dash-chip",
                  item.kind === "overtime" ? "bg-red-500/15 text-red-300" : item.kind === "ending" ? "bg-amber-500/15 text-amber-300" : "bg-muted text-muted-foreground")}>{item.code}</span>}
                title={item.player}
                meta={item.kind === "unpaid" ? `${formatRupees(item.amountDue)} due · ${remainingLabel(item.remainingMs)}` : `${remainingLabel(item.remainingMs)}${item.amountDue > 0 ? ` · ${formatRupees(item.amountDue)} due` : ""}`}
                tone={item.kind === "overtime" ? "text-red-300" : item.kind === "ending" ? "text-amber-300" : "text-muted-foreground"} />
            ))}
            {unpaid.map(({ row, window }) => {
              const day = window && dayLabel(istDayOf(window.end), now)
              return <RailRow key={`due-${row.bookId}`} fresh={freshAttention.has(`due-${row.bookId}`)} onClick={() => setBill(row)}
                lead={<span className="dash-chip bg-amber-500/15 text-amber-300">{stationCode(Number(row.consoleId)) || "Unpaid"}</span>}
                title={row.username || "Guest"}
                meta={`Not paid yet${window ? ` · ended ${day === "Today" ? "" : `${day}, `}${showClock(istClockOf(window.end))}` : ""}`}
                tone="text-amber-300" />
            })}
          </RailCard></div>

          <div id="overview-pay-at-cafe" className="rail-slot rail-slot-pay rounded-xl transition-shadow"><PayAtCafeRequests vendorId={vendorId} onCount={setPayAtCafe}
            onDetails={(row, label) => {
              const booking = bookingWindowOf({ bookingId: row.bookingId, username: label.name, customer_phone: row.customer_phone || "",
                customer_email: row.customer_email || undefined, date: row.date, time: requestTimeRange(row),
                consoleId: row.assigned_console_ids?.[0] ?? null, game_id: row.game_id, status: "pending_acceptance", slot_price: row.total_amount })
              if (booking) actions.details({ booking, code: label.station, name: "" })
            }} /></div>

          <div className="rail-slot rail-slot-coming"><RailCard title="Coming up" count={soon.length} icon={CalendarClock} action={<button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={onOpenSchedule}>Schedule</button>}>
            {soon.length === 0 ? <RailEmpty text="Nothing in the next 3 hours" /> : soon.map(b => {
              const key = `${b.bookingId}-${b.start}`
              const code = stationCode(b.stationId)
              const pay = b.raw ? paymentLabel(b.raw) : null
              const members = visitMembers(b)
              return (
                <Popover key={key} open={openBooking === key} onOpenChange={open => setOpenBooking(open ? key : null)}>
                  <PopoverTrigger asChild>
                    <button type="button" draggable
                      title="Click for actions, or drag onto a free station to start"
                      onDragStart={e => { e.dataTransfer.effectAllowed = "copy"; e.dataTransfer.setData("text/plain", String(b.bookingId || "")); dragPill(e, b.name, code); setOpenBooking(null); startPlacing(b) }}
                      onDragEnd={() => window.setTimeout(() => setPlacing(null), 50)}
                      className={cn("group flex w-full cursor-grab items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-muted/60 active:cursor-grabbing", (openBooking === key || placing?.booking === b) && "bg-muted/60", freshSoon.has(key) && FRESH_ROW)}>
                      <span className="min-w-[4.25rem] shrink-0 whitespace-nowrap text-xs tabular-nums text-foreground">
                        <span className="block font-semibold">{showClock(istClockOf(b.start))}</span>
                        {members.length > 1 && <span className="block text-[11px] text-muted-foreground">– {showClock(istClockOf(b.end))}</span>}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-foreground">{b.name}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-1.5 t-caption tabular-nums text-muted-foreground">
                          {code ? <span className="rounded bg-muted px-1.5 py-px font-semibold text-foreground">{code}</span> : <span className="rounded bg-amber-500/15 px-1.5 py-px text-amber-300">No station yet</span>}
                          {pay && <PayChip label={pay} />}
                          <span>{durationLabel(Math.round((b.end - b.start) / 60000))}</span>
                          {members.length > 1 && <span className="rounded border border-border px-1.5 py-px" title={members.map(m => `#${m.bookingId}`).join(" + ")}>{members.length} bookings</span>}
                        </span>
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent side="left" align="start" sideOffset={8} collisionPadding={12} className="w-[320px] bg-popover p-0">
                    <div className="space-y-3 p-4 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <p className="t-label">{members.length > 1 ? `Upcoming visit · ${members.length} bookings` : `Upcoming booking${b.bookingId ? ` · #${b.bookingId}` : ""}`}</p>
                        <button type="button" aria-label="Close" className="text-muted-foreground hover:text-foreground" onClick={() => setOpenBooking(null)}><X className="h-4 w-4" /></button>
                      </div>
                      <BookingSummary booking={b} code={code} />
                      {members.length > 1 && (
                        <VisitBookings members={members} host={actions} now={now} close={() => setOpenBooking(null)} />
                      )}
                      <UpcomingActionGrid booking={b} code={code || ""} name={stations.find(s => s.id === b.stationId)?.fullName || ""} now={now} host={actions} before={() => setOpenBooking(null)} />
                      <button type="button" onClick={() => { setOpenBooking(null); startPlacing(b) }}
                        className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-emerald-500/50 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/10">
                        Place on the map (pick a free station)
                      </button>
                    </div>
                  </PopoverContent>
                </Popover>
              )
            })}
          </RailCard></div>
        </aside>
      </div>
      {actions.host}
      {bill && createPortal(
        <ExtraBookingOverlay showOverlay setShowOverlay={next => { if (!next) setBill(null) }} selectedSlot={bill} setSelectedSlot={setBill} vendorId={vendorId}
          setRefreshSlots={refreshDashboard} calculateExtraTime={calculateExtraTime} calculateExtraAmount={calculateExtraAmount} formatTime={formatTime} releaseSlot={releaseSlot} />,
        document.body,
      )}
      <Dialog open={!!confirmPlace} onOpenChange={next => { if (!next && !starting) setConfirmPlace(null) }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{confirmPlace && needsMove(confirmPlace.booking.raw, confirmPlace.station.id)
              ? <>Move {confirmPlace.booking.name} from {stationCode(heldConsoleIds(confirmPlace.booking.raw)[0]) || "its station"} to <span className="text-emerald-300">{confirmPlace.station.code}</span> and start?</>
              : <>Start {confirmPlace?.booking.name} on <span className="text-emerald-300">{confirmPlace?.station.code}</span> now?</>}</DialogTitle>
            <DialogDescription>
              {confirmPlace ? `${visitMembers(confirmPlace.booking).length > 1 ? `${visitMembers(confirmPlace.booking).length} bookings (${visitMembers(confirmPlace.booking).map(m => `#${m.bookingId}`).join(" + ")}), one session` : `Booking ${confirmPlace.booking.bookingId ? `#${confirmPlace.booking.bookingId}` : ""}`} · ${showClock(istClockOf(confirmPlace.booking.start))} – ${showClock(istClockOf(confirmPlace.booking.end))} · ${confirmPlace.station.fullName}` : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={starting} onClick={() => setConfirmPlace(null)}>Cancel</Button>
            <Button type="button" className="ui-action-primary gap-1.5" disabled={starting} onClick={async () => {
              if (!confirmPlace) return
              setStarting(true)
              const ok = await actions.startOn(confirmPlace.booking, confirmPlace.station.id)
              setStarting(false)
              if (ok) setConfirmPlace(null)
            }}>{starting ? "Starting…" : confirmPlace && needsMove(confirmPlace.booking.raw, confirmPlace.station.id) ? `Move & start on ${confirmPlace.station.code}` : `Start on ${confirmPlace?.station.code || ""}`}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** Compact drag ghost (player + station) offset from the cursor, so it never covers the tiles. */
function dragPill(e: React.DragEvent, name: string, code: string | null | undefined) {
  if (typeof document === "undefined" || !e.dataTransfer.setDragImage) return
  const pill = document.createElement("div")
  pill.textContent = `${name}${code ? ` · ${code}` : ""}`
  Object.assign(pill.style, {
    position: "fixed", top: "-100px", left: "-100px", padding: "4px 10px", borderRadius: "999px", font: "600 12px/18px var(--font-ui, system-ui)",
    color: "#ecfdf5", background: "rgba(16,185,129,0.9)", boxShadow: "0 4px 12px rgba(0,0,0,.35)", whiteSpace: "nowrap", pointerEvents: "none",
  })
  document.body.appendChild(pill)
  e.dataTransfer.setDragImage(pill, -14, -14)
  window.setTimeout(() => pill.remove(), 0)
}

/** The bookings of a back-to-back visit, each with its own time and payment, and a way to cancel just one. */
function VisitBookings({ members, host, now, close }: { members: WindowBooking[]; host: ReturnType<typeof useBookingActionHost>; now: number; close: () => void }) {
  const { time: showClock } = useTimeFormat()
  return (
    <ul className="divide-y divide-border rounded-lg border border-border text-xs" aria-label="Bookings in this visit">
      {members.map(m => {
        const label = m.raw ? paymentLabel(m.raw) : null
        const canCancel = !!m.bookingId && !/cancel|reject|no_show|completed/i.test(String(m.raw?.bookingRecordStatus || m.status || ""))
        return (
          <li key={m.bookingId ?? m.start} className="flex items-center gap-2 px-2.5 py-1.5">
            <span className="tabular-nums font-semibold text-foreground">#{m.bookingId}</span>
            <span className="whitespace-nowrap tabular-nums text-muted-foreground">{showClock(istClockOf(m.start))}–{showClock(istClockOf(m.end))}</span>
            <span className="ml-auto flex shrink-0 items-center gap-1.5 whitespace-nowrap">
              {label && <PayChip label={label} />}
              {canCancel && now < m.end && (
                <button type="button" className="rounded px-1 text-red-300 hover:bg-red-500/10" title={`Cancel only #${m.bookingId}`}
                  onClick={() => { close(); host.cancel(m, label === "Paid") }}>Cancel</button>
              )}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

const refreshDashboard = () => { if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("refresh-dashboard")) }

function RailRow({ lead, title, meta, tone, onClick, fresh }: { lead: React.ReactNode; title: string; meta: string; tone: string; onClick: () => void; fresh?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={cn("group flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-muted/60", fresh && FRESH_ROW)}>
      {lead}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-foreground">{title}</span>
        <span className={cn("block truncate text-xs tabular-nums", tone)}>{meta}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
    </button>
  )
}

