"use client"

import { useEffect, useRef, useState } from "react"
import { Check, CheckCircle2, Info, Loader2, Lock, MapPin, Minus, Package, Pencil, Plus, ShoppingCart, Store, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { shopCall } from "@/lib/shop/client"
import { MAX_LINE_QTY, addressFromBuyer, type SavedAddress, type ShopAddress, type ShopCart } from "@/lib/shop/shape"
import { addressLines, addressReady, belowMinimum, deliveryLabel, payButton, validateAddress, type AddressErrors, type PayStep } from "@/lib/shop/checkout-state"
import { loadRazorpayScript } from "@/lib/razorpay"
import { rupees } from "./shop-utils"
import { originalPhoto, photo } from "@/lib/photo"

const EMPTY: ShopAddress = { first_name: "", last_name: "", company: "", address_1: "", address_2: "", city: "", province: "", postal_code: "", phone: "" }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

type Checkout = { key: string; orderId: string; amount: number; currency: string; name: string; description: string; prefill: Record<string, string> }

function payWithRazorpay(checkout: Checkout): Promise<"paid" | "dismissed" | "failed"> {
  return new Promise((resolve) => {
    let settled = false
    const done = (v: "paid" | "dismissed" | "failed") => { if (!settled) { settled = true; resolve(v) } }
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
    rzp.on?.("payment.failed", () => { /* Razorpay lets the cafe retry inside the window. */ })
    rzp.open()
  })
}

type Choice = { id: string; label: string; address: ShopAddress }

const sameAddress = (a: ShopAddress, b: ShopAddress) =>
  a.address_1.trim().toLowerCase() === b.address_1.trim().toLowerCase() && a.postal_code.trim() === b.postal_code.trim() && a.first_name.trim().toLowerCase() === b.first_name.trim().toLowerCase()

type Props = {
  cart: ShopCart | null | undefined
  cartId: string
  onCart: (cart: ShopCart | null, cartId: string | null) => void
  onBrowse: () => void
  onOrdered: (orderId: string) => void
}

const STEPS: { key: PayStep; label: string }[] = [{ key: "cart", label: "Cart" }, { key: "address", label: "Address" }, { key: "pay", label: "Pay" }]

export function CartCheckout({ cart, cartId, onCart, onBrowse, onOrdered }: Props) {
  const [address, setAddress] = useState<ShopAddress>(EMPTY)
  const [email, setEmail] = useState("")
  const [prefilled, setPrefilled] = useState(false)
  const [editing, setEditing] = useState(false)
  const [errors, setErrors] = useState<AddressErrors>({})
  const [busy, setBusy] = useState("")
  const [error, setError] = useState("")
  const [placed, setPlaced] = useState<{ orderId: string; displayId: string | number } | null>(null)
  const [flash, setFlash] = useState(false)
  // Address book: the cafe profile's address and ones saved on earlier orders.
  const [choices, setChoices] = useState<Choice[]>([])
  const addressCard = useRef<HTMLDivElement>(null)

  // Start from the address already on the cart, else the cafe's own profile.
  useEffect(() => {
    if (prefilled || cart === undefined) return
    setPrefilled(true)
    if (cart?.shippingAddress?.address_1) {
      setAddress({ ...EMPTY, ...cart.shippingAddress })
      if (cart.email) setEmail(cart.email)
      if (!cart.hasShippingMethod) setEditing(true)
      return
    }
    setEditing(true)
  }, [cart, prefilled])

  // Load the address book once there is a cart; prefill the form from the cafe profile.
  const booked = useRef(false)
  useEffect(() => {
    if (booked.current || !cart || !cart.items.length) return
    booked.current = true
    shopCall<{ buyer: any; saved: SavedAddress[] }>("addresses").catch(() => ({ buyer: null, saved: [] as SavedAddress[] })).then(({ buyer, saved }) => {
      const list: Choice[] = []
      const push = (id: string, label: string, a: ShopAddress) => {
        if (a.address_1 && !list.some((c) => sameAddress(c.address, a))) list.push({ id, label, address: a })
      }
      if (buyer) push("cafe", "Cafe address", addressFromBuyer(buyer))
      ;(saved || []).forEach((a) => push(a.id, "Saved", { ...EMPTY, ...a }))
      setChoices(list)
      if (buyer) {
        setAddress((a) => (a.address_1 ? a : addressFromBuyer(buyer)))
        setEmail((e) => e || buyer.email || "")
      }
    })
  }, [cart])

  useEffect(() => { if (!flash) return; const t = setTimeout(() => setFlash(false), 1600); return () => clearTimeout(t) }, [flash])

  if (placed) {
    return (
      <div className="dashboard-empty-state">
        <CheckCircle2 className="h-6 w-6 text-emerald-400" />
        <p className="text-sm font-semibold text-foreground">Order #{placed.displayId || placed.orderId} placed</p>
        <p className="text-xs">The seller will accept and ship it. Track it under Orders.</p>
        <div className="mt-2 flex gap-2">
          <Button size="sm" onClick={() => onOrdered(placed.orderId)}>Track order</Button>
          <Button size="sm" variant="outline" onClick={() => { setPlaced(null); onBrowse() }}>Keep shopping</Button>
        </div>
      </div>
    )
  }

  if (cart === undefined) {
    return (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]" aria-busy="true" aria-label="Loading cart">
        <div className="space-y-4">
          {[88, 220].map((h) => <div key={h} className="dashboard-module-card animate-pulse rounded-xl" style={{ height: h }} />)}
        </div>
        <div className="dashboard-module-card h-56 animate-pulse rounded-xl" />
      </div>
    )
  }
  if (!cart || cart.items.length === 0) {
    return (
      <div className="dashboard-module-card mx-auto flex max-w-md flex-col items-center gap-2 rounded-xl px-6 py-12 text-center">
        <span className="grid h-12 w-12 place-items-center rounded-full bg-muted text-muted-foreground"><ShoppingCart className="h-5 w-5" /></span>
        <p className="t-section-title text-foreground">Your cart is empty</p>
        <p className="text-sm text-muted-foreground">Add gear for your cafe from the marketplace. You pay once per seller, delivered to your cafe.</p>
        <Button size="sm" className="mt-2" onClick={onBrowse}>Browse products</Button>
      </div>
    )
  }

  const ready = addressReady(cart)
  const itemBusy = busy.startsWith("item:")
  const button = payButton({ cart, editing, busy: itemBusy ? "item" : (busy as "" | "prepare" | "pay" | "complete"), formatTotal: rupees })

  const prepareWith = async (addr: ShopAddress, mail: string, save = false) => {
    const data = await shopCall<{ cart: ShopCart; cartId: string; delivery: { payer: string; amount: number; vendorName: string } }>("checkout.prepare", { cartId, address: addr, email: mail, save })
    onCart(data.cart, data.cartId)
  }

  const changeQty = async (itemId: string, quantity: number) => {
    setBusy(`item:${itemId}`)
    setError("")
    try {
      const data = await shopCall<{ cart: ShopCart | null; cartId: string | null }>("cart.update", { cartId, itemId, quantity })
      onCart(data.cart, data.cartId)
      // Delivery depends on the items: price it again for the saved address.
      if (data.cart && data.cart.items.length && ready && !editing) {
        try { await prepareWith({ ...EMPTY, ...(data.cart.shippingAddress || address) }, data.cart.email || email) }
        catch (err: any) { setError(err.message); setEditing(true) }
      }
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy("")
    }
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const found = validateAddress(address, email)
    setErrors(found)
    if (Object.keys(found).length) {
      const first = Object.keys(found)[0]
      addressCard.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus()
      return
    }
    setError("")
    setBusy("prepare")
    try {
      // A new address is remembered on the cafe's store account for next time.
      await prepareWith(address, email, true)
      setEditing(false)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy("")
    }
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
      const result = await payWithRazorpay(checkout)
      if (result !== "paid") {
        setError("Payment was cancelled. Your cart is saved.")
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

  // Picking a saved address prices delivery at once: no separate save step.
  const choose = async (choice: Choice) => {
    const picked = { ...EMPTY, ...choice.address }
    setAddress(picked)
    const found = validateAddress(picked, email)
    setErrors(found)
    if (Object.keys(found).length) return
    setError("")
    setBusy("prepare")
    try {
      await prepareWith(picked, email)
      setEditing(false)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy("")
    }
  }

  // A blocked Pay explains itself: take staff to the address card.
  const goToAddress = () => {
    if (!editing && !ready) setEditing(true)
    addressCard.current?.scrollIntoView({ behavior: "smooth", block: "center" })
    setFlash(true)
    setTimeout(() => {
      const empty = Array.from(addressCard.current?.querySelectorAll<HTMLInputElement>("input[name]") || []).find((i) => i.required && !i.value)
      ;(empty || addressCard.current?.querySelector<HTMLInputElement>("input[name]"))?.focus({ preventScroll: true })
    }, 250)
  }
  const onPayClick = () => {
    if (button.enabled) void pay()
    else if (button.reason === "address" || button.reason === "editing") goToAddress()
  }

  const set = (k: keyof ShopAddress) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setAddress({ ...address, [k]: e.target.value })
    if (errors[k]) setErrors({ ...errors, [k]: undefined })
  }
  const field = (label: string, k: keyof ShopAddress, props: React.InputHTMLAttributes<HTMLInputElement> = {}, className = "") => (
    <label className={cn("space-y-1 text-xs text-muted-foreground", className)}>
      <span className="block truncate">{label}{props.required ? "" : " (optional)"}</span>
      <Input name={k} value={address[k]} onChange={set(k)} aria-invalid={!!errors[k]}
        className={cn("dashboard-module-input h-9 text-sm", errors[k] && "border-red-500/60")} {...props} />
      {errors[k] && <span className="block text-xs text-red-300">{errors[k]}</span>}
    </label>
  )
  const stepIndex = STEPS.findIndex((s) => s.key === button.step)
  const itemCount = cart.items.reduce((n, i) => n + i.quantity, 0)

  return (
    <div className="space-y-3">
      <ol className="flex items-center gap-2 text-xs text-muted-foreground" aria-label="Checkout steps">
        {STEPS.map((s, i) => (
          <li key={s.key} className="flex items-center gap-2">
            {i > 0 && <span className="h-px w-6 bg-border" aria-hidden />}
            <span className={cn("inline-flex items-center gap-1.5", i <= stepIndex && "text-foreground", i === stepIndex && "font-semibold")}>
              <span className={cn("grid h-4 w-4 place-items-center rounded-full text-[10px]", i < stepIndex ? "bg-emerald-500/20 text-emerald-300" : i === stepIndex ? "bg-primary/20 text-primary" : "bg-muted")}>
                {i < stepIndex ? <Check className="h-2.5 w-2.5" /> : i + 1}
              </span>{s.label}
            </span>
          </li>
        ))}
      </ol>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <section className="dashboard-module-card rounded-xl p-4" aria-label="Items">
            <header className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              <h2 className="t-section-title text-foreground">Items</h2>
              <span className="text-xs text-muted-foreground">{itemCount} item{itemCount === 1 ? "" : "s"}</span>
              <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <Store className="h-3.5 w-3.5" />{cart.vendorName ? <>Sold by <span className="font-medium text-foreground">{cart.vendorName}</span> · </> : null}One seller per order
              </span>
            </header>
            <ul className="divide-y divide-border">
              {cart.items.map((item) => {
                const rowBusy = busy === `item:${item.id}`
                const missing = belowMinimum(cart.items, item)
                return (
                  <li key={item.id} className="flex items-center gap-3 py-3 first:pt-1 last:pb-0">
                    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-muted">
                      {item.thumbnail ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={photo(item.thumbnail, 160)} onError={originalPhoto(item.thumbnail)} loading="lazy" decoding="async" alt="" className="h-full w-full object-cover" />
                      ) : <div className="flex h-full items-center justify-center text-muted-foreground"><Package className="h-5 w-5" /></div>}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">{item.title}</p>
                      <p className="truncate text-xs text-muted-foreground">{item.variantTitle ? `${item.variantTitle} · ` : ""}{rupees(item.unitPrice)} each</p>
                      {item.minQty > 1 && <p className={cn("text-xs", missing ? "text-amber-300" : "text-muted-foreground")}>Minimum order {item.minQty}{missing ? `, add ${missing} more` : ""}</p>}
                    </div>
                    <div className="flex h-8 items-center rounded-lg border border-border" role="group" aria-label={`Quantity of ${item.title}`}>
                      <button type="button" aria-label="Decrease quantity" disabled={rowBusy || item.quantity <= 1} onClick={() => changeQty(item.id, item.quantity - 1)}
                        className="grid h-full w-8 place-items-center text-muted-foreground hover:text-foreground disabled:opacity-40"><Minus className="h-3.5 w-3.5" /></button>
                      <span className="min-w-7 px-1 text-center text-sm tabular-nums text-foreground" aria-live="polite">{rowBusy ? <Loader2 className="mx-auto h-3.5 w-3.5 animate-spin" /> : item.quantity}</span>
                      <button type="button" aria-label="Increase quantity" disabled={rowBusy || item.quantity >= MAX_LINE_QTY} onClick={() => changeQty(item.id, item.quantity + 1)}
                        className="grid h-full w-8 place-items-center text-muted-foreground hover:text-foreground disabled:opacity-40"><Plus className="h-3.5 w-3.5" /></button>
                    </div>
                    <span className="hidden w-20 text-right text-sm font-semibold tabular-nums text-foreground sm:block">{rupees(item.total || item.unitPrice * item.quantity)}</span>
                    <Button variant="ghost" size="icon-sm" aria-label={`Remove ${item.title}`} disabled={rowBusy} onClick={() => changeQty(item.id, 0)}>
                      <Trash2 />
                    </Button>
                  </li>
                )
              })}
            </ul>
          </section>

          <section ref={addressCard} aria-label="Delivery address"
            className={cn("dashboard-module-card scroll-mt-24 rounded-xl p-4 transition-shadow", flash && "ring-2 ring-primary/70 ring-offset-2 ring-offset-background")}>
            <header className="mb-3 flex items-center gap-2">
              <MapPin className="h-4 w-4 text-muted-foreground" />
              <h2 className="t-section-title text-foreground">Delivery address</h2>
              {ready && !editing && <span className="dash-chip rounded-full bg-emerald-500/15 text-emerald-300">Saved</span>}
              {ready && !editing && (
                <Button type="button" variant="ghost" size="sm" className="ml-auto h-8 gap-1.5" onClick={() => setEditing(true)}><Pencil className="h-3.5 w-3.5" />Change</Button>
              )}
            </header>
            {ready && !editing && cart.shippingAddress ? (
              <div className="rounded-lg border border-primary/40 bg-primary/5 px-3 py-2.5 text-sm">
                {addressLines(cart.shippingAddress).map((line, i) => (
                  <p key={i} className={i === 0 ? "font-medium text-foreground" : "text-muted-foreground"}>{line}</p>
                ))}
                {cart.email && <p className="text-muted-foreground">Receipt to {cart.email}</p>}
              </div>
            ) : (
              <form onSubmit={save} noValidate className="space-y-3">
                {choices.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs text-muted-foreground">Deliver to a saved address</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {choices.map((c) => {
                        const active = sameAddress(c.address, address)
                        return (
                          <button key={c.id} type="button" disabled={busy === "prepare"} onClick={() => void choose(c)} aria-pressed={active}
                            className={cn("rounded-lg border px-3 py-2 text-left text-xs transition-colors disabled:opacity-60",
                              active ? "border-primary/60 bg-primary/5" : "border-border hover:border-primary/40")}>
                            <span className="mb-0.5 block font-medium text-foreground">{c.label}</span>
                            {addressLines(c.address).slice(0, 3).map((line, i) => <span key={i} className="block truncate text-muted-foreground">{line}</span>)}
                          </button>
                        )
                      })}
                    </div>
                    <p className="pt-1 text-xs text-muted-foreground">Or enter a new address</p>
                  </div>
                )}
                <div className="grid gap-x-3 gap-y-2.5 sm:grid-cols-12">
                  {field("Receiver name", "first_name", { required: true, autoComplete: "given-name" }, "sm:col-span-4")}
                  {field("Last name", "last_name", { autoComplete: "family-name" }, "sm:col-span-4")}
                  {field("Phone", "phone", { required: true, inputMode: "tel", autoComplete: "tel" }, "sm:col-span-4")}
                  {field("Address", "address_1", { required: true, autoComplete: "address-line1" }, "sm:col-span-8")}
                  {field("Landmark / line 2", "address_2", { autoComplete: "address-line2" }, "sm:col-span-4")}
                  {field("Cafe name", "company", { autoComplete: "organization" }, "sm:col-span-3")}
                  {field("City", "city", { required: true, autoComplete: "address-level2" }, "sm:col-span-3")}
                  {field("State", "province", { required: true, autoComplete: "address-level1" }, "sm:col-span-3")}
                  {field("PIN code", "postal_code", { required: true, inputMode: "numeric", autoComplete: "postal-code" }, "sm:col-span-3")}
                  <label className="space-y-1 text-xs text-muted-foreground sm:col-span-8">
                    <span>Email for the receipt</span>
                    <Input name="email" type="email" required value={email} aria-invalid={!!errors.email}
                      onChange={(e) => { setEmail(e.target.value); if (errors.email) setErrors({ ...errors, email: undefined }) }}
                      className={cn("dashboard-module-input h-9 text-sm", errors.email && "border-red-500/60")} autoComplete="email" />
                    {errors.email && <span className="block text-xs text-red-300">{errors.email}</span>}
                  </label>
                  <div className="flex items-end gap-2 sm:col-span-4">
                    {ready && <Button type="button" variant="ghost" className="h-9" onClick={() => { setEditing(false); setErrors({}); setAddress({ ...EMPTY, ...cart.shippingAddress }); setEmail(cart.email || email) }}>Cancel</Button>}
                    <Button type="submit" className="h-9 flex-1" disabled={busy === "prepare"}>
                      {busy === "prepare" && <Loader2 className="animate-spin" />}Save address
                    </Button>
                  </div>
                </div>
              </form>
            )}
          </section>
        </div>

        <aside className="lg:sticky lg:top-4" aria-label="Order summary">
          <div className="dashboard-module-card space-y-3 rounded-xl p-4">
            <h2 className="t-section-title text-foreground">Order summary</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between text-muted-foreground"><dt>Items ({itemCount})</dt><dd className="tabular-nums text-foreground">{rupees(cart.subtotal)}</dd></div>
              {cart.discount > 0 && <div className="flex justify-between text-emerald-300"><dt>Discount</dt><dd className="tabular-nums">−{rupees(cart.discount)}</dd></div>}
              <div className="flex justify-between text-muted-foreground">
                <dt>Delivery</dt>
                <dd className={cn("tabular-nums", ready ? "text-foreground" : "text-xs")}>{deliveryLabel(cart, rupees)}</dd>
              </div>
              {cart.tax > 0 && <div className="flex justify-between text-muted-foreground"><dt>Tax</dt><dd className="tabular-nums">{rupees(cart.tax)}</dd></div>}
              <div className="flex items-baseline justify-between border-t border-border pt-2 font-semibold text-foreground"><dt>Total</dt><dd className="text-xl tabular-nums">{rupees(cart.total)}</dd></div>
            </dl>
            {error && <div role="alert" className="dashboard-error-banner text-sm">{error}</div>}
            <Button className={cn("w-full", !button.enabled && "opacity-80")} size="lg" aria-disabled={!button.enabled}
              disabled={button.reason === "busy" || button.reason === "repricing" || button.reason === "empty" || button.reason === "minimum"} onClick={onPayClick}>
              {button.reason === "busy" || button.reason === "repricing" ? <Loader2 className="animate-spin" /> : button.enabled ? <Lock /> : button.reason === "minimum" ? <ShoppingCart /> : <MapPin />}
              {button.label}
            </Button>
            <p className="flex gap-1.5 text-xs text-muted-foreground">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Share the completion code from the order only after the delivery arrives.
            </p>
          </div>
        </aside>
      </div>
    </div>
  )
}
