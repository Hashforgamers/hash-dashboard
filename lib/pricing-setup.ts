// Plain helpers for the Pricing setup screens (prices, offers, group discounts,
// extra controllers, rate cards and console/TV links). Pure and tested; the API
// payloads they help build are unchanged.

/** One readable line from a backend error body: its message plus any listed reasons. */
export function apiErrorText(data: unknown, fallback: string) {
  const body = (data && typeof data === "object" ? data : {}) as { message?: unknown; error?: unknown; errors?: unknown }
  const reasons = Array.isArray(body.errors) ? body.errors.map(String).filter(Boolean) : []
  const head = [body.message, body.error].map(v => (typeof v === "string" ? v.trim() : "")).find(Boolean) || ""
  if (reasons.length) return head && head !== "Validation failed" ? `${head}: ${reasons.join("; ")}` : reasons.join("; ")
  return head || fallback
}

// ---------- Offers ----------

export type OfferStatus = "live" | "scheduled" | "ended" | "off"

/** Where an offer stands right now (the server compares in IST; `now` is a local IST-ish Date). */
export function offerStatus(offer: { is_active?: boolean; start_date: string; start_time: string; end_date: string; end_time: string }, now = new Date()): OfferStatus {
  if (offer.is_active === false) return "off"
  const at = (d: string, t: string) => new Date(`${d}T${String(t || "00:00").slice(0, 5)}:00`)
  const start = at(offer.start_date, offer.start_time)
  const end = at(offer.end_date, offer.end_time)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return "off"
  if (now < start) return "scheduled"
  if (now >= end) return "ended"
  return "live"
}

export const OFFER_STATUS_LABEL: Record<OfferStatus, string> = { live: "Live now", scheduled: "Starts later", ended: "Ended", off: "Turned off" }

const pad = (n: number) => String(n).padStart(2, "0")
export const dateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const timeInput = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

export type OfferWindow = { start_date: string; start_time: string; end_date: string; end_time: string }

/** Ready-made offer windows so nobody types four date/time fields for a normal promotion. */
export function offerPreset(kind: "today" | "week" | "weekend" | "month", now = new Date()): OfferWindow {
  const start = new Date(now)
  start.setSeconds(0, 0)
  start.setMinutes(start.getMinutes() < 30 ? 0 : 30)
  const end = new Date(start)
  if (kind === "today") {
    end.setHours(23, 59, 0, 0)
  } else if (kind === "week") {
    end.setDate(end.getDate() + 7)
    end.setHours(23, 59, 0, 0)
  } else if (kind === "month") {
    end.setDate(end.getDate() + 30)
    end.setHours(23, 59, 0, 0)
  } else {
    // Next Saturday 00:00 (or now, if it is already the weekend) to Sunday 23:59.
    const day = start.getDay()
    if (day !== 6 && day !== 0) {
      start.setDate(start.getDate() + (6 - day))
      start.setHours(0, 0, 0, 0)
    }
    end.setTime(start.getTime())
    end.setDate(end.getDate() + (end.getDay() === 6 ? 1 : 0))
    end.setHours(23, 59, 0, 0)
  }
  return { start_date: dateInput(start), start_time: timeInput(start), end_date: dateInput(end), end_time: timeInput(end) }
}

/** Problems with an offer draft, in the words the owner sees; empty when it can be saved. */
export function offerProblems(form: OfferWindow & { offer_name: string; offered_price: string; available_game_id: string }, basePrice: number | null) {
  const problems: string[] = []
  if (!form.offer_name.trim()) problems.push("Give the offer a name.")
  if (!form.available_game_id) problems.push("Choose the device the offer is for.")
  const price = Number(form.offered_price)
  if (!form.offered_price || !Number.isFinite(price) || price <= 0) problems.push("Enter the offer price per slot.")
  else if (basePrice != null && basePrice > 0 && price > basePrice) problems.push(`Offer price must be ₹${basePrice} or less (the normal price).`)
  if (!form.start_date || !form.start_time || !form.end_date || !form.end_time) problems.push("Choose when the offer starts and ends.")
  else if (new Date(`${form.end_date}T${form.end_time}`) <= new Date(`${form.start_date}T${form.start_time}`)) problems.push("The offer must end after it starts.")
  return problems
}

export const percentOff = (base: number, price: number) => (base > 0 && price >= 0 && price <= base ? Math.round(((base - price) / base) * 100) : 0)

// ---------- Hash app offers ----------

/** App price per slot: whole rupees, rounded down, exactly as the booking service charges it. */
export const appOfferPrice = (base: number, percent: number) => (base > 0 ? Math.max(1, Math.floor((base * (100 - percent)) / 100)) : 0)

/** Problems with an app offer draft, in the words the owner sees; empty when it can be saved. */
export function appOfferProblems(form: OfferWindow & { name: string; percent_off: string }, now = new Date()) {
  const problems: string[] = []
  const percent = Number(form.percent_off)
  if (!Number.isInteger(percent) || percent < 1 || percent > 90) problems.push("Enter a discount from 1 to 90 percent.")
  if (!form.name.trim()) problems.push("Give the offer a name.")
  if (!form.start_date || !form.start_time || !form.end_date || !form.end_time) problems.push("Choose when the offer starts and ends.")
  else {
    const end = new Date(`${form.end_date}T${form.end_time}`)
    if (end <= new Date(`${form.start_date}T${form.start_time}`)) problems.push("The offer must end after it starts.")
    else if (end <= now) problems.push("The offer must end in the future.")
  }
  return problems
}

// ---------- Group (squad) discounts ----------

export type SquadRow = { players: number; discount: number; perPlayer: number; total: number; fullTotal: number }

/** Every group size from 2 to max, each with its discount and the money it means. */
export function squadRows(base: number, rules: Record<string, number>, maxPlayers: number): SquadRow[] {
  const rows: SquadRow[] = []
  const safeBase = Math.max(0, Number(base) || 0)
  for (let players = 2; players <= Math.max(2, maxPlayers); players += 1) {
    const discount = Math.max(0, Math.min(90, Number(rules?.[String(players)] ?? 0) || 0))
    const perPlayer = Math.round(safeBase * (1 - discount / 100) * 100) / 100
    rows.push({ players, discount, perPlayer, total: Math.round(safeBase * players * (1 - discount / 100) * 100) / 100, fullTotal: safeBase * players })
  }
  return rows
}

/** The server needs discounts that never go down as the group grows; name the first row that does. */
export function squadProblem(rows: { players: number; discount: number }[]) {
  for (let i = 1; i < rows.length; i += 1) {
    if (rows[i].discount < rows[i - 1].discount) {
      return { players: rows[i].players, text: `${rows[i].players} players gets less off (${rows[i].discount}%) than ${rows[i - 1].players} players (${rows[i - 1].discount}%). Bigger groups should get the same or more.` }
    }
  }
  return null
}

/** Discount (0–90 %) that makes a whole group pay `total`. */
export function discountForGroupTotal(base: number, players: number, total: number) {
  const full = Math.max(0, base) * Math.max(1, players)
  if (!full) return 0
  const pct = ((full - Math.max(0, Math.min(full, total))) / full) * 100
  return Math.max(0, Math.min(90, Math.round(pct * 100) / 100))
}

// ---------- Extra controllers ----------

/** What a bundle saves compared with buying the controllers one by one. */
export function bundleSaving(base: number, quantity: number, total: number) {
  const full = Math.max(0, base) * Math.max(0, quantity)
  return Math.round((full - Math.max(0, total)) * 100) / 100
}

export function controllerProblems(rule: { base_price: number; tiers: { quantity: number; total_price: number }[] }) {
  const problems: string[] = []
  if (!Number.isFinite(rule.base_price) || rule.base_price < 0) problems.push("Enter a price of ₹0 or more for one extra controller.")
  const seen = new Set<number>()
  for (const tier of rule.tiers) {
    if (!Number.isInteger(tier.quantity) || tier.quantity < 2 || tier.quantity > 64) problems.push("A bundle needs 2 to 64 controllers.")
    else if (seen.has(tier.quantity)) problems.push(`There are two bundles for ${tier.quantity} controllers.`)
    seen.add(tier.quantity)
    if (!Number.isFinite(tier.total_price) || tier.total_price < 0) problems.push("Bundle prices must be ₹0 or more.")
  }
  return [...new Set(problems)]
}

// ---------- Rate cards ----------

export type RuleLike = { min_minutes: number; max_minutes: number | null; min_players: number; max_players: number; amount: string; unit_minutes: number; per_player: boolean }

/** The "per" choice shown for a rule: per hour, per 30 min, flat for the session, or a custom unit. */
export function ruleUnitChoice(unitMinutes: number): "60" | "30" | "15" | "session" | "custom" {
  if (!unitMinutes) return "session"
  if (unitMinutes === 60 || unitMinutes === 30 || unitMinutes === 15) return String(unitMinutes) as "60" | "30" | "15"
  return "custom"
}

/** Pairs of rule numbers (1-based) that cover the same time and player count. */
export function overlappingRules(rules: RuleLike[]) {
  const pairs: [number, number][] = []
  rules.forEach((a, i) => rules.forEach((b, j) => {
    if (j <= i) return
    const time = a.min_minutes <= (b.max_minutes ?? 10080) && b.min_minutes <= (a.max_minutes ?? 10080)
    const players = a.min_players <= b.max_players && b.min_players <= a.max_players
    if (time && players) pairs.push([i + 1, j + 1])
  }))
  return pairs
}

/** Ready-made rule sets for a new rate card. */
export function ruleTemplate(kind: "hourly" | "per_player" | "packages"): RuleLike[] {
  const base = { min_minutes: 1, max_minutes: null, min_players: 1, max_players: 1000, amount: "", unit_minutes: 60, per_player: false }
  if (kind === "per_player") return [{ ...base, per_player: true }]
  if (kind === "packages") return [
    { ...base, max_minutes: 60, unit_minutes: 0 },
    { ...base, min_minutes: 61, max_minutes: 120, unit_minutes: 0 },
    { ...base, min_minutes: 121, unit_minutes: 60 },
  ]
  return [base]
}

// ---------- Console ↔ TV size links ----------

export type LinkConsole = { id: number; name: string; screen_size_inches: number | null }

/** Consoles grouped by TV size (largest first, "no size set" last). */
export function consolesBySize(rows: LinkConsole[]) {
  const groups = new Map<number | null, LinkConsole[]>()
  for (const row of rows) {
    const key = row.screen_size_inches || null
    groups.set(key, [...(groups.get(key) || []), row])
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : b - a))
    .map(([size, consoles]) => ({ size, consoles }))
}

/** Selected consoles that a TV-size choice no longer allows. */
export function mismatchedConsoleIds(rows: LinkConsole[], selected: number[], screen: number | null) {
  if (!screen) return []
  const byId = new Map(rows.map(row => [row.id, row]))
  return selected.filter(id => byId.has(id) && byId.get(id)!.screen_size_inches !== screen)
}
