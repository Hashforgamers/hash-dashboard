"use client"
import NumberFlow from "@number-flow/react"

import React, { useCallback, useEffect, useRef, useState } from "react"
import { Card, CardContent } from "@/components/ui/card"
import SlotManagement from "./newSlot"
import { OverviewBoard } from "./dashboard/overview-board"
import dynamic from "next/dynamic"
import { motion } from "framer-motion"
import {
  IndianRupee, CalendarCheck, WalletCards, Eye, EyeOff,
  TrendingUp, Lock, MonitorPlay, ExternalLink, Ticket, UtensilsCrossed
} from 'lucide-react'
import { useDashboardData } from "@/app/context/DashboardDataContext"
import { useAccess } from "@/app/context/AccessContext"
import { DashboardSkeleton } from "@/components/ui/section-skeleton"
import { useSocket } from "../context/SocketContext"
import { useSubscription } from "@/hooks/useSubscription"
import { useRouter, useSearchParams } from "next/navigation"
import { ProfileCompletion } from "./profile-completion"
import { DeskAddGamer } from "./desk-add-gamer"
import { DeskFindBooking } from "./desk-find-booking"
import { requestStationBooking } from "./station-map/station-map-view"
import { setPendingConsoleBooking } from "@/app/lib/cafe-shortcuts"
import { HashLoader } from "@/components/ui/hash-loader"

const DashboardWallet = dynamic(
  () => import('./cafe-wallet-workspace').then(module => module.CafeWalletWorkspace),
  { loading: () => <HashLoader label="Loading wallet…" /> }
)

const DeskMealSale = dynamic(
  () => import('./desk-meal-sale'),
  { loading: () => <p role="status" className="p-3 text-xs text-muted-foreground">Loading menu…</p> }
)

const DeskPassSale = dynamic(
  () => import('./desk-pass-sale'),
  { loading: () => <p role="status" className="p-3 text-xs text-muted-foreground">Loading passes…</p> }
)

const TERMINAL_BOOKING_STATUSES = ["cancelled", "canceled", "rejected", "completed", "discarded", "no_show"];
const DASHBOARD_TABS = ["live", "booking", "food", "passes", "wallet"] as const
type DashboardTab = (typeof DASHBOARD_TABS)[number]

// ✅ Locked overlay component
function LockedOverlay() {
  const router = useRouter()
  return (
    <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-4 rounded-lg bg-background/75 backdrop-blur-sm">
      <div className="flex flex-col items-center gap-3 text-center px-6">
        <div className="p-4 bg-destructive/10 rounded-full">
          <Lock className="w-8 h-8 text-destructive" />
        </div>
        <div>
          <h3 className="font-semibold text-base text-foreground">Dashboard Locked</h3>
          <p className="text-xs text-muted-foreground mt-1">
            Your subscription is inactive. All dashboard widgets are locked.
          </p>
        </div>
        <button
          onClick={() => router.push("/subscription")}
          className="mt-1 px-6 py-2 bg-primary text-primary-foreground text-sm font-semibold rounded-lg hover:bg-primary/90 transition-colors shadow-md"
        >
          Subscribe Now
        </button>
      </div>
    </div>
  )
}

export function DashboardContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [showAnalytics, setShowAnalytics] = useState(false)
  const [showEarnings, setShowEarnings] = useState(false)
  const [showPending, setShowPending] = useState(false)
  const [refreshSlots, setRefreshSlots] = useState(false)
  const [activeDashboardTab, setActiveDashboardTab] = useState<DashboardTab>("live")
  const [stationToShow, setStationToShow] = useState<number | null>(null)
  const { vendorId, landingData, refreshLanding, refreshConsoles } = useDashboardData()
  const [dashboardData, setDashboardData] = useState<any>(null)
  const [realTimeStats, setRealTimeStats] = useState<{
    todayEarnings?: number
    todayBookings?: number
    pendingAmount?: number
    todayAppFees?: number
    pendingAppFees?: number
    netEarnings?: number
    netPendingAmount?: number
    todayBookingsChange?: number
    lastUpdate?: string
  }>({})
  const lastMealNoticeRef = useRef<{ key: string; ts: number } | null>(null)

  const { socket, isConnected, joinVendor } = useSocket()
  const { isLocked } = useSubscription()
  const { activeStaff, can } = useAccess()
  const isOwnerSession = (activeStaff?.role || "owner") === "owner"

  useEffect(() => {
    const requestedTab = searchParams.get("tab")
    setActiveDashboardTab(requestedTab === "booking" ? "booking" : requestedTab === "food" && can("booking.manage") ? "food" : requestedTab === "passes" && can("booking.manage") ? "passes" : requestedTab === "wallet" && can("wallet.topup") ? "wallet" : "live")
  }, [searchParams, activeStaff])

  const openDashboardTab = useCallback((tab: DashboardTab) => {
    setActiveDashboardTab(tab)
    const next = new URLSearchParams(searchParams.toString())
    if (tab === "live") {
      next.delete("tab")
    } else {
      next.set("tab", tab)
    }
    const query = next.toString()
    router.replace(query ? `/dashboard?${query}` : "/dashboard", { scroll: false })
  }, [router, searchParams])

  const showDashboardToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'info') => {
    const toast = document.createElement('div')
    const bgClass =
      type === 'success' ? 'bg-emerald-500' : type === 'error' ? 'bg-red-500' : 'bg-primary'
    toast.className = `fixed top-4 right-4 px-5 py-3 rounded-lg shadow-xl z-[10000] text-white font-medium transform transition-all duration-300 ${bgClass}`
    toast.innerHTML = `
      <div class="flex items-center gap-2">
        <div class="w-2 h-2 rounded-full bg-white animate-pulse"></div>
        <span>${message}</span>
      </div>
    `
    document.body.appendChild(toast)
    setTimeout(() => {
      if (toast.parentNode) toast.parentNode.removeChild(toast)
    }, 4500)
  }, [])

  useEffect(() => {
    if (landingData) {
      setDashboardData(landingData)
      if (landingData?.stats) {
        setRealTimeStats({
          todayEarnings: landingData.stats.todayEarnings,
          todayBookings: landingData.stats.todayBookings,
          pendingAmount: landingData.stats.pendingAmount,
          todayAppFees: landingData.stats.todayAppFees,
          pendingAppFees: landingData.stats.pendingAppFees,
          netEarnings: landingData.stats.netEarnings,
          netPendingAmount: landingData.stats.netPendingAmount,
          todayBookingsChange: landingData.stats.todayBookingsChange || 0,
          lastUpdate: new Date().toLocaleTimeString(),
        })
      }
    }
  }, [landingData])

  const loadLandingData = useCallback(async () => {
    await refreshLanding(true)
  }, [refreshLanding])

  const loadConsoleData = useCallback(async () => {
    await refreshConsoles(true)
  }, [refreshConsoles])

  useEffect(() => {
    if (!vendorId) return
    void refreshLanding()
    void refreshConsoles()
  }, [vendorId, refreshLanding, refreshConsoles])

  useEffect(() => {
    if (!socket || !vendorId || !isConnected) return

    const activeVendorId = vendorId
    joinVendor(activeVendorId)

    function handleBookingEvent(data: any) {
      const eventVendorId = Number(data?.vendorId ?? data?.vendor_id)
      if (eventVendorId === activeVendorId) {
        const status = (data.status || '').toLowerCase()
        const bookingStatus = String(data?.booking_status || '').toLowerCase()
        if (status === 'pending_acceptance' || bookingStatus === 'pending_acceptance') {
        }
        if (TERMINAL_BOOKING_STATUSES.includes(status)) {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('history-booking-add', { detail: data }))
          }
        }
      }
    }

    function handleUpcomingBookingEvent(data: any) {
      const eventVendorId = Number(data?.vendorId ?? data?.vendor_id)
      if (eventVendorId === activeVendorId && (data.status === 'Confirmed' || data.status === 'confirmed')) {
        setRealTimeStats(prev => ({
          ...prev,
          lastUpdate: new Date().toLocaleTimeString()
        }))
      }
    }

    function handleConsoleAvailabilityEvent(data: any) {
      const eventVendorId = Number(data?.vendorId ?? data?.vendor_id)
      if (eventVendorId === activeVendorId && data?.console_id !== undefined) {
        // Keep dashboard reactive without relying on removed local booking state.
        setRefreshSlots((prev) => !prev)
      }
    }

    function handleBookingPaymentUpdate(data: any) {
      const eventVendorId = Number(data?.vendorId ?? data?.vendor_id)
      if (eventVendorId !== activeVendorId) return
      const eventType = String(data?.event || "").toLowerCase()
      if (eventType === "meals_added") {
        const bookingId = data?.bookingId ?? data?.booking_id
        const amountAdded = Number(data?.amount_added || 0)
        const customerName = data?.username || data?.user_name || "Customer"
        const noticeKey = `${bookingId || "booking"}:${amountAdded}:${data?.settlement_status || ""}`
        const nowTs = Date.now()
        const lastNotice = lastMealNoticeRef.current
        if (!lastNotice || lastNotice.key !== noticeKey || nowTs - lastNotice.ts > 15000) {
          lastMealNoticeRef.current = { key: noticeKey, ts: nowTs }
          showDashboardToast(`Meals added by ${customerName} (+₹${amountAdded.toFixed(0)})`, "info")
          if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
            try {
              const browserNotif = new Notification("Meals added during session", {
                body: `${customerName} added meals (+₹${amountAdded.toFixed(0)})`,
                icon: "/favicon.ico",
                tag: `meals_${bookingId || "unknown"}`
              })
              setTimeout(() => browserNotif.close(), 8000)
            } catch (err) {
              console.warn("Browser notification failed:", err)
            }
          }
        }
      }
      setRefreshSlots((prev) => !prev)
      setRealTimeStats(prev => ({
        ...prev,
        lastUpdate: new Date().toLocaleTimeString(),
      }))
    }

    socket.on('booking', handleBookingEvent)
    socket.on('upcoming_booking', handleUpcomingBookingEvent)
    socket.on('console_availability', handleConsoleAvailabilityEvent)
    socket.on('booking_payment_update', handleBookingPaymentUpdate)

    return () => {
      socket.off('booking', handleBookingEvent)
      socket.off('upcoming_booking', handleUpcomingBookingEvent)
      socket.off('console_availability', handleConsoleAvailabilityEvent)
      socket.off('booking_payment_update', handleBookingPaymentUpdate)
    }
  }, [socket, vendorId, isConnected, joinVendor, loadLandingData, loadConsoleData])

  useEffect(() => {
    const handleRefresh = () => {
      setRefreshSlots(prev => !prev)
      loadLandingData()
      loadConsoleData()
    }
    window.addEventListener("refresh-dashboard", handleRefresh)
    return () => window.removeEventListener("refresh-dashboard", handleRefresh)
  }, [loadLandingData, loadConsoleData])

  const currentStats = {
    todayEarnings: realTimeStats.todayEarnings ?? dashboardData?.stats?.todayEarnings ?? 0,
    todayBookings: realTimeStats.todayBookings ?? dashboardData?.stats?.todayBookings ?? 0,
    pendingAmount: realTimeStats.pendingAmount ?? dashboardData?.stats?.pendingAmount ?? 0,
    todayAppFees: realTimeStats.todayAppFees ?? dashboardData?.stats?.todayAppFees ?? 0,
    pendingAppFees: realTimeStats.pendingAppFees ?? dashboardData?.stats?.pendingAppFees ?? 0,
    netEarnings: realTimeStats.netEarnings ?? dashboardData?.stats?.netEarnings ?? 0,
    netPendingAmount: realTimeStats.netPendingAmount ?? dashboardData?.stats?.netPendingAmount ?? 0,
    todayBookingsChange: realTimeStats.todayBookingsChange ?? dashboardData?.stats?.todayBookingsChange ?? 0
  }

  const moneyFormat = { style: "currency", currency: "INR", minimumFractionDigits: 2 } as const
  const formatMoney = (value?: number) => `₹${Number(value || 0).toFixed(2)}`

  const topMetricsStrip = (
    <motion.div
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.3 }}
      className="flex flex-wrap items-stretch gap-2 max-md:flex max-md:snap-x max-md:overflow-x-auto max-md:pb-1 max-md:[scrollbar-width:none] max-md:[&::-webkit-scrollbar]:hidden"
    >
      <motion.div
        animate={{ opacity: 1 }}
        transition={{ duration: 0.5 }}
        className="min-w-[168px] flex-1 max-md:min-w-[64%] max-md:snap-start"
      >
        <Card className="gaming-kpi-card h-full rounded-lg transition-all duration-200">
          <CardContent className="p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1 sm:gap-2">
                <div className="rounded-md bg-emerald-500/12 p-1.5">
                  <IndianRupee className="h-3.5 w-3.5 text-emerald-500" />
                </div>
                <span className="dash-kpi-label">Earnings (Net)</span>
              </div>
              <button aria-label={showEarnings ? 'Hide earnings' : 'Show earnings'} onClick={() => setShowEarnings(!showEarnings)} className="text-muted-foreground transition-colors hover:text-foreground">
                {showEarnings ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <p
                className="text-sm font-semibold text-foreground sm:text-base"
              >
                {showEarnings ? <NumberFlow value={Number(currentStats.netEarnings || 0)} locales="en-IN" format={moneyFormat} /> : "₹•••••"}
              </p>
              <span className="text-xs font-medium text-muted-foreground">Today</span>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      <motion.div
        animate={{ opacity: 1 }}
        transition={{ duration: 0.5 }}
        className="min-w-[150px] flex-1 max-md:min-w-[58%] max-md:snap-start"
      >
        <Card className="gaming-kpi-card h-full rounded-lg transition-all duration-200">
          <CardContent className="p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1 sm:gap-2">
                <div className="rounded-md bg-primary/12 p-1.5">
                  <CalendarCheck className="h-3.5 w-3.5 text-primary" />
                </div>
                <span className="dash-kpi-label">Bookings</span>
              </div>
              <span
                className={`text-xs font-medium ${isConnected ? "text-emerald-500" : "text-amber-500"}`}
                title={isConnected ? "Realtime updates connected" : "Realtime reconnecting"}
              >
                {isConnected ? "Live" : "Syncing"}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <p
                className="text-sm font-semibold text-foreground sm:text-base"
              >
                <NumberFlow value={Number(currentStats.todayBookings || 0)} />
              </p>
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <TrendingUp className="h-3 w-3" />
                <span>Today</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      <motion.div
        animate={{ opacity: 1 }}
        transition={{ duration: 0.5 }}
        className="min-w-[168px] flex-1 max-md:min-w-[64%] max-md:snap-start"
      >
        <Card className="gaming-kpi-card h-full rounded-lg transition-all duration-200">
          <CardContent className="p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1 sm:gap-2">
                <div className="rounded-md bg-amber-500/12 p-1.5">
                  <WalletCards className="h-3.5 w-3.5 text-amber-500" />
                </div>
                <span className="dash-kpi-label">Pending (Net)</span>
              </div>
              <button aria-label={showPending ? 'Hide pending amount' : 'Show pending amount'} onClick={() => setShowPending(!showPending)} className="text-muted-foreground transition-colors hover:text-foreground">
                {showPending ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <p
                className="text-sm font-semibold text-foreground sm:text-base"
              >
                {showPending ? <NumberFlow value={Number(currentStats.netPendingAmount || 0)} locales="en-IN" format={moneyFormat} /> : "₹•••••"}
              </p>
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <div className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                <span>Today</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>
    </motion.div>
  )

  const mobileMetricsStrip = (
    <div className="dashboard-module-card flex w-full items-center justify-between gap-1 rounded-lg border border-white/10 bg-white/[0.05] px-1.5 py-1 md:hidden">
      <div className="min-w-0 rounded-md border border-border bg-primary/10 px-1.5 py-1 text-xs font-medium text-primary">
        Bookings {currentStats.todayBookings}
      </div>
      <div className="min-w-0 rounded-md border border-amber-500/20 bg-amber-500/10 px-1.5 py-1 text-xs font-medium text-amber-400">
        Pending {showPending ? formatMoney(currentStats.netPendingAmount) : '••••'}
      </div>
      <div className="min-w-0 rounded-md border border-emerald-500/20 bg-emerald-500/10 px-1.5 py-1 text-xs font-medium text-emerald-500">
        Earnings {showEarnings ? formatMoney(currentStats.netEarnings) : '••••'}
      </div>
    </div>
  )

  if (!dashboardData) {
    return <DashboardSkeleton />
  }

  return (
    <>
      {dashboardData?.available ? (
        <DashboardSkeleton />
      ) : (
        <div className="operations-dashboard relative flex h-full min-h-0 flex-col gap-2 overflow-hidden text-foreground max-md:gap-1.5 sm:gap-3">
          {isLocked && <LockedOverlay />}
          <div
            className={`flex min-h-0 flex-1 flex-col overflow-hidden ${
              isLocked ? "pointer-events-none select-none opacity-70" : ""
            }`}
          >

          {/* ✅ Subscription expired banner
          {isLocked && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 flex-shrink-0"
            >
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-destructive shrink-0" />
                <p className="text-sm text-destructive font-medium">
                  Your subscription has expired. Live sessions and bookings are locked.
                </p>
              </div>
              <button
                onClick={() => router.push("/subscription")}
                className="shrink-0 text-xs font-semibold text-destructive underline underline-offset-2 hover:text-destructive/80 transition-colors whitespace-nowrap"
              >
                Renew Now →
              </button>
            </motion.div>
          )}  */}

          {/* Complete your profile: documents, bank and photos skipped at signup */}
          {isOwnerSession && !isLocked && <ProfileCompletion vendorId={vendorId} />}

          {/* Top Compact Row */}
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            className="operations-summary shrink-0"
          >
            <div
              className={
                isOwnerSession
                  ? "grid grid-cols-1 items-center gap-2 lg:grid-cols-[auto_minmax(0,1fr)]"
                  : "grid grid-cols-1 gap-1.5"
              }
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                      <h1 className="premium-heading dashboard-hero-title leading-tight max-md:text-[1.1rem]">
                        Front Desk
                      </h1>
                    </div>

                  </div>
                  <div className="tab-container">
                    <button
                      type="button"
                      onClick={() => openDashboardTab("live")}
                      className={activeDashboardTab === "live" ? "tab-active" : "tab-inactive"}
                    >
                      <MonitorPlay className="h-4 w-4" />
                      <span>Live floor</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openDashboardTab("booking")}
                      className={activeDashboardTab === "booking" ? "tab-active" : "tab-inactive"}
                    >
                      <CalendarCheck className="h-4 w-4" />
                      <span>Schedule</span>
                    </button>
                    {can("booking.manage") && <button type="button" onClick={()=>openDashboardTab("food")}
                      className={activeDashboardTab==="food"?"tab-active":"tab-inactive"}>
                      <UtensilsCrossed className="h-4 w-4"/><span>Food &amp; drinks</span>
                    </button>}
                    {can("booking.manage") && <button type="button" onClick={()=>openDashboardTab("passes")}
                      className={activeDashboardTab==="passes"?"tab-active":"tab-inactive"}>
                      <Ticket className="h-4 w-4"/><span>Passes &amp; members</span>
                    </button>}
                    {can("wallet.topup") && <button type="button" onClick={()=>openDashboardTab("wallet")}
                      className={activeDashboardTab==="wallet"?"tab-active":"tab-inactive"}>
                      <WalletCards className="h-4 w-4"/><span>Wallet top-up</span>
                    </button>}
                  </div>
                  {can("booking.manage") && <DeskFindBooking vendorId={vendorId ? Number(vendorId) : null} onShowStation={id => { openDashboardTab("live"); setStationToShow(id) }}
                    onBook={detail => { if (requestStationBooking(detail)) return; setPendingConsoleBooking(detail); openDashboardTab("live") }} />}
                  {can("booking.manage") && <DeskAddGamer vendorId={vendorId ? Number(vendorId) : null} />}
                </div>
              </div>

            </div>
          </motion.div>


          {activeDashboardTab === "food" && can("booking.manage") ? (
            <div className="mt-2 min-h-0 flex-1 overflow-y-auto rounded-lg"><DeskMealSale vendorId={vendorId ? Number(vendorId) : null} /></div>
          ) : activeDashboardTab === "passes" && can("booking.manage") ? (
            <div className="mt-2 min-h-0 flex-1 overflow-y-auto rounded-lg"><DeskPassSale vendorId={vendorId ? Number(vendorId) : null} /></div>
          ) : activeDashboardTab === "wallet" && can("wallet.topup") ? (
            <div className="mt-2 min-h-0 flex-1 overflow-y-auto rounded-lg"><DashboardWallet embedded /></div>
          ) : activeDashboardTab === "booking" ? (
            <motion.div
              key="dashboard-booking"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-2 min-h-0 flex-1 overflow-hidden rounded-lg sm:mt-3"
            >
              <div className="gaming-panel h-full min-h-0 overflow-hidden rounded-lg p-0">
                <SlotManagement embedded />
              </div>
            </motion.div>
          ) : (
            <div className="mt-2 flex min-h-0 flex-1 flex-col sm:mt-3">
              <OverviewBoard
                vendorId={vendorId ? Number(vendorId) : null}
                landing={dashboardData}
                stats={{ netEarnings: Number(currentStats.netEarnings || 0), netPendingAmount: Number(currentStats.netPendingAmount || 0), todayBookings: Number(currentStats.todayBookings || 0) }}
                isOwner={isOwnerSession}
                isConnected={isConnected}
                refreshSlots={refreshSlots}
                setRefreshSlots={setRefreshSlots}
                onOpenSchedule={() => openDashboardTab("booking")}
                showStation={stationToShow}
                onStationShown={() => setStationToShow(null)}
              />
              {/* New session form for the map's Start / Extend and "+ New session". */}
              <SlotManagement embedded formOnly />
            </div>
          )}

          </div>
        </div>
      )}
    </>
  )
}

function App() {
  return (
    <div className="h-full min-h-0 bg-transparent">
      <DashboardContent />
    </div>
  )
}

export default App
