// Session Timing settings: direct links and the plain-words preview shown at check-in.
// Pure helpers with no imports (the node tests load lib files on their own).

export type SessionTimingSetting = "custom-start" | "shortest-session" | "duration-step" | "slot-overlap" | "late-arrival" | "closing-time" | "ending-early" | "extra-time" | "round-off"

/** Link that opens Settings on one Session Timing setting and highlights it. */
export const sessionTimingHref = (setting: SessionTimingSetting) => `/account?section=session-timing&setting=${setting}`

const duration = (minutes: number) => {
  const h = Math.floor(minutes / 60), m = minutes % 60
  return [h ? `${h}h` : "", m || !h ? `${m}m` : ""].filter(Boolean).join(" ")
}

/**
 * What a late check-in will get, or null when the gamer is on time or the
 * booking is over. The server has the last word: with full time, the next
 * booking on the station, a full slot or closing time can end it sooner.
 */
export function lateCheckInNote(
  start: number, end: number, now: number,
  settings: { flex_enabled: boolean; late_arrival_policy: string },
  clock: (ms: number) => string,
): string | null {
  const late = Math.floor((now - start) / 60_000)
  if (late < 1 || now >= end) return null
  const prefix = `${duration(late)} late.`
  if (settings.flex_enabled && settings.late_arrival_policy === "shift_if_free") {
    return `${prefix} Plays the full ${duration(Math.round((end - start) / 60_000))}, until ${clock(end + late * 60_000)}, or less if the station or slot is taken or the cafe closes.`
  }
  return `${prefix} Plays ${duration(Math.ceil((end - now) / 60_000))}, until the booked end at ${clock(end)}.`
}
