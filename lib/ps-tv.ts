/** PS TV hub: Android TV console lock for PS5 / PS4 / Xbox stations, run from the desk like PC Kiosk.
 * Server: hfg-dashboard-service app/services/console_tv.py (+ console_tv_settings.py), routes under
 * /api/vendors/<id>/console-devices. Pure helpers live here so they can be unit tested. */

export type Role = "owner" | "manager" | "staff"
export type HubTab = "tvs" | "requests" | "activity" | "settings"
export type Tone = "ok" | "warn" | "bad" | "busy" | "off"

export type TvCommandType =
  | "LOCK" | "UNLOCK" | "HDMI_TEST"
  | "SHOW_MESSAGE" | "SET_VOLUME" | "CONSOLE_STANDBY" | "CONSOLE_WAKE" | "SCREEN_OFF" | "SCREEN_ON"
  | "RESTART_APP" | "REBOOT_TV" | "UPDATE_APP" | "SEND_REPORT"

export type TvSession = {
  sessionId: string; status: "ACTIVE" | "EXPIRING" | "EXPIRED" | "ENDED"; startedAt: string | null; expiresAt: string | null
  endedAt: string | null; serverTime: string; version: number; playAllowed: boolean; secondsRemaining: number; runtimeState: string
}
export type TvHeartbeat = {
  appVersion?: string; currentInput?: string; lockScreenVisible?: boolean; consolePower?: "ON" | "STANDBY" | "OFF" | "UNKNOWN"
  consoleName?: string; hdmiSignal?: boolean; screenOn?: boolean; volume?: number; muted?: boolean; settingsVersion?: number
  receivedAt?: string
  controllers?: { id: string; name: string; connection: "USB" | "BLUETOOTH"; batteryPercent: number | null }[]
}
/** An action the TV has not finished: waiting for the TV to come back, or running on it. */
export type TvAction = {
  commandId: string; commandType: TvCommandType; issuedAt: string; expiresAt: string
  waiting: boolean; waitsForIdle: boolean; received: boolean; progress: number | null; detail: string | null
}
export type TvReport = { id: string; createdAt: string; requested: boolean; report: Record<string, unknown>; log: string | null }
export type TvDevice = {
  deviceId: number; tvPlatform: string | null; tvManufacturer: string | null; tvModel: string | null; appVersion: string | null
  online: boolean; lastHeartbeatAt: string | null; heartbeat: TvHeartbeat | null
  controlCapabilities: Record<string, boolean>; capabilityVerification: Record<string, { status: string }>; pairedAt: string | null
}
export type TvDisplay = {
  controlStatus: string; lockState: "LOCKED" | "UNLOCKED" | "UNKNOWN"
  security: "SESSION_ACTIVE" | "SECURE" | "NOT_SECURE" | "MAINTENANCE"; securelyLocked: boolean; warning: string | null
  maintenance?: { active: boolean; until: string | null; by: string | null }
  lastCommand: null | { commandId: string; commandType: string; commandStatus: string; failureReason: string | null }
}
export type TvStation = {
  stationId: number; stationNumber: number; stationName: string; consoleType: string; hdmiInput: string | null
  linked: boolean; deviceKind: "PC_KIOSK" | "CONSOLE_TV" | null
  device: TvDevice | null; session: TvSession | null; display: TvDisplay | null
  /** Missing on a server older than the PS TV fleet update. */
  actions?: TvAction[]; issues?: { code: string; message: string }[]
  offlineReason?: { code: string; label: string } | null; ownSettings?: string[]
}
export type TvApp = {
  latestVersion: string | null; minVersion: string | null; downloadUrl: string | null; sha256: string | null; packageName: string
  notes?: string; publishedAt?: string | null; autoUpdate?: boolean; source?: "super_admin" | "settings" | null
}

function versionKey(value: string | null | undefined): number[] {
  const parts = String(value || "").split(/[.+-]/).map(p => (/^\d+$/.test(p) ? Number(p) : 0))
  return [...parts, 0, 0, 0, 0].slice(0, 4)
}

export function olderVersion(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false
  const x = versionKey(a), y = versionKey(b)
  for (let i = 0; i < 4; i++) if (x[i] !== y[i]) return x[i] < y[i]
  return false
}

/** "Update required" / "Update available" for one TV against the published release. */
export function appUpdateState(s: TvStation, app: TvApp | null | undefined): null | { tone: Tone; label: string } {
  const current = s.device?.heartbeat?.appVersion || s.device?.appVersion
  if (!app?.latestVersion || !current) return null
  if (olderVersion(current, app.minVersion)) return { tone: "bad", label: `Update required (${current} → ${app.latestVersion})` }
  if (olderVersion(current, app.latestVersion)) return { tone: "warn", label: `Update available: ${app.latestVersion}` }
  return null
}
export type TvFleet = {
  serverTime: string; stations: TvStation[]; offlineAfterSeconds: number; role?: Role
  features?: { psTvV2: boolean; fleet?: boolean }; queueable?: TvCommandType[]; commandTypes?: TvCommandType[]; commandCapability?: Record<string, string>
  commandRoles?: Record<string, Role>; app?: TvApp
}
export type TvEvent = {
  id: number; deviceId: number | null; stationId: number | null; stationName: string | null; consoleType: string | null
  direction: "out" | "in" | "admin" | "system"; type: string; actor: string | null; createdAt: string; payload: Record<string, unknown>
}

export const ROLE_RANK: Record<Role, number> = { staff: 1, manager: 2, owner: 3 }

export const COMMAND_LABELS: Record<TvCommandType, string> = {
  LOCK: "Lock", UNLOCK: "Unlock", HDMI_TEST: "Test HDMI switch", SHOW_MESSAGE: "Show a message", SET_VOLUME: "Set volume",
  CONSOLE_STANDBY: "Console to standby", CONSOLE_WAKE: "Wake console", SCREEN_OFF: "Turn screen off", SCREEN_ON: "Turn screen on",
  RESTART_APP: "Restart TV app", REBOOT_TV: "Restart TV", UPDATE_APP: "Update TV app",
  SEND_REPORT: "Get a TV report",
}

/** What staff see for each capability the TV can claim. */
export const CAPABILITY_LABELS: Record<string, string> = {
  switchToApp: "Open Hash app", switchToHdmi: "Switch to console", lockEnforcement: "Enforce lock",
  showMessage: "Messages", volumeControl: "Volume", consolePower: "Console power (HDMI-CEC)",
  screenPower: "Screen on/off", appRestart: "Restart app", tvReboot: "Restart TV", appUpdate: "App update",
  sendReport: "Send a report",
}

export const CONSOLE_STATIONS = (stations: TvStation[]) => stations.filter(s => s.consoleType !== "PC")
export const pairedTvs = (stations: TvStation[]) => stations.filter(s => s.deviceKind === "CONSOLE_TV" && s.device)

export function resolveTab(value: string | null | undefined): HubTab {
  return value === "requests" || value === "activity" || value === "settings" ? value : "tvs"
}

const playing = (s: TvStation) => !!s.session && (s.session.status === "ACTIVE" || s.session.status === "EXPIRING")

/** One status line per station, in floor language, most urgent first. */
export function tvStatus(s: TvStation): { tone: Tone; label: string } {
  if (s.deviceKind === "PC_KIOSK") return { tone: "off", label: "PC kiosk" }
  if (!s.device) return { tone: "off", label: "No TV paired" }
  if (!s.device.online) return { tone: "bad", label: playing(s) ? "TV offline during a session" : "TV offline" }
  if (s.display?.security === "MAINTENANCE") return { tone: "warn", label: "Unlocked for maintenance" }
  if (playing(s)) return s.session!.status === "EXPIRING" ? { tone: "warn", label: "Ending soon" } : { tone: "busy", label: "In session" }
  if (s.display?.security === "NOT_SECURE") return { tone: "warn", label: "Not securely locked" }
  return { tone: "ok", label: "Locked, ready" }
}

export function consolePowerLabel(beat: TvHeartbeat | null | undefined): string | null {
  const power = beat?.consolePower
  if (!power || power === "UNKNOWN") return null
  const name = beat?.consoleName || "Console"
  return power === "ON" ? `${name} on` : power === "STANDBY" ? `${name} in standby` : `${name} off`
}

/** Can this person send this command to this TV right now? Returns a reason when not. */
export function commandBlock(s: TvStation, type: TvCommandType, fleet: Pick<TvFleet, "role" | "commandCapability" | "commandRoles" | "features">): string | null {
  if (!s.device) return "No TV paired"
  const v2 = type === "SEND_REPORT" ? !!fleet.features?.fleet : !!fleet.features?.psTvV2
  const display = type === "LOCK" || type === "UNLOCK" || type === "HDMI_TEST"
  if (!display && !v2) return "Server update needed"
  const minimum = fleet.commandRoles?.[type]
  if (minimum && ROLE_RANK[fleet.role || "staff"] < ROLE_RANK[minimum]) return `Managers only`
  if (type === "UNLOCK" && !playing(s)) return "Needs a running paid session"
  if (!display) {
    const capability = fleet.commandCapability?.[type]
    if (capability && s.device.controlCapabilities?.[capability] !== true) return "This TV can't do this"
  }
  return null
}

/** A TV staff should walk over to, or that needs a manager. */
export const needsAttention = (s: TvStation) => !!s.device && !!s.issues?.length

/** What an unfinished action is doing, in one line. */
export function actionText(a: TvAction): string {
  const label = COMMAND_LABELS[a.commandType] || a.commandType
  if (a.waiting) return `${label}: waits until the TV is back${a.waitsForIdle ? " and nobody is playing" : ""}`
  if (a.progress != null) return `${label}: ${a.progress}%${a.detail ? `, ${a.detail}` : ""}`
  return `${label}: ${a.received ? "TV is working on it" : "sent to the TV"}`
}

export function canMaintain(s: TvStation, fleet: Pick<TvFleet, "role" | "features">): string | null {
  if (!s.device) return "No TV paired"
  if (!fleet.features?.psTvV2) return "Server update needed"
  if (ROLE_RANK[fleet.role || "staff"] < ROLE_RANK.manager) return "Managers only"
  if (playing(s)) return "A paid session is running"
  return null
}

export function minutesLeft(s: TvStation, now = Date.now()): number | null {
  if (!playing(s) || !s.session?.expiresAt) return null
  return Math.max(0, Math.ceil((new Date(s.session.expiresAt).getTime() - now) / 60000))
}

export function counts(stations: TvStation[]) {
  const tvs = pairedTvs(stations)
  return {
    paired: tvs.length,
    online: tvs.filter(s => s.device!.online).length,
    inSession: tvs.filter(playing).length,
    notSecure: tvs.filter(s => s.device!.online && !playing(s) && s.display?.security === "NOT_SECURE").length,
    offline: tvs.filter(s => !s.device!.online).length,
    unpaired: CONSOLE_STATIONS(stations).filter(s => !s.linked).length,
  }
}

const EVENT_LABELS: Record<string, string> = {
  "device.online": "TV came online", "device.socket_disconnected": "TV disconnected", "device.revoked": "TV unpaired",
  "device.reassigned": "TV moved to another station", "device.capabilities.reported": "TV reported what it can do",
  "device.capability.staff_verified": "Staff checked the TV", "device.control.received": "TV received a command",
  "device.control.stale_result": "Late answer ignored", "device.control.expired_result": "Answer came too late",
  "device.maintenance.started": "Maintenance unlock started", "device.maintenance.ended": "Maintenance unlock ended",
  "device.alert.created": "TV needs attention", "device.control.running": "TV started working on it",
  "device.goodbye": "TV said it is going offline", "device.report.received": "TV sent a report",
  "station.settings_updated": "Settings changed for this TV",
  "station.input_configured": "HDMI source changed", "settings.updated": "TV settings changed",
  "session.started": "Session started", "session.extended": "Session extended", "session.expiring": "Session ending soon",
  "session.expired": "Session time up", "session.ended": "Session ended",
}

/** Plain-language line for one activity row. */
export function describeEvent(e: TvEvent): string {
  const p = e.payload || {}
  const type = (p.commandType as TvCommandType | undefined)
  if (e.type === "device.command.requested" && type) {
    if (type === "UNLOCK" && (p.params as { maintenance?: boolean } | null)?.maintenance) return "Maintenance unlock sent"
    if (type === "SHOW_MESSAGE") return `Message sent: "${String((p.params as { text?: string } | null)?.text || "")}"`
    return `${COMMAND_LABELS[type] || type} sent`
  }
  if (e.type === "device.control.result" && type) {
    const status = String(p.status || "").toLowerCase()
    return `${COMMAND_LABELS[type] || type}: TV says ${status === "succeeded" ? "done" : status}${p.detail ? ` (${p.detail})` : ""}`
  }
  if (e.type === "device.command.cancelled" && type) return `${COMMAND_LABELS[type] || type} cancelled`
  if (e.type === "device.controller.connected" || e.type === "device.controller.disconnected")
    return `${String(p.name || "Controller")} ${e.type.endsWith("disconnected") ? "disconnected" : "connected"}`
  if (e.type.endsWith(".requested") && e.direction === "out") {
    const reason = p.reason ? ` (${String(p.reason).replaceAll("_", " ")})` : ""
    const label = e.type.replace("device.", "").replace(".requested", "").replaceAll("_", " ")
    return `${label.charAt(0).toUpperCase()}${label.slice(1)} sent to TV${reason}`
  }
  return EVENT_LABELS[e.type] || e.type
}

export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "never"
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000))
  if (seconds < 60) return "just now"
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`
  return `${Math.floor(seconds / 86400)} d ago`
}

/** Settings document as the server stores it (console_tv_settings.DEFAULTS). */
export type TvSettings = {
  lock_screen: { style: "cafe_brand" | "slideshow" | "clock"; message: string; show_booking_qr: boolean; show_rates: boolean; image_urls: string[] }
  warnings: { minutes_before_end: number[]; overlay: boolean; sound: boolean }
  session_end: { console_action: "none" | "standby"; show_extend_qr: boolean; review_url?: string; staff_card?: boolean; /** Missing on a server older than the PC parity update. */ hold_open?: boolean }
  idle: { screen_off_minutes: number; console_standby_minutes: number }
  volume: { lock_screen_level: number; max_level: number }
  maintenance: { default_minutes: number; max_minutes: number }
  staff_menu: { enabled: boolean }
  /** Missing on a server older than the Arena TV update. */
  display?: { language: "en" | "hi" }
  /** Missing on a server older than the PS TV fleet update. */
  alerts?: { controller: boolean; console_no_picture: boolean; console_on_minutes: number }
}

/** Flat "section.key" values, the shape the one-TV dialog edits. */
export type OwnSettings = Record<string, unknown>
export type StationSettings = { cafe: TvSettings; stations: Record<string, { overrides: Record<string, Record<string, unknown>> }> }

export function flattenOverrides(overrides: Record<string, Record<string, unknown>> | undefined): OwnSettings {
  const flat: OwnSettings = {}
  for (const [section, fields] of Object.entries(overrides || {})) for (const [key, value] of Object.entries(fields)) flat[`${section}.${key}`] = value
  return flat
}

/** Body for PUT station-settings: what to set, and what goes back to the cafe setting. */
export function ownSettingsChange(before: OwnSettings, after: OwnSettings) {
  const set: Record<string, Record<string, unknown>> = {}
  for (const [name, value] of Object.entries(after)) {
    if (JSON.stringify(value) === JSON.stringify(before[name])) continue
    const [section, key] = name.split(".")
    ;(set[section] ||= {})[key] = value
  }
  const clear = Object.keys(before).filter(name => !(name in after))
  return { set, clear, dirty: Object.keys(set).length > 0 || clear.length > 0 }
}

/** Only the sections and keys that changed, for a partial PUT. */
export function settingsPatch(before: TvSettings, after: TvSettings): Partial<Record<keyof TvSettings, Record<string, unknown>>> {
  const patch: Partial<Record<keyof TvSettings, Record<string, unknown>>> = {}
  for (const section of Object.keys(after) as (keyof TvSettings)[]) {
    const a = after[section] as Record<string, unknown>, b = (before[section] || {}) as Record<string, unknown>
    for (const key of Object.keys(a)) {
      if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) (patch[section] ||= {})[key] = a[key]
    }
  }
  return patch
}

export function parseWarnMinutes(text: string): number[] | null {
  const parts = text.split(/[ ,]+/).filter(Boolean)
  if (parts.length > 4) return null
  const values = parts.map(Number)
  if (values.some(v => !Number.isInteger(v) || v < 1 || v > 30)) return null
  return Array.from(new Set(values)).sort((a, b) => b - a)
}

const ERRORS: Record<string, string> = {
  capability_not_supported: "This TV says it can't do that.",
  role_not_allowed: "Only a manager or the owner can do that.",
  session_not_authorized: "There is no paid session on this station, so the TV cannot be sent back to the console.",
  session_running: "A paid session is running on this station.",
  invalid_maintenance_minutes: "Pick a shorter maintenance time.",
  tv_app_release_not_configured: "No TV app release is set up on the server yet.",
  ps_tv_migration_required: "PS TV needs a server update first.",
  console_tv_migration_required: "Console lock is not enabled on the server yet.",
  invalid_message_text: "Type a message of up to 200 characters.",
  end_session_first: "End the running session on this station first.",
  device_not_found: "That TV is no longer paired.",
  arena_tv_migration_required: "Requests from TVs need a server update first.",
  invalid_review_url: "The review link must start with https://",
  alert_not_found: "That alert is gone. Reload the page.",
  help_request_not_found: "That request is gone. Reload the page.",
  invalid_status_change: "Someone already moved this order. Check its status.",
  order_already_billed: "This food is already on the bill. Use Return items on the bill to take it off.",
  billing_in_progress: "This order is being added to the bill. Wait a moment.",
  price_changed: "The menu price changed after this order. Collect it at the desk, or cancel it.",
  ps_tv_fleet_migration_required: "This needs a server update first.",
  command_already_finished: "Too late to cancel: the TV already finished this.",
  command_not_found: "That action is gone. Reload the page.",
  rate_limited: "Too many attempts. Wait a minute and try again.",
}

export function errorText(error: unknown): string {
  const data = (error as { response?: { data?: { code?: string; message?: string; error?: string; reason?: string | null } } })?.response?.data
  if (data?.code === "billing_refused") return data.reason ? `The bill refused this order: ${data.reason}` : "The bill refused this order."
  return (data?.code && ERRORS[data.code]) || data?.message || data?.error || "Request failed"
}
