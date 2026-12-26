import { NextFetchEvent, NextRequest, NextResponse } from "next/server"
import { instagramLinkTarget, isLinkPreview } from "@/lib/instagram-link"

// Same-origin API proxy (NEXT_PUBLIC_API_PROXY=true). The browser calls
// /api/hfg/<service>/..., and this forwards to the backend, so DevTools shows only
// this site's domain. Websockets stay direct: they can't go through a rewrite.
//
// Backends behind a proxy see Vercel's address, so the real client IP goes along
// in X-Hash-Client-IP. Backends trust it only when X-Hash-Proxy-Secret matches their
// DEMO_PROXY_SECRET, a server-only value that never reaches the browser.
const TARGETS: Record<string, string | undefined> = {
  dashboard: process.env.GATEWAY_DASHBOARD_URL || process.env.NEXT_PUBLIC_DASHBOARD_URL,
  login: process.env.GATEWAY_LOGIN_URL || process.env.NEXT_PUBLIC_LOGIN_URL,
  booking: process.env.GATEWAY_BOOKING_URL || process.env.NEXT_PUBLIC_BOOKING_URL,
  onboard: process.env.GATEWAY_VENDOR_ONBOARD_URL || process.env.NEXT_PUBLIC_VENDOR_ONBOARD,
  user: process.env.GATEWAY_USER_ONBOARD_URL || process.env.NEXT_PUBLIC_USER_ONBOARD,
}

function clientIp(req: NextRequest) {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
  return req.ip || req.headers.get("x-real-ip") || forwarded || ""
}

/** /ig/<cafe>: a cafe's Instagram link. Sends the visitor to its booking page at once and counts them after. */
function instagramLink(req: NextRequest, event: NextFetchEvent) {
  const target = instagramLinkTarget(req.nextUrl.pathname.split("/")[2] || "", req.nextUrl.searchParams.get("from"))
  const agent = req.headers.get("user-agent") || ""
  const api = (TARGETS.dashboard || "").replace(/\/+$/, "")
  if (target.vendorId && api.startsWith("http") && !isLinkPreview(agent)) {
    const count = async () => {
      // One visitor counts once a day. Only this one-way hash leaves here, never the address.
      const who = `${new Date().toISOString().slice(0, 10)}|${target.vendorId}|${clientIp(req)}|${agent}`
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(who)))
      const visitor = Array.from(digest.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("")
      await fetch(`${api}/api/public/instagram-link/${target.vendorId}/taps`, {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ source: target.source, visitor }),
      })
    }
    event.waitUntil(count().catch(() => undefined))
  }
  const response = NextResponse.redirect(target.url, 302)
  response.headers.set("Cache-Control", "no-store")
  response.headers.set("X-Robots-Tag", "noindex")
  return response
}

export function middleware(req: NextRequest, event: NextFetchEvent) {
  if (req.nextUrl.pathname.startsWith("/ig/")) return instagramLink(req, event)
  // Gateway mode keeps this proxy as a fallback for the few axios instances
  // that bypass the global interceptors (e.g. lib/tv-http.ts).
  if (process.env.NEXT_PUBLIC_API_PROXY !== "true" && process.env.NEXT_PUBLIC_API_GATEWAY !== "true") return NextResponse.next()
  const [, , , service, ...rest] = req.nextUrl.pathname.split("/")
  const base = TARGETS[service || ""]
  if (!base || !base.startsWith("https://")) {
    return NextResponse.json({ message: "Unknown service" }, { status: 404 })
  }
  const target = new URL(base.replace(/\/$/, "") + "/" + rest.map(encodeURIComponent).join("/") + req.nextUrl.search)
  const headers = new Headers(req.headers)
  headers.delete("x-hash-proxy-secret")
  headers.delete("x-hash-client-ip")
  const secret = process.env.DEMO_PROXY_SECRET
  if (secret) {
    headers.set("x-hash-proxy-secret", secret)
    headers.set("x-hash-client-ip", clientIp(req))
  }
  headers.set("host", target.host)
  return NextResponse.rewrite(target, { request: { headers } })
}

export const config = { matcher: ["/api/hfg/:path*", "/ig/:path*"] }
