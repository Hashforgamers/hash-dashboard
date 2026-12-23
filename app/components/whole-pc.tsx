"use client"
// Kiosk or whole PC: the question at session start, and the switch while a session runs.
import { useCallback, useEffect, useState } from "react"
import { Gamepad2, Loader2, Lock, MonitorUp } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { cafeCall } from "@/lib/cafe-api"
import { useAccess } from "@/app/context/AccessContext"
import { useSocket } from "@/app/context/SocketContext"
import { confirmDialog } from "@/app/components/confirm-dialog"
import { asksPcAccess, wholePcLabel, wholePcOn, wholePcProblems, type PcAccess, type WholePcOverview, type WholePcResult } from "@/lib/whole-pc"

/** Null while loading, without the "Unlock Whole PC" permission, and on servers without the feature. */
export function useWholePc(enabled: boolean) {
  const { selectedCafeId, activeStaff, can } = useAccess()
  const { socket } = useSocket()
  const [overview, setOverview] = useState<WholePcOverview | null>(null)
  const allowed = !!activeStaff && (activeStaff.role === "owner" || can("pc.unlock"))
  const on = enabled && allowed && !!selectedCafeId

  const refresh = useCallback(async () => {
    if (!on) return
    try { setOverview(await cafeCall<WholePcOverview>(`/${selectedCafeId}/pc-whole-sessions`)) } catch { /* keep the last answer */ }
  }, [on, selectedCafeId])

  useEffect(() => {
    setOverview(null)
    if (!on) return
    void refresh()
    const update = () => { void refresh() }
    const timer = setInterval(update, 30_000)
    const events = ["pc.whole_session.updated", "connect"]
    events.forEach(event => socket?.on(event, update))
    return () => { clearInterval(timer); events.forEach(event => socket?.off(event, update)) }
  }, [on, refresh, socket])

  return { overview, refresh }
}

/** Call after the session was started. The session itself is fine when this fails; it just runs in the kiosk. */
export async function giveWholePc(vendorId: number | string, consoleIds: number[], bookingIds: number[]) {
  try {
    const result = await cafeCall<WholePcResult>(`/${vendorId}/pc-whole-sessions`,
      { console_ids: consoleIds, ...(bookingIds.length ? { booking_ids: bookingIds } : {}) })
    if (result.skipped.length) {
      toast.warning("Some PCs stay in the kiosk", { description: result.skipped.map(s => `${s.console_name}: ${s.reason}`).join(" ") })
    } else {
      toast.success("Whole PC chosen", { description: "The PC unlocks in a few seconds and locks again when the session ends." })
    }
    return true
  } catch (e) {
    toast.warning("This session is in the kiosk", { description: `The whole PC could not be given. ${e instanceof Error ? e.message : ""}`.trim() })
    return false
  }
}

const CHOICES = [
  { key: "kiosk", icon: Gamepad2, title: "Kiosk", hint: "Hash game menu, timer on screen" },
  { key: "whole", icon: MonitorUp, title: "Whole PC", hint: "Windows desktop, any game or launcher" },
] as const

/** Asked before a PC session starts. Renders nothing for consoles, or when this person can't unlock PCs. */
export function PcAccessChoice({ overview, stationIds, selectedIds, value, onChange, disabled }: {
  overview: WholePcOverview | null; stationIds: number[]; selectedIds: number[]
  value: PcAccess; onChange: (value: PcAccess) => void; disabled?: boolean
}) {
  if (!asksPcAccess(overview, stationIds)) return null
  const problems = value === "whole" ? wholePcProblems(overview, selectedIds) : []
  return (
    <fieldset disabled={disabled} className="space-y-2">
      <legend className="mb-1.5 text-xs font-medium text-muted-foreground">What does the gamer get?</legend>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="What does the gamer get?">
        {CHOICES.map(({ key, icon: Icon, title, hint }) => (
          <button key={key} type="button" role="radio" aria-checked={value === key} onClick={() => onChange(key)}
            className={cn("flex items-start gap-2 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-50",
              value === key ? "border-primary bg-primary/10" : "border-border hover:bg-muted")}>
            <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", value === key ? "text-primary" : "text-muted-foreground")} />
            <span className="min-w-0"><span className="block text-sm font-semibold text-foreground">{title}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
          </button>
        ))}
      </div>
      {value === "whole" && <p className="text-xs text-muted-foreground">Nothing on the PC is blocked during the session. Time and billing run as usual, and it locks when the session ends.</p>}
      {problems.map(p => <p key={p} role="alert" className="text-xs text-amber-300">{p} It will start in the kiosk.</p>)}
    </fieldset>
  )
}

/** Shown on a running PC session: switch to the whole PC and back. */
export function WholePcSwitch({ consoleId, overview, onChanged, className }: {
  consoleId: number; overview: WholePcOverview | null; onChanged: () => void; className?: string
}) {
  const { selectedCafeId } = useAccess()
  const [busy, setBusy] = useState(false)
  if (!selectedCafeId || !asksPcAccess(overview, [consoleId])) return null
  const item = wholePcOn(overview, consoleId)
  const given = item?.state === "open" || item?.state === "waiting"

  async function change() {
    if (busy) return
    if (!given && !await confirmDialog("Give this gamer the whole PC? The kiosk steps aside and nothing on the PC is blocked. It locks again when the session ends.")) return
    setBusy(true)
    try {
      if (given) {
        await cafeCall(`/${selectedCafeId}/pc-whole-sessions/${consoleId}/end`, {})
        toast.success("Going back to the kiosk")
      } else await giveWholePc(selectedCafeId!, [consoleId], [])
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not change this PC. Try again.")
    } finally {
      setBusy(false)
      onChanged()
    }
  }

  const Icon = busy ? Loader2 : given ? Lock : MonitorUp
  return (
    <div className={cn("flex items-center justify-between gap-2", className)}>
      <span className="min-w-0 truncate text-xs text-muted-foreground" title={item?.note || undefined}>{wholePcLabel(item) || "In the kiosk"}</span>
      <Button type="button" size="sm" variant="outline" className="h-8 shrink-0 gap-1.5 text-xs" disabled={busy} onClick={() => void change()}>
        <Icon className={cn("h-3.5 w-3.5", busy && "animate-spin")} />{given ? "Back to kiosk" : "Give whole PC"}
      </Button>
    </div>
  )
}
