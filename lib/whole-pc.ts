/** "Whole PC" sessions: the gamer gets the Windows desktop instead of the Hash kiosk.
 * Server: hfg-dashboard-service app/services/pc_whole_session.py. */

export type WholePcState = "waiting" | "open" | "locking" | "done"
export type WholePcItem = {
  id: string; console_id: number; console_name: string | null; booking_ids: number[]; state: WholePcState
  note: string | null; requested_by: string | null; created_at: string | null; opened_at: string | null
}
export type WholePcOverview = { items: WholePcItem[]; pcs: { console_id: number; console_name: string; problem: string | null }[] }
export type WholePcResult = { items: WholePcItem[]; skipped: { console_id: number; console_name: string; reason: string }[] }
export type PcAccess = "kiosk" | "whole"

/** The hand-over staff care about on this PC: the current one, else one still locking. */
export function wholePcOn(overview: WholePcOverview | null, consoleId: number): WholePcItem | null {
  const items = (overview?.items || []).filter(i => i.console_id === consoleId)
  return items.find(i => i.state === "open" || i.state === "waiting") || items[0] || null
}

export function wholePcLabel(item: WholePcItem | null): string | null {
  if (!item) return null
  if (item.state === "waiting") return "Whole PC: waiting for the PC"
  if (item.state === "locking") return "Locking back to the kiosk"
  if (item.state === "open") return item.note ? "Whole PC: not unlocked" : "Whole PC"
  return null
}

/** Is the kiosk / whole PC question worth asking for these stations? Only when at least one is a gaming PC. */
export const asksPcAccess = (overview: WholePcOverview | null, consoleIds: number[]) =>
  !!overview && overview.pcs.some(p => consoleIds.includes(p.console_id))

/** Why these stations can't be given as a whole PC, one line each. */
export const wholePcProblems = (overview: WholePcOverview | null, consoleIds: number[]) =>
  (overview?.pcs || []).filter(p => consoleIds.includes(p.console_id) && p.problem).map(p => `${p.console_name}: ${p.problem}`)
