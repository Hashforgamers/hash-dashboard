"use client";
// Console details and management actions shared by Gaming Stations > List
// (console cards) and Gaming Stations > Map (station popover), so both views
// show the same linked device, hardware and Edit / Release / More actions.
import { useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import {
  Building2, Cpu, CpuIcon as Gpu, Edit, Gamepad, HardDrive, History, Loader2, MemoryStickIcon as Memory,
  MoreHorizontal, Power, Trash2, Tv,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { formatRupees } from "@/lib/desk-bill";
import { creditAuthHeaders } from "@/lib/credit-auth";
import { unlinkErrorText, unlinkResult } from "@/lib/kiosk-unlink";
import { DASHBOARD_URL } from "@/src/config/env";
import { Button } from "@/components/ui/button";
import { badgeVariants } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import CafeAuditPanel from "./cafe-audit-panel";
import ConsoleLockPanel from "./console-lock-panel";
import { useAccess } from "@/app/context/AccessContext";
import { normalizeConsoleSlug, resolveConsoleIcon } from "./console-catalog";

/** One console row from /api/getConsoles, in the shape the list cards and the edit form use. */
export function toConsoleItem(item: any) {
  const normalizedType = normalizeConsoleSlug(String(item.type || "")) || "unknown";
  const occupancyState = String(item.occupancyState || "").toLowerCase() || (item.status ? "free" : "occupied");
  const statusLabel = String(item.statusLabel || "").trim() || (occupancyState === "free" ? "Free" : "Occupied");
  const displayType = String(item.consoleDisplayName || "");
  return {
    id: item.id,
    currentQrSessionId: item.currentQrSessionId,
    type: normalizedType,
    displayType,
    name: item.name || "Unknown Console",
    number: item.number || "N/A",
    icon: resolveConsoleIcon(item.icon, normalizedType),
    brand: item.brand || "Unknown Brand",
    processor: item.processor || "N/A",
    gpu: item.gpu || "N/A",
    ram: item.ram || "N/A",
    storage: item.storage || "N/A",
    consoleModelType: item.consoleModelType || "N/A",
    screenSizeInches: item.screenSizeInches ?? null,
    status: occupancyState === "free",
    statusLabel,
    occupancyState,
    gameId: item.gameId,
    currentBookingId: item.currentBookingId,
    currentUsername: item.currentUsername,
    currentStartTime: item.currentStartTime,
    currentEndTime: item.currentEndTime,
    collectibleAmount: Number(item.collectibleAmount || 0),
    hasPendingCollection: Boolean(item.hasPendingCollection),
    kioskLinked: Boolean(item.kioskLinked),
    kioskId: item.kioskId || null,
    kioskLinkSessionId: item.kioskLinkSessionId || null,
  };
}
export type ConsoleItem = ReturnType<typeof toConsoleItem>;

type Named = { id: number; name: string };

/**
 * Release / unlink / delete plus the history, Console Lock TV and delete dialogs.
 * Render `dialogs` once next to whatever shows the actions.
 */
export function useConsoleActions({ vendorId, onChanged, onDeleted }: {
  vendorId: number | null;
  /** After a release or unlink: reload consoles. */
  onChanged: () => Promise<unknown> | void;
  onDeleted?: (id: number) => void;
}) {
  const [historyConsole, setHistoryConsole] = useState<Named | null>(null);
  const [tvConsole, setTvConsole] = useState<Named | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Named | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [releasingId, setReleasingId] = useState<number | null>(null);
  const [unlinkingId, setUnlinkingId] = useState<number | null>(null);
  const [onTvChanged, setOnTvChanged] = useState<(() => void) | null>(null);

  const remove = async (id: number) => {
    try {
      setDeletingId(id);
      const response = await axios.delete(`${DASHBOARD_URL}/api/console/${vendorId}/${id}`);
      if (response) {
        onDeleted?.(id);
        toast.success("Console deleted");
      }
    } catch (error: any) {
      // The server says why (e.g. a session is still running on the station); nothing was changed.
      const reason = error?.response?.data?.error;
      toast.error(typeof reason === "string" && error?.response?.status === 409 ? reason : "Couldn't delete the console. Please try again.");
    } finally {
      setDeletingId(null);
    }
  };

  const release = async (consoleItem: ConsoleItem) => {
    if (!vendorId || !consoleItem?.id || !consoleItem?.gameId) return;
    try {
      setReleasingId(consoleItem.id);
      await axios.post(
        consoleItem.currentQrSessionId
          ? `${DASHBOARD_URL}/api/cafe/${vendorId}/sessions/${consoleItem.currentQrSessionId}/end`
          : `${DASHBOARD_URL}/api/releaseDevice/consoleTypeId/${consoleItem.gameId}/console/${consoleItem.id}/vendor/${vendorId}`,
        {},
        { headers: creditAuthHeaders() },
      );
      await onChanged();
      window.dispatchEvent(new Event("refresh-dashboard"));
    } catch (error) {
      console.error("Failed to release console:", error);
      toast.error("Couldn't release the PC. Please try again.");
    } finally {
      setReleasingId(null);
    }
  };

  const unlink = async (consoleItem: ConsoleItem) => {
    if (!vendorId || !consoleItem?.id) return;
    try {
      setUnlinkingId(consoleItem.id);
      // The backend needs a login here, and the global interceptor adds none for its host: send it, like Release does.
      const { data } = await axios.post(`${DASHBOARD_URL}/api/vendors/${vendorId}/pcs/unlink`,
        { console_id: consoleItem.id }, { headers: creditAuthHeaders() });
      const result = unlinkResult(data);
      if (!result.ok) { toast.error(result.message); return; }
      await onChanged();
      window.dispatchEvent(new Event("refresh-dashboard"));
      toast.success(result.message);
    } catch (error: any) {
      console.error("Failed to unlink kiosk:", error);
      toast.error(unlinkErrorText(error?.response?.status));
    } finally {
      setUnlinkingId(null);
    }
  };

  const dialogs = (
    <>
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleteTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>This removes the console from your café. This can't be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-red-700 text-white hover:bg-red-800"
              onClick={() => { if (deleteTarget) void remove(deleteTarget.id); }}>
              <Trash2 className="mr-2 h-4 w-4" />Delete console
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog open={!!historyConsole} onOpenChange={(open) => { if (!open) setHistoryConsole(null); }}>
        <DialogContent className="max-h-[85vh] max-w-6xl overflow-y-auto">
          <DialogHeader><DialogTitle>{historyConsole?.name || "Console"} — session history</DialogTitle></DialogHeader>
          {historyConsole && vendorId && <CafeAuditPanel key={`${vendorId}:${historyConsole.id}`} vendorId={vendorId} consoleId={historyConsole.id} />}
        </DialogContent>
      </Dialog>
      <Dialog open={!!tvConsole} onOpenChange={(open) => { if (!open) setTvConsole(null); }}>
        <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
          <DialogHeader><DialogTitle>{tvConsole?.name || "Console"} — Console Lock TV</DialogTitle></DialogHeader>
          {tvConsole && vendorId && <ConsoleLockPanel key={`${vendorId}:${tvConsole.id}`} vendorId={vendorId} consoleId={tvConsole.id} onChanged={() => { onTvChanged?.(); }} />}
        </DialogContent>
      </Dialog>
    </>
  );

  return {
    deletingId, releasingId, unlinkingId, release, unlink, dialogs,
    openHistory: setHistoryConsole,
    openTv: (target: Named, onChange?: () => void) => { setOnTvChanged(() => onChange || null); setTvConsole(target); },
    requestDelete: setDeleteTarget,
  };
}
export type ConsoleActions = ReturnType<typeof useConsoleActions>;

/** Green "Linked" pill for a PC whose kiosk is linked, with the kiosk id on hover. */
export function KioskLinkedBadge({ kioskId }: { kioskId: string | number | null }) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className={cn(badgeVariants({ variant: "success" }), "cursor-help gap-2")}>
            <span className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
            Linked
          </span>
        </TooltipTrigger>
        <TooltipContent side="top" className="text-xs">
          <p>Kiosk linked</p>
          {kioskId ? <p>ID: {kioskId}</p> : null}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/** Occupied tooltip text (gamer, session, collectible), same as the list card. */
export function OccupiedDetails({ console: c }: { console: ConsoleItem }) {
  return (
    <>
      <p>Gamer: {c.currentUsername || (c.currentBookingId || c.currentQrSessionId ? "Walk-in gamer" : "No active session. Release to free this PC.")}</p>
      <p>Session: {c.currentStartTime || "--"} - {c.currentEndTime || "--"}</p>
      <p>Collectible: {formatRupees(Number(c.collectibleAmount || 0))}</p>
    </>
  );
}

/** Brand / CPU / GPU / RAM / Storage for PCs; brand / variant / storage for consoles. */
export function ConsoleSpecs({ console: c, className }: { console: ConsoleItem; className?: string }) {
  const row = (Icon: any, label: string, value: string) => (
    <>
      <div className="flex items-center space-x-2">
        <Icon className="w-4 h-4 text-muted-foreground" />
        <span className="text-muted-foreground">{label}</span>
      </div>
      <span className="font-medium break-words text-foreground">{value}</span>
    </>
  );
  return (
    <div className={cn("grid grid-cols-[80px_minmax(0,1fr)] gap-x-4 gap-y-2", className)}>
      {row(Building2, "Brand", c.brand)}
      {c.type === "pc" ? (
        <>
          {row(Cpu, "CPU", c.processor || "N/A")}
          {row(Gpu, "GPU", c.gpu || "N/A")}
          {row(Memory, "RAM", c.ram || "N/A")}
          {row(HardDrive, "Storage", c.storage || "N/A")}
        </>
      ) : (
        <>
          {row(Gamepad, "Variant", `${c.consoleModelType || "N/A"}${c.screenSizeInches ? ` · ${c.screenSizeInches}″ TV` : ""}`)}
          {row(HardDrive, "Storage", c.storage || "N/A")}
        </>
      )}
    </div>
  );
}

/** Edit · Release (when occupied) · More (history, Console Lock TV, unlink kiosk, delete). */
export function ConsoleActionRow({ console: c, label, actions, onEdit, tvAvailable, onTvChanged, onBeforeAction, className, moreClassName }: {
  console: ConsoleItem;
  /** "PC 03 · HASHPC01", used in dialog titles. */
  label: string;
  actions: ConsoleActions;
  onEdit?: (console: ConsoleItem) => void;
  tvAvailable?: boolean;
  onTvChanged?: () => void;
  /** Runs before Edit or a dialog opens (the map closes its popover). */
  onBeforeAction?: () => void;
  className?: string;
  moreClassName?: string;
}) {
  const { deletingId, releasingId, unlinkingId } = actions;
  const { can } = useAccess();
  const before = () => onBeforeAction?.();
  return (
    <div className={className}>
      {onEdit && (
        <Button variant="soft-info" size="sm" onClick={() => { before(); onEdit(c); }}>
          <Edit className="w-4 h-4 mr-1" />
          Edit
        </Button>
      )}
      {c.occupancyState === "occupied" && (
        <Button variant="soft-warning" size="sm" onClick={() => void actions.release(c)}
          disabled={releasingId === c.id || deletingId !== null}>
          {releasingId === c.id ? (
            <><Loader2 className="w-4 h-4 mr-1 animate-spin" />Releasing...</>
          ) : (
            <><Power className="w-4 h-4 mr-1" />Release</>
          )}
        </Button>
      )}
      {/* modal={false}: a modal menu that opens a dialog leaves the page unclickable (Radix focus bug) */}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className={moreClassName} aria-label={`More actions for ${c.name}`}>
            {deletingId === c.id || unlinkingId === c.id ? <Loader2 className="animate-spin" /> : <MoreHorizontal />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => { before(); actions.openHistory({ id: c.id, name: label }); }}>
            <History className="mr-2 h-4 w-4" />Session history
          </DropdownMenuItem>
          {c.type !== "pc" && tvAvailable && can("tv.manage") && (
            <DropdownMenuItem onSelect={() => { before(); actions.openTv({ id: c.id, name: label }, onTvChanged); }}>
              <Tv className="mr-2 h-4 w-4" />Console Lock TV
            </DropdownMenuItem>
          )}
          {c.type === "pc" && c.kioskLinked && (
            <DropdownMenuItem disabled={unlinkingId === c.id || deletingId !== null} onSelect={() => void actions.unlink(c)}>
              <Power className="mr-2 h-4 w-4" />Unlink kiosk
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={deletingId !== null} onSelect={() => { before(); actions.requestDelete({ id: c.id, name: label }); }}
            className="text-red-400 focus:bg-red-500/15 focus:text-red-300">
            <Trash2 className="mr-2 h-4 w-4" />Delete console
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

