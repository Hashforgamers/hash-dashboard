import { MessageCircle } from "lucide-react";
import { inr, OwnerAnalytics } from "@/lib/analytics-api";
import { messages } from "@/lib/analytics-messages";
import { whatsappLink } from "@/lib/find-booking";
import { MeterList } from "@/app/components/analytics/analytics-charts";
import { Panel, Stat } from "@/app/components/analytics/panel";

export function MessageLink({ href }: { href: string | null }) {
  if (!href) return <span className="shrink-0 text-[11px] text-muted-foreground">No number</span>;
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-500/40 px-2 py-1 text-xs text-emerald-300 hover:bg-emerald-500/10">
      <MessageCircle className="h-3.5 w-3.5" /> Message
    </a>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function MoneyTab({ data, periodLabel }: { data: OwnerAnalytics; periodLabel: string }) {
  const money = data.money!;
  const { to_collect: owed, lost, discounts } = money;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Still to collect" value={inr(owed.total)} sub={owed.total ? `Bills ${inr(owed.bills)} · gamer credit ${inr(owed.credit)}` : "Everyone has paid"} />
        <Stat label="Discounts given" value={inr(discounts.total)} sub={`${discounts.share}% of the full price`} />
        <Stat label="No-shows" value={String(lost.no_show.bookings)} sub={`${inr(lost.no_show.value)} of play that never happened`} />
        <Stat label="Cancelled" value={String(lost.cancelled.bookings)} sub={`${inr(lost.cancelled.value)} of bookings`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Who owes you" hint="Unpaid bills from the last 90 days, and gamer credit due now">
          {owed.list.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Nothing is pending. Every bill is paid.</p>
          ) : (
            <ul className="max-h-80 divide-y divide-border overflow-y-auto">
              {owed.list.map((o, i) => (
                <li key={i} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{o.name}</p>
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
        <Panel title="Where sales come from" hint={`How the booking was made, ${periodLabel}`}>
          <MeterList rows={money.channels.map((c) => ({ key: c.channel, label: c.channel, sub: plural(c.visits, "visit"), value: c.revenue, display: inr(c.revenue) }))} />
          <div className="mt-4 border-t border-border pt-3">
            <p className="mb-2 text-xs text-muted-foreground">How gamers pay</p>
            <MeterList rows={data.payment_mix.map((p) => ({ key: p.method, label: payName(p.method), value: p.amount, display: inr(p.amount) }))} />
          </div>
        </Panel>
      </div>
      <Panel title="Staff" hint={`Bills entered at the desk, ${periodLabel}. Bookings gamers make themselves are not here.`}>
        {money.staff.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No desk bills with a staff name in this period.</p>
        ) : (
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
                    <td className="max-w-[12rem] truncate py-2 font-medium">{s.name}</td>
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
        )}
      </Panel>
    </>
  );
}

export function payName(method: string) {
  const known: Record<string, string> = { upi: "UPI", upi_qr: "UPI QR", cash: "Cash", card: "Card", online: "Online (Hash app)", payment_gateway: "Online (Hash app)", pay_at_cafe: "Pay at cafe", monthly_credit: "Gamer credit", hash_wallet: "Hash wallet", cafe_wallet: "Cafe wallet" };
  const text = method.replace(/_/g, " ");
  return known[method] || text.charAt(0).toUpperCase() + text.slice(1);
}
