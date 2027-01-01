// One or two players leave while the rest play on (hfg-booking: services/player_checkout.py).
// The server works out what they owe; these are the pure helpers the dialog uses (tested).
import { rupeeText, splitState, type PaymentPart, type SplitDraft, type SplitPlayer } from "@/lib/split-payment"
import type { Visit, VisitPlayer } from "@/lib/visit-breakdown"

export type CheckoutQuote = {
  left_at: string; booked_start: string; booked_end: string
  /** Extra time the whole group played up to then and that is not on the bill yet. */
  extra_time: { amount: number; minutes: number; can_round_off: boolean } | null
  players: { position: number; name: string | null; amount: number; food: number; due: number; paying_for: { position: number; amount: number }[] }[]
  /** Whole rupees to collect from them together. */
  total: number
  staying: { position: number; name: string | null }[]
}
export type PayWith = "cash" | "upi" | "card" | "split" | "friend"

export const PAY_CHOICES: { value: PayWith; label: string }[] = [
  { value: "cash", label: "Cash" }, { value: "upi", label: "UPI" }, { value: "card", label: "Card" },
  { value: "split", label: "Split" }, { value: "friend", label: "A friend pays" },
]

export const checkoutUrl = (base: string, vendorId: number | string, bookingId: number | string, position?: number) =>
  `${base}/api/vendor/${vendorId}/bookings/${bookingId}/players/${position ? `${position}/` : ""}checkout`

export const playerName = (player: { position: number; name?: string | null } | undefined, position?: number) =>
  player?.name || `Player ${player?.position ?? position}`

/** "Abhay", "Abhay and Panav", "Abhay, Panav and Jeel" */
export function nameList(names: string[]) {
  return names.length < 2 ? names[0] || "" : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
}

export const stillPlaying = (visit: Visit | null | undefined) => (visit?.players || []).filter((p) => p.state === "playing")

/** Somebody can leave only while at least one other person plays on. */
export const canCheckOutPlayers = (visit: Visit | null | undefined) => visit?.state === "playing" && stillPlaying(visit).length > 1

/** "4 playing, 1 left" once someone has checked out, else "5 players". */
export function headCount(total: number, visit: Visit | null | undefined) {
  const left = visit?.players.filter((p) => p.left_early).length || 0
  if (left && visit?.state === "playing") return `${total - left} playing, ${left} left`
  return total === 1 ? "1 player" : `${total} players`
}

/** What to say beside a player's price: who pays for them, or whom they pay for. */
export function payNote(player: VisitPlayer, visit: Visit): string {
  const name = (position: number) => playerName(visit.players.find((p) => p.position === position), position)
  if (player.paying_for?.length) return player.paying_for.map((one) => `+ ${rupeeText(Math.round(one.amount))} for ${name(one.position)}`).join(", ")
  if (player.left_early) return player.paid_by ? `${name(player.paid_by)} pays` : player.due ? "" : "Paid"
  return ""
}

/** Everyone who still owes something: a player who left and paid is not asked again. */
export function payingPlayers(roster: SplitPlayer[], visit: Visit | null): SplitPlayer[] {
  if (!visit) return roster
  return roster.flatMap((player) => {
    const found = visit.players.find((one) => one.position === player.position)
    return found?.left_early && !found.due ? [] : [{ ...player, own: found?.due }]
  })
}

/** First thing still missing before they can be checked out, or null. */
export function checkoutProblem(input: { chosen: number[]; quote: CheckoutQuote | null; pay: PayWith | null; friend: number | null; split: SplitDraft }): string | null {
  if (!input.chosen.length) return "Choose who is leaving."
  if (!input.quote) return "Checking the amount…"
  if (!input.quote.total) return null
  if (!input.pay) return "Choose how they pay, or that a friend pays."
  if (input.pay === "friend" && !input.friend) return "Choose who pays for them."
  if (input.pay === "split" && !splitState(input.split, input.quote.total).ok) return "Enter how much was paid each way."
  return null
}

export function checkoutBody(input: { chosen: number[]; quote: CheckoutQuote; pay: PayWith | null; friend: number | null; split: SplitDraft; roundOff: boolean; requestId: string }) {
  const { quote, pay, chosen } = input
  const parts: PaymentPart[] = pay === "split" ? splitState(input.split, quote.total).parts
    : pay && pay !== "friend" ? [{ mode: pay, amount: quote.total }] : []
  return {
    players: chosen, left_at: quote.left_at, expected_total: quote.total, request_id: input.requestId,
    ...(input.roundOff ? { round_off: true } : {}),
    ...(!quote.total ? {} : pay === "friend" ? { paid_by: input.friend }
      : { payments: parts.map((part) => ({ ...part, player: chosen[0], ...(quote.players[0]?.name ? { name: quote.players[0].name } : {}) })) }),
  }
}
