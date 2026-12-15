/** PC kiosk settings (Settings > PC Kiosk) and end-of-session alerts. Server: hfg-dashboard-service
 * app/services/kiosk_pc_settings.py and app/services/session_end_decision.py. */

export type LauncherKey = "steam" | "epic" | "riot" | "battlenet" | "ea_app" | "ubisoft" | "xbox" | "gog" | "rockstar"
export type ScreensaverStyle = "cafe_brand" | "slideshow" | "clock"
export type SessionEndMode = "auto_end" | "staff_decision"

export type KioskSettings = {
  screensaver: { enabled: boolean; idle_minutes: number; style: ScreensaverStyle; message: string; show_booking_qr: boolean; image_urls: string[] }
  launchers: { allowed: LauncherKey[]; show_launcher_tiles: boolean; close_on_session_end: boolean; sign_out_on_session_end: boolean; keep_running_between_sessions: boolean }
  games: { cache_enabled: boolean; rescan_hours: number; prewarm_launchers: boolean }
  switching: { transition_screen: boolean; launch_timeout_seconds: number }
  troubleshoot: { enabled: boolean; require_owner_pin: boolean }
  /** Idle sleep on the PC. Missing on servers before the power setting (then PCs never sleep). */
  power: { sleep_when_idle: boolean; idle_sleep_minutes: number }
  session_end: { mode: SessionEndMode; hold_minutes: number; alert_minutes_before?: number }
}

export type KioskSettingsResponse = {
  vendor_id: number; version: number; settings: KioskSettings; updated_by: string | null; updated_at: string | null
  launcher_catalog: { key: LauncherKey; label: string }[]; screensaver_styles: ScreensaverStyle[]; ready: boolean
}

export type PcHealth = {
  console_id: number; console_name: string; linked: boolean; app_version: string | null; reported_at: string | null
  summary: null | {
    kiosk_state?: string | null; settings_version?: number | null; games_cached?: number | null; games_cache_built_at?: string | null
    last_launch_ms?: number | null; launchers: { key: string; installed?: boolean; running?: boolean; signed_in?: boolean }[]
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
  session_end: { mode: "auto_end", hold_minutes: 10 },
}

/** Fill sections an older server doesn't send yet (power), so they don't show up as unsaved changes. */
export function withDefaults(settings: Partial<KioskSettings> | null | undefined): KioskSettings {
  const out = { ...DEFAULT_KIOSK_SETTINGS, ...(settings || {}) } as KioskSettings
  out.power = { ...DEFAULT_KIOSK_SETTINGS.power, ...(settings?.power || {}) }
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

// ---- end-of-session alerts (existing staff decision engine)

export type EndDecision = {
  status: "none" | "awaiting_staff" | "hold" | "extended" | "ending"; ends_at?: string | null; hold_until?: string | null
  next_booking_at?: string | null; can_hold?: boolean; message?: string | null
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
