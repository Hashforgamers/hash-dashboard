// Builds the downloadable settlement workbook for the Transactions page.
//
// Every total in the workbook is an Excel formula over the Transactions or
// Ledger sheet, so a cafe owner can click any number and see where it comes
// from. Cached results are written too, so previews show numbers before Excel
// recalculates.
import type { Workbook, Worksheet, Cell } from "exceljs";
import {
  CHANNEL_LABELS,
  METHOD_LABELS,
  settlementFields,
  type ChannelKey,
  type SettlementSummary,
} from "./settlement-rules";
import { playTimes } from "./transaction-bills";

export interface ReportTransaction {
  id: number | string;
  source?: string;
  label?: string;
  walletKind?: string;
  bookingId?: number | null;
  userName: string;
  amount: number;
  appFeeAmount?: number;
  modeOfPayment: string;
  paymentUseCase?: string;
  bookingType: string;
  settlementStatus: string;
  slotDate: string;
  slotTime: string;
  playStart?: string | null;
  playEnd?: string | null;
  sourceChannel?: string;
  staffName?: string;
  shiftStaff?: string | null;
  staffFamily?: { staffName: string; memberName: string; relation: string } | null;
  baseAmount?: number;
  mealsAmount?: number;
  controllerAmount?: number;
  waiveOffAmount?: number;
  taxableAmount?: number;
  gstRate?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  channel?: string;
  paymentMethod?: string;
  paymentMethodLabel?: string;
  collectedBy?: string;
  hashOwesCafe?: number;
}

export interface ReportMeta {
  cafeName: string;
  gstin?: string | null;
  from: string;
  to: string;
  generatedAt?: Date;
  appFeePercentNote?: string;
  /** Cash-drawer shifts in the period (GET /api/cafe/<id>/shifts?from&to). */
  shifts?: ReportShift[];
}

export interface ReportShift {
  actor_name: string; opened_at: string; closed_at: string | null; duration_minutes: number;
  opening_cash: number; counted_cash: number | null; expected_cash: number | null; difference: number | null;
  handover_from_name?: string | null; handover_to_name?: string | null; closed_by_name?: string | null;
  opening_note?: string | null; closing_note?: string | null;
  cash_to_owner?: number | null; left_in_drawer?: number | null;
  totals: { booking_cash: number; wallet_cash: number; cash_collected: number; cash_returned: number; expected_cash: number;
    cash_to_owner_during?: number;
    upi_collected: number; upi_returned: number; payments_count: number } | null;
}

const MONEY = '"₹"#,##0.00;[Red]-"₹"#,##0.00;"₹"0.00';
const PCT = "0.0%";
const BRAND = "FF1E3A8A";
const SOFT = "FFE8EEFB";
const TOTAL_FILL = "FFF1F5F9";
const GOOD = "FF047857";
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

// ---------------------------------------------------------------- row model

type RowKind = "Booking" | "Wallet top-up" | "Wallet refund" | "Extra time collected" | "Food collected";

interface Row {
  date: string;
  time: string;
  ref: string;
  gamer: string;
  timeIn: string;
  timeOut: string;
  channel: ChannelKey;
  channelLabel: string;
  method: string;
  methodLabel: string;
  collectedBy: "Hash" | "Cafe";
  status: string;
  type: string;
  staff: string;
  shift: string;
  staffFamily: string;
  base: number;
  food: number;
  controller: number;
  discount: number;
  amount: number;
  appFee: number;
  hashOwes: number;
  dueFromGamer: number;
  taxable: number;
  gstRate: number;
  cgst: number;
  sgst: number;
  igst: number;
  kind: RowKind;
  isSale: boolean;
  isMoneyIn: boolean;
}

const WALLET_KINDS: Record<string, RowKind> = {
  topup: "Wallet top-up",
  wallet_topup: "Wallet top-up",
  refund: "Wallet refund",
  wallet_refund: "Wallet refund",
  session_collection: "Extra time collected",
  extra_time_collection: "Extra time collected",
  food_collection: "Food collected",
};

// Money is new cash in the cafe only for these methods. Cafe wallet spends,
// cafe passes and unpaid pay-at-cafe or credit were paid for earlier (or not yet).
const MONEY_IN_METHODS = new Set(["cash", "upi", "card", "pay_at_cafe", "monthly_credit", "online", "hash_wallet", "hash_pass", "other"]);

function toRow(t: ReportTransaction): Row {
  const isWallet = t.source === "cafe_wallet" || String(t.sourceChannel || "") === "cafe_wallet";
  const s = settlementFields(t);
  const amount = r2(Number(t.amount || 0));
  const appFee = isWallet ? 0 : r2(Number(t.appFeeAmount || 0));
  const kind: RowKind = isWallet
    ? WALLET_KINDS[String(t.walletKind || t.bookingType || "")] || "Extra time collected"
    : "Booking";
  const method = s.paymentMethod;
  let isSale = true;
  let isMoneyIn = MONEY_IN_METHODS.has(method);
  if (kind === "Wallet top-up" || kind === "Wallet refund") {
    isSale = false; // a top-up is the gamer's prepaid balance, not a sale yet
    isMoneyIn = true;
  } else if (isWallet) {
    isMoneyIn = !["cafe_wallet", "other"].includes(method);
  }
  return {
    date: t.slotDate || "",
    time: t.slotTime || "",
    ref: isWallet ? String(t.id) : String(t.bookingId ?? t.id ?? ""),
    gamer: t.userName || "",
    ...playTimes(t),
    channel: s.channel,
    channelLabel: CHANNEL_LABELS[s.channel] || s.channel,
    method,
    methodLabel: s.paymentMethodLabel,
    collectedBy: s.collectedBy === "hash" ? "Hash" : "Cafe",
    status: t.settlementStatus || "",
    type: t.label || t.bookingType || "",
    staff: t.staffName || "",
    shift: t.shiftStaff ? `${t.shiftStaff}'s shift` : "",
    staffFamily: t.staffFamily ? `${t.staffFamily.staffName} pays for ${t.staffFamily.memberName} (${t.staffFamily.relation})` : "",
    base: r2(Number(t.baseAmount || 0)),
    food: r2(Number(t.mealsAmount || 0)),
    controller: r2(Number(t.controllerAmount || 0)),
    discount: r2(Number(t.waiveOffAmount || 0)),
    amount,
    appFee,
    hashOwes: isWallet ? 0 : r2(s.hashOwesCafe),
    dueFromGamer: !isWallet && s.collectedBy === "cafe" && method.endsWith("_due") ? amount : 0,
    taxable: r2(Number(t.taxableAmount ?? t.amount ?? 0)),
    gstRate: Number(t.gstRate || 0),
    cgst: r2(Number(t.cgstAmount || 0)),
    sgst: r2(Number(t.sgstAmount || 0)),
    igst: r2(Number(t.igstAmount || 0)),
    kind,
    isSale,
    isMoneyIn,
  };
}

// ------------------------------------------------------------- sheet helpers

function money(cell: Cell) {
  cell.numFmt = MONEY;
  cell.alignment = { horizontal: "right" };
}

function f(cell: Cell, formula: string, result: number | string, fmt: "money" | "pct" | "int" | "text" = "money") {
  cell.value = { formula, result } as any;
  if (fmt === "money") money(cell);
  if (fmt === "pct") cell.numFmt = PCT;
}

function title(ws: Worksheet, text: string, sub?: string) {
  ws.getCell("A1").value = text;
  ws.getCell("A1").font = { bold: true, size: 16, color: { argb: BRAND } };
  if (sub) {
    ws.getCell("A2").value = sub;
    ws.getCell("A2").font = { italic: true, color: { argb: "FF475569" } };
  }
}

function section(ws: Worksheet, row: number, text: string, width = 6) {
  const cell = ws.getCell(row, 1);
  cell.value = text;
  cell.font = { bold: true, size: 12, color: { argb: "FFFFFFFF" } };
  for (let c = 1; c <= width; c++) {
    ws.getCell(row, c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: BRAND } };
  }
}

function header(ws: Worksheet, row: number, labels: string[]) {
  labels.forEach((label, i) => {
    const cell = ws.getCell(row, i + 1);
    cell.value = label;
    cell.font = { bold: true };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SOFT } };
    cell.border = { bottom: { style: "thin", color: { argb: "FF94A3B8" } } };
    cell.alignment = { wrapText: true, vertical: "middle" };
  });
}

function totalRow(ws: Worksheet, row: number, width: number) {
  for (let c = 1; c <= width; c++) {
    const cell = ws.getCell(row, c);
    cell.font = { ...(cell.font || {}), bold: true };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOTAL_FILL } };
    cell.border = { top: { style: "thin" }, bottom: { style: "double" } };
  }
}

function note(cell: Cell, text: string) {
  cell.value = text;
  cell.font = { italic: true, color: { argb: "FF64748B" } };
  cell.alignment = { wrapText: true, vertical: "top" };
}

const q = (s: string) => `"${s.replace(/"/g, '""')}"`;

// ------------------------------------------------------- Transactions sheet

const TX_COLUMNS: Array<{ key: keyof Row | "net" | "gstTotal"; label: string; width: number; money?: boolean }> = [
  { key: "date", label: "Date", width: 11 },
  { key: "time", label: "Time", width: 9 },
  { key: "ref", label: "Booking / ref", width: 12 },
  { key: "gamer", label: "Gamer", width: 18 },
  { key: "timeIn", label: "Time in", width: 16 },
  { key: "timeOut", label: "Time out", width: 16 },
  { key: "channelLabel", label: "Booked from", width: 22 },
  { key: "methodLabel", label: "Payment method", width: 26 },
  { key: "collectedBy", label: "Money collected by", width: 12 },
  { key: "status", label: "Settlement status", width: 12 },
  { key: "type", label: "Type", width: 16 },
  { key: "staff", label: "Staff", width: 14 },
  { key: "shift", label: "Shift", width: 16 },
  { key: "staffFamily", label: "Staff family", width: 30 },
  { key: "base", label: "Gaming", width: 11, money: true },
  { key: "food", label: "Food & extras", width: 11, money: true },
  { key: "controller", label: "Controller", width: 11, money: true },
  { key: "discount", label: "Discount", width: 11, money: true },
  { key: "amount", label: "Amount paid by gamer", width: 13, money: true },
  { key: "appFee", label: "App fee (Hash)", width: 11, money: true },
  { key: "net", label: "Net after app fee", width: 12, money: true },
  { key: "hashOwes", label: "Hash owes you (+) / you owe Hash (−)", width: 15, money: true },
  { key: "dueFromGamer", label: "Still due from gamer", width: 12, money: true },
  { key: "taxable", label: "Taxable value", width: 12, money: true },
  { key: "gstRate", label: "GST %", width: 7 },
  { key: "cgst", label: "CGST", width: 10, money: true },
  { key: "sgst", label: "SGST", width: 10, money: true },
  { key: "igst", label: "IGST", width: 10, money: true },
  { key: "gstTotal", label: "Total GST", width: 10, money: true },
  { key: "kind", label: "Row kind", width: 18 },
  { key: "isSale", label: "Counts as sale?", width: 9 },
  { key: "isMoneyIn", label: "New money in?", width: 9 },
];
const COL: Record<string, string> = {};
TX_COLUMNS.forEach((c, i) => {
  COL[c.key] = i < 26 ? String.fromCharCode(65 + i) : `A${String.fromCharCode(65 + i - 26)}`;
});

function buildTransactions(ws: Worksheet, rows: Row[]) {
  ws.columns = TX_COLUMNS.map((c) => ({ width: c.width }));
  header(ws, 1, TX_COLUMNS.map((c) => c.label));
  ws.getRow(1).height = 45;
  rows.forEach((row, i) => {
    const r = i + 2;
    TX_COLUMNS.forEach((c, ci) => {
      const cell = ws.getCell(r, ci + 1);
      if (c.key === "net") {
        f(cell, `${COL.amount}${r}-${COL.appFee}${r}`, r2(row.amount - row.appFee));
      } else if (c.key === "gstTotal") {
        f(cell, `${COL.cgst}${r}+${COL.sgst}${r}+${COL.igst}${r}`, r2(row.cgst + row.sgst + row.igst));
      } else if (c.key === "hashOwes") {
        const formula = row.kind === "Booking"
          ? `IF(${COL.collectedBy}${r}="Hash",${COL.amount}${r}-${COL.appFee}${r},-${COL.appFee}${r})`
          : "0";
        f(cell, formula, row.hashOwes);
      } else if (c.key === "isSale" || c.key === "isMoneyIn") {
        cell.value = row[c.key] ? "Yes" : "No";
      } else {
        cell.value = row[c.key as keyof Row] as any;
        if (c.money) money(cell);
      }
    });
  });
  const last = rows.length + 1;
  const t = last + 1;
  ws.getCell(t, 1).value = "TOTAL";
  TX_COLUMNS.forEach((c, ci) => {
    if (!c.money) return;
    const col = COL[c.key];
    const sum = rows.reduce((acc, row) => {
      if (c.key === "net") return acc + row.amount - row.appFee;
      if (c.key === "gstTotal") return acc + row.cgst + row.sgst + row.igst;
      return acc + Number(row[c.key as keyof Row] || 0);
    }, 0);
    f(ws.getCell(t, ci + 1), `SUM(${col}2:${col}${Math.max(last, 2)})`, r2(sum));
  });
  totalRow(ws, t, TX_COLUMNS.length);
  ws.views = [{ state: "frozen", ySplit: 1, xSplit: 4 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(last, 1), column: TX_COLUMNS.length } };
  return Math.max(last, 2);
}

// ----------------------------------------------------------- formula ranges

function ranges(last: number) {
  const r = (key: string) => `Transactions!$${COL[key]}$2:$${COL[key]}$${last}`;
  return {
    amount: r("amount"), appFee: r("appFee"), hashOwes: r("hashOwes"), due: r("dueFromGamer"),
    channel: r("channelLabel"), method: r("methodLabel"), who: r("collectedBy"), kind: r("kind"),
    sale: r("isSale"), moneyIn: r("isMoneyIn"), taxable: r("taxable"), cgst: r("cgst"), sgst: r("sgst"),
    igst: r("igst"), status: r("status"),
  };
}

// ---------------------------------------------------------------- Summary

function buildSummary(ws: Worksheet, rows: Row[], last: number, meta: ReportMeta, settlementCells: { net: string; closing: string }, values: { net: number; closing: number }) {
  const R = ranges(last);
  ws.columns = [{ width: 44 }, { width: 12 }, { width: 16 }, { width: 16 }, { width: 16 }, { width: 60 }];
  title(ws, `Settlement report · ${meta.cafeName}`, `Period ${meta.from} to ${meta.to}`);
  ws.getCell("A3").value = `GSTIN: ${meta.gstin || "not set"}`;
  ws.getCell("A4").value = `Generated ${(meta.generatedAt || new Date()).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST`;
  note(ws.getCell("A5"), "Covers every transaction in the period. Search and filters on the page are not applied, so totals always match the Settlement Report in Settings.");
  ws.mergeCells("A5:F5");

  const bookings = rows.filter((r) => r.kind === "Booking");
  const sales = rows.filter((r) => r.isSale);
  const sum = (list: Row[], pick: (r: Row) => number) => r2(list.reduce((a, r) => a + pick(r), 0));

  let row = 7;
  section(ws, row, "1. Key numbers"); row++;
  header(ws, row, ["", "", "Amount", "", "", "How it is worked out"]); row++;
  const key = (label: string, formula: string, result: number, how: string, strong = false) => {
    ws.getCell(row, 1).value = label;
    f(ws.getCell(row, 3), formula, result);
    note(ws.getCell(row, 6), how);
    if (strong) {
      ws.getCell(row, 1).font = { bold: true };
      ws.getCell(row, 3).font = { bold: true, color: { argb: GOOD } };
    }
    row++;
  };
  key("Total sales (what gamers paid)", `SUMIFS(${R.amount},${R.sale},"Yes")`, sum(sales, (r) => r.amount),
    "All bookings, food and extras, after discounts. Wallet top-ups are not sales until they are spent.");
  ws.getCell(row, 1).value = "Number of bookings";
  f(ws.getCell(row, 3), `COUNTIFS(${R.kind},"Booking")`, bookings.length, "int");
  row++;
  key("Money you collected at the cafe", `SUMIFS(${R.amount},${R.moneyIn},"Yes",${R.who},"Cafe")`,
    sum(rows.filter((r) => r.isMoneyIn && r.collectedBy === "Cafe"), (r) => r.amount),
    "Cash, UPI and card taken at your desk, collected pay-at-cafe and credit, and cafe wallet top-ups minus refunds. This money is already with you.");
  key("Money Hash collected for you", `SUMIFS(${R.amount},${R.who},"Hash",${R.kind},"Booking")`,
    sum(bookings.filter((r) => r.collectedBy === "Hash"), (r) => r.amount),
    "Online payments in the Hash app, Hash wallet and Hash passes. Hash pays this to you after the app fee.");
  key("Still to collect from gamers", `SUM(${R.due})`, sum(rows, (r) => r.dueFromGamer),
    "Pay-at-cafe and monthly credit bookings that are not marked collected yet.");
  key("App fee charged by Hash", `SUMIFS(${R.appFee},${R.kind},"Booking")`, sum(bookings, (r) => r.appFee),
    meta.appFeePercentNote || "Charged only on bookings made in the Hash app. See the Settlement sheet.");
  key("Net Hash owes you for this period", `Settlement!${settlementCells.net}`, values.net,
    "Money Hash collected for you, minus every app fee. See the Settlement sheet, step by step.", true);
  key("Balance Hash still owes you at period end", `Settlement!${settlementCells.closing}`, values.closing,
    "Includes anything owed from before this period, minus payouts Hash has already sent.", true);

  // 2. By where it was booked
  row++;
  section(ws, row, "2. Sales by where it was booked"); row++;
  header(ws, row, ["Booked from", "Count", "Sales", "App fee", "Net after app fee", "Share of sales"]); row++;
  const channelStart = row;
  const totalSales = sum(sales, (r) => r.amount);
  const salesCell = (r0: number) => `C${r0}`;
  const channels = (Object.keys(CHANNEL_LABELS) as ChannelKey[]).filter((c) => sales.some((r) => r.channel === c));
  const channelEnd = channelStart + Math.max(channels.length, 1) - 1;
  const channelTotalRow = channelEnd + 1;
  for (const c of channels) {
    const label = CHANNEL_LABELS[c];
    const list = sales.filter((r) => r.channel === c);
    ws.getCell(row, 1).value = label;
    f(ws.getCell(row, 2), `COUNTIFS(${R.channel},${q(label)},${R.sale},"Yes")`, list.length, "int");
    f(ws.getCell(row, 3), `SUMIFS(${R.amount},${R.channel},${q(label)},${R.sale},"Yes")`, sum(list, (r) => r.amount));
    f(ws.getCell(row, 4), `SUMIFS(${R.appFee},${R.channel},${q(label)},${R.sale},"Yes")`, sum(list, (r) => r.appFee));
    f(ws.getCell(row, 5), `C${row}-D${row}`, sum(list, (r) => r.amount - r.appFee));
    f(ws.getCell(row, 6), `IF($C$${channelTotalRow}=0,0,C${row}/$C$${channelTotalRow})`, totalSales ? sum(list, (r) => r.amount) / totalSales : 0, "pct");
    row++;
  }
  if (!channels.length) row++;
  ws.getCell(row, 1).value = "Subtotal";
  f(ws.getCell(row, 2), `SUM(B${channelStart}:B${channelEnd})`, sales.length, "int");
  f(ws.getCell(row, 3), `SUM(C${channelStart}:C${channelEnd})`, totalSales);
  f(ws.getCell(row, 4), `SUM(D${channelStart}:D${channelEnd})`, sum(sales, (r) => r.appFee));
  f(ws.getCell(row, 5), `SUM(E${channelStart}:E${channelEnd})`, sum(sales, (r) => r.amount - r.appFee));
  f(ws.getCell(row, 6), `IF(${salesCell(row)}=0,0,1)`, totalSales ? 1 : 0, "pct");
  totalRow(ws, row, 6);
  row += 2;

  // 3. By payment method
  section(ws, row, "3. Sales by payment method"); row++;
  header(ws, row, ["Payment method", "Count", "Sales", "Collected by", "App fee", "Share of sales"]); row++;
  const methodStart = row;
  const methods = Object.keys(METHOD_LABELS).filter((m) => sales.some((r) => r.method === m));
  const methodEnd = methodStart + Math.max(methods.length, 1) - 1;
  const methodTotalRow = methodEnd + 1;
  for (const m of methods) {
    const label = METHOD_LABELS[m];
    const list = sales.filter((r) => r.method === m);
    ws.getCell(row, 1).value = label;
    f(ws.getCell(row, 2), `COUNTIFS(${R.method},${q(label)},${R.sale},"Yes")`, list.length, "int");
    f(ws.getCell(row, 3), `SUMIFS(${R.amount},${R.method},${q(label)},${R.sale},"Yes")`, sum(list, (r) => r.amount));
    ws.getCell(row, 4).value = list[0]?.collectedBy === "Hash" ? "Hash" : "Cafe";
    f(ws.getCell(row, 5), `SUMIFS(${R.appFee},${R.method},${q(label)},${R.sale},"Yes")`, sum(list, (r) => r.appFee));
    f(ws.getCell(row, 6), `IF($C$${methodTotalRow}=0,0,C${row}/$C$${methodTotalRow})`, totalSales ? sum(list, (r) => r.amount) / totalSales : 0, "pct");
    row++;
  }
  if (!methods.length) row++;
  ws.getCell(row, 1).value = "Total";
  f(ws.getCell(row, 2), `SUM(B${methodStart}:B${methodEnd})`, sales.length, "int");
  f(ws.getCell(row, 3), `SUM(C${methodStart}:C${methodEnd})`, totalSales);
  f(ws.getCell(row, 5), `SUM(E${methodStart}:E${methodEnd})`, sum(sales, (r) => r.appFee));
  f(ws.getCell(row, 6), `IF(C${row}=0,0,1)`, totalSales ? 1 : 0, "pct");
  totalRow(ws, row, 6);
  row += 2;

  // 4. Where booked x who collected
  section(ws, row, "4. Where it was booked, and who holds the money"); row++;
  header(ws, row, ["Booked from", "", "Collected by Hash", "Collected by cafe", "Total", ""]); row++;
  const splitStart = row;
  for (const c of channels) {
    const label = CHANNEL_LABELS[c];
    const list = sales.filter((r) => r.channel === c);
    ws.getCell(row, 1).value = label;
    f(ws.getCell(row, 3), `SUMIFS(${R.amount},${R.channel},${q(label)},${R.sale},"Yes",${R.who},"Hash")`, sum(list.filter((r) => r.collectedBy === "Hash"), (r) => r.amount));
    f(ws.getCell(row, 4), `SUMIFS(${R.amount},${R.channel},${q(label)},${R.sale},"Yes",${R.who},"Cafe")`, sum(list.filter((r) => r.collectedBy === "Cafe"), (r) => r.amount));
    f(ws.getCell(row, 5), `C${row}+D${row}`, sum(list, (r) => r.amount));
    row++;
  }
  if (!channels.length) row++;
  const splitEnd = row - 1;
  ws.getCell(row, 1).value = "Total";
  f(ws.getCell(row, 3), `SUM(C${splitStart}:C${splitEnd})`, sum(sales.filter((r) => r.collectedBy === "Hash"), (r) => r.amount));
  f(ws.getCell(row, 4), `SUM(D${splitStart}:D${splitEnd})`, sum(sales.filter((r) => r.collectedBy === "Cafe"), (r) => r.amount));
  f(ws.getCell(row, 5), `SUM(E${splitStart}:E${splitEnd})`, totalSales);
  totalRow(ws, row, 6);
  note(ws.getCell(row + 1, 1), "An app booking can still be paid at your cafe (pay at cafe). Its money is with you, but its app fee is taken from your Hash payout.");
  ws.mergeCells(row + 1, 1, row + 1, 6);
  row += 3;

  // 5. GST
  section(ws, row, "5. GST on your sales (your tax, not a Hash deduction)"); row++;
  header(ws, row, ["", "", "Amount", "", "", "Note"]); row++;
  const gstLines: Array<[string, string, number, string]> = [
    ["Taxable value", `SUMIFS(${R.taxable},${R.sale},"Yes")`, sum(sales, (r) => r.taxable), "Value before GST, as recorded on each booking."],
    ["CGST", `SUM(${R.cgst})`, sum(rows, (r) => r.cgst), "Same-state sale: half the GST."],
    ["SGST", `SUM(${R.sgst})`, sum(rows, (r) => r.sgst), "Same-state sale: the other half."],
    ["IGST", `SUM(${R.igst})`, sum(rows, (r) => r.igst), "Other-state sale."],
  ];
  const gstStart = row;
  for (const [label, formula, result, how] of gstLines) {
    ws.getCell(row, 1).value = label;
    f(ws.getCell(row, 3), formula, result);
    note(ws.getCell(row, 6), how);
    row++;
  }
  ws.getCell(row, 1).value = "Total GST";
  f(ws.getCell(row, 3), `SUM(C${gstStart + 1}:C${row - 1})`, sum(rows, (r) => r.cgst + r.sgst + r.igst));
  note(ws.getCell(row, 6), "You deposit this with the government if you are GST registered. Hash does not deduct it from your payout.");
  totalRow(ws, row, 6);
  row += 2;

  // 6. Cafe wallet desk money
  const wallet = rows.filter((r) => r.kind !== "Booking");
  section(ws, row, "6. Cafe wallet desk money"); row++;
  header(ws, row, ["", "Count", "Amount", "", "", "Note"]); row++;
  const walletLines: Array<[RowKind, string]> = [
    ["Wallet top-up", "Gamers' prepaid balance. Money in, but counted as a sale only when it is spent."],
    ["Wallet refund", "Balance returned to gamers."],
    ["Extra time collected", "Extra time charged at the desk."],
    ["Food collected", "Food charged at the desk."],
  ];
  const walletStart = row;
  for (const [kind, how] of walletLines) {
    const list = wallet.filter((r) => r.kind === kind);
    ws.getCell(row, 1).value = kind;
    f(ws.getCell(row, 2), `COUNTIFS(${R.kind},${q(kind)})`, list.length, "int");
    f(ws.getCell(row, 3), `SUMIFS(${R.amount},${R.kind},${q(kind)})`, sum(list, (r) => r.amount));
    note(ws.getCell(row, 6), how);
    row++;
  }
  ws.getCell(row, 1).value = "Net wallet desk money";
  f(ws.getCell(row, 3), `SUM(C${walletStart}:C${row - 1})`, sum(wallet, (r) => r.amount));
  totalRow(ws, row, 6);
  ws.views = [{ state: "frozen", ySplit: 5 }];
}

// -------------------------------------------------------------- Settlement

function buildSettlement(ws: Worksheet, rows: Row[], last: number, summary: SettlementSummary | null, meta: ReportMeta) {
  const R = ranges(last);
  ws.columns = [{ width: 6 }, { width: 58 }, { width: 18 }, { width: 70 }];
  title(ws, "What Hash pays you", `Period ${meta.from} to ${meta.to}. Each line is a formula: click it to see how it is worked out.`);
  const bookings = rows.filter((r) => r.kind === "Booking");
  const sum = (list: Row[], pick: (r: Row) => number) => r2(list.reduce((a, r) => a + pick(r), 0));
  const hashCollected = sum(bookings.filter((r) => r.collectedBy === "Hash"), (r) => r.amount);
  const feeOnHash = sum(bookings.filter((r) => r.collectedBy === "Hash"), (r) => r.appFee);
  const feeOnCafe = sum(bookings.filter((r) => r.collectedBy === "Cafe"), (r) => r.appFee);
  const net = r2(hashCollected - feeOnHash - feeOnCafe);
  const opening = r2(Number(summary?.totals?.opening_balance || 0));
  const payouts = summary?.payouts || [];
  const paid = r2(payouts.reduce((a, p) => a + Number(p.amount || 0), 0) || Number(summary?.totals?.paid_by_hash_amount || 0));
  const closing = r2(opening + net - paid);

  header(ws, 4, ["Step", "What", "Amount", "How it is worked out"]);
  let row = 5;
  const line = (step: string, label: string, formula: string, result: number, how: string, strong = false) => {
    ws.getCell(row, 1).value = step;
    ws.getCell(row, 2).value = label;
    f(ws.getCell(row, 3), formula, result);
    note(ws.getCell(row, 4), how);
    if (strong) {
      totalRow(ws, row, 4);
      ws.getCell(row, 3).font = { bold: true, color: { argb: GOOD } };
    }
    return `C${row++}`;
  };
  const a = line("A", "Money Hash collected for you", `SUMIFS(${R.amount},${R.who},"Hash",${R.kind},"Booking")`, hashCollected,
    "Online (Razorpay) payments, Hash wallet and Hash passes on your bookings. Refunds show as minus amounts.");
  const b = line("B", "Less: app fee on those bookings", `-SUMIFS(${R.appFee},${R.who},"Hash",${R.kind},"Booking")`, -feeOnHash,
    "Hash's platform fee. It is charged only on bookings made in the Hash app.");
  const c = line("C", "Less: app fee on app bookings you collected yourself", `-SUMIFS(${R.appFee},${R.who},"Cafe",${R.kind},"Booking")`, -feeOnCafe,
    "App bookings the gamer paid at your cafe. You hold that money, so the fee is taken from what Hash owes you.");
  const d = line("D", "Less: payment gateway charges", "0", 0,
    "Not deducted. Hash's billing records no gateway fee against cafes.");
  const e = line("E", "Less: GST on the app fee", "0", 0,
    "Not deducted. No GST is charged on the app fee in Hash's billing today.");
  const netCell = line("=", "Net Hash owes you for this period", `${a}+${b}+${c}+${d}+${e}`, net,
    "A minus B, C, D and E. Equals the 'Hash owes you' column total on the Transactions sheet.", true);
  row++;
  const o = line("F", "Add: balance Hash owed you before this period", String(opening), opening,
    "Everything owed from earlier days minus payouts already made, from the Settlement Report.");
  const p = line("G", "Less: payouts Hash sent you in this period", `-SUM(Payouts!C:C)`, -paid,
    "Bank or UPI transfers recorded by Hash. See the Payouts sheet for UTR numbers.");
  const closingCell = line("=", "Balance Hash still owes you", `${netCell}+${o}+${p}`, closing,
    "If this is negative, you owe Hash the app fees on bookings you collected yourself.", true);
  row++;

  // Agreement with the Settlement Report in Settings
  section(ws, row, "Checks", 4); row++;
  const check = (label: string, formula: string, ok: boolean, how: string) => {
    ws.getCell(row, 2).value = label;
    ws.getCell(row, 3).value = { formula, result: ok ? "OK" : "Check" } as any;
    ws.getCell(row, 3).font = { bold: true, color: { argb: ok ? GOOD : "FFB91C1C" } };
    note(ws.getCell(row, 4), how);
    row++;
  };
  check("Net matches the Transactions sheet", `IF(ABS(${netCell}-SUM(${R.hashOwes}))<0.01,"OK","Check")`, true,
    "Step '=' equals the total of the 'Hash owes you' column.");
  check("Ledger is balanced", `IF(ABS('Trial balance'!B${TB_TOTAL_ROW_PLACEHOLDER}-'Trial balance'!C${TB_TOTAL_ROW_PLACEHOLDER})<0.01,"OK","Check")`, true,
    "Total debits equal total credits on the Trial balance sheet.");
  if (summary) {
    const settingsNet = r2(Number(summary.totals?.hash_payable_amount ?? summary.totals?.net_amount ?? 0));
    const settingsPending = r2(Number(summary.totals?.pending_amount || 0));
    const okNet = Math.abs(settingsNet - net) < 0.01;
    const okPending = Math.abs(settingsPending - closing) < 0.01;
    ws.getCell(row, 2).value = "Hash payable shown in Settings › Settlement Report";
    ws.getCell(row, 3).value = settingsNet; money(ws.getCell(row, 3)); row++;
    check("Matches this sheet", `IF(ABS(C${row - 1}-${netCell})<0.01,"OK","Check")`, okNet,
      "Settings and this report use the same rules from the Hash backend.");
    ws.getCell(row, 2).value = "Pending shown in Settings › Settlement Report";
    ws.getCell(row, 3).value = settingsPending; money(ws.getCell(row, 3)); row++;
    check("Matches this sheet", `IF(ABS(C${row - 1}-${closingCell})<0.01,"OK","Check")`, okPending,
      "Pending in Settings is the balance Hash still owes you at the end of the period.");
  }
  row++;
  section(ws, row, "About the app fee", 4); row++;
  note(ws.getCell(row, 2), meta.appFeePercentNote ||
    "The app fee is Hash's platform fee on bookings made in the Hash app. Bookings from your dashboard, the cafe PC kiosk or the cafe wallet desk carry no app fee. The fee on each booking is in the 'App fee (Hash)' column of the Transactions sheet.");
  ws.mergeCells(row, 2, row, 4);
  ws.getRow(row).height = 48;
  return { net: netCell, closing: closingCell, values: { net, closing } };
}

const TB_TOTAL_ROW_PLACEHOLDER = "__TB_TOTAL__";

// ----------------------------------------------------- Ledger and statements

interface Entry { date: string; ref: string; text: string; account: string; debit: number; credit: number }

const ACCOUNTS = {
  cash: "Cash in drawer",
  bank: "UPI / card / bank",
  hash: "Receivable from Hash",
  gamers: "Due from gamers",
  wallet: "Cafe wallet balances (gamers' prepaid money)",
  pass: "Cafe passes (prepaid)",
  other: "Collected at cafe (other)",
  fee: "App fee paid to Hash (expense)",
  opening: "Opening balance with Hash",
};

function salesAccount(channel: ChannelKey) {
  return `Sales · ${CHANNEL_LABELS[channel]}`;
}

function holdingAccount(r: Row) {
  if (r.collectedBy === "Hash") return ACCOUNTS.hash;
  if (r.method.endsWith("_due")) return ACCOUNTS.gamers;
  if (r.method === "cafe_wallet") return ACCOUNTS.wallet;
  if (r.method === "cafe_pass") return ACCOUNTS.pass;
  if (r.method === "cash" || r.method === "pay_at_cafe" || r.method === "monthly_credit") return ACCOUNTS.cash;
  if (r.method === "upi" || r.method === "card") return ACCOUNTS.bank;
  return ACCOUNTS.other;
}

function journal(rows: Row[], summary: SettlementSummary | null, meta: ReportMeta): Entry[] {
  const out: Entry[] = [];
  const pair = (date: string, ref: string, text: string, debitAcc: string, creditAcc: string, amount: number) => {
    if (!amount) return;
    // A minus amount (refund, reversal) swaps the sides so both stay positive.
    const [dr, cr, amt] = amount > 0 ? [debitAcc, creditAcc, amount] : [creditAcc, debitAcc, -amount];
    out.push({ date, ref, text, account: dr, debit: r2(amt), credit: 0 });
    out.push({ date, ref, text, account: cr, debit: 0, credit: r2(amt) });
  };
  const opening = r2(Number(summary?.totals?.opening_balance || 0));
  pair(meta.from, "OPEN", "Balance Hash owed you before this period", ACCOUNTS.hash, ACCOUNTS.opening, opening);
  const sorted = [...rows].sort((x, y) => `${x.date}${x.time}`.localeCompare(`${y.date}${y.time}`));
  for (const r of sorted) {
    const who = r.gamer ? ` · ${r.gamer}` : "";
    if (r.kind === "Booking") {
      pair(r.date, r.ref, `Booking ${r.ref}${who} · ${r.methodLabel}`, holdingAccount(r), salesAccount(r.channel), r.amount);
      pair(r.date, r.ref, `App fee on booking ${r.ref}`, ACCOUNTS.fee, ACCOUNTS.hash, r.appFee);
    } else {
      const moneyAcc = r.method === "upi" || r.method === "card" ? ACCOUNTS.bank : ACCOUNTS.cash;
      if (r.kind === "Wallet top-up" || r.kind === "Wallet refund") {
        pair(r.date, r.ref, `${r.kind}${who}`, moneyAcc, ACCOUNTS.wallet, r.amount);
      } else {
        pair(r.date, r.ref, `${r.kind}${who}`, r.isMoneyIn ? moneyAcc : ACCOUNTS.wallet, salesAccount("cafe_wallet"), r.amount);
      }
    }
  }
  for (const p of summary?.payouts || []) {
    pair(p.date, p.utr_number || `PAYOUT-${p.id}`, `Payout from Hash (${p.transfer_mode || "bank"})`, ACCOUNTS.bank, ACCOUNTS.hash, Number(p.amount || 0));
  }
  return out;
}

function buildLedger(ws: Worksheet, entries: Entry[]) {
  ws.columns = [{ width: 11 }, { width: 14 }, { width: 52 }, { width: 40 }, { width: 14 }, { width: 14 }];
  title(ws, "Ledger (double entry)", "Every rupee is written twice: once as a debit, once as a credit. Both columns always add up to the same total.");
  header(ws, 4, ["Date", "Ref", "Particulars", "Account", "Debit", "Credit"]);
  entries.forEach((e, i) => {
    const r = i + 5;
    ws.getCell(r, 1).value = e.date;
    ws.getCell(r, 2).value = e.ref;
    ws.getCell(r, 3).value = e.text;
    ws.getCell(r, 4).value = e.account;
    if (e.debit) { ws.getCell(r, 5).value = e.debit; money(ws.getCell(r, 5)); }
    if (e.credit) { ws.getCell(r, 6).value = e.credit; money(ws.getCell(r, 6)); }
  });
  const last = Math.max(entries.length + 4, 5);
  const t = last + 1;
  ws.getCell(t, 3).value = "TOTAL";
  f(ws.getCell(t, 5), `SUM(E5:E${last})`, r2(entries.reduce((a, e) => a + e.debit, 0)));
  f(ws.getCell(t, 6), `SUM(F5:F${last})`, r2(entries.reduce((a, e) => a + e.credit, 0)));
  totalRow(ws, t, 6);
  ws.views = [{ state: "frozen", ySplit: 4 }];
  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: last, column: 6 } };
  return last;
}

const ACCOUNT_NOTES: Record<string, string> = {
  [ACCOUNTS.cash]: "Cash you should have from desk sales and top-ups.",
  [ACCOUNTS.bank]: "UPI and card money, plus payouts received from Hash.",
  [ACCOUNTS.hash]: "Debit balance: Hash owes you this. Credit balance: you owe Hash.",
  [ACCOUNTS.gamers]: "Pay-at-cafe and credit bookings not collected yet.",
  [ACCOUNTS.wallet]: "Credit balance: prepaid money gamers still hold in your cafe wallet from this period.",
  [ACCOUNTS.pass]: "Bookings covered by passes sold earlier.",
  [ACCOUNTS.fee]: "Total app fee Hash charged you.",
  [ACCOUNTS.opening]: "Balance carried in from before this period.",
};

function buildTrialBalance(ws: Worksheet, entries: Entry[], ledgerLast: number) {
  ws.columns = [{ width: 44 }, { width: 16 }, { width: 16 }, { width: 18 }, { width: 64 }];
  title(ws, "Trial balance", "Each account's debits and credits from the Ledger. Total debits must equal total credits.");
  header(ws, 4, ["Account", "Debit", "Credit", "Balance (Dr − Cr)", "What it means"]);
  const accounts = Array.from(new Set(entries.map((e) => e.account)));
  const order = Object.values(ACCOUNTS);
  accounts.sort((x, y) => {
    const ix = order.indexOf(x) === -1 ? 50 : order.indexOf(x);
    const iy = order.indexOf(y) === -1 ? 50 : order.indexOf(y);
    return ix - iy || x.localeCompare(y);
  });
  let row = 5;
  for (const acc of accounts) {
    const dr = r2(entries.filter((e) => e.account === acc).reduce((a, e) => a + e.debit, 0));
    const cr = r2(entries.filter((e) => e.account === acc).reduce((a, e) => a + e.credit, 0));
    ws.getCell(row, 1).value = acc;
    f(ws.getCell(row, 2), `SUMIFS(Ledger!$E$5:$E$${ledgerLast},Ledger!$D$5:$D$${ledgerLast},${q(acc)})`, dr);
    f(ws.getCell(row, 3), `SUMIFS(Ledger!$F$5:$F$${ledgerLast},Ledger!$D$5:$D$${ledgerLast},${q(acc)})`, cr);
    f(ws.getCell(row, 4), `B${row}-C${row}`, r2(dr - cr));
    note(ws.getCell(row, 5), acc.startsWith("Sales · ") ? "Sales booked through this channel (credit)." : ACCOUNT_NOTES[acc] || "");
    row++;
  }
  const totalDr = r2(entries.reduce((a, e) => a + e.debit, 0));
  const totalCr = r2(entries.reduce((a, e) => a + e.credit, 0));
  ws.getCell(row, 1).value = "TOTAL";
  f(ws.getCell(row, 2), `SUM(B5:B${row - 1})`, totalDr);
  f(ws.getCell(row, 3), `SUM(C5:C${row - 1})`, totalCr);
  f(ws.getCell(row, 4), `B${row}-C${row}`, r2(totalDr - totalCr));
  totalRow(ws, row, 5);
  ws.getCell(row + 1, 1).value = "Debits equal credits?";
  ws.getCell(row + 1, 2).value = { formula: `IF(ABS(B${row}-C${row})<0.01,"Yes, balanced","No, check")`, result: Math.abs(totalDr - totalCr) < 0.01 ? "Yes, balanced" : "No, check" } as any;
  ws.getCell(row + 1, 2).font = { bold: true, color: { argb: GOOD } };
  return row;
}

function buildHashStatement(ws: Worksheet, entries: Entry[]) {
  ws.columns = [{ width: 11 }, { width: 14 }, { width: 56 }, { width: 16 }, { width: 16 }, { width: 18 }];
  title(ws, "Your account with Hash", "Only the entries between you and Hash, with a running balance. Last balance = what Hash still owes you.");
  header(ws, 4, ["Date", "Ref", "What happened", "Hash owes you more (+)", "Deducted or paid (−)", "Balance Hash owes you"]);
  const lines = entries.filter((e) => e.account === ACCOUNTS.hash);
  let balance = 0;
  lines.forEach((e, i) => {
    const r = i + 5;
    balance = r2(balance + e.debit - e.credit);
    ws.getCell(r, 1).value = e.date;
    ws.getCell(r, 2).value = e.ref;
    ws.getCell(r, 3).value = e.text;
    if (e.debit) { ws.getCell(r, 4).value = e.debit; money(ws.getCell(r, 4)); }
    if (e.credit) { ws.getCell(r, 5).value = e.credit; money(ws.getCell(r, 5)); }
    f(ws.getCell(r, 6), r === 5 ? `D5-E5` : `F${r - 1}+D${r}-E${r}`, balance);
  });
  const last = Math.max(lines.length + 4, 5);
  const t = last + 1;
  ws.getCell(t, 3).value = "Closing balance";
  f(ws.getCell(t, 4), `SUM(D5:D${last})`, r2(lines.reduce((a, e) => a + e.debit, 0)));
  f(ws.getCell(t, 5), `SUM(E5:E${last})`, r2(lines.reduce((a, e) => a + e.credit, 0)));
  f(ws.getCell(t, 6), `D${t}-E${t}`, balance);
  totalRow(ws, t, 6);
  ws.views = [{ state: "frozen", ySplit: 4 }];
}

function buildDaily(ws: Worksheet, summary: SettlementSummary | null) {
  ws.columns = [{ width: 12 }, { width: 10 }, { width: 14 }, { width: 12 }, { width: 14 }, { width: 15 }, { width: 15 }, { width: 15 }, { width: 14 }, { width: 16 }];
  title(ws, "Date-wise settlement", "Same numbers as Settings › Settlement Report and the Settlement tab on the Transactions page.");
  header(ws, 4, ["Date", "Bookings", "Gross", "App fee", "Net after app fee", "Collected by cafe", "Collected by Hash", "Hash owes you (day)", "Paid by Hash", "Balance still owed"]);
  ws.getRow(4).height = 32;
  const rows = [...(summary?.rows || [])].sort((a, b) => a.date.localeCompare(b.date));
  rows.forEach((d, i) => {
    const r = i + 5;
    const values = [d.date, d.bookings_count, d.gross_amount, d.app_fee_amount, d.net_amount, d.collected_by_cafe_amount ?? 0,
      d.collected_by_hash_amount ?? 0, d.hash_payable_amount ?? 0, d.paid_by_hash_amount, d.pending_amount];
    values.forEach((v, ci) => {
      const cell = ws.getCell(r, ci + 1);
      cell.value = v as any;
      if (ci >= 2) money(cell);
    });
  });
  const last = Math.max(rows.length + 4, 5);
  const t = last + 1;
  ws.getCell(t, 1).value = "TOTAL";
  const tot = summary?.totals;
  const cols: Array<[number, string, number]> = [
    [2, "B", tot?.bookings_count || 0], [3, "C", tot?.gross_amount || 0], [4, "D", tot?.app_fee_amount || 0],
    [5, "E", tot?.net_amount || 0], [6, "F", tot?.collected_by_cafe_amount || 0], [7, "G", tot?.collected_by_hash_amount || 0],
    [8, "H", tot?.hash_payable_amount || 0], [9, "I", tot?.paid_by_hash_amount || 0],
  ];
  for (const [ci, col, result] of cols) f(ws.getCell(t, ci), `SUM(${col}5:${col}${last})`, result, ci === 2 ? "int" : "money");
  ws.getCell(t, 10).value = tot?.pending_amount ?? 0; money(ws.getCell(t, 10));
  totalRow(ws, t, 10);
  note(ws.getCell(t + 2, 1), summary
    ? `Balance still owed starts from ₹${Number(tot?.opening_balance || 0).toFixed(2)} owed before ${summary.from}. Paid by Hash counts only payouts Hash actually sent, never cash you collected yourself.`
    : "The Settlement Report could not be loaded when this file was made, so this sheet is empty. The other sheets are complete.");
  ws.mergeCells(t + 2, 1, t + 2, 10);
  ws.getRow(t + 2).height = 32;
  ws.views = [{ state: "frozen", ySplit: 4 }];
}

function buildPayouts(ws: Worksheet, summary: SettlementSummary | null) {
  ws.columns = [{ width: 12 }, { width: 12 }, { width: 14 }, { width: 24 }, { width: 40 }];
  header(ws, 1, ["Date", "Mode", "Amount", "UTR", "Remarks"]);
  (summary?.payouts || []).forEach((p, i) => {
    const r = i + 2;
    ws.getCell(r, 1).value = p.date;
    ws.getCell(r, 2).value = p.transfer_mode || "";
    ws.getCell(r, 3).value = Number(p.amount || 0); money(ws.getCell(r, 3));
    ws.getCell(r, 4).value = p.utr_number || "";
    ws.getCell(r, 5).value = p.remarks || "";
  });
  if (!summary?.payouts?.length) note(ws.getCell(2, 5), "No payouts from Hash in this period.");
}

const ist = (iso: string | null) => iso
  ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })
  : "Still open";

function buildShifts(ws: Worksheet, shifts: ReportShift[]) {
  const cols: Array<[string, number, boolean?]> = [
    ["Staff", 16], ["Started (IST)", 20], ["Ended (IST)", 20], ["Hours", 7], ["Handed over by", 16],
    ["Opening cash", 12, true], ["Cash from bookings", 12, true], ["Cash from wallet & food", 12, true], ["Cash returned", 11, true],
    ["Expected cash", 12, true], ["Counted cash", 12, true], ["Difference", 11, true],
    ["Cash to owner", 12, true], ["Left in drawer", 12, true], ["UPI received", 12, true],
    ["Payments", 9], ["Handed over to", 16], ["Closed by", 14], ["Note", 40],
  ];
  ws.columns = cols.map(([, width]) => ({ width }));
  header(ws, 1, cols.map(([label]) => label));
  ws.getRow(1).height = 32;
  const sorted = [...shifts].sort((a, b) => a.opened_at.localeCompare(b.opened_at));
  sorted.forEach((s, i) => {
    const r = i + 2;
    const t = s.totals;
    const values: any[] = [
      s.actor_name, ist(s.opened_at), s.closed_at ? ist(s.closed_at) : "Still open", r2(s.duration_minutes / 60), s.handover_from_name || "",
      s.opening_cash / 100, (t?.booking_cash || 0) / 100, (t?.wallet_cash || 0) / 100, (t?.cash_returned || 0) / 100,
      (t?.expected_cash ?? s.expected_cash ?? 0) / 100, s.closed_at && s.counted_cash != null ? s.counted_cash / 100 : null, null,
      ((t?.cash_to_owner_during || 0) + (s.cash_to_owner || 0)) / 100,
      s.closed_at ? (s.left_in_drawer ?? s.counted_cash ?? 0) / 100 : null,
      ((t?.upi_collected || 0) - (t?.upi_returned || 0)) / 100, t?.payments_count ?? 0, s.handover_to_name || "",
      s.closed_by_name && s.closed_by_name !== s.actor_name ? s.closed_by_name : "", [s.opening_note, s.closing_note].filter(Boolean).join(" / "),
    ];
    values.forEach((v, ci) => {
      const cell = ws.getCell(r, ci + 1);
      if (ci === 11) {
        if (s.closed_at && s.counted_cash != null) f(cell, `K${r}-J${r}`, r2((s.difference || 0) / 100));
      } else cell.value = v;
      if (cols[ci][2]) money(cell);
    });
  });
  const last = sorted.length + 1;
  if (!sorted.length) { note(ws.getCell(2, 1), "No shifts in this period."); return; }
  const t = last + 1;
  ws.getCell(t, 1).value = "TOTAL";
  [7, 8, 9, 12, 13, 15].forEach((ci) => {
    const col = String.fromCharCode(64 + ci);
    let sum = 0;
    for (let r = 2; r <= last; r++) {
      const v: any = ws.getCell(r, ci).value;
      sum += Number(v && typeof v === "object" ? v.result : v) || 0;
    }
    f(ws.getCell(t, ci), `SUM(${col}2:${col}${last})`, r2(sum));
  });
  totalRow(ws, t, cols.length);
  ws.views = [{ state: "frozen", ySplit: 1, xSplit: 1 }];
}

function buildReadMe(ws: Worksheet) {
  ws.columns = [{ width: 28 }, { width: 100 }];
  title(ws, "How to read this report");
  const lines: Array<[string, string]> = [
    ["Summary", "Totals for the period: sales, sales by where they were booked and by payment method, who holds the money, GST and cafe wallet desk money."],
    ["Settlement", "Step by step, what Hash owes you: money Hash collected, minus each deduction, minus payouts already sent."],
    ["Date-wise settlement", "The same settlement for each day, as shown in Settings › Settlement Report."],
    ["Your account with Hash", "A running statement of only the money between you and Hash."],
    ["Ledger", "Every transaction as a double entry (debit and credit)."],
    ["Trial balance", "Totals per account from the Ledger. Debits equal credits."],
    ["Transactions", "Every transaction in the period with all its amounts. All totals in this file are formulas over this sheet."],
    ["Payouts", "Transfers Hash has sent you, with UTR numbers."],
    ["Shifts & cash drawer", "Each staff shift: opening cash, cash and UPI taken, expected vs counted cash, the difference, cash handed to the owner, what was left in the drawer and who handed over to whom."],
    ["", ""],
    ["Collected by Hash", "Online payments in the Hash app, Hash wallet and passes bought on Hash. Hash holds this money and pays it to you."],
    ["Collected by cafe", "Cash, UPI and card at your desk, pay at cafe, monthly credit and cafe wallet. This money is already with you."],
    ["App fee", "Hash's platform fee. Only on bookings made in the Hash app."],
    ["Hash owes you", "For money Hash collected: amount minus app fee. For an app booking you collected yourself: minus the app fee."],
    ["GST", "Your tax on your sales. Shown for your records. Hash does not deduct it."],
    ["Cafe wallet top-up", "Money a gamer prepays at your desk. It becomes a sale when they spend it, so it is not counted twice."],
  ];
  lines.forEach(([k, v], i) => {
    ws.getCell(i + 3, 1).value = k;
    ws.getCell(i + 3, 1).font = { bold: true };
    ws.getCell(i + 3, 2).value = v;
    ws.getCell(i + 3, 2).alignment = { wrapText: true };
  });
}

// ------------------------------------------------------------------- entry

export async function buildSettlementWorkbook(
  ExcelJS: { Workbook: new () => Workbook },
  transactions: ReportTransaction[],
  summary: SettlementSummary | null,
  meta: ReportMeta,
): Promise<Workbook> {
  const rows = transactions.map(toRow).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const wb = new ExcelJS.Workbook();
  wb.creator = "Hash for Gamers";
  wb.created = meta.generatedAt || new Date();

  const summaryWs = wb.addWorksheet("Summary", { properties: { tabColor: { argb: BRAND } } });
  const settlementWs = wb.addWorksheet("Settlement", { properties: { tabColor: { argb: GOOD } } });
  const dailyWs = wb.addWorksheet("Date-wise settlement");
  const hashWs = wb.addWorksheet("Your account with Hash");
  const ledgerWs = wb.addWorksheet("Ledger");
  const tbWs = wb.addWorksheet("Trial balance");
  const txWs = wb.addWorksheet("Transactions");
  const payoutWs = wb.addWorksheet("Payouts");
  const shiftWs = wb.addWorksheet("Shifts & cash drawer");
  const readWs = wb.addWorksheet("How to read");

  const last = buildTransactions(txWs, rows);
  const entries = journal(rows, summary, meta);
  const ledgerLast = buildLedger(ledgerWs, entries);
  const tbTotalRow = buildTrialBalance(tbWs, entries, ledgerLast);
  const settlement = buildSettlement(settlementWs, rows, last, summary, meta);
  // Point the balance check at the real trial-balance total row.
  settlementWs.eachRow((r) => r.eachCell((cell) => {
    const v = cell.value as any;
    if (v && typeof v === "object" && typeof v.formula === "string" && v.formula.includes(TB_TOTAL_ROW_PLACEHOLDER)) {
      cell.value = { ...v, formula: v.formula.split(TB_TOTAL_ROW_PLACEHOLDER).join(String(tbTotalRow)) };
    }
  }));
  buildSummary(summaryWs, rows, last, meta, settlement, settlement.values);
  buildDaily(dailyWs, summary);
  buildHashStatement(hashWs, entries);
  buildPayouts(payoutWs, summary);
  buildShifts(shiftWs, meta.shifts || []);
  buildReadMe(readWs);
  // Print each sheet one page wide, landscape.
  wb.eachSheet((ws) => {
    ws.pageSetup = { ...ws.pageSetup, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
  });
  return wb;
}

export function settlementReportFileName(cafeName: string, from: string, to: string) {
  const safe = (cafeName || "cafe").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
  return `settlement-report_${safe}_${from}_to_${to}.xlsx`;
}
