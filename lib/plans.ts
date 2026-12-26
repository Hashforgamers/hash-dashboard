/** Plan prices, savings and the "which plan fits" maths. Prices come from the server; nothing is hardcoded here. */
export type Cycle = "monthly" | "quarterly" | "yearly";
export type Plan = {
  code: string; name: string; pc_limit: number; price: number; legacy?: boolean;
  cyclePrices?: Record<string, number>;
  features: {
    plan_features?: string[]; entitlements?: string[]; extra_pc_monthly?: number;
    quarterly_price_inr?: number; yearly_price_inr?: number;
    tagline?: string; popular?: boolean; shared_stations?: boolean; legacy?: boolean;
    whatsapp_messages?: number;
  };
};

export const CYCLES: Record<Cycle, {label: string; months: number; per: string; billed: string}> = {
  monthly: {label: "Monthly", months: 1, per: "month", billed: "billed monthly"},
  quarterly: {label: "3 months", months: 3, per: "3 months", billed: "billed every 3 months"},
  yearly: {label: "Yearly", months: 12, per: "year", billed: "billed yearly"},
};

export const money = (rupees: number) => new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", maximumFractionDigits: Number.isInteger(Math.round(rupees * 100) / 100) ? 0 : 2,
}).format(rupees);

/** Rows of the comparison table. `key: null` is in every plan. */
export const PLAN_FEATURES: {key: string | null; label: string; hint: string}[] = [
  {key: null, label: "Bookings, walk-ins and station map", hint: "Run every PC and console from one screen"},
  {key: "kiosk", label: "PC kiosk lock and PS TV lock", hint: "Screens lock themselves when paid time ends"},
  {key: "pricing", label: "Rates, offers and rate cards", hint: "Your prices for each console and hour"},
  {key: "food", label: "Food and drinks billing", hint: "Sell snacks with a session or on their own"},
  {key: "analytics", label: "Transaction reports", hint: "Sales, payment modes and gamer list"},
  {key: "passes", label: "Passes and memberships", hint: "Prepaid hours that bring gamers back"},
  {key: "cafe_wallet", label: "Cafe wallet", hint: "Top-ups gamers spend at your cafe"},
  {key: "staff", label: "Staff logins, roles and shifts", hint: "Each person sees only what you allow"},
  {key: "tournaments", label: "Tournaments", hint: "Create, fill and run events"},
  {key: "insights", label: "Owner analytics and growth coach", hint: "Busy hours, regulars and what to do next"},
  {key: "marketing", label: "Instagram and Meta ads", hint: "Post, reply and boost from the dashboard"},
];
export const featureLabel = (key: string) => PLAN_FEATURES.find((row) => row.key === key)?.label || key;

/** Messages added to the cafe's WhatsApp balance every paid month. */
export const includedMessages = (plan: Plan) => Number(plan.features.whatsapp_messages || 0);

export const isLegacy = (plan: Plan) => Boolean(plan.legacy ?? plan.features.legacy);
export const isShared = (plan?: Plan | null) => Boolean(plan?.features.shared_stations);
/** New plans count PCs and console TVs together; older ones only count PCs. */
export const unitWord = (shared: boolean, count = 2) => (shared ? (count === 1 ? "PC or console" : "PCs or consoles") : count === 1 ? "PC" : "PCs");

export function planPrice(plan: Plan, cycle: Cycle, extra = 0) {
  const {months} = CYCLES[cycle];
  const base = Number(plan.cyclePrices?.[cycle] ?? plan.price * months);
  const add = Number(plan.features.extra_pc_monthly || 0) * extra * months;
  const total = base + add;
  const atMonthly = plan.price * months + add;
  const saved = Math.max(0, atMonthly - total);
  return {
    total, perMonth: total / months, listPerMonth: atMonthly / months, saved,
    savedPercent: atMonthly > 0 ? Math.round((saved / atMonthly) * 100) : 0,
  };
}

/** Biggest saving on sale for a billing period, for the "Save up to" label. */
export const bestSaving = (plans: Plan[], cycle: Cycle) => Math.max(0, ...plans.filter((p) => !isLegacy(p)).map((p) => planPrice(p, cycle).savedPercent));

/** Cheapest plan that covers this many stations, adding extra stations where the plan sells them. */
export function recommendPlan(plans: Plan[], stations: number, cycle: Cycle) {
  let best: {plan: Plan; extra: number; total: number; perMonth: number} | null = null;
  for (const plan of plans) {
    if (isLegacy(plan)) continue;
    const extra = Math.max(0, stations - plan.pc_limit);
    if (extra && !Number(plan.features.extra_pc_monthly || 0)) continue;
    const {total, perMonth} = planPrice(plan, cycle, extra);
    // On a tie the bigger plan wins: same money, more included.
    if (!best || total < best.total || (total === best.total && plan.pc_limit > best.plan.pc_limit)) best = {plan, extra, total, perMonth};
  }
  return best;
}
