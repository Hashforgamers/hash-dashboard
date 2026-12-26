import { HashLoader } from "@/components/ui/hash-loader";
import { badgeVariants } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { ComponentType } from "react";
import { motion } from "framer-motion";
import {
  Calendar,
  Clock,
  LayoutGrid,
  Loader2,
  Pencil,
  Plus,
  PlusCircle,
  Sparkles,
  Table as TableIcon,
  Trash2,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { OffersTable } from "./offers-table";
import { PricingOffer } from "./types";
import { useTimeFormat } from "@/app/hooks/useTimeFormat";
import { OfferStatusPill } from "./offer-status-pill";
import { getConsoleDisplayName } from "./utils";
import { normalizeConsoleSlug } from "../console-catalog";

export const shortDate = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

interface OffersSectionProps {
  offers: PricingOffer[];
  viewMode: "grid" | "table";
  setViewMode: (value: "grid" | "table") => void;
  setShowOfferForm: (value: boolean) => void;
  isLoadingOffers: boolean;
  deletingOfferId: number | null;
  getConsoleIcon: (type: string) => ComponentType<any>;
  onEditOffer: (offer: PricingOffer) => void;
  onDeleteOffer: (id: number) => void;
  primaryButtonClass: string;
  secondaryButtonClass: string;
  iconButtonClass: string;
  destructiveIconButtonClass: string;
}

export function OffersSection({
  offers,
  viewMode,
  setViewMode,
  setShowOfferForm,
  isLoadingOffers,
  deletingOfferId,
  getConsoleIcon,
  onEditOffer,
  onDeleteOffer,
  primaryButtonClass,
  secondaryButtonClass,
  iconButtonClass,
  destructiveIconButtonClass,
}: OffersSectionProps) {
  const { time: showClock } = useTimeFormat();
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="flex flex-1 min-h-0 flex-col gap-3 overflow-hidden"
    >
      <div className="gaming-panel shrink-0 flex flex-wrap items-center justify-between gap-3 rounded-lg p-3">
        <div className="flex items-center gap-3">
          <h2 className="section-title">Offers for everyone</h2>

          <div className="dashboard-module-tab-group flex items-center gap-1 rounded-lg p-1">
            <button
              onClick={() => setViewMode("grid")}
              className={`p-1.5 rounded-md transition-all ${
                viewMode === "grid"
                  ? "dashboard-module-tab-active bg-primary/12 shadow-sm text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              title="Grid View"
            >
              <LayoutGrid className="icon-md" />
            </button>
            <button
              onClick={() => setViewMode("table")}
              className={`p-1.5 rounded-md transition-all ${
                viewMode === "table"
                  ? "dashboard-module-tab-active bg-primary/12 shadow-sm text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              title="Table View"
            >
              <TableIcon className="icon-md" />
            </button>
          </div>
        </div>

        <button onClick={() => setShowOfferForm(true)} className={primaryButtonClass}>
          <PlusCircle className="icon-md" />
          New offer
        </button>
      </div>

      {isLoadingOffers ? (
        <HashLoader className="flex-1" label="Loading offers…" />
      ) : offers.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-8 border-border">
          <Sparkles className="w-6 h-6 text-muted-foreground" />
          <h3 className="section-title text-muted-foreground/80">No offers running</h3>
          <p className="body-text-muted text-center">Add one to fill quiet hours or weekends. Walk-ins, the kiosk and the app all pay the lower price.</p>
          <button onClick={() => setShowOfferForm(true)} className={`${secondaryButtonClass} mt-2`}>
            <Plus className="icon-md" />
            New offer
          </button>
        </div>
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3 overflow-y-auto pb-4">
          {offers.map((offer) => {
            const Icon = getConsoleIcon(offer.console_type);
            const isDeleting = deletingOfferId === offer.id;
            return (
              <Card
                key={offer.id}
                className="dashboard-module-surface flex flex-col transition-all duration-200 hover:shadow-lg hover:shadow-blue-500/10"
              >
                <CardHeader className="flex flex-row items-start justify-between border-b border-border p-4">
                  <div className="min-w-0 flex-1 pr-2">
                    <h2 className="card-title truncate">{offer.offer_name}</h2>
                    <div className="flex items-center gap-1.5 mt-1">
                      <Icon className="w-3 h-3 text-primary shrink-0" />
                      <span className="text-xs font-medium text-foreground">{getConsoleDisplayName(normalizeConsoleSlug(offer.console_type), undefined)}</span>
                      <OfferStatusPill offer={offer} />
                    </div>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <button onClick={() => onEditOffer(offer)} className={iconButtonClass} title="Edit">
                      <Pencil className="w-3.5 h-3.5 text-emerald-400" />
                    </button>
                    <button
                      onClick={() => onDeleteOffer(offer.id)}
                      disabled={isDeleting}
                      className={destructiveIconButtonClass}
                      title="Delete"
                    >
                      {isDeleting ? (
                        <Loader2 className="w-3.5 h-3.5 text-destructive animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5 text-destructive" />
                      )}
                    </button>
                  </div>
                </CardHeader>

                <CardContent className="p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="stat-value-large text-primary">₹{offer.offered_price}</p>
                      <p className="table-header-text mt-0.5">per slot during the offer</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm line-through text-muted-foreground">₹{offer.default_price}</p>
                      <span className={cn(badgeVariants({ variant: "success" }), "mt-1")}>
                        {offer.discount_percentage}% OFF
                      </span>
                    </div>
                  </div>

                  <div className="border-t border-dashed border-border pt-3 space-y-1.5">
                    <div className="flex items-center gap-2 body-text-muted">
                      <Calendar className="icon-md text-primary shrink-0" />
                      <span>
                        {shortDate(offer.start_date)} → {shortDate(offer.end_date)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 body-text-muted">
                      <Clock className="icon-md text-primary shrink-0" />
                      <span>
                        {showClock(offer.start_time)} – {showClock(offer.end_time)}
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <OffersTable
          offers={offers}
          onEdit={onEditOffer}
          onDelete={onDeleteOffer}
          deletingOfferId={deletingOfferId}
          getConsoleIcon={getConsoleIcon}
        />
      )}
    </motion.div>
  );
}
