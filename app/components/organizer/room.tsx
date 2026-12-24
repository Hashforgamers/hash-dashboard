"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import { Field, input, problem, shortTime } from "@/app/components/organizer/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FieldError } from "@/components/ui/field-error";
import { errorField, hostApi } from "@/lib/organizer-api";
import { localDateTime } from "@/lib/tournament-setup";

export interface RoomTarget {
  path: string; title: string; ready: boolean;
  scheduled_at?: string | null; map_name?: string | null; room_id: string | null; room_password: string | null; room_released_at: string | null;
}

/** Time, map and room of one match. "Send" shows the room to the teams of this match only. */
export function RoomDialog({ target, onClose, onSaved }: { target: RoomTarget; onClose: () => void; onSaved: (message: string) => void }) {
  const [form, setForm] = useState({ when: localDateTime(target.scheduled_at ? new Date(target.scheduled_at) : null), map: target.map_name || "", id: target.room_id || "", password: target.room_password || "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<"save" | "send" | null>(null);
  const changed = form.id.trim() !== (target.room_id || "") || form.password.trim() !== (target.room_password || "");
  const live = Boolean(target.room_released_at) && !changed;

  const save = async (send: boolean) => {
    if (saving) return;
    if (send && !form.id.trim()) return setErrors({ room_id: "Enter the room ID first" });
    setSaving(send ? "send" : "save");
    setErrors({});
    try {
      await hostApi(target.path, "PATCH", { scheduled_at: form.when ? new Date(form.when).toISOString() : null, map_name: form.map.trim(), room_id: form.id.trim(), room_password: form.password.trim() });
      if (send) await hostApi(`${target.path}/room`, "POST");
      onSaved(send ? "The teams can see the room now" : "Saved");
    } catch (cause) {
      setErrors({ [errorField(cause) || "form"]: problem(cause) });
      setSaving(null);
    }
  };
  const text = (key: "map" | "id" | "password", label: string, field: string, placeholder?: string) => (
    <Field id={`r-${key}`} label={label} error={errors[field]}>{(p) => <input {...p} className={input} maxLength={80} autoComplete="off" placeholder={placeholder} value={form[key]} onChange={(e) => { setForm({ ...form, [key]: e.target.value }); setErrors({}); }} />}</Field>
  );
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-md" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>{target.title}</DialogTitle></DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void save(false); }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="r-when" label="Starts" error={errors.scheduled_at}>{(p) => <input {...p} type="datetime-local" className={input} value={form.when} onChange={(e) => setForm({ ...form, when: e.target.value })} />}</Field>
            {text("map", "Map", "map_name")}
            {text("id", "Room ID or lobby code", "room_id")}
            {text("password", "Password", "room_password")}
          </div>
          <p className="text-xs text-muted-foreground">
            {live ? `The teams of this match see the room since ${shortTime(target.room_released_at!)}.` : target.room_released_at ? "You changed the room. Send it again so the teams see the new one." : "Teams see the room only after you send it, and only the teams of this match."}
          </p>
          <FieldError message={errors.form || errors.lobby} />
          <DialogFooter>
            <Button type="submit" variant="outline" disabled={!!saving}>{saving === "save" ? "Saving…" : "Save"}</Button>
            {!live && target.ready && <Button type="button" disabled={!!saving} onClick={() => save(true)}><Send />{saving === "send" ? "Sending…" : "Save and send to teams"}</Button>}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
