/** Photo suggestions for menu items (hfg-dashboard: extra-services/photo-suggestions). */
export interface MenuPhoto {
  /** Sent back as photo_url when the item is saved. */
  url: string
  thumb_url: string
  title: string
  credit: string
  source: "openfoodfacts" | "pexels"
}

const SOURCES: Record<MenuPhoto["source"], { label: string; href: string }> = {
  openfoodfacts: { label: "Open Food Facts (CC BY-SA)", href: "https://world.openfoodfacts.org" },
  pexels: { label: "Pexels", href: "https://www.pexels.com" },
}

/** The name to search for, or "" while it is too short to give useful photos. */
export function photoSearchName(name: string): string {
  const text = name.trim().replace(/\s+/g, " ")
  return text.length >= 3 ? text : ""
}

export function parseMenuPhotos(payload: unknown): MenuPhoto[] {
  const rows = (payload as { photos?: unknown } | null)?.photos
  if (!Array.isArray(rows)) return []
  return rows.filter((row): row is MenuPhoto =>
    Boolean(row) && row.source in SOURCES
    && [row.url, row.thumb_url].every(url => typeof url === "string" && url.startsWith("https://")))
    .map(row => ({ url: row.url, thumb_url: row.thumb_url, title: String(row.title || "Photo"), credit: String(row.credit || ""), source: row.source }))
}

/** The sites behind the photos on screen, for the credit line both of them ask for. */
export function photoSourceLinks(photos: MenuPhoto[]) {
  return [...new Set(photos.map(photo => photo.source))].map(source => SOURCES[source])
}
