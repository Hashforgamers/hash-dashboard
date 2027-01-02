"use client"
// One or two players leave early: they pay their own part now or at the end, or a friend who plays on pays for them.
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { Check, Loader2, LogOut } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { BOOKING_URL } from "@/src/config/env"
import { creditAuthHeaders } from "@/lib/credit-auth"
import { noteShiftRequired } from "@/lib/shift-events"
import { formatRupees } from "@/lib/desk-bill"
import { clockFromIso, joinedAtIso } from "@/lib/session-players"
import {
  PAY_CHOICES, checkoutBody, checkoutProblem, checkoutUrl, nameList, playerName, stillPlaying, type CheckoutQuote, type PayWith,
} from "@/lib/player-checkout"
import { withRunningExtra } from "@/lib/visit-breakdown"
import type { SplitDraft } from "@/lib/split-payment"
import SplitPaymentInput from "../split-payment-input"
import { useTimeFormat } from "@/app/hooks/useTimeFormat"
import { TimeField } from "../time-field"
import { InlineSkeleton } from "@/components/ui/section-skeleton"
import { PlayerFood, useVisitBreakdown } from "./visit-breakdown"

const newRequestId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
const errorText = (status: number, body: any) => (status === 404 || status === 405) && !body?.code
  ? "The booking service needs an update before one player can be checked out."
  : String(body?.message || body?.error || "Could not check out the player. Check the connection and try again.")
const pick = (on: boolean) => cn("h-10 rounded-lg border px-3 text-sm font-medium transition-colors",
  on ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:border-primary/60 hover:text-foreground")

/** Put a player back who was checked out by mistake. */
export async function bringBack(vendorId: number, bookingId: number, position: number) {
  const response = await fetch(checkoutUrl(BOOKING_URL, vendorId, bookingId, position), { method: "DELETE", headers: creditAuthHeaders() })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data?.success) throw new Error(errorText(response.status, data))
}

export function PlayerCheckoutDialog({ vendorId, bookingId, station, first, onClose, onDone }: {
  vendorId: number | null; bookingId: number; station: string; /** The player whose Check out was pressed. */ first?: number
  onClose: () => void; onDone: () => void
}) {
  const { time: showClock } = useTimeFormat()
  const loadedVisit = useVisitBreakdown(vendorId, [bookingId])
  const visit = loadedVisit && withRunningExtra(loadedVisit)
  const playing = stillPlaying(visit)
  const [chosen, setChosen] = useState<number[]>(first ? [first] : [])
  const [clock, setClock] = useState("") // "" = now
  const [roundOff, setRoundOff] = useState(false)
  const [quote, setQuote] = useState<CheckoutQuote | null>(null)
  const [error, setError] = useState("")
  const [pay, setPay] = useState<PayWith | null>(null)
  const [friend, setFriend] = useState<number | null>(null)
  const [split, setSplit] = useState<SplitDraft>({})
  const [touched, setTouched] = useState(false)
  const [saving, setSaving] = useState(false)
  const [again, setAgain] = useState(0)
  const requestId = useRef(newRequestId())
  const key = chosen.join(",")

  useEffect(() => {
    setQuote(null); setError("")
    if (!vendorId || !key) return
    const abort = new AbortController()
    const load = async () => {
      const at = clock && visit ? joinedAtIso(clock, `${visit.start}:00`) : null
      const query = new URLSearchParams({ players: key, ...(at ? { left_at: at } : {}), ...(roundOff ? { round_off: "1" } : {}) })
      try {
        const response = await fetch(`${checkoutUrl(BOOKING_URL, vendorId, bookingId)}?${query}`, { headers: creditAuthHeaders(), cache: "no-store", signal: abort.signal })
        const body = await response.json().catch(() => null)
        if (abort.signal.aborted) return
        if (response.ok && body?.success) { setQuote(body.quote); setError("") } else { setQuote(null); setError(errorText(response.status, body)) }
      } catch { if (!abort.signal.aborted) setError("Could not reach the booking service. Check the connection and try again.") }
    }
    void load()
    // Extra time keeps running while the form is open.
    const timer = clock ? 0 : window.setInterval(() => void load(), 60_000)
    return () => { abort.abort(); if (timer) window.clearInterval(timer) }
  }, [vendorId, bookingId, key, clock, roundOff, again, visit?.start])

  const names = nameList(chosen.map(p => playerName(visit?.players.find(one => one.position === p), p)))
  const payer = friend && quote?.staying.some(p => p.position === friend) ? friend : null
  const problem = checkoutProblem({ chosen, quote, pay, friend: payer, split })
  const total = quote?.total ?? 0
  const toggle = (position: number) => setChosen(list => list.includes(position) ? list.filter(p => p !== position) : [...list, position].sort((a, b) => a - b))

  const submit = async () => {
    setTouched(true)
    if (problem || !quote || !vendorId || saving) return
    setSaving(true); setError("")
    try {
      const response = await fetch(checkoutUrl(BOOKING_URL, vendorId, bookingId), { method: "POST", headers: creditAuthHeaders(),
        body: JSON.stringify(checkoutBody({ chosen, quote, pay, friend: payer, split, roundOff, requestId: requestId.current })) })
      const data = await response.json().catch(() => null)
      if (!response.ok || !data?.success) {
        noteShiftRequired(data)
        if (data?.code === "price_changed" || data?.code === "changed") setAgain(n => n + 1)
        throw new Error(errorText(response.status, data))
      }
      toast.success(`${names} checked out.${total ? pay === "friend" ? ` ${formatRupees(total)} is now on ${playerName(quote.staying.find(p => p.position === payer))}.` : pay === "later" ? ` ${formatRupees(total)} stays on the bill.` : ` ${formatRupees(total)} paid.` : ""}`)
      onDone(); onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not check out the player.")
    } finally { setSaving(false) }
  }

  return (
    <Dialog open onOpenChange={next => { if (!next && !saving) onClose() }}>
      <DialogContent className="max-h-[92vh] w-[95vw] overflow-y-auto sm:max-w-lg">
        <DialogHeader className="text-left">
          <DialogTitle className="text-xl">Check out players</DialogTitle>
          <DialogDescription>{station} keeps running for everyone else.</DialogDescription>
        </DialogHeader>
        <form className="space-y-5" onSubmit={e => { e.preventDefault(); void submit() }}>
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-foreground">Who is leaving?</legend>
            {!visit ? <InlineSkeleton className="w-40" label="Loading players" /> : (
              <div className="divide-y divide-border rounded-lg border border-border">
                {playing.map(player => {
                  const on = chosen.includes(player.position), last = !on && chosen.length >= playing.length - 1
                  const priced = quote?.players.find(p => p.position === player.position)
                  return (
                    <label key={player.position} className={cn("flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 text-sm", on && "bg-primary/10", last && "cursor-not-allowed opacity-50")}
                      title={last ? "Someone has to play on. End the session to check out everyone." : undefined}>
                      <input type="checkbox" className="peer sr-only" checked={on} disabled={last || saving} onChange={() => toggle(player.position)} />
                      <span aria-hidden className={cn("grid h-5 w-5 shrink-0 place-items-center rounded border peer-focus-visible:ring-2 peer-focus-visible:ring-ring", on ? "border-primary bg-primary text-primary-foreground" : "border-border")}>{on && <Check className="h-3.5 w-3.5" />}</span>
                      <span className="min-w-0 flex-1 truncate font-medium text-foreground">{playerName(player)}</span>
                      <PlayerFood player={priced ? { ...player, food: priced.food, extra: Math.max(0, priced.amount - (player.amount - (player.extra || 0))) } : player} />
                      <span className="shrink-0 tabular-nums text-foreground">{formatRupees(priced?.due ?? player.due ?? player.amount)}</span>
                    </label>
                  )
                })}
              </div>
            )}
          </fieldset>

          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium text-foreground">Left at</span>
            <TimeField value={clock || clockFromIso(quote?.left_at)} onValueChange={setClock} minuteStep={1} disabled={saving} aria-label="Left at" />
            {quote && quote.booked_end < quote.server_time && clock !== clockFromIso(quote.booked_end) && (
              <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => setClock(clockFromIso(quote.booked_end))}>At booked end, {showClock(clockFromIso(quote.booked_end))}</Button>
            )}
            {clock ? <Button type="button" size="sm" variant="ghost" onClick={() => setClock("")}>Use now</Button> : <span className="text-xs text-muted-foreground">Now</span>}
          </div>
          {quote?.extra_time && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-sm text-amber-800 dark:text-amber-200">
              {roundOff ? `${quote.extra_time.minutes} min of extra time will not be charged to them.`
                : `Includes ${formatRupees(quote.extra_time.amount)} for ${quote.extra_time.minutes} min of extra time.`}
              {quote.extra_time.can_round_off && (
                <label className="mt-1.5 flex items-center gap-2 text-xs"><input type="checkbox" checked={roundOff} onChange={e => setRoundOff(e.target.checked)} />Don&apos;t charge them for it</label>
              )}
            </div>
          )}

          {(!quote || total > 0) && (
            <fieldset className="space-y-3">
              <legend className="mb-2 text-sm font-medium text-foreground">Payment</legend>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Payment">
                {PAY_CHOICES.map(option => (
                  <button key={option.value} type="button" role="radio" aria-checked={pay === option.value} disabled={saving} onClick={() => setPay(option.value)} className={pick(pay === option.value)}>{option.label}</button>
                ))}
              </div>
              {pay === "split" && quote && <SplitPaymentInput total={total} value={split} onChange={setSplit} disabled={saving} />}
              {pay === "friend" && quote && (
                <div>
                  <p className="mb-2 text-sm text-muted-foreground">Who pays {formatRupees(total)} for {names} at the end?</p>
                  <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Who pays">
                    {quote.staying.map(p => (
                      <button key={p.position} type="button" role="radio" aria-checked={payer === p.position} disabled={saving} onClick={() => setFriend(p.position)} className={pick(payer === p.position)}>{playerName(p)}</button>
                    ))}
                  </div>
                </div>
              )}
            </fieldset>
          )}
          {(error || (touched && problem)) && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error || problem}</p>}
          <Button type="submit" size="lg" className="w-full" disabled={saving || !chosen.length || (!quote && !error)}>
            {saving || (chosen.length > 0 && !quote && !error) ? <Loader2 className="animate-spin" /> : <LogOut />}
            {saving ? "Checking out…" : `Check out${names ? ` ${names}` : ""}${quote && total ? ` · ${formatRupees(total)}` : ""}`}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
