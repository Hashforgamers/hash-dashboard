// End session bill: amounts shown exactly as recorded, plus the session strip. Pure, unit-tested.

/** Rupees to paise without float drift (166.04 → 16604). */
export const toPaise = (rupees: number) => Math.round(Number(rupees || 0) * 100)

/**
 * One formatter for every amount on a bill. Charges are recorded in paise, so when any
 * line has paise the whole bill shows 2 decimals (₹100.00 / ₹166.04); a bill of whole
 * rupees stays whole (₹100 / ₹166). Display never rounds away paise that are charged.
 */
export function billFormatter(amounts: number[]) {
  const withPaise = amounts.some(a => toPaise(a) % 100 !== 0)
  return (value: number) => {
    const p = Math.abs(toPaise(value))
    const text = withPaise
      ? (p / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : Math.round(p / 100).toLocaleString("en-IN")
    return `${value < 0 && p ? "−" : ""}₹${text}`
  }
}

/** Booked vs extra for the strip: minutes and the booked share of the bar. */
export function sessionStrip(bookedMinutes: number, playedMinutes: number) {
  const booked = Math.max(0, Math.round(bookedMinutes || 0))
  const played = Math.max(0, Math.round(playedMinutes || 0))
  const extra = Math.max(0, played - booked)
  const span = Math.max(booked, played, 1)
  return { booked, played, extra, unused: Math.max(0, booked - played), bookedPct: Math.round((Math.min(booked, played || booked) / span) * 100), extraPct: Math.round((extra / span) * 100) }
}

/** "Collect ₹166.04 & end" / "End session" when nothing is due. */
export function collectLabel(payable: number, method: string, fmt: (v: number) => string) {
  if (toPaise(payable) <= 0) return "End session"
  if (method === "credit") return `Add ${fmt(payable)} to credit & end`
  if (method === "upi_qr") return `Show QR for ${fmt(payable)}`
  return `Collect ${fmt(payable)} & end`
}

/** Unreported PC play is charged by default whenever there is some; staff may skip it. */
export function chargeUnmetered(offline: { extra_paise?: number } | null | undefined, skipped: boolean) {
  return !!offline && !skipped
}

/** PC extra time to collect, in paise: metered amount plus unreported play when charged. */
export function kioskDueWithUnmetered(meteredPaise: number, offline: { extra_paise?: number } | null | undefined, charge: boolean) {
  return Math.round(Number(meteredPaise || 0)) + (charge && offline ? Math.round(Number(offline.extra_paise || 0)) : 0)
}

/**
 * Long overtime (server flags 3h+ as needs_end_time). Staff confirm by choosing when play
 * ended: "Now" is a valid answer, and pressing Collect with Now selected is the
 * confirmation the server asks for (confirm_full_overtime). Only "Other" without a time
 * blocks, and the reason is shown next to the button.
 */
export function longOvertimeState(input: { needsEndTime: boolean; endKey: string; playedUntil: string; extraMinutes: number; amount: number; fmt: (v: number) => string; duration: (m: number) => string }) {
  const { needsEndTime, endKey, playedUntil, extraMinutes, amount, fmt, duration } = input
  if (!needsEndTime) return { long: false, confirmFull: false, blocker: "", note: "" }
  const blocker = endKey === "other" && !playedUntil ? "Pick when play ended, or choose Now." : ""
  return {
    long: true,
    confirmFull: !playedUntil && !blocker,
    blocker,
    note: `Long overtime: ${duration(extraMinutes)} extra · ${fmt(amount)}. Confirm the player played until now, or pick when they stopped.`,
  }
}

/**
 * "Round off": a few extra minutes staff may leave uncharged, up to the cafe's own limit
 * (Settings > Session Timing). Whole minutes as the bill shows them, like the servers check it.
 */
export function canRoundOff(limitMinutes: number | null | undefined, extraSeconds: number, amount: number) {
  const limit = Number(limitMinutes || 0)
  return limit > 0 && amount > 0 && extraSeconds > 0 && Math.floor((Math.floor(extraSeconds) + 30) / 60) <= limit
}
