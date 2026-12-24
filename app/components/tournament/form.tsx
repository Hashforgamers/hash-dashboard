"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays, Gamepad2, Handshake, ImageIcon, Plus, ScrollText, Ticket, Trophy, X } from "lucide-react";
import { ApiError } from "@/lib/http-client";
import { deleteEventBanner, uploadEventBanner, type EventPayload } from "@/lib/event-api";
import {
  FIELD_OF, FORMAT_LABEL, GAMES, MAX_SPONSORS, cleanPrizes, feeWithPrize, formErrors, formPayload, gameLabel, localDateTime, prizeText,
  quickTournamentStart, rupees, suggestedSchedule, type Format, type SponsorInput, type TournamentForm as FormValues,
} from "@/lib/tournament-setup";
import { Button } from "@/components/ui/button";
import { FieldError, invalidProps } from "@/components/ui/field-error";
import { cn } from "@/lib/utils";

type Errors = Partial<Record<keyof FormValues, string>>;

const input = "h-[34px] w-full rounded-lg border border-border bg-card px-3 text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/60 disabled:opacity-60";
const area = "w-full rounded-lg border border-border bg-card px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/60";
const label = "mb-1 block text-xs font-medium text-muted-foreground";

function Section({ icon: Icon, title, children }: { icon: typeof Trophy; title: string; children: React.ReactNode }) {
  return (
    <section className="gaming-panel rounded-xl border border-border bg-muted/10 p-4">
      <h2 className="section-title mb-3 flex items-center gap-2"><Icon className="h-4 w-4 text-primary" />{title}</h2>
      {children}
    </section>
  );
}

function Choice<T extends string>({ value, options, onChange, name, disabled }: {
  value: T; options: { id: T; title: string; hint: string }[]; onChange: (v: T) => void; name: string; disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={name} className="grid gap-2 sm:grid-cols-2">
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} disabled={disabled} onClick={() => onChange(o.id)}
          className={cn("rounded-lg border px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60",
            value === o.id ? "border-primary bg-primary/10" : "border-border bg-card hover:border-primary/40")}>
          <span className="block text-[13px] font-semibold text-foreground">{o.title}</span>
          <span className="block text-xs text-muted-foreground">{o.hint}</span>
        </button>
      ))}
    </div>
  );
}

/** Brands on the tournament page and poster. A logo is uploaded as soon as it is picked. */
function Sponsors({ rows, token, title, onChange, onBlur, invalid }: {
  rows: SponsorInput[]; token: string | null; title: string; onChange: (update: (rows: SponsorInput[]) => SponsorInput[]) => void;
  onBlur: () => void; invalid: ReturnType<typeof invalidProps>;
}) {
  const [busy, setBusy] = useState<number | null>(null);
  const [problem, setProblem] = useState("");
  const change = (i: number, values: Partial<SponsorInput>) => onChange((all) => all.map((row, n) => (n === i ? { ...row, ...values } : row)));
  const pick = async (i: number, file?: File) => {
    if (!file || !token) return;
    setProblem("");
    if (file.size > 5 * 1024 * 1024) return setProblem("A logo can be at most 5 MB.");
    setBusy(i);
    try {
      change(i, { logo: (await uploadEventBanner(token, file, title.trim() || "sponsor", "sponsor_logo")).url });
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
  const [form, setForm] = useState(initial);
  const [touched, setTouched] = useState<Partial<Record<keyof FormValues, boolean>>>({});
  const [showAll, setShowAll] = useState(false);
  const [serverErrors, setServerErrors] = useState<Errors>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState<"draft" | "published" | "edit" | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(banner?.url || null);
  // A banner uploaded by a save that then failed: reused by the next try instead of uploading again.
  const uploaded = useRef<{ file: File; url: string; public_id: string } | null>(null);
  const endEdited = useRef(Boolean(initial.end));
  const deadlineEdited = useRef(mode === "edit");
  const fileInput = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => () => { if (preview?.startsWith("blob:")) URL.revokeObjectURL(preview); }, [preview]);

  const errors: Errors = { ...formErrors(form), ...serverErrors };
  const shown = (key: keyof FormValues) => (showAll || touched[key] || serverErrors[key] ? errors[key] : undefined);
  const patch = (values: Partial<FormValues>) => {
    setForm((f) => ({ ...f, ...values }));
    setServerErrors((e) => {
      const next = { ...e };
      for (const key of Object.keys(values) as (keyof FormValues)[]) delete next[key];
      return next;
    });
  };
  const touch = (key: keyof FormValues) => () => setTouched((t) => ({ ...t, [key]: true }));
  const bind = (key: keyof FormValues) => ({
    id: `t-${key}`, className: input, value: form[key] as string, onBlur: touch(key),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => patch({ [key]: e.target.value }),
    ...invalidProps(shown(key), `t-${key}-error`),
  });
  const message = (key: keyof FormValues) => <FieldError id={`t-${key}-error`} message={shown(key)} className="mt-1" />;

  const pickGame = (slug: string) => {
    const game = GAMES.find((g) => g.slug === slug);
    patch({
      game: slug,
      ...(game && !hasEntries ? { teamSize: String(game.teamSize), substitutes: "0" } : {}),
      ...(game && !hasBracket ? { format: game.format } : {}),
    });
  };
  const setStart = (start: Date | null) => {
    if (!start) return patch({ start });
    const suggested = suggestedSchedule(start);
    patch({ start, ...(endEdited.current ? {} : { end: suggested.end }), ...(deadlineEdited.current ? {} : { deadline: suggested.deadline }) });
  };

  const save = async (status?: "draft" | "published") => {
    if (saving || !token) return;
    setError("");
    if (Object.keys(formErrors(form)).length) {
      setShowAll(true);
      setError("Check the fields marked in red.");
      requestAnimationFrame(() => root.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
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
      if (field) setServerErrors({ [field]: text });
      setError(text);
    } finally {
      setSaving(null);
    }
  };

  const prizes = cleanPrizes(form);
  const needsNotice = feeWithPrize(form);
  const game = form.game === "other" ? form.otherGame || "Other game" : gameLabel(form.game);
  const size = Number(form.teamSize) || 1;
  const leads = ["", "30", "60", "120"];

  return (
    <div ref={root} className="tournament-create grid items-start gap-4 pb-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 space-y-4">
        <Section icon={Gamepad2} title="Game">
          <div className="space-y-3">
            <div>
              <label className={label} htmlFor="t-title">Tournament name</label>
              <input {...bind("title")} maxLength={100} placeholder="Friday Night Valorant Cup" />
              {message("title")}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={label} htmlFor="t-game">Game</label>
                <select id="t-game" className={input} value={form.game} onChange={(e) => pickGame(e.target.value)}>
                  {GAMES.map((g) => <option key={g.slug} value={g.slug}>{g.label}</option>)}
                  <option value="other">Other game</option>
                </select>
              </div>
              {form.game === "other" && (
                <div>
                  <label className={label} htmlFor="t-otherGame">Name of the game</label>
                  <input {...bind("otherGame")} maxLength={60} placeholder="Rocket League" />
                  {message("otherGame")}
                </div>
              )}
            </div>
            <div>
              <span className={label}>How it is played</span>
              <Choice<Format> name="How it is played" value={form.format} disabled={hasBracket} onChange={(format) => patch({ format })} options={[
                { id: "single_elimination", title: "Knockout", hint: "One match at a time, the loser goes out. Hash makes the bracket." },
                { id: "points_table", title: "Points table", hint: "Everyone plays and you enter points. For battle royale and time trials." },
              ]} />
              {hasBracket && <p className="mt-1 text-xs text-muted-foreground">The bracket is made, so this can no longer change.</p>}
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className={label} htmlFor="t-teamSize">Players in a team</label>
                <input {...bind("teamSize")} type="number" min={1} max={20} disabled={hasEntries} />
                {message("teamSize")}
              </div>
              <div>
                <label className={label} htmlFor="t-substitutes">Substitutes allowed</label>
                <input {...bind("substitutes")} type="number" min={0} max={19} />
                {message("substitutes")}
              </div>
              <div>
                <label className={label} htmlFor="t-teams">{size === 1 ? "Places for players" : "Places for teams"}</label>
                <input {...bind("teams")} type="number" min={2} max={128} />
                {message("teams")}
              </div>
            </div>
            {hasEntries && <p className="text-xs text-muted-foreground">Teams have entered, so the team size and entry fee can no longer change.</p>}
          </div>
        </Section>

        <Section icon={CalendarDays} title="When">
          {mode === "create" && (
            <div className="mb-3 flex flex-wrap gap-2">
              {([["today", "Today"], ["tomorrow", "Tomorrow, 6 PM"], ["weekend", "Saturday, 6 PM"]] as const).map(([id, text]) => (
                <Button key={id} type="button" size="sm" variant="outline"
                  onClick={() => { endEdited.current = false; deadlineEdited.current = false; setStart(quickTournamentStart(id)); }}>{text}</Button>
              ))}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {([["start", "Starts"], ["end", "Ends (about)"], ["deadline", "Online entries close"]] as const).map(([key, text]) => (
              <div key={key}>
                <label className={label} htmlFor={`t-${key}`}>{text}</label>
                <input id={`t-${key}`} type="datetime-local" className={input} value={localDateTime(form[key])} onBlur={touch(key)}
                  {...invalidProps(shown(key), `t-${key}-error`)}
                  onChange={(e) => {
                    const date = e.target.value ? new Date(e.target.value) : null;
                    if (key === "start") return setStart(date);
                    (key === "end" ? endEdited : deadlineEdited).current = true;
                    patch({ [key]: date });
                  }} />
                {message(key)}
              </div>
            ))}
            <div>
              <label className={label} htmlFor="t-checkInLead">Players check in on their phone</label>
              <select id="t-checkInLead" className={input} value={form.checkInLead} onChange={(e) => patch({ checkInLead: e.target.value })}>
                {(leads.includes(form.checkInLead) ? leads : [...leads, form.checkInLead]).map((m) => (
                  <option key={m} value={m}>{!m ? "No, staff check them in" : m === "60" ? "From 1 hour before" : m === "120" ? "From 2 hours before" : `From ${m} minutes before`}</option>
                ))}
              </select>
            </div>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">You can add walk-in teams at the counter until the bracket is made, also after online entries close.</p>
        </Section>

        <Section icon={Ticket} title="Entry and prizes">
          <div className="space-y-3">
            <Choice name="Entry" value={form.charge ? "fee" : "free"} disabled={hasEntries} onChange={(v) => patch({ charge: v === "fee" })} options={[
              { id: "free", title: "Free entry", hint: "Fills fastest. Players still pay for food and extra play time." },
              { id: "fee", title: "Entry fee", hint: "Players pay you at the cafe. Hash does not collect it." },
            ]} />
            {form.charge && (
              <div className="sm:max-w-[50%]">
                <label className={label} htmlFor="t-fee">{size === 1 ? "Fee for each player (₹)" : "Fee for each team (₹)"}</label>
                <input {...bind("fee")} inputMode="decimal" disabled={hasEntries} placeholder="200" />
                {message("fee")}
              </div>
            )}

            <div className="border-t border-border pt-3">
              <span className={label}>Prizes</span>
              {form.prizes.length === 0 && <p className="mb-2 text-xs text-muted-foreground">No prizes yet. A trophy, free hours or a gaming mouse count too.</p>}
              <div className="space-y-2">
                {form.prizes.map((p, i) => {
                  const change = (values: Partial<typeof p>) => patch({ prizes: form.prizes.map((row, n) => (n === i ? { ...row, ...values } : row)) });
                  return (
                    <div key={i} className="flex items-center gap-2">
                      <span className="w-8 shrink-0 text-center text-xs font-semibold text-foreground">{["1st", "2nd", "3rd"][i] || `${i + 1}th`}</span>
                      <input aria-label={`Cash for position ${i + 1}`} className={cn(input, "w-28 shrink-0")} inputMode="decimal" placeholder="₹ cash"
                        value={p.amount} onChange={(e) => change({ amount: e.target.value })} onBlur={touch("prizes")} {...invalidProps(shown("prizes"), "t-prizes-error")} />
                      <input aria-label={`Other prize for position ${i + 1}`} className={input} maxLength={120} placeholder="or something else, like 10 free hours"
                        value={p.label} onChange={(e) => change({ label: e.target.value })} />
                      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove prize ${i + 1}`}
                        onClick={() => patch({ prizes: form.prizes.filter((_, n) => n !== i) })}><X /></Button>
                    </div>
                  );
                })}
              </div>
              {message("prizes")}
              {form.prizes.length < 10 && (
                <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => patch({ prizes: [...form.prizes, { amount: "", label: "" }] })}><Plus />Add prize</Button>
              )}
            </div>

            {form.prizes.length > 0 && (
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
                  <div>
                    <label className={label} htmlFor="t-sponsor">{"Sponsor's name"}</label>
                    <input {...bind("sponsor")} maxLength={120} />
                    {message("sponsor")}
                  </div>
                )}
              </div>
            )}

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
          </div>
        </Section>

        <Section icon={Handshake} title="Sponsors (optional)">
          <p className="mb-2 text-xs text-muted-foreground">Their logos and links show on the tournament page and the poster. Betting, alcohol and tobacco brands are not allowed.</p>
          <Sponsors rows={form.sponsors} token={token} title={form.title} onBlur={touch("sponsors")} invalid={invalidProps(shown("sponsors"), "t-sponsors-error")}
            onChange={(update) => { setForm((f) => ({ ...f, sponsors: update(f.sponsors) })); setServerErrors(({ sponsors: _, ...rest }) => rest); }} />
          {message("sponsors")}
        </Section>

        <Section icon={ScrollText} title="Rules and details">
          <div className="space-y-3">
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
            <details className="rounded-lg border border-border p-3">
              <summary className="cursor-pointer text-xs font-medium">Server and maps (optional)</summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div><label className={label} htmlFor="t-server">Server</label><input {...bind("server")} maxLength={80} placeholder="Mumbai" />{message("server")}</div>
                <div><label className={label} htmlFor="t-maps">Maps, separated by commas</label><input {...bind("maps")} placeholder="Ascent, Bind, Haven" />{message("maps")}</div>
              </div>
            </details>
          </div>
        </Section>

        <Section icon={ImageIcon} title="Banner (optional)">
          <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label="Banner image" onChange={(e) => {
            const next = e.target.files?.[0];
            e.target.value = "";
            if (!next) return;
            if (next.size > 10 * 1024 * 1024) return setError("The banner can be at most 10 MB.");
            setFile(next);
            setPreview(URL.createObjectURL(next));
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
        </Section>
      </div>

      <aside className="space-y-3 lg:sticky lg:top-0">
        <div className="gaming-panel overflow-hidden rounded-xl border border-border bg-muted/10">
          {preview && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="" className="w-full object-cover" style={{ aspectRatio: "1200/630" }} />
          )}
          <div className="space-y-2 p-4 text-xs text-muted-foreground">
            <p className="uppercase tracking-wider">What players see</p>
            <p className="text-base font-semibold leading-snug text-foreground">{form.title.trim() || "Tournament name"}</p>
            <p>{game}, {FORMAT_LABEL[form.format].toLowerCase()}, {size === 1 ? "solo" : `${size} v ${size}`}</p>
            <p>{form.start ? form.start.toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "Date not set"}</p>
            <p>{form.teams || "0"} places, {form.charge && Number(form.fee) ? `${rupees(Number(form.fee))} at the cafe` : "free entry"}</p>
            {prizes.length > 0 && (
              <ul className="space-y-0.5 border-t border-border pt-2 text-foreground">
                {prizes.map((p) => <li key={p.rank}>{["1st", "2nd", "3rd"][p.rank - 1] || `${p.rank}th`}: {prizeText(p)}</li>)}
              </ul>
            )}
          </div>
        </div>
        {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-[13px] font-medium text-red-300">{error}</p>}
        <div className="flex flex-col gap-2">
          {mode === "create" ? (
            <>
              <Button type="button" onClick={() => save("published")} disabled={!token || !!saving}>{saving === "published" ? "Publishing…" : "Publish and open entries"}</Button>
              <Button type="button" variant="outline" onClick={() => save("draft")} disabled={!token || !!saving}>{saving === "draft" ? "Saving…" : "Save as draft"}</Button>
            </>
          ) : (
            <Button type="button" onClick={() => save()} disabled={!token || !!saving}>{saving ? "Saving…" : "Save changes"}</Button>
          )}
          <Button type="button" variant="ghost" onClick={onCancel} disabled={!!saving}>Back</Button>
        </div>
      </aside>
    </div>
  );
}
