// Back-to-back bookings of one gamer are one visit. Someone who books
// 2:00-3:00 and then 3:00-4:00 for the same game is checked in once, on one
// station, and plays straight through to 4:00. Each booking keeps its own row,
// price and payment status (billing stays per booking); only the desk view and
// the check-in group them. Pure helpers with no runtime imports (the node tests
// load lib files on their own).

import type { WindowBooking } from "./schedule-map"

type Range = { start: number; end: number }

const awaitingAcceptance = (row: any) =>
  String(row?.bookingRecordStatus || row?.status || "").toLowerCase() === "pending_acceptance"

/**
 * Which bookings may form one visit: same gamer (or the booking alone when
 * the gamer is unknown), same game, same reserved stations. A slot still
 * waiting for the cafe to accept it needs its own Accept/Reject, so it never
 * joins an accepted one.
 */
export function visitGroupKey(row: any): string {
  const userId = row?.userId || row?.user_id
  const owner = userId ? `u${userId}` : `b${row?.bookingId ?? row?.bookId}`
  const gameId = row?.game_id || row?.gameId || "unknown"
  const reservation = [...(row?.squadDetails?.desk_console_ids || [])].map(Number).sort((a, b) => a - b).join(",")
  return `${owner}_${gameId}_${awaitingAcceptance(row) ? "await" : "ok"}_${reservation}`
}

export type Run<T> = { items: T[]; start: number; end: number; duplicate: boolean }

/**
 * Group items into runs of back-to-back time ranges (end of one == start of
 * the next), per group key. The same gamer holding the same time twice is a
 * duplicate, not a longer visit: those stay on their own, flagged, so the
 * extra can be cancelled. Runs come out in start order.
 */
export function backToBackRuns<T>(
  items: T[],
  range: (item: T) => Range | null,
  key: (item: T) => string,
  id: (item: T) => number,
): { runs: Run<T>[]; untimed: T[] } {
  const untimed: T[] = []
  const groups = new Map<string, { item: T; start: number; end: number }[]>()
  for (const item of items) {
    const r = range(item)
    if (!r) { untimed.push(item); continue }
    const k = key(item)
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k)!.push({ item, start: r.start, end: r.end })
  }
  const runs: Run<T>[] = []
  groups.forEach(list => {
    list.sort((a, b) => a.start - b.start || id(a.item) - id(b.item))
    const duplicates = new Set<T>()
    list.forEach((a, i) => list.forEach((b, j) => {
      if (i !== j && a.start < b.end && b.start < a.end) duplicates.add(a.item)
    }))
    const open: { items: typeof list }[] = []
    for (const entry of list) {
      const run = open.find(r => r.items[r.items.length - 1].end === entry.start
        && !duplicates.has(entry.item) && !duplicates.has(r.items[r.items.length - 1].item))
      if (run) run.items.push(entry); else open.push({ items: [entry] })
    }
    for (const r of open) {
      runs.push({
        items: r.items.map(e => e.item),
        start: r.items[0].start,
        end: Math.max(...r.items.map(e => e.end)),
        duplicate: duplicates.has(r.items[0].item),
      })
    }
  })
  runs.sort((a, b) => a.start - b.start)
  return { runs, untimed }
}

/** One label for a visit: all the same -> that; some paid -> "Part paid"; else "Payment due". */
export function combinedPaymentLabel(labels: string[]): string {
  const unique = Array.from(new Set(labels))
  if (unique.length <= 1) return unique[0] || "Payment unverified"
  if (unique.includes("Paid") || unique.includes("Part paid")) return "Part paid"
  return "Payment due"
}

const IST_OFFSET_MS = 330 * 60 * 1000

/** "02:00 AM" for an epoch ms, IST (the landing rows' own clock format). */
export function istClock12(ms: number): string {
  const d = new Date(ms + IST_OFFSET_MS)
  const h = d.getUTCHours(), m = d.getUTCMinutes()
  return `${String(h % 12 || 12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`
}

/** Booking ids a (possibly merged) landing row stands for. */
export function visitBookingIds(row: any): number[] {
  const merged = Array.isArray(row?.merged_booking_ids) ? row.merged_booking_ids : []
  const ids = (merged.length ? merged : [row?.bookingId ?? row?.bookId]).map(Number).filter((n: number) => Number.isSafeInteger(n) && n > 0)
  return Array.from(new Set<number>(ids))
}

/** Members of a visit (the booking itself when it is not merged). */
export function visitMembers(b: WindowBooking): WindowBooking[] {
  const members = b.raw?.merged_windows
  return Array.isArray(members) && members.length ? members : [b]
}

/**
 * Upcoming bookings as visits: back-to-back bookings of one gamer become one
 * WindowBooking from the first start to the last end. Its raw row is the first
 * booking's row plus merged_booking_ids / merged_bookings (what the cancel,
 * no-show and multi-booking check-in calls take), merged_payment_badge and
 * merged_windows (each booking, for the popover list).
 */
export function groupVisits(list: WindowBooking[], paymentLabel: (row: any) => string): WindowBooking[] {
  const { runs, untimed } = backToBackRuns(list, b => ({ start: b.start, end: b.end }), b => visitGroupKey(b.raw || {}), b => b.bookingId || 0)
  const out: WindowBooking[] = [...untimed]
  for (const run of runs) {
    if (run.items.length === 1) {
      out.push(run.duplicate ? { ...run.items[0], raw: { ...(run.items[0].raw || {}), duplicate_booking: true } } : run.items[0])
      continue
    }
    const first = run.items[0]
    const rows = run.items.map(b => b.raw || {})
    out.push({
      ...first,
      start: run.start,
      end: run.end,
      // The visit is on a station only when one of its bookings already is.
      stationId: run.items.find(b => b.stationId)?.stationId ?? null,
      raw: {
        ...(first.raw || {}),
        merged_booking_ids: run.items.map(b => b.bookingId).filter(Boolean),
        merged_bookings: rows,
        merged_windows: run.items,
        merged_payment_badge: combinedPaymentLabel(rows.map(paymentLabel)),
        // Display only: raw.time stays the first booking's own slot (edits act on it).
        visit_time: `${istClock12(run.start)} - ${istClock12(run.end)}`,
        total_price: rows.reduce((sum, r) => sum + (Number(r?.slot_price) || 0), 0),
        duration: run.items.length,
      },
    })
  }
  return out.sort((a, b) => a.start - b.start)
}

/**
 * The running visit on one station: the live row plus the same gamer's other
 * current rows there that chain onto it (2:00-3:00 + 3:00-4:00 both started
 * on this PC), and follow-on upcoming bookings that start exactly at its end
 * and that the booking service joins on its own (accepted, same game, no
 * other station). Returns the visit window, its booking ids and a merged live
 * row shaped like the Live sessions list (bookings[], endTime of the last) for
 * the End session flow.
 */
export function liveVisit(
  live: any,
  current: any[],
  upcoming: any[],
  consoleId: number,
  windowOf: (row: any) => Range | null,
): { start: number; end: number; bookingIds: number[]; followOnIds: number[]; row: any } | null {
  const own = windowOf(live)
  if (!own) return null
  const key = visitGroupKey(live)
  const onStation = (row: any) => Number(row?.consoleId ?? row?.console_id) === consoleId
  const sameVisit = (row: any) => !row?.awaitingPayment && visitGroupKey(row) === key && !!(live?.userId || live?.user_id)
  const rows = current.filter(row => onStation(row) && sameVisit(row))
    .map(row => ({ row, w: windowOf(row) }))
    .filter((e): e is { row: any; w: Range } => !!e.w)
    .sort((a, b) => a.w.start - b.w.start)
  let start = own.start, end = own.end
  const chain = new Map<number, { row: any; w: Range }>()
  const idOf = (row: any) => Number(row?.bookId ?? row?.bookingId ?? row?.book_id)
  chain.set(idOf(live), { row: live, w: own })
  let grew = true
  while (grew) {
    grew = false
    for (const e of rows) {
      if (chain.has(idOf(e.row))) continue
      if (e.w.start === end || e.w.end === start || (e.w.start < end && e.w.end > start)) {
        chain.set(idOf(e.row), e)
        start = Math.min(start, e.w.start); end = Math.max(end, e.w.end); grew = true
      }
    }
  }
  const followOnIds: number[] = []
  const later = upcoming.filter(row => sameVisit(row)
    && !(Number(row?.consoleId ?? row?.console_id) > 0 && !onStation(row))
    && !Number(row?.squadDetails?.desk_console_ids?.length))
    .map(row => ({ row, w: windowOf(row) }))
    .filter((e): e is { row: any; w: Range } => !!e.w)
    .sort((a, b) => a.w.start - b.w.start)
  for (const e of later) {
    const id = idOf(e.row)
    if (e.w.start !== end || chain.has(id)) continue
    followOnIds.push(id)
    end = e.w.end
  }
  const ordered = [...chain.values()].sort((a, b) => a.w.start - b.w.start)
  const bookingIds = ordered.map(e => idOf(e.row)).filter(n => Number.isSafeInteger(n) && n > 0)
  const last = ordered[ordered.length - 1].row
  const row = ordered.length > 1
    ? { ...ordered[0].row, endTime: last.endTime ?? last.end_time, bookings: ordered.map(e => e.row), merged_booking_ids: bookingIds }
    : live
  return { start, end, bookingIds, followOnIds, row }
}
