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
  /** The full report the PC last sent (POST /api/kiosk/diagnostics), and the request it answered. */
  report?: PcReport | null
  request_id?: string | null
}

export type PcReport = {
  app_version?: string | null; kiosk_state?: string | null; settings_version?: number | null
  games?: { cached_count?: number | null; cache_built_at?: string | null; last_scan_ms?: number | null; last_launch_ms?: number | null } | null
  launchers?: { key?: string; installed?: boolean; running?: boolean; signed_in?: boolean; version?: string | null }[] | null
  display?: { mode?: string | null; monitors?: number | null } | null
  network?: { socket_connected?: boolean; last_heartbeat_at?: string | null } | null
  problems?: { code?: string; message?: string; severity?: string }[] | null
  [extra: string]: unknown
}

const KIOSK_STATE_LABELS: Record<string, string> = {
  idle: "Waiting for a gamer", session: "Session running", screensaver: "Screensaver on", launching: "Opening a game",
}
const LAUNCHER_LABELS: Record<string, string> = {
  steam: "Steam", epic: "Epic Games", riot: "Riot", battlenet: "Battle.net", ea_app: "EA app", ubisoft: "Ubisoft Connect",
  xbox: "Xbox", gog: "GOG Galaxy", rockstar: "Rockstar",
}
export function launcherLabel(key: string) { return LAUNCHER_LABELS[key] ?? key }

/** Plain-words view of a PC report for the dashboard's report sheet. */
export function reportView(report: PcReport | null | undefined, settingsVersion: number) {
  const r = report ?? {}
  const yesNo = (v: unknown) => v == null ? "–" : v ? "Yes" : "No"
  const seconds = (ms: unknown) => typeof ms === "number" ? `${(ms / 1000).toFixed(1)} s` : "–"
  const problems = (r.problems ?? []).filter(p => p && typeof p === "object")
    .map(p => ({ severity: p.severity === "error" || p.severity === "bad" ? "bad" as const : "warn" as const, text: p.message || p.code || "Problem" }))
  const applied = r.settings_version == null ? "–" : r.settings_version >= settingsVersion ? "Latest" : `Old (v${r.settings_version} of v${settingsVersion})`
  return {
    problems,
    overview: [
      { label: "Status", value: r.kiosk_state ? KIOSK_STATE_LABELS[r.kiosk_state] ?? r.kiosk_state : "–" },
      { label: "Kiosk app", value: r.app_version ?? "–" },
      { label: "Settings", value: applied },
      { label: "Connected", value: yesNo(r.network?.socket_connected) },
      { label: "Screen", value: r.display ? [r.display.mode, r.display.monitors != null ? `${r.display.monitors} monitor${r.display.monitors === 1 ? "" : "s"}` : null].filter(Boolean).join(", ") || "–" : "–" },
    ],
    games: [
      { label: "Games found", value: r.games?.cached_count != null ? String(r.games.cached_count) : "–" },
      { label: "Last scan took", value: seconds(r.games?.last_scan_ms) },
      { label: "Last game opened in", value: seconds(r.games?.last_launch_ms) },
    ],
    launchers: (r.launchers ?? []).filter(l => l && l.key).map(l => ({
      key: l.key as string, label: launcherLabel(l.key as string), installed: l.installed, running: l.running, signedIn: l.signed_in, version: l.version ?? null,
    })),
  }
}

/** True once the PC's stored report answers the given request. */
export function reportAnswered(pc: Pick<PcHealth, "request_id"> | undefined, requestId: string): boolean {
  return !!pc && pc.request_id === requestId
}

export const DEFAULT_KIOSK_SETTINGS: KioskSettings = {
  screensaver: { enabled: false, idle_minutes: 5, style: "cafe_brand", message: "", show_booking_qr: true, image_urls: [] },
  launchers: { allowed: ["steam", "epic", "riot"], show_launcher_tiles: true, close_on_session_end: true, sign_out_on_session_end: false, keep_running_between_sessions: true },
  games: { cache_enabled: true, rescan_hours: 24, prewarm_launchers: true },
  switching: { transition_screen: true, launch_timeout_seconds: 90 },
  troubleshoot: { enabled: true, require_owner_pin: true },
  session_end: { mode: "auto_end", hold_minutes: 10 },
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
