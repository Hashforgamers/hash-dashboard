"use client"
// Booking actions + details, shared by the Overview rail and the Schedule map.
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Ban, Copy, Eye, LogIn, Mail, Phone, UserPlus, UserX, UtensilsCrossed, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { BOOKING_URL } from "@/src/config/env"
import { creditAuthHeaders } from "@/lib/credit-auth"
import { useTimeFormat } from "@/app/hooks/useTimeFormat"
import { istClockOf } from "@/lib/station-map"
import { istDayOf, paymentLabel, pcExtraTime, upcomingActions, type WindowBooking } from "@/lib/schedule-map"
import { durationLabel, formatRupees } from "@/lib/desk-bill"
import UpcomingSlotManager from "../upcoming-slot-manager"
import { ActionButton, CancelBookingDialog, NoShowDialog, useCheckIn } from "./booking-actions"
import { AddPlayersDialog, PlayerList } from "./session-players"
import { clockFromIso, playersOfRow, type SessionPlayer } from "@/lib/session-players"
import { canCheckOutPlayers, headCount } from "@/lib/player-checkout"
import { PlayerCheckoutDialog, bringBack } from "./player-checkout"
import { VisitTotal, WINDOW, WINDOW_BODY, WINDOW_MAIN, WINDOW_SIDE, useVisitBreakdown } from "./visit-breakdown"
import { ExtrasList } from "./extras-list"
import type { BookedExtra } from "@/lib/booking-extras"
import { minutesBetween, withRunningExtra } from "@/lib/visit-breakdown"
import { InlineSkeleton } from "@/components/ui/section-skeleton"

export type BookingRef = { booking: WindowBooking; code: string; name: string }

/** Dialogs for the booking actions; mount `host` once per screen. */
export function useBookingActionHost(vendorId: number | null, onAfter: () => void) {
  const [cancelling, setCancelling] = useState<{ row: any; paid: boolean } | null>(null)
  const [noShow, setNoShow] = useState<any | null>(null)
  const [details, setDetails] = useState<(BookingRef & { live?: boolean }) | null>(null)
  const checkIn = useCheckIn(vendorId, onAfter)
  const host = <>
    {checkIn.dialog}
    {cancelling && <CancelBookingDialog booking={cancelling.row} paid={cancelling.paid} onClose={() => setCancelling(null)} onDone={() => { setCancelling(null); onAfter() }} />}
    {noShow && <NoShowDialog booking={noShow} onClose={() => setNoShow(null)} onDone={() => { setNoShow(null); onAfter() }} />}
    {details && <BookingDetailsDialog {...details} vendorId={vendorId} onClose={() => setDetails(null)} onAfter={onAfter}
      onCheckIn={() => { const d = details; setDetails(null); checkIn.open(d.booking.raw || {}, d.booking.stationId) }}
      onCancel={(row, paid) => { setDetails(null); setCancelling({ row, paid }) }}
      onNoShow={row => { setDetails(null); setNoShow(row) }} />}
  </>
  return {
    host,
    checkIn: (b: WindowBooking) => checkIn.open(b.raw || {}, b.stationId),
    startOn: (b: WindowBooking, consoleId: number) => checkIn.startOn(b.raw || {}, consoleId),
    cancel: (b: WindowBooking, paid: boolean) => setCancelling({ row: b.raw || {}, paid }),
    noShow: (b: WindowBooking) => setNoShow(b.raw || {}),
    details: (ref: BookingRef & { live?: boolean }) => setDetails(ref),
  }
}
export type BookingActionHost = ReturnType<typeof useBookingActionHost>

/** Check in / No-show / Cancel / Copy phone / Details for an upcoming booking. */
export function UpcomingActionGrid({ booking, code, name, now, host, compact, before }: {
  booking: WindowBooking; code: string; name: string; now: number; host: BookingActionHost; compact?: boolean; before?: () => void
}) {
  const { time: showClock } = useTimeFormat()
  const rules = upcomingActions(booking, now, ms => showClock(istClockOf(ms)))
  const go = (fn: () => void) => () => { before?.(); fn() }
  return (
    <div className={cn("grid gap-2", compact ? "grid-cols-3" : "grid-cols-2")}>
      <ActionButton rule={rules.checkIn} tone="primary" className={compact ? "" : "col-span-2"} onClick={go(() => host.checkIn(booking))}>
        <LogIn className="h-3.5 w-3.5" />Check in{booking.stationId && code && !compact ? ` on ${code}` : ""}
      </ActionButton>
      <ActionButton rule={rules.noShow} tone="warning" onClick={go(() => host.noShow(booking))}><UserX className="h-3.5 w-3.5" />No-show</ActionButton>
      <ActionButton rule={rules.cancel} tone="danger" onClick={go(() => host.cancel(booking, rules.paid))}><Ban className="h-3.5 w-3.5" />Cancel</ActionButton>
      {!compact && <>
        <ActionButton rule={{ enabled: !!booking.phone, reason: "No phone on this booking" }} onClick={() => copyText(booking.phone, "Phone number copied")}><Copy className="h-3.5 w-3.5" />Copy phone</ActionButton>
        <ActionButton rule={{ enabled: true, reason: "" }} onClick={go(() => host.details({ booking, code, name }))}><Eye className="h-3.5 w-3.5" />Details</ActionButton>
      </>}
    </div>
  )
}

const sentence = (text: string) => { const t = text.replace(/_/g, " ").trim(); return t ? t[0].toUpperCase() + t.slice(1) : t }

export function copyText(text: string, done: string) {
  void navigator.clipboard?.writeText(text).then(() => toast.success(done), () => toast.error("Could not copy"))
}

/** Compact booking header used in popovers: name first, then phone. */
export function BookingSummary({ booking, code }: { booking: WindowBooking; code?: string }) {
  const { time: showClock } = useTimeFormat()
  const pay = booking.raw ? paymentLabel(booking.raw) : null
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="truncate font-medium text-foreground">{booking.name}</p>
        {booking.phone && <a href={`tel:${booking.phone}`} className="mt-0.5 inline-flex items-center gap-1 text-xs tabular-nums text-primary hover:underline"><Phone className="h-3 w-3" />{booking.phone}</a>}
      </div>
      <div className="shrink-0 text-right">
        <p className="text-xs tabular-nums text-foreground">{showClock(istClockOf(booking.start))} – {showClock(istClockOf(booking.end))}</p>
        <p className="mt-0.5 flex items-center justify-end gap-1.5 t-caption text-muted-foreground">
          {code ? <span className="rounded bg-muted px-1.5 py-px font-semibold text-foreground">{code}</span> : <span className="rounded bg-amber-500/15 px-1.5 py-px text-amber-300">No station yet</span>}
          {pay && <PayChip label={pay} />}
        </p>
      </div>
    </div>
  )
}

export function PayChip({ label }: { label: string }) {
  if (label === "Payment unverified") return null
  const tone = label === "Paid" ? "bg-emerald-500/15 text-emerald-300" : label === "Payment due" || label.startsWith("Due") || label.startsWith("Pay later") ? "bg-amber-500/15 text-amber-300" : "bg-muted text-muted-foreground"
  return <span className={cn("dash-chip font-medium", tone)}>{label}</span>
}

type Details = {
  source_label?: string; created_at?: string; created_by?: { name: string; role?: string } | null
  customer?: { name?: string; phone?: string; email?: string }
  payment?: { method_label?: string; label?: string; total?: number; due?: number; status?: string }
  rate_card?: string | null; meals?: { name: string; quantity: number; total: number }[]; status?: string; squad_players?: number
  players?: SessionPlayer[]
}

/**
 * Booking details card: who, how it was booked, when, where, money and status,
 * with the actions that apply. Rows without a value are left out. Details come
 * from GET /api/vendor/<id>/bookings/<id>/details (hfg-booking, additive); until
 * that is deployed the card shows what the dashboard already knows.
 */
export function BookingDetailsDialog({ booking, code, name, live, vendorId, onClose, onAfter, onCheckIn, onCancel, onNoShow, onMeals }: BookingRef & {
  live?: boolean; vendorId: number | null; onClose: () => void; onAfter: () => void; onMeals?: () => void
  onCheckIn: () => void; onCancel: (row: any, paid: boolean) => void; onNoShow: (row: any) => void
}) {
  const { time: showClock } = useTimeFormat()
  const [data, setData] = useState<Details | null>(null)
  const [state, setState] = useState<"loading" | "ready" | "fallback">("loading")
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [leaving, setLeaving] = useState<number | null>(null)
  const [reload, setReload] = useState(0)
  useEffect(() => {
    if (!vendorId || !booking.bookingId) { setState("fallback"); return }
    const abort = new AbortController()
    fetch(`${BOOKING_URL}/api/vendor/${vendorId}/bookings/${booking.bookingId}/details`, { headers: creditAuthHeaders(), signal: abort.signal })
      .then(r => (r.ok ? r.json() : null))
      .then(json => { if (!abort.signal.aborted) { if (json?.success) { setData(json.booking); setState("ready") } else setState("fallback") } })
      .catch(() => { if (!abort.signal.aborted) setState("fallback") })
    return () => abort.abort()
  }, [vendorId, booking.bookingId, reload])

  // The whole session, extensions included, not only this booking.
  const loadedVisit = useVisitBreakdown(vendorId, [booking.bookingId], `${reload}-${live ? booking.end : ""}`)
  const visit = loadedVisit && withRunningExtra(loadedVisit)

  // Food ordered after an extension is saved on the extension's own booking.
  const otherIds = (loadedVisit?.booking_ids || []).filter(id => Number(id) !== Number(booking.bookingId)).join(",")
  const [otherMeals, setOtherMeals] = useState<BookedExtra[]>([])
  useEffect(() => {
    setOtherMeals([])
    if (!vendorId || !otherIds) return
    const abort = new AbortController()
    Promise.all(otherIds.split(",").map(id => fetch(`${BOOKING_URL}/api/vendor/${vendorId}/bookings/${id}/details`, { headers: creditAuthHeaders(), signal: abort.signal })
      .then(r => (r.ok ? r.json() : null)).then(json => (json?.success && json.booking?.meals) || []).catch(() => [])))
      .then(lists => { if (!abort.signal.aborted) setOtherMeals(lists.flat()) })
    return () => abort.abort()
  }, [vendorId, otherIds, reload])
  const meals = [...(data?.meals || []), ...otherMeals]

  const putBack = async (position: number) => {
    if (!vendorId || !booking.bookingId) return
    try { await bringBack(vendorId, booking.bookingId, position); setReload(n => n + 1); onAfter(); toast.success("Playing again") }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not bring the player back.") }
  }

  const raw = booking.raw || {}
  // Until the booking service answers (or on an older one) the live row's own list shows.
  const rowPlayers = playersOfRow(raw, { name: data?.customer?.name || booking.name, phone: data?.customer?.phone || booking.phone })
  const players = data?.players && data.players.length >= rowPlayers.length ? data.players : rowPlayers
  const now = Date.now()
  const rules = upcomingActions(booking, now, ms => showClock(istClockOf(ms)))
  const extra = live ? pcExtraTime(raw, booking.end) : { end: booking.end, due: 0 }
  const visitEnd = visit ? istClockOf(Math.max(extra.end, Date.parse(`${visit.booked_end}:00+05:30`))) : istClockOf(extra.end)
  const visitStart = visit ? clockFromIso(visit.start) : istClockOf(booking.start)
  const minutes = visit ? Math.max(minutesBetween(visit.start, visit.booked_end), Math.round((extra.end - Date.parse(`${visit.start}:00+05:30`)) / 60000)) : Math.round((extra.end - booking.start) / 60000)
  const bookingStatus = data?.payment?.label || (raw ? paymentLabel(raw) : null)
  // What the whole session owes: the booking plus the time added on the PC.
  const totalDue = (visit ? visit.due : data?.payment?.due || 0) + extra.due
  const payStatus = visit && visit.total + extra.due > 0 ? (totalDue > 0 ? `Due ${formatRupees(totalDue)}` : "Paid") : extra.due > 0 && data?.payment ? `Due ${formatRupees(totalDue)}` : bookingStatus
  const created = data?.created_at ? new Date(data.created_at) : null
  const phone = data?.players?.[0]?.phone || data?.customer?.phone || booking.phone
  const mainName = data?.players?.[0]?.name || (booking.name && booking.name !== "Guest" && !booking.name.startsWith("••••") ? booking.name : data?.customer?.name || booking.name)
  const rows: [string, React.ReactNode][] = ([
    ["Phone", phone ? <span className="inline-flex items-center gap-2"><a className="inline-flex items-center gap-1 text-primary hover:underline" href={`tel:${phone}`}><Phone className="h-3 w-3" />{phone}</a><button type="button" aria-label="Copy phone" className="text-muted-foreground hover:text-foreground" onClick={() => copyText(phone, "Phone number copied")}><Copy className="h-3 w-3" /></button></span> : null],
    ["Email", (data?.customer?.email || raw.customer_email) ? <a className="inline-flex min-w-0 items-center gap-1 break-all text-primary hover:underline" href={`mailto:${data?.customer?.email || raw.customer_email}`}><Mail className="h-3 w-3 shrink-0" />{data?.customer?.email || raw.customer_email}</a> : null],
    ["Booked via", data?.source_label || null],
    ["Booked by", data?.created_by?.name ? `${data.created_by.name}${data.created_by.role ? ` (${data.created_by.role})` : ""}` : null],
    ["Booked at", created && !Number.isNaN(created.getTime()) ? created.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : null],
    ["Station", code ? `${code}${name && name !== code ? ` · ${name}` : ""}` : "No station yet (assigned at check-in)"],
    ["Status", live ? "In session" : sentence(String(data?.status || raw.bookingRecordStatus || raw.status || "Confirmed"))],
    ["When", `${new Date(`${istDayOf(booking.start)}T12:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" })} · ${showClock(visitStart)} – ${showClock(visitEnd)} · ${durationLabel(minutes)}`],
    ["Rate", data?.rate_card || null],
    ["Amount", visit?.lines.length ? null : data?.payment?.total ? formatRupees(data.payment.total) : raw.slot_price ? `${formatRupees(Number(raw.slot_price))} / slot` : null],
    ["Extra time", extra.due > 0 && !visit?.lines.length ? `${formatRupees(extra.due)} due so far` : null],
    ["Payment", [data?.payment?.method_label, payStatus].filter(Boolean).join(" · ") || null],
    // The items have their own list; this is for when the booking service could not send them.
    ["Extras", state !== "loading" && !meals.length && raw.hasMeals ? "Meals added" : null],
  ] as [string, React.ReactNode][]).filter(([, value]) => value !== null && value !== undefined && value !== "")

  return (
    <Dialog open onOpenChange={next => { if (!next) onClose() }}>
      <DialogContent className={WINDOW}>
        <DialogHeader className="shrink-0 border-b border-border px-5 py-4 pr-12 text-left">
          <DialogTitle className="text-xl">{mainName}</DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-2">
            {booking.bookingId && (
              <button type="button" onClick={() => copyText(String(booking.bookingId), `Booking #${booking.bookingId} copied`)} className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5 text-xs tabular-nums text-foreground hover:bg-muted" title="Copy booking number">
                #{booking.bookingId}<Copy className="h-3 w-3" />
              </button>
            )}
            {payStatus && <span className="text-xs"><PayChip label={payStatus} /></span>}
            {state === "loading" && <InlineSkeleton className="w-32" label="Loading details" />}
          </DialogDescription>
        </DialogHeader>
        <div className={WINDOW_BODY}>
        <div className={WINDOW_MAIN}>
        {(players.length > 1 || live || !!data?.players) && (
          <section aria-label="Players" className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-medium text-foreground">{headCount(players.length, visit)}</h3>
              {live && booking.bookingId && <Button type="button" size="sm" variant="outline" onClick={() => setAdding(true)}><UserPlus />Add players</Button>}
            </div>
            <PlayerList players={players} visit={visit} vendorId={vendorId} bookingId={booking.bookingId} canEdit={state === "ready" && !!data?.players}
              onCheckOut={live && canCheckOutPlayers(visit) ? setLeaving : undefined} onBringBack={live ? putBack : undefined}
              onSaved={next => { setData(d => d && { ...d, players: next }); onAfter() }} />
          </section>
        )}
        <ExtrasList meals={meals} />
        </div>
        <div className={WINDOW_SIDE}>
        {!!visit?.lines.length && (
          <section aria-label="Total" className="space-y-2">
            <h3 className="text-sm font-medium text-foreground">How the total adds up</h3>
            <div className="rounded-lg border border-border bg-card px-3 py-2.5"><VisitTotal visit={visit} extra={extra.due} /></div>
          </section>
        )}
        <section aria-label="Booking" className="space-y-2">
          <h3 className="text-sm font-medium text-foreground">Booking</h3>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg border border-border bg-card px-3 py-3 text-sm">
            {rows.map(([label, value]) => (
              <div key={label} className={cn("min-w-0", ["When", "Payment", "Email", "Extras"].includes(label) && "col-span-2")}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-0.5 min-w-0 break-words text-foreground">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
        {adding && booking.bookingId && <AddPlayersDialog vendorId={vendorId} bookingId={booking.bookingId} station={code || "Session"}
          onClose={() => setAdding(false)} onDone={() => { setReload(n => n + 1); onAfter() }} />}
        {leaving && booking.bookingId && <PlayerCheckoutDialog vendorId={vendorId} bookingId={booking.bookingId} station={code || "The session"} first={leaving}
          onClose={() => setLeaving(null)} onDone={() => { setReload(n => n + 1); onAfter() }} />}
        {state === "fallback" && <p className="text-xs text-muted-foreground">How it was booked and payment method show here once the booking service is updated.</p>}
        </div>
        </div>
        {(!live || onMeals) && <div className="shrink-0 space-y-3 border-t border-border px-5 py-3">
        {live && onMeals && (
          <button type="button" onClick={onMeals} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-border px-3 text-sm font-medium text-foreground hover:bg-muted">
            <UtensilsCrossed className="h-3.5 w-3.5" />Add meal / snacks
          </button>
        )}
        {!live && (
          <div className="grid grid-cols-3 gap-2">
            <ActionButton rule={rules.checkIn} tone="primary" onClick={onCheckIn}><LogIn className="h-3.5 w-3.5" />Check in</ActionButton>
            <ActionButton rule={rules.noShow} tone="warning" onClick={() => onNoShow(raw)}><UserX className="h-3.5 w-3.5" />No-show</ActionButton>
            <ActionButton rule={rules.cancel} tone="danger" onClick={() => onCancel(raw, rules.paid)}><Ban className="h-3.5 w-3.5" />Cancel</ActionButton>
          </div>
        )}
        {!live && rules.cancel.enabled && (
          <div className="rounded-lg border border-border">
            <button type="button" aria-expanded={editing} onClick={() => setEditing(v => !v)} className="flex w-full items-center justify-between px-3 py-2 text-left text-sm font-medium text-foreground">
              Change time{editing ? <X className="h-4 w-4 text-muted-foreground" /> : <span className="text-xs text-muted-foreground">Move or add slots</span>}
            </button>
            {editing && <div className="max-h-[40vh] overflow-y-auto border-t border-border p-3"><UpcomingSlotManager booking={raw} vendorId={String(vendorId || "")} onChanged={onAfter} onRemove={row => onCancel(row, paymentLabel(row) === "Paid")} /></div>}
          </div>
        )}
        </div>}
      </DialogContent>
    </Dialog>
  )
}
