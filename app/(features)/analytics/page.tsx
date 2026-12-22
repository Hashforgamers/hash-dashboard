"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "@/components/ui/app-link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowDownRight, ArrowUpRight, Lock, MessageCircle, RefreshCw } from "lucide-react";
import { DashboardLayout } from "@/app/(layout)/dashboard-layout";
import { HashLoader } from "@/components/ui/hash-loader";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/app/components/page-header";
import { useAccess } from "@/app/context/AccessContext";
import { useDashboardData } from "@/app/context/DashboardDataContext";
import { InsightCard } from "@/app/components/smart-insights";
import { GrowthCoach } from "@/app/components/analytics/growth-coach";
import { CHART_COLORS, Legend, MeterList, OccupancyHeatmap, SalesChart, SimpleBars } from "@/app/components/analytics/analytics-charts";
import { ANALYTICS_PERIODS, getOwnerAnalytics, inr, OwnerAnalytics } from "@/lib/analytics-api";
import { SMART_ACTION_EVENT } from "@/lib/smart-actions";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "growth", label: "Growth coach" },
  { id: "stations", label: "Stations & hours" },
  { id: "gamers", label: "Gamers" },
  { id: "food", label: "Food & drinks" },
] as const;
type TabId = (typeof TABS)[number]["id"];

function Panel({ title, hint, action, children, className }: { title: string; hint?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("gaming-panel rounded-lg border border-border bg-card p-4", className)}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className="section-title text-sm font-semibold text-foreground">{title}</h2>
          {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Change({ value, unit = "%", invert = false }: { value: number | null | undefined; unit?: string; invert?: boolean }) {
  if (value === null || value === undefined) return <span className="text-[11px] text-muted-foreground">no earlier data</span>;
  const up = value >= 0;
  const good = invert ? !up : up;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-[11px] font-medium", good ? "text-emerald-400" : "text-red-400")}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {up ? "+" : ""}
      {value}
      {unit} <span className="font-normal text-muted-foreground">vs before</span>
    </span>
  );
}

function Stat({ label, value, sub, change }: { label: string; value: string; sub?: string; change?: React.ReactNode }) {
  return (
    <div className="gaming-panel rounded-lg border border-border bg-card p-3">
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">{value}</p>
      <div className="mt-0.5 min-h-[16px]">{change}</div>
      {sub && <p className="mt-0.5 text-[11px] text-muted-foreground">{sub}</p>}
    </div>
  );
}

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

function whatsappLink(phone: string | null, name: string) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  const number = digits.length === 10 ? `91${digits}` : digits;
  const text = `Hi ${name.split(" ")[0]}, we miss you at the cafe! Come play this week, your next hour has a little something from us.`;
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

function AnalyticsContent() {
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
        description={data ? `${data.period.from} to ${data.period.to} · compared with the ${days} days before` : "How your cafe is doing, and what to do next"}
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
            <button type="button" onClick={() => load(true)} aria-label="Refresh" className="rounded-md border border-border bg-card p-1.5 text-muted-foreground hover:text-foreground">
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
            </button>
          </div>
        }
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

      {error && <div className="rounded-lg border border-red-500/35 bg-red-500/10 p-3 text-sm text-red-200">{error}</div>}
      {!data && loading && <AnalyticsSkeleton />}

      {data && k && (
        <div className="space-y-4 pb-6">
          {tab === "overview" && (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Sales" value={inr(k.revenue)} change={<Change value={k.revenue_change} />} sub={`${inr(k.avg_spend_per_visit)} per visit`} />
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

              <Panel title="Daily sales" hint={`Gaming and food & drinks, ${periodLabel}`} action={<Legend items={[{ label: "Gaming", color: CHART_COLORS.gaming }, { label: "Food & drinks", color: CHART_COLORS.food }]} />}>
                <SalesChart data={data.series} />
              </Panel>

              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title="Average sales by day" hint="Your strongest and weakest days of the week">
                  <SimpleBars data={data.by_weekday} x="day" y="avg_revenue" name="Average sales" money highlightMax />
                </Panel>
                <Panel title="Where the money comes from" hint={periodLabel}>
                  <MeterList
                    rows={[
                      ...data.console_types.map((t) => ({ key: `t-${t.name}`, label: t.name, sub: `${t.sessions} sessions`, value: t.revenue, display: inr(t.revenue) })),
                      { key: "fnb", label: "Food & drinks", sub: k.fnb_attach_rate === null ? undefined : `${k.fnb_attach_rate}% of sessions`, value: k.fnb_revenue, display: inr(k.fnb_revenue) },
                    ]}
                  />
                </Panel>
              </div>
            </>
          )}

          {tab === "growth" && (
            <Panel title="Growth coach" hint="Simple, data-backed plays to bring in new gamers and keep them coming back">
              <GrowthCoach plays={data.plays} vendorId={vendorId || 0} />
            </Panel>
          )}

          {tab === "stations" && (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Stations busy" value={`${k.utilization}%`} change={<Change value={k.utilization_change} unit=" pts" />} />
                <Stat label="Sessions" value={String(k.bookings)} sub={periodLabel} />
                <Stat label="Average session" value={`${k.avg_session_hours} h`} />
                <Stat label="Open hours" value={`${data.opening_hours.hours_per_day} h/day`} sub={data.opening_hours.opening ? `${data.opening_hours.opening} – ${data.opening_hours.closing}` : "Set in Settings → Operating hours"} />
              </div>
              <Panel title="When is the cafe busy?" hint="Dark = full, light = empty seats. Quiet blocks are the best time for offers.">
                <OccupancyHeatmap rows={data.heatmap} />
              </Panel>
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title="Busy by hour" hint="Average % of stations in use">
                  <SimpleBars data={quietHours} x="label" y="occupancy" name="Busy" suffix="%" />
                </Panel>
                <Panel title="Each station" hint="Share of open hours in use. Amber = barely used.">
                  <div className="max-h-72 overflow-y-auto pr-1">
                    <MeterList
                      empty="No stations yet."
                      rows={data.stations
                        .slice()
                        .sort((a, b) => b.utilization - a.utilization)
                        .map((s) => ({ key: s.id, label: s.name, sub: `${s.sessions} sessions · ${s.hours} h`, value: s.utilization, max: 100, display: `${s.utilization}%`, tone: s.utilization < 5 ? "warn" : undefined }))}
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
                <Panel title="New gamers per day" hint={periodLabel}>
                  <SimpleBars data={data.series} x="label" y="new_gamers" name="New gamers" height={180} />
                </Panel>
                <Panel title="How often gamers visit" hint="All-time visits of gamers who came in this period">
                  <SimpleBars data={data.gamers.frequency} x="bucket" y="gamers" name="Gamers" height={180} />
                </Panel>
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title="Win them back" hint="Regulars who stopped coming. A personal message works best.">
                  {data.gamers.lapsed.length === 0 ? (
                    <p className="py-6 text-center text-sm text-muted-foreground">Nobody is slipping away right now. Nice.</p>
                  ) : (
                    <ul className="max-h-80 divide-y divide-border overflow-y-auto">
                      {data.gamers.lapsed.map((g) => {
                        const wa = whatsappLink(g.phone, g.name);
                        return (
                          <li key={g.user_id} className="flex items-center justify-between gap-3 py-2">
                            <div className="min-w-0">
                              <Link href={`/know-your-gamers?gamer=${g.user_id}`} className="truncate text-sm font-medium text-foreground hover:underline">{g.name}</Link>
                              <p className="text-[11px] text-muted-foreground">{g.visits} visits · {inr(g.lifetime)} spent · last seen {g.days_away} days ago</p>
                            </div>
                            {wa && (
                              <a href={wa} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-500/40 px-2 py-1 text-xs text-emerald-300 hover:bg-emerald-500/10">
                                <MessageCircle className="h-3.5 w-3.5" /> Message
                              </a>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </Panel>
                <Panel title="Top gamers" hint={`By spend, ${periodLabel}`}>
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
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                <Stat label="Food & drinks sales" value={inr(k.fnb_revenue)} change={<Change value={k.fnb_change} />} />
                <Stat label="Sessions with food" value={k.fnb_attach_rate === null ? "–" : `${k.fnb_attach_rate}%`} sub="Aim for 30%+ with a combo" />
                <Stat label="Share of sales" value={k.revenue ? `${Math.round((k.fnb_revenue / k.revenue) * 100)}%` : "–"} />
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title="Best sellers" hint={periodLabel}>
                  <MeterList empty="No food orders recorded in this period." rows={data.fnb.top_items.map((i) => ({ key: i.name, label: i.name, sub: `${i.qty} sold`, value: i.revenue, display: inr(i.revenue) }))} />
                </Panel>
                <Panel title="How gamers pay" hint={periodLabel}>
                  <MeterList rows={data.payment_mix.map((p) => ({ key: p.method, label: p.method.replace(/_/g, " "), value: p.amount, display: inr(p.amount) }))} />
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
