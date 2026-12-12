import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

/**
 * Placeholder for one section while its data loads. The full-screen Hash logo only shows
 * once, while the dashboard opens; after that each section shows its own skeleton.
 */
export function SectionSkeleton({
  variant = "list",
  rows = 5,
  className,
  label = "Loading…",
}: {
  variant?: "list" | "table" | "cards" | "slots" | "panel" | "lines"
  rows?: number
  className?: string
  label?: string
}) {
  return (
    <div role="status" aria-live="polite" aria-label={label} className={cn("w-full space-y-3 p-1", className)}>
      {variant === "slots" ? (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {Array.from({ length: Math.max(rows, 6) }, (_, i) => <Skeleton key={i} className="h-9 rounded-lg" />)}
        </div>
      ) : variant === "panel" ? (
        <div className="space-y-3 rounded-xl border border-border p-4">
          <Skeleton className="h-4 w-1/3" />
          {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-10 w-full" />)}
        </div>
      ) : variant === "lines" ? (
        Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-3.5" style={{ width: `${[72, 56, 64, 48, 60][i % 5]}%` }} />)
      ) : variant === "cards" ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: Math.max(rows, 4) }, (_, i) => (
            <div key={i} className="space-y-3 rounded-xl border border-border p-4">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-3 w-2/3" />
            </div>
          ))}
        </div>
      ) : variant === "table" ? (
        <div className="overflow-hidden rounded-xl border border-border">
          <div className="flex gap-4 border-b border-border px-4 py-3">
            {[24, 16, 20, 14, 18].map((w, i) => <Skeleton key={i} className="h-3" style={{ width: `${w}%` }} />)}
          </div>
          {Array.from({ length: rows }, (_, i) => (
            <div key={i} className="flex gap-4 border-b border-border px-4 py-3.5 last:border-0">
              {[24, 16, 20, 14, 18].map((w, j) => <Skeleton key={j} className="h-3.5" style={{ width: `${w}%` }} />)}
            </div>
          ))}
        </div>
      ) : (
        Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-3 rounded-xl border border-border p-3">
            <Skeleton className="h-9 w-9 shrink-0 rounded-lg" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-1/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
            <Skeleton className="h-6 w-16 rounded-full" />
          </div>
        ))
      )}
      <span className="sr-only">{label}</span>
    </div>
  )
}

/** Overview page skeleton: KPI row, then the live and upcoming panels. */
export function DashboardSkeleton() {
  return (
    <div role="status" aria-live="polite" aria-label="Loading overview" className="flex h-full min-h-0 flex-col gap-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="space-y-2.5 rounded-xl border border-border p-3">
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-6 w-2/3" />
          </div>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-3 rounded-xl border border-border p-4">
          <Skeleton className="h-4 w-40" />
          <SectionSkeleton rows={4} className="p-0" />
        </div>
        <div className="space-y-3 rounded-xl border border-border p-4">
          <Skeleton className="h-4 w-32" />
          <SectionSkeleton rows={4} className="p-0" />
        </div>
      </div>
      <span className="sr-only">Loading overview</span>
    </div>
  )
}

/** A short shade bar in place of an inline "Loading…" word (titles, counts, captions). */
export function InlineSkeleton({ className, label = "Loading" }: { className?: string; label?: string }) {
  return (
    <span role="status" aria-label={label} className={cn("inline-block h-3.5 w-24 animate-pulse rounded bg-muted align-middle", className)} />
  )
}
