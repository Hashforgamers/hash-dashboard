"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";
import { CohortRow, compactInr, inr, OwnerAnalytics } from "@/lib/analytics-api";

// Dashboard chart tokens: --chart-1 (blue) for gaming, --chart-2 (emerald) for food & drinks.
const GAMING = "hsl(var(--chart-1))";
const FOOD = "hsl(var(--chart-2))";
const BEFORE = "hsl(var(--muted-foreground))";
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

export function Legend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          {i.dashed ? <span className="w-4 border-t-2 border-dashed" style={{ borderColor: i.color }} /> : <span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} />}
          {i.label}
        </span>
      ))}
    </div>
  );
}

/** Daily sales, gaming and food stacked, with the same weekday some weeks earlier as a dashed line. */
export function SalesChart({ data }: { data: OwnerAnalytics["series"] }) {
  const compare = data.some((d) => (d.previous || 0) > 0);
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap={data.length > 45 ? 1 : "18%"}>
          <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} minTickGap={24} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={48} tickFormatter={compactInr} />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: "hsl(var(--muted) / 0.5)" }} />
          <Bar dataKey="gaming" name="Gaming" stackId="s" fill={GAMING} maxBarSize={28} stroke="hsl(var(--card))" strokeWidth={data.length > 45 ? 0 : 1} />
          <Bar dataKey="fnb" name="Food & drinks" stackId="s" fill={FOOD} maxBarSize={28} radius={[3, 3, 0, 0]} stroke="hsl(var(--card))" strokeWidth={data.length > 45 ? 0 : 1} />
          {compare && <Line type="linear" dataKey="previous" name="Same day earlier" stroke={BEFORE} strokeWidth={1.5} strokeDasharray="4 4" dot={false} activeDot={{ r: 3 }} />}
        </ComposedChart>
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
          <XAxis dataKey={x} tick={AXIS} tickLine={false} axisLine={false} interval={data.length > 14 ? Math.ceil(data.length / 7) - 1 : data.length > 8 ? "equidistantPreserveStart" : 0} />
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

const hourLabel = (h: number) => `${h % 12 || 12}${h < 12 ? "a" : "p"}`;

/** Weekday × hour: how full the cafe is, or what each hour earns. One hue, light to dark; closed hours left blank. */
export function OccupancyHeatmap({ rows }: { rows: OwnerAnalytics["heatmap"] }) {
  const [view, setView] = useState<"busy" | "money">("busy");
  const openHours = Array.from({ length: 24 }, (_, h) => h).filter((h) => rows.some((r) => r.hours[h] !== null));
  const hasMoney = rows.some((r) => r.money?.some((v) => (v || 0) > 0));
  const money = hasMoney && view === "money";
  const cells = (row: OwnerAnalytics["heatmap"][number]) => (money ? row.money! : row.hours);
  const top = money ? Math.max(1, ...rows.flatMap((r) => r.money!.map((v) => v || 0))) : 100;
  return (
    <div>
      {hasMoney && (
        <div role="group" aria-label="Show" className="mb-3 inline-flex rounded-md border border-border p-0.5">
          {([["busy", "How busy"], ["money", "What it earns"]] as const).map(([id, text]) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}
              className={cn("rounded px-2.5 py-1 text-xs", view === id ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}>
              {text}
            </button>
          ))}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full border-separate" style={{ borderSpacing: 2 }}>
          <thead>
            <tr>
              <th className="w-10" />
              {openHours.map((h) => (
                <th key={h} className="px-0.5 text-center text-[10px] font-normal text-muted-foreground">{hourLabel(h)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.day}>
                <th scope="row" className="pr-2 text-left text-xs font-normal text-muted-foreground">{row.day}</th>
                {openHours.map((h) => {
                  const v = cells(row)[h];
                  const share = v === null ? 0 : Math.min(1, v / top);
                  const text = v === null ? "closed" : money ? `${inr(v)} on average` : `${v}% of stations busy`;
                  return (
                    <td
                      key={h}
                      title={`${row.day} ${hourLabel(h)}: ${text}`}
                      className="h-7 min-w-[26px] rounded-[4px] text-center text-[10px] tabular-nums"
                      style={{
                        background: v === null ? "transparent" : `hsl(var(--chart-1) / ${0.08 + share * 0.85})`,
                        color: share >= 0.55 ? "white" : "hsl(var(--muted-foreground))",
                      }}
                    >
                      {v === null ? "" : money ? (v > 0 ? compactInr(v).replace("₹", "") : "") : v >= 10 ? v : ""}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
        <span>{money ? "Little" : "Quiet"}</span>
        <span className="h-2 w-24 rounded-full" style={{ background: "linear-gradient(90deg, hsl(var(--chart-1) / 0.08), hsl(var(--chart-1) / 0.93))" }} />
        <span>{money ? "Most" : "Full"}</span>
        <span className="ml-2">{money ? "Average ₹ from gaming in that hour." : "Numbers are % of stations busy."}</span>
      </div>
    </div>
  );
}

/** What pushed sales up or down: bars grow left (less) or right (more) from the middle. */
export function ChangeBars({ rows }: { rows: { name: string; change: number; detail?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.change)));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => {
        const up = r.change >= 0;
        return (
          <li key={r.name} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm text-foreground">{r.name}</p>
              {r.detail && <p className="truncate text-[11px] text-muted-foreground">{r.detail}</p>}
            </div>
            <div className="relative h-2">
              <span className="absolute inset-y-[-3px] left-1/2 w-px bg-border" />
              <span
                className={cn("absolute inset-y-0", up ? "left-1/2 rounded-r-full bg-emerald-400/80" : "right-1/2 rounded-l-full bg-red-400/80")}
                style={{ width: `${Math.max(1, (Math.abs(r.change) / max) * 50)}%` }}
              />
            </div>
            <span className="w-20 text-right text-sm tabular-nums text-foreground">{up ? "+" : "−"}{inr(Math.abs(r.change))}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Of the gamers who first came in a month, the share who came again in each later month. */
export function CohortTable({ rows }: { rows: CohortRow[] }) {
  const columns = rows[0]?.returned.length || 0;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate text-center" style={{ borderSpacing: 2 }}>
        <thead>
          <tr className="text-[11px] text-muted-foreground">
            <th className="pr-2 text-left font-normal">First came in</th>
            <th className="px-2 font-normal">New gamers</th>
            {Array.from({ length: columns }, (_, i) => <th key={i} className="min-w-[52px] font-normal">{i === 0 ? "Next month" : `${i + 1} months`}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.month}>
              <th scope="row" className="whitespace-nowrap pr-2 text-left text-sm font-normal text-foreground">{r.month}</th>
              <td className="text-sm tabular-nums text-muted-foreground">{r.gamers}</td>
              {r.returned.map((v, i) => (
                <td
                  key={i}
                  title={v === null ? undefined : `${v}% of the gamers who first came in ${r.month} came again ${i === 0 ? "the next month" : `${i + 1} months later`}${i === r.partial_index ? " (this month so far)" : ""}`}
                  className="h-8 rounded-[4px] text-xs tabular-nums"
                  style={{ background: v === null ? "transparent" : `hsl(var(--chart-1) / ${0.08 + Math.min(100, v) / 100 * 0.85})`, color: v !== null && v >= 55 ? "white" : "hsl(var(--foreground))" }}
                >
                  {v === null ? "" : `${v}%${i === r.partial_index ? "*" : ""}`}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] text-muted-foreground">* This month so far, so it can still rise.</p>
    </div>
  );
}

/** Horizontal meter rows: label, bar, value. */
export function MeterList({ rows, valueLabel, empty = "No data yet.", wide = false }: {
  rows: { key: string | number; label: string; sub?: string; value: number; max?: number; display: string; tone?: "warn" | "good" }[];
  valueLabel?: string;
  empty?: string;
  /** More room for the text under each label, for full-width panels. */
  wide?: boolean;
}) {
  if (!rows.length) return <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>;
  const max = Math.max(1, ...rows.map((r) => r.max ?? r.value));
  return (
    <div className="space-y-2.5">
      {valueLabel && <p className="text-right text-[11px] uppercase tracking-wide text-muted-foreground">{valueLabel}</p>}
      {rows.map((r) => (
        <div key={r.key} className={cn("grid items-center gap-3", wide ? "grid-cols-[minmax(0,9rem)_1fr_auto] md:grid-cols-[minmax(0,22rem)_1fr_auto]" : "grid-cols-[minmax(0,11rem)_1fr_auto]")}>
          <div className="min-w-0">
            <p className="truncate text-sm text-foreground">{r.label}</p>
            {r.sub && <p className={cn("text-[11px] text-muted-foreground", !wide && "truncate")}>{r.sub}</p>}
          </div>
          <div className="h-2 rounded-full bg-muted/70">
            <div
              className={cn("h-2 rounded-full", r.tone === "warn" ? "bg-amber-400/80" : "bg-[hsl(var(--chart-1))]")}
              style={{ width: `${Math.max(r.value > 0 ? 2 : 0, Math.min(100, (r.value / (r.max ?? max)) * 100))}%` }}
            />
          </div>
          <span className="w-20 text-right text-sm tabular-nums text-foreground">{r.display}</span>
        </div>
      ))}
    </div>
  );
}

export const CHART_COLORS = { gaming: GAMING, food: FOOD, before: BEFORE };
