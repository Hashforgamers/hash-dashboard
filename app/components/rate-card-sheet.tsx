"use client"
// The "New rate card" / "Edit rate card" drawer, shared by Pricing (DeskRateEditor) and the
// New session booking panel. It only sends the desk-rates payload the booking service already
// takes: PUT {BOOKING_URL}/api/vendor/{vendor}/desk-rates with {game_id, profile, revision, definition}.
import { buttonVariants } from "@/components/ui/button-variants"
import { useState, type CSSProperties } from "react"
import { ConsoleLinks } from "./desk-console-mapping"
import { cardSlotPrice, deskSubtotal, type DeskCard, type PriceRule, type RateDefinition } from "./desk-rate-card"
import { BOOKING_URL } from "@/src/config/env"
import { creditAuthHeaders } from "@/lib/credit-auth"
import { overlappingRules, ruleTemplate, ruleUnitChoice } from "@/lib/pricing-setup"
import { BUILDER_STYLES, OFF_CHOICES, PREVIEW_MINUTES, PREVIEW_PLAYERS, SUGGESTED_OFF, buildRules, detectBuilder, friendlyPrice, suggestedCardName, type BuilderSettings } from "@/lib/rate-card-builder"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { durationRange, playersLabel, rulePrice } from "@/lib/rate-card-view"

// Any group size by default: a 1–1 player range silently left group bookings without a price.
export const blankRule = (): PriceRule => ({ min_minutes: 1, max_minutes: null, min_players: 1, max_players: 1000, amount: "", unit_minutes: 60, per_player: false })
export const blankDefinition = (): RateDefinition => ({ name: "", model_name: "", screen_size_inches: null, game_variant: "", controllers_included: false, rules: [blankRule()] })
const UNIT_OPTIONS: [string, string][] = [["60", "hour"], ["30", "30 min"], ["15", "15 min"], ["session", "whole session (flat)"], ["custom", "custom minutes…"]]
const minutesText = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60} hour${m === 60 ? "" : "s"}`)
const rupees = (v: number) => `₹${Number.isInteger(v) ? v.toLocaleString("en-IN") : v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export type RateCardSaved = { message: string; profile: string; definition: RateDefinition; appNote: string }
export type RateCardSheetProps = {
  vendor: number | null
  gameId: number
  deviceName: string
  slotPrice?: number
  slotMinutes?: number | null
  /** This device's cards (any state): used for suggestions and the app & kiosk price rule. */
  cards: DeskCard[]
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Prefill for a new card (or a copy). Ignored when `editing` is set. */
  initial?: Partial<RateDefinition>
  editing?: DeskCard | null
  onSaved?: (saved: RateCardSaved) => void
  onSyncAppPrice?: (price: number) => Promise<void>
  /** Block saving, e.g. while the cards are still loading. */
  disabled?: boolean
  /** Stack above another overlay (the New session panel uses its own z-index). */
  zIndex?: number
}

export function RateCardSheet(props: RateCardSheetProps) {
  const [saving, setSaving] = useState(false)
  const layer: CSSProperties | undefined = props.zIndex ? { zIndex: props.zIndex } : undefined
  return <Sheet open={props.open} onOpenChange={open => { if (!open && saving) return; props.onOpenChange(open) }}>
    <SheetContent side="right" style={layer} overlayStyle={layer} className="flex w-full flex-col gap-0 p-0 sm:max-w-2xl">
      {props.open && <RateCardForm {...props} saving={saving} setSaving={setSaving} />}
    </SheetContent>
  </Sheet>
}

function startingPoint(editing: DeskCard | null | undefined, initial: Partial<RateDefinition> | undefined, appHour: number | null) {
  const base = editing ? editing.definition : initial
  if (base?.rules?.length) {
    const rules = base.rules.map(rule => ({ ...rule }))
    return { draft: { ...blankDefinition(), ...base, rules } as RateDefinition, builder: detectBuilder(rules) }
  }
  const first: BuilderSettings = { style: "hourly", hourly: appHour ? friendlyPrice(appHour) : 0, off1: 0, off2: 0 }
  const rules = buildRules(first) as PriceRule[]
  return { draft: { ...blankDefinition(), ...base, rules: rules.length ? rules : [blankRule()] } as RateDefinition, builder: first as BuilderSettings | null }
}

export function RateCardForm({ vendor, gameId, deviceName, slotPrice, slotMinutes, cards, onOpenChange, initial, editing = null, onSaved, onSyncAppPrice, disabled, saving, setSaving }: RateCardSheetProps & { saving: boolean; setSaving: (saving: boolean) => void }) {
  const appHour = slotPrice != null && slotPrice > 0 && slotMinutes ? (slotPrice * 60) / slotMinutes : null
  // Mounted fresh each time the drawer opens, so the start values come straight from props.
  const start = startingPoint(editing, initial, appHour)
  const [draft, setDraftState] = useState<RateDefinition>(start.draft)
  const [builder, setBuilder] = useState<BuilderSettings | null>(start.builder)
  const [gameScoped, setGameScoped] = useState(!!start.draft.game_variant?.trim())
  const [formError, setFormError] = useState("")
  const [previewMinutes, setPreviewMinutes] = useState(60)
  const [previewPlayers, setPreviewPlayers] = useState(1)
  const setDraft = (update: RateDefinition | ((current: RateDefinition) => RateDefinition)) => setDraftState(update)
  const input = "h-9 w-full rounded-md border bg-background px-2 text-sm"
  const inline = "h-9 rounded-md border bg-background px-2 text-sm"
  const button = buttonVariants({ variant: "outline", size: "sm" })
  const busy = !!disabled || saving
  const endpoint = `${BOOKING_URL}/api/vendor/${vendor}/desk-rates`
  const game = String(gameId || "")
  const gameCards = cards.filter(card => card.game_id === gameId)
  function applyBuilder(next: BuilderSettings) {
    setBuilder(next)
    const rules = buildRules(next) as PriceRule[]
    setDraft(current => ({ ...current, rules: rules.length ? rules : [blankRule()] }))
  }
  function updateRule(index: number, changes: Partial<PriceRule>) {
    setDraft(current => ({ ...current, rules: current.rules.map((rule, i) => i === index ? { ...rule, ...changes } : rule) }))
  }
  const quote = deskSubtotal({ definition: draft } as DeskCard, previewMinutes, previewPlayers)
  // Saving the device's main standard card (its only active standard, non-game card) also sets the app/kiosk slot price,
  // so desk, app and kiosk charge the same. With several standard cards (e.g. 55″ and 65″) the app can't tell them apart,
  // so those stay desk only and keep "Use for app & kiosk" in the card menu. Game rates never change the app price.
  const otherStandard = gameCards.some(card => !card.archived && card.is_active && !card.definition.game_variant && card.profile !== editing?.profile)
  const draftIsOn = !editing || (editing.is_active && !editing.archived)
  const appPriceFromDraft = !gameScoped && !otherStandard && draftIsOn ? cardSlotPrice(draft, slotMinutes) : null
  const overlaps = overlappingRules(draft.rules)
  const variants = [...new Set(gameCards.map(card => card.definition.game_variant).filter(Boolean))]
  const sizes = [...new Set(gameCards.map(card => card.definition.screen_size_inches).filter(Boolean))]
  const models = [...new Set(gameCards.map(card => card.definition.model_name).filter(Boolean))]
  const nameSuggestion = suggestedCardName({ screen: draft.screen_size_inches, game: gameScoped ? draft.game_variant : "", style: builder?.style ?? null, device: deviceName })
  const style = builder ? BUILDER_STYLES.find(item => item.key === builder.style) : undefined
  const perPlayer = draft.rules.some(rule => rule.per_player || rule.min_players > 1)
  const previewPlayersList = perPlayer ? PREVIEW_PLAYERS : [1]
  return <form className="flex min-h-0 flex-1 flex-col" onSubmit={async e => {
    e.preventDefault(); setSaving(true); setFormError("")
    try {
      if (gameScoped && !draft.game_variant.trim()) throw Error("Type the game this card is for, or choose “Every game”.")
      const name = draft.name.trim() || nameSuggestion
      const definition = { ...draft, name, game_variant: gameScoped ? draft.game_variant.trim() : "", model_name: draft.model_name.trim() || name }
      const profile = editing?.profile || "custom_" + crypto.randomUUID().replaceAll("-", "")
      const response = await fetch(endpoint, { method: "PUT", headers: creditAuthHeaders(), body: JSON.stringify({ game_id: Number(game), profile, revision: editing?.revision, definition }) })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw Error(result.error || "Could not save pricing.")
      const message = editing ? "Rate saved. Existing bookings keep their price." : definition.game_variant ? `Game rate for ${definition.game_variant} is on. Your standard rate is unchanged.` : `“${name}” saved and turned on.`
      let appNote = ""
      if (appPriceFromDraft !== null && appPriceFromDraft !== slotPrice && onSyncAppPrice) {
        try { await onSyncAppPrice(appPriceFromDraft); appNote = ` App & kiosk price updated to ₹${appPriceFromDraft} per ${slotMinutes}-min slot.` }
        catch (e) { appNote = ` ${e instanceof Error ? e.message : "The app & kiosk price could not be updated."} Use the card's ··· menu to try again.` }
      }
      setSaving(false)
      onOpenChange(false)
      onSaved?.({ message, profile, definition, appNote })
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
        <ConsoleLinks vendor={vendor} game={Number(game)} screen={draft.screen_size_inches} value={draft.console_ids || []} autoSelectAll={!editing} onChange={ids => setDraft(current => ({ ...current, console_ids: ids }))} />
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5" checked={draft.controllers_included} onChange={e => setDraft({ ...draft, controllers_included: e.target.checked })} /><span>Extra controllers are free on this rate<span className="block text-muted-foreground">Leave off to charge them at your Extra controllers price.</span></span></label>
        <details className="text-xs"><summary className="cursor-pointer text-muted-foreground">More options</summary>
          <label className="mt-2 block max-w-sm">Group name for reports (optional)<input maxLength={120} list={`models-${game}`} className={input} value={draft.model_name} onChange={e => setDraft({ ...draft, model_name: e.target.value })} placeholder="Same as the card name" /><datalist id={`models-${game}`}>{models.map(name => <option key={name} value={name} />)}</datalist></label>
        </details>
      </div>

      {appPriceFromDraft !== null && onSyncAppPrice && (
        <p className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs"><b>App & kiosk will match this card</b><span className="block text-muted-foreground">{appPriceFromDraft === slotPrice ? `The app and kiosk already charge ₹${slotPrice} per ${slotMinutes}-min slot, the same as this card.` : `This is ${deviceName}’s main rate, so saving also changes the app and kiosk price${slotPrice != null ? ` from ₹${slotPrice}` : ""} to ₹${appPriceFromDraft} per ${slotMinutes}-min slot.`}</span></p>
      )}
      {!gameScoped && otherStandard && onSyncAppPrice && <p className="text-xs text-muted-foreground">{deviceName} has another standard card, so this one is charged at the desk only. To make the app and kiosk use it, pick “Use for app & kiosk” in its ··· menu after saving.</p>}
    </div>
    <div className="flex items-center justify-end gap-2 border-t border-border bg-card px-6 py-3">
      {formError && <p role="alert" className="mr-auto text-xs text-red-400">{formError}</p>}
      <button type="button" className={button} disabled={saving} onClick={() => onOpenChange(false)}>Cancel</button>
      <button disabled={busy || !game} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">{saving ? "Saving…" : editing ? "Save changes" : "Save & turn on"}</button>
    </div>
  </form>
}
