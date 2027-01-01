"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { playtimePresets } from "@/lib/playtime";
import { cn } from "@/lib/utils";

/** From, to and quick picks, shared by the tabs that take their own dates. */
export function DateRange({ today, from, to, busy, onChange, onShow }: {
  today: string; from: string; to: string; busy: boolean;
  onChange: (from: string, to: string) => void; onShow: (from: string, to: string) => void;
}) {
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onShow(from, to);
      }}
    >
      <label className="text-xs text-muted-foreground">
        From
        <Input className="mt-1 w-40" type="date" value={from} max={today} onChange={(e) => onChange(e.target.value, to)} />
      </label>
      <label className="text-xs text-muted-foreground">
        To
        <Input className="mt-1 w-40" type="date" value={to} max={today} onChange={(e) => onChange(from, e.target.value)} />
      </label>
      <Button type="submit" disabled={busy}>Show report</Button>
      <div className="flex flex-wrap gap-1.5">
        {playtimePresets(today).map((p) => (
          <button
            key={p.label}
            type="button"
            aria-pressed={from === p.from && to === p.to}
            onClick={() => onShow(p.from, p.to)}
            className={cn("rounded-md border px-2.5 py-2 text-xs", from === p.from && to === p.to ? "border-primary bg-primary/10 text-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground")}
          >
            {p.label}
          </button>
        ))}
      </div>
    </form>
  );
}
