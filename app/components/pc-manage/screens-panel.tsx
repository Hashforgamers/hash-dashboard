"use client"
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { ChevronLeft, ChevronRight, Eye, Info, Maximize2, MonitorOff, MonitorPlay, MoreHorizontal, Pause, Play, Sparkles, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useSocket } from "@/app/context/SocketContext"
import { DASHBOARD_URL } from "@/src/config/env"
import { cn } from "@/lib/utils"
import { ago, dueWatches, inGame, pcStatus, remoteSupport, screenWatches, watchablePcs, type Pc, type RemoteMode } from "@/lib/pc-manage"
import { Empty, Tone, sendAction } from "./shared"

const WATCH_SECONDS = 60
/** Renew this many seconds before a request lapses, so the pictures never stop. */
const RENEW_EARLY = 15
/** A picture older than this is shown dimmed as "Old picture". */
const STALE_MS = 30_000

export type Shot = { url: string; at: string | null; black?: boolean }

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
export const takenAt = (pc: Pc, shot?: Shot) => shot?.at || pc.screen_at || null

/** False while this browser tab is in the background: nobody is looking, so PCs shouldn't send their screens. */
function usePageVisible() {
  const [visible, setVisible] = useState(true)
  useEffect(() => {
    const update = () => setVisible(document.visibilityState !== "hidden")
    update()
    document.addEventListener("visibilitychange", update)
    return () => document.removeEventListener("visibilitychange", update)
  }, [])
  return visible
}

/** Keeps the online PCs of `pcs` streaming and holds their latest pictures. The focused PC streams faster and larger.
 * PCs with a game open are only watched while focused (see inGame).
 * Shared by PC Kiosk > Screen wall and Front Desk > Screens. */
export function useScreenWatch({ vendorId, pcs, focusId, paused: pausedByCaller, watchSeconds = WATCH_SECONDS }: {
  vendorId: number; pcs: Pc[]; focusId: number | null; paused: boolean
  /** How long each request keeps a PC streaming. Longer means fewer requests on a wall left open all day. */
  watchSeconds?: number
}) {
  const { socket } = useSocket()
  const visible = usePageVisible()
  const paused = pausedByCaller || !visible
  const [images, setImages] = useState<Record<number, Shot>>({})
  const markBlack = useCallback((consoleId: number, url: string, black: boolean) =>
    setImages(m => m[consoleId]?.url === url && !!m[consoleId].black !== black ? { ...m, [consoleId]: { ...m[consoleId], black } } : m), [])
  const inflight = useRef<Set<number>>(new Set())
  const urls = useRef<Record<number, string>>({})

  const watchable = useMemo(() => watchablePcs(pcs), [pcs])
  // Text, so the effects below only run again when a request really changes.
  const watchKey = JSON.stringify(screenWatches(pcs, focusId))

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

  useEffect(() => () => { Object.values(urls.current).forEach(u => URL.revokeObjectURL(u)) }, [])

  // Ask PCs to stream while the wall is open (renewed before it lapses).
  const sent = useRef(new Map<number, { want: string; at: number }>())
  useEffect(() => { sent.current.clear() }, [vendorId, paused])
  useEffect(() => {
    const watches = JSON.parse(watchKey) as ReturnType<typeof screenWatches>
    if (paused || !watches.length) return
    const renewMs = (watchSeconds - RENEW_EARLY) * 1000
    const start = () => dueWatches(watches, sent.current, Date.now(), renewMs).forEach(async ({ ids, ...params }) => {
      if (await sendAction(vendorId, "screen_watch", ids, { seconds: watchSeconds, ...params })) return
      // Not sent (no connection, or the server refused): try again in 15 s.
      ids.forEach(id => { const s = sent.current.get(id); if (s) s.at = Date.now() - renewMs + 15000 })
    })
    start()
    const t = setInterval(start, 5000)
    return () => clearInterval(t)
  }, [vendorId, watchKey, paused, watchSeconds])

  useEffect(() => {
    if (!socket || paused) return
    const onScreen = (e: { console_id?: number }) => { if (typeof e?.console_id === "number") fetchImage(e.console_id) }
    socket.on("pc.screen.updated", onScreen)
    return () => { socket.off("pc.screen.updated", onScreen) }
  }, [socket, paused, fetchImage])

  // Fallback when the socket is down, and the first paint.
  useEffect(() => {
    const ids = (JSON.parse(watchKey) as ReturnType<typeof screenWatches>).flatMap(w => w.ids)
    if (paused || !ids.length) return
    ids.forEach(fetchImage)
    const t = setInterval(() => ids.forEach(fetchImage), 8000)
    return () => clearInterval(t)
  }, [watchKey, paused, fetchImage])

  return { images, markBlack, watchable }
}

/** Screen wall: a live thumbnail of every PC in the current filter; click one for a bigger, faster view.
 * It is a view of the PC list, so selection, Details, Actions and Control work the same as on the cards.
 * PCs only send their screen while someone watches (the server refuses it otherwise) and show a small
 * "screen viewed by staff" mark meanwhile. */
export function ScreenWall({ vendorId, pcs, focusId, onFocus, liveOpen, selected, onToggle, onDetails, onActions, onRemote, startOnPc }: {
  vendorId: number; pcs: Pc[]; focusId: number | null; onFocus: (id: number | null) => void
  /** A remote session is starting or open: the wall pauses so the PC isn't asked for both. */
  liveOpen: boolean
  selected: Set<number>; onToggle: (id: number) => void
  onDetails: (pc: Pc) => void; onActions: (pc: Pc) => void; onRemote: (pc: Pc, mode?: RemoteMode) => void
  startOnPc?: (pc: Pc, className?: string) => ReactNode
}) {
  const [pausedByUser, setPaused] = useState(false)
  const paused = pausedByUser || liveOpen
  const { images, markBlack, watchable } = useScreenWatch({ vendorId, pcs, focusId, paused })

  const live = watchable.filter(p => !inGame(p) || p.console_id === focusId).length
  const focus = pcs.find(p => p.console_id === focusId) || null
  // Bring the big view into sight when a PC is opened from the grid or from a card's Screen button.
  const focusRef = useRef<HTMLDivElement>(null)
  const hasFocus = !!focus
  useEffect(() => { if (hasFocus) focusRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }) }, [hasFocus])
  // Step through the PCs that can show a screen, so staff can go round the room without going back to the grid.
  const step = useCallback((dir: 1 | -1) => {
    if (!watchable.length) return
    const i = watchable.findIndex(p => p.console_id === focusId)
    const next = watchable[(i + dir + watchable.length) % watchable.length]
    onFocus(next.console_id)
  }, [watchable, focusId, onFocus])
  useEffect(() => {
    if (!focus) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))) return
      if (document.querySelector("[role=dialog]")) return
      if (e.key === "ArrowRight") step(1)
      else if (e.key === "ArrowLeft") step(-1)
      else if (e.key === "Escape") onFocus(null)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [focus, step, onFocus])

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2">
        <span className={cn("h-2 w-2 rounded-full", paused ? "bg-zinc-500" : "animate-pulse bg-emerald-400")} aria-hidden />
        <p className="text-sm text-muted-foreground">
          {pausedByUser ? "Screen wall paused." : liveOpen ? "Paused while a remote session is open." : `Live from ${live} PC${live === 1 ? "" : "s"}.`}
          <span className="hidden sm:inline"> PCs in a game aren't pictured until you open them, so the game stays smooth.</span></p>
        <Button size="sm" variant="ghost" className="ml-auto h-8" onClick={() => setPaused(p => !p)}>
          {pausedByUser ? <><Play className="mr-1.5 h-3.5 w-3.5" />Resume</> : <><Pause className="mr-1.5 h-3.5 w-3.5" />Pause</>}
        </Button>
      </div>

      {focus && (
        <div ref={focusRef} className="scroll-mt-4 rounded-2xl border border-primary/40 bg-[var(--dash-module-surface-bg)] p-3">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => step(-1)} aria-label="Previous PC" title="Previous PC (←)"><ChevronLeft className="h-4 w-4" /></Button>
            <p className="font-semibold">{focus.console_name}</p><Tone tone={pcStatus(focus).tone}>{pcStatus(focus).label}</Tone>
            <span className="text-xs text-muted-foreground">{takenAt(focus, images[focus.console_id]) ? ago(takenAt(focus, images[focus.console_id])) : ""}</span>
            <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => step(1)} aria-label="Next PC" title="Next PC (→)"><ChevronRight className="h-4 w-4" /></Button>
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              <Button size="sm" variant="ghost" className="h-8" onClick={() => onDetails(focus)}><Info className="mr-1.5 h-3.5 w-3.5" />Details</Button>
              <Button size="sm" variant="ghost" className="h-8" onClick={() => onActions(focus)}><Sparkles className="mr-1.5 h-3.5 w-3.5" />Actions</Button>
              {focus.supports.includes("remote_control") && (
                <Button size="sm" variant="outline" className="h-8" onClick={() => onRemote(focus, "view")}><Eye className="mr-1.5 h-3.5 w-3.5" />Watch live</Button>
              )}
              {remoteSupport(focus).control && (
                <Button size="sm" className="h-8" onClick={() => onRemote(focus, "control")}><MonitorPlay className="mr-1.5 h-3.5 w-3.5" />Control</Button>
              )}
              <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => onFocus(null)} aria-label="Close" title="Close (Esc)"><X className="h-4 w-4" /></Button>
            </div>
          </div>
          {startOnPc?.(focus, "mb-2 px-1")}
          <Frame pc={focus} image={images[focus.console_id]} onBlack={markBlack} large />
        </div>
      )}

      {!pcs.length && <Empty icon={MonitorOff} title="No PCs match this filter" />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {pcs.map(pc => {
          const can = watchable.includes(pc)
          const isSel = selected.has(pc.console_id)
          return (
            <div key={pc.console_id}
              className={cn("group overflow-hidden rounded-2xl border border-white/[0.07] bg-[var(--dash-module-surface-bg)] transition hover:border-white/[0.14]",
                focusId === pc.console_id && "border-primary/70 ring-1 ring-primary/50", isSel && "border-primary/70")}>
              <button type="button" onClick={() => can && onFocus(pc.console_id)} disabled={!can} className="block w-full p-2 pb-0 text-left disabled:cursor-default"
                aria-label={`Open ${pc.console_name} screen`}>
                <div className="relative">
                  <Frame pc={pc} image={images[pc.console_id]} onBlack={markBlack} />
                  {can && <Maximize2 className="absolute right-2 top-2 h-3.5 w-3.5 text-white/80 opacity-0 transition group-hover:opacity-100" />}
                </div>
              </button>
              <div className="flex items-center gap-2 px-3 py-2">
                <input type="checkbox" className="h-4 w-4 shrink-0 accent-[hsl(var(--primary))]" checked={isSel} onChange={() => onToggle(pc.console_id)} aria-label={`Select ${pc.console_name}`} />
                <button type="button" onClick={() => onDetails(pc)} className="min-w-0 flex-1 truncate text-left text-sm font-medium hover:underline">{pc.console_name}</button>
                <span title={pcStatus(pc).label} className="max-w-[45%]"><Tone tone={pcStatus(pc).tone} className="max-w-full truncate">{pcStatus(pc).label}</Tone></span>
                {remoteSupport(pc).control && (
                  <Button size="sm" variant="ghost" className="h-7 w-7 shrink-0 p-0 text-muted-foreground" onClick={() => onRemote(pc, "control")} aria-label="Control" title="Remote control"><MonitorPlay className="h-3.5 w-3.5" /></Button>
                )}
                <Button size="sm" variant="ghost" className="h-7 w-7 shrink-0 p-0 text-muted-foreground" onClick={() => onActions(pc)} aria-label="Actions" title="Actions"><MoreHorizontal className="h-4 w-4" /></Button>
              </div>
              {startOnPc?.(pc, "border-t border-white/[0.06] px-3 py-2")}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function Frame({ pc, image, onBlack, large }: {
  pc: Pc; image?: Shot; onBlack: (consoleId: number, url: string, black: boolean) => void; large?: boolean
}) {
  const at = takenAt(pc, image)
  const t = at ? Date.parse(at.endsWith("Z") || at.includes("+") ? at : at + "Z") : NaN
  const stale = Number.isFinite(t) && Date.now() - t > STALE_MS
  if (!large && inGame(pc) && watchablePcs([pc]).length) return (
    <div className="flex aspect-video flex-col items-center justify-center gap-1 overflow-hidden rounded-lg bg-black px-3 text-center">
      <span className="max-w-full truncate text-xs font-medium text-foreground">{pc.now_playing?.game?.name || (pc.whole_pc ? "Gamer has the whole PC" : "In a game")}</span>
      <span className="text-[11px] text-muted-foreground">Open to see the screen</span>
    </div>
  )
  return (
    <div className={cn("relative flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-black", large && "mx-auto w-full max-w-[calc(62vh*16/9)]")}>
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
