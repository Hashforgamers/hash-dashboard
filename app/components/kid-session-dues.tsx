"use client"

// Unpaid kid PC sessions ("End now, collect later", auto-end at time up, …).
// The dashboard service puts each one on the kid's Gamer credit account; this
// list shows them on the kid account and on the Gamer credit page, and collects
// through the same session settle endpoint as the station floor, so the PC tab,
// the kid account and Gamer credit all clear together.
import { useCallback, useEffect, useState } from "react"
import { Banknote, Monitor, RefreshCw, Smartphone } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { cafeCall, rupees } from "@/lib/cafe-api"
import { KIOSK_METHOD_LABEL, settleKey, type KioskCollectMethod } from "@/lib/kiosk-session-end"

export type KidSessionDue = {
  session_id: string
  station: string | null
  started_at: string | null
  ended_at: string | null
  charged_paise: number
  settled_paise: number
  reversed_paise: number
  open_paise: number
  status: "open" | "settled" | "reversed"
  over_limit: boolean
}

const clock = (value: string | null) => value
  ? new Date(value).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "—"
const day = (value: string | null) => value
  ? new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }) : ""

const STATUS: Record<KidSessionDue["status"], string> = { open: "Due", settled: "Paid", reversed: "Waived" }

/**
 * `path` is a cafe API path returning `{items}`:
 * `/<cafe>/managed-accounts/<user>/dues` (kid account, full history) or
 * `/<cafe>/kid-session-dues?user_id=<user>` (Gamer credit, open dues only).
 */
export function KidSessionDues({ cafeId, path, canCollect, onChanged, compact }: {
  cafeId: string | number
  path: string
  canCollect: boolean
  onChanged?: () => void
  compact?: boolean
}) {
  const [items, setItems] = useState<KidSessionDue[] | null>(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError("")
    try {
      const result = await cafeCall<{ items: KidSessionDue[] }>(path)
      setItems(result.items || [])
    } catch (e) {
      setItems([]); setError(e instanceof Error ? e.message : "Could not load kid session dues")
    }
  }, [path])

  useEffect(() => { setItems(null); void load() }, [load])

  const collect = async (item: KidSessionDue, method: KioskCollectMethod) => {
    if (busy) return
    setBusy(`${item.session_id}:${method}`); setError("")
    try {
      await cafeCall(`/${cafeId}/sessions/${item.session_id}/settle`, {
        method, expected_amount: item.open_paise, idempotency_key: settleKey(item.session_id, method, item.open_paise),
      })
      toast.success(`${rupees(item.open_paise)} received by ${KIOSK_METHOD_LABEL[method]}. Kid session cleared.`)
      await load(); onChanged?.()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not record the payment. Refresh and try again.")
    } finally { setBusy(null) }
  }

  if (items === null) return <div className="h-12 animate-pulse rounded-lg bg-muted/40" aria-label="Loading kid session dues" />
  if (!items.length && !error) return compact ? null : <p className="text-xs text-muted-foreground">No unpaid PC sessions.</p>
  const open = items.filter(i => i.status === "open")
  const total = open.reduce((sum, i) => sum + i.open_paise, 0)

  return <section className="space-y-2" aria-label="Kid PC sessions owed">
    <div className="flex items-baseline justify-between gap-2">
      <h3 className="text-xs font-semibold">Kid PC sessions{open.length ? ` · ${open.length} unpaid` : ""}</h3>
      {total > 0 && <span className="text-sm font-semibold tabular-nums text-amber-300">{rupees(total)} due</span>}
    </div>
    {open.some(i => i.over_limit) && <p className="rounded-md border border-amber-500/30 bg-amber-500/5 px-2 py-1.5 text-xs text-amber-200">
      Over the credit limit. The session still ended and the due is recorded; collect it or raise the limit on Gamer credit.</p>}
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    <ul className="divide-y rounded-lg border text-xs">{items.map(item => <li key={item.session_id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 font-medium"><Monitor className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />{item.station || "PC"}
          <span className={`rounded-full px-1.5 py-px text-[10px] ${item.status === "open" ? "bg-amber-500/15 text-amber-300" : "bg-muted text-muted-foreground"}`}>{STATUS[item.status]}</span></span>
        <span className="block text-muted-foreground tabular-nums">{day(item.started_at)} · {clock(item.started_at)}–{clock(item.ended_at)} · ref {item.session_id.slice(0, 8)}</span>
      </span>
      <span className="flex items-center gap-1.5">
        <span className="font-semibold tabular-nums">{rupees(item.status === "open" ? item.open_paise : item.charged_paise)}</span>
        {item.status === "open" && canCollect && (["cash", "cafe_upi"] as KioskCollectMethod[]).map(method =>
          <Button key={method} size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" disabled={busy !== null} onClick={() => void collect(item, method)}>
            {busy === `${item.session_id}:${method}` ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : method === "cash" ? <Banknote className="h-3.5 w-3.5" /> : <Smartphone className="h-3.5 w-3.5" />}
            {KIOSK_METHOD_LABEL[method]}
          </Button>)}
      </span>
    </li>)}</ul>
  </section>
}
