"use client";

/**
 * Meta Business tools on the Instagram page: live stories with their numbers, what each post
 * achieved, and Meta ads (boost a post, follow and pause campaigns). Everything goes through the
 * dashboard service with the cafe's own connected accounts; no Meta token reaches the browser.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, ArrowUpRight, BadgeCheck, Bookmark, CalendarDays, Check, CheckCircle2, CircleDot, Clock, CreditCard, ExternalLink,
  Eye, Heart, Link2, Loader2, MapPin, Megaphone, MessageCircle, MessagesSquare, MoreHorizontal, MousePointerClick, Pause, Play,
  RefreshCw, Reply, Rocket, Share2, ShieldCheck, Sparkles, Target, TrendingUp, UserPlus, Users, Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import * as SliderPrimitive from "@radix-ui/react-slider";
import { Slider } from "@/components/ui/slider";
import { confirmDialog } from "@/app/components/confirm-dialog";
import { cafeBookingUrl } from "@/lib/booking-poster";
import {
  ago, AdCampaign, AdInsights, AdsOverview, AdsStatus, Boost, BoostGoal, BoostOptions, compact, igCall, IgContentItem, IgMedia,
  IgMediaInsights, IgMetrics, IgStory, money,
} from "@/lib/instagram-api";

const errorText = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);
const SURFACE = "rounded-2xl border border-white/[0.07] bg-[var(--dash-module-surface-bg)]";
/** Meta's own blue, only for the "Continue with Facebook" mark. */
const META_BLUE = "#0866FF";

function Note({ tone, children }: { tone: "error" | "warn" | "ok" | "info"; children: React.ReactNode }) {
  const tones = {
    error: "border-red-500/35 bg-red-500/10 text-red-200",
    warn: "border-amber-500/35 bg-amber-500/10 text-amber-100",
    ok: "border-emerald-500/35 bg-emerald-500/10 text-emerald-100",
    info: "border-white/[0.08] bg-white/[0.03] text-muted-foreground",
  };
  return <div role={tone === "error" ? "alert" : "status"} className={`rounded-xl border px-3.5 py-2.5 text-sm ${tones[tone]}`}>{children}</div>;
}

function Loading({ label }: { label: string }) {
  return <div className="flex items-center justify-center gap-2 py-14 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />{label}</div>;
}

function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="inline-flex rounded-xl border border-white/[0.07] bg-white/[0.025] p-1" role="tablist" aria-label={label}>
      {options.map(([id, text]) => (
        <button key={String(id)} type="button" role="tab" aria-selected={value === id} onClick={() => onChange(id)}
          className={`rounded-lg px-3 py-1 text-xs font-medium transition ${value === id ? "bg-white/[0.09] text-foreground ring-1 ring-white/[0.08]" : "text-muted-foreground hover:text-foreground"}`}>
          {text}
        </button>
      ))}
    </div>
  );
}

function Metric({ label, value, icon: Icon, format = compact }: { label: string; value?: number | null; icon: typeof Eye; format?: (v?: number | null) => string }) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2.5">
      <p className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground"><Icon className="h-3.5 w-3.5" aria-hidden />{label}</p>
      <p className="mt-0.5 text-lg font-semibold tabular-nums tracking-tight text-foreground">{format(value)}</p>
    </div>
  );
}

const thumb = (m: { media_type?: string; media_url?: string; thumbnail_url?: string }) => (m.media_type === "VIDEO" ? m.thumbnail_url : m.media_url) || m.thumbnail_url;

/* ------------------------------------------------------------------ stories */

const STORY_LIFE_MS = 24 * 3600 * 1000;

function StoryCard({ story }: { story: IgStory }) {
  const posted = story.timestamp ? Date.parse(story.timestamp.replace(/\+0000$/, "Z")) : NaN;
  const left = Number.isNaN(posted) ? null : Math.max(0, STORY_LIFE_MS - (Date.now() - posted));
  const hours = left == null ? null : Math.floor(left / 3600000);
  const m = story.metrics;
  const src = thumb(story);
  return (
    <li className={`${SURFACE} overflow-hidden`}>
      <div className="relative aspect-[9/16] max-h-[340px] w-full bg-muted">
        {src
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={src} alt="Instagram story" loading="lazy" className="h-full w-full object-cover" />
          : <span className="flex h-full w-full items-center justify-center"><CircleDot className="h-6 w-6 text-muted-foreground" aria-hidden /></span>}
        <span className="absolute inset-x-0 top-0 p-2.5" style={{ background: "linear-gradient(180deg, rgba(0,0,0,0.75), rgba(0,0,0,0.35) 70%, rgba(0,0,0,0))" }}>
          {left != null && (
            <span className="block h-[3px] overflow-hidden rounded-full bg-white/25"><span className="block h-full rounded-full bg-white" style={{ width: `${(left / STORY_LIFE_MS) * 100}%` }} /></span>
          )}
          <span className="mt-2 flex items-center justify-between text-[11px] font-medium text-white/90">
            <span className="inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 backdrop-blur">{story.media_type === "VIDEO" ? <Play className="h-3 w-3 fill-white" aria-hidden /> : null}{ago(story.timestamp)}</span>
            {hours != null && <span className="inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 backdrop-blur"><Clock className="h-3 w-3" aria-hidden />{hours}h left</span>}
          </span>
        </span>
        {story.permalink && (
          <a href={story.permalink} target="_blank" rel="noreferrer" aria-label="Open story in Instagram"
            className="absolute bottom-2.5 right-2.5 rounded-full bg-black/55 p-1.5 text-white backdrop-blur hover:bg-black/75"><ExternalLink className="h-3.5 w-3.5" aria-hidden /></a>
        )}
      </div>
      <div className="p-3">
        {m ? (
          <dl className="grid grid-cols-3 gap-x-2 gap-y-2.5 text-center">
            {([["Views", m.views], ["Reach", m.reach], ["Replies", m.replies], ["Taps", m.navigation], ["Profile", m.profile_visits], ["Follows", m.follows]] as const).map(([label, value]) => (
              <div key={label}><dd className="text-base font-semibold tabular-nums text-foreground">{compact(value)}</dd><dt className="text-[10px] text-muted-foreground">{label}</dt></div>
            ))}
          </dl>
        ) : <p className="py-2 text-center text-xs text-muted-foreground">Numbers appear once 5 people have viewed it.</p>}
      </div>
    </li>
  );
}

export function Stories({ vendorId, onNew }: { vendorId: string; onNew: () => void }) {
  const [items, setItems] = useState<IgStory[] | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    try { setItems((await igCall<{ items: IgStory[] }>(vendorId, "/stories")).items); setError(""); }
    catch (e) { setError(errorText(e, "Could not load stories")); setItems((s) => s ?? []); }
    finally { setLoading(false); }
  }, [vendorId]);
  useEffect(() => { void load(); }, [load]);

  const totals = useMemo(() => (items ?? []).reduce((t, s) => ({
    views: t.views + (s.metrics?.views ?? 0), replies: t.replies + (s.metrics?.replies ?? 0), reach: Math.max(t.reach, s.metrics?.reach ?? 0),
  }), { views: 0, replies: 0, reach: 0 }), [items]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-foreground">Live stories</h2>
          <p className="text-xs text-muted-foreground">Stories from the last 24 hours. Instagram keeps their numbers only while they are live.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={load} disabled={loading}><RefreshCw className={loading ? "animate-spin" : ""} aria-hidden />Refresh</Button>
          <Button size="sm" onClick={onNew}><CircleDot aria-hidden />Add story</Button>
        </div>
      </div>
      {error && <Note tone="error">{error}</Note>}
      {items === null ? <Loading label="Loading stories…" /> : items.length === 0 ? (
        <div className={`${SURFACE} flex flex-col items-center gap-3 px-6 py-14 text-center`}>
          <span className="grid h-14 w-14 place-items-center rounded-full p-[2.5px]" style={{ background: "conic-gradient(from 210deg, #f59e0b, #ec4899, #8b5cf6, #f59e0b)" }}>
            <span className="grid h-full w-full place-items-center rounded-full bg-background"><CircleDot className="h-6 w-6 text-foreground" aria-hidden /></span>
          </span>
          <p className="text-sm font-medium text-foreground">No story is live right now</p>
          <p className="max-w-sm text-xs text-muted-foreground">Share today&apos;s offer, a tournament or a free PC. Stories sit at the top of your followers&apos; feed for 24 hours.</p>
          <Button onClick={onNew}><CircleDot aria-hidden />Add a story</Button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3 sm:max-w-md">
            <Metric label="Live" value={items.length} icon={CircleDot} />
            <Metric label="Total views" value={totals.views} icon={Eye} />
            <Metric label="Replies" value={totals.replies} icon={Reply} />
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">{items.map((s) => <StoryCard key={s.id} story={s} />)}</ul>
        </>
      )}
      <p className="text-[11px] text-muted-foreground">Stories posted from Hash are a photo or video. Stickers, links and music can only be added in the Instagram app.</p>
    </div>
  );
}

/* ------------------------------------------------------------------ what each post achieved */

type Sort = "reach" | "views" | "total_interactions" | "saved" | "shares";

export function ContentPerformance({ vendorId, onOpen }: { vendorId: string; onOpen?: (item: IgMedia) => void }) {
  const [items, setItems] = useState<IgContentItem[] | null>(null);
  const [sort, setSort] = useState<Sort>("reach");
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    igCall<{ items: IgContentItem[] }>(vendorId, "/content?limit=12")
      .then((r) => { if (live) setItems(r.items); })
      .catch((e) => { if (live) { setError(errorText(e, "Could not load post numbers")); setItems([]); } });
    return () => { live = false; };
  }, [vendorId]);

  const rows = useMemo(() => [...(items ?? [])].sort((a, b) => (b.metrics?.[sort] ?? -1) - (a.metrics?.[sort] ?? -1)), [items, sort]);
  const best = rows[0]?.metrics?.[sort] ?? 0;

  return (
    <section className={`${SURFACE} p-4`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground"><TrendingUp className="h-4 w-4 text-[#f9a8d4]" aria-hidden />What&apos;s working</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">Your latest 12 posts, best first. Boost the ones that already do well.</p>
        </div>
        <Segmented label="Rank posts by" value={sort} onChange={setSort}
          options={[["reach", "Reach"], ["views", "Views"], ["total_interactions", "Interactions"], ["saved", "Saves"], ["shares", "Shares"]]} />
      </div>
      {error && <div className="mt-3"><Note tone="error">{error}</Note></div>}
      {items === null ? <Loading label="Adding up each post…" /> : rows.length === 0 ? null : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="pb-2 font-medium">Post</th>
                {[["reach", "Reach"], ["views", "Views"], ["total_interactions", "Interactions"], ["saved", "Saves"], ["shares", "Shares"]].map(([k, l]) => (
                  <th key={k} className={`pb-2 text-right font-medium ${sort === k ? "text-foreground" : ""}`}>{l}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((item, i) => {
                const value = item.metrics?.[sort] ?? 0;
                return (
                  <tr key={item.id} className="group border-t border-white/[0.05]">
                    <td className="py-2 pr-3">
                      <button type="button" onClick={() => (onOpen ? onOpen(item) : item.permalink && window.open(item.permalink, "_blank", "noopener"))} className="flex min-w-0 items-center gap-3 text-left">
                        <span className="w-5 shrink-0 text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {thumb(item) ? <img src={thumb(item)} loading="lazy" decoding="async" alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover ring-1 ring-white/10" /> : <span className="h-10 w-10 shrink-0 rounded-lg bg-muted" />}
                        <span className="min-w-0">
                          <span className="block max-w-[260px] truncate text-sm text-foreground group-hover:underline">{item.caption?.split("\n")[0] || "No caption"}</span>
                          <span className="mt-1 block h-1 w-28 rounded-full bg-white/[0.06]"><span className="block h-1 rounded-full bg-[#ec4899]" style={{ width: `${best ? (value / best) * 100 : 0}%` }} /></span>
                        </span>
                      </button>
                    </td>
                    {(["reach", "views", "total_interactions", "saved", "shares"] as const).map((k) => (
                      <td key={k} className={`py-2 text-right tabular-nums ${sort === k ? "font-semibold text-foreground" : "text-muted-foreground"}`}>{compact(item.metrics?.[k])}</td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Numbers for one post, inside the post drawer. */
export function PostInsights({ vendorId, mediaId }: { vendorId: string; mediaId: string }) {
  const [data, setData] = useState<IgMediaInsights | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    setData(null); setError("");
    igCall<IgMediaInsights>(vendorId, `/media/${mediaId}/insights`)
      .then((d) => { if (live) setData(d); })
      .catch((e) => { if (live) setError(errorText(e, "Could not load this post's numbers")); });
    return () => { live = false; };
  }, [vendorId, mediaId]);
  if (error) return <p className="text-xs text-muted-foreground">{error}</p>;
  if (!data) return <div className="grid grid-cols-3 gap-2">{[0, 1, 2].map((i) => <div key={i} className="h-[62px] animate-pulse rounded-xl bg-white/[0.04]" />)}</div>;
  const m: IgMetrics = data.metrics ?? {};
  const seconds = (v?: number | null) => (v == null ? "—" : `${(v / 1000).toFixed(1)}s`);
  return (
    <div className="grid grid-cols-3 gap-2">
      <Metric label="Reach" value={m.reach} icon={Users} />
      <Metric label="Views" value={m.views} icon={Eye} />
      <Metric label="Interactions" value={m.total_interactions} icon={Heart} />
      <Metric label="Saves" value={m.saved} icon={Bookmark} />
      <Metric label="Shares" value={m.shares} icon={Share2} />
      {data.media_product_type === "REELS"
        ? <Metric label="Avg. watch" value={m.ig_reels_avg_watch_time} icon={Clock} format={seconds} />
        : <Metric label="New follows" value={m.follows} icon={UserPlus} />}
    </div>
  );
}

/* ------------------------------------------------------------------ boost a post */

const GOALS: { id: BoostGoal; title: string; text: string; icon: typeof Eye }[] = [
  { id: "messages", title: "More DMs", text: "People nearby message you to book or ask prices.", icon: MessagesSquare },
  { id: "website", title: "More bookings", text: "Sends people to your Hash booking page.", icon: MousePointerClick },
  { id: "engagement", title: "More likes & comments", text: "Gets the post liked, saved and shared.", icon: Heart },
  { id: "reach", title: "More people see it", text: "Shows it to as many locals as possible.", icon: Eye },
];

function newKey() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function Label({ children, hint }: { children: React.ReactNode; hint?: React.ReactNode }) {
  return <div className="mb-2 flex items-baseline justify-between gap-2"><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{children}</p>{hint && <p className="text-xs text-muted-foreground">{hint}</p>}</div>;
}

export function BoostDialog({ vendorId, media, onClose, onBoosted }: { vendorId: string; media: IgMedia | null; onClose: () => void; onBoosted: (b: Boost) => void }) {
  const [options, setOptions] = useState<BoostOptions | null>(null);
  const [loadError, setLoadError] = useState("");
  const [goal, setGoal] = useState<BoostGoal>("messages");
  const [budget, setBudget] = useState(300);
  const [days, setDays] = useState(7);
  const [radius, setRadius] = useState(5);
  const [ages, setAges] = useState<[number, number]>([18, 35]);
  const [gender, setGender] = useState<"all" | "men" | "women">("all");
  const [placements, setPlacements] = useState<"instagram" | "instagram_facebook">("instagram");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const key = useRef("");

  useEffect(() => {
    if (!media) return;
    let live = true;
    setOptions(null); setLoadError(""); setError(""); key.current = "";
    setLink(cafeBookingUrl(vendorId, undefined, { utm_source: "instagram", utm_medium: "paid" }));
    igCall<BoostOptions>(vendorId, `/ads/boost-options?media_id=${encodeURIComponent(media.id)}`)
      .then((o) => { if (live) { setOptions(o); if (o.min_daily_budget && budget < o.min_daily_budget) setBudget(Math.ceil(o.min_daily_budget)); } })
      .catch((e) => { if (live) setLoadError(errorText(e, "Could not check this post")); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendorId, media]);
  useEffect(() => { key.current = ""; }, [goal, budget, days, radius, ages, gender, placements, link]);

  const currency = options?.currency || "INR";
  const minimum = options?.min_daily_budget ?? 0;
  const total = budget * days;
  const locationLabel = options?.location?.latitude != null ? `${radius} km around your cafe` : options?.location?.pincode ? `PIN code ${options.location.pincode}` : "Add your cafe location in Settings";
  const valid = !!options?.eligible && budget >= minimum && budget > 0 && (goal !== "website" || link.startsWith("https://")) && (options?.location?.latitude != null || !!options?.location?.pincode);

  async function submit() {
    if (!media || !(await confirmDialog(`Boost this post for up to ${money(total, currency)} (${money(budget, currency)} a day for ${days} days)? Meta charges your ad account's payment method.`))) return;
    setBusy(true); setError("");
    if (!key.current) key.current = newKey();
    try {
      const boost = await igCall<Boost>(vendorId, "/ads/boosts", {
        timeoutMs: 90000,
        body: { client_id: key.current, media_id: media.id, goal, daily_budget: budget, days, placements,
          website_url: goal === "website" ? link : undefined,
          audience: { radius_km: radius, age_min: ages[0], age_max: ages[1], gender } },
      });
      onBoosted(boost);
      onClose();
    } catch (e) { key.current = ""; setError(errorText(e, "Could not boost this post")); }
    finally { setBusy(false); }
  }

  return (
    <Dialog open={!!media} onOpenChange={(v) => { if (!v && !busy) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto p-0">
        <div className="grid md:grid-cols-[260px_1fr]">
          <aside className="border-b border-white/[0.07] bg-black/20 p-5 md:border-b-0 md:border-r">
            <DialogHeader className="space-y-1 text-left">
              <DialogTitle className="flex items-center gap-2"><Rocket className="h-5 w-5 text-[#f9a8d4]" aria-hidden />Boost post</DialogTitle>
              <DialogDescription>Shown as an ad to people near your cafe, with its likes and comments.</DialogDescription>
            </DialogHeader>
            {media && (
              <div className="mt-4 overflow-hidden rounded-xl ring-1 ring-white/10">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {thumb(media) ? <img src={thumb(media)} loading="lazy" decoding="async" alt="" className="aspect-[4/5] w-full object-cover" /> : <div className="aspect-[4/5] bg-muted" />}
                <p className="line-clamp-2 bg-black/30 px-3 py-2 text-xs text-muted-foreground">{media.caption || "No caption"}</p>
              </div>
            )}
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted-foreground">Daily budget</dt><dd className="tabular-nums text-foreground">{money(budget, currency)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Duration</dt><dd className="text-foreground">{days} days</dd></div>
              <div className="flex justify-between border-t border-white/[0.07] pt-2"><dt className="font-medium text-foreground">Total, at most</dt><dd className="text-base font-semibold tabular-nums text-foreground">{money(total, currency)}</dd></div>
            </dl>
            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">Meta reviews every ad, usually within a few hours, before it starts. You can pause it any time from Ads.</p>
          </aside>

          <div className="space-y-6 p-5">
            {loadError && <Note tone="error">{loadError}</Note>}
            {!options && !loadError && <Loading label="Checking the post and your ad account…" />}
            {options && !options.eligible && <Note tone="warn">Instagram doesn&apos;t allow this post to be boosted: {options.reason}</Note>}
            {options && options.eligible && (
              <>
                <section>
                  <Label>Goal</Label>
                  <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Goal">
                    {GOALS.map((g) => (
                      <button key={g.id} type="button" role="radio" aria-checked={goal === g.id} onClick={() => setGoal(g.id)}
                        className={`flex items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition ${goal === g.id ? "border-primary/60 bg-primary/10 ring-1 ring-primary/30" : "border-white/[0.07] bg-white/[0.02] hover:border-white/[0.15]"}`}>
                        <g.icon className={`mt-0.5 h-4 w-4 shrink-0 ${goal === g.id ? "text-primary" : "text-muted-foreground"}`} aria-hidden />
                        <span><span className="block text-sm font-medium text-foreground">{g.title}</span><span className="block text-xs text-muted-foreground">{g.text}</span></span>
                        {goal === g.id && <Check className="ml-auto h-4 w-4 shrink-0 text-primary" aria-hidden />}
                      </button>
                    ))}
                  </div>
                  {goal === "website" && (
                    <div className="mt-3">
                      <label htmlFor="boost-link" className="text-xs text-muted-foreground">Booking link</label>
                      <div className="mt-1 flex items-center gap-2">
                        <Link2 className="h-4 w-4 text-muted-foreground" aria-hidden />
                        <input id="boost-link" value={link} onChange={(e) => setLink(e.target.value.trim())} className="dashboard-module-input h-[34px] min-w-0 flex-1 px-3 text-sm" />
                      </div>
                    </div>
                  )}
                </section>

                <section>
                  <Label hint={<span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden />{locationLabel}</span>}>Audience</Label>
                  <div className="space-y-4 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5">
                    {options.location?.latitude != null && (
                      <div>
                        <div className="mb-2 flex justify-between text-xs"><span className="text-muted-foreground">Distance from cafe</span><span className="font-medium tabular-nums text-foreground">{radius} km</span></div>
                        <Slider min={1} max={40} step={1} value={[radius]} onValueChange={([v]) => setRadius(v)} aria-label="Distance from cafe" />
                      </div>
                    )}
                    <div>
                      <div className="mb-2 flex justify-between text-xs"><span className="text-muted-foreground">Age</span><span className="font-medium tabular-nums text-foreground">{ages[0]}–{ages[1] === 65 ? "65+" : ages[1]}</span></div>
                      <SliderPrimitive.Root min={18} max={65} step={1} minStepsBetweenThumbs={1} value={ages} onValueChange={(v) => setAges([v[0], v[1]] as [number, number])}
                        className="relative flex w-full touch-none select-none items-center" aria-label="Age range">
                        <SliderPrimitive.Track className="relative h-2 w-full grow overflow-hidden rounded-full bg-secondary"><SliderPrimitive.Range className="absolute h-full bg-primary" /></SliderPrimitive.Track>
                        {[0, 1].map((i) => <SliderPrimitive.Thumb key={i} aria-label={i ? "Oldest age" : "Youngest age"} className="block h-5 w-5 rounded-full border-2 border-primary bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />)}
                      </SliderPrimitive.Root>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <Segmented label="Gender" value={gender} onChange={setGender} options={[["all", "Everyone"], ["men", "Men"], ["women", "Women"]]} />
                      <Segmented label="Where" value={placements} onChange={setPlacements} options={[["instagram", "Instagram"], ["instagram_facebook", "Instagram + Facebook"]]} />
                    </div>
                  </div>
                </section>

                <section>
                  <Label hint={minimum ? `Meta minimum ${money(minimum, currency)} a day` : undefined}>Budget and duration</Label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <div className="flex items-center rounded-xl border border-white/[0.09] bg-black/20 px-3 focus-within:ring-2 focus-within:ring-primary/50">
                        <Wallet className="h-4 w-4 text-muted-foreground" aria-hidden />
                        <input type="number" inputMode="numeric" min={minimum || 1} value={budget} aria-label="Daily budget"
                          onChange={(e) => setBudget(Math.max(0, Number(e.target.value)))} className="h-10 min-w-0 flex-1 bg-transparent px-2 text-base font-semibold tabular-nums text-foreground outline-none" />
                        <span className="text-xs text-muted-foreground">/ day</span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {[200, 500, 1000, 2000].filter((v) => v >= minimum).map((v) => (
                          <button key={v} type="button" onClick={() => setBudget(v)} className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs tabular-nums transition ${budget === v ? "bg-white/[0.1] text-foreground ring-1 ring-white/15" : "bg-white/[0.03] text-muted-foreground hover:text-foreground"}`}>{money(v, currency)}</button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center rounded-xl border border-white/[0.09] bg-black/20 px-3">
                        <CalendarDays className="h-4 w-4 text-muted-foreground" aria-hidden />
                        <input type="number" min={1} max={options.max_days} value={days} aria-label="Number of days"
                          onChange={(e) => setDays(Math.min(options.max_days, Math.max(1, Number(e.target.value) || 1)))} className="h-10 min-w-0 flex-1 bg-transparent px-2 text-base font-semibold tabular-nums text-foreground outline-none" />
                        <span className="text-xs text-muted-foreground">days</span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {[3, 7, 14, 30].map((v) => (
                          <button key={v} type="button" onClick={() => setDays(v)} className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs transition ${days === v ? "bg-white/[0.1] text-foreground ring-1 ring-white/15" : "bg-white/[0.03] text-muted-foreground hover:text-foreground"}`}>{v} days</button>
                        ))}
                      </div>
                    </div>
                  </div>
                  {budget < minimum && <p className="mt-2 text-xs text-red-300">Meta needs at least {money(minimum, currency)} a day for this ad account.</p>}
                </section>
              </>
            )}
            {error && <Note tone="error">{error}</Note>}
            <div className="flex items-center justify-end gap-2 border-t border-white/[0.07] pt-4">
              <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
              <Button onClick={submit} disabled={busy || !valid}>
                {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Rocket aria-hidden />}
                {busy ? "Creating the ad…" : `Boost for ${money(total, currency)}`}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Pick one of the latest posts to boost. */
function PostPicker({ vendorId, open, onClose, onPick }: { vendorId: string; open: boolean; onClose: () => void; onPick: (m: IgMedia) => void }) {
  const [items, setItems] = useState<IgMedia[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open || items) return;
    igCall<{ items: IgMedia[] }>(vendorId, "/media?limit=18").then((r) => setItems(r.items)).catch((e) => setError(errorText(e, "Could not load posts")));
  }, [open, items, vendorId]);
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>Choose a post to boost</DialogTitle><DialogDescription>Posts that already did well usually make the best ads.</DialogDescription></DialogHeader>
        {error && <Note tone="error">{error}</Note>}
        {!items && !error ? <Loading label="Loading posts…" /> : (
          <ul className="grid max-h-[60vh] grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4">
            {(items ?? []).map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => onPick(m)} className="group relative block aspect-[4/5] w-full overflow-hidden rounded-xl bg-muted ring-1 ring-white/[0.07] hover:ring-primary/60">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {thumb(m) && <img src={thumb(m)} loading="lazy" decoding="async" alt={m.caption?.slice(0, 60) || "Post"} className="h-full w-full object-cover transition group-hover:scale-[1.03]" />}
                  <span className="absolute inset-x-0 bottom-0 flex gap-2 bg-gradient-to-t from-black/80 to-transparent px-2 pb-1.5 pt-6 text-[11px] font-semibold text-white/90">
                    <span className="inline-flex items-center gap-0.5"><Heart className="h-3 w-3 fill-white/90" aria-hidden />{compact(m.like_count)}</span>
                    <span className="inline-flex items-center gap-0.5"><MessageCircle className="h-3 w-3 fill-white/90" aria-hidden />{compact(m.comments_count)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ ads */

function ConnectAds({ busy, onConnect }: { busy: boolean; onConnect: () => void }) {
  return (
    <div className={`${SURFACE} overflow-hidden`}>
      <div className="grid gap-6 p-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="space-y-4">
          <span className="grid h-12 w-12 place-items-center rounded-2xl text-white" style={{ background: META_BLUE }}><Megaphone className="h-6 w-6" aria-hidden /></span>
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-foreground">Boost posts and run ads from Hash</h2>
            <p className="mt-1 max-w-lg text-sm text-muted-foreground">Connect your Meta ad account once. Then boost any post to people near your cafe, and see what you spent and what it brought in, next to your Instagram numbers.</p>
          </div>
          <ul className="grid gap-2 text-sm sm:grid-cols-2">
            {([[Rocket, "Boost a post in under a minute"], [Target, "Reach gamers within a few km"], [TrendingUp, "Spend, reach and results per ad"], [Pause, "Pause or restart any campaign"]] as const).map(([Icon, text]) => (
              <li key={text} className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-foreground"><Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden />{text}</li>
            ))}
          </ul>
          <Button size="lg" onClick={onConnect} disabled={busy} className="text-white" style={{ background: META_BLUE }}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Megaphone aria-hidden />}Continue with Facebook
          </Button>
        </div>
        <div className="rounded-xl border border-white/[0.07] bg-black/20 p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">You&apos;ll need</p>
          <ol className="mt-3 space-y-3 text-sm">
            {([
              ["A Facebook Page linked to this Instagram", "Meta Business Suite > Settings > Instagram accounts."],
              ["A Meta ad account", "Created free in Meta Business Suite > Settings > Ad accounts."],
              ["A payment method on that ad account", "Meta charges it directly. Hash never sees your card."],
              ["Admin or advertiser access", "On the ad account and the Page, for the Facebook login you use."],
            ] as const).map(([title, hint], i) => (
              <li key={title} className="flex gap-3">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-white/[0.06] text-xs font-semibold text-foreground">{i + 1}</span>
                <span><span className="block font-medium text-foreground">{title}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}

function SetupCard({ vendorId, status, onChanged }: { vendorId: string; status: AdsStatus; onChanged: (s: AdsStatus) => void }) {
  const [account, setAccount] = useState(status.ad_account?.id ?? "");
  const [page, setPage] = useState(status.page?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    setBusy(true); setError("");
    try { onChanged(await igCall<AdsStatus>(vendorId, "/ads/settings", { method: "PUT", body: { ad_account_id: account || null, page_id: page || null } })); }
    catch (e) { setError(errorText(e, "Could not save")); }
    finally { setBusy(false); }
  }
  const select = "dashboard-module-input h-[38px] w-full px-3 text-sm";
  return (
    <section className={`${SURFACE} p-5`}>
      <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground"><AlertTriangle className="h-4 w-4 text-amber-300" aria-hidden />Finish setting up ads</h3>
      <ul className="mt-3 space-y-1.5">
        {(status.issues ?? []).map((issue) => <li key={issue} className="flex gap-2 text-sm text-amber-100"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" />{issue}</li>)}
      </ul>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-muted-foreground">Ad account
          <select value={account} onChange={(e) => setAccount(e.target.value)} className={`${select} mt-1`}>
            <option value="">Choose…</option>
            {(status.ad_accounts ?? []).map((a) => <option key={a.id} value={a.id}>{a.name} · {a.currency}{a.status !== "active" ? ` (${a.status.replace("_", " ")})` : ""}</option>)}
          </select>
        </label>
        <label className="text-xs text-muted-foreground">Facebook Page linked to Instagram
          <select value={page} onChange={(e) => setPage(e.target.value)} className={`${select} mt-1`}>
            <option value="">Choose…</option>
            {(status.pages ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}{p.instagram_username ? ` · @${p.instagram_username}` : " · no Instagram linked"}</option>)}
          </select>
        </label>
      </div>
      {error && <div className="mt-3"><Note tone="error">{error}</Note></div>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={save} disabled={busy}>{busy && <Loader2 className="animate-spin" aria-hidden />}Save and check again</Button>
        {status.ad_account && !status.ad_account.has_payment_method && (
          <Button variant="outline" asChild><a href={`https://business.facebook.com/billing_hub/payment_settings?asset_id=${status.ad_account.id.replace("act_", "")}`} target="_blank" rel="noreferrer"><CreditCard aria-hidden />Add payment method</a></Button>
        )}
        <Button variant="ghost" asChild><a href="https://business.facebook.com/latest/settings" target="_blank" rel="noreferrer"><ExternalLink aria-hidden />Open Meta Business Suite</a></Button>
      </div>
    </section>
  );
}

function statusPill(c: AdCampaign) {
  if (c.review === "DISAPPROVED") return { text: "Rejected", cls: "bg-red-500/15 text-red-300 ring-red-400/20" };
  if (c.review === "PENDING_REVIEW" || c.effective_status === "IN_PROCESS") return { text: "In review", cls: "bg-blue-500/15 text-blue-300 ring-blue-400/20" };
  if (c.effective_status === "WITH_ISSUES" || c.review === "WITH_ISSUES") return { text: "Needs attention", cls: "bg-amber-500/15 text-amber-300 ring-amber-300/20" };
  if (c.stop_time && Date.parse(c.stop_time) < Date.now()) return { text: "Ended", cls: "bg-white/[0.06] text-muted-foreground ring-white/10" };
  if (c.status === "ACTIVE") return { text: "Active", cls: "bg-emerald-500/15 text-emerald-300 ring-emerald-300/20" };
  return { text: "Paused", cls: "bg-white/[0.06] text-muted-foreground ring-white/10" };
}

function CampaignRow({ c, currency, adAccount, onToggle, busy }: { c: AdCampaign; currency: string; adAccount: string; onToggle: () => void; busy: boolean }) {
  const pill = statusPill(c);
  const i: AdInsights = c.insights;
  const ended = pill.text === "Ended";
  const manager = `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${adAccount.replace("act_", "")}&selected_campaign_ids=${c.id}`;
  return (
    <li className={`${SURFACE} p-4 transition hover:border-white/[0.12]`}>
      <div className="flex flex-wrap items-start gap-4">
        {c.boost?.thumbnail
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={c.boost.thumbnail} loading="lazy" decoding="async" alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover ring-1 ring-white/10" />
          : <span className="grid h-16 w-16 shrink-0 place-items-center rounded-xl bg-white/[0.04] ring-1 ring-white/[0.07]"><Megaphone className="h-5 w-5 text-muted-foreground" aria-hidden /></span>}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-sm font-semibold text-foreground">{c.boost?.caption?.split("\n")[0] || c.name}</p>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${pill.cls}`}>{pill.text}</span>
            {c.boost && <span className="inline-flex items-center gap-1 rounded-full bg-[#ec4899]/12 px-2 py-0.5 text-[11px] font-medium text-[#f9a8d4] ring-1 ring-[#ec4899]/25"><Rocket className="h-3 w-3" aria-hidden />Boost</span>}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {c.daily_budget ? `${money(c.daily_budget, currency)} a day` : c.lifetime_budget ? `${money(c.lifetime_budget, currency)} total` : "Budget set in Ads Manager"}
            {c.stop_time ? ` · ${ended ? "ended" : "ends"} ${new Date(c.stop_time).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : ""}
            {c.boost?.created_by ? ` · by ${c.boost.created_by}` : ""}
          </p>
          {c.review === "DISAPPROVED" && c.review_feedback && <p className="mt-1.5 text-xs text-red-300">{c.review_feedback}</p>}
        </div>
        <div className="flex items-center gap-1.5">
          {!ended && (
            <Button size="sm" variant={c.status === "ACTIVE" ? "outline" : "soft-success"} onClick={onToggle} disabled={busy}>
              {busy ? <Loader2 className="animate-spin" aria-hidden /> : c.status === "ACTIVE" ? <Pause aria-hidden /> : <Play aria-hidden />}
              {c.status === "ACTIVE" ? "Pause" : "Resume"}
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button size="icon-sm" variant="ghost" aria-label="More campaign options"><MoreHorizontal aria-hidden /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild><a href={manager} target="_blank" rel="noreferrer"><ExternalLink className="mr-2 h-4 w-4" aria-hidden />Open in Ads Manager</a></DropdownMenuItem>
              {c.boost?.permalink && <DropdownMenuItem asChild><a href={c.boost.permalink} target="_blank" rel="noreferrer"><ArrowUpRight className="mr-2 h-4 w-4" aria-hidden />View the post</a></DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <dl className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {([
          ["Spent", money(i.spend ?? 0, currency)],
          ["Reach", compact(i.reach)],
          ["Impressions", compact(i.impressions)],
          [i.result_label || "Clicks", compact(i.results ?? i.clicks)],
          [i.result_label ? "Cost each" : "CTR", i.result_label ? money(i.cost_per_result, currency) : i.ctr != null ? `${i.ctr.toFixed(2)}%` : "—"],
        ] as const).map(([label, value]) => (
          <div key={label} className="rounded-lg bg-black/20 px-3 py-2"><dt className="text-[11px] text-muted-foreground">{label}</dt><dd className="text-sm font-semibold tabular-nums text-foreground">{value}</dd></div>
        ))}
      </dl>
    </li>
  );
}

function SpendChart({ points, currency }: { points: AdsOverview["daily"]; currency: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...points.map((p) => p.spend));
  const h = hover != null ? points[hover] : null;
  return (
    <section className={`${SURFACE} p-4`}>
      <div className="flex items-end justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Spend each day</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{h ? <>{new Date(h.date).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}: <span className="font-medium text-foreground">{money(h.spend, currency)}</span> · {compact(h.reach)} reached · {compact(h.clicks)} clicks</> : "Hover a day for details"}</p>
        </div>
      </div>
      <div className="mt-3 flex h-36 items-end gap-2" onMouseLeave={() => setHover(null)}>
        {points.map((p, i) => (
          <div key={p.date} className="flex h-full flex-1 items-end justify-center" onMouseEnter={() => setHover(i)}>
            <div className={`w-full max-w-[44px] rounded-t-md transition-all ${hover === i ? "opacity-100" : "opacity-75"}`}
              style={{ height: `${Math.max(2, (p.spend / max) * 100)}%`, background: "linear-gradient(180deg, #0866FF 0%, rgba(8,102,255,0.35) 100%)" }} />
          </div>
        ))}
      </div>
    </section>
  );
}

export function Ads({ vendorId, connectBusy, onConnect, status, setStatus, boostTarget, setBoostTarget }: {
  vendorId: string; connectBusy: boolean; onConnect: () => void; status: AdsStatus | null; setStatus: (s: AdsStatus | null) => void;
  boostTarget: IgMedia | null; setBoostTarget: (m: IgMedia | null) => void;
}) {
  const [overview, setOverview] = useState<AdsOverview | null>(null);
  const [days, setDays] = useState<7 | 30 | 90>(7);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [picker, setPicker] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  const loadStatus = useCallback(async () => {
    try { setStatus(await igCall<AdsStatus>(vendorId, "/ads")); setError(""); }
    catch (e) { setError(errorText(e, "Could not load Meta ads")); setStatus({ configured: true, connected: false }); }
  }, [vendorId, setStatus]);
  useEffect(() => { if (!status) void loadStatus(); }, [status, loadStatus]);

  const loadCampaigns = useCallback(async () => {
    setLoading(true);
    try { setOverview(await igCall<AdsOverview>(vendorId, `/ads/campaigns?days=${days}`)); setError(""); }
    catch (e) { setError(errorText(e, "Could not load campaigns")); }
    finally { setLoading(false); }
  }, [vendorId, days]);
  useEffect(() => { if (status?.ready) void loadCampaigns(); }, [status?.ready, loadCampaigns]);

  async function toggle(c: AdCampaign) {
    const next = c.status === "ACTIVE" ? "PAUSED" : "ACTIVE";
    if (next === "PAUSED" && !(await confirmDialog("Pause this campaign? It stops spending right away; you can resume it later."))) return;
    setToggling(c.id);
    try {
      await igCall(vendorId, `/ads/campaigns/${c.id}/status`, { body: { status: next } });
      setOverview((o) => o && { ...o, items: o.items.map((x) => (x.id === c.id ? { ...x, status: next, effective_status: next } : x)) });
    } catch (e) { setError(errorText(e, "Could not change the campaign")); }
    finally { setToggling(null); }
  }

  async function disconnect() {
    if (!(await confirmDialog("Disconnect Meta ads from this cafe? Running ads keep running; manage them in Meta Ads Manager."))) return;
    try { await igCall(vendorId, "/ads", { method: "DELETE" }); setStatus({ configured: status?.configured ?? true, connected: false }); setOverview(null); }
    catch (e) { setError(errorText(e, "Could not disconnect")); }
  }

  if (!status) return <Loading label="Loading Meta ads…" />;
  if (!status.configured) return <Note tone="warn">Meta ads aren&apos;t switched on for Hash yet. Please contact Hash support.</Note>;
  if (!status.connected) return <>{error && <Note tone="error">{error}</Note>}<ConnectAds busy={connectBusy} onConnect={onConnect} /></>;

  const currency = overview?.currency || status.ad_account?.currency || "INR";
  const t = overview?.totals;
  const expires = status.token_expires_at ? Math.round((Date.parse(status.token_expires_at) - Date.now()) / 864e5) : null;
  const active = (overview?.items ?? []).filter((c) => c.status === "ACTIVE").length;

  return (
    <div className="space-y-4">
      {/* account strip */}
      <section className={`${SURFACE} flex flex-wrap items-center gap-4 px-5 py-4`}>
        <span className="grid h-11 w-11 place-items-center rounded-2xl text-white" style={{ background: META_BLUE }}><Megaphone className="h-5 w-5" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-semibold text-foreground">{status.ad_account?.name || "Meta ads"}</p>
            {status.ready
              ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-400 ring-1 ring-emerald-400/20"><BadgeCheck className="h-3 w-3" aria-hidden />Ready to boost</span>
              : <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300 ring-1 ring-amber-300/20"><AlertTriangle className="h-3 w-3" aria-hidden />Setup needed</span>}
          </div>
          <p className="text-xs text-muted-foreground">
            {status.page ? `Page ${status.page.name}` : "No Page chosen"}{status.ad_account ? ` · ${status.ad_account.currency}` : ""}
            {status.ad_account?.has_payment_method ? " · payment method on file" : ""}{status.user_name ? ` · connected by ${status.user_name}` : ""}
          </p>
          {expires != null && expires < 14 && <p className="mt-0.5 text-[11px] text-amber-200">Meta login ends in {Math.max(0, expires)} days. Reconnect to keep ads manageable here.</p>}
        </div>
        <div className="flex items-center gap-2">
          <Button onClick={() => setPicker(true)} disabled={!status.ready}><Rocket aria-hidden />Boost a post</Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="outline" size="icon" aria-label="More ads options"><MoreHorizontal aria-hidden /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {status.ad_account && <DropdownMenuItem asChild><a href={`https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${status.ad_account.id.replace("act_", "")}`} target="_blank" rel="noreferrer"><ExternalLink className="mr-2 h-4 w-4" aria-hidden />Open Ads Manager</a></DropdownMenuItem>}
              <DropdownMenuItem onSelect={() => setStatus({ ...status, ready: false, issues: ["Choose the ad account and Page to use."] })}><ShieldCheck className="mr-2 h-4 w-4" aria-hidden />Change ad account or Page</DropdownMenuItem>
              <DropdownMenuItem onSelect={onConnect}><RefreshCw className="mr-2 h-4 w-4" aria-hidden />Reconnect</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void disconnect()} className="text-red-300 focus:text-red-200">Disconnect</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </section>

      {status.needs_reconnect && (
        <Note tone="warn"><span className="inline-flex flex-wrap items-center gap-2"><AlertTriangle className="h-4 w-4" aria-hidden />Meta ads access expired or was removed.<Button size="sm" variant="soft-warning" onClick={onConnect}>Reconnect</Button></span></Note>
      )}
      {!!status.missing_scopes?.length && !status.needs_reconnect && (
        <Note tone="warn">Some permissions were not allowed ({status.missing_scopes.join(", ")}). Reconnect and keep every box ticked.</Note>
      )}
      {error && <Note tone="error">{error}</Note>}
      {notice && <Note tone="ok"><Sparkles className="mr-1.5 inline h-4 w-4" aria-hidden />{notice}</Note>}
      {!status.ready && !status.needs_reconnect && <SetupCard vendorId={vendorId} status={status} onChanged={(s) => { setStatus(s); }} />}

      {status.ready && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-foreground">Ads performance</h2>
              <p className="text-xs text-muted-foreground">{active} active · everything in this ad account, last {days} days.</p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={loadCampaigns} disabled={loading}><RefreshCw className={loading ? "animate-spin" : ""} aria-hidden />Refresh</Button>
              <Segmented label="Period" value={days} onChange={setDays} options={[[7, "7 days"], [30, "30 days"], [90, "90 days"]]} />
            </div>
          </div>
          {!overview ? <Loading label="Loading campaigns…" /> : (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                <Metric label="Spent" value={t?.spend} icon={Wallet} format={(v) => money(v ?? 0, currency)} />
                <Metric label="Accounts reached" value={t?.reach} icon={Users} />
                <Metric label="Impressions" value={t?.impressions} icon={Eye} />
                <Metric label="Clicks" value={t?.clicks} icon={MousePointerClick} />
                <Metric label="Click rate" value={t?.ctr} icon={Target} format={(v) => (v == null ? "—" : `${v.toFixed(2)}%`)} />
                <Metric label="Cost / 1,000 views" value={t?.cpm} icon={CheckCircle2} format={(v) => money(v, currency)} />
              </div>
              {overview.daily.length > 1 && <SpendChart points={overview.daily} currency={currency} />}
              {overview.items.length === 0 ? (
                <div className={`${SURFACE} flex flex-col items-center gap-3 px-6 py-12 text-center`}>
                  <Rocket className="h-8 w-8 text-muted-foreground/60" aria-hidden />
                  <p className="text-sm font-medium text-foreground">No running or paused campaigns</p>
                  <p className="max-w-sm text-xs text-muted-foreground">Boost a post that already did well. A few hundred rupees a day reaches thousands of gamers near your cafe.</p>
                  <Button onClick={() => setPicker(true)}><Rocket aria-hidden />Boost a post</Button>
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {overview.items.map((c) => <CampaignRow key={c.id} c={c} currency={currency} adAccount={status.ad_account?.id || ""} busy={toggling === c.id} onToggle={() => void toggle(c)} />)}
                </ul>
              )}
            </>
          )}
        </>
      )}

      <PostPicker vendorId={vendorId} open={picker} onClose={() => setPicker(false)} onPick={(m) => { setPicker(false); setBoostTarget(m); }} />
      <BoostDialog vendorId={vendorId} media={boostTarget} onClose={() => setBoostTarget(null)}
        onBoosted={(b) => { setNotice(`Boost created: ${money(b.daily_budget, b.currency)} a day for ${b.days} days. Meta reviews it before it starts, usually within a few hours.`); void loadCampaigns(); }} />
    </div>
  );
}

