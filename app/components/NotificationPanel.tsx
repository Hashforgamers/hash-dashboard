"use client"

import SessionExtensionWorkspace from './session-extension-workspace'
import { GamerName } from "@/app/components/gamer-profile-host"
import styles from './notification-panel.module.css'
import { creditAuthHeaders } from "@/lib/credit-auth"

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { createPortal } from 'react-dom'
import { Bell, MessageCircle, X, Check, Clock, User, Calendar, Wallet, Gamepad2, FileWarning, AlertTriangle, ArrowUpRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { BOOKING_URL } from '@/src/config/env'
import { WHATSAPP_TOP_UP_HREF, whatsappLowText, whatsappPackLabel, type WhatsAppLowNotification } from '@/lib/whatsapp-low'
import { useTimeFormat } from '@/app/hooks/useTimeFormat'


import { InlineSkeleton } from "@/components/ui/section-skeleton"

interface PayAtCafeNotification {
  kind?: "pay_at_cafe"
  notification_id?: string
  event_id: string
  emitted_at: string
  bookingId: number
  booking_ids?: number[]
  slotId: number
  slot_ids?: number[]
  vendorId: number
  userId: number
  username: string
  game: {
    vendor_id: number
    single_slot_price: number
    game_name: string
  }
  game_id: number
  consoleType: string
  consoleNumber: string
  date: string
  batch_id?: string
  slot_count?: number
  total_amount?: number
  slot_price: {
    vendor_id: number
    single_slot_price: number
    game_name: string
  }
  status: string
  statusLabel: string
  booking_status: string
  time: string
  processed_time: string
}

interface MealsAddedNotification {
  kind: "meals_added"
  notification_id: string
  emitted_at?: string
  bookingId: number
  vendorId: number
  username?: string
  amount_added?: number
}

interface DocumentStatusNotification {
  kind: "document_status"
  notification_id: string
  emitted_at?: string
  vendorId: number
  statusType: "verified" | "rejected"
  title: string
  message: string
}

interface LowStockNotification {
  kind: "low_stock"
  notification_id: string
  emitted_at?: string
  vendorId: number
  menuId: number
  menuName: string
  categoryId?: number
  categoryName?: string
  stockQuantity: number
  stockUnit: string
  lowStockThreshold: number
  severity?: "low" | "critical"
}

interface CafeContinuationNotification {
  kind:'cafe_continuation';notification_id:string;vendorId:number;userId:number;minutes:number;amount:number;expiresAt:string
}

type DashboardNotification = WhatsAppLowNotification | CafeContinuationNotification | PayAtCafeNotification | MealsAddedNotification | DocumentStatusNotification | LowStockNotification

interface PayAtCafeQueueSummary {
  requested: number
  pending: number
  accepted: number
  rejected: number
  auto_accepted: number
  auto_rejected: number
}

type QueueFilterMode = "single" | "range"
type QueueStatusKey = "requested" | "pending" | "accepted" | "rejected" | "auto_accepted" | "auto_rejected"

interface PayAtCafeQueueItem {
  booking_id: number
  user_id: number
  username: string
  phone?: string | null
  email?: string | null
  game_name: string
  date: string
  time: string
  amount: number
  action_source?: string | null
  action_at?: string | null
}

interface NotificationPanelProps {
  vendorId: number | null
  isOpen: boolean
  onClose: () => void
  notifications: DashboardNotification[]
  payAtCafeSummary?: PayAtCafeQueueSummary | null
  onRemoveNotification: (bookingId: number | string) => void
  /** Hides notices from this panel only. Requests stay pending. */
  onDismiss: (notifications: DashboardNotification[]) => void
  hiddenRequestCount: number
  socket?: any
  onBookingAccepted?: (bookingData: any) => void
}


export function NotificationPanel({
  vendorId,
  isOpen,
  onClose,
  notifications,
  payAtCafeSummary,
  onRemoveNotification,
  onDismiss,
  hiddenRequestCount,
  socket,
  onBookingAccepted
}: NotificationPanelProps) {
  const { time: showClock, range: showRange } = useTimeFormat()
  const [mounted, setMounted] = useState(false)
  const [processingAction, setProcessingAction] = useState<{
    bookingId: number | null
    action: 'accept' | 'reject' | null
  }>({
    bookingId: null,
    action: null
  })
  const todayStr = useMemo(() => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
  }, [])
  const [queueFilterMode, setQueueFilterMode] = useState<QueueFilterMode>("single")
  const [singleDate, setSingleDate] = useState(todayStr)
  const [startDate, setStartDate] = useState(todayStr)
  const [endDate, setEndDate] = useState(todayStr)
  const [queueSummary, setQueueSummary] = useState<PayAtCafeQueueSummary | null>(payAtCafeSummary || null)
  const [selectedQueueStatus, setSelectedQueueStatus] = useState<QueueStatusKey>("pending")
  const [queueItems, setQueueItems] = useState<PayAtCafeQueueItem[]>([])
  const [isQueueSummaryLoading, setIsQueueSummaryLoading] = useState(false)
  const [isQueueListLoading, setIsQueueListLoading] = useState(false)
  const [queueError, setQueueError] = useState<string | null>(null)
  const [isQueueOverlayOpen, setIsQueueOverlayOpen] = useState(false)
  const [queueActionProcessing, setQueueActionProcessing] = useState<{
    bookingId: number | null
    action: "accept" | "reject" | null
  }>({ bookingId: null, action: null })

  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const panelRef = useRef<HTMLDivElement>(null)
  const queueRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const openQueue = () => {
      setSelectedQueueStatus("pending")
      setIsQueueOverlayOpen(true)
    }
    window.addEventListener("hash:show-payment-queue", openQueue)
    return () => window.removeEventListener("hash:show-payment-queue", openQueue)
  }, [])
  useEffect(() => {
    if (!isOpen) return
    const previous = document.activeElement as HTMLElement | null
    const frame = requestAnimationFrame(() => (isQueueOverlayOpen ? queueRef : panelRef).current?.querySelector<HTMLButtonElement>('button')?.focus())
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); isQueueOverlayOpen ? setIsQueueOverlayOpen(false) : onCloseRef.current(); return }
      if (event.key !== 'Tab') return
      const root = (isQueueOverlayOpen ? queueRef : panelRef).current
      const controls = root?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), [tabindex="0"]')
      if (!controls?.length) return
      const first = controls[0], last = controls[controls.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', handleKey)
    return () => { cancelAnimationFrame(frame); document.removeEventListener('keydown', handleKey); previous?.focus() }
  }, [isOpen, isQueueOverlayOpen])

  useEffect(() => {
    setMounted(true)
    return () => setMounted(false)
  }, [])

  useEffect(() => {
    if (payAtCafeSummary) setQueueSummary(payAtCafeSummary)
  }, [payAtCafeSummary])

  const buildQueueFilterQuery = () => {
    const params = new URLSearchParams()
    if (queueFilterMode === "single") {
      if (!singleDate) return null
      params.set("date", singleDate)
    } else {
      if (!startDate || !endDate) return null
      params.set("start_date", startDate)
      params.set("end_date", endDate)
    }
    return params
  }

  const fetchQueueSummary = async () => {
    if (!vendorId) return
    const params = buildQueueFilterQuery()
    if (!params) {
      setQueueError("Please select date filter")
      return
    }

    try {
      setIsQueueSummaryLoading(true)
      setQueueError(null)
      const res = await fetch(`${BOOKING_URL}/api/pay-at-cafe/queue-summary/${vendorId}?${params.toString()}`)
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json?.success || !json?.summary) {
        throw new Error(json?.message || "Failed to load queue summary")
      }
      setQueueSummary({
        requested: Number(json.summary.requested || 0),
        pending: Number(json.summary.pending || 0),
        accepted: Number(json.summary.accepted || 0),
        rejected: Number(json.summary.rejected || 0),
        auto_accepted: Number(json.summary.auto_accepted || 0),
        auto_rejected: Number(json.summary.auto_rejected || 0),
      })
    } catch (err: any) {
      setQueueError(err?.message || "Failed to load queue summary")
    } finally {
      setIsQueueSummaryLoading(false)
    }
  }

  const fetchQueueList = async (status: QueueStatusKey) => {
    if (!vendorId) return
    const params = buildQueueFilterQuery()
    if (!params) {
      setQueueError("Please select date filter")
      return
    }

    try {
      setIsQueueListLoading(true)
      setQueueError(null)
      params.set("status", status)
      const res = await fetch(`${BOOKING_URL}/api/pay-at-cafe/queue-list/${vendorId}?${params.toString()}`)
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json?.success) {
        throw new Error(json?.message || "Failed to load queue list")
      }
      setQueueItems(Array.isArray(json.items) ? json.items : [])
    } catch (err: any) {
      setQueueError(err?.message || "Failed to load queue list")
    } finally {
      setIsQueueListLoading(false)
    }
  }

  useEffect(() => {
    if (!isOpen || !vendorId) return
    void fetchQueueSummary()
    void fetchQueueList(selectedQueueStatus)
  }, [isOpen, vendorId])

  useEffect(() => {
    if (!isOpen) setIsQueueOverlayOpen(false)
  }, [isOpen])


  const handleAccept = async (notification: PayAtCafeNotification) => {
    if (processingAction.bookingId) return

    try {
      setProcessingAction({ bookingId: notification.bookingId, action: 'accept' })


      const response = await fetch(`${BOOKING_URL}/api/pay-at-cafe/accept`, {
        method: 'POST',
        headers: creditAuthHeaders(),
        body: JSON.stringify({
          booking_id: notification.bookingId,
          vendor_id: vendorId,
          action_source: "manual_dashboard",
        })
      })

      const result = await response.json()

      if (response.ok && result.success) {
        onRemoveNotification(notification.bookingId)

        if (socket) {
          socket.emit('booking_accepted', {
            bookingId:      notification.bookingId,
            vendorId:       vendorId,
            userId:         notification.userId,
            username:       notification.username,
            game_id:        notification.game_id,
            consoleType:    notification.consoleType,
            date:           notification.date,
            time:           notification.time,
            status:         'Confirmed',
            booking_status: 'upcoming'
          })
        }

        if (onBookingAccepted) {
          const bookingData = {
            bookingId:   notification.bookingId,
            slotId:      notification.slotId,
            username:    notification.username,
            userId:      notification.userId,
            game:        notification.game.game_name,
            game_id:     notification.game_id,
            consoleType: notification.consoleType,
            date:        notification.date,
            time:        notification.time,
            status:      'Confirmed',
            statusLabel: 'Confirmed'
          }
          onBookingAccepted(bookingData)
        }

        if (result?.booking_ids?.length > 1 && typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("refresh-dashboard"))
        }

        // ✅ UPDATED: Toast correctly says payment is NOT done yet
        const collectAmount = notification.total_amount || notification.game.single_slot_price
        showToast('Booking accepted! Collect ₹' + collectAmount + ' after session completion.', 'success')
      } else {
        throw new Error(result.message || 'Failed to accept booking')
      }
    } catch (error) {
      console.error('Error accepting booking:', error)
      showToast('Error accepting booking. Please try again.', 'error')
    } finally {
      setProcessingAction({ bookingId: null, action: null })
    }
  }


  const handleReject = async (notification: PayAtCafeNotification) => {
    if (processingAction.bookingId) return

    try {
      setProcessingAction({ bookingId: notification.bookingId, action: 'reject' })


      const response = await fetch(`${BOOKING_URL}/api/pay-at-cafe/reject`, {
        method: 'POST',
        headers: creditAuthHeaders(),
        body: JSON.stringify({
          booking_id:       notification.bookingId,
          vendor_id:        vendorId,
          action_source:    "manual_dashboard",
          rejection_reason: 'Rejected by vendor'
        })
      })

      const result = await response.json()

      if (response.ok && result.success) {
        onRemoveNotification(notification.bookingId)
        if (result?.booking_ids?.length > 1 && typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("refresh-dashboard"))
        }
        showToast('Booking rejected and cancelled successfully!', 'success')
      } else {
        throw new Error(result.message || 'Failed to reject booking')
      }
    } catch (error) {
      console.error('Error rejecting booking:', error)
      showToast('Error rejecting booking. Please try again.', 'error')
    } finally {
      setProcessingAction({ bookingId: null, action: null })
    }
  }


  const formatRelativeTime = (dateString: string) => {
    const date = new Date(dateString)
    const now = new Date()
    const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000)

    if (diffInSeconds < 60) return 'Just now'
    if (diffInSeconds < 3600) return `${Math.floor(diffInSeconds / 60)}m ago`
    if (diffInSeconds < 86400) return `${Math.floor(diffInSeconds / 3600)}h ago`
    return `${Math.floor(diffInSeconds / 86400)}d ago`
  }


  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    const toast = document.createElement('div')
    toast.className = `fixed top-4 right-4 px-6 py-3 rounded-lg shadow-xl z-[10000] text-white font-medium transform transition-all duration-300 ${
      type === 'success' ? 'bg-emerald-500' : 'bg-red-500'
    }`
    toast.innerHTML = `
      <div class="flex items-center gap-2">
        <div class="w-2 h-2 rounded-full bg-white animate-pulse"></div>
        <span>${message}</span>
      </div>
    `
    document.body.appendChild(toast)
    setTimeout(() => document.body.removeChild(toast), 4000)
  }


  const formatDisplayDate = (dateString: string) => {
    const date = new Date(dateString)
    const today = new Date()
    const tomorrow = new Date(today)
    tomorrow.setDate(tomorrow.getDate() + 1)

    if (date.toDateString() === today.toDateString()) return 'Today'
    if (date.toDateString() === tomorrow.toDateString()) return 'Tomorrow'
    return date.toLocaleDateString('en-IN', {
      weekday: 'short',
      month: 'short',
      day: 'numeric'
    })
  }

  const parseTimeToMinutes = (time12h: string) => {
    const match = String(time12h || "").trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i)
    if (!match) return null
    const hour12 = Number(match[1])
    const minute = Number(match[2])
    const suffix = match[3].toUpperCase()
    if (!Number.isFinite(hour12) || !Number.isFinite(minute)) return null
    let hour24 = hour12 % 12
    if (suffix === "PM") hour24 += 12
    return (hour24 * 60) + minute
  }

  const getIstNow = () => {
    const now = new Date()
    const istDate = now.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
    const istTime = now.toLocaleTimeString("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
    const [h, m] = istTime.split(":").map((v) => Number(v))
    return {
      date: istDate,
      minutes: (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0),
    }
  }

  const isQueueItemPastInIST = (item: PayAtCafeQueueItem) => {
    const nowIst = getIstNow()
    const itemDate = String(item.date || "")
    if (!itemDate) return false
    if (itemDate < nowIst.date) return true
    if (itemDate > nowIst.date) return false
    const endSegment = String(item.time || "").split("-")[1]?.trim()
    const endMinutes = endSegment ? parseTimeToMinutes(endSegment) : null
    if (endMinutes === null) return false
    return endMinutes <= nowIst.minutes
  }

  const handleQueueBookingAction = async (item: PayAtCafeQueueItem, action: "accept" | "reject") => {
    if (!vendorId || queueActionProcessing.bookingId) return
    try {
      setQueueActionProcessing({ bookingId: item.booking_id, action })
      const endpoint = action === "accept" ? "accept" : "reject"
      const payload: any = {
        booking_id: item.booking_id,
        vendor_id: vendorId,
        action_source: "manual_dashboard",
      }
      if (action === "reject") payload.rejection_reason = "Rejected by vendor"
      const response = await fetch(`${BOOKING_URL}/api/pay-at-cafe/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result?.success) {
        throw new Error(result?.message || `Failed to ${action} booking`)
      }
      showToast(`Booking ${action === "accept" ? "accepted" : "rejected"} successfully`, "success")
      onRemoveNotification(item.booking_id)
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("refresh-dashboard"))
      }
      await fetchQueueSummary()
      await fetchQueueList(selectedQueueStatus)
    } catch (error) {
      console.error(`Error performing ${action} from queue overlay:`, error)
      showToast(`Unable to ${action} booking`, "error")
    } finally {
      setQueueActionProcessing({ bookingId: null, action: null })
    }
  }


  const notificationCount = notifications.length
  const queueStatusCards: Array<{
    key: QueueStatusKey
    label: string
    value: number
    valueClass: string
  }> = [
    { key: "requested", label: "Requested", value: Number(queueSummary?.requested || 0), valueClass: "text-foreground" },
    { key: "accepted", label: "Accepted", value: Number(queueSummary?.accepted || 0), valueClass: "text-emerald-300" },
    { key: "rejected", label: "Rejected", value: Number(queueSummary?.rejected || 0), valueClass: "text-red-300" },
    { key: "pending", label: "Pending", value: Number(queueSummary?.pending || 0), valueClass: "text-amber-300" },
    { key: "auto_accepted", label: "Auto Accepted", value: Number(queueSummary?.auto_accepted || 0), valueClass: "text-emerald-300" },
    { key: "auto_rejected", label: "Auto Rejected", value: Number(queueSummary?.auto_rejected || 0), valueClass: "text-red-300" },
  ]


  const dismissRequest = (notification: DashboardNotification) => (
    <Button type="button" variant="ghost" size="sm" onClick={() => onDismiss([notification])}
      aria-label="Dismiss, request stays pending" title="Dismiss (the request stays pending)"
      className="h-7 w-7 rounded-full p-0 text-muted-foreground hover:bg-primary/15 hover:text-primary">
      <X className="h-3.5 w-3.5" />
    </Button>
  )

  const panelContent = (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-[30000] bg-black/60 backdrop-blur-sm"
          />

          {/* Notification Panel */}
          <motion.div
            initial={{ y: -100, opacity: 0, scale: 0.95 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -100, opacity: 0, scale: 0.95 }}
            transition={{ type: "spring", damping: 25, stiffness: 300 }}
            className={styles.panel}
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="notification-panel-title"
          >
            {/* Header */}
            <div className={styles.header}>
              <div>
                <div className={styles.heading}>
                  <h3 id="notification-panel-title" className={styles.title}>Notifications</h3>
                  {notificationCount > 0 && <span className={styles.count} aria-label={`${notificationCount} account alerts`}>{notificationCount}</span>}
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={onClose}
                aria-label="Close notifications"
                className="h-8 w-8 rounded-full p-0 text-muted-foreground hover:bg-primary/15 hover:text-primary"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>

            {/* Content */}
            <div className={styles.body}>
              <div className={styles.queue}>
                <div className={styles.sectionHead}>
                  <p className={styles.sectionTitle}>
                    <Wallet size={14} /> Payment queue
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    onClick={async () => {
                      setIsQueueOverlayOpen(true)
                      await fetchQueueSummary()
                      await fetchQueueList(selectedQueueStatus)
                    }}
                    variant="ghost"
                    className={styles.queueLink}
                  >
                    View queue <ArrowUpRight size={13} />
                  </Button>
                </div>
                <div className={styles.stats}>
                  {queueStatusCards.map((card) => {
                    return (
                      <button
                        type="button"
                        key={card.key}
                        className={styles.stat}
                        aria-label={`${card.label}: ${card.value}. Open payment queue`}
                        onClick={async () => {
                          setSelectedQueueStatus(card.key)
                          setIsQueueOverlayOpen(true)
                          await fetchQueueList(card.key)
                        }}
                      >
                        <span className={styles.statLabel}>{card.label}</span>
                        <div className={`${styles.statValue} ${card.valueClass}`}>
                          {card.value}
                        </div>
                      </button>
                    )
                  })}
                </div>

                {queueError && (
                  <p className="mt-1 text-xs text-red-300">{queueError}</p>
                )}
                {(isQueueSummaryLoading || isQueueListLoading) && (
                  <InlineSkeleton className="mt-1 w-20" label="Loading queue" />
                )}
              </div>

              {notifications.length > 0 && (
                <div className={styles.sectionHead}>
                  <p className={styles.sectionTitle}><Bell size={14} /> Alerts</p>
                  <Button type="button" variant="ghost" size="sm" className={styles.queueLink}
                    onClick={() => { onDismiss(notifications); panelRef.current?.querySelector<HTMLButtonElement>('button')?.focus() }}>
                    Clear all
                  </Button>
                </div>
              )}

              {notifications.length === 0 ? (
                <div className="dashboard-module-card rounded-lg border border-border bg-card px-3 py-5 text-center">
                  <div className="mx-auto mb-2 flex h-8 w-8 items-center justify-center rounded-full border border-border bg-muted/70">
                    <Bell className="h-4 w-4 text-muted-foreground opacity-70" />
                  </div>
                  <h4 className="text-xs font-medium text-muted-foreground">No account alerts</h4>
                </div>
              ) : (
                <div className="space-y-2">
                  {notifications.map((notification, index) => {
                    if(notification.kind==='cafe_continuation') {
                      return <div key={notification.notification_id} role="status" className="dashboard-module-card rounded-lg border border-amber-400/35 p-3">
                        <div className="flex items-center justify-between"><p className="text-sm font-semibold">Owner approval needed</p>{dismissRequest(notification)}</div>
                        <p className="mt-1 text-xs">Gamer {notification.userId} requests {notification.minutes} more minutes for ₹{(notification.amount/100).toFixed(2)}, payable after play.</p>
                        <p className="mt-1 text-xs">Review in Live Sessions. Expires {showClock(new Date(notification.expiresAt))}.</p>
                        <Button variant="outline" className="mt-2 h-8 text-xs" onClick={()=>{onClose();window.location.href='/';}}>Open live sessions</Button>
                      </div>
                    }
                    if (notification.kind === "whatsapp_low") {
                      const { title, body } = whatsappLowText(notification)
                      const out = notification.level === "out"
                      return (
                        <div key={notification.notification_id} role="status"
                          className={`${styles.alertCard} dashboard-module-card rounded-lg border p-3 ${out ? "border-red-400/35 bg-red-500/10" : "border-amber-400/35 bg-amber-500/10"}`}>
                          <div className="flex items-center gap-2">
                            <MessageCircle className={`h-4 w-4 shrink-0 ${out ? "text-red-300" : "text-amber-300"}`} />
                            <p className={`text-sm font-semibold ${out ? "text-red-100" : "text-amber-100"}`}>{title}</p>
                          </div>
                          <p className={`mt-2 text-xs ${out ? "text-red-100/90" : "text-amber-100/90"}`}>{body}</p>
                          <div className="mt-3 flex flex-wrap justify-end gap-2">
                            <Button variant="outline" className="h-8 border-border bg-muted/30 text-xs text-foreground hover:bg-muted/50" onClick={() => onDismiss([notification])}>
                              Dismiss
                            </Button>
                            <Button variant="soft-success" size="sm" onClick={() => { onClose(); window.location.href = WHATSAPP_TOP_UP_HREF }}>
                              {whatsappPackLabel(notification)} <ArrowUpRight size={13} />
                            </Button>
                          </div>
                        </div>
                      )
                    }
                    const isMealNotice = (notification as any)?.kind === "meals_added"
                    const isThisBookingProcessing = !isMealNotice && processingAction.bookingId === (notification as any).bookingId
                    const isAcceptProcessing = isThisBookingProcessing && processingAction.action === 'accept'
                    const isRejectProcessing = isThisBookingProcessing && processingAction.action === 'reject'

                    if (isMealNotice) {
                      const mealNotice = notification as MealsAddedNotification
                      return (
                        <motion.div
                          key={mealNotice.notification_id}
                          initial={{ opacity: 0, y: 20 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, x: 20 }}
                          transition={{ delay: index * 0.05 }}
                          className="dashboard-module-card rounded-lg p-3 transition-all duration-200"
                        >
                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <div>
                                <p className="text-sm font-semibold text-foreground">Meals Added</p>
                                {mealNotice.emitted_at && (
                                  <p className="text-xs text-muted-foreground">
                                    {formatRelativeTime(mealNotice.emitted_at)}
                                  </p>
                                )}
                              </div>
                              <Badge
                                variant="outline"
                                className="flex items-center gap-1 border-primary/50 bg-primary/10 text-xs text-primary"
                              >
                                <Wallet className="w-3 h-3" />
                                Pending
                              </Badge>
                            </div>
                            <div className="flex items-center gap-2 text-sm text-foreground">
                              <User className="w-4 h-4 text-muted-foreground" />
                              <span className="font-medium text-foreground">{mealNotice.username || "Customer"}</span>
                              <span className="text-xs text-muted-foreground">added meals</span>
                            </div>
                            <div className="rounded-lg border border-primary/40 bg-primary/10 p-3 text-center">
                              <span className="text-xs text-primary">Amount to collect</span>
                              <div className="text-base font-semibold tabular-nums text-primary">
                                ₹{Number(mealNotice.amount_added || 0).toFixed(0)}
                              </div>
                            </div>
                            <div className="flex justify-end">
                              <Button variant="soft-info" size="sm"
                                
                                onClick={() => onDismiss([mealNotice])}
                              >
                                Dismiss
                              </Button>
                            </div>
                          </div>
                        </motion.div>
                      )
                    }

                    const isDocumentNotice = (notification as any)?.kind === "document_status"
                    if (isDocumentNotice) {
                      const docNotice = notification as DocumentStatusNotification
                      const isVerified = docNotice.statusType === "verified"
                      return (
                        <motion.div
                          key={docNotice.notification_id}
                          initial={{ opacity: 0, y: 20 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, x: 20 }}
                          transition={{ delay: index * 0.05 }}
                          className={`${styles.alertCard} dashboard-module-card rounded-lg p-3 transition-all duration-200 ${
                            isVerified
                              ? "border border-emerald-400/35 bg-emerald-500/10"
                              : "border border-red-400/35 bg-red-500/10"
                          }`}
                        >
                          <div className="space-y-2">
                            <div className="flex items-center gap-2">
                              <FileWarning className={`h-4 w-4 ${isVerified ? "text-emerald-300" : "text-red-300"}`} />
                              <p className={`text-sm font-semibold ${isVerified ? "text-emerald-100" : "text-red-100"}`}>{docNotice.title}</p>
                            </div>
                            <p className={`text-xs ${isVerified ? "text-emerald-100/90" : "text-red-100/90"}`}>{docNotice.message}</p>
                            <div className="flex justify-end gap-2">
                              <Button
                                variant={isVerified ? "soft-success" : "soft-danger"} size="sm"
                                
                                onClick={() => {
                                  onClose()
                                  if (typeof window !== "undefined") {
                                    window.location.href = "/account"
                                  }
                                }}
                              >
                                Review document <ArrowUpRight size={13} />
                              </Button>
                              <Button
                                variant="outline"
                                className="h-8 border-border bg-muted/30 text-xs text-foreground hover:bg-muted/50"
                                onClick={() => onDismiss([docNotice])}
                              >
                                Dismiss
                              </Button>
                            </div>
                          </div>
                        </motion.div>
                      )
                    }

                    const isLowStockNotice = (notification as any)?.kind === "low_stock"
                    if (isLowStockNotice) {
                      const lowStockNotice = notification as LowStockNotification
                      const isCritical = lowStockNotice.severity === "critical"
                      return (
                        <motion.div
                          key={lowStockNotice.notification_id}
                          initial={{ opacity: 0, y: 20 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, x: 20 }}
                          transition={{ delay: index * 0.05 }}
                          className={`${styles.alertCard} dashboard-module-card rounded-lg p-3 transition-all duration-200 ${
                            isCritical
                              ? "border border-red-400/35 bg-red-500/10"
                              : "border border-amber-400/35 bg-amber-500/10"
                          }`}
                        >
                          <div className="space-y-2">
                            <div className="flex items-center gap-2">
                              <AlertTriangle className={`h-4 w-4 ${isCritical ? "text-red-300" : "text-amber-300"}`} />
                              <p className={`text-sm font-semibold ${isCritical ? "text-red-100" : "text-amber-100"}`}>Low Stock Alert</p>
                            </div>
                            <p className={`text-xs ${isCritical ? "text-red-100/90" : "text-amber-100/90"}`}>
                              {lowStockNotice.menuName} ({lowStockNotice.categoryName || "Category"})
                            </p>
                            <p className={`text-xs ${isCritical ? "text-red-100/90" : "text-amber-100/90"}`}>
                              Stock: {lowStockNotice.stockQuantity} {lowStockNotice.stockUnit} | Threshold: {lowStockNotice.lowStockThreshold}
                            </p>
                            <div className="flex justify-end gap-2">
                              <Button
                                variant={isCritical ? "soft-danger" : "soft-warning"} size="sm"
                                
                                onClick={() => {
                                  onClose()
                                  if (typeof window !== "undefined") {
                                    window.location.href = "/manage-extraservice?extra_mode=table"
                                  }
                                }}
                              >
                                Restock
                              </Button>
                              <Button
                                variant="outline"
                                className="h-8 border-border bg-muted/30 text-xs text-foreground hover:bg-muted/50"
                                onClick={() => onDismiss([lowStockNotice])}
                              >
                                Dismiss
                              </Button>
                            </div>
                          </div>
                        </motion.div>
                      )
                    }

                    const payNotice = notification as PayAtCafeNotification
                    return (
                      <motion.div
                        key={payNotice.notification_id || payNotice.event_id}
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, x: 20 }}
                        transition={{ delay: index * 0.1 }}
                        className={`${styles.alertCard} dashboard-module-card rounded-lg p-3 transition-all duration-200 ${
                          isThisBookingProcessing ? 'opacity-75' : ''
                        }`}
                      >
                        <div className="space-y-2">

                          {/* Header Row */}
                          <div className="flex items-center justify-between">
                            <div>
                              <p className="text-sm font-semibold text-foreground">Pay at Cafe Request</p>
                              <p className="text-xs text-muted-foreground">
                                {formatRelativeTime(payNotice.emitted_at)}
                              </p>
                            </div>
                            {/* ✅ CHANGED: "To Be Paid" badge instead of plain dot */}
                            <div className="flex items-center gap-1">
                              <Badge
                                variant="outline"
                                className="flex items-center gap-1 border-amber-400/50 bg-amber-500/10 text-xs text-amber-300"
                              >
                                <Wallet className="w-3 h-3" />
                                To Be Paid
                              </Badge>
                              {dismissRequest(payNotice)}
                            </div>
                          </div>

                          {/* Customer Name */}
                          <div className="flex items-center gap-2">
                            <User className="w-4 h-4 text-muted-foreground" />
                            <GamerName userId={payNotice.userId} name={payNotice.username} booking={{ bookingId: payNotice.bookingId }} className="font-medium text-foreground" />
                            <span className="text-xs text-muted-foreground">wants to book</span>
                            {payNotice.slot_count && payNotice.slot_count > 1 && (
                              <span className="rounded-full border border-amber-400/40 bg-amber-500/10 px-2 py-0.5 text-xs font-semibold text-amber-200">
                                {payNotice.slot_count} slots
                              </span>
                            )}
                          </div>

                          {/* Game + Console */}
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="rounded-full border border-primary/35 bg-primary/10 px-2 py-0.5 text-primary">
                              {payNotice.game?.game_name || "Gaming Session"}
                            </span>
                            <span className="flex items-center gap-1 rounded-full border border-border bg-muted/80 px-2 py-0.5 text-muted-foreground">
                              <Gamepad2 className="h-3 w-3 text-red-400" />
                              {payNotice.consoleType || "Console"}
                            </span>
                          </div>

                          {/* Time and Date */}
                          <div className="flex items-center gap-3 text-xs text-foreground">
                            <div className="flex items-center gap-1">
                              <Clock className="w-3 h-3 text-muted-foreground" />
                              <span>{showRange(payNotice.time)}</span>
                            </div>
                            <div className="flex items-center gap-1">
                              <Calendar className="w-3 h-3 text-muted-foreground" />
                              <span>{formatDisplayDate(payNotice.date)}</span>
                            </div>
                          </div>

                          {/* ✅ CHANGED: Orange box clearly showing "To Be Paid", not green "Paid" */}
                          <div className="flex flex-wrap items-center justify-between gap-1 rounded-md border border-amber-400/25 bg-amber-500/5 px-2.5 py-2">
                            <p className="mb-1 text-center text-xs font-medium text-amber-300">
                              To collect
                            </p>
                            <div className="text-center">
                              <span className="text-base font-semibold tabular-nums text-amber-300">
                                ₹{payNotice.total_amount ?? payNotice.game.single_slot_price}
                              </span>
                            </div>
                            {/* ✅ NEW: Subtle reminder so vendor knows what to do */}
                            <p className="w-full text-xs text-muted-foreground">
                              Collect after session completion
                            </p>
                          </div>

                          {/* Action Buttons */}
                          <div className="flex gap-2">
                            <Button
                              onClick={() => handleAccept(payNotice)}
                              disabled={isThisBookingProcessing}
                              className="h-8 flex-1 dashboard-btn-primary text-xs"
                            >
                              {isAcceptProcessing ? (
                                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin mr-2" />
                              ) : (
                                <Check className="w-4 h-4 mr-2" />
                              )}
                              {isAcceptProcessing ? 'Accepting...' : 'Accept'}
                            </Button>
                            <Button variant="soft-danger"
                              onClick={() => handleReject(payNotice)}
                              disabled={isThisBookingProcessing} className="flex-1">
                              {isRejectProcessing ? (
                                <div className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-red-200 border-t-transparent" />
                              ) : (
                                <X className="mr-2 h-4 w-4" />
                              )}
                              {isRejectProcessing ? 'Rejecting...' : 'Reject'}
                            </Button>
                          </div>

                        </div>
                      </motion.div>
                    )
                  })}
                </div>
              )}
              {hiddenRequestCount > 0 && (
                <p role="status" className="mt-2 text-center text-xs text-muted-foreground">
                  {hiddenRequestCount === 1 ? "1 dismissed request is" : `${hiddenRequestCount} dismissed requests are`} still waiting for an answer on the Overview page.
                </p>
              )}
              <SessionExtensionWorkspace/>
            </div>
          </motion.div>

          <AnimatePresence>
            {isQueueOverlayOpen && (
              <>
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setIsQueueOverlayOpen(false)}
                  className="fixed inset-0 z-[30020] bg-black/60 backdrop-blur-sm"
                />
                <motion.div
                  initial={{ opacity: 0, y: 12, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 12, scale: 0.98 }}
                  onClick={() => setIsQueueOverlayOpen(false)}
                  className="fixed inset-0 z-[30030] flex items-center justify-center p-4"
                >
                  <div
                    ref={queueRef}
                    className="dashboard-module-panel w-[min(42rem,calc(100vw-2rem))] max-h-[78vh] overflow-hidden rounded-lg border border-border bg-background"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between border-b border-border bg-muted/30 px-4 py-3">
                      <div className="flex items-center gap-2">
                        <h4 className="dash-title !text-sm">Payment queue</h4>
                        <Badge className="border border-primary/35 bg-primary/10 text-primary text-xs">
                          {queueFilterMode === "single" ? singleDate : `${startDate} to ${endDate}`}
                        </Badge>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setIsQueueOverlayOpen(false)}
                        aria-label="Close payment queue"
                        className="h-7 w-7 rounded-full p-0 text-muted-foreground hover:bg-primary/10"
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>

                    <div className="max-h-[66vh] space-y-2 overflow-y-auto p-3">
                      <div className="rounded-lg border border-border bg-muted/20 p-3">
                        <div className="mb-2 flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant={queueFilterMode === "single" ? "default" : "outline"}
                            onClick={() => setQueueFilterMode("single")}
                            className={`h-7 px-2 text-xs ${queueFilterMode === "single" ? "dashboard-btn-primary" : "border-border bg-muted/40 text-muted-foreground"}`}
                          >
                            Single Date
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={queueFilterMode === "range" ? "default" : "outline"}
                            onClick={() => setQueueFilterMode("range")}
                            className={`h-7 px-2 text-xs ${queueFilterMode === "range" ? "dashboard-btn-primary" : "border-border bg-muted/40 text-muted-foreground"}`}
                          >
                            Date Range
                          </Button>
                        </div>
                        <div className="flex flex-wrap items-end gap-2">
                          {queueFilterMode === "single" ? (
                            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                              Date
                              <input
                                type="date"
                                value={singleDate}
                                onChange={(e) => setSingleDate(e.target.value)}
                                className="h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground"
                              />
                            </label>
                          ) : (
                            <>
                              <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                                Start
                                <input
                                  type="date"
                                  value={startDate}
                                  onChange={(e) => setStartDate(e.target.value)}
                                  className="h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground"
                                />
                              </label>
                              <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                                End
                                <input
                                  type="date"
                                  value={endDate}
                                  onChange={(e) => setEndDate(e.target.value)}
                                  className="h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground"
                                />
                              </label>
                            </>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            onClick={async () => {
                              await fetchQueueSummary()
                              await fetchQueueList(selectedQueueStatus)
                            }}
                            className="h-8 dashboard-btn-primary text-xs"
                            disabled={isQueueSummaryLoading || isQueueListLoading}
                          >
                            Apply
                          </Button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs md:grid-cols-3">
                      {queueStatusCards.map((card) => {
                        const isActive = selectedQueueStatus === card.key
                        return (
                          <button
                            type="button"
                            key={card.key}
                            className={`rounded-md border px-2 py-1 text-left transition ${
                              isActive
                                ? "border-primary/45 bg-primary/15"
                                : "border-border bg-muted/40 hover:border-border"
                            }`}
                            onClick={async () => {
                              setSelectedQueueStatus(card.key)
                              await fetchQueueList(card.key)
                            }}
                          >
                            <span className="text-muted-foreground">{card.label}</span>
                            <div className={`font-semibold underline decoration-dotted underline-offset-2 ${card.valueClass}`}>
                              {card.value}
                            </div>
                          </button>
                        )
                      })}
                    </div>

                    {queueError && <p className="text-xs text-red-300">{queueError}</p>}

                    <div className="rounded-lg border border-border bg-muted/20 p-3">
                      <div className="mb-2 flex items-center justify-between">
                        <p className="text-xs font-medium text-primary">
                          {queueStatusCards.find((c) => c.key === selectedQueueStatus)?.label} List
                        </p>
                        <Badge className="border border-primary/40 bg-primary/15 text-primary text-xs">
                          {queueItems.length}
                        </Badge>
                      </div>
                      {queueItems.length === 0 ? (
                        <p className="text-xs text-muted-foreground">No matching bookings.</p>
                      ) : (
                        <div className="space-y-2">
                          {queueItems.map((item) => {
                            const isPastPending = selectedQueueStatus === "pending" && isQueueItemPastInIST(item)
                            const isItemProcessing = queueActionProcessing.bookingId === item.booking_id
                            return (
                              <div key={`${selectedQueueStatus}-${item.booking_id}`} className="rounded-md border border-border bg-muted/30 p-2 text-xs">
                                <div className="flex items-center justify-between gap-2">
                                  <GamerName userId={item.user_id} name={item.username} booking={{ bookingId: item.booking_id, console: item.game_name, when: `${formatDisplayDate(item.date)} · ${showRange(item.time)}`, phone: item.phone || null, email: item.email || null, amount: Number(item.amount || 0) }} className="font-semibold text-foreground" />
                                  <span className="font-semibold text-amber-300">₹{Number(item.amount || 0).toFixed(0)}</span>
                                </div>
                                <p className="text-muted-foreground">{item.game_name}</p>
                                <p className="text-muted-foreground">{formatDisplayDate(item.date)} • {showRange(item.time)}</p>
                                <div className="mt-1 flex flex-wrap gap-3 text-muted-foreground">
                                  <span>Phone: {item.phone || "-"}</span>
                                  <span className="min-w-0 break-all">Email: {item.email || "-"}</span>
                                </div>
                                {selectedQueueStatus === "pending" && (
                                  <div className="mt-2 flex gap-2">
                                    {!isPastPending && (
                                      <Button
                                        type="button"
                                        onClick={() => handleQueueBookingAction(item, "accept")}
                                        disabled={isItemProcessing}
                                        className="h-7 dashboard-btn-primary px-2 text-xs"
                                      >
                                        {isItemProcessing && queueActionProcessing.action === "accept" ? "Accepting..." : "Accept"}
                                      </Button>
                                    )}
                                    <Button variant="soft-danger" size="sm"
                                      type="button"
                                      onClick={() => handleQueueBookingAction(item, "reject")}
                                      disabled={isItemProcessing}>
                                      {isItemProcessing && queueActionProcessing.action === "reject" ? "Rejecting..." : "Reject"}
                                    </Button>
                                    {isPastPending && (
                                      <span className="self-center text-xs text-amber-300">
                                        Past session (IST): reject only
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                  </div>
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </>
      )}
    </AnimatePresence>
  )

  if (!mounted) return null
  return createPortal(panelContent, document.body)
}
