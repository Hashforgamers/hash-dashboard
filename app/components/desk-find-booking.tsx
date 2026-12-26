"use client"
// Front Desk: find any booking by its ID, the player's name or phone, then act on it.
import { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Ban, Eye, IndianRupee, LogIn, MapPin, MessageCircle, Phone, RotateCcw, Search, UserPlus, UserX, UtensilsCrossed } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { SectionSkeleton } from "@/components/ui/section-skeleton"
import { useTimeFormat } from "@/app/hooks/useTimeFormat"
import { useDashboardData } from "@/app/context/DashboardDataContext"
import type { BookConsoleEventDetail } from "@/app/lib/cafe-shortcuts"
import { arrivalNote, asWindowBooking, canSearch, dayLabel, findBookings, rebookStation, whatsappLink, type FoundBooking } from "@/lib/find-booking"
import { upcomingActions } from "@/lib/schedule-map"
import { buildStations, isLiveState, istClockOf, remainingLabel } from "@/lib/station-map"
import { calculateExtraAmount, calculateExtraTime, formatTime, normalizeLiveSlot, releaseSlot } from "./current-slot"
import ExtraBookingOverlay from "./extraBookingOverlay"
import MealDetailsModal from "./mealsDetailmodal"
import { ActionButton } from "./dashboard/booking-actions"
import { AddPlayersDialog } from "./dashboard/session-players"
import { PayChip, useBookingActionHost } from "./dashboard/booking-card"

const STATE_TONE: Record<FoundBooking["view"], string> = {
  live: "bg-emerald-500/15 text-emerald-300", upcoming: "bg-primary/15 text-primary",
  past: "bg-muted text-muted-foreground", discarded: "bg-red-500/10 text-red-300",
}
const refreshDashboard = () => window.dispatchEvent(new CustomEvent("refresh-dashboard"))
const LINK = "inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
const YES = { enabled: true, reason: "" }

export function DeskFindBooking({ vendorId, onShowStation, onBook }: {
  vendorId: number | null; onShowStation: (stationId: number) => void; onBook: (detail: BookConsoleEventDetail) => void
}) {
  const { time: showClock } = useTimeFormat()
  const { consoles, landingData } = useDashboardData()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  // `for` is the text the result answers, so an older answer never shows under newer text.
  const [result, setResult] = useState<{ for: string; bookings: FoundBooking[]; more: boolean; error?: string } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [meals, setMeals] = useState<{ bookingId: string; name: string; station?: string } | null>(null)
  const [adding, setAdding] = useState<{ bookingId: number; station: string } | null>(null)
  const [bill, setBill] = useState<any | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const actionsRef = useRef<HTMLDivElement>(null)
  const host = useBookingActionHost(vendorId, refreshDashboard)
  const typed = query.trim()
  const ready = canSearch(typed)
  const answer = result?.for === typed ? result : null
  // The best match is open already: type the ID, press Enter, and its first action has the focus.
  const openId = picked ?? answer?.bookings[0]?.booking_id ?? null
  const stations = useMemo(() => open ? buildStations(consoles, landingData, now) : [], [open, consoles, landingData, now])

  useEffect(() => {
    if (!open) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 15_000)
    return () => window.clearInterval(timer)
  }, [open])

  useEffect(() => {
    setResult(null); setPicked(null)
    if (!open || !vendorId || !ready) return
    const abort = new AbortController()
    const timer = window.setTimeout(() => {
      findBookings(vendorId, typed, abort.signal)
        .then(found => { if (!abort.signal.aborted) setResult({ for: typed, ...found }) })
        .catch(e => { if (!abort.signal.aborted) setResult({ for: typed, bookings: [], more: false, error: e instanceof Error ? e.message : "Couldn't search bookings. Try again." }) })
    }, 300)
    return () => { window.clearTimeout(timer); abort.abort() }
  }, [open, vendorId, typed, ready, attempt])

  // The booking's own dialogs replace this one; the search is still there on the next open.
  const leave = (then: () => void) => () => { setOpen(false); then() }

  const actionsFor = (b: FoundBooking) => {
    const booking = asWindowBooking(b)
    const code = b.stations.join(", ")
    const name = b.customer.name
    const station = stations.find(s => isLiveState(s.state) && s.bookingIds.includes(b.booking_id))
    const stationId = station?.id ?? b.station_ids[0]
    const rules = booking && upcomingActions(booking, now, ms => showClock(istClockOf(ms)))
    const due = b.payment.due || 0
    // A finished session with money left: the same bill the Live sessions list opens.
    const unpaid = b.view === "past" && due > 0 ? (landingData?.currentSlots || []).find((s: any) => s?.awaitingPayment && Number(s.bookId) === b.booking_id) : null
    const again = b.view === "past" || b.view === "discarded" ? rebookStation(b, stations) : null
    const whatsapp = whatsappLink(b.customer.phone, `Hi ${name.split(" ")[0]}, about your booking #${b.booking_id}: `)
    const food = <ActionButton rule={YES} onClick={leave(() => setMeals({ bookingId: String(b.booking_id), name, station: code || undefined }))}><UtensilsCrossed className="h-3.5 w-3.5" />Add food</ActionButton>
    return (
      <div className="space-y-2 px-3 pb-3">
        <div ref={actionsRef} role="group" aria-label={`Actions for booking ${b.booking_id}`} className="flex flex-wrap gap-2">
          {b.view === "upcoming" && booking && rules && <>
            <ActionButton rule={rules.checkIn} tone="primary" onClick={leave(() => host.checkIn(booking))}><LogIn className="h-3.5 w-3.5" />Check in</ActionButton>
            {food}
          </>}
          {b.view === "live" && <>
            {stationId && <ActionButton rule={YES} tone="primary" onClick={leave(() => onShowStation(stationId))}><MapPin className="h-3.5 w-3.5" />Extend or end</ActionButton>}
            {food}
            <ActionButton rule={YES} onClick={leave(() => setAdding({ bookingId: b.booking_id, station: code || "Session" }))}><UserPlus className="h-3.5 w-3.5" />Add players</ActionButton>
          </>}
          {unpaid && <ActionButton rule={YES} tone="primary" onClick={leave(() => setBill(normalizeLiveSlot(unpaid)))}><IndianRupee className="h-3.5 w-3.5" />Collect payment</ActionButton>}
          {again && <ActionButton rule={YES} tone={unpaid ? "default" : "primary"} onClick={leave(() => onBook({
            type: again.type, gameId: again.gameId ?? undefined, stationId: again.id, customer: { name, phone: b.customer.phone || "" },
          }))}><RotateCcw className="h-3.5 w-3.5" />Book again</ActionButton>}
          {booking && <ActionButton rule={YES} onClick={leave(() => host.details({ booking, code, name: b.device, live: b.view === "live" }))}><Eye className="h-3.5 w-3.5" />{b.view === "upcoming" ? "Details & change time" : "Details"}</ActionButton>}
          {b.customer.phone && <a className={LINK} href={`tel:${b.customer.phone}`}><Phone className="h-3.5 w-3.5" />Call</a>}
          {whatsapp && <a className={LINK} href={whatsapp} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-3.5 w-3.5" />WhatsApp</a>}
          {b.view === "upcoming" && booking && rules && <>
            {rules.noShow.enabled && <ActionButton rule={rules.noShow} tone="warning" onClick={leave(() => host.noShow(booking))}><UserX className="h-3.5 w-3.5" />No-show</ActionButton>}
            <ActionButton rule={rules.cancel} tone="danger" onClick={leave(() => host.cancel(booking, rules.paid))}><Ban className="h-3.5 w-3.5" />Cancel</ActionButton>
          </>}
        </div>
        {b.view === "upcoming" && rules && !rules.checkIn.enabled && <p className="text-xs text-muted-foreground">{rules.checkIn.reason}</p>}
      </div>
    )
  }

  const timeNote = (b: FoundBooking) => {
    if (b.view === "upcoming") { const booking = asWindowBooking(b); return booking && arrivalNote(booking, now) }
    // An extended session runs past this booking's own end, so the floor's clock is the one to show.
    const live = b.view === "live" ? stations.find(s => s.bookingIds.includes(b.booking_id)) : null
    return live && live.remainingMs !== null ? { text: remainingLabel(live.remainingMs), late: live.remainingMs < 0 } : null
  }

  return <>
    <Button type="button" variant="outline" size="sm" className="h-9" disabled={!vendorId} onClick={() => setOpen(true)}><Search className="mr-1.5 h-4 w-4" />Find booking</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="flex max-h-[85vh] w-[95vw] flex-col sm:max-w-2xl" onOpenAutoFocus={e => { e.preventDefault(); inputRef.current?.focus(); inputRef.current?.select() }}>
        <DialogHeader>
          <DialogTitle>Find booking</DialogTitle>
          <DialogDescription>Search by booking ID, name or mobile number. Past and future bookings are included.</DialogDescription>
        </DialogHeader>
        <form onSubmit={e => { e.preventDefault(); actionsRef.current?.querySelector<HTMLElement>("button:not(:disabled), a")?.focus() }}>
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input ref={inputRef} value={query} maxLength={80} autoComplete="off" aria-label="Booking ID, name or mobile number" placeholder="e.g. 10234, Rahul or 98765 43210"
              className="h-11 pl-9 text-base" onChange={e => setQuery(e.target.value)} />
          </div>
        </form>
        <div className="-mx-2 min-h-[180px] flex-1 overflow-y-auto px-2" aria-busy={ready && !answer}>
          {!ready ? <p className="py-10 text-center text-sm text-muted-foreground">The booking ID is in the gamer&apos;s confirmation message.</p>
            : !answer ? <SectionSkeleton variant="table" rows={4} label="Searching bookings" />
            : answer.error ? <div role="alert" className="py-8 text-center text-sm"><p>{answer.error}</p><Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => setAttempt(n => n + 1)}>Try again</Button></div>
            : !answer.bookings.length ? <div role="status" className="py-10 text-center"><p className="text-sm font-medium">No booking found for “{typed}”</p><p className="mt-1 text-xs text-muted-foreground">Check the booking ID, or try the gamer&apos;s name or mobile number.</p></div>
            : <>
              <ul className="divide-y divide-border rounded-lg border border-border" aria-label="Bookings found">
                {answer.bookings.map(b => {
                  const note = timeNote(b)
                  const isOpen = b.booking_id === openId
                  return (
                    <li key={b.booking_id} className={cn(isOpen && "bg-muted/30")}>
                      <button type="button" aria-expanded={isOpen} onClick={() => setPicked(b.booking_id)} className="flex w-full items-start gap-3 px-3 py-2.5 text-left hover:bg-muted/40">
                        <span className="w-20 shrink-0 sm:w-[6.5rem] text-xs tabular-nums text-muted-foreground">
                          <span className="block font-semibold text-foreground">{dayLabel(b.date, now)}</span>
                          {b.start_time && <span className="block">{showClock(b.start_time)}</span>}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline gap-2"><span className="truncate text-sm font-medium text-foreground">{b.customer.name}</span><span className="shrink-0 text-xs tabular-nums text-muted-foreground">#{b.booking_id}</span></span>
                          <span className="block truncate text-xs tabular-nums text-muted-foreground">{[b.customer.phone, b.stations.join(", ") || b.device].filter(Boolean).join(" · ")}</span>
                          {b.friends.length > 0 && <span className="block truncate text-xs text-muted-foreground">With {b.friends.map(f => f.name).join(", ")}</span>}
                          {note && <span className={cn("block text-xs font-medium", note.late ? "text-amber-300" : "text-emerald-300")}>{note.text}</span>}
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-1">
                          <span className={cn("dash-chip font-medium", STATE_TONE[b.view])}>{b.status_label}</span>
                          {b.view !== "discarded" && b.payment.status !== "unknown" && <PayChip label={b.payment.label} />}
                        </span>
                      </button>
                      {isOpen && actionsFor(b)}
                    </li>
                  )
                })}
              </ul>
              {answer.more && <p className="mt-2 text-xs text-muted-foreground">Showing the first {answer.bookings.length}. Type more of the name or number to narrow it down.</p>}
            </>}
        </div>
      </DialogContent>
    </Dialog>
    {host.host}
    {meals && <MealDetailsModal isOpen onClose={() => { setMeals(null); refreshDashboard() }} bookingId={meals.bookingId} customerName={meals.name} stationLabel={meals.station} initialMode="add" vendorId={vendorId ? String(vendorId) : undefined} />}
    {adding && <AddPlayersDialog vendorId={vendorId} bookingId={adding.bookingId} station={adding.station} onClose={() => setAdding(null)} onDone={refreshDashboard} />}
    {bill && createPortal(
      <ExtraBookingOverlay showOverlay setShowOverlay={next => { if (!next) setBill(null) }} selectedSlot={bill} setSelectedSlot={setBill} vendorId={vendorId}
        setRefreshSlots={refreshDashboard} calculateExtraTime={calculateExtraTime} calculateExtraAmount={calculateExtraAmount} formatTime={formatTime} releaseSlot={releaseSlot} />,
      document.body,
    )}
  </>
}
