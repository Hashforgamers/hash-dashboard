import { NextRequest, NextResponse } from "next/server"
import {
  GATEWAY_VERSION, IV_BYTES, PUBLIC_KEY_BYTES, SALT_BYTES, deriveKey, fromBase64, gzip, open, seal, concat,
  type RequestHead, type ResponseHead,
} from "@/lib/gateway-wire"

// Server half of the scrambled API gateway (see lib/api-gateway.ts). It runs close to
// the visitor. The answer starts at once and is filled in when the backend replies, so
// a slow backend is not cut off by the limit on the first byte.
export const runtime = "edge"
export const dynamic = "force-dynamic"

const SERVICES: Record<string, string | undefined> = {
  dashboard: process.env.GATEWAY_DASHBOARD_URL || process.env.NEXT_PUBLIC_DASHBOARD_URL,
  login: process.env.GATEWAY_LOGIN_URL || process.env.NEXT_PUBLIC_LOGIN_URL,
  booking: process.env.GATEWAY_BOOKING_URL || process.env.NEXT_PUBLIC_BOOKING_URL,
  onboard: process.env.GATEWAY_VENDOR_ONBOARD_URL || process.env.NEXT_PUBLIC_VENDOR_ONBOARD,
  user: process.env.GATEWAY_USER_ONBOARD_URL || process.env.NEXT_PUBLIC_USER_ONBOARD,
}
const DROP = new Set(["cookie", "host", "content-length", "connection", "origin", "referer",
  "x-hash-proxy-secret", "x-hash-client-ip", "x-forwarded-for", "x-real-ip", "accept-encoding"])
const KEEP_RESPONSE = ["content-type", "retry-after", "x-demo-mode", "x-captured-at", "content-disposition", "cache-control"]
const METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"])
const PREFIX_BYTES = PUBLIC_KEY_BYTES + SALT_BYTES

let privateKey: Promise<CryptoKey> | null = null
function serverKey() {
  privateKey ||= crypto.subtle.importKey("pkcs8", fromBase64(process.env.GATEWAY_BUILD_KEY || ""),
    { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"])
  return privateKey
}

/** The backend address, or null when the call may not be forwarded. */
function targetOf(head: RequestHead) {
  const base = SERVICES[head.s]?.replace(/\/+$/, "")
  if (!base || !METHODS.has(head.m) || !head.p.startsWith("/")) return null
  const target = new URL(base + head.p)
  return target.origin === new URL(base).origin ? target : null
}

async function forward(req: NextRequest, target: URL, head: RequestHead, body: Uint8Array) {
  const headers = new Headers()
  for (const [name, value] of Object.entries(head.h)) if (!DROP.has(name.toLowerCase())) headers.set(name, value)
  // The demo guard checks the caller's site. GATEWAY_FORWARD_ORIGIN pins it for local tests.
  headers.set("origin", process.env.GATEWAY_FORWARD_ORIGIN || req.headers.get("origin") || req.nextUrl.origin)
  const secret = process.env.DEMO_PROXY_SECRET
  if (secret) {
    headers.set("x-hash-proxy-secret", secret)
    headers.set("x-hash-client-ip", req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "")
  }
  const answer: ResponseHead = { s: 502, h: { "content-type": "application/json" }, z: false }
  let bytes: Uint8Array
  try {
    const upstream = await fetch(target, {
      method: head.m, headers, body: head.b && head.m !== "GET" && head.m !== "HEAD" ? (body as BodyInit) : undefined,
      cache: "no-store", redirect: "follow", signal: AbortSignal.timeout(100_000),
    })
    bytes = new Uint8Array(await upstream.arrayBuffer())
    answer.s = upstream.status
    answer.h = {}
    for (const name of KEEP_RESPONSE) {
      const value = upstream.headers.get(name)
      if (value) answer.h[name] = value
    }
  } catch {
    bytes = new TextEncoder().encode(JSON.stringify({ error: "The service did not answer. Please retry." }))
  }
  if (head.z && bytes.length > 1024 && /json|text|xml|csv/i.test(answer.h["content-type"] || "")) {
    try {
      bytes = await gzip(bytes, new CompressionStream("gzip"))
      answer.z = true
    } catch { /* `next start` has no CompressionStream here: send it uncompressed. */ }
  }
  return { answer, bytes }
}

export async function POST(req: NextRequest) {
  if (process.env.NEXT_PUBLIC_API_GATEWAY !== "true") return NextResponse.json({ error: "Not found" }, { status: 404 })
  let key: CryptoKey
  let call: { head: RequestHead; body: Uint8Array }
  try {
    const box = new Uint8Array(await req.arrayBuffer())
    if (box.length < PREFIX_BYTES + IV_BYTES) throw new Error("short")
    key = await deriveKey(await serverKey(), box.slice(0, PUBLIC_KEY_BYTES), box.slice(PUBLIC_KEY_BYTES, PREFIX_BYTES))
    call = await open<RequestHead>(key, box.slice(PREFIX_BYTES))
  } catch {
    // The page is from an earlier version: hand it this version's public key.
    return NextResponse.json({ k: process.env.NEXT_PUBLIC_GATEWAY_PUBLIC_KEY }, { status: 409, headers: { "Cache-Control": "no-store" } })
  }
  const target = targetOf(call.head)
  if (!target) return NextResponse.json({ error: "Bad request" }, { status: 400 })

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(new Uint8Array([GATEWAY_VERSION]))
      try {
        const { answer, bytes } = await forward(req, target, call.head, call.body)
        controller.enqueue(await seal(key, answer, bytes))
        controller.close()
      } catch (error) {
        controller.error(error)
      }
    },
  })
  return new Response(stream, { headers: { "Content-Type": "application/octet-stream", "Cache-Control": "no-store, no-transform" } })
}
