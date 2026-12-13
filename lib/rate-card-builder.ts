// Smart builder for desk rate cards: pick a style, type one hourly price, and the
// price lines (rules) are made for you. Pure and tested. It only builds the same
// `rules` array the desk-rates API already takes, so payloads are unchanged.

export type BuilderRule = { min_minutes: number; max_minutes: number | null; min_players: number; max_players: number; amount: string; unit_minutes: number; per_player: boolean }

export type BuilderStyle = "hourly" | "longer_cheaper" | "packages" | "per_player" | "group_cheaper"

export type BuilderSettings = {
  style: BuilderStyle
  /** Price for one hour, one station (or one player for per-player styles). */
  hourly: number
  /** % off for the 2nd tier: 1–2 h sessions, 2-hour package, or groups of 3–4. */
  off1: number
  /** % off for the 3rd tier: 2 h+ sessions, 3-hour package, or groups of 5+. */
  off2: number
}

export const BUILDER_STYLES: { key: BuilderStyle; title: string; hint: string; tiers?: [string, string] }[] = [
  { key: "hourly", title: "Simple hourly", hint: "One price per hour, charged by the minute." },
  { key: "longer_cheaper", title: "Longer = cheaper", hint: "Hourly price drops for longer sessions.", tiers: ["Sessions of 1–2 hours", "Sessions over 2 hours"] },
  { key: "packages", title: "Hour packages", hint: "Fixed price for 1, 2 or 3 hours.", tiers: ["2-hour package", "3-hour package"] },
  { key: "per_player", title: "Per player", hint: "Each player pays the hourly price." },
  { key: "group_cheaper", title: "Groups pay less", hint: "Per player, cheaper for bigger groups.", tiers: ["Groups of 3–4", "Groups of 5 or more"] },
]

/** Suggested discounts that cafes commonly use; owners can change them. */
export const SUGGESTED_OFF: Record<BuilderStyle, [number, number]> = {
  hourly: [0, 0],
  per_player: [0, 0],
  longer_cheaper: [10, 20],
  packages: [10, 15],
  group_cheaper: [10, 20],
}

export const OFF_CHOICES = [0, 5, 10, 15, 20, 25, 30]

/** Friendly money: whole rupees, and to the nearest ₹5 once a price is ₹50 or more. */
export function friendlyPrice(value: number) {
  if (!Number.isFinite(value) || value <= 0) return 0
  return value >= 50 ? Math.round(value / 5) * 5 : Math.round(value)
}

const money = (value: number) => String(friendlyPrice(value))
const clampOff = (pct: number) => Math.max(0, Math.min(90, Number(pct) || 0))
const after = (price: number, pct: number) => price * (1 - clampOff(pct) / 100)
const ANY = { min_players: 1, max_players: 1000 }

/** The price lines for a style. Empty when there is no hourly price yet. */
export function buildRules({ style, hourly, off1, off2 }: BuilderSettings): BuilderRule[] {
  if (!Number.isFinite(hourly) || hourly <= 0) return []
  const line = (changes: Partial<BuilderRule>): BuilderRule => ({ min_minutes: 1, max_minutes: null, ...ANY, amount: money(hourly), unit_minutes: 60, per_player: false, ...changes })
  switch (style) {
    case "per_player":
      return [line({ per_player: true })]
    case "longer_cheaper":
      return [
        line({ max_minutes: 60 }),
        line({ min_minutes: 61, max_minutes: 120, amount: money(after(hourly, off1)) }),
        line({ min_minutes: 121, amount: money(after(hourly, off2)) }),
      ]
    case "packages":
      return [
        line({ max_minutes: 60, unit_minutes: 0 }),
        line({ min_minutes: 61, max_minutes: 120, unit_minutes: 0, amount: money(after(hourly * 2, off1)) }),
        line({ min_minutes: 121, max_minutes: 180, unit_minutes: 0, amount: money(after(hourly * 3, off2)) }),
        // Past 3 hours: keep charging by the hour at the 3-hour package's rate.
        line({ min_minutes: 181, amount: money(after(hourly, off2)) }),
      ]
    case "group_cheaper":
      return [
        line({ per_player: true, min_players: 1, max_players: 2 }),
        line({ per_player: true, min_players: 3, max_players: 4, amount: money(after(hourly, off1)) }),
        line({ per_player: true, min_players: 5, max_players: 1000, amount: money(after(hourly, off2)) }),
      ]
    default:
      return [line({})]
  }
}

const same = (a: BuilderRule[], b: BuilderRule[]) => a.length === b.length && a.every((rule, i) => {
  const other = b[i]
  return rule.min_minutes === other.min_minutes && rule.max_minutes === other.max_minutes && rule.min_players === other.min_players && rule.max_players === other.max_players
    && rule.unit_minutes === other.unit_minutes && rule.per_player === other.per_player && Number(rule.amount) === Number(other.amount)
})

/** Work out which builder style (and settings) made these rules, so editing a card opens the simple view. null = hand-made rules. */
export function detectBuilder(rules: BuilderRule[]): BuilderSettings | null {
  if (!rules.length) return null
  const hourly = Number(rules[0].amount)
  if (!Number.isFinite(hourly) || hourly <= 0) return null
  // Prefer the discount chip that gives this exact (rounded) price, else the nearest whole percent.
  const pct = (price: number, base: number) => OFF_CHOICES.find(off => friendlyPrice(after(base, off)) === price) ?? (base > 0 ? Math.round((1 - price / base) * 100) : 0)
  const candidates: BuilderSettings[] = [
    { style: "hourly", hourly, off1: 0, off2: 0 },
    { style: "per_player", hourly, off1: 0, off2: 0 },
  ]
  if (rules.length === 3) {
    candidates.push({ style: "longer_cheaper", hourly, off1: pct(Number(rules[1].amount), hourly), off2: pct(Number(rules[2].amount), hourly) })
    candidates.push({ style: "group_cheaper", hourly, off1: pct(Number(rules[1].amount), hourly), off2: pct(Number(rules[2].amount), hourly) })
  }
  if (rules.length === 4) candidates.push({ style: "packages", hourly, off1: pct(Number(rules[1].amount), hourly * 2), off2: pct(Number(rules[2].amount), hourly * 3) })
  return candidates.find(settings => same(buildRules(settings), rules)) ?? null
}

/** A name to suggest while the owner hasn't typed one. */
export function suggestedCardName({ screen, game, style, device }: { screen: number | null; game: string; style: BuilderStyle | null; device: string }) {
  if (game.trim()) return game.trim()
  if (screen) return `${screen}″ TV`
  if (style === "group_cheaper") return `${device} groups`
  if (style === "packages") return `${device} packages`
  return `${device} standard`
}

export const PREVIEW_MINUTES = [30, 60, 120, 180]
export const PREVIEW_PLAYERS = [1, 2, 4]

type StationCard = { game_id: number; profile: string; is_active: boolean; archived: boolean; definition: { console_ids?: number[]; screen_size_inches: number | null; game_variant: string } }

/**
 * Rate cards a station can be added to in one tap from the booking panel, best first (at most `limit`).
 * Only on, non-archived cards for this device that don't already include the station, and standard cards
 * unless `includeGameRates`. A card with a TV size only fits a station with that same TV size (the booking
 * service refuses the link otherwise), so it is skipped when the station's size differs or is unknown.
 * Order: same TV size, then "any TV" cards, then the card that already covers the most stations.
 */
export function bestCardsForStation<T extends StationCard>(cards: T[], { gameId, stationId, stationTv, includeGameRates = false, limit = 2 }: { gameId: number; stationId: number; stationTv: number | null; includeGameRates?: boolean; limit?: number }): T[] {
  const rank = (card: T) => card.definition.screen_size_inches ? 0 : 1
  return cards
    .filter(card => card.game_id === gameId && card.is_active !== false && !card.archived)
    .filter(card => includeGameRates || !card.definition.game_variant?.trim())
    .filter(card => !(card.definition.console_ids || []).includes(stationId))
    .filter(card => !card.definition.screen_size_inches || card.definition.screen_size_inches === stationTv)
    .map((card, index) => ({ card, index }))
    .sort((a, b) => rank(a.card) - rank(b.card) || (b.card.definition.console_ids?.length || 0) - (a.card.definition.console_ids?.length || 0) || a.index - b.index)
    .slice(0, Math.max(0, limit))
    .map(item => item.card)
}
