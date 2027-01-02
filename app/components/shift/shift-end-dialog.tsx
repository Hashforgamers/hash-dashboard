'use client';
import {useEffect, useRef, useState} from 'react';
import {CheckCircle2, KeyRound, Loader2, LogOut, Smartphone, Wallet} from 'lucide-react';
import {Dialog, DialogContent} from '@/components/ui/dialog';
import {Button} from '@/components/ui/button';
import {Textarea} from '@/components/ui/textarea';
import {rupees, Shift} from '@/lib/cafe-api';
import {logoutStaff} from '@/app/components/log-out';
import {useShift, requestSwitchUser} from '@/app/context/ShiftContext';
import {CashInput, DifferenceBadge, DrawerPanels, Row, ShiftHeader, duration, errorBox, istTime, minutesSince, panel, toPaise, wideDialog} from './shift-ui';
import {ShiftCashEntriesList} from './shift-cash-entries';
import { SectionSkeleton } from "@/components/ui/section-skeleton"

/** End of shift: what should be in the drawer, the count, and the handover. */
export function ShiftEndDialog({vendorId, shift, byOther, onClose, onEnded, onKeepOpen, continueLabel}: {
  vendorId: string | number; shift: Shift; byOther: boolean; onClose: () => void; onEnded: () => void; onKeepOpen?: () => void; continueLabel?: string;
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
    <DialogContent className="max-w-[440px] gap-4">
      <ShiftHeader tone="success" icon={<CheckCircle2 />} title="Shift closed"
        description={`${closed.actor_name} · ${istTime(closed.opened_at)} – ${istTime(closed.closed_at)} · ${duration(closed.duration_minutes)}`} />
      <div className={panel}>
        <div className="flex items-center justify-between py-1 text-[13px]"><span className="text-muted-foreground">Drawer count</span><DifferenceBadge difference={closed.difference} /></div>
        {!!closed.cash_to_owner && <Row label="Handed to owner" value={closed.cash_to_owner} muted />}
        <Row label="Left in drawer" value={closed.left_in_drawer ?? closed.counted_cash ?? 0} strong />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" className="h-10" onClick={logout}><LogOut className="mr-2 h-4 w-4" />Log out</Button>
        <Button className="h-10 font-semibold" onClick={() => { onEnded(); requestSwitchUser(); }}><KeyRound className="mr-2 h-4 w-4" />Next staff</Button>
      </div>
    </DialogContent>
  </Dialog>;

  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className={wideDialog} onPointerDownOutside={e => e.preventDefault()}>
      <DrawerPanels
        header={<ShiftHeader icon={<Wallet />} title={byOther ? `End ${shift.actor_name}'s shift` : 'End shift'}
        description={<>{shift.actor_name} · since {istTime(shift.opened_at)} · {duration(minutesSince(shift.opened_at))}{t ? ` · ${t.payments_count} payment${t.payments_count === 1 ? '' : 's'}` : ''}</>} />}
        entries={<ShiftCashEntriesList vendorId={vendorId} shift={shift} />}
        footer={<div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="outline" className="h-10 max-sm:flex-1" disabled={busy} onClick={onClose}>Keep shift open</Button>
        {onKeepOpen && <button type="button" disabled={busy} onClick={onKeepOpen}
        className="min-w-0 flex-1 rounded-lg px-2 py-1 text-center max-sm:order-last max-sm:basis-full text-xs text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground">
        <span className="font-medium text-foreground">Owner just looking? Switch without ending this shift</span>
        <span className="block">{shift.actor_name.split(' ')[0]} comes back with their PIN and carries on.</span>
      </button>}
        <Button className="h-10 font-semibold max-sm:flex-1 sm:min-w-[260px]" disabled={!ready} onClick={submit}>
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{continueLabel ? 'End shift & continue' : 'End shift'}
        </Button>
      </div>}>
      {t ? <div className={panel}>
        <Row label="Opening cash" value={t.opening_cash} muted />
        <Row label="Bookings & sessions (cash)" value={t.booking_cash} sign="+" muted />
        <Row label="Wallet top-ups & food (cash)" value={t.wallet_cash} sign="+" muted />
        {!!t.cash_returned && <Row label="Cash returned" value={t.cash_returned} sign="−" muted />}
        {!!t.cash_to_owner_during && <Row label="Handed to owner during shift" value={t.cash_to_owner_during} sign="−" muted />}
        <Row label="Should be in drawer" value={t.expected_cash} strong />
        <div className="mt-1 flex items-center justify-between border-t border-dashed pt-1.5 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><Smartphone className="h-3.5 w-3.5" />UPI received (not in drawer)</span>
          <span className="tabular-nums">{rupees(t.upi_collected - t.upi_returned)}</span>
        </div>
      </div> : <SectionSkeleton variant="lines" rows={4} label="Loading drawer totals" />}

      <div className="space-y-1.5">
        <CashInput ref={input} id="shift-counted" value={cash} onChange={setCash} onEnter={submit} label="Cash counted in drawer" />
        {cash !== '' && <div className="flex justify-end"><DifferenceBadge difference={difference} /></div>}
      </div>

      {amount !== null && amount > 0 && <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">Hand cash to owner</p>
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted/40 p-1">
          {([['keep', 'Keep all'], ['all', 'Hand all'], ['custom', 'Part']] as const).map(([k, label]) =>
            <button key={k} type="button" onClick={() => setGive(k)}
              className={`h-8 rounded-md text-xs font-medium transition-colors ${give === k ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>{label}</button>)}
        </div>
        {give === 'custom' && <CashInput id="shift-to-owner" value={giveCash} onChange={setGiveCash} onEnter={submit} label="Amount handed to owner" />}
        {tooMuch
          ? <p className="text-xs text-red-600 dark:text-red-300">Can&apos;t hand over more than the counted cash.</p>
          : <div className="flex justify-between text-[13px]"><span className="text-muted-foreground">Left in drawer for next staff</span><span className="font-semibold tabular-nums">{rupees(amount - toOwner)}</span></div>}
      </div>}

      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted-foreground">{needsNote ? 'Explain the difference (required)' : 'Handover note (optional)'}</span>
        <Textarea rows={2} maxLength={500} value={note} onChange={e => setNote(e.target.value)} className="text-[13px]"
          placeholder={needsNote ? 'e.g. ₹100 given as change, not recorded' : 'Anything the next staff should know'} />
      </label>

      {error && <p role="alert" className={errorBox}>{error}</p>}
      </DrawerPanels>
    </DialogContent>
  </Dialog>;
}
