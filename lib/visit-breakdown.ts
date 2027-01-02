// What a visit's total is made of: each player's check-in, check-out and price.
// GET /api/vendor/<v>/bookings/<b>/breakdown (hfg-booking: services/visit_breakdown.py).
// The server works out every amount; these are the pure helpers the screens use (tested).
import { chargeLabel } from "@/lib/transaction-bills"
import { clockFromIso } from "@/lib/session-players"

export type VisitState = "playing" | "upcoming" | "ended"
/** Times are cafe-local ("2027-01-02T03:35"). check_out is null while they still play. */
export type VisitPlayer = {
  position: number; name: string | null; phone: string | null; is_captain?: boolean
  check_in: string | null; check_out: string | null; joined_later: boolean; state: VisitState; amount: number
  /** Part of `amount` that is food, and what is still unpaid. */
  food?: number; due?: number
  /** Their part of the extra time running now, not charged yet (see withRunningExtra). */
  extra?: number
  /** Checked out while the others played on. `paid_by` is the friend who pays their part. */
  left_early?: boolean; paid_by?: number | null; paying_for?: { position: number; amount: number }[]
}
export type VisitLine = { kind: string; amount: number; positions?: number[]; booking_id?: number; start?: string | null; end?: string | null; for_player?: boolean; /** Extra time when players stayed for different times. */ parts?: { position: number; amount: number }[]; /** Set while the extra time is still running. */ minutes?: number }
export type Visit = {
  booking_ids: number[]; state: VisitState; start: string; booked_end: string; ended_at: string | null
  players: VisitPlayer[]; lines: VisitLine[]; total: number; due: number
  /** Extra time played so far; End session charges it. */
  extra_now?: { minutes: number; amount: number } | null
}

export function breakdownUrl(base: string, vendorId: number | string, bookingIds: (number | string)[]) {
  const [first, ...others] = bookingIds
  return `${base}/api/vendor/${vendorId}/bookings/${first}/breakdown${others.length ? `?with=${others.join(",")}` : ""}`
}

/** "3:35 AM" to "Playing", "4:41 AM" or "Booked". `show` is the cafe's 12/24-hour clock. */
export function playerTimes(player: Pick<VisitPlayer, "check_in" | "check_out" | "state">, show: (clock: string) => string) {
  const at = (iso: string | null) => (iso ? show(clockFromIso(iso)) : "")
  return {
    in: at(player.check_in),
    out: player.state === "playing" ? "Playing" : player.state === "upcoming" ? "Not started" : at(player.check_out) || "Ended",
    playing: player.state === "playing",
  }
}

/** One line of "how the total adds up": what it was for, and who shares it. */
export function lineText(line: VisitLine, visit: Visit, show: (clock: string) => string): { title: string; detail: string } {
  const at = (iso?: string | null) => show(clockFromIso(iso))
  const people = line.positions?.length || 0
  const who = (position: number) => visit.players.find(one => one.position === position)?.name || `Player ${position}`
  if (line.parts) return { title: "Extra time", detail: line.parts.map(one => `${who(one.position)} ₹${Math.round(one.amount).toLocaleString("en-IN")}`).join(", ") }
  const each = people ? line.amount / people : 0
  const detail = people > 1 ? `${people} players, ${Number.isInteger(each) ? "" : "about "}₹${Math.round(each).toLocaleString("en-IN")} each` : ""
  if (line.kind === "play") return { title: `Booked ${at(line.start)} – ${at(line.end)}`, detail }
  if (line.kind === "extended") return { title: `Extended ${at(line.start)} – ${at(line.end)}`, detail }
  if (line.kind === "joined") {
    const names = (line.positions || []).map(p => visit.players.find(one => one.position === p)?.name || `Player ${p}`)
    return { title: `${names.join(", ")} joined${line.start ? ` at ${at(line.start)}` : ""}`, detail }
  }
  if (line.kind === "food") return { title: line.for_player ? `Food for ${visit.players.find(one => one.position === line.positions?.[0])?.name || `Player ${line.positions?.[0]}`}` : "Food for everyone", detail }
  if (line.kind === "extra_time" && line.minutes) return { title: `Extra time so far, ${line.minutes} min`, detail }
  if (line.kind === "extra_time") return { title: "Extra time", detail }
  return { title: chargeLabel({ bookingType: line.kind }), detail: "" }
}

/** The visit as if it ended now: the running extra time counted in the total and in each player's price. */
export function withRunningExtra(visit: Visit): Visit {
  const running = visit.extra_now
  if (!running || running.amount <= 0) return visit
  const add = (a: number, b: number) => Math.round((a + b) * 100) / 100
  const positions = visit.players.filter((p) => p.extra).map((p) => p.position)
  return {
    ...visit, total: add(visit.total, running.amount), due: add(visit.due, running.amount),
    players: visit.players.map((p) => ({ ...p, amount: add(p.amount, p.extra || 0), due: p.due === undefined ? undefined : add(p.due, p.extra || 0) })),
    lines: [...visit.lines, { kind: "extra_time", amount: running.amount, positions, minutes: running.minutes }],
  }
}

/** Minutes from start to end, both cafe-local. */
export const minutesBetween = (start: string, end: string) => Math.max(0, Math.round((Date.parse(`${end}Z`) - Date.parse(`${start}Z`)) / 60000))

/** Transactions knows when play really stopped (PC timers included); an ended visit shows the same times there. */
export function withPlayTimes(visit: Visit, playStart?: string | null, playEnd?: string | null): Visit {
  if (visit.state !== "ended" || !playStart || !playEnd) return visit
  return { ...visit, start: playStart, ended_at: playEnd, players: visit.players.map(p => ({ ...p, check_in: p.joined_later ? p.check_in : playStart, check_out: p.left_early ? p.check_out : playEnd })) }
}
