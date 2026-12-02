/** Backends answer 409 {code: 'shift_required'} when cash is taken with no open shift. */
export const SHIFT_REQUIRED_EVENT = 'hash:shift-required';

export function noteShiftRequired(body: unknown) {
  const data = body as {code?: string; error?: string} | null;
  if (data?.code === 'shift_required' && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SHIFT_REQUIRED_EVENT, {detail: {message: data.error}}));
  }
}
