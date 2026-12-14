"use client"
import type { ComponentType, ReactNode } from "react"
import { cn } from "@/lib/utils"

export type SectionTab<T extends string> = {
  id: T
  label: string
  icon?: ComponentType<{ className?: string }>
  /** Small count after the label (e.g. comments waiting); hidden when 0 or missing. */
  badge?: number | null
  badgeTone?: "default" | "warn"
  hint?: string
}

/**
 * Segmented tabs for a page's main sections (PC Kiosk, Games, Instagram).
 * One look everywhere: a quiet track, the active tab lifted with a soft ring.
 */
export function SectionTabs<T extends string>({ tabs, value, onChange, label, className, trailing }: {
  tabs: SectionTab<T>[]; value: T; onChange: (id: T) => void; label: string; className?: string; trailing?: ReactNode
}) {
  return (
    <div className={cn("flex min-w-0 flex-wrap items-center gap-2", className)}>
      <div role="tablist" aria-label={label}
        className="flex max-w-full gap-0.5 overflow-x-auto rounded-xl border border-white/[0.07] bg-white/[0.025] p-1 [scrollbar-width:none]">
        {tabs.map(({ id, label: text, icon: Icon, badge, badgeTone, hint }) => {
          const active = id === value
          return (
            <button key={id} type="button" role="tab" aria-selected={active} title={hint} onClick={() => onChange(id)}
              className={cn(
                "relative inline-flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all duration-150",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60",
                active
                  ? "bg-white/[0.09] text-foreground shadow-[0_1px_0_0_rgba(255,255,255,0.06)_inset,0_6px_16px_-8px_rgba(0,0,0,0.6)] ring-1 ring-white/[0.08]"
                  : "text-muted-foreground hover:bg-white/[0.04] hover:text-foreground",
              )}>
              {Icon && <Icon className={cn("h-4 w-4", active ? "text-primary" : "opacity-80")} />}
              {text}
              {!!badge && (
                <span className={cn("min-w-[20px] rounded-full px-1.5 text-center text-[11px] font-semibold leading-5 tabular-nums",
                  badgeTone === "warn" ? "bg-amber-400/15 text-amber-300" : "bg-primary/15 text-primary")}>{badge}</span>
              )}
            </button>
          )
        })}
      </div>
      {trailing && <div className="ml-auto flex items-center gap-2">{trailing}</div>}
    </div>
  )
}

/** Title block with a tinted icon tile, used at the top of the redesigned sections. */
export function SectionTitle({ icon: Icon, title, description, tint = "primary", actions, meta }: {
  icon: ComponentType<{ className?: string }>; title: ReactNode; description?: ReactNode
  tint?: "primary" | "instagram" | "emerald"; actions?: ReactNode; meta?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3.5">
        <span className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-white shadow-lg ring-1 ring-white/10",
          tint === "primary" && "bg-primary shadow-black/40",
          tint === "emerald" && "bg-emerald-600 shadow-emerald-900/40",
          tint === "instagram" && "shadow-purple-900/40")}
          style={tint === "instagram" ? { background: "radial-gradient(circle at 30% 110%, #fdf497 0%, #fd5949 45%, #d6249f 60%, #285AEB 95%)" } : undefined}>
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-2xl font-semibold leading-tight tracking-tight text-foreground">{title}</h1>
            {meta}
          </div>
          {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  )
}
