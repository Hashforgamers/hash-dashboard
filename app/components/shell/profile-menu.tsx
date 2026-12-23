"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { HandCoins, KeyRound, LogOut, Settings, Wallet } from "lucide-react"
import { toast } from "sonner"
import { useAccess } from "@/app/context/AccessContext"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { PinCode } from "../auth/pin-code"
import { logoutStaff } from "../log-out"
import { useShift, SWITCH_USER_EVENT, SWITCH_USER_STATE_EVENT } from "@/app/context/ShiftContext"
import { InlineSkeleton } from "@/components/ui/section-skeleton"

const roleLabel = (role?: string) => role === "owner" ? "Owner" : role === "manager" ? "Manager" : role ? "Staff" : ""

export function ProfileMenu() {
  const router = useRouter()
  const { activeStaff, setActiveByPin, can } = useAccess()
  const [pinDialogOpen, setPinDialogOpen] = useState(false)
  const [pin, setPin] = useState("")
  const shift = useShift()
  // The shift screens ask for the PIN dialog when handing over.
  useEffect(() => {
    const open = () => { setPin(""); setPinDialogOpen(true) }
    window.addEventListener(SWITCH_USER_EVENT, open)
    return () => window.removeEventListener(SWITCH_USER_EVENT, open)
  }, [])
  // Tell the shift screens the PIN step is open, so only one dialog shows at a time.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(SWITCH_USER_STATE_EVENT, { detail: { open: pinDialogOpen } }))
  }, [pinDialogOpen])

  const name = activeStaff?.name || (activeStaff?.role === "owner" ? "Owner" : "")
  const initials = (name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toUpperCase()).join("") || "?"

  const handleSwitchUser = async () => {
    if (!/^\d{4}$/.test(pin)) {
      toast.error("PIN must be 4 digits")
      return
    }
    const result = await setActiveByPin(pin)
    if (!result.ok) {
      toast.error(result.message)
      return
    }
    toast.success(result.message)
    setPinDialogOpen(false)
    setPin("")
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Account menu"
            title={activeStaff ? `${activeStaff.name} · ${roleLabel(activeStaff.role)}` : "Loading active session"}
            className="shell-profile-trigger"
          >
            <span className="shell-avatar" aria-hidden="true">{activeStaff ? initials : ""}</span>
            <span className="hidden min-w-0 flex-col items-start leading-tight lg:flex">
              <span className="max-w-[120px] truncate text-[13px] font-medium text-foreground">{activeStaff ? name : <InlineSkeleton className="w-16" label="Loading user" />}</span>
              {roleLabel(activeStaff?.role) !== name && <span className="text-[11px] text-muted-foreground">{roleLabel(activeStaff?.role)}</span>}
            </span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={8} className="w-60">
          <DropdownMenuLabel className="flex items-center gap-2.5 py-2">
            <span className="shell-avatar" aria-hidden="true">{initials}</span>
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-medium">{activeStaff ? name : <InlineSkeleton className="w-20" label="Loading user" />}</span>
              <span className="block text-[12px] font-normal text-muted-foreground">{roleLabel(activeStaff?.role) || "—"}</span>
            </span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {can("account.manage") && (
            <DropdownMenuItem onSelect={() => router.push("/account")}>
              <Settings className="mr-2 h-4 w-4" />Account settings
            </DropdownMenuItem>
          )}
          {shift.enabled && (shift.onShift ? (
            <>
              <DropdownMenuItem onSelect={() => shift.openCashDrop()}>
                <HandCoins className="mr-2 h-4 w-4" />Hand cash to owner
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => shift.openEnd()}>
                <Wallet className="mr-2 h-4 w-4" />End shift & count cash
              </DropdownMenuItem>
            </>
          ) : (
            <DropdownMenuItem onSelect={() => shift.openStart()}>
              <Wallet className="mr-2 h-4 w-4" />{shift.viewOnly ? "Make changes or start shift" : "Start shift"}
            </DropdownMenuItem>
          ))}
          {/* Hand over the cash drawer before the next person unlocks. */}
          <DropdownMenuItem onSelect={() => shift.beforeLeaving(() => setPinDialogOpen(true), true)}>
            <KeyRound className="mr-2 h-4 w-4" />Switch user (PIN)
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => shift.beforeLeaving(() => void logoutStaff())} className="text-red-300 focus:bg-red-500/10 focus:text-red-200">
            <LogOut className="mr-2 h-4 w-4" />Log out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={pinDialogOpen} onOpenChange={open=>{setPinDialogOpen(open);setPin("");}}>
        <DialogContent className="hx-pin-dialog">
          <div className="hx-pin-head">
            <span className="hx-pin-icon"><KeyRound className="h-6 w-6" /></span>
            <DialogTitle>Switch user</DialogTitle>
            <p>Enter the owner or staff PIN to switch who is using the dashboard.</p>
          </div>
          <PinCode value={pin} onChange={setPin} onEnter={()=>void handleSwitchUser()} revealable />
          <div className="hx-pin-actions">
            <button type="button" className="hx-button wide" onClick={() => {setPinDialogOpen(false);setPin("");}}>
              Cancel
            </button>
            <button type="button" className="hx-button primary wide" onClick={() => void handleSwitchUser()} disabled={pin.length !== 4}>
              <KeyRound className="h-4 w-4" />
              Switch
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
