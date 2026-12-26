"use client";

import { useState } from "react";
import Link from "@/components/ui/app-link";
import { inr, OwnerAnalytics } from "@/lib/analytics-api";
import { messages } from "@/lib/analytics-messages";
import { whatsappLink } from "@/lib/find-booking";
import { MessageLink } from "@/app/components/analytics/money-tab";
import { cn } from "@/lib/utils";

/** The gamers worth a message today, in three short lists with the text ready to send. */
export function FollowUps({ gamers }: { gamers: OwnerAnalytics["gamers"] }) {
  const lists = [
    {
      id: "lapsed", label: "Slipping away", total: gamers.lapsed_total, empty: "Nobody is slipping away right now. Nice.",
      rows: gamers.lapsed.map((g) => ({ id: g.user_id, name: g.name, line: `${g.visits} visits · ${inr(g.lifetime)} spent · last seen ${g.days_away} days ago`, href: whatsappLink(g.phone, messages.lapsed(g.name)) })),
    },
    {
      id: "first", label: "Came once", total: gamers.first_timers_total || 0, empty: "No first-timers waiting for a nudge.",
      rows: (gamers.first_timers || []).map((g) => ({ id: g.user_id, name: g.name, line: `First visit ${g.days_away} days ago · ${inr(g.lifetime)} spent`, href: whatsappLink(g.phone, messages.firstTimer(g.name)) })),
    },
    {
      id: "passes", label: "Pass ending", total: gamers.passes_ending?.length || 0, empty: "No passes end in the next 7 days.",
      rows: (gamers.passes_ending || []).map((g) => ({ id: g.user_id, name: g.name, line: `${g.pass_name} · ${g.days_left <= 0 ? "ends today" : g.days_left === 1 ? "ends tomorrow" : `ends in ${g.days_left} days`}`, href: whatsappLink(g.phone, messages.passEnding(g.name, g.pass_name, g.days_left)) })),
    },
  ];
  const [picked, setPicked] = useState<string | null>(null);
  const list = lists.find((l) => l.id === picked) || lists.find((l) => l.total > 0) || lists[0];
  return (
    <div>
      <div role="group" aria-label="Who to message" className="mb-2 flex flex-wrap gap-1.5">
        {lists.map((l) => (
          <button key={l.id} type="button" aria-pressed={l.id === list.id} onClick={() => setPicked(l.id)}
            className={cn("rounded-full border px-2.5 py-1 text-xs", l.id === list.id ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>
            {l.label} <span className="tabular-nums">{l.total}</span>
          </button>
        ))}
      </div>
      {list.rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{list.empty}</p>
      ) : (
        <ul className="max-h-80 divide-y divide-border overflow-y-auto pr-1">
          {list.rows.map((g, i) => (
            <li key={`${g.id}-${i}`} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <Link href={`/know-your-gamers?gamer=${g.id}`} className="block truncate text-sm font-medium text-foreground hover:underline">{g.name}</Link>
                <p className="text-[11px] text-muted-foreground">{g.line}</p>
              </div>
              <MessageLink href={g.href} />
            </li>
          ))}
        </ul>
      )}
      {list.total > list.rows.length && <p className="mt-2 text-[11px] text-muted-foreground">Showing {list.rows.length} of {list.total}.</p>}
    </div>
  );
}
