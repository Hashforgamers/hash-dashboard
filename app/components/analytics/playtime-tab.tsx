"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Panel, Stat } from "@/app/components/analytics/panel";
import { downloadActivityCsv } from "@/lib/cafe-activity";
import { CafeApiError } from "@/lib/cafe-api";
import { cafeToday, getPlaytime, PlaytimeReport, playTime, playtimeCsv, playtimePresets, rangeProblem } from "@/lib/playtime";
import { cn } from "@/lib/utils";

const day = (iso: string, options: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { ...options, timeZone: "UTC" });
const clock = (stamp: string) => new Date(`${stamp}:00Z`).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });

/** How long each station was played, per day, for dates the owner picks. */
export function PlaytimeTab({ vendorId }: { vendorId: number }) {
  const [today] = useState(() => cafeToday());
  const presets = playtimePresets(today);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [report, setReport] = useState<PlaytimeReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const show = useCallback(
    async (start: string, end: string) => {
      setFrom(start);
      setTo(end);
      const problem = rangeProblem(start, end);
      if (problem) return setError(problem);
      if (!vendorId) return;
      const request = ++latest.current;
      setLoading(true);
      setError(null);
      try {
        const next = await getPlaytime(vendorId, start, end);
        if (request === latest.current) setReport(next);
      } catch (e) {
        if (request !== latest.current) return;
        setReport(null);
        setError(e instanceof CafeApiError && e.status === 404 ? "This report needs the latest server update, which is not live yet." : e instanceof Error ? e.message : "Could not load the report");
      } finally {
        if (request === latest.current) setLoading(false);
      }
    },
    [vendorId],
  );

  useEffect(() => {
    show(today, today);
  }, [show, today]);

  const oneDay = report?.from === report?.to;
  const most = report?.consoles.reduce((a, b) => (b.minutes > a.minutes ? b : a), report.consoles[0]);

  return (
    <div className="space-y-4 pb-6">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          show(from, to);
        }}
      >
        <label className="text-xs text-muted-foreground">
          From
          <Input className="mt-1 w-40" type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="text-xs text-muted-foreground">
          To
          <Input className="mt-1 w-40" type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} />
        </label>
        <Button type="submit" disabled={loading}>Show report</Button>
        <div className="flex flex-wrap gap-1.5">
          {presets.map((p) => (
            <button
              key={p.label}
              type="button"
              aria-pressed={from === p.from && to === p.to}
              onClick={() => show(p.from, p.to)}
              className={cn("rounded-md border px-2.5 py-2 text-xs", from === p.from && to === p.to ? "border-primary bg-primary/10 text-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground")}
            >
              {p.label}
            </button>
          ))}
        </div>
      </form>

      {error && <div role="alert" className="rounded-lg border border-red-500/35 bg-red-500/10 p-3 text-sm text-red-200">{error}</div>}
      {!report && loading && <Skeleton className="h-64 rounded-lg" />}

      {report && (
        <div className={cn("space-y-4", loading && "opacity-50")} aria-busy={loading}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Total play time" value={playTime(report.total_minutes)} sub={oneDay ? day(report.from) : `${day(report.from)} to ${day(report.to)}`} />
            <Stat label="Sessions" value={String(report.total_sessions)} sub={report.total_sessions ? `${playTime(Math.round(report.total_minutes / report.total_sessions))} each on average` : undefined} />
            <Stat label="Most played" value={most?.minutes ? most.name : "None"} sub={most?.minutes ? playTime(most.minutes) : undefined} />
          </div>

          <Panel
            title="Play time by station"
            hint="Time actually played, including extra time. If the end was not recorded, the booked time counts. Play after midnight counts on the next day."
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
                        <th key={d.date} scope="col" className="whitespace-nowrap px-3 py-2 text-right font-normal">{day(d.date)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {report.consoles.map((c) => (
                      <tr key={c.name + c.id} className={c.minutes ? "text-foreground" : "text-muted-foreground"}>
                        <th scope="row" className="sticky left-0 whitespace-nowrap bg-card py-2 pr-3 text-left font-medium">{c.name}</th>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-medium">{c.minutes ? playTime(c.minutes) : "Not played"}</td>
                        <td className="px-3 py-2 text-right">{c.sessions}</td>
                        {!oneDay && c.days.map((m, i) => (
                          <td key={report.days[i].date} className={cn("whitespace-nowrap px-3 py-2 text-right", !m && "text-muted-foreground")}>{m ? playTime(m) : "–"}</td>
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

          {report.sessions.length > 0 && (
            <Panel title="Every session that day">
              <ul className="divide-y divide-border">
                {report.sessions.map((s, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{s.console}</p>
                      <p className="truncate text-xs text-muted-foreground">{s.gamer}</p>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <p className="text-foreground">{playTime(s.minutes)}</p>
                      <p className="text-xs text-muted-foreground">{clock(s.start)} to {clock(s.end)}</p>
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
