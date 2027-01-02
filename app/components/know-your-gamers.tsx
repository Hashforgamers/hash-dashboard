"use client"

import { useEffect, useState } from "react"
import { format } from "date-fns"
import { Users, TrendingUp, Award, Clock, Search, Filter, Megaphone, Merge } from "lucide-react"
import { DASHBOARD_URL } from "@/src/config/env"
import { cafeIdFromToken } from "@/lib/cafe-id"
import { MobileCompactCard } from "@/components/ui/mobile-compact-card"
import { Button } from "@/components/ui/button"
import { useAccess } from "@/app/context/AccessContext"
import { GamerProfileSheet, tierBadgeVariant } from "@/app/components/gamer-profile-sheet"
import { Badge } from "@/components/ui/badge"
import GamerCampaignDialog from "@/app/components/gamer-campaign-dialog"
import { CombineGamersDialog } from "@/app/components/combine-gamers-dialog"
import { hasPhone, repeatedGamers, type GamerRow } from "@/lib/combine-gamers"
import { NumberStatusBadge, useNumberStatus } from "@/app/components/whatsapp-number-status"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { readEnumParam, readStringParam, updateSearchParams } from "@/lib/deeplink"
import { SectionSkeleton } from "@/components/ui/section-skeleton"

// Define icon mapping
const iconMap = {
  Users,
  TrendingUp,
  Award,
  Clock,
}

/** Rows drawn at a time: a cafe with thousands of gamers used to draw them all and freeze the page. */
const ROWS_STEP = 200

/** A full browser store must not turn a good load into an error. */
const saveCache = (key: string, entry: object) => { try { localStorage.setItem(key, JSON.stringify(entry)) } catch { localStorage.removeItem(key) } }

const changeTone = (change: string) => Number.parseFloat(change) > 0 ? "text-emerald-400" : Number.parseFloat(change) < 0 ? "text-red-400" : "text-muted-foreground"

export function KnowYourGamers() {
  const { can } = useAccess()
  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedTier, setSelectedTier] = useState("all")
  const [gamerData, setGamerData] = useState<any[]>([])
  const [stats, setStats] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [vendorId, setVendorId] = useState<number | null>(null)
  const [promotionGamer, setPromotionGamer] = useState<any | null>(null)
  const [campaignOpen, setCampaignOpen] = useState(false)
  const [combining, setCombining] = useState<GamerRow[] | null>(null)
  const [reload, setReload] = useState(0)
  const [loadFailed, setLoadFailed] = useState(false)
  const [rowLimit, setRowLimit] = useState(ROWS_STEP)
  const [deepLinkReady, setDeepLinkReady] = useState(false)
  const linkedGamer = Number(readStringParam(searchParams, "gamer", "")) || null

  const GAMER_CACHE_KEY = "gamerDataCache"
  const STATS_CACHE_KEY = "gamerStatsCache"
  const CACHE_TTL = 5 * 60 * 1000 // 5 minutes
  const POLL_INTERVAL = 60 * 1000 // 1 minute

  useEffect(() => {
    const token = localStorage.getItem("jwtToken")
    if (token) {
      setVendorId(cafeIdFromToken(token))
    }
  }, [])

  useEffect(() => {
    const linkedSearch = readStringParam(searchParams, "q", "")
    const linkedTier = readEnumParam(searchParams, "tier", ["all", "platinum", "gold", "silver"], "all")
    setSearchTerm(linkedSearch)
    setSelectedTier(linkedTier)
    setDeepLinkReady(true)
  }, [])

  // Never leave the previous cafe's gamers on screen while, or after, another cafe loads.
  useEffect(() => {
    setGamerData([])
    setStats([])
    setLoadFailed(false)
    setLoading(true)
  }, [vendorId])

  useEffect(() => {
    if (!vendorId) return

    let pollingInterval: NodeJS.Timeout
    let cancelled = false

    const loadGamerData = async (isInitial = false) => {
      try {
        const now = Date.now()

        // Try cache first
        const cachedGamer = localStorage.getItem(GAMER_CACHE_KEY)
        const cachedStats = localStorage.getItem(STATS_CACHE_KEY)
        const gamerParsed = cachedGamer ? JSON.parse(cachedGamer) : null
        const statsParsed = cachedStats ? JSON.parse(cachedStats) : null

        const isCacheValid = (entry: any) => entry && entry.vendorId === vendorId && entry.timestamp && now - entry.timestamp < CACHE_TTL

        if (isInitial && isCacheValid(gamerParsed) && isCacheValid(statsParsed)) {
          setGamerData(gamerParsed.data)
          setStats(statsParsed.data)
          setLoading(false)
          return
        }

        // Fetch fresh
        const [gamerRes, statsRes] = await Promise.all([
          fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/knowYourGamer`),
          fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/knowYourGamer/stats`),
        ])

        // An error answer must not be shown, or kept, as a cafe with no gamers.
        if (!gamerRes.ok) throw new Error(`Gamers ${gamerRes.status}`)
        const gamerJson = await gamerRes.json()

        if (cancelled) return
        if (Array.isArray(gamerJson)) {
          setGamerData(gamerJson)
          saveCache(GAMER_CACHE_KEY, { vendorId, data: gamerJson, timestamp: now })
        }
        // The list still shows when only the totals above it fail.
        if (!statsRes.ok) throw new Error(`Gamer stats ${statsRes.status}`)
        const statsJson = await statsRes.json()

        const formattedStats = [
          {
            title: "Total Gamers",
            value: statsJson.totalGamers?.toLocaleString() || "0",
            icon: "Users",
            change: statsJson.totalGamersGrowth || null,
          },
          {
            title: "Average Revenue",
            value: `₹${statsJson.averageRevenue?.toLocaleString() || "0"}`,
            icon: "TrendingUp",
            change: statsJson.revenueGrowth || null,
          },
          {
            title: "Premium Members",
            value: statsJson.premiumMembers?.toLocaleString() || "0",
            icon: "Award",
            change: statsJson.premiumMembersGrowth || statsJson.membersGrowth || null,
          },
          {
            title: "Avg. Session Time",
            value: statsJson.avgSessionTime ?? "N/A",
            icon: "Clock",
            change: statsJson.sessionGrowth || null,
          },
        ]

        if (cancelled) return
        setStats(formattedStats)
        setLoadFailed(false)
        saveCache(STATS_CACHE_KEY, { vendorId, data: formattedStats, timestamp: now })
      } catch (err) {
        console.error("Error fetching gamer/stats:", err)
        if (!cancelled) setLoadFailed(true)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    loadGamerData(true) // Initial load with cache
    pollingInterval = setInterval(() => { if (!document.hidden) void loadGamerData(false); }, POLL_INTERVAL)

    return () => { cancelled = true; clearInterval(pollingInterval) }
  }, [vendorId, reload])

  useEffect(() => {
    if (!deepLinkReady) return
    const next = updateSearchParams(searchParams, {
      q: searchTerm || null,
      tier: selectedTier === "all" ? null : selectedTier,
    })
    const currentQuery = searchParams.toString()
    const nextQuery = next.toString()
    if (currentQuery === nextQuery) return
    router.replace(nextQuery ? `${pathname}?${nextQuery}` : pathname, { scroll: false })
  }, [deepLinkReady, searchTerm, selectedTier, pathname, router, searchParams])

  const openGamer = (id: number | null) => {
    const next = updateSearchParams(searchParams, { gamer: id })
    const query = next.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }

  const { numbers, refresh: refreshNumbers } = useNumberStatus(vendorId, gamerData.filter(hasPhone).map((gamer) => String(gamer.contact)), can("booking.manage") || can("account.manage"))

  const filteredData = gamerData.filter((gamer) => {
    const term = searchTerm.trim().toLowerCase()
    const matchesSearch =
      !term || (gamer.name || "").toLowerCase().includes(term) || String(gamer.contact || "").includes(term) || String(gamer.id) === term
    const matchesTier = selectedTier === "all" || gamer.membershipTier.toLowerCase() === selectedTier.toLowerCase()
    return matchesSearch && matchesTier
  })

  const repeats = can("booking.manage") ? repeatedGamers(gamerData as GamerRow[]) : []

  return (
    <div className="dashboard-module dashboard-typography flex h-full min-h-0 flex-col gap-3">
      {loadFailed && (
        <div role="alert" className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-300">
          <span>{gamerData.length ? "Could not refresh everything. Some figures may be out of date." : "Gamers could not load. Check the internet connection and try again."}</span>
          <Button size="sm" variant="outline" onClick={() => setReload(value => value + 1)}>Retry</Button>
        </div>
      )}

      {/* Stats Cards */}
      {stats.length > 0 && <div className="shrink-0 grid grid-cols-2 gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-4">
        {stats.map((stat, index) => {
          const Icon = iconMap[stat.icon as keyof typeof iconMap]
          return (
            <div
              key={index}
              className="gaming-kpi-card rounded-lg border p-3"
            >
              <div className="flex items-center justify-between">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs text-muted-foreground">{stat.title}</p>
                  <h3 className="mt-1 truncate text-xl font-semibold text-foreground">{stat.value}</h3>
                </div>
                <div className="ml-2 flex-shrink-0 text-muted-foreground">
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {stat.change ? <><span className={changeTone(stat.change)}>{stat.change}</span> vs last month</> : "—"}
              </p>
            </div>
          )
        })}
      </div>}

      {/* Filters and Search */}
      <div className="gaming-panel shrink-0 rounded-lg border">
        <div className="dashboard-toolbar !p-3">
          <div className="relative flex-1 min-w-0 sm:min-w-[220px]">
            <Search data-search-icon="" aria-hidden="true" className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input data-search-input=""
              type="text"
              placeholder="Search name, phone or ID"
              className="dashboard-module-input h-10 w-full pl-10 pr-4"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <div className="flex w-full items-center gap-2 sm:w-auto sm:flex-shrink-0">
            <Filter className="h-4 w-4 text-muted-foreground" />
            <select
              className="dashboard-module-input h-10 min-w-0 flex-1 px-3 sm:flex-none"
              value={selectedTier}
              onChange={(e) => setSelectedTier(e.target.value)}
            >
              <option value="all">All Tiers</option>
              <option value="platinum">Platinum</option>
              <option value="gold">Gold</option>
              <option value="silver">Silver</option>
            </select>
          </div>
          {can("booking.manage") && (
            <Button variant="outline" className="h-10 w-full sm:w-auto sm:flex-shrink-0" disabled={gamerData.length < 2} onClick={() => setCombining([])}>
              <Merge className="mr-2 h-4 w-4" />Combine
            </Button>
          )}
          {can("account.manage") && (
            <Button className="w-full bg-emerald-600 text-white hover:bg-emerald-500 sm:w-auto sm:flex-shrink-0" disabled={!gamerData.length}
              onClick={() => { setPromotionGamer(null); setCampaignOpen(true) }}>
              <Megaphone className="mr-2 h-4 w-4" />Create campaign
            </Button>
          )}
        </div>
      </div>

      {repeats.length > 0 && !loading && (
        <div role="status" className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-2.5 text-sm">
          <span>
            <b>{repeats[0][0].name}</b> is saved {repeats[0].length} times with no phone number.
            {repeats.length > 1 && <span className="text-muted-foreground"> {repeats.length - 1} more {repeats.length === 2 ? "name is" : "names are"} repeated.</span>}
          </span>
          <Button size="sm" variant="outline" onClick={() => setCombining(repeats[0])}>Same person? Combine</Button>
        </div>
      )}

      {/* Data Table */}
      <div className="md:hidden space-y-3">
        {loading ? (
          <SectionSkeleton variant="list" rows={5} label="Loading gamers" />
        ) : filteredData.length === 0 ? (
          <MobileCompactCard className="p-4 text-sm text-muted-foreground">
            {loadFailed && !gamerData.length ? "Gamers could not load." : "No gamers found for this filter."}
          </MobileCompactCard>
        ) : (
          filteredData.slice(0, rowLimit).map((gamer) => (
            <MobileCompactCard key={gamer.id}>
              <button type="button" className="flex w-full items-start justify-between gap-2 text-left" onClick={() => openGamer(gamer.id)}>
                <div>
                  <p className="text-sm font-semibold text-primary">{gamer.name}</p>
                  <p className="text-xs text-muted-foreground">#{gamer.id} · {hasPhone(gamer) ? gamer.contact : "No phone"}</p>
                  <NumberStatusBadge status={numbers[String(gamer.contact || "")]} />
                </div>
                <Badge variant={tierBadgeVariant(gamer.membershipTier)}>{gamer.membershipTier}</Badge>
              </button>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-md border bg-muted/40 p-2">
                  <p className="text-muted-foreground">Total Slots</p>
                  <p className="font-semibold text-foreground">{gamer.totalSlots}</p>
                </div>
                <div className="rounded-md border bg-muted/40 p-2">
                  <p className="text-muted-foreground">Avg / Slot</p>
                  <p className="font-semibold text-foreground">₹{gamer.averagePerSlot}</p>
                </div>
                <div className="rounded-md border bg-muted/40 p-2">
                  <p className="text-muted-foreground">Total Amount</p>
                  <p className="font-semibold text-foreground">₹{gamer.totalAmount.toLocaleString()}</p>
                </div>
                <div className="rounded-md border bg-muted/40 p-2">
                  <p className="text-muted-foreground">Net Revenue</p>
                  <p className="font-semibold text-foreground">₹{gamer.netRevenue.toLocaleString()}</p>
                </div>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                Last Visit: {gamer.lastVisit ? format(new Date(gamer.lastVisit), "dd MMM yyyy") : "Not yet"}
              </p>
              {can("account.manage") && <Button size="sm" variant="outline" className="mt-3" onClick={() => { setPromotionGamer(gamer); setCampaignOpen(true) }}><Megaphone className="mr-2 h-4 w-4" />Send offer</Button>}
            </MobileCompactCard>
          ))
        )}
      </div>

      <div className="dashboard-table-shell hidden min-h-0 flex-1 md:block">
        <div className="dashboard-table-wrap h-full">
          <table className="dashboard-table min-w-[1200px] max-md:min-w-[860px]">
            <thead className="dashboard-module-table-head">
              <tr>
                {[
                  "Customer ID",
                  "Name",
                  "Contact",
                  "Total Slots",
                  "Total Amount",
                  "Average/Slot",
                  "Promos Used",
                  "Discount",
                  "Net Revenue",
                  "Last Visit",
                  "Tier",
                  "",
                ].map((header) => (
                  <th
                    key={header}
                    className="dashboard-module-table-header whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider"
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="dashboard-module-table-body">
              {loading ? (
                <tr>
                  <td className="px-4 py-4" colSpan={12}>
                    <SectionSkeleton variant="lines" rows={8} label="Loading gamers" />
                  </td>
                </tr>
              ) : filteredData.length === 0 ? (
                <tr>
                  <td className="px-4 py-8 text-center text-sm text-muted-foreground" colSpan={12}>
                    {loadFailed && !gamerData.length ? "Gamers could not load." : "No gamers found for this filter."}
                  </td>
                </tr>
              ) : (
                filteredData.slice(0, rowLimit).map((gamer) => (
                <tr key={gamer.id} className="dashboard-module-row cursor-pointer" onClick={() => openGamer(gamer.id)} title="Open booking history">
                  <td className="whitespace-nowrap px-4 py-3 text-sm text-foreground">{gamer.id}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-sm font-semibold text-primary">{gamer.name}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-sm text-foreground">{hasPhone(gamer) ? gamer.contact : <span className="text-sm text-muted-foreground">No phone</span>}<span className="ml-2"><NumberStatusBadge status={numbers[String(gamer.contact || "")]} /></span></td>
                  <td className="whitespace-nowrap px-4 py-3 text-sm text-foreground">{gamer.totalSlots}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-sm text-foreground">₹{gamer.totalAmount.toLocaleString()}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-sm text-foreground">₹{gamer.averagePerSlot}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-sm text-foreground">{gamer.promoCodesUsed}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-sm text-foreground">₹{gamer.discountAvailed.toLocaleString()}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-sm text-foreground">₹{gamer.netRevenue.toLocaleString()}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-sm text-foreground">
                    {gamer.lastVisit ? format(new Date(gamer.lastVisit), "dd MMM yyyy") : <span className="text-muted-foreground">Not yet</span>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-sm">
                    <Badge variant={tierBadgeVariant(gamer.membershipTier)}>{gamer.membershipTier}</Badge>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-sm" onClick={e => e.stopPropagation()}>{can("account.manage") && <Button size="sm" variant="outline" onClick={() => { setPromotionGamer(gamer); setCampaignOpen(true) }}><Megaphone className="mr-2 h-4 w-4" />Send offer</Button>}</td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      </div>

      {!loading && filteredData.length > rowLimit && (
        <Button variant="outline" className="shrink-0" onClick={() => setRowLimit(limit => limit + ROWS_STEP)}>Show more ({filteredData.length - rowLimit} left)</Button>
      )}

      <GamerProfileSheet vendorId={vendorId} gamerId={linkedGamer} onOpenChange={open => { if (!open) openGamer(null) }} />
      {can("booking.manage") && (
        <CombineGamersDialog vendorId={vendorId} open={combining !== null} gamers={gamerData as GamerRow[]} initial={combining || []}
          onOpenChange={open => { if (!open) setCombining(null) }} onChanged={() => setReload(value => value + 1)} />
      )}
      {can("account.manage") && (
        <GamerCampaignDialog
          vendorId={vendorId}
          open={campaignOpen}
          gamers={gamerData}
          filtered={searchTerm || selectedTier !== "all" ? filteredData : null}
          single={promotionGamer}
          onOpenChange={open => { setCampaignOpen(open); if (!open) { setPromotionGamer(null); refreshNumbers() } }}
        />
      )}
    </div>
  )
}
