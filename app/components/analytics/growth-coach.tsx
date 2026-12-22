"use client";

import { useMemo, useState } from "react";
import Link from "@/components/ui/app-link";
import { ArrowRight, Check, Clock3, Rocket, Sparkles, UserPlus, Users, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { GrowthPlay } from "@/lib/analytics-api";
import { SmartActionButton } from "@/app/components/smart-action-dialog";

const GOALS = [
  { id: "new", label: "Get new gamers", icon: UserPlus },
  { id: "return", label: "Bring gamers back", icon: Users },
  { id: "quiet", label: "Fill quiet hours", icon: Clock3 },
  { id: "spend", label: "Raise spend per visit", icon: Wallet },
] as const;

type GoalId = (typeof GOALS)[number]["id"];

const DONE_KEY = "growth_coach_done_v1";

function readDone(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(DONE_KEY) || "{}");
  } catch {
    return {};
  }
}

/**
 * Growth coach: pick a goal, get the 3 plays that fit this cafe's own numbers,
 * each with why (the evidence), simple steps and a button to the page that does it.
 */
export function GrowthCoach({ plays, vendorId }: { plays: GrowthPlay[]; vendorId: number }) {
  const [goal, setGoal] = useState<GoalId>("new");
  const [done, setDone] = useState<Record<string, string>>(() => (typeof window === "undefined" ? {} : readDone()));
  const [open, setOpen] = useState<string | null>(null);

  const doneKey = (id: string) => `${vendorId}:${id}`;
  const forGoal = useMemo(() => plays.filter((p) => p.goals.includes(goal)).slice(0, 4), [plays, goal]);
  const top = plays[0];

  const toggleDone = (id: string) => {
    const next = { ...readDone() };
    if (next[doneKey(id)]) delete next[doneKey(id)];
    else next[doneKey(id)] = new Date().toISOString().slice(0, 10);
    localStorage.setItem(DONE_KEY, JSON.stringify(next));
    setDone(next);
  };

  return (
    <div className="space-y-4">
      {top && (
        <div className="rounded-xl border border-primary/30 bg-gradient-to-br from-primary/[0.12] to-transparent p-4">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/20 text-primary">
              <Rocket className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-primary">Your #1 move this week</p>
              <p className="mt-0.5 text-base font-semibold text-foreground">{top.title}</p>
              <p className="mt-1 text-sm text-muted-foreground">{top.why}</p>
              {top.impact && <p className="mt-1 text-xs text-emerald-400">{top.impact}</p>}
            </div>
            <div className="hidden shrink-0 flex-col items-end gap-2 sm:flex">
              <SmartActionButton action={top.action} title={top.title} size="md" />
              <Link
                href={top.cta.href}
                className={top.action
                  ? "inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                  : "inline-flex items-center gap-1 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"}
              >
                {top.cta.label} <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3 sm:hidden">
            <SmartActionButton action={top.action} title={top.title} size="md" />
            <Link href={top.cta.href} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
              {top.cta.label} <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      )}

      <div>
        <p className="mb-2 flex items-center gap-1.5 text-sm font-medium text-foreground">
          <Sparkles className="h-4 w-4 text-primary" /> What do you want to improve?
        </p>
        <div role="tablist" aria-label="Goal" className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {GOALS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              role="tab"
              aria-selected={goal === id}
              onClick={() => setGoal(id)}
              className={cn(
                "flex items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-sm transition-colors",
                goal === id ? "border-primary bg-primary/10 text-foreground" : "border-border bg-card text-muted-foreground hover:bg-muted/50 hover:text-foreground",
              )}
            >
              <Icon className="h-4 w-4 shrink-0" /> {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        {forGoal.map((play, index) => {
          const isDone = Boolean(done[doneKey(play.id)]);
          const expanded = open === play.id || (open === null && index === 0);
          return (
            <article key={play.id} className={cn("rounded-lg border bg-card p-4", isDone ? "border-emerald-500/30 opacity-75" : "border-border")}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Play {index + 1}</p>
                  <h3 className={cn("text-sm font-semibold text-foreground", isDone && "line-through decoration-emerald-500/60")}>{play.title}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => toggleDone(play.id)}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px]",
                    isDone ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" : "border-border text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Check className="h-3 w-3" /> {isDone ? "Done" : "Mark done"}
                </button>
              </div>
              <p className="mt-2 text-sm text-muted-foreground">{play.why}</p>
              {play.impact && <p className="mt-1 text-xs text-emerald-400">{play.impact}</p>}
              {expanded ? (
                <ol className="mt-3 space-y-1.5">
                  {play.steps.map((step, i) => (
                    <li key={i} className="flex gap-2 text-sm text-foreground">
                      <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-muted text-[11px] text-muted-foreground">{i + 1}</span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <button type="button" onClick={() => setOpen(play.id)} className="mt-2 block text-xs font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
                  Show the {play.steps.length} steps
                </button>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <SmartActionButton action={play.action} title={play.title} size="md" />
                <Link href={play.cta.href} className="flex w-fit items-center gap-1 text-sm font-medium text-primary hover:underline">
                  {play.action ? "Or set it up yourself" : play.cta.label} <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </article>
          );
        })}
        {!forGoal.length && <p className="text-sm text-muted-foreground">No plays for this goal yet. Check back once there is more data.</p>}
      </div>
      <p className="text-xs text-muted-foreground">
        Plays are worked out from your own bookings, sales and hours, and refresh every few minutes. Mark one done and check this page again in two weeks to see if it moved the numbers.
      </p>
    </div>
  );
}
