/** PC kiosk settings (Settings > PC Kiosk) and end-of-session alerts. Server: hfg-dashboard-service
 * app/services/kiosk_pc_settings.py and app/services/session_end_decision.py. */

export type LauncherKey = "steam" | "epic" | "riot" | "battlenet" | "ea_app" | "ubisoft" | "xbox" | "gog" | "rockstar"
export type ScreensaverStyle = "cafe_brand" | "slideshow" | "clock"
export type SessionEndMode = "auto_end" | "staff_decision"

/** A launcher the cafe added itself. The server makes the key when it is first saved. */
export type CustomLauncher = { key?: string; name: string; path: string }

export type KioskSettings = {
  screensaver: { enabled: boolean; idle_minutes: number; style: ScreensaverStyle; message: string; show_booking_qr: boolean; image_urls: string[] }
  launchers: { allowed: LauncherKey[]; show_launcher_tiles: boolean; close_on_session_end: boolean; sign_out_on_session_end: boolean; keep_running_between_sessions: boolean
    /** Where a launcher's exe is, when the kiosk can't find it, and launchers the cafe added.
     * Missing on servers before the launcher paths. */
    paths?: Partial<Record<LauncherKey, string>>; custom?: CustomLauncher[] }
  games: { cache_enabled: boolean; rescan_hours: number; prewarm_launchers: boolean }
  switching: { transition_screen: boolean; launch_timeout_seconds: number }
  troubleshoot: { enabled: boolean; require_owner_pin: boolean }
  /** Idle sleep on the PC. Missing on servers before the power setting (then PCs never sleep). */
  power: { sleep_when_idle: boolean; idle_sleep_minutes: number }
  /** Length of the kiosk's unbilled "Test the game screen". Missing on older servers (then 15 minutes). */
  staff_test: { minutes: number }
  session_end: { mode: SessionEndMode; hold_minutes: number; alert_minutes_before?: number }
}

export type KioskSettingsResponse = {
  vendor_id: number; version: number; settings: KioskSettings; updated_by: string | null; updated_at: string | null
  launcher_catalog: { key: LauncherKey; label: string; exe?: string | null }[]; screensaver_styles: ScreensaverStyle[]; ready: boolean
}

export type PcHealth = {
  console_id: number; console_name: string; linked: boolean; app_version: string | null; reported_at: string | null
  summary: null | {
    kiosk_state?: string | null; settings_version?: number | null; games_cached?: number | null; games_cache_built_at?: string | null
    last_launch_ms?: number | null; launchers: { key: string; installed?: boolean; running?: boolean; signed_in?: boolean; path?: string | null; found_by?: string | null }[]
    /** This PC's kiosk uses the launcher paths and added launchers from the settings. */
    launcher_paths?: boolean
    problems: { code?: string; message?: string; severity?: string }[]
  }
  /** Full last report from the PC (shape: kiosk handoff spec section 6.3). */
  report?: PcReport | null
}

export type PcReport = {
  request_id?: string; app_version?: string; kiosk_state?: string; settings_version?: number; os?: string
  games?: { cached_count?: number; cache_built_at?: string; last_scan_ms?: number; last_launch_ms?: number }
  launchers?: { key?: string; installed?: boolean; running?: boolean; signed_in?: boolean; version?: string }[]
  display?: { mode?: string; monitors?: number }
  network?: { socket_connected?: boolean; last_heartbeat_at?: string }
  problems?: { code?: string; message?: string; severity?: string }[]
  [key: string]: unknown
}

export const KIOSK_STATE_LABELS: Record<string, string> = {
  idle: "Idle, waiting for a gamer", session: "Session running", screensaver: "Screensaver on", launching: "Opening a game",
}

/** A refresh we asked for is answered once the PC's report time moves past the moment we asked. */
export function reportArrived(reportedAt: string | null | undefined, askedAt: number): boolean {
  if (!reportedAt) return false
  const t = Date.parse(reportedAt.endsWith("Z") || reportedAt.includes("+") ? reportedAt : reportedAt + "Z")
  return Number.isFinite(t) && t >= askedAt - 2000
}

export function seconds(ms?: number | null): string {
  return ms == null ? "–" : `${(ms / 1000).toFixed(1)} s`
}

export const DEFAULT_KIOSK_SETTINGS: KioskSettings = {
  screensaver: { enabled: false, idle_minutes: 5, style: "cafe_brand", message: "", show_booking_qr: true, image_urls: [] },
  launchers: { allowed: ["steam", "epic", "riot"], show_launcher_tiles: true, close_on_session_end: true, sign_out_on_session_end: false, keep_running_between_sessions: true },
  games: { cache_enabled: true, rescan_hours: 24, prewarm_launchers: true },
  switching: { transition_screen: true, launch_timeout_seconds: 90 },
  troubleshoot: { enabled: true, require_owner_pin: true },
  power: { sleep_when_idle: false, idle_sleep_minutes: 30 },
  staff_test: { minutes: 15 },
  session_end: { mode: "auto_end", hold_minutes: 10 },
}

/** Fill sections an older server doesn't send yet (power, staff_test), so they don't show up as unsaved changes. */
export function withDefaults(settings: Partial<KioskSettings> | null | undefined): KioskSettings {
  const out = { ...DEFAULT_KIOSK_SETTINGS, ...(settings || {}) } as KioskSettings
  out.power = { ...DEFAULT_KIOSK_SETTINGS.power, ...(settings?.power || {}) }
  out.staff_test = { ...DEFAULT_KIOSK_SETTINGS.staff_test, ...(settings?.staff_test || {}) }
  return out
}

export const SCREENSAVER_STYLE_LABELS: Record<ScreensaverStyle, string> = {
  cafe_brand: "Cafe brand",
  slideshow: "Slideshow",
  clock: "Clock",
}

/** Only the sections and fields that differ from what was loaded, so two people editing different
 * parts don't overwrite each other, and so the owner-only session_end is sent only when changed. */
export function settingsPatch(saved: KioskSettings, draft: KioskSettings): Partial<Record<keyof KioskSettings, Record<string, unknown>>> {
  const patch: Partial<Record<keyof KioskSettings, Record<string, unknown>>> = {}
  for (const section of Object.keys(draft) as (keyof KioskSettings)[]) {
    const before = (saved[section] || {}) as Record<string, unknown>
    const after = draft[section] as Record<string, unknown>
    for (const [name, value] of Object.entries(after)) {
      if (section === "session_end" && name === "alert_minutes_before") continue
      if (JSON.stringify(before[name]) !== JSON.stringify(value)) {
        patch[section] = { ...(patch[section] || {}), [name]: value }
      }
    }
  }
  return patch
}

export function parseImageUrls(text: string): string[] {
  return text.split(/\s+/).map(s => s.trim()).filter(Boolean)
}

/** One line per PC for the health list. */
export function pcHealthLine(pc: PcHealth, settingsVersion: number): { tone: "ok" | "warn" | "bad"; text: string } {
  if (!pc.linked) return { tone: "bad", text: "Kiosk app not linked" }
  if (!pc.reported_at || !pc.summary) return { tone: "warn", text: "No report yet. Update the kiosk app or press Get report." }
  const problems = pc.summary.problems || []
  if (problems.length) return { tone: "warn", text: problems[0].message || problems[0].code || "Needs attention" }
  if (pc.summary.settings_version != null && pc.summary.settings_version < settingsVersion) return { tone: "warn", text: "Settings not applied yet" }
  return { tone: "ok", text: "Healthy" }
}

/** Number of individual fields that differ (for the "N unsaved changes" bar). */
export function changeCount(patch: ReturnType<typeof settingsPatch>): number {
  return Object.values(patch).reduce((n, fields) => n + Object.keys(fields || {}).length, 0)
}

export function healthCounts(items: PcHealth[], settingsVersion: number) {
  const counts = { ok: 0, warn: 0, bad: 0, attention: 0 }
  for (const pc of items) counts[pcHealthLine(pc, settingsVersion).tone]++
  counts.attention = counts.warn + counts.bad
  return counts
}

const MONOGRAMS: Record<LauncherKey, { text: string; color: string }> = {
  steam: { text: "S", color: "#1b2838" }, epic: { text: "E", color: "#2a2a2a" }, riot: { text: "R", color: "#d13639" },
  battlenet: { text: "B", color: "#148eff" }, ea_app: { text: "EA", color: "#ff4747" }, ubisoft: { text: "U", color: "#0070ff" },
  xbox: { text: "X", color: "#107c10" }, gog: { text: "G", color: "#86328a" }, rockstar: { text: "R*", color: "#fcaf17" },
}
export const LAUNCHER_LABELS: Record<string, string> = {
  steam: "Steam", epic: "Epic Games", riot: "Riot Client", battlenet: "Battle.net", ea_app: "EA app", ubisoft: "Ubisoft Connect",
  xbox: "Xbox app", gog: "GOG Galaxy", rockstar: "Rockstar Games",
}
export function launcherMonogram(key: LauncherKey) {
  return MONOGRAMS[key] ?? { text: key.slice(0, 1).toUpperCase(), color: "#444" }
}

// ---- launcher paths

/** Which linked PCs found a launcher, from their last reports. PCs that say nothing about it are left out. */
export function launcherFinds(items: PcHealth[], key: string): { found: string[]; missing: string[] } {
  const out = { found: [] as string[], missing: [] as string[] }
  for (const pc of items) {
    const l = pc.linked ? pc.summary?.launchers?.find(x => x.key === key) : undefined
    if (l?.installed === true) out.found.push(pc.console_name)
    else if (l?.installed === false) out.missing.push(pc.console_name)
  }
  return out
}

/** Linked PCs whose kiosk ignores launcher paths (it needs an update first). */
export function pcsWithoutLauncherPaths(items: PcHealth[]): string[] {
  return items.filter(pc => pc.linked && !pc.summary?.launcher_paths).map(pc => pc.console_name)
}

/** What is wrong with a launcher path, or null. Same rules as the server; empty means automatic. */
export function launcherPathError(value: string, exe?: string | null): string | null {
  const path = value.trim().replace(/^"+|"+$/g, "").trim().replace(/\//g, "\\")
  if (!path) return null
  const start = /^(?:[a-z]:|%(?:LOCALAPPDATA|APPDATA|PROGRAMDATA|PROGRAMFILES|PROGRAMFILES\(X86\)|USERPROFILE|SYSTEMDRIVE)%)\\/i.exec(path)
  const rest = start ? path.slice(start[0].length) : ""
  if (!start || path.length > 260 || /[<>:"|?*%]/.test(rest) || rest.split("\\").includes("..")) return `Use the full path on the PC, like C:\\Folder\\${exe || "Launcher.exe"}`
  const file = path.slice(path.lastIndexOf("\\") + 1).toLowerCase()
  if (exe && file !== exe.toLowerCase()) return `The path must end with ${exe}`
  if (!file.endsWith(".exe") || file === ".exe") return "The path must end with the launcher program (.exe)"
  return null
}

/** First problem in the draft's launcher paths, so Save can't send something the server refuses. */
export function launcherDraftError(launchers: KioskSettings["launchers"], catalog: KioskSettingsResponse["launcher_catalog"]): string | null {
  for (const l of catalog) {
    const error = launcherPathError(launchers.paths?.[l.key] || "", l.exe)
    if (error) return `${l.label}: ${error}`
  }
  for (const c of launchers.custom || []) {
    if (!c.name.trim()) return "Give each launcher you added a name"
    if (!c.path.trim()) return `Set the path of ${c.name.trim()}`
    const error = launcherPathError(c.path)
    if (error) return `${c.name.trim()}: ${error}`
  }
  return null
}

// ---- end-of-session alerts (existing staff decision engine)

export type EndDecision = {
  status: "none" | "awaiting_staff" | "hold" | "extended" | "ending"; ends_at?: string | null; hold_until?: string | null
  next_booking_at?: string | null; can_hold?: boolean | null; message?: string | null
}
export type RuntimeItem = {
  runtime_id: string; revision: number; state: string; ended_at: string | null; console_id: number; reserved_until: string | null
  gamer_name: string; console_name: string; end_decision?: EndDecision | null
}

export const OPEN_DECISIONS = ["awaiting_staff", "hold"] as const

export function needsDecision(item: RuntimeItem): boolean {
  return !item.ended_at && !!item.end_decision && (OPEN_DECISIONS as readonly string[]).includes(item.end_decision.status)
}

export function decisionKey(item: RuntimeItem): string {
  return `${item.runtime_id}:${item.end_decision?.status}:${item.end_decision?.ends_at || item.reserved_until || ""}`
}

/** Idempotency key for a staff action; stable per runtime revision so a double click is one action. */
export function actionKey(kind: string, item: RuntimeItem, extra: string | number = ""): string {
  return `end-decision-${kind}-${item.runtime_id}-${item.revision}-${extra}`.slice(0, 120)
}
