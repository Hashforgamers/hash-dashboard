"use client"
import { useEffect, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useAccess } from "@/app/context/AccessContext"
import { useSubscription } from "@/hooks/useSubscription"
import { subscriptionApi } from "@/lib/api"
import { noticeText, shouldAsk, snoozeKey } from "@/lib/plan-notice"

const readSnooze = (key: string) => { try { return localStorage.getItem(key) } catch { return null } }

/** Asks whoever manages the subscription what to do once the cafe's plan is no longer sold. */
export function PlanNoticePrompt() {
  const { can } = useAccess()
  const { status, vendorId, refreshStatus } = useSubscription()
  const pathname = usePathname()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const notice = status?.plan_notice
  const key = notice && vendorId ? snoozeKey(vendorId, notice) : ""
  // The plans themselves are on these pages, so do not cover them.
  const onPlans = pathname.startsWith("/subscription") || pathname.startsWith("/account") || pathname.startsWith("/select-cafe")
  const ask = Boolean(key) && !onPlans && can("subscription.manage") && !notice?.kept

  // Wait for a free screen: never open over (or under) the start-shift screen, a bill or any other dialog.
  useEffect(() => {
    setOpen(false)
    if (!ask || !shouldAsk(notice, readSnooze(key))) return
    const timer = window.setInterval(() => {
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return
      window.clearInterval(timer)
      setOpen(true)
    }, 2000)
    return () => window.clearInterval(timer)
  }, [ask, key]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!notice || !vendorId || !ask) return null
  const text = noticeText(notice)

  const later = () => {
    try { localStorage.setItem(key, String(Date.now())) } catch { /* asks again on the next page */ }
    setOpen(false)
  }

  const keep = async () => {
    setBusy(true)
    try {
      await subscriptionApi.keepPlan(vendorId)
      setOpen(false)
      toast.success(`You are staying on ${notice.package_name}.`)
      await refreshStatus()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save your choice. Please try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) later() }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="leading-snug">{text.title}</DialogTitle>
          <DialogDescription>{text.body}</DialogDescription>
        </DialogHeader>
        <p className="text-sm">{text.after}</p>
        <DialogFooter className="gap-2 sm:space-x-0">
          <Button variant="ghost" disabled={busy} onClick={later}>Ask me tomorrow</Button>
          {notice.can_keep && <Button variant="outline" disabled={busy} onClick={() => void keep()}>{busy ? "Saving…" : `Keep ${notice.package_name}`}</Button>}
          <Button disabled={busy} onClick={() => { later(); router.push("/subscription") }}>See new plans</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
