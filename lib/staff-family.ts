// Family of the owner or staff: they play, that employee pays from their own pocket.
// The booking service stores whose family it is; these helpers read it and total it per employee.
import { BOOKING_URL } from "@/src/config/env"
import { creditAuthHeaders } from "@/lib/credit-auth"

export type FamilyMember = { id: number; name: string; relation: string; user_id: number }
export type FamilyStaff = { id: number; name: string; role: string; credit_user_id: number | null; family: FamilyMember[] }
export type FamilyDirectory = { available: boolean; staff: FamilyStaff[]; relations: string[] }

/** Whose family is playing on a booking, and whose Gamer credit it can go on. */
export type FamilyTag = { memberId: number; userId: number; name: string; relation: string; staffId: number; staffName: string; creditUserId: number | null }

/** Sent by the transaction report on every charge of a staff family booking. */
export type StaffFamilyCharge = { staffId: number; staffName: string; staffRole?: string; memberName: string; relation: string }

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${BOOKING_URL}/api${path}`, { ...init, headers: creditAuthHeaders(), cache: "no-store" })
  const data = await response.json().catch(() => ({}))
  if (!response.ok || data?.success === false) throw new Error(data?.message || data?.error || "Could not reach the staff family list. Please retry.")
  return data as T
}

export const loadFamilyDirectory = (vendorId: number) => call<FamilyDirectory>(`/vendor/${vendorId}/staff-family`)

export const addFamilyMember = (vendorId: number, staffId: number, name: string, relation: string) =>
  call<{ member_id: number; staff: FamilyStaff[] }>(`/vendor/${vendorId}/staff-family`,
    { method: "POST", body: JSON.stringify({ staff_id: staffId, name, relation }) })

export const removeFamilyMember = (vendorId: number, memberId: number) =>
  call<{ staff: FamilyStaff[] }>(`/vendor/${vendorId}/staff-family/${memberId}`, { method: "DELETE" })

/** End session: bill these bookings to an employee's family, or back to the gamer (null). */
export const setBookingFamily = (vendorId: number, bookingId: number, bookingIds: number[], memberId: number | null) =>
  call<unknown>(`/vendor/${vendorId}/bookings/${bookingId}/staff-family`,
    { method: "PUT", body: JSON.stringify({ member_id: memberId, booking_ids: bookingIds }) })

/** The tag of an existing booking. Null when it is not a staff family booking, or it can't be read. */
export async function bookingFamily(vendorId: number, bookingId: number): Promise<FamilyTag | null> {
  const { family } = await call<{ family: any }>(`/vendor/${vendorId}/bookings/${bookingId}/staff-family`).catch(() => ({ family: null }))
  return family ? {
    memberId: Number(family.member_id), userId: Number(family.user_id), name: family.member_name, relation: family.relation,
    staffId: Number(family.staff_id), staffName: family.staff_name, creditUserId: Number(family.credit_user_id) || null,
  } : null
}

export const familyTag = (staff: FamilyStaff, member: FamilyMember): FamilyTag => ({
  memberId: member.id, userId: member.user_id, name: member.name, relation: member.relation,
  staffId: staff.id, staffName: staff.name, creditUserId: staff.credit_user_id,
})

type Charge = { amount: number; settlementStatus: string; paymentUseCase?: string; modeOfPayment?: string; staffFamily?: StaffFamilyCharge | null }

export type ChargeState = "paid" | "credit" | "due" | "refunded"

/** Paid at the desk, put on the employee's Gamer credit, not collected yet, or given back. */
export function chargeState(row: Charge): ChargeState {
  const status = String(row.settlementStatus || "").toLowerCase()
  if (["refunded", "cancelled", "canceled"].includes(status)) return "refunded"
  const method = `${row.paymentUseCase || ""} ${row.modeOfPayment || ""}`.toLowerCase()
  if (/monthly[_ ]?credit/.test(method)) return "credit"
  return ["done", "completed", "settled", "processed", "paid"].includes(status) ? "paid" : "due"
}

export type EmployeeFamilyTotal<T> = { staffId: number; staffName: string; staffRole?: string; rows: T[]; total: number } & Record<ChargeState, number>

/** Staff family charges grouped by the employee who pays, biggest first. Refunds are not in the total. */
export function familyTotals<T extends Charge>(rows: T[]): EmployeeFamilyTotal<T>[] {
  const groups = new Map<number, EmployeeFamilyTotal<T>>()
  for (const row of rows) {
    const family = row.staffFamily
    if (!family) continue
    let group = groups.get(family.staffId)
    if (!group) groups.set(family.staffId, group = { staffId: family.staffId, staffName: family.staffName, staffRole: family.staffRole, rows: [], total: 0, paid: 0, credit: 0, due: 0, refunded: 0 })
    const amount = Number(row.amount || 0)
    const state = chargeState(row)
    group.rows.push(row)
    group[state] += amount
    if (state !== "refunded") group.total += amount
  }
  return [...groups.values()].sort((a, b) => b.total - a.total)
}
