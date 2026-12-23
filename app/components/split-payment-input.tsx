"use client";

import { Input } from "@/components/ui/input";
import { DESK_SPLIT_MODES, SPLIT_LABELS, fillRest, rupeeText, splitState, type SplitDraft, type SplitMode } from "@/lib/split-payment";

/** One amount box per way of paying, and how much of the bill is still not covered. */
export default function SplitPaymentInput({ total, value, onChange, modes = DESK_SPLIT_MODES, disabled, format = rupeeText }: {
  total: number;
  value: SplitDraft;
  onChange: (next: SplitDraft) => void;
  modes?: SplitMode[];
  disabled?: boolean;
  format?: (rupees: number) => string;
}) {
  const { leftPaise, invalid, ok } = splitState(value, total, modes);
  const status = invalid ? "Enter amounts in rupees, like 250 or 250.50."
    : ok ? `Adds up to ${format(total)}.`
    : leftPaise > 0 ? `${format(leftPaise / 100)} left to enter.`
    : leftPaise < 0 ? `${format(-leftPaise / 100)} more than the bill.` : "Enter how much was paid each way.";
  return (
    <div className="space-y-1.5 rounded-lg border border-border bg-card p-2.5" role="group" aria-label="Split payment">
      {modes.map((mode) => (
        <div key={mode} className="flex items-center gap-2">
          <label htmlFor={`split-${mode}`} className="w-14 shrink-0 text-sm text-foreground">{SPLIT_LABELS[mode]}</label>
          <Input id={`split-${mode}`} inputMode="decimal" autoComplete="off" placeholder="0" disabled={disabled}
            value={value[mode] || ""} onChange={(e) => onChange({ ...value, [mode]: e.target.value })}
            className="h-9 min-w-0 flex-1 text-right tabular-nums" />
          <button type="button" disabled={disabled || invalid || leftPaise <= 0} aria-label={`Put the rest on ${SPLIT_LABELS[mode]}`}
            onClick={() => onChange(fillRest(value, mode, total, modes))}
            className="h-9 shrink-0 rounded-md border border-border px-2.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-40">Rest</button>
        </div>
      ))}
      <p role="status" className={`text-xs ${ok ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}>{status}</p>
    </div>
  );
}
