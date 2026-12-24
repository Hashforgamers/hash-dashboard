// Cart checkout rules, kept pure so the Pay button never sits silently disabled.
import type { ShopAddress, ShopCart } from "./shape"

export type AddressErrors = Partial<Record<keyof ShopAddress | "email", string>>

/** Same rules the form and the server enforce (checkout.prepare), with plain messages. */
export function validateAddress(a: ShopAddress, email: string): AddressErrors {
  const e: AddressErrors = {}
  if (!a.first_name.trim()) e.first_name = "Enter the receiver's name"
  if (a.address_1.trim().length < 4) e.address_1 = "Enter the street address"
  if (!a.city.trim()) e.city = "Enter the city"
  if (!a.province.trim()) e.province = "Enter the state"
  if (!/^[1-9][0-9]{5}$/.test(a.postal_code.trim())) e.postal_code = "6-digit PIN code"
  if (!/^\+?[0-9]{8,15}$/.test(a.phone.replace(/[\s-]/g, ""))) e.phone = "Enter a valid phone number"
  if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(email.trim())) e.email = "Enter an email for the receipt"
  return e
}

/** The cart already has a delivery address with delivery priced (server state, survives reloads). */
export function addressReady(cart: Pick<ShopCart, "shippingAddress" | "hasShippingMethod"> | null | undefined) {
  return !!cart?.shippingAddress?.address_1 && !!cart?.hasShippingMethod
}

/** Units of an item's product still needed to reach its minimum order; all variants count together. */
export function belowMinimum(items: Pick<ShopCart["items"][number], "productId" | "quantity" | "minQty">[], item: { productId: string; minQty: number }) {
  const have = items.reduce((n, i) => n + (i.productId === item.productId ? i.quantity : 0), 0)
  return Math.max(0, (item.minQty || 1) - have)
}

export type PayStep = "cart" | "address" | "pay"
export type PayButton = { enabled: boolean; label: string; reason: "" | "minimum" | "address" | "editing" | "repricing" | "busy" | "empty"; step: PayStep }

/**
 * What the Pay button says and does. Disabled states say why in the button itself;
 * "address"/"editing" send staff to the address card.
 */
export function payButton(input: {
  cart: Pick<ShopCart, "items" | "total" | "shippingAddress" | "hasShippingMethod"> | null | undefined
  editing: boolean
  busy: "" | "prepare" | "pay" | "complete" | "item"
  formatTotal: (n: number) => string
}): PayButton {
  const { cart, editing, busy, formatTotal } = input
  if (!cart || cart.items.length === 0) return { enabled: false, label: "Cart is empty", reason: "empty", step: "cart" }
  if (busy === "pay") return { enabled: false, label: "Opening payment…", reason: "busy", step: "pay" }
  if (busy === "complete") return { enabled: false, label: "Confirming payment…", reason: "busy", step: "pay" }
  if (busy === "prepare" || busy === "item") return { enabled: false, label: "Updating delivery…", reason: "repricing", step: "address" }
  if (cart.items.some((i) => belowMinimum(cart.items, i) > 0)) return { enabled: false, label: "Below minimum order", reason: "minimum", step: "cart" }
  if (!addressReady(cart)) return { enabled: false, label: editing ? "Save address to pay" : "Add delivery address to pay", reason: editing ? "editing" : "address", step: "address" }
  if (editing) return { enabled: false, label: "Save address to pay", reason: "editing", step: "address" }
  return { enabled: true, label: `Pay ${formatTotal(cart.total)}`, reason: "", step: "pay" }
}

/** "Free" / ₹ amount once delivery is priced; a prompt before. */
export function deliveryLabel(cart: Pick<ShopCart, "shipping" | "shippingAddress" | "hasShippingMethod">, formatAmount: (n: number) => string) {
  if (!addressReady(cart)) return "Add address to calculate"
  return cart.shipping > 0 ? formatAmount(cart.shipping) : "Free"
}

export function addressLines(a: ShopAddress) {
  const name = [a.first_name, a.last_name].filter(Boolean).join(" ")
  return [
    [name, a.company].filter(Boolean).join(" · "),
    [a.address_1, a.address_2].filter(Boolean).join(", "),
    [a.city, a.province, a.postal_code].filter(Boolean).join(", "),
    a.phone,
  ].filter(Boolean)
}
