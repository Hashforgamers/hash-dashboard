/** PC Kiosk hub: remote actions on cafe PCs, games across PCs, screen wall, activity log.
 * Server: hfg-dashboard-service app/services/pc_remote.py (+ kiosk_pc_settings.py for settings). */

export type Role = "owner" | "manager" | "staff"
export type CommandStatus = "queued" | "sent" | "accepted" | "running" | "succeeded" | "failed" | "rejected" | "expired" | "cancelled"
export type DuringSession = "allow" | "idle" | "refuse"

export type ActionInfo = { key: string; label: string; group: string; min_role: Role; during_session: DuringSession; allowed: boolean }
export type ActionCatalog = {
  groups: { key: string; label: string }[]; actions: ActionInfo[]; stores: string[]; launchers: string[]
  cleanup_targets: string[]; default_cleanup: string[]; role: Role
  can_control?: boolean // Team Access > PC Remote Control & Files; missing on older servers
}

export type Command = {
  command_id: string; batch_id: string; console_id: number; console_name: string | null; action: string; label: string
  params: Record<string, unknown>; status: CommandStatus; progress: number | null; message: string | null
  result: Record<string, unknown> | null; requested_by: string | null; requested_role: string | null; forced: boolean
  created_at: string | null; sent_at: string | null; started_at: string | null; finished_at: string | null; expires_at: string | null
}

export type PcSummary = {
  games_count: number; updates_available: number; games_updating: number
  disks: { drive: string; free_bytes: number | null; total_bytes: number | null }[]
  hardware: { cpu?: string; gpu?: string; gpu_driver?: string; ram_gb?: number; model?: string; uptime_hours?: number; cpu_temp_c?: number; gpu_temp_c?: number }
  network: { lan_ip?: string; mac?: string; hostname?: string; link_speed_mbps?: number }
  windows: { version?: string; build?: string; pending_reboot?: boolean; updates_pending?: number; defender_enabled?: boolean }
  volume_percent: number | null; running: string[]
}

export type NowPlaying = {
  state: "idle" | "launching" | "playing" | "session" | "screensaver" | "locked"
  game: { name: string; store?: string; id?: string; exe?: string; image_url?: string } | null
  since: string | null; foreground: { exe?: string; title?: string } | null
  /** kiosk = reported live by the PC; inventory = guessed from running programs (older kiosk). */
  source: "kiosk" | "inventory"; updated_at: string | null
}

export type RemoteMode = "control" | "view" | "files"
export type RemoteSession = {
  session_id: string; console_id: number; console_name: string | null; mode: RemoteMode; label: string
  status: "requested" | "active" | "ended" | "refused" | "expired"; requested_by: string | null; requested_by_id: string | null
  requested_role: string | null; forced: boolean; unlock_pc: boolean; keep_unlocked: boolean
  created_at: string | null; accepted_at: string | null; ended_at: string | null; ended_by: string | null; end_reason: string | null
}
export type StartedSession = RemoteSession & { ice_servers: RTCIceServer[]; answer_seconds: number; idle_seconds: number }

export type FileTransfer = {
  transfer_id: string; session_id: string; console_id: number; console_name: string | null; name: string; size_bytes: number
  sha256: string | null; dest: string; subfolder: string | null; status: "pending" | "receiving" | "saved" | "failed" | "cancelled"
  bytes_done: number; saved_path: string | null; message: string | null; requested_by: string | null
  created_at: string | null; finished_at: string | null
}

export const FILE_DESTS: { key: string; label: string; hint: string }[] = [
  { key: "transfers", label: "Hash transfers folder", hint: "C:\\HashTransfers" },
  { key: "desktop", label: "Desktop", hint: "Desktop of the PC's Windows user" },
  { key: "downloads", label: "Downloads", hint: "Downloads of the PC's Windows user" },
  { key: "documents", label: "Documents", hint: "Documents of the PC's Windows user" },
  { key: "games", label: "Games folder", hint: "The PC's Hash games folder" },
]

export type Pc = {
  console_id: number; console_name: string; linked: boolean; online: boolean; last_seen_at: string | null; busy: boolean
  kiosk_state: string | null; app_version: string | null; problems: { code?: string; message?: string; severity?: string }[]
  inventory_at: string | null; summary: PcSummary | null; supports: string[]; kiosk_update_needed: boolean
  screen_at: string | null; open_commands: Command[]
  /** Missing on servers before the admin-PC-control update. */
  now_playing?: NowPlaying | null; remote_sessions?: RemoteSession[]
  /** The gamer has the Windows desktop, where the kiosk can't see which game is open. Missing on older servers. */
  whole_pc?: boolean
  /** Game installs, updates, LAN copies and verifies on this PC. Missing on older servers. */
  downloads?: Download[]; last_download?: Download | null
  /** Heard by another PC of the cafe over the LAN (kiosk LAN heartbeat). Missing on older servers. */
  lan_online?: boolean; lan_seen_at?: string | null; lan_seen_by?: number | null
  /** The Windows helper service that runs installers, power and maintenance. Missing on older servers. */
  helper_state?: "ok" | "down" | "unknown"
}

/** Actions the PC can't do while its Windows helper service is down. */
export const HELPER_ACTIONS = new Set(["update_kiosk_app", "restart_pc", "shutdown_pc", "sync_time", "rename_pc", "cleanup_disk",
  "disk_check", "network_reset", "kill_process", "windows_update"])
export const HELPER_FIX = "At the PC, double-click Fix-Hash-Helper.bat in C:\\HashTransfers and click Yes."
export const helperDown = (pc: Pc) => pc.helper_state === "down"

export type Download = {
  command_id: string; action: string; label: string | null; store: string | null; game_id: string | null; name: string | null
  state: "waiting" | "downloading" | "done" | "failed"; status: CommandStatus; progress: number | null; message: string | null
  when: string | null; created_at: string | null; started_at: string | null; finished_at: string | null
}
/** A PC whose delete stopped halfway: hidden everywhere, but `linked` ones still hold a kiosk licence. */
export type LeftoverPc = { console_id: number; console_name: string; linked: boolean }
export type FleetResponse = { items: Pc[]; leftovers?: LeftoverPc[]; catalog: ActionCatalog; server_time: string; online_seconds: number }

export type GamePc = {
  console_id: number; console_name: string; version: string | null; update_state: string; size_bytes: number | null
  update_size_bytes: number | null; last_played_at: string | null
}
export type Game = {
  store: string; game_id: string; name: string; image_url: string | null; pcs: GamePc[]; installed_count: number
  update_count: number; versions: string[]; mixed_versions: boolean; missing_on: { console_id: number; console_name: string }[]
  jobs: Command[]
}
export type GamesResponse = { items: Game[]; pcs_total: number; pcs_reporting: number; stores: string[]; server_time: string }
export type CreateResult = { batch_id: string; action: string; commands: Command[]; skipped: { console_id: number; console_name: string; reason: string; busy?: boolean }[] }

export const HUB_TABS = ["pcs", "games", "screens", "activity", "settings"] as const
/** The PCs tab shows the same PCs as cards or as a live screen wall (?view=, old ?tab=screens opens the wall). */
export const PC_VIEWS = ["cards", "screens"] as const
export type PcView = (typeof PC_VIEWS)[number]
export type HubTab = (typeof HUB_TABS)[number]
/** Kiosk settings sections (the old Settings > PC Kiosk tabs). "games" is this hub's Games tab. */
export const SETTINGS_SECTIONS = ["session", "screensaver", "launchers", "power", "staff_test", "troubleshoot", "health"] as const

/** ?tab= from old and new links: hub tabs, or a settings section (opens Settings on that section). */
export function resolveTab(tab: string | null | undefined, section?: string | null): { tab: HubTab; section?: string } {
  const value = (tab || "").toLowerCase()
  if ((HUB_TABS as readonly string[]).includes(value)) {
    const s = (section || "").toLowerCase()
    return value === "settings" && (SETTINGS_SECTIONS as readonly string[]).concat("games").includes(s) ? { tab: "settings", section: s } : { tab: value as HubTab }
  }
  if ((SETTINGS_SECTIONS as readonly string[]).includes(value)) return { tab: "settings", section: value }
  if (value === "game-loading") return { tab: "settings", section: "games" }
  return { tab: "pcs" }
}

export const STORE_LABELS: Record<string, string> = {
  steam: "Steam", epic: "Epic Games", riot: "Riot", battlenet: "Battle.net", ea_app: "EA app", ubisoft: "Ubisoft",
  gog: "GOG", xbox: "Xbox / Store", rockstar: "Rockstar", local: "Other",
}

export const CLEANUP_LABELS: Record<string, { label: string; hint: string }> = {
  temp_files: { label: "Temporary files", hint: "Windows and app temp folders" },
  downloads: { label: "Gamer downloads", hint: "Downloads, Desktop and Documents of the gamer account" },
  recycle_bin: { label: "Recycle bin", hint: "" },
  browser_data: { label: "Browser data", hint: "History, cookies and saved logins in Chrome, Edge and Firefox" },
  crash_dumps: { label: "Crash dumps", hint: "Windows and game crash reports" },
  shader_cache: { label: "Shader cache", hint: "GPU shader caches; first launch of each game is slower after" },
  windows_update_cache: { label: "Windows Update cache", hint: "Downloaded update files" },
  game_logs: { label: "Game and launcher logs", hint: "Old log files" },
}

export const STATUS_LABELS: Record<CommandStatus, string> = {
  queued: "Waiting for PC", sent: "Sent", accepted: "Accepted", running: "Running", succeeded: "Done",
  failed: "Failed", rejected: "Refused by PC", expired: "PC didn't answer", cancelled: "Cancelled",
}
export const OPEN_STATUSES: CommandStatus[] = ["queued", "sent", "accepted", "running"]
export const isOpen = (status: CommandStatus) => OPEN_STATUSES.includes(status)

export function statusTone(status: CommandStatus): "ok" | "warn" | "bad" | "busy" {
  if (status === "succeeded") return "ok"
  if (status === "failed" || status === "rejected") return "bad"
  if (status === "expired" || status === "cancelled") return "warn"
  return "busy"
}

const ROLE_RANK: Record<string, number> = { staff: 1, manager: 2, owner: 3 }
export const roleAtLeast = (role: string | null | undefined, minimum: Role) => (ROLE_RANK[role || ""] || 0) >= ROLE_RANK[minimum]

/** May this person take control of PCs and send files to them? */
export const canControlPcs = (catalog?: Pick<ActionCatalog, "role" | "can_control"> | null) =>
  catalog?.can_control ?? roleAtLeast(catalog?.role, "manager")

/** May this person unlock the whole PC (Team Access > Unlock Whole PC)? */
export const canUnlockPcs = (catalog?: Pick<ActionCatalog, "actions"> | null) =>
  !!catalog?.actions.some(a => a.key === "unlock_pc" && a.allowed)

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes)) return "–"
  const units = ["B", "KB", "MB", "GB", "TB"]
  let value = bytes, unit = 0
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++ }
  return `${value >= 100 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`
}

/** Fullest disk of the PC, for the card's bar. */
export function lowestDisk(summary: PcSummary | null) {
  let worst: { drive: string; free: number; total: number; pctUsed: number } | null = null
  for (const d of summary?.disks || []) {
    if (!d.total_bytes || d.free_bytes == null) continue
    const pctUsed = Math.round(100 * (1 - d.free_bytes / d.total_bytes))
    if (!worst || pctUsed > worst.pctUsed) worst = { drive: d.drive, free: d.free_bytes, total: d.total_bytes, pctUsed }
  }
  return worst
}

export type PcStatus = { tone: "ok" | "warn" | "bad" | "busy" | "off"; label: string }
export function pcStatus(pc: Pc): PcStatus {
  if (!pc.linked) return { tone: "off", label: "Kiosk not linked" }
  if (!pc.online) return { tone: "off", label: pc.lan_online ? "On LAN, no server link" : "Offline" }
  const np = pc.now_playing
  if (np?.game && np.state === "playing") return { tone: "busy", label: `Playing ${np.game.name}` }
  if (np?.game && np.state === "launching") return { tone: "busy", label: `Opening ${np.game.name}` }
  if (pc.kiosk_state === "launching") return { tone: "busy", label: "Opening a game" }
  if (pc.busy || pc.kiosk_state === "session") return { tone: "busy", label: "In session" }
  const disk = lowestDisk(pc.summary)
  if (disk && disk.pctUsed >= 90) return { tone: "bad", label: `Disk ${disk.drive} almost full` }
  if (helperDown(pc)) return { tone: "warn", label: "Helper not running" }
  if (pc.problems.length) return { tone: "warn", label: pc.problems[0].message || "Needs attention" }
  if (pc.kiosk_update_needed) return { tone: "warn", label: "Kiosk app update needed" }
  if (pc.summary?.updates_available) return { tone: "warn", label: `${pc.summary.updates_available} game update${pc.summary.updates_available === 1 ? "" : "s"}` }
  return { tone: "ok", label: pc.kiosk_state === "screensaver" ? "Idle (screensaver)" : "Idle" }
}

export function fleetCounts(items: Pc[]) {
  const c = { total: items.length, online: 0, inSession: 0, offline: 0, attention: 0, updates: 0, downloading: 0, downloadsWaiting: 0 }
  for (const pc of items) {
    const d = pc.downloads || []
    if (d.some(x => x.state === "downloading")) c.downloading++
    else if (d.length) c.downloadsWaiting++
    const s = pcStatus(pc)
    if (pc.online) c.online++; else c.offline++
    if (s.tone === "busy") c.inSession++
    if (s.tone === "warn" || s.tone === "bad") c.attention++
    c.updates += pc.summary?.updates_available || 0
  }
  return c
}

/** Which selected PCs can run an action, and why the rest can't (shown before sending). */
export function actionTargets(action: ActionInfo, pcs: Pc[]) {
  const ok: Pc[] = [], busy: Pc[] = [], unavailable: { pc: Pc; reason: string }[] = []
  for (const pc of pcs) {
    if (action.key === "wake_pc") {
      if (pc.online) unavailable.push({ pc, reason: "Already on" })
      else ok.push(pc)
      continue
    }
    if (!pc.linked) { unavailable.push({ pc, reason: "Kiosk not linked" }); continue }
    if (!pc.supports.includes(action.key)) { unavailable.push({ pc, reason: "Needs the latest kiosk app" }); continue }
    if (action.during_session === "refuse" && pc.busy) busy.push(pc)
    else ok.push(pc)
  }
  return { ok, busy, unavailable }
}

/** Actions that interrupt a gamer or delete data ask for confirmation. */
export const CONFIRM_ACTIONS = new Set(["close_game", "unlock_pc", "restart_pc", "shutdown_pc", "restart_kiosk_app", "network_reset", "uninstall_game",
  "cleanup_disk", "kill_process", "sign_out_launchers", "close_launchers", "restart_launcher", "update_kiosk_app", "windows_update",
  "update_all_games"])

export function gameFilter(items: Game[], q: string, view: "all" | "updates" | "partial", store: string) {
  const query = q.trim().toLowerCase()
  return items.filter(g =>
    (!query || g.name.toLowerCase().includes(query) || g.game_id.toLowerCase().includes(query)) &&
    (store === "all" || g.store === store) &&
    (view === "all" || (view === "updates" ? g.update_count > 0 || g.mixed_versions : g.missing_on.length > 0)))
}

/** PCs that should get an update of this game. */
export const pcsNeedingUpdate = (game: Game) => game.pcs.filter(p => p.update_state === "update_available").map(p => p.console_id)

export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "never"
  const t = Date.parse(iso.endsWith("Z") || iso.includes("+") ? iso : iso + "Z")
  if (!Number.isFinite(t)) return "–"
  const s = Math.max(0, Math.round((now - t) / 1000))
  if (s < 10) return "just now"
  if (s < 60) return `${s}s ago`
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return `${Math.round(s / 86400)} d ago`
}

/** One-line description of what a command does, for the activity log. */
export function describeCommand(c: Pick<Command, "label" | "params" | "action">): string {
  const p = c.params || {}
  const name = typeof p.name === "string" ? p.name : typeof p.game_id === "string" ? `${STORE_LABELS[String(p.store)] || p.store} ${p.game_id}` : ""
  if (c.action === "show_message") return `${c.label}: “${p.text}”`
  if (c.action === "kill_process") return `${c.label}: ${p.process}`
  if (c.action === "set_wallpaper") return p.reset ? "Back to the default wallpaper" : c.label
  if (c.action === "set_volume") return `${c.label} to ${p.percent}%`
  if (c.action === "cleanup_disk") return `${c.label}: ${(p.targets as string[] | undefined || []).map(t => CLEANUP_LABELS[t]?.label || t).join(", ")}`
  if (c.action === "copy_game_lan") return `Copy ${name} from ${p.source_console_name || "another PC"}`
  if (c.action === "restart_launcher") return `${c.label}: ${p.launcher}`
  if (name) return `${c.label}: ${name}`
  return c.label
}

/** Why a file can't be the kiosk wallpaper, or null. Same rule as the server (pc_wallpaper.py). */
export function wallpaperProblem(file: { type: string; size: number }): string | null {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return "The wallpaper must be a JPG, PNG or WEBP image"
  if (file.size > 10 * 1024 * 1024) return "Keep the wallpaper under 10 MB"
  return null
}

/** Windows computer name from a station name, same rule as the server: "PC 08" -> "PC-08" (≤15, letters/digits/hyphens). */
export function windowsName(name: string): string {
  let v = name.replace(/[^A-Za-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-").slice(0, 15).replace(/^-+|-+$/g, "")
  if (!v || /^\d+$/.test(v)) v = `PC-${v}`.slice(0, 15).replace(/-+$/g, "")
  return v.toUpperCase()
}

/** Screen wall: who to watch now. Only online, linked PCs whose kiosk can stream. */
/** PC list order: online PCs first, then off ones, then PCs without the kiosk app; by name inside each
 * group with numbers read as numbers (PC2 before PC10), so the list matches the room and doesn't jump around. */
const plainName = (name: string) => name.replace(/[\s_.#-]+/g, "") // "PC 10" and "PC1" sort as one series
export function sortPcs(items: Pc[]): Pc[] {
  const rank = (pc: Pc) => (!pc.linked ? 2 : pc.online ? 0 : 1)
  return [...items].sort((a, b) => rank(a) - rank(b)
    || plainName(a.console_name).localeCompare(plainName(b.console_name), undefined, { numeric: true, sensitivity: "base" }))
}

export const watchablePcs = (items: Pc[]) => items.filter(p => p.online && p.linked && p.supports.includes("screen_watch"))

/** A game is open or opening on this PC. Every screen picture makes the PC copy its whole screen and keep a mark on
 * top of the game, which can make the game stutter, so the wall leaves these PCs alone until staff open one.
 * A PC handed over to the gamer counts too. Otherwise only the kiosk's own report counts: the guess from an inventory can be half an hour old. */
export const inGame = (pc: Pc) => !!pc.whole_pc || (pc.now_playing?.source === "kiosk"
  && (pc.now_playing.state === "playing" || pc.now_playing.state === "launching"))

/** The `screen_watch` requests for a wall: small pictures of the PCs without a game, plus the opened PC. */
export function screenWatches(items: Pc[], focusId: number | null): { ids: number[]; interval: number; max_width: number }[] {
  const can = watchablePcs(items)
  const wall = can.filter(p => p.console_id !== focusId && !inGame(p)).map(p => p.console_id)
  const focus = can.find(p => p.console_id === focusId)
  return [
    ...(wall.length ? [{ ids: wall, interval: 5, max_width: 480 }] : []),
    ...(focus ? [{ ids: [focus.console_id], interval: inGame(focus) ? 5 : 2, max_width: 1280 }] : []),
  ]
}
/** The part of `watches` to send now: PCs not asked yet, asked for another picture, or due again after `renewMs`.
 * Without this, one PC starting or ending a game made the wall ask every PC again. Updates `sent`. */
export function dueWatches(watches: ReturnType<typeof screenWatches>, sent: Map<number, { want: string; at: number }>, now: number, renewMs: number) {
  const wanted = new Set(watches.flatMap(w => w.ids))
  sent.forEach((_, id) => { if (!wanted.has(id)) sent.delete(id) }) // asked again as soon as it is back
  return watches.map(w => {
    const want = `${w.max_width}/${w.interval}`
    const ids = w.ids.filter(id => { const s = sent.get(id); return !s || s.want !== want || now - s.at >= renewMs })
    ids.forEach(id => sent.set(id, { want, at: now }))
    return { ...w, ids }
  }).filter(w => w.ids.length)
}

// ----------------------------------------------------------------- admin PC control

/** "Playing VALORANT · 42 min" for a PC card; null when nothing is running. */
export function nowPlayingLabel(np: NowPlaying | null | undefined, now = Date.now()): string | null {
  if (!np?.game || (np.state !== "playing" && np.state !== "launching")) return null
  const verb = np.state === "launching" ? "Opening" : "Playing"
  if (!np.since) return `${verb} ${np.game.name}`
  const t = Date.parse(np.since.endsWith("Z") || np.since.includes("+") ? np.since : np.since + "Z")
  if (!Number.isFinite(t)) return `${verb} ${np.game.name}`
  const min = Math.max(0, Math.round((now - t) / 60000))
  return `${verb} ${np.game.name} · ${min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`}`
}

/** What this PC's kiosk build can do for the admin PC. */
export function remoteSupport(pc: Pc) {
  const up = pc.linked && pc.online
  return {
    control: up && pc.supports.includes("remote_control"),
    view: up && (pc.supports.includes("remote_control") || pc.supports.includes("screen_watch")),
    files: up && pc.supports.includes("receive_file"),
    unlock: up && pc.supports.includes("unlock_pc"),
    closeGame: up && pc.supports.includes("close_game"),
  }
}

/** Mouse position on the remote screen, 0..1 on each axis, from a click on a letterboxed <video>
 * (object-fit: contain). Null when the pointer is on the black bars. */
export function videoPoint(clientX: number, clientY: number, rect: { left: number; top: number; width: number; height: number },
  videoWidth: number, videoHeight: number): { x: number; y: number } | null {
  if (!videoWidth || !videoHeight || !rect.width || !rect.height) return null
  const scale = Math.min(rect.width / videoWidth, rect.height / videoHeight)
  const w = videoWidth * scale, h = videoHeight * scale
  const left = rect.left + (rect.width - w) / 2, top = rect.top + (rect.height - h) / 2
  const x = (clientX - left) / w, y = (clientY - top) / h
  if (x < 0 || y < 0 || x > 1 || y > 1) return null
  return { x: Math.round(x * 10000) / 10000, y: Math.round(y * 10000) / 10000 }
}

export type InputMessage =
  | { t: "mm"; x: number; y: number }
  | { t: "md" | "mu"; b: number; x: number; y: number }
  | { t: "wh"; dx: number; dy: number }
  | { t: "kd" | "ku"; code: string; key: string }
  | { t: "text"; s: string }
  | { t: "combo"; name: "ctrl_alt_del" | "win" | "alt_tab" | "task_manager" | "lock_kiosk" | "show_desktop" }
  | { t: "clip"; s: string }
  | { t: "quality"; fps: number; max_width: number; bitrate_kbps: number }
  | { t: "monitor"; index: number }

/** Key message for the input channel (KeyboardEvent.code is the physical key; the PC maps it to a scan code). */
export function keyMessage(type: "keydown" | "keyup", e: { code: string; key: string }): InputMessage | null {
  if (!e.code || e.code === "Unidentified") return null
  return { t: type === "keydown" ? "kd" : "ku", code: e.code, key: e.key.length === 1 ? e.key : e.key.slice(0, 20) }
}

/** Folder of a file saved on the PC ("C:\HashTransfers\a.exe" -> "C:\HashTransfers"); null unless it is a plain Windows path. */
export function folderOnPc(path: string | null | undefined): string | null {
  const m = /^([A-Za-z]:\\(?:[^\\/:*?"<>|\x00-\x1f]+\\)*)[^\\/:*?"<>|\x00-\x1f]+$/.exec(path || "")
  if (!m) return null
  return m[1].length > 3 ? m[1].slice(0, -1) : m[1]
}

/** Opens a folder on the PC's desktop with keys the kiosk already takes: Win+R first, then the folder and Enter. */
export function openFolderInput(folder: string): { run: InputMessage[]; type: InputMessage } {
  return {
    run: [
      { t: "kd", code: "MetaLeft", key: "Meta" }, { t: "kd", code: "KeyR", key: "r" },
      { t: "ku", code: "KeyR", key: "r" }, { t: "ku", code: "MetaLeft", key: "Meta" },
    ],
    type: { t: "text", s: `"${folder}"\n` },
  }
}

/** Mouse button for the input channel: 0 left, 1 middle, 2 right, 3 back, 4 forward. */
export const mouseButton = (button: number) => (button >= 0 && button <= 4 ? button : 0)

export const QUALITY_PRESETS = {
  lan: { label: "Sharp (LAN)", fps: 60, max_width: 1920, bitrate_kbps: 20000 },
  balanced: { label: "Balanced", fps: 30, max_width: 1600, bitrate_kbps: 8000 },
  light: { label: "Light (slow network)", fps: 15, max_width: 1280, bitrate_kbps: 2500 },
} as const

/** File chunks for the data channel: 64 KB each, with progress per chunk. */
export const FILE_CHUNK = 64 * 1024
export function chunkCount(size: number) { return Math.max(1, Math.ceil(size / FILE_CHUNK)) }

/** A file name Windows accepts (same rule as the server); null when it can't be fixed. */
export function safeFileName(name: string): string | null {
  const v = name.replace(/[\\/:*?"<>|\x00-\x1f]+/g, "_").replace(/[. ]+$/g, "").slice(0, 200)
  if (!v || v === "." || v === ".." || /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(v)) return null
  return v
}

/** What a PC last reported about one launcher (GET /kiosk-pcs summary.launchers). The gaming PC, not the admin PC,
 * must have the launcher installed and signed in with the cafe's account for a store install to work. */
export type LauncherState = "signed_in" | "signed_out" | "not_installed" | "unknown"
export type LauncherReport = { key: string; installed?: boolean; running?: boolean; signed_in?: boolean }

export function launcherState(launchers: LauncherReport[] | null | undefined, store: string): LauncherState {
  const l = (launchers || []).find(x => x.key === store)
  if (!l) return "unknown"
  if (l.installed === false) return "not_installed"
  if (l.signed_in === true) return "signed_in"
  if (l.signed_in === false) return "signed_out"
  return "unknown"
}

/** PCs to tick by default: linked, don't have the game yet, and not known to be missing or signed out of the launcher. */
export function defaultInstallTargets(pcs: { console_id: number; linked: boolean }[], store: string,
  launchersByPc: Record<number, LauncherReport[] | undefined>, alreadyHave: number[] = []): number[] {
  const have = new Set(alreadyHave)
  return pcs.filter(p => p.linked && !have.has(p.console_id))
    .filter(p => { const s = launcherState(launchersByPc[p.console_id], store); return s === "signed_in" || s === "unknown" })
    .map(p => p.console_id)
}

export const DOWNLOAD_ACTIONS = ["install_game", "update_game", "update_all_games", "copy_game_lan", "verify_game"]

const DOWNLOAD_VERB: Record<string, string> = {
  install_game: "Downloading", update_game: "Updating", update_all_games: "Updating", copy_game_lan: "Copying over LAN", verify_game: "Checking files",
}
const DONE_VERB: Record<string, string> = {
  install_game: "installed", update_game: "updated", update_all_games: "updated", copy_game_lan: "copied", verify_game: "checked",
}

export function downloadName(d: Download): string {
  if (d.action === "update_all_games") return "All games"
  return d.name || d.game_id || d.label || "Game"
}

/** One line for a download: "Downloading 42%", "Waiting for the PC to be free", "Failed: <why>". */
export function downloadText(d: Download): string {
  if (d.state === "downloading") return `${DOWNLOAD_VERB[d.action] || "Downloading"}${d.progress != null ? ` ${Math.round(d.progress)}%` : ""}`
  if (d.state === "waiting") return d.status === "queued" ? "Waiting to send to the PC" : "Waiting for the PC to be free"
  if (d.state === "done") return DONE_VERB[d.action] || "done"
  if (d.status === "expired") return "failed: the PC didn't finish it (off or asleep?)"
  if (d.status === "cancelled") return "cancelled"
  return `failed${d.message ? `: ${d.message}` : ""}`
}

/** What the PC card shows about downloads: the first open one, else the last result. */
export function downloadSummary(pc: Pc): { tone: "busy" | "bad" | "muted"; download: Download; text: string; more: number } | null {
  const open = [...(pc.downloads || [])].sort((a, b) => (a.state === "downloading" ? 0 : 1) - (b.state === "downloading" ? 0 : 1))
  if (open.length) return { tone: "busy", download: open[0], text: downloadText(open[0]), more: open.length - 1 }
  const last = pc.last_download
  if (!last) return null
  return { tone: last.state === "done" ? "muted" : last.status === "cancelled" ? "muted" : "bad", download: last, text: downloadText(last), more: 0 }
}

/** "1.2.31" vs "1.2.30+39": numeric parts left to right, the same rule the kiosk uses for update_kiosk_app. */
export function kioskVersionNewer(a: string | null | undefined, b: string | null | undefined): boolean {
  const parts = (v: string | null | undefined) => String(v || "").split(/[.+]/).map(s => parseInt(s, 10) || 0)
  const x = parts(a), y = parts(b)
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0)
    if (d !== 0) return d > 0
  }
  return false
}

export type KioskUpdatePlan = { send: Pc[]; updating: Pc[]; current: Pc[]; offline: Pc[]; unsupported: Pc[]; helper: Pc[] }

/** Which linked PCs the "Update all PCs" button sends the kiosk installer to, for the active release `version`. */
export function kioskUpdatePlan(pcs: Pc[], version: string): KioskUpdatePlan {
  const plan: KioskUpdatePlan = { send: [], updating: [], current: [], offline: [], unsupported: [], helper: [] }
  for (const pc of pcs) {
    if (!pc.linked) continue
    if (pc.app_version && !kioskVersionNewer(version, pc.app_version)) plan.current.push(pc)
    else if (pc.open_commands.some(c => c.action === "update_kiosk_app" && isOpen(c.status))) plan.updating.push(pc)
    else if (!pc.supports.includes("update_kiosk_app")) plan.unsupported.push(pc)
    else if (helperDown(pc)) plan.helper.push(pc)
    else if (!pc.online) plan.offline.push(pc)
    else plan.send.push(pc)
  }
  return plan
}
