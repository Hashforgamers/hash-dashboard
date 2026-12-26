"use client";

import { useCallback, useEffect, useState } from "react";
import { ExternalLink, Loader2, MapPin, Plus, Sparkles } from "lucide-react";
import { FaDiscord, FaFacebookF, FaInstagram, FaWhatsapp, FaXTwitter, FaYoutube } from "react-icons/fa6";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SectionSkeleton } from "@/components/ui/section-skeleton";
import { useApiClient } from "@/app/hooks/useApiClient";
import { cafeBookingUrl } from "@/lib/booking-poster";
import { aboutDraft } from "@/lib/cafe-profile";
import { DASHBOARD_URL } from "@/src/config/env";

export type CafePublicProfile = { about: string; social_links: Record<string, string>; suggested: Record<string, string> };

const ABOUT_MAX = 400;
/** Same keys as hfg-dashboard's cafe_public_profile service, which checks and cleans every link. */
const ACCOUNTS = [
  { id: "instagram", label: "Instagram", icon: FaInstagram, placeholder: "@yourcafe or profile link" },
  { id: "whatsapp", label: "WhatsApp", icon: FaWhatsapp, placeholder: "10-digit number", hint: "Anyone who opens your page can see this number." },
  { id: "google", label: "Google reviews", icon: MapPin, placeholder: "maps.app.goo.gl/…", hint: "Open your café in Google Maps, press Share and copy the link." },
  { id: "youtube", label: "YouTube", icon: FaYoutube, placeholder: "@yourchannel or channel link" },
  { id: "facebook", label: "Facebook", icon: FaFacebookF, placeholder: "Page name or page link" },
  { id: "discord", label: "Discord", icon: FaDiscord, placeholder: "discord.gg/yourserver" },
  { id: "x", label: "X", icon: FaXTwitter, placeholder: "@yourcafe or profile link" },
];
/** Always shown. The rest open one by one, so the form starts short. */
const MAIN_ACCOUNTS = ["instagram", "whatsapp", "google"];

/** The cafe's about text and social accounts. `profile` is null while loading, or when the server cannot give it (`failed`). */
export function useCafePublicProfile(vendorId: number | string | null) {
  const api = useApiClient();
  const [profile, setProfile] = useState<CafePublicProfile | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setProfile(null);
    setFailed(false);
    if (!vendorId) return;
    let cancelled = false;
    api.get<CafePublicProfile>(`${DASHBOARD_URL}/api/vendor/${vendorId}/public-profile`, { timeoutMs: 10_000, retries: 1 })
      .then((res) => { if (!cancelled) { if (res?.social_links) setProfile(res); else setFailed(true); } })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [api, vendorId, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { profile, setProfile, failed, retry };
}

export function CafeSocialSettings({ vendorId, cafeName, phone, stations, profile, failed, onRetry, onSaved }: {
  vendorId: number | string | null;
  cafeName?: string;
  /** The café's own number, offered for WhatsApp. */
  phone?: string;
  /** "6 PC, 2 PlayStation", for the ready-made about text. */
  stations: string;
  profile: CafePublicProfile | null;
  failed: boolean;
  onRetry: () => void;
  onSaved: (profile: CafePublicProfile) => void;
}) {
  const api = useApiClient();
  const [about, setAbout] = useState("");
  const [links, setLinks] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [added, setAdded] = useState<string[]>([]);

  useEffect(() => {
    if (!profile) return;
    setAbout(profile.about);
    // The Instagram account connected on the Instagram page is filled in; it goes public only on Save.
    setLinks({ ...profile.suggested, ...profile.social_links });
  }, [profile]);

  const isShown = (id: string) => MAIN_ACCOUNTS.includes(id) || added.includes(id) || Boolean(profile?.social_links[id] || profile?.suggested[id]);
  const more = ACCOUNTS.filter(({ id }) => !isShown(id));
  // WhatsApp needs a mobile number; a landline is not offered.
  const mobile = /^(?:\+?91|0)?([6-9]\d{9})$/.exec((phone || "").replace(/[\s()-]/g, ""))?.[1];

  const changed = profile
    ? ACCOUNTS.filter(({ id }) => (links[id] || "").trim() !== (profile.social_links[id] || "")).map(({ id }) => id)
    : [];
  const dirty = !!profile && (changed.length > 0 || about.trim() !== profile.about);

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const saved = await api.put<CafePublicProfile, string>(`${DASHBOARD_URL}/api/vendor/${vendorId}/public-profile`,
        JSON.stringify({ about, social_links: Object.fromEntries(changed.map((id) => [id, (links[id] || "").trim()])) }),
        { headers: { "Content-Type": "application/json" }, timeoutMs: 10_000, retries: 0 });
      onSaved(saved);
      toast.success("Saved. Your page on the Hash website updates in about a minute.");
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const shown = ACCOUNTS.filter(({ id }) => (links[id] || "").trim());

  return (
    <div className="account-split grid items-start gap-4">
    <Card className="account-panel overflow-hidden">
      <CardContent className="space-y-5">
        {failed ? (
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <p>Your social accounts could not be loaded.</p>
            <Button type="button" variant="outline" size="sm" onClick={onRetry}>Try again</Button>
          </div>
        ) : !profile ? <SectionSkeleton variant="panel" rows={4} label="Loading social accounts" /> : (
          <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (dirty && !saving) void save(); }}>
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor="cafe-about" className="text-foreground">About your café</label>
                {!about.trim() && cafeName && <button type="button" onClick={() => setAbout(aboutDraft({ name: cafeName, stations }))} className="inline-flex items-center gap-1 text-primary hover:underline"><Sparkles className="h-3.5 w-3.5" />Write it for me</button>}
              </div>
              <Textarea id="cafe-about" rows={4} maxLength={ABOUT_MAX} value={about} onChange={(e) => setAbout(e.target.value)} className="resize-none"
                placeholder="Your setups, games, events, parking…" />
              <p className="mt-1 text-right text-xs text-muted-foreground">{about.length}/{ABOUT_MAX}</p>
            </div>
            <div className="space-y-4">
              {ACCOUNTS.filter(({ id }) => isShown(id)).map(({ id, label, icon: Icon, placeholder, hint }) => {
                const saved = profile.social_links[id];
                return (
                  <div key={id} className="min-w-0">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <label htmlFor={`cafe-social-${id}`} className="flex items-center gap-2 text-foreground"><Icon className="h-4 w-4 text-muted-foreground" />{label}</label>
                      {saved && <a href={saved} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">Check link<ExternalLink className="h-3 w-3" /></a>}
                      {id === "whatsapp" && !links[id] && mobile && <button type="button" onClick={() => setLinks((prev) => ({ ...prev, whatsapp: mobile }))} className="text-primary hover:underline">Use {mobile}</button>}
                    </div>
                    <Input id={`cafe-social-${id}`} value={links[id] || ""} maxLength={500} autoFocus={added[added.length - 1] === id} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder={placeholder}
                      onChange={(e) => setLinks((prev) => ({ ...prev, [id]: e.target.value }))} />
                    {profile.suggested[id] && !saved
                      ? <p className="mt-1 text-xs text-muted-foreground">From your connected account. Press Save to show it.</p>
                      : hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
                  </div>
                );
              })}
            </div>
            {more.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {more.map(({ id, label, icon: Icon }) => (
                  <Button key={id} type="button" variant="outline" size="sm" onClick={() => setAdded((prev) => [...prev, id])}><Plus className="mr-1 h-3.5 w-3.5" /><Icon className="mr-1.5 h-3.5 w-3.5" />{label}</Button>
                ))}
              </div>
            )}
            {error && <p role="alert" className="text-xs font-medium text-red-400">{error}</p>}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={!dirty || saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{saving ? "Saving…" : "Save"}</Button>
              {vendorId && <Button type="button" variant="outline" asChild><a href={cafeBookingUrl(vendorId, cafeName)} target="_blank" rel="noopener noreferrer">See your page<ExternalLink className="ml-2 h-4 w-4" /></a></Button>}
            </div>
          </form>
        )}
      </CardContent>
    </Card>
    {profile && (
      <aside aria-label="Preview" className="rounded-xl border border-border bg-black p-5">
        <p className="text-xs text-muted-foreground">Preview of your page</p>
        <h3 className="mt-3 text-white">About {cafeName || "your café"}</h3>
        {about.trim() && <p className="mt-2 whitespace-pre-line text-zinc-300 [overflow-wrap:anywhere]">{about.trim()}</p>}
        {shown.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-2">
            {shown.map(({ id, label, icon: Icon }) => <li key={id} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-zinc-700 px-4 text-zinc-100"><Icon className="h-4 w-4" aria-hidden />{id === "whatsapp" ? "Chat on WhatsApp" : label}</li>)}
          </ul>
        )}
        {!about.trim() && !shown.length && <p className="mt-2 text-muted-foreground">Nothing to show yet. What you fill in appears here.</p>}
        {dirty && <p className="mt-4 text-xs text-amber-300">Press Save to put this on your page.</p>}
      </aside>
    )}
    </div>
  );
}
