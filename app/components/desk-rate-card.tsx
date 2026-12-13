"use client"
import { buttonVariants } from "@/components/ui/button-variants";
import { useEffect, useState, type ReactNode } from "react"
import { RateCardsOverview } from "./rate-card-view"
import { BOOKING_URL } from "@/src/config/env"
import { creditAuthHeaders } from "@/lib/credit-auth"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { MoreHorizontal } from "lucide-react"
import { RateCardSheet } from "./rate-card-sheet"
import { InlineSkeleton } from "@/components/ui/section-skeleton"

export type PriceRule = { min_minutes: number; max_minutes: number | null; min_players: number; max_players: number; amount: string; unit_minutes: number; per_player: boolean }
export type RateDefinition = { console_ids?: number[]; name: string; model_name: string; screen_size_inches: number | null; game_variant: string; controllers_included: boolean; rules: PriceRule[] }
export type DeskCard = { game_id: number; profile: string; definition: RateDefinition; revision: number; is_active: boolean; archived: boolean; pricing_mode?: "slot" | "variants" }
export const rateLabel = (card: DeskCard) => [card.definition.name, card.definition.screen_size_inches ? `${card.definition.screen_size_inches}″ TV` : "", card.definition.game_variant].filter(Boolean).join(" · ")

export function useDeskCards(vendor: number | null, revision = 0) {
  const [cards, setCards] = useState<DeskCard[]>([])
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(!!vendor)
  useEffect(() => {
    const abort = new AbortController()
    setLoading(!!vendor); setCards([]); setError("")
    if (vendor) fetch(`${BOOKING_URL}/api/vendor/${vendor}/desk-rates`, { headers: creditAuthHeaders(), signal: abort.signal })
      .then(async response => {
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw Error(data.error || "Unable to load rates.")
        if (!Array.isArray(data) || data.some(card => !card.definition || !Array.isArray(card.definition.rules))) throw Error("The pricing service needs the custom pricing update. Please reload after deployment.")
        if (!abort.signal.aborted) setCards(data)
      }).catch(e => { if (!abort.signal.aborted) setError(e.message) })
      .finally(() => { if (!abort.signal.aborted) setLoading(false) })
    return () => abort.abort()
  }, [vendor, revision])
  return { cards, error, loading }
}

export function deskSubtotal(card: DeskCard, minutes: number, players: number) {
  if (!Number.isFinite(minutes) || minutes <= 0 || !Number.isInteger(players) || players < 1) return null
  const matches = card.definition.rules.filter(r => minutes >= r.min_minutes && (r.max_minutes === null || minutes <= r.max_minutes) && players >= r.min_players && players <= r.max_players)
  if (matches.length !== 1) return null
  const rule = matches[0]
  if (!Number.isInteger(rule.unit_minutes) || rule.unit_minutes < 0 || !/^\d+(\.\d{1,2})?$/.test(rule.amount)) return null
  const cents = Math.round(Number(rule.amount) * 100)
  const seconds = Math.round(minutes * 60)
  if (!Number.isSafeInteger(cents) || cents < 0 || !Number.isSafeInteger(seconds) || !rule.amount.trim()) return null
  const numerator = BigInt(cents) * BigInt(rule.per_player ? players : 1) * BigInt(rule.unit_minutes ? seconds : 1)
  const denominator = BigInt(rule.unit_minutes ? rule.unit_minutes * 60 : 1)
  const rounded = (numerator * BigInt(2) + denominator) / (denominator * BigInt(2))
  const total = Number(rounded)
  return Number.isSafeInteger(total) ? total / 100 : null
}

/** App/kiosk price per slot that matches a standard card with one plain time price (whole rupees), else null. */
export function appSlotPriceFor(definition: Pick<RateDefinition, "game_variant" | "rules">, slotMinutes: number | null) {
  if (!slotMinutes || slotMinutes <= 0 || definition.game_variant?.trim() || definition.rules.length !== 1) return null
  const rule = definition.rules[0]
  if (rule.per_player || !rule.unit_minutes || rule.min_minutes > 1 || rule.max_minutes !== null || rule.min_players > 1) return null
  const amount = Number(rule.amount)
  if (!rule.amount || !Number.isFinite(amount) || amount <= 0) return null
  const price = Math.round((amount * slotMinutes) / rule.unit_minutes)
  return price >= 1 && price <= 10000 ? price : null
}

/** Price of one app/kiosk slot on a standard card: what the desk charges 1 player for one slot, in whole rupees. null for game rates or when no price covers that length. */
export function cardSlotPrice(definition: Pick<RateDefinition, "game_variant" | "rules">, slotMinutes: number | null | undefined) {
  if (!slotMinutes || slotMinutes <= 0 || definition.game_variant?.trim()) return null
  const value = deskSubtotal({ definition } as DeskCard, slotMinutes, 1)
  if (value === null) return null
  const price = Math.round(value)
  return price >= 1 && price <= 10000 ? price : null
}

export const gameRateKey = (value = "") => value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "")

export function resolveSessionRate(cards: DeskCard[], minutes: number, players: number, choice = "", selectedGame = "") {
  const eligible: DeskCard[] = []
  let defaultCard: DeskCard | undefined
  let lowestSubtotal = Infinity

  const active = cards.filter(card => card.is_active !== false && !card.archived && (card.pricing_mode !== "slot" || !!gameRateKey(card.definition.game_variant)))
  const gameKey = gameRateKey(selectedGame)
  const special = gameKey ? active.filter(card => gameRateKey(card.definition.game_variant) === gameKey) : []
  // Scope before duration/player matching: never replace a missing premium rule with a cheaper standard rate.
  const scoped = special.length ? special : active.filter(card => !gameRateKey(card.definition.game_variant))
  for (const card of scoped) {
    const subtotal = deskSubtotal(card, minutes, players)
    if (subtotal === null) continue

    eligible.push(card)
    if (subtotal < lowestSubtotal) {
      defaultCard = card
      lowestSubtotal = subtotal
    }
  }

  return { eligible, card: eligible.find(card => card.profile === choice) ?? defaultCard }
}

export default function DeskRateEditor({ vendor, games, baseRate, title, slotPrice, slotMinutes, onSyncAppPrice, onChanged }: { vendor: number | null; games: { id: number; game_name: string }[]; baseRate?: ReactNode; title?: string; slotPrice?: number; slotMinutes?: number | null; onSyncAppPrice?: (price: number) => Promise<void>; onChanged?: () => void }) {
  const [revision, setRevision] = useState(0)
  const refresh = (update: (n: number) => number) => { setRevision(update); onChanged?.() }
  const { cards, error, loading } = useDeskCards(vendor, revision)
  const [game, setGame] = useState(String(games[0]?.id || ""))
  const [modeDraft, setModeDraft] = useState<"slot" | "variants" | null>(null)
  // The rate card drawer: null = closed; otherwise what it opens with (new, copy or edit).
  const [sheet, setSheet] = useState<{ editing: DeskCard | null; initial?: Partial<RateDefinition> } | null>(null)
  const editing = sheet?.editing ?? null
  const [status, setStatus] = useState("")
  const [saving, setSaving] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  useEffect(() => { if (games.length && !games.some(item => String(item.id) === game)) setGame(String(games[0].id)) }, [games, game])
  const gameCards = cards.filter(card => card.game_id === Number(game))
  const savedMode = gameCards[0]?.pricing_mode ?? (gameCards.some(card => card.is_active && !card.archived && !card.definition.game_variant) ? "variants" : "slot")
  const mode = modeDraft ?? savedMode
  const input = "h-9 w-full rounded-md border bg-background px-2 text-sm"
  const button = buttonVariants({ variant: "outline", size: "sm" })
  const busy = loading || saving || !!error
  const endpoint = `${BOOKING_URL}/api/vendor/${vendor}/desk-rates`
  const deviceName = title || games.find(item => String(item.id) === game)?.game_name || "this device"
  const appHour = slotPrice != null && slotPrice > 0 && slotMinutes ? (slotPrice * 60) / slotMinutes : null
  async function write(url: string, method: string, body: unknown) {
    const response = await fetch(url, { method, headers: creditAuthHeaders(), body: JSON.stringify(body) })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) throw Error(result.error || "Could not save pricing.")
    return result
  }
  async function maintain(card: DeskCard, changes: { archived?: boolean; is_active?: boolean }) {
    setSaving(true); setStatus("")
    try {
      await write(endpoint, "PATCH", { game_id: card.game_id, profile: card.profile, revision: card.revision, ...changes })
      if (editing?.profile === card.profile) closeDrawer()
      setModeDraft(null); refresh(n => n + 1)
      setStatus(changes.archived ? `“${rateLabel(card)}” archived. Show archived to restore it.` : changes.archived === false ? `“${rateLabel(card)}” restored.` : changes.is_active ? `“${rateLabel(card)}” is on.` : `“${rateLabel(card)}” is off. Staff can't pick it for new bookings.`)
    } catch (e) { setStatus(e instanceof Error ? e.message : "Could not update rate.") }
    finally { setSaving(false) }
  }
  function startNew() { setSheet({ editing: null }); setStatus("") }
  function edit(card: DeskCard, duplicate = false) {
    setSheet(duplicate ? { editing: null, initial: { ...card.definition, name: card.definition.name + " copy" } } : { editing: card })
    setStatus("")
  }
  function closeDrawer() { setSheet(null) }
  async function chooseMode(next: "slot" | "variants") {
    if (next === mode) return
    if (next === "variants" && !gameCards.some(card => !card.archived)) { setModeDraft(next); startNew(); setStatus("Create your first rate card to switch to rate cards."); return }
    setSaving(true); setStatus("")
    try { await write(endpoint + "/mode", "PUT", { game_id: Number(game), mode: next }); setModeDraft(null); closeDrawer(); refresh(n => n + 1); setStatus(next === "slot" ? "Staff now charge one price per slot. Your rate cards are kept." : "Staff now charge from your rate cards.") }
    catch (e) { setStatus(e instanceof Error ? e.message : "Could not change pricing.") }
    finally { setSaving(false) }
  }
  // Price of one app slot on this card, e.g. a 30-min slot on "1 Hour PC" = ₹50. null if the card has no price for that length.
  const appPriceFromCard = (card: DeskCard) => card.archived ? null : cardSlotPrice(card.definition, slotMinutes)
  async function applyAsAppPrice(card: DeskCard) {
    const price = appPriceFromCard(card)
    if (price === null || !onSyncAppPrice) return
    setSaving(true); setStatus("")
    try { await onSyncAppPrice(price); setStatus(`App and kiosk now charge ₹${price} per ${slotMinutes}-min slot, the same as “${rateLabel(card)}” at the desk.`) }
    catch (e) { setStatus(e instanceof Error ? e.message : "Could not update the app price.") }
    finally { setSaving(false) }
  }
  const differentFromApp = appHour === null ? [] : gameCards.filter(card => !card.archived && card.is_active).filter(card => {
    const hour = deskSubtotal(card, 60, 1)
    return hour !== null && Math.abs(hour - appHour) >= 0.5
  })
  const choice = (key: "slot" | "variants", heading: string, body: string) => (
    <button type="button" role="radio" aria-checked={mode === key} aria-label={key === "slot" ? "One price per slot" : "Rate cards"} disabled={busy} onClick={() => chooseMode(key)}
      className={`flex-1 rounded-lg border p-3 text-left transition-colors disabled:opacity-60 ${mode === key ? "border-primary bg-primary/10 ring-1 ring-primary/40" : "border-border hover:bg-muted/40"}`}>
      <span className="flex items-center gap-2 text-sm font-semibold"><span className={`h-3.5 w-3.5 rounded-full border-2 ${mode === key ? "border-primary bg-primary" : "border-muted-foreground"}`} />{heading}</span>
      <span className="mt-1 block text-xs text-muted-foreground">{body}</span>
    </button>
  )
  // One Edit button per card; everything else lives in the ··· menu so the table stays calm.
  const cardActions = (card: DeskCard) => {
    if (card.archived) return <button className={button} disabled={busy} onClick={() => maintain(card, { archived: false })}>Restore</button>
    const appPrice = onSyncAppPrice ? appPriceFromCard(card) : null
    const isAppCard = appPrice !== null && appPrice === slotPrice && !card.definition.game_variant && card.is_active
    return <>
      <button className={button} disabled={busy} onClick={() => edit(card)}>Edit</button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><button className={`${button} px-2`} disabled={busy} aria-label={`More for ${rateLabel(card)}`}><MoreHorizontal className="h-4 w-4" /></button></DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-60">
          {appPrice !== null && !isAppCard && <DropdownMenuItem onSelect={() => applyAsAppPrice(card)}>Use for app & kiosk <span className="ml-auto text-xs text-muted-foreground">₹{appPrice}/slot</span></DropdownMenuItem>}
          <DropdownMenuItem onSelect={() => edit(card, true)}>Make a copy</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => maintain(card, { is_active: !card.is_active })}>{card.is_active ? "Turn off" : "Turn on"}</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-red-400 focus:text-red-300" onSelect={() => maintain(card, { archived: true })}>Archive</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {isAppCard && <span title={`The app and kiosk charge ₹${slotPrice} per ${slotMinutes}-min slot, the same as this card.`} className="self-center rounded bg-emerald-500/15 px-1.5 py-px text-[11px] text-emerald-300">App & kiosk price</span>}
    </>
  }
  return <section className="space-y-4 rounded-lg border bg-card p-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">{deviceName} · desk pricing</h2><span className="text-xs text-muted-foreground">{error ? "Pricing unavailable" : loading ? <InlineSkeleton className="w-24" label="Loading pricing" /> : savedMode === "variants" ? "Using rate cards" : "Using one price per slot"}</span></div>
    {games.length > 1 && <label className="block text-sm">Device<select className={input} value={game} onChange={e => { setGame(e.target.value); closeDrawer(); setModeDraft(null) }}>{games.map(item => <option key={item.id} value={item.id}>{item.game_name}</option>)}</select></label>}
    <div className="space-y-2">
      <p className="text-sm font-medium">How do staff charge for {deviceName} at the desk?</p>
      <div className="flex flex-col gap-2 sm:flex-row" role="radiogroup" aria-label="Dashboard pricing rule">
        {choice("slot", "One price per slot", slotPrice != null ? `Same as the app: ₹${slotPrice} per slot. Best when every station costs the same.` : "Same as the app price. Best when every station costs the same.")}
        {choice("variants", "Rate cards", "Different prices by time, group size, TV size, private room or game.")}
      </div>
    </div>
    {mode === "slot" && baseRate}
    {(mode === "variants" || gameCards.length > 0) && <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><span className="text-sm font-medium">Rate cards</span><span className="block text-xs text-muted-foreground">{mode === "slot" ? "Not in use while one price per slot is on." : slotPrice != null && slotMinutes ? `App & kiosk charge ₹${slotPrice} per ${slotMinutes}-min slot. The card marked “App & kiosk price” matches it.` : "Staff pick from the cards that are on."}</span></div>
        <div className="flex gap-2"><button className={button} disabled={busy} onClick={() => setShowArchived(!showArchived)}>{showArchived ? "Hide archived" : "Show archived"}</button><button className={buttonVariants({ size: "sm" })} disabled={busy || !game} onClick={startNew}>+ New rate card</button></div>
      </div>
      {(() => {
        const shown = gameCards.filter(card => showArchived || !card.archived)
        const standard = shown.filter(card => !card.definition.game_variant)
        const gameRates = shown.filter(card => !!card.definition.game_variant)
        const group = (heading: string, hint: string, list: DeskCard[]) => list.length > 0 && <div className="space-y-2">
          <div><span className="text-sm font-semibold">{heading}</span><span className="ml-2 text-xs text-muted-foreground">{list.length} card{list.length === 1 ? "" : "s"} · {hint}</span></div>
          <RateCardsOverview cards={list} actions={cardActions} />
        </div>
        return <>
          {group("Standard rates", "every game", standard)}
          {group("Game rates", "only when staff pick that game", gameRates)}
        </>
      })()}
      {!gameCards.length && !sheet && <button type="button" onClick={startNew} disabled={busy || !game} className="w-full rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground hover:bg-muted/30">No rate cards yet. <span className="text-primary">Create your first one</span> in under a minute.</button>}
      {mode === "variants" && differentFromApp.length > 0 && appHour !== null && <p role="note" className="rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-200">The app and kiosk charge ₹{Math.round(appHour * 100) / 100} for 1 hour. {differentFromApp.map(card => `${rateLabel(card)} (₹${deskSubtotal(card, 60, 1)})`).join(", ")} {differentFromApp.length > 1 ? "charge" : "charges"} a different amount at the desk only. Use the ··· menu on a card and pick “Use for app & kiosk” to match.</p>}
    </>}
    <RateCardSheet vendor={vendor} gameId={Number(game)} deviceName={deviceName} slotPrice={slotPrice} slotMinutes={slotMinutes} cards={gameCards}
      open={!!sheet} editing={editing} initial={sheet?.initial} disabled={busy} onSyncAppPrice={onSyncAppPrice}
      onOpenChange={open => { if (!open) { closeDrawer(); setModeDraft(null) } }}
      onSaved={saved => { closeDrawer(); setModeDraft(null); refresh(n => n + 1); setStatus(saved.message + saved.appNote) }} />
    <p role="status" className="text-xs text-muted-foreground">{error || status || (mode === "slot" ? "Bill = price per slot × slots booked. Offers and extras show on the bill." : "Only cards that are on can be used for new bookings. Existing bookings keep their price.")}</p>
    {error && <button className={button} onClick={() => refresh(n => n + 1)}>Reload rates</button>}
  </section>
}
