"use client"
// Move a gamer who is playing to another PC (hfg-dashboard-service: services/session_move.py).
import { useCallback, useEffect, useRef, useState } from "react"
import { ArrowRightLeft, Loader2, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { cafeCall } from "@/lib/cafe-api"
import { movePcs, sessionMoveUrl, type MoveOptions, type MovePc, type MoveResult } from "@/lib/session-move"
import type { Station } from "@/lib/station-map"

export function MoveSessionDialog({ vendorId, station, stations, onClose, onDone }: {
  vendorId: number; station: Station; stations: Station[]; onClose: () => void; onDone: () => void
}) {
  const [pcs, setPcs] = useState<MovePc[] | null>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const [moving, setMoving] = useState(false)
  const player = station.player || "Guest"
  // Station names only label the list; a live refresh of them must not reload it.
  const codes = useRef(new Map<number, string>())
  codes.current = new Map(stations.map(s => [s.id, s.code]))

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const list = movePcs(await cafeCall<MoveOptions>(sessionMoveUrl(vendorId, station.id)), codes.current)
      setPcs(list)
      setPicked(id => (list.some(p => p.id === id && !p.problem) ? id : null))
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the PCs.")
    } finally { setLoading(false) }
  }, [vendorId, station.id])
  useEffect(() => { void load() }, [load])

  const target = pcs?.find(p => p.id === picked)
  const move = async () => {
    if (!target || moving) return
    setMoving(true); setError("")
    try {
      await cafeCall<MoveResult>(sessionMoveUrl(vendorId, station.id), { to_console_id: target.id })
      toast.success(`${player} moved to ${target.code}`, { description: `${target.code} opens in a few seconds and ${station.code} locks. Time left and bill stay the same.` })
      onDone(); onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not move the session.")
      void load()
    } finally { setMoving(false) }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !moving) onClose() }}>
      <DialogContent className="max-h-[90vh] max-w-md gap-4 overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><ArrowRightLeft className="h-4 w-4 text-primary" />Move {player} to another PC</DialogTitle>
          <DialogDescription className="text-left">The same session goes on. Time left, bill and food move along, and {station.code} locks.</DialogDescription>
        </DialogHeader>
        {!pcs ? (loading && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Checking your PCs…</p>)
          : pcs.length === 0 ? <p className="text-sm text-muted-foreground">This cafe has no other PC.</p> : (
            <div role="radiogroup" aria-label="Move to" className="space-y-1.5">
              {pcs.map(p => (
                <button key={p.id} type="button" role="radio" aria-checked={picked === p.id} disabled={!!p.problem || moving} onClick={() => { setPicked(p.id); setError("") }}
                  className={cn("flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:cursor-not-allowed",
                    picked === p.id ? "border-primary bg-primary/10" : p.problem ? "border-border opacity-60" : "border-border hover:bg-muted")}>
                  <span className="shrink-0 font-semibold text-foreground">{p.code}</span>
                  <span className={cn("text-right text-xs", p.problem ? "text-muted-foreground" : "text-emerald-300")}>{p.problem || "Free and on"}</span>
                </button>
              ))}
            </div>
          )}
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        <div className="flex items-center gap-2">
          <Button type="button" variant="ghost" size="sm" className="h-9 gap-1.5" disabled={loading || moving} onClick={() => { setError(""); void load() }}>
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />Check again
          </Button>
          <Button type="button" size="sm" className="ml-auto h-9 gap-1.5" disabled={!target || moving} onClick={() => { void move() }}>
            {moving && <Loader2 className="h-4 w-4 animate-spin" />}{target ? `Move to ${target.code}` : "Choose a PC"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
