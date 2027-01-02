import { PricingOffer } from "./types";
import { OFFER_STATUS_LABEL, offerStatus } from "@/lib/pricing-setup";

const STATUS_STYLE = {
  live: "border-emerald-500/20 bg-emerald-500/10 text-emerald-300",
  scheduled: "border-blue-500/20 bg-blue-500/10 text-blue-300",
  ended: "border-border bg-muted text-muted-foreground",
  off: "border-border bg-muted text-muted-foreground",
} as const;

export function OfferStatusPill({ offer }: { offer: PricingOffer }) {
  // The server's "running now" flag wins; the local clock only splits the rest into later / ended.
  const local = offerStatus(offer);
  const status = offer.is_currently_active ? "live" : local === "live" ? "scheduled" : local;
  return (
    <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs font-semibold ${STATUS_STYLE[status]}`}>
      {status === "live" && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />}
      {OFFER_STATUS_LABEL[status]}
    </span>
  );
}

