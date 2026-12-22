"use client"
import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { useAccess } from "@/app/context/AccessContext"
import { useSocket } from "@/app/context/SocketContext"
import { deskNotice } from "@/lib/tv-desk"

/** A player asking for help or food must be seen whichever page the desk has open. */
export default function TvDeskNotices() {
  const router = useRouter()
  const { selectedCafeId, activeStaff, can } = useAccess()
  const { socket } = useSocket()
  const floor = !!activeStaff && can("gaming.manage"), orders = floor && can("booking.manage")

  useEffect(() => {
    if (!socket || !selectedCafeId) return
    const events = [...(floor ? ["help_request.created", "tv.alert.created", "tv.controller.changed"] : []), ...(orders ? ["order.created"] : [])]
    const handlers = events.map(name => [name, (payload: { vendorId?: number }) => {
      if (Number(payload?.vendorId) !== Number(selectedCafeId)) return
      const notice = deskNotice(name, payload)
      if (!notice) return
      if (name === "tv.controller.changed") { toast.success(notice.title); return }
      toast[notice.urgent ? "info" : "warning"](notice.title, {
        description: notice.detail, duration: notice.urgent ? 30000 : 12000,
        action: { label: "Open", onClick: () => router.push("/ps-tv?tab=requests") },
      })
    }] as const)
    handlers.forEach(([name, fn]) => socket.on(name, fn))
    return () => handlers.forEach(([name, fn]) => { socket.off(name, fn) })
  }, [socket, selectedCafeId, floor, orders, router])
  return null
}
