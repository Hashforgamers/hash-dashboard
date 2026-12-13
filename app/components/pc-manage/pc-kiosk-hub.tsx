"use client"
import { useCallback, useState } from "react"
import { useSearchParams } from "next/navigation"
import { Gamepad2, History, LayoutGrid, Monitor, Settings2 } from "lucide-react"
import { useAccess } from "@/app/context/AccessContext"
import { KioskPcSettings, type KioskTab } from "@/app/components/kiosk-pc-settings"
import { cn } from "@/lib/utils"
import { resolveTab, type HubTab } from "@/lib/pc-manage"
import { PcsPanel } from "./pcs-panel"
import { GamesPanel } from "./games-panel"
import { ScreensPanel } from "./screens-panel"
import { ActivityPanel } from "./activity-panel"

const TABS: { id: HubTab; label: string; icon: typeof Monitor; hint: string }[] = [
  { id: "pcs", label: "PCs", icon: Monitor, hint: "Every PC, live: status, disks, hardware and remote actions" },
  { id: "games", label: "Games", icon: Gamepad2, hint: "Games on each PC, updates, installs and repairs" },
  { id: "screens", label: "Screen wall", icon: LayoutGrid, hint: "See what every PC shows right now" },
  { id: "activity", label: "Activity", icon: History, hint: "Who did what on which PC" },
  { id: "settings", label: "Kiosk settings", icon: Settings2, hint: "Session end, screensaver, launchers, game loading, troubleshoot" },
]

/** /pc-kiosk: run the cafe's PCs from the desk. Tabs follow ?tab= (pcs | games | screens | activity | settings),
 * and old ?tab=<settings section> links open Kiosk settings on that section. */
export function PcKioskHub() {
  const params = useSearchParams()
  const { selectedCafeId } = useAccess()
  const vendorId = selectedCafeId ? Number(selectedCafeId) : null
  const initial = resolveTab(params.get("tab"), params.get("section"))
  const [tab, setTabState] = useState<HubTab>(initial.tab)
  const [section] = useState(initial.section)
  const [focus, setFocus] = useState<number | null>(params.get("pc") ? Number(params.get("pc")) : null)

  const setTab = useCallback((next: HubTab, pc?: number | null) => {
    setTabState(next)
    const url = new URL(window.location.href)
    url.searchParams.set("tab", next); url.searchParams.delete("section")
    if (pc != null) url.searchParams.set("pc", String(pc)); else url.searchParams.delete("pc")
    window.history.replaceState(window.history.state, "", url.toString())
  }, [])

  const current = TABS.find(t => t.id === tab)!
  return (
    <div className="space-y-4 p-1 sm:p-2">
      <div>
        <h1 className="text-2xl font-semibold">PC Kiosk</h1>
        <p className="text-sm text-muted-foreground">{current.hint}</p>
      </div>
      <div role="tablist" className="flex gap-1 overflow-x-auto border-b">
        {TABS.map(t => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} type="button" onClick={() => setTab(t.id)}
            className={cn("flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 text-sm transition",
              tab === t.id ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
            <t.icon className="h-4 w-4" />{t.label}
          </button>
        ))}
      </div>
      {!vendorId && <p className="text-sm text-muted-foreground">Pick a cafe first.</p>}
      {vendorId && tab === "pcs" && <PcsPanel vendorId={vendorId} onOpenScreens={id => { setFocus(id ?? null); setTab("screens", id ?? null) }} />}
      {vendorId && tab === "games" && <GamesPanel vendorId={vendorId} />}
      {vendorId && tab === "screens" && <ScreensPanel vendorId={vendorId} focusId={focus} onFocus={id => { setFocus(id); setTab("screens", id) }} />}
      {vendorId && tab === "activity" && <ActivityPanel vendorId={vendorId} />}
      {tab === "settings" && <KioskPcSettings vendorId={vendorId} initialTab={(section as KioskTab) || "session"} />}
    </div>
  )
}
