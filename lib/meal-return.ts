// Returning part of an extra order: 5 Coke ordered, 1 handed back.
// hfg-booking takes the returned amount off the unpaid bill (or records a refund when
// it was already paid) and puts the item back in stock. These helpers show the same
// whole-rupee figures on screen and keep the public demo's bill in step.

export type ReturnableLine = {
  id: number;
  menu_item_id?: number;
  quantity: number; // what the customer kept (net)
  unit_price: number;
  total_price: number;
  returned_quantity?: number;
};

export const MAX_RETURN = 99;

// Same rounding as the booking service: paise first, then half up to the rupee.
export function refundFor(unitPrice: unknown, quantity: number): number {
  const paise = Math.round(Number(unitPrice || 0) * 100) * Math.max(0, Math.floor(quantity));
  return Math.floor((paise + 50) / 100);
}

export function remainingOf(line: { quantity?: unknown }): number {
  const n = Math.floor(Number(line?.quantity || 0));
  return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_RETURN) : 0;
}

/** Keeps a chosen quantity between 1 and what is left. */
export function clampReturn(quantity: number, remaining: number): number {
  if (remaining <= 0) return 0;
  const n = Math.floor(Number(quantity) || 0);
  return Math.max(1, Math.min(remaining, n));
}

/** The line after `quantity` more were handed back. */
export function applyLineReturn<T extends ReturnableLine>(lines: T[], lineId: number, quantity: number): T[] {
  return lines.map((line) => {
    if (Number(line.id) !== Number(lineId)) return line;
    const back = Math.min(Math.max(0, Math.floor(quantity)), Number(line.quantity || 0));
    const kept = Number(line.quantity || 0) - back;
    return {
      ...line,
      quantity: kept,
      returned_quantity: Number(line.returned_quantity || 0) + back,
      total_price: Math.round(Number(line.unit_price || 0) * kept * 100) / 100,
    };
  });
}

/** Applies a saved {lineId: qty} map (demo returns) to lines fresh from the server. */
export function mergeLineReturns<T extends ReturnableLine>(lines: T[], returns: Record<string, number>): T[] {
  return Object.entries(returns || {}).reduce((acc, [id, qty]) => applyLineReturn(acc, Number(id), Number(qty)), lines);
}

export type SaleItem = { menu_item_id?: number; name: string; quantity: number; unit_price?: number };

/** Items of a food-only sale with what is still returnable. */
export function saleReturnables(items: SaleItem[], returned: Record<string, number> = {}) {
  const sold = new Map<number, { menu_item_id: number; name: string; quantity: number; unit_price: number }>();
  for (const item of items || []) {
    const id = Number(item.menu_item_id);
    if (!Number.isFinite(id)) continue;
    const entry = sold.get(id) || { menu_item_id: id, name: item.name, quantity: 0, unit_price: Number(item.unit_price || 0) };
    entry.quantity += Number(item.quantity || 0);
    sold.set(id, entry);
  }
  return Array.from(sold.values()).map((item) => ({
    ...item,
    returned: Number(returned[String(item.menu_item_id)] || 0),
    remaining: Math.max(0, item.quantity - Number(returned[String(item.menu_item_id)] || 0)),
  }));
}

/** Refund for a food-only sale: never more than what is still collected. */
export function saleRefund(unitPrice: unknown, quantity: number, total: number, refunded = 0): number {
  return Math.min(refundFor(unitPrice, quantity), Math.max(0, Number(total || 0) - Number(refunded || 0)));
}

export function addReturn(map: Record<string, number>, key: number | string, quantity: number): Record<string, number> {
  return { ...map, [String(key)]: Number(map[String(key)] || 0) + quantity };
}

// ---------------------------------------------------------------- public demo
// Demo writes never reach a server, so the returns are kept for this browser tab.

const demoKey = (kind: "booking" | "sale", id: number | string) => `hash_demo_meal_returns_v1:${kind}:${id}`;

export function demoReturns(kind: "booking" | "sale", id: number | string): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(sessionStorage.getItem(demoKey(kind, id)) || "{}") || {};
  } catch {
    return {};
  }
}

export function saveDemoReturn(kind: "booking" | "sale", id: number | string, key: number | string, quantity: number) {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(demoKey(kind, id), JSON.stringify(addReturn(demoReturns(kind, id), key, quantity)));
  } catch {
    /* storage blocked: the screen still updates until it reloads */
  }
}

export const newReturnKey = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `ret-${Date.now()}-${Math.random().toString(36).slice(2)}`;

// Meals "added" in the demo are kept for this tab too, so a visitor can add a Coke and
// then return it. They get negative ids so they never clash with real lines.
const demoAddedKey = (bookingId: number | string) => `hash_demo_meal_lines_v1:${bookingId}`;

export function demoAddedLines<T>(bookingId: number | string): T[] {
  if (typeof window === "undefined") return [];
  try {
    const rows = JSON.parse(sessionStorage.getItem(demoAddedKey(bookingId)) || "[]");
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

export function saveDemoAddedLines<T>(bookingId: number | string, lines: T[]) {
  if (typeof window === "undefined" || !lines.length) return;
  try {
    sessionStorage.setItem(demoAddedKey(bookingId), JSON.stringify([...demoAddedLines<T>(bookingId), ...lines]));
  } catch {
    /* storage blocked */
  }
}
