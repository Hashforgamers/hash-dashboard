import { createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto'

const BACKENDS = [
  ['GATEWAY_DASHBOARD_URL', 'NEXT_PUBLIC_DASHBOARD_URL'],
  ['GATEWAY_LOGIN_URL', 'NEXT_PUBLIC_LOGIN_URL'],
  ['GATEWAY_BOOKING_URL', 'NEXT_PUBLIC_BOOKING_URL'],
  ['GATEWAY_VENDOR_ONBOARD_URL', 'NEXT_PUBLIC_VENDOR_ONBOARD'],
  ['GATEWAY_USER_ONBOARD_URL', 'NEXT_PUBLIC_USER_ONBOARD'],
]

/**
 * Settings of the scrambled API gateway for this build. It is on for production builds that
 * know every backend, unless NEXT_PUBLIC_API_GATEWAY is "false". The key pair is made fresh
 * for each build, so there is no secret to store. GATEWAY_PRIVATE_KEY (base64 PEM) pins it.
 */
export function gatewayBuildEnv(env) {
  if (env.GATEWAY_BUILD_KEY) return {}
  const ready = BACKENDS.every((names) => names.some((name) => env[name]))
  const wanted = env.NEXT_PUBLIC_API_GATEWAY || (env.NODE_ENV === 'production' ? 'true' : 'false')
  if (wanted !== 'true' || !ready) return { NEXT_PUBLIC_API_GATEWAY: 'false' }
  const pinned = env.GATEWAY_PRIVATE_KEY
  const key = pinned
    ? createPrivateKey(pinned.includes('BEGIN') ? pinned : Buffer.from(pinned, 'base64').toString('utf8'))
    : generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey
  const { x, y } = createPublicKey(key).export({ format: 'jwk' })
  return {
    NEXT_PUBLIC_API_GATEWAY: 'true',
    NEXT_PUBLIC_GATEWAY_PUBLIC_KEY: Buffer.concat([Buffer.from([4]), Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url')]).toString('base64'),
    GATEWAY_BUILD_KEY: key.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
  }
}
