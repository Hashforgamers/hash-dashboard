"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Lock, RefreshCw, Share2 } from "lucide-react";
import { DashboardLayout } from "@/app/(layout)/dashboard-layout";
import { HashLoader } from "@/components/ui/hash-loader";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/app/components/page-header";
import { useAccess } from "@/app/context/AccessContext";
import { useDashboardData } from "@/app/context/DashboardDataContext";
import { InsightCard } from "@/app/components/smart-insights";
import { GrowthCoach } from "@/app/components/analytics/growth-coach";
import { ChangeBars, CHART_COLORS, CohortTable, Legend, MeterList, OccupancyHeatmap, SalesChart, SimpleBars } from "@/app/components/analytics/analytics-charts";
import { FollowUps } from "@/app/components/analytics/follow-ups";
import { MoneyTab, payName } from "@/app/components/analytics/money-tab";
import { Change, Panel, Stat } from "@/app/components/analytics/panel";
import { PulseStrip } from "@/app/components/analytics/pulse-strip";
import { SmartActionButton } from "@/app/components/smart-action-dialog";
import { ANALYTICS_PERIODS, getOwnerAnalytics, inr, OwnerAnalytics } from "@/lib/analytics-api";
import { reportText } from "@/lib/analytics-messages";
import { SMART_ACTION_EVENT } from "@/lib/smart-actions";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "money", label: "Money" },
  { id: "stations", label: "Stations & hours" },
  { id: "gamers", label: "Gamers" },
  { id: "food", label: "Food & drinks" },
  { id: "growth", label: "Growth coach" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

/** Shade placeholders in the page's real layout while the numbers load. */
function AnalyticsSkeleton() {
  return (
    <div className="space-y-4 pb-6" aria-busy="true" aria-label="Loading analytics">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="rounded-lg border border-border bg-card p-3">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="mt-3 h-7 w-28" />
            <Skeleton className="mt-2 h-3 w-24" />
          </div>
        ))}
      </div>
      <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 rounded-lg" />)}
      </div>
      <div className="rounded-lg border border-border bg-card p-4">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="mt-4 h-56 w-full" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className="rounded-lg border border-border bg-card p-4">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="mt-4 h-40 w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

function AnalyticsContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { activeStaff } = useAccess();
  const { vendorId } = useDashboardData();
  const isOwner = (activeStaff?.role || "owner") === "owner";

  const tabParam = searchParams.get("tab") as TabId | null;
  const requestedTab: TabId = TABS.some((t) => t.id === tabParam) ? (tabParam as TabId) : "overview";
  const daysParam = Number(searchParams.get("days"));
  const days = (ANALYTICS_PERIODS as readonly number[]).includes(daysParam) ? daysParam : 30;

  const [data, setData] = useState<OwnerAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(searchParams.toString());
    if (value === null) next.delete(key);
    else next.set(key, value);
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const load = useCallback(
    async (fresh = false) => {
      if (!vendorId || !isOwner) return;
      setLoading(true);
      try {
        setData(await getOwnerAnalytics(vendorId, days, fresh));
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not load analytics");
      } finally {
        setLoading(false);
      }
    },
    [vendorId, days, isOwner],
  );

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    // A new offer or pass changes the advice: reload past the 5-minute cache.
    const onCreated = () => load(true);
    window.addEventListener(SMART_ACTION_EVENT, onCreated);
    return () => window.removeEventListener(SMART_ACTION_EVENT, onCreated);
  }, [load]);

  const k = data?.kpis;
  // The Money tab needs the newer server; until it is live the tab stays hidden.
  const tabs = TABS.filter((t) => t.id !== "money" || !data || data.money);
  const tab: TabId = tabs.some((t) => t.id === requestedTab) ? requestedTab : "overview";
  const periodLabel = `last ${days} days`;
  const quietHours = useMemo(() => (data?.by_hour || []).filter((h) => h.open), [data]);

  if (!isOwner) {
    return (
      <div className="dashboard-module dashboard-page-shell">
        <PageHeader title="Analytics" />
        <div className="mx-auto mt-10 max-w-md rounded-lg border border-border bg-card p-6 text-center">
          <Lock className="mx-auto h-6 w-6 text-muted-foreground" />
          <p className="mt-3 text-sm font-medium text-foreground">Analytics is for the cafe owner</p>
          <p className="mt-1 text-sm text-muted-foreground">Ask the owner to unlock the dashboard with their PIN to see sales, retention and growth ideas.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="dashboard-module dashboard-page-shell">
      <PageHeader
        title="Analytics"
        description={data ? `${shortDate(data.period.from)} to ${shortDate(data.period.to)} · compared with the ${data.period.days} days before` : "How your cafe is doing, and what to do next"}
        actions={
          <div className="flex items-center gap-2">
            <div role="group" aria-label="Period" className="inline-flex rounded-md border border-border bg-card p-0.5">
              {ANALYTICS_PERIODS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setParam("days", p === 30 ? null : String(p))}
                  className={cn("rounded px-2.5 py-1 text-xs", p === days ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
                >
                  {p}d
                </button>
              ))}
            </div>
            {data && (
              <a href={`https://wa.me/?text=${encodeURIComponent(reportText(data))}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground">
                <Share2 className="h-3.5 w-3.5" /> Share report
              </a>
            )}
            <button type="button" onClick={() => load(true)} aria-label="Refresh" className="rounded-md border border-border bg-card p-1.5 text-muted-foreground hover:text-foreground">
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
            </button>
          </div>
        }
        tabs={
          <div role="tablist" className="flex gap-1 overflow-x-auto">
            {tabs.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setParam("tab", t.id === "overview" ? null : t.id)}
                className={cn(
                  "whitespace-nowrap border-b-2 px-3 py-2 text-sm",
                  tab === t.id ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        }
      />

      {error && <div className="rounded-lg border border-red-500/35 bg-red-500/10 p-3 text-sm text-red-200">{error}</div>}
      {!data && loading && <AnalyticsSkeleton />}

      {data && k && (
        <div className="space-y-4 pb-6">
          {tab === "overview" && (
            <>
              {data.pulse && <PulseStrip pulse={data.pulse} />}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label={`Sales, ${periodLabel}`} value={inr(k.revenue)} change={<Change value={k.revenue_change} />} sub={`${inr(k.avg_spend_per_visit)} per visit`} />
                <Stat label="Gamers" value={String(k.gamers)} change={<Change value={k.gamers_change} />} sub={`${k.new_gamers} new · ${k.returning_gamers} returning`} />
                <Stat label="Stations busy" value={`${k.utilization}%`} change={<Change value={k.utilization_change} unit=" pts" />} sub={`of open hours · ${k.stations} stations`} />
                <Stat
                  label="First-timers who returned"
                  value={k.repeat_rate === null ? "–" : `${k.repeat_rate}%`}
                  sub={k.repeat_rate === null ? "Needs a few more weeks of data" : `of ${data.gamers.repeat_cohort} recent first-time gamers`}
                />
              </div>

              {data.insights.length > 0 && (
                <Panel title="What stands out" hint="Worked out from your own data. Create the offer or pass right here in one click.">
                  <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                    {data.insights.slice(0, 6).map((i) => (
                      <InsightCard key={i.title} insight={i} />
                    ))}
                  </div>
                </Panel>
              )}

              <Panel title="Daily sales" hint={`Gaming and food & drinks, ${periodLabel}`} action={<Legend items={[{ label: "Gaming", color: CHART_COLORS.gaming }, { label: "Food & drinks", color: CHART_COLORS.food }, ...(data.series.some((d) => d.previous) ? [{ label: data.period.days === 7 ? "Same day last week" : "Same day 4 weeks earlier", color: CHART_COLORS.before, dashed: true }] : [])]} />}>
                <SalesChart data={data.series} />
              </Panel>

              <div className="grid gap-4 lg:grid-cols-2">
                {data.drivers && Math.abs(data.drivers.total) >= 1 && (
                  <Panel title={`Why sales went ${data.drivers.total >= 0 ? "up" : "down"} ${inr(Math.abs(data.drivers.total))}`} hint={`Against the ${data.period.days} days before`}>
                    <ChangeBars
                      rows={[
                        { name: "Number of visits", change: data.drivers.from_visits, detail: `${data.drivers.visits_before} → ${data.drivers.visits}` },
                        { name: "Spend per visit", change: data.drivers.from_spend, detail: `${inr(data.drivers.spend_before)} → ${inr(data.drivers.spend)}` },
                      ]}
                    />
                    {data.drivers.parts.length > 0 && (
                      <div className="mt-4 border-t border-border pt-3">
                        <p className="mb-2 text-xs text-muted-foreground">The same change, by what was sold</p>
                        <ChangeBars rows={data.drivers.parts} />
                      </div>
                    )}
                  </Panel>
                )}
                <Panel title="Where the money comes from" hint={periodLabel}>
                  <MeterList
                    rows={[
                      ...data.console_types.map((t) => ({ key: `t-${t.name}`, label: t.label || t.name, sub: `${t.sessions} session${t.sessions === 1 ? "" : "s"}${t.per_hour ? ` · ${inr(t.per_hour)}/h` : ""}`, value: t.revenue, display: inr(t.revenue) })),
                      { key: "fnb", label: "Food & drinks", sub: k.fnb_attach_rate === null ? undefined : `${k.fnb_attach_rate}% of visits`, value: k.fnb_revenue, display: inr(k.fnb_revenue) },
                    ].filter((row) => row.value !== 0)}
                    empty="No sales in this period."
                  />
                </Panel>
                <Panel title="Average sales by day" hint="Your strongest and weakest days of the week">
                  <SimpleBars data={data.by_weekday} x="day" y="avg_revenue" name="Average sales" money highlightMax />
                </Panel>
                {data.pulse && data.pulse.weeks.length >= 2 && (
                  <Panel title="Week by week" hint={`This week is still running.${data.pulse.best_day ? ` Best day lately: ${data.pulse.best_day.label}, ${inr(data.pulse.best_day.revenue)}` : ""}`}>
                    <SimpleBars data={data.pulse.weeks.map((w) => ({ ...w, label: w.current ? "This week" : w.label }))} x="label" y="revenue" name="Sales" money highlightMax />
                  </Panel>
                )}
              </div>
            </>
          )}

          {tab === "money" && data.money && <MoneyTab data={data} periodLabel={periodLabel} />}

          {tab === "growth" && (
            <Panel title="Growth coach" hint="Simple, data-backed plays to bring in new gamers and keep them coming back">
              <GrowthCoach plays={data.plays} vendorId={vendorId || 0} />
            </Panel>
          )}

          {tab === "stations" && (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Stations busy" value={`${k.utilization}%`} change={<Change value={k.utilization_change} unit=" pts" />} />
                <Stat label="Sessions" value={String(k.sessions ?? k.bookings)} sub={`${k.avg_session_hours} h on average`} />
                <Stat
                  label="One hour of play earns"
                  value={data.hours?.value_per_hour ? inr(data.hours.value_per_hour) : "–"}
                  sub={data.hours?.one_percent_worth ? `1% busier is worth ${inr(data.hours.one_percent_worth)} a month` : "Needs more paid sessions"}
                />
                <Stat label="Open hours" value={`${data.opening_hours.hours_per_day} h/day`} sub={data.opening_hours.opening ? `${data.opening_hours.opening} – ${data.opening_hours.closing}` : "Set in Settings → Operating hours"} />
              </div>
              {data.hours && (data.hours.busiest.length > 0 || data.hours.quietest.length > 0) && (
                <div className="grid gap-4 lg:grid-cols-2">
                  <Panel title="Your best hours" hint="Have enough staff and snacks ready, and skip discounts here">
                    <ul className="divide-y divide-border">
                      {data.hours.busiest.map((w) => (
                        <li key={`${w.day}${w.window}`} className="flex items-center justify-between gap-3 py-2 text-sm">
                          <span className="text-foreground">{w.day}, {w.window}</span>
                          <span className="tabular-nums text-muted-foreground">{w.occupancy}% busy · {inr(w.revenue)}</span>
                        </li>
                      ))}
                    </ul>
                  </Panel>
                  <Panel title="Hours to fill" hint="Empty seats earn nothing, so a discount here costs you little">
                    {data.hours.quietest.length === 0 ? (
                      <p className="py-4 text-sm text-muted-foreground">Most hours still have room. Bring in more gamers first; the Growth coach has ideas.</p>
                    ) : (
                      <ul className="divide-y divide-border">
                        {data.hours.quietest.map((w) => (
                          <li key={`${w.day}${w.window}`} className="flex min-h-[37px] flex-wrap items-center justify-between gap-x-3 gap-y-1 py-1.5 text-sm">
                            <span className="text-foreground">{w.day}, {w.window}</span>
                            <span className="flex items-center gap-3 tabular-nums text-muted-foreground">
                              {w.occupancy}% busy <SmartActionButton action={w.action} title={`${w.day} ${w.window} is quiet`} />
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Panel>
                </div>
              )}
              <Panel title="When is the cafe busy?" hint="Stronger colour means fuller. Quiet blocks are the best time for offers.">
                <OccupancyHeatmap rows={data.heatmap} />
              </Panel>
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title="Busy by hour" hint="Average % of stations in use">
                  <SimpleBars data={quietHours} x="label" y="occupancy" name="Busy" suffix="%" />
                </Panel>
                {data.session_lengths && (
                  <Panel title="How long gamers play" hint="One visit, from start to finish">
                    <SimpleBars data={data.session_lengths} x="bucket" y="sessions" name="Sessions" />
                  </Panel>
                )}
                <Panel title="Earnings by setup" hint="Which setups pay back, per station you own">
                  <MeterList
                    valueLabel="Per station"
                    rows={data.console_types.filter((t) => t.stations && t.revenue > 0).map((t) => ({
                      key: t.name, label: t.label || t.name, sub: `${t.stations} station${t.stations === 1 ? "" : "s"} · ${t.utilization ?? 0}% busy`,
                      value: Math.round(t.revenue / t.stations!), display: inr(t.revenue / t.stations!),
                    }))}
                    empty="No paid sessions in this period."
                  />
                </Panel>
                <Panel title="Each station" hint="Share of open hours in use. Amber = barely used.">
                  <div className="max-h-72 overflow-y-auto pr-1">
                    <MeterList
                      empty="No stations yet."
                      rows={data.stations
                        .slice()
                        .sort((a, b) => b.utilization - a.utilization)
                        .map((s) => ({ key: s.id, label: s.name, sub: `${s.hours} h${s.revenue ? ` · ${inr(s.revenue)}` : ""}`, value: s.utilization, max: 100, display: `${s.utilization}%`, tone: s.utilization < 5 ? "warn" : undefined }))}
                    />
                  </div>
                </Panel>
              </div>
            </>
          )}

          {tab === "gamers" && (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="New gamers" value={String(k.new_gamers)} change={<Change value={k.new_gamers_change} />} />
                <Stat label="Returning gamers" value={String(k.returning_gamers)} />
                <Stat label="Regulars (4+ visits)" value={String(k.regulars)} />
                <Stat label="Slipping away" value={String(k.lapsed_regulars)} sub="Regulars not seen in 3+ weeks" />
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                {data.gamers.segments && (
                  <Panel title="Your gamers in groups" hint="Every gamer who ever came, and their share of all-time spend" className="lg:col-span-2">
                    <MeterList rows={data.gamers.segments.filter((g) => g.gamers > 0).map((g) => ({ key: g.key, label: g.label, sub: `${g.hint} · ${g.share}% of spend`, value: g.gamers, display: String(g.gamers), tone: g.key === "slipping" ? "warn" as const : undefined }))} wide />
                  </Panel>
                )}
                <Panel title="New gamers per day" hint={periodLabel}>
                  <SimpleBars data={data.series} x="label" y="new_gamers" name="New gamers" height={180} />
                </Panel>
                <Panel title="How often gamers visit" hint="All-time visits of gamers who came in this period">
                  <SimpleBars data={data.gamers.frequency} x="bucket" y="gamers" name="Gamers" height={180} />
                </Panel>
              </div>
              {data.gamers.cohorts && data.gamers.cohorts.length > 1 && (
                <Panel title="Do new gamers stick?" hint={`Of the gamers who first came in a month, how many came again later${data.gamers.habits?.days_to_second_visit ? `. Those who return usually do so within ${data.gamers.habits.days_to_second_visit} day${data.gamers.habits.days_to_second_visit === 1 ? "" : "s"}` : ""}`}>
                  <CohortTable rows={data.gamers.cohorts} />
                </Panel>
              )}
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title="Who to message" hint="Opens WhatsApp with the text ready. You check it and send it.">
                  <FollowUps gamers={data.gamers} />
                </Panel>
                <Panel title="Top gamers" hint={data.gamers.concentration ? `Your top 10 bring ${data.gamers.concentration.top10_share}% of sales from gamers, ${periodLabel}` : `By spend, ${periodLabel}`}>
                  <MeterList rows={data.gamers.top.map((g) => ({ key: g.user_id, label: g.name, sub: `${g.visits} visits now · ${g.lifetime_visits} all-time`, value: g.spend, display: inr(g.spend) }))} />
                  {data.gamers.acquisition.length > 0 && (
                    <div className="mt-4 border-t border-border pt-3">
                      <p className="mb-2 text-xs text-muted-foreground">How new gamers first came in</p>
                      <MeterList rows={data.gamers.acquisition.map((a) => ({ key: a.channel, label: a.channel, value: a.gamers, display: String(a.gamers) }))} />
                    </div>
                  )}
                </Panel>
              </div>
            </>
          )}

          {tab === "food" && (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Food & drinks sales" value={inr(k.fnb_revenue)} change={<Change value={k.fnb_change} />} />
                <Stat label="Visits with food" value={k.fnb_attach_rate === null ? "–" : `${k.fnb_attach_rate}%`} sub="Aim for 30%+ with a combo" />
                {data.fnb.per_visit !== undefined && <Stat label="Food per visit" value={inr(data.fnb.per_visit)} sub="Averaged over every visit" />}
                <Stat label="Share of sales" value={k.revenue ? `${Math.round((k.fnb_revenue / k.revenue) * 100)}%` : "–"} />
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title="Best sellers" hint={periodLabel}>
                  <MeterList empty="No food orders recorded in this period." rows={data.fnb.top_items.map((i) => ({ key: i.name, label: i.name, sub: `${i.qty} sold${i.qty_before ? `, ${i.qty_before} before` : ""}`, value: i.revenue, display: inr(i.revenue) }))} />
                </Panel>
                <Panel title="How gamers pay" hint={periodLabel}>
                  <MeterList rows={data.payment_mix.map((p) => ({ key: p.method, label: payName(p.method), value: p.amount, display: inr(p.amount) }))} />
                </Panel>
              </div>
            </>
          )}
          <p className="text-[11px] text-muted-foreground">Updated {new Date(data.generated_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}. Only the owner can see this page.</p>
        </div>
      )}
    </div>
  );
}

export default function AnalyticsPage() {
  return (
    <DashboardLayout contentScroll="page">
      <Suspense fallback={<HashLoader label="Loading analytics…" />}>
        <AnalyticsContent />
      </Suspense>
    </DashboardLayout>
  );
}
