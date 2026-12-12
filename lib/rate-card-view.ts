// Read-only views of desk rate cards (Pricing): one line per rule and a comparison
// table across cards at common session lengths. Pure, tested; no API changes.

export type ViewRule = { min_minutes: number; max_minutes: number | null; min_players: number; max_players: number; amount: string; unit_minutes: number; per_player: boolean }
export type ViewCard = { profile: string; definition: { name: string; screen_size_inches: number | null; game_variant: string; controllers_included: boolean; console_ids?: number[]; rules: ViewRule[] }; is_active: boolean; archived: boolean }

const minutesLabel = (m: number) => (m % 60 === 0 && m >= 60 ? `${m / 60}h` : m > 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`)
const rupee = (v: number) => `₹${Number.isInteger(v) ? v.toLocaleString("en-IN") : v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** "31 min – 1h" / "2h and more" */
export function durationRange(rule: Pick<ViewRule, "min_minutes" | "max_minutes">) {
  if (rule.max_minutes == null) return `${minutesLabel(rule.min_minutes)} and more`
  if (rule.min_minutes <= 1) return `Up to ${minutesLabel(rule.max_minutes)}`
  return `${minutesLabel(rule.min_minutes)} – ${minutesLabel(rule.max_minutes)}`
}

/** "₹125 per hour · each player" / "₹70 flat" */
export function rulePrice(rule: Pick<ViewRule, "amount" | "unit_minutes" | "per_player">) {
  const amount = rupee(Number(rule.amount || 0))
  const unit = rule.unit_minutes ? (rule.unit_minutes === 60 ? " per hour" : ` per ${minutesLabel(rule.unit_minutes)}`) : " flat"
  return `${amount}${unit}${rule.per_player ? " · each player" : ""}`
}

export function playersLabel(rule: Pick<ViewRule, "min_players" | "max_players">) {
  if (rule.min_players === rule.max_players) return rule.min_players === 1 ? "1 player" : `${rule.min_players} players`
  return `${rule.min_players}–${rule.max_players} players`
}

export function sortedRules(rules: ViewRule[]) {
  return [...rules].sort((a, b) => a.min_minutes - b.min_minutes || a.min_players - b.min_players)
}

export const COMPARE_MINUTES = [30, 60, 90, 120, 180]

/** Rows = session lengths, columns = cards; each cell is the price for one player (null = no rule). */
export function comparisonTable(cards: ViewCard[], price: (card: ViewCard, minutes: number, players: number) => number | null, minutes = COMPARE_MINUTES) {
  const columns = cards.filter(card => !card.archived)
  return {
    columns,
    rows: minutes.map(m => ({ minutes: m, label: minutesLabel(m), cells: columns.map(card => price(card, m, 1)) })),
  }
}

export const formatRupee = rupee
