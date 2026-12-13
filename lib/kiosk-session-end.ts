// Ending a self-QR / kiosk session (cafe wallet, kid account, owner credit) from
// the station floor. These sessions have no booking row, so they end through
// the cafe session API: POST /cafe/<vendor>/sessions/<id>/end, then
// /settle for anything still due. Import-free (the node tests load it alone).

export type KioskCollectMethod = "cash" | "cafe_upi"

export type KioskSessionSnapshot = {
  id: string
  kind?: string
  state?: string
  gamer_name?: string
  started_at?: string | null
  ends_at?: string | null
  payment_due?: number | null // paise
  billing?: string // "metered_extension" when the PC runtime meters it
  kid_credit?: { open_paise: number; over_limit: boolean } | null // kid account: due is on Gamer credit
}

export const KIOSK_METHOD_LABEL: Record<KioskCollectMethod, string> = { cash: "Cash", cafe_upi: "UPI" }

export const duePaise = (snap: Pick<KioskSessionSnapshot, "payment_due"> | null | undefined): number => {
  const n = Number(snap?.payment_due ?? 0)
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0
}

/**
 * What to do once the session has ended. Staff only confirm money they saw:
 * collect straight away only when the final due is the amount shown on the
 * button; a different final amount is shown again before anything is recorded.
 */
export function afterEnd(shownPaise: number, finalPaise: number, method: KioskCollectMethod | null): "done" | "settle" | "confirm" {
  if (finalPaise <= 0) return "done"
  if (!method) return "done" // "collect later": the due stays on the gamer's tab / Live sessions
  return finalPaise === shownPaise ? "settle" : "confirm"
}

export const settleKey = (sessionId: string, method: KioskCollectMethod | "waiver", paise: number) =>
  `floor-kiosk-settle-${sessionId}-${method}-${paise}`

export const sessionKindLabel = (kind: unknown): string =>
  kind === "owner_credit" ? "Owner-approved credit" : kind === "wallet" ? "Cafe wallet" : "Kiosk session"
