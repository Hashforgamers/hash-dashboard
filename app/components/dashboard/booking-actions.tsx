"use client"
// Booking actions for the Dashboard schedule map. Same endpoints, payloads and
// confirmation dialogs as the Upcoming bookings list (upcoming-booking.tsx):
// check-in = POST /api/updateDeviceStatus/... (dashboard service), cancel =
// POST /api/bookings/cancel, no-show = POST /api/bookings/no-show (booking service).
import { useRef, useState } from "react"
import { createPortal } from "react-dom"
import { toast } from "sonner"
import { X } from "lucide-react"
import { cn } from "@/lib/utils"
import { buttonVariants } from "@/components/ui/button-variants"
import { creditAuthHeaders } from "@/lib/credit-auth"
import { BOOKING_URL, DASHBOARD_URL } from "@/src/config/env"
import { useApiClient } from "@/app/hooks/useApiClient"
import { type SessionConsole } from "../session-console-dialog"
import { CheckInMapDialog } from "./check-in-dialog"
import { LateCheckInNote } from "../session-timing-link"
import { PcAccessChoice, giveWholePc, useWholePc } from "../whole-pc"
import type { PcAccess } from "@/lib/whole-pc"
import { useStationLabels } from "@/app/hooks/useStationLabels"
import { MOVE_SERVER_OUTDATED, heldConsoleIds, moveErrorText, moveUrl, needsMove } from "@/lib/station-move"
import { visitBookingIds } from "@/lib/booking-visits"

const refreshDashboard = () => { if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("refresh-dashboard")) }

/**
 * Start a booking -- or a back-to-back visit (2:00-3:00 + 3:00-4:00) -- on its
 * station(s) in one call: a visit goes through assignConsoleToMultipleBookings
 * (same payload as the Upcoming list), a single booking through updateDeviceStatus.
 */
function startCall(row: any, gameId: string, bookingId: string, vendorId: number, primary: number, extra: number[], squad: boolean) {
  const ids = visitBookingIds(row)
  if (ids.length > 1) {
    return {
      url: `${DASHBOARD_URL}/api/assignConsoleToMultipleBookings`,
      body: JSON.stringify({ console_id: primary, game_id: Number(gameId), booking_ids: ids, vendor_id: vendorId, additional_console_ids: squad ? extra : [] }) as string | undefined,
    }
  }
  return {
    url: `${DASHBOARD_URL}/api/updateDeviceStatus/consoleTypeId/${gameId}/console/${primary}/bookingId/${bookingId}/vendor/${vendorId}`,
    body: squad ? JSON.stringify({ additional_console_ids: extra }) : undefined,
  }
}

/** Check-in: pick the station (the booking's own one preselected) and start the session. */
export function useCheckIn(vendorId: number | null, onStarted: () => void) {
  const api = useApiClient()
  const { labelFor } = useStationLabels()
  const [state, setState] = useState<{ booking: any; gameId: string; bookingId: string; system: string; need: number; squad: boolean; held: number[]; pool: number[]; changing: boolean } | null>(null)
  const [consoles, setConsoles] = useState<SessionConsole[]>([])
  const [selected, setSelected] = useState<number[]>([])
  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState("")
  const [access, setAccess] = useState<PcAccess>("kiosk")
  const wholePc = useWholePc(!!state)
  const request = useRef(0)
  const inFlight = useRef(false)

  const load = async (gameId: string, held: number[], pool: number[]) => {
    if (!vendorId) return
    const id = ++request.current
    setLoading(true); setError(""); setSelected([]); setConsoles([])
    try {
      const rows = await api.get<any[]>(`${DASHBOARD_URL}/api/getAllDevice/consoleTypeId/${gameId}/vendor/${vendorId}`, { timeoutMs: 10_000, retries: 2 })
      if (id !== request.current) return
      if (!Array.isArray(rows)) throw new Error("Unexpected console response. Please retry.")
      const available = rows.filter(row => [true, 1, "true", "1"].includes(row?.is_available))
        .map(row => ({ ...row, consoleId: Number(row.consoleId) }))
        .filter(row => Number.isSafeInteger(row.consoleId) && row.consoleId > 0)
      const heldRows = held.length ? available.filter(row => held.includes(row.consoleId)) : []
      const compatible = heldRows.length ? heldRows : pool.length ? available.filter(row => pool.includes(row.consoleId)) : available
      setConsoles(Array.from(new Map(compatible.map(row => [row.consoleId, row])).values()))
      if (heldRows.length) setSelected(heldRows.map(row => row.consoleId))
    } catch (e) {
      if (id === request.current) setError(e instanceof Error ? e.message : "Unable to load consoles. Please retry.")
    } finally {
      if (id === request.current) setLoading(false)
    }
  }

  const open = (booking: any, stationId: number | null) => {
    const gameId = String(booking?.game_id ?? booking?.gameId ?? "").trim()
    const bookingId = String(booking?.bookingId ?? booking?.bookId ?? "").trim()
    if (!gameId || !bookingId || !vendorId) { toast.error("Unable to start session: booking details are incomplete."); return }
    const system = String(booking?.game || booking?.consoleType || "").trim()
    const details = booking?.squadDetails || {}
    const group = String(details.console_group || details.consoleGroup || (system.toLowerCase().includes("pc") ? "pc" : "")).toLowerCase()
    const squad = group === "pc" && (booking?.squadEnabled || Number(booking?.squadPlayerCount || details.player_count || 1) > 1)
    const need = squad ? Math.max(1, Number(booking?.squadPlayerCount || details.player_count || 1)) : 1
    const heldIds = heldConsoleIds(booking)
    const held = heldIds.length ? heldIds : stationId ? [stationId] : []
    const pool = (details.desk_console_pool || []).map(Number).filter((n: number) => n > 0)
    setState({ booking, gameId, bookingId, system, need, squad, held, pool, changing: false })
    setAccess("kiosk")
    void load(gameId, held, pool)
  }

  /** Staff want another station: every free one of this type (the server checks variant and window). */
  const changeStation = () => {
    if (!state || state.squad) return
    setState({ ...state, changing: true })
    void load(state.gameId, [], state.pool)
  }

  /** Moves the booking onto `consoleId` when it is held on another station. Throws plain text. */
  const moveIfNeeded = async (booking: any, bookingId: string, consoleId: number) => {
    if (!needsMove(booking, consoleId)) return
    // A back-to-back visit moves together: every booking in it holds the same station.
    const ids = visitBookingIds(booking)
    try {
      for (const id of ids.length ? ids : [Number(bookingId)]) {
        await api.post(moveUrl(BOOKING_URL, vendorId as number, id), JSON.stringify({ console_id: consoleId }),
          { headers: { ...creditAuthHeaders(), "Content-Type": "application/json" }, timeoutMs: 12_000, retries: 0 })
      }
    } catch (e) {
      const text = moveErrorText(e, labelFor(consoleId, `Station ${consoleId}`))
      // Older booking service without /move: a booking not pinned by a rate card can still start elsewhere, as before.
      const pinned = ((booking?.squadDetails || booking?.squad_details || {}).desk_console_ids || []).length > 0
      if (text === MOVE_SERVER_OUTDATED && !pinned) return
      throw new Error(text)
    }
  }

  const submit = async (picked?: number[]) => {
    if (!state) return
    const chosen = (picked || selected).filter(id => consoles.some(c => c.consoleId === id))
    if (inFlight.current || loading || chosen.length !== state.need) return
    inFlight.current = true; setSubmitting(true); setError("")
    const [primary, ...extra] = chosen
    const call = startCall(state.booking, state.gameId, state.bookingId, vendorId as number, primary, extra, state.squad)
    try {
      if (!state.squad) await moveIfNeeded(state.booking, state.bookingId, primary)
      await api.post(call.url, call.body, { headers: creditAuthHeaders(), timeoutMs: 12_000, retries: 0 })
      setState(null)
      toast.success("Session started")
      if (access === "whole") {
        const ids = visitBookingIds(state.booking)
        void giveWholePc(vendorId as number, chosen, ids.length ? ids : [Number(state.bookingId)])
      }
      onStarted()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to start the session. Please retry.")
    } finally {
      refreshDashboard()
      inFlight.current = false; setSubmitting(false)
    }
  }

  // One tap on a free tile selects it (squads pick several); Start sends the existing call.
  const dialog = (
    <CheckInMapDialog
      open={!!state}
      title={String(state?.booking?.username || "Guest")}
      subtitle={[state?.system, state?.booking?.visit_time || state?.booking?.time,
        visitBookingIds(state?.booking).length > 1 ? `${visitBookingIds(state?.booking).length} bookings, one session` : ""].filter(Boolean).join(" · ")}
      gameId={Number(state?.gameId) || 0}
      held={state?.held || []}
      changing={!!state?.changing}
      onChangeStation={state && !state.squad && state.held.length === 1 ? changeStation : undefined}
      freeIds={consoles.map(c => c.consoleId)}
      selected={selected}
      need={state?.need || 1}
      loading={loading}
      submitting={submitting}
      error={error}
      note={state ? <>
        <PcAccessChoice overview={wholePc.overview} stationIds={consoles.map(c => c.consoleId)} selectedIds={selected} value={access} onChange={setAccess} disabled={submitting} />
        <LateCheckInNote vendorId={vendorId} booking={state.booking} />
      </> : undefined}
      onClose={() => { setState(null); request.current += 1 }}
      onSelect={id => {
        if (submitting || loading || !state) return
        setError("")
        if (!state.squad) { setSelected([id]); return }
        setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : prev.length >= state.need ? prev : [...prev, id])
      }}
      onRetry={() => { if (state) void load(state.gameId, [], []) }}
      onStart={() => void submit()}
    />
  )
  /** Start a booking on one chosen station straight away (drag from Coming up, after a confirm). */
  const startOn = async (booking: any, consoleId: number) => {
    const gameId = String(booking?.game_id ?? booking?.gameId ?? "").trim()
    const bookingId = String(booking?.bookingId ?? booking?.bookId ?? "").trim()
    if (!gameId || !bookingId || !vendorId) { toast.error("Unable to start session: booking details are incomplete."); return false }
    if (inFlight.current) return false
    inFlight.current = true
    try {
      await moveIfNeeded(booking, bookingId, consoleId)
      const call = startCall(booking, gameId, bookingId, vendorId, consoleId, [], false)
      await api.post(call.url, call.body, { headers: creditAuthHeaders(), timeoutMs: 12_000, retries: 0 })
      toast.success("Session started")
      onStarted()
      return true
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to start the session. Please retry.")
      return false
    } finally {
      refreshDashboard()
      inFlight.current = false
    }
  }
  return { open, dialog, startOn }
}

/** Cancel booking: the Upcoming list's dialog (repayment choice for paid bookings, reason). */
export function CancelBookingDialog({ booking, paid, onClose, onDone }: { booking: any; paid: boolean; onClose: () => void; onDone: () => void }) {
  const api = useApiClient()
  const [repayment, setRepayment] = useState<"refund" | "credit" | "reschedule">("refund")
  const [reason, setReason] = useState("")
  const [loading, setLoading] = useState(false)
  const confirm = async () => {
    const ids = Array.isArray(booking?.merged_booking_ids) && booking.merged_booking_ids.length ? booking.merged_booking_ids : [booking.bookingId]
    setLoading(true)
    try {
      const payload = { booking_ids: ids, repayment_type: paid ? repayment : "none", reason: reason || "Cancelled from dashboard" }
      const result = await api.post<any, string>(`${BOOKING_URL}/api/bookings/cancel`, JSON.stringify(payload), { headers: creditAuthHeaders(), timeoutMs: 12_000, retries: 0 })
      if (!result?.success) throw new Error(result?.message || "Failed to cancel booking")
      toast.success(paid ? `Booking cancelled. Repayment: ${repayment.toUpperCase()}` : "Booking cancelled successfully")
      refreshDashboard()
      onDone()
    } catch (e: any) {
      toast.error(e?.message || "Failed to cancel booking")
    } finally {
      setLoading(false)
    }
  }
  return createPortal(
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Cancel booking">
      <div className="w-full max-w-md rounded-lg border border-border bg-card p-4 shadow-xl">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-foreground">Cancel Booking</h3>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-full border border-border p-1 text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button>
        </div>
        <p className="mt-1 text-xs text-foreground">{booking?.username || "Guest"} · {booking?.visit_time || booking?.time || ""} · {visitBookingIds(booking).map(id => `#${id}`).join(" + ")}</p>
        <p className="mt-2 text-xs text-muted-foreground">{paid ? "This booking is paid. Choose how you will repay the user." : "This booking is unpaid. The slot will be released immediately."}</p>
        {paid && (
          <div className="mt-4 space-y-2">
            <label className="text-xs font-medium text-muted-foreground" htmlFor="cancel-repayment">Repayment Method</label>
            <select id="cancel-repayment" value={repayment} onChange={e => setRepayment(e.target.value as any)} className="w-full rounded-md border border-border bg-muted/70 px-3 py-2 text-xs text-foreground">
              <option value="refund">Refund to original payment</option>
              <option value="credit">Credit to wallet/pass</option>
              <option value="reschedule">Reschedule credit</option>
            </select>
          </div>
        )}
        <div className="mt-4 space-y-2">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="cancel-reason">Reason (optional)</label>
          <textarea id="cancel-reason" rows={2} value={reason} onChange={e => setReason(e.target.value)} placeholder="Add a short reason..." className="w-full rounded-md border border-border bg-muted/70 px-3 py-2 text-xs text-foreground" />
        </div>
        <div className="mt-4 flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md border border-border px-3 py-2 text-xs text-muted-foreground hover:bg-muted">Keep Booking</button>
          <button type="button" onClick={confirm} disabled={loading} className={cn(buttonVariants({ variant: "soft-danger", size: "sm" }), "disabled:cursor-not-allowed")}>{loading ? "Cancelling…" : "Confirm Cancel"}</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** Mark no-show: the Upcoming list's dialog. */
export function NoShowDialog({ booking, onClose, onDone }: { booking: any; onClose: () => void; onDone: () => void }) {
  const api = useApiClient()
  const [reason, setReason] = useState("")
  const [loading, setLoading] = useState(false)
  const confirm = async () => {
    const ids = Array.isArray(booking?.merged_booking_ids) && booking.merged_booking_ids.length ? booking.merged_booking_ids : [booking.bookingId]
    setLoading(true)
    try {
      const result = await api.post<any, string>(`${BOOKING_URL}/api/bookings/no-show`, JSON.stringify({ booking_ids: ids, reason: reason || "Marked as no-show from dashboard" }), {
        headers: { "Content-Type": "application/json" }, timeoutMs: 12_000, retries: 0,
      })
      if (!result?.success) throw new Error(result?.message || "Failed to mark no-show")
      const fee = Number(result?.no_show_fee_total || 0)
      toast.success(fee > 0 ? `Marked no-show. Fee retained: ₹${fee.toFixed(0)}` : "Marked no-show successfully")
      refreshDashboard()
      onDone()
    } catch (e: any) {
      toast.error(e?.message || "Failed to mark no-show")
    } finally {
      setLoading(false)
    }
  }
  return createPortal(
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Mark no-show">
      <div className="w-full max-w-md rounded-lg border border-border bg-card p-4 shadow-xl">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-foreground">Mark Booking As No Show</h3>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-full border border-border p-1 text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{visitBookingIds(booking).length > 1 ? `This marks all ${visitBookingIds(booking).length} bookings of this visit (${visitBookingIds(booking).map(id => `#${id}`).join(", ")}) as no-show` : "This marks the booking as no-show"}, releases the slot, and updates settlement in real time.</p>
        <div className="mt-4 space-y-2">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="noshow-reason">Reason (optional)</label>
          <textarea id="noshow-reason" rows={2} value={reason} onChange={e => setReason(e.target.value)} placeholder="User did not arrive..." className="w-full rounded-md border border-border bg-muted/70 px-3 py-2 text-xs text-foreground" />
        </div>
        <div className="mt-4 flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md border border-border px-3 py-2 text-xs text-muted-foreground hover:bg-muted">Back</button>
          <button type="button" onClick={confirm} disabled={loading} className={cn(buttonVariants({ variant: "soft-warning", size: "sm" }), "disabled:cursor-not-allowed")}>{loading ? "Updating…" : "Confirm No Show"}</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** A popover action button that stays visible but disabled with the reason as tooltip. */
export function ActionButton({ rule, onClick, children, tone = "default", className }: {
  rule: { enabled: boolean; reason: string }; onClick: () => void; children: React.ReactNode; tone?: "primary" | "default" | "danger" | "warning"; className?: string
}) {
  return (
    <span title={rule.enabled ? undefined : rule.reason} className={cn("inline-flex", className)}>
      <button type="button" disabled={!rule.enabled} onClick={onClick} aria-describedby={undefined}
        className={cn("inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45",
          tone === "primary" ? "ui-action-primary border-transparent" : tone === "danger" ? "border-red-500/30 text-red-300 hover:bg-red-500/10" : tone === "warning" ? "border-amber-500/30 text-amber-300 hover:bg-amber-500/10" : "border-border text-foreground hover:bg-muted")}>
        {children}
      </button>
    </span>
  )
}
