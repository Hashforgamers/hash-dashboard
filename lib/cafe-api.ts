import { DASHBOARD_URL } from '@/src/config/env';
import { noteShiftRequired } from './shift-events';

export class CafeApiError extends Error {
  constructor(message:string, public readonly status:number) {super(message);this.name='CafeApiError';}
}

export async function cafeCall<T>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST', token?: string): Promise<T> {
  const response = await fetch(`${DASHBOARD_URL}/api/cafe${path}`, {
    method, cache: 'no-store', signal: AbortSignal.timeout(15000), headers: {'Content-Type': 'application/json',
      Authorization: `Bearer ${token ?? localStorage.getItem('rbac_access_token_v1') ?? ''}`},
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) noteShiftRequired(result);
  if (!response.ok && result?.code === 'shift_open_elsewhere' && result.shift) throw new ShiftBusyError(result.error, result.shift);
  if (!response.ok) throw new CafeApiError(result?.error || cafeErrorFallback(response.status, result?.message), response.status);
  if (result === null) throw new CafeApiError('The server sent an unreadable reply. Nothing was saved; try again.', response.status);
  return result;
}

/** Sends a file. No Content-Type header (the browser adds the form boundary) and more time than a normal call. */
export async function cafeUpload<T>(path: string, form: FormData): Promise<T> {
  const response = await fetch(`${DASHBOARD_URL}/api/cafe${path}`, {
    method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(90000), body: form,
    headers: {Authorization: `Bearer ${localStorage.getItem('rbac_access_token_v1') ?? ''}`},
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new CafeApiError(result?.error || cafeErrorFallback(response.status, result?.message), response.status);
  if (result === null) throw new CafeApiError('The server sent an unreadable reply. Nothing was saved; try again.', response.status);
  return result;
}

/** Plain words for a failure that came without a server message (never just "Request failed"). */
function cafeErrorFallback(status: number, message?: string) {
  if (status === 404 || status === 405) return 'This needs the latest server update, which is not live yet. Nothing was saved.';
  if (status === 401) return 'Your login has expired. Sign in again and retry.';
  if (status === 403) return message || 'Your role is not allowed to do this. Ask the owner or a manager.';
  if (status >= 500) return 'The server hit an error. Nothing was saved; try again in a moment.';
  return message || `Could not save (error ${status}). Try again.`;
}

export const rupees = (paise: number) => new Intl.NumberFormat('en-IN', {style:'currency', currency:'INR'}).format(paise / 100);
export function paise(value: string) {
  if (!/^\d+(\.\d{1,2})?$/.test(value)) throw new Error('Enter a valid amount with at most two decimal places');
  const result = Math.round(Number(value) * 100);
  if (!Number.isSafeInteger(result)) throw new Error('Amount is too large');
  return result;
}
export type CafePolicy = {gaming_methods: string[]; topup_channels: string[]; desk_methods: string[];
  hash_online_collection: boolean; self_service: boolean; food_ordering: boolean;
  food_collection: 'cafe'|'vendor'; durations: {minutes:number; amount?:number|null; unavailable_reason?:string}[]};
export type LedgerEntry = {id:number; kind:string; amount:number; method:string|null; actor_name:string; created_at:string; reason:string};
export type ShiftTotals = {opening_cash:number; booking_cash:number; wallet_cash:number; cash_collected:number; cash_returned:number;
  expected_cash:number; booking_upi:number; wallet_upi:number; upi_collected:number; upi_returned:number;
  payments_count:number; sessions_started:number; counted_cash?:number; difference?:number;
  cash_to_owner_during?:number; cash_to_owner?:number; left_in_drawer?:number};
export type Shift = {id:string; actor_id:string; actor_name:string; opening_cash:number; opened_at:string; closed_at:string|null;
  expected_cash:number|null; counted_cash:number|null; upi_receipts:number|null; opening_note?:string|null; closing_note?:string|null;
  closed_by_id?:string|null; closed_by_name?:string|null; handover_from_name?:string|null; handover_to_name?:string|null;
  opening_difference?:number|null; totals:ShiftTotals|null; difference:number|null; duration_minutes:number;
  left_in_drawer?:number|null; cash_to_owner?:number; cash_drops?:{amount:number; phase:'during'|'close'; received_by?:string|null; note?:string|null; by:string; at:string}[]};
/** One cash movement of a shift, in paise; money out of the drawer is negative. */
export type ShiftCashEntry = {id:string; group:'booking'|'wallet'|'returned'|'owner'; at:string; amount:number; label:string;
  gamer:string|null; booking_id:number|null; staff:string|null; note:string|null};
export type ShiftCashEntries = {shift_id:string; opened_at:string; opening_cash:number; expected_cash:number; entries:ShiftCashEntry[]};
export type CurrentShift = {shift:Shift|null; mine:boolean; last_closed:Shift|null; actor:{id:string; name:string; role?:string|null}};
export class ShiftBusyError extends CafeApiError {
  constructor(message:string, public readonly shift:Shift) {super(message,409);this.name='ShiftBusyError';}
}

export async function endCafeStaffSession() {
  const token=localStorage.getItem('rbac_access_token_v1');
  if(!token)return;
  try {
    const raw=token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');
    const claims=JSON.parse(atob(raw));
    if(claims.vendor_id)await cafeCall(`/${claims.vendor_id}/logout`,{},'POST',token);
  } catch {
    // Offline logout is local immediately; server records expiry at the JWT deadline.
  }
}
