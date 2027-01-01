"use client";

import { useMemo, useState } from "react";
import Link from "@/components/ui/app-link";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MeterList, SimpleBars } from "@/app/components/analytics/analytics-charts";
import { DateRange } from "@/app/components/analytics/date-range";
import { dayName, useDetails } from "@/app/components/analytics/details-sheet";
import { Change, Panel, Stat } from "@/app/components/analytics/panel";
import { useDatedReport } from "@/app/components/analytics/use-dated-report";
import { inr } from "@/lib/analytics-api";
import { getSales, isItem, itemTotals, ItemTotal, people, perDay, unsold } from "@/lib/analytics-details";
import { downloadActivityCsv } from "@/lib/cafe-activity";
import { cafeToday, playtimePresets } from "@/lib/playtime";
import { cn } from "@/lib/utils";

type SortKey = "name" | "qty" | "revenue" | "buyers" | "stock";
const change = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

/** Which food, drinks and extras sold, how many, and who bought them. */
export function FoodTab({ vendorId }: { vendorId: number }) {
  const [today] = useState(() => cafeToday());
  const { from, to, setDates, show, report, loading, error } = useDatedReport(getSales, vendorId, playtimePresets(today)[2]);
  const open = useDetails();
  const [category, setCategory] = useState<string | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; down: boolean }>({ key: "revenue", down: true });

  const totals = useMemo(() => (report ? itemTotals(report) : []), [report]);
  const categories = Array.from(new Set(totals.map((i) => i.category)));
  const active = category && categories.includes(category) ? category : null;
  const value = (i: ItemTotal) => i[sort.key] ?? -1;
  const rows = totals.filter((i) => !active || i.category === active)
    .sort((a, b) => (value(a) < value(b) ? -1 : value(a) > value(b) ? 1 : 0) * (sort.down ? -1 : 1));
  const revenue = report?.items.reduce((sum, i) => sum + i.revenue, 0) || 0;
  const qty = report?.items.reduce((sum, i) => sum + i.qty, 0) || 0;
  const before = Object.values(report?.before || {}).reduce((sum, b) => sum + b.revenue, 0);
  const most = Math.max(1, ...totals.map((i) => i.revenue));
  const missing = report ? unsold(report) : [];
  const dates = report && { from: report.from, to: report.to };
  const buyers = report ? people(report.items).map((g) => ({ ...g, spent: g.lines.reduce((sum, l) => sum + l.revenue, 0), count: g.lines.reduce((sum, l) => sum + l.qty, 0) })).filter((g) => g.spent > 0).sort((a, b) => b.spent - a.spent).slice(0, 8) : [];

  const header = (key: SortKey, label: string, className = "text-right") => (
    <th scope="col" aria-sort={sort.key === key ? (sort.down ? "descending" : "ascending") : "none"} className={cn("whitespace-nowrap px-3 py-2 font-normal first:pl-0", className)}>
      <button type="button" onClick={() => setSort({ key, down: sort.key === key ? !sort.down : key !== "name" })} className={cn("hover:text-foreground", sort.key === key && "text-foreground")}>
        {label}{sort.key === key ? (sort.down ? " ↓" : " ↑") : ""}
      </button>
    </th>
  );

  return (
    <div className="space-y-4 pb-6">
      <DateRange today={today} from={from} to={to} busy={loading} onChange={setDates} onShow={show} />
      {error && <div role="alert" className="rounded-lg border border-red-500/35 bg-red-500/10 p-3 text-sm text-red-200">{error}</div>}
      {!report && loading && <Skeleton className="h-64 rounded-lg" />}

      {report && dates && (
        <div className={cn("space-y-4", loading && "opacity-50")} aria-busy={loading}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Food & extras sold" value={inr(revenue)} change={<Change value={change(revenue, before)} versus="vs the same days before" />} sub="At menu price, before discounts"
              onClick={() => open({ ...dates, kind: "items", title: "Food & extras sold" })} />
            <Stat label="Items sold" value={String(qty)} sub={totals[0] ? `Best seller: ${totals[0].name}` : undefined} onClick={totals[0] && (() => open({ ...dates, kind: "items", title: totals[0].name, pick: isItem(totals[0].name) }))} />
            <Stat label="Visits that bought something" value={report.visits ? `${Math.round((report.visits_with_food / report.visits) * 100)}%` : "0%"} sub={`${report.visits_with_food} of ${report.visits} visits`}
              onClick={() => open({ ...dates, kind: "items", title: "Who bought food & extras", byGamer: true })} />
          </div>

          {report.from !== report.to && totals.length > 0 && (
            <Panel title="Food & extras by day" hint="Click a day to see what sold">
              <SimpleBars data={perDay(report.from, report.to, report.items, (i) => i.date, (i) => i.revenue)} x="label" y="value" name="Food & extras" money highlightMax
                onPick={(d) => open({ kind: "items", title: `Sold on ${dayName(d.date)}`, from: d.date, to: d.date })} />
            </Panel>
          )}

          <Panel
            title="What sold"
            hint="Click an item to see who bought it and when"
            action={totals.length > 0 && (
              <Button variant="outline" size="sm" onClick={() => downloadActivityCsv([
                ["Food and extras sold", `${report.from} to ${report.to}`],
                ["Item", "Category", "Sold", "Sales (Rs)", "Sold in the same days before", "Buyers", "In stock"],
                ...totals.map((i) => [i.name, i.category, i.qty, i.revenue, i.before ?? "", i.buyers, i.stock ?? ""]),
                [], ["Date", "Item", "Quantity", "Price (Rs)", "Gamer", "Station", "Sold by"],
                ...report.items.map((i) => [i.date, i.name, i.qty, i.revenue, i.gamer, i.station || "", i.staff || ""]),
              ], `food-and-extras-${report.from}-to-${report.to}.csv`)}>
                <Download className="mr-1.5 h-3.5 w-3.5" /> Download for Excel
              </Button>
            )}
          >
            {totals.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No food or extras sold in these dates. <Link href="/manage-extraservice" className="text-primary hover:underline">Open your menu</Link>
              </p>
            ) : (
              <>
                {categories.length > 1 && (
                  <div role="group" aria-label="Category" className="mb-2 flex flex-wrap gap-1.5">
                    {[null, ...categories].map((c) => (
                      <button key={c || "all"} type="button" aria-pressed={active === c} onClick={() => setCategory(c)}
                        className={cn("rounded-full border px-2.5 py-1 text-xs", active === c ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>
                        {c || "All"}
                      </button>
                    ))}
                  </div>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full text-sm tabular-nums">
                    <thead>
                      <tr className="border-b border-border text-xs text-muted-foreground">
                        {header("name", "Item", "text-left")}{header("qty", "Sold")}{header("revenue", "Sales")}{header("buyers", "Buyers")}{header("stock", "In stock")}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {rows.map((i) => {
                        const moved = i.before === null ? 0 : i.qty - i.before;
                        return (
                          <tr key={i.name} onClick={() => open({ ...dates, kind: "items", title: i.name, pick: isItem(i.name) })} className="cursor-pointer text-foreground hover:bg-muted/40">
                            <th scope="row" className="py-2 pr-3 text-left font-medium">
                              <button type="button" className="text-left hover:underline">{i.name}</button>
                              <span className="mt-1 block h-1 max-w-[12rem] rounded-full bg-muted/70"><span className="block h-1 rounded-full bg-[hsl(var(--chart-2))]" style={{ width: `${Math.max(2, (i.revenue / most) * 100)}%` }} /></span>
                            </th>
                            <td className="whitespace-nowrap px-3 py-2 text-right">
                              {i.qty}
                              {moved !== 0 && <span className={cn("block text-[11px]", moved > 0 ? "text-emerald-400" : "text-red-400")}>{Math.abs(moved)} {moved > 0 ? "more" : "fewer"}</span>}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-right">{inr(i.revenue)}</td>
                            <td className="px-3 py-2 text-right">{i.buyers}</td>
                            <td className={cn("whitespace-nowrap px-3 py-2 text-right", i.low ? "text-amber-400" : "text-muted-foreground")}>
                              {i.stock === null ? "–" : i.stock}{i.low && <span className="block text-[11px]">{i.stock! <= 0 ? "Out of stock" : "Running low"}</span>}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Panel>

          {(buyers.length > 0 || missing.length > 0) && (
            <div className="grid gap-4 lg:grid-cols-2">
              {buyers.length > 0 && (
                <Panel title="Who buys the most" hint="Click to see what they bought">
                  <MeterList rows={buyers.map((g) => ({
                    key: `${g.user_id}-${g.gamer}`, label: g.gamer, sub: `${g.count} item${g.count === 1 ? "" : "s"}`, value: g.spent, display: inr(g.spent),
                    onClick: () => open({ ...dates, kind: "items", title: `What ${g.gamer} bought`, pick: (i) => (g.user_id ? i.user_id === g.user_id : !i.user_id && i.gamer === g.gamer) }),
                  }))} />
                </Panel>
              )}
              {missing.length > 0 && (
                <Panel title="Not sold in these dates" hint="On your menu, but nobody bought it">
                  <ul className="max-h-80 divide-y divide-border overflow-y-auto pr-1">
                    {missing.map((m, n) => (
                      <li key={n} className="flex items-center justify-between gap-3 py-2 text-sm">
                        <span className="min-w-0"><span className="block truncate text-foreground">{m.name}</span><span className="text-[11px] text-muted-foreground">{m.category}</span></span>
                        <span className="shrink-0 text-right tabular-nums text-foreground">{inr(m.price)}{m.stock !== null && <span className="block text-[11px] text-muted-foreground">{m.stock} in stock</span>}</span>
                      </li>
                    ))}
                  </ul>
                  <Link href="/manage-extraservice" className="mt-3 inline-block text-xs text-primary hover:underline">Change the menu</Link>
                </Panel>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
