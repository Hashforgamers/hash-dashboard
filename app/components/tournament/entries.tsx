"use client";

import { useState } from "react";
import { Check, Pencil, Plus, Search, UserCheck, UserPlus, X } from "lucide-react";
import { confirmDialog } from "@/app/components/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FieldError } from "@/components/ui/field-error";
import { ApiError } from "@/lib/http-client";
import {
  addWalkIn, closeCheckIn, openCheckIn, setEntryPayment, updateEntry, type EntryInput, type Registration, type TournamentDetail,
} from "@/lib/event-api";
import { phoneError, sanitizePhoneInput } from "@/lib/validation";

/** Runs a write, shows its error as a toast and reloads. Resolves to false when it failed. */
export type Run = (key: string, action: () => Promise<unknown>, done?: string) => Promise<boolean>;
export interface TabProps { detail: TournamentDetail; token: string; run: Run; busy: string | null }

const field = "h-[34px] w-full rounded-lg border border-border bg-card px-3 text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/60";
const caption = "mb-1 block text-xs font-medium text-muted-foreground";
const time = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function EntriesTab({ detail, token, run, busy }: TabProps) {
  const { event, registrations, matches } = detail;
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Registration | "new" | null>(null);
  const solo = (event.max_team_size || 1) === 1;
  const fee = (event.registration_fee || 0) > 0;
  const active = registrations.filter((r) => r.status !== "canceled");
  const removed = registrations.filter((r) => r.status === "canceled");
  const over = event.status === "canceled" || event.status === "completed";
  const hasBracket = matches.length > 0;
  const full = Boolean(event.capacity_team && active.length >= event.capacity_team);
  const needle = search.trim().toLowerCase();
  const shown = active.filter((r) => [r.team_name, r.contact_name, r.contact_phone, ...(r.players || [])].some((v) => v?.toLowerCase().includes(needle)) || !needle);

  const now = Date.now();
  const opens = event.check_in_starts_at ? new Date(event.check_in_starts_at).getTime() : null;
  const closes = event.check_in_ends_at ? new Date(event.check_in_ends_at).getTime() : null;
  const checkInOpen = opens !== null && opens <= now && (closes === null || closes > now);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[180px] flex-1">
          <Search aria-hidden className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input aria-label="Search entries" className={`${field} pl-9`} placeholder="Search team, player or phone" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {!over && event.status !== "draft" && !hasBracket && (
          <Button type="button" onClick={() => setEditing("new")} disabled={full} title={full ? "All places are taken" : undefined}>
            <UserPlus />{solo ? "Add walk-in player" : "Add walk-in team"}
          </Button>
        )}
      </div>

      {!over && event.status !== "draft" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/10 px-3 py-2 text-xs text-muted-foreground">
          <span>
            {checkInOpen ? "Players can check in on their phone now."
              : opens && opens > now ? `Phone check-in opens ${time(event.check_in_starts_at!)}.`
              : closes && closes <= now ? "Phone check-in is closed. You can still check teams in here."
              : "Phone check-in is off. Check teams in here when they arrive."}
          </span>
          {checkInOpen
            ? <Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={() => run("checkin", () => closeCheckIn(token, event.id), "Phone check-in closed")}>Close phone check-in</Button>
            : <Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={() => run("checkin", () => openCheckIn(token, event.id), "Players can check in now")}>Open it now</Button>}
        </div>
      )}

      {shown.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-10 text-center text-[13px] text-muted-foreground">
          {active.length ? "Nobody matches this search." : event.status === "draft" ? "Publish the tournament to open entries." : "No entries yet. Share the link, or add walk-ins here."}
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {shown.map((r) => {
            const paid = r.payment_status === "paid";
            const name = r.team_name || r.contact_name || "Entry";
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5">
                <div className="min-w-[200px] flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-semibold text-foreground">{name}</span>
                    {r.source === "walk_in" && <Badge variant="neutral">Walk-in</Badge>}
                    {fee && !paid && <Badge variant="warning">{r.payment_status === "refunded" ? "Refunded" : "Not paid"}</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {[!solo && r.players?.length ? r.players.join(", ") : null, r.contact_name && r.contact_name !== name ? r.contact_name : null, r.contact_phone].filter(Boolean).join(" · ") || "No contact details"}
                  </p>
                  {r.notes && <p className="text-xs italic text-muted-foreground">{r.notes}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {fee && event.status !== "canceled" && (
                    <Button type="button" size="sm" variant={paid ? "soft-success" : "outline"} aria-pressed={paid} disabled={!!busy}
                      onClick={async () => {
                        if (paid && !(await confirmDialog(`Mark ${name} as not paid?`))) return;
                        void run(`pay-${r.id}`, () => setEntryPayment(token, event.id, r.id, paid ? "pending" : "paid"), paid ? `${name} marked as not paid` : `${name} paid`);
                      }}>{paid && <Check />}{paid ? "Paid" : "Mark paid"}</Button>
                  )}
                  {event.status === "canceled" && paid && fee && (
                    <Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={() => run(`pay-${r.id}`, () => setEntryPayment(token, event.id, r.id, "refunded"), `${name} refunded`)}>Mark refunded</Button>
                  )}
                  {!over && event.status !== "draft" && (
                    <Button type="button" size="sm" variant={r.checked_in_at ? "soft-success" : "outline"} aria-pressed={Boolean(r.checked_in_at)} disabled={!!busy}
                      onClick={() => run(`in-${r.id}`, () => updateEntry(token, event.id, r.id, { checked_in: !r.checked_in_at }))}>
                      {r.checked_in_at ? <Check /> : <UserCheck />}{r.checked_in_at ? "Here" : "Check in"}
                    </Button>
                  )}
                  {event.status !== "canceled" && (
                    <Button type="button" size="icon-sm" variant="ghost" aria-label={`Edit ${name}`} onClick={() => setEditing(r)}><Pencil /></Button>
                  )}
                  {!over && !hasBracket && (
                    <Button type="button" size="icon-sm" variant="ghost" aria-label={`Take ${name} out`} disabled={!!busy}
                      onClick={async () => {
                        if (!(await confirmDialog(`Take ${name} out of this tournament?${paid && fee ? " They paid, so return the fee." : ""}`))) return;
                        void run(`rm-${r.id}`, () => updateEntry(token, event.id, r.id, { status: "canceled" }), `${name} is out`);
                      }}><X /></Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {removed.length > 0 && (
        <details className="rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground">
          <summary className="cursor-pointer">Taken out ({removed.length})</summary>
          <ul className="mt-2 space-y-1.5">
            {removed.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>{r.team_name || r.contact_name}{fee && r.payment_status === "paid" ? ", paid" : r.payment_status === "refunded" ? ", refunded" : ""}</span>
                <span className="flex gap-1.5">
                  {fee && r.payment_status === "paid" && <Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={() => run(`pay-${r.id}`, () => setEntryPayment(token, event.id, r.id, "refunded"), "Marked as refunded")}>Mark refunded</Button>}
                  {!over && !hasBracket && <Button type="button" size="sm" variant="outline" disabled={!!busy || full} onClick={() => run(`back-${r.id}`, () => updateEntry(token, event.id, r.id, { status: "confirmed" }), "Back in the tournament")}>Put back</Button>}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {editing && (
        <EntryDialog key={editing === "new" ? "new" : editing.id} entry={editing === "new" ? null : editing} solo={solo} fee={fee} maxPlayers={event.max_team_size || 1}
          onClose={() => setEditing(null)}
          onSave={(values) => (editing === "new" ? addWalkIn(token, event.id, values) : updateEntry(token, event.id, editing.id, values))}
          onSaved={() => void run("reload", async () => undefined, editing === "new" ? "Added" : "Saved")} />
      )}
    </div>
  );
}

export function EntryDialog({ entry, solo, fee, maxPlayers, onClose, onSave, onSaved }: {
  entry: Registration | null; solo: boolean; fee: boolean; maxPlayers: number;
  onClose: () => void; onSave: (values: EntryInput) => Promise<unknown>; onSaved: () => void;
}) {
  // Players with a Hash account cannot be edited here; `players` lists them with the typed names.
  const online = entry?.source === "online";
  const [name, setName] = useState(entry?.team_name || "");
  const [contact, setContact] = useState(entry?.contact_name || "");
  const [phone, setPhone] = useState(entry?.contact_phone || "");
  const [players, setPlayers] = useState((entry?.players || []).join("\n"));
  const [notes, setNotes] = useState(entry?.notes || "");
  const [paid, setPaid] = useState(false);
  const [here, setHere] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const bad = phone !== (entry?.contact_phone || "") ? phoneError(phone, { required: false }) : null;
    if (!name.trim()) return setErrors({ team_name: solo ? "Enter the player's name" : "Enter the team's name" });
    if (bad) return setErrors({ contact_phone: bad });
    setSaving(true);
    setErrors({});
    try {
      await onSave({
        team_name: name.trim(), contact_name: contact.trim(), contact_phone: phone.trim(), notes: notes.trim(),
        ...(online || solo ? {} : { players: players.split(/[\n,]/).map((p) => p.trim()).filter(Boolean) }),
        ...(entry ? {} : { paid, checked_in: here }),
      });
      onClose();
      onSaved();
    } catch (cause) {
      const at = cause instanceof ApiError ? (cause.details as { field?: string } | null)?.field : undefined;
      setErrors({ [at || "form"]: cause instanceof Error ? cause.message : "Could not save. Try again." });
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-md" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>{entry ? "Edit entry" : solo ? "Add walk-in player" : "Add walk-in team"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className={caption} htmlFor="e-name">{solo ? "Player name" : "Team name"}</label>
            <input id="e-name" autoFocus className={field} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
            <FieldError message={errors.team_name} className="mt-1" />
          </div>
          {!solo && !online && (
            <div>
              <label className={caption} htmlFor="e-players">Players, one on each line (up to {maxPlayers})</label>
              <textarea id="e-players" rows={Math.min(5, maxPlayers)} className={`${field} h-auto py-2`} value={players} onChange={(e) => setPlayers(e.target.value)} />
              <FieldError message={errors.players} className="mt-1" />
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {!solo && <div>
              <label className={caption} htmlFor="e-contact">Captain</label>
              <input id="e-contact" className={field} maxLength={120} value={contact} onChange={(e) => setContact(e.target.value)} />
              <FieldError message={errors.contact_name} className="mt-1" />
            </div>}
            <div>
              <label className={caption} htmlFor="e-phone">Mobile number</label>
              <input id="e-phone" type="tel" className={field} value={phone} onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))} />
              <FieldError message={errors.contact_phone} className="mt-1" />
            </div>
          </div>
          <div>
            <label className={caption} htmlFor="e-notes">Note for staff</label>
            <input id="e-notes" className={field} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          {!entry && (
            <div className="flex flex-wrap gap-4 text-[13px] text-foreground">
              <label className="flex items-center gap-2"><input type="checkbox" checked={here} onChange={(e) => setHere(e.target.checked)} />They are here</label>
              {fee && <label className="flex items-center gap-2"><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />Entry fee paid</label>}
            </div>
          )}
          <FieldError message={errors.form} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving}>{!entry && <Plus />}{saving ? "Saving…" : entry ? "Save" : "Add"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
