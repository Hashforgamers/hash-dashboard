"use client"

import { useEffect, useState } from "react"
import { Check } from "lucide-react"
import { cn } from "@/lib/utils"
import { getPreferredAuthToken } from "@/lib/auth-session"
import { DASHBOARD_URL } from "@/src/config/env"
import { parseMenuPhotos, photoSearchName, photoSourceLinks, type MenuPhoto } from "@/lib/menu-photos"

/** The photo sites limit searches, so wait until staff pause instead of asking on every letter. */
const PAUSE_MS = 900

/** Photos to pick from for the item name being typed. Shows nothing when there are no matches. */
export function MenuPhotoPicker({ vendorId, name, selected, onSelect, disabled }: {
  vendorId: number
  name: string
  selected: MenuPhoto | null
  onSelect: (photo: MenuPhoto | null) => void
  disabled?: boolean
}) {
  const query = photoSearchName(name)
  const [photos, setPhotos] = useState<MenuPhoto[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!query) {
      setPhotos([])
      setLoading(false)
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setLoading(true)
      let found: MenuPhoto[] = []
      try {
        const res = await fetch(
          `${DASHBOARD_URL}/api/vendor/${vendorId}/extra-services/photo-suggestions?name=${encodeURIComponent(query)}`,
          { signal: controller.signal, headers: { Authorization: `Bearer ${getPreferredAuthToken()}` } },
        )
        if (res.ok) found = parseMenuPhotos(await res.json())
      } catch {
        // Suggestions are a bonus: staff can still upload their own photo.
      }
      if (controller.signal.aborted) return
      setPhotos(found)
      setLoading(false)
    }, PAUSE_MS)
    return () => { clearTimeout(timer); controller.abort() }
  }, [query, vendorId])

  if (!loading && photos.length === 0) return null

  return (
    <div className="space-y-1.5 pt-1" aria-busy={loading}>
      <p className="text-xs text-muted-foreground">{loading ? "Finding photos…" : "Pick a photo, or upload your own below"}</p>
      <div className="grid grid-cols-6 gap-2">
        {loading
          ? Array.from({ length: 6 }, (_, i) => <div key={i} className="aspect-square animate-pulse rounded-md bg-muted/60" />)
          : photos.map(photo => {
            const active = selected?.url === photo.url
            return (
              <button
                key={photo.url}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                aria-label={`Use photo: ${photo.title}`}
                title={`${photo.title} · ${photo.credit}`}
                onClick={() => onSelect(active ? null : photo)}
                className={cn(
                  "relative aspect-square overflow-hidden rounded-md border bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  active ? "border-primary ring-2 ring-primary" : "border-border hover:border-primary/60",
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo.thumb_url}
                  loading="lazy"
                  decoding="async"
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() => setPhotos(list => list.filter(p => p.url !== photo.url))}
                  className={cn("h-full w-full", photo.source === "openfoodfacts" ? "object-contain" : "object-cover")}
                />
                {active && (
                  <span className="absolute right-1 top-1 grid h-4 w-4 place-items-center rounded-full bg-primary text-primary-foreground">
                    <Check className="h-3 w-3" />
                  </span>
                )}
              </button>
            )
          })}
      </div>
      {!loading && (
        <p className="text-xs text-muted-foreground">
          Photos from{" "}
          {photoSourceLinks(photos).map((source, i) => (
            <span key={source.href}>
              {i > 0 && " and "}
              <a href={source.href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">{source.label}</a>
            </span>
          ))}
        </p>
      )}
    </div>
  )
}
