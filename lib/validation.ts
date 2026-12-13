/**
 * Shared form validators. Each returns an error message for the field, or null when it is valid,
 * so forms can show it under the input and keep Save disabled while any field has one.
 * hfg-dashboard mirrors the key checks in app/utils/validation.py.
 * Booking forms keep using lib/phone.ts, which also accepts foreign numbers written with +country code.
 */

export type FieldError = string | null;

const PHONE_RE = /^[6-9]\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;

/** Indian mobile: optional +91 / 91 / 0 prefix, spaces or dashes, then 10 digits starting 6-9. Returns the 10 digits, or null. */
export function normalizeIndianMobile(value: string | null | undefined): string | null {
  const raw = String(value ?? "").trim();
  if (!raw || !/^[+\d\s()-]+$/.test(raw)) return null;
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return PHONE_RE.test(digits) && !isFillerNumber(digits) ? digits : null;
}

/** Obvious placeholders (same as lib/phone.ts for bookings): 9999999999, 1234567890, 9876543210. */
function isFillerNumber(digits: string) {
  return /^(\d)\1+$/.test(digits) || digits === "1234567890" || digits === "9876543210" || digits === "0123456789";
}

/** "+91XXXXXXXXXX", the format the backends store, or null when not a valid mobile. */
export function toE164India(value: string | null | undefined): string | null {
  const ten = normalizeIndianMobile(value);
  return ten ? `+91${ten}` : null;
}

/** Indian landline with STD code, e.g. 080 4123 4567 or 011-23456789 (10-11 digits starting with 0). */
export function isIndianLandline(value: string | null | undefined): boolean {
  const raw = String(value ?? "").trim();
  if (!/^[+\d\s()-]+$/.test(raw)) return false;
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("91") && digits.length === 12) digits = `0${digits.slice(2)}`;
  return /^0[1-9]\d{8,9}$/.test(digits) && !/^0[6-9]\d{9}$/.test(digits);
}

export function phoneError(value: string | null | undefined, { required = true, landline = false } = {}): FieldError {
  if (!String(value ?? "").trim()) return required ? "Enter a mobile number" : null;
  if (normalizeIndianMobile(value)) return null;
  if (landline && isIndianLandline(value)) return null;
  return landline
    ? "Enter a 10-digit mobile number or a landline with STD code"
    : "Enter a valid 10-digit Indian mobile number (starts with 6-9)";
}

export function emailError(value: string | null | undefined, { required = true } = {}): FieldError {
  const v = String(value ?? "").trim();
  if (!v) return required ? "Enter an email" : null;
  if (v.length > 254) return "Email is too long";
  return EMAIL_RE.test(v) ? null : "Enter a valid email, like name@example.com";
}

/** A person's or item's name: trimmed, min/max length, must contain a letter, no control characters. */
export function nameError(
  value: string | null | undefined,
  { label = "Name", required = true, min = 2, max = 60 }: { label?: string; required?: boolean; min?: number; max?: number } = {},
): FieldError {
  const v = String(value ?? "").trim();
  if (!v) return required ? `Enter ${article(label)} ${label.toLowerCase()}` : null;
  if (v.length < min) return `${label} must be at least ${min} characters`;
  if (v.length > max) return `${label} must be at most ${max} characters`;
  if (!/\p{L}/u.test(v)) return `${label} must contain letters`;
  if (/[\u0000-\u001f<>]/.test(v)) return `${label} has characters that are not allowed`;
  if (/(.)\1{5,}/u.test(v)) return `${label} looks like junk, please check it`;
  return null;
}

export function requiredError(value: unknown, label = "This field"): FieldError {
  return String(value ?? "").trim() ? null : `${label} is required`;
}

/**
 * Money in rupees. Non-negative (or > 0 when min > 0), at most two decimals, below a sane cap.
 */
export function amountError(
  value: string | number | null | undefined,
  { label = "Amount", required = true, min = 0, max = 100000, allowZero = true }:
    { label?: string; required?: boolean; min?: number; max?: number; allowZero?: boolean } = {},
): FieldError {
  const raw = String(value ?? "").trim();
  if (!raw) return required ? `Enter ${article(label)} ${label.toLowerCase()}` : null;
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return /^-/.test(raw) ? `${label} cannot be negative` : `${label} must be a number with up to 2 decimals`;
  const n = Number(raw);
  if (!allowZero && n === 0) return `${label} must be more than ₹0`;
  if (n < min) return `${label} must be at least ₹${min}`;
  if (n > max) return `${label} must be at most ₹${max.toLocaleString("en-IN")}`;
  return null;
}

/** Whole numbers: minutes, hours, days, stock, slots, player counts. */
export function intError(
  value: string | number | null | undefined,
  { label = "Value", required = true, min = 0, max = 100000, unit = "" }:
    { label?: string; required?: boolean; min?: number; max?: number; unit?: string } = {},
): FieldError {
  const raw = String(value ?? "").trim();
  if (!raw) return required ? `Enter ${article(label)} ${label.toLowerCase()}` : null;
  if (!/^-?\d+$/.test(raw)) return `${label} must be a whole number`;
  const n = Number(raw);
  const u = unit ? ` ${unit}` : "";
  if (n < min) return `${label} must be at least ${min}${u}`;
  if (n > max) return `${label} must be at most ${max}${u}`;
  return null;
}

/** Percent discounts: 0-100, up to 2 decimals. */
export function percentError(value: string | number | null | undefined, { label = "Discount", required = true } = {}): FieldError {
  const raw = String(value ?? "").trim();
  if (!raw) return required ? `Enter ${article(label)} ${label.toLowerCase()}` : null;
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return `${label} must be a number from 0 to 100`;
  return Number(raw) > 100 ? `${label} cannot be more than 100%` : null;
}

/** Staff PIN: 4 digits by default, not all the same digit and not a straight run like 1234. */
export function pinError(value: string | null | undefined, { required = true, min = 4, max = 4 } = {}): FieldError {
  const v = String(value ?? "").trim();
  if (!v) return required ? "Enter a PIN" : null;
  if (!/^\d+$/.test(v)) return "PIN must be digits only";
  if (v.length < min || v.length > max) return min === max ? `PIN must be ${min} digits` : `PIN must be ${min}-${max} digits`;
  if (/^(\d)\1+$/.test(v)) return "PIN cannot be the same digit repeated";
  if ("01234567890".includes(v) || "09876543210".includes(v)) return "PIN cannot be a simple sequence";
  return null;
}

export function urlError(value: string | null | undefined, { required = false } = {}): FieldError {
  const v = String(value ?? "").trim();
  if (!v) return required ? "Enter a website" : null;
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    return /\.[a-z]{2,}$/i.test(u.hostname) && !/\s/.test(v) ? null : "Enter a valid website, like example.com";
  } catch {
    return "Enter a valid website, like example.com";
  }
}

/** End must be after start. Accepts Date, ISO strings, "YYYY-MM-DD", "YYYY-MM-DDTHH:mm" or "HH:mm" (same day). */
export function rangeError(
  start: string | Date | null | undefined,
  end: string | Date | null | undefined,
  { label = "End", allowEqual = false } = {},
): FieldError {
  if (!start || !end) return null;
  const a = toMillis(start);
  const b = toMillis(end);
  if (a === null || b === null) return "Enter a valid date and time";
  if (allowEqual ? b < a : b <= a) return `${label} must be after the start`;
  return null;
}

export function lengthError(value: string | null | undefined, { label = "Text", max = 500, min = 0, required = false } = {}): FieldError {
  const v = String(value ?? "").trim();
  if (!v) return required ? `${label} is required` : null;
  if (v.length < min) return `${label} must be at least ${min} characters`;
  return v.length > max ? `${label} must be at most ${max} characters` : null;
}

/** Indian PIN code: 6 digits, not starting with 0. */
export function pincodeError(value: string | null | undefined, { required = false } = {}): FieldError {
  const v = String(value ?? "").trim();
  if (!v) return required ? "Enter a PIN code" : null;
  return /^[1-9]\d{5}$/.test(v) ? null : "PIN code must be 6 digits";
}

/** Collect a form's errors; `hasErrors` drives the disabled Save button. */
export function collectErrors<K extends string>(errors: Record<K, FieldError>) {
  const firstError = (Object.values(errors) as FieldError[]).find(Boolean) ?? null;
  return { errors, hasErrors: Boolean(firstError), firstError };
}

/** Keep only digits (and at most one '.') while typing in a money field. */
export function sanitizeAmountInput(value: string): string {
  const cleaned = value.replace(/[^\d.]/g, "");
  const [whole, ...rest] = cleaned.split(".");
  return rest.length ? `${whole}.${rest.join("").slice(0, 2)}` : whole;
}

/** Keep only digits and a leading + while typing a phone number; cap the length. */
export function sanitizePhoneInput(value: string): string {
  const plus = value.trim().startsWith("+") ? "+" : "";
  return (plus + value.replace(/\D/g, "")).slice(0, 13);
}

function toMillis(v: string | Date): number | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.getTime();
  const s = String(v).trim();
  if (/^\d{1,2}:\d{2}$/.test(s)) {
    const [h, m] = s.split(":").map(Number);
    return h < 24 && m < 60 ? (h * 60 + m) * 60000 : null;
  }
  const t = new Date(s).getTime();
  return Number.isNaN(t) ? null : t;
}

function article(label: string) {
  return /^[aeiou]/i.test(label) ? "an" : "a";
}
