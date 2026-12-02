'use client';
import {forwardRef} from 'react';
import {rupees} from '@/lib/cafe-api';
import {cn} from '@/lib/utils';

export const istTime = (value?: string | null) => value
  ? new Date(value).toLocaleTimeString('en-IN', {timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit'})
  : '—';
export const istDateTime = (value?: string | null) => value
  ? new Date(value).toLocaleString('en-IN', {timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit'})
  : '—';

export function duration(minutes: number) {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return h ? `${h}h ${m}m` : `${m}m`;
}

export function minutesSince(iso?: string | null) {
  return iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000)) : 0;
}

/** Rupee text → paise, or null when empty / invalid. */
export function toPaise(value: string): number | null {
  const clean = value.replace(/,/g, '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const result = Math.round(Number(clean) * 100);
  return Number.isSafeInteger(result) ? result : null;
}
export const fromPaise = (paise: number) => (paise / 100).toFixed(paise % 100 ? 2 : 0);

export const CashInput = forwardRef<HTMLInputElement, {value: string; onChange: (v: string) => void; label: string; hint?: string; onEnter?: () => void; id: string}>(
  function CashInput({value, onChange, label, hint, onEnter, id}, ref) {
    return <div className="space-y-1.5">
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">{label}</label>
      <div className="flex items-center rounded-xl border bg-background/60 px-4 focus-within:ring-2 focus-within:ring-emerald-500/40">
        <span className="text-2xl font-semibold text-muted-foreground">₹</span>
        <input ref={ref} id={id} inputMode="decimal" autoComplete="off" placeholder="0"
          className="h-14 w-full bg-transparent px-2 text-3xl font-semibold tabular-nums tracking-tight outline-none placeholder:text-muted-foreground/40"
          value={value} onChange={e => onChange(e.target.value.replace(/[^\d.,]/g, ''))}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onEnter?.(); } }} />
      </div>
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>;
  });

export function Row({label, value, sign, strong, muted}: {label: string; value: number; sign?: '+' | '−'; strong?: boolean; muted?: boolean}) {
  return <div className={cn('flex items-center justify-between py-1.5 text-sm', strong && 'border-t pt-2.5 text-base font-semibold', muted && 'text-muted-foreground')}>
    <span>{label}</span>
    <span className="tabular-nums">{sign && value ? `${sign} ` : ''}{rupees(value)}</span>
  </div>;
}

export function DifferenceBadge({difference}: {difference: number | null}) {
  if (difference === null) return null;
  const tone = difference === 0 ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
    : difference < 0 ? 'bg-red-500/15 text-red-600 dark:text-red-300' : 'bg-blue-500/15 text-blue-600 dark:text-blue-300';
  const text = difference === 0 ? 'Cash matches' : difference < 0 ? `Short by ${rupees(-difference)}` : `Over by ${rupees(difference)}`;
  return <span role="status" className={cn('inline-flex rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums', tone)}>{text}</span>;
}

export function ShiftAvatar({name}: {name: string}) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase()).join('') || '?';
  return <span aria-hidden="true" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400/30 to-blue-500/30 text-sm font-semibold">{initials}</span>;
}
