"use client"
import { useState, type ReactNode } from "react"
import { toast } from "sonner"
import { BellRing, Check, HandHelping, ShieldAlert, UtensilsCrossed } from "lucide-react"
import { DASHBOARD_URL } from "@/src/config/env"
import { Button } from "@/components/ui/button"
import { SectionSkeleton } from "@/components/ui/section-skeleton"
import { Empty, Tone } from "@/app/components/pc-manage/shared"
import { confirmDialog } from "@/app/components/confirm-dialog"
import { tvHttp } from "@/lib/tv-http"
import { ago, errorText } from "@/lib/ps-tv"
import { HELP_LABELS, ORDER_LABELS, billingText, canCancel, nextStep, type TvOrder } from "@/lib/tv-desk"
import type { TvDesk } from "./use-tv-desk"

function Group({ title, icon: Icon, count, children }: { title: string; icon: typeof BellRing; count: number; children: ReactNode }) {
  if (!count) return null
  return (
    <section className="space-y-2">
      <h2 className="flex items-center gap-2 text-sm font-semibold"><Icon className="h-4 w-4 text-muted-foreground" />{title}<span className="text-muted-foreground">{count}</span></h2>
      <div className="grid gap-3 lg:grid-cols-2">{children}</div>
    </section>
  )
}

function Item({ station, at, chip, children, actions }: { station: string; at: string; chip?: ReactNode; children: ReactNode; actions: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-[var(--dash-module-surface-bg)] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><p className="truncate font-medium">{station}</p><p className="text-xs text-muted-foreground">{ago(at)}</p></div>
        {chip}
      </div>
      <div className="text-sm">{children}</div>
      <div className="mt-auto flex flex-wrap gap-2">{actions}</div>
    </div>
  )
}

/** Everything a TV is waiting on the desk for: call staff, food orders, and TVs that need a look. */
export function TvRequestsPanel({ desk }: { desk: TvDesk }) {
  const [busy, setBusy] = useState("")
  const { requests, orders, alerts, loaded, error, refresh } = desk

  async function act(key: string, call: () => Promise<unknown>, done: string) {
    if (busy) return
    setBusy(key)
    try { await call(); toast.success(done) } catch (e) { toast.error(errorText(e)) } finally { setBusy(""); void refresh() }
  }
  const post = (path: string) => tvHttp.post(`${DASHBOARD_URL}/api/dashboard/${path}`)
  const move = (order: TvOrder, status: string, extra = {}) => tvHttp.patch(`${DASHBOARD_URL}/api/dashboard/orders/${order.id}`, { status, ...extra })

  if (!loaded && error) return <Empty icon={BellRing} title="Requests are not available">{error}</Empty>
  if (!loaded) return <SectionSkeleton variant="list" className="p-6" label="Loading requests" />
  if (!requests.length && !orders.length && !alerts.length)
    return <Empty icon={BellRing} title="Nobody is waiting">Help requests and food orders from the TVs, and TVs that need attention, show up here.</Empty>

  return (
    <div className="space-y-6">
      {error && <p role="status" className="text-xs text-amber-300">Could not refresh: {error}</p>}
      <Group title="Call staff" icon={HandHelping} count={requests.length}>
        {requests.map(r => (
          <Item key={r.id} station={r.station.stationName} at={r.createdAt}
            chip={<Tone tone={r.status === "OPEN" ? "bad" : "busy"}>{r.status === "OPEN" ? "Waiting" : "On the way"}</Tone>}
            actions={<>
              {r.status === "OPEN" && <Button size="sm" disabled={!!busy} onClick={() => act(r.id, () => post(`help-requests/${r.id}/acknowledge`), "The TV now says staff are coming")}>I'm going</Button>}
              <Button size="sm" variant="outline" disabled={!!busy} onClick={() => act(r.id, () => post(`help-requests/${r.id}/resolve`), "Marked as done")}><Check className="mr-1 h-4 w-4" />Done</Button>
            </>}>
            <p>{HELP_LABELS[r.type] || r.type}</p>{r.note && <p className="mt-1 break-words text-muted-foreground">"{r.note}"</p>}
          </Item>
        ))}
      </Group>

      <Group title="Food orders" icon={UtensilsCrossed} count={orders.length}>
        {orders.map(o => {
          const next = nextStep(o), bill = billingText(o)
          return (
            <Item key={o.id} station={o.station.stationName} at={o.createdAt}
              chip={<Tone tone={o.status === "NEW" ? "bad" : o.status === "READY" ? "ok" : "busy"}>{ORDER_LABELS[o.status]}</Tone>}
              actions={<>
                {next && <Button size="sm" disabled={!!busy} onClick={() => act(o.id, () => move(o, next.status), `Order: ${ORDER_LABELS[next.status].toLowerCase()}`)}>{next.label}</Button>}
                {o.status === "NEW" && o.billing === "NOT_BILLED" && <Button size="sm" variant="outline" disabled={!!busy} onClick={() => act(o.id, () => move(o, "ACCEPTED", { addToBill: false }), "Accepted. Collect the money at the desk.")}>Accept, collect at desk</Button>}
                {canCancel(o) && <Button size="sm" variant="ghost" disabled={!!busy} onClick={async () => {
                  if (await confirmDialog(`Cancel the food order from ${o.station.stationName}? The TV will ask the player to speak to staff.`)) void act(o.id, () => move(o, "CANCELLED"), "Order cancelled")
                }}>Cancel</Button>}
              </>}>
              <ul className="space-y-0.5">{o.items.map(i => <li key={i.itemId} className="flex justify-between gap-3"><span className="min-w-0 break-words">{i.qty} × {i.name}</span><span className="tabular-nums">₹{i.lineTotal}</span></li>)}</ul>
              <p className="mt-1.5 flex justify-between border-t border-border/60 pt-1.5 font-medium"><span>Total</span><span className="tabular-nums">₹{o.total}</span></p>
              {o.note && <p className="mt-1.5 break-words text-muted-foreground">"{o.note}"</p>}
              <p className={bill.tone === "warn" ? "mt-1.5 text-xs text-amber-300" : bill.tone === "ok" ? "mt-1.5 text-xs text-emerald-400" : "mt-1.5 text-xs text-muted-foreground"}>{bill.text}</p>
            </Item>
          )
        })}
      </Group>

      <Group title="TVs that need a look" icon={ShieldAlert} count={alerts.length}>
        {alerts.map(a => (
          <Item key={a.id} station={a.station.stationName} at={a.createdAt} chip={<Tone tone="warn">TV</Tone>}
            actions={<Button size="sm" variant="outline" disabled={!!busy} onClick={() => act(a.id, () => post(`tv-alerts/${a.id}/resolve`), "Alert closed")}><Check className="mr-1 h-4 w-4" />Mark as fixed</Button>}>
            <p>{a.title}</p>{a.detail && <p className="mt-1 break-words text-muted-foreground">{a.detail}</p>}
          </Item>
        ))}
      </Group>
    </div>
  )
}
