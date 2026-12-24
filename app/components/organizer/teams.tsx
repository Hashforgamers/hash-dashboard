"use client";

import { useState } from "react";
import { Check, Download, Pencil, Plus, Search, UserCheck, X } from "lucide-react";
import { confirmDialog } from "@/app/components/confirm-dialog";
import { useHost } from "@/app/components/organizer/shell";
import { Empty, area, caption, input, problem, shortTime, type Run } from "@/app/components/organizer/ui";
import { EntryDialog } from "@/app/components/tournament/entries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Registration } from "@/lib/event-api";
import { hostApi, type HostDetail } from "@/lib/organizer-api";
import { parseTeamLines } from "@/lib/organizer-setup";
import { entriesCsv } from "@/lib/tournament-setup";
import { cn } from "@/lib/utils";

export interface PanelProps { detail: HostDetail; run: Run; busy: string | null; base: string }

const FILTERS = [["all", "All"], ["waiting", "Waiting"], ["in", "Checked in"], ["missing", "Not checked in"]] as const;

export function TeamsPanel({ detail, run, busy, base }: PanelProps) {
  const { event, registrations } = detail;
  const { can } = useHost();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const [editing, setEditing] = useState<Registration | null>(null);
  const [adding, setAdding] = useState(false);
  const manager = can("manager");
  const fee = (event.registration_fee || 0) > 0;
  const active = registrations.filter((r) => r.status !== "canceled");
  const waiting = active.filter((r) => r.status === "pending");
  const removed = registrations.filter((r) => r.status === "canceled");
  const over = event.status === "canceled" || event.status === "completed";
  const drawn = detail.matches.length + detail.stages.length > 0;
  const open = !over && event.status !== "draft";
  const needle = search.trim().toLowerCase();
  const shown = active
    .filter((r) => filter === "all" || (filter === "waiting" ? r.status === "pending" : filter === "in" ? r.checked_in_at : r.status === "confirmed" && !r.checked_in_at))
    .filter((r) => !needle || [r.team_name, r.contact_name, r.contact_phone, ...(r.players || [])].some((v) => v?.toLowerCase().includes(needle)));
  const now = Date.now();
  const opens = event.check_in_starts_at ? Date.parse(event.check_in_starts_at) : null, closes = event.check_in_ends_at ? Date.parse(event.check_in_ends_at) : null;
  const checkInOpen = opens !== null && opens <= now && (closes === null || closes > now);
  const at = (r: Registration) => `${base}/registrations/${r.id}`;
  const decide = (rows: Registration[], accept: boolean, done: string) =>
    run("decide", () => hostApi(`${base}/registrations/decide`, "POST", { registration_ids: rows.map((r) => r.id), accept }), done);

  const downloadCsv = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob(["\ufeff", entriesCsv(registrations)], { type: "text/csv" }));
    link.download = `teams-${event.title.replace(/[^\w]+/g, "-").toLowerCase()}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[180px] flex-1">
          <Search aria-hidden className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input aria-label="Search teams" className={`${input} pl-9`} placeholder="Search team, player or phone" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select aria-label="Show" className={cn(input, "w-40")} value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>{FILTERS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
        {manager && registrations.length > 0 && <Button type="button" variant="outline" onClick={downloadCsv}><Download />CSV</Button>}
        {manager && open && !drawn && <Button type="button" onClick={() => setAdding(true)}><Plus />Add teams</Button>}
      </div>

      {open && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/10 px-3 py-2 text-xs text-muted-foreground">
          <span>{checkInOpen ? "Teams can check in on their phone now." : opens && opens > now ? `Check-in opens ${shortTime(event.check_in_starts_at!)}.` : closes && closes <= now ? "Check-in is closed. You can still check teams in here." : "Check-in is off."}</span>
          {checkInOpen
            ? <Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={() => run("checkin", () => hostApi(`${base}/check-in/close`, "POST"), "Check-in closed")}>Close check-in</Button>
            : <Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={() => run("checkin", () => hostApi(`${base}/check-in/open`, "POST"), "Teams can check in now")}>Open check-in now</Button>}
        </div>
      )}
      {waiting.length > 1 && manager && open && !drawn && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
          <span>{waiting.length} teams are waiting for you.{fee ? " Check that they paid before you accept them." : ""}</span>
          <Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={async () => { if (await confirmDialog(`Accept all ${waiting.length} teams?${fee ? " Teams that have not paid also get in." : ""}`)) void decide(waiting, true, `${waiting.length} teams accepted`); }}>Accept all</Button>
        </div>
      )}

      {!shown.length ? <Empty>{active.length ? "No team fits this search." : event.status === "draft" ? "Publish the tournament to open entries." : "No teams yet. Share the link, or add teams here."}</Empty> : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {shown.map((r) => {
            const paid = r.payment_status === "paid", name = r.team_name || r.contact_name || "Team", pending = r.status === "pending";
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5">
                <div className="min-w-[200px] flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-semibold text-foreground">{name}</span>
                    {pending && <Badge variant="warning">Waiting</Badge>}
                    {r.source === "walk_in" && <Badge variant="neutral">Added by you</Badge>}
                    {fee && !paid && <Badge variant="warning">{r.payment_status === "refunded" ? "Refunded" : "Not paid"}</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground">{[r.players?.join(", "), r.contact_name !== name ? r.contact_name : null, r.contact_phone].filter(Boolean).join(" · ") || "No contact details"}</p>
                  {r.notes && <p className="text-xs italic text-muted-foreground">{r.notes}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {pending && manager && open && !drawn && <>
                    <Button type="button" size="sm" disabled={!!busy} onClick={() => decide([r], true, `${name} is in`)}>Accept</Button>
                    <Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={async () => { if (await confirmDialog(`Refuse ${name}?${paid && fee ? " They paid, so return the fee." : ""}`)) void decide([r], false, `${name} was refused`); }}>Refuse</Button>
                  </>}
                  {fee && manager && event.status !== "canceled" && (
                    <Button type="button" size="sm" variant={paid ? "soft-success" : "outline"} aria-pressed={paid} disabled={!!busy} onClick={async () => {
                      if (paid && !(await confirmDialog(`Mark ${name} as not paid?`))) return;
                      void run(`pay-${r.id}`, () => hostApi(`${at(r)}/payment`, "PATCH", { payment_status: paid ? "pending" : "paid" }), paid ? `${name} marked as not paid` : `${name} paid`);
                    }}>{paid && <Check />}{paid ? "Paid" : "Mark paid"}</Button>
                  )}
                  {fee && manager && event.status === "canceled" && paid && <Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={() => run(`pay-${r.id}`, () => hostApi(`${at(r)}/payment`, "PATCH", { payment_status: "refunded" }), `${name} refunded`)}>Mark refunded</Button>}
                  {open && !pending && (
                    <Button type="button" size="sm" variant={r.checked_in_at ? "soft-success" : "outline"} aria-pressed={Boolean(r.checked_in_at)} disabled={!!busy}
                      onClick={() => run(`in-${r.id}`, () => hostApi(at(r), "PATCH", { checked_in: !r.checked_in_at }))}>{r.checked_in_at ? <Check /> : <UserCheck />}{r.checked_in_at ? "Checked in" : "Check in"}</Button>
                  )}
                  {manager && event.status !== "canceled" && <Button type="button" size="icon-sm" variant="ghost" aria-label={`Edit ${name}`} onClick={() => setEditing(r)}><Pencil /></Button>}
                  {manager && !over && !drawn && !pending && <Button type="button" size="icon-sm" variant="ghost" aria-label={`Take ${name} out`} disabled={!!busy}
                    onClick={async () => { if (await confirmDialog(`Take ${name} out of this tournament?${paid && fee ? " They paid, so return the fee." : ""}`)) void run(`rm-${r.id}`, () => hostApi(at(r), "PATCH", { status: "canceled" }), `${name} is out`); }}><X /></Button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {removed.length > 0 && (
        <details className="rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground">
          <summary className="cursor-pointer">Taken out ({removed.length})</summary>
          <ul className="mt-2 space-y-1.5">
            {removed.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>{r.team_name || r.contact_name}{fee && r.payment_status === "paid" ? ", paid" : r.payment_status === "refunded" ? ", refunded" : ""}</span>
                {manager && <span className="flex gap-1.5">
                  {fee && r.payment_status === "paid" && <Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={() => run(`pay-${r.id}`, () => hostApi(`${at(r)}/payment`, "PATCH", { payment_status: "refunded" }), "Marked as refunded")}>Mark refunded</Button>}
                  {open && !drawn && <Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={() => run(`back-${r.id}`, () => hostApi(at(r), "PATCH", { status: "confirmed" }), "Back in the tournament")}>Put back</Button>}
                </span>}
              </li>
            ))}
          </ul>
        </details>
      )}

      {editing && <EntryDialog key={editing.id} entry={editing} solo={(event.max_team_size || 1) === 1} fee={fee} maxPlayers={event.max_team_size || 1} onClose={() => setEditing(null)}
        onSave={(values) => hostApi(at(editing), "PATCH", values)} onSaved={() => void run("reload", async () => undefined, "Saved")} />}
      {adding && <AddTeams base={base} left={(event.capacity_team || 512) - active.length} onClose={() => { setAdding(false); void run("reload", async () => undefined); }} />}
    </div>
  );
}

/** Teams that entered somewhere else, such as a Google Form: one on each line. */
function AddTeams({ base, left, onClose }: { base: string; left: number; onClose: () => void }) {
  const [text, setText] = useState("");
  const [progress, setProgress] = useState<string | null>(null);
  const [failed, setFailed] = useState<string[]>([]);
  const [added, setAdded] = useState(0);
  const free = left - added;
  const teams = parseTeamLines(text);
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const bad: string[] = [], rest: string[] = [];
    setFailed([]);
    for (const [i, team] of teams.entries()) {
      setProgress(`Adding ${i + 1} of ${teams.length}…`);
      try {
        await hostApi(`${base}/registrations`, "POST", { team_name: team.name, ...(team.phone ? { contact_phone: team.phone } : {}), paid: false, checked_in: false });
      } catch (cause) {
        bad.push(`${team.name}: ${problem(cause)}`);
        rest.push(team.line);
      }
    }
    setProgress(null);
    setAdded((n) => n + teams.length - bad.length);
    if (!bad.length) return onClose();
    setFailed(bad);
    setText(rest.join("\n"));
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !progress) onClose(); }}>
      <DialogContent className="max-w-md" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>Add teams</DialogTitle></DialogHeader>
        <form className="space-y-3" onSubmit={add}>
          <div>
            <label className={caption} htmlFor="add-teams">One team on each line. A phone number after a comma is optional.</label>
            <textarea id="add-teams" autoFocus rows={8} className={area} placeholder={"Team Alpha, 98XXXXXX10\nTeam Bravo"} value={text} onChange={(e) => setText(e.target.value)} />
            <p className="mt-1 text-xs text-muted-foreground">{free} {free === 1 ? "place" : "places"} left. You can paste two columns from a sheet.</p>
          </div>
          {failed.length > 0 && <div role="alert" className="space-y-0.5 text-xs text-red-400">{failed.map((line) => <p key={line}>{line}</p>)}</div>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={!!progress} onClick={onClose}>Close</Button>
            <Button type="submit" disabled={!teams.length || !!progress || teams.length > free}>{progress || (teams.length > free ? `Only ${free} left` : `Add ${teams.length || ""} ${teams.length === 1 ? "team" : "teams"}`)}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
