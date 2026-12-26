"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle, BarChart3, CheckCircle2, CircleDot, ExternalLink, Megaphone, Rocket, Eye, EyeOff, Heart, ImagePlus, Images, Instagram, Loader2,
  LogOut, MessageCircle, MessagesSquare, MoreHorizontal, MousePointerClick, Play, RefreshCw, Send, Trash2, UserPlus, Users, X,
} from "lucide-react";
import { SectionTabs, SectionTitle } from "@/app/components/section-tabs";
import { SmartInsights } from "@/app/components/smart-insights";
import { confirmDialog } from "@/app/components/confirm-dialog";
import { useAccess } from "@/app/context/AccessContext";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  ago, compact, igCall, InstagramApiError, IgComment, IgConversation, IgInsights, IgMedia, IgPost, IgPostKind, IgStatus, IgThread,
  AdsStatus, change, IgAction, IgGrowth, replyActions, waitingChats,
} from "@/lib/instagram-api";
import { ComposerPreset, GrowthPanel, markIdeaUsed } from "@/app/components/instagram-growth";
import { Ads, ContentPerformance, PostInsights, Stories } from "@/app/components/instagram-business";
import { SectionSkeleton } from "@/components/ui/section-skeleton"

type Tab = "overview" | "posts" | "stories" | "comments" | "messages" | "ads";
const TABS: { id: Tab; label: string; icon: typeof BarChart3 }[] = [
  { id: "overview", label: "Overview", icon: BarChart3 },
  { id: "posts", label: "Posts", icon: Images },
  { id: "stories", label: "Stories", icon: CircleDot },
  { id: "comments", label: "Comments", icon: MessageCircle },
  { id: "messages", label: "Messages", icon: MessagesSquare },
  { id: "ads", label: "Ads & boosts", icon: Megaphone },
];
const CAPTION_LIMIT = 2200;

const errorText = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

function Banner({ tone, children }: { tone: "error" | "warn" | "ok"; children: React.ReactNode }) {
  const tones = {
    error: "border-red-500/35 bg-red-500/10 text-red-200",
    warn: "border-amber-500/35 bg-amber-500/10 text-amber-100",
    ok: "border-emerald-500/35 bg-emerald-500/10 text-emerald-100",
  };
  return <div role={tone === "error" ? "alert" : "status"} className={`rounded-lg border px-3 py-2 text-sm ${tones[tone]}`}>{children}</div>;
}

function Empty({ icon: Icon, title, hint }: { icon: typeof BarChart3; title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <Icon className="h-8 w-8 text-muted-foreground/60" aria-hidden />
      <p className="text-sm font-medium text-foreground">{title}</p>
      {hint && <p className="max-w-sm text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Spinner({ label }: { label: string }) {
  return <div className="flex items-center justify-center gap-2 py-14 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />{label}</div>;
}

/* ------------------------------------------------------------------ connect */

function ConnectCard({ configured, busy, onConnect }: { configured: boolean; busy: boolean; onConnect: () => void }) {
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5 py-8">
      <div className="flex items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl text-white" style={IG_BRAND}>
          <Instagram className="h-6 w-6" aria-hidden />
        </span>
        <div>
          <h2 className="text-lg font-semibold text-foreground">Connect your cafe&apos;s Instagram</h2>
          <p className="text-sm text-muted-foreground">Run Instagram from the dashboard, without picking up your phone.</p>
        </div>
      </div>
      <ul className="grid gap-2 text-sm text-foreground sm:grid-cols-2">
        {[
          ["See followers, reach and where your audience is from", Users],
          ["Post photos, carousels and reels", ImagePlus],
          ["Reply to, hide or delete comments on any post", MessageCircle],
          ["Answer Instagram DMs from customers", MessagesSquare],
        ].map(([label, Icon]) => {
          const I = Icon as typeof Users;
          return <li key={label as string} className="flex items-start gap-2 rounded-lg border border-border bg-muted/20 px-3 py-2"><I className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />{label as string}</li>;
        })}
      </ul>
      <div className="space-y-1.5 text-xs text-muted-foreground">
        <p>You need an Instagram <strong className="text-foreground">Business</strong> or <strong className="text-foreground">Creator</strong> account. A personal account can switch for free in Instagram: Settings, Account type and tools.</p>
        <p>Instagram does not share the list of who follows you with any app. You&apos;ll see your follower count and your audience by city, age and gender instead.</p>
      </div>
      {configured ? (
        <Button size="lg" className="self-start" onClick={onConnect} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Instagram aria-hidden />}
          Connect Instagram
        </Button>
      ) : (
        <Banner tone="warn">Instagram isn&apos;t switched on for Hash yet. Please contact Hash support.</Banner>
      )}
    </div>
  );
}

/** Instagram's own logo colours: used only for the brand marks (logo tile, profile ring), inline because the shell flattens gradient classes. */
export const IG_BRAND: React.CSSProperties = { background: "radial-gradient(circle at 30% 110%, #fdf497 0%, #fd5949 45%, #d6249f 60%, #285AEB 95%)" };

function ProfileBar({ status }: { status: IgStatus }) {
  const p = status.profile;
  const username = p?.username || status.username;
  const renews = status.token_expires_at ? Math.max(0, Math.round((Date.parse(status.token_expires_at) - Date.now()) / 864e5)) : null;
  return (
    <section className="relative overflow-hidden rounded-2xl border border-white/[0.07] bg-[var(--dash-module-surface-bg)]">
      <div className="relative flex flex-wrap items-center gap-5 px-5 py-5">
        <span className="rounded-full p-[2.5px]" style={IG_BRAND}>
          {p?.profile_picture_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.profile_picture_url} alt="" className="h-16 w-16 rounded-full border-[3px] border-background object-cover" />
          ) : (
            <span className="flex h-16 w-16 items-center justify-center rounded-full border-[3px] border-background bg-muted"><Instagram className="h-6 w-6 text-muted-foreground" aria-hidden /></span>
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-lg font-semibold tracking-tight text-foreground">{p?.name || `@${username}`}</p>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-400 ring-1 ring-emerald-400/20">
              <CheckCircle2 className="h-3 w-3" aria-hidden />Connected
            </span>
          </div>
          <a href={`https://instagram.com/${username}`} target="_blank" rel="noreferrer" className="text-sm text-muted-foreground hover:text-foreground">@{username}</a>
          {p?.biography && <p className="mt-1.5 line-clamp-2 max-w-xl whitespace-pre-line text-xs leading-relaxed text-muted-foreground">{p.biography}</p>}
          {renews != null && <p className="mt-1.5 text-[11px] text-muted-foreground/80">Login renews automatically · {renews} days left on the current one</p>}
        </div>
        <dl className="grid grid-cols-3 divide-x divide-white/[0.07] rounded-xl border border-white/[0.07] bg-black/20">
          {[["Followers", p?.followers_count], ["Following", p?.follows_count], ["Posts", p?.media_count]].map(([label, value]) => (
            <div key={label as string} className="flex flex-col-reverse px-5 py-2.5 text-center">
              <dt className="text-[11px] font-medium text-muted-foreground">{label as string}</dt>
              <dd className="text-xl font-semibold tabular-nums tracking-tight text-foreground">{compact(value as number | null | undefined)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ overview */

const STAT_TINTS = {
  violet: "bg-[#8b5cf6]/15 text-[#c4b5fd] ring-[#8b5cf6]/25",
  pink: "bg-[#ec4899]/15 text-[#f9a8d4] ring-[#ec4899]/25",
  amber: "bg-amber-500/15 text-amber-300 ring-amber-300/20",
  sky: "bg-primary/15 text-blue-300 ring-primary/25",
  emerald: "bg-emerald-500/15 text-emerald-300 ring-emerald-300/20",
  orange: "bg-[#f97316]/15 text-[#fdba74] ring-[#f97316]/25",
} as const;

function Stat({ label, value, before, hint, icon: Icon, tint }: { label: string; value?: number | null; before?: number | null; hint: React.ReactNode; icon: typeof BarChart3; tint: keyof typeof STAT_TINTS }) {
  const pct = change(value, before);
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-[var(--dash-module-surface-bg)] px-4 py-3.5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ring-1 ${STAT_TINTS[tint]}`}><Icon className="h-3.5 w-3.5" aria-hidden /></span>
      </div>
      <p className="mt-1 text-2xl font-semibold leading-none tracking-tight tabular-nums text-foreground">{compact(value)}
        {pct !== null && pct !== 0 && <span className={`ml-2 text-xs font-medium tracking-normal ${pct > 0 ? "text-emerald-400" : "text-amber-300"}`}>{pct > 0 ? "+" : ""}{pct}%</span>}
      </p>
      <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function Bars({ rows, title }: { rows: { label: string; value: number }[] | null; title: string }) {
  const max = Math.max(1, ...(rows ?? []).map((r) => r.value));
  const total = (rows ?? []).reduce((sum, r) => sum + r.value, 0) || 1;
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-[var(--dash-module-surface-bg)] p-4">
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      {!rows || rows.length === 0 ? (
        <p className="mt-3 text-xs text-muted-foreground">Instagram shows this once the account has 100 followers.</p>
      ) : (
        <ul className="mt-3.5 space-y-2.5">
          {rows.map((row) => (
            <li key={row.label} className="grid grid-cols-[minmax(0,7rem)_1fr_3rem] items-center gap-2 text-xs">
              <span className="truncate text-muted-foreground" title={row.label}>{genderLabel(row.label)}</span>
              <span className="h-1.5 rounded-full bg-white/[0.06]"><span className="block h-1.5 rounded-full bg-[#c084fc]" style={{ width: `${(row.value / max) * 100}%`, opacity: 0.45 + 0.55 * (row.value / max) }} /></span>
              <span className="text-right tabular-nums text-foreground">{Math.round((row.value / total) * 100)}%</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const genderLabel = (value: string) => ({ F: "Women", M: "Men", U: "Not shared" } as Record<string, string>)[value] ?? value;

const shortDate = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

function NetFollowers({ followed, unfollowed }: { followed: number; unfollowed: number }) {
  const net = followed - unfollowed;
  return <><span className={net > 0 ? "text-emerald-400" : net < 0 ? "text-amber-300" : ""}>{net > 0 ? "+" : ""}{compact(net)} net</span> · {compact(unfollowed)} left</>;
}

/** Daily reach as a smooth area chart with the period's total, best day and day labels. */
function ReachChart({ points }: { points: { date: string; value: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 1000, H = 180, PAD = 8;
  const max = Math.max(1, ...points.map((p) => p.value));
  const total = points.reduce((s, p) => s + p.value, 0);
  const best = points.reduce((b, p) => (p.value > b.value ? p : b), points[0]);
  const xy = points.map((p, i) => [PAD + (i * (W - 2 * PAD)) / (points.length - 1), H - PAD - (p.value / max) * (H - 2 * PAD - 12)] as const);
  const line = xy.map(([x, y], i) => {
    if (i === 0) return `M${x},${y}`;
    const [px, py] = xy[i - 1]; const cx = (px + x) / 2;
    return `C${cx},${py} ${cx},${y} ${x},${y}`;
  }).join(" ");
  const area = `${line} L${xy[xy.length - 1][0]},${H} L${xy[0][0]},${H} Z`;
  const step = Math.max(1, Math.ceil(points.length / 7));
  const h = hover != null ? points[hover] : null;
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-[var(--dash-module-surface-bg)] p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Accounts reached each day</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{h ? <>{shortDate(h.date)}: <span className="font-medium text-foreground">{h.value.toLocaleString("en-IN")}</span> accounts</> : <>Best day {shortDate(best.date)} with {best.value.toLocaleString("en-IN")}</>}</p>
        </div>
        <div className="text-right">
          <p className="text-[11px] text-muted-foreground">Daily average</p>
          <p className="text-lg font-semibold tabular-nums text-foreground">{compact(Math.round(total / points.length))}</p>
        </div>
      </div>
      <div className="relative mt-3" onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-44 w-full" role="img" aria-label="Daily reach chart">
          <defs>
            <linearGradient id="ig-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#d6249f" stopOpacity="0.35" /><stop offset="1" stopColor="#d6249f" stopOpacity="0" /></linearGradient>
            <linearGradient id="ig-line" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#8b5cf6" /><stop offset="0.6" stopColor="#ec4899" /><stop offset="1" stopColor="#f59e0b" /></linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="currentColor" strokeOpacity="0.06" vectorEffect="non-scaling-stroke" />)}
          <path d={area} fill="url(#ig-area)" />
          <path d={line} fill="none" stroke="url(#ig-line)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
          {hover != null && <line x1={xy[hover][0]} x2={xy[hover][0]} y1="0" y2={H} stroke="currentColor" strokeOpacity="0.25" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />}
        </svg>
        {hover != null && (
          <span className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-[#ec4899]"
            style={{ left: `${(xy[hover][0] / W) * 100}%`, top: `${(xy[hover][1] / H) * 100}%` }} />
        )}
        <div className="absolute inset-0 flex">
          {points.map((p, i) => <div key={p.date} className="h-full flex-1" onMouseEnter={() => setHover(i)} />)}
        </div>
      </div>
      <div className="mt-1.5 flex justify-between text-[10px] text-muted-foreground">
        {points.map((p, i) => (i % step === 0 || i === points.length - 1) ? <span key={p.date}>{shortDate(p.date)}</span> : null)}
      </div>
    </div>
  );
}

function Overview({ vendorId, reloadKey, replies, onCompose, onBoost, onTab }: {
  vendorId: string; reloadKey: number; replies: IgAction[]; onCompose: (preset: ComposerPreset) => void; onBoost: (item: IgMedia) => void; onTab: (tab: Tab) => void;
}) {
  const [days, setDays] = useState<7 | 28>(7);
  const [growth, setGrowth] = useState<IgGrowth | null>(null);
  const [growthError, setGrowthError] = useState("");
  const [data, setData] = useState<IgInsights | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    setLoading(true);
    igCall<IgInsights>(vendorId, `/insights?days=${days}`)
      .then((d) => { if (live) { setData(d); setError(""); } })
      .catch((e) => { if (live) setError(errorText(e, "Could not load insights")); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [vendorId, days]);

  useEffect(() => {
    let live = true;
    igCall<IgGrowth>(vendorId, `/growth?days=${days}`, { timeoutMs: 45000 })
      .then((d) => { if (live) { setGrowth(d); setGrowthError(""); } })
      .catch((e) => { if (live) setGrowthError(errorText(e, "Could not load your next steps")); });
    return () => { live = false; };
  }, [vendorId, days, reloadKey]);

  return (
    <div className="space-y-5">
      <GrowthPanel vendorId={vendorId} days={growth?.days ?? days} data={growth} error={growthError} replies={replies}
        reach={{ now: data?.totals.reach, before: data?.previous?.reach }} onCompose={onCompose} onBoost={onBoost} onTab={onTab} />
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-foreground">Performance</h2>
          <p className="text-xs text-muted-foreground">Last {days} days{data?.previous?.reach ? `, compared with the ${days} days before` : ""}.</p>
        </div>
        <div className="inline-flex rounded-xl border border-white/[0.07] bg-white/[0.025] p-1" role="tablist" aria-label="Period">
          {([7, 28] as const).map((d) => (
            <button key={d} role="tab" aria-selected={days === d} onClick={() => setDays(d)}
              className={`rounded-lg px-3 py-1 text-xs font-medium transition ${days === d ? "bg-white/[0.09] text-foreground ring-1 ring-white/[0.08]" : "text-muted-foreground hover:text-foreground"}`}>
              {d} days
            </button>
          ))}
        </div>
      </div>
      {error && <Banner tone="error">{error}</Banner>}
      {loading && !data ? <Spinner label="Loading insights…" /> : data && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat label="Accounts reached" value={data.totals.reach} before={data.previous?.reach} hint="Saw your posts or profile" icon={Users} tint="violet" />
            <Stat label="Views" value={data.totals.views} before={data.previous?.views} hint="Times your content was seen" icon={Eye} tint="sky" />
            <Stat label="Engaged accounts" value={data.totals.accounts_engaged} before={data.previous?.accounts_engaged} hint="Liked, commented, saved or shared" icon={Heart} tint="pink" />
            <Stat label="Interactions" value={data.totals.total_interactions} before={data.previous?.total_interactions} hint="Likes, comments, saves, shares" icon={MessageCircle} tint="orange" />
            <Stat label="Contact taps" value={data.totals.profile_links_taps} hint="Call, email, text and directions buttons" icon={MousePointerClick} tint="amber" />
            {data.follows && <Stat label="New followers" value={data.follows.followed} icon={UserPlus} tint="emerald"
              hint={<NetFollowers followed={data.follows.followed ?? 0} unfollowed={data.follows.unfollowed ?? 0} />} />}
          </div>
          {data.reach_daily.length > 1 && <ReachChart points={data.reach_daily} />}
          <div className="grid gap-3 lg:grid-cols-3">
            <Bars title="Top cities of followers" rows={data.audience.city} />
            <Bars title="Followers by age" rows={data.audience.age} />
            <Bars title="Followers by gender" rows={data.audience.gender} />
          </div>
          <ContentPerformance vendorId={vendorId} />
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ comments */

function CommentCard({ vendorId, comment, onChanged, showPost }: { vendorId: string; comment: IgComment; onChanged: (next: IgComment | null) => void; showPost?: boolean }) {
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(action: () => Promise<IgComment | null>) {
    setBusy(true); setError("");
    try { onChanged(await action()); } catch (e) { setError(errorText(e, "Could not update the comment")); } finally { setBusy(false); }
  }
  const reply = () => run(async () => {
    const text = draft.trim();
    const res = await igCall<{ id: string }>(vendorId, `/comments/${comment.id}/replies`, { body: { message: text } });
    setDraft(""); setOpen(false);
    return { ...comment, answered: true, replies: [...comment.replies, { id: res.id, text, username: "you", timestamp: new Date().toISOString() }] };
  });
  const hide = () => run(async () => {
    await igCall(vendorId, `/comments/${comment.id}/hide`, { body: { hide: !comment.hidden } });
    return { ...comment, hidden: !comment.hidden };
  });
  const remove = async () => {
    if (!(await confirmDialog(`Delete this comment from @${comment.username}? It will be removed from Instagram.`))) return;
    run(async () => { await igCall(vendorId, `/comments/${comment.id}`, { method: "DELETE" }); return null; });
  };

  return (
    <li className={`rounded-2xl border border-white/[0.07] bg-[var(--dash-module-surface-bg)] p-4 transition hover:border-white/[0.12] ${comment.hidden ? "opacity-70" : ""}`}>
      <div className="flex gap-3">
        {showPost && comment.media && (
          <a href={comment.media.permalink} target="_blank" rel="noreferrer" className="shrink-0" title={comment.media.caption || "Open post"}>
            {comment.media.thumbnail
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={comment.media.thumbnail} loading="lazy" decoding="async" alt="" className="h-14 w-14 rounded-xl object-cover ring-1 ring-white/10" />
              : <span className="flex h-12 w-12 items-center justify-center rounded-md bg-muted"><Images className="h-4 w-4 text-muted-foreground" aria-hidden /></span>}
          </a>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-sm font-semibold text-foreground">@{comment.username}</span>
            <span className="text-xs text-muted-foreground">{ago(comment.timestamp)}</span>
            {comment.hidden && <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">Hidden</span>}
            {!comment.answered && !comment.hidden && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">Needs reply</span>}
          </div>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-foreground">{comment.text}</p>
          {showPost && comment.media?.caption && <p className="mt-1 truncate text-xs text-muted-foreground">On: {comment.media.caption}</p>}
          {comment.replies.length > 0 && (
            <ul className="mt-2 space-y-1 border-l-2 border-border pl-3">
              {comment.replies.map((r) => (
                <li key={r.id} className="text-xs"><span className="font-medium text-foreground">@{r.username}</span> <span className="text-muted-foreground">{r.text}</span></li>
              ))}
            </ul>
          )}
          {open && (
            <div className="mt-2 flex gap-2">
              <input autoFocus value={draft} maxLength={300} onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && draft.trim() && !busy) reply(); if (e.key === "Escape") setOpen(false); }}
                placeholder={`Reply to @${comment.username}`} aria-label={`Reply to @${comment.username}`}
                className="dashboard-module-input h-[34px] min-w-0 flex-1 px-3 text-sm" />
              <Button size="sm" className="h-[34px]" onClick={reply} disabled={busy || !draft.trim()}>
                {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}Reply
              </Button>
            </div>
          )}
          {error && <p className="mt-1 text-xs text-red-300">{error}</p>}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {!open && <Button size="sm" variant="soft-info" onClick={() => setOpen(true)} disabled={busy}><MessageCircle aria-hidden />Reply</Button>}
            <Button size="sm" variant="ghost" onClick={hide} disabled={busy}>{comment.hidden ? <Eye aria-hidden /> : <EyeOff aria-hidden />}{comment.hidden ? "Unhide" : "Hide"}</Button>
            <Button size="sm" variant="ghost" className="text-red-300 hover:text-red-200" onClick={remove} disabled={busy}><Trash2 aria-hidden />Delete</Button>
          </div>
        </div>
      </div>
    </li>
  );
}

function Comments({ vendorId }: { vendorId: string }) {
  const [items, setItems] = useState<IgComment[] | null>(null);
  const [filter, setFilter] = useState<"open" | "all" | "hidden">("open");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setItems((await igCall<{ items: IgComment[] }>(vendorId, "/comments")).items); setError(""); }
    catch (e) { setError(errorText(e, "Could not load comments")); }
    finally { setLoading(false); }
  }, [vendorId]);
  useEffect(() => { void load(); }, [load]);

  const counts = useMemo(() => ({
    open: (items ?? []).filter((c) => !c.answered && !c.hidden).length,
    all: (items ?? []).length,
    hidden: (items ?? []).filter((c) => c.hidden).length,
  }), [items]);
  const shown = (items ?? []).filter((c) => filter === "all" || (filter === "hidden" ? c.hidden : !c.answered && !c.hidden));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-white/[0.07] bg-white/[0.025] p-1" role="tablist" aria-label="Comment filter">
          {([["open", "Needs reply"], ["all", "All"], ["hidden", "Hidden"]] as const).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={filter === id} onClick={() => setFilter(id)}
              className={`rounded-lg px-3 py-1 text-xs font-medium transition ${filter === id ? "bg-white/[0.09] text-foreground ring-1 ring-white/[0.08]" : "text-muted-foreground hover:text-foreground"}`}>
              {label} <span className="tabular-nums opacity-70">{counts[id]}</span>
            </button>
          ))}
        </div>
        <Button size="sm" variant="ghost" onClick={load} disabled={loading}><RefreshCw className={loading ? "animate-spin" : ""} aria-hidden />Refresh</Button>
      </div>
      <p className="text-xs text-muted-foreground">Comments on your latest 12 posts, newest first.</p>
      {error && <Banner tone="error">{error}</Banner>}
      {items === null ? (loading ? <Spinner label="Loading comments…" /> : null) : shown.length === 0 ? (
        <Empty icon={CheckCircle2} title={filter === "open" ? "All caught up" : "No comments here"} hint={filter === "open" ? "Every comment on your recent posts has a reply." : undefined} />
      ) : (
        <ul className="space-y-2">
          {shown.map((c) => (
            <CommentCard key={c.id} vendorId={vendorId} comment={c} showPost
              onChanged={(next) => setItems((list) => (list ?? []).flatMap((x) => (x.id === c.id ? (next ? [next] : []) : [x])))} />
          ))}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ posts */

function MediaThumb({ item }: { item: IgMedia }) {
  const src = item.media_type === "VIDEO" ? item.thumbnail_url : item.media_url;
  return (
    <>
      {src
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={src} alt={item.caption?.slice(0, 80) || "Instagram post"} loading="lazy" className="h-full w-full object-cover" />
        : <span className="flex h-full w-full items-center justify-center bg-muted"><Images className="h-6 w-6 text-muted-foreground" aria-hidden /></span>}
      {item.media_type === "VIDEO" && <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur"><Play className="h-3 w-3 fill-white" aria-hidden />Reel</span>}
      {item.media_type === "CAROUSEL_ALBUM" && <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur"><Images className="h-3 w-3" aria-hidden />Album</span>}
    </>
  );
}

function PostSheet({ vendorId, item, onClose, onBoost }: { vendorId: string; item: IgMedia | null; onClose: () => void; onBoost?: (item: IgMedia) => void }) {
  const [comments, setComments] = useState<IgComment[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!item) return;
    let live = true;
    setComments(null); setError("");
    igCall<{ items: IgComment[] }>(vendorId, `/media/${item.id}/comments`)
      .then((r) => { if (live) setComments(r.items); })
      .catch((e) => { if (live) setError(errorText(e, "Could not load comments")); });
    return () => { live = false; };
  }, [vendorId, item]);

  return (
    <Sheet open={!!item} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        {item && (
          <>
            <SheetHeader>
              <SheetTitle>Post</SheetTitle>
              <SheetDescription>{item.timestamp ? new Date(item.timestamp.replace(/\+0000$/, "Z")).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : ""}</SheetDescription>
            </SheetHeader>
            <div className="mt-4 space-y-3">
              <div className="relative aspect-square overflow-hidden rounded-xl bg-muted"><MediaThumb item={item} /></div>
              <div className="flex items-center gap-4 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-1"><Heart className="h-4 w-4" aria-hidden />{compact(item.like_count)}</span>
                <span className="inline-flex items-center gap-1"><MessageCircle className="h-4 w-4" aria-hidden />{compact(item.comments_count)}</span>
                {item.permalink && <a href={item.permalink} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-primary hover:underline">Open in Instagram<ExternalLink className="h-3.5 w-3.5" aria-hidden /></a>}
              </div>
              {item.caption && <p className="whitespace-pre-wrap break-words text-sm text-foreground">{item.caption}</p>}
              <div className="flex items-center justify-between pt-2">
                <h3 className="text-sm font-medium text-foreground">Performance</h3>
                {onBoost && <Button size="sm" onClick={() => onBoost(item)}><Rocket aria-hidden />Boost post</Button>}
              </div>
              <PostInsights vendorId={vendorId} mediaId={item.id} />
              <h3 className="pt-2 text-sm font-medium text-foreground">Comments</h3>
              {error && <Banner tone="error">{error}</Banner>}
              {comments === null && !error ? <Spinner label="Loading comments…" /> : comments && comments.length === 0 ? (
                <p className="text-xs text-muted-foreground">No comments yet.</p>
              ) : (
                <ul className="space-y-2">
                  {(comments ?? []).map((c) => (
                    <CommentCard key={c.id} vendorId={vendorId} comment={c}
                      onChanged={(next) => setComments((list) => (list ?? []).flatMap((x) => (x.id === c.id ? (next ? [next] : []) : [x])))} />
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Posts({ vendorId, reloadKey, pending, onBoost }: { vendorId: string; reloadKey: number; pending: IgPost[]; onBoost?: (item: IgMedia) => void }) {
  const [items, setItems] = useState<IgMedia[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState<IgMedia | null>(null);

  const load = useCallback(async (after?: string | null) => {
    setLoading(true);
    try {
      const r = await igCall<{ items: IgMedia[]; next: string | null }>(vendorId, `/media${after ? `?after=${encodeURIComponent(after)}` : ""}`);
      setItems((list) => (after ? [...(list ?? []), ...r.items] : r.items));
      setNext(r.next); setError("");
    } catch (e) { setError(errorText(e, "Could not load posts")); }
    finally { setLoading(false); }
  }, [vendorId]);
  useEffect(() => { void load(); }, [load, reloadKey]);

  return (
    <div className="space-y-3">
      {pending.filter((p) => p.status === "processing").map((p) => (
        <Banner key={p.id} tone="warn"><Loader2 className="mr-1.5 inline h-4 w-4 animate-spin" aria-hidden />Posting your {p.kind === "reel" ? "reel" : p.kind === "carousel" ? "carousel" : p.kind === "story" ? "story" : "photo"} to Instagram. {p.kind === "reel" || p.kind === "story" ? "Videos take a minute or two." : "This takes a few seconds."}</Banner>
      ))}
      {error && <Banner tone="error">{error}</Banner>}
      {items === null ? (loading ? <Spinner label="Loading posts…" /> : null) : items.length === 0 ? (
        <Empty icon={Images} title="No posts yet" hint="Use New post to share your first photo or reel." />
      ) : (
        <>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {items.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => setOpen(item)} className="group relative block aspect-[4/5] w-full overflow-hidden rounded-2xl bg-muted ring-1 ring-white/[0.07] transition hover:ring-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                  <MediaThumb item={item} />
                  <span className="absolute inset-x-0 bottom-0 px-3 pb-2.5 pt-10 text-left" style={{ background: "linear-gradient(0deg, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.45) 55%, rgba(0,0,0,0) 100%)" }}>
                    <span className="line-clamp-2 text-xs font-medium leading-snug text-white/95">{item.caption || "No caption"}</span>
                    <span className="mt-1.5 flex items-center gap-3 text-[11px] font-semibold text-white/85">
                      <span className="inline-flex items-center gap-1"><Heart className="h-3.5 w-3.5 fill-white/90" aria-hidden />{compact(item.like_count)}</span>
                      <span className="inline-flex items-center gap-1"><MessageCircle className="h-3.5 w-3.5 fill-white/90" aria-hidden />{compact(item.comments_count)}</span>
                      {item.timestamp && <span className="ml-auto font-normal text-white/60">{ago(item.timestamp)}</span>}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {next && <div className="flex justify-center"><Button variant="outline" onClick={() => load(next)} disabled={loading}>{loading && <Loader2 className="animate-spin" aria-hidden />}Load more</Button></div>}
        </>
      )}
      <PostSheet vendorId={vendorId} item={open} onClose={() => setOpen(null)} onBoost={onBoost && ((item) => { setOpen(null); onBoost(item); })} />
    </div>
  );
}

function NewPostDialog({ vendorId, open, onOpenChange, onCreated, preset }: { vendorId: string; open: boolean; onOpenChange: (v: boolean) => void; onCreated: (p: IgPost) => void; preset: ComposerPreset }) {
  const [kind, setKind] = useState<IgPostKind>(preset.kind);
  const [files, setFiles] = useState<File[]>([]);
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  // One key per post: a retry after a lost reply returns the first post instead of posting twice.
  const postKey = useRef("");
  useEffect(() => { postKey.current = ""; }, [kind, files, caption]);
  const previews = useMemo(() => files.map((f) => ({ name: f.name, url: URL.createObjectURL(f), video: f.type.startsWith("video/") })), [files]);
  useEffect(() => () => previews.forEach((p) => URL.revokeObjectURL(p.url)), [previews]);
  useEffect(() => { if (!open) { setFiles([]); setCaption(""); setError(""); } else { setKind(preset.kind); setFiles(preset.files ?? []); setCaption(preset.caption ?? ""); } }, [open, preset]);

  const max = kind === "carousel" ? 10 : 1;
  const tags = (caption.match(/#/g) ?? []).length;
  const ready = kind === "carousel" ? files.length >= 2 : files.length === 1;

  function pick(list: FileList | null) {
    if (!list) return;
    const chosen = Array.from(list);
    setFiles((current) => (kind === "carousel" ? [...current, ...chosen] : chosen).slice(0, max));
    setError("");
  }

  async function submit() {
    setBusy(true); setError("");
    if (!postKey.current) postKey.current = newKey();
    const key = postKey.current;
    const form = new FormData();
    form.append("kind", kind);
    form.append("caption", caption.trim());
    form.append("client_id", key);
    files.forEach((f) => form.append("files", f));
    try {
      let post: IgPost;
      try {
        post = await igCall<IgPost>(vendorId, "/posts", { form, timeoutMs: 180000 });
      } catch (e) {
        // The reply can be lost even though the upload went through. Look the post up before
        // calling it a failure, so the cafe never posts the same thing twice.
        if (!(e instanceof InstagramApiError) || e.status !== 0) throw e;
        post = await findPost(vendorId, key, e);
      }
      if (post.status === "failed") throw new Error(post.error || "Instagram could not publish this post.");
      onCreated(post);
      onOpenChange(false);
    } catch (e) { setError(errorText(e, "Could not post to Instagram")); }
    finally { setBusy(false); }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!busy) onOpenChange(v); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{kind === "story" ? "New Instagram story" : "New Instagram post"}</DialogTitle>
          <DialogDescription>{kind === "story" ? "It shows at the top of your followers' feed for 24 hours." : "It goes live on your Instagram as soon as you post it."}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="inline-flex rounded-lg bg-muted/40 p-0.5" role="tablist" aria-label="Post type">
            {([["image", "Photo"], ["carousel", "Carousel"], ["reel", "Reel"], ["story", "Story"]] as const).map(([id, label]) => (
              <button key={id} role="tab" aria-selected={kind === id} disabled={busy}
                onClick={() => { setKind(id); setFiles([]); setError(""); }}
                className={`rounded-md px-3 py-1 text-xs font-medium ${kind === id ? "bg-background text-foreground shadow" : "text-muted-foreground hover:text-foreground"}`}>{label}</button>
            ))}
          </div>
          <div>
            <input ref={input} type="file" className="sr-only" multiple={kind === "carousel"}
              accept={kind === "reel" ? "video/mp4,video/quicktime" : kind === "story" ? "image/jpeg,image/png,image/webp,image/heic,image/heif,video/mp4,video/quicktime" : "image/jpeg,image/png,image/webp,image/heic,image/heif"}
              onChange={(e) => { pick(e.target.files); e.target.value = ""; }} />
            {previews.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {previews.map((p, i) => (
                  <div key={p.url} className="relative h-24 w-24 overflow-hidden rounded-lg bg-muted">
                    {p.video
                      ? <video src={p.url} className="h-full w-full object-cover" muted />
                      // eslint-disable-next-line @next/next/no-img-element
                      : <img src={p.url} alt={p.name} className="h-full w-full object-cover" />}
                    <button type="button" aria-label={`Remove ${p.name}`} disabled={busy} onClick={() => setFiles((f) => f.filter((_, j) => j !== i))}
                      className="absolute right-1 top-1 rounded-full bg-black/60 p-0.5 text-white hover:bg-black/80"><X className="h-3.5 w-3.5" aria-hidden /></button>
                  </div>
                ))}
                {files.length < max && (
                  <button type="button" onClick={() => input.current?.click()} disabled={busy}
                    className="flex h-24 w-24 items-center justify-center rounded-lg border border-dashed border-border text-muted-foreground hover:bg-muted/40" aria-label="Add another photo">
                    <ImagePlus className="h-5 w-5" aria-hidden />
                  </button>
                )}
              </div>
            ) : (
              <button type="button" onClick={() => input.current?.click()}
                className="flex w-full flex-col items-center gap-1 rounded-xl border border-dashed border-border px-4 py-8 text-sm text-muted-foreground hover:bg-muted/30">
                <ImagePlus className="h-6 w-6" aria-hidden />
                {kind === "reel" ? "Choose a video (MP4 or MOV, under 100 MB)" : kind === "carousel" ? "Choose 2 to 10 photos" : kind === "story" ? "Choose a photo or a video up to 60 seconds" : "Choose a photo (under 8 MB)"}
              </button>
            )}
            {kind === "reel" && <p className="mt-1.5 text-xs text-muted-foreground">Vertical 9:16 videos between 3 seconds and 15 minutes work best.</p>}
            {kind === "story" && <p className="mt-1.5 text-xs text-muted-foreground">Vertical 9:16 (1080×1920) looks best. Stickers, links and music can only be added in the Instagram app.</p>}
          </div>
          {kind !== "story" && <div>
            <label htmlFor="ig-caption" className="text-xs font-medium text-muted-foreground">Caption</label>
            <textarea id="ig-caption" value={caption} maxLength={CAPTION_LIMIT} rows={4} onChange={(e) => setCaption(e.target.value)} disabled={busy}
              placeholder="Weekend tournament this Saturday! Book your PC on Hash. #gaming #gamingcafe"
              className="mt-1 w-full rounded-lg border border-border bg-card p-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/60" />
            <p className={`text-right text-[11px] ${tags > 30 ? "text-red-300" : tags > 5 ? "text-amber-300" : "text-muted-foreground"}`}>{caption.length}/{CAPTION_LIMIT} · {tags} hashtag{tags === 1 ? "" : "s"}{tags > 5 ? ". Instagram is limiting posts to 5." : ""}</p>
          </div>}
          {error && <Banner tone="error">{error}</Banner>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
            <Button onClick={submit} disabled={busy || !ready || tags > 30}>
              {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
              {busy ? (kind === "reel" ? "Uploading video…" : "Posting…") : kind === "story" ? "Share story" : "Post to Instagram"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function newKey() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

async function findPost(vendorId: string, key: string, original: Error): Promise<IgPost> {
  for (let attempt = 0; attempt < 4; attempt++) {
    await new Promise((r) => setTimeout(r, 2000));
    try { return await igCall<IgPost>(vendorId, `/posts/${key}`); }
    catch (e) { if (e instanceof InstagramApiError && e.status === 404) break; }
  }
  throw new Error(original.message === "Could not reach the server. Check the connection and try again."
    ? "We couldn't confirm the post. Check your Instagram before posting again." : original.message);
}

/* ------------------------------------------------------------------ messages */

function Messages({ vendorId }: { vendorId: string }) {
  const [list, setList] = useState<IgConversation[] | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [thread, setThread] = useState<IgThread | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [threadError, setThreadError] = useState("");
  const bottom = useRef<HTMLDivElement>(null);

  const loadList = useCallback(async () => {
    try { setList((await igCall<{ items: IgConversation[] }>(vendorId, "/conversations")).items); setError(""); }
    catch (e) { setError(errorText(e, "Could not load messages")); setList((l) => l ?? []); }
  }, [vendorId]);
  const loadThread = useCallback(async (id: string) => {
    try { setThread(await igCall<IgThread>(vendorId, `/conversations/${encodeURIComponent(id)}`)); setThreadError(""); }
    catch (e) { setThreadError(errorText(e, "Could not load this conversation")); }
  }, [vendorId]);

  useEffect(() => { void loadList(); }, [loadList]);
  useEffect(() => { if (active) { setThread(null); void loadThread(active); } }, [active, loadThread]);
  // New DMs show up without a refresh while this tab is open.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void loadList();
      if (active) void loadThread(active);
    }, 20000);
    return () => clearInterval(timer);
  }, [active, loadList, loadThread]);
  useEffect(() => { bottom.current?.scrollIntoView({ block: "end" }); }, [thread?.messages.length]);

  async function send() {
    if (!active || !draft.trim()) return;
    setBusy(true); setThreadError("");
    try {
      await igCall(vendorId, `/conversations/${encodeURIComponent(active)}/messages`, { body: { message: draft.trim() } });
      setDraft("");
      await Promise.all([loadThread(active), loadList()]);
    } catch (e) { setThreadError(errorText(e, "Could not send the message")); }
    finally { setBusy(false); }
  }

  if (list === null) return <Spinner label="Loading messages…" />;
  return (
    <div className="space-y-2">
      {error && <Banner tone="error">{error}</Banner>}
      <div className="grid min-h-[480px] overflow-hidden rounded-2xl border border-white/[0.07] bg-[var(--dash-module-surface-bg)] md:grid-cols-[300px_1fr]">
        <ul className={`max-h-[560px] overflow-y-auto border-border md:border-r ${active ? "hidden md:block" : ""}`} aria-label="Conversations">
          {list.length === 0 && <Empty icon={MessagesSquare} title="No messages yet" hint="When a customer sends your Instagram a DM, it shows up here." />}
          {list.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => setActive(c.id)} aria-current={active === c.id || undefined}
                className={`relative flex w-full items-start gap-3 border-b border-white/[0.05] px-3.5 py-3 text-left transition hover:bg-white/[0.03] ${active === c.id ? "bg-white/[0.06] before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-primary" : ""}`}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#8b5cf6]/25 text-xs font-semibold uppercase text-[#ede9fe] ring-1 ring-[#8b5cf6]/30">
                  {(c.customer.username || "?").slice(0, 2)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-medium text-foreground">@{c.customer.username || "instagram user"}</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">{ago(c.updated_time)}</span>
                  </span>
                  <span className={`block truncate text-xs ${c.last_message && !c.last_message.from_cafe ? "font-medium text-foreground" : "text-muted-foreground"}`}>
                    {c.last_message?.from_cafe ? "You: " : ""}{c.last_message?.text || "Photo or attachment"}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className={`flex min-h-[420px] flex-col ${active ? "" : "hidden md:flex"}`}>
          {!active ? <Empty icon={MessagesSquare} title="Pick a conversation" /> : (
            <>
              <div className="flex items-center gap-2 border-b border-border px-3 py-2">
                <Button size="icon-sm" variant="ghost" className="md:hidden" onClick={() => setActive(null)} aria-label="Back to conversations"><X aria-hidden /></Button>
                <span className="text-sm font-semibold text-foreground">@{thread?.customer.username || list.find((c) => c.id === active)?.customer.username || "…"}</span>
                {thread?.customer.username && <a href={`https://instagram.com/${thread.customer.username}`} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground" aria-label="Open profile in Instagram"><ExternalLink className="h-3.5 w-3.5" aria-hidden /></a>}
              </div>
              <div className="flex-1 space-y-2 overflow-y-auto px-3 py-3" style={{ maxHeight: 440 }}>
                {!thread && !threadError && <Spinner label="Loading…" />}
                {thread?.messages.map((m) => (
                  <div key={m.id} className={`flex ${m.from_cafe ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[75%] rounded-2xl px-3.5 py-2 text-sm shadow-sm ${m.from_cafe ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md bg-white/[0.07] text-foreground"}`}>
                      <p className="whitespace-pre-wrap break-words">{m.text || <em className="opacity-70">Photo or attachment (open in Instagram)</em>}</p>
                      <p className="mt-0.5 text-[10px] opacity-70">{ago(m.created_time)}</p>
                    </div>
                  </div>
                ))}
                {thread && thread.messages.length >= 20 && <p className="text-center text-[11px] text-muted-foreground">Instagram shares the latest 20 messages of a chat.</p>}
                <div ref={bottom} />
              </div>
              {threadError && <div className="px-3 pb-2"><Banner tone="error">{threadError}</Banner></div>}
              {thread && !thread.can_reply && (
                <p className="border-t border-border px-3 py-2 text-xs text-amber-200">
                  Instagram only lets businesses reply within 24 hours of the customer&apos;s last message. Reply from the Instagram app instead, or wait for them to write again.
                </p>
              )}
              <div className="flex gap-2 border-t border-border p-2">
                <input value={draft} maxLength={1000} onChange={(e) => setDraft(e.target.value)} disabled={busy || !thread?.can_reply}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
                  placeholder="Write a message" aria-label="Message"
                  className="dashboard-module-input h-[34px] min-w-0 flex-1 px-3 text-sm" />
                <Button onClick={send} disabled={busy || !draft.trim() || !thread?.can_reply}>
                  {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}Send
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

type PendingConnect = { code: string | null; state: string | null; denied: string | null };
const PENDING_KEY = "hash:instagram-connect";
type ConnectResult = IgStatus | { ads: AdsStatus };
let connecting: { code: string; promise: Promise<ConnectResult> } | null = null;

function savePending(value: PendingConnect) {
  try { sessionStorage.setItem(PENDING_KEY, JSON.stringify(value)); } catch { /* private mode: the URL still worked once */ }
}
function readPending(): PendingConnect | null {
  try { return JSON.parse(sessionStorage.getItem(PENDING_KEY) || "null"); } catch { return null; }
}
function clearPending() {
  try { sessionStorage.removeItem(PENDING_KEY); } catch { /* ignore */ }
}

/** One connect request per sign-in code, however often the page mounts. The code works only once. */
function connectOnce(vendorId: string, pending: PendingConnect) {
  const code = pending.code || "";
  if (!connecting || connecting.code !== code) {
    connecting = {
      code,
      promise: igCall<ConnectResult>(vendorId, "/connect", { body: { code, state: pending.state } }).finally(() => clearPending()),
    };
  }
  return connecting.promise;
}

/* ------------------------------------------------------------------ page */

export function InstagramManager() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { selectedCafeId, can, activeStaff } = useAccess();
  const vendorId = selectedCafeId;
  const allowed = can("account.manage");
  const [status, setStatus] = useState<IgStatus | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<React.ReactNode>("");
  const [busy, setBusy] = useState(false);
  const [composer, setComposer] = useState(false);
  const [preset, setPreset] = useState<ComposerPreset>({ kind: "image" });
  const [replies, setReplies] = useState<{ chats: ReturnType<typeof waitingChats> | null; comments: number | null }>({ chats: null, comments: null });
  const [adsStatus, setAdsStatus] = useState<AdsStatus | null>(null);
  const [boostTarget, setBoostTarget] = useState<IgMedia | null>(null);
  const [pending, setPending] = useState<IgPost[]>([]);
  const [reloadKey, setReloadKey] = useState(0);

  const loadStatus = useCallback(async () => {
    if (!vendorId) return;
    try { setStatus(await igCall<IgStatus>(vendorId, "")); setError(""); }
    catch (e) { setError(errorText(e, "Could not load Instagram")); setStatus((s) => s ?? { configured: true, connected: false }); }
  }, [vendorId]);

  // Coming back from Instagram's (or Facebook's) sign-in page. The page can re-render (sign-in
  // refresh, subscription check) right after the redirect, so the code is kept in sessionStorage and
  // the one connect request is shared, instead of living in this component only.
  useEffect(() => {
    const code = params.get("code");
    const denied = params.get("error");
    if (!code && !denied) return;
    savePending({ code: code ? code.replace(/#_$/, "") : null, state: params.get("state"), denied: denied ? (params.get("error_description") || denied) : null });
    router.replace(pathname, { scroll: false });
  }, [params, pathname, router]);

  useEffect(() => {
    if (!vendorId || !allowed) return;
    const pending = readPending();
    if (!pending) { void loadStatus(); return; }
    if (pending.denied) {
      clearPending();
      setError("Instagram was not connected because access was not allowed. Press Connect Instagram to try again.");
      void loadStatus();
      return;
    }
    // Wait until the dashboard has the cafe's signed-in session, or the request goes out without it.
    if (!activeStaff) return;
    let live = true;
    setBusy(true);
    connectOnce(vendorId, pending)
      .then((s) => {
        if (!live) return;
        if ("ads" in s) {
          // Back from Facebook: Meta ads are connected, Instagram is unchanged.
          setAdsStatus(s.ads); setTab("ads"); void loadStatus();
          setNotice(s.ads.ready ? "Meta ads are connected. Boost any post from here." : "Meta ads are connected. Finish the setup below to start boosting.");
        } else { setStatus(s); setNotice(`Instagram @${s.profile?.username || s.username} is connected.`); }
        setError("");
      })
      .catch((e) => { if (live) { setError(errorText(e, "Could not connect")); void loadStatus(); } })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [vendorId, allowed, activeStaff, loadStatus]);

  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(""), 6000); return () => clearTimeout(t); }, [notice]);

  // Posts publish in a few steps on the server; check every few seconds until each is live.
  useEffect(() => {
    if (!vendorId || !pending.some((p) => p.status === "processing")) return;
    const timer = setTimeout(async () => {
      const updated = await Promise.all(pending.map((p) => (p.status === "processing"
        ? igCall<IgPost>(vendorId, `/posts/${p.id}`).catch(() => p) : Promise.resolve(p))));
      setPending(updated);
      const done = updated.find((p, i) => p.status !== pending[i].status);
      if (done?.status === "published") {
        setNotice(<>Posted to Instagram. {done.permalink && <a className="underline" href={done.permalink} target="_blank" rel="noreferrer">View it</a>}</>);
        setReloadKey((k) => k + 1);
      }
      if (done?.status === "failed") setError(done.error || "Instagram could not publish this post.");
    }, 3000);
    return () => clearTimeout(timer);
  }, [vendorId, pending]);

  async function connect() {
    if (!vendorId) return;
    setBusy(true); setError("");
    try { window.location.href = (await igCall<{ url: string }>(vendorId, "/connect-url", { body: {} })).url; }
    catch (e) { setError(errorText(e, "Could not start connecting Instagram")); setBusy(false); }
  }

  async function connectAds() {
    if (!vendorId) return;
    setBusy(true); setError("");
    try { window.location.href = (await igCall<{ url: string }>(vendorId, "/ads/connect-url", { body: {} })).url; }
    catch (e) { setError(errorText(e, "Could not start connecting Meta ads")); setBusy(false); }
  }

  function composeWith(next: ComposerPreset) { setPreset(next); setComposer(true); }
  const compose = (kind: IgPostKind) => composeWith({ kind });

  async function disconnect() {
    if (!vendorId || !(await confirmDialog("Disconnect Instagram from this cafe? Nothing is deleted on Instagram; you can connect again any time."))) return;
    try { await igCall(vendorId, "", { method: "DELETE" }); setStatus({ configured: status?.configured ?? true, connected: false }); }
    catch (e) { setError(errorText(e, "Could not disconnect")); }
  }

  function created(post: IgPost) {
    if (preset.ideaId && vendorId) markIdeaUsed(vendorId, preset.ideaId);
    setTab(post.kind === "story" ? "stories" : "posts");
    if (post.status === "published") {
      setNotice(<>Posted to Instagram. {post.permalink && <a className="underline" href={post.permalink} target="_blank" rel="noreferrer">View it</a>}</>);
      setReloadKey((k) => k + 1);
    } else setPending((list) => [post, ...list.filter((p) => p.id !== post.id)]);
  }

  const connected = !!status?.connected;

  // Who is waiting for an answer: the tab counts and the first steps on the overview. Read again when
  // the owner comes back to the overview, because they may just have replied.
  const usable = connected && !status?.needs_reconnect;
  useEffect(() => {
    if (!vendorId || !usable || tab !== "overview") return;
    let live = true;
    setReplies({ chats: null, comments: null });
    igCall<{ items: IgConversation[] }>(vendorId, "/conversations")
      .then((r) => { if (live) setReplies((s) => ({ ...s, chats: waitingChats(r.items) })); }).catch(() => { /* the Messages tab explains it */ });
    igCall<{ items: IgComment[] }>(vendorId, "/comments")
      .then((r) => { if (live) setReplies((s) => ({ ...s, comments: r.items.filter((c) => !c.answered && !c.hidden).length })); }).catch(() => { /* the Comments tab explains it */ });
    return () => { live = false; };
  }, [vendorId, usable, tab]);
  const replyList = useMemo(() => replyActions(replies.chats, replies.comments), [replies]);
  const actions = connected && vendorId ? (
    <>
      <Button variant="outline" onClick={() => compose("story")} disabled={!!status?.needs_reconnect}><CircleDot aria-hidden />Story</Button>
      <Button onClick={() => compose("image")} disabled={!!status?.needs_reconnect}><ImagePlus aria-hidden />New post</Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="outline" size="icon" aria-label="More Instagram options"><MoreHorizontal aria-hidden /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {status?.profile?.username && <DropdownMenuItem asChild><a href={`https://instagram.com/${status.profile.username}`} target="_blank" rel="noreferrer"><ExternalLink className="mr-2 h-4 w-4" aria-hidden />Open in Instagram</a></DropdownMenuItem>}
          <DropdownMenuItem onSelect={() => void connect()}><RefreshCw className="mr-2 h-4 w-4" aria-hidden />Reconnect</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void disconnect()} className="text-red-300 focus:text-red-200"><LogOut className="mr-2 h-4 w-4" aria-hidden />Disconnect</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  ) : undefined;

  const tabs = connected ? <SectionTabs label="Instagram" tabs={TABS.map((t) => (t.id === "messages" ? { ...t, badge: replies.chats?.count, badgeTone: "warn" as const }
    : t.id === "comments" ? { ...t, badge: replies.comments, badgeTone: "warn" as const } : t))} value={tab} onChange={setTab} /> : undefined;

  return (
    <>
      <header className="feature-page-header hash-page-header space-y-4">
        <SectionTitle icon={Instagram} tint="instagram" title="Instagram" description="Grow your cafe on Instagram: insights, posts, stories, DMs and ads in one place." actions={actions} />
        {tabs}
      </header>
      {/* Once connected, "Do this next" replaces the general tips. */}
      {status && !connected && <SmartInsights page="instagram" className="mb-3" />}
      <div className="feature-page-content feature-page-content-scroll space-y-5 pb-6">
        {!allowed ? (
          <Banner tone="warn">Ask the cafe owner for Settings access to manage Instagram.</Banner>
        ) : !vendorId || status === null ? (
          (busy ? <Spinner label="Connecting Instagram…" /> : <SectionSkeleton variant="cards" rows={4} className="py-6" label="Loading Instagram" />)
        ) : (
          <>
            {notice && <Banner tone="ok">{notice}</Banner>}
            {error && <Banner tone="error">{error}</Banner>}
            {!connected ? (
              <ConnectCard configured={status.configured} busy={busy} onConnect={connect} />
            ) : (
              <>
                {status.needs_reconnect && (
                  <Banner tone="warn">
                    <span className="inline-flex flex-wrap items-center gap-2"><AlertTriangle className="h-4 w-4" aria-hidden />Instagram access has expired or was removed.
                      <Button size="sm" variant="soft-warning" onClick={connect} disabled={busy}>Reconnect Instagram</Button></span>
                  </Banner>
                )}
                {!status.needs_reconnect && status.error && <Banner tone="error">{status.error}</Banner>}
                {!status.needs_reconnect && !!status.missing_scopes?.length && (
                  <Banner tone="warn">
                    <span className="inline-flex flex-wrap items-center gap-2"><AlertTriangle className="h-4 w-4" aria-hidden />Reconnect Instagram once to turn on {status.missing_scopes.includes("instagram_business_manage_insights") ? "insights for posts and stories" : "the newest features"}.
                      <Button size="sm" variant="soft-warning" onClick={connect} disabled={busy}>Reconnect Instagram</Button></span>
                  </Banner>
                )}
                {tab === "overview" && <ProfileBar status={status} />}
                {!status.needs_reconnect && (
                  <>
                    {tab === "overview" && <Overview vendorId={vendorId} reloadKey={reloadKey} replies={replyList} onCompose={composeWith} onTab={setTab}
                      onBoost={(m) => { setBoostTarget(m); setTab("ads"); }} />}
                    {tab === "posts" && <Posts vendorId={vendorId} reloadKey={reloadKey} pending={pending} onBoost={(m) => { setBoostTarget(m); setTab("ads"); }} />}
                    {tab === "stories" && <Stories vendorId={vendorId} onNew={() => compose("story")} />}
                    {tab === "comments" && <Comments vendorId={vendorId} />}
                    {tab === "messages" && <Messages vendorId={vendorId} />}
                    {tab === "ads" && <Ads vendorId={vendorId} connectBusy={busy} onConnect={connectAds} status={adsStatus} setStatus={setAdsStatus}
                      boostTarget={adsStatus?.ready ? boostTarget : null} setBoostTarget={setBoostTarget} />}
                  </>
                )}
                <NewPostDialog vendorId={vendorId} open={composer} onOpenChange={setComposer} onCreated={created} preset={preset} />
              </>
            )}
          </>
        )}
      </div>
    </>
  );
}
