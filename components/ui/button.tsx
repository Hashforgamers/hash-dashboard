"use client"

import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { type VariantProps } from "class-variance-authority"
import { buttonVariants } from "./button-variants"

import { cn } from "@/lib/utils"


export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
  /** Shows a spinner and blocks clicks. Buttons whose onClick returns a promise do this on their own. */
  loading?: boolean
}

function Spinner() {
  return (
    <svg className="hfg-btn-spinner" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading = false, onClick, disabled, children, ...props }, ref) => {
    const [pending, setPending] = React.useState(false)
    const mounted = React.useRef(true)
    React.useEffect(() => () => { mounted.current = false }, [])
    const busy = loading || pending

    const handleClick = React.useCallback(
      (event: React.MouseEvent<HTMLButtonElement>) => {
        if (busy) { event.preventDefault(); return }
        const result = onClick?.(event) as unknown
        // Async click handlers get a spinner until they finish, so every action shows progress.
        if (result && typeof (result as Promise<unknown>).then === "function") {
          setPending(true)
          Promise.resolve(result).finally(() => { if (mounted.current) setPending(false) })
        }
      },
      [busy, onClick],
    )

    if (asChild) {
      return (
        <Slot className={cn(buttonVariants({ variant, size, className }))} ref={ref} onClick={onClick} {...props}>
          {children}
        </Slot>
      )
    }
    return (
      <button
        className={cn(buttonVariants({ variant, size, className }), busy && "cursor-progress disabled:opacity-90 [&>svg:not(.hfg-btn-spinner)]:hidden")}
        ref={ref}
        onClick={handleClick}
        disabled={disabled || busy}
        aria-busy={busy || undefined}
        {...props}
      >
        {busy && <Spinner />}
        {children}
      </button>
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
