"use client";

import { useState } from "react";
import { Check, Medal } from "lucide-react";
import { confirmDialog } from "@/app/components/confirm-dialog";
import { useHost } from "@/app/components/organizer/shell";
import type { PanelProps } from "@/app/components/organizer/teams";
import { Empty, input, place, shortTime } from "@/app/components/organizer/ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { hostApi, type PrizeWinner } from "@/lib/organizer-api";
import { prizeText } from "@/lib/tournament-setup";
import { cn } from "@/lib/utils";

/** Publish who won, then keep track of every prize until the team has it. */
export function PrizesPanel({ detail, run, busy, base }: PanelProps) {
  const { event, registrations, standings, winners } = detail;
  const { can } = useHost();
  const teams = registrations.filter((r) => r.status !== "canceled");
  const prizes = event.prize_breakdown || [];
  const rows = Math.min(teams.length, Math.max(3, ...prizes.map((p) => p.rank)));
  const [editing, setEditing] = useState(false);
  const [picks, setPicks] = useState<string[] | null>(null);
  const [paying, setPaying] = useState<PrizeWinner | null>(null);

  if (event.status === "draft" || event.status === "canceled") return <Empty>{event.status === "draft" ? "Publish the tournament first." : "This tournament was canceled."}</Empty>;
  if (!teams.length) return <Empty>No teams have entered yet.</Empty>;

  if (winners.length && !editing) {
    return (
      <div className="mx-auto max-w-2xl space-y-3">
        <ol className="space-y-2">
          {winners.map((w) => (
            <li key={w.rank} className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted/10 px-4 py-3">
              <Medal className={["text-amber-300", "text-zinc-300", "text-orange-400"][w.rank - 1] || "text-muted-foreground"} />
              <span className="min-w-[160px] flex-1"><span className="block text-sm font-semibold">{w.team_name}</span><span className="text-xs text-muted-foreground">{place(w.rank)}{w.prize ? `, ${prizeText(w.prize)}` : ""}{w.prize_reference ? ` · ref. ${w.prize_reference}` : ""}</span></span>
              {w.prize && (w.prize_confirmed_at ? <Badge variant="success"><Check className="mr-1 h-3 w-3" />Team confirmed it</Badge> : w.prize_paid_at ? (
                <span className="flex items-center gap-2 text-xs text-muted-foreground">Paid {shortTime(w.prize_paid_at)}
                  {can("manager") && <Button type="button" size="sm" variant="ghost" disabled={!!busy} onClick={async () => { if (await confirmDialog("Mark this prize as not paid?")) void run("unpay", () => hostApi(`${base}/prizes/${w.rank}`, "PATCH", { paid: false }), "Marked as not paid"); }}>Undo</Button>}</span>
              ) : can("manager") ? <Button type="button" size="sm" disabled={!!busy} onClick={() => setPaying(w)}>Mark as paid</Button> : <Badge variant="warning">Not paid yet</Badge>)}
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
          <span>The result is public.{!!event.prize_breakdown?.length && " The team is asked to confirm each prize you mark as paid, and both show on your page."}</span>
          {can("manager") && !winners.some((w) => w.prize_paid_at) && <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)}>Correct the results</Button>}
        </div>
        {paying && <PayDialog winner={paying} onClose={() => setPaying(null)} onPaid={async (reference) => { if (await run("pay", () => hostApi(`${base}/prizes/${paying.rank}`, "PATCH", { paid: true, reference }), "Prize marked as paid")) setPaying(null); }} />}
      </div>
    );
  }
  if (!can("manager")) return <Empty>A manager publishes the results here.</Empty>;

  const suggested = standings.slice(0, rows).map((s) => s.team_id);
  const current = picks || (winners.length ? Array.from({ length: rows }, (_, i) => winners.find((w) => w.rank === i + 1)?.team_id || "") : suggested);
  const tied = standings.slice(0, rows + 1).some((s, i, all) => i > 0 && all[i - 1].rank === s.rank && all[i - 1].rank <= rows);
  const chosen = current.filter(Boolean);
  const wrong = !current[0] ? "Choose who came first." : new Set(chosen).size !== chosen.length ? "A team is chosen twice." : "";
  const stage = detail.stages[detail.stages.length - 1];
  const left = stage ? stage.groups.flatMap((g) => g.lobbies).filter((l) => !l.results_at).length : detail.matches.filter((m) => !m.winner_team_id && !m.is_bye).length;
  const publish = async () => {
    if (!winners.length && !(await confirmDialog(`${left ? `${left} ${left === 1 ? "match has" : "matches have"} no result yet. ` : ""}Publish the results? This ends the tournament and tells the teams.`))) return;
    const list = current.map((team_id, i) => ({ team_id, rank: i + 1 })).filter((w) => w.team_id);
    if (await run("publish", () => hostApi(`${base}/winners`, "POST", { winners: list }), "Results are public")) { setEditing(false); setPicks(null); }
  };
  return (
    <div className="mx-auto max-w-lg space-y-3">
      <p className="text-[13px] text-muted-foreground">{suggested.length ? "Filled in from the matches. Check them, then publish." : "Choose the winners. When you enter match results, this fills in by itself."}</p>
      {tied && <p className="text-xs text-amber-200">Some teams are tied. Check the order.</p>}
      {Array.from({ length: rows }, (_, i) => {
        const prize = prizes.find((p) => p.rank === i + 1);
        return (
          <label key={i} className="flex items-center gap-3">
            <span className="w-28 shrink-0 text-[13px]">{place(i + 1)}{prize && <span className="block truncate text-xs text-muted-foreground">{prizeText(prize)}</span>}</span>
            <select className={cn(input, "min-w-0 flex-1")} value={current[i] || ""} aria-label={`${place(i + 1)} place`} onChange={(e) => setPicks(Array.from({ length: rows }, (_, n) => (n === i ? e.target.value : current[n] || "")))}>
              <option value="">{i === 0 ? "Choose a team" : "Nobody"}</option>
              {teams.map((t) => <option key={t.team_id} value={t.team_id}>{t.team_name || t.contact_name}</option>)}
            </select>
          </label>
        );
      })}
      <div className="flex items-center justify-end gap-2 pt-1">
        {wrong && <span className="mr-auto text-xs text-muted-foreground">{wrong}</span>}
        {winners.length > 0 && <Button type="button" variant="outline" onClick={() => { setEditing(false); setPicks(null); }}>Cancel</Button>}
        <Button type="button" onClick={publish} disabled={!!busy || Boolean(wrong)}>{winners.length ? "Save correction" : "Publish results"}</Button>
      </div>
    </div>
  );
}

function PayDialog({ winner, onClose, onPaid }: { winner: PrizeWinner; onClose: () => void; onPaid: (reference: string) => Promise<void> }) {
  const [reference, setReference] = useState("");
  const [saving, setSaving] = useState(false);
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-sm" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>Did {winner.team_name} get the prize?</DialogTitle></DialogHeader>
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); setSaving(true); await onPaid(reference.trim()); setSaving(false); }}>
          <p className="text-[13px] text-muted-foreground">{prizeText(winner.prize!)}. Pay the team first, then mark it here. The team is asked to confirm it.</p>
          <div><label htmlFor="pay-ref" className="mb-1 block text-xs font-medium text-muted-foreground">UPI or bank reference (optional, only you see it)</label><input id="pay-ref" className={input} maxLength={120} value={reference} onChange={(e) => setReference(e.target.value)} /></div>
          <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Not yet</Button><Button type="submit" disabled={saving}>{saving ? "Saving…" : "Yes, paid"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
