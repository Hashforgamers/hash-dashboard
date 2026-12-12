'use client';
import {useEffect, useRef, useState} from 'react';
import {HandCoins, Loader2} from 'lucide-react';
import {Dialog, DialogContent} from '@/components/ui/dialog';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {rupees, Shift} from '@/lib/cafe-api';
import {useShift} from '@/app/context/ShiftContext';
import {CashInput, Row, ShiftHeader, duration, errorBox, fromPaise, istDateTime, minutesSince, panel, toPaise} from './shift-ui';

/** Mid-shift cash drop: hand cash from the drawer to the owner; expected cash goes down by the same amount. */
export function CashDropDialog({shift, onClose}: {shift: Shift; onClose: () => void}) {
  const {dropCash} = useShift();
  const inDrawer = shift.totals?.expected_cash ?? 0;
  const [cash, setCash] = useState(inDrawer > 0 ? fromPaise(inDrawer) : '');
  const [receivedBy, setReceivedBy] = useState('Owner');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { const t = setTimeout(() => input.current?.select(), 60); return () => clearTimeout(t); }, []);

  const amount = toPaise(cash);
  const ready = amount !== null && amount > 0 && amount <= inDrawer && !busy;
  async function submit() {
    if (!ready || amount === null) return;
    setBusy(true); setError('');
    try { await dropCash(amount, receivedBy.trim() || 'Owner', note.trim() || undefined); onClose(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not record the hand-over'); }
    finally { setBusy(false); }
  }

  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-w-[440px] gap-4" onPointerDownOutside={e => e.preventDefault()}>
      <ShiftHeader icon={<HandCoins />} title="Hand cash to owner"
        description={`Take cash out of the drawer. Recorded on ${shift.actor_name}'s shift and the ledger.`} />
      <div className={panel}><Row label="Should be in drawer now" value={inDrawer} strong={false} /></div>
      {minutesSince(shift.opened_at) > 16 * 60 && <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
        This shift has been open since {istDateTime(shift.opened_at)} ({duration(minutesSince(shift.opened_at))}), so the total covers all cash since then. If that looks wrong, end the shift with a real count instead.
      </p>}
      <div className="space-y-2">
        <CashInput ref={input} id="cash-drop" value={cash} onChange={setCash} onEnter={submit} label="Cash handed over"
          hint={amount !== null && amount <= inDrawer ? `${rupees(inDrawer - amount)} stays in the drawer` : amount !== null ? 'More than the drawer should hold' : undefined} />
        <div className="flex flex-wrap gap-1.5">
          {inDrawer > 0 && <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs" onClick={() => setCash(fromPaise(inDrawer))}>All (drawer ₹0)</Button>}
          {[50000, 100000, 200000].filter(v => v < inDrawer).map(v => <Button key={v} size="sm" variant="outline" className="h-7 px-2.5 text-xs" onClick={() => setCash(fromPaise(inDrawer - v))}>Leave {rupees(v).replace('.00', '')}</Button>)}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1.5 text-xs font-medium text-muted-foreground">Handed to<Input className="h-9 text-[13px]" value={receivedBy} maxLength={120} onChange={e => setReceivedBy(e.target.value)} /></label>
        <label className="space-y-1.5 text-xs font-medium text-muted-foreground">Note (optional)<Input className="h-9 text-[13px]" value={note} maxLength={500} onChange={e => setNote(e.target.value)} placeholder="e.g. bank deposit" /></label>
      </div>
      {error && <p role="alert" className={errorBox}>{error}</p>}
      <div className="grid grid-cols-[1fr_1.6fr] gap-2">
        <Button variant="outline" className="h-10" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button className="h-10 font-semibold" disabled={!ready} onClick={submit}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <HandCoins className="mr-2 h-4 w-4" />}Record hand-over
        </Button>
      </div>
    </DialogContent>
  </Dialog>;
}
