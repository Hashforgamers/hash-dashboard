import type { SyntheticEvent } from "react"

const UPLOAD = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(v\d+\/.+)$/

/** A Cloudinary photo no wider than `width`, as WebP or AVIF where the browser can show it. Other URLs come back unchanged. */
export function photo(url: string, width: number): string
export function photo(url: string | null | undefined, width: number): string | undefined
export function photo(url: string | null | undefined, width: number) {
  return url ? url.replace(UPLOAD, `$1f_auto,q_auto,c_limit,w_${width}/$2`) : undefined
}

/** onError for an <img> using photo(): shows the original file if the smaller one can't be loaded. */
export const originalPhoto = (url: string | null | undefined) => (event: SyntheticEvent<HTMLImageElement>) => {
  if (url && event.currentTarget.src !== url && photo(url, 1) !== url) event.currentTarget.src = url
}
