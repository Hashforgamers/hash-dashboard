"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import { confirmDialog } from "@/app/components/confirm-dialog";
import { useHost } from "@/app/components/organizer/shell";
import type { PanelProps } from "@/app/components/organizer/teams";
import { area, shortTime } from "@/app/components/organizer/ui";
import { ShareTab } from "@/app/components/tournament/share";
import { Button } from "@/components/ui/button";
import type { EventItem } from "@/lib/event-api";
import { hostApi } from "@/lib/organizer-api";

/** Everything that goes out: messages to teams, the public link and poster. Below it, who changed what. */
export function UpdatesPanel({ detail, run, busy, base }: PanelProps) {
  const { event, announcements, activity, registrations } = detail;
  const { me, can } = useHost();
  const [body, setBody] = useState("");
  const teams = registrations.filter((r) => r.status !== "canceled").length;
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!(await confirmDialog(`Send this to ${teams} ${teams === 1 ? "team" : "teams"}? It also shows on the public page.`))) return;
    if (await run("announce", () => hostApi(`${base}/announcements`, "POST", { body: body.trim() }), "Message sent")) setBody("");
  };
  return (
    <div className="space-y-6">
      <section><h3 className="mb-2 text-[13px] font-semibold">Share</h3><ShareTab event={event as unknown as EventItem} vendorId={null} host={me.organizer.name} /></section>
      {event.status !== "draft" && (
        <section className="space-y-2">
          <h3 className="text-[13px] font-semibold">Messages to teams</h3>
          {can("manager") && event.status !== "canceled" && (
            <form onSubmit={send} className="space-y-2">
              <textarea aria-label="Message to all teams" rows={2} maxLength={1000} className={area} placeholder="Match 2 starts 15 minutes later" value={body} onChange={(e) => setBody(e.target.value)} />
              <div className="flex items-center justify-between gap-2"><span className="text-xs text-muted-foreground">Everyone can read this. Never put a room password here.</span><Button type="submit" size="sm" disabled={!!busy || !body.trim()}><Send />Send to all teams</Button></div>
            </form>
          )}
          {announcements.length > 0 ? <ul className="divide-y divide-border rounded-lg border border-border">{announcements.map((a) => <li key={a.id} className="px-3 py-2 text-[13px]"><p className="whitespace-pre-wrap break-words">{a.body}</p><p className="text-xs text-muted-foreground">{shortTime(a.created_at)}</p></li>)}</ul> : <p className="text-xs text-muted-foreground">Nothing sent yet.</p>}
        </section>
      )}
      {activity.length > 0 && <details className="rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground"><summary className="cursor-pointer">Who changed what ({activity.length})</summary><ActivityList rows={activity} /></details>}
    </div>
  );
}

export function ActivityList({ rows }: { rows: PanelProps["detail"]["activity"] }) {
  return (
    <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">
      {rows.map((a) => <li key={a.id}><span className="tabular-nums">{shortTime(a.created_at)}</span> · <span className="text-foreground">{a.actor}</span> · {a.action}</li>)}
    </ul>
  );
}
