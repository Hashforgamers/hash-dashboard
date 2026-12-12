"use client"

// End (and collect) a self-QR / kiosk session from the station floor: kid
// accounts and wallet players who started on the PC have no booking, so the
// booking End & collect overlay cannot close them.
import { useCallback, useEffect, useState } from "react"
import { Power, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { useAccess } from "@/app/context/AccessContext"
import { cafeCall, rupees } from "@/lib/cafe-api"
import { afterEnd, duePaise, KIOSK_METHOD_LABEL, sessionKindLabel, settleKey, type KioskCollectMethod, type KioskSessionSnapshot } from "@/lib/kiosk-session-end"

export type KioskEndTarget = { sessionId: string; code: string; player: string | null; clock?: string }

export function KioskSessionEndDialog({ vendorId, target, onClose, onDone }: {
  vendorId: number | string | null | undefined
  target: KioskEndTarget | null
  onClose: () => void
  onDone: () => void
}) {
  const { can, activeStaff } = useAccess()
  const [snap, setSnap] = useState<KioskSessionSnapshot | null>(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [ended, setEnded] = useState(false)
  const canCollect = can("wallet.topup")
  const canEnd = activeStaff?.role === "owner" || can("booking.manage")
  const prefix = `/${vendorId}`

  const load = useCallback(async () => {
    if (!target || !vendorId) return
    setLoading(true); setError("")
    try {
      const live = await cafeCall<{ items: KioskSessionSnapshot[] }>(`${prefix}/sessions/live?exclude_existing_bookings=1`)
      setSnap(live.items.find(item => item.id === target.sessionId) || null)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Session details could not be loaded.")
    } finally { setLoading(false) }
  }, [prefix, target, vendorId])

  useEffect(() => { setSnap(null); setEnded(false); setError(""); void load() }, [load])

  if (!target) return null
  const due = duePaise(snap)
  const name = snap?.gamer_name || target.player || "Gamer"

  const settle = async (method: KioskCollectMethod, amount: number) => {
    await cafeCall(`${prefix}/sessions/${target.sessionId}/settle`, { method, expected_amount: amount, idempotency_key: settleKey(target.sessionId, method, amount) })
    toast.success(`${rupees(amount)} received by ${KIOSK_METHOD_LABEL[method]}. ${target.code} is free.`)
  }

  const run = async (method: KioskCollectMethod | null) => {
    if (busy) return
    setBusy(true); setError("")
    try {
      if (ended) {
        // Already ended: this only records the money.
        if (method && due > 0) await settle(method, due)
        onDone(); onClose(); return
      }
      const result = await cafeCall<KioskSessionSnapshot>(`${prefix}/sessions/${target.sessionId}/end`, {})
      const final = duePaise(result)
      const next = afterEnd(due, final, method)
      if (next === "settle" && method) { await settle(method, final); onDone(); onClose(); return }
      if (next === "confirm") {
        setEnded(true); setSnap({ ...(snap || { id: target.sessionId }), ...result })
        setError(`Session ended. Final amount is ${rupees(final)}: confirm what you received.`)
        onDone(); return
      }
      toast.success(final > 0 ? `${target.code} is free. ${rupees(final)} left on ${name}'s tab (Live sessions).` : `${target.code} is free.`)
      onDone(); onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not end the session. Try again.")
    } finally { setBusy(false) }
  }

  const clock = (value?: string | null) => value ? new Date(value).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "—"

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose() }}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-md gap-0 overflow-hidden rounded-lg border-border bg-card p-0 text-foreground">
        <div className="border-b border-border p-4">
          <DialogTitle>{ended ? "Collect payment" : `End session on ${target.code}`}</DialogTitle>
          <DialogDescription className="mt-1 text-sm text-muted-foreground">{name} · started on the PC ({sessionKindLabel(snap?.kind)})</DialogDescription>
        </div>
        <div className="space-y-3 p-4 text-sm">
          {loading && !snap ? (
            <p role="status" className="flex items-center gap-2 text-muted-foreground"><RefreshCw className="h-4 w-4 animate-spin" />Loading session…</p>
          ) : (
            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div><dt className="t-label">Time</dt><dd className="mt-0.5 tabular-nums">{clock(snap?.started_at)} – {clock(snap?.ends_at)}</dd></div>
              <div><dt className="t-label">{ended ? "Final amount" : "Due now"}</dt><dd className={due > 0 ? "mt-0.5 tabular-nums text-amber-300" : "mt-0.5 text-emerald-300"}>{snap ? (due > 0 ? rupees(due) : "Paid from wallet") : "—"}</dd></div>
            </dl>
          )}
          {!snap && !loading && !error && <p className="text-xs text-muted-foreground">This session is no longer live. Refresh the floor.</p>}
          {error && <p role="alert" className="rounded-md border border-amber-500/30 bg-amber-500/5 p-2 text-xs text-amber-200">{error}</p>}
          {!canEnd && !ended && <p className="text-xs text-muted-foreground">Your role can&apos;t end sessions. Ask the owner or a manager.</p>}
        </div>
        <div className="flex flex-col gap-2 border-t border-border bg-muted/30 p-4">
          {due > 0 && canCollect ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                {(["cash", "cafe_upi"] as KioskCollectMethod[]).map(method => (
                  <Button key={method} type="button" variant="success" disabled={busy || !snap || (!ended && !canEnd)} onClick={() => void run(method)}>
                    {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : null}{ended ? "" : "End & "}collect {rupees(due)} {KIOSK_METHOD_LABEL[method]}
                  </Button>
                ))}
              </div>
              {!ended && <Button type="button" variant="ghost" size="sm" disabled={busy || !snap || !canEnd} onClick={() => void run(null)}>End now, collect later</Button>}
            </>
          ) : !ended ? (
            <Button type="button" variant="soft-danger" disabled={busy || !snap || !canEnd} onClick={() => void run(null)}>
              {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Power className="h-4 w-4" />}End session
            </Button>
          ) : (
            <Button type="button" variant="outline" onClick={onClose}>Close</Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
