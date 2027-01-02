'use client';
import {forwardRef, type ReactNode} from 'react';
import {DialogDescription, DialogTitle} from '@/components/ui/dialog';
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
      <div className="flex h-11 items-center rounded-lg border border-transparent bg-[rgba(118,118,128,0.18)] px-3 transition-shadow focus-within:ring-[3px] focus-within:ring-ring/40">
        <span className="text-sm font-medium text-muted-foreground">₹</span>
        <input ref={ref} id={id} inputMode="decimal" autoComplete="off" placeholder="0.00"
          className="h-full w-full border-0 bg-transparent pl-1.5 text-[15px] font-semibold tabular-nums outline-none placeholder:font-normal placeholder:text-muted-foreground/50 focus-visible:!shadow-none focus-visible:!outline-none"
          value={value} onChange={e => onChange(e.target.value.replace(/[^\d.,]/g, ''))}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onEnter?.(); } }} />
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>;
  });

export function Row({label, value, sign, strong, muted}: {label: string; value: number; sign?: '+' | '−'; strong?: boolean; muted?: boolean}) {
  return <div className={cn('flex items-center justify-between py-1 text-[13px]', muted && 'text-muted-foreground', strong && 'mt-1 border-t pt-2 text-sm font-semibold text-foreground')}>
    <span>{label}</span>
    <span className="tabular-nums">{sign && value ? `${sign} ` : ''}{rupees(value)}</span>
  </div>;
}

export function DifferenceBadge({difference}: {difference: number | null}) {
  if (difference === null) return null;
  const tone = difference === 0 ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
    : difference < 0 ? 'bg-red-500/15 text-red-600 dark:text-red-300' : 'bg-blue-500/15 text-blue-600 dark:text-blue-300';
  const text = difference === 0 ? 'Cash matches' : difference < 0 ? `Short by ${rupees(-difference)}` : `Over by ${rupees(difference)}`;
  return <span role="status" className={cn('inline-flex rounded-md px-2 py-0.5 text-xs font-medium tabular-nums', tone)}>{text}</span>;
}

export function ShiftAvatar({name}: {name: string}) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase()).join('') || '?';
  return <span aria-hidden="true" className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-foreground">{initials}</span>;
}

/** Dialog header in the dashboard's standard style: icon tile, title, one line of context. */
export function ShiftHeader({icon, title, description, tone = 'default'}: {icon: ReactNode; title: string; description: ReactNode; tone?: 'default' | 'success'}) {
  return <div className="flex items-start gap-3 pr-6">
    <span className={cn('inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border [&>svg]:h-4 [&>svg]:w-4',
      tone === 'success' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500' : 'bg-muted/40 text-foreground')}>{icon}</span>
    <div className="min-w-0">
      <DialogTitle>{title}</DialogTitle>
      <DialogDescription className="mt-0.5 text-[13px] text-muted-foreground">{description}</DialogDescription>
    </div>
  </div>;
}

export const panel = 'rounded-lg border bg-muted/30 px-3 py-2';
export const errorBox = 'rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[13px] text-red-600 dark:text-red-300';

/** Wide window of one fixed size (as End session): the cash entries left, the drawer count right, buttons pinned below.
 *  On a phone it fills the screen and the entries come after the count. */
export const wideDialog = 'flex h-[min(760px,92vh)] w-[calc(100%-1.5rem)] max-w-[1120px] flex-col gap-0 overflow-hidden !p-0 max-sm:!h-[100dvh] max-sm:!max-h-none max-sm:!w-full max-sm:!max-w-none max-sm:!rounded-none';
export function DrawerPanels({header, entries, children, footer}: {header: ReactNode; entries: ReactNode; children: ReactNode; footer: ReactNode}) {
  return <>
    <div className="shrink-0 border-b px-5 py-3">{header}</div>
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,420px)] md:overflow-hidden">
      <div className="space-y-4 bg-muted/20 px-5 py-4 md:order-last md:min-h-0 md:overflow-y-auto md:border-l">{children}</div>
      <div className="border-t md:min-h-0 md:border-t-0">{entries}</div>
    </div>
    <div className="shrink-0 border-t px-5 py-3">{footer}</div>
  </>;
}
