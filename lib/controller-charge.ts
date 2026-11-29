// Extra controller charging, same rule as the booking service (hfg-booking
// services/controller_charge.py): per session (default) or per hour of the session in
// 30-minute blocks; tier offers apply to the price of one charge. Pure, tested.

export type ChargeMode = "per_session" | "per_hour"
export const BLOCK_MINUTES = 30

export const normalizeChargeMode = (value: unknown): ChargeMode => (value === "per_hour" ? "per_hour" : "per_session")

/** Hours billed for a session: whole 30-minute blocks, at least one; unknown = 1 hour. */
export function billableHours(minutes: number | null | undefined) {
  const m = minutes == null ? 60 : Math.max(1, Math.round(minutes))
  return (Math.ceil(m / BLOCK_MINUTES) * BLOCK_MINUTES) / 60
}

/** Cheapest combination of single controllers and tier bundles (the booking service's rule). */
export function controllerBundleTotal(base: number, tiers: { quantity: number; total_price: number }[], quantity: number) {
  if (quantity <= 0) return 0
  const clean = tiers.map(t => ({ q: Number(t.quantity), p: Number(t.total_price) })).filter(t => t.q >= 2)
  const dp = [0]
  for (let i = 1; i <= quantity; i += 1) {
    dp[i] = Math.min(dp[i - 1] + Number(base || 0), ...clean.filter(t => t.q <= i).map(t => dp[i - t.q] + t.p))
  }
  return Math.round(dp[quantity] * 100) / 100
}

export function controllerCharge(input: { base: number; tiers: { quantity: number; total_price: number }[]; quantity: number; mode: ChargeMode; minutes: number | null }) {
  const once = controllerBundleTotal(input.base, input.tiers, input.quantity)
  const total = input.mode === "per_hour" ? once * billableHours(input.minutes) : once
  return Math.round(total * 100) / 100
}

/** "Extra controllers × 2 · 2h" (per hour) or "Extra controllers × 2" (per session). */
export function controllerLineLabel(quantity: number, mode: ChargeMode, minutes: number | null, duration: (m: number) => string) {
  const what = `Extra controller${quantity > 1 ? `s × ${quantity}` : ""}`
  return mode === "per_hour" ? `${what} · ${duration(billableHours(minutes) * 60)}` : what
}

/** The pricing entry for a console type: by its game id first, then by key (the service keys PlayStation as "playstation"). */
export function controllerPricingEntry(pricing: Record<string, any> | null | undefined, gameId: number | null, key: string | null) {
  const entries = Object.values(pricing || {}) as any[]
  const byGame = gameId ? entries.find(e => Number(e?.available_game_id) === Number(gameId)) : undefined
  if (byGame) return byGame
  if (!key) return undefined
  const aliases = key === "ps5" ? ["ps5", "playstation", "ps", "ps4"] : [key]
  for (const a of aliases) if (pricing?.[a]) return pricing[a]
  return undefined
}
