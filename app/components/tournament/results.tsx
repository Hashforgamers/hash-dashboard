"use client";

import { useEffect, useState } from "react";
import { Medal } from "lucide-react";
import { SectionSkeleton } from "@/components/ui/section-skeleton";
import { confirmDialog } from "@/app/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { publishResults, savePoints, type PublishedWinner } from "@/lib/event-api";
import { prizeText } from "@/lib/tournament-setup";
import type { TabProps } from "./entries";

const place = (n: number) => ["1st", "2nd", "3rd"][n - 1] || `${n}th`;
const input = "h-[34px] rounded-lg border border-border bg-card px-3 text-[13px] text-foreground focus:outline-none focus:ring-2 focus:ring-primary/60";

export function PointsTab({ detail, token, run, busy }: TabProps) {
  const { event, registrations, standings = [] } = detail;
  const [draft, setDraft] = useState<Record<string, string>>({});
  const rank = new Map(standings.map((s) => [s.team_id, s.rank]));
  const rows = registrations.filter((r) => r.status !== "canceled")
    .sort((a, b) => (rank.get(a.team_id) ?? 999) - (rank.get(b.team_id) ?? 999) || (a.team_name || "").localeCompare(b.team_name || ""));
  const locked = ["draft", "canceled"].includes(event.status);
  const value = (id: string, points?: number | null) => draft[id] ?? (points ?? "").toString();
  const bad = Object.values(draft).some((v) => v.trim() && !/^-?\d+(\.\d{1,2})?$/.test(v.trim()));
  const save = async () => {
    const scores = Object.entries(draft).map(([registration_id, v]) => ({ registration_id, points: v.trim() ? Number(v) : null }));
    if (await run("points", () => savePoints(token, event.id, scores), "Points saved")) setDraft({});
  };
  if (!rows.length) return <p className="py-10 text-center text-[13px] text-muted-foreground">Teams appear here when they enter.</p>;
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-3 px-3 py-2">
            <span className="w-9 text-xs font-semibold tabular-nums text-muted-foreground">{rank.has(r.team_id) ? place(rank.get(r.team_id)!) : ""}</span>
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">{r.team_name || r.contact_name}</span>
            <input aria-label={`Points of ${r.team_name}`} inputMode="decimal" className={`${input} w-24 text-right tabular-nums`} disabled={locked}
              value={value(r.id, r.points)} onChange={(e) => setDraft((d) => ({ ...d, [r.id]: e.target.value }))} />
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">Type each total so far. The website shows the table live after you save.</p>
        <Button type="submit" disabled={!!busy || bad || !Object.keys(draft).length}>Save points</Button>
      </div>
      {bad && <p role="alert" className="text-xs font-medium text-red-400">Points must be numbers.</p>}
    </form>
  );
}

export function ResultsTab({ detail, token, run, busy, winners }: TabProps & { winners: PublishedWinner[] | null }) {
  const { event, registrations, standings = [] } = detail;
  const teams = registrations.filter((r) => r.status !== "canceled");
  const prizes = event.prize_breakdown || [];
  const rows = Math.min(teams.length, Math.max(3, ...prizes.map((p) => p.rank)));
  const [editing, setEditing] = useState(false);
  const [picks, setPicks] = useState<string[] | null>(null);
  // Until staff change something, the positions follow the bracket or the points.
  const suggested = standings.slice(0, rows).map((s) => s.team_id);
  const current = picks || (winners?.length ? Array.from({ length: rows }, (_, i) => winners.find((w) => w.rank === i + 1)?.team_id || "") : suggested);
  const tied = standings.slice(0, rows + 1).some((s, i, all) => i > 0 && all[i - 1].rank === s.rank && all[i - 1].rank <= rows);
  const published = Boolean(winners?.length);

  useEffect(() => { setPicks(null); setEditing(false); }, [winners?.length]);

  if (event.status === "draft" || event.status === "canceled") {
    return <p className="py-10 text-center text-[13px] text-muted-foreground">{event.status === "draft" ? "Publish the tournament first." : "This tournament was canceled."}</p>;
  }
  if (!teams.length) return <p className="py-10 text-center text-[13px] text-muted-foreground">Nobody has entered yet.</p>;
  if (winners === null) return <SectionSkeleton rows={3} label="Loading results" />;

  if (published && !editing) {
    return (
      <div className="mx-auto max-w-lg space-y-3">
        <ol className="space-y-2">
          {winners!.map((w) => {
            const prize = prizes.find((p) => p.rank === w.rank);
            return (
              <li key={w.team_id} className="flex items-center gap-3 rounded-lg border border-border bg-muted/10 px-4 py-3">
                <Medal className={["text-amber-300", "text-zinc-300", "text-orange-400"][w.rank - 1] || "text-muted-foreground"} />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-foreground">{w.team.name}</span>
                  <span className="text-xs text-muted-foreground">{place(w.rank)}{prize ? `, ${prizeText(prize)}` : ""}</span></span>
              </li>
            );
          })}
        </ol>
        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <span>Players see this on the website.</span>
          <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)}>Correct the results</Button>
        </div>
      </div>
    );
  }

  const chosen = current.filter(Boolean);
  const problem = !current[0] ? "Choose who came first." : new Set(chosen).size !== chosen.length ? "A team is chosen twice." : "";
  const publish = async () => {
    const list = current.map((team_id, i) => ({ team_id, rank: i + 1, verified_snapshot: winners.find((w) => w.team_id === team_id)?.verified_snapshot || undefined })).filter((w) => w.team_id);
    if (!published && !(await confirmDialog("Publish the results? This ends the tournament and tells the players."))) return;
    if (await run("publish", () => publishResults(token, event.id, list), "Results are public")) { setEditing(false); setPicks(null); }
  };
  return (
    <div className="mx-auto max-w-lg space-y-3">
      <p className="text-[13px] text-muted-foreground">
        {suggested.length ? `Filled in from the ${event.format === "points_table" ? "points" : "matches"}. Check them, then publish.` : "Choose the winners. If you enter the results of each match or the points, this fills in by itself."}
      </p>
      {tied && <p className="text-xs text-amber-200">Some teams are tied. Check the order.</p>}
      {Array.from({ length: rows }, (_, i) => {
        const prize = prizes.find((p) => p.rank === i + 1);
        return (
          <label key={i} className="flex items-center gap-3">
            <span className="w-28 shrink-0 text-[13px] text-foreground">{place(i + 1)}{prize && <span className="block truncate text-xs text-muted-foreground">{prizeText(prize)}</span>}</span>
            <select className={`${input} min-w-0 flex-1`} value={current[i] || ""} aria-label={`${place(i + 1)} place`}
              onChange={(e) => setPicks(Array.from({ length: rows }, (_, n) => (n === i ? e.target.value : current[n] || "")))}>
              <option value="">{i === 0 ? "Choose a team" : "Nobody"}</option>
              {teams.map((t) => <option key={t.team_id} value={t.team_id}>{t.team_name || t.contact_name}</option>)}
            </select>
          </label>
        );
      })}
      <div className="flex items-center justify-end gap-2 pt-1">
        {problem && <span className="mr-auto text-xs text-muted-foreground">{problem}</span>}
        {published && <Button type="button" variant="outline" onClick={() => { setEditing(false); setPicks(null); }}>Cancel</Button>}
        <Button type="button" onClick={publish} disabled={!!busy || Boolean(problem)}>{published ? "Save correction" : "Publish results"}</Button>
      </div>
    </div>
  );
}
