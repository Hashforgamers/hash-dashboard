"use client"
import { useCallback, useMemo } from "react"
import { useDashboardData } from "@/app/context/DashboardDataContext"
import { stationCodes } from "@/lib/station-map"

/**
 * Station labels (the name the cafe gave each one) for any screen. labelFor(consoleId, fallback)
 * returns the label, or the fallback while consoles load / for unknown ids.
 * machineName(consoleId) is the saved name, for tooltips.
 */
export function useStationLabels() {
  const { consoles } = useDashboardData()
  const list: any[] = Array.isArray(consoles) ? consoles : []
  const codes = useMemo(() => stationCodes(list), [list])
  const names = useMemo(() => new Map(list.map(c => [Number(c.id), String(c.name || c.console_display_name || "")])), [list])
  const labelFor = useCallback((consoleId: unknown, fallback = "") => {
    const id = Number(consoleId)
    return (Number.isFinite(id) && codes.get(id)) || fallback
  }, [codes])
  const machineName = useCallback((consoleId: unknown) => names.get(Number(consoleId)) || "", [names])
  return { labelFor, machineName, codes }
}
