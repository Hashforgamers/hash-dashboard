"use client"
import { useImperativeHandle, useState, type Ref } from "react"
import { Loader2, Trash2 } from "lucide-react"
import { confirmDialog } from "@/app/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { addFamilyMember, familyTag, removeFamilyMember, type FamilyDirectory, type FamilyStaff, type FamilyTag } from "@/lib/staff-family"

const field = "h-10 w-full rounded-lg border border-border bg-background px-3 text-sm focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring/40"

/** Confirm and End session call this, so a person typed in without pressing Save still counts.
 *  "none": nothing is typed. "stopped": it could not be saved, and the picker says why. */
export type FamilyPickerHandle = { saveTyped: () => Promise<FamilyTag | "none" | "stopped"> }

/** New session and End session: pick the owner or staff member who pays, then which of their family is playing. */
export function StaffFamilyPicker({ vendorId, directory, value, canRemove, defaultName = "", unpaid, disabled, error, onStaffChange, onPick, handle }: {
  vendorId: number
  directory: FamilyDirectory
  value: FamilyTag | null
  canRemove: boolean
  /** Fills the name when adding someone, e.g. the gamer already playing. */
  defaultName?: string
  /** The bill is left to be paid later, so nothing is collected now. */
  unpaid?: boolean
  disabled?: boolean
  error?: string
  onStaffChange: (staff: FamilyStaff[]) => void
  onPick: (tag: FamilyTag | null) => void
  handle?: Ref<FamilyPickerHandle>
}) {
  const [staffId, setStaffId] = useState(value?.staffId ?? 0)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState(defaultName)
  const [relation, setRelation] = useState("")
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState("")
  const staff = directory.staff.find(row => row.id === staffId)
  const showAdd = !!staff && (adding || !staff.family.length)

  const add = async (): Promise<FamilyTag | "stopped"> => {
    if (!staff || busy) return "stopped"
    if (!name.trim() || !relation) { setProblem("Enter their name and how they are related."); return "stopped" }
    setBusy(true); setProblem("")
    try {
      const result = await addFamilyMember(vendorId, staff.id, name.trim(), relation)
      onStaffChange(result.staff)
      const saved = result.staff.find(row => row.id === staff.id)
      const member = saved?.family.find(row => row.id === result.member_id)
      const tag = saved && member ? familyTag(saved, member) : null
      if (tag) onPick(tag)
      setAdding(false); setName(""); setRelation("")
      return tag ?? "stopped"
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Could not save. Please retry.")
      return "stopped"
    } finally { setBusy(false) }
  }

  useImperativeHandle(handle, () => ({
    saveTyped: async () => busy || (showAdd && (name.trim() || relation)) ? add() : "none",
  }))

  const remove = async () => {
    if (!value || busy || !(await confirmDialog(`Remove ${value.name} from ${value.staffName}'s family? Past transactions keep their record.`))) return
    setBusy(true); setProblem("")
    try {
      const result = await removeFamilyMember(vendorId, value.memberId)
      onStaffChange(result.staff)
      onPick(null)
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Could not remove. Please retry.")
    } finally { setBusy(false) }
  }

  return (
    <div className="space-y-2.5">
      <label className="block text-xs text-muted-foreground">Who pays
        <select className={cn(field, "mt-1 text-foreground")} value={staffId || ""} disabled={disabled || busy}
          onChange={e => { setStaffId(Number(e.target.value)); setAdding(false); setProblem(""); onPick(null) }}>
          <option value="">Choose the owner or staff member</option>
          {directory.staff.map(row => <option key={row.id} value={row.id}>{row.name} ({row.role})</option>)}
        </select>
      </label>
      {staff && staff.family.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Family member playing">
          {staff.family.map(member => (
            <button key={member.id} type="button" role="radio" aria-checked={value?.memberId === member.id} disabled={disabled || busy}
              onClick={() => { setAdding(false); setProblem(""); onPick(familyTag(staff, member)) }}
              className={cn("rounded-md border px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-40",
                value?.memberId === member.id ? "border-primary bg-primary/15 text-primary" : "border-border bg-card text-foreground hover:bg-muted")}>
              {member.name} <span className="font-normal opacity-75">· {member.relation}</span>
            </button>
          ))}
          {!adding && <button type="button" disabled={disabled || busy} onClick={() => { setAdding(true); onPick(null) }}
            className="rounded-md border border-dashed border-border px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground disabled:opacity-40">Add someone</button>}
          {value && canRemove && <button type="button" disabled={disabled || busy} onClick={() => void remove()} aria-label={`Remove ${value.name}`} title={`Remove ${value.name}`}
            className="rounded-md p-2 text-muted-foreground hover:text-red-400 disabled:opacity-40"><Trash2 className="h-4 w-4" /></button>}
        </div>
      )}
      {showAdd && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <input value={name} onChange={e => setName(e.target.value)} disabled={disabled || busy} placeholder="Family member's name" aria-label="Family member's name" className={field}
            onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); void add() } }} />
          <select value={relation} onChange={e => setRelation(e.target.value)} disabled={disabled || busy} aria-label={`Relation to ${staff.name}`} className={field}>
            <option value="">Relation to {staff.name}</option>
            {directory.relations.map(row => <option key={row}>{row}</option>)}
          </select>
          <Button type="button" variant="secondary" className="h-10" disabled={disabled || busy} onClick={() => void add()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
          </Button>
        </div>
      )}
      {(problem || error) && <p role="alert" className="text-xs text-red-500">{problem || error}</p>}
      {value && <p role="status" className="text-xs text-muted-foreground">
        {unpaid ? `Unpaid for now. ${value.staffName} pays when the session ends, or choose Credit to put it on their own account.`
          : `${value.staffName} pays for this. Collect it now, or choose Credit to put it on ${value.staffName}'s own account.`}
      </p>}
    </div>
  )
}
