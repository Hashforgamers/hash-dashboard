"use client"
import { useRef, useState } from "react"
import { toast } from "sonner"
import { ImagePlus, Loader2, X } from "lucide-react"
import { DASHBOARD_URL } from "@/src/config/env"
import { Button } from "@/components/ui/button"
import { tvHttp } from "@/lib/tv-http"
import { errorText } from "@/lib/ps-tv"

const MAX_IMAGES = 10
const MAX_MB = 10

/** Lock screen pictures: upload from this computer, see them, take one off. */
export function TvImagePicker({ vendorId, urls, disabled, onChange }: { vendorId: number; urls: string[]; disabled?: boolean; onChange: (urls: string[]) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  async function upload(files: File[]) {
    setBusy(true)
    let next = urls
    try {
      for (const file of files.slice(0, MAX_IMAGES - urls.length)) {
        if (file.size > MAX_MB * 1024 * 1024) { toast.error(`${file.name} is over ${MAX_MB} MB`); continue }
        const form = new FormData()
        form.append("image", file)
        next = [...next, (await tvHttp.post(`${DASHBOARD_URL}/api/vendors/${vendorId}/console-devices/images`, form)).data.image_url]
        onChange(next)
      }
    } catch (e) { toast.error(errorText(e)) } finally { setBusy(false); if (input.current) input.current.value = "" }
  }

  return (
    <div className="flex w-64 flex-wrap gap-2">
      {urls.map(url => (
        <div key={url} className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="" className="h-12 w-20 rounded-md border object-cover" />
          <button type="button" aria-label="Remove picture" disabled={disabled} className="absolute -right-1.5 -top-1.5 rounded-full border bg-card p-0.5" onClick={() => onChange(urls.filter(u => u !== url))}><X className="h-3 w-3" /></button>
        </div>
      ))}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={e => void upload(Array.from(e.target.files || []))} />
      <Button type="button" size="sm" variant="outline" disabled={disabled || busy || urls.length >= MAX_IMAGES} onClick={() => input.current?.click()}>
        {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <ImagePlus className="mr-1 h-4 w-4" />}Add pictures
      </Button>
    </div>
  )
}
