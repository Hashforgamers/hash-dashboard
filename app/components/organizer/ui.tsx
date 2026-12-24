"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import { FieldError, invalidProps } from "@/components/ui/field-error";
import { cn } from "@/lib/utils";

export const input = "h-[34px] w-full rounded-lg border border-border bg-card px-3 text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/60 disabled:opacity-60";
export const area = "w-full rounded-lg border border-border bg-card px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/60";
export const caption = "mb-1 block text-xs font-medium text-muted-foreground";
export const panel = "rounded-xl border border-border bg-muted/10 p-4";

export const shortTime = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
export const place = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
export const problem = (cause: unknown) => (cause instanceof Error ? cause.message : "Something went wrong. Try again.");

/** Label, input and its error. `children` gets the props the input needs. */
export function Field({ id, label, hint, error, className, children }: {
  id: string; label: string; hint?: string; error?: string; className?: string;
  children: (props: { id: string } & ReturnType<typeof invalidProps>) => React.ReactNode;
}) {
  return (
    <div className={className}>
      <label className={caption} htmlFor={id}>{label}</label>
      {children({ id, ...invalidProps(error, `${id}-error`) })}
      <FieldError id={`${id}-error`} message={error} className="mt-1" />
      {hint && !error && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg border border-dashed border-border px-4 py-10 text-center text-[13px] text-muted-foreground">{children}</p>;
}

/** One choice out of a few. */
export function Pill({ on, className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { on: boolean }) {
  return (
    <button type="button" aria-pressed={on} {...props}
      className={cn("min-h-9 rounded-lg border px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:cursor-not-allowed disabled:opacity-40",
        on ? "border-primary bg-primary/15 text-foreground" : "border-border bg-card text-foreground/80 hover:border-primary/50 hover:text-foreground", className)} />
  );
}

/** Runs a write, shows its error as a toast, then reloads. Resolves to false when it failed. */
export type Run = (key: string, action: () => Promise<unknown>, done?: string) => Promise<boolean>;

export function useRun(reload: () => Promise<unknown>): { run: Run; busy: string | null } {
  const [busy, setBusy] = useState<string | null>(null);
  const run: Run = useCallback(async (key, action, done) => {
    setBusy(key);
    let ok = true;
    try {
      await action();
    } catch (cause) {
      toast.error(problem(cause));
      ok = false;
    }
    // Also after an error: a teammate may have changed it.
    await reload().catch(() => undefined);
    setBusy(null);
    if (ok && done) toast.success(done);
    return ok;
  }, [reload]);
  return { run, busy };
}
