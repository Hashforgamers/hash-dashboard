"use client"
import { useCallback, useEffect, useState } from "react"
import { DASHBOARD_URL } from "@/src/config/env"
import { useSocket } from "@/app/context/SocketContext"
import { tvHttp } from "@/lib/tv-http"
import { errorText } from "@/lib/ps-tv"
import { DESK_EVENTS, type HelpRequest, type TvAlert, type TvOrder } from "@/lib/tv-desk"

export type TvDesk = {
  requests: HelpRequest[]; orders: TvOrder[]; alerts: TvAlert[]
  loaded: boolean; error: string; refresh: () => Promise<void>
}

/** Open help requests, food orders and TV alerts of the signed-in cafe, kept live. */
export function useTvDesk(vendorId: number | null, canOrders: boolean): TvDesk {
  const { socket } = useSocket()
  const [data, setData] = useState<Pick<TvDesk, "requests" | "orders" | "alerts" | "loaded" | "error">>({ requests: [], orders: [], alerts: [], loaded: false, error: "" })

  const refresh = useCallback(async () => {
    if (!vendorId) return
    const get = (path: string) => tvHttp.get(`${DASHBOARD_URL}/api/dashboard/${path}?status=open`).then(r => r.data)
    try {
      const [help, orders, alerts] = await Promise.all([get("help-requests"), canOrders ? get("orders") : { orders: [] }, get("tv-alerts")])
      setData({ requests: help.requests, orders: orders.orders, alerts: alerts.alerts, loaded: true, error: "" })
    } catch (e) { setData(d => ({ ...d, error: errorText(e) })) }
  }, [vendorId, canOrders])

  useEffect(() => {
    setData({ requests: [], orders: [], alerts: [], loaded: false, error: "" })
    void refresh()
    const timer = setInterval(() => { if (document.visibilityState === "visible") void refresh() }, 20000)
    return () => clearInterval(timer)
  }, [refresh])
  useEffect(() => {
    if (!socket) return
    const now = () => { void refresh() }
    DESK_EVENTS.forEach(name => socket.on(name, now))
    socket.on("connect", now)
    return () => { DESK_EVENTS.forEach(name => socket.off(name, now)); socket.off("connect", now) }
  }, [socket, refresh])
  return { ...data, refresh }
}
