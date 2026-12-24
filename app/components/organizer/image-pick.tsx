"use client";

import { useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { uploadHostImage } from "@/lib/organizer-api";
import { cn } from "@/lib/utils";
import { problem } from "./ui";

/** A picture that uploads as soon as it is picked. */
export function ImagePick({ kind, label, value, disabled, className, onChange }: {
  kind: "banner" | "logo" | "qr"; label: string; value: string; disabled?: boolean; className?: string; onChange: (url: string, publicId: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pick = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setError("");
    try { const saved = await uploadHostImage(file, kind); onChange(saved.url, saved.public_id); } catch (cause) { setError(problem(cause)); }
    setBusy(false);
  };
  return (
    <div className="max-w-full">
      <div className={cn("relative", className)}>
        <label title={label} className={cn("flex h-full w-full flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border border-dashed border-border bg-card text-xs text-muted-foreground focus-within:ring-2 focus-within:ring-primary/60", !disabled && "cursor-pointer hover:border-primary/60")}>
          {busy ? "Uploading…" : value
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={value} alt={label} className={cn("h-full w-full", kind === "banner" ? "object-cover" : "object-contain")} /> : <><ImagePlus className="h-4 w-4" />{label}</>}
          <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label={label} disabled={disabled || busy}
            onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; void pick(file); }} />
        </label>
        {value && !disabled && !busy && <button type="button" aria-label={`Remove ${label.toLowerCase()}`} onClick={() => onChange("", "")} className="absolute -right-2 -top-2 rounded-full border border-border bg-background p-1 text-muted-foreground hover:text-foreground"><X className="h-3 w-3" /></button>}
      </div>
      {error && <p role="alert" className="mt-1 max-w-[220px] text-xs font-medium text-red-400">{error}</p>}
    </div>
  );
}
