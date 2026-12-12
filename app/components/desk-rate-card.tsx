"use client"
import { buttonVariants } from "@/components/ui/button-variants";
import { useEffect, useState, type ReactNode } from "react"
import { ConsoleLinks } from "./desk-console-mapping"
import { RateCardsOverview } from "./rate-card-view"
import { BOOKING_URL } from "@/src/config/env"
import { creditAuthHeaders } from "@/lib/credit-auth"
import { overlappingRules, ruleTemplate, ruleUnitChoice } from "@/lib/pricing-setup"
import { durationRange, playersLabel, rulePrice } from "@/lib/rate-card-view"
import { InlineSkeleton } from "@/components/ui/section-skeleton"

export type PriceRule = { min_minutes: number; max_minutes: number | null; min_players: number; max_players: number; amount: string; unit_minutes: number; per_player: boolean }
export type RateDefinition = { console_ids?: number[]; name: string; model_name: string; screen_size_inches: number | null; game_variant: string; controllers_included: boolean; rules: PriceRule[] }
export type DeskCard = { game_id: number; profile: string; definition: RateDefinition; revision: number; is_active: boolean; archived: boolean; pricing_mode?: "slot" | "variants" }
// Any group size by default: a 1–1 player range silently left group bookings without a price.
const blankRule = (): PriceRule => ({ min_minutes: 1, max_minutes: null, min_players: 1, max_players: 1000, amount: "", unit_minutes: 60, per_player: false })
const blankDefinition = (): RateDefinition => ({ name: "", model_name: "", screen_size_inches: null, game_variant: "", controllers_included: false, rules: [blankRule()] })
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

const UNIT_OPTIONS: [string, string][] = [["60", "hour"], ["30", "30 min"], ["15", "15 min"], ["session", "whole session (flat)"], ["custom", "custom minutes…"]]

export default function DeskRateEditor({ vendor, games, baseRate, title, slotPrice, slotMinutes, onSyncAppPrice, onChanged }: { vendor: number | null; games: { id: number; game_name: string }[]; baseRate?: ReactNode; title?: string; slotPrice?: number; slotMinutes?: number | null; onSyncAppPrice?: (price: number) => Promise<void>; onChanged?: () => void }) {
  const [revision, setRevision] = useState(0)
  const refresh = (update: (n: number) => number) => { setRevision(update); onChanged?.() }
  const { cards, error, loading } = useDeskCards(vendor, revision)
  const [game, setGame] = useState(String(games[0]?.id || ""))
  const [modeDraft, setModeDraft] = useState<"slot" | "variants" | null>(null)
  const [draft, setDraft] = useState<RateDefinition | null>(null)
  const [editing, setEditing] = useState<DeskCard | null>(null)
  const [status, setStatus] = useState("")
  const [saving, setSaving] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const [previewMinutes, setPreviewMinutes] = useState(60)
  const [previewPlayers, setPreviewPlayers] = useState(1)
  const [gameScoped, setGameScoped] = useState(false)
  useEffect(() => { if (games.length && !games.some(item => String(item.id) === game)) setGame(String(games[0].id)) }, [games, game])
  const gameCards = cards.filter(card => card.game_id === Number(game))
  const savedMode = gameCards[0]?.pricing_mode ?? (gameCards.some(card => card.is_active && !card.archived && !card.definition.game_variant) ? "variants" : "slot")
  const mode = modeDraft ?? savedMode
  const input = "h-9 w-full rounded-md border bg-background px-2 text-sm"
  const inline = "h-9 rounded-md border bg-background px-2 text-sm"
  const button = buttonVariants({ variant: "outline", size: "sm" })
  const busy = loading || saving || !!error
  const endpoint = `${BOOKING_URL}/api/vendor/${vendor}/desk-rates`
  const deviceName = title || games.find(item => String(item.id) === game)?.game_name || "this device"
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
      if (editing?.profile === card.profile) { setEditing(null); setDraft(null) }
      setModeDraft(null); refresh(n => n + 1); setStatus("Rate updated.")
    } catch (e) { setStatus(e instanceof Error ? e.message : "Could not update rate.") }
    finally { setSaving(false) }
  }
  function startNew() { setEditing(null); setDraft(blankDefinition()); setGameScoped(false); setStatus("") }
  function edit(card: DeskCard, duplicate = false) {
    setEditing(duplicate ? null : card)
    setDraft({ ...card.definition, name: card.definition.name + (duplicate ? " copy" : ""), rules: card.definition.rules.map(rule => ({ ...rule })) })
    setGameScoped(!!card.definition.game_variant)
    setStatus("")
  }
  function updateRule(index: number, changes: Partial<PriceRule>) {
    setDraft(current => current && ({ ...current, rules: current.rules.map((rule, i) => i === index ? { ...rule, ...changes } : rule) }))
  }
  async function chooseMode(next: "slot" | "variants") {
    if (next === mode) return
    if (next === "variants" && !gameCards.some(card => !card.archived)) { setModeDraft(next); startNew(); setStatus("Create your first rate card to switch to rate cards."); return }
    setSaving(true); setStatus("")
    try { await write(endpoint + "/mode", "PUT", { game_id: Number(game), mode: next }); setModeDraft(null); setDraft(null); setEditing(null); refresh(n => n + 1); setStatus(next === "slot" ? "Staff now charge one price per slot. Your rate cards are kept." : "Staff now charge from your rate cards.") }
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
  const quote = draft ? deskSubtotal({ definition: draft } as DeskCard, previewMinutes, previewPlayers) : null
  // Saving the device's main standard card (its only active standard, non-game card) also sets the app/kiosk slot price,
  // so desk, app and kiosk charge the same. With several standard cards (e.g. 55″ and 65″) the app can't tell them apart,
  // so those stay desk only and keep the "Use for app & kiosk" button. Game rates never change the app price.
  const otherStandard = gameCards.some(card => !card.archived && card.is_active && !card.definition.game_variant && card.profile !== editing?.profile)
  const draftIsOn = !editing || (editing.is_active && !editing.archived)
  const appPriceFromDraft = draft && !gameScoped && !otherStandard && draftIsOn ? cardSlotPrice(draft, slotMinutes) : null
  const appHour = slotPrice != null && slotMinutes ? (slotPrice * 60) / slotMinutes : null
  const differentFromApp = appHour === null ? [] : gameCards.filter(card => !card.archived && card.is_active).filter(card => {
    const hour = deskSubtotal(card, 60, 1)
    return hour !== null && Math.abs(hour - appHour) >= 0.5
  })
  const overlaps = draft ? overlappingRules(draft.rules) : []
  const variants = [...new Set(gameCards.map(card => card.definition.game_variant).filter(Boolean))]
  const sizes = [...new Set(gameCards.map(card => card.definition.screen_size_inches).filter(Boolean))]
  const models = [...new Set(gameCards.map(card => card.definition.model_name).filter(Boolean))]
  const choice = (key: "slot" | "variants", heading: string, body: string) => (
    <button type="button" role="radio" aria-checked={mode === key} aria-label={key === "slot" ? "One price per slot" : "Rate cards"} disabled={busy} onClick={() => chooseMode(key)}
      className={`flex-1 rounded-lg border p-3 text-left transition-colors disabled:opacity-60 ${mode === key ? "border-primary bg-primary/10 ring-1 ring-primary/40" : "border-border hover:bg-muted/40"}`}>
      <span className="flex items-center gap-2 text-sm font-semibold"><span className={`h-3.5 w-3.5 rounded-full border-2 ${mode === key ? "border-primary bg-primary" : "border-muted-foreground"}`} />{heading}</span>
      <span className="mt-1 block text-xs text-muted-foreground">{body}</span>
    </button>
  )
  return <section className="space-y-4 rounded-lg border bg-card p-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">{deviceName} · desk pricing</h2><span className="text-xs text-muted-foreground">{error ? "Pricing unavailable" : loading ? <InlineSkeleton className="w-24" label="Loading pricing" /> : savedMode === "variants" ? "Using rate cards" : "Using one price per slot"}</span></div>
    {games.length > 1 && <label className="block text-sm">Device<select className={input} value={game} onChange={e => { setGame(e.target.value); setDraft(null); setEditing(null); setModeDraft(null) }}>{games.map(item => <option key={item.id} value={item.id}>{item.game_name}</option>)}</select></label>}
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
        <div><span className="text-sm font-medium">Rate cards</span>{mode === "slot" && <span className="block text-xs text-muted-foreground">Not in use while one price per slot is on.</span>}</div>
        <div className="flex gap-2"><button className={button} disabled={busy} onClick={() => setShowArchived(!showArchived)}>{showArchived ? "Hide archived" : "Show archived"}</button><button className={buttonVariants({ size: "sm" })} disabled={busy || !game} onClick={startNew}>+ New rate card</button></div>
      </div>
      {slotPrice != null && slotMinutes ? <p className="rounded-md border border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">App & kiosk price now: <b className="text-foreground">₹{slotPrice} per {slotMinutes}-min slot</b>. Saving your one standard rate card updates it automatically. With more than one standard card, press <b className="text-foreground">Use for app & kiosk</b> on the one the app should charge.</p> : null}
      {(() => {
        const shown = gameCards.filter(card => showArchived || !card.archived)
        const standard = shown.filter(card => !card.definition.game_variant)
        const gameRates = shown.filter(card => !!card.definition.game_variant)
        const group = (heading: string, hint: string, list: DeskCard[]) => list.length > 0 && <div className="space-y-2 rounded-lg border border-border p-3">
          <div><span className="text-sm font-semibold">{heading}</span><span className="ml-2 text-xs text-muted-foreground">{list.length} card{list.length === 1 ? "" : "s"}</span><span className="block text-xs text-muted-foreground">{hint}</span></div>
          <RateCardsOverview cards={list} actions={card => <>{!card.archived && <><button className={button} disabled={busy} onClick={() => edit(card)}>Edit</button><button className={button} disabled={busy} onClick={() => edit(card, true)}>Copy</button><button className={button} disabled={busy} onClick={() => maintain(card, { is_active: !card.is_active })}>{card.is_active ? "Turn off" : "Turn on"}</button>{onSyncAppPrice && appPriceFromCard(card) !== null && (appPriceFromCard(card) === slotPrice
            ? <span className="self-center rounded bg-emerald-500/15 px-1.5 py-px text-[11px] text-emerald-300">Same as app & kiosk</span>
            : <button className={buttonVariants({ size: "sm" })} disabled={busy} title={`Set the app and kiosk price to ₹${appPriceFromCard(card)} per ${slotMinutes}-min slot`} onClick={() => applyAsAppPrice(card)}>Use for app & kiosk (₹{appPriceFromCard(card)}/slot)</button>)}</>}
          <button className={button} disabled={busy} onClick={() => maintain(card, { archived: !card.archived })}>{card.archived ? "Restore" : "Archive"}</button></>} />
        </div>
        return <>
          {group("Standard rates", "Used for every game. Make one per TV size or room (e.g. 55″ TV, 65″ TV, Private room) and link the stations it covers.", standard)}
          {group("Game rates", "Used only when staff pick that game for a booking (e.g. GTA 6). Desk only: the app and kiosk keep the price per slot.", gameRates)}
        </>
      })()}
      {!gameCards.length && !draft && <p className="text-sm text-muted-foreground">No rate cards yet. Press “New rate card” to make one.</p>}
      {mode === "variants" && differentFromApp.length > 0 && appHour !== null && <p role="note" className="rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-200">The app and kiosk charge ₹{Math.round(appHour * 100) / 100} for 1 hour. {differentFromApp.map(card => `${rateLabel(card)} (₹${deskSubtotal(card, 60, 1)})`).join(", ")} {differentFromApp.length > 1 ? "charge" : "charges"} a different amount at the desk only. Press “Use for app & kiosk” on the standard card the app should charge.</p>}
    </>}
    {draft && <form className="space-y-4 rounded-lg border border-primary/30 p-3" onSubmit={async e => {
      e.preventDefault(); setSaving(true); setStatus("")
      try {
        if (gameScoped && !draft.game_variant.trim()) throw Error("Type the game this card is for, or choose “Every game”.")
        const definition = { ...draft, game_variant: gameScoped ? draft.game_variant.trim() : "", model_name: draft.model_name.trim() || draft.name.trim() }
        const profile = editing?.profile || "custom_" + crypto.randomUUID().replaceAll("-", "")
        await write(endpoint, "PUT", { game_id: Number(game), profile, revision: editing?.revision, definition })
        const saved = editing ? "Rate saved. Existing bookings keep their price." : definition.game_variant ? `Game rate for ${definition.game_variant} is on. Your standard rate is unchanged.` : "Rate card saved and turned on."
        let appNote = ""
        if (appPriceFromDraft !== null && appPriceFromDraft !== slotPrice && onSyncAppPrice) {
          try { await onSyncAppPrice(appPriceFromDraft); appNote = ` App & kiosk price updated to ₹${appPriceFromDraft} per ${slotMinutes}-min slot.` }
          catch (e) { appNote = ` ${e instanceof Error ? e.message : "The app & kiosk price could not be updated."} Press “Use for app & kiosk” to try again.` }
        }
        setDraft(null); setEditing(null); setModeDraft(null); refresh(n => n + 1); setStatus(saved + appNote)
      } catch (e) { setStatus(e instanceof Error ? e.message : "Could not save rate.") }
      finally { setSaving(false) }
    }}>
      <h3 className="text-sm font-semibold">{editing ? `Edit “${editing.definition.name}”` : "New rate card"}</h3>
      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">1 · What is this rate?</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs">Name staff will see<input required maxLength={120} className={input} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} placeholder="e.g. 55″ TV, Private room, GTA 6" /></label>
          <label className="text-xs">TV size in inches (optional)<input type="number" min={1} max={1000} step={1} list={`screens-${game}`} className={input} value={draft.screen_size_inches ?? ""} onChange={e => setDraft({ ...draft, screen_size_inches: e.target.value ? Number(e.target.value) : null })} placeholder="Any TV" /><datalist id={`screens-${game}`}>{sizes.map(size => <option key={size} value={size!} />)}</datalist></label>
        </div>
        <div className="space-y-1.5" role="radiogroup" aria-label="Use this rate for">
          <span className="text-xs">Use this rate for</span>
          <div className="flex flex-wrap gap-2">
            {([[false, "Every game (standard rate)"], [true, "Only one game"]] as const).map(([scoped, label]) => (
              <button key={label} type="button" role="radio" aria-checked={gameScoped === scoped} onClick={() => { setGameScoped(scoped); if (!scoped) setDraft({ ...draft, game_variant: "" }) }}
                className={`rounded-md border px-3 py-1.5 text-xs ${gameScoped === scoped ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground"}`}>{label}</button>
            ))}
            {gameScoped && <input aria-label="Game name" maxLength={120} list={`variants-${game}`} className={`${inline} h-8 w-48`} value={draft.game_variant} onChange={e => setDraft({ ...draft, game_variant: e.target.value })} placeholder="e.g. GTA 6" />}
            <datalist id={`variants-${game}`}>{variants.map(name => <option key={name} value={name} />)}</datalist>
          </div>
          <p className="text-xs text-muted-foreground">{gameScoped ? "Charged only when staff choose this game for a booking. Other games keep the standard rate." : "Your normal rate for every game."}</p>
        </div>
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5" checked={draft.controllers_included} onChange={e => setDraft({ ...draft, controllers_included: e.target.checked })} /><span>Extra controllers are free on this rate<span className="block text-muted-foreground">Leave off to charge extra controllers at your Extra controllers price.</span></span></label>
      </div>
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">2 · Which stations?</p>
        <ConsoleLinks vendor={vendor} game={Number(game)} screen={draft.screen_size_inches} value={draft.console_ids || []} onChange={ids => setDraft({ ...draft, console_ids: ids })} />
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">3 · Prices</p>
          <div className="flex flex-wrap gap-2">
            {!editing && <>
              <button type="button" className={button} onClick={() => setDraft({ ...draft, rules: ruleTemplate("hourly") as PriceRule[] })}>Simple hourly</button>
              <button type="button" className={button} onClick={() => setDraft({ ...draft, rules: ruleTemplate("per_player") as PriceRule[] })}>Per player hourly</button>
              <button type="button" className={button} onClick={() => setDraft({ ...draft, rules: ruleTemplate("packages") as PriceRule[] })}>1h / 2h packages</button>
            </>}
            <button type="button" disabled={draft.rules.length >= 100 || busy} className={button} onClick={() => setDraft({ ...draft, rules: [...draft.rules, blankRule()] })}>+ Add price</button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">One line per price. Use more lines for longer sessions or bigger groups. Leave “to” empty for no limit.</p>
        <div className="space-y-2">{draft.rules.map((rule, index) => { const unit = ruleUnitChoice(rule.unit_minutes); return <fieldset key={index} className="rounded-lg border p-3"><legend className="px-1 text-xs">Price {index + 1}</legend>
          <div className="flex flex-wrap items-end gap-2 text-xs">
            <label>Price ₹<input required aria-label={`Price ${index + 1} amount`} type="number" min={0} max={99999999} step="0.01" className={`${inline} w-24 text-right tabular-nums`} value={rule.amount} onChange={e => updateRule(index, { amount: e.target.value })} /></label>
            <label>per<select className={`${inline} w-44`} value={unit} onChange={e => updateRule(index, { unit_minutes: e.target.value === "session" ? 0 : e.target.value === "custom" ? (rule.unit_minutes && unit === "custom" ? rule.unit_minutes : 45) : Number(e.target.value) })}>{UNIT_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            {unit === "custom" && <label>minutes<input required type="number" min={1} max={10080} step={1} className={`${inline} w-20`} value={rule.unit_minutes || ""} onChange={e => updateRule(index, { unit_minutes: Number(e.target.value) })} /></label>}
            <label>for<select className={`${inline} w-32`} value={rule.per_player ? "player" : "group"} onChange={e => updateRule(index, { per_player: e.target.value === "player" })}><option value="group">the station</option><option value="player">each player</option></select></label>
            <span className="mx-1 self-center text-muted-foreground">when</span>
            <label>time from (min)<input required type="number" min={1} max={10080} step={1} className={`${inline} w-20`} value={rule.min_minutes} onChange={e => updateRule(index, { min_minutes: Number(e.target.value) })} /></label>
            <label>to (min)<input type="number" min={rule.min_minutes} max={10080} step={1} className={`${inline} w-24`} placeholder="no limit" value={rule.max_minutes ?? ""} onChange={e => updateRule(index, { max_minutes: e.target.value ? Number(e.target.value) : null })} /></label>
            <label>players<input required type="number" min={1} max={1000} step={1} className={`${inline} w-16`} value={rule.min_players} onChange={e => updateRule(index, { min_players: Number(e.target.value) })} /></label>
            <label>to<input required type="number" min={rule.min_players} max={1000} step={1} className={`${inline} w-20`} value={rule.max_players} onChange={e => updateRule(index, { max_players: Number(e.target.value) })} /></label>
            <button type="button" disabled={draft.rules.length === 1 || busy} className={`${button} ml-auto`} onClick={() => setDraft({ ...draft, rules: draft.rules.filter((_, i) => i !== index) })}>Remove</button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{rule.amount ? `${rulePrice(rule)} · ${durationRange(rule)} · ${rule.max_players >= 1000 ? `${rule.min_players}+ players` : playersLabel(rule)}` : "Enter a price."}</p>
        </fieldset> })}</div>
        {overlaps.length > 0 && <p role="alert" className="text-xs text-amber-400">Prices {overlaps.map(([a, b]) => `${a} and ${b}`).join(", ")} cover the same time and players. Change their times or player counts so each booking matches one price.</p>}
      </div>
      {appPriceFromDraft !== null && onSyncAppPrice && (
        <p className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs"><b>App & kiosk match this card</b><span className="block text-muted-foreground">{appPriceFromDraft === slotPrice ? `The app and kiosk already charge ₹${slotPrice} per ${slotMinutes}-min slot, the same as this card.` : `This is ${deviceName}’s main rate, so saving also changes the app and kiosk price${slotPrice != null ? ` from ₹${slotPrice}` : ""} to ₹${appPriceFromDraft} per ${slotMinutes}-min slot.`}</span></p>
      )}
      {draft && (gameScoped || otherStandard) && <p className="text-xs text-muted-foreground">{gameScoped ? "Game rates are charged at the desk only. The app and kiosk can’t pick a game, so they keep the normal price per slot." : "This device has more than one standard card, so this card is charged at the desk only. The app and kiosk keep the price per slot."}</p>}
      <div className="flex flex-wrap items-center gap-3 rounded-lg bg-muted/30 p-3 text-xs"><strong>Try it</strong><label>Minutes<input type="number" min={1} className={`${inline} w-24`} value={previewMinutes} onChange={e => setPreviewMinutes(Number(e.target.value))} /></label><label>Players<input type="number" min={1} max={1000} className={`${inline} w-24`} value={previewPlayers} onChange={e => setPreviewPlayers(Number(e.target.value))} /></label><span aria-live="polite" className="text-sm font-semibold">{quote === null ? "No price matches this time and group size" : `Gaming charge ₹${quote.toFixed(2)}`}</span><span className="text-muted-foreground">Before offers and extras.</span></div>
      <details className="text-xs"><summary className="cursor-pointer text-muted-foreground">More options</summary>
        <label className="mt-2 block max-w-sm">Group name for reports (optional)<input maxLength={120} list={`models-${game}`} className={input} value={draft.model_name} onChange={e => setDraft({ ...draft, model_name: e.target.value })} placeholder="Same as the card name" /><datalist id={`models-${game}`}>{models.map(name => <option key={name} value={name} />)}</datalist></label>
      </details>
      <div className="flex justify-end gap-2"><button type="button" className={button} disabled={saving} onClick={() => { setDraft(null); setEditing(null); setModeDraft(null) }}>Cancel</button><button disabled={busy || !game} className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-50">{saving ? "Saving…" : editing ? "Save changes" : "Save & turn on"}</button></div>
    </form>}
    <p role="status" className="text-xs text-muted-foreground">{error || status || (mode === "slot" ? "Bill = price per slot × slots booked. Offers and extras show on the bill." : "Only cards that are on can be used for new bookings. Existing bookings keep their price.")}</p>
    {error && <button className={button} onClick={() => refresh(n => n + 1)}>Reload rates</button>}
  </section>
}
