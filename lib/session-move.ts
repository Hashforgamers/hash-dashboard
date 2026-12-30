/** Moving a gamer who is playing to another PC. Same session: time left and bill stay.
 * Server: hfg-dashboard-service app/services/session_move.py. */
import type { Station } from "./station-map"

export type MoveOption = { console_id: number; console_name: string; problem: string | null }
export type MoveOptions = { console_id: number; items: MoveOption[] }
export type MoveResult = { from_console_id: number; to_console_id: number; console_name: string; booking_ids: number[] }
export type MovePc = { id: number; code: string; problem: string | null }

export const sessionMoveUrl = (vendorId: number | string, consoleId: number) => `/${vendorId}/session-moves/${consoleId}`

/** Only a PC with someone playing on it. Consoles have no kiosk that can hand the session over. */
export const canMoveSession = (station: Pick<Station, "type" | "bookingId" | "qrSessionId"> | undefined, live: boolean) =>
  !!station && live && station.type === "pc" && !!(station.bookingId || station.qrSessionId)

/** PCs that can take the session first, then the rest with their reason; both by station name. */
export function movePcs(options: MoveOptions, codes: Map<number, string>): MovePc[] {
  return options.items
    .map(i => ({ id: i.console_id, code: codes.get(i.console_id) || i.console_name, problem: i.problem }))
    .sort((a, b) => Number(!!a.problem) - Number(!!b.problem) || a.code.localeCompare(b.code, "en", { numeric: true }))
}
