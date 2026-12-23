// Front Desk "Add gamer": save someone who isn't playing now. No booking, no charge.
import { BOOKING_URL } from "@/src/config/env"
import { creditAuthHeaders } from "@/lib/credit-auth"
import { emailError, nameError, phoneError } from "@/lib/validation"

export type NewGamer = { name: string; phone: string; email: string }
export type SavedGamer = { id: number; name: string; phone: string }

export function gamerProblems(form: NewGamer) {
  return {
    name: nameError(form.name, { max: 80 }),
    phone: phoneError(form.phone),
    email: emailError(form.email, { required: false }),
  }
}

/** What staff read after saving. The name can differ from what they typed: the number may already have a Hash account. */
export function savedMessage(typed: string, result: { already_added?: boolean; created?: boolean; gamer: SavedGamer }): string {
  const { name } = result.gamer
  if (result.already_added) return `${name} is already in your gamers.`
  if (!result.created && name.trim().toLowerCase() !== typed.trim().replace(/\s+/g, " ").toLowerCase())
    return `Added ${name}. This number already has a Hash account under that name.`
  return `${name} is added to your gamers.`
}

export async function addGamer(vendorId: number, form: NewGamer): Promise<string> {
  const response = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/gamers`, {
    method: "POST", headers: creditAuthHeaders(), signal: AbortSignal.timeout(20000),
    body: JSON.stringify({ name: form.name.trim(), phone: form.phone.trim(), email: form.email.trim() || undefined }),
  })
  const data = await response.json().catch(() => null)
  if (data?.demo) return "Demo: nothing is saved."
  if (response.status === 404 || response.status === 405) throw new Error("This needs the latest booking server update, which is not live yet. Nothing was saved.")
  if (!response.ok || !data?.gamer) throw new Error(data?.error || data?.message || "Could not save the gamer. Try again.")
  // The Gamers page keeps its list for 5 minutes; drop it so the new gamer shows straight away.
  try { localStorage.removeItem("gamerDataCache"); localStorage.removeItem("gamerStatsCache") } catch { /* storage blocked */ }
  return savedMessage(form.name, data)
}
