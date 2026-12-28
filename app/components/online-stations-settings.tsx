"use client"
import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { SectionSkeleton } from "@/components/ui/section-skeleton"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { BOOKING_URL, DASHBOARD_URL } from "@/src/config/env"
import { creditAuthHeaders } from "@/lib/credit-auth"
import { onlineChoices, onlineSummary, stationNote, type StationType } from "@/lib/online-stations"
import { cn } from "@/lib/utils"

async function send(url: string, init: RequestInit, failed: string) {
  const response = await fetch(url, { ...init, headers: creditAuthHeaders(), cache: "no-store" })
  const data = await response.json().catch(() => ({}))
  if (!response.ok || !data.success) throw Error(data.message || data.error || failed)
  return data
}

/** Settings > Stations open for booking: how many of each type go online, and stations that are being repaired. Saves on change. */
export function OnlineStationsSettings({ vendorId, canLimit, canRepair }: { vendorId: number | null; canLimit: boolean; canRepair: boolean }) {
  const [games, setGames] = useState<StationType[] | null>(null)
  const [ready, setReady] = useState(true)
  const [saving, setSaving] = useState("")
  const [error, setError] = useState("")

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!vendorId) return
    setError("")
    try {
      const data = await send(`${BOOKING_URL}/api/vendor/${vendorId}/online-consoles`, { signal }, "Could not load your stations.")
      setGames(data.games); setReady(data.schema_ready !== false)
    } catch (e) {
      if (!signal?.aborted) setError(e instanceof Error ? e.message : "Could not load your stations.")
    }
  }, [vendorId])

  useEffect(() => {
    const abort = new AbortController()
    setGames(null)
    load(abort.signal)
    return () => abort.abort()
  }, [load])

  async function save(key: string, work: () => Promise<void>) {
    setSaving(key)
    try { await work() }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not save. Try again.") }
    finally { setSaving("") }
  }

  const saveLimit = (game: StationType, limit: number | null) => save(`type-${game.game_id}`, async () => {
    const data = await send(`${BOOKING_URL}/api/vendor/${vendorId}/online-consoles/${game.game_id}`,
      { method: "PUT", body: JSON.stringify({ online_limit: limit }) }, "Could not save this choice.")
    const saved: number | null = data.online_limit ?? null
    setGames(list => list && list.map(g => g.game_id === game.game_id ? { ...g, online_limit: saved } : g))
    toast.success(`${game.name}: ${onlineSummary({ ...game, online_limit: saved })}`)
  })

  const saveStation = (consoleId: number, name: string, out: boolean) => save(`station-${consoleId}`, async () => {
    const data = await send(`${DASHBOARD_URL}/api/vendor/${vendorId}/consoles/${consoleId}/out-of-service`,
      { method: "PUT", body: JSON.stringify({ out_of_service: out }) }, "Could not save this station.")
    setGames(list => list && list.map(g => ({ ...g, stations: g.stations.map(s => s.console_id === consoleId ? { ...s, out_of_service: out } : s) })))
    const note = out ? stationNote(name, data.in_session === true, Number(data.upcoming_bookings) || 0) : ""
    if (note) toast.warning(note, { duration: 10000 })
    else toast.success(out ? `${name} is out of service` : `${name} can be booked again`)
  })

  if (error && !games) return (
    <Card className="account-panel"><CardContent className="flex flex-wrap items-center gap-3 pt-4">
      <p role="alert" className="text-sm text-red-500">{error}</p>
      <Button type="button" size="sm" variant="outline" onClick={() => load()}>Try again</Button>
    </CardContent></Card>
  )
  if (!games) return <SectionSkeleton />
  if (!games.length) return <Card className="account-panel"><CardContent className="pt-4 text-sm text-muted-foreground">Add your PCs and consoles in Gaming Stations first.</CardContent></Card>

  return (
    <>
      {!ready && <p role="status" className="rounded-md border border-border bg-muted/30 p-3 text-sm text-muted-foreground">The number online needs a booking database update before it can be changed. All stations are offered meanwhile.</p>}
      {games.map(game => (
        <Card key={game.game_id} className="account-panel">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="account-section-title">{game.name}</CardTitle>
                <p className="mt-0.5 text-xs text-muted-foreground">{onlineSummary(game)}</p>
              </div>
              <div className="flex items-center gap-2">
                <span id={`online-${game.game_id}`} className="text-sm text-muted-foreground">On app & website</span>
                <Select value={game.online_limit === null ? "all" : String(game.online_limit)} disabled={!canLimit || !ready || saving !== ""}
                  onValueChange={value => saveLimit(game, value === "all" ? null : Number(value))}>
                  <SelectTrigger className="h-9 w-32" aria-labelledby={`online-${game.game_id}`}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {onlineChoices(game).map(choice => <SelectItem key={choice.value} value={choice.value}>{choice.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {game.stations.map(station => (
                <label key={station.console_id} className={cn("flex min-h-11 items-center justify-between gap-3 rounded-lg border px-3 py-2",
                  station.out_of_service ? "border-amber-500/40 bg-amber-500/5" : "border-border")}>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-foreground">{station.name}</span>
                    <span className={cn("block text-xs", station.out_of_service ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>{station.out_of_service ? "Out of service" : "Working"}</span>
                  </span>
                  <Switch checked={!station.out_of_service} disabled={!canRepair || saving !== ""} aria-label={`${station.name} is working`}
                    onCheckedChange={working => saveStation(station.console_id, station.name, !working)} />
                </label>
              ))}
            </div>
          </CardContent>
        </Card>
      ))}
      <p className="text-xs text-muted-foreground">Gamers in your cafe can still scan the QR on any free PC and play with their cafe wallet, whatever number is online. A station that is out of service cannot be booked in any way.</p>
      {!canLimit && <p className="text-xs text-muted-foreground">Only the owner, or staff with account access, can change how many are online.</p>}
    </>
  )
}
