"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "@/components/ui/app-link";
import { ArrowRight, BadgeCheck, CalendarClock, Check, Loader2, Sparkles, TicketPercent, TriangleAlert } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useDashboardData } from "@/app/context/DashboardDataContext";
import { useAccess } from "@/app/context/AccessContext";
import {
  CreateResult,
  OfferAction,
  PassAction,
  SmartAction,
  createOffers,
  announceCreated,
  createPass,
  discounted,
  offerWindows,
} from "@/lib/smart-actions";

const inr = (v: number) => `₹${Math.round(v || 0).toLocaleString("en-IN")}`;

/** Whether the signed-in staff member may create what this action creates. */
export function useCanRunAction(action?: SmartAction | null) {
  const { can } = useAccess();
  if (!action) return false;
  return action.type === "offer" ? can("pricing.manage") : can("passes.manage");
}

function Chips<T extends string | number>({ value, options, onChange, format }: {
  value: T; options: readonly T[]; onChange: (v: T) => void; format: (v: T) => string;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={String(o)}
          type="button"
          onClick={() => onChange(o)}
          className={cn(
            "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
            o === value ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:text-foreground",
          )}
        >
          {format(o)}
        </button>
      ))}
    </div>
  );
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      {children}
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

function OfferForm({ action, vendorId, onDone }: { action: OfferAction; vendorId: number; onDone: (r: CreateResult) => void }) {
  const [name, setName] = useState(action.name);
  const [pct, setPct] = useState(action.discount_pct);
  const [weeks, setWeeks] = useState(action.schedule === "weekly" ? action.weeks : 4);
  const [days, setDays] = useState(action.schedule === "range" ? action.days : 7);
  const [ids, setIds] = useState<number[]>(action.consoles.filter((c) => c.selected).map((c) => c.id));
  const [progress, setProgress] = useState<[number, number] | null>(null);

  const windows = useMemo(() => offerWindows(action, { weeks, days }), [action, weeks, days]);
  const total = windows.length * ids.length;

  const submit = async () => {
    setProgress([0, total]);
    const result = await createOffers(vendorId, action, { name, discount_pct: pct, consoleIds: ids, weeks, days }, (d, t) => setProgress([d, t]));
    setProgress(null);
    onDone(result);
  };

  return (
    <>
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-lg border border-primary/25 bg-primary/[0.07] p-3">
          <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <p className="text-sm text-foreground">
            {action.schedule === "weekly"
              ? <>Every <b>{action.weekday_label}</b>, <b>{action.window}</b> for the next {weeks} week{weeks > 1 ? "s" : ""} ({windows.map((w) => w.label).join(", ")}).</>
              : <>Runs all day, <b>{windows[0]?.label}</b>.</>}
          </p>
        </div>
        <Field label="Offer name (gamers see this)">
          <Input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Discount">
          <Chips value={pct} options={[10, 15, 20, 25, 30, 40] as const} onChange={setPct} format={(v) => `${v}% off`} />
        </Field>
        {action.schedule === "weekly" ? (
          <Field label="Repeat for">
            <Chips value={weeks} options={[1, 2, 4, 8] as const} onChange={setWeeks} format={(v) => `${v} week${v > 1 ? "s" : ""}`} />
          </Field>
        ) : (
          <Field label="Run for">
            <Chips value={days} options={[3, 7, 14] as const} onChange={setDays} format={(v) => `${v} days`} />
          </Field>
        )}
        <Field label="Applies to">
          <div className="grid gap-1.5 sm:grid-cols-2">
            {action.consoles.map((c) => {
              const on = ids.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setIds(on ? ids.filter((i) => i !== c.id) : [...ids, c.id])}
                  className={cn("flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm",
                    on ? "border-primary/50 bg-primary/10" : "border-border text-muted-foreground")}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className={cn("grid h-4 w-4 shrink-0 place-items-center rounded border", on ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40")}>
                      {on && <Check className="h-3 w-3" />}
                    </span>
                    <span className="truncate">{c.name}</span>
                  </span>
                  <span className="shrink-0 text-xs">
                    <s className="text-muted-foreground">{inr(c.price)}</s> <b className="text-emerald-400">{inr(discounted(c.price, pct))}</b>
                  </span>
                </button>
              );
            })}
          </div>
        </Field>
      </div>
      <DialogFooter className="mt-2 items-center gap-2 sm:justify-between">
        <p className="text-xs text-muted-foreground">
          {total ? `Creates ${total} offer${total > 1 ? "s" : ""}. You can edit or remove them in Pricing & Offers.` : "Pick at least one console type."}
        </p>
        <button
          type="button"
          disabled={!total || !name.trim() || Boolean(progress)}
          onClick={submit}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {progress ? <><Loader2 className="h-4 w-4 animate-spin" /> Creating {progress[0]}/{progress[1]}…</> : <><TicketPercent className="h-4 w-4" /> Create {total > 1 ? `${total} offers` : "offer"}</>}
        </button>
      </DialogFooter>
    </>
  );
}

function PassForm({ action, vendorId, onDone }: { action: PassAction; vendorId: number; onDone: (r: CreateResult) => void }) {
  const hour = action.hour_option;
  const [mode, setMode] = useState<"date_based" | "hour_based">("date_based");
  const [name, setName] = useState(action.name);
  const [price, setPrice] = useState(String(action.price));
  const [daysValid, setDaysValid] = useState(String(action.days_valid));
  const [hours, setHours] = useState(String(hour?.total_hours ?? 10));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const switchMode = (next: "date_based" | "hour_based") => {
    setMode(next);
    if (next === "hour_based" && hour) {
      setName(hour.name);
      if (hour.price) setPrice(String(hour.price));
      setDaysValid(String(hour.days_valid));
    } else {
      setName(action.name);
      setPrice(String(action.price));
      setDaysValid(String(action.days_valid));
    }
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await createPass(vendorId, {
        name: name.trim(), price: Number(price), days_valid: Number(daysValid), pass_mode: mode,
        total_hours: mode === "hour_based" ? Number(hours) : undefined,
        description: mode === "date_based" ? action.description : `${hours} hours of play, valid ${daysValid} days.`,
      });
      onDone({ created: 1, skipped: [] });
    } catch (e: any) {
      setError(e?.message || "Could not create the pass.");
    } finally {
      setBusy(false);
    }
  };

  const valid = name.trim() && Number(price) > 0 && Number(daysValid) > 0 && (mode === "date_based" || Number(hours) > 0);

  return (
    <>
      <div className="space-y-4">
        <Field label="Pass type">
          <Chips value={mode} options={hour ? (["date_based", "hour_based"] as const) : (["date_based"] as const)} onChange={switchMode}
            format={(v) => (v === "date_based" ? "Unlimited for days" : "Pack of hours")} />
        </Field>
        <Field label="Name">
          <Input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Price (₹)" hint={mode === "date_based" && action.based_on ? `Suggested from ${action.based_on}` : undefined}>
            <Input type="number" min={1} value={price} onChange={(e) => setPrice(e.target.value)} />
          </Field>
          {mode === "hour_based" ? (
            <Field label="Hours included">
              <Input type="number" min={1} value={hours} onChange={(e) => setHours(e.target.value)} />
            </Field>
          ) : (
            <Field label="Valid for (days)">
              <Input type="number" min={1} value={daysValid} onChange={(e) => setDaysValid(e.target.value)} />
            </Field>
          )}
        </div>
        {error && <p className="flex items-center gap-1.5 text-sm text-red-400"><TriangleAlert className="h-4 w-4" /> {error}</p>}
      </div>
      <DialogFooter className="mt-2 items-center gap-2 sm:justify-between">
        <p className="text-xs text-muted-foreground">Goes on sale right away. Edit it any time in Passes.</p>
        <button
          type="button"
          disabled={!valid || busy}
          onClick={submit}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Creating…</> : <><BadgeCheck className="h-4 w-4" /> Create pass</>}
        </button>
      </DialogFooter>
    </>
  );
}

/**
 * Turns a smart hint into the real thing: a prefilled, editable offer or pass,
 * created with the dashboard's existing pricing-offer and pass APIs.
 */
export function SmartActionDialog({ action, title, open, onOpenChange }: {
  action: SmartAction | null | undefined; title?: string; open: boolean; onOpenChange: (open: boolean) => void;
}) {
  const { vendorId } = useDashboardData();
  const [result, setResult] = useState<CreateResult | null>(null);
  useEffect(() => {
    if (open) setResult(null);
  }, [open]);
  if (!action || !vendorId) return null;
  const isOffer = action.type === "offer";
  const manageHref = isOffer ? "/console-pricing" : "/pass";
  // Refresh the lists and tips only once the dialog closes, so nothing re-renders under it.
  const close = (next: boolean) => {
    if (!next && result?.created) announceCreated(action.type);
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" /> {isOffer ? "Create offer" : "Create pass"}
          </DialogTitle>
          <DialogDescription>{title || "Filled in from your own numbers. Change anything before you create it."}</DialogDescription>
        </DialogHeader>
        {result ? (
          <div className="space-y-3">
            <div className={cn("rounded-lg border p-3", result.created ? "border-emerald-500/30 bg-emerald-500/[0.07]" : "border-amber-500/30 bg-amber-500/[0.07]")}>
              <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                {result.created ? <Check className="h-4 w-4 text-emerald-400" /> : <TriangleAlert className="h-4 w-4 text-amber-400" />}
                {result.created
                  ? `${result.created} ${isOffer ? `offer${result.created > 1 ? "s" : ""}` : "pass"} created and live for gamers.`
                  : "Nothing was created."}
              </p>
              {result.skipped.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                  {result.skipped.slice(0, 5).map((s, i) => <li key={i}>Skipped {s.what}: {s.reason}</li>)}
                  {result.skipped.length > 5 && <li>…and {result.skipped.length - 5} more</li>}
                </ul>
              )}
            </div>
            <DialogFooter className="gap-2">
              <button type="button" onClick={() => close(false)} className="rounded-md border border-border px-4 py-2 text-sm text-muted-foreground hover:text-foreground">Close</button>
              <Link href={manageHref} onClick={() => close(false)} className="inline-flex items-center justify-center gap-1 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
                {isOffer ? "See offers" : "See passes"} <ArrowRight className="h-4 w-4" />
              </Link>
            </DialogFooter>
          </div>
        ) : isOffer ? (
          <OfferForm action={action} vendorId={vendorId} onDone={setResult} />
        ) : (
          <PassForm action={action} vendorId={vendorId} onDone={setResult} />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** A button that opens the dialog; renders nothing if there is no action or no permission. */
export function SmartActionButton({ action, title, className, size = "sm" }: {
  action?: SmartAction | null; title?: string; className?: string; size?: "sm" | "md";
}) {
  const [open, setOpen] = useState(false);
  const allowed = useCanRunAction(action);
  if (!action || !allowed) return null;
  const Icon = action.type === "offer" ? TicketPercent : BadgeCheck;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex shrink-0 items-center gap-1.5 rounded-md bg-primary font-medium text-primary-foreground shadow-sm hover:bg-primary/90",
          size === "sm" ? "px-2.5 py-1 text-xs" : "px-3 py-2 text-sm",
          className,
        )}
      >
        <Icon className={size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4"} /> {action.label}
      </button>
      <SmartActionDialog action={action} title={title} open={open} onOpenChange={setOpen} />
    </>
  );
}
