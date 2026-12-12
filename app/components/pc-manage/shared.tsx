"use client"
import { type ReactNode } from "react"
import { toast } from "sonner"
import { CheckCircle2, CircleSlash, Clock, Loader2, XCircle } from "lucide-react"
import { cafeCall } from "@/lib/cafe-api"
import { cn } from "@/lib/utils"
import { STATUS_LABELS, statusTone, type CommandStatus, type CreateResult } from "@/lib/pc-manage"

/** Sends one allow-listed action to PCs and tells staff, in plain words, what happened. */
export async function sendAction(vendorId: number, action: string, consoleIds: number[] | "all",
  params: Record<string, unknown> = {}, force = false): Promise<CreateResult | null> {
  try {
    const result = await cafeCall<CreateResult>(`/${vendorId}/pc-commands`, { action, console_ids: consoleIds, params, force })
    const sent = result.commands.length
    const label = result.commands[0]?.label || action
    if (result.skipped.length) {
      toast.warning(`${label}: sent to ${sent} PC${sent === 1 ? "" : "s"}, skipped ${result.skipped.length}`, {
        description: result.skipped.slice(0, 4).map(s => `${s.console_name}: ${s.reason}`).join(" · "),
      })
    } else if (action !== "screen_watch" && action !== "screenshot") {
      toast.success(`${label}: sent to ${sent} PC${sent === 1 ? "" : "s"}`)
    }
    return result
  } catch (e) {
    if (action !== "screen_watch") toast.error(e instanceof Error ? e.message : "Could not send the action")
    return null
  }
}

export function Tone({ tone, children, className }: { tone: "ok" | "warn" | "bad" | "busy" | "off"; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
      tone === "ok" && "bg-emerald-500/15 text-emerald-400",
      tone === "warn" && "bg-amber-500/15 text-amber-300",
      tone === "bad" && "bg-red-500/15 text-red-400",
      tone === "busy" && "bg-sky-500/15 text-sky-300",
      tone === "off" && "bg-muted text-muted-foreground", className)}>
      <span className={cn("h-1.5 w-1.5 rounded-full",
        tone === "ok" && "bg-emerald-400", tone === "warn" && "bg-amber-300", tone === "bad" && "bg-red-400",
        tone === "busy" && "bg-sky-300", tone === "off" && "bg-muted-foreground/60")} />
      {children}
    </span>
  )
}

export function StatusChip({ status, progress }: { status: CommandStatus; progress?: number | null }) {
  const tone = statusTone(status)
  const Icon = tone === "ok" ? CheckCircle2 : tone === "bad" ? XCircle : tone === "warn" ? CircleSlash : status === "running" ? Loader2 : Clock
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs",
      tone === "ok" && "text-emerald-400", tone === "bad" && "text-red-400", tone === "warn" && "text-amber-300", tone === "busy" && "text-sky-300")}>
      <Icon className={cn("h-3.5 w-3.5", status === "running" && "animate-spin")} />
      {STATUS_LABELS[status]}{status === "running" && progress != null ? ` ${progress}%` : ""}
    </span>
  )
}

export function Empty({ icon: Icon, title, children }: { icon: typeof Clock; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-14 text-center">
      <Icon className="h-8 w-8 text-muted-foreground" />
      <p className="mt-3 font-medium">{title}</p>
      {children && <div className="mt-1 max-w-md text-sm text-muted-foreground">{children}</div>}
    </div>
  )
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: "warn" | "ok" | "busy" }) {
  return (
    <div className="rounded-xl border bg-card px-4 py-3">
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={cn("mt-0.5 text-xl font-semibold", tone === "warn" && "text-amber-300", tone === "ok" && "text-emerald-400", tone === "busy" && "text-sky-300")}>{value}</p>
    </div>
  )
}
