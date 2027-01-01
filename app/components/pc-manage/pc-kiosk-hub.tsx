"use client"
import { useCallback, useEffect } from "react"
import Link from "@/components/ui/app-link"
import { useRouter, useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { SectionTabs, SectionTitle } from "@/app/components/section-tabs"
import { Gamepad2, History, Monitor, Settings2 } from "lucide-react"
import { useAccess } from "@/app/context/AccessContext"
import { KioskPcSettings, type KioskTab } from "@/app/components/kiosk-pc-settings"
import { resolveTab, type HubTab, type PcView } from "@/lib/pc-manage"
import { PcsPanel } from "./pcs-panel"
import { ActivityPanel } from "./activity-panel"

type HubSection = Exclude<HubTab, "games" | "screens">
const TABS: { id: HubSection; label: string; icon: typeof Monitor; hint: string }[] = [
  { id: "pcs", label: "PCs", icon: Monitor, hint: "Every PC, live: who is playing, health, screens and remote control" },
  { id: "activity", label: "Activity", icon: History, hint: "Who did what on which PC" },
  { id: "settings", label: "Kiosk settings", icon: Settings2, hint: "Session end, screensaver, launchers, game loading, staff test, troubleshoot" },
]

/** /pc-kiosk: run the cafe's PCs from the desk. The page follows the URL: ?tab= (pcs | activity | settings),
 * ?view= (cards | screens) and ?pc= (the PC open on the screen wall), so the PC Kiosk menu link always brings
 * you back to the PC cards. Old ?tab=screens links open the screen wall, old ?tab=<settings section> links
 * open Kiosk settings on that section, and old ?tab=games links go to Games (/games?view=pcs). */
export function PcKioskHub() {
  const params = useSearchParams()
  const router = useRouter()
  const { selectedCafeId } = useAccess()
  const vendorId = selectedCafeId ? Number(selectedCafeId) : null
  const resolved = resolveTab(params.get("tab"), params.get("section"))
  const tab: HubSection = resolved.tab === "games" || resolved.tab === "screens" ? "pcs" : resolved.tab
  const viewParam = params.get("view")
  const view: PcView = resolved.tab === "screens" || viewParam === "screens" ? "screens" : "cards"
  const pcParam = params.get("pc")
  const focus = view === "screens" && pcParam && Number.isFinite(Number(pcParam)) ? Number(pcParam) : null

  useEffect(() => { if (resolved.tab === "games") router.replace("/games?view=pcs") }, [resolved.tab, router])

  // Next keeps useSearchParams in step with history.replaceState, so this is all the state the page needs.
  const go = useCallback((next: { tab?: HubSection; view?: PcView; pc?: number | null }) => {
    const url = new URL(window.location.href)
    const t = next.tab ?? tab
    url.searchParams.set("tab", t); url.searchParams.delete("section")
    const v = next.view ?? view
    if (t === "pcs" && v === "screens") url.searchParams.set("view", "screens"); else url.searchParams.delete("view")
    const pc = next.pc === undefined ? focus : next.pc
    if (t === "pcs" && v === "screens" && pc != null) url.searchParams.set("pc", String(pc)); else url.searchParams.delete("pc")
    window.history.replaceState(null, "", url.toString())
  }, [tab, view, focus])

  const setView = useCallback((v: PcView, pc?: number | null) => go({ tab: "pcs", view: v, pc: pc ?? null }), [go])

  const current = TABS.find(t => t.id === tab)!
  return (
    <div className="space-y-5 p-1 sm:p-2">
      <SectionTitle icon={Monitor} title="PC Kiosk" description={current.hint}
        actions={<Button asChild size="sm" variant="outline"><Link href="/games?view=pcs"><Gamepad2 className="mr-1.5 h-4 w-4" />Games on PCs</Link></Button>} />
      <SectionTabs label="PC Kiosk" tabs={TABS} value={tab} onChange={id => go({ tab: id })} />
      {!vendorId && <p className="text-sm text-muted-foreground">Pick a cafe first.</p>}
      {vendorId && tab === "pcs" && <PcsPanel vendorId={vendorId} view={view} onView={setView} focusId={focus} onFocus={id => go({ pc: id })} />}
      {vendorId && tab === "activity" && <ActivityPanel vendorId={vendorId} />}
      {tab === "settings" && <KioskPcSettings vendorId={vendorId} initialTab={(resolved.section as KioskTab) || "session"} />}
    </div>
  )
}
