// Cash at the desk is counted in whole rupees, so every amount the dashboard
// shows is rounded to the nearest rupee with no paise.
export const wholeRupees = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : 0;
};

export const inr = (value: unknown): string => `₹${wholeRupees(value).toLocaleString("en-IN")}`;

// For amounts held in paise (UPI QR, kiosk extension bills).
export const inrFromPaise = (paise: unknown): string => inr((Number(paise) || 0) / 100);
