// Gamers page: fold repeated records of one person into the record staff keep.
import { BOOKING_URL } from "@/src/config/env"
import { creditAuthHeaders } from "@/lib/credit-auth"

export type GamerRow = { id: number; name: string; contact?: string | null; totalSlots: number; totalAmount: number; lastVisit?: string | null }

/** Gamers booked by name alone come back with no contact, or with a made-up one. */
export const hasPhone = (gamer: Pick<GamerRow, "contact">) =>
  /^\+?[\d\s()-]{7,}$/.test(String(gamer.contact || "")) && gamer.contact !== "0000000000"

const nameKey = (name: string) => String(name || "").trim().toLowerCase().replace(/\s+/g, " ")

/** Sets of two or more gamers with the same name and no phone: likely one person booked again and again. */
export function repeatedGamers<T extends GamerRow>(gamers: T[]): T[][] {
  const groups = new Map<string, T[]>()
  for (const gamer of gamers) {
    const key = nameKey(gamer.name)
    if (key && !hasPhone(gamer)) groups.set(key, [...(groups.get(key) || []), gamer])
  }
  return [...groups.values()].filter(group => group.length > 1).sort((a, b) => b.length - a.length)
}

/** The record to keep unless staff say otherwise: one with a phone, then the most sessions, then the oldest. */
export const suggestedKeep = <T extends GamerRow>(gamers: T[]): T | undefined =>
  [...gamers].sort((a, b) => Number(hasPhone(b)) - Number(hasPhone(a)) || b.totalSlots - a.totalSlots || a.id - b.id)[0]

/** Why these can't be combined into `keepId`, or null. The server checks credit, wallets and passes too. */
export function combineProblem(gamers: GamerRow[], keepId: number | null): string | null {
  if (gamers.length < 2) return "Choose at least two records of the same person."
  if (!gamers.some(gamer => gamer.id === keepId)) return "Choose which record to keep."
  if (gamers.filter(hasPhone).length > 1) return "Two of these have their own phone number, so they can't be combined."
  if (gamers.some(gamer => gamer.id !== keepId && hasPhone(gamer))) return "Keep the record that has a phone number."
  return null
}

async function send(vendorId: number, path: string, body: unknown) {
  const response = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/gamers/combine${path}`, {
    method: "POST", headers: creditAuthHeaders(), signal: AbortSignal.timeout(20000), body: JSON.stringify(body),
  })
  const data = await response.json().catch(() => null)
  if (data?.demo) throw new Error("Demo: nothing is saved.")
  if (!response.ok && !data?.error && (response.status === 404 || response.status === 405))
    throw new Error("This needs the latest booking server update, which is not live yet. Nothing was changed.")
  if (!response.ok || !data?.success) throw new Error(data?.error || data?.message || "Could not combine these gamers. Try again.")
  // The Gamers page keeps its list for 5 minutes; drop it so the change shows straight away.
  try { localStorage.removeItem("gamerDataCache"); localStorage.removeItem("gamerStatsCache") } catch { /* storage blocked */ }
  return data
}

export const combineGamers = (vendorId: number, keepId: number, others: number[]): Promise<{ combine_id: number; combined: number }> =>
  send(vendorId, "", { keep_id: keepId, combine_ids: others })
export const undoCombine = (vendorId: number, combineId: number) => send(vendorId, `/${combineId}/undo`, {})
