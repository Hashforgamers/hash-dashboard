"use client"
// Overview rail cards: a fixed header and an inner scroll body. A card's height comes
// from the rail's layout (.overview-rail), never from how many items it holds, so a new
// Pay at Cafe request or attention item never pushes the cards below it.
import { useEffect, useRef, useState } from "react"

export function RailCard({ title, count, icon: Icon, action, children, countTone = "bg-muted text-foreground" }: {
  title: string; count: number; icon: React.ComponentType<{ className?: string }>; action?: React.ReactNode; children: React.ReactNode; countTone?: string
}) {
  return (
    <section className="rail-card gaming-panel flex min-h-0 flex-col overflow-hidden rounded-xl border border-border p-3" aria-label={title}>
      <header className="mb-2 flex shrink-0 items-center gap-2 px-1">
        <Icon className="h-4 w-4 text-muted-foreground" />
        <h2 className="t-section-title text-foreground">{title}</h2>
        {count > 0 && <span className={`dash-chip rounded-full ${countTone}`}>{count}</span>}
        <span className="ml-auto">{action}</span>
      </header>
      <div className="rail-card-body flex min-h-0 flex-1 flex-col space-y-1 overflow-y-auto overscroll-contain">{children}</div>
    </section>
  )
}

/** Empty state centered inside the card's fixed area. */
export function RailEmpty({ text }: { text: string }) {
  return <p className="m-auto px-2 py-3 text-center text-xs text-muted-foreground">{text}</p>
}

/** Keys that appeared since the last render, for a short highlight (first load highlights nothing). */
export function freshKeys(previous: Set<string> | null, current: string[]): Set<string> {
  if (!previous) return new Set()
  return new Set(current.filter(k => !previous.has(k)))
}

export function useFreshKeys(keys: string[], ms = 2000) {
  const seen = useRef<Set<string> | null>(null)
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const signature = keys.join("|")
  useEffect(() => {
    const added = freshKeys(seen.current, keys)
    seen.current = new Set(keys)
    if (!added.size) return
    setFresh(added)
    const t = setTimeout(() => setFresh(new Set()), ms)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, ms])
  return fresh
}

/** Classes for a row that just arrived: slides in and glows briefly, inside the card. */
export const FRESH_ROW = "animate-in fade-in slide-in-from-top-1 duration-300 bg-primary/10 ring-1 ring-inset ring-primary/30"
