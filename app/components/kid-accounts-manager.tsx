'use client';
import {useCallback, useEffect, useRef, useState} from 'react';
import {useRouter} from 'next/navigation';
import {
  Baby, Check, ChevronLeft, ChevronRight, IndianRupee, KeyRound, Lock, LockOpen, MoreHorizontal, Pencil, Plus,
  Power, RefreshCw, Search, Trash2, UserRound, Wallet, X,
} from 'lucide-react';
import {useAccess} from '@/app/context/AccessContext';
import {cafeCall, rupees, LedgerEntry} from '@/lib/cafe-api';
import {activityLabel} from '@/lib/cafe-activity';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle} from '@/components/ui/dialog';
import {Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle} from '@/components/ui/sheet';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Avatar, CredentialCard, EditForm, KidAccountForm, KidBadge, ManagedAccount, ResetForm, when,
} from './cafe-managed-accounts';
import {KidSessionDues} from './kid-session-dues';

/** Every kid account created at this cafe, in one list: find one, see their balance and last PC sign-in,
 * and manage them (top up, reset password, edit, sign-in on or off, unlock, delete). */

type Filter = 'all'|'active'|'disabled'|'locked';
type Sort = 'name'|'recent'|'last_login'|'balance';
type Page = {items:ManagedAccount[]; total:number; counts:Record<Filter, number>; total_balance:number; total_credit_due?:number};
type Credentials = {userId:number; password:string; mustChange:boolean; reason:'created'|'reset'};
type Dialogs = {kind:'create'} | {kind:'edit'|'reset'|'delete'; account:ManagedAccount};

const PAGE_SIZE = 50;
const EMPTY:Page = {items:[], total:0, counts:{all:0, active:0, disabled:0, locked:0}, total_balance:0};

function Pill({tone, children}:{tone:'muted'|'amber'|'sky'; children:React.ReactNode}) {
  const tones = {muted:'bg-muted text-muted-foreground', amber:'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30',
    sky:'bg-blue-500/15 text-blue-300 ring-1 ring-blue-500/30'};
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${tones[tone]}`}>{children}</span>;
}

function StatusPills({account}:{account:ManagedAccount}) {
  return <>
    {account.status === 'disabled' && <Pill tone="muted"><Power className="h-3 w-3" aria-hidden />Sign-in off</Pill>}
    {account.locked && <Pill tone="amber"><Lock className="h-3 w-3" aria-hidden />Locked</Pill>}
    {account.must_change_password && <Pill tone="sky">Sets own password</Pill>}
  </>;
}

function Tile({label, value, hint, tone, onClick, active}:{label:string; value:React.ReactNode; hint:string; tone?:string; onClick?:()=>void; active?:boolean}) {
  return <button type="button" onClick={onClick} aria-pressed={active}
    className={`min-w-[140px] flex-1 rounded-xl border px-4 py-3 text-left transition-colors hover:bg-muted/40 ${active ? 'border-primary/40 bg-primary/10' : 'bg-muted/20'}`}>
    <span className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
    <span className={`mt-1 block text-2xl font-semibold tabular-nums ${tone ?? ''}`}>{value}</span>
    <span className="block text-xs text-muted-foreground">{hint}</span>
  </button>;
}

export function KidAccountsManager() {
  const router = useRouter();
  const {selectedCafeId, activeStaff, can} = useAccess();
  const canManage = can('wallet.topup') || can('account.manage');
  const [q,setQ] = useState('');
  const [filter,setFilter] = useState<Filter>('all');
  const [sort,setSort] = useState<Sort>('name');
  const [offset,setOffset] = useState(0);
  const [page,setPage] = useState<Page>(EMPTY);
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [busyId,setBusyId] = useState<number|null>(null);
  const [dialog,setDialog] = useState<Dialogs|null>(null);
  const [viewing,setViewing] = useState<ManagedAccount|null>(null);
  const [credentials,setCredentials] = useState<Credentials|null>(null);
  const request = useRef(0);
  const searchRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    if(!selectedCafeId || !activeStaff || !canManage) return;
    const sequence = ++request.current;
    setLoading(true);
    const params = new URLSearchParams({sort, limit:String(PAGE_SIZE), offset:String(offset)});
    if(q.trim()) params.set('q', q.trim());
    if(filter !== 'all') params.set('status', filter);
    try {
      const result = await cafeCall<Page>(`/${selectedCafeId}/managed-accounts?${params}`);
      if(sequence !== request.current) return;
      // Older servers answer with items only; fall back to counting what came back.
      setPage({...EMPTY, ...result, counts:result.counts ?? {...EMPTY.counts, all:result.items.length}, total:result.total ?? result.items.length});
      setError('');
    } catch(e) {
      if(sequence === request.current) setError(e instanceof Error ? e.message : 'Could not load kid accounts');
    } finally {
      if(sequence === request.current) setLoading(false);
    }
  }, [selectedCafeId, activeStaff?.id, canManage, q, filter, sort, offset]);

  useEffect(() => { setOffset(0); }, [q, filter, sort, selectedCafeId]);
  useEffect(() => {
    const timer = setTimeout(() => { void load(); }, q ? 250 : 0);
    return () => clearTimeout(timer);
  }, [load]);
  useEffect(() => { setViewing(null); setDialog(null); setCredentials(null); setNotice(''); }, [selectedCafeId]);
  useEffect(() => { if(!notice) return; const t = setTimeout(() => setNotice(''), 4000); return () => clearTimeout(t); }, [notice]);

  /** Put a changed account back into the list and the open detail sheet without a full reload. */
  function applyChange(next:ManagedAccount, message?:string) {
    setPage(current => ({...current, items:current.items.map(item => item.user_id === next.user_id ? {...item, ...next, balance:item.balance, reserved:item.reserved, available_balance:item.available_balance} : item)}));
    setViewing(current => current && current.user_id === next.user_id ? {...current, ...next, balance:current.balance, reserved:current.reserved, available_balance:current.available_balance} : current);
    if(message) setNotice(message);
    void load();
  }

  async function quickUpdate(account:ManagedAccount, body:Record<string, unknown>, message:string) {
    if(busyId) return;
    setBusyId(account.user_id); setError('');
    try {
      const result = await cafeCall<{account:ManagedAccount}>(`/${selectedCafeId}/managed-accounts/${account.user_id}`, body, 'PATCH');
      applyChange(result.account, message);
    } catch(e) { setError(e instanceof Error ? e.message : 'Could not save'); }
    finally { setBusyId(null); }
  }

  const topUp = (account:ManagedAccount) => router.push(`/dashboard?tab=wallet&kid=${account.user_id}`);
  const toggleSignIn = (account:ManagedAccount) => quickUpdate(account, {status:account.status === 'active' ? 'disabled' : 'active'},
    account.status === 'active' ? `PC sign-in turned off for ${account.display_name}.` : `PC sign-in turned on for ${account.display_name}.`);
  const unlock = (account:ManagedAccount) => quickUpdate(account, {unlock:true}, `${account.display_name} can sign in again.`);

  if(!selectedCafeId) return <p className="p-4 text-sm text-muted-foreground">Select a cafe first.</p>;
  if(activeStaff && !canManage) return <p className="p-4 text-sm text-muted-foreground">Your role can&apos;t manage kid accounts. Ask the owner or a manager.</p>;

  const counts = page.counts;
  const filters:{id:Filter; label:string}[] = [
    {id:'all', label:'All'}, {id:'active', label:'Can sign in'}, {id:'disabled', label:'Sign-in off'}, {id:'locked', label:'Locked'},
  ];
  const from = page.total ? offset + 1 : 0;
  const to = Math.min(offset + PAGE_SIZE, page.total);
  const searching = q.trim().length > 0;

  return <div className="flex min-h-0 flex-col gap-4 p-1">
    {/* ---------- summary + primary action */}
    <div className="flex flex-wrap items-stretch gap-3">
      <Tile label="Kid accounts" value={counts.all} hint={`${counts.active} can sign in`} active={filter === 'all'} onClick={() => setFilter('all')} />
      <Tile label="Balance held" value={rupees(page.total_balance)} hint="In kids' wallets here" onClick={() => setSort('balance')} active={sort === 'balance' && filter === 'all'} />
      {(page.total_credit_due ?? 0) > 0 && <Tile label="Unpaid PC time" value={rupees(page.total_credit_due ?? 0)} hint="On kids' Gamer credit" tone="text-amber-300" onClick={() => router.push('/gamers-credit')} />}
      <Tile label="Locked" value={counts.locked} hint="Too many wrong passwords" tone={counts.locked ? 'text-amber-300' : ''} active={filter === 'locked'} onClick={() => setFilter('locked')} />
      <Tile label="Sign-in off" value={counts.disabled} hint="Blocked by staff" active={filter === 'disabled'} onClick={() => setFilter('disabled')} />
      <Button className="h-11 gap-1.5 self-center px-5" onClick={() => setDialog({kind:'create'})}><Plus className="h-4 w-4" aria-hidden />New kid account</Button>
    </div>

    {notice && <p role="status" className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/[0.07] px-3 py-2 text-sm text-emerald-300"><Check className="h-4 w-4" aria-hidden />{notice}</p>}
    {error && <p role="alert" className="flex items-center justify-between gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"><span>{error}</span>
      <button type="button" aria-label="Dismiss" onClick={() => setError('')} className="rounded p-1 hover:bg-destructive/10"><X className="h-4 w-4" /></button></p>}
    {credentials && (() => {
      const account = page.items.find(item => item.user_id === credentials.userId) ?? (viewing?.user_id === credentials.userId ? viewing : null);
      return account && !viewing ? <CredentialCard username={account.username} password={credentials.password} mustChange={credentials.mustChange}
        reason={credentials.reason} onClose={() => setCredentials(null)} /> : null;
    })()}

    {/* ---------- search, sort, filters */}
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input ref={searchRef} aria-label="Search kid accounts" value={q} onChange={e => setQ(e.target.value)}
            onKeyDown={e => { if(e.key === 'Enter' && page.items.length === 1) setViewing(page.items[0]); if(e.key === 'Escape') setQ(''); }}
            className="h-11 pl-9 text-sm" autoComplete="off" placeholder="Search name, PC username, guardian or Hash ID" />
          {q && <button type="button" aria-label="Clear search" onClick={() => { setQ(''); searchRef.current?.focus(); }} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>}
        </div>
        <label className="flex h-11 items-center gap-2 rounded-md border bg-background px-3 text-xs text-muted-foreground">Sort
          <select aria-label="Sort kid accounts" value={sort} onChange={e => setSort(e.target.value as Sort)} className="bg-transparent text-sm text-foreground focus:outline-none">
            <option value="name">Name</option><option value="recent">Newest first</option><option value="last_login">Last PC sign-in</option><option value="balance">Highest balance</option>
          </select></label>
        <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0" title="Refresh" aria-label="Refresh" disabled={loading} onClick={() => { void load(); }}>
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </Button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {filters.map(f => <button key={f.id} type="button" onClick={() => setFilter(f.id)} aria-pressed={filter === f.id}
          className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${filter === f.id ? 'border-primary/40 bg-primary/15 text-foreground' : 'text-muted-foreground hover:bg-muted/40 hover:text-foreground'}`}>
          {f.label}{counts[f.id] ? <span className="ml-1.5 tabular-nums opacity-70">{counts[f.id]}</span> : null}</button>)}
      </div>
    </div>

    {/* ---------- list */}
    {loading && !page.items.length
      ? <div className="space-y-2" role="status" aria-label="Loading kid accounts">{[0, 1, 2].map(i => <div key={i} className="h-16 animate-pulse rounded-lg bg-muted/40" />)}</div>
      : page.items.length > 0
        ? <ul className="divide-y overflow-hidden rounded-xl border">{page.items.map(account => {
          const busy = busyId === account.user_id;
          return <li key={account.user_id} className={`flex items-center gap-3 px-3 py-3 transition-colors hover:bg-muted/30 ${busy ? 'opacity-60' : ''}`}>
            <button type="button" onClick={() => setViewing(account)} className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-none">
              <Avatar name={account.display_name} kid={account.status === 'active'} />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5"><span className="truncate text-sm font-medium">{account.display_name}</span><StatusPills account={account} /></span>
                <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                  <span className="font-mono text-foreground/80">{account.username}</span>
                  {account.guardian_name ? ` · Guardian ${account.guardian_name}` : ''}
                  <span className="hidden sm:inline"> · Last PC sign-in {when(account.last_login_at)}</span>
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className={`block text-sm font-semibold tabular-nums ${account.available_balance > 0 ? '' : 'text-muted-foreground'}`}>{rupees(account.available_balance)}</span>
                <span className="block text-[10px] text-muted-foreground">{account.reserved > 0 ? `${rupees(account.reserved)} in use` : 'balance'}</span>
                {(account.credit_due ?? 0) > 0 && <span className="block text-[10px] font-medium tabular-nums text-amber-300">{rupees(account.credit_due ?? 0)} due</span>}
              </span>
            </button>
            <span className="flex shrink-0 items-center gap-1">
              {can('wallet.topup') && <Button size="sm" variant="outline" className="hidden h-8 gap-1 px-2.5 text-xs sm:inline-flex" disabled={busy} onClick={() => topUp(account)}><IndianRupee className="h-3.5 w-3.5" aria-hidden />Top up</Button>}
              <RowMenu account={account} disabled={busy} canTopUp={can('wallet.topup')}
                onView={() => setViewing(account)} onTopUp={() => topUp(account)} onEdit={() => setDialog({kind:'edit', account})}
                onReset={() => setDialog({kind:'reset', account})} onToggle={() => { void toggleSignIn(account); }}
                onUnlock={() => { void unlock(account); }} onDelete={() => setDialog({kind:'delete', account})} />
            </span>
          </li>;
        })}</ul>
        : <div className="rounded-xl border border-dashed p-8 text-center">
          <Baby className="mx-auto h-8 w-8 text-muted-foreground/60" aria-hidden />
          {counts.all === 0 && !searching
            ? <><p className="mt-3 text-sm font-medium">No kid accounts yet</p><p className="mt-1 text-xs text-muted-foreground">Give players without a phone or email a PC username and password for this cafe.</p></>
            : <p className="mt-3 text-sm font-medium">{searching ? <>No kid account matches “{q.trim()}”</> : filter === 'locked' ? 'No locked accounts' : filter === 'disabled' ? 'Every kid can sign in' : 'Nothing here'}</p>}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {(filter !== 'all' || searching) && <Button size="sm" variant="outline" onClick={() => { setFilter('all'); setQ(''); }}>Show all kid accounts</Button>}
            {(counts.all === 0 || searching) && <Button size="sm" className="gap-1.5" onClick={() => setDialog({kind:'create'})}><Plus className="h-4 w-4" aria-hidden />New kid account</Button>}
          </div>
        </div>}

    {page.total > PAGE_SIZE && <footer className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
      <span>{from}–{to} of {page.total}</span>
      <span className="flex gap-2">
        <Button size="sm" variant="outline" className="gap-1" disabled={loading || offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}><ChevronLeft className="h-4 w-4" aria-hidden />Previous</Button>
        <Button size="sm" variant="outline" className="gap-1" disabled={loading || to >= page.total} onClick={() => setOffset(offset + PAGE_SIZE)}>Next<ChevronRight className="h-4 w-4" aria-hidden /></Button>
      </span>
    </footer>}

    {/* ---------- details */}
    <Sheet open={!!viewing} onOpenChange={open => { if(!open) setViewing(null); }}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        {viewing && <KidDetails cafeId={selectedCafeId} account={viewing} busy={busyId === viewing.user_id} canTopUp={can('wallet.topup')}
          credentials={credentials?.userId === viewing.user_id ? credentials : null} onHideCredentials={() => setCredentials(null)}
          onDuesChanged={() => { void load(); }}
          onTopUp={() => topUp(viewing)} onEdit={() => setDialog({kind:'edit', account:viewing})} onReset={() => setDialog({kind:'reset', account:viewing})}
          onToggle={() => { void toggleSignIn(viewing); }} onUnlock={() => { void unlock(viewing); }} onDelete={() => setDialog({kind:'delete', account:viewing})} />}
      </SheetContent>
    </Sheet>

    {/* ---------- create / edit / reset / delete */}
    <Dialog open={!!dialog} onOpenChange={open => { if(!open) setDialog(null); }}>
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
        {dialog?.kind === 'create' && <KidAccountForm cafeId={selectedCafeId} initialName={q.trim() && !/^\d+$/.test(q.trim()) ? q.trim() : ''} submitLabel="Create kid account"
          onCreated={(account, password, mustChange) => {
            setDialog(null); setQ(''); setFilter('all');
            setCredentials({userId:account.user_id, password, mustChange, reason:'created'});
            setViewing(account); setNotice(`${account.display_name}'s kid account is ready.`); void load();
          }} />}
        {dialog?.kind === 'edit' && <EditForm cafeId={selectedCafeId} account={dialog.account} onDone={next => { setDialog(null); applyChange(next, 'Changes saved.'); }} />}
        {dialog?.kind === 'reset' && <ResetForm cafeId={selectedCafeId} account={dialog.account} onDone={(next, password, mustChange) => {
          setDialog(null); setCredentials({userId:next.user_id, password, mustChange, reason:'reset'}); applyChange(next);
        }} />}
        {dialog?.kind === 'delete' && <DeleteForm cafeId={selectedCafeId} account={dialog.account} canTopUp={can('wallet.topup')}
          onOpenWallet={() => topUp(dialog.account)} onDone={() => {
            const name = dialog.account.display_name;
            setDialog(null); setViewing(null); setCredentials(null);
            setPage(current => ({...current, items:current.items.filter(item => item.user_id !== dialog.account.user_id)}));
            setNotice(`${name}'s kid account was deleted.`); void load();
          }} />}
      </DialogContent>
    </Dialog>
  </div>;
}

type Actions = {onView?:()=>void; onTopUp:()=>void; onEdit:()=>void; onReset:()=>void; onToggle:()=>void; onUnlock:()=>void; onDelete:()=>void};

function RowMenu({account, disabled, canTopUp, onView, onTopUp, onEdit, onReset, onToggle, onUnlock, onDelete}:{account:ManagedAccount; disabled:boolean; canTopUp:boolean} & Actions) {
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button size="icon" variant="ghost" className="h-8 w-8" disabled={disabled} aria-label={`Manage ${account.display_name}`}><MoreHorizontal className="h-4 w-4" /></Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-52">
      {onView && <DropdownMenuItem onSelect={onView}><UserRound className="mr-2 h-4 w-4" aria-hidden />View details</DropdownMenuItem>}
      {canTopUp && <DropdownMenuItem onSelect={onTopUp}><IndianRupee className="mr-2 h-4 w-4" aria-hidden />Top up wallet</DropdownMenuItem>}
      <DropdownMenuItem onSelect={onReset}><KeyRound className="mr-2 h-4 w-4" aria-hidden />Reset password</DropdownMenuItem>
      <DropdownMenuItem onSelect={onEdit}><Pencil className="mr-2 h-4 w-4" aria-hidden />Edit details</DropdownMenuItem>
      {account.locked && <DropdownMenuItem onSelect={onUnlock}><LockOpen className="mr-2 h-4 w-4" aria-hidden />Unlock</DropdownMenuItem>}
      <DropdownMenuItem onSelect={onToggle}><Power className="mr-2 h-4 w-4" aria-hidden />{account.status === 'active' ? 'Turn PC sign-in off' : 'Turn PC sign-in on'}</DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={onDelete} className="text-destructive focus:text-destructive"><Trash2 className="mr-2 h-4 w-4" aria-hidden />Delete account</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}

function Detail({label, children}:{label:string; children:React.ReactNode}) {
  return <div className="min-w-0"><dt className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</dt><dd className="mt-0.5 truncate text-sm">{children}</dd></div>;
}

function KidDetails({cafeId, account, busy, canTopUp, credentials, onHideCredentials, onDuesChanged, onTopUp, onEdit, onReset, onToggle, onUnlock, onDelete}:{
  cafeId:string|number; account:ManagedAccount; busy:boolean; canTopUp:boolean; credentials:Credentials|null; onHideCredentials:()=>void; onDuesChanged?:()=>void;
} & Actions) {
  const [ledger,setLedger] = useState<LedgerEntry[]|null>(null);
  const [ledgerError,setLedgerError] = useState('');
  useEffect(() => {
    let active = true;
    setLedger(null); setLedgerError('');
    if(!canTopUp) return;
    cafeCall<{ledger:LedgerEntry[]}>(`/${cafeId}/wallets/${account.user_id}`)
      .then(result => { if(active) setLedger(result.ledger.slice(0, 8)); })
      .catch(e => { if(active) setLedgerError(e instanceof Error ? e.message : 'Could not load wallet history'); });
    return () => { active = false; };
  }, [cafeId, account.user_id, canTopUp]);

  return <div className="space-y-5">
    <SheetHeader className="space-y-3 text-left">
      <div className="flex items-center gap-3">
        <Avatar name={account.display_name} kid />
        <div className="min-w-0">
          <SheetTitle className="truncate">{account.display_name}</SheetTitle>
          <SheetDescription className="font-mono">{account.username}</SheetDescription>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5"><KidBadge />{account.status === 'active' && !account.locked && <Pill tone="muted">Can sign in</Pill>}<StatusPills account={account} /></div>
    </SheetHeader>

    {credentials && <CredentialCard username={account.username} password={credentials.password} mustChange={credentials.mustChange} reason={credentials.reason} onClose={onHideCredentials} />}

    <div className="rounded-xl border bg-muted/20 p-4">
      <div className="flex items-end justify-between gap-3">
        <div><p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Wallet balance</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{rupees(account.available_balance)}</p>
          {account.reserved > 0 && <p className="text-xs text-muted-foreground">{rupees(account.reserved)} held for a PC session</p>}</div>
        {canTopUp && <Button className="gap-1.5" disabled={busy} onClick={onTopUp}><Wallet className="h-4 w-4" aria-hidden />Top up</Button>}
      </div>
    </div>

    <KidSessionDues cafeId={cafeId} path={`/${cafeId}/managed-accounts/${account.user_id}/dues`} canCollect={canTopUp} onChanged={onDuesChanged} />

    <div className="grid grid-cols-2 gap-2">
      <Button variant="outline" className="justify-start gap-2" disabled={busy} onClick={onReset}><KeyRound className="h-4 w-4" aria-hidden />Reset password</Button>
      <Button variant="outline" className="justify-start gap-2" disabled={busy} onClick={onEdit}><Pencil className="h-4 w-4" aria-hidden />Edit details</Button>
      <Button variant="outline" className="justify-start gap-2" disabled={busy} onClick={onToggle}><Power className="h-4 w-4" aria-hidden />{account.status === 'active' ? 'Turn sign-in off' : 'Turn sign-in on'}</Button>
      {account.locked
        ? <Button variant="outline" className="justify-start gap-2 text-amber-300" disabled={busy} onClick={onUnlock}><LockOpen className="h-4 w-4" aria-hidden />Unlock</Button>
        : <Button variant="outline" className="justify-start gap-2 text-destructive hover:text-destructive" disabled={busy} onClick={onDelete}><Trash2 className="h-4 w-4" aria-hidden />Delete</Button>}
    </div>

    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border p-4">
      <Detail label="Hash ID">#{account.user_id}</Detail>
      <Detail label="Age">{account.is_minor ? 'Under 18' : '18 or older'}</Detail>
      <Detail label="Guardian">{account.guardian_name || '—'}</Detail>
      <Detail label="Guardian phone">{account.guardian_phone ? <a className="hover:underline" href={`tel:${account.guardian_phone.replace(/[^\d+]/g, '')}`}>{account.guardian_phone}</a> : '—'}</Detail>
      <Detail label="Last PC sign-in">{when(account.last_login_at)}</Detail>
      <Detail label="Password set">{when(account.password_changed_at)}</Detail>
      <Detail label="Created by">{account.created_by}</Detail>
      <Detail label="Created on">{when(account.created_at)}</Detail>
      {account.locked && <div className="col-span-2"><Detail label="Locked until">{when(account.locked_until)}</Detail></div>}
      {account.notes && <div className="col-span-2"><dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Note for staff</dt><dd className="mt-0.5 whitespace-pre-wrap text-sm">{account.notes}</dd></div>}
    </dl>

    {canTopUp && <section className="space-y-2">
      <h3 className="text-xs font-semibold">Recent wallet activity</h3>
      {ledgerError && <p className="text-xs text-destructive">{ledgerError}</p>}
      {!ledger && !ledgerError && <div className="space-y-1.5">{[0, 1].map(i => <div key={i} className="h-9 animate-pulse rounded-md bg-muted/40" />)}</div>}
      {ledger && ledger.length === 0 && <p className="text-xs text-muted-foreground">No wallet activity yet.</p>}
      {ledger && ledger.length > 0 && <ul className="divide-y rounded-lg border text-xs">{ledger.map(entry => <li key={entry.id} className="flex items-center justify-between gap-3 px-3 py-2">
        <span className="min-w-0"><span className="block truncate font-medium">{activityLabel(entry.kind)}</span>
          <span className="block truncate text-muted-foreground">{new Date(entry.created_at).toLocaleString('en-IN', {dateStyle:'medium', timeStyle:'short'})} · {entry.actor_name}</span></span>
        <span className="shrink-0 font-semibold tabular-nums">{rupees(entry.amount)}</span>
      </li>)}</ul>}
    </section>}
  </div>;
}

function DeleteForm({cafeId, account, canTopUp, onOpenWallet, onDone}:{cafeId:string|number; account:ManagedAccount; canTopUp:boolean; onOpenWallet:()=>void; onDone:()=>void}) {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [typed,setTyped] = useState('');
  const hasMoney = account.balance > 0 || account.reserved > 0;
  const confirmed = typed.trim().toLowerCase() === account.username.toLowerCase();
  async function remove() {
    if(busy) return;
    setBusy(true); setError('');
    try { await cafeCall(`/${cafeId}/managed-accounts/${account.user_id}`, undefined, 'DELETE'); onDone(); }
    catch(e) { setError(e instanceof Error ? e.message : 'Could not delete'); }
    finally { setBusy(false); }
  }
  return <form className="space-y-4" onSubmit={e => { e.preventDefault(); void remove(); }}>
    <DialogHeader><DialogTitle className="flex items-center gap-2"><Trash2 className="h-5 w-5 text-destructive" aria-hidden />Delete kid account</DialogTitle>
      <DialogDescription>{account.display_name} · <span className="font-mono">{account.username}</span>. They can no longer sign in on this cafe&apos;s PCs, and the username is freed. Past payments stay in your reports.</DialogDescription></DialogHeader>
    {hasMoney
      ? <div className="space-y-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
        <p>{account.reserved > 0 ? `${rupees(account.reserved)} is held for a PC session right now. End the session first.` : `${account.display_name} still has ${rupees(account.balance)} in their wallet. Refund or use it before deleting, so no money is left behind.`}</p>
        <p className="text-muted-foreground">To just stop them signing in, turn PC sign-in off instead. The balance is kept.</p>
        {canTopUp && account.reserved === 0 && <Button type="button" size="sm" variant="outline" onClick={onOpenWallet}>Open their wallet</Button>}
      </div>
      : <label className="block space-y-1.5 text-xs font-medium">Type <span className="font-mono">{account.username}</span> to confirm
        <Input autoFocus value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" spellCheck={false} className="h-10 font-mono" /></label>}
    {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
    <Button type="submit" disabled={busy || hasMoney || !confirmed} className="h-10 w-full bg-red-700 text-white hover:bg-red-800">{busy ? 'Deleting…' : 'Delete kid account'}</Button>
  </form>;
}
