/** PC Kiosk hub: remote actions on cafe PCs, games across PCs, screen wall, activity log.
 * Server: hfg-dashboard-service app/services/pc_remote.py (+ kiosk_pc_settings.py for settings). */

export type Role = "owner" | "manager" | "staff"
export type CommandStatus = "queued" | "sent" | "accepted" | "running" | "succeeded" | "failed" | "rejected" | "expired" | "cancelled"
export type DuringSession = "allow" | "idle" | "refuse"

export type ActionInfo = { key: string; label: string; group: string; min_role: Role; during_session: DuringSession; allowed: boolean }
export type ActionCatalog = {
  groups: { key: string; label: string }[]; actions: ActionInfo[]; stores: string[]; launchers: string[]
  cleanup_targets: string[]; default_cleanup: string[]; role: Role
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

export type Pc = {
  console_id: number; console_name: string; linked: boolean; online: boolean; last_seen_at: string | null; busy: boolean
  kiosk_state: string | null; app_version: string | null; problems: { code?: string; message?: string; severity?: string }[]
  inventory_at: string | null; summary: PcSummary | null; supports: string[]; kiosk_update_needed: boolean
  screen_at: string | null; open_commands: Command[]
}
export type FleetResponse = { items: Pc[]; catalog: ActionCatalog; server_time: string; online_seconds: number }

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
export type HubTab = (typeof HUB_TABS)[number]
/** Kiosk settings sections (the old Settings > PC Kiosk tabs). "games" is this hub's Games tab. */
export const SETTINGS_SECTIONS = ["session", "screensaver", "launchers", "troubleshoot", "health"] as const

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
  if (!pc.online) return { tone: "off", label: "Offline" }
  if (pc.kiosk_state === "launching") return { tone: "busy", label: "Opening a game" }
  if (pc.busy || pc.kiosk_state === "session") return { tone: "busy", label: "In session" }
  const disk = lowestDisk(pc.summary)
  if (disk && disk.pctUsed >= 90) return { tone: "bad", label: `Disk ${disk.drive} almost full` }
  if (pc.problems.length) return { tone: "warn", label: pc.problems[0].message || "Needs attention" }
  if (pc.kiosk_update_needed) return { tone: "warn", label: "Kiosk app update needed" }
  if (pc.summary?.updates_available) return { tone: "warn", label: `${pc.summary.updates_available} game update${pc.summary.updates_available === 1 ? "" : "s"}` }
  return { tone: "ok", label: pc.kiosk_state === "screensaver" ? "Idle (screensaver)" : "Idle" }
}

export function fleetCounts(items: Pc[]) {
  const c = { total: items.length, online: 0, inSession: 0, offline: 0, attention: 0, updates: 0 }
  for (const pc of items) {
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
export const CONFIRM_ACTIONS = new Set(["restart_pc", "shutdown_pc", "restart_kiosk_app", "network_reset", "uninstall_game",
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
  if (c.action === "set_volume") return `${c.label} to ${p.percent}%`
  if (c.action === "cleanup_disk") return `${c.label}: ${(p.targets as string[] | undefined || []).map(t => CLEANUP_LABELS[t]?.label || t).join(", ")}`
  if (c.action === "copy_game_lan") return `Copy ${name} from ${p.source_console_name || "another PC"}`
  if (c.action === "restart_launcher") return `${c.label}: ${p.launcher}`
  if (name) return `${c.label}: ${name}`
  return c.label
}

/** Windows computer name from a station name, same rule as the server: "PC 08" -> "PC-08" (≤15, letters/digits/hyphens). */
export function windowsName(name: string): string {
  let v = name.replace(/[^A-Za-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-").slice(0, 15).replace(/^-+|-+$/g, "")
  if (!v || /^\d+$/.test(v)) v = `PC-${v}`.slice(0, 15).replace(/-+$/g, "")
  return v.toUpperCase()
}

/** Screen wall: who to watch now. Only online, linked PCs whose kiosk can stream. */
export const watchablePcs = (items: Pc[]) => items.filter(p => p.online && p.linked && p.supports.includes("screen_watch"))
