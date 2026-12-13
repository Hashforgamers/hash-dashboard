"use client"

// End (and collect) a self-QR / kiosk session from the station floor: kid
// accounts and wallet players who started on the PC have no booking, so the
// booking End & collect overlay cannot close them.
import { useCallback, useEffect, useState } from "react"
import { Banknote, Power, RefreshCw, Smartphone } from "lucide-react"
import { toast } from "sonner"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useAccess } from "@/app/context/AccessContext"
import { cafeCall, rupees } from "@/lib/cafe-api"
import { afterEnd, duePaise, KIOSK_METHOD_LABEL, sessionKindLabel, settleKey, type KioskCollectMethod, type KioskSessionSnapshot } from "@/lib/kiosk-session-end"
import { SectionSkeleton } from "@/components/ui/section-skeleton"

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
  const [waiving, setWaiving] = useState(false)
  const [reason, setReason] = useState("")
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

  useEffect(() => { setSnap(null); setEnded(false); setError(""); setWaiving(false); setReason(""); void load() }, [load])

  if (!target) return null
  const due = duePaise(snap)
  // Only PC-metered extra time (kiosk runtime) can be waived; the owner decides.
  const canWaive = activeStaff?.role === "owner" && snap?.billing === "metered_extension" && due > 0
  const reasonOk = reason.trim().length >= 3 && reason.trim().length <= 500
  const name = snap?.gamer_name || target.player || "Gamer"

  const settle = async (method: KioskCollectMethod | "waiver", amount: number) => {
    await cafeCall(`${prefix}/sessions/${target.sessionId}/settle`, {
      method, expected_amount: amount, idempotency_key: settleKey(target.sessionId, method, amount),
      ...(method === "waiver" ? { reason: reason.trim() } : {}),
    })
    toast.success(method === "waiver" ? `${rupees(amount)} waived. ${target.code} is free.` : `${rupees(amount)} received by ${KIOSK_METHOD_LABEL[method]}. ${target.code} is free.`)
  }

  const waive = async () => {
    if (busy || !reasonOk) return
    setBusy(true); setError("")
    try {
      let final = due
      if (!ended) final = duePaise(await cafeCall<KioskSessionSnapshot>(`${prefix}/sessions/${target.sessionId}/end`, {}))
      if (final > 0) await settle("waiver", final)
      else toast.success(`${target.code} is free.`)
      onDone(); onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not waive. Try again.")
    } finally { setBusy(false) }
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
      // Kid accounts: the server also puts the due on the kid's Gamer credit account.
      toast.success(final > 0 ? `${target.code} is free. ${rupees(final)} left on ${name}'s tab (Live sessions${result.kid_credit ? " and Gamer credit" : ""}).` : `${target.code} is free.`)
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
            <SectionSkeleton variant="lines" rows={4} label="Loading session" />
          ) : (
            <>
              <div className="flex items-baseline justify-between gap-3">
                <span className="t-label">{ended ? "Final amount" : "Due now"}</span>
                <span className={due > 0 ? "text-2xl font-semibold tabular-nums text-amber-300" : "text-base font-medium text-emerald-300"}>{snap ? (due > 0 ? rupees(due) : "Paid from wallet") : "—"}</span>
              </div>
              <p className="text-xs tabular-nums text-muted-foreground">Paid time {clock(snap?.started_at)} – {clock(snap?.ends_at)}{snap?.billing === "metered_extension" && due > 0 ? " · extra time metered by the PC" : ""}</p>
            </>
          )}
          {!snap && !loading && !error && <p className="text-xs text-muted-foreground">This session is no longer live. Refresh the floor.</p>}
          {error && <p role="alert" className="rounded-md border border-amber-500/30 bg-amber-500/5 p-2 text-xs text-amber-200">{error}</p>}
          {!canEnd && !ended && <p className="text-xs text-muted-foreground">Your role can&apos;t end sessions. Ask the owner or a manager.</p>}
        </div>
        <div className="flex flex-col gap-2 border-t border-border bg-muted/30 p-4">
          {waiving ? (
            <div className="space-y-2">
              <label className="t-label" htmlFor="kiosk-waive-reason">Why waive {rupees(due)}?</label>
              <Input id="kiosk-waive-reason" value={reason} maxLength={500} autoFocus placeholder="e.g. PC was locked, gamer had left" onChange={e => setReason(e.target.value)} />
              {reason && !reasonOk && <p className="text-xs text-amber-300">Write at least 3 characters.</p>}
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" disabled={busy} onClick={() => setWaiving(false)}>Back</Button>
                <Button type="button" variant="soft-warning" disabled={busy || !reasonOk || !snap || (!ended && !canEnd)} onClick={() => void waive()}>
                  {busy && <RefreshCw className="h-4 w-4 animate-spin" />}{ended ? "Waive" : "End & waive"}
                </Button>
              </div>
            </div>
          ) : due > 0 && canCollect ? (
            <>
              <p className="text-xs text-muted-foreground">{ended ? "Collect by" : "End and collect by"}</p>
              <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
                {(["cash", "cafe_upi"] as KioskCollectMethod[]).map(method => (
                  <Button key={method} type="button" variant="success" className="min-w-0" disabled={busy || !snap || (!ended && !canEnd)} onClick={() => void run(method)}>
                    {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : method === "cash" ? <Banknote className="h-4 w-4" /> : <Smartphone className="h-4 w-4" />}
                    <span className="truncate">{KIOSK_METHOD_LABEL[method]}</span>
                  </Button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                {!ended && <Button type="button" variant="ghost" size="sm" disabled={busy || !snap || !canEnd} onClick={() => void run(null)}>End now, collect later</Button>}
                {canWaive && <Button type="button" variant="ghost" size="sm" className="ml-auto" disabled={busy} onClick={() => setWaiving(true)}>Waive…</Button>}
              </div>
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
