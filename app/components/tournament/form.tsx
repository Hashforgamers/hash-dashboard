"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, ChevronDown, Plus, X } from "lucide-react";
import { ApiError } from "@/lib/http-client";
import { deleteEventBanner, uploadEventBanner, type EventPayload } from "@/lib/event-api";
import {
  FIELD_OF, FORMAT_LABEL, GAMES, MAX_SPONSORS, atTime, cleanPrizes, feeWithPrize, formErrors, formPayload, gameLabel, localDateTime,
  nextDays, quickTournamentStart, rupees, sameDay, suggestedSchedule, suggestedTitle,
  type Format, type SponsorInput, type TournamentForm as FormValues,
} from "@/lib/tournament-setup";
import { Button } from "@/components/ui/button";
import { FieldError, invalidProps } from "@/components/ui/field-error";
import { cn } from "@/lib/utils";

type Key = keyof FormValues;
type Errors = Partial<Record<Key, string>>;
type Group = "play" | "times" | "rules" | "sponsors" | "banner";

const input = "h-10 w-full rounded-lg border border-border bg-card px-3 text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/60 disabled:opacity-60";
const area = "w-full rounded-lg border border-border bg-card px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/60";
const label = "mb-1 block text-xs font-medium text-muted-foreground";

const STEPS = ["Game", "Date and teams", "Entry and prizes"];
/** Where each field is, so an error opens the right step and group. Fields not listed are in the last step. */
const STEP_OF: Partial<Record<Key, number>> = { game: 0, otherGame: 0, start: 1, teams: 1, teamSize: 1 };
const GROUP_OF: Partial<Record<Key, Group>> = {
  format: "play", substitutes: "play", end: "times", deadline: "times", checkInLead: "times", rules: "rules", description: "rules",
  server: "rules", maps: "rules", sponsor: "sponsors", sponsors: "sponsors",
};
const TIMES = [[11, 0], [15, 0], [18, 0], [20, 0]];
const LEADS = ["", "30", "60", "120"];

const place = (i: number) => ["1st", "2nd", "3rd"][i] || `${i + 1}th`;
const clock = (date: Date) => date.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const versus = (size: number) => (size === 1 ? "Solo" : `${size} v ${size}`);

/** One choice out of a few, as large buttons. */
function Pill({ on, className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { on: boolean }) {
  return (
    <button type="button" aria-pressed={on} {...props}
      className={cn("min-h-10 rounded-lg border px-3.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:cursor-not-allowed disabled:opacity-40",
        on ? "border-primary bg-primary/15 text-foreground" : "border-border bg-card text-foreground/80 hover:border-primary/50 hover:text-foreground", className)} />
  );
}

function Block({ title, hint, children }: { title: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-[13px] font-semibold text-foreground">{title}</h3>
      {children}
      {hint && <p className="mt-2 text-xs text-muted-foreground">{hint}</p>}
    </section>
  );
}

/** A closed row that says what is set now, so most hosts never open it. */
function More({ title, now, open, onToggle, children }: { title: string; now: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={onToggle}
        className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left hover:bg-muted/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/60">
        <span className="shrink-0 text-[13px] font-medium text-foreground">{title}</span>
        <span className="min-w-0 flex-1 truncate text-right text-xs text-muted-foreground">{now}</span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && <div className="space-y-3 px-4 pb-4 pt-1">{children}</div>}
    </div>
  );
}

/** Brands on the tournament page and poster. A logo is uploaded as soon as it is picked. */
export function Sponsors({ rows, upload, onChange, onBlur, invalid }: {
  rows: SponsorInput[]; upload: (logo: File) => Promise<{ url: string }>; onChange: (update: (rows: SponsorInput[]) => SponsorInput[]) => void;
  onBlur: () => void; invalid: ReturnType<typeof invalidProps>;
}) {
  const [busy, setBusy] = useState<number | null>(null);
  const [problem, setProblem] = useState("");
  const change = (i: number, values: Partial<SponsorInput>) => onChange((all) => all.map((row, n) => (n === i ? { ...row, ...values } : row)));
  const pick = async (i: number, file?: File) => {
    if (!file) return;
    setProblem("");
    if (file.size > 5 * 1024 * 1024) return setProblem("A logo can be at most 5 MB.");
    setBusy(i);
    try {
      change(i, { logo: (await upload(file)).url });
    } catch (cause) {
      setProblem(cause instanceof Error ? cause.message : "The logo could not upload. Try again.");
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="space-y-2">
      {rows.map((s, i) => (
        <div key={i} className="space-y-2 rounded-lg border border-border bg-card/40 p-2.5">
          <div className="flex items-center gap-2">
            <label title="Choose a logo" className="flex h-[34px] w-16 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed border-border bg-white/90 text-[11px] font-medium text-neutral-700 focus-within:ring-2 focus-within:ring-primary/60">
              {busy === i ? "…" : s.logo
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={s.logo} alt="" className="max-h-full max-w-full object-contain p-0.5" /> : "Logo"}
              <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label={`Logo of sponsor ${i + 1}`} disabled={busy !== null}
                onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; void pick(i, file); }} />
            </label>
            <input aria-label={`Name of sponsor ${i + 1}`} className={input} maxLength={80} placeholder="Brand name" value={s.name}
              onChange={(e) => change(i, { name: e.target.value })} onBlur={onBlur} {...invalid} />
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove sponsor ${i + 1}`} disabled={busy !== null}
              onClick={() => onChange((all) => all.filter((_, n) => n !== i))}><X /></Button>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <input aria-label={`Website of sponsor ${i + 1}`} className={cn(input, "min-w-[180px] flex-1")} maxLength={500} inputMode="url" placeholder="Website (optional), brand.com"
              value={s.url} onChange={(e) => change(i, { url: e.target.value })} onBlur={onBlur} />
            <label className="flex items-center gap-2 text-xs text-foreground">
              <input type="checkbox" checked={s.main} onChange={(e) => onChange((all) => all.map((row, n) => ({ ...row, main: n === i && e.target.checked })))} />
              Presented by this brand
            </label>
          </div>
        </div>
      ))}
      {problem && <p role="alert" className="text-xs font-medium text-red-400">{problem}</p>}
      {rows.length < MAX_SPONSORS && (
        <Button type="button" size="sm" variant="outline" disabled={busy !== null}
          onClick={() => onChange((all) => [...all, { name: "", url: "", logo: "", main: false }])}><Plus />Add sponsor</Button>
      )}
    </div>
  );
}

export function TournamentForm({ initial, banner, token, mode, hasEntries = false, hasBracket = false, onSave, onCancel }: {
  initial: FormValues;
  banner?: { url: string; publicId: string | null } | null;
  token: string | null;
  mode: "create" | "edit";
  hasEntries?: boolean;
  hasBracket?: boolean;
  /** Saves; throws what the API threw. */
  onSave: (payload: Partial<EventPayload>, status?: "draft" | "published") => Promise<void>;
  onCancel: () => void;
}) {
  const creating = mode === "create";
  // A new tournament starts on the next Saturday evening, the date most cafes pick.
  const [form, setForm] = useState<FormValues>(() => {
    if (initial.start) return initial;
    const start = quickTournamentStart("weekend"), { end, deadline } = suggestedSchedule(start);
    return { ...initial, start, end, deadline, title: initial.title || suggestedTitle(gameLabel(initial.game), start) };
  });
  const [step, setStep] = useState(creating && initial.title ? 1 : 0); // a copied tournament has its game already
  const [reached, setReached] = useState(step);
  const [open, setOpen] = useState<Group[]>([]);
  const [touched, setTouched] = useState<Partial<Record<keyof FormValues, boolean>>>({});
  const [serverErrors, setServerErrors] = useState<Errors>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState<"draft" | "published" | "edit" | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(banner?.url || null);
  // A banner uploaded by a save that then failed: reused by the next try instead of uploading again.
  const uploaded = useRef<{ file: File; url: string; public_id: string } | null>(null);
  const titleEdited = useRef(Boolean(initial.title));
  const endEdited = useRef(Boolean(initial.end));
  const deadlineEdited = useRef(!creating);
  const fileInput = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const days = useMemo(() => nextDays(7), []);

  useEffect(() => () => { if (preview?.startsWith("blob:")) URL.revokeObjectURL(preview); }, [preview]);

  const errors: Errors = { ...formErrors(form, new Date(), creating), ...serverErrors };
  const shown = (key: keyof FormValues) => (touched[key] || serverErrors[key] ? errors[key] : undefined);
  const patch = (values: Partial<FormValues>) => {
    setForm((f) => ({ ...f, ...values }));
    setServerErrors((e) => {
      const next = { ...e };
      for (const key of Object.keys(values) as (keyof FormValues)[]) delete next[key];
      return next;
    });
  };
  /** An empty field is only named on Next or Publish: an error on leaving it would move the button being pressed. */
  const touch = (key: keyof FormValues) => (e?: React.FocusEvent<HTMLInputElement>) => {
    if (!e || e.target.value) setTouched((t) => ({ ...t, [key]: true }));
  };
  const bind = (key: keyof FormValues) => ({
    id: `t-${key}`, className: input, value: form[key] as string, onBlur: touch(key),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => patch({ [key]: e.target.value }),
    ...invalidProps(shown(key), `t-${key}-error`),
  });
  const message = (key: keyof FormValues) => <FieldError id={`t-${key}-error`} message={shown(key)} className="mt-1" />;

  const name = (f: FormValues) => (f.game === "other" ? f.otherGame.trim() || "Gaming" : gameLabel(f.game));
  /** The suggested name follows the game and the date until the host types one. */
  const patchNamed = (values: Partial<FormValues>) =>
    patch({ ...values, ...(titleEdited.current ? {} : { title: suggestedTitle(name({ ...form, ...values }), values.start ?? form.start) }) });

  const go = (to: number) => {
    setStep(to);
    setReached((r) => Math.max(r, to));
    setError("");
    requestAnimationFrame(() => { heading.current?.focus({ preventScroll: true }); heading.current?.scrollIntoView({ block: "center" }); });
  };
  const pickGame = (slug: string) => {
    const game = GAMES.find((g) => g.slug === slug);
    patchNamed({
      game: slug,
      ...(game && slug !== form.game && !hasEntries ? { teamSize: String(game.teamSize), substitutes: "0" } : {}),
      ...(game && slug !== form.game && !hasBracket ? { format: game.format } : {}),
    });
    if (creating && game) go(1);
  };
  const setStart = (start: Date | null) => {
    if (!start || Number.isNaN(start.getTime())) return patch({ start: null });
    const suggested = suggestedSchedule(start);
    patchNamed({ start, ...(endEdited.current ? {} : { end: suggested.end }), ...(deadlineEdited.current ? {} : { deadline: suggested.deadline }) });
  };
  /** Shows the first problem among `keys`: its step, its group, and the cursor in the field. */
  const reveal = (found: Errors) => {
    const keys = Object.keys(found) as Key[];
    const first = [...keys].sort((a, b) => (STEP_OF[a] ?? 2) - (STEP_OF[b] ?? 2))[0];
    setTouched((t) => ({ ...t, ...Object.fromEntries(keys.map((key) => [key, true])) }));
    setOpen((all) => [...new Set([...all, ...keys.flatMap((key) => GROUP_OF[key] || [])])]);
    if (creating) setStep(STEP_OF[first] ?? 2);
    setTimeout(() => root.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), 50);
  };
  const next = () => {
    const found = Object.fromEntries(Object.entries(errors).filter(([key]) => (STEP_OF[key as Key] ?? 2) === step)) as Errors;
    if (Object.keys(found).length) reveal(found);
    else go(step + 1);
  };

  const save = async (status?: "draft" | "published") => {
    if (saving || !token) return;
    setError("");
    const found = formErrors(form, new Date(), creating);
    if (Object.keys(found).length) {
      setError("Check the fields marked in red.");
      return reveal(found);
    }
    setSaving(status || "edit");
    setServerErrors({});
    try {
      const payload: Partial<EventPayload> = formPayload(form);
      // Staff may have opened check-in by hand; only a changed time replaces it.
      if (mode === "edit" && form.checkInLead === initial.checkInLead && form.start?.getTime() === initial.start?.getTime()) {
        delete payload.check_in_starts_at;
      }
      const oldBanner = banner?.publicId;
      if (file) {
        if (uploaded.current?.file !== file) {
          uploaded.current = { file, ...(await uploadEventBanner(token, file, form.title.trim())) };
        }
        payload.banner_image_url = uploaded.current.url;
        payload.banner_public_id = uploaded.current.public_id;
      } else if (banner && !preview) {
        payload.banner_image_url = null;
        payload.banner_public_id = null;
      }
      await onSave(payload, status);
      if (oldBanner && (file || !preview)) void deleteEventBanner(token, oldBanner).catch(() => undefined);
    } catch (cause) {
      const details = cause instanceof ApiError ? (cause.details as { field?: string } | null) : null;
      const field = details?.field ? FIELD_OF[details.field] : undefined;
      const text = cause instanceof Error ? cause.message : "Something went wrong. Try again.";
      setError(text);
      if (field) {
        setServerErrors({ [field]: text });
        reveal({ [field]: text });
      }
    } finally {
      setSaving(null);
    }
  };

  const needsNotice = feeWithPrize(form);
  const size = Number(form.teamSize) || 1;
  const unit = size === 1 ? "players" : "teams";
  const hasPrizes = cleanPrizes(form).length > 0;
  const toggle = (group: Group) => () => setOpen((list) => (list.includes(group) ? list.filter((g) => g !== group) : [...list, group]));
  const more = (group: Group) => ({ open: open.includes(group), onToggle: toggle(group) });

  const gameStep = (
    <div className="space-y-4">
      <div role="group" aria-label="Game" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-5">
        {[...GAMES, null].map((g) => {
          const slug = g?.slug || "other", on = form.game === slug && (!creating || reached > 0 || slug === "other");
          return (
            <button key={slug} type="button" aria-pressed={on} onClick={() => pickGame(slug)}
              className={cn("group relative flex flex-col overflow-hidden rounded-xl border bg-card text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70",
                on ? "border-primary" : "border-border hover:border-primary/60")}>
              <span aria-hidden className="flex h-16 items-center justify-center text-xl font-black italic tracking-tight text-white"
                style={{ background: g ? `linear-gradient(135deg, ${g.color}, color-mix(in srgb, ${g.color} 45%, #0b0d12))` : "hsl(var(--muted))" }}>{g ? g.short : <Plus className="h-6 w-6" />}</span>
              <span className="px-3 pt-2 text-[13px] font-semibold text-foreground">{g ? g.label : "Other game"}</span>
              <span className="px-3 pb-2.5 text-xs text-muted-foreground">{g ? `${versus(g.teamSize)}, ${FORMAT_LABEL[g.format].toLowerCase()}` : "Type its name"}</span>
              {on && <span className="absolute right-2 top-2 rounded-full bg-primary p-0.5 text-primary-foreground"><Check className="h-3 w-3" /></span>}
            </button>
          );
        })}
      </div>
      {form.game === "other" && (
        <div className="max-w-sm">
          <label className={label} htmlFor="t-otherGame">Name of the game</label>
          <input {...bind("otherGame")} autoFocus={creating} maxLength={60} placeholder="Rocket League" onChange={(e) => patchNamed({ otherGame: e.target.value })} />
          {message("otherGame")}
        </div>
      )}
    </div>
  );

  const otherDay = form.start && !days.some((d) => sameDay(form.start, d));
  const hours = form.start ? [form.start.getHours(), form.start.getMinutes()] : [18, 0];
  const dateValue = form.start ? localDateTime(form.start).slice(0, 10) : "";
  const whenStep = (
    <div className="space-y-6">
      <Block title="Which day?">
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
          {days.map((day, i) => (
            <Pill key={i} on={sameDay(form.start, day)} className="flex h-14 flex-col items-center justify-center px-1 leading-tight"
              onClick={() => setStart(atTime(day, hours[0], hours[1]))}>
              <span className="text-[11px] font-normal text-muted-foreground">{i === 0 ? "Today" : day.toLocaleDateString("en-IN", { weekday: "short" })}</span>
              <span>{day.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
            </Pill>
          ))}
          <label className={cn("relative flex h-14 cursor-pointer flex-col items-center justify-center rounded-lg border px-1 text-center text-[13px] font-medium leading-tight focus-within:ring-2 focus-within:ring-primary/60",
            otherDay ? "border-primary bg-primary/15" : "border-border bg-card text-foreground/80 hover:border-primary/50")}>
            {otherDay ? <><span className="text-[11px] font-normal text-muted-foreground">{form.start!.toLocaleDateString("en-IN", { weekday: "short" })}</span>{form.start!.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</> : "Other day"}
            <input type="date" aria-label="Other day" value={dateValue} className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* older browsers open it themselves */ } }}
              onChange={(e) => { if (e.target.value) setStart(atTime(new Date(`${e.target.value}T12:00`), hours[0], hours[1])); }} />
          </label>
        </div>
      </Block>
      <Block title="What time does it start?">
        <div className="flex flex-wrap gap-2">
          {TIMES.map(([h, m]) => {
            const at = atTime(form.start || days[0], h, m);
            return <Pill key={h} on={hours[0] === h && hours[1] === m && Boolean(form.start)} disabled={creating && at <= new Date()} onClick={() => setStart(at)}>{clock(at)}</Pill>;
          })}
          <span className="flex items-center gap-2 text-xs text-muted-foreground">or <input id="t-start" type="time" aria-label="Start time" className={cn(input, "w-32")} value={form.start ? localDateTime(form.start).slice(11) : ""}
            {...invalidProps(shown("start"), "t-start-error")} onBlur={touch("start")}
            onChange={(e) => { const [h, m] = e.target.value.split(":").map(Number); if (e.target.value) setStart(atTime(form.start || days[0], h, m)); }} /></span>
        </div>
        {message("start")}
      </Block>
      <div className="grid gap-6 lg:grid-cols-2">
        <Block title="How do they play?">
          <div className="flex flex-wrap items-center gap-2">
            {[1, 2, 3, 4, 5].map((n) => <Pill key={n} on={size === n} disabled={hasEntries} onClick={() => patch({ teamSize: String(n) })}>{versus(n)}</Pill>)}
            <span className="flex items-center gap-2 text-xs text-muted-foreground">or <input {...bind("teamSize")} type="number" min={1} max={20} aria-label="Players in a team" disabled={hasEntries} className={cn(input, "w-20")} /></span>
          </div>
          {message("teamSize")}
          {hasEntries && <p className="mt-2 text-xs text-muted-foreground">Teams have entered, so this and the entry fee can no longer change.</p>}
        </Block>
        <Block title={`How many ${unit}?`} hint="This is the most that can enter. You can start with fewer.">
          <div className="flex flex-wrap items-center gap-2">
            {["4", "8", "16", "32"].map((n) => <Pill key={n} on={form.teams === n} className="min-w-14" onClick={() => patch({ teams: n })}>{n}</Pill>)}
            <span className="flex items-center gap-2 text-xs text-muted-foreground">or <input {...bind("teams")} type="number" min={2} max={128} aria-label={`Number of ${unit}`} className={cn(input, "w-20")} /></span>
          </div>
          {message("teams")}
        </Block>
      </div>
    </div>
  );

  const entryStep = (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <Block title="Name">
          <input {...bind("title")} aria-label="Tournament name" maxLength={100} className={cn(input, "font-semibold")}
            onChange={(e) => { titleEdited.current = true; patch({ title: e.target.value }); }} />
          {message("title")}
        </Block>
        <Block title="Entry">
          <div className="flex flex-wrap items-center gap-2">
            <Pill on={!form.charge} disabled={hasEntries} onClick={() => patch({ charge: false })}>Free</Pill>
            <Pill on={form.charge} disabled={hasEntries} onClick={() => patch({ charge: true })}>Entry fee</Pill>
            {form.charge && (
              <label className="flex items-center gap-2 text-[13px] text-muted-foreground">
                ₹<input {...bind("fee")} aria-label={size === 1 ? "Fee for each player" : "Fee for each team"} autoFocus={creating && !form.fee} inputMode="decimal" disabled={hasEntries} placeholder="200" className={cn(input, "w-24")} />
                {size === 1 ? "a player" : "a team"}, paid at your counter
              </label>
            )}
          </div>
          {message("fee")}
        </Block>
      </div>
      <Block title="Prizes" hint={form.prizes.length ? "Type an amount like 5000, or anything else, like 5 free hours." : undefined}>
        {form.prizes.length > 0 && <div className="mb-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {form.prizes.map((p, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-8 shrink-0 text-xs font-semibold text-foreground">{place(i)}</span>
              <input aria-label={`Prize for ${place(i)} place`} className={input} maxLength={130} placeholder={["5000", "2000", "5 free hours"][i] || "Prize"} value={p}
                onChange={(e) => patch({ prizes: form.prizes.map((row, n) => (n === i ? e.target.value : row)) })} onBlur={touch("prizes")} {...invalidProps(shown("prizes"), "t-prizes-error")} />
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${place(i)} prize`} onClick={() => patch({ prizes: form.prizes.filter((_, n) => n !== i) })}><X /></Button>
            </div>
          ))}
        </div>}
          {!form.prizes.length ? (
            <div className="flex flex-wrap gap-2">
              <Pill on disabled className="disabled:opacity-100">No prize</Pill>
              <Pill on={false} onClick={() => patch({ prizes: ["", "", ""] })}>Add prizes</Pill>
            </div>
          ) : form.prizes.length < 10 && (
            <Button type="button" size="sm" variant="ghost" onClick={() => patch({ prizes: [...form.prizes, ""] })}><Plus />{place(form.prizes.length)} place</Button>
          )}
        {message("prizes")}
      </Block>

      {needsNotice && (
        <div className="rounded-lg border border-amber-400/40 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">
          <p className="font-semibold">Before you charge a fee and give a prize</p>
          <p className="mt-1">
            {"India's online gaming law can treat a paid tournament with a prize as an online money game. Under the 2026 rules a fee may only cover the cost of taking part. It must not fund the prize, and the event may need to be a recognised e-sport. Check with your advisor. Free entry or no prize avoids this."}
          </p>
          <label className="mt-2 flex items-start gap-2 font-medium text-foreground">
            <input type="checkbox" className="mt-0.5" checked={form.acceptFeeWithPrize} onChange={(e) => patch({ acceptFeeWithPrize: e.target.checked })}
              {...invalidProps(shown("acceptFeeWithPrize"), "t-acceptFeeWithPrize-error")} />
            I understand. The fee only covers our costs, and our cafe is responsible for this event.
          </label>
          {message("acceptFeeWithPrize")}
        </div>
      )}

      <Block title="Already set for you">
        <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
          <More title="Format" now={`${FORMAT_LABEL[form.format]}, ${Number(form.substitutes) ? `${form.substitutes} substitutes` : "no substitutes"}`} {...more("play")}>
            <div className="flex flex-wrap gap-2">
              {(["single_elimination", "points_table"] as Format[]).map((id) => <Pill key={id} on={form.format === id} disabled={hasBracket} onClick={() => patch({ format: id })}>{FORMAT_LABEL[id]}</Pill>)}
            </div>
            <p className="text-xs text-muted-foreground">
              {hasBracket ? "The bracket is made, so this can no longer change." : form.format === "points_table" ? "Everyone plays and you enter points." : "The loser goes out. Hash makes the bracket."}
            </p>
            {message("format")}
            <div className="max-w-[160px]"><label className={label} htmlFor="t-substitutes">Substitutes in a team</label><input {...bind("substitutes")} type="number" min={0} max={19} />{message("substitutes")}</div>
          </More>
          <More title="End, entries and check-in" now={[form.end && `Ends ${clock(form.end)}`, form.deadline && `entries close ${clock(form.deadline)}`].filter(Boolean).join(", ")} {...more("times")}>
            <div className="grid gap-3 sm:grid-cols-2">
              {([["end", "Ends (about)"], ["deadline", "Online entries close"]] as const).map(([key, text]) => (
                <div key={key}>
                  <label className={label} htmlFor={`t-${key}`}>{text}</label>
                  <input id={`t-${key}`} type="datetime-local" className={input} value={localDateTime(form[key])} onBlur={touch(key)}
                    {...invalidProps(shown(key), `t-${key}-error`)}
                    onChange={(e) => {
                      (key === "end" ? endEdited : deadlineEdited).current = true;
                      patch({ [key]: e.target.value ? new Date(e.target.value) : null });
                    }} />
                  {message(key)}
                </div>
              ))}
              <div>
                <label className={label} htmlFor="t-checkInLead">Players check in on their phone</label>
                <select id="t-checkInLead" className={input} value={form.checkInLead} onChange={(e) => patch({ checkInLead: e.target.value })}>
                  {(LEADS.includes(form.checkInLead) ? LEADS : [...LEADS, form.checkInLead]).map((m) => (
                    <option key={m} value={m}>{!m ? "No, staff check them in" : m === "60" ? "From 1 hour before" : m === "120" ? "From 2 hours before" : `From ${m} minutes before`}</option>
                  ))}
                </select>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">You can add walk-ins at the counter until play starts.</p>
          </More>
          <More title="Rules and details" now={form.rules.trim() || "No rules"} {...more("rules")}>
            <div>
              <label className={label} htmlFor="t-rules">Rules players see before they enter</label>
              <textarea id="t-rules" className={area} rows={4} maxLength={10000} value={form.rules} onChange={(e) => patch({ rules: e.target.value })} />
              {message("rules")}
            </div>
            <div>
              <label className={label} htmlFor="t-description">About the event (optional)</label>
              <textarea id="t-description" className={area} rows={2} maxLength={5000} value={form.description} onChange={(e) => patch({ description: e.target.value })} />
              {message("description")}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className={label} htmlFor="t-server">Server (optional)</label><input {...bind("server")} maxLength={80} placeholder="Mumbai" />{message("server")}</div>
              <div><label className={label} htmlFor="t-maps">Maps, separated by commas (optional)</label><input {...bind("maps")} placeholder="Ascent, Bind, Haven" />{message("maps")}</div>
            </div>
          </More>
          <More title="Sponsors" now={form.sponsors.map((s) => s.name.trim()).filter(Boolean).join(", ") || "None"} {...more("sponsors")}>
            <p className="text-xs text-muted-foreground">Their logos and links show on the tournament page and the poster. Betting, alcohol and tobacco brands are not allowed.</p>
            <Sponsors rows={form.sponsors} upload={(logo) => uploadEventBanner(token!, logo, form.title.trim() || "sponsor", "sponsor_logo")} onBlur={touch("sponsors")} invalid={invalidProps(shown("sponsors"), "t-sponsors-error")}
              onChange={(update) => { setForm((f) => ({ ...f, sponsors: update(f.sponsors) })); setServerErrors(({ sponsors: _, ...rest }) => rest); }} />
            {message("sponsors")}
            {hasPrizes && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className={label} htmlFor="t-prizeSource">Who gives the prizes?</label>
                  <select id="t-prizeSource" className={input} value={form.prizeSource} onChange={(e) => {
                    const prizeSource = e.target.value as "cafe" | "sponsor";
                    patch({ prizeSource, ...(prizeSource === "sponsor" && !form.sponsor ? { sponsor: form.sponsors[0]?.name.trim() || "" } : {}) });
                  }}>
                    <option value="cafe">Our cafe</option>
                    <option value="sponsor">A sponsor</option>
                  </select>
                </div>
                {form.prizeSource === "sponsor" && (
                  <div><label className={label} htmlFor="t-sponsor">{"Sponsor's name"}</label><input {...bind("sponsor")} maxLength={120} />{message("sponsor")}</div>
                )}
              </div>
            )}
          </More>
          <More title="Banner" now={preview ? "Your picture" : "None"} {...more("banner")}>
            <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label="Banner image" onChange={(e) => {
              const picked = e.target.files?.[0];
              e.target.value = "";
              if (!picked) return;
              if (picked.size > 10 * 1024 * 1024) return setError("The banner can be at most 10 MB.");
              setFile(picked);
              setPreview(URL.createObjectURL(picked));
            }} />
            <div className="flex flex-wrap items-center gap-3">
              {preview && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview} alt="Banner" className="h-20 rounded-lg border border-border object-cover" style={{ aspectRatio: "1200/630" }} />
              )}
              <Button type="button" size="sm" variant="outline" onClick={() => fileInput.current?.click()}>{preview ? "Change picture" : "Choose picture"}</Button>
              {preview && <Button type="button" size="sm" variant="ghost" onClick={() => { setFile(null); setPreview(null); }}>Remove</Button>}
              <span className="text-xs text-muted-foreground">1200 × 630, PNG, JPG or WEBP</span>
            </div>
          </More>
        </div>
      </Block>
    </div>
  );

  const picked = !creating || reached > 0 || form.game === "other";
  const day = (date: Date) => date.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  const when = (date: Date | null) => (date ? `${day(date)}, ${clock(date)}` : "Not set");
  const entry = !form.charge ? "Free" : Number(form.fee) ? `${rupees(Number(form.fee))} a ${size === 1 ? "player" : "team"}` : "Fee not set";
  const facts = [
    ["Game", picked ? name(form) : "Not picked yet"],
    ["Starts", when(form.start)],
    ["Ends", when(form.end)],
    ["Entries close", when(form.deadline)],
    [size === 1 ? "Players" : "Teams", `Up to ${form.teams || 0}, ${versus(size)}`],
    ["Format", FORMAT_LABEL[form.format]],
    ["Entry", entry],
    ["Prizes", form.prizes.map((p, i) => p.trim() && `${place(i)}: ${/^\d+$/.test(p.trim()) ? rupees(Number(p)) : p.trim()}`).filter(Boolean).join(", ") || "None"],
  ];

  return (
    <div ref={root} className="tournament-create w-full">
      {creating && (
        <nav aria-label="Steps" className="mb-3 flex">
          <ol className="flex max-w-full gap-0.5 overflow-x-auto rounded-xl border border-white/[0.07] bg-white/[0.025] p-1 [scrollbar-width:none]">
            {STEPS.map((title, i) => (
              <li key={title} className="shrink-0">
                <button type="button" disabled={i > reached || !!saving} aria-current={i === step ? "step" : undefined} onClick={() => (i > step ? next() : go(i))}
                  className={cn("inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:cursor-default sm:px-3.5",
                    i === step ? "bg-white/[0.09] text-foreground ring-1 ring-white/[0.08]" : "text-muted-foreground enabled:hover:bg-white/[0.04] enabled:hover:text-foreground")}>
                  <span className={cn("hidden h-5 w-5 place-items-center rounded-full text-[11px] font-semibold tabular-nums sm:grid",
                    i === step ? "bg-primary text-primary-foreground" : i < step ? "bg-primary/20 text-primary" : "bg-white/[0.07]")}>{i < step ? <Check className="h-3 w-3" /> : i + 1}</span>
                  {title}
                </button>
              </li>
            ))}
          </ol>
        </nav>
      )}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <form noValidate className="gaming-panel min-w-0 rounded-xl border border-border" onSubmit={(e) => { e.preventDefault(); if (creating && step < 2) next(); }}>
          <div className="p-4">
            {creating ? (
              <>
                <h2 ref={heading} tabIndex={-1} className="mb-4 text-base font-semibold text-foreground outline-none">{["Which game?", "When, and how many?", "Entry, prizes and publish"][step]}</h2>
                {[gameStep, whenStep, entryStep][step]}
              </>
            ) : <div className="space-y-6"><Block title="Game">{gameStep}</Block>{whenStep}{entryStep}</div>}
          </div>
          {/* The offsets cover the page's own bottom padding, so nothing shows below the buttons. */}
          <div className="sticky -bottom-4 z-10 rounded-b-xl border-t border-border bg-card px-4 py-3 md:-bottom-5">
            {error && <p role="alert" className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-[13px] font-medium text-red-300">{error}</p>}
            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" onClick={() => (creating && step ? go(step - 1) : onCancel())} disabled={!!saving}><ArrowLeft />{creating && !step ? "Cancel" : "Back"}</Button>
              <div className="ml-auto flex gap-2">
                {!creating ? <Button type="button" onClick={() => save()} disabled={!token || !!saving}>{saving ? "Saving…" : "Save changes"}</Button>
                  : step < 2 ? <Button type="submit">Next<ArrowRight /></Button> : (
                    <>
                      <Button type="button" variant="outline" onClick={() => save("draft")} disabled={!token || !!saving}>{saving === "draft" ? "Saving…" : "Save draft"}</Button>
                      <Button type="button" onClick={() => save("published")} disabled={!token || !!saving}>{saving === "published" ? "Publishing…" : "Publish"}</Button>
                    </>
                  )}
              </div>
            </div>
          </div>
        </form>
        <aside aria-label="Your tournament" className={cn("gaming-panel rounded-xl border border-border p-4 xl:sticky xl:top-0", creating && step < 2 && "hidden xl:block")}>
          <p className="text-xs text-muted-foreground">Your tournament</p>
          <p className="mt-0.5 break-words text-base font-semibold text-foreground">{picked ? form.title.trim() || "No name yet" : "New tournament"}</p>
          <dl className="mt-3 divide-y divide-border border-t border-border text-[13px]">
            {facts.map(([term, value]) => (
              <div key={term} className="flex justify-between gap-4 py-2">
                <dt className="shrink-0 text-muted-foreground">{term}</dt>
                <dd className="min-w-0 break-words text-right font-medium text-foreground">{value}</dd>
              </div>
            ))}
          </dl>
        </aside>
      </div>
    </div>
  );
}
