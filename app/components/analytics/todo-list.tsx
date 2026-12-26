import Link from "@/components/ui/app-link";
import { ArrowRight } from "lucide-react";
import { Insight } from "@/lib/analytics-api";
import { Panel } from "@/app/components/analytics/panel";
import { SmartActionButton, useCanRunAction } from "@/app/components/smart-action-dialog";

function Todo({ insight, index }: { insight: Insight; index: number }) {
  const canCreate = useCanRunAction(insight.action);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 sm:flex-nowrap">
      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-medium text-primary">{index + 1}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground">{insight.title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{insight.detail}</p>
      </div>
      <div className="ml-9 shrink-0 sm:ml-0">
        {canCreate ? (
          <SmartActionButton action={insight.action} title={insight.title} />
        ) : (
          insight.href && (
            <Link href={insight.href} className="inline-flex items-center gap-1 rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted/50">
              Open <ArrowRight className="h-3 w-3" />
            </Link>
          )
        )}
      </div>
    </li>
  );
}

/** The three things most worth doing now, best first. Facts with nothing to do are left out. */
export function TodoList({ insights }: { insights: Insight[] }) {
  const todo = insights.filter((i) => (i.tone === "warn" || i.tone === "tip") && (i.action || (i.href && i.href !== "/analytics"))).slice(0, 3);
  if (!todo.length) return null;
  return (
    <Panel title="Do these first">
      <ol className="-my-3 divide-y divide-border">
        {todo.map((insight, i) => <Todo key={insight.title} insight={insight} index={i} />)}
      </ol>
    </Panel>
  );
}
