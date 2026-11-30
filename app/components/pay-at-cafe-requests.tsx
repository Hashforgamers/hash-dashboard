'use client';
// Pay at Cafe requests on the Overview rail: every pending request in one compact list,
// newest first, each with its own Accept / Decline. Same API calls, payloads and socket
// events as before (HFG-frontend / kiosk compatible).
import {useCallback, useEffect, useRef, useState} from 'react';
import {Check, Loader2, RefreshCw, Wallet, X} from 'lucide-react';
import {cn} from '@/lib/utils';
import {useAccess} from '@/app/context/AccessContext';
import {useSocket} from '@/app/context/SocketContext';
import {useStationLabels} from '@/app/hooks/useStationLabels';
import {BOOKING_URL} from '@/src/config/env';
import {creditAuthHeaders} from '@/lib/credit-auth';
import {newestFirst, requestDisplayName, waitingLabel, whenLabel} from '@/lib/pay-at-cafe';
import {FRESH_ROW, useFreshKeys} from '@/app/components/dashboard/rail-card';

export type PayAtCafeRequest = {
  bookingId:number; vendorId?:number; batch_id?:string; username?:string; game_username?:string|null; emitted_at?:string;
  consoleType?:string; game?:{game_name?:string}; game_id?:number; date?:string; time?:string;
  total_amount?:number; slot_count?:number; slot_price?:{single_slot_price?:number};
  customer_phone?:string|null; customer_email?:string|null; assigned_console_ids?:number[];
  start_time_24?:string|null; end_time_24?:string|null;
};
export function uniqueCafeRequests(rows:PayAtCafeRequest[], vendorId:number):PayAtCafeRequest[]{
  const seen=new Set<string>();
  return rows.filter(row=>{
    if(!Number.isFinite(Number(row.bookingId)) || Number(row.bookingId)<=0 || (row.vendorId!=null&&Number(row.vendorId)!==vendorId))return false;
    const key=row.batch_id?`batch:${row.batch_id}`:`booking:${row.bookingId}`;
    if(seen.has(key))return false;seen.add(key);return true;
  });
}
const keyOf=(row:PayAtCafeRequest)=>row.batch_id?`batch:${row.batch_id}`:`booking:${row.bookingId}`;

export default function PayAtCafeRequests({vendorId,onCount,onDetails}:{vendorId:number|null;onCount?:(count:number)=>void;onDetails?:(row:PayAtCafeRequest,label:{name:string;station:string})=>void}){
  const {activeStaff,can}=useAccess();
  const {socket,isConnected}=useSocket();
  const {labelFor}=useStationLabels();
  const [requests,setRequests]=useState<PayAtCafeRequest[]>([]);
  const [loading,setLoading]=useState(true);
  const [refreshing,setRefreshing]=useState(false);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState<Record<string,'accept'|'reject'>>({});
  const [rowErrors,setRowErrors]=useState<Record<string,string>>({});
  const [leaving,setLeaving]=useState<Record<string,boolean>>({});
  const [now,setNow]=useState(()=>Date.now());
  const [below,setBelow]=useState(0);
  const list=useRef<HTMLUListElement|null>(null);
  const controller=useRef<AbortController|null>(null);
  const locks=useRef(new Set<string>());
  const context=useRef('');
  context.current=`${vendorId}:${activeStaff?.id}`;
  const refresh=useCallback(async()=>{
    if(!vendorId||!activeStaff)return;
    const key=`${vendorId}:${activeStaff.id}`;
    controller.current?.abort();const request=new AbortController();controller.current=request;
    setRefreshing(true);
    try{
      const response=await fetch(`${BOOKING_URL}/api/pay-at-cafe/pending/${vendorId}`,{headers:creditAuthHeaders(),signal:request.signal,cache:'no-store'});
      const data=await response.json();
      if(!response.ok||!data.success||!Array.isArray(data.notifications))throw new Error(data.message||'Unable to load requests. Retry to get the latest status.');
      if(request.signal.aborted||context.current!==key)return;
      setRequests(newestFirst(uniqueCafeRequests(data.notifications,Number(vendorId))));setError('');setNow(Date.now());
    }catch(e){if(!request.signal.aborted&&context.current===key)setError(e instanceof Error?e.message:'Unable to load requests');}
    finally{if(!request.signal.aborted&&context.current===key){setLoading(false);setRefreshing(false);}}
  },[vendorId,activeStaff?.id]);
  useEffect(()=>{
    context.current=`${vendorId}:${activeStaff?.id}`;
    setRequests([]);setLoading(true);setError('');setRowErrors({});
    if(!vendorId||!activeStaff){setLoading(false);return;}
    const update=()=>void refresh();update();
    const events=['connect','booking','pay_at_cafe_accepted','pay_at_cafe_rejected','booking_payment_update'];
    events.forEach(event=>socket?.on(event,update));
    const timer=setInterval(update,15000);
    const clock=setInterval(()=>setNow(Date.now()),30000);
    window.addEventListener('refresh-dashboard',update);
    return()=>{context.current='';controller.current?.abort();clearInterval(timer);clearInterval(clock);events.forEach(event=>socket?.off(event,update));window.removeEventListener('refresh-dashboard',update);};
  },[refresh,socket,vendorId,activeStaff?.id]);
  const countRef=useRef(onCount);countRef.current=onCount;
  const visibleCount=requests.filter(r=>!leaving[keyOf(r)]).length;
  useEffect(()=>{countRef.current?.(visibleCount)},[visibleCount]);
  const allowed=can('booking.manage');

  async function decide(row:PayAtCafeRequest,decision:'accept'|'reject'){
    const k=keyOf(row);
    if(!vendorId||!allowed||locks.current.has(k))return;
    const ctx=context.current;
    locks.current.add(k);setBusy(b=>({...b,[k]:decision}));setRowErrors(e=>{const n={...e};delete n[k];return n;});
    try{
      const response=await fetch(`${BOOKING_URL}/api/pay-at-cafe/${decision}`,{method:'POST',headers:creditAuthHeaders(),body:JSON.stringify({booking_id:row.bookingId,vendor_id:vendorId,action_source:'manual_dashboard',...(decision==='reject'?{rejection_reason:'Rejected by vendor'}:{})})});
      const result=await response.json();
      if(!response.ok||!result.success)throw new Error(result.message||`Unable to ${decision==='accept'?'accept':'decline'} this request. Refresh and retry.`);
      if(context.current!==ctx)return;
      // Row slides out, then leaves the list; counts update at once.
      setLeaving(l=>({...l,[k]:true}));
      setTimeout(()=>{setRequests(p=>p.filter(item=>keyOf(item)!==k));setLeaving(l=>{const n={...l};delete n[k];return n;});},220);
      window.dispatchEvent(new CustomEvent('pay-at-cafe-requests-updated'));
      window.dispatchEvent(new CustomEvent('refresh-dashboard'));
      await refresh();
    }catch(e){if(context.current===ctx)setRowErrors(errs=>({...errs,[k]:e instanceof Error?e.message:'Unable to update request'}));}
    finally{locks.current.delete(k);setBusy(b=>{const n={...b};delete n[k];return n;});}
  }

  const fresh=useFreshKeys(requests.map(keyOf));
  // Rows still below the visible part of the list: the card keeps its size and scrolls.
  const measure=()=>{const el=list.current;if(!el){setBelow(0);return;}const edge=el.scrollTop+el.clientHeight;setBelow(Array.from(el.children).filter(li=>(li as HTMLElement).offsetTop+8>=edge).length);};
  useEffect(()=>{measure();if(typeof window==='undefined')return;window.addEventListener('resize',measure);return()=>window.removeEventListener('resize',measure);},[requests.length,loading]);
  return <section className="rail-card gaming-panel flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border p-3" aria-label="Pay at Cafe requests">
    <header className="mb-2 flex shrink-0 items-center gap-2 px-1">
      <Wallet className="h-4 w-4 text-muted-foreground"/>
      <h2 className="t-section-title text-foreground">Pay at Cafe</h2>
      {visibleCount>0&&<span className="dash-chip rounded-full bg-amber-500/15 text-amber-300">{visibleCount}</span>}
      <span className="ml-auto flex items-center gap-2">
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><i className={cn('h-1.5 w-1.5 rounded-full',isConnected?'bg-emerald-400':'bg-muted-foreground')}/>{isConnected?'Live':'Auto-refresh'}</span>
        <button type="button" title="Refresh requests" aria-label="Refresh payment requests" disabled={refreshing} onClick={()=>void refresh()}
          className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-muted/60 hover:text-foreground disabled:opacity-40"><RefreshCw className={cn('h-3.5 w-3.5',refreshing&&'animate-spin')}/></button>
      </span>
    </header>
    {error&&<p role="alert" className="mx-1 mb-1 text-xs text-red-300">{error} <button type="button" className="font-semibold underline" onClick={()=>void refresh()}>Retry</button></p>}
    {loading?<p className="m-auto flex items-center gap-2 px-2 py-3 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin"/>Loading requests…</p>
    :requests.length===0?(!error&&<p className="m-auto px-2 py-3 text-center text-xs text-muted-foreground">No pending requests</p>)
    :<div className="relative flex min-h-0 flex-1 flex-col">
      <ul ref={list} onScroll={measure} className="min-h-0 flex-1 divide-y divide-white/[0.07] overflow-y-auto overscroll-contain" aria-label="Pending requests">
        {requests.map(row=>{
          const k=keyOf(row);
          const name=requestDisplayName(row.username,row.customer_phone,row.game_username);
          const ids=row.assigned_console_ids||[];
          const station=ids.length?ids.map(id=>labelFor(id,'')).filter(Boolean).join(', ')||'Station set':'Auto-assign';
          const type=row.game?.game_name||(row.consoleType&&!/^Console-/.test(row.consoleType)?row.consoleType:'')||'Session';
          const wait=waitingLabel(row.emitted_at,now);
          const amount=Number(row.total_amount??row.slot_price?.single_slot_price??0);
          const doing=busy[k];
          return <li key={k} className={cn('rounded-lg py-1 transition-all duration-200',fresh.has(k)&&FRESH_ROW,leaving[k]&&'pointer-events-none -translate-x-3 opacity-0')}>
            <div className="flex items-start gap-2 rounded-lg px-2 pt-1.5 hover:bg-muted/40">
              <button type="button" onClick={()=>onDetails?.(row,{name,station:ids.length?station:''})} disabled={!onDetails}
                className="min-w-0 flex-1 text-left disabled:cursor-default" title={onDetails?'Open booking details':undefined}>
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-medium text-foreground">{name}</span>
                  <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">₹{amount.toLocaleString('en-IN')}</span>
                </span>
                <span className="mt-0.5 block truncate text-xs text-muted-foreground">{type} · <span className={ids.length?'font-medium text-foreground':''}>{station}</span>{Number(row.slot_count)>1?` · ${row.slot_count} slots`:''}</span>
                <span className="mt-0.5 block truncate text-xs tabular-nums text-muted-foreground">{whenLabel(row,now)}</span>
              </button>
            </div>
            {allowed?<div className="flex items-center justify-end gap-1.5 px-2 pb-1.5 pt-1">
              {wait&&<span className={cn('mr-auto text-xs tabular-nums text-muted-foreground',wait.stale&&'font-medium text-amber-300')}>{wait.text}</span>}
              <button type="button" disabled={!!doing} onClick={()=>void decide(row,'reject')}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-red-500/40 px-2.5 text-xs font-semibold text-red-300 hover:bg-red-500/10 disabled:opacity-50">{doing==='reject'?<Loader2 className="h-3 w-3 animate-spin"/>:<X className="h-3 w-3"/>}Decline</button>
              <button type="button" disabled={!!doing} onClick={()=>void decide(row,'accept')}
                className="inline-flex h-7 items-center gap-1 rounded-md bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50">{doing==='accept'?<Loader2 className="h-3 w-3 animate-spin"/>:<Check className="h-3 w-3"/>}Accept</button>
            </div>:<p className="flex justify-between px-2 pb-1.5 pt-1 text-xs text-muted-foreground"><span className={cn(wait?.stale&&'text-amber-300')}>{wait?.text}</span>Manager approval required</p>}
            {rowErrors[k]&&<p role="alert" className="mx-2 mb-2 rounded-md bg-red-500/10 px-2 py-1 text-xs text-red-300">{rowErrors[k]}</p>}
          </li>;
        })}
      </ul>
      {below>0&&<p className="pointer-events-none shrink-0 border-t border-white/[0.07] px-2 pt-1.5 text-center text-xs text-muted-foreground">+{below} more · scroll the list</p>}
    </div>}
  </section>;
}
