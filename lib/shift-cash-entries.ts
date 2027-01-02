import type {ShiftCashEntry} from './cafe-api';

export type CashEntryGroup = {key: string; day: string | null; total: number; entries: ShiftCashEntry[]};

/**
 * Newest first under a heading per IST day, so a shift left open for days shows where its
 * cash came from. A one-day shift needs no heading. `largest` is one list, biggest amount first.
 */
export function groupCashEntries(entries: ShiftCashEntry[], largest = false): CashEntryGroup[] {
  const sum = (rows: ShiftCashEntry[]) => rows.reduce((total, row) => total + row.amount, 0);
  if (largest) {
    const rows = [...entries].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
    return rows.length ? [{key: 'largest', day: null, total: sum(rows), entries: rows}] : [];
  }
  const days = new Map<string, ShiftCashEntry[]>();
  for (const entry of entries) {
    const day = new Date(entry.at).toLocaleDateString('en-IN', {timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short'});
    days.set(day, [...(days.get(day) || []), entry]);
  }
  return [...days].map(([day, rows]) => ({key: day, day: days.size > 1 ? day : null, total: sum(rows), entries: rows}));
}
