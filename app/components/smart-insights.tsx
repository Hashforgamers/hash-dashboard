"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Info, Lightbulb, TriangleAlert, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { getPageInsights, Insight, InsightTone } from "@/lib/analytics-api";
import { useDashboardData } from "@/app/context/DashboardDataContext";

const TONE: Record<InsightTone, { icon: typeof Info; ring: string; iconColor: string; label: string }> = {
  good: { icon: CheckCircle2, ring: "border-emerald-500/30 bg-emerald-500/[0.06]", iconColor: "text-emerald-400", label: "Going well" },
  warn: { icon: TriangleAlert, ring: "border-amber-500/30 bg-amber-500/[0.06]", iconColor: "text-amber-400", label: "Needs attention" },
  tip: { icon: Lightbulb, ring: "border-primary/30 bg-primary/[0.06]", iconColor: "text-primary", label: "Idea" },
  info: { icon: Info, ring: "border-border bg-muted/40", iconColor: "text-muted-foreground", label: "Good to know" },
};

export function InsightCard({ insight, onDismiss, compact = false }: { insight: Insight; onDismiss?: () => void; compact?: boolean }) {
  const tone = TONE[insight.tone] || TONE.info;
  const Icon = tone.icon;
  return (
    <div className={cn("relative flex min-w-0 gap-3 rounded-lg border p-3", tone.ring)}>
      <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", tone.iconColor)} aria-label={tone.label} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium leading-snug text-foreground">{insight.title}</p>
        {!compact && <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{insight.detail}</p>}
        {insight.href && (
          <Link href={insight.href} className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
            {compact ? "Details" : "Take action"} <ArrowRight className="h-3 w-3" />
          </Link>
        )}
      </div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} aria-label="Hide this hint" className="absolute right-2 top-2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

const HIDDEN_KEY = "smart_insights_hidden_v1";

function hiddenToday(): Record<string, string> {
  try {
    const all = JSON.parse(localStorage.getItem(HIDDEN_KEY) || "{}") as Record<string, string>;
    const today = new Date().toDateString();
    return Object.fromEntries(Object.entries(all).filter(([, day]) => day === today));
  } catch {
    return {};
  }
}

/**
 * Up to three data-backed hints for the page, shown under the page header.
 * Renders nothing while loading, on error, or when there is nothing useful to say,
 * so it never gets in the way. A hint hidden with × stays hidden for the day.
 */
export function SmartInsights({ page, className }: { page: string; className?: string }) {
  const { vendorId } = useDashboardData();
  const [items, setItems] = useState<Insight[]>([]);
  const [hidden, setHidden] = useState<Record<string, string>>({});

  useEffect(() => {
    setHidden(hiddenToday());
    if (!vendorId) return;
    let alive = true;
    getPageInsights(vendorId, page)
      .then((res) => alive && setItems(res.insights || []))
      .catch(() => alive && setItems([]));
    return () => {
      alive = false;
    };
  }, [vendorId, page]);

  const visible = items.filter((i) => !hidden[`${page}:${i.title}`]);
  if (!visible.length) return null;

  const dismiss = (insight: Insight) => {
    const next = { ...hiddenToday(), [`${page}:${insight.title}`]: new Date().toDateString() };
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(next));
    setHidden(next);
  };

  return (
    <section aria-label="Smart hints" className={cn("grid gap-2 sm:grid-cols-2 xl:grid-cols-3", className)}>
      {visible.map((insight) => (
        <InsightCard key={insight.title} insight={insight} onDismiss={() => dismiss(insight)} />
      ))}
    </section>
  );
}
