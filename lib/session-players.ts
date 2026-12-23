// Players of a running session and friends who join part-way.
// GET/POST /api/vendor/<v>/bookings/<b>/players, PUT .../players/<position> (hfg-booking).
// The server prices and records; these are the pure helpers the desk screens use (tested).

export type SessionPlayer = { position: number; name: string | null; phone: string | null; is_captain?: boolean }
export type ChargeMode = "whole" | "remaining"
export type JoinPayment = "pay_at_cafe" | "cash" | "upi" | "card" | "monthly_credit"
export type JoinOption = {
  charge_mode: ChargeMode; gaming: number; controllers: number; discount: number; amount: number; minutes: number; from: string; until: string
}
export type JoinQuote = {
  add: number; players_before: number; players_after: number; joined_at: string
  rate: { name: string; price_before: number; price_after: number } | null
  price_missing: string | null; member_discount_percent: number
  options: Partial<Record<ChargeMode, JoinOption>>
}
export type SessionPlayers = {
  booking_id: number; status: string; player_count: number; players: SessionPlayer[]; max_players: number
  can_add: boolean; blocked_reason: string | null; booked_start: string; booked_end: string; quote: JoinQuote | null
}
export type Friend = { id: string; name: string; phone: string }

export const JOIN_PAYMENTS: { value: JoinPayment; label: string }[] = [
  { value: "pay_at_cafe", label: "Pay at end" },
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "card", label: "Card" },
  { value: "monthly_credit", label: "Gamer Credit" },
]

export const PLAYERS_SERVER_OUTDATED = "The booking service needs an update before players can be added here."

export function playersUrl(base: string, vendorId: number | string, bookingId: number | string, position?: number) {
  return `${base}/api/vendor/${vendorId}/bookings/${bookingId}/players${position ? `/${position}` : ""}`
}

/**
 * One entry per player from a live row (squadMembers + squadPlayerCount), so a
 * player nobody named still shows. A merged back-to-back visit uses the part
 * that knows the most names.
 */
export function playersOfRow(row: any, captain?: { name?: string | null; phone?: string | null }): SessionPlayer[] {
  const parts: any[] = Array.isArray(row?.bookings) && row.bookings.length ? row.bookings : row ? [row] : []
  const named = (part: any) => (Array.isArray(part?.squadMembers) ? part.squadMembers : []).filter((m: any) => String(m?.name || "").trim())
  const members: any[] = parts.map(named).sort((a, b) => b.length - a.length)[0] || []
  const count = Math.max(1, ...parts.map(p => Number(p?.squadPlayerCount || p?.squadDetails?.player_count || 1) || 1),
    ...members.map(m => Number(m?.member_position) || 1))
  return Array.from({ length: count }, (_, i) => {
    const member = members.find(m => Number(m?.member_position) === i + 1)
    const own = i === 0 ? captain : undefined
    return {
      position: i + 1, is_captain: i === 0,
      name: String(own?.name || member?.name || (i === 0 ? row?.username || "" : "")).trim() || null,
      phone: String(member?.phone || own?.phone || "").trim() || null,
    }
  })
}

/** "aakash, Rahul" with "+1 not named" counted apart. */
export function playersSummary(players: SessionPlayer[]) {
  const names = players.filter(p => p.name).map(p => p.name as string)
  return { names, unnamed: players.length - names.length, count: players.length }
}

export function phoneProblem(phone: string): string | null {
  const digits = phone.replace(/\D/g, "")
  if (!phone.trim()) return null
  return digits.length >= 10 && digits.length <= 15 ? null : "Enter a 10-digit mobile number, or leave it empty."
}

/** First thing still missing before the friends can be added, or null. */
export function joinProblem(input: {
  friends: Friend[]; mode: ChargeMode | null; quote: JoinQuote | null; customAmount: string
}): string | null {
  if (input.friends.some(f => !f.name.trim())) return "Enter a name for every player who joined."
  for (const f of input.friends) {
    const problem = phoneProblem(f.phone)
    if (problem) return `${f.name.trim()}: ${problem}`
  }
  if (!input.mode) return "Choose whole slot or only the time left."
  if (!input.quote) return "Checking the price…"
  if (!input.quote.options[input.mode]) return "No booked time is left to charge. Extend the session, or charge the whole slot."
  if (input.quote.price_missing && !/^\d{1,6}$/.test(input.customAmount.trim())) return "Enter the amount to charge."
  return null
}

export function joinAmount(quote: JoinQuote | null, mode: ChargeMode | null, customAmount: string): number | null {
  if (!quote || !mode) return null
  if (quote.price_missing) return /^\d{1,6}$/.test(customAmount.trim()) ? Number(customAmount) : null
  return quote.options[mode]?.amount ?? null
}

export function joinBody(input: { friends: Friend[]; mode: ChargeMode; quote: JoinQuote; customAmount: string; payment: JoinPayment; requestId: string }) {
  return {
    players: input.friends.map(f => ({ name: f.name.trim(), phone: f.phone.trim() })),
    charge_mode: input.mode,
    payment: input.payment,
    // The moment the shown price was worked out for, so confirming a minute later charges what staff read out.
    joined_at: input.quote.joined_at,
    request_id: input.requestId,
    ...(input.quote.price_missing ? { amount: Number(input.customAmount) } : { expected_amount: input.quote.options[input.mode]?.amount }),
  }
}

/** "22:59" on the session's own day (or the next, past midnight) as the server's IST time. */
export function joinedAtIso(clock: string, bookedStart: string): string | null {
  const time = /^(\d{2}):(\d{2})$/.exec(clock)
  const start = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(bookedStart)
  if (!time || !start) return null
  if (clock >= start[2]) return `${start[1]}T${clock}:00`
  const next = new Date(`${start[1]}T00:00:00Z`)
  next.setUTCDate(next.getUTCDate() + 1)
  return `${next.toISOString().slice(0, 10)}T${clock}:00`
}

export const clockFromIso = (iso: string | null | undefined) => /T(\d{2}:\d{2})/.exec(iso || "")?.[1] || ""

/** Plain text for a refused request. */
export function playersErrorText(status: number, body: any): string {
  if (status === 404 && !body?.code) return PLAYERS_SERVER_OUTDATED
  return String(body?.message || body?.error || "Could not save the players. Check the connection and try again.")
}
