'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  BellRing, CalendarCheck2, Check, CheckCheck, ChevronDown, Clock3, Copy, ExternalLink, Gift, Link2,
  CalendarX2, IdCard, IndianRupee, Loader2, Megaphone, ReceiptText, MessageCircle, RefreshCw, Send, ShieldCheck, Plus, Wallet,
} from 'lucide-react';
import { useAccess } from '@/app/context/AccessContext';
import { BOOKING_URL } from '@/src/config/env';
import { creditAuthHeaders } from '@/lib/credit-auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { WhatsAppText } from './whatsapp-text';
import { SectionSkeleton } from "@/components/ui/section-skeleton"

type Kind =
  | 'confirmation' | 'app_confirmation' | 'reminder' | 'cancellation' | 'invoice'
  | 'membership' | 'membership_expiry' | 'credit_due' | 'booking_link' | 'update' | 'promotion';
type PrefKey =
  | 'confirmations' | 'reminders' | 'cancellations' | 'invoices' | 'memberships' | 'credit_dues'
  | 'booking_link' | 'updates' | 'promotions';
type Preferences = Record<PrefKey, boolean> & { reminder_minutes: number; booking_url: string; desk_confirmation_default?: boolean };
type CatalogItem = { kind: Kind; purpose: PrefKey; title: string; description: string; ready: boolean; preview: string };
type Message = {
  id: string; recipient: string; label?: string; template: string; purpose?: string; automatic?: boolean;
  status: string; error: string | null; created_at?: string;
  phone?: string | null; customer?: string | null; summary?: string | null; text?: string | null; button?: string | null;
};
type Status = {
  configured: boolean; credits: number; pack_price_paise: number; pack_size?: number; sender_phone?: string;
  cafe_name?: string; preferences?: Preferences; booking_url?: string; booking_code?: string;
  catalog?: CatalogItem[]; stats?: { sent: number; delivered: number; read: number };
  messages: Message[]; ledger: { delta: number; reference: string; created_at: string }[];
};

const MESSAGE_LIMIT = 300;
const REMINDER_CHOICES = [
  { minutes: 30, label: '30 min' }, { minutes: 60, label: '1 hour' }, { minutes: 120, label: '2 hours' },
  { minutes: 180, label: '3 hours' }, { minutes: 1440, label: '1 day' },
];
/** One switch each. A switch can cover two approved messages, and each one gets its own preview. */
const AUTOMATIONS: { kinds: Kind[]; pref: PrefKey; title: string; description: string; icon: typeof BellRing }[] = [
  { kinds: ['confirmation', 'app_confirmation'], pref: 'confirmations', title: 'Booking confirmations', icon: CalendarCheck2,
    description: 'Sent as soon as a booking is confirmed, from your front desk, the Hash app or your booking link.' },
  { kinds: ['reminder'], pref: 'reminders', title: 'Session reminders', icon: Clock3,
    description: 'Sent before the session starts, so fewer gamers miss their slot.' },
  { kinds: ['cancellation'], pref: 'cancellations', title: 'Booking cancellations', icon: CalendarX2,
    description: 'Sent when a booking is cancelled before it starts.' },
  { kinds: ['invoice'], pref: 'invoices', title: 'Session bills', icon: ReceiptText,
    description: 'Sent after the session ends and the bill is fully paid, with the final amount.' },
  { kinds: ['membership', 'membership_expiry'], pref: 'memberships', title: 'Memberships and passes', icon: IdCard,
    description: 'Sent when a gamer buys a plan, and once more up to 3 days before it ends.' },
  { kinds: ['credit_due'], pref: 'credit_dues', title: 'Credit payment reminders', icon: IndianRupee,
    description: 'Sent on the due date to gamers who play on monthly credit and still owe money.' },
  { kinds: ['booking_link'], pref: 'booking_link', title: 'Instant booking-link replies', icon: Link2,
    description: 'When a gamer messages BOOK with your code, they get your booking page right away.' },
];
const STATUS_STYLE: Record<string, { label: string; tone: string }> = {
  read: { label: 'Read', tone: 'text-blue-300 bg-blue-500/10 border-blue-500/20' },
  delivered: { label: 'Delivered', tone: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/20' },
  sent: { label: 'Sent', tone: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/20' },
  queued: { label: 'Sending', tone: 'text-amber-300 bg-amber-500/10 border-amber-500/20' },
  sending: { label: 'Sending', tone: 'text-amber-300 bg-amber-500/10 border-amber-500/20' },
  failed: { label: 'Not delivered', tone: 'text-red-300 bg-red-500/10 border-red-500/20' },
  unknown: { label: 'Checking', tone: 'text-amber-300 bg-amber-500/10 border-amber-500/20' },
  suppressed: { label: 'Skipped', tone: 'text-zinc-300 bg-zinc-500/10 border-zinc-500/20' },
};
const FALLBACK_LABEL: Record<string, string> = {
  confirmations: 'Booking confirmation', reminders: 'Session reminder', booking_link: 'Booking link',
  updates: 'Customer update', promotions: 'Offer', cancellations: 'Booking cancelled', invoices: 'Session bill',
  memberships: 'Membership', credit_dues: 'Credit reminder',
};

function rupees(paise: number) {
  const value = paise / 100;
  return `₹${Number.isInteger(value) ? value : value.toFixed(2)}`;
}

function timeAgo(iso?: string) {
  if (!iso) return '';
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function sentAt(iso?: string) {
  return iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
}

/** "+919876543210" → "+91 98765 43210". Numbers from other countries stay as they are. */
function readablePhone(phone: string) {
  return phone.replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2');
}

/** A WhatsApp chat bubble, so cafes see exactly what the gamer receives. Pass `sent` for a message that already went out. */
function Bubble({ text, className, sent, button }: { text: string; className?: string; sent?: { time: string; status: string }; button?: string | null }) {
  const ticks = sent ? sent.status : 'read';
  return (
    <div className={cn('rounded-xl bg-[#0b141a] p-3 ring-1 ring-white/5', className)}>
      <div className="relative ml-auto max-w-[92%] rounded-lg rounded-tr-none bg-[#005c4b] px-3 pb-1.5 pt-2 text-[13px] leading-snug text-[#e9edef] shadow">
        <p className="whitespace-pre-wrap break-words"><WhatsAppText text={text} /></p>
        <p className="mt-1 text-[11px] text-[#8696a0]">Hash for Gamers</p>
        <span className="float-right -mt-4 flex items-center gap-1 text-[10px] text-[#8696a0]">
          {sent ? sent.time : 'now'}
          {['read', 'delivered'].includes(ticks) && <CheckCheck className={cn('h-3 w-3', ticks === 'read' && 'text-blue-400')} />}
          {ticks === 'sent' && <Check className="h-3 w-3" />}
        </span>
        {button && (
          <p className="clear-both mt-2 flex items-center justify-center gap-1.5 border-t border-white/10 pt-1.5 text-[#53bdeb]">
            <ExternalLink className="h-3 w-3" />{button}
          </p>
        )}
      </div>
    </div>
  );
}

function Stat({ icon: Icon, label, value, hint, children }: { icon: typeof Wallet; label: string; value: string; hint?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-white/[0.02] p-4">
      <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
        <Icon className="h-4 w-4" /> {label}
      </div>
      <div>
        <p className="text-2xl font-semibold tabular-nums text-foreground">{value}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

export default function WhatsAppSettings() {
  const { selectedCafeId, can } = useAccess();
  const [data, setData] = useState<Status | null>(null);
  const [loadError, setLoadError] = useState('');
  const [buying, setBuying] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [openPreview, setOpenPreview] = useState<PrefKey | null>(null);
  const [tab, setTab] = useState('overview');

  const [mode, setMode] = useState<'update' | 'promotion'>('update');
  const [recipient, setRecipient] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [text, setText] = useState('');
  const [consent, setConsent] = useState(false);
  const [sending, setSending] = useState(false);

  const sendKey = useRef<string | null>(null);
  const orderKey = useRef<string | null>(null);
  const cafe = useRef(selectedCafeId);
  cafe.current = selectedCafeId;

  const call = useCallback(async (path = '', init?: { method: string; body?: unknown }) => {
    const response = await fetch(`${BOOKING_URL}/api/vendor/${selectedCafeId}/whatsapp${path}`, {
      method: init?.method || 'GET', cache: 'no-store', headers: creditAuthHeaders(),
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || 'Something went wrong. Please try again.');
    return body;
  }, [selectedCafeId]);

  const refresh = useCallback(async () => {
    const id = selectedCafeId;
    const result = await call();
    if (cafe.current === id) { setData(result); setLoadError(''); }
  }, [call, selectedCafeId]);

  useEffect(() => {
    setData(null); setLoadError(''); setRecipient(''); setCustomerName(''); setText(''); setConsent(false);
    sendKey.current = null; orderKey.current = null;
    if (selectedCafeId && can('account.manage')) void refresh().catch(e => setLoadError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCafeId]);

  const prefs = data?.preferences;
  const catalog = useMemo(() => Object.fromEntries((data?.catalog || []).map(c => [c.kind, c])) as Partial<Record<Kind, CatalogItem>>, [data?.catalog]);
  // Only offer switches the booking service already knows about.
  const automations = AUTOMATIONS.filter(a => prefs && a.pref in prefs && catalog[a.kinds[0]]);
  const live = Boolean(data?.configured);
  const credits = data?.credits ?? 0;
  const lowCredits = live && credits < 20;

  async function savePref(patch: Partial<Preferences>, key: string, success: string) {
    if (!data?.preferences) return;
    const previous = data.preferences;
    setData({ ...data, preferences: { ...previous, ...patch } });
    setSavingKey(key);
    try {
      await call('/preferences', { method: 'PUT', body: patch });
      toast.success(success);
    } catch (e) {
      setData(d => (d ? { ...d, preferences: previous } : d));
      toast.error(e instanceof Error ? e.message : 'Could not save. Please try again.');
    } finally {
      setSavingKey(null);
    }
  }

  async function buy() {
    setBuying(true);
    const vendor = selectedCafeId;
    try {
      if (!(window as any).Razorpay) {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://checkout.razorpay.com/v1/checkout.js';
          script.onload = () => resolve();
          script.onerror = () => reject(new Error('Could not open checkout. Check your connection.'));
          document.body.appendChild(script);
        });
      }
      orderKey.current ||= crypto.randomUUID();
      const order = await call('/orders', { method: 'POST', body: { idempotency_key: orderKey.current } });
      if (order.paid) {
        orderKey.current = null;
        toast.success('This payment was already added to your balance.');
        await refresh(); setBuying(false); return;
      }
      const checkout = new (window as any).Razorpay({
        key: order.key_id, order_id: order.order_id, amount: order.amount, currency: 'INR',
        name: 'Hash for Gamers', description: `${order.credits || data?.pack_size || 100} WhatsApp messages`, theme: { color: '#10b981' },
        handler: async (result: unknown) => {
          try {
            const r = await fetch(`${BOOKING_URL}/api/vendor/${vendor}/whatsapp/payments/verify`, { method: 'POST', headers: creditAuthHeaders(), body: JSON.stringify(result) });
            const d = await r.json();
            if (!r.ok) throw new Error(d.error);
            if (cafe.current === vendor) {
              orderKey.current = null;
              toast.success(`${d.credits_added || order.credits || data?.pack_size || 100} messages added. Booking updates are on.`);
              await refresh();
            }
          } catch (e) {
            if (cafe.current === vendor) toast.message(e instanceof Error ? e.message : 'Payment is being confirmed. Refresh in a minute.');
          } finally { setBuying(false); }
        },
        modal: { ondismiss: () => setBuying(false) },
      });
      checkout.on('payment.failed', () => { toast.error('Payment failed. You were not charged for messages.'); setBuying(false); });
      checkout.open();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Checkout failed');
      setBuying(false);
    }
  }

  const sendPref: PrefKey = mode === 'promotion' ? 'promotions' : 'updates';
  const sendItem = catalog[mode];
  const draftPreview = useMemo(() => {
    const base = sendItem?.preview || '';
    const sample = 'Tonight’s tournament starts at 8 PM.';
    const first = customerName.trim().split(/\s+/)[0] || 'Rahul';
    return base.replace(sample, text.trim().replace(/\s+/g, ' ') || 'Your message appears here.').replace(/\b(Hi|Dear) Rahul\b/, `$1 ${first}`);
  }, [sendItem?.preview, text, customerName]);
  const canSend = live && Boolean(sendItem?.ready) && Boolean(prefs?.[sendPref]) && credits > 0 && recipient.replace(/\D/g, '').length >= 10 && text.trim().length >= 3 && consent && !sending;

  async function send() {
    setSending(true);
    try {
      sendKey.current ||= crypto.randomUUID();
      const result = await call('/messages', {
        method: 'POST',
        body: {
          idempotency_key: sendKey.current, kind: mode, recipient, customer_name: customerName, message: text, consent: true,
          consent_note: mode === 'promotion' ? 'Staff confirmed the customer agreed to offers (Hash dashboard).' : 'Staff confirmed the customer agreed to messages (Hash dashboard).',
        },
      });
      sendKey.current = null;
      if (result.status === 'failed') toast.error(result.error || 'WhatsApp could not deliver this message. Your credit was returned.');
      else { toast.success('Message sent on WhatsApp.'); setText(''); setConsent(false); }
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not send. Please try again.');
    } finally {
      setSending(false);
    }
  }

  function copy(value: string, label: string) {
    void navigator.clipboard.writeText(value).then(() => toast.success(`${label} copied`)).catch(() => toast.error('Copy is not available here.'));
  }

  if (!can('account.manage')) return null;

  const waLink = data?.sender_phone && data.booking_code ? `https://wa.me/${data.sender_phone}?text=${encodeURIComponent(data.booking_code)}` : '';

  return (
    <section className="content-card account-panel overflow-hidden">
      {/* Header */}
      <div className="border-b border-border p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-white/[0.04]">
              <MessageCircle className="h-5 w-5 text-emerald-400" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-foreground">WhatsApp messages</h3>
              <p className="mt-0.5 max-w-xl text-sm text-muted-foreground">
                Booking updates go out automatically from the Hash for Gamers WhatsApp number. Hash handles the WhatsApp approval and message design, so there is nothing to set up.
              </p>
            </div>
          </div>
          {data && (
            <span className={cn('inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border px-3 py-1 text-xs font-medium',
              live ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : 'border-amber-500/30 bg-amber-500/10 text-amber-300')}>
              <span className={cn('h-1.5 w-1.5 rounded-full', live ? 'bg-emerald-400' : 'bg-amber-400')} />
              {live ? 'Live' : 'Hash is finishing setup'}
            </span>
          )}
        </div>
      </div>

      {!data && !loadError && (
        <SectionSkeleton variant="panel" rows={3} className="p-6" label="Loading WhatsApp" />
      )}
      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-6 text-sm">
          <p className="text-red-300">{loadError}</p>
          <Button variant="outline" size="sm" onClick={() => refresh().catch(e => setLoadError(e.message))}><RefreshCw className="mr-2 h-4 w-4" />Try again</Button>
        </div>
      )}

      {data && !prefs && (
        <p className="p-6 text-sm text-muted-foreground">WhatsApp settings are being upgraded. Please refresh in a few minutes.</p>
      )}

      {data && prefs && (
        <Tabs value={tab} onValueChange={setTab} className="p-5 sm:p-6">
          <TabsList className="mb-5 h-auto w-full justify-start overflow-x-auto sm:w-auto">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="automatic">Automatic messages</TabsTrigger>
            <TabsTrigger value="send">Send a message</TabsTrigger>
            <TabsTrigger value="activity">Activity</TabsTrigger>
          </TabsList>
          <TabsContent value="overview" className="mt-0 space-y-5">
          {/* Balance and stats */}
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat icon={Wallet} label="Messages left" value={credits.toLocaleString()} hint="1 message = 1 credit. Undelivered messages are refunded.">
              <Button className="w-full" disabled={buying || !live || !data.pack_price_paise} onClick={() => buy()}>
                {buying ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
                {data.pack_price_paise ? `Add ${data.pack_size || 100} messages · ${rupees(data.pack_price_paise)}` : 'Top-ups open soon'}
              </Button>
            </Stat>
            <Stat icon={Send} label="Sent this month" value={(data.stats?.sent ?? 0).toLocaleString()} hint="Automatic and manual messages" />
            <Stat icon={CheckCheck} label="Delivered" value={data.stats?.sent ? `${Math.round(((data.stats.delivered ?? 0) / data.stats.sent) * 100)}%` : '—'}
              hint={data.stats?.read ? `${data.stats.read} read by gamers` : 'Delivery rate this month'} />
          </div>

          {lowCredits && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
              <p>{credits === 0 ? 'You’re out of messages, so booking updates are paused.' : `Only ${credits} messages left. Booking updates pause when you run out.`}</p>
              <Button size="sm" variant="outline" className="border-amber-500/40 bg-transparent" disabled={buying || !data.pack_price_paise} onClick={() => buy()}>Top up</Button>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            {([['automatic', 'Automatic messages', `${automations.filter(a => prefs[a.pref]).length} of ${automations.length} on`], ['send', 'Send a message', 'Update or offer to one gamer'], ['activity', 'Activity', `${data.messages.length ? data.messages.length + ' recent messages' : 'No messages yet'}`]] as const).map(([value, title, hint]) => (
              <button key={value} type="button" onClick={() => setTab(value)} className="rounded-xl border border-border px-4 py-3 text-left transition-colors hover:bg-white/[0.03]">
                <span className="block text-sm font-medium text-foreground">{title}</span>
                <span className="block text-xs text-muted-foreground">{hint}</span>
              </button>
            ))}
          </div>
          </TabsContent>

          <TabsContent value="automatic" className="mt-0">
          {/* Automatic messages */}
          <div className="space-y-3">
            <div>
              <h4 className="text-sm font-semibold text-foreground">Automatic messages</h4>
              <p className="text-xs text-muted-foreground">Choose what your gamers receive. Each message opens with your cafe name and uses 1 credit.</p>
            </div>
            <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
              {automations.map(({ kinds, pref, title, description, icon: Icon }) => {
                const items = kinds.flatMap(k => catalog[k] ?? []);
                const on = prefs[pref];
                const expanded = openPreview === pref;
                return (
                  <div key={pref} className={cn('p-4 transition-colors', on && 'bg-white/[0.015]')}>
                    <div className="flex items-start gap-3">
                      <div className={cn('mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', on ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/5 text-muted-foreground')}>
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium text-foreground">{title}</p>
                          {items.some(item => !item.ready) && <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-300">Hash is setting this up</span>}
                        </div>
                        <p className="text-xs text-muted-foreground">{description}</p>

                        {pref === 'confirmations' && on && typeof prefs.desk_confirmation_default === 'boolean' && (
                          <div className="mt-3">
                            <p className="text-xs font-medium text-foreground">For new front desk bookings, the WhatsApp switch starts</p>
                            <div className="mt-1.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label="WhatsApp switch on new front desk bookings">
                              {[true, false].map(value => (
                                <button key={String(value)} type="button" role="radio" aria-checked={prefs.desk_confirmation_default === value}
                                  disabled={savingKey !== null}
                                  onClick={() => savePref({ desk_confirmation_default: value }, 'desk_confirmation_default', `The WhatsApp switch now starts ${value ? 'on' : 'off'} for new front desk bookings.`)}
                                  className={cn('rounded-full border px-3 py-1 text-xs transition-colors',
                                    prefs.desk_confirmation_default === value ? 'border-primary/60 bg-primary/10 text-foreground' : 'border-border text-muted-foreground hover:text-foreground')}>
                                  {value ? 'On' : 'Off'}
                                </button>
                              ))}
                            </div>
                            <p className="mt-1.5 text-xs text-muted-foreground">Staff can still change it for each booking. While it is off, that booking gets no confirmation or reminder.</p>
                          </div>
                        )}

                        {pref === 'reminders' && on && (
                          <div className="mt-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Send reminder before the session">
                            {REMINDER_CHOICES.map(choice => (
                              <button key={choice.minutes} type="button" role="radio" aria-checked={prefs.reminder_minutes === choice.minutes}
                                disabled={savingKey !== null}
                                onClick={() => savePref({ reminder_minutes: choice.minutes }, 'reminder_minutes', `Reminders go out ${choice.label} before the session.`)}
                                className={cn('rounded-full border px-3 py-1 text-xs transition-colors',
                                  prefs.reminder_minutes === choice.minutes ? 'border-primary/60 bg-primary/10 text-foreground' : 'border-border text-muted-foreground hover:text-foreground')}>
                                {choice.label} before
                              </button>
                            ))}
                          </div>
                        )}

                        {pref === 'booking_link' && on && data.booking_code && (
                          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                            <span className="text-muted-foreground">Gamers message</span>
                            <button type="button" onClick={() => copy(data.booking_code!, 'Code')} className="inline-flex items-center gap-1.5 rounded-md border border-border bg-white/5 px-2 py-1 font-mono text-foreground hover:bg-white/10">
                              {data.booking_code}<Copy className="h-3 w-3" />
                            </button>
                            {waLink && (
                              <button type="button" onClick={() => copy(waLink, 'WhatsApp link')} className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-foreground hover:bg-white/5">
                                <Link2 className="h-3 w-3" />Copy WhatsApp link
                              </button>
                            )}
                            {data.booking_url && (
                              <a href={data.booking_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-emerald-300 hover:underline">
                                Your booking page <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        )}

                        {items.length > 0 && (
                          <button type="button" onClick={() => setOpenPreview(expanded ? null : pref)} aria-expanded={expanded}
                            className="mt-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                            {expanded ? 'Hide preview' : 'Preview message'}<ChevronDown className={cn('h-3 w-3 transition-transform', expanded && 'rotate-180')} />
                          </button>
                        )}
                        {expanded && items.map(item => (
                          <div key={item.kind} className="mt-2 max-w-md">
                            {items.length > 1 && <p className="mb-1 text-xs text-muted-foreground">{item.title}</p>}
                            <Bubble text={item.preview} />
                          </div>
                        ))}
                      </div>
                      <Switch checked={on} disabled={savingKey === pref} aria-label={title}
                        onCheckedChange={value => void savePref({ [pref]: value } as Partial<Preferences>, pref, `${title} ${value ? 'on' : 'off'}.`)} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          </TabsContent>

          <TabsContent value="send" className="mt-0">
          {/* Send a message */}
          <div className="space-y-3">
            <div>
              <h4 className="text-sm font-semibold text-foreground">Send a message</h4>
              <p className="text-xs text-muted-foreground">Write a quick note to one gamer. We wrap it in an approved WhatsApp message for you.</p>
            </div>
            <div className="grid gap-5 rounded-xl border border-border p-4 lg:grid-cols-[1fr_minmax(0,22rem)]">
              <div className="space-y-4">
                <div className="inline-flex rounded-lg bg-[rgba(118,118,128,0.18)] p-0.5" role="tablist" aria-label="Message type">
                  {([['update', 'Update', MessageCircle], ['promotion', 'Offer', Gift]] as const).map(([value, label, Icon]) => (
                    <button key={value} type="button" role="tab" aria-selected={mode === value}
                      onClick={() => { setMode(value); setConsent(false); sendKey.current = null; }}
                      className={cn('inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm transition-colors',
                        mode === value ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
                      <Icon className="h-4 w-4" />{label}
                    </button>
                  ))}
                </div>

                {!prefs[sendPref] && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-white/[0.03] px-3 py-2 text-sm">
                    <p className="text-muted-foreground">{mode === 'promotion' ? 'Offers are off for your cafe.' : 'Customer updates are off for your cafe.'}</p>
                    <Button size="sm" variant="outline" disabled={savingKey !== null}
                      onClick={() => savePref({ [sendPref]: true } as Partial<Preferences>, sendPref, mode === 'promotion' ? 'Offers turned on.' : 'Customer updates turned on.')}>
                      {mode === 'promotion' ? <Megaphone className="mr-2 h-4 w-4" /> : <Check className="mr-2 h-4 w-4" />}Turn on
                    </Button>
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1.5 text-sm">
                    <span className="text-xs font-medium text-muted-foreground">Mobile number</span>
                    <Input inputMode="tel" autoComplete="off" value={recipient} placeholder="98765 43210"
                      onChange={e => { setRecipient(e.target.value); setConsent(false); sendKey.current = null; }} />
                  </label>
                  <label className="space-y-1.5 text-sm">
                    <span className="text-xs font-medium text-muted-foreground">Name <span className="font-normal">(optional)</span></span>
                    <Input autoComplete="off" value={customerName} placeholder="Rahul" maxLength={60}
                      onChange={e => { setCustomerName(e.target.value); sendKey.current = null; }} />
                  </label>
                </div>
                <label className="block space-y-1.5 text-sm">
                  <span className="flex justify-between text-xs font-medium text-muted-foreground">
                    <span>{mode === 'promotion' ? 'Your offer' : 'Your message'}</span>
                    <span className={cn('tabular-nums', text.length > MESSAGE_LIMIT - 30 && 'text-amber-300')}>{text.length}/{MESSAGE_LIMIT}</span>
                  </span>
                  <Textarea rows={3} maxLength={MESSAGE_LIMIT} value={text}
                    placeholder={mode === 'promotion' ? '20% off all PC slots this weekend.' : 'Your PC is ready, see you at 7!'}
                    onChange={e => { setText(e.target.value); sendKey.current = null; }} />
                </label>
                <label className="flex cursor-pointer items-start gap-2.5 text-sm text-foreground">
                  <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-500" checked={consent} onChange={e => setConsent(e.target.checked)} />
                  <span>{mode === 'promotion' ? 'This gamer agreed to receive offers from us' : 'This gamer asked for or agreed to messages from us'}</span>
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <Button disabled={!canSend} onClick={() => send()}>
                    {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Send · 1 credit
                  </Button>
                  {sendItem && !sendItem.ready && <span className="text-xs text-amber-300">Hash is finishing setup for this message.</span>}
                  {live && credits === 0 && <span className="text-xs text-amber-300">Top up to send messages.</span>}
                </div>
              </div>
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">What the gamer sees</p>
                <Bubble text={draftPreview || 'Your message appears here.'} />
              </div>
            </div>
          </div>

          </TabsContent>

          <TabsContent value="activity" className="mt-0 space-y-5">
          {/* Activity */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-semibold text-foreground">Recent messages</h4>
                <p className="text-xs text-muted-foreground">Tap a message to read what was sent.</p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => refresh().then(() => toast.success('Up to date')).catch(e => toast.error(e.message))}>
                <RefreshCw className="mr-2 h-3.5 w-3.5" />Refresh
              </Button>
            </div>
            {data.messages.length ? (
              <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                {data.messages.slice(0, 15).map(m => {
                  const style = STATUS_STYLE[m.status] || STATUS_STYLE.unknown;
                  return (
                    <li key={m.id}>
                      <details className="group/message text-sm">
                        <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-white/[0.02] [&::-webkit-details-marker]:hidden">
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <p className="truncate text-foreground">
                              {m.customer && <span className="mr-2 font-medium">{m.customer}</span>}
                              <span className="tabular-nums">{m.phone ? readablePhone(m.phone) : m.recipient}</span>
                            </p>
                            <p className="truncate text-xs text-foreground/80">
                              {m.label || FALLBACK_LABEL[m.purpose || ''] || m.template}{m.summary ? `: ${m.summary}` : ''}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {m.automatic ? 'Automatic' : 'Sent by your team'}{m.created_at ? ` · ${timeAgo(m.created_at)}` : ''}
                              {['failed', 'suppressed'].includes(m.status) && m.error ? ` · ${m.error}` : ''}
                            </p>
                          </div>
                          <span className={cn('shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium', style.tone)}>{style.label}</span>
                          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open/message:rotate-180" />
                        </summary>
                        <div className="space-y-2 px-4 pb-4">
                          {m.text
                            ? <Bubble className="max-w-md" text={m.text} button={m.button} sent={{ time: sentAt(m.created_at), status: m.status }} />
                            : <p className="text-xs text-muted-foreground">The full text of this message isn’t available.</p>}
                          {['failed', 'suppressed'].includes(m.status) && (
                            <p className="text-xs text-muted-foreground">{m.status === 'failed' ? 'This message did not reach the gamer.' : 'This message was not sent.'}{m.error ? ` ${m.error}` : ''}</p>
                          )}
                        </div>
                      </details>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                No messages yet. Your first booking confirmation will show up here.
              </div>
            )}
            {data.ledger.length > 0 && (
              <details className="group rounded-xl border border-border px-4 py-3 text-sm">
                <summary className="flex cursor-pointer list-none items-center justify-between text-muted-foreground">
                  Credit history<ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
                </summary>
                <ul className="mt-3 space-y-2 text-xs">
                  {data.ledger.map(entry => (
                    <li key={entry.reference} className="flex justify-between gap-3">
                      <span className="text-muted-foreground">
                        {entry.reference.startsWith('purchase:') ? 'Messages added' : entry.reference.startsWith('plan:') ? 'Included in your plan' : entry.reference.startsWith('refund:') ? 'Refund for undelivered message' : 'Message sent'}
                        {' · '}{new Date(entry.created_at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                      </span>
                      <span className={cn('tabular-nums', entry.delta > 0 ? 'text-emerald-300' : 'text-foreground')}>{entry.delta > 0 ? '+' : ''}{entry.delta}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>

          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            Gamers can reply STOP at any time and we stop messaging them. Booking updates only go to gamers who booked with you.
          </p>
          </TabsContent>
        </Tabs>
        
      )}
    </section>
  );
}
