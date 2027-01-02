// Food and extras on a booking, as the screens list them (tested).
export type BookedExtra = { name: string; quantity: number; total: number }

const paise = (value: unknown) => Math.round((Number(value) || 0) * 100)

/**
 * The same item ordered again adds up on one line, in the order first bought.
 * Orders at a different price stay apart, so every line's price is its quantity times one price.
 */
export function groupExtras(meals: BookedExtra[] | null | undefined) {
  const lines = new Map<string, { name: string; quantity: number; total: number; each: number }>()
  for (const meal of meals || []) {
    const quantity = Number(meal.quantity) || 1, name = String(meal.name || "Item").trim()
    const each = Math.round(paise(meal.total) / quantity), key = `${name.toLowerCase()}|${each}`
    const line = lines.get(key) || { name, quantity: 0, total: 0, each: each / 100 }
    line.quantity += quantity
    line.total = (paise(line.total) + paise(meal.total)) / 100
    lines.set(key, line)
  }
  const items = Array.from(lines.values())
  return { items, count: items.reduce((sum, one) => sum + one.quantity, 0), total: items.reduce((sum, one) => sum + paise(one.total), 0) / 100 }
}
