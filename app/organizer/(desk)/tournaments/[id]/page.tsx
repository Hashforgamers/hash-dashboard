"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ExternalLink, Megaphone, MoreHorizontal, Pencil, Swords, Trophy, Users } from "lucide-react";
import { confirmDialog } from "@/app/components/confirm-dialog";
import { GroupsPanel } from "@/app/components/organizer/groups";
import { KnockoutPanel } from "@/app/components/organizer/knockout";
import { PrizesPanel } from "@/app/components/organizer/prizes";
import { useHost } from "@/app/components/organizer/shell";
import { TeamsPanel } from "@/app/components/organizer/teams";
import { area, caption, problem, useRun } from "@/app/components/organizer/ui";
import { UpdatesPanel } from "@/app/components/organizer/updates";
import { PageHeader } from "@/app/components/page-header";
import { SectionTabs } from "@/app/components/section-tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { HashLoader } from "@/components/ui/hash-loader";
import { WEBSITE_URL } from "@/lib/booking-poster";
import { hostApi, type HostDetail } from "@/lib/organizer-api";
import { hostNextStep, type HostTab } from "@/lib/organizer-setup";
import { STATUS_LABEL, STATUS_TONE, cupPath, gameLabel, prizeText, rupees } from "@/lib/tournament-setup";

const REFRESH_MS = 20_000;
const TABS: HostTab[] = ["teams", "play", "results", "updates"];

export default function RunTournament() {
  const router = useRouter();
  const id = useParams().id as string;
  const base = `/tournaments/${id}`;
  const { me, can } = useHost();
  const [detail, setDetail] = useState<HostDetail | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<HostTab | null>(null);
  const [canceling, setCanceling] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const turn = ++latest.current;
    try {
      const next = await hostApi<HostDetail>(base);
      if (turn === latest.current) { setDetail(next); setError(""); } // an older answer never replaces a newer one
    } catch (cause) { if (turn === latest.current) setError(problem(cause)); }
  }, [base]);
  const { run, busy } = useRun(load);

  useEffect(() => {
    void load();
    const wanted = new URLSearchParams(window.location.search).get("tab") as HostTab;
    if (TABS.includes(wanted)) setTab(wanted);
    // Teams enter and send results while the host watches this page.
    const timer = setInterval(() => { if (!document.hidden) void load(); }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  if (!detail) {
    return <div className="flex flex-col items-center gap-3 py-20 text-center">{error ? <><p role="alert" className="text-[13px] text-red-300">{error}</p><Button variant="outline" asChild><Link href="/organizer">Back to tournaments</Link></Button></> : <HashLoader label="Opening tournament…" />}</div>;
  }
  const { event, registrations, winners } = detail;
  const active = registrations.filter((r) => r.status !== "canceled");
  const here = active.filter((r) => r.checked_in_at).length;
  const waiting = active.filter((r) => r.status === "pending").length;
  const points = event.format === "points_table";
  const step = hostNextStep(detail);
  const current = tab || step.tab;
  const editable = can("manager") && me.organizer.status !== "suspended";
  const badge = event.status === "published" && detail.matches.length + detail.stages.length ? "ongoing" : event.status;
  const props = { detail, run, busy, base };
  const publish = async () => {
    if (await run("publish", () => hostApi(base, "PATCH", { status: "published" }), "Entries are open")) setTab("updates");
  };

  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-2">{event.title}<Badge variant={STATUS_TONE[badge]}>{STATUS_LABEL[badge]}</Badge>{event.visibility === false && <Badge variant="danger">Hidden by Hash</Badge>}</span>}
        description={[gameLabel(event.game), new Date(event.start_at).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }),
          event.venue_type === "venue" ? event.venue : "Online", event.registration_fee ? `${rupees(event.registration_fee)} entry` : "Free entry", event.prize_breakdown?.length ? `1st: ${prizeText(event.prize_breakdown[0])}` : null].filter(Boolean).join(" · ")}
        actions={<>
          {event.status !== "draft" && event.visibility !== false && <Button variant="outline" asChild><a href={`${WEBSITE_URL}${cupPath(id)}`} target="_blank" rel="noopener noreferrer"><ExternalLink />Public page</a></Button>}
          {editable && event.status !== "canceled" && <Button variant="outline" asChild><Link href={`/organizer/tournaments/${id}/edit`}><Pencil />Edit</Link></Button>}
          {can("manager") && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="outline" size="icon" aria-label="More"><MoreHorizontal /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {editable && <DropdownMenuItem onSelect={async () => {
                  let copy = "";
                  if (await run("copy", async () => { copy = (await hostApi<{ id: string }>(`${base}/duplicate`, "POST")).id; }, "Copied as a draft")) router.push(`/organizer/tournaments/${copy}/edit`);
                }}>Copy to a new draft</DropdownMenuItem>}
                {event.status === "draft" && !registrations.length ? (
                  <DropdownMenuItem className="text-red-300" onSelect={async () => {
                    if (!(await confirmDialog(`Delete the draft ${event.title}?`))) return;
                    try { await hostApi(base, "DELETE"); router.push("/organizer"); } catch (cause) { setError(problem(cause)); }
                  }}>Delete draft</DropdownMenuItem>
                ) : event.status !== "canceled" && !winners.length && <DropdownMenuItem className="text-red-300" onSelect={() => setCanceling(true)}>Cancel tournament</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </>} />

      {error && <p role="alert" className="text-xs text-amber-200">{error} The page may be out of date.</p>}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/[0.06] px-4 py-3">
        <div><p className="text-[13px] font-semibold">{step.title}</p><p className="text-xs text-muted-foreground">{step.action === "publish" && me.organizer.status !== "verified" ? "You can publish it when Hash has verified you." : step.hint}</p></div>
        {step.action === "publish" ? me.organizer.status === "verified" && can("manager") && <Button disabled={!!busy} onClick={publish}>Publish and open entries</Button>
          : step.action && step.tab !== current && <Button onClick={() => setTab(step.tab)}>{step.action}</Button>}
      </div>

      <SectionTabs<HostTab> label="Tournament" value={current} onChange={setTab} tabs={[
        { id: "teams", label: "Teams", icon: Users, badge: waiting || active.length, badgeTone: waiting ? "warn" : "default", hint: waiting ? `${waiting} waiting` : undefined },
        { id: "play", label: points ? "Groups" : "Bracket", icon: Swords, badge: detail.matches.filter((m) => m.disputes.length).length, badgeTone: "warn" },
        { id: "results", label: "Results and prizes", icon: Trophy },
        { id: "updates", label: "Share and messages", icon: Megaphone },
      ]} trailing={<span className="text-xs text-muted-foreground">{active.length}{event.capacity_team ? ` of ${event.capacity_team}` : ""} teams, {here} checked in</span>} />

      <section className="rounded-xl border border-border bg-muted/10 p-4">
        {current === "teams" && <TeamsPanel {...props} />}
        {current === "play" && (points ? <GroupsPanel {...props} /> : <KnockoutPanel {...props} />)}
        {current === "results" && <PrizesPanel {...props} />}
        {current === "updates" && <UpdatesPanel {...props} />}
      </section>
      {canceling && <CancelDialog teams={active.length} paid={event.registration_fee ? active.filter((r) => r.payment_status === "paid").length : 0} onClose={() => setCanceling(false)}
        onCancel={async (reason) => { if (await run("cancel", () => hostApi(`${base}/cancel`, "POST", { reason }), "Tournament canceled")) { setCanceling(false); setTab("teams"); } }} />}
    </>
  );
}

function CancelDialog({ teams, paid, onClose, onCancel }: { teams: number; paid: number; onClose: () => void; onCancel: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-md" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>Cancel this tournament?</DialogTitle></DialogHeader>
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); setSaving(true); await onCancel(reason); setSaving(false); }}>
          <p className="text-[13px] text-muted-foreground">{teams ? `${teams} ${teams === 1 ? "team" : "teams"} will be told.` : "No team has entered yet."} You cannot open it again.{paid ? ` ${paid} paid you: return their fee and mark it under Teams.` : ""}</p>
          <div><label htmlFor="cancel-reason" className={caption}>Reason the teams see (optional)</label><textarea id="cancel-reason" rows={2} maxLength={500} className={area} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
          <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Keep it</Button><Button type="submit" variant="destructive" disabled={saving}>{saving ? "Canceling…" : "Cancel tournament"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
