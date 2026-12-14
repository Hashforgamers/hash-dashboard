'use client';
import { useEffect, useState } from 'react';
import { Download, Sparkles } from 'lucide-react';
import { InlineSkeleton } from "@/components/ui/section-skeleton"
import { cn } from "@/lib/utils"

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
    <a href={release.download_url} target="_blank" rel="noopener noreferrer" onClick={markSeen}
      title={fresh ? `Kiosk ${release.version} is out. Download it and install on each gaming PC.` : `Kiosk ${release.version} for Windows`}
      className={cn("group relative inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition",
        fresh ? "bg-primary text-primary-foreground shadow-[0_0_0_1px_rgba(255,255,255,0.12),0_8px_24px_-6px_hsl(var(--primary)/0.65)] hover:brightness-110"
              : "border border-white/10 hover:bg-muted")}>
      <Download className="h-4 w-4 transition group-hover:translate-y-0.5" />
      <span>Download kiosk</span>
      <span className={cn("rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums", fresh ? "bg-white/20" : "bg-white/[0.06] text-muted-foreground")}>v{release.version}</span>
      {fresh && (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-black">
          <Sparkles className="h-3 w-3" />New release
        </span>
      )}
      {fresh && (
        <span aria-hidden className="absolute -right-1 -top-1 flex h-3 w-3">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-400 ring-2 ring-background" />
        </span>
      )}
    </a>
  )
}
