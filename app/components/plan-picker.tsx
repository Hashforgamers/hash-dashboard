"use client";
import {Check, ChevronDown, Minus, Plus, Sparkles, TriangleAlert} from "lucide-react";
import {Button} from "@/components/ui/button";
import {CYCLES, Cycle, PLAN_FEATURES, Plan, bestSaving, includedMessages, isShared, money, planPrice, recommendPlan, unitWord} from "@/lib/plans";

/** `loses`: features the cafe has now that this plan does not include. */
export type PlanAction = {label: string; disabled?: boolean; note?: string; loses?: string[]};

const LOOKS = ["plan-hero-0", "plan-hero-1", "plan-hero-2"];

const wholeCount = (value: number) => Math.min(10000, Math.max(1, Math.floor(value) || 1));

/** One count prices every card. All state lives in the parent. */
export function PlanPicker({plans, cycle, onCycle, stations, onStations, currentCode, busy, actionFor, onChoose}: {
  plans: Plan[]; cycle: Cycle; onCycle: (cycle: Cycle) => void;
  stations: number; onStations: (value: number) => void;
  currentCode?: string; busy: boolean;
  actionFor: (plan: Plan, extra: number) => PlanAction;
  onChoose: (plan: Plan, extra: number) => void;
}) {
  const pick = recommendPlan(plans, stations, cycle);
  const shared = plans.some(isShared);
  return (
    <section aria-label="Plans" className="space-y-5">
      <div>
        <h2 className="!text-lg font-semibold">{currentCode ? "Choose a new plan" : "Choose a plan"}</h2>
        <p className="mt-1 text-muted-foreground">Set your {shared ? "PC and console" : "PC"} count, then pick a plan. You see the exact amount before you pay.</p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <label htmlFor="plan-stations" className="font-medium">{shared ? "How many PCs and consoles do you have?" : "How many PCs do you have?"}</label>
          <div className="flex items-center gap-1.5">
            <Button size="icon" variant="outline" aria-label="Fewer" disabled={stations <= 1} onClick={() => onStations(wholeCount(stations - 1))}><Minus className="h-4 w-4" /></Button>
            <input id="plan-stations" type="number" inputMode="numeric" min={1} max={10000} step={1} value={stations}
              onFocus={(e) => e.target.select()} onChange={(e) => onStations(wholeCount(Number(e.target.value)))}
              className="h-9 w-20 rounded-md border border-border bg-background px-2 text-center text-base font-semibold tabular-nums text-foreground" />
            <Button size="icon" variant="outline" aria-label="More" disabled={stations >= 10000} onClick={() => onStations(wholeCount(stations + 1))}><Plus className="h-4 w-4" /></Button>
          </div>
        </div>
        <div role="radiogroup" aria-label="Billing period" className="inline-flex max-w-full rounded-full border border-border bg-card/60 p-1">
          {(Object.keys(CYCLES) as Cycle[]).map((value) => {
            const saving = bestSaving(plans, value);
            return (
              <button key={value} type="button" role="radio" aria-checked={cycle === value} disabled={busy} onClick={() => onCycle(value)}
                className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${cycle === value ? "bg-white text-zinc-900" : "text-muted-foreground hover:text-foreground"}`}>
                {CYCLES[value].label}{value === "yearly" && saving > 0 ? <span className={`ml-1.5 text-xs ${cycle === value ? "text-emerald-700" : "text-emerald-400"}`}>Save up to {saving}%</span> : null}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {plans.map((plan, index) => {
          const look = LOOKS[Math.min(index, LOOKS.length - 1)];
          const extraPrice = Number(plan.features.extra_pc_monthly || 0);
          const short = Math.max(0, stations - plan.pc_limit);
          const qty = extraPrice > 0 ? short : 0;
          const price = planPrice(plan, cycle, qty);
          const sharedPlan = isShared(plan);
          const included = plan.pc_limit + qty;
          const action: PlanAction = short > qty
            ? {...actionFor(plan, qty), disabled: true, note: `Covers up to ${plan.pc_limit} ${unitWord(sharedPlan, plan.pc_limit)}`}
            : actionFor(plan, qty);
          const bullets = plan.features.plan_features || [];
          return (
            <article key={plan.code} aria-label={plan.name} className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card/60">
              <div className={`plan-hero p-5 text-white ${look}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="!text-2xl font-semibold">{plan.name}</h3>
                  {plan.code === currentCode ? <span className="rounded-full bg-black/30 px-2.5 py-1 text-xs font-medium">Your plan</span>
                    : plans.length > 1 && plan.code === pick?.plan.code ? <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-zinc-900">Best price for {stations}</span>
                    : plan.features.popular ? <span className="inline-flex items-center gap-1 rounded-full bg-black/25 px-2.5 py-1 text-xs font-medium"><Sparkles className="h-3 w-3" />Most popular</span> : null}
                </div>
                <p className="mt-1 min-h-5 text-white/80">{plan.features.tagline}</p>
                <p className="mt-5 flex flex-wrap items-baseline gap-x-2">
                  {price.saved > 0 && <s className="text-2xl font-medium text-white/60" aria-label={`Monthly billing price ${money(price.listPerMonth)}`}>{money(Math.round(price.listPerMonth))}</s>}
                  <span className="text-3xl font-bold tracking-tight">{price.total ? money(Math.round(price.perMonth)) : "Free"}</span>
                  {price.total ? <span className="basis-full text-white/80">per month, {CYCLES[cycle].billed}</span> : null}
                </p>
                {/* No bg-zinc-* or bg-blue-* here, not even on hover: premium.css repaints those inside Settings. */}
                <Button size="lg" className="mt-4 h-11 w-full bg-white font-semibold text-zinc-900 shadow-sm hover:bg-white/90 focus-visible:ring-white disabled:bg-black/25 disabled:text-white/80 disabled:opacity-100 disabled:shadow-none" disabled={busy || action.disabled} onClick={() => onChoose(plan, qty)}>
                  {action.label}
                  {price.saved > 0 && !action.disabled && <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-semibold text-white">−{price.savedPercent}% | Save {money(price.saved)}</span>}
                </Button>
                <p className="mt-2.5 min-h-[36px] text-center text-xs text-white/85">{action.note || (price.total && cycle !== "monthly" ? `${money(price.total)} every ${CYCLES[cycle].per}` : price.total ? "Cancel any time" : "")}</p>
              </div>

              <div className="flex flex-1 flex-col p-5">
                <p className="text-base font-bold">{included} {unitWord(sharedPlan, included)}</p>
                <p className="mt-0.5 text-muted-foreground">{qty > 0 ? `${plan.pc_limit} included + ${qty} extra at ${money(extraPrice)}/mo each` : sharedPlan ? "Any mix, with PC kiosk and TV lock" : "With PC kiosk lock"}</p>
                <ul className="mt-4 space-y-2.5 border-t border-border pt-4">
                  {includedMessages(plan) > 0 && <li className="flex items-start gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />{includedMessages(plan).toLocaleString("en-IN")} WhatsApp messages every month</li>}
                  {bullets.map((text, i) => (
                    <li key={i} className={`flex items-start gap-2 ${/^everything in/i.test(text) ? "font-medium" : ""}`}><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />{text}</li>
                  ))}
                </ul>
                {Boolean(action.loses?.length) && !action.disabled && (
                  <div role="note" className="mt-4 flex gap-2 rounded-lg border border-amber-400/40 bg-amber-500/10 p-3 text-amber-100">
                    <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    <p><span className="font-medium">You would lose: </span>{action.loses!.join(", ")}</p>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {plans.length > 1 && (
        <details className="group rounded-xl border border-border bg-card/40">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-medium [&::-webkit-details-marker]:hidden">Compare all features side by side<ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" /></summary>
          <div className="overflow-x-auto border-t border-border">
            <table className="w-full min-w-[520px] text-left">
              <thead className="text-xs text-muted-foreground"><tr><th scope="col" className="px-4 py-2.5 font-medium">Feature</th>{plans.map((plan) => <th scope="col" key={plan.code} className="w-24 px-3 py-2.5 text-center font-medium">{plan.name}</th>)}</tr></thead>
              <tbody className="divide-y divide-border">
                <tr><th scope="row" className="px-4 py-2.5 font-normal">{shared ? "PCs and consoles included" : "PCs included"}</th>{plans.map((plan) => <td key={plan.code} className="px-3 py-2.5 text-center font-medium tabular-nums">{plan.pc_limit}</td>)}</tr>
                {plans.some((plan) => includedMessages(plan) > 0) && <tr><th scope="row" className="px-4 py-2.5 font-normal">WhatsApp messages every month<span className="block text-xs text-muted-foreground">Unused messages stay in your balance</span></th>{plans.map((plan) => <td key={plan.code} className="px-3 py-2.5 text-center font-medium tabular-nums">{includedMessages(plan) > 0 ? includedMessages(plan).toLocaleString("en-IN") : <Minus aria-label="Not included" className="mx-auto h-4 w-4 text-zinc-600" />}</td>)}</tr>}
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
