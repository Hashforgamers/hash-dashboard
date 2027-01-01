'use client';
import {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react';
import {useAccess} from './AccessContext';
import {useSocket} from './SocketContext';
import {cafeCall, CurrentShift, Shift} from '@/lib/cafe-api';
import {ShiftGate} from '@/app/components/shift/shift-gate';
import {ShiftEndDialog} from '@/app/components/shift/shift-end-dialog';
import {CashDropDialog} from '@/app/components/shift/cash-drop-dialog';
import {VIEW_ONLY_BLOCKED_EVENT, setViewOnly} from '@/lib/view-only';
import {SHIFT_REQUIRED_EVENT, noteShiftRequired} from '@/lib/shift-events';
import axios from 'axios';
import {toast} from 'sonner';
import {DEMO_MODE} from '@/lib/demo';
import {demoCloseShift, demoCurrentShift, demoDropCash, demoOpenShift, demoShiftOpen} from '@/lib/demo-shift';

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
  /** True while an owner or manager is only watching: every change is refused (lib/view-only). */
  viewOnly: boolean;
  refresh: () => Promise<void>;
  start: (openingCash: number, openingNote?: string, handover?: {counted_cash: number; note?: string}) => Promise<Shift>;
  end: (countedCash: number, note?: string, cashToOwner?: number) => Promise<Shift>;
  /** Hand cash from the open drawer to the owner mid-shift. */
  dropCash: (amount: number, receivedBy?: string, note?: string) => Promise<Shift>;
  openCashDrop: () => void;
  /** Show the start / take-over screen again (e.g. after "Not now"). */
  openStart: () => void;
  /** Open the end-of-shift count. `after` runs once the shift is closed. */
  openEnd: (after?: () => void) => void;
  /** End my shift first (if I have one), then run `next` — for switch user and logout.
   *  `canKeepOpen` also offers to go on without ending it, so an owner can look in on this PC. */
  beforeLeaving: (next: () => void, canKeepOpen?: boolean) => void;
};

const noop = async () => { throw new Error('Shifts are not available here'); };
const ShiftContext = createContext<ShiftState>({
  enabled: false, loading: false, current: null, openShift: null, onShift: false, viewOnly: false,
  refresh: async () => {}, start: noop, end: noop, dropCash: noop, openCashDrop: () => {}, openStart: () => {}, openEnd: () => {}, beforeLeaving: next => next(),
});

export const useShift = () => useContext(ShiftContext);
export const SWITCH_USER_EVENT = 'hash:switch-user';
export const SWITCH_USER_STATE_EVENT = 'hash:switch-user-state';
export const requestSwitchUser = () => window.dispatchEvent(new CustomEvent(SWITCH_USER_EVENT));
const DISMISS_KEY = 'hash_shift_gate_skipped_v1';
const VIEW_KEY = 'hash_view_only_v1';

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
  const [viewing, setViewing] = useState<string>(() => (typeof window === 'undefined' ? '' : sessionStorage.getItem(VIEW_KEY) || ''));
  const [ending, setEnding] = useState<Shift | null>(null);
  const endOpen = ending !== null;
  const afterEnd = useRef<(() => void) | null>(null);
  const [keepOpenOffered, setKeepOpenOffered] = useState(false);
  // Demo mode keeps the shift in this tab; the backend never sees demo writes.
  const demoActor = activeStaff ? {id: activeStaff.id, name: activeStaff.name, role: activeStaff.role} : null;

  const refresh = useCallback(async () => {
    if (!enabled) return;
    const requestedFor = context;
    setLoading(true);
    try {
      const result = DEMO_MODE && demoActor
        ? demoCurrentShift(selectedCafeId!, demoActor)
        : await cafeCall<CurrentShift>(`/${selectedCafeId}/shifts/current`);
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
    socket?.on('booking_payment_update', reload); // paid, or corrected with Edit payment
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', reload);
      window.removeEventListener('cafe-desk-updated', reload);
      socket?.off('shift.updated', reload);
      socket?.off('session.updated', reload);
      socket?.off('booking_payment_update', reload);
    };
  }, [enabled, refresh, socket, endOpen]);

  // Any backend that refuses cash for lack of a shift opens the Start shift screen.
  const openStartRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (!enabled) return;
    let last = 0;
    const required = (event: Event) => {
      if (DEMO_MODE && demoShiftOpen(selectedCafeId)) return; // the demo shift is open in this tab
      if (Date.now() - last < 2000) return; // one prompt even if several clients report the same refusal
      last = Date.now();
      toast.error((event as CustomEvent).detail?.message || 'Start a shift before taking cash.');
      openStartRef.current();
    };
    window.addEventListener(SHIFT_REQUIRED_EVENT, required);
    const interceptor = axios.interceptors.response.use(undefined, error => { noteShiftRequired(error?.response?.data); return Promise.reject(error); });
    // Older screens call fetch directly; watch their 409s too without touching the response they read.
    const originalFetch = window.fetch;
    const watchedFetch: typeof window.fetch = async (...args) => {
      const response = await originalFetch(...args);
      if (response.status === 409) response.clone().json().then(noteShiftRequired).catch(() => {});
      return response;
    };
    window.fetch = watchedFetch;
    return () => {
      window.removeEventListener(SHIFT_REQUIRED_EVENT, required);
      axios.interceptors.response.eject(interceptor);
      if (window.fetch === watchedFetch) window.fetch = originalFetch;
    };
  }, [enabled, selectedCafeId]);

  const announce = () => window.dispatchEvent(new CustomEvent('cafe-desk-updated', {detail: {source: 'shift'}}));

  const start = useCallback(async (openingCash: number, openingNote?: string, handover?: {counted_cash: number; note?: string}) => {
    const row = DEMO_MODE && demoActor
      ? demoOpenShift(selectedCafeId!, demoActor, openingCash, openingNote, handover)
      : await cafeCall<Shift>(`/${selectedCafeId}/shifts/open`, {
      opening_cash: openingCash, ...(openingNote ? {opening_note: openingNote} : {}), ...(handover ? {handover} : {}),
    });
    await refresh().catch(() => {});
    announce();
    return row;
  }, [selectedCafeId, refresh]);

  const end = useCallback(async (countedCash: number, note?: string, cashToOwner?: number) => {
    const open = current?.shift;
    if (!open) throw new Error('There is no open shift to end');
    const row = DEMO_MODE && demoActor
      ? demoCloseShift(selectedCafeId!, demoActor, countedCash, note, cashToOwner)
      : await cafeCall<Shift>(`/${selectedCafeId}/shifts/${open.id}/close`, {
      counted_cash: countedCash, ...(note ? {note} : {}), ...(cashToOwner ? {cash_to_owner: cashToOwner} : {}),
    });
    await refresh().catch(() => {});
    announce();
    return row;
  }, [selectedCafeId, current?.shift?.id, refresh]);

  const dropCash = useCallback(async (amount: number, receivedBy?: string, note?: string) => {
    const open = current?.shift;
    if (!open) throw new Error('There is no open shift');
    const row = DEMO_MODE && demoActor
      ? demoDropCash(selectedCafeId!, demoActor, amount, receivedBy, note)
      : await cafeCall<Shift>(`/${selectedCafeId}/shifts/${open.id}/cash-drops`, {
      amount, ...(receivedBy ? {received_by: receivedBy} : {}), ...(note ? {note} : {}),
    });
    await refresh().catch(() => {});
    announce();
    return row;
  }, [selectedCafeId, current?.shift?.id, refresh]);
  const [dropOpen, setDropOpen] = useState(false);
  const openCashDrop = useCallback(() => setDropOpen(true), []);

  const openStart = useCallback(() => {
    sessionStorage.removeItem(DISMISS_KEY); setSkipped('');
    sessionStorage.removeItem(VIEW_KEY); setViewing('');
    void refresh().catch(() => {});
  }, [refresh]);

  const openEnd = useCallback((after?: () => void, canKeepOpen = false) => {
    const open = current?.shift;
    if (!open) { after?.(); return; }
    setKeepOpenOffered(canKeepOpen);
    afterEnd.current = after || null;
    setEnding(open);
    void refresh().catch(() => {});
  }, [refresh, current?.shift]);

  openStartRef.current = openStart;
  const onShift = Boolean(current?.mine && current.shift);
  const beforeLeaving = useCallback((next: () => void, canKeepOpen = false) => {
    if (enabled && onShift) openEnd(next, canKeepOpen); else next();
  }, [enabled, onShift, openEnd]);

  const skip = () => { sessionStorage.setItem(DISMISS_KEY, context); setSkipped(context); };
  const view = () => { sessionStorage.setItem(VIEW_KEY, context); setViewing(context); };
  const canSkip = activeStaff?.role === 'owner' || activeStaff?.role === 'manager';
  // Tied to this cafe and person: switching user or cafe ends it. Own shift open means they are working.
  const viewOnly = enabled && canSkip && viewing === context && !onShift;
  useEffect(() => { setViewOnly(viewOnly); return () => setViewOnly(false); }, [viewOnly]);
  useEffect(() => {
    if (!viewOnly) return;
    const blocked = () => toast.warning('View only: nothing was changed', {id: 'view-only', description: 'Choose Make changes at the top first.'});
    window.addEventListener(VIEW_ONLY_BLOCKED_EVENT, blocked);
    return () => window.removeEventListener(VIEW_ONLY_BLOCKED_EVENT, blocked);
  }, [viewOnly]);
  // While the PIN dialog is open the gate steps aside; it comes back for whoever is active after it closes.
  const [switching, setSwitching] = useState(false);
  useEffect(() => {
    const onState = (event: Event) => setSwitching(Boolean((event as CustomEvent).detail?.open));
    window.addEventListener(SWITCH_USER_STATE_EVENT, onState);
    return () => window.removeEventListener(SWITCH_USER_STATE_EVENT, onState);
  }, []);
  const showGate = enabled && loadedFor === context && !!current && !onShift && !endOpen && !switching && !viewOnly && skipped !== context;

  const value = useMemo<ShiftState>(() => ({
    enabled, loading, current, openShift: current?.shift ?? null, onShift, viewOnly, refresh, start, end, dropCash, openCashDrop, openStart, openEnd, beforeLeaving,
  }), [enabled, loading, current, onShift, viewOnly, refresh, start, end, dropCash, openCashDrop, openStart, openEnd, beforeLeaving]);

  return <ShiftContext.Provider value={value}>
    {children}
    {showGate && <ShiftGate vendorId={selectedCafeId!} current={current!} staffName={activeStaff?.name || 'Staff'} canSkip={canSkip} onSkip={skip} onView={view} />}
    {enabled && ending && <ShiftEndDialog
      vendorId={selectedCafeId!}
      shift={current?.shift?.id === ending.id ? current.shift : ending}
      byOther={ending.actor_id !== activeStaff?.id}
      onClose={() => { afterEnd.current = null; setEnding(null); }}
      onEnded={() => { const next = afterEnd.current; afterEnd.current = null; setEnding(null); next?.(); }}
      onKeepOpen={afterEnd.current && keepOpenOffered ? () => { const next = afterEnd.current; afterEnd.current = null; setEnding(null); next?.(); } : undefined}
      continueLabel={afterEnd.current ? 'Continue' : undefined}
    />}
    {enabled && dropOpen && current?.shift && <CashDropDialog shift={current.shift} onClose={() => setDropOpen(false)} />}
  </ShiftContext.Provider>;
}
