"use client"
import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { SectionTabs, SectionTitle } from "@/app/components/section-tabs"
import { Gamepad2, History, LayoutGrid, Monitor, Settings2 } from "lucide-react"
import { useAccess } from "@/app/context/AccessContext"
import { KioskPcSettings, type KioskTab } from "@/app/components/kiosk-pc-settings"
import { resolveTab, type HubTab } from "@/lib/pc-manage"
import { PcsPanel } from "./pcs-panel"
import { ScreensPanel } from "./screens-panel"
import { ActivityPanel } from "./activity-panel"

type HubSection = Exclude<HubTab, "games">
const TABS: { id: HubSection; label: string; icon: typeof Monitor; hint: string }[] = [
  { id: "pcs", label: "PCs", icon: Monitor, hint: "Every PC, live: who is playing, health, and remote control" },
  { id: "screens", label: "Screen wall", icon: LayoutGrid, hint: "See what every PC shows right now" },
  { id: "activity", label: "Activity", icon: History, hint: "Who did what on which PC" },
  { id: "settings", label: "Kiosk settings", icon: Settings2, hint: "Session end, screensaver, launchers, game loading, troubleshoot" },
]

/** /pc-kiosk: run the cafe's PCs from the desk. Tabs follow ?tab= (pcs | screens | activity | settings),
 * and old ?tab=<settings section> links open Kiosk settings on that section. Games installed on PCs now live
 * under Games (/games?view=pcs), so old ?tab=games links go there. */
export function PcKioskHub() {
  const params = useSearchParams()
  const router = useRouter()
  const { selectedCafeId } = useAccess()
  const vendorId = selectedCafeId ? Number(selectedCafeId) : null
  const initial = resolveTab(params.get("tab"), params.get("section"))
  const [tab, setTabState] = useState<HubSection>(initial.tab === "games" ? "pcs" : initial.tab)
  const [section] = useState(initial.section)
  const [focus, setFocus] = useState<number | null>(params.get("pc") ? Number(params.get("pc")) : null)

  useEffect(() => { if (initial.tab === "games") router.replace("/games?view=pcs") }, [initial.tab, router])

  const setTab = useCallback((next: HubSection, pc?: number | null) => {
    setTabState(next)
    const url = new URL(window.location.href)
    url.searchParams.set("tab", next); url.searchParams.delete("section")
    if (pc != null) url.searchParams.set("pc", String(pc)); else url.searchParams.delete("pc")
    window.history.replaceState(window.history.state, "", url.toString())
  }, [])

  const current = TABS.find(t => t.id === tab)!
  return (
    <div className="space-y-5 p-1 sm:p-2">
      <SectionTitle icon={Monitor} title="PC Kiosk" description={current.hint}
        actions={<Button asChild size="sm" variant="outline"><Link href="/games?view=pcs"><Gamepad2 className="mr-1.5 h-4 w-4" />Games on PCs</Link></Button>} />
      <SectionTabs label="PC Kiosk" tabs={TABS} value={tab} onChange={id => setTab(id)} />
      {!vendorId && <p className="text-sm text-muted-foreground">Pick a cafe first.</p>}
      {vendorId && tab === "pcs" && <PcsPanel vendorId={vendorId} onOpenScreens={id => { setFocus(id ?? null); setTab("screens", id ?? null) }} />}
      {vendorId && tab === "screens" && <ScreensPanel vendorId={vendorId} focusId={focus} onFocus={id => { setFocus(id); setTab("screens", id) }} />}
      {vendorId && tab === "activity" && <ActivityPanel vendorId={vendorId} />}
      {tab === "settings" && <KioskPcSettings vendorId={vendorId} initialTab={(section as KioskTab) || "session"} />}
    </div>
  )
}
