'use client';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {Download, RefreshCw} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {cafeCall, rupees, Shift} from '@/lib/cafe-api';
import {DifferenceBadge, duration, istDateTime, minutesSince} from './shift-ui';
import ShiftActivityDialog from './shift-activity-dialog';
import { SectionSkeleton } from "@/components/ui/section-skeleton"

const istDay = (offset = 0) => new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Kolkata'}).format(new Date(Date.now() + offset * 86400000));
const csvCell = (value: unknown) => {
  const text = String(value ?? '');
  const safe = /^-?\d+(\.\d+)?$/.test(text) ? text : text.replace(/^[=+@-]/, "'$&");
  return `"${safe.replaceAll('"', '""')}"`;
};
const inr = (paise?: number | null) => paise == null ? '' : (paise / 100).toFixed(2);

/** Every shift with its drawer count, who handed over to whom, and a CSV download. */
export default function ShiftReport({vendorId}: {vendorId: number}) {
  const [from, setFrom] = useState(istDay(-6));
  const [to, setTo] = useState(istDay());
  const [rows, setRows] = useState<Shift[] | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [activityOf, setActivityOf] = useState<Shift | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setRows(await cafeCall<Shift[]>(`/${vendorId}/shifts?from=${from}&to=${to}`)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load shifts'); }
    finally { setLoading(false); }
  }, [vendorId, from, to]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { const reload = () => void load(); window.addEventListener('cafe-desk-updated', reload); return () => window.removeEventListener('cafe-desk-updated', reload); }, [load]);

  const summary = useMemo(() => {
    const list = rows || [];
    const closed = list.filter(r => r.closed_at);
    return {
      shifts: list.length,
      cash: list.reduce((sum, r) => sum + (r.totals?.cash_collected || 0) - (r.totals?.cash_returned || 0), 0),
      upi: list.reduce((sum, r) => sum + (r.totals?.upi_collected || 0) - (r.totals?.upi_returned || 0), 0),
      difference: closed.reduce((sum, r) => sum + (r.difference || 0), 0),
      mismatched: closed.filter(r => r.difference).length,
    };
  }, [rows]);

  function download() {
    if (!rows?.length) return;
    const header = ['Staff', 'Started (IST)', 'Ended (IST)', 'Duration', 'Handed over by', 'Opening cash INR', 'Opening vs last count INR',
      'Cash from bookings INR', 'Cash from wallet & food INR', 'Cash returned INR', 'Expected cash INR', 'Counted cash INR', 'Difference INR',
      'Cash to owner INR', 'Left in drawer INR', 'UPI received INR', 'Payments', 'Sessions started', 'Handed over to', 'Closed by', 'Note'];
    const body = rows.map(r => [r.actor_name, istDateTime(r.opened_at), r.closed_at ? istDateTime(r.closed_at) : 'Open',
      duration(r.closed_at ? r.duration_minutes : minutesSince(r.opened_at)), r.handover_from_name || '', inr(r.opening_cash), inr(r.opening_difference),
      inr(r.totals?.booking_cash), inr(r.totals?.wallet_cash), inr(r.totals?.cash_returned), inr(r.totals?.expected_cash ?? r.expected_cash),
      r.closed_at ? inr(r.counted_cash) : '', r.closed_at ? inr(r.difference) : '',
      inr((r.totals?.cash_to_owner_during || 0) + (r.cash_to_owner || 0)), r.closed_at ? inr(r.left_in_drawer ?? r.counted_cash) : '', inr((r.totals?.upi_collected || 0) - (r.totals?.upi_returned || 0)),
      r.totals?.payments_count ?? '', r.totals?.sessions_started ?? '', r.handover_to_name || '', r.closed_by_name && r.closed_by_name !== r.actor_name ? r.closed_by_name : '',
      [r.opening_note, r.closing_note].filter(Boolean).join(' / ')]);
    const totals = ['', '', '', '', '', '', '', '', '', '', '', 'Total difference', inr(summary.difference), '', '', inr(summary.upi)];
    const csv = [[`Shift & cash drawer report ${from} to ${to}`], [], header, ...body, [], totals].map(line => line.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8'}));
    const a = document.createElement('a'); a.href = url; a.download = `shift_report_${from}_to_${to}.csv`; a.click(); URL.revokeObjectURL(url);
  }

  return <section className="space-y-4 rounded-xl border bg-card p-4">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-base font-semibold">Shifts & cash drawer</h2>
        <p className="mt-1 max-w-2xl text-xs text-muted-foreground">Each shift starts with a cash count and ends with one. Desk payments (bookings, wallet top-ups, food, extra time) are counted in the shift that was open when they were taken. Times are IST.</p>
      </div>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={loading} onClick={() => load()}><RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />Refresh</Button>
        <Button size="sm" disabled={!rows?.length} onClick={download}><Download className="mr-1.5 h-3.5 w-3.5" />Download CSV</Button>
      </div>
    </header>
    <div className="flex flex-wrap gap-3">
      <label className="text-xs text-muted-foreground">From<Input className="mt-1" type="date" value={from} max={to} onChange={e => setFrom(e.target.value)} /></label>
      <label className="text-xs text-muted-foreground">To<Input className="mt-1" type="date" value={to} min={from} onChange={e => setTo(e.target.value)} /></label>
    </div>
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {[['Shifts', String(summary.shifts)], ['Cash collected (net)', rupees(summary.cash)], ['UPI collected (net)', rupees(summary.upi)],
        ['Drawer difference', `${rupees(summary.difference)}${summary.mismatched ? ` · ${summary.mismatched} shift${summary.mismatched > 1 ? 's' : ''}` : ''}`]].map(([label, value]) =>
        <div key={label} className="rounded-lg border bg-muted/20 px-3 py-2"><p className="text-[11px] text-muted-foreground">{label}</p><p className="text-sm font-semibold tabular-nums">{value}</p></div>)}
    </div>
    {error && <p role="alert" className="rounded border border-amber-500/40 p-3 text-sm">{error}</p>}
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b text-xs text-muted-foreground"><tr>{['Staff', 'Time', 'Opening', 'Cash in / out', 'Expected', 'Counted', 'To owner', 'UPI', 'Handover'].map(h => <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>)}</tr></thead>
        <tbody>
          {rows?.map(r => <tr key={r.id} className="border-b align-top">
            <td className="px-3 py-3"><p className="font-medium">{r.actor_name}</p>{!r.closed_at && <span className="mt-1 inline-flex rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-300">On shift</span>}<Button type="button" variant="outline" size="sm" className="mt-2 block h-7 px-2 text-xs" aria-label={`Activity in ${r.actor_name}'s shift`} onClick={() => setActivityOf(r)}>Activity</Button></td>
            <td className="whitespace-nowrap px-3 py-3 text-xs"><p>{istDateTime(r.opened_at)}</p><p className="text-muted-foreground">{r.closed_at ? `→ ${istDateTime(r.closed_at)}` : 'Still open'} · {duration(r.closed_at ? r.duration_minutes : minutesSince(r.opened_at))}</p></td>
            <td className="px-3 py-3 tabular-nums">{rupees(r.opening_cash)}{!!r.opening_difference && <p className="text-[11px] text-amber-600 dark:text-amber-300">{r.opening_difference > 0 ? '+' : '−'}{rupees(Math.abs(r.opening_difference))} vs last count</p>}</td>
            <td className="whitespace-nowrap px-3 py-3 text-xs tabular-nums"><p>+ {rupees(r.totals?.cash_collected || 0)}</p>{!!r.totals?.cash_returned && <p className="text-muted-foreground">− {rupees(r.totals.cash_returned)}</p>}<p className="text-muted-foreground">{r.totals?.payments_count ?? 0} payments</p></td>
            <td className="px-3 py-3 tabular-nums">{rupees(r.totals?.expected_cash ?? r.expected_cash ?? 0)}</td>
            <td className="px-3 py-3">{r.closed_at ? <><p className="tabular-nums">{rupees(r.counted_cash ?? 0)}</p><div className="mt-1"><DifferenceBadge difference={r.difference} /></div></> : <span className="text-xs text-muted-foreground">—</span>}</td>
            <td className="px-3 py-3 text-xs tabular-nums">{(() => { const given = (r.totals?.cash_to_owner_during || 0) + (r.cash_to_owner || 0); return given ? <><p className="text-sm">{rupees(given)}</p>{r.closed_at && <p className="text-muted-foreground">left {rupees(r.left_in_drawer ?? r.counted_cash ?? 0)}</p>}</> : <span className="text-muted-foreground">—</span>; })()}</td>
            <td className="px-3 py-3 tabular-nums">{rupees((r.totals?.upi_collected || 0) - (r.totals?.upi_returned || 0))}</td>
            <td className="max-w-56 px-3 py-3 text-xs"><p>{r.handover_from_name ? `From ${r.handover_from_name}` : 'Fresh start'}{r.handover_to_name ? ` → to ${r.handover_to_name}` : ''}</p>{r.closed_by_name && r.closed_by_name !== r.actor_name && <p className="text-muted-foreground">Closed by {r.closed_by_name}</p>}{r.closing_note && <p className="mt-1 text-muted-foreground">“{r.closing_note}”</p>}</td>
          </tr>)}
          {rows && !rows.length && <tr><td colSpan={9} className="p-8 text-center text-muted-foreground">No shifts in this date range.</td></tr>}
          {!rows && loading && <tr><td colSpan={9} className="p-4"><SectionSkeleton variant="lines" rows={6} label="Loading shifts" /></td></tr>}
        </tbody>
      </table>
    </div>
    {activityOf && <ShiftActivityDialog vendorId={vendorId} shift={activityOf} onClose={() => setActivityOf(null)} />}
  </section>;
}
