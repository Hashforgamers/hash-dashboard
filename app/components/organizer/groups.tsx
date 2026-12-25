"use client";

import { useState } from "react";
import { ArrowRight, KeyRound, Pencil, Plus, Trash2 } from "lucide-react";
import { confirmDialog } from "@/app/components/confirm-dialog";
import { RoomDialog, type RoomTarget } from "@/app/components/organizer/room";
import { useHost } from "@/app/components/organizer/shell";
import type { PanelProps } from "@/app/components/organizer/teams";
import { Empty, Field, Pill, input, problem, shortTime } from "@/app/components/organizer/ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FieldError } from "@/components/ui/field-error";
import { errorCode, hostApi, type Group, type HostEvent, type Lobby, type Stage } from "@/lib/organizer-api";
import { ROOM_SIZE, lobbyResults, matchPoints, qualifiers, tiedCuts, type ResultDraft } from "@/lib/organizer-setup";
import { localDateTime } from "@/lib/tournament-setup";
import { cn } from "@/lib/utils";

const cell = "px-2 py-1.5 text-right tabular-nums";

export function GroupsPanel({ detail, run, busy, base }: PanelProps) {
  const { event, stages, registrations } = detail;
  const { can } = useHost();
  const [stageId, setStageId] = useState<string | null>(null);
  const [groupNumber, setGroupNumber] = useState(1);
  const [drawing, setDrawing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [room, setRoom] = useState<RoomTarget | null>(null);
  const [scoring, setScoring] = useState<{ lobby: Lobby; group: Group } | null>(null);
  const over = event.status === "canceled" || event.status === "completed";

  if (event.status === "draft") return <Empty>Publish the tournament first.</Empty>;
  if (!stages.length) {
    if (event.status === "canceled") return <Empty>This tournament was canceled.</Empty>;
    if (!can("manager")) return <Empty>A manager draws the groups when entries are complete.</Empty>;
    const confirmed = registrations.filter((r) => r.status === "confirmed");
    return <FirstDraw event={event} confirmed={confirmed.length} here={confirmed.filter((r) => r.checked_in_at).length} waiting={registrations.filter((r) => r.status === "pending").length} busy={busy}
      onDraw={(values) => run("draw", () => hostApi(`${base}/stages`, "POST", values), "The groups are drawn")} />;
  }

  const last = stages[stages.length - 1];
  const stage = stages.find((s) => s.id === stageId) || last;
  const group = stage.groups.find((g) => g.group_number === groupNumber) || stage.groups[0];
  const isLast = stage.id === last.id;
  const lobbies = stage.groups.flatMap((g) => g.lobbies);
  const hasResults = lobbies.some((l) => l.results_at);
  const title = (l: Lobby) => `${stage.group_count > 1 ? `${group.name}, m` : "M"}atch ${l.match_number}`;
  const saved = (message: string) => { setRoom(null); setScoring(null); setAdding(false); void run("reload", async () => undefined, message); };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {stages.length > 1 && stages.map((s) => <Pill key={s.id} on={s.id === stage.id} onClick={() => { setStageId(s.id); setGroupNumber(1); }}>{s.name}</Pill>)}
        {stages.length === 1 && <h3 className="text-sm font-semibold">{stage.name}</h3>}
        {can("manager") && !over && isLast && (
          <span className="ml-auto flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="ghost" disabled={!!busy} onClick={async () => {
              if (await confirmDialog(hasResults ? `Delete ${stage.name}? All its results are lost.` : `Delete ${stage.name}? You can then draw it again.`)) void run("clear", () => hostApi(`${base}/stages/${stage.id}${hasResults ? "?force=1" : ""}`, "DELETE"), `${stage.name} deleted`);
            }}><Trash2 />Delete {stage.name.toLowerCase()}</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setAdding(true)}><Plus />Add matches</Button>
            {stage.finished && <Button type="button" size="sm" onClick={() => setDrawing(true)}>Next stage<ArrowRight /></Button>}
          </span>
        )}
      </div>
      {stage.group_count > 1 && (
        <div role="group" aria-label="Group" className="flex flex-wrap gap-1.5">
          {stage.groups.map((g) => {
            const left = g.lobbies.filter((l) => !l.results_at).length;
            return <Pill key={g.group_number} on={g.group_number === group.group_number} onClick={() => setGroupNumber(g.group_number)}>{g.name}{left > 0 && <span className="ml-1.5 text-xs text-muted-foreground">{left} to play</span>}</Pill>;
          })}
        </div>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <section aria-label="Matches" className="space-y-2">
          {!group.lobbies.length ? <Empty>No matches yet.{can("manager") && !over ? " Use Add matches to set maps and times for every group." : ""}</Empty> : group.lobbies.map((l) => (
            <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card/40 px-3 py-2">
              <span>
                <span className="flex items-center gap-2 text-[13px] font-semibold">Match {l.match_number}{l.map_name ? `, ${l.map_name}` : ""}{l.results_at && <Badge variant="success">Done</Badge>}</span>
                <span className="text-xs text-muted-foreground">{l.scheduled_at ? shortTime(l.scheduled_at) : "No time yet"}{!l.results_at && l.room_released_at ? " · room sent" : ""}</span>
              </span>
              {!over && isLast && (
                <span className="flex gap-1.5">
                  {!l.results_at && <Button type="button" size="sm" variant="outline" onClick={() => setRoom({ ...l, path: `${base}/lobbies/${l.id}`, title: title(l), ready: true })}><KeyRound />Room</Button>}
                  <Button type="button" size="sm" variant={l.results_at ? "ghost" : "default"} onClick={() => setScoring({ lobby: l, group })}>{l.results_at ? <><Pencil />Correct</> : "Enter result"}</Button>
                  {!l.results_at && can("manager") && <Button type="button" size="icon-sm" variant="ghost" aria-label={`Delete match ${l.match_number}`} disabled={!!busy}
                    onClick={async () => { if (await confirmDialog(`Delete ${title(l)}?`)) void run("rm", () => hostApi(`${base}/lobbies/${l.id}`, "DELETE"), "Match deleted"); }}><Trash2 /></Button>}
                </span>
              )}
            </div>
          ))}
        </section>
        <section aria-label={`Table of ${group.name}`} className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[430px] text-[13px]">
            <thead className="bg-muted/20 text-xs text-muted-foreground"><tr><th className="px-2 py-1.5 text-left font-medium">#</th><th className="px-2 py-1.5 text-left font-medium">Team</th><th className={`${cell} font-medium`}>Played</th><th className={`${cell} font-medium`}>Wins</th><th className={`${cell} font-medium`}>Place</th><th className={`${cell} font-medium`}>Kills</th><th className={`${cell} font-medium`}>Total</th></tr></thead>
            <tbody className="divide-y divide-border">
              {group.standings.map((r) => (
                <tr key={r.registration_id}>
                  <td className="px-2 py-1.5 tabular-nums text-muted-foreground">{r.played ? r.rank : "–"}</td>
                  <td className="px-2 py-1.5 font-medium"><span className="flex items-center gap-2">{r.team_name}
                    {!hasResults && stage.group_count > 1 && can("manager") && !over && isLast ? (
                      <select aria-label={`Group of ${r.team_name}`} className="h-6 rounded border border-border bg-card px-1 text-[11px] text-muted-foreground" disabled={!!busy} value={group.group_number}
                        onChange={(e) => run("move", () => hostApi(`${base}/stages/${stage.id}/teams/${r.registration_id}`, "PATCH", { group_number: Number(e.target.value) }), `${r.team_name} moved`)}>
                        {stage.groups.map((g) => <option key={g.group_number} value={g.group_number}>{g.name}</option>)}
                      </select>
                    ) : <span className="text-[11px] font-normal text-muted-foreground">slot {r.slot_number}</span>}</span></td>
                  <td className={cell}>{r.played}</td><td className={cell}>{r.wins}</td><td className={cell}>{r.placement_points}</td>
                  <td className={cell}>{r.kills}</td><td className={`${cell} font-semibold`}>{r.points}{r.penalty > 0 && <span className="ml-1 text-[11px] font-normal text-red-300" title="Penalty">−{r.penalty}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      {room && <RoomDialog target={room} onClose={() => setRoom(null)} onSaved={saved} />}
      {scoring && <ResultDialog event={event} group={scoring.group} lobby={scoring.lobby} path={`${base}/lobbies/${scoring.lobby.id}/results`} title={title(scoring.lobby)} onClose={() => setScoring(null)} onSaved={() => saved("Result saved")} />}
      {adding && <MatchesDialog event={event} stage={stage} path={`${base}/stages/${stage.id}/lobbies`} onClose={() => setAdding(false)} onSaved={() => saved("Matches added")} />}
      {drawing && <NextStageDialog event={event} stage={stage} path={`${base}/stages`} onClose={() => setDrawing(false)} onSaved={() => { setDrawing(false); setStageId(null); setGroupNumber(1); void run("reload", async () => undefined, "The next stage is drawn"); }} />}
    </div>
  );
}

function FirstDraw({ event, confirmed, here, waiting, busy, onDraw }: { event: HostEvent; confirmed: number; here: number; waiting: number; busy: string | null; onDraw: (values: object) => void }) {
  const [onlyHere, setOnlyHere] = useState(here >= 2);
  const [shuffle, setShuffle] = useState(true);
  const count = onlyHere ? here : confirmed, size = ROOM_SIZE[event.game || ""] || 20;
  const [typed, setTyped] = useState<string | null>(null);
  const groups = typed ?? String(Math.max(1, Math.ceil(count / size)));
  const n = Number(groups);
  const valid = Number.isInteger(n) && n >= 1 && count >= Math.max(2, n);
  return (
    <div className="mx-auto max-w-lg space-y-4 rounded-xl border border-border bg-muted/10 p-5">
      <div><h3 className="text-base font-semibold">Draw the groups</h3><p className="mt-1 text-[13px] text-muted-foreground">Do this when entries are complete. After that you cannot add or take out teams, unless you delete the groups.</p></div>
      <label className="flex items-start gap-2 text-[13px]"><input type="checkbox" className="mt-1" checked={onlyHere} onChange={(e) => setOnlyHere(e.target.checked)} /><span>Only teams that checked in <span className="text-muted-foreground">({here} of {confirmed})</span></span></label>
      <label className="flex items-start gap-2 text-[13px]"><input type="checkbox" className="mt-1" checked={shuffle} onChange={(e) => setShuffle(e.target.checked)} /><span>Random draw <span className="text-muted-foreground">(off: in the order they entered)</span></span></label>
      <Field id="g-count" label="Number of groups" hint={valid ? `${count} teams, ${n === 1 ? "all in one room" : `about ${Math.ceil(count / n)} in each group`}` : undefined}>
        {(p) => <input {...p} type="number" min={1} max={64} className={cn(input, "max-w-[120px]")} value={groups} onChange={(e) => setTyped(e.target.value)} />}</Field>
      {waiting > 0 && <p className="text-xs text-amber-200">{waiting} {waiting === 1 ? "team is" : "teams are"} still waiting and will be left out. Accept them under Teams first.</p>}
      <Button type="button" disabled={!!busy || !valid} onClick={() => onDraw({ name: n === 1 ? "Main stage" : "Groups", group_count: n, shuffle, require_check_in: onlyHere })}>{count < 2 ? "At least 2 teams are needed" : `Draw ${count} teams`}</Button>
    </div>
  );
}

function MatchesDialog({ event, stage, path, onClose, onSaved }: { event: HostEvent; stage: Stage; path: string; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ matches: String(Math.max(1, event.map_pool?.length || 3)), maps: (event.map_pool || []).join(", "), first: localDateTime(new Date(event.start_at)), gap: "45", together: true });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await hostApi(path, "POST", { matches: Number(form.matches), maps: form.maps.split(",").map((m) => m.trim()).filter(Boolean), first_at: form.first ? new Date(form.first).toISOString() : null, gap_minutes: Number(form.gap), groups_together: form.together });
      onSaved();
    } catch (cause) { setError(problem(cause)); setSaving(false); }
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-md" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>Add matches to {stage.name}</DialogTitle></DialogHeader>
        <form className="space-y-3" onSubmit={save}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="l-count" label={stage.group_count > 1 ? "Matches for each group" : "Matches"}>{(p) => <input {...p} type="number" min={1} max={30} className={input} value={form.matches} onChange={(e) => setForm({ ...form, matches: e.target.value })} />}</Field>
            <Field id="l-maps" label="Maps, in order">{(p) => <input {...p} className={input} placeholder="Erangel, Miramar" value={form.maps} onChange={(e) => setForm({ ...form, maps: e.target.value })} />}</Field>
            <Field id="l-first" label="First match starts">{(p) => <input {...p} type="datetime-local" className={input} value={form.first} onChange={(e) => setForm({ ...form, first: e.target.value })} />}</Field>
            <Field id="l-gap" label="Minutes between matches">{(p) => <input {...p} type="number" min={5} max={1440} className={input} value={form.gap} onChange={(e) => setForm({ ...form, gap: e.target.value })} />}</Field>
          </div>
          {stage.group_count > 1 && <div className="flex flex-wrap gap-2"><Pill on={form.together} onClick={() => setForm({ ...form, together: true })}>All groups at the same time</Pill><Pill on={!form.together} onClick={() => setForm({ ...form, together: false })}>One group after the other</Pill></div>}
          <FieldError message={error} />
          <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? "Adding…" : "Add matches"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ResultDialog({ event, group, lobby, path, title, onClose, onSaved }: { event: HostEvent; group: Group; lobby: Lobby; path: string; title: string; onClose: () => void; onSaved: () => void }) {
  const teams = [...group.standings].sort((a, b) => a.slot_number - b.slot_number);
  const names = Object.fromEntries(teams.map((t) => [t.registration_id, t.team_name]));
  const [draft, setDraft] = useState<ResultDraft>(() => Object.fromEntries(teams.map((t) => {
    const r = lobby.results.find((x) => x.registration_id === t.registration_id);
    return [t.registration_id, { placement: r ? String(r.placement) : "", kills: r ? String(r.kills) : "", penalty: r?.penalty ? String(r.penalty) : "" }];
  })));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const save = async (force = false): Promise<void> => {
    const { rows, error: bad } = lobbyResults(draft, names);
    if (bad) return setError(bad);
    if (!rows!.length && !(await confirmDialog(lobby.results_at ? "Remove the result of this match?" : "No team has a placement yet. Enter at least one."))) return;
    if (!rows!.length && !lobby.results_at) return;
    setSaving(true);
    setError("");
    try { await hostApi(path, "PUT", { results: rows, ...(force ? { force } : {}) }); onSaved(); } catch (cause) {
      setSaving(false);
      if (errorCode(cause) === "later_stage_exists" && !force) { if (await confirmDialog(`${problem(cause)} Change it anyway?`)) await save(true); return; }
      setError(problem(cause));
    }
  };
  const set = (id: string, key: "placement" | "kills" | "penalty", value: string) => { setDraft((d) => ({ ...d, [id]: { ...d[id], [key]: value.replace(key === "penalty" ? /[^\d.]/g : /\D/g, "").slice(0, 6) } })); setError(""); };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="flex max-h-[90vh] max-w-xl flex-col" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>Result of {title}</DialogTitle></DialogHeader>
        <form className="flex min-h-0 flex-1 flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (!saving) void save(); }}>
          <p className="text-xs text-muted-foreground">Leave the placement empty for a team that did not play. Press Tab to go to the next box.</p>
          <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-border">
            <table className="w-full text-[13px]">
              <thead className="sticky top-0 bg-card text-xs text-muted-foreground"><tr><th className="px-3 py-2 text-left font-medium">Team</th><th className="px-1 font-medium">Place</th><th className="px-1 font-medium">Kills</th><th className="px-1 font-medium">Penalty</th><th className="px-3 text-right font-medium">Points</th></tr></thead>
              <tbody className="divide-y divide-border">
                {teams.map((t) => {
                  const v = draft[t.registration_id];
                  return (
                    <tr key={t.registration_id}>
                      <td className="max-w-[190px] truncate px-3 py-1.5"><span className="mr-2 text-xs tabular-nums text-muted-foreground">{t.slot_number}</span>{t.team_name}</td>
                      {(["placement", "kills", "penalty"] as const).map((key) => <td key={key} className="px-1 py-1 text-center"><input aria-label={`${key === "placement" ? "Place" : key === "kills" ? "Kills" : "Penalty"} of ${t.team_name}`} inputMode="numeric" className={cn(input, "w-14 px-1 text-center tabular-nums")} value={v[key]} onChange={(e) => set(t.registration_id, key, e.target.value)} /></td>)}
                      <td className="px-3 text-right font-semibold tabular-nums">{v.placement ? matchPoints(event.points_system, Number(v.placement), Number(v.kills || 0), Number(v.penalty || 0)) : "–"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <FieldError message={error} />
          <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save result"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function NextStageDialog({ event, stage, path, onClose, onSaved }: { event: HostEvent; stage: Stage; path: string; onClose: () => void; onSaved: () => void }) {
  const size = ROOM_SIZE[event.game || ""] || 20;
  const biggest = Math.max(...stage.groups.map((g) => g.standings.length));
  const [top, setTop] = useState(Math.max(1, Math.min(biggest, Math.floor(size / stage.group_count))));
  const [picked, setPicked] = useState<Set<string>>(() => new Set(qualifiers(stage, top)));
  const [name, setName] = useState("Finals");
  const [groups, setGroups] = useState("1");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const tied = tiedCuts(stage, top);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try { await hostApi(path, "POST", { name: name.trim(), group_count: Number(groups), registration_ids: [...picked] }); onSaved(); } catch (cause) { setError(problem(cause)); setSaving(false); }
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="flex max-h-[90vh] max-w-lg flex-col" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>Who goes through?</DialogTitle></DialogHeader>
        <form className="flex min-h-0 flex-1 flex-col gap-3" onSubmit={save}>
          <div className="grid grid-cols-3 gap-3">
            <Field id="n-top" label={stage.group_count > 1 ? "Best of each group" : "Best teams"}>{(p) => <input {...p} type="number" min={1} max={biggest} className={input} value={top || ""} onChange={(e) => { const n = Math.min(biggest, Math.max(0, Number(e.target.value) || 0)); setTop(n); setPicked(new Set(qualifiers(stage, n))); }} />}</Field>
            <Field id="n-name" label="Name of the stage">{(p) => <input {...p} maxLength={60} className={input} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
            <Field id="n-groups" label="Groups">{(p) => <input {...p} type="number" min={1} max={64} className={input} value={groups} onChange={(e) => setGroups(e.target.value)} />}</Field>
          </div>
          {tied.length > 0 && <p className="text-xs text-amber-200">The last place that goes through is tied in {tied.join(", ")}. Check it, or play one more match.</p>}
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto rounded-lg border border-border p-3">
            {stage.groups.map((g) => (
              <fieldset key={g.group_number}>
                {stage.group_count > 1 && <legend className="mb-1 text-xs font-semibold text-muted-foreground">{g.name}</legend>}
                {g.standings.map((r) => (
                  <label key={r.registration_id} className="flex items-center gap-2 py-0.5 text-[13px]">
                    <input type="checkbox" checked={picked.has(r.registration_id)} onChange={(e) => setPicked((all) => { const next = new Set(all); if (e.target.checked) next.add(r.registration_id); else next.delete(r.registration_id); return next; })} />
                    <span className="w-5 text-right text-xs tabular-nums text-muted-foreground">{r.played ? r.rank : "–"}</span><span className="flex-1 truncate">{r.team_name}</span><span className="text-xs tabular-nums text-muted-foreground">{r.points} points</span>
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
          <FieldError message={error} />
          <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={saving || picked.size < 2}>{saving ? "Drawing…" : `Draw ${name.trim() || "the next stage"} with ${picked.size} teams`}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
