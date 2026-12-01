"use client";
// Date-wise settlement, shared by Settings › Settlement Report and the
// Transactions page so both always show the same numbers.
import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DASHBOARD_URL } from "@/src/config/env";
import { useApiClient } from "@/app/hooks/useApiClient";
import type { SettlementSummary } from "@/lib/settlement-rules";

const inr = (n: unknown) => `₹${Number(n || 0).toFixed(2)}`;

export async function fetchSettlementSummary(
  api: ReturnType<typeof useApiClient>,
  vendorId: number,
  from: string,
  to: string,
): Promise<SettlementSummary | null> {
  const res = await api.get<any>(
    `${DASHBOARD_URL}/api/vendor/${vendorId}/settlements/summary?from=${from}&to=${to}`,
    { timeoutMs: 12_000, retries: 1 },
  );
  if (!res?.success) return null;
  return { from: res.from, to: res.to, totals: res.totals, rows: Array.isArray(res.rows) ? res.rows : [], payouts: res.payouts || [] };
}

interface Props {
  vendorId: number | null;
  /** When given, the panel follows these dates and hides its own date pickers. */
  from?: string;
  to?: string;
}

const monthStart = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
};
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function SettlementSummaryPanel({ vendorId, from, to }: Props) {
  const api = useApiClient();
  const controlled = Boolean(from && to);
  const [ownFrom, setOwnFrom] = useState(monthStart);
  const [ownTo, setOwnTo] = useState(today);
  const [applied, setApplied] = useState({ from: monthStart(), to: today() });
  const [summary, setSummary] = useState<SettlementSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const range = controlled ? { from: from as string, to: to as string } : applied;

  const load = useCallback(async () => {
    if (!vendorId) return;
    setLoading(true);
    setFailed(false);
    try {
      const next = await fetchSettlementSummary(api, vendorId, range.from, range.to);
      setSummary(next);
      setFailed(!next);
    } catch (error) {
      console.error("Error fetching settlement summary:", error);
      setSummary(null);
      setFailed(true);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendorId, range.from, range.to]);

  useEffect(() => { void load(); }, [load]);

  const t = summary?.totals;
  const pending = Number(t?.pending_amount || 0);

  return (
    <div className="space-y-4">
      {!controlled && (
        <div className="dashboard-toolbar">
          <Input type="date" value={ownFrom} onChange={(e) => setOwnFrom(e.target.value)} className="dashboard-module-input h-10 w-[160px]" />
          <Input type="date" value={ownTo} onChange={(e) => setOwnTo(e.target.value)} className="dashboard-module-input h-10 w-[160px]" />
          <Button type="button" onClick={() => ownFrom && ownTo && ownFrom <= ownTo && setApplied({ from: ownFrom, to: ownTo })}>Apply</Button>
        </div>
      )}
      {t && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-border p-3 text-sm">
            <p className="text-xs text-muted-foreground">Collected by you at the cafe</p>
            <p className="text-base font-semibold">{inr(t.collected_by_cafe_amount)}</p>
            <p className="text-xs text-muted-foreground">Cash, UPI, card, pay at cafe, credit, cafe wallet</p>
          </div>
          <div className="rounded-lg border border-border p-3 text-sm">
            <p className="text-xs text-muted-foreground">Hash owes you for these days</p>
            <p className="text-base font-semibold">{inr(t.hash_payable_amount)}</p>
            <p className="text-xs text-muted-foreground">
              Collected by Hash {inr(t.collected_by_hash_amount)} − app fee {inr(t.app_fee_amount)}
            </p>
          </div>
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">
            <p className="text-xs opacity-80">Paid by Hash</p>
            <p className="text-base font-semibold">{inr(t.paid_by_hash_amount)}</p>
            <p className="text-xs opacity-80">Payouts sent in these days</p>
          </div>
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-300">
            <p className="text-xs opacity-80">{pending < 0 ? "You owe Hash" : "Pending from Hash"}</p>
            <p className="text-base font-semibold">{inr(Math.abs(pending))}</p>
            <p className="text-xs opacity-80">Includes {inr(t.opening_balance)} owed before {summary?.from}</p>
          </div>
        </div>
      )}
      {loading ? (
        <div className="flex items-center gap-2 text-sm text-zinc-300">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading settlement report...
        </div>
      ) : (
        <div className="dashboard-table-shell">
          <div className="dashboard-table-wrap">
            <table className="dashboard-table min-w-[1100px] max-md:min-w-[900px]">
              <thead>
                <tr className="table-header">
                  {["Date", "Bookings", "Gross", "App Fee", "Net", "Collected by cafe", "Collected by Hash", "Hash owes (day)", "Paid By Hash", "Pending"].map((h) => (
                    <th key={h} className="table-cell table-header-text text-left">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {summary?.rows?.length ? (
                  summary.rows.map((row) => (
                    <tr key={row.date} className="table-row">
                      <td className="table-cell table-cell-text">{new Date(`${row.date}T00:00:00`).toLocaleDateString("en-IN")}</td>
                      <td className="table-cell table-cell-text">{row.bookings_count}</td>
                      <td className="table-cell table-cell-text">{inr(row.gross_amount)}</td>
                      <td className="table-cell table-cell-text">{inr(row.app_fee_amount)}</td>
                      <td className="table-cell table-cell-text">{inr(row.net_amount)}</td>
                      <td className="table-cell table-cell-text">{inr(row.collected_by_cafe_amount)}</td>
                      <td className="table-cell table-cell-text">{inr(row.collected_by_hash_amount)}</td>
                      <td className="table-cell table-cell-text">{inr(row.hash_payable_amount)}</td>
                      <td className="table-cell table-cell-text text-emerald-300">{inr(row.paid_by_hash_amount)}</td>
                      <td className="table-cell table-cell-text text-amber-300">{inr(row.pending_amount)}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td className="table-cell table-cell-text text-center" colSpan={10}>
                      {failed ? "Could not load the settlement report. Try again in a moment." : "No settlements found for selected date range."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Paid by Hash counts only payouts Hash has sent you. Cash, UPI and card you take at the desk are already yours and are never shown as paid by Hash.
        Pending is what Hash still owes you at the end of each day.
      </p>
    </div>
  );
}

export default SettlementSummaryPanel;
