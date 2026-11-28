"use client"
import type { ComponentType, ReactNode } from "react"
import { forwardRef } from "react"
import { Search, X } from "lucide-react"
import { cn } from "@/lib/utils"

/*
 * Small shared pieces for the catalog pages (Food & Extras, Passes) and the
 * meal picker. They reuse the dashboard's tokens and type scale
 * (t-section-title, t-meta, dash-chip, gaming-panel) so these surfaces line up
 * with Overview, Schedule and the station map.
 */

type Icon = ComponentType<{ className?: string }>

export type Tone = "neutral" | "success" | "warning" | "danger" | "info"

const toneChip: Record<Tone, string> = {
  neutral: "bg-muted text-muted-foreground",
  success: "bg-emerald-500/10 text-emerald-300",
  warning: "bg-amber-500/15 text-amber-300",
  danger: "bg-red-500/10 text-red-300",
  info: "bg-primary/10 text-primary",
}
const toneDot: Record<Tone, string> = {
  neutral: "bg-muted-foreground/70",
  success: "bg-emerald-400",
  warning: "bg-amber-400",
  danger: "bg-red-400",
  info: "bg-primary",
}

/** Header summary chip: value + label, optional tone for attention counts. */
export function StatChip({ icon: IconC, value, label, tone = "neutral" }: { icon?: Icon; value: ReactNode; label: string; tone?: Tone }) {
  const attention = tone !== "neutral" && tone !== "info"
  return (
    <span className={cn("inline-flex h-8 items-center gap-2 rounded-lg border border-border bg-card px-3",
      attention && (tone === "danger" ? "border-red-500/25" : "border-amber-500/25"))}>
      {IconC ? <IconC className={cn("h-3.5 w-3.5", attention ? (tone === "danger" ? "text-red-300" : "text-amber-300") : "text-muted-foreground")} />
        : <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", toneDot[tone])} />}
      <span className={cn("text-sm font-semibold tabular-nums", attention ? (tone === "danger" ? "text-red-300" : "text-amber-300") : "text-foreground")}>{value}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </span>
  )
}

/** Same chip look as the dashboard (dash-chip), coloured by tone. */
export function Pill({ tone = "neutral", dot, icon: IconC, className, children }: { tone?: Tone; dot?: boolean; icon?: Icon; className?: string; children: ReactNode }) {
  return (
    <span className={cn("dash-chip whitespace-nowrap", toneChip[tone], className)}>
      {dot && <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", toneDot[tone])} />}
      {IconC && <IconC className="h-3 w-3" />}
      {children}
    </span>
  )
}

/** Segmented control matching the Overview Map / List toggle. */
export function Segmented<T extends string>({ value, onChange, options, label, size = "md", iconOnly }: {
  value: T
  onChange: (next: T) => void
  options: ReadonlyArray<{ value: T; label: string; icon?: Icon }>
  label: string
  size?: "sm" | "md"
  iconOnly?: boolean
}) {
  return (
    <div className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-1" role="radiogroup" aria-label={label}>
      {options.map(({ value: key, label: text, icon: IconC }) => (
        <button key={key} type="button" role="radio" aria-checked={value === key} aria-label={iconOnly ? text : undefined} title={iconOnly ? text : undefined}
          onClick={() => onChange(key)}
          className={cn("inline-flex items-center gap-1.5 rounded-md font-medium transition-colors",
            size === "sm" ? "h-7 px-2 text-xs" : "h-8 px-3 text-sm",
            value === key ? "bg-primary/15 text-primary ring-1 ring-inset ring-primary/40" : "text-muted-foreground hover:text-foreground")}>
          {IconC && <IconC className="h-3.5 w-3.5" />}{!iconOnly && text}
        </button>
      ))}
    </div>
  )
}

/** Quiet icon action; `danger` turns red only on hover. */
export const GhostIconButton = forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { danger?: boolean; label: string }>(
  function GhostIconButton({ danger, label, className, children, ...props }, ref) {
    return (
      <button ref={ref} type="button" aria-label={label} title={label} {...props}
        className={cn("inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:cursor-not-allowed disabled:opacity-50",
          danger ? "hover:bg-red-500/10 hover:text-red-400" : "hover:bg-muted hover:text-foreground",
          "[&_svg]:h-4 [&_svg]:w-4", className)}>
        {children}
      </button>
    )
  },
)

/** Search field with the shared data-search-input styling. */
export function SearchField({ value, onChange, placeholder, label, className }: { value: string; onChange: (v: string) => void; placeholder: string; label: string; className?: string }) {
  return (
    <div className={cn("relative min-w-0", className)}>
      <Search data-search-icon aria-hidden />
      <input data-search-input type="search" aria-label={label} placeholder={placeholder} value={value}
        onChange={e => onChange(e.target.value)}
        className="w-full border border-transparent bg-[var(--ws-fill)] text-foreground [&::-webkit-search-cancel-button]:hidden" />
      {value && (
        <button type="button" aria-label="Clear search" onClick={() => onChange("")}
          className="absolute right-2 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}

/** Centered empty state used inside cards and pages. */
export function EmptyState({ icon: IconC, title, text, action, className }: { icon: Icon; title: string; text?: string; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-2 px-6 py-10 text-center", className)}>
      <span className="mb-1 grid h-11 w-11 place-items-center rounded-xl border border-border bg-muted/50 text-muted-foreground"><IconC className="h-5 w-5" /></span>
      <p className="t-body-strong text-foreground">{title}</p>
      {text && <p className="max-w-sm text-xs text-muted-foreground">{text}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

/** Field label used in the catalog dialogs (12px, medium, sentence case). */
export function FieldLabel({ children, htmlFor, hint }: { children: ReactNode; htmlFor?: string; hint?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 flex items-baseline justify-between gap-2 text-xs font-medium text-foreground">
      <span className="text-xs">{children}</span>
      {hint && <span className="text-xs font-normal text-muted-foreground">{hint}</span>}
    </label>
  )
}

export const formatInr = (n: number | string | null | undefined) => {
  const v = Number(n || 0)
  return `₹${v.toLocaleString("en-IN", { maximumFractionDigits: Number.isInteger(v) ? 0 : 2 })}`
}
