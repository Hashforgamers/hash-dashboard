"use client";

import { useState } from "react";
import { CalendarClock, ExternalLink, KeyRound, Trophy } from "lucide-react";
import { confirmDialog } from "@/app/components/confirm-dialog";
import { RoomDialog } from "@/app/components/organizer/room";
import { useHost } from "@/app/components/organizer/shell";
import type { PanelProps } from "@/app/components/organizer/teams";
import { Empty, Field, input, problem, shortTime } from "@/app/components/organizer/ui";
import { MatchCard, ScoreDialog } from "@/app/components/tournament/bracket";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FieldError } from "@/components/ui/field-error";
import { hostApi, type HostMatch } from "@/lib/organizer-api";
import { safeLink } from "@/lib/organizer-setup";
import { localDateTime, roundName } from "@/lib/tournament-setup";

export function KnockoutPanel({ detail, run, busy, base }: PanelProps) {
  const { event, registrations, matches } = detail;
  const { can } = useHost();
  const confirmed = registrations.filter((r) => r.status === "confirmed");
  const waiting = registrations.filter((r) => r.status === "pending").length;
  const here = confirmed.filter((r) => r.checked_in_at).length;
  const [onlyHere, setOnlyHere] = useState(here >= 2);
  const [shuffle, setShuffle] = useState(true);
  const [scoring, setScoring] = useState<HostMatch | null>(null);
  const [room, setRoom] = useState<HostMatch | null>(null);
  const [round, setRound] = useState<number | null>(null);
  const count = onlyHere ? here : confirmed.length;

  if (event.status === "draft") return <Empty>Publish the tournament first.</Empty>;
  if (!matches.length) {
    if (event.status === "canceled") return <Empty>This tournament was canceled.</Empty>;
    if (!can("manager")) return <Empty>A manager makes the bracket when entries are complete.</Empty>;
    return (
      <div className="mx-auto max-w-lg space-y-4 rounded-xl border border-border bg-muted/10 p-5">
        <div><h3 className="text-base font-semibold">Make the bracket</h3><p className="mt-1 text-[13px] text-muted-foreground">Do this when entries are complete. After that you cannot add or take out teams, unless you clear it.</p></div>
        <label className="flex items-start gap-2 text-[13px]"><input type="checkbox" className="mt-1" checked={onlyHere} onChange={(e) => setOnlyHere(e.target.checked)} /><span>Only teams that checked in <span className="text-muted-foreground">({here} of {confirmed.length})</span></span></label>
        <label className="flex items-start gap-2 text-[13px]"><input type="checkbox" className="mt-1" checked={shuffle} onChange={(e) => setShuffle(e.target.checked)} /><span>Random draw <span className="text-muted-foreground">(off: in the order they entered)</span></span></label>
        {waiting > 0 && <p className="text-xs text-amber-200">{waiting} {waiting === 1 ? "team is" : "teams are"} still waiting and will be left out. Accept them under Teams first.</p>}
        <Button type="button" disabled={!!busy || count < 2} onClick={() => run("bracket", () => hostApi(`${base}/bracket`, "POST", { require_check_in: onlyHere, shuffle }), "The bracket is ready")}>{count < 2 ? "At least 2 teams are needed" : `Make bracket with ${count} teams`}</Button>
      </div>
    );
  }

  const last = Math.max(...matches.map((m) => m.round_number));
  const rounds = Array.from({ length: last }, (_, i) => matches.filter((m) => m.round_number === i + 1).sort((a, b) => a.match_number - b.match_number));
  const champion = rounds[last - 1][0]?.winner_team_name;
  const locked = event.status === "canceled" || event.status === "completed";
  const attention = matches.filter((m) => !m.winner_team_id && (m.disputes.length || m.reports.length));
  const name = (m: HostMatch, id: string | null) => (id === m.team_a_id ? m.team_a_name : id === m.team_b_id ? m.team_b_name : null) || "Unknown team";

  return (
    <div className="space-y-4">
      {attention.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-[13px] font-semibold">Results sent by the teams</h3>
          {attention.map((m) => (
            <div key={m.id} className="space-y-2 rounded-lg border border-amber-400/40 bg-amber-500/[0.07] px-3 py-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex flex-wrap items-center gap-2 text-[13px] font-semibold">{m.team_a_name} vs {m.team_b_name}{m.disputes.length > 0 && <Badge variant="danger">Disputed</Badge>}<span className="font-normal text-muted-foreground">{roundName(m.round_number, last)}</span></span>
                <Button type="button" size="sm" disabled={!!busy} onClick={() => setScoring(m)}>Decide</Button>
              </div>
              {m.reports.map((r, i) => (
                <p key={i} className="text-muted-foreground"><span className="text-foreground">{r.team_name}</span> says {name(m, r.winner_team_id)} won{r.team_a_score != null && r.team_b_score != null ? ` ${r.team_a_score}:${r.team_b_score}` : ""}, {shortTime(r.created_at)}.
                  {r.notes ? ` “${r.notes}”` : ""}{safeLink(r.screenshot_url) && <a href={safeLink(r.screenshot_url)!} target="_blank" rel="noopener noreferrer nofollow" className="ml-1.5 inline-flex items-center gap-1 text-primary hover:underline">Proof<ExternalLink className="h-3 w-3" /></a>}</p>
              ))}
              {m.disputes.filter((d) => d.reason !== "Captain result mismatch").map((d, i) => <p key={`d${i}`} className="text-amber-100"><span className="font-semibold">{d.team_name}</span> disputes it: {d.reason || "no reason given"}</p>)}
            </div>
          ))}
        </section>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-muted-foreground">{champion ? <span className="inline-flex items-center gap-1.5 font-semibold text-foreground"><Trophy className="h-4 w-4 text-amber-300" />{champion} won the final</span> : "Click a match to enter its result."}</p>
        {!locked && can("manager") && <Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={async () => {
          const played = matches.some((m) => m.winner_team_id && !m.is_bye);
          if (await confirmDialog(played ? "Clear the bracket? Every match result is lost." : "Clear the bracket? You can then change the teams and make it again.")) void run("clear", () => hostApi(`${base}/bracket`, "DELETE"), "Bracket cleared");
        }}>Clear bracket</Button>}
      </div>
      <div className="flex gap-4 overflow-x-auto pb-3">
        {rounds.map((list, index) => (
          <section key={index} className="flex w-[250px] shrink-0 flex-col" aria-label={roundName(index + 1, last)}>
            <h3 className="mb-2 flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{roundName(index + 1, last)}
              {!locked && list.some((m) => !m.winner_team_id) && <button type="button" onClick={() => setRound(index + 1)} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium normal-case tracking-normal text-primary hover:bg-primary/10"><CalendarClock className="h-3.5 w-3.5" />Set times</button>}</h3>
            <div className="flex flex-1 flex-col justify-around gap-2.5">
              {list.map((m) => (
                <div key={m.id}>
                  <MatchCard match={m} onOpen={!locked && m.team_a_id && m.team_b_id ? () => setScoring(m) : undefined} />
                  {!m.is_bye && !m.winner_team_id && !locked && (
                    <button type="button" onClick={() => setRoom(m)} className="mt-1 flex w-full items-center justify-between gap-2 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted/30 hover:text-foreground">
                      <span>{m.scheduled_at ? shortTime(m.scheduled_at) : "No time yet"}</span>
                      <span className="inline-flex items-center gap-1"><KeyRound className="h-3 w-3" />{m.room_released_at ? "Room sent" : m.room_id ? "Room not sent" : "Room"}</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
      {scoring && <ScoreDialog match={scoring} onClose={() => setScoring(null)} onSaved={() => { setScoring(null); void run("reload", async () => undefined, "Result saved"); }}
        onSave={(values) => hostApi(`${base}/matches/${scoring.id}/result`, "POST", values)} />}
      {room && <RoomDialog target={{ ...room, path: `${base}/matches/${room.id}`, title: `${room.team_a_name || "To be decided"} vs ${room.team_b_name || "to be decided"}`, ready: Boolean(room.team_a_id && room.team_b_id) }}
        onClose={() => setRoom(null)} onSaved={(message) => { setRoom(null); void run("reload", async () => undefined, message); }} />}
      {round !== null && <RoundDialog title={roundName(round, last)} path={`${base}/rounds/${round}/schedule`} start={event.start_at} onClose={() => setRound(null)} onSaved={() => { setRound(null); void run("reload", async () => undefined, "Times saved"); }} />}
    </div>
  );
}

function RoundDialog({ title, path, start, onClose, onSaved }: { title: string; path: string; start: string; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ first: localDateTime(new Date(start)), gap: "60", once: "1" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.first) return setError("Choose when the round starts");
    setSaving(true);
    try { await hostApi(path, "POST", { first_at: new Date(form.first).toISOString(), gap_minutes: Number(form.gap), at_once: Number(form.once) }); onSaved(); } catch (cause) { setError(problem(cause)); setSaving(false); }
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-sm" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>Times for {title}</DialogTitle></DialogHeader>
        <form className="space-y-3" onSubmit={save}>
          <Field id="rd-first" label="First match">{(p) => <input {...p} type="datetime-local" className={input} value={form.first} onChange={(e) => setForm({ ...form, first: e.target.value })} />}</Field>
          <div className="grid grid-cols-2 gap-3">
            <Field id="rd-once" label="Matches at once">{(p) => <input {...p} type="number" min={1} max={256} className={input} value={form.once} onChange={(e) => setForm({ ...form, once: e.target.value })} />}</Field>
            <Field id="rd-gap" label="Minutes until the next">{(p) => <input {...p} type="number" min={5} max={1440} className={input} value={form.gap} onChange={(e) => setForm({ ...form, gap: e.target.value })} />}</Field>
          </div>
          <FieldError message={error} />
          <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save times"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
