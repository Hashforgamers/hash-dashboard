// Food and drinks sold at the desk without a gaming session.
// The booking service prices the bill again; these helpers show the same
// whole-rupee total on screen before the desk confirms.

// Bills at the desk are whole rupees with no paise.
export const inr = (value: unknown): string => {
  const n = Number(value);
  return `₹${(Number.isFinite(n) ? Math.round(n) : 0).toLocaleString("en-IN")}`;
};

export type MenuItem = {
  id: number;
  name: string;
  price: number;
  stock_quantity?: number | null;
  stock_unit?: string;
};

export type CartLine = { item: MenuItem; quantity: number };

export const MAX_QUANTITY = 99;

export function setQuantity(cart: CartLine[], item: MenuItem, quantity: number): CartLine[] {
  const limit = item.stock_quantity == null ? MAX_QUANTITY : Math.min(MAX_QUANTITY, Math.max(0, item.stock_quantity));
  const next = Math.max(0, Math.min(limit, Math.floor(quantity)));
  const rest = cart.filter((line) => line.item.id !== item.id);
  if (next === 0) return rest;
  const index = cart.findIndex((line) => line.item.id === item.id);
  const line = { item, quantity: next };
  if (index < 0) return [...rest, line];
  const copy = [...cart];
  copy[index] = line;
  return copy;
}

export function quantityOf(cart: CartLine[], itemId: number): number {
  return cart.find((line) => line.item.id === itemId)?.quantity ?? 0;
}

// Sum in paise first so 89.5 x 2 is exactly 179, then round half up to the rupee.
export function cartSubtotal(cart: CartLine[]): number {
  const paise = cart.reduce((sum, line) => sum + Math.round(Number(line.item.price || 0) * 100) * line.quantity, 0);
  return Math.floor((paise + 50) / 100);
}

// A discount is whole rupees and never more than the bill. Returns null when invalid.
export function parseDiscount(raw: string, subtotal: number): number | null {
  const value = raw.trim();
  if (!value) return 0;
  if (!/^\d+$/.test(value)) return null;
  const amount = Number(value);
  return amount <= subtotal ? amount : null;
}

// The phone to save with a sale. Customer details are optional, so an unfinished
// number is left out instead of stopping the sale.
export function salePhone(raw: string): string | undefined {
  return raw.replace(/\D/g, "").length >= 10 ? raw.trim() : undefined;
}

export function saleSummary(items: { name: string; quantity: number }[]): string {
  return items.map((item) => `${item.quantity}× ${item.name}`).join(", ");
}
