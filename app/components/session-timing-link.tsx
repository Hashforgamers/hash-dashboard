"use client"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { Link2 } from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { useTimeFormat } from "@/app/hooks/useTimeFormat"
import { useFlexSettings } from "./booking/flex-start-picker"
import { bookingWindowOf } from "@/lib/schedule-map"
import { istClockOf } from "@/lib/station-map"
import { lateCheckInNote, sessionTimingHref, type SessionTimingSetting } from "@/lib/session-timing"

/** One setting with its own link: opened from that link it scrolls into view and is outlined. */
export function SettingBlock({ id, title, children }: { id: SessionTimingSetting; title: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null)
  const [linked, setLinked] = useState(false)
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("setting") !== id) return
    setLinked(true)
    ref.current?.scrollIntoView({ block: "center" })
  }, [id])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(new URL(sessionTimingHref(id), window.location.origin).toString())
      toast.success("Link copied")
    } catch { toast.error("Could not copy the link") }
  }
  return (
    <section ref={ref} id={id} aria-label={title} className={cn("scroll-mt-24 space-y-2 rounded-lg border p-3", linked ? "border-primary bg-primary/5" : "border-border")}>
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-medium text-foreground">{title}</h3>
        <button type="button" onClick={copy} title="Copy a link to this setting" aria-label={`Copy a link to ${title}`}
          className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"><Link2 className="h-3.5 w-3.5" /></button>
      </div>
      {children}
    </section>
  )
}

/** Opens in a new tab, so a check-in or a half-filled booking form is not lost. */
export function SessionTimingLink({ setting, children, onClick }: { setting: SessionTimingSetting; children: ReactNode; onClick?: () => void }) {
  return <a href={sessionTimingHref(setting)} onClick={onClick} target="_blank" rel="noopener" className="font-medium text-primary underline underline-offset-2">{children}</a>
}

/** At check-in: how late the gamer is, when they will stop, and where to change the rule. */
export function LateCheckInNote({ vendorId, booking }: { vendorId: number | null; booking: any }) {
  const settings = useFlexSettings(vendorId)
  const { time } = useTimeFormat()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 15_000); return () => window.clearInterval(timer) }, [])
  const members: any[] = Array.isArray(booking?.merged_bookings) && booking.merged_bookings.length ? booking.merged_bookings : booking ? [booking] : []
  const windows = members.map(bookingWindowOf).filter((w): w is NonNullable<typeof w> => !!w)
  if (!windows.length) return null
  const note = lateCheckInNote(Math.min(...windows.map(w => w.start)), Math.max(...windows.map(w => w.end)), now, settings, ms => time(istClockOf(ms)))
  if (!note) return null
  return <p role="status" className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">{note} <SessionTimingLink setting="late-arrival">Late arrival setting</SessionTimingLink></p>
}
