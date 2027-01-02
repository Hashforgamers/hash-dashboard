"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Gamepad2, Users } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InlineSkeleton } from "@/components/ui/section-skeleton";
import { BOOKING_URL } from "@/src/config/env";
import { creditAuthHeaders } from "@/lib/credit-auth";
import { billLines, billPayments, bookingIds, bookingLabel, extraTimeEach, foodDiscount, totalLines, visitParts, visitStations, type ChargeRow } from "@/lib/transaction-bills";
import { rupeeText, type PlayerPayment } from "@/lib/split-payment";
import type { SessionPlayer } from "@/lib/session-players";
import { withPlayTimes, withRunningExtra } from "@/lib/visit-breakdown";
import { headCount } from "@/lib/player-checkout";
import { PlayerFood, PlayerPays, PlayerTimes, VisitTotal, WINDOW, WINDOW_BODY, WINDOW_MAIN, WINDOW_SIDE, useVisitBreakdown } from "./dashboard/visit-breakdown";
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
    <section className="space-y-2">
      <h3 className="flex items-center gap-1.5 text-sm font-medium text-foreground">{title}</h3>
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
  const stations = visitStations(charges || []);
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
  const visit = loadedVisit && withPlayTimes(withRunningExtra(loadedVisit), played.map((row) => row.playStart!).sort()[0],
    played.some((row) => !row.playEnd) ? null : played.map((row) => row.playEnd!).sort().at(-1));

  const total = charges ? charges.reduce((sum, row) => sum + totalOf(row), 0) : 0;
  const players = details?.players || [];
  const recordedBy = Array.from(new Set((charges || []).map((row) => row.staffName).filter(Boolean))).join(", ") || details?.created_by?.name;
  const extraEach = charges ? extraTimeEach(charges, totalOf, players.length) : 0;
  const family = charges?.find((row) => row.staffFamily)?.staffFamily;

  const payments = charges ? billPayments(charges, totalOf) : [];
  const due = payments.filter((one) => one.due).reduce((sum, one) => sum + one.amount, 0);
  const people = players.length ? players : [{ position: 1, name: first?.userName || null, phone: details?.customer?.phone || null }];
  // Running extra time is not a charge yet, but it is what they would pay if they stopped now.
  const extraNow = loadedVisit?.extra_now?.amount || 0;
  // The full breakdown, when it covers exactly what this bill does.
  const explained = visit && visit.lines.length > 0 && Math.abs(visit.total - extraNow - total) < 0.01 ? visit : null;

  const bill = charges && (
    <Section title="How the total adds up">
      {explained ? <VisitTotal visit={explained} linesOnly /> : (
        <dl className="space-y-2 text-sm tabular-nums">
          {totalLines(charges, totalOf).map((line) => (
            <div key={line.label} className="flex justify-between gap-3">
              <dt className="text-foreground">{line.label}{line.count > 1 ? ` ×${line.count}` : ""}
                {line.label === "Extra time" && extraEach > 0 && <span className="block text-xs text-muted-foreground">{money(extraEach)} for each player</span>}
              </dt><dd>{money(line.amount)}</dd>
            </div>
          ))}
        </dl>
      )}
      {!!details?.meals?.length && <p className="text-xs text-muted-foreground">Food: {details.meals.map((meal) => `${meal.quantity}× ${meal.name}`).join(", ")}</p>}
    </Section>
  );

  return (
    <Dialog open={Boolean(first)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className={WINDOW}>
        {first && charges && (
          <>
            <DialogHeader className="shrink-0 border-b border-border px-5 py-4 pr-12 text-left">
              <DialogTitle className="text-xl">{first.userName || "Walk-in customer"}</DialogTitle>
              <DialogDescription className="text-sm">
                {[ids.length ? `Booking ${bookingLabel(charges)}` : "", `${first.slotDate}, ${first.slotTime}`, details?.source_label].filter(Boolean).join(" · ")}
              </DialogDescription>
            </DialogHeader>

            <div className={WINDOW_BODY}>
              <div className={WINDOW_MAIN}>
                {ids.length > 0 && (
                  <Section title={<><Users className="h-4 w-4 text-muted-foreground" />{players.length ? headCount(players.length, visit) : "Who played"}</>}>
                    {failed ? <p className="text-sm text-muted-foreground">Player details could not be loaded. Close and open the booking to retry.</p>
                      : !details ? <InlineSkeleton className="w-40" label="Loading players" />
                      : (
                        <ul className="divide-y divide-border rounded-lg border border-border text-sm">
                          {people.map((player) => {
                            const own = visit?.players.find((one) => one.position === player.position);
                            return (
                              <li key={player.position} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_160px_150px]">
                                <span className="min-w-0">
                                  <span className={`block truncate font-medium ${player.name ? "text-foreground" : "text-muted-foreground"}`}>
                                    {player.name || `Player ${player.position}, name not added`}
                                    {player.position === 1 && <span className="ml-2 text-xs font-normal text-muted-foreground">{family ? `${family.staffName} pays` : "Main person"}</span>}
                                  </span>
                                  {player.phone && <span className="mt-0.5 block text-xs tabular-nums text-muted-foreground">{player.phone}</span>}
                                </span>
                                {own && <PlayerTimes player={own} className="order-3 sm:order-none" />}
                                {own && (
                                  <span className="flex flex-col items-end">
                                    <span className="font-medium tabular-nums text-foreground">{money(own.amount)}</span>
                                    <span className="flex flex-col items-end whitespace-nowrap"><PlayerFood player={own} />{visit && <PlayerPays player={own} visit={visit} />}</span>
                                  </span>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                  </Section>
                )}
                {stations.length > 0 && (
                  <Section title={<><Gamepad2 className="h-4 w-4 text-muted-foreground" />Played on</>}>
                    <ul className="divide-y divide-border rounded-lg border border-border text-sm">
                      {stations.map((station) => (
                        <li key={station.id} className="flex items-baseline justify-between gap-4 px-3 py-2.5">
                          <span className="min-w-0 break-words font-medium text-foreground">{station.name}</span>
                          {station.games.length ? <span className="min-w-0 break-words text-right text-foreground">{station.games.join(", ")}</span>
                            : station.picked_game ? <span className="min-w-0 break-words text-right text-foreground">{station.picked_game}<span className="block text-xs text-muted-foreground">Chosen when booking</span></span>
                            : <span className="shrink-0 text-xs text-muted-foreground">Game not recorded</span>}
                        </li>
                      ))}
                    </ul>
                  </Section>
                )}
                {(parts.length > 1 || actions) && (
                  <Section title={parts.length > 1 ? "Bookings in this visit" : ids.length ? "Booking" : "Sale"}>
                    <ul className="divide-y divide-border rounded-lg border border-border">
                      {parts.map((part) => (
                        <li key={String(part[0].id)} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                          <span className="min-w-0">
                            <span className="block font-medium text-foreground">{bookingLabel(part) || "Collected at the desk"}</span>
                            <span className="mt-0.5 block text-xs text-muted-foreground">{[billLines(part, totalOf).map((line) => line.label).join(" + "), foodDiscount(part) ? `${money(foodDiscount(part))} discount` : "", billPayments(part, totalOf).map((payment) => payment.label).join(" + ")].filter(Boolean).join(" · ")}</span>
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
              </div>

              <div className={WINDOW_SIDE}>
                {bill}
                <Section title="Payment">
                  <dl className="space-y-2 text-sm tabular-nums">
                    {payments.map((payment) => (
                      <div key={payment.label} className="flex justify-between gap-3">
                        <dt className={payment.due ? "text-amber-600 dark:text-amber-400" : "text-foreground"}>{payment.label}</dt><dd>{money(payment.amount)}</dd>
                      </div>
                    ))}
                  </dl>
                  {!payments.length && total === 0 && foodDiscount(charges) > 0 && <p className="text-sm text-foreground">Nothing to pay after the discount</p>}
                  {!!details?.player_payments?.length && (
                    <ul aria-label="Paid by" className="space-y-1 rounded-md border border-border bg-card px-2.5 py-2 text-xs tabular-nums">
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
              </div>
            </div>

            <dl className="flex shrink-0 items-baseline justify-end gap-6 border-t border-border px-5 py-3 tabular-nums">
              {due + extraNow > 0 && <div className="flex items-baseline gap-2 text-sm text-amber-600 dark:text-amber-300"><dt>Still due</dt><dd className="font-medium">{money(due + extraNow)}</dd></div>}
              <div className="flex items-baseline gap-2 font-semibold text-foreground"><dt className="text-sm">Total</dt><dd className="text-xl">{money(total + extraNow)}</dd></div>
            </dl>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
