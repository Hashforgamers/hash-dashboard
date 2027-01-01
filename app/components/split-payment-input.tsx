"use client";

import { Input } from "@/components/ui/input";
import { Plus, X } from "lucide-react";
import {
  DESK_SPLIT_MODES, SPLIT_LABELS, fillRest, knowsOwn, paysByPlayer, rupeeText, splitState, squadLines,
  type SplitDraft, type SplitMode, type SplitPlayer, type SquadDraft,
} from "@/lib/split-payment";

const pick = (active: boolean) => `h-8 rounded-md px-2 text-xs font-medium transition-colors disabled:opacity-50 ${active
  ? "bg-primary/15 text-primary ring-1 ring-inset ring-primary/40" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`;

/** One amount box per way of paying, or per squad player with their own way, and how much of the bill is still not covered. */
export default function SplitPaymentInput({ total, value, onChange, modes = DESK_SPLIT_MODES, players = [], disabled, format = rupeeText }: {
  total: number;
  value: SplitDraft;
  onChange: (next: SplitDraft) => void;
  modes?: SplitMode[];
  /** The squad, main person first. With two or more, each player's share can be entered. */
  players?: SplitPlayer[];
  disabled?: boolean;
  format?: (rupees: number) => string;
}) {
  const { leftPaise, invalid, ok } = splitState(value, total, modes, players);
  const byPlayer = paysByPlayer(value, players);
  const squad = value.squad || {};
  const setSquad = (next: SquadDraft) => onChange({ ...value, squad: { ...squad, ...next } });
  const status = invalid ? "Enter amounts in rupees, like 250 or 250.50."
    : ok ? `Adds up to ${format(total)}.`
    : leftPaise > 0 ? `${format(leftPaise / 100)} left to enter.`
    : leftPaise < 0 ? `${format(-leftPaise / 100)} more than the bill.` : "Enter how much was paid each way.";
  return (
    <div className="space-y-1.5 rounded-lg border border-border bg-card p-2.5" role="group" aria-label="Split payment">
      {players.length > 1 && (
        <div className="flex items-center justify-between gap-2 pb-1">
          <div role="radiogroup" aria-label="Split by" className="inline-flex gap-1 rounded-md border border-border bg-muted/20 p-0.5">
            {[true, false].map((option) => (
              <button key={String(option)} type="button" role="radio" aria-checked={byPlayer === option} disabled={disabled}
                onClick={() => setSquad({ byMethod: !option })} className={pick(byPlayer === option)}>{option ? "By player" : "By method"}</button>
            ))}
          </div>
          {byPlayer && knowsOwn(players) ? (
            <div role="radiogroup" aria-label="Amounts" className="inline-flex gap-1">
              {[false, true].map((equally) => {
                const on = Boolean(squad.equally) === equally && !Object.keys(squad.amounts || {}).length;
                return <button key={String(equally)} type="button" role="radio" aria-checked={on} disabled={disabled}
                  onClick={() => setSquad({ equally, amounts: {}, second: [] })} className={pick(on)}>{equally ? "Equal" : "Own amount"}</button>;
              })}
            </div>
          ) : byPlayer && Object.keys(squad.amounts || {}).length > 0 && (
            <button type="button" disabled={disabled} onClick={() => setSquad({ amounts: {}, second: [] })}
              className="text-xs font-medium text-primary hover:underline disabled:opacity-50">Split equally</button>
          )}
        </div>
      )}
      {byPlayer && squadLines(value, total, players).map((line) => {
        const who = line.second ? `${line.player.name}, second payment` : line.player.name;
        const hasSecond = squad.second?.includes(line.player.key);
        return (
          <div key={line.key} className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={`min-w-[5rem] flex-1 truncate text-sm ${line.second ? "pl-3 text-muted-foreground" : "text-foreground"}`} title={line.player.name}>{line.second ? "and also" : line.player.name}</span>
            <button type="button" disabled={disabled || (hasSecond && !line.second)}
              aria-label={line.second ? `Remove ${who}` : `${line.player.name} pays another way too`} title={line.second ? "Remove" : "Pays another way too"}
              onClick={() => {
                if (!line.second) return setSquad({ second: [...(squad.second || []), line.key] });
                const { [line.key]: _gone, ...amounts } = squad.amounts || {};
                setSquad({ second: squad.second?.filter((key) => key !== line.player.key), amounts });
              }}
              className={`grid h-8 w-6 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground ${hasSecond && !line.second ? "invisible" : ""}`}>
              {line.second ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            </button>
            <Input inputMode="decimal" autoComplete="off" placeholder="0" disabled={disabled} aria-label={`Amount from ${who}`} value={line.text}
              onChange={(e) => setSquad({ amounts: { ...squad.amounts, [line.key]: e.target.value } })} className="h-9 w-20 text-right tabular-nums" />
            <div role="radiogroup" aria-label={`How ${who} pays`} className="flex w-full gap-0.5 rounded-md border border-border bg-muted/20 p-0.5 sm:w-auto">
              {modes.map((mode) => (
                <button key={mode} type="button" role="radio" aria-checked={line.mode === mode} disabled={disabled}
                  onClick={() => setSquad({ modes: { ...squad.modes, [line.key]: mode } })} className={`flex-1 sm:flex-none ${pick(line.mode === mode)}`}>{SPLIT_LABELS[mode]}</button>
              ))}
            </div>
          </div>
        );
      })}
      {!byPlayer && modes.map((mode) => (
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
