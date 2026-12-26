"use client";

/**
 * The Instagram home screen: one thing to do now, one ready-made post from the cafe's own offers
 * and events, and one line on what Instagram brought in (the rest is on Results). The server decides the steps and ideas
 * (hfg-dashboard app/services/instagram_growth.py); pictures are drawn here in the browser.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight, CalendarCheck, CheckCircle2, Clapperboard, Copy, Download, ImagePlus, Link2, Loader2, RefreshCw, Users, X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useApiClient } from "@/app/hooks/useApiClient";
import { DASHBOARD_URL } from "@/src/config/env";
import { downloadBlob, fileSafeName } from "@/lib/booking-poster";
import { ArtShape, ArtStyle, ArtText, ART_STYLES, artFile, renderInstagramArt } from "@/lib/instagram-art";
import { instagramLink } from "@/lib/instagram-link";
import { change, compact, IgAction, IgGrowth, IgIdea, IgMedia, IgPostKind } from "@/lib/instagram-api";

const SURFACE = "rounded-2xl border border-white/[0.07] bg-[var(--dash-module-surface-bg)]";
export type ComposerPreset = { kind: IgPostKind; caption?: string; files?: File[]; ideaId?: string };

/** Ideas already posted this week are put away, so the list is always what is left to do. */
const usedKey = (vendorId: string) => `hash:ig-ideas-used:${vendorId}`;
function usedIdeas(vendorId: string): string[] {
  try {
    const all = JSON.parse(localStorage.getItem(usedKey(vendorId)) || "{}") as Record<string, number>;
    return Object.keys(all).filter((id) => Date.now() - all[id] < 7 * 864e5);
  } catch { return []; }
}
export function markIdeaUsed(vendorId: string, id: string) {
  try {
    const keep = Object.fromEntries(usedIdeas(vendorId).map((x) => [x, Date.now()]));
    localStorage.setItem(usedKey(vendorId), JSON.stringify({ ...keep, [id]: Date.now() }));
  } catch { /* private mode: the idea just stays in the list */ }
}

/** The cafe's logo from Settings > Cafe Profile. The picture shows initials until it loads. */
function useCafeLogo(vendorId: string) {
  const api = useApiClient();
  const [logo, setLogo] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setLogo(null);
    api.get<any>(`${DASHBOARD_URL}/api/vendor/${vendorId}/dashboard`, { timeoutMs: 10_000, retries: 1 })
      .then((res) => { if (live) setLogo(String(res?.cafeProfile?.profileImage || "").trim() || null); })
      .catch(() => { /* initials */ });
    return () => { live = false; };
  }, [api, vendorId]);
  return logo;
}

/* ------------------------------------------------------------------ do this next */

function NextSteps({ actions, loading, onDo }: { actions: IgAction[]; loading: boolean; onDo: (a: IgAction) => void }) {
  const [all, setAll] = useState(false);
  const [first, ...rest] = actions;
  return (
    <section className={`${SURFACE} p-5`} aria-labelledby="ig-next">
      <h2 id="ig-next" className="text-xs font-medium text-muted-foreground">Do this next</h2>
      {loading && !first ? (
        <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Checking your account…</p>
      ) : !first ? (
        <p className="mt-2 flex items-center gap-2 text-sm text-foreground"><CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden />Nothing is waiting for you.</p>
      ) : (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-6 gap-y-3 sm:flex-nowrap">
          <div className="min-w-0 flex-1 basis-64">
            <p className="text-lg font-semibold tracking-tight text-foreground">{first.title}</p>
            <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{first.detail}</p>
          </div>
          <Button onClick={() => onDo(first)}>{first.label}</Button>
        </div>
      )}
      {all && rest.length > 0 && (
        <ul id="ig-more" className="mt-4 divide-y divide-white/[0.06] border-t border-white/[0.06]">
          {rest.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-4 py-2.5">
              <p className="min-w-0 text-sm text-foreground">{a.title}</p>
              <Button size="sm" variant="outline" onClick={() => onDo(a)}>{a.label}</Button>
            </li>
          ))}
        </ul>
      )}
      {rest.length > 0 && (
        <button type="button" aria-expanded={all} aria-controls="ig-more" onClick={() => setAll((v) => !v)} className="mt-3 text-xs font-medium text-muted-foreground hover:text-foreground hover:underline">
          {all ? "Hide the others" : `${rest.length} more for later`}
        </button>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ ready to post */

function Art({ cafeName, logo, photo, text, style, shape, className, onCanvas }: {
  cafeName: string; logo: string | null; photo?: string | null; text: ArtText; style: ArtStyle; shape: ArtShape; className?: string;
  onCanvas?: (canvas: HTMLCanvasElement | null) => void;
}) {
  const [src, setSrc] = useState("");
  const { headline, subline, badge, footer } = text;
  useEffect(() => {
    let live = true;
    onCanvas?.(null);
    const timer = setTimeout(() => {
      renderInstagramArt({ cafeName, logoUrl: logo, photoUrl: photo, text: { headline, subline, badge, footer }, style, shape })
        .then((canvas) => { if (live) { setSrc(canvas.toDataURL("image/jpeg", 0.8)); onCanvas?.(canvas); } })
        .catch(() => { /* keeps the last picture */ });
    }, 120);
    return () => { live = false; clearTimeout(timer); };
  }, [cafeName, logo, photo, headline, subline, badge, footer, style, shape, onCanvas]);
  return (
    <div className={`overflow-hidden bg-muted ${shape === "story" ? "aspect-[9/16]" : "aspect-[4/5]"} ${className ?? ""}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && <img src={src} alt={`Picture that says ${headline}`} className="h-full w-full object-cover" />}
    </div>
  );
}

/** One idea at a time, so there is one thing to say yes or no to. */
function ReadyPost({ ideas, cafeName, logo, time, onOpen }: {
  ideas: IgIdea[]; cafeName: string; logo: string | null; time?: IgGrowth["patterns"]["best_time"]; onOpen: (idea: IgIdea) => void;
}) {
  const [at, setAt] = useState(0);
  const index = at % ideas.length;
  const idea = ideas[index];
  return (
    <section className={`${SURFACE} flex flex-col gap-5 p-5 sm:flex-row sm:gap-6`} aria-labelledby="ig-idea">
      {idea.art ? <Art cafeName={cafeName} logo={logo} text={idea.art} style={ART_STYLES[index % 2].id} shape="post" className="w-44 shrink-0 self-start rounded-xl sm:w-52" /> : (
        <div className="flex aspect-[4/5] w-44 shrink-0 flex-col items-center justify-center gap-2 self-start rounded-xl bg-black/30 text-muted-foreground sm:w-52">
          <Clapperboard className="h-8 w-8" aria-hidden /><span className="text-xs font-medium">Reel to film</span>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="text-xs font-medium text-muted-foreground">Ready to post</p>
        <div aria-live="polite">
          <h2 id="ig-idea" className="mt-1.5 text-lg font-semibold tracking-tight text-foreground">{idea.title}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{idea.why}</p>
        </div>
        {time && <p className="mt-3 text-sm text-muted-foreground">Best time to post: <span className="font-medium text-foreground">{time.label}</span></p>}
        <div className="mt-5 flex flex-wrap gap-2">
          <Button onClick={() => onOpen(idea)}>{idea.art ? "Use this post" : "Use this idea"}</Button>
          {ideas.length > 1 && <Button variant="outline" onClick={() => setAt(index + 1)}><RefreshCw aria-hidden />Show another</Button>}
        </div>
      </div>
    </section>
  );
}

const NO_TEXT: ArtText = { headline: "", subline: "", badge: "", footer: "" };
const FIELD = "dashboard-module-input h-[34px] w-full px-3 text-sm";

export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-xl border border-white/[0.07] bg-white/[0.025] p-1">
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} onClick={() => onChange(o.id)}
          className={`rounded-lg px-3 py-1 text-xs font-medium transition ${value === o.id ? "bg-white/[0.09] text-foreground ring-1 ring-white/[0.08]" : "text-muted-foreground hover:text-foreground"}`}>{o.label}</button>
      ))}
    </div>
  );
}

function IdeaDialog({ idea, asStory, cafeName, logo, onClose, onUse, onCopyStoryLink }: {
  idea: IgIdea | null; asStory: boolean; cafeName: string; logo: string | null; onClose: () => void; onUse: (preset: ComposerPreset) => void; onCopyStoryLink: () => void;
}) {
  const [text, setText] = useState<ArtText>(NO_TEXT);
  const [style, setStyle] = useState<ArtStyle>("neon");
  const [shape, setShape] = useState<ArtShape>("post");
  const [photo, setPhoto] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [caption, setCaption] = useState("");
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!idea) return;
    setText(idea.art ?? NO_TEXT);
    setShape(asStory ? "story" : "post"); setPhoto(null); setVersion(0); setCaption(idea.captions[0] ?? "");
  }, [idea, asStory]);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);

  if (!idea) return null;
  const fileName = `${fileSafeName(cafeName)}-${shape}`;
  const nextCaption = () => { const v = (version + 1) % idea.captions.length; setVersion(v); setCaption(idea.captions[v]); };
  async function use() {
    if (!idea) return;
    try {
      const files = canvas ? [await artFile(canvas, fileName)] : [];
      onUse({ kind: !idea.art ? "reel" : shape === "story" ? "story" : "image", caption, files, ideaId: idea.id });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not make the picture"); }
  }

  const captionField = shape === "post" && (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <label htmlFor="idea-caption" className="text-xs font-medium text-muted-foreground">Caption</label>
        <span className="flex gap-3 text-xs font-medium text-primary">
          {idea.captions.length > 1 && <button type="button" onClick={nextCaption} className="inline-flex items-center gap-1 hover:underline"><RefreshCw className="h-3 w-3" aria-hidden />Another version</button>}
          <button type="button" onClick={() => navigator.clipboard.writeText(caption).then(() => toast.success("Caption copied"), () => toast.error("Could not copy"))} className="inline-flex items-center gap-1 hover:underline"><Copy className="h-3 w-3" aria-hidden />Copy</button>
        </span>
      </div>
      <textarea id="idea-caption" rows={6} value={caption} maxLength={2200} onChange={(e) => setCaption(e.target.value)}
        className="w-full rounded-lg border border-border bg-card p-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/60" />
    </div>
  );

  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className={`max-h-[92vh] overflow-y-auto ${idea.art ? "max-w-3xl" : "max-w-lg"}`}>
        <DialogHeader>
          <DialogTitle>{idea.title}</DialogTitle>
          <DialogDescription>{idea.why}. {idea.art ? "Change anything you like. Nothing is posted until the last step." : "Film it on your phone, then upload the video in the next step."}</DialogDescription>
        </DialogHeader>
        {idea.art ? (
          <div className="grid gap-5 md:grid-cols-[280px_1fr]">
            <div className="mx-auto w-full max-w-[280px]">
              <Art cafeName={cafeName} logo={logo} photo={photo} text={text} style={style} shape={shape} onCanvas={setCanvas} className="w-full rounded-xl" />
              <button type="button" disabled={!canvas} onClick={() => canvas && artFile(canvas, fileName).then((f) => downloadBlob(f, f.name), () => toast.error("Could not save the picture"))}
                className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline disabled:opacity-50"><Download className="h-3 w-3" aria-hidden />Save picture</button>
            </div>
            <div className="min-w-0 space-y-4">
              <div className="flex flex-wrap gap-2">
                <Choice label="Where to post" value={shape} onChange={setShape} options={[{ id: "post", label: "Post" }, { id: "story", label: "Story" }]} />
                <Choice label="Look" value={style} onChange={setStyle} options={ART_STYLES} />
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {([["headline", "Big text", 60], ["subline", "Small text", 70], ["badge", "Label", 32], ["footer", "Bottom line", 48]] as const).map(([key, label, max]) => (
                  <div key={key}>
                    <label htmlFor={`idea-${key}`} className="mb-1 block text-xs font-medium text-muted-foreground">{label}</label>
                    <input id={`idea-${key}`} className={FIELD} maxLength={max} value={text[key]} onChange={(e) => setText((t) => ({ ...t, [key]: e.target.value }))} />
                  </div>
                ))}
              </div>
              <div>
                <input ref={input} type="file" accept="image/*" className="sr-only" aria-label="Background photo"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) setPhoto(URL.createObjectURL(f)); e.target.value = ""; }} />
                {photo
                  ? <Button size="sm" variant="outline" onClick={() => setPhoto(null)}><X aria-hidden />Remove photo</Button>
                  : <Button size="sm" variant="outline" onClick={() => input.current?.click()}><ImagePlus aria-hidden />Use a photo of your cafe</Button>}
              </div>
              {captionField || (
                <p className="text-xs leading-relaxed text-muted-foreground">Stories have no caption. To let people tap through to your booking page, save the picture, post it from the Instagram app and add a Link sticker.{" "}
                  <button type="button" onClick={onCopyStoryLink} className="font-medium text-primary hover:underline">Copy the link for the sticker</button></p>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <h3 className="text-xs font-medium text-muted-foreground">What to film</h3>
              <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-foreground">{(idea.shots ?? []).map((s) => <li key={s}>{s}</li>)}</ol>
            </div>
            {captionField}
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={use} disabled={!!idea.art && !canvas}>{idea.art ? "Continue" : "Upload the video"}<ArrowRight aria-hidden /></Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ what it brought in */

function Delta({ now, before }: { now?: number | null; before?: number | null }) {
  const pct = change(now, before);
  if (pct === null || pct === 0) return null;
  return <span className={`text-xs font-medium tabular-nums ${pct > 0 ? "text-emerald-400" : "text-amber-300"}`}>{pct > 0 ? "+" : ""}{pct}%</span>;
}

type Reach = { now?: number | null; before?: number | null };

/** The home screen's one line of numbers. */
function ResultLine({ data, reach, onOpen }: { data: IgGrowth; reach: Reach; onOpen: () => void }) {
  const { taps, bookings } = data.results;
  const facts = [
    { value: reach.now, label: "saw you on Instagram" },
    ...(taps ? [{ value: taps.total, label: "opened your booking page" }] : []),
    ...(bookings ? [{ value: bookings.bookings, label: "total online bookings" }] : []),
  ];
  return (
    <section className={`${SURFACE} flex flex-col gap-x-6 gap-y-2 px-5 py-4 sm:flex-row sm:flex-wrap sm:items-center`} aria-label={`Last ${data.days} days`}>
      <p className="text-xs font-medium text-muted-foreground">Last {data.days} days</p>
      {facts.map((f) => <p key={f.label} className="text-sm text-muted-foreground"><span className="text-base font-semibold tabular-nums text-foreground">{compact(f.value)}</span> {f.label}</p>)}
      <button type="button" onClick={onOpen} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline sm:ml-auto">See results<ArrowRight className="h-3.5 w-3.5" aria-hidden /></button>
    </section>
  );
}

function useCafeLink(vendorId: string, cafeName?: string) {
  const link = typeof window === "undefined" ? "" : instagramLink(window.location.origin, vendorId, cafeName);
  const copy = useCallback(() => {
    navigator.clipboard.writeText(link).then(
      () => toast.success("Link copied. In Instagram, open Edit profile, then Links, and paste it."),
      () => toast.error("Could not copy the link"));
  }, [link]);
  return { link, copy };
}

export function ResultsCard({ vendorId, data, reach, days }: { vendorId: string; data: IgGrowth; reach: Reach; days: number }) {
  const { link, copy: onCopy } = useCafeLink(vendorId, data.cafe_name);
  const { taps, bookings, post_days: postDays } = data.results;
  const steps = [
    { label: "Saw you on Instagram", icon: Users, value: reach.now, before: reach.before, hint: "accounts reached" },
    ...(taps ? [{ label: "Opened your booking page", icon: Link2, value: taps.total, before: taps.previous, hint: taps.total ? sources(taps.by_source) : "from your Instagram link" }] : []),
    ...(bookings ? [{ label: "Booked online", icon: CalendarCheck, value: bookings.bookings, before: bookings.bookings_previous,
      hint: `${bookings.new_gamers} first-time gamer${bookings.new_gamers === 1 ? "" : "s"}` }] : []),
  ];
  return (
    <section className={`${SURFACE} p-4 sm:p-5`} aria-labelledby="ig-results">
      <h2 id="ig-results" className="text-base font-semibold tracking-tight text-foreground">From Instagram to your door</h2>
      <p className="mt-0.5 text-xs text-muted-foreground">Last {days} days. Online bookings count everyone who booked in the Hash app or website, not only people from Instagram.</p>
      <dl className="mt-4 grid gap-y-5 sm:grid-flow-col sm:auto-cols-fr sm:divide-x sm:divide-white/[0.07]">
        {steps.map((s) => (
          <div key={s.label} className="sm:px-5 sm:first:pl-0">
            <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><s.icon className="h-3.5 w-3.5" aria-hidden />{s.label}</dt>
            <dd className="mt-1 flex items-baseline gap-2"><span className="text-3xl font-semibold tabular-nums tracking-tight text-foreground">{compact(s.value)}</span><Delta now={s.value} before={s.before} /></dd>
            <dd className="mt-0.5 text-xs text-muted-foreground">{s.hint}</dd>
          </div>
        ))}
      </dl>
      {postDays && postDays.with_post !== postDays.without && (
        <p className="mt-4 text-sm text-foreground">
          You got {postDays.with_post} online bookings a day around the days you posted, and {postDays.without} on other days.
          <span className="text-muted-foreground"> Last 28 days.</span>
        </p>
      )}
      {taps && (
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-white/[0.07] pt-3.5">
          <p className="min-w-0 flex-1 basis-56 text-xs text-muted-foreground">Your Instagram link <span className="break-all font-medium text-foreground">{link.replace(/^https?:\/\//, "")}</span></p>
          <Button size="sm" variant="outline" onClick={onCopy}><Copy aria-hidden />Copy link</Button>
        </div>
      )}
    </section>
  );
}

const SOURCE_NAMES: Record<string, string> = { bio: "bio", story: "stories", post: "posts", dm: "messages" };
const sources = (by: Record<string, number>) => Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} from ${SOURCE_NAMES[k] ?? k}`).join(", ");

/* ------------------------------------------------------------------ all together */

export function GrowthPanel({ vendorId, data, error, reach, replies, onCompose, onBoost, onTab }: {
  vendorId: string; data: IgGrowth | null; error: string; reach: Reach; replies: IgAction[];
  onCompose: (preset: ComposerPreset) => void; onBoost: (post: IgMedia) => void; onTab: (tab: "messages" | "comments" | "results") => void;
}) {
  const router = useRouter();
  const logo = useCafeLogo(vendorId);
  const ideasRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<{ idea: IgIdea; story: boolean } | null>(null);
  const [used, setUsed] = useState<string[]>([]);
  useEffect(() => { setUsed(usedIdeas(vendorId)); }, [vendorId, data]);

  const ideas = useMemo(() => (data?.ideas ?? []).filter((i) => !used.includes(i.id)), [data, used]);
  const actions = useMemo(() => [...replies, ...(data?.actions ?? [])].sort((a, b) => b.score - a.score), [replies, data]);
  const cafeName = data?.cafe_name || "Our cafe";
  const { copy: copyLink } = useCafeLink(vendorId, data?.cafe_name);

  function act(a: IgAction) {
    const toIdeas = () => ideasRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (a.do === "messages" || a.do === "comments") onTab(a.do);
    else if (a.do === "copy_link") copyLink();
    else if (a.do === "boost" && a.post) onBoost(a.post);
    else if (a.do === "compose") onCompose({ kind: a.kind ?? "image" });
    else if (a.do === "pricing") router.push("/console-pricing");
    else if (a.do === "story_idea") {
      const idea = ideas.find((i) => i.art);
      if (idea) setOpen({ idea, story: true }); else onCompose({ kind: "story" });
    } else toIdeas();
  }

  return (
    <>
      <NextSteps actions={actions} loading={!data && !error} onDo={act} />
      {error && <p role="alert" className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-sm text-amber-100">{error}</p>}
      {data && ideas.length > 0 && (
        <div ref={ideasRef} className="scroll-mt-4">
          <ReadyPost ideas={ideas} cafeName={cafeName} logo={logo} time={data.patterns.best_time} onOpen={(idea) => setOpen({ idea, story: false })} />
        </div>
      )}
      {data && <ResultLine data={data} reach={reach} onOpen={() => onTab("results")} />}
      <IdeaDialog idea={open?.idea ?? null} asStory={!!open?.story} cafeName={cafeName} logo={logo} onClose={() => setOpen(null)}
        onCopyStoryLink={() => navigator.clipboard.writeText(instagramLink(window.location.origin, vendorId, data?.cafe_name, "story")).then(
          () => toast.success("Story link copied"), () => toast.error("Could not copy the link"))}
        onUse={(preset) => { setOpen(null); onCompose(preset); }} />
    </>
  );
}
