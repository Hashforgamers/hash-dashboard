import { List, MessageCircle } from "lucide-react";
import { inr, OwnerAnalytics } from "@/lib/analytics-api";
import { messages } from "@/lib/analytics-messages";
import { whatsappLink } from "@/lib/find-booking";
import { GamerName } from "@/app/components/gamer-profile-host";
import { useDetails } from "@/app/components/analytics/details-sheet";
import { isItem } from "@/lib/analytics-details";
import { MeterList } from "@/app/components/analytics/analytics-charts";
import { Change, MoreDetails, Panel, Stat } from "@/app/components/analytics/panel";

export function MessageLink({ href }: { href: string | null }) {
  if (!href) return <span className="shrink-0 text-[11px] text-muted-foreground">No number</span>;
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-500/40 px-2 py-1 text-xs text-emerald-300 hover:bg-emerald-500/10">
      <MessageCircle className="h-3.5 w-3.5" /> Message
    </a>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function MoneyTab({ data }: { data: OwnerAnalytics }) {
  const { money, kpis: k } = data;
  const owed = money?.to_collect;
  const open = useDetails();
  const dates = { from: data.period.from, to: data.period.to };
  return (
    <>
      <div className={`grid gap-3 ${owed ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
        <Stat label="Gaming" value={inr(k.gaming_revenue)} onClick={() => open({ ...dates, kind: "sales", title: "Gaming sales", value: "gaming" })} />
        <Stat label="Food & drinks" value={inr(k.fnb_revenue)} change={<Change value={k.fnb_change} versus={`vs ${data.period.days} days before`} />} onClick={() => open({ ...dates, kind: "items", title: "Food & extras sold", hint: "At menu price, before discounts" })} />
        {owed && <Stat label="Still to collect" value={inr(owed.total)} sub={owed.total ? `From ${plural(owed.gamers, "gamer")}` : "Everyone has paid"} />}
      </div>
      <button type="button" onClick={() => open({ ...dates, kind: "sales", title: "Every sale" })} className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground hover:border-primary/60">
        <List className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> See every sale
      </button>
      <div className="grid gap-4 lg:grid-cols-2">
        {owed && (
          <Panel title="Who owes you" hint="Send a WhatsApp reminder with the text ready">
            {owed.list.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Nothing is pending. Every bill is paid.</p>
            ) : (
              <ul className="max-h-80 divide-y divide-border overflow-y-auto">
                {owed.list.map((o, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <GamerName userId={o.user_id} name={o.name} className="block max-w-full truncate text-sm font-medium text-foreground" />
                      <p className="text-[11px] text-muted-foreground">
                        {o.kind === "credit" ? "Gamer credit" : `Unpaid for ${plural(o.days || 0, "day")}`}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="text-sm font-medium tabular-nums text-foreground">{inr(o.amount)}</span>
                      <MessageLink href={whatsappLink(o.phone, messages.owed(o.name, o.amount))} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
        <Panel title="What earns the most" hint="Click any row to see the sales behind it">
          <MeterList
            rows={[
              ...data.console_types.map((t) => ({ key: `t-${t.name}`, label: t.label || t.name, value: t.revenue, display: inr(t.revenue), onClick: () => open({ ...dates, kind: "sales", title: `${t.label || t.name} sales`, value: "gaming", pick: (s) => s.type === t.name }) })),
              { key: "fnb", label: "Food & drinks", value: k.fnb_revenue, display: inr(k.fnb_revenue), onClick: () => open({ ...dates, kind: "sales", title: "Food & drinks sales", value: "food" }) },
            ].filter((row) => row.value !== 0).sort((a, b) => b.value - a.value)}
            empty="No sales in this period."
          />
        </Panel>
      </div>
      <MoreDetails>
        {money && (
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Discounts given" value={inr(money.discounts.total)} sub={`${money.discounts.share}% of the full price`} onClick={() => open({ ...dates, kind: "sales", title: "Discounts given", value: "discount" })} />
            <Stat label="Lost to no-shows" value={inr(money.lost.no_show.value)} sub={plural(money.lost.no_show.bookings, "booking")} onClick={() => open({ ...dates, kind: "sales", title: "Lost to no-shows", value: "lost_value", pick: (s) => s.lost === "no_show" })} />
            <Stat label="Lost to cancellations" value={inr(money.lost.cancelled.value)} sub={plural(money.lost.cancelled.bookings, "booking")} onClick={() => open({ ...dates, kind: "sales", title: "Lost to cancellations", value: "lost_value", pick: (s) => s.lost === "cancelled" })} />
          </div>
        )}
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Best-selling food & drinks">
            <MeterList empty="No food orders recorded in this period." rows={data.fnb.top_items.map((i) => ({ key: i.name, label: i.name, sub: `${i.qty} sold`, value: i.revenue, display: inr(i.revenue), onClick: () => open({ ...dates, kind: "items", title: i.name, pick: isItem(i.name) }) }))} />
          </Panel>
          <Panel title="How gamers pay">
            <MeterList rows={data.payment_mix.map((p) => ({ key: p.method, label: payName(p.method), value: p.amount, display: inr(p.amount), onClick: () => open({ ...dates, kind: "sales", title: p.method === "unpaid" ? "Not paid yet" : `Paid with ${payName(p.method)}`, pick: (s) => s.method === p.method }) }))} />
          </Panel>
          {money && money.channels.length > 1 && (
            <Panel title="Where bookings come from" hint="Hash app, front desk, booking link and more">
              <MeterList rows={money.channels.map((c) => ({ key: c.channel, label: c.channel, sub: plural(c.visits, "visit"), value: c.revenue, display: inr(c.revenue), onClick: () => open({ ...dates, kind: "sales", title: `Sales from ${c.channel}`, pick: (s) => s.channel === c.channel }) }))} />
            </Panel>
          )}
        </div>
        {money && money.staff.length > 0 && (
          <Panel title="Sales by staff" hint="Bills entered at the desk. Click a name to see them. Bookings gamers make themselves are not here.">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  {["Name", "Sales", "Bills", "Average bill", "Food & drinks", "Discounts given"].map((h, i) => (
                    <th key={h} className={`py-2 font-normal ${i ? "text-right" : "text-left"}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {money.staff.map((s) => (
                  <tr key={s.name} className="tabular-nums text-foreground">
                    <td className="max-w-[12rem] truncate py-2 font-medium">
                      <button type="button" className="hover:text-primary hover:underline" onClick={() => open({ ...dates, kind: "sales", title: `Sales by ${s.name}`, pick: (x) => x.staff === s.name })}>{s.name}</button>
                    </td>
                    <td className="py-2 text-right">{inr(s.sales)}</td>
                    <td className="py-2 text-right">{s.bills}</td>
                    <td className="py-2 text-right">{inr(s.avg_bill)}</td>
                    <td className="py-2 text-right">{inr(s.food)}</td>
                    <td className="py-2 text-right">{inr(s.discount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </Panel>
        )}
      </MoreDetails>
    </>
  );
}

export function payName(method: string) {
  const known: Record<string, string> = { unpaid: "Not paid yet", other: "Not recorded", cafe_upi: "UPI", upi: "UPI", upi_qr: "UPI QR", cash: "Cash", card: "Card", online: "Online (Hash app)", payment_gateway: "Online (Hash app)", pay_at_cafe: "Pay at cafe", monthly_credit: "Gamer credit", hash_wallet: "Hash wallet", cafe_wallet: "Cafe wallet" };
  const text = method.replace(/_/g, " ");
  return known[method] || text.charAt(0).toUpperCase() + text.slice(1);
}
