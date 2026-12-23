/** Admin PC -> gaming PC remote desktop over WebRTC.
 *
 * The server (hfg-dashboard-service app/services/pc_control.py) only relays the handshake and keeps the audit
 * trail. Video (and game audio, if the PC sends it) comes from the PC; mouse, keyboard, clipboard and files go
 * to the PC on data channels. On the cafe LAN the connection is direct between the two PCs.
 *
 * Handshake: POST /pc-remote-sessions -> the PC gets kiosk.remote_control.requested, shows its banner and
 * answers "ready" -> we send the offer -> the PC answers -> ICE candidates both ways (socket events
 * pc.remote_control.signal to us, HTTP to the server from us). A keepalive every 30 s keeps the session open;
 * if this tab disappears the server ends it after 2 min and the PC stops sharing.
 *
 * The PC repeats "ready" and its answer when the server is slow to reply, so both can arrive more than once.
 * One connection takes one answer; the browser throws on a second ("Called in wrong state: stable").
 */
import { cafeCall } from "./cafe-api"
import { FILE_CHUNK, type FileTransfer, type InputMessage, type RemoteMode, type StartedSession } from "./pc-manage"

type SocketLike = { on(event: string, fn: (data: any) => void): unknown; off(event: string, fn: (data: any) => void): unknown }

export type RemoteState = "starting" | "waiting" | "connecting" | "connected" | "ended" | "failed"
export type MonitorInfo = { index: number; width: number; height: number; primary?: boolean; name?: string }

export type StartOptions = {
  vendorId: number; consoleId: number; mode: RemoteMode; force?: boolean; takeover?: boolean
  unlockPc?: boolean; keepUnlocked?: boolean
}

export type RemoteEvents = {
  onState?: (state: RemoteState, message?: string) => void
  onStream?: (stream: MediaStream) => void
  onInfo?: (info: { monitors?: MonitorInfo[]; clipboard?: string; [k: string]: unknown }) => void
  onTransfer?: (t: { id: string; name: string; sent: number; size: number; status: FileTransfer["status"] | "sending"; message?: string; path?: string }) => void
}

const KEEPALIVE_MS = 30_000
const READY_FALLBACK_MS = 4_000
const HIGH_WATER = 8 * 1024 * 1024
const HASH_LIMIT = 1024 * 1024 * 1024 // hash files up to 1 GB in the browser; bigger ones rely on size checks

export class RemoteDesktop {
  session: StartedSession | null = null
  state: RemoteState = "starting"
  private pc: RTCPeerConnection | null = null
  private input: RTCDataChannel | null = null
  private files: RTCDataChannel | null = null
  private offered = false
  private answered = false // this connection already took the PC's answer
  private lastAnswer: string | null = null
  private pendingCandidates: RTCIceCandidateInit[] = []
  private keepalive: ReturnType<typeof setInterval> | null = null
  private readyTimer: ReturnType<typeof setTimeout> | null = null
  private fileWaiters = new Map<string, (msg: any) => void>()

  constructor(private socket: SocketLike | null, private opts: StartOptions, private events: RemoteEvents = {}) {}

  private set(state: RemoteState, message?: string) {
    this.state = state
    this.events.onState?.(state, message)
  }

  private path(p = "") { return `/${this.opts.vendorId}/pc-remote-sessions${p}` }

  async start() {
    this.set("starting")
    this.socket?.on("pc.remote_control.signal", this.onSignal)
    this.socket?.on("pc.remote_control.updated", this.onUpdated)
    try {
      this.session = await cafeCall<StartedSession>(this.path(), {
        console_id: this.opts.consoleId, mode: this.opts.mode, force: !!this.opts.force, takeover: !!this.opts.takeover,
        unlock_pc: !!this.opts.unlockPc, keep_unlocked: !!this.opts.keepUnlocked,
      })
    } catch (e) {
      this.cleanup()
      throw e
    }
    this.set("waiting", "Waiting for the PC to accept")
    this.build()
    this.keepalive = setInterval(() => { this.signal({ type: "keepalive" }).catch(() => undefined) }, KEEPALIVE_MS)
    // A PC that pulled the request (socket was down) may never say "ready": offer anyway after a moment.
    this.readyTimer = setTimeout(() => { void this.offer() }, READY_FALLBACK_MS)
    return this.session
  }

  private build() {
    const pc = new RTCPeerConnection({ iceServers: this.session?.ice_servers || [] })
    this.pc = pc
    if (this.opts.mode !== "files") {
      pc.addTransceiver("video", { direction: "recvonly" })
      pc.addTransceiver("audio", { direction: "recvonly" })
    }
    if (this.opts.mode === "control") this.input = pc.createDataChannel("input", { ordered: true })
    if (this.opts.mode !== "view") {
      this.files = pc.createDataChannel("files", { ordered: true })
      this.files.binaryType = "arraybuffer"
      this.files.bufferedAmountLowThreshold = HIGH_WATER / 2
      this.files.onmessage = ev => this.onFileMessage(ev.data)
    }
    if (this.input) this.input.onmessage = ev => { try { this.events.onInfo?.(JSON.parse(String(ev.data))) } catch { /* ignore */ } }
    pc.ontrack = ev => { if (ev.streams[0]) this.events.onStream?.(ev.streams[0]) }
    pc.onicecandidate = ev => {
      if (ev.candidate) this.signal({ type: "candidate", candidate: ev.candidate.toJSON() }).catch(() => undefined)
    }
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState
      if (s === "connected") this.set("connected")
      else if (s === "failed") this.fail("Could not connect to the PC. Both PCs must be on the cafe network (or a TURN server is needed).")
      else if (s === "disconnected" && this.state === "connected") this.set("connecting", "Reconnecting…")
    }
  }

  private async offer() {
    if (!this.pc || this.offered || this.state === "ended" || this.state === "failed") return
    this.offered = true
    if (this.readyTimer) { clearTimeout(this.readyTimer); this.readyTimer = null }
    this.set("connecting", "Connecting to the PC")
    const offer = await this.pc.createOffer()
    await this.pc.setLocalDescription(offer)
    await this.signal({ type: "offer", sdp: offer.sdp })
  }

  /** "ready" after we already offered. */
  private async offerAgain() {
    if (this.answered) {
      // The PC restarted its side in the middle of a connection: start afresh.
      this.pc?.close()
      this.offered = false; this.answered = false; this.pendingCandidates = []
      this.build()
      return this.offer()
    }
    // It may have missed the early offer: send the same one, now with the routes found so far. A new connection
    // here would get the answer to the old offer first. No localDescription yet: that offer is still on its way.
    const sdp = this.pc?.localDescription?.sdp
    if (sdp) await this.signal({ type: "offer", sdp })
  }

  private async addCandidate(candidate: RTCIceCandidateInit) {
    // One bad or outdated route must not end the session; the others can still connect.
    try { await this.pc?.addIceCandidate(candidate) } catch (e) { console.warn("Remote PC route not used:", e) }
  }

  private signal(body: Record<string, unknown>) {
    if (!this.session) return Promise.resolve(null)
    return cafeCall(this.path(`/${this.session.session_id}/signal`), body)
  }

  private onSignal = async (data: any) => {
    if (!this.session || data?.session_id !== this.session.session_id) return
    try {
      if (data.type === "ready") {
        await (this.offered ? this.offerAgain() : this.offer())
      } else if (data.type === "answer" && this.pc) {
        if (this.answered || data.sdp === this.lastAnswer) return
        this.answered = true // before the await: the repeat can arrive meanwhile
        this.lastAnswer = data.sdp
        await this.pc.setRemoteDescription({ type: "answer", sdp: data.sdp })
        for (const c of this.pendingCandidates.splice(0)) await this.addCandidate(c)
      } else if (data.type === "candidate" && this.pc) {
        if (!data.candidate) return
        if (this.pc.remoteDescription) await this.addCandidate(data.candidate)
        else this.pendingCandidates.push(data.candidate)
      } else if (data.type === "info") {
        this.events.onInfo?.(data.info || {})
      } else if (["refused", "bye", "error"].includes(data.type)) {
        this.finish(data.message || "The PC closed the session")
      }
    } catch (e) {
      this.fail(e instanceof Error ? e.message : "Connection problem")
    }
  }

  private onUpdated = (data: any) => {
    const s = data?.session
    if (!this.session || s?.session_id !== this.session.session_id) return
    if (["ended", "refused", "expired"].includes(s.status)) this.finish(s.end_reason || "Session ended")
  }

  /** Mouse, keyboard, clipboard, shortcuts and quality changes to the PC. */
  send(msg: InputMessage) {
    if (this.input?.readyState === "open") this.input.send(JSON.stringify(msg))
  }

  get canSendInput() { return this.input?.readyState === "open" }
  get canSendFiles() { return this.files?.readyState === "open" }

  /** Sends one file: registered on the server first (audit), then streamed on the files channel. */
  async sendFile(file: File, dest: string, subfolder?: string, name = file.name): Promise<void> {
    if (!this.session || !this.files || this.files.readyState !== "open") throw new Error("Connect to the PC first")
    let sha256: string | null = null
    if (file.size <= HASH_LIMIT && globalThis.crypto?.subtle) {
      const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer())
      sha256 = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("")
    }
    const t = await cafeCall<FileTransfer>(`/${this.opts.vendorId}/pc-file-transfers`, {
      session_id: this.session.session_id, name, size_bytes: file.size, sha256, dest, subfolder: subfolder || null,
    })
    const id = t.transfer_id
    const report = (sent: number, status: any, message?: string, path?: string) =>
      this.events.onTransfer?.({ id, name, sent, size: file.size, status, message, path })
    report(0, "sending")
    this.files.send(JSON.stringify({ t: "file_begin", id }))
    const ready = await this.waitFile(id, 30_000)
    if (ready.t !== "file_ready") { report(0, "failed", ready.message || "The PC refused the file"); throw new Error(ready.message || "The PC refused the file") }
    let offset = Math.max(0, Math.min(Number(ready.offset) || 0, file.size))
    while (offset < file.size) {
      if (this.files.readyState !== "open") { report(offset, "failed", "Connection lost"); throw new Error("Connection lost") }
      if (this.files.bufferedAmount > HIGH_WATER) {
        await new Promise<void>(resolve => { const ch = this.files!; ch.onbufferedamountlow = () => { ch.onbufferedamountlow = null; resolve() } })
      }
      const chunk = await file.slice(offset, offset + FILE_CHUNK).arrayBuffer()
      this.files.send(chunk)
      offset += chunk.byteLength
      report(offset, "sending")
    }
    this.files.send(JSON.stringify({ t: "file_end", id }))
    const done = await this.waitFile(id, 10 * 60_000)
    if (done.t === "file_done") report(file.size, "saved", undefined, done.path)
    else { report(offset, "failed", done.message || "The PC could not save the file"); throw new Error(done.message || "The PC could not save the file") }
  }

  private waitFile(id: string, ms: number): Promise<any> {
    return new Promise(resolve => {
      const timer = setTimeout(() => { this.fileWaiters.delete(id); resolve({ t: "file_error", message: "The PC did not answer" }) }, ms)
      this.fileWaiters.set(id, msg => { clearTimeout(timer); this.fileWaiters.delete(id); resolve(msg) })
    })
  }

  private onFileMessage(data: unknown) {
    if (typeof data !== "string") return
    try {
      const msg = JSON.parse(data)
      if (msg?.id && msg.t !== "file_progress") this.fileWaiters.get(msg.id)?.(msg)
    } catch { /* ignore */ }
  }

  /** Close from the admin side. */
  async end() {
    if (this.session && this.state !== "ended") {
      try { await cafeCall(this.path(`/${this.session.session_id}/end`), {}) } catch { /* ended anyway */ }
    }
    this.finish("Closed")
  }

  private fail(message: string) {
    this.set("failed", message)
    if (this.session) cafeCall(this.path(`/${this.session.session_id}/end`), { reason: message.slice(0, 120) }).catch(() => undefined)
    this.cleanup()
  }

  private finish(message: string) {
    if (this.state === "ended") return
    this.set("ended", message)
    this.cleanup()
  }

  private cleanup() {
    this.socket?.off("pc.remote_control.signal", this.onSignal)
    this.socket?.off("pc.remote_control.updated", this.onUpdated)
    if (this.keepalive) clearInterval(this.keepalive)
    if (this.readyTimer) clearTimeout(this.readyTimer)
    this.keepalive = null; this.readyTimer = null
    this.fileWaiters.forEach(fn => fn({ t: "file_error", message: "Session ended" }))
    try { this.input?.close(); this.files?.close(); this.pc?.close() } catch { /* already closed */ }
    this.pc = null; this.input = null; this.files = null
  }
}
