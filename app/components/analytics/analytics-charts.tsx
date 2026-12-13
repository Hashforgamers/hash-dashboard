"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";
import { compactInr, inr, OwnerAnalytics } from "@/lib/analytics-api";

// Dashboard chart tokens: --chart-1 (blue) for gaming, --chart-2 (emerald) for food & drinks.
const GAMING = "hsl(var(--chart-1))";
const FOOD = "hsl(var(--chart-2))";
const AXIS = { fontSize: 11, fill: "hsl(var(--muted-foreground))" };

function ChartTooltip({ active, payload, label, money = true, suffix = "" }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-medium text-foreground">{label}</p>
      {payload.map((p: any) => (
        <p key={p.dataKey} className="flex items-center gap-2 text-muted-foreground">
          <span className="h-2 w-2 rounded-sm" style={{ background: p.color || p.fill }} />
          {p.name}: <span className="font-medium text-foreground">{money ? inr(p.value) : `${p.value}${suffix}`}</span>
        </p>
      ))}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

/** Daily sales, gaming and food stacked. */
export function SalesChart({ data }: { data: OwnerAnalytics["series"] }) {
  const dense = data.length > 45;
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} interval={dense ? 13 : data.length > 14 ? 4 : 0} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={48} tickFormatter={compactInr} />
          <Tooltip content={<ChartTooltip />} cursor={{ stroke: "hsl(var(--muted-foreground))", strokeDasharray: "3 3" }} />
          <Area type="monotone" dataKey="gaming" name="Gaming" stackId="s" stroke={GAMING} fill={GAMING} fillOpacity={0.25} strokeWidth={2} />
          <Area type="monotone" dataKey="fnb" name="Food & drinks" stackId="s" stroke={FOOD} fill={FOOD} fillOpacity={0.25} strokeWidth={2} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Single-series bars, e.g. average sales by weekday or gamers by visit count. */
export function SimpleBars({ data, x, y, name, money = false, suffix = "", height = 200, highlightMax = false }: {
  data: any[]; x: string; y: string; name: string; money?: boolean; suffix?: string; height?: number; highlightMax?: boolean;
}) {
  const max = Math.max(0, ...data.map((d) => Number(d[y]) || 0));
  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey={x} tick={AXIS} tickLine={false} axisLine={false} interval={data.length > 14 ? Math.ceil(data.length / 7) - 1 : 0} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={44} tickFormatter={money ? compactInr : (v) => `${v}${suffix}`} />
          <Tooltip content={<ChartTooltip money={money} suffix={suffix} />} cursor={{ fill: "hsl(var(--muted) / 0.5)" }} />
          <Bar dataKey={y} name={name} radius={[4, 4, 0, 0]} maxBarSize={36}>
            {data.map((d, i) => (
              <Cell key={i} fill={GAMING} fillOpacity={highlightMax && Number(d[y]) === max && max > 0 ? 1 : 0.55} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Weekday × hour occupancy. One hue, light to dark; closed hours left blank. */
export function OccupancyHeatmap({ rows }: { rows: OwnerAnalytics["heatmap"] }) {
  const openHours = Array.from({ length: 24 }, (_, h) => h).filter((h) => rows.some((r) => r.hours[h] !== null));
  const label = (h: number) => `${h % 12 || 12}${h < 12 ? "a" : "p"}`;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate" style={{ borderSpacing: 2 }}>
        <thead>
          <tr>
            <th className="w-10" />
            {openHours.map((h) => (
              <th key={h} className="px-0.5 text-center text-[10px] font-normal text-muted-foreground">{label(h)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.day}>
              <th scope="row" className="pr-2 text-left text-xs font-normal text-muted-foreground">{row.day}</th>
              {openHours.map((h) => {
                const v = row.hours[h];
                return (
                  <td
                    key={h}
                    title={v === null ? `${row.day} ${label(h)}: closed` : `${row.day} ${label(h)}: ${v}% of stations busy`}
                    className="h-7 min-w-[22px] rounded-[4px] text-center text-[10px] tabular-nums"
                    style={{
                      background: v === null ? "transparent" : `hsl(var(--chart-1) / ${0.08 + Math.min(100, v) / 100 * 0.85})`,
                      color: v !== null && v >= 55 ? "white" : "hsl(var(--muted-foreground))",
                    }}
                  >
                    {v === null ? "" : v >= 10 ? v : ""}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground">
        <span>Quiet</span>
        <span className="h-2 w-24 rounded-full" style={{ background: "linear-gradient(90deg, hsl(var(--chart-1) / 0.08), hsl(var(--chart-1) / 0.93))" }} />
        <span>Full</span>
        <span className="ml-2">Numbers are % of stations busy.</span>
      </div>
    </div>
  );
}

/** Horizontal meter rows: label, bar, value. */
export function MeterList({ rows, valueLabel, empty = "No data yet." }: {
  rows: { key: string | number; label: string; sub?: string; value: number; max?: number; display: string; tone?: "warn" | "good" }[];
  valueLabel?: string;
  empty?: string;
}) {
  if (!rows.length) return <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>;
  const max = Math.max(1, ...rows.map((r) => r.max ?? r.value));
  return (
    <div className="space-y-2.5">
      {valueLabel && <p className="text-right text-[11px] uppercase tracking-wide text-muted-foreground">{valueLabel}</p>}
      {rows.map((r) => (
        <div key={r.key} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm text-foreground">{r.label}</p>
            {r.sub && <p className="truncate text-[11px] text-muted-foreground">{r.sub}</p>}
          </div>
          <div className="h-2 rounded-full bg-muted/70">
            <div
              className={cn("h-2 rounded-full", r.tone === "warn" ? "bg-amber-400/80" : "bg-[hsl(var(--chart-1))]")}
              style={{ width: `${Math.max(r.value > 0 ? 2 : 0, Math.min(100, (r.value / (r.max ?? max)) * 100))}%` }}
            />
          </div>
          <span className="w-16 text-right text-sm tabular-nums text-foreground">{r.display}</span>
        </div>
      ))}
    </div>
  );
}

export const CHART_COLORS = { gaming: GAMING, food: FOOD };
