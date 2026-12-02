'use client';
import {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react';
import {useAccess} from './AccessContext';
import {useSocket} from './SocketContext';
import {cafeCall, CurrentShift, Shift} from '@/lib/cafe-api';
import {ShiftGate} from '@/app/components/shift/shift-gate';
import {ShiftEndDialog} from '@/app/components/shift/shift-end-dialog';

/**
 * The cash drawer has one open shift per cafe. Staff start it when they begin
 * using the dashboard and end it (count the cash) before switching user or
 * logging out. Every desk payment is attributed to the open shift.
 */
type ShiftState = {
  enabled: boolean;
  loading: boolean;
  current: CurrentShift | null;
  /** The cafe's open drawer shift, whoever started it. */
  openShift: Shift | null;
  /** True when the active staff member owns the open shift. */
  onShift: boolean;
  refresh: () => Promise<void>;
  start: (openingCash: number, openingNote?: string, handover?: {counted_cash: number; note?: string}) => Promise<Shift>;
  end: (countedCash: number, note?: string) => Promise<Shift>;
  /** Show the start / take-over screen again (e.g. after "Not now"). */
  openStart: () => void;
  /** Open the end-of-shift count. `after` runs once the shift is closed. */
  openEnd: (after?: () => void) => void;
  /** End my shift first (if I have one), then run `next` — for switch user and logout. */
  beforeLeaving: (next: () => void) => void;
};

const noop = async () => { throw new Error('Shifts are not available here'); };
const ShiftContext = createContext<ShiftState>({
  enabled: false, loading: false, current: null, openShift: null, onShift: false,
  refresh: async () => {}, start: noop, end: noop, openStart: () => {}, openEnd: () => {}, beforeLeaving: next => next(),
});

export const useShift = () => useContext(ShiftContext);
export const SWITCH_USER_EVENT = 'hash:switch-user';
export const requestSwitchUser = () => window.dispatchEvent(new CustomEvent(SWITCH_USER_EVENT));
const DISMISS_KEY = 'hash_shift_gate_skipped_v1';

export function ShiftProvider({children, active = true}: {children: React.ReactNode; active?: boolean}) {
  const {selectedCafeId, activeStaff, can} = useAccess();
  const {socket} = useSocket();
  const handlesDesk = can('wallet.topup') || can('booking.manage') || can('gaming.manage');
  const enabled = Boolean(active && selectedCafeId && activeStaff && handlesDesk);
  const context = `${selectedCafeId}:${activeStaff?.id}`;
  const contextRef = useRef(context);
  contextRef.current = context;
  const [current, setCurrent] = useState<CurrentShift | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadedFor, setLoadedFor] = useState('');
  const [skipped, setSkipped] = useState<string>(() => (typeof window === 'undefined' ? '' : sessionStorage.getItem(DISMISS_KEY) || ''));
  const [ending, setEnding] = useState<Shift | null>(null);
  const endOpen = ending !== null;
  const afterEnd = useRef<(() => void) | null>(null);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    const requestedFor = context;
    setLoading(true);
    try {
      const result = await cafeCall<CurrentShift>(`/${selectedCafeId}/shifts/current`);
      if (contextRef.current === requestedFor) { setCurrent(result); setLoadedFor(requestedFor); }
    } finally {
      if (contextRef.current === requestedFor) setLoading(false);
    }
  }, [enabled, context, selectedCafeId]);

  useEffect(() => {
    setCurrent(null); setLoadedFor(''); setEnding(null); afterEnd.current = null;
    if (!enabled) return;
    void refresh().catch(() => {});
  }, [enabled, context]);

  useEffect(() => {
    if (!enabled) return;
    const reload = () => { if (document.visibilityState === 'visible') void refresh().catch(() => {}); };
    const timer = window.setInterval(reload, endOpen ? 15000 : 60000);
    window.addEventListener('focus', reload);
    window.addEventListener('cafe-desk-updated', reload);
    socket?.on('shift.updated', reload);
    socket?.on('session.updated', reload);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', reload);
      window.removeEventListener('cafe-desk-updated', reload);
      socket?.off('shift.updated', reload);
      socket?.off('session.updated', reload);
    };
  }, [enabled, refresh, socket, endOpen]);

  const announce = () => window.dispatchEvent(new CustomEvent('cafe-desk-updated', {detail: {source: 'shift'}}));

  const start = useCallback(async (openingCash: number, openingNote?: string, handover?: {counted_cash: number; note?: string}) => {
    const row = await cafeCall<Shift>(`/${selectedCafeId}/shifts/open`, {
      opening_cash: openingCash, ...(openingNote ? {opening_note: openingNote} : {}), ...(handover ? {handover} : {}),
    });
    await refresh().catch(() => {});
    announce();
    return row;
  }, [selectedCafeId, refresh]);

  const end = useCallback(async (countedCash: number, note?: string) => {
    const open = current?.shift;
    if (!open) throw new Error('There is no open shift to end');
    const row = await cafeCall<Shift>(`/${selectedCafeId}/shifts/${open.id}/close`, {counted_cash: countedCash, ...(note ? {note} : {})});
    await refresh().catch(() => {});
    announce();
    return row;
  }, [selectedCafeId, current?.shift?.id, refresh]);

  const openStart = useCallback(() => {
    sessionStorage.removeItem(DISMISS_KEY); setSkipped('');
    void refresh().catch(() => {});
  }, [refresh]);

  const openEnd = useCallback((after?: () => void) => {
    const open = current?.shift;
    if (!open) { after?.(); return; }
    afterEnd.current = after || null;
    setEnding(open);
    void refresh().catch(() => {});
  }, [refresh, current?.shift]);

  const onShift = Boolean(current?.mine && current.shift);
  const beforeLeaving = useCallback((next: () => void) => {
    if (enabled && onShift) openEnd(next); else next();
  }, [enabled, onShift, openEnd]);

  const skip = () => { sessionStorage.setItem(DISMISS_KEY, context); setSkipped(context); };
  const canSkip = activeStaff?.role === 'owner' || activeStaff?.role === 'manager';
  const showGate = enabled && loadedFor === context && !!current && !onShift && !endOpen && skipped !== context;

  const value = useMemo<ShiftState>(() => ({
    enabled, loading, current, openShift: current?.shift ?? null, onShift, refresh, start, end, openStart, openEnd, beforeLeaving,
  }), [enabled, loading, current, onShift, refresh, start, end, openStart, openEnd, beforeLeaving]);

  return <ShiftContext.Provider value={value}>
    {children}
    {showGate && <ShiftGate current={current!} staffName={activeStaff?.name || 'Staff'} canSkip={canSkip} onSkip={skip} />}
    {enabled && ending && <ShiftEndDialog
      shift={current?.shift?.id === ending.id ? current.shift : ending}
      byOther={ending.actor_id !== activeStaff?.id}
      onClose={() => { afterEnd.current = null; setEnding(null); }}
      onEnded={() => { const next = afterEnd.current; afterEnd.current = null; setEnding(null); next?.(); }}
      continueLabel={afterEnd.current ? 'Continue' : undefined}
    />}
  </ShiftContext.Provider>;
}
