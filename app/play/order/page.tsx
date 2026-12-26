"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { Loader2, Minus, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PhoneError, basket, phoneCall, type Menu, type OrderReceipt } from "@/lib/tv-phone"
import { originalPhoto, photo } from "@/lib/photo"

/** Opened by the "Order food" QR on a console TV. The server decides every price. */
export default function OrderFoodPage() {
  const [token, setToken] = useState<string | null>(null)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [chosen, setChosen] = useState<Record<number, number>>({})
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [placed, setPlaced] = useState<OrderReceipt | null>(null)
  // Same key for every retry of one basket, so a lost answer never orders twice.
  const request = useRef("")

  const load = useCallback(async (value: string) => {
    try { setMenu(await phoneCall<Menu>(`menu?token=${encodeURIComponent(value)}`)) } catch (e) { setError((e as Error).message) }
  }, [])
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("token") || ""
    setToken(value)
    if (value) void load(value)
  }, [load])

  const change = (id: number, qty: number) => { request.current = ""; setChosen(c => ({ ...c, [id]: qty })) }
  const cart = basket(menu, chosen)

  async function order() {
    setBusy(true); setError("")
    request.current ||= crypto.randomUUID()
    try {
      setPlaced(await phoneCall<OrderReceipt>("orders", { token, items: cart.items, note: note.trim() || undefined, requestId: request.current }))
      setChosen({}); setNote(""); request.current = ""
    } catch (e) {
      setError((e as Error).message)
      if (e instanceof PhoneError && e.code === "item_unavailable" && token) void load(token)
    } finally { setBusy(false) }
  }

  const how = (payment: Menu["payment"]) => payment === "ADDED_TO_BILL" ? "Added to your bill when the counter accepts it." : "Pay at the desk."
  return (
    <main className="mx-auto min-h-screen max-w-md space-y-6 p-6 pb-32">
      <header><p className="text-sm text-muted-foreground">{menu?.stationName || "Hash for Gamers"}</p><h1 className="text-3xl font-semibold">Order food</h1></header>
      {token === "" && <p role="alert">Scan the "Order food" QR on your TV to open this page.</p>}
      {error && <p role="alert" className="rounded-xl border border-amber-500/60 p-3">{error}</p>}
      {token && !menu && !error && <Loader2 aria-label="Loading the menu" className="mx-auto h-6 w-6 animate-spin" />}
      {placed ? (
        <section role="status" className="space-y-3 rounded-2xl border p-5">
          <p className="text-xl font-semibold">Order sent to the counter</p>
          <ul className="space-y-1">{placed.items.map(i => <li key={i.itemId} className="flex justify-between gap-3"><span>{i.qty} × {i.name}</span><span className="tabular-nums">₹{i.lineTotal}</span></li>)}</ul>
          <p className="flex justify-between border-t pt-3 font-semibold"><span>Total</span><span className="tabular-nums">₹{placed.total}</span></p>
          <p className="text-muted-foreground">{how(placed.payment)} Your TV shows when it is ready.</p>
          <Button variant="outline" onClick={() => { setPlaced(null); if (token) void load(token) }}>Order more</Button>
        </section>
      ) : menu && (
        <>
          {!menu.categories.length && <p>Nothing on the menu right now. Please ask at the desk.</p>}
          {menu.categories.map((c, index) => (
            <section key={index} className="space-y-3">
              <h2 className="text-lg font-semibold">{c.name}</h2>
              {c.items.map(i => {
                const qty = chosen[i.itemId] || 0
                return (
                  <div key={i.itemId} className="flex items-center gap-3 rounded-2xl border p-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {i.imageUrl && <img src={photo(i.imageUrl, 240)} onError={originalPhoto(i.imageUrl)} loading="lazy" decoding="async" alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" />}
                    <div className="min-w-0 flex-1"><p className="break-words font-medium">{i.name}</p>
                      <p className="text-sm text-muted-foreground"><span className="tabular-nums">₹{i.price}</span>{!i.available && " · Sold out"}</p></div>
                    {i.available && (
                      <div className="flex shrink-0 items-center gap-1">
                        {qty > 0 && <><Button size="icon" variant="outline" className="h-11 w-11" aria-label={`One less ${i.name}`} onClick={() => change(i.itemId, qty - 1)}><Minus className="h-4 w-4" /></Button>
                          <span className="w-7 text-center tabular-nums" aria-live="polite">{qty}</span></>}
                        <Button size="icon" variant="outline" className="h-11 w-11" aria-label={`Add ${i.name}`} disabled={qty >= i.maxQty} onClick={() => change(i.itemId, qty + 1)}><Plus className="h-4 w-4" /></Button>
                      </div>
                    )}
                  </div>
                )
              })}
            </section>
          ))}
          {cart.count > 0 && (
            <>
              <label className="block space-y-2 text-sm">Note for the counter (optional)
                <textarea maxLength={200} rows={2} value={note} onChange={e => { request.current = ""; setNote(e.target.value) }} className="w-full rounded-xl border bg-transparent p-3 text-base" />
              </label>
              <div className="fixed inset-x-0 bottom-0 border-t bg-background p-4">
                <div className="mx-auto max-w-md space-y-2">
                  <Button className="h-12 w-full text-base" disabled={busy} onClick={order}>{busy ? "Sending" : `Order ${cart.count} item${cart.count === 1 ? "" : "s"} · ₹${cart.total}`}</Button>
                  <p className="text-center text-xs text-muted-foreground">{how(menu.payment)}</p>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </main>
  )
}
