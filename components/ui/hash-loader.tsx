"use client"

import { useLayoutEffect, useRef } from "react"
import { cn } from "@/lib/utils"

const PULSE_MS = 1400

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
  const logo = useRef<HTMLImageElement>(null)
  // Several loaders take over from each other while the app boots (route, providers, layout).
  // Keep every one on the same beat so the hand-over looks like one continuous loader.
  useLayoutEffect(() => {
    if (logo.current) logo.current.style.animationDelay = `-${Math.round(performance.now() % PULSE_MS)}ms`
  }, [])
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
      <img ref={logo} src="/hash_for_gamer_logo.webp" alt="" width={44} height={44} className="hash-loader-logo h-11 w-11 rounded-[10px]" />
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  )
}

export default HashLoader
