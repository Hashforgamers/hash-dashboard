"use client"

/**
 * Public demo mode (demo.hashforgamers.com), switched on by NEXT_PUBLIC_DEMO_MODE=true.
 *
 * - Login is one "Try Demo" button: POST /api/auth/demo-login, then /api/validatePin
 *   with the demo token and the demo owner PIN (0000).
 * - Every write (POST/PUT/PATCH/DELETE) is answered here from a sessionStorage overlay
 *   and never reaches a server (lib/network-runtime.ts). The backends refuse demo
 *   writes as well (403 {demo: true}).
 * - Staff created by the visitor and their PINs live only in sessionStorage
 *   (lib/access-api.ts).
 */

export const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === "true"
export const DEMO_OWNER_PIN = process.env.NEXT_PUBLIC_DEMO_OWNER_PIN || "0000"
export const PS_TV_DEMO_URL = "https://hash-ps-tv.vercel.app"
/** Cafe signup site, linked from the demo so visitors who like it can start. */
export const SIGNUP_URL = "https://onboard.hashforgamers.com"
export const DEMO_MESSAGE = "Demo mode: changes are not saved"

const OVERLAY_KEY = "hash_demo_overlay_v1"
const DEMO_TOKEN_KEY = "hash_demo_login_token"
const LOCAL_SIGNATURE = "demo_local"

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"])

// POSTs that only read or quote; hfg-booking's demo guard keeps the same list.
const READ_ONLY_POST = /(?:\/getSlotsBatch\/vendor\/\d+|\/flex-booking\/quote|\/bookings\/pricing-preview|\/memberships\/quote)(?:\?|$)/
// The two auth calls that start a demo session must reach hfg-login-service.
const DEMO_AUTH_CALL = /\/api\/(?:auth\/demo-login|validatePin)(?:\?|$)/

export function isDemoMode() {
  return DEMO_MODE
}

function pathOf(url: string) {
  try {
    return new URL(url, typeof window === "undefined" ? "http://localhost" : window.location.origin).pathname
  } catch {
    return url.split("?")[0]
  }
}

/** True when this request must be answered locally instead of being sent. */
export function shouldInterceptWrite(method: string, url: string) {
  if (!DEMO_MODE) return false
  if (!WRITE_METHODS.has(method.toUpperCase())) return false
  const path = pathOf(url)
  if (DEMO_AUTH_CALL.test(path)) return false
  if (method.toUpperCase() === "POST" && READ_ONLY_POST.test(path)) return false
  return true
}

type OverlayEntry = { id: string; method: string; path: string; body: unknown; at: string }

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback
  try {
    const raw = sessionStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function writeJson(key: string, value: unknown) {
  if (typeof window === "undefined") return
  try {
    sessionStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* sessionStorage full or blocked: the demo still answers, it just forgets. */
  }
}

export function demoOverlay(): OverlayEntry[] {
  return readJson<OverlayEntry[]>(OVERLAY_KEY, [])
}

function parseBody(body: unknown): unknown {
  if (body == null) return null
  if (typeof body === "string") {
    try {
      return JSON.parse(body)
    } catch {
      return body
    }
  }
  if (typeof FormData !== "undefined" && body instanceof FormData) {
    const out: Record<string, unknown> = {}
    body.forEach((value, key) => {
      out[key] = typeof value === "string" ? value : "[file]"
    })
    return out
  }
  if (typeof body === "object") return body
  return String(body)
}

let counter = 0
function localId() {
  counter += 1
  return Number(`9${Date.now() % 1_000_000}${counter % 10}`)
}

/** Records the write in sessionStorage and returns the JSON the UI gets back. */
export function recordDemoWrite(method: string, url: string, body: unknown) {
  const path = pathOf(url)
  const parsed = parseBody(body)
  const entries = demoOverlay()
  const id = localId()
  entries.push({ id: String(id), method: method.toUpperCase(), path, body: parsed, at: new Date().toISOString() })
  writeJson(OVERLAY_KEY, entries.slice(-200))
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("demo:write", { detail: { method, path } }))
  }
  const echo = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {}
  return {
    ...echo,
    id: (echo.id as number | undefined) ?? id,
    success: true,
    ok: true,
    status: "success",
    demo: true,
    message: DEMO_MESSAGE,
    data: { ...echo, id: (echo.id as number | undefined) ?? id },
  }
}

export function demoJsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json", "X-Demo-Mode": "1" },
  })
}

// ---------------------------------------------------------------- demo session

export function storeDemoLoginToken(token: string) {
  writeJson(DEMO_TOKEN_KEY, token)
}

export function demoLoginToken(): string | null {
  return readJson<string | null>(DEMO_TOKEN_KEY, null)
}

/** An unsigned token the browser makes for local staff sessions. Never sent as is. */
export function makeLocalToken(claims: Record<string, unknown>) {
  const encode = (obj: object) =>
    btoa(unescape(encodeURIComponent(JSON.stringify(obj)))).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_")
  const now = Math.floor(Date.now() / 1000)
  return `${encode({ alg: "none", typ: "JWT" })}.${encode({ iat: now, exp: now + 2 * 60 * 60, demo: true, ...claims })}.${LOCAL_SIGNATURE}`
}

export function isLocalDemoToken(token: string | null | undefined) {
  return !!token && token.endsWith(`.${LOCAL_SIGNATURE}`)
}

// ---------------------------------------------------------------- local staff

export type DemoStaff = {
  id: number
  vendor_id: number
  name: string
  phone?: string | null
  email?: string | null
  role: "manager" | "staff"
  is_active: boolean
  pin_code: string
  created_at: string
  updated_at: string
}

const staffKey = (vendorId: string | number) => `hash_demo_staff_v1:${vendorId}`
const matrixKey = (vendorId: string | number) => `hash_demo_roles_v1:${vendorId}`

export function demoStaff(vendorId: string | number): DemoStaff[] {
  return readJson<DemoStaff[]>(staffKey(vendorId), [])
}

export function saveDemoStaff(vendorId: string | number, staff: DemoStaff[]) {
  writeJson(staffKey(vendorId), staff)
}

export function demoRoleMatrix<T>(vendorId: string | number, fallback: T): T {
  return readJson<T>(matrixKey(vendorId), fallback)
}

export function saveDemoRoleMatrix(vendorId: string | number, matrix: unknown) {
  writeJson(matrixKey(vendorId), matrix)
}

export function clearDemoSession() {
  if (typeof window === "undefined") return
  for (const key of Object.keys(sessionStorage)) {
    if (key.startsWith("hash_demo_")) sessionStorage.removeItem(key)
  }
}

// Public demo: the demo cafes are real cafes, and one of them has a real Instagram
// account linked. Instagram and Meta ads calls never leave the browser in demo mode:
// they are answered as for a cafe with nothing connected.
const INSTAGRAM_PATH = /\/api\/vendors\/\d+\/instagram(\/.*)?$/

export function demoInstagramAnswer(url: string): { status: number; body: unknown } | null {
  if (!DEMO_MODE) return null
  const match = INSTAGRAM_PATH.exec(pathOf(url))
  if (!match) return null
  const rest = (match[1] || "").replace(/\/$/, "")
  if (rest === "") return { status: 200, body: { configured: true, connected: false, demo: true } }
  if (rest === "/ads") return { status: 200, body: { configured: true, connected: false, demo: true } }
  if (/^\/(ads\/)?connect(-url)?$/.test(rest)) {
    return { status: 403, body: { error: "Instagram can't be connected in the demo.", code: "demo_mode", demo: true } }
  }
  if (rest.startsWith("/ads")) return { status: 409, body: { error: "Connect Meta ads first.", code: "ads_not_connected", demo: true } }
  return { status: 409, body: { error: "Connect your Instagram account first.", code: "not_connected", demo: true } }
}
