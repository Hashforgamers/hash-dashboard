"use client"
import { type ReactNode } from "react"
import { toast } from "sonner"
import { AlertTriangle, CheckCircle2, CircleSlash, Clock, Loader2, XCircle } from "lucide-react"
import { cafeCall } from "@/lib/cafe-api"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { HELPER_FIX, STATUS_LABELS, statusTone, type CommandStatus, type CreateResult, type Pc } from "@/lib/pc-manage"

/** Sends one allow-listed action to PCs and tells staff, in plain words, what happened. */
export async function sendAction(vendorId: number, action: string, consoleIds: number[] | "all",
  params: Record<string, unknown> = {}, force = false): Promise<CreateResult | null> {
  try {
    const result = await cafeCall<CreateResult>(`/${vendorId}/pc-commands`, { action, console_ids: consoleIds, params, force })
    const sent = result.commands.length
    const label = result.commands[0]?.label || action
    if (action === "screen_watch") return result // the wall renews this by itself; each tile says why it has no picture
    if (result.skipped.length) {
      toast.warning(`${label}: sent to ${sent} PC${sent === 1 ? "" : "s"}, skipped ${result.skipped.length}`, {
        description: result.skipped.slice(0, 4).map(s => `${s.console_name}: ${s.reason}`).join(" · "),
      })
    } else if (action !== "screenshot") {
      toast.success(`${label}: sent to ${sent} PC${sent === 1 ? "" : "s"}`)
    }
    return result
  } catch (e) {
    if (action !== "screen_watch") toast.error(e instanceof Error ? e.message : "Could not send the action")
    return null
  }
}

/** PCs whose Windows helper service is down, how to fix it, and a check that clears the warning once it runs
 * (Sync clock only works through the helper). */
export function HelperWarning({ vendorId, pcs, className }: { vendorId: number; pcs: Pc[]; className?: string }) {
  if (!pcs.length) return null
  const online = pcs.filter(p => p.online).map(p => p.console_id)
  return (
    <div className={cn("rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200", className)}>
      <p className="font-medium"><AlertTriangle className="mr-1 inline h-3.5 w-3.5" />Helper not running{pcs.length > 1 ? `: ${pcs.map(p => p.console_name).join(", ")}` : ""}</p>
      <p className="mt-1 text-xs">Updates, restart, shut down and maintenance won&apos;t work until it&apos;s fixed. {HELPER_FIX}</p>
      <Button size="sm" variant="outline" className="mt-2 h-7 text-xs" disabled={!online.length}
        onClick={() => void sendAction(vendorId, "sync_time", online)}>Already fixed? Check again</Button>
    </div>
  )
}

export function Tone({ tone, children, className }: { tone: "ok" | "warn" | "bad" | "busy" | "off"; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
      tone === "ok" && "bg-emerald-500/15 text-emerald-400",
      tone === "warn" && "bg-amber-500/15 text-amber-300",
      tone === "bad" && "bg-red-500/15 text-red-400",
      tone === "busy" && "bg-primary/15 text-blue-300",
      tone === "off" && "bg-muted text-muted-foreground", className)}>
      <span className={cn("h-1.5 w-1.5 rounded-full",
        tone === "ok" && "bg-emerald-400", tone === "warn" && "bg-amber-300", tone === "bad" && "bg-red-400",
        tone === "busy" && "bg-primary", tone === "off" && "bg-muted-foreground/60")} />
      {children}
    </span>
  )
}

export function StatusChip({ status, progress }: { status: CommandStatus; progress?: number | null }) {
  const tone = statusTone(status)
  const Icon = tone === "ok" ? CheckCircle2 : tone === "bad" ? XCircle : tone === "warn" ? CircleSlash : status === "running" ? Loader2 : Clock
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs",
      tone === "ok" && "text-emerald-400", tone === "bad" && "text-red-400", tone === "warn" && "text-amber-300", tone === "busy" && "text-blue-300")}>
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

const STAT_TINT = {
  ok: { text: "text-emerald-400", tile: "bg-emerald-500/15 text-emerald-400 ring-emerald-400/20" },
  warn: { text: "text-amber-300", tile: "bg-amber-500/15 text-amber-300 ring-amber-300/20" },
  busy: { text: "text-blue-300", tile: "bg-primary/15 text-blue-300 ring-primary/25" },
  bad: { text: "text-red-400", tile: "bg-red-500/15 text-red-400 ring-red-400/20" },
  none: { text: "text-foreground", tile: "bg-white/[0.05] text-muted-foreground ring-white/10" },
}

/** KPI tile: label, big number, optional icon and a hint line. Tone colours the number and icon only. */
export function Stat({ label, value, tone, icon: Icon, hint }: {
  label: string; value: ReactNode; tone?: "warn" | "ok" | "busy" | "bad"; icon?: typeof Clock; hint?: ReactNode
}) {
  const t = STAT_TINT[tone || "none"]
  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/[0.07] bg-[var(--dash-module-surface-bg)] px-4 py-3.5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        {Icon && <span className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-lg ring-1", t.tile)}><Icon className="h-3.5 w-3.5" /></span>}
      </div>
      <p className={cn("mt-1 text-2xl font-semibold leading-none tracking-tight tabular-nums", t.text)}>{value}</p>
      {hint && <p className="mt-1.5 truncate text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}
