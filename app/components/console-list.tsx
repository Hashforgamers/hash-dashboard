"use client";
import { cn } from "@/lib/utils";
import { ConsoleLockBadge, useConsoleTvStations } from "./console-lock-panel";


import styles from "./console-list.module.css";
import { Card, CardContent } from "@/components/ui/card";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { Monitor, Activity, RotateCcw } from "lucide-react";
import { motion } from "framer-motion";
import { useSearchParams } from "next/navigation";
import { useState, useEffect, useMemo } from "react";
import axios from "axios";
import { jwtDecode } from "jwt-decode";
import { useDashboardData } from "@/app/context/DashboardDataContext";
import { SectionSkeleton } from "@/components/ui/section-skeleton";

import { DASHBOARD_URL } from "@/src/config/env";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { resolveConsoleIcon } from "./console-catalog";
import { ConsoleActionRow, ConsoleSpecs, KioskLinkedBadge, OccupiedDetails, toConsoleItem, useConsoleActions } from "./console-actions";



interface ConsoleListProps {
  onEdit: (console: any) => void;
  refreshKey?: number;
}

import { useStationLabels } from "@/app/hooks/useStationLabels";
import { stationCodes } from "@/lib/station-map";

export function ConsoleList({ onEdit, refreshKey = 0 }: ConsoleListProps) {
  // Standard station label ("PC 03") as the title; the machine name is secondary.
  const { labelFor } = useStationLabels();
  const [data, setdata] = useState<any[]>([]);
  const { vendorId: cachedVendorId, consoles: cachedConsoles, refreshConsoles, setConsoles: setCachedConsoles } = useDashboardData();
  const [vendorId, setVendorId] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [flippedCards, setFlippedCards] = useState<Record<number, boolean>>({});

  const flipCard = (id: number, showHardware: boolean) => {
    setFlippedCards((previous) => ({ ...previous, [id]: showHardware }));
    requestAnimationFrame(() => document.getElementById(`console-${id}-${showHardware ? "back" : "front"}-button`)?.focus());
  };

  const [activeGroup, setActiveGroup] = useState<string>("");
  const searchParams = useSearchParams();
  const requestedGroup = searchParams.get("type");
  useEffect(() => { setActiveGroup(requestedGroup || ""); }, [requestedGroup]);

  const loadConsoles = async (currentVendorId: number, force = false) => {
    if (!currentVendorId) return;
    setIsLoading(true);
    try {
      if (!force && Array.isArray(cachedConsoles) && cachedConsoles.length > 0) {
        setdata(cachedConsoles);
      } else {
        const fresh = await refreshConsoles(force);
        if (Array.isArray(fresh)) {
          setdata(fresh);
        } else {
          const response = await axios.get(
            `${DASHBOARD_URL}/api/getConsoles/vendor/${currentVendorId}`
          );
          const nextData = response?.data || [];
          setdata(nextData);
          setCachedConsoles(Array.isArray(nextData) ? nextData : []);
        }
      }
    } catch (error) {
      console.error("Error occurred while fetching consoles:", error);
    } finally {
      setIsLoading(false);
    }
  };


  // Decode token once when the component mounts
  useEffect(() => {
    if (cachedVendorId) {
      setVendorId(cachedVendorId);
      return;
    }
    const token = localStorage.getItem("jwtToken");
    if (token) {
      const decoded_token = jwtDecode<{ sub: { id: number } }>(token);
      setVendorId(decoded_token.sub.id);
    }
  }, [cachedVendorId]); // runs once on mount


  useEffect(() => {
    if (!vendorId) return;
    if (Array.isArray(cachedConsoles) && cachedConsoles.length > 0) {
      setdata(cachedConsoles);
      setIsLoading(false);
      return;
    }
    loadConsoles(vendorId);
  }, [vendorId, refreshKey, cachedConsoles]); // rerun when vendor changes or caller asks refresh
  // Console Lock TV status per station (empty until the server has the feature).
  const { stations: tvStations, available: tvAvailable, refresh: refreshTv } = useConsoleTvStations(vendorId);
  const tvByStation = useMemo(() => new Map(tvStations.map((s) => [s.stationId, s])), [tvStations]);

  useEffect(() => {
    const handleRefresh = () => {
      if (!vendorId) return;
      loadConsoles(vendorId);
    };
    window.addEventListener("refresh-dashboard", handleRefresh);
    return () => window.removeEventListener("refresh-dashboard", handleRefresh);
  }, [vendorId]);



  const ownCodes = stationCodes((Array.isArray(data) ? data : []).map((item: any) => ({ id: Number(item.id), number: item.number, type: item.type, console_display_name: item.consoleDisplayName || item.console_display_name })));
  const stationLabel = (id: number, fallback: string) => labelFor(id, ownCodes.get(Number(id)) || fallback);
  const consolelistdata = data.map(toConsoleItem);

  const groupedConsoles = useMemo(() => {
    const grouped: Record<string, any[]> = {};

    consolelistdata.forEach((console: any) => {
      const key = String(console.type || "unknown");
      grouped[key] = grouped[key] || [];
      grouped[key].push(console);
    });

    return grouped;
  }, [consolelistdata]);

  const groupKeys = useMemo(() => Object.keys(groupedConsoles).sort(), [groupedConsoles]);

  const typeMeta = useMemo(() => {
    const meta: Record<string, { label: string; icon: any }> = {};
    groupKeys.forEach((key) => {
      const sample = groupedConsoles[key]?.[0];
      meta[key] = {
        label: sample?.displayType || key.replace(/_/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase()).replace(/\b(Pc|Vr|Vip)\b/g, (w: string) => w.toUpperCase()),
        icon: sample?.icon || resolveConsoleIcon(undefined, key),
      };
    });
    return meta;
  }, [groupKeys, groupedConsoles]);


  const actions = useConsoleActions({
    vendorId,
    onChanged: () => (vendorId ? loadConsoles(vendorId, true) : undefined),
    onDeleted: (id) => {
      setdata((prevData) => prevData.filter((item: any) => item.id !== id));
      setCachedConsoles(data.filter((item: any) => item.id !== id));
    },
  });


  const container = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: {
        staggerChildren: 0.1,
      },
    },
  };


  const item = {
    hidden: { y: 20, opacity: 0 },
    show: { y: 0, opacity: 1 },
  };


  // Show loading screen while fetching data
  if (isLoading) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <SectionSkeleton variant="cards" label="Loading consoles…" />
          <p className="text-xs text-muted-foreground">Loading consoles…</p>
        </div>
      </div>
    );
  }


  // Show message if no consoles found
  if (!isLoading && consolelistdata.length === 0) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <div className="text-center">
          <p className="dash-title">No consoles found</p>
          <p className="dash-subtitle premium-subtle mt-2">Add a new console to get started</p>
        </div>
      </div>
    );
  }


  const selectedGroup = groupKeys.includes(activeGroup) ? activeGroup : groupKeys[0];
  const visibleGroups = selectedGroup ? [selectedGroup] : [];

  return (
    <div className={`${styles.root} dashboard-module dashboard-typography flex h-full min-h-0 flex-col gap-3 overflow-hidden`}>
      <div className={styles.filters}>
        <div className="flex flex-wrap gap-2">
          {groupKeys.map((group) => {
            const Icon = typeMeta[group]?.icon || Monitor;
            const count = (groupedConsoles[group] || []).length;
            return (
              <button
                key={group}
                type="button"
                onClick={() => setActiveGroup(group)}
                aria-pressed={selectedGroup === group}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
                  selectedGroup === group
                    ? "border-primary/55 bg-primary/15 text-primary"
                    : "border-border bg-muted/60 text-muted-foreground hover:bg-muted/70"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {typeMeta[group]?.label || group} ({count})
              </button>
            );
          })}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        <div className="space-y-4">
          {visibleGroups.map((group) => {
            const consolesForGroup = groupedConsoles[group] || [];
            const GroupIcon = typeMeta[group]?.icon || Monitor;
            return (
              <div key={group} className="space-y-2">
                <div className="flex items-center gap-2 px-1">
                  <GroupIcon className="h-4 w-4 text-primary" />
                  <h3 className="dash-title !text-sm">{typeMeta[group]?.label || group} Consoles</h3>
                  <span className={badgeVariants({ variant: "info" })}>
                    {consolesForGroup.length}
                  </span>
                </div>

            <motion.div
              variants={container}
              initial="hidden"
              animate="show"
              className={styles.grid}
            >
              {consolesForGroup.map((console) => (
                <motion.div key={console.id} variants={item}>
                  <div className={styles.flipScene}>
                  <div className={`${styles.flipInner} ${flippedCards[console.id] ? styles.flipped : ""}`}>
                  <Card className={`${styles.card} ${styles.frontFace}`} aria-hidden={Boolean(flippedCards[console.id])}
                    ref={(element) => { if (element) element.inert = Boolean(flippedCards[console.id]); }}>
                    <CardContent className={styles.content}>
                      <div className={styles.identity}>
                        <div className="flex min-w-0 flex-1 items-start gap-3">
                          <div className={styles.icon}>
                            <console.icon className="h-7 w-7 text-primary" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <h3 title={console.name} className="dash-title line-clamp-2 !text-base leading-tight">
                              {stationLabel(console.id, console.name)}
                            </h3>
                            <p className="truncate text-xs text-muted-foreground" title={console.name}>
                              {console.name}
                            </p>
                          </div>
                        </div>
                        {console.type !== "pc" && <ConsoleLockBadge station={tvByStation.get(console.id)} />}
                        {console.type === "pc" && console.kioskLinked && <KioskLinkedBadge kioskId={console.kioskId} />}
                      </div>

                      <div className="space-y-2 text-xs">
                        <button
                          id={`console-${console.id}-front-button`}
                          className={styles.flipButton}
                          type="button"
                          aria-label={`Show hardware details for ${console.name}`}
                          onClick={() => flipCard(console.id, true)}
                        >
                          <span>Hardware details</span><RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                        </button>

                        <div className={styles.status}>
                          <div className="flex items-center space-x-2">
                            <Activity className="w-4 h-4 text-muted-foreground" />
                            <span className="text-muted-foreground">Status</span>
                          </div>
                          {console.occupancyState === "occupied" ? (
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <button
                                    type="button"
                                    className={cn(badgeVariants({ variant: "warning" }), "cursor-help")}
                                  >
                                    Occupied
                                  </button>
                                </TooltipTrigger>
                                <TooltipContent side="top" className="max-w-xs text-xs leading-relaxed">
                                  <OccupiedDetails console={console} />
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          ) : (
                            <Badge variant={console.occupancyState === "free" ? "success" : "danger"}>
                              {console.occupancyState === "free" ? "Free" : "Under Maintenance"}
                            </Badge>
                          )}
                        </div>
                      </div>

                      <ConsoleActionRow
                        className={styles.actions}
                        moreClassName={styles.more}
                        console={console}
                        label={`${stationLabel(console.id, console.name)} · ${console.name}`}
                        actions={actions}
                        onEdit={onEdit}
                        tvAvailable={tvAvailable}
                        onTvChanged={() => { void refreshTv(); }}
                      />
                    </CardContent>
                  </Card>
                  <Card className={`${styles.card} ${styles.backFace}`} aria-hidden={!flippedCards[console.id]}
                    ref={(element) => { if (element) element.inert = !flippedCards[console.id]; }}
                    onKeyDown={(event) => { if (event.key === "Escape") flipCard(console.id, false); }}>
                    <CardContent className={styles.backContent}>
                      <div className={styles.backHeader}>
                        <div><h3 className="text-sm font-semibold">Hardware details</h3><p className="text-xs text-muted-foreground">{console.name}</p></div>
                        <button id={`console-${console.id}-back-button`} type="button" className={styles.flipButton}
                          aria-label={`Back to ${console.name}`} onClick={() => flipCard(console.id, false)}>
                          <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" /> Back
                        </button>
                      </div>
                      <div className={styles.specs}>
                        <ConsoleSpecs console={console} className="pt-3" />
                      </div>
                    </CardContent>
                  </Card>
                  </div>
                  </div>
                </motion.div>
              ))}
            </motion.div>
              </div>
            );
          })}
        </div>
      </div>
      {actions.dialogs}
    </div>
  );
}
