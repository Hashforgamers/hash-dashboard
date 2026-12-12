"use client"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Eye, Loader2, Maximize2, MonitorOff, Pause, Play, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useSocket } from "@/app/context/SocketContext"
import { DASHBOARD_URL } from "@/src/config/env"
import { cn } from "@/lib/utils"
import { ago, pcStatus, watchablePcs, type Pc } from "@/lib/pc-manage"
import { usePcFleet } from "./pcs-panel"
import { Empty, Tone, sendAction } from "./shared"

const WATCH_SECONDS = 60
const RENEW_MS = 45_000

/** Screen wall: a live thumbnail of every PC while this tab is open; click one for a bigger, faster view.
 * PCs only send their screen while someone watches (the server refuses it otherwise) and show a small
 * "screen viewed by staff" mark meanwhile. */
export function ScreensPanel({ vendorId, focusId, onFocus }: { vendorId: number; focusId: number | null; onFocus: (id: number | null) => void }) {
  const { socket } = useSocket()
  const { data } = usePcFleet(vendorId)
  const [paused, setPaused] = useState(false)
  const [images, setImages] = useState<Record<number, { url: string; at: string | null }>>({})
  const inflight = useRef<Set<number>>(new Set())
  const urls = useRef<Record<number, string>>({})

  const pcs = useMemo(() => data?.items || [], [data])
  const watchable = useMemo(() => watchablePcs(pcs), [pcs])
  const watchKey = watchable.map(p => p.console_id).join(",")

  const fetchImage = useCallback(async (consoleId: number) => {
    if (inflight.current.has(consoleId)) return
    inflight.current.add(consoleId)
    try {
      const r = await fetch(`${DASHBOARD_URL}/api/cafe/${vendorId}/pc-screens/${consoleId}/image`, {
        cache: "no-store", headers: { Authorization: `Bearer ${localStorage.getItem("rbac_access_token_v1") ?? ""}` },
      })
      if (!r.ok) return
      const blob = await r.blob()
      const url = URL.createObjectURL(blob)
      const old = urls.current[consoleId]
      urls.current[consoleId] = url
      setImages(m => ({ ...m, [consoleId]: { url, at: r.headers.get("X-Captured-At") } }))
      if (old) setTimeout(() => URL.revokeObjectURL(old), 1000)
    } catch { /* next frame */ } finally { inflight.current.delete(consoleId) }
  }, [vendorId])

  useEffect(() => () => { Object.values(urls.current).forEach(u => URL.revokeObjectURL(u)) }, [])

  // Ask PCs to stream while the wall is open (renewed before it lapses). Focused PC streams faster and larger.
  useEffect(() => {
    if (paused || !watchKey) return
    const ids = watchKey.split(",").map(Number)
    const start = () => {
      const others = ids.filter(id => id !== focusId)
      if (others.length) sendAction(vendorId, "screen_watch", others, { seconds: WATCH_SECONDS, interval: 5, max_width: 480 })
      if (focusId != null && ids.includes(focusId)) sendAction(vendorId, "screen_watch", [focusId], { seconds: WATCH_SECONDS, interval: 2, max_width: 1280 })
    }
    start()
    const t = setInterval(start, RENEW_MS)
    return () => clearInterval(t)
  }, [vendorId, watchKey, focusId, paused])

  useEffect(() => {
    if (!socket || paused) return
    const onScreen = (e: { console_id?: number }) => { if (typeof e?.console_id === "number") fetchImage(e.console_id) }
    socket.on("pc.screen.updated", onScreen)
    return () => { socket.off("pc.screen.updated", onScreen) }
  }, [socket, paused, fetchImage])

  // Fallback when the socket is down, and the first paint.
  useEffect(() => {
    if (paused || !watchKey) return
    const ids = watchKey.split(",").map(Number)
    ids.forEach(fetchImage)
    const t = setInterval(() => ids.forEach(fetchImage), 8000)
    return () => clearInterval(t)
  }, [watchKey, paused, fetchImage])

  if (!data) return <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading PCs…</div>
  const focus = pcs.find(p => p.console_id === focusId) || null

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted-foreground"><Eye className="mr-1 inline h-4 w-4" />
          {paused ? "Paused." : `Live from ${watchable.length} PC${watchable.length === 1 ? "" : "s"}.`} Gamers see a small mark while their screen is viewed.</p>
        <Button size="sm" variant="outline" className="ml-auto" onClick={() => setPaused(p => !p)}>
          {paused ? <><Play className="mr-1.5 h-3.5 w-3.5" />Resume</> : <><Pause className="mr-1.5 h-3.5 w-3.5" />Pause</>}
        </Button>
      </div>

      {focus && (
        <div className="rounded-xl border bg-card p-3">
          <div className="mb-2 flex items-center gap-2">
            <p className="font-semibold">{focus.console_name}</p><Tone tone={pcStatus(focus).tone}>{pcStatus(focus).label}</Tone>
            <span className="text-xs text-muted-foreground">{images[focus.console_id]?.at ? ago(images[focus.console_id].at) : ""}</span>
            <Button size="sm" variant="ghost" className="ml-auto h-8 w-8 p-0" onClick={() => onFocus(null)} aria-label="Close"><X className="h-4 w-4" /></Button>
          </div>
          <Frame pc={focus} image={images[focus.console_id]} large />
        </div>
      )}

      {!pcs.length && <Empty icon={MonitorOff} title="No PCs yet" />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {pcs.map(pc => (
          <button key={pc.console_id} type="button" onClick={() => onFocus(pc.console_id)} disabled={!watchable.includes(pc)}
            className={cn("group rounded-xl border bg-card p-2 text-left transition hover:border-foreground/30", focusId === pc.console_id && "border-primary")}>
            <Frame pc={pc} image={images[pc.console_id]} />
            <div className="mt-2 flex items-center gap-2 px-1">
              <span className="truncate text-sm font-medium">{pc.console_name}</span>
              <Tone tone={pcStatus(pc).tone} className="ml-auto">{pcStatus(pc).label}</Tone>
              <Maximize2 className="h-3.5 w-3.5 text-muted-foreground opacity-0 group-hover:opacity-100" />
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

function Frame({ pc, image, large }: { pc: Pc; image?: { url: string; at: string | null }; large?: boolean }) {
  const stale = image?.at ? Date.now() - Date.parse(image.at) > 30_000 : false
  return (
    <div className={cn("relative flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-black", large && "max-h-[70vh]")}>
      {image ? <img src={image.url} alt={`${pc.console_name} screen`} className={cn("h-full w-full object-contain", stale && "opacity-50")} />
        : <span className="px-4 text-center text-xs text-muted-foreground">
            {!pc.linked ? "Kiosk not linked" : !pc.online ? "PC is off or offline" : !pc.supports.includes("screen_watch") ? "Needs the latest kiosk app" : "Waiting for the first picture…"}
          </span>}
      {stale && <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1.5 text-[10px] text-amber-300">Old picture</span>}
    </div>
  )
}
