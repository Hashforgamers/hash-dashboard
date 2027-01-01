"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Lock, RefreshCw, Share2 } from "lucide-react";
import { DashboardLayout } from "@/app/(layout)/dashboard-layout";
import { HashLoader } from "@/components/ui/hash-loader";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/app/components/page-header";
import { useAccess } from "@/app/context/AccessContext";
import { useDashboardData } from "@/app/context/DashboardDataContext";
import { GrowthCoach } from "@/app/components/analytics/growth-coach";
import { ChangeBars, CHART_COLORS, CohortTable, Legend, MeterList, OccupancyHeatmap, SalesChart, SimpleBars } from "@/app/components/analytics/analytics-charts";
import { clock, DetailsProvider, dayName, useDetails } from "@/app/components/analytics/details-sheet";
import { FollowUps } from "@/app/components/analytics/follow-ups";
import { FoodTab } from "@/app/components/analytics/food-tab";
import { MoneyTab } from "@/app/components/analytics/money-tab";
import { PlaytimeTab } from "@/app/components/analytics/playtime-tab";
import { Change, MoreDetails, Panel, Stat } from "@/app/components/analytics/panel";
import { TodayStat } from "@/app/components/analytics/today-stat";
import { TodoList } from "@/app/components/analytics/todo-list";
import { SmartActionButton } from "@/app/components/smart-action-dialog";
import { ANALYTICS_PERIODS, getOwnerAnalytics, inr, OwnerAnalytics } from "@/lib/analytics-api";
import { playedAt, weekdayOf, windowHours } from "@/lib/analytics-details";
import { openGamerProfile } from "@/app/components/gamer-profile-host";
import { cafeToday } from "@/lib/playtime";
import { reportText } from "@/lib/analytics-messages";
import { SMART_ACTION_EVENT } from "@/lib/smart-actions";
import { cn } from "@/lib/utils";

// Each tab answers one question an owner asks. Anything beyond the answer sits under "More details".
const TABS = [
  { id: "overview", label: "Overview", question: "How is my cafe doing, and what should I do first?" },
  { id: "money", label: "Money", question: "Where does my money come from, and who still owes me?" },
  { id: "food", label: "Food & extras", question: "What food and extras sell, and who buys them?" },
  { id: "gamers", label: "Gamers", question: "Who comes to my cafe, and who should I bring back?" },
  { id: "stations", label: "Busy hours", question: "When is my cafe full, and when is it empty?" },
  { id: "playtime", label: "Play time", question: "How long was each station played, day by day?" },
  { id: "growth", label: "Ideas", question: "What can I try to earn more?" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

// These take their own dates, so they do not wait for the 7/30/90 day numbers.
const OWN_DATES: Partial<Record<TabId, string>> = { playtime: "Hours played on each station, for the dates you choose", food: "Food, drinks and extras sold, for the dates you choose" };

/** Shade placeholders in the page's real layout while the numbers load. */
function AnalyticsSkeleton() {
  return (
    <div className="space-y-4 pb-6" aria-busy="true" aria-label="Loading analytics">
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="rounded-lg border border-border bg-card p-3">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="mt-3 h-7 w-28" />
            <Skeleton className="mt-2 h-3 w-24" />
          </div>
        ))}
      </div>
      <Skeleton className="h-44 rounded-lg" />
      <div className="rounded-lg border border-border bg-card p-4">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="mt-4 h-56 w-full" />
      </div>
    </div>
  );
}

function AnalyticsContent({ onLoaded }: { onLoaded: (stamp: string) => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { activeStaff } = useAccess();
  const { vendorId } = useDashboardData();
  const isOwner = (activeStaff?.role || "owner") === "owner";

  const tabParam = searchParams.get("tab") as TabId | null;
  const tab: TabId = TABS.some((t) => t.id === tabParam) ? (tabParam as TabId) : "overview";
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
        const next = await getOwnerAnalytics(vendorId, days, fresh);
        setData(next);
        onLoaded(next.generated_at);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not load analytics");
      } finally {
        setLoading(false);
      }
    },
    [vendorId, days, isOwner, onLoaded],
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
  const open = useDetails();
  const dates = { from: data?.period.from || "", to: data?.period.to || "" };
  const openHours = (day: string, hours: number[], label: string) =>
    open({ ...dates, kind: "sessions", title: `Who played, ${day} ${label}`, hint: "sessions running in that time", pick: (s) => playedAt(s, day, hours) });
  const month = data?.pulse?.month;
  const periodLabel = `last ${days} days`;
  const versus = `vs ${days} days before`;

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
        description={OWN_DATES[tab] ? OWN_DATES[tab] : data ? `${shortDate(data.period.from)} to ${shortDate(data.period.to)}` : "How your cafe is doing, and what to do next"}
        actions={OWN_DATES[tab] ? undefined : (
          <div className="flex items-center gap-2">
            <div role="group" aria-label="Period" className="inline-flex rounded-md border border-border bg-card p-0.5">
              {ANALYTICS_PERIODS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setParam("days", p === 30 ? null : String(p))}
                  className={cn("rounded px-2.5 py-1 text-xs", p === days ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
                >
                  {p} days
                </button>
              ))}
            </div>
            {data && (
              <a href={`https://wa.me/?text=${encodeURIComponent(reportText(data))}`} target="_blank" rel="noreferrer" aria-label="Share report on WhatsApp" className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground">
                <Share2 className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Share report</span>
              </a>
            )}
            <button type="button" onClick={() => load(true)} aria-label="Refresh" className="rounded-md border border-border bg-card p-1.5 text-muted-foreground hover:text-foreground">
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
            </button>
          </div>
        )}
        tabs={
          <div role="tablist" className="flex gap-1 overflow-x-auto">
            {TABS.map((t) => (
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

      {tab === "playtime" && <PlaytimeTab vendorId={vendorId || 0} />}
      {tab === "food" && <FoodTab vendorId={vendorId || 0} />}
      {!OWN_DATES[tab] && error && <div className="rounded-lg border border-red-500/35 bg-red-500/10 p-3 text-sm text-red-200">{error}</div>}
      {!OWN_DATES[tab] && !data && loading && <AnalyticsSkeleton />}

      {!OWN_DATES[tab] && data && k && (
        <div className="space-y-4 pb-6">
          <p className="text-sm text-muted-foreground">{TABS.find((t) => t.id === tab)?.question}</p>

          {tab === "overview" && (
            <>
              <div className={cn("grid gap-3", data.pulse ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
                {data.pulse && <TodayStat pulse={data.pulse} onClick={() => open({ kind: "sales", title: "Sales today", from: cafeToday(), to: cafeToday() })} />}
                <Stat label={`Sales, ${periodLabel}`} value={inr(k.revenue)} change={<Change value={k.revenue_change} versus={versus} />} onClick={() => open({ ...dates, kind: "sales", title: "Every sale" })} />
                <Stat label={`Gamers, ${periodLabel}`} value={String(k.gamers)} change={<Change value={k.gamers_change} versus={versus} />} sub={`${k.new_gamers} came for the first time`} onClick={() => open({ ...dates, kind: "sales", title: "Gamers who came", hint: "with what each one spent", byGamer: true, pick: (s) => s.came })} />
              </div>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {month && (
                  <Stat label={`${month.name} so far`} value={inr(month.revenue)} sub={month.forecast ? `Heading for about ${inr(month.forecast)}` : `${month.last_month_name} made ${inr(month.last_month_total)}`}
                    onClick={() => open({ kind: "sales", title: `${month.name} sales`, from: `${cafeToday().slice(0, 8)}01`, to: cafeToday() })} />
                )}
                <Stat label="Visits" value={String(k.visits)} change={<Change value={k.visits_change} versus={versus} />} />
                <Stat label="Spend per visit" value={inr(k.avg_spend_per_visit)} sub={data.fnb.per_visit ? `${inr(data.fnb.per_visit)} of it on food` : undefined} />
                {data.pulse?.best_day && (
                  <Stat label="Best day lately" value={inr(data.pulse.best_day.revenue)} sub={dayName(data.pulse.best_day.date)}
                    onClick={() => open({ kind: "sales", title: "Your best day", from: data.pulse!.best_day!.date, to: data.pulse!.best_day!.date })} />
                )}
              </div>
              <TodoList insights={data.insights} />
              <Panel title="Sales by day" hint="Click a day to see every sale" action={<Legend items={[{ label: "Gaming", color: CHART_COLORS.gaming }, { label: "Food & drinks", color: CHART_COLORS.food }]} />}>
                <SalesChart data={data.series} onPick={(d) => open({ kind: "sales", title: `Sales on ${dayName(d.date)}`, from: d.date, to: d.date })} />
              </Panel>
              <MoreDetails key="overview">
                <div className="grid gap-4 lg:grid-cols-2">
                  {data.drivers && Math.abs(data.drivers.total) >= 1 && (
                    <Panel title={`Why sales went ${data.drivers.total >= 0 ? "up" : "down"} ${inr(Math.abs(data.drivers.total))}`}>
                      <ChangeBars
                        rows={[
                          { name: "Number of visits", change: data.drivers.from_visits, detail: `${data.drivers.visits_before} → ${data.drivers.visits}` },
                          { name: "Spend per visit", change: data.drivers.from_spend, detail: `${inr(data.drivers.spend_before)} → ${inr(data.drivers.spend)}` },
                        ]}
                      />
                    </Panel>
                  )}
                  <Panel title="Average sales by weekday">
                    <SimpleBars data={data.by_weekday} x="day" y="avg_revenue" name="Average sales" money highlightMax onPick={(d) => open({ ...dates, kind: "sales", title: `Sales on every ${d.day}`, pick: (s) => weekdayOf(s.date) === d.day })} />
                  </Panel>
                </div>
              </MoreDetails>
            </>
          )}

          {tab === "money" && <MoneyTab data={data} />}

          {tab === "stations" && (
            <>
              {data.hours && (data.hours.busiest.length > 0 || data.hours.quietest.length > 0) && (
                <div className="grid gap-4 lg:grid-cols-2">
                  <Panel title="Your busiest hours" hint="Keep enough staff and snacks ready">
                    {data.hours.busiest.length === 0 ? (
                      <p className="py-4 text-sm text-muted-foreground">No busy hours yet.</p>
                    ) : (
                      <ul className="divide-y divide-border">
                        {data.hours.busiest.map((w) => (
                          <li key={`${w.day}${w.window}`} className="flex min-h-[37px] items-center justify-between gap-3 py-1.5 text-sm">
                            <button type="button" className="text-left text-foreground hover:text-primary hover:underline" onClick={() => openHours(w.day, windowHours(w.window), w.window)}>{w.day}, {w.window}</button>
                            <span className="tabular-nums text-muted-foreground">{w.occupancy}% full</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Panel>
                  <Panel title="Your quietest hours" hint="Run an offer here to fill empty seats">
                    {data.hours.quietest.length === 0 ? (
                      <p className="py-4 text-sm text-muted-foreground">Most hours still have room. Bring in more gamers first; the Ideas tab can help.</p>
                    ) : (
                      <ul className="divide-y divide-border">
                        {data.hours.quietest.map((w) => (
                          <li key={`${w.day}${w.window}`} className="flex min-h-[37px] flex-wrap items-center justify-between gap-x-3 gap-y-1 py-1.5 text-sm">
                            <button type="button" className="text-left text-foreground hover:text-primary hover:underline" onClick={() => openHours(w.day, windowHours(w.window), w.window)}>{w.day}, {w.window}</button>
                            <span className="flex items-center gap-3 tabular-nums text-muted-foreground">
                              {w.occupancy}% full <SmartActionButton action={w.action} title={`${w.day} ${w.window} is quiet`} />
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Panel>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Stations in use" value={`${k.utilization}%`} change={k.utilization_change === null ? undefined : <Change value={k.utilization_change} unit=" points" versus={versus} />} sub="Average while you are open" />
                <Stat label="Sessions" value={String(k.sessions ?? k.bookings)} sub={`${k.avg_session_hours} h each on average`} onClick={() => open({ ...dates, kind: "sessions", title: "Every session", hint: "by time actually played, including scan and play" })} />
                {data.hours?.value_per_hour != null && <Stat label="Earned per hour played" value={inr(data.hours.value_per_hour)} />}
                {data.hours?.one_percent_worth != null && <Stat label="Filling 1% more" value={inr(data.hours.one_percent_worth)} sub="More in 30 days" />}
              </div>
              <Panel title="Your week, hour by hour" hint="Click an hour to see who played then">
                <OccupancyHeatmap rows={data.heatmap} onPick={(day, hour) => openHours(day, [hour], clock(`${String(hour).padStart(2, "0")}:00`))} />
              </Panel>
              <MoreDetails key="stations">
                <Panel title="Each station" hint="Share of open hours in use. Amber means barely used. Click one to see who played on it.">
                  <MeterList
                    empty="No stations yet."
                    rows={data.stations
                      .slice()
                      .sort((a, b) => b.utilization - a.utilization)
                      .map((s) => ({ key: s.id, label: s.name, sub: s.revenue ? `earned ${inr(s.revenue)}${s.per_hour ? `, ${inr(s.per_hour)} an hour` : ""}` : undefined, value: s.utilization,
                        onClick: () => open({ ...dates, kind: "sessions", title: `Who played on ${s.name}`, pick: (x) => x.console_id === s.id }), max: 100, display: `${s.utilization}%`, tone: s.utilization < 5 ? "warn" : undefined }))}
                  />
                </Panel>
                {data.session_lengths && data.session_lengths.some((s) => s.sessions > 0) && (
                  <Panel title="How long gamers stay" hint="Sessions by booked time">
                    <MeterList rows={data.session_lengths.map((s) => ({ key: s.bucket, label: s.bucket, value: s.sessions, display: String(s.sessions) }))} />
                  </Panel>
                )}
              </MoreDetails>
            </>
          )}

          {tab === "gamers" && (
            <>
              <div className="grid grid-cols-3 gap-3">
                <Stat label="New" value={String(k.new_gamers)} sub="First visit" onClick={() => open({ ...dates, kind: "sales", title: "New gamers", hint: "first visit in these dates", byGamer: true, pick: (s) => s.came && Boolean(s.first_time) })} />
                <Stat label="Came back" value={String(k.returning_gamers)} sub="Visited before" onClick={() => open({ ...dates, kind: "sales", title: "Gamers who came back", hint: "had visited before", byGamer: true, pick: (s) => s.came && !s.first_time })} />
                <Stat label="Slipping away" value={String(k.lapsed_regulars)} sub="Not seen in 3+ weeks" />
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title="Who to message" hint="Opens WhatsApp with the text ready for you to send">
                  <FollowUps gamers={data.gamers} />
                </Panel>
                <Panel title="Your top gamers" hint={`By spend, ${periodLabel}. Click one to open their profile`}>
                  <MeterList rows={data.gamers.top.slice(0, 8).map((g) => ({ key: g.user_id, label: g.name, sub: `${g.visits} visit${g.visits === 1 ? "" : "s"}`, value: g.spend, display: inr(g.spend), onClick: () => openGamerProfile(g.user_id, { name: g.name }) }))} />
                </Panel>
              </div>
              {data.gamers.segments && data.gamers.segments.some((s) => s.gamers > 0) && (
                <div className="grid gap-4 lg:grid-cols-2">
                  <Panel title="All your gamers" hint="Everyone who ever came, by how they visit">
                    <MeterList rows={data.gamers.segments.filter((s) => s.gamers > 0).map((s) => ({ key: s.key, label: s.label, sub: s.hint, value: s.gamers, display: String(s.gamers) }))} />
                  </Panel>
                  <Panel title="Do they come back?">
                    <ul className="divide-y divide-border text-sm">
                      {([
                        ["New gamers who came again", data.gamers.repeat_rate === null ? null : `${data.gamers.repeat_rate}%`],
                        ["Days until the second visit", data.gamers.habits?.days_to_second_visit ?? null],
                        ["Days between a regular's visits", data.gamers.habits?.regular_gap_days ?? null],
                        ["What a regular spends in a month", data.gamers.regular_monthly_spend == null ? null : inr(data.gamers.regular_monthly_spend)],
                        ["Sales from your top 10 gamers", data.gamers.concentration ? `${data.gamers.concentration.top10_share}%` : null],
                      ] as const).map(([label, value]) => (
                        <li key={label} className="flex items-center justify-between gap-3 py-2">
                          <span className="text-muted-foreground">{label}</span>
                          <span className="tabular-nums text-foreground">{value ?? "Not enough visits yet"}</span>
                        </li>
                      ))}
                    </ul>
                  </Panel>
                </div>
              )}
              {(data.gamers.acquisition.length > 0 || (data.gamers.cohorts?.length || 0) > 1) && (
                <MoreDetails key="gamers">
                  {data.gamers.cohorts && data.gamers.cohorts.length > 1 && (
                    <Panel title="Do new gamers come back?" hint="Of the gamers who first came in a month, how many came again later">
                      <CohortTable rows={data.gamers.cohorts} />
                    </Panel>
                  )}
                  {data.gamers.acquisition.length > 0 && (
                    <Panel title="How new gamers first booked">
                      <MeterList rows={data.gamers.acquisition.map((a) => ({ key: a.channel, label: a.channel, value: a.gamers, display: String(a.gamers) }))} />
                    </Panel>
                  )}
                </MoreDetails>
              )}
            </>
          )}

          {tab === "growth" && <GrowthCoach plays={data.plays} vendorId={vendorId || 0} />}

          <p className="text-[11px] text-muted-foreground">Updated {new Date(data.generated_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}. Only the owner can see this page.</p>
        </div>
      )}
    </div>
  );
}

function AnalyticsWithDetails() {
  const { vendorId } = useDashboardData();
  const [stamp, setStamp] = useState("");
  return (
    <DetailsProvider vendorId={vendorId || 0} refresh={stamp}>
      <AnalyticsContent onLoaded={setStamp} />
    </DetailsProvider>
  );
}

export default function AnalyticsPage() {
  return (
    <DashboardLayout contentScroll="page">
      <Suspense fallback={<HashLoader label="Loading analytics…" />}>
        <AnalyticsWithDetails />
      </Suspense>
    </DashboardLayout>
  );
}
