"use client"
// Rate cards for Pricing as one table: each card is a column with its prices, stations and buttons.
import { type ReactNode } from "react"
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

// One table: a column per rate card with its prices, stations, controllers and its own buttons.
export function RateCardsOverview({ cards, actions }: { cards: DeskCard[]; actions: (card: DeskCard) => ReactNode }) {
  if (!cards.length) return null
  // Keep every passed card as a column (archived ones only arrive when "Show archived" is on).
  const table = comparisonTable(cards.map(card => ({ ...card, archived: false })) as any, (card, minutes, players) => deskSubtotal(card as any, minutes, players))
  const groupRules = (card: DeskCard) => sortedRules(card.definition.rules).filter(rule => rule.min_players > 1)
  const anyGroup = cards.some(card => groupRules(card).length > 0)
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-[480px] text-sm" aria-label="Rate cards">
        <thead className="bg-muted/30 text-left text-xs text-muted-foreground">
          <tr>
            <th className="w-32 px-3 py-2 align-top font-medium">Session · 1 player</th>
            {cards.map(card => (
              <th key={card.profile} className={cn("px-3 py-2 align-top font-medium", card.archived && "opacity-60")}>
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm text-foreground">{rateLabel(card)}</span>
                  <span className={cn("rounded px-1.5 py-px text-[11px] font-normal", card.archived ? "bg-muted text-muted-foreground" : card.is_active ? "bg-primary/15 text-primary" : "bg-amber-500/15 text-amber-300")}>
                    {card.archived ? "Archived" : card.is_active ? "On" : "Off"}
                  </span>
                </span>
                <span className="mt-2 flex flex-wrap gap-1.5 font-normal">{actions(card)}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {table.rows.map(row => (
            <tr key={row.minutes}>
              <td className="px-3 py-2 tabular-nums text-muted-foreground">{row.label}</td>
              {row.cells.map((cell, i) => <td key={i} className={cn("px-3 py-2 tabular-nums text-foreground", cards[i]?.archived && "opacity-60")}>{cell === null ? <span className="text-muted-foreground">—</span> : formatRupee(cell)}</td>)}
            </tr>
          ))}
          {anyGroup && (
            <tr className="text-xs">
              <td className="px-3 py-2 text-muted-foreground">Group prices</td>
              {cards.map(card => <td key={card.profile} className="px-3 py-2 text-foreground">{groupRules(card).length ? groupRules(card).map((rule, i) => <span key={i} className="block tabular-nums">{rulePrice(rule)} · {durationRange(rule)} · {playersLabel(rule)}</span>) : <span className="text-muted-foreground">—</span>}</td>)}
            </tr>
          )}
          <tr className="bg-muted/10 text-xs">
            <td className="px-3 py-2 text-muted-foreground">Stations</td>
            {cards.map(card => <td key={card.profile} className="px-3 py-2"><StationChips ids={card.definition.console_ids || []} /></td>)}
          </tr>
          <tr className="bg-muted/10 text-xs">
            <td className="px-3 py-2 text-muted-foreground">Controllers</td>
            {cards.map(card => <td key={card.profile} className="px-3 py-2 text-foreground">{card.definition.controllers_included ? "Included in rate" : "Extra charged"}</td>)}
          </tr>
        </tbody>
      </table>
    </div>
  )
}
