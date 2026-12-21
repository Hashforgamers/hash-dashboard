"use client"
import { useEffect, useState } from "react"
import { ImagePlus, RotateCcw } from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { wallpaperProblem } from "@/lib/pc-manage"

/** What the PCs should show: an image picked here (uploaded when sent), the built-in wallpaper, or nothing chosen yet. */
export type WallpaperChoice = { file: File } | { reset: true } | null

export function WallpaperPicker({ value, onChange }: { value: WallpaperChoice; onChange: (v: WallpaperChoice) => void }) {
  const file = value && "file" in value ? value.file : null
  const reset = !!value && "reset" in value
  const [preview, setPreview] = useState<string | null>(null)

  useEffect(() => {
    if (!file) { setPreview(null); return }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  function pick(f: File | undefined) {
    if (!f) return
    const problem = wallpaperProblem(f)
    if (problem) toast.error(problem)
    else onChange({ file: f })
  }

  return (
    <div className="space-y-2">
      <label onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); pick(e.dataTransfer.files[0]) }}
        className={cn("relative flex aspect-video w-full cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden rounded-lg border border-dashed text-sm transition focus-within:ring-2 focus-within:ring-primary hover:border-foreground/30",
          file && "border-solid border-primary/60")}>
        <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Choose a wallpaper image"
          onChange={e => { pick(e.target.files?.[0]); e.target.value = "" }} />
        {preview
          ? <img src={preview} alt="Wallpaper preview" className="absolute inset-0 h-full w-full object-cover" />
          : <><ImagePlus className="h-6 w-6 text-muted-foreground" /><span className="font-medium">Choose an image</span>
              <span className="text-xs text-muted-foreground">JPG, PNG or WEBP up to 10 MB. 1920 × 1080 or larger looks best.</span></>}
      </label>
      <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
        <span className="min-w-0 break-words">{file ? `${file.name}. Click the picture to change it.`
          : reset ? "The PCs go back to the built-in Hash wallpaper." : "Shown on the lock screen and launcher, slightly darkened so text stays readable."}</span>
        <button type="button" aria-pressed={reset} onClick={() => onChange(reset ? null : { reset: true })}
          className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-foreground transition hover:border-foreground/30", reset && "border-primary/60 bg-primary/10")}>
          <RotateCcw className="h-3.5 w-3.5" />Use the default wallpaper
        </button>
      </div>
    </div>
  )
}
