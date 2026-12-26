'use client';
import {useEffect, useState} from 'react';
import {Wallet} from 'lucide-react';
import {rupees} from '@/lib/cafe-api';
import {useShift} from '@/app/context/ShiftContext';
import {duration, minutesSince} from './shift-ui';

/** Footer ribbon status: who holds the drawer, for how long; one tap to end or start. */
export function ShiftChip() {
  const {enabled, viewOnly, onShift, openShift, openEnd, openStart} = useShift();
  const [, tick] = useState(0);
  useEffect(() => { const t = window.setInterval(() => tick(v => v + 1), 30000); return () => window.clearInterval(t); }, []);
  if (!enabled || viewOnly) return null; // the view only strip under the top bar says it all
  const base = 'inline-flex items-center whitespace-nowrap gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors';
  if (onShift && openShift) {
    const expected = openShift.totals?.expected_cash;
    return <button type="button" onClick={() => openEnd()} className={`${base} border-emerald-500/30 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300`}
      title={`Shift started ${new Date(openShift.opened_at).toLocaleTimeString('en-IN', {timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit'})}${expected != null ? ` · ${rupees(expected)} should be in drawer` : ''} — click to end shift`}>
      <span aria-hidden="true" className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" /><span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" /></span>
      {/* A phone's top bar has room for the button only. */}
      <span className="hidden sm:inline">On shift · {duration(minutesSince(openShift.opened_at))}</span>
      <span className="border-emerald-500/30 sm:ml-0.5 sm:border-l sm:pl-1.5">End shift</span>
    </button>;
  }
  return <button type="button" onClick={openStart} className={`${base} border-amber-500/40 bg-amber-500/10 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300`}>
    <Wallet className="h-3.5 w-3.5" />
    {openShift ? `${openShift.actor_name.split(' ')[0]}'s shift open · Take over` : 'Start shift'}
  </button>;
}
