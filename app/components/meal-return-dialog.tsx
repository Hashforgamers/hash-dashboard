"use client";

import { useEffect, useState } from "react";
import { Loader2, Minus, Plus, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { clampReturn } from "@/lib/meal-return";
import { inr } from "@/lib/meal-sale";

export type ReturnChoice = { key: number; name: string; unitPrice: number; remaining: number };

/**
 * Small "return items" dialog: pick the item (when there are several), a quantity
 * between 1 and what is left, and an optional reason. The refund shown is whole rupees.
 */
export default function MealReturnDialog({
  open, choices, refundOf, note, amountLabel = "Comes off the bill", busy, error, onClose, onConfirm,
}: {
  open: boolean;
  choices: ReturnChoice[];
  /** Whole rupees for this item and quantity. */
  refundOf: (choice: ReturnChoice, quantity: number) => number;
  note?: string;
  /** What the amount means here, e.g. "Give back" for a paid sale. */
  amountLabel?: string;
  busy?: boolean;
  error?: string;
  onClose: () => void;
  onConfirm: (choice: ReturnChoice, quantity: number, reason: string, restock: boolean) => void;
}) {
  const returnable = choices.filter((c) => c.remaining > 0);
  const [key, setKey] = useState<number | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState("");
  const [restock, setRestock] = useState(true);

  useEffect(() => {
    if (!open) return;
    setKey(returnable[0]?.key ?? null);
    setQuantity(1);
    setReason("");
    setRestock(true);
  }, [open]);

  const choice = returnable.find((c) => c.key === key) ?? returnable[0];
  const qty = choice ? clampReturn(quantity, choice.remaining) : 0;
  const refund = choice ? refundOf(choice, qty) : 0;

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) onClose(); }}>
      <DialogContent className="max-w-sm gap-3 p-5">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base"><Undo2 className="h-4 w-4" />Return items</DialogTitle>
          <DialogDescription className="text-xs">
            {note || "The amount comes off the bill and the items go back into stock."}
          </DialogDescription>
        </DialogHeader>

        {!choice ? (
          <p className="text-sm text-muted-foreground">Everything on this order has already been returned.</p>
        ) : (
          <div className="space-y-3">
            {returnable.length > 1 ? (
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Item to return">
                {returnable.map((c) => (
                  <Button key={c.key} type="button" size="sm" role="radio" aria-checked={c.key === choice.key}
                    variant={c.key === choice.key ? "default" : "outline"}
                    onClick={() => { setKey(c.key); setQuantity(1); }}>
                    {c.name} <span className="ml-1 tabular-nums opacity-70">×{c.remaining}</span>
                  </Button>
                ))}
              </div>
            ) : (
              <p className="text-sm font-medium text-foreground">{choice.name}</p>
            )}

            <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2">
              <div className="text-xs text-muted-foreground">
                <p>{inr(choice.unitPrice)} each</p>
                <p>{choice.remaining} can be returned</p>
              </div>
              <div className="flex items-center gap-1">
                <Button type="button" size="icon" variant="outline" className="h-8 w-8" aria-label="One less"
                  disabled={busy || qty <= 1} onClick={() => setQuantity(qty - 1)}><Minus className="h-3.5 w-3.5" /></Button>
                <span className="w-7 text-center text-sm font-semibold tabular-nums" aria-live="polite">{qty}</span>
                <Button type="button" size="icon" variant="outline" className="h-8 w-8" aria-label="One more"
                  disabled={busy || qty >= choice.remaining} onClick={() => setQuantity(qty + 1)}><Plus className="h-3.5 w-3.5" /></Button>
              </div>
            </div>

            <label className="block text-xs font-medium">
              Reason (optional)
              <Input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. not opened" className="mt-1 h-9" disabled={busy} />
            </label>

            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} disabled={busy}
                className="h-4 w-4 accent-[hsl(var(--primary))]" />
              Put back in stock
            </label>

            <div className="flex items-center justify-between border-t border-border pt-2 text-sm">
              <span className="text-muted-foreground">{amountLabel}</span>
              <span className="text-base font-semibold tabular-nums">{inr(refund)}</span>
            </div>
          </div>
        )}

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="button" disabled={busy || !choice} onClick={() => choice && onConfirm(choice, qty, reason.trim(), restock)}>
            {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Returning…</> : `Return ${qty || ""} · ${inr(refund)}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
