"use client"
// Browser half of the scrambled API gateway.
//
// Every backend call goes to POST /api/g as ciphertext, so the Network tab shows
// neither the backend hosts nor which endpoint a click calls, nor any readable
// request or response. The key comes from an ECDH exchange between the build's
// public key and this tab's own key, and lives only in memory.
//
// This is obfuscation, not access control: the page itself holds the key, so a
// determined person can still read their own traffic. Real protection stays on the
// servers (signed tokens, permission checks, rate limits).
import {
  GATEWAY_VERSION, SALT_BYTES, concat, deriveKey, fromBase64, gzip, open, seal,
  type RequestHead, type ResponseHead,
} from "@/lib/gateway-wire"

export const API_GATEWAY = process.env.NEXT_PUBLIC_API_GATEWAY === "true"
const SERVICES = new Set(["dashboard", "login", "booking", "onboard", "user"])
const PREFIX = "/api/hfg/"
// Vercel refuses function bodies above 4.5 MB; larger uploads use the plain proxy (middleware.ts).
const MAX_SEALED_BODY = 4_000_000

type Session = { key: CryptoKey; hello: Uint8Array }
let session: Promise<Session> | null = null
let serverKey = process.env.NEXT_PUBLIC_GATEWAY_PUBLIC_KEY || ""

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

async function startSession(): Promise<Session> {
  const mine = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"])
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES))
  const key = await deriveKey(mine.privateKey, fromBase64(serverKey), salt)
  return { key, hello: concat(new Uint8Array(await crypto.subtle.exportKey("raw", mine.publicKey)), salt) }
}

function getSession() {
  if (!session) session = startSession().catch((error) => { session = null; throw error })
  return session
}

/** The body as bytes, plus the content type the browser would have set for it. */
async function readBody(body: BodyInit | null | undefined) {
  if (body == null) return { bytes: null, type: null, form: false }
  const wrapped = new Response(body)
  return { bytes: new Uint8Array(await wrapped.arrayBuffer()), type: wrapped.headers.get("content-type"), form: body instanceof FormData }
}

/** Send one backend call through the gateway and rebuild the Response. */
export async function gatewayFetch(url: string, init: RequestInit, send: typeof fetch): Promise<Response> {
  const parsed = pathOf(url)!
  const [service, ...rest] = parsed.pathname.slice(PREFIX.length).split("/")
  const headers: Record<string, string> = {}
  new Headers(init.headers || undefined).forEach((value, name) => { headers[name] = value })
  const { bytes, type, form } = await readBody(init.body)
  // Only the encoded form knows its boundary.
  if (type && (form || !headers["content-type"])) headers["content-type"] = type
  const method = (init.method || "GET").toUpperCase()
  if (bytes && bytes.length > MAX_SEALED_BODY) {
    return send(url, { method, headers, body: bytes as BodyInit, signal: init.signal, cache: "no-store" })
  }
  const head: RequestHead = {
    s: service, p: "/" + rest.join("/") + parsed.search, m: method, h: headers,
    z: typeof DecompressionStream !== "undefined", b: bytes !== null,
  }

  for (let attempt = 0; ; attempt += 1) {
    const { key, hello } = await getSession()
    const res = await send("/api/g", {
      method: "POST", cache: "no-store", headers: { "Content-Type": "application/octet-stream" },
      body: concat(hello, await seal(key, head, bytes || new Uint8Array())) as BodyInit, signal: init.signal,
    })
    if (res.status === 409 && attempt === 0) {
      // A new version went live and has another key. Nothing was forwarded, so resending is safe.
      serverKey = ((await res.json()) as { k: string }).k
      session = null
      continue
    }
    const box = res.ok ? new Uint8Array(await res.arrayBuffer()) : new Uint8Array()
    if (box[0] !== GATEWAY_VERSION) {
      return new Response(JSON.stringify({ error: "The connection failed. Please retry." }), {
        status: res.ok ? 502 : res.status, headers: { "Content-Type": "application/json" },
      })
    }
    const reply = await open<ResponseHead>(key, box.slice(1))
    const body = reply.head.z ? await gzip(reply.body, new DecompressionStream("gzip")) : reply.body
    const empty = reply.head.s === 204 || reply.head.s === 205 || reply.head.s === 304
    return new Response(empty ? null : (body as BodyInit), { status: reply.head.s, headers: reply.head.h })
  }
}
