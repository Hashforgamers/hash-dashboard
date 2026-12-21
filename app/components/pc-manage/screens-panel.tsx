"use client"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Eye, Maximize2, MonitorOff, MonitorPlay, Pause, Play, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useSocket } from "@/app/context/SocketContext"
import { DASHBOARD_URL } from "@/src/config/env"
import { cn } from "@/lib/utils"
import { ago, pcStatus, watchablePcs, type Pc } from "@/lib/pc-manage"
import { type StartOptions } from "@/lib/pc-remote-control"
import { RemoteConnectDialog, RemoteDesktopView, type RemoteRequest } from "./remote-desktop"
import { usePcFleet } from "./pcs-panel"
import { Empty, Tone, sendAction } from "./shared"
import { SectionSkeleton } from "@/components/ui/section-skeleton"

const WATCH_SECONDS = 60
const RENEW_MS = 45_000
/** A picture older than this is shown dimmed as "Old picture". */
const STALE_MS = 30_000

type Shot = { url: string; at: string | null; black?: boolean }

/** True when a decoded screen picture is (almost) all black: the PC's screen copy failed, not a dark game.
 * Samples a 32x18 copy; JPEG noise stays well under the threshold. */
export function isBlackPicture(img: HTMLImageElement): boolean {
  try {
    const c = document.createElement("canvas")
    c.width = 32; c.height = 18
    const g = c.getContext("2d", { willReadFrequently: true })
    if (!g || !img.naturalWidth) return false
    g.drawImage(img, 0, 0, c.width, c.height)
    const d = g.getImageData(0, 0, c.width, c.height).data
    for (let i = 0; i < d.length; i += 4) if (d[i] > 16 || d[i + 1] > 16 || d[i + 2] > 16) return false
    return true
  } catch { return false }
}

/** When the picture was taken: the image's own header, else the fleet's last screen time. */
const takenAt = (pc: Pc, shot?: Shot) => shot?.at || pc.screen_at || null

/** Screen wall: a live thumbnail of every PC while this tab is open; click one for a bigger, faster view.
 * PCs only send their screen while someone watches (the server refuses it otherwise) and show a small
 * "screen viewed by staff" mark meanwhile. */
export function ScreensPanel({ vendorId, focusId, onFocus }: { vendorId: number; focusId: number | null; onFocus: (id: number | null) => void }) {
  const { socket } = useSocket()
  const { data } = usePcFleet(vendorId)
  const [pausedByUser, setPaused] = useState(false)
  const [liveOpen, setLiveOpen] = useState(false)
  const paused = pausedByUser || liveOpen
  const [images, setImages] = useState<Record<number, Shot>>({})
  const [connect, setConnect] = useState<RemoteRequest | null>(null)
  const [remote, setRemote] = useState<{ pc: Pc; opts: StartOptions } | null>(null)
  const markBlack = useCallback((consoleId: number, url: string, black: boolean) =>
    setImages(m => m[consoleId]?.url === url && !!m[consoleId].black !== black ? { ...m, [consoleId]: { ...m[consoleId], black } } : m), [])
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
      setImages(m => ({ ...m, [consoleId]: { url, at: r.headers.get("X-Captured-At"), black: m[consoleId]?.black } }))
      if (old) setTimeout(() => URL.revokeObjectURL(old), 1000)
    } catch { /* next frame */ } finally { inflight.current.delete(consoleId) }
  }, [vendorId])

  // Live view (WebRTC) uses another screen capture on the PC, so it works even when the wall's pictures come back
  // black. The wall pauses while it is open so the PC isn't asked for both.
  useEffect(() => { setLiveOpen(!!connect || !!remote) }, [connect, remote])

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

  if (!data) return <SectionSkeleton variant="cards" className="p-6" label="Loading PCs" />
  const focus = pcs.find(p => p.console_id === focusId) || null

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted-foreground"><Eye className="mr-1 inline h-4 w-4" />
          {pausedByUser ? "Paused." : liveOpen ? "Paused while a live view is open." : `Live from ${watchable.length} PC${watchable.length === 1 ? "" : "s"}.`} Gamers see a small mark while their screen is viewed.</p>
        <Button size="sm" variant="outline" className="ml-auto" onClick={() => setPaused(p => !p)}>
          {pausedByUser ? <><Play className="mr-1.5 h-3.5 w-3.5" />Resume</> : <><Pause className="mr-1.5 h-3.5 w-3.5" />Pause</>}
        </Button>
      </div>

      {focus && (
        <div className="rounded-xl border bg-card p-3">
          <div className="mb-2 flex items-center gap-2">
            <p className="font-semibold">{focus.console_name}</p><Tone tone={pcStatus(focus).tone}>{pcStatus(focus).label}</Tone>
            <span className="text-xs text-muted-foreground">{takenAt(focus, images[focus.console_id]) ? ago(takenAt(focus, images[focus.console_id])) : ""}</span>
            {focus.supports.includes("remote_control") && (
              <Button size="sm" variant="outline" className="ml-auto" onClick={() => setConnect({ pc: focus, mode: "view" })}>
                <MonitorPlay className="mr-1.5 h-3.5 w-3.5" />Watch live
              </Button>
            )}
            <Button size="sm" variant="ghost" className={cn("h-8 w-8 p-0", !focus.supports.includes("remote_control") && "ml-auto")} onClick={() => onFocus(null)} aria-label="Close"><X className="h-4 w-4" /></Button>
          </div>
          <Frame pc={focus} image={images[focus.console_id]} onBlack={markBlack} large />
        </div>
      )}

      {!pcs.length && <Empty icon={MonitorOff} title="No PCs yet" />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {pcs.map(pc => (
          <button key={pc.console_id} type="button" onClick={() => onFocus(pc.console_id)} disabled={!watchable.includes(pc)}
            className={cn("group rounded-xl border bg-card p-2 text-left transition hover:border-foreground/30", focusId === pc.console_id && "border-primary")}>
            <Frame pc={pc} image={images[pc.console_id]} onBlack={markBlack} />
            <div className="mt-2 flex items-center gap-2 px-1">
              <span className="truncate text-sm font-medium">{pc.console_name}</span>
              <Tone tone={pcStatus(pc).tone} className="ml-auto">{pcStatus(pc).label}</Tone>
              <Maximize2 className="h-3.5 w-3.5 text-muted-foreground opacity-0 group-hover:opacity-100" />
            </div>
          </button>
        ))}
      </div>
      {connect && <RemoteConnectDialog vendorId={vendorId} request={connect} onClose={() => setConnect(null)}
        onStart={opts => { setRemote({ pc: connect.pc, opts }); setConnect(null) }} />}
      {remote && <RemoteDesktopView pc={remote.pc} opts={remote.opts} onClose={() => setRemote(null)} />}
    </div>
  )
}

function Frame({ pc, image, onBlack, large }: {
  pc: Pc; image?: Shot; onBlack: (consoleId: number, url: string, black: boolean) => void; large?: boolean
}) {
  const at = takenAt(pc, image)
  const t = at ? Date.parse(at.endsWith("Z") || at.includes("+") ? at : at + "Z") : NaN
  const stale = Number.isFinite(t) && Date.now() - t > STALE_MS
  return (
    <div className={cn("relative flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-black", large && "max-h-[70vh]")}>
      {image ? <img src={image.url} alt={`${pc.console_name} screen`} className={cn("h-full w-full object-contain", stale && "opacity-50")}
          onLoad={e => onBlack(pc.console_id, image.url, isBlackPicture(e.currentTarget))} />
        : <span className="px-4 text-center text-xs text-muted-foreground">
            {!pc.linked ? "Kiosk not linked" : !pc.online ? "PC is off or offline" : !pc.supports.includes("screen_watch") ? "Needs the latest kiosk app" : "Waiting for the first picture…"}
          </span>}
      {image?.black && (
        <span className="absolute inset-x-3 top-1/2 -translate-y-1/2 text-center text-xs text-muted-foreground">
          This PC is sending a black picture.
          <span className="block text-[11px] opacity-80">
            {pc.supports.includes("remote_control") ? "Open it and use Watch live to see the real screen." : "Its screen copy isn't working: update the kiosk app."}
          </span>
        </span>
      )}
      {stale && <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1.5 text-[10px] text-amber-300">Old picture{at ? ` · ${ago(at)}` : ""}</span>}
    </div>
  )
}
