"use client"
import { useCallback, useEffect, useState } from "react"
import { Loader2 } from "lucide-react"
import { DASHBOARD_URL } from "@/src/config/env"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useSocket } from "@/app/context/SocketContext"
import { tvHttp } from "@/lib/tv-http"
import { ago, errorText, type TvReport, type TvStation } from "@/lib/ps-tv"

const SECTIONS: [string, string][] = [["app", "App"], ["network", "Network"], ["storage", "Storage"], ["permissions", "Permissions"], ["hdmi", "HDMI"]]
const show = (value: unknown) => (value === true ? "Yes" : value === false ? "No" : value == null ? "Unknown" : typeof value === "object" ? JSON.stringify(value) : String(value))
const words = (key: string) => { const text = key.replace(/([A-Z])/g, " $1").replaceAll("_", " ").toLowerCase(); return text.charAt(0).toUpperCase() + text.slice(1) }

/** The TV's own account of itself, for finding a fault without walking to it. */
export function TvReportDialog({ vendorId, station, block, onAsk, onClose }: { vendorId: number; station: TvStation; block: string | null; onAsk: () => Promise<void>; onClose: () => void }) {
  const { socket } = useSocket()
  const [reports, setReports] = useState<TvReport[] | null>(null)
  const [index, setIndex] = useState(0)
  const [error, setError] = useState("")
  const deviceId = station.device!.deviceId
  const waiting = (station.actions || []).find(a => a.commandType === "SEND_REPORT")

  const load = useCallback(async () => {
    try { setReports((await tvHttp.get(`${DASHBOARD_URL}/api/vendors/${vendorId}/console-devices/${deviceId}/reports`)).data.reports); setIndex(0); setError("") }
    catch (e) { setError(errorText(e)) }
  }, [vendorId, deviceId])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (!socket) return
    const update = (p: { device_id?: number; reason?: string }) => { if (p?.device_id === deviceId && p.reason === "report") void load() }
    socket.on("console_device.updated", update)
    return () => { socket.off("console_device.updated", update) }
  }, [socket, deviceId, load])

  const report = reports?.[index]
  const errors = (Array.isArray(report?.report.errors) ? report!.report.errors : []) as { at?: string; message?: string }[]
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>{station.stationName} · TV reports</DialogTitle>
          <DialogDescription>{block ? `Can't ask for a report: ${block}.` : waiting ? (waiting.waiting ? "The TV will send a report when it is back online." : "Waiting for the TV to answer.") : "Ask the TV for its log, network and storage. It takes a few seconds."}</DialogDescription></DialogHeader>
        {error && <p className="text-sm text-red-400">{error}</p>}
        {!reports && !error && <div className="flex justify-center p-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}
        {reports && !reports.length && <p className="py-6 text-center text-sm text-muted-foreground">This TV has not sent a report yet.</p>}
        {report && (
          <div className="space-y-3 text-sm">
            <select aria-label="Report" className="h-9 rounded-md border bg-transparent px-2" value={index} onChange={e => setIndex(Number(e.target.value))}>
              {reports!.map((r, i) => <option key={r.id} value={i}>{ago(r.createdAt)}{r.requested ? "" : " (sent by the TV itself)"}</option>)}
            </select>
            <div className="grid gap-3 sm:grid-cols-2">
              {SECTIONS.filter(([key]) => report.report[key]).map(([key, title]) => (
                <div key={key} className="rounded-lg border px-3 py-2"><p className="mb-1 font-medium">{title}</p>
                  {Object.entries(report.report[key] as Record<string, unknown>).map(([k, v]) => <p key={k} className="flex justify-between gap-3 text-xs"><span className="text-muted-foreground">{words(k)}</span><span className="min-w-0 break-all text-right">{show(v)}</span></p>)}
                </div>
              ))}
            </div>
            {errors.length > 0 && <div className="rounded-lg border px-3 py-2"><p className="mb-1 font-medium">Last errors</p>{errors.map((x, i) => <p key={i} className="break-words text-xs text-amber-300">{x.at ? `${ago(x.at)}: ` : ""}{show(x.message ?? x)}</p>)}</div>}
            {report.log && <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-lg border bg-muted/40 p-3 text-[11px]">{report.log}</pre>}
          </div>
        )}
        <DialogFooter><Button variant="ghost" onClick={onClose}>Close</Button><Button disabled={!!block || !!waiting} onClick={() => void onAsk()}>Get a new report</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
