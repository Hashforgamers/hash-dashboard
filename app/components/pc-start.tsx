"use client"
// A session was started but its PC missed it: say so, and start it on the PC from here.
import { useCallback, useEffect, useState } from "react"
import { Loader2, Lock, Play } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { cafeCall } from "@/lib/cafe-api"
import { useAccess } from "@/app/context/AccessContext"
import { useSocket } from "@/app/context/SocketContext"
import { pcStartNotice, type PcStartResult, type PcStarts } from "@/lib/pc-start"

const EVENTS = ["pc.activity.updated", "session.updated", "current_slot", "connect"]

/** Null while loading, without access to start sessions, and on servers without the feature. */
export function usePcStarts(enabled: boolean) {
  const { selectedCafeId, activeStaff } = useAccess()
  const { socket } = useSocket()
  const [starts, setStarts] = useState<PcStarts | null>(null)
  const staffId = activeStaff?.id
  const on = enabled && !!staffId && !!selectedCafeId

  const refresh = useCallback(async () => {
    if (!on) return
    try { setStarts(await cafeCall<PcStarts>(`/${selectedCafeId}/pc-session-starts`)) } catch { /* keep the last answer */ }
  }, [on, selectedCafeId])

  useEffect(() => {
    setStarts(null)
    if (!on) return
    void refresh()
    const timer = setInterval(() => { void refresh() }, 15_000)
    let soon: ReturnType<typeof setTimeout> | null = null
    const update = () => { soon ??= setTimeout(() => { soon = null; void refresh() }, 1500) }
    EVENTS.forEach(event => socket?.on(event, update))
    return () => { clearInterval(timer); if (soon) clearTimeout(soon); EVENTS.forEach(event => socket?.off(event, update)) }
  }, [on, refresh, socket])

  return { starts, refresh }
}

/** Every PC of a squad that missed the start, one line each with its name. */
export function StartOnPcs({ consoleIds, ...props }: {
  consoleIds: number[]; starts: PcStarts | null; onChanged: () => void; className?: string
}) {
  return <>{consoleIds.map(id => <StartOnPc key={id} consoleId={id} showName={consoleIds.length > 1} {...props} />)}</>
}

/** Renders nothing while the PC is playing its session. */
export function StartOnPc({ consoleId, starts, onChanged, className, showName }: {
  consoleId: number; starts: PcStarts | null; onChanged: () => void; className?: string; showName?: boolean
}) {
  const { selectedCafeId } = useAccess()
  const [busy, setBusy] = useState(false)
  const notice = pcStartNotice(starts, consoleId)
  if (!selectedCafeId || !notice) return null

  async function start() {
    if (busy) return
    setBusy(true)
    try {
      const pc = await cafeCall<PcStartResult>(`/${selectedCafeId}/pc-session-starts/${consoleId}`, {})
      if (pc.online) toast.success(`Starting on ${pc.console_name}`, { description: "It unlocks in a few seconds. If it stays locked, use Restart kiosk app under PC Kiosk." })
      else toast.warning(`${pc.console_name} is offline`, { description: "It starts by itself if the PC comes back online in the next 10 minutes." })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not start this PC. Try again.")
    } finally {
      setBusy(false)
      onChanged()
    }
  }

  const Icon = busy ? Loader2 : Play
  return (
    <div className={cn("flex items-center justify-between gap-2", className)}>
      <span className={cn("inline-flex min-w-0 items-center gap-1.5 text-xs", notice.urgent ? "font-medium text-amber-300" : "text-muted-foreground")}>
        {notice.urgent && <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden />}<span className="truncate">{showName ? `${notice.name}: ${notice.text}` : notice.text}</span>
      </span>
      {notice.canStart && (
        <Button type="button" size="sm" variant={notice.urgent ? "default" : "outline"} className="h-8 shrink-0 gap-1.5 text-xs" disabled={busy} onClick={() => void start()}>
          <Icon className={cn("h-3.5 w-3.5", busy && "animate-spin")} aria-hidden />Start on PC
        </Button>
      )}
    </div>
  )
}
