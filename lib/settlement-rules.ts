// Settlement rules, kept identical to hfg-dashboard-service
// app/services/settlement_math.py. The backend sends these fields on every
// Transactions report row; this copy only fills them in when an older backend
// does not, so the page and the download never disagree with Settings.

export type CollectedBy = "hash" | "cafe";
export type ChannelKey = "app" | "dashboard" | "kiosk" | "import" | "cafe_wallet";

export const HASH_COLLECTED_USE_CASES = new Set(["payment_gateway", "hash_wallet", "hash_global_pass"]);
export const HASH_COLLECTED_MODES = new Set(["payment_gateway", "gateway", "online", "hash_wallet"]);
export const CAFE_USE_CASES = new Set([
  "cash", "upi", "card", "pay_at_cafe", "monthly_credit", "cafe_wallet", "cafe_specific_pass", "free",
]);
const PENDING_STATUSES = new Set(["pending", "due", "unpaid"]);

export const METHOD_LABELS: Record<string, string> = {
  cash: "Cash",
  upi: "UPI",
  card: "Card",
  online: "Online (paid in Hash app)",
  hash_wallet: "Hash wallet",
  hash_pass: "Pass bought on Hash",
  cafe_wallet: "Cafe wallet",
  pay_at_cafe_due: "Pay at cafe (not collected yet)",
  pay_at_cafe: "Pay at cafe (collected)",
  monthly_credit_due: "Monthly credit (due from gamer)",
  monthly_credit: "Monthly credit (collected)",
  cafe_pass: "Cafe pass",
  free: "Free / complimentary",
  other: "Other",
};

export const CHANNEL_LABELS: Record<ChannelKey, string> = {
  app: "Booked in Hash app",
  dashboard: "Booked from dashboard",
  kiosk: "Started at cafe PC kiosk",
  import: "Imported history",
  cafe_wallet: "Cafe wallet desk",
};

const norm = (value: unknown) => String(value ?? "").trim().toLowerCase();

export function channelKey(sourceChannel: unknown): ChannelKey {
  const source = norm(sourceChannel);
  if (source === "app") return "app";
  if (source === "kiosk") return "kiosk";
  if (source === "excel_import") return "import";
  if (source === "cafe_wallet") return "cafe_wallet";
  return "dashboard";
}

export function collectedBy(useCase: unknown, mode: unknown): CollectedBy {
  const u = norm(useCase);
  if (HASH_COLLECTED_USE_CASES.has(u)) return "hash";
  if (CAFE_USE_CASES.has(u)) return "cafe";
  return HASH_COLLECTED_MODES.has(norm(mode)) ? "hash" : "cafe";
}

export function methodKey(useCase: unknown, mode: unknown, status: unknown): string {
  const u = norm(useCase);
  const m = norm(mode);
  const s = norm(status);
  const key = u || m;
  if (["payment_gateway", "gateway", "online"].includes(key)) return "online";
  if (["hash_wallet", "wallet"].includes(key)) return "hash_wallet";
  if (key === "hash_global_pass") return "hash_pass";
  if (key === "pay_at_cafe" || key === "monthly_credit") {
    if (!s || PENDING_STATUSES.has(s)) return `${key}_due`;
    if (["cash", "upi", "card"].includes(m)) return m;
    return key;
  }
  if (["pass", "cafe_specific_pass", "date_pass", "hour_pass"].includes(key)) return "cafe_pass";
  if (key === "cafe_upi") return "upi";
  return key in METHOD_LABELS ? key : "other";
}

export interface SettlementFields {
  channel: ChannelKey;
  paymentMethod: string;
  paymentMethodLabel: string;
  collectedBy: CollectedBy;
  hashOwesCafe: number;
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function settlementFields(row: {
  amount?: number | string | null;
  appFeeAmount?: number | string | null;
  paymentUseCase?: string | null;
  modeOfPayment?: string | null;
  settlementStatus?: string | null;
  sourceChannel?: string | null;
  channel?: string | null;
  paymentMethod?: string | null;
  paymentMethodLabel?: string | null;
  collectedBy?: string | null;
  hashOwesCafe?: number | null;
}): SettlementFields {
  const amount = Number(row.amount || 0);
  const fee = Number(row.appFeeAmount || 0);
  const who: CollectedBy = row.collectedBy === "hash" || row.collectedBy === "cafe"
    ? row.collectedBy
    : collectedBy(row.paymentUseCase, row.modeOfPayment);
  const method = row.paymentMethod || methodKey(row.paymentUseCase, row.modeOfPayment, row.settlementStatus);
  return {
    channel: (row.channel as ChannelKey) || channelKey(row.sourceChannel),
    paymentMethod: method,
    paymentMethodLabel: row.paymentMethodLabel || METHOD_LABELS[method] || "Other",
    collectedBy: who,
    hashOwesCafe: typeof row.hashOwesCafe === "number"
      ? row.hashOwesCafe
      : round2(who === "hash" ? amount - fee : -fee),
  };
}

export interface SettlementDay {
  date: string;
  bookings_count: number;
  gross_amount: number;
  app_fee_amount: number;
  net_amount: number;
  collected_by_cafe_amount?: number;
  collected_by_hash_amount?: number;
  app_fee_on_cafe_collected_amount?: number;
  due_from_gamers_amount?: number;
  hash_payable_amount?: number;
  paid_by_hash_amount: number;
  pending_amount: number;
}

export interface SettlementSummary {
  from: string;
  to: string;
  totals: SettlementDay & { opening_balance?: number; done_count?: number; pending_count?: number };
  rows: SettlementDay[];
  payouts?: Array<{ id: number; date: string; amount: number; transfer_mode?: string; utr_number?: string | null; remarks?: string | null }>;
}
