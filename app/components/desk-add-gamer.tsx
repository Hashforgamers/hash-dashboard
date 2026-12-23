"use client"
// Front Desk: save a new gamer who wants to play some other day.
import { useRef, useState } from "react"
import { Loader2, UserPlus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { addGamer, gamerProblems, NewGamer } from "@/lib/desk-gamer"

const EMPTY: NewGamer = { name: "", phone: "", email: "" }
const FIELDS = [
  { key: "name", label: "Name", props: { maxLength: 80, autoFocus: true } },
  { key: "phone", label: "Mobile number", props: { maxLength: 16, inputMode: "tel" } },
  { key: "email", label: "Email (optional)", props: { maxLength: 254, type: "email" } },
] as const

export function DeskAddGamer({ vendorId }: { vendorId: number | null }) {
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<NewGamer>(EMPTY)
  const [touched, setTouched] = useState<Partial<Record<keyof NewGamer, boolean>>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [saved, setSaved] = useState("")
  const nameRef = useRef<HTMLInputElement>(null)
  const problems = gamerProblems(form)
  const invalid = !!(problems.name || problems.phone || problems.email)

  const show = (next: boolean) => {
    if (busy) return
    setOpen(next); setForm(EMPTY); setTouched({}); setError(""); setSaved("")
  }
  const save = async () => {
    if (!vendorId || busy) return
    if (invalid) { setTouched({ name: true, phone: true, email: true }); return }
    setBusy(true); setError(""); setSaved("")
    try {
      setSaved(await addGamer(vendorId, form))
      nameRef.current?.focus() // before the reset: leaving the phone box marks it as touched
      setForm(EMPTY); setTouched({})
    } catch (e) { setError(e instanceof Error && e.name !== "TimeoutError" ? e.message : "The server took too long. Try again; the same number is never added twice.") }
    finally { setBusy(false) }
  }

  return <>
    <Button type="button" variant="outline" size="sm" className="h-9" disabled={!vendorId} onClick={() => show(true)}><UserPlus className="mr-1.5 h-4 w-4" />Add gamer</Button>
    <Dialog open={open} onOpenChange={show}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add gamer</DialogTitle>
          <DialogDescription>For someone who will play another day. No booking is made and nothing is charged.</DialogDescription>
        </DialogHeader>
        <form noValidate className="space-y-3" onSubmit={e => { e.preventDefault(); void save() }}>
          {FIELDS.map(({ key, label, props }) => {
            const problem = touched[key] ? problems[key] : null
            return <div key={key}>
              <label className="block text-xs font-medium">{label}
                <Input {...props} ref={key === "name" ? nameRef : undefined} value={form[key]} autoComplete="off" readOnly={busy} className="mt-1 h-9" aria-invalid={!!problem}
                  aria-describedby={problem ? `add-gamer-${key}` : undefined}
                  onChange={e => { setForm({ ...form, [key]: e.target.value }); setSaved(""); setError("") }}
                  onBlur={() => { if (form[key]) setTouched(t => ({ ...t, [key]: true })) }} />
              </label>
              {problem && <p id={`add-gamer-${key}`} className="mt-1 text-xs text-amber-500">{problem}</p>}
            </div>
          })}
          {saved && <p role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-300">{saved} Search their name or number in New session when they come to play.</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={() => show(false)}>{saved ? "Done" : "Cancel"}</Button>
            <Button type="submit" disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{busy ? "Saving…" : "Save gamer"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  </>
}
