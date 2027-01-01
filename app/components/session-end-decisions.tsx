'use client';
/**
 * Staff decide when a PC or PS TV session ends.
 *
 * The server (hfg-dashboard session_end_decision.py) alerts 5 min before a PC
 * booking's paid time runs out and, with no decision, holds the PC open. This
 * shows one card per PC until staff choose Extend (pay at desk), End now, or
 * push the next booked gamer back (a strike against the cafe; Hash sets the
 * limit). PCs need the hold turned on in Settings. TVs have their own switch under
 * PS TV > TV settings; without it they lock at the paid end.
 *
 * This is the only place the alert is shown (mounted once in DashboardProviders).
 */
import {useCallback,useEffect,useRef,useState} from 'react';
import {toast} from 'sonner';
import {useAccess} from '@/app/context/AccessContext';
import {useSocket} from '@/app/context/SocketContext';
import {useTimeFormat} from '@/app/hooks/useTimeFormat';
import {useViewOnly} from '@/lib/view-only';
import {cafeCall} from '@/lib/cafe-api';
import {decisionKey,needsDecision} from '@/lib/kiosk-settings';
import {confirmDialog} from '@/app/components/confirm-dialog';
import {Button} from '@/components/ui/button';

type EndDecision={status:'none'|'awaiting_staff'|'hold'|'extended'|'ending';alerted_at:string|null;hold_until:string|null;
  ends_at:string|null;extended_minutes:number|null;next_booking_at:string|null;message:string|null;can_hold:boolean|null};
type Session={runtime_id:string;state:string;revision:number;console_id:number;ended_at:string|null;reserved_until:string|null;
  gamer_name:string;console_name:string;device_type?:string;end_decision?:EndDecision};
type Strikes={count:number;limit:number;remaining:number;window_days:number;max_delay_minutes:number;
  max_delays_per_booking:number;blocked:boolean;delays_enabled:boolean};

const EXTEND=[15,30,60];
const DELAYS=[5,10,15];
/** "Ask next gamer to come later" is offered when the next booking starts within this window of the end. */
const NEXT_SOON_MS=30*60*1000;

const screen=(s:Session)=>s.device_type==='CONSOLE_TV'?'TV':'PC';
const windowLabel=(days:number)=>days===30?'this month':`in the last ${days} days`;

export function delayChoices(strikes:Strikes|null){
  if(!strikes||!strikes.delays_enabled)return [];
  const options=DELAYS.filter(m=>m<=strikes.max_delay_minutes);
  return options.length?options:[strikes.max_delay_minutes];
}

export function nextIsSoon(decision:EndDecision){
  if(!decision.next_booking_at)return false;
  const end=new Date(decision.hold_until||decision.ends_at||Date.now()).getTime();
  return new Date(decision.next_booking_at).getTime()-end<=NEXT_SOON_MS;
}

export default function SessionEndDecisions(){
  const {selectedCafeId,activeStaff,can}=useAccess();const {socket}=useSocket();
  const {time:clock}=useTimeFormat(); // the cafe's 12/24-hour choice
  const viewOnly=useViewOnly(); // the staff member on shift decides
  const [items,setItems]=useState<Session[]>([]);const [strikes,setStrikes]=useState<Strikes|null>(null);
  const [busy,setBusy]=useState<string|null>(null);const [errors,setErrors]=useState<Record<string,string>>({});
  const [hidden,setHidden]=useState<Record<string,boolean>>({});const lock=useRef(false);
  const context=useRef('');context.current=`${selectedCafeId}:${activeStaff?.id}`;
  const enabled=!!selectedCafeId&&!!activeStaff&&can('dashboard.view');

  const refresh=useCallback(async()=>{
    if(!selectedCafeId)return;const key=`${selectedCafeId}:${activeStaff?.id}`;
    const data=await cafeCall<{items:Session[]}>(`/${selectedCafeId}/extensions`);
    if(context.current!==key)return;
    const open=data.items.filter(needsDecision);
    setItems(open);
    if(open.some(s=>s.end_decision&&nextIsSoon(s.end_decision))){
      const result=await cafeCall<Strikes>(`/${selectedCafeId}/strikes`).catch(()=>null);
      if(context.current===key)setStrikes(result);
    }
  },[selectedCafeId,activeStaff?.id]);

  useEffect(()=>{
    if(!enabled){setItems([]);return;}
    let alive=true;setItems([]);setStrikes(null);
    const update=()=>{if(alive)void refresh().catch(()=>{/* the panel keeps the last cards; the next event retries */});};
    update();const poll=setInterval(update,15000);
    socket?.on('session.end_decision',update);socket?.on('session.updated',update);socket?.on('connect',update);
    return()=>{alive=false;clearInterval(poll);socket?.off('session.end_decision',update);socket?.off('session.updated',update);socket?.off('connect',update);};
  },[enabled,refresh,socket]);

  async function act(row:Session,kind:'staff-extend'|'staff-end'|'delay-next',minutes?:number){
    if(lock.current)return;
    if(kind==='delay-next'&&strikes){
      const ok=await confirmDialog(`Push the next gamer on ${row.console_name} back ${minutes} min? They keep their full time and get an email. This adds a strike (${strikes.count+1} of ${strikes.limit} ${windowLabel(strikes.window_days)}).`);
      if(!ok)return;
    }
    if(kind==='staff-end'&&!(await confirmDialog(`End ${row.gamer_name}'s session on ${row.console_name}? The ${screen(row)} locks in one minute.`)))return;
    lock.current=true;setBusy(row.runtime_id);setErrors(e=>({...e,[row.runtime_id]:''}));
    try{
      await cafeCall(`/${selectedCafeId}/extensions/${row.runtime_id}/${kind}`,{
        ...(minutes?{minutes}:{}),idempotency_key:`end-${kind}-${row.runtime_id}-${row.revision}-${minutes??0}`});
      toast.success(kind==='staff-extend'?`${row.console_name}: added ${minutes} min, pay at desk.`
        :kind==='staff-end'?`${row.console_name} locks in about a minute.`
        :`Next gamer on ${row.console_name} pushed back ${minutes} min.`);
      await refresh();
    }catch(e){setErrors(x=>({...x,[row.runtime_id]:e instanceof Error?e.message:'Could not save. Try again.'}));}
    finally{lock.current=false;setBusy(null);}
  }

  if(!enabled)return null;
  const visible=items.filter(s=>!hidden[decisionKey(s)]);
  if(viewOnly||!visible.length)return null;
  const manage=can('booking.manage');
  return <div className="fixed bottom-4 right-4 z-[9000] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-3" aria-live="assertive" aria-label="Sessions ending">
    {visible.map(s=>{
      const d=s.end_decision!;const hold=d.status==='hold';const soon=nextIsSoon(d);const choices=delayChoices(strikes);
      const hideKey=decisionKey(s);
      return <section key={s.runtime_id} role="alert" className={`rounded-xl border-2 bg-card p-4 shadow-2xl ${hold?'border-red-500':'border-amber-400'}`}>
        <div className="flex items-start justify-between gap-2">
          <h4 className="text-sm font-semibold">{s.console_name} – {s.gamer_name}&rsquo;s time {hold?`is on hold until ${clock(d.hold_until)}`:`ends at ${clock(d.ends_at)}`}</h4>
          <button type="button" className="text-xs text-muted-foreground hover:text-foreground" aria-label="Hide this alert" onClick={()=>setHidden(h=>({...h,[hideKey]:true}))}>✕</button>
        </div>
        {d.message&&<p className="mt-1 text-xs text-muted-foreground">{d.message}</p>}
        {d.next_booking_at&&<p className="mt-1 text-xs text-amber-300">Next booking on this {screen(s)} at {clock(d.next_booking_at)}</p>}
        {manage?<>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">Extend (pay at desk)</span>
            {EXTEND.map(m=><Button key={m} size="sm" disabled={busy!==null} onClick={()=>void act(s,'staff-extend',m)}>+{m} min</Button>)}
            <Button size="sm" variant="destructive" disabled={busy!==null} onClick={()=>void act(s,'staff-end')}>End now</Button>
          </div>
          {soon&&strikes&&strikes.delays_enabled&&<div className="mt-3 rounded-lg border border-border/60 p-2">
            <p className="text-xs font-medium">Ask next gamer to come later</p>
            {strikes.blocked
              ?<p className="mt-1 text-xs text-red-300">Paused: {strikes.count} of {strikes.limit} strikes used {windowLabel(strikes.window_days)}. Contact Hash support.</p>
              :<><div className="mt-2 flex flex-wrap gap-2">{choices.map(m=><Button key={m} size="sm" variant="outline" disabled={busy!==null} onClick={()=>void act(s,'delay-next',m)}>{m} min later</Button>)}</div>
                <p className="mt-1 text-xs text-muted-foreground">{strikes.count} of {strikes.limit} strikes {windowLabel(strikes.window_days)}; this adds one.</p></>}
          </div>}
        </>:<p className="mt-2 text-xs text-muted-foreground">Ask a manager to extend or end this session.</p>}
        {errors[s.runtime_id]&&<p role="status" className="mt-2 text-xs text-red-300">{errors[s.runtime_id]}</p>}
      </section>;
    })}
  </div>;
}
