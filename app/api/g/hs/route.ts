import { NextResponse } from "next/server"
import { gatewayKeys } from "@/lib/api-gateway-server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// The gateway's public key for the ECDH handshake (see lib/api-gateway.ts).
export function GET() {
  if (process.env.NEXT_PUBLIC_API_GATEWAY !== "true") return NextResponse.json({ error: "Not found" }, { status: 404 })
  try {
    return NextResponse.json({ pk: gatewayKeys().pub }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return NextResponse.json({ error: "Unavailable" }, { status: 503 })
  }
}
