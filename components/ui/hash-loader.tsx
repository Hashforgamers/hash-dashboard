import { cn } from "@/lib/utils"

/**
 * The Hash logo loader, same as the super-admin console: the logo gently pulses with a short
 * caption underneath. Use it for page and section loading; buttons show their own spinner.
 */
export function HashLoader({
  label = "Loading…",
  fullScreen = false,
  className,
}: {
  label?: string
  fullScreen?: boolean
  className?: string
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex flex-col items-center justify-center gap-3 text-center",
        fullScreen ? "fixed inset-0 z-[60] bg-background" : "min-h-[260px] w-full",
        className,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/hash_for_gamer_logo.png" alt="" width={44} height={44} className="hash-loader-logo h-11 w-11 rounded-[10px]" />
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  )
}

export default HashLoader
