/** What the cafe's TVs ask of the desk: help requests, food orders and health alerts.
 * Server: hfg-dashboard-service app/services/arena_tv_requests.py and arena_tv_alerts.py. */

export type TvStationRef = { stationId: number; stationNumber: number | null; stationName: string }
export type HelpRequest = {
  id: string; type: "HELP" | "CONTROLLER" | "FOOD" | "OTHER"; note: string | null; status: "OPEN" | "ACKNOWLEDGED" | "RESOLVED"
  station: TvStationRef; createdAt: string; acknowledgedAt: string | null; resolvedAt: string | null
}
export type OrderStatus = "NEW" | "ACCEPTED" | "PREPARING" | "READY" | "DELIVERED" | "CANCELLED"
export type OrderBilling = "NOT_BILLED" | "BILLING" | "BILLED" | "CHECK_BILL" | "COLLECT_AT_DESK"
export type TvOrder = {
  id: string; status: OrderStatus; billing: OrderBilling; bookingId: number | null; total: number; note: string | null
  items: { itemId: number; name: string; qty: number; unitPrice: number; lineTotal: number }[]
  station: TvStationRef; createdAt: string
}
export type TvAlert = {
  id: string; type: "OFFLINE_DURING_SESSION" | "INPUT_SWITCH_FAILED" | "PERMISSION_MISSING" | "NOT_LOCKED_AFTER_SESSION"
    | "CONTROLLER_DISCONNECTED" | "CONSOLE_NO_PICTURE" | "CONSOLE_ON_UNPAID"
  title: string; detail: string | null; status: "OPEN" | "RESOLVED"; station: TvStationRef; createdAt: string
}

/** Every dashboard socket event that changes this list. */
export const DESK_EVENTS = ["help_request.created", "help_request.updated", "order.created", "order.updated", "tv.alert.created", "tv.alert.resolved"]

export const HELP_LABELS: Record<HelpRequest["type"], string> = {
  HELP: "Needs help", CONTROLLER: "Controller problem", FOOD: "Wants to order food", OTHER: "Something else",
}

export const ORDER_LABELS: Record<OrderStatus, string> = {
  NEW: "New", ACCEPTED: "Accepted", PREPARING: "Preparing", READY: "Ready", DELIVERED: "Delivered", CANCELLED: "Cancelled",
}

/** Where the money is, in the words staff act on. */
export function billingText(order: Pick<TvOrder, "billing" | "bookingId">): { text: string; tone: "ok" | "warn" | "off" } {
  switch (order.billing) {
    case "BILLED": return { text: `Added to bill #${order.bookingId}`, tone: "ok" }
    case "COLLECT_AT_DESK": return { text: "Collect payment at the desk", tone: "warn" }
    case "CHECK_BILL": return { text: `Check bill #${order.bookingId}: we could not confirm the food was added`, tone: "warn" }
    case "BILLING": return { text: "Adding to the bill", tone: "off" }
    default: return { text: `Goes on bill #${order.bookingId} when accepted`, tone: "off" }
  }
}

const NEXT: Partial<Record<OrderStatus, { status: OrderStatus; label: string }>> = {
  NEW: { status: "ACCEPTED", label: "Accept" }, ACCEPTED: { status: "PREPARING", label: "Preparing" },
  PREPARING: { status: "READY", label: "Ready" }, READY: { status: "DELIVERED", label: "Delivered" },
}
export const nextStep = (order: Pick<TvOrder, "status">) => NEXT[order.status] || null

/** Food already on a bill is taken off with that bill's own Return items. */
export const canCancel = (order: Pick<TvOrder, "status" | "billing">) =>
  !["DELIVERED", "CANCELLED"].includes(order.status) && !["BILLED", "CHECK_BILL", "BILLING"].includes(order.billing)

/** The corner message shown on any dashboard page, or null when the event needs no attention. */
export function deskNotice(event: string, payload: unknown): { title: string; detail: string; urgent: boolean } | null {
  const data = (payload || {}) as { request?: HelpRequest; order?: TvOrder; alert?: TvAlert }
  if (event === "help_request.created" && data.request)
    return { title: `${data.request.station.stationName}: ${HELP_LABELS[data.request.type] || "Needs help"}`, detail: data.request.note || "Asked from the TV", urgent: true }
  if (event === "order.created" && data.order)
    return { title: `${data.order.station.stationName}: food order ₹${data.order.total}`, detail: data.order.items.map(i => `${i.qty} × ${i.name}`).join(", "), urgent: true }
  const pad = payload as { station?: TvStationRef; name?: string; connected?: boolean } | null
  // Unplugging also opens an alert when it matters, so only plugging in is announced from here.
  if (event === "tv.controller.changed" && pad?.station && pad.connected)
    return { title: `${pad.station.stationName}: ${pad.name || "Controller"} connected`, detail: "", urgent: false }
  if (event === "tv.alert.created" && data.alert)
    return { title: `${data.alert.station.stationName}: ${data.alert.title}`, detail: data.alert.detail || "", urgent: false }
  return null
}
