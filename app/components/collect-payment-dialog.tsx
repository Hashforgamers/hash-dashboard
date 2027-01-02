"use client";

import { useEffect, useState } from "react";
import { IndianRupee, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DESK_SPLIT_MODES, SPLIT_LABELS, collectBill, loadUnpaidBill, rupeeText, splitState, typedPaise, type SplitDraft, type SplitMode, type UnpaidBill } from "@/lib/split-payment";
import SplitPaymentInput from "./split-payment-input";

/** Take the money for a bill that is still unpaid: cash, UPI, card or a mix, with an optional discount. */
export default function CollectPaymentDialog({ target, onClose, onCollected }: {
  target: { bookingId: number; customer: string } | null;
  onClose: () => void;
  onCollected: () => void;
}) {
  const [bill, setBill] = useState<UnpaidBill | null>(null);
  const [way, setWay] = useState<SplitMode | "split">("cash");
  const [draft, setDraft] = useState<SplitDraft>({});
  const [discountText, setDiscountText] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const bookingId = target?.bookingId;

  useEffect(() => {
    if (!bookingId) return;
    let alive = true;
    setBill(null); setError(""); setWay("cash"); setDraft({}); setDiscountText("");
    loadUnpaidBill(bookingId).then((loaded) => { if (alive) setBill(loaded); })
      .catch((e) => { if (alive) setError(e instanceof Error ? e.message : "Could not load what is due."); });
    return () => { alive = false; };
  }, [bookingId, attempt]);

  const discountPaise = typedPaise(discountText);
  const discount = (discountPaise ?? 0) / 100;
  const discountBad = discountPaise === null || (bill != null && bill.due > 0 && discount >= bill.due);
  const collect = bill ? Math.round((bill.due - discount) * 100) / 100 : 0;
  const split = splitState(way === "split" ? draft : { [way]: String(collect) }, collect);
  const ready = Boolean(bill && bill.due > 0 && !discountBad && split.ok);

  const save = async () => {
    if (!bill || !ready || saving) return;
    setSaving(true); setError("");
    try {
      await collectBill(bill, split.parts, discount);
      onCollected();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save. Nothing was collected.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={Boolean(target)} onOpenChange={(next) => { if (!next && !saving) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-md gap-3 overflow-y-auto p-5">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base"><IndianRupee className="h-4 w-4" />Collect payment</DialogTitle>
          <DialogDescription className="text-xs">{target ? `${target.customer} · Booking #${target.bookingId}` : ""}</DialogDescription>
        </DialogHeader>

        {!bill && !error && <p role="status" className="flex items-center gap-2 py-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading bill…</p>}
        {bill && bill.due <= 0 && <p className="py-2 text-sm text-muted-foreground">Nothing is due on this booking any more.</p>}

        {bill && bill.due > 0 && (
          <div className="space-y-3">
            <div className="space-y-1 text-sm tabular-nums">
              <div className="flex justify-between text-muted-foreground"><span>Due</span><span>{rupeeText(bill.due)}</span></div>
              <label className="flex items-center justify-between gap-3 text-muted-foreground">Discount (₹)
                <Input value={discountText} inputMode="decimal" placeholder="0" aria-label="Discount" aria-invalid={discountBad}
                  disabled={saving} onChange={(e) => setDiscountText(e.target.value)} className="h-8 w-28 text-right" />
              </label>
              {discountBad && <p role="alert" className="text-xs text-amber-600 dark:text-amber-400">The discount must be less than the bill.</p>}
              <div className="flex justify-between border-t border-border pt-1.5 font-semibold text-foreground"><span>To collect</span><span>{rupeeText(Math.max(collect, 0))}</span></div>
            </div>
            <div role="radiogroup" aria-label="Paid by" className="grid grid-cols-4 gap-2">
              {[...DESK_SPLIT_MODES, "split" as const].map((option) => (
                <Button key={option} type="button" role="radio" aria-checked={way === option} size="sm" variant={way === option ? "default" : "outline"}
                  disabled={saving} onClick={() => setWay(option)}>{option === "split" ? "Split" : SPLIT_LABELS[option]}</Button>
              ))}
            </div>
            {way === "split" && <SplitPaymentInput total={collect} value={draft} onChange={setDraft} disabled={saving} />}
          </div>
        )}

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter className="gap-2">
          <Button variant="outline" disabled={saving} onClick={onClose}>{bill && bill.due <= 0 ? "Close" : "Cancel"}</Button>
          {!bill && error ? <Button onClick={() => setAttempt((n) => n + 1)}>Retry</Button>
            : !(bill && bill.due <= 0) && <Button disabled={!ready || saving} onClick={() => void save()}>
              {saving ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Saving…</> : `Collected ${rupeeText(Math.max(collect, 0))}`}
            </Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
