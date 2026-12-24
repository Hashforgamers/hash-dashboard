/** A session is running but its PC may still show the lock screen.
 * Server: hfg-dashboard-service app/services/pc_session_start.py. */

export type PcStartState = "playing" | "starting" | "locked" | "offline" | "unlinked" | "unknown"
export type PcStart = { console_id: number; console_name: string; booking_id: number; state: PcStartState }
export type PcStarts = { items: PcStart[] }
export type PcStartResult = { console_id: number; console_name: string; booking_id: number; online: boolean }

/** What to tell staff about this PC, or null when it is playing (or still starting) and there is nothing to do. */
export function pcStartNotice(starts: PcStarts | null, consoleId: number): { name: string; text: string; urgent: boolean; canStart: boolean } | null {
  const pc = starts?.items.find(i => i.console_id === consoleId)
  if (!pc) return null
  if (pc.state === "locked") return { name: pc.console_name, text: "PC is still locked", urgent: true, canStart: true }
  if (pc.state === "offline") return { name: pc.console_name, text: "PC is offline", urgent: true, canStart: true }
  if (pc.state === "unlinked") return { name: pc.console_name, text: "PC is not linked to the kiosk", urgent: true, canStart: false }
  // An older kiosk app doesn't say what is on its screen, so offer the start without claiming a problem.
  if (pc.state === "unknown") return { name: pc.console_name, text: "PC still locked?", urgent: false, canStart: true }
  return null
}

/** The stations one session runs on: every PC of a squad, else its own console. */
export function sessionConsoleIds(booking: { consoleId?: unknown; squadDetails?: { assigned_console_ids?: unknown } | null }): number[] {
  const squad = booking.squadDetails?.assigned_console_ids
  const ids = (Array.isArray(squad) && squad.length ? squad : [booking.consoleId]).map(Number)
  return ids.filter((id, i) => Number.isInteger(id) && id > 0 && ids.indexOf(id) === i)
}
