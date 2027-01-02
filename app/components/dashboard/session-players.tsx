"use client"
// Who is playing in a session, editing any player's name and number,
// and adding friends who join part-way (hfg-booking: services/session_players.py).
import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { Check, Loader2, Pencil, Plus, UserPlus, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { BOOKING_URL } from "@/src/config/env"
import { creditAuthHeaders } from "@/lib/credit-auth"
import { noteShiftRequired } from "@/lib/shift-events"
import { durationLabel, formatRupees } from "@/lib/desk-bill"
import { useTimeFormat } from "@/app/hooks/useTimeFormat"
import {
  JOIN_PAYMENTS, clockFromIso, joinAmount, joinBody, joinProblem, joinedAtIso, phoneProblem, playersErrorText, playersUrl,
  type ChargeMode, type Friend, type JoinPayment, type SessionPlayer, type SessionPlayers,
} from "@/lib/session-players"
import { TimeField } from "../time-field"
import { PlayerFood, PlayerPays, PlayerTimes } from "./visit-breakdown"
import type { Visit } from "@/lib/visit-breakdown"

const FIELD = "h-10 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
const newFriend = (): Friend => ({ id: Math.random().toString(36).slice(2), name: "", phone: "" })
const newRequestId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`

async function send(url: string, method: "POST" | "PUT", body: unknown) {
  const response = await fetch(url, { method, headers: creditAuthHeaders(), body: JSON.stringify(body) })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data?.success) {
    noteShiftRequired(data)
    throw Object.assign(new Error(playersErrorText(response.status, data)), { code: data?.code as string | undefined })
  }
  return data
}

/** Every player by name; one without a name says so and can be named here. With `visit`, also when each came and left, and their price. */
export function PlayerList({ players, visit, vendorId, bookingId, canEdit, onSaved, onCheckOut, onBringBack }: {
  /** Shown on a running session with two or more playing. */
  onCheckOut?: (position: number) => void; onBringBack?: (position: number) => void
  visit?: Visit | null
  players: SessionPlayer[]; vendorId: number | null; bookingId: number | null; canEdit: boolean; onSaved: (players: SessionPlayer[]) => void
}) {
  const [editing, setEditing] = useState<number | null>(null)
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  const open = (player: SessionPlayer) => { setEditing(player.position); setName(player.name || ""); setPhone(player.phone || ""); setError("") }
  const save = async () => {
    if (!vendorId || !bookingId || editing === null || saving) return
    if (!name.trim()) return setError("Enter the player's name.")
    const problem = phoneProblem(phone)
    if (problem) return setError(problem)
    setSaving(true); setError("")
    try {
      const data = await send(playersUrl(BOOKING_URL, vendorId, bookingId, editing), "PUT", { name: name.trim(), phone: phone.trim() })
      onSaved(data.players)
      setEditing(null)
      toast.success(`${name.trim()} saved`)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the name.")
    } finally { setSaving(false) }
  }
  return (
    <ul className="divide-y divide-border rounded-lg border border-border text-sm" aria-label="Players">
      {players.map(player => editing === player.position ? (
        <li key={player.position} className="space-y-2 px-3 py-2.5">
          <form className="flex flex-wrap items-center gap-2" onSubmit={e => { e.preventDefault(); void save() }}>
            <input autoFocus value={name} onChange={e => setName(e.target.value)} placeholder={`Player ${player.position} name`} aria-label={`Player ${player.position} name`} className={cn(FIELD, "min-w-[8rem] flex-1")} />
            <input type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="Mobile (optional)" aria-label={`Player ${player.position} mobile number`} className={cn(FIELD, "min-w-[8rem] flex-1")} />
            <Button type="submit" size="sm" className="h-10" disabled={saving}>{saving ? <Loader2 className="animate-spin" /> : <Check />}Save</Button>
            <Button type="button" size="sm" variant="ghost" className="h-10" disabled={saving} onClick={() => setEditing(null)}>Cancel</Button>
          </form>
          {player.is_captain && <p className="text-xs text-muted-foreground">Changes the name and number shown for this session. Their Hash account, credit and wallet stay the same.</p>}
          {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
        </li>
      ) : (
        <li key={player.position} className="flex min-h-12 items-center justify-between gap-3 px-3 py-2">
          <span className="min-w-0">
            <span className="flex items-baseline gap-2">
              <span className={cn("truncate font-medium", player.name ? "text-foreground" : "text-amber-300")}>{player.name || `Player ${player.position}, name not added`}</span>
              {player.is_captain && players.length > 1 && <span className="shrink-0 text-xs text-muted-foreground">booked by</span>}
            </span>
            {player.phone && <span className="mt-0.5 block text-xs tabular-nums text-muted-foreground">{player.phone}</span>}
          </span>
          <span className="flex shrink-0 items-center gap-2">
            {(() => {
              const played = visit?.players.find(p => p.position === player.position)
              return played && (
                <span className="flex flex-col items-end">
                  <span className="flex items-baseline gap-1.5 font-medium tabular-nums text-foreground"><PlayerFood player={played} />{visit && <PlayerPays player={played} visit={visit} />}{formatRupees(played.amount)}</span>
                  <PlayerTimes player={played} className="mt-0.5" />
                </span>
              )
            })()}
            {(() => {
              const played = visit?.players.find(p => p.position === player.position)
              if (played?.state === "playing" && onCheckOut) return <Button type="button" size="sm" variant="outline" onClick={() => onCheckOut(player.position)}>Check out</Button>
              if (played?.left_early && visit?.state === "playing" && onBringBack) return <Button type="button" size="sm" variant="ghost" onClick={() => onBringBack(player.position)}>Bring back</Button>
              return null
            })()}
            {canEdit && (player.name
              ? <button type="button" aria-label={`Edit ${player.name}`} onClick={() => open(player)} className="grid h-8 w-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><Pencil className="h-3.5 w-3.5" /></button>
              : <Button type="button" size="sm" variant="outline" onClick={() => open(player)}>Add name</Button>)}
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Friends joined: their names, whole slot or only the time left, and how they pay. */
export function AddPlayersDialog({ vendorId, bookingId, station, onClose, onDone }: {
  vendorId: number | null; bookingId: number; station: string; onClose: () => void; onDone: () => void
}) {
  const { time: showClock } = useTimeFormat()
  const [data, setData] = useState<SessionPlayers | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [friends, setFriends] = useState<Friend[]>(() => [newFriend()])
  const [mode, setMode] = useState<ChargeMode | null>(null) // the desk always chooses; nothing is preselected
  const [joinedClock, setJoinedClock] = useState("") // "" = now
  const [payment, setPayment] = useState<JoinPayment>("pay_at_cafe")
  const [customAmount, setCustomAmount] = useState("")
  const [saving, setSaving] = useState(false)
  const [touched, setTouched] = useState(false)
  const requestId = useRef(newRequestId())
  const startRef = useRef("")
  const count = friends.length

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!vendorId) return
    setLoading(true)
    const at = joinedClock && startRef.current ? joinedAtIso(joinedClock, startRef.current) : null
    try {
      const query = new URLSearchParams({ add: String(count), ...(at ? { joined_at: at } : {}) })
      const response = await fetch(`${playersUrl(BOOKING_URL, vendorId, bookingId)}?${query}`, { headers: creditAuthHeaders(), signal })
      const body = await response.json().catch(() => null)
      if (signal?.aborted) return
      if (!response.ok || !body?.success) { setError(playersErrorText(response.status, body)); setData(d => d && { ...d, quote: null }); return }
      startRef.current = body.booked_start
      setData(body); setError("")
    } catch {
      if (!signal?.aborted) setError("Could not reach the booking service. Check the connection and try again.")
    } finally { if (!signal?.aborted) setLoading(false) }
  }, [vendorId, bookingId, count, joinedClock])

  useEffect(() => {
    const abort = new AbortController()
    void load(abort.signal)
    // "Now" moves on: keep the time-left price current while the form is open.
    const timer = joinedClock ? 0 : window.setInterval(() => void load(abort.signal), 60_000)
    return () => { abort.abort(); if (timer) window.clearInterval(timer) }
  }, [load, joinedClock])

  const quote = data?.quote ?? null
  const clock = (iso: string) => showClock(clockFromIso(iso))
  const room = data ? data.max_players - data.player_count : 1
  const problem = joinProblem({ friends, mode, quote, customAmount })
  const amount = joinAmount(quote, mode, customAmount)
  const whole = quote?.options.whole
  const left = quote?.options.remaining
  const chosen = mode ? quote?.options[mode] : undefined
  const update = (id: string, patch: Partial<Friend>) => setFriends(list => list.map(f => f.id === id ? { ...f, ...patch } : f))

  const submit = async () => {
    setTouched(true)
    if (problem || !quote || !mode || !vendorId || saving) return
    setSaving(true); setError("")
    try {
      const saved = await send(playersUrl(BOOKING_URL, vendorId, bookingId), "POST",
        joinBody({ friends, mode, quote, customAmount, payment, requestId: requestId.current }))
      toast.success(`${friends.map(f => f.name.trim()).join(", ")} added. ${formatRupees(saved.join.amount)} ${payment === "pay_at_cafe" ? "added to the bill" : payment === "monthly_credit" ? "added to credit" : "paid"}.`)
      onDone(); onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add the players.")
      if ((e as { code?: string }).code === "price_changed") void load()
    } finally { setSaving(false) }
  }

  const priceCard = (value: ChargeMode, title: string, detail: string, price: number | undefined) => (
    <button key={value} type="button" role="radio" aria-checked={mode === value} disabled={price === undefined} onClick={() => setMode(value)}
      className={cn("flex min-h-[76px] flex-col justify-between rounded-lg border px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        mode === value ? "border-primary bg-primary/10" : "border-border bg-card hover:border-primary/60")}>
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-foreground">{title}</span>
        {!quote?.price_missing && price !== undefined && <span className="text-base font-semibold tabular-nums text-foreground">{formatRupees(price)}</span>}
      </span>
      <span className="text-xs tabular-nums text-muted-foreground">{detail}</span>
    </button>
  )

  return (
    <Dialog open onOpenChange={next => { if (!next && !saving) onClose() }}>
      <DialogContent className="max-h-[92vh] w-[95vw] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-xl">Add players</DialogTitle>
          <DialogDescription>
            {station}{data ? ` · ${clock(data.booked_start)} – ${clock(data.booked_end)} · ${data.player_count} playing now: ${data.players.map(p => p.name || "name not added").join(", ")}` : ""}
          </DialogDescription>
        </DialogHeader>

        {data && !data.can_add ? (
          <p role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-sm text-amber-200">{data.blocked_reason}</p>
        ) : (
          <form className="space-y-5" onSubmit={e => { e.preventDefault(); void submit() }}>
            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-medium text-foreground">Who joined?</legend>
              {friends.map((friend, index) => (
                <div key={friend.id} className="flex items-center gap-2">
                  <input autoFocus={index === friends.length - 1} value={friend.name} onChange={e => update(friend.id, { name: e.target.value })}
                    aria-invalid={touched && !friend.name.trim()} placeholder="Name" aria-label={`Friend ${index + 1} name`}
                    className={cn(FIELD, "flex-1", touched && !friend.name.trim() && "border-red-500/60")} />
                  <input type="tel" inputMode="tel" value={friend.phone} onChange={e => update(friend.id, { phone: e.target.value })}
                    placeholder="Mobile (optional)" aria-label={`Friend ${index + 1} mobile number`} className={cn(FIELD, "flex-1", phoneProblem(friend.phone) && touched && "border-red-500/60")} />
                  {friends.length > 1 && (
                    <button type="button" aria-label={`Remove friend ${index + 1}`} onClick={() => setFriends(list => list.filter(f => f.id !== friend.id))}
                      className="grid h-10 w-9 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><X className="h-4 w-4" /></button>
                  )}
                </div>
              ))}
              {friends.length < room
                ? <Button type="button" variant="ghost" size="sm" onClick={() => setFriends(list => [...list, newFriend()])}><Plus />Another friend</Button>
                : data && <p className="text-xs text-muted-foreground">{station} takes up to {data.max_players} players.</p>}
            </fieldset>

            <fieldset>
              <legend className="mb-2 text-sm font-medium text-foreground">Charge them for</legend>
              <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Charge them for">
                {priceCard("whole", "Whole slot", whole ? `${clock(whole.from)} – ${clock(whole.until)} · ${durationLabel(whole.minutes)}` : "Checking…", whole?.amount)}
                {priceCard("remaining", "Only time left", left ? `${clock(left.from)} – ${clock(left.until)} · ${durationLabel(left.minutes)}` : quote ? "No part of the slot has passed, or none is left" : "Checking…", left?.amount)}
              </div>
              {mode === "remaining" && (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <span>Joined at</span>
                  <TimeField value={joinedClock || clockFromIso(quote?.joined_at)} onValueChange={setJoinedClock} minuteStep={1} aria-label="Joined at" />
                  {joinedClock && <Button type="button" size="sm" variant="ghost" onClick={() => setJoinedClock("")}>Use now</Button>}
                </div>
              )}
              {quote?.price_missing && (
                <label className="mt-3 block text-sm text-amber-200">{quote.price_missing}
                  <input inputMode="numeric" value={customAmount} onChange={e => setCustomAmount(e.target.value)} placeholder="Amount in ₹" className={cn(FIELD, "mt-1.5 text-foreground")} />
                </label>
              )}
            </fieldset>

            <fieldset>
              <legend className="mb-2 text-sm font-medium text-foreground">Payment</legend>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Payment">
                {JOIN_PAYMENTS.map(option => (
                  <button key={option.value} type="button" role="radio" aria-checked={payment === option.value} onClick={() => setPayment(option.value)}
                    className={cn("h-10 rounded-lg border px-3 text-sm font-medium transition-colors",
                      payment === option.value ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:border-primary/60 hover:text-foreground")}>
                    {option.label}
                  </button>
                ))}
              </div>
            </fieldset>

            {chosen && !quote?.price_missing && (
              <dl className="space-y-1 rounded-lg border border-border bg-muted/25 px-3 py-2.5 text-xs tabular-nums">
                {quote?.rate && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{quote.rate.name}, full slot: {quote.players_before} to {quote.players_after} players</dt><dd>{formatRupees(quote.rate.price_before)} to {formatRupees(quote.rate.price_after)}</dd></div>}
                {chosen.controllers > 0 && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Extra controllers</dt><dd>{formatRupees(chosen.controllers)}</dd></div>}
                {chosen.discount > 0 && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Member discount {quote?.member_discount_percent}%</dt><dd className="text-emerald-400">−{formatRupees(chosen.discount)}</dd></div>}
              </dl>
            )}
            {(error || (touched && problem)) && <p role="alert" className="text-sm text-red-400">{error || problem}</p>}
            <Button type="submit" size="lg" className="w-full" disabled={saving || (!data && !error)}>
              {saving || loading && !quote ? <Loader2 className="animate-spin" /> : <UserPlus />}
              {saving ? "Adding…" : `Add ${count} player${count > 1 ? "s" : ""}${amount !== null ? ` · ${formatRupees(amount)}` : ""}`}
            </Button>
          </form>
        )}
        {error && !data && <Button type="button" variant="outline" onClick={() => void load()}>Try again</Button>}
      </DialogContent>
    </Dialog>
  )
}
