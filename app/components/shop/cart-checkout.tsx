"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { CheckCircle2, Loader2, Lock, MapPin, Minus, Package, Pencil, Plus, ShieldCheck, ShoppingCart, Store, Trash2, Truck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { shopCall } from "@/lib/shop/client"
import { addressComplete, addressFromBuyer, type SavedAddress, type ShopAddress, type ShopCart } from "@/lib/shop/shape"
import { loadRazorpayScript } from "@/lib/razorpay"
import { rupees } from "./shop-utils"

const EMPTY: ShopAddress = { first_name: "", last_name: "", company: "", address_1: "", address_2: "", city: "", province: "", postal_code: "", phone: "" }
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
// Plain panels: the shared card class stretches to full height inside the workspace shell.
const PANEL = "rounded-xl border border-border bg-card"

type Checkout = { key: string; orderId: string; amount: number; currency: string; name: string; description: string; prefill: Record<string, string> }
type Delivery = { payer: string; amount: number; vendorName: string }
type Choice = { id: string; label: string; address: ShopAddress }

function payWithRazorpay(checkout: Checkout): Promise<"paid" | "dismissed"> {
  return new Promise((resolve) => {
    let settled = false
    const done = (v: "paid" | "dismissed") => { if (!settled) { settled = true; resolve(v) } }
    const rzp = new window.Razorpay({
      key: checkout.key,
      order_id: checkout.orderId,
      amount: checkout.amount,
      currency: checkout.currency || "INR",
      name: checkout.name,
      description: checkout.description,
      prefill: checkout.prefill,
      retry: { enabled: true, max_count: 3 },
      modal: { confirm_close: true, ondismiss: () => done("dismissed") },
      handler: () => done("paid"),
    })
    rzp.open()
  })
}

const sameAddress = (a: ShopAddress, b: ShopAddress) =>
  a.address_1.trim().toLowerCase() === b.address_1.trim().toLowerCase() && a.postal_code.trim() === b.postal_code.trim() && a.first_name.trim().toLowerCase() === b.first_name.trim().toLowerCase()

const addressLines = (a: ShopAddress) => [
  [a.first_name, a.last_name].filter(Boolean).join(" ") + (a.company ? `, ${a.company}` : ""),
  [a.address_1, a.address_2].filter(Boolean).join(", "),
  [a.city, a.province, a.postal_code].filter(Boolean).join(", "),
]

type Props = {
  cart: ShopCart | null | undefined
  cartId: string
  sellers?: Record<string, string>
  onCart: (cart: ShopCart | null, cartId: string | null) => void
  onBrowse: () => void
  onOrdered: (orderId: string) => void
}

export function CartCheckout({ cart, cartId, sellers = {}, onCart, onBrowse, onOrdered }: Props) {
  const [choices, setChoices] = useState<Choice[] | null>(null)
  const [selected, setSelected] = useState("")
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<ShopAddress>(EMPTY)
  const [email, setEmail] = useState("")
  const [delivery, setDelivery] = useState<Delivery | null>(null)
  const [busy, setBusy] = useState("")
  const [error, setError] = useState("")
  const [placed, setPlaced] = useState<{ orderId: string; displayId: string | number } | null>(null)
  const previous = useRef("")
  const latest = useRef({ cartId, email })
  latest.current = { cartId, email }

  const current = useMemo(() => choices?.find((c) => c.id === selected)?.address || null, [choices, selected])

  /** Saves the address on the cart and prices delivery: the one step before Pay. */
  const prepare = useCallback(async (address: ShopAddress, save = false) => {
    const { cartId: id, email: mail } = latest.current
    if (!id || !addressComplete(address)) return false
    if (!EMAIL.test(mail.trim())) { setError("Add an email for the receipt."); return false }
    setBusy("prepare")
    setError("")
    setDelivery(null)
    try {
      const data = await shopCall<{ cart: ShopCart; cartId: string; delivery: Delivery }>("checkout.prepare", { cartId: id, address, email: mail.trim(), save })
      onCart(data.cart, data.cartId)
      setDelivery(data.delivery)
      return true
    } catch (err: any) {
      setError(err.message)
      return false
    } finally {
      setBusy("")
    }
  }, [onCart])

  // Address book: the cart's own address, the cafe profile, and addresses saved on earlier orders.
  const loaded = useRef(false)
  useEffect(() => {
    if (loaded.current || !cart || !cart.items.length) return
    loaded.current = true
    shopCall<{ buyer: any; saved: SavedAddress[] }>("addresses").catch(() => ({ buyer: null, saved: [] as SavedAddress[] })).then(({ buyer, saved }) => {
      const list: Choice[] = []
      const push = (id: string, label: string, address: ShopAddress) => {
        if (address.address_1 && !list.some((c) => sameAddress(c.address, address))) list.push({ id, label, address })
      }
      if (cart.shippingAddress) push("cart", "Last used", { ...EMPTY, ...cart.shippingAddress })
      if (buyer) push("cafe", "Cafe address", addressFromBuyer(buyer))
      saved.forEach((a) => push(a.id, "Saved", a))
      setChoices(list)
      const mail = cart.email || buyer?.email || ""
      setEmail(mail)
      latest.current.email = mail
      const ready = list.find((c) => addressComplete(c.address))
      if (ready) {
        setSelected(ready.id)
        void prepare(ready.address)
      } else {
        // Nothing complete yet: open the form, started from the cafe profile.
        setDraft(list[0]?.address || (buyer ? addressFromBuyer(buyer) : EMPTY))
        setEditing(true)
      }
    })
  }, [cart, prepare])

  if (placed) {
    return (
      <div className={cn(PANEL, "mx-auto flex max-w-lg flex-col items-center gap-2 p-8 text-center")}>
        <CheckCircle2 className="h-10 w-10 text-emerald-400" />
        <p className="text-lg font-semibold text-foreground">Order #{placed.displayId || placed.orderId} placed</p>
        <p className="text-sm text-muted-foreground">The seller will accept and ship it. Follow it under Orders.</p>
        <div className="mt-3 flex gap-2">
          <Button onClick={() => onOrdered(placed.orderId)}>Track order</Button>
          <Button variant="outline" onClick={() => { setPlaced(null); onBrowse() }}>Keep shopping</Button>
        </div>
      </div>
    )
  }
  if (cart === undefined) return <div className="dashboard-empty-state"><Loader2 className="h-5 w-5 animate-spin" />Loading cart…</div>
  if (!cart || cart.items.length === 0) {
    return (
      <div className={cn(PANEL, "mx-auto flex max-w-lg flex-col items-center gap-2 p-8 text-center")}>
        <ShoppingCart className="h-8 w-8 text-muted-foreground" />
        <p className="text-base font-semibold text-foreground">Your cart is empty</p>
        <p className="text-sm text-muted-foreground">Add gear from the marketplace and check out here.</p>
        <Button className="mt-2" onClick={onBrowse}>Browse products</Button>
      </div>
    )
  }

  const units = cart.items.reduce((n, i) => n + i.quantity, 0)
  const seller = delivery?.vendorName || sellers[cart.items[0]?.productId] || ""

  const changeQty = async (itemId: string, quantity: number) => {
    setBusy(`item:${itemId}`)
    setError("")
    try {
      const data = await shopCall<{ cart: ShopCart | null; cartId: string | null }>("cart.update", { cartId, itemId, quantity })
      onCart(data.cart, data.cartId)
      // The delivery price depends on the parcel: price it again for the same address.
      if (data.cart?.items.length && current) {
        latest.current.cartId = data.cartId || cartId
        await prepare(current)
      }
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy((b) => (b === `item:${itemId}` ? "" : b))
    }
  }

  const choose = (choice: Choice) => {
    setSelected(choice.id)
    if (addressComplete(choice.address)) {
      setEditing(false)
      void prepare(choice.address)
    } else {
      setDraft(choice.address)
      setEditing(true)
    }
  }

  const useDraft = async (e: React.FormEvent) => {
    e.preventDefault()
    const existing = choices?.find((c) => sameAddress(c.address, draft) && c.id === selected)
    const id = existing?.id || `new-${Date.now()}`
    const ok = await prepare(draft, true)
    if (!ok) return
    setChoices((list) => {
      const rest = (list || []).filter((c) => c.id !== id)
      return [{ id, label: existing?.label || "Saved", address: draft }, ...rest]
    })
    setSelected(id)
    setEditing(false)
  }

  const complete = async () => {
    // Capture can lag the Razorpay callback; keep the same cart and retry.
    for (let attempt = 0; attempt < 6; attempt++) {
      const res = await shopCall<{ status: string; orderId?: string; displayId?: number }>("checkout.complete", { cartId })
      if (res.status === "order" && res.orderId) return res
      await sleep(1500 * (attempt + 1))
    }
    return null
  }

  const pay = async () => {
    setError("")
    setBusy("pay")
    try {
      if (!(await loadRazorpayScript())) throw new Error("Couldn't load the payment window. Check your connection.")
      const { checkout } = await shopCall<{ checkout: Checkout }>("checkout.pay", { cartId })
      if ((await payWithRazorpay(checkout)) !== "paid") {
        setError("Payment cancelled. Your cart is saved.")
        return
      }
      setBusy("complete")
      const res = await complete()
      if (res?.orderId) {
        setPlaced({ orderId: res.orderId, displayId: res.displayId || "" })
        onCart(null, null)
      } else {
        setError("Payment received. We're still confirming it with the bank, so check Orders in a minute. Don't pay again.")
      }
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy("")
    }
  }

  const set = (k: keyof ShopAddress) => (e: React.ChangeEvent<HTMLInputElement>) => setDraft({ ...draft, [k]: e.target.value })
  const field = (label: string, k: keyof ShopAddress, props: React.InputHTMLAttributes<HTMLInputElement> = {}, wide = false) => (
    <label className={cn("space-y-1.5 text-xs font-medium text-muted-foreground", wide && "sm:col-span-2")}>
      <span>{label}</span>
      <Input value={draft[k]} onChange={set(k)} className="h-10 text-sm" {...props} />
    </label>
  )

  const deliveryText = busy === "prepare" ? "Checking…" : delivery ? (delivery.payer === "seller" || !cart.shipping ? "Free" : rupees(cart.shipping)) : "Pick an address"
  const canPay = Boolean(delivery) && !editing && !busy && EMAIL.test(email.trim())

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-4">
        {/* Items */}
        <section className={PANEL} aria-labelledby="shop-cart-items">
          <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-5 py-4">
            <h2 id="shop-cart-items" className="text-base font-semibold text-foreground">Your cart <span className="font-normal text-muted-foreground">· {units} item{units === 1 ? "" : "s"}</span></h2>
            {seller && <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Store className="h-4 w-4" />Sold by {seller}</p>}
          </header>
          <ul className="divide-y divide-border">
            {cart.items.map((item) => {
              const itemBusy = busy === `item:${item.id}`
              return (
                <li key={item.id} className={cn("flex gap-4 px-5 py-4", itemBusy && "opacity-60")}>
                  <div className="h-24 w-24 shrink-0 overflow-hidden rounded-lg border border-border bg-muted">
                    {item.thumbnail ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.thumbnail} alt="" className="h-full w-full object-cover" />
                    ) : <div className="flex h-full items-center justify-center text-muted-foreground"><Package className="h-6 w-6" /></div>}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex items-start justify-between gap-3">
                      <p className="line-clamp-2 text-base font-semibold text-foreground">{item.title}</p>
                      <p className="shrink-0 text-base font-semibold tabular-nums text-foreground">{rupees(item.total || item.unitPrice * item.quantity)}</p>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {item.variantTitle && <span className="mr-2 inline-flex rounded-md border border-border bg-muted px-1.5 py-0.5 text-xs text-foreground">{item.variantTitle}</span>}
                      {rupees(item.unitPrice)} each
                    </p>
                    <div className="mt-auto flex items-center gap-3 pt-2">
                      <div className="flex items-center rounded-lg border border-border">
                        <Button variant="ghost" size="icon-sm" aria-label={`One fewer ${item.title}`} disabled={itemBusy || item.quantity <= 1} onClick={() => changeQty(item.id, item.quantity - 1)}><Minus /></Button>
                        <span className="w-9 text-center text-sm font-medium tabular-nums" aria-live="polite">{itemBusy ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : item.quantity}</span>
                        <Button variant="ghost" size="icon-sm" aria-label={`One more ${item.title}`} disabled={itemBusy || item.quantity >= 99} onClick={() => changeQty(item.id, item.quantity + 1)}><Plus /></Button>
                      </div>
                      <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-red-300" disabled={itemBusy} onClick={() => changeQty(item.id, 0)}>
                        <Trash2 />Remove
                      </Button>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>

        {/* Delivery address */}
        <section className={cn(PANEL, "space-y-4 p-5")} aria-labelledby="shop-cart-address">
          <div className="flex items-center justify-between gap-2">
            <h2 id="shop-cart-address" className="flex items-center gap-2 text-base font-semibold text-foreground"><MapPin className="h-4 w-4" />Deliver to</h2>
            {!editing && choices && (
              <Button variant="outline" size="sm" onClick={() => { previous.current = selected; setDraft(addressFromBuyer({})); setSelected(""); setEditing(true) }}><Plus />New address</Button>
            )}
          </div>

          {choices === null ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading your addresses…</p>
          ) : (
            choices.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Delivery address">
                {choices.map((choice) => {
                  const active = choice.id === selected && !editing
                  const complete = addressComplete(choice.address)
                  return (
                    <div key={choice.id} role="radio" aria-checked={active} tabIndex={0} aria-label={`${choice.label}: ${addressLines(choice.address).filter(Boolean).join(", ")}`}
                      onClick={() => choose(choice)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(choice) } }}
                      className={cn("relative cursor-pointer rounded-lg border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40",
                        active ? "border-primary bg-primary/10" : "border-border hover:border-foreground/30")}>
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{choice.label}</span>
                        <span className={cn("flex h-4 w-4 items-center justify-center rounded-full border", active ? "border-primary bg-primary" : "border-border")} aria-hidden>
                          {active && <span className="h-1.5 w-1.5 rounded-full bg-primary-foreground" />}
                        </span>
                      </div>
                      {addressLines(choice.address).map((line, i) => line && <p key={i} className={cn("text-sm", i === 0 ? "font-medium text-foreground" : "text-muted-foreground")}>{line}</p>)}
                      {choice.address.phone && <p className="text-sm text-muted-foreground">{choice.address.phone}</p>}
                      <div className="mt-2 flex items-center gap-2">
                        {!complete && <span className="text-xs text-amber-300">Needs a few details</span>}
                        <button type="button" className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                          onClick={(e) => { e.stopPropagation(); setSelected(choice.id); setDraft(choice.address); setEditing(true) }}>
                          <Pencil className="h-3 w-3" />Edit
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )
          )}

          {editing && (
            <form onSubmit={useDraft} className="space-y-4 rounded-lg border border-border bg-muted/30 p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                {field("Receiver name", "first_name", { required: true, autoComplete: "given-name" })}
                {field("Last name", "last_name", { autoComplete: "family-name" })}
                {field("Cafe / company", "company", { autoComplete: "organization" }, true)}
                {field("Address", "address_1", { required: true, minLength: 4, autoComplete: "address-line1" }, true)}
                {field("Landmark / line 2", "address_2", { autoComplete: "address-line2" }, true)}
                {field("City", "city", { required: true, autoComplete: "address-level2" })}
                {field("State", "province", { required: true, autoComplete: "address-level1" })}
                {field("PIN code", "postal_code", { required: true, inputMode: "numeric", pattern: "[1-9][0-9]{5}", title: "6-digit PIN code", autoComplete: "postal-code" })}
                {field("Phone", "phone", { required: true, inputMode: "tel", pattern: "\\+?[0-9]{8,15}", title: "Phone number", autoComplete: "tel" })}
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                {(choices?.length || 0) > 0 && <Button type="button" variant="ghost" onClick={() => { if (!selected) setSelected(previous.current); setEditing(false) }}>Cancel</Button>}
                <Button type="submit" disabled={busy === "prepare"}>{busy === "prepare" && <Loader2 className="animate-spin" />}Deliver here</Button>
              </div>
            </form>
          )}

          {!editing && current && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Truck className="h-4 w-4" />
              {busy === "prepare" ? "Working out delivery to this address…" : delivery ? `Delivery to ${current.postal_code}: ${delivery.payer === "seller" || !cart.shipping ? "free" : rupees(cart.shipping)}` : "Pick an address to see the delivery price."}
            </p>
          )}
        </section>
      </div>

      {/* Summary */}
      <aside className={cn(PANEL, "space-y-4 p-5 lg:sticky lg:top-0")} aria-labelledby="shop-cart-summary">
        <h2 id="shop-cart-summary" className="text-base font-semibold text-foreground">Order summary</h2>
        <dl className="space-y-2.5 text-sm">
          <div className="flex justify-between"><dt className="text-muted-foreground">Items ({units})</dt><dd className="tabular-nums text-foreground">{rupees(cart.subtotal)}</dd></div>
          {cart.discount > 0 && <div className="flex justify-between text-emerald-300"><dt>Discount</dt><dd className="tabular-nums">−{rupees(cart.discount)}</dd></div>}
          <div className="flex justify-between"><dt className="text-muted-foreground">Delivery</dt><dd className={cn("tabular-nums", delivery ? "text-foreground" : "text-muted-foreground")}>{deliveryText}</dd></div>
          {cart.tax > 0 && <div className="flex justify-between"><dt className="text-muted-foreground">Tax</dt><dd className="tabular-nums text-foreground">{rupees(cart.tax)}</dd></div>}
          <div className="flex items-baseline justify-between border-t border-border pt-3">
            <dt className="text-base font-semibold text-foreground">Total</dt>
            <dd className="text-xl font-semibold tabular-nums text-foreground">{rupees(cart.total)}</dd>
          </div>
        </dl>

        <label className="block space-y-1.5 text-xs font-medium text-muted-foreground">
          <span>Receipt email</span>
          <Input type="email" value={email} onChange={(e) => { setEmail(e.target.value); latest.current.email = e.target.value }}
            onBlur={() => { if (current && !delivery && EMAIL.test(email.trim())) void prepare(current) }}
            placeholder="you@cafe.com" className="h-10 text-sm" autoComplete="email" />
        </label>

        {error && <div role="alert" className="dashboard-error-banner text-sm">{error}</div>}

        <Button className="h-11 w-full text-base" disabled={!canPay} onClick={pay}>
          {busy === "pay" || busy === "complete" ? <Loader2 className="animate-spin" /> : <Lock />}
          {busy === "complete" ? "Confirming payment" : `Pay ${rupees(cart.total)}`}
        </Button>
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          {editing ? "Save the address to see the delivery price." : delivery ? "UPI, card or netbanking through Razorpay." : "Pick a delivery address to unlock payment."}
        </p>
      </aside>
    </div>
  )
}
