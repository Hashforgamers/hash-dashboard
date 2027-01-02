"use client"
import { Badge } from "@/components/ui/badge"
import { chargeState, familyTotals, type ChargeState, type StaffFamilyCharge } from "@/lib/staff-family"

type Row = {
  id: number | string; bookingId?: number | null; userName: string; amount: number; slotDate: string; slotTime: string
  bookingType: string; label?: string; modeOfPayment: string; paymentMethodLabel?: string; paymentUseCase?: string
  settlementStatus: string; staffName?: string; staffFamily?: StaffFamilyCharge | null
}

const STATE: Record<ChargeState, { label: string; tone: string }> = {
  paid: { label: "Paid", tone: "border-emerald-500/30 bg-emerald-500/20 text-emerald-400" },
  credit: { label: "On staff credit", tone: "border-blue-500/30 bg-blue-500/15 text-blue-400" },
  due: { label: "Not collected yet", tone: "border-amber-500/30 bg-amber-500/20 text-amber-400" },
  refunded: { label: "Refunded", tone: "border-border text-muted-foreground" },
}
const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`

/** Every charge for family of the owner and staff in the date range, under the employee who pays. */
export default function StaffFamilyReport({ rows }: { rows: Row[] }) {
  const groups = familyTotals(rows)
  if (!groups.length) return <p className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">
    No family sessions in these dates. In New session, choose &quot;Staff family&quot; to bill one to the owner or a staff member.
  </p>
  return (
    <div className="space-y-3">
      {groups.map(group => (
        <section key={group.staffId} aria-label={`Family of ${group.staffName}`} className="overflow-hidden rounded-lg border border-border bg-card">
          <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border px-4 py-3">
            <h3 className="text-sm font-semibold text-foreground">{group.staffName} <span className="font-normal text-muted-foreground">({group.staffRole || "staff"})</span></h3>
            <p className="text-xs tabular-nums text-muted-foreground">
              <b className="text-sm text-foreground">{rupees(group.total)}</b>
              {group.paid !== 0 && ` · ${rupees(group.paid)} paid`}
              {group.credit !== 0 && ` · ${rupees(group.credit)} on staff credit`}
              {group.due !== 0 && ` · ${rupees(group.due)} not collected yet`}
              {group.refunded !== 0 && ` · ${rupees(group.refunded)} refunded`}
            </p>
          </header>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-xs text-muted-foreground"><tr>
                {["Date", "Who played", "For", "Booking", "Billed by", "Payment", "Status"].map(h => <th key={h} className="px-4 py-2 font-medium">{h}</th>)}
                <th className="px-4 py-2 text-right font-medium">Amount</th>
              </tr></thead>
              <tbody>
                {group.rows.map(row => {
                  const state = STATE[chargeState(row)]
                  return <tr key={row.id} className="border-t border-border">
                    <td className="whitespace-nowrap px-4 py-2 tabular-nums text-muted-foreground">{row.slotDate} {row.slotTime}</td>
                    <td className="px-4 py-2 text-foreground">{row.staffFamily!.memberName} <span className="text-muted-foreground">· {row.staffFamily!.relation}</span></td>
                    <td className="px-4 py-2 text-muted-foreground">{row.label || row.bookingType}</td>
                    <td className="px-4 py-2 tabular-nums text-muted-foreground">{row.bookingId ? `#${row.bookingId}` : "-"}</td>
                    <td className="px-4 py-2 text-muted-foreground">{row.staffName || "-"}</td>
                    <td className="px-4 py-2 text-muted-foreground">{row.paymentMethodLabel || row.modeOfPayment || "-"}</td>
                    <td className="px-4 py-2"><Badge variant="outline" className={state.tone}>{state.label}</Badge></td>
                    <td className="whitespace-nowrap px-4 py-2 text-right font-medium tabular-nums text-foreground">{rupees(Number(row.amount || 0))}</td>
                  </tr>
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      <p className="text-xs text-muted-foreground">&quot;On staff credit&quot; shows what was put on their account in these dates. What they still owe is in Gamers, under Credit &amp; dues.</p>
    </div>
  )
}
