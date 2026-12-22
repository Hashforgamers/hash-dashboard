"use client";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button-variants";

import { useActionFeedback } from "../hooks/use-action-feedback";
import type React from "react";
import { useEffect, useState, useRef } from "react";
import axios from "axios";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  BadgeCheck,
  Pencil,
  Trash2,
  Plus,
  Loader2,
  Clock,
  CalendarDays,
  LayoutGrid,
  List,
  IndianRupee,
} from "lucide-react";
import { PageHeader } from "./page-header";
import { SmartInsights } from "@/app/components/smart-insights"
import { EmptyState, FieldLabel, GhostIconButton, Pill, Segmented, StatChip, formatInr } from "./catalog/catalog-ui";
import { DASHBOARD_URL } from "@/src/config/env";
import { SMART_ACTION_EVENT } from "@/lib/smart-actions";
import { useModuleCache } from "@/app/hooks/useModuleCache";
import { useIsMobile } from "@/components/ui/use-mobile";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { readEnumParam, updateSearchParams } from "@/lib/deeplink";
import { jwtDecode } from "jwt-decode";
import { SectionSkeleton } from "@/components/ui/section-skeleton"
import { HashLoader } from "@/components/ui/hash-loader"
import { FieldError } from "@/components/ui/field-error";
import { amountError, intError, lengthError, nameError } from "@/lib/validation";
import Link from "@/components/ui/app-link";
import { Crown, ShoppingCart, Ticket, Users } from "lucide-react";
import { MembersSection, MembershipPlansSection } from "./memberships";
import { SectionTabs } from "./section-tabs";

/* ------------------------------------------------------------------ */
/*                          TYPE DEFINITIONS                           */
/* ------------------------------------------------------------------ */
type PassType = {
  id: number;
  name: string;
  description?: string;
};

type CafePass = {
  id: number;
  name: string;
  price: number;
  description?: string;
  pass_type?: string;
  pass_mode: "date_based" | "hour_based";
  days_valid: number;
  total_hours?: number;
  hour_calculation_mode?: "actual_duration" | "vendor_config";
  hours_per_slot?: number;
};

/* ------------------------------------------------------------------ */
/*                          MAIN COMPONENT                             */
/* ------------------------------------------------------------------ */
/** An unexpected response shape must not crash the page (passes.filter). */
const listOf = (data: any): CafePass[] => Array.isArray(data?.passes) ? data.passes : Array.isArray(data) ? data : [];

export default function ManagePassesPage() {
  const { reportError, confirmAction, feedback } = useActionFeedback();
  const [passes, setPasses] = useState<CafePass[]>([]);
  const [passTypes, setPassTypes] = useState<PassType[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<"grid" | "table">("table");
  const [view, setView] = useState<"passes" | "plans" | "members">("passes");
  const [hasMounted, setHasMounted] = useState(false);
  const [activeVendorId, setActiveVendorId] = useState<string>("");
  const isMobile = useIsMobile();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [deepLinkReady, setDeepLinkReady] = useState(false);

  const passTypesKey = "pass_types";
  const passesKey = `passes:${activeVendorId}`;
  const passBasePath = `${DASHBOARD_URL}/api/vendor/${activeVendorId}/passes`;

  const parseVendorId = (value: unknown): string | null => {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) return String(n);
    return null;
  };

  const resolveVendorIdFromSession = (): string | null => {
    try {
      const accessToken = localStorage.getItem("rbac_access_token_v1");
      const jwtToken = localStorage.getItem("jwtToken");
      const token = accessToken || jwtToken;
      if (token) {
        const decoded: any = jwtDecode(token);
        const tokenVendor =
          parseVendorId(decoded?.vendor_id) ||
          parseVendorId(decoded?.sub?.id) ||
          (typeof decoded?.sub === "string" ? parseVendorId(decoded.sub) : null);
        if (tokenVendor) return tokenVendor;
      }
    } catch {
      // Ignore token parsing failures and continue to selectedCafe fallback.
    }

    const selectedCafeRaw = localStorage.getItem("selectedCafe");
    if (!selectedCafeRaw || selectedCafeRaw === "master") return null;

    try {
      const parsed = JSON.parse(selectedCafeRaw);
      if (parsed && typeof parsed === "object") {
        const fromObject =
          parseVendorId((parsed as any).id) ||
          parseVendorId((parsed as any).vendor_id) ||
          parseVendorId((parsed as any).vendorId) ||
          parseVendorId((parsed as any).cafe_id);
        if (fromObject) return fromObject;
      }
    } catch {
      // selectedCafe may be a plain number string (e.g. "41")
    }

    return parseVendorId(selectedCafeRaw);
  };

  const { data: cachedPassTypes, refresh: refreshPassTypes } = useModuleCache<PassType[]>(
    passTypesKey,
    async () => {
      const res = await axios.get(`${DASHBOARD_URL}/api/pass_types`);
      return Array.isArray(res.data) ? res.data : [];
    },
    600000,
    passesKey, Boolean(activeVendorId)
  );

  const { data: cachedPasses, refresh: refreshPassesCache } = useModuleCache<CafePass[]>(
    passesKey,
    async () => {
      try {
        const res = await axios.get(passBasePath);
        return listOf(res.data);
      } catch (error: any) {
        if (error?.response?.status === 404) {
          try {
            const fallback = await axios.get(`${passBasePath}/`);
            return listOf(fallback.data);
          } catch (fallbackErr: any) {
            if (fallbackErr?.response?.status === 404) return [];
            throw fallbackErr;
          }
        }
        throw error;
      }
    },
    120000,
    passesKey, Boolean(activeVendorId)
  );

  useEffect(() => {
    setHasMounted(true);
    const resolvedVendorId = resolveVendorIdFromSession();
    if (resolvedVendorId) setActiveVendorId(resolvedVendorId);
  }, []);

  useEffect(() => {
    if (!hasMounted) return;
    const vm = readEnumParam(searchParams, "vm", ["grid", "table"], "table");
    setViewMode(vm);
    setView(readEnumParam<"passes" | "plans" | "members">(searchParams, "view", ["passes", "plans", "members"], "passes"));
    setDeepLinkReady(true);
  }, [hasMounted]);

  useEffect(() => {
    if (!activeVendorId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const hydrate = async () => {
      try {
        if (cachedPassTypes) {
          setPassTypes(cachedPassTypes);
        } else {
          const types = await refreshPassTypes();
          if (types) setPassTypes(types);
        }
        if (cachedPasses) {
          setPasses(cachedPasses);
        } else {
          const list = await refreshPassesCache();
          if (list) setPasses(list);
        }
      } catch (error) {
        console.error("Failed to fetch data:", error);
      } finally {
        setLoading(false);
      }
    };
    hydrate();
  }, [activeVendorId, cachedPassTypes, cachedPasses, refreshPassTypes, refreshPassesCache]);

  // Offers/passes created from a Smart tip on this page show up straight away.
  const refreshPassesRef = useRef<() => unknown>(() => undefined);
  useEffect(() => {
    const onCreated = (e: Event) => {
      if ((e as CustomEvent<{ type: string }>).detail?.type === "pass") refreshPassesRef.current();
    };
    window.addEventListener(SMART_ACTION_EVENT, onCreated);
    return () => window.removeEventListener(SMART_ACTION_EVENT, onCreated);
  }, []);

  const refreshPasses = async () => {
    try {
      const list = await refreshPassesCache(true);
      if (list) setPasses(list);
    } catch (error) {
      console.error("Failed to refresh:", error);
    }
  };

  const handleAddPass = async (data: any, close: () => void) => {
    try {
      await axios.post(
        `${DASHBOARD_URL}/api/vendor/${activeVendorId}/passes`,
        data
      );
      await refreshPasses();
      close();
    } catch (error: any) {
      throw new Error(error.response?.data?.error || "Failed to create pass");
    }
  };

  const handleEditPass = async (
    id: number,
    data: any,
    close: () => void
  ) => {
    try {
      await axios.put(
        `${DASHBOARD_URL}/api/vendor/${activeVendorId}/passes/${id}`,
        data
      );
      await refreshPasses();
      close();
    } catch (error: any) {
      throw new Error(error.response?.data?.error || "Failed to update pass");
    }
  };

  const handleDeletePass = async (id: number) => {
    if (!(await confirmAction({ title: `Delete "${passes.find(p => p.id === id)?.name || "pass"}"?`, description: "This removes the pass from the cafe catalog. Review any customer use before deleting.", action: "Delete pass" }))) return;
    setDeletingId(id);
    try {
      await axios.delete(
        `${DASHBOARD_URL}/api/vendor/${activeVendorId}/passes/${id}`
      );
      await refreshPasses();
    } catch (error: any) {
      reportError(`Error: ${error.response?.data?.error || "Failed to delete pass"}`);
    } finally {
      setDeletingId(null);
    }
  };


  const datePasses = passes.filter((p) => p.pass_mode === "date_based");
  const hourPasses = passes.filter((p) => p.pass_mode === "hour_based");
  const primaryButtonClass = cn(buttonVariants(), "ui-action-primary h-9 gap-1.5 px-4");

  useEffect(() => {
    if (!hasMounted || !deepLinkReady) return;
    const desiredMode = isMobile ? "grid" : viewMode;
    const next = updateSearchParams(searchParams, { vm: desiredMode, view });
    const currentQuery = searchParams.toString();
    const nextQuery = next.toString();
    if (currentQuery === nextQuery) return;
    router.replace(nextQuery ? `${pathname}?${nextQuery}` : pathname, { scroll: false });
  }, [viewMode, view, isMobile, hasMounted, deepLinkReady, pathname, router, searchParams]);

  if (!hasMounted) {
    return (
      <HashLoader label="Loading passes…" />
    );
  }

  refreshPassesRef.current = refreshPasses;
  return (
    <>
      {feedback}
      <PageHeader
        title="Passes & Memberships"
        description="Set up what you sell and see your members. Selling happens at the Front Desk."
        actions={
          <>
            {view === "passes" && !isMobile && (
              <Segmented label="Pass view" value={viewMode} onChange={setViewMode}
                options={[{ value: "grid", label: "Grid", icon: LayoutGrid }, { value: "table", label: "List", icon: List }]} />
            )}
            <Link href="/dashboard?tab=passes" className={cn(buttonVariants({ variant: "outline" }), "h-9 gap-1.5 px-4")}><ShoppingCart className="h-4 w-4" />Sell at Front Desk</Link>
            {view === "passes" && <AddPassDialog passTypes={passTypes} onSave={handleAddPass} buttonClassName={primaryButtonClass} />}
          </>
        }
        tabs={
          <SectionTabs label="Passes and memberships" value={view} onChange={setView} tabs={[
            { id: "passes", label: "Passes", icon: Ticket },
            { id: "plans", label: "Membership plans", icon: Crown },
            { id: "members", label: "Members", icon: Users },
          ]} />
        }
        toolbar={view === "passes" && !loading && passes.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2" aria-label="Pass summary">
            <StatChip icon={BadgeCheck} value={passes.length} label={passes.length === 1 ? "pass" : "passes"} />
            <StatChip icon={Clock} value={hourPasses.length} label="hour-based" />
            <StatChip icon={CalendarDays} value={datePasses.length} label="date-based" />
          </div>
        ) : undefined}
      />
      {view === "passes" && <SmartInsights page="pass" className="mb-3" />}

      <div className="feature-page-content feature-page-content-scroll">
        <div className="dashboard-module dashboard-typography flex flex-col gap-5 pb-2">
          {view === "plans" ? <MembershipPlansSection vendorId={activeVendorId ? Number(activeVendorId) : null} />
          : view === "members" ? <MembersSection vendorId={activeVendorId ? Number(activeVendorId) : null} />
          : loading ? (
            <SectionSkeleton variant="cards" rows={4} label="Loading passes" />
          ) : passes.length === 0 ? (
            <section className="gaming-panel rounded-xl border border-dashed border-border">
              <EmptyState icon={BadgeCheck} title="No passes yet"
                text="Create an hour pack (e.g. 10 hours for ₹700) or a date-based membership so regulars can prepay."
                action={<AddPassDialog passTypes={passTypes} onSave={handleAddPass} buttonClassName={primaryButtonClass} />} />
            </section>
          ) : (isMobile || viewMode === "grid") ? (
            /* GRID VIEW */
            <>
              {hourPasses.length > 0 && (
                <PassGroup title="Hour-based passes" icon={Clock} count={hourPasses.length}>
                  {hourPasses.map((pass) => (
                    <PassCard key={pass.id} pass={pass} passTypes={passTypes} onEdit={handleEditPass} onDelete={handleDeletePass} deletingId={deletingId} />
                  ))}
                </PassGroup>
              )}
              {datePasses.length > 0 && (
                <PassGroup title="Date-based passes" icon={CalendarDays} count={datePasses.length}>
                  {datePasses.map((pass) => (
                    <PassCard key={pass.id} pass={pass} passTypes={passTypes} onEdit={handleEditPass} onDelete={handleDeletePass} deletingId={deletingId} />
                  ))}
                </PassGroup>
              )}
            </>
          ) : (
            /* TABLE VIEW */
            <PassesTable passes={passes} passTypes={passTypes} onEdit={handleEditPass} onDelete={handleDeletePass} deletingId={deletingId} />
          )}
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/*                          SHARED BITS                                */
/* ------------------------------------------------------------------ */
function ModePill({ mode }: { mode: CafePass["pass_mode"] }) {
  return mode === "hour_based"
    ? <Pill tone="info" icon={Clock}>Hour</Pill>
    : <Pill tone="success" icon={CalendarDays}>Date</Pill>;
}

function PassActions({ pass, passTypes, onEdit, onDelete, deletingId }: any) {
  return (
    <div className="flex items-center justify-end gap-0.5">
      <EditPassDialog passTypes={passTypes} passObj={pass} onSave={onEdit} />
      <GhostIconButton danger label={`Delete ${pass.name}`} onClick={() => onDelete(pass.id)} disabled={deletingId === pass.id}>
        {deletingId === pass.id ? <Loader2 className="animate-spin" /> : <Trash2 />}
      </GhostIconButton>
    </div>
  );
}

function PassGroup({ title, icon: Icon, count, children }: { title: string; icon: React.ComponentType<{ className?: string }>; count: number; children: React.ReactNode }) {
  return (
    <section aria-label={title}>
      <header className="mb-3 flex items-center gap-2">
        <Icon className="h-4 w-4 text-muted-foreground" />
        <h2 className="t-section-title text-foreground">{title}</h2>
        <span className="dash-chip bg-muted text-foreground">{count}</span>
      </header>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">{children}</div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*                          TABLE VIEW                                 */
/* ------------------------------------------------------------------ */
function PassesTable({ passes, passTypes, onEdit, onDelete, deletingId }: any) {
  return (
    <section className="gaming-panel overflow-hidden rounded-xl border border-border" aria-label="Passes">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-left">
          <thead>
            <tr className="border-b border-border">
              <th className="px-4 py-2.5 text-xs font-medium text-muted-foreground">Pass</th>
              <th className="w-[100px] px-4 py-2.5 text-xs font-medium text-muted-foreground">Mode</th>
              <th className="w-[120px] px-4 py-2.5 text-right text-xs font-medium text-muted-foreground">Price</th>
              <th className="w-[130px] px-4 py-2.5 text-xs font-medium text-muted-foreground">Validity</th>
              <th className="w-[120px] px-4 py-2.5 text-xs font-medium text-muted-foreground">Hours</th>
              <th className="w-[88px] px-4 py-2.5"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {passes.map((pass: CafePass) => {
              const isHour = pass.pass_mode === "hour_based";
              const ModeIcon = isHour ? Clock : CalendarDays;
              return (
                <tr key={pass.id} className="border-b border-border transition-colors last:border-0 hover:bg-muted/30">
                  <td className="px-4 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-border bg-muted/50 text-muted-foreground"><ModeIcon className="h-4 w-4" /></span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">{pass.name}</p>
                        <p className="line-clamp-1 max-w-[420px] text-xs text-muted-foreground">{pass.description || "No description"}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3"><ModePill mode={pass.pass_mode} /></td>
                  <td className="px-4 py-3 text-right text-sm font-semibold tabular-nums text-foreground">{formatInr(pass.price)}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                      <CalendarDays className="h-3.5 w-3.5" />
                      <span className="text-sm tabular-nums text-foreground">{pass.days_valid}</span>
                      <span className="text-sm">{Number(pass.days_valid) === 1 ? "day" : "days"}</span>
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {isHour ? (
                      <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                        <Clock className="h-3.5 w-3.5" />
                        <span className="text-sm tabular-nums text-foreground">{pass.total_hours}</span>
                        <span className="text-sm">hrs</span>
                      </span>
                    ) : (
                      <span className="text-sm text-muted-foreground/50">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <PassActions pass={pass} passTypes={passTypes} onEdit={onEdit} onDelete={onDelete} deletingId={deletingId} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*                           PASS CARD (Grid)                          */
/* ------------------------------------------------------------------ */
function PassCard({ pass, passTypes, onEdit, onDelete, deletingId }: any) {
  const isHourBased = pass.pass_mode === "hour_based";

  return (
    <article className="gaming-panel flex min-w-0 flex-col rounded-xl border border-border p-4 transition-colors hover:border-white/10">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <ModePill mode={pass.pass_mode} />
          <h3 className="mt-2 truncate t-body-strong text-foreground">{pass.name}</h3>
          <p className="mt-0.5 line-clamp-2 min-h-[32px] text-xs text-muted-foreground">{pass.description || "No description"}</p>
        </div>
        <div className="-mr-1.5 -mt-1.5 shrink-0">
          <PassActions pass={pass} passTypes={passTypes} onEdit={onEdit} onDelete={onDelete} deletingId={deletingId} />
        </div>
      </div>
      <div className="mt-4 flex items-end justify-between gap-3 border-t border-border pt-3">
        <div>
          <p className="t-label">Price</p>
          <p className="mt-1 t-num-lg text-foreground">{formatInr(pass.price)}</p>
        </div>
        <div className="space-y-1 text-right">
          {isHourBased && (
            <p className="flex items-center justify-end gap-1.5 text-xs text-muted-foreground">
              <Clock className="h-3.5 w-3.5" /><span className="text-xs font-medium tabular-nums text-foreground">{pass.total_hours} hrs</span>
            </p>
          )}
          <p className="flex items-center justify-end gap-1.5 text-xs text-muted-foreground">
            <CalendarDays className="h-3.5 w-3.5" /><span className="text-xs tabular-nums">Valid {pass.days_valid} {Number(pass.days_valid) === 1 ? "day" : "days"}</span>
          </p>
        </div>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/*                         DIALOG PIECES                               */
/* ------------------------------------------------------------------ */
function IconInput({ icon: Icon, ...props }: { icon: React.ComponentType<{ className?: string }> } & React.ComponentProps<typeof Input>) {
  return (
    <div className="relative">
      <Icon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input {...props} className={cn("ui-input-surface pl-9 tabular-nums", props.className)} />
    </div>
  );
}

/** Checks for the add / edit pass forms. Empty required fields only keep Save disabled. */
function passErrors(form: { name: string; price: string; days_valid: string; total_hours: string; description: string }, hourBased: boolean) {
  const hours = String(form.total_hours ?? "").trim();
  const errors = {
    name: form.name.trim() ? nameError(form.name, { label: "Pass name", max: 80 }) : null,
    price: form.price.trim() ? amountError(form.price, { label: "Price", allowZero: false, max: 100000 }) : null,
    days_valid: String(form.days_valid ?? "").trim() ? intError(form.days_valid, { label: "Validity", min: 1, max: 3650, unit: "days" }) : null,
    total_hours: hourBased && hours
      ? (!/^\d+(\.\d{1,2})?$/.test(hours) || Number(hours) <= 0 ? "Total hours must be more than 0, up to 2 decimals"
        : Number(hours) > 2000 ? "Total hours must be at most 2000" : null)
      : null,
    description: lengthError(form.description, { label: "Description", max: 300 }),
  };
  const missing = !form.name.trim() || !form.price.trim() || !String(form.days_valid ?? "").trim() || (hourBased && !hours);
  return { errors, invalid: missing || Object.values(errors).some(Boolean) };
}

function DialogActions({ onCancel, busy, busyLabel, label, invalid = false }: { onCancel: () => void; busy: boolean; busyLabel: string; label: string; invalid?: boolean }) {
  return (
    <div className="mt-2 flex justify-end gap-2 border-t border-border pt-4">
      <button type="button" onClick={onCancel} disabled={busy} className={cn(buttonVariants({ variant: "outline" }), "h-9 px-4")}>Cancel</button>
      <button type="submit" disabled={busy || invalid} className={cn(buttonVariants(), "ui-action-primary h-9 min-w-[120px] px-4")}>
        {busy ? <><Loader2 className="h-4 w-4 animate-spin" />{busyLabel}</> : label}
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*                         ADD PASS DIALOG                             */
/* ------------------------------------------------------------------ */
function AddPassDialog({ passTypes, onSave, buttonClassName }: any) {
  const { reportError, feedback } = useActionFeedback();
  const [open, setOpen] = useState(false);
  const [passMode, setPassMode] = useState<"date_based" | "hour_based">("date_based");
  const [pcOnly, setPcOnly] = useState(false);
  const [form, setForm] = useState({
    name: "",
    price: "",
    description: "",
    pass_type_id: "",
    days_valid: "",
    total_hours: "",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const check = passErrors(form, passMode === "hour_based");

  const handleSubmit = async (e: any) => {
    e.preventDefault();
    if (check.invalid) { reportError(Object.values(check.errors).find(Boolean) || "Fill in the pass name, price and validity."); return; }
    const parsedPrice = Number(form.price);
    const parsedDays = Number(form.days_valid);
    const parsedTotalHours = Number(form.total_hours);

    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      reportError("Please enter a valid price.");
      return;
    }
    if (!Number.isFinite(parsedDays) || parsedDays <= 0) {
      reportError("Please enter valid days.");
      return;
    }
    if (passMode === "hour_based" && (!Number.isFinite(parsedTotalHours) || parsedTotalHours <= 0)) {
      reportError("Please enter valid total hours for hour-based pass.");
      return;
    }

    setIsSubmitting(true);
    const payload = {
      ...form,
      pc_only: passMode === "hour_based" && pcOnly,
      price: parsedPrice,
      days_valid: parsedDays,
      pass_mode: passMode,
      total_hours:
        passMode === "hour_based" ? parsedTotalHours : undefined,
      hour_calculation_mode:
        passMode === "hour_based" ? "actual_duration" : undefined,
    };
    try {
    await onSave(payload, () => {
      setOpen(false);
      setPcOnly(false);
      setForm({
        name: "",
        price: "",
        description: "",
        pass_type_id: "",
        days_valid: "",
        total_hours: "",
      });
    });
    } catch (error) {
      reportError(error instanceof Error ? error.message : "Unable to save pass.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button className={buttonClassName || "btn-primary"}>
          <Plus className="h-4 w-4" />
          New pass
        </button>
      </DialogTrigger>

      <DialogContent className="ui-dialog-surface w-[95vw] gap-0 p-5 sm:max-w-[520px]">
        <DialogHeader className="mb-4 space-y-1 text-left">
          <DialogTitle>New pass</DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">Sell prepaid hours or a membership valid for a number of days.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {feedback}
          <div>
            <FieldLabel htmlFor="pass-template" hint="Optional">Start from a template</FieldLabel>
            <select id="pass-template" className="h-9 w-full rounded-lg border border-border bg-muted/40 px-3 text-sm text-foreground" defaultValue="" onChange={event => {
              const template = [
                ["PC Day Pass", "700", "10", "1"],
                ["PC Weekly Membership", "3500", "50", "7"],
                ["PC Monthly Membership", "14000", "250", "30"],
              ][Number(event.target.value)]
              if (!template) return
              const [name, price, total_hours, days_valid] = template
              setPcOnly(true)
              setPassMode("hour_based")
              setForm(previous => ({ ...previous, name, price, total_hours, days_valid }))
            }}>
              <option value="" disabled>Custom pass or choose a template</option>
              <option value="0">Day · 10 hours · ₹700</option>
              <option value="1">Weekly · 50 hours · ₹3,500</option>
              <option value="2">Monthly · 250 hours · ₹14,000</option>
            </select>
          </div>

          <div>
            <FieldLabel>Pass mode</FieldLabel>
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-muted/40 p-1" role="radiogroup" aria-label="Pass mode">
              {([["date_based", CalendarDays, "Date-based", "Unlimited within the validity"], ["hour_based", Clock, "Hour-based", "A pack of hours to use up"]] as const).map(([key, Icon, label, hint]) => (
                <button key={key} type="button" role="radio" aria-checked={passMode === key} onClick={() => setPassMode(key)}
                  className={cn("flex flex-col items-start gap-0.5 rounded-md px-3 py-2 text-left transition-colors",
                    passMode === key ? "bg-primary/15 text-primary ring-1 ring-inset ring-primary/40" : "text-muted-foreground hover:text-foreground")}>
                  <span className="flex items-center gap-1.5 text-sm font-medium"><Icon className="h-3.5 w-3.5" />{label}</span>
                  <span className="text-xs text-muted-foreground">{hint}</span>
                </button>
              ))}
            </div>
            {passMode === "hour_based" && (
              <label className="mt-2 flex items-center gap-2 text-sm text-foreground">
                <input type="checkbox" checked={pcOnly} onChange={e => setPcOnly(e.target.checked)} />PC sessions only
              </label>
            )}
          </div>

          <div>
            <FieldLabel htmlFor="pass-name">Pass name</FieldLabel>
            <Input id="pass-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Monthly Gaming Pass" required maxLength={80} aria-invalid={Boolean(check.errors.name) || undefined} className="ui-input-surface" />
            <FieldError message={check.errors.name} className="mt-1" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel>Price (₹)</FieldLabel>
              <IconInput icon={IndianRupee} type="number" min="0.01" step="0.01" aria-label="Pass price"
                value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required aria-invalid={Boolean(check.errors.price) || undefined} />
              <FieldError message={check.errors.price} className="mt-1" />
            </div>
            <div>
              <FieldLabel>Validity (days)</FieldLabel>
              <IconInput icon={CalendarDays} type="number" min="1" step="1" aria-label="Validity in days"
                value={form.days_valid} onChange={(e) => setForm({ ...form, days_valid: e.target.value })} required aria-invalid={Boolean(check.errors.days_valid) || undefined} />
              <FieldError message={check.errors.days_valid} className="mt-1" />
            </div>
          </div>

          {passMode === "hour_based" && (
            <div>
              <FieldLabel>Total hours</FieldLabel>
              <IconInput icon={Clock} type="number" min="0.01" step="0.01" aria-label="Total pass hours"
                value={form.total_hours} onChange={(e) => setForm({ ...form, total_hours: e.target.value })} required placeholder="e.g. 50" aria-invalid={Boolean(check.errors.total_hours) || undefined} />
              <FieldError message={check.errors.total_hours} className="mt-1" />
            </div>
          )}

          <div>
            <FieldLabel htmlFor="pass-description" hint="Optional">Description</FieldLabel>
            <Input id="pass-description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Short description…" maxLength={300} className="ui-input-surface" />
            <FieldError message={check.errors.description} className="mt-1" />
          </div>

          <DialogActions onCancel={() => setOpen(false)} busy={isSubmitting} busyLabel="Creating…" label="Create pass" invalid={check.invalid} />
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/*                        EDIT PASS DIALOG                             */
/* ------------------------------------------------------------------ */
function EditPassDialog({ passObj, passTypes, onSave }: any) {
  const { reportError, feedback } = useActionFeedback();
  const [open, setOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [form, setForm] = useState({
    name: passObj.name,
    price: String(passObj.price),
    description: passObj.description || "",
    days_valid: String(passObj.days_valid),
    total_hours: String(passObj.total_hours || ""),
  });
  const isHourBased = passObj.pass_mode === "hour_based";
  const check = passErrors(form, isHourBased);

  const handleSubmit = async (e: any) => {
    e.preventDefault();
    if (check.invalid) { reportError(Object.values(check.errors).find(Boolean) || "Fill in the pass name, price and validity."); return; }
    const parsedPrice = Number(form.price);
    const parsedDays = Number(form.days_valid);
    const parsedTotalHours = Number(form.total_hours);

    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      reportError("Please enter a valid price.");
      return;
    }
    if (!Number.isFinite(parsedDays) || parsedDays <= 0) {
      reportError("Please enter valid days.");
      return;
    }
    if (isHourBased && (!Number.isFinite(parsedTotalHours) || parsedTotalHours <= 0)) {
      reportError("Please enter valid total hours for hour-based pass.");
      return;
    }

    setIsSubmitting(true);
    try {
    await onSave(
      passObj.id,
      {
        ...form,
        price: parsedPrice,
        days_valid: parsedDays,
        total_hours: passObj.pass_mode === "hour_based" ? parsedTotalHours : undefined,
        hour_calculation_mode: passObj.pass_mode === "hour_based"
          ? (passObj.hour_calculation_mode || "actual_duration")
          : undefined,
      },
      () => setOpen(false)
    );
    } catch (error) {
      reportError(error instanceof Error ? error.message : "Unable to save pass.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <GhostIconButton label={`Edit ${passObj.name}`}>
          <Pencil />
        </GhostIconButton>
      </DialogTrigger>

      <DialogContent className="ui-dialog-surface w-[95vw] gap-0 p-5 sm:max-w-[480px]">
        <DialogHeader className="mb-4 space-y-1 text-left">
          <DialogTitle className="flex items-center gap-2">Edit pass <ModePill mode={passObj.pass_mode} /></DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">Update the name, price, validity or hours for this pass.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {feedback}
          <div>
            <FieldLabel htmlFor={`pass-name-${passObj.id}`}>Pass name</FieldLabel>
            <Input id={`pass-name-${passObj.id}`} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Pass name" required maxLength={80} aria-invalid={Boolean(check.errors.name) || undefined} className="ui-input-surface" />
            <FieldError message={check.errors.name} className="mt-1" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel>Price (₹)</FieldLabel>
              <IconInput icon={IndianRupee} type="number" min="0.01" step="0.01" aria-label="Pass price"
                value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required aria-invalid={Boolean(check.errors.price) || undefined} />
              <FieldError message={check.errors.price} className="mt-1" />
            </div>
            <div>
              <FieldLabel>Validity (days)</FieldLabel>
              <IconInput icon={CalendarDays} type="number" min="1" step="1" aria-label="Validity in days"
                value={form.days_valid} onChange={(e) => setForm({ ...form, days_valid: e.target.value })} required aria-invalid={Boolean(check.errors.days_valid) || undefined} />
              <FieldError message={check.errors.days_valid} className="mt-1" />
            </div>
          </div>

          {isHourBased && (
            <div>
              <FieldLabel>Total hours</FieldLabel>
              <IconInput icon={Clock} type="number" min="0.01" step="0.01" aria-label="Total pass hours"
                value={form.total_hours} onChange={(e) => setForm({ ...form, total_hours: e.target.value })} aria-invalid={Boolean(check.errors.total_hours) || undefined} />
              <FieldError message={check.errors.total_hours} className="mt-1" />
            </div>
          )}

          <div>
            <FieldLabel htmlFor={`pass-description-${passObj.id}`} hint="Optional">Description</FieldLabel>
            <Input id={`pass-description-${passObj.id}`} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Short description…" maxLength={300} className="ui-input-surface" />
            <FieldError message={check.errors.description} className="mt-1" />
          </div>

          <DialogActions onCancel={() => setOpen(false)} busy={isSubmitting} busyLabel="Saving…" label="Save changes" invalid={check.invalid} />
        </form>
      </DialogContent>
    </Dialog>
  );
}
