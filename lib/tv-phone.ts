/** Calls from a gamer's phone after scanning a TV's QR (/play/help, /play/order).
 * No login: the signed token in the link names one TV for a few minutes. */
import { DASHBOARD_URL } from "@/src/config/env"

const ERRORS: Record<string, string> = {
  qr_expired: "This QR has expired. Scan the new one on the TV.",
  invalid_qr: "This link is not complete. Scan the QR on the TV again.",
  rate_limited: "Too many tries. Wait a minute, or ask at the desk.",
  food_ordering_off: "Food ordering is off right now. Please ask at the desk.",
  item_unavailable: "Something in your order just sold out. Check the menu and try again.",
  too_many_open_orders: "Your earlier orders are still waiting at the counter. Please ask at the desk.",
  invalid_items: "Pick at least one item.",
}

export class PhoneError extends Error {
  constructor(message: string, public readonly code: string | null) { super(message); this.name = "PhoneError" }
}

export function phoneErrorText(code: string | null | undefined): string {
  return (code && ERRORS[code]) || "That did not go through. Try again, or ask at the desk."
}

export async function phoneCall<T>(path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${DASHBOARD_URL}/api/public/${path}`, {
      method: body === undefined ? "GET" : "POST", cache: "no-store", signal: AbortSignal.timeout(20000),
      ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    })
  } catch { throw new PhoneError("No connection. Check your internet and try again.", null) }
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) throw new PhoneError(phoneErrorText(data?.code), data?.code ?? null)
  return data as T
}

export type MenuItem = { itemId: number; name: string; description: string | null; price: number; imageUrl: string | null; available: boolean; maxQty: number }
export type Menu = { stationName: string; payment: "ADDED_TO_BILL" | "PAY_AT_DESK"; categories: { name: string; items: MenuItem[] }[] }
export type OrderReceipt = { id: string; total: number; payment: Menu["payment"]; items: { itemId: number; name: string; qty: number; lineTotal: number }[] }

/** Items chosen on the phone. The total is only a preview; the server prices the order. */
export function basket(menu: Menu | null, chosen: Record<number, number>) {
  const lines = (menu?.categories || []).flatMap(c => c.items).filter(i => (chosen[i.itemId] || 0) > 0)
    .map(i => ({ itemId: i.itemId, qty: Math.min(chosen[i.itemId], i.maxQty), price: i.price })).filter(l => l.qty > 0)
  return { items: lines.map(({ itemId, qty }) => ({ itemId, qty })), count: lines.reduce((n, l) => n + l.qty, 0),
    total: Math.round(lines.reduce((n, l) => n + l.qty * l.price, 0) * 100) / 100 }
}
