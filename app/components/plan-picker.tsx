"use client";
import {Check, Minus, Monitor, Plus, Sparkles, Tv} from "lucide-react";
import {Button} from "@/components/ui/button";
import {CYCLES, Cycle, PLAN_FEATURES, Plan, bestSaving, featureLabel, isShared, money, planPrice, recommendPlan, stepUp, unitWord} from "@/lib/plans";

export type PlanAction = {label: string; disabled?: boolean; note?: string};

const LOOKS = [
  {card: "plan-hero-0", dot: "bg-white text-zinc-900", line: "border-zinc-600", number: "text-foreground", tick: "text-zinc-300"},
  {card: "plan-hero-1", dot: "bg-blue-500 text-white", line: "border-blue-500/60", number: "text-blue-300", tick: "text-blue-400"},
  {card: "plan-hero-2", dot: "bg-purple-500 text-white", line: "border-purple-500/60", number: "text-purple-300", tick: "text-purple-400"},
];

function Stepper({value, min, onChange, label}: {value: number; min: number; onChange: (value: number) => void; label: string}) {
  return (
    <div className="flex items-center gap-1">
      <Button size="icon-sm" variant="outline" aria-label={`Fewer ${label}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}><Minus className="h-3.5 w-3.5" /></Button>
      <span className="w-9 text-center font-semibold tabular-nums" aria-label={label}>{value}</span>
      <Button size="icon-sm" variant="outline" aria-label={`More ${label}`} onClick={() => onChange(Math.min(10000, value + 1))}><Plus className="h-3.5 w-3.5" /></Button>
    </div>
  );
}

/** Price cards, "which plan fits" helper and comparison. All state lives in the parent. */
export function PlanPicker({plans, cycle, onCycle, extra, onExtra, stations, onStations, currentCode, busy, actionFor, onChoose}: {
  plans: Plan[]; cycle: Cycle; onCycle: (cycle: Cycle) => void;
  extra: Record<string, number>; onExtra: (code: string, value: number) => void;
  stations: number; onStations: (value: number) => void;
  currentCode?: string; busy: boolean;
  actionFor: (plan: Plan, extra: number) => PlanAction;
  onChoose: (plan: Plan, extra: number) => void;
}) {
  const pick = recommendPlan(plans, stations, cycle);
  const pickAction = pick ? actionFor(pick.plan, pick.extra) : null;
  const next = pick ? stepUp(plans, pick, cycle) : null;
  const shared = plans.some(isShared);
  const word = unitWord(shared);
  return (
    <section aria-label="Plans" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="!text-xl font-semibold">Simple plans for your cafe</h2>
          <p className="text-muted-foreground">{shared ? "One price for the dashboard, PC kiosk and PS TV lock." : "Pick a plan and billing period."} Prices in INR.</p>
        </div>
        <div role="radiogroup" aria-label="Billing period" className="inline-flex rounded-full border border-border bg-card/60 p-1">
          {(Object.keys(CYCLES) as Cycle[]).map((value) => {
            const saving = bestSaving(plans, value);
            return (
              <button key={value} type="button" role="radio" aria-checked={cycle === value} disabled={busy} onClick={() => onCycle(value)}
                className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${cycle === value ? "bg-white text-zinc-900" : "text-muted-foreground hover:text-foreground"}`}>
                {CYCLES[value].label}{value === "yearly" && saving > 0 ? <span className={`ml-1.5 text-xs ${cycle === value ? "text-emerald-700" : "text-emerald-400"}`}>Save up to {saving}%</span> : null}
              </button>
            );
          })}
        </div>
      </div>

      {plans.length > 1 && pick && pickAction && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-border bg-card/60 px-4 py-3">
          <span className="font-medium">{shared ? "How many PCs and consoles do you run?" : "How many PCs do you run?"}</span>
          <Stepper value={stations} min={1} onChange={onStations} label={`${word} you run`} />
          <p className="min-w-0 basis-full text-muted-foreground sm:flex-1 sm:basis-0" aria-live="polite">
            Best price: <strong className="text-foreground">{pick.plan.name}{pick.extra ? ` + ${pick.extra} extra` : ""}</strong> at <strong className="text-foreground">{money(Math.round(pick.perMonth))}/mo</strong>
            {next && <span className="mt-0.5 block text-xs">{next.plan.name} is {money(Math.round(next.more))}/mo more, covers {next.plan.pc_limit} and adds {next.adds.map(featureLabel).join(", ").toLowerCase()}.</span>}
          </p>
          <Button size="sm" variant="secondary" disabled={busy || pickAction.disabled} onClick={() => onChoose(pick.plan, pick.extra)}>Pick {pick.plan.name}</Button>
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {plans.map((plan, index) => {
          const look = LOOKS[Math.min(index, LOOKS.length - 1)];
          const qty = extra[plan.code] || 0;
          const price = planPrice(plan, cycle, qty);
          const sharedPlan = isShared(plan);
          const included = plan.pc_limit + qty;
          const extraPrice = Number(plan.features.extra_pc_monthly || 0);
          const action = actionFor(plan, qty);
          const bullets = plan.features.plan_features || [];
          const tree = sharedPlan
            ? [{icon: Monitor, text: "Gaming PCs", sub: "with kiosk lock"}, {icon: Tv, text: "PlayStation and other consoles", sub: "with TV lock"}]
            : [{icon: Monitor, text: "Gaming PCs", sub: "with kiosk lock"}];
          return (
            <article key={plan.code} aria-label={plan.name} className="flex min-w-0 flex-col">
              <div className={`plan-hero rounded-2xl p-4 text-white ${look.card}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="!text-2xl font-semibold">{plan.name}</h3>
                  {plan.code === currentCode ? <span className="rounded-full bg-black/30 px-2.5 py-1 text-xs font-medium">Your plan</span>
                    : plan.features.popular ? <span className="inline-flex items-center gap-1 rounded-full bg-black/25 px-2.5 py-1 text-xs font-medium"><Sparkles className="h-3 w-3" />Most popular</span> : null}
                </div>
                <p className="mt-1 min-h-5 text-white/80">{plan.features.tagline}</p>
                <p className="mt-5 flex flex-wrap items-baseline gap-x-2">
                  {price.saved > 0 && <s className="text-2xl font-medium text-white/60" aria-label={`Monthly billing price ${money(price.listPerMonth)}`}>{money(Math.round(price.listPerMonth))}</s>}
                  <span className="text-3xl font-bold tracking-tight">{price.total ? money(Math.round(price.perMonth)) : "Free"}</span>
                  {price.total ? <span className="text-white/80">/mo, {CYCLES[cycle].billed}</span> : null}
                </p>
                <Button size="lg" className="mt-4 h-11 w-full bg-white font-semibold text-zinc-900 hover:bg-zinc-100" disabled={busy || action.disabled} onClick={() => onChoose(plan, qty)}>
                  {action.label}
                  {price.saved > 0 && !action.disabled && <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-semibold text-white">−{price.savedPercent}% | Save {money(price.saved)}</span>}
                </Button>
                <p className="mt-2 min-h-4 text-center text-xs text-white/75">{action.note || (price.total && cycle !== "monthly" ? `${money(price.total)} every ${CYCLES[cycle].per}` : price.total ? "Cancel any time" : "")}</p>
              </div>

              <div className="flex flex-1 flex-col px-2 pt-5">
                <p className="flex items-center gap-2.5"><span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full ${look.dot}`}><Plus className="h-3 w-3" /></span><span><strong className={look.number}>{included} {unitWord(sharedPlan, included)}</strong><span className="text-muted-foreground">{sharedPlan ? " in any mix" : " included"}</span></span></p>
                <ul className="ml-2.5">
                  {tree.map((row) => (
                    <li key={row.text} className="relative flex items-center gap-2 pl-6 pt-2.5">
                      <span aria-hidden="true" className={`absolute left-0 top-0 h-5 w-3.5 rounded-bl-md border-b border-l ${look.line}`} />
                      <row.icon className="h-4 w-4 shrink-0 text-muted-foreground" /><span>{row.text} <span className="text-muted-foreground">{row.sub}</span></span>
                    </li>
                  ))}
                </ul>
                {extraPrice > 0 && (
                  <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-border bg-card/50 px-3 py-2">
                    <span className="text-xs text-muted-foreground"><span className="block text-sm text-foreground">Extra {unitWord(sharedPlan)}</span>{money(extraPrice)}/mo each</span>
                    <Stepper value={qty} min={0} onChange={(value) => onExtra(plan.code, value)} label={`extra ${unitWord(sharedPlan)} on ${plan.name}`} />
                  </div>
                )}
                <ul className="mt-4 space-y-2.5 border-t border-border pt-4">
                  {bullets.map((text, i) => (
                    <li key={i} className={`flex items-start gap-2 ${/^everything in/i.test(text) ? "font-medium" : ""}`}><Check className={`mt-0.5 h-4 w-4 shrink-0 ${look.tick}`} />{text}</li>
                  ))}
                </ul>
              </div>
            </article>
          );
        })}
      </div>

      {plans.length > 1 && (
        <details className="rounded-xl border border-border bg-card/40">
          <summary className="cursor-pointer px-4 py-3 font-medium">Compare every feature</summary>
          <div className="overflow-x-auto border-t border-border">
            <table className="w-full min-w-[520px] text-left">
              <thead className="text-xs text-muted-foreground"><tr><th scope="col" className="px-4 py-2.5 font-medium">Feature</th>{plans.map((plan) => <th scope="col" key={plan.code} className="w-24 px-3 py-2.5 text-center font-medium">{plan.name}</th>)}</tr></thead>
              <tbody className="divide-y divide-border">
                <tr><th scope="row" className="px-4 py-2.5 font-normal">{shared ? "PCs and consoles included" : "PCs included"}</th>{plans.map((plan) => <td key={plan.code} className="px-3 py-2.5 text-center font-medium tabular-nums">{plan.pc_limit}</td>)}</tr>
                {PLAN_FEATURES.map((row) => (
                  <tr key={row.label}>
                    <th scope="row" className="px-4 py-2.5 font-normal">{row.label}<span className="block text-xs text-muted-foreground">{row.hint}</span></th>
                    {plans.map((plan) => {
                      const has = !row.key || (plan.features.entitlements || []).includes(row.key);
                      return <td key={plan.code} className="px-3 py-2.5 text-center">{has ? <Check aria-label="Included" className="mx-auto h-4 w-4 text-emerald-400" /> : <Minus aria-label="Not included" className="mx-auto h-4 w-4 text-zinc-600" />}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
}
