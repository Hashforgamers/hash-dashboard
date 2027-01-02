"use client"
// Food and extras of a booking, one item per line. Shared by Booking details and the Transactions bill.
import { UtensilsCrossed } from "lucide-react"
import { formatRupees } from "@/lib/desk-bill"
import { groupExtras, type BookedExtra } from "@/lib/booking-extras"

/** Prices are the menu's; a discount or tax on the food shows in "How the total adds up". */
export function ExtrasList({ meals }: { meals?: BookedExtra[] | null }) {
  const { items, count, total } = groupExtras(meals)
  if (!items.length) return null
  return (
    <section aria-label="Extras" className="space-y-2 pt-1">
      <h3 className="flex items-center gap-1.5 text-sm font-medium text-foreground">
        <UtensilsCrossed className="h-4 w-4 text-muted-foreground" aria-hidden="true" />Extras
        <span className="font-normal text-muted-foreground">{count} {count === 1 ? "item" : "items"}</span>
        <span className="ml-auto pr-3 tabular-nums">{formatRupees(total)}</span>
      </h3>
      <ul className="divide-y divide-border rounded-lg border border-border text-sm tabular-nums">
        {items.map(item => (
          <li key={`${item.name}-${item.each}`} className="flex items-baseline gap-3 px-3 py-2">
            <span className={`w-7 shrink-0 ${item.quantity > 1 ? "font-medium text-foreground" : "text-muted-foreground"}`}>{item.quantity}×</span>
            <span className="min-w-0 flex-1 break-words text-foreground">{item.name}</span>
            <span className="shrink-0 text-right text-foreground">
              {item.quantity > 1 && <span className="mr-2 text-xs text-muted-foreground">{formatRupees(item.each)} each</span>}{formatRupees(item.total)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
