"use client"
import { useCallback, useEffect, useState } from "react"
import { tvHttp } from "@/lib/tv-http"
import { useSearchParams } from "next/navigation"
import { Download, History, Settings2, Tv } from "lucide-react"
import { DASHBOARD_URL } from "@/src/config/env"
import { Button } from "@/components/ui/button"
import { SectionTabs, SectionTitle } from "@/app/components/section-tabs"
import { useAccess } from "@/app/context/AccessContext"
import { useSocket } from "@/app/context/SocketContext"
import { resolveTab, type HubTab, type TvFleet } from "@/lib/ps-tv"
import { TvsPanel } from "./tvs-panel"
import { TvActivityPanel } from "./tv-activity-panel"
import { TvSettingsPanel } from "./tv-settings"

const TABS: { id: HubTab; label: string; icon: typeof Tv; hint: string }[] = [
  { id: "tvs", label: "TVs", icon: Tv, hint: "Every console TV, live: who is playing, lock state, and remote control" },
  { id: "activity", label: "Activity", icon: History, hint: "Who did what on which TV, and what the TV answered" },
  { id: "settings", label: "TV settings", icon: Settings2, hint: "Lock screen, warnings, session end, power and volume" },
]

/** /ps-tv: run the cafe's PlayStation / Xbox TVs from the desk, the same way PC Kiosk runs the PCs.
 * Tabs follow ?tab= (tvs | activity | settings). */
export function PsTvHub() {
  const params = useSearchParams()
  const { selectedCafeId } = useAccess()
  const { socket } = useSocket()
  const vendorId = selectedCafeId ? Number(selectedCafeId) : null
  const [tab, setTabState] = useState<HubTab>(resolveTab(params.get("tab")))
  const [fleet, setFleet] = useState<TvFleet | null>(null)
  const [available, setAvailable] = useState(true)

  const refresh = useCallback(async () => {
    if (!vendorId) return
    try { setFleet((await tvHttp.get(`${DASHBOARD_URL}/api/vendors/${vendorId}/console-devices`)).data); setAvailable(true) }
    catch (e) { if ((e as { response?: { status?: number } })?.response?.status === 503) setAvailable(false) }
  }, [vendorId])

  useEffect(() => { setFleet(null); void refresh() }, [refresh])
  useEffect(() => {
    const timer = setInterval(() => { if (document.visibilityState === "visible") void refresh() }, 15000)
    return () => clearInterval(timer)
  }, [refresh])
  useEffect(() => {
    if (!socket) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const soon = () => { if (timer) return; timer = setTimeout(() => { timer = null; void refresh() }, 800) }
    socket.on("console_device.updated", soon)
    socket.on("console_availability", soon)
    return () => { socket.off("console_device.updated", soon); socket.off("console_availability", soon); if (timer) clearTimeout(timer) }
  }, [socket, refresh])

  const setTab = useCallback((next: HubTab) => {
    setTabState(next)
    const url = new URL(window.location.href)
    url.searchParams.set("tab", next)
    window.history.replaceState(window.history.state, "", url.toString())
  }, [])

  const current = TABS.find(t => t.id === tab)!
  const app = fleet?.app
  return (
    <div className="space-y-5 p-1 sm:p-2">
      <SectionTitle icon={Tv} title="PS TV" description={current.hint}
        actions={app?.downloadUrl ? <Button asChild size="sm" variant="outline"><a href={app.downloadUrl} target="_blank" rel="noreferrer" title={app.notes ? `What's new: ${app.notes}` : undefined}>
          <Download className="mr-1.5 h-4 w-4" />Get the TV app{app.latestVersion ? ` · v${app.latestVersion}` : ""}</a></Button> : undefined} />
      <SectionTabs label="PS TV" tabs={TABS} value={tab} onChange={id => setTab(id)} />
      {!vendorId && <p className="text-sm text-muted-foreground">Pick a cafe first.</p>}
      {vendorId && tab === "tvs" && <TvsPanel vendorId={vendorId} fleet={fleet} available={available} refresh={refresh} />}
      {vendorId && tab === "activity" && <TvActivityPanel vendorId={vendorId} />}
      {vendorId && tab === "settings" && <TvSettingsPanel vendorId={vendorId} role={fleet?.role} />}
    </div>
  )
}
