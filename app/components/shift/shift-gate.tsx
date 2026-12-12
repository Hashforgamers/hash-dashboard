'use client';
import {useEffect, useRef, useState} from 'react';
import {ArrowLeftRight, Banknote, KeyRound, LogIn, Loader2} from 'lucide-react';
import {Dialog, DialogContent} from '@/components/ui/dialog';
import {Button} from '@/components/ui/button';
import {Textarea} from '@/components/ui/textarea';
import {CurrentShift, rupees} from '@/lib/cafe-api';
import {useShift, requestSwitchUser} from '@/app/context/ShiftContext';
import {CashInput, DifferenceBadge, Row, ShiftAvatar, ShiftHeader, duration, errorBox, fromPaise, istTime, minutesSince, panel, toPaise} from './shift-ui';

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
      className={`max-w-[440px] gap-4 ${canSkip ? '' : '[&>button:last-child]:!hidden'}`}
      onEscapeKeyDown={e => { if (!canSkip) e.preventDefault(); }}
      onPointerDownOutside={e => e.preventDefault()}
      onInteractOutside={e => e.preventDefault()}>
      <ShiftHeader icon={other ? <ArrowLeftRight /> : <Banknote />}
        title={other ? `Take over from ${other.actor_name}` : 'Start your shift'}
        description={other ? 'Count the drawer. This closes their shift and starts yours.'
          : `${staffName} · count the cash in the drawer to begin.`} />

      {other ? <div className={panel}>
        <div className="flex items-center gap-2.5 pb-2">
          <ShiftAvatar name={other.actor_name} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium">{other.actor_name}&apos;s shift is open</p>
            <p className="text-xs text-muted-foreground">Since {istTime(other.opened_at)} · {duration(minutesSince(other.opened_at))}</p>
          </div>
        </div>
        {other.totals && <div className="border-t pt-1.5">
          <Row label="Opening cash" value={other.totals.opening_cash} muted />
          <Row label="Cash collected" value={other.totals.cash_collected} sign="+" muted />
          {!!other.totals.cash_returned && <Row label="Cash returned" value={other.totals.cash_returned} sign="−" muted />}
          {!!other.totals.cash_to_owner_during && <Row label="Handed to owner" value={other.totals.cash_to_owner_during} sign="−" muted />}
          <Row label="Should be in drawer" value={other.totals.expected_cash} strong />
        </div>}
      </div> : handover ? <div className={`${panel} flex items-center gap-2.5`}>
        <ShiftAvatar name={handover.actor_name} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium">Last shift: {handover.actor_name}</p>
          <p className="text-xs text-muted-foreground">Closed {istTime(handover.closed_at)} · left {rupees(handover.left_in_drawer ?? handover.counted_cash ?? 0)} in drawer{handover.cash_to_owner ? ` · ${rupees(handover.cash_to_owner)} to owner` : ''}</p>
          {handover.closing_note && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">“{handover.closing_note}”</p>}
        </div>
      </div> : <p className={`${panel} text-[13px] text-muted-foreground`}>First shift at this cafe. Enter the cash you are starting with.</p>}

      <CashInput ref={input} id="shift-cash" value={cash} onChange={setCash} onEnter={submit}
        label={other ? 'Cash counted in drawer' : 'Opening cash'}
        hint={other ? undefined : 'Notes and coins only. UPI is tracked automatically.'} />

      {difference !== null && reference !== null && cash !== '' && <div className="-mt-2 flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">{other ? 'Against expected' : `Against what ${handover?.actor_name} left`}</span>
        <DifferenceBadge difference={difference} />
      </div>}

      {(needsNote || (!other && !!difference)) && <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted-foreground">{needsNote ? 'What happened? (required)' : 'Note (optional)'}</span>
        <Textarea rows={2} maxLength={500} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. ₹200 paid to the snacks vendor" className="text-[13px]" />
      </label>}

      {error && <p role="alert" className={errorBox}>{error}</p>}

      <div className="space-y-2">
        <Button className="h-10 w-full font-semibold" disabled={!ready} onClick={submit}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LogIn className="mr-2 h-4 w-4" />}
          {other ? `Close ${other.actor_name.split(' ')[0]}'s shift & start mine` : 'Start shift'}
        </Button>
        <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" size="sm" className="h-8 text-xs text-muted-foreground" onClick={requestSwitchUser}><KeyRound className="mr-1.5 h-3.5 w-3.5" />Not {first}? Switch user</Button>
          {canSkip && <Button variant="ghost" size="sm" className="h-8 text-xs text-muted-foreground" onClick={onSkip}>Not handling cash</Button>}
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}
