"use client";

import { useEffect, useState } from "react";
import { Loader2, SearchIcon, Undo2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SectionSkeleton } from "@/components/ui/section-skeleton";
import { discardedCharges, loadDiscarded, restoreDiscarded, rupeeText, type DiscardedEntry, type DiscardedPage } from "@/lib/split-payment";
import { billLines, billPayments } from "@/lib/transaction-bills";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "-");
const money = (value: number) => `${value < 0 ? "− " : ""}${rupeeText(Math.abs(value))}`;

const nameOf = (entry: DiscardedEntry) => `${entry.customer || "Walk-in customer"}${entry.booking_id ? ` · #${entry.booking_id}` : ""}`;
const onCredit = (entry: DiscardedEntry) => entry.charges.some((c) => c.mode === "monthly_credit" || c.use_case === "monthly_credit");

function describe(entry: DiscardedEntry) {
  const charges = discardedCharges(entry), amountOf = (row: { amount: number }) => row.amount;
  return {
    what: billLines(charges, amountOf).map((line) => line.label).join(" + ") || "-",
    food: entry.items.map((item) => `${item.quantity}× ${item.name}`).join(", "),
    paid: billPayments(charges, amountOf).map((p) => `${p.label} ${money(p.amount)}`),
  };
}

/** Owner only: every bill taken out of Transactions, with who did it and why. */
export default function DiscardedEntries({ vendorId, onRestored }: { vendorId: number; onRestored: () => void }) {
  const [text, setText] = useState("");
  const [query, setQuery] = useState({ search: "", page: 1 });
  const [data, setData] = useState<DiscardedPage | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [chosen, setChosen] = useState<DiscardedEntry | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState("");
  const [done, setDone] = useState("");

  const choose = (entry: DiscardedEntry) => { setFailed(""); setDone(""); setChosen(entry); };
  const restore = async () => {
    if (!chosen || saving) return;
    setSaving(true); setFailed("");
    try {
      await restoreDiscarded(vendorId, chosen.id);
      setDone(`${nameOf(chosen)}, ${money(chosen.amount)}, is back in Transactions.`);
      setChosen(null);
      // The last entry of a page leaves that page empty.
      setQuery((now) => ({ ...now, page: data?.items.length === 1 ? Math.max(1, now.page - 1) : now.page }));
      onRestored();
    } catch (e) {
      setFailed(e instanceof Error ? e.message : "Could not add it back. Please retry.");
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => setQuery((now) => (now.search === text.trim() ? now : { search: text.trim(), page: 1 })), 300);
    return () => clearTimeout(timer);
  }, [text]);

  useEffect(() => {
    const abort = new AbortController();
    setError("");
    loadDiscarded(vendorId, query.page, query.search, abort.signal).then((loaded) => { if (!abort.signal.aborted) setData(loaded); })
      .catch((e) => { if (!abort.signal.aborted) setError(e instanceof Error ? e.message : "Could not load the discarded entries."); });
    return () => abort.abort();
  }, [vendorId, query, attempt]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;
  const items = data?.items || [];
  return (
    <section aria-label="Discarded entries" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Entries you took out of Transactions and reports.{data && data.total > 0 && <> <b className="font-semibold tabular-nums text-foreground">{data.total} {data.total === 1 ? "entry" : "entries"} · {money(data.total_amount)}</b></>}
        </p>
        <div className="relative w-full sm:w-72">
          <SearchIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search name, booking or reason" aria-label="Search discarded entries" className="h-9 pl-9" />
        </div>
      </div>

      {error && (
        <div role="alert" className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-foreground">
          <span>{error}</span><Button size="sm" variant="outline" onClick={() => setAttempt((n) => n + 1)}>Retry</Button>
        </div>
      )}
      {done && <p role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-foreground">{done}</p>}
      {!data && !error && <SectionSkeleton variant="table" rows={6} label="Loading discarded entries" />}
      {data && items.length === 0 && (
        <p className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">
          {query.search ? "No discarded entry matches this search." : "Nothing has been discarded. Entries you discard from a bill will be listed here."}
        </p>
      )}

      {items.length > 0 && (
        <>
          <ul className="space-y-2 md:hidden">
            {items.map((entry) => { const bill = describe(entry); return (
              <li key={entry.id} className="space-y-1.5 rounded-lg border border-border bg-card p-3 text-sm">
                <div className="flex justify-between gap-3 font-semibold text-foreground"><span className="min-w-0 truncate">{nameOf(entry)}</span><span className="shrink-0 tabular-nums">{money(entry.amount)}</span></div>
                <p className="text-foreground">{entry.reason || "-"}</p>
                <p className="text-xs text-muted-foreground">{bill.what}{bill.food ? ` · ${bill.food}` : ""}{bill.paid.length ? ` · ${bill.paid.join(" + ")}` : ""}</p>
                <p className="text-xs text-muted-foreground">Entered {when(entry.taken_at)}{entry.staff ? ` by ${entry.staff}` : ""}</p>
                <p className="text-xs text-muted-foreground">Discarded {when(entry.discarded_at)} by {entry.discarded_by}</p>
                <Button size="sm" variant="outline" className="w-full" onClick={() => choose(entry)}><Undo2 className="mr-1.5 h-3.5 w-3.5" />Add back</Button>
              </li>
            ); })}
          </ul>
          <div className="dashboard-module-surface hidden overflow-x-auto rounded-lg border md:block">
            <table className="w-full min-w-[1000px] text-left text-sm">
              <thead className="dashboard-module-table-head"><tr>
                {["Discarded", "Reason", "Booking", "Gamer", "For", "Paid by"].map((label) => <th key={label} className="px-3 py-3 font-semibold text-white">{label}</th>)}
                <th className="px-3 py-3 text-right font-semibold text-white">Amount</th>
                <th className="px-3 py-3 font-semibold text-white">Entered</th>
                <th className="px-3 py-3"><span className="sr-only">Actions</span></th>
              </tr></thead>
              <tbody>
                {items.map((entry) => { const bill = describe(entry); return (
                  <tr key={entry.id} className="border-t border-border align-top hover:bg-muted/55">
                    <td className="whitespace-nowrap px-3 py-3 tabular-nums text-muted-foreground">{when(entry.discarded_at)}<span className="block text-xs">by {entry.discarded_by}</span></td>
                    <td className="max-w-64 break-words px-3 py-3 text-foreground">{entry.reason || "-"}</td>
                    <td className="px-3 py-3 font-medium tabular-nums text-foreground">{entry.booking_id ? `#${entry.booking_id}` : "-"}</td>
                    <td className="px-3 py-3 font-medium text-foreground">{entry.customer || "Walk-in customer"}</td>
                    <td className="px-3 py-3 text-muted-foreground">{bill.what}{bill.food && <span className="block text-xs">{bill.food}</span>}</td>
                    <td className="px-3 py-3"><span className="flex flex-wrap gap-1">{bill.paid.length ? bill.paid.map((line) => <Badge key={line} variant="outline" className="whitespace-nowrap border-border text-foreground">{line}</Badge>) : "-"}</span></td>
                    <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums text-foreground">{money(entry.amount)}</td>
                    <td className="whitespace-nowrap px-3 py-3 tabular-nums text-muted-foreground">{when(entry.taken_at)}{entry.staff && <span className="block text-xs">by {entry.staff}</span>}</td>
                    <td className="px-3 py-2 text-right"><Button size="sm" variant="outline" className="h-8 whitespace-nowrap text-xs" onClick={() => choose(entry)}><Undo2 className="mr-1.5 h-3.5 w-3.5" />Add back</Button></td>
                  </tr>
                ); })}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <footer className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Page {query.page} of {pages}</span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={query.page <= 1} onClick={() => setQuery({ ...query, page: query.page - 1 })}>Previous</Button>
                <Button size="sm" variant="outline" disabled={query.page >= pages} onClick={() => setQuery({ ...query, page: query.page + 1 })}>Next</Button>
              </div>
            </footer>
          )}
        </>
      )}

      <Dialog open={Boolean(chosen)} onOpenChange={(next) => { if (!next && !saving) setChosen(null); }}>
        <DialogContent className="max-w-md gap-3 p-5">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base"><Undo2 className="h-4 w-4" />Add back transaction</DialogTitle>
            <DialogDescription className="text-xs">{chosen && nameOf(chosen)}</DialogDescription>
          </DialogHeader>
          {chosen && (
            <>
              <div className="flex justify-between border-b border-border pb-2 text-sm font-semibold tabular-nums text-foreground"><span>Goes back into reports</span><span>{money(chosen.amount)}</span></div>
              <ul className="space-y-1 text-xs text-muted-foreground">
                <li>The whole bill returns as it was, on its original date: {when(chosen.taken_at)}.</li>
                {onCredit(chosen) && <li>The credit part goes back on this customer&apos;s credit balance.</li>}
                <li>Adding it back is recorded with your name.</li>
              </ul>
            </>
          )}
          {failed && <p role="alert" className="text-sm text-destructive">{failed}</p>}
          <DialogFooter className="gap-2">
            <Button variant="outline" disabled={saving} onClick={() => setChosen(null)}>Cancel</Button>
            <Button disabled={saving} onClick={() => void restore()}>{saving ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Adding back…</> : "Add back"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
