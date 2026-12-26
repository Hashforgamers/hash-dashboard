"use client"
import { useSyncExternalStore } from "react"

/**
 * View only: an owner or manager looks at the live dashboard while a staff member's
 * shift keeps running. ShiftContext turns it on and off for this browser tab.
 *
 * Every write goes through fetch or axios, so the guard sits there (lib/network-runtime.ts,
 * lib/tv-http.ts) instead of on each button. Anything not listed as a read is refused.
 * This protects against accidental changes; what a login may do is still decided by the servers.
 */
export const VIEW_ONLY_BLOCKED_EVENT = "hash:view-only-blocked"
export const VIEW_ONLY_MESSAGE = "You are in view only mode. Nothing was changed."

let active = false
const listeners = new Set<() => void>()

export function setViewOnly(next: boolean) {
  if (active === next) return
  active = next
  listeners.forEach((listener) => listener())
}
export const isViewOnly = () => active

export function useViewOnly() {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener) } }, isViewOnly, () => false)
}

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"])

// POSTs that only read, check or quote.
const READ_POST = [
  /\/getSlotsBatch\/vendor\/\d+$/,
  /\/desk-consoles\/\d+\/available$/,
  /\/flex-booking\/quote$/,
  /\/bookings\/pricing-preview$/,
  /\/memberships\/quote$/,
  /\/pass\/validate$/,
  /\/subscription\/preview$/,
  /\/whatsapp\/campaigns\/check$/,
  /\/whatsapp\/numbers$/,
]
// Signing in, switching user, renewing a token and logging out must keep working.
const SESSION_POST = [
  /\/api\/(?:login|validatePin|refresh-token|auth\/demo-login)$/,
  /\/access\/(?:unlock|session\/owner|session\/refresh)$/,
  /\/api\/cafe\/\d+\/logout$/,
  /\/api\/vendor\/events\/getJwt$/,
]
// The Shop sends reads and writes to one address; the operation is in the body.
const SHOP_READS = new Set(["products", "product", "cart.get", "addresses", "orders", "order"])

function pathOf(url: string) {
  return url.replace(/^[a-z]+:\/\/[^/]+/i, "").split(/[?#]/)[0].replace(/\/+$/, "")
}

function shopOp(body: unknown) {
  try { return String((typeof body === "string" ? JSON.parse(body) : body as { op?: string } | null)?.op ?? "") } catch { return "" }
}

export function isWriteRequest(method: string, url: string, body?: unknown) {
  const verb = method.toUpperCase()
  if (!WRITE_METHODS.has(verb)) return false
  if (verb !== "POST") return true
  const path = pathOf(url)
  if (path === "/api/shop") return !SHOP_READS.has(shopOp(body))
  return !READ_POST.some((rule) => rule.test(path)) && !SESSION_POST.some((rule) => rule.test(path))
}

/** The refusal to answer with, or null when the request may go out. */
export function viewOnlyRefusal(method: string, url: string, body?: unknown) {
  if (!active || !isWriteRequest(method, url, body)) return null
  // Tell the person only when they just clicked something, not for background calls.
  if (typeof window !== "undefined" && window.navigator?.userActivation?.isActive !== false) {
    window.dispatchEvent(new CustomEvent(VIEW_ONLY_BLOCKED_EVENT))
  }
  return { success: false, status: "error", code: "view_only", error: VIEW_ONLY_MESSAGE, message: VIEW_ONLY_MESSAGE }
}
