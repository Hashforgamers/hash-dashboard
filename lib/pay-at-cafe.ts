// Pay at Cafe request rows: who, what, when and how long they have waited. Pure, unit-tested.

const PLACEHOLDER_NAMES = new Set(["", "unknown user", "unknown", "player", "guest", "user"])

/** A generated app handle ("tqhfk56zgb"), not a person's name. */
export function isHandle(name: string) {
  const v = name.trim()
  return !/\s/.test(v) && v.length >= 6 && /\d/.test(v) && /[a-z]/i.test(v)
}

export function maskPhone(phone?: string | null) {
  const digits = String(phone || "").replace(/\D/g, "")
  return digits.length >= 4 ? `•••• ${digits.slice(-4)}` : ""
}

function usable(v: string) {
  return !PLACEHOLDER_NAMES.has(v.toLowerCase()) && !/^#?\d+$/.test(v)
}

/**
 * Real name → gamer username → the profile name even when it looks like a handle
 * ("tqhfk56zgb", e.g. an Apple relay sign-up) → masked phone → "Guest".
 * Never a placeholder ("Unknown User") or a bare id.
 */
export function requestDisplayName(name?: string | null, phone?: string | null, gameUsername?: string | null) {
  const v = String(name || "").trim()
  const tag = String(gameUsername || "").trim()
  if (usable(v) && !isHandle(v)) return v
  if (usable(tag)) return tag
  if (usable(v)) return v
  return maskPhone(phone) || "Guest"
}

function to24(clock: string) {
  const m = clock.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([AP]M)?$/i)
  if (!m) return null
  let h = Number(m[1]) % 24
  if (m[3]) h = (h % 12) + (m[3].toUpperCase() === "PM" ? 12 : 0)
  return h * 60 + Number(m[2])
}

/** Start/end minutes of day from the additive 24h fields, else the legacy "05:00 PM - 06:00 PM". */
export function requestWindow(row: { time?: string; start_time_24?: string | null; end_time_24?: string | null }) {
  let start = row.start_time_24 ? to24(row.start_time_24) : null
  let end = row.end_time_24 ? to24(row.end_time_24) : null
  if ((start == null || end == null) && row.time && row.time.includes("-")) {
    const [a, b] = row.time.split("-")
    start = start ?? to24(a); end = end ?? to24(b)
  }
  if (start == null || end == null) return null
  const minutes = end > start ? end - start : end + 1440 - start
  return { start, end, minutes }
}

function clockParts(min: number) {
  const h = Math.floor(min / 60) % 24, m = min % 60
  return { text: `${h % 12 || 12}:${String(m).padStart(2, "0")}`, mer: h < 12 ? "AM" : "PM" }
}

export function rangeLabel(start: number, end: number) {
  const a = clockParts(start), b = clockParts(end)
  return a.mer === b.mer ? `${a.text}–${b.text} ${b.mer}` : `${a.text} ${a.mer}–${b.text} ${b.mer}`
}

export function shortDuration(minutes: number) {
  const h = Math.floor(minutes / 60), m = minutes % 60
  return h && m ? `${h}h ${m}m` : h ? `${h}h` : `${m}m`
}

function istDay(ms: number) { return new Date(ms + 330 * 60_000).toISOString().slice(0, 10) }

export function dayLabel(date: string | undefined, nowMs: number) {
  if (!date) return ""
  const d = date.slice(0, 10)
  if (d === istDay(nowMs)) return "Today"
  if (d === istDay(nowMs + 86_400_000)) return "Tomorrow"
  const parsed = new Date(`${d}T12:00:00+05:30`)
  return Number.isNaN(parsed.getTime()) ? d : parsed.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })
}

/** "Today 9:00–10:00 PM · 1h" */
export function whenLabel(row: { date?: string; time?: string; start_time_24?: string | null; end_time_24?: string | null }, nowMs: number) {
  const w = requestWindow(row)
  const day = dayLabel(row.date, nowMs)
  if (!w) return [day, row.time && row.time !== "N/A" ? row.time : ""].filter(Boolean).join(" ") || "Time unavailable"
  return `${day ? `${day} ` : ""}${rangeLabel(w.start, w.end)} · ${shortDuration(w.minutes)}`
}

/** Server stamps are UTC; a stamp without an offset is read as UTC. */
export function emittedMs(value?: string | null) {
  if (!value) return null
  const ms = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(value) ? value : `${value}Z`)
  return Number.isFinite(ms) ? ms : null
}

/** "waiting 3m"; stale (amber) from 5 minutes. */
export function waitingLabel(emitted: string | null | undefined, nowMs: number) {
  const ms = emittedMs(emitted)
  if (ms == null) return null
  const mins = Math.max(0, Math.floor((nowMs - ms) / 60_000))
  const text = mins < 1 ? "just now" : `waiting ${mins < 60 ? `${mins}m` : shortDuration(mins)}`
  return { text, stale: mins >= 5, minutes: mins }
}

export function newestFirst<T extends { emitted_at?: string | null; bookingId: number }>(rows: T[]) {
  return [...rows].sort((a, b) => (emittedMs(b.emitted_at) ?? 0) - (emittedMs(a.emitted_at) ?? 0) || b.bookingId - a.bookingId)
}

/** "05:00 PM - 07:00 PM" for the whole request window (what bookingWindowOf reads). */
export function requestTimeRange(row: { time?: string; start_time_24?: string | null; end_time_24?: string | null }) {
  const w = requestWindow(row)
  if (!w) return row.time || ""
  const f = (min: number) => { const h = Math.floor(min / 60) % 24, m = min % 60; return `${String(h % 12 || 12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}` }
  return `${f(w.start)} - ${f(w.end)}`
}
