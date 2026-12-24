"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Plus } from "lucide-react";
import { useHost } from "@/app/components/organizer/shell";
import { Empty, problem, shortTime } from "@/app/components/organizer/ui";
import { PageHeader } from "@/app/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { HashLoader } from "@/components/ui/hash-loader";
import { hostApi, type HostEvent } from "@/lib/organizer-api";
import { STATUS_LABEL, STATUS_TONE, gameLabel, rupees } from "@/lib/tournament-setup";
import { cn } from "@/lib/utils";

const shown = (e: { status: keyof typeof STATUS_LABEL; attention?: { playing: boolean } }) => (e.status === "published" && e.attention?.playing ? "ongoing" : e.status);
const ORDER = ["ongoing", "published", "draft", "completed", "canceled"];

export default function OrganizerHome() {
  const { me, can } = useHost();
  const [rows, setRows] = useState<HostEvent[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try { setRows(await hostApi<HostEvent[]>("/tournaments")); setError(""); } catch (cause) { setError(problem(cause)); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const sorted = [...(rows || [])].sort((a, b) => ORDER.indexOf(shown(a)) - ORDER.indexOf(shown(b))
    || (["completed", "canceled"].includes(a.status) ? -1 : 1) * (Date.parse(a.start_at) - Date.parse(b.start_at)));

  return (
    <>
      <PageHeader title="Tournaments" count={rows?.length || null}
        actions={can("manager") && me.organizer.status !== "suspended" && <Button asChild><Link href="/organizer/tournaments/new"><Plus />New tournament</Link></Button>} />
      {me.organizer.status !== "verified" && me.organizer.status !== "suspended" && <Verification />}
      {error ? <div className="flex flex-col items-center gap-3 py-12"><p role="alert" className="text-[13px] text-red-300">{error}</p><Button variant="outline" onClick={load}>Try again</Button></div>
        : !rows ? <div className="py-16"><HashLoader label="Loading tournaments…" /></div>
        : !rows.length ? <Empty>No tournaments yet. {can("manager") ? "Make a draft now, you can publish it when you are verified." : "They appear here when your team makes one."}</Empty>
        : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {sorted.map((e) => (
              <li key={e.id}>
                <Link href={`/organizer/tournaments/${e.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3 hover:bg-muted/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/60">
                  <span className="min-w-[220px] flex-1">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">{e.title}<Badge variant={STATUS_TONE[shown(e)]}>{STATUS_LABEL[shown(e)]}</Badge></span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {[gameLabel(e.game), shortTime(e.start_at), e.venue_type === "venue" ? e.venue : "Online", e.prize_pool ? `${rupees(e.prize_pool)} in prizes` : null].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-1.5">
                    {!!e.attention?.disputes && <Badge variant="danger">{e.attention.disputes} disputed</Badge>}
                    {!!e.attention?.pending && <Badge variant="warning">{e.attention.pending} waiting</Badge>}
                    {!!e.attention?.prizes_due && <Badge variant="warning">{e.attention.prizes_due} {e.attention.prizes_due === 1 ? "prize" : "prizes"} to pay</Badge>}
                  </span>
                  <span className="text-xs tabular-nums text-muted-foreground">{e.entries_count || 0} of {e.capacity_team} teams</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
    </>
  );
}

/** Three steps from sign-up to verified, with the one that is open now. */
function Verification() {
  const { me: { organizer }, can } = useHost();
  const step = organizer.status === "submitted" ? 2 : organizer.missing.length ? 0 : 1;
  const steps = ["Tell us who you are", "Send it to Hash", "Hash checks it"];
  return (
    <section className="rounded-xl border border-primary/30 bg-primary/[0.06] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[13px] font-semibold">{organizer.status === "rejected" ? "Hash asked for changes" : organizer.status === "submitted" ? "Hash is checking your account" : "Get verified to publish tournaments"}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {organizer.status === "rejected" ? organizer.review_note : organizer.status === "submitted" ? "You get an email with the answer. You can already make drafts." : "Players see a verified badge on your page and on every tournament."}
          </p>
        </div>
        {organizer.status !== "submitted" && can("owner") && <Button asChild><Link href="/organizer/profile">{step ? "Check and send" : "Fill in your details"}<ArrowRight /></Link></Button>}
      </div>
      <ol className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-xs">
        {steps.map((text, i) => (
          <li key={text} aria-current={i === step ? "step" : undefined} className={cn("flex items-center gap-2", i === step ? "font-semibold text-foreground" : "text-muted-foreground")}>
            <span className={cn("grid h-5 w-5 place-items-center rounded-full text-[11px]", i < step ? "bg-emerald-500/20 text-emerald-300" : i === step ? "bg-primary text-primary-foreground" : "bg-muted")}>{i < step ? <Check className="h-3 w-3" /> : i + 1}</span>{text}
          </li>
        ))}
      </ol>
    </section>
  );
}
