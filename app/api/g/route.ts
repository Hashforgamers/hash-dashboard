import { NextRequest, NextResponse } from "next/server"
import { freshNonce, openBox, sealBox, serviceBase, sessionKey } from "@/lib/api-gateway-server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Payload = {
  service: string; path: string; query: string; method: string
  headers: Record<string, string>; body: string | null; ts: number; n: string
}

const DROP = new Set(["cookie", "host", "content-length", "connection", "origin", "referer",
  "x-hash-proxy-secret", "x-hash-client-ip", "accept-encoding"])
const KEEP_RESPONSE = ["content-type", "retry-after", "x-demo-mode", "content-disposition", "cache-control"]
const METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"])
const fail = (status: number, error = "Bad request") => NextResponse.json({ error }, { status })

function clientIp(req: NextRequest) {
  return req.ip || req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || ""
}

export async function POST(req: NextRequest) {
  if (process.env.NEXT_PUBLIC_API_GATEWAY !== "true") return fail(404, "Not found")
  let key: Buffer
  let payload: Payload
  try {
    const box = (await req.json()) as { v: number; k: string; s: string; i: string; c: string }
    key = sessionKey(box.k, box.s)
    payload = openBox<Payload>(key, box)
  } catch {
    // Wrong key (e.g. the server key was rotated): the client re-handshakes once.
    return fail(409, "Please reconnect")
  }
  if (!freshNonce(Number(payload.ts), String(payload.n || ""))) return fail(400)
  const base = serviceBase(String(payload.service))
  const method = String(payload.method || "GET").toUpperCase()
  const path = String(payload.path || "/")
  if (!base || !METHODS.has(method) || !path.startsWith("/") || path.includes("..")) return fail(400)
  const query = typeof payload.query === "string" && payload.query.startsWith("?") ? payload.query : ""

  const headers = new Headers()
  for (const [name, value] of Object.entries(payload.headers || {})) {
    if (!DROP.has(name.toLowerCase()) && typeof value === "string") headers.set(name, value)
  }
  // The demo guard checks the caller's site; keep the browser's Origin.
  // GATEWAY_FORWARD_ORIGIN pins it (e.g. when testing the gateway from localhost).
  const origin = process.env.GATEWAY_FORWARD_ORIGIN || req.headers.get("origin") || req.nextUrl.origin
  headers.set("origin", origin)
  const secret = process.env.DEMO_PROXY_SECRET
  if (secret) {
    headers.set("x-hash-proxy-secret", secret)
    headers.set("x-hash-client-ip", clientIp(req))
  }

  let reply
  try {
    const upstream = await fetch(base + path + query, {
      method, headers, body: method === "GET" || method === "HEAD" ? undefined : payload.body ?? undefined,
      cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(55_000),
    })
    const type = upstream.headers.get("content-type") || ""
    const textual = !type || /json|text|xml|javascript|urlencoded/i.test(type)
    const buf = Buffer.from(await upstream.arrayBuffer())
    const out: Record<string, string> = {}
    for (const name of KEEP_RESPONSE) {
      const value = upstream.headers.get(name)
      if (value) out[name] = value
    }
    reply = { status: upstream.status, headers: out, body: textual ? buf.toString("utf8") : buf.toString("base64"), b64: !textual }
  } catch {
    reply = { status: 502, headers: { "content-type": "application/json" }, body: JSON.stringify({ error: "The service did not answer. Please retry." }) }
  }
  return NextResponse.json(sealBox(key, reply), { headers: { "Cache-Control": "no-store" } })
}
