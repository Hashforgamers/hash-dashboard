"use client"
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
  Eye, FolderOpen, FolderUp, Keyboard, Loader2, Lock, Maximize2, Minimize2, MonitorSmartphone, MousePointer2, Unlock, Upload, Volume2, VolumeX, X,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useAccess } from "@/app/context/AccessContext"
import { useSocket } from "@/app/context/SocketContext"
import { cn } from "@/lib/utils"
import {
  FILE_DESTS, QUALITY_PRESETS, folderOnPc, formatBytes, keyMessage, mouseButton, openFolderInput, remoteSupport, safeFileName, videoPoint,
  type Pc, type RemoteMode,
} from "@/lib/pc-manage"
import { RemoteDesktop, type MonitorInfo, type RemoteState, type StartOptions } from "@/lib/pc-remote-control"
import { sendAction } from "./shared"

export type RemoteRequest = { pc: Pc; mode: RemoteMode }

const NO_CONTROL = "Your role can't do this yet. The owner can turn on PC Remote Control & Files in Team Access."

/** Pick how to connect: live control, watch only or send files; optionally unlock the whole PC (no kiosk lock, QR or PIN). */
export function RemoteConnectDialog({ vendorId, request, canControl, mayUnlock, onClose, onStart }: {
  vendorId: number; request: RemoteRequest; canControl: boolean; mayUnlock: boolean; onClose: () => void; onStart: (opts: StartOptions) => void
}) {
  const { activeStaff } = useAccess()
  const { pc } = request
  const can = remoteSupport(pc)
  const canUnlock = can.unlock && mayUnlock
  const [mode, setMode] = useState<RemoteMode>(request.mode)
  const [unlock, setUnlock] = useState(false)
  const [keep, setKeep] = useState(false)
  const [force, setForce] = useState(false)
  const busy = pc.busy || !!(pc.now_playing?.game && pc.now_playing.state === "playing")
  const other = (pc.remote_sessions || []).find(s => s.mode !== "view" && s.requested_by_id !== String(activeStaff?.id ?? ""))
  const [takeover, setTakeover] = useState(false)
  const modes: { id: RemoteMode; label: string; hint: string; ok: boolean; why?: string }[] = [
    { id: "control", label: "Remote control", hint: "See the full screen live and use the PC with your mouse and keyboard.", ok: can.control && canControl,
      why: !canControl ? NO_CONTROL : !can.control ? "Needs the latest kiosk app on this PC" : undefined },
    { id: "view", label: "Watch screen", hint: "Live screen only. The gamer keeps full control.", ok: can.view },
    { id: "files", label: "Send files", hint: "Copy files from this computer to the PC, without taking control.", ok: can.files && canControl,
      why: !canControl ? NO_CONTROL : !can.files ? "Needs the latest kiosk app on this PC" : undefined },
  ]
  const chosen = modes.find(m => m.id === mode)!
  const needsForce = mode === "control" && busy
  return (
    <Dialog open onOpenChange={v => !v && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Connect to {pc.console_name}</DialogTitle>
          <DialogDescription>The PC shows a banner while you&apos;re connected. Everything is recorded in Activity.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {modes.map(m => (
            <button key={m.id} type="button" disabled={!m.ok} onClick={() => setMode(m.id)}
              className={cn("w-full rounded-lg border p-3 text-left transition", mode === m.id && "border-primary bg-primary/10", !m.ok && "cursor-not-allowed opacity-50")}>
              <p className="text-sm font-medium">{m.label}</p>
              <p className="text-xs text-muted-foreground">{m.ok ? m.hint : m.why}</p>
            </button>
          ))}
        </div>
        {mode === "control" && (
          <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3">
            <label className={cn("flex items-start gap-2 text-sm", !canUnlock && "opacity-50")}>
              <input type="checkbox" className="mt-1" disabled={!canUnlock} checked={unlock} onChange={e => { setUnlock(e.target.checked); if (!e.target.checked) setKeep(false) }} />
              <span><span className="font-medium"><Unlock className="mr-1 inline h-3.5 w-3.5" />Unlock whole PC (full access)</span>
                <span className="block text-xs text-muted-foreground">The kiosk steps aside: no lock screen, session QR or PIN. You get the full Windows desktop to install, configure or fix anything. {canUnlock ? "" : !mayUnlock ? "The owner can turn on Unlock Whole PC for your role in Team Access." : "Needs the latest kiosk app."}</span></span>
            </label>
            {unlock && (
              <label className="ml-6 flex items-center gap-2 text-xs">
                <input type="checkbox" checked={keep} onChange={e => setKeep(e.target.checked)} />
                Keep it unlocked after I disconnect (lock it later with &quot;Lock PC&quot;)
              </label>
            )}
            {!unlock && <p className="text-xs text-muted-foreground">Without full access the kiosk stays as it is (lock screen, session and games) and you control what&apos;s on screen.</p>}
          </div>
        )}
        {needsForce && (
          <label className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/5 p-3 text-sm">
            <input type="checkbox" className="mt-1" checked={force} onChange={e => setForce(e.target.checked)} />
            <span>A gamer is playing{pc.now_playing?.game ? ` ${pc.now_playing.game.name}` : ""} on this PC. Take control anyway?</span>
          </label>
        )}
        {other && mode !== "view" && (
          <label className="flex items-start gap-2 rounded-lg border p-3 text-sm">
            <input type="checkbox" className="mt-1" checked={takeover} onChange={e => setTakeover(e.target.checked)} />
            <span>{other.requested_by || "Someone"} is connected to this PC. Take over their session?</span>
          </label>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!chosen.ok || (needsForce && !force) || (!!other && mode !== "view" && !takeover)}
            onClick={() => onStart({ vendorId, consoleId: pc.console_id, mode, force: needsForce && force, takeover, unlockPc: unlock, keepUnlocked: keep })}>
            Connect
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

type Sending = { id: string; name: string; sent: number; size: number; status: string; message?: string; path?: string }

/** Remote desktop over the page area, or full screen: live screen, mouse and keyboard (Keyboard Lock in full screen sends Win, Alt+Tab
 * and Esc to the PC), shortcuts, clipboard, quality, monitors and file transfer. */
export function RemoteDesktopView({ pc, opts, onClose }: { pc: Pc; opts: StartOptions; onClose: () => void }) {
  const { socket } = useSocket()
  const videoRef = useRef<HTMLVideoElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const client = useRef<RemoteDesktop | null>(null)
  const [state, setState] = useState<RemoteState>("starting")
  const [message, setMessage] = useState("Starting…")
  const [nativeFull, setNativeFull] = useState(false)
  const [overlay, setOverlay] = useState(false) // full window, for browsers without the Fullscreen API
  const full = nativeFull || overlay
  const [area, setArea] = useState<{ left: number; top: number; width: number; height: number } | null>(null)
  const [muted, setMuted] = useState(true)
  const [monitors, setMonitors] = useState<MonitorInfo[]>([])
  const [blocked, setBlocked] = useState(false) // an admin prompt on the PC ignores our mouse and keys (newer kiosks say so)
  const [quality, setQuality] = useState<keyof typeof QUALITY_PRESETS>("lan")
  const [showFiles, setShowFiles] = useState(opts.mode === "files")
  const [transfers, setTransfers] = useState<Record<string, Sending>>({})
  const [dest, setDest] = useState("transfers")
  const [subfolder, setSubfolder] = useState("")
  const [keysOn, setKeysOn] = useState(false)
  const [lock, setLock] = useState<"idle" | "confirm" | "sending" | "failed">("idle")
  const pressed = useRef<Set<string>>(new Set())
  const moveFrame = useRef<number | null>(null)
  const lastMove = useRef<{ x: number; y: number } | null>(null)
  const control = opts.mode === "control"

  useEffect(() => {
    const rd = new RemoteDesktop(socket, opts, {
      onState: (s, m) => { setState(s); if (m) setMessage(m); else if (s === "connected") setMessage("Connected") },
      onStream: stream => { if (videoRef.current) videoRef.current.srcObject = stream },
      onInfo: info => {
        if (Array.isArray(info.monitors)) setMonitors(info.monitors as MonitorInfo[])
        if ("blocked" in info) setBlocked(info.blocked === "uac")
      },
      onTransfer: t => setTransfers(m => ({ ...m, [t.id]: t })),
    })
    client.current = rd
    rd.start().catch(e => { setState("failed"); setMessage(e instanceof Error ? e.message : "Could not connect") })
    return () => { void rd.end() }
  }, [])

  const releaseKeys = useCallback(() => {
    pressed.current.forEach(code => client.current?.send({ t: "ku", code, key: "" }))
    pressed.current.clear()
  }, [])

  // Keyboard goes to the PC while the screen has focus (keysOn).
  useEffect(() => {
    if (!control || !keysOn) return
    const down = (e: KeyboardEvent) => {
      const msg = keyMessage("keydown", e); if (!msg) return
      e.preventDefault(); e.stopPropagation()
      pressed.current.add(e.code); client.current?.send(msg)
    }
    const up = (e: KeyboardEvent) => {
      const msg = keyMessage("keyup", e); if (!msg) return
      e.preventDefault(); e.stopPropagation()
      pressed.current.delete(e.code); client.current?.send(msg)
    }
    window.addEventListener("keydown", down, true)
    window.addEventListener("keyup", up, true)
    window.addEventListener("blur", releaseKeys)
    return () => { window.removeEventListener("keydown", down, true); window.removeEventListener("keyup", up, true); window.removeEventListener("blur", releaseKeys); releaseKeys() }
  }, [control, keysOn, releaseKeys])

  useEffect(() => {
    const onFs = () => {
      const on = !!document.fullscreenElement
      setNativeFull(on)
      const kb = (navigator as any).keyboard
      if (on && control && kb?.lock) kb.lock().catch(() => undefined)
      if (!on && kb?.unlock) kb.unlock()
    }
    document.addEventListener("fullscreenchange", onFs)
    return () => document.removeEventListener("fullscreenchange", onFs)
  }, [control])

  // Cover the page area only, so the dashboard's sidebar and top bar stay visible and usable.
  useLayoutEffect(() => {
    const page = document.querySelector<HTMLElement>("[data-dashboard-scroll-root]")
    if (!page) return
    const measure = () => { const { left, top, width, height } = page.getBoundingClientRect(); setArea({ left, top, width, height }) }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(page)
    window.addEventListener("resize", measure)
    return () => { watch.disconnect(); window.removeEventListener("resize", measure) }
  }, [])

  // Clicking elsewhere in the dashboard, or typing in a box, takes the keyboard back from the PC.
  useEffect(() => {
    if (!keysOn) return
    const onPointer = (e: PointerEvent) => { if (!boxRef.current?.contains(e.target as Node)) setKeysOn(false) }
    const onFocus = (e: FocusEvent) => { if ((e.target as HTMLElement | null)?.matches?.("input, textarea")) setKeysOn(false) }
    window.addEventListener("pointerdown", onPointer, true)
    window.addEventListener("focusin", onFocus)
    return () => { window.removeEventListener("pointerdown", onPointer, true); window.removeEventListener("focusin", onFocus) }
  }, [keysOn])

  useEffect(() => {
    if (!overlay || keysOn) return
    const onEsc = (e: KeyboardEvent) => { if (e.key === "Escape") setOverlay(false) }
    window.addEventListener("keydown", onEsc)
    return () => window.removeEventListener("keydown", onEsc)
  }, [overlay, keysOn])

  async function toggleFull() {
    if (overlay) { setOverlay(false); return }
    if (document.fullscreenElement) { await document.exitFullscreen().catch(() => undefined); return }
    try { await boxRef.current!.requestFullscreen() } catch { setOverlay(true) }
  }

  function point(e: { clientX: number; clientY: number }) {
    const v = videoRef.current
    if (!v) return null
    return videoPoint(e.clientX, e.clientY, v.getBoundingClientRect(), v.videoWidth, v.videoHeight)
  }
  function onMove(e: React.PointerEvent) {
    if (!control) return
    const p = point(e); if (!p) return
    lastMove.current = p
    if (moveFrame.current == null) moveFrame.current = requestAnimationFrame(() => {
      moveFrame.current = null
      if (lastMove.current) client.current?.send({ t: "mm", ...lastMove.current })
    })
  }
  function onButton(e: React.PointerEvent, type: "md" | "mu") {
    if (!control) return
    e.preventDefault()
    setKeysOn(true)
    const p = point(e); if (!p) return
    client.current?.send({ t: type, b: mouseButton(e.button), ...p })
  }
  function onWheel(e: React.WheelEvent) {
    if (!control) return
    const scale = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 800 : 1
    client.current?.send({ t: "wh", dx: Math.round(e.deltaX * scale), dy: Math.round(e.deltaY * scale) })
  }
  async function pasteClipboard() {
    try { const s = await navigator.clipboard.readText(); if (s) { client.current?.send({ t: "clip", s: s.slice(0, 100_000) }); toast.success("Clipboard sent to the PC. Press Ctrl+V there.") } }
    catch { toast.error("Allow clipboard access in your browser to paste to the PC") }
  }
  function setPreset(key: keyof typeof QUALITY_PRESETS) {
    setQuality(key)
    const { fps, max_width, bitrate_kbps } = QUALITY_PRESETS[key]
    client.current?.send({ t: "quality", fps, max_width, bitrate_kbps })
  }
  async function sendFiles(list: FileList | File[]) {
    const rd = client.current
    if (!rd?.canSendFiles) { toast.error("Wait until you're connected to the PC"); return }
    for (const file of Array.from(list)) {
      const name = safeFileName(file.name)
      if (!name) { toast.error(`${file.name}: this file name isn't allowed on Windows`); continue }
      try { await rd.sendFile(file, dest, subfolder.trim() || undefined, name); toast.success(`${name} saved on ${pc.console_name}`) }
      catch (e) { toast.error(`${name}: ${e instanceof Error ? e.message : "not sent"}`) }
    }
  }

  function disconnect() { void client.current?.end(); onClose() }
  // The PC takes this command from the server, so it also works when the live connection is stuck.
  async function lockAndLeave() {
    setLock("sending")
    if (await sendAction(opts.vendorId, "lock_pc", [pc.console_id])) disconnect()
    else setLock("failed")
  }
  function openFolder(folder: string) {
    const { run, type } = openFolderInput(folder)
    run.forEach(m => client.current?.send(m))
    setTimeout(() => client.current?.send(type), 800) // the Run box needs a moment to open
  }

  const connected = state === "connected"
  const over = state === "ended" || state === "failed"
  // On document.body: inside the page layer the dashboard's top bar would cover this toolbar. z-10 stays below the
  // sidebar and menus; only the full-window fallback goes above them.
  return createPortal(
    <div ref={boxRef} style={full ? undefined : area ?? undefined}
      className={cn("fixed flex flex-col overflow-hidden bg-black text-white", overlay ? "z-[30000]" : "z-10", (full || !area) && "inset-0")}>
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-zinc-950 px-3 py-2 text-sm">
        <Button size="sm" variant="destructive" className="h-7" onClick={disconnect} title="End remote control and go back to the dashboard">
          <X className="mr-1 h-3.5 w-3.5" />{over ? "Close" : "Disconnect"}</Button>
        <MonitorSmartphone className="ml-1 h-4 w-4" />
        <span className="font-semibold">{pc.console_name}</span>
        <span className={cn("rounded-full px-2 py-0.5 text-xs", connected ? "bg-emerald-500/20 text-emerald-300" : over ? "bg-red-500/20 text-red-300" : "bg-blue-500/20 text-blue-300")}>
          {!connected && !over && <Loader2 className="mr-1 inline h-3 w-3 animate-spin" />}{message}
        </span>
        <span className="text-xs text-white/50">{opts.mode === "control" ? (opts.unlockPc ? "Full access" : "Remote control") : opts.mode === "view" ? "Watching" : "Send files"}</span>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {control && (
            <>
              <Button size="sm" variant={keysOn ? "default" : "secondary"} className="h-7" onClick={() => setKeysOn(v => !v)} title="Send your keyboard to the PC">
                <Keyboard className="mr-1 h-3.5 w-3.5" />{keysOn ? "Keyboard on" : "Keyboard off"}</Button>
              <select className="h-7 rounded-md bg-zinc-800 px-2 text-xs" value="" onChange={e => { const v = e.target.value as any; if (v) client.current?.send({ t: "combo", name: v }) }}>
                <option value="">Keys…</option>
                <option value="ctrl_alt_del">Ctrl+Alt+Del</option>
                <option value="task_manager">Task Manager</option>
                <option value="alt_tab">Alt+Tab</option>
                <option value="win">Windows key</option>
                <option value="show_desktop">Show desktop</option>
                {opts.unlockPc && <option value="lock_kiosk">Lock back into kiosk</option>}
              </select>
              <Button size="sm" variant="secondary" className="h-7" onClick={pasteClipboard}>Paste to PC</Button>
            </>
          )}
          {opts.mode !== "files" && (
            <>
              <select className="h-7 rounded-md bg-zinc-800 px-2 text-xs" value={quality} onChange={e => setPreset(e.target.value as any)}>
                {Object.entries(QUALITY_PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
              {monitors.length > 1 && (
                <select className="h-7 rounded-md bg-zinc-800 px-2 text-xs" onChange={e => client.current?.send({ t: "monitor", index: Number(e.target.value) })}>
                  {monitors.map(m => <option key={m.index} value={m.index}>Screen {m.index + 1} ({m.width}×{m.height}){m.primary ? " · main" : ""}</option>)}
                </select>
              )}
              <Button size="sm" variant="secondary" className="h-7 w-7 p-0" onClick={() => setMuted(m => !m)} title={muted ? "Play PC sound" : "Mute"}>
                {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}</Button>
              <Button size="sm" variant="secondary" className="h-7" onClick={() => void toggleFull()}>
                {full ? <Minimize2 className="mr-1 h-3.5 w-3.5" /> : <Maximize2 className="mr-1 h-3.5 w-3.5" />}{full ? "Exit full screen" : "Full screen"}</Button>
            </>
          )}
          {opts.mode !== "view" && <Button size="sm" variant={showFiles ? "default" : "secondary"} className="h-7" onClick={() => setShowFiles(v => !v)}><FolderUp className="mr-1 h-3.5 w-3.5" />Send file</Button>}
          {control && pc.supports.includes("lock_pc") && (lock === "idle" ? (
            <Button size="sm" variant="secondary" className="h-7" onClick={() => setLock("confirm")} title="Put the kiosk lock screen back and disconnect">
              <Lock className="mr-1 h-3.5 w-3.5" />Lock kiosk</Button>
          ) : (
            <span className="flex items-center gap-1.5 rounded-md bg-amber-500/15 px-2 py-0.5 text-xs text-amber-200">
              {lock === "failed" ? "Couldn't lock it. Try again?" : "Lock this PC and disconnect?"}
              <Button size="sm" className="h-6" disabled={lock === "sending"} onClick={() => void lockAndLeave()}>
                {lock === "sending" && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}Lock now</Button>
              <Button size="sm" variant="secondary" className="h-6" disabled={lock === "sending"} onClick={() => setLock("idle")}>Cancel</Button>
            </span>
          ))}
        </div>
      </div>
      {connected && control && blocked && (
        <p className="border-b border-amber-500/40 bg-amber-500/15 px-3 py-2 text-sm text-amber-200">
          An admin prompt is open on the PC. Someone at the PC has to answer it until the Hash helper is running.</p>
      )}
      <div className="relative flex min-h-0 flex-1">
        {opts.mode !== "files" ? (
          <div className={cn("relative flex min-w-0 flex-1 items-center justify-center", control && "cursor-crosshair")}
            onPointerMove={onMove} onPointerDown={e => onButton(e, "md")} onPointerUp={e => onButton(e, "mu")}
            onWheel={onWheel} onContextMenu={e => control && e.preventDefault()}
            onDragOver={e => { if (opts.mode === "control") e.preventDefault() }}
            onDrop={e => { if (opts.mode !== "control") return; e.preventDefault(); setShowFiles(true); void sendFiles(e.dataTransfer.files) }}>
            <video ref={videoRef} autoPlay playsInline muted={muted} className="h-full w-full object-contain" />
            {!connected && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/70">
                {!over && <Loader2 className="h-6 w-6 animate-spin" />}<p>{message}</p>
                {over && <Button size="sm" variant="secondary" onClick={onClose}>Close</Button>}
              </div>
            )}
            {connected && control && !keysOn && (
              <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/70 px-3 py-1 text-xs">
                <MousePointer2 className="mr-1 inline h-3 w-3" />Click the screen to use the keyboard on the PC. Full screen also sends Win, Alt+Tab and Esc.</div>
            )}
            {opts.mode === "view" && connected && <div className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/70 px-2 py-0.5 text-xs"><Eye className="mr-1 inline h-3 w-3" />View only</div>}
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center text-white/70">{connected ? "Connected. Drop files on the right to send them." : message}</div>
        )}
        {showFiles && opts.mode !== "view" && (
          <aside onPointerDown={() => setKeysOn(false)} className="w-80 shrink-0 space-y-3 overflow-y-auto border-l border-white/10 bg-zinc-950 p-3 text-sm">
            <p className="font-semibold">Send files to {pc.console_name}</p>
            <label className="block text-xs text-white/60">Save to
              <select className="mt-1 h-8 w-full rounded-md bg-zinc-800 px-2 text-sm text-white" value={dest} onChange={e => setDest(e.target.value)}>
                {FILE_DESTS.map(d => <option key={d.key} value={d.key}>{d.label}</option>)}
              </select>
              <span className="mt-0.5 block">{FILE_DESTS.find(d => d.key === dest)?.hint}</span>
            </label>
            <label className="block text-xs text-white/60">Subfolder (optional)
              <Input className="mt-1 h-8 bg-zinc-800 text-white" placeholder="e.g. Setups\Valorant" value={subfolder} onChange={e => setSubfolder(e.target.value)} />
            </label>
            <label className={cn("flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-dashed border-white/20 p-4 text-center text-xs text-white/60", !connected && "opacity-50")}
              onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void sendFiles(e.dataTransfer.files) }}>
              <Upload className="h-5 w-5" />Drop files here or click to choose
              <input type="file" multiple className="hidden" disabled={!connected} onChange={e => { if (e.target.files) void sendFiles(e.target.files); e.target.value = "" }} />
            </label>
            <p className="text-[11px] text-white/40">Files go straight from this computer to the PC over the cafe network. Large games are faster with &quot;Copy from another PC&quot; in Games.</p>
            <div className="space-y-2">
              {Object.values(transfers).reverse().map(t => (
                <div key={t.id} className="rounded-md border border-white/10 p-2">
                  <div className="flex justify-between gap-2 text-xs"><span className="truncate">{t.name}</span>
                    <span className={cn(t.status === "saved" && "text-emerald-300", t.status === "failed" && "text-red-300")}>
                      {t.status === "sending" ? `${Math.floor((100 * t.sent) / Math.max(1, t.size))}%` : t.status === "saved" ? "Saved" : t.status}</span></div>
                  <div className="mt-1 h-1 overflow-hidden rounded bg-white/10"><div className="h-full bg-blue-400" style={{ width: `${(100 * t.sent) / Math.max(1, t.size)}%` }} /></div>
                  <p className="mt-1 truncate text-[11px] text-white/50">{t.path || t.message || formatBytes(t.size)}</p>
                  {opts.unlockPc && connected && t.status === "saved" && folderOnPc(t.path) && (
                    <Button size="sm" variant="secondary" className="mt-1.5 h-6 text-xs" onClick={() => openFolder(folderOnPc(t.path)!)}>
                      <FolderOpen className="mr-1 h-3 w-3" />Open folder on PC</Button>
                  )}
                </div>
              ))}
            </div>
          </aside>
        )}
      </div>
    </div>,
    document.body,
  )
}
