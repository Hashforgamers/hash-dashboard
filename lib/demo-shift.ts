// Public demo: the cash drawer shift lives in this browser tab (sessionStorage).
// Shift writes never reach a backend in demo mode, so the backend's
// "current shift" read would keep saying "no shift" and bring the Start shift
// screen straight back. These helpers keep the visitor's own shift instead.
import type { CurrentShift, Shift, ShiftCashEntries } from "@/lib/cafe-api"
import { recordDemoWrite } from "@/lib/demo"

type Actor = { id: string; name: string; role?: string | null }
type Store = { shift: Shift | null; last_closed: Shift | null }

const key = (cafeId: string | number) => `hash_demo_shift_v1:${cafeId}`

function read(cafeId: string | number): Store {
  if (typeof window === "undefined") return { shift: null, last_closed: null }
  try {
    return { shift: null, last_closed: null, ...JSON.parse(sessionStorage.getItem(key(cafeId)) || "{}") }
  } catch {
    return { shift: null, last_closed: null }
  }
}

function write(cafeId: string | number, store: Store) {
  sessionStorage.setItem(key(cafeId), JSON.stringify(store))
}

const minutesSince = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))

function withTotals(shift: Shift): Shift {
  const dropped = (shift.cash_drops || []).filter((d) => d.phase === "during").reduce((sum, d) => sum + d.amount, 0)
  return { ...shift, expected_cash: shift.opening_cash - dropped, duration_minutes: minutesSince(shift.opened_at) }
}

export function demoShiftOpen(cafeId: string | number | null | undefined) {
  return Boolean(cafeId && read(cafeId).shift)
}

export function demoCurrentShift(cafeId: string | number, actor: Actor): CurrentShift {
  const store = read(cafeId)
  const shift = store.shift ? withTotals(store.shift) : null
  return { shift, mine: Boolean(shift && shift.actor_id === actor.id), last_closed: store.last_closed, actor }
}

export function demoOpenShift(cafeId: string | number, actor: Actor, openingCash: number, openingNote?: string,
  handover?: { counted_cash: number; note?: string }): Shift {
  const store = read(cafeId)
  const previous = store.shift
  if (previous) {
    store.last_closed = { ...withTotals(previous), closed_at: new Date().toISOString(), counted_cash: handover?.counted_cash ?? null,
      closed_by_id: actor.id, closed_by_name: actor.name, handover_to_name: actor.name, closing_note: handover?.note ?? null }
  }
  const shift: Shift = {
    id: `demo-shift-${Date.now()}`, actor_id: actor.id, actor_name: actor.name, opening_cash: openingCash,
    opened_at: new Date().toISOString(), closed_at: null, expected_cash: openingCash, counted_cash: null, upi_receipts: 0,
    opening_note: openingNote ?? null, handover_from_name: previous?.actor_name ?? null, totals: null, difference: null,
    duration_minutes: 0, cash_drops: [],
  }
  write(cafeId, { ...store, shift })
  recordDemoWrite("POST", `/api/cafe/${cafeId}/shifts/open`, { opening_cash: openingCash })
  return shift
}

/** The demo drawer only ever holds the opening cash, less what was handed to the owner. */
export function demoCashEntries(shift: Shift): ShiftCashEntries {
  const entries = (shift.cash_drops || []).filter((d) => d.phase === "during").map((d, index) => ({
    id: `drop-${index}`, group: "owner" as const, at: d.at, amount: -d.amount, label: "Handed to owner",
    gamer: d.received_by ?? null, booking_id: null, staff: d.by, note: d.note ?? null })).reverse()
  return { shift_id: shift.id, opened_at: shift.opened_at, opening_cash: shift.opening_cash,
    expected_cash: entries.reduce((sum, e) => sum + e.amount, shift.opening_cash), entries }
}

export function demoCloseShift(cafeId: string | number, actor: Actor, countedCash: number, note?: string, cashToOwner?: number): Shift {
  const store = read(cafeId)
  if (!store.shift) throw new Error("There is no open shift to end")
  const open = withTotals(store.shift)
  const closed: Shift = { ...open, closed_at: new Date().toISOString(), counted_cash: countedCash, closing_note: note ?? null,
    closed_by_id: actor.id, closed_by_name: actor.name, cash_to_owner: cashToOwner || 0,
    difference: countedCash - (open.expected_cash ?? open.opening_cash), left_in_drawer: countedCash - (cashToOwner || 0) }
  write(cafeId, { shift: null, last_closed: closed })
  recordDemoWrite("POST", `/api/cafe/${cafeId}/shifts/${open.id}/close`, { counted_cash: countedCash })
  return closed
}

export function demoDropCash(cafeId: string | number, actor: Actor, amount: number, receivedBy?: string, note?: string): Shift {
  const store = read(cafeId)
  if (!store.shift) throw new Error("There is no open shift")
  const shift: Shift = { ...store.shift, cash_drops: [...(store.shift.cash_drops || []),
    { amount, phase: "during", received_by: receivedBy ?? null, note: note ?? null, by: actor.name, at: new Date().toISOString() }] }
  write(cafeId, { ...store, shift })
  recordDemoWrite("POST", `/api/cafe/${cafeId}/shifts/${shift.id}/cash-drops`, { amount })
  return withTotals(shift)
}
