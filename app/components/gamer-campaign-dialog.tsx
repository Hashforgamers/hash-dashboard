'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, CheckCheck, ChevronDown, Loader2, Megaphone, PenLine, Send, ShieldCheck, Users } from 'lucide-react';
import { BOOKING_URL } from '@/src/config/env';
import { creditAuthHeaders } from '@/lib/credit-auth';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

export type CampaignGamer = { id: number; name: string; contact: string; totalSlots?: number; totalAmount?: number; lastVisit?: string | null; membershipTier?: string };
type Preset = { id: string; title: string; audience: string; text: string };
type Check = { total: number; will_send: number; credits_needed: number; credits: number; skipped: { reason: string; label: string; count: number; examples: { phone: string; name: string }[] }[] };
type Campaign = { id: string; name: string; message: string; audience: string; total: number; queued: number; sent: number; delivered: number; read: number; failed: number; created_at: string };
type Status = { configured: boolean; credits: number; catalog?: { kind: string; ready: boolean; preview: string }[] };

const SAMPLE = 'Tonight’s tournament starts at 8 PM.';
const MESSAGE_LIMIT = 300;
const DAY = 86400000;

type Segment = { id: string; label: string; hint: string; pick: (g: CampaignGamer[]) => CampaignGamer[] };

function segments(filtered: CampaignGamer[] | null, single: CampaignGamer | null): Segment[] {
  const list: Segment[] = [];
  if (single) list.push({ id: 'single', label: `Just ${single.name}`, hint: single.contact, pick: () => [single] });
  list.push(
    { id: 'all', label: 'All gamers', hint: 'Everyone who has played here', pick: g => g },
    { id: 'regulars', label: 'Regulars', hint: '5 or more visits', pick: g => g.filter(x => (x.totalSlots || 0) >= 5) },
    { id: 'lapsed', label: 'Not seen in 30 days', hint: 'Win them back', pick: g => g.filter(x => x.lastVisit && Date.now() - new Date(x.lastVisit).getTime() > 30 * DAY) },
    {
      id: 'top', label: 'Top spenders', hint: 'Highest 20% by spend', pick: g => {
        const sorted = [...g].sort((a, b) => (b.totalAmount || 0) - (a.totalAmount || 0));
        return sorted.slice(0, Math.max(1, Math.ceil(sorted.length * 0.2)));
      },
    },
    { id: 'new', label: 'New gamers', hint: 'Played once', pick: g => g.filter(x => (x.totalSlots || 0) <= 1) },
    { id: 'members', label: 'Platinum & Gold', hint: 'Your best members', pick: g => g.filter(x => ['platinum', 'gold'].includes((x.membershipTier || '').toLowerCase())) },
  );
  if (filtered) list.push({ id: 'filtered', label: 'Current search results', hint: 'From the table filters', pick: () => filtered });
  return list;
}

function Bubble({ text }: { text: string }) {
  return (
    <div className="rounded-xl bg-[#0b141a] p-3 ring-1 ring-white/5">
      <div className="ml-auto max-w-[92%] rounded-lg rounded-tr-none bg-[#005c4b] px-3 pb-1.5 pt-2 text-[13px] leading-snug text-[#e9edef] shadow">
        <p className="whitespace-pre-wrap break-words">{text}</p>
        <p className="mt-1 text-[11px] text-[#8696a0]">Hash for Gamers</p>
        <span className="float-right -mt-4 flex items-center gap-1 text-[10px] text-[#8696a0]">now <CheckCheck className="h-3 w-3 text-blue-400" /></span>
      </div>
    </div>
  );
}

export default function GamerCampaignDialog({
  vendorId, open, onOpenChange, gamers, filtered, single,
}: {
  vendorId: number | null; open: boolean; onOpenChange: (open: boolean) => void;
  gamers: CampaignGamer[]; filtered?: CampaignGamer[] | null; single?: CampaignGamer | null;
}) {
  const segmentList = useMemo(() => segments(filtered || null, single || null), [filtered, single]);
  const [segmentId, setSegmentId] = useState('all');
  const [presets, setPresets] = useState<Preset[]>([]);
  const [presetId, setPresetId] = useState<string>('custom');
  const [text, setText] = useState('');
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [history, setHistory] = useState<Campaign[]>([]);
  const [check, setCheck] = useState<Check | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState('');
  const [sending, setSending] = useState(false);
  const sendKey = useRef<string | null>(null);

  const call = useCallback(async (path: string, body?: unknown) => {
    const response = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/whatsapp${path}`, {
      method: body === undefined ? 'GET' : 'POST', cache: 'no-store', headers: creditAuthHeaders(),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { data });
    return data;
  }, [vendorId]);

  useEffect(() => {
    if (!open || !vendorId) return;
    setSegmentId(single ? 'single' : 'all'); setConsent(false); setCheck(null); sendKey.current = null;
    let alive = true;
    void Promise.all([call(''), call('/campaigns')]).then(([s, c]) => {
      if (!alive) return;
      setStatus(s); setHistory(c.campaigns || []); setPresets(c.presets || []);
      const first = (c.presets || [])[0] as Preset | undefined;
      if (first && !single) { setPresetId(first.id); setText(first.text); } else { setPresetId('custom'); setText(''); }
    }).catch(e => { if (alive) toast.error(e.message); });
    return () => { alive = false; };
  }, [open, vendorId, single, call]);

  const segment = segmentList.find(s => s.id === segmentId) || segmentList[0];
  const audience = useMemo(() => (segment ? segment.pick(gamers) : []), [segment, gamers]);
  // The gamer list refreshes in the background, so key the number check on the actual numbers.
  const recipientsKey = JSON.stringify(audience.map(g => [g.contact, g.name]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const recipients = useMemo(() => audience.map(g => ({ phone: g.contact, name: g.name })), [recipientsKey]);

  // Free number check whenever the group changes, so cafes see the exact cost before sending.
  useEffect(() => {
    if (!open || !vendorId) return;
    if (!recipients.length) { setCheck(null); setCheckError(''); return; }
    setChecking(true); setCheckError('');
    const timer = setTimeout(() => {
      call('/campaigns/check', { recipients: recipients.slice(0, 1000) })
        .then(setCheck).catch(e => { setCheck(null); setCheckError(e.message); }).finally(() => setChecking(false));
    }, 350);
    return () => clearTimeout(timer);
  }, [open, vendorId, recipients, call]);

  const offer = status?.catalog?.find(c => c.kind === 'promotion');
  const preview = useMemo(() => {
    const message = text.trim().replace(/\s+/g, ' ') || 'Your offer appears here.';
    const name = audience[0]?.name?.trim().split(/\s+/)[0] || 'Rahul';
    return (offer?.preview || `Hi Rahul, your cafe has something special for you: ${SAMPLE}`).replace(SAMPLE, message).replace(/^Hi Rahul/, `Hi ${name}`);
  }, [offer?.preview, text, audience]);

  const hasPlaceholders = /\[[^\]]*\]/.test(text);
  const short = check ? Math.max(0, check.credits_needed - check.credits) : 0;
  const canSend = Boolean(status?.configured && offer?.ready && check && check.will_send > 0 && short === 0 && consent && text.trim().length >= 3 && !hasPlaceholders && !sending && !checking);

  async function send() {
    if (!check) return;
    setSending(true);
    try {
      sendKey.current ||= crypto.randomUUID();
      const preset = presets.find(p => p.id === presetId);
      const result = await call('/campaigns', {
        idempotency_key: sendKey.current, name: preset?.title || 'Custom offer', audience: segment?.label || '',
        message: text, recipients, consent: true,
      });
      sendKey.current = null;
      toast.success(result.already_sent ? 'This campaign was already sent.' : `Campaign sent to ${result.queued} gamer${result.queued === 1 ? '' : 's'}. Delivery updates appear below.`);
      const [s, c] = await Promise.all([call(''), call('/campaigns')]);
      setStatus(s); setHistory(c.campaigns || []); setConsent(false);
      call('/campaigns/check', { recipients }).then(setCheck).catch(() => undefined);
    } catch (e) {
      const data = (e as { data?: Check }).data;
      if (data && typeof data.will_send === 'number') setCheck(data);
      toast.error(e instanceof Error ? e.message : 'Could not send the campaign.');
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={value => { if (!sending) onOpenChange(value); }}>
      <DialogContent className="max-h-[92vh] w-[96vw] overflow-y-auto p-0 sm:max-w-4xl">
        <DialogHeader className="border-b border-border bg-gradient-to-br from-emerald-500/[0.12] via-transparent to-transparent p-5 text-left">
          <DialogTitle className="flex items-center gap-2 text-lg"><Megaphone className="h-5 w-5 text-emerald-400" />WhatsApp campaign</DialogTitle>
          <DialogDescription>Pick who gets it, pick an offer, send. We check every number first, so you only pay for messages that can be delivered.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-6 p-5 lg:grid-cols-[1fr_20rem]">
          <div className="space-y-6">
            {/* 1. Who */}
            <section className="space-y-2.5">
              <h4 className="flex items-center gap-2 text-sm font-semibold text-foreground"><span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/20 text-[11px] text-emerald-300">1</span>Who should get it?</h4>
              <div className="grid gap-2 sm:grid-cols-2">
                {segmentList.map(s => {
                  const count = s.pick(gamers).length;
                  const active = s.id === segmentId;
                  return (
                    <button key={s.id} type="button" onClick={() => { setSegmentId(s.id); sendKey.current = null; }} disabled={count === 0}
                      className={cn('flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors disabled:opacity-40',
                        active ? 'border-emerald-500/50 bg-emerald-500/10' : 'border-border hover:bg-white/[0.03]')}>
                      <span className="min-w-0">
                        <span className="block truncate text-sm text-foreground">{s.label}</span>
                        <span className="block truncate text-xs text-muted-foreground">{s.hint}</span>
                      </span>
                      <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs tabular-nums', active ? 'bg-emerald-500/20 text-emerald-200' : 'bg-white/5 text-muted-foreground')}>{count}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 2. What */}
            <section className="space-y-2.5">
              <h4 className="flex items-center gap-2 text-sm font-semibold text-foreground"><span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/20 text-[11px] text-emerald-300">2</span>What’s the offer?</h4>
              <div className="flex flex-wrap gap-1.5">
                {presets.map(p => (
                  <button key={p.id} type="button" onClick={() => { setPresetId(p.id); setText(p.text); sendKey.current = null; }}
                    className={cn('rounded-full border px-3 py-1 text-xs transition-colors', presetId === p.id ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200' : 'border-border text-muted-foreground hover:text-foreground')}>
                    {p.title}
                  </button>
                ))}
                <button type="button" onClick={() => { setPresetId('custom'); setText(''); sendKey.current = null; }}
                  className={cn('inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs transition-colors', presetId === 'custom' ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200' : 'border-border text-muted-foreground hover:text-foreground')}>
                  <PenLine className="h-3 w-3" />Write your own
                </button>
              </div>
              <div className="space-y-1">
                <Textarea rows={3} maxLength={MESSAGE_LIMIT} value={text} placeholder="20% off all PC slots this weekend."
                  onChange={e => { setText(e.target.value); sendKey.current = null; }} />
                <div className="flex justify-between text-xs">
                  <span className={hasPlaceholders ? 'text-amber-300' : 'text-muted-foreground'}>
                    {hasPlaceholders ? 'Replace the parts in [brackets] with your details.' : 'Your name, greeting and booking link are added for you.'}
                  </span>
                  <span className="tabular-nums text-muted-foreground">{text.length}/{MESSAGE_LIMIT}</span>
                </div>
              </div>
            </section>

            {/* 3. Confirm */}
            <section className="space-y-3">
              <label className="flex cursor-pointer items-start gap-2.5 text-sm text-foreground">
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-500" checked={consent} onChange={e => setConsent(e.target.checked)} />
                <span>These gamers agreed to receive offers from us. <span className="text-muted-foreground">Anyone can reply STOP to opt out.</span></span>
              </label>
            </section>
          </div>

          {/* Preview and cost */}
          <aside className="space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">What gamers see</p>
              <Bubble text={preview} />
            </div>

            <div className="space-y-3 rounded-xl border border-border p-4">
              <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground"><ShieldCheck className="h-4 w-4 text-emerald-400" />Number check</p>
              {checking ? (
                <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Checking {recipients.length} numbers…</p>
              ) : checkError ? (
                <p className="text-sm text-red-300">{checkError}</p>
              ) : check ? (
                <>
                  <p className="text-sm text-foreground">
                    <span className="text-2xl font-semibold tabular-nums">{check.will_send}</span>
                    <span className="text-muted-foreground"> of {check.total} will get it</span>
                  </p>
                  {check.skipped.length > 0 && (
                    <details className="group text-xs">
                      <summary className="flex cursor-pointer list-none items-center justify-between text-muted-foreground">
                        {check.skipped.reduce((n, s) => n + s.count, 0)} skipped, no credits used<ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
                      </summary>
                      <ul className="mt-2 space-y-1.5">
                        {check.skipped.map(s => (
                          <li key={s.reason}>
                            <div className="flex justify-between gap-2"><span className="text-muted-foreground">{s.label}</span><span className="tabular-nums text-foreground">{s.count}</span></div>
                            {s.reason === 'invalid' && s.examples.length > 0 && (
                              <p className="truncate text-[11px] text-zinc-500">{s.examples.map(x => `${x.name || 'Gamer'} (${x.phone || 'no number'})`).join(', ')}</p>
                            )}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  <div className="space-y-1 border-t border-border pt-3 text-sm">
                    <div className="flex justify-between"><span className="text-muted-foreground">Cost</span><span className="tabular-nums text-foreground">{check.credits_needed} credits</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">You have</span><span className={cn('tabular-nums', short ? 'text-amber-300' : 'text-foreground')}>{check.credits} credits</span></div>
                  </div>
                  {short > 0 && (
                    <p className="flex items-start gap-2 rounded-lg bg-amber-500/10 p-2.5 text-xs text-amber-200">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />You need {short} more credits. Add messages in My Account → Notification Preferences, or pick a smaller group.
                    </p>
                  )}
                </>
              ) : (
                <p className="text-sm text-muted-foreground">Choose a group to check numbers.</p>
              )}
            </div>

            <Button className="w-full bg-emerald-600 text-white hover:bg-emerald-500" size="lg" disabled={!canSend} onClick={() => void send()}>
              {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
              {check?.will_send ? `Send to ${check.will_send} gamer${check.will_send === 1 ? '' : 's'}` : 'Send campaign'}
            </Button>
            {status && !status.configured && <p className="text-center text-xs text-amber-300">Hash is finishing WhatsApp setup. Campaigns open shortly.</p>}
            {status?.configured && offer && !offer.ready && <p className="text-center text-xs text-amber-300">Offer messages are waiting for WhatsApp approval.</p>}
          </aside>
        </div>

        {history.length > 0 && (
          <div className="border-t border-border p-5">
            <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground"><Users className="h-4 w-4" />Recent campaigns</h4>
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
              {history.slice(0, 5).map(c => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-foreground">{c.name}<span className="ml-2 text-xs text-muted-foreground">{c.audience}</span></p>
                    <p className="truncate text-xs text-muted-foreground">{new Date(c.created_at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} · {c.message}</p>
                  </div>
                  <div className="flex gap-4 text-xs tabular-nums">
                    <span><span className="text-foreground">{c.queued}</span> <span className="text-muted-foreground">sent</span></span>
                    <span><span className="text-emerald-300">{c.delivered}</span> <span className="text-muted-foreground">delivered</span></span>
                    <span><span className="text-blue-300">{c.read}</span> <span className="text-muted-foreground">read</span></span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
