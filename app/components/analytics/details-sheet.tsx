"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { GamerName } from "@/app/components/gamer-profile-host";
import { SimpleBars } from "@/app/components/analytics/analytics-charts";
import { payName } from "@/app/components/analytics/money-tab";
import { inr } from "@/lib/analytics-api";
import { getSales, ItemLine, people, perDay, PlaySession, SaleLine, SalesReport } from "@/lib/analytics-details";
import { downloadActivityCsv } from "@/lib/cafe-activity";
import { CafeApiError } from "@/lib/cafe-api";
import { getPlaytime, PlaytimeReport, playTime } from "@/lib/playtime";
import { cn } from "@/lib/utils";

type Dates = { title: string; hint?: string; from: string; to: string; /** Open on the list per gamer. */ byGamer?: boolean };
/** What was clicked: which lines stand behind the number, and what to add up. */
export type Detail = Dates & (
  | { kind: "sales"; pick?: (s: SaleLine) => boolean; value?: "amount" | "gaming" | "food" | "discount" | "lost_value" }
  | { kind: "items"; pick?: (i: ItemLine) => boolean }
  | { kind: "sessions"; pick?: (s: PlaySession) => boolean }
);

const OpenDetails = createContext<(detail: Detail) => void>(() => {});
export const useDetails = () => useContext(OpenDetails);

export const dayName = (iso: string, options: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-IN", { ...options, timeZone: "UTC" });
export const clock = (time: string) => new Date(`2000-01-01T${time.slice(-5)}:00Z`).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
export const loadProblem = (e: unknown) =>
  e instanceof CafeApiError && e.status === 404 ? "This needs the latest server update, which is not live yet."
    : e instanceof Error ? e.message : "Could not load this. Please try again.";

/** One row of any list: who, what, and how much. */
interface Line { key: string; user_id: number | null; gamer: string; title?: string; note: string; date: string; value: number; display: string; side?: string; warn?: boolean }

const join = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(" · ");

function saleLine(s: SaleLine, key: "amount" | "gaming" | "food" | "discount" | "lost_value"): Line {
  const unpaid = s.method === "unpaid";
  return {
    key: s.id, user_id: s.user_id, gamer: s.gamer, date: s.date, value: s[key], display: inr(s[key]), warn: unpaid && !s.lost,
    note: join(`${dayName(s.date)}, ${clock(s.time)}`, s.type_label !== "Other" && s.type_label, unpaid ? null : payName(s.method), s.staff && `by ${s.staff}`),
    side: s.lost ? (s.lost === "no_show" ? "Did not come" : "Cancelled")
      : s.amount < 0 ? "Refund" : unpaid ? "Not paid yet"
      : key === "discount" ? `off ${inr(s.amount + s.discount)}`
      : key === "amount" ? join(s.food > 0 && `${inr(s.food)} food`, s.discount > 0 && `${inr(s.discount)} off`) : undefined,
  };
}

const SOURCES = { session: null, desk: "Sold at the desk", order: "Ordered by the gamer", return: "Returned" };
const itemLine = (i: ItemLine, n: number): Line => ({
  key: `i${n}`, user_id: i.user_id, gamer: i.gamer, title: `${i.qty} × ${i.name}`, date: i.date, value: i.revenue, display: inr(i.revenue),
  note: join(dayName(i.date) + (i.time && i.source !== "session" ? `, ${clock(i.time)}` : ""), i.station, SOURCES[i.source], i.staff && `by ${i.staff}`),
});

function sessionLine(s: PlaySession, n: number): Line {
  const paid = s.bill ? s.bill.gaming + s.bill.food : 0;
  return {
    key: `s${n}`, user_id: s.user_id ?? null, gamer: s.gamer, date: s.start.slice(0, 10), value: s.minutes, display: playTime(s.minutes),
    note: join(s.console, `${dayName(s.start)}, ${clock(s.start)} to ${clock(s.end)}`, s.group && "Group"),
    side: s.bill ? join(inr(paid), s.bill.food > 0 && `${inr(s.bill.food)} food`, s.bill.unpaid >= 1 && `${inr(s.bill.unpaid)} not paid`) : undefined,
    warn: Boolean(s.bill && s.bill.unpaid >= 1),
  };
}

const sum = <T,>(rows: T[], value: (row: T) => number) => rows.reduce((total, row) => total + value(row), 0);
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const PAGE = 100;

function view(detail: Detail, sales: SalesReport | null, play: PlaytimeReport | null) {
  if (detail.kind === "sessions") {
    const rows = (play?.sessions || []).filter(detail.pick || (() => true));
    const unpaid = sum(rows, (s) => s.bill?.unpaid || 0);
    return {
      lines: rows.map(sessionLine).reverse(), noun: "session", format: playTime, chart: "Hours played",
      stats: [["Play time", playTime(sum(rows, (s) => s.minutes))], ["Sessions", String(rows.length)],
        ["Billed", inr(sum(rows, (s) => (s.bill ? s.bill.gaming + s.bill.food : 0))), unpaid >= 1 ? `${inr(unpaid)} not paid yet` : undefined]],
      csv: [["Gamer", "Station", "Start", "End", "Hours", "Gaming (Rs)", "Food & extras (Rs)", "Not paid yet (Rs)"],
        ...rows.map((s) => [s.gamer, s.console, s.start.replace("T", " "), s.end.replace("T", " "), (s.minutes / 60).toFixed(2), s.bill?.gaming ?? "", s.bill?.food ?? "", s.bill?.unpaid ?? ""])],
    };
  }
  if (detail.kind === "items") {
    const rows = (sales?.items || []).filter(detail.pick || (() => true));
    return {
      lines: rows.map(itemLine), noun: "sale", format: inr, chart: "Sales",
      stats: [["Sold", String(sum(rows, (i) => i.qty))], ["Sales", inr(sum(rows, (i) => i.revenue))], ["Buyers", String(people(rows).length)]],
      csv: [["Date", "Time", "Item", "Category", "Quantity", "Price (Rs)", "Gamer", "Station", "Sold by"],
        ...rows.map((i) => [i.date, i.source === "session" ? "" : i.time || "", i.name, i.category, i.qty, i.revenue, i.gamer, i.station || "", i.staff || ""])],
    };
  }
  const key = detail.value || "amount";
  const rows = (sales?.sales || []).filter((s) => (detail.pick ? detail.pick(s) : true) && (key === "amount" || s[key] !== 0));
  return {
    lines: rows.map((s) => saleLine(s, key)), noun: key === "lost_value" ? "booking" : "payment", format: inr, chart: "Amount",
    stats: [["Total", inr(sum(rows, (s) => s[key]))], [key === "lost_value" ? "Bookings" : "Payments", String(rows.length)], ["Gamers", String(people(rows).length)]],
    csv: [["Date", "Time", "Gamer", "Amount (Rs)", "Gaming (Rs)", "Food & extras (Rs)", "Discount (Rs)", "Paid with", "Console type", "Staff"],
      ...rows.map((s) => [s.date, s.time, s.gamer, key === "lost_value" ? s.lost_value : s.amount, s.gaming, s.food, s.discount, payName(s.method), s.type_label || "", s.staff || ""])],
  };
}

function Body({ detail, sales, play }: { detail: Detail; sales: SalesReport | null; play: PlaytimeReport | null }) {
  const shown = useMemo(() => view(detail, sales, play), [detail, sales, play]);
  const [byGamer, setByGamer] = useState(Boolean(detail.byGamer));
  const [find, setFind] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const word = find.trim().toLowerCase();
  const lines = shown.lines.filter((l) => !word || `${l.gamer} ${l.title || ""} ${l.note}`.toLowerCase().includes(word));
  const gamers = people(lines).map((g) => ({ ...g, total: sum(g.lines, (l) => l.value) })).sort((a, b) => b.total - a.total);
  const days = perDay(detail.from, detail.to, shown.lines, (l) => l.date, (l) => (detail.kind === "sessions" ? l.value / 60 : l.value)).map((d) => ({ ...d, value: Math.round(d.value * 10) / 10 }));
  const size = byGamer ? gamers.length : lines.length;

  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        {shown.stats.map(([label, value, sub]) => (
          <div key={label} className="min-w-0 rounded-lg border border-border bg-card p-2.5">
            <p className="text-[11px] text-muted-foreground">{label}</p>
            <p className="truncate text-lg font-semibold tabular-nums text-foreground">{value}</p>
            {sub && <p className="text-[11px] text-amber-400">{sub}</p>}
          </div>
        ))}
      </div>
      {shown.lines.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Nothing recorded here for these dates.</p>
      ) : (
        <>
          {days.length > 1 && new Set(shown.lines.map((l) => l.date)).size > 1 && (
            <div className="shrink-0">
              <SimpleBars data={days} x="label" y="value" name={shown.chart} money={detail.kind !== "sessions"} suffix="h" height={120} highlightMax />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Show as" className="inline-flex rounded-md border border-border bg-card p-0.5">
              {[false, true].map((g) => (
                <button key={String(g)} type="button" aria-pressed={byGamer === g} onClick={() => { setByGamer(g); setLimit(PAGE); }}
                  className={cn("rounded px-2.5 py-1 text-xs", byGamer === g ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
                  {g ? "By gamer" : `Every ${shown.noun}`}
                </button>
              ))}
            </div>
            <Input aria-label="Search this list" placeholder="Search" value={find} onChange={(e) => { setFind(e.target.value); setLimit(PAGE); }} className="h-8 min-w-0 flex-1" />
            <Button variant="outline" size="sm" onClick={() => downloadActivityCsv([[detail.title, `${detail.from} to ${detail.to}`], ...shown.csv] as (string | number)[][], `${detail.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${detail.from}-to-${detail.to}.csv`)}>
              <Download className="mr-1.5 h-3.5 w-3.5" /> Excel
            </Button>
          </div>
          <ul className="divide-y divide-border">
            {byGamer ? gamers.slice(0, limit).map((g) => (
              <li key={`${g.user_id}-${g.gamer}`} className="flex items-center justify-between gap-3 py-2 text-sm">
                <div className="min-w-0">
                  <GamerName userId={g.user_id} name={g.gamer} className="block max-w-full truncate font-medium text-foreground" />
                  <p className="text-xs text-muted-foreground">{count(g.lines.length, shown.noun)}</p>
                </div>
                <span className="shrink-0 font-medium tabular-nums text-foreground">{shown.format(g.total)}</span>
              </li>
            )) : lines.slice(0, limit).map((l) => (
              <li key={l.key} className="flex items-start justify-between gap-3 py-2 text-sm">
                <div className="min-w-0">
                  {l.title && <p className="truncate font-medium text-foreground">{l.title}</p>}
                  <GamerName userId={l.user_id} name={l.gamer} className={cn("block max-w-full truncate", l.title ? "text-xs text-foreground" : "font-medium text-foreground")} />
                  <p className="text-xs text-muted-foreground">{l.note}</p>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <p className="font-medium text-foreground">{l.display}</p>
                  {l.side && <p className={cn("text-xs", l.warn ? "text-amber-400" : "text-muted-foreground")}>{l.side}</p>}
                </div>
              </li>
            ))}
          </ul>
          {size === 0 && <p className="py-4 text-center text-sm text-muted-foreground">No match for that search.</p>}
          {size > limit && <Button variant="outline" size="sm" onClick={() => setLimit(limit + PAGE)}>Show more ({size - limit} left)</Button>}
        </>
      )}
    </>
  );
}

/** Lets any number on the page open the lines behind it. Each set of dates is fetched once. */
export function DetailsProvider({ vendorId, refresh, children }: { vendorId: number; /** Changes when the page reloads, so details do too. */ refresh?: string; children: React.ReactNode }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState<{ detail: Detail; sales: SalesReport | null; play: PlaytimeReport | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cache = useRef(new Map<string, Promise<unknown>>());

  useEffect(() => cache.current.clear(), [vendorId, refresh]);

  const show = useCallback((next: Detail) => {
    setDetail(next);
    setOpen(true);
  }, []);

  useEffect(() => {
    if (!detail || !vendorId) return;
    let current = true;
    const key = `${vendorId}/${detail.kind === "sessions" ? "play" : "sales"}/${detail.from}/${detail.to}`;
    const request = cache.current.get(key) || (detail.kind === "sessions" ? getPlaytime : getSales)(vendorId, detail.from, detail.to);
    cache.current.set(key, request);
    setError(null);
    request.then(
      (data) => current && setLoaded({ detail, sales: detail.kind === "sessions" ? null : (data as SalesReport), play: detail.kind === "sessions" ? (data as PlaytimeReport) : null }),
      (e) => {
        cache.current.delete(key);
        if (current) setError(loadProblem(e));
      },
    );
    return () => { current = false; };
  }, [detail, vendorId]);

  const dates = detail && (detail.from === detail.to ? dayName(detail.from) : `${dayName(detail.from)} to ${dayName(detail.to)}`);
  return (
    <OpenDetails.Provider value={show}>
      {children}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="dashboard-module flex w-full flex-col gap-4 overflow-y-auto sm:max-w-xl">
          <SheetHeader className="pr-6 text-left">
            <SheetTitle>{detail?.title}</SheetTitle>
            <SheetDescription>{join(dates, detail?.hint)}</SheetDescription>
          </SheetHeader>
          {error ? <div role="alert" className="rounded-lg border border-red-500/35 bg-red-500/10 p-3 text-sm text-red-200">{error}</div>
            : loaded && loaded.detail === detail ? <Body key={detail.title + detail.from + detail.to} {...loaded} />
            : <div className="space-y-3" aria-busy="true" aria-label="Loading">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12 w-full" />)}</div>}
        </SheetContent>
      </Sheet>
    </OpenDetails.Provider>
  );
}
