"use client"
// Each player's check-in, check-out and price, and how the total adds up.
// Shared by the station card, Booking details and the Transactions bill.
import { useEffect, useState } from "react"
import { cn } from "@/lib/utils"
import { BOOKING_URL } from "@/src/config/env"
import { creditAuthHeaders } from "@/lib/credit-auth"
import { formatRupees } from "@/lib/desk-bill"
import { useTimeFormat } from "@/app/hooks/useTimeFormat"
import { payNote } from "@/lib/player-checkout"
import { breakdownUrl, lineText, playerTimes, type Visit, type VisitPlayer } from "@/lib/visit-breakdown"

/** null while loading, or when the booking service has no breakdown yet: screens then show what they already know. */
export function useVisitBreakdown(vendorId: number | null, bookingIds: (number | string | null | undefined)[], refresh?: unknown): Visit | null {
  const ids = bookingIds.filter(Boolean).join(",")
  const [found, setFound] = useState<{ ids: string; visit: Visit } | null>(null)
  useEffect(() => {
    if (!vendorId || !ids) return
    const abort = new AbortController()
    let timer = 0
    const load = () => fetch(breakdownUrl(BOOKING_URL, vendorId, ids.split(",")), { headers: creditAuthHeaders(), cache: "no-store", signal: abort.signal })
      .then(r => (r.ok ? r.json() : null))
      .then(body => { if (!abort.signal.aborted) {
        setFound(body?.success ? { ids, visit: body.breakdown } : null)
        // Extra time grows while they play.
        if (body?.breakdown?.state === "playing") timer = window.setTimeout(load, 60_000)
      } })
      .catch(() => { if (!abort.signal.aborted) setFound(null) })
    void load()
    return () => { abort.abort(); window.clearTimeout(timer) }
  }, [vendorId, ids, refresh])
  return found?.ids === ids ? found.visit : null
}

/** "3:35 AM → Playing" */
export function PlayerTimes({ player, className }: { player: VisitPlayer; className?: string }) {
  const { time } = useTimeFormat()
  const times = playerTimes(player, time)
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap text-xs tabular-nums text-muted-foreground", className)}>
      {times.in}<span aria-hidden="true">→</span><span className="sr-only">to</span>
      {times.playing
        ? <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400"><span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />Playing</span>
        : times.out}
    </span>
  )
}

/** "incl. ₹60 food, ₹23 extra time" */
export function PlayerFood({ player }: { player: VisitPlayer }) {
  const parts = [player.food ? `${formatRupees(Math.round(player.food))} food` : "", player.extra ? `${formatRupees(Math.round(player.extra))} extra time` : ""].filter(Boolean)
  return parts.length ? <span className="text-xs font-normal tabular-nums text-muted-foreground">incl. {parts.join(", ")}</span> : null
}

/** "Jeel pays", "Paid", or "+ ₹130 for Abhay" */
export function PlayerPays({ player, visit }: { player: VisitPlayer; visit: Visit }) {
  const note = payNote(player, visit)
  return note ? <span className={cn("text-xs font-normal tabular-nums", note === "Paid" ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-300")}>{note}</span> : null
}

/** One size for every bill and booking window: wide, and the same height however long the bill is. Its columns scroll. */
export const WINDOW = "flex h-[92vh] w-[95vw] max-w-none flex-col gap-0 overflow-hidden !p-0 sm:h-[min(680px,90vh)] sm:max-w-[960px]"
export const WINDOW_BODY = "min-h-0 flex-1 overflow-y-auto md:grid md:grid-cols-[minmax(0,1fr)_360px] md:overflow-hidden"
export const WINDOW_MAIN = "space-y-3 px-5 py-4 md:min-h-0 md:overflow-y-auto"
export const WINDOW_SIDE = "space-y-4 border-t border-border bg-muted/20 px-5 py-4 md:min-h-0 md:overflow-y-auto md:border-l md:border-t-0"

/** Booked, extended, joined, food…, then the total they add up to. */
export function VisitTotal({ visit, extra = 0, linesOnly }: { visit: Visit; /** The total shows elsewhere on the screen. */ linesOnly?: boolean; /** Time added on the PC, not on the bill yet. */ extra?: number }) {
  const { time } = useTimeFormat()
  const due = visit.due + extra
  return (
    <dl className="space-y-2 text-sm tabular-nums">
      {visit.lines.map((line, index) => {
        const { title, detail } = lineText(line, visit, time)
        return (
          <div key={index} className="flex justify-between gap-4">
            <dt className="min-w-0 text-foreground">{title}{detail && <span className="block text-xs text-muted-foreground">{detail}</span>}</dt>
            <dd className="shrink-0 text-foreground">{formatRupees(line.amount)}</dd>
          </div>
        )
      })}
      {extra > 0 && <div className="flex justify-between gap-4"><dt className="text-foreground">Extra time so far</dt><dd>{formatRupees(extra)}</dd></div>}
      {!linesOnly && <div className="flex items-baseline justify-between gap-4 border-t border-border pt-2 font-semibold text-foreground">
        <dt>Total</dt><dd className="text-base">{formatRupees(visit.total + extra)}</dd>
      </div>}
      {!linesOnly && due > 0 && due < visit.total + extra && (
        <div className="flex justify-between gap-4 text-amber-600 dark:text-amber-300"><dt>Still due</dt><dd>{formatRupees(due)}</dd></div>
      )}
    </dl>
  )
}
