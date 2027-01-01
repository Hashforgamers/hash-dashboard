'use client';
import {useCallback, useEffect, useState} from 'react';
import {ChevronDown, ListChecks} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {SectionSkeleton} from '@/components/ui/section-skeleton';
import {cafeCall, rupees, Shift, ShiftCashEntries} from '@/lib/cafe-api';
import {DEMO_MODE} from '@/lib/demo';
import {demoCashEntries} from '@/lib/demo-shift';
import {groupCashEntries} from '@/lib/shift-cash-entries';
import {istDateTime, istTime} from './shift-ui';

const signed = (paise: number) => `${paise < 0 ? '−' : '+'} ${rupees(Math.abs(paise))}`;

/** "Show cash entries": every payment, refund and hand-over behind "Should be in drawer". */
export function ShiftCashEntriesList({vendorId, shift}: {vendorId: string | number; shift: Shift}) {
  const [open, setOpen] = useState(false);
  const [largest, setLargest] = useState(false);
  const [data, setData] = useState<ShiftCashEntries | null>(null);
  const [error, setError] = useState('');
  // The figure above moved (a payment came in or was edited), so the list is read again.
  const expected = shift.totals?.expected_cash;

  const load = useCallback(() => {
    let alive = true;
    setError('');
    (DEMO_MODE ? Promise.resolve(demoCashEntries(shift)) : cafeCall<ShiftCashEntries>(`/${vendorId}/shifts/${shift.id}/cash-entries`))
      .then(result => { if (alive) setData(result); })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load the cash entries'); });
    return () => { alive = false; };
  }, [vendorId, shift.id, expected]);
  useEffect(() => { if (open) return load(); }, [open, load]);

  const groups = data ? groupCashEntries(data.entries, largest) : [];
  return <div className="mt-1.5 border-t border-dashed pt-1">
    <button type="button" aria-expanded={open} onClick={() => setOpen(value => !value)}
      className="flex w-full items-center justify-between rounded-md py-1.5 text-[13px] font-medium text-primary outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/40">
      <span className="inline-flex items-center gap-1.5"><ListChecks className="h-3.5 w-3.5" />{open ? 'Hide cash entries' : 'Show cash entries'}</span>
      <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
    </button>
    {open && (error
      ? <div role="alert" className="py-2 text-xs text-muted-foreground">{error} <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={load}>Try again</Button></div>
      : !data ? <SectionSkeleton variant="lines" rows={4} label="Loading cash entries" />
      : <div className="text-xs">
        <div className="flex items-center justify-between gap-2 py-1 text-muted-foreground">
          <span>{data.entries.length} cash {data.entries.length === 1 ? 'entry' : 'entries'}</span>
          {data.entries.length > 1 && <span className="flex rounded-md bg-muted/40 p-0.5">
            {([[false, 'Newest'], [true, 'Largest']] as const).map(([value, label]) =>
              <button key={label} type="button" aria-pressed={largest === value} onClick={() => setLargest(value)}
                className={`rounded px-2 py-0.5 ${largest === value ? 'bg-background text-foreground shadow-sm' : 'hover:text-foreground'}`}>{label}</button>)}
          </span>}
        </div>
        <div className="max-h-[38vh] overflow-y-auto pr-1.5" tabIndex={0} role="region" aria-label="Cash entries in this shift">
          {groups.map(group => <section key={group.key}>
            {group.day && <p className="sticky top-0 flex justify-between bg-muted py-1 font-medium text-foreground"><span>{group.day}</span><span className="tabular-nums">{signed(group.total)}</span></p>}
            <ul className="divide-y divide-border">
              {group.entries.map(entry => <li key={entry.id} className="flex items-start justify-between gap-3 py-1.5">
                <div className="min-w-0">
                  <p className="truncate text-[13px] text-foreground">{entry.gamer || 'Walk-in'}</p>
                  <p className="break-words text-muted-foreground">{[entry.label, entry.booking_id && `#${entry.booking_id}`, largest ? istDateTime(entry.at) : istTime(entry.at), entry.staff && `by ${entry.staff}`].filter(Boolean).join(' · ')}</p>
                  {entry.note && <p className="break-words text-muted-foreground">{entry.note}</p>}
                </div>
                <span className={`shrink-0 text-[13px] tabular-nums ${entry.amount < 0 ? 'text-red-600 dark:text-red-300' : 'text-foreground'}`}>{signed(entry.amount)}</span>
              </li>)}
            </ul>
          </section>)}
          <p className="flex justify-between border-t border-border py-1.5 text-muted-foreground"><span>Opening cash · {istDateTime(data.opened_at)}</span><span className="tabular-nums">{rupees(data.opening_cash)}</span></p>
        </div>
        <p className="flex justify-between border-t pt-1.5 text-[13px] font-semibold"><span>Adds up to</span><span className="tabular-nums">{rupees(data.expected_cash)}</span></p>
        <p className="pt-1 text-muted-foreground">Was a session, food or extra time really paid by UPI? Correct it in Transactions with Edit payment and it leaves this list.</p>
      </div>)}
  </div>;
}
