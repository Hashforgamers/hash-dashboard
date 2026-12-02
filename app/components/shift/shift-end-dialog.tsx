'use client';
import {useEffect, useRef, useState} from 'react';
import {CheckCircle2, KeyRound, Loader2, LogOut, Smartphone} from 'lucide-react';
import {Dialog, DialogContent, DialogDescription, DialogTitle} from '@/components/ui/dialog';
import {Button} from '@/components/ui/button';
import {Textarea} from '@/components/ui/textarea';
import {rupees, Shift} from '@/lib/cafe-api';
import {logoutStaff} from '@/app/components/log-out';
import {useShift, requestSwitchUser} from '@/app/context/ShiftContext';
import {CashInput, DifferenceBadge, Row, duration, istTime, minutesSince, toPaise} from './shift-ui';

/** End of shift: what should be in the drawer, the count, and the handover. */
export function ShiftEndDialog({shift, byOther, onClose, onEnded, continueLabel}: {
  shift: Shift; byOther: boolean; onClose: () => void; onEnded: () => void; continueLabel?: string;
}) {
  const {end} = useShift();
  const [cash, setCash] = useState('');
  const [note, setNote] = useState('');
  const [give, setGive] = useState<'keep' | 'all' | 'custom'>('keep');
  const [giveCash, setGiveCash] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [closed, setClosed] = useState<Shift | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { const t = setTimeout(() => input.current?.focus(), 60); return () => clearTimeout(t); }, []);

  const t = shift.totals;
  const amount = toPaise(cash);
  const difference = amount === null || !t ? null : amount - t.expected_cash;
  const needsNote = !!difference;
  const toOwner = amount === null ? 0 : give === 'all' ? amount : give === 'custom' ? (toPaise(giveCash) ?? 0) : 0;
  const tooMuch = amount !== null && toOwner > amount;
  const ready = amount !== null && !busy && !tooMuch && (!needsNote || note.trim().length >= 3);

  async function submit() {
    if (!ready || amount === null) return;
    setBusy(true); setError('');
    try {
      const row = await end(amount, note.trim() || undefined, toOwner > 0 ? toOwner : undefined);
      if (continueLabel) { onEnded(); return; }
      setClosed(row);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not end the shift');
    } finally { setBusy(false); }
  }

  const logout = () => void logoutStaff();

  if (closed) return <Dialog open onOpenChange={open => { if (!open) onEnded(); }}>
    <DialogContent className="max-w-md gap-0 p-0">
      <div className="flex flex-col items-center px-6 pb-4 pt-8 text-center">
        <CheckCircle2 className="h-12 w-12 text-emerald-500" />
        <DialogTitle className="mt-3 text-xl font-semibold">Shift closed</DialogTitle>
        <DialogDescription className="mt-1 text-sm text-muted-foreground">
          {closed.actor_name} · {istTime(closed.opened_at)} – {istTime(closed.closed_at)} · {duration(closed.duration_minutes)}
        </DialogDescription>
        <div className="mt-4"><DifferenceBadge difference={closed.difference} /></div>
        {!!closed.cash_to_owner && <p className="mt-3 text-sm">Handed to owner <strong className="tabular-nums">{rupees(closed.cash_to_owner)}</strong></p>}
        <p className={closed.cash_to_owner ? 'mt-1 text-sm' : 'mt-3 text-sm'}>Cash left in drawer <strong className="tabular-nums">{rupees(closed.left_in_drawer ?? closed.counted_cash ?? 0)}</strong></p>
      </div>
      <div className="grid gap-2 border-t px-6 py-5">
        <Button className="h-11" onClick={() => { onEnded(); requestSwitchUser(); }}><KeyRound className="mr-2 h-4 w-4" />Hand over to next staff</Button>
        <Button variant="outline" className="h-11" onClick={logout}><LogOut className="mr-2 h-4 w-4" />Log out</Button>
      </div>
    </DialogContent>
  </Dialog>;

  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-h-[92dvh] max-w-md gap-0 overflow-y-auto p-0" onPointerDownOutside={e => e.preventDefault()}>
      <div className="rounded-xl border-b bg-gradient-to-br from-amber-500/10 via-transparent to-emerald-500/10 px-6 pb-5 pt-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-600 dark:text-amber-300">End of shift</p>
        <DialogTitle className="mt-1.5 text-xl font-semibold tracking-tight">{byOther ? `End ${shift.actor_name}'s shift` : 'Count the drawer'}</DialogTitle>
        <DialogDescription className="mt-1 text-sm text-muted-foreground">
          {shift.actor_name} · since {istTime(shift.opened_at)} · {duration(minutesSince(shift.opened_at))}
          {t ? ` · ${t.payments_count} payment${t.payments_count === 1 ? '' : 's'}` : ''}
        </DialogDescription>
      </div>

      <div className="space-y-4 px-6 py-5">
        {t ? <div className="rounded-xl border bg-muted/20 px-3 py-1.5">
          <Row label="Opening cash" value={t.opening_cash} muted />
          <Row label="Cash from bookings & sessions" value={t.booking_cash} sign="+" muted />
          <Row label="Cash from wallet top-ups & food" value={t.wallet_cash} sign="+" muted />
          {!!t.cash_returned && <Row label="Cash returned" value={t.cash_returned} sign="−" muted />}
          {!!t.cash_to_owner_during && <Row label="Handed to owner during shift" value={t.cash_to_owner_during} sign="−" muted />}
          <Row label="Should be in drawer" value={t.expected_cash} strong />
        </div> : <p className="text-sm text-muted-foreground">Loading drawer totals…</p>}

        {t && <div className="flex items-center justify-between rounded-xl border border-dashed px-3 py-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><Smartphone className="h-3.5 w-3.5" />UPI received (not in drawer)</span>
          <span className="tabular-nums">{rupees(t.upi_collected - t.upi_returned)}</span>
        </div>}

        <CashInput ref={input} id="shift-counted" value={cash} onChange={setCash} onEnter={submit} label="Cash counted in drawer" />
        {cash !== '' && <div className="flex justify-end"><DifferenceBadge difference={difference} /></div>}

        {amount !== null && amount > 0 && <div className="space-y-2 rounded-xl border px-3 py-3">
          <p className="text-xs font-medium text-muted-foreground">Hand cash to owner</p>
          <div className="grid grid-cols-3 gap-1.5">
            {([['keep', 'Keep all'], ['all', 'Hand all'], ['custom', 'Some']] as const).map(([k, label]) =>
              <Button key={k} type="button" size="sm" variant={give === k ? 'default' : 'outline'} onClick={() => setGive(k)}>{label}</Button>)}
          </div>
          {give === 'custom' && <CashInput id="shift-to-owner" value={giveCash} onChange={setGiveCash} onEnter={submit} label="Amount handed to owner" />}
          {tooMuch
            ? <p className="text-xs text-red-600 dark:text-red-300">Can't hand over more than the counted cash.</p>
            : <div className="flex justify-between text-sm"><span className="text-muted-foreground">Left in drawer for next staff</span><strong className="tabular-nums">{rupees(amount - toOwner)}</strong></div>}
        </div>}

        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground">{needsNote ? 'Explain the difference (required)' : 'Handover note (optional)'}</span>
          <Textarea rows={2} maxLength={500} value={note} onChange={e => setNote(e.target.value)}
            placeholder={needsNote ? 'e.g. ₹100 given as change, not recorded' : 'Anything the next staff should know'} />
        </label>

        {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-300">{error}</p>}

        <div className="grid grid-cols-[1fr_2fr] gap-2">
          <Button variant="ghost" className="h-12" disabled={busy} onClick={onClose}>Keep shift open</Button>
          <Button className="h-12 text-base font-semibold" disabled={!ready} onClick={submit}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{continueLabel ? 'End shift & continue' : 'End shift'}
          </Button>
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}
