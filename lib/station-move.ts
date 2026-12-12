// Starting a booking on a station: which station it holds, whether starting elsewhere
// needs a move (POST /api/vendor/<v>/bookings/<id>/move), and plain error text. Pure, tested.

export const MOVE_SERVER_OUTDATED = "Server needs update to change station"

const ids = (value: unknown) => (Array.isArray(value) ? value : []).map(Number).filter(n => Number.isSafeInteger(n) && n > 0)

/** Stations a booking is held on: its rate-card reservation, else its assigned station(s), else the row's console. */
export function heldConsoleIds(booking: any): number[] {
  const details = booking?.squadDetails || booking?.squad_details || {}
  const desk = ids(details.desk_console_ids)
  if (desk.length) return desk
  const assigned = ids(details.assigned_console_ids)
  if (assigned.length) return assigned
  const own = Number(booking?.consoleId ?? booking?.console_id)
  return Number.isSafeInteger(own) && own > 0 ? [own] : []
}

/** Starting on `consoleId` first moves the booking when it is held on one other station. */
export function needsMove(booking: any, consoleId: number) {
  const held = heldConsoleIds(booking)
  return held.length === 1 && held[0] !== consoleId
}

export function moveUrl(base: string, vendorId: number | string, bookingId: number | string) {
  return `${base}/api/vendor/${vendorId}/bookings/${bookingId}/move`
}

/** Clear text for a refused move; `station` is the standard label of the target ("PS 02"). */
export function moveErrorText(error: unknown, station: string) {
  const e = (error || {}) as { status?: number; message?: string; details?: any }
  const body = e.details && typeof e.details === "object" ? e.details : {}
  const code = String(body.code || "")
  if (Number(e.status) === 404 && !code) return MOVE_SERVER_OUTDATED
  const message = String(body.message || body.error || e.message || "")
  // The server names the machine ("HASHPS502 is busy…"); staff know it by its label.
  const named = / is /.test(message) ? `${station} is ${message.split(" is ").slice(1).join(" is ")}` : message
  if (code === "variant_mismatch") return named || `${station} is a different variant — the price differs.`
  if (code === "station_busy") return named || `${station} is busy during this booking. Pick another free station.`
  if (code === "wrong_type") return `${station} is a different device type or under maintenance.`
  if (code === "not_movable") return "This booking has already started. End or extend it instead."
  if (code === "squad") return message
  return message || "Could not change the station. Refresh and try again."
}

/** "Free until 1:21 AM" when a walk-in still fits before the next booking, else null. */
export function walkInWindow(nextStart: number | null | undefined, now: number, clock: (ms: number) => string, minMinutes = 15) {
  if (!nextStart) return null
  const minutes = Math.floor((nextStart - now) / 60000)
  return minutes >= minMinutes ? { minutes, label: `Free until ${clock(nextStart)}` } : null
}
