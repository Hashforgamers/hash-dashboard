export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type OperatingDay = {
  day: string; open: string; close: string; slotDurationMinutes: number;
  isEnabled: boolean; is24Hours: boolean; hasChanges: boolean;
};
export function normalizeOperatingHours(rows: any[] = []): OperatingDay[] {
  return WEEKDAYS.map(day => {
    const row = rows.find(item => String(item.day).trim().toLowerCase().slice(0, 3) === day);
    const time = (value: unknown, fallback: string) => {
      const raw = String(value || '');
      if (/^\d{2}:\d{2}(:\d{2})?$/.test(raw)) return raw.slice(0, 5);
      const match = raw.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
      if (!match) return fallback;
      return `${String(Number(match[1]) % 12 + (match[3].toUpperCase() === 'PM' ? 12 : 0)).padStart(2, '0')}:${match[2]}`;
    };
    const open = time(row?.open, '09:00');
    const close = time(row?.close, '18:00');
    return { day, open, close, slotDurationMinutes: Number(row?.slotDurationMinutes) || 30,
      isEnabled: row?.isEnabled ?? false, is24Hours: open === close, hasChanges: false };
  });
}
export function validateOperatingDay(day: OperatingDay): string | null {
  if (!Number.isInteger(day.slotDurationMinutes) || day.slotDurationMinutes < 15 || day.slotDurationMinutes > 240)
    return 'Slot duration must be a whole number between 15 and 240 minutes.';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(day.open) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(day.close))
    return 'Enter valid opening and closing times.';
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const window = (minutes(day.close) - minutes(day.open) + 1440) % 1440 || 1440;
  if (day.isEnabled && window < day.slotDurationMinutes) return 'The operating window must contain at least one complete slot.';
  return null;
}

const sameWindow = (a: OperatingDay, b: OperatingDay) =>
  a.open === b.open && a.close === b.close && a.slotDurationMinutes === b.slotDurationMinutes;

/** True when every open day has the same times and slot length, so one row can stand for all of them. */
export function hasSameHours(days: OperatingDay[]): boolean {
  const open = days.filter(day => day.isEnabled);
  return open.every(day => sameWindow(day, open[0]));
}
/** The days that need saving. The times of a day that stays closed do not matter. */
export function changedDays(saved: OperatingDay[], draft: OperatingDay[]): OperatingDay[] {
  return draft.filter(day => {
    const before = saved.find(row => row.day === day.day);
    if (!before || before.isEnabled !== day.isEnabled) return true;
    return day.isEnabled && !sameWindow(before, day);
  });
}
export type SavedDay = { day: any; preserved: number };
/**
 * Saves one day after another, because the server locks the cafe while it saves a day.
 * Stops at the first failure: `saved` then holds the days that went through.
 */
export async function saveOperatingDays(
  days: OperatingDay[], saveOne: (day: OperatingDay) => Promise<SavedDay>, onProgress: (done: number) => void = () => {},
): Promise<{ saved: any[]; preserved: number; error: string | null }> {
  const saved: any[] = [];
  let preserved = 0;
  for (const day of days) {
    const invalid = validateOperatingDay(day);
    if (invalid) return { saved, preserved, error: invalid };
  }
  for (const day of days) {
    try {
      const result = await saveOne(day);
      saved.push(result.day);
      preserved += result.preserved;
      onProgress(saved.length);
    } catch (error) {
      return { saved, preserved, error: (error as Error)?.message || 'Could not save the hours. Please try again.' };
    }
  }
  return { saved, preserved, error: null };
}
