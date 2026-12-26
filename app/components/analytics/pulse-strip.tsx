import { cn } from "@/lib/utils";
import { inr, Pulse } from "@/lib/analytics-api";
import { Change } from "@/app/components/analytics/panel";

function Card({ label, value, note, children }: { label: string; value: number; note?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
        <span className="text-2xl font-semibold tabular-nums text-foreground">{inr(value)}</span>
        {note}
      </div>
      <div className="mt-auto pt-2 text-xs text-muted-foreground">{children}</div>
    </div>
  );
}

/** Today, this week and this month at a glance. Does not follow the 7d/30d/90d switch. */
export function PulseStrip({ pulse }: { pulse: Pulse }) {
  const { today, week, month } = pulse;
  const target = today.usual_total || 0;
  const filled = target > 0 ? Math.min(100, (today.revenue / target) * 100) : 0;
  const marker = target > 0 && today.usual_by_now !== null ? Math.min(100, (today.usual_by_now / target) * 100) : null;
  const gap = today.usual_by_now === null ? null : today.revenue - today.usual_by_now;
  return (
    <section aria-label="Right now" className="gaming-panel grid divide-y divide-border rounded-lg border border-border bg-card md:grid-cols-3 md:divide-x md:divide-y-0">
      <Card
        label="Today so far"
        value={today.revenue}
        note={gap !== null && (today.revenue > 0 || target > 0) && (
          <span className={cn("text-xs font-medium", gap >= 0 ? "text-emerald-400" : "text-amber-400")}>
            {Math.abs(gap) < 1 ? "right on your usual" : `${inr(Math.abs(gap))} ${gap >= 0 ? "ahead of" : "behind"} usual`}
          </span>
        )}
      >
        {target > 0 ? (
          <>
            <div className="relative mb-1.5 h-1.5 rounded-full bg-muted/70" role="img" aria-label={`${Math.round(filled)}% of a usual ${today.weekday}`}>
              <div className="h-1.5 rounded-full bg-[hsl(var(--chart-1))]" style={{ width: `${filled}%` }} />
              {marker !== null && <span className="absolute -top-0.5 h-2.5 w-0.5 rounded bg-foreground" style={{ left: `calc(${marker}% - 1px)` }} />}
            </div>
            A usual {today.weekday} makes {inr(target)}. The line is where you usually are by now.
          </>
        ) : (
          `Yesterday made ${inr(today.yesterday)}`
        )}
      </Card>
      <Card label="This week" value={week.revenue} note={week.change !== null && <Change value={week.change} versus="" />}>
        {week.last_week_same_point > 0 ? `${inr(week.last_week_same_point)} by this day last week` : "Counted from Monday"}
      </Card>
      <Card label={month.name} value={month.revenue} note={month.change !== null && <Change value={month.change} versus="" />}>
        {month.forecast !== null ? (
          <>
            On track for about <span className="font-medium text-foreground">{inr(month.forecast)}</span>
            {month.last_month_total > 0 && `. ${month.last_month_name} made ${inr(month.last_month_total)}`}
          </>
        ) : month.last_month_total > 0 ? (
          `${month.last_month_name} made ${inr(month.last_month_total)}`
        ) : (
          "A month forecast appears after two weeks of sales"
        )}
      </Card>
    </section>
  );
}
