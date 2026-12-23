'use client';
import {Eye} from 'lucide-react';
import {useShift} from '@/app/context/ShiftContext';
import {istTime} from './shift-ui';

/** Strip under the top bar while an owner or manager is only watching. */
export function ViewOnlyBanner() {
  const {viewOnly, openShift, openStart} = useShift();
  if (!viewOnly) return null;
  return <div role="status" className="flex shrink-0 items-center gap-2.5 border-b border-primary/40 bg-primary/10 px-4 py-1.5 text-[13px]">
    <Eye aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />
    <p className="min-w-0 flex-1"><span className="font-semibold">View only.</span>{' '}
      {openShift ? `${openShift.actor_name} is on shift since ${istTime(openShift.opened_at)}.` : 'No shift is open.'}</p>
    <button type="button" onClick={openStart}
      className="shrink-0 rounded-md border border-primary/40 px-2.5 py-0.5 text-xs font-medium transition-colors hover:bg-primary/20">Make changes</button>
  </div>;
}
