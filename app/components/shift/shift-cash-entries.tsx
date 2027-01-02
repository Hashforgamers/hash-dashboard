'use client';
import {useCallback, useEffect, useState} from 'react';
import {Button} from '@/components/ui/button';
import {SectionSkeleton} from '@/components/ui/section-skeleton';
import {cafeCall, rupees, Shift, ShiftCashEntries} from '@/lib/cafe-api';
import {DEMO_MODE} from '@/lib/demo';
import {demoCashEntries} from '@/lib/demo-shift';
import {groupCashEntries} from '@/lib/shift-cash-entries';
import {istDateTime, istTime} from './shift-ui';

const signed = (paise: number) => `${paise < 0 ? '−' : '+'} ${rupees(Math.abs(paise))}`;
// Gamer | For | Time | Staff | Amount. A phone shows the middle three as one line under the gamer.
const columns = 'md:grid md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.1fr)_116px_minmax(0,1fr)_104px] md:gap-3';

/** Every payment, refund and hand-over behind "Should be in drawer". Fills its panel; only the rows scroll. */
export function ShiftCashEntriesList({vendorId, shift}: {vendorId: string | number; shift: Shift}) {
  const [largest, setLargest] = useState(false);
  const [data, setData] = useState<ShiftCashEntries | null>(null);
  const [error, setError] = useState('');
  // The drawer figure moved (a payment came in or was edited), so the list is read again.
  const expected = shift.totals?.expected_cash;

  const load = useCallback(() => {
    let alive = true;
    setError('');
    (DEMO_MODE ? Promise.resolve(demoCashEntries(shift)) : cafeCall<ShiftCashEntries>(`/${vendorId}/shifts/${shift.id}/cash-entries`))
      .then(result => { if (alive) setData(result); })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load the cash entries'); });
    return () => { alive = false; };
  }, [vendorId, shift.id, expected]);
  useEffect(() => load(), [load]);

  const groups = data ? groupCashEntries(data.entries, largest) : [];
  return <section aria-label="Cash entries" className="flex flex-col md:h-full md:min-h-0">
    <div className="flex h-12 shrink-0 items-center justify-between gap-2 px-5">
      <h3 className="text-sm font-semibold">Cash entries{data && <span className="ml-1.5 font-normal text-muted-foreground">{data.entries.length}</span>}</h3>
      {!!data && data.entries.length > 1 && <span className="flex rounded-md bg-muted/40 p-0.5 text-xs text-muted-foreground">
        {([[false, 'Newest'], [true, 'Largest']] as const).map(([value, label]) =>
          <button key={label} type="button" aria-pressed={largest === value} onClick={() => setLargest(value)}
            className={`rounded px-2.5 py-1 ${largest === value ? 'bg-background text-foreground shadow-sm' : 'hover:text-foreground'}`}>{label}</button>)}
      </span>}
    </div>
    {error ? <div role="alert" className="px-5 py-3 text-[13px] text-muted-foreground">{error} <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={load}>Try again</Button></div>
      : !data ? <div className="px-5"><SectionSkeleton variant="lines" rows={6} label="Loading cash entries" /></div>
      : <>
        <div aria-hidden="true" className={`hidden shrink-0 border-y px-5 py-2 text-xs text-muted-foreground ${columns}`}>
          <span>Gamer</span><span>For</span><span>Time</span><span>Staff</span><span className="text-right">Amount</span>
        </div>
        <div className="md:min-h-0 md:flex-1 md:overflow-y-auto" tabIndex={0} role="region" aria-label="Cash entries in this shift">
          {!groups.length && <p className="px-5 py-10 text-center text-[13px] text-muted-foreground">No cash was taken in this shift yet.</p>}
          {groups.map(group => <section key={group.key}>
            {group.day && <p className="sticky top-0 flex justify-between bg-muted px-5 py-1.5 text-xs font-medium"><span>{group.day}</span><span className="tabular-nums">{signed(group.total)}</span></p>}
            <ul className="divide-y divide-border">
              {group.entries.map(entry => {
                const reason = [entry.label, entry.booking_id && `#${entry.booking_id}`].filter(Boolean).join(' · ');
                const time = largest ? istDateTime(entry.at) : istTime(entry.at);
                return <li key={entry.id} className={`flex items-start justify-between gap-3 px-5 py-2.5 text-[13px] ${columns}`}>
                  <div className="min-w-0">
                    <p className="truncate font-medium" title={entry.gamer || undefined}>{entry.gamer || 'Walk-in'}</p>
                    <p className="break-words text-xs text-muted-foreground md:hidden">{[reason, time, entry.staff && `by ${entry.staff}`].filter(Boolean).join(' · ')}</p>
                    {entry.note && <p className="break-words text-xs text-muted-foreground">{entry.note}</p>}
                  </div>
                  <span className="hidden min-w-0 break-words text-muted-foreground md:block">{reason}</span>
                  <span className="hidden tabular-nums text-muted-foreground md:block">{time}</span>
                  <span className="hidden truncate text-muted-foreground md:block" title={entry.staff || undefined}>{entry.staff || '—'}</span>
                  <span className={`shrink-0 text-right font-medium tabular-nums ${entry.amount < 0 ? 'text-red-600 dark:text-red-300' : ''}`}>{signed(entry.amount)}</span>
                </li>;
              })}
            </ul>
          </section>)}
        </div>
        <div className="shrink-0 border-t px-5 py-2.5 text-[13px]">
          <p className="flex justify-between text-muted-foreground"><span>Opening cash · {istDateTime(data.opened_at)}</span><span className="tabular-nums">{rupees(data.opening_cash)}</span></p>
          <p className="mt-1 flex justify-between font-semibold"><span>Adds up to</span><span className="tabular-nums">{rupees(data.expected_cash)}</span></p>
          <p className="mt-1 text-xs text-muted-foreground">Was a session, food or extra time really paid by UPI? Correct it in Transactions with Edit payment.</p>
        </div>
      </>}
  </section>;
}
