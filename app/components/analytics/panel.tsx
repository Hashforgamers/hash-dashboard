import { ArrowDownRight, ArrowUpRight, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export function Panel({ title, hint, action, children, className }: { title: string; hint?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("gaming-panel min-w-0 rounded-lg border border-border bg-card p-4", className)}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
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
      {unit} <span className="font-normal text-muted-foreground">{versus}</span>
    </span>
  );
}

export function Stat({ label, value, sub, change }: { label: string; value: string; sub?: string; change?: React.ReactNode }) {
  return (
    <div className="gaming-panel min-w-0 rounded-lg border border-border bg-card p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">{value}</p>
      {change && <div className="mt-0.5 min-h-[16px]">{change}</div>}
      {sub && <p className="mt-0.5 text-[11px] text-muted-foreground">{sub}</p>}
    </div>
  );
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
