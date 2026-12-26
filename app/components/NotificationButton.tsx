"use client"

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import {useAccess} from '@/app/context/AccessContext'
import {cafeCall} from '@/lib/cafe-api'
import { Bell } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { NotificationPanel } from './NotificationPanel'
import { useSocket } from '../context/SocketContext'
import { BOOKING_URL } from '@/src/config/env'
import { DASHBOARD_URL } from '@/src/config/env'
import { creditAuthHeaders } from '@/lib/credit-auth'
import { WHATSAPP_CREDITS_EVENT, WHATSAPP_TOP_UP_HREF, whatsappLowNotice, whatsappLowText, type WhatsAppLowNotification } from '@/lib/whatsapp-low'
import { addDismissed, dismissKey, pruneDismissed, readDismissed } from '@/lib/notification-dismissals'

type NotificationKind = "pay_at_cafe" | "meals_added" | "document_status" | "low_stock"

interface MealsAddedNotification {
  kind: "meals_added"
  notification_id: string
  emitted_at?: string
  bookingId: number
  vendorId: number
  userId?: number
  username?: string
  amount_added?: number
  settlement_status?: string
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

interface PayAtCafeQueueSummary {
  requested: number
  pending: number
  accepted: number
  rejected: number
  auto_accepted: number
  auto_rejected: number
}

interface NotificationButtonProps {
  vendorId: number | null
  onBookingAccepted?: (bookingData: any) => void
  latestBookingEvent?: any // ✅ NEW: Receive booking events from Dashboard
}

export function NotificationButton({
  vendorId,
  onBookingAccepted,
  latestBookingEvent // ✅ NEW: Booking events passed from Dashboard
}: NotificationButtonProps) {
  const {selectedCafeId,activeStaff,can}=useAccess()
  const [isOpen, setIsOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)
  const [connectionStatus, setConnectionStatus] = useState<'disconnected' | 'connected' | 'joined_room'>('disconnected')
  const [notifications, setNotifications] = useState<any[]>([])
  const [dismissed, setDismissed] = useState<string[]>([])
  const [whatsappLow, setWhatsappLow] = useState<WhatsAppLowNotification | null>(null)
  const visibleNotifications = useMemo(() => {
    const hidden = new Set(dismissed)
    return (whatsappLow ? [...notifications, whatsappLow] : notifications).filter((n) => !hidden.has(dismissKey(n)))
  }, [notifications, whatsappLow, dismissed])
  // Dismissed requests are only hidden here; they still need an answer elsewhere.
  const hiddenRequestCount = useMemo(() => {
    const isRequest = (n: any) => n.kind === "pay_at_cafe" || n.kind === "cafe_continuation"
    return notifications.filter(isRequest).length - visibleNotifications.filter(isRequest).length
  }, [notifications, visibleNotifications])

  useEffect(() => {
    setDismissed(vendorId ? readDismissed(vendorId) : [])
  }, [vendorId])
  const [payAtCafeSummary, setPayAtCafeSummary] = useState<PayAtCafeQueueSummary | null>(null)
  const [openPaymentQueueOnShow, setOpenPaymentQueueOnShow] = useState(false)

  useEffect(() => {
    const openNotifications = () => setIsOpen(true)
    const openQueue = () => { setOpenPaymentQueueOnShow(true); setIsOpen(true) }
    window.addEventListener("hash:open-notifications", openNotifications)
    window.addEventListener("hash:open-payment-queue", openQueue)
    return () => {
      window.removeEventListener("hash:open-notifications", openNotifications)
      window.removeEventListener("hash:open-payment-queue", openQueue)
    }
  }, [])

  useEffect(() => {
    if (!isOpen || !openPaymentQueueOnShow) return
    setOpenPaymentQueueOnShow(false)
    window.dispatchEvent(new Event("hash:show-payment-queue"))
  }, [isOpen, openPaymentQueueOnShow])

  const { socket, isConnected, joinVendor } = useSocket()


  useEffect(() => {
    setNotifications(prev=>prev.filter(n=>n.kind!=='cafe_continuation'))
    if(!selectedCafeId||!activeStaff)return
    let alive=true
    const refresh=async()=>{
      try {
        const data=await cafeCall<{requests:{id:string;user_id:number;minutes:number;amount:number;expires_at:string}[]}>(`/${selectedCafeId}/sessions/live?requests_only=1`)
        if(!alive)return
        const notices=data.requests.map(r=>({kind:'cafe_continuation',notification_id:`continuation-${r.id}`,vendorId:Number(selectedCafeId),
          userId:r.user_id,minutes:r.minutes,amount:r.amount,expiresAt:r.expires_at}))
        setDismissed(pruneDismissed(Number(selectedCafeId),'cafe_continuation',notices))
        setNotifications(prev=>[...notices,...prev.filter(n=>n.kind!=='cafe_continuation')])
      } catch { /* Live Sessions surfaces refresh errors; preserve existing notices offline. */ }
    }
    void refresh()
    const changed=(payload:{vendor_id?:number})=>{if(payload.vendor_id===Number(selectedCafeId))void refresh()}
    const poll=setInterval(()=>void refresh(),15000)
    const extended=()=>void refresh();socket?.on('session.updated',extended)
    socket?.on('cafe_session_updated',changed);socket?.on('connect',refresh)
    return()=>{alive=false;clearInterval(poll);socket?.off('session.updated',extended);socket?.off('cafe_session_updated',changed);socket?.off('connect',refresh)}
  },[selectedCafeId,activeStaff?.id,socket])

  // Low WhatsApp messages: only for people who can top up.
  const canTopUp = can('account.manage')
  useEffect(() => {
    setWhatsappLow(null)
    if (!vendorId || !canTopUp) return
    let alive = true
    const refresh = async () => {
      try {
        const response = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/whatsapp/low-messages`, { cache: 'no-store', headers: creditAuthHeaders() })
        if (!response.ok) return
        const notice = whatsappLowNotice((await response.json()).alert)
        if (!alive) return
        setDismissed(pruneDismissed(vendorId, 'whatsapp_low', notice ? [notice] : []))
        setWhatsappLow(notice)
      } catch { /* the next check tries again */ }
    }
    void refresh()
    const poll = setInterval(() => void refresh(), 5 * 60_000)
    window.addEventListener(WHATSAPP_CREDITS_EVENT, refresh)
    return () => { alive = false; clearInterval(poll); window.removeEventListener(WHATSAPP_CREDITS_EVENT, refresh) }
  }, [vendorId, canTopUp])

  // One computer notification per alert, so the owner sees it with the dashboard in the background.
  useEffect(() => {
    if (!vendorId || !whatsappLow || !('Notification' in window) || Notification.permission !== 'granted') return
    const storageKey = `whatsapp_low_notified_${vendorId}`
    try {
      if (localStorage.getItem(storageKey) === whatsappLow.notification_id) return
      localStorage.setItem(storageKey, whatsappLow.notification_id)
      const { title, body } = whatsappLowText(whatsappLow)
      const popup = new Notification(title, { body: `${body} Click to top up.`, icon: '/favicon.ico', tag: storageKey })
      popup.onclick = () => { window.focus(); window.location.href = WHATSAPP_TOP_UP_HREF; popup.close() }
    } catch { /* storage or notifications blocked: the bell still shows it */ }
  }, [vendorId, whatsappLow])

  const normalizeId = (value: any) => {
    if (value === null || value === undefined) return ""
    return String(value).trim()
  }

  const normalizeVendorId = (value: any): number | null => {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }

  const getPayAtCafeGroupKey = (notification: any) => {
    const batchId = normalizeId(notification?.batch_id || notification?.squad_details?.batch_id)
    if (batchId) return `batch:${batchId}`
    const bookingId = normalizeId(notification?.bookingId || notification?.booking_id)
    return bookingId ? `booking:${bookingId}` : ""
  }

  const isPendingPayAtCafeEvent = useCallback((payload: any) => {
    if (!payload || !vendorId) return false
    const incomingVendorId = normalizeVendorId(payload?.vendorId ?? payload?.vendor_id)
    if (incomingVendorId === null || incomingVendorId !== vendorId) return false

    const machineStatus = String(payload?.status ?? "").toLowerCase()
    const bookingStatus = String(payload?.booking_status ?? "").toLowerCase()
    const paymentUseCase = String(
      payload?.payment_use_case ?? payload?.paymentUseCase ?? payload?.mode_of_payment ?? ""
    ).toLowerCase()

    const isPendingRequest = machineStatus === "pending_acceptance" || bookingStatus === "pending_acceptance"
    const isPayAtCafe = paymentUseCase
      ? paymentUseCase.includes("pay_at_cafe") || paymentUseCase === "cash"
      : true

    return isPendingRequest && isPayAtCafe
  }, [vendorId])

  // Fetch existing pending bookings
  const fetchPendingBookings = useCallback(async () => {
    if (!vendorId) return

    try {
      let docNotifications: DocumentStatusNotification[] = []
      let lowStockNotifications: LowStockNotification[] = []
      try {
        const dashboardRes = await fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/dashboard`)
        const dashboardJson = await dashboardRes.json().catch(() => ({}))
        const alerts = Array.isArray(dashboardJson?.documentAlerts) ? dashboardJson.documentAlerts : []
        const lowStockAlerts = Array.isArray(dashboardJson?.lowStockAlerts) ? dashboardJson.lowStockAlerts : []
        docNotifications = alerts.map((alert: any, idx: number) => ({
          kind: "document_status",
          notification_id: `doc_${String(alert?.type || "status")}_${vendorId}_${idx}_${encodeURIComponent(String(alert?.message || ""))}`,
          emitted_at: new Date().toISOString(),
          vendorId: Number(vendorId),
          statusType: String(alert?.type || "").toLowerCase() === "verified" ? "verified" : "rejected",
          title: String(alert?.title || "Document Status"),
          message: String(alert?.message || "Document status changed."),
        }))
        lowStockNotifications = lowStockAlerts.map((alert: any, idx: number) => ({
          kind: "low_stock",
          notification_id: `low_stock_${vendorId}_${alert?.menu_id || idx}`,
          emitted_at: new Date().toISOString(),
          vendorId: Number(vendorId),
          menuId: Number(alert?.menu_id || 0),
          menuName: String(alert?.menu_name || "Menu item"),
          categoryId: Number(alert?.category_id || 0),
          categoryName: String(alert?.category_name || "Category"),
          stockQuantity: Number(alert?.stock_quantity || 0),
          stockUnit: String(alert?.stock_unit || "units"),
          lowStockThreshold: Number(alert?.low_stock_threshold || 0),
          severity: String(alert?.severity || "").toLowerCase() === "critical" ? "critical" : "low",
        }))
        if (dashboardRes.ok && Array.isArray(dashboardJson?.documentAlerts)) setDismissed(pruneDismissed(vendorId, "document_status", docNotifications))
        if (dashboardRes.ok && Array.isArray(dashboardJson?.lowStockAlerts)) setDismissed(pruneDismissed(vendorId, "low_stock", lowStockNotifications))
      } catch (docErr) {
        console.warn("NotificationButton: failed to fetch document alerts", docErr)
      }

      try {
        const now = new Date()
        const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
        const queueRes = await fetch(`${BOOKING_URL}/api/pay-at-cafe/queue-summary/${vendorId}?date=${dateStr}`)
        const queueJson = await queueRes.json().catch(() => ({}))
        if (queueRes.ok && queueJson?.success && queueJson?.summary) {
          setPayAtCafeSummary({
            requested: Number(queueJson.summary.requested || 0),
            pending: Number(queueJson.summary.pending || 0),
            accepted: Number(queueJson.summary.accepted || 0),
            rejected: Number(queueJson.summary.rejected || 0),
            auto_accepted: Number(queueJson.summary.auto_accepted || 0),
            auto_rejected: Number(queueJson.summary.auto_rejected || 0),
          })
        }
      } catch (queueErr) {
        console.warn("NotificationButton: failed to fetch queue summary", queueErr)
      }

      const response = await fetch(`${BOOKING_URL}/api/pay-at-cafe/pending/${vendorId}`)
      const data = await response.json()

      if (data.success && data.notifications) {
        const deduped = new Map<string, any>()
        data.notifications.forEach((n: any) => {
          const key = getPayAtCafeGroupKey(n) || `pay:${n.event_id || n.bookingId || Date.now()}`
          if (deduped.has(key)) return
          deduped.set(key, {
            ...n,
            kind: "pay_at_cafe",
            notification_id: `pay_${key}`,
          })
        })
        const mapped = Array.from(deduped.values())
        setDismissed(pruneDismissed(vendorId, "pay_at_cafe", mapped))
        setNotifications((prev) => {
          const mealNotices = prev.filter((n: any) => n.kind === "meals_added")
          const merged = [...mapped, ...mealNotices, ...docNotifications, ...lowStockNotifications]
          return merged
        })
      } else {
        setNotifications((prev) => {
          const mealNotices = prev.filter((n: any) => n.kind === "meals_added")
          const merged = [...mealNotices, ...docNotifications, ...lowStockNotifications]
          return merged
        })
      }
    } catch (error) {
      console.error('❌ NotificationButton: Error fetching pending bookings:', error)
    }
  }, [vendorId])

  useEffect(() => {
    const update = () => void fetchPendingBookings()
    window.addEventListener('pay-at-cafe-requests-updated', update)
    return () => window.removeEventListener('pay-at-cafe-requests-updated', update)
  }, [fetchPendingBookings])

  // Stable callback for when NotificationPanel accepts a booking
  const handleBookingAcceptedFromPanel = useCallback((bookingData: any) => {

    if (onBookingAccepted) {
      onBookingAccepted(bookingData)
    }
  }, [onBookingAccepted])

  // ✅ CRITICAL FIX: Listen to latestBookingEvent from Dashboard (via props)
  useEffect(() => {
    if (!latestBookingEvent) return


    // Check if this is a pay-at-cafe notification for our vendor
    const eventBatchId = latestBookingEvent.batch_id || latestBookingEvent?.squad_details?.batch_id
    if (isPendingPayAtCafeEvent(latestBookingEvent)) {
      // Always refetch pending list so batch totals + amount are accurate.
      void fetchPendingBookings()

      // Show browser notification
      if (typeof window !== "undefined" && 'Notification' in window && Notification.permission === 'granted') {
        try {
          const gameName =
            latestBookingEvent?.game?.game_name ||
            (typeof latestBookingEvent?.game === "string" ? latestBookingEvent.game : null) ||
            'a game'
          const username = latestBookingEvent?.username || latestBookingEvent?.user_name || "A customer"
          const fallbackAmount =
            latestBookingEvent?.total_amount ??
            latestBookingEvent?.slot_price?.single_slot_price ??
            latestBookingEvent?.slot_price ??
            latestBookingEvent?.game?.single_slot_price
          const notification = new Notification('New Pay at Cafe Request', {
          body: `${username} wants to book ${gameName} for ₹${fallbackAmount ?? 0}`,
          icon: '/favicon.ico',
          tag: `pay_at_cafe_${eventBatchId || latestBookingEvent.bookingId}`,
          requireInteraction: true
        })
          setTimeout(() => notification.close(), 10000)
        } catch (notifError) {
        }
      }
    } else {
      console.log('🚫 NotificationButton: Ignoring event - not a pay-at-cafe notification:', {
        eventVendorId: latestBookingEvent.vendorId ?? latestBookingEvent.vendor_id,
        ourVendorId: vendorId,
        status: latestBookingEvent.status ?? latestBookingEvent.booking_status,
        expectedStatus: 'pending_acceptance'
      })
    }
  }, [latestBookingEvent, vendorId, fetchPendingBookings, isPendingPayAtCafeEvent])

  // Fallback: consume booking events directly in case parent event handoff misses a payload variation.
  useEffect(() => {
    if (!socket || !isConnected || !vendorId) return

    const handleIncomingBooking = (payload: any) => {
      if (!isPendingPayAtCafeEvent(payload)) return
      void fetchPendingBookings()
    }

    socket.on('booking', handleIncomingBooking)
    return () => {
      socket.off('booking', handleIncomingBooking)
    }
  }, [socket, isConnected, vendorId, fetchPendingBookings, isPendingPayAtCafeEvent])

  // ✅ Socket event handling for removal events only (accept/reject)
  useEffect(() => {
    if (!socket || !isConnected || !vendorId) {
      setConnectionStatus('disconnected')
      return
    }


    setConnectionStatus('connected')
    joinVendor(vendorId)
    setConnectionStatus('joined_room')

    // Handle acceptance/rejection events (for removing notifications)
    const handlePayAtCafeAccepted = (data: any) => {
      setNotifications(prev => {
        const acceptedBatchId = normalizeId(data?.batch_id)
        const acceptedBookingId = normalizeId(data?.bookingId || data?.booking_id)
        const filtered = prev.filter((n: any) => {
          if (n.kind !== "pay_at_cafe") return true
          const nBatchId = normalizeId(n?.batch_id || n?.squad_details?.batch_id)
          const nBookingId = normalizeId(n?.bookingId || n?.booking_id)
          if (acceptedBatchId && nBatchId) return nBatchId !== acceptedBatchId
          return nBookingId !== acceptedBookingId
        })
        return filtered
      })
      fetchPendingBookings()
    }

    const handlePayAtCafeRejected = (data: any) => {
      setNotifications(prev => {
        const rejectedBatchId = normalizeId(data?.batch_id)
        const rejectedBookingId = normalizeId(data?.bookingId || data?.booking_id)
        const filtered = prev.filter((n: any) => {
          if (n.kind !== "pay_at_cafe") return true
          const nBatchId = normalizeId(n?.batch_id || n?.squad_details?.batch_id)
          const nBookingId = normalizeId(n?.bookingId || n?.booking_id)
          if (rejectedBatchId && nBatchId) return nBatchId !== rejectedBatchId
          return nBookingId !== rejectedBookingId
        })
        return filtered
      })
      fetchPendingBookings()
    }

    const handleBookingPaymentUpdate = (data: any) => {
      const eventVendorId = Number(data?.vendorId ?? data?.vendor_id)
      if (!eventVendorId || eventVendorId !== vendorId) return
      const eventType = String(data?.event || "").toLowerCase()
      if (eventType !== "meals_added") return
      const bookingId = Number(data?.bookingId ?? data?.booking_id)
      const amountAdded = Number(data?.amount_added || 0)
      const notification_id = data?.event_id || `meal_${bookingId}_${Date.now()}`
      setNotifications(prev => {
        const exists = prev.some(n =>
          n.kind === "meals_added" &&
          n.bookingId === bookingId &&
          Number(n.amount_added || 0) === amountAdded
        )
        if (exists) return prev
        return [
          {
            kind: "meals_added",
            notification_id,
            emitted_at: data?.emitted_at,
            bookingId,
            vendorId: eventVendorId,
            userId: data?.userId ?? data?.user_id,
            username: data?.username,
            amount_added: amountAdded,
            settlement_status: data?.settlement_status,
          },
          ...prev
        ]
      })
    }

    // Only listen to removal events via socket (new notifications come via props)
    socket.on('pay_at_cafe_accepted', handlePayAtCafeAccepted)
    socket.on('pay_at_cafe_rejected', handlePayAtCafeRejected)
    socket.on('booking_payment_update', handleBookingPaymentUpdate)

    // Request notification permission
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().then(permission => {
      })
    }

    return () => {
      socket.off('pay_at_cafe_accepted', handlePayAtCafeAccepted)
      socket.off('pay_at_cafe_rejected', handlePayAtCafeRejected)
      socket.off('booking_payment_update', handleBookingPaymentUpdate)
    }
  }, [socket, isConnected, vendorId, joinVendor, fetchPendingBookings])

  // Fetch pending bookings when vendorId is available
  useEffect(() => {
    if (vendorId) {
      void fetchPendingBookings()
    }
  }, [vendorId, fetchPendingBookings])

  // Refresh when opening panel so the user always sees the latest pending requests.
  useEffect(() => {
    if (!isOpen || !vendorId) return
    void fetchPendingBookings()
  }, [isOpen, vendorId, fetchPendingBookings])

  // Poll only while disconnected; socket events and reconnects reconcile the list.
  useEffect(() => {
    if (!vendorId) return
    const timer = window.setInterval(() => {
      if (!isConnected && !document.hidden && navigator.onLine) void fetchPendingBookings()
    }, 60000)
    return () => window.clearInterval(timer)
  }, [vendorId, isConnected, fetchPendingBookings])

  useEffect(() => {
    setUnreadCount(visibleNotifications.length)
  }, [visibleNotifications])

  // Re-fetch pending list after socket reconnect to avoid stale notifications
  useEffect(() => {
    if (!vendorId) return
    const handleReconnected = () => {
      fetchPendingBookings()
    }
    window.addEventListener("socket-reconnected", handleReconnected)
    return () => window.removeEventListener("socket-reconnected", handleReconnected)
  }, [vendorId, fetchPendingBookings])

  // Handle panel close
  const handleClose = () => {
    setIsOpen(false)
    setUnreadCount(0)
  }

  // Handle notification removal
  const handleRemoveNotification = (bookingId: number | string) => {
    const target = normalizeId(bookingId)
    setNotifications(prev => {
      const filtered = prev.filter((n: any) => {
        const bookingMatch = normalizeId(n?.bookingId || n?.booking_id)
        const notifMatch = normalizeId(n?.notification_id)
        const batchMatch = normalizeId(n?.batch_id || n?.squad_details?.batch_id)
        return bookingMatch !== target && notifMatch !== target && batchMatch !== target
      })
      return filtered
    })
  }

  const handleDismiss = (items: any[]) => {
    if (!vendorId) return
    // Meal notices live only in this page, so they are dropped instead of remembered.
    setNotifications(prev => prev.filter(n => n.kind !== "meals_added" || !items.includes(n)))
    setDismissed(addDismissed(vendorId, items.filter(n => n.kind !== "meals_added")))
  }

  // Get connection status color and text
  const getConnectionStatusInfo = () => {
    switch (connectionStatus) {
      case 'joined_room':
        return { color: 'bg-emerald-500', title: 'Connected - Live notifications active' }
      case 'connected':
        return { color: 'bg-amber-500', title: 'Connected - Joining vendor room...' }
      case 'disconnected':
        return { color: 'bg-red-500', title: 'Disconnected - Attempting to reconnect...' }
      default:
        return { color: 'bg-muted', title: 'Unknown status' }
    }
  }

  const statusInfo = getConnectionStatusInfo()

  return (
    <>
      <div className="relative">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setIsOpen(!isOpen)}
          aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
          data-shell-notify=""
          className="relative h-8 w-8 rounded-lg border-0 bg-transparent p-0 shadow-none transition-colors duration-200 hover:bg-white/[0.05]"
        >
          <Bell className={`w-4 h-4 ${
            unreadCount > 0
              ? 'text-amber-500 animate-pulse'
              : connectionStatus === 'joined_room'
                ? 'text-emerald-500'
                : 'text-muted-foreground'
          }`} />

          {unreadCount > 0 && (
            <Badge
              variant="destructive"
              className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center border-2 border-background px-1 text-[10px] font-semibold leading-none"
            >
              {unreadCount > 9 ? '9+' : unreadCount}
            </Badge>
          )}
        </Button>

        <div
          className={`pointer-events-none absolute bottom-1 right-1 h-2 w-2 rounded-full border border-background ${statusInfo.color} ${
            connectionStatus === 'disconnected' ? 'animate-pulse' : ''
          }`}
          title={statusInfo.title}
        />
      </div>

      <NotificationPanel
        vendorId={vendorId}
        isOpen={isOpen}
        onClose={handleClose}
        notifications={visibleNotifications}
        hiddenRequestCount={hiddenRequestCount}
        onDismiss={handleDismiss}
        payAtCafeSummary={payAtCafeSummary}
        onRemoveNotification={handleRemoveNotification}
        socket={socket}
        onBookingAccepted={handleBookingAcceptedFromPanel}
      />
    </>
  )
}
