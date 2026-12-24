import { istWindow } from "@/lib/station-map";

export interface Booking {
  slotId: string;
  username: string;
  consoleType: string;
  consoleNumber: string;
  startTime: string;
  endTime: string;
  date: string;
  game_id: string;
  slot_price?: number;
  userId?: string;
  bookings?: Booking[];
  runtime?: {runtime_id:string;revision:number;started_at:string;reserved_until:string;paid_until:string;ended_at:string|null;stop_at?:string|null;billing:{amount_due_paise:number;requires_reconciliation?:boolean}};
}

/** The PC run a closed session still owes extra time for, or "" when it owes none.
 *  A bill settles one PC run, so rows owing for different runs must stay apart. */
export const unpaidPcRun = (row: any): string => {
  const runtime = row?.awaitingPayment ? row.runtime : null;
  const owes = Number(runtime?.billing?.amount_due_paise || 0) > 0 || runtime?.billing?.requires_reconciliation;
  return runtime?.ended_at && owes ? String(runtime.runtime_id) : "";
};

// Function to check if two slots are consecutive
const areConsecutiveSlots = (slot1: Booking, slot2: Booking): boolean => {
  return (
    slot1.username === slot2.username &&
    slot1.consoleType === slot2.consoleType &&
    slot1.consoleNumber === slot2.consoleNumber &&
    slot1.date === slot2.date
  );
};

// Function to merge consecutive slots
export const mergeConsecutiveSlots = (slots: Booking[]): Booking[] => {
  if (!slots || slots.length === 0) return [];
  
  // Create a deep copy to avoid mutating the original
  const slotsCopy = JSON.parse(JSON.stringify(slots));
  
  // Sort by username, consoleType, consoleNumber, date, and startTime
  slotsCopy.sort((a: Booking, b: Booking) => {
    if (a.username !== b.username) return a.username.localeCompare(b.username);
    if (a.consoleType !== b.consoleType) return a.consoleType.localeCompare(b.consoleType);
    if (a.consoleNumber !== b.consoleNumber) return a.consoleNumber.localeCompare(b.consoleNumber);
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    
    // Parse start times for comparison
    const aTime = parseTimeString(a.startTime);
    const bTime = parseTimeString(b.startTime);
    return aTime - bTime;
  });
  
  // Merge consecutive slots
  const mergedSlots: Booking[] = [];
  let currentMerged: Booking | null = null;
  
  for (const slot of slotsCopy) {
    if (!currentMerged) {
      currentMerged = { ...slot };
    } else if (areConsecutiveSlots(currentMerged, slot)) {
      // Update end time if the current slot ends later
      const currentEndTime = parseTimeString(currentMerged.endTime);
      const slotEndTime = parseTimeString(slot.endTime);
      
      if (slotEndTime > currentEndTime) {
        currentMerged.endTime = slot.endTime;
      }
    } else {
      mergedSlots.push(currentMerged);
      currentMerged = { ...slot };
    }
  }
  
  if (currentMerged) {
    mergedSlots.push(currentMerged);
  }
  
  return mergedSlots;
};

// Function to merge consecutive bookings (groups by user and console)
export const mergeConsecutiveBookings = (bookings: Booking[]): Booking[] => {
  if (!bookings || bookings.length === 0) return [];
  
  // Create a deep copy to avoid mutating the original
  const bookingsCopy = JSON.parse(JSON.stringify(bookings));
  
  // Group bookings by user, console type and console number
  const groupedBookings: Record<string, Booking[]> = {};
  
  for (const booking of bookingsCopy) {
    // A closed, unpaid session must not merge into the same gamer's live one.
    const key = `${booking.username}_${booking.consoleType}_${booking.consoleNumber}${(booking as any).awaitingPayment ? `_due${unpaidPcRun(booking)}` : ""}`;
    if (!groupedBookings[key]) {
      groupedBookings[key] = [];
    }
    groupedBookings[key].push(booking);
  }
  
  // Create merged booking objects for each group
  const result: Booking[] = [];
  
  for (const key in groupedBookings) {
    const windows = groupedBookings[key]
      .map((booking) => ({ booking, window: istWindow(booking.date, booking.startTime, booking.endTime) }))
      .sort((a, b) => (a.window?.start ?? 0) - (b.window?.start ?? 0));

    let current: { merged: Booking; end: number | null } | null = null;
    for (const { booking, window } of windows) {
      // Same date, or straight on from the previous one: 11:00 PM - 12:00 AM and
      // 12:00 AM - 1:00 AM are one session over two dates.
      if (current && (current.merged.date === booking.date || (window && window.start === current.end))) {
        current.merged.bookings!.push(booking);
        if (window && (current.end === null || window.end > current.end)) {
          current.end = window.end;
          current.merged.endTime = booking.endTime;
        }
      } else {
        current = { merged: { ...booking, bookings: [booking] }, end: window?.end ?? null };
        result.push(current.merged);
      }
    }
  }
  
  return result;
};

// Helper function to parse time strings (e.g., "10:00 AM") to minutes since midnight
function parseTimeString(timeString: string): number {
  if (!timeString) return 0;
  
  const [time, modifier] = timeString.trim().split(" ");
  let [hours, minutes] = time.split(":").map(Number);
  
  if (modifier === "PM" && hours < 12) {
    hours += 12;
  }
  if (modifier === "AM" && hours === 12) {
    hours = 0;
  }
  
  return hours * 60 + minutes;
}