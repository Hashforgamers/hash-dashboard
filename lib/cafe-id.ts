import { jwtDecode } from "jwt-decode"

type CafeClaims = {
  scope?: string
  vendor_id?: number | string
  staff?: unknown
  sub?: { id?: number | string } | number | string
}

const positiveId = (value: unknown): number | null => {
  const id = typeof value === "string" && !/^\d+$/.test(value) ? NaN : Number(value)
  return Number.isInteger(id) && id > 0 ? id : null
}

/**
 * The cafe a sign-in token belongs to.
 * Staff tokens name the cafe in `vendor_id`; their `sub` is the staff member's own number,
 * which must never be read as a cafe. Owner login tokens carry the cafe in `sub`.
 */
export function cafeIdFromToken(token: string | null | undefined): number | null {
  if (!token) return null
  try {
    const claims = jwtDecode<CafeClaims>(token)
    const cafe = positiveId(claims.vendor_id)
    if (cafe) return cafe
    if (claims.staff || claims.scope === "vendor_access") return null
    return positiveId(typeof claims.sub === "object" ? claims.sub?.id : claims.sub)
  } catch {
    return null
  }
}
