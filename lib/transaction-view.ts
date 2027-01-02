// What the Transactions page shows around its bills: status words, filters, headline
// figures and dates. Money rules stay in transaction-bills and settlement-rules. Pure, unit-tested.
import { settlementFields } from "@/lib/settlement-rules"
import { chargeLabel, visitKey, type ChargeRow } from "@/lib/transaction-bills"

type Row = ChargeRow & { appFeeAmount?: number; paymentUseCase?: string }
export type TransactionFilters = { modeOfPayment: string | null; bookingType: string | null; settlementStatus: string | null }
export const NO_FILTERS: TransactionFilters = { modeOfPayment: null, bookingType: null, settlementStatus: null }

const norm = (value: unknown) => String(value ?? "").trim().toLowerCase()
const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100

/** The server writes "completed" for desk money and "done" for online money. Both are simply paid. */
export function statusOf(status: unknown): { key: string; label: string; tone: "paid" | "owed" | "other" } {
  const value = norm(status)
  if (["completed", "complete", "done", "paid", "settled", "success"].includes(value)) return { key: "paid", label: "Paid", tone: "paid" }
  if (["pending", "due", "unpaid"].includes(value)) return { key: "owed", label: "Not paid", tone: "owed" }
  if (value === "part paid") return { key: "part paid", label: "Part paid", tone: "owed" }
  return { key: value || "unknown", label: value ? value[0].toUpperCase() + value.slice(1).replaceAll("_", " ") : "—", tone: "other" }
}

/** A filter keeps its value in the page link, so older links ("Cash", "Done", "direct") must still match. */
function matchesFilter(row: Row, kind: keyof TransactionFilters, wanted: string | null): boolean {
  if (!norm(wanted)) return true
  const value = norm(wanted)
  if (kind === "settlementStatus") { const { key } = statusOf(row.settlementStatus); return key === value || key === statusOf(wanted).key }
  if (kind === "bookingType") return norm(chargeLabel(row)) === value || norm(row.bookingType) === value
  const { paymentMethod, paymentMethodLabel } = settlementFields(row)
  return [paymentMethod, paymentMethodLabel, row.modeOfPayment].some((one) => norm(one) === value)
}

const KINDS = ["modeOfPayment", "bookingType", "settlementStatus"] as const

export const matchesFilters = (row: Row, filters: TransactionFilters) => KINDS.every((kind) => matchesFilter(row, kind, filters[kind]))

const optionOf: Record<keyof TransactionFilters, (row: Row) => { value: string; label: string }> = {
  modeOfPayment: (row) => { const fields = settlementFields(row); return { value: fields.paymentMethod, label: fields.paymentMethodLabel } },
  bookingType: (row) => ({ value: chargeLabel(row), label: chargeLabel(row) }),
  settlementStatus: (row) => { const status = statusOf(row.settlementStatus); return { value: status.key, label: status.label } },
}

/** Only choices that are in the loaded rows, most used first, so no filter can lead to an empty page by itself. */
export function filterChoices(rows: Row[], kind: keyof TransactionFilters) {
  const found = new Map<string, { value: string; label: string; count: number }>()
  for (const row of rows) {
    const option = optionOf[kind](row), before = found.get(option.value)
    found.set(option.value, before ? { ...before, count: before.count + 1 } : { ...option, count: 1 })
  }
  return Array.from(found.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
}

/** The words for a filter that is on, also when it came from a link and nothing in the range has it. */
export function filterLabel(rows: Row[], kind: keyof TransactionFilters, value: string): string {
  const row = rows.find((one) => matchesFilter(one, kind, value))
  if (row) return optionOf[kind](row).label
  return kind === "settlementStatus" ? (norm(value) === "owed" ? "Not paid" : statusOf(value).label) : value
}

/** Money a gamer put on, or took off, their cafe wallet. It becomes a sale only when they spend it. */
export const isPrepaidMovement = (row: Row) => row.source === "cafe_wallet" && ["wallet_topup", "wallet_refund"].includes(norm(row.bookingType))

export function transactionTotals<T extends Row>(rows: T[], totalOf: (row: T) => number) {
  const sales = rows.filter((row) => !isPrepaidMovement(row))
  const add = (list: T[], read: (row: T) => number) => round2(list.reduce((sum, row) => sum + read(row), 0))
  const gross = add(sales, (row) => Number(row.amount || 0))
  const appFee = add(rows, (row) => Number(row.appFeeAmount || 0))
  const cash = add(sales.filter((row) => settlementFields(row).paymentMethod === "cash" && statusOf(row.settlementStatus).tone !== "owed"), (row) => Number(row.amount || 0))
  const owedByBill = new Map<string, number>()
  for (const row of rows) {
    if (statusOf(row.settlementStatus).tone !== "owed") continue
    const key = `${row.slotDate}|${visitKey(row)}`
    owedByBill.set(key, round2((owedByBill.get(key) || 0) + totalOf(row)))
  }
  const owed = Array.from(owedByBill.values()).filter((amount) => amount > 0)
  return {
    gross, appFee, net: round2(gross - appFee), cash,
    cashShare: gross > 0 ? Math.round((cash / gross) * 100) : null,
    owed: round2(owed.reduce((sum, amount) => sum + amount, 0)), owedBills: owed.length,
    // Two gamers can share a name; their id never matches.
    gamers: new Set(rows.map((row) => row.userId || norm(row.userName))).size,
  }
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const shift = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))

/** "2 Jan", with the year only when it is not this year. */
export function shortDate(date: string, today: string): string {
  if (!isDate(date)) return date
  const [year, month, day] = date.split("-")
  return `${Number(day)} ${MONTHS[Number(month) - 1]}${year === today.slice(0, 4) ? "" : ` ${year}`}`
}

/** "Today, Sat 2 Jan" */
export function dayTitle(date: string, today: string): string {
  if (!isDate(date)) return date
  const named = date === today ? "Today, " : date === shift(today, -1) ? "Yesterday, " : ""
  return `${named}${DAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]} ${shortDate(date, today)}`
}

export function rangePresets(today: string) {
  const monthStart = `${today.slice(0, 8)}01`, lastMonthEnd = shift(monthStart, -1)
  return [
    { label: "Today", from: today, to: today },
    { label: "Yesterday", from: shift(today, -1), to: shift(today, -1) },
    { label: "Last 7 days", from: shift(today, -6), to: today },
    { label: "This month", from: monthStart, to: today },
    { label: "Last month", from: `${lastMonthEnd.slice(0, 8)}01`, to: lastMonthEnd },
  ]
}

export function rangeLabel(from: string, to: string, today: string): string {
  // On the 1st, "This month" is the same dates as "Today"; the first name that fits wins.
  return rangePresets(today).find((one) => one.from === from && one.to === to)?.label
    || (from === to ? shortDate(from, today) : `${shortDate(from, today)} – ${shortDate(to, today)}`)
}

/** Why a picked range cannot be used, or "" when it can. */
export function rangeProblem(from: string, to: string): string {
  if (!isDate(from) || !isDate(to)) return "Pick both dates."
  return from > to ? "The first date is after the last date." : ""
}
