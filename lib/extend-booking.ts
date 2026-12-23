// Extend a running session: POST /api/vendor/<v>/bookings/<id>/extend (hfg-booking).
// The server derives start (booked end), station, player and price; the sheet only
// sends how long and how the player pays. Pure helpers, unit-tested.

export const EXTEND_SERVER_OUTDATED = "Server needs update for extend"

export type ExtendBody = {
  minutes: number
  paymentType: string
  /** Paid more than one way. */
  payments?: { mode: string; amount: number }[]
  deskProfile?: string
  deskRevision?: number
  pricingGame?: string
  deskPricingMode?: string
  waiveOffAmount?: number
  selectedMeals?: { menu_item_id: number; quantity: number }[]
}

export function extendUrl(base: string, vendorId: number | string, bookingId: number) {
  return `${base}/api/vendor/${vendorId}/bookings/${bookingId}/extend`
}

export function extendBody(input: ExtendBody): ExtendBody {
  const body: ExtendBody = { minutes: Math.round(input.minutes), paymentType: input.paymentType }
  if (input.payments?.length) body.payments = input.payments
  if (input.deskProfile) {
    body.deskProfile = input.deskProfile
    if (input.deskRevision != null) body.deskRevision = input.deskRevision
  }
  if (input.pricingGame) body.pricingGame = input.pricingGame
  if (input.deskPricingMode) body.deskPricingMode = input.deskPricingMode
  if (input.waiveOffAmount) body.waiveOffAmount = input.waiveOffAmount
  if (input.selectedMeals?.length) body.selectedMeals = input.selectedMeals
  return body
}

function clock12(iso: string | null | undefined) {
  if (!iso) return null
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return null
  const ist = new Date(ms + 330 * 60_000)
  const h = ist.getUTCHours(), m = ist.getUTCMinutes()
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`
}

type ErrorLike = { status?: number; message?: string; details?: unknown }

/** Plain text for the sheet. `station` is the standard label (e.g. "PC 02"). */
export function extendErrorText(error: unknown, station: string) {
  const e = (error || {}) as ErrorLike
  const body = (e.details && typeof e.details === "object" ? e.details : {}) as Record<string, unknown>
  const code = String(body.code || "")
  const status = Number(e.status || 0)
  if (status === 404 && !code) return EXTEND_SERVER_OUTDATED
  if (code === "station_booked") {
    const at = clock12(body.next_booking_at as string)
    const max = Number(body.max_minutes || 0)
    if (at) return `${station} is booked by another player from ${at}${max > 0 ? ` — max +${max}m` : " — it can't be extended"}`
    return `${station} is booked by another player. Refresh and try a shorter extension.`
  }
  if (code === "not_extendable") return "This session has already ended. Start a new session instead."
  if (code === "no_station") return "Start this session on a station before extending it."
  if (code === "not_found") return "This booking was not found. Refresh the floor and try again."
  if (code === "extension_gap") return "The session's end time changed. Refresh and extend again."
  if (code === "slot_full") return "No capacity left for that time. Try a shorter extension."
  const message = String(body.message || body.error || e.message || "")
  if (/unavailable or incompatible/i.test(message)) return `${station} is not free for that time. Refresh and try a shorter extension.`
  if (/booked by another player/i.test(message)) return message.replace(/^This station/, station)
  if (!status || status >= 500 || status === 408) return ""
  return message || "Could not extend this session."
}

/** True when the extend endpoint is missing (old backend): fall back to newBooking. */
export function extendEndpointMissing(error: unknown) {
  const e = (error || {}) as ErrorLike
  const body = (e.details && typeof e.details === "object" ? e.details : {}) as Record<string, unknown>
  return Number(e.status) === 404 && !body.code
}
