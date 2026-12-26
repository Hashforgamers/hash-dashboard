"use client"
// Scrambled live updates. Same idea and same limits as lib/api-gateway.ts: it keeps events
// out of a casual look at DevTools and is not access control.
//
// This is Socket.IO's WebSocket transport with each frame sealed. The address carries this
// connection's public key (k); a server that supports it answers with its own key as the first
// frame. A server that doesn't sends plain Socket.IO text first, and the connection stays plain.
// The other half is hfg-dashboard app/services/sealed_websocket.py.
import { WebSocket as PlainWebSocket } from "engine.io-client"
import { IV_BYTES, PUBLIC_KEY_BYTES, concat, deriveKey, toBase64 } from "@/lib/gateway-wire"

const INFO = "hfg-live-v1"

export class SealedWebSocket extends PlainWebSocket {
  private key: CryptoKey | null = null
  private pair: CryptoKeyPair | null = null
  private started = false
  // Decrypting and encrypting are asynchronous; these keep frames in order.
  private incoming: Promise<void> = Promise.resolve()
  private outgoing: Promise<void> = Promise.resolve()

  doOpen() {
    void (async () => {
      this.pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"])
      const mine = new Uint8Array(await crypto.subtle.exportKey("raw", this.pair.publicKey))
      if (this.readyState !== "opening") return // closed while the key was being made
      this.query.k = toBase64(mine).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
      super.doOpen()
      this.ws.binaryType = "arraybuffer"
      const ws = this.ws
      ws.onmessage = (event: MessageEvent) => {
        this.incoming = this.incoming.then(() => this.receive(event.data)).catch((error) => {
          if (this.ws === ws) this.onError("could not read a live update", error)
        })
      }
    })().catch((error) => { this.onError("could not start live updates", error) })
    return this
  }

  private async receive(data: string | ArrayBuffer) {
    if (!this.started) {
      this.started = true
      if (typeof data !== "string") {
        const hello = new Uint8Array(data)
        this.key = await deriveKey(this.pair!.privateKey, hello.slice(0, PUBLIC_KEY_BYTES), hello.slice(PUBLIC_KEY_BYTES), INFO)
        return
      }
    }
    if (!this.key) return this.onData(data)
    const box = new Uint8Array(data as ArrayBuffer)
    const plain = new Uint8Array(await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: box.slice(0, IV_BYTES) }, this.key, box.slice(IV_BYTES)))
    const body = plain.slice(1)
    this.onData(plain[0] === 0 ? new TextDecoder().decode(body) : body.buffer)
  }

  doWrite(packet: unknown, data: string | ArrayBuffer | ArrayBufferView) {
    const { key, ws } = this
    if (!key) return super.doWrite(packet as never, data as never)
    const text = typeof data === "string"
    const body = text ? new TextEncoder().encode(data)
      : ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data)
    this.outgoing = this.outgoing.then(async () => {
      const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
      const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, concat(new Uint8Array([text ? 0 : 1]), body) as BufferSource)
      if (ws.readyState === 1) ws.send(concat(iv, new Uint8Array(sealed)))
    }).catch((error) => { this.onError("could not send a live update", error) })
  }
}
