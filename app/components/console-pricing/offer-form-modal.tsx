import { motion } from "framer-motion";
import { Check, Loader2, X } from "lucide-react";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { TimeField } from "@/app/components/time-field";
import { offerPreset, offerProblems, percentOff } from "@/lib/pricing-setup";
import { AvailableGame, OfferFormState, PricingOffer } from "./types";
import { getConsoleDisplayName } from "./utils";
import { normalizeConsoleSlug } from "../console-catalog";

interface OfferFormModalProps {
  showOfferForm: boolean;
  editingOffer: PricingOffer | null;
  offerForm: OfferFormState;
  setOfferForm: (next: OfferFormState) => void;
  availableGames: AvailableGame[];
  setShowOfferForm: (value: boolean) => void;
  onResetOfferForm: () => void;
  onSubmit: () => void;
  isCreatingOffer: boolean;
  isUpdatingOffer: boolean;
  inputSurfaceClass: string;
  selectSurfaceClass: string;
  primaryButtonClass: string;
  secondaryButtonClass: string;
}

const PRESETS = [
  ["today", "Rest of today"],
  ["weekend", "This weekend"],
  ["week", "Next 7 days"],
  ["month", "Next 30 days"],
] as const;

export function OfferFormModal({
  showOfferForm,
  editingOffer,
  offerForm,
  setOfferForm,
  availableGames,
  setShowOfferForm,
  onResetOfferForm,
  onSubmit,
  isCreatingOffer,
  isUpdatingOffer,
  inputSurfaceClass,
  primaryButtonClass,
  secondaryButtonClass,
}: OfferFormModalProps) {
  const [triedSubmit, setTriedSubmit] = useState(false);
  if (!showOfferForm) return null;

  const game = availableGames.find((g) => String(g.id) === offerForm.available_game_id);
  const base = game ? Number(game.single_slot_price || 0) : null;
  const price = Number(offerForm.offered_price);
  const problems = offerProblems(offerForm, base);
  const busy = isCreatingOffer || isUpdatingOffer;
  const close = () => {
    setShowOfferForm(false);
    onResetOfferForm();
  };
  const setPercent = (pct: number) => {
    if (base && base > 0) setOfferForm({ ...offerForm, offered_price: String(Math.max(1, Math.round(base * (1 - pct / 100)))) });
  };

  return (
    <div className="fixed inset-0 z-[30050] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={editingOffer ? "Edit offer" : "New offer"}>
      <motion.div
        initial={{ scale: 0.95, opacity: 0, y: 10 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="ui-dialog-surface w-full max-w-lg overflow-hidden rounded-lg shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="card-title">{editingOffer ? "Edit offer" : "New offer"}</h2>
            <p className="text-xs text-muted-foreground">A lower price per slot for everyone: walk-ins, the kiosk and the app. For Hash app and website bookings only, use Hash app and website offer.</p>
          </div>
          <button onClick={close} aria-label="Close" className="slot-booking-modal-close inline-flex items-center justify-center rounded-lg p-2">
            <X className="icon-md" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[70vh] overflow-y-auto">
          <div className="space-y-1.5">
            <span className="table-header-text">Device</span>
            {editingOffer ? (
              <p className="text-sm text-foreground">{getConsoleDisplayName(normalizeConsoleSlug(game?.game_name || editingOffer.console_type), undefined)} <span className="text-xs text-muted-foreground">(can’t change on a saved offer)</span></p>
            ) : (
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Device">
                {availableGames.map((g) => {
                  const active = String(g.id) === offerForm.available_game_id;
                  return (
                    <button key={g.id} type="button" role="radio" aria-checked={active}
                      onClick={() => setOfferForm({ ...offerForm, available_game_id: String(g.id) })}
                      className={`rounded-lg border px-3 py-2 text-left text-sm ${active ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}>
                      <span className="block font-medium">{getConsoleDisplayName(normalizeConsoleSlug(g.game_name), undefined)}</span>
                      <span className="block text-xs">Normal ₹{g.single_slot_price}/slot</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="offer-price" className="table-header-text">Offer price per slot</label>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-muted-foreground">₹</span>
              <Input
                id="offer-price"
                type="number"
                min={1}
                inputMode="numeric"
                placeholder="e.g. 80"
                value={offerForm.offered_price}
                onChange={(e) => setOfferForm({ ...offerForm, offered_price: e.target.value })}
                className={`${inputSurfaceClass} h-10 w-28 text-right text-base tabular-nums`}
              />
              {base != null && base > 0 && price > 0 && price <= base && (
                <span className="rounded bg-emerald-500/15 px-2 py-1 text-xs font-semibold text-emerald-300">{percentOff(base, price)}% off ₹{base}</span>
              )}
              {base != null && base > 0 && (
                <span className="flex gap-1">
                  {[10, 20, 30, 50].map((pct) => (
                    <button key={pct} type="button" onClick={() => setPercent(pct)} className="rounded border border-border px-2 py-1 text-xs text-muted-foreground hover:text-foreground">-{pct}%</button>
                  ))}
                </span>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <span className="table-header-text">When</span>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map(([key, label]) => (
                <button key={key} type="button" onClick={() => setOfferForm({ ...offerForm, ...offerPreset(key) })} className="rounded-md border border-border px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground">{label}</button>
              ))}
            </div>
            <div className="grid grid-cols-[1fr_auto] items-end gap-2">
              <label className="space-y-1 text-xs text-muted-foreground">Starts
                <Input type="date" value={offerForm.start_date} onChange={(e) => setOfferForm({ ...offerForm, start_date: e.target.value })} className={inputSurfaceClass} />
              </label>
              <TimeField aria-label="Start time" value={offerForm.start_time} onValueChange={(start_time) => setOfferForm({ ...offerForm, start_time })} className="flex" />
              <label className="space-y-1 text-xs text-muted-foreground">Ends
                <Input type="date" value={offerForm.end_date} onChange={(e) => setOfferForm({ ...offerForm, end_date: e.target.value })} className={inputSurfaceClass} />
              </label>
              <TimeField aria-label="End time" value={offerForm.end_time} onValueChange={(end_time) => setOfferForm({ ...offerForm, end_time })} className="flex" />
            </div>
            <p className="text-xs text-muted-foreground">Times are India time. Two offers for the same device can’t overlap.</p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="offer-name" className="table-header-text">Offer name</label>
            <Input id="offer-name" placeholder="e.g. Happy hours" maxLength={100} value={offerForm.offer_name} onChange={(e) => setOfferForm({ ...offerForm, offer_name: e.target.value })} className={inputSurfaceClass} />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="offer-note" className="table-header-text">Note for gamers (optional)</label>
            <Input id="offer-note" placeholder="e.g. Weekday afternoons only" maxLength={255} value={offerForm.offer_description} onChange={(e) => setOfferForm({ ...offerForm, offer_description: e.target.value })} className={inputSurfaceClass} />
          </div>

          {triedSubmit && problems.length > 0 && (
            <ul role="alert" className="list-disc space-y-0.5 rounded-md bg-amber-500/10 px-6 py-2 text-xs text-amber-200">
              {problems.map((p) => <li key={p}>{p}</li>)}
            </ul>
          )}
        </div>

        <div className="flex gap-3 border-t border-border px-5 py-4">
          <button onClick={close} className={`${secondaryButtonClass} flex-1`} disabled={busy}>Cancel</button>
          <button
            onClick={() => {
              setTriedSubmit(true);
              if (problems.length === 0) onSubmit();
            }}
            disabled={busy}
            className={`${primaryButtonClass} flex-1`}
          >
            {busy ? (
              <>
                <Loader2 className="icon-md animate-spin" />
                Saving…
              </>
            ) : (
              <>
                <Check className="icon-md" />
                {editingOffer ? "Save changes" : "Start offer"}
              </>
            )}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
