"use client"
// Read-only rate card views for Pricing: a comparison table across cards and a
// structured card per rate (games, stations, controllers, price rules). Edit stays an action.
import { useState, type ReactNode } from "react"
import { cn } from "@/lib/utils"
import { useStationLabels } from "@/app/hooks/useStationLabels"
import { comparisonTable, durationRange, formatRupee, playersLabel, rulePrice, sortedRules } from "@/lib/rate-card-view"
import { deskSubtotal, rateLabel, type DeskCard } from "./desk-rate-card"

function StationChips({ ids }: { ids: number[] }) {
  const { labelFor, machineName } = useStationLabels()
  if (!ids.length) return <span className="text-xs text-amber-300">No stations linked</span>
  return <span className="flex flex-wrap gap-1">{ids.map(id => (
    <span key={id} title={machineName(id) || undefined} className="rounded bg-muted px-1.5 py-px text-xs font-semibold text-foreground">{labelFor(id, `#${id}`)}</span>
  ))}</span>
}

export function RateCardsOverview({ cards, actions }: { cards: DeskCard[]; actions: (card: DeskCard) => ReactNode }) {
  const [view, setView] = useState<"compare" | "cards">("compare")
  const live = cards.filter(card => !card.archived)
  const table = comparisonTable(live as any, (card, minutes, players) => deskSubtotal(card as any, minutes, players))
  return (
    <div className="space-y-3">
      {live.length > 0 && (
        <div className="inline-flex rounded-lg border border-border bg-muted/30 p-1 text-sm" role="radiogroup" aria-label="Rate cards view">
          {([["compare", "Compare"], ["cards", "Cards"]] as const).map(([key, label]) => (
            <button key={key} type="button" role="radio" aria-checked={view === key} onClick={() => setView(key)}
              className={cn("h-8 rounded-md px-3 font-medium", view === key ? "bg-primary/15 text-primary ring-1 ring-inset ring-primary/40" : "text-muted-foreground hover:text-foreground")}>{label}</button>
          ))}
        </div>
      )}
      {view === "compare" && live.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[480px] text-sm" aria-label="Rate card comparison">
            <thead className="bg-muted/30 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Session · 1 player</th>
                {table.columns.map(card => (
                  <th key={card.profile} className="px-3 py-2 font-medium">
                    <span className="block text-foreground">{rateLabel(card as any)}</span>
                    <span className="block font-normal">{card.definition.game_variant ? `Only ${card.definition.game_variant}` : "Standard games"}{!card.is_active ? " · disabled" : ""}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {table.rows.map(row => (
                <tr key={row.minutes}>
                  <td className="px-3 py-2 tabular-nums text-muted-foreground">{row.label}</td>
                  {row.cells.map((cell, i) => <td key={i} className="px-3 py-2 tabular-nums text-foreground">{cell === null ? <span className="text-muted-foreground">—</span> : formatRupee(cell)}</td>)}
                </tr>
              ))}
              <tr className="bg-muted/10 text-xs">
                <td className="px-3 py-2 text-muted-foreground">Stations</td>
                {table.columns.map(card => <td key={card.profile} className="px-3 py-2"><StationChips ids={card.definition.console_ids || []} /></td>)}
              </tr>
              <tr className="bg-muted/10 text-xs">
                <td className="px-3 py-2 text-muted-foreground">Controllers</td>
                {table.columns.map(card => <td key={card.profile} className="px-3 py-2 text-foreground">{card.definition.controllers_included ? "Included in rate" : "Extra charged"}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <div className="space-y-2">
        {cards.map(card => (
          <div key={card.profile} className={cn("rounded-lg border p-3", card.archived && "opacity-60")}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-semibold text-foreground">{rateLabel(card)}</p>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="rounded bg-muted px-1.5 py-px text-foreground">{card.definition.game_variant ? `Only ${card.definition.game_variant}` : "Standard games"}</span>
                  <span className={cn("rounded px-1.5 py-px", card.definition.controllers_included ? "bg-emerald-500/15 text-emerald-300" : "bg-muted text-muted-foreground")}>
                    {card.definition.controllers_included ? "Controllers included" : "Extra controllers charged"}
                  </span>
                  <span className={cn("rounded px-1.5 py-px", card.archived ? "bg-muted text-muted-foreground" : card.is_active ? "bg-primary/15 text-primary" : "bg-amber-500/15 text-amber-300")}>
                    {card.archived ? "Archived" : card.is_active ? "Enabled" : "Disabled"}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">Stations <StationChips ids={card.definition.console_ids || []} /></div>
              </div>
              <div className="flex flex-wrap gap-2">{actions(card)}</div>
            </div>
            {view === "cards" && (
              <table className="mt-2 w-full text-xs" aria-label={`Price rules for ${rateLabel(card)}`}>
                <thead className="text-left text-muted-foreground"><tr><th className="py-1 font-medium">Duration</th><th className="py-1 font-medium">Players</th><th className="py-1 text-right font-medium">Price</th></tr></thead>
                <tbody className="divide-y divide-border">
                  {sortedRules(card.definition.rules).map((rule, i) => (
                    <tr key={i}><td className="py-1.5 tabular-nums text-foreground">{durationRange(rule)}</td><td className="py-1.5 text-muted-foreground">{playersLabel(rule)}</td><td className="py-1.5 text-right tabular-nums text-foreground">{rulePrice(rule)}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
