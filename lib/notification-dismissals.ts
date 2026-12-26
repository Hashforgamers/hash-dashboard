// Notifications the user dismissed in the bell panel, kept per cafe in this browser.
// The list is rebuilt from the server on every refresh, so a dismissal has to be remembered
// or the same alert comes straight back. Dismissing never answers or cancels a request.
type Notice = {
  kind?: string
  notification_id?: string
  severity?: string
  statusType?: string
  message?: string
}

const storageKey = (vendorId: number) => `dismissed_notifications_v1_${vendorId}`
// Used when browser storage is blocked, so dismissing still works until the page reloads.
const memory = new Map<number, string[]>()

export function dismissKey(notice: Notice): string {
  const kind = notice.kind || "pay_at_cafe"
  // A low item that becomes critical is a new alert.
  if (kind === "low_stock") return `${kind}|${notice.notification_id}|${notice.severity || "low"}`
  // Document ids contain a list position, which shifts when another alert goes away.
  if (kind === "document_status") return `${kind}|${notice.statusType}|${notice.message}`
  // Running out after running low, or running low again after a top-up, is a new alert (see the id).
  return `${kind}|${notice.notification_id}`
}

export function readDismissed(vendorId: number): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(vendorId)) || "[]")
    if (Array.isArray(saved) && (saved.length || !memory.has(vendorId))) return saved.map(String)
  } catch { /* storage blocked or unreadable */ }
  return memory.get(vendorId) || []
}

function writeDismissed(vendorId: number, keys: string[]): string[] {
  try {
    localStorage.setItem(storageKey(vendorId), JSON.stringify(keys))
    memory.delete(vendorId)
  } catch {
    memory.set(vendorId, keys)
  }
  return keys
}

export function addDismissed(vendorId: number, notices: Notice[]): string[] {
  return writeDismissed(vendorId, Array.from(new Set([...readDismissed(vendorId), ...notices.map(dismissKey)])))
}

/** Forget dismissals of one kind that the server no longer reports, so a repeat alerts again. */
export function pruneDismissed(vendorId: number, kind: string, current: Notice[]): string[] {
  const saved = readDismissed(vendorId)
  const live = new Set(current.map(dismissKey))
  const kept = saved.filter((key) => !key.startsWith(`${kind}|`) || live.has(key))
  return kept.length === saved.length ? saved : writeDismissed(vendorId, kept)
}
