"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { lengthError, nameError, phoneError, urlError } from "@/lib/validation";

type Key = "displayName" | "phone" | "website" | "address";
export type BusinessChanges = Partial<Record<Key, string>>;

const FIELDS: { key: Key; label: string; type: string; max: number; hint?: string; placeholder?: string }[] = [
  { key: "displayName", label: "Café name", type: "text", max: 120, hint: "The name gamers see." },
  { key: "phone", label: "Phone", type: "tel", max: 16, hint: "Gamers can call this number." },
  { key: "address", label: "Address", type: "textarea", max: 300, placeholder: "Shop number, building, street, area and city" },
  { key: "website", label: "Website (optional)", type: "url", max: 200, placeholder: "https://" },
];

/** The server keeps the old phone, website or address when it gets an empty one, so emptying them is not offered. */
const fieldError = (key: Key, value: string, saved: string) => {
  if (key === "displayName") return nameError(value, { label: "Café name", required: false, max: 120 });
  if (key !== "address" && saved && !value.trim()) return key === "phone" ? "Enter a phone number." : "Enter your website, or put the old one back.";
  if (key === "phone") return phoneError(value, { required: false, landline: true });
  if (key === "website") return urlError(value);
  return lengthError(value, { label: "Address", min: 10, max: 300, required: true });
};

export function CafeBusinessSettings({ business, onSave }: {
  business: { businessName?: string; businessType?: string } & BusinessChanges;
  /** Saves the changed fields together. Resolves to an error message, or null when saved. */
  onSave: (changes: BusinessChanges) => Promise<string | null>;
}) {
  // Without a display name gamers see the registered name, so the form shows that one.
  const saved: Record<Key, string> = {
    displayName: business.displayName || business.businessName || "",
    phone: business.phone || "", website: business.website || "", address: business.address || "",
  };
  const savedKey = JSON.stringify(saved);
  const [form, setForm] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { setForm(JSON.parse(savedKey)); }, [savedKey]);

  const changed = FIELDS.map(({ key }) => key).filter((key) => form[key].trim() !== saved[key].trim());
  // Only a field being changed can block Save: an old value may predate today's rules.
  const errors = Object.fromEntries(changed.map((key) => [key, fieldError(key, form[key], saved[key])])) as Partial<Record<Key, string | null>>;
  const blocked = Object.values(errors).some(Boolean);

  const save = async () => {
    setSaving(true);
    setError("");
    const problem = await onSave(Object.fromEntries(changed.map((key) => [key, form[key].trim()])));
    setSaving(false);
    if (problem) setError(problem);
  };

  return (
    <Card className="account-panel overflow-hidden">
      <CardHeader>
        <CardTitle className="account-section-title">Name, phone &amp; address</CardTitle>
        <CardDescription className="account-description">Shown to gamers on the Hash app and website.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (changed.length && !blocked && !saving) void save(); }}>
          {FIELDS.map(({ key, label, type, max, hint, placeholder }) => {
            const props = {
              id: `business-${key}`, value: form[key], maxLength: max, placeholder, disabled: saving, "aria-invalid": Boolean(errors[key]) || undefined,
              onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((prev) => ({ ...prev, [key]: e.target.value })),
            };
            return (
              <div key={key}>
                <label htmlFor={props.id} className="mb-1 block text-foreground">{label}</label>
                {type === "textarea" ? <Textarea {...props} rows={3} className="resize-none" /> : <Input {...props} type={type} />}
                {errors[key]
                  ? <p role="alert" className="mt-1 text-xs font-medium text-red-400">{errors[key]}</p>
                  : hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
              </div>
            );
          })}
          {business.businessName && <p className="text-xs text-muted-foreground">Registered name: {business.businessName}</p>}
          {error && <p role="alert" className="text-xs font-medium text-red-400">{error}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={!changed.length || blocked || saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{saving ? "Saving…" : "Save"}</Button>
            {changed.length > 0 && !saving && <Button type="button" variant="ghost" onClick={() => { setForm(saved); setError(""); }}>Undo changes</Button>}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
