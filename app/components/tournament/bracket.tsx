"use client";

import { useState } from "react";
import { Check, Trophy } from "lucide-react";
import { confirmDialog } from "@/app/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ApiError } from "@/lib/http-client";
import { clearBracket, generateBracket, submitAdminMatchResult, type TournamentMatch } from "@/lib/event-api";
import { roundName } from "@/lib/tournament-setup";
import { cn } from "@/lib/utils";
import type { TabProps } from "./entries";

export function BracketTab({ detail, token, run, busy }: TabProps) {
  const { event, registrations, matches } = detail;
  const confirmed = registrations.filter((r) => r.status === "confirmed");
  const waiting = registrations.filter((r) => r.status === "pending").length;
  const here = confirmed.filter((r) => r.checked_in_at).length;
  const [onlyHere, setOnlyHere] = useState(here >= 2);
  const [shuffle, setShuffle] = useState(true);
  const [scoring, setScoring] = useState<TournamentMatch | null>(null);
  const count = onlyHere ? here : confirmed.length;

  if (!matches.length) {
    if (event.status === "canceled" || event.status === "draft") {
      return <p className="py-10 text-center text-[13px] text-muted-foreground">{event.status === "draft" ? "Publish the tournament first." : "This tournament was canceled."}</p>;
    }
    return (
      <div className="mx-auto max-w-lg space-y-4 rounded-xl border border-border bg-muted/10 p-5">
        <div>
          <h3 className="text-base font-semibold text-foreground">Make the bracket</h3>
          <p className="mt-1 text-[13px] text-muted-foreground">Do this when the teams are at the cafe. After it is made you cannot add or take out teams, unless you clear it.</p>
        </div>
        <label className="flex items-start gap-2 text-[13px] text-foreground">
          <input type="checkbox" className="mt-1" checked={onlyHere} onChange={(e) => setOnlyHere(e.target.checked)} />
          <span>Only teams that checked in <span className="text-muted-foreground">({here} of {confirmed.length})</span></span>
        </label>
        <label className="flex items-start gap-2 text-[13px] text-foreground">
          <input type="checkbox" className="mt-1" checked={shuffle} onChange={(e) => setShuffle(e.target.checked)} />
          <span>Random draw <span className="text-muted-foreground">(off: in the order they entered)</span></span>
        </label>
        {waiting > 0 && <p className="text-xs text-amber-200">{waiting} {waiting === 1 ? "entry has" : "entries have"} not paid and will be left out. Mark them paid under Entries first.</p>}
        <Button type="button" disabled={!!busy || count < 2}
          onClick={() => run("bracket", () => generateBracket(token, event.id, { require_check_in: onlyHere, shuffle }), "Bracket is ready")}>
          {count < 2 ? "At least 2 teams are needed" : `Make bracket with ${count} teams`}
        </Button>
      </div>
    );
  }

  const last = Math.max(...matches.map((m) => m.round_number));
  const rounds = Array.from({ length: last }, (_, i) => matches.filter((m) => m.round_number === i + 1).sort((a, b) => a.match_number - b.match_number));
  const champion = rounds[last - 1][0]?.winner_team_name;
  const locked = event.status === "canceled" || event.status === "completed";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-muted-foreground">
          {champion ? <span className="inline-flex items-center gap-1.5 font-semibold text-foreground"><Trophy className="h-4 w-4 text-amber-300" />{champion} won the final</span> : "Click a match to enter its result."}
        </p>
        {!locked && (
          <Button type="button" size="sm" variant="outline" disabled={!!busy}
            onClick={async () => {
              const played = matches.some((m) => m.winner_team_id && !m.is_bye);
              if (!(await confirmDialog(played ? "Clear the bracket? Every match result is lost." : "Clear the bracket? You can then change the teams and make it again."))) return;
              void run("clear", () => clearBracket(token, event.id), "Bracket cleared");
            }}>Clear bracket</Button>
        )}
      </div>
      <div className="flex gap-4 overflow-x-auto pb-3">
        {rounds.map((round, index) => (
          <section key={index} className="flex w-[230px] shrink-0 flex-col" aria-label={roundName(index + 1, last)}>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{roundName(index + 1, last)}</h3>
            <div className="flex flex-1 flex-col justify-around gap-2">
              {round.map((m) => <MatchCard key={m.id} match={m} onOpen={!locked && m.team_a_id && m.team_b_id ? () => setScoring(m) : undefined} />)}
            </div>
          </section>
        ))}
      </div>
      {scoring && (
        <ScoreDialog match={scoring} onClose={() => setScoring(null)} onSaved={() => { setScoring(null); void run("reload", async () => undefined, "Result saved"); }}
          onSave={(values) => submitAdminMatchResult(token, event.id, scoring.id, values)} />
      )}
    </div>
  );
}

export function MatchCard({ match: m, onOpen }: { match: TournamentMatch; onOpen?: () => void }) {
  if (m.is_bye) {
    return <div className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground"><span className="block text-[13px] font-medium text-foreground">{m.team_a_name || m.team_b_name}</span>No opponent, goes to the next round</div>;
  }
  const row = (id: string | null, name: string | null | undefined, score: number | null | undefined) => {
    const won = Boolean(id && m.winner_team_id === id);
    return (
      <span className={cn("flex items-center justify-between gap-2 px-3 py-1.5 text-[13px]", won ? "font-semibold text-foreground" : m.winner_team_id || !id ? "text-muted-foreground" : "text-foreground")}>
        <span className="flex min-w-0 items-center gap-1.5">{won && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-label="Won" />}<span className="truncate">{name || "To be decided"}</span></span>
        <span className="tabular-nums">{score ?? ""}</span>
      </span>
    );
  };
  const ready = Boolean(onOpen) && !m.winner_team_id;
  return (
    <button type="button" disabled={!onOpen} onClick={onOpen}
      className={cn("w-full divide-y divide-border overflow-hidden rounded-lg border bg-card text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60",
        ready ? "border-primary/50 hover:border-primary" : "border-border", onOpen && "hover:bg-muted/40")}>
      {row(m.team_a_id, m.team_a_name, m.team_a_score)}
      {row(m.team_b_id, m.team_b_name, m.team_b_score)}
    </button>
  );
}

export function ScoreDialog({ match: m, onClose, onSave, onSaved }: {
  match: TournamentMatch; onClose: () => void; onSaved: () => void;
  onSave: (values: { winner_team_id: string; team_a_score?: number; team_b_score?: number; force?: boolean }) => Promise<unknown>;
}) {
  const [a, setA] = useState(m.team_a_score?.toString() ?? "");
  const [b, setB] = useState(m.team_b_score?.toString() ?? "");
  const [winner, setWinner] = useState(m.winner_team_id || "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const score = (side: "a" | "b", raw: string) => {
    const value = raw.replace(/\D/g, "").slice(0, 4);
    const [x, y] = side === "a" ? [value, b] : [a, value];
    (side === "a" ? setA : setB)(value);
    if (x && y && Number(x) !== Number(y)) setWinner(Number(x) > Number(y) ? m.team_a_id! : m.team_b_id!);
  };
  const save = async (force = false) => {
    if (!winner) return setError("Choose who won.");
    if (Boolean(a) !== Boolean(b)) return setError("Enter both scores, or leave both empty.");
    setSaving(true);
    setError("");
    try {
      await onSave({ winner_team_id: winner, ...(a && b ? { team_a_score: Number(a), team_b_score: Number(b) } : {}), ...(force ? { force } : {}) });
      onSaved();
    } catch (cause) {
      setSaving(false);
      const code = cause instanceof ApiError ? (cause.details as { code?: string } | null)?.code : undefined;
      const text = cause instanceof Error ? cause.message : "Could not save. Try again.";
      if (code === "later_result_exists" && !force) {
        if (await confirmDialog(`${text} Change it anyway?`)) await save(true);
        return;
      }
      setError(text);
    }
  };

  const side = (id: string, name: string | null | undefined, value: string, set: "a" | "b") => (
    <div className={cn("flex items-center gap-3 rounded-lg border px-3 py-2", winner === id ? "border-primary bg-primary/10" : "border-border")}>
      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-[13px] font-medium text-foreground">
        <input type="radio" name="winner" checked={winner === id} onChange={() => setWinner(id)} /><span className="truncate">{name}</span>
      </label>
      <input aria-label={`Score of ${name}`} inputMode="numeric" placeholder="–" value={value} onChange={(e) => score(set, e.target.value)}
        className="h-[34px] w-16 rounded-lg border border-border bg-card text-center text-[13px] tabular-nums text-foreground focus:outline-none focus:ring-2 focus:ring-primary/60" />
    </div>
  );

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-sm" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>Who won?</DialogTitle></DialogHeader>
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (!saving) void save(); }}>
          {side(m.team_a_id!, m.team_a_name, a, "a")}
          {side(m.team_b_id!, m.team_b_name, b, "b")}
          <p className="text-xs text-muted-foreground">Scores are optional. For a no-show, pick the team that is here.</p>
          {error && <p role="alert" className="text-xs font-medium text-red-400">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save result"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
