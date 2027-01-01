"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DateRange } from "@/app/components/analytics/date-range";
import { clock, dayName as day, useDetails } from "@/app/components/analytics/details-sheet";
import { MeterList } from "@/app/components/analytics/analytics-charts";
import { Panel, Stat } from "@/app/components/analytics/panel";
import { useDatedReport } from "@/app/components/analytics/use-dated-report";
import { GamerName } from "@/app/components/gamer-profile-host";
import { inr } from "@/lib/analytics-api";
import { people } from "@/lib/analytics-details";
import { downloadActivityCsv } from "@/lib/cafe-activity";
import { cafeToday, getPlaytime, playTime, playtimeCsv } from "@/lib/playtime";
import { cn } from "@/lib/utils";

const openable = "rounded px-1 -mx-1 underline decoration-dotted decoration-muted-foreground/60 underline-offset-4 hover:text-primary hover:decoration-primary";

/** How long each station was played, per day, for dates the owner picks. */
export function PlaytimeTab({ vendorId }: { vendorId: number }) {
  const [today] = useState(() => cafeToday());
  const { from, to, setDates, show, report, loading, error } = useDatedReport(getPlaytime, vendorId, { from: today, to: today });
  const open = useDetails();

  const oneDay = report?.from === report?.to;
  const most = report?.consoles.reduce((a, b) => (b.minutes > a.minutes ? b : a), report.consoles[0]);
  // An older server sends the players only for a single day, and without their ids.
  const known = Boolean(report && report.sessions.length > 0 && report.sessions[0].console_id !== undefined);
  const players = known ? people(report!.sessions.map((s) => ({ ...s, user_id: s.user_id ?? null })))
    .map((g) => ({ ...g, minutes: g.lines.reduce((sum, s) => sum + s.minutes, 0) })).sort((a, b) => b.minutes - a.minutes).slice(0, 8) : [];

  /** Who played: on one station or all, on one day or all of them. */
  const openPlay = (station?: { id: number | null; name: string } | null, date?: string, byGamer?: boolean) => report && open({
    kind: "sessions", title: station ? `Who played on ${station.name}` : "Who played", from: date || report.from, to: date || report.to, byGamer,
    pick: (s) => !station || s.console_id === station.id,
  });

  return (
    <div className="space-y-4 pb-6">
      <DateRange today={today} from={from} to={to} busy={loading} onChange={setDates} onShow={show} />

      {error && <div role="alert" className="rounded-lg border border-red-500/35 bg-red-500/10 p-3 text-sm text-red-200">{error}</div>}
      {!report && loading && <Skeleton className="h-64 rounded-lg" />}

      {report && (
        <div className={cn("space-y-4", loading && "opacity-50")} aria-busy={loading}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Total play time" value={playTime(report.total_minutes)} sub={oneDay ? day(report.from) : `${day(report.from)} to ${day(report.to)}`} onClick={known ? () => openPlay(null, undefined, true) : undefined} />
            <Stat label="Sessions" value={String(report.total_sessions)} sub={report.total_sessions ? `${playTime(Math.round(report.total_minutes / report.total_sessions))} each on average` : undefined} onClick={known ? () => openPlay() : undefined} />
            <Stat label="Most played" value={most?.minutes ? most.name : "None"} sub={most?.minutes ? playTime(most.minutes) : undefined} onClick={known && most?.minutes ? () => openPlay(most) : undefined} />
          </div>

          <Panel
            title="Play time by station"
            hint="Click a station, day or time to see who played. Time actually played, including extra time. If the end was not recorded, the booked time counts. Play after midnight counts on the next day."
            action={
              <Button variant="outline" size="sm" onClick={() => downloadActivityCsv(playtimeCsv(report), `play-time-${report.from}-to-${report.to}.csv`)}>
                <Download className="mr-1.5 h-3.5 w-3.5" /> Download for Excel
              </Button>
            }
          >
            {report.consoles.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No stations yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm tabular-nums">
                  <thead>
                    <tr className="border-b border-border text-xs text-muted-foreground">
                      <th scope="col" className="sticky left-0 bg-card py-2 pr-3 text-left font-normal">Station</th>
                      <th scope="col" className="px-3 py-2 text-right font-normal">Total</th>
                      <th scope="col" className="px-3 py-2 text-right font-normal">Sessions</th>
                      {!oneDay && report.days.map((d) => (
                        <th key={d.date} scope="col" className="whitespace-nowrap px-3 py-2 text-right font-normal">
                          {known && d.minutes ? <button type="button" className={openable} onClick={() => openPlay(null, d.date)}>{day(d.date)}</button> : day(d.date)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {report.consoles.map((c) => (
                      <tr key={c.name + c.id} className={c.minutes ? "text-foreground" : "text-muted-foreground"}>
                        <th scope="row" className="sticky left-0 whitespace-nowrap bg-card py-2 pr-3 text-left font-medium">
                          {known && c.minutes ? <button type="button" className={openable} onClick={() => openPlay(c)}>{c.name}</button> : c.name}
                        </th>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-medium">{c.minutes ? playTime(c.minutes) : "Not played"}</td>
                        <td className="px-3 py-2 text-right">{c.sessions}</td>
                        {!oneDay && c.days.map((m, i) => (
                          <td key={report.days[i].date} className={cn("whitespace-nowrap px-3 py-2 text-right", !m && "text-muted-foreground")}>
                            {m ? known ? <button type="button" className={openable} aria-label={`${c.name}, ${day(report.days[i].date)}: ${playTime(m)}. Show who played`} onClick={() => openPlay(c, report.days[i].date)}>{playTime(m)}</button> : playTime(m) : "–"}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-border font-semibold text-foreground">
                      <th scope="row" className="sticky left-0 whitespace-nowrap bg-card py-2 pr-3 text-left">All stations</th>
                      <td className="whitespace-nowrap px-3 py-2 text-right">{playTime(report.total_minutes)}</td>
                      <td className="px-3 py-2 text-right">{report.total_sessions}</td>
                      {!oneDay && report.days.map((d) => (
                        <td key={d.date} className="whitespace-nowrap px-3 py-2 text-right">{d.minutes ? playTime(d.minutes) : "–"}</td>
                      ))}
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </Panel>

          {players.length > 0 && (
            <Panel title="Who played the most" hint="Click to see every session">
              <MeterList rows={players.map((g) => ({
                key: `${g.user_id}-${g.gamer}`, label: g.gamer, sub: `${g.lines.length} session${g.lines.length === 1 ? "" : "s"}`, value: g.minutes, display: playTime(g.minutes),
                onClick: () => open({ kind: "sessions", title: `When ${g.gamer} played`, from: report.from, to: report.to, pick: (s) => (g.user_id ? s.user_id === g.user_id : !s.user_id && s.gamer === g.gamer) }),
              }))} />
            </Panel>
          )}

          {oneDay && report.sessions.length > 0 && (
            <Panel title="Every session that day" hint={known ? "Click a name to open the gamer's profile" : undefined}>
              <ul className="divide-y divide-border">
                {report.sessions.map((s, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{s.console}</p>
                      <GamerName userId={s.user_id} name={s.gamer} className="block max-w-full truncate text-xs text-muted-foreground" />
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <p className="text-foreground">{playTime(s.minutes)}</p>
                      <p className="text-xs text-muted-foreground">{clock(s.start)} to {clock(s.end)}{s.bill ? ` · ${inr(s.bill.gaming + s.bill.food)}` : ""}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      )}
    </div>
  );
}
