'use client';
import {useEffect, useRef, useState} from 'react';
import {useSocket} from '@/app/context/SocketContext';
import {useAccess} from '@/app/context/AccessContext';
import {cafeCall, rupees, paise, CafePolicy, LedgerEntry} from '@/lib/cafe-api';
import {useShift} from '@/app/context/ShiftContext';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import SessionExtensionSettings from './session-extension-settings';
import {DeskGamerSearch, ManagedGamerBar, DeskGamer, ManagedAccount, asDeskGamer} from './cafe-managed-accounts';
import {activityLabel, activityDetails, downloadActivityCsv} from '@/lib/cafe-activity';
import {amountError, lengthError} from '@/lib/validation';
import { SectionSkeleton, InlineSkeleton } from "@/components/ui/section-skeleton"

/** Top-ups and corrections: up to ₹1,00,000 at a time (hfg-dashboard enforces the same), two decimals. */
const TOPUP_MAX=100000;
const topupError=(v:string)=>v?amountError(v,{label:'Amount',allowZero:false,max:TOPUP_MAX}):null;
const correctionError=(v:string)=>v?amountError(v.replace(/^[-−+]/,''),{label:'Correction',allowZero:false,max:TOPUP_MAX}):null;

export function CafeWalletWorkspace({embedded = false, view = "wallet"}: {embedded?: boolean; view?: "wallet"|"settings"|"activity"}) {
  const {selectedCafeId, activeStaff, can} = useAccess();
  const {socket}=useSocket();
  const shift = useShift();
  const [selectedGamer,setSelectedGamer] = useState<DeskGamer|null>(null);
  const [activitySearch,setActivitySearch] = useState('');
  const [activityStaff,setActivityStaff] = useState('');
  const [activityType,setActivityType] = useState('');
  const [activityFrom,setActivityFrom] = useState('');
  const [activityTo,setActivityTo] = useState('');
  const [activityPage,setActivityPage] = useState(1);
  const [activitySize,setActivitySize] = useState(25);
  const [activityMeta,setActivityMeta] = useState({total:0,staff:[] as string[],actions:[] as string[]});
  const activityRequest = useRef(0);
  const [activityLoading,setActivityLoading] = useState(false);
  const [policy,setPolicy] = useState<CafePolicy|null>(null);
  const [userId,setUserId] = useState('');
  const [loadedUser,setLoadedUser] = useState('');
  const [wallet,setWallet] = useState<{balance:number; reserved:number; credit_due_paise?:number;net_balance_paise?:number;ledger:LedgerEntry[]}|null>(null);
  const [amount,setAmount] = useState('');
  const [paymentReceived,setPaymentReceived] = useState(false);
  const [method,setMethod] = useState('cash');
  const [adjustment,setAdjustment] = useState('');
  const [adjustKey,setAdjustKey] = useState('');
  const [reason,setReason] = useState('');
  const [busy,setBusy] = useState(false);
  const actionLock = useRef(false);
  const currentContext = `${selectedCafeId}:${activeStaff?.id}:${view}`;
  const contextRef = useRef(currentContext);
  contextRef.current = currentContext;
  const [message,setMessageState] = useState('');
  const setMessage = (value: string) => { if(contextRef.current===currentContext) setMessageState(value); };
  const [audit,setAudit] = useState<{id:number|string; actor_name:string; action:string; created_at:string; details:unknown}[]>([]);
  const [idem,setIdem] = useState('');
  const [orders,setOrders] = useState<{id:string;user_id:number;collector:string;state:string;amount:number;items:{name:string;quantity:number}[]}[]>([]);
  const prefix = `/${selectedCafeId}`;
  // Desk money goes into the cafe's open cash-drawer shift (started on login / from the top bar).
  const openShift = shift.openShift;
  async function refresh() {
    if(contextRef.current !== currentContext) return;
    const [p,o,a] = await Promise.allSettled([
      view!=='activity' ? cafeCall<CafePolicy>(`${prefix}/policy`) : Promise.resolve(null),
      view==='wallet' && can('store.manage') ? cafeCall<typeof orders>(`${prefix}/food/orders`) : Promise.resolve([]),
      Promise.resolve([]),
    ]);
    if(contextRef.current !== currentContext) return;
    if(p.status==='rejected') throw p.reason;
    setPolicy(p.value ? {...p.value, food_collection: p.value.food_collection || 'cafe'} : p.value);
    if(p.value) {const methods=Array.isArray(p.value.desk_methods)?p.value.desk_methods:[];setMethod(current=>methods.includes(current)?current:(methods[0]||''));}
    if(o.status==='fulfilled') setOrders(o.value);
    if(view==='activity') await loadActivity();
    if([o,a].some(result=>result.status==='rejected')) throw new Error('Wallet loaded; some activity is unavailable.');
  }
  async function action(fn:()=>Promise<void>) {
    if(actionLock.current) return;
    actionLock.current = true;
    setBusy(true); setMessage('');
    try { await fn(); } catch(e) { setMessage(e instanceof Error?e.message:'Request failed'); }
    finally { actionLock.current = false; setBusy(false); }
  }
  useEffect(()=>{
    setWallet(null); setLoadedUser(''); setUserId(''); setSelectedGamer(null); setPolicy(null);
    setOrders([]); setAudit([]); setActivityMeta({total:0,staff:[],actions:[]}); setActivityStaff(''); setActivityType(''); setActivityPage(1); setIdem(''); setAdjustKey('');
    setAmount(''); setPaymentReceived(false); setAdjustment(''); setReason(''); setMessage('');
    if(selectedCafeId && activeStaff) void refresh().catch(e=>{
      if(contextRef.current===currentContext) setMessage(e instanceof Error?e.message:'Unable to load cafe data');
    });
  },[selectedCafeId,activeStaff?.id,view]);
  // "Top up" on the Kid Accounts page opens this tab with ?kid=<id>: select that kid straight away.
  useEffect(()=>{
    if(view!=='wallet'||!selectedCafeId||!activeStaff) return;
    const url=new URL(window.location.href);
    const kid=url.searchParams.get('kid');
    if(!kid||!/^\d+$/.test(kid)) return;
    url.searchParams.delete('kid');
    window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
    void cafeCall<{account:ManagedAccount}>(`${prefix}/managed-accounts/${kid}`)
      .then(result=>{if(contextRef.current===currentContext) selectGamer(asDeskGamer(result.account));})
      .catch(e=>setMessage(e instanceof Error?e.message:'Could not open that kid account'));
  },[selectedCafeId,activeStaff?.id,view]);
  function selectGamer(gamer:DeskGamer) {
    void action(async()=>{await loadWallet(String(gamer.id));if(contextRef.current===currentContext){setSelectedGamer(gamer);setAmount('');setPaymentReceived(false);setReason('');setAdjustment('');}});
  }
  async function loadWallet(id=userId) {
    if(contextRef.current !== currentContext) return;
    if(!/^\d+$/.test(id)) throw new Error('Enter a gamer ID');
    const result = await cafeCall<{balance:number;reserved:number;credit_due_paise?:number;net_balance_paise?:number;ledger:LedgerEntry[]}>(`${prefix}/wallets/${id}`);
    if(contextRef.current !== currentContext) return;
    setWallet(result); setLoadedUser(id); if(id!==loadedUser){setIdem('');setAdjustKey('');}
  }
  async function syncAfterWrite(notice: string, includeWallet = false) {
    setMessage(notice);
    window.dispatchEvent(new CustomEvent('cafe-desk-updated',{detail:{source:view}}));
    try {
      await Promise.all([refresh(), includeWallet ? loadWallet(loadedUser) : Promise.resolve()]);
    } catch {
      setMessage(`${notice} Latest data could not be loaded. Refresh to verify.`);
    }
  }
  useEffect(()=>{
    if(view!=='wallet') return;
    const reload=(event:Event)=>{if((event as CustomEvent).detail?.source==='wallet') return;void refresh().catch(e=>setMessage(e instanceof Error?e.message:'Unable to refresh'));};
    window.addEventListener('cafe-desk-updated',reload);
    return ()=>window.removeEventListener('cafe-desk-updated',reload);
  },[selectedCafeId,activeStaff?.id,view]);
  useEffect(()=>{
    if(view!=='wallet'||!loadedUser)return;
    const update=()=>{void loadWallet(loadedUser).catch(e=>setMessage(e instanceof Error?e.message:'Unable to refresh wallet'));};
    socket?.on('session.updated',update);
    return()=>{socket?.off('session.updated',update);};
  },[socket,loadedUser,selectedCafeId,activeStaff?.id,view]);
  async function loadActivity() {
    if(view!=='activity'||!selectedCafeId||!activeStaff||!can('transactions.view')) return;
    const sequence=++activityRequest.current;
    setActivityLoading(true);
    const params=new URLSearchParams({page:String(activityPage),page_size:String(activitySize),search:activitySearch,staff:activityStaff,action:activityType,from:activityFrom,to:activityTo});
    try {
      const result=await cafeCall<{items:typeof audit;total:number;staff:string[];actions:string[]}>(`${prefix}/activity?${params}`);
      if(sequence!==activityRequest.current||contextRef.current!==currentContext)return;
      setAudit(result.items);setActivityMeta({total:result.total,staff:result.staff,actions:result.actions});
      const last=Math.max(1,Math.ceil(result.total/activitySize));
      if(activityPage>last)setActivityPage(last);
    } finally {if(sequence===activityRequest.current)setActivityLoading(false);}
  }
  useEffect(()=>{
    setActivityPage(1);
  },[activitySearch,activityStaff,activityType,activityFrom,activityTo,activitySize,selectedCafeId]);
  useEffect(()=>{
    const timer=setTimeout(()=>void loadActivity().catch(e=>setMessage(e instanceof Error?e.message:'Unable to load activity')),250);
    return()=>{clearTimeout(timer);activityRequest.current++;};
  },[activityPage,activitySize,activitySearch,activityStaff,activityType,activityFrom,activityTo,selectedCafeId,activeStaff?.id,view]);
  const filteredAudit=audit;
  const activityPages=Math.max(1,Math.ceil(activityMeta.total/activitySize));

  return <section aria-label="Cafe wallet" className={`cafe-wallet-workspace mx-auto w-full space-y-3 ${view==='wallet' ? "rounded-lg border bg-card p-4" : embedded ? "" : "p-3"} ${embedded ? "" : "max-w-6xl"}`}>
    {!(embedded && view!=="wallet") && <header className="flex flex-wrap items-center justify-between gap-2 border-b pb-3"><div><h2 className="text-sm font-semibold">{view==="settings"?"Cafe wallet payment settings":view==="activity"?"Staff activity":"Add money to wallet"}</h2>{view==='wallet'&&<p className="mt-0.5 text-xs text-muted-foreground">Find a gamer and record their payment.</p>}</div><span className="text-xs text-muted-foreground">{activeStaff?.name || 'Staff'}</span></header>}
    {message && <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm"><span>{message}</span><Button variant="ghost" disabled={busy} onClick={()=>action(async()=>{await refresh();if(loadedUser)await loadWallet(loadedUser);})}>Refresh</Button></div>}
    {!selectedCafeId ? <p>Select a cafe first.</p> : <fieldset disabled={busy} className="flex min-w-0 flex-col gap-3 p-0">
    <div className="space-y-3 empty:hidden">
    {view==='wallet' && <section className="space-y-4"><div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(300px,420px)]"><div className="min-w-0 space-y-3">
      {!selectedGamer ? <DeskGamerSearch key={currentContext} cafeId={selectedCafeId!} disabled={busy} canManage={can('wallet.topup')||can('account.manage')} onSelect={selectGamer} /> :
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <div><h3 className="text-sm font-semibold">{selectedGamer.name || 'Gamer'}</h3><p className="text-xs text-muted-foreground">{selectedGamer.game_username || `#${selectedGamer.id}`} · {selectedGamer.phone || selectedGamer.email || `Hash ID ${selectedGamer.id}`}</p></div>
          <Button size="sm" variant="ghost" disabled={busy} onClick={()=>{setSelectedGamer(null);setWallet(null);setLoadedUser('');setAmount('');setPaymentReceived(false);setIdem('');setMessage('');}}>Change gamer</Button>
        </div>}
      {selectedGamer?.managed && <ManagedGamerBar key={selectedGamer.id} cafeId={selectedCafeId!} gamer={selectedGamer} disabled={busy} onChange={gamer=>setSelectedGamer(gamer)} />}
      {wallet && <div className="rounded-md border bg-muted/20 p-3 text-sm"><div className="flex justify-between"><span>Cafe account balance</span><span className="font-semibold tabular-nums">{rupees(wallet.net_balance_paise??wallet.balance)}</span></div><div className="mt-1 flex justify-between text-xs text-muted-foreground"><span>Available wallet funds</span><span>{rupees(wallet.balance-wallet.reserved)}</span></div>{!!wallet.credit_due_paise&&<p className="mt-2 text-xs text-amber-500">Credit due {rupees(wallet.credit_due_paise)}. Top-ups repay this first.</p>}</div>}
      {!selectedGamer && <p className="text-xs text-muted-foreground">Select a search result to view the gamer’s balance.</p>}
      {busy&&!selectedGamer&&<SectionSkeleton variant="list" rows={2} label="Loading wallet"/>}
      </div><fieldset disabled={!wallet || !selectedGamer || busy} className="min-w-0 space-y-3 rounded-lg border bg-muted/20 p-3">
        <h3 className="text-xs font-semibold">Payment details</h3>
        {!selectedGamer&&<p className="text-xs text-muted-foreground">Select a gamer to continue.</p>}
        <div className="space-y-3">
          <label className="block space-y-1 text-xs font-medium">Amount to add (₹)<Input inputMode="decimal" type="number" min="0.01" step="0.01" placeholder="Enter amount" aria-invalid={Boolean(topupError(amount))||undefined} value={amount} onChange={e=>{setAmount(e.target.value);setIdem('');setPaymentReceived(false);}}/>{topupError(amount)&&<span role="alert" className="block text-[11px] font-medium text-red-400">{topupError(amount)}</span>}</label>
          <div className="flex flex-wrap gap-1.5">{[100,500,1000].map(value=><Button size="sm" variant={amount===String(value)?'secondary':'outline'} key={value} onClick={()=>{setAmount(String(value));setIdem('');setPaymentReceived(false);}}>₹{value}</Button>)}</div>
          <div className="space-y-1.5"><p className="text-xs font-medium">Payment method</p><div className="flex gap-2" role="group" aria-label="Payment method">{policy?.desk_methods.map(m=><Button key={m} size="sm" aria-pressed={method===m} variant={method===m?'secondary':'outline'} onClick={()=>{setMethod(m);setIdem('');setPaymentReceived(false);}}>{m==='cash'?'Cash':'UPI'}</Button>)}</div>{policy?.desk_methods.length===0&&<p className="text-xs text-muted-foreground">Enable a payment method in Settings.</p>}</div>
        </div>
        <div className="space-y-3 rounded-md bg-muted/30 p-3">
          <div className="flex justify-between text-xs"><span className="text-muted-foreground">Current balance</span><span className="font-medium tabular-nums">{wallet ? rupees(wallet.balance) : '—'}</span></div>
          {wallet && wallet.reserved>0&&<div className="flex justify-between text-xs"><span className="text-muted-foreground">Held for gaming</span><span className="tabular-nums">{rupees(wallet.reserved)}</span></div>}
          <div className="flex justify-between border-t pt-2 text-sm font-semibold"><span>Balance after top-up</span><span className="tabular-nums">{wallet ? rupees((wallet.net_balance_paise??wallet.balance)+(Number.isFinite(Number(amount))&&Number(amount)>0?Math.round(Number(amount)*100):0)) : '—'}</span></div>
          <p className="text-xs text-muted-foreground">Usable at this cafe only.</p>
          {!openShift ? <div className="space-y-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs"><p>Cash and UPI are recorded against a shift. Start one with an opening cash count.</p><Button size="sm" variant="outline" onClick={shift.openStart}>Start shift</Button></div> : <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5" checked={paymentReceived} onChange={e=>setPaymentReceived(e.target.checked)}/>{method==='cash'?'Cash received from gamer':'UPI payment verified in cafe account'}</label>}
          <Button className="w-full" disabled={busy || !openShift || !paymentReceived || !policy?.desk_methods.includes(method) || !amount || Boolean(topupError(amount)) || !can('wallet.topup')} onClick={()=>action(async()=>{
            if(!wallet || !selectedGamer) return;
            const requestKey=idem||crypto.randomUUID();setIdem(requestKey);
            const added=paise(amount);
            await cafeCall(`${prefix}/wallets/${loadedUser}/topups`,{amount:added,method,idempotency_key:requestKey});
            setIdem('');setAmount('');setPaymentReceived(false);await syncAfterWrite(`${rupees(added)} added to ${selectedGamer.name || 'gamer'}’s wallet.`,true);
          })}>{busy?'Saving…':'Add money'}</Button>
        </div>
      </fieldset></div>
      {wallet && selectedGamer && <details className="border-t pt-3"><summary className="cursor-pointer text-xs font-medium">Transaction history & corrections</summary><div className="space-y-3 pt-3">
      {(can('wallet.refund')||can('wallet.adjust')) && <label className="block">Reason for correction or refund<Input value={reason} onChange={e=>{setReason(e.target.value);setAdjustKey('');}} placeholder="Explain why this correction is needed"/></label>}
      {can('wallet.adjust') && <div className="space-y-2"><label className="block">Balance correction (₹; use − to deduct)<Input type="number" step="0.01" aria-invalid={Boolean(correctionError(adjustment))||undefined} value={adjustment} onChange={e=>{setAdjustment(e.target.value);setAdjustKey('');}}/>{correctionError(adjustment)&&<span role="alert" className="block text-[11px] font-medium text-red-400">{correctionError(adjustment)}</span>}</label><p className="text-sm text-muted-foreground">Use a reason above. Adjustments are not desk collections.</p><Button variant="outline" disabled={busy||!adjustment||Boolean(correctionError(adjustment))||reason.trim().length<3||Boolean(lengthError(reason,{label:'Reason',max:500}))} onClick={()=>action(async()=>{const requestKey=adjustKey||crypto.randomUUID();setAdjustKey(requestKey);const value=adjustment.startsWith('-')?-paise(adjustment.slice(1)):paise(adjustment);await cafeCall(`${prefix}/wallets/${loadedUser}/adjustments`,{amount:value,reason,idempotency_key:requestKey});setAdjustment('');setAdjustKey('');await syncAfterWrite('Balance adjustment recorded.',true);})}>Save correction</Button></div>}
      <div className="overflow-auto"><table className="w-full text-left text-xs [&_th]:bg-muted/40 [&_td]:px-2 [&_td]:py-2 [&_td]:align-top"><thead><tr>{['Date & time','Transaction','Amount','Staff member','Reason','Action'].map(h=><th className="p-2 whitespace-nowrap" key={h}>{h}</th>)}</tr></thead><tbody>{wallet.ledger.map(e=><tr className="border-t" key={e.id}><td className="p-2 whitespace-nowrap">{new Date(e.created_at).toLocaleString()}</td><td>{activityLabel(e.kind)}</td><td>{rupees(e.amount)}</td><td>{e.actor_name}</td><td>{e.reason}</td><td>{can('wallet.refund') && ['topup','capture'].includes(e.kind) && <Button variant="outline" disabled={busy||reason.trim().length<3} onClick={()=>action(async()=>{await cafeCall(`${prefix}/ledger/${e.id}/refund`,{reason,idempotency_key:`refund-${e.id}-${activeStaff?.id}`});await syncAfterWrite('Reversal recorded.',true);})}>Refund</Button>}</td></tr>)}</tbody></table></div>{wallet.ledger.length===0&&<p className="text-xs text-muted-foreground">No transactions yet.</p>}</div></details>}
    </section>}
    </div>
    {view==='settings' && <SessionExtensionSettings/>}
    {view==='settings' && policy && can('account.manage') && <section className="payment-settings-panel account-panel rounded-lg border bg-card p-4">
      <header className="mb-5"><h2 className="text-lg font-semibold">Payment settings</h2><p className="mt-1 text-sm text-muted-foreground">Manage QR self-service, wallet collections and food payments.</p></header>
      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-4">
          <label className="payment-setting-row"><div><span className="block text-sm font-medium">QR self-service</span><span className="mt-1 block text-xs text-muted-foreground">Gamers can start sessions using their cafe wallet.</span></div><input type="checkbox" role="switch" checked={policy.self_service} onChange={e=>setPolicy({...policy,self_service:e.target.checked})}/></label>
          <fieldset className="rounded-lg border p-4"><legend className="px-1 text-sm font-medium">Wallet top-up collection</legend><p className="mb-3 text-xs text-muted-foreground">Choose the payment methods accepted at the desk.</p><div className="grid grid-cols-2 gap-3">{['cash','cafe_upi'].map(m=><label className="payment-method-choice" key={m}><input type="checkbox" checked={policy.desk_methods.includes(m)} onChange={e=>setPolicy({...policy,desk_methods:e.target.checked?[...policy.desk_methods,m]:policy.desk_methods.filter(x=>x!==m)})}/><span>{m==='cash'?'Cash':'Cafe UPI'}</span></label>)}</div>{policy.desk_methods.length===0&&<p className="mt-3 text-xs text-amber-400">Select at least one collection method.</p>}</fieldset>
        </div>
        <div className="space-y-4">
          <label className="payment-setting-row"><div><span className="block text-sm font-medium">Food ordering</span><span className="mt-1 block text-xs text-muted-foreground">Allow gamers to order food during their session.</span></div><input type="checkbox" role="switch" checked={policy.food_ordering} onChange={e=>setPolicy({...policy,food_ordering:e.target.checked})}/></label>
          <label className="block rounded-lg border p-4"><span className="mb-2 block text-sm font-medium">Food payment collection</span><select className="w-full rounded-md border bg-background px-3 py-2 text-sm" value={policy.food_collection||'cafe'} onChange={e=>setPolicy({...policy,food_collection:e.target.value as 'cafe'|'vendor'})}><option value="cafe">Cafe collects payment (add food to the gamer&apos;s bill)</option><option value="vendor">Separate food vendor collects directly (food can&apos;t go on the bill)</option></select></label>
        </div>
      </div>
      <footer className="mt-5 flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between"><p className="max-w-lg text-xs text-muted-foreground">Session lengths, operating hours and prices follow Console Pricing.</p><Button disabled={busy || policy.desk_methods.length===0} onClick={()=>action(async()=>{setPolicy(await cafeCall(`${prefix}/policy`,policy,'PUT'));setMessage('Payment settings saved.');})}>{busy?'Saving…':'Save settings'}</Button></footer>
    </section>}
    {view==='wallet' && can('store.manage') && orders.length>0 && <details className="rounded-lg border bg-card p-3"><summary className="cursor-pointer text-xs font-medium">Food payments</summary>{orders.length===0 && <p className="text-xs text-muted-foreground">No orders.</p>}{orders.map(o=><div key={o.id} className="border-t py-2 text-sm"><p>Gamer #{o.user_id} · {o.items.map(i=>`${i.quantity} × ${i.name}`).join(', ')} · {rupees(o.amount)}</p><p>{o.collector==='vendor'?'Food store collects directly':o.state==='paid'?'Paid at cafe':'Awaiting cafe payment'}</p>{o.collector==='cafe'&&o.state!=='paid'&&<Button disabled={busy||!openShift} onClick={()=>action(async()=>{await cafeCall(`${prefix}/food/orders/${o.id}/collect`,{method});await syncAfterWrite('Food payment recorded.');})}>Record {method==='cash'?'cash':'cafe UPI'} payment</Button>}</div>)}</details>}
    {view==='activity' && can('transactions.view') && <section className="staff-activity-panel account-panel space-y-4 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-base font-semibold">Activity history</h3><p className="mt-1 text-xs text-muted-foreground">Review staff actions and cafe payment records.</p></div><div className="flex gap-2"><Button variant="outline" disabled={busy||activityLoading} onClick={()=>action(loadActivity)}>Refresh</Button><Button variant="outline" disabled={activityLoading||!audit.length} onClick={()=>downloadActivityCsv([['Date & time (IST)','Staff member','Activity','Gamer ID','Details'],...audit.map(row=>[new Date(row.created_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}),row.actor_name,activityLabel(row.action),String((row.details as any)?.user_id||'—'),activityDetails(row.details)])])}>Export page</Button></div></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="text-xs text-muted-foreground">Search<Input className="mt-1" placeholder="Name, action or reason" value={activitySearch} onChange={e=>setActivitySearch(e.target.value)}/></label>
        <label className="text-xs text-muted-foreground">Staff member<select value={activityStaff} onChange={e=>setActivityStaff(e.target.value)}><option value="">All staff</option>{activityMeta.staff.map(name=><option key={name}>{name}</option>)}</select></label>
        <label className="text-xs text-muted-foreground">Activity type<select value={activityType} onChange={e=>setActivityType(e.target.value)}><option value="">All activities</option>{activityMeta.actions.map(type=><option key={type} value={type}>{activityLabel(type)}</option>)}</select></label>
        <label className="text-xs text-muted-foreground">From (IST)<Input className="mt-1" type="date" value={activityFrom} max={activityTo||undefined} onChange={e=>setActivityFrom(e.target.value)}/></label>
        <label className="text-xs text-muted-foreground">To (IST)<Input className="mt-1" type="date" value={activityTo} min={activityFrom||undefined} onChange={e=>setActivityTo(e.target.value)}/></label>
      </div>
      {(activitySearch||activityStaff||activityType||activityFrom||activityTo)&&<Button size="sm" variant="ghost" onClick={()=>{setActivitySearch('');setActivityStaff('');setActivityType('');setActivityFrom('');setActivityTo('');}}>Clear filters</Button>}
      <div aria-live="polite" className="text-xs text-muted-foreground">{activityLoading?<InlineSkeleton className="w-28" label="Loading activity"/>:`${activityMeta.total} matching records`}</div>
      <div className="overflow-auto"><table className="w-full text-left text-xs [&_th]:bg-muted/40 [&_td]:px-2 [&_td]:py-2 [&_td]:align-top"><thead><tr>{['Date & time (IST)','Staff member','Activity','Gamer ID','Details'].map(label=><th className="p-2 whitespace-nowrap" key={label}>{label}</th>)}</tr></thead><tbody>{filteredAudit.map(row=><tr className="border-t" key={row.id}><td className="whitespace-nowrap">{new Date(row.created_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</td><td>{row.actor_name}</td><td>{activityLabel(row.action)}</td><td>{String((row.details as any)?.user_id||'—')}</td><td className="min-w-48">{activityDetails(row.details)}</td></tr>)}</tbody></table></div>
      {!activityLoading&&!filteredAudit.length&&<div className="rounded-lg border border-dashed py-10 text-center"><p className="text-sm font-medium">No activity found</p><p className="mt-1 text-xs text-muted-foreground">Try changing your filters or date range.</p></div>}
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t pt-3"><span className="text-xs text-muted-foreground">{activityMeta.total?`${(activityPage-1)*activitySize+1}–${Math.min(activityPage*activitySize,activityMeta.total)} of ${activityMeta.total}`:'0 records'}</span><div className="flex flex-wrap items-center gap-2"><label className="flex items-center gap-2 text-xs">Rows<select aria-label="Rows per page" value={activitySize} onChange={e=>setActivitySize(Number(e.target.value))}>{[10,25,50].map(size=><option key={size}>{size}</option>)}</select></label><Button size="sm" variant="outline" disabled={activityLoading||activityPage<=1} onClick={()=>setActivityPage(p=>p-1)}>Previous</Button><span className="text-xs">Page {activityPage} of {activityPages}</span><Button size="sm" variant="outline" disabled={activityLoading||activityPage>=activityPages} onClick={()=>setActivityPage(p=>p+1)}>Next</Button></div></footer>
    </section>}

    </fieldset>}
  </section>;
}
