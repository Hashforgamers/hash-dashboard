"use client"

import { useEffect, useState } from "react"
import { format } from "date-fns"
import { Loader2, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { combineGamers, combineProblem, hasPhone, suggestedKeep, undoCombine, type GamerRow } from "@/lib/combine-gamers"

const detail = (gamer: GamerRow) => [
  `#${gamer.id}`,
  hasPhone(gamer) ? gamer.contact : "No phone",
  `${gamer.totalSlots} ${gamer.totalSlots === 1 ? "session" : "sessions"}`,
  `₹${gamer.totalAmount.toLocaleString("en-IN")}`,
  gamer.lastVisit ? format(new Date(gamer.lastVisit), "dd MMM yyyy") : null,
].filter(Boolean).join(" · ")

/** Staff pick the records of one person and which one to keep. Nothing is deleted, and it can be undone. */
export function CombineGamersDialog({ vendorId, open, gamers, initial, onOpenChange, onChanged }: {
  vendorId: number | null; open: boolean; gamers: GamerRow[]; initial: GamerRow[]
  onOpenChange: (open: boolean) => void; onChanged: () => void
}) {
  const [chosen, setChosen] = useState<GamerRow[]>([])
  const [keepId, setKeepId] = useState<number | null>(null)
  const [query, setQuery] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!open) return
    setChosen(initial); setKeepId(suggestedKeep(initial)?.id ?? null); setQuery(""); setError("")
    // Only when it opens: the list behind refreshes every minute.
  }, [open])

  const change = (next: GamerRow[]) => {
    setChosen(next); setError("")
    // A record with a phone has to be the one kept.
    const withPhone = next.find(hasPhone)
    if (withPhone) setKeepId(withPhone.id)
    else if (!next.some(gamer => gamer.id === keepId)) setKeepId(suggestedKeep(next)?.id ?? null)
  }
  const term = query.trim().toLowerCase()
  const matches = term ? gamers.filter(gamer => !chosen.some(row => row.id === gamer.id)
    && ((gamer.name || "").toLowerCase().includes(term) || (hasPhone(gamer) && String(gamer.contact).includes(term)) || String(gamer.id) === term)).slice(0, 6) : []
  const keep = chosen.find(gamer => gamer.id === keepId)
  const problem = combineProblem(chosen, keepId)
  const sessions = chosen.reduce((sum, gamer) => sum + gamer.totalSlots, 0)
  const amount = chosen.reduce((sum, gamer) => sum + gamer.totalAmount, 0)

  const save = async () => {
    if (!vendorId || !keep || problem || saving) return
    setSaving(true); setError("")
    try {
      const done = await combineGamers(vendorId, keep.id, chosen.filter(gamer => gamer.id !== keep.id).map(gamer => gamer.id))
      onOpenChange(false); onChanged()
      toast.success(`${chosen.length} records combined into ${keep.name} (#${keep.id}).`, {
        duration: 30000,
        action: { label: "Undo", onClick: () => {
          undoCombine(vendorId, done.combine_id)
            .then(() => { onChanged(); toast.success("Undone. The records are separate again.") })
            .catch(e => toast.error(e instanceof Error ? e.message : "Could not undo. Try again."))
        } },
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not combine these gamers. Try again.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={next => { if (!saving) onOpenChange(next) }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Combine gamers</DialogTitle>
          <DialogDescription>For one person saved more than once. Choose the record to keep.</DialogDescription>
        </DialogHeader>

        {chosen.length > 0 && (
          <fieldset disabled={saving}>
            <legend className="mb-1.5 text-xs font-medium text-muted-foreground">Record to keep</legend>
            <ul className="divide-y rounded-md border">
              {chosen.map(gamer => (
                <li key={gamer.id} className="flex items-center gap-2 px-3 py-2">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                    <input type="radio" name="keep-gamer" className="h-4 w-4 shrink-0 accent-emerald-500" checked={gamer.id === keepId}
                      onChange={() => { setKeepId(gamer.id); setError("") }} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{gamer.name}</span>
                      <span className="block text-xs text-muted-foreground">{detail(gamer)}</span>
                    </span>
                  </label>
                  <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label={`Leave out ${gamer.name} #${gamer.id}`}
                    onClick={() => change(chosen.filter(row => row.id !== gamer.id))}><X className="h-4 w-4" /></Button>
                </li>
              ))}
            </ul>
          </fieldset>
        )}

        <div>
          <label className="block text-xs font-medium">Add another record
            <Input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search name, phone or ID" autoComplete="off" className="mt-1 h-9" disabled={saving} />
          </label>
          {matches.length > 0 && (
            <ul className="mt-1 max-h-44 overflow-auto rounded-md border">
              {matches.map(gamer => (
                <li key={gamer.id}>
                  <button type="button" className="w-full px-3 py-2 text-left hover:bg-muted/40" onClick={() => { change([...chosen, gamer]); setQuery("") }}>
                    <span className="block text-sm font-medium">{gamer.name}</span>
                    <span className="block text-xs text-muted-foreground">{detail(gamer)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {term && !matches.length && <p className="mt-1 text-xs text-muted-foreground">No other gamer matches.</p>}
        </div>

        {problem ? <p className="text-xs text-amber-500">{problem}</p> : keep && (
          <p className="text-xs text-muted-foreground">
            {keep.name} (#{keep.id}) will have {sessions} sessions and ₹{amount.toLocaleString("en-IN")}. Bills and dates stay the same.
          </p>
        )}
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}

        <DialogFooter>
          <Button type="button" variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="button" disabled={saving || Boolean(problem)} onClick={save}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Combine {chosen.length > 1 ? `${chosen.length} records` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
