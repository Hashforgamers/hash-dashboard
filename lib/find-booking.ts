// Front Desk "Find booking": look a booking up by its ID, the player's name or phone.
// GET /api/vendor/<v>/bookings/find?q= (hfg-booking) searches every booking of the cafe, any date.
import { BOOKING_URL } from "@/src/config/env"
import { creditAuthHeaders } from "@/lib/credit-auth"
import { bookingWindowOf, istDayOf, type WindowBooking } from "@/lib/schedule-map"
import { durationLabel } from "@/lib/desk-bill"

export type FoundBooking = {
  booking_id: number; view: "live" | "upcoming" | "past" | "discarded"; status: string; status_label: string
  device: string; stations: string[]; station_ids: number[]
  date: string | null; start_time: string | null; end_time: string | null; slot_id: number | null
  players: number; source: string; payment: { status: string; label: string; method?: string | null; due?: number }
  customer: { name: string; phone: string | null }; friends: { name: string; phone: string | null }[]
  user_id: number | null; game_id: number | null; squad_details: Record<string, any>
}

/** Enough typed to search: a booking ID of any length, or two letters of a name. */
export const canSearch = (query: string) => /\d/.test(query) || query.trim().length >= 2

export async function findBookings(vendorId: number, query: string, signal?: AbortSignal): Promise<{ bookings: FoundBooking[]; more: boolean }> {
  const response = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/bookings/find?${new URLSearchParams({ q: query.trim() })}`,
    { headers: creditAuthHeaders(), cache: "no-store", signal })
  const data = await response.json().catch(() => null)
  if (response.status === 404 || response.status === 405) throw new Error("This needs the latest booking server update, which is not live yet.")
  if (response.status === 401 || response.status === 403) throw new Error(data?.error || "Please sign in again.")
  if (!response.ok || !Array.isArray(data?.bookings)) throw new Error("Couldn't search bookings. Try again.")
  return { bookings: data.bookings, more: !!data.more }
}

const SETTLEMENT: Record<string, string> = { paid: "completed", part_paid: "partial", due: "pending" }
const LIFECYCLE = { live: "current", upcoming: "upcoming", past: "completed", discarded: "completed" } as const

/** "19:30" as "07:30 PM", the way dashboard rows carry times. */
function clock12(value: string | null) {
  const [hours, minutes] = String(value || "").split(":")
  return minutes ? `${String(Number(hours) % 12 || 12).padStart(2, "0")}:${minutes} ${Number(hours) < 12 ? "AM" : "PM"}` : ""
}

/** The result as a dashboard booking row, so check in, no-show, cancel and change time work as they do in Coming up. */
export function asWindowBooking(found: FoundBooking): WindowBooking | null {
  const squad = found.squad_details || {}
  return bookingWindowOf({
    bookingId: found.booking_id, slotId: found.slot_id, userId: found.user_id, game_id: found.game_id, game: found.device,
    username: found.customer.name, customer_phone: found.customer.phone || "",
    date: found.date, time: `${clock12(found.start_time)} - ${clock12(found.end_time)}`, consoleId: found.station_ids[0] ?? null,
    status: found.status_label, bookingRecordStatus: found.status, lifecycleStatus: LIFECYCLE[found.view],
    settlement_status: SETTLEMENT[found.payment.status] || "", payment_use_case: found.payment.method || undefined,
    squadEnabled: !!squad.enabled || found.players > 1, squadPlayerCount: found.players, squadDetails: squad,
  })
}

/** "Today", "Tomorrow", "Yesterday" or "Sat, 6 Dec" (with the year when it isn't this one). */
export function dayLabel(day: string | null, now: number): string {
  if (!day) return "No date"
  const away = Math.round((Date.parse(day) - Date.parse(istDayOf(now))) / 86_400_000)
  if (away === 0) return "Today"
  if (away === 1) return "Tomorrow"
  if (away === -1) return "Yesterday"
  return new Date(`${day}T12:00:00+05:30`).toLocaleDateString("en-IN", {
    weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata",
    ...(day.slice(0, 4) === istDayOf(now).slice(0, 4) ? {} : { year: "numeric" }),
  })
}

/** What staff want to know at a glance about someone who has not started: "Starts in 25 min", "12 min late". */
export function arrivalNote(booking: Pick<WindowBooking, "start">, now: number): { text: string; late: boolean } | null {
  const minutes = Math.round((booking.start - now) / 60_000)
  if (minutes > 24 * 60) return null
  if (minutes > 0) return { text: `Starts in ${durationLabel(minutes)}`, late: false }
  return minutes === 0 ? { text: "Starts now", late: false } : { text: `${durationLabel(-minutes)} late`, late: true }
}

/** Where to rebook a gamer: their last station if it is free, else a free one of the same type, else any of that type. */
export function rebookStation<S extends { id: number; gameId: number | null; state: string }>(found: Pick<FoundBooking, "station_ids" | "game_id">, stations: S[]): S | null {
  const same = stations.filter(s => s.gameId === found.game_id)
  return same.find(s => found.station_ids.includes(s.id) && s.state === "free") || same.find(s => s.state === "free") || same[0] || null
}

/** wa.me link for an Indian mobile saved in any format; null when the number can't be on WhatsApp. */
export function whatsappLink(phone: string | null, text: string): string | null {
  const digits = String(phone || "").replace(/\D/g, "").replace(/^0+/, "")
  const number = digits.length === 10 ? `91${digits}` : digits.length >= 11 && digits.length <= 15 ? digits : null
  return number && `https://wa.me/${number}?text=${encodeURIComponent(text)}`
}
