'use client';

import { releaseButtonClass } from "./live-session-actions";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";
import { confirmDialog } from "@/app/components/confirm-dialog";
import { LiveSessionDue } from './live-session-due';
import { LiveSessionTiming } from './live-session-timing';
import { Monitor, Power } from 'lucide-react';
import {useCallback, useEffect, useRef, useState} from 'react';
import {useAccess} from '@/app/context/AccessContext';
import {useTimeFormat} from '@/app/hooks/useTimeFormat';
import {useSocket} from '@/app/context/SocketContext';
import {cafeCall, rupees, CafeApiError} from '@/lib/cafe-api';
import { SectionSkeleton } from "@/components/ui/section-skeleton"

type Request = {id:string;parent_id:string;minutes:number;amount:number;expires_at:string;email_delivery?:{sent:boolean;error:string|null}};
type Session = {id:string;kind:string;state:string;gamer_name:string;console_number:number;console_name?:string|null;
  started_at:string|null;ends_at:string|null;payment_due:number;amount:number;minutes:number;continuation_request:Request|null};
type Snapshot = {items:Session[];requests:Request[]};

/** The station's own name, the same one the map and the kiosk show. */
const pcName=(s:Session)=>s.console_name||`PC ${s.console_number}`;

export default function QrLiveSessions({onCount,onLoadState,layout="cards",search="",showInitialLoading=true}:{onCount?:(count:number)=>void;onLoadState?:(state:'loading'|'ready'|'error')=>void;layout?:"cards"|"rows";search?:string;showInitialLoading?:boolean}) {
  const {selectedCafeId,activeStaff,can}=useAccess();
  const {time:showClock}=useTimeFormat();
  const {socket,isConnected}=useSocket();
  const [data,setData]=useState<Snapshot>({items:[],requests:[]});
  const [error,setError]=useState('');
  const [loadState,setLoadState]=useState<'loading'|'ready'|'error'>('loading');
  const [hasSnapshot,setHasSnapshot]=useState(false);
  const inFlight=useRef<{key:string;promise:Promise<void>}|null>(null);
  const [busy,setBusy]=useState(false);
  const [now,setNow]=useState(Date.now());
  const actionLock=useRef(false);
  const context=`${selectedCafeId}:${activeStaff?.id}`;
  const currentContext=useRef(context);currentContext.current=context;
  const prefix=`/${selectedCafeId}`;
  const refresh=useCallback(()=>{
    if(!selectedCafeId||!activeStaff)return Promise.resolve();
    const key=`${selectedCafeId}:${activeStaff.id}`;
    if(inFlight.current?.key===key)return inFlight.current.promise;
    const promise=(async()=>{
      try{
        const token=localStorage.getItem('rbac_access_token_v1')||'';
        const result=await cafeCall<Snapshot>(`/${selectedCafeId}/sessions/live?exclude_existing_bookings=1`,undefined,'GET',token);
        if(currentContext.current===key){setData(result);setError('');setHasSnapshot(true);setLoadState('ready');}
      }catch(e){
        if(currentContext.current===key){setLoadState('error');setError(e instanceof CafeApiError&&e.status===401?'Unlock your staff session again to refresh live sessions.':e instanceof CafeApiError&&e.status===403?'You do not have permission to view this cafe’s live sessions.':e instanceof Error&&/timeout|timed out|abort/i.test(e.message)?'The server took too long to respond.':'Live sessions could not be refreshed. Please retry.');}
        throw e;
      }finally{if(inFlight.current?.key===key)inFlight.current=null;}
    })();
    inFlight.current={key,promise};return promise;
  },[selectedCafeId,activeStaff?.id]);
  useEffect(()=>{setData({items:[],requests:[]});setError('');setHasSnapshot(false);setLoadState('loading');setBusy(false);},[context]);
  useEffect(()=>{onLoadState?.(loadState);},[loadState,onLoadState]);
  useEffect(()=>{
    const update=()=>{void refresh().catch(()=>{});};
    update();const poll=setInterval(update,15000);
    const tick=setInterval(()=>setNow(Date.now()),1000);
    const changed=(payload:{vendor_id?:number})=>{if(payload.vendor_id===Number(selectedCafeId))update();};
    socket?.on('cafe_session_updated',changed);socket?.on('session.updated',changed);socket?.on('connect',update);
    return()=>{clearInterval(poll);clearInterval(tick);socket?.off('cafe_session_updated',changed);socket?.off('session.updated',changed);socket?.off('connect',update);};
  },[refresh,socket,isConnected,context,selectedCafeId]);
  useEffect(()=>{onCount?.(data.items.filter(s=>s.kind!=='existing_booking'&&`${s.gamer_name} ${pcName(s)}`.toLowerCase().includes(search.trim().toLowerCase())).length);},[data,onCount,search]);
  async function action(path:string,body:unknown,confirmation?:string) {
    if(actionLock.current||(confirmation&&!await confirmDialog(confirmation)))return;
    const key=currentContext.current;const token=localStorage.getItem('rbac_access_token_v1')||'';
    actionLock.current=true;setBusy(true);setError('');
    try {await cafeCall(path,body,'POST',token);if(currentContext.current===key)await refresh();}
    catch(e){if(currentContext.current===key)setError(e instanceof Error?e.message:'Request failed');}
    finally{actionLock.current=false;if(currentContext.current===key)setBusy(false);}
  }
  if(!activeStaff||!selectedCafeId)return null;
  const sessions=data.items.filter(s=>s.kind!=='existing_booking'&&`${s.gamer_name} ${pcName(s)}`.toLowerCase().includes(search.trim().toLowerCase()));
  if(!sessions.length&&!error&&loadState==='ready')return null;
  const showLoading = showInitialLoading && loadState === 'loading' && !hasSnapshot;
  const notice=<>{showLoading&&<SectionSkeleton variant="list" rows={3} label="Loading live sessions"/>}{error&&<div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3"><div className="min-w-0 flex-1 basis-64"><p className="text-sm font-medium">{error}</p><p className="mt-1 text-xs text-muted-foreground">{hasSnapshot?'Showing the last received sessions. Live status may have changed.':'Session availability is unknown until the connection recovers.'}</p></div><button type="button" className="shrink-0 rounded-md border px-3 py-2 text-xs" onClick={()=>void refresh().catch(()=>{})}>Retry</button></div>}
    {data.requests.length>0&&<p className="text-xs text-amber-300">{data.requests.length} continuation request(s) awaiting owner approval.</p>}
    {activeStaff.role==='owner'&&data.requests.some(r=>r.email_delivery?.error)&&<p className="text-xs text-amber-300">Owner email delivery is pending. Review requests here.</p>}</>;
  return <>
    {(error||data.requests.length>0||showLoading)&&(layout==='rows'?<tr><td colSpan={6} className="live-session-notice px-4 py-2">{notice}</td></tr>:<div>{notice}</div>)}

      {sessions.map(s=>{
        const remaining=s.ends_at?Math.max(0,Math.ceil((Date.parse(s.ends_at)-now)/1000)):0;
        const request=s.continuation_request;
        const playing=s.state==='active';
        const start = s.started_at ? Date.parse(s.started_at) : NaN;
        const elapsed = Number.isFinite(start) ? Math.max(0, Math.floor((now-start)/1000)) : 0;
        const progress = s.minutes>0 ? elapsed/(s.minutes*60)*100 : 0;
        const scheduleTime = (value:string|null) => value ? showClock(new Date(value)) : 'Starting…';
        const cells=<>
          <td className="px-3 py-3 md:px-4"><div className="flex items-center gap-2"><div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-xs font-semibold text-emerald-300">{(s.gamer_name||'Guest').slice(0,2).toUpperCase()}</div><div><p className="live-session-customer-name text-sm font-semibold text-primary">{s.gamer_name}</p><span className="text-xs text-muted-foreground">Self QR · {s.kind==='owner_credit'?'Owner-approved':'Cafe wallet'}</span></div></div></td>
          <td className="px-3 py-3 md:px-4"><div className="flex items-center gap-2 text-sm"><Monitor className="h-4 w-4 text-primary"/>{pcName(s)}</div></td>
          <td className="px-3 py-3 md:px-4"><span className="whitespace-nowrap text-sm">{scheduleTime(s.started_at)} – {scheduleTime(s.ends_at)}</span></td>
          <td className="px-3 py-3 md:px-4">{s.state==='reserved'?<span className="text-xs text-muted-foreground">—</span>:<LiveSessionTiming elapsed={elapsed} remaining={remaining} progress={progress} overtime={playing&&remaining===0}/>}</td>
          <td className="px-3 py-3 md:px-4"><LiveSessionDue starting={s.state==='reserved'} overtime={s.ends_at ? Math.max(0, Math.floor((now-Date.parse(s.ends_at))/1000)) : 0}/></td>
          <td className="px-3 py-3 md:px-4 text-xs">
          {request&&<div className="mt-2 border-t pt-2"><p>Request: {request.minutes} min · {rupees(request.amount)} payable after play</p><p>Expires {showClock(new Date(request.expires_at))}</p>
            {activeStaff.role==='owner'?<div className="mt-1 flex gap-2">
              <button className="rounded border px-2 py-1 disabled:opacity-40" disabled={busy||remaining>0||Date.parse(request.expires_at)<=now}
                onClick={()=>action(`${prefix}/continuations/${request.id}/decision`,{decision:'approve',expected_amount:request.amount},`Approve ${request.minutes} minutes for ${rupees(request.amount)}, payable after play?`)}>Approve {remaining>0?'after timer ends':''}</button>
              <button className="rounded border px-2 py-1 disabled:opacity-40" disabled={busy}
                onClick={()=>action(`${prefix}/continuations/${request.id}/decision`,{decision:'reject'})}>Reject</button>
            </div>:<p>Owner approval required</p>}</div>}
          {['active','reserved'].includes(s.state)&&(activeStaff.role==='owner'||can('booking.manage'))&&<button
            className={releaseButtonClass} disabled={busy}
            onClick={()=>action(`${prefix}/sessions/${s.id}/end`,{},'Release this session? Accrued overtime remains payable.')}><Power className="h-3 w-3"/>Release</button>}
          {s.state==='completed'&&s.payment_due>0&&can('wallet.topup')&&<div className="mt-2 flex gap-2">{['cash','cafe_upi'].map(method=><button key={method}
            className="rounded border px-2 py-1 disabled:opacity-40" disabled={busy}
            onClick={()=>action(`${prefix}/sessions/${s.id}/settle`,{method,expected_amount:s.payment_due,idempotency_key:`session-settle-${s.id}-${method}`},`Confirm ${rupees(s.payment_due)} has actually been received via ${method==='cash'?'cash':'cafe UPI'}?`)}>Received {method==='cash'?'cash':'UPI'}</button>)}</div>}
          </td>
        </>;
        return layout==='rows'?<tr key={s.id} className="dashboard-module-row live-session-row">{cells}</tr>:<div key={s.id} className="mb-2 overflow-auto rounded-lg border p-2"><table className="w-full"><tbody><tr className="flex flex-wrap [&>td]:px-2 [&>td]:py-1.5">{cells}</tr></tbody></table></div>;
      })}
  </>;
}
