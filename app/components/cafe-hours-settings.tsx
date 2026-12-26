"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { TimeField } from "@/app/components/time-field";
import { changedDays, hasSameHours, normalizeOperatingHours, saveOperatingDays, validateOperatingDay, type OperatingDay, type SavedDay } from "@/lib/operating-hours";
import { useTimeFormat } from "@/app/hooks/useTimeFormat";
import { formatClock } from "@/lib/time-format";
import { cn } from "@/lib/utils";

const DAY_NAME: Record<string, string> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };
const SLOT_MINUTES = [15, 30, 45, 60, 90, 120, 180, 240];
const slotLabel = (minutes: number) => (minutes % 60 ? `${minutes} minutes` : `${minutes / 60} hour${minutes === 60 ? "" : "s"}`);
/** Opening and closing at the same time means open 24 hours. */
const allDay = (day: OperatingDay) => day.open === day.close;

function DayTimes({ name, day, disabled, onChange }: { name: string; day: OperatingDay; disabled: boolean; onChange: (change: Partial<OperatingDay>) => void }) {
  const id = `all-day-${name.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2">
      <span className="flex items-center gap-2">
        <Switch id={id} checked={allDay(day)} disabled={disabled} onCheckedChange={(on) => onChange(on ? { open: "00:00", close: "00:00" } : { open: "10:00", close: "23:00" })} />
        <label htmlFor={id} className="text-foreground">Open 24 hours</label>
      </span>
      {!allDay(day) && (
        <div className="flex flex-wrap items-center gap-2">
          <TimeField aria-label={`${name} opening time`} value={day.open} onValueChange={(open) => onChange({ open })} disabled={disabled} />
          <span className="text-muted-foreground">to</span>
          <TimeField aria-label={`${name} closing time`} value={day.close} onValueChange={(close) => onChange({ close })} disabled={disabled} />
        </div>
      )}
    </div>
  );
}

export function CafeHoursSettings({ hours, canEdit, onSaveDay, onSaved }: {
  hours: any[];
  canEdit: boolean;
  /** Saves one day and resolves to what the server stored. */
  onSaveDay: (day: OperatingDay) => Promise<SavedDay>;
  onSaved: (hours: OperatingDay[]) => void;
}) {
  const { format } = useTimeFormat();
  const savedKey = JSON.stringify(normalizeOperatingHours(hours));
  const saved: OperatingDay[] = JSON.parse(savedKey);
  const [draft, setDraft] = useState(saved);
  const [same, setSame] = useState(() => hasSameHours(saved));
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);

  const saving = progress !== null;
  const disabled = !canEdit || saving;
  const changes = changedDays(saved, draft);
  const openDays = draft.filter((day) => day.isEnabled);
  // The row that stands for every open day.
  const model = openDays[0] || draft[0];
  const invalid = changes.map((day) => ({ day, text: validateOperatingDay(day) })).find(({ text }) => text);
  const slots = new Set(openDays.map((day) => day.slotDurationMinutes));
  const slot = slots.size === 1 ? openDays[0].slotDurationMinutes : null;
  const pastMidnight = (day: OperatingDay) => day.isEnabled && !allDay(day) && day.close < day.open;

  const dirty = changes.length > 0;
  // A refresh elsewhere on the page brings in new saved hours but keeps the days being edited.
  const loaded = useRef(savedKey);
  useEffect(() => {
    if (loaded.current === savedKey) return;
    const before: OperatingDay[] = JSON.parse(loaded.current), now: OperatingDay[] = JSON.parse(savedKey);
    loaded.current = savedKey;
    setDraft((prev) => {
      const edited = new Set(changedDays(before, prev).map((day) => day.day));
      return prev.map((day, i) => (edited.has(day.day) ? day : now[i]));
    });
  }, [savedKey]);

  const edit = (change: Partial<OperatingDay>, only?: string) => {
    setMessage(null);
    setDraft((prev) => prev.map((day) => (only ? day.day === only : true) ? { ...day, ...change } : day));
  };
  const toggleDay = (name: string, isEnabled: boolean) => edit(
    same ? { isEnabled, open: model.open, close: model.close, slotDurationMinutes: model.slotDurationMinutes } : { isEnabled }, name);
  const setSameHours = (on: boolean) => {
    setSame(on);
    if (on) edit({ open: model.open, close: model.close, slotDurationMinutes: model.slotDurationMinutes });
  };

  const save = async () => {
    setMessage(null);
    setProgress({ done: 0, total: changes.length });
    const result = await saveOperatingDays(changes, onSaveDay, (done) => setProgress({ done, total: changes.length }));
    if (result.saved.length) {
      const next = normalizeOperatingHours(saved.map((day) => result.saved.find((row) => String(row?.day).trim().toLowerCase().slice(0, 3) === day.day) || day));
      // Days that did not go through keep what was typed, so Save can be pressed again.
      setDraft((prev) => prev.map((day, i) => (changes.findIndex((c) => c.day === day.day) >= result.saved.length ? day : next[i])));
      onSaved(next);
    }
    setProgress(null);
    if (result.error) {
      setMessage({ error: true, text: result.saved.length ? `Saved ${result.saved.length} of ${changes.length} days, then stopped: ${result.error} Press Save to finish the rest.` : result.error });
    } else {
      setMessage({ error: false, text: `Saved.${result.preserved ? ` ${result.preserved} slots that were already booked or held are kept.` : ""}` });
    }
  };

  return (
    <div className="account-split grid items-start gap-4">
    <Card className="account-panel overflow-hidden">
      <CardContent className="space-y-5">
        {!canEdit && <p className="text-muted-foreground">Only the café owner can change the hours.</p>}

        <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
          <label htmlFor="same-hours" className="text-foreground">Same hours every day</label>
          <Switch id="same-hours" checked={same} disabled={disabled} onCheckedChange={setSameHours} />
        </div>

        {same ? (
          <>
            <fieldset disabled={disabled}>
              <legend className="mb-2 font-medium text-foreground">Open on</legend>
              <div className="flex flex-wrap gap-2">
                {draft.map((day) => (
                  <button key={day.day} type="button" aria-pressed={day.isEnabled} aria-label={DAY_NAME[day.day]} onClick={() => toggleDay(day.day, !day.isEnabled)}
                    className={cn("min-h-10 min-w-12 rounded-lg border px-3 font-medium capitalize transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                      day.isEnabled ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground line-through hover:bg-muted")}>{day.day}</button>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">Tap a day to open or close it.</p>
            </fieldset>
            {openDays.length > 0 && <DayTimes name="Every day" day={model} disabled={disabled} onChange={(change) => edit(change)} />}
          </>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {draft.map((day) => (
              <li key={day.day} className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 p-3">
                <span className="flex w-36 shrink-0 items-center gap-2">
                  <Switch id={`open-${day.day}`} checked={day.isEnabled} disabled={disabled} onCheckedChange={(on) => toggleDay(day.day, on)} />
                  <label htmlFor={`open-${day.day}`} className="text-foreground">{DAY_NAME[day.day]}</label>
                </span>
                {day.isEnabled ? <DayTimes name={DAY_NAME[day.day]} day={day} disabled={disabled} onChange={(change) => edit(change, day.day)} /> : <span className="text-muted-foreground">Closed</span>}
              </li>
            ))}
          </ul>
        )}

        {openDays.some(pastMidnight) && <p className="text-xs text-muted-foreground">You close after midnight, so those hours run into the next day.</p>}

        {openDays.length > 0 && (
          <div>
            <label htmlFor="slot-length" className="mb-1 block text-foreground">Length of one booking slot</label>
            <select id="slot-length" value={slot ?? ""} disabled={disabled} onChange={(e) => edit({ slotDurationMinutes: Number(e.target.value) })} className="w-full max-w-xs rounded-md border border-input bg-input px-3 text-foreground">
              {slot === null && <option value="" disabled>Different on some days</option>}
              {[...new Set([...SLOT_MINUTES, ...slots])].sort((a, b) => a - b).map((minutes) => <option key={minutes} value={minutes}>{slotLabel(minutes)}</option>)}
            </select>
            <p className="mt-1 text-xs text-muted-foreground">Your prices are per slot. Check them after changing this.</p>
          </div>
        )}

        {invalid && <p role="alert" className="text-xs font-medium text-red-400">{DAY_NAME[invalid.day.day]}: {invalid.text}</p>}
        {message && <p role={message.error ? "alert" : "status"} className={cn("text-xs font-medium", message.error ? "text-red-400" : "text-emerald-400")}>{message.text}</p>}
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" onClick={() => void save()} disabled={!dirty || Boolean(invalid) || saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {progress ? `Saving day ${Math.min(progress.done + 1, progress.total)} of ${progress.total}…` : "Save"}
            </Button>
            {dirty && !saving && <Button type="button" variant="ghost" onClick={() => { setDraft(saved); setSame(hasSameHours(saved)); setMessage(null); }}>Undo changes</Button>}
            {saving && <span className="text-xs text-muted-foreground">Keep this page open until it is done.</span>}
          </div>
        )}
      </CardContent>
    </Card>
    <Card className="account-panel overflow-hidden">
      <CardContent>
        <h3 className="text-foreground">Your week</h3>
        <ul className="mt-2 divide-y divide-border">
          {draft.map((day) => (
            <li key={day.day} className="flex min-h-10 items-center justify-between gap-3">
              <span className="text-foreground">{DAY_NAME[day.day]}</span>
              <span className={day.isEnabled ? "text-foreground" : "text-muted-foreground"}>{!day.isEnabled ? "Closed" : allDay(day) ? "Open 24 hours" : `${formatClock(day.open, format)} – ${formatClock(day.close, format)}`}</span>
            </li>
          ))}
        </ul>
        {dirty && !saving && <p className="mt-2 text-xs text-amber-300">Not saved yet.</p>}
      </CardContent>
    </Card>
    </div>
  );
}
