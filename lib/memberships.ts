// Cafe memberships (e.g. Basic / Pro / Elite) and counter sales of memberships and passes.
// The booking service owns the maths; these helpers only show the same whole-rupee numbers.
import { useEffect, useState } from "react"
import { BOOKING_URL } from "@/src/config/env"
import { creditAuthHeaders } from "@/lib/credit-auth"

export type MembershipPlan = {
  id: number
  name: string
  price: number
  duration_days: number
  pc_discount_percent: number
  console_discount_percent: number
  food_discount_percent: number
  /** % off gaming in the member's birthday month, used when it beats the normal %. 0 = no offer. */
  birthday_discount_percent: number
  free_offpeak_minutes: number
  perks: string[]
  is_featured: boolean
  is_active: boolean
  archived: boolean
  sort_order: number
  revision: number
}

export type PlanDraft = Omit<MembershipPlan, "id" | "is_active" | "archived" | "sort_order" | "revision">

export type MembershipSettings = { offpeak_start: string; offpeak_end: string; offpeak_weekdays_only: boolean }

export type ActiveMembership = {
  id: number
  user_id: number
  plan: Omit<PlanDraft, "is_featured">
  starts_on: string
  ends_on: string
  free_minutes_used: number
  free_minutes_left: number
  customer_name?: string
  customer_phone?: string | null
  birthday_month?: boolean
  /** No birth date known, so the birthday offer can't apply until the desk adds it. */
  dob_missing?: boolean
  member_code?: string | null
}

export type MemberDiscount = {
  free_minutes: number
  free_minutes_value: number
  gaming_discount: number
  food_discount: number
  total: number
  gaming_percent: number
  food_percent: number
  /** The birthday month % is the one being used. */
  birthday?: boolean
}

export type Member = {
  id: number
  user_id: number
  customer_name: string | null
  phone: string | null
  plan_name: string
  starts_on: string
  ends_on: string
  price: number
  mode_of_payment: string
  staff_name: string | null
  status: "active" | "upcoming" | "expired"
  member_code?: string | null
  has_email?: boolean
  birthday?: { day: number; month: number } | null
  birthday_month?: boolean
}

/** Details the desk takes with a sale. The booking service keeps them per cafe. */
export type CustomerDetails = { dob?: string; phone?: string; email?: string }

/** What is already known about a customer, so staff are only asked for what's missing. */
export type SaleCustomer = {
  id: number; name: string; member_code: string | null
  has_dob: boolean; has_phone: boolean; has_email: boolean
  dob: string | null; phone: string | null; email: string | null
}

/** "hm3f9a2c", "HM-3F9A2C" -> "HM-3F9A2C"; null when it isn't a Member ID. */
export function memberCode(value: string): string | null {
  const match = /^HM-?([0-9A-F]{6})$/i.exec(value.replace(/\s/g, ""))
  return match ? `HM-${match[1].toUpperCase()}` : null
}

/** Message for a birth date the booking service would refuse, or null. */
export function dobError(value: string, required: boolean, now = new Date()): string | null {
  if (!value) return required ? "Date of birth is needed for a membership" : null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  const year = match ? Number(match[1]) : 0
  const limit = new Date(now.getFullYear() - 3, now.getMonth(), Math.min(now.getDate(), 28))
  if (!match || year < now.getFullYear() - 100 || new Date(year, Number(match[2]) - 1, Number(match[3])) > limit) return "Check the date of birth"
  return null
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
export const birthdayText = (b: { day: number; month: number }) => `${b.day} ${MONTHS[b.month - 1]}`

export const blankPlan = (): PlanDraft => ({
  name: "", price: 0, duration_days: 30, pc_discount_percent: 0, console_discount_percent: 0,
  food_discount_percent: 0, birthday_discount_percent: 0, free_offpeak_minutes: 0, perks: [], is_featured: false,
})

export const newRequestKey = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`

export async function membershipCall<T>(vendorId: number, path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}${path}`, {
    method, cache: "no-store", headers: creditAuthHeaders(), body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await response.json().catch(() => null)
  if (response.status === 404 && !data?.error) throw new Error("Memberships need the latest booking service update. Nothing was saved.")
  if (!response.ok || data?.success === false) {
    const error = new Error(data?.error || data?.message || `Could not save (error ${response.status}). Try again.`) as Error & { status?: number; code?: string }
    error.status = response.status
    error.code = data?.code
    throw error
  }
  return data as T
}

/** One line a cashier can read out: "10% off PC · 10% off rooms · 10% off food · 30 free off-peak PC min". */
export function planSummary(plan: Pick<PlanDraft, "pc_discount_percent" | "console_discount_percent" | "food_discount_percent" | "free_offpeak_minutes"> & { birthday_discount_percent?: number }) {
  const parts: string[] = []
  if (plan.pc_discount_percent && plan.pc_discount_percent === plan.console_discount_percent) parts.push(`${plan.pc_discount_percent}% off gaming`)
  else {
    if (plan.pc_discount_percent) parts.push(`${plan.pc_discount_percent}% off PC`)
    if (plan.console_discount_percent) parts.push(`${plan.console_discount_percent}% off consoles & rooms`)
  }
  if (plan.food_discount_percent) parts.push(`${plan.food_discount_percent}% off food`)
  if (plan.free_offpeak_minutes) parts.push(`${freeTime(plan.free_offpeak_minutes)} free off-peak PC`)
  if (plan.birthday_discount_percent) parts.push(`${plan.birthday_discount_percent}% off gaming in birthday month`)
  return parts.join(" · ") || "No discounts"
}

export const freeTime = (minutes: number) =>
  minutes % 60 === 0 ? `${minutes / 60} hr` : minutes > 60 ? `${Math.floor(minutes / 60)} hr ${minutes % 60} min` : `${minutes} min`

/** Half-up whole rupees, like the booking service. */
export const percentOf = (amount: number, percent: number) => Math.floor((Math.max(0, amount) * percent + 50) / 100)

/** The member's plan for a customer (by gamer id, phone number or Member ID), or null. */
export function useMembership(vendorId: number | null, who: { userId?: number | null; phone?: string }, date?: string) {
  const [membership, setMembership] = useState<ActiveMembership | null>(null)
  const [loading, setLoading] = useState(false)
  const phoneDigits = (who.phone || "").replace(/\D/g, "")
  const code = memberCode(who.phone || "")
  const key = who.userId ? `user_id=${who.userId}` : code ? `code=${code}` : phoneDigits.length >= 10 ? `phone=${phoneDigits.slice(-10)}` : ""
  useEffect(() => {
    setMembership(null)
    if (!vendorId || !key) return
    let active = true
    setLoading(true)
    const timer = setTimeout(() => {
      membershipCall<{ membership: ActiveMembership | null }>(vendorId, `/memberships/lookup?${key}${date ? `&date=${date}` : ""}`)
        .then(data => { if (active) setMembership(data.membership ?? null) })
        .catch(() => { if (active) setMembership(null) }) // no membership feature yet: bill normally
        .finally(() => { if (active) setLoading(false) })
    }, 250)
    return () => { active = false; clearTimeout(timer) }
  }, [vendorId, key, date])
  return { membership, loading }
}

export type MemberQuoteInput = {
  userId: number | null
  gameId: number
  spans: { start: string; end: string }[]
  gamingNet: number
  mealsTotal: number
}

/** The booking service's member discount for the session on screen (null when not a member). */
export function useMemberQuote(vendorId: number | null, input: MemberQuoteInput, enabled: boolean) {
  const [discount, setDiscount] = useState<MemberDiscount | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const key = enabled && vendorId && input.userId && input.gameId && input.spans.length ? JSON.stringify(input) : ""
  useEffect(() => {
    setDiscount(null); setError("")
    if (!key || !vendorId) { setLoading(false); return }
    let active = true
    setLoading(true)
    const body = JSON.parse(key) as MemberQuoteInput
    const timer = setTimeout(() => {
      membershipCall<{ discount: MemberDiscount | null }>(vendorId, "/memberships/quote", "POST", {
        user_id: body.userId, game_id: body.gameId, spans: body.spans, gaming_net: body.gamingNet, meals_total: body.mealsTotal,
      })
        .then(data => { if (active) setDiscount(data.discount ?? null) })
        .catch(e => { if (active) setError(e instanceof Error ? e.message : "Could not work out the member discount.") })
        .finally(() => { if (active) setLoading(false) })
    }, 300)
    return () => { active = false; clearTimeout(timer) }
  }, [key, vendorId])
  return { discount, loading, error }
}
