"use client"
// Each player's check-in, check-out and price, and how the total adds up.
// Shared by the station card, Booking details and the Transactions bill.
import { useEffect, useState } from "react"
import { cn } from "@/lib/utils"
import { BOOKING_URL } from "@/src/config/env"
import { creditAuthHeaders } from "@/lib/credit-auth"
import { formatRupees } from "@/lib/desk-bill"
import { useTimeFormat } from "@/app/hooks/useTimeFormat"
import { breakdownUrl, lineText, playerTimes, type Visit, type VisitPlayer } from "@/lib/visit-breakdown"

/** null while loading, or when the booking service has no breakdown yet: screens then show what they already know. */
export function useVisitBreakdown(vendorId: number | null, bookingIds: (number | string | null | undefined)[], refresh?: unknown): Visit | null {
  const ids = bookingIds.filter(Boolean).join(",")
  const [found, setFound] = useState<{ ids: string; visit: Visit } | null>(null)
  useEffect(() => {
    if (!vendorId || !ids) return
    const abort = new AbortController()
    fetch(breakdownUrl(BOOKING_URL, vendorId, ids.split(",")), { headers: creditAuthHeaders(), cache: "no-store", signal: abort.signal })
      .then(r => (r.ok ? r.json() : null))
      .then(body => { if (!abort.signal.aborted) setFound(body?.success ? { ids, visit: body.breakdown } : null) })
      .catch(() => { if (!abort.signal.aborted) setFound(null) })
    return () => abort.abort()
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

/** "incl. ₹60 food" */
export function PlayerFood({ player }: { player: VisitPlayer }) {
  return player.food ? <span className="text-xs font-normal tabular-nums text-muted-foreground">incl. {formatRupees(player.food)} food</span> : null
}

/** Booked, extended, joined, food…, then the total they add up to. */
export function VisitTotal({ visit, extra = 0 }: { visit: Visit; /** Time added on the PC, not on the bill yet. */ extra?: number }) {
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
      <div className="flex items-baseline justify-between gap-4 border-t border-border pt-2 font-semibold text-foreground">
        <dt>Total</dt><dd className="text-base">{formatRupees(visit.total + extra)}</dd>
      </div>
      {due > 0 && due < visit.total + extra && (
        <div className="flex justify-between gap-4 text-amber-600 dark:text-amber-300"><dt>Still due</dt><dd>{formatRupees(due)}</dd></div>
      )}
    </dl>
  )
}
