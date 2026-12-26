// Low WhatsApp message alert shown in the bell. The booking service decides when it applies.
export const WHATSAPP_TOP_UP_HREF = "/account?section=notification-preferences&topup=1"
/** Sent after a top-up so the bell clears straight away. */
export const WHATSAPP_CREDITS_EVENT = "hash:whatsapp-credits-changed"

export interface WhatsAppLowNotification {
  kind: "whatsapp_low"
  notification_id: string
  level: "low" | "out"
  credits: number
  daysLeft: number | null
  packSize: number
  packPricePaise: number
}

export function whatsappLowNotice(alert: any): WhatsAppLowNotification | null {
  if (alert?.level !== "low" && alert?.level !== "out") return null
  return {
    kind: "whatsapp_low",
    notification_id: `whatsapp_${alert.level}_${alert.since}`,
    level: alert.level,
    credits: Number(alert.credits || 0),
    daysLeft: Number(alert.days_left) || null,
    packSize: Number(alert.pack_size || 0),
    packPricePaise: Number(alert.pack_price_paise || 0),
  }
}

export function whatsappLowText(notice: WhatsAppLowNotification) {
  if (notice.level === "out") return {
    title: "WhatsApp messages have run out",
    body: "Your gamers are not getting booking confirmations or reminders. They start again as soon as you top up.",
  }
  const pace = notice.daysLeft ? ` At your usual pace they last about ${notice.daysLeft} day${notice.daysLeft === 1 ? "" : "s"}.` : ""
  return {
    title: `Only ${notice.credits} WhatsApp message${notice.credits === 1 ? "" : "s"} left`,
    body: `When they run out, your gamers stop getting booking confirmations and reminders.${pace}`,
  }
}

export function whatsappPackLabel(notice: WhatsAppLowNotification) {
  if (!notice.packPricePaise || !notice.packSize) return "Top up"
  const price = (notice.packPricePaise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })
  return `Add ${notice.packSize.toLocaleString("en-IN")} messages · ₹${price}`
}
