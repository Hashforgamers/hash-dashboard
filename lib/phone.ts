/**
 * Phone number checks for booking forms.
 *
 * Indian mobiles are the norm: 10 digits starting 6–9, optionally written with +91, 91 or 0 in
 * front and with spaces or dashes. Foreign numbers must start with + and a country code other
 * than 91 (8–15 digits). Obvious fillers such as 0000000000 or 9999999999 are refused so a
 * booking never carries a number that cannot be reached.
 */

const INDIAN_MOBILE = /^[6-9]\d{9}$/

function digitsOf(value: string) {
  return value.replace(/\D/g, "")
}

function isFiller(digits: string) {
  return /^(\d)\1+$/.test(digits) || digits === "1234567890" || digits === "9876543210" || digits === "0123456789"
}

/** The number as it should be stored: 10 digits for India, +<digits> for anywhere else, or "" if invalid. */
export function normalizePhone(value: string): string {
  const raw = (value || "").trim()
  if (!raw) return ""
  const digits = digitsOf(raw)
  const international = raw.startsWith("+") || raw.startsWith("00")
  const intlDigits = raw.startsWith("00") ? digits.slice(2) : digits

  if (international && !intlDigits.startsWith("91")) {
    return intlDigits.length >= 8 && intlDigits.length <= 15 && !isFiller(intlDigits) ? `+${intlDigits}` : ""
  }
  let local = intlDigits
  if (local.length === 12 && local.startsWith("91")) local = local.slice(2)
  else if (local.length === 11 && local.startsWith("0")) local = local.slice(1)
  return INDIAN_MOBILE.test(local) && !isFiller(local) ? local : ""
}

/** An error message for the form, or "" when the number is fine. Empty input is left to the required check. */
export function phoneError(value: string): string {
  const raw = (value || "").trim()
  if (!raw) return ""
  if (/[^\d\s()+\-.]/.test(raw)) return "Phone number can only contain digits"
  if (normalizePhone(raw)) return ""
  const digits = digitsOf(raw)
  const local = digits.slice(-10)
  if (local.length === 10 && isFiller(local)) return "This looks like a placeholder. Enter the gamer's real mobile number"
  if (raw.startsWith("+") && !digits.startsWith("91")) return "Enter the full international number, like +44 7700 900123"
  if (digits.length < 10) return "Phone number is too short. Enter a 10-digit mobile number"
  if (digits.length > 12) return "Phone number is too long. Enter a 10-digit mobile number"
  return "Enter a valid 10-digit mobile number starting with 6, 7, 8 or 9"
}

export function isValidPhone(value: string) {
  return Boolean(normalizePhone(value))
}
