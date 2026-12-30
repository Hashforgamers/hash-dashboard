'use client';
import {useEffect, useState} from 'react';
import {Button} from '@/components/ui/button';
import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle} from '@/components/ui/dialog';
import {SectionSkeleton} from '@/components/ui/section-skeleton';
import {activityDetails, activityLabel} from '@/lib/cafe-activity';
import {cafeCall, Shift} from '@/lib/cafe-api';
import {istDateTime} from './shift-ui';

type Row = {id: string; actor_name: string; action: string; created_at: string; details: unknown};
const PAGE_SIZE = 50;

/** Everything done in the cafe while this shift was open, newest first. */
export default function ShiftActivityDialog({vendorId, shift, onClose}: {vendorId: number; shift: Shift; onClose: () => void}) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{items: Row[]; total: number} | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setData(null); setError('');
    cafeCall<{items: Row[]; total: number}>(`/${vendorId}/activity?page=${page}&page_size=${PAGE_SIZE}&shift_id=${encodeURIComponent(shift.id)}`)
      .then(result => { if (alive) setData(result); })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load activity'); });
    return () => { alive = false; };
  }, [vendorId, shift.id, page, attempt]);

  const pages = Math.max(1, Math.ceil((data?.total || 0) / PAGE_SIZE));
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="ui-dialog-surface w-[95vw] sm:max-w-[760px]">
      <DialogHeader>
        <DialogTitle>Activity in {shift.actor_name}&apos;s shift</DialogTitle>
        <DialogDescription>{istDateTime(shift.opened_at)} → {shift.closed_at ? istDateTime(shift.closed_at) : 'still open'}. Changes and payments by anyone during this shift. Times are IST.</DialogDescription>
      </DialogHeader>
      {error ? <div role="alert" className="rounded border border-amber-500/40 p-3 text-sm">{error} <Button size="sm" variant="ghost" onClick={() => setAttempt(n => n + 1)}>Try again</Button></div>
        : !data ? <SectionSkeleton variant="lines" rows={6} label="Loading activity" />
        : !data.items.length ? <p className="py-8 text-center text-sm text-muted-foreground">Nothing was recorded in this shift.</p>
        : <ul className="max-h-[60vh] divide-y overflow-y-auto">
          {data.items.map(row => <li key={row.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5 pr-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{activityLabel(row.action)}</p>
              <p className="break-words text-xs text-muted-foreground">{activityDetails(row.details)}</p>
            </div>
            <p className="shrink-0 text-right text-xs text-muted-foreground"><span className="text-foreground">{row.actor_name}</span><br />{istDateTime(row.created_at)}</p>
          </li>)}
        </ul>}
      {data && pages > 1 && <footer className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{data.total} records · Page {page} of {pages}</span>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Newer</Button>
          <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Older</Button>
        </div>
      </footer>}
    </DialogContent>
  </Dialog>;
}
