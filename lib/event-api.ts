import { DASHBOARD_URL } from "@/src/config/env";
import { ApiError, httpJson } from "@/lib/http-client";

const API_BASE = DASHBOARD_URL || 'http://localhost:5000';


// ─── Types ────────────────────────────────────────────────────────────────────

export type EventStatus       = 'draft' | 'published' | 'ongoing' | 'completed' | 'canceled';
export type PaymentStatus     = 'pending' | 'paid' | 'failed' | 'refunded';
export type RegistrationStatus = 'pending' | 'confirmed' | 'rejected' | 'canceled';
export type TournamentFormat =
  | 'points_table'
  | 'single_elimination'
  | 'double_elimination'
  | 'swiss'
  | 'round_robin'
  | 'group_playoffs'
  | 'ladder'
  | 'daily_cup';
export type VetoMode = 'none' | 'bo1_ban_until_decider' | 'bo3_ban_pick_decider';

export interface PrizeRow {
  rank: number;
  /** What the prize is when it is not cash, e.g. "Gaming mouse". */
  label: string;
  amount: number;
}

export interface Sponsor { name: string; logo_url: string; url: string; presenter: boolean }

export interface EventPayload {
  title: string;
  description?: string | null;
  start_at: string;
  end_at: string;
  registration_fee?: number;
  currency?: string;
  game?: string;
  format?: TournamentFormat;
  prize_pool?: number;
  prize_breakdown?: PrizeRow[];
  prize_source?: 'cafe' | 'sponsor';
  sponsor_name?: string | null;
  sponsors?: Sponsor[];
  payment_mode?: 'at_cafe' | 'online';
  /** Set once the host accepts the notice about charging a fee on a tournament with a prize. */
  accept_fee_with_prize?: boolean;
  team_size?: number;
  match_rules?: string | null;
  region?: string | null;
  server?: string | null;
  check_in_starts_at?: string | null;
  check_in_ends_at?: string | null;
  map_pool?: string[];
  veto_mode?: VetoMode;
  registration_deadline?: string | null;
  capacity_team?: number;
  capacity_player?: number;
  min_team_size?: number;
  max_team_size?: number;
  allow_solo?: boolean;
  allow_individual?: boolean;
  visibility?: boolean;
  status?: EventStatus;
  qr_code_url?: string;
  banner_image_url?: string | null;
  banner_public_id?: string | null;
}

export interface EventItem {
  id: string;
  title: string;
  description?: string | null;
  status: EventStatus;
  start_at: string;
  end_at: string;
  registration_fee?: number;
  currency?: string;
  game?: string;
  format?: TournamentFormat;
  prize_pool?: number;
  team_size?: number;
  match_rules?: string | null;
  region?: string | null;
  server?: string | null;
  check_in_starts_at?: string | null;
  check_in_ends_at?: string | null;
  map_pool?: string[];
  veto_mode?: VetoMode;
  capacity_team?: number | null;
  capacity_player?: number | null;
  min_team_size?: number;
  max_team_size?: number;
  allow_solo?: boolean;
  allow_individual?: boolean;
  visibility?: boolean;
  banner_image_url?: string | null;
  banner_public_id?: string | null;
  registration_deadline?: string | null;
  payment_mode?: 'at_cafe' | 'online';
  prize_source?: 'cafe' | 'sponsor';
  sponsor_name?: string | null;
  sponsors?: Sponsor[];
  prize_breakdown?: PrizeRow[];
  has_prize?: boolean;
  fee_prize_ack_at?: string | null;
  cancel_reason?: string | null;
  /** Entries that are not removed, and how many of them are confirmed. */
  entries_count?: number;
  confirmed_count?: number;
}

export interface Registration {
  id: string;
  event_id: string;
  team_id: string;
  team_name?: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  waiver_signed: boolean;
  payment_status: PaymentStatus;
  status: RegistrationStatus;
  checked_in_at?: string | null;
  seed_number?: number | null;
  notes: string | null;
  source?: 'online' | 'walk_in';
  points?: number | null;
  players?: string[];
  created_at: string;
}

export interface EntryInput {
  team_name?: string;
  contact_name?: string;
  contact_phone?: string;
  players?: string[];
  notes?: string;
  paid?: boolean;
  checked_in?: boolean;
  status?: 'confirmed' | 'canceled';
}

export interface Standing {
  team_id: string;
  team_name: string | null;
  /** The same rank twice means the teams are tied. */
  rank: number;
  points?: number;
}

export interface PublishedWinner {
  team_id: string;
  rank: number;
  team: { name: string | null };
  verified_snapshot: string | null;
}

export interface TeamItem {
  id: string;
  name: string;
  created_by_user: number | string | null;
  created_at: string;
  is_individual: boolean;
  member_count?: number;
}

export interface WinnerInput {
  team_id: string;
  rank: number;
  verified_snapshot?: string | null;
}

export interface BannerUploadResult {
  url: string;
  public_id: string;
}

export type MatchStatus =
  | 'pending'
  | 'ready'
  | 'lobby_created'
  | 'in_progress'
  | 'awaiting_results'
  | 'disputed'
  | 'completed'
  | 'admin_closed';

export interface TournamentMatch {
  id: string;
  event_id: string;
  round_number: number;
  match_number: number;
  status: MatchStatus;
  team_a_id: string | null;
  team_b_id: string | null;
  team_a_name?: string | null;
  team_b_name?: string | null;
  winner_team_id: string | null;
  winner_team_name?: string | null;
  team_a_score?: number | null;
  team_b_score?: number | null;
  is_bye?: boolean;
  scheduled_at?: string | null;
  lobby_instructions?: string | null;
  map_name?: string | null;
  server_region?: string | null;
  admin_notes?: string | null;
  map_pool?: string[];
  veto_mode?: VetoMode;
  team_a_captain_confirmed_at?: string | null;
  team_b_captain_confirmed_at?: string | null;
  observer_user_id?: number | null;
  stream_url?: string | null;
  match_timer_started_at?: string | null;
}

export interface BracketRound {
  round_number: number;
  matches: TournamentMatch[];
}

export interface TournamentBracket {
  event_id: string;
  rounds: BracketRound[];
}

export interface TournamentDetail {
  event: EventItem;
  registrations: Registration[];
  teams: TeamItem[];
  matches: TournamentMatch[];
  standings?: Standing[];
}

/** The server keeps a tournament open this long after its planned end, so late brackets can finish. */
const OVERRUN_MS = 12 * 60 * 60 * 1000;
const DATE_MANAGED_EVENT_STATUSES: EventStatus[] = ['published', 'ongoing'];

export function getEffectiveEventStatus(event: Pick<EventItem, 'status' | 'start_at' | 'end_at'>): EventStatus {
  if (!DATE_MANAGED_EVENT_STATUSES.includes(event.status)) {
    return event.status;
  }

  const startAt = new Date(event.start_at).getTime();
  const endAt = new Date(event.end_at).getTime();
  const now = Date.now();

  if (!Number.isFinite(startAt) || !Number.isFinite(endAt)) {
    return event.status;
  }
  if (now > endAt + OVERRUN_MS) return 'completed';
  if (now >= startAt) return 'ongoing';
  return 'published';
}

export function withEffectiveEventStatus<T extends Pick<EventItem, 'status' | 'start_at' | 'end_at'>>(event: T): T {
  return { ...event, status: getEffectiveEventStatus(event) };
}

// ─── JWT ─────────────────────────────────────────────────────────────────────

export async function getVendorJwt(
  vendorId: number,
  ttlMinutes = 480
): Promise<string> {
  const data = await httpJson<{ token: string }>(`${API_BASE}/api/vendor/events/getJwt`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("rbac_access_token_v1") || localStorage.getItem("jwtToken") || ""}` },
    body: JSON.stringify({ vendor_id: vendorId, ttl_minutes: ttlMinutes }),
    timeoutMs: 10_000,
    retries: 0,
  });
  return data.token as string;
}

// ─── Events ───────────────────────────────────────────────────────────────────

export async function createEvent(
  token: string,
  payload: EventPayload
): Promise<{ id: string }> {
  return httpJson<{ id: string }>(`${API_BASE}/api/vendor/events/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
    timeoutMs: 15_000,
    retries: 0,
  });
}

export async function listEvents(
  token: string,
  status?: string
): Promise<EventItem[]> {
  const qs  = status ? `?status=${status}` : '';
  return httpJson<EventItem[]>(`${API_BASE}/api/vendor/events/${qs}`, {
    headers: { Authorization: `Bearer ${token}` },
    timeoutMs: 10_000,
    retries: 2,
    retryDelayMs: 250,
    dedupe: true,
    dedupeKey: `GET:${API_BASE}/api/vendor/events/${qs}`,
  });
}

export async function getEvent(
  token: string,
  eventId: string
): Promise<EventItem> {
  return httpJson<EventItem>(`${API_BASE}/api/vendor/events/${eventId}`, {
    headers: { Authorization: `Bearer ${token}` },
    timeoutMs: 10_000,
    retries: 2,
    dedupe: true,
    dedupeKey: `GET:${API_BASE}/api/vendor/events/${eventId}`,
  });
}

export async function getTournamentDetail(
  token: string,
  eventId: string
): Promise<TournamentDetail> {
  try {
    return await httpJson<TournamentDetail>(`${API_BASE}/api/vendor/events/${eventId}/detail`, {
      headers: { Authorization: `Bearer ${token}` },
      timeoutMs: 10_000,
      retries: 2,
      dedupe: true,
      dedupeKey: `GET:${API_BASE}/api/vendor/events/${eventId}/detail`,
    });
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 404) {
      throw error;
    }
    const [event, registrations, teams, matches] = await Promise.all([
      getEvent(token, eventId),
      getRegistrations(token, eventId),
      getTeams(token, eventId),
      getMatches(token, eventId),
    ]);
    return { event, registrations, teams, matches };
  }
}

export async function updateEvent(
  token: string,
  eventId: string,
  patch: Partial<EventPayload>
): Promise<{ ok: boolean }> {
  return httpJson<{ ok: boolean }>(`${API_BASE}/api/vendor/events/${eventId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(patch),
    timeoutMs: 15_000,
    retries: 0,
  });
}

// ─── Registrations ────────────────────────────────────────────────────────────

export async function getRegistrations(
  token: string,
  eventId: string
): Promise<Registration[]> {
  try {
    return await httpJson<Registration[]>(`${API_BASE}/api/vendor/events/${eventId}/registrations`, {
      headers: { Authorization: `Bearer ${token}` },
      timeoutMs: 10_000,
      retries: 2,
      dedupe: true,
      dedupeKey: `GET:${API_BASE}/api/vendor/events/${eventId}/registrations`,
    });
  } catch {
    return [];
  }
}

export async function openCheckIn(token: string, eventId: string): Promise<{ ok: boolean; check_in_starts_at: string }> {
  return httpJson(`${API_BASE}/api/vendor/events/${eventId}/check-in/open`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    timeoutMs: 10_000,
    retries: 0,
  });
}

export async function closeCheckIn(token: string, eventId: string): Promise<{ ok: boolean; check_in_ends_at: string }> {
  return httpJson(`${API_BASE}/api/vendor/events/${eventId}/check-in/close`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    timeoutMs: 10_000,
    retries: 0,
  });
}

export async function generateBracket(
  token: string,
  eventId: string,
  options: { require_check_in?: boolean; force?: boolean; shuffle?: boolean } = {}
): Promise<TournamentBracket> {
  return httpJson<TournamentBracket>(`${API_BASE}/api/vendor/events/${eventId}/bracket/generate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(options),
    timeoutMs: 20_000,
    retries: 0,
  });
}

export async function getBracket(token: string, eventId: string): Promise<TournamentBracket> {
  return httpJson<TournamentBracket>(`${API_BASE}/api/vendor/events/${eventId}/bracket`, {
    headers: { Authorization: `Bearer ${token}` },
    timeoutMs: 10_000,
    retries: 1,
  });
}

export async function getMatches(token: string, eventId: string): Promise<TournamentMatch[]> {
  return httpJson<TournamentMatch[]>(`${API_BASE}/api/vendor/events/${eventId}/matches`, {
    headers: { Authorization: `Bearer ${token}` },
    timeoutMs: 10_000,
    retries: 1,
  });
}

export async function startMatch(token: string, eventId: string, matchId: string): Promise<TournamentMatch> {
  return httpJson<TournamentMatch>(`${API_BASE}/api/vendor/events/${eventId}/matches/${matchId}/start`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    timeoutMs: 10_000,
    retries: 0,
  });
}

export async function submitAdminMatchResult(
  token: string,
  eventId: string,
  matchId: string,
  payload: { winner_team_id: string; team_a_score?: number; team_b_score?: number; screenshot_url?: string; notes?: string; force?: boolean }
): Promise<TournamentMatch> {
  return httpJson<TournamentMatch>(`${API_BASE}/api/vendor/events/${eventId}/matches/${matchId}/admin-result`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
    timeoutMs: 15_000,
    retries: 0,
  });
}

export async function resolveMatchDispute(
  token: string,
  eventId: string,
  matchId: string,
  payload: { winner_team_id?: string; resolution?: string }
): Promise<TournamentMatch> {
  return httpJson<TournamentMatch>(`${API_BASE}/api/vendor/events/${eventId}/matches/${matchId}/resolve-dispute`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
    timeoutMs: 15_000,
    retries: 0,
  });
}

export async function getTeams(
  token: string,
  eventId: string
): Promise<TeamItem[]> {
  try {
    return await httpJson<TeamItem[]>(`${API_BASE}/api/vendor/events/${eventId}/teams`, {
      headers: { Authorization: `Bearer ${token}` },
      timeoutMs: 10_000,
      retries: 2,
      dedupe: true,
      dedupeKey: `GET:${API_BASE}/api/vendor/events/${eventId}/teams`,
    });
  } catch {
    return [];
  }
}

export async function publishResults(
  token: string,
  eventId: string,
  winners: WinnerInput[]
): Promise<{ ok: boolean }> {
  return httpJson<{ ok: boolean }>(`${API_BASE}/api/vendor/events/${eventId}/results/publish`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ winners }),
    timeoutMs: 15_000,
    retries: 0,
  });
}

export async function getWinners(token: string, eventId: string): Promise<PublishedWinner[]> {
  return httpJson<PublishedWinner[]>(`${API_BASE}/api/vendor/events/${eventId}/results/winners`, {
    headers: { Authorization: `Bearer ${token}` },
    timeoutMs: 10_000,
    retries: 1,
  });
}

// ─── Running the day ──────────────────────────────────────────────────────────

function write<T>(token: string, path: string, method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', body?: unknown): Promise<T> {
  return httpJson<T>(`${API_BASE}/api/vendor/events/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
    timeoutMs: 15_000,
    retries: 0,
  });
}

/** Entered teams are told, and the public page shows the reason. */
export const cancelEvent = (token: string, eventId: string, reason: string) =>
  write<{ ok: boolean }>(token, `${eventId}/cancel`, 'POST', { reason });

export const deleteDraftEvent = (token: string, eventId: string) =>
  write<{ ok: boolean }>(token, eventId, 'DELETE');

export const addWalkIn = (token: string, eventId: string, entry: EntryInput) =>
  write<{ id: string }>(token, `${eventId}/registrations/`, 'POST', entry);

export const updateEntry = (token: string, eventId: string, registrationId: string, patch: EntryInput) =>
  write<unknown>(token, `${eventId}/registrations/${registrationId}`, 'PATCH', patch);

export const setEntryPayment = (token: string, eventId: string, registrationId: string, paymentStatus: PaymentStatus) =>
  write<unknown>(token, `${eventId}/registrations/${registrationId}/payment`, 'PATCH', { payment_status: paymentStatus });

export const savePoints = (token: string, eventId: string, scores: { registration_id: string; points: number | null }[]) =>
  write<{ standings: Standing[] }>(token, `${eventId}/points`, 'PUT', { scores });

export const clearBracket = (token: string, eventId: string) =>
  write<{ ok: boolean }>(token, `${eventId}/bracket`, 'DELETE');

// ─── Banner (Cloudinary) ──────────────────────────────────────────────────────

export async function uploadEventBanner(
  token: string,
  imageFile: File,
  eventTitle: string,
  kind?: 'sponsor_logo'
): Promise<BannerUploadResult> {
  const formData = new FormData();
  formData.append('image', imageFile);
  formData.append('event_title', eventTitle);
  if (kind) formData.append('kind', kind);

  // ⚠️ No Content-Type header — browser sets multipart boundary automatically
  return httpJson<BannerUploadResult>(`${API_BASE}/api/vendor/events/upload-banner`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
    timeoutMs: 25_000,
    retries: 0,
  });
}

export async function deleteEventBanner(
  token: string,
  publicId: string
): Promise<void> {
  await httpJson<void>(`${API_BASE}/api/vendor/events/delete-banner`, {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ public_id: publicId }),
    parseAs: "void",
    timeoutMs: 10_000,
    retries: 0,
  });
}
