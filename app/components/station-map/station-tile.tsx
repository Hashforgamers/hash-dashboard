"use client"
import { forwardRef } from "react"
import { Link2 } from "lucide-react"
import { cn } from "@/lib/utils"
import { resolveConsoleIcon } from "../console-catalog"
import { STATION_STATE_LABEL, isLiveState, type StationState } from "@/lib/station-map"

// Floor map grid, shared by Gaming Stations > Map and the New session picker
// so both draw the cafe exactly the same way.
export const MAP_CELL_W = 108
export const MAP_CELL_H = 88
export const MAP_GAP = 10
export const MAP_COLUMNS = 10
/** Pixels a label-only top row gives back (the label needs ~34px of its 88px row). */
export const LABEL_ROW_TRIM = MAP_CELL_H - 34
export const mapCellPos = (cell: { x: number; y: number }) => ({ left: cell.x * (MAP_CELL_W + MAP_GAP), top: cell.y * (MAP_CELL_H + MAP_GAP) })

/**
 * Zoom that fits the floor to the panel width without making tiles unreadable:
 * never below READABLE_MIN (the panel scrolls instead), never above 1.4.
 */
export const READABLE_MIN = 0.8
export function readableFit(width: number, height: number, canvasW: number, canvasH: number): number {
  if (!(width > 0) || !(canvasW > 0)) return 1
  const byWidth = width / canvasW
  const byHeight = height > 0 && canvasH > 0 ? height / canvasH : byWidth
  const scale = Math.min(byWidth, Math.max(byHeight, READABLE_MIN), 1.6)
  return Math.max(READABLE_MIN, Number(scale.toFixed(2)))
}

// One look for station status everywhere (map, popover, New session picker).
// Colours follow the dashboard's soft status badges: emerald free, primary in
// session, amber ending, purple booked, muted offline.
export const STATE_STYLE: Record<StationState, { tile: string; dot: string; bar: string; text: string }> = {
  free: { tile: "border-emerald-500/35 hover:border-emerald-400/70", dot: "bg-emerald-400", bar: "bg-emerald-400", text: "text-emerald-300" },
  busy: { tile: "border-primary/45 bg-primary/[0.07] hover:border-primary/80", dot: "bg-primary", bar: "bg-primary", text: "text-primary" },
  ending: { tile: "border-amber-400/60 bg-amber-500/[0.08] hover:border-amber-300", dot: "bg-amber-400", bar: "bg-amber-400", text: "text-amber-300" },
  overtime: { tile: "border-red-500/60 bg-red-500/[0.09] hover:border-red-400", dot: "bg-red-400", bar: "bg-red-400", text: "text-red-300" },
  booked: { tile: "station-booked-tile", dot: "station-booked-dot", bar: "station-booked-dot", text: "station-booked-text" },
  offline: { tile: "border-dashed border-border bg-muted/20 opacity-60", dot: "bg-muted-foreground/60", bar: "bg-muted-foreground", text: "text-muted-foreground" },
}

export function StateDot({ state, className }: { state: StationState; className?: string }) {
  return <span aria-hidden className={cn("inline-block h-2 w-2 shrink-0 rounded-full", STATE_STYLE[state].dot, className)} />
}

type TileProps = {
  code: string
  title: string // full name + status, shown as tooltip
  icon: string
  consoleType: string
  state: StationState
  progress?: number
  caption?: string // status line: "49:12 left", "Booked · 20m"
  footnote?: { text: string; tone?: string } | null // bottom row inside the tile: "₹100 due", "Paid", "Next 6:05 PM"
  selected?: boolean
  disabled?: boolean
  size?: "md" | "sm"
  dragging?: boolean
  /** PC with its kiosk linked: a small link mark next to the console icon. */
  linked?: boolean
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "title" | "type">

/** Compact station tile: big short code, console icon, status accent, time-used bar. */
export const StationTile = forwardRef<HTMLButtonElement, TileProps>(function StationTile(
  { code, title, icon, consoleType, state, progress = 0, caption, footnote, selected, disabled, size = "md", dragging, linked, className, ...rest },
  ref,
) {
  const Icon = resolveConsoleIcon(icon, consoleType)
  const style = STATE_STYLE[state]
  const live = isLiveState(state)
  const small = size === "sm"
  return (
    <button
      ref={ref}
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={selected}
      disabled={disabled}
      data-station-state={state}
      className={cn(
        "group relative flex w-full flex-col justify-between overflow-hidden rounded-lg border bg-card text-left transition-[border-color,box-shadow,transform,background-color] duration-150",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
        small ? "h-[58px] px-2 pb-1.5 pt-1.5" : "h-full min-h-[68px] px-2.5 pb-2.5 pt-2.5",
        style.tile,
        selected && "border-primary bg-primary/15 ring-2 ring-primary/50",
        disabled && "cursor-not-allowed opacity-45 hover:border-border",
        dragging && "scale-[0.97] opacity-60",
        className,
      )}
      {...rest}
    >
      <span className="flex items-start justify-between gap-1">
        <span className={cn("min-w-0 font-semibold tracking-tight text-foreground tabular-nums", small ? "truncate t-meta leading-none" : code.length > 6 ? "line-clamp-2 break-words text-xs leading-tight" : "text-base leading-none")}>{code}</span>
        <span className="flex shrink-0 items-center gap-1">
          {linked && (
            <span title="Kiosk linked" className="grid place-items-center rounded-full bg-emerald-500/15 p-0.5 text-emerald-400">
              <Link2 aria-hidden className={small ? "h-2.5 w-2.5" : "h-3 w-3"} />
              <span className="sr-only">Kiosk linked</span>
            </span>
          )}
          <Icon aria-hidden className={cn("shrink-0 text-muted-foreground", small ? "h-3.5 w-3.5" : "h-4 w-4")} />
        </span>
      </span>
      <span className="flex min-w-0 items-center gap-1.5">
        <StateDot state={state} className={cn(live && "animate-pulse", small && "h-1.5 w-1.5")} />
        <span className={cn("truncate", state === "overtime" ? "font-medium text-red-300" : "text-muted-foreground", small ? "t-caption" : "t-meta")}>
          {caption ?? STATION_STATE_LABEL[state]}
        </span>
      </span>
      {!small && (
        <span className={cn("block min-h-[16px] truncate t-meta font-medium tabular-nums", footnote?.tone || "text-muted-foreground")}>
          {footnote?.text || "\u00a0"}
        </span>
      )}
      {live && (
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-[3px] bg-foreground/5">
          <span className={cn("block h-full transition-[width] duration-1000", style.bar)} style={{ width: `${Math.round(progress * 100)}%` }} />
        </span>
      )}
    </button>
  )
})
