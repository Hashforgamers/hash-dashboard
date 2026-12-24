"use client";

import { useEffect, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DISCARD_REASONS, discardBill, discardReason, loadDiscard, rupeeText, type DiscardBill } from "@/lib/split-payment";

/** Owner only: take a wrong, duplicate or test bill out of Transactions and every report. */
export default function DiscardTransactionDialog({ vendorId, transactionIds, kept, onClose, onDiscarded }: {
  vendorId: number | null;
  transactionIds: number[] | null;
  /** Rupees on this bill recorded in the cafe wallet, which stay. */
  kept: number;
  onClose: () => void;
  onDiscarded: () => void;
}) {
  const [bill, setBill] = useState<DiscardBill | null>(null);
  const [choice, setChoice] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const reason = discardReason(choice, note);

  useEffect(() => {
    if (!vendorId || !transactionIds) return;
    let alive = true;
    setBill(null); setError(""); setChoice(""); setNote("");
    loadDiscard(vendorId, transactionIds).then((loaded) => { if (alive) setBill(loaded); })
      .catch((e) => { if (alive) setError(e instanceof Error ? e.message : "Could not load the transaction."); });
    return () => { alive = false; };
  }, [vendorId, transactionIds, attempt]);

  const discard = async () => {
    if (!vendorId || !bill || bill.blocked || !reason || saving) return;
    setSaving(true); setError("");
    try {
      await discardBill(vendorId, bill, reason);
      onDiscarded();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not discard. Nothing was changed.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={Boolean(transactionIds && vendorId)} onOpenChange={(next) => { if (!next && !saving) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-md gap-3 overflow-y-auto p-5">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base"><Trash2 className="h-4 w-4" />Discard transaction</DialogTitle>
          <DialogDescription className="text-xs">
            {bill ? `${bill.customer}${bill.booking_id ? ` · Booking #${bill.booking_id}` : ""}` : "Takes a wrong entry out of Transactions and every report."}
          </DialogDescription>
        </DialogHeader>

        {!bill && !error && <p role="status" className="flex items-center gap-2 py-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading transaction…</p>}

        {bill?.blocked && <p role="alert" className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-foreground">{bill.blocked}</p>}

        {bill && !bill.blocked && (
          <div className="space-y-3">
            <div className="flex justify-between border-b border-border pb-2 text-sm font-semibold tabular-nums text-foreground"><span>Comes out of reports</span><span>{rupeeText(bill.amount)}</span></div>
            <fieldset disabled={saving}>
              <legend className="mb-1.5 text-xs font-medium">Reason</legend>
              <div role="radiogroup" aria-label="Reason" className="flex flex-wrap gap-2">
                {DISCARD_REASONS.map((option) => (
                  <Button key={option} type="button" size="sm" role="radio" aria-checked={choice === option} variant={choice === option ? "secondary" : "outline"}
                    className={`h-8 text-xs ${choice === option ? "ring-1 ring-ring" : ""}`} onClick={() => setChoice(option)}>{option}</Button>
                ))}
              </div>
            </fieldset>
            <label className="block text-xs font-medium">{choice === "Other" ? "What happened" : "Note (optional)"}
              <Input value={note} maxLength={150} disabled={saving} onChange={(e) => setNote(e.target.value)} placeholder="Add details for your records" className="mt-1 h-9" />
            </label>
            <ul className="space-y-1 text-xs text-muted-foreground">
              <li>This removes the whole bill. Your name, the reason and a copy stay in the Discarded tab.</li>
              {bill.notes.map((line) => <li key={line}>{line}</li>)}
              {kept !== 0 && <li>{rupeeText(kept)} recorded in the cafe wallet stays, because wallet records can&apos;t be removed.</li>}
            </ul>
          </div>
        )}

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter className="gap-2">
          <Button variant="outline" disabled={saving} onClick={onClose}>{bill?.blocked ? "Close" : "Cancel"}</Button>
          {!bill && error ? <Button onClick={() => setAttempt((n) => n + 1)}>Retry</Button>
            : !bill?.blocked && <Button variant="destructive" disabled={!bill || !reason || saving} onClick={() => void discard()}>
              {saving ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Discarding…</> : "Discard transaction"}
            </Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
