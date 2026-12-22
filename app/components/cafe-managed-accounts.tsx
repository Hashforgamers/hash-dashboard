'use client';
import {useEffect, useMemo, useRef, useState} from 'react';
import Link from '@/components/ui/app-link';
import {Search, Plus, KeyRound, Pencil, Copy, Check, RefreshCw, Lock, UserRound, Baby, X, ChevronDown, List} from 'lucide-react';
import {cafeCall, rupees} from '@/lib/cafe-api';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription} from '@/components/ui/dialog';
import type {CafeGamer} from './cafe-gamer-search';
import { lengthError, nameError, normalizeIndianMobile, phoneError, sanitizePhoneInput } from '@/lib/validation';

/** One desk search for every player. Kids (or anyone without a phone, email or the Hash app) get a
 * cafe-managed account with a PC username and password, created in one step and topped up right away. */
export type ManagedAccount = {
  user_id:number; vendor_id:number; username:string; display_name:string; is_minor:boolean;
  guardian_name:string|null; guardian_phone:string|null; notes:string|null; status:'active'|'disabled';
  must_change_password:boolean; locked:boolean; locked_until:string|null; password_changed_at:string|null;
  last_login_at:string|null; created_by:string; created_at:string|null;
  balance:number; reserved:number; available_balance:number;
  /** Paise owed for kid PC sessions ended without payment (also on Gamer credit). */
  credit_due?:number|null;
};
export type DeskGamer = CafeGamer & {managed?:ManagedAccount; credentials?:{password:string; mustChange:boolean; reason:'created'|'reset'}};

const PLACEHOLDER_DOMAIN = '@managed.hashforgamers.invalid';
const searchable = (q:string) => q.length >= 2 || /^\d+$/.test(q);
const initials = (name:string) => name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() ?? '').join('') || '?';
export const when = (value:string|null) => value ? new Date(value).toLocaleString('en-IN', {dateStyle:'medium', timeStyle:'short'}) : 'never';

export function asDeskGamer(account:ManagedAccount, credentials?:DeskGamer['credentials']):DeskGamer {
  return {id:account.user_id, name:account.display_name, game_username:account.username, phone:null, email:null,
    is_cafe_customer:true, contact_masked:false, managed:account, credentials};
}

/** Suggest a PC username from the player's name: "Aarav Sharma" → "aarav.s". */
export function suggestUsername(name:string) {
  const parts = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s]/g, '').trim().split(/\s+/).filter(Boolean);
  if(!parts.length) return '';
  const base = parts.length > 1 ? `${parts[0]}.${parts[parts.length - 1][0]}` : parts[0];
  return (base.length < 3 ? base.padEnd(3, '0') : base).slice(0, 24);
}

export function generatePassword() {
  // Easy to read aloud at the desk: no 0/O/1/l/I.
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const values = new Uint32Array(8);
  crypto.getRandomValues(values);
  return Array.from(values, value => alphabet[value % alphabet.length]).join('');
}

export function Avatar({name, kid}:{name:string; kid?:boolean}) {
  return <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${kid ? 'bg-violet-500/15 text-violet-300 ring-1 ring-violet-500/30' : 'bg-muted text-foreground/80'}`}>{initials(name)}</span>;
}

export function KidBadge({children = 'Kid · PC login'}:{children?:React.ReactNode}) {
  return <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] font-medium text-violet-300 ring-1 ring-violet-500/30"><Baby className="h-3 w-3" aria-hidden />{children}</span>;
}

// ------------------------------------------------------------------ unified search

export function DeskGamerSearch({cafeId, disabled, canManage, onSelect}:{cafeId:string|number; disabled:boolean; canManage:boolean; onSelect:(gamer:DeskGamer)=>void}) {
  const [query,setQuery] = useState('');
  const [gamers,setGamers] = useState<CafeGamer[]>([]);
  const [kids,setKids] = useState<ManagedAccount[]>([]);
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState('');
  const [creating,setCreating] = useState<string|null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { inputRef.current?.focus(); }, []);

  useEffect(() => {
    let active = true;
    setError('');
    const q = query.trim();
    if(!searchable(q)) { setGamers([]); setKids([]); setLoading(false); return; }
    setLoading(true);
    const timer = setTimeout(() => {
      Promise.allSettled([
        cafeCall<CafeGamer[]>(`/${cafeId}/gamers?q=${encodeURIComponent(q)}`),
        canManage ? cafeCall<{items:ManagedAccount[]}>(`/${cafeId}/managed-accounts?q=${encodeURIComponent(q)}`).then(r => r.items) : Promise.resolve([] as ManagedAccount[]),
      ]).then(([g, k]) => {
        if(!active) return;
        setGamers(g.status === 'fulfilled' ? g.value : []);
        setKids(k.status === 'fulfilled' ? k.value : []);
        if(g.status === 'rejected' && k.status === 'rejected') setError(g.reason instanceof Error ? g.reason.message : 'Search failed');
      }).finally(() => { if(active) setLoading(false); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [query, cafeId, canManage]);

  // Kid accounts appear once, with their PC username, never as a masked placeholder gamer.
  const rows = useMemo(() => {
    const kidIds = new Set(kids.map(kid => kid.user_id));
    const regular = gamers.filter(gamer => !kidIds.has(gamer.id) && !(gamer.email ?? '').endsWith(PLACEHOLDER_DOMAIN));
    return [...kids.map(kid => asDeskGamer(kid)), ...regular] as DeskGamer[];
  }, [gamers, kids]);
  const q = query.trim();
  const choose = (gamer:DeskGamer) => { onSelect(gamer); setQuery(''); };

  return <div className="space-y-3">
    <div className="flex items-center gap-2">
      <div className="relative flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input ref={inputRef} aria-label="Find gamer" disabled={disabled} value={query} onChange={e => setQuery(e.target.value)}
          onKeyDown={e => { if(e.key === 'Enter' && rows.length === 1) choose(rows[0]); }}
          className="h-11 pl-9 text-sm" autoComplete="off" placeholder="Name, phone or Hash ID" title="Search by name, phone, email, PC username or Hash ID" />
      </div>
      {canManage && <Button type="button" variant="outline" className="h-11 gap-1.5 whitespace-nowrap" disabled={disabled} onClick={() => setCreating(searchable(q) && !/^\d+$/.test(q) ? q : '')}>
        <Plus className="h-4 w-4" aria-hidden />Kid account</Button>}
    </div>
    {!searchable(q) && <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground"><span>Type at least 2 letters. No phone or email? Use <span className="font-medium text-foreground/80">Kid account</span> to give them a PC login.</span>
      {canManage && <Link href="/kid-accounts" className="inline-flex items-center gap-1 font-medium text-violet-300 hover:text-violet-200 hover:underline"><List className="h-3.5 w-3.5" aria-hidden />All kid accounts</Link>}</p>}
    {loading && <div className="space-y-2" role="status" aria-label="Searching">{[0, 1].map(i => <div key={i} className="h-14 animate-pulse rounded-lg bg-muted/40" />)}</div>}
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    {!loading && !error && searchable(q) && rows.length === 0 && <div className="rounded-lg border border-dashed p-4 text-center">
      <p className="text-sm font-medium">No one found for “{q}”</p>
      <p className="mt-1 text-xs text-muted-foreground">Try a phone number or Hash ID.</p>
      {canManage && !/^\d+$/.test(q) && <Button size="sm" className="mt-3 gap-1.5" disabled={disabled} onClick={() => setCreating(q)}><Plus className="h-4 w-4" aria-hidden />Create kid account for “{q}”</Button>}
    </div>}
    {!loading && rows.length > 0 && <ul className="divide-y overflow-hidden rounded-lg border">{rows.map(row => {
      const kid = row.managed;
      const blocked = kid?.status === 'disabled';
      return <li key={row.id}><button type="button" disabled={disabled} onClick={() => choose(row)}
        className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50">
        <Avatar name={row.name || '?'} kid={!!kid} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2"><span className="truncate text-sm font-medium">{row.name || 'Gamer'}</span>
            {kid && <KidBadge />}{blocked && <span className="text-[10px] text-muted-foreground">Sign-in off</span>}
            {kid?.locked && <span className="inline-flex items-center gap-1 text-[10px] text-amber-400"><Lock className="h-3 w-3" aria-hidden />Locked</span>}</span>
          <span className="block truncate text-xs text-muted-foreground">{kid
            ? <><span className="font-mono">{kid.username}</span>{kid.guardian_name ? ` · Guardian ${kid.guardian_name}` : ''}</>
            : <>{row.phone || row.email || 'No contact'}{row.contact_masked ? ' · new to this cafe' : ''}</>} · #{row.id}</span>
        </span>
        {kid ? <span className="text-right"><span className="block text-sm font-semibold tabular-nums">{rupees(kid.available_balance)}</span><span className="block text-[10px] text-muted-foreground">balance</span></span>
          : <span className="text-xs font-medium text-primary">Select</span>}
      </button></li>;
    })}</ul>}
    <Dialog open={creating !== null} onOpenChange={value => { if(!value) setCreating(null); }}>
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
        {creating !== null && <KidAccountForm cafeId={cafeId} initialName={creating} onCreated={(account, password, mustChange) => {
          setCreating(null);
          choose(asDeskGamer(account, {password, mustChange, reason:'created'}));
        }} />}
      </DialogContent>
    </Dialog>
  </div>;
}

// ------------------------------------------------------------------ create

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

function Field({label, hint, error, children}:{label:string; hint?:React.ReactNode; error?:string|null; children:React.ReactNode}) {
  return <label className="block space-y-1.5 text-xs font-medium">{label}{children}
    {error
      ? <span role="alert" className="block text-[11px] font-medium text-red-400">{error}</span>
      : hint && <span className="block text-[11px] font-normal text-muted-foreground">{hint}</span>}</label>;
}

/** PC username: 3-24 of a-z, 0-9, dot, dash or underscore, starting with a letter or digit. */
export function usernameError(value:string) {
  if(!value) return null;
  return /^[a-z0-9][a-z0-9._-]{2,23}$/.test(value) ? null : 'Use 3-24 letters, digits, dot, dash or underscore';
}

/** Kid PC password: 6-64 characters, no spaces. */
export function kidPasswordError(value:string) {
  if(!value) return 'Enter a password';
  if(/\s/.test(value)) return 'Password cannot contain spaces';
  return value.length < 6 ? 'Password must be at least 6 characters' : value.length > 64 ? 'Password must be at most 64 characters' : null;
}

/** Errors for the kid create / edit forms. */
function kidErrors(f:{name:string; guardian:string; guardianPhone:string; notes:string; username?:string; password?:string}) {
  const errors = {
    name: f.name.trim() ? nameError(f.name, {label:'Player name', max:80}) : null,
    guardian: nameError(f.guardian, {label:'Guardian name', required:false, max:120}),
    guardianPhone: phoneError(f.guardianPhone, {required:false}),
    notes: lengthError(f.notes, {label:'Note', max:500}),
    username: f.username === undefined ? null : usernameError(f.username),
    password: f.password === undefined ? null : kidPasswordError(f.password),
  };
  return {errors, invalid:Object.values(errors).some(Boolean) || !f.name.trim() || (f.username !== undefined && f.username.length < 3)};
}

function PasswordInput({value, onChange}:{value:string; onChange:(v:string)=>void}) {
  return <div className="flex gap-2">
    <Input value={value} onChange={e => onChange(e.target.value)} autoComplete="new-password" spellCheck={false} className="h-10 font-mono tracking-wider" />
    <Button type="button" variant="outline" size="icon" className="h-10 w-10 shrink-0" title="New password" aria-label="Generate a new password" onClick={() => onChange(generatePassword())}><RefreshCw className="h-4 w-4" /></Button>
  </div>;
}

export function KidAccountForm({cafeId, initialName, onCreated, submitLabel = 'Create and top up'}:{cafeId:string|number; initialName:string; onCreated:(a:ManagedAccount, password:string, mustChange:boolean)=>void; submitLabel?:string}) {
  const {busy, error, submit} = useSubmit();
  const [name,setName] = useState(initialName);
  const [username,setUsername] = useState(suggestUsername(initialName));
  const [usernameEdited,setUsernameEdited] = useState(false);
  const [password,setPassword] = useState(generatePassword);
  const [more,setMore] = useState(false);
  const [guardian,setGuardian] = useState('');
  const [guardianPhone,setGuardianPhone] = useState('');
  const [isMinor,setIsMinor] = useState(true);
  const [mustChange,setMustChange] = useState(false);
  const [notes,setNotes] = useState('');
  const check = kidErrors({name, guardian, guardianPhone, notes, username, password});
  const fe = check.errors;
  const hiddenError = !more && (fe.guardian || fe.guardianPhone || fe.notes);
  return <form className="space-y-4" onSubmit={e => { e.preventDefault(); if(check.invalid) return; void submit(async () => {
    const result = await cafeCall<{account:ManagedAccount; temporary_password:string|null}>(`/${cafeId}/managed-accounts`, {
      display_name:name.trim().replace(/\s+/g, ' '), username, password, require_password_change:mustChange, is_minor:isMinor,
      guardian_name:guardian.trim() || null, guardian_phone:normalizeIndianMobile(guardianPhone) || null, notes:notes.trim() || null});
    onCreated(result.account, result.temporary_password ?? password, mustChange);
  }); }}>
    <DialogHeader><DialogTitle className="flex items-center gap-2"><Baby className="h-5 w-5 text-violet-300" aria-hidden />New kid account</DialogTitle>
      <DialogDescription>For players without a phone or email. They sign in on this cafe&apos;s PCs with this username and password.</DialogDescription></DialogHeader>
    <Field label="Player name" error={fe.name}><Input autoFocus required maxLength={80} aria-invalid={Boolean(fe.name) || undefined} value={name} className="h-10"
      onChange={e => { setName(e.target.value); if(!usernameEdited) setUsername(suggestUsername(e.target.value)); }} /></Field>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="PC username" error={fe.username}><Input required aria-invalid={Boolean(fe.username) || undefined} minLength={3} maxLength={24} pattern="[A-Za-z0-9][A-Za-z0-9._\-]{2,23}" value={username}
        onChange={e => { setUsername(e.target.value.replace(/\s/g, '').toLowerCase()); setUsernameEdited(true); }}
        autoComplete="off" spellCheck={false} className="h-10 font-mono" /></Field>
      <Field label="Password" error={fe.password}><PasswordInput value={password} onChange={setPassword} /></Field>
    </div>
    <button type="button" onClick={() => setMore(!more)} className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
      <ChevronDown className={`h-3.5 w-3.5 transition-transform ${more ? 'rotate-180' : ''}`} aria-hidden />Guardian and more (optional)</button>
    {more && <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Guardian name" error={fe.guardian}><Input maxLength={120} aria-invalid={Boolean(fe.guardian) || undefined} value={guardian} onChange={e => setGuardian(e.target.value)} /></Field>
        <Field label="Guardian phone" error={fe.guardianPhone}><Input inputMode="tel" maxLength={14} aria-invalid={Boolean(fe.guardianPhone) || undefined} value={guardianPhone} onChange={e => setGuardianPhone(sanitizePhoneInput(e.target.value))} /></Field>
      </div>
      <Field label="Note for staff" error={fe.notes}><Input maxLength={500} value={notes} onChange={e => setNotes(e.target.value)} /></Field>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={isMinor} onChange={e => setIsMinor(e.target.checked)} />Player is under 18</label>
      <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5" checked={mustChange} onChange={e => setMustChange(e.target.checked)} />
        <span>Ask them to set their own password at first PC sign-in<span className="block text-[11px] text-muted-foreground">Needs the kiosk update with password change.</span></span></label>
    </div>}
    {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
    {hiddenError && <p className="text-xs text-red-400">Fix this first: {hiddenError}</p>}
    <Button type="submit" disabled={busy || check.invalid} className="h-10 w-full">{busy ? 'Creating…' : submitLabel}</Button>
  </form>;
}

// ------------------------------------------------------------------ selected kid

export function CopyButton({text}:{text:string}) {
  const [done,setDone] = useState(false);
  return <Button type="button" size="sm" variant="ghost" className="h-6 gap-1 px-1.5 text-[10px] normal-case tracking-normal" onClick={() => {
    void navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); });
  }}>{done ? <Check className="h-3 w-3" aria-hidden /> : <Copy className="h-3 w-3" aria-hidden />}{done ? 'Copied' : 'Copy'}</Button>;
}

export function CredentialCard({username, password, mustChange, reason, onClose}:{username:string; password:string; mustChange:boolean; reason:'created'|'reset'; onClose:()=>void}) {
  return <div className="relative rounded-lg border border-emerald-500/30 bg-emerald-500/[0.07] p-3">
    <button type="button" aria-label="Hide password" onClick={onClose} className="absolute right-2 top-2 rounded p-1 text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
    <p className="pr-6 text-xs font-semibold text-emerald-300">{reason === 'created' ? 'Account ready. Tell the player their PC login:' : 'New password set. Tell the player:'}</p>
    <div className="mt-2 grid gap-2 sm:grid-cols-2">
      <div className="rounded-md bg-background/60 px-3 py-2"><span className="block text-[10px] uppercase tracking-wide text-muted-foreground">Username</span><span className="font-mono text-base font-semibold">{username}</span></div>
      <div className="rounded-md bg-background/60 px-3 py-2"><span className="flex items-center justify-between text-[10px] uppercase tracking-wide text-muted-foreground">Password<CopyButton text={`${username} / ${password}`} /></span><span className="font-mono text-base font-semibold tracking-wider">{password}</span></div>
    </div>
    <p className="mt-2 text-[11px] text-muted-foreground">{mustChange ? 'They will choose their own password at first sign-in. ' : ''}This password won&apos;t be shown again.</p>
  </div>;
}

export function ManagedGamerBar({cafeId, gamer, disabled, onChange}:{cafeId:string|number; gamer:DeskGamer; disabled:boolean; onChange:(gamer:DeskGamer)=>void}) {
  const account = gamer.managed;
  const [credentials,setCredentials] = useState(gamer.credentials);
  const [dialog,setDialog] = useState<'reset'|'edit'|null>(null);
  useEffect(() => { setCredentials(gamer.credentials); }, [gamer.credentials]);
  if(!account) return null;
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border bg-muted/20 px-3 py-2 text-xs">
      <KidBadge>Kid account</KidBadge>
      <span className="flex items-center gap-1"><UserRound className="h-3.5 w-3.5 text-muted-foreground" aria-hidden /><span className="font-mono">{account.username}</span></span>
      {account.guardian_name && <span className="text-muted-foreground">Guardian {account.guardian_name}{account.guardian_phone ? ` · ${account.guardian_phone}` : ''}</span>}
      <span className="text-muted-foreground">Last PC sign-in {when(account.last_login_at)}</span>
      {account.status === 'disabled' && <span className="text-muted-foreground">Sign-in off</span>}
      {account.locked && <span className="inline-flex items-center gap-1 text-amber-400"><Lock className="h-3 w-3" aria-hidden />Locked after wrong passwords</span>}
      <span className="ml-auto flex gap-1">
        <Button size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs" disabled={disabled} onClick={() => setDialog('reset')}><KeyRound className="h-3.5 w-3.5" aria-hidden />Reset password</Button>
        <Button size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs" disabled={disabled} onClick={() => setDialog('edit')}><Pencil className="h-3.5 w-3.5" aria-hidden />Edit</Button>
      </span>
    </div>
    {credentials && <CredentialCard username={account.username} {...credentials} onClose={() => setCredentials(undefined)} />}
    <Dialog open={dialog !== null} onOpenChange={value => { if(!value) setDialog(null); }}>
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
        {dialog === 'reset' && <ResetForm cafeId={cafeId} account={account} onDone={(next, password, mustChange) => {
          setDialog(null); onChange(asDeskGamer(next, {password, mustChange, reason:'reset'}));
        }} />}
        {dialog === 'edit' && <EditForm cafeId={cafeId} account={account} onDone={next => { setDialog(null); onChange(asDeskGamer(next)); }} />}
      </DialogContent>
    </Dialog>
  </div>;
}

export function ResetForm({cafeId, account, onDone}:{cafeId:string|number; account:ManagedAccount; onDone:(a:ManagedAccount, password:string, mustChange:boolean)=>void}) {
  const {busy, error, submit} = useSubmit();
  const [password,setPassword] = useState(generatePassword);
  const [mustChange,setMustChange] = useState(false);
  return <form className="space-y-4" onSubmit={e => { e.preventDefault(); void submit(async () => {
    const result = await cafeCall<{account:ManagedAccount; temporary_password:string|null}>(
      `/${cafeId}/managed-accounts/${account.user_id}/password`, {new_password:password, require_password_change:mustChange});
    onDone(result.account, result.temporary_password ?? password, mustChange);
  }); }}>
    <DialogHeader><DialogTitle>Reset password</DialogTitle>
      <DialogDescription>{account.display_name} · <span className="font-mono">{account.username}</span>. The old password stops working and any lock is cleared.</DialogDescription></DialogHeader>
    <Field label="New password" error={kidPasswordError(password)}><PasswordInput value={password} onChange={setPassword} /></Field>
    <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5" checked={mustChange} onChange={e => setMustChange(e.target.checked)} />
      <span>Ask them to set their own password at next PC sign-in<span className="block text-[11px] text-muted-foreground">Needs the kiosk update with password change.</span></span></label>
    {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
    <Button type="submit" disabled={busy || Boolean(kidPasswordError(password))} className="h-10 w-full">{busy ? 'Resetting…' : 'Reset password'}</Button>
  </form>;
}

export function EditForm({cafeId, account, onDone}:{cafeId:string|number; account:ManagedAccount; onDone:(a:ManagedAccount)=>void}) {
  const {busy, error, submit} = useSubmit();
  const [name,setName] = useState(account.display_name);
  const [guardian,setGuardian] = useState(account.guardian_name ?? '');
  const [guardianPhone,setGuardianPhone] = useState(account.guardian_phone ?? '');
  const [notes,setNotes] = useState(account.notes ?? '');
  const [isMinor,setIsMinor] = useState(account.is_minor);
  const [active,setActive] = useState(account.status === 'active');
  const check = kidErrors({name, guardian, guardianPhone, notes});
  const fe = check.errors;
  const save = (extra:Record<string, unknown> = {}) => submit(async () => {
    const result = await cafeCall<{account:ManagedAccount}>(`/${cafeId}/managed-accounts/${account.user_id}`, {
      display_name:name.trim().replace(/\s+/g, ' '), guardian_name:guardian.trim() || null, guardian_phone:normalizeIndianMobile(guardianPhone) || null, notes:notes.trim() || null,
      is_minor:isMinor, status:active ? 'active' : 'disabled', ...extra}, 'PATCH');
    onDone(result.account);
  });
  return <form className="space-y-4" onSubmit={e => { e.preventDefault(); if(!check.invalid) void save(); }}>
    <DialogHeader><DialogTitle>Edit kid account</DialogTitle>
      <DialogDescription><span className="font-mono">{account.username}</span> · created by {account.created_by} on {when(account.created_at)}</DialogDescription></DialogHeader>
    <Field label="Player name" error={fe.name}><Input required maxLength={80} aria-invalid={Boolean(fe.name) || undefined} value={name} onChange={e => setName(e.target.value)} className="h-10" /></Field>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Guardian name" error={fe.guardian}><Input maxLength={120} aria-invalid={Boolean(fe.guardian) || undefined} value={guardian} onChange={e => setGuardian(e.target.value)} /></Field>
      <Field label="Guardian phone" error={fe.guardianPhone}><Input inputMode="tel" maxLength={14} aria-invalid={Boolean(fe.guardianPhone) || undefined} value={guardianPhone} onChange={e => setGuardianPhone(sanitizePhoneInput(e.target.value))} /></Field>
    </div>
    <Field label="Note for staff" error={fe.notes}><Input maxLength={500} value={notes} onChange={e => setNotes(e.target.value)} /></Field>
    <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={isMinor} onChange={e => setIsMinor(e.target.checked)} />Player is under 18</label>
    <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5" checked={active} onChange={e => setActive(e.target.checked)} />
      <span>Allow PC sign-in<span className="block text-[11px] text-muted-foreground">Turn off to block sign-in. The balance is kept.</span></span></label>
    {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
    <div className="flex gap-2">
      <Button type="submit" disabled={busy || check.invalid} className="h-10 flex-1">{busy ? 'Saving…' : 'Save'}</Button>
      {account.locked && <Button type="button" variant="outline" className="h-10" disabled={busy} onClick={() => { void save({unlock:true}); }}><Lock className="mr-1.5 h-4 w-4" aria-hidden />Unlock</Button>}
    </div>
  </form>;
}
