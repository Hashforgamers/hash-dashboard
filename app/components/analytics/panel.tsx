import { ArrowDownRight, ArrowUpRight, ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export function Panel({ title, hint, action, children, className }: { title: string; hint?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("gaming-panel min-w-0 rounded-lg border border-border bg-card p-4", className)}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-52">
          <h2 className="section-title text-sm font-semibold text-foreground">{title}</h2>
          {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Change({ value, unit = "%", versus = "vs before" }: { value: number | null | undefined; unit?: string; versus?: string }) {
  if (value === null || value === undefined) return <span className="text-[11px] text-muted-foreground">no earlier data</span>;
  const up = value >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-[11px] font-medium", up ? "text-emerald-400" : "text-red-400")}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {up ? "+" : ""}
      {value}
      {unit} <span className="text-[11px] font-normal text-muted-foreground">{versus}</span>
    </span>
  );
}

/** One headline number. With onClick it opens the lines behind it. */
export function Stat({ label, value, sub, change, onClick }: { label: string; value: string; sub?: string; change?: React.ReactNode; onClick?: () => void }) {
  const box = "gaming-panel flex w-full flex-col min-w-0 rounded-lg border border-border bg-card p-3 text-left";
  const body = (
    <>
      <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        {label} {onClick && <ChevronRight className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />}
      </span>
      <span className="mt-1 block truncate text-2xl font-semibold tabular-nums text-foreground">{value}</span>
      {change && <span className="mt-0.5 block min-h-[16px]">{change}</span>}
      {sub && <span className="mt-0.5 block text-[11px] text-muted-foreground">{sub}</span>}
    </>
  );
  if (!onClick) return <div className={box}>{body}</div>;
  return <button type="button" onClick={onClick} className={cn(box, "group transition-colors hover:border-primary/60 hover:bg-muted/30")}>{body}</button>;
}

/** Extra numbers for owners who want to dig deeper. Closed until asked for, so each tab stays short. */
export function MoreDetails({ children }: { children: React.ReactNode }) {
  return (
    <details className="group">
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-sm text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
        <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true" /> More details
      </summary>
      <div className="mt-4 space-y-4">{children}</div>
    </details>
  );
}
