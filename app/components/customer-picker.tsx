"use client"
// Pick the customer for a counter sale: an existing gamer of this cafe, or a new one.
import { useEffect, useState } from "react"
import { UserPlus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cafeCall } from "@/lib/cafe-api"
import { BOOKING_URL } from "@/src/config/env"
import { creditAuthHeaders } from "@/lib/credit-auth"

/** id is null for a new customer until the sale is recorded. */
export type PickedCustomer = { id: number | null; name: string; phone?: string | null }
type GamerRow = { id: number; name: string; phone?: string | null; game_username?: string }

/** Creates the customer, or returns the existing one with that phone number. */
export async function createCustomer(vendorId: number, name: string, phone: string): Promise<{ id: number; name: string; existed: boolean }> {
  const response = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/users`, {
    method: "POST", headers: creditAuthHeaders(), body: JSON.stringify({ name: name.trim(), phone: phone.trim() }),
  })
  const data = await response.json().catch(() => null)
  if (data?.demo) return { id: Number(data.id), name: name.trim(), existed: false }
  if (!response.ok || !data?.user?.id) throw new Error(data?.message || data?.error || "Could not add the customer. Nothing was charged.")
  return { id: Number(data.user.id), name: data.user.name || name.trim(), existed: data.created === false }
}

export function CustomerPicker({ vendorId, value, onChange }: {
  vendorId: number; value: PickedCustomer | null; onChange: (customer: PickedCustomer | null) => void
}) {
  const [query, setQuery] = useState("")
  const [rows, setRows] = useState<GamerRow[]>([])
  const [searched, setSearched] = useState(false)
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState("")
  const q = query.trim()

  useEffect(() => {
    let active = true
    setRows([]); setError(""); setSearched(false)
    if (q.length < 2) { setSearching(false); return }
    setSearching(true)
    const timer = setTimeout(() => {
      cafeCall<GamerRow[]>(`/${vendorId}/gamers?q=${encodeURIComponent(q)}`)
        .then(data => { if (active) { setRows(Array.isArray(data) ? data : []); setSearched(true) } })
        .catch(e => { if (active) setError(e instanceof Error ? e.message : "Search failed") })
        .finally(() => { if (active) setSearching(false) })
    }, 300)
    return () => { active = false; clearTimeout(timer) }
  }, [q, vendorId])

  if (value?.id) return <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
    <span className="min-w-0 truncate"><b>{value.name}</b>{value.phone ? ` · ${value.phone}` : ""}</span>
    <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>Change</Button>
  </div>
  if (value) return <div className="space-y-2">
    <div className="grid grid-cols-2 gap-2">
      <label className="text-xs font-medium">Name<Input autoFocus value={value.name} maxLength={80} onChange={e => onChange({ ...value, name: e.target.value })} className="mt-1 h-9" /></label>
      <label className="text-xs font-medium">Phone<Input value={value.phone || ""} inputMode="tel" maxLength={16} onChange={e => onChange({ ...value, phone: e.target.value })} className="mt-1 h-9" /></label>
    </div>
    <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={() => onChange(null)}>Search existing customers instead</Button>
  </div>

  // What was typed becomes the new customer's name or phone, so staff don't type it twice.
  const startNew = () => onChange(/^[+\d\s()-]+$/.test(q) ? { id: null, name: "", phone: q } : { id: null, name: q, phone: "" })
  return <div className="space-y-2">
    <label className="block text-xs font-medium">Phone or name
      <Input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search your customers" className="mt-1 h-9" autoComplete="off" />
    </label>
    {searching && <p role="status" className="text-xs text-muted-foreground">Searching…</p>}
    {rows.length > 0 && <ul className="max-h-44 overflow-auto rounded-md border text-sm">
      {rows.map(row => <li key={row.id}><button type="button" className="flex w-full justify-between gap-2 px-3 py-2 text-left hover:bg-muted/40" onClick={() => onChange({ id: row.id, name: row.name, phone: row.phone })}>
        <span className="font-medium">{row.name}</span><span className="text-xs text-muted-foreground">{row.phone || row.game_username}</span>
      </button></li>)}
    </ul>}
    {searched && !rows.length && <p className="text-xs text-muted-foreground">No customer matches “{q}”.</p>}
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    <Button type="button" variant="outline" size="sm" onClick={startNew}><UserPlus className="mr-1 h-3.5 w-3.5" />New customer</Button>
  </div>
}
