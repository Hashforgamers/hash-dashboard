// The Transactions page shows one line per visit. The server records each charge
// (play, food, extra time, discount, each way of paying) as its own row; these helpers
// put them back together as one bill. Pure, unit-tested.
import { settlementFields } from "@/lib/settlement-rules"

export type ChargeRow = {
  id: number | string; source?: string; label?: string; bookingId?: number | null; visitId?: number | null; splitOf?: number | null
  slotDate: string; slotTime: string; userId: number; userName: string
  amount: number; bookingType: string; settlementStatus: string; modeOfPayment: string
  staffName?: string; sourceChannel?: string; shiftStaff?: string | null
  originalAmount?: number; waiveOffAmount?: number
  paymentMethodLabel?: string; hashOwesCafe?: number; collectedBy?: string
  /** When they started and stopped playing, cafe time ("2027-01-02T00:45"). playEnd is null while they still play; both missing when nothing was played. */
  playStart?: string | null; playEnd?: string | null
  /** Where they played, first station first. Missing when nothing was played. */
  stations?: PlayedStation[]
}

/** games: what the PC reported, most played first. picked_game: what staff chose for the price, when the station reports nothing. */
export type PlayedStation = { id: number; name: string; games: string[]; picked_game?: string | null }

const norm = (value: unknown) => String(value ?? "").trim().toLowerCase()
const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100

const CHARGE_LABELS: Record<string, string> = {
  direct: "Play time", booking: "Play time", pay_at_cafe: "Play time", squad: "Play time", private: "Play time",
  extra: "Extra time", kiosk_extension: "Extra time", additional_meals: "Food", meals_only: "Food",
  extra_controller: "Extra controller", settlement_waive_off: "Discount", pass_purchase: "Pass",
  monthly_credit_settlement: "Credit paid back", meal_return: "Food returned", refund: "Refund", credit: "Returned as credit",
  no_show_refund: "No-show refund", no_show_writeoff: "No-show write-off", cancellation_fee: "Cancellation fee",
  early_release_refund: "Unused time refunded", early_release_credit: "Unused time as credit",
}

/** What a charge was for, in words. */
export function chargeLabel(row: Pick<ChargeRow, "label" | "bookingType">): string {
  if (row.label) return row.label
  const type = norm(row.bookingType)
  const words = type.replaceAll("_", " ")
  return CHARGE_LABELS[type] || (words ? words[0].toUpperCase() + words.slice(1) : "Other")
}

export const paidBy = (row: ChargeRow) => settlementFields(row).paymentMethodLabel
const isPending = (row: ChargeRow) => ["pending", "due", "unpaid"].includes(norm(row.settlementStatus))
const unique = (values: string[]) => Array.from(new Set(values.filter(Boolean)))

/** Charges of the same booking belong together, and so do the parts of one split food sale. */
export function billKey(row: ChargeRow): string {
  if (row.bookingId) return `booking:${row.bookingId}`
  return row.source ? String(row.id) : `sale:${row.splitOf || row.id}`
}

/** Extending a session makes another booking; the server names the first booking of the visit on all of them. */
export const visitKey = (row: ChargeRow) => (row.visitId ? `visit:${row.visitId}` : billKey(row))

/** The bookings of a bill, first one first. */
export const bookingIds = (rows: ChargeRow[]) =>
  Array.from(new Set(rows.flatMap((row) => (row.bookingId ? [Number(row.bookingId)] : [])))).sort((a, b) => a - b)

export const bookingLabel = (rows: ChargeRow[]) => bookingIds(rows).map((id) => `#${id}`).join(", ")

/** Every station of a visit once, with all the games played on it. */
export function visitStations(rows: Pick<ChargeRow, "stations">[]): PlayedStation[] {
  const found = new Map<number, PlayedStation>()
  for (const one of rows.flatMap((row) => row.stations || [])) {
    const before = found.get(one.id)
    found.set(one.id, before ? { ...before, games: unique([...before.games, ...one.games]), picked_game: before.picked_game || one.picked_game } : one)
  }
  return Array.from(found.values())
}

/** The bookings (and desk collections) inside one visit, first one first. Each is paid, edited and discarded on its own. */
export function visitParts<T extends ChargeRow>(charges: T[]): T[][] {
  const parts = new Map<string, T[]>()
  for (const row of charges) parts.set(billKey(row), [...(parts.get(billKey(row)) || []), row])
  return Array.from(parts.values()).sort((a, b) => (Number(a[0].bookingId) || Infinity) - (Number(b[0].bookingId) || Infinity) || 0)
}

/** Same kind of charge and same direction on one line: two 280s of play time read "Play time ×2". */
export function billLines<T extends ChargeRow>(charges: T[], totalOf: (row: T) => number) {
  const lines = new Map<string, { label: string; count: number; amount: number }>()
  for (const row of charges) {
    const label = chargeLabel(row), line = lines.get(label) || { label, count: 0, amount: 0 }
    // The parts of a split payment are one charge.
    if (!row.splitOf) line.count += 1
    line.amount = round2(line.amount + totalOf(row))
    lines.set(label, line)
  }
  // Play time first, then extras, then what came off.
  const place = (line: { label: string; amount: number }) => (line.amount < 0 ? 2 : line.label === "Play time" ? 0 : 1)
  return Array.from(lines.values()).sort((a, b) => place(a) - place(b))
}

/** What came off a food-only sale. It is saved on the sale itself, not as a charge of its own like a booking's discount. */
export const foodDiscount = (rows: ChargeRow[]) =>
  round2(rows.reduce((sum, row) => sum + (norm(row.bookingType) === "meals_only" ? Math.max(Number(row.waiveOffAmount) || 0, 0) : 0), 0))

/** billLines for "How the total adds up": a discounted food sale shows its menu price, then what came off and any GST on top. */
export function totalLines<T extends ChargeRow>(charges: T[], totalOf: (row: T) => number) {
  const off = foodDiscount(charges)
  if (!off) return billLines(charges, totalOf)
  const before = (row: T) => (foodDiscount([row]) ? Number(row.originalAmount) || 0 : totalOf(row))
  const lines = billLines(charges, before)
  const gst = round2(charges.reduce((sum, row) => sum + totalOf(row) - before(row), 0) + off)
  return [...lines, { label: "Discount", count: 1, amount: -off }, ...(gst ? [{ label: "GST", count: 1, amount: gst }] : [])]
}

/** What each player paid for extra time. Everyone plays until the end, so it is an equal share of the charge. */
export function extraTimeEach<T extends ChargeRow>(charges: T[], totalOf: (row: T) => number, players: number) {
  const extra = charges.filter((row) => norm(row.bookingType) === "extra").reduce((sum, row) => sum + totalOf(row), 0)
  return players > 1 && extra > 0 ? round2(extra / players) : 0
}

/** How much each way of paying covers, discounts taken off; still-owed money is kept apart by its own label. */
export function billPayments<T extends ChargeRow>(charges: T[], totalOf: (row: T) => number) {
  const sums = new Map<string, { label: string; amount: number; due: boolean }>()
  for (const row of charges) {
    const label = paidBy(row), sum = sums.get(label) || { label, amount: 0, due: false }
    sum.amount = round2(sum.amount + totalOf(row))
    sum.due = sum.due || (isPending(row) && totalOf(row) > 0)
    sums.set(label, sum)
  }
  return Array.from(sums.values()).filter((sum) => sum.amount !== 0)
}

const SUMMED = ["amount", "appFeeAmount", "netAmount", "originalAmount", "discountedAmount", "baseAmount", "mealsAmount", "controllerAmount",
  "waiveOffAmount", "taxableAmount", "cgstAmount", "sgstAmount", "igstAmount"] as const

const clock = (stamp: string, billDate: string) => {
  const [date, time] = stamp.split("T"), hours = Number(time.slice(0, 2))
  const text = `${String(hours % 12 || 12).padStart(2, "0")}:${time.slice(3, 5)} ${hours < 12 ? "AM" : "PM"}`
  return date === billDate ? text : `${text}, ${Number(date.slice(8))} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(date.slice(5, 7)) - 1]}`
}

/** Time in and time out of a bill, naming the day when it is not the bill's own day. */
export function playTimes(row: Pick<ChargeRow, "slotDate" | "playStart" | "playEnd">) {
  if (!row.playStart) return { timeIn: "-", timeOut: "-" }
  return { timeIn: clock(row.playStart, row.slotDate), timeOut: row.playEnd ? clock(row.playEnd, row.slotDate) : "Playing now" }
}

/** The same times for the page, in one place: "11:23 PM" to "12:53 AM", "1h 30m". null when nothing was played. */
export function playSpan(row: Pick<ChargeRow, "slotDate" | "playStart" | "playEnd">) {
  if (!row.playStart) return null
  const at = (stamp: string) => clock(stamp, stamp.split("T")[0]).replace(/^0/, "")
  const day = row.playStart.split("T")[0], lastDay = (row.playEnd || row.playStart).split("T")[0]
  const minutes = row.playEnd ? Math.round((Date.parse(`${row.playEnd}Z`) - Date.parse(`${row.playStart}Z`)) / 60000) : 0
  const length = [minutes >= 60 ? `${Math.floor(minutes / 60)}h` : "", minutes % 60 || minutes < 60 ? `${minutes % 60}m` : ""].filter(Boolean).join(" ")
  return {
    start: at(row.playStart),
    end: row.playEnd ? at(row.playEnd) : null,
    length: row.playEnd ? length : "",
    // A night that runs into the bill's own day reads fine without a date; play on another day does not.
    day: row.playEnd && day !== row.slotDate && lastDay !== row.slotDate ? clock(row.playStart, "").split(", ")[1] : "",
  }
}

export type Bill<T> = { key: string; summary: T; charges: T[] }

/** One bill per visit and day, newest first, each with a row that adds its charges up. */
export function groupBills<T extends ChargeRow>(rows: T[], totalOf: (row: T) => number): Bill<T>[] {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const key = `${row.slotDate}|${visitKey(row)}`
    const group = groups.get(key)
    if (group) group.push(row)
    else groups.set(key, [row])
  }
  return Array.from(groups, ([key, charges]) => {
    if (charges.length === 1) return { key, charges, summary: { ...charges[0], label: chargeLabel(charges[0]), modeOfPayment: paidBy(charges[0]) } }
    const sum = (read: (row: T) => number) => round2(charges.reduce((total, row) => total + read(row), 0))
    const paying = charges.filter((row) => totalOf(row) > 0)
    const collectors = unique(charges.map((row) => settlementFields(row).collectedBy))
    const summary = { ...charges[0] } as T & Record<string, unknown>
    for (const field of SUMMED) Object.assign(summary, { [field]: sum((row) => Number((row as Record<string, unknown>)[field] ?? (field === "netAmount" ? row.amount : 0)) || 0) })
    const due = charges.some((row) => isPending(row) && totalOf(row) > 0)
    const settled = paying.some((row) => !isPending(row))
    const played = charges.filter((row) => row.playStart)
    if (played.length) Object.assign(summary, {
      playStart: played.map((row) => row.playStart!).sort()[0],
      playEnd: played.some((row) => !row.playEnd) ? null : played.map((row) => row.playEnd!).sort().at(-1),
    })
    Object.assign(summary, {
      id: key,
      totalWithTax: sum(totalOf),
      hashOwesCafe: sum((row) => row.source === "cafe_wallet" ? 0 : settlementFields(row).hashOwesCafe),
      collectedBy: collectors.length === 1 ? collectors[0] : "cafe",
      label: billLines(charges, totalOf).map((line) => line.label).join(" + ").replace(/ \+ Discount$/, ", with discount"),
      modeOfPayment: unique((paying.length ? paying : charges).map(paidBy)).join(" + "),
      paymentUseCase: unique(charges.map((row) => String((row as Record<string, unknown>).paymentUseCase || ""))).join(", "),
      settlementStatus: due ? (settled ? "part paid" : "pending") : (paying[0] || charges[0]).settlementStatus,
      staffName: unique(charges.map((row) => row.staffName || "")).join(", "),
      bookingId: bookingIds(charges)[0] ?? null,
      shiftStaff: unique(charges.map((row) => row.shiftStaff || "")).join(" and ") || null,
    })
    return { key, charges, summary: summary as T }
  })
}
