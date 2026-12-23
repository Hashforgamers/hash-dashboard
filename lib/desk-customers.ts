// Search this cafe's customers by name or phone, the same search New session uses.
import {BOOKING_URL} from '@/src/config/env';
import {creditAuthHeaders} from '@/lib/credit-auth';

export type DeskCustomer = {id: number; name: string; phone: string | null};

export const MIN_SEARCH = 2;

export async function searchDeskCustomers(vendorId: number, query: string, signal?: AbortSignal): Promise<DeskCustomer[]> {
  const typed = query.trim();
  // "98200 11223" and "98200-11223" are saved as 9820011223.
  const q = /^[+\d\s()-]+$/.test(typed) ? typed.replace(/[^\d+]/g, '') : typed;
  if (q.length < MIN_SEARCH) return [];
  const params = new URLSearchParams({q, field: 'all', limit: '8', booked_only: 'true'});
  const response = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/users?${params}`, {headers: creditAuthHeaders(), cache: 'no-store', signal});
  const data = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(data)) throw new Error('Customer search is not working right now.');
  return data.map(row => ({
    id: Number(row.id), name: String(row.name || 'Gamer'),
    // Gamers saved without a phone can carry a made-up one.
    phone: /^\+?[\d\s()-]{10,}$/.test(String(row.phone || '')) && row.phone !== '0000000000' ? String(row.phone) : null,
  }));
}
