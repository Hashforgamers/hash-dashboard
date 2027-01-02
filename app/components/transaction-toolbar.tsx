"use client"
// The controls above the Transactions list: dates, filters and columns. Each opens its own small panel.
import { useEffect, useState } from "react"
import { CalendarDays, Columns3, Filter, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"
import type { ChargeRow } from "@/lib/transaction-bills"
import { filterChoices, filterLabel, rangeLabel, rangePresets, rangeProblem, type TransactionFilters } from "@/lib/transaction-view"

const PANEL = "max-h-[min(70vh,30rem)] w-[min(22rem,calc(100vw-1.5rem))] overflow-y-auto bg-popover p-3"
const CONTROL = "h-10 min-w-0 justify-center gap-2 px-3 text-sm"
const choice = (on: boolean) => cn(
  "inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
  on ? "border-primary/50 bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
)

export function DateRangeButton({ from, to, today, onApply }: { from: string; to: string; today: string; onApply: (from: string, to: string) => void }) {
  const [open, setOpen] = useState(false)
  const [start, setStart] = useState(from)
  const [end, setEnd] = useState(to)
  useEffect(() => { if (open) { setStart(from); setEnd(to) } }, [open, from, to])
  const problem = rangeProblem(start, end)
  const apply = (first: string, last: string) => { onApply(first, last); setOpen(false) }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" className={CONTROL} aria-label={`Dates: ${rangeLabel(from, to, today)}`}>
          <CalendarDays className="h-4 w-4 shrink-0" /><span className="truncate">{rangeLabel(from, to, today)}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className={PANEL}>
        <div className="flex flex-wrap gap-2">
          {rangePresets(today).map((one) => (
            <button key={one.label} type="button" aria-pressed={one.from === from && one.to === to} className={choice(one.from === from && one.to === to)} onClick={() => apply(one.from, one.to)}>{one.label}</button>
          ))}
        </div>
        <form className="mt-3 border-t border-border pt-3" onSubmit={(event) => { event.preventDefault(); if (!problem) apply(start, end) }}>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-muted-foreground">From<Input type="date" value={start} onChange={(event) => setStart(event.target.value)} className="mt-1 h-10" /></label>
            <label className="text-xs text-muted-foreground">To<Input type="date" value={end} onChange={(event) => setEnd(event.target.value)} className="mt-1 h-10" /></label>
          </div>
          {problem && <p role="alert" className="mt-2 text-xs text-amber-400">{problem}</p>}
          <Button type="submit" className="mt-3 w-full" disabled={Boolean(problem)}>Show these dates</Button>
        </form>
      </PopoverContent>
    </Popover>
  )
}

const GROUPS = [["settlementStatus", "Status"], ["modeOfPayment", "Paid by"], ["bookingType", "For"]] as const
type FilterProps = { rows: ChargeRow[]; filters: TransactionFilters; onChange: (filters: TransactionFilters) => void }

export function FilterButton({ rows, filters, onChange }: FilterProps) {
  const active = GROUPS.filter(([kind]) => filters[kind]).length
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" className={cn(CONTROL, active > 0 && "border-primary/50")}>
          <Filter className="h-4 w-4 shrink-0" />Filter{active > 0 && <span className="rounded bg-primary/20 px-1.5 text-xs tabular-nums">{active}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className={cn(PANEL, "space-y-4")}>
        {!rows.length && <p className="text-sm text-muted-foreground">Nothing to filter in these dates.</p>}
        {GROUPS.map(([kind, title]) => {
          const choices = filterChoices(rows, kind)
          const chosen = filters[kind] ? filterLabel(rows, kind, filters[kind]!) : null
          return choices.length > 0 && (
            <div key={kind} role="group" aria-label={title}>
              <p className="mb-2 text-xs font-medium text-muted-foreground">{title}</p>
              <div className="flex flex-wrap gap-2">
                {choices.map((one) => (
                  <button key={one.value} type="button" aria-pressed={one.label === chosen} className={choice(one.label === chosen)}
                    onClick={() => onChange({ ...filters, [kind]: one.label === chosen ? null : one.value })}>
                    {one.label}<span className="text-xs tabular-nums text-muted-foreground">{one.count}</span>
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </PopoverContent>
    </Popover>
  )
}

/** Filters that are on, always in sight: a filtered total must never pass for the full one. */
export function ActiveFilters({ rows, filters, onChange }: FilterProps) {
  const active = GROUPS.filter(([kind]) => filters[kind])
  if (!active.length) return null
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2" aria-label="Filters that are on">
      {active.map(([kind, title]) => {
        const label = filterLabel(rows, kind, filters[kind]!)
        return (
          <button key={kind} type="button" className={choice(true)} aria-label={`Remove filter ${title}: ${label}`} onClick={() => onChange({ ...filters, [kind]: null })}>
            <span className="text-muted-foreground">{title}</span>{label}<X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )
      })}
    </div>
  )
}

export function ColumnsButton<K extends string>({ columns, visible, onChange, onReset }: {
  columns: { key: K; label: string }[]; visible: Record<K, boolean>; onChange: (visible: Record<K, boolean>) => void; onReset: () => void
}) {
  const setAll = (on: boolean) => onChange(Object.fromEntries(columns.map((column) => [column.key, on])) as Record<K, boolean>)
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" className={cn(CONTROL, "hidden md:inline-flex")}><Columns3 className="h-4 w-4 shrink-0" />Columns</Button>
      </PopoverTrigger>
      <PopoverContent align="end" className={PANEL}>
        <div className="mb-2 flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setAll(true)}>Show all</Button>
          <Button size="sm" variant="outline" onClick={onReset}>Usual columns</Button>
        </div>
        <div className="grid grid-cols-2 gap-x-3">
          {columns.map((column) => (
            <label key={column.key} className="flex min-h-9 cursor-pointer items-center gap-2 text-sm text-foreground">
              <input type="checkbox" className="h-4 w-4 accent-primary" checked={visible[column.key]} onChange={() => onChange({ ...visible, [column.key]: !visible[column.key] })} />
              {column.label}
            </label>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
