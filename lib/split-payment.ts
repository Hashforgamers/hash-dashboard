// Paying one bill more than one way (part cash, part UPI...), and correcting a saved payment.
// The booking service stores each way as its own transaction. Pure helpers plus the two API calls.
import { BOOKING_URL } from "@/src/config/env"
import { creditAuthHeaders } from "@/lib/credit-auth"

export type SplitMode = "cash" | "upi" | "card" | "monthly_credit"
export type PaymentPart = { mode: SplitMode; amount: number }
/** What staff typed for each way of paying. */
export type SplitDraft = Partial<Record<SplitMode, string>>

export const SPLIT_LABELS: Record<SplitMode, string> = { cash: "Cash", upi: "UPI", card: "Card", monthly_credit: "Credit" }
export const DESK_SPLIT_MODES: SplitMode[] = ["cash", "upi", "card"]

const paise = (rupees: number) => Math.round(Number(rupees || 0) * 100)

/** ₹518, or ₹518.50 when there are paise. */
export const rupeeText = (value: number) =>
  `₹${Number(value || 0).toLocaleString("en-IN", paise(value) % 100 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 })}`

/** Typed rupees as paise. Empty is 0; anything that is not an amount is null. */
export function typedPaise(text: string | undefined): number | null {
  const value = (text || "").trim()
  if (!value) return 0
  return /^\d{1,7}(\.\d{1,2})?$/.test(value) ? paise(Number(value)) : null
}

/** Where the typed amounts stand against the bill. `leftPaise` is negative when too much is typed. */
export function splitState(draft: SplitDraft, total: number, modes: SplitMode[] = DESK_SPLIT_MODES) {
  const typed = modes.map((mode) => ({ mode, value: typedPaise(draft[mode]) }))
  const invalid = typed.some(({ value }) => value === null)
  const leftPaise = paise(total) - typed.reduce((sum, { value }) => sum + (value || 0), 0)
  const parts: PaymentPart[] = typed.filter(({ value }) => value).map(({ mode, value }) => ({ mode, amount: value! / 100 }))
  return { parts, leftPaise, invalid, ok: !invalid && leftPaise === 0 && parts.length > 0 }
}

/** Put what is still missing on one way of paying. */
export function fillRest(draft: SplitDraft, mode: SplitMode, total: number, modes: SplitMode[] = DESK_SPLIT_MODES): SplitDraft {
  const others = modes.filter((m) => m !== mode).reduce((sum, m) => sum + (typedPaise(draft[m]) || 0), 0)
  return { ...draft, [mode]: String(Math.max(paise(total) - others, 0) / 100) }
}

/** Take one booking's share from the parts, in order, when several bookings are paid together. */
export function takeParts(parts: PaymentPart[], due: number): { taken: PaymentPart[]; rest: PaymentPart[] } {
  let need = paise(due)
  const taken: PaymentPart[] = [], rest: PaymentPart[] = []
  for (const part of parts) {
    const use = Math.min(need, paise(part.amount))
    need -= use
    if (use > 0) taken.push({ mode: part.mode, amount: use / 100 })
    if (paise(part.amount) > use) rest.push({ mode: part.mode, amount: (paise(part.amount) - use) / 100 })
  }
  return { taken, rest }
}

/** "Cash ₹300 + UPI ₹218" */
export const describeParts = (parts: { mode: string; amount: number }[], fmt: (v: number) => string = rupeeText) =>
  parts.map((p) => `${SPLIT_LABELS[p.mode as SplitMode] || "Pay at cafe"} ${fmt(p.amount)}`).join(" + ")

type ReportRow = {
  id: number | string; source?: string; transactionIds?: number[]; modeOfPayment?: string; paymentUseCase?: string
  bookingType?: string; settlementStatus?: string; sourceChannel?: string; amount?: number
}
const EDITABLE_MODES = new Set(["cash", "upi", "card", "pay_at_cafe"])
const NOT_PAYMENTS = new Set(["refund", "credit", "meal_return", "no_show_refund", "no_show_writeoff", "cancellation_fee",
  "early_release_refund", "early_release_credit"])
const norm = (value: unknown) => String(value ?? "").trim().toLowerCase()

/** Money the cafe took at its desk can be corrected; online, wallet, pass and credit rows can't. Same rule as the server. */
export function editableIds(row: ReportRow): number[] | null {
  if (row.source || typeof row.id !== "number") return null
  if (!["completed", "done", "settled", "paid"].includes(norm(row.settlementStatus))) return null
  if (!EDITABLE_MODES.has(norm(row.modeOfPayment)) || (norm(row.paymentUseCase) && !EDITABLE_MODES.has(norm(row.paymentUseCase)))) return null
  if (NOT_PAYMENTS.has(norm(row.bookingType)) || norm(row.sourceChannel) === "excel_import") return null
  return row.transactionIds?.length ? row.transactionIds : [row.id]
}

export type DeskPayment = {
  transaction_ids: number[]; booking_ids: number[]; customer: string
  total: number; discount: number; collected: number
  payments: { mode: string; label: string; amount: number }[]
  /** Why the discount can't change, when it can't. */
  discount_locked: string | null
  shift_closed: boolean
  history: { by: string; at: string; from: string; to: string; reason: string | null }[]
}

async function call(vendorId: number, query: string, init: RequestInit = {}): Promise<DeskPayment> {
  const response = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/desk-payments${query}`, { ...init, headers: creditAuthHeaders(), cache: "no-store" })
  const data = await response.json().catch(() => null)
  if (response.ok && data?.payment) return data.payment as DeskPayment
  if (data?.demo) throw new Error("This is the demo, so payments can't be edited here.")
  const message = data?.error || data?.message
  // An older booking service has no such address, so its 404 comes without our message.
  if (response.status === 405 || (response.status === 404 && !data?.error)) throw new Error("Editing payments needs the latest booking service. Ask Hash support to update it.")
  if (response.status === 403) throw new Error("Only the owner or a manager can edit a payment.")
  throw new Error(message || "Could not reach the payment. Please retry.")
}

export const loadDeskPayment = (vendorId: number, ids: number[]) => call(vendorId, `?ids=${ids.join(",")}`)

export const saveDeskPayment = (vendorId: number, body: { transaction_ids: number[]; payments: PaymentPart[]; discount?: number; expected_collected: number; reason?: string }) =>
  call(vendorId, "", { method: "PUT", body: JSON.stringify(body) })
