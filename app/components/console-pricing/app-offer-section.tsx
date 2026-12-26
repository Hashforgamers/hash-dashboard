"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Smartphone } from "lucide-react";
import { SectionSkeleton } from "@/components/ui/section-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TimeField } from "@/app/components/time-field";
import { useActionFeedback } from "@/app/hooks/use-action-feedback";
import { useTimeFormat } from "@/app/hooks/useTimeFormat";
import { creditAuthHeaders } from "@/lib/credit-auth";
import { apiErrorText, appOfferPrice, appOfferProblems, offerPreset } from "@/lib/pricing-setup";
import { BOOKING_URL } from "@/src/config/env";
import { normalizeConsoleSlug } from "../console-catalog";
import { getConsoleDisplayName } from "./utils";

interface AppOffer {
  id: number;
  name: string;
  percent_off: number;
  status: "running" | "scheduled";
  starts_at: string;
  ends_at: string;
}

interface Device {
  game_id: number;
  device: string;
  price: number;
}

const newForm = () => ({ name: "Hash offer", percent_off: "30", ...offerPreset("week") });

/** A percentage off for bookings made in the Hash app or on hashforgamers.com; walk-in and kiosk prices stay the same. */
export function AppOfferSection({ vendorId }: { vendorId: number }) {
  const { reportError, clearError, confirmAction, feedback } = useActionFeedback();
  const { time: showClock } = useTimeFormat();
  const [offers, setOffers] = useState<AppOffer[] | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState<ReturnType<typeof newForm> | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const url = `${BOOKING_URL}/api/vendor/${vendorId}/app-offers`;

  const load = useCallback(async () => {
    try {
      const response = await fetch(url, { headers: creditAuthHeaders() });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiErrorText(data, "Could not load Hash offers."));
      setOffers(data.offers);
      setDevices(data.devices);
      setLoadError("");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load Hash offers.");
    }
  }, [url]);

  useEffect(() => {
    setOffers(null);
    void load();
  }, [load]);

  const send = async (path: string, init: RequestInit, fallback: string) => {
    setBusy(true);
    clearError();
    try {
      const response = await fetch(path, { ...init, headers: creditAuthHeaders() });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiErrorText(data, fallback));
      await load();
      return true;
    } catch (error) {
      reportError(error instanceof Error ? error.message : fallback);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const create = async () => {
    if (!form) return;
    const found = appOfferProblems(form);
    setProblems(found);
    if (found.length) return;
    const saved = await send(url, {
      method: "POST",
      body: JSON.stringify({
        name: form.name.trim(),
        percent_off: Number(form.percent_off),
        starts_at: `${form.start_date}T${form.start_time}`,
        ends_at: `${form.end_date}T${form.end_time}`,
      }),
    }, "Could not start the offer.");
    if (saved) setForm(null);
  };

  const end = async (offer: AppOffer) => {
    const yes = await confirmAction({
      title: `End "${offer.name}"?`,
      description: "New app bookings pay the normal price. Bookings already made keep their price.",
      action: "End offer",
    });
    if (yes) await send(`${url}/${offer.id}`, { method: "DELETE" }, "Could not end the offer.");
  };

  const when = (value: string) => {
    const [day, clock] = value.split("T");
    return `${new Date(`${day}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}, ${showClock(clock)}`;
  };
  const percent = form ? Number(form.percent_off) : 0;

  return (
    <section aria-label="Hash app and website offer" className="gaming-panel shrink-0 space-y-3 rounded-lg p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <Smartphone className="icon-md mt-0.5 shrink-0 text-primary" />
          <div>
            <h2 className="section-title">Hash app and website offer</h2>
            <p className="text-xs text-muted-foreground">Money off for bookings made in the Hash app or on hashforgamers.com, on every device. Walk-in and kiosk prices stay the same.</p>
          </div>
        </div>
        {offers && !form && <Button onClick={() => { setProblems([]); setForm(newForm()); }}>New Hash offer</Button>}
      </div>
      {feedback}

      {loadError ? (
        <p role="alert" className="text-sm text-amber-200">{loadError} <button type="button" className="underline" onClick={() => void load()}>Try again</button></p>
      ) : offers === null ? (
        <SectionSkeleton rows={1} label="Loading app offers" />
      ) : (
        offers.map((offer) => (
          <div key={offer.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border px-3 py-2">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                {offer.percent_off}% off · {offer.name}
                <Badge variant={offer.status === "running" ? "success" : "secondary"}>{offer.status === "running" ? "Live now" : "Starts later"}</Badge>
              </p>
              <p className="text-xs text-muted-foreground">{when(offer.starts_at)} to {when(offer.ends_at)}</p>
            </div>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void end(offer)}>End offer</Button>
          </div>
        ))
      )}

      {form && (
        <form className="space-y-3 border-t border-border pt-3" onSubmit={(event) => { event.preventDefault(); void create(); }}>
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1 text-xs text-muted-foreground">Percent off
              <Input type="number" min={1} max={90} inputMode="numeric" value={form.percent_off} onChange={(e) => setForm({ ...form, percent_off: e.target.value })} className="w-24" />
            </label>
            <label className="min-w-48 flex-1 space-y-1 text-xs text-muted-foreground">Offer name
              <Input maxLength={60} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1 text-xs text-muted-foreground">Starts
              <Input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
            </label>
            <TimeField aria-label="Start time" value={form.start_time} onValueChange={(start_time) => setForm({ ...form, start_time })} className="flex" />
            <label className="space-y-1 text-xs text-muted-foreground">Ends
              <Input type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
            </label>
            <TimeField aria-label="End time" value={form.end_time} onValueChange={(end_time) => setForm({ ...form, end_time })} className="flex" />
          </div>
          <p className="text-xs text-muted-foreground">Times are India time and mean when the gamer plays: a slot gets the offer if all of it is before the end time.</p>
          {percent >= 1 && percent <= 90 && devices.length > 0 && (
            <ul aria-label="Prices in the app and on the website" className="flex flex-wrap gap-2">
              {devices.map((device) => (
                <li key={device.game_id} className="rounded-md bg-muted px-2 py-1 text-xs text-foreground">
                  {getConsoleDisplayName(normalizeConsoleSlug(device.device), undefined)}: <s className="text-muted-foreground">₹{device.price}</s> ₹{appOfferPrice(device.price, percent)}
                </li>
              ))}
            </ul>
          )}
          {problems.length > 0 && (
            <ul role="alert" className="list-disc space-y-0.5 rounded-md bg-amber-500/10 px-6 py-2 text-xs text-amber-200">
              {problems.map((problem) => <li key={problem}>{problem}</li>)}
            </ul>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={() => setForm(null)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy && <Loader2 className="icon-md animate-spin" />}Start offer</Button>
          </div>
        </form>
      )}
    </section>
  );
}
