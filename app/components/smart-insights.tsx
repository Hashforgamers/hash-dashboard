"use client";

import { useEffect, useState } from "react";
import Link from "@/components/ui/app-link";
import { ArrowRight, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Info, Lightbulb, Sparkles, TriangleAlert, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { getPageInsights, Insight, InsightTone } from "@/lib/analytics-api";
import { useDashboardData } from "@/app/context/DashboardDataContext";
import { SmartActionButton, useCanRunAction } from "@/app/components/smart-action-dialog";
import { SMART_ACTION_EVENT } from "@/lib/smart-actions";

const TONE: Record<InsightTone, { icon: typeof Info; ring: string; iconColor: string; dot: string; label: string }> = {
  good: { icon: CheckCircle2, ring: "border-emerald-500/30 bg-emerald-500/[0.06]", iconColor: "text-emerald-400", dot: "bg-emerald-400", label: "Going well" },
  warn: { icon: TriangleAlert, ring: "border-amber-500/30 bg-amber-500/[0.06]", iconColor: "text-amber-400", dot: "bg-amber-400", label: "Needs attention" },
  tip: { icon: Lightbulb, ring: "border-primary/30 bg-primary/[0.06]", iconColor: "text-primary", dot: "bg-primary", label: "Idea" },
  info: { icon: Info, ring: "border-border bg-muted/40", iconColor: "text-muted-foreground", dot: "bg-muted-foreground", label: "Good to know" },
};

/** A full hint card (Analytics overview): title, evidence, and a one-click action when there is one. */
export function InsightCard({ insight, onDismiss, compact = false }: { insight: Insight; onDismiss?: () => void; compact?: boolean }) {
  const tone = TONE[insight.tone] || TONE.info;
  const Icon = tone.icon;
  const actionable = useCanRunAction(insight.action);
  return (
    <div className={cn("relative flex min-w-0 gap-3 rounded-lg border p-3", tone.ring)}>
      <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", tone.iconColor)} aria-label={tone.label} />
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="pr-5 text-sm font-medium leading-snug text-foreground">{insight.title}</p>
        {!compact && <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{insight.detail}</p>}
        {(actionable || insight.href) && (
          <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-2">
            <SmartActionButton action={insight.action} title={insight.title} />
            {insight.href && (
              <Link href={insight.href} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                {actionable || compact ? "Details" : "Take action"} <ArrowRight className="h-3 w-3" />
              </Link>
            )}
          </div>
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
 * Smart tips for the page: one slim strip under the page header.
 * Shows one tip at a time (actionable ones first) with a one-click "Create offer / pass",
 * a link for more, a pager and a hide button. Renders nothing while loading, on error,
 * or when there is nothing useful to say. A tip hidden with × stays hidden for the day.
 */
export function SmartInsights({ page, className }: { page: string; className?: string }) {
  const { vendorId } = useDashboardData();
  const [items, setItems] = useState<Insight[]>([]);
  const [hidden, setHidden] = useState<Record<string, string>>({});
  const [index, setIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setHidden(hiddenToday());
    if (!vendorId) return;
    let alive = true;
    getPageInsights(vendorId, page)
      .then((res) => {
        if (!alive) return;
        const list = [...(res.insights || [])];
        // Tips you can act on right here come first; otherwise keep the server's priority order.
        list.sort((a, b) => Number(Boolean(b.action)) - Number(Boolean(a.action)));
        setItems(list);
      })
      .catch(() => alive && setItems([]));
    return () => {
      alive = false;
    };
  }, [vendorId, page]);

  useEffect(() => {
    // Once an offer or pass is created, the tips that asked for it are done.
    const onCreated = (e: Event) => {
      const type = (e as CustomEvent<{ type: string }>).detail?.type;
      setItems((list) => list.filter((i) => i.action?.type !== type));
    };
    window.addEventListener(SMART_ACTION_EVENT, onCreated);
    return () => window.removeEventListener(SMART_ACTION_EVENT, onCreated);
  }, []);

  const visible = items.filter((i) => !hidden[`${page}:${i.title}`]);
  const position = Math.max(0, Math.min(index, visible.length - 1));
  const current = visible[position];
  const actionable = useCanRunAction(current?.action);
  if (!current) return null;

  const tone = TONE[current.tone] || TONE.info;
  const go = (step: number) => {
    setExpanded(false);
    setIndex((position + step + visible.length) % visible.length);
  };
  const dismiss = () => {
    const next = { ...hiddenToday(), [`${page}:${current.title}`]: new Date().toDateString() };
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(next));
    setHidden(next);
    setExpanded(false);
  };

  return (
    <section
      aria-label="Smart tips"
      className={cn("rounded-xl border border-primary/20 bg-gradient-to-r from-primary/[0.08] via-card/60 to-card/40 px-3 py-2", className)}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 sm:flex-nowrap">
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-primary">
          <Sparkles className="h-3 w-3" /> Smart tip
        </span>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="group flex min-w-0 flex-1 basis-40 items-center gap-2 text-left"
        >
          <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", tone.dot)} aria-label={tone.label} />
          <span className={cn("min-w-0 text-sm font-medium text-foreground", !expanded && "line-clamp-2 sm:truncate")}>{current.title}</span>
          <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:text-foreground", expanded && "rotate-180")} />
        </button>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <SmartActionButton action={current.action} title={current.title} />
          {current.href && (
            <Link
              href={current.href}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium hover:bg-muted",
                actionable ? "text-muted-foreground hover:text-foreground" : "text-primary",
              )}
            >
              {actionable ? "More" : "Take action"} <ArrowRight className="h-3 w-3" />
            </Link>
          )}
          {visible.length > 1 && (
            <span className="flex items-center text-[11px] tabular-nums text-muted-foreground">
              <button type="button" onClick={() => go(-1)} aria-label="Previous tip" className="rounded p-0.5 hover:bg-muted hover:text-foreground">
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              {position + 1}/{visible.length}
              <button type="button" onClick={() => go(1)} aria-label="Next tip" className="rounded p-0.5 hover:bg-muted hover:text-foreground">
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </span>
          )}
          <button type="button" onClick={dismiss} aria-label="Hide this tip for today" className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      {expanded && <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground sm:pl-[92px]">{current.detail}</p>}
    </section>
  );
}
