"use client"
import { useEffect, useMemo, useState } from "react"
import { Ban, CalendarDays, Clock, Copy, Eye, Info, LogIn, Phone, Play, Power, UserPlus, UserX, UtensilsCrossed, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Button } from "@/components/ui/button"
import { useDashboardData } from "@/app/context/DashboardDataContext"
import { useTimeFormat } from "@/app/hooks/useTimeFormat"
import { useSocket } from "@/app/context/SocketContext"
import { buildStations, isLiveState, istClockOf, phoneTail, type Station } from "@/lib/station-map"
import { applyLocalPositions, zoomKey } from "@/lib/station-map-storage"
import { istDate } from "@/lib/flex-booking"
import {
  bookingWindowOf, extensionStart, gapStartAt, liveActions, hourlyDensity, paymentLabel, istAt, istDayOf, istMinutesOf, slotCapacityFor, stationDayBlocks, windowAvailability,
  type StationWindow, type WindowBooking, type WindowState,
} from "@/lib/schedule-map"
import { CUSTOM_STEP_MINUTES, DURATION_CHIPS, chipDurationLabel, durationLabel, formatRupees } from "@/lib/desk-bill"
import ExtraBookingOverlay from "../extraBookingOverlay"
import { KioskSessionEndDialog, type KioskEndTarget } from "../kiosk-session-end"
import MealDetailsModal from "../mealsDetailmodal"
import { calculateExtraAmount, calculateExtraTime, formatTime, normalizeLiveSlot, releaseSlot } from "../current-slot"
import { ActionButton } from "./booking-actions"
import { BookingSummary, UpcomingActionGrid, useBookingActionHost } from "./booking-card"
import { AddPlayersDialog } from "./session-players"
import { playersOfRow } from "@/lib/session-players"
import { groupVisits, visitBookingIds } from "@/lib/booking-visits"
import { useFlexQuote, useFlexSettings } from "../booking/flex-start-picker"
import { FloorCanvas, SELECTED_TILE, SelectedBadge, useStationLayout } from "../station-map/station-picker"
import { StateDot, StationTile } from "../station-map/station-tile"
import type { ConsoleType } from "../types"
import type { BookConsoleEventDetail } from "@/app/lib/cafe-shortcuts"

const DAY = 24 * 60
const STATE_LABEL: Record<WindowState, string> = { free: "Free", booked: "Booked", busy: "In session", offline: "Offline", past: "Past" }
const TILE_STATE = { free: "free", booked: "booked", busy: "busy", offline: "offline", past: "offline" } as const
const ceilTo = (minutes: number, step: number) => Math.ceil(minutes / step) * step
const clockOf = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`
const dayLabel = (day: string, today: string) => {
  const date = new Date(`${day}T12:00:00+05:30`)
  const diff = Math.round((date.getTime() - new Date(`${today}T12:00:00+05:30`).getTime()) / 86400000)
  if (diff === 0) return "Today"
  if (diff === 1) return "Tomorrow"
  return date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", timeZone: "Asia/Kolkata" })
}
/** Overview → Schedule: open the map on one booking (its day, start and station). */
export const SCHEDULE_FOCUS_KEY = "hash.schedule.focus"
export function queueScheduleFocus(booking: { start: number; stationId: number | null }) {
  try { sessionStorage.setItem(SCHEDULE_FOCUS_KEY, JSON.stringify({ day: istDayOf(booking.start), startMin: istMinutesOf(booking.start), stationId: booking.stationId })) } catch { /* ignore */ }
}
const addDays = (day: string, n: number) => new Date(new Date(`${day}T12:00:00+05:30`).getTime() + n * 86400000).toISOString().slice(0, 10)

/**
 * Schedule tab: book on the cafe's own floor map. Pick a day, a start on the
 * timeline and a duration; each station of the chosen console type shows
 * whether it is free for exactly that window. A free tile opens New session
 * prefilled with station, day, start and duration.
 */
export function ScheduleMap({ availableConsoles, selectedConsole, onConsoleChange, allSlots, onBook }: {
  availableConsoles: ConsoleType[]
  selectedConsole: string
  onConsoleChange: (type: string) => void
  allSlots: Record<string, any[]>
  onBook: (detail: BookConsoleEventDetail) => void
}) {
  const { vendorId, consoles, landingData, refreshConsoles, refreshLanding } = useDashboardData()
  const { socket, isConnected } = useSocket()
  const { time: showClock } = useTimeFormat()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 30_000); return () => window.clearInterval(t) }, [])
  useEffect(() => { if (vendorId) { void refreshConsoles(); void refreshLanding() } }, [vendorId, refreshConsoles, refreshLanding])
  useEffect(() => {
    if (!socket || !isConnected) return
    const refresh = () => { void refreshLanding(true); void refreshConsoles(true) }
    const events = ["booking", "upcoming_booking", "console_availability", "current_slot"]
    events.forEach(e => socket.on(e, refresh))
    return () => events.forEach(e => socket.off(e, refresh))
  }, [socket, isConnected, refreshLanding, refreshConsoles])

  const today = istDayOf(now)
  const flex = useFlexSettings(vendorId)
  const loadedDays = Object.keys(allSlots || {}).filter(d => d >= today).sort()
  // Custom-start cafes can book any day (the quote checks it); slot cafes only the days the inventory loaded.
  const days = flex.flex_enabled ? Array.from({ length: 7 }, (_, i) => addDays(today, i)) : (loadedDays.length ? loadedDays : [today])
  const [day, setDay] = useState(today)
  const [startMin, setStartMin] = useState(() => ceilTo(istMinutesOf(Date.now()), CUSTOM_STEP_MINUTES))
  const [duration, setDuration] = useState(60)
  const [selected, setSelected] = useState<number | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)
  const nowMin = istMinutesOf(now)
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(SCHEDULE_FOCUS_KEY)
      if (!raw) return
      sessionStorage.removeItem(SCHEDULE_FOCUS_KEY)
      const focus = JSON.parse(raw)
      if (typeof focus?.day === "string") setDay(focus.day)
      if (Number.isFinite(focus?.startMin)) setStartMin(Math.max(0, Math.floor(focus.startMin / 5) * 5))
      if (Number(focus?.stationId) > 0) { setSelected(Number(focus.stationId)); window.setTimeout(() => setOpenId(Number(focus.stationId)), 600) }
    } catch { /* ignore */ }
  }, [])
  // Never offer a start in the past.
  useEffect(() => {
    if (!days.includes(day)) setDay(days[0])
    if (day === today && startMin < nowMin - 5) setStartMin(ceilTo(nowMin, CUSTOM_STEP_MINUTES))
  }, [day, today, nowMin, startMin, days])

  const consoleItem = availableConsoles.find(c => c.type === selectedConsole) || availableConsoles[0]
  const gameId = Number(consoleItem?.id) || null
  const layout = useStationLayout(vendorId, true)
  const floor = useMemo(() => applyLocalPositions(buildStations(consoles, landingData, now), layout.local), [consoles, landingData, now, layout.local])
  const stations = useMemo(() => floor.filter(s => (gameId && s.gameId === gameId) || (!!consoleItem?.type && s.type === consoleItem.type)), [floor, gameId, consoleItem])
  const bookings = useMemo<WindowBooking[]>(() => {
    const rows: any[] = [...(Array.isArray(landingData?.upcomingBookings) ? landingData.upcomingBookings : []), ...(Array.isArray(landingData?.currentSlots) ? landingData.currentSlots.filter((r: any) => !r?.awaitingPayment) : [])]
    const seen = new Set<string>()
    return rows.map(bookingWindowOf).filter((b): b is WindowBooking => {
      if (!b) return false
      const key = `${b.bookingId}:${b.stationId}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }, [landingData])

  const window_ = useMemo(() => ({ start: istAt(day, startMin), end: istAt(day, startMin + duration) }), [day, startMin, duration])
  const derived = useMemo(() => windowAvailability(stations, bookings, window_, now, gameId), [stations, bookings, window_, now, gameId])
  // Custom-start cafes: the booking service's quote is the authority on which stations are free.
  const quote = useFlexQuote({
    enabled: flex.flex_enabled && !!gameId && window_.end > now, vendor: vendorId, gameId: gameId || 0, date: day,
    clock: clockOf(startMin), minutes: duration, players: 1, squad: false,
  })
  const quoteStations = quote.quote?.stations || quote.problem?.stations || null
  const availability = useMemo(() => {
    if (!quoteStations) return derived.stations
    const byId = new Map(quoteStations.map(q => [q.console_id, q]))
    const next = new Map<number, StationWindow>()
    derived.stations.forEach((w, id) => {
      const q = byId.get(id)
      if (q && !q.available && w.state === "free") next.set(id, { ...w, state: "booked", freeFrom: q.next_busy_at ? Date.parse(q.next_busy_at) : null })
      else if (q && q.available && w.state === "booked") next.set(id, { ...w, state: "free", booking: null })
      else next.set(id, w)
    })
    return next
  }, [derived.stations, quoteStations])
  let freeTiles = 0
  availability.forEach(w => { if (w.state === "free") freeTiles += 1 })
  const capacity = slotCapacityFor(allSlots?.[day] || [], gameId || 0, day, window_)
  const unassigned = quoteStations ? [] : derived.unassigned
  const freeCount = quoteStations ? freeTiles : Math.max(0, Math.min(freeTiles - unassigned.length, capacity ?? Infinity))

  // Timeline span: the day's slot inventory for this console, else the whole day.
  const daySlots = (allSlots?.[day] || []).filter((s: any) => Number(s?.console_id) === gameId)
  const firstHour = daySlots.length ? Math.min(...daySlots.map((s: any) => Number(String(s.start_time).slice(0, 2)))) : 0
  const lastHour = daySlots.length ? Math.max(...daySlots.map((s: any) => Math.ceil((Number(String(s.end_time).slice(0, 2)) * 60 + Number(String(s.end_time).slice(3, 5))) / 60) || 24)) : 24
  const hours = Array.from({ length: Math.max(1, lastHour - firstHour) }, (_, i) => firstHour + i)
  const density = hourlyDensity(daySlots, gameId || 0, stations.length)

  const station = selected ? stations.find(s => s.id === selected) || null : null
  const blocks = useMemo(() => {
    if (!station) return []
    const list = stationDayBlocks(bookings, station.id, day)
    if (isLiveState(station.state) && station.end && istDayOf(station.end) >= day && day === today && !list.some(b => b.booking.bookingId === station.bookingId)) {
      list.push({ start: Math.max(station.start ?? now, istAt(day, 0)), end: Math.min(station.end, istAt(day, DAY)), booking: { bookingId: station.bookingId, name: station.player || "Guest", phone: station.phone, start: station.start ?? now, end: station.end, stationId: station.id, gameId: station.gameId, status: "current" } })
    }
    return list.sort((a, b) => a.start - b.start)
  }, [station, bookings, day, today, now])

  // ---- Booking actions (same flows as the Upcoming list / Gaming Stations map) ----
  const [endSlot, setEndSlot] = useState<any | null>(null)
  const [endKiosk, setEndKiosk] = useState<KioskEndTarget | null>(null)
  const [meals, setMeals] = useState<{ bookingId: string; name: string; station?: string } | null>(null)
  const [addingPlayers, setAddingPlayers] = useState<{ bookingId: number; code: string } | null>(null)
  const afterAction = () => { setOpenId(null); void refreshLanding(true); void refreshConsoles(true) }
  const actions = useBookingActionHost(vendorId, afterAction)
  const clockMs = (ms: number) => showClock(istClockOf(ms))
  const extend = (st: Station, minutes: number) => {
    if (st.end === null || !consoleItem) return
    setOpenId(null)
    const next = extensionStart(st, now)
    onBook({
      type: st.type, gameId: st.gameId ?? undefined, stationId: st.id, mode: "extend",
      date: istDate(new Date(next.start)), startClock: istClockOf(next.start), durationMin: minutes + next.overtimeMinutes,
      customer: st.player ? { name: st.player, phone: st.phone } : undefined,
      extendsBookingId: next.extendsBookingId ?? undefined,
      players: playersOfRow(st.liveSlot).length,
    })
  }

  function TilePopover({ station: st, window: w, onClose }: { station: Station; window: StationWindow; onClose: () => void }) {
    const live = w.state === "busy"
    const b = w.booking
    const rules = live ? liveActions(st, true) : null
    return (
      <div className="text-sm">
        <div className="flex items-start justify-between gap-2 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 t-section-title text-foreground">{st.code}
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2 py-0.5 t-caption font-medium text-muted-foreground"><StateDot state={TILE_STATE[w.state]} className="h-1.5 w-1.5" />{live ? "In session" : "Upcoming"}</span>
            </p>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">{st.typeName}{st.fullName !== st.code ? ` · ${st.fullName}` : ""}</p>
          </div>
          <button type="button" aria-label="Close" className="text-muted-foreground hover:text-foreground" onClick={onClose}><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-3 px-4 py-3">
          {b ? <>
            <BookingSummary booking={b} code={st.code} />
            {live && st.amountDue > 0 && <p className="text-xs text-amber-300">{formatRupees(st.amountDue)} due on this session</p>}
          </> : <p className="text-xs text-muted-foreground">Taken for part of this time{w.freeFrom ? ` (free from ${clockMs(w.freeFrom)})` : ""}.</p>}

          {live && rules ? <>
            <div>
              <p className="mb-1.5 t-label">Extend</p>
              <div className="grid grid-cols-3 gap-2">
                {[15, 30, 60].map(m => <ActionButton key={m} rule={rules.extend} onClick={() => extend(st, m)}>+{m === 60 ? "1h" : `${m}m`}</ActionButton>)}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <ActionButton rule={rules.meals} onClick={() => { onClose(); setMeals({ bookingId: String(st.bookingId), name: st.player || "Guest", station: st.code }) }}><UtensilsCrossed className="h-3.5 w-3.5" />Add meal / snacks</ActionButton>
              <ActionButton rule={rules.end} tone="danger" onClick={() => { onClose(); if (st.liveSlot) setEndSlot(normalizeLiveSlot(st.liveSlot)); else if (st.qrSessionId) setEndKiosk({ sessionId: st.qrSessionId, code: st.code, player: st.player }) }}><Power className="h-3.5 w-3.5" />{rules.due ? "End & collect" : "End session"}</ActionButton>
              {st.liveSlot && st.bookingId && <ActionButton rule={rules.meals} onClick={() => { onClose(); setAddingPlayers({ bookingId: st.bookingId as number, code: st.code }) }}><UserPlus className="h-3.5 w-3.5" />Add players</ActionButton>}
              {b && <ActionButton rule={{ enabled: true, reason: "" }} className={st.liveSlot && st.bookingId ? "" : "col-span-2"} onClick={() => { onClose(); actions.details({ booking: b, code: st.code, name: st.fullName, live: true }) }}><Eye className="h-3.5 w-3.5" />Details</ActionButton>}
            </div>
          </> : b ? <UpcomingActionGrid booking={b} code={st.code} name={st.fullName} now={now} host={actions} before={onClose} /> : null}

          {w.freeFrom && istDayOf(w.freeFrom) === day && (
            <button type="button" className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-border px-2.5 py-1.5 text-xs text-muted-foreground hover:border-primary/60 hover:text-foreground"
              onClick={() => { onClose(); const at = ceilTo(istMinutesOf(w.freeFrom as number), 5); setStartMin(at); book(st.id, at) }}>
              <Play className="h-3 w-3" />Book {st.code} from {clockMs(w.freeFrom)}
            </button>
          )}
        </div>
      </div>
    )
  }

  const book = (stationId?: number, at = startMin) => {
    if (!consoleItem) return
    onBook({ type: consoleItem.type, gameId: gameId ?? undefined, stationId, date: day, startClock: clockOf(at), durationMin: duration })
  }
  const pickTile = (id: number, state: WindowState) => {
    setSelected(id)
    if (state === "free") { setOpenId(null); book(id) }
    else if (state === "booked" || state === "busy") setOpenId(id)
  }
  const pct = (minutes: number) => `${((minutes - firstHour * 60) / (hours.length * 60)) * 100}%`
  const hourLabel = (h: number) => showClock(clockOf(h * 60)).replace(":00", "").replace(/\s?AM$/i, "a").replace(/\s?PM$/i, "p")
  const windowLabel = `${showClock(clockOf(startMin))} – ${showClock(clockOf((startMin + duration) % DAY))}`

  return (
    <div className="flex min-h-0 flex-col gap-3">
      {/* Controls */}
      <section className="gaming-panel shrink-0 space-y-3 rounded-xl border border-border p-4" aria-label="When">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {availableConsoles.length > 1 && (
            <div className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1" role="radiogroup" aria-label="Console type">
              {availableConsoles.map(item => {
                const Icon = item.icon
                const active = item.type === consoleItem?.type
                return (
                  <button key={item.type} type="button" role="radio" aria-checked={active} onClick={() => { onConsoleChange(item.type); setSelected(null); setOpenId(null) }}
                    className={cn("inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors",
                      active ? "bg-primary/15 text-primary ring-1 ring-inset ring-primary/40" : "text-muted-foreground hover:bg-white/[0.06] hover:text-foreground")}>
                    {Icon && <Icon className="h-4 w-4" />}{item.name}
                  </button>
                )
              })}
            </div>
          )}
          <div className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1" role="radiogroup" aria-label="Day">
            {days.slice(0, 4).concat(days.slice(4).includes(day) ? [day] : []).map(d => (
              <button key={d} type="button" role="radio" aria-checked={day === d} onClick={() => { setDay(d); setOpenId(null) }}
                className={cn("inline-flex h-8 items-center rounded-md px-3 text-sm font-medium tabular-nums transition-colors",
                  day === d ? "bg-primary/15 text-primary ring-1 ring-inset ring-primary/40" : "text-muted-foreground hover:bg-white/[0.06] hover:text-foreground")}>
                {dayLabel(d, today)}
              </button>
            ))}
            <label className="relative inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground hover:text-foreground" title="Pick a date">
              <CalendarDays className="h-4 w-4" />
              <input type="date" aria-label="Date" value={day} min={days[0]} max={days[days.length - 1]}
                onChange={e => { if (days.includes(e.target.value)) { setDay(e.target.value); setOpenId(null) } }}
                className="h-8 w-[8.5rem] bg-transparent text-sm text-foreground [color-scheme:dark] focus:outline-none" />
            </label>
          </div>
          <div className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-1" role="radiogroup" aria-label="Duration">
            {DURATION_CHIPS.map(minutes => (
              <button key={minutes} type="button" role="radio" aria-checked={duration === minutes} onClick={() => setDuration(minutes)}
                className={cn("inline-flex h-8 items-center rounded-md px-3 text-sm font-medium transition-colors",
                  duration === minutes ? "bg-primary/15 text-primary ring-1 ring-inset ring-primary/40" : "text-muted-foreground hover:bg-white/[0.06] hover:text-foreground")}>
                {chipDurationLabel(minutes)}
              </button>
            ))}
          </div>
        </div>

        {/* Day timeline / scrubber */}
        <div>
          <div className="mb-1.5 flex items-center gap-2 text-xs text-muted-foreground">
            <Clock className="h-3.5 w-3.5" />
            <span className="font-medium text-foreground tabular-nums">{windowLabel}</span>
            <span>· {durationLabel(duration)}</span>
            <span className="inline-flex items-center overflow-hidden rounded-md border border-border">
              <button type="button" aria-label="15 minutes earlier" className="grid h-6 w-7 place-items-center hover:bg-muted disabled:opacity-40" disabled={day === today && startMin - CUSTOM_STEP_MINUTES < nowMin - 5} onClick={() => setStartMin(m => Math.max(0, m - CUSTOM_STEP_MINUTES))}>−</button>
              <button type="button" aria-label="15 minutes later" className="grid h-6 w-7 place-items-center border-l border-border hover:bg-muted disabled:opacity-40" disabled={startMin + CUSTOM_STEP_MINUTES >= DAY} onClick={() => setStartMin(m => Math.min(DAY - CUSTOM_STEP_MINUTES, m + CUSTOM_STEP_MINUTES))}>+</button>
            </span>
            <span className="ml-auto hidden items-center gap-3 sm:inline-flex">
              <span className="inline-flex items-center gap-1"><i className="h-2 w-3 rounded-sm bg-emerald-400/70" />Plenty free</span>
              <span className="inline-flex items-center gap-1"><i className="h-2 w-3 rounded-sm bg-amber-400/70" />Filling</span>
              <span className="inline-flex items-center gap-1"><i className="h-2 w-3 rounded-sm bg-red-400/70" />Full</span>
            </span>
          </div>
          <div className="relative grid gap-px overflow-hidden rounded-lg border border-border bg-border" style={{ gridTemplateColumns: `repeat(${hours.length}, minmax(0, 1fr))` }} role="radiogroup" aria-label="Start hour">
            {hours.map(h => {
              const past = day === today && (h + 1) * 60 <= nowMin
              const ratio = density[h]
              const active = startMin >= h * 60 && startMin < (h + 1) * 60
              return (
                <button key={h} type="button" role="radio" aria-checked={active} disabled={past}
                  title={ratio === null ? `${showClock(clockOf(h * 60))}` : `${showClock(clockOf(h * 60))} · ${Math.round(ratio * 100)}% free`}
                  onClick={() => setStartMin(day === today && h * 60 < nowMin ? ceilTo(nowMin, CUSTOM_STEP_MINUTES) : h * 60)}
                  className={cn("flex h-14 flex-col justify-between bg-card px-1 pb-1 pt-1.5 text-left transition-colors hover:bg-muted/70 disabled:cursor-not-allowed disabled:bg-muted/30 disabled:opacity-50",
                    active && "bg-primary/10")}>
                  <span className={cn("whitespace-nowrap t-caption tabular-nums leading-none", active ? "text-primary" : "text-muted-foreground")}>{hourLabel(h)}</span>
                  <span className="block h-1.5 w-full rounded-full bg-muted">
                    {ratio !== null && !past && <span className={cn("block h-full rounded-full", ratio > 0.5 ? "bg-emerald-400/70" : ratio > 0 ? "bg-amber-400/70" : "bg-red-400/70")} style={{ width: `${Math.max(8, ratio * 100)}%` }} />}
                  </span>
                </button>
              )
            })}
            {/* Selected window */}
            <span aria-hidden className="pointer-events-none absolute inset-y-0 rounded-md border-2 border-primary/80 bg-primary/10"
              style={{ left: pct(startMin), width: `calc(${pct(Math.min(startMin + duration, lastHour * 60))} - ${pct(startMin)})` }} />
            {day === today && nowMin >= firstHour * 60 && nowMin <= lastHour * 60 && (
              <span aria-hidden className="pointer-events-none absolute inset-y-0 w-0.5 bg-red-400" style={{ left: pct(nowMin) }} title="Now" />
            )}
          </div>
        </div>
      </section>

      {/* Map */}
      <section className="gaming-panel flex h-[min(64vh,720px)] min-h-[440px] shrink-0 flex-col rounded-xl border border-border p-4" aria-label="Stations for this time">
        <FloorCanvas
          entries={stations}
          zones={layout.zones}
          zoomStorageKey={zoomKey(vendorId, `schedule.${consoleItem?.type || "all"}`)}
          loading={quote.loading}
          minHeight={320}
          emptyText={`No ${consoleItem?.name || "stations"} on the floor map yet.`}
          toolbar={<div className="min-w-0">
            <p className="text-sm text-foreground"><span className="text-lg font-semibold tabular-nums">{freeCount}</span> <span className="text-muted-foreground">of {stations.length} {consoleItem?.name} free · {dayLabel(day, today)} {windowLabel}</span></p>
            {unassigned.length > 0 && (
              <Popover open={openId === -1} onOpenChange={open => setOpenId(open ? -1 : null)}>
                <PopoverTrigger asChild>
                  <button type="button" className="mt-0.5 flex items-center gap-1 text-left text-xs text-amber-300 hover:underline">
                    <Info className="h-3.5 w-3.5 shrink-0" />
                    {unassigned.length} booking{unassigned.length > 1 ? "s" : ""} in this window {unassigned.length > 1 ? "have" : "has"} no station yet, so fewer stations are really free than tiles show. Manage
                  </button>
                </PopoverTrigger>
                <PopoverContent align="start" sideOffset={6} className="w-[380px] bg-popover p-0">
                  <p className="border-b border-border px-4 py-2.5 t-section-title text-foreground">No station yet · {dayLabel(day, today)}</p>
                  <div className="max-h-[360px] divide-y divide-border overflow-y-auto">
                    {groupVisits(unassigned, paymentLabel).map(b => (
                      <div key={`${b.bookingId}-${b.start}`} className="space-y-2 px-4 py-3">
                        <div className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="truncate font-medium text-foreground">{b.name}</span>
                          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{clockMs(b.start)} – {clockMs(b.end)}{b.bookingId ? ` · ${visitBookingIds(b.raw || { bookingId: b.bookingId }).map(id => `#${id}`).join(" + ")}` : ""}</span>
                        </div>
                        <UpcomingActionGrid booking={b} code="" name={consoleItem?.name || ""} now={now} host={actions} compact before={() => setOpenId(null)} />
                      </div>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
            )}
            {window_.end <= now && <p className="mt-0.5 text-xs text-muted-foreground">This time has passed. Pick a later start.</p>}
            {flex.flex_enabled && !quote.loading && !quoteStations && quote.problem && ["network", "error"].includes(quote.problem.code) && (
              <p className="mt-0.5 flex items-center gap-1 text-xs text-amber-300"><Info className="h-3.5 w-3.5 shrink-0" />
                Live check unavailable ({quote.problem.message.replace(/\.$/, "")}). Showing known sessions and bookings.
                <button type="button" className="font-semibold underline" onClick={quote.retry}>Retry</button></p>
            )}
          </div>}
          legend={<div className="flex flex-wrap items-center gap-x-4 gap-y-1 t-caption text-muted-foreground" aria-label="Legend">
            {(["free", "booked", "busy", "offline", "past"] as WindowState[]).filter(state => Array.from(availability.values()).some(w => w.state === state)).map(state => (
              <span key={state} className="inline-flex items-center gap-1.5"><StateDot state={TILE_STATE[state]} />{STATE_LABEL[state]}</span>
            ))}
            <span className="ml-auto">Click a free station to book it for this time.</span>
          </div>}
          renderTile={s => {
            const w = availability.get(s.id) || { id: s.id, state: "free" as WindowState, booking: null, freeFrom: null }
            const chosen = selected === s.id
            const caption = w.state === "free" ? (chosen ? "Selected" : "Free")
              : w.state === "booked" ? (w.booking?.name || "Booked")
              : w.state === "busy" ? (w.freeFrom ? `Till ${showClock(istClockOf(w.freeFrom))}` : "Overtime")
              : STATE_LABEL[w.state]
            const note = w.state === "booked" && w.booking ? `${showClock(istClockOf(w.booking.start))}–${showClock(istClockOf(w.booking.end))}`
              : w.state === "booked" && w.freeFrom ? `Busy till ${showClock(istClockOf(w.freeFrom))}`
              : w.state === "busy" && w.booking ? `${w.booking.name}` : null
            const tile = (
              <StationTile code={s.code} icon={s.icon} consoleType={s.type} state={TILE_STATE[w.state]} progress={w.state === "busy" ? s.progress : 0}
                caption={caption} title={`${s.code}${s.fullName !== s.code ? ` · ${s.fullName}` : ""} · ${STATE_LABEL[w.state]}${note ? ` · ${note}` : ""}`}
                selected={chosen} disabled={w.state === "offline" || w.state === "past"}
                footnote={note ? { text: note } : null}
                onClick={() => pickTile(s.id, w.state)} className={cn(chosen && SELECTED_TILE)} />
            )
            return <>
              {(w.state === "booked" || w.state === "busy") ? (
                <Popover open={openId === s.id} onOpenChange={open => setOpenId(open ? s.id : null)}>
                  <PopoverTrigger asChild>{tile}</PopoverTrigger>
                  <PopoverContent side="right" align="start" sideOffset={8} collisionPadding={12} className="w-[300px] bg-popover p-0">
                    <TilePopover station={s} window={w} onClose={() => setOpenId(null)} />
                  </PopoverContent>
                </Popover>
              ) : tile}
              {chosen && <SelectedBadge />}
            </>
          }}
        />
      </section>

      {/* Selected station's day */}
      {station && (
        <section className="gaming-panel shrink-0 rounded-xl border border-border px-4 py-3" aria-label={`${station.code} on ${dayLabel(day, today)}`}>
          <div className="mb-2 flex items-center gap-2 text-sm">
            <span className="font-semibold text-foreground">{station.code}</span>
            <span className="text-muted-foreground">· {dayLabel(day, today)} · {blocks.length ? `${blocks.length} booking${blocks.length > 1 ? "s" : ""}` : "No bookings"}</span>
            <span className="ml-auto text-xs text-muted-foreground">Click a gap to start there</span>
            <button type="button" aria-label="Close timeline" className="text-muted-foreground hover:text-foreground" onClick={() => setSelected(null)}><X className="h-4 w-4" /></button>
          </div>
          <div className="relative h-10 cursor-pointer overflow-hidden rounded-lg border border-border bg-emerald-500/[0.06]"
            onClick={e => {
              const rect = e.currentTarget.getBoundingClientRect()
              const minutes = firstHour * 60 + ((e.clientX - rect.left) / rect.width) * hours.length * 60
              const at = gapStartAt(blocks, day, Math.round(minutes), now)
              if (at !== null) setStartMin(at)
            }}>
            {hours.map((h, i) => i > 0 && <span key={h} aria-hidden className="absolute inset-y-0 w-px bg-border/70" style={{ left: pct(h * 60) }} />)}
            {day === today && <span aria-hidden className="absolute inset-y-0 left-0 bg-muted/60" style={{ width: pct(Math.max(firstHour * 60, nowMin)) }} />}
            {blocks.map(b => {
              const from = Math.max(firstHour * 60, (b.start - istAt(day, 0)) / 60000)
              const to = Math.min(lastHour * 60, (b.end - istAt(day, 0)) / 60000)
              return (
                <span key={`${b.booking.bookingId}-${b.start}`} title={`${b.booking.name} · ${showClock(istClockOf(b.start))}–${showClock(istClockOf(b.end))}`}
                  className={cn("absolute inset-y-1 flex items-center overflow-hidden rounded-md px-1.5 t-caption font-medium",
                    b.booking.status === "current" ? "bg-primary/35 text-foreground" : "station-booked-tile border text-foreground")}
                  style={{ left: pct(from), width: `calc(${pct(to)} - ${pct(from)})` }}>
                  <span className="truncate">{b.booking.name}</span>
                </span>
              )
            })}
            <span aria-hidden className="pointer-events-none absolute inset-y-0 rounded-md border-2 border-primary/80"
              style={{ left: pct(startMin), width: `calc(${pct(Math.min(startMin + duration, lastHour * 60))} - ${pct(startMin)})` }} />
          </div>
          <div className="relative mt-1 h-4 t-caption tabular-nums text-muted-foreground">
            {hours.filter((_, i) => i % Math.max(1, Math.ceil(hours.length / 8)) === 0).map(h => (
              <span key={h} className="absolute -translate-x-1/2 first:translate-x-0" style={{ left: pct(h * 60) }}>{showClock(clockOf(h * 60)).replace(":00", "")}</span>
            ))}
          </div>
          {availability.get(station.id)?.state === "free" && (
            <div className="mt-2 flex justify-end">
              <Button type="button" size="sm" className="ui-action-primary h-8 gap-1.5" onClick={() => book(station.id)}><Play className="h-3.5 w-3.5" />Book {station.code} · {windowLabel}</Button>
            </div>
          )}
        </section>
      )}

      {actions.host}
      {addingPlayers && <AddPlayersDialog vendorId={vendorId} bookingId={addingPlayers.bookingId} station={addingPlayers.code} onClose={() => setAddingPlayers(null)} onDone={afterAction} />}
      {meals && <MealDetailsModal isOpen onClose={() => setMeals(null)} bookingId={meals.bookingId} customerName={meals.name} stationLabel={meals.station} initialMode="add" vendorId={vendorId ? String(vendorId) : undefined} />}
      {endSlot && (
        <ExtraBookingOverlay showOverlay setShowOverlay={open => { if (!open) setEndSlot(null) }} selectedSlot={endSlot} vendorId={vendorId}
          setRefreshSlots={() => afterAction()} setSelectedSlot={setEndSlot}
          calculateExtraTime={calculateExtraTime} calculateExtraAmount={calculateExtraAmount} formatTime={formatTime} releaseSlot={releaseSlot} />
      )}
      {endKiosk && <KioskSessionEndDialog vendorId={vendorId} target={endKiosk} onClose={() => setEndKiosk(null)} onDone={afterAction} />}

    </div>
  )
}
