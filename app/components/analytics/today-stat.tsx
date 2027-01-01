import { inr, Pulse } from "@/lib/analytics-api";
import { Stat } from "@/app/components/analytics/panel";
import { cn } from "@/lib/utils";

/** Today's sales against what the cafe usually has by this time. Does not follow the period switch. */
export function TodayStat({ pulse, onClick }: { pulse: Pulse; onClick?: () => void }) {
  const { today } = pulse;
  const gap = today.usual_by_now === null ? null : today.revenue - today.usual_by_now;
  const known = gap !== null && (today.revenue > 0 || (today.usual_total || 0) > 0);
  return (
    <Stat
      label="Sales today so far"
      onClick={onClick}
      value={inr(today.revenue)}
      change={known && (
        <span className={cn("text-[11px] font-medium", gap >= 0 ? "text-emerald-400" : "text-amber-400")}>
          {Math.abs(gap) < 1 ? "Same as usual by now" : `${inr(Math.abs(gap))} ${gap >= 0 ? "more" : "less"} than usual by now`}
        </span>
      )}
      sub={today.usual_total ? `A usual ${today.weekday} ends at ${inr(today.usual_total)}` : `Yesterday made ${inr(today.yesterday)}`}
    />
  );
}
