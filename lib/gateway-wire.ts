// Wire format of the scrambled API gateway, shared by the browser (lib/api-gateway.ts)
// and the server (app/api/g/route.ts). hash-tournament keeps the same file.
//
// Request:  public key (65) | salt (16) | iv (12) | AES-256-GCM ciphertext
// Response: version (1) | iv (12) | ciphertext
// Plaintext: length of the JSON head (4) | JSON head | raw body

export const GATEWAY_VERSION = 2
export const PUBLIC_KEY_BYTES = 65
export const SALT_BYTES = 16
export const IV_BYTES = 12

const INFO = "hfg-gateway-v2"
const CURVE = { name: "ECDH", namedCurve: "P-256" } as const

export type RequestHead = { s: string; p: string; m: string; h: Record<string, string>; z: boolean; b: boolean }
export type ResponseHead = { s: number; h: Record<string, string>; z: boolean }

export function toBase64(bytes: Uint8Array) {
  let text = ""
  for (let i = 0; i < bytes.length; i += 1) text += String.fromCharCode(bytes[i])
  return btoa(text)
}
export const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

export function concat(...parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((size, part) => size + part.length, 0))
  let at = 0
  for (const part of parts) { out.set(part, at); at += part.length }
  return out
}

export async function deriveKey(privateKey: CryptoKey, publicKey: Uint8Array, salt: Uint8Array, info = INFO) {
  const other = await crypto.subtle.importKey("raw", publicKey as BufferSource, CURVE, false, [])
  const shared = await crypto.subtle.deriveBits({ name: "ECDH", public: other }, privateKey, 256)
  const hkdf = await crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"])
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: salt as BufferSource, info: new TextEncoder().encode(info) }, hkdf,
    { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
}

export async function seal(key: CryptoKey, head: unknown, body: Uint8Array) {
  const json = new TextEncoder().encode(JSON.stringify(head))
  const size = new Uint8Array(4)
  new DataView(size.buffer).setUint32(0, json.length)
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, concat(size, json, body) as BufferSource)
  return concat(iv, new Uint8Array(sealed))
}

export async function open<T>(key: CryptoKey, box: Uint8Array): Promise<{ head: T; body: Uint8Array }> {
  const plain = new Uint8Array(await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: box.slice(0, IV_BYTES) }, key, box.slice(IV_BYTES) as BufferSource))
  const end = 4 + new DataView(plain.buffer).getUint32(0)
  return { head: JSON.parse(new TextDecoder().decode(plain.subarray(4, end))) as T, body: plain.slice(end) }
}

// Ciphertext does not compress, so text is gzipped before it is sealed.
export async function gzip(bytes: Uint8Array, stream: { readable: ReadableStream; writable: WritableStream }) {
  const piped = new Blob([bytes as BlobPart]).stream().pipeThrough(stream)
  return new Uint8Array(await new Response(piped).arrayBuffer())
}
