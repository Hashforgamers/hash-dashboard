"use client";

import { useEffect, useMemo, useState } from "react";
import { Camera, Clock, Copy, ExternalLink, Gamepad2, IndianRupee, Loader2, Mail, MapPin, Phone, Plus, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { badgeVariants } from "@/components/ui/badge";
import { useDashboardData } from "@/app/context/DashboardDataContext";
import { useApiClient } from "@/app/hooks/useApiClient";
import { useTimeFormat } from "@/app/hooks/useTimeFormat";
import { normalizeConsoleSlug } from "@/app/components/console-catalog";
import { getConsoleDisplayName } from "@/app/components/console-pricing/utils";
import { CafeShareDialog } from "@/app/components/cafe-share-dialog";
import { SHARE_SOURCE, cafeBookingUrl } from "@/lib/booking-poster";
import { type HoursRow, indiaNow, openStatus, priceFrom, slotMinutes, stationSummary, weeklyHours } from "@/lib/cafe-profile";
import { DASHBOARD_URL } from "@/src/config/env";
import { originalPhoto, photo } from "@/lib/photo";

const TODO = "inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-3 text-xs font-medium text-foreground hover:bg-primary/20";

interface Props {
  vendorId: number | string | null;
  profile: { name?: string; email?: string };
  business: { phone?: string; address?: string; latitude?: unknown; longitude?: unknown };
  hours: HoursRow[];
  stations: string;
  /** Shown in the circle; Hash's own logo until the cafe uploads one. */
  logo: string;
  hasLogo: boolean;
  photos: string[];
  /** Null until it is loaded: the checklist then leaves it out. */
  publicProfile: { about: string; social_links: Record<string, string> } | null;
  uploading: boolean;
  uploadMessage: string | null;
  onUpload: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onOpenSection: (section: string) => void;
}

/** "6 PC, 2 PlayStation" for this cafe, from the stations the dashboard already loads. */
export function useCafeStations(vendorId: number | string | null): string {
  const { consoles, refreshConsoles, vendorId: loadedVendorId } = useDashboardData();
  useEffect(() => { void refreshConsoles(); }, [refreshConsoles]);
  return useMemo(() => {
    if (String(loadedVendorId) !== String(vendorId)) return "";
    return stationSummary(consoles.map((c) => {
      const slug = normalizeConsoleSlug(String(c?.type || ""));
      return slug ? getConsoleDisplayName(slug) : "";
    }));
  }, [consoles, loadedVendorId, vendorId]);
}

export function CafeProfileCard({ vendorId, profile, business, hours, stations, logo, hasLogo, photos, publicProfile, uploading, uploadMessage, onUpload, onOpenSection }: Props) {
  const api = useApiClient();
  const { format } = useTimeFormat();
  const [prices, setPrices] = useState<Record<string, unknown>>({});
  const [now, setNow] = useState(() => indiaNow());
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(indiaNow()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    setPrices({});
    if (!vendorId) return;
    let cancelled = false;
    api.get<Record<string, unknown>>(`${DASHBOARD_URL}/api/vendor/${vendorId}/console-pricing`, { timeoutMs: 10_000, retries: 1 })
      .then((res) => { if (!cancelled && res && typeof res === "object") setPrices(res); })
      .catch(() => { /* no prices set yet: the card leaves the row out */ });
    return () => { cancelled = true; };
  }, [api, vendorId]);

  const name = profile.name || "Your café";
  const address = String(business.address || "").trim();
  const status = openStatus(hours, now, format);
  const price = priceFrom(Object.values(prices).map(Number), slotMinutes(hours));

  const link = vendorId ? cafeBookingUrl(vendorId, profile.name) : "";
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(cafeBookingUrl(vendorId!, profile.name, SHARE_SOURCE));
      toast.success("Booking link copied");
    } catch {
      toast.error("Could not copy the link.");
    }
  };

  const missing = [
    !hasLogo && { label: "Add your logo", section: null },
    !photos.length && { label: "Add café photos", section: "Cafe Gallery" },
    !status && { label: "Set opening hours", section: "Operating Hours" },
    !business.phone && { label: "Add a phone number", section: "Business Details" },
    !address && { label: "Add your address", section: "Business Details" },
    !(Number(business.latitude) && Number(business.longitude)) && { label: "Pin your location", section: "Business Details" },
    publicProfile && !Object.keys(publicProfile.social_links).length && { label: "Add your social accounts", section: "About & Social Accounts" },
    publicProfile && !publicProfile.about && { label: "Say something about your café", section: "About & Social Accounts" },
  ].filter(Boolean) as { label: string; section: string | null }[];
  const steps = publicProfile ? 8 : 6;

  const rows = [
    { icon: Clock, text: weeklyHours(hours, format), label: "Opening hours" },
    { icon: Gamepad2, text: stations, label: "Stations" },
    { icon: IndianRupee, text: price, label: "Price" },
    { icon: MapPin, text: address, label: "Address" },
    { icon: Phone, text: business.phone || "", label: "Phone" },
    { icon: Mail, text: profile.email || "", label: "Email" },
  ].filter((row) => row.text);

  return (
    <Card className="account-panel overflow-hidden">
      <CardContent className="space-y-4">
        {uploadMessage && (
          <p role="status" className={`rounded-lg border px-3 py-2 text-center text-xs ${uploadMessage.includes("successfully") ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200" : "border-red-400/40 bg-red-500/15 text-red-200"}`}>{uploadMessage}</p>
        )}

        <div className="flex flex-col gap-4 md:flex-row md:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <div className="relative h-16 w-16 shrink-0">
              <img src={photo(logo, 240)} onError={originalPhoto(logo)} alt={`${name} logo`} className="h-full w-full rounded-full border border-border bg-background object-cover" />
              {uploading && <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50"><Loader2 className="h-6 w-6 animate-spin text-white" /></div>}
              <label htmlFor="profile-image-upload" title="Change logo" className="absolute -bottom-1 -right-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 border-background bg-primary text-primary-foreground focus-within:ring-2 focus-within:ring-ring">
                <input id="profile-image-upload" type="file" className="sr-only" accept="image/*" aria-label="Change logo" onChange={onUpload} disabled={uploading} />
                <Camera className="h-3.5 w-3.5" />
              </label>
            </div>
            <div className="min-w-0">
              <h3 className="break-words text-base font-semibold text-foreground">{name}</h3>
              {status && (
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className={badgeVariants({ variant: status.open ? "success" : "neutral" })}>{status.label}</span>
                  <span className="text-xs text-muted-foreground">{status.detail}</span>
                </div>
              )}
            </div>
          </div>
          {vendorId && (
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => setSharing(true)}><Share2 className="mr-2 h-4 w-4" />Share café</Button>
              <Button type="button" variant="outline" asChild><a href={link} target="_blank" rel="noopener noreferrer">See your page<ExternalLink className="ml-2 h-4 w-4" /></a></Button>
              <Button type="button" variant="outline" size="icon" onClick={copyLink} aria-label="Copy booking link" title="Copy booking link"><Copy className="h-4 w-4" /></Button>
            </div>
          )}
        </div>

        {rows.length > 0 && (
          <ul className="grid gap-x-6 gap-y-2 border-t border-border pt-4 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map(({ icon: Icon, text, label }) => (
              <li key={label} className="flex min-w-0 items-start gap-2 text-xs text-foreground">
                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="sr-only">{label}:</span>
                <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]" title={text}>{text}</span>
              </li>
            ))}
          </ul>
        )}

        {missing.length > 0 && (
          <div className="border-t border-border pt-4">
            <div className="flex justify-between gap-2 text-xs"><span className="font-medium text-foreground">Finish setting up your page</span><span className="text-muted-foreground">{steps - missing.length} of {steps} done</span></div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${((steps - missing.length) / steps) * 100}%` }} /></div>
            <div className="mt-3 flex flex-wrap gap-2">
              {missing.map(({ label, section }) => section
                ? <button key={label} type="button" onClick={() => onOpenSection(section)} className={TODO}><Plus className="h-3.5 w-3.5" />{label}</button>
                : <label key={label} htmlFor="profile-image-upload" className={`${TODO} cursor-pointer`}><Plus className="h-3.5 w-3.5" />{label}</label>)}
            </div>
          </div>
        )}
      </CardContent>

      {vendorId && (
        <CafeShareDialog
          open={sharing}
          onOpenChange={setSharing}
          cafeId={vendorId}
          facts={{ name, address, stations, price, hours: weeklyHours(hours) }}
          logoUrl={hasLogo ? logo : null}
          photoUrl={photos[0]}
        />
      )}
    </Card>
  );
}
