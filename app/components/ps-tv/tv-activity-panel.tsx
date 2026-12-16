"use client"
import { useCallback, useEffect, useState } from "react"
import { tvHttp } from "@/lib/tv-http"
import { History, Loader2 } from "lucide-react"
import { DASHBOARD_URL } from "@/src/config/env"
import { Button } from "@/components/ui/button"
import { useSocket } from "@/app/context/SocketContext"
import { SectionSkeleton } from "@/components/ui/section-skeleton"
import { Empty } from "@/app/components/pc-manage/shared"
import { ago, describeEvent, errorText, type TvEvent } from "@/lib/ps-tv"

const url = (vendorId: number, query: string) => `${DASHBOARD_URL}/api/vendors/${vendorId}/console-devices/events?${query}`

/** Everything that happened on the cafe's TVs: staff actions, what the TV answered, sessions, health. */
export function TvActivityPanel({ vendorId }: { vendorId: number }) {
  const { socket } = useSocket()
  const [items, setItems] = useState<TvEvent[] | null>(null)
  const [next, setNext] = useState<number | null>(null)
  const [error, setError] = useState("")
  const [loadingMore, setLoadingMore] = useState(false)

  const load = useCallback(async () => {
    try {
      const r = (await tvHttp.get(url(vendorId, "limit=60"))).data
      setItems(r.events); setNext(r.nextBefore); setError("")
    } catch (e) { setError(errorText(e)) }
  }, [vendorId])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (!socket) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const soon = () => { if (timer) return; timer = setTimeout(() => { timer = null; void load() }, 1500) }
    socket.on("console_device.updated", soon)
    return () => { socket.off("console_device.updated", soon); if (timer) clearTimeout(timer) }
  }, [socket, load])

  async function more() {
    if (!next) return
    setLoadingMore(true)
    try {
      const r = (await tvHttp.get(url(vendorId, `limit=60&before=${next}`))).data
      setItems(list => [...(list || []), ...r.events]); setNext(r.nextBefore)
    } finally { setLoadingMore(false) }
  }

  if (error && !items) return <Empty icon={History} title="Couldn't load activity">{error}</Empty>
  if (!items) return <SectionSkeleton variant="list" className="p-6" label="Loading activity" />
  if (!items.length) return <Empty icon={History} title="Nothing yet">Pairing, locks, unlocks, messages and what each TV answered show up here.</Empty>

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-xs text-muted-foreground">
            <th className="px-4 py-2 font-normal">When</th><th className="font-normal">Station</th><th className="font-normal">What happened</th><th className="font-normal">By</th></tr></thead>
          <tbody>
            {items.map(e => (
              <tr key={e.id} className="border-b border-border/50 last:border-0">
                <td className="whitespace-nowrap px-4 py-2 text-muted-foreground" title={e.createdAt}>{ago(e.createdAt)}</td>
                <td className="whitespace-nowrap">{e.stationName || "All TVs"}{e.consoleType && <span className="ml-1 text-xs text-muted-foreground">{e.consoleType}</span>}</td>
                <td className="max-w-md truncate" title={describeEvent(e)}>{describeEvent(e)}</td>
                <td className="whitespace-nowrap pr-4 text-muted-foreground">{e.direction === "admin" ? (e.actor?.startsWith("owner-") ? "Owner" : e.actor ? `Staff #${e.actor}` : "Staff") : e.direction === "in" ? "TV" : "Hash"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {next && <Button variant="outline" size="sm" onClick={more} disabled={loadingMore}>{loadingMore && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Older</Button>}
    </div>
  )
}
