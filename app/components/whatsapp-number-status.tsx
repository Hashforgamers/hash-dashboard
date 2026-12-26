"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { BOOKING_URL } from "@/src/config/env"
import { creditAuthHeaders } from "@/lib/credit-auth"
import { Switch } from "@/components/ui/switch"
import { normalizePhone } from "@/lib/phone"
import { cn } from "@/lib/utils"

export type NumberStatus = "valid" | "unreachable" | "invalid" | "stopped" | "unknown"

const LOOKS: Record<NumberStatus, { label: string; hint: string; tone: string }> = {
  valid: { label: "On WhatsApp", hint: "A WhatsApp message reached this number.", tone: "bg-emerald-500/15 text-emerald-300" },
  unreachable: { label: "Not on WhatsApp", hint: "WhatsApp could not deliver to this number, so nothing more is sent to it.", tone: "bg-red-500/15 text-red-300" },
  invalid: { label: "Wrong number", hint: "This is not a valid mobile number, so nothing is sent.", tone: "bg-red-500/15 text-red-300" },
  stopped: { label: "Stopped", hint: "This gamer stopped messages. They can send START to the Hash number to get them again.", tone: "bg-amber-500/15 text-amber-300" },
  unknown: { label: "Not checked yet", hint: "WhatsApp only tells us after the first message.", tone: "bg-white/5 text-muted-foreground" },
}

const LIMIT = 5000
type Blocked = "setup" | "switched_off" | "no_messages" | "unavailable"
type Lookup = { numbers: Record<string, NumberStatus>; blocked: Blocked | null }
const EMPTY: Lookup = { numbers: {}, blocked: null }
const BLOCKED: Record<Blocked, string> = {
  setup: "Hash is still setting up WhatsApp, so nothing is sent yet.",
  switched_off: "Your cafe has booking confirmations switched off in My Account → Notification Preferences.",
  no_messages: "Your cafe has no WhatsApp messages left. Add more in My Account → Notification Preferences.",
  unavailable: "Could not check WhatsApp just now. It is still sent if your cafe has messages left.",
}

/** Status per phone number, exactly as written in the gamers list. Empty while loading or not allowed. */
export function useNumberStatus(vendorId: number | null, phones: string[], enabled: boolean) {
  const [data, setData] = useState<Lookup>(EMPTY)
  // The list refreshes every minute, so key the lookup on the numbers themselves.
  const key = JSON.stringify([...new Set(phones)].slice(0, LIMIT))
  const load = useCallback(async (): Promise<Lookup> => {
    if (!vendorId || !enabled) return EMPTY
    const response = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/whatsapp/numbers`, {
      method: "POST", cache: "no-store", headers: creditAuthHeaders(), body: `{"phones":${key}}`,
    })
    if (!response.ok) return { numbers: {}, blocked: "unavailable" }
    const body = await response.json()
    const blocked = body.confirmations ? null : body.confirmations_blocked in BLOCKED ? body.confirmations_blocked : "unavailable"
    return { numbers: body.numbers || {}, blocked }
  }, [vendorId, enabled, key])
  const refresh = useMemo(() => () => { void load().then(setData).catch(() => undefined) }, [load])
  useEffect(() => {
    let alive = true
    load().catch((): Lookup => ({ numbers: {}, blocked: "unavailable" })).then(value => { if (alive) setData(value) })
    return () => { alive = false }
  }, [load])
  return { ...data, refresh }
}

export function NumberStatusBadge({ status }: { status?: NumberStatus }) {
  const look = status && LOOKS[status]
  if (!look) return null
  return <span title={look.hint} className={cn("inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs", look.tone)}>{look.label}</span>
}

/** Booking form switch. Always visible, and says why when a confirmation cannot be sent. */
export function WhatsAppConfirmationSwitch({ vendorId, phone, checked, onChange, disabled }: {
  vendorId: number | null; phone: string; checked: boolean; onChange: (value: boolean) => void; disabled?: boolean
}) {
  const number = normalizePhone(phone)
  const { numbers, blocked } = useNumberStatus(vendorId, number ? [number] : [], true)
  const status = number ? numbers[number] : undefined
  // A failed check does not stop the message, so staff must still be able to turn it off.
  const unchecked = blocked === "unavailable" && Boolean(number)
  const reason = blocked && blocked !== "unavailable" ? BLOCKED[blocked]
    : !number ? "Enter the gamer's mobile number to send it."
    : status === "unreachable" || status === "invalid" || status === "stopped" ? "No WhatsApp message will be sent for this booking."
    : ""
  return (
    <label className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-xs">
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-2 font-semibold text-foreground">Send confirmation on WhatsApp<NumberStatusBadge status={status} /></span>
        <span className="block text-muted-foreground">
          {reason || (!checked ? "No confirmation or reminder for this booking." : unchecked ? BLOCKED.unavailable : "Uses 1 message. A reminder follows if your cafe sends them.")}
        </span>
      </span>
      <Switch checked={checked && !reason} disabled={disabled || Boolean(reason)} onCheckedChange={onChange} aria-label="Send confirmation on WhatsApp" />
    </label>
  )
}
