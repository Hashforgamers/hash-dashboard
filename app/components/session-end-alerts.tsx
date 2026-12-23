"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { useAccess } from "@/app/context/AccessContext"
import { useSocket } from "@/app/context/SocketContext"
import { useTimeFormat } from "@/app/hooks/useTimeFormat"
import { formatClock } from "@/lib/time-format"
import { useViewOnly } from "@/lib/view-only"
import { cafeCall } from "@/lib/cafe-api"
import { actionKey, decisionKey, needsDecision, type RuntimeItem } from "@/lib/kiosk-settings"

const EXTEND_CHOICES = [15, 30, 60]
const PUSH_CHOICES = [5, 10]

/**
 * Floating alerts when a PC session reaches its end and the cafe chose "Ask staff first"
 * (Settings > PC Kiosk). Staff pick Extend, End now, or push the next booked gamer back.
 * Server: session.end_decision socket event + /api/cafe/<id>/extensions (session_end_decision.py).
 */
export function SessionEndAlerts() {
  const { selectedCafeId, activeStaff, can } = useAccess()
  const { socket } = useSocket()
  const viewOnly = useViewOnly() // the staff member on shift decides
  const { format } = useTimeFormat()
  const [items, setItems] = useState<RuntimeItem[]>([])
  const [hidden, setHidden] = useState<Record<string, true>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<Record<string, string>>({})
  const seen = useRef(new Set<string>())
  const context = useRef("")
  context.current = `${selectedCafeId}:${activeStaff?.id}`

  const refresh = useCallback(async () => {
    if (!selectedCafeId || !activeStaff) return
    const key = `${selectedCafeId}:${activeStaff.id}`
    const data = await cafeCall<{ items: RuntimeItem[] }>(`/${selectedCafeId}/extensions`)
    if (context.current !== key) return
    const open = data.items.filter(needsDecision)
    for (const item of open) {
      const id = decisionKey(item)
      if (!seen.current.has(id)) {
        seen.current.add(id)
        toast.warning(`${item.console_name}: ${item.gamer_name}'s time is ending. Extend or end?`)
      }
    }
    setItems(open)
  }, [selectedCafeId, activeStaff])

  useEffect(() => {
    let alive = true
    setItems([]); setHidden({})
    const update = () => { if (alive) void refresh().catch(() => {}) }
    update()
    const poll = window.setInterval(update, 30000)
    socket?.on("session.end_decision", update)
    socket?.on("session.updated", update)
    socket?.on("connect", update)
    return () => {
      alive = false
      window.clearInterval(poll)
      socket?.off("session.end_decision", update)
      socket?.off("session.updated", update)
      socket?.off("connect", update)
    }
  }, [refresh, socket])

  async function act(item: RuntimeItem, kind: "staff-extend" | "staff-end" | "delay-next", minutes?: number) {
    const id = `${item.runtime_id}:${kind}:${minutes ?? ""}`
    setBusy(id); setError(current => ({ ...current, [item.runtime_id]: "" }))
    try {
      const body: Record<string, unknown> = { idempotency_key: actionKey(kind, item, minutes ?? "") }
      if (minutes != null) body.minutes = minutes
      await cafeCall(`/${selectedCafeId}/extensions/${item.runtime_id}/${kind}`, body)
      toast.success(kind === "staff-extend" ? `${item.console_name}: added ${minutes} min, pay at desk.`
        : kind === "staff-end" ? `${item.console_name} locks in about a minute.`
        : `Next gamer on ${item.console_name} pushed back ${minutes} min.`)
      await refresh()
    } catch (e) {
      setError(current => ({ ...current, [item.runtime_id]: e instanceof Error ? e.message : "Could not do that. Try again." }))
    } finally {
      setBusy(null)
    }
  }

  const visible = items.filter(item => !hidden[decisionKey(item)])
  if (viewOnly || !activeStaff || !visible.length) return null
  const canAct = can("booking.manage")
  const clock = (value?: string | null) => (value ? formatClock(new Date(value), format, { fallback: "" }) : "")

  return (
    <div className="fixed bottom-20 right-4 z-50 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-3" role="region" aria-label="Sessions ending">
      {visible.map(item => {
        const d = item.end_decision!
        const holding = d.status === "hold"
        const pushOnly = !!d.next_booking_at && !d.can_hold
        return (
          <div key={item.runtime_id} role="alert" className="rounded-lg border border-amber-500/50 bg-card p-4 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-semibold">{item.console_name} · {item.gamer_name}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {holding
                    ? `Paid time is over. Held open until ${clock(d.hold_until)} while you decide, billed at the desk.`
                    : `Paid time ends at ${clock(d.ends_at || item.reserved_until)}. What should happen?`}
                  {d.next_booking_at && ` Next booking on this PC at ${clock(d.next_booking_at)}.`}
                </p>
              </div>
              <button type="button" className="text-xs text-muted-foreground hover:text-foreground" aria-label="Hide"
                onClick={() => setHidden(current => ({ ...current, [decisionKey(item)]: true }))}>Hide</button>
            </div>
            {canAct ? (
              <div className="mt-3 space-y-2">
                <div className="flex flex-wrap gap-2">
                  {EXTEND_CHOICES.map(m => (
                    <Button key={m} size="sm" disabled={!!busy} onClick={() => act(item, "staff-extend", m)}>+{m} min</Button>
                  ))}
                  <Button size="sm" variant="destructive" disabled={!!busy} onClick={() => act(item, "staff-end")}>End now</Button>
                </div>
                {pushOnly && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>Or push the next gamer back:</span>
                    {PUSH_CHOICES.map(m => (
                      <Button key={m} size="sm" variant="outline" disabled={!!busy} onClick={() => act(item, "delay-next", m)}>{m} min</Button>
                    ))}
                  </div>
                )}
                {pushOnly && <p className="text-[11px] text-muted-foreground">Pushing a booking counts as a delay strike for the cafe. The next gamer keeps their full time.</p>}
              </div>
            ) : (
              <p className="mt-2 text-xs text-muted-foreground">Ask the owner or a manager to extend or end this session.</p>
            )}
            {error[item.runtime_id] && <p role="status" className="mt-2 text-xs text-red-400">{error[item.runtime_id]}</p>}
          </div>
        )
      })}
    </div>
  )
}
