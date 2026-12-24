"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { MoreHorizontal, Pencil, QrCode, Swords, Trophy, Users } from "lucide-react";
import { toast } from "sonner";
import { DashboardLayout } from "@/app/(layout)/dashboard-layout";
import { confirmDialog } from "@/app/components/confirm-dialog";
import { PageHeader } from "@/app/components/page-header";
import { SectionTabs } from "@/app/components/section-tabs";
import { BracketTab } from "@/app/components/tournament/bracket";
import { EntriesTab, type Run } from "@/app/components/tournament/entries";
import { PointsTab, ResultsTab } from "@/app/components/tournament/results";
import { ShareTab } from "@/app/components/tournament/share";
import { useDashboardData } from "@/app/context/DashboardDataContext";
import { useModuleCache } from "@/app/hooks/useModuleCache";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { HashLoader } from "@/components/ui/hash-loader";
import { useEventsToken } from "@/hooks/useEventsToken";
import {
  cancelEvent, deleteDraftEvent, getTournamentDetail, getWinners, updateEvent, type PublishedWinner, type TournamentDetail,
} from "@/lib/event-api";
import { STATUS_LABEL, STATUS_TONE, entriesCsv, gameLabel, nextStep, prizeText, rupees, type DetailTab } from "@/lib/tournament-setup";

const REFRESH_MS = 20_000;

export default function TournamentPage() {
  const router = useRouter();
  const id = useParams().id as string;
  const { vendorId, bumpModuleVersion } = useDashboardData();
  const { token, error: tokenError } = useEventsToken(vendorId);
  const versionKey = `tournaments:${vendorId || 0}`;
  const { data: detail, error, refresh } = useModuleCache<TournamentDetail>(
    `tournament_detail:${vendorId || 0}:${id}`, () => getTournamentDetail(token!, id), 15_000, versionKey, Boolean(token && vendorId));
  const [tab, setTab] = useState<DetailTab | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [winners, setWinners] = useState<PublishedWinner[] | null>(null);
  const [canceling, setCanceling] = useState(false);

  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("tab");
    if (["entries", "play", "results", "share"].includes(wanted || "")) setTab(wanted as DetailTab);
  }, []);

  // Entries arrive from players' phones while staff watch this page.
  useEffect(() => {
    if (!token) return;
    const timer = setInterval(() => { if (!document.hidden) void refresh(true).catch(() => undefined); }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [token, refresh]);

  useEffect(() => {
    if (!token || !detail) return;
    let stale = false;
    getWinners(token, id).then((w) => { if (!stale) setWinners(w); }).catch(() => undefined);
    return () => { stale = true; };
  }, [token, id, detail]);

  const run: Run = useCallback(async (key, action, done) => {
    setBusy(key);
    try {
      await action();
      if (done) toast.success(done);
      return true;
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Something went wrong. Try again.");
      return false;
    } finally {
      // Also after an error: another desk may have changed it. A bump waits for a refresh already on its way.
      bumpModuleVersion(versionKey);
      setBusy(null);
    }
  }, [bumpModuleVersion, versionKey]);

  if (!detail || !token) {
    const problem = tokenError || error?.message;
    return (
      <DashboardLayout>
        <div className="flex flex-col items-center gap-3 py-20 text-center">
          {problem ? (<><p className="text-[13px] text-red-300">{problem}</p><Button variant="outline" onClick={() => router.push("/tournaments")}>Back to tournaments</Button></>) : <HashLoader label="Opening tournament…" />}
        </div>
      </DashboardLayout>
    );
  }

  const { event, registrations } = detail;
  const active = registrations.filter((r) => r.status !== "canceled");
  const here = active.filter((r) => r.checked_in_at).length;
  const points = event.format === "points_table";
  // Once the bracket is made no team can enter, even before the start time.
  const badge = event.status === "published" && detail.matches.length ? "ongoing" : event.status;
  const step = nextStep(detail, Boolean(winners?.length));
  const current: DetailTab = tab || step.tab;
  const paid = active.filter((r) => r.payment_status === "paid").length;
  const fee = event.registration_fee || 0;
  const props = { detail, token, run, busy };

  const downloadCsv = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([entriesCsv(registrations)], { type: "text/csv" }));
    link.download = `entries-${event.title.replace(/[^\w]+/g, "-").toLowerCase()}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  return (
    <DashboardLayout>
      <div className="flex-1 space-y-4 pb-6">
        <PageHeader
          title={<span className="flex items-center gap-2">{event.title}<Badge variant={STATUS_TONE[badge]}>{STATUS_LABEL[badge]}</Badge></span>}
          description={[
            gameLabel(event.game),
            new Date(event.start_at).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }),
            fee ? `${rupees(fee)} entry` : "Free entry",
            event.prize_breakdown?.length ? `1st: ${prizeText(event.prize_breakdown[0])}` : null,
          ].filter(Boolean).join(" · ")}
          actions={<>
            {event.status !== "canceled" && <Button variant="outline" onClick={() => router.push(`/tournaments/${id}/edit`)}><Pencil />Edit</Button>}
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="outline" size="icon" aria-label="More"><MoreHorizontal /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => router.push(`/tournaments/create?from=${id}`)}>Run it again</DropdownMenuItem>
                {registrations.length > 0 && <DropdownMenuItem onSelect={downloadCsv}>Download entries (CSV)</DropdownMenuItem>}
                {event.status === "draft" && !registrations.length ? (
                  <DropdownMenuItem className="text-red-300" onSelect={async () => {
                    if (!(await confirmDialog(`Delete the draft ${event.title}?`))) return;
                    if (await run("delete", () => deleteDraftEvent(token, id), "Draft deleted")) router.push("/tournaments");
                  }}>Delete draft</DropdownMenuItem>
                ) : event.status !== "canceled" && !winners?.length && (
                  <DropdownMenuItem className="text-red-300" onSelect={() => setCanceling(true)}>Cancel tournament</DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </>}
        />

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/[0.06] px-4 py-3">
          <div>
            <p className="text-[13px] font-semibold text-foreground">{step.title}</p>
            <p className="text-xs text-muted-foreground">{step.hint}</p>
          </div>
          {step.action === "publish" ? (
            <Button disabled={!!busy} onClick={async () => { if (await run("publish-event", () => updateEvent(token, id, { status: "published" }), "Entries are open")) setTab("share"); }}>Publish and open entries</Button>
          ) : step.action && step.tab !== current && (
            <Button onClick={() => setTab(step.tab)}>{step.action}</Button>
          )}
        </div>

        <SectionTabs<DetailTab> label="Tournament" value={current} onChange={setTab} tabs={[
          { id: "entries", label: "Entries", icon: Users, badge: active.length },
          { id: "play", label: points ? "Points" : "Bracket", icon: Swords },
          { id: "results", label: "Results", icon: Trophy },
          { id: "share", label: "Share", icon: QrCode },
        ]} trailing={
          <span className="text-xs text-muted-foreground">
            {active.length}{event.capacity_team ? ` of ${event.capacity_team}` : ""} entered, {here} here{fee ? `, ${paid} paid` : ""}
          </span>
        } />

        <section className="gaming-panel rounded-xl border border-border bg-muted/10 p-4">
          {current === "entries" && <EntriesTab {...props} />}
          {current === "play" && (points ? <PointsTab {...props} /> : <BracketTab {...props} />)}
          {current === "results" && <ResultsTab {...props} winners={winners} />}
          {current === "share" && <ShareTab event={event} vendorId={vendorId} />}
        </section>
      </div>
      {canceling && <CancelDialog paid={fee ? paid : 0} entries={active.length} onClose={() => setCanceling(false)}
        onCancel={async (reason) => { if (await run("cancel", () => cancelEvent(token, id, reason), "Tournament canceled")) { setCanceling(false); setTab("entries"); } }} />}
    </DashboardLayout>
  );
}

function CancelDialog({ entries, paid, onClose, onCancel }: { entries: number; paid: number; onClose: () => void; onCancel: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-md" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>Cancel this tournament?</DialogTitle></DialogHeader>
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); setSaving(true); await onCancel(reason); setSaving(false); }}>
          <p className="text-[13px] text-muted-foreground">
            {entries ? `${entries} ${entries === 1 ? "entry" : "entries"} will be told.` : "Nobody has entered yet."} You cannot open it again.
            {paid ? ` ${paid} paid at your cafe: return their fee and mark it under Entries.` : ""}
          </p>
          <div>
            <label htmlFor="cancel-reason" className="mb-1 block text-xs font-medium text-muted-foreground">Reason players see (optional)</label>
            <textarea id="cancel-reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-lg border border-border bg-card px-3 py-2 text-[13px] text-foreground focus:outline-none focus:ring-2 focus:ring-primary/60" />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Keep it</Button>
            <Button type="submit" variant="destructive" disabled={saving}>{saving ? "Canceling…" : "Cancel tournament"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
