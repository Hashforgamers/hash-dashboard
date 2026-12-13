"use client"
import { useCallback, useEffect, useState } from "react"
import { History, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useSocket } from "@/app/context/SocketContext"
import { cafeCall } from "@/lib/cafe-api"
import { ago, describeCommand, isOpen, type Command } from "@/lib/pc-manage"
import { Empty, StatusChip } from "./shared"
import { SectionSkeleton } from "@/components/ui/section-skeleton"

/** Every remote action: who asked, on which PC, what the PC answered. This is the audit log. */
export function ActivityPanel({ vendorId }: { vendorId: number }) {
  const { socket } = useSocket()
  const [items, setItems] = useState<Command[] | null>(null)
  const [next, setNext] = useState<string | null>(null)
  const [error, setError] = useState("")
  const [loadingMore, setLoadingMore] = useState(false)

  const load = useCallback(async () => {
    try {
      const r = await cafeCall<{ items: Command[]; next_before: string | null }>(`/${vendorId}/pc-commands?limit=50`)
      setItems(r.items); setNext(r.next_before); setError("")
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load activity") }
  }, [vendorId])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (!socket) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const soon = () => { if (timer) return; timer = setTimeout(() => { timer = null; load() }, 1500) }
    socket.on("pc.command.updated", soon)
    return () => { socket.off("pc.command.updated", soon); if (timer) clearTimeout(timer) }
  }, [socket, load])

  async function more() {
    if (!next) return
    setLoadingMore(true)
    try {
      const r = await cafeCall<{ items: Command[]; next_before: string | null }>(`/${vendorId}/pc-commands?limit=50&before=${encodeURIComponent(next)}`)
      setItems(list => [...(list || []), ...r.items]); setNext(r.next_before)
    } finally { setLoadingMore(false) }
  }
  async function cancel(c: Command) {
    try { await cafeCall(`/${vendorId}/pc-commands/${c.command_id}/cancel`, {}); load() } catch (e) { setError(e instanceof Error ? e.message : "Could not cancel") }
  }

  if (error && !items) return <Empty icon={History} title="Couldn't load activity">{error}</Empty>
  if (!items) return <SectionSkeleton variant="list" className="p-6" label="Loading activity" />
  if (!items.length) return <Empty icon={History} title="No actions yet">Actions sent to PCs from this page show up here with who sent them and what the PC answered.</Empty>

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-xs text-muted-foreground">
            <th className="px-4 py-2 font-normal">When</th><th className="font-normal">PC</th><th className="font-normal">Action</th>
            <th className="font-normal">By</th><th className="font-normal">Result</th><th /></tr></thead>
          <tbody>
            {items.map(c => (
              <tr key={c.command_id} className="border-b border-border/50 last:border-0">
                <td className="whitespace-nowrap px-4 py-2 text-muted-foreground" title={c.created_at || ""}>{ago(c.created_at)}</td>
                <td className="whitespace-nowrap">{c.console_name || `PC ${c.console_id}`}</td>
                <td className="max-w-xs truncate">{describeCommand(c)}{c.forced && <span className="ml-1 text-xs text-amber-300">(during session)</span>}</td>
                <td className="whitespace-nowrap">{c.requested_by || "–"}<span className="ml-1 text-xs text-muted-foreground">{c.requested_role}</span></td>
                <td><StatusChip status={c.status} progress={c.progress} />{c.message && <span className="block max-w-xs truncate text-xs text-muted-foreground" title={c.message}>{c.message}</span>}</td>
                <td className="pr-3 text-right">{isOpen(c.status) && <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => cancel(c)}>Cancel</Button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {next && <Button variant="outline" size="sm" onClick={more} disabled={loadingMore}>{loadingMore && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Older</Button>}
    </div>
  )
}
