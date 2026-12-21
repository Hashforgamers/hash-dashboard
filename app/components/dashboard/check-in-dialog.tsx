"use client"
// Check in on the floor map: the booking's console type, its own station
// preselected, one tap + Start. Same start call as before (updateDeviceStatus).
import { useMemo, type ReactNode } from "react"
import { ArrowRightLeft, Loader2, Play, RefreshCw } from "lucide-react"
import { cn } from "@/lib/utils"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useDashboardData } from "@/app/context/DashboardDataContext"
import { buildStations } from "@/lib/station-map"
import { zoomKey } from "@/lib/station-map-storage"
import { FloorCanvas, SELECTED_TILE, SelectedBadge, StateLegend, useStationLayout } from "../station-map/station-picker"
import { StationTile } from "../station-map/station-tile"

export function CheckInMapDialog({ open, title, subtitle, gameId, freeIds, selected, need, loading, submitting, error, onSelect, onStart, onRetry, onClose, note, held = [], changing = false, onChangeStation }: {
  note?: ReactNode // e.g. when a late gamer will stop
  held?: number[] // the station(s) the booking is reserved on
  changing?: boolean
  onChangeStation?: () => void
  open: boolean
  title: string
  subtitle: string
  gameId: number
  freeIds: number[] // stations the server reports free right now (getAllDevice is_available)
  selected: number[]
  need: number
  loading: boolean
  submitting: boolean
  error: string
  onSelect: (id: number) => void
  onStart: () => void
  onRetry: () => void
  onClose: () => void
}) {
  const { vendorId, consoles, landingData } = useDashboardData()
  const layout = useStationLayout(vendorId, open)
  const stations = useMemo(() => open ? buildStations(consoles, landingData, Date.now()).filter(s => s.gameId === gameId || freeIds.includes(s.id)) : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, consoles, landingData, gameId, freeIds.join(",")])
  const free = new Set(freeIds)
  const codes = selected.map(id => stations.find(s => s.id === id)?.code).filter(Boolean).join(", ")
  const ready = selected.length === need && !loading && !submitting
  const codeOf = (id: number) => stations.find(s => s.id === id)?.code || `#${id}`
  const heldCode = held.length === 1 ? codeOf(held[0]) : ""
  const moving = held.length === 1 && selected.length === 1 && selected[0] !== held[0]
  return (
    <Dialog open={open} onOpenChange={next => { if (!next && !submitting) onClose() }}>
      <DialogContent className="flex h-[min(86vh,760px)] w-[min(94vw,1100px)] max-w-none flex-col gap-3 p-5">
        <DialogHeader>
          <DialogTitle className="text-lg">Check in · {title}</DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{subtitle}{need > 1 ? ` · pick ${need} stations` : ""}{heldCode ? ` · held on ${heldCode}` : ""}</span>
            {onChangeStation && !changing && (
              <button type="button" onClick={onChangeStation} disabled={submitting}
                className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5 text-xs font-semibold text-foreground hover:border-primary/60 hover:bg-primary/10">
                <ArrowRightLeft className="h-3 w-3" />Change station
              </button>
            )}
            {changing && <span className="text-xs text-primary">Pick any free {heldCode.split(" ")[0] || "station"} for this booking</span>}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1">
          <FloorCanvas
            entries={stations}
            zones={layout.zones}
            zoomStorageKey={zoomKey(vendorId, `check-in.${gameId}`)}
            loading={loading}
            emptyText="No stations of this type on the floor map."
            toolbar={<span className="text-sm text-muted-foreground">{loading ? "Checking which stations are free…" : `${freeIds.length} free now`}</span>}
            legend={<StateLegend />}
            renderTile={s => {
              const isFree = free.has(s.id)
              const chosen = selected.includes(s.id)
              return <>
                <StationTile code={s.code} icon={s.icon} consoleType={s.type} state={isFree ? "free" : s.state === "free" ? "booked" : s.state}
                  caption={isFree ? (chosen ? "Selected" : "Free") : s.state === "free" ? "Not free" : undefined}
                  title={`${s.code}${s.fullName !== s.code ? ` · ${s.fullName}` : ""}${isFree ? "" : " · not free right now"}`}
                  selected={chosen} disabled={!isFree || submitting} onClick={() => onSelect(s.id)} className={cn(chosen && SELECTED_TILE)} />
                {chosen && <SelectedBadge />}
              </>
            }}
          />
        </div>
        {note}
        {error && (
          <p role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            {error}<button type="button" className="inline-flex items-center gap-1 font-semibold underline" onClick={onRetry}><RefreshCw className="h-3 w-3" />Retry</button>
          </p>
        )}
        <button type="button" disabled={!ready} onClick={onStart}
          className="ui-action-primary inline-flex h-11 items-center justify-center gap-2 rounded-lg text-base font-semibold disabled:opacity-50">
          {submitting ? <><Loader2 className="h-4 w-4 animate-spin" />{moving ? "Moving & starting…" : "Starting…"}</>
            : moving ? <><ArrowRightLeft className="h-4 w-4" />Move {title} to {codes} & start</>
            : <><Play className="h-4 w-4" />{codes ? `Start on ${codes}` : need > 1 ? `Pick ${need} stations` : "Pick a free station"}</>}
        </button>
      </DialogContent>
    </Dialog>
  )
}
