"use client";

import { useState } from "react";
import { BadgeCheck, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { ImagePick } from "@/app/components/organizer/image-pick";
import { STATUS, useHost } from "@/app/components/organizer/shell";
import { Field, Pill, area, caption, input, panel, problem } from "@/app/components/organizer/ui";
import { PageHeader } from "@/app/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { WEBSITE_URL } from "@/lib/booking-poster";
import { errorField, hostApi, type Me, type Organizer } from "@/lib/organizer-api";
import { KINDS } from "@/lib/organizer-setup";
import { GAMES } from "@/lib/tournament-setup";
import { sanitizePhoneInput } from "@/lib/validation";
import { cn } from "@/lib/utils";

type TextKey = "name" | "contact_name" | "phone" | "city" | "about" | "logo_url" | "website_url" | "instagram_url" | "discord_url" | "youtube_url" | "experience" | "registration_number";
const TEXTS: TextKey[] = ["name", "contact_name", "phone", "city", "about", "logo_url", "website_url", "instagram_url", "discord_url", "youtube_url", "experience", "registration_number"];
const MISSING: Record<string, string> = { name: "name", contact_name: "contact person", phone: "phone number", city: "city", about: "about", games: "games", links: "one link" };
type Form = Record<TextKey, string> & { kind: string; games: string[]; other: string };

const fromOrganizer = (o: Organizer): Form => ({
  ...(Object.fromEntries(TEXTS.map((key) => [key, o[key] || ""])) as Record<TextKey, string>), kind: o.kind || "community",
  games: o.games.filter((g) => GAMES.some((known) => known.slug === g)), other: o.games.filter((g) => !GAMES.some((known) => known.slug === g)).join(", "),
});

export default function ProfilePage() {
  const { me, setMe, can } = useHost();
  const { organizer } = me;
  const [form, setForm] = useState<Form>(() => fromOrganizer(organizer));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<"save" | "apply" | null>(null);
  const [terms, setTerms] = useState(false);
  const locked = !can("owner") || organizer.status === "suspended";
  const applying = organizer.status === "draft" || organizer.status === "rejected";

  const patch = (values: Partial<Form>) => { setForm((f) => ({ ...f, ...values })); setErrors({}); };
  const text = (key: TextKey, label: string, more: { placeholder?: string; hint?: string; max?: number; className?: string; disabled?: boolean } = {}) => (
    <Field id={`o-${key}`} label={label} hint={more.hint} error={errors[key]} className={more.className}>
      {(props) => <input {...props} className={input} maxLength={more.max || 300} placeholder={more.placeholder} disabled={locked || more.disabled} value={form[key]}
        onChange={(e) => patch({ [key]: key === "phone" ? sanitizePhoneInput(e.target.value) : e.target.value })} />}
    </Field>
  );
  const submit = async (apply: boolean) => {
    if (saving) return;
    setSaving(apply ? "apply" : "save");
    setErrors({});
    try {
      const values = Object.fromEntries(TEXTS.map((key) => [key, form[key].trim()]));
      let next = await hostApi<Me>("/profile", "PATCH", { ...values, kind: form.kind, games: [...form.games, ...form.other.split(",").map((g) => g.trim()).filter(Boolean)] });
      setMe(next);
      setForm(fromOrganizer(next.organizer));
      if (apply) {
        next = await hostApi<Me>("/apply", "POST", { accept_terms: terms });
        setMe(next);
      }
      toast.success(apply ? "Sent to Hash. You get an email with the answer." : "Saved");
    } catch (cause) {
      setErrors({ [errorField(cause) || "form"]: problem(cause) });
      setTimeout(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), 50);
    } finally {
      setSaving(null);
    }
  };
  const known = ["name", "contact_name", "phone", "city", "about", "website_url", "instagram_url", "discord_url", "youtube_url", "games", "experience", "registration_number", "logo_url", "accept_terms"];
  const loose = Object.entries(errors).find(([key]) => !known.includes(key))?.[1];

  return (
    <form onSubmit={(e) => { e.preventDefault(); void submit(false); }} className="space-y-4">
      <PageHeader title={<span className="flex items-center gap-2">Organization<Badge variant={STATUS[organizer.status].tone}>{STATUS[organizer.status].label}</Badge></span>}
        description="Players see your name, city, about text, logo and links. Your contact details are only for Hash."
        actions={organizer.status === "verified" && organizer.slug && <Button type="button" variant="outline" asChild><a href={`${WEBSITE_URL}/organizers/${organizer.slug}`} target="_blank" rel="noopener noreferrer"><ExternalLink />Public page</a></Button>} />

      {organizer.status === "rejected" && organizer.review_note && <p role="status" className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-[13px] text-amber-100">{organizer.review_note}</p>}

      <section className={`${panel} space-y-4`}>
        <h2 className="text-[13px] font-semibold">Public details</h2>
        <div className="flex flex-wrap items-start gap-4">
          <ImagePick kind="logo" label="Logo" value={form.logo_url} disabled={locked} onChange={(url) => patch({ logo_url: url })} className="h-20 w-20" />
          <div className="grid min-w-[240px] flex-1 gap-3 sm:grid-cols-2">
            {text("name", "Name", { max: 120, placeholder: "Night Raid Esports", disabled: organizer.status === "verified", hint: organizer.status === "verified" ? "Ask Hash to change a verified name." : undefined })}
            {text("city", "City", { max: 80, placeholder: "Mumbai" })}
          </div>
        </div>
        <div>
          <span className={caption}>What are you?</span>
          <div className="flex flex-wrap gap-2">{KINDS.map(([id, label]) => <Pill key={id} on={form.kind === id} disabled={locked} onClick={() => patch({ kind: id })}>{label}</Pill>)}</div>
        </div>
        <Field id="o-about" label="About" error={errors.about}>
          {(props) => <textarea {...props} rows={3} maxLength={2000} className={area} disabled={locked} placeholder="Who you are and what tournaments you run" value={form.about} onChange={(e) => patch({ about: e.target.value })} />}
        </Field>
        <div>
          <span className={caption}>Games you run</span>
          <div className="flex flex-wrap gap-2">{GAMES.map((g) => <Pill key={g.slug} on={form.games.includes(g.slug)} disabled={locked}
            onClick={() => patch({ games: form.games.includes(g.slug) ? form.games.filter((x) => x !== g.slug) : [...form.games, g.slug] })}>{g.label}</Pill>)}</div>
          <input aria-label="Other games" className={cn(input, "mt-2 max-w-sm")} maxLength={200} disabled={locked} placeholder="Other games, with a comma between them" value={form.other} onChange={(e) => patch({ other: e.target.value })} />
          <FieldError message={errors.games} className="mt-1" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {text("instagram_url", "Instagram", { placeholder: "instagram.com/yourpage" })}
          {text("discord_url", "Discord", { placeholder: "discord.gg/yourserver" })}
          {text("youtube_url", "YouTube", { placeholder: "youtube.com/@yourchannel" })}
          {text("website_url", "Website", { placeholder: "yourteam.com" })}
        </div>
      </section>

      <section className={`${panel} space-y-4`}>
        <h2 className="text-[13px] font-semibold">Only for Hash</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {text("contact_name", "Contact person", { max: 120 })}
          {text("phone", "Phone number", { max: 20, hint: "Hash may call to check who you are." })}
          {text("registration_number", "Company or GST number (if you have one)", { max: 80 })}
        </div>
        <Field id="o-experience" label="Tournaments you ran before" error={errors.experience} hint="Links to past brackets, streams or result posts make the check faster.">
          {(props) => <textarea {...props} rows={3} maxLength={2000} className={area} disabled={locked} value={form.experience} onChange={(e) => patch({ experience: e.target.value })} />}
        </Field>
      </section>

      {applying && !locked && (
        <section className={`${panel} space-y-3`}>
          <h2 className="flex items-center gap-2 text-[13px] font-semibold"><BadgeCheck className="h-4 w-4 text-primary" />Get verified</h2>
          <label className="flex items-start gap-2 text-[13px]">
            <input type="checkbox" className="mt-1" checked={terms} onChange={(e) => { setTerms(e.target.checked); setErrors({}); }} />
            <span>I agree to the host rules: pay every prize I announce, never fund prizes from entry fees, no betting or gambling sponsors, follow the game publisher&apos;s tournament rules, and treat player details as private.</span>
          </label>
          <FieldError message={errors.accept_terms} />
          {organizer.missing.length > 0 && <p className="text-xs text-muted-foreground">Hash needs: {organizer.missing.map((key) => MISSING[key] || key).join(", ")}.</p>}
        </section>
      )}

      {!locked && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <FieldError message={loose} className="mr-auto" />
          <Button type="submit" variant={applying ? "outline" : "default"} disabled={!!saving}>{saving === "save" ? "Saving…" : "Save"}</Button>
          {applying && <Button type="button" disabled={!!saving || !terms} onClick={() => submit(true)}>{saving === "apply" ? "Sending…" : organizer.status === "rejected" ? "Send again" : "Save and send to Hash"}</Button>}
        </div>
      )}
      {!can("owner") && <p className="text-xs text-muted-foreground">Only an owner can change this.</p>}
    </form>
  );
}
