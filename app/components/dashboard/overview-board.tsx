"use client"
import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import {
  AlarmClock, AlertTriangle, CalendarClock, ChevronRight, X, Eye, EyeOff, IndianRupee, LayoutGrid, List, MonitorPlay, Plus, Wallet,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { useDashboardData } from "@/app/context/DashboardDataContext"
import { useTimeFormat } from "@/app/hooks/useTimeFormat"
import { buildStations, istClockOf, phoneTail, remainingLabel } from "@/lib/station-map"
import { bookingWindowOf, dedupeBookings, needsAttention, overviewKpis, paymentLabel, type WindowBooking } from "@/lib/schedule-map"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { Station } from "@/lib/station-map"
import { BookingSummary, PayChip, UpcomingActionGrid, useBookingActionHost } from "./booking-card"
import { durationLabel, formatRupees } from "@/lib/desk-bill"
import { StationMapView, focusStation, requestStationBooking } from "../station-map/station-map-view"
import { CurrentSlots } from "../current-slot"
import PayAtCafeRequests from "../pay-at-cafe-requests"

type View = "map" | "list"
const viewKey = (vendorId: number | null) => `hash.dashboard.overviewView.${vendorId || 0}`

function readView(vendorId: number | null): View {
  try { return localStorage.getItem(viewKey(vendorId)) === "list" ? "list" : "map" } catch { return "map" }
}

/**
 * Dashboard Overview: KPIs, the cafe's live floor map (or the Live Sessions
 * table), and a rail with what needs the desk's attention.
 */
export function OverviewBoard({ vendorId, landing, stats, isOwner, isConnected, refreshSlots, setRefreshSlots, onOpenSchedule }: {
  vendorId: number | null
  landing: any
  stats: { netEarnings: number; netPendingAmount: number; todayBookings: number }
  isOwner: boolean
  isConnected: boolean
  refreshSlots: boolean
  setRefreshSlots: React.Dispatch<React.SetStateAction<boolean>>
  onOpenSchedule: () => void
}) {
  const { consoles } = useDashboardData()
  const { time: showClock } = useTimeFormat()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 15_000); return () => window.clearInterval(t) }, [])
  const [view, setView] = useState<View>("map")
  useEffect(() => setView(readView(vendorId)), [vendorId])
  const pickView = (next: View) => { setView(next); try { localStorage.setItem(viewKey(vendorId), next) } catch { /* ignore */ } }
  // Revenue stays hidden until the owner reveals it; the choice is remembered on this device.
  const [showMoney, setShowMoney] = useState(false)
  useEffect(() => { try { setShowMoney(localStorage.getItem("hash.dashboard.showRevenue") === "1") } catch { /* ignore */ } }, [])
  const toggleMoney = () => setShowMoney(v => { try { localStorage.setItem("hash.dashboard.showRevenue", v ? "0" : "1") } catch { /* ignore */ } return !v })
  const showPayAtCafe = () => {
    const card = document.getElementById("overview-pay-at-cafe")
    if (!card) return
    card.scrollIntoView({ behavior: "smooth", block: "center" })
    card.classList.add("ring-2", "ring-amber-400/70")
    window.setTimeout(() => card.classList.remove("ring-2", "ring-amber-400/70"), 1600)
  }
  const [payAtCafe, setPayAtCafe] = useState<number | null>(null)

  const stations = useMemo(() => buildStations(consoles, landing, now), [consoles, landing, now])
  const upcoming = useMemo<WindowBooking[]>(() => {
    const rows: any[] = Array.isArray(landing?.upcomingBookings) ? landing.upcomingBookings : []
    return dedupeBookings(rows.map(bookingWindowOf).filter((b): b is WindowBooking => !!b && b.end > now)).sort((a, b) => a.start - b.start)
  }, [landing, now])
  const kpis = useMemo(() => overviewKpis(stations, upcoming, now), [stations, upcoming, now])
  const attention = useMemo(() => needsAttention(stations), [stations])
  const soon = upcoming.filter(b => b.start <= now + 3 * 3600_000).slice(0, 8)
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
  const newSession = () => {
    const free = stations.find(s => s.state === "free") || stations[0]
    if (!free) { toast.info("Add a station in Gaming Stations first."); return }
    if (!requestStationBooking({ type: free.type, gameId: free.gameId ?? undefined })) toast.info("Booking form is still loading. Try again in a moment.")
  }
  const occupancy = kpis.total ? kpis.occupied / kpis.total : 0

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto xl:overflow-hidden">
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 xl:grid-cols-12">
        {/* Floor / Live sessions */}
        <section className="gaming-panel flex min-h-[560px] min-w-0 flex-col overflow-hidden rounded-xl border border-border p-4 xl:col-span-8 xl:min-h-0 2xl:col-span-9" aria-label="Floor">
          <header className="mb-3 flex flex-wrap items-center gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-foreground">{view === "map" ? "Floor" : "Live sessions"}</h2>
              <p className="text-xs text-muted-foreground">{view === "map" ? "Tap a station to start, extend or end a session" : "Release, add meals and settle from the table"}</p>
            </div>
            {/* One slim strip instead of KPI cards: the map chips, Needs attention and Coming up cover the rest. */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-l border-border pl-4 text-sm" aria-label="Today at a glance">
              <span className="inline-flex items-center gap-2" title={`${kpis.occupied} of ${kpis.total} stations in use`}>
                <span className="tabular-nums font-semibold text-foreground">{kpis.occupied}/{kpis.total}</span>
                <span className="text-muted-foreground">in use</span>
                <span aria-hidden className="block h-1.5 w-16 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-primary" style={{ width: `${Math.round(occupancy * 100)}%` }} /></span>
              </span>
              {isOwner && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="text-muted-foreground">Today</span>
                  <span className="tabular-nums font-semibold text-foreground">{showMoney ? formatRupees(stats.netEarnings) : "₹•••••"}</span>
                  <button type="button" aria-label={showMoney ? "Hide today's revenue" : "Show today's revenue"} onClick={toggleMoney} className="text-muted-foreground hover:text-foreground">{showMoney ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}</button>
                </span>
              )}
              {!!payAtCafe && payAtCafe > 0 && (
                <button type="button" onClick={showPayAtCafe} className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/25">
                  <Wallet className="h-3.5 w-3.5" />{payAtCafe} Pay at Cafe
                </button>
              )}
            </div>
            <div className="ml-auto flex items-center gap-2">
              <div className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-1" role="radiogroup" aria-label="Floor view">
                {([["map", LayoutGrid, "Map"], ["list", List, "List"]] as const).map(([key, Icon, label]) => (
                  <button key={key} type="button" role="radio" aria-checked={view === key} onClick={() => pickView(key)}
                    className={cn("inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors",
                      view === key ? "bg-primary/15 text-primary ring-1 ring-inset ring-primary/40" : "text-muted-foreground hover:text-foreground")}>
                    <Icon className="h-3.5 w-3.5" />{label}
                  </button>
                ))}
              </div>
              <Button type="button" size="sm" className="ui-action-primary h-9 gap-1.5 px-4" onClick={newSession}><Plus className="h-4 w-4" />New session</Button>
            </div>
          </header>
          <div className="min-h-0 flex-1">
            {view === "map" ? <StationMapView embedded placing={placing} onCancelPlace={() => setPlacing(null)}
              onPlace={station => { if (placing) setConfirmPlace({ booking: placing.booking, station }); setPlacing(null) }} /> : (
              <div className="relative h-full overflow-hidden">
                <CurrentSlots currentSlots={landing?.currentSlots} historyBookings={landing?.historyBookings || []} refreshSlots={refreshSlots} setRefreshSlots={setRefreshSlots} />
              </div>
            )}
          </div>
        </section>

        {/* Rail */}
        <aside className="flex min-h-0 min-w-0 flex-col gap-3 xl:col-span-4 xl:overflow-y-auto 2xl:col-span-3" aria-label="Needs attention and upcoming">
          <RailCard title="Needs attention" count={attention.length} icon={AlertTriangle}>
            {attention.length === 0 ? <Empty text="All sessions on track" /> : attention.slice(0, 6).map(item => (
              <RailRow key={`${item.kind}-${item.stationId}`} onClick={() => openStation(item.stationId)}
                lead={<span className={cn("rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums",
                  item.kind === "overtime" ? "bg-red-500/15 text-red-300" : item.kind === "ending" ? "bg-amber-500/15 text-amber-300" : "bg-muted text-muted-foreground")}>{item.code}</span>}
                title={item.player}
                meta={item.kind === "unpaid" ? `${formatRupees(item.amountDue)} due · ${remainingLabel(item.remainingMs)}` : `${remainingLabel(item.remainingMs)}${item.amountDue > 0 ? ` · ${formatRupees(item.amountDue)} due` : ""}`}
                tone={item.kind === "overtime" ? "text-red-300" : item.kind === "ending" ? "text-amber-300" : "text-muted-foreground"} />
            ))}
          </RailCard>

          <div id="overview-pay-at-cafe" className="shrink-0 rounded-xl transition-shadow"><PayAtCafeRequests vendorId={vendorId} onCount={setPayAtCafe} /></div>

          <RailCard title="Coming up" count={soon.length} icon={CalendarClock} action={<button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={onOpenSchedule}>Schedule</button>}>
            {soon.length === 0 ? <Empty text="Nothing in the next 3 hours" /> : soon.map(b => {
              const key = `${b.bookingId}-${b.start}`
              const code = stationCode(b.stationId)
              const pay = b.raw ? paymentLabel(b.raw) : null
              return (
                <Popover key={key} open={openBooking === key} onOpenChange={open => setOpenBooking(open ? key : null)}>
                  <PopoverTrigger asChild>
                    <button type="button" draggable
                      title="Click for actions, or drag onto a free station to start"
                      onDragStart={e => { e.dataTransfer.effectAllowed = "copy"; e.dataTransfer.setData("text/plain", String(b.bookingId || "")); setOpenBooking(null); startPlacing(b) }}
                      onDragEnd={() => window.setTimeout(() => setPlacing(null), 50)}
                      className={cn("group flex w-full cursor-grab items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-muted/60 active:cursor-grabbing", (openBooking === key || placing?.booking === b) && "bg-muted/60")}>
                      <span className="w-[4.25rem] shrink-0 text-xs font-semibold tabular-nums text-foreground">{showClock(istClockOf(b.start))}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-foreground">{b.name}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums text-muted-foreground">
                          {code ? <span className="rounded bg-muted px-1.5 py-px font-semibold text-foreground">{code}</span> : <span className="rounded bg-amber-500/15 px-1.5 py-px text-amber-300">No station yet</span>}
                          {pay && <PayChip label={pay} />}
                          <span>{durationLabel(Math.round((b.end - b.start) / 60000))}</span>
                        </span>
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent side="left" align="start" sideOffset={8} collisionPadding={12} className="w-[320px] bg-popover p-0">
                    <div className="space-y-3 p-4 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Upcoming booking{b.bookingId ? ` · #${b.bookingId}` : ""}</p>
                        <button type="button" aria-label="Close" className="text-muted-foreground hover:text-foreground" onClick={() => setOpenBooking(null)}><X className="h-4 w-4" /></button>
                      </div>
                      <BookingSummary booking={b} code={code} />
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
          </RailCard>
        </aside>
      </div>
      {actions.host}
      <Dialog open={!!confirmPlace} onOpenChange={next => { if (!next && !starting) setConfirmPlace(null) }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Start {confirmPlace?.booking.name} on {confirmPlace?.station.code} now?</DialogTitle>
            <DialogDescription>
              {confirmPlace ? `Booking ${confirmPlace.booking.bookingId ? `#${confirmPlace.booking.bookingId} · ` : ""}${showClock(istClockOf(confirmPlace.booking.start))} – ${showClock(istClockOf(confirmPlace.booking.end))} · ${confirmPlace.station.fullName}` : ""}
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
            }}>{starting ? "Starting…" : `Start on ${confirmPlace?.station.code || ""}`}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

const refreshDashboard = () => { if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("refresh-dashboard")) }

function RailCard({ title, count, icon: Icon, action, children }: {
  title: string; count: number; icon: React.ComponentType<{ className?: string }>; action?: React.ReactNode; children: React.ReactNode
}) {
  return (
    <section className="gaming-panel shrink-0 rounded-xl border border-border p-3" aria-label={title}>
      <header className="mb-2 flex items-center gap-2 px-1">
        <Icon className="h-4 w-4 text-muted-foreground" />
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        {count > 0 && <span className="rounded-full bg-muted px-2 text-[11px] font-semibold tabular-nums text-foreground">{count}</span>}
        <span className="ml-auto">{action}</span>
      </header>
      <div className="space-y-1">{children}</div>
    </section>
  )
}

function RailRow({ lead, title, meta, tone, onClick }: { lead: React.ReactNode; title: string; meta: string; tone: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="group flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-muted/60">
      {lead}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-foreground">{title}</span>
        <span className={cn("block truncate text-xs tabular-nums", tone)}>{meta}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
    </button>
  )
}

function Empty({ text }: { text: string }) {
  return <p className="px-2 py-3 text-xs text-muted-foreground">{text}</p>
}
