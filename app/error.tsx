"use client"

import { useEffect } from "react"
import { Button } from "@/components/ui/button"

/** Shown instead of a blank screen when a page crashes, or when it was left open across an update. */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error("Page crashed:", error) }, [error])
  return (
    <div role="alert" className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <div>
        <h1 className="text-lg font-semibold text-foreground">This page stopped working</h1>
        <p className="mt-1 text-sm text-muted-foreground">Reload to carry on. If you were saving something, check whether it went through first.</p>
      </div>
      <div className="flex gap-2">
        <Button onClick={() => window.location.reload()}>Reload</Button>
        <Button variant="outline" onClick={reset}>Try again</Button>
      </div>
    </div>
  )
}
