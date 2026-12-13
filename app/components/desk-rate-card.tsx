"use client"
import { buttonVariants } from "@/components/ui/button-variants";
import { useEffect, useState, type ReactNode } from "react"
import { ConsoleLinks } from "./desk-console-mapping"
import { RateCardsOverview } from "./rate-card-view"
import { BOOKING_URL } from "@/src/config/env"
import { creditAuthHeaders } from "@/lib/credit-auth"
import { overlappingRules, ruleTemplate, ruleUnitChoice } from "@/lib/pricing-setup"
import { BUILDER_STYLES, OFF_CHOICES, PREVIEW_MINUTES, PREVIEW_PLAYERS, SUGGESTED_OFF, buildRules, detectBuilder, friendlyPrice, suggestedCardName, type BuilderSettings } from "@/lib/rate-card-builder"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { MoreHorizontal } from "lucide-react"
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
const minutesText = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60} hour${m === 60 ? "" : "s"}`)
const rupees = (v: number) => `₹${Number.isInteger(v) ? v.toLocaleString("en-IN") : v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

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
  // Smart builder settings; null = the owner is editing price lines by hand.
  const [builder, setBuilder] = useState<BuilderSettings | null>(null)
  const [formError, setFormError] = useState("")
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
  function applyBuilder(next: BuilderSettings) {
    setBuilder(next)
    const rules = buildRules(next) as PriceRule[]
    setDraft(current => current && ({ ...current, rules: rules.length ? rules : [blankRule()] }))
  }
  function startNew() {
    const first: BuilderSettings = { style: "hourly", hourly: appHour ? friendlyPrice(appHour) : 0, off1: 0, off2: 0 }
    const rules = buildRules(first) as PriceRule[]
    setEditing(null); setDraft({ ...blankDefinition(), rules: rules.length ? rules : [blankRule()] }); setBuilder(first); setGameScoped(false); setFormError(""); setStatus("")
  }
  function edit(card: DeskCard, duplicate = false) {
    setEditing(duplicate ? null : card)
    setDraft({ ...card.definition, name: card.definition.name + (duplicate ? " copy" : ""), rules: card.definition.rules.map(rule => ({ ...rule })) })
    setBuilder(detectBuilder(card.definition.rules))
    setGameScoped(!!card.definition.game_variant)
    setFormError(""); setStatus("")
  }
  function closeDrawer() { setDraft(null); setEditing(null); setBuilder(null); setFormError("") }
  function updateRule(index: number, changes: Partial<PriceRule>) {
    setDraft(current => current && ({ ...current, rules: current.rules.map((rule, i) => i === index ? { ...rule, ...changes } : rule) }))
  }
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
  const quote = draft ? deskSubtotal({ definition: draft } as DeskCard, previewMinutes, previewPlayers) : null
  // Saving the device's main standard card (its only active standard, non-game card) also sets the app/kiosk slot price,
  // so desk, app and kiosk charge the same. With several standard cards (e.g. 55″ and 65″) the app can't tell them apart,
  // so those stay desk only and keep "Use for app & kiosk" in the card menu. Game rates never change the app price.
  const otherStandard = gameCards.some(card => !card.archived && card.is_active && !card.definition.game_variant && card.profile !== editing?.profile)
  const draftIsOn = !editing || (editing.is_active && !editing.archived)
  const appPriceFromDraft = draft && !gameScoped && !otherStandard && draftIsOn ? cardSlotPrice(draft, slotMinutes) : null
  const differentFromApp = appHour === null ? [] : gameCards.filter(card => !card.archived && card.is_active).filter(card => {
    const hour = deskSubtotal(card, 60, 1)
    return hour !== null && Math.abs(hour - appHour) >= 0.5
  })
  const overlaps = draft ? overlappingRules(draft.rules) : []
  const variants = [...new Set(gameCards.map(card => card.definition.game_variant).filter(Boolean))]
  const sizes = [...new Set(gameCards.map(card => card.definition.screen_size_inches).filter(Boolean))]
  const models = [...new Set(gameCards.map(card => card.definition.model_name).filter(Boolean))]
  const nameSuggestion = draft ? suggestedCardName({ screen: draft.screen_size_inches, game: gameScoped ? draft.game_variant : "", style: builder?.style ?? null, device: deviceName }) : ""
  const style = builder ? BUILDER_STYLES.find(item => item.key === builder.style) : undefined
  const perPlayer = !!draft?.rules.some(rule => rule.per_player || rule.min_players > 1)
  const previewPlayersList = perPlayer ? PREVIEW_PLAYERS : [1]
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
      {!gameCards.length && !draft && <button type="button" onClick={startNew} disabled={busy || !game} className="w-full rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground hover:bg-muted/30">No rate cards yet. <span className="text-primary">Create your first one</span> in under a minute.</button>}
      {mode === "variants" && differentFromApp.length > 0 && appHour !== null && <p role="note" className="rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-200">The app and kiosk charge ₹{Math.round(appHour * 100) / 100} for 1 hour. {differentFromApp.map(card => `${rateLabel(card)} (₹${deskSubtotal(card, 60, 1)})`).join(", ")} {differentFromApp.length > 1 ? "charge" : "charges"} a different amount at the desk only. Use the ··· menu on a card and pick “Use for app & kiosk” to match.</p>}
    </>}
    <Sheet open={!!draft} onOpenChange={open => { if (!open && !saving) { closeDrawer(); setModeDraft(null) } }}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-2xl">
        {draft && <form className="flex min-h-0 flex-1 flex-col" onSubmit={async e => {
          e.preventDefault(); setSaving(true); setStatus(""); setFormError("")
          try {
            if (gameScoped && !draft.game_variant.trim()) throw Error("Type the game this card is for, or choose “Every game”.")
            const name = draft.name.trim() || nameSuggestion
            const definition = { ...draft, name, game_variant: gameScoped ? draft.game_variant.trim() : "", model_name: draft.model_name.trim() || name }
            const profile = editing?.profile || "custom_" + crypto.randomUUID().replaceAll("-", "")
            await write(endpoint, "PUT", { game_id: Number(game), profile, revision: editing?.revision, definition })
            const saved = editing ? "Rate saved. Existing bookings keep their price." : definition.game_variant ? `Game rate for ${definition.game_variant} is on. Your standard rate is unchanged.` : `“${name}” saved and turned on.`
            let appNote = ""
            if (appPriceFromDraft !== null && appPriceFromDraft !== slotPrice && onSyncAppPrice) {
              try { await onSyncAppPrice(appPriceFromDraft); appNote = ` App & kiosk price updated to ₹${appPriceFromDraft} per ${slotMinutes}-min slot.` }
              catch (e) { appNote = ` ${e instanceof Error ? e.message : "The app & kiosk price could not be updated."} Use the card's ··· menu to try again.` }
            }
            closeDrawer(); setModeDraft(null); refresh(n => n + 1); setStatus(saved + appNote)
          } catch (e) { setFormError(e instanceof Error ? e.message : "Could not save rate.") }
          finally { setSaving(false) }
        }}>
          <SheetHeader className="border-b border-border px-6 py-4 text-left">
            <SheetTitle>{editing ? `Edit “${editing.definition.name}”` : `New rate card · ${deviceName}`}</SheetTitle>
            <SheetDescription>{editing ? "Changes apply to new bookings. Existing bookings keep their price." : "Pick a style, type your hourly price, and we fill in the rest."}</SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5">
            {/* 1 · Style */}
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">1 · How should it charge?</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Rate style">
                {BUILDER_STYLES.map(item => {
                  const active = builder?.style === item.key
                  return <button key={item.key} type="button" role="radio" aria-checked={active} onClick={() => {
                    const [off1, off2] = SUGGESTED_OFF[item.key]
                    const hourly = builder?.hourly || (draft.rules[0]?.amount ? Number(draft.rules[0].amount) : 0) || (appHour ? friendlyPrice(appHour) : 0)
                    applyBuilder({ style: item.key, hourly, off1, off2 })
                  }} className={`rounded-lg border p-3 text-left transition-colors ${active ? "border-primary bg-primary/10 ring-1 ring-primary/40" : "border-border hover:bg-muted/40"}`}>
                    <span className="block text-sm font-semibold">{item.title}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">{item.hint}</span>
                  </button>
                })}
                <button type="button" role="radio" aria-checked={!builder} onClick={() => setBuilder(null)}
                  className={`rounded-lg border p-3 text-left transition-colors ${!builder ? "border-primary bg-primary/10 ring-1 ring-primary/40" : "border-border hover:bg-muted/40"}`}>
                  <span className="block text-sm font-semibold">Custom</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">Write each price line yourself.</span>
                </button>
              </div>
            </div>

            {/* 2 · Price */}
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">2 · Price</p>
              {builder ? <>
                <div className="flex flex-wrap items-end gap-3">
                  <label className="text-xs">{builder.style === "per_player" || builder.style === "group_cheaper" ? "Price per player per hour" : "Price per hour"}
                    <span className="mt-1 flex items-center rounded-md border bg-background pl-2 focus-within:ring-1 focus-within:ring-primary"><span className="text-sm text-muted-foreground">₹</span>
                      <input required aria-label="Hourly price" type="number" min={1} max={100000} step={1} inputMode="numeric" autoFocus className="h-10 w-32 bg-transparent px-2 text-lg font-semibold tabular-nums outline-none" value={builder.hourly || ""} onChange={e => applyBuilder({ ...builder, hourly: Number(e.target.value) })} placeholder="0" />
                    </span>
                  </label>
                  {appHour !== null && friendlyPrice(appHour) !== builder.hourly && <button type="button" className={`${button} h-10`} onClick={() => applyBuilder({ ...builder, hourly: friendlyPrice(appHour) })}>Use app price · ₹{friendlyPrice(appHour)}/hr</button>}
                </div>
                {style?.tiers && <div className="grid gap-3 sm:grid-cols-2">
                  {style.tiers.map((label, i) => {
                    const key = i === 0 ? "off1" : "off2"
                    return <div key={label} className="space-y-1.5">
                      <span className="text-xs">{label} · discount</span>
                      <div className="flex flex-wrap gap-1">{OFF_CHOICES.map(pct => (
                        <button key={pct} type="button" aria-pressed={builder[key] === pct} onClick={() => applyBuilder({ ...builder, [key]: pct })}
                          className={`rounded-md border px-2 py-1 text-xs tabular-nums ${builder[key] === pct ? "border-primary bg-primary/15 text-primary" : "text-muted-foreground hover:bg-muted/40"}`}>{pct ? `${pct}%` : "None"}</button>
                      ))}</div>
                    </div>
                  })}
                </div>}
                {builder.hourly > 0 && <ul className="space-y-1 rounded-lg border border-border bg-muted/20 p-3 text-xs">
                  {draft.rules.map((rule, i) => <li key={i} className="flex justify-between gap-3"><span className="text-muted-foreground">{rule.min_minutes <= 1 && rule.max_minutes === null ? "Any length" : durationRange(rule)}{rule.min_players > 1 || rule.max_players < 1000 ? ` · ${rule.max_players >= 1000 ? `${rule.min_players}+ players` : playersLabel(rule)}` : ""}</span><span className="font-medium tabular-nums text-foreground">{rulePrice(rule)}</span></li>)}
                </ul>}
                <button type="button" className="text-xs text-primary underline-offset-2 hover:underline" onClick={() => setBuilder(null)}>Fine-tune each price line</button>
              </> : <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground">One line per price. Leave “to” empty for no limit.</p>
                  <button type="button" disabled={draft.rules.length >= 100 || busy} className={button} onClick={() => setDraft({ ...draft, rules: [...draft.rules, blankRule()] })}>+ Add price</button>
                </div>
                <div className="space-y-2">{draft.rules.map((rule, index) => { const unit = ruleUnitChoice(rule.unit_minutes); return <fieldset key={index} className="rounded-lg border p-3"><legend className="px-1 text-xs">Price {index + 1}</legend>
                  <div className="flex flex-wrap items-end gap-2 text-xs">
                    <label>Price ₹<input required aria-label={`Price ${index + 1} amount`} type="number" min={0} max={99999999} step="0.01" className={`${inline} w-24 text-right tabular-nums`} value={rule.amount} onChange={e => updateRule(index, { amount: e.target.value })} /></label>
                    <label>per<select className={`${inline} w-40`} value={unit} onChange={e => updateRule(index, { unit_minutes: e.target.value === "session" ? 0 : e.target.value === "custom" ? (rule.unit_minutes && unit === "custom" ? rule.unit_minutes : 45) : Number(e.target.value) })}>{UNIT_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                    {unit === "custom" && <label>minutes<input required type="number" min={1} max={10080} step={1} className={`${inline} w-20`} value={rule.unit_minutes || ""} onChange={e => updateRule(index, { unit_minutes: Number(e.target.value) })} /></label>}
                    <label>for<select className={`${inline} w-32`} value={rule.per_player ? "player" : "group"} onChange={e => updateRule(index, { per_player: e.target.value === "player" })}><option value="group">the station</option><option value="player">each player</option></select></label>
                    <label>time from (min)<input required type="number" min={1} max={10080} step={1} className={`${inline} w-20`} value={rule.min_minutes} onChange={e => updateRule(index, { min_minutes: Number(e.target.value) })} /></label>
                    <label>to (min)<input type="number" min={rule.min_minutes} max={10080} step={1} className={`${inline} w-24`} placeholder="no limit" value={rule.max_minutes ?? ""} onChange={e => updateRule(index, { max_minutes: e.target.value ? Number(e.target.value) : null })} /></label>
                    <label>players<input required type="number" min={1} max={1000} step={1} className={`${inline} w-16`} value={rule.min_players} onChange={e => updateRule(index, { min_players: Number(e.target.value) })} /></label>
                    <label>to<input required type="number" min={rule.min_players} max={1000} step={1} className={`${inline} w-20`} value={rule.max_players} onChange={e => updateRule(index, { max_players: Number(e.target.value) })} /></label>
                    <button type="button" disabled={draft.rules.length === 1 || busy} className={`${button} ml-auto`} onClick={() => setDraft({ ...draft, rules: draft.rules.filter((_, i) => i !== index) })}>Remove</button>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">{rule.amount ? `${rulePrice(rule)} · ${durationRange(rule)} · ${rule.max_players >= 1000 ? `${rule.min_players}+ players` : playersLabel(rule)}` : "Enter a price."}</p>
                </fieldset> })}</div>
                {!editing && <div className="flex flex-wrap gap-2 text-xs"><span className="self-center text-muted-foreground">Start from:</span>
                  <button type="button" className={button} onClick={() => setDraft({ ...draft, rules: ruleTemplate("hourly") as PriceRule[] })}>Hourly</button>
                  <button type="button" className={button} onClick={() => setDraft({ ...draft, rules: ruleTemplate("packages") as PriceRule[] })}>1h / 2h packages</button>
                </div>}
                {overlaps.length > 0 && <p role="alert" className="text-xs text-amber-400">Prices {overlaps.map(([a, b]) => `${a} and ${b}`).join(", ")} cover the same time and players. Change their times or player counts so each booking matches one price.</p>}
              </>}

              {/* Live preview: what a customer pays */}
              <div className="overflow-hidden rounded-lg border border-border">
                <div className="flex items-center justify-between bg-muted/30 px-3 py-2 text-xs"><span className="font-semibold">What customers pay</span><span className="text-muted-foreground">Before offers and extras</span></div>
                <table className="w-full text-xs" aria-label="Price preview">
                  <thead className="text-muted-foreground"><tr><th className="px-3 py-1.5 text-left font-medium">Session</th>{previewPlayersList.map(p => <th key={p} className="px-3 py-1.5 text-right font-medium">{p} player{p > 1 ? "s" : ""}</th>)}</tr></thead>
                  <tbody className="divide-y divide-border">{PREVIEW_MINUTES.map(m => <tr key={m}><td className="px-3 py-1.5 text-muted-foreground">{minutesText(m)}</td>{previewPlayersList.map(p => { const v = deskSubtotal({ definition: draft } as DeskCard, m, p); return <td key={p} className="px-3 py-1.5 text-right tabular-nums">{v === null ? <span className="text-amber-400">No price</span> : <>{rupees(v)}{m > 60 && p === 1 && <span className="ml-1 text-muted-foreground">({rupees(Math.round(v / (m / 60)))}/hr)</span>}</>}</td> })}</tr>)}</tbody>
                </table>
                <div className="flex flex-wrap items-center gap-2 border-t border-border px-3 py-2 text-xs"><span className="text-muted-foreground">Try</span><input aria-label="Try minutes" type="number" min={1} className={`${inline} h-7 w-20`} value={previewMinutes} onChange={e => setPreviewMinutes(Number(e.target.value))} /><span className="text-muted-foreground">min ×</span><input aria-label="Try players" type="number" min={1} max={1000} className={`${inline} h-7 w-16`} value={previewPlayers} onChange={e => setPreviewPlayers(Number(e.target.value))} /><span className="text-muted-foreground">players =</span><span aria-live="polite" className="font-semibold">{quote === null ? "no price matches" : rupees(quote)}</span></div>
              </div>
            </div>

            {/* 3 · Name & where */}
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">3 · Name and stations</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs">Name staff will see<input maxLength={120} className={input} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} placeholder={nameSuggestion} /></label>
                <label className="text-xs">TV size in inches (optional)<input type="number" min={1} max={1000} step={1} list={`screens-${game}`} className={input} value={draft.screen_size_inches ?? ""} onChange={e => setDraft({ ...draft, screen_size_inches: e.target.value ? Number(e.target.value) : null })} placeholder="Any TV" /><datalist id={`screens-${game}`}>{sizes.map(size => <option key={size} value={size!} />)}</datalist></label>
              </div>
              <div className="space-y-1.5" role="radiogroup" aria-label="Use this rate for">
                <span className="text-xs">Use this rate for</span>
                <div className="flex flex-wrap gap-2">
                  {([[false, "Every game"], [true, "Only one game"]] as const).map(([scoped, label]) => (
                    <button key={label} type="button" role="radio" aria-checked={gameScoped === scoped} onClick={() => { setGameScoped(scoped); if (!scoped) setDraft({ ...draft, game_variant: "" }) }}
                      className={`rounded-md border px-3 py-1.5 text-xs ${gameScoped === scoped ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground"}`}>{label}</button>
                  ))}
                  {gameScoped && <input aria-label="Game name" maxLength={120} list={`variants-${game}`} className={`${inline} h-8 w-48`} value={draft.game_variant} onChange={e => setDraft({ ...draft, game_variant: e.target.value })} placeholder="e.g. GTA 6" />}
                  <datalist id={`variants-${game}`}>{variants.map(name => <option key={name} value={name} />)}</datalist>
                </div>
                {gameScoped && <p className="text-xs text-muted-foreground">Charged only when staff choose this game. Desk only: the app and kiosk keep the normal price.</p>}
              </div>
              <ConsoleLinks vendor={vendor} game={Number(game)} screen={draft.screen_size_inches} value={draft.console_ids || []} autoSelectAll={!editing} onChange={ids => setDraft(current => current && ({ ...current, console_ids: ids }))} />
              <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5" checked={draft.controllers_included} onChange={e => setDraft({ ...draft, controllers_included: e.target.checked })} /><span>Extra controllers are free on this rate<span className="block text-muted-foreground">Leave off to charge them at your Extra controllers price.</span></span></label>
              <details className="text-xs"><summary className="cursor-pointer text-muted-foreground">More options</summary>
                <label className="mt-2 block max-w-sm">Group name for reports (optional)<input maxLength={120} list={`models-${game}`} className={input} value={draft.model_name} onChange={e => setDraft({ ...draft, model_name: e.target.value })} placeholder="Same as the card name" /><datalist id={`models-${game}`}>{models.map(name => <option key={name} value={name} />)}</datalist></label>
              </details>
            </div>

            {appPriceFromDraft !== null && onSyncAppPrice && (
              <p className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs"><b>App & kiosk will match this card</b><span className="block text-muted-foreground">{appPriceFromDraft === slotPrice ? `The app and kiosk already charge ₹${slotPrice} per ${slotMinutes}-min slot, the same as this card.` : `This is ${deviceName}’s main rate, so saving also changes the app and kiosk price${slotPrice != null ? ` from ₹${slotPrice}` : ""} to ₹${appPriceFromDraft} per ${slotMinutes}-min slot.`}</span></p>
            )}
            {!gameScoped && otherStandard && <p className="text-xs text-muted-foreground">{deviceName} has another standard card, so this one is charged at the desk only. To make the app and kiosk use it, pick “Use for app & kiosk” in its ··· menu after saving.</p>}
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-border bg-card px-6 py-3">
            {formError && <p role="alert" className="mr-auto text-xs text-red-400">{formError}</p>}
            <button type="button" className={button} disabled={saving} onClick={() => { closeDrawer(); setModeDraft(null) }}>Cancel</button>
            <button disabled={busy || !game} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">{saving ? "Saving…" : editing ? "Save changes" : "Save & turn on"}</button>
          </div>
        </form>}
      </SheetContent>
    </Sheet>
    <p role="status" className="text-xs text-muted-foreground">{error || status || (mode === "slot" ? "Bill = price per slot × slots booked. Offers and extras show on the bill." : "Only cards that are on can be used for new bookings. Existing bookings keep their price.")}</p>
    {error && <button className={button} onClick={() => refresh(n => n + 1)}>Reload rates</button>}
  </section>
}
