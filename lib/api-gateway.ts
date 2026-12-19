"use client"
// Encrypted API gateway (NEXT_PUBLIC_API_GATEWAY=true).
//
// Every backend call goes to POST /api/g as AES-256-GCM ciphertext, so DevTools
// shows neither the backend hosts nor which endpoint a click calls, and request
// and response bodies are unreadable on the wire view. The key comes from an ECDH
// P-256 exchange with the server's static key (GET /api/g/hs) and this tab's own
// ephemeral key, derived with HKDF-SHA256, and lives only in memory.
//
// This is obfuscation, not access control: the browser holds the key, so a
// determined user can still read their own traffic. Real protection stays on the
// servers (signed tokens, permission and demo checks, rate limits).

export const API_GATEWAY = process.env.NEXT_PUBLIC_API_GATEWAY === "true"
const SERVICES = new Set(["dashboard", "login", "booking", "onboard", "user"])
const PREFIX = "/api/hfg/"
const INFO = new TextEncoder().encode("hfg-gateway-v1")

type Session = { key: CryptoKey; pub: string; salt: string }
let session: Promise<Session> | null = null

const b64 = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ""
  for (let i = 0; i < bytes.length; i += 1) s += String.fromCharCode(bytes[i])
  return btoa(s)
}
const unb64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

function pathOf(url: string) {
  try {
    return new URL(url, window.location.origin)
  } catch {
    return null
  }
}

/** True for a same-origin /api/hfg/<service>/... URL (the base URLs in gateway mode). */
export function isGatewayUrl(url: string) {
  if (!API_GATEWAY || typeof window === "undefined") return false
  const parsed = pathOf(url)
  if (!parsed || parsed.origin !== window.location.origin || !parsed.pathname.startsWith(PREFIX)) return false
  return SERVICES.has(parsed.pathname.slice(PREFIX.length).split("/")[0])
}

async function handshake(send: typeof fetch): Promise<Session> {
  const res = await send("/api/g/hs", { method: "GET", cache: "no-store" })
  if (!res.ok) throw new Error("Secure connection failed")
  const { pk } = (await res.json()) as { pk: string }
  const server = await crypto.subtle.importKey("raw", unb64(pk), { name: "ECDH", namedCurve: "P-256" }, false, [])
  const mine = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"])
  const shared = await crypto.subtle.deriveBits({ name: "ECDH", public: server }, mine.privateKey, 256)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const hkdf = await crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"])
  const key = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt, info: INFO }, hkdf,
    { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
  const pub = b64(await crypto.subtle.exportKey("raw", mine.publicKey))
  return { key, pub, salt: b64(salt) }
}

function getSession(send: typeof fetch) {
  if (!session) session = handshake(send).catch((error) => { session = null; throw error })
  return session
}

async function seal(key: CryptoKey, value: unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = new TextEncoder().encode(JSON.stringify(value))
  return { i: b64(iv), c: b64(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data)) }
}

async function open<T>(key: CryptoKey, box: { i: string; c: string }): Promise<T> {
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(box.i) }, key, unb64(box.c))
  return JSON.parse(new TextDecoder().decode(plain)) as T
}

type Reply = { status: number; headers: Record<string, string>; body: string; b64?: boolean }

async function bodyText(body: unknown): Promise<string | null> {
  if (body == null) return null
  if (typeof body === "string") return body
  if (body instanceof URLSearchParams) return body.toString()
  if (body instanceof Blob) return await body.text()
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) return new TextDecoder().decode(body as ArrayBuffer)
  // FormData and streams can't be sealed as text; the gateway refuses them.
  throw new Error("This upload can't be sent through the secure gateway.")
}

/** Send one backend call through the encrypted gateway and rebuild the Response. */
export async function gatewayFetch(url: string, init: RequestInit, send: typeof fetch, retried = false): Promise<Response> {
  const parsed = pathOf(url)!
  const [service, ...rest] = parsed.pathname.slice(PREFIX.length).split("/")
  const headers: Record<string, string> = {}
  new Headers(init.headers || undefined).forEach((value, name) => {
    if (name !== "cookie") headers[name] = value
  })
  const { key, pub, salt } = await getSession(send)
  const payload = {
    service, path: "/" + rest.join("/"), query: parsed.search, method: (init.method || "GET").toUpperCase(),
    headers, body: await bodyText(init.body), ts: Date.now(), n: b64(crypto.getRandomValues(new Uint8Array(12))),
  }
  const res = await send("/api/g", {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ v: 1, k: pub, s: salt, ...(await seal(key, payload)) }),
    signal: init.signal,
  })
  if (res.status === 409 && !retried) {
    // The server's key changed (redeploy): agree on a new one and resend once.
    session = null
    return gatewayFetch(url, init, send, true)
  }
  if (!res.ok) return new Response(JSON.stringify({ error: "Secure connection failed. Please retry." }), { status: 502, headers: { "Content-Type": "application/json" } })
  const reply = await open<Reply>(key, await res.json())
  const bytes = reply.b64 ? unb64(reply.body) : reply.body
  const empty = reply.status === 204 || reply.status === 304
  return new Response(empty ? null : bytes, { status: reply.status, headers: reply.headers })
}
