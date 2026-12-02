'use client';
import {useEffect, useRef, useState} from 'react';
import {Banknote, KeyRound, LogIn, Loader2} from 'lucide-react';
import {Dialog, DialogContent, DialogDescription, DialogTitle} from '@/components/ui/dialog';
import {Button} from '@/components/ui/button';
import {Textarea} from '@/components/ui/textarea';
import {CurrentShift, rupees} from '@/lib/cafe-api';
import {useShift, requestSwitchUser} from '@/app/context/ShiftContext';
import {CashInput, DifferenceBadge, Row, ShiftAvatar, duration, fromPaise, istTime, minutesSince, toPaise} from './shift-ui';

/**
 * Shown when the active staff member has no open shift.
 *  - Drawer free: count the cash and start (prefilled from the last handover count).
 *  - Someone else's shift still open: count their drawer to close it and take over in one step.
 */
export function ShiftGate({current, staffName, canSkip, onSkip}: {current: CurrentShift; staffName: string; canSkip: boolean; onSkip: () => void}) {
  const {start} = useShift();
  const other = current.shift && !current.mine ? current.shift : null;
  const handover = current.last_closed;
  const suggested = other ? other.totals?.expected_cash ?? null : (handover ? handover.left_in_drawer ?? handover.counted_cash ?? null : null);
  const [cash, setCash] = useState(suggested === null ? '' : fromPaise(suggested));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { const t = setTimeout(() => input.current?.select(), 60); return () => clearTimeout(t); }, [other?.id]);

  const amount = toPaise(cash);
  const reference = other ? other.totals?.expected_cash ?? null : (handover ? handover.left_in_drawer ?? handover.counted_cash ?? null : null);
  const difference = amount === null || reference === null ? null : amount - reference;
  const needsNote = !!other && !!difference;
  const ready = amount !== null && !busy && (!needsNote || note.trim().length >= 3);

  async function submit() {
    if (!ready || amount === null) return;
    setBusy(true); setError('');
    try {
      if (other) await start(amount, undefined, {counted_cash: amount, ...(note.trim() ? {note: note.trim()} : {})});
      else await start(amount, note.trim() || undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the shift');
    } finally { setBusy(false); }
  }

  const first = staffName.split(' ')[0];
  return <Dialog open onOpenChange={open => { if (!open && canSkip) onSkip(); }}>
    <DialogContent
      className={`max-h-[92dvh] max-w-md gap-0 overflow-y-auto p-0 ${canSkip ? '' : '[&>button:last-child]:!hidden'}`}
      onEscapeKeyDown={e => { if (!canSkip) e.preventDefault(); }}
      onPointerDownOutside={e => e.preventDefault()}
      onInteractOutside={e => e.preventDefault()}>
      <div className="relative overflow-hidden rounded-xl border-b bg-gradient-to-br from-emerald-500/15 via-transparent to-blue-500/10 px-6 pb-5 pt-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-600 dark:text-emerald-300">{other ? 'Shift handover' : 'Start of shift'}</p>
        <DialogTitle className="mt-1.5 text-xl font-semibold tracking-tight">{other ? `Take over from ${other.actor_name}` : `Hi ${first}, start your shift`}</DialogTitle>
        <DialogDescription className="mt-1 text-sm text-muted-foreground">
          {other ? 'Count the cash in the drawer. This closes their shift and starts yours with the same cash.'
            : 'Count the cash in the drawer. Every payment you take is recorded against your shift.'}
        </DialogDescription>
      </div>

      <div className="space-y-4 px-6 py-5">
        {other ? <div className="rounded-xl border bg-muted/20 p-3">
          <div className="flex items-center gap-3">
            <ShiftAvatar name={other.actor_name} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{other.actor_name}&apos;s shift is still open</p>
              <p className="text-xs text-muted-foreground">Since {istTime(other.opened_at)} · {duration(minutesSince(other.opened_at))}</p>
            </div>
          </div>
          {other.totals && <div className="mt-3 border-t pt-2">
            <Row label="Opening cash" value={other.totals.opening_cash} muted />
            <Row label="Cash collected" value={other.totals.cash_collected} sign="+" muted />
            {!!other.totals.cash_returned && <Row label="Cash returned" value={other.totals.cash_returned} sign="−" muted />}
            <Row label="Should be in drawer" value={other.totals.expected_cash} strong />
          </div>}
        </div> : handover ? <div className="flex items-center gap-3 rounded-xl border bg-muted/20 p-3">
          <ShiftAvatar name={handover.actor_name} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">Handed over by {handover.actor_name}</p>
            <p className="text-xs text-muted-foreground">Closed at {istTime(handover.closed_at)} · counted {rupees(handover.counted_cash ?? 0)}{handover.cash_to_owner ? ` · ${rupees(handover.cash_to_owner)} to owner · left ${rupees(handover.left_in_drawer ?? 0)}` : ""}</p>
            {handover.closing_note && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">“{handover.closing_note}”</p>}
          </div>
        </div> : <div className="flex items-center gap-3 rounded-xl border border-dashed p-3 text-sm text-muted-foreground">
          <Banknote className="h-5 w-5 shrink-0" />First shift at this cafe. Enter the cash you are starting with.
        </div>}

        <CashInput ref={input} id="shift-cash" value={cash} onChange={setCash} onEnter={submit}
          label={other ? 'Cash counted in drawer' : 'Opening cash in drawer'}
          hint={other ? undefined : 'Notes and coins only. UPI is tracked automatically.'} />

        {difference !== null && reference !== null && cash !== '' && <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">{other ? 'Against expected' : `Against what ${handover?.actor_name} left`}</span>
          <DifferenceBadge difference={difference} />
        </div>}

        {(needsNote || (!other && !!difference)) && <label className="block space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground">{needsNote ? 'What happened? (required)' : 'Note (optional)'}</span>
          <Textarea rows={2} maxLength={500} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. ₹200 paid to the snacks vendor" />
        </label>}

        {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-300">{error}</p>}

        <Button className="h-12 w-full text-base font-semibold" disabled={!ready} onClick={submit}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LogIn className="mr-2 h-4 w-4" />}
          {other ? `Close ${other.actor_name.split(' ')[0]}'s shift & start mine` : 'Start shift'}
        </Button>
        <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={requestSwitchUser}><KeyRound className="mr-1.5 h-3.5 w-3.5" />Not {first}? Switch user</Button>
          {canSkip && <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={onSkip}>Not handling cash</Button>}
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}
