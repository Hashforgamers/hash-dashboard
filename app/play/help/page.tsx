"use client"
import { useEffect, useState } from "react"
import { Gamepad2, HandHelping, MessageCircleQuestion, UtensilsCrossed } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { phoneCall } from "@/lib/tv-phone"

const CHOICES = [
  { type: "HELP", label: "I need help", icon: HandHelping },
  { type: "CONTROLLER", label: "Controller problem", icon: Gamepad2 },
  { type: "FOOD", label: "I want to order food", icon: UtensilsCrossed },
  { type: "OTHER", label: "Something else", icon: MessageCircleQuestion },
]

/** Opened by the "Call staff" QR on a console TV. */
export default function CallStaffPage() {
  const [token, setToken] = useState<string | null>(null)
  const [type, setType] = useState("")
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [sent, setSent] = useState("")
  useEffect(() => { setToken(new URLSearchParams(window.location.search).get("token") || "") }, [])

  async function send() {
    setBusy(true); setError("")
    try {
      const result = await phoneCall<{ message: string; duplicate: boolean }>("help-requests", { token, type, note: note.trim() || undefined })
      setSent(result.message)
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 p-6">
      <header><p className="text-sm text-muted-foreground">Hash for Gamers</p><h1 className="text-3xl font-semibold">Call staff</h1></header>
      {token === "" && <p role="alert">Scan the "Call staff" QR on your TV to open this page.</p>}
      {token && sent && (
        <section role="status" className="space-y-4 rounded-2xl border p-5">
          <p className="text-xl font-semibold">{sent}</p>
          <p className="text-muted-foreground">Stay at your station. Your TV shows when someone is on the way.</p>
          <Button variant="outline" onClick={() => { setSent(""); setType(""); setNote("") }}>Ask for something else</Button>
        </section>
      )}
      {token && !sent && (
        <>
          <div role="radiogroup" aria-label="What do you need?" className="grid gap-3">
            {CHOICES.map(({ type: value, label, icon: Icon }) => (
              <button key={value} type="button" role="radio" aria-checked={type === value} onClick={() => setType(value)}
                className={cn("flex min-h-14 items-center gap-3 rounded-2xl border px-4 text-left text-base", type === value && "border-primary bg-primary/10")}>
                <Icon className="h-5 w-5 shrink-0" />{label}
              </button>
            ))}
          </div>
          <label className="block space-y-2 text-sm">Anything we should know? (optional)
            <textarea maxLength={200} rows={2} value={note} onChange={e => setNote(e.target.value)} className="w-full rounded-xl border bg-transparent p-3 text-base" />
          </label>
          {error && <p role="alert" className="rounded-xl border border-amber-500/60 p-3">{error}</p>}
          <Button className="h-12 text-base" disabled={!type || busy} onClick={send}>{busy ? "Sending" : "Call staff"}</Button>
        </>
      )}
    </main>
  )
}
