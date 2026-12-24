"use client";

import { useEffect, useState } from "react";
import { Loader2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  DESK_SPLIT_MODES, describeParts, loadDeskPayment, paysByPlayer, rosterPlayers, rupeeText, savedShares, saveDeskPayment, splitState, typedPaise,
  type DeskPayment, type SplitDraft, type SplitMode,
} from "@/lib/split-payment";
import SplitPaymentInput from "./split-payment-input";

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Correct a saved desk payment: which way it was paid, split it, or change the discount. */
export default function EditPaymentDialog({ vendorId, transactionIds, onClose, onSaved }: {
  vendorId: number | null;
  transactionIds: number[] | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [payment, setPayment] = useState<DeskPayment | null>(null);
  const [draft, setDraft] = useState<SplitDraft>({});
  const [discountText, setDiscountText] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const open = Boolean(transactionIds && vendorId);

  useEffect(() => {
    if (!vendorId || !transactionIds) return;
    let alive = true;
    setPayment(null); setError(""); setReason("");
    loadDeskPayment(vendorId, transactionIds).then((loaded) => {
      if (!alive) return;
      setPayment(loaded);
      setDiscountText(loaded.discount ? String(loaded.discount) : "");
      // "Pay at cafe" was taken at the counter, so it opens as cash.
      const amountOf = (...modes: string[]) => Math.round(loaded.payments.filter((p) => modes.includes(p.mode)).reduce((sum, p) => sum + p.amount * 100, 0)) / 100;
      const amounts: [SplitMode, number][] = [["cash", amountOf("cash", "pay_at_cafe")], ["upi", amountOf("upi")], ["card", amountOf("card")]];
      const saved = savedShares(loaded.player_payments || [], rosterPlayers(loaded.players || []), loaded.collected);
      setDraft({ ...Object.fromEntries(amounts.filter(([, amount]) => amount > 0).map(([mode, amount]) => [mode, String(amount)])),
        // Nobody's share is known yet: open on how it was paid, with By player one tap away.
        squad: saved || { byMethod: true } });
    }).catch((e) => { if (alive) setError(e instanceof Error ? e.message : "Could not load the payment."); });
    return () => { alive = false; };
  }, [vendorId, transactionIds, attempt]);

  const discountPaise = typedPaise(discountText);
  const discount = (discountPaise ?? 0) / 100;
  const collect = payment ? Math.round((payment.total - discount) * 100) / 100 : 0;
  const discountBad = discountPaise === null || (payment != null && discount >= payment.total);
  const players = rosterPlayers(payment?.players || []);
  const split = splitState(draft, collect, undefined, players);

  const changeDiscount = (text: string) => {
    setDiscountText(text);
    // One way of paying: its amount follows the discount. More than one: staff decide.
    const next = typedPaise(text);
    const used = DESK_SPLIT_MODES.filter((mode) => typedPaise(draft[mode]));
    if (payment && next !== null && used.length === 1 && !paysByPlayer(draft, players)) setDraft({ squad: draft.squad, [used[0] as SplitMode]: String(Math.max(Math.round(payment.total * 100) - next, 0) / 100) });
  };

  const save = async () => {
    if (!vendorId || !payment || !split.ok || discountBad || saving) return;
    setSaving(true); setError("");
    try {
      await saveDeskPayment(vendorId, {
        transaction_ids: payment.transaction_ids, payments: split.parts,
        discount: payment.discount_locked ? undefined : discount,
        expected_collected: payment.collected, reason: reason.trim() || undefined,
      });
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save. The payment was not changed.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !saving) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-md gap-3 overflow-y-auto p-5">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base"><Pencil className="h-4 w-4" />Edit payment</DialogTitle>
          <DialogDescription className="text-xs">
            {payment ? `${payment.customer}${payment.booking_ids.length ? ` · Booking ${payment.booking_ids.map((id) => `#${id}`).join(", ")}` : ""} · Now ${describeParts(payment.payments)}`
              : "Correct how the customer paid. The date and items stay the same."}
          </DialogDescription>
        </DialogHeader>

        {!payment && !error && <p role="status" className="flex items-center gap-2 py-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading payment…</p>}

        {payment && (
          <div className="space-y-3">
            <div className="space-y-1 text-sm tabular-nums">
              <div className="flex justify-between text-muted-foreground"><span>Bill</span><span>{rupeeText(payment.total)}</span></div>
              <label className="flex items-center justify-between gap-3 text-muted-foreground">Discount (₹)
                <Input value={discountText} inputMode="decimal" placeholder="0" aria-label="Discount" aria-invalid={discountBad}
                  disabled={saving || Boolean(payment.discount_locked)} onChange={(e) => changeDiscount(e.target.value)} className="h-8 w-28 text-right" />
              </label>
              {discountBad && <p role="alert" className="text-xs text-amber-600 dark:text-amber-400">The discount must be less than the bill.</p>}
              {payment.discount_locked && <p className="text-xs text-muted-foreground">{payment.discount_locked}</p>}
              <div className="flex justify-between border-t border-border pt-1.5 font-semibold text-foreground"><span>Collected</span><span>{rupeeText(collect)}</span></div>
            </div>
            <SplitPaymentInput total={collect} value={draft} onChange={setDraft} players={players} disabled={saving} />
            <label className="block text-xs font-medium">Reason (optional)
              <Input value={reason} maxLength={200} disabled={saving} onChange={(e) => setReason(e.target.value)} placeholder="Customer paid by UPI, not cash" className="mt-1 h-9" />
            </label>
            {payment.shift_closed && <p className="text-xs text-muted-foreground">The shift that took this payment is already closed. Reports will change, but its saved cash count will not.</p>}
            {payment.history.length > 0 && (
              <div className="border-t border-border pt-2 text-xs text-muted-foreground">
                <p className="mb-1 font-medium text-foreground">Earlier edits</p>
                <ul className="space-y-1">
                  {payment.history.map((h, i) => <li key={i}>{when(h.at)}, {h.by}: {h.from} changed to {h.to}{h.reason ? ` (${h.reason})` : ""}</li>)}
                </ul>
              </div>
            )}
          </div>
        )}

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter className="gap-2">
          <Button variant="outline" disabled={saving} onClick={onClose}>Cancel</Button>
          {!payment && error ? <Button onClick={() => setAttempt((n) => n + 1)}>Retry</Button>
            : <Button disabled={!payment || !split.ok || discountBad || saving} onClick={() => void save()}>
              {saving ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Saving…</> : "Save payment"}
            </Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
