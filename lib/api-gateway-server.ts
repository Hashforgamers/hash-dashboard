import crypto from "node:crypto"

// Server half of the encrypted API gateway (see lib/api-gateway.ts).
// GATEWAY_PRIVATE_KEY: base64 of a PKCS#8 PEM P-256 private key (server-only).

const INFO = Buffer.from("hfg-gateway-v1")
let cached: { priv: crypto.KeyObject; pub: string } | null = null

export function gatewayKeys() {
  if (cached) return cached
  const raw = process.env.GATEWAY_PRIVATE_KEY
  if (!raw) throw new Error("GATEWAY_PRIVATE_KEY is not set")
  const pem = raw.includes("BEGIN") ? raw : Buffer.from(raw, "base64").toString("utf8")
  const priv = crypto.createPrivateKey(pem)
  const jwk = crypto.createPublicKey(priv).export({ format: "jwk" }) as { x: string; y: string }
  const point = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, "base64url"), Buffer.from(jwk.y, "base64url")])
  cached = { priv, pub: point.toString("base64") }
  return cached
}

export function sessionKey(clientPub: string, salt: string) {
  const point = Buffer.from(clientPub, "base64")
  if (point.length !== 65 || point[0] !== 4) throw new Error("bad key")
  const publicKey = crypto.createPublicKey({
    key: { kty: "EC", crv: "P-256", x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url") },
    format: "jwk",
  })
  const shared = crypto.diffieHellman({ privateKey: gatewayKeys().priv, publicKey })
  return Buffer.from(crypto.hkdfSync("sha256", shared, Buffer.from(salt, "base64"), INFO, 32))
}

export function openBox<T>(key: Buffer, box: { i: string; c: string }): T {
  const data = Buffer.from(box.c, "base64")
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(box.i, "base64"))
  decipher.setAuthTag(data.subarray(data.length - 16))
  const plain = Buffer.concat([decipher.update(data.subarray(0, data.length - 16)), decipher.final()])
  return JSON.parse(plain.toString("utf8")) as T
}

export function sealBox(key: Buffer, value: unknown) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv)
  const data = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final(), cipher.getAuthTag()])
  return { i: iv.toString("base64"), c: data.toString("base64") }
}

// Backends by service name. Server-only GATEWAY_*_URL first; NEXT_PUBLIC_* as fallback.
export function serviceBase(service: string): string | null {
  const map: Record<string, string | undefined> = {
    dashboard: process.env.GATEWAY_DASHBOARD_URL || process.env.NEXT_PUBLIC_DASHBOARD_URL,
    login: process.env.GATEWAY_LOGIN_URL || process.env.NEXT_PUBLIC_LOGIN_URL,
    booking: process.env.GATEWAY_BOOKING_URL || process.env.NEXT_PUBLIC_BOOKING_URL,
    onboard: process.env.GATEWAY_VENDOR_ONBOARD_URL || process.env.NEXT_PUBLIC_VENDOR_ONBOARD,
    user: process.env.GATEWAY_USER_ONBOARD_URL || process.env.NEXT_PUBLIC_USER_ONBOARD,
  }
  const base = map[service]
  return base && base.startsWith("https://") ? base.replace(/\/$/, "") : null
}

// Replay guard: requests older than 60 s are refused; nonces are remembered per instance.
const seen = new Map<string, number>()
export function freshNonce(ts: number, nonce: string) {
  const now = Date.now()
  if (!Number.isFinite(ts) || Math.abs(now - ts) > 60_000 || !nonce) return false
  if (seen.size > 20_000) for (const [k, at] of seen) if (now - at > 120_000) seen.delete(k)
  if (seen.has(nonce)) return false
  seen.set(nonce, now)
  return true
}
