// Paying one bill more than one way (part cash, part UPI...), and correcting a saved payment.
// The booking service stores each way as its own transaction. Pure helpers plus the two API calls.
import { BOOKING_URL, DASHBOARD_URL } from "@/src/config/env"
import { creditAuthHeaders } from "@/lib/credit-auth"

export type SplitMode = "cash" | "upi" | "card" | "monthly_credit"
/** `player` and `name` say which squad player paid it. */
export type PaymentPart = { mode: SplitMode; amount: number; player?: number; name?: string }
/** One player of the squad. `position` is their place on the server's player list, `key` stays put while names are typed. */
export type SplitPlayer = { key: string; position: number; name: string; /** Rupees still due for their own play and food, when the server worked it out. */ own?: number }
/** What staff typed: an amount for each way of paying and, for a squad, each player's share. */
export type SplitDraft = Partial<Record<SplitMode, string>> & { squad?: SquadDraft }
export type SquadDraft = {
  /** Split by way of paying instead of by player. */
  byMethod?: boolean
  /** Split the bill equally, even when each player's own amount is known. */
  equally?: boolean
  /** Typed shares by line key. A line without one takes the player's own amount, or an equal part of what is left. */
  amounts?: Record<string, string>
  modes?: Record<string, SplitMode>
  /** Keys of players who pay a second way too. */
  second?: string[]
}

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
export function splitState(draft: SplitDraft, total: number, modes: SplitMode[] = DESK_SPLIT_MODES, players: SplitPlayer[] = []) {
  if (paysByPlayer(draft, players)) return squadState(draft, total, players)
  const typed = modes.map((mode) => ({ mode, value: typedPaise(draft[mode]) }))
  const invalid = typed.some(({ value }) => value === null)
  const leftPaise = paise(total) - typed.reduce((sum, { value }) => sum + (value || 0), 0)
  const parts: PaymentPart[] = typed.filter(({ value }) => value).map(({ mode, value }) => ({ mode, amount: value! / 100 }))
  return { parts, leftPaise, invalid, ok: !invalid && leftPaise === 0 && parts.length > 0 }
}

export const paysByPlayer = (draft: SplitDraft, players: SplitPlayer[] = []) => players.length > 1 && !draft.squad?.byMethod

const secondKey = (key: string) => `${key}+`

/** Everyone's own amount is known, so the split can start from it. */
export const knowsOwn = (players: SplitPlayer[]) => players.length > 1 && players.every((p) => p.own !== undefined) && players.some((p) => p.own! > 0)

/** Whole rupees in place of paise, adding up to `total`; the first ones take the odd rupees and paise. */
function wholeRupees(exact: number[], total: number) {
  const out = exact.map((value) => Math.floor(value / 100 + 1e-6) * 100)
  let spare = total - out.reduce((sum, value) => sum + value, 0)
  for (let i = 0; spare > 0 && out.length; i = (i + 1) % out.length) {
    const extra = Math.min(spare, spare % 100 || 100)
    out[i] += extra; spare -= extra
  }
  return out
}

/** `left` paise over players who each owe `own`. Extra time on top is shared equally; a discount takes the same part off everyone. */
function shareOwn(own: number[], left: number) {
  const sum = own.reduce((a, b) => a + b, 0), more = left - sum
  return wholeRupees(own.map((value) => (more >= 0 ? value + more / own.length : value * left / sum)), left)
}

/** One line per player (and one more for a player paying two ways). Untouched lines take the player's own amount, or share what is left equally. */
export function squadLines(draft: SplitDraft, total: number, players: SplitPlayer[]) {
  const { amounts = {}, modes = {}, second = [], equally } = draft.squad || {}
  const lines = players.flatMap((player) => [
    { player, key: player.key, second: false, mode: modes[player.key] || ("cash" as SplitMode), typed: amounts[player.key] as string | undefined },
    ...(second.includes(player.key) ? [{ player, key: secondKey(player.key), second: true, mode: modes[secondKey(player.key)] || ("upi" as SplitMode), typed: amounts[secondKey(player.key)] ?? "" }] : []),
  ])
  const untouched = lines.filter((line) => line.typed === undefined), open = untouched.length
  const left = Math.max(paise(total) - lines.reduce((sum, line) => sum + (typedPaise(line.typed) || 0), 0), 0)
  if (open && knowsOwn(players) && !equally) {
    const parts = shareOwn(untouched.map((line) => paise(line.player.own!)), left)
    return lines.map((line) => ({ ...line, text: line.typed ?? String(parts[untouched.indexOf(line)] / 100) }))
  }
  // Whole rupees each; the first players take the odd rupees and paise.
  const each = open ? Math.floor(left / open / 100) * 100 : 0
  let spare = left - each * open
  return lines.map((line) => {
    if (line.typed !== undefined) return { ...line, text: line.typed }
    const extra = Math.min(spare, spare % 100 || 100)
    spare -= extra
    return { ...line, text: String((each + extra) / 100) }
  })
}

function squadState(draft: SplitDraft, total: number, players: SplitPlayer[]) {
  const lines = squadLines(draft, total, players).map((line) => ({ ...line, value: typedPaise(line.text) }))
  const invalid = lines.some(({ value }) => value === null)
  const leftPaise = paise(total) - lines.reduce((sum, { value }) => sum + (value || 0), 0)
  const parts: PaymentPart[] = lines.filter(({ value }) => value)
    .map(({ player, mode, value }) => ({ mode, amount: value! / 100, player: player.position, name: player.name }))
  return { parts, leftPaise, invalid, ok: !invalid && leftPaise === 0 && parts.length > 0 }
}

/** Whether part of the split would go on the gamer's credit, before the bill total is known. */
export const draftUsesCredit = (draft: SplitDraft, players: SplitPlayer[] = []) =>
  paysByPlayer(draft, players)
    ? squadLines(draft, 0, players).some((line) => line.mode === "monthly_credit" && line.text !== "" && (line.typed === undefined || Number(line.typed) > 0))
    : Number(draft.monthly_credit || 0) > 0

/** Players as the server will number them: the main person, then everyone with a name, then the rest. */
export function squadPlayers(main: string, members: { id: string; name: string }[]): SplitPlayer[] {
  const named = members.filter((m) => m.name.trim()), order = [...named, ...members.filter((m) => !m.name.trim())]
  return [{ key: "main", position: 1, name: main.trim() || "Player 1" },
    ...members.map((m) => { const position = order.indexOf(m) + 2; return { key: m.id, position, name: m.name.trim() || `Player ${position}` } })]
}

export const rosterPlayers = (players: { position: number; name?: string | null }[]): SplitPlayer[] =>
  players.map(({ position, name }) => ({ key: String(position), position, name: name || `Player ${position}` }))

/** Put saved shares back into the form. Null when they can't be shown there or no longer match the bill. */
export function savedShares(paid: { player: number; mode: string; amount: number }[], players: SplitPlayer[], collected: number): SquadDraft | null {
  if (!paid.length || paise(paid.reduce((sum, p) => sum + p.amount, 0)) !== paise(collected)) return null
  const draft = { amounts: {} as Record<string, string>, modes: {} as Record<string, SplitMode>, second: [] as string[] }
  for (const player of players) {
    const mine = paid.filter((p) => p.player === player.position)
    if (mine.length > 2) return null
    draft.amounts[player.key] = String(mine[0]?.amount ?? 0)
    if (mine[0]) draft.modes[player.key] = mine[0].mode as SplitMode
    if (mine[1]) { draft.second.push(player.key); draft.amounts[secondKey(player.key)] = String(mine[1].amount); draft.modes[secondKey(player.key)] = mine[1].mode as SplitMode }
  }
  return paid.every((p) => players.some((player) => player.position === p.player)) ? draft : null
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
    if (use > 0) taken.push({ ...part, amount: use / 100 })
    if (paise(part.amount) > use) rest.push({ ...part, amount: (paise(part.amount) - use) / 100 })
  }
  return { taken, rest }
}

/** "Cash ₹300 + UPI ₹218" */
export const describeParts = (parts: { mode: string; amount: number }[], fmt: (v: number) => string = rupeeText) =>
  parts.map((p) => `${SPLIT_LABELS[p.mode as SplitMode] || "Pay at cafe"} ${fmt(p.amount)}`).join(" + ")

type ReportRow = {
  id: number | string; source?: string; transactionIds?: number[]; modeOfPayment?: string; paymentUseCase?: string
  bookingType?: string; settlementStatus?: string; sourceChannel?: string; amount?: number
  /** Extra time collected at the desk: what to correct on the dashboard service. */
  collectionId?: number | null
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

/** What Edit payment opens: payments of a booking or sale, or one extra-time collection. */
export type EditTarget = { transactionIds: number[] } | { collectionId: number }

export function editTarget(charges: ReportRow[]): EditTarget | null {
  const transactionIds = charges.flatMap((charge) => editableIds(charge) || [])
  if (transactionIds.length) return { transactionIds }
  const collectionId = charges.find((charge) => charge.collectionId)?.collectionId
  return collectionId ? { collectionId } : null
}

export type PlayerPayment = { player: number; name: string; mode: string; label: string; amount: number }

export type DeskPayment = {
  transaction_ids: number[]; booking_ids: number[]; customer: string
  total: number; discount: number; collected: number
  payments: { mode: string; label: string; amount: number }[]
  /** The squad and who paid what; empty for one player, absent from an older booking service. */
  players?: { position: number; name: string | null }[]
  player_payments?: PlayerPayment[]
  /** Why the discount can't change, when it can't. */
  discount_locked: string | null
  shift_closed: boolean
  history: { by: string; at: string; from: string; to: string; reason: string | null }[]
}

async function call(url: string, init: RequestInit = {}): Promise<DeskPayment> {
  const response = await fetch(url, { ...init, headers: creditAuthHeaders(), cache: "no-store" })
  const data = await response.json().catch(() => null)
  if (response.ok && data?.payment) return data.payment as DeskPayment
  if (data?.demo) throw new Error("This is the demo, so payments can't be edited here.")
  const message = data?.error || data?.message
  // An older booking service has no such address, so its 404 comes without our message.
  if (response.status === 405 || (response.status === 404 && !data?.error)) throw new Error("Editing this payment needs the latest server update. Ask Hash support to update it.")
  if (response.status === 403) throw new Error("Only the owner or a manager can edit a payment.")
  throw new Error(message || "Could not reach the payment. Please retry.")
}

const deskUrl = (vendorId: number) => `${BOOKING_URL}/api/vendor/${vendorId}/desk-payments`
const collectionUrl = (vendorId: number, id: number) => `${DASHBOARD_URL}/api/cafe/${vendorId}/collections/${id}/payment`

export const loadDeskPayment = (vendorId: number, target: EditTarget) =>
  call("collectionId" in target ? collectionUrl(vendorId, target.collectionId) : `${deskUrl(vendorId)}?ids=${target.transactionIds.join(",")}`)

export const saveDeskPayment = (vendorId: number, target: EditTarget, body: { transaction_ids: number[]; payments: PaymentPart[]; discount?: number; expected_collected: number; reason?: string }) =>
  call("collectionId" in target ? collectionUrl(vendorId, target.collectionId) : deskUrl(vendorId), { method: "PUT", body: JSON.stringify(body) })

export type DiscardBill = {
  transaction_ids: number[]; booking_id: number | null; customer: string; amount: number
  /** Why this bill can't be discarded, when it can't. */
  blocked: string | null
  notes: string[]
}

export const DISCARD_REASONS = ["Test entry", "Duplicate entry", "Entered by mistake", "Customer did not play", "Other"] as const

/** The reason that gets recorded, or null while it still has to be given. */
export function discardReason(choice: string, note: string): string | null {
  const text = note.trim().replace(/\s+/g, " ")
  if (!choice) return null
  if (choice === "Other") return text.length >= 3 ? text : null
  return text ? `${choice}: ${text}` : choice
}

/** Rows of the bill that live in the transactions table. The cafe wallet's own records can't be removed. */
export const discardableIds = (charges: ReportRow[]): number[] =>
  Array.from(new Set(charges.flatMap((row) => row.source || typeof row.id !== "number" ? [] : row.transactionIds?.length ? row.transactionIds : [row.id])))

async function discardCall(vendorId: number, query: string, init: RequestInit = {}): Promise<DiscardBill> {
  const response = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/desk-payments/discard${query}`, { ...init, headers: creditAuthHeaders(), cache: "no-store" })
  const data = await response.json().catch(() => null)
  if (response.ok && data?.bill) return data.bill as DiscardBill
  if (data?.demo) throw new Error("This is the demo, so transactions can't be discarded here.")
  if (response.status === 405 || (response.status === 404 && !data?.error)) throw new Error("Discarding needs the latest booking service. Ask Hash support to update it.")
  if (response.status === 403) throw new Error("Only the owner can discard a transaction.")
  throw new Error(data?.error || data?.message || "Could not reach the transaction. Please retry.")
}

export const loadDiscard = (vendorId: number, ids: number[]) => discardCall(vendorId, `?ids=${ids.join(",")}`)

export const discardBill = (vendorId: number, bill: DiscardBill, reason: string) =>
  discardCall(vendorId, "", { method: "POST", body: JSON.stringify({ transaction_ids: bill.transaction_ids, expected_amount: bill.amount, reason }) })

export type DiscardedEntry = {
  id: number; discarded_at: string; discarded_by: string; reason: string | null; booking_id: number | null; customer: string | null
  amount: number; taken_at: string | null; staff: string | null
  items: { name: string; quantity: number }[]
  charges: { id: number; type: string; amount: number; mode: string; use_case: string; status: string; source: string; part: boolean }[]
}
export type DiscardedPage = { items: DiscardedEntry[]; total: number; total_amount: number; page: number; page_size: number }

export async function loadDiscarded(vendorId: number, page: number, search: string, signal?: AbortSignal): Promise<DiscardedPage> {
  const query = new URLSearchParams({ page: String(page), ...(search ? { q: search } : {}) })
  const response = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/desk-payments/discarded?${query}`, { headers: creditAuthHeaders(), cache: "no-store", signal })
  const data = await response.json().catch(() => null)
  if (response.ok && Array.isArray(data?.items)) return data as DiscardedPage
  if (response.status === 405 || (response.status === 404 && !data?.error)) throw new Error("This list needs the latest booking service. Ask Hash support to update it.")
  throw new Error(data?.error || "Could not load the discarded entries. Please retry.")
}

/** Put a discarded bill back in Transactions, as it was. */
export async function restoreDiscarded(vendorId: number, id: number): Promise<void> {
  const response = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/desk-payments/discarded/${id}/restore`, { method: "POST", headers: creditAuthHeaders(), cache: "no-store" })
  const data = await response.json().catch(() => null)
  if (response.ok && data?.success) return
  if (data?.demo) throw new Error("This is the demo, so transactions can't be added back here.")
  if (response.status === 405 || (response.status === 404 && !data?.error)) throw new Error("Adding back needs the latest booking service. Ask Hash support to update it.")
  throw new Error(data?.error || data?.message || "Could not add it back. Please retry.")
}

/** The bill's charges as Transactions rows, so they read the same as they did there. */
export const discardedCharges = (entry: DiscardedEntry) => entry.charges.map((c) => ({
  id: c.id, slotDate: "", slotTime: "", userId: 0, userName: entry.customer || "", bookingId: entry.booking_id,
  amount: c.amount, bookingType: c.type || "", settlementStatus: c.status || "", modeOfPayment: c.mode || "", paymentUseCase: c.use_case || "",
  sourceChannel: c.source || "", splitOf: c.part ? 1 : null,
}))

// Collecting a bill that is still unpaid, from Transactions.
const UNPAID = new Set(["pending", "unpaid", "due"])
/** Not waiting at the desk: on the gamer's credit, or being paid online or with a pass. */
const PAID_ELSEWHERE = new Set(["monthly_credit", "payment_gateway", "gateway", "online", "hash_wallet", "cafe_wallet", "hash_global_pass", "pass",
  "cafe_pass", "global_pass", "cafe_specific_pass", "date_pass", "hour_pass"])
const dueAtDesk = (status: unknown, mode: unknown, useCase: unknown, amount: unknown) =>
  UNPAID.has(norm(status)) && Number(amount) > 0 && !PAID_ELSEWHERE.has(norm(mode)) && !PAID_ELSEWHERE.has(norm(useCase))

/** The booking Collect payment opens, or null. A session still being played is paid when it ends. */
export function collectTarget(charges: (ReportRow & { bookingId?: number | null; playStart?: string | null; playEnd?: string | null })[]): number | null {
  if (charges.some((row) => row.playStart && !row.playEnd)) return null
  const ids = new Set(charges.filter((row) => !row.source && row.bookingId
    && dueAtDesk(row.settlementStatus, row.modeOfPayment, row.paymentUseCase, row.amount)).map((row) => Number(row.bookingId)))
  return ids.size === 1 ? Array.from(ids)[0] : null
}

export type DueLine = { booking_type: string | null; settlement_status: string | null; mode_of_payment: string | null; payment_use_case: string | null; line_total: number }
export type UnpaidBill = { bookingId: number; due: number; types: string[] }

/** What the desk still has to collect on a booking, from its payment summary. */
export function unpaidBill(bookingId: number, lines: DueLine[]): UnpaidBill {
  const open = lines.filter((line) => dueAtDesk(line.settlement_status, line.mode_of_payment, line.payment_use_case, line.line_total))
  const types = Array.from(new Set(open.map((line) => norm(line.booking_type)).filter(Boolean)))
  // The server settles by type, so an unpaid credit or online charge of the same type would be settled along with it.
  if (lines.some((line) => UNPAID.has(norm(line.settlement_status)) && Number(line.line_total) > 0 && !open.includes(line) && types.includes(norm(line.booking_type))))
    throw new Error("Part of this bill is on credit or being paid online, so it can't be collected here.")
  return { bookingId, due: open.reduce((sum, line) => sum + paise(line.line_total), 0) / 100, types }
}

export async function loadUnpaidBill(bookingId: number): Promise<UnpaidBill> {
  const response = await fetch(`${BOOKING_URL}/api/booking/${bookingId}/payment-summary`, { headers: creditAuthHeaders(), cache: "no-store" })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data?.financial_summary) throw new Error("Could not load what is due. Please retry.")
  return unpaidBill(bookingId, data.financial_summary.line_items || [])
}

/** The amounts are always sent: the server refuses them when the bill changed or was paid meanwhile. */
export async function collectBill(bill: UnpaidBill, parts: PaymentPart[], discount: number): Promise<void> {
  const response = await fetch(`${BOOKING_URL}/api/booking/${bill.bookingId}/settle-pending`, { method: "POST", headers: creditAuthHeaders(),
    body: JSON.stringify({ mode_of_payment: parts[0]?.mode, payments: parts, waive_off_amount: discount, booking_types: bill.types }) })
  const data = await response.json().catch(() => null)
  if (data?.demo) throw new Error("This is the demo, so payments can't be collected here.")
  if (!response.ok || !data?.success) throw new Error(data?.message || data?.error || "Could not save. Nothing was collected.")
}
