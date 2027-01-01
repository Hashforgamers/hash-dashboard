"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Users } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InlineSkeleton } from "@/components/ui/section-skeleton";
import { BOOKING_URL } from "@/src/config/env";
import { creditAuthHeaders } from "@/lib/credit-auth";
import { billLines, billPayments, bookingIds, bookingLabel, extraTimeEach, visitParts, type ChargeRow } from "@/lib/transaction-bills";
import { rupeeText, type PlayerPayment } from "@/lib/split-payment";
import type { SessionPlayer } from "@/lib/session-players";
import { withPlayTimes } from "@/lib/visit-breakdown";
import { PlayerFood, PlayerTimes, useVisitBreakdown } from "./dashboard/visit-breakdown";
import type { StaffFamilyCharge } from "@/lib/staff-family";

type Details = {
  source_label?: string;
  created_by?: { name: string } | null;
  customer?: { phone?: string };
  meals?: { name: string; quantity: number; total: number }[];
  players?: SessionPlayer[];
  squad_players?: number;
  player_payments?: PlayerPayment[];
};

const money = (value: number) => `${value < 0 ? "− " : ""}${rupeeText(Math.abs(value))}`;

/** Bookings of one visit share their players; food and who paid what add up. */
function visitDetails(loaded: Details[]): Details {
  const paid = new Map<string, PlayerPayment>();
  for (const payment of loaded.flatMap((one) => one.player_payments || [])) {
    const key = `${payment.player}-${payment.mode}`, before = paid.get(key);
    paid.set(key, before ? { ...before, amount: Math.round((before.amount + payment.amount) * 100) / 100 } : payment);
  }
  const fullest = loaded.reduce((most, one) => ((one.players?.length || 0) > (most.players?.length || 0) ? one : most), loaded[0]);
  return { ...loaded[0], players: fullest.players, squad_players: fullest.squad_players, meals: loaded.flatMap((one) => one.meals || []), player_payments: Array.from(paid.values()) };
}

function Section({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-1.5 border-t border-border pt-3">
      <h3 className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

/** One visit in full, with every booking that was part of it: what it was for, how it was paid and everyone who came along. */
export default function BookingBillDialog<T extends ChargeRow & { staffFamily?: StaffFamilyCharge | null }>({ vendorId, charges, totalOf, actions, onClose }: {
  vendorId: number | null;
  /** Every charge of the visit on that day; null keeps the dialog closed. */
  charges: T[] | null;
  totalOf: (row: T) => number;
  /** Buttons for one booking of the visit. */
  actions?: (charges: T[]) => ReactNode;
  onClose: () => void;
}) {
  const first = charges?.[0];
  const ids = charges ? bookingIds(charges) : [];
  const bookingKey = ids.join(",");
  const parts = charges ? visitParts(charges) : [];
  const [details, setDetails] = useState<Details | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setDetails(null); setFailed(false);
    if (!vendorId || !bookingKey) return;
    const abort = new AbortController();
    const load = (id: string) => fetch(`${BOOKING_URL}/api/vendor/${vendorId}/bookings/${id}/details`, { headers: creditAuthHeaders(), cache: "no-store", signal: abort.signal })
      .then((response) => response.json().then((data) => { if (!response.ok || !data?.booking) throw new Error("no details"); return data.booking as Details; }));
    Promise.all(bookingKey.split(",").map(load))
      .then((loaded) => { if (!abort.signal.aborted) setDetails(visitDetails(loaded)); })
      .catch(() => { if (!abort.signal.aborted) setFailed(true); });
    return () => abort.abort();
  }, [vendorId, bookingKey]);

  const loadedVisit = useVisitBreakdown(vendorId, ids, charges?.length);
  const played = (charges || []).filter((row) => row.playStart);
  const visit = loadedVisit && withPlayTimes(loadedVisit, played.map((row) => row.playStart!).sort()[0],
    played.some((row) => !row.playEnd) ? null : played.map((row) => row.playEnd!).sort().at(-1));

  const total = charges ? charges.reduce((sum, row) => sum + totalOf(row), 0) : 0;
  const players = details?.players || [];
  const recordedBy = Array.from(new Set((charges || []).map((row) => row.staffName).filter(Boolean))).join(", ") || details?.created_by?.name;
  const extraEach = charges ? extraTimeEach(charges, totalOf, players.length) : 0;
  const family = charges?.find((row) => row.staffFamily)?.staffFamily;

  return (
    <Dialog open={Boolean(first)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-md gap-3 overflow-y-auto p-5">
        {first && charges && (
          <>
            <DialogHeader className="text-left">
              <DialogTitle className="text-base">{first.userName || "Walk-in customer"}</DialogTitle>
              <DialogDescription className="text-xs">
                {[ids.length ? `Booking ${bookingLabel(charges)}` : "", `${first.slotDate}, ${first.slotTime}`, details?.source_label].filter(Boolean).join(" · ")}
              </DialogDescription>
            </DialogHeader>

            {ids.length > 0 && (
              <Section title={<><Users className="h-3.5 w-3.5" />Who played{players.length ? ` (${players.length})` : ""}</>}>
                {failed ? <p className="text-sm text-muted-foreground">Player details could not be loaded. Close and open the booking to retry.</p>
                  : !details ? <InlineSkeleton className="w-40" label="Loading players" />
                  : (
                    <ul className="divide-y divide-border rounded-lg border border-border text-sm">
                      {(players.length ? players : [{ position: 1, name: first.userName, phone: details.customer?.phone || null }]).map((player) => {
                        const own = visit?.players.find((one) => one.position === player.position);
                        return (
                          <li key={player.position} className="flex items-center justify-between gap-3 px-3 py-2">
                            <span className="min-w-0">
                              <span className={`block truncate font-medium ${player.name ? "text-foreground" : "text-muted-foreground"}`}>
                                {player.name || `Player ${player.position}, name not added`}
                                {player.position === 1 && <span className="ml-2 text-xs font-normal text-muted-foreground">{family ? `${family.staffName} pays` : details.player_payments?.length ? "Main person" : "Main person, pays"}</span>}
                              </span>
                              {own && player.phone && <span className="mt-0.5 block text-xs tabular-nums text-muted-foreground">{player.phone}</span>}
                            </span>
                            {own ? (
                              <span className="flex shrink-0 flex-col items-end">
                                <span className="flex items-baseline gap-1.5 font-medium tabular-nums text-foreground"><PlayerFood player={own} />{money(own.amount)}</span>
                                <PlayerTimes player={own} className="mt-0.5" />
                              </span>
                            ) : player.phone && <span className="shrink-0 tabular-nums text-muted-foreground">{player.phone}</span>}
                          </li>
                        );
                      })}
                    </ul>
                  )}
              </Section>
            )}

            <Section title="Bill">
              <dl className="space-y-1 text-sm tabular-nums">
                {billLines(charges, totalOf).map((line) => (
                  <div key={line.label} className="flex justify-between gap-3">
                    <dt className="text-foreground">{line.label}{line.count > 1 ? ` ×${line.count}` : ""}
                      {line.label === "Extra time" && extraEach > 0 && <span className="block text-xs text-muted-foreground">{money(extraEach)} for each player</span>}
                    </dt><dd>{money(line.amount)}</dd>
                  </div>
                ))}
                <div className="flex justify-between gap-3 border-t border-border pt-1.5 font-semibold text-foreground"><dt>Total</dt><dd>{money(total)}</dd></div>
              </dl>
              {!!details?.meals?.length && <p className="text-xs text-muted-foreground">Food: {details.meals.map((meal) => `${meal.quantity}× ${meal.name}`).join(", ")}</p>}
            </Section>

            <Section title="Payment">
              <dl className="space-y-1 text-sm tabular-nums">
                {billPayments(charges, totalOf).map((payment) => (
                  <div key={payment.label} className="flex justify-between gap-3">
                    <dt className={payment.due ? "text-amber-600 dark:text-amber-400" : "text-foreground"}>{payment.label}</dt><dd>{money(payment.amount)}</dd>
                  </div>
                ))}
              </dl>
              {!!details?.player_payments?.length && (
                <ul aria-label="Paid by" className="space-y-1 rounded-md border border-border bg-muted/20 px-2.5 py-2 text-xs tabular-nums">
                  {details.player_payments.map((paid) => (
                    <li key={`${paid.player}-${paid.mode}`} className="flex justify-between gap-3">
                      <span className="min-w-0 truncate text-foreground">{paid.name}</span>
                      <span className="shrink-0 text-muted-foreground">{paid.label} <span className="text-foreground">{money(paid.amount)}</span></span>
                    </li>
                  ))}
                </ul>
              )}
              {recordedBy && <p className="text-xs text-muted-foreground">Recorded by {recordedBy}</p>}
            </Section>
            {actions && parts.length === 1 && <div className="flex justify-end gap-2 border-t border-border pt-3 empty:hidden">{actions(charges)}</div>}
            {parts.length > 1 && (
              <Section title="Bookings in this visit">
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {parts.map((part) => (
                    <li key={String(part[0].id)} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                      <span className="min-w-0">
                        <span className="block font-medium text-foreground">{bookingLabel(part) || "Collected at the desk"}</span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">{billLines(part, totalOf).map((line) => line.label).join(" + ")} · {billPayments(part, totalOf).map((payment) => payment.label).join(" + ")}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-3">
                        <span className="tabular-nums">{money(part.reduce((sum, row) => sum + totalOf(row), 0))}</span>
                        {actions && <span className="flex gap-2 empty:hidden">{actions(part)}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
