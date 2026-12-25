'use client';
import { useEffect, useState } from 'react';
import { Download, Loader2, RefreshCw } from 'lucide-react';
import { InlineSkeleton } from "@/components/ui/section-skeleton"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useAccess } from "@/app/context/AccessContext"
import { kioskUpdatePlan, roleAtLeast } from "@/lib/pc-manage"
import { usePcFleet } from "./pc-manage/pcs-panel"
import { HelperWarning, sendAction } from "./pc-manage/shared"

type Release = { version: string; download_url: string; published_at?: string | null; created_at?: string | null; released_at?: string | null }

const SEEN_KEY = 'hash.kiosk.seenVersion'
const NEW_DAYS = 14

/** "New release" when this version came out in the last two weeks, or this browser hasn't downloaded it yet.
 * It goes away once staff download it. */
function isNew(release: Release, seen: string | null) {
  const stamp = release.published_at || release.released_at || release.created_at
  const age = stamp ? (Date.now() - new Date(stamp).getTime()) / 86_400_000 : NaN
  if (seen === release.version) return false
  return Number.isFinite(age) ? age <= NEW_DAYS : true
}

export function KioskDownload() {
  const [release, setRelease] = useState<Release | null>(null)
  const [loading, setLoading] = useState(true)
  const [seen, setSeen] = useState<string | null>(null)
  useEffect(() => {
    try { setSeen(localStorage.getItem(SEEN_KEY)) } catch {}
    const abort = new AbortController()
    fetch('/api/kiosk-release', { cache: 'no-store', signal: abort.signal })
      .then(r => r.ok ? r.json() : null).then(data => setRelease(data?.data || null)).catch(() => {})
      .finally(() => { if (!abort.signal.aborted) setLoading(false) })
    return () => abort.abort()
  }, [])
  if (loading) return <InlineSkeleton className="h-9 w-40 rounded-md" label="Loading kiosk download" />
  if (!release) return <span className="rounded-md border px-3 py-2 text-muted-foreground">Kiosk download unavailable</span>
  const fresh = isNew(release, seen)
  const markSeen = () => { try { localStorage.setItem(SEEN_KEY, release.version) } catch {} setSeen(release.version) }
  return (
    <>
    <a href={release.download_url} target="_blank" rel="noopener noreferrer" onClick={markSeen}
      title={fresh ? `Kiosk ${release.version} is available for Windows` : `Kiosk ${release.version} for Windows`}
      className="group inline-flex h-9 items-center overflow-hidden rounded-lg border border-white/[0.09] bg-white/[0.03] text-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition-colors hover:border-white/[0.16] hover:bg-white/[0.06]">
      <span className="inline-flex items-center gap-2 px-3 font-medium text-foreground">
        <Download className="h-4 w-4 text-muted-foreground transition-colors group-hover:text-foreground" />
        Download kiosk
      </span>
      <span className="inline-flex h-full items-center gap-2 border-l border-white/[0.07] px-3 text-xs text-muted-foreground">
        <span className="tabular-nums">v{release.version}</span>
        {fresh && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />New
          </span>
        )}
      </span>
    </a>
    <UpdateAllPcs version={release.version} />
    </>
  )
}

const plural = (n: number) => `${n} PC${n === 1 ? "" : "s"}`

/** Owner only: installs the active kiosk release (the same installer as Download kiosk) on every linked PC.
 * Each PC runs it silently when no one is playing; PCs that are off pick it up within 24 hours. */
function UpdateAllPcs({ version }: { version: string }) {
  const { selectedCafeId, activeStaff } = useAccess()
  const isOwner = roleAtLeast(activeStaff?.role, "owner")
  const vendorId = isOwner && selectedCafeId ? Number(selectedCafeId) : null
  const { data, load } = usePcFleet(vendorId)
  const [open, setOpen] = useState(false)
  const [sending, setSending] = useState(false)
  if (!vendorId || !data) return null
  const plan = kioskUpdatePlan(data.items, version)
  const targets = [...plan.send, ...plan.offline]
  const linked = plan.send.length + plan.offline.length + plan.updating.length + plan.current.length + plan.unsupported.length + plan.helper.length
  if (!linked) return null
  const label = plan.updating.length ? `Updating ${plural(plan.updating.length)}`
    : targets.length ? `Update ${plural(targets.length)}` : plan.helper.length ? `Fix helper on ${plural(plan.helper.length)}` : "All PCs up to date"
  const send = async () => {
    setSending(true)
    const result = await sendAction(vendorId, "update_kiosk_app", targets.map(p => p.console_id))
    setSending(false)
    if (result) { setOpen(false); load() }
  }
  return (
    <>
      <Button size="sm" variant="outline" className="h-9 gap-2" disabled={!targets.length && !plan.updating.length && !plan.helper.length}
        title={`Install kiosk v${version} on your PCs from here`} onClick={() => setOpen(true)}>
        {plan.updating.length ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
        {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Install kiosk v{version} on all PCs</DialogTitle>
            <DialogDescription>
              Each PC downloads the installer and installs it on its own. A PC with a gamer on it waits until the session
              ends, then the kiosk restarts on the new version within a minute.
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-1 text-sm">
            {plan.send.length > 0 && <li>{plural(plan.send.length)} will update now: {plan.send.map(p => p.console_name).join(", ")}</li>}
            {plan.offline.length > 0 && <li className="text-amber-300">{plural(plan.offline.length)} offline, will update when turned on (within 24 h): {plan.offline.map(p => p.console_name).join(", ")}</li>}
            {plan.updating.length > 0 && <li className="text-blue-300">{plural(plan.updating.length)} already updating: {plan.updating.map(p => p.console_name).join(", ")}</li>}
            {plan.current.length > 0 && <li className="text-muted-foreground">{plural(plan.current.length)} already on v{version}</li>}
            {plan.unsupported.length > 0 && <li className="text-red-400">{plural(plan.unsupported.length)} on a kiosk too old to update remotely, install by hand once: {plan.unsupported.map(p => p.console_name).join(", ")}</li>}
          </ul>
          {plan.helper.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm text-amber-300">{plural(plan.helper.length)} won&apos;t be sent the update. Fix the helper first: {plan.helper.map(p => p.console_name).join(", ")}</p>
              <HelperWarning vendorId={vendorId} pcs={plan.helper} />
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>Close</Button>
            <Button disabled={!targets.length || sending} onClick={send}>
              {sending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Update {plural(targets.length)}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
