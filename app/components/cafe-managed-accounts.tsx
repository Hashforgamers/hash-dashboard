'use client';
import {useCallback, useEffect, useState} from 'react';
import {cafeCall, rupees} from '@/lib/cafe-api';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription} from '@/components/ui/dialog';
import type {CafeGamer} from './cafe-gamer-search';

/** Cafe-managed accounts: kids (or anyone) without a phone, email or the Hash app.
 * Staff create the account here, top it up like any cafe wallet, and the player signs in
 * on a cafe PC with the username and password. Staff can reset the password at any time. */
export type ManagedAccount = {
  user_id:number; vendor_id:number; username:string; display_name:string; is_minor:boolean;
  guardian_name:string|null; guardian_phone:string|null; notes:string|null; status:'active'|'disabled';
  must_change_password:boolean; locked:boolean; locked_until:string|null; password_changed_at:string|null;
  last_login_at:string|null; created_by:string; created_at:string|null;
  balance:number; reserved:number; available_balance:number;
};

type Credentials = {title:string; username:string; password:string; mustChange:boolean};
type Mode = {kind:'create'} | {kind:'edit'; account:ManagedAccount} | {kind:'reset'; account:ManagedAccount} | null;

const when = (value:string|null) => value ? new Date(value).toLocaleString('en-IN', {dateStyle:'medium', timeStyle:'short'}) : '—';

export function asCafeGamer(account:ManagedAccount):CafeGamer {
  return {id:account.user_id, name:account.display_name, game_username:account.username, phone:null, email:null,
    is_cafe_customer:true, contact_masked:false};
}

export function CafeManagedAccounts({cafeId, disabled, onTopUp}:{cafeId:string|number; disabled:boolean; onTopUp:(gamer:CafeGamer)=>void}) {
  const [query,setQuery] = useState('');
  const [rows,setRows] = useState<ManagedAccount[]>([]);
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState('');
  const [mode,setMode] = useState<Mode>(null);
  const [credentials,setCredentials] = useState<Credentials|null>(null);
  const [open,setOpen] = useState(false);

  const load = useCallback(async (q:string) => {
    setLoading(true); setError('');
    try { setRows((await cafeCall<{items:ManagedAccount[]}>(`/${cafeId}/managed-accounts?q=${encodeURIComponent(q)}`)).items); }
    catch(e) { setError(e instanceof Error ? e.message : 'Could not load accounts'); }
    finally { setLoading(false); }
  }, [cafeId]);

  useEffect(() => {
    if(!open) return;
    const timer = setTimeout(() => { void load(query.trim()); }, 250);
    return () => clearTimeout(timer);
  }, [open, query, load]);

  function saved(account:ManagedAccount) {
    setRows(current => {
      const others = current.filter(row => row.user_id !== account.user_id);
      return [account, ...others];
    });
  }

  return <details className="rounded-lg border bg-card p-3" open={open} onToggle={e => setOpen((e.target as HTMLDetailsElement).open)}>
    <summary className="cursor-pointer text-xs font-medium">Kids &amp; cafe-managed accounts
      <span className="ml-2 font-normal text-muted-foreground">No phone or email? Create a PC login for them.</span></summary>
    <div className="mt-3 space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-[200px] flex-1 space-y-1.5 text-xs font-medium">Find account
          <Input value={query} onChange={e => setQuery(e.target.value)} className="h-9 text-sm" autoComplete="off"
            placeholder="Name, username, guardian or Hash ID" /></label>
        <Button size="sm" disabled={disabled} onClick={() => setMode({kind:'create'})}>New account</Button>
      </div>
      {loading && <p role="status" className="text-xs text-muted-foreground">Loading…</p>}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      {!loading && !error && rows.length === 0 && <p className="text-xs text-muted-foreground">
        {query.trim() ? 'No managed account matches.' : 'No managed accounts yet.'}</p>}
      {rows.length > 0 && <div className="max-h-96 overflow-auto rounded-md border"><table className="w-full text-left text-xs">
        <thead className="sticky top-0 bg-background"><tr><th className="p-2">Player</th><th className="p-2">PC login</th>
          <th className="p-2">Guardian</th><th className="p-2 text-right">Balance</th><th className="p-2"><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>{rows.map(row => <tr className="border-t align-top" key={row.user_id}>
          <td className="p-2"><div className="font-medium">{row.display_name}</div>
            <div className="text-muted-foreground">#{row.user_id}{row.is_minor ? ' · Minor' : ''}</div></td>
          <td className="p-2"><div className="font-mono">{row.username}</div>
            {row.status === 'disabled' && <span className="mt-1 inline-block rounded bg-muted px-1.5 py-0.5 text-[10px]">Disabled</span>}
            {row.locked && <span className="mt-1 inline-block rounded bg-destructive/10 px-1.5 py-0.5 text-[10px] text-destructive">Locked after wrong passwords</span>}
            {row.must_change_password && <span className="mt-1 block text-[10px] text-muted-foreground">Must set a new password at the PC</span>}
            <span className="block text-[10px] text-muted-foreground">Last PC sign-in: {when(row.last_login_at)}</span></td>
          <td className="p-2"><div>{row.guardian_name || '—'}</div><div className="text-muted-foreground">{row.guardian_phone || ''}</div></td>
          <td className="p-2 text-right tabular-nums">{rupees(row.available_balance)}</td>
          <td className="p-2"><div className="flex flex-col items-end gap-1">
            <Button variant="outline" size="sm" disabled={disabled || row.status !== 'active'} onClick={() => onTopUp(asCafeGamer(row))}>Top up</Button>
            <Button variant="ghost" size="sm" disabled={disabled} onClick={() => setMode({kind:'reset', account:row})}>Reset password</Button>
            <Button variant="ghost" size="sm" disabled={disabled} onClick={() => setMode({kind:'edit', account:row})}>Edit</Button>
          </div></td>
        </tr>)}</tbody></table></div>}
    </div>
    <Dialog open={mode !== null} onOpenChange={value => { if(!value) setMode(null); }}>
      <DialogContent className="max-h-[85dvh] max-w-lg overflow-y-auto">
        {mode?.kind === 'create' && <CreateForm cafeId={cafeId} onDone={(account, password, mustChange) => {
          saved(account); setMode(null);
          setCredentials({title:'Account created', username:account.username, password, mustChange});
        }} />}
        {mode?.kind === 'edit' && <EditForm cafeId={cafeId} account={mode.account} onDone={account => { saved(account); setMode(null); }} />}
        {mode?.kind === 'reset' && <ResetForm cafeId={cafeId} account={mode.account} onDone={(account, password, mustChange) => {
          saved(account); setMode(null);
          setCredentials({title:'Password reset', username:account.username, password, mustChange});
        }} />}
      </DialogContent>
    </Dialog>
    <Dialog open={credentials !== null} onOpenChange={value => { if(!value) setCredentials(null); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>{credentials?.title}</DialogTitle>
          <DialogDescription>Give these to the player now. The password is not shown again.</DialogDescription></DialogHeader>
        {credentials && <div className="space-y-2 rounded-md border bg-muted/30 p-3 text-sm">
          <div className="flex justify-between gap-3"><span className="text-muted-foreground">Username</span><span className="font-mono font-semibold">{credentials.username}</span></div>
          <div className="flex justify-between gap-3"><span className="text-muted-foreground">Password</span><span className="font-mono font-semibold">{credentials.password}</span></div>
          {credentials.mustChange && <p className="text-xs text-muted-foreground">They will be asked to choose a new password the first time they sign in at a PC.</p>}
        </div>}
        <Button onClick={() => setCredentials(null)}>Done</Button>
      </DialogContent>
    </Dialog>
  </details>;
}

function useSubmit() {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function submit(fn:() => Promise<void>) {
    if(busy) return;
    setBusy(true); setError('');
    try { await fn(); } catch(e) { setError(e instanceof Error ? e.message : 'Request failed'); }
    finally { setBusy(false); }
  }
  return {busy, error, submit};
}

function Field({label, hint, children}:{label:string; hint?:string; children:React.ReactNode}) {
  return <label className="block space-y-1.5 text-xs font-medium">{label}{children}
    {hint && <span className="block text-[11px] font-normal text-muted-foreground">{hint}</span>}</label>;
}

function PasswordChoice({value, onChange, mustChange, onMustChange}:{value:string; onChange:(v:string)=>void; mustChange:boolean; onMustChange:(v:boolean)=>void}) {
  return <>
    <Field label="Password" hint="6–64 characters. Leave blank to generate an easy-to-read 8-character password.">
      <Input value={value} onChange={e => onChange(e.target.value)} autoComplete="new-password" className="font-mono" />
    </Field>
    <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5" checked={mustChange} onChange={e => onMustChange(e.target.checked)} />
      <span>Ask them to choose their own password at the PC<span className="block text-[11px] text-muted-foreground">Only works on PCs running a kiosk version with password sign-in and change.</span></span></label>
  </>;
}

function CreateForm({cafeId, onDone}:{cafeId:string|number; onDone:(a:ManagedAccount, password:string, mustChange:boolean)=>void}) {
  const {busy, error, submit} = useSubmit();
  const [name,setName] = useState('');
  const [username,setUsername] = useState('');
  const [password,setPassword] = useState('');
  const [mustChange,setMustChange] = useState(false);
  const [isMinor,setIsMinor] = useState(true);
  const [guardian,setGuardian] = useState('');
  const [guardianPhone,setGuardianPhone] = useState('');
  const [notes,setNotes] = useState('');
  return <form className="space-y-3" onSubmit={e => { e.preventDefault(); void submit(async () => {
    const result = await cafeCall<{account:ManagedAccount; temporary_password:string|null}>(`/${cafeId}/managed-accounts`, {
      display_name:name, username, password:password || null, require_password_change:mustChange, is_minor:isMinor,
      guardian_name:guardian || null, guardian_phone:guardianPhone || null, notes:notes || null});
    onDone(result.account, result.temporary_password ?? password, mustChange);
  }); }}>
    <DialogHeader><DialogTitle>New cafe-managed account</DialogTitle>
      <DialogDescription>For players without a phone or email. They sign in on this cafe&apos;s PCs only.</DialogDescription></DialogHeader>
    <Field label="Player name"><Input required maxLength={80} value={name} onChange={e => setName(e.target.value)} /></Field>
    <Field label="PC username" hint="3–24 letters, numbers, dot, dash or underscore. Unique at this cafe; not case-sensitive.">
      <Input required minLength={3} maxLength={24} pattern="[A-Za-z0-9][A-Za-z0-9._\-]{2,23}" value={username}
        onChange={e => setUsername(e.target.value.replace(/\s/g, ''))} autoComplete="off" className="font-mono" /></Field>
    <PasswordChoice value={password} onChange={setPassword} mustChange={mustChange} onMustChange={setMustChange} />
    <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={isMinor} onChange={e => setIsMinor(e.target.checked)} />Player is a minor</label>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Guardian name (optional)"><Input maxLength={120} value={guardian} onChange={e => setGuardian(e.target.value)} /></Field>
      <Field label="Guardian phone (optional)"><Input inputMode="tel" maxLength={20} value={guardianPhone} onChange={e => setGuardianPhone(e.target.value)} /></Field>
    </div>
    <Field label="Notes for staff (optional)"><Input maxLength={500} value={notes} onChange={e => setNotes(e.target.value)} /></Field>
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    <Button type="submit" disabled={busy} className="w-full">{busy ? 'Creating…' : 'Create account'}</Button>
  </form>;
}

function EditForm({cafeId, account, onDone}:{cafeId:string|number; account:ManagedAccount; onDone:(a:ManagedAccount)=>void}) {
  const {busy, error, submit} = useSubmit();
  const [name,setName] = useState(account.display_name);
  const [isMinor,setIsMinor] = useState(account.is_minor);
  const [guardian,setGuardian] = useState(account.guardian_name ?? '');
  const [guardianPhone,setGuardianPhone] = useState(account.guardian_phone ?? '');
  const [notes,setNotes] = useState(account.notes ?? '');
  const [active,setActive] = useState(account.status === 'active');
  const save = (extra:Record<string, unknown> = {}) => submit(async () => {
    const result = await cafeCall<{account:ManagedAccount}>(`/${cafeId}/managed-accounts/${account.user_id}`, {
      display_name:name, is_minor:isMinor, guardian_name:guardian || null, guardian_phone:guardianPhone || null,
      notes:notes || null, status:active ? 'active' : 'disabled', ...extra}, 'PATCH');
    onDone(result.account);
  });
  return <form className="space-y-3" onSubmit={e => { e.preventDefault(); void save(); }}>
    <DialogHeader><DialogTitle>Edit {account.display_name}</DialogTitle>
      <DialogDescription>PC username <span className="font-mono">{account.username}</span> · created by {account.created_by} on {when(account.created_at)}</DialogDescription></DialogHeader>
    <Field label="Player name"><Input required maxLength={80} value={name} onChange={e => setName(e.target.value)} /></Field>
    <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={isMinor} onChange={e => setIsMinor(e.target.checked)} />Player is a minor</label>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Guardian name"><Input maxLength={120} value={guardian} onChange={e => setGuardian(e.target.value)} /></Field>
      <Field label="Guardian phone"><Input inputMode="tel" maxLength={20} value={guardianPhone} onChange={e => setGuardianPhone(e.target.value)} /></Field>
    </div>
    <Field label="Notes for staff"><Input maxLength={500} value={notes} onChange={e => setNotes(e.target.value)} /></Field>
    <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5" checked={active} onChange={e => setActive(e.target.checked)} />
      <span>Allow PC sign-in<span className="block text-[11px] text-muted-foreground">Untick to block this account from signing in. The wallet balance is kept.</span></span></label>
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
      {account.locked && <Button type="button" variant="outline" disabled={busy} onClick={() => { void save({unlock:true}); }}>Unlock sign-in</Button>}
    </div>
  </form>;
}

function ResetForm({cafeId, account, onDone}:{cafeId:string|number; account:ManagedAccount; onDone:(a:ManagedAccount, password:string, mustChange:boolean)=>void}) {
  const {busy, error, submit} = useSubmit();
  const [password,setPassword] = useState('');
  const [mustChange,setMustChange] = useState(false);
  return <form className="space-y-3" onSubmit={e => { e.preventDefault(); void submit(async () => {
    const result = await cafeCall<{account:ManagedAccount; temporary_password:string|null}>(
      `/${cafeId}/managed-accounts/${account.user_id}/password`, {new_password:password || null, require_password_change:mustChange});
    onDone(result.account, result.temporary_password ?? password, mustChange);
  }); }}>
    <DialogHeader><DialogTitle>Reset password for {account.display_name}</DialogTitle>
      <DialogDescription>The old password stops working right away and any lock from wrong passwords is cleared. This is recorded in staff activity.</DialogDescription></DialogHeader>
    <PasswordChoice value={password} onChange={setPassword} mustChange={mustChange} onMustChange={setMustChange} />
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    <Button type="submit" disabled={busy} className="w-full">{busy ? 'Resetting…' : 'Reset password'}</Button>
  </form>;
}
