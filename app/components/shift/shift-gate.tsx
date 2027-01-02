'use client';
import {useEffect, useRef, useState} from 'react';
import {ArrowLeft, ArrowLeftRight, Banknote, Eye, HandHelping, KeyRound, LogIn, Loader2} from 'lucide-react';
import {Dialog, DialogContent} from '@/components/ui/dialog';
import {Button} from '@/components/ui/button';
import {Textarea} from '@/components/ui/textarea';
import {CurrentShift, rupees} from '@/lib/cafe-api';
import {useShift, requestSwitchUser} from '@/app/context/ShiftContext';
import {ShiftCashEntriesList} from './shift-cash-entries';
import {CashInput, DifferenceBadge, DrawerPanels, Row, ShiftAvatar, ShiftHeader, duration, errorBox, fromPaise, istTime, minutesSince, panel, toPaise, wideDialog} from './shift-ui';

/**
 * Shown when the active staff member has no open shift.
 *  - Drawer free: count the cash and start (prefilled from the last handover count).
 *  - Someone else's shift still open: count their drawer to close it and take over in one step.
 *    An owner or manager first chooses: just view, help on that shift, or take over.
 */
export function ShiftGate({vendorId, current, staffName, canSkip, onSkip, onView}: {vendorId: string | number; current: CurrentShift; staffName: string; canSkip: boolean; onSkip: () => void; onView: () => void}) {
  const {start} = useShift();
  const other = current.shift && !current.mine ? current.shift : null;
  const handover = current.last_closed;
  const suggested = other ? other.totals?.expected_cash ?? null : (handover ? handover.left_in_drawer ?? handover.counted_cash ?? null : null);
  const [cash, setCash] = useState(suggested === null ? '' : fromPaise(suggested));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [takingOver, setTakingOver] = useState(false);
  const choosing = !!other && canSkip && !takingOver;
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { const t = setTimeout(() => input.current?.select(), 60); return () => clearTimeout(t); }, [other?.id, choosing]);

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
  if (choosing) {
    const theirs = other.actor_name.split(' ')[0];
    const choices = [
      {icon: <Eye />, title: 'Just view', text: `See everything live. ${theirs}'s shift keeps running and nothing can be changed by mistake.`, run: onView},
      {icon: <HandHelping />, title: `Help on ${theirs}'s shift`, text: `Make bookings and changes. Cash you take is counted in ${theirs}'s drawer.`, run: onSkip},
      {icon: <ArrowLeftRight />, title: 'Take over', text: `Count the drawer, close ${theirs}'s shift and start yours.`, run: () => setTakingOver(true)},
    ];
    return <Dialog open onOpenChange={open => { if (!open) onView(); }}>
      <DialogContent className="max-w-[440px] gap-4" onPointerDownOutside={e => e.preventDefault()} onInteractOutside={e => e.preventDefault()}>
        <ShiftHeader icon={<ShiftAvatar name={other.actor_name} />} title={`${other.actor_name} is on shift`}
          description={`Since ${istTime(other.opened_at)} · ${duration(minutesSince(other.opened_at))}. How do you want to open the dashboard?`} />
        <div className="space-y-2">
          {choices.map((choice, index) => <button key={choice.title} type="button" autoFocus={index === 0} onClick={choice.run}
            className={`flex w-full items-start gap-3 rounded-lg border p-3 text-left outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/40 [&_svg]:h-4 [&_svg]:w-4 ${index === 0 ? 'border-primary/40 bg-primary/10 hover:bg-primary/20' : 'bg-muted/30 hover:bg-muted/60'}`}>
            <span className={`mt-0.5 shrink-0 ${index === 0 ? 'text-primary' : 'text-muted-foreground'}`}>{choice.icon}</span>
            <span className="min-w-0"><span className="block text-sm font-semibold">{choice.title}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{choice.text}</span></span>
          </button>)}
        </div>
        <Button variant="ghost" size="sm" className="h-8 justify-self-start text-xs text-muted-foreground" onClick={requestSwitchUser}><KeyRound className="mr-1.5 h-3.5 w-3.5" />Not {first}? Switch user</Button>
      </DialogContent>
    </Dialog>;
  }

  const header = <ShiftHeader icon={other ? <ArrowLeftRight /> : <Banknote />}
        title={other ? `Take over from ${other.actor_name}` : 'Start your shift'}
        description={other ? 'Count the drawer. This closes their shift and starts yours.'
          : `${staffName} · count the cash in the drawer to begin.`} />;
  const body = <>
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
  </>;
  const actions = <div className={other ? 'flex flex-wrap items-center justify-between gap-2 sm:flex-row-reverse' : 'space-y-2'}>
        <Button className={`h-10 w-full font-semibold ${other ? 'sm:w-auto sm:min-w-[300px]' : ''}`} disabled={!ready} onClick={submit}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LogIn className="mr-2 h-4 w-4" />}
          {other ? `Close ${other.actor_name.split(' ')[0]}'s shift & start mine` : 'Start shift'}
        </Button>
        <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" size="sm" className="h-8 text-xs text-muted-foreground" onClick={requestSwitchUser}><KeyRound className="mr-1.5 h-3.5 w-3.5" />Not {first}? Switch user</Button>
          {canSkip && (other
            ? <Button variant="ghost" size="sm" className="h-8 text-xs text-muted-foreground" onClick={() => setTakingOver(false)}><ArrowLeft className="mr-1.5 h-3.5 w-3.5" />Other options</Button>
            : <span className="flex">
              <Button variant="ghost" size="sm" className="h-8 px-2 text-xs text-muted-foreground" onClick={onView}><Eye className="mr-1.5 h-3.5 w-3.5" />Just view</Button>
              <Button variant="ghost" size="sm" className="h-8 px-2 text-xs text-muted-foreground" onClick={onSkip}>Not handling cash</Button>
            </span>)}
        </div>
      </div>;

  return <Dialog open onOpenChange={open => { if (!open && canSkip) { if (other) setTakingOver(false); else onSkip(); } }}>
    <DialogContent
      className={`${other ? wideDialog : 'max-w-[440px] gap-4'} ${canSkip ? '' : '[&>button:last-child]:!hidden'}`}
      onEscapeKeyDown={e => { if (!canSkip) e.preventDefault(); }}
      onPointerDownOutside={e => e.preventDefault()}
      onInteractOutside={e => e.preventDefault()}>
      {other
        ? <DrawerPanels header={header} entries={<ShiftCashEntriesList vendorId={vendorId} shift={other} />} footer={actions}>{body}</DrawerPanels>
        : <>{header}{body}{actions}</>}
    </DialogContent>
  </Dialog>;
}
